const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const engine = require("../checklist-engine.js");
const brief = require("../daily-briefing.js");
const daily = require("../daily-assign.js");

const root = path.join(__dirname, "..");
const TODAY = "2026-12-01";
const YESTERDAY = "2026-11-30";

test("today's walk is that date, and a prior walk is not reused", () => {
  assert.equal(engine.walkPeriod(TODAY), TODAY);
  assert.equal(engine.walkPeriod(TODAY + "T15:00:00Z"), TODAY);
  assert.equal(engine.walkPeriod("Week of 11/30/2026"), "");
  const prior = {
    id: 4,
    walk_date: YESTERDAY,
    results: { items: [["Lobby", 1, ""]], areas: { Lobby: { d: true } } }
  };
  assert.equal(engine.pickTodayWalk([prior], TODAY), null);
  const fresh = engine.applyWalkDay({
    walk: [["Lobby", 1, "old"]],
    sbWalkDate: YESTERDAY,
    sbWalkId: 4
  }, [prior], TODAY);
  assert.equal(fresh.sbWalkId, null);
  assert.equal(fresh.sbWalkDate, "");
  assert.equal(fresh.areas, null);
  assert.deepEqual(fresh.walk, [["Lobby", 0, ""]]);
  const todayRow = {
    id: 9,
    walk_date: TODAY + "T00:00:00",
    results: { items: [["Lobby", 1, ""]], areas: { "Parking lot & landscape": { d: true } } }
  };
  const loaded = engine.applyWalkDay({ walk: [["Lobby", 0, ""]], sbWalkDate: "" }, [prior, todayRow], TODAY);
  assert.equal(loaded.sbWalkId, 9);
  assert.equal(loaded.sbWalkDate, TODAY);
  assert.equal(loaded.areas["Parking lot & landscape"].d, true);
  assert.equal(loaded.walk[0][1], 1);
  const kept = engine.applyWalkDay({ walk: [["Lobby", 1, ""]], sbWalkDate: TODAY }, [prior], TODAY);
  assert.equal(kept.sbWalkId, null);
  assert.equal(kept.walk[0][1], 1);
});

test("saving today's walk inserts a new row and does not move an older row's date", () => {
  assert.deepEqual(engine.walkSavePlan({ id: 4, date: YESTERDAY }, TODAY), {
    action: "insert", id: null, walk_date: TODAY
  });
  assert.deepEqual(engine.walkSavePlan({ id: null, date: "" }, TODAY), {
    action: "insert", id: null, walk_date: TODAY
  });
  const update = engine.walkSavePlan({ id: 9, date: TODAY }, TODAY);
  assert.equal(update.action, "update");
  assert.equal(update.id, 9);
  assert.equal(update.walk_date, null);
});

test("the walk screen is daily, and a finished day does not close the next day", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const engineSrc = fs.readFileSync(path.join(root, "checklist-engine.js"), "utf8");
  assert.match(html, /function walkDay\(\)/);
  assert.match(html, /Guide for today's walk/);
  assert.match(html, /CheckEngine\.applyWalkDay/);
  assert.match(html, /CheckEngine\.walkSavePlan/);
  assert.match(html, /CheckEngine\.pickTodayWalk/);
  assert.equal(html.includes("||walks[0]"), false);
  assert.equal(html.includes('pk("Weekly")'), false);
  assert.match(engineSrc, /Today's areas/);
  assert.equal(engineSrc.includes("Weekly areas"), false);
  assert.equal(engineSrc.includes('pk("Weekly")'), false);
  const walkFn = html.slice(html.indexOf("async function syncWalk"), html.indexOf("async function syncLists"));
  assert.match(walkFn, /walk_date:plan\.walk_date/);
  assert.equal(/dbUpdate\("property_walks",[^)]*walk_date/.test(walkFn), false);
  const wed = daily.plan(daily.exampleInput("2026-11-25"));
  const closed = daily.complete(wed, wed.find((row) => row.employee === "mspwe-gm" && row.kind === "walk").key, "Avery Cole");
  assert.ok(closed.filter((row) => row.kind === "walk" && row.hotel === "MSPWE").every((row) => row.completed));
  const next = daily.plan(daily.exampleInput("2026-11-26"));
  assert.equal(next.find((row) => row.employee === "mspwe-gm" && row.kind === "walk").completed, false);
  const assign = fs.readFileSync(path.join(root, "daily-assign.js"), "utf8");
  assert.match(assign, /finishMineWalk/);
  assert.match(assign, /complete_daily_assignment/);
  assert.equal(assign.includes("'MSPAM', walkWeekdayFallback: true"), false);
  assert.equal(assign.includes("'MSPMS', walkWeekdayFallback: true"), false);
});

test("a missed walk uses the Daily Briefing acknowledge path and stays until acknowledged", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261201_daily_property_walk.sql"), "utf8");
  assert.match(sql, /d\.kind in \('checklist', 'walk'\)/);
  assert.match(sql, /'Property walk'/);
  assert.match(sql, /'Recorrido de la propiedad'/);
  assert.match(sql, /on conflict \(assignment_id\) do nothing/);
  assert.match(sql, /acknowledged_at is null or n\.acknowledged_at >= v_day_start/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /update\s+public\.property_walks/i);
  assert.doesNotMatch(sql, /MSPAM/);
  assert.doesNotMatch(sql, /MSPMS/);
  const row = {
    assignmentId: "walk-1",
    person: "Avery Cole (EX)",
    checklistEn: "Property walk",
    checklistEs: "Recorrido de la propiedad",
    dueLabel: "5:00 PM"
  };
  const open = brief.missedHtml([row], "en");
  assert.match(open, /id="dbMissed"/);
  assert.match(open, /Missed checklists/);
  assert.match(open, /Property walk/);
  assert.match(open, /Acknowledge/);
  assert.match(brief.missedHtml([row], "es"), /Recorrido de la propiedad/);
  assert.match(brief.missedHtml([row], "es"), /Enterado/);
  assert.equal(brief.withoutAcknowledged([row], { "walk-1": { by: "Blake Morgan (EX)", at: "2026-12-01T22:00:00Z" } }).length, 0);
  const home = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  const order = home.slice(home.indexOf("function gmHomeOrder"), home.indexOf("function leaderKpiModel"));
  assert.ok(order.indexOf('"night_audit"') < order.indexOf('"checklists"'));
  assert.match(order, /"briefing", "night_audit", "checklists"/);
  const place = home.slice(home.indexOf("function placeGmBrief"), home.indexOf("function buildTop"));
  assert.ok(place.indexOf("var audit") < place.indexOf("var checks"));
  assert.match(place, /todayBox\.insertAdjacentHTML\("beforebegin", above\)/);
  const lists = fs.readFileSync(path.join(root, "mspwe-fd-lists.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(lists, /role === "GM" \|\| role === "AGM" \|\| role === "Above Property"/);
  assert.match(html, /t==="check"\|\|t==="ckhub"/);
  assert.match(html, /x!=="check"&&x!=="ckhub"/);
  assert.match(html, /class="walk-name"/);
});
