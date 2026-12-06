"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type TeamBoard as Board, type TeamBoardRep } from "@/lib/api";
import { agoLabel, daysAgo, dayHeading, istToday } from "./shared";

function shiftDay(day: string, delta: number) {
  const d = new Date(`${day}T12:00:00+05:30`);
  d.setDate(d.getDate() + delta);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

function Num({
  value,
  tone,
  onClick,
  title,
}: {
  value: number;
  tone?: "rose" | "amber" | "emerald" | "slate";
  onClick?: () => void;
  title?: string;
}) {
  const color =
    value === 0
      ? "text-slate-300"
      : tone === "rose"
        ? "text-rose-700"
        : tone === "amber"
          ? "text-amber-700"
          : tone === "emerald"
            ? "text-emerald-700"
            : "text-slate-900";
  const cls = `tabular-nums text-sm font-semibold ${color}`;
  if (!onClick || value === 0) return <span className={cls}>{value}</span>;
  return (
    <button type="button" onClick={onClick} title={title} className={`${cls} underline-offset-2 hover:underline`}>
      {value}
    </button>
  );
}

export function TeamBoard({
  day,
  onDayChange,
  onOpenQueue,
  onOpenActivity,
  onOpenTasks,
  onAssign,
  refreshKey,
}: {
  day: string;
  onDayChange: (day: string) => void;
  onOpenQueue: (userId: string, bucket?: "OVERDUE" | "TODAY" | "UPCOMING") => void;
  onOpenActivity: (userId: string) => void;
  onOpenTasks: (userId: string) => void;
  onAssign: (userId?: string) => void;
  refreshKey: number;
}) {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBoard(await api.getTeamBoard(day));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [day]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const today = istToday();
  const isToday = day === today;

  const reps = useMemo(
    () =>
      [...(board?.reps ?? [])].sort(
        (a, b) => b.followUpsOverdue - a.followUpsOverdue || a.fullName.localeCompare(b.fullName),
      ),
    [board],
  );

  const totals = useMemo(() => {
    const t = { overdue: 0, today: 0, done: 0, calls: 0, tasks: 0, tasksOverdue: 0 };
    const other = board?.otherOwners;
    if (other) {
      t.overdue += other.followUpsOverdue;
      t.today += other.followUpsToday;
    }
    for (const r of reps) {
      t.overdue += r.followUpsOverdue;
      t.today += r.followUpsToday;
      t.done += r.followUpsDone;
      t.calls += r.callsLogged;
      t.tasks += r.tasksOpen;
      t.tasksOverdue += r.tasksOverdue;
    }
    return t;
  }, [reps, board]);

  const activityOf = (r: TeamBoardRep) => r.followUpsDone + r.followUpsMoved + r.callsLogged + r.tasksDone;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDayChange(shiftDay(day, -1))}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm hover:bg-slate-50"
            aria-label="Previous day"
          >
            ‹
          </button>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && onDayChange(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          />
          <button
            type="button"
            disabled={isToday}
            onClick={() => onDayChange(shiftDay(day, 1))}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
            aria-label="Next day"
          >
            ›
          </button>
          <span className="text-sm font-semibold text-slate-800">{dayHeading(day)}</span>
          {!isToday && (
            <button
              type="button"
              onClick={() => onDayChange(today)}
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Back to today
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onAssign()}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Assign task
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Overdue now" value={totals.overdue} tone="rose" hint="across the team" />
        <Tile label="Due today" value={totals.today} tone="amber" hint="still to call" />
        <Tile label={`Follow-ups done`} value={totals.done} tone="emerald" hint={dayHeading(day)} />
        <Tile label="Calls logged" value={totals.calls} hint={dayHeading(day)} />
        <Tile
          label="Open tasks"
          value={totals.tasks}
          tone={totals.tasksOverdue ? "rose" : undefined}
          hint={totals.tasksOverdue ? `${totals.tasksOverdue} overdue` : "assigned to reps"}
        />
        <Tile
          label="Unassigned leads"
          value={board?.unassignedLeads ?? 0}
          tone={board?.unassignedLeads ? "rose" : undefined}
          hint="no owner yet"
          href="/leads?period=all"
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Every sales member, side by side</h2>
          <p className="text-[11px] text-slate-500">
            Queue numbers are live. Activity numbers are for {dayHeading(day).toLowerCase()}. Click a number to see
            the rows behind it.
          </p>
        </header>
        {loading && !board ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : reps.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">No active sales members yet.</p>
            <Link href="/team" className="mt-3 inline-block text-sm font-semibold text-sky-700 hover:underline">
              Add a sales member in Team →
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-2.5" rowSpan={2}>Member</th>
                  <th className="border-l border-slate-100 px-3 pt-2.5 text-center" colSpan={4}>
                    Queue now
                  </th>
                  <th className="border-l border-slate-100 px-3 pt-2.5 text-center" colSpan={3}>
                    Activity · {dayHeading(day)}
                  </th>
                  <th className="border-l border-slate-100 px-3 pt-2.5 text-center" colSpan={2}>
                    Tasks
                  </th>
                  <th className="px-4 py-2.5" rowSpan={2}>Last activity</th>
                  <th className="px-4 py-2.5" rowSpan={2} />
                </tr>
                <tr className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="border-l border-slate-100 px-3 pb-2 text-center">Overdue</th>
                  <th className="px-3 pb-2 text-center">Today</th>
                  <th className="px-3 pb-2 text-center">7 days</th>
                  <th className="px-3 pb-2 text-center">No date</th>
                  <th className="border-l border-slate-100 px-3 pb-2 text-center">Done</th>
                  <th className="px-3 pb-2 text-center">Moved</th>
                  <th className="px-3 pb-2 text-center">Calls</th>
                  <th className="border-l border-slate-100 px-3 pb-2 text-center">Open</th>
                  <th className="px-3 pb-2 text-center">Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reps.map((r) => {
                  const idle = isToday && activityOf(r) === 0;
                  const stale = r.oldestOverdueAt ? daysAgo(r.oldestOverdueAt) : 0;
                  return (
                    <tr key={r.userId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{r.fullName}</div>
                        <div className="text-[11px] text-slate-500">{r.openLeads} open leads</div>
                      </td>
                      <td className="border-l border-slate-100 px-3 py-3 text-center">
                        <Num value={r.followUpsOverdue} tone="rose" onClick={() => onOpenQueue(r.userId, "OVERDUE")} title="Open overdue queue" />
                        {r.followUpsOverdue > 0 && stale >= 2 && (
                          <div className="text-[10px] text-rose-600">oldest {stale}d</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.followUpsToday} tone="amber" onClick={() => onOpenQueue(r.userId, "TODAY")} title="Open today's queue" />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.followUpsUpcoming} onClick={() => onOpenQueue(r.userId, "UPCOMING")} title="Open upcoming queue" />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.unscheduledLeads} tone="slate" />
                      </td>
                      <td className="border-l border-slate-100 px-3 py-3 text-center">
                        <Num value={r.followUpsDone} tone="emerald" onClick={() => onOpenActivity(r.userId)} title="See what was done" />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.followUpsMoved} onClick={() => onOpenActivity(r.userId)} />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.callsLogged} onClick={() => onOpenActivity(r.userId)} />
                        {r.callsLogged > 0 && (
                          <div className="text-[10px] text-slate-400">{r.callsConnected} connected</div>
                        )}
                      </td>
                      <td className="border-l border-slate-100 px-3 py-3 text-center">
                        <Num value={r.tasksOpen} tone={r.tasksOverdue ? "rose" : "amber"} onClick={() => onOpenTasks(r.userId)} />
                        {r.tasksOverdue > 0 && <div className="text-[10px] text-rose-600">{r.tasksOverdue} overdue</div>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Num value={r.tasksDone} tone="emerald" onClick={() => onOpenActivity(r.userId)} />
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className={idle ? "font-semibold text-rose-700" : "text-slate-600"}>
                          {idle ? "Nothing logged today" : agoLabel(r.lastActivityAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenQueue(r.userId)}
                            className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
                          >
                            Queue
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenActivity(r.userId)}
                            className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
                          >
                            Activity
                          </button>
                          <button
                            type="button"
                            onClick={() => onAssign(r.userId)}
                            className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Assign
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {board?.otherOwners && board.otherOwners.openLeads > 0 && (
                  <tr className="bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">Unassigned &amp; other owners</div>
                      <div className="text-[11px] text-slate-500">
                        {board.otherOwners.openLeads} open leads · no active sales owner
                      </div>
                    </td>
                    <td className="border-l border-slate-100 px-3 py-3 text-center">
                      <Num value={board.otherOwners.followUpsOverdue} tone="rose" onClick={() => onOpenQueue("", "OVERDUE")} title="Open overdue queue" />
                      {board.otherOwners.followUpsOverdue > 0 && board.otherOwners.oldestOverdueAt && (
                        <div className="text-[10px] text-rose-600">
                          oldest {daysAgo(board.otherOwners.oldestOverdueAt)}d
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Num value={board.otherOwners.followUpsToday} tone="amber" onClick={() => onOpenQueue("", "TODAY")} />
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Num value={board.otherOwners.followUpsUpcoming} onClick={() => onOpenQueue("", "UPCOMING")} />
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Num value={board.otherOwners.unscheduledLeads} tone="slate" />
                    </td>
                    <td colSpan={5} className="border-l border-slate-100 px-3 py-3 text-center text-xs text-slate-400">
                      Reassign these leads in Leads so a rep owns the follow-up
                    </td>
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onOpenQueue("")}
                          className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
                        >
                          Queue
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "rose" | "amber" | "emerald";
  href?: string;
}) {
  const color =
    tone === "rose" ? "text-rose-700" : tone === "amber" ? "text-amber-700" : tone === "emerald" ? "text-emerald-700" : "text-slate-900";
  const body = (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-0.5 text-xl font-semibold tabular-nums ${color}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{hint}</div>
    </div>
  );
  return href ? (
    <Link href={href} className="block hover:opacity-90">
      {body}
    </Link>
  ) : (
    body
  );
}
