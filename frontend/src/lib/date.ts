const IST_TZ = "Asia/Kolkata";

function istParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value ?? String(d.getFullYear());
  const month = parts.find((p) => p.type === "month")?.value ?? String(d.getMonth() + 1).padStart(2, "0");
  const day = parts.find((p) => p.type === "day")?.value ?? String(d.getDate()).padStart(2, "0");
  return { year, month, day };
}

/** Local calendar date (YYYY-MM-DD) in Asia/Kolkata regardless of browser/SSR timezone. */
export function localDateIso(d = new Date()): string {
  const { year, month, day } = istParts(d);
  return `${year}-${month}-${day}`;
}

/** First day of the current IST month (YYYY-MM-01). */
export function localMonthStartIso(d = new Date()): string {
  const { year, month } = istParts(d);
  return `${year}-${month}-01`;
}

/** Current IST year-month (YYYY-MM). */
export function localYearMonth(d = new Date()): string {
  const { year, month } = istParts(d);
  return `${year}-${month}`;
}

/** Shift a YYYY-MM-DD calendar date by `deltaDays` without UTC midnight drift. */
export function localShiftedDateIso(baseIsoOrDelta: string | number, maybeDelta?: number): string {
  const baseIso = typeof baseIsoOrDelta === "number" ? localDateIso() : baseIsoOrDelta;
  const delta = typeof baseIsoOrDelta === "number" ? baseIsoOrDelta : (maybeDelta ?? 0);
  const [y, m, day] = baseIso.split("-").map(Number);
  if (!y || !m || !day) return baseIso;
  const shifted = new Date(Date.UTC(y, m - 1, day + delta));
  const yy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
