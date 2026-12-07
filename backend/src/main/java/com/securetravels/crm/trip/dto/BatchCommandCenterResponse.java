package com.securetravels.crm.trip.dto;

import com.securetravels.crm.booking.Booking;
import com.securetravels.crm.booking.dto.TravellerResponse;
import com.securetravels.crm.document.dto.BatchComplianceResponse;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.CapacityColor;
import com.securetravels.crm.trip.Trip;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record BatchCommandCenterResponse(
        BatchOverview batch,
        TripContent trip,
        ReadinessSummary readiness,
        FinancialSummary financials,
        BatchComplianceResponse compliance,
        List<BatchBookingRow> bookings,
        List<MatchedLeadRow> matchedLeads,
        List<BatchWaitlistResponse> waitlist
) {
    public record BatchOverview(
            UUID id,
            UUID tripId,
            String tripName,
            Trip.Category tripCategory,
            Trip.Difficulty tripDifficulty,
            int durationDays,
            LocalDate departureDate,
            LocalDate returnDate,
            int maxCapacity,
            int minCapacity,
            int seatsBooked,
            int available,
            int fillPercent,
            CapacityColor capacityColor,
            boolean belowMinCapacity,
            Batch.Status status,
            UUID guideId,
            String guideName,
            String guidePhone,
            String transportPlan,
            String baseCamp,
            Batch.PermitStatus permitStatus,
            Batch.ArrangementStatus hotelStatus,
            Batch.ArrangementStatus transportStatus,
            Batch.BriefingStatus briefingStatus,
            String supportStaff,
            LocalDate roomingCutoffDate,
            LocalDate paymentCutoffDate,
            LocalDate transportCutoffDate,
            Instant departedAt,
            Instant completedAt,
            String dispatchNotes,
            String closeoutNotes
    ) {}

    public record TripContent(
            BigDecimal baseCost,
            String itinerary,
            String inclusions,
            String exclusions
    ) {}

    public record ReadinessSummary(
            int scorePercent,
            boolean readyToDepart,
            List<String> blockers
    ) {}

    public record FinancialSummary(
            BigDecimal confirmedNetRevenue,
            BigDecimal quotationPipelineRevenue,
            BigDecimal collectedAmount,
            BigDecimal outstandingBalance,
            int activeHoldsCount,
            int heldSeatsCount
    ) {}

    public record BatchBookingRow(
            UUID bookingId,
            String bookingRef,
            Booking.Status status,
            UUID customerId,
            String customerName,
            String customerMobile,
            String customerEmail,
            UUID leadId,
            int numTravellers,
            BigDecimal netAmount,
            BigDecimal paidAmount,
            BigDecimal balanceAmount,
            String paymentStatus,
            UUID handoffId,
            String opsRef,
            String hotelStatus,
            String transportStatus,
            String holdStatus,
            Instant holdExpiresAt,
            List<TravellerResponse> travellers,
            Instant createdAt
    ) {}

    public record MatchedLeadRow(
            UUID leadId,
            String customerName,
            String mobileNumber,
            String email,
            Lead.Status status,
            Lead.Heat heat,
            LocalDate travelDate,
            int dateFlexibilityDays,
            long dateDeltaDays,
            int numPersons,
            BigDecimal budget,
            UUID ownerId,
            String ownerName,
            boolean preferredForThisBatch,
            boolean fitsRemainingSeats
    ) {}
}
