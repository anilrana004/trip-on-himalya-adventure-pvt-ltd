package com.securetravels.crm.automation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.securetravels.crm.automation.definition.StepDefinition;
import com.securetravels.crm.automation.definition.TriggerDefinition;
import com.securetravels.crm.automation.definition.WorkflowDefinition;
import com.securetravels.crm.automation.runtime.WorkflowRunFailure;
import com.securetravels.crm.automation.runtime.WorkflowRunFailureRepository;
import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.user.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class AutomationMonitorService {

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final WorkflowService workflowService;
    private final WorkflowRunFailureRepository failureRepo;
    private final AuditService audit;

    public AutomationMonitorService(JdbcTemplate jdbc, ObjectMapper mapper,
                                    WorkflowService workflowService,
                                    WorkflowRunFailureRepository failureRepo,
                                    AuditService audit) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.workflowService = workflowService;
        this.failureRepo = failureRepo;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public AutomationOverviewResponse getOverview() {
        String outboxSql = """
                SELECT COUNT(*) FILTER (WHERE status = 'PENDING') AS pending_cnt,
                       COUNT(*) FILTER (WHERE status = 'PROCESSING') AS processing_cnt,
                       COUNT(*) FILTER (WHERE status = 'PROCESSED' AND processed_at >= now() - interval '24 hours') AS processed_24h,
                       COUNT(*) FILTER (WHERE status = 'FAILED') AS failed_cnt
                  FROM automation_events
                """;
        OutboxCounts outbox = jdbc.queryForObject(outboxSql,
                (rs, rn) -> new OutboxCounts(
                        rs.getLong("pending_cnt"),
                        rs.getLong("processing_cnt"),
                        rs.getLong("processed_24h"),
                        rs.getLong("failed_cnt")));

        String wfSql = """
                WITH latest_ver AS (
                    SELECT DISTINCT ON (wv.workflow_id)
                           wv.workflow_id,
                           wv.id AS version_id,
                           wv.version_number,
                           wv.status,
                           wv.definition::text AS definition_json,
                           wv.published_at
                      FROM workflow_versions wv
                     WHERE wv.status <> 'ARCHIVED'
                     ORDER BY wv.workflow_id,
                              CASE wv.status WHEN 'ACTIVE' THEN 1 WHEN 'PAUSED' THEN 2 ELSE 3 END,
                              wv.version_number DESC
                ),
                run_stats AS (
                    SELECT workflow_id,
                           COUNT(*) AS total_runs,
                           COUNT(*) FILTER (WHERE status = 'RUNNING') AS running_cnt,
                           COUNT(*) FILTER (WHERE status = 'WAITING') AS waiting_cnt,
                           COUNT(*) FILTER (WHERE status = 'SUCCEEDED' AND started_at >= now() - interval '7 days') AS succeeded_7d,
                           COUNT(*) FILTER (WHERE status = 'FAILED' AND started_at >= now() - interval '7 days') AS failed_7d,
                           MAX(started_at) AS last_run_at
                      FROM workflow_runs
                     GROUP BY workflow_id
                ),
                fail_stats AS (
                    SELECT workflow_id, COUNT(*) AS open_failures
                      FROM workflow_run_failures
                     WHERE status = 'OPEN'
                     GROUP BY workflow_id
                )
                SELECT w.id,
                       w.slug,
                       w.name,
                       w.description,
                       lv.version_number,
                       lv.status,
                       lv.definition_json,
                       lv.published_at,
                       COALESCE(rs.total_runs, 0) AS total_runs,
                       COALESCE(rs.running_cnt, 0) AS running_cnt,
                       COALESCE(rs.waiting_cnt, 0) AS waiting_cnt,
                       COALESCE(rs.succeeded_7d, 0) AS succeeded_7d,
                       COALESCE(rs.failed_7d, 0) AS failed_7d,
                       rs.last_run_at,
                       COALESCE(fs.open_failures, 0) AS open_failures
                  FROM workflows w
                  LEFT JOIN latest_ver lv ON lv.workflow_id = w.id
                  LEFT JOIN run_stats rs ON rs.workflow_id = w.id
                  LEFT JOIN fail_stats fs ON fs.workflow_id = w.id
                 ORDER BY w.slug ASC
                """;

        List<WorkflowRow> workflows = jdbc.query(wfSql, (rs, rn) -> {
            String defJson = rs.getString("definition_json");
            ParsedDef parsed = parseDefinition(defJson);
            Integer verNum = rs.getObject("version_number") == null ? null : rs.getInt("version_number");
            return new WorkflowRow(
                    rs.getObject("id", UUID.class),
                    rs.getString("slug"),
                    rs.getString("name"),
                    rs.getString("description"),
                    verNum,
                    rs.getString("status"),
                    toInstant(rs.getTimestamp("published_at")),
                    parsed.triggerKind(),
                    parsed.triggerSummary(),
                    parsed.steps().size(),
                    parsed.steps(),
                    rs.getLong("total_runs"),
                    rs.getLong("running_cnt"),
                    rs.getLong("waiting_cnt"),
                    rs.getLong("succeeded_7d"),
                    rs.getLong("failed_7d"),
                    rs.getLong("open_failures"),
                    toInstant(rs.getTimestamp("last_run_at")));
        });

        long openFailures = workflows.stream().mapToLong(WorkflowRow::openFailures).sum();
        long runningTotal = workflows.stream().mapToLong(WorkflowRow::runningCount).sum();
        long waitingTotal = workflows.stream().mapToLong(WorkflowRow::waitingCount).sum();
        long succeeded7d = workflows.stream().mapToLong(WorkflowRow::succeeded7d).sum();
        long failed7d = workflows.stream().mapToLong(WorkflowRow::failed7d).sum();

        return new AutomationOverviewResponse(
                outbox,
                new RunHealthCounts(runningTotal, waitingTotal, succeeded7d, failed7d, openFailures),
                workflows);
    }

    @Transactional(readOnly = true)
    public List<WorkflowRunRow> getRuns(UUID workflowId, String status, int limit) {
        int clamped = Math.min(Math.max(limit, 1), 100);
        String st = status == null || status.isBlank() ? null : status.trim().toUpperCase(Locale.ROOT);
        String sql = """
                SELECT r.id,
                       r.workflow_id,
                       r.entity,
                       r.subject_id,
                       CASE
                           WHEN UPPER(r.entity) = 'LEAD' THEN COALESCE(l.customer_name, r.subject_id::text)
                           WHEN UPPER(r.entity) = 'BOOKING' THEN COALESCE(b.booking_ref, r.subject_id::text)
                           ELSE r.subject_id::text
                       END AS subject_label,
                       r.trigger_event,
                       r.status,
                       r.position,
                       r.last_error,
                       r.started_at,
                       r.finished_at
                  FROM workflow_runs r
                  LEFT JOIN leads l ON UPPER(r.entity) = 'LEAD' AND l.id = r.subject_id
                  LEFT JOIN bookings b ON UPPER(r.entity) = 'BOOKING' AND b.id = r.subject_id
                 WHERE r.workflow_id = ?
                   AND (CAST(? AS varchar) IS NULL OR r.status = ?)
                 ORDER BY r.started_at DESC
                 LIMIT ?
                """;
        return jdbc.query(sql, (rs, rn) -> new WorkflowRunRow(
                rs.getObject("id", UUID.class),
                rs.getObject("workflow_id", UUID.class),
                rs.getString("entity"),
                rs.getObject("subject_id", UUID.class),
                rs.getString("subject_label"),
                rs.getString("trigger_event"),
                rs.getString("status"),
                rs.getString("position"),
                rs.getString("last_error"),
                toInstant(rs.getTimestamp("started_at")),
                toInstant(rs.getTimestamp("finished_at"))),
                workflowId, st, st, clamped);
    }

    @Transactional(readOnly = true)
    public List<WorkflowFailureRow> getFailures(String status, int limit) {
        int clamped = Math.min(Math.max(limit, 1), 100);
        String st = status == null || status.isBlank() ? "OPEN" : status.trim().toUpperCase(Locale.ROOT);
        if ("ALL".equals(st)) st = null;
        String sql = """
                SELECT f.id,
                       f.run_id,
                       f.step_id,
                       f.workflow_id,
                       w.slug AS workflow_slug,
                       w.name AS workflow_name,
                       f.entity,
                       f.subject_id,
                       CASE
                           WHEN UPPER(f.entity) = 'LEAD' THEN COALESCE(l.customer_name, f.subject_id::text)
                           WHEN UPPER(f.entity) = 'BOOKING' THEN COALESCE(b.booking_ref, f.subject_id::text)
                           ELSE f.subject_id::text
                       END AS subject_label,
                       f.error,
                       f.attempts,
                       f.status,
                       f.created_at
                  FROM workflow_run_failures f
                  LEFT JOIN workflows w ON w.id = f.workflow_id
                  LEFT JOIN leads l ON UPPER(f.entity) = 'LEAD' AND l.id = f.subject_id
                  LEFT JOIN bookings b ON UPPER(f.entity) = 'BOOKING' AND b.id = f.subject_id
                 WHERE (CAST(? AS varchar) IS NULL OR f.status = ?)
                 ORDER BY f.created_at DESC
                 LIMIT ?
                """;
        return jdbc.query(sql, (rs, rn) -> new WorkflowFailureRow(
                rs.getObject("id", UUID.class),
                rs.getObject("run_id", UUID.class),
                rs.getString("step_id"),
                rs.getObject("workflow_id", UUID.class),
                rs.getString("workflow_slug"),
                rs.getString("workflow_name"),
                rs.getString("entity"),
                rs.getObject("subject_id", UUID.class),
                rs.getString("subject_label"),
                rs.getString("error"),
                rs.getInt("attempts"),
                rs.getString("status"),
                toInstant(rs.getTimestamp("created_at"))),
                st, st, clamped);
    }

    @Transactional
    public WorkflowFailureRow resolveFailure(UUID failureId, UserPrincipal caller) {
        WorkflowRunFailure failure = failureRepo.findById(failureId)
                .orElseThrow(() -> new NotFoundException("Workflow failure not found"));
        if (failure.getStatus() == WorkflowRunFailure.Status.RESOLVED) {
            throw new BadRequestException("Failure is already resolved");
        }
        failure.resolve();
        failureRepo.saveAndFlush(failure);
        audit.statusChange("WORKFLOW_FAILURE", failureId, "status", "OPEN", "RESOLVED");
        return getFailures("ALL", 100).stream()
                .filter(r -> r.id().equals(failureId))
                .findFirst()
                .orElse(new WorkflowFailureRow(
                        failure.getId(), failure.getRunId(), failure.getStepId(), failure.getWorkflowId(),
                        null, null, failure.getEntity(), failure.getSubjectId(),
                        failure.getSubjectId().toString(), failure.getError(),
                        failure.getAttempts(), failure.getStatus().name(), Instant.now()));
    }

    public WorkflowStatusMutationResponse pause(UUID workflowId, UserPrincipal caller) {
        try {
            var v = workflowService.pause(workflowId, caller.id());
            return new WorkflowStatusMutationResponse(workflowId, v.getVersionNumber(), v.getStatus().name());
        } catch (WorkflowStateException ex) {
            throw new BadRequestException(ex.getMessage());
        }
    }

    public WorkflowStatusMutationResponse resume(UUID workflowId, UserPrincipal caller) {
        try {
            var v = workflowService.resume(workflowId, caller.id());
            return new WorkflowStatusMutationResponse(workflowId, v.getVersionNumber(), v.getStatus().name());
        } catch (WorkflowStateException ex) {
            throw new BadRequestException(ex.getMessage());
        }
    }

    private ParsedDef parseDefinition(String json) {
        if (json == null || json.isBlank()) {
            return new ParsedDef(null, "No definition", List.of());
        }
        try {
            WorkflowDefinition def = mapper.readValue(json, WorkflowDefinition.class);
            TriggerDefinition t = def.trigger();
            String kind = t == null || t.kind() == null ? null : t.kind().name();
            String triggerSummary = switch (t == null || t.kind() == null ? "" : t.kind().name()) {
                case "EVENT" -> "On event: " + t.event();
                case "CRON" -> "Schedule: " + t.cron() + " (" + t.entity() + ")";
                case "DATE_OFFSET" -> (t.offsetDays() != null && t.offsetDays() >= 0
                        ? t.offsetDays() + "d before " : Math.abs(t.offsetDays()) + "d after ")
                        + t.entity() + "." + t.dateField();
                default -> "Manual / unknown";
            };
            List<StepSummary> steps = def.steps().stream()
                    .sorted((a, b) -> Integer.compare(a.order(), b.order()))
                    .map(AutomationMonitorService::summarizeStep)
                    .toList();
            return new ParsedDef(kind, triggerSummary, steps);
        } catch (Exception ex) {
            return new ParsedDef(null, "Stored definition", List.of());
        }
    }

    private static StepSummary summarizeStep(StepDefinition step) {
        String action = step.action() == null ? "STEP" : step.action().name();
        Map<String, Object> cfg = step.config();
        String desc = switch (action) {
            case "CREATE_TASK" -> "Create task " + cfg.getOrDefault("taskType", cfg.getOrDefault("type", ""));
            case "CANCEL_OPEN_TASKS" -> "Cancel open tasks";
            case "ASSIGN_OWNER" -> "Assign owner";
            case "WAIT" -> "Wait " + cfg.getOrDefault("minutes", cfg.getOrDefault("hours", cfg.getOrDefault("days", "")))
                    + (cfg.containsKey("days") ? "d" : cfg.containsKey("hours") ? "h" : cfg.containsKey("minutes") ? "m" : "");
            case "SEND_MESSAGE" -> cfg.getOrDefault("channel", "Message") + " · "
                    + cfg.getOrDefault("templateCode", cfg.getOrDefault("template", ""));
            case "AI_SEND_MESSAGE" -> "AI agent · " + cfg.getOrDefault("channel", "EMAIL")
                    + " (" + cfg.getOrDefault("templateCode", "LEAD_FOLLOW_UP") + ")";
            case "NOTIFY_USER" -> "Notify " + cfg.getOrDefault("role", cfg.getOrDefault("target", "owner"));
            case "BRANCH" -> "Branch condition";
            case "UPDATE_FIELD" -> "Update " + cfg.getOrDefault("field", "field");
            case "ADD_TAG" -> "Add tag " + cfg.getOrDefault("tag", "");
            case "ENROLL_SEQUENCE" -> "Enroll sequence";
            case "REQUEST_APPROVAL" -> "Request approval (" + cfg.getOrDefault("role", "MANAGER") + ")";
            case "CALL_WEBHOOK" -> "Call webhook";
            case "STOP" -> "End workflow";
            default -> action.replace('_', ' ').toLowerCase(Locale.ROOT);
        };
        return new StepSummary(step.id(), step.order(), action, desc.trim());
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    private record ParsedDef(String triggerKind, String triggerSummary, List<StepSummary> steps) {}

    public record StepSummary(String id, int order, String action, String summary) {}

    public record OutboxCounts(long pending, long processing, long processed24h, long failed) {}

    public record RunHealthCounts(long running, long waiting, long succeeded7d, long failed7d, long openFailures) {}

    public record WorkflowRow(
            UUID id, String slug, String name, String description,
            Integer versionNumber, String status, Instant publishedAt,
            String triggerKind, String triggerSummary, int stepCount, List<StepSummary> steps,
            long totalRuns, long runningCount, long waitingCount,
            long succeeded7d, long failed7d, long openFailures, Instant lastRunAt
    ) {}

    public record AutomationOverviewResponse(
            OutboxCounts outbox,
            RunHealthCounts runs,
            List<WorkflowRow> workflows
    ) {}

    public record WorkflowRunRow(
            UUID id, UUID workflowId, String entity, UUID subjectId, String subjectLabel,
            String triggerEvent, String status, String position, String lastError,
            Instant startedAt, Instant finishedAt
    ) {}

    public record WorkflowFailureRow(
            UUID id, UUID runId, String stepId, UUID workflowId, String workflowSlug, String workflowName,
            String entity, UUID subjectId, String subjectLabel, String error, int attempts,
            String status, Instant createdAt
    ) {}

    public record WorkflowStatusMutationResponse(UUID workflowId, int versionNumber, String status) {}
}
