const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const drill = require("../drill.js");
const closed = require("../work-order-closed.js");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const brief = fs.readFileSync(path.join(root, "daily-briefing.js"), "utf8");
const focus = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
const glance = fs.readFileSync(path.join(root, "glance-home.js"), "utf8");
const scores = fs.readFileSync(path.join(root, "guest-scores.js"), "utf8");
const ar = fs.readFileSync(path.join(root, "ar.js"), "utf8");

function env(extra) {
  return Object.assign({
    role: "GM",
    name: "Avery Cole",
    live: false,
    lang: "en",
    tab: "home",
    canSeeAll: true,
    ownOnly: false,
    revenue: true,
    canTab: function () { return true; },
    canHotel: function () { return true; }
  }, extra || {});
}

test("every named dashboard count has a destination", () => {
  const ids = drill.catalog().map((row) => row.id);
  ["wo-open", "wo-overdue", "pm-overdue", "pm-due", "check-missed", "rooms-ooo", "rooms-dirty", "ar-over90", "gss", "adr", "revpar", "labor", "occ", "naudit", "leads", "dc-overdue", "gi", "health", "scorecard"].forEach((id) => {
    assert.equal(ids.indexOf(id) >= 0, true, id);
  });
  const es = drill.catalog().filter((row) => !row.es);
  assert.equal(es.length, 0);
});

test("overdue PMs, open work orders, out of order rooms, and AR over 90 open filtered screens", () => {
  const pm = drill.open("pm-overdue", env());
  assert.equal(pm.ok, true);
  assert.equal(pm.tab, "pm");
  assert.equal(pm.state.pmf, "overdue");
  assert.equal(pm.back, "home");
  const wo = drill.open({ id: "wo-open", focus: "44" }, env());
  assert.equal(wo.tab, "wo");
  assert.equal(wo.state.wof, "open");
  assert.equal(wo.state.woOpenId, "44");
  const rooms = drill.open({ id: "rooms-ooo", hotel: "MSPWE" }, env());
  assert.equal(rooms.tab, "rooms");
  assert.equal(rooms.state.board, "ooo");
  assert.equal(rooms.hotel, "MSPWE");
  const aging = drill.open({ id: "ar-bucket", bucket: "over_90", hotel: "MSPWE" }, env());
  assert.equal(aging.tab, "ar");
  assert.equal(aging.state.arBucket, "over_90");
  const gss = drill.open({ id: "gss", period: "2026-11", metric: "itr" }, env());
  assert.equal(gss.tab, "gscores");
  assert.equal(gss.state.gsMonth, "2026-11");
  assert.equal(gss.state.gsMetric, "itr");
});

test("revenue figures stay off roles that cannot see them, and a denied hotel is not switched", () => {
  const desk = drill.open("adr", env({ role: "Front Desk", revenue: false }));
  assert.equal(desk.ok, false);
  assert.equal(desk.reason, "revenue");
  const blockedHotel = drill.open({ id: "rooms-dirty", hotel: "MSPAM" }, env({ canHotel: function () { return false; } }));
  assert.equal(blockedHotel.ok, true);
  assert.equal(blockedHotel.hotel, "");
  const noWo = drill.open("wo-open", env({ canTab: function () { return false; }, tab: "home" }));
  assert.equal(noWo.ok, false);
});

test("missed checklists keep a staff member on their own rows and drop example rows on live", () => {
  const rows = [
    { assignmentId: "1", person: "Avery Cole", checklistEn: "AM list", checklistEs: "Lista AM", dueLabel: "3 PM" },
    { assignmentId: "2", person: "Jordan Lee (EX)", checklistEn: "PM list", checklistEs: "Lista PM", dueLabel: "11 PM" },
    { assignmentId: "3", person: "Sam Reyes", checklistEn: "Audit", checklistEs: "Auditoría", dueLabel: "6 AM" }
  ];
  const own = drill.detailRows("missed", {}, env({
    role: "Front Desk",
    canSeeAll: false,
    ownOnly: true,
    name: "Avery Cole",
    live: true,
    missed: rows
  }));
  assert.equal(own.length, 1);
  assert.match(own[0].title, /Avery Cole/);
  assert.equal(own[0].drill, "my");
  const liveLead = drill.detailRows("missed", {}, env({ live: true, canSeeAll: true, ownOnly: false, missed: rows }));
  assert.equal(liveLead.length, 2);
  assert.equal(liveLead.some((row) => /\(EX\)/.test(row.title)), false);
  const demo = drill.detailRows("missed", { focus: "2" }, env({ live: false, missed: rows }));
  assert.equal(demo.length, 1);
  assert.match(demo[0].title, /Jordan Lee/);
});

test("ADR detail is empty on live when the only figures are examples", () => {
  const rows = drill.detailRows("adr", {}, env({
    live: true,
    pace: { example: true, adr: { today: "$100.00", mtd: "$110.00", ytd: "$120.00" } }
  }));
  assert.equal(rows.length, 0);
  const shown = drill.detailRows("adr", { period: "mtd" }, env({
    live: false,
    pace: { example: false, adr: { today: "$100.00", mtd: "$110.00", ytd: "$120.00" } }
  }));
  assert.equal(shown.length, 1);
  assert.match(shown[0].title, /Month to date/);
  assert.equal(shown[0].meta, "$110.00");
});

test("work orders can show only overdue open tickets", () => {
  const today = "2026-12-15";
  const list = [
    { id: 1, s: "Open", due: "2026-12-01" },
    { id: 2, s: "Open", od: true },
    { id: 3, s: "Done", due: "2026-12-01" },
    { id: 4, s: "Open", due: "2026-12-20" }
  ];
  const ids = closed.visible(list, "overdue", 50, today).rows.map((row) => row.w.id);
  assert.deepEqual(ids, [1, 2]);
  assert.equal(closed.modeOf("overdue"), "overdue");
  assert.equal(closed.modeOf("nope"), "all");
});

test("dashboard markup points counts at those screens and keeps a way back", () => {
  assert.match(html, /src="drill\.js"/);
  assert.match(html, /t!=="hhqdetail"/);
  assert.match(html, /"hhqdetail"/);
  assert.match(html, /data-drill="pm-due"/);
  assert.match(html, /data-drill="rooms-dirty"/);
  assert.match(html, /data-drill="inv-low"/);
  assert.match(html, /data-drill="wo-open"/);
  assert.match(html, /S\.wof==="overdue"/);
  assert.match(html, /S\.pmf/);
  assert.match(brief, /data-drill="check-missed"/);
  assert.match(brief, /currentMissed/);
  assert.match(focus, /"pm-overdue"/);
  assert.match(focus, /"rooms-dirty"/);
  assert.match(focus, /hhqDrill\(\{id:'wo-overdue'\}\)/);
  assert.match(glance, /rooms-ooo/);
  assert.match(glance, /gss/);
  assert.match(glance, /naudit/);
  assert.match(scores, /data-drill="gss"/);
  assert.match(scores, /data-period/);
  assert.match(ar, /ar-bucket/);
  assert.match(ar, /Folio lines are not on it/);
  const back = drill.catalog().find((row) => row.id === "check-missed");
  assert.equal(back.es, "Listas no terminadas");
});
