package com.securetravels.crm.trip;

import com.securetravels.crm.booking.Booking;
import com.securetravels.crm.booking.BookingRepository;
import com.securetravels.crm.booking.BookingService;
import com.securetravels.crm.booking.Traveller;
import com.securetravels.crm.booking.TravellerRepository;
import com.securetravels.crm.booking.dto.BookingCreateRequest;
import com.securetravels.crm.booking.dto.BookingResponse;
import com.securetravels.crm.booking.dto.BookingStatusRequest;
import com.securetravels.crm.booking.dto.TravellerInput;
import com.securetravels.crm.booking.dto.TravellerResponse;
import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.config.AppProperties;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ConflictException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.util.PhoneUtils;
import com.securetravels.crm.common.util.XssSanitizer;
import com.securetravels.crm.communications.SendDecision;
import com.securetravels.crm.communications.SendGateService;
import com.securetravels.crm.communications.SendRequest;
import com.securetravels.crm.communications.SubjectType;
import com.securetravels.crm.customer.Customer360;
import com.securetravels.crm.customer.Customer360Repository;
import com.securetravels.crm.document.ComplianceService;
import com.securetravels.crm.document.dto.BatchComplianceResponse;
import com.securetravels.crm.document.dto.ComplianceItemView;
import com.securetravels.crm.document.dto.TravellerComplianceResponse;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadBatchService;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.lead.LeadService;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchRequest;
import com.securetravels.crm.lead.dto.LeadStatusRequest;
import com.securetravels.crm.operations.OperationsHandoff;
import com.securetravels.crm.operations.OperationsHandoffRepository;
import com.securetravels.crm.payment.Payment;
import com.securetravels.crm.payment.PaymentRepository;
import com.securetravels.crm.trip.dto.BatchBroadcastRequest;
import com.securetravels.crm.trip.dto.BatchBroadcastResponse;
import com.securetravels.crm.trip.dto.BatchCommandCenterResponse;
import com.securetravels.crm.trip.dto.BatchLeadDemandResponse;
import com.securetravels.crm.trip.dto.BatchLifecycleRequest;
import com.securetravels.crm.trip.dto.BatchOperationsUpdateRequest;
import com.securetravels.crm.trip.dto.BatchWaitlistRequest;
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
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * End-to-end Batch Operations Command Center:
 *  - Unified batch detail (bookings, holds, receivables, compliance, matched leads, waitlist, itinerary)
 *  - Operations readiness & cut-off dates
 *  - Dispatch (IN_PROGRESS) & End-of-Batch Closure (COMPLETED)
 *  - Waitlist queue & atomic promotion
 *  - Cross-batch lead demand & unmatched travel-date discovery
 *  - Consent-gated traveller/waitlist broadcast & safe manifest CSV export
 */
@Service
public class BatchCommandService {

    private static final Set<Role> SEES_ALL = EnumSet.of(
            Role.MANAGER, Role.ADMIN, Role.CEO, Role.OPS, Role.FINANCE);
    private static final Set<Role> OPS_WRITERS = EnumSet.of(
            Role.OPS, Role.MANAGER, Role.ADMIN, Role.CEO);

    private final BatchRepository batches;
    private final TripRepository trips;
    private final BookingRepository bookings;
    private final TravellerRepository travellers;
    private final PaymentRepository payments;
    private final SeatHoldRepository seatHolds;
    private final OperationsHandoffRepository handoffs;
    private final Customer360Repository customers;
    private final LeadRepository leads;
    private final LeadService leadService;
    private final UserRepository users;
    private final VendorRepository vendors;
    private final BatchWaitlistRepository waitlists;
    private final ComplianceService complianceService;
    private final BookingService bookingService;
    private final AuditService auditService;
    private final SendGateService sendGate;
    private final AppProperties props;

    public BatchCommandService(BatchRepository batches, TripRepository trips,
                               BookingRepository bookings, TravellerRepository travellers,
                               PaymentRepository payments, SeatHoldRepository seatHolds,
                               OperationsHandoffRepository handoffs, Customer360Repository customers,
                               LeadRepository leads, LeadService leadService,
                               UserRepository users, VendorRepository vendors,
                               BatchWaitlistRepository waitlists, ComplianceService complianceService,
                               BookingService bookingService, AuditService auditService,
                               SendGateService sendGate, AppProperties props) {
        this.batches = batches;
        this.trips = trips;
        this.bookings = bookings;
        this.travellers = travellers;
        this.payments = payments;
        this.seatHolds = seatHolds;
        this.handoffs = handoffs;
        this.customers = customers;
        this.leads = leads;
        this.leadService = leadService;
        this.users = users;
        this.vendors = vendors;
        this.waitlists = waitlists;
        this.complianceService = complianceService;
        this.bookingService = bookingService;
        this.auditService = auditService;
        this.sendGate = sendGate;
        this.props = props;
    }

    @Transactional(readOnly = true)
    public BatchCommandCenterResponse commandCenter(UUID batchId, UserPrincipal caller) {
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        Trip trip = trips.findById(batch.getTripId())
                .orElseThrow(() -> new NotFoundException("Trip not found: " + batch.getTripId()));

        Vendor guide = batch.getGuideId() == null ? null
                : vendors.findById(batch.getGuideId()).orElse(null);

        int amber = props.getCapacity().getAlertFillPercent();
        int fill = batch.fillPercent();
        int duration = Math.max(1, trip.getDurationDays());
        LocalDate returnDate = batch.getDepartureDate().plusDays(Math.max(0, duration - 1));

        BatchCommandCenterResponse.BatchOverview overview = new BatchCommandCenterResponse.BatchOverview(
                batch.getId(), trip.getId(), trip.getName(), trip.getCategory(), trip.getDifficulty(),
                duration, batch.getDepartureDate(), returnDate,
                batch.getMaxCapacity(), batch.getMinCapacity(), batch.getSeatsBooked(),
                batch.seatsAvailable(), fill, CapacityColor.of(fill, amber), batch.isBelowMinCapacity(),
                batch.getStatus(), batch.getGuideId(),
                guide == null ? null : guide.getName(),
                guide == null ? null : guide.getPhone(),
                batch.getTransportPlan(), batch.getBaseCamp(),
                batch.getPermitStatus(), batch.getHotelStatus(), batch.getTransportStatus(),
                batch.getBriefingStatus(), batch.getSupportStaff(),
                batch.getRoomingCutoffDate(), batch.getPaymentCutoffDate(), batch.getTransportCutoffDate(),
                batch.getDepartedAt(), batch.getCompletedAt(),
                batch.getDispatchNotes(), batch.getCloseoutNotes());

        BatchCommandCenterResponse.TripContent tripContent = new BatchCommandCenterResponse.TripContent(
                trip.getBaseCost(), trip.getItinerary(), trip.getInclusions(), trip.getExclusions());

        BatchComplianceResponse compliance = complianceService.batchSummary(batch.getId());

        // Bookings + holds + handoffs + payments
        boolean seesAll = SEES_ALL.contains(caller.role());
        List<Booking> allBatchBookings = bookings.findByBatchIdOrderByCreatedAtAsc(batchId);
        Map<UUID, SeatHold> activeHoldByBooking = new HashMap<>();
        int heldSeats = 0;
        int activeHoldsCount = 0;
        for (SeatHold h : seatHolds.findByBatchIdAndStatusIn(batchId,
                List.of(SeatHold.Status.HELD, SeatHold.Status.CONFIRMED))) {
            if (h.getBookingId() != null) {
                activeHoldByBooking.put(h.getBookingId(), h);
            }
            if (h.getStatus() == SeatHold.Status.HELD) {
                heldSeats += h.getNumSeats();
                activeHoldsCount++;
            }
        }
        Map<UUID, OperationsHandoff> handoffByBooking = new HashMap<>();
        for (OperationsHandoff oh : handoffs.findByBatchId(batchId)) {
            handoffByBooking.put(oh.getBookingId(), oh);
        }

        BigDecimal confirmedRevenue = BigDecimal.ZERO;
        BigDecimal pipelineRevenue = BigDecimal.ZERO;
        BigDecimal collectedAmount = BigDecimal.ZERO;
        BigDecimal outstandingBalance = BigDecimal.ZERO;
        List<BatchCommandCenterResponse.BatchBookingRow> bookingRows = new ArrayList<>();

        for (Booking b : allBatchBookings) {
            BigDecimal net = b.netAmount();
            List<Payment> bPayments = payments.findByBookingIdOrderByCreatedAtAsc(b.getId());
            BigDecimal paid = bPayments.stream()
                    .filter(p -> p.getStatus() == Payment.Status.COMPLETED || p.getStatus() == Payment.Status.PARTIAL)
                    .map(Payment::getAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal balance = net.subtract(paid).max(BigDecimal.ZERO);

            if (b.getStatus() == Booking.Status.CONFIRMED || b.getStatus() == Booking.Status.COMPLETED) {
                confirmedRevenue = confirmedRevenue.add(net);
                collectedAmount = collectedAmount.add(paid);
                outstandingBalance = outstandingBalance.add(balance);
            } else if (b.getStatus() == Booking.Status.QUOTATION) {
                pipelineRevenue = pipelineRevenue.add(net);
            }

            if (!seesAll && !caller.id().equals(b.getCreatedBy())) {
                continue;
            }

            Customer360 cust = customers.findById(b.getCustomerId()).orElse(null);
            OperationsHandoff oh = handoffByBooking.get(b.getId());
            SeatHold hold = activeHoldByBooking.get(b.getId());
            String payStatus = paid.compareTo(net) >= 0 && net.signum() > 0
                    ? "PAID"
                    : (paid.signum() > 0 ? "PARTIAL" : "UNPAID");

            List<TravellerResponse> travellerList = travellers.findByBookingIdOrderByCreatedAtAsc(b.getId()).stream()
                    .map(t -> new TravellerResponse(t.getId(), t.getFullName(), t.getAge(),
                            t.getGender(), t.getPhone(), t.isMedicalCertRequired()))
                    .toList();

            bookingRows.add(new BatchCommandCenterResponse.BatchBookingRow(
                    b.getId(), b.getBookingRef(), b.getStatus(), b.getCustomerId(),
                    cust == null ? "Guest" : cust.getFullName(),
                    cust == null ? null : cust.getMobileNumber(),
                    cust == null ? null : cust.getEmail(),
                    b.getLeadId(), b.getNumTravellers(), net, paid, balance, payStatus,
                    oh == null ? null : oh.getId(),
                    oh == null ? null : oh.getOpsRef(),
                    oh == null || oh.getHotelStatus() == null ? null : oh.getHotelStatus().name(),
                    oh == null || oh.getTransportStatus() == null ? null : oh.getTransportStatus().name(),
                    hold == null ? null : hold.getStatus().name(),
                    hold == null || hold.getStatus() != SeatHold.Status.HELD ? null : hold.getHeldUntil(),
                    travellerList, b.getCreatedAt()));
        }

        // Matching date-ready leads (RBAC scoped for SALES).
        UUID leadScope = seesAll ? null : caller.id();
        List<Lead> pipelineLeads = leads.findActivePipelineLeads(leadScope);
        List<BatchCommandCenterResponse.MatchedLeadRow> matchedLeadRows = new ArrayList<>();
        for (Lead l : pipelineLeads) {
            if (!TripService.leadMatchesBatch(l, batch, trip)) {
                continue;
            }
            long delta = l.getTravelDate() == null ? 0L
                    : Math.abs(l.getTravelDate().toEpochDay() - batch.getDepartureDate().toEpochDay());
            String ownerName = l.getOwnerId() == null ? null
                    : users.findById(l.getOwnerId()).map(User::getFullName).orElse(null);
            boolean fits = batch.getStatus() == Batch.Status.OPEN
                    && batch.seatsAvailable() >= Math.max(1, l.getNumPersons());
            matchedLeadRows.add(new BatchCommandCenterResponse.MatchedLeadRow(
                    l.getId(), l.getCustomerName(), l.getMobileNumber(), l.getEmail(),
                    l.getStatus(), l.getHeat(), l.getTravelDate(), l.getDateFlexibilityDays(),
                    delta, Math.max(1, l.getNumPersons()), l.getBudget(), l.getOwnerId(),
                    ownerName, batch.getId().equals(l.getPreferredBatchId()), fits));
        }
        matchedLeadRows.sort(Comparator
                .comparing(BatchCommandCenterResponse.MatchedLeadRow::preferredForThisBatch).reversed()
                .thenComparingLong(BatchCommandCenterResponse.MatchedLeadRow::dateDeltaDays));

        List<BatchWaitlistResponse> waitlistRows = listWaitlistInternal(batch, caller);
        BatchCommandCenterResponse.ReadinessSummary readiness = computeReadiness(batch, compliance, outstandingBalance);
        BatchCommandCenterResponse.FinancialSummary financials = new BatchCommandCenterResponse.FinancialSummary(
                confirmedRevenue, pipelineRevenue, collectedAmount, outstandingBalance,
                activeHoldsCount, heldSeats);

        return new BatchCommandCenterResponse(
                overview, tripContent, readiness, financials, compliance,
                bookingRows, matchedLeadRows, waitlistRows);
    }

    @Transactional
    public BatchCommandCenterResponse updateOperations(UUID batchId, BatchOperationsUpdateRequest req,
                                                       UserPrincipal caller) {
        requireOpsWriter(caller.role());
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));

        if (req.minCapacity() != null && req.minCapacity() != batch.getMinCapacity()) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "min_capacity",
                    String.valueOf(batch.getMinCapacity()), String.valueOf(req.minCapacity()));
            batch.setMinCapacity(req.minCapacity());
        }
        if (req.baseCamp() != null) {
            String next = XssSanitizer.text(req.baseCamp().trim());
            if (!next.equals(batch.getBaseCamp())) {
                auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "base_camp", batch.getBaseCamp(), next);
                batch.setBaseCamp(next.isBlank() ? null : next);
            }
        }
        if (req.permitStatus() != null && req.permitStatus() != batch.getPermitStatus()) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "permit_status",
                    batch.getPermitStatus().name(), req.permitStatus().name());
            batch.setPermitStatus(req.permitStatus());
        }
        if (req.hotelStatus() != null && req.hotelStatus() != batch.getHotelStatus()) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "hotel_status",
                    batch.getHotelStatus().name(), req.hotelStatus().name());
            batch.setHotelStatus(req.hotelStatus());
        }
        if (req.transportStatus() != null && req.transportStatus() != batch.getTransportStatus()) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "transport_status",
                    batch.getTransportStatus().name(), req.transportStatus().name());
            batch.setTransportStatus(req.transportStatus());
        }
        if (req.briefingStatus() != null && req.briefingStatus() != batch.getBriefingStatus()) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "briefing_status",
                    batch.getBriefingStatus().name(), req.briefingStatus().name());
            batch.setBriefingStatus(req.briefingStatus());
        }
        if (req.supportStaff() != null) {
            String next = XssSanitizer.text(req.supportStaff().trim());
            if (!next.equals(batch.getSupportStaff())) {
                auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "support_staff", batch.getSupportStaff(), next);
                batch.setSupportStaff(next.isBlank() ? null : next);
            }
        }
        if (req.roomingCutoffDate() != null && !req.roomingCutoffDate().equals(batch.getRoomingCutoffDate())) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "rooming_cutoff_date",
                    str(batch.getRoomingCutoffDate()), req.roomingCutoffDate().toString());
            batch.setRoomingCutoffDate(req.roomingCutoffDate());
        }
        if (req.paymentCutoffDate() != null && !req.paymentCutoffDate().equals(batch.getPaymentCutoffDate())) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "payment_cutoff_date",
                    str(batch.getPaymentCutoffDate()), req.paymentCutoffDate().toString());
            batch.setPaymentCutoffDate(req.paymentCutoffDate());
        }
        if (req.transportCutoffDate() != null && !req.transportCutoffDate().equals(batch.getTransportCutoffDate())) {
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "transport_cutoff_date",
                    str(batch.getTransportCutoffDate()), req.transportCutoffDate().toString());
            batch.setTransportCutoffDate(req.transportCutoffDate());
        }
        if (req.dispatchNotes() != null) {
            String next = XssSanitizer.text(req.dispatchNotes().trim());
            batch.setDispatchNotes(next.isBlank() ? null : next);
        }
        if (req.closeoutNotes() != null) {
            String next = XssSanitizer.text(req.closeoutNotes().trim());
            batch.setCloseoutNotes(next.isBlank() ? null : next);
        }

        batches.save(batch);
        return commandCenter(batchId, caller);
    }

    @Transactional
    public BatchCommandCenterResponse dispatch(UUID batchId, BatchLifecycleRequest req, UserPrincipal caller) {
        requireOpsWriter(caller.role());
        Batch batch = batches.findWithLockById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        if (batch.getStatus() == Batch.Status.CANCELLED || batch.getStatus() == Batch.Status.COMPLETED) {
            throw new ConflictException("Cannot dispatch a " + batch.getStatus() + " batch");
        }
        if (batch.getStatus() == Batch.Status.IN_PROGRESS) {
            return commandCenter(batchId, caller);
        }
        BatchComplianceResponse compliance = complianceService.batchSummary(batchId);
        if (!compliance.readyForDeparture()) {
            throw new ConflictException("Cannot dispatch batch: compliance is " + compliance.compliancePercent()
                    + "% (required " + compliance.readyThresholdPercent() + "%). Missing "
                    + compliance.remainingItems() + " verified document(s).");
        }
        String oldStatus = batch.getStatus().name();
        batch.setStatus(Batch.Status.IN_PROGRESS);
        batch.setDepartedAt(Instant.now());
        if (req != null && req.notes() != null && !req.notes().isBlank()) {
            batch.setDispatchNotes(XssSanitizer.text(req.notes().trim()));
        }
        batches.save(batch);
        auditService.statusChange("BATCH", batch.getId(), "status", oldStatus, Batch.Status.IN_PROGRESS.name());
        return commandCenter(batchId, caller);
    }

    @Transactional
    public BatchCommandCenterResponse completeBatch(UUID batchId, BatchLifecycleRequest req, UserPrincipal caller) {
        requireOpsWriter(caller.role());
        Batch batch = batches.findWithLockById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        if (batch.getStatus() == Batch.Status.CANCELLED) {
            throw new ConflictException("Cannot complete a CANCELLED batch");
        }
        if (batch.getStatus() == Batch.Status.COMPLETED) {
            return commandCenter(batchId, caller);
        }
        String oldStatus = batch.getStatus().name();
        batch.setStatus(Batch.Status.COMPLETED);
        batch.setCompletedAt(Instant.now());
        if (req != null && req.notes() != null && !req.notes().isBlank()) {
            batch.setCloseoutNotes(XssSanitizer.text(req.notes().trim()));
        }
        batches.save(batch);
        auditService.statusChange("BATCH", batch.getId(), "status", oldStatus, Batch.Status.COMPLETED.name());

        String note = req != null && req.notes() != null && !req.notes().isBlank()
                ? req.notes().trim()
                : "Completed via end-of-batch closeout";
        for (Booking b : bookings.findByBatchIdAndStatus(batchId, Booking.Status.CONFIRMED)) {
            bookingService.updateStatus(b.getId(), new BookingStatusRequest(Booking.Status.COMPLETED, note), caller);
        }

        List<BatchWaitlist> openWaitlist = waitlists.findByBatchIdAndStatusInOrderByPriorityScoreDescCreatedAtAsc(
                batchId, List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED));
        if (!openWaitlist.isEmpty()) {
            openWaitlist.forEach(w -> w.setStatus(BatchWaitlist.Status.EXPIRED));
            waitlists.saveAll(openWaitlist);
        }
        return commandCenter(batchId, caller);
    }

    // ------------------------------------------------------------------ Waitlist

    @Transactional(readOnly = true)
    public List<BatchWaitlistResponse> listWaitlist(UUID batchId, UserPrincipal caller) {
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        return listWaitlistInternal(batch, caller);
    }

    @Transactional
    public BatchWaitlistResponse addWaitlist(UUID batchId, BatchWaitlistRequest req, UserPrincipal caller) {
        requireAnyWriter(caller.role());
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        if (batch.getStatus() == Batch.Status.CANCELLED || batch.getStatus() == Batch.Status.COMPLETED) {
            throw new BadRequestException("Cannot join waitlist for a " + batch.getStatus() + " batch");
        }

        if (req.leadId() != null) {
            Lead lead = leads.findById(req.leadId())
                    .orElseThrow(() -> new NotFoundException("Lead not found: " + req.leadId()));
            if (!SEES_ALL.contains(caller.role()) && !caller.id().equals(lead.getOwnerId())) {
                throw new ForbiddenException("You can only waitlist leads assigned to you");
            }
            var existing = waitlists.findFirstByBatchIdAndLeadIdAndStatusIn(
                    batchId, lead.getId(), List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED));
            if (existing.isPresent()) {
                return toWaitlistResponse(existing.get(), batch);
            }
            int seats = req.numSeats() != null ? req.numSeats() : Math.max(1, lead.getNumPersons());
            int priority = LeadBatchService.computePriority(lead);
            BatchWaitlist saved = waitlists.save(new BatchWaitlist(
                    batchId, lead.getId(), lead.getCustomerName(), lead.getMobileNumber(),
                    lead.getEmail(), seats, priority, req.notes(), lead.getOwnerId()));
            auditService.record("BATCH_WAITLIST", saved.getId(), AuditAction.CREATE,
                    "batch_id", null, batchId.toString());
            return toWaitlistResponse(saved, batch);
        }

        if (req.customerName() == null || req.customerName().isBlank()
                || req.mobileNumber() == null || req.mobileNumber().isBlank()) {
            throw new BadRequestException("customerName and mobileNumber are required when leadId is not supplied");
        }
        String digits = PhoneUtils.normalize(req.mobileNumber());
        if (digits == null) {
            throw new BadRequestException("mobileNumber must be a valid Indian mobile number");
        }
        int seats = req.numSeats() != null ? req.numSeats() : 1;
        BatchWaitlist saved = waitlists.save(new BatchWaitlist(
                batchId, null, req.customerName().trim(), req.mobileNumber().trim(),
                req.email(), seats, 10, req.notes(), caller.id()));
        auditService.record("BATCH_WAITLIST", saved.getId(), AuditAction.CREATE,
                "batch_id", null, batchId.toString());
        return toWaitlistResponse(saved, batch);
    }

    @Transactional
    public BookingResponse promoteWaitlist(UUID batchId, UUID entryId, ConvertLeadToBatchRequest overrideReq,
                                           UserPrincipal caller) {
        requireAnyWriter(caller.role());
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        BatchWaitlist entry = waitlists.findById(entryId)
                .orElseThrow(() -> new NotFoundException("Waitlist entry not found: " + entryId));
        if (!entry.getBatchId().equals(batchId)) {
            throw new BadRequestException("Waitlist entry does not belong to this batch");
        }
        if (entry.getStatus() != BatchWaitlist.Status.WAITING && entry.getStatus() != BatchWaitlist.Status.OFFERED) {
            throw new ConflictException("Waitlist entry is already " + entry.getStatus());
        }
        if (!SEES_ALL.contains(caller.role()) && entry.getOwnerId() != null && !caller.id().equals(entry.getOwnerId())) {
            throw new ForbiddenException("You can only promote waitlist entries you own");
        }

        int numSeats = overrideReq != null && overrideReq.numTravellers() != null
                ? overrideReq.numTravellers()
                : entry.getNumSeats();

        BookingResponse created;
        if (entry.getLeadId() != null) {
            Lead lead = leads.findById(entry.getLeadId())
                    .orElseThrow(() -> new NotFoundException("Linked lead not found: " + entry.getLeadId()));
            if (lead.getStatus() == Lead.Status.NEW || lead.getStatus() == Lead.Status.INTERESTED) {
                leadService.updateStatus(lead.getId(),
                        new LeadStatusRequest(Lead.Status.QUOTATION_SENT, null,
                                "Promoted from waitlist on " + batch.getDepartureDate()),
                        caller);
            }
            List<TravellerInput> travellers = overrideReq == null ? null : overrideReq.travellers();
            if ((travellers == null || travellers.isEmpty()) && numSeats == 1) {
                travellers = List.of(new TravellerInput(entry.getCustomerName(), null, null,
                        entry.getMobileNumber(), false));
            }
            created = bookingService.create(new BookingCreateRequest(
                    null, lead.getId(), lead.getAccountId(), batch.getTripId(), batch.getId(),
                    null, numSeats, overrideReq == null ? null : overrideReq.discountAmount(),
                    overrideReq == null ? entry.getNotes() : overrideReq.notes(), travellers), caller);
        } else {
            String digits = PhoneUtils.normalize(entry.getMobileNumber());
            if (digits == null) {
                throw new BadRequestException("Invalid mobile number on waitlist entry");
            }
            Customer360 customer = customers.findByMobileDigits(digits).orElseGet(() -> {
                Customer360 c = Customer360.fromLead(entry.getCustomerName(), entry.getMobileNumber(),
                        digits, entry.getMobileNumber(), entry.getEmail(), true,
                        "promoted from batch waitlist");
                return customers.save(c);
            });
            List<TravellerInput> travellers = overrideReq == null ? null : overrideReq.travellers();
            if ((travellers == null || travellers.isEmpty()) && numSeats == 1) {
                travellers = List.of(new TravellerInput(entry.getCustomerName(), null, null,
                        entry.getMobileNumber(), false));
            }
            created = bookingService.create(new BookingCreateRequest(
                    customer.getId(), null, null, batch.getTripId(), batch.getId(),
                    null, numSeats, overrideReq == null ? null : overrideReq.discountAmount(),
                    overrideReq == null ? entry.getNotes() : overrideReq.notes(), travellers), caller);
        }

        if (overrideReq != null && Boolean.TRUE.equals(overrideReq.confirmImmediately())) {
            created = bookingService.updateStatus(created.id(),
                    new BookingStatusRequest(Booking.Status.CONFIRMED, "Confirmed on waitlist promotion"), caller);
        }

        entry.setStatus(BatchWaitlist.Status.PROMOTED);
        entry.setPromotedBookingId(created.id());
        waitlists.save(entry);
        auditService.statusChange("BATCH_WAITLIST", entry.getId(), "status", "WAITING", "PROMOTED");
        return created;
    }

    @Transactional
    public void cancelWaitlist(UUID batchId, UUID entryId, UserPrincipal caller) {
        requireAnyWriter(caller.role());
        BatchWaitlist entry = waitlists.findById(entryId)
                .orElseThrow(() -> new NotFoundException("Waitlist entry not found: " + entryId));
        if (!entry.getBatchId().equals(batchId)) {
            throw new BadRequestException("Waitlist entry does not belong to this batch");
        }
        if (!SEES_ALL.contains(caller.role()) && entry.getOwnerId() != null && !caller.id().equals(entry.getOwnerId())) {
            throw new ForbiddenException("You can only cancel waitlist entries you own");
        }
        if (entry.getStatus() == BatchWaitlist.Status.CANCELLED) return;
        String old = entry.getStatus().name();
        entry.setStatus(BatchWaitlist.Status.CANCELLED);
        waitlists.save(entry);
        auditService.statusChange("BATCH_WAITLIST", entry.getId(), "status", old, "CANCELLED");
    }

    // ------------------------------------------------------------------ Lead Demand Desk

    @Transactional(readOnly = true)
    public BatchLeadDemandResponse leadDemand(LocalDate from, LocalDate to, UserPrincipal caller) {
        LocalDate start = from != null ? from : LocalDate.now();
        LocalDate end = to != null ? to : start.plusDays(90);
        if (end.isBefore(start)) {
            throw new BadRequestException("to must be on or after from");
        }
        boolean seesAll = SEES_ALL.contains(caller.role());
        UUID scopeOwner = seesAll ? null : caller.id();

        List<Batch> upcoming = batches.findUpcomingBetween(start, end);
        List<Lead> activeLeads = leads.findActivePipelineLeads(scopeOwner);
        List<Trip> allTrips = trips.findAllByActiveTrueOrderByNameAsc();
        Map<UUID, Trip> tripMap = new HashMap<>();
        allTrips.forEach(t -> tripMap.put(t.getId(), t));

        List<UUID> batchIds = upcoming.stream().map(Batch::getId).toList();
        Map<UUID, List<BatchWaitlist>> waitlistByBatch = new HashMap<>();
        if (!batchIds.isEmpty()) {
            for (BatchWaitlist w : waitlists.findByBatchIdInAndStatusIn(batchIds,
                    List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED))) {
                waitlistByBatch.computeIfAbsent(w.getBatchId(), k -> new ArrayList<>()).add(w);
            }
        }

        int amber = props.getCapacity().getAlertFillPercent();
        int totalOpenSeats = 0;
        int totalPipelineLeadSeats = 0;
        int totalWaitlistSeats = 0;
        Set<UUID> leadsMatchedToAnyBatch = new LinkedHashSet<>();
        List<BatchLeadDemandResponse.BatchDemandRow> demandRows = new ArrayList<>();

        for (Batch b : upcoming) {
            Trip t = tripMap.computeIfAbsent(b.getTripId(), id -> trips.findById(id).orElse(null));
            if (t == null) continue;

            long matchedCount = 0;
            int matchedSeats = 0;
            for (Lead l : activeLeads) {
                if (TripService.leadMatchesBatch(l, b, t)) {
                    matchedCount++;
                    matchedSeats += Math.max(1, l.getNumPersons());
                    leadsMatchedToAnyBatch.add(l.getId());
                }
            }
            List<BatchWaitlist> wl = waitlistByBatch.getOrDefault(b.getId(), List.of());
            int wlSeats = wl.stream().mapToInt(BatchWaitlist::getNumSeats).sum();

            totalOpenSeats += b.seatsAvailable();
            totalPipelineLeadSeats += matchedSeats;
            totalWaitlistSeats += wlSeats;

            int projectedFill = b.getMaxCapacity() <= 0 ? 0
                    : (int) Math.round((b.getSeatsBooked() + matchedSeats) * 100.0 / b.getMaxCapacity());

            demandRows.add(new BatchLeadDemandResponse.BatchDemandRow(
                    b.getId(), t.getId(), t.getName(), b.getDepartureDate(), b.getStatus(),
                    b.getMaxCapacity(), b.getMinCapacity(), b.getSeatsBooked(), b.seatsAvailable(),
                    b.fillPercent(), CapacityColor.of(b.fillPercent(), amber), b.isBelowMinCapacity(),
                    matchedCount, matchedSeats, wl.size(), wlSeats, projectedFill));
        }

        // Active date-ready leads that do NOT match any upcoming open batch yet.
        List<BatchLeadDemandResponse.UnmatchedLeadRow> unmatched = new ArrayList<>();
        for (Lead l : activeLeads) {
            if (leadsMatchedToAnyBatch.contains(l.getId())) continue;
            if (l.getTravelDate() == null && l.getTripId() == null) continue;

            Trip resolvedTrip = l.getTripId() != null ? tripMap.computeIfAbsent(l.getTripId(),
                    id -> trips.findById(id).orElse(null)) : null;
            if (resolvedTrip == null && l.getDestination() != null && !l.getDestination().isBlank()) {
                resolvedTrip = allTrips.stream()
                        .filter(t -> TripService.destinationMatchesTrip(l.getDestination(), t.getName()))
                        .findFirst().orElse(null);
            }

            Batch closest = null;
            long bestDelta = Long.MAX_VALUE;
            if (resolvedTrip != null && resolvedTrip.getBookingType() == Trip.BookingType.FIXED_BATCH) {
                for (Batch b : upcoming) {
                    if (!b.getTripId().equals(resolvedTrip.getId())) continue;
                    long d = l.getTravelDate() == null ? Math.max(0, b.getDepartureDate().toEpochDay() - start.toEpochDay())
                            : Math.abs(b.getDepartureDate().toEpochDay() - l.getTravelDate().toEpochDay());
                    if (d < bestDelta) {
                        bestDelta = d;
                        closest = b;
                    }
                }
            }

            boolean canScheduleExact = l.getTravelDate() != null
                    && !l.getTravelDate().isBefore(LocalDate.now())
                    && resolvedTrip != null
                    && resolvedTrip.getBookingType() == Trip.BookingType.FIXED_BATCH
                    && (closest == null || !closest.getDepartureDate().equals(l.getTravelDate()));

            String ownerName = l.getOwnerId() == null ? null
                    : users.findById(l.getOwnerId()).map(User::getFullName).orElse(null);

            unmatched.add(new BatchLeadDemandResponse.UnmatchedLeadRow(
                    l.getId(), l.getCustomerName(), l.getMobileNumber(), l.getStatus(), l.getHeat(),
                    resolvedTrip == null ? l.getTripId() : resolvedTrip.getId(),
                    resolvedTrip != null ? resolvedTrip.getName()
                            : (l.getDestination() == null || l.getDestination().isBlank() ? "Unspecified trek" : l.getDestination()),
                    l.getTravelDate(), Math.max(1, l.getNumPersons()), l.getBudget(), ownerName,
                    closest == null ? null : closest.getId(),
                    closest == null ? null : closest.getDepartureDate(),
                    closest == null ? null : closest.seatsAvailable(),
                    closest == null ? null : bestDelta,
                    canScheduleExact));
        }

        return new BatchLeadDemandResponse(
                demandRows.size(), totalOpenSeats, totalPipelineLeadSeats,
                totalWaitlistSeats, unmatched.size(), demandRows, unmatched);
    }

    // ------------------------------------------------------------------ Broadcast & Manifest Export

    @Transactional
    public BatchBroadcastResponse broadcast(UUID batchId, BatchBroadcastRequest req, UserPrincipal caller) {
        requireOpsWriter(caller.role());
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        Trip trip = trips.findById(batch.getTripId())
                .orElseThrow(() -> new NotFoundException("Trip not found: " + batch.getTripId()));

        String subject = req.subject() != null && !req.subject().isBlank()
                ? req.subject().trim()
                : trip.getName() + " (" + batch.getDepartureDate() + ") update";
        String body = req.message().trim();

        int targeted = 0;
        int sent = 0;
        int blocked = 0;
        int skipped = 0;
        List<String> outcomes = new ArrayList<>();
        Set<String> dedupeKeys = new LinkedHashSet<>();

        if (req.audience() == BatchBroadcastRequest.Audience.WAITLIST) {
            for (BatchWaitlist w : waitlists.findByBatchIdAndStatusInOrderByPriorityScoreDescCreatedAtAsc(
                    batchId, List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED))) {
                targeted++;
                SubjectType subjectType = w.getLeadId() != null ? SubjectType.LEAD : SubjectType.CUSTOMER;
                UUID subjectId = w.getLeadId() != null ? w.getLeadId() : w.getId();
                String dedupe = w.getMobileNumber() + "|" + (w.getEmail() == null ? "" : w.getEmail());
                if (!dedupeKeys.add(dedupe)) continue;

                SendOutcome res = dispatchMessage(req.channel(), subjectType, subjectId,
                        w.getMobileNumber(), w.getEmail(), subject, body, caller.id());
                if (res == SendOutcome.SENT) sent++;
                else if (res == SendOutcome.BLOCKED) blocked++;
                else skipped++;
                outcomes.add(w.getCustomerName() + ": " + res.name());
            }
        } else {
            List<Booking> targets = req.audience() == BatchBroadcastRequest.Audience.CONFIRMED_TRAVELLERS
                    ? bookings.findByBatchIdAndStatus(batchId, Booking.Status.CONFIRMED)
                    : bookings.findByBatchIdOrderByCreatedAtAsc(batchId).stream()
                            .filter(b -> b.getStatus() != Booking.Status.CANCELLED).toList();
            for (Booking b : targets) {
                Customer360 cust = customers.findById(b.getCustomerId()).orElse(null);
                if (cust == null) continue;
                String dedupe = cust.getId().toString();
                if (!dedupeKeys.add(dedupe)) continue;
                targeted++;
                String mobile = cust.getWhatsappNumber() != null && !cust.getWhatsappNumber().isBlank()
                        ? cust.getWhatsappNumber() : cust.getMobileNumber();
                SendOutcome res = dispatchMessage(req.channel(), SubjectType.CUSTOMER, cust.getId(),
                        mobile, cust.getEmail(), subject, body, caller.id());
                if (res == SendOutcome.SENT) sent++;
                else if (res == SendOutcome.BLOCKED) blocked++;
                else skipped++;
                outcomes.add(cust.getFullName() + ": " + res.name());
            }
        }

        auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "broadcast",
                null, req.channel() + " " + req.audience() + " sent=" + sent + "/" + targeted);
        return new BatchBroadcastResponse(targeted, sent, blocked, skipped, outcomes);
    }

    @Transactional(readOnly = true)
    public String exportManifestCsv(UUID batchId, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role())) {
            throw new ForbiddenException("Only operations or managers can export the batch manifest");
        }
        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        Trip trip = trips.findById(batch.getTripId())
                .orElseThrow(() -> new NotFoundException("Trip not found: " + batch.getTripId()));

        BatchComplianceResponse compliance = complianceService.batchSummary(batchId);
        Map<UUID, TravellerComplianceResponse> compByTraveller = new HashMap<>();
        for (TravellerComplianceResponse tc : compliance.travellers()) {
            compByTraveller.put(tc.travellerId(), tc);
        }

        StringBuilder sb = new StringBuilder();
        sb.append("Trip,DepartureDate,BookingRef,BookingStatus,LeadCustomer,Mobile,TravellerName,Age,Gender,")
          .append("CompliancePercent,MissingItems,PaidINR,BalanceINR\n");

        for (Booking b : bookings.findByBatchIdOrderByCreatedAtAsc(batchId)) {
            if (b.getStatus() == Booking.Status.CANCELLED) continue;
            Customer360 cust = customers.findById(b.getCustomerId()).orElse(null);
            BigDecimal paid = payments.findByBookingIdOrderByCreatedAtAsc(b.getId()).stream()
                    .filter(p -> p.getStatus() == Payment.Status.COMPLETED || p.getStatus() == Payment.Status.PARTIAL)
                    .map(Payment::getAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal bal = b.netAmount().subtract(paid).max(BigDecimal.ZERO);

            List<Traveller> trList = travellers.findByBookingIdOrderByCreatedAtAsc(b.getId());
            if (trList.isEmpty()) {
                sb.append(csv(trip.getName())).append(',')
                  .append(csv(batch.getDepartureDate().toString())).append(',')
                  .append(csv(b.getBookingRef())).append(',')
                  .append(csv(b.getStatus().name())).append(',')
                  .append(csv(cust == null ? "Guest" : cust.getFullName())).append(',')
                  .append(csv(cust == null ? "" : cust.getMobileNumber())).append(',')
                  .append(csv("Pending roster (" + b.getNumTravellers() + " pax)")).append(",,,,")
                  .append(csv(paid.toPlainString())).append(',')
                  .append(csv(bal.toPlainString())).append('\n');
                continue;
            }
            for (Traveller t : trList) {
                TravellerComplianceResponse tc = compByTraveller.get(t.getId());
                String missing = tc == null ? "Not checked"
                        : tc.items().stream()
                        .filter(i -> i.required() && i.status() != com.securetravels.crm.document.ComplianceStatus.VERIFIED)
                        .map(i -> i.item().name())
                        .reduce((a, c) -> a + "; " + c)
                        .orElse("All verified");
                sb.append(csv(trip.getName())).append(',')
                  .append(csv(batch.getDepartureDate().toString())).append(',')
                  .append(csv(b.getBookingRef())).append(',')
                  .append(csv(b.getStatus().name())).append(',')
                  .append(csv(cust == null ? "Guest" : cust.getFullName())).append(',')
                  .append(csv(cust == null ? "" : cust.getMobileNumber())).append(',')
                  .append(csv(t.getFullName())).append(',')
                  .append(csv(t.getAge() == null ? "" : String.valueOf(t.getAge()))).append(',')
                  .append(csv(t.getGender() == null ? "" : t.getGender())).append(',')
                  .append(csv(tc == null ? "0" : String.valueOf(tc.compliancePercent()))).append(',')
                  .append(csv(missing)).append(',')
                  .append(csv(paid.toPlainString())).append(',')
                  .append(csv(bal.toPlainString())).append('\n');
            }
        }
        return sb.toString();
    }

    // ------------------------------------------------------------------ helpers

    private List<BatchWaitlistResponse> listWaitlistInternal(Batch batch, UserPrincipal caller) {
        boolean seesAll = SEES_ALL.contains(caller.role());
        return waitlists.findByBatchIdOrderByPriorityScoreDescCreatedAtAsc(batch.getId()).stream()
                .filter(w -> seesAll || w.getOwnerId() == null || caller.id().equals(w.getOwnerId()))
                .map(w -> toWaitlistResponse(w, batch))
                .toList();
    }

    private BatchWaitlistResponse toWaitlistResponse(BatchWaitlist w, Batch batch) {
        String ownerName = w.getOwnerId() == null ? null
                : users.findById(w.getOwnerId()).map(User::getFullName).orElse(null);
        boolean canPromote = batch.getStatus() == Batch.Status.OPEN
                && batch.seatsAvailable() >= w.getNumSeats()
                && (w.getStatus() == BatchWaitlist.Status.WAITING || w.getStatus() == BatchWaitlist.Status.OFFERED);
        return new BatchWaitlistResponse(
                w.getId(), w.getBatchId(), w.getLeadId(), w.getCustomerName(),
                w.getMobileNumber(), w.getEmail(), w.getNumSeats(), w.getPriorityScore(),
                w.getStatus(), w.getNotes(), w.getOwnerId(), ownerName,
                canPromote, w.getOfferedAt(), w.getPromotedBookingId(), w.getCreatedAt());
    }

    private BatchCommandCenterResponse.ReadinessSummary computeReadiness(
            Batch batch, BatchComplianceResponse compliance, BigDecimal outstandingBalance) {
        int score = 0;
        List<String> blockers = new ArrayList<>();

        if (batch.getGuideId() != null) score += 20;
        else blockers.add("Assign a trek guide / leader");

        if (batch.getTransportPlan() != null && !batch.getTransportPlan().isBlank()
                && batch.getTransportStatus() == Batch.ArrangementStatus.CONFIRMED) {
            score += 20;
        } else {
            blockers.add("Confirm transport plan & vendor");
        }

        if (batch.getPermitStatus() == Batch.PermitStatus.APPROVED
                || batch.getPermitStatus() == Batch.PermitStatus.NOT_REQUIRED) {
            score += 15;
        } else {
            blockers.add("Approve forest / local permits (" + batch.getPermitStatus() + ")");
        }

        if (batch.getHotelStatus() == Batch.ArrangementStatus.CONFIRMED) score += 15;
        else blockers.add("Confirm basecamp / campsite stay (" + batch.getHotelStatus() + ")");

        if (compliance.readyForDeparture()) score += 20;
        else blockers.add("Complete traveller compliance (" + compliance.compliancePercent() + "% / "
                + compliance.readyThresholdPercent() + "% required)");

        if (outstandingBalance.signum() == 0) score += 10;
        else blockers.add("Collect ₹" + outstandingBalance.toPlainString() + " pending balance");

        if (batch.isBelowMinCapacity() && batch.getStatus() != Batch.Status.COMPLETED) {
            blockers.add("Below minimum viable group (" + batch.getSeatsBooked() + "/"
                    + Math.min(batch.getMinCapacity(), batch.getMaxCapacity()) + " seats)");
        }

        return new BatchCommandCenterResponse.ReadinessSummary(
                Math.min(100, score), compliance.readyForDeparture(), blockers);
    }

    private enum SendOutcome { SENT, BLOCKED, SKIPPED }

    private SendOutcome dispatchMessage(BatchBroadcastRequest.Channel channel, SubjectType subjectType,
                                        UUID subjectId, String mobile, String email,
                                        String subject, String body, UUID actorId) {
        if (channel == BatchBroadcastRequest.Channel.WHATSAPP) {
            if (mobile == null || mobile.isBlank()) return SendOutcome.SKIPPED;
            SendDecision decision = sendGate.request(
                    SendRequest.whatsappFreeform(subjectType, subjectId, mobile, body, actorId));
            return decision.accepted() ? SendOutcome.SENT : SendOutcome.BLOCKED;
        }
        if (email == null || email.isBlank()) return SendOutcome.SKIPPED;
        SendDecision decision = sendGate.request(
                SendRequest.emailWithSubject(subjectType, subjectId, null, email, subject, List.of(body), actorId));
        return decision.accepted() ? SendOutcome.SENT : SendOutcome.BLOCKED;
    }

    private static String csv(String raw) {
        if (raw == null) return "";
        String s = raw;
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) {
            s = "'" + s;
        }
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    private static String str(Object o) { return o == null ? null : o.toString(); }

    private static void requireOpsWriter(Role role) {
        if (!OPS_WRITERS.contains(role)) {
            throw new ForbiddenException("Only operations or managers can perform this batch action");
        }
    }

    private static void requireAnyWriter(Role role) {
        if (role != Role.SALES && !OPS_WRITERS.contains(role)) {
            throw new ForbiddenException("This role (" + role + ") cannot perform this action");
        }
    }
}
