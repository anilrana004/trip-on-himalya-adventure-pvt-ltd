package com.securetravels.crm.lead.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Lead field update (PATCH semantics: only provided fields are changed).
 * Prefer {@code followUpAt} (date+time). {@code followUpDate} alone schedules 10:00 IST.
 */
public record LeadUpdateRequest(
        @Size(max = 200, message = "customerName too long")
        String customerName,

        @Size(max = 255) @Email(message = "email must be valid")
        String email,

        @Pattern(regexp = "^(?:\\+?91[- ]?)?[6-9](?:[ -]?\\d){9}$",
                message = "whatsappNumber must be a valid Indian mobile number")
        String whatsappNumber,

        @Size(max = 120)
        String destination,

        UUID tripId,

        @Future(message = "travelDate must be in the future")
        LocalDate travelDate,

        @Min(value = 1, message = "numPersons must be at least 1")
        @Max(value = 50, message = "numPersons must be at most 50")
        Integer numPersons,

        @DecimalMin(value = "0", message = "budget cannot be negative")
        @Digits(integer = 12, fraction = 2)
        BigDecimal budget,

        UUID accountId,

        /** Manager/admin reassignment only — ignored for sales self-edits. */
        UUID ownerId,

        /** Calendar day only — stored as 10:00 Asia/Kolkata when followUpAt is absent. */
        LocalDate followUpDate,

        /** Exact follow-up instant (date + time). Wins over followUpDate when both sent. */
        Instant followUpAt,

        @Size(max = 5000, message = "remarks too long")
        String remarks,

        UUID preferredBatchId,
        Boolean clearPreferredBatch,

        @Min(value = 0, message = "dateFlexibilityDays cannot be negative")
        @Max(value = 90, message = "dateFlexibilityDays cannot exceed 90")
        Integer dateFlexibilityDays
) {
    public LeadUpdateRequest(
            String customerName, String email, String whatsappNumber, String destination,
            UUID tripId, LocalDate travelDate, Integer numPersons, BigDecimal budget,
            UUID accountId, UUID ownerId, LocalDate followUpDate, Instant followUpAt,
            String remarks) {
        this(customerName, email, whatsappNumber, destination, tripId, travelDate,
                numPersons, budget, accountId, ownerId, followUpDate, followUpAt, remarks,
                null, null, null);
    }
}
