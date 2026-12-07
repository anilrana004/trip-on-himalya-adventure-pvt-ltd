"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type DashboardPerformance,
  type DashboardSummary,
  type SalesUser,
  type TargetsList,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { canManageTargets } from "@/lib/rbac";
import { Protected } from "@/components/Protected";
import { AppShell } from "@/components/AppShell";
import { TravelOpsHome } from "@/components/dashboard/TravelOpsHome";
import { WorkdayHours } from "@/components/dashboard/WorkdayHours";
import { MySalaryCard } from "@/components/dashboard/MySalaryCard";
import { LeadJourneyPanel } from "@/components/dashboard/LeadJourneyPanel";

const CARD_FIELDS: { key: string; label: string }[] = [
  { key: "totalLeads", label: "Total leads" },
  { key: "newLeads", label: "New leads" },
  { key: "hotUncalled", label: "Hot uncalled (ads/web)" },
  { key: "firstCallPending", label: "First call pending" },
  { key: "firstCallOverdue", label: "First call overdue" },
  { key: "followUpDue", label: "Follow-up due today" },
  { key: "followUpOverdue", label: "Follow-ups overdue" },
  { key: "slaBreached", label: "SLA breached" },
  { key: "interested", label: "Interested" },
  { key: "quotationSent", label: "Quotation sent" },
  { key: "bookingConfirmed", label: "Bookings confirmed" },
  { key: "lost", label: "Lost" },
  { key: "newBookings", label: "New bookings" },
  { key: "confirmedBookings", label: "Confirmed bookings" },
  { key: "revenue", label: "Revenue collected" },
];

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function n(v: number | undefined) {
  return (v ?? 0).toLocaleString("en-IN");
}

function inr(v: number | undefined) {
  return "₹" + (v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function Progress({ pct }: { pct: number | undefined }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full ${p >= 100 ? "bg-green-500" : p >= 50 ? "bg-amber-400" : "bg-slate-400"}`}
        style={{ width: `${p}%` }}
      />
    </div>
  );
}

function Card({
  label,
  value,
  big,
  href,
}: {
  label: string;
  value: string;
  big?: boolean;
  href?: string;
}) {
  const inner = (
    <>
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-1 font-semibold tabular-nums text-slate-900 ${big ? "text-xl" : "text-base"}`}>
        {value}
      </div>
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-lg border border-slate-200 bg-white px-4 py-3 transition hover:border-sky-300 hover:bg-sky-50/40"
      >
        {inner}
      </Link>
    );
  }
  return <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">{inner}</div>;
}

function HeroKpi({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
}) {
  const inner = (
    <>
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:border-sky-300 hover:bg-sky-50/40"
      >
        {inner}
      </Link>
    );
  }
  return <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">{inner}</div>;
}

const CARD_HREF: Record<string, string> = {
  interested: "/leads?status=INTERESTED&period=all",
  quotationSent: "/leads?status=QUOTATION_SENT&period=all",
  bookingConfirmed: "/leads?status=BOOKING_CONFIRMED&period=all",
  lost: "/leads?status=LOST&period=all",
  followUpDue: "/follow-ups",
  followUpOverdue: "/follow-ups",
  hotUncalled: "/leads?status=NEW&period=all",
  firstCallPending: "/follow-ups",
  firstCallOverdue: "/follow-ups",
  slaBreached: "/sales-tracking",
};

/** Qualified = INTERESTED; Converted = BOOKING_CONFIRMED (CRM status model). */

function DashboardView() {
  const { user } = useAuth();
  const canWrite = canManageTargets(user?.role);

  const [period, setPeriod] = useState<"today" | "month">("month");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [perf, setPerf] = useState<DashboardPerformance | null>(null);
  const [targets, setTargets] = useState<TargetsList | null>(null);
  const [month, setMonth] = useState(currentMonth());
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setError(null);
    api.getDashboardSummary(period).then(setSummary).catch((e: Error) => setError(e.message));
    api.getDashboardPerformance(month || undefined).then(setPerf).catch(() => undefined);
    api.getTargets(month || undefined).then(setTargets).catch(() => undefined);
  }, [period, month]);

  useEffect(() => {
    reload();
  }, [reload]);

  // target editor state (managers only)
  const [salesUsers, setSalesUsers] = useState<SalesUser[]>([]);
  const [editUser, setEditUser] = useState<string>("__company__");
  const [editBookings, setEditBookings] = useState("");
  const [editRevenue, setEditRevenue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (canWrite) {
      api.getSalesUsers().then(setSalesUsers).catch(() => undefined);
    }
  }, [canWrite]);

  const saveTarget = useCallback(async () => {
    setActionError(null);
    const bookings = editBookings.trim() === "" ? 0 : Number(editBookings);
    const revenue = editRevenue.trim() === "" ? 0 : Number(editRevenue);
    if (!Number.isFinite(bookings) || bookings < 0 || !Number.isFinite(revenue) || revenue < 0) {
      setActionError("Bookings and revenue must be zero or a positive number");
      return;
    }
    if (bookings === 0 && revenue === 0) {
      setActionError("Enter at least one target — bookings or revenue (₹) — before saving");
      return;
    }
    setSaving(true);
    try {
      await api.upsertTarget({
        userId: editUser === "__company__" ? null : editUser,
        month,
        targetBookings: bookings,
        targetRevenue: revenue,
      });
      setEditBookings("");
      setEditRevenue("");
      reload();
    } catch (err) {
      setActionError(formatApiError(err, "Could not save target"));
    } finally {
      setSaving(false);
    }
  }, [editUser, editBookings, editRevenue, month, reload]);

  const removeTarget = useCallback(
    async (id: string) => {
      setActionError(null);
      try {
        await api.deleteTarget(id);
        reload();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Delete failed");
      }
    },
    [reload],
  );

  const employees = perf?.employees ?? [];
  const targetRows = targets?.targets ?? [];
  const overall = targets?.overall;

  return (
    <>
      <AppShell scroll="contained" className="bg-slate-50">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex flex-col gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-6 md:py-4">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Operations dashboard</h1>
              <p className="text-xs text-slate-400">
                Bookings, packages, departures — plus sales pipeline and targets.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex overflow-hidden rounded-md border border-slate-200 text-sm">
                <button
                  onClick={() => setPeriod("today")}
                  className={`px-3 py-1.5 ${period === "today" ? "bg-slate-900 text-white" : "bg-white text-slate-500"}`}
                >
                  Today
                </button>
                <button
                  onClick={() => setPeriod("month")}
                  className={`px-3 py-1.5 ${period === "month" ? "bg-slate-900 text-white" : "bg-white text-slate-500"}`}
                >
                  Month
                </button>
              </div>
              <input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
              />
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]">
            {error && <p className="m-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {(user?.role === "SALES" || user?.role === "MANAGER" || user?.role === "ADMIN" || user?.role === "CEO") && (
              <WorkdayHours team={user.role !== "SALES"} company={user.role === "ADMIN" || user.role === "CEO"} />
            )}
            {(user?.role === "SALES" ||
              user?.role === "OPS" ||
              user?.role === "MANAGER" ||
              user?.role === "ADMIN" ||
              user?.role === "CEO" ||
              user?.role === "TRANSPORT" ||
              user?.role === "FINANCE") && <MySalaryCard />}

            <section className="p-4 pb-2 md:p-6">
              <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <HeroKpi
                  label="Total leads"
                  value={n(summary?.totalLeads)}
                  hint="Open full book"
                  href="/leads?period=all"
                />
                <HeroKpi
                  label="New leads"
                  value={n(summary?.newLeads)}
                  hint={period === "today" ? "Created today · status NEW" : "This month · status NEW"}
                  href="/leads?status=NEW"
                />
                <HeroKpi
                  label="Total bookings"
                  value={n(summary?.confirmedBookings ?? summary?.newBookings)}
                  hint={period === "today" ? "Today" : "This month"}
                  href="/bookings"
                />
                <HeroKpi
                  label="Hot uncalled"
                  value={n(summary?.hotUncalled)}
                  hint="Ads / website / storefront waiting first call"
                  href="/leads?status=NEW&period=all"
                />
                <HeroKpi
                  label="Follow-up SLA"
                  value={n(summary?.slaBreached)}
                  hint={`${n(summary?.followUpOverdue)} overdue · ${n(summary?.followUpDue)} due`}
                  href="/follow-ups"
                />
              </div>
              {(user?.role === "MANAGER" || user?.role === "ADMIN" || user?.role === "CEO" || user?.role === "SALES") && (
                <div className="mt-3 flex flex-wrap gap-4">
                  <Link
                    href="/follow-ups"
                    className="inline-flex items-center gap-1 text-sm font-medium text-sky-700 hover:text-sky-900"
                  >
                    Today&apos;s Follow-Ups →
                  </Link>
                  <Link
                    href="/sales-tracking"
                    className="inline-flex items-center gap-1 text-sm font-medium text-slate-700 hover:text-slate-900"
                  >
                    Sales Tracking → late follow-ups
                  </Link>
                </div>
              )}
            </section>

            {(user?.role === "SALES" || user?.role === "MANAGER" || user?.role === "ADMIN" || user?.role === "CEO") && (
              <LeadJourneyPanel canSeeTeam={user.role !== "SALES"} />
            )}

            <section className="px-6 pb-2">
              <TravelOpsHome />
            </section>

            <section className="p-4 pt-2 md:p-6">
              <div className="mb-3 text-sm font-medium text-slate-700">
                Sales pipeline — {summary ? summary.period : period}
              </div>
              {summary ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
                  {CARD_FIELDS.filter((f) => !["revenue", "newBookings", "confirmedBookings", "newLeads", "totalLeads"].includes(f.key)).map((f) => (
                    <Card
                      key={f.key}
                      label={f.label}
                      value={n(summary[f.key as keyof DashboardSummary] as number)}
                      href={CARD_HREF[f.key]}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">Loading…</p>
              )}
            </section>

            <section className="p-4 pt-4 md:p-6">
              <div className="mb-2 text-sm font-medium text-slate-700">
                Per-executive performance · {monthLabel(month)}
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Executive</th>
                      <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                      <th className="px-3 py-2.5 text-right font-medium">FU done</th>
                      <th className="px-3 py-2.5 text-right font-medium">On time</th>
                      <th className="px-3 py-2.5 text-right font-medium">Late</th>
                      <th className="px-3 py-2.5 text-right font-medium">Overdue now</th>
                      <th className="px-3 py-2.5 text-right font-medium">Bookings</th>
                      <th className="px-4 py-2.5 text-right font-medium">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.length === 0 ? (
                      <tr>
                        <td className="px-4 py-4 text-slate-400" colSpan={8}>
                          No sales performance for this month.
                        </td>
                      </tr>
                    ) : (
                      employees.map((e) => (
                        <tr key={e.userId} className="border-b border-slate-100">
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{e.fullName}</div>
                            <div className="text-xs text-slate-400">{e.email}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{n(e.leadsAssigned)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{n(e.followUpsCompleted)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{n(e.completedOnTime)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{n(e.completedLate)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{n(e.followUpsOverdue)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{n(e.bookingsClosed)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900">
                            {inr(e.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {employees.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <td className="px-4 py-2.5">Team totals ({employees.length})</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.leadsAssigned)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.followUpsCompleted)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.completedOnTime)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.completedLate)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.followUpsOverdue)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{n(perf?.totals?.bookingsClosed)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{inr(perf?.totals?.revenue)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>

            <section className="p-4 pt-4 md:p-6">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-sm font-medium text-slate-700">
                  Monthly targets · {monthLabel(month)}
                </div>
                {overall && (
                  <div className="text-xs text-slate-500">
                    Bookings {n(overall.achievedBookings)}/{n(overall.targetBookings)} · Revenue{" "}
                    {inr(overall.achievedRevenue)}/{inr(overall.targetRevenue)}
                  </div>
                )}
              </div>

              {actionError && (
                <div className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>
              )}

              {canWrite && (
                <div className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex flex-col">
                    <span className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      Target for
                    </span>
                    <select
                      value={editUser}
                      onChange={(e) => setEditUser(e.target.value)}
                      className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-700"
                    >
                      <option value="__company__">Company-wide</option>
                      {salesUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col">
                    <span className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      Bookings
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={editBookings}
                      onChange={(e) => setEditBookings(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-28 rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-700"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      Revenue (₹)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={editRevenue}
                      onChange={(e) => setEditRevenue(e.target.value)}
                      placeholder="e.g. 500000"
                      className="w-32 rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void saveTarget()}
                    disabled={saving}
                    className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {saving ? "Saving…" : "Set target"}
                  </button>
                  <p className="basis-full text-[11px] text-slate-400">
                    Set bookings, revenue, or both. Zero alone is not a target — enter a real number for the desk.
                  </p>
                </div>
              )}

              {targetRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
                  {canWrite
                    ? "No targets for this month yet. Enter bookings or revenue above, then Set target — sales will see progress against that number."
                    : "No targets set for this month. Ask a manager to set company or sales targets."}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                        <th className="px-4 py-2.5 font-medium">Executive</th>
                        <th className="px-3 py-2.5 text-right font-medium">Target bookings</th>
                        <th className="px-3 py-2.5 text-right font-medium">Achieved</th>
                        <th className="px-3 py-2.5 font-medium">Bookings %</th>
                        <th className="px-3 py-2.5 text-right font-medium">Target revenue</th>
                        <th className="px-3 py-2.5 text-right font-medium">Achieved</th>
                        <th className="px-3 py-2.5 font-medium">Revenue %</th>
                        {canWrite && <th className="px-4 py-2.5" />}
                      </tr>
                    </thead>
                    <tbody>
                      {targetRows.map((t) => (
                        <tr key={t.id} className="border-b border-slate-100">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{t.userFullName}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{n(t.targetBookings)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{n(t.achievedBookings)}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <Progress pct={t.bookingsPct} />
                              <span className="text-xs tabular-nums text-slate-500">{t.bookingsPct}%</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{inr(t.targetRevenue)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{inr(t.achievedRevenue)}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <Progress pct={t.revenuePct} />
                              <span className="text-xs tabular-nums text-slate-500">{t.revenuePct}%</span>
                            </div>
                          </td>
                          {canWrite && (
                            <td className="px-4 py-2.5 text-right">
                              <button
                                onClick={() => removeTarget(t.id as string)}
                                className="text-xs font-medium text-red-600 hover:text-red-700"
                              >
                                Delete
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </main>
      </AppShell>
    </>
  );
}

export default function DashboardPage() {
  return (
    <Protected>
      <DashboardView />
    </Protected>
  );
}