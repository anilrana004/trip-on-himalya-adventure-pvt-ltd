"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type SalesUser, type TeamTask } from "@/lib/api";
import { TASK_STATUS_STYLE, TASK_TYPE_LABEL } from "@/lib/taskLabels";
import { DeskModal, NotesForm, fmtDateTime, titleCaseName } from "./shared";

type Scope = "open" | "done";
type Source = "all" | "manager" | "system";

function taskTitle(t: TeamTask) {
  return t.title?.trim() || TASK_TYPE_LABEL[t.type ?? ""] || t.type || "Task";
}

export function TeamTasks({
  isManager,
  userId,
  onUserChange,
  salesUsers,
  onAssign,
  refreshKey,
  onMutated,
}: {
  isManager: boolean;
  userId: string;
  onUserChange: (id: string) => void;
  salesUsers: SalesUser[];
  onAssign: (userId?: string) => void;
  refreshKey: number;
  onMutated?: () => void;
}) {
  const [scope, setScope] = useState<Scope>("open");
  const [source, setSource] = useState<Source>(isManager ? "manager" : "all");
  const [rows, setRows] = useState<TeamTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [completing, setCompleting] = useState<TeamTask | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(
        await api.getTaskDesk({
          scope,
          source,
          assigneeId: userId || undefined,
          days: 14,
          limit: 300,
        }),
      );
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [scope, source, userId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const overdue = useMemo(() => rows.filter((r) => r.status === "OVERDUE").length, [rows]);

  async function complete(t: TeamTask, notes: string) {
    if (!t.id) return;
    setBusyId(t.id);
    setError(null);
    try {
      await api.completeTask(t.id, notes);
      setCompleting(null);
      await load();
      onMutated?.();
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(t: TeamTask) {
    if (!t.id || !window.confirm(`Withdraw “${taskTitle(t)}” from ${t.assigneeName || "this member"}?`)) return;
    setBusyId(t.id);
    setError(null);
    try {
      await api.cancelTask(t.id);
      await load();
      onMutated?.();
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
          {(
            [
              ["open", "Open"],
              ["done", "Done · 14 days"],
            ] as [Scope, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setScope(k)}
              className={`rounded px-3 py-1 text-xs font-semibold ${
                scope === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          aria-label="Task source"
        >
          <option value="all">All tasks</option>
          <option value="manager">Assigned by managers</option>
          <option value="system">Automatic follow-ups</option>
        </select>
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
        <span className="text-xs text-slate-500">
          {loading ? "Loading…" : `${rows.length} task${rows.length === 1 ? "" : "s"}`}
          {scope === "open" && overdue > 0 && <span className="font-semibold text-rose-700"> · {overdue} overdue</span>}
        </span>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          {isManager && (
            <button
              type="button"
              onClick={() => onAssign(userId || undefined)}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Assign task
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {scope === "done"
                ? "No tasks finished in the last 14 days in this view."
                : isManager
                  ? "No open tasks here. Hand your team something specific, like chasing every quoted lead before 6 pm."
                  : "Nothing assigned to you right now."}
            </p>
            {isManager && scope === "open" && (
              <button
                type="button"
                onClick={() => onAssign(userId || undefined)}
                className="mt-3 text-sm font-semibold text-sky-700 hover:underline"
              >
                Assign a task →
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-2.5">Task</th>
                  {isManager && <th className="px-3 py-2.5">Assignee</th>}
                  <th className="px-3 py-2.5">{scope === "done" ? "Finished" : "Due"}</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((t) => {
                  const open = t.status === "PENDING" || t.status === "OVERDUE";
                  const canCancel = isManager && open && !!t.createdBy;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{taskTitle(t)}</span>
                          {t.priority === "HIGH" && (
                            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-700">
                              High
                            </span>
                          )}
                          {t.createdBy ? (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">
                              From {t.createdByName || "manager"}
                            </span>
                          ) : (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Automatic
                            </span>
                          )}
                          {t.teamTotal ? (
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                              Team {t.teamDone ?? 0}/{t.teamTotal} done
                            </span>
                          ) : null}
                        </div>
                        {t.leadId && (
                          <p className="mt-0.5 text-xs">
                            <Link
                              href={`/leads?focus=${t.leadId}&period=all`}
                              className="font-medium text-slate-700 hover:text-sky-700"
                            >
                              {titleCaseName(t.customerName)}
                            </Link>
                          </p>
                        )}
                        {t.notes && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{t.notes}</p>}
                        {scope === "done" && t.completionNotes && (
                          <p className="mt-0.5 text-xs text-emerald-800">Outcome: {t.completionNotes}</p>
                        )}
                        {t.escalatedAt && open && (
                          <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                            Escalated {fmtDateTime(t.escalatedAt)}
                          </p>
                        )}
                      </td>
                      {isManager && (
                        <td className="px-3 py-3 align-top text-sm text-slate-700">
                          {t.assigneeName || "—"}
                          {scope === "done" && t.completedByName && t.completedBy !== t.assigneeId && (
                            <div className="text-[11px] text-slate-400">done by {t.completedByName}</div>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        <div
                          className={`text-sm font-medium ${
                            t.status === "OVERDUE" ? "text-rose-700" : "text-slate-800"
                          }`}
                        >
                          {fmtDateTime(scope === "done" ? t.completedAt : t.dueAt)}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            TASK_STATUS_STYLE[t.status ?? ""] || ""
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex justify-end gap-1.5">
                          {open && (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => setCompleting(t)}
                              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              Complete
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => void cancel(t)}
                              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {completing && (
        <DeskModal
          title={`Complete · ${taskTitle(completing)}`}
          subtitle="Add a line on what happened. Your manager reads this in Activity."
          onClose={() => setCompleting(null)}
        >
          <NotesForm
            label="Outcome"
            placeholder="What you did / result…"
            submitLabel="Mark completed"
            busy={busyId === completing.id}
            onCancel={() => setCompleting(null)}
            onSubmit={(n) => void complete(completing, n)}
          />
        </DeskModal>
      )}
    </div>
  );
}
