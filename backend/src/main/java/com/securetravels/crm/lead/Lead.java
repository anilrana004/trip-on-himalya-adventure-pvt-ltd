package com.securetravels.crm.lead;

import com.securetravels.crm.common.audit.Auditable;
import com.securetravels.crm.common.util.XssSanitizer;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "leads", indexes = {
        @Index(name = "idx_leads_mobile_digits", columnList = "mobile_digits"),
        @Index(name = "idx_leads_owner_status", columnList = "owner_id, status, created_at"),
        @Index(name = "idx_leads_email", columnList = "email"),
        @Index(name = "idx_leads_created_at", columnList = "created_at")
})
public class Lead extends Auditable {

    public enum Status { NEW, INTERESTED, QUOTATION_SENT, BOOKING_CONFIRMED, LOST }
    public enum Source {
        GOOGLE_ADS, FACEBOOK_ADS, INSTAGRAM, WEBSITE, STOREFRONT, WHATSAPP,
        REFERRAL, JUSTDIAL, WALK_IN, B2B, EXISTING_CUSTOMER, OTHER
    }
    public enum LostReason {
        PRICE_TOO_HIGH, DATES_UNAVAILABLE, CHOSE_COMPETITOR, WENT_SILENT, NOT_GENUINE, POSTPONED
    }
    public enum Heat { HOT, WARM, COLD }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "customer_name", nullable = false, length = 200)
    private String customerName;

    @Column(name = "mobile_number", nullable = false, length = 30)
    private String mobileNumber;

    @Column(name = "mobile_digits", nullable = false, length = 20)
    private String mobileDigits;

    @Column(name = "whatsapp_number", length = 30)
    private String whatsappNumber;

    @Column(length = 255)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Source source;

    @Column(length = 120)
    private String destination;

    @Column(name = "trip_id")
    private UUID tripId;

    @Column(name = "preferred_batch_id")
    private UUID preferredBatchId;

    @Column(name = "travel_date")
    private LocalDate travelDate;

    @Column(name = "date_flexibility_days", nullable = false)
    private int dateFlexibilityDays = 7;

    @Column(name = "num_persons", nullable = false)
    private int numPersons = 1;

    @Column(precision = 12, scale = 2)
    private BigDecimal budget;

    @Column(name = "owner_id")
    private UUID ownerId;

    /** Canonical person record (set when the normalized phone matches a Customer360 on create). */
    @Column(name = "customer360_id")
    private UUID customer360Id;

    /** The account (corporate / travel agent) this enquiry belongs to, if any. */
    @Column(name = "account_id")
    private UUID accountId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.NEW;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Heat heat = Heat.COLD;

    @Column(name = "follow_up_date")
    private LocalDate followUpDate;

    /** Exact follow-up instant (date+time). {@link #followUpDate} stays the calendar day badge. */
    @Column(name = "follow_up_at")
    private Instant followUpAt;

    @Column(name = "follow_up_notes", columnDefinition = "text")
    private String followUpNotes;

    @Column(name = "follow_up_completed_at")
    private Instant followUpCompletedAt;

    /** When a due-now reminder was last sent for the current {@link #followUpAt}. */
    @Column(name = "follow_up_notified_at")
    private Instant followUpNotifiedAt;

    @Column(columnDefinition = "text")
    private String remarks;

    // DPDPA consent captured at creation (security requirement 12)
    @Column(name = "consent_given", nullable = false)
    private boolean consentGiven;

    @Column(name = "consent_captured_at")
    private Instant consentCapturedAt;

    @Column(name = "consent_scope", length = 200)
    private String consentScope;

    @Enumerated(EnumType.STRING)
    @Column(name = "lost_reason", length = 30)
    private LostReason lostReason;

    @Column(name = "duplicate_of_lead_id")
    private UUID duplicateOfLeadId;

    @Column(name = "last_contacted_at")
    private Instant lastContactedAt;

    /** How many times sales logged a call attempt on this lead. */
    @Column(name = "call_count", nullable = false)
    private int callCount = 0;

    /** Meta Lead Ads id (ADR 0008). Unique when present for webhook idempotency. */
    @Column(name = "meta_lead_id", length = 64)
    private String metaLeadId;

    @Column(name = "utm_source", length = 120)
    private String utmSource;

    @Column(name = "utm_medium", length = 120)
    private String utmMedium;

    @Column(name = "utm_campaign", length = 200)
    private String utmCampaign;

    @Column(name = "utm_content", length = 200)
    private String utmContent;

    @Column(name = "utm_term", length = 200)
    private String utmTerm;

    @Column(name = "landing_page", length = 500)
    private String landingPage;

    @Column(name = "referrer", length = 500)
    private String referrer;

    @Column(name = "meta_campaign_id", length = 64)
    private String metaCampaignId;

    @Column(name = "meta_ad_id", length = 64)
    private String metaAdId;

    @Column(name = "meta_form_id", length = 64)
    private String metaFormId;

    /** Soft-delete / archive. Null = active in CRM lists and dashboard counts. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private UUID deletedBy;

    @Column(name = "deletion_reason", length = 500)
    private String deletionReason;

    @Column(name = "created_by")
    private UUID createdBy;

    public Lead() {}

    public void markLost(LostReason reason) {
        this.status = Status.LOST;
        this.lostReason = reason;
        this.heat = Heat.COLD;
    }

    /** Remarks are OWASP-sanitized before persisting (stored-XSS guard). */
    public void setRemarks(String remarks) { this.remarks = XssSanitizer.text(remarks); }

    /** Customer names are OWASP-sanitized before persisting (stored-XSS guard). */
    public void setCustomerName(String customerName) { this.customerName = XssSanitizer.text(customerName); }

    // --- getters ---
    public UUID getId() { return id; }
    public String getCustomerName() { return customerName; }
    public String getMobileNumber() { return mobileNumber; }
    public String getMobileDigits() { return mobileDigits; }
    public String getWhatsappNumber() { return whatsappNumber; }
    public String getEmail() { return email; }
    public Source getSource() { return source; }
    public String getDestination() { return destination; }
    public UUID getTripId() { return tripId; }
    public UUID getPreferredBatchId() { return preferredBatchId; }
    public LocalDate getTravelDate() { return travelDate; }
    public int getDateFlexibilityDays() { return dateFlexibilityDays; }
    public int getNumPersons() { return numPersons; }
    public BigDecimal getBudget() { return budget; }
    public UUID getOwnerId() { return ownerId; }
    public UUID getCustomer360Id() { return customer360Id; }
    public UUID getAccountId() { return accountId; }
    public Status getStatus() { return status; }
    public Heat getHeat() { return heat; }
    public LocalDate getFollowUpDate() { return followUpDate; }
    public Instant getFollowUpAt() { return followUpAt; }
    public String getFollowUpNotes() { return followUpNotes; }
    public Instant getFollowUpCompletedAt() { return followUpCompletedAt; }
    public Instant getFollowUpNotifiedAt() { return followUpNotifiedAt; }
    public String getRemarks() { return remarks; }
    public boolean isConsentGiven() { return consentGiven; }
    public Instant getConsentCapturedAt() { return consentCapturedAt; }
    public String getConsentScope() { return consentScope; }
    public Lead.LostReason getLostReason() { return lostReason; }
    public UUID getDuplicateOfLeadId() { return duplicateOfLeadId; }
    public Instant getLastContactedAt() { return lastContactedAt; }
    public int getCallCount() { return callCount; }
    public String getMetaLeadId() { return metaLeadId; }
    public String getUtmSource() { return utmSource; }
    public String getUtmMedium() { return utmMedium; }
    public String getUtmCampaign() { return utmCampaign; }
    public String getUtmContent() { return utmContent; }
    public String getUtmTerm() { return utmTerm; }
    public String getLandingPage() { return landingPage; }
    public String getReferrer() { return referrer; }
    public String getMetaCampaignId() { return metaCampaignId; }
    public String getMetaAdId() { return metaAdId; }
    public String getMetaFormId() { return metaFormId; }
    public Instant getDeletedAt() { return deletedAt; }
    public UUID getDeletedBy() { return deletedBy; }
    public String getDeletionReason() { return deletionReason; }
    public boolean isDeleted() { return deletedAt != null; }
    public UUID getCreatedBy() { return createdBy; }

    public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }
    public void setMobileDigits(String mobileDigits) { this.mobileDigits = mobileDigits; }
    public void setWhatsappNumber(String whatsappNumber) { this.whatsappNumber = whatsappNumber; }
    public void setEmail(String email) { this.email = email; }
    public void setSource(Source source) { this.source = source; }
    public void setDestination(String destination) { this.destination = destination; }
    public void setTripId(UUID tripId) { this.tripId = tripId; }
    public void setPreferredBatchId(UUID preferredBatchId) { this.preferredBatchId = preferredBatchId; }
    public void setTravelDate(LocalDate travelDate) { this.travelDate = travelDate; }
    public void setDateFlexibilityDays(int dateFlexibilityDays) {
        this.dateFlexibilityDays = Math.max(0, Math.min(90, dateFlexibilityDays));
    }
    public void setNumPersons(int numPersons) { this.numPersons = numPersons; }
    public void setBudget(BigDecimal budget) { this.budget = budget; }
    public void setOwnerId(UUID ownerId) { this.ownerId = ownerId; }
    public void setCustomer360Id(UUID customer360Id) { this.customer360Id = customer360Id; }
    public void setAccountId(UUID accountId) { this.accountId = accountId; }
    public void setStatus(Status status) { this.status = status; }
    public void setHeat(Heat heat) { this.heat = heat; }
    public void setFollowUpDate(LocalDate followUpDate) { this.followUpDate = followUpDate; }
    public void setFollowUpAt(Instant followUpAt) { this.followUpAt = followUpAt; }
    public void setFollowUpNotes(String followUpNotes) {
        this.followUpNotes = followUpNotes == null ? null : XssSanitizer.text(followUpNotes);
    }
    public void setFollowUpCompletedAt(Instant followUpCompletedAt) { this.followUpCompletedAt = followUpCompletedAt; }
    public void setFollowUpNotifiedAt(Instant followUpNotifiedAt) { this.followUpNotifiedAt = followUpNotifiedAt; }

    /**
     * Sets follow-up date+time together. Date-only schedules default to 10:00 Asia/Kolkata.
     * Clears completion/notified flags when a new time is set.
     */
    public void scheduleFollowUp(Instant at) {
        Instant previous = this.followUpAt;
        this.followUpAt = at;
        this.followUpDate = at == null ? null
                : java.time.LocalDate.ofInstant(at, java.time.ZoneId.of("Asia/Kolkata"));
        if (at != null && (previous == null || !previous.equals(at))) {
            this.followUpCompletedAt = null;
            this.followUpNotifiedAt = null;
        }
    }

    public void scheduleFollowUp(LocalDate date) {
        if (date == null) {
            scheduleFollowUp((Instant) null);
            return;
        }
        scheduleFollowUp(date.atTime(10, 0).atZone(java.time.ZoneId.of("Asia/Kolkata")).toInstant());
    }

    public void completeFollowUp(Instant at) {
        this.followUpCompletedAt = at == null ? Instant.now() : at;
        this.followUpAt = null;
        this.followUpDate = null;
        this.followUpNotifiedAt = null;
    }

    public void setConsentGiven(boolean consentGiven) { this.consentGiven = consentGiven; }
    public void setConsentCapturedAt(Instant consentCapturedAt) { this.consentCapturedAt = consentCapturedAt; }
    public void setConsentScope(String consentScope) { this.consentScope = consentScope; }
    public void setLostReason(LostReason lostReason) { this.lostReason = lostReason; }
    public void setDuplicateOfLeadId(UUID duplicateOfLeadId) { this.duplicateOfLeadId = duplicateOfLeadId; }
    public void setLastContactedAt(Instant lastContactedAt) { this.lastContactedAt = lastContactedAt; }
    public void setCallCount(int callCount) { this.callCount = Math.max(0, callCount); }
    public void incrementCallCount() { this.callCount = this.callCount + 1; }
    public void setMetaLeadId(String metaLeadId) { this.metaLeadId = metaLeadId; }

    public void applyAttribution(String utmSource, String utmMedium, String utmCampaign,
                                 String utmContent, String utmTerm,
                                 String landingPage, String referrer,
                                 String metaCampaignId, String metaAdId, String metaFormId) {
        if (this.utmSource == null) this.utmSource = cleanAttr(utmSource, 120);
        if (this.utmMedium == null) this.utmMedium = cleanAttr(utmMedium, 120);
        if (this.utmCampaign == null) this.utmCampaign = cleanAttr(utmCampaign, 200);
        if (this.utmContent == null) this.utmContent = cleanAttr(utmContent, 200);
        if (this.utmTerm == null) this.utmTerm = cleanAttr(utmTerm, 200);
        if (this.landingPage == null) this.landingPage = cleanAttr(landingPage, 500);
        if (this.referrer == null) this.referrer = cleanAttr(referrer, 500);
        if (this.metaCampaignId == null) this.metaCampaignId = cleanAttr(metaCampaignId, 64);
        if (this.metaAdId == null) this.metaAdId = cleanAttr(metaAdId, 64);
        if (this.metaFormId == null) this.metaFormId = cleanAttr(metaFormId, 64);
    }

    private static String cleanAttr(String raw, int maxLen) {
        if (raw == null || raw.isBlank()) return null;
        String safe = XssSanitizer.text(raw.trim());
        if (safe == null || safe.isBlank()) return null;
        return safe.length() <= maxLen ? safe : safe.substring(0, maxLen);
    }

    public void softDelete(UUID actorId, String reason) {
        this.deletedAt = Instant.now();
        this.deletedBy = actorId;
        this.deletionReason = reason == null || reason.isBlank() ? null : XssSanitizer.text(reason);
        this.followUpAt = null;
        this.followUpDate = null;
        this.followUpNotifiedAt = null;
    }

    public void restore() {
        this.deletedAt = null;
        this.deletedBy = null;
        this.deletionReason = null;
    }

    public void setCreatedBy(UUID createdBy) { this.createdBy = createdBy; }
}