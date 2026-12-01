const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const forecast = require("../fd-forecast.js");
require("../feed-freshness.js");

const NOW = "2026-12-01T18:00:00.000Z";
const UPDATED = "2026-12-01T13:30:50.000Z";

test("a fresh Lighthouse forecast shows occupied rooms and OTB, and an override replaces occupied rooms", () => {
  const model = forecast.buildModel({
    today: "2026-12-01",
    now: NOW,
    days: 4,
    lighthouse: [
      { date: "2026-12-01", occupied: 76, otb: 62, updatedAt: UPDATED },
      { date: "2026-12-02", occupied: 80, otb: 71, updatedAt: UPDATED },
      { date: "2026-12-03", occupied: 54, otb: 40, updatedAt: UPDATED }
    ],
    overrides: [{ date: "2026-12-01", occupied: 81, updatedAt: "2026-12-01T15:00:00.000Z" }]
  });
  assert.equal(model.state, "fresh");
  assert.equal(model.rows[0].occupied, 81);
  assert.equal(model.rows[0].otb, 62);
  assert.equal(model.rows[0].source, "override");
  assert.equal(model.rows[1].occupied, 80);
  assert.equal(model.rows[1].source, "lighthouse");
  assert.equal(model.rows.length, 3);
  const html = forecast.cardHtml(model, "en");
  assert.match(html, /id="hhqFdForecast"/);
  assert.match(html, /Occupancy forecast/);
  assert.match(html, /81 occupied/);
  assert.match(html, /62 OTB/);
  assert.doesNotMatch(html, /ADR|%|EXAMPLE|68|74|onclick|go\('winter'\)|<input/);
  const es = forecast.cardHtml(model, "es");
  assert.match(es, /Pronóstico de ocupación/);
  assert.match(es, /81 ocupados/);
  assert.match(es, /62 OTB/);
});

test("a missing or old forecast shows the not-current note and no sample numbers", () => {
  const missing = forecast.buildModel({ today: "2026-12-01", now: NOW, lighthouse: [], overrides: [] });
  assert.equal(missing.state, "missing");
  assert.deepEqual(missing.rows, []);
  const missingHtml = forecast.cardHtml(missing, "en");
  assert.match(missingHtml, /Not current/);
  assert.doesNotMatch(missingHtml, /occupied|OTB|68|74/);
  const stale = forecast.buildModel({
    today: "2026-12-01",
    now: NOW,
    lighthouse: [{ date: "2026-12-01", occupied: 76, otb: 62, updatedAt: "2026-11-29T13:30:50.000Z" }]
  });
  assert.equal(stale.state, "stale");
  assert.deepEqual(stale.rows, []);
  const staleHtml = forecast.cardHtml(stale, "en");
  assert.match(staleHtml, /Not current, last updated/);
  assert.doesNotMatch(staleHtml, /76 occupied|62 OTB/);
  const staleEs = forecast.cardHtml(stale, "es");
  assert.match(staleEs, /No está actualizado, última actualización/);
});

test("Front Desk and Night Audit lose winter, and the forecast card is what the home prepends", () => {
  const root = path.join(__dirname, "..");
  const winter = fs.readFileSync(path.join(root, "winter.js"), "utf8");
  const hub = fs.readFileSync(path.join(root, "checklist-engine.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(winter, /if \(deskRole\(who\.role\)\) return "";/);
  assert.doesNotMatch(winter, /role === "Front Desk" && list\.indexOf\("winter"\)/);
  assert.match(winter, /return list\.filter\(function \(id\) \{ return id !== "winter"; \}\)/);
  assert.match(hub, /if \(!desk\) html \+= card\("❄️ "/);
  assert.match(html, /deskRole\(authRole\(\)\)&&t==="winter"\)return/);
  assert.match(html, /deskRole\(authRole\(\)\)&&S\.tab==="winter"\)S\.tab="home"/);
  const forecastAt = html.indexOf('src="fd-forecast.js"');
  const homeAt = html.indexOf('src="home-focus.js"');
  assert.ok(forecastAt > 0 && homeAt > forecastAt);
  assert.match(sw, /\.\/fd-forecast\.js/);
  const src = fs.readFileSync(path.join(root, "fd-forecast.js"), "utf8");
  assert.match(src, /\.eq\("source", "forecast"\)/);
  assert.match(src, /\.eq\("forecast_provider", "lighthouse"\)/);
  assert.match(fs.readFileSync(path.join(root, "fd-forecast.js"), "utf8"), /occupancy_overrides/);
});
