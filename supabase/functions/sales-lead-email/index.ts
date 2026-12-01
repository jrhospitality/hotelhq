// HotelHQ: email a saved sales lead to that hotel's sales manager.
//
// The app inserts the lead first. This function sends mail. If sending
// fails, it marks the row failed and the screen says "Email not sent".
// The lead is never deleted here.
//
// After that attempt, an MSPWE lead is appended to the Google Sheet tab
// Leads. A Lead ID already in column A is left alone. Other hotels are not
// written to the sheet. A sheet failure does not change email_status and
// does not send the message again.
//
// Mail goes out through Gmail SMTP (smtp.gmail.com, port 465, TLS) with
// denomailer. Jay sets these Supabase Edge Function secrets. Do not commit
// the values. Dashboard → Edge Functions → Secrets, or:
//   supabase secrets set NAME=value
//
//   HOTELHQ_GMAIL_USER          Mailbox login. This is also the From address.
//   HOTELHQ_GMAIL_APP_PASSWORD  Google app password for that mailbox.
//                               It is not the normal mailbox password.
//   HOTELHQ_GOOGLE_SERVICE_ACCOUNT_JSON
//                               Service-account JSON for the sheet. Share
//                               that account as an editor. Never commit it.
//
// Recipients are public.sales_lead_routes.emails for the lead's hotel.
// Do not put a real address or a password in this public repo.
// The spreadsheet id lives in sheet-row.mjs.
//
// Supabase already provides SUPABASE_URL plus either SUPABASE_SECRET_KEYS and
// SUPABASE_PUBLISHABLE_KEYS, or the legacy SUPABASE_SERVICE_ROLE_KEY and
// SUPABASE_ANON_KEY. Jay does not paste those into the repo.
//
// Deploy with JWT verification left on (the platform default):
//   supabase functions deploy sales-lead-email
//
// Subject shape: New sales lead - <hotel code> - <contact first last>

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import {
  leadSheetValues,
  sheetAppendUrl,
  sheetHasLead,
  sheetHotel,
  sheetReadUrl
} from "./sheet-row.mjs";

const HOTEL_NAME: Record<string, string> = {
  MSPWE: "MSPWE · HIE&S Golden Valley",
  MSPAM: "MSPAM · Hampton Inn & Suites MSP Airport/MOA",
  MSPMS: "MSPMS · SpringHill Suites MSP Airport/MOA"
};

const NEED_ES: Record<string, string> = {
  "Local Negotiated Rate": "Tarifa negociada local",
  "Group Block": "Bloqueo de grupo",
  "Meeting Space": "Salón de reuniones",
  Other: "Otro"
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    }
  });
}

function namedKey(raw: string | undefined, legacy: string | undefined): string {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && parsed.default) return parsed.default;
    } catch (_e) {
      /* use the legacy variable */
    }
  }
  return legacy || "";
}

function esc(value: unknown): string {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => {
    if (c === "&") return "&amp;";
    if (c === "<") return "&lt;";
    if (c === ">") return "&gt;";
    if (c === '"') return "&quot;";
    return "&#39;";
  });
}

function oneLine(value: unknown): string {
  return String(value == null ? "" : value).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

function isEmail(value: string): boolean {
  return value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function subjectLine(hotel: string, contact: string): string {
  return `New sales lead - ${hotel} - ${contact}`;
}

function needLabel(need: string): string {
  const es = NEED_ES[need];
  return es ? `${need} (${es})` : need;
}

function rowsFor(lead: Record<string, unknown>): Array<[string, string]> {
  const needs = Array.isArray(lead.needs) ? lead.needs.map((n) => needLabel(String(n))) : [];
  if (lead.needs_other) needs.push(String(lead.needs_other));
  const dates = [lead.group_start, lead.group_end].filter(Boolean).join(" → ");
  const hotel = String(lead.hotel || "");
  return [
    ["Property / Propiedad", HOTEL_NAME[hotel] || hotel],
    ["Filed by / Lo anotó", String(lead.created_by_name || "")],
    ["Contact / Contacto", `${lead.contact_first || ""} ${lead.contact_last || ""}`.trim()],
    ["Phone / Teléfono", String(lead.contact_phone || "—")],
    ["Email / Correo", String(lead.contact_email || "—")],
    ["Needs / Necesita", needs.join(", ") || "—"],
    ["Group dates / Fechas del grupo", dates || "—"],
    ["Notes / Notas", String(lead.notes || "—")],
    ["Status / Estado", "New"]
  ];
}

function htmlBody(lead: Record<string, unknown>): string {
  const body = rowsFor(lead).map(([label, value]) => {
    return `<tr><th align="left" style="padding:8px 10px;border:1px solid #d5dbe3;background:#eef3fa;vertical-align:top">${esc(label)}</th><td style="padding:8px 10px;border:1px solid #d5dbe3;vertical-align:top">${esc(value)}</td></tr>`;
  }).join("");
  return `<div style="font-family:Segoe UI,Roboto,sans-serif;color:#1d2433"><p style="font-size:16px">New sales lead</p><table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:560px">${body}</table></div>`;
}

function textBody(lead: Record<string, unknown>): string {
  return rowsFor(lead).map(([label, value]) => `${label}: ${oneLine(value)}`).join("\n");
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemPkcs8(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function readServiceAccount(): { client_email: string; private_key: string } | null {
  const raw = (Deno.env.get("HOTELHQ_GOOGLE_SERVICE_ACCOUNT_JSON") || "").trim();
  if (!raw) return null;
  let text = raw;
  if (!text.startsWith("{")) {
    try {
      text = atob(text.replace(/\s+/g, ""));
    } catch (_e) {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(text) as { client_email?: unknown; private_key?: unknown };
    const email = oneLine(parsed.client_email);
    let key = String(parsed.private_key || "");
    if (key.includes("\\n")) key = key.replace(/\\n/g, "\n");
    if (!email || !key.includes("BEGIN PRIVATE KEY")) return null;
    return { client_email: email, private_key: key };
  } catch (_e) {
    return null;
  }
}

async function googleAccessToken(creds: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64url(new TextEncoder().encode(JSON.stringify({
    iss: creds.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));
  const unsigned = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemPkcs8(creds.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${b64url(new Uint8Array(sig))}`
    })
  });
  if (!res.ok) throw new Error("google_token");
  const data = await res.json();
  if (!data || typeof data.access_token !== "string" || !data.access_token) throw new Error("google_token");
  return data.access_token;
}

async function sheetsFetch(token: string, url: string, body?: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body
  });
  if (!res.ok) throw new Error("sheets");
  const text = await res.text();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

async function appendMspweLead(lead: Record<string, unknown>, emailStatus: string): Promise<string> {
  if (!sheetHotel(oneLine(lead.hotel))) return "skipped";
  const creds = readServiceAccount();
  if (!creds) return "no_credentials";
  const token = await googleAccessToken(creds);
  const listed = await sheetsFetch(token, sheetReadUrl());
  const values = Array.isArray(listed.values) ? listed.values : [];
  const column = values.map((row) => Array.isArray(row) ? row[0] : row);
  if (sheetHasLead(column, lead.id)) return "exists";
  await sheetsFetch(token, sheetAppendUrl(), JSON.stringify({ values: [leadSheetValues(lead, emailStatus)] }));
  return "appended";
}

Deno.serve(async (req) => {
  // 204 must not carry a body. Response throws if JSON is passed with status 204.
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      }
    });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const secret = namedKey(Deno.env.get("SUPABASE_SECRET_KEYS"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const publishable = namedKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"), Deno.env.get("SUPABASE_ANON_KEY"));
  if (!url || !secret || !publishable) return json({ ok: true, email: "not_sent", reason: "config" });

  const authHeader = req.headers.get("Authorization") || "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "sign_in" }, 401);

  let body: { id?: unknown; retry?: unknown } = {};
  try {
    body = await req.json();
  } catch (_e) {
    return json({ error: "id" }, 400);
  }
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: "id" }, 400);

  const userClient = createClient(url, publishable, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(jwt);
  if (userErr || !userData.user) return json({ error: "sign_in" }, 401);

  const { data: visible, error: seeErr } = await userClient.from("sales_leads").select("id").eq("id", id).maybeSingle();
  if (seeErr || !visible) return json({ error: "not_found" }, 404);

  const admin = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const claimStates = body.retry ? ["pending", "failed", "sending"] : ["pending", "failed"];
  const { data: claimed, error: claimErr } = await admin
    .from("sales_leads")
    .update({ email_status: "sending", email_error: null })
    .eq("id", id)
    .in("email_status", claimStates)
    .select("*")
    .maybeSingle();
  if (claimErr) return json({ ok: true, email: "not_sent", reason: "config" });
  if (!claimed) {
    const { data: current } = await admin.from("sales_leads").select("email_status").eq("id", id).maybeSingle();
    if (current && current.email_status === "sent") return json({ ok: true, email: "sent" });
    return json({ ok: true, email: "not_sent", reason: "busy" });
  }

  const lead = claimed as Record<string, unknown>;
  const hotel = oneLine(lead.hotel);
  const contact = oneLine(`${lead.contact_first || ""} ${lead.contact_last || ""}`);
  const subject = subjectLine(hotel, contact);
  let reason = "";
  let sent = false;
  const from = oneLine(Deno.env.get("HOTELHQ_GMAIL_USER") || "");
  const password = (Deno.env.get("HOTELHQ_GMAIL_APP_PASSWORD") || "").replace(/[\r\n]/g, "").trim();
  const { data: route } = await admin.from("sales_lead_routes").select("emails").eq("hotel", hotel).maybeSingle();
  const to = ((route && route.emails) || []).map((item: unknown) => oneLine(item).toLowerCase()).filter(isEmail);

  try {
    if (!isEmail(from)) reason = "no_from";
    else if (!password) reason = "no_password";
    else if (!to.length) reason = "no_route";
    else {
      const client = new SMTPClient({
        connection: {
          hostname: "smtp.gmail.com",
          port: 465,
          tls: true,
          auth: {
            username: from,
            password
          }
        }
      });
      try {
        await client.send({
          from,
          to,
          subject,
          content: textBody(lead),
          html: htmlBody(lead)
        });
        sent = true;
      } finally {
        try {
          await client.close();
        } catch (_close) {
          /* The send result is what gets stored. */
        }
      }
    }
  } catch (_e) {
    reason = "provider";
  }

  const { error: markErr } = await admin.from("sales_leads").update({
    email_status: sent ? "sent" : "failed",
    email_error: sent ? null : (reason || "provider"),
    emailed_at: sent ? new Date().toISOString() : null
  }).eq("id", id);
  let sheet = "skipped";
  try {
    sheet = await appendMspweLead(lead, sent ? "sent" : "failed");
  } catch (_sheet) {
    sheet = "error";
  }
  if (markErr && sent) return json({ ok: true, email: "sent", sheet });
  return json({ ok: true, email: sent ? "sent" : "not_sent", reason: sent ? "" : (reason || "provider"), sheet });
});
