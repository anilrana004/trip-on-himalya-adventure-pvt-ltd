package com.securetravels.crm.dashboard.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Lead-to-booking journey for one window of created leads (a cohort): how many
 * reached each stage, how fast they were first contacted, where they came from,
 * which rep worked them and why they were lost. Point-in-time health (open,
 * no next step, idle) is "now", not windowed, and says so in the field name.
 *
 * <p>Reached-stage counts use the current status plus the status audit trail,
 * so a lead that was quoted and later lost still counts as quoted.
 */
public record LeadJourneyResponse(
        String scope,
        UUID ownerId,
        LocalDate from,
        LocalDate to,
        String granularity,
        Instant asOf,
        Funnel funnel,
        Speed speed,
        List<RepRow> reps,
        List<SourceRow> sources,
        List<LostReasonRow> lostReasons,
        List<TrendPoint> trend,
        List<AtRiskLead> atRisk) {

    public record Funnel(
            long created,
            long contacted,
            long qualified,
            long quoted,
            long booked,
            long lost,
            long stillOpen) {
    }

    /** Minutes from lead creation to first logged contact. */
    public record Speed(
            Double medianMinutes,
            Double p90Minutes,
            long contacted,
            long within15Min,
            long within60Min,
            long neverContacted) {
    }

    public record RepRow(
            UUID ownerId,
            String fullName,
            long created,
            long contacted,
            long qualified,
            long quoted,
            long booked,
            long lost,
            Double medianFirstContactMinutes,
            long within60Min,
            long openNow,
            long noNextStepNow,
            long idle7dNow) {
    }

    public record SourceRow(
            String source,
            long created,
            long contacted,
            long qualified,
            long booked,
            long lost) {
    }

    public record LostReasonRow(String reason, long count) {
    }

    /** One day (or ISO week start) of activity in scope. */
    public record TrendPoint(
            LocalDate date,
            long created,
            long calls,
            long qualified,
            long booked,
            long lost) {
    }

    /** Warm deal (Interested / Proposal Sent) slipping: no next step, overdue, or untouched. */
    public record AtRiskLead(
            UUID leadId,
            String customerName,
            String status,
            String source,
            UUID ownerId,
            String ownerName,
            Instant lastTouchAt,
            long idleDays,
            Instant followUpAt,
            String reason) {
    }
}
