package com.securetravels.crm.marketing;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/marketing")
@Tag(name = "Marketing Analytics")
@SecurityRequirement(name = "bearerAuth")
public class MarketingAnalyticsController {

    private final MarketingAnalyticsService analytics;
    private final MetaLeadgenService leadgen;

    public MarketingAnalyticsController(MarketingAnalyticsService analytics, MetaLeadgenService leadgen) {
        this.analytics = analytics;
        this.leadgen = leadgen;
    }

    @Operation(summary = "Full-funnel marketing attribution overview across channels, campaigns, and daily trends")
    @GetMapping(path = "/overview", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public MarketingAnalyticsService.MarketingOverviewResponse overview(
            @RequestParam(required = false, defaultValue = "all") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return analytics.getOverview(range, from, to);
    }

    @Operation(summary = "Attributed campaign leads for drill-down, CSV export, and bulk outreach")
    @GetMapping(path = "/campaigns/leads", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public MarketingAnalyticsService.CampaignLeadsPage campaignLeads(
            @RequestParam(required = false) String source,
            @RequestParam(required = false) String campaignKey,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String heat,
            @RequestParam(required = false) String search,
            @RequestParam(required = false, defaultValue = "all") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return analytics.listCampaignLeads(source, campaignKey, status, heat, search, range, from, to, page, size);
    }

    @Operation(summary = "Trek landing pages conversion funnel + readiness audit (WEBSITE + STOREFRONT + tagged pages)")
    @GetMapping(path = "/landing-pages", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public MarketingAnalyticsService.LandingPagesReportResponse landingPages(
            @RequestParam(required = false, defaultValue = "all") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return analytics.getLandingPagesReport(range, from, to);
    }

    @Operation(summary = "Enquiries behind one landing page (or 'unmatched')")
    @GetMapping(path = "/landing-pages/{tripId}/leads", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<MarketingAnalyticsService.CampaignLeadRow> landingPageLeads(
            @PathVariable String tripId,
            @RequestParam(required = false, defaultValue = "all") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "100") int limit) {
        return analytics.listLandingPageLeads(tripId, range, from, to, limit);
    }

    @Operation(summary = "Capture intake health across Storefront, Website, Meta Instant Forms, WhatsApp, and Desk")
    @GetMapping(path = "/capture/summary", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public MarketingAnalyticsService.CaptureSummaryResponse captureSummary(
            @RequestParam(defaultValue = "30") int days) {
        return analytics.getCaptureSummary(days);
    }

    @Operation(summary = "Meta Instant Forms intake report and leadgen delivery log")
    @GetMapping(path = "/meta/leadgen-events", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public MarketingAnalyticsService.MetaLeadgenReportResponse metaLeadgenEvents(
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "30") int days,
            @RequestParam(defaultValue = "100") int limit) {
        return analytics.getMetaLeadgenReport(status, days, limit);
    }

    @Operation(summary = "Retry a failed Meta Leadgen webhook event")
    @PostMapping(path = "/meta/leadgen-events/{id}/retry", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public Map<String, Object> retryMetaLeadgenEvent(@PathVariable UUID id) {
        MetaLeadgenEvent updated = leadgen.retryEvent(id);
        return Map.of(
                "id", updated.getId(),
                "metaLeadId", updated.getMetaLeadId(),
                "status", updated.getStatus().name(),
                "leadId", updated.getLeadId() == null ? "" : updated.getLeadId().toString(),
                "errorMessage", updated.getErrorMessage() == null ? "" : updated.getErrorMessage());
    }

    @Operation(summary = "Backfill Instant Form leads from Meta Graph into CRM (idempotent)")
    @PostMapping(path = "/meta/leadgen/backfill", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN', 'CEO')")
    public Map<String, Object> backfillMetaLeadgen(
            @RequestParam String formId,
            @RequestParam(required = false) String pageId,
            @RequestParam(defaultValue = "100") int limit) {
        return leadgen.backfillForm(formId, pageId, limit);
    }
}
