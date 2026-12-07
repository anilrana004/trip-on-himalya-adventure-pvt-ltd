package com.securetravels.crm.trip;

import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.config.AppProperties;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ConflictException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.util.XssSanitizer;
import com.securetravels.crm.document.ComplianceService;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.trip.dto.BatchGenerateRequest;
import com.securetravels.crm.trip.dto.BatchGenerateResponse;
import com.securetravels.crm.trip.dto.BatchRecurrence;
import com.securetravels.crm.trip.dto.BatchResponse;
import com.securetravels.crm.trip.dto.TripCreateRequest;
import com.securetravels.crm.trip.dto.TripDetailResponse;
import com.securetravels.crm.trip.dto.TripUpdateRequest;
import com.securetravels.crm.trip.dto.UpcomingBatchResponse;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.UserPrincipal;
import com.securetravels.crm.vendors.Vendor;
import com.securetravels.crm.vendors.VendorRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

@Service
public class TripService {

    private static final Logger log = LoggerFactory.getLogger(TripService.class);

    private final TripRepository trips;
    private final BatchRepository batches;
    private final VendorRepository vendors;
    private final AuditService auditService;
    private final ComplianceService complianceService;
    private final AppProperties props;
    private final LeadRepository leads;
    private final BatchWaitlistRepository waitlists;

    public TripService(TripRepository trips, BatchRepository batches, VendorRepository vendors,
                       AuditService auditService, ComplianceService complianceService,
                       AppProperties props, LeadRepository leads, BatchWaitlistRepository waitlists) {
        this.trips = trips;
        this.batches = batches;
        this.vendors = vendors;
        this.auditService = auditService;
        this.complianceService = complianceService;
        this.props = props;
        this.leads = leads;
        this.waitlists = waitlists;
    }

    @Transactional
    public TripDetailResponse create(TripCreateRequest request, UserPrincipal caller) {
        return create(request, caller, true);
    }

    @Transactional
    public TripDetailResponse create(TripCreateRequest request, UserPrincipal caller, boolean active) {
        requireManager(caller);

        Trip trip = new Trip();
        trip.setName(request.name());
        trip.setSlug(nextAvailableSlug(resolveSlug(request.name(), request.slug())));
        trip.setCategory(request.category());
        trip.setBookingType(request.bookingType());
        trip.setDifficulty(request.difficulty());
        trip.setBaseCost(request.baseCost());
        trip.setDurationDays(request.durationDays());
        trip.setItinerary(XssSanitizer.text(request.itinerary()));
        trip.setInclusions(XssSanitizer.text(request.inclusions()));
        trip.setExclusions(XssSanitizer.text(request.exclusions()));
        trip.setActive(active);

        Trip saved = trips.save(trip);
        auditService.record("TRIP", saved.getId(), AuditAction.CREATE, "name", null, saved.getName());
        return toDetail(saved);
    }

    /** Next unused public address. Used when a clone needs its own slug. */
    public String unusedSlug(String raw) {
        return nextAvailableSlug(slugify(raw == null || raw.isBlank() ? "trip" : raw));
    }

    /**
     * {@code activeOnly=true} → public catalogue (filters / pickers).
     * {@code activeOnly=false} → full catalogue including drafts (manager CRM).
     */
    @Transactional(readOnly = true)
    public List<Trip> list(boolean activeOnly) {
        return activeOnly
                ? trips.findAllByActiveTrueOrderByNameAsc()
                : trips.findAllByOrderByNameAsc();
    }

    @Transactional(readOnly = true)
    public TripDetailResponse get(UUID id) {
        return toDetail(getTrip(id));
    }

    @Transactional
    public TripDetailResponse update(UUID id, TripUpdateRequest request, UserPrincipal caller) {
        requireManager(caller);

        Trip trip = getTrip(id);
        auditChange(trip, "name", trip.getName(), request.name(), trip::setName);
        if (request.slug() != null && !request.slug().isBlank()) {
            applySlug(trip, request.slug());
        }
        if (request.category() != null) {
            auditChange(trip, "category", trip.getCategory().name(), request.category().name(),
                    v -> trip.setCategory(Trip.Category.valueOf(v)));
        }
        if (request.bookingType() != null) {
            auditChange(trip, "bookingType", trip.getBookingType().name(), request.bookingType().name(),
                    v -> trip.setBookingType(Trip.BookingType.valueOf(v)));
        }
        if (request.difficulty() != null) {
            auditChange(trip, "difficulty", trip.getDifficulty() == null ? null : trip.getDifficulty().name(),
                    request.difficulty().name(), v -> trip.setDifficulty(Trip.Difficulty.valueOf(v)));
        }
        auditChange(trip, "baseCost", trip.getBaseCost() == null ? null : trip.getBaseCost().toString(),
                request.baseCost() == null ? null : request.baseCost().toString(),
                v -> trip.setBaseCost(new BigDecimal(v)));
        auditChange(trip, "durationDays", String.valueOf(trip.getDurationDays()),
                request.durationDays() == null ? null : String.valueOf(request.durationDays()),
                v -> trip.setDurationDays(Integer.parseInt(v)));
        if (request.itinerary() != null) {
            auditChange(trip, "itinerary", trip.getItinerary(), XssSanitizer.text(request.itinerary()), trip::setItinerary);
        }
        if (request.inclusions() != null) {
            auditChange(trip, "inclusions", trip.getInclusions(), XssSanitizer.text(request.inclusions()), trip::setInclusions);
        }
        if (request.exclusions() != null) {
            auditChange(trip, "exclusions", trip.getExclusions(), XssSanitizer.text(request.exclusions()), trip::setExclusions);
        }
        if (request.coverImageUrl() != null) {
            String next = normalizeCover(request.coverImageUrl());
            if (!java.util.Objects.equals(trip.getCoverImageUrl(), next)) {
                auditService.record("TRIP", trip.getId(), AuditAction.UPDATE, "cover_image_url",
                        trip.getCoverImageUrl(), next);
                trip.setCoverImageUrl(next);
            }
        }
        if (request.metaTitle() != null) {
            applyText(trip, "meta_title", trip.getMetaTitle(), normalizeCopy(request.metaTitle(), 70, "Search title"),
                    trip::setMetaTitle);
        }
        if (request.metaDescription() != null) {
            applyText(trip, "meta_description", trip.getMetaDescription(),
                    normalizeCopy(request.metaDescription(), 160, "Search description"), trip::setMetaDescription);
        }
        if (request.contentBrief() != null) {
            applyText(trip, "content_brief", trip.getContentBrief(),
                    normalizeCopy(request.contentBrief(), 2000, "Content brief"), trip::setContentBrief);
        }
        if (request.active() != null) {
            auditChange(trip, "active", String.valueOf(trip.isActive()), String.valueOf(request.active()),
                    v -> trip.setActive(Boolean.parseBoolean(v)));
            if (!request.active()) {
                auditService.record("TRIP", trip.getId(), AuditAction.STATUS_CHANGE, "active", "true", "false");
            }
        }

        trips.save(trip);
        return toDetail(trip);
    }

    @Transactional
    public BatchResponse createBatch(UUID tripId, com.securetravels.crm.trip.dto.BatchCreateRequest request,
                                     UserPrincipal caller) {
        requireManager(caller);

        Trip trip = getTrip(tripId);
        requireFixedBatch(trip);
        if (batches.findByTripIdAndDepartureDate(tripId, request.departureDate()).isPresent()) {
            throw new ConflictException("Batch already exists for this trip on " + request.departureDate());
        }
        resolveGuide(request.guideId());

        Batch batch = new Batch(tripId, request.departureDate(), request.maxCapacity());
        batch.setGuideId(request.guideId());
        batch.setTransportPlan(XssSanitizer.text(request.transportPlan()));
        batch.setStatus(Batch.Status.OPEN);

        Batch saved = batches.save(batch);
        auditService.record("BATCH", saved.getId(), AuditAction.CREATE, "departure_date",
                null, saved.getDepartureDate().toString());
        return toBatchResponse(saved, trip);
    }

    /**
     * Module 3 — bulk-create a whole season of departures from a recurrence rule.
     * One transactional service method: the rule is expanded to concrete dates by
     * a pure date loop ({@link BatchRecurrence#dates()}) and each date reuses the
     * single-batch creation path above, so a generated batch is indistinguishable
     * from a hand-created one.
     *
     * <p>All-or-nothing: a failure part-way rolls the whole season back rather
     * than leaving a half-built schedule that nobody can tell is incomplete.
     * Dates that already have a batch are reported in {@code skippedDates}
     * instead of aborting the run, because extending an existing season is the
     * normal way this endpoint is reused.
     */
    @Transactional
    public BatchGenerateResponse generateSeason(UUID tripId, BatchGenerateRequest request,
                                                UserPrincipal caller) {
        requireManager(caller);

        Trip trip = getTrip(tripId);
        requireFixedBatch(trip);
        resolveGuide(request.guideId());

        List<LocalDate> dates;
        try {
            dates = request.recurrence().dates();
        } catch (IllegalArgumentException ex) {
            // Surface a malformed rule as a 400 rather than an opaque 500.
            throw new BadRequestException("Invalid recurrence rule: " + ex.getMessage());
        }
        if (dates.isEmpty()) {
            throw new BadRequestException("The recurrence rule produces no departure dates");
        }
        // Guide and transport plan are validated once above, not per date.
        String transportPlan = XssSanitizer.text(request.transportPlan());

        List<BatchResponse> created = new ArrayList<>();
        List<LocalDate> skipped = new ArrayList<>();
        for (LocalDate date : dates) {
            if (batches.findByTripIdAndDepartureDate(tripId, date).isPresent()) {
                skipped.add(date);
                continue;
            }
            Batch batch = new Batch(tripId, date, request.maxCapacity());
            batch.setGuideId(request.guideId());
            batch.setTransportPlan(transportPlan);
            batch.setStatus(Batch.Status.OPEN);
            Batch saved = batches.save(batch);
            auditService.record("BATCH", saved.getId(), AuditAction.CREATE, "departure_date",
                    null, saved.getDepartureDate().toString());
            created.add(toBatchResponse(saved, trip));
        }

        auditService.record("TRIP", tripId, AuditAction.UPDATE, "batches_generated",
                null, created.size() + " created, " + skipped.size() + " skipped");
        log.info("[batch-gen] trip={} created={} skipped={} window={}..{}",
                tripId, created.size(), skipped.size(), dates.get(0), dates.get(dates.size() - 1));

        return new BatchGenerateResponse(tripId, dates.size(), created.size(), skipped.size(),
                created, skipped);
    }

    @Transactional(readOnly = true)
    public List<BatchResponse> listBatches(UUID tripId) {
        Trip trip = getTrip(tripId);
        return batches.findByTripIdOrderByDepartureDateAsc(tripId).stream()
                .map(b -> toBatchResponse(b, trip))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<UpcomingBatchResponse> listUpcoming(LocalDate from, LocalDate to, int limit) {
        return listUpcoming(from, to, limit, false);
    }

    /**
     * Departures for calendar / home dashboard. Defaults: today → +90 days, max 100 rows.
     * {@code includeCancelled} is for the batch desk; other callers keep cancelled rows out.
     */
    @Transactional(readOnly = true)
    public List<UpcomingBatchResponse> listUpcoming(LocalDate from, LocalDate to, int limit, boolean includeCancelled) {
        LocalDate start = from != null ? from : LocalDate.now();
        LocalDate end = to != null ? to : start.plusDays(90);
        if (end.isBefore(start)) {
            throw new BadRequestException("to must be on or after from");
        }
        int cap = Math.max(1, Math.min(limit > 0 ? limit : 100, 200));
        List<Batch> rows = includeCancelled
                ? batches.findInWindow(start, end)
                : batches.findUpcomingBetween(start, end);
        Map<UUID, Trip> tripCache = new HashMap<>();
        Map<UUID, String> guideCache = new HashMap<>();
        int amber = props.getCapacity().getAlertFillPercent();

        List<Batch> capped = rows.size() > cap ? rows.subList(0, cap) : rows;
        List<UUID> batchIds = capped.stream().map(Batch::getId).toList();
        List<Lead> activeLeads = batchIds.isEmpty() ? List.of() : leads.findActivePipelineLeads(null);
        List<BatchWaitlist> waitingRows = batchIds.isEmpty()
                ? List.of()
                : waitlists.findByBatchIdInAndStatusIn(batchIds,
                        List.of(BatchWaitlist.Status.WAITING, BatchWaitlist.Status.OFFERED));

        Map<UUID, List<BatchWaitlist>> waitlistByBatch = new HashMap<>();
        for (BatchWaitlist w : waitingRows) {
            waitlistByBatch.computeIfAbsent(w.getBatchId(), k -> new ArrayList<>()).add(w);
        }

        List<UpcomingBatchResponse> out = new ArrayList<>();
        for (Batch b : capped) {
            Trip trip = tripCache.computeIfAbsent(b.getTripId(),
                    id -> trips.findById(id).orElse(null));
            if (trip == null) continue;
            String guideName = null;
            if (b.getGuideId() != null) {
                guideName = guideCache.computeIfAbsent(b.getGuideId(),
                        id -> vendors.findById(id).map(Vendor::getName).orElse(null));
            }
            long matchedLeadCount = 0;
            int matchedLeadSeats = 0;
            for (Lead l : activeLeads) {
                if (leadMatchesBatch(l, b, trip)) {
                    matchedLeadCount++;
                    matchedLeadSeats += Math.max(1, l.getNumPersons());
                }
            }
            List<BatchWaitlist> wl = waitlistByBatch.getOrDefault(b.getId(), List.of());
            int waitlistSeats = wl.stream().mapToInt(BatchWaitlist::getNumSeats).sum();

            int fill = b.fillPercent();
            out.add(new UpcomingBatchResponse(
                    b.getId(), trip.getId(), trip.getName(), trip.getCategory(),
                    b.getDepartureDate(), b.getMaxCapacity(), b.getSeatsBooked(),
                    b.seatsAvailable(), fill, CapacityColor.of(fill, amber),
                    guideName, b.getStatus(),
                    b.getTransportPlan(), b.getMinCapacity(), b.getBaseCamp(),
                    b.getPermitStatus(), b.getHotelStatus(), b.getTransportStatus(),
                    b.getBriefingStatus(),
                    matchedLeadCount, matchedLeadSeats, wl.size(), waitlistSeats));
        }
        return out;
    }

    static boolean leadMatchesBatch(Lead l, Batch b, Trip trip) {
        if (b.getId().equals(l.getPreferredBatchId())) {
            return true;
        }
        if (l.getPreferredBatchId() != null) {
            return false;
        }
        boolean tripMatches = trip.getId().equals(l.getTripId())
                || (l.getTripId() == null && destinationMatchesTrip(l.getDestination(), trip.getName()));
        if (!tripMatches) {
            return false;
        }
        if (l.getTravelDate() == null) {
            return false;
        }
        long delta = Math.abs(l.getTravelDate().toEpochDay() - b.getDepartureDate().toEpochDay());
        int flex = Math.max(0, l.getDateFlexibilityDays());
        return delta <= flex;
    }

    static boolean destinationMatchesTrip(String destination, String tripName) {
        if (destination == null || destination.isBlank() || tripName == null || tripName.isBlank()) {
            return false;
        }
        String d = destination.trim().toLowerCase(Locale.ROOT);
        String t = tripName.trim().toLowerCase(Locale.ROOT);
        return t.contains(d) || d.contains(t);
    }

    @Transactional
    public BatchResponse updateBatch(UUID batchId, com.securetravels.crm.trip.dto.BatchUpdateRequest request,
                                     UserPrincipal caller) {
        requireManager(caller);

        Batch batch = batches.findById(batchId)
                .orElseThrow(() -> new NotFoundException("Batch not found: " + batchId));
        Trip trip = getTrip(batch.getTripId());

        if (request.departureDate() != null && !request.departureDate().equals(batch.getDepartureDate())) {
            batches.findByTripIdAndDepartureDate(batch.getTripId(), request.departureDate())
                    .filter(other -> !other.getId().equals(batch.getId()))
                    .ifPresent(other -> {
                        throw new ConflictException("Batch already exists for this trip on " + request.departureDate());
                    });
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "departure_date",
                    batch.getDepartureDate().toString(), request.departureDate().toString());
            batch.setDepartureDate(request.departureDate());
        }
        if (request.maxCapacity() != null && request.maxCapacity() != batch.getMaxCapacity()) {
            if (request.maxCapacity() < batch.getSeatsBooked()) {
                throw new BadRequestException("maxCapacity cannot be below seatsBooked (" + batch.getSeatsBooked() + ")");
            }
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "max_capacity",
                    String.valueOf(batch.getMaxCapacity()), String.valueOf(request.maxCapacity()));
            batch.setMaxCapacity(request.maxCapacity());
        }
        if (request.transportPlan() != null) {
            String sanitized = XssSanitizer.text(request.transportPlan());
            if (!sanitized.equals(batch.getTransportPlan())) {
                auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "transport_plan",
                        batch.getTransportPlan(), sanitized);
                batch.setTransportPlan(sanitized);
            }
        }
        if (Boolean.TRUE.equals(request.unassignGuide())) {
            if (batch.getGuideId() != null) {
                auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "guide",
                        batch.getGuideId().toString(), null);
                batch.setGuideId(null);
            }
        } else if (request.guideId() != null && !request.guideId().equals(batch.getGuideId())) {
            resolveGuide(request.guideId());
            auditService.record("BATCH", batch.getId(), AuditAction.UPDATE, "guide",
                    batch.getGuideId() == null ? null : batch.getGuideId().toString(), request.guideId().toString());
            batch.setGuideId(request.guideId());
        }
        if (request.status() != null && request.status() != batch.getStatus()) {
            if (batch.getStatus() == Batch.Status.CANCELLED) {
                throw new BadRequestException("A cancelled batch cannot change status");
            }
            if (request.status() == Batch.Status.READY_FOR_DEPARTURE) {
                var summary = complianceService.batchSummary(batch.getId());
                if (!summary.readyForDeparture()) {
                    throw new BadRequestException("Batch cannot be marked READY_FOR_DEPARTURE: compliance is "
                            + summary.compliancePercent() + "% (required "
                            + complianceService.readyThresholdPercent() + "%). Pending: " + summary.remainingItems()
                            + " verified items short of the gate.");
                }
            }
            if (request.status() == Batch.Status.IN_PROGRESS && batch.getDepartedAt() == null) {
                batch.setDepartedAt(java.time.Instant.now());
            }
            if (request.status() == Batch.Status.COMPLETED && batch.getCompletedAt() == null) {
                batch.setCompletedAt(java.time.Instant.now());
            }
            auditService.record("BATCH", batch.getId(), AuditAction.STATUS_CHANGE, "status",
                    batch.getStatus().name(), request.status().name());
            batch.setStatus(request.status());
        }

        batches.save(batch);
        return toBatchResponse(batch, trip);
    }

    // ------------------------------------------------------------------ helpers

    private Trip getTrip(UUID id) {
        return trips.findById(id).orElseThrow(() -> new NotFoundException("Trip not found: " + id));
    }

    /** Only FIXED_BATCH trips are sold via departure batches (see Trip javadoc). */
    private void requireFixedBatch(Trip trip) {
        if (trip.getBookingType() != Trip.BookingType.FIXED_BATCH) {
            throw new BadRequestException("CUSTOM_FIT trips have no departure batches");
        }
    }

    private void resolveGuide(UUID vendorId) {
        if (vendorId != null && !vendors.existsByIdAndCategory(vendorId, Vendor.Category.GUIDE)) {
            throw new BadRequestException("Guide vendor not found: " + vendorId);
        }
    }

    private String resolveSlug(String name, String provided) {
        if (provided != null && !provided.isBlank()) {
            return provided.trim();
        }
        return slugify(name);
    }

    static String slugify(String raw) {
        String base = raw.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        return base.isBlank() ? "trip" : base;
    }

    private void applySlug(Trip trip, String raw) {
        String requested = slugify(raw);
        if (requested.length() > 100) {
            throw new BadRequestException("Keep the public address to 100 characters");
        }
        if (requested.equals(trip.getSlug())) {
            return;
        }
        trips.findBySlug(requested).ifPresent(owner -> {
            if (!owner.getId().equals(trip.getId())) {
                throw new ConflictException("That address is already used by another trek");
            }
        });
        auditChange(trip, "slug", trip.getSlug(), requested, trip::setSlug);
    }

    private void applyText(Trip trip, String field, String current, String next, Consumer<String> apply) {
        if (java.util.Objects.equals(current, next)) {
            return;
        }
        auditService.record("TRIP", trip.getId(), AuditAction.UPDATE, field, current, next);
        apply.accept(next);
    }

    private static String normalizeCopy(String raw, int max, String label) {
        String text = XssSanitizer.text(raw == null ? "" : raw.trim());
        if (text == null || text.isBlank()) {
            return null;
        }
        if (text.length() > max) {
            throw new BadRequestException(label + " must be at most " + max + " characters");
        }
        return text;
    }

    private String nextAvailableSlug(String base) {
        String candidate = base;
        int n = 2;
        while (trips.findBySlug(candidate).isPresent()) {
            candidate = base + "-" + n;
            n++;
        }
        return candidate;
    }

    private static String normalizeCover(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > 500 || !trimmed.startsWith("https://")) {
            throw new BadRequestException("Cover image must be an https URL, at most 500 characters");
        }
        return trimmed;
    }

    private static void requireManager(UserPrincipal caller) {
        if (caller.role() != Role.MANAGER && caller.role() != Role.ADMIN && caller.role() != Role.CEO) {
            throw new ForbiddenException("Only managers can manage the trip catalogue");
        }
    }

    private void auditChange(Trip trip, String field, String oldValue, String newValue, Consumer<String> apply) {
        if (newValue == null || newValue.equals(oldValue)) return;
        apply.accept(newValue);
        auditService.record("TRIP", trip.getId(), AuditAction.UPDATE, field, oldValue, newValue);
    }

    private TripDetailResponse toDetail(Trip trip) {
        List<BatchResponse> batchResponses = batches.findByTripIdOrderByDepartureDateAsc(trip.getId()).stream()
                .map(b -> toBatchResponse(b, trip))
                .toList();
        return new TripDetailResponse(
                trip.getId(), trip.getName(), trip.getSlug(), trip.getCategory(), trip.getBookingType(),
                trip.getDifficulty(), trip.getBaseCost(), trip.getDurationDays(), trip.getItinerary(),
                trip.getInclusions(), trip.getExclusions(), trip.isActive(), trip.getCoverImageUrl(),
                trip.getMetaTitle(), trip.getMetaDescription(), trip.getContentBrief(),
                trip.getCreatedAt(),
                trip.getUpdatedAt(), batchResponses);
    }

    private BatchResponse toBatchResponse(Batch batch, Trip trip) {
        String guideName = batch.getGuideId() == null ? null
                : vendors.findById(batch.getGuideId()).map(Vendor::getName).orElse(null);
        return BatchResponse.of(batch, trip.getId(), guideName,
                props.getCapacity().getAlertFillPercent());
    }
}