const test = require("node:test");
const assert = require("node:assert/strict");
const brief = require("../daily-briefing.js");

test("briefing keeps only sections that have a real value", () => {
  const full = brief.sections({
    occ: 81,
    arrivals: 40,
    departures: null,
    laborActual: 42.5,
    laborPlan: 40,
    openWo: 3,
    overdueWo: 1,
    meetings: ["10:00 Sample Board"],
    leads: ["New · Ada"],
    alerts: ["1 overdue work orders"]
  });
  assert.deepEqual(full.map((row) => row.id), ["occ", "travel", "labor", "wo", "meet", "leads", "alerts"]);
  assert.equal(full.find((row) => row.id === "travel").rows.some((row) => row.en === "Departures"), false);
  assert.equal(full.find((row) => row.id === "occ").value, "81%");
  const empty = brief.sections({ occ: null, arrivals: null, departures: "", meetings: [], leads: [], alerts: [] });
  assert.deepEqual(empty, []);
});

test("spanish labels exist for the briefing title", () => {
  const fs = require("node:fs");
  const src = fs.readFileSync(require("node:path").join(__dirname, "../daily-briefing.js"), "utf8");
  assert.match(src, /Resumen diario/);
  assert.match(src, /No feeds are connected for this hotel/);
  assert.equal(src.includes("Nothing to report for this hotel today"), false);
  assert.match(src, /authRole\(\)/);
  assert.match(src, /u\.hotel/);
});

test("live and demo share the missing-feed wording", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const train = fs.readFileSync(path.join(root, "training.js"), "utf8");
  const ihg = fs.readFileSync(path.join(root, "ihg-inspect.js"), "utf8");
  const audit = fs.readFileSync(path.join(root, "night-audit.js"), "utf8");
  assert.equal(html.includes('authMode==="live"||imported'), false);
  assert.equal(html.includes('authMode==="live"||jget(IA'), false);
  assert.match(html, /Hotel Effectiveness is not connected, so this is not an all-clear/);
  assert.match(html, /Hotel Effectiveness punches are not connected, so this is not an all-clear/);
  assert.match(train, /Brand feed is not connected\. This is not an all-clear\./);
  assert.equal(train.includes("No brand file is waiting"), false);
  assert.match(ihg, /Room attendant list is not connected\. This is not an all-clear\./);
  assert.equal(ihg.includes("demoRoster"), false);
  const logic = audit.slice(audit.indexOf("function hasReport"), audit.indexOf("function streak"));
  assert.match(logic, /return "no_report"/);
  assert.equal(/authMode|HOTELHQ_CONFIG/.test(logic), false);
});

test("acknowledged missed checklists shrink into a collapsed group", () => {
  const brief = require("../daily-briefing.js");
  const open = brief.demoMissed();
  const done = brief.demoAckedSample();
  const en = brief.missedHtml(open.concat([done]), "en");
  const es = brief.missedHtml(open.concat([done]), "es");
  assert.match(en, /Missed checklists/);
  assert.match(en, /Jordan Lee \(EX\)/);
  assert.match(en, /Acknowledge/);
  assert.match(en, /hhq-ack-group/);
  assert.match(en, /Show acknowledged \(1\)/);
  assert.match(en, /hhq-ack-undo/);
  assert.match(en, /HHQBrief\.undoMiss/);
  assert.match(en, /Acknowledged by Avery Cole \(EX\) at/);
  assert.match(en, /Sam Reyes \(EX\)/);
  assert.ok(en.indexOf("Acknowledge") < en.indexOf("Show acknowledged (1)"));
  assert.match(es, /Listas no terminadas/);
  assert.match(es, /Enterado/);
  assert.match(es, /Mostrar enterados \(1\)/);
  assert.match(es, /Deshacer/);
  assert.match(es, /Enterado por Avery Cole \(EX\) a las/);
  assert.equal(brief.withoutAcknowledged(open.concat([done])).length, 1);
  assert.equal(brief.withoutAcknowledged(open, { demo: { by: "Avery Cole (EX)", at: "2026-11-27T23:05:00Z" } }).length, 0);
  brief.resetDemoAcks();
  assert.equal(brief.undoDemo("demo-acked"), true);
  const restored = brief.stampDemo(open.concat([done]));
  assert.equal(restored.find((row) => row.assignmentId === "demo-acked").ack, undefined);
  const back = brief.missedHtml(restored, "en");
  assert.match(back, /Sam Reyes \(EX\)/);
  assert.doesNotMatch(back, /hhq-ack-group/);
  assert.equal(brief.ackDemo("demo", "Avery Cole (EX)"), true);
  const again = brief.stampDemo(open.concat([done]));
  assert.equal(again.find((row) => row.assignmentId === "demo").ack.by, "Avery Cole (EX)");
  assert.equal(again.find((row) => row.assignmentId === "demo-acked").ack, undefined);
  brief.resetDemoAcks();
});

test("list function migration adds today's acknowledged rows without deleting notices", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130_list_mspwe_missed_including_acks.sql"), "utf8");
  assert.match(sql, /drop function if exists public\.list_mspwe_missed_checklists\(\)/);
  assert.match(sql, /acknowledged_name text/);
  assert.match(sql, /America\/Chicago/);
  assert.match(sql, /n\.acknowledged_at is null or n\.acknowledged_at >= v_day_start/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
});

test("briefing labels live occupancy separately from a forecast", () => {
  const live = brief.sections({ occ: "47.9%", occSource: "live", forecast: "54.7%" });
  assert.equal(live.find((row) => row.id === "occ").en, "Occupancy");
  assert.equal(live.find((row) => row.id === "occ").value, "47.9%");
  assert.equal(live.find((row) => row.id === "forecast").en, "Occupancy forecast");
  assert.equal(live.find((row) => row.id === "forecast").value, "54.7%");
  const forecastOnly = brief.sections({ occ: 68, occSource: "forecast" });
  assert.equal(forecastOnly.find((row) => row.id === "occ").en, "Occupancy forecast");
});

test("the work-order briefing tile is a keyboard-accessible jump to open work orders", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "../daily-briefing.js"), "utf8");
  assert.match(src, /function woWrap/);
  assert.match(src, /hhqOpenIssues/);
  assert.match(src, /db-wo-go/);
  assert.match(src, /canJumpWo/);
  assert.match(src, /aria-label/);
  assert.match(src, /liveCanOpenTab\("wo"\)/);
});


test("the briefing includes out-of-order rooms and keeps OOS labeled separately", () => {
  const rows = brief.sections({ occ: 50, ooo: 2, oos: 1, openWo: 3 });
  assert.deepEqual(rows.map((row) => row.id), ["occ", "ooo", "wo"]);
  assert.equal(rows.find((row) => row.id === "ooo").en, "Out of order");
  assert.equal(rows.find((row) => row.id === "ooo").es, "Fuera de servicio");
  assert.equal(rows.find((row) => row.id === "ooo").value, "2 OOO · 1 OOS");
  const onlyOoo = brief.sections({ ooo: 0 });
  assert.equal(onlyOoo.find((row) => row.id === "ooo").value, "0");
});

test("live missed-checklist loading uses the app supabase client, not only window.sb", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../daily-briefing.js"), "utf8");
  assert.match(src, /function sbClient/);
  assert.match(src, /typeof sb !== "undefined" && sb && typeof sb\.rpc === "function"/);
  assert.match(src, /root\.sb && typeof root\.sb\.rpc === "function"/);
  assert.match(src, /var client = sbClient\(\)/);
  assert.doesNotMatch(src, /root\.sb\.rpc\("list_mspwe_missed_checklists"\)/);
  assert.doesNotMatch(src, /root\.sb\.rpc\("acknowledge_mspwe_missed_checklist"/);
  assert.match(src, /client\.rpc\("list_mspwe_missed_checklists"\)/);
  assert.match(src, /client\.rpc\("acknowledge_mspwe_missed_checklist"/);
  assert.match(src, /hhqOpenRooms\(\{tab:'rooms',filter:'ooo'\}\)/);
});


test("the GM briefing weather block shows the National Weather Service feed or a not-current note", () => {
  const weather = require("../fd-weather.js");
  weather.forget();
  const missing = brief.weatherSection("MSPWE", { lang: "en", demo: false });
  assert.match(missing, /id="dbWeather"/);
  assert.match(missing, /Weather/);
  assert.match(missing, /Not current/);
  assert.match(missing, /National Weather Service/);
  assert.doesNotMatch(missing, /API key|°F|EXAMPLE/);
  weather.rememberSummary({ line: "46°F, Clear", forecast: "Today: Partly Sunny, high 55°F." }, Date.now());
  const live = brief.weatherSection("MSPWE", { lang: "en", demo: false });
  assert.match(live, /46°F, Clear/);
  assert.match(live, /high 55°F/);
  assert.doesNotMatch(live, /Not current|EXAMPLE/);
  const other = brief.weatherSection("MSPAM", {
    lang: "en",
    demo: true,
    sample: "48°F, light rain this afternoon (EXAMPLE)"
  });
  assert.match(other, /EXAMPLE/);
  assert.match(other, /not on it yet/);
  assert.doesNotMatch(other, /46°F/);
  const home = brief.briefHomeHtml({ show: true, lang: "en", weather: live });
  assert.match(home, /id="dbWeather"/);
  assert.match(home, /46°F, Clear/);
  weather.forget();
});

test("the hotel GM home keeps a Daily Briefing shell, and the portfolio does not", () => {
  assert.equal(brief.showHomeBrief({ authRole: "GM", surfaceRole: "GM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "AGM", surfaceRole: "GM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "AGM", surfaceRole: "AGM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "Above Property", surfaceRole: "GM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "JR Corporate", surfaceRole: "AGM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "above_property", surfaceRole: "gm", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "GM", surfaceRole: "GM", portfolio: false }), true);
  assert.equal(brief.showHomeBrief({ authRole: "Above Property", surfaceRole: "GM", portfolio: true }), false);
  assert.equal(brief.showHomeBrief({ authRole: "JR Corporate", surfaceRole: "Above Property", portfolio: true }), false);
  assert.equal(brief.showHomeBrief({ authRole: "Above Property", surfaceRole: "Front Desk", portfolio: false }), false);
  assert.equal(brief.showHomeBrief({ authRole: "Front Desk", surfaceRole: "Front Desk", portfolio: false }), false);
  assert.equal(brief.showHomeBrief({ authRole: "Housekeeping", surfaceRole: "GM", portfolio: false }), false);
  const empty = brief.briefHomeHtml({ show: true, lang: "en" });
  assert.match(empty, /id="hhqBrief"/);
  assert.match(empty, /Daily Briefing/);
  assert.match(empty, /Full briefing/);
  assert.match(empty, /go\('dbrief'\)/);
  assert.doesNotMatch(empty, /hhq-brief-grid/);
  assert.doesNotMatch(empty, /all-clear|Nothing to report/i);
  const es = brief.briefHomeHtml({ show: true, lang: "es", collapsed: true });
  assert.match(es, /Resumen diario/);
  assert.match(es, /Resumen completo/);
  assert.match(es, /Mostrar/);
  assert.equal(brief.briefHomeHtml({ show: false, lang: "en" }), "");
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../daily-briefing.js"), "utf8");
  const fn = src.slice(src.indexOf("function inlineHtml"), src.indexOf("root.HHQBrief.inlineHtml"));
  assert.match(fn, /showHomeBrief/);
  assert.match(fn, /corporatePortfolioNow/);
  assert.match(fn, /briefHomeHtml/);
  assert.match(fn, /reviewBlock\(hotel\)/);
  assert.doesNotMatch(fn, /if \(!blocks\.length && !missed\) return ""/);
  assert.doesNotMatch(fn, /role !== "GM" && role !== "AGM"/);
  const withReviews = brief.briefHomeHtml({ show: true, lang: "en", reviews: "<section id=\"dbReviews\"></section>" });
  assert.ok(withReviews.indexOf("Full briefing") < withReviews.indexOf("dbReviews"));
  assert.match(withReviews, /id="hhqBrief"/);
});

test("briefing arrivals and departures show remaining vs total when the feed has both", () => {
  const rows = brief.sections({ arrivals: 30, arrivalsRemaining: null, departures: 33, departuresRemaining: 0 });
  const travel = rows.find((row) => row.id === "travel");
  assert.equal(travel.rows.find((row) => row.en === "Arrivals").value, "30");
  assert.equal(travel.rows.find((row) => row.en === "Departures").value, "0 of 33");
});
