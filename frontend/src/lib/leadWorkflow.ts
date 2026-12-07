import type { Lead, LeadActivity } from "@/lib/api";
import { LOST_REASON_LABEL } from "@/lib/lostReasons";
import { STAGE_LABEL } from "@/lib/leadUi";

export type LeadStatus = NonNullable<Lead["status"]>;
export type LostReasonValue = NonNullable<Lead["lostReason"]>;

/** Pipeline path shown left → right. LOST is an off-ramp, not a step. */
export const PATH_STAGES: LeadStatus[] = ["NEW", "INTERESTED", "QUOTATION_SENT", "BOOKING_CONFIRMED"];

/** Mirrors LeadService.TRANSITIONS — the server rejects anything else. */
export const LEAD_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ["INTERESTED", "QUOTATION_SENT", "LOST"],
  INTERESTED: ["QUOTATION_SENT", "LOST"],
  QUOTATION_SENT: ["INTERESTED", "BOOKING_CONFIRMED", "LOST"],
  BOOKING_CONFIRMED: ["QUOTATION_SENT"],
  LOST: [],
};

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  return LEAD_TRANSITIONS[from]?.includes(to) ?? false;
}

export function stageIndex(status: LeadStatus): number {
  const i = PATH_STAGES.indexOf(status);
  return i === -1 ? -1 : i;
}

export const STAGE_GUIDANCE: Record<LeadStatus, { goal: string; exit: string }> = {
  NEW: {
    goal: "Call within 5 minutes. Confirm trek, ready travel date, group size and budget.",
    exit: "Move on when they say they want the trip (Interested) or you send a quote.",
  },
  INTERESTED: {
    goal: "Pin their ready travel date and match a departure. Share the itinerary and price.",
    exit: "Move on once the quote is sent. Keep a dated follow-up on every touch until then.",
  },
  QUOTATION_SENT: {
    goal: "Chase the quote within 2 days. Hold seats on the departure and collect the advance.",
    exit: "Confirming the booking moves this lead to Booked automatically.",
  },
  BOOKING_CONFIRMED: {
    goal: "Booked. Payments, documents and departure prep continue on the booking.",
    exit: "Follow-ups are closed. Cancel from Bookings if plans change.",
  },
  LOST: {
    goal: "Closed as lost. Follow-ups and SLA alerts are stopped.",
    exit: "If they come back, a new enquiry on the same number re-opens the conversation.",
  },
};

// ---------------------------------------------------------------- outcomes

export type Channel = "CALL" | "WHATSAPP" | "EMAIL" | "MEETING";

export const CHANNELS: { value: Channel; label: string }[] = [
  { value: "CALL", label: "Call" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "MEETING", label: "Meeting" },
];

export type CallOutcome = "CONNECTED" | "NO_ANSWER" | "BUSY" | "CALLBACK" | "WRONG_NUMBER" | "OTHER";

export type OutcomeKey =
  | "INTERESTED"
  | "QUOTED"
  | "READY_TO_BOOK"
  | "CALLBACK"
  | "NURTURE"
  | "NO_ANSWER"
  | "BUSY"
  | "NOT_INTERESTED"
  | "WRONG_NUMBER";

export type FollowUpPreset = "auto" | "2h" | "evening" | "tomorrow" | "2d" | "3d" | "1w" | "1m" | "custom" | "none";

export type OutcomeDef = {
  key: OutcomeKey;
  label: string;
  hint: string;
  group: "progress" | "keepWarm" | "close";
  /** Whether the customer was actually reached on this touch. */
  reached: boolean;
  /** Call-only outcomes (the customer could not be reached by phone). */
  callOnly?: boolean;
  callOutcome: CallOutcome;
  targetStatus?: LeadStatus;
  requiresLostReason?: boolean;
  /** Text for the "auto" follow-up chip; omitted when the server schedules nothing. */
  autoFollowUp?: string;
  defaultFollowUp: FollowUpPreset;
  notesPlaceholder: string;
};

export const OUTCOMES: OutcomeDef[] = [
  {
    key: "INTERESTED",
    label: "Interested",
    hint: "Wants the trip",
    group: "progress",
    reached: true,
    callOutcome: "CONNECTED",
    targetStatus: "INTERESTED",
    defaultFollowUp: "tomorrow",
    notesPlaceholder: "Which trek, which dates, who is travelling, budget…",
  },
  {
    key: "QUOTED",
    label: "Quote sent",
    hint: "Price shared",
    group: "progress",
    reached: true,
    callOutcome: "CONNECTED",
    targetStatus: "QUOTATION_SENT",
    defaultFollowUp: "2d",
    notesPlaceholder: "Package, price quoted, discount offered, validity…",
  },
  {
    key: "READY_TO_BOOK",
    label: "Ready to book",
    hint: "Hold seats now",
    group: "progress",
    reached: true,
    callOutcome: "CONNECTED",
    defaultFollowUp: "2h",
    notesPlaceholder: "Departure they want, advance amount, payment mode…",
  },
  {
    key: "CALLBACK",
    label: "Call back later",
    hint: "Asked for a time",
    group: "keepWarm",
    reached: true,
    callOutcome: "CONNECTED",
    defaultFollowUp: "tomorrow",
    notesPlaceholder: "When and why they asked to talk later…",
  },
  {
    key: "NURTURE",
    label: "Not now · later trip",
    hint: "Keep warm",
    group: "keepWarm",
    reached: true,
    callOutcome: "CONNECTED",
    defaultFollowUp: "1m",
    notesPlaceholder: "Season / month they are planning for…",
  },
  {
    key: "NO_ANSWER",
    label: "No answer",
    hint: "Retry in 2 h",
    group: "keepWarm",
    reached: false,
    callOnly: true,
    callOutcome: "NO_ANSWER",
    autoFollowUp: "Auto: retry in 2 h",
    defaultFollowUp: "auto",
    notesPlaceholder: "Optional — rang out, switched off…",
  },
  {
    key: "BUSY",
    label: "Busy / cut call",
    hint: "Retry in 2 h",
    group: "keepWarm",
    reached: false,
    callOnly: true,
    callOutcome: "BUSY",
    autoFollowUp: "Auto: retry in 2 h",
    defaultFollowUp: "auto",
    notesPlaceholder: "Optional",
  },
  {
    key: "NOT_INTERESTED",
    label: "Not interested",
    hint: "Close as lost",
    group: "close",
    reached: true,
    callOutcome: "CONNECTED",
    targetStatus: "LOST",
    requiresLostReason: true,
    defaultFollowUp: "none",
    notesPlaceholder: "What they said — helps managers fix pricing and dates…",
  },
  {
    key: "WRONG_NUMBER",
    label: "Wrong number",
    hint: "Alert manager",
    group: "close",
    reached: false,
    callOnly: true,
    callOutcome: "WRONG_NUMBER",
    defaultFollowUp: "none",
    notesPlaceholder: "Who picked up / what number is correct…",
  },
];

export const OUTCOME_BY_KEY = Object.fromEntries(OUTCOMES.map((o) => [o.key, o])) as Record<OutcomeKey, OutcomeDef>;

export const OUTCOME_TONE: Record<OutcomeDef["group"], { idle: string; active: string }> = {
  progress: {
    idle: "border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100",
    active: "border-emerald-600 bg-emerald-600 text-white",
  },
  keepWarm: {
    idle: "border-amber-200 bg-amber-50/60 text-amber-900 hover:bg-amber-100",
    active: "border-amber-500 bg-amber-500 text-white",
  },
  close: {
    idle: "border-rose-200 bg-rose-50/60 text-rose-900 hover:bg-rose-100",
    active: "border-rose-600 bg-rose-600 text-white",
  },
};

export type OutcomeAvailability = { ok: true } | { ok: false; reason: string };

export function outcomeAvailability(lead: Lead, outcome: OutcomeDef, channel: Channel): OutcomeAvailability {
  const status = (lead.status ?? "NEW") as LeadStatus;
  if (status === "LOST") return { ok: false, reason: "Lead is closed as lost" };
  if (outcome.callOnly && channel !== "CALL") return { ok: false, reason: "Only for phone calls" };
  if (status === "BOOKING_CONFIRMED") {
    if (outcome.targetStatus === "LOST") {
      return { ok: false, reason: "Cancel the booking first in Bookings" };
    }
    if (outcome.group === "progress") return { ok: false, reason: "Already booked" };
  }
  if (outcome.targetStatus === "LOST" && !canTransition(status, "LOST")) {
    return { ok: false, reason: "Not allowed from this stage" };
  }
  return { ok: true };
}

function stageMovesForward(from: LeadStatus, to: LeadStatus): boolean {
  return stageIndex(to) > stageIndex(from) && canTransition(from, to);
}

/** Status the outcome will actually move the lead to, or null when the stage stays. */
export function resolveTargetStatus(lead: Lead, outcome: OutcomeDef): LeadStatus | null {
  const status = (lead.status ?? "NEW") as LeadStatus;
  if (!outcome.targetStatus || outcome.targetStatus === status) return null;
  if (outcome.targetStatus === "LOST") return canTransition(status, "LOST") ? "LOST" : null;
  return stageMovesForward(status, outcome.targetStatus) ? outcome.targetStatus : null;
}

// ---------------------------------------------------------------- follow-up

export const FOLLOW_UP_PRESETS: { value: Exclude<FollowUpPreset, "auto" | "custom" | "none">; label: string }[] = [
  { value: "2h", label: "In 2 h" },
  { value: "evening", label: "This evening" },
  { value: "tomorrow", label: "Tomorrow 10 AM" },
  { value: "2d", label: "In 2 days" },
  { value: "3d", label: "In 3 days" },
  { value: "1w", label: "Next week" },
  { value: "1m", label: "In 1 month" },
];

function atTen(base: Date, addDays: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + addDays);
  d.setHours(10, 0, 0, 0);
  return d;
}

export function presetAvailable(preset: FollowUpPreset, now = new Date()): boolean {
  if (preset === "evening") return now.getHours() < 17;
  return true;
}

export function presetToDate(preset: FollowUpPreset, now = new Date()): Date | null {
  switch (preset) {
    case "2h":
      return new Date(now.getTime() + 2 * 3600_000);
    case "evening": {
      const d = new Date(now);
      d.setHours(18, 0, 0, 0);
      return d;
    }
    case "tomorrow":
      return atTen(now, 1);
    case "2d":
      return atTen(now, 2);
    case "3d":
      return atTen(now, 3);
    case "1w":
      return atTen(now, 7);
    case "1m":
      return atTen(now, 30);
    default:
      return null;
  }
}

export function toLocalInput(d: Date | null | undefined): string {
  if (!d || Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatWhen(d: Date): string {
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function humanDuration(ms: number): string {
  const mins = Math.max(0, Math.round(Math.abs(ms) / 60000));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} h`;
  return `${Math.round(hrs / 24)} days`;
}

export type FollowUpState =
  | { kind: "none" }
  | { kind: "overdue" | "today" | "upcoming"; at: Date; label: string };

export function followUpState(lead: Lead, now = new Date()): FollowUpState {
  let at: Date | null = null;
  if (lead.followUpAt) at = new Date(lead.followUpAt);
  else if (lead.followUpDate) at = new Date(`${lead.followUpDate}T10:00:00`);
  if (!at || Number.isNaN(at.getTime())) return { kind: "none" };
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  if (at.getTime() < now.getTime()) {
    return { kind: "overdue", at, label: `Overdue by ${humanDuration(now.getTime() - at.getTime())}` };
  }
  if (at.getTime() <= endOfToday.getTime()) {
    return { kind: "today", at, label: `Due today in ${humanDuration(at.getTime() - now.getTime())}` };
  }
  return { kind: "upcoming", at, label: `In ${humanDuration(at.getTime() - now.getTime())}` };
}

// ---------------------------------------------------------------- plan preview

export type OutcomePlanInput = {
  lead: Lead;
  outcome: OutcomeDef;
  channel: Channel;
  preset: FollowUpPreset;
  customAt?: string;
  lostReason?: LostReasonValue | null;
};

export type OutcomePlan = {
  steps: string[];
  targetStatus: LeadStatus | null;
  followUpAt: Date | null;
  completesDueFollowUp: boolean;
  blocked?: string;
  warning?: string;
};

export function planOutcome({ lead, outcome, channel, preset, customAt, lostReason }: OutcomePlanInput): OutcomePlan {
  const availability = outcomeAvailability(lead, outcome, channel);
  const fu = followUpState(lead);
  const targetStatus = resolveTargetStatus(lead, outcome);
  const completesDueFollowUp =
    fu.kind === "overdue" || fu.kind === "today" || (targetStatus === "LOST" && fu.kind !== "none");
  const channelLabel = CHANNELS.find((c) => c.value === channel)?.label ?? "Call";

  let followUpAt: Date | null = null;
  if (targetStatus !== "LOST") {
    if (preset === "custom") followUpAt = customAt ? new Date(customAt) : null;
    else if (preset !== "auto" && preset !== "none") followUpAt = presetToDate(preset);
  }

  const steps: string[] = [];
  if (completesDueFollowUp) {
    steps.push(fu.kind === "upcoming" ? "Close the pending follow-up" : "Close the follow-up that is due");
  }
  if (channel === "CALL") {
    steps.push(
      outcome.reached
        ? "Log a connected call"
        : `Log the call as ${outcome.label.toLowerCase()}`,
    );
  } else {
    steps.push(`Log a ${channelLabel} touch`);
  }
  if (targetStatus === "LOST") {
    steps.push(`Close as lost${lostReason ? ` (${LOST_REASON_LABEL[lostReason] ?? lostReason})` : ""}`);
    steps.push("Stop every open follow-up and SLA alert");
  } else if (targetStatus) {
    steps.push(`Move stage to ${STAGE_LABEL[targetStatus] ?? targetStatus}`);
  } else if (outcome.targetStatus && outcome.targetStatus !== "LOST") {
    steps.push(`Stage stays ${STAGE_LABEL[lead.status ?? "NEW"] ?? lead.status}`);
  }
  if (outcome.key === "WRONG_NUMBER") steps.push("Alert managers to fix the number");
  if (outcome.key === "READY_TO_BOOK") steps.push("Open Trip & booking to hold seats");

  if (targetStatus !== "LOST") {
    if (followUpAt) steps.push(`Next follow-up ${formatWhen(followUpAt)}`);
    else if (preset === "auto" && outcome.autoFollowUp) steps.push(outcome.autoFollowUp.replace(/^Auto: /, "Next follow-up: "));
  }

  let blocked: string | undefined;
  if (!availability.ok) blocked = availability.reason;
  else if (outcome.requiresLostReason && !lostReason) blocked = "Pick why they are not interested";
  else if (preset === "custom" && (!followUpAt || Number.isNaN(followUpAt.getTime()))) blocked = "Pick a follow-up date and time";
  else if (followUpAt && followUpAt.getTime() < Date.now() - 60_000) blocked = "Follow-up time is in the past";

  let warning: string | undefined;
  const leavesNoNextStep =
    targetStatus !== "LOST" &&
    lead.status !== "BOOKING_CONFIRMED" &&
    !followUpAt &&
    !(preset === "auto" && outcome.autoFollowUp);
  if (leavesNoNextStep) warning = "No next follow-up — open leads without a next step go cold.";

  return { steps, targetStatus, followUpAt, completesDueFollowUp, blocked, warning };
}

// ---------------------------------------------------------------- next best action

export type NextAction = {
  tone: "urgent" | "warn" | "info" | "success" | "muted";
  title: string;
  detail: string;
  cta?: { kind: "outcome"; outcome: OutcomeKey; label: string } | { kind: "booking"; label: string };
};

export function nextBestAction(lead: Lead, now = new Date()): NextAction {
  const status = (lead.status ?? "NEW") as LeadStatus;
  if (status === "LOST") {
    const reason = lead.lostReason ? LOST_REASON_LABEL[lead.lostReason] ?? lead.lostReason : "no reason";
    return {
      tone: "muted",
      title: `Closed as lost — ${reason}`,
      detail: "Follow-ups are stopped. A new enquiry on the same number re-opens the conversation.",
    };
  }
  if (status === "BOOKING_CONFIRMED") {
    return {
      tone: "success",
      title: `Booked${lead.activeBookingRef ? ` — ${lead.activeBookingRef}` : ""}`,
      detail: "Collect the balance and prepare documents on the booking.",
      cta: { kind: "booking", label: "Open trip & booking" },
    };
  }

  const fu = followUpState(lead, now);
  if (!lead.lastContactedAt && status === "NEW") {
    const created = lead.createdAt ? new Date(lead.createdAt).getTime() : now.getTime();
    const elapsed = now.getTime() - created;
    const slaMs = 5 * 60_000;
    return elapsed <= slaMs
      ? {
          tone: "urgent",
          title: `Call now — ${humanDuration(slaMs - elapsed)} left on the first-call SLA`,
          detail: "Leads called inside 5 minutes convert far better. Log what happened right after.",
          cta: { kind: "outcome", outcome: "INTERESTED", label: "Log call outcome" },
        }
      : {
          tone: "urgent",
          title: `First call is late by ${humanDuration(elapsed - slaMs)}`,
          detail: "No contact logged yet. Call now and record the outcome so the SLA alert clears.",
          cta: { kind: "outcome", outcome: "INTERESTED", label: "Log call outcome" },
        };
  }
  if (fu.kind === "overdue") {
    return {
      tone: "urgent",
      title: `Follow-up overdue by ${humanDuration(now.getTime() - fu.at.getTime())}`,
      detail: lead.followUpNotes ? `Planned: ${lead.followUpNotes}` : "Reach out now and log the outcome.",
      cta: { kind: "outcome", outcome: status === "QUOTATION_SENT" ? "QUOTED" : "CALLBACK", label: "Log outcome" },
    };
  }
  if (lead.activeBookingId && lead.activeBookingStatus === "QUOTATION") {
    return {
      tone: "warn",
      title: `Seats held on ${lead.activeBookingRef ?? "a booking"} — confirm it`,
      detail: "Collect the advance and confirm the booking before the hold expires.",
      cta: { kind: "booking", label: "Open trip & booking" },
    };
  }
  if (status === "NEW") {
    return {
      tone: "info",
      title: "Qualify this lead",
      detail: "Contacted, but not qualified yet. Are they interested, or should it close?",
      cta: { kind: "outcome", outcome: "INTERESTED", label: "Log outcome" },
    };
  }
  if (status === "INTERESTED") {
    if (!lead.travelDate) {
      return {
        tone: "warn",
        title: "Pin their ready travel date",
        detail: "Without a date the lead cannot be matched to a departure. Ask, then match a batch.",
        cta: { kind: "booking", label: "Set date & match batch" },
      };
    }
    return {
      tone: "info",
      title: `Send the quote for ${lead.travelDate}`,
      detail: lead.preferredBatchDate
        ? `Pushed to the ${lead.preferredBatchDate} departure. Share price and itinerary.`
        : "Match a departure, then share price and itinerary.",
      cta: { kind: "outcome", outcome: "QUOTED", label: "Log quote sent" },
    };
  }
  // QUOTATION_SENT
  return {
    tone: fu.kind === "today" ? "warn" : "info",
    title: fu.kind === "today" ? "Quote chase due today" : "Close the quote",
    detail: "Hold seats on their departure and collect the advance — confirming the booking marks the lead Booked.",
    cta: { kind: "booking", label: "Hold seats / book" },
  };
}

// ---------------------------------------------------------------- timeline

const CALL_OUTCOME_LABEL: Record<string, string> = {
  CONNECTED: "Connected",
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  CALLBACK: "Callback asked",
  WRONG_NUMBER: "Wrong number",
  OTHER: "Other",
};

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Server text is HTML-encoded on write; React escapes on render, so decode once for display. */
export function decodeEntities(value?: string | null): string {
  if (!value) return "";
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

export type TimelineKind = "call" | "stage" | "lost" | "followup" | "note" | "created" | "change";

export function describeActivity(entry: LeadActivity): { kind: TimelineKind; title: string; body?: string } {
  const field = entry.field ?? "";
  const oldV = decodeEntities(entry.oldValue);
  const newV = decodeEntities(entry.newValue);
  if (entry.action === "CREATE") {
    const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(newV);
    return { kind: "created", title: "Lead created", body: newV && !isId ? newV : undefined };
  }
  switch (field) {
    case "call_attempt": {
      const [code, ...rest] = newV.split(":");
      const label = CALL_OUTCOME_LABEL[code.trim()] ?? code.replaceAll("_", " ");
      return { kind: "call", title: `Contact logged · ${label}`, body: rest.join(":").trim() || undefined };
    }
    case "status":
      return {
        kind: "stage",
        title: `Stage: ${STAGE_LABEL[oldV] ?? (oldV || "—")} → ${STAGE_LABEL[newV] ?? newV}`,
      };
    case "lost_reason":
      return { kind: "lost", title: `Closed as lost · ${LOST_REASON_LABEL[newV] ?? newV}` };
    case "followUpAt": {
      const d = newV ? new Date(newV) : null;
      return {
        kind: "followup",
        title: d && !Number.isNaN(d.getTime()) ? `Next follow-up set · ${formatWhen(d)}` : "Follow-up cleared",
      };
    }
    case "followUpCompleted":
      return { kind: "followup", title: "Follow-up completed" };
    case "followUpNotes":
      return { kind: "followup", title: "Next-step note", body: newV };
    case "note":
      return { kind: "note", title: "Note", body: newV };
    case "new_trip_interest":
    case "lead":
      return { kind: "created", title: "New enquiry", body: newV || undefined };
    case "ownerId":
    case "owner":
      return { kind: "change", title: "Lead reassigned" };
    default:
      return {
        kind: "change",
        title: field ? `${field.replace(/([A-Z])/g, " $1").replaceAll("_", " ").toLowerCase()} updated` : String(entry.action ?? "Updated"),
        body: field ? `${oldV || "—"} → ${newV || "—"}` : undefined,
      };
  }
}

export const TIMELINE_DOT: Record<TimelineKind, string> = {
  call: "bg-sky-500",
  stage: "bg-violet-500",
  lost: "bg-rose-500",
  followup: "bg-amber-500",
  note: "bg-slate-500",
  created: "bg-emerald-500",
  change: "bg-slate-300",
};
