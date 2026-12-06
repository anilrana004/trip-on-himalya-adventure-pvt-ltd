"use client";

import { useEffect, useMemo, useState } from "react";
import { api, formatApiError, type Lead } from "@/lib/api";

type Template = {
  code: string;
  label: string;
  expectedParams: number;
  subjectLine?: string;
  body?: string;
  category?: string;
};

function defaultParamsFor(code: string, expectedParams: number, lead: Lead | null): string[] {
  if (expectedParams <= 0) return [];
  const trek = lead?.destination?.trim() || "your Himalayan trek";
  const name = lead?.customerName?.trim() || "Traveller";
  const travel = lead?.travelDate || "Flexible dates";
  const ref = lead?.id ? `ENQ-${lead.id.slice(0, 6).toUpperCase()}` : "ENQ";
  if (code === "LEAD_FOLLOW_UP") {
    return [trek, name].slice(0, expectedParams);
  }
  if (code === "POST_TRIP_REVIEW") {
    return [trek, ref, name].slice(0, expectedParams);
  }
  return [trek, ref, name, travel].slice(0, expectedParams);
}

function renderPreview(text: string | undefined, values: string[]): string {
  if (!text) return "";
  let out = text;
  values.forEach((v, i) => {
    out = out.replaceAll(`{{${i + 1}}}`, v.trim() || `{{${i + 1}}}`);
  });
  return out;
}

export function LeadMessageComposer({
  leadId,
  onSent,
}: {
  leadId?: string | null;
  onSent: () => void;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Lead[]>([]);
  const [lead, setLead] = useState<Lead | null>(null);
  const [channel, setChannel] = useState<"WHATSAPP" | "EMAIL">("WHATSAPP");
  const [emailMode, setEmailMode] = useState<"TEMPLATE" | "FREEFORM">("TEMPLATE");

  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateCode, setTemplateCode] = useState("");
  const [values, setValues] = useState<string[]>([]);

  const [freeSubject, setFreeSubject] = useState("");
  const [freeBody, setFreeBody] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!leadId) return;
    api
      .getLead(leadId)
      .then(setLead)
      .catch((err) => setError(formatApiError(err, "Could not load the lead")));
  }, [leadId]);

  useEffect(() => {
    if (leadId || query.trim().length < 2) {
      setMatches([]);
      return;
    }
    const handle = setTimeout(() => {
      api
        .getLeads({ search: query.trim(), size: 8 })
        .then((page) => setMatches(page.content))
        .catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(handle);
  }, [query, leadId]);

  useEffect(() => {
    const load = channel === "WHATSAPP" ? api.getWhatsAppTemplates() : api.getEmailTemplates();
    load
      .then((rows) => {
        const enabled = rows.filter((row) => !("enabled" in row) || row.enabled !== false);
        const mapped: Template[] = enabled.map((row) => ({
          code: row.code,
          label: row.label,
          expectedParams: row.expectedParams,
          subjectLine: "subjectLine" in row ? row.subjectLine : undefined,
          body: "body" in row ? row.body : undefined,
          category: "category" in row ? row.category : undefined,
        }));
        setTemplates(mapped);
        const preferred = mapped.find((t) => t.code === "LEAD_FOLLOW_UP") ?? mapped[0];
        if (preferred) {
          setTemplateCode(preferred.code);
          setValues(defaultParamsFor(preferred.code, preferred.expectedParams, lead));
        } else {
          setTemplateCode("");
          setValues([]);
        }
      })
      .catch((err) => setError(formatApiError(err, "Could not load templates")));
  }, [channel, lead]);

  const chosen = templates.find((row) => row.code === templateCode);
  const mobile = lead?.whatsappNumber || lead?.mobileNumber || "";
  const email = lead?.email || "";

  const previewSubject = useMemo(
    () => renderPreview(chosen?.subjectLine, values),
    [chosen?.subjectLine, values],
  );
  const previewBody = useMemo(
    () => renderPreview(chosen?.body, values),
    [chosen?.body, values],
  );

  async function send() {
    if (!lead?.id) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      if (channel === "WHATSAPP") {
        if (!chosen) return;
        const bodyValues = values.map((v) => v.trim()).filter(Boolean);
        if (bodyValues.length !== chosen.expectedParams) {
          setError(`This template needs ${chosen.expectedParams} value${chosen.expectedParams === 1 ? "" : "s"}.`);
          setBusy(false);
          return;
        }
        if (!mobile) throw new Error("This lead has no mobile. Add one on the lead before WhatsApp.");
        const result = await api.sendWhatsApp({
          subjectType: "LEAD",
          subjectId: lead.id,
          templateCode: chosen.code,
          mobile,
          bodyValues,
        });
        setNotice(`WhatsApp queued (${result.status}) on ${lead.customerName}'s timeline.`);
      } else if (emailMode === "FREEFORM") {
        if (!email) throw new Error("This lead has no email. Add one on the lead before email.");
        if (!freeBody.trim()) {
          setError("Write an email message body.");
          setBusy(false);
          return;
        }
        const result = await api.sendEmail({
          subjectType: "LEAD",
          subjectId: lead.id,
          email,
          subject: freeSubject.trim() || undefined,
          bodyValues: [freeBody.trim()],
        });
        setNotice(`Custom email queued (${result.status}) on ${lead.customerName}'s timeline.`);
        setFreeBody("");
        setFreeSubject("");
      } else {
        if (!chosen) return;
        const bodyValues = values.map((v) => v.trim()).filter(Boolean);
        if (bodyValues.length !== chosen.expectedParams) {
          setError(`This template needs ${chosen.expectedParams} value${chosen.expectedParams === 1 ? "" : "s"}.`);
          setBusy(false);
          return;
        }
        if (!email) throw new Error("This lead has no email. Add one on the lead before email.");
        const result = await api.sendEmail({
          subjectType: "LEAD",
          subjectId: lead.id,
          templateCode: chosen.code,
          email,
          bodyValues,
        });
        setNotice(`Email queued (${result.status}) on ${lead.customerName}'s timeline.`);
      }
      onSent();
    } catch (err) {
      setError(formatApiError(err, "Could not send message"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Compose message</h2>
          <p className="text-xs text-slate-500">
            Routed through SendGate (consent, suppression &amp; delivery log enforced).
          </p>
        </div>
        <div className="flex gap-1.5">
          {(["WHATSAPP", "EMAIL"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setChannel(item)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                channel === item ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"
              }`}
            >
              {item === "WHATSAPP" ? "WhatsApp" : "Email"}
            </button>
          ))}
        </div>
      </div>

      {!leadId && (
        <label className="block text-xs font-medium text-slate-600">
          Find a lead
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name or mobile"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      )}
      {!leadId && matches.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
          {matches.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => {
                  setLead(row);
                  setMatches([]);
                  setQuery(row.customerName || "");
                }}
                className="block w-full px-3 py-2 text-left hover:bg-slate-50"
              >
                <span className="font-medium text-slate-900">{row.customerName}</span>
                <span className="ml-2 text-xs text-slate-400">
                  {row.destination || row.mobileNumber || "No trek"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {lead && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div className="font-semibold text-slate-900">{lead.customerName}</div>
          <div className="text-slate-500">
            {mobile || "No mobile"} · {email || "No email"} · {lead.destination || "No trek attached"}
          </div>
        </div>
      )}

      {channel === "EMAIL" && (
        <div className="flex gap-2 border-b border-slate-100 pb-2 text-xs">
          <button
            type="button"
            onClick={() => setEmailMode("TEMPLATE")}
            className={`rounded-md px-2.5 py-1 font-medium ${emailMode === "TEMPLATE" ? "bg-sky-50 text-sky-700" : "text-slate-600"}`}
          >
            Approved template
          </button>
          <button
            type="button"
            onClick={() => setEmailMode("FREEFORM")}
            className={`rounded-md px-2.5 py-1 font-medium ${emailMode === "FREEFORM" ? "bg-sky-50 text-sky-700" : "text-slate-600"}`}
          >
            Custom free-form email
          </button>
        </div>
      )}

      {channel === "EMAIL" && emailMode === "FREEFORM" ? (
        <div className="space-y-3">
          <label className="block text-xs font-medium text-slate-600">
            Subject line
            <input
              value={freeSubject}
              onChange={(e) => setFreeSubject(e.target.value)}
              placeholder={`Your ${lead?.destination || "Himalayan trek"} enquiry with Trip On Himalaya`}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Message
            <textarea
              value={freeBody}
              onChange={(e) => setFreeBody(e.target.value)}
              rows={5}
              placeholder={`Hi ${lead?.customerName || "there"},\n\nThank you for reaching out about ${lead?.destination || "our treks"}...`}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>
      ) : (
        <>
          <label className="block text-xs font-medium text-slate-600">
            Template
            <select
              value={templateCode}
              onChange={(event) => {
                const next = templates.find((row) => row.code === event.target.value);
                setTemplateCode(event.target.value);
                setValues(defaultParamsFor(event.target.value, next?.expectedParams || 0, lead));
              }}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              {templates.length === 0 && <option value="">No templates</option>}
              {templates.map((row) => (
                <option key={row.code} value={row.code}>
                  {row.label} · {row.expectedParams} value{row.expectedParams === 1 ? "" : "s"}
                  {row.category ? ` (${row.category})` : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            {values.map((value, index) => (
              <label key={index} className="block text-xs font-medium text-slate-600">
                Value {index + 1}
                <input
                  value={value}
                  onChange={(event) =>
                    setValues(values.map((item, i) => (i === index ? event.target.value : item)))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </label>
            ))}
          </div>

          {channel === "EMAIL" && (previewSubject || previewBody) && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-700">Live preview</div>
              {previewSubject && <div className="mt-1 font-medium text-slate-900">Subject: {previewSubject}</div>}
              {previewBody && <div className="mt-1 whitespace-pre-wrap text-slate-600">{previewBody}</div>}
            </div>
          )}
        </>
      )}

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {notice && <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}

      <button
        type="button"
        disabled={!lead || busy || (emailMode === "TEMPLATE" && !chosen)}
        onClick={() => void send()}
        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
      >
        {busy ? "Sending…" : channel === "WHATSAPP" ? "Send WhatsApp Template" : "Send Email"}
      </button>
    </div>
  );
}
