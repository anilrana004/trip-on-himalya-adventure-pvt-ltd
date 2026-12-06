"use client";

import { FormEvent, useState, type ReactNode } from "react";
import type { Lead } from "@/lib/api";

export function titleCaseName(name?: string | null) {
  if (!name?.trim()) return "Unknown guest";
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export function heatLabel(heat?: string | null) {
  if (heat === "HOT") return { label: "Hot", className: "bg-rose-50 text-rose-700 ring-rose-100" };
  if (heat === "WARM") return { label: "Warm", className: "bg-amber-50 text-amber-800 ring-amber-100" };
  return { label: "Cold", className: "bg-slate-100 text-slate-600 ring-slate-200" };
}

export function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function defaultInput(hoursAhead = 2) {
  const d = new Date();
  d.setHours(d.getHours() + hoursAhead, 0, 0, 0);
  return toLocalInput(d.toISOString());
}

export function fmtDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

/** Whole days between a past instant and now (0 = within the last 24h). */
export function daysAgo(iso?: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

export function agoLabel(iso?: string | null): string {
  if (!iso) return "no activity yet";
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/** Today in India as YYYY-MM-DD (the backend counts days in IST). */
export function istToday(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

export function dayHeading(isoDay: string): string {
  if (isoDay === istToday()) return "Today";
  if (isoDay === istToday(-1)) return "Yesterday";
  return new Date(`${isoDay}T00:00:00+05:30`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function istDayOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export function DeskModal({
  title,
  subtitle,
  onClose,
  children,
  wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        className={`max-h-[92vh] w-full overflow-y-auto rounded-2xl bg-white shadow-2xl ${wide ? "max-w-xl" : "max-w-md"}`}
      >
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{title}</h3>
              {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function NotesForm({
  label,
  placeholder,
  submitLabel,
  initial = "",
  busy,
  tone = "emerald",
  onCancel,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  submitLabel: string;
  initial?: string;
  busy: boolean;
  tone?: "emerald" | "slate";
  onCancel: () => void;
  onSubmit: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(initial);
  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit(notes);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium text-slate-700">
        {label} <span className="font-normal text-slate-400">(optional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder={placeholder}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-emerald-500 focus:ring-2"
        />
      </label>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            tone === "emerald" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-900 hover:bg-slate-800"
          }`}
        >
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function RescheduleForm({
  lead,
  count,
  busy,
  onCancel,
  onSubmit,
}: {
  lead?: Lead;
  /** Bulk mode: number of leads being moved. */
  count?: number;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (atLocal: string, notes: string) => void;
}) {
  const [at, setAt] = useState(toLocalInput(lead?.followUpAt) || defaultInput(2));
  const [notes, setNotes] = useState(lead?.followUpNotes || "");

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit(at, notes);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {count && count > 1 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          This moves {count} follow-ups to the same time. Spread big batches across the day instead of piling
          calls on one slot.
        </p>
      )}
      <label className="block text-sm font-medium text-slate-700">
        Next follow-up
        <input
          type="datetime-local"
          required
          value={at}
          onChange={(e) => setAt(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Notes <span className="font-normal text-slate-400">(optional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="Why moving the call…"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
        />
      </label>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || !at}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save new time"}
        </button>
      </div>
    </form>
  );
}
