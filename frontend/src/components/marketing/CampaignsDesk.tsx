"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BulkEmailCampaignModal } from "@/components/lead/BulkEmailCampaignModal";
import { BulkWhatsAppCampaignModal } from "@/components/lead/BulkWhatsAppCampaignModal";
import { MetaCampaignsPanel } from "@/components/marketing/MetaCampaignsPanel";
import {
  api,
  formatApiError,
  type CampaignAttributionRow,
  type CampaignLeadRow,
  type Lead,
  type MarketingChannelRow,
  type MarketingOverview,
  type MetaDiagnostics,
} from "@/lib/api";
import { SOURCE_LABEL, STAGE_LABEL } from "@/lib/leadUi";

const PAID = ["GOOGLE_ADS", "FACEBOOK_ADS", "INSTAGRAM"] as const;
const RANGES = [
  { id: "all", label: "All time" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "this_month", label: "This month" },
] as const;

function money(val?: number | null) {
  if (!val) return "₹0";
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}

function fmtSpeed(mins?: number | null) {
  if (mins == null) return "—";
  if (mins < 60) return `${Math.round(mins)}m`;
  if (mins < 1440) return `${(mins / 60).toFixed(1)}h`;
  return `${Math.round(mins / 1440)}d`;
}

function nextStep(lead: CampaignLeadRow): { label: string; href: string } {
  if (lead.status === "BOOKING_CONFIRMED") return { label: "Open booking", href: "/bookings" };
  if (lead.status === "QUOTATION_SENT" || lead.status === "INTERESTED") {
    return { label: "Open deal", href: `/deals?leadId=${lead.id}` };
  }
  if (lead.status === "LOST") return { label: "Review lead", href: `/leads/${lead.id}` };
  if (lead.tripId) return { label: "Quote this trek", href: `/bookings?leadId=${lead.id}` };
  return { label: "Attach trek & quote", href: `/leads/${lead.id}` };
}

function asLeadStub(row: CampaignLeadRow): Lead {
  return {
    id: row.id,
    customerName: row.customerName,
    mobileNumber: row.mobileNumber,
    whatsappNumber: row.whatsappNumber ?? row.mobileNumber,
    email: row.email ?? undefined,
    destination: row.destination ?? undefined,
    status: row.status as Lead["status"],
    heat: row.heat as Lead["heat"],
    source: row.source as Lead["source"],
    consentGiven: row.consentGiven,
  } as Lead;
}

function emptyChannel(source: string): MarketingChannelRow {
  return {
    source,
    leads: 0,
    open: 0,
    contacted: 0,
    interested: 0,
    quoted: 0,
    booked: 0,
    lost: 0,
    conversionRate: 0,
    contactedRate: 0,
    pipelineValue: 0,
    bookedRevenue: 0,
    collectedRevenue: 0,
    avgResponseMinutes: null,
  };
}

export function CampaignsDesk() {
  const [range, setRange] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [overview, setOverview] = useState<MarketingOverview | null>(null);
  const [meta, setMeta] = useState<MetaDiagnostics | null>(null);

  const [selectedSource, setSelectedSource] = useState<string>("");
  const [selectedCampaign, setSelectedCampaign] = useState<string>("");
  const [stageFilter, setStageFilter] = useState<string>("");
  const [heatFilter, setHeatFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const [leads, setLeads] = useState<CampaignLeadRow[]>([]);
  const [totalLeads, setTotalLeads] = useState(0);
  const [page, setPage] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkWa, setShowBulkWa] = useState(false);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const windowParams = useMemo(() => {
    if (fromDate || toDate) {
      return { from: fromDate || undefined, to: toDate || undefined };
    }
    return { range };
  }, [range, fromDate, toDate]);

  const loadOverview = useCallback(() => {
    setLoadingOverview(true);
    setError(null);
    Promise.all([
      api.getMarketingOverview(windowParams),
      api.getMetaDiagnostics().catch(() => null),
    ])
      .then(([data, diag]) => {
        setOverview(data);
        setMeta(diag);
      })
      .catch((err) => setError(formatApiError(err, "Could not load marketing overview")))
      .finally(() => setLoadingOverview(false));
  }, [windowParams]);

  const loadLeads = useCallback(() => {
    setLoadingLeads(true);
    api
      .getCampaignLeads({
        ...windowParams,
        source: selectedSource || undefined,
        campaignKey: selectedCampaign || undefined,
        status: stageFilter || undefined,
        heat: heatFilter || undefined,
        search: search.trim() || undefined,
        page,
        size: 25,
      })
      .then((res) => {
        setLeads(res.content);
        setTotalLeads(res.totalElements);
      })
      .catch((err) => setError(formatApiError(err, "Could not load campaign leads")))
      .finally(() => setLoadingLeads(false));
  }, [windowParams, selectedSource, selectedCampaign, stageFilter, heatFilter, search, page]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [selectedSource, selectedCampaign, stageFilter, heatFilter, search, page, windowParams]);

  const channels = useMemo(() => {
    const list = overview?.channels ?? [];
    const bySource = new Map(list.map((c) => [c.source, c]));
    const paid = PAID.map((src) => bySource.get(src) ?? emptyChannel(src));
    const rest = list.filter((c) => !PAID.includes(c.source as (typeof PAID)[number]) && c.leads > 0);
    return [...paid, ...rest];
  }, [overview]);

  const filteredCampaigns = useMemo(() => {
    const rows = overview?.campaigns ?? [];
    return selectedSource ? rows.filter((c) => c.source === selectedSource) : rows;
  }, [overview, selectedSource]);

  const metaPlusIgLeads = useMemo(
    () =>
      (overview?.channels ?? [])
        .filter((c) => c.source === "FACEBOOK_ADS" || c.source === "INSTAGRAM")
        .reduce((sum, c) => sum + c.leads, 0),
    [overview],
  );

  const pageCount = Math.max(1, Math.ceil(totalLeads / 25));
  const dailyMax = Math.max(1, ...(overview?.daily.map((d) => d.leads) ?? [1]));

  const selectedLeadRows = useMemo(
    () => leads.filter((l) => selectedIds.has(l.id)),
    [leads, selectedIds],
  );

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCsv() {
    const headers = [
      "Customer",
      "Mobile",
      "Email",
      "Channel",
      "Stage",
      "Heat",
      "Trek",
      "Owner",
      "Calls",
      "UTM Campaign",
      "UTM Source",
      "Meta Campaign ID",
      "Meta Form ID",
      "Booked Revenue",
      "Created At",
    ];
    const sourceRows = selectedLeadRows.length > 0 ? selectedLeadRows : leads;
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return `"${s.replaceAll('"', '""')}"`;
    };
    const csv = [
      headers.join(","),
      ...sourceRows.map((r) =>
        [
          r.customerName,
          r.mobileNumber,
          r.email ?? "",
          r.source,
          r.status,
          r.heat,
          r.destination ?? "",
          r.ownerName ?? "",
          r.callCount,
          r.utmCampaign ?? "",
          r.utmSource ?? "",
          r.metaCampaignId ?? "",
          r.metaFormId ?? "",
          r.bookedRevenue ?? 0,
          r.createdAt,
        ]
          .map(esc)
          .join(","),
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `toh-marketing-leads-${selectedSource || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const top = overview?.topline;

  return (
    <div className="space-y-5">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {flash && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{flash}</p>}

      {/* Filter & date bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setFromDate("");
                setToDate("");
                setRange(r.id);
                setPage(0);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                !fromDate && !toDate && range === r.id
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
            className="rounded-md border border-slate-300 px-2 py-1"
            aria-label="From date"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(0);
            }}
            className="rounded-md border border-slate-300 px-2 py-1"
            aria-label="To date"
          />
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadLeads();
            }}
            className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={leads.length === 0}
            className="rounded-md bg-slate-900 px-2.5 py-1 font-medium text-white disabled:opacity-40"
          >
            Export CSV {selectedLeadRows.length > 0 ? `(${selectedLeadRows.length})` : ""}
          </button>
        </div>
      </div>

      {/* Executive Topline KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Enquiries</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {loadingOverview ? "—" : top?.leads ?? 0}
          </div>
          <div className="text-xs text-slate-500">
            {top ? `${top.contacted} contacted (${top.contactedRate}%)` : "Across all channels"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Avg Speed-to-Lead</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {loadingOverview ? "—" : fmtSpeed(top?.avgResponseMinutes)}
          </div>
          <div className="text-xs text-slate-500">First call / contact latency</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Open Pipeline</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {loadingOverview ? "—" : money(top?.pipelineValue)}
          </div>
          <div className="text-xs text-slate-500">
            {top ? `${top.open} open · ${top.quoted} quoted` : "Active deals + budgets"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Confirmed Bookings</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {loadingOverview ? "—" : top?.booked ?? 0}
          </div>
          <div className="text-xs text-slate-500">
            {top ? `${top.conversionRate}% enquiry → booking` : "Conversion rate"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Attributed Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {loadingOverview ? "—" : money(top?.bookedRevenue)}
          </div>
          <div className="text-xs text-slate-500">
            {top ? `${money(top.collectedRevenue)} collected` : "Confirmed bookings"}
          </div>
        </div>
      </div>

      {/* Paid channel spotlight cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {PAID.map((source) => {
          const row = channels.find((c) => c.source === source) ?? emptyChannel(source);
          const active = selectedSource === source;
          return (
            <button
              key={source}
              type="button"
              onClick={() => {
                setSelectedSource(active ? "" : source);
                setSelectedCampaign("");
                setPage(0);
              }}
              className={`rounded-xl border px-4 py-3 text-left transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-medium uppercase tracking-wide ${
                    active ? "text-slate-300" : "text-slate-400"
                  }`}
                >
                  {SOURCE_LABEL[source] || source}
                </span>
                <span className={`text-xs font-medium ${active ? "text-emerald-300" : "text-emerald-700"}`}>
                  {row.leads > 0 ? `${row.conversionRate}% won` : ""}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-semibold tabular-nums">{row.leads}</span>
                <span className={`text-xs font-semibold tabular-nums ${active ? "text-slate-200" : "text-slate-700"}`}>
                  {money(row.bookedRevenue)}
                </span>
              </div>
              <div className={`mt-0.5 text-xs ${active ? "text-slate-300" : "text-slate-500"}`}>
                {row.leads === 0
                  ? "No enquiries in window"
                  : `${row.open} open · ${row.quoted} quoted · ${row.booked} booked · ${fmtSpeed(row.avgResponseMinutes)} resp`}
              </div>
            </button>
          );
        })}
      </div>

      {/* All-channel filter pills + daily trend */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-slate-900">Channel attribution scorecard</h2>
            {selectedSource && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSource("");
                  setSelectedCampaign("");
                  setPage(0);
                }}
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                Show all channels
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Channel</th>
                  <th className="px-2 py-2 text-right font-medium">Leads</th>
                  <th className="px-2 py-2 text-right font-medium">Contacted</th>
                  <th className="px-2 py-2 text-right font-medium">Quoted</th>
                  <th className="px-2 py-2 text-right font-medium">Booked</th>
                  <th className="px-2 py-2 text-right font-medium">Win %</th>
                  <th className="px-2 py-2 text-right font-medium">Speed</th>
                  <th className="px-3 py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((c) => {
                  const isSel = selectedSource === c.source;
                  return (
                    <tr
                      key={c.source}
                      onClick={() => {
                        setSelectedSource(isSel ? "" : c.source);
                        setSelectedCampaign("");
                        setPage(0);
                      }}
                      className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${
                        isSel ? "bg-sky-50/70 font-medium" : ""
                      }`}
                    >
                      <td className="px-3 py-2 text-slate-900">{SOURCE_LABEL[c.source] || c.source}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.leads}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">
                        {c.leads > 0 ? `${c.contactedRate}%` : "—"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">{c.quoted}</td>
                      <td className="px-2 py-2 text-right tabular-nums font-medium text-emerald-700">{c.booked}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.leads > 0 ? `${c.conversionRate}%` : "—"}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-500">{fmtSpeed(c.avgResponseMinutes)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-900">{money(c.bookedRevenue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Daily enquiry velocity</h2>
            <p className="text-xs text-slate-500">Enquiries captured per day (IST)</p>
          </div>
          {overview && overview.daily.length > 0 ? (
            <div className="mt-3 flex h-32 items-end gap-1">
              {overview.daily.slice(-30).map((d) => {
                const h = Math.max(4, Math.round((d.leads / dailyMax) * 100));
                return (
                  <div
                    key={d.day}
                    title={`${d.day}: ${d.leads} leads, ${d.booked} booked`}
                    className="group relative flex flex-1 flex-col items-center justify-end"
                  >
                    <div
                      className="w-full rounded-t bg-slate-800 transition group-hover:bg-sky-600"
                      style={{ height: `${h}%` }}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-400">No daily enquiries in range.</p>
          )}
          <div className="mt-2 flex justify-between text-[11px] text-slate-400">
            <span>{overview?.daily[0]?.day ?? ""}</span>
            <span>{overview?.daily[overview.daily.length - 1]?.day ?? ""}</span>
          </div>
        </section>
      </div>

      {/* Campaign / UTM / Meta Form breakdown */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Campaign, UTM &amp; Instant Form Attribution</h2>
            <p className="text-xs text-slate-500">
              Click any campaign or form tag to filter the lead desk below.
            </p>
          </div>
          {selectedCampaign && (
            <button
              type="button"
              onClick={() => {
                setSelectedCampaign("");
                setPage(0);
              }}
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              Clear campaign filter ({selectedCampaign})
            </button>
          )}
        </div>
        {filteredCampaigns.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">
            No tagged campaigns in this filter. Tag public URLs with <code className="text-xs">utm_campaign</code> on{" "}
            <Link href="/ad-channels" className="font-medium text-sky-700 hover:underline">
              Ad Channels
            </Link>{" "}
            or capture Meta Instant Forms.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Campaign / Form</th>
                  <th className="px-2 py-2 font-medium">Channel</th>
                  <th className="px-2 py-2 font-medium">UTM Source / Medium</th>
                  <th className="px-2 py-2 text-right font-medium">Leads</th>
                  <th className="px-2 py-2 text-right font-medium">Open</th>
                  <th className="px-2 py-2 text-right font-medium">Quoted</th>
                  <th className="px-2 py-2 text-right font-medium">Booked</th>
                  <th className="px-2 py-2 text-right font-medium">Win %</th>
                  <th className="px-3 py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.slice(0, 15).map((c: CampaignAttributionRow) => {
                  const active = selectedCampaign === c.campaignKey && (!selectedSource || selectedSource === c.source);
                  return (
                    <tr
                      key={`${c.source}:${c.campaignKey}`}
                      onClick={() => {
                        if (active) {
                          setSelectedCampaign("");
                        } else {
                          setSelectedSource(c.source);
                          setSelectedCampaign(c.campaignKey);
                        }
                        setPage(0);
                      }}
                      className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${
                        active ? "bg-sky-50/70 font-medium" : ""
                      }`}
                    >
                      <td className="px-3 py-2 text-slate-900">
                        <span className={c.campaignKey === "UNTAGGED" ? "text-slate-500" : "font-medium"}>
                          {c.campaignKey === "UNTAGGED" ? "Untagged / Direct" : c.campaignKey}
                        </span>
                        {c.metaFormId && c.campaignKey !== c.metaFormId && (
                          <span className="ml-2 text-[10px] font-mono text-slate-400">form:{c.metaFormId}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-slate-600">{SOURCE_LABEL[c.source] || c.source}</td>
                      <td className="px-2 py-2 text-slate-500">
                        {[c.utmSource, c.utmMedium].filter(Boolean).join(" / ") || "—"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.leads}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.open}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.quoted}</td>
                      <td className="px-2 py-2 text-right tabular-nums font-medium text-emerald-700">{c.booked}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.conversionRate}%</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-900">{money(c.bookedRevenue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Attributed Lead Desk */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {selectedSource ? SOURCE_LABEL[selectedSource] || selectedSource : "All Marketing Enquiries"}
              {selectedCampaign ? ` · ${selectedCampaign}` : ""}
            </h2>
            <p className="text-xs text-slate-500">
              {totalLeads} enquiries · select rows to launch WhatsApp or Email broadcasts
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedLeadRows.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowBulkWa(true)}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Bulk WhatsApp ({selectedLeadRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkEmail(true)}
                  className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Bulk Email ({selectedLeadRows.length})
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2">
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder="Search name, phone, trek, UTM…"
            className="min-w-[180px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
          />
          <select
            value={selectedSource}
            onChange={(e) => {
              setSelectedSource(e.target.value);
              setPage(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            <option value="">All channels</option>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setPage(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            <option value="">All stages</option>
            {(["NEW", "INTERESTED", "QUOTATION_SENT", "BOOKING_CONFIRMED", "LOST"] as const).map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s] || s}
              </option>
            ))}
          </select>
          <select
            value={heatFilter}
            onChange={(e) => {
              setHeatFilter(e.target.value);
              setPage(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            <option value="">All heat</option>
            <option value="HOT">Hot</option>
            <option value="WARM">Warm</option>
            <option value="COLD">Cold</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="w-8 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={leads.length > 0 && leads.every((l) => selectedIds.has(l.id))}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(new Set(leads.map((l) => l.id)));
                      else setSelectedIds(new Set());
                    }}
                    aria-label="Select all on page"
                  />
                </th>
                <th className="px-3 py-2 font-medium">Enquiry</th>
                <th className="px-3 py-2 font-medium">Trek &amp; Attribution</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="px-3 py-2 font-medium">Owner &amp; Touch</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                <th className="px-3 py-2 font-medium">Next</th>
              </tr>
            </thead>
            <tbody>
              {loadingLeads ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Loading enquiries…
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">
                    No enquiries match these filters. Record a lead on{" "}
                    <Link href="/leads" className="font-medium text-sky-700 hover:underline">
                      Leads
                    </Link>{" "}
                    or check{" "}
                    <Link href="/forms" className="font-medium text-sky-700 hover:underline">
                      Forms &amp; Lead Capture
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                leads.map((lead) => {
                  const step = nextStep(lead);
                  const attr = lead.utmCampaign || lead.metaCampaignId || lead.metaFormId || lead.landingPage;
                  return (
                    <tr key={lead.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(lead.id)}
                          onChange={() => toggleRow(lead.id)}
                          aria-label={`Select ${lead.customerName}`}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Link href={`/leads/${lead.id}`} className="font-medium text-slate-900 hover:text-sky-700">
                          {lead.customerName}
                        </Link>
                        <div className="text-xs text-slate-400">
                          {lead.mobileNumber}
                          {lead.email ? ` · ${lead.email}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-medium text-slate-700">
                          {lead.destination || "No trek attached"}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[10px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                            {SOURCE_LABEL[lead.source] || lead.source}
                          </span>
                          {attr && (
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">
                              {attr}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <div className="font-medium text-slate-700">
                          {STAGE_LABEL[lead.status] || lead.status}
                        </div>
                        <div className="text-[11px] text-slate-400">{lead.heat}</div>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">
                        <div>{lead.ownerName || "Unassigned"}</div>
                        <div className="text-[11px] text-slate-400">
                          {lead.callCount} call{lead.callCount === 1 ? "" : "s"}
                          {lead.lastContactedAt
                            ? ` · last ${new Date(lead.lastContactedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                            : " · not called yet"}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right text-xs tabular-nums">
                        {lead.bookedRevenue && lead.bookedRevenue > 0 ? (
                          <div>
                            <div className="font-semibold text-emerald-700">{money(lead.bookedRevenue)}</div>
                            {lead.bookingRef && <div className="text-[10px] text-slate-400">{lead.bookingRef}</div>}
                          </div>
                        ) : lead.budget ? (
                          <span className="text-slate-600">{money(lead.budget)} est.</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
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
          <span>
            Page {page + 1} of {pageCount} · {totalLeads} enquiries
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
              className="rounded border border-slate-200 px-2 py-0.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pageCount - 1}
              onClick={() => setPage(page + 1)}
              className="rounded border border-slate-200 px-2 py-0.5 disabled:opacity-40"
            >
              Next
            </button>
          </span>
        </div>
      </section>

      {meta?.capabilities?.adsEnabled && meta.status === "OK" ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Live Meta Ad Account &amp; Spend Insights</h2>
          <MetaCampaignsPanel metaLeadCount={metaPlusIgLeads} />
        </section>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
          {meta?.config.accessTokenSet
            ? `Meta Ads spend insights are waiting on permission: ${(meta.capabilities?.missingForAds || ["ads_read"]).join(", ")}.`
            : "Connect META_ACCESS_TOKEN on the server for live ad spend, CPC, CTR, and Cost-per-Lead metrics."}
        </div>
      )}

      {showBulkWa && (
        <BulkWhatsAppCampaignModal
          leadIds={selectedLeadRows.map((r) => r.id)}
          leads={selectedLeadRows.map(asLeadStub)}
          onClose={() => setShowBulkWa(false)}
          onLaunched={(campaign) => {
            setShowBulkWa(false);
            setSelectedIds(new Set());
            setFlash(`Queued WhatsApp "${campaign.name}" — ${campaign.totalRecipients} recipients.`);
          }}
        />
      )}
      {showBulkEmail && (
        <BulkEmailCampaignModal
          leadIds={selectedLeadRows.map((r) => r.id)}
          leads={selectedLeadRows.map(asLeadStub)}
          onClose={() => setShowBulkEmail(false)}
          onLaunched={(campaign) => {
            setShowBulkEmail(false);
            setSelectedIds(new Set());
            setFlash(`Queued Email "${campaign.name}" — ${campaign.totalRecipients} recipients.`);
          }}
        />
      )}
    </div>
  );
}
