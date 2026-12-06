"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  api,
  formatApiError,
  type MetaAdAccount,
  type MetaDiagnostics,
  type MetaLeadgenReport,
  type MetaUsageSummary,
  type Trip,
} from "@/lib/api";

function statusLabel(status?: number | null) {
  if (status == null) return "Unknown";
  if (status === 1) return "Active";
  if (status === 2) return "Disabled";
  if (status === 3) return "Unsettled";
  return `Status ${status}`;
}

function eventTone(status: string) {
  if (status === "PROCESSED") return "bg-emerald-50 text-emerald-800";
  if (status === "DUPLICATE") return "bg-sky-50 text-sky-700";
  if (status === "FAILED") return "bg-rose-50 text-rose-700";
  return "bg-amber-50 text-amber-800";
}

export function MetaAdChannelsPanel() {
  const [accounts, setAccounts] = useState<MetaAdAccount[]>([]);
  const [usage, setUsage] = useState<MetaUsageSummary | null>(null);
  const [diagnostics, setDiagnostics] = useState<MetaDiagnostics | null>(null);
  const [leadgen, setLeadgen] = useState<MetaLeadgenReport | null>(null);
  const [leadgenFilter, setLeadgenFilter] = useState<string>("");
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [trips, setTrips] = useState<Trip[]>([]);
  const [utmSlug, setUtmSlug] = useState("");
  const [utmSource, setUtmSource] = useState("instagram");
  const [utmMedium, setUtmMedium] = useState("paid_social");
  const [utmCampaign, setUtmCampaign] = useState("winter_treks_2026");
  const [utmContent, setUtmContent] = useState("reel_01");
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [showTech, setShowTech] = useState(false);
  const [diagBusy, setDiagBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [report, usageSummary, lgReport, tripList] = await Promise.all([
        api.getMetaDiagnostics(),
        api.getMetaUsage(15, 20).catch(() => null),
        api.getMetaLeadgenEvents({ status: leadgenFilter || undefined, days: 90, limit: 80 }).catch(() => null),
        api.getTrips(true).catch(() => [] as Trip[]),
      ]);
      setDiagnostics(report);
      setUsage(usageSummary);
      setLeadgen(lgReport);
      setTrips(tripList);
      if (!utmSlug && tripList[0]?.slug) {
        setUtmSlug(tripList[0].slug);
      }
      if (report.capabilities?.adsEnabled) {
        const list = await api.listMetaAdAccounts();
        setAccounts(list);
      } else {
        setAccounts([]);
      }
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(formatApiError(err, "Could not load ad channels"));
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, [leadgenFilter, utmSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retryEvent(id: string) {
    setRetryingId(id);
    setError(null);
    setFlash(null);
    try {
      const res = await api.retryMetaLeadgenEvent(id);
      setFlash(`Event ${res.metaLeadId} retried → ${res.status}${res.errorMessage ? ` (${res.errorMessage})` : ""}`);
      const lg = await api.getMetaLeadgenEvents({ status: leadgenFilter || undefined, days: 90, limit: 80 });
      setLeadgen(lg);
    } catch (err) {
      setError(formatApiError(err, "Could not retry Meta lead event"));
    } finally {
      setRetryingId(null);
    }
  }

  const builtUrl = (() => {
    const base = utmSlug
      ? `https://www.triponhimalaya.com/treks/${encodeURIComponent(utmSlug)}`
      : "https://www.triponhimalaya.com/treks";
    const qs = new URLSearchParams();
    if (utmSource.trim()) qs.set("utm_source", utmSource.trim());
    if (utmMedium.trim()) qs.set("utm_medium", utmMedium.trim());
    if (utmCampaign.trim()) qs.set("utm_campaign", utmCampaign.trim());
    if (utmContent.trim()) qs.set("utm_content", utmContent.trim());
    const q = qs.toString();
    return q ? `${base}?${q}` : base;
  })();

  const stats = leadgen?.stats;

  return (
    <div className="space-y-5">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Meta &amp; Paid Channels</p>
          <p className="text-xs text-slate-500">
            Live Instant Forms intake (`meta_leadgen_events`), authorized ad accounts, and UTM link builder.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {syncedAt && (
            <span className="text-xs text-slate-400">
              Synced {new Date(syncedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Refresh
          </button>
          <button
            type="button"
            disabled={diagBusy}
            onClick={async () => {
              setDiagBusy(true);
              setError(null);
              try {
                setDiagnostics(await api.getMetaDiagnostics());
              } catch (err) {
                setError(formatApiError(err, "Diagnostics failed"));
              } finally {
                setDiagBusy(false);
              }
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {diagBusy ? "Checking…" : "Run Meta diagnostic"}
          </button>
          <Link
            href="/campaigns"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            Open Campaigns
          </Link>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {flash && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{flash}</div>}

      {/* Health & Intake Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Meta Graph</div>
          <div className="mt-1 flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                diagnostics?.status === "OK" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
              }`}
            >
              {diagnostics?.status || "Checking"}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {diagnostics?.capabilities?.leadsEnabled ? "Lead retrieval ON" : "Leads permission needed"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Lead Ads Webhook</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
            {diagnostics?.webhookConfigReady ? "Ready" : "Incomplete"}
          </div>
          <div className="text-[11px] text-slate-500">HMAC + verify token status</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Leads Retrieved (90d)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {stats?.processed ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">{stats?.total ?? 0} webhook events</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Soft Duplicates</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {stats?.duplicate ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">Matched to existing mobile</div>
        </div>

        <div className={`rounded-xl border px-4 py-3 ${(stats?.failed ?? 0) > 0 ? "border-rose-300 bg-rose-50/50" : "border-slate-200 bg-white"}`}>
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Failed Ingests</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${(stats?.failed ?? 0) > 0 ? "text-rose-700" : "text-slate-900"}`}>
            {stats?.failed ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">Retry failed rows below</div>
        </div>
      </div>

      {/* Meta Instant Forms Breakdown */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Instant Forms Performance (90d)</h2>
            <p className="text-xs text-slate-500">Leads and bookings grouped by Meta Form ID &amp; Campaign ID.</p>
          </div>
        </div>
        {!leadgen || leadgen.forms.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">
            No Meta Lead Ads form submissions recorded yet. Once an Instant Form fires `/api/webhook/meta`, each form appears here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Form ID</th>
                  <th className="px-3 py-2 font-medium">Campaign ID</th>
                  <th className="px-3 py-2 text-right font-medium">Events</th>
                  <th className="px-3 py-2 text-right font-medium">Processed</th>
                  <th className="px-3 py-2 text-right font-medium">Duplicates</th>
                  <th className="px-3 py-2 text-right font-medium">Failed</th>
                  <th className="px-3 py-2 text-right font-medium">Booked</th>
                  <th className="px-4 py-2 text-right font-medium">Last Event</th>
                </tr>
              </thead>
              <tbody>
                {leadgen.forms.map((f) => (
                  <tr key={f.formId} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 font-mono text-slate-900">{f.formId}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">{f.campaignId || "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{f.events}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{f.processed}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{f.duplicate}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${f.failed > 0 ? "font-semibold text-rose-700" : "text-slate-400"}`}>
                      {f.failed}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-emerald-700">{f.booked}</td>
                    <td className="px-4 py-2.5 text-right text-slate-500">
                      {f.lastEventAt ? new Date(f.lastEventAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Incoming Leadgen Stream with Retry */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent Meta Leadgen Webhook Events</h2>
            <p className="text-xs text-slate-500">Every incoming Facebook &amp; Instagram Instant Form payload with CRM link and retry.</p>
          </div>
          <div className="flex gap-1.5">
            {["", "PROCESSED", "DUPLICATE", "FAILED"].map((st) => (
              <button
                key={st || "ALL"}
                type="button"
                onClick={() => setLeadgenFilter(st)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  leadgenFilter === st ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-600"
                }`}
              >
                {st || "All"}
              </button>
            ))}
          </div>
        </div>
        {!leadgen || leadgen.events.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">
            No Meta leadgen events match this filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Meta Lead / Form</th>
                  <th className="px-3 py-2 font-medium">CRM Lead</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Action / Error</th>
                </tr>
              </thead>
              <tbody>
                {leadgen.events.map((ev) => (
                  <tr key={ev.id} className="border-t border-slate-100">
                    <td className="px-4 py-2 text-slate-600">
                      {new Date(ev.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-slate-800">{ev.metaLeadId}</div>
                      <div className="text-[11px] text-slate-400">
                        {ev.formId ? `form:${ev.formId}` : ""} {ev.campaignId ? `cmp:${ev.campaignId}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {ev.leadId ? (
                        <div>
                          <Link href={`/leads/${ev.leadId}`} className="font-medium text-sky-700 hover:underline">
                            {ev.leadName || ev.leadId}
                          </Link>
                          <div className="text-[11px] text-slate-400">
                            {ev.leadSource} · {ev.leadStatus} {ev.ownerName ? `· ${ev.ownerName}` : ""}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">No CRM lead</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${eventTone(ev.status)}`}>
                        {ev.status}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      {ev.status === "FAILED" || ev.status === "RECEIVED" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={retryingId === ev.id}
                            onClick={() => void retryEvent(ev.id)}
                            className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            {retryingId === ev.id ? "Retrying…" : "Retry"}
                          </button>
                          {ev.errorMessage && <span className="text-rose-700">{ev.errorMessage}</span>}
                        </div>
                      ) : (
                        <span className="text-slate-400">{ev.errorMessage || "Ingested cleanly"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* UTM Link Builder for Ads & Landing Pages */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Campaign UTM Link Builder</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Generate clean tagged URLs for Meta, Instagram, Google Ads, or WhatsApp broadcasts so Campaigns tracks every booking back to the ad.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs">
            <span className="mb-1 block font-medium text-slate-600">Trek page</span>
            <select
              value={utmSlug}
              onChange={(e) => setUtmSlug(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Treks Hub</option>
              {trips.map((t) => (
                <option key={t.id} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="mb-1 block font-medium text-slate-600">utm_source</span>
            <input
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="mb-1 block font-medium text-slate-600">utm_medium</span>
            <input
              value={utmMedium}
              onChange={(e) => setUtmMedium(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="mb-1 block font-medium text-slate-600">utm_campaign</span>
            <input
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="mb-1 block font-medium text-slate-600">utm_content</span>
            <input
              value={utmContent}
              onChange={(e) => setUtmContent(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <code className="flex-1 truncate text-xs text-slate-700">{builtUrl}</code>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(builtUrl);
              setCopiedUrl(true);
              setTimeout(() => setCopiedUrl(false), 1800);
            }}
            className="rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
          >
            {copiedUrl ? "Copied!" : "Copy URL"}
          </button>
        </div>
      </section>

      {/* Connected ad accounts */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Connected Ad Accounts</h2>
        </div>
        {loading ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">
            {diagnostics && !diagnostics.capabilities?.adsEnabled
              ? "Ad accounts stay unloaded until the token includes ads_read or ads_management."
              : "No accounts yet. Configure Meta credentials on the server, then refresh."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Account</th>
                  <th className="px-4 py-2 font-medium">Currency</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id} className="border-t border-slate-100">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{a.name}</div>
                      <div className="text-xs font-mono text-slate-400">{a.id}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{a.currency || "—"}</td>
                    <td className="px-4 py-2.5 text-slate-700">{statusLabel(a.accountStatus)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href="/campaigns"
                        onClick={() => {
                          if (typeof window !== "undefined") {
                            localStorage.setItem("toh_meta_ad_account", a.id);
                          }
                        }}
                        className="text-sm font-medium text-emerald-700 hover:underline"
                      >
                        View campaigns →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Collapsible Graph diagnostics + usage log */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowTech((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-slate-900"
        >
          <span>Technical Diagnostics &amp; Graph API Usage Log</span>
          <span className="text-xs font-normal text-slate-500">{showTech ? "Hide" : "Show"}</span>
        </button>

        {showTech && (
          <div className="space-y-4 border-t border-slate-100 p-4 text-xs">
            {diagnostics && (
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-medium text-slate-800">{diagnostics.message}</p>
                <dl className="mt-2 grid gap-1.5 text-slate-600 sm:grid-cols-2 lg:grid-cols-3">
                  <div>Access token: {diagnostics.config.accessTokenSet ? "set" : "missing"}</div>
                  <div>App secret: {diagnostics.config.appSecretSet ? "set" : "missing"}</div>
                  <div>Verify token: {diagnostics.config.webhookVerifyTokenSet ? "set" : "missing"}</div>
                  <div>Graph version: {diagnostics.graphVersion}</div>
                  <div>Graph user id: {diagnostics.graphUserId || "—"}</div>
                  <div>Allowlist: {diagnostics.config.adAccountAllowlistSet ? "yes" : "no"}</div>
                  <div>Granted: {diagnostics.capabilities?.granted?.join(", ") || "—"}</div>
                  <div>Missing ads: {diagnostics.capabilities?.missingForAds?.join(", ") || "—"}</div>
                  <div>Missing leads: {diagnostics.capabilities?.missingForLeads?.join(", ") || "—"}</div>
                </dl>
              </div>
            )}

            {usage && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Graph HTTP calls (15d): {usage.successCount} ok · {usage.failureCount} failed
                  </span>
                </div>
                {usage.recent.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">When</th>
                          <th className="px-3 py-1.5 font-medium">Operation</th>
                          <th className="px-3 py-1.5 font-medium">Account</th>
                          <th className="px-3 py-1.5 font-medium">HTTP</th>
                          <th className="px-3 py-1.5 font-medium">OK</th>
                          <th className="px-3 py-1.5 font-medium">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usage.recent.map((row) => (
                          <tr key={row.id} className="border-t border-slate-100">
                            <td className="px-3 py-1.5 text-slate-600">
                              {new Date(row.createdAt).toLocaleString()}
                            </td>
                            <td className="px-3 py-1.5 font-medium text-slate-800">{row.operation}</td>
                            <td className="px-3 py-1.5 text-slate-600">{row.accountId || "—"}</td>
                            <td className="px-3 py-1.5 text-slate-600">{row.httpStatus ?? "—"}</td>
                            <td className="px-3 py-1.5">{row.success ? "yes" : "no"}</td>
                            <td className="px-3 py-1.5 text-slate-600">{row.errorCode || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
