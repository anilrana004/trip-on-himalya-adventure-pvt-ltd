"use client";

import { useCallback, useEffect, useState } from "react";
import {
  api,
  formatApiError,
  type FinanceAging,
  type FinanceCashflow,
  type FinanceExpense,
  type FinanceInvoice,
  type FinancePayout,
  type FinancePnL,
  type FinanceTax,
  type FinanceTripPnL,
} from "@/lib/api";
import { localDateIso, localMonthStartIso } from "@/lib/date";
import { FINANCE_PORTAL } from "@/lib/rbac";
import { Protected } from "@/components/Protected";
import { FinanceShell, KpiCard, Panel, inr } from "@/components/finance/FinanceShell";

type PackKey = "pnl" | "cashflow" | "aging" | "tax" | "trips" | "invoices" | "expenses" | "payouts";

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ReportsView() {
  const [from, setFrom] = useState(localMonthStartIso());
  const [to, setTo] = useState(localDateIso());
  const [pack, setPack] = useState<PackKey>("pnl");
  const [pnl, setPnl] = useState<FinancePnL | null>(null);
  const [cashflow, setCashflow] = useState<FinanceCashflow | null>(null);
  const [aging, setAging] = useState<FinanceAging | null>(null);
  const [tax, setTax] = useState<FinanceTax | null>(null);
  const [trips, setTrips] = useState<FinanceTripPnL | null>(null);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [payouts, setPayouts] = useState<FinancePayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getFinancePnL({ from, to }),
      api.getFinanceCashflow({ from, to }),
      api.getFinanceAging(),
      api.getFinanceTax({ from, to }),
      api.getFinanceTripPnL(),
      api.getFinanceInvoices(),
      api.getFinanceExpenses({ from, to }),
      api.getFinancePayouts(),
    ])
      .then(([p, cf, ag, tx, tr, inv, exp, po]) => {
        setPnl(p);
        setCashflow(cf);
        setAging(ag);
        setTax(tx);
        setTrips(tr);
        setInvoices(inv);
        setExpenses(exp);
        setPayouts(po);
      })
      .catch((e) => setError(formatApiError(e, "Could not load finance reports")))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => {
    reload();
  }, [reload]);

  function exportActiveCsv() {
    if (pack === "pnl" && pnl) {
      downloadCsv(
        `pnl-${from}-${to}.csv`,
        ["Type", "Line", "Count", "Amount"],
        [
          ["SUMMARY", "Revenue", "", pnl.revenue],
          ["SUMMARY", "Expenses", "", pnl.expenses],
          ["SUMMARY", "Gross Profit", "", pnl.grossProfit],
          ["SUMMARY", "Margin %", "", pnl.marginPct],
          ...pnl.revenueByTrip.map((r) => ["REVENUE", r.name, r.count, r.amount]),
          ...pnl.expenseLines.map((e) => ["EXPENSE", e.name, e.count, e.amount]),
        ],
      );
    } else if (pack === "cashflow" && cashflow) {
      downloadCsv(
        `cashflow-${from}-${to}.csv`,
        ["Date", "Inflow", "Outflow", "Net"],
        cashflow.daily.map((d) => [d.date, d.inflow, d.outflow, d.net]),
      );
    } else if (pack === "aging" && aging) {
      downloadCsv(
        `ar-aging-${to}.csv`,
        ["Booking Ref", "Type", "Amount", "Due Date", "Days Past Due", "Bucket", "Status"],
        aging.lines.map((l) => [l.bookingRef, l.amountType, l.amount, l.dueDate ?? "", l.daysPastDue, l.bucket, l.status]),
      );
    } else if (pack === "tax" && tax) {
      downloadCsv(
        `gst-report-${from}-${to}.csv`,
        ["Metric / Trek", "Amount", "Bookings"],
        [
          ["Taxable Revenue", tax.taxableRevenue, ""],
          [`Output GST (${tax.gstRatePct}%)`, tax.outputGst, ""],
          ["Estimated Input Credit", tax.estimatedInputCredit, ""],
          ["Net GST Payable", tax.netGstPayable, ""],
          ...tax.taxableByTrip.map((t) => [t.name, t.amount, t.count]),
        ],
      );
    } else if (pack === "trips" && trips) {
      downloadCsv(
        `trek-pnl-${to}.csv`,
        ["Trek", "Bookings", "Revenue", "Expenses", "Payouts", "Profit", "Margin %"],
        trips.trips.map((t) => [t.tripName, t.bookingCount, t.revenue, t.expenses, t.payouts, t.profit, t.marginPct]),
      );
    } else if (pack === "invoices") {
      downloadCsv(
        `gst-invoices-${to}.csv`,
        ["Invoice No", "Issue Date", "Customer", "Supply", "Subtotal", "CGST", "SGST", "IGST", "Total", "Status", "WhatsApp"],
        invoices.map((i) => [
          i.invoiceNo,
          i.issueDate,
          i.customerName,
          i.supplyType ?? "",
          i.subtotal,
          i.cgstAmount ?? 0,
          i.sgstAmount ?? 0,
          i.igstAmount ?? 0,
          i.totalAmount,
          i.status,
          i.whatsappDeliveryStatus ?? "",
        ]),
      );
    } else if (pack === "expenses") {
      downloadCsv(
        `expenses-${from}-${to}.csv`,
        ["Date", "Category", "Title", "Trek", "Vendor", "Method", "Status", "Amount"],
        expenses.map((e) => [e.expenseDate, e.category, e.title, e.tripName ?? "", e.vendorName ?? "", e.paymentMethod, e.status, e.amount]),
      );
    } else if (pack === "payouts") {
      downloadCsv(
        `vendor-payouts-${to}.csv`,
        ["Payout Date", "Vendor", "Category", "Trek", "Method", "Status", "Amount"],
        payouts.map((p) => [p.payoutDate, p.vendorName, p.category, p.tripName ?? "", p.paymentMethod, p.status, p.amount]),
      );
    }
  }

  return (
    <FinanceShell
      title="Financial Reports & Export Packs"
      subtitle="Live ledger extracts for P&L, cash flow, AR aging, GST, trek profitability, invoices, expenses, and payouts"
      actions={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <span className="text-slate-400">→</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <button
            type="button"
            onClick={exportActiveCsv}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Export Active CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Print / PDF
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2 print:hidden">
        {(
          [
            ["pnl", "P&L Statement"],
            ["cashflow", "Cash Flow"],
            ["aging", "AR Aging"],
            ["tax", "GST Summary"],
            ["trips", "Trek P&L"],
            ["invoices", `Invoices (${invoices.length})`],
            ["expenses", `Expenses (${expenses.length})`],
            ["payouts", `Vendor Payouts (${payouts.length})`],
          ] as [PackKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setPack(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              pack === key ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !pnl ? (
        <p className="py-10 text-center text-sm text-slate-400">Building financial reports…</p>
      ) : (
        <>
          {pack === "pnl" && pnl && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-4">
                <KpiCard tone="good" label="Revenue" value={inr(pnl.revenue)} />
                <KpiCard tone="bad" label="Expenses" value={inr(pnl.expenses)} />
                <KpiCard tone={pnl.grossProfit >= 0 ? "good" : "bad"} label="Gross Profit" value={inr(pnl.grossProfit)} />
                <KpiCard tone="accent" label="Margin" value={`${Number(pnl.marginPct).toFixed(1)}%`} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Revenue by Trek">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-slate-100">
                      {pnl.revenueByTrip.map((r) => (
                        <tr key={r.name}>
                          <td className="py-2 text-slate-700">{r.name} ({r.count})</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{inr(r.amount)}</td>
                        </tr>
                      ))}
                      {pnl.revenueByTrip.length === 0 && (
                        <tr><td colSpan={2} className="py-4 text-slate-400">No revenue in range</td></tr>
                      )}
                    </tbody>
                  </table>
                </Panel>
                <Panel title="Expenses by Category">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-slate-100">
                      {pnl.expenseLines.map((e) => (
                        <tr key={e.name}>
                          <td className="py-2 text-slate-700">{e.name.replaceAll("_", " ")} ({e.count})</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{inr(e.amount)}</td>
                        </tr>
                      ))}
                      {pnl.expenseLines.length === 0 && (
                        <tr><td colSpan={2} className="py-4 text-slate-400">No posted expenses in range</td></tr>
                      )}
                    </tbody>
                  </table>
                </Panel>
              </div>
            </div>
          )}

          {pack === "cashflow" && cashflow && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <KpiCard tone="good" label="Total Inflow" value={inr(cashflow.totalInflow)} />
                <KpiCard tone="bad" label="Total Outflow" value={inr(cashflow.totalOutflow)} />
                <KpiCard tone={cashflow.netCash >= 0 ? "good" : "bad"} label="Net Cash" value={inr(cashflow.netCash)} />
              </div>
              <Panel title="Daily Cash Ledger">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="py-2">Date</th>
                        <th className="py-2 text-right">Inflow</th>
                        <th className="py-2 text-right">Outflow</th>
                        <th className="py-2 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cashflow.daily.filter((d) => Number(d.inflow) !== 0 || Number(d.outflow) !== 0).map((d) => (
                        <tr key={d.date}>
                          <td className="py-2 font-mono">{d.date}</td>
                          <td className="py-2 text-right tabular-nums text-emerald-700">{inr(d.inflow)}</td>
                          <td className="py-2 text-right tabular-nums text-rose-700">{inr(d.outflow)}</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{inr(d.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {pack === "aging" && aging && (
            <Panel title={`Open Receivables Aging (${inr(aging.totalOutstanding)})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Booking</th>
                      <th className="py-2">Type</th>
                      <th className="py-2 text-right">Amount</th>
                      <th className="py-2">Due</th>
                      <th className="py-2 text-right">Days</th>
                      <th className="py-2">Bucket</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {aging.lines.map((l, i) => (
                      <tr key={`${l.bookingRef}-${i}`}>
                        <td className="py-2 font-mono">{l.bookingRef}</td>
                        <td className="py-2">{l.amountType}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{inr(l.amount)}</td>
                        <td className="py-2">{l.dueDate ?? "—"}</td>
                        <td className="py-2 text-right tabular-nums">{l.daysPastDue}</td>
                        <td className="py-2">{l.bucket}</td>
                        <td className="py-2">{l.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {pack === "tax" && tax && (
            <div className="grid gap-4 md:grid-cols-4">
              <KpiCard label="Taxable Revenue" value={inr(tax.taxableRevenue)} />
              <KpiCard tone="warn" label={`Output GST (${tax.gstRatePct}%)`} value={inr(tax.outputGst)} />
              <KpiCard tone="good" label="Input Credit (est.)" value={inr(tax.estimatedInputCredit)} />
              <KpiCard tone="accent" label="Net GST Payable" value={inr(tax.netGstPayable)} />
            </div>
          )}

          {pack === "trips" && trips && (
            <Panel title="Trek P&L Summary">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Trek</th>
                      <th className="py-2 text-right">Bookings</th>
                      <th className="py-2 text-right">Revenue</th>
                      <th className="py-2 text-right">Expenses</th>
                      <th className="py-2 text-right">Payouts</th>
                      <th className="py-2 text-right">Profit</th>
                      <th className="py-2 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trips.trips.map((t) => (
                      <tr key={t.tripId}>
                        <td className="py-2 font-medium">{t.tripName}</td>
                        <td className="py-2 text-right tabular-nums">{t.bookingCount}</td>
                        <td className="py-2 text-right tabular-nums">{inr(t.revenue)}</td>
                        <td className="py-2 text-right tabular-nums">{inr(t.expenses)}</td>
                        <td className="py-2 text-right tabular-nums">{inr(t.payouts)}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{inr(t.profit)}</td>
                        <td className="py-2 text-right tabular-nums">{Number(t.marginPct).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {pack === "invoices" && (
            <Panel title="GST Tax Invoices Register">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Invoice No</th>
                      <th className="py-2">Date</th>
                      <th className="py-2">Customer</th>
                      <th className="py-2">Supply</th>
                      <th className="py-2 text-right">Taxable</th>
                      <th className="py-2 text-right">Tax</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2 font-mono">{i.invoiceNo}</td>
                        <td className="py-2">{i.issueDate}</td>
                        <td className="py-2">{i.customerName}</td>
                        <td className="py-2">{i.supplyType}</td>
                        <td className="py-2 text-right tabular-nums">{inr(i.subtotal)}</td>
                        <td className="py-2 text-right tabular-nums">{inr(i.taxAmount)}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{inr(i.totalAmount)}</td>
                        <td className="py-2">{i.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {pack === "expenses" && (
            <Panel title="Expense Register in Period">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">Category</th>
                      <th className="py-2">Title</th>
                      <th className="py-2">Trek</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expenses.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2">{e.expenseDate}</td>
                        <td className="py-2">{e.category}</td>
                        <td className="py-2">{e.title}</td>
                        <td className="py-2">{e.tripName ?? "—"}</td>
                        <td className="py-2">{e.status}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{inr(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {pack === "payouts" && (
            <Panel title="Vendor Payout Register">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">Vendor</th>
                      <th className="py-2">Category</th>
                      <th className="py-2">Trek</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payouts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2">{p.payoutDate}</td>
                        <td className="py-2">{p.vendorName}</td>
                        <td className="py-2">{p.category}</td>
                        <td className="py-2">{p.tripName ?? "—"}</td>
                        <td className="py-2">{p.status}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{inr(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </FinanceShell>
  );
}

export default function FinanceReportsPage() {
  return (
    <Protected allowedRoles={FINANCE_PORTAL}>
      <ReportsView />
    </Protected>
  );
}
