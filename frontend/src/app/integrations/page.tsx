"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type CaptureSummary,
  type CaptureValidationResult,
  type MetaAdAccount,
  type MetaDiagnostics,
  type MetaUsageSummary,
  type ZapierAutomationStatus,
} from "@/lib/api";
import { ADMINS } from "@/lib/rbac";
import { AdminPage } from "@/components/AdminPage";

type WhatsAppTemplateRow = Awaited<ReturnType<typeof api.getWhatsAppTemplates>>[number];
type EmailTemplateRow = Awaited<ReturnType<typeof api.getEmailTemplates>>[number];

export default function IntegrationsPage() {
  const [diag, setDiag] = useState<MetaDiagnostics | null>(null);
  const [usage, setUsage] = useState<MetaUsageSummary | null>(null);
  const [adAccounts, setAdAccounts] = useState<MetaAdAccount[]>([]);
  const [adAccountsErr, setAdAccountsErr] = useState<string | null>(null);
  const [capture, setCapture] = useState<CaptureSummary | null>(null);
  const [waTemplates, setWaTemplates] = useState<WhatsAppTemplateRow[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateRow[]>([]);
  const [zapier, setZapier] = useState<ZapierAutomationStatus | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [testPayload, setTestPayload] = useState({
    customerName: "Test Traveller",
    mobileNumber: "9876543210",
    email: "test@example.com",
    source: "WEBSITE",
    tripSlug: "",
    destination: "Kedarnath",
    numPersons: 2,
    budget: 14500,
    utmSource: "storefront",
    utmCampaign: "winter-2026",
    consentGiven: true,
  });
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<CaptureValidationResult | null>(null);
  const [validationErr, setValidationErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAdAccountsErr(null);
    try {
      const [d, u, cap, wa, em, zap, cfg] = await Promise.all([
        api.getMetaDiagnostics(),
        api.getMetaUsage(15, 25),
        api.getCaptureSummary(30),
        api.getWhatsAppTemplates(),
        api.getEmailTemplates(),
        api.getZapierAutomationStatus(),
        api.getBasecampSettings(),
      ]);
      setDiag(d);
      setUsage(u);
      setCapture(cap);
      setWaTemplates(wa);
      setEmailTemplates(em);
      setZapier(zap);
      setSettings(cfg);
      try {
        setAdAccounts(await api.listMetaAdAccounts());
      } catch (e) {
        setAdAccounts([]);
        setAdAccountsErr(formatApiError(e, "Ad accounts unavailable"));
      }
    } catch (e) {
      setError(formatApiError(e, "Could not load integration diagnostics"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function runDryRun(e: FormEvent) {
    e.preventDefault();
    setValidating(true);
    setValidationErr(null);
    try {
      const res = await api.validateCapture({
        customerName: testPayload.customerName,
        mobileNumber: testPayload.mobileNumber,
        email: testPayload.email || undefined,
        source: testPayload.source,
        tripSlug: testPayload.tripSlug || undefined,
        destination: testPayload.destination || undefined,
        numPersons: Number(testPayload.numPersons) || 1,
        budget: Number(testPayload.budget) || undefined,
        utmSource: testPayload.utmSource || undefined,
        utmCampaign: testPayload.utmCampaign || undefined,
        consentGiven: testPayload.consentGiven,
      });
      setValidation(res);
    } catch (err) {
      setValidationErr(formatApiError(err, "Validation failed"));
    } finally {
      setValidating(false);
    }
  }

  return (
    <AdminPage
      title="Integrations & Capture Diagnostics"
      subtitle="Live health across Meta Ads & Leadgen, WhatsApp (Interakt), Email (SES), Storefront webhooks, and Zapier."
      allowedRoles={ADMINS}
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={load}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh diagnostics
          </button>
          <Link href="/marketing" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">
            Marketing Hub →
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !diag ? (
        <p className="py-12 text-center text-sm text-slate-400">Checking integrations…</p>
      ) : (
        <div className="space-y-6">
          {/* Top Health Grid */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Meta Graph &amp; Lead Ads</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    diag?.status === "OK"
                      ? "bg-emerald-50 text-emerald-700"
                      : diag?.status === "CONFIG_MISSING"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {diag?.status ?? "UNKNOWN"}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600">{diag?.message}</p>
              <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                <div>Graph API: {diag?.graphVersion} · User: {diag?.graphUserId || "—"}</div>
                <div>
                  Webhook verify: {diag?.webhookConfigReady ? "Ready" : "Incomplete"} · Ad accounts: {diag?.visibleAdAccountCount ?? adAccounts.length}
                </div>
                <div>
                  Calls (15d): {usage?.successCount ?? 0} ok · {usage?.failureCount ?? 0} failed
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Link href="/ad-channels" className="font-semibold text-sky-700 hover:underline">
                  Ad Channels →
                </Link>
                <Link href="/forms" className="font-semibold text-sky-700 hover:underline">
                  Lead Capture →
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Messaging (WhatsApp &amp; Email)</span>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                  {zapier?.native?.whatsappMode || "configured"}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-xs text-slate-700">
                <div>WhatsApp mode: <span className="font-semibold">{zapier?.native?.whatsappMode ?? "—"}</span></div>
                <div>Email mode: <span className="font-semibold">{zapier?.native?.emailMode ?? "—"}</span></div>
                <div>
                  Templates: {waTemplates.filter((t) => t.enabled).length}/{waTemplates.length} WA enabled · {emailTemplates.length} Email
                </div>
                <div>Booking confirmations: {zapier?.native?.bookingWhatsApp || "enabled"}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Link href="/messages" className="font-semibold text-sky-700 hover:underline">
                  Inbox →
                </Link>
                <Link href="/whatsapp-numbers" className="font-semibold text-sky-700 hover:underline">
                  WA Numbers →
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Webhook &amp; Storefront Intake</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    zapier?.native?.leadWebhookSecretConfigured
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {zapier?.native?.leadWebhookSecretConfigured ? "HMAC Active" : "Secret Unset"}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-xs text-slate-700">
                <div>Sources (30d): {capture?.webhookSources.length ?? 0} tracked</div>
                <div>
                  Meta leadgen (30d): {capture?.metaLeadgen.processed ?? 0} processed · {capture?.metaLeadgen.failed ?? 0} failed
                </div>
                <div>Rejections (30d): {capture?.topRejections.reduce((s, r) => s + r.count, 0) ?? 0}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Link href="/automations" className="font-semibold text-sky-700 hover:underline">
                  Automation →
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Company &amp; Finance Profile</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    settings["company.gstin"] ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {settings["company.gstin"] ? "GSTIN Set" : "GSTIN Blank"}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-xs text-slate-700">
                <div className="truncate font-semibold">{settings["company.trade_name"] || settings["company.legal_name"] || "Trip On Himalaya"}</div>
                <div>State: {settings["company.state"] || "—"} ({settings["company.state_code"] || "—"})</div>
                <div>GSTIN: {settings["company.gstin"] || "Not configured"}</div>
                <div className="truncate">Site: {settings["company.website"] || "—"}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Link href="/settings" className="font-semibold text-sky-700 hover:underline">
                  Company Settings →
                </Link>
                <Link href="/finance/invoices" className="font-semibold text-sky-700 hover:underline">
                  GST Invoices →
                </Link>
              </div>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* Webhook Dry-Run Validator */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Lead Capture Payload Validator (Dry-Run)</h2>
              <p className="mt-1 text-xs text-slate-500">
                Tests <code>POST /api/capture/validate</code> against phone normalization, DPDPA consent, trip slug resolution, and duplicate detection without creating a lead.
              </p>
              <form onSubmit={runDryRun} className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-slate-700">
                  Customer name
                  <input
                    value={testPayload.customerName}
                    onChange={(e) => setTestPayload({ ...testPayload, customerName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Mobile number
                  <input
                    value={testPayload.mobileNumber}
                    onChange={(e) => setTestPayload({ ...testPayload, mobileNumber: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Source
                  <select
                    value={testPayload.source}
                    onChange={(e) => setTestPayload({ ...testPayload, source: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {["WEBSITE", "WHATSAPP", "INSTAGRAM", "FACEBOOK", "GOOGLE_ADS", "META_ADS", "REFERRAL", "WALK_IN"].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Trip slug (optional)
                  <input
                    value={testPayload.tripSlug}
                    onChange={(e) => setTestPayload({ ...testPayload, tripSlug: e.target.value })}
                    placeholder="e.g. kedarkantha-trek"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Destination
                  <input
                    value={testPayload.destination}
                    onChange={(e) => setTestPayload({ ...testPayload, destination: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  UTM campaign
                  <input
                    value={testPayload.utmCampaign}
                    onChange={(e) => setTestPayload({ ...testPayload, utmCampaign: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={testPayload.consentGiven}
                    onChange={(e) => setTestPayload({ ...testPayload, consentGiven: e.target.checked })}
                  />
                  DPDPA consent given
                </label>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={validating}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {validating ? "Validating…" : "Validate payload"}
                  </button>
                </div>
              </form>
              {validationErr && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{validationErr}</p>
              )}
              {validation && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        validation.valid ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {validation.valid ? "VALID" : "INVALID"}
                    </span>
                    <span className="text-slate-600">
                      Channel: <strong>{validation.channel}</strong> · Mobile: <strong>{validation.normalizedMobile || "—"}</strong> · Destination:{" "}
                      <strong>{validation.resolvedDestination || "—"}</strong>
                    </span>
                    {validation.duplicate && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                        Soft duplicate ({validation.duplicateLeadId?.slice(0, 8)})
                      </span>
                    )}
                  </div>
                  {validation.errors.length > 0 && (
                    <ul className="mt-2 list-disc pl-4 text-rose-700">
                      {validation.errors.map((err) => <li key={err}>{err}</li>)}
                    </ul>
                  )}
                  {validation.warnings.length > 0 && (
                    <ul className="mt-2 list-disc pl-4 text-amber-800">
                      {validation.warnings.map((w) => <li key={w}>{w}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* Capture Sources + Meta Ad Accounts */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Webhook &amp; Meta Ad Account Status</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Last 30 days webhook traffic and connected Meta ad accounts.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="py-2">Source</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2 text-right">Created</th>
                      <th className="py-2 text-right">Dup</th>
                      <th className="py-2 text-right">Failed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(capture?.webhookSources ?? []).map((w) => (
                      <tr key={w.source}>
                        <td className="py-2 font-medium text-slate-800">{w.source}</td>
                        <td className="py-2 text-right tabular-nums">{w.total}</td>
                        <td className="py-2 text-right tabular-nums text-emerald-700">{w.success}</td>
                        <td className="py-2 text-right tabular-nums text-amber-700">{w.duplicate}</td>
                        <td className="py-2 text-right tabular-nums text-rose-700">{w.failed}</td>
                      </tr>
                    ))}
                    {(capture?.webhookSources.length ?? 0) === 0 && (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-slate-400">No webhook posts logged in the last 30 days</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 text-xs font-semibold text-slate-700">Visible Meta Ad Accounts</div>
                {adAccountsErr ? (
                  <p className="text-xs text-amber-700">{adAccountsErr}</p>
                ) : adAccounts.length === 0 ? (
                  <p className="text-xs text-slate-400">No Meta ad accounts visible for current token/allowlist.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {adAccounts.map((a) => (
                      <li key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                        <span className="font-medium text-slate-800">{a.name}</span>
                        <span className="font-mono text-[11px] text-slate-500">{a.id} · {a.currency || "INR"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* WhatsApp Templates & Zapier Hooks */}
          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">WhatsApp Template Registry ({waTemplates.length})</h2>
              <div className="mt-3 max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Code</th>
                      <th className="py-2">Interakt template</th>
                      <th className="py-2">Category</th>
                      <th className="py-2">Params</th>
                      <th className="py-2">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {waTemplates.map((t) => (
                      <tr key={t.code}>
                        <td className="py-2 font-mono font-semibold text-slate-800">{t.code}</td>
                        <td className="py-2 text-slate-600">{t.interaktName || "—"}</td>
                        <td className="py-2 text-slate-500">{t.category || "—"}</td>
                        <td className="py-2 tabular-nums">{t.expectedParams}</td>
                        <td className="py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              t.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {t.enabled ? t.approvalStatus || "ENABLED" : "DISABLED"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Automation &amp; Zapier Hooks</h2>
              <div className="mt-3 space-y-2">
                {(zapier?.hooks ?? []).map((h) => (
                  <div key={h.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">{h.label}</div>
                      <div className="text-slate-500">{h.zap} · <code>{h.env}</code></div>
                      {h.note && <div className="mt-0.5 text-[11px] text-slate-400">{h.note}</div>}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        h.configured && h.active !== false
                          ? "bg-emerald-50 text-emerald-700"
                          : h.configured
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {h.configured ? (h.active === false ? "Paused" : "Configured") : "Unset"}
                    </span>
                  </div>
                ))}
                {(zapier?.hooks.length ?? 0) === 0 && (
                  <p className="text-xs text-slate-400">No external Zapier hooks registered.</p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </AdminPage>
  );
}
