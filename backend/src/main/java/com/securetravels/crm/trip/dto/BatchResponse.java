package com.securetravels.crm.trip.dto;

import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.CapacityColor;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Departure batch view; {@code available} is the derived seat pool (I3) and
 * {@code fillPercent}/{@code capacityColor} are Module 3's derived capacity
 * signals. All three are computed on read from the row, never stored, so they
 * cannot disagree with the seats.
 */
public record BatchResponse(
        UUID id,
        UUID tripId,
        LocalDate departureDate,
        int maxCapacity,
        int seatsBooked,
        int available,
        int fillPercent,
        CapacityColor capacityColor,
        UUID guideId,
        String guideName,
        String transportPlan,
        Batch.Status status,
        int minCapacity,
        String baseCamp,
        Batch.PermitStatus permitStatus,
        Batch.ArrangementStatus hotelStatus,
        Batch.ArrangementStatus transportStatus,
        Batch.BriefingStatus briefingStatus
) {
    public BatchResponse(
            UUID id, UUID tripId, LocalDate departureDate, int maxCapacity, int seatsBooked,
            int available, int fillPercent, CapacityColor capacityColor, UUID guideId,
            String guideName, String transportPlan, Batch.Status status) {
        this(id, tripId, departureDate, maxCapacity, seatsBooked, available, fillPercent,
                capacityColor, guideId, guideName, transportPlan, status, 6, null,
                Batch.PermitStatus.NOT_STARTED, Batch.ArrangementStatus.NOT_ARRANGED,
                Batch.ArrangementStatus.NOT_ARRANGED, Batch.BriefingStatus.PENDING);
    }

    /**
     * @param amberPercent configured scarcity threshold; also the AMBER cut-off
     */
    public static BatchResponse of(Batch batch, UUID tripId, String guideName, int amberPercent) {
        int fill = batch.fillPercent();
        return new BatchResponse(
                batch.getId(), tripId, batch.getDepartureDate(), batch.getMaxCapacity(),
                batch.getSeatsBooked(), batch.seatsAvailable(), fill,
                CapacityColor.of(fill, amberPercent),
                batch.getGuideId(), guideName, batch.getTransportPlan(), batch.getStatus(),
                batch.getMinCapacity(), batch.getBaseCamp(), batch.getPermitStatus(),
                batch.getHotelStatus(), batch.getTransportStatus(), batch.getBriefingStatus());
    }
}
