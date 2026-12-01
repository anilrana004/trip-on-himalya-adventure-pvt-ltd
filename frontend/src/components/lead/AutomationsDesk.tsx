"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatApiError, type Task, type ZapierAutomationStatus } from "@/lib/api";
import { TASK_TYPE_LABEL } from "@/lib/taskLabels";

const RULES = [
  {
    title: "Lead intake",
    body: "Storefront and signed POST /api/webhook/lead create leads in CRM. Meta Lead Ads use native /api/webhook/meta when META_* is configured and ingest is on.",
  },
  {
    title: "First call (M1)",
    body: "Every new lead gets an INITIAL_CALL due in 5 minutes. Ads / website / storefront SLA is 15 minutes; other sources use a 1-hour SLA, then managers escalate.",
  },
  {
    title: "Call outcomes",
    body: "NO_ANSWER / BUSY / CALLBACK → CALLBACK in 2 hours. CONNECTED closes the first-call task. WRONG_NUMBER alerts managers. Soft-duplicate hits schedule M11 CALLBACK when no open call exists.",
  },
  {
    title: "Interested cadence (M2)",
    body: "Mark Interested → clears open first-call/callback, then Follow-up 1/3/8/15 days. Staff get in-app + email from the engine.",
  },
  {
    title: "Quote, book, lost (M3/M9/M10)",
    body: "Quotation sent → chase in 2 days. Booked or Lost → cancel open follow-ups and notify the owner.",
  },
  {
    title: "Booking confirm (M4/M7)",
    body: "Booking confirmed → WhatsApp BOOKING_CONFIRMED via SendGate, OPS prep task, and ops notify. Handoff row stays CORE.",
  },
  {
    title: "Payments (M5/M6)",
    body: "Balance due soon → PAYMENT_REMINDER (deduped per booking). Overdue → mark OVERDUE + ops notify. Razorpay webhooks still complete gateway payments.",
  },
  {
    title: "Capacity (M8)",
    body: "Batch scarcity threshold → notify OPS. Latch + min-group safety alerts stay CORE in CapacityAlertService.",
  },
  {
    title: "Documents & post-trip",
    body: "Doc-missing reminders, post-trip review, and 90-day re-engage run as native CRM sweeps with SendGate.",
  },
  {
    title: "Bulk campaigns",
    body: "Managers queue email or WhatsApp campaigns; CRM delivers only through SendGate (SES/sandbox or Interakt/sandbox). Consent + suppressions enforced.",
  },
  {
    title: "AI messaging agent (M12/M13)",
    body: "In-house OWN agent (no third-party LLM). When AI_AGENT_ENABLED is on and email/WhatsApp is workable, INTERESTED and quotation events get composed LEAD_FOLLOW_UP via SendGate. WhatsApp live path is Meta Cloud API.",
  },
];

function nextStep(task: Task): { label: string; href: string } {
  if (task.type === "QUOTATION" && task.leadId) {
    return { label: "Open the deal", href: `/deals?leadId=${task.leadId}` };
  }
  if (task.type === "QUOTATION") return { label: "Open the deal", href: "/deals" };
  if (task.type === "PAYMENT_REMINDER") return { label: "Open bookings", href: "/bookings" };
  if (task.type === "OPS") return { label: "Open bookings", href: "/bookings" };
  if (task.leadId) return { label: "Open the lead", href: `/leads?focus=${task.leadId}` };
  return { label: "Open the lead", href: "/leads" };
}

export function AutomationsDesk() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [zapier, setZapier] = useState<ZapierAutomationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>("ALL");
  const [completingId, setCompletingId] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getTasks({ status: "PENDING" }),
      api.getTasks({ status: "OVERDUE" }),
      api.getZapierAutomationStatus().catch(() => null),
    ])
      .then(([pending, overdue, zap]) => {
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
      .catch((err) => setError(formatApiError(err, "Could not load the follow-up queue")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const completeTask = async (taskId: string) => {
    setCompletingId(taskId);
    setError(null);
    try {
      await api.completeTask(taskId);
      await reload();
    } catch (err) {
      setError(formatApiError(err, "Could not complete the task"));
    } finally {
      setCompletingId(null);
    }
  };

  const overdue = tasks.filter((task) => task.status === "OVERDUE").length;
  const escalated = tasks.filter((task) => task.escalatedAt).length;
  const visible = useMemo(
    () => (selected === "ALL" ? tasks : tasks.filter((task) => task.type === selected)),
    [tasks, selected],
  );
  const types = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      const type = task.type || "CUSTOM";
      counts.set(type, (counts.get(type) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [tasks]);

  return (
    <div className="space-y-4">
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="text-sm text-slate-600">
        Native Trip On Himalaya automations — engine templates, SendGate delivery, and staff email all run inside this
        CRM. Rows below are open tasks already created.
      </p>

      {zapier?.native && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Native delivery</h2>
            <span className="text-xs text-slate-500">
              Campaigns default · {zapier.native.defaultCampaignDelivery}
            </span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            <li className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2">
              <div className="text-sm font-medium text-slate-800">Email gateway</div>
              <div className="mt-1 text-[11px] text-slate-500">Mode · {zapier.native.emailMode}</div>
              <div className="mt-1 text-[11px] text-slate-500">{zapier.native.lifecycleAlerts}</div>
            </li>
            <li className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2">
              <div className="text-sm font-medium text-slate-800">WhatsApp gateway</div>
              <div className="mt-1 text-[11px] text-slate-500">Mode · {zapier.native.whatsappMode}</div>
              <div className="mt-1 text-[11px] text-slate-500">{zapier.native.bookingWhatsApp}</div>
            </li>
            <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-sm font-medium text-slate-800">Lead webhook secret</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {zapier.native.leadWebhookSecretConfigured
                  ? "Configured — Facebook Zap / storefront HMAC intake ready"
                  : "Set WEBHOOK_SECRET for signed inbound leads"}
              </div>
            </li>
            <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium text-slate-800">Meta native leadgen</div>
                <span
                  className={`text-[11px] font-semibold ${
                    zapier.native.metaLeadgenIngestEnabled ? "text-amber-700" : "text-slate-600"
                  }`}
                >
                  {zapier.native.metaLeadgenIngestEnabled ? "Ingest ON" : "Ack only"}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {zapier.native.metaIntake ||
                  (zapier.native.metaConfigured
                    ? "Graph token present"
                    : "Set META_ACCESS_TOKEN / META_APP_SECRET for native path")}
              </div>
            </li>
            <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium text-slate-800">AI messaging agent</div>
                <span
                  className={`text-[11px] font-semibold ${
                    zapier.native.aiAgentReady ? "text-emerald-700" : "text-slate-600"
                  }`}
                >
                  {zapier.native.aiAgentReady ? "Ready" : zapier.native.aiAgentEnabled ? "Not ready" : "Off"}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {zapier.native.aiAgentStatus || "Set AI_AGENT_ENABLED to compose guest follow-ups"}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Email {zapier.native.aiEmailWorkable ? "workable" : "blocked"} · WhatsApp{" "}
                {zapier.native.aiWhatsappWorkable ? "workable" : "blocked"}
              </div>
            </li>
            <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium text-slate-800">MIGRATE engine shadow</div>
                <span
                  className={`text-[11px] font-semibold ${
                    zapier.migrate?.engineLive
                      ? "text-emerald-700"
                      : zapier.native.migrateShadowEnabled
                        ? "text-sky-700"
                        : "text-slate-600"
                  }`}
                >
                  {zapier.migrate?.engineLive
                    ? "Engine live"
                    : zapier.native.migrateShadowEnabled
                      ? zapier.native.automationDryRun
                        ? "Shadow · dry-run"
                        : zapier.native.legacyEffectsEnabled
                          ? "Templates + legacy"
                          : "Templates ON"
                      : "Off"}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {zapier.native.migrateShadow ||
                  "M1–M11 native templates own journey effects when engine is live"}
              </div>
            </li>
          </ul>
        </section>
      )}

      {zapier?.migrate && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Native templates (M1–M13)</h2>
            <span className="text-xs text-slate-500">
              {zapier.migrate.templates.filter((t) => t.active).length}/{zapier.migrate.templates.length}{" "}
              active
              {zapier.migrate.engineLive
                ? " · engine owns effects"
                : zapier.migrate.dryRun
                  ? " · effects skipped"
                  : zapier.migrate.legacyEffectsEnabled
                    ? " · legacy also on"
                    : ""}
            </span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {zapier.migrate.templates.map((template) => (
              <li
                key={template.slug}
                className={`rounded-lg border px-3 py-2 ${
                  template.active
                    ? "border-sky-200 bg-sky-50/40"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-medium text-slate-800">{template.name}</div>
                  <span
                    className={`text-[11px] font-semibold ${
                      template.active ? "text-sky-700" : "text-slate-500"
                    }`}
                  >
                    {template.active ? `v${template.version ?? "?"}` : "Not seeded"}
                  </span>
                </div>
                <code className="mt-1 block truncate text-[10px] text-slate-400">{template.slug}</code>
              </li>
            ))}
          </ul>
        </section>
      )}

      {zapier && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">External pipes (removed)</h2>
            <span className="text-xs text-slate-500">Zapier retired · native owns delivery</span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {zapier.hooks.map((hook) => {
              const isZapPipe = hook.env?.startsWith("ZAPIER_");
              const active = !isZapPipe && (hook.active ?? hook.configured);
              return (
                <li
                  key={hook.id}
                  className={`rounded-lg border px-3 py-2 ${
                    isZapPipe
                      ? "border-slate-200 bg-slate-50"
                      : active
                        ? "border-emerald-200 bg-emerald-50/50"
                        : hook.configured
                          ? "border-slate-200 bg-slate-50"
                          : "border-amber-200 bg-amber-50/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-medium text-slate-800">{hook.label}</div>
                    <span
                      className={`text-[11px] font-semibold ${
                        isZapPipe
                          ? "text-slate-500"
                          : active
                            ? "text-emerald-700"
                            : hook.configured
                              ? "text-slate-600"
                              : "text-amber-700"
                      }`}
                    >
                      {isZapPipe ? "Removed" : active ? "Ready" : hook.configured ? "Paused" : "Set env"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">{hook.zap}</div>
                  {hook.note && <div className="mt-1 text-[11px] text-slate-500">{hook.note}</div>}
                  {!isZapPipe && (
                    <code className="mt-1 block truncate text-[10px] text-slate-400">{hook.env}</code>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {RULES.map((rule) => (
          <div key={rule.title} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="text-sm font-semibold text-slate-900">{rule.title}</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{rule.body}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelected("ALL")}
          className={`rounded-full px-3 py-1 text-sm ${selected === "ALL" ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
        >
          Open queue · {tasks.length}
          {overdue ? ` · ${overdue} overdue` : ""}
          {escalated ? ` · ${escalated} escalated` : ""}
        </button>
        {types.map(([type, count]) => (
          <button
            key={type}
            type="button"
            onClick={() => setSelected(type)}
            className={`rounded-full px-3 py-1 text-sm ${selected === type ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
          >
            {TASK_TYPE_LABEL[type] || type} · {count}
          </button>
        ))}
        <button type="button" onClick={reload} className="rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-700">
          Refresh
        </button>
        <Link href="/tasks" className="ml-auto text-sm font-medium text-sky-700 hover:underline">
          Work the queue
        </Link>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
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
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                  No open automated tasks. When Facebook or a desk lead arrives, the first-call task appears here.
                </td>
              </tr>
            ) : (
              visible.map((task) => {
                const step = nextStep(task);
                const busy = completingId === task.id;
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
                            onClick={() => completeTask(task.id as string)}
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
      </section>
    </div>
  );
}
