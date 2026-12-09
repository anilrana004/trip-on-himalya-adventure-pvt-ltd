package com.securetravels.crm.marketing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.securetravels.crm.common.config.AppProperties;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.common.exception.WebhookSignatureException;
import com.securetravels.crm.common.util.PhoneUtils;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadService;
import com.securetravels.crm.lead.dto.LeadAttribution;
import com.securetravels.crm.lead.dto.LeadCreateRequest;
import com.securetravels.crm.trip.Trip;
import com.securetravels.crm.trip.TripRepository;
import com.securetravels.crm.user.User;
import com.securetravels.crm.webhook.RoundRobinService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Ingest Meta Lead Ads webhooks (ADR 0008). Signature-verified, idempotent on
 * Meta lead id, soft-dedupes on Indian mobile. Does not log field payloads.
 */
@Service
public class MetaLeadgenService {

    private static final Logger log = LoggerFactory.getLogger(MetaLeadgenService.class);

    private final ObjectMapper objectMapper;
    private final AppProperties props;
    private final MetaGraphClient graph;
    private final MetaLeadgenEventRepository events;
    private final LeadService leadService;
    private final RoundRobinService roundRobin;
    private final TripRepository trips;
    private final MetaAccessGuard access;

    public MetaLeadgenService(ObjectMapper objectMapper, AppProperties props, MetaGraphClient graph,
                              MetaLeadgenEventRepository events, LeadService leadService,
                              RoundRobinService roundRobin, TripRepository trips, MetaAccessGuard access) {
        this.objectMapper = objectMapper;
        this.props = props;
        this.graph = graph;
        this.events = events;
        this.leadService = leadService;
        this.roundRobin = roundRobin;
        this.trips = trips;
        this.access = access;
    }

    public String verifySubscription(String mode, String verifyToken, String challenge) {
        String expected = props.getMeta().getWebhookVerifyToken();
        if (expected == null || expected.isBlank()) {
            throw new WebhookSignatureException("META_WEBHOOK_VERIFY_TOKEN is not configured");
        }
        if (!"subscribe".equals(mode)
                || !constantTimeEquals(expected, verifyToken)
                || challenge == null
                || challenge.isBlank()) {
            throw new WebhookSignatureException("Meta webhook verification failed");
        }
        return challenge;
    }

    @Transactional
    public void ingest(byte[] raw, String signatureHeader) {
        if (!MetaHubSignature.matches(signatureHeader, props.getMeta().getAppSecret(), raw)) {
            throw new WebhookSignatureException("Missing or invalid " + MetaHubSignature.HEADER);
        }
        if (!props.getMeta().isLeadgenIngestEnabled()) {
            // Signature OK — acknowledge so Meta does not retry, but do not create
            // CRM leads while the Facebook Lead Ads Zap owns intake.
            log.info("[meta-leadgen] ingest disabled (META_LEADGEN_INGEST_ENABLED=false); ack only");
            return;
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(raw);
        } catch (Exception ex) {
            throw new WebhookSignatureException("Meta webhook body is not valid JSON");
        }

        // Acknowledge unrecognized objects without error so Meta does not retry forever.
        if (!"page".equals(root.path("object").asText())) {
            log.info("[meta-leadgen] ignored non-page webhook object={}", root.path("object").asText());
            return;
        }

        for (JsonNode entry : root.path("entry")) {
            for (JsonNode change : entry.path("changes")) {
                if (!"leadgen".equals(change.path("field").asText())) {
                    continue;
                }
                JsonNode value = change.path("value");
                String leadgenId = text(value, "leadgen_id");
                if (leadgenId == null || !leadgenId.matches("[0-9A-Za-z_-]{1,64}")) {
                    continue;
                }
                processLeadgen(
                        leadgenId,
                        text(value, "page_id"),
                        text(value, "form_id"),
                        text(value, "ad_id"),
                        text(value, "adgroup_id"),
                        text(value, "campaign_id"));
            }
        }
    }

    private void processLeadgen(String leadgenId, String pageId, String formId,
                                String adId, String adgroupId, String campaignId) {
        var existing = events.findByMetaLeadId(leadgenId);
        if (existing.isPresent()) {
            MetaLeadgenEvent.Status st = existing.get().getStatus();
            if (st == MetaLeadgenEvent.Status.PROCESSED || st == MetaLeadgenEvent.Status.DUPLICATE) {
                log.info("[meta-leadgen] skip already handled metaLeadId={}", leadgenId);
                return;
            }
            if (st == MetaLeadgenEvent.Status.FAILED) {
                // Allow a later delivery / manual retry to re-attempt.
                tryProcess(existing.get());
                return;
            }
            // RECEIVED stuck — continue processing the same row.
            tryProcess(existing.get());
            return;
        }

        MetaLeadgenEvent event = new MetaLeadgenEvent(leadgenId, pageId, formId, adId, adgroupId, campaignId);
        try {
            events.saveAndFlush(event);
        } catch (DataIntegrityViolationException ex) {
            log.info("[meta-leadgen] concurrent insert for metaLeadId={}", leadgenId);
            return;
        }
        tryProcess(event);
    }

    /** Manually retry a FAILED (or stuck RECEIVED) Meta leadgen event from Ad Channels. */
    public MetaLeadgenEvent retryEvent(UUID eventId) {
        MetaLeadgenEvent event = events.findById(eventId)
                .orElseThrow(() -> new NotFoundException("Meta leadgen event not found"));
        if (event.getStatus() == MetaLeadgenEvent.Status.PROCESSED
                || event.getStatus() == MetaLeadgenEvent.Status.DUPLICATE) {
            throw new BadRequestException("Event already processed (status=" + event.getStatus() + ")");
        }
        tryProcess(event);
        return events.findById(eventId).orElse(event);
    }

    /**
     * Historical Instant Form backfill. Lists leads for a Meta form via Graph
     * pagination and runs the same idempotent ingest path as the webhook.
     * Requires {@code leads_retrieval} plus Page lead access on the token.
     * Does not invent lead rows when Graph denies form lead listing.
     */
    public Map<String, Object> backfillForm(String formId, String pageId, int maxLeads) {
        if (formId == null || !formId.matches("[0-9]{5,64}")) {
            throw new BadRequestException("formId must be a Meta numeric form id");
        }
        if (!props.getMeta().isLeadgenIngestEnabled()) {
            throw new BadRequestException("META_LEADGEN_INGEST_ENABLED is false");
        }
        access.requireLeads();
        int cap = Math.min(Math.max(maxLeads, 1), 500);
        List<JsonNode> rows;
        try {
            rows = graph.getAllPages(
                    "leadgen.form.leads",
                    formId,
                    formId + "/leads",
                    Map.of("fields", "id,created_time,ad_id,adset_id,campaign_id,form_id", "limit", "50"),
                    Math.max(1, (cap + 49) / 50),
                    body -> body.path("data").elements());
        } catch (MetaGraphException ex) {
            throw new BadRequestException(
                    "Meta refused form lead listing for form " + formId
                            + ". Grant Page lead access (often pages_manage_ads / Page token) and retry. "
                            + "Graph: " + sanitizeFailure(ex.getMessage()));
        }
        int scanned = 0;
        int queued = 0;
        int skipped = 0;
        for (JsonNode row : rows) {
            if (scanned >= cap) {
                break;
            }
            scanned++;
            String leadgenId = text(row, "id");
            if (leadgenId == null || !leadgenId.matches("[0-9A-Za-z_-]{1,64}")) {
                skipped++;
                continue;
            }
            var existing = events.findByMetaLeadId(leadgenId);
            if (existing.isPresent()) {
                MetaLeadgenEvent.Status st = existing.get().getStatus();
                if (st == MetaLeadgenEvent.Status.PROCESSED || st == MetaLeadgenEvent.Status.DUPLICATE) {
                    skipped++;
                    continue;
                }
            }
            processLeadgen(
                    leadgenId,
                    pageId != null && !pageId.isBlank() ? pageId : text(row, "page_id"),
                    text(row, "form_id") != null ? text(row, "form_id") : formId,
                    text(row, "ad_id"),
                    text(row, "adset_id"),
                    text(row, "campaign_id"));
            queued++;
        }
        return Map.of(
                "formId", formId,
                "scanned", scanned,
                "queuedOrRetried", queued,
                "skippedAlreadyHandled", skipped,
                "graphRows", rows.size());
    }

    private void tryProcess(MetaLeadgenEvent event) {
        try {
            if (!props.getMeta().configured()) {
                event.markFailed("META_ACCESS_TOKEN is not configured");
                events.save(event);
                return;
            }
            access.requireLeads();

            JsonNode leadJson = graph.get(
                    "leadgen.get",
                    event.getMetaLeadId(),
                    event.getMetaLeadId(),
                    Map.of("fields", "id,created_time,field_data,platform"));

            Map<String, String> fields = fieldMap(leadJson.path("field_data"));
            String name = firstPresent(fields,
                    "full_name", "full name", "name", "first_name", "firstname");
            if (name == null) {
                String first = firstPresent(fields, "first_name", "firstname");
                String last = firstPresent(fields, "last_name", "lastname");
                if (first != null || last != null) {
                    name = ((first == null ? "" : first) + " " + (last == null ? "" : last)).trim();
                }
            }
            name = cleanMetaDisplayName(name, event.getMetaLeadId());

            String phoneRaw = firstPresent(fields,
                    "phone_number", "phone", "mobile_number", "mobile", "contact_number",
                    "work_phone_number", "phone_number_with_country_code");
            String digits = PhoneUtils.normalize(phoneRaw);
            boolean phonePlaceholder = false;
            if (digits == null) {
                // Never drop a paid Meta lead because of dummy/test/intl phone —
                // create the CRM row with a stable synthetic Indian mobile and flag it.
                digits = syntheticIndianMobile(event.getMetaLeadId());
                phonePlaceholder = true;
                log.info("[meta-leadgen] using placeholder mobile for metaLeadId={} (raw phone unusable)",
                        event.getMetaLeadId());
            }

            String email = firstPresent(fields, "email", "email_address");
            if (email != null && (email.isBlank() || !email.contains("@"))) {
                email = null;
            }
            Lead.Source source = resolveSource(leadJson.path("platform").asText(null), fields);
            String destination = firstPresent(fields,
                    "destination", "trek", "trek_name", "trip", "trip_name", "package",
                    "which_trek", "interested_trek", "tour_name", "which_tour");
            UUID tripId = resolveTripId(destination);
            if (destination == null && tripId != null) {
                destination = trips.findById(tripId).map(Trip::getName).orElse(null);
            }

            String remarks = buildRemarks(event, fields);
            if (phonePlaceholder) {
                String note = "PHONE_UNVERIFIED: Meta phone missing or not Indian mobile"
                        + (phoneRaw == null || phoneRaw.isBlank() ? "" : "; raw_present=yes");
                remarks = remarks == null || remarks.isBlank() ? note : remarks + "; " + note;
                if (remarks.length() > 5000) {
                    remarks = remarks.substring(0, 5000);
                }
            }

            LeadCreateRequest request = new LeadCreateRequest(
                    name,
                    digits,
                    digits,
                    email,
                    source,
                    destination,
                    tripId,
                    null,
                    1,
                    null,
                    null,
                    null,
                    null,
                    remarks,
                    true,
                    "meta lead ads form submission");

            User owner = roundRobin.assignForEnquiry(tripId, destination, event.getCampaignId());
            LeadService.LeadIngestResult result =
                    leadService.createFromMeta(request, owner.getId(), event.getMetaLeadId());
            if (result != null && result.lead() != null) {
                leadService.attachAttribution(
                        result.lead().id(),
                        LeadAttribution.ofMeta(event.getCampaignId(), event.getAdId(), event.getFormId()));
            }

            if (result.duplicate()) {
                event.markDuplicate(result.lead().id());
            } else {
                event.markProcessed(result.lead().id());
            }
            events.save(event);
            log.info("[meta-leadgen] {} metaLeadId={} crmLeadId={}",
                    result.duplicate() ? "duplicate" : "created",
                    event.getMetaLeadId(),
                    result.lead().id());
        } catch (Exception ex) {
            event.markFailed(sanitizeFailure(ex.getMessage()));
            events.save(event);
            log.warn("[meta-leadgen] failed metaLeadId={}: {}", event.getMetaLeadId(), ex.getClass().getSimpleName());
        }
    }

    /** Never persist token-shaped fragments from Graph/transport errors. */
    static String sanitizeFailure(String message) {
        if (message == null || message.isBlank()) {
            return "leadgen processing failed";
        }
        String cleaned = message.replaceAll("(?i)access_token=[^&\\s]+", "access_token=***");
        cleaned = cleaned.replaceAll("(?i)EAA[A-Za-z0-9]+", "***");
        return cleaned.length() > 1000 ? cleaned.substring(0, 1000) : cleaned;
    }

    private static boolean constantTimeEquals(String expected, String provided) {
        if (provided == null) {
            return false;
        }
        byte[] a = expected.getBytes(StandardCharsets.UTF_8);
        byte[] b = provided.getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(a, b);
    }

    private static Lead.Source resolveSource(String platform, Map<String, String> fields) {
        String p = platform == null ? "" : platform.toLowerCase(Locale.ROOT);
        if (p.contains("instagram") || p.equals("ig") || p.contains("ig_")) {
            return Lead.Source.INSTAGRAM;
        }
        String channel = firstPresent(fields, "platform", "channel", "source");
        if (channel != null) {
            String c = channel.toLowerCase(Locale.ROOT);
            if (c.contains("instagram") || c.equals("ig")) {
                return Lead.Source.INSTAGRAM;
            }
        }
        // Meta Lead Ads default to Facebook/Meta Ads (FACEBOOK_ADS) unless IG is explicit.
        return Lead.Source.FACEBOOK_ADS;
    }

    private static String buildRemarks(MetaLeadgenEvent event, Map<String, String> fields) {
        List<String> parts = new ArrayList<>();
        parts.add("Source: Meta Lead Ads");
        if (event.getFormId() != null) parts.add("form_id=" + event.getFormId());
        if (event.getCampaignId() != null) parts.add("campaign_id=" + event.getCampaignId());
        if (event.getAdId() != null) parts.add("ad_id=" + event.getAdId());
        if (event.getPageId() != null) parts.add("page_id=" + event.getPageId());
        // Include non-PII custom questions only (skip phone/email/name keys).
        for (Map.Entry<String, String> e : fields.entrySet()) {
            String key = e.getKey().toLowerCase(Locale.ROOT);
            if (key.contains("phone") || key.contains("mobile") || key.contains("email")
                    || key.contains("name") || key.contains("password")) {
                continue;
            }
            if (e.getValue() != null && !e.getValue().isBlank()) {
                parts.add(e.getKey() + "=" + e.getValue());
            }
        }
        String joined = String.join("; ", parts);
        return joined.length() > 5000 ? joined.substring(0, 5000) : joined;
    }

    private static Map<String, String> fieldMap(JsonNode fieldData) {
        Map<String, String> map = new HashMap<>();
        if (fieldData == null || !fieldData.isArray()) {
            return map;
        }
        for (JsonNode node : fieldData) {
            String name = text(node, "name");
            if (name == null) continue;
            JsonNode values = node.path("values");
            if (values.isArray() && values.size() > 0) {
                map.put(name.toLowerCase(Locale.ROOT), values.get(0).asText());
            }
        }
        return map;
    }

    private UUID resolveTripId(String destination) {
        if (destination == null || destination.isBlank()) {
            return null;
        }
        List<Trip> matches = trips.findActiveNameMatches(destination.trim(), PageRequest.of(0, 1));
        return matches.isEmpty() ? null : matches.get(0).getId();
    }

    private static String firstPresent(Map<String, String> fields, String... keys) {
        for (String key : keys) {
            String v = fields.get(key.toLowerCase(Locale.ROOT));
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return null;
    }

    /**
     * Meta organic test payloads wrap values like
     * {@code <test lead: dummy data for full_name>} — OWASP text sanitize would
     * strip that to blank. Normalize before persist so the desk always has a name.
     */
    static String cleanMetaDisplayName(String raw, String metaLeadId) {
        String fallback = "Meta Lead " + (metaLeadId == null || metaLeadId.isBlank() ? "unknown" : metaLeadId);
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String t = raw.trim();
        String lower = t.toLowerCase(Locale.ROOT);
        if (lower.contains("dummy data for") || lower.startsWith("<test lead")) {
            return "Meta test lead";
        }
        if (t.startsWith("<") && t.endsWith(">") && t.length() > 2) {
            t = t.substring(1, t.length() - 1).trim();
            lower = t.toLowerCase(Locale.ROOT);
            if (lower.startsWith("test lead") || lower.contains("dummy data")) {
                return "Meta test lead";
            }
        }
        return t.isBlank() ? fallback : t;
    }

    /**
     * Stable unique Indian-looking mobile derived from Meta lead id so CRM
     * validation/dedupe still works when Meta sends dummy or non-IN phones.
     */
    static String syntheticIndianMobile(String metaLeadId) {
        String seed = metaLeadId == null ? "unknown" : metaLeadId.trim();
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(seed.getBytes(StandardCharsets.UTF_8));
            long n = 0;
            for (int i = 0; i < 8; i++) {
                n = (n << 8) | (hash[i] & 0xffL);
            }
            long nine = Math.floorMod(n, 1_000_000_000L);
            return "9" + String.format(Locale.ROOT, "%09d", nine);
        } catch (Exception ex) {
            String digits = seed.replaceAll("[^0-9]", "");
            if (digits.length() < 9) {
                digits = String.format(Locale.ROOT, "%09d", Math.floorMod(seed.hashCode(), 1_000_000_000));
            }
            return "9" + digits.substring(digits.length() - 9);
        }
    }

    private static String text(JsonNode node, String field) {
        if (node == null || !node.hasNonNull(field)) {
            return null;
        }
        String v = node.get(field).asText();
        return v == null || v.isBlank() ? null : v;
    }
}
