const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const home = require("../home-focus.js");
const today = require("../today.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("an empty deep-clean list stays on the card and does not invent overdue rooms", () => {
  const missing = home.deepCleanModel({ loaded: false, rooms: {}, cycle: 90 }, "2026-12-01");
  assert.equal(missing.empty, true);
  assert.equal(missing.loaded, false);
  assert.equal(missing.overdue, 0);
  const notLoaded = home.deepCleanCardHtml(missing);
  assert.match(notLoaded, /id="hhqDeep"/);
  assert.match(notLoaded, /Deep cleans are not loaded/);
  assert.doesNotMatch(notLoaded, /overdue|atrasad/i);
  const cleared = home.applyDeepCleanRows({ cycle: 90, rooms: { "999": { last: "2020-01-01" } }, hist: [{ n: "999" }], ex: 1 }, [], []);
  assert.deepEqual(cleared.rooms, {});
  assert.deepEqual(cleared.hist, []);
  assert.equal(cleared.loaded, true);
  assert.equal(cleared.ex, 0);
  const onFile = home.deepCleanCardHtml(home.deepCleanModel(cleared, "2026-12-01"));
  assert.match(onFile, /No deep-clean rooms on file/);
  assert.doesNotMatch(onFile, /overdue|0 rooms|999/);
  global.LANG = "es";
  try {
    assert.match(home.deepCleanCardHtml(missing), /Las limpiezas profundas no están cargadas/);
    assert.match(home.deepCleanCardHtml(home.deepCleanModel(cleared, "2026-12-01")), /No hay cuartos de limpieza profunda registrados/);
  } finally {
    delete global.LANG;
  }
  assert.equal(home.cardIsEmpty({ id: "hhqDeep", text: "No deep-clean rooms on file.", rows: 0 }), false);
});

test("stored deep-clean rows keep real last-done dates and ignore rooms that were never stored", () => {
  const state = home.applyDeepCleanRows({ cycle: 90, rooms: {}, hist: [], ex: 1 }, [
    { room: "101", cycle_days: 90, last_done: "2026-06-01", assignee_label: "" },
    { room: "102", cycle_days: 90, last_done: null, assignee_label: "" }
  ], [
    { room: "101", event: "done", at: "2026-08-01T15:00:00Z" },
    { room: "202", event: "done", at: "2026-08-02T15:00:00Z" },
    { room: "101", event: "start", at: "2026-12-01T15:00:00Z" }
  ]);
  assert.equal(state.rooms["101"].last, "2026-06-01");
  assert.equal(state.rooms["101"].st, "prog");
  assert.equal(state.rooms["102"].last, "");
  assert.equal(state.rooms["202"], undefined);
  assert.deepEqual(state.hist.map((row) => row.n), ["101"]);
  const model = home.deepCleanModel(state, "2026-12-01");
  assert.equal(model.empty, false);
  assert.equal(model.rooms, 2);
  assert.equal(model.overdue, 1);
  assert.equal(model.undated, 1);
  assert.equal(model.inCycle, 0);
  const caughtUp = home.deepCleanModel({
    loaded: true,
    ex: 0,
    cycle: 90,
    rooms: { "101": { last: "2026-11-01" } }
  }, "2026-12-01");
  assert.equal(caughtUp.overdue, 0);
  assert.equal(caughtUp.inCycle, 1);
  const caughtHtml = home.deepCleanCardHtml(caughtUp);
  assert.match(caughtHtml, /id="hhqDeep"/);
  assert.match(caughtHtml, /0 overdue/);
  assert.match(caughtHtml, /1 in cycle/);
  const undated = home.deepCleanModel({
    loaded: true,
    cycle: 90,
    rooms: { "101": { last: "" }, "102": { last: null } }
  }, "2026-12-01");
  const undatedHtml = home.deepCleanCardHtml(undated);
  assert.match(undatedHtml, /No last-done dates stored/);
  assert.doesNotMatch(undatedHtml, /overdue/);
  const liveExample = home.deepCleanForHome({ ex: 1, loaded: true, rooms: { "101": { last: "2026-01-01" } }, cycle: 90 }, true);
  assert.deepEqual(liveExample.rooms, {});
  assert.equal(liveExample.loaded, false);
  assert.doesNotMatch(read("home-focus.js"), /daily_occupancy/);
  assert.doesNotMatch(read("quore-parity.js"), /daily_occupancy/);
});

test("PM completion stays visible with stored done and pace, and stays empty without stored tasks", () => {
  const empty = home.pmCompletionCardHtml({ empty: true, programs: [] });
  assert.match(empty, /id="hhqPm"/);
  assert.match(empty, /PM completion/);
  assert.match(empty, /Guestrooms this quarter/);
  assert.match(empty, /No guestroom PM tasks stored for this quarter/);
  assert.doesNotMatch(empty, /91\/117|0\/117/);
  const filled = home.pmCompletionCardHtml({
    empty: false,
    programs: [{ title_en: "Guestrooms", title_es: "Habitaciones", done: 1, total: 3, pace: "on_pace" }]
  });
  assert.match(filled, />1\/3</);
  assert.match(filled, /On pace/);
  assert.match(filled, /go\('pm'\)/);
  const behind = home.pmCompletionCardHtml({
    empty: false,
    programs: [{ title_en: "Guestrooms", title_es: "Habitaciones", done: 0, total: 10, pace: "behind" }]
  });
  assert.match(behind, /Behind/);
  global.LANG = "es";
  try {
    const esEmpty = home.pmCompletionCardHtml({ empty: true, programs: [] });
    assert.match(esEmpty, /Avance de PM/);
    assert.match(esEmpty, /Habitaciones este trimestre/);
    assert.match(esEmpty, /No hay tareas de PM de habitaciones guardadas este trimestre/);
    const esFilled = home.pmCompletionCardHtml({
      empty: false,
      programs: [{ title_en: "Guestrooms", title_es: "Habitaciones", done: 1, total: 3, pace: "behind" }]
    });
    assert.match(esFilled, /Atrasado/);
    assert.match(esFilled, /Habitaciones/);
  } finally {
    delete global.LANG;
  }
  assert.equal(home.cardIsEmpty({ id: "hhqPm", text: "No guestroom PM tasks stored for this quarter.", rows: 0 }), false);
});

test("GM, AGM, and housekeeping home keep the cards outside More", () => {
  const focus = read("home-focus.js");
  assert.deepEqual(home.gmHomeOrder(), ["night_audit", "briefing", "checklists", "ooo", "guest_issues", "chargebacks", "labor", "occupancy", "adr", "arrivals", "departures", "booked_today", "dirty", "parking", "ar"]);
  const stack = focus.slice(focus.indexOf("function placeGmBrief"), focus.indexOf("function buildTop"));
  assert.match(stack, /var above = audit \+ brief \+ checks \+ ooo \+ gi \+ cb \+ labor \+ deep \+ pm/);
  assert.match(focus, /QPX\.dcState/);
  assert.ok(stack.indexOf("NightAudit.homeHtml") < stack.indexOf("deepCleanCardHtml(liveDeepClean())"));
  assert.ok(stack.indexOf("deepCleanCardHtml(liveDeepClean())") < stack.indexOf("pmCompletionCardHtml(livePmCompletion())"));
  assert.ok(stack.indexOf("pmCompletionCardHtml(livePmCompletion())") < stack.indexOf("var above = audit"));
  const scorePlace = focus.slice(focus.indexOf('el.id === "gsHome"'), focus.indexOf('el.id === "gsHome"') + 700);
  assert.match(scorePlace, /insertAdjacentElement\("afterend", el\)/);
  assert.doesNotMatch(scorePlace, /beforebegin/);
  const fold = focus.slice(focus.indexOf("function fold("), focus.indexOf("function tidy"));
  assert.ok(fold.indexOf("placeHkDeep(top)") < fold.indexOf('more.id = "hhqMore"'));
  assert.match(fold, /el\.id === "hhqDeep" \|\| el\.id === "hhqPm"/);
  assert.equal(today.buildItems({ role: "GM", deep: 0 }).some((row) => row.go === "dc"), false);
  assert.equal(today.buildItems({ role: "Housekeeping", deep: 3 }).some((row) => row.en.indexOf("3 room") === 0), true);
  const pull = read("quore-parity.js");
  const qpPull = pull.slice(pull.indexOf("async function qpPull"), pull.indexOf("function qpWatch"));
  assert.match(qpPull, /deep_clean_rooms/);
  assert.match(qpPull, /deep_clean_events/);
  assert.match(qpPull, /HHQHome\.applyDeepCleanRows/);
  assert.doesNotMatch(qpPull, /\.insert\(|\.upsert\(|\.update\(/);
  const engine = read("checklist-engine.js");
  assert.doesNotMatch(engine, /last_done \|\| todayKey\(\)/);
  assert.match(engine, /HHQHome\.applyDeepCleanRows/);
  const html = read("index.html");
  assert.match(html, /HHQRoomPm\.section\(\)/);
  assert.match(html, /Equipment & area PMs/);
});
