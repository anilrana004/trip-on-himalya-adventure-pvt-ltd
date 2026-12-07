package com.securetravels.crm.lead;

import com.securetravels.crm.booking.Booking;
import com.securetravels.crm.booking.BookingRepository;
import com.securetravels.crm.booking.BookingService;
import com.securetravels.crm.booking.dto.BookingCreateRequest;
import com.securetravels.crm.booking.dto.BookingResponse;
import com.securetravels.crm.booking.dto.BookingStatusRequest;
import com.securetravels.crm.booking.dto.TravellerInput;
import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.config.AppProperties;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ConflictException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.util.XssSanitizer;
import com.securetravels.crm.lead.dto.AssignLeadBatchRequest;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchRequest;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchResponse;
import com.securetravels.crm.lead.dto.LeadBatchMatchResponse;
import com.securetravels.crm.lead.dto.LeadResponse;
import com.securetravels.crm.lead.dto.LeadStatusRequest;
import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.BatchRepository;
import com.securetravels.crm.trip.BatchWaitlist;
import com.securetravels.crm.trip.BatchWaitlistRepository;
import com.securetravels.crm.trip.CapacityColor;
import com.securetravels.crm.trip.Trip;
import com.securetravels.crm.trip.TripRepository;
import com.securetravels.crm.trip.dto.BatchWaitlistResponse;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.User;
import com.securetravels.crm.user.UserPrincipal;
import com.securetravels.crm.user.UserRepository;
import com.securetravels.crm.vendors.Vendor;
import com.securetravels.crm.vendors.VendorRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Smart Lead <-> Departure Batch readiness, date matching, waitlist fallback,
 * and 1-click lead-to-batch booking conversion.
 */
@Service
public class LeadBatchService {

    private static final Set<Role> SEES_ALL = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO, Role.OPS);

    private final LeadRepository leads;
    private final LeadService leadService;
    private final LeadScoringService scoringService;
    private final TripRepository trips;
    private final BatchRepository batches;
    private final VendorRepository vendors;
    private final BatchWaitlistRepository waitlists;
    private final BookingRepository bookings;
    private final BookingService bookingService;
    private final UserRepository users;
    private final AuditService auditService;
    private final AppProperties props;

    public LeadBatchService(LeadRepository leads, LeadService leadService, LeadScoringService scoringService,
                            TripRepository trips, BatchRepository batches, VendorRepository vendors,
                            BatchWaitlistRepository waitlists, BookingRepository bookings,
                            BookingService bookingService, UserRepository users,
                            AuditService auditService, AppProperties props) {
        this.leads = leads;
        this.leadService = leadService;
        this.scoringService = scoringService;
        this.trips = trips;
        this.batches = batches;
        this.vendors = vendors;
        this.waitlists = waitlists;
        this.bookings = bookings;
        this.bookingService = bookingService;
        this.users = users;
        this.auditService = auditService;
        this.props = props;
    }

    @Transactional(readOnly = true)
    public LeadBatchMatchResponse matchingBatches(UUID leadId, UserPrincipal caller) {
        Lead lead = leads.findById(leadId)
                .orElseThrow(() -> new NotFoundException("Lead not found: " + leadId));
        if (!SEES_ALL.contains(caller.role()) && !caller.id().equals(lead.getOwnerId())) {
            throw new ForbiddenException("You can only view leads assigned to you");
        }
        return computeMatches(lead.getId(), lead.getCustomerName(), lead.getDestination(),
                lead.getTripId(), lead.getPreferredBatchId(), lead.getTravelDate(),
                lead.getDateFlexibilityDays(), Math.max(1, lead.getNumPersons()));
    }

    @Transactional(readOnly = true)
    public LeadBatchMatchResponse recommendBatches(UUID tripId, String destination,
                                                   LocalDate travelDate, int pax) {
        return computeMatches(null, null, destination, tripId, null, travelDate, 7, Math.max(1, pax));
    }

    @Transactional
    public LeadResponse assignBatch(UUID leadId, AssignLeadBatchRequest request, UserPrincipal caller) {
        requireWriter(caller.role());
        Lead lead = leads.findById(leadId)
                .orElseThrow(() -> new NotFoundException("Lead not found: " + leadId));
        assertCanAccess(lead, caller);
        if (lead.getStatus() == Lead.Status.LOST) {
            throw new BadRequestException("Cannot assign a LOST lead to a departure batch");
        }

        if (request.dateFlexibilityDays() != null && request.dateFlexibilityDays() != lead.getDateFlexibilityDays()) {
            auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                    "dateFlexibilityDays", String.valueOf(lead.getDateFlexibilityDays()),
                    String.valueOf(request.dateFlexibilityDays()));
            lead.setDateFlexibilityDays(request.dateFlexibilityDays());
        }

        if (request.batchId() == null) {
            if (lead.getPreferredBatchId() != null) {
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "preferredBatchId", lead.getPreferredBatchId().toString(), null);
                lead.setPreferredBatchId(null);
            }
        } else {
            Batch batch = batches.findById(request.batchId())
                    .orElseThrow(() -> new NotFoundException("Batch not found: " + request.batchId()));
            if (batch.getStatus() == Batch.Status.CANCELLED || batch.getStatus() == Batch.Status.COMPLETED) {
                throw new BadRequestException("Cannot assign lead to a " + batch.getStatus() + " batch");
            }
            Trip trip = trips.findById(batch.getTripId())
                    .orElseThrow(() -> new NotFoundException("Trip not found: " + batch.getTripId()));

            String prevBatch = lead.getPreferredBatchId() == null ? null : lead.getPreferredBatchId().toString();
            if (!batch.getId().equals(lead.getPreferredBatchId())) {
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "preferredBatchId", prevBatch, batch.getId().toString());
                lead.setPreferredBatchId(batch.getId());
            }
            if (!trip.getId().equals(lead.getTripId())) {
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "tripId", lead.getTripId() == null ? null : lead.getTripId().toString(),
                        trip.getId().toString());
                lead.setTripId(trip.getId());
            }
            if (lead.getDestination() == null || lead.getDestination().isBlank()) {
                lead.setDestination(trip.getName());
            }
            if (!Boolean.FALSE.equals(request.syncTravelDate())
                    && !batch.getDepartureDate().equals(lead.getTravelDate())) {
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "travelDate", lead.getTravelDate() == null ? null : lead.getTravelDate().toString(),
                        batch.getDepartureDate().toString());
                lead.setTravelDate(batch.getDepartureDate());
            }
        }

        if (request.notes() != null && !request.notes().isBlank()) {
            auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                    "batch_assignment_note", null, XssSanitizer.text(request.notes().trim()));
        }
        lead.setHeat(scoringService.score(lead));
        leads.save(lead);
        return leadService.get(lead.getId(), caller);
    }

    @Transactional
    public ConvertLeadToBatchResponse convertToBatch(UUID leadId, ConvertLeadToBatchRequest request,
                                                     UserPrincipal caller) {
        requireWriter(caller.role());
        Lead lead = leads.findById(leadId)
                .orElseThrow(() -> new NotFoundException("Lead not found: " + leadId));
        assertCanAccess(lead, caller);

        if (lead.getStatus() == Lead.Status.LOST) {
            throw new BadRequestException("Cannot convert a LOST lead into a booking");
        }
        if (lead.getStatus() == Lead.Status.BOOKING_CONFIRMED) {
            throw new ConflictException("Lead already has a confirmed booking");
        }
        boolean alreadyHasActiveBooking = bookings.findByLeadIdOrderByCreatedAtDesc(lead.getId()).stream()
                .anyMatch(b -> b.getStatus() == Booking.Status.QUOTATION || b.getStatus() == Booking.Status.CONFIRMED);
        if (alreadyHasActiveBooking) {
            throw new ConflictException("Lead already has an active quotation/booking — manage or transfer it directly");
        }

        UUID batchId = request.batchId() != null ? request.batchId() : lead.getPreferredBatchId();
        Batch batch = batchId == null ? null
                : batches.findById(batchId).orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));

        UUID tripId = request.tripId() != null
                ? request.tripId()
                : (batch != null ? batch.getTripId() : lead.getTripId());
        if (tripId == null) {
            throw new BadRequestException("Select a trip package before converting this lead");
        }
        Trip trip = trips.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found: " + tripId));

        int numTravellers = request.numTravellers() != null
                ? request.numTravellers()
                : Math.max(1, lead.getNumPersons());

        if (trip.getBookingType() == Trip.BookingType.FIXED_BATCH) {
            if (batch == null) {
                throw new BadRequestException("Select a departure batch for " + trip.getName());
            }
            if (!batch.getTripId().equals(trip.getId())) {
                throw new BadRequestException("Selected batch does not belong to " + trip.getName());
            }
            if (batch.getStatus() == Batch.Status.CANCELLED || batch.getStatus() == Batch.Status.COMPLETED) {
                throw new BadRequestException("Batch is " + batch.getStatus() + " and cannot accept new bookings");
            }
            if ((batch.getStatus() == Batch.Status.CLOSED || batch.seatsAvailable() < numTravellers)
                    && Boolean.TRUE.equals(request.waitlistIfFull())) {
                BatchWaitlistResponse wl = addLeadToWaitlist(batch, lead, numTravellers, request.notes());
                if (lead.getStatus() == Lead.Status.NEW) {
                    leadService.updateStatus(lead.getId(),
                            new LeadStatusRequest(Lead.Status.INTERESTED, null,
                                    "Added to waitlist for " + trip.getName() + " (" + batch.getDepartureDate() + ")"),
                            caller);
                }
                lead = leads.findById(lead.getId()).orElse(lead);
                lead.setTripId(trip.getId());
                lead.setPreferredBatchId(batch.getId());
                lead.setTravelDate(batch.getDepartureDate());
                lead.setNumPersons(numTravellers);
                lead.setHeat(scoringService.score(lead));
                leads.save(lead);
                LeadResponse updated = leadService.get(lead.getId(), caller);
                return new ConvertLeadToBatchResponse(false, true,
                        "Batch full (" + batch.seatsAvailable() + " seats free) — placed on priority waitlist",
                        null, wl, updated);
            }
        }

        LocalDate travelDate = batch != null
                ? batch.getDepartureDate()
                : (request.travelDate() != null ? request.travelDate() : lead.getTravelDate());
        if (trip.getBookingType() == Trip.BookingType.CUSTOM_FIT && travelDate == null) {
            throw new BadRequestException("travelDate is required for custom-fit packages");
        }

        // Sync lead fields & advance stage cleanly into QUOTATION_SENT so the
        // booking confirmation chain and opportunity lifecycle stay aligned.
        lead.setTripId(trip.getId());
        lead.setPreferredBatchId(batch == null ? null : batch.getId());
        lead.setTravelDate(travelDate);
        lead.setNumPersons(numTravellers);
        if (lead.getDestination() == null || lead.getDestination().isBlank()) {
            lead.setDestination(trip.getName());
        }
        lead.setHeat(scoringService.score(lead));
        leads.save(lead);

        if (lead.getStatus() == Lead.Status.NEW || lead.getStatus() == Lead.Status.INTERESTED) {
            leadService.updateStatus(lead.getId(),
                    new LeadStatusRequest(Lead.Status.QUOTATION_SENT, null,
                            "Pushed to departure " + (batch != null ? batch.getDepartureDate() : travelDate)),
                    caller);
        }

        List<TravellerInput> travellers = request.travellers();
        if ((travellers == null || travellers.isEmpty()) && numTravellers == 1) {
            travellers = List.of(new TravellerInput(lead.getCustomerName(), null, null,
                    lead.getMobileNumber(), false));
        }

        BookingCreateRequest bookingReq = new BookingCreateRequest(
                null,
                lead.getId(),
                lead.getAccountId(),
                trip.getId(),
                batch == null ? null : batch.getId(),
                batch == null ? travelDate : null,
                numTravellers,
                request.discountAmount(),
                request.notes(),
                travellers);

        BookingResponse booking = bookingService.create(bookingReq, caller);
        if (Boolean.TRUE.equals(request.confirmImmediately())) {
            booking = bookingService.updateStatus(booking.id(),
                    new BookingStatusRequest(Booking.Status.CONFIRMED,
                            request.notes() == null ? "Confirmed from lead-to-batch push" : request.notes()),
                    caller);
        }

        LeadResponse updatedLead = leadService.get(lead.getId(), caller);
        String msg = Boolean.TRUE.equals(request.confirmImmediately())
                ? "Booking " + booking.bookingRef() + " confirmed on " + travelDate
                : "Seats held for 2 hours on " + travelDate + " (" + booking.bookingRef() + ")";
        return new ConvertLeadToBatchResponse(true, false, msg, booking, null, updatedLead);
    }

    // ------------------------------------------------------------------ internals

    private BatchWaitlistResponse addLeadToWaitlist(Batch batch, Lead lead, int numSeats, String notes) {
        var existing = waitlists.findFirstByBatchIdAndLeadIdAndStatusIn(
                batch.getId(), lead.getId(), List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED));
        if (existing.isPresent()) {
            BatchWaitlist entry = existing.get();
            return toWaitlistResponse(entry, batch);
        }
        int score = computePriority(lead);
        BatchWaitlist entry = waitlists.save(new BatchWaitlist(
                batch.getId(), lead.getId(), lead.getCustomerName(), lead.getMobileNumber(),
                lead.getEmail(), numSeats, score, notes, lead.getOwnerId()));
        auditService.record("BATCH_WAITLIST", entry.getId(), AuditAction.CREATE,
                "batch_id", null, batch.getId().toString());
        return toWaitlistResponse(entry, batch);
    }

    public static int computePriority(Lead lead) {
        int score = 10;
        if (lead.getHeat() == Lead.Heat.HOT) score += 30;
        else if (lead.getHeat() == Lead.Heat.WARM) score += 15;
        if (lead.getStatus() == Lead.Status.QUOTATION_SENT) score += 20;
        else if (lead.getStatus() == Lead.Status.INTERESTED) score += 10;
        if (lead.getCustomer360Id() != null) score += 15;
        return score;
    }

    private BatchWaitlistResponse toWaitlistResponse(BatchWaitlist w, Batch batch) {
        String ownerName = w.getOwnerId() == null ? null
                : users.findById(w.getOwnerId()).map(User::getFullName).orElse(null);
        boolean canPromote = batch.getStatus() == Batch.Status.OPEN && batch.seatsAvailable() >= w.getNumSeats();
        return new BatchWaitlistResponse(
                w.getId(), w.getBatchId(), w.getLeadId(), w.getCustomerName(),
                w.getMobileNumber(), w.getEmail(), w.getNumSeats(), w.getPriorityScore(),
                w.getStatus(), w.getNotes(), w.getOwnerId(), ownerName,
                canPromote, w.getOfferedAt(), w.getPromotedBookingId(), w.getCreatedAt());
    }

    private LeadBatchMatchResponse computeMatches(UUID leadId, String customerName, String destination,
                                                  UUID currentTripId, UUID preferredBatchId,
                                                  LocalDate requestedTravelDate, int dateFlexDays, int numPersons) {
        List<Trip> activeTrips = trips.findAllByActiveTrueOrderByNameAsc();
        Map<UUID, Trip> tripMap = new HashMap<>();
        List<LeadBatchMatchResponse.MatchedTripSummary> suggestedTrips = new ArrayList<>();
        Set<UUID> matchedTripIds = new java.util.LinkedHashSet<>();

        for (Trip t : activeTrips) {
            tripMap.put(t.getId(), t);
            boolean explicit = currentTripId != null && currentTripId.equals(t.getId());
            boolean destMatch = destinationMatches(destination, t.getName());
            if (explicit || destMatch) {
                matchedTripIds.add(t.getId());
                suggestedTrips.add(new LeadBatchMatchResponse.MatchedTripSummary(
                        t.getId(), t.getName(), t.getCategory(), t.getBookingType(),
                        t.getBaseCost(), t.getDurationDays(), explicit || destMatch));
            }
        }
        if (suggestedTrips.isEmpty()) {
            activeTrips.stream().limit(6).forEach(t ->
                    suggestedTrips.add(new LeadBatchMatchResponse.MatchedTripSummary(
                            t.getId(), t.getName(), t.getCategory(), t.getBookingType(),
                            t.getBaseCost(), t.getDurationDays(), false)));
        }

        LocalDate today = LocalDate.now();
        List<Batch> upcoming = batches.findActiveUpcoming(today);
        List<UUID> upcomingIds = upcoming.stream().map(Batch::getId).toList();
        Map<UUID, Long> waitlistCounts = new HashMap<>();
        if (!upcomingIds.isEmpty()) {
            for (BatchWaitlist w : waitlists.findByBatchIdInAndStatusIn(upcomingIds,
                    List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED))) {
                waitlistCounts.merge(w.getBatchId(), 1L, Long::sum);
            }
        }

        Map<UUID, String> guideCache = new HashMap<>();
        int amber = props.getCapacity().getAlertFillPercent();

        List<LeadBatchMatchResponse.BatchMatchOption> options = new ArrayList<>();
        boolean hasExactOpenMatch = false;

        for (Batch b : upcoming) {
            Trip t = tripMap.get(b.getTripId());
            if (t == null) {
                t = trips.findById(b.getTripId()).orElse(null);
                if (t == null) continue;
                tripMap.put(t.getId(), t);
            }

            boolean tripMatched = matchedTripIds.isEmpty() || matchedTripIds.contains(t.getId());
            long delta = requestedTravelDate == null
                    ? Math.max(0, b.getDepartureDate().toEpochDay() - today.toEpochDay())
                    : Math.abs(b.getDepartureDate().toEpochDay() - requestedTravelDate.toEpochDay());

            // Keep matches relevant when a trip or date is targeted, while always showing preferred batch.
            boolean isPreferred = b.getId().equals(preferredBatchId);
            if (!isPreferred && !matchedTripIds.isEmpty() && !tripMatched) {
                continue;
            }
            if (!isPreferred && requestedTravelDate != null && delta > Math.max(45, dateFlexDays * 3L)) {
                continue;
            }

            boolean exactDate = requestedTravelDate != null && b.getDepartureDate().equals(requestedTravelDate);
            boolean canFit = b.getStatus() == Batch.Status.OPEN && b.seatsAvailable() >= numPersons;
            if (exactDate && canFit && tripMatched) {
                hasExactOpenMatch = true;
            }

            int score = 0;
            if (isPreferred) score += 1000;
            if (canFit) score += 300;
            if (matchedTripIds.contains(t.getId())) score += 200;
            if (exactDate) score += 160;
            else if (requestedTravelDate != null && delta <= dateFlexDays) score += Math.max(20, 110 - (int) delta * 8);
            if (b.getStatus() == Batch.Status.OPEN) score += 40;

            String rec;
            if (isPreferred) rec = canFit ? "Assigned target date · Ready to book" : "Assigned target date · Batch full (waitlist)";
            else if (exactDate && canFit) rec = "Exact travel date match · " + b.seatsAvailable() + " seats open";
            else if (requestedTravelDate != null && delta <= dateFlexDays && canFit)
                rec = delta + "d from preferred date · " + b.seatsAvailable() + " seats open";
            else if (!canFit && b.getStatus() == Batch.Status.CLOSED) rec = "Sold out · Waitlist available";
            else if (!canFit) rec = "Only " + b.seatsAvailable() + " seat(s) left (need " + numPersons + ")";
            else rec = "Upcoming open batch · " + b.seatsAvailable() + " seats open";

            String guideName = b.getGuideId() == null ? null
                    : guideCache.computeIfAbsent(b.getGuideId(),
                    id -> vendors.findById(id).map(Vendor::getName).orElse(null));

            int fill = b.fillPercent();
            BigDecimal unit = t.getBaseCost() == null ? BigDecimal.ZERO : t.getBaseCost();
            BigDecimal estTotal = unit.multiply(BigDecimal.valueOf(numPersons));
            LocalDate returnDate = b.getDepartureDate().plusDays(Math.max(0, t.getDurationDays() - 1));

            options.add(new LeadBatchMatchResponse.BatchMatchOption(
                    b.getId(), t.getId(), t.getName(), t.getCategory(), t.getBookingType(),
                    b.getDepartureDate(), returnDate, t.getDurationDays(), unit, estTotal,
                    delta, b.getMaxCapacity(), b.getMinCapacity(), b.getSeatsBooked(),
                    b.seatsAvailable(), fill, CapacityColor.of(fill, amber),
                    guideName, b.getStatus(), canFit, isPreferred, exactDate,
                    waitlistCounts.getOrDefault(b.getId(), 0L), score, rec));
        }

        options.sort(Comparator
                .comparingInt(LeadBatchMatchResponse.BatchMatchOption::matchScore).reversed()
                .thenComparing(LeadBatchMatchResponse.BatchMatchOption::departureDate));

        boolean suggestNewBatch = requestedTravelDate != null
                && !requestedTravelDate.isBefore(today)
                && !hasExactOpenMatch
                && suggestedTrips.stream().anyMatch(t -> t.bookingType() == Trip.BookingType.FIXED_BATCH);

        return new LeadBatchMatchResponse(
                leadId, customerName, destination, currentTripId, preferredBatchId,
                requestedTravelDate, dateFlexDays, numPersons, hasExactOpenMatch,
                suggestNewBatch, suggestedTrips, options.stream().limit(15).toList());
    }

    private static boolean destinationMatches(String destination, String tripName) {
        if (destination == null || destination.isBlank() || tripName == null || tripName.isBlank()) {
            return false;
        }
        String d = destination.trim().toLowerCase(Locale.ROOT);
        String t = tripName.trim().toLowerCase(Locale.ROOT);
        return t.contains(d) || d.contains(t);
    }

    private void assertCanAccess(Lead lead, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role()) && !caller.id().equals(lead.getOwnerId())) {
            throw new ForbiddenException("You can only manage leads assigned to you");
        }
    }

    private static void requireWriter(Role role) {
        if (role != Role.SALES && role != Role.MANAGER && role != Role.ADMIN && role != Role.CEO) {
            throw new ForbiddenException("This role (" + role + ") cannot perform this action");
        }
    }
}
