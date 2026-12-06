"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type SalesUser, type WorkLedgerEntry, type WorkLedgerKind } from "@/lib/api";
import { initials } from "@/lib/leadUi";
import { TASK_TYPE_LABEL } from "@/lib/taskLabels";
import { dayHeading, fmtDateTime, fmtTime, istDayOf, istToday, titleCaseName } from "./shared";

type Range = "today" | "yesterday" | "week";
type KindFilter = "all" | "calls" | "followups" | "tasks";

const KIND_GROUP: Record<WorkLedgerKind, KindFilter> = {
  CALL: "calls",
  FOLLOWUP_DONE: "followups",
  FOLLOWUP_SET: "followups",
  TASK_DONE: "tasks",
  TASK_ASSIGNED: "tasks",
};

const KIND_BADGE: Record<WorkLedgerKind, { label: string; cls: string }> = {
  CALL: { label: "Call", cls: "bg-sky-50 text-sky-800" },
  FOLLOWUP_DONE: { label: "Follow-up done", cls: "bg-emerald-50 text-emerald-800" },
  FOLLOWUP_SET: { label: "Follow-up set", cls: "bg-amber-50 text-amber-800" },
  TASK_DONE: { label: "Task done", cls: "bg-emerald-50 text-emerald-800" },
  TASK_ASSIGNED: { label: "Task assigned", cls: "bg-violet-50 text-violet-800" },
};

function rangeParams(range: Range): { day: string; days: number } {
  if (range === "yesterday") return { day: istToday(-1), days: 1 };
  if (range === "week") return { day: istToday(-6), days: 7 };
  return { day: istToday(), days: 1 };
}

function pretty(s?: string | null) {
  if (!s) return "";
  return s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

/** Task detail is either a manager's title or an automation type code. */
function taskName(s?: string | null) {
  if (!s) return "task";
  return /^[A-Z0-9_]+$/.test(s) ? (TASK_TYPE_LABEL[s] ?? pretty(s)) : s;
}

export function ActivityLedger({
  isManager,
  userId,
  onUserChange,
  salesUsers,
  refreshKey,
}: {
  isManager: boolean;
  userId: string;
  onUserChange: (id: string) => void;
  salesUsers: SalesUser[];
  refreshKey: number;
}) {
  const [range, setRange] = useState<Range>("today");
  const [kind, setKind] = useState<KindFilter>("all");
  const [rows, setRows] = useState<WorkLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = rangeParams(range);
      setRows(await api.getWorkLedger({ ...p, userId: userId || undefined, limit: 500 }));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [range, userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const counts = useMemo(() => {
    const c = { calls: 0, followups: 0, tasks: 0 };
    for (const r of rows) {
      const g = KIND_GROUP[r.kind];
      if (g !== "all") c[g] += 1;
    }
    return c;
  }, [rows]);

  const perPerson = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const r of rows) {
      const key = r.actorId || "system";
      const cur = m.get(key) ?? { name: r.actorName || "System", n: 0 };
      cur.n += 1;
      m.set(key, cur);
    }
    return [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n - a.n);
  }, [rows]);

  const visible = useMemo(() => rows.filter((r) => kind === "all" || KIND_GROUP[r.kind] === kind), [rows, kind]);

  const byDay = useMemo(() => {
    const m = new Map<string, WorkLedgerEntry[]>();
    for (const r of visible) {
      const d = istDayOf(r.at);
      const list = m.get(d) ?? [];
      list.push(r);
      m.set(d, list);
    }
    return [...m.entries()];
  }, [visible]);

  const who = userId ? salesUsers.find((u) => u.id === userId)?.fullName : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["week", "Last 7 days"],
            ] as [Range, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRange(k)}
              className={`rounded px-3 py-1 text-xs font-semibold ${
                range === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {isManager && (
          <select
            value={userId}
            onChange={(e) => onUserChange(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            aria-label="Sales member"
          >
            <option value="">Whole team</option>
            {salesUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", `All ${rows.length}`],
              ["calls", `Calls ${counts.calls}`],
              ["followups", `Follow-ups ${counts.followups}`],
              ["tasks", `Tasks ${counts.tasks}`],
            ] as [KindFilter, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                kind === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      {isManager && !userId && perPerson.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {perPerson.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={p.id === "system"}
              onClick={() => onUserChange(p.id)}
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              <span className="font-semibold">{p.name}</span>
              <span className="rounded-full bg-slate-900 px-1.5 text-[10px] font-semibold tabular-nums text-white">
                {p.n}
              </span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-900">
            {isManager ? (who ? `${who}'s work` : "What the team did") : "What I did"}
          </h2>
          <p className="text-[11px] text-slate-500">
            Calls logged, follow-ups completed or moved, and tasks finished — newest first.
          </p>
        </header>
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {isManager
                ? "Nothing logged in this window. If a rep says they called, ask them to mark the follow-up done."
                : "Nothing logged yet. Completing a follow-up or a task shows up here."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {byDay.map(([d, list]) => (
              <div key={d}>
                <div className="bg-slate-50/70 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {dayHeading(d)} · {list.length}
                </div>
                <ul className="divide-y divide-slate-100">
                  {list.map((e, i) => (
                    <LedgerRow key={`${e.at}-${i}`} e={e} showActor={isManager && !userId} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function LedgerRow({ e, showActor }: { e: WorkLedgerEntry; showActor: boolean }) {
  const badge = KIND_BADGE[e.kind];
  const lead = e.leadId ? (
    <Link href={`/leads?focus=${e.leadId}&period=all`} className="font-semibold text-slate-900 hover:text-sky-700">
      {titleCaseName(e.leadName)}
    </Link>
  ) : null;

  let sentence: React.ReactNode;
  switch (e.kind) {
    case "CALL":
      sentence = (
        <>
          Called {lead ?? "a guest"} — <span className="font-medium">{pretty(e.detail) || "logged"}</span>
        </>
      );
      break;
    case "FOLLOWUP_DONE":
      sentence = <>Completed follow-up with {lead ?? "a guest"}</>;
      break;
    case "FOLLOWUP_SET":
      sentence = e.extra ? (
        <>
          Moved follow-up for {lead ?? "a guest"} to <span className="font-medium">{fmtDateTime(e.detail)}</span>
        </>
      ) : (
        <>
          Scheduled follow-up for {lead ?? "a guest"} at <span className="font-medium">{fmtDateTime(e.detail)}</span>
        </>
      );
      break;
    case "TASK_DONE":
      sentence = (
        <>
          Finished task <span className="font-medium">“{taskName(e.detail)}”</span>
          {lead && <> for {lead}</>}
        </>
      );
      break;
    default:
      sentence = (
        <>
          Assigned <span className="font-medium">“{taskName(e.detail)}”</span> to{" "}
          <span className="font-medium">{e.extra || "a member"}</span>
        </>
      );
  }

  return (
    <li className="flex gap-3 px-4 py-2.5">
      <div className="w-14 shrink-0 pt-0.5 text-xs tabular-nums text-slate-400">{fmtTime(e.at)}</div>
      {showActor && (
        <div
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white"
          title={e.actorName || "System"}
        >
          {initials(e.actorName || "System")}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          {showActor && <span className="font-semibold text-slate-900">{e.actorName || "System"}</span>}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>{badge.label}</span>
          <span>{sentence}</span>
        </div>
        {e.notes && <p className="mt-0.5 text-xs text-slate-500">“{e.notes}”</p>}
      </div>
    </li>
  );
}
