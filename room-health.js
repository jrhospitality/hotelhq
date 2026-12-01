/* Room Health for a signed-in hotel.
   Quore tickets come from work_orders when room_number is already on the
   hotel room list. Merlin reviews come from guest_reviews with source
   medallia, and only when created_at says when those rows were stored.
   Clean is the stored cleanliness score divided by its stored scale.
   A signed-in hotel never receives the example rooms from index.html.
   This file does not read review text, guest names, or staff names. */
(function (root) {
  "use strict";

  var WINDOWS = [30, 90, 365];
  var PAGE = 1000;
  var HOUR = 60 * 60 * 1000;
  var DAILY_MS = 36 * HOUR;
  var LIVE_MS = 30 * 60 * 1000;
  var OPEN_STATUS = { Open: 1, "In Progress": 1 };
  var COLUMNS = {
    work_orders: "id,hotel_id,room_number,category,status,created_at,closed_at",
    guest_reviews: "hotel_id,room_number,source,review_date,cleanliness_score,cleanliness_scale,created_at",
    quore_imports: "hotel_id,kind,created_at",
    rooms: "hotel_id,room_number",
    hotelkey_live_room_status: "hotel_id,room_number,hhq_code,observed_at",
    hotelkey_live_heartbeat: "hotel_id,last_success_at",
    inspections: "hotel_id,room_number,inspected_at,failed_items"
  };
  var COPY = {
    "Tickets come from stored Quore work orders with a room number.": "Los tickets salen de órdenes de Quore guardadas que ya tienen número de cuarto.",
    "Tickets and repeats were opened in the selected days. Open means the work order is still open.": "Tickets y repeticiones son órdenes abiertas en los días elegidos. Abierta significa que la orden sigue abierta.",
    "Reviews and Clean come from Medallia room scores. Guest comments are not shown.": "Las reseñas y Limpieza salen de notas de cuarto de Medallia. No se muestran comentarios de huéspedes.",
    "Clean is the average of stored Medallia cleanliness scores, scaled to 0–100.": "Limpieza es el promedio de las notas de limpieza de Medallia, en escala de 0 a 100.",
    "No Quore work orders are stored for this hotel.": "No hay órdenes de Quore guardadas para este hotel.",
    "No Medallia room reviews are stored for this hotel.": "No hay reseñas de cuarto de Medallia guardadas para este hotel.",
    "HotelKey room status is not loaded.": "El estatus de cuartos de HotelKey no está cargado.",
    "Quore work orders could not be read.": "No se pudieron leer las órdenes de Quore.",
    "Medallia room reviews could not be read.": "No se pudieron leer las reseñas de cuarto de Medallia.",
    "HotelKey room status could not be read.": "No se pudo leer el estatus de cuartos de HotelKey.",
    "The room list could not be read.": "No se pudo leer la lista de cuartos.",
    "Medallia rows with no stored room number are not listed.": "Las filas de Medallia sin número de cuarto guardado no aparecen.",
    "Quore work orders are not a current import.": "Las órdenes de Quore no son una importación al día.",
    "Medallia room reviews are not a current import.": "Las reseñas de cuarto de Medallia no son una importación al día.",
    "HotelKey room status is not current.": "El estatus de cuartos de HotelKey no está al día."
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function registerCopy() {
    if (typeof I18N === "undefined" || !I18N.es || registerCopy.done) return;
    registerCopy.done = true;
    Object.keys(COPY).forEach(function (en) { I18N.es[en] = COPY[en]; });
  }
  function roomKey(value) {
    return String(value == null ? "" : value).trim();
  }
  function chicagoYmd(value) {
    if (value == null || value === "") return "";
    var text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 10);
    var date = new Date(text);
    if (isNaN(date.getTime())) return "";
    try {
      var parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(date);
      var bag = {};
      parts.forEach(function (part) { if (part.type !== "literal") bag[part.type] = part.value; });
      if (!bag.year || !bag.month || !bag.day) return "";
      return bag.year + "-" + bag.month + "-" + bag.day;
    } catch (e) {
      return "";
    }
  }
  function ageDays(ymd, now) {
    var today = chicagoYmd(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || "") || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return 9999;
    var a = Date.parse(ymd + "T00:00:00Z");
    var b = Date.parse(today + "T00:00:00Z");
    if (!isFinite(a) || !isFinite(b)) return 9999;
    return Math.round((b - a) / 86400000);
  }
  function latestDate(values) {
    var best = null;
    (values || []).forEach(function (value) {
      if (value == null || value === "") return;
      var date = value instanceof Date ? value : new Date(value);
      if (isNaN(date.getTime())) return;
      if (!best || date.getTime() > best.getTime()) best = date;
    });
    return best;
  }
  function feedStatus(lastUpdated, maxAgeMs, now) {
    var F = root.FeedFreshness;
    if (F && F.statusOf) {
      return F.statusOf({
        feed: maxAgeMs <= LIVE_MS ? "hotelkey_live" : "guest_survey",
        lastUpdated: lastUpdated,
        now: now,
        mode: "live",
        maxAgeMs: maxAgeMs
      });
    }
    var last = lastUpdated ? new Date(lastUpdated) : null;
    if (!last || isNaN(last.getTime())) return { state: "missing", lastUpdated: null };
    if (now.getTime() - last.getTime() > maxAgeMs) return { state: "stale", lastUpdated: last };
    return { state: "fresh", lastUpdated: last };
  }
  function hotelkeyStamp(heartbeat, observedAt) {
    var F = root.FeedFreshness;
    if (F && F.liveStamp) return F.liveStamp(heartbeat || {}, observedAt);
    var success = heartbeat && heartbeat.last_success_at;
    var successDate = success ? new Date(success) : null;
    if (successDate && !isNaN(successDate.getTime())) return successDate;
    var observed = observedAt ? new Date(observedAt) : null;
    if (observed && !isNaN(observed.getTime())) return observed;
    return null;
  }
  function staleText(lastUpdated, lang) {
    var F = root.FeedFreshness;
    if (F && F.staleNote) return F.staleNote(lastUpdated, lang === "es" ? "es" : "en").text;
    if (!lastUpdated) return lang === "es" ? "No está actualizado" : "Not current";
    return (lang === "es" ? "No está actualizado, última actualización " : "Not current, last updated ") + new Date(lastUpdated).toISOString();
  }
  function readOk(input, key) {
    if (!input.reads) return true;
    return input.reads[key] !== false;
  }
  function indexRooms(rows) {
    var set = {};
    (rows || []).forEach(function (row) {
      var hotel = row.hotel_id || row.hotel || "";
      var room = roomKey(row.room_number != null ? row.room_number : row.room);
      if (!hotel || !room) return;
      if (!set[hotel]) set[hotel] = {};
      set[hotel][room] = 1;
    });
    return set;
  }
  function hasRoom(set, hotel, room) {
    return !!(set[hotel] && set[hotel][room]);
  }
  function isMedallia(row) {
    return String(row && row.source || "").trim().toLowerCase() === "medallia";
  }
  function categoryLabel(category) {
    var text = String(category == null ? "" : category).replace(/\s+/g, " ").trim();
    if (!text || text.length > 40) return "Work order";
    return text;
  }
  function ticketState(status) {
    if (status === "Open" || status === "In Progress" || status === "Done") return status;
    return "";
  }
  function statusCode(value) {
    var text = String(value == null ? "" : value).trim();
    return /^[A-Z]{2,3}$/.test(text) ? text : "";
  }
  function cleanPercent(row) {
    if (!row || row.cleanliness_score == null || row.cleanliness_score === "") return null;
    var score = Number(row.cleanliness_score);
    var scale = Number(row.cleanliness_scale);
    if (!isFinite(score) || !isFinite(scale) || scale <= 0) return null;
    if (score < 0 || score > scale) return null;
    return (score / scale) * 100;
  }
  function hasFailedItems(value) {
    return Array.isArray(value) && value.length > 0;
  }
  function problemOf(row) {
    if (!row) return null;
    if (row.tickets == null && row.repeat == null && row.open == null && row.fails == null && row.reviews == null && row.clean == null) return null;
    var cleanPart = row.clean == null ? 0 : Math.max(0, 100 - Number(row.clean)) * 0.25;
    var raw = (row.tickets == null ? 0 : num(row.tickets)) * 4
      + (row.repeat == null ? 0 : num(row.repeat)) * 3
      + (row.open == null ? 0 : num(row.open)) * 4
      + (row.fails == null ? 0 : num(row.fails)) * 3
      + cleanPart
      + (row.reviews == null ? 0 : num(row.reviews));
    return Math.max(0, Math.min(99, Math.round(raw)));
  }
  function ymdSpan(values) {
    var list = (values || []).filter(function (value) { return /^\d{4}-\d{2}-\d{2}$/.test(value || ""); }).sort();
    if (!list.length) return { from: "", to: "" };
    return { from: list[0], to: list[list.length - 1] };
  }
  function scrub(bundle) {
    (bundle.reviews || []).forEach(function (row) {
      delete row.review_text;
      delete row.comment;
      delete row.guest_name;
      delete row.body;
      row.guest = "";
      row.cleaner = "";
      row.tags = [];
    });
    (bundle.turns || []).forEach(function (row) {
      delete row.description;
      delete row.title;
      delete row.note;
      row.cleaner = "";
      row.inspector = "";
      row.issues = [];
    });
    (bundle.inspections || []).forEach(function (row) {
      delete row.failed_items;
      delete row.notes;
      delete row.attendant;
      delete row.inspector;
    });
    return bundle;
  }
  function emptyMeta(hotel) {
    return {
      quore: { state: "unread", lastUpdated: null, from: "", to: "" },
      merlin: { state: "unread", lastUpdated: null, from: "", to: "", unassigned: 0 },
      hotelkey: { state: "unread", lastUpdated: null },
      rooms: { state: "unread" }
    };
  }
  function emptyBundle(hotels) {
    var meta = {};
    var list = Array.isArray(hotels) ? hotels : (hotels ? [hotels] : []);
    list.forEach(function (hotel) { if (hotel) meta[hotel] = emptyMeta(hotel); });
    return { source: "live", health: [], turns: [], reviews: [], inspections: [], meta: meta };
  }
  function build(input) {
    input = input || {};
    var now = input.now ? new Date(input.now) : new Date();
    if (isNaN(now.getTime())) now = new Date();
    var hotels = (input.hotels || []).filter(Boolean);
    if (!hotels.length) {
      var seen = {};
      (input.rooms || []).concat(input.workOrders || [], input.reviews || []).forEach(function (row) {
        var hotel = row && (row.hotel_id || row.hotel);
        if (hotel) seen[hotel] = 1;
      });
      hotels = Object.keys(seen);
    }
    var inventory = indexRooms(input.rooms || []);
    var keyRooms = indexRooms(input.hotelkeyRooms || []);
    var heart = {};
    (input.heartbeats || []).forEach(function (row) {
      if (row && row.hotel_id) heart[row.hotel_id] = row;
    });
    var observed = {};
    (input.hotelkeyRooms || []).forEach(function (row) {
      var hotel = row && row.hotel_id;
      if (!hotel) return;
      var stamp = row.observed_at ? new Date(row.observed_at) : null;
      if (!stamp || isNaN(stamp.getTime())) return;
      if (!observed[hotel] || stamp > observed[hotel]) observed[hotel] = stamp;
    });
    var orders = input.workOrders || [];
    var reviewRows = input.reviews || [];
    var inspectionsIn = input.inspections || [];
    var imports = (input.quoreImports || []).filter(function (row) { return row && row.kind === "wo"; });
    var health = [];
    var turns = [];
    var reviews = [];
    var inspections = [];
    var meta = {};
    var ordersOk = readOk(input, "workOrders");
    var reviewsOk = readOk(input, "reviews");
    var roomsOk = readOk(input, "rooms");
    var keyOk = readOk(input, "hotelkey");
    var insOk = readOk(input, "inspections");

    hotels.forEach(function (hotel) {
      var beat = heart[hotel] || null;
      var keyStamp = keyOk ? hotelkeyStamp(beat, observed[hotel] || null) : null;
      var keyState = !keyOk ? "unread" : feedStatus(keyStamp, LIVE_MS, now);
      var known = {};
      if (roomsOk && inventory[hotel]) {
        Object.keys(inventory[hotel]).forEach(function (room) { known[room] = 1; });
      }
      var status = {};
      if (keyState.state === "fresh" && keyRooms[hotel]) {
        Object.keys(keyRooms[hotel]).forEach(function (room) { known[room] = 1; });
        (input.hotelkeyRooms || []).forEach(function (row) {
          if (!row || row.hotel_id !== hotel) return;
          var room = roomKey(row.room_number);
          var code = statusCode(row.hhq_code);
          if (room && code) status[room] = code;
        });
      }
      var hotelOrders = [];
      if (ordersOk) {
        orders.forEach(function (row) {
          if (!row || (row.hotel_id || row.hotel) !== hotel) return;
          var room = roomKey(row.room_number);
          var at = chicagoYmd(row.created_at);
          if (!room || !known[room] || !at) return;
          hotelOrders.push(row);
        });
        hotelOrders.sort(function (a, b) {
          var at = chicagoYmd(a.created_at);
          var bt = chicagoYmd(b.created_at);
          if (at !== bt) return at < bt ? -1 : 1;
          return num(a.id) - num(b.id);
        });
      }
      var seenGroup = {};
      var hotelTurns = [];
      hotelOrders.forEach(function (row) {
        var room = roomKey(row.room_number);
        var at = chicagoYmd(row.created_at);
        var cat = String(row.category == null ? "" : row.category).trim();
        var group = cat ? room + "|" + cat : room + "|id|" + String(row.id);
        var repeat = !!seenGroup[group];
        seenGroup[group] = 1;
        var open = !!OPEN_STATUS[row.status];
        hotelTurns.push({
          hotel: hotel,
          room: room,
          at: at,
          age: ageDays(at, now),
          cleaner: "",
          inspector: "",
          passed: null,
          clean: null,
          issues: [],
          ticket: categoryLabel(row.category),
          state: ticketState(row.status),
          open: open,
          repeat: repeat,
          guest: ""
        });
      });
      var importAt = latestDate(imports.filter(function (row) { return row.hotel_id === hotel; }).map(function (row) { return row.created_at; }));
      var quoreAt = importAt;
      var quoreState = "missing";
      if (!ordersOk) quoreState = "unread";
      else if (!quoreAt && !hotelOrders.length) quoreState = "missing";
      else if (!quoreAt) quoreState = "stale";
      else quoreState = feedStatus(quoreAt, DAILY_MS, now).state;
      var hotelReviews = [];
      var unassigned = 0;
      var medallia = [];
      if (reviewsOk) {
        reviewRows.forEach(function (row) {
          if (!row || (row.hotel_id || row.hotel) !== hotel || !isMedallia(row)) return;
          medallia.push(row);
        });
      }
      var merlinAt = latestDate(medallia.map(function (row) { return row.created_at; }));
      var merlinState = "missing";
      if (!reviewsOk) merlinState = "unread";
      else if (!medallia.length) merlinState = "missing";
      else if (!merlinAt) merlinState = "stale";
      else merlinState = feedStatus(merlinAt, DAILY_MS, now).state;
      if (reviewsOk && merlinState === "fresh") {
        medallia.forEach(function (row) {
          var room = roomKey(row.room_number);
          var at = chicagoYmd(row.review_date || row.created_at);
          if (!room || !known[room] || !at) {
            unassigned += 1;
            return;
          }
          var pct = cleanPercent(row);
          hotelReviews.push({
            hotel: hotel,
            room: room,
            at: at,
            age: ageDays(at, now),
            score: pct,
            tags: [],
            cleaner: "",
            guest: ""
          });
        });
      } else if (reviewsOk) {
        medallia.forEach(function (row) {
          var room = roomKey(row.room_number);
          if (!room || !known[room]) unassigned += 1;
        });
      }
      var hotelIns = [];
      if (insOk) {
        inspectionsIn.forEach(function (row) {
          if (!row || (row.hotel_id || row.hotel) !== hotel) return;
          var room = roomKey(row.room_number);
          var at = chicagoYmd(row.inspected_at);
          if (!room || !known[room] || !at || !hasFailedItems(row.failed_items)) return;
          hotelIns.push({ hotel: hotel, room: room, at: at, age: ageDays(at, now), passed: false });
        });
      }
      var orderSpan = ymdSpan(hotelTurns.map(function (row) { return row.at; }));
      var reviewSpan = ymdSpan(hotelReviews.map(function (row) { return row.at; }));
      meta[hotel] = {
        quore: { state: quoreState, lastUpdated: quoreAt ? quoreAt.toISOString() : null, from: orderSpan.from, to: orderSpan.to },
        merlin: { state: merlinState, lastUpdated: merlinAt ? merlinAt.toISOString() : null, from: reviewSpan.from, to: reviewSpan.to, unassigned: unassigned },
        hotelkey: { state: keyState.state, lastUpdated: keyStamp ? new Date(keyStamp).toISOString() : null },
        rooms: { state: roomsOk ? "fresh" : "unread" }
      };
      var roomNames = Object.keys(known);
      WINDOWS.forEach(function (days) {
        roomNames.forEach(function (room) {
          var inWin = hotelTurns.filter(function (row) { return row.room === room && row.age >= 0 && row.age <= days; });
          var openNow = hotelTurns.filter(function (row) { return row.room === room && row.open; });
          var revIn = hotelReviews.filter(function (row) { return row.room === room && row.age >= 0 && row.age <= days; });
          var failIn = hotelIns.filter(function (row) { return row.room === room && row.age >= 0 && row.age <= days; });
          var scores = revIn.map(function (row) { return row.score; }).filter(function (score) { return score != null && isFinite(score); });
          var row = {
            hotel: hotel,
            room: room,
            days: days,
            tickets: ordersOk ? inWin.length : null,
            repeat: ordersOk ? inWin.filter(function (item) { return item.repeat; }).length : null,
            open: ordersOk ? openNow.length : null,
            fails: insOk ? failIn.length : null,
            reviews: merlinState === "fresh" ? revIn.length : null,
            clean: merlinState === "fresh" && scores.length ? Math.round(scores.reduce(function (sum, score) { return sum + score; }, 0) / scores.length) : null,
            status: status[room] || ""
          };
          row.problem = problemOf(row);
          health.push(row);
        });
      });
      turns = turns.concat(hotelTurns);
      reviews = reviews.concat(hotelReviews);
      inspections = inspections.concat(hotelIns);
    });
    return scrub({ source: "live", health: health, turns: turns, reviews: reviews, inspections: inspections, meta: meta });
  }
  function note(en) {
    return '<p class="wlnote">' + esc(en) + "</p>";
  }
  function rawNote(text) {
    if (!text) return "";
    return '<p class="wlnote"><span class="raw">' + esc(text) + "</span></p>";
  }
  function sourceNote(part, labelEn, lang) {
    if (!part || part.state === "fresh") return "";
    if (part.state === "unread") {
      if (labelEn === "Quore work orders") return note("Quore work orders could not be read.");
      if (labelEn === "Medallia room reviews") return note("Medallia room reviews could not be read.");
      return note("HotelKey room status could not be read.");
    }
    if (part.state === "missing") {
      if (labelEn === "Quore work orders") return note("No Quore work orders are stored for this hotel.");
      if (labelEn === "Medallia room reviews") return note("No Medallia room reviews are stored for this hotel.");
      return note("HotelKey room status is not loaded.");
    }
    var lead = labelEn === "Quore work orders"
      ? "Quore work orders are not a current import."
      : (labelEn === "Medallia room reviews" ? "Medallia room reviews are not a current import." : "HotelKey room status is not current.");
    return note(lead) + rawNote(staleText(part.lastUpdated, lang));
  }
  function spanNote(part, lang, kind) {
    if (!part || !part.from || !part.to) return "";
    var en = kind === "quore"
      ? "Stored work orders on these cards were opened from " + part.from + " to " + part.to + "."
      : "Medallia room reviews on these cards are dated " + part.from + " to " + part.to + ".";
    var es = kind === "quore"
      ? "Las órdenes guardadas en estas tarjetas se abrieron del " + part.from + " al " + part.to + "."
      : "Las reseñas de cuarto de Medallia en estas tarjetas van del " + part.from + " al " + part.to + ".";
    return rawNote(lang === "es" ? es : en);
  }
  function notesHtml(bundle, hotel, lang) {
    registerCopy();
    lang = lang === "es" ? "es" : "en";
    var meta = (bundle && bundle.meta && bundle.meta[hotel]) || emptyMeta(hotel);
    var parts = [
      note("Tickets come from stored Quore work orders with a room number."),
      note("Tickets and repeats were opened in the selected days. Open means the work order is still open."),
      note("Reviews and Clean come from Medallia room scores. Guest comments are not shown.")
    ];
    if (meta.rooms && meta.rooms.state === "unread") parts.push(note("The room list could not be read."));
    parts.push(sourceNote(meta.quore, "Quore work orders", lang));
    parts.push(spanNote(meta.quore, lang, "quore"));
    parts.push(sourceNote(meta.merlin, "Medallia room reviews", lang));
    if (meta.merlin && meta.merlin.state === "fresh") {
      parts.push(note("Clean is the average of stored Medallia cleanliness scores, scaled to 0–100."));
      parts.push(spanNote(meta.merlin, lang, "merlin"));
      if (meta.merlin.unassigned) parts.push(note("Medallia rows with no stored room number are not listed."));
    }
    parts.push(sourceNote(meta.hotelkey, "HotelKey room status", lang));
    return parts.filter(Boolean).join("");
  }
  function readPages(make) {
    var start = 0;
    var out = [];
    function step() {
      return Promise.resolve(make().range(start, start + PAGE - 1)).then(function (res) {
        if (!res || res.error) throw new Error("read failed");
        var rows = res.data || [];
        out = out.concat(rows);
        if (rows.length < PAGE || start >= 20000) return out;
        start += PAGE;
        return step();
      });
    }
    return step();
  }
  function scoped(client, table, columns, hotels, column, extra) {
    return readPages(function () {
      var q = client.from(table).select(columns);
      if (hotels.length === 1) q = q.eq(column, hotels[0]);
      else if (hotels.length) q = q.in(column, hotels);
      if (extra) q = extra(q);
      return q;
    });
  }
  function settle(promise) {
    return promise.then(function (rows) {
      return { ok: true, rows: rows || [] };
    }, function () {
      return { ok: false, rows: [] };
    });
  }
  function load(client, options) {
    options = options || {};
    var hotels = (options.hotels || []).filter(Boolean);
    if (!client || typeof client.from !== "function") return Promise.resolve(emptyBundle(hotels));
    return Promise.all([
      settle(scoped(client, "work_orders", COLUMNS.work_orders, hotels, "hotel_id")),
      settle(scoped(client, "guest_reviews", COLUMNS.guest_reviews, hotels, "hotel_id", function (q) { return q.eq("source", "medallia"); })),
      settle(scoped(client, "quore_imports", COLUMNS.quore_imports, hotels, "hotel_id", function (q) { return q.eq("kind", "wo"); })),
      settle(scoped(client, "rooms", COLUMNS.rooms, hotels, "hotel_id")),
      settle(scoped(client, "hotelkey_live_room_status", COLUMNS.hotelkey_live_room_status, hotels, "hotel_id")),
      settle(scoped(client, "hotelkey_live_heartbeat", COLUMNS.hotelkey_live_heartbeat, hotels, "hotel_id")),
      settle(scoped(client, "inspections", COLUMNS.inspections, hotels, "hotel_id"))
    ]).then(function (parts) {
      return build({
        now: options.now || new Date(),
        hotels: hotels,
        workOrders: parts[0].rows,
        reviews: parts[1].rows,
        quoreImports: parts[2].rows,
        rooms: parts[3].rows,
        hotelkeyRooms: parts[4].rows,
        heartbeats: parts[5].rows,
        inspections: parts[6].rows,
        reads: {
          workOrders: parts[0].ok,
          reviews: parts[1].ok,
          rooms: parts[3].ok,
          hotelkey: parts[4].ok && parts[5].ok,
          inspections: parts[6].ok
        }
      });
    });
  }

  var api = {
    WINDOWS: WINDOWS,
    COLUMNS: COLUMNS,
    DAILY_MS: DAILY_MS,
    LIVE_MS: LIVE_MS,
    chicagoYmd: chicagoYmd,
    problemOf: problemOf,
    build: build,
    load: load,
    emptyBundle: emptyBundle,
    notesHtml: notesHtml,
    readPages: readPages
  };
  root.RoomHealth = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
