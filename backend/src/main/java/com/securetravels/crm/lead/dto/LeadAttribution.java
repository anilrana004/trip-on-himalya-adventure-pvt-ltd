package com.securetravels.crm.lead.dto;

/**
 * Optional marketing attribution attached during intake (website/storefront UTM
 * parameters, landing page path, referrer, and Meta Lead Ads hierarchy IDs).
 */
public record LeadAttribution(
        String utmSource,
        String utmMedium,
        String utmCampaign,
        String utmContent,
        String utmTerm,
        String landingPage,
        String referrer,
        String metaCampaignId,
        String metaAdId,
        String metaFormId
) {
    public static LeadAttribution ofUtm(String utmSource, String utmMedium, String utmCampaign,
                                        String utmContent, String utmTerm,
                                        String landingPage, String referrer) {
        return new LeadAttribution(utmSource, utmMedium, utmCampaign, utmContent, utmTerm,
                landingPage, referrer, null, null, null);
    }

    public static LeadAttribution ofMeta(String campaignId, String adId, String formId) {
        return new LeadAttribution(null, null, null, null, null,
                null, null, campaignId, adId, formId);
    }

    public boolean isEmpty() {
        return blank(utmSource) && blank(utmMedium) && blank(utmCampaign)
                && blank(utmContent) && blank(utmTerm)
                && blank(landingPage) && blank(referrer)
                && blank(metaCampaignId) && blank(metaAdId) && blank(metaFormId);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
