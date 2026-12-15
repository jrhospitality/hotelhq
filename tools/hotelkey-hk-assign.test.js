const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dash = require("./hotelkey-hk-dashboard.js");
const hk = require("../hotelkey-hk-assign.js");
const fresh = require("../feed-freshness.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const staff = [
  { id: "ex-maria", name: "Maria Alvarez", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-sam", name: "Sam Reyes", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-grace", name: "Grace Patel", role: "Housekeeping", hotel: "MSPWE", active: true },
  { id: "ex-vale", name: "Valeria Pena Solis", preferred_name: "Vale", aliases: ["Vale Pena"], role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-jordan", name: "Jordan Lee", role: "Front Desk", hotel: "MSPWE", active: true },
  { id: "ex-rosa", name: "Rosa Vega", role: "Housekeeper", hotel: "MSPAM", active: true },
  { id: "ex-old", name: "Nina Shah", role: "Housekeeper", hotel: "MSPWE", active: false }
];

function assignment(room, id, name, service) {
  return {
    room: room,
    hotelkey_user_id: id,
    hotelkey_user_name: name,
    service_code: service || "CO",
    priority: "normal"
  };
}

test("exact, first and last, and Last, First link themselves; ambiguous and unknown wait", () => {
  const assignments = [
    assignment("101", "hk-ex-maria", "Alvarez, Maria"),
    assignment("102", "hk-ex-sam", "Sam Middle Reyes", "SO"),
    assignment("103", "hk-ex-vale", "Vale"),
    assignment("104", "hk-ex-twin-a", "Patel, Grace"),
    assignment("105", "hk-ex-twin-b", "Grace Patel"),
    assignment("106", "hk-ex-new", "Alex Front"),
    assignment("107", "hk-ex-jordan", "Lee, Jordan Jr")
  ];
  const plan = hk.planLinks(assignments, staff, [], "MSPWE");
  const auto = {};
  plan.auto.forEach((row) => { auto[row.hotelkey_user_id] = row; });
  assert.equal(auto["hk-ex-maria"].staff_id, "ex-maria");
  assert.equal(auto["hk-ex-maria"].kind, "exact");
  assert.equal(auto["hk-ex-sam"].staff_id, "ex-sam");
  assert.equal(auto["hk-ex-sam"].kind, "firstlast");
  assert.equal(auto["hk-ex-vale"].staff_id, "ex-vale");
  assert.equal(auto["hk-ex-jordan"].staff_id, "ex-jordan");
  const review = {};
  plan.review.forEach((row) => { review[row.hotelkey_user_id] = row; });
  assert.equal(review["hk-ex-twin-a"].kind, "shared");
  assert.equal(review["hk-ex-twin-b"].kind, "shared");
  assert.equal(review["hk-ex-new"].kind, "none");
  const middles = hk.planLinks([
    assignment("201", "hk-ex-short", "Alvarez, Maria")
  ], [
    { id: "ex-long", name: "Maria Elena Alvarez", hotel: "MSPWE", active: true },
    { id: "ex-other", name: "Maria Sofia Alvarez", hotel: "MSPWE", active: true }
  ], [], "MSPWE");
  assert.equal(middles.auto.length, 0);
  assert.equal(middles.review[0].kind, "ambiguous");
  assert.equal(plan.auto.some((row) => row.staff_id === "ex-rosa" || row.staff_id === "ex-old"), false);
  assert.equal(hk.canonical("Alvarez, Maria"), "maria alvarez");
  assert.equal(hk.firstLast("Maria Elena Alvarez"), "maria alvarez");
});

test("an ignored HotelKey user is not prompted again and is not auto-linked", () => {
  const assignments = [
    assignment("101", "hk-ex-maria", "Alvarez, Maria"),
    assignment("108", "hk-ex-desk", "Jordan Lee")
  ];
  const maps = [{ hotelkey_user_id: "hk-ex-desk", staff_id: null, ignored: true }];
  const plan = hk.planLinks(assignments, staff, maps, "MSPWE");
  assert.equal(plan.auto.some((row) => row.hotelkey_user_id === "hk-ex-desk"), false);
  assert.equal(plan.review.some((row) => row.hotelkey_user_id === "hk-ex-desk"), false);
  assert.equal(plan.auto[0].hotelkey_user_id, "hk-ex-maria");
  const choice = hk.linkChoice("ignore", "hk-ex-new", "ex-maria");
  assert.deepEqual(choice, { hotelkey_user_id: "hk-ex-new", staff_id: null, ignored: true });
  const linked = hk.linkChoice("link", "hk-ex-new", "ex-sam");
  assert.equal(linked.ignored, false);
  assert.equal(linked.staff_id, "ex-sam");
  assert.equal(hk.linkChoice("link", "hk-ex-new", ""), null);
});

test("mapped rooms use the HotelHQ name; unlinked and ignored stay off My Rooms", () => {
  const rooms = [
    { n: 101, s: "VD", hk: "" },
    { n: 102, s: "OD", hk: "Sam Reyes" },
    { n: 103, s: "OOO", hk: "" },
    { n: 104, s: "VD", hk: "Grace Patel" }
  ];
  const assignments = [
    assignment("101", "hk-ex-maria", "Alvarez, Maria", "CO"),
    assignment("102", "hk-ex-new", "Alex Front", "SO"),
    assignment("103", "hk-ex-desk", "Jordan Lee", "CO")
  ];
  const maps = [
    { hotelkey_user_id: "hk-ex-maria", staff_id: "ex-maria", ignored: false },
    { hotelkey_user_id: "hk-ex-desk", staff_id: null, ignored: true }
  ];
  hk.applyMirror(rooms, assignments, maps, staff);
  assert.equal(rooms[0].hk, "Maria Alvarez");
  assert.equal(rooms[0].hkUnlinked, false);
  assert.equal(rooms[0].hkCredits, 1);
  assert.equal(rooms[1].hk, "Alex Front");
  assert.equal(rooms[1].hkUnlinked, true);
  assert.equal(rooms[1].hkCredits, 0.5);
  assert.equal(rooms[2].hk, "Jordan Lee");
  assert.equal(rooms[2].hkIgnored, true);
  assert.equal(rooms[2].hkCredits, 1);
  assert.equal(rooms[3].hk, "Grace Patel");
  assert.equal(hk.keepInMyRooms(rooms[0], "Maria Alvarez"), true);
  assert.equal(hk.keepInMyRooms(rooms[1], "Alex Front"), false);
  assert.equal(hk.keepInMyRooms(rooms[2], "Jordan Lee"), false);
  assert.equal(hk.creditsFor("CO", ""), 1);
  assert.equal(hk.creditsFor("SO", ""), 0.5);
  assert.equal(hk.creditsFor("SO", "OOO"), 1);
  const card = hk.markCard("<div class=\"rb\"><small>Alex Front</small></div>", rooms[1], "en");
  assert.match(card, /assigned in HotelKey, not linked/);
  assert.match(hk.markCard("<div class=\"rb\"></div>", rooms[2], "es"), /no es ama de llaves/);
});

test("the link screen offers Not housekeeping in English and Spanish, and auto-assign is off only at live Golden Valley", () => {
  const html = hk.reviewHtml([
    { hotelkey_user_id: "hk-ex-new", hotelkey_user_name: "Alex Front", kind: "none" }
  ], [{ id: "ex-maria", name: "Maria Alvarez" }], "en");
  assert.match(html, /Link HotelKey attendants/);
  assert.match(html, /Not housekeeping/);
  assert.match(html, /Alex Front/);
  assert.match(html, /HHQHkAssign\.ignore\(0\)/);
  const es = hk.reviewHtml([
    { hotelkey_user_id: "hk-ex-new", hotelkey_user_name: "Alex Front", kind: "ambiguous" }
  ], [{ id: "ex-maria", name: "Maria Alvarez" }], "es");
  assert.match(es, /Vincular camaristas de HotelKey/);
  assert.match(es, /No es ama de llaves/);
  assert.match(es, /Hay más de un nombre/);
  const button = "<button class=\"btn\" onclick=\"autoHK()\">Auto-assign dirty rooms</button>";
  assert.match(hk.hideAuto(button, "en", "MSPWE", true), /Auto-assign is off at Golden Valley/);
  assert.doesNotMatch(hk.hideAuto(button, "en", "MSPWE", true), /onclick="autoHK\(\)"/);
  assert.match(hk.hideAuto(button, "es", "MSPWE", true), /apagado en Golden Valley/);
  assert.equal(hk.hideAuto(button, "en", "MSPAM", true), button);
  assert.equal(hk.hideAuto(button, "en", "MSPMS", true), button);
  assert.equal(hk.hideAuto(button, "en", "MSPWE", false), button);
  assert.equal(hk.autoAssignAllowed("MSPWE", true), false);
  assert.equal(hk.autoAssignAllowed("MSPAM", true), true);
  assert.equal(hk.mirrorOn("MSPMS", true), false);
});

test("a stale HotelKey feed uses the existing note and live mode never keeps example rows", () => {
  const old = new Date(Date.now() - 31 * 60 * 1000).toISOString();
  const recent = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  assert.match(hk.staleText(old, "en", new Date(), false), /Not current, last updated/);
  assert.match(hk.staleText(old, "es", new Date(), false), /No está actualizado, última actualización/);
  assert.equal(hk.staleText(recent, "en", new Date(), false), "");
  assert.equal(hk.staleText(old, "en", new Date(), true), "");
  assert.equal(fresh.FEEDS.hotelkey_live.maxAgeMs, 30 * 60 * 1000);
  assert.deepEqual(hk.rowsForBoard([{ room: "101", example: true }, { room: "102", demo: true }], { demo: false }), []);
  assert.deepEqual(hk.rowsForBoard([{ room: "101", hotelkey_user_id: "hk-ex-maria" }], { demo: true }), []);
  const live = hk.rowsForBoard([{ room: "101", hotelkey_user_id: "hk-ex-maria" }], { demo: false });
  assert.equal(live.length, 1);
  const saved = hk.saveRows([
    { hotelkey_user_id: "hk-ex-maria", staff_id: "ex-maria", ignored: false },
    { hotelkey_user_id: "hk-ex-desk", staff_id: null, ignored: true }
  ], "MSPWE");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].ignored, true);
  assert.equal(saved[0].staff_id, null);
});

test("the dashboard parser keeps assignment fields and skips attendants with no rooms", () => {
  const dashboard = {
    housekeeping_schedules: [
      {
        room_number: "101",
        assigned_user_id: "hk-ex-maria",
        assigned_user: "Alvarez, Maria",
        assigned_sequence_no: 1,
        service_type_code: "CO",
        service_type_name: "Checkout",
        priority: "HIGH"
      },
      {
        room_number: "102",
        assigned_user_id: "hk-ex-sam",
        assigned_user: "Reyes, Sam",
        assigned_sequence_no: 2,
        service_type: { code: "SO", name: "Stayover" },
        priority: "normal"
      }
    ],
    housekeeper_groups: [
      { housekeeper_id: "hk-ex-maria", housekeeper_name: "Alvarez, Maria", room_ids: ["101"] },
      { housekeeper_id: "hk-ex-front", housekeeper_name: "Lee, Jordan", room_ids: [] }
    ],
    room_groups: {
      ASSIGNED_ROOMS: [{ room_number: "101" }, { room_number: "102" }],
      UNASSIGNED_ROOMS: ["104"],
      DND_ROOMS: [{ room_number: "101" }],
      DENIED_SERVICE_ROOMS: [{ room_number: "103" }]
    }
  };
  const parsed = dash.readDashboard(dashboard);
  assert.equal(parsed.skipped.length, 1);
  assert.equal(parsed.skipped[0].hotelkey_user_id, "hk-ex-front");
  assert.equal(parsed.skipped[0].reason, "no rooms");
  const byRoom = {};
  parsed.rows.forEach((row) => { byRoom[row.room] = row; });
  assert.equal(byRoom["101"].hotelkey_user_id, "hk-ex-maria");
  assert.equal(byRoom["101"].service_code, "CO");
  assert.equal(byRoom["101"].priority, "rush");
  assert.equal(byRoom["101"].dnd, true);
  assert.equal(byRoom["101"].sequence_no, 1);
  assert.equal(byRoom["102"].service_code, "SO");
  assert.equal(byRoom["102"].hotelkey_user_name, "Reyes, Sam");
  assert.equal(byRoom["103"].denied_service, true);
  assert.equal(byRoom["103"].hotelkey_user_id, "");
  assert.equal(byRoom["104"].hotelkey_user_id, "");
  const fields = dash.ingestFields(dashboard, "2026-12-15");
  assert.equal(fields.hk_business_date, "2026-12-15");
  assert.equal(fields.hk_assignments.length, 4);
  assert.equal(dash.ingestFields(dashboard, "today"), null);
  const src = read("tools/hotelkey-hk-dashboard.js");
  assert.match(src, /GET only/);
  assert.match(src, /hotelhq-pull/);
  assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|method:\s*["'](?:POST|PUT|PATCH|DELETE)/);
});

test("migration is additive, MSPWE-only on the board, and the page is wired", () => {
  const sql = read("supabase/migrations/20261215_hotelkey_hk_assignments.sql");
  assert.match(sql, /create table if not exists public\.hotelkey_hk_assignments/);
  assert.match(sql, /create table if not exists public\.hotelkey_staff_map/);
  assert.match(sql, /ignored boolean not null default false/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /private\.is_mgr_of/);
  assert.match(sql, /hk_lead/);
  assert.match(sql, /p_hotel is distinct from 'MSPWE'/);
  assert.match(sql, /hk_assignments/);
  assert.match(sql, /when v_status in \('VD', 'OOO'\) then 1/);
  assert.match(sql, /when v_status = 'OD' then 0\.5/);
  assert.match(sql, /service_code/);
  assert.match(sql, /p -> 'hk_assignments'/);
  assert.match(sql, /on conflict \(hotel_id, business_date, room\)/);
  assert.match(sql, /grant execute on function public\.hotelkey_live_ingest\(text, jsonb\) to anon, authenticated/);
  assert.match(sql, /hotelkey staff links cannot be deleted/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /drop column/i);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /\bpin\b/i);
  assert.doesNotMatch(sql, /he_employee|he_code/i);
  const html = read("index.html");
  assert.match(html, /src="hotelkey-hk-assign\.js"/);
  assert.ok(html.indexOf('src="hk-board.js"') < html.indexOf('src="hotelkey-hk-assign.js"'));
  assert.match(html, /!x\.hkUnlinked&&!x\.hkIgnored/);
  assert.match(read("sw.js"), /hotelkey-hk-assign\.js/);
  const guides = read("help-guides.js");
  assert.match(guides, /Not housekeeping/);
  assert.match(guides, /Auto-assign is off/);
  assert.match(guides, /No es ama de llaves/);
  const blob = sql + read("hotelkey-hk-assign.js") + read("tools/hotelkey-hk-dashboard.js");
  assert.doesNotMatch(blob, /@gmail|sb_secret_|sb_publishable_|eyJ/i);
  assert.doesNotMatch(blob, /\bJay\b|\bLarry\b|\bChris\b/);
});
