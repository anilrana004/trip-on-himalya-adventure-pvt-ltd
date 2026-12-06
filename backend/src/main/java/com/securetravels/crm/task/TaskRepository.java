package com.securetravels.crm.task;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TaskRepository extends JpaRepository<Task, UUID> {

    List<Task> findTop20ByAssigneeIdAndStatusOrderByDueAtAsc(UUID assigneeId, Task.Status status);

    List<Task> findTop20ByAssigneeIdOrderByDueAtAsc(UUID assigneeId);

    List<Task> findTop50ByStatusOrderByDueAtAsc(Task.Status status);

    List<Task> findTop50ByOrderByDueAtAsc();

    List<Task> findByLeadIdOrderByDueAtAsc(UUID leadId);

    /** Pending tasks whose due instant has passed (overdue sweep). */
    List<Task> findByStatusAndDueAtBefore(Task.Status status, Instant before);

    /** Pending tasks due between now and soon (due-soon reminders). */
    List<Task> findByStatusAndDueAtBetween(Task.Status status, Instant fromInclusive, Instant toExclusive);

    /** Tasks still pending at or past SLA (escalation sweep). */
    List<Task> findByStatusInAndSlaDeadlineBefore(List<Task.Status> statuses, Instant before);

    boolean existsByLeadIdAndTypeAndStatusIn(UUID leadId, Task.Type type, List<Task.Status> statuses);

    long countByLeadIdAndType(UUID leadId, Task.Type type);

    List<Task> findByLeadIdAndTypeAndStatusIn(UUID leadId, Task.Type type, List<Task.Status> statuses);

    /** All tasks of a lead in the given states (used by the booking-confirmed sweep). */
    List<Task> findByLeadIdAndStatusIn(UUID leadId, List<Task.Status> statuses);

    /** Payment-reminder dedupe/cancel for bookings (Module 5). */
    boolean existsByBookingIdAndTypeAndStatusIn(UUID bookingId, Task.Type type, List<Task.Status> statuses);

    List<Task> findByBookingIdAndTypeAndStatusIn(UUID bookingId, Task.Type type, List<Task.Status> statuses);

    /**
     * Desk list of still-open tasks (soonest due first). {@code source}:
     * {@code manager} = assigned by a manager, {@code system} = automation, anything else = all.
     */
    @Query("""
            select t from Task t
            where t.status in :statuses
              and (:assigneeId is null or t.assigneeId = :assigneeId)
              and (:source = 'all'
                   or (:source = 'manager' and t.createdBy is not null)
                   or (:source = 'system' and t.createdBy is null))
            order by t.dueAt asc
            """)
    List<Task> findOpenForDesk(@Param("statuses") Collection<Task.Status> statuses,
                               @Param("assigneeId") UUID assigneeId,
                               @Param("source") String source,
                               Pageable page);

    /** Desk list of recently completed tasks (latest first). */
    @Query("""
            select t from Task t
            where t.status = com.securetravels.crm.task.Task.Status.COMPLETED
              and t.completedAt >= :from
              and (:assigneeId is null or t.assigneeId = :assigneeId)
              and (:source = 'all'
                   or (:source = 'manager' and t.createdBy is not null)
                   or (:source = 'system' and t.createdBy is null))
            order by t.completedAt desc
            """)
    List<Task> findDoneForDesk(@Param("from") Instant from,
                               @Param("assigneeId") UUID assigneeId,
                               @Param("source") String source,
                               Pageable page);

    /** Per-assignment status counts → "5 of 7 done" for whole-team tasks. */
    @Query("""
            select t.assignmentId, t.status, count(t)
            from Task t
            where t.assignmentId in :ids
            group by t.assignmentId, t.status
            """)
    List<Object[]> countByAssignment(@Param("ids") Collection<UUID> ids);
}