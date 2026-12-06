package com.securetravels.crm.task;

import com.securetravels.crm.common.audit.CreatedUpdated;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * Automation task: 5-min first contact, Day +1/+3/+8/+15 cadence, quotation,
 * payment reminders, ops handoffs. SLA breaches escalate the task to a
 * MANAGER (task row + notification) instead of being silently overdue.
 */
@Entity
@Table(name = "tasks", indexes = {
        @Index(name = "idx_tasks_assignee_due", columnList = "assignee_id, status, due_at"),
        @Index(name = "idx_tasks_lead", columnList = "lead_id")
})
public class Task extends CreatedUpdated {

    public enum Type {
        INITIAL_CALL, FOLLOW_UP_1D, FOLLOW_UP_3D, FOLLOW_UP_8D, FOLLOW_UP_15D,
        QUOTATION, PAYMENT_REMINDER, OPS, REVIEW, CUSTOM, CALLBACK
    }
    public enum Status { PENDING, COMPLETED, OVERDUE, CANCELLED }
    public enum Priority { LOW, NORMAL, HIGH }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "lead_id")
    private UUID leadId;

    @Column(name = "booking_id")
    private UUID bookingId;

    @Column(name = "assignee_id", nullable = false)
    private UUID assigneeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Type type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.PENDING;

    @Column(name = "due_at", nullable = false)
    private Instant dueAt;

    @Column(name = "sla_deadline")
    private Instant slaDeadline;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "escalated_at")
    private Instant escalatedAt;

    /** Last due/overdue reminder sent to the assignee (sweep-driven). */
    @Column(name = "last_reminded_at")
    private Instant lastRemindedAt;

    @Column(columnDefinition = "text")
    private String notes;

    /** Human title for manager-assigned work (null for automation tasks). */
    @Column(length = 200)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Priority priority = Priority.NORMAL;

    /** Manager who assigned this task (null = created by automation). */
    @Column(name = "created_by")
    private UUID createdBy;

    /** User who actually finished it (a manager may close on someone's behalf). */
    @Column(name = "completed_by")
    private UUID completedBy;

    @Column(name = "completion_notes", columnDefinition = "text")
    private String completionNotes;

    /** Shared by every row of one "assign to whole team" action. */
    @Column(name = "assignment_id")
    private UUID assignmentId;

    protected Task() {}

    public Task(UUID leadId, UUID assigneeId, Type type, Instant dueAt, Instant slaDeadline) {
        this.leadId = leadId;
        this.assigneeId = assigneeId;
        this.type = type;
        this.dueAt = dueAt;
        this.slaDeadline = slaDeadline;
    }

    public UUID getId() { return id; }
    public UUID getLeadId() { return leadId; }
    public UUID getBookingId() { return bookingId; }
    public void setBookingId(UUID bookingId) { this.bookingId = bookingId; }
    public UUID getAssigneeId() { return assigneeId; }
    public void setAssigneeId(UUID assigneeId) { this.assigneeId = assigneeId; }
    public Type getType() { return type; }
    public Status getStatus() { return status; }
    public Instant getDueAt() { return dueAt; }
    public Instant getSlaDeadline() { return slaDeadline; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getEscalatedAt() { return escalatedAt; }
    public Instant getLastRemindedAt() { return lastRemindedAt; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Priority getPriority() { return priority; }
    public void setPriority(Priority priority) { this.priority = priority == null ? Priority.NORMAL : priority; }
    public UUID getCreatedBy() { return createdBy; }
    public void setCreatedBy(UUID createdBy) { this.createdBy = createdBy; }
    public UUID getCompletedBy() { return completedBy; }
    public String getCompletionNotes() { return completionNotes; }
    public UUID getAssignmentId() { return assignmentId; }
    public void setAssignmentId(UUID assignmentId) { this.assignmentId = assignmentId; }

    public void complete(Instant at) {
        this.status = Status.COMPLETED;
        this.completedAt = at;
    }

    /** Complete and record who closed it plus the outcome note. */
    public void complete(Instant at, UUID by, String outcomeNotes) {
        complete(at);
        this.completedBy = by;
        this.completionNotes = outcomeNotes;
    }
    public void cancel() { this.status = Status.CANCELLED; }
    public void markOverdue(Instant at) {
        if (this.status == Status.PENDING || this.status == Status.OVERDUE) {
            this.status = Status.OVERDUE;
        }
    }
    public void escalate(Instant at) { this.escalatedAt = at; }
    public void markReminded(Instant at) { this.lastRemindedAt = at; }
}