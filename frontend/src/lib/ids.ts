/** UUID helpers for desk filters — never send garbage owner ids to typed APIs. */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/** HubSpot-style assignee tokens that mean "whole team" / clear the filter. */
export function isTeamOwnerToken(value?: string | null): boolean {
  if (value == null) return true;
  const n = value.trim().toLowerCase();
  return n === "" || n === "all" || n === "team" || n === "any" || n === "null" || n === "undefined";
}

export function isUnassignedOwnerToken(value?: string | null): boolean {
  if (!value) return false;
  const n = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return n === "unassigned" || n === "none" || n === "no_owner" || n === "unowned";
}

/**
 * Normalize an owner filter from the URL or a picker.
 * Returns a UUID, "unassigned", or "" (whole team). Never returns invalid junk.
 */
export function normalizeOwnerFilter(raw?: string | null): string {
  if (isTeamOwnerToken(raw)) return "";
  if (isUnassignedOwnerToken(raw)) return "unassigned";
  if (isUuid(raw)) return raw.trim();
  return "";
}
