package com.securetravels.crm.task;

import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ForbiddenException;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TaskServiceTest {

    @Mock private TaskRepository tasks;
    @Mock private LeadRepository leads;
    @Mock private UserRepository users;
    @Mock private LeadScoringService scoring;
    @Mock private NotificationRepository notifications;

    private TaskService service;
    private UserPrincipal manager;
    private UserPrincipal sales;

    @BeforeEach
    void setUp() {
        service = new TaskService(tasks, leads, users, scoring, notifications);
        manager = new UserPrincipal(UUID.randomUUID(), "m@toh.in", "Mgr", Role.MANAGER, true);
        sales = new UserPrincipal(UUID.randomUUID(), "s@toh.in", "Ravi", Role.SALES, true);
        lenient().when(tasks.save(any(Task.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(users.findById(manager.id()))
                .thenReturn(Optional.of(user("Mgr", Role.MANAGER, manager.id())));
    }

    private static User user(String name, Role role, UUID id) {
        User u = new User(name.toLowerCase() + "@toh.in", "pw", name, role, "9876500000");
        ReflectionTestUtils.setField(u, "id", id);
        return u;
    }

    private static TaskCreateRequest request(UUID assignee, Boolean team) {
        return new TaskCreateRequest("Call every quoted lead", "Before 6pm",
                Instant.now().plus(3, ChronoUnit.HOURS), Task.Priority.HIGH, null, assignee, team);
    }

    @Test
    void salesCannotAssignTasks() {
        assertThatThrownBy(() -> service.create(request(UUID.randomUUID(), false), sales))
                .isInstanceOf(ForbiddenException.class);
        verify(tasks, never()).save(any());
    }

    @Test
    void mustPickExactlyOneTarget() {
        assertThatThrownBy(() -> service.create(request(null, false), manager))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.create(request(UUID.randomUUID(), true), manager))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void rejectsDueTimeInThePast() {
        TaskCreateRequest past = new TaskCreateRequest("Late", null,
                Instant.now().minus(2, ChronoUnit.HOURS), null, null, UUID.randomUUID(), false);
        assertThatThrownBy(() -> service.create(past, manager)).isInstanceOf(BadRequestException.class);
    }

    @Test
    void assignsToOneMemberWithoutSlaEscalation() {
        UUID id = UUID.randomUUID();
        when(users.findById(id)).thenReturn(Optional.of(user("Ravi", Role.SALES, id)));

        List<TaskResponse> out = service.create(request(id, false), manager);

        assertThat(out).hasSize(1);
        ArgumentCaptor<Task> saved = ArgumentCaptor.forClass(Task.class);
        verify(tasks).save(saved.capture());
        Task t = saved.getValue();
        assertThat(t.getAssigneeId()).isEqualTo(id);
        assertThat(t.getCreatedBy()).isEqualTo(manager.id());
        assertThat(t.getSlaDeadline()).as("manager tasks never auto-escalate").isNull();
        assertThat(t.getAssignmentId()).isNull();
        assertThat(t.getPriority()).isEqualTo(Task.Priority.HIGH);
        verify(notifications).save(any(Notification.class));
    }

    @Test
    void teamAssignmentCreatesOneRowPerMemberSharingAnAssignmentId() {
        User a = user("Anita", Role.SALES, UUID.randomUUID());
        User b = user("Ravi", Role.SALES, UUID.randomUUID());
        when(users.findByIsActiveTrueAndRoleIn(any())).thenReturn(List.of(a, b));

        service.create(request(null, true), manager);

        ArgumentCaptor<Task> saved = ArgumentCaptor.forClass(Task.class);
        verify(tasks, times(2)).save(saved.capture());
        List<Task> rows = saved.getAllValues();
        assertThat(rows).extracting(Task::getAssigneeId).containsExactlyInAnyOrder(a.getId(), b.getId());
        assertThat(rows.get(0).getAssignmentId()).isNotNull().isEqualTo(rows.get(1).getAssignmentId());
    }

    @Test
    void completingRecordsWhoAndOutcome() {
        Task task = new Task(null, sales.id(), Task.Type.CUSTOM, Instant.now(), null);
        when(tasks.findById(any())).thenReturn(Optional.of(task));

        service.complete(UUID.randomUUID(), "Done — 4 quotes chased", sales);

        assertThat(task.getStatus()).isEqualTo(Task.Status.COMPLETED);
        assertThat(task.getCompletedBy()).isEqualTo(sales.id());
        assertThat(task.getCompletionNotes()).contains("4 quotes");
    }

    @Test
    void salesCannotCompleteSomeoneElsesTask() {
        Task task = new Task(null, UUID.randomUUID(), Task.Type.CUSTOM, Instant.now(), null);
        when(tasks.findById(any())).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.complete(UUID.randomUUID(), "x", sales))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void automationTasksCannotBeCancelled() {
        Task task = new Task(null, sales.id(), Task.Type.INITIAL_CALL, Instant.now(), Instant.now());
        when(tasks.findById(any())).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.cancel(UUID.randomUUID(), manager))
                .isInstanceOf(BadRequestException.class);
    }
}
