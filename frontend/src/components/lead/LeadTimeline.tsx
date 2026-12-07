"use client";

import { useMemo, useState } from "react";
import type { LeadActivity } from "@/lib/api";
import { relativeTime } from "@/lib/leadUi";
import { TIMELINE_DOT, describeActivity, type TimelineKind } from "@/lib/leadWorkflow";

const FILTERS: { key: "all" | TimelineKind; label: string }[] = [
  { key: "all", label: "All" },
  { key: "call", label: "Contacts" },
  { key: "stage", label: "Stage" },
  { key: "followup", label: "Follow-ups" },
  { key: "note", label: "Notes" },
];

export function LeadTimeline({ activity, emptyText = "No activity yet." }: { activity: LeadActivity[]; emptyText?: string }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const rows = useMemo(
    () =>
      activity.map((a) => ({ entry: a, view: describeActivity(a) })).filter(({ view }) => {
        if (filter === "all") return true;
        if (filter === "stage") return view.kind === "stage" || view.kind === "lost";
        return view.kind === filter;
      }),
    [activity, filter],
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              filter === f.key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">{emptyText}</p>
      ) : (
        <ol className="relative space-y-3 border-l border-slate-200 pl-4">
          {rows.map(({ entry, view }) => (
            <li key={String(entry.id)} className="relative">
              <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${TIMELINE_DOT[view.kind]}`} />
              <div className="text-sm font-medium text-slate-800">{view.title}</div>
              {view.body && <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-600">{view.body}</p>}
              <div className="mt-0.5 text-[11px] text-slate-400">
                {entry.actorName ?? "System"} ·{" "}
                <span title={entry.createdAt ? new Date(entry.createdAt).toLocaleString() : undefined}>
                  {relativeTime(entry.createdAt)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
