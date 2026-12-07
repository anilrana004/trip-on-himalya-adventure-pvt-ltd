"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type FinanceExpense,
  type FinanceOverview,
  type FinancePayout,
  type FinancePnL,
  type FinanceTripPnL,
} from "@/lib/api";
import { localDateIso, localMonthStartIso } from "@/lib/date";
import { FINANCE_PORTAL } from "@/lib/rbac";
import { Protected } from "@/components/Protected";
import { FinanceShell, HBar, KpiCard, Panel, inr } from "@/components/finance/FinanceShell";

type SortKey = "profit" | "revenue" | "marginPct" | "bookingCount";

function ProfitabilityView() {
  const [from, setFrom] = useState(localMonthStartIso());
  const [to, setTo] = useState(localDateIso());
  const [tripPnl, setTripPnl] = useState<FinanceTripPnL | null>(null);
  const [pnl, setPnl] = useState<FinancePnL | null>(null);
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [payouts, setPayouts] = useState<FinancePayout[]>([]);
  const [sortBy, setSortBy] = useState<SortKey>("profit");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getFinanceTripPnL(),
      api.getFinancePnL({ from, to }),
      api.getFinanceOverview({ from, to }),
      api.getFinanceExpenses({ from, to }),
      api.getFinancePayouts(),
    ])
      .then(([tp, p, ov, exp, po]) => {
        setTripPnl(tp);
        setPnl(p);
        setOverview(ov);
        setExpenses(exp);
        setPayouts(po);
      })
      .catch((e) => setError(formatApiError(e, "Could not load profitability analytics")))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => {
    reload();
  }, [reload]);

  const sortedTrips = useMemo(() => {
    const rows = [...(tripPnl?.trips ?? [])];
    rows.sort((a, b) => Number(b[sortBy]) - Number(a[sortBy]));
    return rows;
  }, [tripPnl, sortBy]);

  const totals = useMemo(() => {
    const trips = tripPnl?.trips ?? [];
    const rev = trips.reduce((s, t) => s + Number(t.revenue), 0);
    const exp = trips.reduce((s, t) => s + Number(t.expenses), 0);
    const pay = trips.reduce((s, t) => s + Number(t.payouts), 0);
    const profit = trips.reduce((s, t) => s + Number(t.profit), 0);
    const lowMargin = trips.filter((t) => Number(t.revenue) > 0 && Number(t.marginPct) < 15).length;
    return { rev, exp, pay, profit, lowMargin, margin: rev > 0 ? (profit / rev) * 100 : 0 };
  }, [tripPnl]);

  const categoryRows = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      if (e.status === "VOID") continue;
      map.set(e.category, (map.get(e.category) ?? 0) + Number(e.amount));
    }
    const entries = [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount]) => ({ name: name.replaceAll("_", " "), amount }));
    const max = Math.max(1, ...entries.map((e) => e.amount));
    return entries.map((e) => ({ ...e, max }));
  }, [expenses]);

  function exportCsv() {
    const header = ["Trek", "Bookings", "Revenue", "Expenses", "Payouts", "Net Profit", "Margin %"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = sortedTrips.map((t) => [
      t.tripName,
      t.bookingCount,
      t.revenue,
      t.expenses,
      t.payouts,
      t.profit,
      Number(t.marginPct).toFixed(2),
    ]);
    const csv = [header.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trek-profitability-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <FinanceShell
      title="Profitability & Analytics"
      subtitle="Trek-level margins, cost ratios, and period profitability across revenue, expenses, and payouts"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <span className="text-slate-400">→</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Export CSV
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard tone="accent" label="Period revenue (P&L)" value={inr(Number(pnl?.revenue ?? 0))} />
        <KpiCard tone="bad" label="Period expenses" value={inr(Number(pnl?.expenses ?? 0))} />
        <KpiCard
          tone={Number(pnl?.grossProfit ?? 0) >= 0 ? "good" : "bad"}
          label="Period net margin"
          value={inr(Number(pnl?.grossProfit ?? 0))}
          hint={`${Number(pnl?.marginPct ?? 0).toFixed(1)}%`}
        />
        <KpiCard
          tone={totals.profit >= 0 ? "good" : "bad"}
          label="Cumulative trek profit"
          value={inr(totals.profit)}
          hint={`${totals.margin.toFixed(1)}% across ${sortedTrips.length} treks`}
        />
        <KpiCard
          tone={totals.lowMargin > 0 ? "warn" : "good"}
          label="Low / negative margin treks"
          value={String(totals.lowMargin)}
          hint="Margin below 15%"
        />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Panel title="Expense Structure in Period">
          <HBar rows={categoryRows} color="sky" />
          {categoryRows.length === 0 && <p className="text-sm text-slate-400">No posted expenses in this date window.</p>}
        </Panel>
        <Panel title="Collections & Vendor Payout Summary">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Collection Rate</dt>
              <dd className="mt-1 text-lg font-bold text-slate-900">{overview?.collectionRatePct ?? 0}%</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Outstanding Receivables</dt>
              <dd className="mt-1 text-lg font-bold text-amber-700">{inr(Number(overview?.outstandingReceivables ?? 0))}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Total Vendor Payouts</dt>
              <dd className="mt-1 text-lg font-bold text-slate-900">
                {inr(payouts.filter((p) => p.status !== "VOID").reduce((s, p) => s + Number(p.amount), 0))}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Confirmed Bookings</dt>
              <dd className="mt-1 text-lg font-bold text-slate-900">{overview?.confirmedBookingCount ?? 0}</dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel
        title="Trek-by-Trek Profitability"
        action={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
          >
            <option value="profit">Sort by Net Profit ↓</option>
            <option value="revenue">Sort by Revenue ↓</option>
            <option value="marginPct">Sort by Margin % ↓</option>
            <option value="bookingCount">Sort by Bookings ↓</option>
          </select>
        }
      >
        {loading && !tripPnl ? (
          <p className="py-8 text-center text-sm text-slate-400">Calculating profitability…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3">Trek / Package</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                  <th className="px-4 py-3 text-right">Revenue</th>
                  <th className="px-4 py-3 text-right">Direct Expenses</th>
                  <th className="px-4 py-3 text-right">Vendor Payouts</th>
                  <th className="px-4 py-3 text-right">Cost Ratio</th>
                  <th className="px-4 py-3 text-right">Net Profit</th>
                  <th className="px-4 py-3 text-right">Margin</th>
                </tr>
              </thead>
              <tbody>
                {sortedTrips.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      No trek financial ledger rows yet
                    </td>
                  </tr>
                )}
                {sortedTrips.map((t) => {
                  const cost = Number(t.expenses) + Number(t.payouts);
                  const costRatio = Number(t.revenue) > 0 ? (cost / Number(t.revenue)) * 100 : 0;
                  const low = Number(t.revenue) > 0 && Number(t.marginPct) < 15;
                  return (
                    <tr key={t.tripId} className="border-b border-slate-50 hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {t.tripName}
                        {low && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Low margin
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{t.bookingCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{inr(t.revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">{inr(t.expenses)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">{inr(t.payouts)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">{costRatio.toFixed(1)}%</td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${Number(t.profit) >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                        {inr(t.profit)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{Number(t.marginPct).toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-4 text-xs">
          <Link href="/finance/pnl" className="font-semibold text-sky-700 hover:underline">
            Company P&amp;L →
          </Link>
          <Link href="/finance/budgets" className="font-semibold text-sky-700 hover:underline">
            Budgets vs Actual →
          </Link>
        </div>
      </Panel>
    </FinanceShell>
  );
}

export default function FinanceProfitabilityPage() {
  return (
    <Protected allowedRoles={FINANCE_PORTAL}>
      <ProfitabilityView />
    </Protected>
  );
}
