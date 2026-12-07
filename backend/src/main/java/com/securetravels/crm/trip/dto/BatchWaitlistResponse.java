package com.securetravels.crm.trip.dto;

import com.securetravels.crm.trip.BatchWaitlist;

import java.time.Instant;
import java.util.UUID;

public record BatchWaitlistResponse(
        UUID id,
        UUID batchId,
        UUID leadId,
        String customerName,
        String mobileNumber,
        String email,
        int numSeats,
        int priorityScore,
        BatchWaitlist.Status status,
        String notes,
        UUID ownerId,
        String ownerName,
        boolean canPromoteNow,
        Instant offeredAt,
        UUID promotedBookingId,
        Instant createdAt
) {
}
