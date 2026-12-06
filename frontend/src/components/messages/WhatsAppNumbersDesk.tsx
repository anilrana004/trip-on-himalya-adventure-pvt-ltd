"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  formatApiError,
  type CampaignRecipientRow,
  type Lead,
  type WhatsAppCampaignSummary,
  type WhatsAppRecipient,
  type WhatsAppRecipientSummary,
} from "@/lib/api";
import { BulkEmailCampaignModal } from "@/components/lead/BulkEmailCampaignModal";
import { BulkWhatsAppCampaignModal } from "@/components/lead/BulkWhatsAppCampaignModal";
import { SOURCE_LABEL, STAGE_LABEL } from "@/lib/leadUi";

const PAGE_SIZE = 50;

const SEGMENT_PRESETS = [
  { id: "all", label: "All numbers", status: "", heat: "", source: "", quietDays: 0 },
  { id: "hot", label: "Hot open leads", status: "INTERESTED", heat: "HOT", source: "", quietDays: 0 },
  { id: "quoted", label: "Quoted — awaiting booking", status: "QUOTATION_SENT", heat: "", source: "", quietDays: 0 },
  { id: "quiet7", label: "Quiet 7+ days", status: "", heat: "", source: "", quietDays: 7 },
  { id: "ig", label: "Instagram Ads", status: "", heat: "", source: "INSTAGRAM", quietDays: 0 },
  { id: "fb", label: "Meta Ads", status: "", heat: "", source: "FACEBOOK_ADS", quietDays: 0 },
  { id: "sf", label: "Storefront", status: "", heat: "", source: "STOREFRONT", quietDays: 0 },
] as const;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{value}</div>
    </div>
  );
}

function asLeadHint(row: WhatsAppRecipient): Lead {
  return {
    id: row.leadId,
    customerName: row.customerName,
    mobileNumber: row.mobile,
    whatsappNumber: row.mobile,
    destination: row.destination ?? undefined,
    status: row.status as Lead["status"],
    heat: row.heat as Lead["heat"],
    source: row.source as Lead["source"],
    consentGiven: row.consentGiven,
  } as Lead;
}

export function WhatsAppNumbersDesk() {
  const [rows, setRows] = useState<WhatsAppRecipient[]>([]);
  const [summary, setSummary] = useState<WhatsAppRecipientSummary | null>(null);
  const [campaigns, setCampaigns] = useState<WhatsAppCampaignSummary[]>([]);

  const [activePreset, setActivePreset] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [heat, setHeat] = useState("");
  const [source, setSource] = useState("");
  const [quietDays, setQuietDays] = useState(0);
  const [eligibleOnly, setEligibleOnly] = useState(true);

  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showBulkWa, setShowBulkWa] = useState(false);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const [inspectId, setInspectId] = useState<string | null>(null);
  const [inspectRows, setInspectRows] = useState<CampaignRecipientRow[]>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pageResult, summaryResult, campaignResult] = await Promise.all([
        api.getWhatsAppRecipients({
          search: search.trim() || undefined,
          status: status || undefined,
          heat: heat || undefined,
          source: source || undefined,
          quietDays: quietDays > 0 ? quietDays : undefined,
          eligibleOnly,
          page,
          size: PAGE_SIZE,
        }),
        api.getWhatsAppRecipientSummary().catch(() => null),
        api.listWhatsAppCampaigns().catch(() => [] as WhatsAppCampaignSummary[]),
      ]);
      setRows(pageResult.content);
      setTotal(Number(pageResult.totalElements || 0));
      setSummary(summaryResult);
      setCampaigns(campaignResult);
    } catch (err) {
      setError(formatApiError(err, "Could not load WhatsApp numbers"));
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [search, status, heat, source, quietDays, eligibleOnly, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelected(new Set());
  }, [search, status, heat, source, quietDays, eligibleOnly, page]);

  function applyPreset(p: (typeof SEGMENT_PRESETS)[number]) {
    setActivePreset(p.id);
    setStatus(p.status);
    setHeat(p.heat);
    setSource(p.source);
    setQuietDays(p.quietDays);
    setPage(0);
  }

  async function inspectCampaign(id: string) {
    setInspectId(id);
    setLoadingInspect(true);
    try {
      setInspectRows(await api.getWhatsAppCampaignRecipients(id));
    } catch (err) {
      setError(formatApiError(err, "Could not load campaign recipients"));
      setInspectRows([]);
    } finally {
      setLoadingInspect(false);
    }
  }

  async function cancelCampaign(id: string) {
    setCancellingId(id);
    setError(null);
    try {
      await api.cancelWhatsAppCampaign(id);
      setFlash("Campaign cancelled — remaining queued numbers skipped.");
      await load();
      if (inspectId === id) {
        await inspectCampaign(id);
      }
    } catch (err) {
      setError(formatApiError(err, "Could not cancel campaign"));
    } finally {
      setCancellingId(null);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedRows = useMemo(
    () => rows.filter((r) => r.leadId && selected.has(r.leadId)),
    [rows, selected],
  );
  const selectedEligible = selectedRows.filter((r) => r.eligible);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectEligibleOnPage() {
    setSelected(new Set(rows.filter((r) => r.eligible && r.leadId).map((r) => r.leadId)));
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Unique numbers" value={String(summary?.uniqueNumbers ?? "—")} />
        <Stat label="Eligible to message" value={String(summary?.eligible ?? "—")} />
        <Stat label="With consent" value={String(summary?.consented ?? "—")} />
        <Stat label="Segment matches" value={String(total)} />
      </div>

      {/* Smart audience segment presets */}
      <div className="flex flex-wrap gap-1.5">
        {SEGMENT_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              activePreset === p.id
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Multi-facet filters */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => {
            setPage(0);
            setSearch(e.target.value);
          }}
          placeholder="Search name, mobile, trek…"
          className="min-w-[12rem] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-emerald-500 focus:ring-2"
        />
        <select
          value={status}
          onChange={(e) => {
            setActivePreset("");
            setPage(0);
            setStatus(e.target.value);
          }}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value="">All stages</option>
          {(["NEW", "INTERESTED", "QUOTATION_SENT", "BOOKING_CONFIRMED", "LOST"] as const).map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s] ?? s}
            </option>
          ))}
        </select>
        <select
          value={heat}
          onChange={(e) => {
            setActivePreset("");
            setPage(0);
            setHeat(e.target.value);
          }}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value="">All heat</option>
          <option value="HOT">Hot</option>
          <option value="WARM">Warm</option>
          <option value="COLD">Cold</option>
        </select>
        <select
          value={source}
          onChange={(e) => {
            setActivePreset("");
            setPage(0);
            setSource(e.target.value);
          }}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value="">All sources</option>
          {Object.entries(SOURCE_LABEL).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={quietDays}
          onChange={(e) => {
            setActivePreset("");
            setPage(0);
            setQuietDays(Number(e.target.value));
          }}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value={0}>Any touch time</option>
          <option value={3}>Quiet 3+ days</option>
          <option value={7}>Quiet 7+ days</option>
          <option value={14}>Quiet 14+ days</option>
        </select>
        <label className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={eligibleOnly}
            onChange={(e) => {
              setPage(0);
              setEligibleOnly(e.target.checked);
            }}
          />
          Eligible only
        </label>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {selected.size > 0
            ? `${selected.size} selected · ${selectedEligible.length} eligible on this page`
            : `${total} numbers in segment`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={selectEligibleOnPage}
            disabled={rows.every((r) => !r.eligible)}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Select eligible on page
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            disabled={selected.size === 0}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-600 disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={selectedEligible.length === 0}
            onClick={() => setShowBulkEmail(true)}
            className="rounded-md border border-sky-600 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-40"
          >
            Bulk Email ({selectedEligible.length})
          </button>
          <button
            type="button"
            disabled={selectedEligible.length === 0}
            onClick={() => setShowBulkWa(true)}
            className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            Bulk WhatsApp ({selectedEligible.length})
          </button>
        </div>
      </div>

      {flash && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{flash}</p>}
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-400">Loading numbers…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white py-12 text-center text-sm text-slate-400">
          No WhatsApp numbers match this segment. Adjust filters or turn off “Eligible only”.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-3 py-3" />
                <th className="px-3 py-3">Guest</th>
                <th className="px-3 py-3">WhatsApp</th>
                <th className="px-3 py-3">Stage &amp; Heat</th>
                <th className="px-3 py-3">Source &amp; Trek</th>
                <th className="px-3 py-3">Ready</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.leadId} className="hover:bg-slate-50">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(row.leadId)}
                      disabled={!row.eligible}
                      onChange={() => toggle(row.leadId)}
                      aria-label={`Select ${row.customerName}`}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <Link href={`/leads/${row.leadId}`} className="font-medium text-slate-900 hover:text-sky-700">
                      {row.customerName}
                    </Link>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-slate-700">{row.mobile}</td>
                  <td className="px-3 py-3 text-xs text-slate-600">
                    {STAGE_LABEL[row.status] ?? row.status}
                    <span className="text-slate-400"> · {row.heat}</span>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600">
                    <div>{row.destination || "No trek"}</div>
                    <div className="text-[11px] text-slate-400">{SOURCE_LABEL[row.source] || row.source}</div>
                  </td>
                  <td className="px-3 py-3">
                    {row.eligible ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                        Ready
                      </span>
                    ) : (
                      <span
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500"
                        title={row.ineligibleReason || undefined}
                      >
                        {row.ineligibleReason || "Not ready"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {page + 1} of {pageCount}
          </span>
          <button
            type="button"
            disabled={page + 1 >= pageCount}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {/* Campaign Monitor */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">WhatsApp Broadcast Campaigns</h2>
            <p className="text-xs text-slate-500">Live delivery progress, recipient status breakdown, and cancellation.</p>
          </div>
          <Link href="/messages" className="text-xs font-semibold text-sky-700 hover:underline">
            Open Inbox &amp; Email Campaigns →
          </Link>
        </div>
        {campaigns.length === 0 ? (
          <p className="text-sm text-slate-400">No campaigns yet. Select numbers above and queue a bulk send.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {campaigns.slice(0, 10).map((c) => {
              const done = c.sentCount + c.failedCount + c.skippedCount;
              const pct = c.totalRecipients > 0 ? Math.round((done / c.totalRecipients) * 100) : 0;
              const canCancel = c.status === "QUEUED" || c.status === "RUNNING";
              return (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-[220px] flex-1">
                    <div className="font-medium text-slate-900">{c.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {c.templateCode} · <span className="font-semibold">{c.status}</span> · {c.sentCount} sent · {c.failedCount} failed · {c.skippedCount} skipped / {c.totalRecipients}
                    </div>
                    <div className="mt-1.5 h-1.5 w-48 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => void (inspectId === c.id ? setInspectId(null) : inspectCampaign(c.id))}
                      className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {inspectId === c.id ? "Hide recipients" : "Inspect"}
                    </button>
                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingId === c.id}
                        onClick={() => void cancelCampaign(c.id)}
                        className="rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        {cancellingId === c.id ? "Cancelling…" : "Cancel"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {inspectId && (
          <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
              <span>Recipient Delivery Breakdown</span>
              <button type="button" onClick={() => setInspectId(null)} className="text-slate-500 hover:text-slate-900">
                Close
              </button>
            </div>
            {loadingInspect ? (
              <p className="p-4 text-center text-xs text-slate-400">Loading recipients…</p>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-400">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Guest</th>
                      <th className="px-3 py-1.5 font-medium">Mobile</th>
                      <th className="px-3 py-1.5 font-medium">Status</th>
                      <th className="px-3 py-1.5 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectRows.map((r) => (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="px-3 py-1.5">
                          <Link href={`/leads/${r.leadId}`} className="font-medium text-sky-700 hover:underline">
                            {r.customerName}
                          </Link>
                        </td>
                        <td className="px-3 py-1.5 font-mono text-slate-600">{r.mobile}</td>
                        <td className="px-3 py-1.5 font-semibold text-slate-700">{r.status}</td>
                        <td className="px-3 py-1.5 text-slate-500">{r.errorMessage || r.skipReason || r.providerRef || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {showBulkWa && (
        <BulkWhatsAppCampaignModal
          leadIds={selectedEligible.map((r) => r.leadId)}
          leads={selectedEligible.map(asLeadHint)}
          onClose={() => setShowBulkWa(false)}
          onLaunched={(campaign) => {
            setShowBulkWa(false);
            setSelected(new Set());
            setFlash(`Queued “${campaign.name}” — ${campaign.totalRecipients} recipients.`);
            void load();
          }}
        />
      )}
      {showBulkEmail && (
        <BulkEmailCampaignModal
          leadIds={selectedEligible.map((r) => r.leadId)}
          leads={selectedEligible.map(asLeadHint)}
          onClose={() => setShowBulkEmail(false)}
          onLaunched={(campaign) => {
            setShowBulkEmail(false);
            setSelected(new Set());
            setFlash(`Queued Email “${campaign.name}” — ${campaign.totalRecipients} recipients.`);
          }}
        />
      )}
    </div>
  );
}
