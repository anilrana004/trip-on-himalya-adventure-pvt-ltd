# Zapier retired (permanent)

> **Date:** 2026-11-21  
> **Decision:** All Trip On Himalaya Zaps removed permanently. Native CRM owns intake and delivery.

## Removed pipes

| ID | Former Zap | Replacement |
|---|---|---|
| Z1 | Facebook Lead Ads → CRM | Native `POST /api/webhook/meta` + Graph (`META_LEADGEN_INGEST_ENABLED=true`) |
| Z2 | Lifecycle Catch Hook → staff email | Native in-app notifications + `EmailGateway` / `NOTIFY_USER` |
| Z3 | Bulk email Catch Hook | Campaign `deliveryMode=INLINE` (SendGate / SES) |
| Z4 | Bulk WhatsApp Catch Hook | Campaign `deliveryMode=INLINE` (Interakt / Meta WA) |

## Ops checklist (done)

- [x] Railway: delete `ZAPIER_EVENTS_HOOK_URL`, `ZAPIER_EVENTS_ENABLED`, `ZAPIER_EMAIL_HOOK_URL`, `ZAPIER_WHATSAPP_HOOK_URL`
- [x] Meta app Live + leadgen ingest on
- [x] Zapier UI: Z1 deleted (Trash); Z2–Z4 inaccessible / gone; active Zaps list empty (Owner = Me)
- [x] Zapier UI: Facebook Lead Ads app connection deleted (Connections empty)
- [x] Zapier Trash: only Z1 remains (`TOH · Facebook Lead Ads → CRM lead intake`); Zapier permanently deletes after ~30 days (no Empty Trash control)

## Do not re-enable

Do not set `ZAPIER_*` env vars again. Optional Java `Zapier*Client` classes remain as dead code paths that no-op when URLs are empty; they are not an intake path.
