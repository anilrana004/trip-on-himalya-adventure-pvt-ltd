"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, formatApiError, type Booking, type Payment, type PaymentSummary } from "@/lib/api";
import { ALL_STAFF, canWritePayments, isFinanceUser } from "@/lib/rbac";
import { useAuth } from "@/lib/auth";
import { Protected } from "@/components/Protected";
import { AppShell } from "@/components/AppShell";
import { PaymentForm } from "@/components/payment/PaymentForm";

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-700",
  PARTIAL: "bg-sky-50 text-sky-700",
  COMPLETED: "bg-emerald-50 text-emerald-700",
  OVERDUE: "bg-red-50 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-500",
  REFUNDED: "bg-purple-50 text-purple-700",
};

function inr(n?: number | null) {
  return "₹" + Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function StaffPaymentsDesk() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingIdParam = searchParams.get("bookingId") ?? "";
  const canWrite = canWritePayments(user?.role);

  const [rows, setRows] = useState<Payment[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState(bookingIdParam);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    setSelectedBookingId(bookingIdParam);
  }, [bookingIdParam]);

  useEffect(() => {
    if (isFinanceUser(user?.role)) {
      const target = bookingIdParam
        ? `/finance/payments?bookingId=${encodeURIComponent(bookingIdParam)}`
        : "/finance/payments";
      router.replace(target);
    }
  }, [user?.role, bookingIdParam, router]);

  const reload = useCallback(() => {
    if (isFinanceUser(user?.role)) return;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getPayments({
        bookingId: selectedBookingId || undefined,
        status: status || undefined,
      }),
      api.getBookings().catch(() => [] as Booking[]),
      selectedBookingId ? api.getPaymentSummary(selectedBookingId).catch(() => null) : Promise.resolve(null),
    ])
      .then(([payments, bookList, sum]) => {
        setRows(payments);
        setBookings(bookList);
        setSummary(sum);
      })
      .catch((err) => setError(formatApiError(err, "Could not load payments")))
      .finally(() => setLoading(false));
  }, [selectedBookingId, status, user?.role]);

  useEffect(() => {
    reload();
  }, [reload]);

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === selectedBookingId) ?? null,
    [bookings, selectedBookingId],
  );

  const totals = useMemo(() => {
    let collected = 0;
    let open = 0;
    let overdue = 0;
    for (const p of rows) {
      const amt = Number(p.amount ?? 0);
      if (p.status === "COMPLETED" || p.status === "PARTIAL") collected += amt;
      if (p.status === "PENDING" || p.status === "OVERDUE") open += amt;
      if (p.status === "OVERDUE") overdue += amt;
    }
    return { collected, open, overdue };
  }, [rows]);

  async function transition(id: string, next: "COMPLETED" | "REFUNDED") {
    setError(null);
    try {
      await api.updatePaymentStatus(id, {
        status: next,
        paidAt: next === "COMPLETED" ? new Date().toISOString() : undefined,
      });
      reload();
    } catch (err) {
      setError(formatApiError(err, "Could not update payment status"));
    }
  }

  if (isFinanceUser(user?.role)) {
    return <p className="p-6 text-sm text-slate-500">Opening Finance collections…</p>;
  }

  return (
    <AppShell>
      <main className="flex-1 p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {selectedBooking ? `Payments · ${selectedBooking.bookingRef}` : "Booking Receivables"}
            </h1>
            <p className="text-sm text-slate-500">
              {selectedBooking
                ? `${selectedBooking.customerName || "Traveller"} · ${selectedBooking.tripName || "Trek"}`
                : "Collect advances & balances directly on CRM bookings."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedBookingId}
              onChange={(e) => setSelectedBookingId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All bookings</option>
              {bookings.map((b) => (
                <option key={b.id} value={b.id as string}>
                  {b.bookingRef} · {b.customerName || "Traveller"}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All statuses</option>
              {Object.keys(STATUS_STYLE).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                + Record payment
              </button>
            )}
            <Link
              href="/bookings"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Bookings
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {summary && (
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Net booking value</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{inr(summary.netAmount)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Applied / collected</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{inr(summary.appliedAmount)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Balance remaining</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-amber-700">{inr(summary.balanceAmount)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Collection status</div>
              <div className="mt-1 text-sm font-semibold text-slate-800">
                {summary.hasOverdueLine ? "Overdue line present" : Number(summary.balanceAmount ?? 0) <= 0 ? "Paid in full" : "Open"}
              </div>
            </div>
          </div>
        )}

        {!summary && (
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Collected in view</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{inr(totals.collected)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Open in view</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-amber-700">{inr(totals.open)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Overdue in view</div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-rose-700">{inr(totals.overdue)}</div>
            </div>
          </div>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading payments…</p>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-400">
            No payments recorded for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Due date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Gateway / ref</th>
                  {canWrite && <th className="px-4 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.customerName || "Traveller"}</div>
                      <div className="text-xs text-slate-500">{p.bookingRef || "Booking"}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.amountType}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{inr(Number(p.amount))}</td>
                    <td className="px-4 py-3 text-slate-600">{p.dueDate ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[p.status as string] ?? "bg-slate-100"}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{p.gatewayRef ?? "—"}</td>
                    {canWrite && (
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          {(p.status === "PENDING" || p.status === "OVERDUE" || p.status === "PARTIAL") && (
                            <button
                              type="button"
                              onClick={() => transition(p.id as string, "COMPLETED")}
                              className="text-xs font-semibold text-emerald-700 hover:underline"
                            >
                              Mark paid
                            </button>
                          )}
                          {p.status === "COMPLETED" && (
                            <button
                              type="button"
                              onClick={() => transition(p.id as string, "REFUNDED")}
                              className="text-xs font-semibold text-purple-700 hover:underline"
                            >
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {showForm && canWrite && (
          <PaymentForm
            bookingId={selectedBookingId || undefined}
            onSaved={() => {
              setShowForm(false);
              reload();
            }}
            onClose={() => setShowForm(false)}
          />
        )}
      </main>
    </AppShell>
  );
}

export default function PaymentsPage() {
  return (
    <Protected allowedRoles={ALL_STAFF}>
      <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading receivables…</p>}>
        <StaffPaymentsDesk />
      </Suspense>
    </Protected>
  );
}
