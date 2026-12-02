const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const banners = require("../staff-banners.js");
const hhq = require("../permissions.js");

const root = path.join(__dirname, "..");
const staff = [
  { id: "ex-gm", user_id: "ex-gm", name: "Avery Cole (EX)", role: "GM", hotel: "MSPWE", active: true },
  { id: "ex-fd", user_id: "ex-fd", name: "Jordan Lee (EX)", role: "Front Desk", hotel: "MSPWE", active: true },
  { id: "ex-hk", user_id: "ex-hk", name: "Grace Patel (EX)", role: "Housekeeping", hotel: "MSPWE", active: true },
  { id: "ex-hkr", user_id: "ex-hkr", name: "Sam Reyes (EX)", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-mt", user_id: "ex-mt", name: "Luis Ortega (EX)", role: "Maintenance", hotel: "MSPWE", active: true },
  { id: "ex-ba", user_id: "ex-ba", name: "Joy Adams (EX)", role: "Breakfast Attendant", hotel: "MSPWE", active: true },
  { id: "ex-am", user_id: "ex-am", name: "Kim Nguyen (EX)", role: "Front Desk", hotel: "MSPAM", active: true }
];

function banner(extra) {
  return Object.assign({
    id: 1,
    hotel: "MSPWE",
    message_en: "Huddle at 3 PM. (EXAMPLE)",
    message_es: "Reunión a las 3 PM. (EJEMPLO)",
    audience_all: false,
    audience_roles: [],
    audience_user_ids: [],
    priority: "normal",
    expires_on: "2026-12-31"
  }, extra || {});
}

test("all staff, roles, people, and combinations target a unique union", () => {
  const all = banners.audienceOf(staff, banner({ audience_all: true }));
  assert.deepEqual(all.map((row) => row.id).sort(), ["ex-ba", "ex-fd", "ex-gm", "ex-hk", "ex-hkr", "ex-mt"]);
  const desk = banners.audienceOf(staff, banner({ audience_roles: ["front_desk"] }));
  assert.deepEqual(desk.map((row) => row.id), ["ex-fd"]);
  const hk = banners.audienceOf(staff, banner({ audience_roles: ["housekeeping"] }));
  assert.deepEqual(hk.map((row) => row.id).sort(), ["ex-hk", "ex-hkr"]);
  const people = banners.audienceOf(staff, banner({ audience_user_ids: ["ex-mt", "ex-ba"] }));
  assert.deepEqual(people.map((row) => row.id).sort(), ["ex-ba", "ex-mt"]);
  const mixed = banners.audienceOf(staff, banner({
    audience_roles: ["front_desk"],
    audience_user_ids: ["ex-mt", "ex-fd"]
  }));
  assert.deepEqual(mixed.map((row) => row.id).sort(), ["ex-fd", "ex-mt"]);
  assert.equal(banners.isTargeted(staff[6], banner({ audience_all: true })), false);
  assert.equal(banners.isTargeted(staff[2], banner({ audience_roles: ["front_desk"] })), false);
});

test("ack counts include only the chosen people and hide acknowledged banners", () => {
  const row = banner({ audience_roles: ["housekeeping"], audience_user_ids: ["ex-fd"] });
  const acks = [{ banner_id: 1, user_id: "ex-hk", hotel: "MSPWE" }];
  const stats = banners.ackStats(row, staff, acks);
  assert.equal(stats.total, 3);
  assert.equal(stats.acknowledged, 1);
  assert.deepEqual(stats.pending.map((person) => person.id).sort(), ["ex-fd", "ex-hkr"]);
  const open = banners.visibleFor(staff[2], [row], acks, "2026-11-30");
  assert.equal(open.length, 0);
  const still = banners.visibleFor(staff[1], [row], acks, "2026-11-30");
  assert.equal(still.length, 1);
  const ended = banners.visibleFor(staff[1], [Object.assign({}, row, { ended_at: "2026-11-30T20:00:00Z" })], [], "2026-11-30");
  assert.equal(ended.length, 0);
  const expired = banners.visibleFor(staff[1], [Object.assign({}, row, { expires_on: "2026-11-29" })], [], "2026-11-30");
  assert.equal(expired.length, 0);
});

test("Spanish falls back to English and staff search filters the hotel list", () => {
  assert.equal(banners.messageFor(banner(), "es"), "Reunión a las 3 PM. (EJEMPLO)");
  assert.equal(banners.messageFor(banner({ message_es: "" }), "es"), "Huddle at 3 PM. (EXAMPLE)");
  assert.equal(banners.messageFor(banner({ message_es: "  " }), "es"), "Huddle at 3 PM. (EXAMPLE)");
  const hits = banners.searchStaff(banners.hotelStaff(staff, "MSPWE"), "jordan");
  assert.deepEqual(hits.map((row) => row.id), ["ex-fd"]);
  assert.equal(banners.searchStaff(staff, "zzz").length, 0);
  assert.equal(banners.draftValid({ message_en: "Hello", audience_all: true }), true);
  assert.equal(banners.draftValid({ message_en: "", audience_all: true }), false);
  assert.equal(banners.draftValid({ message_en: "Hello", audience_roles: [], audience_user_ids: [] }), false);
  assert.equal(banners.draftValid({ message_en: "Hello", audience_roles: ["front_desk"] }), true);
  assert.equal(banners.canManage("GM"), true);
  assert.equal(banners.canManage("AGM"), true);
  assert.equal(banners.canManage("JR Corporate"), true);
  assert.equal(banners.canManage("Front Desk"), false);
  assert.equal(hhq.can("GM", "banners.manage"), true);
  assert.equal(hhq.can("Front Desk", "banners.manage"), false);
});

test("urgent unacked banners sort first and labels stay bilingual", () => {
  const normal = banner({ id: 2, priority: "normal", created_at: "2026-11-30T18:00:00Z", audience_all: true });
  const urgent = banner({ id: 3, priority: "urgent", created_at: "2026-11-30T17:00:00Z", audience_all: true });
  const open = banners.visibleFor(staff[1], [normal, urgent], [], "2026-11-30");
  assert.deepEqual(open.map((row) => row.id), [3, 2]);
  assert.match(banners.audienceLabel(banner({ audience_all: true }), "es"), /Todo el personal/);
  assert.match(banners.audienceLabel(banner({ audience_roles: ["front_desk"], audience_user_ids: ["ex-mt"] }), "en"), /Front Desk/);
  assert.match(banners.audienceLabel(banner({ audience_roles: ["front_desk"], audience_user_ids: ["ex-mt"] }), "en"), /1 person/);
});

test("a live hotel with no rows does not show the example huddle", () => {
  const live = banners.rowsForView({ demo: false, live: [], hotel: "MSPWE", today: "2026-12-01" });
  assert.deepEqual(live, []);
  const storedElsewhere = banners.rowsForView({
    demo: false,
    live: [{ id: 9, hotel: "MSPAM", message_en: "Other hotel. (EXAMPLE)" }],
    hotel: "MSPWE",
    today: "2026-12-01"
  });
  assert.deepEqual(storedElsewhere, []);
  assert.equal(banners.demoUi({ mode: "live" }), false);
  assert.equal(banners.demoUi({ mode: "demo" }), true);
  const demo = banners.rowsForView({ demo: true, stored: [], hotel: "MSPWE", today: "2026-12-01" });
  assert.equal(demo.length, 1);
  assert.match(demo[0].message_en, /\(EXAMPLE\)/);
  assert.match(banners.emptyHtml("en"), /No team banners yet/);
  assert.doesNotMatch(banners.emptyHtml("en"), /EXAMPLE|huddle/i);
  assert.match(banners.emptyHtml("es"), /Aún no hay avisos del equipo/);
  const src = fs.readFileSync(path.join(root, "staff-banners.js"), "utf8");
  assert.match(src, /rowsForView\(\{ demo: false/);
  assert.doesNotMatch(src, /\.sb-row|\.sb-card|\.sb-page|class="sb-/);
  assert.match(src, /\.ban-msg\{[^}]*font-size:17px/);
  assert.match(src, /\.ban-msg\{[^}]*color:#1c2430/);
  assert.match(src, /#app:has\(\.ban-page\)>\.pgbar\.ux-sticky\{position:static/);
  assert.match(src, /#app \.ban-check input\[type=checkbox\],#app \.ban-check input\[type=radio\]\{width:22px/);
  assert.match(src, /getElementById\("naHome"\)/);
  assert.match(src, /getElementById\("hhqToday"\)/);
  assert.match(src, /today\.insertAdjacentHTML\("afterbegin"/);
});

test("migration is additive and the script loads before home-focus", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261130_staff_banners.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.staff_banners/);
  assert.match(sql, /create table if not exists public\.staff_banner_acks/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /private\.my_hotels\(\)/);
  assert.match(sql, /private\.my_role\(\)/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /private\.is_mgr_of/);
  assert.match(sql, /audience_user_ids/);
  assert.match(sql, /supabase_realtime/);
  assert.match(sql, /replica identity full/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const src = html.indexOf('src="staff-banners.js"');
  const focus = html.indexOf('src="home-focus.js"');
  assert.ok(src > 0 && focus > src);
  const home = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  assert.match(home, /StaffBanners\.homeHtml/);
  assert.ok(home.indexOf("StaffBanners.homeHtml") < home.indexOf("HHQFdBrief.homeHtml"));
  assert.match(home, /banToday\.insertAdjacentHTML\("afterbegin", banHtml\)/);
  assert.match(home, /var above = audit \+ brief/);
  assert.match(home, /todayBox\.insertAdjacentHTML\("beforebegin", above\)/);
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /staff-banners\.js/);
  const more = fs.readFileSync(path.join(root, "more-menu.js"), "utf8");
  assert.match(more, /banners/);
  const blob = sql + fs.readFileSync(path.join(root, "staff-banners.js"), "utf8");
  assert.doesNotMatch(blob, /@gmail/i);
  assert.doesNotMatch(blob, /\bSSN\b|\bpassport\b/i);
});
