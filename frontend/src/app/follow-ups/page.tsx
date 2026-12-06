"use client";

import { Suspense } from "react";
import { SALES_DESK } from "@/lib/rbac";
import { AdminPage } from "@/components/AdminPage";
import { FollowUpsHub } from "@/components/followups/FollowUpsHub";

export default function FollowUpsPage() {
  return (
    <AdminPage
      title="Follow-Ups & Team Work"
      subtitle="Call queues, tasks and what each person has actually done — by day and by member"
      allowedRoles={SALES_DESK}
    >
      <Suspense fallback={<p className="text-sm text-slate-400">Loading follow-ups…</p>}>
        <FollowUpsHub />
      </Suspense>
    </AdminPage>
  );
}
