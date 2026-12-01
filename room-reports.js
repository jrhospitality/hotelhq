/* Live room reporting for Golden Valley (MSPWE) only.
   Quore tickets come from work_orders rows that already store a room number.
   Merlin cleanliness comes from Medallia rows in guest_reviews.
   Hampton (MSPAM) and SpringHill (MSPMS) stay off. This file does not invent
   rooms, scores, dates, staff, or guest comments, and it does not read
   review text. */
(function (root) {
  "use strict";

  var LIVE_HOTEL = "MSPWE";
  var FRESH_MS = 36 * 60 * 60 * 1000;
  var WINDOWS = [30, 90, 365];
  var COLUMNS = {
    workOrders: "hotel_id,room_number,status,category,title,created_at,updated_at",
    reviews: "hotel_id,room_number,source,review_date,cleanliness_score,cleanliness_scale,issue_tags,created_at",
    inspections: "hotel_id,room_number,failed_items,inspected_at"
  };

  function pad(n) { return String(n).padStart(2, "0"); }
  function dayOf(value) { return String(value == null ? "" : value).slice(0, 10); }
  function storedRoom(value) {
    var text = String(value == null ? "" : value).trim();
    return /^[0-9]{2,4}$/.test(text) ? text : "";
  }
  function hotelOf(row) { return String((row && (row.hotel_id || row.hotel)) || ""); }
  function daysSince(iso, now) {
    var day = dayOf(iso);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 9999;
    var parts = day.split("-").map(Number);
    var a = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    var b = new Date(now.getTime());
    b.setHours(12, 0, 0, 0);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function toDate(value) {
    if (value == null || value === "") return null;
    var date = value instanceof Date ? value : new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }
  function later(a, b) {
    var da = toDate(a), db = toDate(b);
    if (!da) return db;
    if (!db) return da;
    return da.getTime() >= db.getTime() ? da : db;
  }
  function feedStatus(stamp, now, hasRows) {
    if (!hasRows) return { state: "missing", lastUpdated: null };
    var last = toDate(stamp);
    if (!last) return { state: "missing", lastUpdated: null };
    if (now.getTime() - last.getTime() > FRESH_MS) return { state: "stale", lastUpdated: last };
    return { state: "fresh", lastUpdated: last };
  }
  function cleanPct(score, scale) {
    var s = Number(score), c = Number(scale);
    if (!Number.isFinite(s) || !Number.isFinite(c) || c <= 0) return null;
    if (s < 0 || s > c) return null;
    return Math.round((s / c) * 100);
  }
  function shortTags(value) {
    var list = Array.isArray(value) ? value : [];
    var out = [];
    list.forEach(function (item) {
      var text = String(item == null ? "" : item).trim();
      if (!text || text.length > 40 || /[\n\r]/.test(text)) return;
      out.push(text);
    });
    return out.slice(0, 4);
  }
  function personName(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text || /^[0-9a-f-]{32,}$/i.test(text)) return "";
    return text;
  }
  function openStatus(status) {
    return /^(open|in progress)$/i.test(String(status || "").trim());
  }
  function failedItems(value) {
    return Array.isArray(value) && value.length > 0;
  }
  function blank(source) {
    return {
      source: source,
      health: [],
      turns: [],
      reviews: [],
      people: [],
      unassignedOrders: [],
      unassignedReviews: [],
      quore: { state: source === "off" ? "off" : source, lastUpdated: null },
      merlin: { state: source === "off" ? "off" : source, lastUpdated: null },
      inspections: { state: "missing", count: 0 }
    };
  }
  function problemOf(row) {
    var raw = 0, any = false;
    if (row.tickets != null) { any = true; raw += row.tickets * 4; }
    if (row.repeat != null) { any = true; raw += row.repeat * 3; }
    if (row.open != null) { any = true; raw += row.open * 4; }
    if (row.fails != null) { any = true; raw += row.fails * 3; }
    if (row.clean != null) { any = true; raw += Math.max(0, 100 - row.clean) * 0.25; }
    if (row.reviews != null) { any = true; raw += row.reviews; }
    if (!any) return null;
    return Math.max(0, Math.min(99, Math.round(raw)));
  }
  function inWindow(row, days) { return row.age >= 0 && row.age <= days; }

  function build(input) {
    input = input || {};
    var now = toDate(input.now) || new Date();
    var hotel = String(input.hotel || "");
    if (hotel !== LIVE_HOTEL) return blank("off");

    var orders = Array.isArray(input.workOrders) ? input.workOrders : null;
    var reviewRows = Array.isArray(input.reviews) ? input.reviews : null;
    var inspectionRows = Array.isArray(input.inspections) ? input.inspections : null;
    var quoreReadable = input.quoreReadable !== false && orders !== null;
    var merlinReadable = input.merlinReadable !== false && reviewRows !== null;
    var inspectionsReadable = input.inspectionsReadable !== false && inspectionRows !== null;

    var quoreStamp = null, quoreCount = 0;
    var orderEvents = [], unassignedOrders = [];
    (orders || []).forEach(function (row) {
      if (hotelOf(row) !== LIVE_HOTEL) return;
      quoreCount += 1;
      quoreStamp = later(quoreStamp, row.updated_at || row.created_at);
      var at = dayOf(row.created_at);
      var age = daysSince(at, now);
      var room = storedRoom(row.room_number);
      if (!room) {
        if (age !== 9999) unassignedOrders.push({ age: age });
        return;
      }
      var category = String(row.category || "").trim();
      var title = String(row.title || "").trim();
      var key = category || title || ("id:" + String(row.id == null ? orderEvents.length : row.id));
      orderEvents.push({
        hotel: LIVE_HOTEL,
        room: room,
        at: at,
        age: age,
        key: key,
        title: title || category || "Work order",
        open: openStatus(row.status)
      });
    });
    var seen = {};
    orderEvents.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : String(a.room).localeCompare(String(b.room)); });
    orderEvents.forEach(function (row) {
      var key = row.room + "|" + row.key;
      row.repeat = !!seen[key];
      seen[key] = 1;
    });

    var merlinStamp = null, merlinCount = 0;
    var reviewEvents = [], unassignedReviews = [];
    (reviewRows || []).forEach(function (row) {
      if (hotelOf(row) !== LIVE_HOTEL) return;
      if (String(row.source || "").toLowerCase() !== "medallia") return;
      merlinCount += 1;
      merlinStamp = later(merlinStamp, row.created_at);
      var at = dayOf(row.review_date || row.reviewed_at);
      var age = daysSince(at, now);
      if (age === 9999) return;
      var room = storedRoom(row.room_number);
      var score = cleanPct(row.cleanliness_score != null ? row.cleanliness_score : row.cleanliness, row.cleanliness_scale);
      if (!room) {
        unassignedReviews.push({ age: age });
        return;
      }
      reviewEvents.push({
        hotel: LIVE_HOTEL,
        room: room,
        at: at,
        age: age,
        score: score,
        tags: shortTags(row.issue_tags),
        cleaner: ""
      });
    });

    var fails = [];
    (inspectionRows || []).forEach(function (row) {
      if (hotelOf(row) !== LIVE_HOTEL || !failedItems(row.failed_items)) return;
      var room = storedRoom(row.room_number);
      var at = dayOf(row.inspected_at);
      var age = daysSince(at, now);
      if (!room || age === 9999) return;
      fails.push({ hotel: LIVE_HOTEL, room: room, at: at, age: age });
    });

    var quore = quoreReadable ? feedStatus(quoreStamp, now, quoreCount > 0) : { state: "unavailable", lastUpdated: null };
    var merlin = merlinReadable ? feedStatus(merlinStamp, now, merlinCount > 0) : { state: "unavailable", lastUpdated: null };
    var useOrders = quore.state === "fresh" ? orderEvents : [];
    var useReviews = merlin.state === "fresh" ? reviewEvents : [];
    var useFails = inspectionsReadable ? fails : [];

    var people = [];
    WINDOWS.forEach(function (days) {
      var map = {};
      function slot(name, role) {
        var key = role + "|" + name;
        if (!map[key]) map[key] = { hotel: LIVE_HOTEL, days: days, name: name, role: role, cleaned: 0, inspected: 0, fails: 0, scores: [] };
        return map[key];
      }
      (Array.isArray(input.turns) ? input.turns : []).forEach(function (row) {
        if (hotelOf(row) !== LIVE_HOTEL) return;
        var age = daysSince(row.cleaned_at || row.turned_at || row.inspected_at, now);
        if (!inWindow({ age: age }, days)) return;
        var cleaner = personName(row.cleaner || row.cleaned_by);
        var inspector = personName(row.inspector || row.inspected_by);
        var score = row.clean_score == null || row.clean_score === "" ? null : Number(row.clean_score);
        if (cleaner) {
          var hk = slot(cleaner, "Housekeeper");
          hk.cleaned += 1;
          if (row.passed === false || Number(row.fail_count) > 0) hk.fails += 1;
          if (score != null && Number.isFinite(score)) hk.scores.push(score);
        }
        if (inspector) {
          var ins = slot(inspector, "Inspector");
          ins.inspected += 1;
          if (row.passed === false || Number(row.fail_count) > 0) ins.fails += 1;
          if (score != null && Number.isFinite(score)) ins.scores.push(score);
        }
      });
      Object.keys(map).forEach(function (key) {
        var item = map[key];
        var base = item.role === "Inspector" ? item.inspected : item.cleaned;
        if (!base) return;
        people.push({
          hotel: item.hotel,
          days: item.days,
          name: item.name,
          role: item.role,
          cleaned: item.cleaned,
          inspected: item.inspected,
          reviews: 0,
          rate: Math.round(100 * item.fails / base),
          avg: item.scores.length ? Math.round(item.scores.reduce(function (sum, n) { return sum + n; }, 0) / item.scores.length) : 0,
          tag: ""
        });
      });
    });

    var turns = useOrders.filter(inWindowAny).map(function (row) {
      return {
        hotel: row.hotel,
        room: row.room,
        at: row.at,
        age: row.age,
        cleaner: "",
        inspector: "",
        passed: null,
        clean: null,
        issues: [],
        ticket: row.title,
        open: row.open,
        repeat: row.repeat
      };
    });
    var health = [];
    WINDOWS.forEach(function (days) {
      var rooms = {};
      function slot(room) {
        if (!rooms[room]) {
          rooms[room] = {
            hotel: LIVE_HOTEL,
            room: room,
            days: days,
            tickets: quore.state === "fresh" ? 0 : null,
            repeat: quore.state === "fresh" ? 0 : null,
            open: quore.state === "fresh" ? 0 : null,
            fails: inspectionsReadable ? 0 : null,
            reviews: merlin.state === "fresh" ? 0 : null,
            clean: null,
            _scores: []
          };
        }
        return rooms[room];
      }
      useOrders.forEach(function (row) {
        if (!inWindow(row, days)) return;
        var item = slot(row.room);
        item.tickets += 1;
        if (row.repeat) item.repeat += 1;
        if (row.open) item.open += 1;
      });
      useReviews.forEach(function (row) {
        if (!inWindow(row, days)) return;
        var item = slot(row.room);
        item.reviews += 1;
        if (row.score != null) item._scores.push(row.score);
      });
      useFails.forEach(function (row) {
        if (!inWindow(row, days)) return;
        slot(row.room).fails += 1;
      });
      Object.keys(rooms).forEach(function (room) {
        var item = rooms[room];
        if (item._scores.length) {
          var sum = 0;
          item._scores.forEach(function (n) { sum += n; });
          item.clean = Math.round(sum / item._scores.length);
        }
        delete item._scores;
        item.problem = problemOf(item);
        health.push(item);
      });
    });

    return {
      source: "live",
      health: health,
      turns: turns,
      reviews: useReviews,
      people: people,
      unassignedOrders: quore.state === "fresh" ? unassignedOrders : [],
      unassignedReviews: merlin.state === "fresh" ? unassignedReviews : [],
      quore: quore,
      merlin: merlin,
      inspections: {
        state: inspectionsReadable ? (fails.length || (inspectionRows && inspectionRows.length) ? "stored" : "missing") : "unavailable",
        count: inspectionsReadable ? (inspectionRows || []).filter(function (row) { return hotelOf(row) === LIVE_HOTEL; }).length : 0
      }
    };
  }
  function inWindowAny(row) { return row.age >= 0 && row.age <= 365; }

  function formatCt(value, lang) {
    var date = toDate(value);
    if (!date) return "";
    var es = lang === "es";
    try {
      var text = new Intl.DateTimeFormat(es ? "es-MX" : "en-US", {
        timeZone: "America/Chicago",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(date);
      return text.replace(/\s+/g, " ").trim() + " CT";
    } catch (e) {
      return date.toISOString() + " CT";
    }
  }
  function staleLine(prefix, stamp, lang) {
    var when = formatCt(stamp, lang);
    if (lang === "es") {
      return prefix + (when ? "No está actualizado, última actualización " + when : "No está actualizado");
    }
    return prefix + (when ? "Not current, last updated " + when : "Not current");
  }
  function notes(bundle, lang, days) {
    bundle = bundle || {};
    lang = lang === "es" ? "es" : "en";
    var es = lang === "es";
    var out = [];
    if (bundle.source === "off") {
      out.push(es ? "Los reportes no están en vivo para este hotel." : "Reporting is not live for this hotel.");
      return out;
    }
    if (bundle.source === "loading") {
      out.push(es ? "Cargando reportes." : "Loading reports.");
      return out;
    }
    if (bundle.source === "example") return out;
    var quore = bundle.quore || {};
    var merlin = bundle.merlin || {};
    if (quore.state === "stale") out.push(staleLine(es ? "Quore: " : "Quore: ", quore.lastUpdated, lang));
    else if (quore.state === "unavailable") out.push(es ? "No se pudieron leer las órdenes de Quore." : "Quore work orders could not be read.");
    else if (quore.state === "missing") out.push(es ? "No hay órdenes de Quore guardadas para este hotel." : "No Quore work orders are stored for this hotel.");
    if (merlin.state === "stale") out.push(staleLine(es ? "Merlin: " : "Merlin: ", merlin.lastUpdated, lang));
    else if (merlin.state === "unavailable") out.push(es ? "No se pudieron leer las calificaciones de Merlin." : "Merlin room scores could not be read.");
    else if (merlin.state === "missing") out.push(es ? "No hay calificaciones de cuarto de Merlin guardadas para este hotel." : "No Merlin room scores are stored for this hotel.");
    if (bundle.inspections && bundle.inspections.state === "missing") {
      out.push(es ? "No hay inspecciones de cuartos guardadas." : "No room inspections are stored.");
    } else if (bundle.inspections && bundle.inspections.state === "unavailable") {
      out.push(es ? "No se pudieron leer las inspecciones." : "Room inspections could not be read.");
    }
    if (bundle.source === "live") {
      out.push(es
        ? "La tarjeta de limpieza queda vacía hasta que una fila guardada tenga el nombre de quien limpió o inspeccionó."
        : "The cleaning scorecard stays empty until a saved row has a cleaner or inspector name.");
    }
    var windowDays = Number(days);
    if (quore.state === "fresh" && windowDays) {
      var orders = (bundle.unassignedOrders || []).filter(function (row) { return row.age >= 0 && row.age <= windowDays; }).length;
      if (orders) out.push(es
        ? orders + " órdenes en este periodo no tienen número de cuarto guardado."
        : orders + " work orders in this window have no stored room number.");
    }
    if (merlin.state === "fresh" && windowDays) {
      var loose = (bundle.unassignedReviews || []).filter(function (row) { return row.age >= 0 && row.age <= windowDays; }).length;
      if (loose) out.push(es
        ? loose + " calificaciones en este periodo no tienen número de cuarto guardado."
        : loose + " room scores in this window have no stored room number.");
    }
    return out;
  }

  var api = {
    LIVE_HOTEL: LIVE_HOTEL,
    FRESH_MS: FRESH_MS,
    WINDOWS: WINDOWS,
    COLUMNS: COLUMNS,
    storedRoom: storedRoom,
    cleanPct: cleanPct,
    build: build,
    notes: notes,
    formatCt: formatCt,
    blank: blank
  };
  root.RoomReports = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
