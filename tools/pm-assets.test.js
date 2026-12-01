const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const pm = require("../pm-assets.js");

const root = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("generator load testing and AED logs are the retired PM names", () => {
  ["AEDs", "AED", "Monthly AEDs Log", "Generator Load Testing", "Weekly Generator Load Testing Log", "Prueba de carga del generador"].forEach(function (name) {
    assert.equal(pm.isRetiredPm(name), true, name);
  });
  assert.equal(pm.isRetiredPm("Fire extinguisher & AED cabinets"), false);
  assert.equal(pm.isRetiredPm("Fire extinguisher check"), false);
  assert.equal(pm.isRetiredPm("CPR and AED"), false);
  assert.equal(pm.isRetiredPm("CPR/AED"), false);
  assert.equal(pm.isRetiredPm("Where is the AED kept"), false);
  assert.equal(pm.isRetiredPm("Boiler inspection"), false);
  assert.equal(pm.isRetiredPm("Carbon Monoxide Monitors"), false);
});

test("the derived generator equipment row is retired and other equipment is not", () => {
  assert.equal(pm.isRetiredEquipment({ id: 4, tag: "derived-generator", type: "generator" }), true);
  assert.equal(pm.isRetiredEquipment({ tag: "AHU-1", type: "Air handler" }), false);
  assert.equal(pm.isRetiredEquipment({ tag: "PTAC-212", type: "PTAC", notes: "not a generator" }), false);
});

test("the PM catalog drops generator and AED items and keeps the rest", () => {
  const catalog = [
    { a: "Water heaters (3): burner, temp, pop valve, leaks", f: "Monthly", q: 1 },
    { a: "AEDs", f: "Monthly", q: 1 },
    { a: "Carbon Monoxide Monitors", f: "Monthly", q: 1 },
    { a: "Generator Load Testing", f: "Weekly", q: 1 },
    { a: "Fire extinguisher check", f: "Monthly", q: 1 }
  ];
  assert.deepEqual(pm.catalogItems(catalog).map(function (item) { return item.a; }), [
    "Water heaters (3): burner, temp, pop valve, leaks",
    "Carbon Monoxide Monitors",
    "Fire extinguisher check"
  ]);
});

test("an active generator or AED schedule is not shown and does not stay open", () => {
  const generator = { id: 12, title_en: "Weekly Generator Load Testing Log", area: "Weekly Generator Load Testing Log", active: true, frequency: "weekly" };
  const aed = { id: 41, title_en: "Monthly AEDs Log", area: "Monthly AEDs Log", active: true, frequency: "monthly" };
  const boiler = { id: 8, title_en: "Boiler inspection", area: "Boiler room", active: true, frequency: "monthly" };
  const hiddenBoiler = Object.assign({}, boiler, { active: false });
  assert.equal(pm.scheduleVisible(generator), false);
  assert.equal(pm.scheduleVisible(aed), false);
  assert.equal(pm.scheduleVisible(boiler), true);
  assert.equal(pm.scheduleVisible(hiddenBoiler), false);
  assert.equal(pm.taskOpen({ id: 1052, asset: "Generator Load Testing", done: false, status: "open" }), false);
  assert.equal(pm.taskOpen({ id: 1042, asset: "AEDs", done: false, status: "open" }), false);
  assert.equal(pm.taskOpen({ id: 1001, asset: "Weekly Generator Load Testing Log", done: false, status: "cancelled" }), false);
  assert.equal(pm.taskOpen({ id: 549, asset: "Monthly AEDs Log", done: true, status: "done" }), false);
  assert.equal(pm.taskOpen({ id: 70, asset: "Boiler inspection", done: false, status: "open" }), true);
  assert.equal(pm.taskCancelled({ status: "cancelled", done: false }), true);
  assert.equal(pm.taskCancelled({ status: "done", done: true }), false);
});

test("the shipped catalog and translations no longer contain those PMs", () => {
  const html = read("index.html");
  const quore = html.slice(html.indexOf("const QUORE="), html.indexOf("function QL("));
  assert.equal(quore.includes('"a": "AEDs"'), false);
  assert.equal(quore.includes('"a": "Generator Load Testing"'), false);
  assert.equal(quore.includes("Fire extinguisher & AED cabinets"), true);
  assert.equal(html.includes('"AEDs":"DEA"'), false);
  assert.equal(html.includes('"Generator Load Testing":"Prueba de carga del generador"'), false);
  assert.equal(html.includes('"Fire extinguisher & AED cabinets":"Gabinetes de extintor y DEA"'), true);
  assert.match(html, /<script src="pm-assets\.js"><\/script>\s*<script>/);
  assert.match(html, /function pmScheduleShown/);
  assert.match(html, /pmTextRetired\(s\.title_en\)/);
  assert.match(html, /HHQPmAssets\.catalogItems/);
  assert.match(html, /HHQPmAssets\.isRetiredEquipment/);
  assert.match(html, /HHQPmAssets\.taskCancelled/);
  assert.match(read("sw.js"), /"\.\/pm-assets\.js"/);
});

test("CPR training, Question of the Day, and unrelated generator code stay", () => {
  assert.match(read("training.js"), /CPR and AED/);
  assert.match(read("supabase/migrations/20261026_qotd_batch3.sql"), /Someone brings the AED/);
  assert.match(read("index.html"), /demo generator/);
  assert.match(read("shuttle.js"), /function rsGenerator/);
  assert.equal(read("index.html").includes("dicebear"), true);
});
