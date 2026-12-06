"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  formatApiError,
  type CampaignLeadRow,
  type LandingPageRow,
  type LandingPagesReport,
} from "@/lib/api";
import { SOURCE_LABEL, STAGE_LABEL } from "@/lib/leadUi";

const UNMATCHED = "__unmatched";

function money(val?: number | null) {
  if (!val) return "₹0";
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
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

export function LandingPagesDesk() {
  const [range, setRange] = useState("all");
  const [report, setReport] = useState<LandingPagesReport | null>(null);
  const [query, setQuery] = useState("");
  const [viewFilter, setViewFilter] = useState<"all" | "with_enquiries" | "needs_work" | "live">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [drillLeads, setDrillLeads] = useState<CampaignLeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingDrill, setLoadingDrill] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getLandingPagesReport({ range })
      .then(setReport)
      .catch((err) => setError(formatApiError(err, "Could not load landing pages")))
      .finally(() => setLoading(false));
  }, [range]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  useEffect(() => {
    if (!selected) {
      setDrillLeads([]);
      return;
    }
    setLoadingDrill(true);
    api
      .getLandingPageLeads(selected, { range, limit: 100 })
      .then(setDrillLeads)
      .catch((err) => setError(formatApiError(err, "Could not load landing page enquiries")))
      .finally(() => setLoadingDrill(false));
  }, [selected, range]);

  const filteredPages = useMemo(() => {
    const list = report?.pages ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.slug.toLowerCase().includes(q)) return false;
      if (viewFilter === "with_enquiries" && p.enquiries === 0) return false;
      if (viewFilter === "needs_work" && p.readinessScore >= 80) return false;
      if (viewFilter === "live" && !p.active) return false;
      return true;
    });
  }, [report, query, viewFilter]);

  const summary = report?.summary;
  const selectedPage = report?.pages.find((p) => p.tripId === selected);

  function copyUtm(trip: LandingPageRow) {
    const url = `https://www.triponhimalaya.com/treks/${encodeURIComponent(trip.slug)}?utm_source=landing_page&utm_medium=organic&utm_campaign=${encodeURIComponent(trip.slug)}`;
    void navigator.clipboard.writeText(url);
    setCopiedId(trip.tripId);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="space-y-4">
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Every published trek is a landing page. Combines Storefront, Website, and tagged landing-page enquiries with SEO/content readiness and confirmed revenue.
        </p>
        <div className="flex gap-1.5">
          {[
            { id: "all", label: "All time" },
            { id: "7d", label: "7d" },
            { id: "30d", label: "30d" },
            { id: "90d", label: "90d" },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                range === r.id ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Live &amp; SEO Ready</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {summary ? `${summary.livePages}/${summary.totalPages}` : "—"}
          </div>
          <div className="text-xs text-slate-500">
            {summary ? `${summary.seoReadyPages} with SEO title+desc` : ""}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Page Enquiries</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {summary?.totalEnquiries ?? 0}
          </div>
          <div className="text-xs text-slate-500">
            {summary ? `${summary.openEnquiries} open · ${summary.quotedEnquiries} quoted` : "Storefront + Website"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Booked &amp; Win %</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {summary?.bookedEnquiries ?? 0}{" "}
            <span className="text-sm font-normal text-slate-500">({summary?.conversionRate ?? 0}%)</span>
          </div>
          <div className="text-xs text-slate-500">Full website + storefront book</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Page Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {money(summary?.bookedRevenue)}
          </div>
          <div className="text-xs text-slate-500">Confirmed trek bookings</div>
        </div>
        <button
          type="button"
          onClick={() => setSelected(selected === UNMATCHED ? null : UNMATCHED)}
          className={`rounded-xl border px-4 py-3 text-left transition ${
            selected === UNMATCHED ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white"
          }`}
        >
          <div className={`text-[11px] font-medium uppercase tracking-wide ${selected === UNMATCHED ? "text-slate-300" : "text-slate-400"}`}>
            Unmatched Forms
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {summary?.unmatchedEnquiries ?? 0}
          </div>
          <div className={`text-xs ${selected === UNMATCHED ? "text-slate-300" : "text-slate-500"}`}>
            Click to inspect &amp; map trek
          </div>
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a trek or slug…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        {(
          [
            ["all", "All treks"],
            ["with_enquiries", "With enquiries"],
            ["needs_work", "Needs SEO / readiness"],
            ["live", "Live only"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setViewFilter(k)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              viewFilter === k ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Pages Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-3 py-2 font-medium">Trek Landing Page</th>
                <th className="px-3 py-2 font-medium">Page Readiness</th>
                <th className="px-3 py-2 text-right font-medium">Enquiries</th>
                <th className="px-3 py-2 text-right font-medium">Quoted</th>
                <th className="px-3 py-2 text-right font-medium">Booked</th>
                <th className="px-3 py-2 text-right font-medium">Conv %</th>
                <th className="px-3 py-2 text-right font-medium">Revenue</th>
                <th className="px-3 py-2 font-medium">Next</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-slate-400">
                    Loading landing pages…
                  </td>
                </tr>
              ) : filteredPages.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-sm text-slate-500">
                    No trek landing pages match that filter.
                  </td>
                </tr>
              ) : (
                filteredPages.map((p) => {
                  const isSelected = selected === p.tripId;
                  return (
                    <tr
                      key={p.tripId}
                      className={`border-t border-slate-100 hover:bg-slate-50 ${isSelected ? "bg-sky-50/70" : ""}`}
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelected(isSelected ? null : p.tripId)}
                          className="text-left"
                        >
                          <div className="font-medium text-slate-900">{p.name}</div>
                          <div className="text-xs text-slate-400">
                            /{p.slug} · {p.durationDays}d · {money(p.baseCost)}
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full ${
                                p.readinessScore >= 80
                                  ? "bg-emerald-600"
                                  : p.readinessScore >= 50
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                              }`}
                              style={{ width: `${p.readinessScore}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold tabular-nums text-slate-700">
                            {p.readinessScore}%
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                          <span className={`rounded px-1.5 py-0.5 ${p.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                            {p.active ? "Live" : "Draft"}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 ${p.hasCoverImage ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
                            {p.hasCoverImage ? "Cover" : "No cover"}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 ${p.hasMetaTitle && p.hasMetaDescription ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
                            {p.hasMetaTitle && p.hasMetaDescription ? "SEO OK" : "Fix SEO"}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 ${p.upcomingBatches > 0 ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-500"}`}>
                            {p.upcomingBatches} batches
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <div className="font-medium text-slate-900">{p.enquiries}</div>
                        {p.open > 0 && <div className="text-[11px] text-amber-700">{p.open} open</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{p.quoted}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium text-emerald-700">{p.booked}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {p.enquiries > 0 ? `${p.conversionRate}%` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-900">{money(p.bookedRevenue)}</td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelected(isSelected ? null : p.tripId)}
                            className="font-medium text-sky-700 hover:underline"
                          >
                            {p.enquiries > 0 ? `Enquiries (${p.enquiries})` : "Inspect"}
                          </button>
                          {(!p.hasMetaTitle || !p.hasMetaDescription) && (
                            <Link href={`/trips/seo?tripId=${p.tripId}`} className="font-medium text-amber-700 hover:underline">
                              SEO
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => copyUtm(p)}
                            className="text-slate-500 hover:text-slate-900"
                          >
                            {copiedId === p.tripId ? "Copied" : "Copy URL"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Drill-down enquiries */}
      {selected && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-sm">
            <div>
              <span className="font-semibold text-slate-900">
                {selected === UNMATCHED ? "Unmatched Destination Enquiries" : selectedPage?.name || "Trek Enquiries"}
              </span>
              <span className="ml-2 text-xs text-slate-500">({drillLeads.length} rows)</span>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Enquiry</th>
                  <th className="px-3 py-2 font-medium">Source &amp; UTM</th>
                  <th className="px-3 py-2 font-medium">Stage</th>
                  <th className="px-3 py-2 font-medium">Owner</th>
                  <th className="px-3 py-2 font-medium">Next</th>
                </tr>
              </thead>
              <tbody>
                {loadingDrill ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                      Loading enquiries…
                    </td>
                  </tr>
                ) : drillLeads.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-500">
                      No enquiries recorded for this trek page yet.
                    </td>
                  </tr>
                ) : (
                  drillLeads.map((lead) => {
                    const step = nextStep(lead);
                    return (
                      <tr key={lead.id} className="border-t border-slate-100">
                        <td className="px-3 py-2">
                          <Link href={`/leads/${lead.id}`} className="font-medium text-slate-900 hover:text-sky-700">
                            {lead.customerName}
                          </Link>
                          <div className="text-xs text-slate-400">
                            {lead.destination || "No destination"} · {lead.mobileNumber}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          <div>{SOURCE_LABEL[lead.source] || lead.source}</div>
                          {(lead.utmCampaign || lead.landingPage) && (
                            <div className="text-[11px] text-slate-400">
                              {lead.utmCampaign || lead.landingPage}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-700">
                          {STAGE_LABEL[lead.status] || lead.status}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">{lead.ownerName || "Unassigned"}</td>
                        <td className="px-3 py-2 text-xs">
                          <Link href={step.href} className="font-medium text-sky-700 hover:underline">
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
        </section>
      )}
    </div>
  );
}
