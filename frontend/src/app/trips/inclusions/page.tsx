"use client";

import { useCallback, useEffect, useState } from "react";
import { api, formatApiError, type Trip, type TripDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { canManageCatalogue, CRM_STAFF } from "@/lib/rbac";
import { Protected } from "@/components/Protected";
import { TreksShell } from "@/components/treks/TreksShell";

function toLines(raw?: string | null): string[] {
  return (raw ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function InclusionsEditor() {
  const { user } = useAuth();
  const canEdit = canManageCatalogue(user?.role);

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [inclusions, setInclusions] = useState<string[]>([]);
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [newInc, setNewInc] = useState("");
  const [newExc, setNewExc] = useState("");
  const [copyFromId, setCopyFromId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getTrips(canEdit ? false : true)
      .then((list) => {
        setTrips(list);
        const paramId = new URLSearchParams(window.location.search).get("tripId");
        const firstId =
          (paramId && list.some((t) => t.id === paramId) ? paramId : null) ||
          list[0]?.id ||
          "";
        setSelectedId(firstId);
      })
      .catch((e) => setError(formatApiError(e, "Could not load treks")))
      .finally(() => setLoading(false));
  }, [canEdit]);

  const loadDetail = useCallback((tripId: string) => {
    if (!tripId) {
      setDetail(null);
      setInclusions([]);
      setExclusions([]);
      return;
    }
    setError(null);
    api
      .getTrip(tripId)
      .then((d) => {
        setDetail(d);
        setInclusions(toLines(d.inclusions));
        setExclusions(toLines(d.exclusions));
      })
      .catch((e) => setError(formatApiError(e, "Could not load trek details")));
  }, []);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function save() {
    if (!canEdit || !selectedId) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const updated = await api.updateTrip(selectedId, {
        inclusions: inclusions.join("\n"),
        exclusions: exclusions.join("\n"),
      });
      setDetail(updated);
      setSavedMsg(`Saved inclusions & exclusions for ${updated.name}.`);
    } catch (e) {
      setError(formatApiError(e, "Could not save inclusions/exclusions"));
    } finally {
      setSaving(false);
    }
  }

  async function copyFromSelected() {
    if (!copyFromId || !canEdit) return;
    setError(null);
    try {
      const src = await api.getTrip(copyFromId);
      setInclusions(toLines(src.inclusions));
      setExclusions(toLines(src.exclusions));
      setSavedMsg(`Copied lists from ${src.name} — click Save to persist.`);
    } catch (e) {
      setError(formatApiError(e, "Could not copy from trek"));
    }
  }

  return (
    <TreksShell
      title="Inclusions & Exclusions"
      breadcrumb="Inclusions & Exclusions"
      subtitle="Structured line items stored directly on each trek in the catalogue for sales quotes and storefront sync."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => {
              setSelectedId(e.target.value);
              setSavedMsg(null);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} {!t.active ? "(Draft)" : ""}
              </option>
            ))}
          </select>
          {canEdit && (
            <button
              type="button"
              disabled={saving || !selectedId}
              onClick={save}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {savedMsg && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {savedMsg}
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading trek catalogue…</p>
      ) : !detail ? (
        <p className="py-10 text-center text-sm text-slate-400">Select a trek to edit inclusions &amp; exclusions.</p>
      ) : (
        <div className="space-y-5">
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold text-slate-600">Copy from another trek:</span>
              <select
                value={copyFromId}
                onChange={(e) => setCopyFromId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">Choose source trek…</option>
                {trips
                  .filter((t) => t.id !== selectedId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!copyFromId}
                onClick={copyFromSelected}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Copy lists
              </button>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Inclusions */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-emerald-800">What&apos;s Included ({inclusions.length})</h2>
              <ul className="mt-3 space-y-2">
                {inclusions.map((item, idx) => (
                  <li key={`${idx}-${item}`} className="flex items-center gap-2">
                    <input
                      disabled={!canEdit}
                      value={item}
                      onChange={(e) =>
                        setInclusions((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                      }
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setInclusions((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-md px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                      >
                        ✕
                      </button>
                    )}
                  </li>
                ))}
                {inclusions.length === 0 && (
                  <li className="text-xs text-slate-400">No inclusions listed yet.</li>
                )}
              </ul>
              {canEdit && (
                <div className="mt-4 flex gap-2">
                  <input
                    value={newInc}
                    onChange={(e) => setNewInc(e.target.value)}
                    placeholder="e.g. Certified trek leader, permits, camping gear & nutritious meals"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newInc.trim();
                      if (!v) return;
                      setInclusions((prev) => [...prev, v]);
                      setNewInc("");
                    }}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    + Add
                  </button>
                </div>
              )}
            </section>

            {/* Exclusions */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-rose-800">What&apos;s Excluded ({exclusions.length})</h2>
              <ul className="mt-3 space-y-2">
                {exclusions.map((item, idx) => (
                  <li key={`${idx}-${item}`} className="flex items-center gap-2">
                    <input
                      disabled={!canEdit}
                      value={item}
                      onChange={(e) =>
                        setExclusions((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                      }
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setExclusions((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-md px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                      >
                        ✕
                      </button>
                    )}
                  </li>
                ))}
                {exclusions.length === 0 && (
                  <li className="text-xs text-slate-400">No exclusions listed yet.</li>
                )}
              </ul>
              {canEdit && (
                <div className="mt-4 flex gap-2">
                  <input
                    value={newExc}
                    onChange={(e) => setNewExc(e.target.value)}
                    placeholder="e.g. Personal trekking poles, backpack offloading, 5% GST"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newExc.trim();
                      if (!v) return;
                      setExclusions((prev) => [...prev, v]);
                      setNewExc("");
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    + Add
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </TreksShell>
  );
}

export default function InclusionsPage() {
  return (
    <Protected allowedRoles={CRM_STAFF}>
      <InclusionsEditor />
    </Protected>
  );
}
