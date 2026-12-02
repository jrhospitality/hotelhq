"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../data/mspwe-fd-lists.js");
const weather = require("../fd-weather.js");
const lists = require("../mspwe-fd-lists.js");

function period(start, end, short, detailed) {
  return { startTime: start, endTime: end, shortForecast: short, detailedForecast: detailed || "" };
}

test("plain rain, sleet, and cold do not count as snow or freezing rain", () => {
  ["Rain", "Slight Chance Rain Showers", "Sleet", "Ice Pellets", "Mostly Sunny", "Patchy Fog", "Freezing Fog", "Wintry Mix"].forEach((text) => {
    const flags = weather.flagsFromText(text);
    assert.equal(flags.snow, false, text);
    assert.equal(flags.freezingRain, false, text);
  });
  assert.equal(weather.flagsFromText("Chance Snow Showers").snow, true);
  assert.equal(weather.flagsFromText("Blowing Snow").snow, true);
  assert.equal(weather.flagsFromText("Wintry mix of snow and sleet").snow, true);
  assert.equal(weather.flagsFromText("Slight Chance Freezing Rain").freezingRain, true);
  assert.equal(weather.flagsFromText("Freezing Drizzle").freezingRain, true);
  assert.equal(weather.flagsFromText("Light Rain").snow, false);
});

test("a Chicago date uses hourly forecast text and a same-day observation", () => {
  const snow = weather.conditionFromParts({
    hourly: { properties: { periods: [period("2026-12-01T22:00:00-06:00", "2026-12-01T23:00:00-06:00", "Chance Snow Showers")] } }
  }, "2026-12-01", new Date("2026-12-01T22:30:00-06:00"));
  assert.equal(snow.snow, true);
  assert.equal(snow.freezingRain, false);
  assert.equal(snow.source, "nws");
  assert.equal(snow.hotel, "MSPWE");
  assert.equal(snow.date, "2026-12-01");

  const ice = weather.conditionFromParts({
    daily: { properties: { periods: [period("2026-12-02T18:00:00-06:00", "2026-12-03T06:00:00-06:00", "Freezing Rain Likely")] } }
  }, "2026-12-02", new Date("2026-12-02T20:00:00-06:00"));
  assert.equal(ice.freezingRain, true);

  const clear = weather.conditionFromParts({
    hourly: { properties: { periods: [period("2026-12-01T15:00:00-06:00", "2026-12-01T16:00:00-06:00", "Mostly Sunny")] } },
    observation: { properties: { timestamp: "2026-12-01T20:55:00+00:00", textDescription: "Clear", presentWeather: [] } }
  }, "2026-12-01", new Date("2026-12-01T15:10:00-06:00"));
  assert.equal(clear.snow, false);
  assert.equal(clear.freezingRain, false);
  assert.equal(weather.conditionFromParts({ hourly: { properties: { periods: [] } } }, "2026-12-01"), null);
});

test("steps stay hidden when the feed is missing, stale, or not snow", () => {
  weather.forget();
  assert.equal(weather.weatherNow(), null);
  assert.equal(lists.weatherNow(), null);
  assert.equal(lists.shownList(lists.byShift("AM")).items.some((item) => item.en === "Snow removal"), false);

  const clear = weather.conditionFromParts({
    hourly: { properties: { periods: [period("2026-12-01T15:00:00-06:00", "2026-12-01T16:00:00-06:00", "Mostly Sunny")] } }
  }, "2026-12-01", new Date("2026-12-01T15:10:00-06:00"));
  weather.remember(clear, Date.now());
  assert.equal(lists.realSnowDay(weather.weatherNow()), false);

  const snow = weather.conditionFromParts({
    hourly: { properties: { periods: [period("2026-12-01T22:00:00-06:00", "2026-12-01T23:00:00-06:00", "Snow")] } }
  }, "2026-12-01", new Date("2026-12-01T22:30:00-06:00"));
  weather.remember(snow, Date.now() - weather.FRESH_MS - 1000);
  assert.equal(weather.weatherNow(), null);
  weather.remember(snow, Date.now());
  const shown = lists.shownList(lists.byShift("AM"));
  assert.deepEqual(shown.items.slice(-2).map((item) => item.en), ["Snow removal", "Put down salt"]);
  weather.forget();
  assert.equal(lists.shownList(lists.byShift("AM")).items.some((item) => item.en === "Snow removal"), false);
});

test("a live points response is followed to the forecast URL it returns", async () => {
  weather.forget();
  const calls = [];
  const result = await weather.refresh(async function (url) {
    calls.push(url);
    if (String(url).indexOf("/points/") >= 0) {
      return { ok: true, json: async function () { return { properties: { forecastHourly: "https://api.weather.gov/gridpoints/TEST/forecast/hourly", forecast: "https://api.weather.gov/gridpoints/TEST/forecast", observationStations: "https://api.weather.gov/gridpoints/TEST/stations" } }; } };
    }
    if (String(url).indexOf("/stations") >= 0 && String(url).indexOf("observations") < 0) {
      return { ok: true, json: async function () { return { features: [{ properties: { stationIdentifier: "KMIC" } }] }; } };
    }
    if (String(url).indexOf("observations/latest") >= 0) {
      return { ok: true, json: async function () { return { properties: { timestamp: "2026-12-01T20:55:00+00:00", textDescription: "Clear", presentWeather: [] } }; } };
    }
    if (String(url).indexOf("hourly") >= 0) {
      return { ok: true, json: async function () { return { properties: { periods: [period("2026-12-01T15:00:00-06:00", "2026-12-01T16:00:00-06:00", "Mostly Sunny")] } }; } };
    }
    return { ok: true, json: async function () { return { properties: { periods: [] } }; } };
  }, new Date("2026-12-01T15:10:00-06:00"));
  assert.equal(result.snow, false);
  assert.equal(result.freezingRain, false);
  assert.ok(calls.some((url) => String(url).indexOf("https://api.weather.gov/points/") === 0));
  assert.ok(calls.some((url) => url === "https://api.weather.gov/gridpoints/TEST/forecast/hourly"));
  weather.forget();
});

test("a failed National Weather Service read clears the steps", async () => {
  weather.remember({ source: "nws", hotel: "MSPWE", date: "2026-12-01", snow: true, freezingRain: false }, Date.now());
  const result = await weather.refresh(async function () {
    return { ok: false, status: 503, json: async function () { return {}; } };
  });
  assert.equal(result, null);
  assert.equal(weather.weatherNow(), null);
  assert.equal(lists.realSnowDay(lists.weatherNow()), false);
});

test("current conditions use the observation, and the forecast stays on today", () => {
  const now = new Date("2026-12-02T17:20:00Z");
  const summary = weather.summaryFromParts({
    observation: {
      properties: {
        timestamp: "2026-12-02T17:05:00+00:00",
        textDescription: "Clear",
        temperature: { unitCode: "wmoUnit:degC", value: 8 }
      }
    },
    hourly: {
      properties: {
        periods: [Object.assign(period("2026-12-02T11:00:00-06:00", "2026-12-02T12:00:00-06:00", "Partly Sunny"), {
          temperature: 45, temperatureUnit: "F"
        })]
      }
    },
    daily: {
      properties: {
        periods: [
          Object.assign(period("2026-12-02T11:00:00-06:00", "2026-12-02T18:00:00-06:00", "Partly Sunny"), {
            name: "Today", temperature: 55, temperatureUnit: "F", isDaytime: true
          }),
          Object.assign(period("2026-12-02T18:00:00-06:00", "2026-12-03T06:00:00-06:00", "Partly Cloudy"), {
            name: "Tonight", temperature: 36, temperatureUnit: "F", isDaytime: false
          }),
          Object.assign(period("2026-12-03T06:00:00-06:00", "2026-12-03T18:00:00-06:00", "Mostly Cloudy"), {
            name: "Thursday", temperature: 47, temperatureUnit: "F", isDaytime: true
          })
        ]
      }
    }
  }, "2026-12-02", now);
  assert.equal(summary.line, "46°F, Clear");
  assert.equal(summary.forecast, "Today: Partly Sunny, high 55°F. Tonight: Partly Cloudy, low 36°F.");
  assert.equal(summary.hotel, "MSPWE");
});

test("the hourly forecast supplies the temperature when the observation has none", () => {
  const now = new Date("2026-12-02T17:20:00Z");
  const summary = weather.summaryFromParts({
    observation: { properties: { timestamp: "2026-12-02T17:05:00+00:00", textDescription: "Clear", temperature: { value: null } } },
    hourly: {
      properties: {
        periods: [Object.assign(period("2026-12-02T11:00:00-06:00", "2026-12-02T12:00:00-06:00", "Partly Sunny"), {
          temperature: 45, temperatureUnit: "F"
        })]
      }
    }
  }, "2026-12-02", now);
  assert.equal(summary.line, "45°F, Partly Sunny");
});

test("a stale or failed read hides the numbers and names the last update", async () => {
  weather.forget();
  assert.equal(weather.briefingFor("MSPWE").state, "missing");
  assert.equal(weather.briefingHtml("MSPWE"), '<p class="hhq-stale-note">Not current</p>');
  assert.match(weather.briefingHtml("MSPWE", { lang: "es" }), /No está actualizado/);
  assert.doesNotMatch(weather.briefingHtml("MSPWE"), /last updated|°F/);

  const at = Date.now() - 60 * 1000;
  weather.rememberSummary({ line: "46°F, Clear", forecast: "Today: Partly Sunny, high 55°F." }, at);
  weather.remember({ source: "nws", hotel: "MSPWE", date: "2026-12-02", snow: true, freezingRain: false }, at);
  const failed = await weather.refresh(async function () {
    return { ok: false, status: 503, json: async function () { return {}; } };
  });
  assert.equal(failed, null);
  assert.equal(weather.weatherNow(), null);
  assert.equal(lists.realSnowDay(lists.weatherNow()), false);
  const view = weather.briefingFor("MSPWE");
  assert.equal(view.state, "stale");
  assert.equal(view.line, "");
  assert.equal(view.forecast, "");
  const html = weather.briefingHtml("MSPWE");
  assert.match(html, /Not current, last updated /);
  assert.match(html, / CT</);
  assert.doesNotMatch(html, /46°F|Partly Sunny|EXAMPLE/);
  assert.match(weather.briefingHtml("MSPAM", { manual: "Windy and cold" }), /Windy and cold/);
  assert.doesNotMatch(weather.briefingHtml("MSPAM"), /46°F/);
  assert.match(weather.briefingHtml("MSPAM"), /Not current/);
  weather.forget();
});

test("a summary older than the freshness window is not shown", () => {
  weather.forget();
  weather.rememberSummary({ line: "10°F, Snow", forecast: "Today: Snow, high 12°F." }, Date.now() - weather.FRESH_MS - 1000);
  assert.equal(weather.briefingFor("MSPWE").state, "stale");
  assert.equal(weather.weatherNow(), null);
  const html = weather.briefingHtml("MSPWE");
  assert.match(html, /Not current, last updated/);
  assert.doesNotMatch(html, /10°F|Snow/);
  weather.forget();
});

test("the demo sample stays labeled and only fills in when the feed is not current", () => {
  weather.forget();
  const sample = "48°F, light rain this afternoon (EXAMPLE)";
  const offline = weather.briefingHtml("MSPWE", { demo: true, sample: sample });
  assert.match(offline, /48°F, light rain this afternoon \(EXAMPLE\)/);
  weather.rememberSummary({ line: "46°F, Clear", forecast: "Today: Partly Sunny, high 55°F." }, Date.now());
  const live = weather.briefingHtml("MSPWE", { demo: true, sample: sample });
  assert.match(live, /46°F, Clear/);
  assert.match(live, /high 55°F/);
  assert.doesNotMatch(live, /EXAMPLE|48°F/);
  weather.forget();
});

test("a live National Weather Service read renders Golden Valley conditions", { timeout: 20000 }, async () => {
  weather.forget();
  const result = await weather.refresh();
  const view = weather.briefingFor("MSPWE");
  assert.equal(result == null, false);
  assert.equal(view.state, "fresh");
  assert.match(view.line, /^-?\d+°F, \S/);
  assert.match(view.forecast, /°F/);
  const html = weather.briefingHtml("MSPWE");
  assert.match(html, new RegExp(view.line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(html, /Not current|EXAMPLE|API key/);
  assert.equal(weather.weatherNow() == null, false);
  weather.forget();
  assert.equal(weather.weatherNow(), null);
  assert.equal(weather.briefingFor("MSPWE").state, "missing");
});
