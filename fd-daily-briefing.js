/* Front Desk / Night Audit daily briefing. Compact card at the top of
   the home screen. Each section is omitted when it has nothing to show.
   Demo rows use example names only. Live VIP rows may show a display
   name, a room, and an elite tier — nothing else. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var ACK_KEY = "jrportal_fd_brief_acks_v1";
  var ELITE = /\b(diamond|titanium|ambassador|platinum|globalist|spire|lifetime|elite)\b/i;
  var KINDS = ["notes", "vips", "meetings", "groups", "shuttle", "ooo", "weather", "events"];
  var LABELS = {
    title: ["Daily briefing", "Informe diario"],
    notes: ["Shift notes", "Notas de turno"],
    vips: ["VIP arrivals", "Llegadas VIP"],
    meetings: ["Meeting rooms", "Salones"],
    groups: ["Groups", "Grupos"],
    shuttle: ["Shuttle runs", "Viajes de shuttle"],
    ooo: ["Out of order", "Fuera de servicio"],
    weather: ["Weather", "Clima"],
    events: ["Events", "Eventos"],
    ack: ["Got it", "Enterado"],
    markNotes: ["Mark notes read", "Marcar notas leídas"],
    openNotes: ["Open notes", "Abrir notas"],
    openMeet: ["Meetings", "Reuniones"],
    inHouse: ["In house", "En casa"],
    arriving: ["Arriving", "Llegan hoy"],
    example: ["EXAMPLE", "EJEMPLO"],
    unread: ["unread", "sin leer"]
  };

  function fold() {
    var lib = root.HHQAckFold;
    if (!lib && typeof require === "function") {
      try { lib = require("./ack-fold.js"); } catch (e) { lib = null; }
    }
    return lib;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function tx(lang, key) {
    var row = LABELS[key];
    if (!row) return key;
    return lang === "es" ? row[1] : row[0];
  }
  function chicagoYmd(now) {
    var lib = fold();
    if (lib && lib.chicagoYmd) return lib.chicagoYmd(now || new Date());
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
      }).format(now || new Date());
    } catch (e) {
      return new Date(now || Date.now()).toISOString().slice(0, 10);
    }
  }
  function isEliteTier(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text) return false;
    if (/^\b(silver|club|member|discoverist)\b/i.test(text) && !ELITE.test(text)) return false;
    return ELITE.test(text);
  }
  function isEliteVip(row) {
    if (!row) return false;
    if (row.eliteTier || row.elite_tier) return isEliteTier(row.eliteTier || row.elite_tier);
    return isEliteTier([row.line, row.note, row.title, row.guestLabel, row.guest_label].join(" "));
  }

  function item(id, line, extra) {
    var row = { id: String(id), line: String(line || "").trim() };
    if (extra) Object.keys(extra).forEach(function (k) { row[k] = extra[k]; });
    return row;
  }
  function parseRoomLine(text) {
    var raw = String(text || "").trim();
    var m = raw.match(/^(?:rm|hab\.?|room)\s*([A-Za-z0-9-]+)\s*[·:,-]\s*(.+)$/i);
    if (m) return { room: m[1], rest: m[2] };
    return { room: "", rest: raw };
  }
  function demoEntries(now) {
    var day = chicagoYmd(now);
    return {
      date: day,
      notes: [
        item("ex-note-1", "2 late arrivals guaranteed. Rm 214 noise complaint resolved.", {
          by: "Jordan (EX)", role: "Night Audit", time: "6:45 AM", unread: true, example: true
        })
      ],
      vips: [
        item("ex-vip-1", "Taylor Kim (EX) · Rm 305 · IHG Diamond Elite · early arrival", {
          room: "305", guestLabel: "Taylor Kim (EX)", eliteTier: "IHG Diamond Elite",
          note: "Early arrival", example: true
        }),
        item("ex-vip-2", "Sam Ortiz (EX) · Rm 418 · Hilton Diamond", {
          room: "418", guestLabel: "Sam Ortiz (EX)", eliteTier: "Hilton Diamond",
          note: "", example: true
        })
      ],
      groups: [
        item("ex-grp-1", "Demo Soccer Club (EX) · 12 rooms · buses at 3 PM", {
          title: "Demo Soccer Club (EX)", roomsCount: 12, inHouse: false,
          note: "Buses at 3 PM", example: true
        }),
        item("ex-grp-2", "Sample Company block (EX) · 8 rooms · in house", {
          title: "Sample Company block (EX)", roomsCount: 8, inHouse: true,
          note: "Checkout starts at 11 AM", example: true
        })
      ],
      weather: [item("ex-wx", "48°F, light rain this afternoon (EXAMPLE)", { example: true })],
      events: [item("ex-ev-1", "School fundraiser in the ballroom at 6 PM (EXAMPLE)", { example: true })]
    };
  }
  function fromManual(brief) {
    brief = brief || {};
    var vips = (brief.vips || []).map(function (line, i) {
      var parsed = parseRoomLine(line);
      return item("man-vip-" + i, line, { room: parsed.room, note: parsed.rest, example: !!brief.ex });
    }).filter(isEliteVip);
    var groups = (brief.groups || []).map(function (line, i) {
      return item("man-grp-" + i, line, {
        title: line,
        inHouse: /\bin[-\s]?house\b/i.test(line),
        example: !!brief.ex
      });
    });
    var events = (brief.events || []).map(function (line, i) {
      return item("man-ev-" + i, line, { example: !!brief.ex });
    });
    var weather = String(brief.wx || "").trim()
      ? [item("man-wx", brief.wx, { example: !!brief.ex })]
      : [];
    return { vips: vips, groups: groups, events: events, weather: weather };
  }
  function fromEntryRows(rows) {
    var out = { vips: [], groups: [], meetings: [], events: [], weather: [] };
    (rows || []).forEach(function (row) {
      if (!row || row.archived_at || row.archivedAt) return;
      var kind = row.kind;
      var id = "ent-" + (row.id != null ? row.id : kind);
      if (kind === "vip") {
        if (!isEliteVip(row)) return;
        var guest = row.guest_label || row.guestLabel || "";
        var room = row.room || "";
        var tier = row.elite_tier || row.eliteTier || "";
        var note = row.note || "";
        out.vips.push(item(id, [guest, room ? "Rm " + room : "", tier, note].filter(Boolean).join(" · "), {
          room: room, guestLabel: guest, eliteTier: tier, note: note
        }));
      } else if (kind === "group") {
        var title = row.title || "";
        var n = row.rooms_count != null ? row.rooms_count : row.roomsCount;
        var house = row.in_house != null ? row.in_house : row.inHouse;
        out.groups.push(item(id, [title, n != null ? n + " rooms" : "", house ? "in house" : "arriving", row.note || ""].filter(Boolean).join(" · "), {
          title: title, roomsCount: n, inHouse: !!house, note: row.note || ""
        }));
      } else if (kind === "meeting") {
        out.meetings.push(item(id, [row.title || "", row.room || "", row.note || ""].filter(Boolean).join(" · "), {
          title: row.title, room: row.room, note: row.note
        }));
      } else if (kind === "event") {
        out.events.push(item(id, row.title || row.note || "", { title: row.title, note: row.note }));
      } else if (kind === "weather") {
        out.weather.push(item(id, row.title || row.note || "", { title: row.title, note: row.note }));
      }
    });
    return out;
  }

  function staleText(updatedAt, lang) {
    var W = root.FdWeather;
    if (W && W.staleText) return W.staleText(updatedAt, lang);
    var F = root.FeedFreshness;
    if (F && F.staleNote) return F.staleNote(updatedAt || null, lang).text;
    if (!updatedAt) return lang === "es" ? "No está actualizado" : "Not current";
    var when = String(updatedAt);
    return lang === "es" ? "No está actualizado, última actualización " + when : "Not current, last updated " + when;
  }
  function weatherRows(view, opts) {
    opts = opts || {};
    view = view || {};
    if (view.state === "fresh" && (view.line || view.forecast)) {
      return [item("nws-now", view.line || view.forecast, {
        forecast: view.line ? (view.forecast || "") : "",
        source: "nws"
      })];
    }
    if (view.state === "loading") return [item("nws-loading", "", { loading: true, source: "nws" })];
    if (opts.demo && opts.sample) return [item("ex-wx", opts.sample, { example: true })];
    if (view.state === "unsupported" && opts.manual) return [item("man-wx", opts.manual)];
    return [item("nws-stale", "", { stale: true, updatedAt: view.updatedAt || "", source: "nws" })];
  }
  function sections(input, acked) {
    input = input || {};
    acked = acked || {};
    var lib = fold();
    var out = [];
    function push(id, items) {
      var rows = (items || []).filter(function (row) { return row && (row.line || row.room || row.stale || row.loading); });
      if (id === "vips") rows = rows.filter(isEliteVip);
      if (!rows.length) return;
      if (id === "weather" && rows.every(function (row) { return row.stale || row.loading || row.source === "nws"; })) {
        out.push({
          id: id,
          en: LABELS[id][0],
          es: LABELS[id][1],
          count: 0,
          total: rows.filter(function (row) { return row.line; }).length,
          open: rows,
          done: []
        });
        return;
      }
      var split = lib && lib.split ? lib.split(rows, acked) : {
        open: rows.filter(function (row) { return !acked[row.id] && !row.ack; }),
        done: rows.filter(function (row) { return acked[row.id] || row.ack; })
      };
      if (id === "notes") {
        split = {
          open: rows.filter(function (row) { return row.unread !== false && !row.ack && !acked[row.id]; }),
          done: rows.filter(function (row) { return row.unread === false || row.ack || acked[row.id]; })
        };
      }
      if (!split.open.length && !split.done.length) return;
      out.push({
        id: id,
        en: LABELS[id][0],
        es: LABELS[id][1],
        count: split.open.length,
        total: rows.length,
        open: split.open,
        done: split.done
      });
    }
    push("notes", input.notes);
    push("vips", input.vips);
    push("meetings", input.meetings);
    push("groups", input.groups);
    push("shuttle", input.shuttle);
    push("ooo", input.ooo);
    push("weather", input.weather);
    push("events", input.events);
    return out;
  }
  function withoutAck(map, id) {
    var next = {};
    var drop = String(id || "");
    Object.keys(map || {}).forEach(function (key) {
      if (key !== drop) next[key] = map[key];
    });
    return next;
  }
  function openCount(secs) {
    return (secs || []).reduce(function (n, sec) { return n + (Number(sec.count) || 0); }, 0);
  }
  function weatherBlock(sec, lang) {
    var rows = (sec.open || []).concat(sec.done || []);
    var body = rows.map(function (row) {
      if (row.loading) {
        return '<p class="hhq-stale-note">' + esc(lang === "es" ? "Cargando el clima." : "Loading weather.") + "</p>";
      }
      if (row.stale || !row.line) {
        return '<p class="hhq-stale-note">' + esc(staleText(row.updatedAt, lang)) + "</p>";
      }
      var ex = row.example ? ' <span class="ex">' + esc(tx(lang, "example")) + "</span>" : "";
      var forecast = row.forecast ? '<div class="raw">' + esc(row.forecast) + "</div>" : "";
      return '<div class="raw">' + esc(row.line) + ex + "</div>" + forecast;
    }).join("");
    var badge = sec.count ? ' <span class="fdb-n">' + esc(String(sec.count)) + "</span>" : "";
    return '<section class="fdb-sec" data-sec="weather"><h4>' +
      esc(lang === "es" ? sec.es : sec.en) + badge + "</h4>" + body + "</section>";
  }
  var SEC_DRILL = { notes: "notes", vips: "vips", meetings: "meetings", groups: "groups", shuttle: "shuttle", ooo: "rooms-ooo", events: "events" };
  function sectionHtml(sec, lang) {
    if (sec && sec.id === "weather") return weatherBlock(sec, lang);
    var lib = fold();
    var drill = SEC_DRILL[sec.id] || "";
    var open = (sec.open || []).map(function (row) {
      var meta = [row.time, row.by, row.eliteTier, row.role].filter(Boolean).join(" · ");
      var ackBtn = sec.id === "notes" ? "" :
        '<button type="button" class="btn2 fdb-ack" data-id="' + esc(row.id) + '" onclick="HHQFdBrief.ack(this.getAttribute(\'data-id\'))">' +
        esc(tx(lang, "ack")) + "</button>";
      var ex = row.example ? ' <span class="ex">' + esc(tx(lang, "example")) + "</span>" : "";
      var body = "<b>" + esc(row.line) + "</b>" + (meta ? "<small>" + esc(meta) + "</small>" : "") + ex;
      var go = drill
        ? '<button type="button" class="hhq-tap fdb-go" data-drill="' + esc(drill) + '" onclick="hhqDrill(this)">' + body + '<span class="hhq-chev" aria-hidden="true">›</span></button>'
        : "<span>" + body + "</span>";
      return '<li class="fdb-item">' + go + ackBtn + "</li>";
    }).join("");
    var doneHtml = "";
    if (sec.done && sec.done.length && lib && lib.compactRow && lib.group) {
      doneHtml = lib.group(sec.done.map(function (row) {
        return lib.compactRow({
          id: row.id,
          icon: "✓",
          title: row.line,
          ack: row.ack || (lib.ackOf && lib.ackOf(row)),
          fullHtml: "<p>" + esc(row.line) + "</p>",
          undo: sec.id === "notes"
            ? "HHQFdBrief.undoNote(this.getAttribute('data-id'))"
            : "HHQFdBrief.undo(this.getAttribute('data-id'))",
          lang: lang
        });
      }).join(""), sec.done.length, lang, "fd-" + (sec.id || "item"));
    }
    var list = open ? "<ul>" + open + "</ul>" : "";
    var title = esc(lang === "es" ? sec.es : sec.en);
    var head = drill
      ? '<button type="button" class="hhq-tap" data-drill="' + esc(drill) + '" onclick="hhqDrill(this)">' + title + ' <span class="hhq-chev" aria-hidden="true">›</span></button>'
      : title;
    return '<section class="fdb-sec" data-sec="' + esc(sec.id) + '"><h4>' +
      head +
      ' <span class="fdb-n">' + esc(String(sec.count)) + "</span></h4>" + list + doneHtml + "</section>";
  }
  function cardHtml(secs, lang, opts) {
    opts = opts || {};
    lang = lang === "es" ? "es" : "en";
    if (!secs || !secs.length) {
      if (!opts.note) return "";
      return '<section class="hhq-fd-brief" id="hhqFdBrief"><div class="fdb-hd"><h3>' +
        esc(tx(lang, "title")) + "</h3></div>" + opts.note + "</section>";
    }
    var n = openCount(secs);
    var actions = "";
    if ((secs || []).some(function (s) { return s.id === "notes" && s.count; }) && !opts.hideNoteActions) {
      actions += '<button type="button" class="btn2" onclick="HHQNotesRead()">' + esc(tx(lang, "markNotes")) + "</button>";
      actions += '<button type="button" class="btn2" onclick="go(\'notes\')">' + esc(tx(lang, "openNotes")) + "</button>";
    }
    if ((secs || []).some(function (s) { return s.id === "meetings"; })) {
      actions += '<button type="button" class="btn2" onclick="go(\'meetings\')">' + esc(tx(lang, "openMeet")) + "</button>";
    }
    var bar = actions ? '<div class="fdb-actions">' + actions + "</div>" : "";
    return '<section class="hhq-fd-brief" id="hhqFdBrief"><div class="fdb-hd"><h3>' +
      esc(tx(lang, "title")) + "</h3>" +
      (n ? '<span class="qt-badge" id="fdbCount">' + n + "</span>" : "") +
      "</div>" + (opts.note || "") + secs.map(function (sec) { return sectionHtml(sec, lang); }).join("") + bar + "</section>";
  }

  var api = {
    KINDS: KINDS,
    isEliteTier: isEliteTier,
    isEliteVip: isEliteVip,
    demoEntries: demoEntries,
    fromManual: fromManual,
    fromEntryRows: fromEntryRows,
    sections: sections,
    withoutAck: withoutAck,
    openCount: openCount,
    cardHtml: cardHtml,
    chicagoYmd: chicagoYmd,
    weatherRows: weatherRows
  };
  root.HHQFdBrief = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function L(en, es) { return (typeof LANG !== "undefined" && LANG === "es") ? es : en; }
  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function roleNow() {
    try { return authRole() || ""; } catch (e) { return ""; }
  }
  function hotelNow() {
    try {
      var u = meUser();
      if (u && u.hotel) return u.hotel;
      if (typeof S !== "undefined" && S.hotel) return S.hotel;
    } catch (e) {}
    return "";
  }
  function uidNow() {
    try { return (meUser() && meUser().id) || (typeof S !== "undefined" && S.uid) || ""; } catch (e) { return ""; }
  }
  function isDesk() {
    var role = roleNow();
    return role === "Front Desk" || role === "Night Audit" || role === "Night Auditor" || role === "night_audit";
  }
  function canEdit() {
    var role = roleNow();
    return role === "GM" || role === "AGM" || role === "Above Property" || role === "JR Corporate";
  }
  function demoUi() {
    try { if (typeof authMode !== "undefined" && authMode === "live") return false; } catch (e) {}
    var cfg = root.HOTELHQ_CONFIG || null;
    if (cfg && String(cfg.mode) === "live") return false;
    return true;
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && useRemote() && root.sb; } catch (e) { return false; }
  }

  var liveEntries = [];
  var liveOoo = [];
  var liveShuttle = [];
  var liveLoaded = false;

  function ackBag() {
    try { return JSON.parse(localStorage.getItem(ACK_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function ackMap() {
    var all = ackBag();
    var key = uidNow() + ":" + hotelNow() + ":" + chicagoYmd();
    return all[key] || {};
  }
  function saveAcks(map) {
    var all = ackBag();
    var key = uidNow() + ":" + hotelNow() + ":" + chicagoYmd();
    all[key] = map;
    try { localStorage.setItem(ACK_KEY, JSON.stringify(all)); } catch (e) {}
  }

  function collectNotes() {
    var notes = [];
    try { notes = (typeof D === "function" && D().notes) || []; } catch (e) { notes = []; }
    if (!demoUi()) notes = notes.filter(function (note) {
      if (!note) return false;
      if (note.ex || note.example) return false;
      if (/\(EX\)/.test(String(note.by || ""))) return false;
      return true;
    });
    var readMap = {};
    try {
      if (root.HHQNotes && HHQNotes.model) {
        var raw = (typeof JSON !== "undefined") ? JSON.parse(localStorage.getItem("jrportal_note_reads_v1") || "{}") : {};
        readMap = (raw && raw[uidNow()]) || {};
        var model = HHQNotes.model(notes, readMap, 8);
        return model.rows.map(function (row) {
          return item(row.id, row.line, { by: row.by, role: row.role, time: row.time, unread: row.unread });
        });
      }
    } catch (e2) {}
    if (notes && notes.length) {
      return notes.slice(0, 8).map(function (note, i) {
        var id = (root.HHQNotes && HHQNotes.noteId) ? HHQNotes.noteId(note, i) : ("n" + i);
        return item(id, note.t || note.text || "", { by: note.by, role: note.sh || note.role, time: note.at, unread: true });
      });
    }
    return demoUi() ? demoEntries().notes : [];
  }
  function collectMeetings(hotel, day) {
    var Meetings = root.Meetings;
    if (!Meetings) return [];
    try {
      var state = Meetings.currentState ? Meetings.currentState() : null;
      if (!state && demoUi() && Meetings.buildDemo) state = Meetings.buildDemo(new Date().toISOString());
      if (!state || (!demoUi() && state.origin === "example")) return [];
      var list = Meetings.liveBookings ? Meetings.liveBookings(state, hotel, day) : (Meetings.dayEvents ? Meetings.dayEvents(state, hotel, day) : []);
      return list.map(function (b) {
        var room = "";
        try {
          var found = (state.rooms || []).filter(function (r) { return r.id === b.roomId; })[0];
          room = found ? found.name : "";
        } catch (e) { room = ""; }
        var start = b.start || "";
        var end = b.end || "";
        var line = [start && end ? start + "–" + end : start, b.groupName || b.title, room].filter(Boolean).join(" · ");
        return item("mt-" + (b.id || line), line, { title: b.groupName, room: room, example: !!(b.example || (state.origin === "example")) });
      });
    } catch (e2) { return []; }
  }
  function collectShuttle(hotel, day) {
    var Shuttle = root.Shuttle;
    if (!Shuttle || !Shuttle.runsFor) return liveShuttle.slice();
    var pool = { MSPAM: 1, MSPMS: 1 };
    if (!pool[hotel]) return [];
    try {
      var state = null;
      if (!demoUi()) return liveShuttle.slice();
      state = Shuttle.buildDemo ? Shuttle.buildDemo(new Date().toISOString()) : null;
      if (!state) return [];
      return Shuttle.runsFor(state, day).map(function (run, i) {
        var slot = run.slot || {};
        var when = slot.label || slot.departAt || "";
        try {
          if (slot.departAt) {
            when = new Date(slot.departAt).toLocaleTimeString(langNow() === "es" ? "es-MX" : "en-US", {
              timeZone: TZ, hour: "numeric", minute: "2-digit"
            });
          }
        } catch (e) {}
        var dest = slot.destination || (run.groups && run.groups[0] && run.groups[0].destination) || "";
        var seats = run.seat != null ? run.seat : "";
        var line = [when, dest, seats !== "" ? seats + " seats left" : ""].filter(Boolean).join(" · ");
        return item("sh-" + i + "-" + (slot.departAt || i), line, { example: true });
      });
    } catch (e2) { return []; }
  }
  function collectOoo(hotel) {
    var F = root.FeedFreshness;
    if (F && F.isStaleFor && F.isStaleFor("hotelkey_live", hotel) && !demoUi()) return [];
    var rooms = [];
    if (liveOoo && liveOoo.length) {
      return liveOoo.map(function (n) { return item("ooo-" + n, L("Rm", "Hab.") + " " + n, { room: String(n) }); });
    }
    try {
      var list = (typeof D === "function" && D().rooms) || [];
      rooms = list.filter(function (r) {
        if (!r) return false;
        if (typeof roomFlow === "function") return roomFlow(r) === "ooo";
        return r.s === "OOO" || r.flow === "ooo";
      }).map(function (r) {
        var n = r.n || r.room || r.room_number;
        return item("ooo-" + n, L("Rm", "Hab.") + " " + n, { room: String(n) });
      });
    } catch (e) { rooms = []; }
    return rooms;
  }
  function manualOrDemo(hotel) {
    var demo = demoEntries();
    var brief = null;
    try { if (typeof brData === "function") brief = brData(); } catch (e) { brief = null; }
    var man = brief && !brief.ex ? fromManual(brief) : null;
    var live = fromEntryRows(liveEntries);
    function pick(kind, fallback) {
      if (live[kind] && live[kind].length) return live[kind];
      if (man && man[kind] && man[kind].length) return man[kind];
      return demoUi() ? fallback : [];
    }
    return {
      vips: pick("vips", demo.vips),
      groups: pick("groups", demo.groups),
      meetingsExtra: live.meetings || [],
      events: pick("events", demo.events)
    };
  }
  function collectWeather(hotel) {
    var W = root.FdWeather;
    var view = { state: "loading" };
    try {
      if (W && W.briefingFor) view = W.briefingFor(hotel);
    } catch (e) { view = { state: "loading" }; }
    var demo = demoUi();
    var sample = "";
    var manual = "";
    if (demo) {
      try {
        var brief = typeof brData === "function" ? brData() : null;
        sample = brief && String(brief.wx || "").trim();
      } catch (e2) { sample = ""; }
      if (!sample) sample = (demoEntries().weather[0] && demoEntries().weather[0].line) || "";
    } else if (!view || view.state === "unsupported") {
      var live = fromEntryRows(liveEntries).weather;
      if (live.length) return live;
      try {
        var saved = typeof brData === "function" ? brData() : null;
        if (saved && saved.wx && !saved.ex) manual = String(saved.wx).trim();
      } catch (e3) { manual = ""; }
    }
    return weatherRows(view, { demo: demo, sample: sample, manual: manual });
  }
  function gather() {
    var hotel = hotelNow();
    var day = chicagoYmd();
    var extra = manualOrDemo(hotel);
    var meetings = collectMeetings(hotel, day).concat(extra.meetingsExtra || []);
    return {
      notes: collectNotes(),
      vips: extra.vips,
      meetings: meetings,
      groups: extra.groups,
      shuttle: collectShuttle(hotel, day),
      ooo: collectOoo(hotel),
      weather: collectWeather(hotel),
      events: extra.events
    };
  }
  function homeHtml() {
    if (!isDesk()) return "";
    var lang = langNow();
    var secs = sections(gather(), ackMap());
    var F = root.FeedFreshness;
    var hotel = hotelNow();
    var note = "";
    if (F && F.isStaleFor && F.isStaleFor("hotelkey_live", hotel) && !demoUi()) {
      note = F.noteFor ? F.noteFor("hotelkey_live", hotel, lang) : "";
    }
    if (!secs.length && !note) return "";
    return cardHtml(secs, lang, { note: note });
  }
  function paint() {
    var el = document.getElementById("hhqFdBrief");
    var html = homeHtml();
    if (!el && !html) return;
    if (!el) return;
    if (!html) { el.remove(); return; }
    el.outerHTML = html;
  }

  api.homeHtml = homeHtml;
  api.gather = gather;
  api.ack = function (id) {
    if (!id) return;
    var map = ackMap();
    var stamp = new Date().toISOString();
    var name = "";
    try { name = (meUser() && (meUser().preferred_name || meUser().name)) || ""; } catch (e) { name = ""; }
    map[id] = { by: name, at: stamp };
    saveAcks(map);
    if (remoteOn()) {
      root.sb.from("fd_briefing_acks").insert({
        user_id: uidNow(),
        hotel: hotelNow(),
        work_date: chicagoYmd(),
        item_key: id
      }).then(function () {}, function () {});
    }
    if (typeof render === "function") render();
    else paint();
  };
  api.undo = function (id) {
    if (!id) return;
    saveAcks(withoutAck(ackMap(), id));
    if (remoteOn() && uidNow()) {
      root.sb.from("fd_briefing_acks").delete().eq("user_id", uidNow()).eq("hotel", hotelNow()).eq("work_date", chicagoYmd()).eq("item_key", String(id)).then(function () {}, function () {});
    }
    if (typeof render === "function") render();
    else paint();
  };
  api.undoNote = function (id) {
    try {
      if (root.HHQNotes && typeof root.HHQNotes.markUnread === "function") root.HHQNotes.markUnread(id);
    } catch (e) {}
    api.undo(id);
  };
  api.syncManual = function (brief) {
    if (!brief || demoUi() || !remoteOn() || !canEdit()) return;
    var hotel = hotelNow();
    var day = chicagoYmd();
    var uid = uidNow();
    var parsed = fromManual(brief);
    var rows = [];
    parsed.vips.forEach(function (row) {
      var parsedLine = parseRoomLine(row.line);
      if (!isEliteVip({ eliteTier: row.eliteTier, line: row.line, room: parsedLine.room, guestLabel: parsedLine.rest })) return;
      rows.push({
        hotel: hotel, work_date: day, kind: "vip", source: "brief_page",
        room: parsedLine.room || "—",
        guest_label: String(parsedLine.rest || row.line).slice(0, 80),
        elite_tier: "Elite",
        note: null, created_by: uid || null
      });
    });
    // VIP from free text often won't have a structured tier. Only sync lines that already pass isEliteVip.
    parsed.groups.forEach(function (row) {
      rows.push({
        hotel: hotel, work_date: day, kind: "group", source: "brief_page",
        title: String(row.line || "").slice(0, 160), in_house: !!row.inHouse,
        created_by: uid || null
      });
    });
    parsed.events.forEach(function (row) {
      rows.push({
        hotel: hotel, work_date: day, kind: "event", source: "brief_page",
        title: String(row.line || "").slice(0, 160), created_by: uid || null
      });
    });
    root.sb.from("fd_briefing_entries")
      .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("hotel", hotel)
      .eq("work_date", day)
      .eq("source", "brief_page")
      .is("archived_at", null)
      .then(function () {
        if (!rows.length) return;
        // Structured VIP lines from the briefing page may lack a room + name split
        // that satisfies the vip check; drop incomplete vip rows rather than fail.
        var safe = rows.filter(function (r) {
          if (r.kind !== "vip") return true;
          return r.guest_label && r.room && r.room !== "—" && r.elite_tier;
        });
        if (!safe.length) return;
        return root.sb.from("fd_briefing_entries").insert(safe);
      }, function () {});
  };

  function loadLive() {
    if (demoUi() || !remoteOn() || !isDesk()) return;
    var hotel = hotelNow();
    var day = chicagoYmd();
    if (!hotel) return;
    var start = day + "T00:00:00";
    var end = day + "T23:59:59";
    var q1 = root.sb.from("fd_briefing_entries").select("id,hotel,work_date,kind,title,room,guest_label,elite_tier,note,starts_at,ends_at,rooms_count,in_house,source,archived_at")
      .eq("hotel", hotel).eq("work_date", day).is("archived_at", null);
    var q2 = root.sb.from("hotelkey_live_room_status").select("room_number,ooo").eq("hotel_id", hotel).eq("ooo", true);
    var q3 = root.sb.from("shuttle_signups").select("id,hotel,destination,destination_note,depart_at,guest_label,label_kind,party_size,status")
      .gte("depart_at", day + "T00:00:00-06:00").lte("depart_at", day + "T23:59:59-05:00");
    var q4 = root.sb.from("fd_briefing_acks").select("item_key,acknowledged_at").eq("hotel", hotel).eq("work_date", day);
    Promise.all([q1, q2, q3, q4]).then(function (parts) {
      liveEntries = (parts[0] && parts[0].data) || [];
      liveOoo = ((parts[1] && parts[1].data) || []).map(function (r) { return r.room_number; }).filter(Boolean);
      liveShuttle = ((parts[2] && parts[2].data) || []).filter(function (r) {
        var st = String(r.status || "").toLowerCase();
        return st !== "done" && st !== "complete" && st !== "no_show" && st !== "noshow";
      }).filter(function (r) {
        return r.hotel === hotel || r.hotel === "MSPAM" || r.hotel === "MSPMS";
      }).map(function (r) {
        var when = r.depart_at || "";
        try {
          when = new Date(r.depart_at).toLocaleTimeString(langNow() === "es" ? "es-MX" : "en-US", {
            timeZone: TZ, hour: "numeric", minute: "2-digit"
          });
        } catch (e) {}
        var dest = r.destination_note || r.destination || "";
        var roomBit = r.label_kind === "room" && r.guest_label ? ("Rm " + r.guest_label) : "";
        var line = [when, dest, roomBit, r.party_size ? ("x" + r.party_size) : ""].filter(Boolean).join(" · ");
        return item("sh-" + r.id, line);
      });
      var map = ackMap();
      ((parts[3] && parts[3].data) || []).forEach(function (row) {
        if (row.item_key && !map[row.item_key]) map[row.item_key] = { at: row.acknowledged_at };
      });
      saveAcks(map);
      liveLoaded = true;
      paint();
    }, function () {});
  }
  api.refresh = loadLive;
  api.paint = paint;

  var css = document.createElement("style");
  css.textContent = [
    ".hhq-fd-brief{background:#fff;border:1px solid #e6e8ee;border-radius:12px;padding:12px;margin:0 0 10px;box-shadow:0 1px 2px rgba(16,24,40,.05)}",
    ".fdb-hd{display:flex;align-items:center;gap:8px;margin:0 0 6px}",
    ".fdb-hd h3{margin:0;flex:1;font-size:16px}",
    ".fdb-sec{margin:8px 0 0;padding-top:6px;border-top:1px solid #eef1f5}",
    ".fdb-sec:first-of-type{border-top:0;padding-top:0}",
    ".fdb-sec h4{margin:0 0 4px;font-size:13px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:#5c6570;display:flex;align-items:center;gap:6px}",
    ".fdb-n{display:inline-flex;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#eef3fa;color:#14365d;font-size:11px;font-weight:800;align-items:center;justify-content:center;letter-spacing:0;text-transform:none}",
    ".fdb-sec ul{list-style:none;margin:0;padding:0}",
    ".fdb-item{display:flex;gap:8px;align-items:flex-start;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f2f4f7}",
    ".fdb-item:last-child{border-bottom:0}",
    ".fdb-item span{display:block;min-width:0;flex:1}",
    ".fdb-item b{display:block;font-size:14px;font-weight:750;line-height:1.3}",
    ".fdb-item small{display:block;color:#5c6570;font-weight:650;font-size:12px}",
    ".fdb-ack{flex:0 0 auto;min-height:32px;padding:0 10px;font-size:13px}",
    ".fdb-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}",
    ".fdb-actions .btn2{min-height:36px;flex:1 1 auto}",
    "#uxHero.hhq-home>.hhq-fd-brief{margin:0 0 10px}"
  ].join("");
  document.head.appendChild(css);

  if (typeof document !== "undefined") {
    setTimeout(loadLive, 0);
  }
})(typeof window !== "undefined" ? window : globalThis);
