"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, formatApiError, type MarketingOverview } from "@/lib/api";
import { SOURCE_LABEL } from "@/lib/leadUi";
import { MANAGERS } from "@/lib/rbac";
import { AdminPage } from "@/components/AdminPage";

function pct(booked: number, total: number) {
  if (!total) return "—";
  return `${Math.round((booked / total) * 1000) / 10}%`;
}

function money(val?: number | null) {
  if (!val) return "₹0";
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}

export default function MarketingPage() {
  const [range, setRange] = useState("all");
  const [overview, setOverview] = useState<MarketingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMarketingOverview({ range })
      .then(setOverview)
      .catch((e: unknown) => setError(formatApiError(e, "Could not load marketing report")));
  }, [range]);

  const top = overview?.topline;
  const rows = overview?.channels ?? [];

  return (
    <AdminPage
      title="Marketing report"
      subtitle="Channel ROI, pipeline value, speed-to-lead, and confirmed trek revenue."
      allowedRoles={MANAGERS}
    >
      {error && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all", label: "All time" },
            { id: "7d", label: "7 days" },
            { id: "30d", label: "30 days" },
            { id: "90d", label: "90 days" },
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
        <Link href="/campaigns" className="text-xs font-semibold text-sky-700 hover:underline">
          Open full Campaigns Studio →
        </Link>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Leads</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{top?.leads ?? 0}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Bookings</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{top?.booked ?? 0}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Lead → Booking</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {top ? `${top.conversionRate}%` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Booked Revenue</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{money(top?.bookedRevenue)}</div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-4 py-3 text-left">Source</th>
              <th className="px-3 py-3 text-right">Leads</th>
              <th className="px-3 py-3 text-right">Contacted %</th>
              <th className="px-3 py-3 text-right">Quoted</th>
              <th className="px-3 py-3 text-right">Bookings</th>
              <th className="px-3 py-3 text-right">Win %</th>
              <th className="px-4 py-3 text-right">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.source} className="border-t border-slate-100">
                <td className="px-4 py-3 font-medium text-slate-900">
                  {SOURCE_LABEL[row.source] ?? row.source}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{row.leads}</td>
                <td className="px-3 py-3 text-right tabular-nums text-slate-600">{row.contactedRate}%</td>
                <td className="px-3 py-3 text-right tabular-nums">{row.quoted}</td>
                <td className="px-3 py-3 text-right tabular-nums font-medium text-emerald-700">{row.booked}</td>
                <td className="px-3 py-3 text-right tabular-nums">{pct(row.booked, row.leads)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{money(row.bookedRevenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-sm text-slate-500">
        Open{" "}
        <Link href="/campaigns" className="font-medium text-slate-800 underline">
          Campaigns
        </Link>{" "}
        for UTM breakdown &amp; live Meta spend, or{" "}
        <Link href="/reports" className="font-medium text-slate-800 underline">
          Reports
        </Link>{" "}
        for the sales funnel.
      </p>
    </AdminPage>
  );
}
