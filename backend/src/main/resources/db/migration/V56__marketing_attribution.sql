-- =====================================================================
-- Marketing CRM Upgrade: first-touch UTM, landing page, and Meta ad
-- attribution directly on leads, plus reporting indexes.
-- =====================================================================

ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS utm_source       varchar(120),
    ADD COLUMN IF NOT EXISTS utm_medium       varchar(120),
    ADD COLUMN IF NOT EXISTS utm_campaign     varchar(200),
    ADD COLUMN IF NOT EXISTS utm_content      varchar(200),
    ADD COLUMN IF NOT EXISTS utm_term         varchar(200),
    ADD COLUMN IF NOT EXISTS landing_page     varchar(500),
    ADD COLUMN IF NOT EXISTS referrer         varchar(500),
    ADD COLUMN IF NOT EXISTS meta_campaign_id varchar(64),
    ADD COLUMN IF NOT EXISTS meta_ad_id       varchar(64),
    ADD COLUMN IF NOT EXISTS meta_form_id     varchar(64);

CREATE INDEX IF NOT EXISTS idx_leads_source_created
    ON leads (source, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_utm_campaign
    ON leads (utm_campaign, created_at DESC)
    WHERE utm_campaign IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_meta_campaign
    ON leads (meta_campaign_id, created_at DESC)
    WHERE meta_campaign_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_meta_leadgen_created
    ON meta_leadgen_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_leadgen_form
    ON meta_leadgen_events (form_id, created_at DESC)
    WHERE form_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_webhook_logs_created
    ON webhook_logs (created_at DESC);

-- Backfill Meta campaign/ad/form ids onto existing leads created from Meta Lead Ads.
UPDATE leads l
   SET meta_campaign_id = COALESCE(l.meta_campaign_id, m.campaign_id),
       meta_ad_id       = COALESCE(l.meta_ad_id, m.ad_id),
       meta_form_id     = COALESCE(l.meta_form_id, m.form_id)
  FROM meta_leadgen_events m
 WHERE m.lead_id = l.id
   AND (m.campaign_id IS NOT NULL OR m.ad_id IS NOT NULL OR m.form_id IS NOT NULL);
