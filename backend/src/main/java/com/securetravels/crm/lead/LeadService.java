package com.securetravels.crm.lead;

import com.securetravels.crm.accounts.AccountService;
import com.securetravels.crm.accounts.Opportunity;
import com.securetravels.crm.accounts.OpportunityService;
import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditLog;
import com.securetravels.crm.common.audit.AuditLogRepository;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ConflictException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.util.OwnerScope;
import com.securetravels.crm.common.util.PhoneUtils;
import com.securetravels.crm.common.util.XssSanitizer;
import com.securetravels.crm.customer.Customer360;
import com.securetravels.crm.customer.Customer360Repository;
import com.securetravels.crm.lead.dto.LeadActivityResponse;
import com.securetravels.crm.lead.dto.LeadAttribution;
import com.securetravels.crm.lead.dto.LeadCallAttemptRequest;
import com.securetravels.crm.lead.dto.LeadCallAttemptResponse;
import com.securetravels.crm.lead.dto.LeadCreateRequest;
import com.securetravels.crm.lead.dto.LeadResponse;
import com.securetravels.crm.lead.dto.LeadSourceSummary;
import com.securetravels.crm.lead.dto.LeadStatusRequest;
import com.securetravels.crm.lead.dto.LeadUpdateRequest;
import com.securetravels.crm.lead.dto.LeadWorkQueueResponse;
import com.securetravels.crm.booking.Booking;
import com.securetravels.crm.booking.BookingRepository;
import com.securetravels.crm.lead.dto.FollowUpActionRequest;
import com.securetravels.crm.lead.dto.TodayFollowUpsResponse;
import com.securetravels.crm.task.FollowUpAutomation;
import com.securetravels.crm.task.Task;
import com.securetravels.crm.task.TaskRepository;
import com.securetravels.crm.trip.Batch;
import com.securetravels.crm.trip.BatchRepository;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.User;
import com.securetravels.crm.user.UserPrincipal;
import com.securetravels.crm.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
public class LeadService {

    private static final Set<Role> SEES_ALL = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private static final org.slf4j.Logger log =
            org.slf4j.LoggerFactory.getLogger(LeadService.class);

    /** Allowed status transitions (business rules). LOST is absorbing; a confirmed
     *  booking can only be reopened to QUOTATION_SENT by its cancellation. */
    private static final Map<Lead.Status, Set<Lead.Status>> TRANSITIONS = Map.of(
            Lead.Status.NEW, EnumSet.of(Lead.Status.INTERESTED, Lead.Status.QUOTATION_SENT, Lead.Status.LOST),
            Lead.Status.INTERESTED, EnumSet.of(Lead.Status.QUOTATION_SENT, Lead.Status.LOST),
            Lead.Status.QUOTATION_SENT, EnumSet.of(Lead.Status.INTERESTED, Lead.Status.BOOKING_CONFIRMED, Lead.Status.LOST),
            Lead.Status.BOOKING_CONFIRMED, EnumSet.of(Lead.Status.QUOTATION_SENT),
            Lead.Status.LOST, EnumSet.noneOf(Lead.Status.class));

    private final LeadRepository leads;
    private final UserRepository users;
    private final Customer360Repository customers;
    private final AuditLogRepository auditLogRepository;
    private final AuditService auditService;
    private final LeadScoringService scoringService;
    private final FollowUpAutomation automation;
    private final com.securetravels.crm.webhook.RoundRobinService roundRobin;
    private final AccountService accounts;
    private final OpportunityService opportunities;
    private final LeadCallAttemptRepository callAttempts;
    private final BookingRepository bookings;
    private final TaskRepository tasks;
    private final JdbcTemplate jdbc;
    private final BatchRepository batches;

    public LeadService(LeadRepository leads, UserRepository users, Customer360Repository customers,
                       AuditLogRepository auditLogRepository, AuditService auditService,
                       LeadScoringService scoringService, FollowUpAutomation automation,
                       com.securetravels.crm.webhook.RoundRobinService roundRobin,
                       AccountService accounts, OpportunityService opportunities,
                       LeadCallAttemptRepository callAttempts,
                       BookingRepository bookings, TaskRepository tasks, JdbcTemplate jdbc) {
        this(leads, users, customers, auditLogRepository, auditService, scoringService,
                automation, roundRobin, accounts, opportunities, callAttempts, bookings, tasks, jdbc, null);
    }

    @Autowired
    public LeadService(LeadRepository leads, UserRepository users, Customer360Repository customers,
                       AuditLogRepository auditLogRepository, AuditService auditService,
                       LeadScoringService scoringService, FollowUpAutomation automation,
                       com.securetravels.crm.webhook.RoundRobinService roundRobin,
                       AccountService accounts, OpportunityService opportunities,
                       LeadCallAttemptRepository callAttempts,
                       BookingRepository bookings, TaskRepository tasks, JdbcTemplate jdbc,
                       BatchRepository batches) {
        this.leads = leads;
        this.users = users;
        this.customers = customers;
        this.auditLogRepository = auditLogRepository;
        this.auditService = auditService;
        this.scoringService = scoringService;
        this.automation = automation;
        this.roundRobin = roundRobin;
        this.accounts = accounts;
        this.opportunities = opportunities;
        this.callAttempts = callAttempts;
        this.bookings = bookings;
        this.tasks = tasks;
        this.jdbc = jdbc;
        this.batches = batches;
    }

    @Transactional
    public LeadResponse create(LeadCreateRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);
        UUID ownerId = request.ownerId() != null ? request.ownerId() : caller.id();
        return createInternal(request, ownerId, caller.id());
    }

    /**
     * Webhook path (Module 9): same create pipeline, but the owner is chosen by
     * the round-robin service and the actor is the system (no SecurityContext).
     */
    @Transactional
    public LeadResponse createAutomated(LeadCreateRequest request, UUID ownerId) {
        return createInternal(request, ownerId, null, null);
    }

    @Transactional
    public LeadResponse createAutomated(LeadCreateRequest request, UUID ownerId, LeadAttribution attribution) {
        return createInternal(request, ownerId, null, attribution);
    }

    @Transactional
    public void attachAttribution(UUID leadId, LeadAttribution attribution) {
        if (leadId == null || attribution == null || attribution.isEmpty()) {
            return;
        }
        leads.findById(leadId).ifPresent(lead -> {
            lead.applyAttribution(
                    attribution.utmSource(), attribution.utmMedium(), attribution.utmCampaign(),
                    attribution.utmContent(), attribution.utmTerm(),
                    attribution.landingPage(), attribution.referrer(),
                    attribution.metaCampaignId(), attribution.metaAdId(), attribution.metaFormId());
            leads.save(lead);
        });
    }

    /**
     * Meta Lead Ads path (ADR 0008). Idempotent on {@code metaLeadId}; phone
     * collisions return the existing active lead (soft duplicate) rather than
     * 409, matching website webhook behaviour.
     */
    @Transactional
    public LeadIngestResult createFromMeta(LeadCreateRequest request, UUID ownerId, String metaLeadId) {
        if (metaLeadId == null || metaLeadId.isBlank()) {
            throw new BadRequestException("metaLeadId is required");
        }
        Optional<Lead> byMeta = leads.findByMetaLeadId(metaLeadId);
        if (byMeta.isPresent()) {
            return new LeadIngestResult(toResponse(byMeta.get()), true);
        }

        String digits = normalizedDigits(request.mobileNumber());
        Lead phoneDup = leads.findFirstActiveDuplicate(digits).orElse(null);
        if (phoneDup != null) {
            if (phoneDup.getMetaLeadId() == null || phoneDup.getMetaLeadId().isBlank()) {
                phoneDup.setMetaLeadId(metaLeadId);
            }
            automation.onSoftDuplicate(phoneDup);
            leads.save(phoneDup);
            return new LeadIngestResult(toResponse(phoneDup), true);
        }

        LeadResponse created = createInternal(request, ownerId, null, null);
        Lead saved = leads.findById(created.id()).orElseThrow();
        saved.setMetaLeadId(metaLeadId);
        leads.save(saved);
        return new LeadIngestResult(toResponse(saved), false);
    }

    public record LeadIngestResult(LeadResponse lead, boolean duplicate) {}

    private LeadResponse createInternal(LeadCreateRequest request, UUID ownerId, UUID createdBy) {
        return createInternal(request, ownerId, createdBy, null);
    }

    private LeadResponse createInternal(LeadCreateRequest request, UUID ownerId, UUID createdBy,
                                        LeadAttribution attribution) {
        // DPDPA: explicit consent is mandatory to hold a prospect's PII.
        if (request.consentGiven() == null || !request.consentGiven()) {
            throw new BadRequestException("Explicit consent (consentGiven=true) is required to create a lead");
        }
        String digits = normalizedDigits(request.mobileNumber());

        // Duplicate detection by normalized phone (non-LOST leads only).
        Lead duplicate = leads.findFirstActiveDuplicate(digits).orElse(null);
        if (duplicate != null) {
            throw new ConflictException("A lead with this mobile number already exists (id=" + duplicate.getId()
                    + ", status=" + duplicate.getStatus() + ")");
        }

        // Returning customer? Link to the canonical record instead of leaving a
        // disconnected lead, and log a "New Trip Interest" on their timeline.
        Customer360 customer = customers.findByMobileDigits(digits).orElse(null);

        Lead lead = new Lead();
        lead.setCustomerName(request.customerName());
        lead.setMobileNumber(request.mobileNumber());
        lead.setMobileDigits(digits);
        lead.setWhatsappNumber(request.whatsappNumber());
        lead.setEmail(request.email());
        lead.setSource(request.source());
        lead.setDestination(request.destination());
        lead.setTripId(request.tripId());
        lead.setTravelDate(request.travelDate());
        lead.setNumPersons(request.numPersons() == null ? 1 : request.numPersons());
        lead.setBudget(request.budget());
        if (request.followUpDate() != null) {
            lead.scheduleFollowUp(request.followUpDate());
        }
        lead.setRemarks(request.remarks());          // OWASP-sanitized inside the setter
        lead.setOwnerId(ownerId);
        lead.setCreatedBy(createdBy);
        lead.setStatus(Lead.Status.NEW);
        lead.setConsentGiven(true);
        lead.setConsentCapturedAt(Instant.now());
        lead.setConsentScope(request.consentScope() == null
                ? "contact for travel enquiry and follow-up" : request.consentScope());
        if (customer != null) {
            lead.setCustomer360Id(customer.getId());
        }
        lead.setAccountId(requireActiveAccount(request.accountId()));
        if (attribution != null && !attribution.isEmpty()) {
            lead.applyAttribution(
                    attribution.utmSource(), attribution.utmMedium(), attribution.utmCampaign(),
                    attribution.utmContent(), attribution.utmTerm(),
                    attribution.landingPage(), attribution.referrer(),
                    attribution.metaCampaignId(), attribution.metaAdId(), attribution.metaFormId());
        }
        lead.setHeat(scoringService.score(lead));

        Lead saved = leads.save(lead);
        auditService.record("LEAD", saved.getId(),
                com.securetravels.crm.common.audit.AuditAction.CREATE, "lead", null, saved.getId().toString());
        if (customer != null) {
            auditService.record("CUSTOMER360", customer.getId(),
                    com.securetravels.crm.common.audit.AuditAction.UPDATE, "new_trip_interest", null,
                    saved.getId().toString());
        }
        automation.onLeadCreated(saved.getId(), saved.getOwnerId(), saved.getSource());
        return toResponse(saved);
    }

    /**
     * A lead created because the person contacted <em>us</em> first — an inbound
     * WhatsApp or SMS message from a number we have no record of.
     *
     * <p>This exists instead of the communications layer constructing a
     * {@link Lead} directly, for two reasons:
     *
     * <ol>
     *   <li><b>It is not a DPDPA bypass.</b> {@link #createInternal} refuses any
     *       lead without an explicit consent flag, and that guard must not be
     *       circumvented by a caller that "knows better". Here the basis is
     *       recorded honestly: the person initiated contact, which is the
     *       consent needed to hold their number in order to answer them. The
     *       recorded scope is deliberately narrow — replying to this enquiry —
     *       and <strong>grants no marketing consent whatsoever</strong>.
     *       Marketing stays UNKNOWN until they opt in, so an inbound "hi" can
     *       never become a promotional send.</li>
     *   <li><b>Duplicate detection still applies.</b> The same
     *       {@code findFirstActiveDuplicate} check runs, and an existing active
     *       lead is returned rather than duplicated, so three gateway retries
     *       cannot produce three leads.</li>
     * </ol>
     *
     * @return the lead to attach the inbound message to, existing or new.
     */
    @Transactional
    public Lead findOrCreateFromInbound(String mobile, Lead.Source source, String inboundSummary) {
        String digits = normalizedDigits(mobile);
        Lead existing = leads.findFirstActiveDuplicate(digits).orElse(null);
        if (existing != null) {
            existing.setLastContactedAt(Instant.now());
            automation.onSoftDuplicate(existing);
            log.info("[lead] inbound message matched existing lead {} for {}", existing.getId(), digits);
            return leads.save(existing);
        }

        Customer360 customer = customers.findByMobileDigits(digits).orElse(null);
        Lead lead = new Lead();
        // No name is known from a phone number; the "Unknown" placeholder is
        // replaced the moment a human or the customer supplies a real one.
        lead.setCustomerName("Unknown");
        lead.setMobileNumber(mobile);
        lead.setMobileDigits(digits);
        lead.setWhatsappNumber(digits);
        lead.setSource(source);
        lead.setOwnerId(pickInboundOwner());
        lead.setStatus(Lead.Status.NEW);
        lead.setConsentGiven(true);
        lead.setConsentCapturedAt(Instant.now());
        lead.setConsentScope("reply to inbound enquiry only; NOT marketing");
        lead.setRemarks(inboundSummary);
        lead.setLastContactedAt(Instant.now());
        if (customer != null) {
            lead.setCustomer360Id(customer.getId());
        }
        lead.setHeat(scoringService.score(lead));

        Lead saved = leads.save(lead);
        auditService.record("LEAD", saved.getId(), AuditAction.CREATE,
                "lead_from_inbound", source.name(), saved.getId().toString());
        if (saved.getOwnerId() != null) {
            automation.onLeadCreated(saved.getId(), saved.getOwnerId(), saved.getSource());
        }
        log.info("[lead] created lead {} from inbound {} message for {} (owner={})",
                saved.getId(), source, digits, saved.getOwnerId());
        return saved;
    }

    /**
     * The id of the active (non-LOST) lead for a mobile number, if there is one.
     *
     * <p>Exists so other features can resolve "who does this number belong to"
     * without autowiring {@link LeadRepository}. Returns only the identifier:
     * a caller that needs lead state should go through {@link LeadService},
     * which is where the rules about it live.
     */
    @Transactional(readOnly = true)
    public Optional<UUID> findActiveLeadIdByMobile(String mobile) {
        String digits = normalizedDigits(mobile);
        if (digits == null) {
            return Optional.empty();
        }
        return leads.findFirstActiveDuplicate(digits).map(Lead::getId);
    }

    /**
     * Who should own a lead that arrived by itself.
     *
     * <p>Round-robin, the same rule the website webhook already uses — an
     * inbound enquiry is a lead like any other and must not sit unowned in a
     * queue nobody watches.
     *
     * <p>Returns null when there is nobody available. That is deliberate and the
     * reason {@code automation} is only invoked for an owned lead: a customer
     * who messaged us at 2am must not have their enquiry discarded because the
     * office is unstaffed. An unowned lead sits in the list until a manager
     * assigns it, which is visible and recoverable; losing the enquiry is not.
     */
    private UUID pickInboundOwner() {
        try {
            User owner = roundRobin.pickNextSalesUser();
            return owner == null ? null : owner.getId();
        } catch (RuntimeException e) {
            log.warn("[lead] no owner available for an inbound lead; leaving it unassigned: {}", e.getMessage());
            return null;
        }
    }

    @Transactional(readOnly = true)
    public Page<LeadResponse> list(UUID ownerId, Lead.Status status, Lead.Source source, Lead.Heat heat,
                                   UUID tripId, Instant from, Instant to, LocalDate travelFrom,
                                   LocalDate travelTo, String search, int page, int size, UserPrincipal caller) {
        UUID effectiveOwner = SEES_ALL.contains(caller.role()) ? ownerId : caller.id();
        PageRequest pageable = PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size)));
        Page<Lead> result = leads.search(effectiveOwner,
                status == null ? null : status.name(),
                source == null ? null : source.name(),
                heat == null ? null : heat.name(),
                tripId,
                from, to, travelFrom, travelTo,
                emptyToNull(search), pageable);
        return new PageImpl<>(result.getContent().stream().map(this::toResponse).toList(),
                pageable, result.getTotalElements());
    }

    /** Must match FollowUpAutomation: 15 min SLA for paid/web/storefront, 5 min due + 1 h otherwise. */
    private static final String HOT_SOURCES_SQL =
            "'FACEBOOK_ADS','INSTAGRAM','GOOGLE_ADS','WEBSITE','STOREFRONT'";

    private static final List<String> QUEUE_BUCKETS =
            List.of("FIRST_CALL_LATE", "FIRST_CALL", "OVERDUE", "DUE_TODAY", "NO_NEXT_STEP");

    /**
     * Prioritised work queue for the caller's book (managers: team or one owner).
     * Reads only {@code leads}; the buckets mirror the first-call SLA and the
     * follow-up desk so the queue and the dashboard agree on what is late.
     */
    @Transactional(readOnly = true)
    public LeadWorkQueueResponse workQueue(OwnerScope requested, String bucket, int limit, UserPrincipal caller) {
        boolean seesAll = SEES_ALL.contains(caller.role());
        OwnerScope filter = seesAll ? (requested == null ? OwnerScope.all() : requested) : OwnerScope.owner(caller.id());
        String scopeLabel = seesAll
                ? (filter.isAll() ? "TEAM" : filter.isUnassigned() ? "UNASSIGNED" : "OWNER")
                : "SELF";
        String onlyBucket = bucket == null || bucket.isBlank() ? null : bucket.trim().toUpperCase();
        if (onlyBucket != null && !QUEUE_BUCKETS.contains(onlyBucket)) {
            throw new BadRequestException("bucket must be one of " + QUEUE_BUCKETS);
        }
        int cap = Math.min(300, Math.max(1, limit));
        java.sql.Timestamp endOfDay = java.sql.Timestamp.from(
                LocalDate.now(IST).plusDays(1).atStartOfDay(IST).toInstant());

        // HubSpot-style assignee scope: whole team, one rep, or unassigned pool.
        String ownerPred = switch (filter.mode()) {
            case ALL -> "TRUE";
            case UNASSIGNED -> "l.owner_id IS NULL";
            case OWNER -> "l.owner_id = CAST(? AS uuid)";
        };

        String base = """
                WITH q AS (
                  SELECT l.id, l.customer_name, l.mobile_number, l.status, l.heat, l.source, l.destination,
                         l.owner_id, u.full_name AS owner_name, l.created_at, l.last_contacted_at,
                         COALESCE(l.call_count, 0) AS call_count, l.follow_up_notes, l.travel_date, l.num_persons,
                         COALESCE(l.follow_up_at,
                                  CASE WHEN l.follow_up_date IS NOT NULL
                                       THEN (l.follow_up_date + time '10:00') AT TIME ZONE 'Asia/Kolkata' END) AS fu_at,
                         l.created_at + CASE WHEN l.source IN (%s) THEN interval '15 minutes'
                                             ELSE interval '65 minutes' END AS first_call_due
                    FROM leads l
                    LEFT JOIN users u ON u.id = l.owner_id
                   WHERE l.deleted_at IS NULL
                     AND l.status IN ('NEW','INTERESTED','QUOTATION_SENT')
                     AND (%s)
                ), b AS (
                  SELECT q.*,
                         CASE
                           WHEN q.status = 'NEW' AND q.last_contacted_at IS NULL AND q.call_count = 0
                                AND q.first_call_due < now() THEN 'FIRST_CALL_LATE'
                           WHEN q.status = 'NEW' AND q.last_contacted_at IS NULL AND q.call_count = 0 THEN 'FIRST_CALL'
                           WHEN q.fu_at IS NOT NULL AND q.fu_at < now() THEN 'OVERDUE'
                           WHEN q.fu_at IS NOT NULL AND q.fu_at < CAST(? AS timestamptz) THEN 'DUE_TODAY'
                           WHEN q.fu_at IS NULL THEN 'NO_NEXT_STEP'
                         END AS bucket
                    FROM q
                )
                """.formatted(HOT_SOURCES_SQL, ownerPred);

        java.util.ArrayList<Object> countArgs = new java.util.ArrayList<>();
        if (filter.mode() == OwnerScope.Mode.OWNER) {
            countArgs.add(filter.ownerId());
        }
        countArgs.add(endOfDay);

        Map<String, Long> counts = new java.util.HashMap<>();
        jdbc.query(base + " SELECT bucket, count(*) AS n FROM b WHERE bucket IS NOT NULL GROUP BY bucket",
                rs -> { counts.put(rs.getString("bucket"), rs.getLong("n")); },
                countArgs.toArray());

        String itemsSql = base + """
                SELECT b.*,
                       CASE b.bucket
                         WHEN 'FIRST_CALL_LATE' THEN 0 WHEN 'FIRST_CALL' THEN 1 WHEN 'OVERDUE' THEN 2
                         WHEN 'DUE_TODAY' THEN 3 ELSE 4 END AS bucket_rank,
                       CASE b.status WHEN 'QUOTATION_SENT' THEN 0 WHEN 'INTERESTED' THEN 1 ELSE 2 END AS stage_rank
                  FROM b
                 WHERE b.bucket IS NOT NULL
                   AND (CAST(? AS text) IS NULL OR b.bucket = CAST(? AS text))
                 ORDER BY bucket_rank,
                          CASE WHEN b.bucket = 'FIRST_CALL_LATE' THEN b.created_at END DESC NULLS LAST,
                          CASE WHEN b.bucket = 'FIRST_CALL' THEN b.first_call_due END ASC NULLS LAST,
                          stage_rank,
                          CASE WHEN b.bucket IN ('OVERDUE','DUE_TODAY') THEN b.fu_at END ASC NULLS LAST,
                          b.created_at DESC
                 LIMIT ?
                """;
        java.util.ArrayList<Object> itemArgs = new java.util.ArrayList<>();
        if (filter.mode() == OwnerScope.Mode.OWNER) {
            itemArgs.add(filter.ownerId());
        }
        itemArgs.add(endOfDay);
        itemArgs.add(onlyBucket);
        itemArgs.add(onlyBucket);
        itemArgs.add(cap);

        List<LeadWorkQueueResponse.Item> items = jdbc.query(itemsSql,
                (rs, i) -> {
                    String bkt = rs.getString("bucket");
                    java.sql.Timestamp due = bkt.startsWith("FIRST_CALL")
                            ? rs.getTimestamp("first_call_due")
                            : rs.getTimestamp("fu_at");
                    java.sql.Timestamp last = rs.getTimestamp("last_contacted_at");
                    java.sql.Date travel = rs.getDate("travel_date");
                    Object persons = rs.getObject("num_persons");
                    return new LeadWorkQueueResponse.Item(
                            rs.getObject("id", UUID.class),
                            rs.getString("customer_name"),
                            rs.getString("mobile_number"),
                            rs.getString("status"),
                            rs.getString("heat"),
                            rs.getString("source"),
                            rs.getString("destination"),
                            rs.getObject("owner_id", UUID.class),
                            rs.getString("owner_name"),
                            rs.getTimestamp("created_at").toInstant(),
                            last == null ? null : last.toInstant(),
                            rs.getInt("call_count"),
                            due == null ? null : due.toInstant(),
                            rs.getString("follow_up_notes"),
                            travel == null ? null : travel.toLocalDate(),
                            persons == null ? null : ((Number) persons).intValue(),
                            bkt);
                },
                itemArgs.toArray());

        long late = counts.getOrDefault("FIRST_CALL_LATE", 0L);
        long first = counts.getOrDefault("FIRST_CALL", 0L);
        long overdue = counts.getOrDefault("OVERDUE", 0L);
        long today = counts.getOrDefault("DUE_TODAY", 0L);
        long none = counts.getOrDefault("NO_NEXT_STEP", 0L);
        return new LeadWorkQueueResponse(
                scopeLabel,
                Instant.now(),
                new LeadWorkQueueResponse.Counts(
                        late, first, overdue, today, none, late + first + overdue + today + none),
                items);
    }

    @Transactional(readOnly = true)
    public List<LeadSourceSummary> sources(UserPrincipal caller) {
        UUID owner = SEES_ALL.contains(caller.role()) ? null : caller.id();
        return leads.countBySource(owner).stream()
                .map(row -> {
                    Lead.Source source;
                    try {
                        source = Lead.Source.valueOf(row.getSource());
                    } catch (IllegalArgumentException | NullPointerException ex) {
                        source = Lead.Source.OTHER;
                    }
                    return new LeadSourceSummary(
                            source,
                            row.getTotal(),
                            row.getOpen(),
                            row.getQuoted(),
                            row.getBooked(),
                            row.getLost());
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public LeadResponse get(UUID id, UserPrincipal caller) {
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        if (lead.isDeleted() && !SEES_ALL.contains(caller.role())) {
            throw new NotFoundException("Lead not found: " + id);
        }
        assertCanAccess(lead, caller);
        return toResponse(lead);
    }

    @Transactional
    public LeadResponse update(UUID id, LeadUpdateRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);

        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);

        auditChanged(lead, "customerName", lead.getCustomerName(), request.customerName(), v -> lead.setCustomerName(v));
        auditChanged(lead, "email", lead.getEmail(), request.email(), v -> lead.setEmail(v));
        auditChanged(lead, "whatsappNumber", lead.getWhatsappNumber(), request.whatsappNumber(), v -> lead.setWhatsappNumber(v));
        auditChanged(lead, "destination", lead.getDestination(), request.destination(), v -> lead.setDestination(v));
        auditChanged(lead, "tripId", toStr(lead.getTripId()), toStr(request.tripId()), v -> lead.setTripId(v == null ? null : UUID.fromString(v)));
        auditChanged(lead, "travelDate", toStr(lead.getTravelDate()), toStr(request.travelDate()), v -> lead.setTravelDate(v == null ? null : LocalDate.parse(v)));
        auditChanged(lead, "numPersons", String.valueOf(lead.getNumPersons()), toStr(request.numPersons()), v -> lead.setNumPersons(Integer.parseInt(v)));
        auditChanged(lead, "budget", toStr(lead.getBudget()), toStr(request.budget()), v -> lead.setBudget(v == null ? null : new BigDecimal(v)));
        if (request.followUpAt() != null || request.followUpDate() != null) {
            Instant next = request.followUpAt() != null
                    ? request.followUpAt()
                    : request.followUpDate().atTime(10, 0).atZone(IST).toInstant();
            Instant previous = lead.getFollowUpAt();
            if (previous == null || !previous.equals(next)) {
                lead.scheduleFollowUp(next);
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "followUpAt", toStr(previous), next.toString());
            }
        }
        auditChanged(lead, "remarks", lead.getRemarks(), request.remarks(), v -> lead.setRemarks(v));
        if (Boolean.TRUE.equals(request.clearPreferredBatch())) {
            if (lead.getPreferredBatchId() != null) {
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "preferredBatchId", lead.getPreferredBatchId().toString(), null);
                lead.setPreferredBatchId(null);
            }
        } else if (request.preferredBatchId() != null && !request.preferredBatchId().equals(lead.getPreferredBatchId())) {
            if (batches != null) {
                Batch batch = batches.findById(request.preferredBatchId())
                        .orElseThrow(() -> new BadRequestException("preferredBatchId not found: " + request.preferredBatchId()));
                auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                        "preferredBatchId", toStr(lead.getPreferredBatchId()), batch.getId().toString());
                lead.setPreferredBatchId(batch.getId());
            } else {
                lead.setPreferredBatchId(request.preferredBatchId());
            }
        }
        if (request.dateFlexibilityDays() != null && request.dateFlexibilityDays() != lead.getDateFlexibilityDays()) {
            auditService.record("LEAD", lead.getId(), AuditAction.UPDATE,
                    "dateFlexibilityDays", String.valueOf(lead.getDateFlexibilityDays()),
                    String.valueOf(request.dateFlexibilityDays()));
            lead.setDateFlexibilityDays(request.dateFlexibilityDays());
        }

        // Rule-based scoring recomputes whenever enquiry fields change.
        if (request.accountId() != null) {
            lead.setAccountId(requireActiveAccount(request.accountId()));
        }
        if (request.ownerId() != null && !request.ownerId().equals(lead.getOwnerId())) {
            if (!SEES_ALL.contains(caller.role())) {
                throw new ForbiddenException("Only managers can reassign lead ownership");
            }
            User nextOwner = users.findById(request.ownerId())
                    .orElseThrow(() -> new BadRequestException("ownerId not found"));
            if (!nextOwner.isActive() || (nextOwner.getRole() != Role.SALES
                    && nextOwner.getRole() != Role.MANAGER
                    && nextOwner.getRole() != Role.ADMIN
                    && nextOwner.getRole() != Role.CEO)) {
                throw new BadRequestException("Leads can only be assigned to an active sales or manager login");
            }
            UUID previous = lead.getOwnerId();
            lead.setOwnerId(nextOwner.getId());
            auditService.record("LEAD", lead.getId(), com.securetravels.crm.common.audit.AuditAction.UPDATE,
                    "ownerId", toStr(previous), nextOwner.getId().toString());
            automation.reassignOpenTasks(lead.getId(), nextOwner.getId());
        }
        lead.setHeat(scoringService.score(lead));
        leads.save(lead);
        return toResponse(lead);
    }

    @Transactional(readOnly = true)
    public List<LeadActivityResponse> activity(UUID id, UserPrincipal caller) {
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);
        return auditLogRepository.findAllByEntityAndEntityIdOrderBySeqDesc("LEAD", id).stream()
                .map(entry -> new LeadActivityResponse(
                        entry.getSeq(), entry.getAction(), entry.getField(), entry.getOldValue(),
                        entry.getNewValue(), actorName(entry.getActorId()), entry.getCreatedAt()))
                .toList();
    }

    /**
     * Sales logs every dial attempt. Managers see the count and trail on the lead.
     * Sets last_contacted_at and recomputes heat.
     */
    @Transactional
    public LeadCallAttemptResponse logCall(UUID id, LeadCallAttemptRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);

        LeadCallAttempt attempt = callAttempts.save(
                new LeadCallAttempt(lead.getId(), caller.id(), request.outcome(), request.notes()));
        Instant now = Instant.now();
        lead.incrementCallCount();
        lead.setLastContactedAt(now);
        automation.onCallOutcome(lead, request.outcome());
        lead.setHeat(scoringService.score(lead));
        leads.save(lead);

        auditService.record("LEAD", lead.getId(), AuditAction.UPDATE, "call_attempt",
                null, request.outcome().name() + (request.notes() == null || request.notes().isBlank()
                        ? "" : ": " + request.notes().trim()));

        return new LeadCallAttemptResponse(
                attempt.getId(), attempt.getLeadId(), attempt.getActorId(),
                caller.fullName(), attempt.getOutcome(), attempt.getNotes(), attempt.getCreatedAt());
    }

    @Transactional(readOnly = true)
    public List<LeadCallAttemptResponse> listCalls(UUID id, UserPrincipal caller) {
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);
        return callAttempts.findTop50ByLeadIdOrderByCreatedAtDesc(id).stream()
                .map(a -> new LeadCallAttemptResponse(
                        a.getId(), a.getLeadId(), a.getActorId(), actorName(a.getActorId()),
                        a.getOutcome(), a.getNotes(), a.getCreatedAt()))
                .toList();
    }

    private void auditChanged(Lead lead, String field, String oldValue, String newValue,
                              java.util.function.Consumer<String> apply) {
        if (newValue == null || newValue.equals(oldValue)) return;
        apply.accept(newValue);
        auditService.record("LEAD", lead.getId(), com.securetravels.crm.common.audit.AuditAction.UPDATE,
                field, oldValue, newValue);
    }

    private String actorName(UUID actorId) {
        if (actorId == null) return null;
        return users.findById(actorId).map(User::getFullName).orElse(null);
    }

    private static String toStr(Object value) { return value == null ? null : value.toString(); }

    @Transactional
    public LeadResponse updateStatus(UUID id, LeadStatusRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);

        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);

        Lead.Status current = lead.getStatus();
        Set<Lead.Status> allowed = TRANSITIONS.getOrDefault(current, Set.of());
        if (!allowed.contains(request.status())) {
            throw new BadRequestException("Invalid status transition: " + current + " -> " + request.status());
        }
        if (request.status() == Lead.Status.LOST && request.lostReason() == null) {
            throw new BadRequestException("lostReason is required when marking a lead as LOST");
        }

        String oldStatus = current.name();
        String oldReason = lead.getLostReason() == null ? null : lead.getLostReason().name();
        if (request.status() == Lead.Status.LOST) {
            lead.markLost(request.lostReason());
        } else {
            lead.setStatus(request.status());
        }

        leads.save(lead);

        if (request.status() == Lead.Status.LOST) {
            if (request.lostReason() != null && !request.lostReason().name().equals(oldReason)) {
                auditService.statusChange("LEAD", lead.getId(), "lost_reason", oldReason, request.lostReason().name());
            }
        } else {
            auditService.statusChange("LEAD", lead.getId(), "status", oldStatus, request.status().name());
        }
        if (request.note() != null && !request.note().isBlank()) {
            auditService.record("LEAD", lead.getId(), com.securetravels.crm.common.audit.AuditAction.UPDATE,
                    "note", null, request.note().trim());
        }
        if (request.status() == Lead.Status.INTERESTED) {
            automation.onInterested(lead);
            opportunities.ensureOpenForLead(lead, "QUALIFIED");
            leads.save(lead); // followUpDate set by cadence
        } else if (request.status() == Lead.Status.QUOTATION_SENT) {
            automation.onQuotationSent(lead);
            opportunities.ensureOpenForLead(lead, "QUOTATION_SENT");
            leads.save(lead);
        } else if (request.status() == Lead.Status.BOOKING_CONFIRMED) {
            automation.onBooked(lead);
            opportunities.closeOpenForLead(lead.getId(), Opportunity.Status.WON,
                    "Lead booking confirmed", caller.id());
            leads.save(lead);
        } else if (request.status() == Lead.Status.LOST) {
            automation.onLost(lead);
            opportunities.closeOpenForLead(lead.getId(), Opportunity.Status.LOST,
                    request.note() != null ? request.note() : "Lead marked lost", caller.id());
            leads.save(lead);
        }
        return toResponse(lead);
    }

    // ------------------------------------------------------------------ helpers

    private void assertCanAccess(Lead lead, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role()) && !caller.id().equals(lead.getOwnerId())) {
            throw new ForbiddenException("You can only manage leads assigned to you");
        }
    }

    private static void requireRole(Role actual, Role... allowed) {
        for (Role r : allowed) {
            if (r == actual) return;
        }
        throw new ForbiddenException("This role (" + actual + ") cannot perform this action");
    }

    private String normalizedDigits(String mobile) {
        String digits = PhoneUtils.normalize(mobile);
        if (digits == null) {
            throw new BadRequestException("mobileNumber is not a valid Indian mobile number");
        }
        return digits;
    }

    private UUID requireActiveAccount(UUID accountId) {
        if (accountId == null) return null;
        com.securetravels.crm.accounts.Account account = accounts.findActiveAccount(accountId);
        if (account == null) {
            throw new BadRequestException("Account not found or inactive: " + accountId);
        }
        return account.getId();
    }

    @Transactional(readOnly = true)
    public TodayFollowUpsResponse todayFollowUps(UUID ownerId, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO, Role.OPS);
        UUID ownerScope = resolveFollowUpOwnerScope(ownerId, caller);
        LocalDate today = LocalDate.now(IST);
        Instant dayStart = today.atStartOfDay(IST).toInstant();
        Instant dayEnd = today.plusDays(1).atStartOfDay(IST).toInstant();
        Instant upcomingEnd = today.plusDays(7).atStartOfDay(IST).toInstant();
        Instant completedFrom = today.minusDays(14).atStartOfDay(IST).toInstant();
        List<LeadResponse> overdue = leads.findFollowUpsOverdue(dayStart, ownerScope).stream()
                .map(this::toResponse).toList();
        List<LeadResponse> dueToday = leads.findFollowUpsBetween(dayStart, dayEnd, ownerScope).stream()
                .map(this::toResponse).toList();
        List<LeadResponse> upcoming = leads.findFollowUpsBetween(dayEnd, upcomingEnd, ownerScope).stream()
                .map(this::toResponse).toList();
        List<LeadResponse> completed = leads.findFollowUpsCompleted(completedFrom, dayEnd, ownerScope).stream()
                .map(this::toResponse).toList();
        return new TodayFollowUpsResponse(
                overdue.size(), dueToday.size(), upcoming.size(), completed.size(),
                overdue, dueToday, upcoming, completed);
    }

    @Transactional
    public LeadResponse completeFollowUp(UUID id, FollowUpActionRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);
        if (lead.getFollowUpAt() == null && lead.getFollowUpDate() == null) {
            throw new BadRequestException("No pending follow-up to complete on this lead");
        }
        Instant previous = lead.getFollowUpAt();
        if (request != null && request.notes() != null && !request.notes().isBlank()) {
            lead.setFollowUpNotes(request.notes());
        }
        lead.completeFollowUp(Instant.now());
        leads.save(lead);
        auditService.record("LEAD", lead.getId(), AuditAction.UPDATE, "followUpCompleted",
                toStr(previous), Instant.now().toString());
        recordFollowUpNote(lead, request == null ? null : request.notes());
        return toResponse(lead);
    }

    @Transactional
    public LeadResponse rescheduleFollowUp(UUID id, FollowUpActionRequest request, UserPrincipal caller) {
        requireRole(caller.role(), Role.SALES, Role.MANAGER, Role.ADMIN, Role.CEO);
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        assertCanAccess(lead, caller);
        if (request == null || request.followUpAt() == null) {
            throw new BadRequestException("followUpAt is required to reschedule");
        }
        Instant previous = lead.getFollowUpAt();
        lead.scheduleFollowUp(request.followUpAt());
        if (request.notes() != null) {
            lead.setFollowUpNotes(request.notes().isBlank() ? null : request.notes());
        }
        leads.save(lead);
        auditService.record("LEAD", lead.getId(), AuditAction.UPDATE, "followUpAt",
                toStr(previous), request.followUpAt().toString());
        recordFollowUpNote(lead, request.notes());
        return toResponse(lead);
    }

    /**
     * Keep the outcome / reason text in the audit trail so managers can read what
     * was said even after the lead's single follow-up note is overwritten.
     */
    private void recordFollowUpNote(Lead lead, String notes) {
        if (notes == null || notes.isBlank()) return;
        auditService.record("LEAD", lead.getId(), AuditAction.UPDATE, "followUpNotes",
                null, XssSanitizer.text(notes));
    }

    private UUID resolveFollowUpOwnerScope(UUID ownerId, UserPrincipal caller) {
        if (!SEES_ALL.contains(caller.role())) {
            return caller.id();
        }
        return ownerId;
    }

    /**
     * Soft-delete (archive) a lead. Managers/admins/CEO only.
     * Bookings and payments stay linked; lead leaves active lists and dashboard counts.
     * Pending follow-up reminders are cleared.
     */
    @Transactional
    public void delete(UUID id, String reason, UserPrincipal caller) {
        requireRole(caller.role(), Role.MANAGER, Role.ADMIN, Role.CEO);
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        if (lead.isDeleted()) {
            throw new ConflictException("Lead is already archived");
        }
        automation.clearOpenTasks(id);
        String label = lead.getCustomerName() + " / " + lead.getMobileNumber();
        lead.softDelete(caller.id(), reason);
        leads.save(lead);
        opportunities.closeOpenForLead(id, Opportunity.Status.LOST,
                "Lead archived" + (reason == null || reason.isBlank() ? "" : ": " + reason), caller.id());
        auditService.record("LEAD", id, AuditAction.DELETE, "archived", label,
                reason == null ? null : reason.trim());
        log.info("[leads] archived id={} by={} name={}", id, caller.id(), label);
    }

    /** Restore an archived lead. Admin/CEO only. */
    @Transactional
    public LeadResponse restore(UUID id, UserPrincipal caller) {
        requireRole(caller.role(), Role.ADMIN, Role.CEO);
        Lead lead = leads.findById(id).orElseThrow(() -> new NotFoundException("Lead not found: " + id));
        if (!lead.isDeleted()) {
            throw new ConflictException("Lead is not archived");
        }
        lead.restore();
        leads.save(lead);
        auditService.record("LEAD", id, AuditAction.UPDATE, "restored", null, caller.id().toString());
        return toResponse(lead);
    }

    private LeadResponse toResponse(Lead lead) {
        String ownerName = lead.getOwnerId() == null ? null
                : users.findById(lead.getOwnerId()).map(User::getFullName).orElse(null);
        LocalDate preferredBatchDate = (batches != null && lead.getPreferredBatchId() != null)
                ? batches.findById(lead.getPreferredBatchId()).map(Batch::getDepartureDate).orElse(null)
                : null;
        Booking linkedBooking = resolveActiveBooking(lead.getId());
        return new LeadResponse(
                lead.getId(), lead.getCustomerName(), lead.getMobileNumber(), lead.getWhatsappNumber(),
                lead.getEmail(), lead.getSource(), lead.getDestination(), lead.getTripId(),
                lead.getTravelDate(), lead.getNumPersons(), lead.getBudget(), lead.getOwnerId(), ownerName,
                lead.getCustomer360Id(),
                lead.getAccountId(),
                lead.getStatus(), lead.getHeat(), lead.getFollowUpDate(), lead.getFollowUpAt(),
                lead.getFollowUpNotes(), lead.getFollowUpCompletedAt(),
                lead.getRemarks(),
                lead.isConsentGiven(), lead.getConsentScope(), lead.getConsentCapturedAt(),
                lead.getLostReason(), lead.getDuplicateOfLeadId(), lead.getLastContactedAt(),
                lead.getCallCount(),
                lead.getCreatedAt(), lead.getUpdatedAt(),
                lead.getPreferredBatchId(),
                preferredBatchDate,
                lead.getDateFlexibilityDays(),
                linkedBooking == null ? null : linkedBooking.getId(),
                linkedBooking == null ? null : linkedBooking.getBookingRef(),
                linkedBooking == null ? null : linkedBooking.getStatus().name(),
                lead.getMetaLeadId(),
                lead.getMetaFormId(),
                lead.getMetaCampaignId(),
                lead.getMetaAdId(),
                lead.getUtmSource(),
                lead.getUtmMedium(),
                lead.getUtmCampaign());
    }

    private Booking resolveActiveBooking(UUID leadId) {
        if (bookings == null || leadId == null) return null;
        List<Booking> list = bookings.findByLeadIdOrderByCreatedAtDesc(leadId);
        if (list == null || list.isEmpty()) return null;
        return list.stream()
                .filter(b -> b.getStatus() != Booking.Status.CANCELLED)
                .findFirst()
                .orElse(list.get(0));
    }

    private String emptyToNull(String value) {
        if (value == null || value.isBlank()) return null;
        return value.trim();
    }
}