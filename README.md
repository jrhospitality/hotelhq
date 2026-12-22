HotelHQ — JR Hospitality staff portal

The site is [https://jrhospitality.github.io/hotelhq/](https://jrhospitality.github.io/hotelhq/).

GitHub Pages writes `config.js` on deploy from the `SUPABASE_PUBLISHABLE_KEY` repository secret and sets `mode` to `live`. If that secret is missing or is not a publishable key, the workflow fails and does not publish demo mode at the root. The key is not stored in git. See `config.js` and `supabase/seed/corporate_account.sql`.

The same build stays available at [https://jrhospitality.github.io/hotelhq/demo/](https://jrhospitality.github.io/hotelhq/demo/) with `mode` `demo`, an empty key, and no network calls. That page uses example names and example PINs and cannot see real staff or hotel data.

Live sign-in uses Supabase Auth. Typing a name searches active staff at the chosen hotel (plus JR Corporate) and returns at most eight matches after two letters. A preferred name saved by a GM matches too. The full directory loads only after sign-in. The PIN is the password. When `pin_reset_required` is true, the next sign-in has to set a new PIN before the app opens.

PINs that were shipped in the public website are in git history. Do not reuse them.

A live sign-in stays on that device until the person taps Sign out. The Supabase session is stored in localStorage and mirrored to IndexedDB, and the access token is refreshed when HotelHQ opens or comes back to the screen. A failed network refresh does not sign them out. Thirty days without opening the app signs that device out. Sign out clears only this device.

On a wide desktop (1024px and up, the shared front-desk layout) a published `schedule_shifts` row signs the person out 30 minutes after that shift ends. `SHIFT_GRACE_MS` in `session-keep.js` is that wait. A phone or tablet shows “Your shift ended. Still working?” with Stay signed in and Sign out, and does not sign them out on its own. No published shift for that day stays signed in, including a manager or above-property account with no row. Labor-plan hours are not a clock-out. Signing in again after the shift already ended stays signed in. Shift times use the device clock. Demo mode does not use this.

This repo does not change the Supabase Auth dashboard or deploy `pin-auth`. Check those settings separately before relying on the long session.

Sales-lead mail is sent by the `sales-lead-email` Edge Function over Gmail SMTP (`smtp.gmail.com`, port 465, TLS). Recipients come from `public.sales_lead_routes.emails` for that lead's hotel. Set these Edge Function secrets in Supabase and do not commit them:

- `HOTELHQ_GMAIL_USER` — mailbox login, and the From address
- `HOTELHQ_GMAIL_APP_PASSWORD` — Google app password for that mailbox

After the email attempt, a saved MSPWE lead is appended to the Google Sheet tab `Leads`. The function reads column A and skips a Lead ID that is already there. Hampton (`MSPAM`) and SpringHill (`MSPMS`) are not written to that sheet. If the sheet call fails, `email_status` stays whatever the mail attempt stored, and the function does not send the message again. Set this secret the same way, and do not commit the JSON:

- `HOTELHQ_GOOGLE_SERVICE_ACCOUNT_JSON` — Google service-account key JSON. Share the spreadsheet with that account as an editor.

The spreadsheet id is in `supabase/functions/sales-lead-email/sheet-row.mjs`. GitHub Pages does not deploy Edge Functions. Deploy this function separately, with JWT verification left on:

```
supabase functions deploy sales-lead-email
```

Supabase also injects `SUPABASE_URL` and the service-role key. Those stay out of git too.

Ask HotelHQ still answers from `help-guides.js` on the device, in English or Spanish. Demo mode never calls out. On the live site the button may also call the `ask-hotelhq` Edge Function, which may quote only those guides plus an FAQ that starts empty. The function does not read guest data, P&L, labor, reservations, staff names, or PINs, and it does not log the question. If the function is missing, has no key, fails, or times out, the button keeps the on-device quote. `supabase/functions/ask-hotelhq/corpus.mjs` is that guide text for the function. When a guide section changes, update the corpus so it matches `help-guides.js`.

Set the model key in Supabase, not in this repo and not in the browser script. Dashboard → Edge Functions → Secrets, or:

```
supabase secrets set HOTELHQ_ASK_API_KEY=...
```

Do not paste a real key into that command in a file that gets committed. Supabase injects the value into the function. `HOTELHQ_ASK_MODEL` is optional and defaults to `gpt-4o-mini`. Deploy with JWT verification off, because Ask is available before sign-in and this function does not query the database:

```
supabase functions deploy ask-hotelhq --no-verify-jwt
```

On duty / off duty is on Home for each signed-in person, in English and Spanish. Opening the app during a published shift turns them on. About 30 minutes after that shift ends they go off and get one push, "Your shift ended, you're now off duty," with Stay on duty. With no published shift, on duty lasts at most 16 hours. Pushes for alerts already stored in `notifications` go only to people who are on duty. A GM or AGM can choose Always notify me. Demo mode shows the switch and does not send a push.

The sender is the existing `send-push` Edge Function. It reads VAPID keys from Supabase secrets, not from this repo. Generate a key pair on your own machine and do not commit the output:

```
npx web-push generate-vapid-keys
```

Then, still without committing the values:

```
supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:admin@jrhospitality.com
```

Put only the public key in the GitHub Actions secret `VAPID_PUBLIC_KEY`. The Pages workflow writes it into the live `config.js` as `vapidPublicKey`. The demo config keeps that field empty. Apply `supabase/migrations/20261215_staff_duty.sql` once. That file adds the duty table, the 5-minute sweep, and the insert trigger that calls `private.call_send_push`. Do not apply it from the app. Deploy the function with JWT verification off, because the database calls it, and do not deploy `pin-auth` or `sales-lead-email` as part of this:

```
supabase functions deploy send-push --no-verify-jwt
```

iPhone push needs the Home Screen app and iOS 16.4 or newer. Android Chrome can prompt in the browser or in the installed app. Until the public key is in the live config, the On duty switch still works and push stays off.

## Staff sync

HotelHQ does not yet store a Hotel Effectiveness employee list. `time_punches` and `punch_snapshots` are empty, and the morning labor ingest keeps hours, not a roster. `supabase/migrations/20261222_staff_sync.sql` adds the roster tables, the daily job, and the GM note. Apply that file only after review. This repository change does not apply it.

After the migration is applied, a box can post the employee list:

```
HOTELHQ_HE_ROSTER_TOKEN=... node tools/parse-he-roster.js --hotel MSPWE --roster roster.csv --schedule schedule.csv --punches punches.csv --post
```

Deploy the ingest function separately, with JWT verification off:

```
supabase functions deploy ingest-he-roster --no-verify-jwt
```

Set `HOTELHQ_HE_ROSTER_TOKEN` in Supabase, not in git. The daily job `staff-sync` runs at 12:15 UTC. It deactivates a hotel profile only when a fresh roster is loaded and the name match is unique. It does not deactivate JR Corporate, a GM, or an AGM. A long gap on the schedule or punches is flagged for the GM. JR Corporate can reactivate an account from Team. New accounts get a random temporary PIN that is not written on the GM note; the GM uses Reset PIN to show a code once. The job does not send email or push.
