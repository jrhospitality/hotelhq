const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");
const reports = require("../room-reports.js");

const NOW = new Date("2026-12-01T20:00:00Z");
const SECRET = "SECRET_COMMENT_DO_NOT_KEEP";

function order(overrides) {
  return Object.assign({
    hotel_id: "MSPWE",
    room_number: "214",
    status: "Done",
    category: "PTAC",
    title: "PTAC filter",
    description: SECRET,
    created_at: "2026-11-20T18:00:00Z",
    updated_at: "2026-12-01T18:00:00Z"
  }, overrides);
}
function review(overrides) {
  return Object.assign({
    hotel_id: "MSPWE",
    room_number: "214",
    source: "medallia",
    review_date: "2026-11-25",
    cleanliness_score: 8,
    cleanliness_scale: 10,
    issue_tags: ["Bath"],
    review_text: SECRET,
    created_at: "2026-12-01T18:00:00Z"
  }, overrides);
}

test("a stored room number is digits only", () => {
  assert.equal(reports.storedRoom("214"), "214");
  assert.equal(reports.storedRoom(" 101 "), "101");
  assert.equal(reports.storedRoom("Lobby"), "");
  assert.equal(reports.storedRoom("101A"), "");
  assert.equal(reports.storedRoom(""), "");
  assert.equal(reports.storedRoom(null), "");
});

test("cleanliness uses the stored score and scale", () => {
  assert.equal(reports.cleanPct(8, 10), 80);
  assert.equal(reports.cleanPct(10, 10), 100);
  assert.equal(reports.cleanPct(8, null), null);
  assert.equal(reports.cleanPct(11, 10), null);
});

test("Golden Valley maps Quore tickets and Medallia rooms without comments or guessed rooms", () => {
  const built = reports.build({
    hotel: "MSPWE",
    now: NOW,
    workOrders: [
      order({ id: 1, created_at: "2026-11-10T12:00:00Z" }),
      order({ id: 2, created_at: "2026-11-22T12:00:00Z", status: "In Progress" }),
      order({ id: 3, room_number: "", location: "101", title: "Lobby door", category: "" }),
      order({ id: 4, hotel_id: "MSPAM", room_number: "305" }),
      order({ id: 5, room_number: "220", category: "TV", title: "TV", created_at: "2026-08-01T12:00:00Z" })
    ],
    reviews: [
      review({}),
      review({ room_number: "", review_date: "2026-11-20", cleanliness_score: 6 }),
      review({ source: "other", room_number: "301", cleanliness_score: 1 }),
      review({ hotel_id: "MSPMS", room_number: "118" })
    ],
    inspections: [
      { hotel_id: "MSPWE", room_number: "214", failed_items: ["Dust"], inspected_at: "2026-11-18T15:00:00Z", notes: SECRET }
    ]
  });
  const text = JSON.stringify(built);
  assert.equal(text.includes(SECRET), false);
  assert.equal(text.includes("Maria"), false);
  assert.equal(text.includes("Lobby"), false);
  assert.equal(built.source, "live");
  assert.equal(built.quore.state, "fresh");
  assert.equal(built.merlin.state, "fresh");
  const month = built.health.find((row) => row.room === "214" && row.days === 30);
  assert.ok(month);
  assert.equal(month.tickets, 2);
  assert.equal(month.repeat, 1);
  assert.equal(month.open, 1);
  assert.equal(month.reviews, 1);
  assert.equal(month.clean, 80);
  assert.equal(month.fails, 1);
  assert.equal(built.health.some((row) => row.room === "101" || row.room === "305" || row.room === "301"), false);
  assert.equal(built.turns.some((row) => row.room === "220" && row.age <= 30), false);
  assert.ok(built.health.some((row) => row.room === "220" && row.days === 365 && row.tickets === 1));
  assert.equal(built.unassignedOrders.filter((row) => row.age <= 30).length, 1);
  assert.equal(built.reviews[0].cleaner, "");
  assert.equal(built.people.length, 0);
  const notes = reports.notes(built, "en", 30);
  assert.match(notes.join(" "), /1 work orders in this window have no stored room number/);
  assert.match(notes.join(" "), /1 room scores in this window have no stored room number/);
});

test("a stale Merlin import hides room scores and a stale Quore import hides tickets", () => {
  const stale = reports.build({
    hotel: "MSPWE",
    now: NOW,
    workOrders: [order({ updated_at: "2026-11-20T12:00:00Z", created_at: "2026-11-20T12:00:00Z" })],
    reviews: [review({ created_at: "2026-11-20T12:00:00Z" })],
    inspections: []
  });
  assert.equal(stale.quore.state, "stale");
  assert.equal(stale.merlin.state, "stale");
  assert.equal(stale.health.length, 0);
  assert.equal(stale.turns.length, 0);
  assert.equal(stale.reviews.length, 0);
  const notes = reports.notes(stale, "en", 30).join(" ");
  assert.match(notes, /Quore: Not current, last updated .+ CT/);
  assert.match(notes, /Merlin: Not current, last updated .+ CT/);
  const quoreOnly = reports.build({
    hotel: "MSPWE",
    now: NOW,
    workOrders: [order({})],
    reviews: [review({ created_at: "2026-11-01T12:00:00Z" })],
    inspections: []
  });
  const row = quoreOnly.health.find((item) => item.room === "214" && item.days === 30);
  assert.equal(row.tickets, 1);
  assert.equal(row.reviews, null);
  assert.equal(row.clean, null);
});

test("Hampton and SpringHill reporting stays off and empty reads are not example rooms", () => {
  const other = reports.build({
    hotel: "MSPAM",
    now: NOW,
    workOrders: [order({ hotel_id: "MSPAM", room_number: "305" })],
    reviews: [review({ hotel_id: "MSPAM", room_number: "305" })]
  });
  assert.equal(other.source, "off");
  assert.equal(other.health.length, 0);
  assert.match(reports.notes(other, "en").join(" "), /Reporting is not live for this hotel/);
  const empty = reports.build({ hotel: "MSPWE", now: NOW, workOrders: [], reviews: [], inspections: [] });
  assert.equal(empty.health.length, 0);
  assert.equal(empty.quore.state, "missing");
  assert.equal(empty.merlin.state, "missing");
  assert.match(reports.notes(empty, "en").join(" "), /No Quore work orders are stored/);
  assert.match(reports.notes(empty, "en").join(" "), /No Merlin room scores are stored/);
  const unread = reports.build({ hotel: "MSPWE", now: NOW, quoreReadable: false, merlinReadable: false, workOrders: null, reviews: null });
  assert.equal(unread.quore.state, "unavailable");
  assert.equal(unread.health.length, 0);
});

test("scorecard names come only from a stored name, never a uuid", () => {
  const built = reports.build({
    hotel: "MSPWE",
    now: NOW,
    workOrders: [],
    reviews: [],
    inspections: [],
    turns: [
      { hotel_id: "MSPWE", cleaned_by: "11111111-1111-1111-1111-111111111111", cleaned_at: "2026-11-28T15:00:00Z", clean_score: 90 },
      { hotel_id: "MSPWE", cleaner: "Sample Keeper", cleaned_at: "2026-11-28T15:00:00Z", clean_score: 80, passed: false }
    ]
  });
  assert.equal(built.people.some((row) => String(row.name).includes("1111")), false);
  const keeper = built.people.find((row) => row.name === "Sample Keeper" && row.days === 30);
  assert.ok(keeper);
  assert.equal(keeper.role, "Housekeeper");
  assert.equal(keeper.cleaned, 1);
  assert.equal(keeper.rate, 100);
});

test("the live page does not load the missing room_health view or guest comment text", () => {
  const index = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sw = fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8");
  assert.match(index, /<script src="room-reports\.js"><\/script>/);
  assert.match(sw, /"\.\/room-reports\.js"/);
  assert.match(index, /function reportingLive\(\)/);
  assert.match(index, /readReportTable\("work_orders",cols\.workOrders,hotel\)/);
  assert.match(index, /readReportTable\("guest_reviews",cols\.reviews,hotel\)/);
  assert.equal(index.includes('dbSelect("room_health"'), false);
  assert.equal(index.includes('dbSelect("guest_reviews"'), false);
  assert.equal(reports.COLUMNS.reviews.includes("review_text"), false);
  assert.equal(reports.COLUMNS.workOrders.includes("description"), false);
  assert.equal(reports.COLUMNS.inspections.includes("notes"), false);
  assert.match(index, /if\(reportingLive\(\)\)/);
  assert.match(index, /id="fcEmpty"/);
  assert.match(index, /Labor hours are not loaded yet/);
  assert.match(index, /Punch examples stay off while you are signed in/);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/examples/room_health_live.example.sql"), "utf8");
  assert.match(sql, /Do not apply/);
  assert.match(sql, /security_invoker = true/);
  assert.match(sql, /hotel_id = 'MSPWE'/);
  assert.equal(sql.includes("review_text"), false);
  assert.equal(sql.includes(SECRET), false);
});
