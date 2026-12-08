"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  api,
  type CampaignAttributionRow,
  type DashboardSummary,
  type EmailCampaignSummary,
  type Lead,
  type LeadJourney,
  type LeadListParams,
  type SalesUser,
  type Trip,
  type WhatsAppCampaignSummary,
  type WorkQueueItem,
} from "@/lib/api";

type LeadSourceBookRow = {
  source: string;
  total: number;
  open: number;
  quoted: number;
  booked: number;
  lost: number;
};
import { useAuth } from "@/lib/auth";
import { canDeleteLeads, canManageTeam, canWriteLeads } from "@/lib/rbac";
import { followUpState, formatWhen } from "@/lib/leadWorkflow";
import { LeadForm } from "@/components/lead/LeadForm";
import { LeadDetailDrawer } from "@/components/lead/LeadDetailDrawer";
import { WorkQueuePanel } from "@/components/lead/WorkQueuePanel";
import { LeadTrendChart } from "@/components/dashboard/LeadJourneyPanel";
import { LeadImportModal } from "@/components/lead/LeadImportModal";
import { BulkEmailCampaignModal } from "@/components/lead/BulkEmailCampaignModal";
import { BulkWhatsAppCampaignModal } from "@/components/lead/BulkWhatsAppCampaignModal";
import { NotificationBell } from "@/components/NotificationBell";
import {
  STAGE_LABEL,
  STAGE_STYLE,
  SOURCE_LABEL,
  SOURCE_TABS,
  SOURCE_COLORS,
  initials,
  relativeTime,
  inr,
  formatPct,
  leadScore,
  scoreStyle,
} from "@/lib/leadUi";
import { isUuid, normalizeOwnerFilter } from "@/lib/ids";

const AUTOMATIONS = [
  {
    key: "first-call",
    title: "First call",
    body: "A new lead creates a first-call task for its owner, due five minutes later.",
  },
  {
    key: "interested",
    title: "Interested",
    body: "Interested schedules follow-ups on day 1, 3, 8, and 15. Open ones are replaced, not duplicated.",
  },
  {
    key: "quotation",
    title: "Quotation",
    body: "A quotation schedules one follow-up, two days after the lead was created.",
  },
  {
    key: "booking",
    title: "Booking",
    body: "A confirmed booking cancels the open follow-ups on that lead.",
  },
  {
    key: "assignment",
    title: "Assignment",
    body: "Meta and website leads auto-assign to sales. Same trek or campaign sticks to one owner so the queue does not spray. Manual add still works.",
  },
  {
    key: "bulk-email",
    title: "Bulk email",
    body: "Managers select leads and queue an inline email campaign. Consent and suppressions are checked before each send.",
  },
  {
    key: "bulk-whatsapp",
    title: "Bulk WhatsApp",
    body: "Managers select leads and queue an inline WhatsApp campaign. Consent and WA suppressions are checked before each send.",
  },
];

function monthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    from: fmt(from),
    to: fmt(to),
    label: from.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })
      + " – "
      + to.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" }),
  };
}

function todayIso() {
  const n = new Date();
  const y = n.getFullYear();
  const m = String(n.getMonth() + 1).padStart(2, "0");
  const d = String(n.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Local calendar next day as YYYY-MM-DD (for exclusive `to` bounds). */
function nextDayIso(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function shiftDayIso(day: string, delta: number) {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

type LeadAgeFilter = "all" | "new" | "old";

function Donut({ slices }: { slices: { key: string; label: string; value: number; color: string }[] }) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  let angle = -90;
  const paths = slices.map((slice) => {
    const sweep = (slice.value / total) * 360;
    const start = angle;
    angle += sweep;
    const r = 54;
    const cx = 70;
    const cy = 70;
    const rad = (deg: number) => (deg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad(start));
    const y1 = cy + r * Math.sin(rad(start));
    const x2 = cx + r * Math.cos(rad(start + sweep));
    const y2 = cy + r * Math.sin(rad(start + sweep));
    const large = sweep > 180 ? 1 : 0;
    return {
      ...slice,
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`,
      pct: (slice.value / total) * 100,
    };
  });
  // Stack chart above legend — side-by-side crushed labels in the 4-col leads grid.
  return (
    <div className="flex flex-col gap-4">
      <svg viewBox="0 0 140 140" className="mx-auto h-32 w-32 shrink-0" aria-hidden>
        {paths.map((p) => (
          <path key={p.key} d={p.d} fill={p.color} opacity={0.92} />
        ))}
        <circle cx="70" cy="70" r="28" fill="white" />
        <text x="70" y="66" textAnchor="middle" fill="#64748b" fontSize="9">
          Sources
        </text>
        <text x="70" y="82" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="700">
          {total}
        </text>
      </svg>
      <ul className="space-y-2">
        {paths.map((p) => (
          <li
            key={p.key}
            className="grid grid-cols-[0.5rem_minmax(0,1fr)_auto] items-center gap-x-2 text-xs"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: p.color }}
              aria-hidden
            />
            <span className="truncate text-slate-600" title={p.label}>
              {p.label}
            </span>
            <span className="shrink-0 tabular-nums text-slate-800">
              <span className="font-semibold">{formatPct(p.pct)}</span>
              <span className="ml-1.5 text-slate-400">{p.value}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FunnelBars({ stages }: { stages: { label: string; count: number; color: string }[] }) {
  const max = Math.max(...stages.map((s) => s.count), 1);
  return (
    <div className="space-y-2.5">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].count : 0;
        return (
          <div key={s.label} className="flex items-center gap-2">
            <div className="w-[6.5rem] shrink-0 text-[11px] leading-snug text-slate-500">{s.label}</div>
            <div className="h-6 min-w-0 flex-1 rounded bg-slate-100">
              <div
                className="flex h-6 items-center rounded px-2 text-[10px] font-semibold text-white"
                style={{ width: `${Math.max(18, (s.count / max) * 100)}%`, background: s.color, opacity: 1 - i * 0.06 }}
              >
                {s.count.toLocaleString("en-IN")}
              </div>
            </div>
            <div className="w-10 shrink-0 text-right text-[10px] tabular-nums text-slate-400" title="Of the previous step">
              {i > 0 && prev > 0 ? formatPct((s.count / prev) * 100) : ""}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LeadsManagement() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const canWrite = canWriteLeads(user?.role);
  const canReassign = canManageTeam(user?.role);
  const canDelete = canDeleteLeads(user?.role);
  const canBulkEmail = canManageTeam(user?.role);
  const range = useMemo(() => monthRange(), []);
  const [search, setSearch] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [sourceTab, setSourceTab] = useState("all");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [salesUsers, setSalesUsers] = useState<SalesUser[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [journey, setJourney] = useState<LeadJourney | null>(null);
  const [journeyStatus, setJourneyStatus] = useState<"loading" | "ready" | "error">("loading");
  const [sourceBook, setSourceBook] = useState<LeadSourceBookRow[]>([]);
  const [campaignRows, setCampaignRows] = useState<CampaignAttributionRow[]>([]);
  const [queueRun, setQueueRun] = useState<{ items: WorkQueueItem[]; index: number; worked: string[] } | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [showBulkWhatsApp, setShowBulkWhatsApp] = useState(false);
  const [campaignNotice, setCampaignNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    source: true,
    trek: true,
    travel: true,
    stage: true,
    score: true,
    owner: true,
    activity: true,
    followUp: true,
  });
  const [heatFilter, setHeatFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState<"all" | "with-date" | "batch-assigned" | "needs-batch" | "booked">("all");
  const [periodAll, setPeriodAll] = useState(false);
  /** Day-by-day created_at filter (YYYY-MM-DD). Empty = month / all. */
  const [dayFilter, setDayFilter] = useState("");
  /** New = created on day (or today); Old = created before that day. */
  const [ageFilter, setAgeFilter] = useState<LeadAgeFilter>("all");
  const tripsById = useMemo(
    () => new Map((trips as (Trip & { id?: string })[]).filter((t) => t.id).map((t) => [t.id as string, t])),
    [trips],
  );

  useEffect(() => {
    const focus = searchParams.get("focus");
    if (focus && isUuid(focus)) setSelectedId(focus);
    const status = searchParams.get("status");
    if (status) {
      setStatusFilter(status.toUpperCase());
      setPage(0);
    }
    const period = searchParams.get("period");
    if (period === "all") setPeriodAll(true);
    else if (period === "month") setPeriodAll(false);
    const day = searchParams.get("day");
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setDayFilter(day);
      setPeriodAll(false);
      setShowFilters(true);
      setPage(0);
    }
    const age = searchParams.get("age");
    if (age === "new" || age === "old" || age === "all") {
      setAgeFilter(age);
      if (age !== "all") {
        setShowFilters(true);
        setPage(0);
      }
    }
    const ownerId = normalizeOwnerFilter(searchParams.get("ownerId"));
    if (canReassign) {
      setOwnerFilter(ownerId);
      if (ownerId) setPage(0);
    }
  }, [searchParams, canReassign]);

  useEffect(() => {
    api.getTrips().then(setTrips).catch(() => setTrips([]));
    api.getSalesUsers().then(setSalesUsers).catch(() => setSalesUsers([]));
    api.getDashboardSummary("month").then(setSummary).catch(() => setSummary(null));
  }, []);

  useEffect(() => {
    api
      .getLeadSources()
      .then((rows) => setSourceBook(Array.isArray(rows) ? rows : []))
      .catch(() => setSourceBook([]));
    api
      .getMarketingOverview({ range: "30d" })
      .then((o) => setCampaignRows(Array.isArray(o.campaigns) ? o.campaigns : []))
      .catch(() => setCampaignRows([]));
  }, [queueRefresh]);

  const journeyOwner =
    canReassign && isUuid(ownerFilter) ? ownerFilter : undefined;
  useEffect(() => {
    const today = todayIso();
    setJourneyStatus("loading");
    api
      .getLeadJourney({ from: range.from, to: range.to < today ? range.to : today, ownerId: journeyOwner })
      .then((j) => {
        setJourney(j);
        setJourneyStatus("ready");
      })
      .catch(() => {
        setJourney(null);
        setJourneyStatus("error");
      });
  }, [range.from, range.to, journeyOwner, queueRefresh]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("leads-global-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tab = SOURCE_TABS.find((t) => t.key === sourceTab);
      const q = tableSearch.trim() || search.trim() || undefined;
      const anchorDay = dayFilter || (ageFilter !== "all" ? todayIso() : "");
      let dateBounds: { from?: string; to?: string } = {};
      if (ageFilter === "new") {
        const day = anchorDay || todayIso();
        dateBounds = {
          from: `${day}T00:00:00Z`,
          to: `${nextDayIso(day)}T00:00:00Z`,
        };
      } else if (ageFilter === "old") {
        const day = anchorDay || todayIso();
        dateBounds = { to: `${day}T00:00:00Z` };
      } else if (dayFilter) {
        dateBounds = {
          from: `${dayFilter}T00:00:00Z`,
          to: `${nextDayIso(dayFilter)}T00:00:00Z`,
        };
      } else if (!periodAll) {
        dateBounds = {
          from: `${range.from}T00:00:00Z`,
          to: `${range.to}T23:59:59Z`,
        };
      }
      const params: LeadListParams = {
        page,
        size: 20,
        search: q,
        source: tab?.source,
        heat: heatFilter || undefined,
        status: statusFilter || undefined,
        ownerId: canReassign && isUuid(ownerFilter) ? ownerFilter : undefined,
        ...dateBounds,
      };
      const res = await api.getLeads(params);
      setLeads(res.content);
      setTotal(res.totalElements);
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load leads");
    } finally {
      setLoading(false);
    }
  }, [
    page,
    search,
    tableSearch,
    sourceTab,
    heatFilter,
    statusFilter,
    ownerFilter,
    canReassign,
    range.from,
    range.to,
    periodAll,
    dayFilter,
    ageFilter,
  ]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const visibleLeads = useMemo(() => {
    if (batchFilter === "all") return leads;
    return leads.filter((l) => {
      if (batchFilter === "with-date") return Boolean(l.travelDate);
      if (batchFilter === "batch-assigned") return Boolean(l.preferredBatchId);
      if (batchFilter === "needs-batch")
        return l.status !== "LOST" && l.status !== "BOOKING_CONFIRMED" && !l.activeBookingId && !l.preferredBatchId;
      if (batchFilter === "booked")
        return l.status === "BOOKING_CONFIRMED" || Boolean(l.activeBookingId);
      return true;
    });
  }, [leads, batchFilter]);

  /** Full-book source mix so Meta / Google / WhatsApp stretch across the donut (not just the current page). */
  const bySource = useMemo(() => {
    if (sourceBook.length > 0) {
      return sourceBook
        .filter((r) => Number(r.total) > 0)
        .map((r) => {
          const key = String(r.source ?? "OTHER");
          return {
            key,
            label: SOURCE_LABEL[key] ?? key,
            value: Number(r.total ?? 0),
            booked: Number(r.booked ?? 0),
            color: SOURCE_COLORS[key] ?? "#94a3b8",
          };
        })
        .sort((a, b) => b.value - a.value);
    }
    const rows = journey?.sources ?? [];
    if (rows.length > 0) {
      return rows.map((r) => {
        const key = String(r.source ?? "OTHER");
        return {
          key,
          label: SOURCE_LABEL[key] ?? key,
          value: Number(r.created ?? 0),
          booked: Number(r.booked ?? 0),
          color: SOURCE_COLORS[key] ?? "#94a3b8",
        };
      });
    }
    const counts = new Map<string, number>();
    for (const l of leads) counts.set(l.source ?? "OTHER", (counts.get(l.source ?? "OTHER") ?? 0) + 1);
    return [...counts.entries()].map(([key, value]) => ({
      key,
      label: SOURCE_LABEL[key] ?? key,
      value,
      booked: 0,
      color: SOURCE_COLORS[key] ?? "#94a3b8",
    }));
  }, [sourceBook, journey, leads]);

  /** Reached-stage funnel for leads created this month (a lead quoted then lost still counts as quoted). */
  const funnelStages = useMemo(() => {
    const f = journey?.funnel;
    const colors = ["#0ea5e9", "#38bdf8", "#f97316", "#8b5cf6", "#22c55e"];
    if (f) {
      return [
        { label: "Created", count: f.created, status: "" },
        { label: "Contacted", count: f.contacted, status: "" },
        { label: STAGE_LABEL.INTERESTED, count: f.qualified, status: "INTERESTED" },
        { label: STAGE_LABEL.QUOTATION_SENT, count: f.quoted, status: "QUOTATION_SENT" },
        { label: STAGE_LABEL.BOOKING_CONFIRMED, count: f.booked, status: "BOOKING_CONFIRMED" },
      ].map((s, i) => ({ ...s, color: colors[i] }));
    }
    return ["NEW", "INTERESTED", "QUOTATION_SENT", "BOOKING_CONFIRMED"].map((code, i) => ({
      label: STAGE_LABEL[code],
      count: leads.filter((l) => l.status === code).length,
      status: code,
      color: colors[i],
    }));
  }, [journey, leads]);

  const campaigns = useMemo(() => {
    if (campaignRows.length > 0) {
      const ranked = [...campaignRows].sort((a, b) => b.leads - a.leads).slice(0, 5);
      const max = Math.max(...ranked.map((r) => r.leads), 1);
      return ranked.map((r) => {
        const src = String(r.source ?? "OTHER");
        const label =
          r.campaignKey && r.campaignKey !== "untagged"
            ? r.campaignKey
            : SOURCE_LABEL[src] ?? src;
        return {
          name: label,
          leads: r.leads,
          booked: r.booked,
          color: SOURCE_COLORS[src] ?? "#94a3b8",
          width: (r.leads / max) * 100,
        };
      });
    }
    const ranked = [...bySource].sort((a, b) => b.value - a.value).slice(0, 5);
    const max = Math.max(...ranked.map((r) => r.value), 1);
    return ranked.map((r) => ({
      name: r.label,
      leads: r.value,
      booked: r.booked,
      color: r.color,
      width: (r.value / max) * 100,
    }));
  }, [campaignRows, bySource]);

  const totalLeads = Number(summary?.totalLeads ?? total);
  const newLeads = Number(summary?.newLeads ?? 0);
  const qualified = Number(summary?.interested ?? 0);
  const booked = Number(summary?.bookingConfirmed ?? 0);
  const conv = totalLeads > 0 ? (booked / totalLeads) * 100 : 0;

  const startQueue = useCallback((items: WorkQueueItem[]) => {
    if (!items.length) return;
    setQueueNotice(null);
    setQueueRun({ items, index: 0, worked: [] });
    setSelectedId(items[0].leadId);
  }, []);

  const queueAutostarted = useRef(false);
  useEffect(() => {
    if (queueAutostarted.current || searchParams.get("queue") !== "start" || !canWrite) return;
    queueAutostarted.current = true;
    window.history.replaceState(null, "", "/leads");
    api
      .getWorkQueue({ limit: 200 })
      .then((q) => {
        if (q.items.length) startQueue(q.items);
        else setQueueNotice("Your queue is clear. Nothing is waiting on a first call or a follow-up.");
      })
      .catch(() => undefined);
  }, [searchParams, canWrite, startQueue]);

  const finishQueue = useCallback((run: { items: WorkQueueItem[]; worked: string[] }) => {
    setQueueRun(null);
    setSelectedId(null);
    setQueueRefresh((k) => k + 1);
    setQueueNotice(
      `Queue finished: ${run.worked.length} of ${run.items.length} lead${run.items.length === 1 ? "" : "s"} worked. ` +
        "The queue below shows what is still waiting.",
    );
  }, []);

  const moveQueue = useCallback(
    (delta: number) => {
      if (!queueRun) return;
      const next = queueRun.index + delta;
      if (next >= queueRun.items.length) {
        finishQueue(queueRun);
        return;
      }
      if (next < 0) return;
      setQueueRun({ ...queueRun, index: next });
      setSelectedId(queueRun.items[next].leadId);
    },
    [queueRun, finishQueue],
  );

  const openLead = useCallback((id: string) => {
    setQueueRun(null);
    setSelectedId(id);
  }, []);

  const onDrawerChanged = useCallback(() => {
    void load();
    setQueueRefresh((k) => k + 1);
    setQueueRun((run) => {
      if (!run) return run;
      const id = run.items[run.index]?.leadId;
      return id && !run.worked.includes(id) ? { ...run, worked: [...run.worked, id] } : run;
    });
  }, [load]);

  const queueNav =
    queueRun && selectedId === queueRun.items[queueRun.index]?.leadId
      ? {
          position: queueRun.index + 1,
          total: queueRun.items.length,
          worked: queueRun.worked.length,
          item: queueRun.items[queueRun.index],
          onPrev: queueRun.index > 0 ? () => moveQueue(-1) : undefined,
          onNext: () => moveQueue(1),
          onExit: () => finishQueue(queueRun),
        }
      : undefined;
  const revenue = Number(summary?.revenue ?? 0);

  const kpis = [
    {
      label: "Total Leads",
      value: totalLeads.toLocaleString("en-IN"),
      note: "In the current book",
      onClick: () => {
        setStatusFilter("");
        setPeriodAll(true);
        setPage(0);
      },
    },
    {
      label: "New Leads (This Month)",
      value: newLeads.toLocaleString("en-IN"),
      note: "Status NEW",
      onClick: () => {
        setStatusFilter("NEW");
        setPeriodAll(false);
        setPage(0);
      },
    },
    {
      label: "Qualified Leads",
      value: qualified.toLocaleString("en-IN"),
      note: "In the Interested stage now",
      onClick: () => {
        setStatusFilter("INTERESTED");
        setPeriodAll(true);
        setPage(0);
      },
    },
    {
      label: "Converted to Bookings",
      value: booked.toLocaleString("en-IN"),
      note: `${formatPct(conv)} of these leads`,
      onClick: () => {
        setStatusFilter("BOOKING_CONFIRMED");
        setPeriodAll(true);
        setPage(0);
      },
    },
    {
      label: "Total Revenue from Leads",
      value: inr(revenue),
      note: summary?.revenue == null ? "No revenue recorded" : "Recorded on the book",
    },
  ];

  function toggleAll() {
    if (selected.size === leads.length) setSelected(new Set());
    else setSelected(new Set(leads.map((l) => l.id as string).filter(Boolean)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain bg-slate-50 [-webkit-overflow-scrolling:touch]">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur md:px-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              id="leads-global-search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search leads…"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none ring-sky-500 focus:bg-white focus:ring-2"
            />
            <div className="flex items-center gap-2">
              {canWrite && (
                <button
                  onClick={() => setShowForm(true)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-lg font-bold text-white hover:bg-sky-700"
                  title="Quick add lead"
                >
                  +
                </button>
              )}
              <a href="tel:" className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50" title="Phone">
                ☎
              </a>
              <a href="mailto:" className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50" title="Email">
                ✉
              </a>
              <div className="hidden md:block">
                <NotificationBell placement="top" />
              </div>
              {user && (
                <div className="hidden items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 sm:flex">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-100 text-[10px] font-bold text-sky-700">
                    {initials(user.fullName)}
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-slate-800">{user.fullName}</div>
                    <div className="text-slate-400">{user.role}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="space-y-5 p-3 md:p-5">
          <div className="hidden text-xs text-slate-400 md:block">
            Leads & Sales <span className="mx-1">›</span>{" "}
            <span className="font-medium text-slate-600">Lead Management</span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900 md:text-2xl">Leads</h1>
              <p className="text-sm text-slate-500">
                Capture, call, follow up, and convert from every channel.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600">
                {range.label}
              </div>
              {canWrite && (
                <>
                  <button
                    onClick={() => setShowForm(true)}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    + Add Lead
                  </button>
                  <button
                    onClick={() => setShowImport(true)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
                  >
                    Import Leads ▾
                  </button>
                </>
              )}
            </div>
          </div>

          {(statusFilter || periodAll || dayFilter || ageFilter !== "all") && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <span className="font-semibold">Active list filter:</span>
              {statusFilter && <span>Status = {STAGE_LABEL[statusFilter] || statusFilter}</span>}
              {ageFilter === "new" && <span>Age = new leads (created that day)</span>}
              {ageFilter === "old" && <span>Age = older leads (before that day)</span>}
              {dayFilter && <span>Day = {dayFilter}</span>}
              {periodAll && !dayFilter && ageFilter === "all" && <span>Period = all dates</span>}
              <button
                type="button"
                className="ml-auto font-semibold underline"
                onClick={() => {
                  setStatusFilter("");
                  setPeriodAll(false);
                  setDayFilter("");
                  setAgeFilter("all");
                  setPage(0);
                }}
              >
                Clear
              </button>
            </div>
          )}

          {queueNotice && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span>{queueNotice}</span>
              <button type="button" onClick={() => setQueueNotice(null)} className="font-semibold underline">
                Dismiss
              </button>
            </div>
          )}

          {canWrite && (
            <WorkQueuePanel
              ownerId={canReassign ? ownerFilter || undefined : undefined}
              isTeam={canReassign}
              salesUsers={salesUsers}
              refreshKey={queueRefresh}
              running={queueRun !== null}
              onStart={startQueue}
              onOpen={openLead}
              onOwnerChange={(id) => {
                setOwnerFilter(normalizeOwnerFilter(id));
                setPage(0);
              }}
            />
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {kpis.map((k) => (
              <button
                key={k.label}
                type="button"
                disabled={!k.onClick}
                onClick={k.onClick}
                className={`flex min-h-[7.25rem] flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm ${
                  k.onClick ? "cursor-pointer transition hover:border-sky-300 hover:bg-sky-50/40" : ""
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{k.label}</div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{k.value}</div>
                <div className="mt-auto pt-2 text-xs leading-snug text-slate-500">{k.note}</div>
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">Leads by Source</h3>
              <p className="mb-3 text-[11px] text-slate-400">
                Full book by channel (Meta, Google, Instagram, Website, and more)
              </p>
              {bySource.length ? <Donut slices={bySource} /> : <p className="text-xs text-slate-400">No leads in this view.</p>}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">Leads Funnel</h3>
              <p className="mb-3 text-[11px] text-slate-400">Leads created this month and how far they got</p>
              <FunnelBars stages={funnelStages} />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">Lead Trend</h3>
              <p className="mb-3 text-[11px] text-slate-400">
                New leads per day; green dot = booking. Click a day to list its leads.
              </p>
              {journeyStatus === "ready" && journey ? (
                <LeadTrendChart
                  trend={journey.trend}
                  granularity={journey.granularity}
                  onPickDay={(day) => {
                    setDayFilter(day);
                    setAgeFilter("all");
                    setPeriodAll(false);
                    setShowFilters(true);
                    setPage(0);
                  }}
                />
              ) : journeyStatus === "error" ? (
                <p className="text-xs text-slate-400">Could not load trend. Refresh or try again.</p>
              ) : (
                <p className="text-xs text-slate-400">Loading trend…</p>
              )}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold text-slate-800">Top Performing Campaigns</h3>
              <ul className="space-y-2.5">
                {campaigns.length === 0 && <li className="text-xs text-slate-400">No campaign data yet</li>}
                {campaigns.map((c) => (
                  <li key={c.name}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 font-medium text-slate-700">{c.name}</span>
                      <span className="shrink-0 text-slate-500">
                        {c.leads} leads
                        {c.booked > 0 && (
                          <span className="ml-1 font-semibold text-emerald-700">
                            · {c.booked} booked ({formatPct((c.booked / Math.max(1, c.leads)) * 100)})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100">
                      <div className="h-1.5 rounded-full" style={{ width: `${c.width}%`, background: c.color }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0">
                {SOURCE_TABS.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => {
                      setSourceTab(t.key);
                      setPage(0);
                    }}
                    className={`shrink-0 rounded-t-lg px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                      sourceTab === t.key ? "bg-sky-50 text-sky-700" : "text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="relative mb-2 flex flex-wrap items-center gap-2">
                <input
                  value={tableSearch}
                  onChange={(e) => {
                    setTableSearch(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Search leads…"
                  className="min-w-[10rem] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs lg:flex-none"
                />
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
                  <div className="absolute right-0 top-9 z-20 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    {(
                      [
                        ["source", "Source"],
                        ["trek", "Trek interest"],
                        ["travel", "Travel Date & Batch"],
                        ["stage", "Stage"],
                        ["score", "Score"],
                        ["owner", "Assigned to"],
                        ["activity", "Last activity"],
                        ["followUp", "Next follow up"],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={() =>
                            setVisibleCols((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {showFilters && (
              <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Age</span>
                  {(
                    [
                      { key: "all", label: "All leads" },
                      { key: "new", label: "New leads" },
                      { key: "old", label: "Older leads" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setAgeFilter(opt.key);
                        if (opt.key !== "all" && !dayFilter) setDayFilter(todayIso());
                        setPeriodAll(false);
                        setPage(0);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        ageFilter === opt.key
                          ? "bg-sky-600 text-white"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Day</span>
                  <button
                    type="button"
                    onClick={() => {
                      const base = dayFilter || todayIso();
                      setDayFilter(shiftDayIso(base, -1));
                      setPeriodAll(false);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600"
                    title="Previous day"
                  >
                    ←
                  </button>
                  <input
                    type="date"
                    value={dayFilter || todayIso()}
                    onChange={(e) => {
                      setDayFilter(e.target.value);
                      setPeriodAll(false);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const base = dayFilter || todayIso();
                      setDayFilter(shiftDayIso(base, 1));
                      setPeriodAll(false);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600"
                    title="Next day"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDayFilter(todayIso());
                      setPeriodAll(false);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                  >
                    Today
                  </button>
                  {dayFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setDayFilter("");
                        if (ageFilter === "all") setPage(0);
                        else setPage(0);
                      }}
                      className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 underline"
                    >
                      Clear day
                    </button>
                  )}
                  <span className="text-[11px] text-slate-500">
                    {ageFilter === "new"
                      ? "Shows leads created on this day."
                      : ageFilter === "old"
                        ? "Shows leads created before this day."
                        : dayFilter
                          ? "Shows leads created on this day."
                          : "Default: this calendar month."}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">All stages</option>
                    {Object.entries(STAGE_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={heatFilter}
                    onChange={(e) => {
                      setHeatFilter(e.target.value);
                      setPage(0);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">All scores / heat</option>
                    <option value="HOT">Hot</option>
                    <option value="WARM">Warm</option>
                    <option value="COLD">Cold</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/40 px-4 py-2 text-xs">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Date &amp; Batch Readiness:
              </span>
              {(
                [
                  ["all", "All"],
                  ["needs-batch", "Needs Batch Match"],
                  ["with-date", "Has Travel Date"],
                  ["batch-assigned", "Assigned to Batch"],
                  ["booked", "Converted / Booked"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBatchFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    batchFilter === key
                      ? "bg-sky-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-b border-sky-100 bg-sky-50 px-4 py-2 text-xs text-sky-800">
                <span className="font-semibold">{selected.size} selected</span>
                {canBulkEmail ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowBulkEmail(true)}
                      className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      Email campaign
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBulkWhatsApp(true)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      WhatsApp campaign
                    </button>
                  </>
                ) : (
                  <span className="text-sky-600">Managers can launch bulk email / WhatsApp from here</span>
                )}
              </div>
            )}

            {campaignNotice && (
              <p className="m-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{campaignNotice}</p>
            )}

            {error && <p className="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="space-y-3 p-3 md:hidden">
              {loading && <p className="py-8 text-center text-sm text-slate-400">Loading leads…</p>}
              {!loading && visibleLeads.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-400">No leads in this view</p>
              )}
              {visibleLeads.map((lead) => {
                const trip = lead.tripId ? tripsById.get(lead.tripId) : undefined;
                const status = lead.status ?? "NEW";
                const id = lead.id as string;
                const phone = lead.whatsappNumber || lead.mobileNumber;
                const wa = phone ? `https://wa.me/${String(phone).replace(/\D/g, "")}` : undefined;
                return (
                  <button
                    key={`m-${id}`}
                    type="button"
                    onClick={() => openLead(id)}
                    className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{lead.customerName}</div>
                        <div className="mt-0.5 text-sm text-slate-500">{lead.mobileNumber}</div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STAGE_STYLE[status]}`}>
                        {STAGE_LABEL[status] ?? status}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                      <span>{SOURCE_LABEL[lead.source ?? ""] ?? lead.source}</span>
                      <span>·</span>
                      <span className="truncate">{trip?.name || lead.destination || "No trek yet"}</span>
                    </div>
                    {(lead.followUpAt || lead.followUpDate) && (
                      <div className="mt-2 text-xs font-medium text-amber-700">
                        Follow-up{" "}
                        {lead.followUpAt
                          ? new Date(lead.followUpAt).toLocaleString("en-IN", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : lead.followUpDate}
                      </div>
                    )}
                    <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
                      <a href={`tel:${lead.mobileNumber}`} className="rounded-lg border px-3 py-2 text-xs font-semibold text-slate-700">
                        Call
                      </a>
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
                          WhatsApp
                        </a>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="w-10 px-3 py-3">
                      <input type="checkbox" checked={visibleLeads.length > 0 && selected.size === visibleLeads.length} onChange={toggleAll} />
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap">Name</th>
                    {visibleCols.source && <th className="px-3 py-3 whitespace-nowrap">Source</th>}
                    {visibleCols.trek && <th className="px-3 py-3 whitespace-nowrap">Trek interest</th>}
                    {visibleCols.travel && <th className="px-3 py-3 whitespace-nowrap">Travel Date &amp; Batch</th>}
                    {visibleCols.stage && <th className="px-3 py-3 whitespace-nowrap">Stage</th>}
                    {visibleCols.score && <th className="px-3 py-3 whitespace-nowrap">Score</th>}
                    {visibleCols.owner && <th className="px-3 py-3 whitespace-nowrap">Assigned to</th>}
                    {visibleCols.activity && <th className="px-3 py-3 whitespace-nowrap">Last activity</th>}
                    {visibleCols.followUp && <th className="px-3 py-3 whitespace-nowrap">Next follow up</th>}
                    <th className="w-[165px] px-3 py-3 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td
                        colSpan={3 + Object.values(visibleCols).filter(Boolean).length}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        Loading leads…
                      </td>
                    </tr>
                  )}
                  {!loading && visibleLeads.length === 0 && (
                    <tr>
                      <td
                        colSpan={3 + Object.values(visibleCols).filter(Boolean).length}
                        className="px-4 py-10 text-center text-slate-400"
                      >
                        No leads in this view
                      </td>
                    </tr>
                  )}
                  {visibleLeads.map((lead) => {
                    const trip = lead.tripId ? tripsById.get(lead.tripId) : undefined;
                    const status = lead.status ?? "NEW";
                    const score = leadScore(lead);
                    const id = lead.id as string;
                    const phone = lead.whatsappNumber || lead.mobileNumber;
                    const wa = phone ? `https://wa.me/${String(phone).replace(/\D/g, "")}` : undefined;
                    return (
                      <tr
                        key={id}
                        onClick={() => openLead(id)}
                        className={`cursor-pointer border-t border-slate-50 hover:bg-sky-50/40 ${
                          selectedId === id ? "bg-sky-50/70" : ""
                        }`}
                      >
                        <td className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={selected.has(id)} onChange={() => toggleOne(id)} />
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[11px] font-bold text-sky-700">
                              {initials(lead.customerName)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-900">{lead.customerName}</div>
                              <div className="truncate text-xs text-slate-400">{lead.mobileNumber}</div>
                            </div>
                          </div>
                        </td>
                        {visibleCols.source && (
                          <td className="px-3 py-3 align-middle text-slate-600">
                            <span className="line-clamp-2">{SOURCE_LABEL[lead.source ?? ""] ?? lead.source}</span>
                          </td>
                        )}
                        {visibleCols.trek && (
                          <td className="px-3 py-3 align-middle text-slate-700">
                            <span className="line-clamp-2">{trip?.name || lead.destination || "—"}</span>
                            <span className="text-[11px] text-slate-400">{lead.numPersons ?? 1} pax</span>
                          </td>
                        )}
                        {visibleCols.travel && (
                          <td className="px-3 py-3 align-middle text-xs">
                            {lead.activeBookingRef ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                {lead.activeBookingRef} · {lead.activeBookingStatus}
                              </span>
                            ) : lead.preferredBatchDate ? (
                              <div>
                                <span className="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                                  Batch {lead.preferredBatchDate}
                                </span>
                              </div>
                            ) : lead.travelDate ? (
                              <div>
                                <div className="font-medium text-slate-800">{lead.travelDate}</div>
                                <div className="text-[10px] text-amber-700">Ready · needs batch</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">No date set</span>
                            )}
                          </td>
                        )}
                        {visibleCols.stage && (
                          <td className="px-3 py-3 align-middle">
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STAGE_STYLE[status]}`}>
                              {STAGE_LABEL[status] ?? status}
                            </span>
                          </td>
                        )}
                        {visibleCols.score && (
                          <td className="px-3 py-3 align-middle">
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${scoreStyle(score)}`}>
                              {score}
                            </span>
                          </td>
                        )}
                        {visibleCols.owner && (
                          <td className="px-3 py-3 align-middle">
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
                                {initials(lead.ownerName)}
                              </div>
                              <span className="truncate text-slate-700">{lead.ownerName || "Unassigned"}</span>
                            </div>
                          </td>
                        )}
                        {visibleCols.activity && (
                          <td className="px-3 py-3 align-middle text-xs text-slate-500">
                            <div className="whitespace-nowrap">{relativeTime(lead.lastContactedAt || lead.updatedAt)}</div>
                            <div className="text-slate-400">{lead.lastContactedAt ? "Contacted" : "Updated"}</div>
                          </td>
                        )}
                        {visibleCols.followUp && (
                          <td className="px-3 py-3 align-middle text-xs text-slate-600">
                            {(() => {
                              if (status === "LOST" || status === "BOOKING_CONFIRMED") {
                                return <span className="text-slate-400">Closed</span>;
                              }
                              const fu = followUpState(lead);
                              if (fu.kind === "none") return <span className="font-medium text-amber-700">None set</span>;
                              return (
                                <>
                                  <div
                                    className={`font-medium whitespace-nowrap ${
                                      fu.kind === "overdue" ? "text-rose-700" : fu.kind === "today" ? "text-amber-700" : ""
                                    }`}
                                  >
                                    {formatWhen(fu.at)}
                                  </div>
                                  <div className="text-slate-400">
                                    {fu.kind === "overdue" ? fu.label : fu.kind === "today" ? "Due today" : "Scheduled"}
                                  </div>
                                </>
                              );
                            })()}
                          </td>
                        )}
                        <td className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap gap-1">
                            {status !== "LOST" && status !== "BOOKING_CONFIRMED" && (
                              <button
                                type="button"
                                onClick={() => openLead(id)}
                                className="rounded-md bg-sky-600 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-sky-700"
                              >
                                Push Batch
                              </button>
                            )}
                            <a href={`tel:${lead.mobileNumber}`} className="rounded-md border px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-600">
                              Call
                            </a>
                            {wa && (
                              <a href={wa} target="_blank" rel="noreferrer" className="rounded-md border border-emerald-200 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-emerald-700">
                                WA
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {total > 20 && (
              <div className="flex items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm">
                <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">
                  ← Prev
                </button>
                <span className="text-slate-500">
                  Page {page + 1} · {total} leads
                </span>
                <button
                  disabled={(page + 1) * 20 >= total}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border px-3 py-1.5 disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Smart Automation & Workflows</h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {AUTOMATIONS.map((a) => (
                <div key={a.key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-2 text-sm font-semibold text-slate-900">{a.title}</div>
                  <p className="mb-3 text-xs leading-relaxed text-slate-500">{a.body}</p>
                  <Link href="/automations" className="text-[11px] font-semibold text-sky-700 hover:underline">
                    Open the queue
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {selectedId && (
        <LeadDetailDrawer
          leadId={selectedId}
          trips={trips}
          salesUsers={salesUsers}
          canWrite={canWrite}
          canReassign={canReassign}
          canDelete={canDelete}
          queue={queueNav}
          onClose={() => (queueRun ? finishQueue(queueRun) : setSelectedId(null))}
          onChanged={onDrawerChanged}
        />
      )}

      {showForm && canWrite && (
        <LeadForm
          trips={trips}
          onCreated={() => {
            setPage(0);
            load();
          }}
          onClose={() => setShowForm(false)}
        />
      )}

      {showImport && canWrite && (
        <LeadImportModal
          onClose={() => setShowImport(false)}
          onDone={() => {
            setPage(0);
            load();
          }}
        />
      )}

      {showBulkEmail && canBulkEmail && (
        <BulkEmailCampaignModal
          leadIds={[...selected]}
          leads={leads}
          onClose={() => setShowBulkEmail(false)}
          onLaunched={(campaign: EmailCampaignSummary) => {
            setShowBulkEmail(false);
            setSelected(new Set());
            setCampaignNotice(
              `Queued email “${campaign.name}” · ${campaign.totalRecipients} recipients · ${campaign.deliveryMode} · ${campaign.status}`,
            );
            setError(null);
          }}
        />
      )}

      {showBulkWhatsApp && canBulkEmail && (
        <BulkWhatsAppCampaignModal
          leadIds={[...selected]}
          leads={leads}
          onClose={() => setShowBulkWhatsApp(false)}
          onLaunched={(campaign: WhatsAppCampaignSummary) => {
            setShowBulkWhatsApp(false);
            setSelected(new Set());
            setCampaignNotice(
              `Queued WhatsApp “${campaign.name}” · ${campaign.totalRecipients} recipients · ${campaign.deliveryMode} · ${campaign.status}`,
            );
            setError(null);
          }}
        />
      )}
    </div>
  );
}
