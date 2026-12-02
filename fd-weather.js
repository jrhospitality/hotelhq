/* Golden Valley weather from the National Weather Service.
   The street address is public. The point below is not a guess: on 2026-12-01
   the Census Bureau geocoder (Public_AR_Current) matched
   "6051 Golden Hills Dr, Minneapolis, MN 55416" to
   "6051 GOLDEN HILLS DR, MINNEAPOLIS, MN, 55416"
   with coordinates.y 44.972809542991 and coordinates.x -93.35590290054.
   That geocoder does not send browser CORS headers, so the page keeps that
   returned point and asks api.weather.gov for a live forecast and observation.
   No API key. The same read feeds the briefing Weather lines and the snow
   steps. A failed, stale, or unclear read hides the snow steps and the
   briefing numbers. The briefing then says the feed is not current. */
(function (root) {
  "use strict";

  var ADDRESS = "6051 Golden Hills Dr, Minneapolis, MN 55416";
  var HOTEL = "MSPWE";
  var POINT = { lat: 44.972809542991, lon: -93.35590290054 };
  var FRESH_MS = 45 * 60 * 1000;
  var OBS_MS = 3 * 60 * 60 * 1000;
  var cache = { at: 0, ok: false, condition: null };
  var shown = { at: 0, summary: null };
  var pending = false;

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
    shown = { at: 0, summary: null };
    pending = false;
    return null;
  }
  function rememberSummary(summary, at) {
    if (!summary || (!summary.line && !summary.forecast)) {
      shown.summary = null;
      return null;
    }
    shown = {
      at: at || Date.now(),
      summary: { line: String(summary.line || ""), forecast: String(summary.forecast || "") }
    };
    return shown.summary;
  }
  function failRead() {
    cache = { at: 0, ok: false, condition: null };
    shown.summary = null;
    return null;
  }
  function roundF(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    return Math.round(n);
  }
  function cToF(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    return Math.round((n * 9) / 5 + 32);
  }
  function quantityF(quantity) {
    if (!quantity || quantity.value == null || quantity.value === "") return null;
    var unit = String(quantity.unitCode || "");
    if (/degF/i.test(unit)) return roundF(quantity.value);
    return cToF(quantity.value);
  }
  function periodTempF(period) {
    if (!period || period.temperature == null || period.temperature === "") return null;
    var unit = String(period.temperatureUnit || "F");
    if (/^c/i.test(unit)) return cToF(period.temperature);
    return roundF(period.temperature);
  }
  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }
  function lineFromTemp(tempF, text) {
    var desc = cleanText(text);
    if (tempF == null && !desc) return "";
    if (tempF == null) return desc;
    if (!desc) return tempF + "\u00B0F";
    return tempF + "\u00B0F, " + desc;
  }
  function currentPeriod(doc, now) {
    var t = now ? new Date(now).getTime() : Date.now();
    if (!isFinite(t)) return null;
    var found = null;
    periodsOf(doc).forEach(function (period) {
      if (found || !period) return;
      var start = new Date(period.startTime).getTime();
      var end = new Date(period.endTime).getTime();
      if (isFinite(start) && isFinite(end) && start <= t && t < end) found = period;
    });
    return found;
  }
  function isDaytimePeriod(period) {
    if (!period) return true;
    if (period.isDaytime === true || period.isDaytime === false) return period.isDaytime === true;
    return !/night/i.test(String(period.name || ""));
  }
  function summaryFromParts(parts, date, now) {
    parts = parts || {};
    date = String(date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    var obsLine = "";
    var obs = parts.observation && parts.observation.properties;
    if (obs && obs.timestamp && chicagoDate(obs.timestamp) === date) {
      var age = now ? new Date(now).getTime() - new Date(obs.timestamp).getTime() : 0;
      if (!now || (isFinite(age) && age >= 0 && age <= OBS_MS)) {
        obsLine = lineFromTemp(quantityF(obs.temperature), obs.textDescription);
      }
    }
    var hourLine = "";
    var hour = currentPeriod(parts.hourly, now);
    if (hour && overlapsDate(hour.startTime, hour.endTime, date)) {
      hourLine = lineFromTemp(periodTempF(hour), hour.shortForecast);
    }
    var line = "";
    if (obsLine && obsLine.indexOf("\u00B0F") >= 0) line = obsLine;
    else if (hourLine && hourLine.indexOf("\u00B0F") >= 0) line = hourLine;
    else line = obsLine || hourLine;
    var bits = [];
    periodsOf(parts.daily).forEach(function (period) {
      if (!period || bits.length >= 2) return;
      if (!overlapsDate(period.startTime, period.endTime, date)) return;
      if (now) {
        var end = new Date(period.endTime).getTime();
        if (!isFinite(end) || end <= new Date(now).getTime()) return;
      }
      var name = cleanText(period.name);
      var short = cleanText(period.shortForecast);
      var temp = periodTempF(period);
      if (!name && !short && temp == null) return;
      var bit = name;
      if (short) bit = bit ? (bit + ": " + short) : short;
      if (temp != null) bit += (bit ? ", " : "") + (isDaytimePeriod(period) ? "high " : "low ") + temp + "\u00B0F";
      if (bit) bits.push(bit);
    });
    var forecast = bits.join(". ");
    if (forecast && forecast.charAt(forecast.length - 1) !== ".") forecast += ".";
    if (!line && !forecast) return null;
    return { line: line, forecast: forecast, source: "nws", hotel: HOTEL, date: date };
  }
  function formatCt(value, lang) {
    var F = root.FeedFreshness;
    if (F && F.formatCt) {
      try { return F.formatCt(value, lang); } catch (e) {}
    }
    if (value == null || value === "") return "";
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return "";
    try {
      var text = new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", {
        timeZone: "America/Chicago",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(date);
      return text.replace(/\s+/g, " ").trim() + " CT";
    } catch (e2) {
      return "";
    }
  }
  function staleText(updatedAt, lang) {
    var F = root.FeedFreshness;
    if (F && F.staleNote) {
      try { return F.staleNote(updatedAt || null, lang).text; } catch (e) {}
    }
    var when = formatCt(updatedAt, lang);
    if (lang === "es") return when ? "No está actualizado, última actualización " + when : "No está actualizado";
    return when ? "Not current, last updated " + when : "Not current";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function briefingFor(hotel, now) {
    var code = String(hotel || "");
    if (code !== HOTEL) {
      return { state: "unsupported", line: "", forecast: "", updatedAt: "", hotel: code };
    }
    var at = now ? new Date(now).getTime() : Date.now();
    if (!isFinite(at)) at = Date.now();
    if (shown.summary && shown.at && at >= shown.at && at - shown.at <= FRESH_MS) {
      return {
        state: "fresh",
        line: shown.summary.line || "",
        forecast: shown.summary.forecast || "",
        updatedAt: new Date(shown.at).toISOString(),
        hotel: HOTEL
      };
    }
    if (shown.at) {
      return { state: "stale", line: "", forecast: "", updatedAt: new Date(shown.at).toISOString(), hotel: HOTEL };
    }
    if (pending) return { state: "loading", line: "", forecast: "", updatedAt: "", hotel: HOTEL };
    return { state: "missing", line: "", forecast: "", updatedAt: "", hotel: HOTEL };
  }
  function briefingHtml(hotel, opts) {
    opts = opts || {};
    var lang = opts.lang === "es" ? "es" : "en";
    var code = String(hotel || "");
    function note(text) {
      return '<p class="hhq-stale-note">' + esc(text) + "</p>";
    }
    function sample(text) {
      var line = String(text || "").trim();
      if (!line) return note(staleText("", lang));
      var pill = /example|ejemplo/i.test(line) ? "" : ' <span class="pill OD">EXAMPLE</span>';
      return '<div class="raw">' + esc(line) + "</div>" + pill;
    }
    if (code === HOTEL) {
      var view = briefingFor(hotel, opts.now);
      if (view.state === "fresh") {
        var html = "";
        if (view.line) html += '<div class="raw">' + esc(view.line) + "</div>";
        if (view.forecast) html += '<div class="raw">' + esc(view.forecast) + "</div>";
        return html;
      }
      if (view.state === "loading") return note(lang === "es" ? "Cargando el clima." : "Loading weather.");
      if (opts.demo && opts.sample) return sample(opts.sample);
      return note(staleText(view.updatedAt, lang));
    }
    if (opts.demo && opts.sample) return sample(opts.sample);
    if (opts.manual) return '<div class="raw">' + esc(opts.manual) + "</div>";
    return note(staleText("", lang));
  }
  function getJson(fetchImpl, url) {
    var opts = {
      headers: {
        Accept: "application/geo+json",
        "User-Agent": "HotelHQ (https://jrhospitality.github.io/hotelhq)"
      }
    };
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
    pending = true;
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
        var bundle = { hourly: parts[0], daily: parts[1], observation: parts[2] };
        var condition = conditionFromParts(bundle, date, moment);
        var summary = summaryFromParts(bundle, date, moment);
        if (!condition && !summary) throw new Error("unclear");
        if (condition) remember(condition, moment.getTime());
        else cache = { at: 0, ok: false, condition: null };
        if (summary) rememberSummary(summary, moment.getTime());
        else shown.summary = null;
        return condition || summary;
      });
    }).catch(function () {
      return failRead();
    }).then(function (result) {
      pending = false;
      return result;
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
    HOTEL: HOTEL,
    POINT: POINT,
    FRESH_MS: FRESH_MS,
    chicagoDate: chicagoDate,
    flagsFromText: flagsFromText,
    conditionFromParts: conditionFromParts,
    summaryFromParts: summaryFromParts,
    weatherNow: weatherNow,
    briefingFor: briefingFor,
    briefingHtml: briefingHtml,
    staleText: staleText,
    remember: remember,
    rememberSummary: rememberSummary,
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
