"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, formatApiError, type LeadJourney, type LeadJourneyRep, type SalesUser } from "@/lib/api";
import { STAGE_LABEL, STAGE_STYLE, SOURCE_LABEL, formatPct, relativeTime } from "@/lib/leadUi";
import { LOST_REASON_LABEL } from "@/lib/lostReasons";
import { decodeEntities } from "@/lib/leadWorkflow";

type Window = "7d" | "30d" | "90d" | "month";

const WINDOWS: [Window, string][] = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["month", "This month"],
  ["90d", "90 days"],
];

function isoDay(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function windowRange(w: Window): { from: string; to: string } {
  const today = new Date();
  const to = isoDay(today);
  if (w === "month") return { from: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), to };
  const days = w === "7d" ? 6 : w === "30d" ? 29 : 89;
  const from = new Date(today);
  from.setDate(today.getDate() - days);
  return { from: isoDay(from), to };
}

function pct(part: number, whole: number) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export function minutesLabel(m?: number | null): string {
  if (m == null) return "—";
  if (m < 1) return "<1 min";
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0)} h`;
  return `${Math.round(h / 24)} d`;
}

function shortDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Bars = leads created per day (or week); dots mark days with bookings. */
export function LeadTrendChart({
  trend,
  granularity,
  onPickDay,
}: {
  trend: LeadJourney["trend"];
  granularity: LeadJourney["granularity"];
  onPickDay?: (day: string) => void;
}) {
  const max = Math.max(1, ...trend.map((p) => p.created));
  const totals = trend.reduce(
    (acc, p) => ({
      created: acc.created + p.created,
      calls: acc.calls + p.calls,
      qualified: acc.qualified + p.qualified,
      booked: acc.booked + p.booked,
      lost: acc.lost + p.lost,
    }),
    { created: 0, calls: 0, qualified: 0, booked: 0, lost: 0 },
  );
  if (trend.length === 0) return <p className="text-xs text-slate-400">No days in this window.</p>;
  return (
    <div>
      <div className="flex h-28 items-end gap-[2px]">
        {trend.map((p) => {
          const h = (p.created / max) * 100;
          const label = `${granularity === "week" ? "Week of " : ""}${shortDate(p.date)}: ${p.created} new · ${p.calls} calls · ${p.qualified} interested · ${p.booked} booked · ${p.lost} lost`;
          const clickable = Boolean(onPickDay) && granularity === "day" && p.created > 0;
          return (
            <button
              key={p.date}
              type="button"
              title={label}
              aria-label={label}
              disabled={!clickable}
              onClick={() => clickable && onPickDay?.(p.date)}
              className="relative flex h-full min-w-[3px] flex-1 items-end disabled:cursor-default"
            >
              <span
                className={`block w-full rounded-t ${p.created ? "bg-sky-400 hover:bg-sky-600" : "bg-slate-100"}`}
                style={{ height: p.created ? `${Math.max(4, h)}%` : "2px" }}
              />
              {p.booked > 0 && (
                <span className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-emerald-500 ring-2 ring-white" />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>{shortDate(trend[0].date)}</span>
        <span>{shortDate(trend[trend.length - 1].date)}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
        <span>
          <b className="text-slate-900">{totals.created}</b> new
        </span>
        <span>
          <b className="text-slate-900">{totals.calls}</b> calls logged
        </span>
        <span>
          <b className="text-orange-700">{totals.qualified}</b> interested
        </span>
        <span>
          <b className="text-emerald-700">{totals.booked}</b> booked
        </span>
        <span>
          <b className="text-rose-700">{totals.lost}</b> lost
        </span>
      </div>
    </div>
  );
}

function RepCell({ value, warn, bad }: { value: string | number; warn?: boolean; bad?: boolean }) {
  return (
    <td
      className={`px-3 py-2 text-right tabular-nums ${
        bad ? "font-semibold text-rose-700" : warn ? "font-semibold text-amber-700" : "text-slate-700"
      }`}
    >
      {value}
    </td>
  );
}

/**
 * Lead-to-booking journey on the dashboard: reached-stage funnel, speed to
 * lead, rep scorecard, source conversion, lost reasons and warm deals at risk.
 * Managers pick a rep or see the team; sales see their own book.
 */
export function LeadJourneyPanel({ canSeeTeam }: { canSeeTeam: boolean }) {
  const [win, setWin] = useState<Window>("30d");
  const [ownerId, setOwnerId] = useState("");
  const [reps, setReps] = useState<SalesUser[]>([]);
  const [data, setData] = useState<LeadJourney | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (canSeeTeam) api.getSalesUsers().then(setReps).catch(() => setReps([]));
  }, [canSeeTeam]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const range = windowRange(win);
    api
      .getLeadJourney({ ...range, ownerId: canSeeTeam && ownerId ? ownerId : undefined })
      .then((j) => {
        if (!alive) return;
        setData(j);
        setError(null);
      })
      .catch((e) => alive && setError(formatApiError(e, "Could not load the lead journey")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [win, ownerId, canSeeTeam]);

  const f = data?.funnel;
  const steps = useMemo(() => {
    if (!f) return [];
    return [
      { key: "created", label: "Created", count: f.created, href: "/leads", tone: "bg-slate-900" },
      { key: "contacted", label: "Contacted", count: f.contacted, href: "/leads", tone: "bg-sky-600" },
      {
        key: "qualified",
        label: STAGE_LABEL.INTERESTED,
        count: f.qualified,
        href: "/leads?status=INTERESTED&period=all",
        tone: "bg-orange-500",
      },
      {
        key: "quoted",
        label: STAGE_LABEL.QUOTATION_SENT,
        count: f.quoted,
        href: "/leads?status=QUOTATION_SENT&period=all",
        tone: "bg-violet-600",
      },
      {
        key: "booked",
        label: STAGE_LABEL.BOOKING_CONFIRMED,
        count: f.booked,
        href: "/leads?status=BOOKING_CONFIRMED&period=all",
        tone: "bg-emerald-600",
      },
    ];
  }, [f]);

  const leadsHref = (rep: LeadJourneyRep) =>
    rep.ownerId && canSeeTeam ? `/leads?ownerId=${rep.ownerId}&period=all` : "/leads?period=all";
  const lostMax = Math.max(1, ...(data?.lostReasons ?? []).map((r) => r.count));
  const showRepTable = (data?.reps.length ?? 0) > 0;

  return (
    <section className="p-4 pt-2 md:p-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Lead journey</h2>
            <p className="text-xs text-slate-500">
              {data
                ? `Leads created ${shortDate(data.from)} – ${shortDate(data.to)}: how far they got, how fast, and who moved them.`
                : "Leads created in the window: how far they got, how fast, and who moved them."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-slate-200 text-xs">
              {WINDOWS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setWin(k)}
                  className={`px-2.5 py-1.5 font-medium ${win === k ? "bg-slate-900 text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {canSeeTeam && (
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">Whole team</option>
                {reps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName}
                  </option>
                ))}
              </select>
            )}
            <Link
              href="/leads?queue=start"
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Work my call queue →
            </Link>
          </div>
        </div>

        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        {loading && !data && <p className="mt-4 text-xs text-slate-400">Loading journey…</p>}

        {data && f && (
          <div className={`mt-4 space-y-5 ${loading ? "opacity-60" : ""}`}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
              {steps.map((s, i) => {
                const prev = i > 0 ? steps[i - 1].count : 0;
                return (
                  <Link
                    key={s.key}
                    href={s.href}
                    className="rounded-xl border border-slate-200 p-3 transition hover:border-sky-300 hover:bg-sky-50/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <span className={`h-2 w-2 rounded-full ${s.tone}`} />
                      {s.label}
                    </div>
                    <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{s.count}</div>
                    <div className="text-[11px] text-slate-500">
                      {i === 0
                        ? "in window"
                        : `${formatPct(pct(s.count, f.created))} of created${
                            prev > 0 ? ` · ${formatPct(pct(s.count, prev))} step` : ""
                          }`}
                    </div>
                  </Link>
                );
              })}
              <Link
                href="/leads?status=LOST&period=all"
                className="rounded-xl border border-rose-100 bg-rose-50/40 p-3 transition hover:border-rose-300"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-500">Lost</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-rose-700">{f.lost}</div>
                <div className="text-[11px] text-rose-600">{formatPct(pct(f.lost, f.created))} of created</div>
              </Link>
              <Link
                href="/leads?period=all"
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 transition hover:border-sky-300"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Still open</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{f.stillOpen}</div>
                <div className="text-[11px] text-slate-500">New, interested or proposal</div>
              </Link>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-800">Speed to lead</h3>
                <p className="mb-3 text-[11px] text-slate-400">Creation to first logged contact</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] uppercase text-slate-400">Median</div>
                    <div className="text-xl font-bold text-slate-900">{minutesLabel(data.speed.medianMinutes)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase text-slate-400">Slowest 10%</div>
                    <div className="text-xl font-bold text-slate-900">{minutesLabel(data.speed.p90Minutes)}</div>
                  </div>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  {[
                    ["Within 15 min", data.speed.within15Min, "bg-emerald-500"],
                    ["Within 1 hour", data.speed.within60Min, "bg-sky-500"],
                  ].map(([label, count, tone]) => (
                    <div key={label as string}>
                      <div className="flex justify-between text-slate-600">
                        <span>{label}</span>
                        <span className="tabular-nums">
                          {count as number} · {formatPct(pct(count as number, f.created))}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                        <div
                          className={`h-1.5 rounded-full ${tone}`}
                          style={{ width: `${pct(count as number, f.created)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {data.speed.neverContacted > 0 ? (
                  <Link
                    href="/leads?status=NEW&period=all"
                    className="mt-3 block rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    {data.speed.neverContacted} lead{data.speed.neverContacted === 1 ? "" : "s"} never contacted →
                    call them first
                  </Link>
                ) : (
                  <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    Every lead in this window has been contacted.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-800">Trend</h3>
                <p className="mb-3 text-[11px] text-slate-400">
                  New leads per {data.granularity}; green dot = booking that {data.granularity}
                </p>
                <LeadTrendChart trend={data.trend} granularity={data.granularity} />
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-800">Why we lose</h3>
                <p className="mb-3 text-[11px] text-slate-400">Leads marked lost in this window</p>
                {data.lostReasons.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No losses recorded. When a lead drops, log “Not interested” with a reason so this fills in.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {data.lostReasons.map((r) => (
                      <li key={r.reason}>
                        <div className="flex justify-between text-xs text-slate-600">
                          <span>{LOST_REASON_LABEL[r.reason] ?? r.reason}</span>
                          <span className="tabular-nums font-semibold text-slate-800">{r.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                          <div className="h-1.5 rounded-full bg-rose-400" style={{ width: `${(r.count / lostMax) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {showRepTable && (
              <div>
                <div className="mb-2 flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-slate-800">
                    {data.scope === "SELF" ? "My scorecard" : "Rep scorecard"}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Leads columns cover the window · “now” columns are the live book
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[980px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                        <th className="px-3 py-2 font-medium">Rep</th>
                        <th className="px-3 py-2 text-right font-medium">Leads</th>
                        <th className="px-3 py-2 text-right font-medium">Contacted</th>
                        <th className="px-3 py-2 text-right font-medium">1st contact</th>
                        <th className="px-3 py-2 text-right font-medium">Interested</th>
                        <th className="px-3 py-2 text-right font-medium">Proposal</th>
                        <th className="px-3 py-2 text-right font-medium">Booked</th>
                        <th className="px-3 py-2 text-right font-medium">Win rate</th>
                        <th className="px-3 py-2 text-right font-medium">Lost</th>
                        <th className="px-3 py-2 text-right font-medium">Open now</th>
                        <th className="px-3 py-2 text-right font-medium">No next step</th>
                        <th className="px-3 py-2 text-right font-medium">Idle 7d+</th>
                        <th className="px-3 py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {data.reps.map((r) => {
                        const contactedPct = pct(r.contacted, r.created);
                        return (
                          <tr key={r.ownerId ?? "unassigned"} className="border-b border-slate-100 last:border-0">
                            <td className="px-3 py-2 font-semibold text-slate-800">{r.fullName}</td>
                            <RepCell value={r.created} />
                            <RepCell
                              value={r.created ? formatPct(contactedPct) : "—"}
                              warn={r.created > 0 && contactedPct < 90}
                              bad={r.created > 0 && contactedPct < 60}
                            />
                            <RepCell
                              value={minutesLabel(r.medianFirstContactMinutes)}
                              warn={(r.medianFirstContactMinutes ?? 0) > 15}
                              bad={(r.medianFirstContactMinutes ?? 0) > 60}
                            />
                            <RepCell value={r.qualified} />
                            <RepCell value={r.quoted} />
                            <RepCell value={r.booked} />
                            <RepCell value={r.created ? formatPct(pct(r.booked, r.created)) : "—"} />
                            <RepCell value={r.lost} />
                            <RepCell value={r.openNow} />
                            <RepCell value={r.noNextStepNow} warn={r.noNextStepNow > 0} bad={r.noNextStepNow > 10} />
                            <RepCell value={r.idle7dNow} warn={r.idle7dNow > 0} bad={r.idle7dNow > 10} />
                            <td className="px-3 py-2 text-right">
                              <Link href={leadsHref(r)} className="font-semibold text-sky-700 hover:underline">
                                Leads →
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="mb-3 text-sm font-semibold text-slate-800">Source to booking</h3>
                {data.sources.length === 0 ? (
                  <p className="text-xs text-slate-400">No leads in this window. Import or capture leads to see where bookings come from.</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wide text-slate-400">
                        <th className="pb-2 text-left font-medium">Source</th>
                        <th className="pb-2 text-right font-medium">Leads</th>
                        <th className="pb-2 text-right font-medium">Contacted</th>
                        <th className="pb-2 text-right font-medium">Interested</th>
                        <th className="pb-2 text-right font-medium">Booked</th>
                        <th className="pb-2 text-right font-medium">Win rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sources.map((s) => (
                        <tr key={s.source} className="border-t border-slate-100">
                          <td className="py-1.5 font-medium text-slate-700">{SOURCE_LABEL[s.source] ?? s.source}</td>
                          <td className="py-1.5 text-right tabular-nums">{s.created}</td>
                          <td className="py-1.5 text-right tabular-nums">{formatPct(pct(s.contacted, s.created))}</td>
                          <td className="py-1.5 text-right tabular-nums">{s.qualified}</td>
                          <td className="py-1.5 text-right tabular-nums font-semibold text-emerald-700">{s.booked}</td>
                          <td className="py-1.5 text-right tabular-nums">{formatPct(pct(s.booked, s.created))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-slate-800">Warm deals at risk</h3>
                  <span className="text-[11px] text-slate-400">Interested / proposal, slipping now</span>
                </div>
                {data.atRisk.length === 0 ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    No warm deal is slipping. Every Interested and Proposal lead has a next step and recent contact.
                  </p>
                ) : (
                  <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {data.atRisk.map((r) => (
                      <li key={r.leadId} className="flex items-center gap-2 py-2 text-xs">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STAGE_STYLE[r.status] ?? ""}`}>
                          {STAGE_LABEL[r.status] ?? r.status}
                        </span>
                        <Link
                          href={`/leads/${r.leadId}`}
                          className="min-w-0 flex-1 truncate font-semibold text-slate-800 hover:text-sky-700"
                        >
                          {decodeEntities(r.customerName)}
                        </Link>
                        <span className="hidden text-slate-500 sm:inline">{r.ownerName ?? "Unassigned"}</span>
                        <span className="shrink-0 font-medium text-amber-700" title={`Last touch ${relativeTime(r.lastTouchAt)}`}>
                          {r.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
