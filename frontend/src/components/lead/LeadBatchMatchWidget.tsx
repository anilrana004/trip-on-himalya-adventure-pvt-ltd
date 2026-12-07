"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  api,
  ApiClientError,
  formatApiError,
  type BatchMatchOption,
  type Lead,
  type LeadBatchMatchResponse,
  type Trip,
} from "@/lib/api";
import { inr } from "@/lib/leadUi";

type Props = {
  lead: Lead;
  trips: Trip[];
  canWrite: boolean;
  canCreateBatch?: boolean;
  onUpdated: () => void | Promise<void>;
};

export function LeadBatchMatchWidget({
  lead,
  trips,
  canWrite,
  canCreateBatch = false,
  onUpdated,
}: Props) {
  const leadId = lead.id as string;
  const [data, setData] = useState<LeadBatchMatchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const [editTripId, setEditTripId] = useState(lead.tripId ?? "");
  const [editTravelDate, setEditTravelDate] = useState(lead.travelDate ?? "");
  const [editPax, setEditPax] = useState(String(lead.numPersons ?? 1));
  const [flexDays, setFlexDays] = useState(String(lead.dateFlexibilityDays ?? 7));

  const [confirmModeBatchId, setConfirmModeBatchId] = useState<string | null>(null);
  const [confirmNow, setConfirmNow] = useState(false);
  const [discount, setDiscount] = useState("");
  const [convertNotes, setConvertNotes] = useState("");
  const [customTravelDate, setCustomTravelDate] = useState(lead.travelDate ?? "");
  const [newBatchCapacity, setNewBatchCapacity] = useState("16");

  useEffect(() => {
    setEditTripId(lead.tripId ?? "");
    setEditTravelDate(lead.travelDate ?? "");
    setCustomTravelDate(lead.travelDate ?? "");
    setEditPax(String(lead.numPersons ?? 1));
    setFlexDays(String(lead.dateFlexibilityDays ?? 7));
  }, [lead.id, lead.tripId, lead.travelDate, lead.numPersons, lead.dateFlexibilityDays]);

  const loadMatches = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const res = await api.getLeadMatchingBatches(leadId);
      setData(res);
      setUnavailable(false);
      setError(null);
    } catch (err) {
      const routeMissing =
        err instanceof ApiClientError &&
        err.status === 404 &&
        (!err.body.message || err.body.message === "No endpoint for this path");
      if (routeMissing) {
        setUnavailable(true);
      } else {
        setError(formatApiError(err, "Could not load matching departures"));
      }
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  async function saveReadinessFields() {
    if (!canWrite) return;
    setBusyKey("save-readiness");
    setError(null);
    setNotice(null);
    try {
      await api.updateLead(leadId, {
        tripId: editTripId || undefined,
        travelDate: editTravelDate || undefined,
        numPersons: Math.max(1, Number(editPax) || 1),
        dateFlexibilityDays: Math.max(0, Math.min(90, Number(flexDays) || 0)),
      });
      await loadMatches();
      await onUpdated();
      setNotice("Updated travel date & batch matching.");
    } catch (err) {
      setError(formatApiError(err, "Could not update date preferences"));
    } finally {
      setBusyKey(null);
    }
  }

  async function assignToBatch(batchId: string | null) {
    if (!canWrite) return;
    setBusyKey(`assign-${batchId ?? "clear"}`);
    setError(null);
    setNotice(null);
    try {
      await api.assignLeadBatch(leadId, {
        batchId,
        dateFlexibilityDays: Math.max(0, Math.min(90, Number(flexDays) || 7)),
        syncTravelDate: true,
      });
      await loadMatches();
      await onUpdated();
      setNotice(batchId ? "Lead pushed onto target departure date." : "Cleared target batch assignment.");
    } catch (err) {
      setError(formatApiError(err, "Could not assign departure"));
    } finally {
      setBusyKey(null);
    }
  }

  async function convertMatch(opt: BatchMatchOption, immediate = false, waitlist = false) {
    if (!canWrite) return;
    setBusyKey(`convert-${opt.batchId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await api.convertLeadToBatch(leadId, {
        tripId: opt.tripId,
        batchId: opt.batchId,
        numTravellers: Math.max(1, Number(editPax) || lead.numPersons || 1),
        discountAmount: discount ? Number(discount) : undefined,
        confirmImmediately: immediate,
        waitlistIfFull: waitlist,
        notes: convertNotes.trim() || undefined,
      });
      setConfirmModeBatchId(null);
      setDiscount("");
      setConvertNotes("");
      setNotice(res.outcomeMessage);
      await loadMatches();
      await onUpdated();
    } catch (err) {
      setError(formatApiError(err, "Could not convert lead to batch"));
    } finally {
      setBusyKey(null);
    }
  }

  async function convertCustomFit(tripId: string) {
    if (!canWrite || !customTravelDate) return;
    setBusyKey(`custom-${tripId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await api.convertLeadToBatch(leadId, {
        tripId,
        travelDate: customTravelDate,
        numTravellers: Math.max(1, Number(editPax) || lead.numPersons || 1),
        confirmImmediately: confirmNow,
        notes: convertNotes.trim() || undefined,
      });
      setNotice(res.outcomeMessage);
      await loadMatches();
      await onUpdated();
    } catch (err) {
      setError(formatApiError(err, "Could not book custom package"));
    } finally {
      setBusyKey(null);
    }
  }

  async function createAndAssignBatch() {
    if (!canCreateBatch || !data?.suggestedTrips?.length || !data.requestedTravelDate) return;
    const fixedTrip = data.suggestedTrips.find((t) => t.bookingType === "FIXED_BATCH");
    if (!fixedTrip) return;
    setBusyKey("create-batch");
    setError(null);
    setNotice(null);
    try {
      const created = await api.createBatch(fixedTrip.id, {
        departureDate: data.requestedTravelDate,
        maxCapacity: Math.max(2, Number(newBatchCapacity) || 16),
      });
      await api.assignLeadBatch(leadId, {
        batchId: created.id,
        syncTravelDate: true,
        notes: "Created batch directly from lead requested travel date",
      });
      setNotice(`Scheduled ${fixedTrip.name} on ${data.requestedTravelDate} and assigned lead.`);
      await loadMatches();
      await onUpdated();
    } catch (err) {
      setError(formatApiError(err, "Could not schedule new batch"));
    } finally {
      setBusyKey(null);
    }
  }

  const isClosedLead = lead.status === "LOST" || lead.status === "BOOKING_CONFIRMED";
  const selectedTripObj = trips.find((t) => t.id === (editTripId || lead.tripId));
  const isCustomTrip = selectedTripObj?.bookingType === "CUSTOM_FIT";

  if (unavailable) {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
        <h3 className="font-bold uppercase tracking-wide">Departure matching is not live on this server</h3>
        <p className="mt-1 text-[11px] text-amber-800">
          The CRM server running here is an older build without batch matching. Ask an admin to redeploy the
          backend. Until then, book this traveller from the full booking form.
        </p>
        <Link
          href={`/bookings?leadId=${leadId}`}
          className="mt-2 inline-block rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
        >
          Open full booking form →
        </Link>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-sky-200/80 bg-gradient-to-br from-sky-50/70 via-white to-emerald-50/40 p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-sky-900">
            Date Readiness &amp; Batch Push
          </h3>
          <p className="text-[11px] text-slate-500">
            Match incoming interest to a departure date, hold seats in 1 click, or waitlist if full.
          </p>
        </div>
        {lead.preferredBatchDate && (
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            Target: {lead.preferredBatchDate}
          </span>
        )}
      </div>

      {lead.activeBookingId && (
        <div className="mt-2.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
          <div>
            <span className="font-semibold text-emerald-900">
              Linked booking {lead.activeBookingRef}
            </span>
            <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
              {lead.activeBookingStatus}
            </span>
          </div>
          <Link href={`/bookings?leadId=${leadId}`} className="font-semibold text-emerald-800 hover:underline">
            Open booking →
          </Link>
        </div>
      )}

      {error && (
        <p className="mt-2.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">{error}</p>
      )}
      {notice && (
        <p className="mt-2.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800">{notice}</p>
      )}

      {!isClosedLead && canWrite && (
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
          <label className="col-span-2 block">
            <span className="text-[10px] font-semibold uppercase text-slate-400">Package / Trek</span>
            <select
              value={editTripId}
              onChange={(e) => setEditTripId(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="">Auto-match from “{lead.destination || "destination"}”</option>
              {trips
                .filter((t) => t.active !== false)
                .map((t) => (
                  <option key={t.id} value={t.id as string}>
                    {t.name} ({t.bookingType === "FIXED_BATCH" ? "Group Batch" : "Custom"})
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold uppercase text-slate-400">Ready Travel Date</span>
            <input
              type="date"
              value={editTravelDate}
              onChange={(e) => setEditTravelDate(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="text-[10px] font-semibold uppercase text-slate-400">Pax</span>
              <input
                type="number"
                min={1}
                max={50}
                value={editPax}
                onChange={(e) => setEditPax(e.target.value)}
                className="mt-0.5 w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold uppercase text-slate-400">Flex (±d)</span>
              <select
                value={flexDays}
                onChange={(e) => setFlexDays(e.target.value)}
                className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-1.5 py-1.5 text-xs"
              >
                {[0, 3, 7, 14, 30].map((d) => (
                  <option key={d} value={d}>
                    {d === 0 ? "Exact" : `±${d}d`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="col-span-2 flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void saveReadinessFields()}
              className="rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busyKey === "save-readiness" ? "Updating…" : "Update & Rematch"}
            </button>
            {lead.preferredBatchId && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void assignToBatch(null)}
                className="text-[11px] font-medium text-slate-500 hover:text-rose-700"
              >
                Clear target batch
              </button>
            )}
          </div>
        </div>
      )}

      {isCustomTrip && !isClosedLead && canWrite && selectedTripObj?.id && (
        <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50/70 p-2.5 text-xs">
          <div className="font-semibold text-violet-900">
            Custom-Fit Package: {selectedTripObj.name}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customTravelDate}
              onChange={(e) => setCustomTravelDate(e.target.value)}
              className="rounded-md border border-violet-200 bg-white px-2 py-1 text-xs"
            />
            <button
              type="button"
              disabled={!customTravelDate || busyKey !== null}
              onClick={() => void convertCustomFit(selectedTripObj.id as string)}
              className="rounded-md bg-violet-700 px-3 py-1.5 font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
            >
              {busyKey === `custom-${selectedTripObj.id}` ? "Creating…" : "Create Custom Booking"}
            </button>
          </div>
        </div>
      )}

      {data?.suggestNewBatchCreation && !isClosedLead && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          <div className="font-semibold">
            No open departure exists on {data.requestedTravelDate}
          </div>
          <p className="mt-0.5 text-[11px] text-amber-800">
            Pick one of the nearest dates below, or open a new batch on their exact date.
          </p>
          {canCreateBatch && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[11px]">
                Seats:
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={newBatchCapacity}
                  onChange={(e) => setNewBatchCapacity(e.target.value)}
                  className="w-14 rounded border border-amber-300 bg-white px-1.5 py-0.5 text-xs"
                />
              </label>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void createAndAssignBatch()}
                className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
              >
                {busyKey === "create-batch"
                  ? "Scheduling…"
                  : `+ Schedule Batch (${data.requestedTravelDate}) & Assign`}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
          <span>Matched Departures ({data?.matches.length ?? 0})</span>
          {loading && <span className="text-slate-400">Matching…</span>}
        </div>

        {!loading && (data?.matches.length ?? 0) === 0 && (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-xs text-slate-400">
            No upcoming fixed-batch departures match right now. Pick a package above or widen flexibility.
          </div>
        )}

        {(data?.matches ?? []).slice(0, 5).map((opt) => {
          const isBookingOpen = !isClosedLead && canWrite && !lead.activeBookingId;
          const expanded = confirmModeBatchId === opt.batchId;
          return (
            <div
              key={opt.batchId}
              className={`rounded-lg border p-2.5 text-xs transition ${
                opt.alreadyPreferred
                  ? "border-emerald-300 bg-emerald-50/50"
                  : opt.exactDateMatch
                    ? "border-sky-300 bg-sky-50/40"
                    : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{opt.tripName}</span>
                    {opt.alreadyPreferred && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        Assigned
                      </span>
                    )}
                    {opt.exactDateMatch && (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                        Exact Date
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    {opt.departureDate} → {opt.returnDate} ·{" "}
                    <span className={opt.canFitParty ? "font-semibold text-emerald-700" : "font-semibold text-rose-600"}>
                      {opt.available}/{opt.maxCapacity} seats open
                    </span>
                    {opt.guideName ? ` · Guide: ${opt.guideName}` : ""}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {opt.recommendation} · Est. {inr(opt.estimatedTotal)} ({opt.durationDays}D)
                  </div>
                </div>
              </div>

              {isBookingOpen && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {!opt.alreadyPreferred && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void assignToBatch(opt.batchId)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {busyKey === `assign-${opt.batchId}` ? "Assigning…" : "Push to Date"}
                    </button>
                  )}

                  {opt.canFitParty ? (
                    <>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void convertMatch(opt, false, false)}
                        className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        {busyKey === `convert-${opt.batchId}` ? "Booking…" : "Hold Seats (2h)"}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfirmModeBatchId(expanded ? null : opt.batchId)}
                        className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                      >
                        {expanded ? "Close" : "Confirm / Options"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void convertMatch(opt, false, true)}
                      className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      {busyKey === `convert-${opt.batchId}` ? "Adding…" : "Add to Waitlist"}
                    </button>
                  )}
                </div>
              )}

              {expanded && isBookingOpen && (
                <div className="mt-2 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[10px] font-medium text-slate-600">
                      Discount (₹)
                      <input
                        type="number"
                        min={0}
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        placeholder="0"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="block text-[10px] font-medium text-slate-600">
                      Booking notes
                      <input
                        value={convertNotes}
                        onChange={(e) => setConvertNotes(e.target.value)}
                        placeholder="Advance / gear note"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={confirmNow}
                        onChange={(e) => setConfirmNow(e.target.checked)}
                      />
                      Confirm booking immediately (triggers Ops Handoff)
                    </label>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void convertMatch(opt, confirmNow, false)}
                      className="rounded-md bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {confirmNow ? "Book & Confirm" : "Create 2h Hold"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
