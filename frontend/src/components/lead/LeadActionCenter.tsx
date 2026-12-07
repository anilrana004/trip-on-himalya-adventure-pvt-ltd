"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type Lead } from "@/lib/api";
import { LOST_REASONS } from "@/lib/lostReasons";
import { STAGE_LABEL } from "@/lib/leadUi";
import {
  CHANNELS,
  FOLLOW_UP_PRESETS,
  OUTCOMES,
  OUTCOME_BY_KEY,
  OUTCOME_TONE,
  PATH_STAGES,
  STAGE_GUIDANCE,
  canTransition,
  followUpState,
  formatWhen,
  nextBestAction,
  outcomeAvailability,
  planOutcome,
  presetAvailable,
  presetToDate,
  stageIndex,
  toLocalInput,
  type Channel,
  type FollowUpPreset,
  type LeadStatus,
  type LostReasonValue,
  type NextAction,
  type OutcomeKey,
} from "@/lib/leadWorkflow";

type Props = {
  lead: Lead;
  canWrite: boolean;
  onLeadChanged: (fresh: Lead) => void | Promise<void>;
  /** Switch the user to trip / departure / booking actions. */
  onOpenBooking: () => void;
};

type Toast = { text: string; href?: string; linkLabel?: string };

const ACTION_TONE: Record<NextAction["tone"], string> = {
  urgent: "border-rose-200 bg-rose-50 text-rose-900",
  warn: "border-amber-200 bg-amber-50 text-amber-900",
  info: "border-sky-200 bg-sky-50 text-sky-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  muted: "border-slate-200 bg-slate-50 text-slate-700",
};

const ACTION_BUTTON: Record<NextAction["tone"], string> = {
  urgent: "bg-rose-600 hover:bg-rose-700",
  warn: "bg-amber-600 hover:bg-amber-700",
  info: "bg-sky-600 hover:bg-sky-700",
  success: "bg-emerald-600 hover:bg-emerald-700",
  muted: "bg-slate-700 hover:bg-slate-800",
};

const GROUP_LABEL = { progress: "Moving forward", keepWarm: "Keep warm", close: "Close out" } as const;

export function LeadActionCenter({ lead, canWrite, onLeadChanged, onOpenBooking }: Props) {
  const leadId = lead.id as string;
  const status = (lead.status ?? "NEW") as LeadStatus;
  const composerRef = useRef<HTMLDivElement>(null);

  const [now, setNow] = useState(() => new Date());
  const [outcomeKey, setOutcomeKey] = useState<OutcomeKey | null>(null);
  const [channel, setChannel] = useState<Channel>("CALL");
  const [notes, setNotes] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [preset, setPreset] = useState<FollowUpPreset>("auto");
  const [customAt, setCustomAt] = useState("");
  const [lostReason, setLostReason] = useState<LostReasonValue | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [snoozeAt, setSnoozeAt] = useState("");

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    setOutcomeKey(null);
    setToast(null);
    setError(null);
  }, [leadId]);

  const action = useMemo(() => nextBestAction(lead, now), [lead, now]);
  const fu = useMemo(() => followUpState(lead, now), [lead, now]);
  const outcome = outcomeKey ? OUTCOME_BY_KEY[outcomeKey] : null;
  const plan = useMemo(
    () => (outcome ? planOutcome({ lead, outcome, channel, preset, customAt, lostReason }) : null),
    [lead, outcome, channel, preset, customAt, lostReason],
  );
  const isOpen = status !== "LOST" && status !== "BOOKING_CONFIRMED";

  function pickOutcome(key: OutcomeKey, scroll = false) {
    const def = OUTCOME_BY_KEY[key];
    setOutcomeKey(key);
    setError(null);
    setToast(null);
    setLostReason(null);
    if (def.callOnly && channel !== "CALL") setChannel("CALL");
    const nextPreset = def.defaultFollowUp === "auto" && !def.autoFollowUp ? "tomorrow" : def.defaultFollowUp;
    setPreset(nextPreset);
    setCustomAt(toLocalInput(presetToDate(nextPreset)) || toLocalInput(presetToDate("tomorrow")));
    if (scroll) {
      window.setTimeout(() => composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    }
  }

  function resetComposer() {
    setOutcomeKey(null);
    setNotes("");
    setNextStep("");
    setLostReason(null);
  }

  async function refresh() {
    const fresh = await api.getLead(leadId);
    await onLeadChanged(fresh);
    return fresh;
  }

  async function submitOutcome() {
    if (!outcome || !plan || plan.blocked || !canWrite) return;
    setBusy("outcome");
    setError(null);
    setToast(null);
    const channelLabel = CHANNELS.find((c) => c.value === channel)?.label ?? "Call";
    const text = notes.trim();
    const summary = outcome.callOutcome === "CONNECTED" ? `${outcome.label}${text ? ` — ${text}` : ""}` : text;
    const touchNotes = channel === "CALL" ? summary : `[${channelLabel}] ${summary || outcome.label}`;
    try {
      if (plan.completesDueFollowUp) {
        await api.completeLeadFollowUp(leadId).catch(() => undefined);
      }
      await api.logLeadCall(leadId, { outcome: outcome.callOutcome, notes: touchNotes || undefined });
      if (plan.targetStatus) {
        await api.updateLeadStatus(leadId, {
          status: plan.targetStatus,
          ...(plan.targetStatus === "LOST" && lostReason ? { lostReason } : {}),
        });
      }
      const stepNote = nextStep.trim() || undefined;
      if (plan.followUpAt) {
        await api.rescheduleLeadFollowUp(leadId, { followUpAt: plan.followUpAt.toISOString(), notes: stepNote });
      } else if (stepNote && preset === "auto") {
        const mid = await api.getLead(leadId);
        if (mid.followUpAt) {
          await api.rescheduleLeadFollowUp(leadId, { followUpAt: mid.followUpAt, notes: stepNote });
        }
      }
      const fresh = await refresh();
      const nextFu = followUpState(fresh);
      const tail =
        plan.targetStatus === "LOST"
          ? "Follow-ups stopped."
          : nextFu.kind === "none"
            ? "No follow-up scheduled."
            : `Next follow-up ${formatWhen(nextFu.at)}.`;
      const stageLabel = plan.targetStatus ? STAGE_LABEL[plan.targetStatus] : null;
      const stageText = stageLabel && stageLabel !== outcome.label ? ` · ${stageLabel}` : "";
      const dealLink =
        plan.targetStatus === "INTERESTED" || plan.targetStatus === "QUOTATION_SENT"
          ? { href: `/deals?leadId=${leadId}`, linkLabel: "Open deal" }
          : {};
      setToast({ text: `Saved: ${outcome.label}${stageText}. ${tail}`, ...dealLink });
      const wasReadyToBook = outcome.key === "READY_TO_BOOK";
      resetComposer();
      if (wasReadyToBook) onOpenBooking();
    } catch (err) {
      setError(formatApiError(err, "Could not save the outcome"));
      await refresh().catch(() => undefined);
    } finally {
      setBusy(null);
    }
  }

  async function snooze(at: Date | null) {
    if (!at || !canWrite) return;
    setBusy("snooze");
    setError(null);
    try {
      await api.rescheduleLeadFollowUp(leadId, { followUpAt: at.toISOString() });
      await refresh();
      setSnoozeAt("");
      setToast({ text: `Follow-up moved to ${formatWhen(at)}.` });
    } catch (err) {
      setError(formatApiError(err, "Could not reschedule"));
    } finally {
      setBusy(null);
    }
  }

  async function markDone() {
    if (!canWrite) return;
    setBusy("done");
    setError(null);
    try {
      await api.completeLeadFollowUp(leadId);
      await refresh();
      setToast({ text: "Follow-up marked done. Schedule the next step so the lead does not go cold." });
    } catch (err) {
      setError(formatApiError(err, "Could not complete follow-up"));
    } finally {
      setBusy(null);
    }
  }

  function runAction(a: NextAction) {
    if (!a.cta) return;
    if (a.cta.kind === "booking") onOpenBooking();
    else pickOutcome(a.cta.outcome, true);
  }

  function onStageClick(target: LeadStatus) {
    if (!canWrite || target === status) return;
    if (target === "INTERESTED") pickOutcome("INTERESTED", true);
    else if (target === "QUOTATION_SENT") pickOutcome("QUOTED", true);
    else if (target === "BOOKING_CONFIRMED") onOpenBooking();
    else if (target === "LOST") pickOutcome("NOT_INTERESTED", true);
  }

  const currentIdx = stageIndex(status);
  const guidance = STAGE_GUIDANCE[status];

  return (
    <div className="space-y-3">
      {/* Next best action */}
      <section className={`rounded-xl border p-3 ${ACTION_TONE[action.tone]}`}>
        <div className="text-[10px] font-bold uppercase tracking-wider opacity-70">Next best action</div>
        <div className="mt-0.5 text-sm font-semibold">{action.title}</div>
        <p className="mt-0.5 text-xs opacity-80">{action.detail}</p>
        {action.cta && canWrite && (
          <button
            type="button"
            onClick={() => runAction(action)}
            className={`mt-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${ACTION_BUTTON[action.tone]}`}
          >
            {action.cta.label}
          </button>
        )}
      </section>

      {/* Stage path */}
      <section>
        <div className="flex items-stretch gap-1">
          {PATH_STAGES.map((s, i) => {
            const done = status !== "LOST" && i < currentIdx;
            const current = s === status;
            const clickable =
              canWrite &&
              !current &&
              status !== "LOST" &&
              i > currentIdx &&
              (s === "BOOKING_CONFIRMED" || canTransition(status, s));
            return (
              <button
                key={s}
                type="button"
                disabled={!clickable}
                onClick={() => onStageClick(s)}
                title={clickable ? `Move to ${STAGE_LABEL[s]}` : STAGE_LABEL[s]}
                className={`flex-1 rounded-md px-1.5 py-1.5 text-center text-[10px] font-semibold leading-tight transition ${
                  current
                    ? "bg-sky-600 text-white shadow-sm"
                    : done
                      ? "bg-emerald-100 text-emerald-800"
                      : clickable
                        ? "bg-slate-100 text-slate-600 hover:bg-sky-100 hover:text-sky-800"
                        : "bg-slate-50 text-slate-400"
                }`}
              >
                {done ? "✓ " : ""}
                {STAGE_LABEL[s]}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!canWrite || !canTransition(status, "LOST")}
            onClick={() => onStageClick("LOST")}
            className={`rounded-md px-2 py-1.5 text-[10px] font-semibold ${
              status === "LOST"
                ? "bg-rose-600 text-white"
                : canWrite && canTransition(status, "LOST")
                  ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
                  : "bg-slate-50 text-slate-300"
            }`}
          >
            Lost
          </button>
        </div>
        <div className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
          <span className="font-semibold text-slate-800">Goal: </span>
          {guidance.goal}
          <span className="block text-slate-500">{guidance.exit}</span>
        </div>
      </section>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      {toast && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <span>{toast.text}</span>
          {toast.href && (
            <Link href={toast.href} className="font-semibold underline">
              {toast.linkLabel} →
            </Link>
          )}
        </p>
      )}

      {/* Outcome composer */}
      {canWrite && status !== "LOST" && (
        <section ref={composerRef} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Log what happened</h3>
            <div className="flex rounded-lg bg-slate-100 p-0.5">
              {CHANNELS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => {
                    setChannel(c.value);
                    if (outcome?.callOnly && c.value !== "CALL") setOutcomeKey(null);
                  }}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                    channel === c.value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 space-y-2">
            {(["progress", "keepWarm", "close"] as const).map((group) => {
              const items = OUTCOMES.filter((o) => o.group === group);
              return (
                <div key={group}>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {GROUP_LABEL[group]}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {items.map((o) => {
                      const avail = outcomeAvailability(lead, o, channel);
                      const active = outcomeKey === o.key;
                      return (
                        <button
                          key={o.key}
                          type="button"
                          disabled={!avail.ok}
                          title={avail.ok ? o.hint : avail.reason}
                          onClick={() => (active ? resetComposer() : pickOutcome(o.key))}
                          className={`rounded-lg border px-2 py-1.5 text-left transition disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300 ${
                            active ? OUTCOME_TONE[group].active : OUTCOME_TONE[group].idle
                          }`}
                        >
                          <div className="text-[11px] font-semibold leading-tight">{o.label}</div>
                          <div className={`text-[10px] leading-tight ${active ? "opacity-90" : "opacity-60"}`}>
                            {avail.ok ? o.hint : avail.reason}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {outcome && plan && (
            <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
              {outcome.requiresLostReason && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Why not interested? <span className="text-rose-600">*</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {LOST_REASONS.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => setLostReason(r.value)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          lostReason === r.value
                            ? "border-rose-600 bg-rose-600 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-rose-300"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  {(lostReason === "POSTPONED" || lostReason === "DATES_UNAVAILABLE") && (
                    <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
                      Planning for later? Keep them warm instead of losing the lead.{" "}
                      <button
                        type="button"
                        onClick={() => pickOutcome("NURTURE")}
                        className="font-semibold underline"
                      >
                        Use “Not now · later trip”
                      </button>
                    </p>
                  )}
                </div>
              )}

              <label className="block">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  What did they say?
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  maxLength={1500}
                  placeholder={outcome.notesPlaceholder}
                  className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-sky-400 focus:outline-none"
                />
              </label>

              {plan.targetStatus !== "LOST" && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Next follow-up
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {outcome.autoFollowUp && (
                      <PresetChip active={preset === "auto"} onClick={() => setPreset("auto")}>
                        {outcome.autoFollowUp}
                      </PresetChip>
                    )}
                    {FOLLOW_UP_PRESETS.filter((p) => presetAvailable(p.value, now)).map((p) => (
                      <PresetChip
                        key={p.value}
                        active={preset === p.value}
                        onClick={() => {
                          setPreset(p.value);
                          setCustomAt(toLocalInput(presetToDate(p.value)));
                        }}
                      >
                        {p.label}
                      </PresetChip>
                    ))}
                    <PresetChip active={preset === "custom"} onClick={() => setPreset("custom")}>
                      Pick date…
                    </PresetChip>
                    <PresetChip active={preset === "none"} onClick={() => setPreset("none")}>
                      None
                    </PresetChip>
                  </div>
                  {preset === "custom" && (
                    <input
                      type="datetime-local"
                      value={customAt}
                      min={toLocalInput(now)}
                      onChange={(e) => setCustomAt(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                  )}
                  {preset !== "none" && (
                    <input
                      value={nextStep}
                      onChange={(e) => setNextStep(e.target.value)}
                      maxLength={300}
                      placeholder="Next step (optional) — e.g. send Kedarkantha Jan batch quote"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>
              )}

              <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
                <div className="mb-0.5 font-semibold text-slate-700">This will</div>
                <ul className="list-inside list-disc space-y-0.5">
                  {plan.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
                {plan.warning && <p className="mt-1 font-medium text-amber-700">{plan.warning}</p>}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!!plan.blocked || busy !== null}
                  onClick={() => void submitOutcome()}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                    outcome.group === "close"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : outcome.group === "keepWarm"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {busy === "outcome" ? "Saving…" : plan.blocked ?? `Save · ${outcome.label}`}
                </button>
                <button
                  type="button"
                  onClick={resetComposer}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Next step / follow-up */}
      {isOpen && (
        <section
          className={`rounded-xl border p-3 ${
            fu.kind === "overdue"
              ? "border-rose-200 bg-rose-50/60"
              : fu.kind === "today"
                ? "border-amber-200 bg-amber-50/60"
                : fu.kind === "upcoming"
                  ? "border-slate-200 bg-white"
                  : "border-dashed border-slate-300 bg-slate-50"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Next follow-up</div>
              {fu.kind === "none" ? (
                <div className="text-sm font-semibold text-slate-700">Nothing scheduled</div>
              ) : (
                <>
                  <div
                    className={`text-sm font-semibold ${
                      fu.kind === "overdue" ? "text-rose-700" : fu.kind === "today" ? "text-amber-800" : "text-slate-800"
                    }`}
                  >
                    {formatWhen(fu.at)}
                  </div>
                  <div className="text-[11px] text-slate-500">{fu.label}</div>
                </>
              )}
              {lead.followUpNotes && fu.kind !== "none" && (
                <p className="mt-1 text-[11px] text-slate-600">Plan: {lead.followUpNotes}</p>
              )}
              {fu.kind === "none" && (
                <p className="mt-0.5 text-[11px] text-slate-500">Open leads without a next step go cold. Pick one:</p>
              )}
            </div>
            {canWrite && fu.kind !== "none" && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void markDone()}
                className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {busy === "done" ? "…" : "Mark done"}
              </button>
            )}
          </div>
          {canWrite && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase text-slate-400">
                {fu.kind === "none" ? "Schedule" : "Move to"}
              </span>
              {(["2h", "tomorrow", "3d", "1w"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void snooze(presetToDate(p))}
                  className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-800 disabled:opacity-50"
                >
                  {FOLLOW_UP_PRESETS.find((x) => x.value === p)?.label}
                </button>
              ))}
              <input
                type="datetime-local"
                value={snoozeAt}
                min={toLocalInput(now)}
                onChange={(e) => setSnoozeAt(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
              />
              {snoozeAt && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void snooze(new Date(snoozeAt))}
                  className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white disabled:opacity-50"
                >
                  Set
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function PresetChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
        active ? "border-sky-600 bg-sky-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
      }`}
    >
      {children}
    </button>
  );
}
