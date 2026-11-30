const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const freshness = require("../feed-freshness.js");

const root = path.join(__dirname, "..");
const NOW = new Date("2026-11-30T20:48:00-06:00"); // 2:48 PM CT
const FRESH_LIVE = new Date("2026-11-30T20:30:00-06:00"); // 18 min ago
const STALE_LIVE = new Date("2026-11-25T22:45:00-06:00"); // Nov 25, 10:45 PM CT
const FRESH_DAILY = new Date("2026-11-29T12:00:00-06:00"); // 32.8 hours ago
const STALE_DAILY = new Date("2026-11-28T08:00:00-06:00"); // 54.8 hours ago

test("HotelKey live is stale after 30 minutes and daily imports after 36 hours", () => {
  assert.equal(freshness.thresholdMs("hotelkey_live"), 30 * 60 * 1000);
  assert.equal(freshness.thresholdMs("night_audit"), 36 * 60 * 60 * 1000);
  assert.equal(freshness.thresholdMs("closed_folio"), 36 * 60 * 60 * 1000);
  assert.equal(freshness.thresholdMs("str_fair_share"), 36 * 60 * 60 * 1000);
  assert.equal(freshness.thresholdMs("labor_he"), 36 * 60 * 60 * 1000);
  assert.equal(freshness.thresholdMs("guest_survey"), 36 * 60 * 60 * 1000);
  assert.equal(freshness.isFresh({ feed: "hotelkey_live", lastUpdated: FRESH_LIVE, now: NOW }), true);
  assert.equal(freshness.isStale({ feed: "hotelkey_live", lastUpdated: STALE_LIVE, now: NOW }), true);
  assert.equal(freshness.isFresh({ feed: "hotelkey_live", lastUpdated: new Date("2026-11-30T20:17:00-06:00"), now: NOW }), false);
  assert.equal(freshness.isFresh({ feed: "night_audit", lastUpdated: FRESH_DAILY, now: NOW }), true);
  assert.equal(freshness.isStale({ feed: "guest_survey", lastUpdated: STALE_DAILY, now: NOW }), true);
  assert.equal(freshness.isStale({ feed: "labor_he", lastUpdated: FRESH_DAILY, now: NOW }), false);
});

test("heartbeat last_success_at wins over observed_at, and a missing stamp is not stale", () => {
  const stamp = freshness.liveStamp(
    { last_success_at: "2026-11-25T22:45:00-06:00", last_run_at: "2026-11-30T14:40:00-06:00" },
    "2026-11-30T14:40:00-06:00"
  );
  assert.equal(stamp.toISOString(), new Date("2026-11-25T22:45:00-06:00").toISOString());
  assert.equal(freshness.isStale({
    feed: "hotelkey_live",
    heartbeat: { last_success_at: "2026-11-25T22:45:00-06:00" },
    observedAt: "2026-11-30T14:40:00-06:00",
    now: NOW
  }), true);
  assert.equal(freshness.isFresh({
    feed: "hotelkey_live",
    heartbeat: { last_success_at: null },
    observedAt: "2026-11-30T20:30:00-06:00",
    now: NOW
  }), true);
  assert.equal(freshness.statusOf({ feed: "hotelkey_live", now: NOW }).state, "missing");
  assert.equal(freshness.isStale({ feed: "hotelkey_live", now: NOW }), false);
  assert.equal(freshness.hideStale({ feed: "hotelkey_live", lastUpdated: STALE_LIVE, now: NOW }, 72), null);
  assert.equal(freshness.hideStale({ feed: "hotelkey_live", lastUpdated: FRESH_LIVE, now: NOW }, 72), 72);
});

test("demo and example data stay fresh even when the stamp is old", () => {
  const stale = { feed: "hotelkey_live", lastUpdated: STALE_LIVE, now: NOW };
  assert.equal(freshness.isStale(stale), true);
  assert.equal(freshness.isFresh(Object.assign({ demo: true }, stale)), true);
  assert.equal(freshness.isFresh(Object.assign({ origin: "example" }, stale)), true);
  assert.equal(freshness.isFresh(Object.assign({ origin: "demo" }, stale)), true);
  assert.equal(freshness.isFresh(Object.assign({ mode: "demo" }, stale)), true);
  assert.equal(freshness.isFresh(Object.assign({ cfg: { mode: "demo" } }, stale)), true);
  assert.equal(freshness.isStale(Object.assign({ mode: "live" }, stale)), true);
  assert.equal(freshness.hideStale(Object.assign({ demo: true }, stale), "118"), "118");
});

test("stale note and feed issue copy are bilingual and use Central Time", () => {
  const noteEn = freshness.staleNote(STALE_LIVE, "en");
  const noteEs = freshness.staleNote(STALE_LIVE, "es");
  const whenEn = freshness.formatCt(STALE_LIVE, "en");
  const whenEs = freshness.formatCt(STALE_LIVE, "es");
  assert.match(whenEn, /Nov 25, 2026, 10:45\sPM CT/);
  assert.match(whenEs, /25 nov 2026, 10:45\s[p.m]+/i);
  assert.equal(whenEs.slice(-3), " CT");
  assert.equal(noteEn.en, "Not current, last updated " + whenEn);
  assert.equal(noteEs.es, "No está actualizado, última actualización " + whenEs);
  assert.equal(noteEn.text, noteEn.en);
  assert.equal(noteEs.text, noteEs.es);
  const html = freshness.staleNoteHtml(STALE_LIVE, "en");
  assert.match(html, /hhq-stale-note/);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /Not current, last updated/);
  assert.match(html, /CT/);
  const issue = freshness.feedIssue("hotelkey_live", STALE_LIVE, "en");
  assert.equal(issue.en, "Feed issue: HotelKey live, since " + whenEn);
  assert.equal(freshness.feedIssue("hotelkey_live", STALE_LIVE, "es").es, "Problema de fuente: HotelKey en vivo, desde " + whenEs);
  const issues = freshness.feedIssues([
    { feed: "hotelkey_live", lastUpdated: STALE_LIVE, now: NOW },
    { feed: "night_audit", lastUpdated: FRESH_DAILY, now: NOW }
  ], "en");
  assert.equal(issues.length, 1);
  assert.match(issues[0].en, /HotelKey live/);
  assert.equal(freshness.canSeeIssues("GM"), true);
  assert.equal(freshness.canSeeIssues("AGM"), true);
  assert.equal(freshness.canSeeIssues("Above Property"), true);
  assert.equal(freshness.canSeeIssues("JR Corporate"), true);
  assert.equal(freshness.canSeeIssues("Front Desk"), false);
  assert.equal(freshness.canSeeIssues("Housekeeping"), false);
  assert.equal(freshness.valueOrNote({ feed: "hotelkey_live", lastUpdated: STALE_LIVE, now: NOW }, "82%", "en"), noteEn.text);
});

test("a date-only daily stamp stays fresh through the next Chicago day plus the 36 hour buffer", () => {
  const stamp = freshness.dateOnlyStamp("2026-11-28", NOW);
  // 2026-11-28 becomes current at the start of 11/29 CT, stale 36 hours later (11/30 12:00 PM CT).
  assert.equal(freshness.isStale({ feed: "closed_folio", lastUpdated: stamp, now: new Date("2026-11-30T11:50:00-06:00") }), false);
  assert.equal(freshness.isStale({ feed: "closed_folio", lastUpdated: stamp, now: new Date("2026-11-30T12:01:00-06:00") }), true);
  assert.equal(freshness.isFresh({ feed: "night_audit", dateOnly: "2026-11-29", now: NOW }), true);
});

test("the app loads the guard and the service worker lists the new file", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(index, /<script src="feed-freshness\.js"><\/script>/);
  assert.ok(index.indexOf('src="feed-freshness.js"') < index.indexOf('src="daily-briefing.js"'));
  assert.ok(index.indexOf('src="feed-freshness.js"') < index.indexOf('src="guest-requests.js"'));
  assert.ok(index.indexOf('src="feed-freshness.js"') < index.indexOf('src="home-focus.js"'));
  assert.match(sw, /"\.\/feed-freshness\.js"/);
  const js = fs.readFileSync(path.join(root, "feed-freshness.js"), "utf8");
  assert.match(js, /hotelkey_live_heartbeat/);
  assert.match(js, /last_success_at/);
  assert.doesNotMatch(js, /service_role|SUPABASE_SERVICE|eyJ/);
  [
    "guest-requests.js",
    "fd-daily-briefing.js",
    "daily-briefing.js",
    "home-focus.js",
    "night-audit.js",
    "ar.js",
    "daily-labor.js",
    "guest-scores.js",
    "room-pm.js",
    "quick-tiles.js"
  ].forEach(function (file) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /FeedFreshness/);
  });
});

test("live occupancy keeps today's HotelKey row and ignores older null rows", () => {
  const rows = [
    { hotel_id: "MSPWE", business_date: "2026-11-30", occ_pct: "47.86", occupied: 56, total_rooms: 117, vacant: 61, ooo: 0, arrivals_expected: 28, departures_expected: 33, in_house: 28, observed_at: "2026-11-30T21:20:40Z" },
    { hotel_id: "MSPWE", business_date: "2026-11-29", occ_pct: null, occupied: null, total_rooms: 117, observed_at: "2026-11-30T05:55:05Z" },
    { hotel_id: "MSPWE", business_date: "2026-11-28", occ_pct: null, total_rooms: 117, observed_at: "2026-11-29T05:55:06Z" },
    { hotel_id: "MSPAM", business_date: "2026-11-30", occ_pct: 61.2, occupied: 80, total_rooms: 131, observed_at: "2026-11-30T21:18:00Z" }
  ];
  const picked = freshness.pickLiveOccupancy(rows);
  assert.equal(picked.MSPWE.occ, 47.86);
  assert.equal(picked.MSPWE.occupied, 56);
  assert.equal(picked.MSPWE.total, 117);
  assert.equal(picked.MSPWE.businessDate, "2026-11-30");
  assert.equal(picked.MSPAM.occ, 61.2);
  const reversed = freshness.pickLiveOccupancy(rows.slice().reverse());
  assert.equal(reversed.MSPWE.occ, 47.86);
  freshness.resetLive();
  freshness.applyOccupancyRows(rows.slice().reverse());
  assert.equal(freshness._state().occupancy.MSPWE.occ, 47.86);
  assert.equal(freshness._state().occupancy.MSPWE.occupied, 56);
});

test("occupancy percent format and live vs demo display picker", () => {
  assert.equal(freshness.formatOccPct(47.86), "47.9%");
  assert.equal(freshness.formatOccPct(42.74), "42.7%");
  assert.equal(freshness.formatOccPct(50 / 117 * 100), "42.7%");
  assert.equal(freshness.formatOccPct(68), "68%");
  assert.equal(freshness.formatOccPct(88), "88%");
  assert.equal(freshness.formatOccPct(null), null);
  const live = { occ: 47.86, occupied: 56, total: 117, arrivals: 28 };
  const demo = { occ: 68, arr: 42 };
  assert.equal(freshness.pickDisplayOccupancy(live, demo, { demo: false }).source, "live");
  assert.equal(freshness.pickDisplayOccupancy(live, demo, { demo: false }).occ, 47.86);
  assert.equal(freshness.pickDisplayOccupancy({ occ: null }, demo, { demo: false }), null);
  assert.equal(freshness.pickDisplayOccupancy(null, demo, { demo: true }).occ, 68);
  assert.equal(freshness.pickDisplayOccupancy(null, demo, { demo: true }).source, "demo");
  const stale = freshness.pickDisplayOccupancy(live, demo, { stale: true });
  assert.equal(stale.source, "live");
  assert.equal(stale.occ, 47.86);
  assert.equal(stale.stale, true);
  assert.equal(freshness.noLiveFeedText("en"), "No live feed");
  assert.equal(freshness.noLiveFeedText("es"), "Sin datos en vivo");
});

test("loadLive uses the app's lexical supabase client, not window.sb", () => {
  const js = fs.readFileSync(path.join(root, "feed-freshness.js"), "utf8");
  assert.match(js, /typeof sb !== "undefined" && sb && typeof sb\.from === "function"/);
  assert.match(js, /var client = sbClient\(\)/);
  assert.doesNotMatch(js, /if \(!root\.sb \|\| typeof root\.sb\.from !== "function"\)/);
});

test("occupancy caption keeps the last live percent when stale and never uses a bare dash", () => {
  freshness.resetLive();
  freshness._setDemoNow(false);
  freshness.setStamp("MSPWE", "hotelkey_live", STALE_LIVE);
  freshness.applyOccupancyRows([
    { hotel_id: "MSPWE", business_date: "2026-11-30", occ_pct: "50.43", occupied: 59, total_rooms: 117, observed_at: STALE_LIVE.toISOString() }
  ]);
  assert.equal(freshness.hasLiveFeed("MSPWE"), true);
  assert.equal(freshness.hasLiveFeed("MSPAM"), false);
  try {
    assert.equal(freshness.occupancyOf("MSPWE").occ, 50.43);
    assert.equal(freshness.isStaleFor("hotelkey_live", "MSPWE"), true);
    const cap = freshness.occupancyCaption("MSPWE", "en");
    assert.equal(cap.value, "50.4%");
    assert.equal(cap.stale, true);
    assert.match(cap.note, /Not current, last updated/);
    assert.match(cap.note, /CT/);
    assert.equal(freshness.occTodayText("MSPWE"), "50.4%");
    freshness.resetLive();
    freshness._setDemoNow(false);
    const missing = freshness.occupancyCaption("MSPAM", "en");
    assert.equal(missing.value, "No live feed");
    assert.equal(freshness.occTodayText("MSPAM"), "No live feed");
    assert.doesNotMatch(freshness.occTodayText("MSPAM"), /^—$/);
  } finally {
    freshness.resetLive();
  }
});
