package com.securetravels.crm.task;

import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.util.XssSanitizer;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.lead.LeadScoringService;
import com.securetravels.crm.notification.Notification;
import com.securetravels.crm.notification.NotificationRepository;
import com.securetravels.crm.task.dto.TaskCreateRequest;
import com.securetravels.crm.task.dto.TaskResponse;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.User;
import com.securetravels.crm.user.UserPrincipal;
import com.securetravels.crm.user.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class TaskService {

    private static final Set<Role> SEES_ALL = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO);
    /** Who a manager may hand work to. */
    private static final Set<Role> ASSIGNABLE = EnumSet.of(Role.SALES, Role.OPS, Role.MANAGER);
    private static final String TASKS_LINK = "/follow-ups?tab=tasks";

    private final TaskRepository tasks;
    private final LeadRepository leads;
    private final UserRepository users;
    private final LeadScoringService scoring;
    private final NotificationRepository notifications;

    public TaskService(TaskRepository tasks, LeadRepository leads, UserRepository users,
                       LeadScoringService scoring, NotificationRepository notifications) {
        this.tasks = tasks;
        this.leads = leads;
        this.users = users;
        this.scoring = scoring;
        this.notifications = notifications;
    }

    @Transactional(readOnly = true)
    public List<TaskResponse> list(UUID leadId, Task.Status status, UserPrincipal caller) {
        List<Task> rows;
        if (leadId != null) {
            rows = tasks.findByLeadIdOrderByDueAtAsc(leadId);
        } else if (SEES_ALL.contains(caller.role())) {
            rows = status == null ? tasks.findTop50ByOrderByDueAtAsc()
                    : tasks.findTop50ByStatusOrderByDueAtAsc(status);
        } else {
            rows = status == null ? tasks.findTop20ByAssigneeIdOrderByDueAtAsc(caller.id())
                    : tasks.findTop20ByAssigneeIdAndStatusOrderByDueAtAsc(caller.id(), status);
        }
        return toResponses(rows.stream()
                .filter(t -> SEES_ALL.contains(caller.role()) || t.getAssigneeId().equals(caller.id()))
                .toList());
    }

    /**
     * Desk list. Sales are always scoped to themselves; managers may filter by member.
     *
     * @param scope  {@code open} (pending + overdue) or {@code done} (completed in the last {@code days})
     * @param source {@code manager}, {@code system} or {@code all}
     */
    @Transactional(readOnly = true)
    public List<TaskResponse> desk(String scope, UUID assigneeId, String source, int days, int limit,
                                   UserPrincipal caller) {
        UUID assignee = SEES_ALL.contains(caller.role()) ? assigneeId : caller.id();
        String src = switch (source == null ? "all" : source.toLowerCase()) {
            case "manager" -> "manager";
            case "system" -> "system";
            default -> "all";
        };
        int size = Math.min(Math.max(limit, 1), 500);
        List<Task> rows;
        if ("done".equalsIgnoreCase(scope)) {
            int window = Math.min(Math.max(days, 1), 60);
            rows = tasks.findDoneForDesk(Instant.now().minus(window, ChronoUnit.DAYS), assignee, src,
                    PageRequest.of(0, size));
        } else {
            rows = tasks.findOpenForDesk(EnumSet.of(Task.Status.PENDING, Task.Status.OVERDUE), assignee, src,
                    PageRequest.of(0, size));
        }
        return toResponses(rows);
    }

    /**
     * Manager assigns one task to a member, or the same task to every active
     * sales member (one row each, sharing an assignment id so progress is visible).
     */
    @Transactional
    public List<TaskResponse> create(TaskCreateRequest request, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role())) {
            throw new ForbiddenException("Only managers can assign tasks");
        }
        boolean team = Boolean.TRUE.equals(request.assignToTeam());
        if (team == (request.assigneeId() != null)) {
            throw new BadRequestException("Choose one team member or the whole team");
        }
        Instant now = Instant.now();
        if (request.dueAt().isBefore(now.minus(5, ChronoUnit.MINUTES))) {
            throw new BadRequestException("Due time is in the past");
        }
        String title = XssSanitizer.text(request.title());
        if (title == null || title.isBlank()) {
            throw new BadRequestException("title is required");
        }
        if (request.leadId() != null) {
            Lead lead = leads.findById(request.leadId())
                    .orElseThrow(() -> new NotFoundException("Lead not found: " + request.leadId()));
            if (lead.isDeleted()) {
                throw new BadRequestException("Lead is archived");
            }
        }

        List<User> targets;
        if (team) {
            targets = users.findByIsActiveTrueAndRoleIn(EnumSet.of(Role.SALES));
            if (targets.isEmpty()) {
                throw new BadRequestException("No active sales members to assign to");
            }
        } else {
            User one = users.findById(request.assigneeId())
                    .orElseThrow(() -> new NotFoundException("User not found: " + request.assigneeId()));
            if (!one.isActive() || !ASSIGNABLE.contains(one.getRole())) {
                throw new BadRequestException("This person cannot receive tasks");
            }
            targets = List.of(one);
        }

        String assignerName = users.findById(caller.id()).map(User::getFullName).orElse("A manager");
        String notes = request.notes() == null || request.notes().isBlank()
                ? null : XssSanitizer.text(request.notes());
        UUID assignmentId = team ? UUID.randomUUID() : null;
        List<Task> saved = new ArrayList<>();
        for (User target : targets) {
            Task task = new Task(request.leadId(), target.getId(), Task.Type.CUSTOM, request.dueAt(), null);
            task.setTitle(title);
            task.setNotes(notes);
            task.setPriority(request.priority());
            task.setCreatedBy(caller.id());
            task.setAssignmentId(assignmentId);
            saved.add(tasks.save(task));
            notifications.save(new Notification(target.getId(), Notification.Channel.IN_APP,
                    "New task from " + assignerName,
                    title + " — due " + request.dueAt(),
                    request.leadId() == null ? TASKS_LINK : "/leads/" + request.leadId()));
        }
        return toResponses(saved);
    }

    @Transactional
    public TaskResponse complete(UUID id, UserPrincipal caller) {
        return complete(id, null, caller);
    }

    @Transactional
    public TaskResponse complete(UUID id, String outcomeNotes, UserPrincipal caller) {
        Task task = tasks.findById(id).orElseThrow(() -> new NotFoundException("Task not found: " + id));
        if (!SEES_ALL.contains(caller.role()) && !task.getAssigneeId().equals(caller.id())) {
            throw new ForbiddenException("You can only complete tasks assigned to you");
        }
        if (task.getStatus() == Task.Status.CANCELLED) {
            throw new BadRequestException("This task was cancelled");
        }
        if (task.getStatus() != Task.Status.COMPLETED) {
            Instant now = Instant.now();
            String cleaned = outcomeNotes == null || outcomeNotes.isBlank()
                    ? null : XssSanitizer.text(outcomeNotes);
            task.complete(now, caller.id(), cleaned);
            if (task.getLeadId() != null) {
                leads.findById(task.getLeadId()).ifPresent(lead -> {
                    if (task.getType() == Task.Type.INITIAL_CALL) {
                        lead.setLastContactedAt(now);
                        lead.incrementCallCount();
                    }
                    lead.setHeat(scoring.score(lead));
                    leads.save(lead);
                });
            }
        }
        return toResponses(List.of(task)).get(0);
    }

    /** Manager withdraws a manager-assigned task that is still open. */
    @Transactional
    public TaskResponse cancel(UUID id, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role())) {
            throw new ForbiddenException("Only managers can cancel assigned tasks");
        }
        Task task = tasks.findById(id).orElseThrow(() -> new NotFoundException("Task not found: " + id));
        if (task.getCreatedBy() == null) {
            throw new BadRequestException("Automation tasks close themselves; complete it instead");
        }
        if (task.getStatus() == Task.Status.COMPLETED) {
            throw new BadRequestException("Task is already completed");
        }
        task.cancel();
        return toResponses(List.of(task)).get(0);
    }

    /** Batched name lookups (the desk lists up to a few hundred rows). */
    private List<TaskResponse> toResponses(List<Task> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Set<UUID> userIds = new HashSet<>();
        Set<UUID> leadIds = new HashSet<>();
        Set<UUID> assignmentIds = new HashSet<>();
        for (Task t : rows) {
            userIds.add(t.getAssigneeId());
            if (t.getCreatedBy() != null) userIds.add(t.getCreatedBy());
            if (t.getCompletedBy() != null) userIds.add(t.getCompletedBy());
            if (t.getLeadId() != null) leadIds.add(t.getLeadId());
            if (t.getAssignmentId() != null) assignmentIds.add(t.getAssignmentId());
        }
        Map<UUID, String> userNames = users.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, User::getFullName, (a, b) -> a));
        Map<UUID, String> leadNames = leadIds.isEmpty() ? Map.of()
                : leads.findAllById(leadIds).stream()
                        .collect(Collectors.toMap(Lead::getId, Lead::getCustomerName, (a, b) -> a));

        Map<UUID, int[]> progress = new HashMap<>(); // [total, done]
        if (!assignmentIds.isEmpty()) {
            for (Object[] row : tasks.countByAssignment(assignmentIds)) {
                UUID assignment = (UUID) row[0];
                Task.Status st = (Task.Status) row[1];
                int n = ((Number) row[2]).intValue();
                if (st == Task.Status.CANCELLED) continue;
                int[] p = progress.computeIfAbsent(assignment, k -> new int[2]);
                p[0] += n;
                if (st == Task.Status.COMPLETED) p[1] += n;
            }
        }

        List<TaskResponse> out = new ArrayList<>(rows.size());
        for (Task t : rows) {
            int[] p = t.getAssignmentId() == null ? null : progress.get(t.getAssignmentId());
            out.add(new TaskResponse(
                    t.getId(), t.getLeadId(),
                    t.getLeadId() == null ? null : leadNames.get(t.getLeadId()),
                    t.getAssigneeId(), userNames.get(t.getAssigneeId()),
                    t.getType(), t.getStatus(), t.getDueAt(), t.getSlaDeadline(),
                    t.getCompletedAt(), t.getEscalatedAt(), t.getNotes(),
                    t.getTitle(), t.getPriority(),
                    t.getCreatedBy(), t.getCreatedBy() == null ? null : userNames.get(t.getCreatedBy()),
                    t.getCompletedBy(), t.getCompletedBy() == null ? null : userNames.get(t.getCompletedBy()),
                    t.getCompletionNotes(), t.getAssignmentId(),
                    p == null ? null : p[0], p == null ? null : p[1]));
        }
        return out;
    }
}
