"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api, type SalesUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { canManageTeam } from "@/lib/rbac";
import { ActivityLedger } from "./ActivityLedger";
import { AssignTaskModal } from "./AssignTaskModal";
import { FollowUpQueue } from "./FollowUpQueue";
import { TeamBoard } from "./TeamBoard";
import { TeamTasks } from "./TeamTasks";
import { istToday } from "./shared";

type Tab = "board" | "queue" | "tasks" | "activity";
type Bucket = "OVERDUE" | "TODAY" | "UPCOMING" | "COMPLETED";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One home for the sales desk. Managers land on the team board (who has what,
 * who did what) and drill into a member's queue, tasks or activity; sales get
 * the same three working views limited to their own book.
 */
export function FollowUpsHub() {
  const { user } = useAuth();
  const isManager = canManageTeam(user?.role);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const tabs = useMemo(
    () =>
      isManager
        ? ([
            ["board", "Team board"],
            ["queue", "Call queue"],
            ["tasks", "Tasks"],
            ["activity", "Activity"],
          ] as [Tab, string][])
        : ([
            ["queue", "My call queue"],
            ["tasks", "My tasks"],
            ["activity", "My activity"],
          ] as [Tab, string][]),
    [isManager],
  );

  const rawTab = params.get("tab") as Tab | null;
  const ownerId = isManager ? params.get("ownerId") || "" : "";
  // A deep link with a member (e.g. from the Team page) lands on that member's queue.
  const fallbackTab: Tab = isManager && ownerId ? "queue" : tabs[0][0];
  const tab: Tab = tabs.some(([k]) => k === rawTab) ? (rawTab as Tab) : fallbackTab;
  const rawDay = params.get("day") || "";
  const day = DAY_RE.test(rawDay) ? rawDay : istToday();
  const rawBucket = params.get("bucket") as Bucket | null;
  const bucket: Bucket =
    rawBucket === "TODAY" || rawBucket === "UPCOMING" || rawBucket === "COMPLETED" ? rawBucket : "OVERDUE";

  const [salesUsers, setSalesUsers] = useState<SalesUser[]>([]);
  const [assign, setAssign] = useState<{ userId?: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    if (!isManager) return;
    api.getSalesUsers().then(setSalesUsers).catch(() => setSalesUsers([]));
  }, [isManager]);

  const go = useCallback(
    (next: Partial<Record<"tab" | "ownerId" | "day" | "bucket", string | null>>) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v) sp.set(k, v);
        else sp.delete(k);
      }
      const q = sp.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => go({ tab: k })}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              tab === k
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
        {isManager && ownerId && (
          <span className="ml-auto flex items-center gap-2 pb-1 text-xs text-slate-500">
            Focused on{" "}
            <span className="font-semibold text-slate-800">
              {salesUsers.find((u) => u.id === ownerId)?.fullName ?? "one member"}
            </span>
            <button
              type="button"
              onClick={() => go({ ownerId: null })}
              className="rounded-md border border-slate-200 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </span>
        )}
      </div>

      {flash && (
        <p className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {flash}
          <button type="button" onClick={() => setFlash(null)} className="text-xs font-semibold hover:underline">
            Dismiss
          </button>
        </p>
      )}

      {tab === "board" && isManager && (
        <TeamBoard
          day={day}
          refreshKey={refreshKey}
          onDayChange={(d) => go({ day: d === istToday() ? null : d })}
          onOpenQueue={(id, b) => go({ tab: "queue", ownerId: id, bucket: b ?? "OVERDUE" })}
          onOpenActivity={(id) => go({ tab: "activity", ownerId: id })}
          onOpenTasks={(id) => go({ tab: "tasks", ownerId: id })}
          onAssign={(id) => setAssign({ userId: id })}
        />
      )}

      {tab === "queue" && (
        <FollowUpQueue
          key={`${ownerId}-${bucket}`}
          isManager={isManager}
          ownerId={ownerId}
          onOwnerChange={(id) => go({ ownerId: id || null })}
          salesUsers={salesUsers}
          initialBucket={bucket}
          onMutated={bump}
        />
      )}

      {tab === "tasks" && (
        <TeamTasks
          isManager={isManager}
          userId={ownerId}
          onUserChange={(id) => go({ ownerId: id || null })}
          salesUsers={salesUsers}
          onAssign={(id) => setAssign({ userId: id })}
          refreshKey={refreshKey}
          onMutated={bump}
        />
      )}

      {tab === "activity" && (
        <ActivityLedger
          isManager={isManager}
          userId={ownerId}
          onUserChange={(id) => go({ ownerId: id || null })}
          salesUsers={salesUsers}
          refreshKey={refreshKey}
        />
      )}

      {assign && (
        <AssignTaskModal
          salesUsers={salesUsers}
          presetUserId={assign.userId}
          onClose={() => setAssign(null)}
          onCreated={(n) => {
            setAssign(null);
            setFlash(n > 1 ? `Task assigned to ${n} members.` : "Task assigned.");
            bump();
            if (tab === "board") go({ tab: "tasks", ownerId: assign.userId ?? null });
          }}
        />
      )}
    </div>
  );
}
