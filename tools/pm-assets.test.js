const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const pm = require("../pm-assets.js");

const root = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("generator, AED, and shuttle PM names are recognized without catching cabinets or training", () => {
  ["AEDs", "AED", "Monthly AEDs Log", "Generator Load Testing", "Weekly Generator Load Testing Log", "Prueba de carga del generador", "Public Area PM: Shuttle/Vehicles", "Public Area: Shuttle/Vehicles", "Shuttle/vehicles", "Shuttle y vehículos"].forEach(function (name) {
    assert.equal(pm.isRetiredPm(name), true, name);
  });
  assert.equal(pm.isRetiredPm("Fire extinguisher & AED cabinets"), false);
  assert.equal(pm.isRetiredPm("Fire extinguisher check"), false);
  assert.equal(pm.isRetiredPm("CPR and AED"), false);
  assert.equal(pm.isRetiredPm("CPR/AED"), false);
  assert.equal(pm.isRetiredPm("Where is the AED kept"), false);
  assert.equal(pm.isRetiredPm("Boiler inspection"), false);
  assert.equal(pm.isRetiredPm("Carbon Monoxide Monitors"), false);
  assert.equal(pm.isRetiredPm("Parking Lot"), false);
});

test("hiding applies only at Golden Valley", () => {
  assert.equal(pm.hiddenAt("MSPWE", "Weekly Generator Load Testing Log"), true);
  assert.equal(pm.hiddenAt("MSPWE", "Monthly AEDs Log"), true);
  assert.equal(pm.hiddenAt("MSPWE", "Public Area: Shuttle/Vehicles"), true);
  assert.equal(pm.hiddenAt("MSPAM", "Weekly Generator Load Testing Log"), false);
  assert.equal(pm.hiddenAt("MSPMS", "Monthly AEDs Log"), false);
  assert.equal(pm.hiddenAt("MSPAM", "Public Area PM: Shuttle/Vehicles"), false);
  assert.equal(pm.hiddenAt("MSPMS", "Shuttle/vehicles"), false);
  assert.equal(pm.scheduleVisible({ title_en: "Public Area: Shuttle/Vehicles", active: true }, "MSPWE"), false);
  assert.equal(pm.scheduleVisible({ title_en: "Public Area: Shuttle/Vehicles", active: true }, "MSPAM"), true);
  assert.equal(pm.scheduleVisible({ title_en: "Boiler inspection", active: true }, "MSPWE"), true);
  assert.equal(pm.scheduleVisible({ title_en: "Boiler inspection", active: false }, "MSPWE"), false);
  assert.equal(pm.taskOpen({ asset: "AEDs", done: false, status: "open" }, "MSPWE"), false);
  assert.equal(pm.taskOpen({ asset: "AEDs", done: false, status: "open" }, "MSPMS"), true);
  assert.equal(pm.taskOpen({ asset: "Public Area PM: Shuttle/Vehicles", done: false, status: "open" }, "MSPWE"), false);
  assert.equal(pm.taskOpen({ asset: "Monthly AEDs Log", done: true, status: "done" }, "MSPWE"), false);
  assert.equal(pm.taskOpen({ asset: "Boiler inspection", done: false, status: "open" }, "MSPWE"), true);
  assert.equal(pm.taskCancelled({ status: "cancelled", done: false }), true);
});

test("the derived generator is hidden only at Golden Valley", () => {
  const generator = { id: 4, tag: "derived-generator", type: "generator" };
  assert.equal(pm.hiddenEquipment("MSPWE", generator), true);
  assert.equal(pm.hiddenEquipment("MSPAM", generator), false);
  assert.equal(pm.hiddenEquipment("MSPMS", { tag: "VAN-1", type: "shuttle" }), false);
  assert.equal(pm.isRetiredEquipment({ tag: "AHU-1", type: "Air handler" }), false);
});

test("the MSPWE catalog filter drops those PMs and other hotels keep them", () => {
  const catalog = [
    { a: "Water heaters (3): burner, temp, pop valve, leaks", f: "Monthly" },
    { a: "AEDs", f: "Monthly" },
    { a: "Generator Load Testing", f: "Weekly" },
    { a: "Public Area PM: Shuttle/Vehicles", f: "Quarterly" },
    { a: "Carbon Monoxide Monitors", f: "Monthly" }
  ];
  assert.deepEqual(pm.catalogItems(catalog, "MSPWE").map(function (item) { return item.a; }), [
    "Water heaters (3): burner, temp, pop valve, leaks",
    "Carbon Monoxide Monitors"
  ]);
  assert.equal(pm.catalogItems(catalog, "MSPAM").length, 5);
  assert.equal(pm.catalogItems(catalog, "MSPMS").length, 5);
});

test("old Golden Valley overdue alerts stay off the open-alert list", () => {
  const note = function (body) {
    return { event: "pm_overdue", hotel_id: "MSPWE", payload: { en: { body: body }, es: { body: body } } };
  };
  assert.equal(pm.hiddenOverdueAlert(note("Weekly Generator Load Testing Log · Due: 2026-09-21")), true);
  assert.equal(pm.hiddenOverdueAlert(note("Monthly AEDs Log · Due: 2026-10-11")), true);
  assert.equal(pm.hiddenOverdueAlert(note("AEDs · Due: 2026-11-30")), true);
  assert.equal(pm.hiddenOverdueAlert(note("Generator Load Testing · Due: 2026-11-30")), true);
  assert.equal(pm.hiddenOverdueAlert(note("Public Area PM: Shuttle/Vehicles · Due: 2026-11-30")), true);
  assert.equal(pm.hiddenOverdueAlert(note("Boiler inspection · Due: 2026-12-01")), false);
  assert.equal(pm.hiddenOverdueAlert({ event: "pm_overdue", hotel_id: "MSPAM", payload: { en: { body: "AEDs · Due: 2026-11-30" } } }), false);
  assert.equal(pm.hiddenOverdueAlert({ event: "wo_assigned", hotel_id: "MSPWE", payload: { en: { body: "AEDs · Due: 2026-11-30" } } }), false);
  const html = read("index.html");
  assert.match(html, /HHQPmAssets\.hiddenOverdueAlert\(a\)/);
});

test("the MSPWE catalog no longer seeds those PMs, and shared walk items stay", () => {
  const html = read("index.html");
  const quore = html.slice(html.indexOf("const QUORE="), html.indexOf("function QL("));
  assert.equal(quore.includes('"a": "AEDs"'), false);
  assert.equal(quore.includes('"a": "Generator Load Testing"'), false);
  assert.equal(quore.includes('"a": "Public Area PM: Shuttle/Vehicles"'), false);
  assert.equal(quore.includes("Fire extinguisher & AED cabinets"), true);
  assert.equal(quore.includes("Shuttle/vehicles"), true);
  assert.match(html, /<script src="pm-assets\.js"><\/script>/);
  assert.match(html, /function pmTextRetired\(v, hotel\)/);
  assert.match(html, /pmTextRetired\(s\.title_en, ?h\)/);
  assert.match(html, /HHQPmAssets\.catalogItems\(QUORE\.eq\[S\.hotel\], S\.hotel\)/);
  assert.match(html, /hiddenEquipment\(S\.hotel, ?e\)/);
  assert.match(read("sw.js"), /"\.\/pm-assets\.js"/);
  assert.match(read("training.js"), /CPR and AED/);
  assert.match(read("supabase/migrations/20261026_qotd_batch3.sql"), /Someone brings the AED/);
  assert.match(html, /demo generator/);
  assert.match(read("shuttle.js"), /function rsGenerator/);
});
