const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const charts = require("../decision-charts.js");
const audit = require("../night-audit.js");
const scores = require("../guest-scores.js");
const fair = require("../fair-share.js");

test("money, percent, and per occupied room use one format", () => {
  assert.equal(charts.fmtMoney(110), "$110.00");
  assert.equal(charts.fmtMoney(224000), "$224,000.00");
  assert.equal(charts.fmtMoney(-2.5), "-$2.50");
  assert.equal(charts.fmtMoney(null), "—");
  assert.equal(charts.fmtPct(68.54), "68.5%");
  assert.equal(charts.fmtPct(null), "—");
  assert.equal(charts.fmtPor(2), "$2.00");
  assert.equal(charts.fmtIndex(105.84), "105.8");
});

test("pace chart reads night-audit lines and skips an empty feed", () => {
  const points = charts.pacePoints(audit.exampleFeed());
  assert.equal(points.origin, "example");
  assert.equal(points.lines.occupancy.today, 70);
  assert.equal(points.lines.adr.mtd, 108.25);
  assert.equal(points.lines.revpar.ytd, 75.86);
  assert.equal(charts.pacePoints({ connected: false, lines: [] }), null);
  assert.equal(charts.pacePoints(null), null);
});

test("guest score chart uses month-to-date facts and the published goals", () => {
  const facts = scores.examplePeriods("2026-11-16");
  const model = charts.scorePoints(facts, "MSPWE", scores);
  assert.equal(model.origin, "example");
  const overall = model.rows.find((row) => row.id === "overall_experience");
  const service = model.rows.find((row) => row.id === "overall_service");
  const bath = model.rows.find((row) => row.id === "bathroom_cleanliness");
  assert.equal(overall.goal, 83);
  assert.equal(overall.value, 81);
  assert.equal(service.goal, 88);
  assert.equal(bath.goal, 88);
  assert.equal(charts.FLOOR, 80);
  assert.equal(charts.scorePoints([], "MSPWE", scores).origin, "empty");
  assert.equal(charts.scorePoints(facts, "MSPAM", scores).origin, "empty");
});

test("fair share, labor, inspections, and occupancy trend stay on real rows", () => {
  const model = fair.buildDemo("2026-11-16");
  const rows = charts.fairPoints(fair.compare(model, "MSPWE", "t7"));
  assert.deepEqual(rows.map((row) => row.id), ["MPI", "ARI", "RGI"]);
  assert.ok(rows[0].index > 100);
  const labor = charts.laborPoints([{ n: "Maria (EX)", a: 38.5, p: 36 }, { n: "Skip" }]);
  assert.deepEqual(labor, [{ name: "Maria (EX)", actual: 38.5, plan: 36 }]);
  assert.equal(charts.laborExample(labor), true);
  assert.equal(charts.laborExample([{ name: "Ana Ruiz", actual: 8, plan: 8 }]), false);
  const insp = charts.inspPoints([
    { date: "2026-11-02", score: 92, room: "214" },
    { date: "2026-11-01", score: 80, room: "101" },
    { date: "2026-11-03", score: "nope" }
  ]);
  assert.deepEqual(insp.map((row) => row.date), ["2026-11-01", "2026-11-02"]);
  assert.equal(charts.occTrend([{ d: 0, occ: 68 }, { occ: null }, { d: 2, occ: 81 }]).length, 2);
  assert.equal(charts.occTrend([{ occ: 70 }]).length, 0);
});

test("empty states are bilingual and do not invent a market number", () => {
  const es = charts.emptyPanel({
    id: "hqMarket",
    lang: "es",
    en: "Market sales per occupied room",
    es: "Ventas de tienda por cuarto ocupado",
    emptyEn: "Market sales are not loaded yet.",
    emptyEs: "Todavía no hay ventas de tienda."
  });
  assert.match(es, /Ventas de tienda por cuarto ocupado/);
  assert.match(es, /Todavía no hay ventas de tienda/);
  assert.match(es, /hq-empty/);
  assert.doesNotMatch(es, /\$\d/);
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sw = fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8");
  assert.ok(html.indexOf('src="guest-scores.js"') < html.indexOf('src="decision-charts.js"'));
  assert.match(html, /href="readability\.css"/);
  assert.match(sw, /hotelhq-static-v2/);
  assert.match(sw, /\.\/decision-charts\.js/);
  assert.match(sw, /\.\/vendor\/chart\.umd\.min\.js/);
  const src = fs.readFileSync(path.join(__dirname, "../decision-charts.js"), "utf8");
  assert.match(src, /Chart\.getChart/);
  assert.match(src, /serial !== paintSerial/);
  assert.match(src, /parkCharts/);
  assert.match(src, /update\("none"\)/);
  assert.match(src, /animation: false/);
  assert.match(src, /_hqSrc === html/);
});

test("pace card keeps last night occupancy, ADR, and RevPAR and leaves out today's live occupancy", () => {
  const view = charts.paceOccupancyView({ today: 42.74, mtd: 58.7, ytd: 76.98 }, { occ: 47.86 });
  assert.equal(view.lastNight, 42.74);
  assert.equal(view.mtd, 58.7);
  assert.equal(view.ytd, 76.98);
  assert.equal(view.live, 47.86);
  assert.equal(charts.fmtPct(view.lastNight), "42.7%");
  const auditOnly = charts.paceOccupancyView({ today: 42.74, mtd: 58.7, ytd: 76.98 }, null);
  assert.equal(auditOnly.lastNight, 42.74);
  assert.equal(auditOnly.live, null);
  const src = fs.readFileSync(path.join(__dirname, "../decision-charts.js"), "utf8");
  assert.match(src, /paceOccupancyView\(points && points\.lines && points\.lines\.occupancy, null\)/);
  assert.match(src, /kpi\(occView\.lastNight != null \? fmtPct\(occView\.lastNight\) : "—", "Last night \(night audit\)", "Anoche \(auditoría\)", lang, "naudit"\)/);
  assert.match(src, /ADR last night/);
  assert.match(src, /RevPAR last night/);
  assert.match(src, /Last night occupancy, ADR, and RevPAR come from the night audit\. Rooms booked last night are that day's HotelKey bookings minus cancellations\./);
  assert.match(src, /Los cuartos reservados anoche son las reservas de HotelKey de ese día menos las cancelaciones\./);
  assert.match(src, /bookedYesterdayDisplay/);
  assert.match(src, /bookedYesterdayKpi/);
  assert.match(src, /Night audit occupancy/);
  assert.match(src, /Ocupación de la auditoría/);
  assert.match(src, /\[pace\.occView\.lastNight, pace\.occView\.mtd, pace\.occView\.ytd\]/);
  assert.doesNotMatch(src, /Occupancy today/);
  assert.doesNotMatch(src, /Occupancy is the live HotelKey figure/);
  assert.doesNotMatch(src, /La ocupación es la cifra en vivo de HotelKey/);
  assert.doesNotMatch(src, /occupancyOf/);
  assert.doesNotMatch(src, /occView\.todayValue/);
  assert.doesNotMatch(src, /occView\.todaySource/);
  assert.doesNotMatch(src, /occView\.live/);
  assert.doesNotMatch(src, /room night/i);
  assert.doesNotMatch(src, /Same Day Bookings/);
  const fresh = charts.bookedYesterdayKpi({
    stale: false, net: 77, booked: 86, cancelled: 9, dateEn: "Nov 30, 2026", dateEs: "30 nov 2026"
  }, "en");
  assert.match(fresh, /data-kpi="booked-yesterday"/);
  assert.match(fresh, />77</);
  assert.match(fresh, /86 booked − 9 cancelled/);
  assert.match(fresh, /Rooms booked last night · Nov 30, 2026/);
  assert.doesNotMatch(fresh, /room night/i);
  const es = charts.bookedYesterdayKpi({
    stale: false, net: 77, booked: 86, cancelled: 9, dateEn: "Nov 30, 2026", dateEs: "30 nov 2026"
  }, "es");
  assert.match(es, /Cuartos reservados anoche · 30 nov 2026/);
  assert.match(es, /86 reservados − 9 cancelados/);
  const stale = charts.bookedYesterdayKpi({
    stale: true,
    dateEn: "Nov 30, 2026",
    dateEs: "30 nov 2026",
    noteEn: "Not current, last updated Nov 30, 2026, 11:10 PM CT",
    noteEs: "No está actualizado, última actualización 30 nov 2026, 11:10 p.m. CT",
    net: 77,
    booked: 86,
    cancelled: 9
  }, "en");
  assert.match(stale, /Not current, last updated Nov 30, 2026, 11:10 PM CT/);
  assert.doesNotMatch(stale, />77</);
  assert.doesNotMatch(stale, /86 booked/);
  assert.equal(charts.bookedYesterdayKpi(null, "en"), "");
});
