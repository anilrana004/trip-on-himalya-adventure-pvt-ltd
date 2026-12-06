package com.securetravels.crm.webhook;

import com.fasterxml.jackson.annotation.JsonAlias;

import java.math.BigDecimal;

/**
 * Public channel lead payload (website form or sibling storefront BFF).
 * Accepts camelCase and legacy snake_case. Validated in {@link WebhookService}.
 */
public record WebhookLeadRequest(
        @JsonAlias("customer_name") String customerName,
        @JsonAlias("mobile_number") String mobileNumber,
        @JsonAlias("whatsapp_number") String whatsappNumber,
        String email,
        @JsonAlias("lead_source") String source,
        String destination,
        /** Optional published trek slug — resolves to tripId for sticky assignment. */
        @JsonAlias("trip_slug") String tripSlug,
        @JsonAlias("num_persons") Integer numPersons,
        BigDecimal budget,
        @JsonAlias("message") String remarks,
        @JsonAlias("consent_given") boolean consentGiven,
        @JsonAlias("consent_scope") String consentScope,
        /**
         * Optional Meta Lead Ads id. When set, intake uses {@code createFromMeta}
         * so Zapier and native Meta share the same external key (dual-path safe).
         */
        @JsonAlias("meta_lead_id") String metaLeadId,
        @JsonAlias("utm_source") String utmSource,
        @JsonAlias("utm_medium") String utmMedium,
        @JsonAlias("utm_campaign") String utmCampaign,
        @JsonAlias("utm_content") String utmContent,
        @JsonAlias("utm_term") String utmTerm,
        @JsonAlias("landing_page") String landingPage,
        String referrer
) {
    public WebhookLeadRequest(String customerName, String mobileNumber, String whatsappNumber,
                              String email, String source, String destination, String tripSlug,
                              Integer numPersons, BigDecimal budget, String remarks,
                              boolean consentGiven, String consentScope, String metaLeadId) {
        this(customerName, mobileNumber, whatsappNumber, email, source, destination, tripSlug,
                numPersons, budget, remarks, consentGiven, consentScope, metaLeadId,
                null, null, null, null, null, null, null);
    }
}
