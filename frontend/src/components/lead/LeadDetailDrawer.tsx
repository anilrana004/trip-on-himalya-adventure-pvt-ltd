"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  api,
  formatApiError,
  type Lead,
  type LeadActivity,
  type SalesUser,
  type Trip,
  type WorkQueueItem,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { canManageCatalogue } from "@/lib/rbac";
import { LeadActionCenter } from "@/components/lead/LeadActionCenter";
import { LeadBatchMatchWidget } from "@/components/lead/LeadBatchMatchWidget";
import { LeadTimeline } from "@/components/lead/LeadTimeline";
import { LeadForm } from "@/components/lead/LeadForm";
import { BUCKET_META, dueLabel } from "@/components/lead/WorkQueuePanel";
import {
  STAGE_LABEL,
  STAGE_STYLE,
  SOURCE_LABEL,
  initials,
  relativeTime,
  leadScore,
  scoreStyle,
  buyingIntent,
  budgetRangeLabel,
  inr,
} from "@/lib/leadUi";
import { decodeEntities } from "@/lib/leadWorkflow";

const HEAT_STYLE: Record<string, string> = {
  HOT: "bg-rose-100 text-rose-700",
  WARM: "bg-amber-100 text-amber-800",
  COLD: "bg-slate-100 text-slate-600",
};

type Tab = "work" | "booking" | "timeline" | "notes";

export type DrawerQueueNav = {
  position: number;
  total: number;
  worked: number;
  item: WorkQueueItem;
  onPrev?: () => void;
  onNext: () => void;
  onExit: () => void;
};

type Props = {
  leadId: string;
  trips: Trip[];
  salesUsers: SalesUser[];
  canWrite: boolean;
  canReassign?: boolean;
  canDelete?: boolean;
  queue?: DrawerQueueNav;
  onClose: () => void;
  onChanged: () => void;
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function LeadDetailDrawer({
  leadId,
  trips,
  salesUsers,
  canWrite,
  canReassign = false,
  canDelete = false,
  queue,
  onClose,
  onChanged,
}: Props) {
  const { user } = useAuth();
  const canCreateBatch = canManageCatalogue(user?.role);
  const [tab, setTab] = useState<Tab>("work");
  const [lead, setLead] = useState<Lead | null>(null);
  const [activity, setActivity] = useState<LeadActivity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [remarks, setRemarks] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [workedHere, setWorkedHere] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const loadActivity = useCallback(() => {
    api.getLeadActivity(leadId).then(setActivity).catch(() => setActivity([]));
  }, [leadId]);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setTab("work");
    setWorkedHere(false);
    bodyRef.current?.scrollTo({ top: 0 });
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId)) {
      setError("This lead link is invalid.");
      setLead(null);
      return;
    }
    api
      .getLead(leadId)
      .then((l) => {
        setLead(l);
        setRemarks(decodeEntities(l.remarks));
        setOwnerId(l.ownerId ?? "");
      })
      .catch((e: Error) => setError(e.message));
    loadActivity();
  }, [leadId, loadActivity]);

  const applyFresh = useCallback(
    (fresh: Lead) => {
      setLead(fresh);
      setOwnerId(fresh.ownerId ?? "");
      setWorkedHere(true);
      loadActivity();
      onChanged();
    },
    [loadActivity, onChanged],
  );

  const queueNext = queue?.onNext;
  const queuePrev = queue?.onPrev;
  useEffect(() => {
    if (!queueNext) return;
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (e.key === "]") {
        e.preventDefault();
        queueNext?.();
      } else if (e.key === "[" && queuePrev) {
        e.preventDefault();
        queuePrev();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queueNext, queuePrev]);

  const reload = useCallback(async () => {
    const fresh = await api.getLead(leadId);
    applyFresh(fresh);
  }, [applyFresh, leadId]);

  const score = useMemo(() => (lead ? leadScore(lead) : 0), [lead]);
  const intent = buyingIntent(score);
  const trip = lead?.tripId ? trips.find((t) => t.id === lead.tripId) : undefined;
  const phone = lead?.whatsappNumber || lead?.mobileNumber;
  const wa = phone ? `https://wa.me/${String(phone).replace(/\D/g, "")}` : undefined;
  const status = lead?.status ?? "NEW";

  async function saveNotes() {
    if (!lead?.id || !canWrite) return;
    setBusy("notes");
    setError(null);
    try {
      await api.updateLead(lead.id, { remarks: remarks.trim() || undefined });
      await reload();
      setNotice("Notes saved.");
    } catch (err) {
      setError(formatApiError(err, "Could not save notes"));
    } finally {
      setBusy(null);
    }
  }

  async function reassign() {
    if (!lead?.id || !canReassign || !ownerId || ownerId === lead.ownerId) return;
    setBusy("owner");
    setError(null);
    try {
      await api.updateLead(lead.id, { ownerId });
      await reload();
      const name = salesUsers.find((u) => u.id === ownerId)?.fullName ?? "new owner";
      setNotice(`Reassigned to ${name}. Open follow-up tasks moved with the lead.`);
    } catch (err) {
      setError(formatApiError(err, "Could not reassign"));
    } finally {
      setBusy(null);
    }
  }

  async function removeLead() {
    if (!lead?.id || !canDelete) return;
    const ok = window.confirm(
      `Archive lead “${lead.customerName}”? It leaves active lists and counts. Bookings and payments stay linked. Admins can restore later.`,
    );
    if (!ok) return;
    const reason = window.prompt("Optional reason for archive:", "") ?? undefined;
    setBusy("archive");
    setError(null);
    try {
      await api.deleteLead(lead.id, reason?.trim() || undefined);
      onChanged();
      onClose();
    } catch (err) {
      setError(formatApiError(err, "Could not archive lead"));
    } finally {
      setBusy(null);
    }
  }

  async function copyPhone() {
    if (!lead?.mobileNumber) return;
    try {
      await navigator.clipboard.writeText(lead.mobileNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — the number is visible anyway */
    }
  }

  const tabs: [Tab, string][] = [
    ["work", "Work"],
    ["booking", "Trip & booking"],
    ["timeline", `Timeline${activity.length ? ` (${activity.length})` : ""}`],
    ["notes", "Notes"],
  ];

  return (
    <aside className="fixed inset-0 z-30 flex w-full flex-col border-slate-200 bg-white shadow-xl md:static md:inset-auto md:max-w-md md:shrink-0 md:border-l">
      {queue && (
        <div className="bg-slate-900 px-4 py-2.5 text-white">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold">
              Call queue · {queue.position} of {queue.total}
              <span className="ml-1.5 font-normal text-slate-300">· {queue.worked} worked</span>
            </span>
            <button
              type="button"
              onClick={queue.onExit}
              className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              Exit queue
            </button>
          </div>
          <div className="mt-1.5 h-1 rounded-full bg-white/15">
            <div
              className="h-1 rounded-full bg-emerald-400 transition-all"
              style={{ width: `${Math.round((queue.position / Math.max(1, queue.total)) * 100)}%` }}
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${BUCKET_META[queue.item.bucket].chip}`}>
              {BUCKET_META[queue.item.bucket].label}
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">{dueLabel(queue.item)}</span>
            <button
              type="button"
              disabled={!queue.onPrev}
              onClick={queue.onPrev}
              title="Previous lead ( [ )"
              className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold hover:bg-white/20 disabled:opacity-30"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={queue.onNext}
              title="Next lead ( ] )"
              className={`rounded-md px-3 py-1 text-[11px] font-bold ${
                workedHere ? "bg-emerald-500 text-white hover:bg-emerald-400" : "bg-white/10 hover:bg-white/20"
              }`}
            >
              {queue.position >= queue.total
                ? workedHere
                  ? "Finish ✓"
                  : "Finish"
                : workedHere
                  ? "Next lead →"
                  : "Skip →"}
            </button>
          </div>
          {workedHere && (
            <p className="mt-1.5 text-[11px] text-emerald-300">Saved on the lead. Press ] or Next for the next one.</p>
          )}
        </div>
      )}
      <div className="border-b border-slate-100 px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
              {initials(lead?.customerName)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900">
                {lead ? decodeEntities(lead.customerName) : "Loading…"}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STAGE_STYLE[status] ?? ""}`}>
                  {STAGE_LABEL[status] ?? status}
                </span>
                {lead?.heat && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${HEAT_STYLE[lead.heat] ?? ""}`}>
                    {lead.heat}
                  </span>
                )}
                {lead?.customer360Id && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Returning
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {SOURCE_LABEL[lead?.source ?? ""] ?? lead?.source} · {relativeTime(lead?.createdAt)} ·{" "}
                {lead?.ownerName || "Unassigned"}
              </div>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        {lead && (
          <div className="mt-3 flex items-center gap-1.5">
            <a
              href={`tel:${lead.mobileNumber}`}
              className="flex-1 rounded-lg bg-slate-900 px-2 py-1.5 text-center text-xs font-semibold text-white hover:bg-slate-800"
            >
              Call {lead.mobileNumber}
            </a>
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => void copyPhone()}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <Link
              href={`/leads/${lead.id}`}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              title="Open full lead page"
            >
              Full
            </Link>
          </div>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-100 px-2 pt-2">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-t-md px-2.5 py-2 text-[11px] font-semibold ${
              tab === k ? "border-b-2 border-sky-600 bg-sky-50 text-sky-700" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div ref={bodyRef} className="flex-1 overflow-y-auto px-4 py-4">
        {error && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {notice && (
          <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>
        )}

        {tab === "work" && lead && (
          <div className="space-y-4">
            <LeadActionCenter
              lead={lead}
              canWrite={canWrite}
              onLeadChanged={applyFresh}
              onOpenBooking={() => setTab("booking")}
            />

            <section className="rounded-xl border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Enquiry</h3>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="text-[11px] font-semibold text-sky-700 hover:underline"
                  >
                    Edit details
                  </button>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <Fact label="Trek" value={trip?.name ?? lead.destination ?? "Not set"} missing={!trip && !lead.destination} />
                <Fact
                  label="Ready date"
                  value={
                    lead.travelDate
                      ? `${lead.travelDate}${lead.dateFlexibilityDays ? ` (±${lead.dateFlexibilityDays}d)` : ""}`
                      : "Not set"
                  }
                  missing={!lead.travelDate}
                />
                <Fact label="Group" value={`${lead.numPersons ?? 1} traveller${(lead.numPersons ?? 1) === 1 ? "" : "s"}`} />
                <Fact
                  label="Budget"
                  value={lead.budget != null ? `${inr(Number(lead.budget))} · ${budgetRangeLabel(Number(lead.budget))}` : "Not set"}
                  missing={lead.budget == null}
                />
                <Fact label="Email" value={lead.email || "—"} />
                <Fact label="Departure" value={lead.preferredBatchDate ?? "Not matched"} missing={!lead.preferredBatchDate} />
                <Fact
                  label="Contacts"
                  value={`${lead.callCount ?? 0} logged${lead.lastContactedAt ? ` · last ${relativeTime(lead.lastContactedAt)}` : ""}`}
                />
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-slate-400">Intent</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5">
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${scoreStyle(score)}`}>{score}</span>
                    <span className="h-1.5 flex-1 rounded-full bg-slate-200">
                      <span className={`block h-1.5 rounded-full ${intent.bar}`} style={{ width: `${intent.pct}%` }} />
                    </span>
                    <span className="text-[10px] font-semibold text-slate-600">{intent.label}</span>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-slate-200 p-3">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Owner</h3>
              {canReassign ? (
                <div className="flex gap-2">
                  <select
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {!lead.ownerId && <option value="">Unassigned</option>}
                    {lead.ownerId && !salesUsers.some((u) => u.id === lead.ownerId) && (
                      <option value={lead.ownerId}>{lead.ownerName ?? "Current owner"}</option>
                    )}
                    {salesUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!ownerId || ownerId === lead.ownerId || busy !== null}
                    onClick={() => void reassign()}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    {busy === "owner" ? "…" : "Reassign"}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm text-slate-800">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold">
                    {initials(lead.ownerName)}
                  </span>
                  {lead.ownerName || "Unassigned"}
                </div>
              )}
            </section>

            {canDelete && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void removeLead()}
                className="w-full rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                {busy === "archive" ? "Archiving…" : "Archive lead (duplicate / spam)"}
              </button>
            )}
          </div>
        )}

        {tab === "booking" && lead && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Link
                href={`/deals?leadId=${lead.id}`}
                className={`rounded-xl px-3 py-2.5 text-center text-xs font-semibold ${
                  status === "INTERESTED" || status === "QUOTATION_SENT"
                    ? "bg-sky-600 text-white hover:bg-sky-700"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {status === "INTERESTED" || status === "QUOTATION_SENT" ? "Open deal" : "Work as deal"}
              </Link>
              <Link
                href={`/bookings?leadId=${lead.id}`}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {lead.activeBookingId ? "Open bookings" : "Full booking form"}
              </Link>
            </div>
            <LeadBatchMatchWidget
              lead={lead}
              trips={trips}
              canWrite={canWrite}
              canCreateBatch={canCreateBatch}
              onUpdated={reload}
            />
          </div>
        )}

        {tab === "timeline" && (
          <LeadTimeline activity={activity} emptyText="No activity yet. Log the first call from the Work tab." />
        )}

        {tab === "notes" && (
          <div>
            <p className="mb-2 text-xs text-slate-500">
              Standing notes about this traveller — medical, preferences, family. Per-call notes go in “Log what
              happened”.
            </p>
            <textarea
              disabled={!canWrite}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={8}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              placeholder="e.g. Vegetarian, first high-altitude trek, prefers weekend departures"
            />
            {canWrite && (
              <button
                type="button"
                disabled={busy !== null || remarks === decodeEntities(lead?.remarks)}
                onClick={() => void saveNotes()}
                className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy === "notes" ? "Saving…" : "Save notes"}
              </button>
            )}
          </div>
        )}
      </div>

      {editing && canWrite && lead && (
        <LeadForm
          lead={lead}
          trips={trips}
          onUpdated={() => void reload()}
          onClose={() => setEditing(false)}
        />
      )}
    </aside>
  );
}

function Fact({ label, value, missing = false }: { label: string; value: string; missing?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase text-slate-400">{label}</dt>
      <dd className={`mt-0.5 truncate font-medium ${missing ? "text-amber-700" : "text-slate-800"}`} title={value}>
        {value}
      </dd>
    </div>
  );
}
