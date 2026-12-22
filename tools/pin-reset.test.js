const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pin = require("../pin-reset.js");

const root = path.join(__dirname, "..");
const desk = { id: "demo-fd", name: "Jordan Lee", role: "Front Desk", hotel: "MSPWE", active: true };
const gm = { id: "demo-gm", name: "Avery Cole", role: "GM", hotel: "MSPWE", active: true };
const other = { id: "demo-other", name: "Kim Nguyen", role: "Front Desk", hotel: "MSPAM", active: true };
const corp = { id: "demo-corp", name: "Alex Rivera", role: "Above Property", hotel: null, active: true };

test("a request does not change a PIN and stays quiet when repeated", () => {
  pin.resetDemo();
  assert.deepEqual(pin.emailResetHook(), { offered: false, channel: "staff_contacts.email" });
  assert.equal(pin.targetHotel(desk, "MSPWE"), "MSPWE");
  assert.equal(pin.targetHotel(other, "MSPWE"), "");
  assert.equal(pin.targetHotel(corp, "MSPWE"), "CORP");
  assert.equal(pin.targetHotel(desk, "CORP"), "");
  const first = pin.submitDemo({ user: desk, picked: "MSPWE", now: 1_700_000_000_000 });
  const again = pin.submitDemo({ user: desk, picked: "MSPWE", now: 1_700_000_000_000 + 1000 });
  assert.deepEqual(first, { ok: true });
  assert.deepEqual(again, { ok: true });
  assert.equal(pin.confirmation("en"), pin.confirmation("en"));
  assert.match(pin.confirmation("es"), /PIN no cambia/);
  const missed = pin.submitDemo({ user: other, picked: "MSPWE", now: 1_700_000_000_000 });
  assert.deepEqual(missed, { ok: true });
  const html = pin.htmlFor(pin.submitDemo && [], {
    hotel: "MSPWE",
    lang: "en",
    canReset: function (row) { return row.userId === "demo-fd"; }
  });
  assert.equal(html, "");
});

test("the briefing shows Reset PIN once and never the code", () => {
  pin.resetDemo();
  pin.submitDemo({ user: desk, picked: "MSPWE", now: Date.now() });
  pin.submitDemo({ user: corp, picked: "CORP", now: Date.now() });
  const rows = [
    { id: "demo-req-0", hotel: "MSPWE", userId: "demo-fd", name: "Jordan Lee", role: "Front Desk", createdAt: Date.now(), ack: null },
    { id: "demo-req-1", hotel: "CORP", userId: "demo-corp", name: "Alex Rivera", role: "Above Property", createdAt: Date.now(), ack: null }
  ];
  const gmView = pin.htmlFor(rows, {
    hotel: "MSPWE",
    lang: "en",
    above: false,
    canReset: function (row) { return row.role === "Front Desk"; }
  });
  assert.match(gmView, /PIN reset requests/);
  assert.match(gmView, /Jordan Lee/);
  assert.match(gmView, /Reset PIN/);
  assert.equal(gmView.includes("Alex Rivera"), false);
  assert.equal(gmView.includes("908172"), false);
  const es = pin.htmlFor(rows, {
    hotel: "MSPWE",
    lang: "es",
    canReset: function (row) { return row.role === "Front Desk"; }
  });
  assert.match(es, /Solicitudes para restablecer el PIN/);
  assert.match(es, /Restablecer PIN/);
  const blocked = pin.htmlFor(rows, {
    hotel: "MSPWE",
    lang: "es",
    canReset: function () { return false; }
  });
  assert.match(blocked, /JR Corporativo/);
  const corpView = pin.htmlFor(rows, { hotel: "MSPWE", lang: "en", above: true, canReset: function () { return true; } });
  assert.match(corpView, /Alex Rivera/);
  pin.markReset("demo-fd", { by: "Avery Cole", at: new Date().toISOString(), pin: "908172" });
  const after = pin.htmlFor([
    { id: "demo-req-0", hotel: "MSPWE", userId: "demo-fd", name: "Jordan Lee", role: "Front Desk", createdAt: Date.now(), ack: { by: "Avery Cole", at: new Date().toISOString() } }
  ], { hotel: "MSPWE", lang: "en", canReset: function () { return true; } });
  assert.match(after, /Show acknowledged \(1\)/);
  assert.match(after, /PIN already reset/);
  assert.doesNotMatch(after, /hhq-ack-undo/);
  assert.doesNotMatch(after, /Reset PIN/);
  const afterEs = pin.htmlFor([
    { id: "demo-req-0", hotel: "MSPWE", userId: "demo-fd", name: "Jordan Lee", role: "Front Desk", createdAt: Date.now(), ack: { by: "Avery Cole", at: new Date().toISOString() } }
  ], { hotel: "MSPWE", lang: "es", canReset: function () { return true; } });
  assert.match(afterEs, /El PIN ya se restableció/);
  assert.match(afterEs, /Mostrar enterados \(1\)/);
  const logged = JSON.stringify(pin.logEntries());
  assert.equal(logged.includes("908172"), false);
  assert.match(logged, /Avery Cole/);
  assert.equal(Object.hasOwn(pin.logEntries()[0], "pin"), false);
});

test("rate limit stops a fourth request and a hotel flood", () => {
  const now = 1_700_000_000_000;
  const rows = [0, 1, 2].map(function (i) {
    return { userId: "demo-fd", hotel: "MSPWE", createdAt: now - i * 1000, ack: { at: now } };
  });
  assert.equal(pin.decide(rows, { userId: "demo-fd", hotel: "MSPWE" }, now).record, false);
  const flood = [];
  for (let i = 0; i < pin.LIMITS.perHotel; i++) flood.push({ userId: "u" + i, hotel: "MSPWE", createdAt: now, ack: null });
  assert.equal(pin.decide(flood, { userId: "new-person", hotel: "MSPWE" }, now).record, false);
  assert.equal(pin.decide([], { userId: "new-person", hotel: "MSPWE" }, now).record, true);
});

test("the migration logs the reset without a PIN and does not turn hotels on", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261215_pin_reset_and_contacts.sql"), "utf8");
  assert.match(sql, /perform private\.clear_pin_lock\(p_user\)/);
  assert.match(sql, /insert into private\.pin_reset_log \(actor_id, target_id, hotel_id\)/);
  assert.match(sql, /interval '24 hours'/);
  assert.match(sql, /v_day >= 3/);
  assert.match(sql, /v_hour >= 30/);
  assert.match(sql, /jsonb_build_object\('ok', true\)/);
  assert.match(sql, /revoke all on function public\.request_pin_reset\(uuid, text\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.request_pin_reset\(uuid, text\) to service_role/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /hotel_features/);
  assert.doesNotMatch(sql, /parking_settings/);
  const log = sql.slice(sql.indexOf("create table if not exists private.pin_reset_log"), sql.indexOf("comment on table private.pin_reset_log"));
  assert.equal(/pin\s+text/i.test(log), false);
  assert.match(sql, /The PIN value is not a column/);
});

test("forgot PIN is a pin-auth action that does not send mail", () => {
  const fn = fs.readFileSync(path.join(root, "supabase/functions/pin-auth/index.ts"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const start = fn.indexOf('action === "forgot"');
  const slice = fn.slice(start, fn.indexOf("return json(400", start));
  assert.match(slice, /request_pin_reset/);
  assert.match(slice, /ok: true/);
  assert.equal(slice.includes("sales-lead"), false);
  assert.equal(slice.includes("recover"), false);
  assert.equal(slice.includes("console."), false);
  assert.match(html, /Forgot PIN\?/);
  assert.match(html, /action:"forgot"/);
  assert.match(html, /¿Olvidaste tu PIN\?/);
  assert.match(html, /src="pin-reset\.js"/);
  assert.ok(html.indexOf('src="pin-reset.js"') < html.indexOf('src="daily-briefing.js"'));
  assert.equal(html.includes("908172"), false);
});
