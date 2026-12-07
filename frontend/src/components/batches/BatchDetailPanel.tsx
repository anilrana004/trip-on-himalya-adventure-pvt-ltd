"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type BatchCommandCenter,
  type UpcomingBatch,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { canWriteLeads, canWriteOperations } from "@/lib/rbac";
import { inr, inferRegion } from "@/components/treks/trekUi";
import {
  arrangementBadge,
  batchCode,
  cutoffUrgency,
  formatShort,
  permitStatus,
  seasonType,
  statusClass,
  transportLabel,
  tripCover,
  uiStatus,
} from "@/components/batches/batchUi";

type TabId =
  | "overview"
  | "travellers"
  | "leads"
  | "waitlist"
  | "compliance"
  | "operations"
  | "broadcast";

export function BatchDetailPanel({
  batch,
  durationDays,
  tripCategory,
  otherBatches,
  canManage,
  onClose,
  onEdit,
  onMutated,
}: {
  batch: UpcomingBatch;
  durationDays: number;
  tripCategory?: string;
  otherBatches: UpcomingBatch[];
  canManage: boolean;
  onClose: () => void;
  onEdit: () => void;
  onMutated: () => void;
}) {
  const { user } = useAuth();
  const canOps = canWriteOperations(user?.role);
  const canSales = canWriteLeads(user?.role);

  const [tab, setTab] = useState<TabId>("overview");
  const [cc, setCc] = useState<BatchCommandCenter | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Transfer modal state
  const [transferBookingId, setTransferBookingId] = useState<string | null>(null);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferReason, setTransferReason] = useState("");

  // Waitlist quick add state
  const [wlName, setWlName] = useState("");
  const [wlMobile, setWlMobile] = useState("");
  const [wlSeats, setWlSeats] = useState("1");
  const [wlNotes, setWlNotes] = useState("");

  // Operations edit state
  const [opsForm, setOpsForm] = useState({
    minCapacity: "6",
    baseCamp: "",
    permitStatus: "NOT_STARTED",
    hotelStatus: "NOT_ARRANGED",
    transportStatus: "NOT_ARRANGED",
    briefingStatus: "PENDING",
    supportStaff: "",
    roomingCutoffDate: "",
    paymentCutoffDate: "",
    transportCutoffDate: "",
    dispatchNotes: "",
    closeoutNotes: "",
  });

  // Broadcast & closeout state
  const [bcAudience, setBcAudience] = useState<"CONFIRMED_TRAVELLERS" | "ALL_BOOKINGS" | "WAITLIST">(
    "CONFIRMED_TRAVELLERS",
  );
  const [bcChannel, setBcChannel] = useState<"WHATSAPP" | "EMAIL">("WHATSAPP");
  const [bcSubject, setBcSubject] = useState("");
  const [bcMessage, setBcMessage] = useState("");
  const [closeoutNoteInput, setCloseoutNoteInput] = useState("");
  const [showCompletePrompt, setShowCompletePrompt] = useState(false);

  const loadCommandCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getBatchCommandCenter(batch.id);
      setCc(data);
      setOpsForm({
        minCapacity: String(data.batch.minCapacity ?? 6),
        baseCamp: data.batch.baseCamp ?? "",
        permitStatus: data.batch.permitStatus ?? "NOT_STARTED",
        hotelStatus: data.batch.hotelStatus ?? "NOT_ARRANGED",
        transportStatus: data.batch.transportStatus ?? "NOT_ARRANGED",
        briefingStatus: data.batch.briefingStatus ?? "PENDING",
        supportStaff: data.batch.supportStaff ?? "",
        roomingCutoffDate: data.batch.roomingCutoffDate ?? "",
        paymentCutoffDate: data.batch.paymentCutoffDate ?? "",
        transportCutoffDate: data.batch.transportCutoffDate ?? "",
        dispatchNotes: data.batch.dispatchNotes ?? "",
        closeoutNotes: data.batch.closeoutNotes ?? "",
      });
    } catch (err) {
      setError(formatApiError(err, "Could not load batch command center"));
    } finally {
      setLoading(false);
    }
  }, [batch.id]);

  useEffect(() => {
    void loadCommandCenter();
  }, [loadCommandCenter]);

  const effectiveBatch: UpcomingBatch = cc
    ? {
        ...batch,
        status: cc.batch.status,
        seatsBooked: cc.batch.seatsBooked,
        maxCapacity: cc.batch.maxCapacity,
        available: cc.batch.available,
        fillPercent: cc.batch.fillPercent,
        guideName: cc.batch.guideName,
        transportPlan: cc.batch.transportPlan,
        permitStatus: cc.batch.permitStatus,
        hotelStatus: cc.batch.hotelStatus,
        transportStatus: cc.batch.transportStatus,
        briefingStatus: cc.batch.briefingStatus,
        baseCamp: cc.batch.baseCamp,
        minCapacity: cc.batch.minCapacity,
      }
    : batch;

  const ui = uiStatus(effectiveBatch, durationDays);
  const permit = permitStatus(effectiveBatch, ui);
  const code = batchCode(effectiveBatch);
  const nights = Math.max(0, durationDays - 1);
  const returnDate = cc?.batch.returnDate ?? (() => {
    const d = new Date(`${batch.departureDate}T00:00:00`);
    d.setDate(d.getDate() + nights);
    return d.toISOString().slice(0, 10);
  })();
  const fill = Math.min(100, Number(effectiveBatch.fillPercent ?? 0));

  const sameTripTransferTargets = otherBatches.filter(
    (b) => b.id !== batch.id && b.tripId === batch.tripId && b.status === "OPEN" && b.available > 0,
  );

  async function runAction(key: string, fn: () => Promise<void>, successMessage: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      await loadCommandCenter();
      onMutated();
      setNotice(successMessage);
    } catch (err) {
      setError(formatApiError(err, "Action failed"));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveOperations(e: FormEvent) {
    e.preventDefault();
    await runAction(
      "save-ops",
      async () => {
        await api.updateBatchOperations(batch.id, {
          minCapacity: Math.max(1, Number(opsForm.minCapacity) || 6),
          baseCamp: opsForm.baseCamp.trim() || undefined,
          permitStatus: opsForm.permitStatus as "NOT_STARTED" | "APPLIED" | "APPROVED" | "NOT_REQUIRED",
          hotelStatus: opsForm.hotelStatus as "NOT_ARRANGED" | "PENDING" | "CONFIRMED",
          transportStatus: opsForm.transportStatus as "NOT_ARRANGED" | "PENDING" | "CONFIRMED",
          briefingStatus: opsForm.briefingStatus as "PENDING" | "SENT" | "COMPLETED",
          supportStaff: opsForm.supportStaff.trim() || undefined,
          roomingCutoffDate: opsForm.roomingCutoffDate || undefined,
          paymentCutoffDate: opsForm.paymentCutoffDate || undefined,
          transportCutoffDate: opsForm.transportCutoffDate || undefined,
          dispatchNotes: opsForm.dispatchNotes.trim() || undefined,
          closeoutNotes: opsForm.closeoutNotes.trim() || undefined,
        });
      },
      "Saved operations readiness & cutoffs.",
    );
  }

  async function handleAddWaitlist(e: FormEvent) {
    e.preventDefault();
    await runAction(
      "add-wl",
      async () => {
        await api.addBatchWaitlist(batch.id, {
          customerName: wlName.trim(),
          mobileNumber: wlMobile.trim(),
          numSeats: Math.max(1, Number(wlSeats) || 1),
          notes: wlNotes.trim() || undefined,
        });
        setWlName("");
        setWlMobile("");
        setWlSeats("1");
        setWlNotes("");
      },
      "Added party to batch waitlist.",
    );
  }

  async function handleBroadcast(e: FormEvent) {
    e.preventDefault();
    if (!bcMessage.trim()) return;
    setBusy("broadcast");
    setError(null);
    setNotice(null);
    try {
      const res = await api.broadcastBatch(batch.id, {
        audience: bcAudience,
        channel: bcChannel,
        subject: bcSubject.trim() || undefined,
        message: bcMessage.trim(),
      });
      setNotice(
        `Broadcast finished: ${res.sentCount} sent, ${res.blockedCount} blocked by consent/suppression, ${res.skippedNoContact} missing contact.`,
      );
      setBcMessage("");
    } catch (err) {
      setError(formatApiError(err, "Could not send broadcast"));
    } finally {
      setBusy(null);
    }
  }

  async function handleDownloadManifest() {
    setBusy("csv");
    setError(null);
    try {
      const csv = await api.downloadBatchManifestCsv(batch.id);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `manifest-${code}-${batch.departureDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatApiError(err, "Could not export CSV manifest"));
    } finally {
      setBusy(null);
    }
  }

  const tabs: [TabId, string][] = [
    ["overview", "Overview"],
    ["travellers", `Manifest (${cc?.bookings.length ?? 0})`],
    ["leads", `Leads (${cc?.matchedLeads.length ?? 0})`],
    ["waitlist", `Waitlist (${cc?.waitlist.filter((w) => w.status === "WAITING" || w.status === "OFFERED").length ?? 0})`],
    ["compliance", `Compliance (${cc?.compliance.compliancePercent ?? 0}%)`],
    ["operations", "Ops & Plan"],
    ["broadcast", "Broadcast"],
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl xl:w-[460px]">
      <div className="relative h-32" style={{ background: tripCover(null, batch.tripName) }}>
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 rounded-md bg-white/90 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-white"
        >
          ✕
        </button>
        <div className="absolute left-3 top-2.5 flex items-center gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusClass(ui)}`}>
            {ui}
          </span>
          {cc && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                cc.readiness.scorePercent >= 80
                  ? "bg-emerald-500 text-white"
                  : cc.readiness.scorePercent >= 50
                    ? "bg-amber-400 text-slate-900"
                    : "bg-rose-500 text-white"
              }`}
            >
              Readiness {cc.readiness.scorePercent}%
            </span>
          )}
        </div>
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-white">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">
              {batch.tripName} · {code}
            </div>
            <div className="text-[11px] text-white/85">
              {formatShort(batch.departureDate)} → {formatShort(returnDate)} ·{" "}
              {seasonType(tripCategory, batch.tripName)} · {inferRegion(batch.tripName)}
            </div>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onEdit}
              className="shrink-0 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white"
            >
              Edit
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-0.5 overflow-x-auto border-b border-slate-100 px-2 pt-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-t-md px-2.5 py-2 text-[11px] font-semibold transition ${
              tab === id ? "bg-sky-50 text-sky-700" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="max-h-[75vh] flex-1 overflow-y-auto p-4 text-sm">
        {error && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {loading && !cc && (
          <div className="py-10 text-center text-xs text-slate-400">Loading batch command center…</div>
        )}

        {tab === "overview" && cc && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Seat Pool &amp; Viability</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {cc.batch.seatsBooked}/{cc.batch.maxCapacity} booked ({cc.batch.available} open)
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    fill >= 90 ? "bg-rose-500" : fill >= 70 ? "bg-amber-400" : "bg-emerald-500"
                  }`}
                  style={{ width: `${fill}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span
                  className={
                    cc.batch.belowMinCapacity
                      ? "font-semibold text-amber-700"
                      : "font-semibold text-emerald-700"
                  }
                >
                  {cc.batch.belowMinCapacity
                    ? `Below min group (${cc.batch.seatsBooked}/${cc.batch.minCapacity} min)`
                    : `Viable group (${cc.batch.minCapacity} min met)`}
                </span>
                {cc.financials.activeHoldsCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    {cc.financials.heldSeatsCount} seat(s) in 2h hold
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <MetricBox
                label="Confirmed Revenue"
                value={inr(cc.financials.confirmedNetRevenue)}
                sub={`Pipeline quotes: ${inr(cc.financials.quotationPipelineRevenue)}`}
                tone="sky"
              />
              <MetricBox
                label="Collected / Balance Due"
                value={inr(cc.financials.collectedAmount)}
                sub={`Balance due: ${inr(cc.financials.outstandingBalance)}`}
                tone={cc.financials.outstandingBalance > 0 ? "amber" : "emerald"}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <InfoCell label="Guide / Leader" value={cc.batch.guideName || "Unassigned"} />
              <InfoCell label="Transport" value={transportLabel(cc.batch.transportPlan)} />
              <InfoCell label="Base Camp" value={cc.batch.baseCamp || "Not set"} />
              <InfoCell
                label="Permits"
                value={
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${permit.className}`}>
                    {permit.label}
                  </span>
                }
              />
              <InfoCell
                label="Hotel / Stay"
                value={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      arrangementBadge(cc.batch.hotelStatus).className
                    }`}
                  >
                    {arrangementBadge(cc.batch.hotelStatus).label}
                  </span>
                }
              />
              <InfoCell
                label="Transport Ops"
                value={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      arrangementBadge(cc.batch.transportStatus).className
                    }`}
                  >
                    {arrangementBadge(cc.batch.transportStatus).label}
                  </span>
                }
              />
            </div>

            <div className="rounded-xl border border-slate-100 bg-white p-3 text-xs">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Operator Cutoff Dates
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[10px] text-slate-400">Rooming / Permits</div>
                  <div className={cutoffUrgency(cc.batch.roomingCutoffDate).className}>
                    {cutoffUrgency(cc.batch.roomingCutoffDate).label}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Final Payment</div>
                  <div className={cutoffUrgency(cc.batch.paymentCutoffDate).className}>
                    {cutoffUrgency(cc.batch.paymentCutoffDate).label}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Transport Lock</div>
                  <div className={cutoffUrgency(cc.batch.transportCutoffDate).className}>
                    {cutoffUrgency(cc.batch.transportCutoffDate).label}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-white p-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Departure Blockers ({cc.readiness.blockers.length})
                </span>
                <span className="font-semibold text-slate-700">{cc.readiness.scorePercent}% Ready</span>
              </div>
              {cc.readiness.blockers.length === 0 ? (
                <p className="text-emerald-700 font-medium">All pre-departure checks cleared.</p>
              ) : (
                <ul className="space-y-1 text-slate-600">
                  {cc.readiness.blockers.map((b) => (
                    <li key={b} className="flex items-start gap-1.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {canOps && cc.batch.status !== "CANCELLED" && cc.batch.status !== "COMPLETED" && (
              <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3 text-xs">
                <div className="font-semibold text-sky-900">Batch Lifecycle Controls</div>
                <div className="flex flex-wrap gap-1.5">
                  {cc.batch.status !== "READY_FOR_DEPARTURE" && cc.batch.status !== "IN_PROGRESS" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        void runAction(
                          "ready",
                          async () => {
                            await api.updateBatch(batch.id, { status: "READY_FOR_DEPARTURE" });
                          },
                          "Marked batch READY_FOR_DEPARTURE.",
                        )
                      }
                      className="rounded-lg bg-sky-600 px-2.5 py-1.5 font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {busy === "ready" ? "Checking…" : "Mark Ready to Depart"}
                    </button>
                  )}
                  {cc.batch.status !== "IN_PROGRESS" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        void runAction(
                          "dispatch",
                          async () => {
                            await api.dispatchBatch(batch.id, { notes: opsForm.dispatchNotes || undefined });
                          },
                          "Batch dispatched onto trek (IN_PROGRESS).",
                        )
                      }
                      className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busy === "dispatch" ? "Dispatching…" : "Dispatch Trek"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setShowCompletePrompt((v) => !v)}
                    className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    End-of-Batch Complete
                  </button>
                </div>

                {showCompletePrompt && (
                  <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[11px] font-medium text-slate-700">
                      Completing closes this batch and marks all CONFIRMED bookings as COMPLETED.
                    </div>
                    <textarea
                      rows={2}
                      value={closeoutNoteInput}
                      onChange={(e) => setCloseoutNoteInput(e.target.value)}
                      placeholder="Closeout notes (safe return, incident-free, review reminder)…"
                      className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCompletePrompt(false)}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          void runAction(
                            "complete",
                            async () => {
                              await api.completeBatch(batch.id, {
                                notes: closeoutNoteInput.trim() || undefined,
                              });
                              setShowCompletePrompt(false);
                            },
                            "Batch completed and confirmed bookings closed out.",
                          )
                        }
                        className="rounded bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        {busy === "complete" ? "Completing…" : "Confirm End-of-Batch"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {cc.batch.status === "COMPLETED" && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <div className="font-semibold">Batch Completed</div>
                <div className="mt-0.5 text-[11px]">
                  Closed {cc.batch.completedAt ? formatShort(cc.batch.completedAt.slice(0, 10)) : "—"}
                  {cc.batch.closeoutNotes ? ` · ${cc.batch.closeoutNotes}` : ""}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "travellers" && cc && (
          <div className="space-y-2.5">
            {cc.bookings.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                No bookings on this batch yet. Check the Leads tab to convert date-matched leads.
              </div>
            )}
            {cc.bookings.map((b) => {
              const isTransferOpen = transferBookingId === b.bookingId;
              const holdCountdown =
                b.holdStatus === "HELD" && b.holdExpiresAt ? formatHoldRemaining(b.holdExpiresAt) : null;
              return (
                <div key={b.bookingId} className="rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{b.customerName}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {b.bookingRef}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            b.status === "CONFIRMED" || b.status === "COMPLETED"
                              ? "bg-emerald-100 text-emerald-800"
                              : b.status === "QUOTATION"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {b.status}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {b.numTravellers} pax · {b.customerMobile || "No phone"}
                        {b.opsRef ? ` · Ops ${b.opsRef}` : ""}
                      </div>
                      {holdCountdown && (
                        <div className="mt-1 text-[10px] font-semibold text-amber-700">
                          Seat hold expires in {holdCountdown}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-bold tabular-nums text-slate-900">{inr(b.netAmount)}</div>
                      <div
                        className={`text-[10px] font-semibold ${
                          b.balanceAmount > 0 ? "text-amber-700" : "text-emerald-700"
                        }`}
                      >
                        {b.balanceAmount > 0 ? `Due ${inr(b.balanceAmount)}` : "Paid"}
                      </div>
                    </div>
                  </div>

                  {b.travellers.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {b.travellers.map((t) => (
                        <span
                          key={t.id}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-700"
                        >
                          {t.fullName}
                          {t.age ? ` (${t.age})` : ""}
                        </span>
                      ))}
                    </div>
                  )}

                  {canSales && (b.status === "QUOTATION" || b.status === "CONFIRMED") && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {b.status === "QUOTATION" && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() =>
                            void runAction(
                              `confirm-${b.bookingId}`,
                              async () => {
                                await api.updateBookingStatus(b.bookingId, { status: "CONFIRMED" });
                              },
                              `Confirmed ${b.bookingRef}.`,
                            )
                          }
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Confirm Booking
                        </button>
                      )}
                      {sameTripTransferTargets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setTransferBookingId(isTransferOpen ? null : b.bookingId);
                            setTransferTargetId(sameTripTransferTargets[0]?.id ?? "");
                          }}
                          className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                        >
                          Transfer Date
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          void runAction(
                            `cancel-${b.bookingId}`,
                            async () => {
                              await api.updateBookingStatus(b.bookingId, { status: "CANCELLED" });
                            },
                            `Cancelled ${b.bookingRef} and released seats.`,
                          )
                        }
                        className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {isTransferOpen && (
                    <div className="mt-2 space-y-2 rounded-lg border border-sky-200 bg-sky-50/60 p-2.5">
                      <label className="block text-[10px] font-semibold text-slate-600">
                        Move {b.numTravellers} seat(s) to open departure
                        <select
                          value={transferTargetId}
                          onChange={(e) => setTransferTargetId(e.target.value)}
                          className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          {sameTripTransferTargets.map((tb) => (
                            <option key={tb.id} value={tb.id}>
                              {tb.departureDate} · {tb.available} seats left
                            </option>
                          ))}
                        </select>
                      </label>
                      <input
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                        placeholder="Reason (guest date shift / batch merge)"
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTransferBookingId(null)}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!transferTargetId || busy !== null}
                          onClick={() =>
                            void runAction(
                              `transfer-${b.bookingId}`,
                              async () => {
                                await api.transferBookingBatch(b.bookingId, {
                                  targetBatchId: transferTargetId,
                                  reason: transferReason.trim() || undefined,
                                });
                                setTransferBookingId(null);
                                setTransferReason("");
                              },
                              `Transferred ${b.bookingRef} to new departure date.`,
                            )
                          }
                          className="rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Confirm Transfer
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === "leads" && cc && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-500">
              Pipeline leads matching {cc.batch.tripName} near {cc.batch.departureDate} (or assigned to this batch).
            </p>
            {cc.matchedLeads.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                No date-matched pipeline leads right now.
              </div>
            )}
            {cc.matchedLeads.map((l) => (
              <div key={l.leadId} className="rounded-xl border border-slate-200 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/leads/${l.leadId}`} className="font-semibold text-slate-900 hover:text-sky-700">
                        {l.customerName}
                      </Link>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {l.status}
                      </span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        {l.heat}
                      </span>
                      {l.preferredForThisBatch && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          Assigned
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {l.numPersons} pax · {l.mobileNumber} ·{" "}
                      {l.dateDeltaDays === 0 ? "Exact date" : `±${l.dateDeltaDays}d from departure`}
                    </div>
                  </div>
                  {l.budget != null && <div className="font-semibold text-slate-700">{inr(l.budget)}</div>}
                </div>
                {canSales && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {l.fitsRemainingSeats ? (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          void runAction(
                            `conv-${l.leadId}`,
                            async () => {
                              await api.convertLeadToBatch(l.leadId, {
                                tripId: cc.batch.tripId,
                                batchId: cc.batch.id,
                                numTravellers: l.numPersons,
                              });
                            },
                            `Held ${l.numPersons} seat(s) for ${l.customerName}.`,
                          )
                        }
                        className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        Hold Seats &amp; Book
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          void runAction(
                            `wl-${l.leadId}`,
                            async () => {
                              await api.addBatchWaitlist(cc.batch.id, {
                                leadId: l.leadId,
                                numSeats: l.numPersons,
                              });
                            },
                            `Added ${l.customerName} to batch waitlist.`,
                          )
                        }
                        className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        Add to Waitlist
                      </button>
                    )}
                    <Link
                      href={`/leads/${l.leadId}`}
                      className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600"
                    >
                      Open Lead →
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "waitlist" && cc && (
          <div className="space-y-3 text-xs">
            {(canSales || canOps) && (
              <form onSubmit={handleAddWaitlist} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-800">Add party to waitlist</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={wlName}
                    onChange={(e) => setWlName(e.target.value)}
                    placeholder="Customer name"
                    className="rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    required
                    value={wlMobile}
                    onChange={(e) => setWlMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={wlSeats}
                    onChange={(e) => setWlSeats(e.target.value)}
                    placeholder="Seats"
                    className="rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    value={wlNotes}
                    onChange={(e) => setWlNotes(e.target.value)}
                    placeholder="Notes"
                    className="rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  + Add Waitlist Entry
                </button>
              </form>
            )}

            {cc.waitlist.length === 0 && (
              <p className="py-4 text-center text-slate-400">No waitlist entries on this batch.</p>
            )}
            {cc.waitlist.map((w) => (
              <div key={w.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{w.customerName}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        Priority {w.priorityScore}
                      </span>
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        {w.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {w.numSeats} seat(s) · {w.mobileNumber}
                      {w.notes ? ` · ${w.notes}` : ""}
                    </div>
                  </div>
                </div>
                {(w.status === "WAITING" || w.status === "OFFERED") && (canSales || canOps) && (
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      disabled={!w.canPromoteNow || busy !== null}
                      onClick={() =>
                        void runAction(
                          `promote-${w.id}`,
                          async () => {
                            await api.promoteBatchWaitlist(batch.id, w.id);
                          },
                          `Promoted ${w.customerName} to booking.`,
                        )
                      }
                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      {w.canPromoteNow ? "Promote to Booking" : `Wait (${cc.batch.available} open)`}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        void runAction(
                          `delwl-${w.id}`,
                          async () => {
                            await api.cancelBatchWaitlist(batch.id, w.id);
                          },
                          "Removed waitlist entry.",
                        )
                      }
                      className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "compliance" && cc && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Compliance Readiness</span>
                <span className="font-bold text-slate-900">
                  {cc.compliance.totalVerified}/{cc.compliance.totalRequired} verified ({cc.compliance.compliancePercent}%)
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Gate requires {cc.compliance.readyThresholdPercent}% across confirmed bookings.
              </p>
            </div>
            {cc.compliance.travellers.length === 0 && (
              <p className="py-4 text-center text-slate-400">No confirmed travellers on this batch yet.</p>
            )}
            {cc.compliance.travellers.map((tr) => (
              <div key={tr.travellerId} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    {tr.fullName}
                    {tr.age ? ` (${tr.age}y)` : ""}
                  </span>
                  <span className="font-semibold text-slate-700">
                    {tr.verifiedCount}/{tr.requiredCount} ({tr.compliancePercent}%)
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tr.items
                    .filter((item) => item.required)
                    .map((item) => (
                      <button
                        key={item.item}
                        type="button"
                        disabled={!canOps || item.status === "VERIFIED" || busy !== null}
                        onClick={() =>
                          void runAction(
                            `verify-${tr.travellerId}-${item.item}`,
                            async () => {
                              await api.markTravellerChecklist(tr.travellerId, [
                                { item: item.item, status: "VERIFIED" },
                              ]);
                            },
                            `Verified ${item.item.replace("_", " ")} for ${tr.fullName}.`,
                          )
                        }
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          item.status === "VERIFIED"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.status === "IN_PROGRESS"
                              ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                              : "bg-rose-100 text-rose-800 hover:bg-rose-200"
                        }`}
                        title={canOps && item.status !== "VERIFIED" ? "Click to mark VERIFIED" : undefined}
                      >
                        {item.item.replace(/_/g, " ")} · {item.status}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "operations" && cc && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleSaveOperations} className="space-y-2.5 rounded-xl border border-slate-200 p-3">
              <div className="font-semibold text-slate-900">Operations &amp; Cutoffs</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-slate-500">Min Viable Seats</span>
                  <input
                    type="number"
                    min={1}
                    disabled={!canOps}
                    value={opsForm.minCapacity}
                    onChange={(e) => setOpsForm((f) => ({ ...f, minCapacity: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Base Camp</span>
                  <input
                    disabled={!canOps}
                    value={opsForm.baseCamp}
                    onChange={(e) => setOpsForm((f) => ({ ...f, baseCamp: e.target.value }))}
                    placeholder="Sankri / Lohajung"
                    className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Permits</span>
                  <select
                    disabled={!canOps}
                    value={opsForm.permitStatus}
                    onChange={(e) => setOpsForm((f) => ({ ...f, permitStatus: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="NOT_STARTED">Not Started</option>
                    <option value="APPLIED">Applied</option>
                    <option value="APPROVED">Approved</option>
                    <option value="NOT_REQUIRED">Not Required</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Hotel / Camp</span>
                  <select
                    disabled={!canOps}
                    value={opsForm.hotelStatus}
                    onChange={(e) => setOpsForm((f) => ({ ...f, hotelStatus: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="NOT_ARRANGED">Not Arranged</option>
                    <option value="PENDING">Pending</option>
                    <option value="CONFIRMED">Confirmed</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Transport Ops</span>
                  <select
                    disabled={!canOps}
                    value={opsForm.transportStatus}
                    onChange={(e) => setOpsForm((f) => ({ ...f, transportStatus: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="NOT_ARRANGED">Not Arranged</option>
                    <option value="PENDING">Pending</option>
                    <option value="CONFIRMED">Confirmed</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Briefing / Sheet</span>
                  <select
                    disabled={!canOps}
                    value={opsForm.briefingStatus}
                    onChange={(e) => setOpsForm((f) => ({ ...f, briefingStatus: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="PENDING">Pending</option>
                    <option value="SENT">Sent</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="text-[10px] text-slate-500">Rooming Cutoff</span>
                  <input
                    type="date"
                    disabled={!canOps}
                    value={opsForm.roomingCutoffDate}
                    onChange={(e) => setOpsForm((f) => ({ ...f, roomingCutoffDate: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Payment Cutoff</span>
                  <input
                    type="date"
                    disabled={!canOps}
                    value={opsForm.paymentCutoffDate}
                    onChange={(e) => setOpsForm((f) => ({ ...f, paymentCutoffDate: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Transport Cutoff</span>
                  <input
                    type="date"
                    disabled={!canOps}
                    value={opsForm.transportCutoffDate}
                    onChange={(e) => setOpsForm((f) => ({ ...f, transportCutoffDate: e.target.value }))}
                    className="mt-0.5 w-full rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-[10px] text-slate-500">Support Staff (Co-guide / Cook / Porters)</span>
                <input
                  disabled={!canOps}
                  value={opsForm.supportStaff}
                  onChange={(e) => setOpsForm((f) => ({ ...f, supportStaff: e.target.value }))}
                  placeholder="Co-guide: Ramesh · Cook: Mohan"
                  className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-slate-500">Dispatch / Field Notes</span>
                <textarea
                  rows={2}
                  disabled={!canOps}
                  value={opsForm.dispatchNotes}
                  onChange={(e) => setOpsForm((f) => ({ ...f, dispatchNotes: e.target.value }))}
                  className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
                />
              </label>
              {canOps && (
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {busy === "save-ops" ? "Saving…" : "Save Batch Operations"}
                </button>
              )}
            </form>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-slate-900">Package Itinerary &amp; Plan</span>
                <Link href={`/trips/itineraries?tripId=${batch.tripId}`} className="font-semibold text-sky-700 hover:underline">
                  Edit in Trips →
                </Link>
              </div>
              {cc.trip.itinerary ? (
                <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-slate-600">
                  {cc.trip.itinerary}
                </pre>
              ) : (
                <p className="text-slate-400">No itinerary added on this package yet.</p>
              )}
              {cc.trip.inclusions && (
                <div className="mt-2 border-t border-slate-100 pt-2">
                  <span className="font-semibold text-slate-700">Inclusions:</span>{" "}
                  <span className="text-slate-600">{cc.trip.inclusions}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "broadcast" && cc && (
          <div className="space-y-3 text-xs">
            <form onSubmit={handleBroadcast} className="space-y-2.5 rounded-xl border border-slate-200 p-3">
              <div className="font-semibold text-slate-900">Batch Advisory Broadcast</div>
              <p className="text-[11px] text-slate-500">
                All messages pass through the CRM consent &amp; suppression gate before sending.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-slate-500">Audience</span>
                  <select
                    value={bcAudience}
                    onChange={(e) =>
                      setBcAudience(e.target.value as "CONFIRMED_TRAVELLERS" | "ALL_BOOKINGS" | "WAITLIST")
                    }
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="CONFIRMED_TRAVELLERS">Confirmed Travellers</option>
                    <option value="ALL_BOOKINGS">Confirmed + Quoted Holds</option>
                    <option value="WAITLIST">Waitlisted Parties</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">Channel</span>
                  <select
                    value={bcChannel}
                    onChange={(e) => setBcChannel(e.target.value as "WHATSAPP" | "EMAIL")}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </label>
              </div>
              {bcChannel === "EMAIL" && (
                <input
                  value={bcSubject}
                  onChange={(e) => setBcSubject(e.target.value)}
                  placeholder="Email subject (optional)"
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
                />
              )}
              <textarea
                required
                rows={4}
                disabled={!canOps}
                value={bcMessage}
                onChange={(e) => setBcMessage(e.target.value)}
                placeholder={`Reporting time at ${cc.batch.baseCamp || "base camp"}, weather update, gear checklist…`}
                className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs"
              />
              {canOps && (
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full rounded-lg bg-sky-600 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {busy === "broadcast" ? "Sending…" : "Send Batch Update"}
                </button>
              )}
            </form>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {canOps && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleDownloadManifest()}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              {busy === "csv" ? "Exporting…" : "Manifest CSV"}
            </button>
          )}
          <Link
            href="/operations/desk"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            Ops Handoffs
          </Link>
        </div>
        <Link
          href="/bookings"
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
        >
          All Bookings →
        </Link>
      </div>
    </aside>
  );
}

function formatHoldRemaining(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "expired";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function InfoCell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 font-medium text-slate-800">{value}</div>
    </div>
  );
}

function MetricBox({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: "sky" | "emerald" | "amber";
}) {
  const cls =
    tone === "emerald"
      ? "border-emerald-200 bg-emerald-50/60"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50/60"
        : "border-sky-200 bg-sky-50/60";
  return (
    <div className={`rounded-xl border p-2.5 ${cls}`}>
      <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">{value}</div>
      <div className="mt-0.5 text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}
