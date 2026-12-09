package com.securetravels.crm.lead.dto;

import com.securetravels.crm.lead.Lead;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record LeadResponse(
        UUID id,
        String customerName,
        String mobileNumber,
        String whatsappNumber,
        String email,
        Lead.Source source,
        String destination,
        UUID tripId,
        LocalDate travelDate,
        int numPersons,
        BigDecimal budget,
        UUID ownerId,
        String ownerName,
        UUID customer360Id,
        UUID accountId,
        Lead.Status status,
        Lead.Heat heat,
        LocalDate followUpDate,
        Instant followUpAt,
        String followUpNotes,
        Instant followUpCompletedAt,
        String remarks,
        boolean consentGiven,
        String consentScope,
        Instant consentCapturedAt,
        Lead.LostReason lostReason,
        UUID duplicateOfLeadId,
        Instant lastContactedAt,
        int callCount,
        Instant createdAt,
        Instant updatedAt,
        UUID preferredBatchId,
        LocalDate preferredBatchDate,
        int dateFlexibilityDays,
        UUID activeBookingId,
        String activeBookingRef,
        String activeBookingStatus,
        String metaLeadId,
        String metaFormId,
        String metaCampaignId,
        String metaAdId,
        String utmSource,
        String utmMedium,
        String utmCampaign
) {
    /** Backward-compatible 31-arg constructor for existing callers and tests. */
    public LeadResponse(
            UUID id, String customerName, String mobileNumber, String whatsappNumber,
            String email, Lead.Source source, String destination, UUID tripId,
            LocalDate travelDate, int numPersons, BigDecimal budget, UUID ownerId,
            String ownerName, UUID customer360Id, UUID accountId, Lead.Status status,
            Lead.Heat heat, LocalDate followUpDate, Instant followUpAt,
            String followUpNotes, Instant followUpCompletedAt, String remarks,
            boolean consentGiven, String consentScope, Instant consentCapturedAt,
            Lead.LostReason lostReason, UUID duplicateOfLeadId, Instant lastContactedAt,
            int callCount, Instant createdAt, Instant updatedAt) {
        this(id, customerName, mobileNumber, whatsappNumber, email, source, destination,
                tripId, travelDate, numPersons, budget, ownerId, ownerName, customer360Id,
                accountId, status, heat, followUpDate, followUpAt, followUpNotes,
                followUpCompletedAt, remarks, consentGiven, consentScope, consentCapturedAt,
                lostReason, duplicateOfLeadId, lastContactedAt, callCount, createdAt, updatedAt,
                null, null, 7, null, null, null,
                null, null, null, null, null, null, null);
    }
}
