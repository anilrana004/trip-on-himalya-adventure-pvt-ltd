package com.securetravels.crm.lead.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * The rep's prioritised call list: every open lead that needs a touch now,
 * bucketed and ordered so the desk can walk it one lead at a time.
 *
 * <p>Buckets, highest priority first:
 * FIRST_CALL_LATE (new, never contacted, past the first-call SLA),
 * FIRST_CALL (new, never contacted, still inside the SLA),
 * OVERDUE (scheduled follow-up in the past),
 * DUE_TODAY (follow-up later today, IST),
 * NO_NEXT_STEP (contacted open lead with nothing scheduled).
 */
public record LeadWorkQueueResponse(
        String scope,
        Instant asOf,
        Counts counts,
        List<Item> items) {

    public record Counts(
            long firstCallLate,
            long firstCall,
            long overdue,
            long dueToday,
            long noNextStep,
            long total) {
    }

    public record Item(
            UUID leadId,
            String customerName,
            String mobileNumber,
            String status,
            String heat,
            String source,
            String destination,
            UUID ownerId,
            String ownerName,
            Instant createdAt,
            Instant lastContactedAt,
            int callCount,
            Instant dueAt,
            String followUpNotes,
            LocalDate travelDate,
            Integer numPersons,
            String bucket) {
    }
}
