package com.securetravels.crm.dashboard;

import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.dashboard.dto.LeadJourneyResponse;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Lead journey report: a cohort of leads created in a window, followed through
 * contact, qualification, proposal and booking. Reads leads, lead_call_attempts,
 * bookings and audit_log only.
 */
@Service
public class LeadJourneyService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final Set<Role> SEES_ALL = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO);
    private static final int MAX_DAYS = 366;
    private static final int DAILY_UP_TO_DAYS = 62;

    private static final String COHORT = """
            WITH base AS (
              SELECT l.id, l.owner_id, l.source, l.status, l.created_at,
                     COALESCE((SELECT min(c.created_at) FROM lead_call_attempts c WHERE c.lead_id = l.id),
                              l.last_contacted_at) AS first_contact_at,
                     EXISTS (SELECT 1 FROM audit_log a
                              WHERE a.entity = 'LEAD' AND a.entity_id = l.id AND a.field = 'status'
                                AND a.new_value IN ('INTERESTED','QUOTATION_SENT','BOOKING_CONFIRMED')) AS ever_qualified,
                     EXISTS (SELECT 1 FROM audit_log a
                              WHERE a.entity = 'LEAD' AND a.entity_id = l.id AND a.field = 'status'
                                AND a.new_value IN ('QUOTATION_SENT','BOOKING_CONFIRMED')) AS ever_quoted,
                     EXISTS (SELECT 1 FROM bookings b
                              WHERE b.lead_id = l.id AND b.status IN ('CONFIRMED','COMPLETED')) AS has_booking
                FROM leads l
               WHERE l.deleted_at IS NULL
                 AND l.created_at >= CAST(:from AS timestamptz)
                 AND l.created_at <  CAST(:to AS timestamptz)
                 AND (CAST(:owner AS uuid) IS NULL OR l.owner_id = CAST(:owner AS uuid))
            ), f AS (
              SELECT base.*,
                     (base.first_contact_at IS NOT NULL OR base.status <> 'NEW') AS contacted,
                     (base.status IN ('INTERESTED','QUOTATION_SENT','BOOKING_CONFIRMED')
                        OR base.ever_qualified OR base.has_booking) AS qualified,
                     (base.status IN ('QUOTATION_SENT','BOOKING_CONFIRMED')
                        OR base.ever_quoted OR base.has_booking) AS quoted,
                     (base.status = 'BOOKING_CONFIRMED' OR base.has_booking) AS booked,
                     (base.status = 'LOST') AS lost,
                     CASE WHEN base.first_contact_at IS NOT NULL
                          THEN GREATEST(0, EXTRACT(EPOCH FROM (base.first_contact_at - base.created_at)) / 60.0)
                     END AS ttc
                FROM base
            )
            """;

    private static final String COUNTS = """
            count(*) AS created,
            count(*) FILTER (WHERE f.contacted) AS contacted,
            count(*) FILTER (WHERE f.qualified) AS qualified,
            count(*) FILTER (WHERE f.quoted) AS quoted,
            count(*) FILTER (WHERE f.booked) AS booked,
            count(*) FILTER (WHERE f.lost) AS lost,
            count(*) FILTER (WHERE f.status IN ('NEW','INTERESTED','QUOTATION_SENT')) AS still_open,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY f.ttc) AS median_ttc,
            percentile_cont(0.9) WITHIN GROUP (ORDER BY f.ttc) AS p90_ttc,
            count(f.ttc) AS with_contact,
            count(*) FILTER (WHERE f.ttc <= 15) AS within15,
            count(*) FILTER (WHERE f.ttc <= 60) AS within60
            """;

    private static final String SCOPE = "(CAST(:owner AS uuid) IS NULL OR l.owner_id = CAST(:owner AS uuid))";
    private static final String FU_AT = "COALESCE(l.follow_up_at, CASE WHEN l.follow_up_date IS NOT NULL "
            + "THEN (l.follow_up_date + time '10:00') AT TIME ZONE 'Asia/Kolkata' END)";

    private final NamedParameterJdbcTemplate jdbc;

    public LeadJourneyService(JdbcTemplate jdbc) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    @Transactional(readOnly = true)
    public LeadJourneyResponse journey(LocalDate from, LocalDate to, UUID ownerId, UserPrincipal caller) {
        boolean seesAll = SEES_ALL.contains(caller.role());
        UUID scope = seesAll ? ownerId : caller.id();
        String scopeLabel = seesAll ? (scope == null ? "TEAM" : "OWNER") : "SELF";

        LocalDate end = to == null ? LocalDate.now(IST) : to;
        LocalDate start = from == null ? end.minusDays(29) : from;
        if (start.isAfter(end)) {
            throw new BadRequestException("from must be on or before to");
        }
        if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) {
            throw new BadRequestException("Window is limited to " + MAX_DAYS + " days");
        }
        boolean daily = ChronoUnit.DAYS.between(start, end) + 1 <= DAILY_UP_TO_DAYS;

        MapSqlParameterSource p = new MapSqlParameterSource()
                .addValue("from", Timestamp.from(start.atStartOfDay(IST).toInstant()))
                .addValue("to", Timestamp.from(end.plusDays(1).atStartOfDay(IST).toInstant()))
                .addValue("owner", scope);

        Map<String, Object> t = jdbc.queryForMap(COHORT + " SELECT " + COUNTS + " FROM f", p);
        LeadJourneyResponse.Funnel funnel = new LeadJourneyResponse.Funnel(
                l(t.get("created")), l(t.get("contacted")), l(t.get("qualified")), l(t.get("quoted")),
                l(t.get("booked")), l(t.get("lost")), l(t.get("still_open")));
        LeadJourneyResponse.Speed speed = new LeadJourneyResponse.Speed(
                d(t.get("median_ttc")), d(t.get("p90_ttc")), l(t.get("with_contact")),
                l(t.get("within15")), l(t.get("within60")),
                l(t.get("created")) - l(t.get("contacted")));

        return new LeadJourneyResponse(
                scopeLabel, scope, start, end, daily ? "day" : "week", Instant.now(),
                funnel, speed,
                reps(p, scope),
                sources(p),
                lostReasons(p),
                trend(p, start, end, daily),
                atRisk(p));
    }

    private List<LeadJourneyResponse.RepRow> reps(MapSqlParameterSource p, UUID scope) {
        Map<UUID, Map<String, Object>> cohort = new HashMap<>();
        Map<String, Object> unassignedCohort = null;
        for (Map<String, Object> row : jdbc.queryForList(
                COHORT + " SELECT f.owner_id, " + COUNTS + " FROM f GROUP BY f.owner_id", p)) {
            UUID owner = (UUID) row.get("owner_id");
            if (owner == null) unassignedCohort = row;
            else cohort.put(owner, row);
        }

        Map<UUID, Map<String, Object>> now = new HashMap<>();
        Map<String, Object> unassignedNow = null;
        for (Map<String, Object> row : jdbc.queryForList("""
                SELECT l.owner_id,
                       count(*) AS open_now,
                       count(*) FILTER (WHERE l.follow_up_at IS NULL AND l.follow_up_date IS NULL
                                          AND NOT (l.status = 'NEW' AND l.last_contacted_at IS NULL
                                                   AND COALESCE(l.call_count, 0) = 0)) AS no_next_step,
                       count(*) FILTER (WHERE COALESCE(l.last_contacted_at, l.created_at)
                                              < now() - interval '7 days') AS idle7d
                  FROM leads l
                 WHERE l.deleted_at IS NULL
                   AND l.status IN ('NEW','INTERESTED','QUOTATION_SENT')
                   AND """ + SCOPE + " GROUP BY l.owner_id", p)) {
            UUID owner = (UUID) row.get("owner_id");
            if (owner == null) unassignedNow = row;
            else now.put(owner, row);
        }

        Map<UUID, String> names = new HashMap<>();
        Set<UUID> roster = new LinkedHashSet<>();
        for (Map<String, Object> u : jdbc.queryForList(
                "SELECT id, full_name, role, is_active FROM users", new MapSqlParameterSource())) {
            UUID id = (UUID) u.get("id");
            names.put(id, (String) u.get("full_name"));
            if ("SALES".equals(u.get("role")) && Boolean.TRUE.equals(u.get("is_active"))) {
                roster.add(id);
            }
        }

        Set<UUID> ids = new LinkedHashSet<>();
        if (scope == null) ids.addAll(roster);
        else ids.add(scope);
        ids.addAll(cohort.keySet());
        ids.addAll(now.keySet());

        List<LeadJourneyResponse.RepRow> rows = new ArrayList<>();
        for (UUID id : ids) {
            rows.add(repRow(id, names.getOrDefault(id, "Former user"), cohort.get(id), now.get(id)));
        }
        rows.sort(Comparator.comparingLong(LeadJourneyResponse.RepRow::created).reversed()
                .thenComparing(r -> r.fullName() == null ? "" : r.fullName()));
        if (scope == null && (unassignedCohort != null || unassignedNow != null)) {
            rows.add(repRow(null, "Unassigned", unassignedCohort, unassignedNow));
        }
        return rows;
    }

    private static LeadJourneyResponse.RepRow repRow(UUID id, String name,
                                                     Map<String, Object> c, Map<String, Object> n) {
        Map<String, Object> cohort = c == null ? Map.of() : c;
        Map<String, Object> now = n == null ? Map.of() : n;
        return new LeadJourneyResponse.RepRow(
                id, name,
                l(cohort.get("created")), l(cohort.get("contacted")), l(cohort.get("qualified")),
                l(cohort.get("quoted")), l(cohort.get("booked")), l(cohort.get("lost")),
                d(cohort.get("median_ttc")), l(cohort.get("within60")),
                l(now.get("open_now")), l(now.get("no_next_step")), l(now.get("idle7d")));
    }

    private List<LeadJourneyResponse.SourceRow> sources(MapSqlParameterSource p) {
        return jdbc.query(COHORT + " SELECT f.source, " + COUNTS
                        + " FROM f GROUP BY f.source ORDER BY count(*) DESC, f.source",
                p,
                (rs, i) -> new LeadJourneyResponse.SourceRow(
                        rs.getString("source"),
                        rs.getLong("created"),
                        rs.getLong("contacted"),
                        rs.getLong("qualified"),
                        rs.getLong("booked"),
                        rs.getLong("lost")));
    }

    /** Leads that went LOST inside the window, by reason (when the reason was set). */
    private List<LeadJourneyResponse.LostReasonRow> lostReasons(MapSqlParameterSource p) {
        return jdbc.query("""
                SELECT l.lost_reason AS reason, count(*) AS n
                  FROM leads l
                 WHERE l.deleted_at IS NULL
                   AND l.status = 'LOST'
                   AND l.lost_reason IS NOT NULL
                   AND """ + SCOPE + """

                   AND COALESCE((SELECT max(a.created_at) FROM audit_log a
                                  WHERE a.entity = 'LEAD' AND a.entity_id = l.id AND a.field = 'lost_reason'),
                                l.updated_at) >= CAST(:from AS timestamptz)
                   AND COALESCE((SELECT max(a.created_at) FROM audit_log a
                                  WHERE a.entity = 'LEAD' AND a.entity_id = l.id AND a.field = 'lost_reason'),
                                l.updated_at) <  CAST(:to AS timestamptz)
                 GROUP BY l.lost_reason
                 ORDER BY n DESC, l.lost_reason
                """,
                p,
                (rs, i) -> new LeadJourneyResponse.LostReasonRow(rs.getString("reason"), rs.getLong("n")));
    }

    private List<LeadJourneyResponse.TrendPoint> trend(MapSqlParameterSource p, LocalDate start, LocalDate end,
                                                       boolean daily) {
        String bucket = daily
                ? "(%s AT TIME ZONE 'Asia/Kolkata')::date"
                : "date_trunc('week', %s AT TIME ZONE 'Asia/Kolkata')::date";

        Map<LocalDate, long[]> points = new LinkedHashMap<>();
        LocalDate cursor = daily ? start : start.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        while (!cursor.isAfter(end)) {
            points.put(cursor, new long[5]);
            cursor = daily ? cursor.plusDays(1) : cursor.plusWeeks(1);
        }

        fill(points, 0, """
                SELECT %s AS bucket, count(*) AS n
                  FROM leads l
                 WHERE l.deleted_at IS NULL
                   AND l.created_at >= CAST(:from AS timestamptz) AND l.created_at < CAST(:to AS timestamptz)
                   AND %s
                 GROUP BY 1
                """.formatted(bucket.formatted("l.created_at"), SCOPE), p);
        fill(points, 1, """
                SELECT %s AS bucket, count(*) AS n
                  FROM lead_call_attempts c
                  JOIN leads l ON l.id = c.lead_id
                 WHERE c.created_at >= CAST(:from AS timestamptz) AND c.created_at < CAST(:to AS timestamptz)
                   AND l.deleted_at IS NULL
                   AND %s
                 GROUP BY 1
                """.formatted(bucket.formatted("c.created_at"), SCOPE), p);
        String auditSql = """
                SELECT %s AS bucket, count(DISTINCT a.entity_id) AS n
                  FROM audit_log a
                  JOIN leads l ON l.id = a.entity_id
                 WHERE a.entity = 'LEAD' AND a.field = '%s' %s
                   AND a.created_at >= CAST(:from AS timestamptz) AND a.created_at < CAST(:to AS timestamptz)
                   AND l.deleted_at IS NULL
                   AND %s
                 GROUP BY 1
                """;
        String auditBucket = bucket.formatted("a.created_at");
        fill(points, 2, auditSql.formatted(auditBucket, "status", "AND a.new_value = 'INTERESTED'", SCOPE), p);
        fill(points, 3, auditSql.formatted(auditBucket, "status", "AND a.new_value = 'BOOKING_CONFIRMED'", SCOPE), p);
        fill(points, 4, auditSql.formatted(auditBucket, "lost_reason", "", SCOPE), p);

        List<LeadJourneyResponse.TrendPoint> out = new ArrayList<>();
        points.forEach((date, v) -> out.add(new LeadJourneyResponse.TrendPoint(date, v[0], v[1], v[2], v[3], v[4])));
        return out;
    }

    private void fill(Map<LocalDate, long[]> points, int slot, String sql, MapSqlParameterSource p) {
        jdbc.query(sql, p, rs -> {
            java.sql.Date day = rs.getDate("bucket");
            if (day == null) return;
            long[] v = points.get(day.toLocalDate());
            if (v != null) v[slot] += rs.getLong("n");
        });
    }

    private List<LeadJourneyResponse.AtRiskLead> atRisk(MapSqlParameterSource p) {
        Instant now = Instant.now();
        return jdbc.query("""
                SELECT * FROM (
                  SELECT l.id, l.customer_name, l.status, l.source, l.owner_id, u.full_name AS owner_name,
                         COALESCE(l.last_contacted_at, l.created_at) AS last_touch,
                         %s AS fu_at
                    FROM leads l
                    LEFT JOIN users u ON u.id = l.owner_id
                   WHERE l.deleted_at IS NULL
                     AND l.status IN ('INTERESTED','QUOTATION_SENT')
                     AND %s
                ) r
                 WHERE r.fu_at IS NULL
                    OR r.fu_at < now() - interval '1 day'
                    OR r.last_touch < now() - interval '7 days'
                 ORDER BY CASE r.status WHEN 'QUOTATION_SENT' THEN 0 ELSE 1 END, r.last_touch ASC
                 LIMIT 25
                """.formatted(FU_AT, SCOPE),
                p,
                (rs, i) -> {
                    Instant lastTouch = rs.getTimestamp("last_touch").toInstant();
                    Timestamp fu = rs.getTimestamp("fu_at");
                    Instant fuAt = fu == null ? null : fu.toInstant();
                    long idle = Math.max(0, Duration.between(lastTouch, now).toDays());
                    String reason;
                    if (fuAt == null) {
                        reason = "No next step scheduled";
                    } else if (fuAt.isBefore(now.minus(Duration.ofDays(1)))) {
                        reason = "Follow-up overdue " + Math.max(1, Duration.between(fuAt, now).toDays()) + "d";
                    } else {
                        reason = "No contact in " + idle + "d";
                    }
                    return new LeadJourneyResponse.AtRiskLead(
                            rs.getObject("id", UUID.class),
                            rs.getString("customer_name"),
                            rs.getString("status"),
                            rs.getString("source"),
                            rs.getObject("owner_id", UUID.class),
                            rs.getString("owner_name"),
                            lastTouch,
                            idle,
                            fuAt,
                            reason);
                });
    }

    private static long l(Object o) {
        return o == null ? 0L : ((Number) o).longValue();
    }

    private static Double d(Object o) {
        return o == null ? null : Math.round(((Number) o).doubleValue() * 10.0) / 10.0;
    }
}
