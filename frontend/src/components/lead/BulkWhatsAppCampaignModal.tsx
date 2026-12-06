"use client";

import { useEffect, useMemo, useState } from "react";
import {
  api,
  formatApiError,
  type Lead,
  type WhatsAppCampaignSummary,
} from "@/lib/api";

type Props = {
  leadIds: string[];
  leads: Lead[];
  onClose: () => void;
  onLaunched: (campaign: WhatsAppCampaignSummary) => void;
};

type TemplateOption = {
  code: string;
  label: string;
  expectedParams: number;
  category?: string;
};

const PARAM_HINTS: Record<string, string[]> = {
  LEAD_FOLLOW_UP: ["{{1}} Trek / destination", "{{2}} Guest name"],
  PACKAGE_DETAILS: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  ITINERARY: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  PRICE_DETAILS: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  PAYMENT_LINK: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  BOOKING_CONFIRMED: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  BALANCE_DUE: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  DOCUMENT_LINK: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name", "{{4}} Departure"],
  POST_TRIP_REVIEW: ["{{1}} Trek", "{{2}} Reference", "{{3}} Guest name"],
};

export function BulkWhatsAppCampaignModal({ leadIds, leads, onClose, onLaunched }: Props) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [templateCode, setTemplateCode] = useState("LEAD_FOLLOW_UP");
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedLeads = useMemo(
    () => leads.filter((l) => l.id && leadIds.includes(l.id)),
    [leads, leadIds],
  );

  const eligible = selectedLeads.filter(
    (l) => (l.whatsappNumber || l.mobileNumber) && String(l.whatsappNumber || l.mobileNumber).trim(),
  );
  const missingPhone = selectedLeads.length - eligible.length;

  useEffect(() => {
    api
      .getWhatsAppTemplates()
      .then((rows) =>
        setTemplates(
          rows
            .filter((r) => r.enabled !== false)
            .map((r) => ({
              code: r.code,
              label: r.label,
              expectedParams: r.expectedParams,
              category: r.category,
            })),
        ),
      )
      .catch(() => setTemplates([{ code: "LEAD_FOLLOW_UP", label: "Lead follow-up", expectedParams: 2 }]));
  }, []);

  useEffect(() => {
    const today = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    setName(`WA follow-up · ${leadIds.length} leads · ${today}`);
  }, [leadIds.length]);

  const currentTpl = templates.find((t) => t.code === templateCode);
  const sampleLead = eligible[0];
  const sampleTrek = sampleLead?.destination || "your Himalayan trek";
  const sampleName = sampleLead?.customerName || "Guest";

  async function launch() {
    if (!name.trim()) {
      setError("Name the campaign");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const campaign = await api.createWhatsAppCampaign({
        name: name.trim(),
        leadIds,
        templateCode: templateCode || "LEAD_FOLLOW_UP",
        body: body.trim() || undefined,
        deliveryMode: "INLINE",
      });
      onLaunched(campaign);
    } catch (err) {
      setError(formatApiError(err, "Could not launch the WhatsApp campaign"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 sm:items-center">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Bulk WhatsApp campaign</h2>
          <p className="mt-1 text-sm text-slate-500">
            Queues consented leads with a mobile. CRM delivers each template through SendGate (Meta Cloud / Interakt).
          </p>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{leadIds.length}</span> selected
            {eligible.length !== selectedLeads.length && (
              <> · {eligible.length} on this page have a phone</>
            )}
            {missingPhone > 0 && (
              <> · {missingPhone} on this page missing phone (API skips those)</>
            )}
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Campaign name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none ring-emerald-500 focus:ring-2"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Template</span>
            <select
              value={templateCode}
              onChange={(e) => setTemplateCode(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {(templates.length ? templates : [{ code: "LEAD_FOLLOW_UP", label: "Lead follow-up", expectedParams: 2 }]).map(
                (t) => (
                  <option key={t.code} value={t.code}>
                    {t.label} ({t.code}){t.category ? ` · ${t.category}` : ""}
                  </option>
                ),
              )}
            </select>
          </label>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-slate-700">
            <div className="font-semibold text-emerald-900">
              Preview ({currentTpl?.expectedParams ?? 2} params auto-filled per lead)
            </div>
            <div className="mt-1 text-slate-600">
              Params: {(PARAM_HINTS[templateCode] || ["{{1}} Trek", "{{2}} Guest"]).join(" · ")}
            </div>
            <div className="mt-1.5 rounded-lg bg-white px-2.5 py-2 text-[11px] text-slate-700">
              Sample for {sampleName}: “Hi {sampleName}, following up on your {sampleTrek} enquiry with Trip On Himalaya…”
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              Campaign note <span className="font-normal text-slate-400">(internal audit note)</span>
            </span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              placeholder="Optional note stored on the campaign"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none ring-emerald-500 focus:ring-2"
            />
          </label>

          <p className="text-[11px] text-slate-500">
            Consent &amp; STOP suppression enforced automatically by SendGate before delivery.
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void launch()}
            disabled={busy || leadIds.length === 0}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? "Queuing…" : `Queue ${leadIds.length} leads`}
          </button>
        </div>
      </div>
    </div>
  );
}
