"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type Booking,
  type Trip,
  type UpcomingBatch,
} from "@/lib/api";
import { canManageCatalogue, MANAGERS } from "@/lib/rbac";
import { useAuth } from "@/lib/auth";
import { Protected } from "@/components/Protected";
import { TreksShell } from "@/components/treks/TreksShell";
import { inr } from "@/components/treks/trekUi";

type DraftEdit = {
  baseCost: string;
  bookingType: "FIXED_BATCH" | "CUSTOM_FIT";
  durationDays: string;
};

function PricingDesk() {
  const { user } = useAuth();
  const canEdit = canManageCatalogue(user?.role);

  const [trips, setTrips] = useState<Trip[]>([]);
  const [batches, setBatches] = useState<UpcomingBatch[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftEdit>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getTrips(false),
      api.getUpcomingBatches({ limit: 200 }).catch(() => [] as UpcomingBatch[]),
      api.getBookings().catch(() => [] as Booking[]),
    ])
      .then(([tList, bList, bookList]) => {
        setTrips(tList);
        setBatches(bList);
        setBookings(bookList);
        const init: Record<string, DraftEdit> = {};
        for (const t of tList) {
          if (!t.id) continue;
          init[t.id] = {
            baseCost: String(t.baseCost ?? 0),
            bookingType: (t.bookingType as "FIXED_BATCH" | "CUSTOM_FIT") ?? "FIXED_BATCH",
            durationDays: String(t.durationDays ?? 5),
          };
        }
        setDrafts(init);
      })
      .catch((e) => setError(formatApiError(e, "Could not load pricing desk")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const batchCountByTrip = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of batches) m.set(b.tripId, (m.get(b.tripId) ?? 0) + 1);
    return m;
  }, [batches]);

  const filteredTrips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trips.filter((t) => !q || `${t.name} ${t.slug}`.toLowerCase().includes(q));
  }, [trips, query]);

  const discountedBookings = useMemo(
    () => bookings.filter((b) => Number(b.discountAmount ?? 0) > 0),
    [bookings],
  );

  async function saveRow(t: Trip) {
    if (!canEdit || !t.id) return;
    const d = drafts[t.id];
    if (!d) return;
    setSavingId(t.id);
    setError(null);
    setNotice(null);
    try {
      await api.updateTrip(t.id, {
        baseCost: Number(d.baseCost),
        bookingType: d.bookingType,
        durationDays: Math.max(1, Number(d.durationDays) || 1),
      });
      setNotice(`Updated pricing for ${t.name}.`);
      reload();
    } catch (e) {
      setError(formatApiError(e, "Could not update trip pricing"));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <TreksShell
      title="Pricing & Discount Monitor"
      breadcrumb="Pricing & Discounts"
      subtitle="Manage base per-person trek tariffs, booking flow modes, and monitor manager-approved booking discounts."
      actions={
        <div className="flex flex-wrap gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter treks…"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <Link href="/batches" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Batches &amp; Departures →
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

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading pricing…</p>
      ) : (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Trek Base Tariffs ({filteredTrips.length})</h2>
              <p className="text-xs text-slate-500">
                Base tariff feeds storefront package pricing, deal expectations, and booking calculations.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Trek / Package</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Booking Type</th>
                    <th className="px-4 py-3">Duration (Days)</th>
                    <th className="px-4 py-3">Base Price (₹ / pax)</th>
                    <th className="px-4 py-3">Upcoming Batches</th>
                    {canEdit && <th className="px-4 py-3">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTrips.map((t) => {
                    const id = t.id as string;
                    const d = drafts[id];
                    const dirty =
                      d &&
                      (Number(d.baseCost) !== Number(t.baseCost) ||
                        d.bookingType !== t.bookingType ||
                        Number(d.durationDays) !== Number(t.durationDays));
                    return (
                      <tr key={id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{t.name}</div>
                          <div className="text-[11px] text-slate-400">{t.slug}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              t.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {t.active ? "Active" : "Draft"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={!canEdit}
                            value={d?.bookingType ?? t.bookingType}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [id]: { ...prev[id], bookingType: e.target.value as "FIXED_BATCH" | "CUSTOM_FIT" },
                              }))
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs disabled:bg-slate-50"
                          >
                            <option value="FIXED_BATCH">FIXED_BATCH</option>
                            <option value="CUSTOM_FIT">CUSTOM_FIT</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={1}
                            disabled={!canEdit}
                            value={d?.durationDays ?? String(t.durationDays)}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [id]: { ...prev[id], durationDays: e.target.value },
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs tabular-nums disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            disabled={!canEdit}
                            value={d?.baseCost ?? String(t.baseCost)}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [id]: { ...prev[id], baseCost: e.target.value },
                              }))
                            }
                            className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold tabular-nums disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-4 py-3 tabular-nums">{batchCountByTrip.get(id) ?? 0}</td>
                        {canEdit && (
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              disabled={!dirty || savingId === id}
                              onClick={() => saveRow(t)}
                              className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-30"
                            >
                              {savingId === id ? "Saving…" : "Save"}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Discounted Bookings &amp; Approvals ({discountedBookings.length})</h2>
              <p className="text-xs text-slate-500">
                Any booking with a discount requires manager confirmation before seats finalize.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Customer &amp; Trek</th>
                    <th className="px-4 py-3 text-right">Gross</th>
                    <th className="px-4 py-3 text-right">Discount</th>
                    <th className="px-4 py-3 text-right">Net</th>
                    <th className="px-4 py-3">Approval</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {discountedBookings.map((b) => {
                    const gross = Number(b.totalAmount ?? 0);
                    const disc = Number(b.discountAmount ?? 0);
                    const pct = gross > 0 ? ((disc / gross) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-800">{b.bookingRef}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{b.customerName || "Traveller"}</div>
                          <div className="text-slate-500">{b.tripName} · {b.numTravellers} pax</div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{inr(gross)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-amber-700">
                          {inr(disc)} ({pct}%)
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{inr(b.netAmount)}</td>
                        <td className="px-4 py-3">
                          {b.discountApprovedBy ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                              Approved
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                              Needs manager confirm
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">{b.status}</td>
                      </tr>
                    );
                  })}
                  {discountedBookings.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No discounted bookings recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </TreksShell>
  );
}

export default function PricingPage() {
  return (
    <Protected allowedRoles={MANAGERS}>
      <PricingDesk />
    </Protected>
  );
}
