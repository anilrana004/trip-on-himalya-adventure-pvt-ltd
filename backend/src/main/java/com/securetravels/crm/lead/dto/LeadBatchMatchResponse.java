package com.securetravels.crm.lead.dto;

import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.CapacityColor;
import com.securetravels.crm.trip.Trip;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Smart date & departure matcher output for a lead. */
public record LeadBatchMatchResponse(
        UUID leadId,
        String customerName,
        String destination,
        UUID currentTripId,
        UUID preferredBatchId,
        LocalDate requestedTravelDate,
        int dateFlexibilityDays,
        int numPersons,
        boolean hasExactOpenMatch,
        boolean suggestNewBatchCreation,
        List<MatchedTripSummary> suggestedTrips,
        List<BatchMatchOption> matches
) {
    public record MatchedTripSummary(
            UUID id,
            String name,
            Trip.Category category,
            Trip.BookingType bookingType,
            BigDecimal baseCost,
            int durationDays,
            boolean exactNameMatch
    ) {}

    public record BatchMatchOption(
            UUID batchId,
            UUID tripId,
            String tripName,
            Trip.Category tripCategory,
            Trip.BookingType bookingType,
            LocalDate departureDate,
            LocalDate returnDate,
            int durationDays,
            BigDecimal pricePerPerson,
            BigDecimal estimatedTotal,
            long dateDeltaDays,
            int maxCapacity,
            int minCapacity,
            int seatsBooked,
            int available,
            int fillPercent,
            CapacityColor capacityColor,
            String guideName,
            Batch.Status status,
            boolean canFitParty,
            boolean alreadyPreferred,
            boolean exactDateMatch,
            long waitlistCount,
            int matchScore,
            String recommendation
    ) {}
}
