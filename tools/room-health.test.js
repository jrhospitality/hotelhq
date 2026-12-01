const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

require("../feed-freshness.js");
const health = require("../room-health.js");

const root = path.join(__dirname, "..");
const NOW = "2026-12-01T20:00:00Z";
const TOKEN = "LIVE-COMMENT-TOKEN";
const NAME = "Pat Example";

function base(extra) {
  return Object.assign({
    now: NOW,
    hotels: ["MSPWE"],
    rooms: [
      { hotel_id: "MSPWE", room_number: "214" },
      { hotel_id: "MSPWE", room_number: "101" },
      { hotel_id: "MSPWE", room_number: "305" }
    ],
    workOrders: [],
    reviews: [],
    quoreImports: [{ hotel_id: "MSPWE", kind: "wo", created_at: "2026-11-30T18:00:00Z" }],
    heartbeats: [],
    hotelkeyRooms: [],
    inspections: []
  }, extra || {});
}

function row(bundle, room, days) {
  return bundle.health.find((item) => item.hotel === "MSPWE" && item.room === room && item.days === (days || 30));
}

test("a Chicago timestamp keeps the Central calendar day", () => {
  assert.equal(health.chicagoYmd("2026-11-30T18:39:05Z"), "2026-11-30");
  assert.equal(health.chicagoYmd("2026-12-01T04:30:00Z"), "2026-11-30");
  assert.equal(health.chicagoYmd("2026-12-01T06:30:00Z"), "2026-12-01");
  assert.equal(health.chicagoYmd("2026-11-18"), "2026-11-18");
});

test("live rows use stored Quore rooms and Medallia scores only", () => {
  const bundle = health.build(base({
    workOrders: [
      { id: 1, hotel_id: "MSPWE", room_number: "214", category: "PTAC", status: "Done", created_at: "2026-01-01T15:00:00Z", description: TOKEN, title: NAME },
      { id: 2, hotel_id: "MSPWE", room_number: "214", category: "PTAC", status: "Open", created_at: "2026-11-20T15:00:00Z", location: "Lobby", cleaner: NAME },
      { id: 3, hotel_id: "MSPWE", room_number: " 101 ", category: "TV", status: "In Progress", created_at: "2026-11-28T15:00:00Z" },
      { id: 4, hotel_id: "MSPWE", room_number: "", category: "Door", status: "Open", created_at: "2026-11-20T15:00:00Z", location: "214" },
      { id: 5, hotel_id: "MSPWE", room_number: "999", category: "Leak", status: "Open", created_at: "2026-11-20T15:00:00Z" },
      { id: 6, hotel_id: "MSPWE", room_number: "214", category: "", status: "Done", created_at: "2026-11-21T15:00:00Z" },
      { id: 7, hotel_id: "MSPWE", room_number: "214", category: "", status: "Done", created_at: "2026-11-22T15:00:00Z" },
      { id: 8, hotel_id: "MSPWE", room_number: "305", category: "Drain", status: "Open", created_at: "2025-06-01T15:00:00Z" },
      { id: 9, hotel_id: "MSPAM", room_number: "101", category: "PTAC", status: "Open", created_at: "2026-11-20T15:00:00Z" }
    ],
    reviews: [
      { hotel_id: "MSPWE", room_number: "214", source: "medallia", review_date: "2026-11-18", cleanliness_score: 8, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z", review_text: TOKEN, guest_name: NAME },
      { hotel_id: "MSPWE", room_number: "214", source: "Medallia", review_date: "2026-11-12", cleanliness_score: 6, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z" },
      { hotel_id: "MSPWE", room_number: "", source: "medallia", review_date: "2026-11-12", cleanliness_score: 2, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z", review_text: TOKEN },
      { hotel_id: "MSPWE", room_number: "305", source: "other", review_date: "2026-11-12", cleanliness_score: 1, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z" },
      { hotel_id: "MSPWE", room_number: "101", source: "medallia", review_date: "2026-11-02", cleanliness_score: 9, cleanliness_scale: null, created_at: "2026-11-30T18:00:00Z" },
      { hotel_id: "MSPWE", room_number: "101", source: "medallia", review_date: "2026-11-03", cleanliness_score: 4, cleanliness_scale: 5, created_at: "2026-11-30T18:00:00Z" }
    ],
    inspections: [
      { hotel_id: "MSPWE", room_number: "214", inspected_at: "2026-11-19T15:00:00Z", failed_items: ["tub"], notes: TOKEN, attendant: NAME }
    ]
  }));
  const text = JSON.stringify(bundle);
  assert.equal(bundle.source, "live");
  assert.equal(text.includes(TOKEN), false);
  assert.equal(text.includes(NAME), false);
  assert.equal(bundle.health.some((item) => item.room === "999"), false);
  assert.equal(bundle.health.some((item) => item.hotel === "MSPAM"), false);
  assert.equal(bundle.health.some((item) => item.room === "108"), false);

  const room214 = row(bundle, "214", 30);
  assert.equal(room214.tickets, 3);
  assert.equal(room214.repeat, 1);
  assert.equal(room214.open, 1);
  assert.equal(room214.fails, 1);
  assert.equal(room214.reviews, 2);
  assert.equal(room214.clean, 70);
  assert.equal(room214.guest, undefined);

  const year = row(bundle, "214", 365);
  assert.equal(year.tickets, 4);
  assert.equal(year.repeat, 1);

  const room101 = row(bundle, "101", 30);
  assert.equal(room101.tickets, 1);
  assert.equal(room101.open, 1);
  assert.equal(room101.reviews, 2);
  assert.equal(room101.clean, 80);

  const room305 = row(bundle, "305", 30);
  assert.equal(room305.tickets, 0);
  assert.equal(room305.open, 1);
  assert.equal(room305.reviews, 0);
  assert.equal(room305.clean, null);

  assert.equal(bundle.meta.MSPWE.quore.state, "fresh");
  assert.equal(bundle.meta.MSPWE.merlin.state, "fresh");
  assert.equal(bundle.meta.MSPWE.merlin.unassigned, 1);
  assert.equal(bundle.turns.every((item) => item.cleaner === "" && item.inspector === ""), true);
  assert.equal(bundle.reviews.every((item) => item.cleaner === "" && item.guest === "" && item.tags.length === 0), true);
  assert.equal(bundle.inspections.some((item) => item.notes || item.failed_items), false);
  const html = health.notesHtml(bundle, "MSPWE", "en");
  assert.match(html, /stored Quore work orders/);
  assert.match(html, /Medallia room scores/);
  assert.match(html, /no stored room number/);
  assert.doesNotMatch(html, /Example rows/);
  assert.doesNotMatch(html, new RegExp(TOKEN));
});

test("a stale Medallia import hides scores and a stale Quore import keeps stored ticket counts", () => {
  const bundle = health.build(base({
    quoreImports: [{ hotel_id: "MSPWE", kind: "wo", created_at: "2026-11-25T18:41:00Z" }],
    workOrders: [
      { id: 2, hotel_id: "MSPWE", room_number: "214", category: "PTAC", status: "Open", created_at: "2026-11-20T15:00:00Z" }
    ],
    reviews: [
      { hotel_id: "MSPWE", room_number: "214", source: "medallia", review_date: "2026-11-02", cleanliness_score: 10, cleanliness_scale: 10, created_at: "2026-11-01T12:00:00Z", review_text: TOKEN }
    ]
  }));
  const room = row(bundle, "214", 30);
  assert.equal(bundle.meta.MSPWE.quore.state, "stale");
  assert.equal(bundle.meta.MSPWE.merlin.state, "stale");
  assert.equal(room.tickets, 1);
  assert.equal(room.open, 1);
  assert.equal(room.reviews, null);
  assert.equal(room.clean, null);
  assert.equal(bundle.reviews.length, 0);
  const html = health.notesHtml(bundle, "MSPWE", "en");
  assert.match(html, /Not current, last updated/);
  assert.match(html, /Quore work orders are not a current import/);
  assert.match(html, /Medallia room reviews are not a current import/);
  assert.doesNotMatch(html, /Example rows/);
  const es = health.notesHtml(bundle, "MSPWE", "es");
  assert.match(es, /No está actualizado, última actualización/);
});

test("missing feeds stay empty and a failed read does not become a zero", () => {
  const missing = health.build(base({ quoreImports: [], workOrders: [], reviews: [] }));
  assert.equal(missing.meta.MSPWE.quore.state, "missing");
  assert.equal(missing.meta.MSPWE.merlin.state, "missing");
  assert.equal(row(missing, "214", 30).tickets, 0);
  assert.equal(row(missing, "214", 30).reviews, null);
  assert.match(health.notesHtml(missing, "MSPWE", "en"), /No Quore work orders are stored/);
  assert.match(health.notesHtml(missing, "MSPWE", "en"), /No Medallia room reviews are stored/);

  const failed = health.build(base({
    reads: { workOrders: false, reviews: false, rooms: false, hotelkey: false, inspections: false },
    workOrders: [{ id: 1, hotel_id: "MSPWE", room_number: "214", category: "PTAC", status: "Open", created_at: "2026-11-20T15:00:00Z" }],
    reviews: [{ hotel_id: "MSPWE", room_number: "214", source: "medallia", review_date: "2026-11-18", cleanliness_score: 8, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z" }]
  }));
  assert.equal(failed.health.length, 0);
  assert.match(health.notesHtml(failed, "MSPWE", "en"), /could not be read/);
  assert.doesNotMatch(JSON.stringify(failed), /"room":"214"/);
});

test("HotelKey rooms and status are used only while the live feed is current", () => {
  const fresh = health.build(base({
    heartbeats: [{ hotel_id: "MSPWE", last_success_at: "2026-12-01T19:40:00Z" }],
    hotelkeyRooms: [
      { hotel_id: "MSPWE", room_number: "400", hhq_code: "VD", observed_at: "2026-12-01T19:40:00Z" },
      { hotel_id: "MSPWE", room_number: "214", hhq_code: "VC", observed_at: "2026-12-01T19:40:00Z" }
    ]
  }));
  assert.equal(fresh.meta.MSPWE.hotelkey.state, "fresh");
  assert.equal(row(fresh, "400", 30).status, "VD");
  assert.equal(row(fresh, "214", 30).status, "VC");

  const staleBeat = health.build(base({
    heartbeats: [{ hotel_id: "MSPWE", last_success_at: "2026-11-25T22:45:00Z" }],
    hotelkeyRooms: [
      { hotel_id: "MSPWE", room_number: "400", hhq_code: "VD", observed_at: "2026-12-01T19:40:00Z" }
    ]
  }));
  assert.equal(staleBeat.meta.MSPWE.hotelkey.state, "stale");
  assert.equal(staleBeat.health.some((item) => item.room === "400"), false);
  assert.equal(row(staleBeat, "214", 30).status, "");
  assert.match(health.notesHtml(staleBeat, "MSPWE", "en"), /HotelKey room status is not current/);
  assert.match(health.notesHtml(staleBeat, "MSPWE", "en"), /Not current, last updated/);
});

test("the loader asks only for room fields and pages past the first thousand", async () => {
  const selected = [];
  const orders = [];
  for (let i = 0; i < 1001; i++) {
    orders.push({ id: i + 1, hotel_id: "MSPWE", room_number: i === 0 ? "214" : "", category: "PTAC", status: "Done", created_at: "2026-11-20T15:00:00Z" });
  }
  const tables = {
    work_orders: orders,
    guest_reviews: [{ hotel_id: "MSPWE", room_number: "214", source: "medallia", review_date: "2026-11-18", cleanliness_score: 8, cleanliness_scale: 10, created_at: "2026-11-30T18:00:00Z", review_text: TOKEN }],
    quore_imports: [{ hotel_id: "MSPWE", kind: "wo", created_at: "2026-11-30T18:00:00Z" }],
    rooms: [{ hotel_id: "MSPWE", room_number: "214" }],
    hotelkey_live_room_status: [],
    hotelkey_live_heartbeat: [],
    inspections: []
  };
  function client() {
    return {
      from: function (name) {
        const filters = [];
        const query = {
          select: function (cols) { selected.push(name + ":" + cols); return query; },
          eq: function (col, val) { filters.push(function (row) { return row[col] === val; }); return query; },
          in: function (col, vals) { filters.push(function (row) { return vals.indexOf(row[col]) >= 0; }); return query; },
          range: function (start, end) {
            const rows = (tables[name] || []).filter(function (row) {
              return filters.every(function (fn) { return fn(row); });
            });
            return Promise.resolve({ data: rows.slice(start, end + 1), error: null });
          }
        };
        return query;
      }
    };
  }
  const bundle = await health.load(client(), { hotels: ["MSPWE"], now: NOW });
  const asked = selected.join("\n");
  assert.match(asked, /guest_reviews:hotel_id,room_number,source,review_date,cleanliness_score,cleanliness_scale,created_at/);
  assert.doesNotMatch(asked, /review_text/);
  assert.doesNotMatch(asked, /description|guest_name|attendant|inspector|title/);
  assert.equal(selected.filter((item) => item.indexOf("work_orders:") === 0).length, 2);
  assert.equal(row(bundle, "214", 30).tickets, 1);
  assert.equal(row(bundle, "214", 30).clean, 80);
  assert.equal(JSON.stringify(bundle).includes(TOKEN), false);
  Object.keys(health.COLUMNS).forEach((name) => {
    assert.equal(health.COLUMNS[name].includes("review_text"), false);
    assert.equal(health.COLUMNS[name].includes("pin"), false);
  });
});

test("a signed-in hotel cannot fall back to the example rooms", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const bundle = html.slice(html.indexOf("function reportBundle()"), html.indexOf("function canSeeReports()"));
  const demoAt = bundle.indexOf("buildDemoReports()");
  assert.ok(bundle.indexOf("useRemote()") >= 0);
  assert.ok(demoAt > bundle.indexOf("useRemote()"));
  assert.match(bundle.slice(0, demoAt), /source:"live"/);
  assert.match(bundle.slice(0, demoAt), /return/);
  const loader = html.slice(html.indexOf("async function loadReportViews()"), html.indexOf("function reportNum"));
  assert.doesNotMatch(loader, /room_health/);
  assert.doesNotMatch(loader, /buildDemoReports/);
  assert.match(loader, /RoomHealth\.load/);
  assert.match(html, /<script src="room-health\.js"><\/script>/);
  assert.match(html, /Example rows for this demo\. They are not live Quore or Medallia data\./);
  assert.doesNotMatch(loader, /dbSelect\("guest_reviews"/);
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /\.\/room-health\.js/);
  const sql = fs.readFileSync(path.join(root, "supabase/recommended/room_health.sql"), "utf8");
  assert.match(sql, /security_invoker = true/);
  assert.match(sql, /room_health_quore/);
  assert.match(sql, /room_health_medallia/);
  assert.doesNotMatch(sql, /review_text/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.equal(fs.existsSync(path.join(root, "supabase/migrations/20261201_room_health.sql")), false);
  const migrations = fs.readdirSync(path.join(root, "supabase/migrations"));
  assert.equal(migrations.some((name) => /room_health/i.test(name)), false);
});
