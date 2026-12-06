package com.securetravels.crm.task;

import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.task.dto.TeamBoardResponse;
import com.securetravels.crm.task.dto.WorkLedgerEntry;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Manager-facing read model over records the CRM already owns — leads
 * (follow-up schedule), call attempts, lead audit rows and tasks. Nothing is
 * stored twice; this only aggregates.
 */
@Service
public class TeamWorkService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    /** Follow-up note written beside a done / rescheduled audit row (same actor, seconds apart). */
    private static final String FOLLOW_UP_NOTE = """
            (SELECT n.new_value FROM audit_log n
              WHERE n.entity = 'LEAD' AND n.entity_id = a.entity_id AND n.field = 'followUpNotes'
                AND n.actor_id IS NOT DISTINCT FROM a.actor_id
                AND n.created_at >= a.created_at - interval '2 seconds'
                AND n.created_at <= a.created_at + interval '10 seconds'
              ORDER BY n.created_at DESC LIMIT 1)
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public TeamWorkService(JdbcTemplate jdbcTemplate) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbcTemplate);
    }

    @Transactional(readOnly = true)
    public TeamBoardResponse board(String day) {
        LocalDate activityDay = parseDay(day);
        LocalDate today = LocalDate.now(IST);
        MapSqlParameterSource p = new MapSqlParameterSource()
                .addValue("todayStart", ts(today))
                .addValue("tomorrow", ts(today.plusDays(1)))
                .addValue("weekEnd", ts(today.plusDays(7)))
                .addValue("actFrom", ts(activityDay))
                .addValue("actTo", ts(activityDay.plusDays(1)))
                .addValue("since", ts(activityDay.minusDays(14)));

        String sql = """
                SELECT u.id AS user_id, u.full_name AS full_name,
                  (SELECT count(*) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')) AS open_leads,
                  (SELECT count(*) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                      AND l.follow_up_at IS NOT NULL
                      AND l.follow_up_at < CAST(:todayStart AS timestamptz)) AS fu_overdue,
                  (SELECT count(*) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                      AND l.follow_up_at >= CAST(:todayStart AS timestamptz)
                      AND l.follow_up_at <  CAST(:tomorrow AS timestamptz)) AS fu_today,
                  (SELECT count(*) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                      AND l.follow_up_at >= CAST(:tomorrow AS timestamptz)
                      AND l.follow_up_at <  CAST(:weekEnd AS timestamptz)) AS fu_upcoming,
                  (SELECT count(*) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status IN ('NEW','INTERESTED','QUOTATION_SENT')
                      AND l.follow_up_at IS NULL) AS unscheduled,
                  (SELECT min(l.follow_up_at) FROM leads l WHERE l.owner_id = u.id AND l.deleted_at IS NULL
                      AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                      AND l.follow_up_at IS NOT NULL
                      AND l.follow_up_at < CAST(:todayStart AS timestamptz)) AS oldest_overdue,
                  (SELECT count(*) FROM audit_log a WHERE a.actor_id = u.id AND a.entity = 'LEAD'
                      AND a.field = 'followUpCompleted'
                      AND a.created_at >= CAST(:actFrom AS timestamptz)
                      AND a.created_at <  CAST(:actTo AS timestamptz)) AS fu_done,
                  (SELECT count(*) FROM audit_log a WHERE a.actor_id = u.id AND a.entity = 'LEAD'
                      AND a.field = 'followUpAt' AND a.old_value IS NOT NULL
                      AND a.created_at >= CAST(:actFrom AS timestamptz)
                      AND a.created_at <  CAST(:actTo AS timestamptz)) AS fu_moved,
                  (SELECT count(*) FROM lead_call_attempts c WHERE c.actor_id = u.id
                      AND c.created_at >= CAST(:actFrom AS timestamptz)
                      AND c.created_at <  CAST(:actTo AS timestamptz)) AS calls,
                  (SELECT count(*) FROM lead_call_attempts c WHERE c.actor_id = u.id
                      AND c.outcome = 'CONNECTED'
                      AND c.created_at >= CAST(:actFrom AS timestamptz)
                      AND c.created_at <  CAST(:actTo AS timestamptz)) AS calls_connected,
                  (SELECT count(*) FROM tasks t WHERE t.assignee_id = u.id
                      AND t.status IN ('PENDING','OVERDUE')) AS tasks_open,
                  (SELECT count(*) FROM tasks t WHERE t.assignee_id = u.id
                      AND t.status = 'OVERDUE') AS tasks_overdue,
                  (SELECT count(*) FROM tasks t WHERE t.assignee_id = u.id
                      AND t.created_by IS NOT NULL
                      AND t.status IN ('PENDING','OVERDUE')) AS mgr_tasks_open,
                  (SELECT count(*) FROM tasks t WHERE t.status = 'COMPLETED'
                      AND COALESCE(t.completed_by, t.assignee_id) = u.id
                      AND t.completed_at >= CAST(:actFrom AS timestamptz)
                      AND t.completed_at <  CAST(:actTo AS timestamptz)) AS tasks_done,
                  GREATEST(
                    (SELECT max(c.created_at) FROM lead_call_attempts c WHERE c.actor_id = u.id
                        AND c.created_at >= CAST(:since AS timestamptz)),
                    (SELECT max(a.created_at) FROM audit_log a WHERE a.actor_id = u.id
                        AND a.created_at >= CAST(:since AS timestamptz)),
                    (SELECT max(t.completed_at) FROM tasks t
                        WHERE COALESCE(t.completed_by, t.assignee_id) = u.id
                        AND t.completed_at >= CAST(:since AS timestamptz))
                  ) AS last_activity
                FROM users u
                WHERE u.role = 'SALES' AND u.is_active = TRUE
                ORDER BY u.full_name
                """;

        List<TeamBoardResponse.Rep> reps = new ArrayList<>();
        for (Map<String, Object> m : jdbc.queryForList(sql, p)) {
            reps.add(new TeamBoardResponse.Rep(
                    (UUID) m.get("user_id"),
                    (String) m.get("full_name"),
                    l(m.get("open_leads")),
                    l(m.get("fu_overdue")),
                    l(m.get("fu_today")),
                    l(m.get("fu_upcoming")),
                    l(m.get("unscheduled")),
                    inst(m.get("oldest_overdue")),
                    l(m.get("fu_done")),
                    l(m.get("fu_moved")),
                    l(m.get("calls")),
                    l(m.get("calls_connected")),
                    l(m.get("tasks_open")),
                    l(m.get("tasks_overdue")),
                    l(m.get("mgr_tasks_open")),
                    l(m.get("tasks_done")),
                    inst(m.get("last_activity"))));
        }

        Long unassigned = jdbc.getJdbcTemplate().queryForObject("""
                SELECT count(*) FROM leads l WHERE l.owner_id IS NULL AND l.deleted_at IS NULL
                   AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                """, Long.class);
        return new TeamBoardResponse(activityDay.toString(), Instant.now(), reps,
                unassigned == null ? 0 : unassigned, otherOwners(p));
    }

    /**
     * Open leads nobody on the active sales roster owns (unassigned, deactivated
     * or non-sales owner). The call queue still lists them, so the board must too.
     */
    private TeamBoardResponse.Rep otherOwners(MapSqlParameterSource p) {
        Map<String, Object> m = jdbc.queryForMap("""
                SELECT count(*) AS open_leads,
                  count(*) FILTER (WHERE l.follow_up_at < CAST(:todayStart AS timestamptz)) AS fu_overdue,
                  count(*) FILTER (WHERE l.follow_up_at >= CAST(:todayStart AS timestamptz)
                                     AND l.follow_up_at <  CAST(:tomorrow AS timestamptz)) AS fu_today,
                  count(*) FILTER (WHERE l.follow_up_at >= CAST(:tomorrow AS timestamptz)
                                     AND l.follow_up_at <  CAST(:weekEnd AS timestamptz)) AS fu_upcoming,
                  count(*) FILTER (WHERE l.follow_up_at IS NULL
                                     AND l.status IN ('NEW','INTERESTED','QUOTATION_SENT')) AS unscheduled,
                  min(l.follow_up_at) FILTER (WHERE l.follow_up_at < CAST(:todayStart AS timestamptz)) AS oldest_overdue
                FROM leads l LEFT JOIN users u ON u.id = l.owner_id
                WHERE l.deleted_at IS NULL AND l.status NOT IN ('LOST','BOOKING_CONFIRMED')
                  AND (l.owner_id IS NULL OR u.id IS NULL OR u.is_active = FALSE OR u.role <> 'SALES')
                """, p);
        return new TeamBoardResponse.Rep(null, "Unassigned & other owners",
                l(m.get("open_leads")), l(m.get("fu_overdue")), l(m.get("fu_today")), l(m.get("fu_upcoming")),
                l(m.get("unscheduled")), inst(m.get("oldest_overdue")),
                0, 0, 0, 0, 0, 0, 0, 0, null);
    }

    /**
     * What people did, newest first. Sales are always limited to their own
     * actions; managers may pass {@code userId} to focus on one member.
     */
    @Transactional(readOnly = true)
    public List<WorkLedgerEntry> ledger(String day, int days, UUID userId, int limit, UserPrincipal caller) {
        LocalDate start = parseDay(day);
        int span = Math.min(Math.max(days, 1), 31);
        int size = Math.min(Math.max(limit, 1), 500);
        UUID actor = caller.role() == Role.SALES ? caller.id() : userId;

        MapSqlParameterSource p = new MapSqlParameterSource()
                .addValue("from", ts(start))
                .addValue("to", ts(start.plusDays(span)))
                .addValue("limit", size);
        String callActor = "";
        String auditActor = "";
        String taskDoneActor = "";
        String taskAssignedActor = "";
        if (actor != null) {
            p.addValue("actor", actor);
            callActor = " AND c.actor_id = :actor";
            auditActor = " AND a.actor_id = :actor";
            taskDoneActor = " AND COALESCE(t.completed_by, t.assignee_id) = :actor";
            taskAssignedActor = " AND (t.assignee_id = :actor OR t.created_by = :actor)";
        }

        String sql = """
                SELECT x.at AS at, x.actor_id AS actor_id, u.full_name AS actor_name, x.kind AS kind,
                       x.lead_id AS lead_id, l.customer_name AS lead_name,
                       x.detail AS detail, x.extra AS extra, x.notes AS notes
                FROM (
                  SELECT c.created_at AS at, c.actor_id AS actor_id, 'CALL' AS kind, c.lead_id AS lead_id,
                         CAST(c.outcome AS text) AS detail, CAST(NULL AS text) AS extra, c.notes AS notes
                    FROM lead_call_attempts c
                   WHERE c.created_at >= CAST(:from AS timestamptz) AND c.created_at < CAST(:to AS timestamptz)
                """ + callActor + """

                  UNION ALL
                  SELECT a.created_at, a.actor_id, 'FOLLOWUP_DONE', a.entity_id,
                         CAST(NULL AS text), CAST(NULL AS text),
                """ + FOLLOW_UP_NOTE + """

                    FROM audit_log a
                   WHERE a.entity = 'LEAD' AND a.field = 'followUpCompleted'
                     AND a.created_at >= CAST(:from AS timestamptz) AND a.created_at < CAST(:to AS timestamptz)
                """ + auditActor + """

                  UNION ALL
                  SELECT a.created_at, a.actor_id, 'FOLLOWUP_SET', a.entity_id,
                         CAST(a.new_value AS text), CAST(a.old_value AS text),
                """ + FOLLOW_UP_NOTE + """

                    FROM audit_log a
                   WHERE a.entity = 'LEAD' AND a.field = 'followUpAt'
                     AND a.created_at >= CAST(:from AS timestamptz) AND a.created_at < CAST(:to AS timestamptz)
                """ + auditActor + """

                  UNION ALL
                  SELECT t.completed_at, COALESCE(t.completed_by, t.assignee_id), 'TASK_DONE', t.lead_id,
                         COALESCE(t.title, CAST(t.type AS text)), CAST(t.type AS text), t.completion_notes
                    FROM tasks t
                   WHERE t.status = 'COMPLETED'
                     AND t.completed_at >= CAST(:from AS timestamptz) AND t.completed_at < CAST(:to AS timestamptz)
                """ + taskDoneActor + """

                  UNION ALL
                  SELECT t.created_at, t.created_by, 'TASK_ASSIGNED', t.lead_id,
                         COALESCE(t.title, CAST(t.type AS text)), au.full_name, t.notes
                    FROM tasks t JOIN users au ON au.id = t.assignee_id
                   WHERE t.created_by IS NOT NULL
                     AND t.created_at >= CAST(:from AS timestamptz) AND t.created_at < CAST(:to AS timestamptz)
                """ + taskAssignedActor + """

                ) x
                LEFT JOIN users u ON u.id = x.actor_id
                LEFT JOIN leads l ON l.id = x.lead_id
                ORDER BY x.at DESC
                LIMIT :limit
                """;

        List<WorkLedgerEntry> out = new ArrayList<>();
        for (Map<String, Object> m : jdbc.queryForList(sql, p)) {
            out.add(new WorkLedgerEntry(
                    inst(m.get("at")),
                    (UUID) m.get("actor_id"),
                    (String) m.get("actor_name"),
                    (String) m.get("kind"),
                    (UUID) m.get("lead_id"),
                    (String) m.get("lead_name"),
                    (String) m.get("detail"),
                    (String) m.get("extra"),
                    (String) m.get("notes")));
        }
        return out;
    }

    private static LocalDate parseDay(String day) {
        if (day == null || day.isBlank()) {
            return LocalDate.now(IST);
        }
        try {
            return LocalDate.parse(day.trim());
        } catch (DateTimeParseException e) {
            throw new BadRequestException("day must be YYYY-MM-DD, got: " + day);
        }
    }

    private static Timestamp ts(LocalDate date) {
        return Timestamp.from(date.atStartOfDay(IST).toInstant());
    }

    private static long l(Object o) {
        return o instanceof Number n ? n.longValue() : 0L;
    }

    private static Instant inst(Object o) {
        if (o == null) return null;
        if (o instanceof Timestamp t) return t.toInstant();
        if (o instanceof OffsetDateTime odt) return odt.toInstant();
        if (o instanceof Instant i) return i;
        return null;
    }
}
