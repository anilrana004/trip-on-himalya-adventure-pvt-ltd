package com.securetravels.crm.trip.dto;

import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.CapacityColor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record BatchLeadDemandResponse(
        long totalUpcomingBatches,
        int totalOpenSeats,
        int totalPipelineLeadSeats,
        int totalWaitlistSeats,
        int unmatchedDateReadyLeadsCount,
        List<BatchDemandRow> batchDemands,
        List<UnmatchedLeadRow> unmatchedReadyLeads
) {
    public record BatchDemandRow(
            UUID batchId,
            UUID tripId,
            String tripName,
            LocalDate departureDate,
            Batch.Status status,
            int maxCapacity,
            int minCapacity,
            int seatsBooked,
            int available,
            int fillPercent,
            CapacityColor capacityColor,
            boolean belowMinCapacity,
            long matchedLeadsCount,
            int matchedLeadsSeats,
            long waitlistCount,
            int waitlistSeats,
            int projectedFillPercent
    ) {}

    public record UnmatchedLeadRow(
            UUID leadId,
            String customerName,
            String mobileNumber,
            Lead.Status status,
            Lead.Heat heat,
            UUID tripId,
            String tripNameOrDestination,
            LocalDate requestedTravelDate,
            int numPersons,
            BigDecimal budget,
            String ownerName,
            UUID closestBatchId,
            LocalDate closestBatchDate,
            Integer closestBatchAvailable,
            Long closestDeltaDays,
            boolean canScheduleExactBatch
    ) {}
}
