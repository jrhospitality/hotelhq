/* Out of order rooms for the GM, AGM, and JR Corporate.
   The card sits under the night audit check. The list is one tap away.
   Room numbers come from the room board or hotelkey_live_room_status.
   A count with no room list is not turned into rooms.
   Reasons live in room_ooo. Open work orders come from work_orders,
   matched on the room number exactly.
   A stale HotelKey feed shows "Not current, last updated …" and hides
   those rooms. Demo rows are examples. MSPWE is on. Hampton and SpringHill
   stay off until corporate turns the switch on. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var DAY = 86400000;
  var HOTEL_CODES = ["MSPWE", "MSPAM", "MSPMS"];
  var REASONS = [
    { id: "maintenance", en: "Maintenance", es: "Mantenimiento" },
    { id: "renovation", en: "Renovation", es: "Renovación" },
    { id: "damage", en: "Damage", es: "Daño" },
    { id: "pest", en: "Pest", es: "Plaga" },
    { id: "plumbing", en: "Plumbing", es: "Plomería" },
    { id: "hvac", en: "HVAC", es: "Climatización" },
    { id: "other", en: "Other", es: "Otro" }
  ];
  var OPEN = { open: 1, "in progress": 1, in_progress: 1, ack: 1 };
  var LEADERS = { GM: 1, AGM: 1, "Above Property": 1, "JR Corporate": 1, gm: 1, agm: 1, above_property: 1, corporate: 1 };

  function tx(lang, en, es) { return lang === "es" ? es : en; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function normRole(role) {
    var key = role == null ? "" : String(role);
    if (root.HHQ && root.HHQ.norm) {
      try { return root.HHQ.norm(key); } catch (e) {}
    }
    if (key === "JR Corporate" || key === "corporate" || key === "above_property") return "Above Property";
    if (key === "gm") return "GM";
    if (key === "agm") return "AGM";
    return key;
  }
  function canSee(role) {
    var key = normRole(role);
    return key === "GM" || key === "AGM" || key === "Above Property" || !!LEADERS[role];
  }
  function isCorporate(role) { return normRole(role) === "Above Property"; }
  function featureDefault(hotel) { return hotel === "MSPWE"; }
  function featureOn(hotel) {
    if (HOTEL_CODES.indexOf(hotel) < 0) return false;
    try {
      if (root.HotelFeatures && root.HotelFeatures.on) return root.HotelFeatures.on(hotel, "ooo_rooms") !== false;
    } catch (e) {}
    return featureDefault(hotel);
  }
  function reasonById(id) {
    for (var i = 0; i < REASONS.length; i++) if (REASONS[i].id === id) return REASONS[i];
    return null;
  }
  function roomNumberOk(value) {
    var s = String(value == null ? "" : value).trim();
    if (!/^[A-Za-z0-9-]{1,10}$/.test(s)) return "";
    if (s === "-" || s === "0") return "";
    return s;
  }
  function toDate(value) {
    if (value == null || value === "") return null;
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    if (typeof value === "number" && isFinite(value)) {
      var fromNum = new Date(value);
      return isNaN(fromNum.getTime()) ? null : fromNum;
    }
    var parsed = new Date(String(value));
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  function chicagoYmd(value) {
    var date = toDate(value);
    if (!date) return "";
    try {
      var fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
      var parts = fmt.formatToParts(date);
      var bag = {};
      parts.forEach(function (part) { if (part.type !== "literal") bag[part.type] = part.value; });
      if (!bag.year || !bag.month || !bag.day) return "";
      return bag.year + "-" + bag.month + "-" + bag.day;
    } catch (e) {
      return "";
    }
  }
  function daysDown(since, now) {
    var a = chicagoYmd(since);
    var b = chicagoYmd(now);
    if (!a || !b) return null;
    var as = a.split("-");
    var bs = b.split("-");
    var am = Date.UTC(Number(as[0]), Number(as[1]) - 1, Number(as[2]));
    var bm = Date.UTC(Number(bs[0]), Number(bs[1]) - 1, Number(bs[2]));
    var days = Math.round((bm - am) / DAY);
    return days < 0 ? 0 : days;
  }
  function formatDay(ymd, lang) {
    var text = String(ymd || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
    var p = text.split("-");
    var date = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 18, 0, 0));
    try {
      return new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", {
        timeZone: TZ, month: "short", day: "numeric", year: "numeric"
      }).format(date);
    } catch (e) {
      return text;
    }
  }
  function formatStamp(value, lang) {
    var date = toDate(value);
    if (!date) return "";
    try {
      var text = new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", {
        timeZone: TZ, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
      }).format(date);
      return text.replace(/\s+/g, " ").trim() + " CT";
    } catch (e2) {
      return "";
    }
  }
  function staleCopy(lastUpdated, lang) {
    try {
      if (root.FeedFreshness && root.FeedFreshness.staleNote) return root.FeedFreshness.staleNote(lastUpdated, lang);
    } catch (e) {}
    var whenEn = formatStamp(lastUpdated, "en");
    var whenEs = formatStamp(lastUpdated, "es");
    var en = whenEn ? "Not current, last updated " + whenEn : "Not current";
    var es = whenEs ? "No está actualizado, última actualización " + whenEs : "No está actualizado";
    return { en: en, es: es, text: lang === "es" ? es : en };
  }
  function isOpenOrder(status) { return !!OPEN[String(status || "").trim().toLowerCase()]; }
  function isOooRoom(row) {
    if (!row) return false;
    var flow = String(row.flow || row.status || "").toLowerCase();
    var code = String(row.s || row.hhq_code || row.hk_status || row.fo_status || "").toUpperCase();
    if (row.ooo === true || flow === "ooo" || code === "OOO") return true;
    return false;
  }
  function validateMark(input) {
    input = input || {};
    var room = roomNumberOk(input.room);
    if (!room) return { ok: false, error: "room" };
    var reason = reasonById(input.reason);
    if (!reason) return { ok: false, error: "reason", room: room };
    var note = String(input.note || "").trim().slice(0, 240);
    if (reason.id === "other" && !note) return { ok: false, error: "note", room: room, reason: reason.id };
    var back = String(input.returnOn || "").trim().slice(0, 10);
    if (back && !/^\d{4}-\d{2}-\d{2}$/.test(back)) return { ok: false, error: "return", room: room, reason: reason.id };
    return { ok: true, error: "", room: room, reason: reason.id, note: note, returnOn: back };
  }
  function orderOf(row) {
    if (!row) return null;
    var room = roomNumberOk(row.room != null ? row.room : row.room_number);
    if (!room) room = roomNumberOk(row.location);
    if (!room) return null;
    var status = row.status != null ? row.status : row.s;
    if (!isOpenOrder(status)) return null;
    var created = row.createdAt || row.created_at || row.at || "";
    var updated = row.updatedAt || row.updated_at || "";
    if (updated && created && String(updated) === String(created)) updated = updated;
    return {
      hotel: row.hotel || row.hotel_id || "",
      room: room,
      id: row.id == null ? "" : String(row.id),
      title: String(row.title || row.t || "").trim(),
      status: String(status || ""),
      createdAt: created ? String(created) : "",
      updatedAt: updated ? String(updated) : "",
      source: String(row.source || ""),
      example: !!row.example
    };
  }
  function ordersFor(room, hotel, orders) {
    var key = roomNumberOk(room).toLowerCase();
    if (!key) return [];
    return (orders || []).map(orderOf).filter(function (row) {
      if (!row) return false;
      if (row.room.toLowerCase() !== key) return false;
      if (hotel && row.hotel && row.hotel !== hotel) return false;
      return true;
    });
  }
  function build(input) {
    input = input || {};
    var lang = input.lang === "es" ? "es" : "en";
    var now = input.now || new Date().toISOString();
    var hotel = input.hotel || "";
    var stale = !!input.stale;
    var note = stale ? staleCopy(input.lastUpdated, lang) : null;
    var reasonMap = {};
    (input.reasons || []).forEach(function (row) {
      if (!row || row.cleared_at || row.clearedAt) return;
      var room = roomNumberOk(row.room != null ? row.room : row.room_number);
      if (!room) return;
      if (hotel && row.hotel && row.hotel !== hotel && row.hotel_id !== hotel) return;
      if (!reasonById(row.reason)) return;
      reasonMap[room.toLowerCase()] = row;
    });
    var seen = {};
    var rooms = [];
    (input.rooms || []).forEach(function (row) {
      if (!isOooRoom(row)) return;
      var room = roomNumberOk(row.room != null ? row.room : (row.room_number != null ? row.room_number : row.n));
      if (!room) return;
      var source = row.source || "hotelhq";
      if (stale && source === "hotelkey") return;
      var key = (row.hotel || hotel || "") + "|" + room.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      var saved = reasonMap[room.toLowerCase()] || null;
      var since = (saved && (saved.since || saved.since_at)) || row.since || row.changed_at || row.oooSince || "";
      var reason = saved ? reasonById(saved.reason) : null;
      var noteText = saved ? String(saved.note || "") : "";
      var back = saved ? String(saved.returnOn || saved.return_on || "") : "";
      var days = daysDown(since, now);
      var linked = ordersFor(room, row.hotel || hotel, input.orders);
      rooms.push({
        hotel: row.hotel || hotel || "",
        room: room,
        source: source,
        reason: reason ? reason.id : "",
        reasonEn: reason ? reason.en : "",
        reasonEs: reason ? reason.es : "",
        reasonNeeded: !reason,
        note: noteText,
        since: since ? String(since) : "",
        sinceLabel: formatStamp(since, lang) || formatDay(chicagoYmd(since), lang),
        days: days,
        returnOn: /^\d{4}-\d{2}-\d{2}$/.test(back) ? back : "",
        returnLabel: formatDay(back, lang),
        example: !!(row.example || (saved && saved.example)),
        orders: linked.map(function (order) {
          return {
            id: order.id,
            title: order.title,
            status: order.status,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            createdLabel: formatStamp(order.createdAt, lang),
            updatedLabel: formatStamp(order.updatedAt, lang),
            source: order.source || "",
            example: order.example
          };
        })
      });
    });
    rooms.sort(function (a, b) {
      var ad = a.days == null ? -1 : a.days;
      var bd = b.days == null ? -1 : b.days;
      if (bd !== ad) return bd - ad;
      return String(a.room).localeCompare(String(b.room), undefined, { numeric: true });
    });
    return {
      hotel: hotel,
      lang: lang,
      stale: stale && !rooms.length ? true : stale,
      note: note,
      rooms: rooms,
      count: rooms.length,
      hidden: !!input.hidden
    };
  }
  function exampleParts(now) {
    var stamp = toDate(now) || new Date("2026-12-02T18:00:00.000Z");
    var t = stamp.getTime();
    function iso(daysAgo) { return new Date(t - daysAgo * DAY).toISOString(); }
    return {
      now: stamp.toISOString(),
      rooms: [
        { hotel: "MSPWE", room: "302", ooo: true, source: "hotelhq", since: iso(24), example: true },
        { hotel: "MSPWE", room: "202", ooo: true, source: "hotelhq", since: iso(11), example: true }
      ],
      reasons: [
        { hotel: "MSPWE", room: "302", reason: "renovation", note: "", since: iso(24), returnOn: "", example: true },
        { hotel: "MSPWE", room: "202", reason: "hvac", note: "PTAC not cooling", since: iso(11), returnOn: chicagoYmd(new Date(t + 4 * DAY)), example: true }
      ],
      orders: [
        { hotel: "MSPWE", room: "302", id: "EX-302", title: "Bathroom renovation", status: "In Progress", createdAt: iso(24), updatedAt: iso(1), example: true },
        { hotel: "MSPWE", room: "202", id: "EX-202", title: "PTAC not cooling", status: "Open", createdAt: iso(11), updatedAt: iso(2), example: true }
      ]
    };
  }
  function exampleModel(now, lang) {
    var parts = exampleParts(now);
    return build({
      hotel: "MSPWE",
      lang: lang === "es" ? "es" : "en",
      now: parts.now,
      demo: true,
      rooms: parts.rooms,
      reasons: parts.reasons,
      orders: parts.orders
    });
  }
  function fillExample(input) {
    input = input || {};
    if (!input.demo) return input;
    var parts = exampleParts(input.now);
    var have = {};
    (input.rooms || []).forEach(function (row) {
      var room = roomNumberOk(row && (row.room != null ? row.room : row.n));
      if (room) have[room] = true;
    });
    var reasons = (input.reasons || []).slice();
    var orders = (input.orders || []).slice();
    var knownReason = {};
    reasons.forEach(function (row) {
      var room = roomNumberOk(row && row.room);
      if (room && reasonById(row.reason)) knownReason[room] = true;
    });
    parts.reasons.forEach(function (row) {
      if (have[row.room] && !knownReason[row.room]) reasons.push(row);
    });
    parts.orders.forEach(function (row) {
      if (!have[row.room]) return;
      if (ordersFor(row.room, row.hotel, orders).length) return;
      orders.push(row);
    });
    var rooms = (input.rooms || []).map(function (row) {
      var room = roomNumberOk(row && (row.room != null ? row.room : row.n));
      if (!room || !have[room]) return row;
      var sample = null;
      parts.rooms.forEach(function (item) { if (item.room === room) sample = item; });
      if (!sample) return row;
      var next = Object.assign({}, row);
      if (!next.since && !next.oooSince) next.since = sample.since;
      next.example = next.example || sample.example;
      return next;
    });
    return Object.assign({}, input, { rooms: rooms, reasons: reasons, orders: orders });
  }
  function noteText(model, lang) {
    if (!model || !model.note) return "";
    return lang === "es" ? (model.note.es || model.note.text || "") : (model.note.en || model.note.text || "");
  }
  function reasonLabel(room, lang) {
    if (!room || room.reasonNeeded) return tx(lang, "Reason needed", "Falta el motivo");
    return lang === "es" ? room.reasonEs : room.reasonEn;
  }
  function daysLabel(room, lang) {
    if (!room || room.days == null) return tx(lang, "Start date not on file", "Sin fecha de inicio");
    var n = room.days;
    if (lang === "es") return n === 1 ? "1 día fuera" : n + " días fuera";
    return n === 1 ? "1 day down" : n + " days down";
  }
  function cardHtml(model, opts) {
    model = model || { rooms: [] };
    opts = opts || {};
    if (model.hidden) return "";
    var lang = opts.lang || model.lang || "en";
    var id = opts.id || "oooHome";
    var title = tx(lang, "Out of order rooms", "Cuartos fuera de servicio");
    var note = model.stale ? '<p class="hhq-stale-note">' + esc(noteText(model, lang)) + "</p>" : "";
    if (model.stale && !(model.rooms && model.rooms.length)) {
      return '<section class="ooo-home" id="' + id + '"><h3>' + esc(title) + "</h3>" + note + "</section>";
    }
    var n = (model.rooms || []).length;
    var hotel = opts.hotel || model.hotel || "";
    var click = opts.open || ("oooOpen(" + (/^[A-Z0-9]+$/.test(hotel) ? "'" + hotel + "'" : "") + ")");
    var sub = tx(lang, "Longest down first", "Primero el que lleva más tiempo");
    return '<section class="ooo-home" id="' + id + '"><button type="button" class="ooo-card" onclick="' + click + '" aria-label="' + esc(title) + '">' +
      "<span><b>" + esc(title) + "</b><small>" + esc(sub) + "</small></span>" +
      '<b class="ooo-badge">' + n + "</b>" +
      '<span class="ooo-go" aria-hidden="true">›</span></button>' + note + "</section>";
  }
  function orderHtml(order, lang) {
    var title = order.title || tx(lang, "Work order", "Orden de trabajo");
    var id = order.id ? " #" + order.id : "";
    var created = order.createdLabel
      ? tx(lang, "Created", "Creada") + " " + order.createdLabel
      : tx(lang, "Created date not on file", "Sin fecha de creación");
    var updated = order.updatedLabel
      ? tx(lang, "Updated", "Actualizada") + " " + order.updatedLabel
      : tx(lang, "Updated date not on file", "Sin fecha de actualización");
    var ex = order.example ? ' <span class="ex">' + esc(tx(lang, "EXAMPLE", "EJEMPLO")) + "</span>" : "";
    var survey = String(order.source || "") === "guest_survey"
      ? ' <span class="pill wo-survey">' + esc(tx(lang, "Guest survey", "Encuesta de huésped")) + "</span>"
      : "";
    return '<p class="ooo-wo"><b>' + esc(tx(lang, "Work order", "Orden de trabajo")) + esc(id) + "</b> " +
      esc(title) + survey + ex + "<br><small>" + esc(created) + " · " + esc(updated) + "</small></p>";
  }
  function roomHtml(room, lang) {
    var reason = reasonLabel(room, lang);
    var extra = room.note ? " · " + room.note : "";
    var since = room.sinceLabel
      ? tx(lang, "Out since", "Fuera desde") + " " + room.sinceLabel
      : tx(lang, "Start date not on file", "Sin fecha de inicio");
    var back = room.returnLabel
      ? "<p>" + esc(tx(lang, "Expected return", "Regreso esperado")) + " " + esc(room.returnLabel) + "</p>"
      : "";
    var orders = (room.orders || []).map(function (order) { return orderHtml(order, lang); }).join("");
    if (!orders) orders = "<p class=\"ooo-wo\"><small>" + esc(tx(lang, "No open work order", "Sin orden de trabajo abierta")) + "</small></p>";
    var ex = room.example ? ' <span class="ex">' + esc(tx(lang, "EXAMPLE", "EJEMPLO")) + "</span>" : "";
    var fix = room.reasonNeeded
      ? '<button type="button" class="btn2" onclick="oooPick(\'' + esc(room.room) + '\')">' + esc(tx(lang, "Set reason", "Indica el motivo")) + "</button>"
      : "";
    return '<article class="ooo-room"><h3>' + esc(tx(lang, "Room", "Cuarto")) + " " + esc(room.room) + ex + "</h3>" +
      "<p><b>" + esc(tx(lang, "Reason", "Motivo")) + "</b> " + esc(reason + extra) + "</p>" +
      "<p>" + esc(since) + " · " + esc(daysLabel(room, lang)) + "</p>" +
      back + orders + fix + "</article>";
  }
  function listHtml(model, opts) {
    model = model || { rooms: [] };
    opts = opts || {};
    if (model.hidden) return "";
    var lang = opts.lang || model.lang || "en";
    var title = tx(lang, "Out of order rooms", "Cuartos fuera de servicio");
    var n = (model.rooms || []).length;
    var note = model.stale ? '<p class="hhq-stale-note">' + esc(noteText(model, lang)) + "</p>" : "";
    var body = "";
    if (model.stale && !n) body = note;
    else if (!n) body = note + "<p>" + esc(tx(lang, "None.", "Ninguno.")) + "</p>";
    else {
      body = note + '<p class="ooo-sub">' + esc(tx(lang, "Longest down first", "Primero el que lleva más tiempo")) + "</p>" +
        (model.rooms || []).map(function (room) { return roomHtml(room, lang); }).join("");
    }
    if (opts.embed) return '<div class="ooo-embed">' + body + "</div>";
    var badge = model.stale && !n ? "" : String(n);
    return '<div class="ooo-list" id="oooList"><h2>' + esc(title) + (badge === "" ? "" : ' <b class="ooo-badge">' + badge + "</b>") + "</h2>" +
      '<button type="button" class="btn2" onclick="go(\'home\')">' + esc(tx(lang, "Home", "Inicio")) + "</button>" + body + "</div>";
  }
  function portfolio(input) {
    input = input || {};
    var rows = [];
    var total = 0;
    (input.hotels || []).forEach(function (row) {
      if (!row || row.on === false) return;
      if (HOTEL_CODES.indexOf(row.hotel) < 0) return;
      var model = row.model || { rooms: [], stale: false };
      if (model.hidden) return;
      var count = model.rooms ? model.rooms.length : 0;
      var staleOnly = !!(model.stale && !count);
      if (!staleOnly) total += count;
      rows.push({
        hotel: row.hotel,
        name: row.name || row.hotel,
        count: staleOnly ? null : count,
        stale: !!model.stale,
        note: model.note || null,
        rooms: staleOnly ? [] : (model.rooms || [])
      });
    });
    return { total: total, hotels: rows };
  }
  function portfolioHtml(model, opts) {
    opts = opts || {};
    var lang = opts.lang || "en";
    var id = opts.id || "oooPort";
    var box = model || { total: 0, hotels: [] };
    if (!box.hotels || !box.hotels.length) return "";
    var title = tx(lang, "Out of order rooms", "Cuartos fuera de servicio");
    var rows = box.hotels.map(function (row) {
      var detail = row.count == null
        ? '<p class="hhq-stale-note">' + esc(noteText(row, lang)) + "</p>"
        : '<b class="ooo-badge">' + row.count + "</b>";
      var click = /^[A-Z0-9]+$/.test(row.hotel) ? "oooOpen('" + row.hotel + "')" : "oooOpen()";
      return '<button type="button" class="ooo-prop" onclick="' + click + '"><span><b>' + esc(row.hotel) + "</b><small>" +
        esc(row.name) + "</small></span>" + detail + "</button>";
    }).join("");
    return '<section class="ooo-home" id="' + id + '"><button type="button" class="ooo-card" onclick="oooOpenAll()">' +
      "<span><b>" + esc(title) + "</b><small>" + esc(tx(lang, "All properties", "Todas las propiedades")) + "</small></span>" +
      '<b class="ooo-badge">' + box.total + "</b></button>" + rows +
      "<p class=\"ooo-total\"><b>" + esc(tx(lang, "Total", "Total")) + "</b> " + box.total + "</p></section>";
  }
  function pickerHtml(room, lang, error) {
    var options = '<option value="">' + esc(tx(lang, "Choose a reason", "Elige un motivo")) + "</option>" +
      REASONS.map(function (reason) {
        return '<option value="' + reason.id + '">' + esc(tx(lang, reason.en, reason.es)) + "</option>";
      }).join("");
    var err = error === "note"
      ? tx(lang, "Other needs a note.", "Otro necesita una nota.")
      : (error === "reason" ? tx(lang, "Choose a reason.", "Elige un motivo.") : "");
    return '<div class="ooo-pick" role="dialog" aria-modal="true"><h3>' +
      esc(tx(lang, "Why is room " + room + " out of order?", "¿Por qué el cuarto " + room + " está fuera de servicio?")) + "</h3>" +
      '<label>' + esc(tx(lang, "Reason", "Motivo")) + '<select id="oooReason" required>' + options + "</select></label>" +
      '<label>' + esc(tx(lang, "Note", "Nota")) + " <small>" + esc(tx(lang, "Required for Other", "Obligatoria si eliges Otro")) +
      '</small><input id="oooNote" maxlength="240"></label>' +
      '<label>' + esc(tx(lang, "Expected return", "Regreso esperado")) + '<input id="oooReturn" type="date"></label>' +
      (err ? '<p class="bad">' + esc(err) + "</p>" : "") +
      '<button type="button" class="btn" onclick="oooSaveReason()">' + esc(tx(lang, "Save", "Guardar")) + "</button>" +
      '<button type="button" class="btn2" onclick="oooCancelReason()">' + esc(tx(lang, "Cancel", "Cancelar")) + "</button></div>";
  }

  var api = {
    REASONS: REASONS,
    canSee: canSee,
    isCorporate: isCorporate,
    featureDefault: featureDefault,
    featureOn: featureOn,
    roomNumberOk: roomNumberOk,
    daysDown: daysDown,
    validateMark: validateMark,
    build: build,
    fillExample: fillExample,
    exampleModel: exampleModel,
    cardHtml: cardHtml,
    listHtml: listHtml,
    portfolio: portfolio,
    portfolioHtml: portfolioHtml,
    pickerHtml: pickerHtml,
    staleCopy: staleCopy
  };
  root.OooRooms = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var KEY = "jrportal_ooo_rooms_v1";
  var pending = null;
  var liveBag = {};

  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function roleNow() {
    try { return (typeof authRole === "function" && authRole()) || (typeof S !== "undefined" && S.role) || ""; } catch (e) { return ""; }
  }
  function hotelNow() {
    try {
      if (typeof S !== "undefined" && /^[A-Z0-9]+$/.test(String(S.oooHotel || ""))) return S.oooHotel;
      if (typeof S !== "undefined" && S.hotel) return S.hotel;
    } catch (e) {}
    return "";
  }
  function demoNow() {
    try { if (root.FeedFreshness && root.FeedFreshness.demoNow) return !!root.FeedFreshness.demoNow(); } catch (e) {}
    try { if (typeof authMode !== "undefined" && authMode === "live") return false; } catch (e2) {}
    return true;
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && !!useRemote() && typeof sb !== "undefined" && sb; } catch (e) { return false; }
  }
  function readStore() {
    try {
      var data = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!data || data.v !== 1 || !data.rows) return {};
      return data.rows;
    } catch (e) { return {}; }
  }
  function writeStore(rows) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, rows: rows })); } catch (e) {}
  }
  function hotelBag(hotel) {
    try { return (S && S.h && S.h[hotel]) || {}; } catch (e) { return {}; }
  }
  function roomsFromBag(hotel) {
    return (hotelBag(hotel).rooms || []).map(function (row) {
      if (!isOooRoom(row)) return null;
      var room = roomNumberOk(row.n);
      if (!room) return null;
      return {
        hotel: hotel,
        room: room,
        ooo: true,
        source: row.oooSource || "hotelhq",
        since: row.oooSince || "",
        example: !!row.oooExample
      };
    }).filter(Boolean);
  }
  function reasonsFromBag(hotel) {
    var store = readStore();
    var rows = [];
    (hotelBag(hotel).rooms || []).forEach(function (row) {
      var room = roomNumberOk(row && row.n);
      if (!room || !row.oooReason) return;
      rows.push({ hotel: hotel, room: room, reason: row.oooReason, note: row.oooNote || "", since: row.oooSince || "", returnOn: row.oooReturn || "" });
    });
    Object.keys(store).forEach(function (key) {
      var parts = key.split("|");
      if (parts[0] !== hotel) return;
      var saved = store[key];
      if (!saved || saved.cleared) return;
      rows.push({ hotel: hotel, room: parts[1], reason: saved.reason, note: saved.note || "", since: saved.since || "", returnOn: saved.returnOn || "" });
    });
    return rows;
  }
  function ordersFromBag(hotel) {
    return (hotelBag(hotel).wo || []).map(function (row) {
      return {
        hotel: hotel,
        room: row.room,
        id: row.id,
        title: row.t || row.title || "",
        status: row.s || row.status || "",
        createdAt: row.createdAt || row.at || "",
        updatedAt: row.updatedAt || row.updated_at || "",
        example: !!row.ex
      };
    });
  }
  function liveRows(hotel) { return liveBag[hotel] || { rooms: [], reasons: [], orders: [] }; }
  function modelFor(hotel, lang) {
    lang = lang || langNow();
    if (!featureOn(hotel)) return { hotel: hotel, hidden: true, rooms: [], lang: lang, stale: false };
    var now = new Date().toISOString();
    var stale = false;
    var last = null;
    if (!demoNow()) {
      try {
        if (root.FeedFreshness && root.FeedFreshness.isStaleFor && root.FeedFreshness.isStaleFor("hotelkey_live", hotel)) {
          stale = true;
          last = root.FeedFreshness.lastUpdatedFor ? root.FeedFreshness.lastUpdatedFor("hotelkey_live", hotel) : null;
        }
      } catch (e) { stale = false; }
    }
    var rooms = roomsFromBag(hotel);
    var reasons = reasonsFromBag(hotel);
    var orders = ordersFromBag(hotel);
    if (!demoNow()) {
      var live = liveRows(hotel);
      (live.rooms || []).forEach(function (row) { rooms.push(row); });
      reasons = reasons.concat(live.reasons || []);
      orders = orders.concat(live.orders || []);
    }
    var input = fillExample({
      hotel: hotel,
      lang: lang,
      now: now,
      stale: stale,
      lastUpdated: last,
      demo: demoNow(),
      rooms: rooms,
      reasons: reasons,
      orders: orders
    });
    return build(input);
  }
  function scopeHotels() {
    var role = normRole(roleNow());
    if (role === "Above Property") return HOTEL_CODES.filter(featureOn);
    var hotel = "";
    try { hotel = (typeof S !== "undefined" && S.hotel) || ""; } catch (e) {}
    return featureOn(hotel) ? [hotel] : [];
  }
  function portfolioModel(lang) {
    return portfolio({
      hotels: scopeHotels().map(function (hotel) {
        var name = hotel;
        try {
          if (typeof HOTELS !== "undefined" && HOTELS[hotel]) name = String(HOTELS[hotel]).split(" · ").slice(1).join(" · ") || hotel;
        } catch (e2) {}
        return { hotel: hotel, name: name, on: true, model: modelFor(hotel, lang) };
      })
    });
  }
  function portfolioNow() {
    try { if (root.HHQHome && root.HHQHome.corporatePortfolioNow) return !!root.HHQHome.corporatePortfolioNow(); } catch (e) {}
    return false;
  }
  api.homeHtml = function (opts) {
    if (!canSee(roleNow())) return "";
    opts = opts || {};
    var hotel = opts.hotel || (typeof S !== "undefined" && S.hotel) || "";
    if (!featureOn(hotel)) return "";
    return cardHtml(modelFor(hotel, opts.lang || langNow()), { lang: opts.lang || langNow(), hotel: hotel });
  };
  api.glanceCard = function (hotel, lang) {
    if (!canSee(roleNow())) return "";
    if (!featureOn(hotel)) return "";
    return cardHtml(modelFor(hotel, lang || langNow()), { id: "oooGlance", lang: lang || langNow(), hotel: hotel });
  };
  api.portfolioHtml = function (opts) {
    opts = opts || {};
    if (!canSee(roleNow()) || !isCorporate(roleNow())) return "";
    var show = opts.portfolio != null ? !!opts.portfolio : portfolioNow();
    if (!show) return "";
    var lang = opts.lang || langNow();
    return portfolioHtml(portfolioModel(lang), { lang: lang, id: opts.id || "oooPort" });
  };
  api.pageHtml = function () {
    if (!canSee(roleNow())) return "";
    var lang = langNow();
    var picked = "";
    try { picked = (typeof S !== "undefined" && S.oooHotel) || ""; } catch (e) {}
    if (isCorporate(roleNow()) && !picked) {
      var box = portfolioModel(lang);
      var blocks = box.hotels.map(function (row) {
        var model = modelFor(row.hotel, lang);
        return '<section class="ooo-prop-list"><h3>' + esc(row.hotel) + " · " + esc(row.name) + "</h3>" + listHtml(model, { lang: lang, embed: true }) + "</section>";
      }).join("");
      return '<div class="ooo-list" id="oooList"><h2>' + esc(tx(lang, "Out of order rooms", "Cuartos fuera de servicio")) +
        ' <b class="ooo-badge">' + box.total + "</b></h2><p>" + esc(tx(lang, "Total", "Total")) + " " + box.total + "</p>" +
        '<button type="button" class="btn2" onclick="go(\'home\')">' + esc(tx(lang, "Home", "Inicio")) + "</button>" + blocks + "</div>";
    }
    var hotel = picked || (typeof S !== "undefined" && S.hotel) || "";
    return listHtml(modelFor(hotel, lang), { lang: lang });
  };

  function showPicker(room, error) {
    var host = document.getElementById("oooPick");
    if (!host) {
      host = document.createElement("div");
      host.id = "oooPick";
      document.body.appendChild(host);
    }
    host.innerHTML = pickerHtml(room, langNow(), error);
    host.hidden = false;
  }
  function hidePicker() {
    pending = null;
    var host = document.getElementById("oooPick");
    if (host) host.remove();
  }
  function roomExists(room) {
    try {
      var bag = hotelBag(typeof S !== "undefined" ? S.hotel : "");
      return (bag.rooms || []).some(function (row) { return roomNumberOk(row && row.n) === room; });
    } catch (e) { return false; }
  }
  function remember(hotel, room, extra) {
    var store = readStore();
    store[hotel + "|" + room] = {
      reason: extra.reason,
      note: extra.note || "",
      since: extra.since,
      returnOn: extra.returnOn || "",
      cleared: false
    };
    writeStore(store);
    try {
      var bag = hotelBag(hotel);
      (bag.rooms || []).forEach(function (row) {
        if (roomNumberOk(row && row.n) !== room) return;
        row.oooReason = extra.reason;
        row.oooNote = extra.note || "";
        row.oooSince = extra.since;
        row.oooReturn = extra.returnOn || "";
        row.oooSource = "hotelhq";
      });
    } catch (e) {}
    if (!remoteOn()) return;
    sb.from("room_ooo").upsert({
      hotel_id: hotel,
      room_number: room,
      reason: extra.reason,
      note: extra.note || "",
      since_at: extra.since,
      return_on: extra.returnOn || null,
      cleared_at: null,
      updated_at: new Date().toISOString()
    }, { onConflict: "hotel_id,room_number" }).then(function () {}, function () {});
  }
  function markCleared(hotel, room) {
    var store = readStore();
    var key = hotel + "|" + room;
    if (store[key]) store[key].cleared = true;
    writeStore(store);
    if (!remoteOn()) return;
    sb.from("room_ooo").update({
      cleared_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq("hotel_id", hotel).eq("room_number", room).then(function () {}, function () {});
  }
  if (typeof root.setRoomFlow === "function" && !root.setRoomFlow._oooWrapped) {
    var prevFlow = root.setRoomFlow;
    var wrapped = function (n, status, extra) {
      var room = roomNumberOk(n);
      var hotel = "";
      try { hotel = (typeof S !== "undefined" && S.hotel) || ""; } catch (e) { hotel = ""; }
      if (status === "ooo") {
        if (!room || !roomExists(room)) return;
        extra = extra || {};
        var check = validateMark({ room: room, reason: extra.reason, note: extra.note, returnOn: extra.returnOn });
        if (!check.ok) {
          pending = { room: room };
          showPicker(room, check.error === "note" ? "note" : "reason");
          return;
        }
        extra.reason = check.reason;
        extra.note = check.note;
        extra.returnOn = check.returnOn;
        extra.since = extra.since || new Date().toISOString();
        remember(hotel, room, extra);
      } else if (room) {
        var was = false;
        try {
          (hotelBag(hotel).rooms || []).forEach(function (row) {
            if (roomNumberOk(row && row.n) === room && isOooRoom(row)) was = true;
          });
        } catch (e2) {}
        if (was) markCleared(hotel, room);
      }
      return prevFlow(n, status, extra);
    };
    wrapped._oooWrapped = true;
    root.setRoomFlow = wrapped;
  }
  root.oooOpen = function (hotel) {
    if (!canSee(roleNow())) return;
    var code = /^[A-Z0-9]+$/.test(String(hotel || "")) ? String(hotel) : ((typeof S !== "undefined" && S.hotel) || "");
    if (!featureOn(code)) return;
    try { S.oooHotel = code; if (typeof save === "function") save(); } catch (e) {}
    if (typeof go === "function") go("ooor");
  };
  root.oooOpenAll = function () {
    if (!canSee(roleNow())) return;
    if (!isCorporate(roleNow())) return root.oooOpen(typeof S !== "undefined" ? S.hotel : "");
    try { S.oooHotel = ""; if (typeof save === "function") save(); } catch (e) {}
    if (typeof go === "function") go("ooor");
  };
  root.oooPick = function (room) {
    var n = roomNumberOk(room);
    if (!n) return;
    var model = modelFor(hotelNow(), langNow());
    var found = (model.rooms || []).some(function (row) { return row.room === n; });
    if (!found) return;
    pending = { room: n };
    showPicker(n, "");
  };
  root.oooCancelReason = function () { hidePicker(); };
  root.oooSaveReason = function () {
    if (!pending || !pending.room) return;
    var reasonEl = document.getElementById("oooReason");
    var noteEl = document.getElementById("oooNote");
    var backEl = document.getElementById("oooReturn");
    var check = validateMark({
      room: pending.room,
      reason: reasonEl ? reasonEl.value : "",
      note: noteEl ? noteEl.value : "",
      returnOn: backEl ? backEl.value : ""
    });
    if (!check.ok) {
      showPicker(pending.room, check.error === "note" ? "note" : "reason");
      return;
    }
    var room = pending.room;
    hidePicker();
    if (typeof root.setRoomFlow === "function") {
      root.setRoomFlow(room, "ooo", { reason: check.reason, note: check.note, returnOn: check.returnOn, since: new Date().toISOString() });
    }
  };

  function applyLive(hotel, statusRows, reasonRows, orderRows) {
    var rooms = [];
    (statusRows || []).forEach(function (row) {
      if (!row || row.ooo !== true) return;
      var room = roomNumberOk(row.room_number);
      if (!room) return;
      rooms.push({
        hotel: hotel,
        room: room,
        ooo: true,
        source: "hotelkey",
        since: row.changed_at || ""
      });
    });
    liveBag[hotel] = {
      rooms: rooms,
      reasons: reasonRows || [],
      orders: (orderRows || []).map(function (row) {
        return {
          hotel: row.hotel_id || hotel,
          room: row.room_number || row.location || "",
          id: row.id,
          title: row.title || "",
          status: row.status || "",
          createdAt: row.created_at || "",
          updatedAt: row.updated_at || "",
          source: row.source || ""
        };
      })
    };
    try { if (typeof render === "function") render(); } catch (e) {}
  }
  function loadLive() {
    if (demoNow() || !remoteOn() || !canSee(roleNow())) return;
    scopeHotels().forEach(function (hotel) {
      var statusQ = sb.from("hotelkey_live_room_status").select("hotel_id,room_number,ooo,oos,changed_at,observed_at").eq("hotel_id", hotel).eq("ooo", true);
      var reasonQ = sb.from("room_ooo").select("hotel_id,room_number,reason,note,since_at,return_on,cleared_at").eq("hotel_id", hotel).is("cleared_at", null);
      var orderQ = sb.from("work_orders").select("id,hotel_id,room_number,location,title,status,created_at,updated_at,source,survey_issue_id").eq("hotel_id", hotel);
      Promise.all([statusQ, reasonQ, orderQ]).then(function (parts) {
        var orders = parts[2] || {};
        var msg = String((orders.error && (orders.error.message || orders.error)) || "");
        if (orders.error && /source|survey_issue_id|updated_at/i.test(msg)) {
          var cols = /source|survey_issue_id/i.test(msg)
            ? "id,hotel_id,room_number,location,title,status,created_at,updated_at"
            : "id,hotel_id,room_number,location,title,status,created_at";
          sb.from("work_orders").select(cols).eq("hotel_id", hotel).then(function (retry) {
            var retryMsg = String((retry && retry.error && (retry.error.message || retry.error)) || "");
            if (retry && retry.error && /updated_at/i.test(retryMsg)) {
              sb.from("work_orders").select("id,hotel_id,room_number,location,title,status,created_at").eq("hotel_id", hotel).then(function (older) {
                applyLive(hotel, (parts[0] && parts[0].data) || [], (parts[1] && parts[1].data) || [], (older && older.data) || []);
              }, function () {});
              return;
            }
            applyLive(hotel, (parts[0] && parts[0].data) || [], (parts[1] && parts[1].data) || [], (retry && retry.data) || []);
          }, function () {});
          return;
        }
        applyLive(hotel, (parts[0] && parts[0].data) || [], (parts[1] && parts[1].data) || [], orders.data || []);
      }, function () {});
    });
  }
  api.refresh = loadLive;

  if (typeof M !== "undefined") M.ooor = ["🚫", "OOO rooms"];
  if (typeof I18N !== "undefined" && I18N.es) I18N.es["OOO rooms"] = "Cuartos fuera de servicio";
  if (typeof V !== "undefined") V.ooor = function () { return api.pageHtml(); };
  if (typeof tilesFor === "function") {
    var prevTiles = tilesFor;
    root.tilesFor = function (role) {
      var list = (prevTiles(role) || []).slice();
      var hotel = "";
      try { hotel = (typeof S !== "undefined" && S.hotel) || ""; } catch (e) {}
      var show = canSee(role) && featureOn(hotel || "MSPWE");
      if (show && list.indexOf("ooor") < 0) list.splice(Math.min(2, list.length), 0, "ooor");
      if (!show) list = list.filter(function (id) { return id !== "ooor"; });
      if (root.HHQMenus && root.HHQMenus.menuAllows && !root.HHQMenus.menuAllows("ooor", role, hotel, function (h, feature) {
        return feature === "ooo_rooms" ? featureOn(h) : true;
      })) list = list.filter(function (id) { return id !== "ooor"; });
      return list;
    };
  }
  try { if (typeof NOCOLS !== "undefined" && NOCOLS.indexOf("ooor") < 0) NOCOLS.push("ooor"); } catch (e) {}
  (function (spec) {
    if (root.HotelFeatures && root.HotelFeatures.register) root.HotelFeatures.register(spec);
    else (root.HF_QUEUE = root.HF_QUEUE || []).push(spec);
  })({ id: "ooo_rooms", en: "Out of order rooms", es: "Cuartos fuera de servicio", order: 26 });

  var style = document.createElement("style");
  style.textContent = [
    ".ooo-home{background:#fff;border:1px solid #e6ebf2;border-left:6px solid #8a5a00;border-radius:14px;padding:12px;margin:0 0 10px;box-shadow:0 1px 2px rgba(16,24,40,.06)}",
    ".ooo-home h3{margin:0;font-size:18px}",
    ".ooo-card{display:flex;align-items:center;gap:12px;width:100%;min-height:72px;padding:4px 2px;border:0;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}",
    ".ooo-card > span{display:flex;flex-direction:column;gap:2px;flex:1}",
    ".ooo-card > span > b{font-size:18px}",
    ".ooo-card small,.ooo-sub{color:#3c4658;font-size:13px;font-weight:650}",
    ".ooo-badge{display:inline-flex;align-items:center;justify-content:center;min-width:36px;height:36px;padding:0 10px;border-radius:999px;background:#8a5a00;color:#fff;font-size:20px;font-weight:800}",
    ".ooo-go{font-size:22px;color:#8a5a00}",
    ".ooo-prop{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:52px;margin-top:6px;padding:8px 10px;border:1px solid #e6ebf2;border-radius:12px;background:#fff;text-align:left;font:inherit}",
    ".ooo-prop span{display:flex;flex-direction:column}",
    ".ooo-total{margin:8px 0 0;font-size:15px}",
    ".ooo-list h2{display:flex;align-items:center;gap:8px}",
    ".ooo-room{background:#fff;border:1px solid #e6ebf2;border-radius:12px;padding:12px;margin:8px 0}",
    ".ooo-room h3{margin:0 0 6px;font-size:22px}",
    ".ooo-room p{margin:4px 0}",
    ".ooo-wo{margin:6px 0 0;padding-top:6px;border-top:1px solid #e6ebf2}",
    "#oooPick{position:fixed;inset:0;background:rgba(16,24,40,.45);display:flex;align-items:flex-end;justify-content:center;z-index:40;padding:12px}",
    ".ooo-pick{width:min(520px,100%);background:#fff;border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:8px}",
    ".ooo-pick label{display:flex;flex-direction:column;gap:4px;font-weight:700}",
    ".ooo-pick select,.ooo-pick input{font:inherit;min-height:44px}"
  ].join("");
  document.head.appendChild(style);
  try { if (typeof meUser === "function" && meUser()) loadLive(); } catch (e3) {}
})(typeof window !== "undefined" ? window : globalThis);
