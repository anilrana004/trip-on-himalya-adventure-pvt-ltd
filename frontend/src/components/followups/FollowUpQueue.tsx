"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type Lead, type SalesUser } from "@/lib/api";
import { STAGE_LABEL, STAGE_STYLE, SOURCE_LABEL, relativeTime } from "@/lib/leadUi";
import {
  DeskModal,
  NotesForm,
  RescheduleForm,
  daysAgo,
  fmtDateTime,
  fmtTime,
  heatLabel,
  titleCaseName,
} from "./shared";

type Bucket = "OVERDUE" | "TODAY" | "UPCOMING" | "COMPLETED";
type AgeKey = "all" | "d1" | "d3" | "d7" | "d8";
type SortKey = "oldest" | "hot" | "newest";

const BUCKETS: { key: Bucket; label: string; hint: string; active: string; count: string }[] = [
  { key: "OVERDUE", label: "Overdue", hint: "Call first", active: "border-rose-600 bg-rose-50 text-rose-950", count: "text-rose-700" },
  { key: "TODAY", label: "Today", hint: "Due now", active: "border-amber-600 bg-amber-50 text-amber-950", count: "text-amber-800" },
  { key: "UPCOMING", label: "Upcoming", hint: "Next 7 days", active: "border-sky-600 bg-sky-50 text-sky-950", count: "text-sky-800" },
  { key: "COMPLETED", label: "Completed", hint: "Last 14 days", active: "border-emerald-600 bg-emerald-50 text-emerald-950", count: "text-emerald-800" },
];

const AGE_CHIPS: { key: AgeKey; label: string }[] = [
  { key: "all", label: "Any age" },
  { key: "d1", label: "Under 2 days" },
  { key: "d3", label: "2–3 days" },
  { key: "d7", label: "4–7 days" },
  { key: "d8", label: "8+ days" },
];

function ageKeyOf(lead: Lead): AgeKey {
  const d = daysAgo(lead.followUpAt);
  if (d < 2) return "d1";
  if (d < 4) return "d3";
  if (d < 8) return "d7";
  return "d8";
}

const GROUP_PREVIEW = 8;

export function FollowUpQueue({
  isManager,
  ownerId,
  onOwnerChange,
  salesUsers,
  initialBucket = "OVERDUE",
  onMutated,
}: {
  isManager: boolean;
  ownerId: string;
  onOwnerChange: (id: string) => void;
  salesUsers: SalesUser[];
  initialBucket?: Bucket;
  onMutated?: () => void;
}) {
  const [bucket, setBucket] = useState<Bucket>(initialBucket);
  const [lists, setLists] = useState<Record<Bucket, Lead[]>>({
    OVERDUE: [],
    TODAY: [],
    UPCOMING: [],
    COMPLETED: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [heat, setHeat] = useState<"all" | "HOT" | "WARM" | "COLD">("all");
  const [age, setAge] = useState<AgeKey>("all");
  const [sort, setSort] = useState<SortKey>("oldest");
  const [grouped, setGrouped] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [completeLead, setCompleteLead] = useState<Lead | null>(null);
  const [rescheduleLead, setRescheduleLead] = useState<Lead | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api.getTodayFollowUps(ownerId || undefined);
      setLists({
        OVERDUE: d.overdue ?? [],
        TODAY: d.dueToday ?? [],
        UPCOMING: d.upcoming ?? [],
        COMPLETED: d.completed ?? [],
      });
      setSelected(new Set());
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const base = lists[bucket];

  const ageCounts = useMemo(() => {
    const c: Record<AgeKey, number> = { all: base.length, d1: 0, d3: 0, d7: 0, d8: 0 };
    if (bucket === "OVERDUE") for (const l of base) c[ageKeyOf(l)] += 1;
    return c;
  }, [base, bucket]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = base.filter((l) => {
      if (heat !== "all" && (l.heat || "COLD") !== heat) return false;
      if (bucket === "OVERDUE" && age !== "all" && ageKeyOf(l) !== age) return false;
      if (!q) return true;
      return [l.customerName, l.mobileNumber, l.whatsappNumber, l.destination, l.ownerName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    const stamp = (l: Lead) => Date.parse((bucket === "COMPLETED" ? l.followUpCompletedAt : l.followUpAt) || "") || 0;
    const heatRank = (l: Lead) => (l.heat === "HOT" ? 0 : l.heat === "WARM" ? 1 : 2);
    out.sort((a, b) => {
      if (sort === "hot") return heatRank(a) - heatRank(b) || stamp(a) - stamp(b);
      if (sort === "newest") return stamp(b) - stamp(a);
      return bucket === "COMPLETED" ? stamp(b) - stamp(a) : stamp(a) - stamp(b);
    });
    return out;
  }, [base, bucket, heat, age, search, sort]);

  const groups = useMemo(() => {
    const m = new Map<string, { id: string; name: string; leads: Lead[] }>();
    for (const l of rows) {
      const id = l.ownerId || "none";
      const g = m.get(id) ?? { id, name: l.ownerName || "Unassigned", leads: [] };
      g.leads.push(l);
      m.set(id, g);
    }
    return [...m.values()].sort((a, b) => b.leads.length - a.leads.length || a.name.localeCompare(b.name));
  }, [rows]);

  const showGroups = isManager && grouped && !ownerId && groups.length > 0;
  const canSelect = isManager && bucket !== "COMPLETED";

  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  async function completeOne(lead: Lead, notes: string) {
    if (!lead.id) return;
    setBusyId(lead.id);
    setError(null);
    try {
      await api.completeLeadFollowUp(lead.id, notes.trim() ? { notes: notes.trim() } : undefined);
      setCompleteLead(null);
      await load();
      onMutated?.();
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusyId(null);
    }
  }

  async function rescheduleOne(lead: Lead, atLocal: string, notes: string) {
    if (!lead.id) return;
    const at = new Date(atLocal);
    if (Number.isNaN(at.getTime())) {
      setError("Pick a valid follow-up date and time");
      return;
    }
    setBusyId(lead.id);
    setError(null);
    try {
      await api.rescheduleLeadFollowUp(lead.id, {
        followUpAt: at.toISOString(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setRescheduleLead(null);
      await load();
      onMutated?.();
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusyId(null);
    }
  }

  async function rescheduleBulk(atLocal: string, notes: string) {
    const at = new Date(atLocal);
    if (Number.isNaN(at.getTime())) {
      setError("Pick a valid follow-up date and time");
      return;
    }
    setBusyId("bulk");
    setError(null);
    const ids = [...selected];
    const failed: string[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      await Promise.all(
        ids.slice(i, i + 5).map((id) =>
          api
            .rescheduleLeadFollowUp(id, {
              followUpAt: at.toISOString(),
              notes: notes.trim() || "Moved by manager",
            })
            .catch(() => {
              failed.push(id);
            }),
        ),
      );
    }
    setBulkOpen(false);
    setBusyId(null);
    if (failed.length) setError(`${failed.length} of ${ids.length} follow-ups could not be moved.`);
    await load();
    onMutated?.();
  }

  const emptyHint =
    bucket === "TODAY"
      ? "No follow-ups due today. Clear overdue first, or schedule a date and time on a lead."
      : bucket === "OVERDUE"
        ? "No overdue follow-ups. Move to Today's list."
        : bucket === "UPCOMING"
          ? "Nothing scheduled in the next 7 days."
          : "No completed follow-ups in the last 14 days.";

  const filtersActive = heat !== "all" || age !== "all" || search.trim() !== "";

  const renderTable = (list: Lead[]) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <tbody className="divide-y divide-slate-100">
          {list.map((lead) => (
            <QueueRow
              key={lead.id}
              lead={lead}
              bucket={bucket}
              busy={busyId === lead.id}
              showOwner={!showGroups}
              selectable={canSelect}
              checked={!!lead.id && selected.has(lead.id)}
              onCheck={() => lead.id && setSelected((s) => toggle(s, lead.id as string))}
              onComplete={() => setCompleteLead(lead)}
              onReschedule={() => setRescheduleLead(lead)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {BUCKETS.map((b) => {
          const active = bucket === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => {
                setBucket(b.key);
                setAge("all");
                setSelected(new Set());
              }}
              className={`rounded-lg border px-3 py-2.5 text-left transition ${
                active ? b.active : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide">{b.label}</span>
                <span className={`text-lg font-semibold tabular-nums ${active ? b.count : "text-slate-900"}`}>
                  {lists[b.key].length}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">{b.hint}</p>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search guest, phone, trek…"
          className="min-w-[180px] flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        />
        {isManager && (
          <select
            value={ownerId}
            onChange={(e) => onOwnerChange(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            aria-label="Sales member"
          >
            <option value="">Entire team</option>
            {salesUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        )}
        <select
          value={heat}
          onChange={(e) => setHeat(e.target.value as typeof heat)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          aria-label="Lead heat"
        >
          <option value="all">Any heat</option>
          <option value="HOT">Hot</option>
          <option value="WARM">Warm</option>
          <option value="COLD">Cold</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          aria-label="Sort"
        >
          <option value="oldest">{bucket === "COMPLETED" ? "Latest done first" : "Oldest due first"}</option>
          <option value="hot">Hottest first</option>
          <option value="newest">{bucket === "COMPLETED" ? "Earliest done first" : "Newest due first"}</option>
        </select>
        {isManager && !ownerId && (
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
            Group by rep
          </label>
        )}
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      {bucket === "OVERDUE" && base.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {AGE_CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setAge(c.key)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                age === c.key
                  ? "border-rose-600 bg-rose-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {c.label} <span className="tabular-nums opacity-80">{ageCounts[c.key]}</span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-900 bg-slate-900 px-4 py-2.5 text-white">
          <span className="text-sm font-semibold">{selected.size} selected</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
            >
              Reschedule selected
            </button>
          </div>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {BUCKETS.find((b) => b.key === bucket)?.label} · {rows.length}
              {filtersActive && base.length !== rows.length ? ` of ${base.length}` : ""}
            </h2>
            <p className="text-[11px] text-slate-500">
              {loading
                ? "Loading…"
                : showGroups
                  ? `${groups.length} rep${groups.length === 1 ? "" : "s"} — largest queue first`
                  : "Oldest due first unless you change the sort"}
            </p>
          </div>
          {canSelect && rows.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setSelected(selected.size === rows.length ? new Set() : new Set(rows.map((r) => r.id as string)))
              }
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              {selected.size === rows.length ? "Unselect all" : `Select all ${rows.length}`}
            </button>
          )}
        </header>

        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {filtersActive ? "Nothing matches these filters." : emptyHint}
            </p>
            {filtersActive ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setHeat("all");
                  setAge("all");
                }}
                className="mt-3 text-sm font-semibold text-sky-700 hover:underline"
              >
                Clear filters
              </button>
            ) : (
              <Link href="/leads?period=all" className="mt-3 inline-block text-sm font-semibold text-sky-700 hover:underline">
                Schedule follow-ups on leads →
              </Link>
            )}
          </div>
        ) : showGroups ? (
          <div className="divide-y divide-slate-200">
            {groups.map((g) => {
              const isCollapsed = collapsed.has(g.id);
              const isExpanded = expanded.has(g.id);
              const visible = isExpanded ? g.leads : g.leads.slice(0, GROUP_PREVIEW);
              const oldest = bucket === "OVERDUE" ? Math.max(...g.leads.map((l) => daysAgo(l.followUpAt))) : 0;
              const hot = g.leads.filter((l) => l.heat === "HOT").length;
              return (
                <div key={g.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-2">
                    <button
                      type="button"
                      onClick={() => setCollapsed((s) => toggle(s, g.id))}
                      className="flex items-center gap-2 text-left"
                    >
                      <span className="text-xs text-slate-400">{isCollapsed ? "▸" : "▾"}</span>
                      <span className="text-sm font-semibold text-slate-900">{g.name}</span>
                      <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                        {g.leads.length}
                      </span>
                      {hot > 0 && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          {hot} hot
                        </span>
                      )}
                      {oldest >= 2 && (
                        <span className="text-[11px] text-rose-700">oldest {oldest}d overdue</span>
                      )}
                    </button>
                    <div className="flex items-center gap-3 text-xs font-semibold">
                      {g.id !== "none" && (
                        <button type="button" onClick={() => onOwnerChange(g.id)} className="text-sky-700 hover:underline">
                          Only {g.name.split(" ")[0]}
                        </button>
                      )}
                      {canSelect && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((s) => {
                              const next = new Set(s);
                              const all = g.leads.every((l) => next.has(l.id as string));
                              for (const l of g.leads) {
                                if (all) next.delete(l.id as string);
                                else next.add(l.id as string);
                              }
                              return next;
                            })
                          }
                          className="text-slate-600 hover:underline"
                        >
                          Select rep
                        </button>
                      )}
                    </div>
                  </div>
                  {!isCollapsed && (
                    <>
                      {renderTable(visible)}
                      {g.leads.length > GROUP_PREVIEW && (
                        <button
                          type="button"
                          onClick={() => setExpanded((s) => toggle(s, g.id))}
                          className="w-full border-t border-slate-100 bg-white px-4 py-2 text-xs font-semibold text-sky-700 hover:bg-slate-50"
                        >
                          {isExpanded ? "Show fewer" : `Show ${g.leads.length - GROUP_PREVIEW} more`}
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          renderTable(rows)
        )}
      </section>

      {completeLead && (
        <DeskModal
          title={`Mark completed · ${titleCaseName(completeLead.customerName)}`}
          subtitle="Clears the follow-up time. What you write here is visible to your manager in Activity."
          onClose={() => setCompleteLead(null)}
        >
          <NotesForm
            label="Outcome"
            placeholder="Spoke with guest / next step…"
            submitLabel="Mark completed"
            initial={completeLead.followUpNotes || ""}
            busy={busyId === completeLead.id}
            onCancel={() => setCompleteLead(null)}
            onSubmit={(n) => void completeOne(completeLead, n)}
          />
        </DeskModal>
      )}

      {rescheduleLead && (
        <DeskModal
          title={`Reschedule · ${titleCaseName(rescheduleLead.customerName)}`}
          subtitle="Pick the next call time. Overdue items stay on this desk until completed or moved."
          onClose={() => setRescheduleLead(null)}
        >
          <RescheduleForm
            lead={rescheduleLead}
            busy={busyId === rescheduleLead.id}
            onCancel={() => setRescheduleLead(null)}
            onSubmit={(at, n) => void rescheduleOne(rescheduleLead, at, n)}
          />
        </DeskModal>
      )}

      {bulkOpen && (
        <DeskModal
          title={`Reschedule ${selected.size} follow-ups`}
          subtitle="Every selected lead keeps its owner; only the call time changes."
          onClose={() => setBulkOpen(false)}
        >
          <RescheduleForm
            count={selected.size}
            busy={busyId === "bulk"}
            onCancel={() => setBulkOpen(false)}
            onSubmit={(at, n) => void rescheduleBulk(at, n)}
          />
        </DeskModal>
      )}
    </div>
  );
}

function QueueRow({
  lead,
  bucket,
  busy,
  showOwner,
  selectable,
  checked,
  onCheck,
  onComplete,
  onReschedule,
}: {
  lead: Lead;
  bucket: Bucket;
  busy: boolean;
  showOwner: boolean;
  selectable: boolean;
  checked: boolean;
  onCheck: () => void;
  onComplete: () => void;
  onReschedule: () => void;
}) {
  const phone = lead.whatsappNumber || lead.mobileNumber;
  const waDigits = phone ? String(phone).replace(/\D/g, "") : "";
  const heat = heatLabel(lead.heat);
  const overdueRow = bucket === "OVERDUE";
  const late = overdueRow ? daysAgo(lead.followUpAt) : 0;

  return (
    <tr className={`hover:bg-slate-50/80 ${overdueRow ? "bg-rose-50/20" : ""}`}>
      {selectable && (
        <td className="w-8 pl-4 align-top">
          <input type="checkbox" className="mt-3.5" checked={checked} onChange={onCheck} aria-label="Select follow-up" />
        </td>
      )}
      <td className="px-4 py-2.5 align-top">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/leads?focus=${lead.id}&period=all`}
            className="font-semibold text-slate-900 hover:text-sky-700"
          >
            {titleCaseName(lead.customerName)}
          </Link>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${heat.className}`}>
            {heat.label}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
              STAGE_STYLE[lead.status || "NEW"] || "bg-slate-100 text-slate-600"
            }`}
          >
            {STAGE_LABEL[lead.status || "NEW"] || lead.status}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-slate-600">
          <span className="font-mono">{phone || "No phone"}</span>
          {lead.destination && <span className="text-slate-400"> · {lead.destination}</span>}
          <span className="text-slate-400"> · {SOURCE_LABEL[lead.source || ""] || lead.source || "—"}</span>
          {showOwner && <span className="text-slate-500"> · {lead.ownerName || "Unassigned"}</span>}
        </p>
        {lead.followUpNotes && (
          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">Note: {lead.followUpNotes}</p>
        )}
      </td>
      <td className="px-3 py-2.5 align-top whitespace-nowrap">
        {bucket === "COMPLETED" ? (
          <>
            <div className="text-sm font-medium text-slate-800">{fmtDateTime(lead.followUpCompletedAt)}</div>
            <div className="text-[11px] text-slate-400">Completed</div>
          </>
        ) : (
          <>
            <div className={`text-sm font-semibold tabular-nums ${overdueRow ? "text-rose-700" : "text-slate-900"}`}>
              {lead.followUpAt ? fmtTime(lead.followUpAt) : "—"}
            </div>
            <div className="text-[11px] text-slate-500">
              {lead.followUpAt ? fmtDateTime(lead.followUpAt).split(",")[0] : lead.followUpDate || "—"}
              {overdueRow && (
                <span className="ml-1 font-semibold text-rose-600">
                  {late === 0 ? "· today" : `· ${late}d late`}
                </span>
              )}
            </div>
          </>
        )}
      </td>
      <td className="px-3 py-2.5 align-top text-xs text-slate-500 whitespace-nowrap">
        {lead.lastContactedAt ? `Touched ${relativeTime(lead.lastContactedAt)}` : "Never contacted"}
      </td>
      <td className="px-4 py-2.5 align-top">
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {phone && (
            <a
              href={`tel:${phone}`}
              className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Call
            </a>
          )}
          {waDigits && (
            <a
              href={`https://wa.me/${waDigits}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              WA
            </a>
          )}
          <Link
            href={`/leads?focus=${lead.id}&period=all`}
            className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            Open
          </Link>
          {bucket !== "COMPLETED" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onReschedule}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
              >
                Reschedule
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onComplete}
                className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                Done
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
