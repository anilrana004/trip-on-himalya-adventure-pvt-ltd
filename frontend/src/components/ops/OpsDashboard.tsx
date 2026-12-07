"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type FieldIncident,
  type Guide,
  type OpsHandoff,
  type TeamTask,
  type UpcomingBatch,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localDateIso } from "@/lib/date";
import { NotificationBell } from "@/components/NotificationBell";
import { formatPct, initials } from "@/lib/leadUi";

type TripTab = "all" | "onroute" | "upcoming" | "completed" | "cancelled";
type TaskFilter = "all" | "high" | "today";
type CalView = "day" | "week" | "month";

function monthLabel() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const f = (d: Date) =>
    d.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" });
  return `${f(from)} – ${f(to)}`;
}

function statusStyle(status: string) {
  const s = status.toUpperCase();
  if (s.includes("PROGRESS") || s.includes("ROUTE") || s === "LIVE") return "bg-emerald-100 text-emerald-800";
  if (s.includes("TRANSIT")) return "bg-orange-100 text-orange-800";
  if (s.includes("START") || s.includes("TODAY")) return "bg-sky-100 text-sky-800";
  if (s.includes("UPCOMING") || s === "OPEN" || s === "SCHEDULED" || s.includes("PREPAR") || s === "READY_FOR_DEPARTURE")
    return "bg-violet-100 text-violet-800";
  if (s.includes("COMPLET")) return "bg-purple-100 text-purple-800";
  if (s.includes("DELAY")) return "bg-rose-100 text-rose-700";
  if (s.includes("CANCEL")) return "bg-slate-200 text-slate-600";
  return "bg-slate-100 text-slate-600";
}

function displayStatus(b: UpcomingBatch, startingToday: boolean): string {
  const s = (b.status || "").toUpperCase();
  if (s.includes("PROGRESS") || s.includes("LIVE")) return "On Route";
  if (s.includes("TRANSIT")) return "In Transit";
  if (startingToday) return "Starting Today";
  if (s.includes("PREPAR") || s === "READY_FOR_DEPARTURE") return "Ready";
  if (s.includes("COMPLET")) return "Completed";
  if (s.includes("CANCEL")) return "Cancelled";
  if (s.includes("DELAY")) return "Delayed";
  return "Upcoming";
}

export function OpsDashboard() {
  const { user } = useAuth();
  const [batches, setBatches] = useState<UpcomingBatch[]>([]);
  const [handoffs, setHandoffs] = useState<OpsHandoff[]>([]);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [openIncidents, setOpenIncidents] = useState<FieldIncident[]>([]);
  const [tab, setTab] = useState<TripTab>("all");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [calView, setCalView] = useState<CalView>("day");
  const [trekFilter, setTrekFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [cols, setCols] = useState({
    baseCamp: true,
    guide: true,
    transport: true,
    stay: true,
  });
  const [search, setSearch] = useState("");
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("ops-global-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getUpcomingBatches({ limit: 80 }).catch(() => [] as UpcomingBatch[]),
      api.getOperations({}).catch(() => [] as OpsHandoff[]),
      api.getGuides(true).catch(() => [] as Guide[]),
      api.getTasks({}).catch(() => [] as TeamTask[]),
      api.getIncidents("OPEN").catch(() => [] as FieldIncident[]),
    ])
      .then(([b, h, g, t, inc]) => {
        setBatches(b);
        setHandoffs(h);
        setGuides(g);
        setTasks(t);
        setOpenIncidents(inc);
      })
      .catch((e: unknown) => setError(formatApiError(e, "Could not load operations data")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const today = localDateIso();
  const trekNames = useMemo(
    () => [...new Set(batches.map((b) => b.tripName))].sort(),
    [batches],
  );

  const enriched = useMemo(() => {
    return batches.map((b) => {
      const startingToday = b.departureDate === today;
      const label = displayStatus(b, startingToday);
      return { batch: b, label, startingToday };
    });
  }, [batches, today]);

  const travellers = batches.reduce((s, b) => s + (b.seatsBooked || 0), 0);
  const startingTodayCount = enriched.filter((e) => e.startingToday).length;
  const openTasks = tasks.filter((t) => String(t.status || "").toUpperCase() !== "COMPLETED").length;

  const kpis = [
    { label: "Active Departures", value: String(batches.length), note: batches.length ? "Loaded departures" : "No departures yet", danger: false },
    { label: "Total Travellers", value: String(travellers), note: "Seats booked on those departures", danger: false },
    {
      label: "Trips Starting Today",
      value: String(startingTodayCount),
      note: startingTodayCount ? "Departing today" : "None today",
      danger: false,
    },
    { label: "Open Tasks", value: String(openTasks), note: openTasks ? "Pending team tasks" : "All caught up", danger: false },
    {
      label: "Open Incidents",
      value: String(openIncidents.length),
      note: openIncidents.length ? "Needs ops attention" : "No open incidents",
      danger: openIncidents.length > 0,
    },
  ];

  const filteredTrips = useMemo(() => {
    let rows = enriched;
    if (trekFilter !== "all") rows = rows.filter((r) => r.batch.tripName === trekFilter);
    if (statusFilter !== "all") rows = rows.filter((r) => r.label === statusFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.batch.tripName.toLowerCase().includes(q) ||
          r.batch.id.toLowerCase().includes(q) ||
          (r.batch.guideName || "").toLowerCase().includes(q) ||
          (r.batch.baseCamp || "").toLowerCase().includes(q),
      );
    }
    if (tab === "onroute") rows = rows.filter((r) => r.label === "On Route" || r.label === "In Transit");
    if (tab === "upcoming") rows = rows.filter((r) => r.label === "Upcoming" || r.label === "Ready" || r.label === "Starting Today");
    if (tab === "completed") rows = rows.filter((r) => r.label === "Completed");
    if (tab === "cancelled") rows = rows.filter((r) => r.label === "Cancelled");
    return rows;
  }, [enriched, tab, trekFilter, statusFilter, search]);

  const todayDepartures = useMemo(() => {
    const list = enriched.filter((e) => e.startingToday || e.label === "On Route" || e.label === "In Transit");
    return (list.length ? list : enriched).slice(0, 8);
  }, [enriched]);

  const liveBatch = todayDepartures[0]?.batch ?? batches[0];

  const handoffByBatch = useMemo(() => {
    const map = new Map<string, OpsHandoff>();
    for (const h of handoffs) {
      if (h.batchId && !map.has(h.batchId)) map.set(h.batchId, h);
    }
    return map;
  }, [handoffs]);

  const opsTasks = useMemo(() => {
    return tasks.slice(0, 12).map((t) => {
      const type = String(t.type || "OPS").replaceAll("_", " ");
      const status = String(t.status || "").toUpperCase();
      return {
        id: String(t.id),
        title: t.notes?.trim() || t.title?.trim() || `${type}${t.customerName ? ` — ${t.customerName}` : ""}`,
        priority: status === "OVERDUE" || String(t.priority || "") === "HIGH" ? "High" : "Medium",
        due: t.dueAt ? relativeDue(String(t.dueAt), today) : "Scheduled",
        done: status === "COMPLETED",
      };
    });
  }, [tasks, today]);

  const visibleTasks = opsTasks.filter((t) => {
    if (t.done && taskFilter !== "all") return false;
    if (taskFilter === "high") return t.priority === "High";
    if (taskFilter === "today") return /today/i.test(t.due);
    return true;
  });

  async function toggleCompleteTask(taskId: string, currentlyDone: boolean) {
    if (currentlyDone) return;
    setCompletingTaskId(taskId);
    setError(null);
    try {
      await api.completeTask(taskId);
      await load();
    } catch (err) {
      setError(formatApiError(err, "Could not complete task"));
    } finally {
      setCompletingTaskId(null);
    }
  }

  const tabCounts = {
    all: enriched.length,
    onroute: enriched.filter((e) => e.label === "On Route" || e.label === "In Transit").length,
    upcoming: enriched.filter((e) => ["Upcoming", "Ready", "Starting Today"].includes(e.label)).length,
    completed: enriched.filter((e) => e.label === "Completed").length,
    cancelled: enriched.filter((e) => e.label === "Cancelled").length,
  };

  const arrangedTransport = handoffs.filter((h) => h.transportStatus === "CONFIRMED").length;
  const arrangedStay = handoffs.filter((h) => h.hotelStatus === "CONFIRMED").length;
  const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

  const resources = [
    {
      title: "Transportation",
      value: handoffs.length ? `${arrangedTransport}/${handoffs.length} confirmed` : "No handoffs yet",
      pct: pct(arrangedTransport, handoffs.length),
      href: "/operations/transport",
    },
    {
      title: "Stay & Accommodation",
      value: handoffs.length ? `${arrangedStay}/${handoffs.length} confirmed` : "No handoffs yet",
      pct: pct(arrangedStay, handoffs.length),
      href: "/operations/stay",
    },
    {
      title: "Guide & Staff",
      value: guides.length ? `${guides.length} active on roster` : "No guides yet",
      pct: null as number | null,
      href: "/guides",
    },
    { title: "Equipment & Inventory", value: "Open inventory desk", pct: null as number | null, href: "/inventory" },
    { title: "Permits & Compliance", value: "Open permit desk", pct: null as number | null, href: "/operations/permits" },
    {
      title: "Incidents & Support",
      value: openIncidents.length ? `${openIncidents.length} open incidents` : "0 open incidents",
      pct: null as number | null,
      href: "/operations/incidents",
    },
  ];

  const colSpan =
    6 + (cols.baseCamp ? 1 : 0) + (cols.guide ? 1 : 0) + (cols.transport ? 1 : 0) + (cols.stay ? 1 : 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="ops-global-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search departures, guides, base camps… ⌘K"
            className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-sky-500"
          />
          <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 md:flex">
            <span>Operations desk</span>
          </div>
          <Link
            href="/batches"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-lg font-bold text-white"
            title="Manage departure batches"
          >
            +
          </Link>
          <Link
            href="/messages"
            className="flex h-9 items-center justify-center rounded-full border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
            title="WhatsApp & Email inbox"
          >
            Inbox
          </Link>
          <Link
            href="/operations/incidents"
            className="flex h-9 items-center justify-center rounded-full border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
            title="Incident Management"
          >
            Incidents
          </Link>
          <div className="hidden md:block">
            <NotificationBell placement="top" />
          </div>
          {user && (
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 lg:flex">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-[10px] font-bold text-orange-700">
                {initials(user.fullName)}
              </div>
              <div className="text-xs">
                <div className="font-semibold text-slate-800">{user.fullName}</div>
                <div className="text-slate-400">Operations Team</div>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain p-4 [-webkit-overflow-scrolling:touch] lg:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Operations Dashboard</h1>
              <p className="text-sm text-slate-500">Live departures, handoffs, guides, permits, and field readiness.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600">
                {monthLabel()}
              </div>
              <Link href="/batches" className="rounded-xl bg-sky-600 px-3 py-2 text-sm font-semibold text-white">
                + Manage Batches
              </Link>
              <Link
                href="/operations/desk"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
              >
                Handoff Desk →
              </Link>
            </div>
          </div>

          {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{k.label}</div>
                <div className="mt-1 text-xl font-bold text-slate-900">{loading ? "…" : k.value}</div>
                <div className={`mt-1 text-xs font-medium ${k.danger ? "text-rose-600" : "text-slate-500"}`}>
                  {k.note}
                </div>
              </div>
            ))}
          </div>

          <div className="mb-4 grid gap-4 xl:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-1">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800">Departure Snapshot</h3>
                <select
                  value={trekFilter}
                  onChange={(e) => setTrekFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                >
                  <option value="all">All Treks</option>
                  {trekNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div className="relative h-56 overflow-hidden rounded-xl border border-slate-100 bg-[linear-gradient(160deg,#d1fae5_0%,#e0f2fe_45%,#f1f5f9_100%)] p-3">
                {liveBatch ? (
                  <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-sm">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {liveBatch.tripName}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle(liveBatch.status)}`}>
                          {liveBatch.status}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                        <span>Departure: {liveBatch.departureDate}</span>
                        <span>Travellers: {liveBatch.seatsBooked}/{liveBatch.maxCapacity}</span>
                        <span>Base camp: {liveBatch.baseCamp || "Not set"}</span>
                        <span>Guide: {liveBatch.guideName || "Unassigned"}</span>
                        <span>Transport: {liveBatch.transportPlan || "Not set"}</span>
                        <span>Fill: {liveBatch.fillPercent}%</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                      <Link href={`/operations/on-trip`} className="font-semibold text-sky-700 hover:underline">
                        On-Trip Operations →
                      </Link>
                      <Link href={`/batches`} className="font-semibold text-slate-600 hover:underline">
                        Batch Command →
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-500">
                    No active departures loaded yet.
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold text-slate-800">Today&apos;s &amp; Upcoming Departures</h3>
              <ul className="max-h-64 space-y-2 overflow-y-auto">
                {todayDepartures.length === 0 && (
                  <li className="text-xs text-slate-400">No departures scheduled</li>
                )}
                {todayDepartures.map(({ batch: b, label }) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">{b.tripName}</div>
                      <div className="text-[11px] text-slate-500">
                        {(b.id || "").slice(0, 8).toUpperCase()} · {b.seatsBooked}/{b.maxCapacity} pax · {b.departureDate}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle(label)}`}>
                        {label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-600">
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[8px] font-bold">
                          {initials(b.guideName)}
                        </span>
                        {b.guideName || "TBD"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Operations Calendar</h3>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                  {(["day", "week", "month"] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => setCalView(v)}
                      className={`rounded-md px-2 py-1 capitalize ${
                        calView === v ? "bg-white text-sky-700 shadow-sm" : "text-slate-500"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <ol className="max-h-64 space-y-2 overflow-y-auto">
                {batches.length === 0 && (
                  <li className="rounded-lg border border-dashed border-slate-200 px-2 py-3 text-xs text-slate-500">
                    No departures loaded.
                  </li>
                )}
                {(calView === "day"
                  ? batches.filter((b) => b.departureDate === today)
                  : calView === "week"
                    ? batches.slice(0, 7)
                    : batches.slice(0, 15)
                ).map((b) => (
                  <li key={b.id} className="flex gap-3 rounded-lg border border-slate-100 px-2 py-2">
                    <div className="w-20 shrink-0 text-[11px] font-bold text-sky-700">{b.departureDate}</div>
                    <div>
                      <div className="text-sm font-medium text-slate-800">{b.tripName}</div>
                      <div className="text-[11px] text-slate-500">{b.seatsBooked ?? 0}/{b.maxCapacity} pax</div>
                    </div>
                  </li>
                ))}
                {calView === "day" && batches.length > 0 && batches.every((b) => b.departureDate !== today) && (
                  <li className="rounded-lg border border-dashed border-slate-200 px-2 py-3 text-xs text-slate-500">
                    No departures on {today}. Switch to Week or Month to inspect upcoming dates.
                  </li>
                )}
              </ol>
            </div>
          </div>

          <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 pt-3">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["all", `All Trips (${tabCounts.all})`],
                    ["onroute", `On Route (${tabCounts.onroute})`],
                    ["upcoming", `Upcoming (${tabCounts.upcoming})`],
                    ["completed", `Completed (${tabCounts.completed})`],
                    ["cancelled", `Cancelled (${tabCounts.cancelled})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setTab(k)}
                    className={`rounded-t-lg px-3 py-2 text-xs font-semibold ${
                      tab === k ? "bg-sky-50 text-sky-700" : "text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative mb-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    showFilters ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"
                  }`}
                >
                  Filters
                </button>
                <button
                  type="button"
                  onClick={() => setShowColumns((v) => !v)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    showColumns ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"
                  }`}
                >
                  Columns
                </button>
                {showColumns && (
                  <div className="absolute right-0 top-9 z-20 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    {(
                      [
                        ["baseCamp", "Base Camp"],
                        ["guide", "Guide / Leader"],
                        ["transport", "Transport"],
                        ["stay", "Stay"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={cols[key]}
                          onChange={() => setCols((c) => ({ ...c, [key]: !c[key] }))}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {showFilters && (
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2.5 text-xs">
                <select
                  value={trekFilter}
                  onChange={(e) => setTrekFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                >
                  <option value="all">All Treks</option>
                  {trekNames.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                >
                  <option value="all">All Statuses</option>
                  {["Starting Today", "On Route", "Ready", "Upcoming", "Completed", "Cancelled"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {(trekFilter !== "all" || statusFilter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrekFilter("all");
                      setStatusFilter("all");
                    }}
                    className="font-semibold text-sky-700 hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-3 py-3">Batch ID</th>
                    <th className="px-3 py-3">Trek / Package</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Travellers</th>
                    <th className="px-3 py-3">Status</th>
                    {cols.baseCamp && <th className="px-3 py-3">Base Camp</th>}
                    {cols.guide && <th className="px-3 py-3">Guide / Leader</th>}
                    {cols.transport && <th className="px-3 py-3">Transport</th>}
                    {cols.stay && <th className="px-3 py-3">Stay</th>}
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td colSpan={colSpan} className="px-4 py-10 text-center text-slate-400">
                        Loading operations…
                      </td>
                    </tr>
                  )}
                  {!loading && filteredTrips.length === 0 && (
                    <tr>
                      <td colSpan={colSpan} className="px-4 py-10 text-center text-slate-400">
                        No departures match this view
                      </td>
                    </tr>
                  )}
                  {filteredTrips.map(({ batch: b, label }) => {
                    const full = b.fillPercent >= 85;
                    const h = handoffByBatch.get(b.id);
                    const stayText = h?.hotelVendorName
                      ? `${h.hotelVendorName} (${h.hotelStatus ?? "—"})`
                      : b.hotelStatus && b.hotelStatus !== "NOT_ARRANGED"
                        ? b.hotelStatus
                        : h?.hotelStatus ?? "Pending";
                    const transportText = h?.transportVendorName
                      ? `${h.transportVendorName} (${h.transportStatus ?? "—"})`
                      : b.transportPlan || (h?.transportStatus ?? b.transportStatus ?? "Pending");
                    return (
                      <tr key={b.id} className="border-t border-slate-50 hover:bg-sky-50/40">
                        <td className="px-3 py-3 font-mono text-xs text-slate-600">
                          {(b.id || "").slice(0, 8).toUpperCase()}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{b.tripName}</div>
                          <div className="text-[11px] text-slate-400">{b.tripCategory || "Trek"}</div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">{b.departureDate}</td>
                        <td className={`px-3 py-3 font-semibold tabular-nums ${full ? "text-rose-600" : "text-slate-800"}`}>
                          {b.seatsBooked}/{b.maxCapacity}
                        </td>
                        <td className="px-3 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusStyle(label)}`}>
                            {label}
                          </span>
                        </td>
                        {cols.baseCamp && (
                          <td className="px-3 py-3 text-xs text-slate-600">{b.baseCamp || "—"}</td>
                        )}
                        {cols.guide && (
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold">
                                {initials(b.guideName || h?.guideName)}
                              </div>
                              <span className="text-slate-700">{b.guideName || h?.guideName || "Unassigned"}</span>
                            </div>
                          </td>
                        )}
                        {cols.transport && (
                          <td className="px-3 py-3 text-xs text-slate-600">{transportText}</td>
                        )}
                        {cols.stay && (
                          <td className="px-3 py-3 text-xs text-slate-600">{stayText}</td>
                        )}
                        <td className="px-3 py-3">
                          <div className="flex gap-1 text-xs">
                            <Link
                              href="/operations/on-trip"
                              className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Live
                            </Link>
                            <Link
                              href="/operations/desk"
                              className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Handoff
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            {resources.map((r) => (
              <div key={r.title} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-1 flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-800">{r.title}</div>
                  <Link href={r.href} className="text-[10px] font-semibold text-sky-700 hover:underline">
                    View
                  </Link>
                </div>
                <div className="mb-2 text-[11px] text-slate-500">{r.value}</div>
                {r.pct != null && (
                  <>
                    <div className="h-1.5 rounded-full bg-slate-100">
                      <div className="h-1.5 rounded-full bg-sky-500" style={{ width: `${r.pct}%` }} />
                    </div>
                    <div className="mt-1 text-right text-[10px] font-semibold text-slate-400">{formatPct(r.pct)}</div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 xl:block">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Operations Tasks</h3>
          <div className="mb-3 flex gap-1">
            {(
              [
                ["all", `All (${opsTasks.length})`],
                ["high", `High (${opsTasks.filter((t) => t.priority === "High").length})`],
                ["today", `Today (${opsTasks.filter((t) => /today/i.test(t.due)).length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTaskFilter(k)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                  taskFilter === k ? "bg-sky-100 text-sky-800" : "bg-slate-50 text-slate-500"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <ul className="space-y-2">
            {visibleTasks.length === 0 && (
              <li className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-500">
                No operational tasks.
              </li>
            )}
            {visibleTasks.map((t) => (
              <li key={t.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                <label className="flex cursor-pointer gap-2">
                  <input
                    type="checkbox"
                    checked={t.done}
                    disabled={t.done || completingTaskId === t.id}
                    onChange={() => toggleCompleteTask(t.id, t.done)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-medium text-slate-800 ${
                        t.done ? "line-through opacity-50" : ""
                      }`}
                    >
                      {t.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          t.priority === "High" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {t.priority}
                      </span>
                      <span className="text-[10px] text-slate-500">{t.due}</span>
                    </div>
                  </div>
                </label>
              </li>
            ))}
          </ul>
          <Link href="/tasks" className="mt-4 block text-center text-xs font-semibold text-sky-700 hover:underline">
            Open all tasks →
          </Link>
        </aside>
      </div>
    </div>
  );
}

function relativeDue(iso: string, today: string): string {
  const d = iso.slice(0, 10);
  if (d === today) return "Today";
  return d;
}
