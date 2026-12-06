"use client";

import { FormEvent, useState } from "react";
import { api, formatApiError, type SalesUser } from "@/lib/api";
import { DeskModal, defaultInput } from "./shared";

const PRESETS = [
  { label: "In 2 hours", hours: 2 },
  { label: "End of day", hours: -1 },
  { label: "Tomorrow", hours: 24 },
];

function endOfDay() {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  if (d.getTime() < Date.now() + 30 * 60_000) d.setDate(d.getDate() + 1);
  return d;
}

function toInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AssignTaskModal({
  salesUsers,
  presetUserId,
  onClose,
  onCreated,
}: {
  salesUsers: SalesUser[];
  presetUserId?: string;
  onClose: () => void;
  onCreated: (count: number) => void;
}) {
  const [target, setTarget] = useState<string>(presetUserId || "TEAM");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "HIGH" | "LOW">("NORMAL");
  const [due, setDue] = useState(() => toInput(endOfDay()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const dueAt = new Date(due);
    if (!title.trim()) return setError("Give the task a short title");
    if (Number.isNaN(dueAt.getTime())) return setError("Pick a valid due time");
    setBusy(true);
    setError(null);
    try {
      const created = await api.createTasks({
        title: title.trim(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        dueAt: dueAt.toISOString(),
        priority,
        ...(target === "TEAM" ? { assignToTeam: true } : { assigneeId: target }),
      });
      onCreated(created.length);
    } catch (err) {
      setError(formatApiError(err));
      setBusy(false);
    }
  }

  const memberName = salesUsers.find((u) => u.id === target)?.fullName;

  return (
    <DeskModal
      title="Assign a task"
      subtitle="Goes to the member's task desk and notification bell. They add an outcome when it's done."
      onClose={onClose}
      wide
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">
          Assign to
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="TEAM">Whole sales team ({salesUsers.length} members — one task each)</option>
            {salesUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Task
          <input
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Call every quoted lead before 6 pm"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            autoFocus
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Details <span className="font-normal text-slate-400">(optional)</span>
          <textarea
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-slate-700">
            Due
            <input
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Priority
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setDue(p.hours < 0 ? toInput(endOfDay()) : defaultInput(p.hours))}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? "Assigning…" : target === "TEAM" ? "Assign to team" : `Assign to ${memberName?.split(" ")[0] ?? "member"}`}
          </button>
        </div>
      </form>
    </DeskModal>
  );
}
