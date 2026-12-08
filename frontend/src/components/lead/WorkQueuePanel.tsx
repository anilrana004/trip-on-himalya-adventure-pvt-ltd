"use client";

import { useEffect, useState } from "react";
import {
  api,
  formatApiError,
  type SalesUser,
  type WorkQueue,
  type WorkQueueBucket,
  type WorkQueueItem,
} from "@/lib/api";
import { STAGE_LABEL, SOURCE_LABEL } from "@/lib/leadUi";
import { decodeEntities, humanDuration } from "@/lib/leadWorkflow";
import { normalizeOwnerFilter } from "@/lib/ids";

export const BUCKET_META: Record<
  WorkQueueBucket,
  { label: string; short: string; hint: string; tile: string; chip: string; countKey: keyof WorkQueue["counts"] }
> = {
  FIRST_CALL_LATE: {
    label: "First call late",
    short: "Call now",
    hint: "New and never contacted, past the first-call SLA. Freshest first.",
    tile: "border-rose-200 bg-rose-50 text-rose-800",
    chip: "bg-rose-100 text-rose-700",
    countKey: "firstCallLate",
  },
  FIRST_CALL: {
    label: "First call",
    short: "First call",
    hint: "New lead still inside the first-call SLA.",
    tile: "border-amber-200 bg-amber-50 text-amber-900",
    chip: "bg-amber-100 text-amber-800",
    countKey: "firstCall",
  },
  OVERDUE: {
    label: "Overdue follow-up",
    short: "Overdue",
    hint: "Promised follow-up time has passed. Proposals first.",
    tile: "border-orange-200 bg-orange-50 text-orange-900",
    chip: "bg-orange-100 text-orange-800",
    countKey: "overdue",
  },
  DUE_TODAY: {
    label: "Due today",
    short: "Today",
    hint: "Follow-ups due later today.",
    tile: "border-sky-200 bg-sky-50 text-sky-900",
    chip: "bg-sky-100 text-sky-800",
    countKey: "dueToday",
  },
  NO_NEXT_STEP: {
    label: "No next step",
    short: "No next step",
    hint: "Contacted, still open, nothing scheduled. Set the next step or close it.",
    tile: "border-violet-200 bg-violet-50 text-violet-900",
    chip: "bg-violet-100 text-violet-800",
    countKey: "noNextStep",
  },
};

const BUCKETS = Object.keys(BUCKET_META) as WorkQueueBucket[];

export function dueLabel(item: WorkQueueItem, now = Date.now()): string {
  if (!item.dueAt) return item.bucket === "NO_NEXT_STEP" ? "Nothing scheduled" : "";
  const at = new Date(item.dueAt).getTime();
  if (Number.isNaN(at)) return "";
  const firstCall = item.bucket.startsWith("FIRST_CALL");
  if (at < now) return `${firstCall ? "SLA missed" : "Overdue"} ${humanDuration(now - at)}`;
  return `${firstCall ? "Call within" : "Due in"} ${humanDuration(at - now)}`;
}

type Props = {
  /** Initial owner scope from URL / parent filters. "" = whole team. */
  ownerId?: string;
  isTeam: boolean;
  salesUsers?: SalesUser[];
  refreshKey: number;
  running: boolean;
  onStart: (items: WorkQueueItem[]) => void;
  onOpen: (leadId: string) => void;
  /** When the manager changes assignee scope (HubSpot-style). */
  onOwnerChange?: (ownerId: string) => void;
};

/** Prioritised call list above the lead table; starts a one-lead-at-a-time run in the drawer. */
export function WorkQueuePanel({
  ownerId,
  isTeam,
  salesUsers = [],
  refreshKey,
  running,
  onStart,
  onOpen,
  onOwnerChange,
}: Props) {
  const [scope, setScope] = useState(() => normalizeOwnerFilter(ownerId));
  const [queue, setQueue] = useState<WorkQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<WorkQueueBucket | "ALL" | null>(null);

  useEffect(() => {
    setScope(normalizeOwnerFilter(ownerId));
  }, [ownerId]);

  useEffect(() => {
    let alive = true;
    const filter = normalizeOwnerFilter(scope);
    api
      .getWorkQueue({ ownerId: filter || undefined, limit: 6 })
      .then((q) => {
        if (!alive) return;
        setQueue(q);
        setError(null);
      })
      .catch((e) => alive && setError(formatApiError(e, "Could not load the work queue")));
    return () => {
      alive = false;
    };
  }, [scope, refreshKey]);

  function changeScope(next: string) {
    const normalized = normalizeOwnerFilter(next);
    setScope(normalized);
    onOwnerChange?.(normalized);
  }

  async function start(bucket?: WorkQueueBucket) {
    setStarting(bucket ?? "ALL");
    try {
      const filter = normalizeOwnerFilter(scope);
      const q = await api.getWorkQueue({ ownerId: filter || undefined, bucket, limit: 200 });
      if (q.items.length) onStart(q.items);
      setQueue((prev) => (prev ? { ...prev, counts: q.counts } : prev));
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "Could not start the queue"));
    } finally {
      setStarting(null);
    }
  }

  const total = queue?.counts.total ?? 0;
  const title = !isTeam
    ? "My call queue"
    : scope === "unassigned"
      ? "Unassigned call queue"
      : scope
        ? "Rep call queue"
        : "Team call queue";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {title}
            <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">{total}</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Work leads in order: late first calls, first calls, overdue, due today, then leads with no next step. Log
            the outcome and the next lead opens.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isTeam && (
            <select
              value={scope}
              onChange={(e) => changeScope(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              title="Assignee scope"
            >
              <option value="">Whole team</option>
              <option value="unassigned">Unassigned</option>
              {salesUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!total || starting !== null || running}
            onClick={() => void start()}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
          >
            {running ? "Queue running…" : starting === "ALL" ? "Loading…" : total ? `Start queue (${total})` : "Queue clear"}
          </button>
        </div>
      </div>

      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {BUCKETS.map((b) => {
          const meta = BUCKET_META[b];
          const count = queue?.counts[meta.countKey] ?? 0;
          return (
            <button
              key={b}
              type="button"
              disabled={!count || starting !== null || running}
              onClick={() => void start(b)}
              title={meta.hint}
              className={`rounded-xl border px-3 py-2 text-left transition disabled:cursor-default ${
                count ? `${meta.tile} hover:shadow-sm` : "border-slate-100 bg-slate-50 text-slate-400"
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide">{meta.label}</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{starting === b ? "…" : count}</div>
              {count > 0 && <div className="text-[10px] font-medium opacity-80">Work these →</div>}
            </button>
          );
        })}
      </div>

      {queue && queue.items.length > 0 ? (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {queue.items.map((item) => (
            <li key={item.leadId}>
              <button
                type="button"
                onClick={() => onOpen(item.leadId)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${BUCKET_META[item.bucket].chip}`}>
                  {BUCKET_META[item.bucket].short}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
                  {decodeEntities(item.customerName)}
                  <span className="ml-2 font-normal text-slate-400">
                    {STAGE_LABEL[item.status] ?? item.status}
                    {item.destination ? ` · ${decodeEntities(item.destination)}` : ""}
                    {item.source ? ` · ${SOURCE_LABEL[item.source] ?? item.source}` : ""}
                  </span>
                </span>
                {isTeam && <span className="text-slate-500">{item.ownerName ?? "Unassigned"}</span>}
                <span className="text-slate-500">{dueLabel(item)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        queue && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            Nothing waiting. New leads land here the moment they arrive. Meanwhile, move a proposal toward booking.
          </p>
        )
      )}
    </section>
  );
}
