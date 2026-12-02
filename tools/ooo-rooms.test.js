const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ooo = require("../ooo-rooms.js");
const hf = require("../hotel-features.js");
const menus = require("../feature-menus.js");

const root = path.join(__dirname, "..");
const now = "2026-12-02T18:00:00.000Z";

test("only GM, AGM, and corporate can see out-of-order rooms", () => {
  ["GM", "AGM", "Above Property", "JR Corporate", "gm", "agm"].forEach((role) => {
    assert.equal(ooo.canSee(role), true, role);
  });
  ["Front Desk", "Night Audit", "Housekeeping", "Housekeeper", "Maintenance", "Shuttle Driver"].forEach((role) => {
    assert.equal(ooo.canSee(role), false, role);
  });
  assert.equal(menus.menuAllows("ooor", "GM", "MSPWE"), true);
  assert.equal(menus.menuAllows("ooor", "AGM", "MSPWE"), true);
  assert.equal(menus.menuAllows("ooor", "JR Corporate", "MSPWE"), true);
  assert.equal(menus.menuAllows("ooor", "Front Desk", "MSPWE"), false);
  assert.equal(menus.menuAllows("ooor", "Housekeeper", "MSPWE"), false);
  assert.equal(menus.menuAllows("ooor", "Maintenance", "MSPWE"), false);
});

test("MSPWE starts on and Hampton and SpringHill stay off", () => {
  assert.equal(ooo.featureDefault("MSPWE"), true);
  assert.equal(ooo.featureDefault("MSPAM"), false);
  assert.equal(ooo.featureDefault("MSPMS"), false);
  assert.equal(hf.defaultOn("MSPWE", "ooo_rooms"), true);
  assert.equal(hf.defaultOn("MSPAM", "ooo_rooms"), false);
  assert.equal(hf.defaultOn("MSPMS", "ooo_rooms"), false);
  assert.equal(hf.defaultOn("MSPWE", "unknown"), true);
  assert.equal(menus.menuAllows("ooor", "GM", "MSPAM", function (hotel, feature) {
    return feature === "ooo_rooms" ? hf.defaultOn(hotel, feature) : true;
  }), false);
  assert.equal(menus.menuAllows("ooor", "GM", "MSPMS", function (hotel, feature) {
    return feature === "ooo_rooms" ? hf.defaultOn(hotel, feature) : true;
  }), false);
  assert.equal(menus.menuAllows("ooor", "GM", "MSPWE", function (hotel, feature) {
    return feature === "ooo_rooms" ? hf.defaultOn(hotel, feature) : true;
  }), true);
});

test("a reason is required and Other needs a note", () => {
  assert.equal(ooo.validateMark({ room: "202", reason: "" }).ok, false);
  assert.equal(ooo.validateMark({ room: "202", reason: "" }).error, "reason");
  assert.equal(ooo.validateMark({ room: "202", reason: "other", note: "  " }).error, "note");
  assert.equal(ooo.validateMark({ room: "", reason: "hvac" }).error, "room");
  assert.equal(ooo.validateMark({ room: "-", reason: "hvac" }).error, "room");
  assert.equal(ooo.validateMark({ room: "?", reason: "pest" }).error, "room");
  const ok = ooo.validateMark({ room: "202", reason: "pest", note: "", returnOn: "2026-12-20" });
  assert.equal(ok.ok, true);
  assert.equal(ok.reason, "pest");
  const other = ooo.validateMark({ room: "214", reason: "other", note: "Wall repair", returnOn: "" });
  assert.equal(other.ok, true);
  assert.equal(other.note, "Wall repair");
  assert.deepEqual(ooo.REASONS.map((row) => row.id), ["maintenance", "renovation", "damage", "pest", "plumbing", "hvac", "other"]);
});

test("room numbers are never invented from a count", () => {
  const model = ooo.build({
    hotel: "MSPWE",
    now: now,
    ooo: 8,
    rooms: [
      { ooo: true },
      { oooCount: 8 },
      { n: "?", ooo: true },
      { room: "-", ooo: true },
      { room: "", ooo: true, source: "hotelkey" }
    ]
  });
  assert.equal(model.count, 0);
  assert.equal(model.rooms.length, 0);
  assert.doesNotMatch(ooo.listHtml(model), />\d{3}</);
  const filled = ooo.build(ooo.fillExample({
    demo: true,
    hotel: "MSPWE",
    now: now,
    rooms: [
      { hotel: "MSPWE", room: "202", ooo: true, source: "hotelhq" },
      { hotel: "MSPWE", room: "105", ooo: true, source: "hotelhq" }
    ],
    reasons: [],
    orders: []
  }));
  assert.deepEqual(filled.rooms.map((row) => row.room).sort(), ["105", "202"]);
  assert.equal(filled.rooms.find((row) => row.room === "202").reason, "hvac");
  assert.equal(filled.rooms.find((row) => row.room === "105").reasonNeeded, true);
  assert.equal(filled.rooms.find((row) => row.room === "105").orders.length, 0);
  assert.equal(filled.rooms.some((row) => row.room === "302"), false);
});

test("the list sorts longest down first and links the open work order", () => {
  const model = ooo.build({
    hotel: "MSPWE",
    now: now,
    lang: "en",
    rooms: [
      { hotel: "MSPWE", room: "202", ooo: true, source: "hotelhq", since: "2026-11-28T18:00:00.000Z" },
      { hotel: "MSPWE", room: "302", ooo: true, source: "hotelhq", since: "2026-11-01T18:00:00.000Z" },
      { hotel: "MSPWE", room: "110", ooo: true, source: "hotelhq" }
    ],
    reasons: [
      { hotel: "MSPWE", room: "202", reason: "hvac", note: "PTAC not cooling", since: "2026-11-28T18:00:00.000Z" },
      { hotel: "MSPWE", room: "302", reason: "renovation", note: "", since: "2026-11-01T18:00:00.000Z", returnOn: "2026-12-20" }
    ],
    orders: [
      { hotel: "MSPWE", room: "302", id: "9", title: "Bathroom renovation", status: "In Progress", createdAt: "2026-11-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z" },
      { hotel: "MSPWE", room: "302", id: "8", title: "Closed bath", status: "Done", createdAt: "2026-10-01T18:00:00.000Z", updatedAt: "2026-10-02T18:00:00.000Z" },
      { hotel: "MSPWE", room: "118", id: "3", title: "Running toilet", status: "Open", createdAt: "2026-11-01T18:00:00.000Z", updatedAt: "2026-11-02T18:00:00.000Z" },
      { hotel: "MSPWE", room: "Lobby", id: "2", title: "Door", status: "Open", createdAt: "2026-11-01T18:00:00.000Z", updatedAt: "2026-11-02T18:00:00.000Z" }
    ]
  });
  assert.deepEqual(model.rooms.map((row) => row.room), ["302", "202", "110"]);
  assert.ok(model.rooms[0].days > model.rooms[1].days);
  assert.equal(model.rooms[0].reason, "renovation");
  assert.equal(model.rooms[0].returnOn, "2026-12-20");
  assert.equal(model.rooms[1].returnOn, "");
  assert.equal(model.rooms[2].days, null);
  assert.equal(model.rooms[2].reasonNeeded, true);
  assert.equal(model.rooms[0].orders.length, 1);
  assert.equal(model.rooms[0].orders[0].id, "9");
  assert.equal(model.rooms[0].orders[0].title, "Bathroom renovation");
  assert.ok(model.rooms[0].orders[0].createdLabel);
  assert.ok(model.rooms[0].orders[0].updatedLabel);
  assert.equal(model.rooms[1].orders.length, 0);
  const html = ooo.listHtml(model, { lang: "en" });
  assert.ok(html.indexOf("Room 302") < html.indexOf("Room 202"));
  assert.match(html, /Renovation/);
  assert.match(html, /HVAC|Climatización|HVAC/);
  assert.match(html, /PTAC not cooling/);
  assert.match(html, /Expected return/);
  assert.match(html, /Work order #9/);
  assert.match(html, /Created /);
  assert.match(html, /Updated /);
  assert.match(html, /Reason needed/);
  assert.match(html, /Start date not on file/);
  assert.match(html, /No open work order/);
  assert.doesNotMatch(html, /Running toilet/);
  assert.doesNotMatch(html, /Room Lobby/);
  assert.doesNotMatch(html, /Closed bath/);
  const card = ooo.cardHtml(model, { lang: "en", hotel: "MSPWE" });
  assert.match(card, /id="oooHome"/);
  assert.match(card, /ooo-badge">3</);
  assert.match(card, /oooOpen\('MSPWE'\)/);
  assert.match(card, /Out of order rooms/);
  const es = ooo.listHtml(ooo.build(Object.assign({}, {
    hotel: "MSPWE",
    now: now,
    lang: "es",
    rooms: [{ hotel: "MSPWE", room: "302", ooo: true, source: "hotelhq", since: "2026-11-01T18:00:00.000Z" }],
    reasons: [{ hotel: "MSPWE", room: "302", reason: "renovation", since: "2026-11-01T18:00:00.000Z", returnOn: "2026-12-20" }],
    orders: [{ hotel: "MSPWE", room: "302", id: "9", title: "Bathroom renovation", status: "Open", createdAt: "2026-11-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z" }]
  })), { lang: "es" });
  assert.match(es, /Cuartos fuera de servicio/);
  assert.match(es, /Motivo/);
  assert.match(es, /Renovación/);
  assert.match(es, /Regreso esperado/);
  assert.match(es, /Orden de trabajo/);
  assert.match(es, /Creada /);
  assert.match(es, /Actualizada /);
  assert.match(es, /días fuera/);
});

test("a stale HotelKey feed shows the note and hides those rooms", () => {
  const model = ooo.build({
    hotel: "MSPWE",
    now: now,
    stale: true,
    lastUpdated: "2026-12-01T21:45:00.000Z",
    rooms: [
      { hotel: "MSPWE", room: "118", ooo: true, source: "hotelkey", since: "2026-11-01T18:00:00.000Z" },
      { hotel: "MSPWE", room: "210", ooo: true, source: "hotelhq", since: "2026-11-20T18:00:00.000Z" }
    ],
    reasons: [{ hotel: "MSPWE", room: "210", reason: "plumbing", note: "Leak", since: "2026-11-20T18:00:00.000Z" }]
  });
  assert.deepEqual(model.rooms.map((row) => row.room), ["210"]);
  const mixed = ooo.cardHtml(model);
  assert.match(mixed, /Not current, last updated/);
  assert.doesNotMatch(mixed, /118/);
  const onlyFeed = ooo.build({
    hotel: "MSPWE",
    stale: true,
    lastUpdated: "2026-12-01T21:45:00.000Z",
    rooms: [{ hotel: "MSPWE", room: "118", ooo: true, source: "hotelkey", since: "2026-11-01T18:00:00.000Z" }]
  });
  assert.equal(onlyFeed.count, 0);
  const note = ooo.cardHtml(onlyFeed);
  assert.match(note, /Not current, last updated/);
  assert.doesNotMatch(note, /118/);
  assert.doesNotMatch(note, /ooo-badge/);
  assert.doesNotMatch(note, /oooOpen/);
  const list = ooo.listHtml(onlyFeed);
  assert.match(list, /Not current, last updated/);
  assert.doesNotMatch(list, /118/);
});

test("corporate sees each open property and a cross-property total", () => {
  const mspwe = ooo.build({
    hotel: "MSPWE",
    now: now,
    rooms: [
      { hotel: "MSPWE", room: "302", ooo: true, source: "hotelhq", since: "2026-11-01T18:00:00.000Z" },
      { hotel: "MSPWE", room: "202", ooo: true, source: "hotelhq", since: "2026-11-28T18:00:00.000Z" }
    ],
    reasons: [
      { hotel: "MSPWE", room: "302", reason: "renovation", since: "2026-11-01T18:00:00.000Z" },
      { hotel: "MSPWE", room: "202", reason: "hvac", since: "2026-11-28T18:00:00.000Z" }
    ]
  });
  const hidden = ooo.build({
    hotel: "MSPAM",
    rooms: [{ hotel: "MSPAM", room: "101", ooo: true, source: "hotelhq", since: now }],
    reasons: [{ hotel: "MSPAM", room: "101", reason: "damage", since: now }]
  });
  const box = ooo.portfolio({
    hotels: [
      { hotel: "MSPWE", name: "Golden Valley", on: true, model: mspwe },
      { hotel: "MSPAM", name: "Hampton", on: false, model: hidden },
      { hotel: "MSPMS", name: "SpringHill", on: false, model: { hidden: true, rooms: [] } }
    ]
  });
  assert.equal(box.total, 2);
  assert.deepEqual(box.hotels.map((row) => row.hotel), ["MSPWE"]);
  const html = ooo.portfolioHtml(box, { lang: "en" });
  assert.match(html, /All properties/);
  assert.match(html, /ooo-badge">2</);
  assert.match(html, /MSPWE/);
  assert.match(html, /Golden Valley/);
  assert.match(html, />Total</);
  assert.doesNotMatch(html, /MSPAM/);
  assert.doesNotMatch(html, /MSPMS/);
  assert.doesNotMatch(html, /Room 101/);
  const es = ooo.portfolioHtml(box, { lang: "es" });
  assert.match(es, /Todas las propiedades/);
  assert.match(es, /Total/);
});

test("demo rooms 202 and 302 carry a reason, days down, and a work order", () => {
  const model = ooo.exampleModel(now, "en");
  assert.deepEqual(model.rooms.map((row) => row.room), ["302", "202"]);
  assert.equal(model.rooms[0].reason, "renovation");
  assert.equal(model.rooms[1].reason, "hvac");
  assert.equal(model.rooms[1].note, "PTAC not cooling");
  assert.ok(model.rooms[0].days > model.rooms[1].days);
  assert.equal(model.rooms[0].orders[0].id, "EX-302");
  assert.ok(model.rooms[0].orders[0].createdLabel);
  assert.ok(model.rooms[0].orders[0].updatedLabel);
  assert.ok(model.rooms[1].returnLabel);
  const card = ooo.cardHtml(model, { hotel: "MSPWE" });
  const list = ooo.listHtml(model);
  assert.match(card, /Out of order rooms/);
  assert.match(card, /ooo-badge">2</);
  assert.match(list, /EXAMPLE/);
  assert.match(list, /Room 302/);
  assert.match(list, /Room 202/);
  assert.match(list, /Work order #EX-302/);
});

test("the migration only adds a table and a column, and the screen is wired under night audit", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261202_ooo_room_reasons.sql"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const focus = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  const src = fs.readFileSync(path.join(root, "ooo-rooms.js"), "utf8");
  assert.match(sql, /create table if not exists public\.room_ooo/);
  assert.match(sql, /add column if not exists updated_at timestamptz/);
  assert.match(sql, /'maintenance', 'renovation', 'damage', 'pest', 'plumbing', 'hvac', 'other'/);
  assert.match(sql, /reason <> 'other' or char_length\(btrim\(note\)\) > 0/);
  assert.match(sql, /\('MSPWE', 'ooo_rooms', true\)/);
  assert.match(sql, /\('MSPAM', 'ooo_rooms', false\)/);
  assert.match(sql, /\('MSPMS', 'ooo_rooms', false\)/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /'gm', 'agm'/);
  assert.match(sql, /Not applied by this change/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /pin-auth|pin_reset|supabaseKey|service_role/i);
  assert.doesNotMatch(src, /pin-auth|service_role|sb_secret/i);
  assert.match(src, /hotelkey_live_room_status/);
  assert.match(src, /from\("work_orders"\)/);
  assert.match(src, /from\("room_ooo"\)/);
  assert.match(src, /Choose a reason/);
  assert.ok(html.indexOf('src="ooo-rooms.js"') < html.indexOf('src="glance-home.js"'));
  assert.ok(html.indexOf('src="night-audit.js"') < html.indexOf('src="ooo-rooms.js"'));
  assert.match(sw, /\.\/ooo-rooms\.js/);
  const stack = focus.slice(focus.indexOf("function placeGmBrief"), focus.indexOf("function buildTop"));
  assert.ok(stack.indexOf("NightAudit.homeHtml") < stack.indexOf("OooRooms.homeHtml"));
  assert.ok(stack.indexOf("OooRooms.homeHtml") < stack.indexOf("HHQBrief.inlineHtml"));
  assert.match(stack, /audit \+ oooRooms \+ brief/);
});
