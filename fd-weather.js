/* Golden Valley snow and freezing rain, from the National Weather Service.
   The street address is public. The point below is not a guess: on 2026-12-01
   the Census Bureau geocoder (Public_AR_Current) matched
   "6051 Golden Hills Dr, Minneapolis, MN 55416" to
   "6051 GOLDEN HILLS DR, MINNEAPOLIS, MN, 55416"
   with coordinates.y 44.972809542991 and coordinates.x -93.35590290054.
   That geocoder does not send browser CORS headers, so the page keeps that
   returned point and asks api.weather.gov for a live forecast and observation.
   No API key. A failed, stale, or unclear read hides the snow steps. */
(function (root) {
  "use strict";

  var ADDRESS = "6051 Golden Hills Dr, Minneapolis, MN 55416";
  var HOTEL = "MSPWE";
  var POINT = { lat: 44.972809542991, lon: -93.35590290054 };
  var FRESH_MS = 45 * 60 * 1000;
  var OBS_MS = 3 * 60 * 60 * 1000;
  var cache = { at: 0, ok: false, condition: null };

  function chicagoDate(value) {
    var d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return "";
    try {
      var parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(d);
      var bag = {};
      parts.forEach(function (part) { bag[part.type] = part.value; });
      if (!bag.year || !bag.month || !bag.day) return "";
      return bag.year + "-" + bag.month + "-" + bag.day;
    } catch (e) {
      return "";
    }
  }
  function flagsFromText(text) {
    var s = String(text || "").toLowerCase().replace(/[_/]+/g, " ").replace(/\s+/g, " ");
    return {
      snow: /\bsnow\b|\bflurries\b|\bblizzard\b|\bsnowfall\b/.test(s),
      freezingRain: /freezing rain|freezing drizzle/.test(s)
    };
  }
  function orFlags(into, next) {
    if (!next) return into;
    into.snow = into.snow || next.snow === true;
    into.freezingRain = into.freezingRain || next.freezingRain === true;
    return into;
  }
  function overlapsDate(startIso, endIso, date) {
    var start = chicagoDate(startIso);
    if (!start || !date) return false;
    var end = endIso ? chicagoDate(endIso) : start;
    if (!end) end = start;
    return start <= date && date <= end;
  }
  function periodsOf(doc) {
    var props = doc && doc.properties;
    var periods = props && props.periods;
    return Array.isArray(periods) ? periods : [];
  }
  function conditionFromParts(parts, date, now) {
    parts = parts || {};
    date = String(date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    var flags = { snow: false, freezingRain: false };
    var saw = false;
    [parts.hourly, parts.daily].forEach(function (doc) {
      periodsOf(doc).forEach(function (period) {
        if (!period || !overlapsDate(period.startTime, period.endTime, date)) return;
        saw = true;
        orFlags(flags, flagsFromText(period.shortForecast));
        orFlags(flags, flagsFromText(period.detailedForecast));
      });
    });
    var obs = parts.observation && parts.observation.properties;
    if (obs && obs.timestamp && chicagoDate(obs.timestamp) === date) {
      var age = now ? new Date(now).getTime() - new Date(obs.timestamp).getTime() : 0;
      if (!now || (age >= 0 && age <= OBS_MS)) {
        saw = true;
        orFlags(flags, flagsFromText(obs.textDescription));
        (Array.isArray(obs.presentWeather) ? obs.presentWeather : []).forEach(function (row) {
          orFlags(flags, flagsFromText(row && (row.weather || row.rawString)));
        });
      }
    }
    if (!saw) return null;
    return {
      source: "nws",
      hotel: HOTEL,
      date: date,
      snow: flags.snow === true,
      freezingRain: flags.freezingRain === true
    };
  }
  function weatherNow(now) {
    if (!cache.ok || !cache.condition) return null;
    var at = now ? new Date(now).getTime() : Date.now();
    if (!cache.at || at - cache.at > FRESH_MS) return null;
    return cache.condition;
  }
  function remember(condition, at) {
    cache = { at: at || Date.now(), ok: !!condition, condition: condition || null };
    return cache.condition;
  }
  function forget() {
    cache = { at: 0, ok: false, condition: null };
    return null;
  }
  function getJson(fetchImpl, url) {
    var opts = { headers: { Accept: "application/geo+json" } };
    try {
      if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) opts.signal = AbortSignal.timeout(8000);
    } catch (e) {}
    return Promise.resolve(fetchImpl(url, opts)).then(function (res) {
      if (!res || !res.ok) throw new Error("nws");
      return res.json();
    });
  }
  function stationId(doc) {
    var features = doc && doc.features;
    var first = Array.isArray(features) ? features[0] : null;
    var props = first && first.properties;
    return props && props.stationIdentifier ? String(props.stationIdentifier) : "";
  }
  function refresh(fetchImpl, now) {
    var fetchFn = fetchImpl;
    if (!fetchFn) {
      try { fetchFn = root.fetch ? root.fetch.bind(root) : null; } catch (e) { fetchFn = null; }
    }
    if (!fetchFn) return Promise.resolve(forget());
    var moment = now ? new Date(now) : new Date();
    var date = chicagoDate(moment);
    var pointUrl = "https://api.weather.gov/points/" + POINT.lat + "," + POINT.lon;
    return getJson(fetchFn, pointUrl).then(function (points) {
      var props = (points && points.properties) || {};
      var hourlyUrl = props.forecastHourly;
      var dailyUrl = props.forecast;
      var stationsUrl = props.observationStations;
      if (!hourlyUrl && !dailyUrl) throw new Error("nws");
      function optional(url) {
        if (!url) return Promise.resolve(null);
        return getJson(fetchFn, url).catch(function () { return null; });
      }
      return Promise.all([
        optional(hourlyUrl),
        optional(dailyUrl),
        optional(stationsUrl).then(function (stations) {
          var id = stationId(stations);
          if (!id) return null;
          return getJson(fetchFn, "https://api.weather.gov/stations/" + encodeURIComponent(id) + "/observations/latest").catch(function () { return null; });
        })
      ]).then(function (parts) {
        if (!parts[0] && !parts[1] && !parts[2]) throw new Error("nws");
        var condition = conditionFromParts({
          hourly: parts[0],
          daily: parts[1],
          observation: parts[2]
        }, date, moment);
        if (!condition) throw new Error("unclear");
        return remember(condition, moment.getTime());
      });
    }).catch(function () {
      return forget();
    });
  }
  function hotelNow() {
    try { if (typeof S !== "undefined" && S.hotel) return S.hotel; } catch (e) {}
    return HOTEL;
  }
  function kick() {
    if (hotelNow() !== HOTEL) return;
    refresh().then(function () {
      try { if (typeof render === "function") render(); } catch (e) {}
    }, function () {});
  }

  var api = {
    ADDRESS: ADDRESS,
    POINT: POINT,
    FRESH_MS: FRESH_MS,
    chicagoDate: chicagoDate,
    flagsFromText: flagsFromText,
    conditionFromParts: conditionFromParts,
    weatherNow: weatherNow,
    remember: remember,
    forget: forget,
    refresh: refresh
  };
  root.FdWeather = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root.document) return;
  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", kick);
  else kick();
  setInterval(kick, 30 * 60 * 1000);
})(typeof window !== "undefined" ? window : globalThis);
