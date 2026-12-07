package com.securetravels.crm.trip.dto;

import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.CapacityColor;
import com.securetravels.crm.trip.Trip;

import java.time.LocalDate;
import java.util.UUID;

/** Departure row for calendar / dashboard upcoming lists and Batch Command Center. */
public record UpcomingBatchResponse(
        UUID id,
        UUID tripId,
        String tripName,
        Trip.Category tripCategory,
        LocalDate departureDate,
        int maxCapacity,
        int seatsBooked,
        int available,
        int fillPercent,
        CapacityColor capacityColor,
        String guideName,
        Batch.Status status,
        String transportPlan,
        int minCapacity,
        String baseCamp,
        Batch.PermitStatus permitStatus,
        Batch.ArrangementStatus hotelStatus,
        Batch.ArrangementStatus transportStatus,
        Batch.BriefingStatus briefingStatus,
        long matchedLeadCount,
        int matchedLeadSeats,
        long waitlistCount,
        int waitlistSeats
) {
    public UpcomingBatchResponse(
            UUID id, UUID tripId, String tripName, Trip.Category tripCategory,
            LocalDate departureDate, int maxCapacity, int seatsBooked, int available,
            int fillPercent, CapacityColor capacityColor, String guideName, Batch.Status status) {
        this(id, tripId, tripName, tripCategory, departureDate, maxCapacity, seatsBooked,
                available, fillPercent, capacityColor, guideName, status,
                null, 6, null, Batch.PermitStatus.NOT_STARTED,
                Batch.ArrangementStatus.NOT_ARRANGED, Batch.ArrangementStatus.NOT_ARRANGED,
                Batch.BriefingStatus.PENDING, 0L, 0, 0L, 0);
    }
}
