/* Golden Valley labor plan.
   Occupancy is the Lighthouse forecast on public.daily_occupancy
   (hotel MSPWE, source forecast, forecast_provider lighthouse).
   public.forecasts is not this source.
   A row is current when its updated_at is within 36 hours.
   GM, AGM, and JR Corporate may override rooms sold for MSPWE.
   The original Lighthouse value is kept and shown.
   Room Attendant hours use the historical clean ratio
   (co_cleans + so_cleans + suite_cleans + deep_cleans) / occupied rooms.
   Deep cleans count as checkout cleans (30 min), not stayovers (15 min).
   Suite cleans use the stored suite minutes. Other positions use the stored standards
   on forecast rooms sold. Front Desk is a flat 24 hours per day from 2026-12-01
   through 2026-12-31 while the AGM seat is open, then the forecast bands return.
   AGM stays on its own fixed hours. Hampton and SpringHill are not calculated here. */
(function (root) {
  "use strict";

  var FRESH_MS = 36 * 60 * 60 * 1000;
  var HOTEL = "MSPWE";
  var DEVICE_KEY = "hhq_mspwe_fc_override_v1";
  var NAMES = {
    "Asst General Manager": { id: "agm", en: "AGM", es: "Gerente asistente", schedule: "" },
    "Breakfast Attendant": { id: "breakfast", en: "Breakfast Attendant", es: "Desayuno", schedule: "Breakfast Attendant" },
    "Executive Housekeeper": { id: "exec_hk", en: "Executive Housekeeper", es: "Ama de llaves ejecutiva", schedule: "" },
    "Front Desk Clerk": { id: "fd_clerk", en: "Front Desk Clerk", es: "Recepcionista", schedule: "Front Desk" },
    "Hskp Houseman": { id: "hskp_houseman", en: "Hskp Houseman", es: "Houseman de housekeeping", schedule: "House Person" },
    "Hskp Supervisor": { id: "hskp_sup", en: "Hskp Supervisor", es: "Supervisor de housekeeping", schedule: "HK Lead" },
    "Laundry Attendant": { id: "laundry", en: "Laundry Attendant", es: "Lavandería", schedule: "Laundry Attendant" },
    "Maintenance Engineer": { id: "maint_eng", en: "Maintenance Engineer", es: "Ingeniero de mantenimiento", schedule: "Maintenance" },
    "Room Attendant": { id: "room_att", en: "Room Attendant", es: "Camarista", schedule: "Housekeeper" }
  };
  var BY_ID = {};
  Object.keys(NAMES).forEach(function (name) { BY_ID[NAMES[name].id] = name; });
  var ORDER = ["agm", "fd_clerk", "breakfast", "hskp_sup", "room_att", "hskp_houseman", "laundry", "maint_eng", "exec_hk"];
  var FD_FLAT = { id: "fd_clerk", hours: 24, from: "2026-12-01", through: "2026-12-31" };
  function frontDeskFlat(spec, date) {
    if (!spec || spec.id !== FD_FLAT.id || !date) return null;
    if (date < FD_FLAT.from || date > FD_FLAT.through) return null;
    return FD_FLAT;
  }

  function finite(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }
  function addDays(iso, n) {
    var p = String(iso || "").split("-").map(Number);
    if (p.length < 3 || !p[0]) return "";
    var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.toISOString().slice(0, 10);
  }
  function isCurrent(updatedAt, now) {
    var at = new Date(updatedAt);
    var n = now instanceof Date ? now : new Date(now || Date.now());
    if (isNaN(at.getTime()) || isNaN(n.getTime())) return false;
    var age = n.getTime() - at.getTime();
    return age >= 0 && age <= FRESH_MS;
  }
  function stdApi() {
    if (root.HHQLaborStd && root.HHQLaborStd.hoursFor) return root.HHQLaborStd;
    if (typeof require === "function") {
      try { return require("./labor-standards.js"); } catch (e) { return null; }
    }
    return null;
  }
  function basisOf(row) {
    var b = row && (row.occupancy_basis || row.basis);
    if (b === "same" || b === "same_night") return "same";
    return "prev";
  }
  function startOf(row) { return (row && (row.effective_from || row.effective_start || row.start)) || "2000-01-01"; }
  function endOf(row) {
    var end = row && (row.effective_to || row.effective_end || row.end);
    return end || null;
  }
  function meta(row) {
    var name = row.position || row.name || BY_ID[row.position_id] || BY_ID[row.id] || "";
    var known = NAMES[name] || BY_ID[row.position] && NAMES[BY_ID[row.position]];
    if (!known && NAMES[name]) known = NAMES[name];
    if (!known && row.position && BY_ID[row.position]) known = NAMES[BY_ID[row.position]];
    if (!known) {
      known = { id: row.position_id || row.position || "pos", en: name || row.position || "Position", es: name || row.position || "Puesto", schedule: "" };
    }
    return known;
  }
  function isRoomAttendant(row) {
    var m = meta(row);
    return m.id === "room_att" || row.kind === "per_room";
  }
  function shell(row, extra) {
    var m = meta(row);
    var spec = {
      id: m.id,
      name: m.en === "AGM" ? "Asst General Manager" : (BY_ID[m.id] || m.en),
      en: m.en,
      es: m.es,
      schedule: m.schedule,
      basis: basisOf(row),
      start: startOf(row),
      end: endOf(row)
    };
    Object.keys(extra).forEach(function (key) { spec[key] = extra[key]; });
    return spec;
  }
  function fromFixed(row) {
    var hours = finite(row.hoursPerDay != null ? row.hoursPerDay : row.fixed_hours_per_day);
    var spec = shell(row, { kind: "fixed", hoursPerDay: hours });
    spec.row = { position: spec.id, kind: "fixed", hoursPerDay: hours, start: spec.start, end: spec.end };
    return spec;
  }
  function fromTiers(row, bands) {
    var tiers = (bands || row.tiers || []).map(function (b) {
      return { from: finite(b.from != null ? b.from : b.min_occ), to: b.to != null ? b.to : b.max_occ, hours: finite(b.hours != null ? b.hours : b.hours_per_day) };
    }).filter(function (t) { return t.hours != null && t.from != null; });
    var spec = shell(row, { kind: "tiered" });
    spec.row = { position: spec.id, kind: "tiered", basis: spec.basis, tiers: tiers, start: spec.start, end: spec.end };
    return spec;
  }
  function fromSold(row, band) {
    var spec = shell(row, { kind: "per_sold", minutes: finite(band.minutes != null ? band.minutes : band.minutes_per_room) });
    spec.row = {
      position: spec.id,
      kind: "per_sold",
      basis: spec.basis,
      minutes: spec.minutes,
      from: band.from != null ? band.from : (band.min_occ != null ? band.min_occ : 0),
      to: band.to != null ? band.to : (band.max_occ != null ? band.max_occ : null),
      start: spec.start,
      end: spec.end
    };
    return spec;
  }
  function fromRoom(row) {
    var spec = shell(row, {
      kind: "room_attendant",
      checkoutMin: finite(row.checkoutMin != null ? row.checkoutMin : row.minutes_per_checkout),
      stayoverMin: finite(row.stayoverMin != null ? row.stayoverMin : row.minutes_per_stayover),
      suiteMin: finite(row.suiteMin != null ? row.suiteMin : row.minutes_per_suite)
    });
    return spec;
  }
  function normalize(standards, bands) {
    var byId = {};
    (bands || []).forEach(function (b) {
      var id = String(b.standard_id);
      byId[id] = byId[id] || [];
      byId[id].push(b);
    });
    var out = [];
    (standards || []).forEach(function (row) {
      if (!row) return;
      if (row.kind === "fixed" || row.kind === "fixed_fte") { out.push(fromFixed(row)); return; }
      if (row.kind === "tiered") { out.push(fromTiers(row, row.tiers)); return; }
      if (row.kind === "per_sold") { out.push(fromSold(row, row)); return; }
      if (row.kind === "per_room" || isRoomAttendant(row)) { out.push(fromRoom(row)); return; }
      var list = byId[String(row.id)] || [];
      var hours = list.filter(function (b) { return Number(b.hours_per_day) > 0; });
      var mins = list.filter(function (b) { return Number(b.minutes_per_room) > 0; });
      if (hours.length) out.push(fromTiers(row, hours));
      else if (mins.length) out.push(fromSold(row, mins[0]));
      else if (row.minutes_per_checkout != null || row.minutes_per_stayover != null) out.push(fromRoom(row));
      else if (row.fixed_hours_per_day != null || row.hoursPerDay != null) out.push(fromFixed(row));
    });
    out.sort(function (a, b) {
      var ia = ORDER.indexOf(a.id), ib = ORDER.indexOf(b.id);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });
    return out;
  }
  function cleanCount(row, camel, snake) {
    if (!row) return 0;
    if (row[camel] == null && row[snake] == null) return 0;
    var n = finite(row[camel] != null ? row[camel] : row[snake]);
    return n == null || n < 0 ? 0 : n;
  }
  function cleanRatio(rows) {
    var sold = 0, co = 0, so = 0, suite = 0, deep = 0, days = 0, from = "", to = "";
    (rows || []).forEach(function (row) {
      if (!row) return;
      var occupied = finite(row.occupied != null ? row.occupied : row.occupied_rooms);
      var checkout = finite(row.coCleans != null ? row.coCleans : row.co_cleans);
      var stay = finite(row.soCleans != null ? row.soCleans : row.so_cleans);
      if (occupied == null || checkout == null || stay == null) return;
      var date = String(row.date || row.occ_date || "").slice(0, 10);
      sold += occupied;
      co += checkout;
      so += stay;
      suite += cleanCount(row, "suiteCleans", "suite_cleans");
      deep += cleanCount(row, "deepCleans", "deep_cleans");
      days += 1;
      if (date && (!from || date < from)) from = date;
      if (date && (!to || date > to)) to = date;
    });
    var cleaned = co + so + suite + deep;
    if (!days || sold <= 0 || cleaned <= 0) {
      return { loaded: false, roomsSold: 0, roomsCleaned: 0, checkouts: 0, stayovers: 0, suites: 0, deeps: 0, checkoutCleans: 0, ratio: null, split: false, days: 0, from: "", to: "" };
    }
    return {
      loaded: true,
      roomsSold: sold,
      roomsCleaned: cleaned,
      checkouts: co,
      stayovers: so,
      suites: suite,
      deeps: deep,
      checkoutCleans: co + deep,
      ratio: cleaned / sold,
      split: true,
      days: days,
      from: from,
      to: to,
      source: "daily_occupancy actual, Hotel Effectiveness, (co_cleans + so_cleans + suite_cleans + deep_cleans) / occupied_rooms"
    };
  }
  function prepare(input) {
    input = input || {};
    var now = input.now ? new Date(input.now) : new Date();
    var forecast = {};
    (input.forecast || []).forEach(function (row) {
      if (!row) return;
      if (row.provider && row.provider !== "lighthouse") return;
      if (row.forecast_provider && row.forecast_provider !== "lighthouse") return;
      if (row.source && row.source !== "forecast") return;
      var date = String(row.date || row.occ_date || "").slice(0, 10);
      if (!date) return;
      forecast[date] = {
        rooms: finite(row.rooms != null ? row.rooms : row.occupied_rooms),
        updatedAt: row.updatedAt || row.updated_at || null
      };
    });
    var overrides = {};
    var src = input.overrides || {};
    Object.keys(src).forEach(function (date) {
      var value = src[date];
      var rooms = finite(value && typeof value === "object" ? value.rooms : value);
      if (rooms == null || rooms < 0) return;
      overrides[date] = rooms;
    });
    return {
      hotel: input.hotel || HOTEL,
      now: now,
      forecast: forecast,
      overrides: overrides,
      history: cleanRatio(input.history || []),
      standards: normalize(input.standards || [], input.bands || [])
    };
  }
  function occupancy(state, date) {
    var row = state.forecast[date] || null;
    var fresh = !!(row && row.rooms != null && isCurrent(row.updatedAt, state.now));
    var hasOverride = Object.prototype.hasOwnProperty.call(state.overrides, date);
    var override = hasOverride ? state.overrides[date] : null;
    var inUse = override != null ? "override" : (fresh ? "lighthouse" : null);
    return {
      date: date,
      lighthouse: row ? row.rooms : null,
      updatedAt: row ? row.updatedAt : null,
      present: !!row,
      current: fresh,
      override: override,
      inUse: inUse,
      rooms: inUse === "override" ? override : (fresh ? row.rooms : null)
    };
  }
  function active(spec, date) {
    if (spec.start && spec.start > date) return false;
    if (spec.end && spec.end < date) return false;
    return true;
  }
  function positionResult(spec, occ, prior, history, date) {
    var basisOcc = spec.basis === "same" ? occ : prior;
    var out = {
      id: spec.id,
      en: spec.en,
      es: spec.es,
      schedule: spec.schedule,
      basis: spec.kind === "fixed" ? "fixed" : spec.basis,
      kind: spec.kind,
      calculated: false,
      hours: null,
      rooms: basisOcc.rooms,
      reason: ""
    };
    if (spec.kind === "fixed") {
      out.calculated = spec.hoursPerDay != null;
      out.hours = spec.hoursPerDay;
      out.rooms = null;
      out.reason = out.calculated ? "" : "standard";
      return out;
    }
    var flat = frontDeskFlat(spec, date);
    if (flat) {
      out.calculated = true;
      out.hours = flat.hours;
      out.temporary = true;
      out.through = flat.through;
      out.reason = "";
      return out;
    }
    if (basisOcc.rooms == null) {
      out.reason = basisOcc.present && !basisOcc.current ? "stale" : "missing";
      return out;
    }
    if (spec.kind === "room_attendant") {
      if (spec.checkoutMin == null || spec.stayoverMin == null) { out.reason = "standard"; return out; }
      if (!history.loaded) { out.reason = "ratio"; return out; }
      out.rooms = basisOcc.rooms;
      out.estCleans = basisOcc.rooms * history.roomsCleaned / history.roomsSold;
      out.estCheckout = basisOcc.rooms * history.checkoutCleans / history.roomsSold;
      out.estStayover = basisOcc.rooms * history.stayovers / history.roomsSold;
      out.estSuite = basisOcc.rooms * history.suites / history.roomsSold;
      out.checkoutMin = spec.checkoutMin;
      out.stayoverMin = spec.stayoverMin;
      out.suiteMin = spec.suiteMin;
      if (history.suites > 0 && spec.suiteMin == null) { out.reason = "suite"; return out; }
      var suiteMin = spec.suiteMin == null ? 0 : spec.suiteMin;
      out.hours = out.estCheckout * spec.checkoutMin / 60 + out.estStayover * spec.stayoverMin / 60 + out.estSuite * suiteMin / 60;
      out.calculated = true;
      return out;
    }
    var lib = stdApi();
    if (!lib) { out.reason = "standard"; return out; }
    var ctx = spec.basis === "same"
      ? { roomsSold: basisOcc.rooms, roomsSoldPrev: null }
      : { roomsSold: null, roomsSoldPrev: basisOcc.rooms };
    var hours = lib.hoursFor([spec.row], spec.row.position, date, ctx);
    out.hours = hours;
    out.calculated = hours != null && isFinite(hours);
    out.reason = out.calculated ? "" : "standard";
    return out;
  }
  function dayPlan(state, date) {
    if (!state || state.hotel !== HOTEL) return { enabled: false, date: date, positions: [] };
    var occ = occupancy(state, date);
    var priorDate = addDays(date, -1);
    var prior = occupancy(state, priorDate);
    var positions = [];
    (state.standards || []).forEach(function (spec) {
      if (!active(spec, date)) return;
      positions.push(positionResult(spec, occ, prior, state.history, date));
    });
    return { enabled: true, date: date, occupancy: occ, priorDate: priorDate, prior: prior, history: state.history, positions: positions };
  }
  function round2(n) {
    var v = Number(n);
    if (!isFinite(v)) return null;
    return Math.round(v * 100) / 100;
  }
  function scheduleFrom(state, scheduleName, date) {
    var day = dayPlan(state, date);
    if (!day.enabled) return { calculated: false, hours: null, reason: "hotel" };
    var hit = null;
    day.positions.forEach(function (p) {
      if (p.schedule === scheduleName || p.en === scheduleName || p.id === scheduleName) hit = p;
    });
    if (!hit) return { calculated: false, hours: null, reason: "standard" };
    if (!hit.calculated) return { calculated: false, hours: null, reason: hit.reason || "missing" };
    return { calculated: true, hours: round2(hit.hours), raw: hit.hours, position: hit };
  }
  function canEditForecast(role, userHotel, hotel) {
    if ((hotel || HOTEL) !== HOTEL) return false;
    if (role === "Above Property" || role === "JR Corporate") return true;
    if ((role === "GM" || role === "AGM") && userHotel === HOTEL) return true;
    return false;
  }
  var DEPTS = [
    { id: "mgmt", en: "Management", es: "Gerencia", positions: ["agm"] },
    { id: "fd", en: "Front Desk", es: "Recepción", positions: ["fd_clerk"] },
    { id: "hk", en: "Housekeeping", es: "Housekeeping", positions: ["hskp_sup", "room_att", "exec_hk"] },
    { id: "breakfast", en: "Breakfast", es: "Desayuno", positions: ["breakfast"] },
    { id: "hp", en: "House person", es: "Houseman", positions: ["hskp_houseman"] },
    { id: "laundry", en: "Laundry", es: "Lavandería", positions: ["laundry"] },
    { id: "maint", en: "Maintenance", es: "Mantenimiento", positions: ["maint_eng"] }
  ];
  function idForSchedulePos(label) {
    var keys = Object.keys(NAMES);
    for (var i = 0; i < keys.length; i++) {
      var item = NAMES[keys[i]];
      if (item.schedule === label || item.en === label || item.id === label || keys[i] === label) return item.id;
    }
    return "";
  }
  function moneyCell(available, scheduled, actual) {
    var sch = scheduled == null ? 0 : Number(scheduled);
    if (!isFinite(sch) || sch < 0) sch = 0;
    var act = actual == null || actual === "" ? null : Number(actual);
    if (act != null && !isFinite(act)) act = null;
    var left = available == null ? null : round2(available - sch);
    var over = left != null && sch - available > 0.05;
    return {
      available: available,
      scheduled: round2(sch),
      actual: act == null ? null : round2(act),
      left: left,
      over: over,
      hoursOver: over ? round2(sch - available) : 0
    };
  }
  function addCells(rows) {
    var available = 0, scheduled = 0, actual = 0, any = false, actKnown = false, partial = false;
    (rows || []).forEach(function (row) {
      if (!row || row.available == null) { partial = true; return; }
      any = true;
      available += row.available;
      scheduled += row.scheduled || 0;
      if (row.actual != null) { actual += row.actual; actKnown = true; }
    });
    return Object.assign(moneyCell(any ? round2(available) : null, round2(scheduled), actKnown ? round2(actual) : null), { partial: partial });
  }
  function budget(state, dates, usage) {
    usage = usage || {};
    if (!state || state.hotel !== HOTEL) return { enabled: false, hotel: state && state.hotel, days: [], week: [], missingDates: [] };
    var scheduled = usage.scheduled || {};
    var actual = usage.actual || {};
    var specs = {};
    (state.standards || []).forEach(function (spec) { specs[spec.id] = spec; });
    var ids = ORDER.filter(function (id) { return specs[id]; });
    var missing = {};
    var days = (dates || []).map(function (date) {
      var plan = dayPlan(state, date);
      var byId = {};
      plan.positions.forEach(function (row) { byId[row.id] = row; });
      var positions = ids.map(function (id) {
        var spec = specs[id];
        var found = byId[id];
        var available = found && found.calculated ? round2(found.hours) : null;
        if (available == null) missing[date] = true;
        var key = id + "|" + date;
        return Object.assign({
          id: id, en: spec.en, es: spec.es, kind: spec.kind, fixed: spec.kind === "fixed", date: date
        }, moneyCell(available, scheduled[key], actual[key]));
      });
      return { date: date, positions: positions, total: addCells(positions) };
    });
    var week = ids.map(function (id) {
      var spec = specs[id];
      var cells = days.map(function (day) {
        return day.positions.filter(function (row) { return row.id === id; })[0];
      });
      var summed = addCells(cells);
      return Object.assign({ id: id, en: spec.en, es: spec.es, kind: spec.kind, fixed: spec.kind === "fixed" }, summed);
    });
    return {
      enabled: true,
      hotel: HOTEL,
      dates: dates || [],
      days: days,
      week: week,
      weekTotal: addCells(week),
      missingDates: Object.keys(missing).sort(),
      source: usage.source || "none",
      depts: DEPTS
    };
  }
  function deptRows(rows) {
    return DEPTS.map(function (dept) {
      var mine = rows.filter(function (row) { return dept.positions.indexOf(row.id) >= 0; });
      return Object.assign({ id: dept.id, en: dept.en, es: dept.es, positions: mine }, addCells(mine));
    }).filter(function (dept) { return dept.positions.length; });
  }
  function overage(hotel, positionId, position, period, row) {
    if (!row || !row.over) return null;
    return {
      hotel: hotel || HOTEL,
      positionId: positionId || "",
      position: position || "All positions",
      period: period,
      available: row.available,
      scheduled: row.scheduled,
      over: row.hoursOver
    };
  }
  function overages(report) {
    var out = [];
    if (!report || !report.enabled) return out;
    report.days.forEach(function (day) {
      day.positions.forEach(function (row) {
        var hit = overage(report.hotel, row.id, row.en, day.date, row);
        if (hit) out.push(hit);
      });
      var dayHit = overage(report.hotel, "", "All positions", day.date, day.total);
      if (dayHit) out.push(dayHit);
    });
    var weekPeriod = (report.dates[0] || "") + ":" + (report.dates[report.dates.length - 1] || "");
    report.week.forEach(function (row) {
      var hit = overage(report.hotel, row.id, row.en, weekPeriod, row);
      if (hit) out.push(hit);
    });
    var weekHit = overage(report.hotel, "", "All positions", weekPeriod, report.weekTotal);
    if (weekHit) out.push(weekHit);
    return out;
  }
  function alertKey(row) {
    return row.hotel + "|" + (row.positionId || "*") + "|" + row.period;
  }
  function alertChanges(previous, rows) {
    previous = previous || {};
    var send = [];
    var state = {};
    (rows || []).forEach(function (row) {
      var key = alertKey(row);
      var prior = previous[key];
      state[key] = { scheduled: row.scheduled, available: row.available };
      if (!prior) { send.push(row); return; }
      var worse = Number(row.scheduled) > Number(prior.scheduled) + 0.05;
      var forecastChanged = Math.abs(Number(row.available) - Number(prior.available)) > 0.05;
      if (worse || forecastChanged) send.push(row);
    });
    return { send: send, state: state };
  }
  function alertText(row, lang) {
    var es = lang === "es";
    var title = es ? "Sobre el plan · " + row.hotel : "Over schedule · " + row.hotel;
    var body = (es ? row.position : row.position) + " · " + row.period
      + (es ? " · Disponibles " : " · Available ") + row.available
      + (es ? " · Programadas " : " · Scheduled ") + row.scheduled
      + (es ? " · " : " · ") + row.over + (es ? " horas de más" : " hours over");
    return { title: title, body: body };
  }

  var api = {
    HOTEL: HOTEL,
    FRESH_MS: FRESH_MS,
    addDays: addDays,
    isCurrent: isCurrent,
    cleanRatio: cleanRatio,
    normalize: normalize,
    prepare: prepare,
    dayPlan: dayPlan,
    scheduleFrom: scheduleFrom,
    canEditForecast: canEditForecast,
    DEPTS: DEPTS,
    idForSchedulePos: idForSchedulePos,
    budget: budget,
    deptRows: deptRows,
    overages: overages,
    alertChanges: alertChanges,
    alertText: alertText
  };
  root.HHQLaborPlan = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var cache = { ready: false, mode: "loading", state: null, audit: [], error: "", dedupe: {}, imported: [] };
  try { cache.dedupe = JSON.parse(localStorage.getItem("hhq_mspwe_over_alert_v1") || "{}") || {}; } catch (e) { cache.dedupe = {}; }
  var weekOffset = 0;
  var langOverride = "";

  function lang() {
    if (langOverride === "es" || langOverride === "en") return langOverride;
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function tx(en, es) { return lang() === "es" ? es : en; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n, digits) {
    if (n == null || !isFinite(Number(n))) return "—";
    return (Math.round(Number(n) * Math.pow(10, digits)) / Math.pow(10, digits)).toFixed(digits);
  }
  function when(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(lang() === "es" ? "es-MX" : "en-US", {
        timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
      }).format(date) + " CT";
    } catch (e) { return ""; }
  }
  function roleNow() {
    try { return typeof authRole === "function" ? authRole() : ""; } catch (e) { return ""; }
  }
  function hotelNow() {
    try {
      var me = typeof meUser === "function" ? meUser() : null;
      return (me && me.hotel) || "";
    } catch (e) { return ""; }
  }
  function liveOn() {
    try { return typeof useRemote === "function" && !!useRemote() && root.sb; } catch (e) { return false; }
  }
  function paint() {
    try { if (typeof render === "function") render(); } catch (e) {}
  }
  function deviceOverrides() {
    try { return JSON.parse(localStorage.getItem(DEVICE_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function saveDevice(map) {
    try { localStorage.setItem(DEVICE_KEY, JSON.stringify(map)); } catch (e) {}
  }
  function historyRows(rows) {
    return (rows || []).filter(function (row) {
      return row && row.source === "actual" && row.forecast_provider === "hoteleffectiveness";
    }).map(function (row) {
      return { date: String(row.occ_date).slice(0, 10), occupied: row.occupied_rooms, coCleans: row.co_cleans, soCleans: row.so_cleans, suiteCleans: row.suite_cleans, deepCleans: row.deep_cleans };
    });
  }
  function forecastRows(rows) {
    return (rows || []).filter(function (row) {
      return row && row.source === "forecast" && row.forecast_provider === "lighthouse";
    }).map(function (row) {
      return { date: String(row.occ_date).slice(0, 10), rooms: row.occupied_rooms, updatedAt: row.updated_at, provider: "lighthouse", source: "forecast" };
    });
  }
  function applyState(forecast, history, standards, bands, overrides) {
    cache.state = prepare({
      hotel: HOTEL,
      now: new Date(),
      forecast: forecast,
      history: history,
      standards: standards,
      bands: bands,
      overrides: overrides
    });
    cache.ready = true;
  }
  function load() {
    if (!liveOn()) {
      cache.mode = "demo";
      cache.ready = true;
      cache.state = prepare({ hotel: HOTEL, forecast: [], history: [], standards: [], overrides: {} });
      return Promise.resolve(cache);
    }
    var sb = root.sb;
    return Promise.all([
      sb.from("daily_occupancy").select("occ_date,source,forecast_provider,occupied_rooms,co_cleans,so_cleans,suite_cleans,deep_cleans,updated_at").eq("hotel_id", HOTEL).limit(500),
      sb.from("labor_standards").select("id,position,fixed_hours_per_day,occupancy_basis,minutes_per_checkout,minutes_per_stayover,minutes_per_suite,hours_per_occupied_room,effective_from,effective_to,kind").eq("hotel_id", HOTEL).limit(50),
      sb.from("labor_standard_bands").select("standard_id,hours_per_day,minutes_per_room,min_occ,max_occ,basis").eq("hotel_id", HOTEL).limit(50),
      sb.from("labor_forecast_overrides").select("stay_date,occupied_rooms").eq("hotel_id", HOTEL).limit(400),
      sb.from("labor_daily_positions").select("work_date,position_label,scheduled_hours,actual_hours").eq("hotel_id", HOTEL).limit(2000)
    ]).then(function (parts) {
      var occ = parts[0] && !parts[0].error ? parts[0].data : null;
      var standards = parts[1] && !parts[1].error ? parts[1].data : null;
      var bands = parts[2] && !parts[2].error ? parts[2].data : null;
      if (!occ || !standards) {
        cache.mode = "error";
        cache.error = "load";
        cache.ready = true;
        cache.state = prepare({ hotel: HOTEL, forecast: [], history: [], standards: [], overrides: deviceOverrides() });
        return cache;
      }
      var overrides = {};
      if (parts[3] && !parts[3].error && parts[3].data) {
        cache.mode = "database";
        parts[3].data.forEach(function (row) { overrides[String(row.stay_date).slice(0, 10)] = Number(row.occupied_rooms); });
        sb.from("labor_forecast_override_audit").select("stay_date,lighthouse_rooms,from_rooms,to_rooms,actor_role,changed_at").eq("hotel_id", HOTEL).order("changed_at", { ascending: false }).limit(20).then(function (res) {
          cache.audit = res && !res.error ? res.data || [] : [];
        }, function () { cache.audit = []; });
      } else {
        cache.mode = "device";
        overrides = deviceOverrides();
      }
      cache.imported = parts[4] && !parts[4].error ? parts[4].data || [] : [];
      applyState(forecastRows(occ), historyRows(occ), standards, bands || [], overrides);
      return cache;
    }, function () {
      cache.mode = "error";
      cache.ready = true;
      cache.state = prepare({ hotel: HOTEL, forecast: [], history: [], standards: [], overrides: deviceOverrides() });
      return cache;
    });
  }
  function reasonText(code) {
    if (code === "stale") return tx("Not current. This forecast was not updated within 36 hours, so these hours cannot be calculated yet.", "No está actualizado. Este pronóstico no se actualizó en 36 horas, así que estas horas no se pueden calcular todavía.");
    if (code === "missing") return tx("Not current. No Lighthouse forecast is stored for the rooms this position needs, so the hours cannot be calculated yet.", "No está actualizado. No hay pronóstico de Lighthouse para los cuartos que este puesto necesita, así que las horas no se pueden calcular todavía.");
    if (code === "ratio") return tx("Clean ratio is not loaded. Room Attendant hours cannot be calculated yet.", "La proporción de limpieza no está cargada. Las horas de camarista no se pueden calcular todavía.");
    if (code === "split") return tx("History does not include both checkout cleans and stayover cleans, so the 30/15 split is not used. Room Attendant hours cannot be calculated yet.", "El historial no trae limpiezas de salida y de continuación, así que no se usa la división de 30/15. Las horas de camarista no se pueden calcular todavía.");
    if (code === "suite") return tx("Suite cleans are in the ratio, and the stored standard has no suite minutes, so Room Attendant hours cannot be calculated yet.", "Las limpiezas de suite están en la proporción, y el estándar guardado no trae minutos de suite, así que las horas de camarista no se pueden calcular todavía.");
    return tx("Cannot calculate yet.", "No se puede calcular todavía.");
  }
  function ratioHtml(history) {
    if (!history || !history.loaded) {
      return "<p class=\"lp-miss\" data-ratio=\"missing\">" + esc(tx("Clean ratio: not loaded. Cannot calculate Room Attendant yet. The ratio is rooms cleaned / rooms sold from Hotel Effectiveness co_cleans, so_cleans, suite_cleans, and deep_cleans.", "Proporción de limpieza: no está cargada. La camarista no se puede calcular todavía. La proporción es cuartos limpiados / cuartos vendidos, de co_cleans, so_cleans, suite_cleans y deep_cleans de Hotel Effectiveness.")) + "</p>";
    }
    var parts = tx(
      "Checkout cleans " + fmt(history.checkouts, 0) + " · Stayover cleans " + fmt(history.stayovers, 0) + " · Suite cleans " + fmt(history.suites, 0) + " · Deep cleans " + fmt(history.deeps, 0) + ". Deep cleans count as checkout cleans (30 min), not as stayovers (15 min).",
      "Limpiezas de salida " + fmt(history.checkouts, 0) + " · limpiezas de continuación " + fmt(history.stayovers, 0) + " · limpiezas de suite " + fmt(history.suites, 0) + " · limpiezas profundas " + fmt(history.deeps, 0) + ". Las profundas cuentan como salida (30 min), no como continuación (15 min)."
    );
    return "<section class=\"lp-ratio\" data-ratio=\"loaded\"><h3>" + esc(tx("Historical clean ratio", "Proporción histórica de limpieza")) + "</h3><p><b>" + esc(tx("Rooms cleaned / rooms sold", "Cuartos limpiados / cuartos vendidos")) + "</b> " + esc(fmt(history.roomsCleaned, 0) + " / " + fmt(history.roomsSold, 0)) + " = <b>" + esc(fmt(history.ratio, 4)) + "</b></p><p>" + esc(tx("Source: daily_occupancy actual rows whose forecast provider is Hotel Effectiveness. Rooms cleaned = co_cleans + so_cleans + suite_cleans + deep_cleans. " + history.days + " days, " + history.from + " through " + history.to + ".", "Fuente: filas reales de daily_occupancy con proveedor Hotel Effectiveness. Cuartos limpiados = co_cleans + so_cleans + suite_cleans + deep_cleans. " + history.days + " días, del " + history.from + " al " + history.to + ".")) + "</p><p>" + esc(parts) + "</p><p>" + esc(tx("The Lighthouse forecast rows have checkout and stayover fields, and those fields are not clean counts. Clean columns are empty on the forecast, so they are not used.", "Las filas del pronóstico de Lighthouse traen salida y continuación, y esos campos no son limpiezas. Las columnas de limpieza están vacías en el pronóstico, así que no se usan.")) + "</p></section>";
  }
  function occLine(occ, labelEn, labelEs) {
    if (!occ) return "";
    var bits = "<h3>" + esc(tx(labelEn, labelEs)) + " · " + esc(occ.date) + "</h3>";
    if (occ.lighthouse == null && !occ.present) {
      bits += "<p class=\"lp-miss\" data-forecast=\"missing\">" + esc(tx("Not current. No Lighthouse forecast row is stored for this date.", "No está actualizado. No hay fila de pronóstico de Lighthouse para esta fecha.")) + "</p>";
    } else if (!occ.current) {
      bits += "<p class=\"lp-miss\" data-forecast=\"stale\">" + esc(tx("Not current. Lighthouse rooms sold " + fmt(occ.lighthouse, 0) + " were last updated " + (when(occ.updatedAt) || "—") + " and are not used.", "No está actualizado. Los cuartos vendidos de Lighthouse " + fmt(occ.lighthouse, 0) + " se actualizaron por última vez " + (when(occ.updatedAt) || "—") + " y no se usan.")) + "</p>";
    } else {
      bits += "<p data-forecast=\"lighthouse\">" + esc(tx("Lighthouse forecast: " + fmt(occ.lighthouse, 0) + " rooms sold", "Pronóstico de Lighthouse: " + fmt(occ.lighthouse, 0) + " cuartos vendidos")) + " · " + esc(when(occ.updatedAt)) + (occ.inUse === "lighthouse" ? " · <b>" + esc(tx("In use", "En uso")) + "</b>" : " · " + esc(tx("Original", "Original"))) + "</p>";
    }
    if (occ.override != null) {
      bits += "<p data-forecast=\"override\"><b>" + esc(tx("Override in use: " + fmt(occ.override, 0) + " rooms sold", "Ajuste en uso: " + fmt(occ.override, 0) + " cuartos vendidos")) + "</b></p>";
    }
    return bits;
  }
  function positionHtml(p) {
    var name = tx(p.en, p.es);
    if (p.kind === "fixed") {
      return "<li data-pos=\"" + esc(p.id) + "\"><b>" + esc(name) + "</b> · " + esc(fmt(p.hours, 2)) + " " + esc(tx("hours", "horas")) + " · " + esc(tx("Fixed in the stored standard. Does not change with occupancy.", "Fijo en el estándar guardado. No cambia con la ocupación.")) + "</li>";
    }
    var whenBasis = p.basis === "same" ? tx("same-night forecast", "pronóstico de la misma noche") : tx("prior-night forecast", "pronóstico de la noche anterior");
    if (!p.calculated) {
      return "<li data-pos=\"" + esc(p.id) + "\" data-calc=\"0\"><b>" + esc(name) + "</b> · " + esc(whenBasis) + " · " + esc(reasonText(p.reason)) + "</li>";
    }
    if (p.temporary) {
      return "<li data-pos=\"" + esc(p.id) + "\" data-temp=\"fd\"><b>" + esc(name) + "</b> · <b>" + esc(fmt(p.hours, 2)) + " " + esc(tx("hours", "horas")) + "</b> · " + esc(tx("Temporary: 24 FD hrs/day while AGM open, through Dec 31", "Temporal: 24 h de recepción al día mientras el AGM está vacante, hasta el 31 de dic.")) + "</li>";
    }
    if (p.kind === "room_attendant") {
      var suiteBit = p.suiteMin == null ? "" : " + " + tx("suite", "suite") + " " + fmt(p.estSuite, 1) + " × " + fmt(p.suiteMin, 0) + " min";
      return "<li data-pos=\"room_att\"><b>" + esc(name) + "</b> · " + esc(whenBasis) + " · " + esc(fmt(p.rooms, 0)) + " " + esc(tx("rooms sold", "cuartos vendidos")) + " × " + esc(tx("clean ratio", "proporción")) + " = " + esc(fmt(p.estCleans, 1)) + " " + esc(tx("estimated cleans", "limpiezas estimadas")) + " · " + esc(tx("checkout, including deep cleans", "salida, incluidas las profundas")) + " " + esc(fmt(p.estCheckout, 1)) + " × " + esc(fmt(p.checkoutMin, 0)) + " min + " + esc(tx("stayover", "continuación")) + " " + esc(fmt(p.estStayover, 1)) + " × " + esc(fmt(p.stayoverMin, 0)) + " min" + esc(suiteBit) + " = <b>" + esc(fmt(p.hours, 2)) + " " + esc(tx("hours", "horas")) + "</b> · " + esc(tx("Estimate. Not a count of rooms cleaned today.", "Estimado. No es el conteo de cuartos limpiados hoy.")) + "</li>";
    }
    var how = p.kind === "per_sold"
      ? tx("5 minutes per room sold, not per room cleaned.", "5 minutos por cuarto vendido, no por cuarto limpiado.")
      : tx("Stored occupancy band on rooms sold.", "Banda de ocupación guardada sobre cuartos vendidos.");
    return "<li data-pos=\"" + esc(p.id) + "\"><b>" + esc(name) + "</b> · " + esc(whenBasis) + " · " + esc(fmt(p.rooms, 0)) + " " + esc(tx("rooms sold", "cuartos vendidos")) + " · <b>" + esc(fmt(p.hours, 2)) + " " + esc(tx("hours", "horas")) + "</b> · " + esc(how) + "</li>";
  }
  function editorHtml(occ, canEdit) {
    if (!canEdit) return "";
    var value = occ.override == null ? "" : String(occ.override);
    return "<label class=\"lp-ov\">" + esc(tx("Override rooms sold", "Ajuste de cuartos vendidos")) + " <input inputmode=\"numeric\" data-date=\"" + esc(occ.date) + "\" value=\"" + esc(value) + "\" onchange=\"HHQLaborPlan.setRooms('" + esc(occ.date) + "', this.value)\"></label>";
  }
  function dayHtml(day, canEdit) {
    if (!day.enabled) return "";
    return "<article class=\"lp-day\" data-date=\"" + esc(day.date) + "\">" + occLine(day.occupancy, "This date", "Esta fecha") + editorHtml(day.occupancy, canEdit) + "<p>" + esc(tx("Prior night used by Breakfast, Houseman, Supervisor, Laundry, and Room Attendant.", "La noche anterior la usan Desayuno, Houseman, Supervisor, Lavandería y Camarista.")) + "</p>" + occLine(day.prior, "Prior night", "Noche anterior") + "<ul class=\"lp-pos\">" + day.positions.map(positionHtml).join("") + "</ul></article>";
  }
  function roleLabel(role) {
    if (role === "gm") return "GM";
    if (role === "agm") return "AGM";
    if (role === "above_property") return tx("JR Corporate", "JR Corporativo");
    return role || "";
  }
  function auditHtml() {
    if (cache.mode === "device") {
      return "<p class=\"lp-miss\" data-audit=\"device\">" + esc(tx("Saved on this device only. The audit table is in the review migration and has not been applied, so this override is not in the database yet.", "Guardado solo en este dispositivo. La tabla de auditoría está en la migración de revisión y no se ha aplicado, así que este ajuste todavía no está en la base de datos.")) + "</p>";
    }
    if (!cache.audit || !cache.audit.length) return "";
    var rows = cache.audit.map(function (row) {
      var from = row.from_rooms == null ? tx("none", "ninguno") : fmt(row.from_rooms, 0);
      var to = row.to_rooms == null ? tx("cleared", "quitado") : fmt(row.to_rooms, 0);
      return "<li>" + esc(String(row.stay_date).slice(0, 10)) + " · " + esc(roleLabel(row.actor_role)) + " · " + esc(from) + " → " + esc(to) + " · " + esc(when(row.changed_at)) + " · " + esc(tx("Lighthouse original", "Lighthouse original")) + " " + esc(row.lighthouse_rooms == null ? "—" : fmt(row.lighthouse_rooms, 0)) + "</li>";
    }).join("");
    return "<section data-audit=\"1\"><h3>" + esc(tx("Override audit", "Auditoría del ajuste")) + "</h3><ul>" + rows + "</ul></section>";
  }
  function pageHtml() {
    var canEdit = canEditForecast(roleNow(), hotelNow(), HOTEL);
    var intro = "<div class=\"raw lp-fc\" id=\"lpForecast\"><h2>" + esc(tx("Labor plan", "Plan de labor")) + " · Golden Valley</h2>";
    if (typeof LPX !== "undefined" && LPX.setHotel && roleNow() === "Above Property" && typeof HOTELS !== "undefined") {
      intro += "<div class=\"lp-seg\">" + Object.keys(HOTELS).map(function (code) {
        return "<button type=\"button\" class=\"" + (code === HOTEL ? "on" : "") + "\" onclick=\"LPX.setHotel('" + code + "')\">" + esc(code) + "</button>";
      }).join("") + "</div>";
    }
    intro += "<p>" + esc(tx("Plan hours use the Lighthouse forecast on daily occupancy for Golden Valley. They are not last night's actual occupancy, and they are not a flat 8 hours. A forecast row is current for 36 hours after it was updated.", "Las horas del plan usan el pronóstico de Lighthouse en la ocupación diaria de Golden Valley. No son la ocupación real de anoche, ni 8 horas fijas. Una fila de pronóstico está vigente 36 horas después de actualizarse.")) + "</p>";
    if (!liveOn() || cache.mode === "demo") {
      return intro + "<p class=\"lp-miss\">" + esc(tx("The Lighthouse forecast loads after staff sign-in. Plan hours cannot be calculated yet.", "El pronóstico de Lighthouse se carga después de entrar. Las horas del plan no se pueden calcular todavía.")) + "</p></div>";
    }
    if (!cache.ready || !cache.state) {
      return intro + "<p>" + esc(tx("Loading the Lighthouse forecast…", "Cargando el pronóstico de Lighthouse…")) + "</p></div>";
    }
    if (cache.mode === "error") {
      return intro + "<p class=\"lp-miss\">" + esc(tx("Not current. The Lighthouse forecast or the stored standards could not be loaded, so plan hours cannot be calculated yet.", "No está actualizado. No se pudo cargar el pronóstico de Lighthouse o los estándares, así que las horas del plan no se pueden calcular todavía.")) + "</p></div>";
    }
    var days = [];
    if (typeof weekDates === "function") days = weekDates(weekOffset).map(function (d) { return ymd(d); });
    var body = days.map(function (date) { return dayHtml(dayPlan(cache.state, date), canEdit); }).join("");
    var note = canEdit ? "" : "<p>" + esc(tx("View only. GM, AGM, and JR Corporate can change the rooms sold used for this hotel.", "Solo lectura. El gerente, el gerente asistente y JR Corporativo pueden cambiar los cuartos vendidos de este hotel.")) + "</p>";
    return intro + fdFlatNote(days) + "<div class=\"lp-wk\"><button type=\"button\" onclick=\"HHQLaborPlan.shiftWeek(-1)\">‹</button><b>" + esc(days[0] || "") + " – " + esc(days[6] || "") + "</b><button type=\"button\" onclick=\"HHQLaborPlan.shiftWeek(1)\">›</button></div>" + budgetCard(days) + ratioHtml(cache.state.history) + body + note + auditHtml() + "</div>";
  }
  function weekDatesNow() {
    if (typeof weekDates === "function") return weekDates(weekOffset).map(function (d) { return ymd(d); });
    return [];
  }
  function shiftHours(start, end) {
    if (typeof shHrs === "function") return shHrs(start, end);
    if (!start || !end || String(start).indexOf(":") < 0 || String(end).indexOf(":") < 0) return 0;
    var a = String(start).slice(0, 5).split(":").map(Number);
    var b = String(end).slice(0, 5).split(":").map(Number);
    var mins = (b[0] * 60 + b[1]) - (a[0] * 60 + a[1]);
    if (mins < 0) mins += 24 * 60;
    return mins / 60;
  }
  function usageNow(dates) {
    var scheduled = {};
    var actual = {};
    var hotelShifts = false;
    var imported = false;
    var example = true;
    try { example = !(typeof remoteLabor !== "undefined" && remoteLabor); } catch (e) { example = true; }
    (cache.imported || []).forEach(function (row) {
      var id = idForSchedulePos(row.position || row.position_label || "");
      var date = String(row.date || row.work_date || "").slice(0, 10);
      if (!id || dates.indexOf(date) < 0) return;
      var key = id + "|" + date;
      if (row.scheduled != null || row.scheduled_hours != null) {
        scheduled[key] = (scheduled[key] || 0) + Number(row.scheduled != null ? row.scheduled : row.scheduled_hours);
        imported = true;
      }
      if (row.actual != null || row.actual_hours != null) actual[key] = (actual[key] || 0) + Number(row.actual != null ? row.actual : row.actual_hours);
    });
    var shifts = [];
    try { shifts = (typeof S !== "undefined" && S.shifts) || []; } catch (e2) { shifts = []; }
    shifts.forEach(function (shift) {
      if (!shift || shift.scope !== HOTEL || dates.indexOf(shift.date) < 0) return;
      if (shift.origin !== "hotelhq" && !shift.sb_id) return;
      var id = idForSchedulePos(shift.pos || "");
      if (!id) return;
      var key = id + "|" + shift.date;
      scheduled[key] = (scheduled[key] || 0) + shiftHours(shift.start, shift.end);
      hotelShifts = true;
    });
    return {
      scheduled: hotelShifts ? scheduledFrom(shifts, dates) : scheduled,
      actual: actual,
      source: hotelShifts ? "hotelhq" : (imported ? "imported" : "none"),
      example: example && !hotelShifts
    };
  }
  function scheduledFrom(shifts, dates) {
    var scheduled = {};
    shifts.forEach(function (shift) {
      if (!shift || shift.scope !== HOTEL || dates.indexOf(shift.date) < 0) return;
      if (shift.origin !== "hotelhq" && !shift.sb_id) return;
      var id = idForSchedulePos(shift.pos || "");
      if (!id) return;
      var key = id + "|" + shift.date;
      scheduled[key] = (scheduled[key] || 0) + shiftHours(shift.start, shift.end);
    });
    return scheduled;
  }
  function currentBudget(dates) {
    if (!cache.state) return null;
    var usage = usageNow(dates);
    if (usage.source !== "hotelhq") {
      var scheduled = {};
      (cache.imported || []).forEach(function (row) {
        var id = idForSchedulePos(row.position || row.position_label || "");
        var date = String(row.date || row.work_date || "").slice(0, 10);
        if (!id || dates.indexOf(date) < 0) return;
        if (row.scheduled == null && row.scheduled_hours == null) return;
        var key = id + "|" + date;
        scheduled[key] = (scheduled[key] || 0) + Number(row.scheduled != null ? row.scheduled : row.scheduled_hours);
      });
      usage.scheduled = scheduled;
    }
    return budget(cache.state, dates, usage);
  }
  function fdFlatNote(dates) {
    var hit = (dates || []).some(function (date) { return date >= FD_FLAT.from && date <= FD_FLAT.through; });
    if (!hit) return "";
    return "<p data-fd-flat=\"1\"><b>" + esc(tx("Temporary: 24 FD hrs/day while AGM open, through Dec 31", "Temporal: 24 h de recepción al día mientras el AGM está vacante, hasta el 31 de dic.")) + "</b> " + esc(tx("AGM stays at its stored fixed hours. Those hours are not part of the 24.", "El AGM se queda en sus horas fijas guardadas. Esas horas no forman parte de las 24.")) + "</p>";
  }
  function numCell(n) { return n == null ? "—" : fmt(n, 2); }
  function budgetSentence(report) {
    var total = report.weekTotal || {};
    var left = total.left == null ? "—" : fmt(total.left, 2);
    var avail = total.available == null ? "—" : fmt(total.available, 2);
    var line = tx(
      "You have " + avail + " hours available this week; " + fmt(total.scheduled, 2) + " scheduled; " + left + " left.",
      "Tienes " + avail + " horas disponibles esta semana; " + fmt(total.scheduled, 2) + " programadas; quedan " + left + "."
    );
    if (report.missingDates && report.missingDates.length) {
      line += " " + tx(
        "Not current for " + report.missingDates.join(", ") + ". Hours that cannot be calculated are blank and are not in the week total.",
        "No está actualizado el " + report.missingDates.join(", ") + ". Las horas que no se pueden calcular quedan en blanco y no entran en el total de la semana."
      );
    }
    if (report.source === "none") {
      line += " " + tx("No HotelHQ schedule or imported schedule yet. These are the hours to schedule to.", "Aún no hay horario de HotelHQ ni horario importado. Estas son las horas a las que hay que programar.");
    } else if (report.source === "imported") {
      line += " " + tx("Scheduled hours are the imported schedule.", "Las horas programadas son el horario importado.");
    }
    return line;
  }
  function budgetTable(report) {
    var head = "<tr><th>" + esc(tx("Position", "Puesto")) + "</th><th>" + esc(tx("Available", "Disponibles")) + "</th><th>" + esc(tx("Scheduled", "Programadas")) + "</th><th>" + esc(tx("Actual so far", "Reales hasta ahora")) + "</th><th>" + esc(tx("Left", "Quedan")) + "</th></tr>";
    function rowHtml(row, name) {
      var flag = row.over ? " <b class=\"lp-miss\">" + esc(tx("Over by " + fmt(row.hoursOver, 2), "De más " + fmt(row.hoursOver, 2))) + "</b>" : "";
      return "<tr data-budget=\"" + esc(row.id || name) + "\"" + (row.over ? " data-over=\"1\"" : "") + "><td>" + esc(name) + "</td><td>" + esc(numCell(row.available)) + "</td><td>" + esc(numCell(row.scheduled)) + "</td><td>" + esc(numCell(row.actual)) + "</td><td>" + esc(numCell(row.left)) + flag + "</td></tr>";
    }
    var body = report.week.map(function (row) { return rowHtml(row, tx(row.en, row.es)); }).join("");
    var days = report.days.map(function (day) {
      var lines = day.positions.map(function (row) { return rowHtml(row, tx(row.en, row.es)); }).join("");
      return "<h3>" + esc(day.date) + "</h3><table class=\"lp-budget\"><thead>" + head + "</thead><tbody>" + lines + rowHtml(day.total, tx("Day total", "Total del día")) + "</tbody></table>";
    }).join("");
    return "<section class=\"lp-budget-wrap\" id=\"lpBudget\"><h3>" + esc(tx("Hours available to schedule", "Horas disponibles para programar")) + "</h3>" + fdFlatNote(report.dates) + "<p id=\"lpBudgetSentence\"><b>" + esc(budgetSentence(report)) + "</b></p><table class=\"lp-budget\"><thead>" + head + "</thead><tbody>" + body + rowHtml(report.weekTotal, tx("Week", "Semana")) + "</tbody></table>" + days + "</section>";
  }
  function corporateHtml(report) {
    var rows = overages(report);
    var hotels = {};
    rows.forEach(function (row) {
      if (row.positionId) return;
      if (String(row.period).indexOf(":") < 0) return;
      hotels[row.hotel] = row;
    });
    var keys = Object.keys(hotels);
    if (!keys.length) {
      var any = rows.some(function (row) { return row.positionId; });
      if (!any) return "<section id=\"lpCorporate\"><h3>" + esc(tx("Over-schedule hotels", "Hoteles sobre el plan")) + "</h3><p>" + esc(tx("No hotels are over schedule.", "Ningún hotel está sobre el plan.")) + "</p></section>";
    }
    var list = rows.filter(function (row) { return row.hotel === HOTEL; }).map(function (row) {
      return "<li data-over-alert=\"1\">" + esc(alertText(row, lang()).body) + "</li>";
    }).join("");
    return "<section id=\"lpCorporate\"><h3>" + esc(tx("Over-schedule hotels", "Hoteles sobre el plan")) + "</h3><p><b>Golden Valley · MSPWE</b></p><ul>" + list + "</ul></section>";
  }
  function budgetCard(dates) {
    var report = currentBudget(dates);
    if (!report || !report.enabled) return "";
    postOverAlerts(report);
    var corp = "";
    try { if (roleNow() === "Above Property") corp = corporateHtml(report); } catch (e) { corp = ""; }
    return corp + budgetTable(report);
  }
  function postOverAlerts(report) {
    if (!report || report.source === "none" || report.source === "example") return;
    var changes = alertChanges(cache.dedupe, overages(report));
    if (!changes.send.length) return;
    cache.dedupe = changes.state;
    try { localStorage.setItem("hhq_mspwe_over_alert_v1", JSON.stringify(cache.dedupe)); } catch (e) {}
    changes.send.forEach(function (row) {
      var text = alertText(row, "en");
      var textEs = alertText(row, "es");
      if (typeof careAlert === "function") careAlert(text.title, lang() === "es" ? textEs.body : text.body, { roles: ["Above Property", "GM", "AGM"], hotel: HOTEL, kind: "labor_over_schedule" });
      if (!liveOn()) return;
      root.sb.from("notifications").insert({
        event: "labor_over_schedule",
        hotel_id: HOTEL,
        payload: { position: row.position, period: row.period, available: row.available, scheduled: row.scheduled, over: row.over },
        pending_action: "initial",
        status: "pending",
        requires_ack: true
      }).then(function () {}, function () {});
    });
  }
  api.budgetCard = function (dates) { return budgetCard(dates && dates.length ? dates : weekDatesNow()); };
  api.pageHtml = pageHtml;
  api.scheduleHours = function (hotel, pos, date) {
    if (hotel !== HOTEL || !cache.state) return { calculated: false, hours: null, reason: "loading" };
    return scheduleFrom(cache.state, pos, date);
  };
  api.scheduleNote = function () {
    return "<p class=\"wlnote raw\" id=\"mspwePlanNote\">" + esc(tx("Golden Valley plan hours follow the Lighthouse forecast and the historical clean ratio. Open Labor Plan to see rooms cleaned / rooms sold. A dash means the forecast for that day is not current.", "Las horas del plan de Golden Valley siguen el pronóstico de Lighthouse y la proporción histórica de limpieza. Abre Plan de labor para ver cuartos limpiados / cuartos vendidos. Una raya significa que el pronóstico de ese día no está actualizado.")) + "</p>";
  };
  api.embedHtml = function (date, which) {
    langOverride = which === "es" || which === "en" ? which : "";
    var html = "<div class=\"raw lp-fc\" data-embed=\"1\">" + (cache.state ? ratioHtml(cache.state.history) + dayHtml(dayPlan(cache.state, date), false) : "<p class=\"lp-miss\">" + esc(tx("Not current. The Lighthouse forecast is not loaded, so plan hours cannot be calculated yet.", "No está actualizado. El pronóstico de Lighthouse no está cargado, así que las horas del plan no se pueden calcular todavía.")) + "</p>") + "</div>";
    langOverride = "";
    return html;
  };
  api.positionLine = function (positionId, date) {
    if (!cache.state) return "";
    var name = BY_ID[positionId];
    if (!name) return "";
    var day = dayPlan(cache.state, date);
    var hit = null;
    day.positions.forEach(function (p) { if (p.id === positionId) hit = p; });
    if (!hit) return "<small class=\"raw\">" + esc(tx("No stored standard is active for this date.", "No hay un estándar guardado vigente para esta fecha.")) + "</small>";
    if (hit.temporary) return "<small class=\"raw\" data-temp=\"fd\">" + esc(tx("Plan " + date + ": " + fmt(hit.hours, 2) + " hours. Temporary: 24 FD hrs/day while AGM open, through Dec 31.", "Plan " + date + ": " + fmt(hit.hours, 2) + " horas. Temporal: 24 h de recepción al día mientras el AGM está vacante, hasta el 31 de dic.")) + "</small>";
    if (!hit.calculated) return "<small class=\"raw lp-miss\">" + esc(tx("Plan ", "Plan ") + date + ": " + reasonText(hit.reason)) + "</small>";
    return "<small class=\"raw\">" + esc(tx("Plan " + date + ": " + fmt(hit.hours, 2) + " hours from the Lighthouse forecast or an override.", "Plan " + date + ": " + fmt(hit.hours, 2) + " horas del pronóstico de Lighthouse o de un ajuste.")) + "</small>";
  };
  api.shiftWeek = function (n) { weekOffset += n; paint(); };
  api.setRooms = function (date, value) {
    if (!canEditForecast(roleNow(), hotelNow(), HOTEL) || !cache.state) return;
    var text = String(value == null ? "" : value).trim();
    var next = text === "" ? null : Math.round(Number(text));
    if (text !== "" && (!isFinite(next) || next < 0)) return;
    var prev = Object.prototype.hasOwnProperty.call(cache.state.overrides, date) ? cache.state.overrides[date] : null;
    var occ = cache.state.forecast[date];
    var lighthouse = occ ? occ.rooms : null;
    if (next == null) delete cache.state.overrides[date];
    else cache.state.overrides[date] = next;
    var map = {};
    Object.keys(cache.state.overrides).forEach(function (key) { map[key] = cache.state.overrides[key]; });
    function finishDevice() {
      cache.mode = "device";
      saveDevice(map);
      paint();
    }
    if (!liveOn() || cache.mode === "device") { finishDevice(); return; }
    var sb = root.sb;
    var write = next == null
      ? sb.from("labor_forecast_overrides").delete().eq("hotel_id", HOTEL).eq("stay_date", date)
      : sb.from("labor_forecast_overrides").upsert({ hotel_id: HOTEL, stay_date: date, occupied_rooms: next }, { onConflict: "hotel_id,stay_date" });
    write.then(function (res) {
      if (res && res.error) { finishDevice(); return; }
      sb.from("labor_forecast_override_audit").insert({
        hotel_id: HOTEL,
        stay_date: date,
        lighthouse_rooms: lighthouse,
        from_rooms: prev,
        to_rooms: next,
        actor_role: roleNow() === "AGM" ? "agm" : (roleNow() === "GM" ? "gm" : "above_property")
      }).then(function () { load().then(paint); }, function () { paint(); });
    }, finishDevice);
  };
  var css = document.createElement("style");
  css.textContent = ".lp-fc h2,.lp-fc h3{margin:0 0 8px}.lp-fc p,.lp-fc li{margin:4px 0;line-height:1.4}.lp-day{border-top:1px solid #e6e8ee;padding:12px 0}.lp-miss{color:#9a3412;font-weight:700}.lp-ov{display:flex;gap:8px;align-items:center;font-weight:700}.lp-ov input{max-width:120px}.lp-pos{padding-left:18px}.lp-wk{display:flex;gap:8px;align-items:center}.lp-budget{width:100%;border-collapse:collapse}.lp-budget td,.lp-budget th{text-align:left;padding:4px 8px;border-bottom:1px solid #e6e8ee}.lp-budget tr[data-over='1']{background:#fff7f7}";
  document.head.appendChild(css);
  if (typeof V !== "undefined" && V.labor && !V.labor._mspweBudget) {
    var prevLabor = V.labor;
    V.labor = function () {
      var extra = "";
      try {
        var role = roleNow();
        if (typeof S !== "undefined" && S.hotel === HOTEL && (role === "GM" || role === "AGM" || role === "Above Property")) extra = api.budgetCard();
      } catch (e) { extra = ""; }
      return extra + prevLabor.apply(this, arguments);
    };
    V.labor._mspweBudget = true;
  }
  if (typeof V !== "undefined" && V.lplan && !V.lplan._mspwe) {
    var prevPlan = V.lplan;
    V.lplan = function () {
      try { if (typeof S !== "undefined" && S.hotel === HOTEL) return pageHtml(); } catch (e) {}
      return prevPlan.apply(this, arguments);
    };
    V.lplan._mspwe = true;
  }
  if (typeof root.heBuilder === "function" && !root.heBuilder._mspwe) {
    var prevBuilder = root.heBuilder;
    root.heBuilder = function () {
      var html = prevBuilder.apply(this, arguments);
      try {
        if (typeof S !== "undefined" && S.hotel === HOTEL) html = html.replace("<h2>Schedule</h2>", "<h2>Schedule</h2>" + api.scheduleNote());
      } catch (e) {}
      return html;
    };
    root.heBuilder._mspwe = true;
  }
  load().then(function () { paint(); }, function () {});
})(typeof window !== "undefined" ? window : globalThis);
