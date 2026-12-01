/* Front Desk occupancy forecast. Today and the next few days, from the
   Lighthouse rows in daily_occupancy. A stored occupancy_overrides row for
   the same date replaces occupied rooms. No ADR, no edit, no sample week. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var DAY_COUNT = 4;
  var MAX_AGE_MS = 36 * 60 * 60 * 1000;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function addDays(ymd, n) {
    var parts = String(ymd || "").slice(0, 10).split("-");
    if (parts.length !== 3) return "";
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + n, 18, 0, 0));
    if (isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  }
  function chicagoYmd(now) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
      }).format(now || new Date());
    } catch (e) {
      return new Date(now || Date.now()).toISOString().slice(0, 10);
    }
  }
  function num(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }
  function stampOf(value) {
    if (!value) return null;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  function indexBy(rows, key) {
    var out = {};
    (rows || []).forEach(function (row) {
      if (!row) return;
      var date = String(row[key] || row.date || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) out[date] = row;
    });
    return out;
  }
  function buildModel(input) {
    input = input || {};
    var today = String(input.today || "").slice(0, 10);
    var now = stampOf(input.now) || new Date();
    var count = input.days || DAY_COUNT;
    var dates = [];
    var i;
    for (i = 0; i < count; i++) dates.push(addDays(today, i));
    var lighthouse = indexBy(input.lighthouse, "date");
    var overrides = indexBy(input.overrides, "date");
    var newest = null;
    function watch(value) {
      var at = stampOf(value);
      if (at && (!newest || at.getTime() > newest.getTime())) newest = at;
    }
    (input.lighthouse || []).forEach(function (row) { watch(row && row.updatedAt); });
    (input.overrides || []).forEach(function (row) { watch(row && row.updatedAt); });
    var rows = dates.map(function (date) {
      var forecast = lighthouse[date];
      var override = overrides[date];
      if (!forecast && !override) return null;
      var occupied = override && num(override.occupied) != null ? num(override.occupied) : (forecast ? num(forecast.occupied) : null);
      var otb = forecast ? num(forecast.otb) : null;
      if (occupied == null && otb == null) return null;
      return {
        date: date,
        occupied: occupied,
        otb: otb,
        source: override && num(override.occupied) != null ? "override" : "lighthouse"
      };
    }).filter(Boolean);
    var todayRow = rows.filter(function (row) { return row.date === today; })[0];
    var fresh = !!(newest && (now.getTime() - newest.getTime()) <= MAX_AGE_MS);
    if (!todayRow || todayRow.occupied == null || !fresh) {
      return { state: newest ? "stale" : "missing", updatedAt: newest ? newest.toISOString() : "", rows: [] };
    }
    return { state: "fresh", updatedAt: newest.toISOString(), rows: rows };
  }
  function dayLabel(ymd, lang) {
    var d = stampOf(String(ymd).slice(0, 10) + "T18:00:00Z");
    if (!d) return ymd;
    try {
      return new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", {
        timeZone: TZ, weekday: "short", month: "short", day: "numeric"
      }).format(d);
    } catch (e) {
      return ymd;
    }
  }
  function roomsText(n, lang, kind) {
    var value = String(Math.round(n));
    if (kind === "otb") return value + " OTB";
    return value + (lang === "es" ? " ocupados" : " occupied");
  }
  function staleText(updatedAt, lang) {
    var F = root.FeedFreshness;
    if (F && F.staleNote) return F.staleNote(updatedAt || null, lang).text;
    if (!updatedAt) return lang === "es" ? "No está actualizado" : "Not current";
    return lang === "es" ? "No está actualizado, última actualización " + updatedAt : "Not current, last updated " + updatedAt;
  }
  function cardHtml(model, lang) {
    lang = lang === "es" ? "es" : "en";
    model = model || { state: "missing", rows: [] };
    var title = lang === "es" ? "Pronóstico de ocupación" : "Occupancy forecast";
    var body = "";
    if (model.state === "loading") {
      body = "<p>" + esc(lang === "es" ? "Cargando el pronóstico." : "Loading the forecast.") + "</p>";
    } else if (model.state !== "fresh" || !(model.rows || []).length) {
      body = '<p class="hhq-stale-note">' + esc(staleText(model.updatedAt, lang)) + "</p>";
    } else {
      body = "<ul>" + model.rows.map(function (row) {
        var bits = [dayLabel(row.date, lang)];
        if (row.occupied != null) bits.push(roomsText(row.occupied, lang, "occupied"));
        if (row.otb != null) bits.push(roomsText(row.otb, lang, "otb"));
        return "<li><b>" + esc(bits[0]) + "</b> · " + esc(bits.slice(1).join(" · ")) + "</li>";
      }).join("") + "</ul>";
    }
    return '<section class="card" id="hhqFdForecast"><h3>' + esc(title) + "</h3>" + body + "</section>";
  }

  var api = {
    DAY_COUNT: DAY_COUNT,
    buildModel: buildModel,
    cardHtml: cardHtml,
    addDays: addDays,
    chicagoYmd: chicagoYmd
  };
  root.HHQFdForecast = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var cache = { key: "", state: "", model: null };

  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function deskRole(role) {
    return role === "Front Desk" || role === "Night Audit" || role === "Night Auditor" || role === "night_audit";
  }
  function showFor() {
    var auth = "";
    var surface = "";
    try { auth = typeof authRole === "function" ? (authRole() || "") : ""; } catch (e) { auth = ""; }
    try { surface = (typeof S !== "undefined" && S.role) || ""; } catch (e2) { surface = ""; }
    return deskRole(auth) || deskRole(surface);
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && !!useRemote() && root.sb; } catch (e) { return false; }
  }
  function mapLighthouse(rows) {
    return (rows || []).map(function (row) {
      return {
        date: String(row.occ_date || "").slice(0, 10),
        occupied: row.occupied_rooms,
        otb: row.otb_rooms,
        updatedAt: row.updated_at || ""
      };
    });
  }
  function mapOverrides(rows) {
    return (rows || []).map(function (row) {
      return {
        date: String(row.stay_date || "").slice(0, 10),
        occupied: row.occupied_rooms,
        updatedAt: row.updated_at || ""
      };
    });
  }
  function ensure() {
    var hotel = "";
    try { hotel = S.hotel || ""; } catch (e) { hotel = ""; }
    var today = chicagoYmd(new Date());
    var key = hotel + "|" + today;
    if (!remoteOn()) {
      cache = { key: key, state: "ready", model: buildModel({ today: today, now: new Date().toISOString(), lighthouse: [], overrides: [] }) };
      return;
    }
    if (cache.key === key && (cache.state === "loading" || cache.state === "ready")) return;
    cache = { key: key, state: "loading", model: { state: "loading", rows: [] } };
    var end = addDays(today, DAY_COUNT - 1);
    var lh = root.sb.from("daily_occupancy")
      .select("occ_date,occupied_rooms,otb_rooms,updated_at")
      .eq("hotel_id", hotel)
      .eq("source", "forecast")
      .eq("forecast_provider", "lighthouse")
      .gte("occ_date", today)
      .lte("occ_date", end)
      .order("occ_date")
      .limit(DAY_COUNT);
    var ov = root.sb.from("occupancy_overrides")
      .select("stay_date,occupied_rooms,updated_at")
      .eq("hotel_id", hotel)
      .gte("stay_date", today)
      .lte("stay_date", end)
      .order("stay_date")
      .limit(DAY_COUNT);
    Promise.all([lh, ov.then(function (res) { return res; }, function () { return { data: [], error: null }; })]).then(function (parts) {
      if (cache.key !== key) return;
      var forecast = parts[0] && !parts[0].error ? mapLighthouse(parts[0].data) : [];
      var overrides = parts[1] && !parts[1].error ? mapOverrides(parts[1].data) : [];
      cache = {
        key: key,
        state: "ready",
        model: buildModel({ today: today, now: new Date().toISOString(), lighthouse: forecast, overrides: overrides })
      };
      try { if (typeof render === "function") render(); } catch (e) {}
    }, function () {
      if (cache.key !== key) return;
      cache = { key: key, state: "ready", model: buildModel({ today: today, now: new Date().toISOString(), lighthouse: [], overrides: [] }) };
      try { if (typeof render === "function") render(); } catch (e2) {}
    });
  }
  function homeHtml() {
    if (!showFor()) return "";
    ensure();
    return cardHtml(cache.model || { state: "loading", rows: [] }, langNow());
  }
  api.homeHtml = homeHtml;

  if (typeof V !== "undefined" && V.home) {
    var prevHome = V.home;
    V.home = function () {
      var card = "";
      try { card = homeHtml(); } catch (e) { card = ""; }
      return card + prevHome.apply(this, arguments);
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
