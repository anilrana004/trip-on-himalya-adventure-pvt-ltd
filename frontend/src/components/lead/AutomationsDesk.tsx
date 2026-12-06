"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  formatApiError,
  type AutomationWorkflowFailure,
  type AutomationWorkflowRun,
  type AutomationWorkflowsOverview,
  type Task,
  type ZapierAutomationStatus,
} from "@/lib/api";
import { TASK_TYPE_LABEL } from "@/lib/taskLabels";

function nextStep(task: Task): { label: string; href: string } {
  if (task.type === "QUOTATION" && task.leadId) return { label: "Open deal", href: `/deals?leadId=${task.leadId}` };
  if (task.type === "QUOTATION") return { label: "Open deal", href: "/deals" };
  if (task.type === "PAYMENT_REMINDER" || task.type === "OPS") return { label: "Open bookings", href: "/bookings" };
  if (task.leadId) return { label: "Open lead", href: `/leads/${task.leadId}` };
  return { label: "Open leads", href: "/leads" };
}

function subjectHref(entity: string, subjectId: string) {
  const e = (entity || "").toUpperCase();
  if (e === "LEAD") return `/leads/${subjectId}`;
  if (e === "BOOKING") return `/bookings`;
  if (e === "CUSTOMER") return `/customers`;
  return null;
}

function statusBadge(status?: string | null) {
  const s = (status || "").toUpperCase();
  if (s === "ACTIVE" || s === "SUCCEEDED") return "bg-emerald-50 text-emerald-800";
  if (s === "PAUSED" || s === "WAITING") return "bg-amber-50 text-amber-800";
  if (s === "RUNNING") return "bg-sky-50 text-sky-700";
  if (s === "FAILED" || s === "OPEN") return "bg-rose-50 text-rose-700";
  return "bg-slate-100 text-slate-600";
}

export function AutomationsDesk() {
  const [overview, setOverview] = useState<AutomationWorkflowsOverview | null>(null);
  const [failures, setFailures] = useState<AutomationWorkflowFailure[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [zapier, setZapier] = useState<ZapierAutomationStatus | null>(null);

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [runs, setRuns] = useState<AutomationWorkflowRun[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);

  const [selectedTaskType, setSelectedTaskType] = useState<string>("ALL");
  const [busyWorkflowId, setBusyWorkflowId] = useState<string | null>(null);
  const [resolvingFailureId, setResolvingFailureId] = useState<string | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getAutomationWorkflows().catch(() => null),
      api.getAutomationFailures({ status: "OPEN", limit: 50 }).catch(() => [] as AutomationWorkflowFailure[]),
      api.getTasks({ status: "PENDING" }),
      api.getTasks({ status: "OVERDUE" }),
      api.getZapierAutomationStatus().catch(() => null),
    ])
      .then(([wfOverview, openFailures, pending, overdue, zap]) => {
        setOverview(wfOverview);
        setFailures(openFailures);
        const byId = new Map<string, Task>();
        for (const task of [...pending, ...overdue]) {
          if (task.id) byId.set(task.id, task);
        }
        setTasks(
          [...byId.values()].sort((a, b) => {
            const da = a.dueAt ? Date.parse(a.dueAt) : 0;
            const db = b.dueAt ? Date.parse(b.dueAt) : 0;
            return da - db;
          }),
        );
        setZapier(zap);
      })
      .catch((err) => setError(formatApiError(err, "Could not load automations")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const inspectRuns = useCallback(async (workflowId: string) => {
    setSelectedWorkflowId(workflowId);
    setLoadingRuns(true);
    try {
      const list = await api.getAutomationWorkflowRuns(workflowId, { limit: 40 });
      setRuns(list);
    } catch (err) {
      setError(formatApiError(err, "Could not load workflow execution log"));
      setRuns([]);
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  async function toggleWorkflow(id: string, currentStatus?: string | null) {
    setBusyWorkflowId(id);
    setError(null);
    setFlash(null);
    try {
      if (currentStatus === "ACTIVE") {
        await api.pauseAutomationWorkflow(id);
        setFlash("Workflow paused — running instances finish safely, new triggers won't start.");
      } else {
        await api.resumeAutomationWorkflow(id);
        setFlash("Workflow resumed — active on matching events.");
      }
      await reload();
    } catch (err) {
      setError(formatApiError(err, "Could not update workflow status"));
    } finally {
      setBusyWorkflowId(null);
    }
  }

  async function resolveFailure(id: string) {
    setResolvingFailureId(id);
    setError(null);
    try {
      await api.resolveAutomationFailure(id);
      setFlash("Failure marked resolved.");
      await reload();
    } catch (err) {
      setError(formatApiError(err, "Could not resolve failure"));
    } finally {
      setResolvingFailureId(null);
    }
  }

  async function completeTask(taskId: string) {
    setCompletingTaskId(taskId);
    setError(null);
    try {
      await api.completeTask(taskId);
      await reload();
    } catch (err) {
      setError(formatApiError(err, "Could not complete the task"));
    } finally {
      setCompletingTaskId(null);
    }
  }

  const workflows = overview?.workflows ?? [];
  const activeCount = workflows.filter((w) => w.status === "ACTIVE").length;
  const selectedWf = workflows.find((w) => w.id === selectedWorkflowId);
  const overdueTasks = tasks.filter((t) => t.status === "OVERDUE").length;
  const visibleTasks = useMemo(
    () => (selectedTaskType === "ALL" ? tasks : tasks.filter((t) => t.type === selectedTaskType)),
    [tasks, selectedTaskType],
  );
  const taskTypes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      const k = t.type || "CUSTOM";
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [tasks]);

  return (
    <div className="space-y-5">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {flash && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{flash}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Native Trip On Himalaya workflow engine, outbox relay, failure inbox, and automated task queue.
        </p>
        <button
          type="button"
          onClick={reload}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      {/* Engine & Outbox Health Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Active Workflows</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {activeCount}/{workflows.length}
          </div>
          <div className="text-xs text-slate-500">
            {zapier?.migrate?.engineLive ? "Workflow engine live" : "Native rules & templates"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">In-Flight Runs</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {(overview?.runs.running ?? 0) + (overview?.runs.waiting ?? 0)}
          </div>
          <div className="text-xs text-slate-500">
            {overview?.runs.running ?? 0} running · {overview?.runs.waiting ?? 0} waiting
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">7d Executions</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {overview?.runs.succeeded7d ?? 0}
          </div>
          <div className="text-xs text-slate-500">
            {overview?.runs.failed7d ?? 0} failed in last 7 days
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Event Outbox</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {overview?.outbox.processed24h ?? 0}
          </div>
          <div className="text-xs text-slate-500">
            {overview?.outbox.pending ?? 0} queued · {overview?.outbox.failed ?? 0} failed (24h)
          </div>
        </div>
        <div className={`rounded-xl border px-4 py-3 ${failures.length > 0 ? "border-rose-300 bg-rose-50/50" : "border-slate-200 bg-white"}`}>
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Failure Inbox</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${failures.length > 0 ? "text-rose-700" : "text-slate-900"}`}>
            {failures.length}
          </div>
          <div className="text-xs text-slate-500">
            {failures.length === 0 ? "No unresolved errors" : "Requires operator review"}
          </div>
        </div>
      </div>

      {/* Failure Inbox */}
      {failures.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-rose-200 bg-white">
          <div className="border-b border-rose-100 bg-rose-50/60 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-rose-900">Workflow Failure Inbox ({failures.length} open)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Workflow &amp; Step</th>
                  <th className="px-3 py-2 font-medium">Subject</th>
                  <th className="px-3 py-2 font-medium">Error</th>
                  <th className="px-4 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {failures.map((f) => {
                  const href = subjectHref(f.entity, f.subjectId);
                  return (
                    <tr key={f.id} className="border-t border-slate-100">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{f.workflowName || f.workflowSlug}</div>
                        <div className="text-[11px] text-slate-400">
                          step: {f.stepId || "—"} · {f.attempts} attempts
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {href ? (
                          <Link href={href} className="font-medium text-sky-700 hover:underline">
                            {f.subjectLabel}
                          </Link>
                        ) : (
                          <span>{f.subjectLabel}</span>
                        )}
                        <div className="text-[11px] text-slate-400">{f.entity}</div>
                      </td>
                      <td className="px-3 py-2.5 text-rose-700">{f.error}</td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          disabled={resolvingFailureId === f.id}
                          onClick={() => void resolveFailure(f.id)}
                          className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                        >
                          {resolvingFailureId === f.id ? "Resolving…" : "Resolve"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Workflows Directory */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Automated Workflows</h2>
            <p className="text-xs text-slate-500">
              Trigger conditions, step chains, execution metrics, and Pause/Resume controls.
            </p>
          </div>
        </div>
        {loading && workflows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-400">Loading workflows…</p>
        ) : workflows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            No workflow definitions seeded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {workflows.map((wf) => {
              const busy = busyWorkflowId === wf.id;
              const isSelected = selectedWorkflowId === wf.id;
              return (
                <div key={wf.id} className={`px-4 py-3 ${isSelected ? "bg-sky-50/40" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{wf.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge(wf.status)}`}>
                          {wf.status || "DRAFT"} {wf.versionNumber ? `v${wf.versionNumber}` : ""}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {wf.triggerSummary}
                        </span>
                      </div>
                      {wf.description && <p className="mt-1 text-xs text-slate-500">{wf.description}</p>}
                      {wf.steps.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {wf.steps.map((st, idx) => (
                            <span key={st.id} className="inline-flex items-center gap-1 text-[11px]">
                              {idx > 0 && <span className="text-slate-300">→</span>}
                              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">
                                {st.summary}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <div className="text-right tabular-nums text-slate-600">
                        <div>
                          <span className="font-semibold text-slate-900">{wf.succeeded7d}</span> ok (7d)
                          {wf.waitingCount > 0 ? ` · ${wf.waitingCount} waiting` : ""}
                          {wf.failed7d > 0 ? <span className="text-rose-700"> · {wf.failed7d} failed</span> : ""}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {wf.lastRunAt ? `Last run ${new Date(wf.lastRunAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "No runs yet"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void (isSelected ? setSelectedWorkflowId(null) : inspectRuns(wf.id))}
                        className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isSelected ? "Hide runs" : "Runs"}
                      </button>
                      {(wf.status === "ACTIVE" || wf.status === "PAUSED") && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void toggleWorkflow(wf.id, wf.status)}
                          className={`rounded-md px-2.5 py-1 font-semibold disabled:opacity-50 ${
                            wf.status === "ACTIVE"
                              ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              : "bg-emerald-600 text-white hover:bg-emerald-700"
                          }`}
                        >
                          {busy ? "Saving…" : wf.status === "ACTIVE" ? "Pause" : "Resume"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Execution report panel for selected workflow */}
      {selectedWorkflowId && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-sm font-semibold text-slate-900">
              Execution Report — {selectedWf?.name || selectedWorkflowId}
            </span>
            <button
              type="button"
              onClick={() => setSelectedWorkflowId(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          {loadingRuns ? (
            <p className="px-4 py-6 text-center text-xs text-slate-400">Loading runs…</p>
          ) : runs.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-500">
              No executions recorded for this workflow yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Subject</th>
                    <th className="px-3 py-2 font-medium">Trigger</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Step / Error</th>
                    <th className="px-4 py-2 font-medium">Started</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => {
                    const href = subjectHref(r.entity, r.subjectId);
                    return (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="px-4 py-2">
                          {href ? (
                            <Link href={href} className="font-medium text-sky-700 hover:underline">
                              {r.subjectLabel}
                            </Link>
                          ) : (
                            r.subjectLabel
                          )}
                          <span className="ml-1.5 text-[10px] text-slate-400">{r.entity}</span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{r.triggerEvent}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge(r.status)}`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.lastError ? <span className="text-rose-700">{r.lastError}</span> : r.position || "Done"}
                        </td>
                        <td className="px-4 py-2 text-slate-500">
                          {new Date(r.startedAt).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Native Delivery & AI Messaging Strip */}
      {zapier?.native && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Native Delivery Channels &amp; AI Agent</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-800">Email Gateway</div>
              <div className="mt-1 text-slate-500">Mode: {zapier.native.emailMode}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-800">WhatsApp Gateway</div>
              <div className="mt-1 text-slate-500">Mode: {zapier.native.whatsappMode}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-800">Meta &amp; Form Webhook</div>
              <div className="mt-1 text-slate-500">
                Webhook secret {zapier.native.leadWebhookSecretConfigured ? "ready" : "missing"} · Meta ingest{" "}
                {zapier.native.metaLeadgenIngestEnabled ? "ON" : "Ack only"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-800">AI Messaging Agent</div>
              <div className="mt-1 text-slate-500">
                {zapier.native.aiAgentReady ? "Ready" : zapier.native.aiAgentEnabled ? "Needs config" : "Off"} · Email{" "}
                {zapier.native.aiEmailWorkable ? "OK" : "blocked"} · WA{" "}
                {zapier.native.aiWhatsappWorkable ? "OK" : "blocked"}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Open Scheduled Automation Tasks */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedTaskType("ALL")}
          className={`rounded-full px-3 py-1 text-xs font-medium ${selectedTaskType === "ALL" ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
        >
          Open automation tasks · {tasks.length}
          {overdueTasks ? ` · ${overdueTasks} overdue` : ""}
        </button>
        {taskTypes.map(([type, count]) => (
          <button
            key={type}
            type="button"
            onClick={() => setSelectedTaskType(type)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${selectedTaskType === type ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
          >
            {TASK_TYPE_LABEL[type] || type} · {count}
          </button>
        ))}
        <Link href="/follow-ups" className="ml-auto text-xs font-semibold text-sky-700 hover:underline">
          Open Follow-Ups &amp; Team Work →
        </Link>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-3 py-2 font-medium">Task</th>
                <th className="px-3 py-2 font-medium">Lead</th>
                <th className="px-3 py-2 font-medium">Owner</th>
                <th className="px-3 py-2 font-medium">Due</th>
                <th className="px-3 py-2 font-medium">Next</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                    Loading automation queue…
                  </td>
                </tr>
              ) : visibleTasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                    No open automated tasks. When a new enquiry arrives, the 5-minute first-call task queues here.
                  </td>
                </tr>
              ) : (
                visibleTasks.slice(0, 40).map((task) => {
                  const step = nextStep(task);
                  const busy = completingTaskId === task.id;
                  return (
                    <tr key={task.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{TASK_TYPE_LABEL[task.type || ""] || task.type}</div>
                        <div className="text-xs text-slate-400">
                          {task.status}
                          {task.escalatedAt ? " · SLA breach" : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{task.customerName || "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{task.assigneeName || "—"}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">
                        {task.dueAt ? new Date(task.dueAt).toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={step.href} className="text-xs font-medium text-sky-700 hover:underline">
                            {step.label}
                          </Link>
                          {task.id && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void completeTask(task.id as string)}
                              className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                            >
                              {busy ? "Completing…" : "Complete"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
