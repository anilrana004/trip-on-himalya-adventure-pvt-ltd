"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type Booking,
  type FieldIncident,
  type InboxThread,
  type OpsHandoff,
  type TeamTask,
} from "@/lib/api";
import { MANAGERS } from "@/lib/rbac";
import { AdminPage } from "@/components/AdminPage";

type Tab = "incidents" | "predeparture" | "inbox" | "tasks";

export default function SupportPage() {
  const [tab, setTab] = useState<Tab>("incidents");
  const [incidents, setIncidents] = useState<FieldIncident[]>([]);
  const [handoffs, setHandoffs] = useState<OpsHandoff[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inc, ops, bks, inbox, tsk] = await Promise.all([
        api.getIncidents(),
        api.getOperations({}).catch(() => [] as OpsHandoff[]),
        api.getBookings().catch(() => [] as Booking[]),
        api.getInboxThreads({ status: "OPEN", size: 25 }).catch(() => ({ content: [] as InboxThread[] })),
        api.getTaskDesk({ scope: "open", limit: 30 }).catch(() => [] as TeamTask[]),
      ]);
      setIncidents(inc);
      setHandoffs(ops);
      setBookings(bks);
      setThreads(inbox.content ?? []);
      setTasks(tsk);
    } catch (e) {
      setError(formatApiError(e, "Could not load support queue"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openIncidents = useMemo(
    () => incidents.filter((i) => i.status === "OPEN"),
    [incidents],
  );
  const attentionHandoffs = useMemo(
    () =>
      handoffs.filter(
        (h) =>
          h.hotelStatus !== "CONFIRMED" ||
          h.transportStatus !== "CONFIRMED" ||
          h.paymentStatus !== "COMPLETED",
      ),
    [handoffs],
  );
  const unreadThreads = useMemo(
    () => threads.filter((t) => (t.unreadCount ?? 0) > 0),
    [threads],
  );
  const bookingById = useMemo(() => {
    const m = new Map<string, Booking>();
    for (const b of bookings) if (b.id) m.set(b.id, b);
    return m;
  }, [bookings]);

  async function resolveIncident(id: string) {
    const text = (resolutions[id] || "").trim();
    if (!text) {
      setError("Enter a short resolution note before closing the incident.");
      return;
    }
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await api.resolveIncident(id, text);
      setNotice("Incident marked resolved.");
      await load();
    } catch (e) {
      setError(formatApiError(e, "Could not resolve incident"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminPage
      title="Customer Support & Escalations"
      subtitle="Live post-sale escalations, open traveller conversations, pre-departure gaps, and pending follow-ups."
      allowedRoles={MANAGERS}
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={load}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          <Link href="/operations/incidents" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">
            Log Incident →
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Open Field Incidents</div>
          <div className="mt-1 text-2xl font-bold text-rose-700">{openIncidents.length}</div>
          <div className="mt-1 text-xs text-slate-500">{incidents.length} total logged</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pre-Departure Gaps</div>
          <div className="mt-1 text-2xl font-bold text-amber-700">{attentionHandoffs.length}</div>
          <div className="mt-1 text-xs text-slate-500">Hotel, transport, or balance pending</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Open Inbox Threads</div>
          <div className="mt-1 text-2xl font-bold text-sky-700">{threads.length}</div>
          <div className="mt-1 text-xs text-slate-500">{unreadThreads.length} unread awaiting reply</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Open Team Tasks</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{tasks.length}</div>
          <div className="mt-1 text-xs text-slate-500">From task desk</div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ["incidents", `Incidents (${openIncidents.length} open)`],
            ["predeparture", `Pre-Departure Attention (${attentionHandoffs.length})`],
            ["inbox", `Inbox Threads (${threads.length})`],
            ["tasks", `Open Tasks (${tasks.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              tab === k ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading support queues…</p>
      ) : (
        <>
          {tab === "incidents" && (
            <div className="space-y-3">
              {incidents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                  No field incidents recorded.{" "}
                  <Link href="/operations/incidents" className="font-semibold text-sky-700 hover:underline">
                    Open Incidents Desk →
                  </Link>
                </div>
              ) : (
                incidents.map((inc) => (
                  <div key={inc.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-800">{inc.bookingRef || inc.bookingId}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {inc.kind}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              inc.status === "OPEN" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {inc.status}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900">
                          {inc.customerName || "Traveller"} · {inc.tripName || "Trek"} ({inc.occurredOn})
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{inc.summary}</p>
                        {inc.resolution && (
                          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                            Resolution: {inc.resolution}
                          </p>
                        )}
                      </div>
                      <Link href="/bookings" className="text-xs font-semibold text-sky-700 hover:underline">
                        Open Bookings →
                      </Link>
                    </div>
                    {inc.status === "OPEN" && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        <input
                          value={resolutions[inc.id] ?? ""}
                          onChange={(e) => setResolutions({ ...resolutions, [inc.id]: e.target.value })}
                          placeholder="Resolution summary (e.g. Oxygen cylinder + evacuation coordinated)"
                          className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === inc.id}
                          onClick={() => resolveIncident(inc.id)}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                        >
                          {busyId === inc.id ? "Resolving…" : "Resolve incident"}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "predeparture" && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Booking / Ops</th>
                    <th className="px-4 py-3">Traveller &amp; Trek</th>
                    <th className="px-4 py-3">Travel Date</th>
                    <th className="px-4 py-3">Hotel</th>
                    <th className="px-4 py-3">Transport</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Next Step</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attentionHandoffs.map((h) => {
                    const b = h.bookingId ? bookingById.get(h.bookingId) : undefined;
                    return (
                      <tr key={h.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                          {h.bookingRef || h.opsRef}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{h.customerName || b?.customerName || "Traveller"}</div>
                          <div className="text-slate-500">{h.tripName} · {h.pax} pax</div>
                        </td>
                        <td className="px-4 py-3">{h.travelDate}</td>
                        <td className="px-4 py-3">{h.hotelVendorName ? `${h.hotelVendorName} (${h.hotelStatus})` : h.hotelStatus}</td>
                        <td className="px-4 py-3">{h.transportVendorName ? `${h.transportVendorName} (${h.transportStatus})` : h.transportStatus}</td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                            {h.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <Link href="/operations/desk" className="font-semibold text-sky-700 hover:underline">
                              Ops Desk
                            </Link>
                            {h.bookingId && (
                              <Link href={`/payments?bookingId=${h.bookingId}`} className="font-semibold text-emerald-700 hover:underline">
                                Payments
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {attentionHandoffs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        All ops handoffs have confirmed arrangements and settled payments.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "inbox" && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Channel</th>
                    <th className="px-4 py-3">Unread</th>
                    <th className="px-4 py-3">Last message</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {threads.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{t.customerName || "Unknown"}</div>
                        <div className="text-slate-500">{t.customerMobile || "—"}</div>
                      </td>
                      <td className="px-4 py-3">{t.channel}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${t.unreadCount ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                          {t.unreadCount}
                        </span>
                      </td>
                      <td className="max-w-md truncate px-4 py-3 text-slate-600">{t.lastPreview || "—"}</td>
                      <td className="px-4 py-3">
                        <Link href="/messages" className="font-semibold text-sky-700 hover:underline">
                          Reply in Inbox →
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {threads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">No open inbox threads</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "tasks" && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Task</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Assignee</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{t.title || t.notes || t.type}</td>
                      <td className="px-4 py-3 text-slate-600">{t.customerName || "—"}</td>
                      <td className="px-4 py-3 text-slate-600">{t.assigneeName || "—"}</td>
                      <td className="px-4 py-3">{t.priority || "NORMAL"}</td>
                      <td className="px-4 py-3">{t.status}</td>
                      <td className="px-4 py-3 text-slate-500">{t.dueAt ? String(t.dueAt).slice(0, 10) : "—"}</td>
                    </tr>
                  ))}
                  {tasks.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">No open tasks</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </AdminPage>
  );
}
