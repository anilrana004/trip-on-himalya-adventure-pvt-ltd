# Facebook Lead Ads → CRM (native)

> **Zapier retired 2026-11-21.** Do not recreate a Facebook Lead Ads Zap. See `docs/automation/ZAPIER_RETIRED.md`.

```text
Facebook Lead Form
  → Meta App webhook (Live) → POST /api/webhook/meta
  → Graph lead fetch + createFromMeta (META_LEADGEN_INGEST_ENABLED=true)
  → CRM: assign owner → Call within 5 min → desk + manager visibility
```

## Railway

| Variable | Purpose |
|---|---|
| `META_APP_SECRET` | HMAC verify Meta `X-Hub-Signature-256` |
| `META_ACCESS_TOKEN` | Graph fetch lead field data |
| `META_WEBHOOK_VERIFY_TOKEN` | Meta webhook challenge |
| `META_LEADGEN_INGEST_ENABLED` | `true` = create CRM leads |
| `WEBHOOK_SECRET` | Still used for storefront / HMAC `POST /api/webhook/lead` (not Zapier) |

## Legacy Zap path (deleted)

The old Zapier Code → `POST /api/webhook/lead` pipe is **gone**. Catch Hook URLs were removed from Railway. Do not restore them.
