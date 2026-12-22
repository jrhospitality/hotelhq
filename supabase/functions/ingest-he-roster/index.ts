// Hotel Effectiveness roster ingest for staff sync.
// JWT verification stays off so a box can use HOTELHQ_HE_ROSTER_TOKEN.
// The service role stays in the function environment. Do not commit the token.
// This function does not write back to Hotel Effectiveness and does not
// create staff accounts. The daily database job does that after a roster lands.
//
//   supabase functions deploy ingest-he-roster --no-verify-jwt
//   supabase secrets set HOTELHQ_HE_ROSTER_TOKEN=...

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_BODY = 400000;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sameToken(got: string, expect: string) {
  if (!got || !expect || got.length !== expect.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expect.charCodeAt(i);
  return diff === 0;
}

function bearer(req: Request) {
  const header = req.headers.get("authorization") || "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method" });
  const token = Deno.env.get("HOTELHQ_HE_ROSTER_TOKEN") || "";
  const url = Deno.env.get("SUPABASE_URL") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!token || !url || !service) return json(500, { error: "config" });
  if (!sameToken(bearer(req), token)) return json(401, { error: "auth" });

  let text = "";
  try {
    text = await req.text();
  } catch (_e) {
    return json(400, { error: "body" });
  }
  if (text.length > MAX_BODY) return json(400, { error: "body" });
  let payload: Record<string, unknown> = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch (_e) {
    return json(400, { error: "body" });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json(400, { error: "body" });

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const saved = await db.rpc("ingest_he_roster", { p: payload });
  if (saved.error) {
    const message = String(saved.error.message || "");
    const safe = /not allowed|unknown hotel|hotel not enabled|property id|body|too many rows|refusing|roster/.test(message)
      ? message
      : "rejected";
    return json(400, { error: safe });
  }
  return json(200, saved.data || { ok: true });
});
