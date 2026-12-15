const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");
const duty = require("../duty.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const DAY = "2026-06-15";

function at(date, time) {
  return duty.wallToUtc(date, time);
}
function shift(start, end, date) {
  return { date: date || DAY, start: start, end: end, published: true };
}

test("a published shift turns on at open and off 30 minutes after it ends", () => {
  const shifts = [shift("07:00", "15:00")];
  const during = at(DAY, "10:00");
  const opened = duty.openApp(duty.blank(), shifts, during);
  assert.equal(opened.turnedOn, true);
  assert.equal(opened.row.status, "on");
  assert.equal(opened.scheduledNow, true);
  assert.equal(opened.suggest, false);

  const still = duty.expire(opened.row, shifts, at(DAY, "15:29"));
  assert.equal(still.row.status, "on");
  assert.equal(still.notify, null);

  const ended = duty.expire(opened.row, shifts, at(DAY, "15:30"));
  assert.equal(ended.row.status, "off");
  assert.equal(ended.row.offReason, "shift_end");
  assert.equal(ended.notify, "shift_end");
  assert.equal(ended.row.offAt, at(DAY, "15:30").toISOString());
});

test("a manual off during the shift is a suggestion, not a silent flip", () => {
  const shifts = [shift("07:00", "15:00")];
  const mid = at(DAY, "09:00");
  const off = duty.manualSet(duty.blank(), shifts, mid, "off");
  const again = duty.openApp(off, shifts, at(DAY, "11:00"));
  assert.equal(again.row.status, "off");
  assert.equal(again.suggest, true);
  assert.equal(again.turnedOn, false);
  const nextDay = duty.openApp(off, [shift("07:00", "15:00", "2026-06-16")], at("2026-06-16", "08:00"));
  assert.equal(nextDay.turnedOn, true);
  assert.equal(nextDay.row.status, "on");
});

test("stay on keeps them past that shift end, and 16 hours applies only with no schedule", () => {
  const shifts = [shift("07:00", "15:00")];
  const opened = duty.openApp(duty.blank(), shifts, at(DAY, "07:00"));
  const after = duty.expire(opened.row, shifts, at(DAY, "15:40"));
  assert.equal(after.notify, "shift_end");
  const stayed = duty.stay(after.row, shifts, at(DAY, "15:45"));
  assert.equal(stayed.status, "on");
  assert.equal(stayed.stayOn, true);
  const later = duty.expire(stayed, shifts, at(DAY, "18:00"));
  assert.equal(later.row.status, "on");
  assert.equal(later.notify, null);

  const long = [shift("07:00", "01:00")];
  const longOn = duty.openApp(duty.blank(), long, at(DAY, "07:00"));
  const seventeen = new Date(at(DAY, "07:00").getTime() + 17 * 60 * 60 * 1000);
  assert.equal(duty.expire(longOn.row, long, seventeen).row.status, "on");

  const bare = duty.manualSet(duty.blank(), [], at(DAY, "07:00"), "on");
  const almost = new Date(at(DAY, "07:00").getTime() + duty.MAX_MS - 60000);
  const cap = new Date(at(DAY, "07:00").getTime() + duty.MAX_MS);
  assert.equal(duty.expire(bare, [], almost).row.status, "on");
  const capped = duty.expire(bare, [], cap);
  assert.equal(capped.row.status, "off");
  assert.equal(capped.row.offReason, "max_hours");
  assert.equal(capped.notify, null);
  assert.equal(duty.expire(bare, [{ date: DAY, start: "07:00", end: "15:00", published: false }], cap).row.offReason, "max_hours");
});

test("an overnight shift uses Chicago time and ends the next morning", () => {
  const shifts = [shift("23:00", "07:00")];
  const during = duty.openApp(duty.blank(), shifts, at("2026-06-16", "01:00"));
  assert.equal(during.row.status, "on");
  assert.equal(duty.expire(during.row, shifts, at("2026-06-16", "07:20")).row.status, "on");
  const off = duty.expire(during.row, shifts, at("2026-06-16", "07:30"));
  assert.equal(off.row.status, "off");
  assert.equal(off.row.offReason, "shift_end");
});

test("push reaches on-duty staff, always-on managers, and the shift-ended notice", () => {
  const on = { status: "on", alwaysNotify: false };
  const off = { status: "off", alwaysNotify: false };
  const always = { status: "off", alwaysNotify: true };
  assert.equal(duty.allowPush({ role: "maintenance" }, on, "work_order.created"), true);
  assert.equal(duty.allowPush({ role: "maintenance" }, off, "work_order.created"), false);
  assert.equal(duty.allowPush({ role: "maintenance" }, null, "hk.rush_room"), false);
  assert.equal(duty.allowPush({ role: "gm" }, always, "sales_lead.created"), true);
  assert.equal(duty.allowPush({ role: "agm" }, always, "briefing_item"), true);
  assert.equal(duty.allowPush({ role: "above_property" }, always, "ops_guest_request"), false);
  assert.equal(duty.allowPush({ role: "housekeeper" }, off, "duty_shift_ended"), true);
});

test("the home switch is English and Spanish and does not send a push", () => {
  const en = duty.homeHtml({ lang: "en", status: "off", offReason: "shift_end", demo: true, manager: true, roster: [], canAlways: true });
  const es = duty.homeHtml({ lang: "es", status: "on", scheduledNow: true, demo: true, canAlways: false });
  assert.match(en, /id="dutyCard"/);
  assert.match(en, /id="dutyToggle"/);
  assert.match(en, /id="dutyStay"/);
  assert.match(en, /Your shift ended, you&#39;re now off duty/);
  assert.equal(duty.copy("en").ended, "Your shift ended, you're now off duty.");
  assert.match(en, /Stay on duty/);
  assert.match(en, /does not send push/);
  assert.match(en, /No one else is on duty/);
  assert.match(en, /Always notify me/);
  assert.match(es, /En turno según tu horario/);
  assert.match(es, /no envía notificaciones push/);
  assert.doesNotMatch(en + es, /pushManager|web-push|supabase\.co/);
  assert.equal(duty.copy("es").off, "Fuera de turno");
  assert.equal(duty.copy("en").on, "On duty");
});

test("the migration, sender, and service worker stay free of secrets", () => {
  const sql = read("supabase/migrations/20261215_staff_duty.sql");
  const push = read("supabase/functions/send-push/index.ts");
  const sw = read("sw.js");
  const html = read("index.html");
  const home = read("home-focus.js");
  assert.match(sql, /interval '30 minutes'/);
  assert.match(sql, /interval '16 hours'/);
  assert.match(sql, /America\/Chicago/);
  assert.match(sql, /duty_shift_ended/);
  assert.match(sql, /staff-duty-sweep/);
  assert.match(sql, /private\.call_send_push/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /auth\.uid\(\)/);
  assert.doesNotMatch(sql, /user_metadata/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.match(sql, /Do not deploy pin-auth or sales-lead-email/);
  assert.doesNotMatch(sql, /functions\/pin-auth|functions\/sales-lead-email/);
  assert.doesNotMatch(sql, /eyJ[A-Za-z0-9_-]{20,}/);
  assert.match(push, /function limitDuty/);
  assert.match(push, /duty_shift_ended/);
  assert.match(push, /Your shift ended, you're now off duty/);
  assert.match(push, /Tu turno terminó y ahora estás fuera de turno/);
  assert.match(push, /Stay on duty/);
  assert.match(push, /Seguir de turno/);
  assert.match(push, /sales_lead\.created/);
  assert.match(push, /briefing_item/);
  assert.match(push, /meeting_day/);
  assert.match(push, /Deno\.env\.get\("VAPID_PUBLIC_KEY"\)/);
  assert.match(push, /Deno\.env\.get\("VAPID_PRIVATE_KEY"\)/);
  assert.match(push, /https:\/\/jrhospitality\.github\.io\/hotelhq\//);
  assert.doesNotMatch(push, /BEGIN |eyJ[A-Za-z0-9_-]{20,}/);
  assert.equal(push.includes('n.event === "checklist_overdue"'), false);
  assert.match(sw, /action: "stay"/);
  assert.match(sw, /Seguir de turno/);
  assert.match(sw, /\.\/duty\.js/);
  assert.match(html, /function vapidPublicKey\(/);
  assert.match(html, /Push is not configured on this site yet/);
  assert.match(html, /Las notificaciones push todavía no están configuradas/);
  assert.ok(html.indexOf('src="duty.js"') < html.indexOf('src="home-focus.js"'));
  assert.doesNotMatch(html, /const VAPID_PUBLIC_KEY\s*=\s*"/);
  assert.match(home, /el\.id === "dutyCard"/);
  assert.match(read("config.js"), /vapidPublicKey: ""/);
  assert.match(read("README.md"), /npx web-push generate-vapid-keys/);
  assert.match(read("README.md"), /supabase functions deploy send-push --no-verify-jwt/);
  assert.match(read("README.md"), /iOS 16\.4/);
});
