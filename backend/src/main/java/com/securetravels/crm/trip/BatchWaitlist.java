package com.securetravels.crm.trip;

import com.securetravels.crm.common.audit.Auditable;
import com.securetravels.crm.common.util.XssSanitizer;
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

@Entity
@Table(name = "batch_waitlist", indexes = {
        @Index(name = "idx_batch_waitlist_queue", columnList = "batch_id, status, priority_score, created_at"),
        @Index(name = "idx_batch_waitlist_lead", columnList = "lead_id")
})
public class BatchWaitlist extends Auditable {

    public enum Status { WAITING, OFFERED, PROMOTED, EXPIRED, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "batch_id", nullable = false)
    private UUID batchId;

    @Column(name = "lead_id")
    private UUID leadId;

    @Column(name = "customer_name", nullable = false, length = 200)
    private String customerName;

    @Column(name = "mobile_number", nullable = false, length = 30)
    private String mobileNumber;

    @Column(length = 255)
    private String email;

    @Column(name = "num_seats", nullable = false)
    private int numSeats = 1;

    @Column(name = "priority_score", nullable = false)
    private int priorityScore = 10;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.WAITING;

    @Column(columnDefinition = "text")
    private String notes;

    @Column(name = "owner_id")
    private UUID ownerId;

    @Column(name = "offered_at")
    private Instant offeredAt;

    @Column(name = "promoted_booking_id")
    private UUID promotedBookingId;

    protected BatchWaitlist() {}

    public BatchWaitlist(UUID batchId, UUID leadId, String customerName, String mobileNumber,
                         String email, int numSeats, int priorityScore, String notes, UUID ownerId) {
        this.batchId = batchId;
        this.leadId = leadId;
        this.customerName = XssSanitizer.text(customerName);
        this.mobileNumber = mobileNumber;
        this.email = email;
        this.numSeats = Math.max(1, Math.min(50, numSeats));
        this.priorityScore = priorityScore;
        this.notes = XssSanitizer.text(notes);
        this.ownerId = ownerId;
    }

    public UUID getId() { return id; }
    public UUID getBatchId() { return batchId; }
    public UUID getLeadId() { return leadId; }
    public String getCustomerName() { return customerName; }
    public String getMobileNumber() { return mobileNumber; }
    public String getEmail() { return email; }
    public int getNumSeats() { return numSeats; }
    public int getPriorityScore() { return priorityScore; }
    public Status getStatus() { return status; }
    public String getNotes() { return notes; }
    public UUID getOwnerId() { return ownerId; }
    public Instant getOfferedAt() { return offeredAt; }
    public UUID getPromotedBookingId() { return promotedBookingId; }

    public void setStatus(Status status) { this.status = status; }
    public void setOfferedAt(Instant offeredAt) { this.offeredAt = offeredAt; }
    public void setPromotedBookingId(UUID promotedBookingId) { this.promotedBookingId = promotedBookingId; }
    public void setNotes(String notes) { this.notes = XssSanitizer.text(notes); }
}
