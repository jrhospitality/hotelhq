const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const board = require("../hk-board.js");
const hhq = require("../permissions.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const staff = [
  { id: "ex-hk", user_id: "ex-hk", name: "Grace Patel (EX)", role: "Housekeeping", hotel: "MSPWE", active: true },
  { id: "ex-hkr", user_id: "ex-hkr", name: "Maria Alvarez (EX)", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-hkr2", user_id: "ex-hkr2", name: "Sam Reyes (EX)", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-off", user_id: "ex-off", name: "Nina Shah (EX)", role: "Housekeeper", hotel: "MSPWE", active: true },
  { id: "ex-fd", user_id: "ex-fd", name: "Jordan Lee (EX)", role: "Front Desk", hotel: "MSPWE", active: true },
  { id: "ex-am", user_id: "ex-am", name: "Rosa Vega (EX)", role: "Housekeeper", hotel: "MSPAM", active: true }
];

function rooms() {
  return [
    { n: 101, s: "VD", flow: "dirty", hk: "", t1: "" },
    { n: 102, s: "VD", flow: "dirty", hk: "", t1: "" },
    { n: 201, s: "OD", flow: "dirty", hk: "", t1: "" },
    { n: 202, s: "VD", flow: "dirty", hk: "", t1: "" }
  ];
}

test("leads and corporate can pick housekeepers, front desk cannot", () => {
  assert.equal(board.canManage("Housekeeping"), true);
  assert.equal(board.canManage("hk_lead"), true);
  assert.equal(board.canManage("Executive Housekeeper"), true);
  assert.equal(board.canManage("GM"), true);
  assert.equal(board.canManage("AGM"), true);
  assert.equal(board.canManage("Above Property"), true);
  assert.equal(board.canManage("JR Corporate"), true);
  assert.equal(board.canManage("Front Desk"), false);
  assert.equal(board.canManage("Housekeeper"), false);
  assert.equal(board.canManage("Laundry Attendant"), false);
  assert.equal(hhq.can("Housekeeping", "board.hk"), true);
  assert.equal(hhq.can("hk_lead", "board.hk"), true);
  assert.equal(hhq.can("GM", "board.hk"), true);
  assert.equal(hhq.can("AGM", "board.hk"), true);
  assert.equal(hhq.can("Executive Housekeeper", "board.hk"), true);
  assert.equal(hhq.can("Housekeeper", "board.hk"), false);
  assert.equal(hhq.can("Front Desk", "board.hk"), false);
});

test("a hotel grant opens the board for that person only", () => {
  const granted = { role: "Housekeeper", hotel: "MSPWE", hkBoardHotels: ["MSPWE"] };
  const other = { role: "Housekeeper", hotel: "MSPWE", hkBoardHotels: [] };
  assert.equal(board.canManage("Housekeeper", granted), true);
  assert.equal(board.grantAt(granted), true);
  assert.equal(board.canManage("Housekeeper", other), false);
  assert.equal(board.canManage("Housekeeper", { role: "Housekeeper", hotel: "MSPWE" }), false);
  assert.equal(board.canManage("Laundry Attendant", { role: "Laundry Attendant", hotel: "MSPWE", hkBoardHotels: [] }), false);
  assert.equal(board.canManage("Housekeeper", { role: "Housekeeper", hotel: "MSPAM", hkBoardHotels: ["MSPWE"] }), false);
  assert.equal(board.canManage("Housekeeper", { role: "Housekeeper", hotel: "MSPMS", hkBoardHotels: ["MSPWE"] }), false);
  assert.equal(board.canManage("GM", { role: "GM", hotel: "MSPWE" }), true);
  assert.equal(board.canManage("AGM", { role: "AGM", hotel: "MSPWE" }), true);
  assert.equal(board.canManage("Housekeeping", { role: "Housekeeping", hotel: "MSPWE" }), true);
  assert.deepEqual(board.withBoardNav(["home", "myrooms", "check"], "Housekeeper", granted), ["home", "myrooms", "rooms", "check"]);
  assert.deepEqual(board.withBoardNav(["home", "myrooms", "check"], "Housekeeper", other), ["home", "myrooms", "check"]);
  assert.deepEqual(board.withBoardNav(["home", "sched"], "Housekeeper", { role: "Housekeeper", hotel: "MSPAM", hkBoardHotels: ["MSPWE"] }), ["home", "sched"]);
  assert.deepEqual(board.withBoardNav(["home", "rooms"], "Housekeeping", { role: "Housekeeping", hotel: "MSPWE" }), ["home", "rooms"]);
  assert.deepEqual(board.withBoardNav(["home", "notes"], "Front Desk", granted), ["home", "notes"]);
});

test("the hotel list is housekeepers plus the lead, and on-shift people start selected", () => {
  const people = board.housekeepersAt(staff, "MSPWE");
  assert.deepEqual(people.map((row) => row.id), ["ex-hk", "ex-hkr", "ex-hkr2", "ex-off"]);
  const onShift = board.onShiftPeople(people, [
    { n: "Maria Alvarez (EX)" },
    { n: "Sam Reyes (EX)" }
  ]);
  assert.deepEqual(onShift.map((row) => row.id), ["ex-hkr", "ex-hkr2"]);
  const keys = board.defaultKeys(onShift);
  assert.equal(board.inPool(people[1], keys), true);
  assert.equal(board.inPool(people[2], keys), true);
  assert.equal(board.inPool(people[3], keys), false);
  const added = board.flipKey(keys, board.personKey(people[3]));
  assert.equal(board.inPool(people[3], added), true);
  const removed = board.flipKey(added, board.personKey(people[1]));
  assert.equal(board.inPool(people[1], removed), false);
});

test("auto-assign splits only among the selected people and keeps floor and credit balance", () => {
  const list = rooms();
  board.autoAssign(list, ["Maria Alvarez (EX)", "Sam Reyes (EX)"]);
  assert.equal(list[0].hk, "Maria Alvarez (EX)");
  assert.equal(list[1].hk, "Maria Alvarez (EX)");
  assert.equal(list[2].hk, "Sam Reyes (EX)");
  assert.equal(list[3].hk, "Sam Reyes (EX)");
  const maria = board.loadFor(list, "Maria Alvarez (EX)", { checkout: 30, stayover: 15 });
  const sam = board.loadFor(list, "Sam Reyes (EX)", { checkout: 30, stayover: 15 });
  assert.equal(maria.rooms, 2);
  assert.equal(maria.credits, 2);
  assert.equal(maria.minutes, 60);
  assert.equal(sam.rooms, 2);
  assert.equal(sam.credits, 1.5);
  assert.equal(sam.minutes, 45);
  const one = rooms();
  board.autoAssign(one, ["Nina Shah (EX)"]);
  assert.ok(one.every((room) => room.hk === "Nina Shah (EX)"));
  const none = rooms();
  board.autoAssign(none, []);
  assert.ok(none.every((room) => room.hk === ""));
});

test("multi-select assign logs who gave, who took, when, and why, and keeps helper credits", () => {
  const list = rooms();
  list[0].hk = "Maria Alvarez (EX)";
  const moves = board.assignRooms(list, [101, 201], "Sam Reyes (EX)");
  assert.equal(list[0].hk, "Sam Reyes (EX)");
  assert.equal(list[2].hk, "Sam Reyes (EX)");
  assert.equal(list[1].hk, "");
  assert.equal(moves.length, 2);
  assert.equal(moves[0].from, "Maria Alvarez (EX)");
  assert.equal(moves[0].to, "Sam Reyes (EX)");
  assert.equal(moves[0].room, 101);
  assert.equal(moves[0].why, "manual");
  assert.ok(moves[0].at);
  assert.equal(board.helperCredits(moves[0]).credits, 1);
  assert.equal(board.creditOf({ s: "VD" }), 1);
  assert.equal(board.creditOf({ s: "OD" }), 0.5);
  const stay = board.moveLog({ n: 201, s: "OD" }, "Maria Alvarez (EX)", "Sam Reyes (EX)", "manual", "2026-11-30T20:00:00Z", "Grace Patel (EX)", { stayover: 15 });
  assert.equal(stay.minutes, 15);
  assert.equal(board.helperCredits(stay).minutes, 15);
});

test("a saved pool row is shared for that hotel and day and labels stay bilingual", () => {
  const people = board.housekeepersAt(staff, "MSPWE");
  const row = board.rowFromKeys(people, ["Maria Alvarez (EX)", board.personKey(people[3])]);
  assert.deepEqual(row.names, ["Maria Alvarez (EX)", "Nina Shah (EX)"]);
  const keys = board.keysFromRow(row);
  assert.equal(board.inPool(people[1], keys), true);
  assert.equal(board.inPool(people[3], keys), true);
  assert.equal(board.inPool(people[2], keys), false);
  assert.equal(board.L("Housekeepers today", "Camaristas de hoy", "es"), "Camaristas de hoy");
  assert.equal(board.L("Housekeepers today", "Camaristas de hoy", "en"), "Housekeepers today");
  const info = board.chipLabel(people[1], rooms().map(function (room, i) {
    return Object.assign({}, room, { hk: i < 2 ? "Maria Alvarez (EX)" : "" });
  }), true, true, { checkout: 30, stayover: 15 }, "es");
  assert.match(info.meta, /2 cuartos/);
  assert.match(info.meta, /créd/);
  assert.match(info.shift, /En turno/);
});

test("migration is additive, the script is wired, and example names stay example-only", () => {
  const sql = read("supabase/migrations/20261130_hk_board_pools.sql");
  assert.match(sql, /create table if not exists public\.hk_board_pools/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /private\.is_mgr_of/);
  assert.match(sql, /hk_lead/);
  assert.match(sql, /hk_reassignments_insert/);
  assert.match(sql, /supabase_realtime/);
  assert.match(sql, /replica identity full/);
  assert.match(sql, /cannot be deleted/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /drop column/i);
  assert.doesNotMatch(sql, /delete from/i);
  const html = read("index.html");
  const src = html.indexOf('src="hk-board.js"');
  const live = html.indexOf('src="room-live.js"');
  assert.ok(src > 0 && live > 0 && src > live);
  const sw = read("sw.js");
  assert.match(sw, /hk-board\.js/);
  const guides = read("help-guides.js");
  assert.match(guides, /Housekeepers today/);
  assert.match(guides, /Auto-assign dirty rooms/);
  const blob = sql + read("hk-board.js") + read("supabase/migrations/20261201_hk_board_grants.sql");
  assert.doesNotMatch(blob, /@gmail/i);
  assert.doesNotMatch(blob, /\bSSN\b|\bpassport\b/i);
  assert.doesNotMatch(blob, /\bLarry\b|\bChris\b|\bJay\b/);
});

test("a board grant is additive and does not widen other hotels or roles", () => {
  const sql = read("supabase/migrations/20261201_hk_board_grants.sql");
  const access = read("supabase/migrations/20261101_hotel_isolation.sql");
  assert.match(sql, /create table if not exists public\.hk_board_grants/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /private\.is_mgr_of\(h\)/);
  assert.match(sql, /'hk_lead'::public\.app_role/);
  assert.match(sql, /private\.hk_board_granted\(h\)/);
  assert.match(sql, /hk_board_pools_insert/);
  assert.match(sql, /hk_board_pools_update/);
  assert.match(sql, /hk_reassignments_insert/);
  assert.match(sql, /grant select on table public\.hk_board_grants to authenticated/);
  assert.match(sql, /hotel_id = 'MSPWE'/);
  assert.match(sql, /'housekeeper'::public\.app_role/);
  assert.match(sql, /p\.active is true/);
  assert.match(sql, /on conflict \(user_id, hotel_id\) do nothing/);
  assert.doesNotMatch(sql, /MSPAM|MSPMS/);
  assert.doesNotMatch(sql, /grant insert|grant update|grant delete/i);
  assert.doesNotMatch(sql, /update\s+public\.profiles/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /drop column/i);
  assert.doesNotMatch(sql, /pin\s*=/i);
  assert.doesNotMatch(sql, /he_employee/i);
  assert.doesNotMatch(sql, /@/);
  const ids = sql.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) || [];
  assert.equal(ids.length, 1);
  assert.match(access, /private\.is_mgr_of\(h\)/);
  assert.match(access, /private\.my_hotel\(\) = h and private\.my_dept\(\) = d/);
  const html = read("index.html");
  assert.match(html, /function hkBoardOpen\(/);
  assert.match(html, /hkBoardOpen\(\)\?roomAssignCard\(\)/);
  const guides = read("help-guides.js");
  assert.match(guides, /granted that person board access/);
  assert.match(guides, /le concedió acceso al tablero/);
});
