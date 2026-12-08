"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiClientError, type Lead, type LeadActivity, type Trip } from "@/lib/api";
import { LOST_REASON_LABEL } from "@/lib/lostReasons";
import { useAuth } from "@/lib/auth";
import { canManageCatalogue, canWriteLeads, SALES_DESK } from "@/lib/rbac";
import { STAGE_LABEL, STAGE_STYLE, SOURCE_LABEL } from "@/lib/leadUi";
import { decodeEntities } from "@/lib/leadWorkflow";
import { Protected } from "@/components/Protected";
import { AppShell } from "@/components/AppShell";
import { LeadForm } from "@/components/lead/LeadForm";
import { FollowUpPanel } from "@/components/lead/FollowUpPanel";
import { LeadActionCenter } from "@/components/lead/LeadActionCenter";
import { LeadBatchMatchWidget } from "@/components/lead/LeadBatchMatchWidget";
import { LeadTimeline } from "@/components/lead/LeadTimeline";

const HEAT_STYLE: Record<string, string> = {
  HOT: "bg-red-100 text-red-700",
  WARM: "bg-amber-100 text-amber-700",
  COLD: "bg-slate-100 text-slate-500",
};

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { user } = useAuth();
  const canWrite = canWriteLeads(user?.role);
  const canCreateBatch = canManageCatalogue(user?.role);

  const [lead, setLead] = useState<Lead | null>(null);
  const [activity, setActivity] = useState<LeadActivity[]>([]);
  const [tripsById, setTripsById] = useState<Map<string, Trip>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leadData, activityData, trips] = await Promise.all([
        api.getLead(id),
        api.getLeadActivity(id),
        api.getTrips(),
      ]);
      setLead(leadData);
      setActivity(activityData);
      setTripsById(new Map((trips as (Trip & { id?: string })[]).filter((t) => t.id).map((t) => [t.id as string, t])));
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setError("Lead not found.");
      } else {
        setError(err instanceof Error ? err.message : "Could not load lead");
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      setError("This lead link is invalid.");
      setLoading(false);
      return;
    }
    void load();
  }, [id, load]);

  const trip = useMemo(() => (lead?.tripId ? tripsById.get(lead.tripId) : undefined), [lead, tripsById]);

  const applyFresh = useCallback(
    (fresh: Lead) => {
      setLead(fresh);
      api.getLeadActivity(id).then(setActivity).catch(() => undefined);
    },
    [id],
  );

  const scrollToBooking = useCallback(() => {
    document.getElementById("lead-booking")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  if (loading && !lead) return <Shell>Loading lead…</Shell>;
  if (error && !lead) return <Shell>{error}</Shell>;
  if (!lead) return <Shell>Lead not found.</Shell>;

  const heat = lead.heat ?? "COLD";
  const status = lead.status ?? "NEW";

  return (
    <Protected allowedRoles={SALES_DESK}>
      <AppShell>
        <main className="flex-1 p-4 md:p-6">
          <Link href="/leads" className="text-sm text-slate-500 hover:text-slate-800">
            ← Back to leads
          </Link>

          <div className="mt-3 mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{decodeEntities(lead.customerName)}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STAGE_STYLE[status] || ""}`}>
                  {STAGE_LABEL[status] ?? status}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${HEAT_STYLE[heat] || ""}`}>
                  {heat}
                </span>
                {lead.customer360Id && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                    Returning customer
                  </span>
                )}
                {status === "LOST" && lead.lostReason && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {LOST_REASON_LABEL[lead.lostReason] ?? lead.lostReason}
                  </span>
                )}
              </div>
            </div>
            {canWrite && (
              <div className="flex items-center gap-2">
                <a
                  href={`tel:${lead.mobileNumber}`}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Call
                </a>
                <button
                  onClick={() => setEditing(true)}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Edit
                </button>
              </div>
            )}
          </div>

          {error && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-1 space-y-4">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <LeadActionCenter
                  lead={lead}
                  canWrite={canWrite}
                  onLeadChanged={applyFresh}
                  onOpenBooking={scrollToBooking}
                />
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">Enquiry details</h2>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <Field label="Mobile" value={lead.mobileNumber ?? "—"} />
                  <Field label="WhatsApp" value={lead.whatsappNumber ?? "—"} />
                  <Field label="Email" value={lead.email ?? "—"} />
                  <Field label="Source" value={SOURCE_LABEL[lead.source ?? ""] ?? lead.source ?? "—"} />
                  <Field label="Destination" value={lead.destination ?? "—"} />
                  <Field label="Trip" value={trip?.name ?? "—"} />
                  <Field label="Travel date" value={lead.travelDate ?? "—"} />
                  <Field label="Travelers" value={String(lead.numPersons ?? "—")} />
                  <Field label="Budget" value={lead.budget != null ? `₹${Number(lead.budget).toLocaleString("en-IN")}` : "—"} />
                  <Field
                    label="Follow-up"
                    value={
                      lead.followUpAt
                        ? new Date(lead.followUpAt).toLocaleString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : (lead.followUpDate ?? "—")
                    }
                  />
                  <Field label="Owner" value={lead.ownerName ?? "Unassigned"} />
                  <Field label="Consent" value={lead.consentGiven ? "Given ✓" : "Not given"} />
                </dl>
                {lead.remarks && (
                  <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
                    <span className="text-xs font-medium text-slate-500">Remarks</span>
                    <p className="mt-1 whitespace-pre-wrap">{decodeEntities(lead.remarks)}</p>
                  </div>
                )}
                <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">
                  <div>Created {lead.createdAt ? new Date(lead.createdAt).toLocaleString() : "—"}</div>
                  <div>Updated {lead.updatedAt ? new Date(lead.updatedAt).toLocaleString() : "—"}</div>
                </div>
              </section>
            </div>

            <section className="lg:col-span-2 space-y-6">
              <div id="lead-booking" className="scroll-mt-4">
                <LeadBatchMatchWidget
                  lead={lead}
                  trips={[...tripsById.values()]}
                  canWrite={canWrite}
                  canCreateBatch={canCreateBatch}
                  onUpdated={load}
                />
              </div>

              <FollowUpPanel
                leadId={lead.id ?? id}
                callCount={lead.callCount}
                hideCallLogger
                refreshKey={lead.updatedAt}
              />

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="mb-4 text-sm font-semibold text-slate-900">Timeline</h2>
                <LeadTimeline activity={activity} emptyText="No activity recorded yet." />
              </section>
            </section>
          </div>
        </main>
      </AppShell>

      {editing && canWrite && lead && (
        <LeadForm
          lead={lead}
          trips={[...tripsById.values()]}
          onUpdated={load}
          onClose={() => setEditing(false)}
        />
      )}
    </Protected>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-slate-800">{value}</dd>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Protected allowedRoles={SALES_DESK}>
      <AppShell>
        <main className="flex-1 p-4 md:p-6">
          <Link href="/leads" className="text-sm text-slate-500 hover:text-slate-800">
            ← Back to leads
          </Link>
          <p className="mt-6 text-sm text-slate-500">{children}</p>
        </main>
      </AppShell>
    </Protected>
  );
}