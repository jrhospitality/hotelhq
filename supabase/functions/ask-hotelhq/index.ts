// Ask HotelHQ. Answers only by quoting the how-to guides in help-guides.js
// and an FAQ that starts empty. It does not read guest data, P&L, labor,
// reservations, staff names, or PINs, and it does not log the question.
//
// The model key stays in Supabase. Do not commit it, and do not put it in
// client JavaScript. Set it with the Supabase CLI or Dashboard → Edge
// Functions → Secrets:
//   supabase secrets set HOTELHQ_ASK_API_KEY=...
// Optional model name (default gpt-4o-mini). This is not a key:
//   supabase secrets set HOTELHQ_ASK_MODEL=gpt-4o-mini
//
// Deploy with JWT verification off. Ask is on the sign-in screen, and the
// site key may not be a user JWT. This function does not use the service
// role and does not query the database.
//   supabase functions deploy ask-hotelhq --no-verify-jwt
//
// If HOTELHQ_ASK_API_KEY is missing, this returns {"error":"config"} and the
// app keeps the on-device quote from help-guides.js.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { corpus } from "./corpus.mjs";
import { handleAsk } from "./logic.mjs";

Deno.serve((req: Request) => handleAsk(req, {
  corpus,
  apiKey: Deno.env.get("HOTELHQ_ASK_API_KEY") || "",
  model: Deno.env.get("HOTELHQ_ASK_MODEL") || "",
  fetchImpl: fetch
}));
