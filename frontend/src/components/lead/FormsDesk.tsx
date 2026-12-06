"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LeadForm } from "@/components/lead/LeadForm";
import { LeadImportModal } from "@/components/lead/LeadImportModal";
import {
  api,
  formatApiError,
  type CampaignLeadRow,
  type CaptureSummary,
  type CaptureValidationResult,
} from "@/lib/api";
import { STAGE_LABEL } from "@/lib/leadUi";

type Attempt = {
  id: string;
  source?: string;
  status: string;
  errorMessage?: string | null;
  leadId?: string | null;
  createdAt: string;
};

const CHANNELS = [
  {
    source: "STOREFRONT",
    title: "Storefront enquiry",
    empty: "No storefront enquiry has created a lead yet. The customer site posts HMAC-signed enquiries into this desk.",
  },
  {
    source: "WEBSITE",
    title: "Website form",
    empty: "No website form has created a lead yet. Public forms post name, mobile, trek, UTMs, and consent.",
  },
  {
    source: "WHATSAPP",
    title: "WhatsApp inbound",
    empty: "No WhatsApp enquiry has created a lead yet. A new number that messages in becomes a lead.",
  },
] as const;

function nextStep(lead: CampaignLeadRow): { label: string; href: string } {
  if (lead.status === "BOOKING_CONFIRMED") return { label: "Open booking", href: "/bookings" };
  if (lead.status === "QUOTATION_SENT" || lead.status === "INTERESTED") {
    return { label: "Open deal", href: `/deals?leadId=${lead.id}` };
  }
  if (lead.status === "LOST") return { label: "See lead", href: `/leads/${lead.id}` };
  if (lead.tripId) return { label: "Quote this trek", href: `/bookings?leadId=${lead.id}` };
  return { label: "Attach trek & quote", href: `/leads/${lead.id}` };
}

function attemptLabel(status: string) {
  if (status === "success") return "Lead created";
  if (status === "duplicate") return "Duplicate matched";
  if (status === "failed") return "Rejected";
  return status;
}

function attemptTone(status: string) {
  if (status === "success") return "bg-emerald-50 text-emerald-800";
  if (status === "duplicate") return "bg-sky-50 text-sky-700";
  if (status === "failed") return "bg-rose-50 text-rose-700";
  return "bg-slate-100 text-slate-600";
}

export function FormsDesk() {
  const [summary, setSummary] = useState<CaptureSummary | null>(null);
  const [sources, setSources] = useState<{ source: string; total: number; open: number; quoted: number; booked: number; lost: number }[]>([]);
  const [selected, setSelected] = useState<(typeof CHANNELS)[number]["source"]>("STOREFRONT");
  const [attemptStatus, setAttemptStatus] = useState("");
  const [attempts, setAttempts] = useState<Attempt[]>([]);

  const [leads, setLeads] = useState<CampaignLeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);

  const [showTester, setShowTester] = useState(false);
  const [testName, setTestName] = useState("Asha Trekker");
  const [testPhone, setTestPhone] = useState("9876543210");
  const [testEmail, setTestEmail] = useState("asha@example.com");
  const [testSource, setTestSource] = useState("STOREFRONT");
  const [testSlug, setTestSlug] = useState("");
  const [testDest, setTestDest] = useState("Kedarkantha");
  const [testUtm, setTestUtm] = useState("winter_treks_2026");
  const [testConsent, setTestConsent] = useState(true);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<CaptureValidationResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [tick, setTick] = useState(0);

  const reloadOverview = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getLeadSources(),
      api.getCaptureSummary(30).catch(() => null),
    ])
      .then(([rows, cap]) => {
        setSources(rows);
        setSummary(cap);
        const withWork = CHANNELS.find((channel) => rows.find((row) => row.source === channel.source && row.open > 0));
        if (withWork) setSelected(withWork.source);
      })
      .catch((err) => setError(formatApiError(err, "Could not load capture")))
      .finally(() => {
        setLoading(false);
        setTick((value) => value + 1);
      });
  }, []);

  useEffect(() => {
    reloadOverview();
  }, [reloadOverview]);

  useEffect(() => {
    if (selected !== "WEBSITE" && selected !== "STOREFRONT") {
      setAttempts([]);
      return;
    }
    api
      .getWebsiteAttempts({
        source: selected,
        status: attemptStatus || undefined,
        limit: 40,
      })
      .then(setAttempts)
      .catch(() => setAttempts([]));
  }, [selected, attemptStatus, tick]);

  useEffect(() => {
    setLoadingLeads(true);
    api
      .getCampaignLeads({ source: selected, range: "all", page, size: 25 })
      .then((result) => {
        setLeads(result.content);
        setTotal(result.totalElements);
      })
      .catch((err) => setError(formatApiError(err, "Could not load the captured leads")))
      .finally(() => setLoadingLeads(false));
  }, [selected, page, tick]);

  async function runDryCheck() {
    setTestBusy(true);
    setError(null);
    try {
      const res = await api.validateCapturePayload({
        customerName: testName,
        mobileNumber: testPhone,
        email: testEmail || undefined,
        source: testSource,
        tripSlug: testSlug || undefined,
        destination: testDest || undefined,
        utmCampaign: testUtm || undefined,
        consentGiven: testConsent,
      });
      setTestResult(res);
    } catch (err) {
      setError(formatApiError(err, "Dry-run validation failed"));
    } finally {
      setTestBusy(false);
    }
  }

  const channel = CHANNELS.find((item) => item.source === selected) ?? CHANNELS[0];
  const current = sources.find((row) => row.source === selected) ?? { source: selected, total: 0, open: 0, quoted: 0, booked: 0, lost: 0 };
  const pageCount = Math.max(1, Math.ceil(total / 25));
  const metaStats = summary?.metaLeadgen;

  return (
    <div className="space-y-5">
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Unified capture health across Storefront, Website forms, Meta Instant Forms, WhatsApp, and Desk/CSV entry.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowTester((v) => !v)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showTester ? "Hide payload tester" : "Test form payload"}
          </button>
          <button
            type="button"
            onClick={reloadOverview}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* All-channel capture strip */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {CHANNELS.map((item) => {
          const row = sources.find((source) => source.source === item.source);
          const whStats = summary?.webhookSources.find((w) => w.source === item.source);
          return (
            <button
              key={item.source}
              type="button"
              onClick={() => {
                setSelected(item.source);
                setPage(0);
              }}
              className={`rounded-xl border px-4 py-3 text-left transition ${
                selected === item.source ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className={`text-[11px] font-medium uppercase tracking-wide ${selected === item.source ? "text-slate-300" : "text-slate-400"}`}>
                {item.title}
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{row?.total ?? 0}</div>
              <div className={`mt-0.5 text-xs ${selected === item.source ? "text-slate-300" : "text-slate-500"}`}>
                {row ? `${row.open} open · ${row.booked} booked` : "No leads yet"}
              </div>
              {whStats && (
                <div className={`mt-1 text-[10px] ${selected === item.source ? "text-slate-300" : "text-slate-400"}`}>
                  30d posts: {whStats.success} ok · {whStats.duplicate} dup · {whStats.failed} rejected
                </div>
              )}
            </button>
          );
        })}

        <Link
          href="/ad-channels"
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-slate-300"
        >
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Meta Instant Forms</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {metaStats ? metaStats.processed + metaStats.duplicate : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {metaStats ? `${metaStats.processed} new · ${metaStats.failed} failed (30d)` : "Facebook & Instagram forms"}
          </div>
          <div className="mt-1 text-[10px] font-medium text-sky-700">Inspect Meta forms →</div>
        </Link>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Desk &amp; CSV</div>
          <p className="mt-1 text-xs text-slate-600">
            Manual walk-ins, partner sheets, or event lists.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setShowForm(true)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">
              Add lead
            </button>
            <button type="button" onClick={() => setShowImport(true)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700">
              Import CSV
            </button>
          </div>
        </div>
      </div>

      {/* Payload dry-run tester */}
      {showTester && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Dry-Run Form Capture Tester</h2>
            <p className="text-xs text-slate-500">
              Checks mobile normalization, trek slug match, duplicate check, UTM attribution, and DPDPA consent without writing to CRM.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="Customer name" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Mobile number" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="Email" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <select value={testSource} onChange={(e) => setTestSource(e.target.value)} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs">
              <option value="STOREFRONT">STOREFRONT</option>
              <option value="WEBSITE">WEBSITE</option>
              <option value="WHATSAPP">WHATSAPP</option>
            </select>
            <input value={testSlug} onChange={(e) => setTestSlug(e.target.value)} placeholder="trip_slug (optional)" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <input value={testDest} onChange={(e) => setTestDest(e.target.value)} placeholder="destination" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <input value={testUtm} onChange={(e) => setTestUtm(e.target.value)} placeholder="utm_campaign" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs" />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={testConsent} onChange={(e) => setTestConsent(e.target.checked)} />
              consent_given=true
            </label>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              disabled={testBusy}
              onClick={() => void runDryCheck()}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {testBusy ? "Checking…" : "Validate payload"}
            </button>
          </div>
          {testResult && (
            <div className={`mt-3 rounded-lg border p-3 text-xs ${testResult.valid ? "border-emerald-200 bg-emerald-50/50" : "border-rose-200 bg-rose-50/50"}`}>
              <div className="font-semibold text-slate-900">
                {testResult.valid ? "Valid — ready for webhook intake" : "Validation failed"}
                {testResult.duplicate ? " (Duplicate active lead matched)" : ""}
              </div>
              <div className="mt-1 text-slate-600">
                Channel: {testResult.channel || "—"} · Normalized mobile: {testResult.normalizedMobile || "—"} · Resolved trek:{" "}
                {testResult.resolvedDestination || "None"} {testResult.matchedTripId ? `(${testResult.matchedTripId})` : ""}
              </div>
              {testResult.errors.length > 0 && (
                <ul className="mt-1.5 list-disc pl-5 text-rose-700">
                  {testResult.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
              {testResult.warnings.length > 0 && (
                <ul className="mt-1.5 list-disc pl-5 text-amber-800">
                  {testResult.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* Top rejection diagnostics */}
      {summary && summary.topRejections.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-rose-50/40 px-4 py-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-rose-800">Top Form Rejection Reasons (30d)</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {summary.topRejections.map((r, i) => (
              <span key={i} className="rounded-full border border-rose-200 bg-white px-3 py-1 text-xs text-rose-800">
                {r.reason} · <strong>{r.count}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Webhook attempts log */}
      {(selected === "WEBSITE" || selected === "STOREFRONT") && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm">
            <span className="font-semibold text-slate-900">
              {selected === "STOREFRONT" ? "Storefront HMAC Webhook Posts" : "Website HMAC Form Posts"}
            </span>
            <div className="flex gap-1.5">
              {[
                ["", "All"],
                ["success", "Created"],
                ["duplicate", "Duplicate"],
                ["failed", "Rejected"],
              ].map(([val, label]) => (
                <button
                  key={val || "ALL"}
                  type="button"
                  onClick={() => setAttemptStatus(val)}
                  className={`rounded-full px-2.5 py-0.5 text-xs ${
                    attemptStatus === val ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-600"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {attempts.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">
              No webhook posts match this filter yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">When</th>
                    <th className="px-3 py-2 font-medium">Result</th>
                    <th className="px-4 py-2 font-medium">Details / Next</th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((attempt) => (
                    <tr key={attempt.id} className="border-t border-slate-100">
                      <td className="px-4 py-2 text-slate-600">{new Date(attempt.createdAt).toLocaleString()}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${attemptTone(attempt.status)}`}>
                          {attemptLabel(attempt.status)}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-slate-600">
                        {attempt.status === "failed" ? (
                          <span className="text-rose-700">{attempt.errorMessage || "Fix payload and resend"}</span>
                        ) : attempt.leadId ? (
                          <Link href={`/leads/${attempt.leadId}`} className="font-medium text-sky-700 hover:underline">
                            Open captured lead →
                          </Link>
                        ) : (
                          <Link href="/leads" className="font-medium text-sky-700 hover:underline">
                            Open Leads →
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Captured leads list */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-sm">
          <span className="font-semibold text-slate-900">{channel.title} · Captured Leads</span>
          <span className="text-xs text-slate-500">
            {current.open} open · {current.quoted} quoted · {current.booked} booked · {current.lost} lost
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-3 py-2 font-medium">Enquiry</th>
                <th className="px-3 py-2 font-medium">Trek &amp; UTM / Page</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="px-3 py-2 font-medium">Owner</th>
                <th className="px-3 py-2 font-medium">Next</th>
              </tr>
            </thead>
            <tbody>
              {loading || loadingLeads ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                    Loading captured leads…
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                    {channel.empty}
                  </td>
                </tr>
              ) : (
                leads.map((lead) => {
                  const step = nextStep(lead);
                  return (
                    <tr key={lead.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <Link href={`/leads/${lead.id}`} className="font-medium text-slate-900 hover:text-sky-700">
                          {lead.customerName}
                        </Link>
                        <div className="text-xs text-slate-400">{lead.mobileNumber}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-medium text-slate-700">{lead.destination || "No trek attached"}</div>
                        {(lead.utmCampaign || lead.landingPage) && (
                          <div className="text-[11px] text-slate-400">{lead.utmCampaign || lead.landingPage}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">{STAGE_LABEL[lead.status] || lead.status}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{lead.ownerName || "Unassigned"}</td>
                      <td className="px-3 py-2">
                        <Link href={step.href} className="text-xs font-medium text-sky-700 hover:underline">
                          {step.label}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
          <span>{total} leads</span>
          <span className="flex gap-2">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="disabled:opacity-40">
              Previous
            </button>
            <button type="button" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)} className="disabled:opacity-40">
              Next
            </button>
          </span>
        </div>
      </section>

      {(selected === "WEBSITE" || selected === "STOREFRONT") && (
        <p className="text-xs text-slate-500">
          Trek landing page conversion rates are on{" "}
          <Link href="/landing-pages" className="font-medium text-sky-700 hover:underline">
            Landing Pages
          </Link>
          .
        </p>
      )}

      {showForm && <LeadForm onCreated={reloadOverview} onClose={() => setShowForm(false)} />}
      {showImport && <LeadImportModal onDone={reloadOverview} onClose={() => setShowImport(false)} />}
    </div>
  );
}
