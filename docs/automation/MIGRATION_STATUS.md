# Migration status

> **Updated:** 2026-11-21  
> **Overall:** Native CRM automations own the journey (M1–M11). Zapier permanently retired (`ZAPIER_RETIRED.md`). Meta Live + `META_LEADGEN_INGEST_ENABLED=true`.

## Phase checklist

| Phase | Status | Notes |
|---|---|---|
| 0–3 | **Done** | Flags, INLINE campaigns, Meta ingest gated, outbox |
| 4 Native templates M1–M11 | **Live** | Engine effects on; legacy MIGRATE paths off; bootstrap refreshes defs |
| 5 Integration adapters | Partial | Slack native still absent (staff email via EmailGateway) |
| 6 Automation admin desk | **Updated** | Engine live / native delivery / retired Zap pipes |
| 9 Production cutover | **Done** | Railway `ZAPIER_*` deleted; Meta app Live + native leadgen ingest on |

## Cutover flags (production)

| Flag | Value |
|---|---|
| `ZAPIER_*` | **Deleted** from Railway (do not restore) |
| `AUTOMATION_MIGRATE_SHADOW_ENABLED` | `true` |
| `AUTOMATION_DRY_RUN_ENABLED` | `false` |
| `AUTOMATION_LEGACY_EFFECTS_ENABLED` | `false` |
| `META_LEADGEN_INGEST_ENABLED` | `true` |

## Native template library

| ID | Slug | Trigger |
|---|---|---|
| M1 | `new-lead-speed-to-lead` | `lead.created` (15m SLA for ads/web/storefront) |
| M2 | `follow-up-cadence` | `lead.interested` |
| M3 | `quotation-no-response-chase` | `lead.quotation` |
| M4 | `booking-confirmation-send` | `booking.confirmed` |
| M5 | `balance-due-reminder` | `payment.due_soon` |
| M6 | `payment-overdue` | `payment.overdue` |
| M7 | `booking-confirmed-ops` | `booking.confirmed` |
| M8 | `batch-scarcity-alert` | `batch.scarcity_alert` |
| M9 | `lead-booked-cleanup` | `lead.booked` |
| M10 | `lead-lost-cleanup` | `lead.lost` |
| M11 | `lead-soft-duplicate-callback` | `lead.soft_duplicate` |

Staff `NOTIFY_USER` is in-app **and** EmailGateway. Bulk email/WA campaigns force INLINE SendGate.

## Per-Zap status

| Zap | Status |
|---|---|
| Z1 Facebook → CRM | **Permanently removed** — native `/api/webhook/meta` |
| Z2 Lifecycle alerts | **Permanently removed** — native notify / EmailGateway |
| Z3 Bulk email | **Permanently removed** — INLINE SendGate only |
| Z4 Bulk WhatsApp | **Permanently removed** — INLINE SendGate only |

## Rollback

See `ROLLBACK_PLAN.md` — native flags only. Do **not** re-create Zapier Catch Hooks.

## Change log

| Date | Change |
|---|---|
| 2026-11-15 | Phase 0–4 shadow + cutover approved |
| 2026-11-16 | Railway cutover deploy |
| 2026-11-16 | Native M1–M11, staff email on notify, campaigns Zap-free |
