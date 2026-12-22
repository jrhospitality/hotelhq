/* Closed work orders and the GM/AGM review of ones closed from ship time.
   Closed means not open: Done, Duplicate, or Rejected.
   A closed date is shown only when closed_at is stored.
   The Daily Briefing review is Done rows closed at or after
   2026-12-14 4:38 PM America/Chicago. Rows that carry i18n.quore_key are
   Quore imports and stay off that card even if a sync writes closed_at.
   One acknowledgement covers both the GM and the AGM. Demo mode keeps
   that acknowledgement in memory. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var PAGE = 50;
  var SHIP_AT = "2026-12-14T22:38:00.000Z";
  var sessionClosed = {};
  var demoAcks = {};
  var liveAcks = [];
  var tableState = "unknown";
  var ackLoad = null;
  var askedHotel = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function ms(value) {
    if (value == null || value === "") return null;
    var n = Date.parse(value);
    return isNaN(n) ? null : n;
  }

  function firstMs(row, keys) {
    var i, n;
    if (!row) return null;
    for (i = 0; i < keys.length; i++) {
      n = ms(row[keys[i]]);
      if (n != null) return n;
    }
    return null;
  }

  function isOpen(w) {
    var s = String(w && w.s || "");
    return s !== "Done" && s !== "Duplicate" && s !== "Rejected";
  }

  function modeOf(value) {
    return value === "open" || value === "closed" ? value : "all";
  }

  function indexed(list) {
    return (list || []).map(function (w, i) { return { w: w, i: i }; });
  }

  function sortMs(w) {
    return firstMs(w, ["closedAt", "closed_at", "updatedAt", "updated_at", "createdAt", "created_at"]);
  }

  function byNewestClosed(a, b) {
    var as = sortMs(a.w);
    var bs = sortMs(b.w);
    if (as == null && bs == null) return a.i - b.i;
    if (as == null) return 1;
    if (bs == null) return -1;
    if (as !== bs) return bs - as;
    return a.i - b.i;
  }

  function ordered(list, mode) {
    var rows = indexed(list);
    mode = modeOf(mode);
    if (mode === "open") return rows.filter(function (row) { return isOpen(row.w); });
    if (mode === "closed") return rows.filter(function (row) { return !isOpen(row.w); }).sort(byNewestClosed);
    return rows;
  }

  function visible(list, mode, shown) {
    mode = modeOf(mode);
    var rows = ordered(list, mode);
    if (mode === "open") return { mode: mode, rows: rows, more: 0, total: rows.length, limit: rows.length };
    var limit = Math.max(PAGE, Number(shown) || PAGE);
    if (!isFinite(limit)) limit = PAGE;
    return { mode: mode, rows: rows.slice(0, limit), more: Math.max(0, rows.length - limit), total: rows.length, limit: limit };
  }

  function reviewStartMs() {
    return Date.parse(SHIP_AT);
  }

  function quoreKey(w) {
    if (!w) return "";
    if (w.quoreKey) return String(w.quoreKey);
    if (w.quore_key) return String(w.quore_key);
    var bag = w.i18n;
    if (typeof bag === "string") {
      try { bag = JSON.parse(bag); } catch (e) { bag = null; }
    }
    if (bag && typeof bag === "object" && bag.quore_key) return String(bag.quore_key);
    return "";
  }

  function idOf(w) {
    if (!w) return "";
    if (w.sb_id != null && w.sb_id !== "") return String(w.sb_id);
    if (w.id != null && w.id !== "") return String(w.id);
    return "";
  }

  function noteClose(w, iso, by) {
    var id = idOf(w);
    var at = iso || (w && (w.closedAt || w.closed_at)) || "";
    if (!id || ms(at) == null) return false;
    sessionClosed[id] = { at: String(at), by: by || (w && (w.closedBy || w.closed_by_name)) || "" };
    return true;
  }

  function storedClose(w) {
    if (!w) return "";
    if (ms(w.closedAt) != null) return String(w.closedAt);
    if (ms(w.closed_at) != null) return String(w.closed_at);
    var hit = sessionClosed[idOf(w)];
    return hit && ms(hit.at) != null ? String(hit.at) : "";
  }

  function closerName(w) {
    var name = "";
    if (w) name = w.closedBy || w.closed_by_name || "";
    if (!name) {
      var hit = sessionClosed[idOf(w)];
      name = hit && hit.by || "";
    }
    name = String(name || "").trim();
    if (!name || name.length > 80) return "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name)) return "";
    return name;
  }

  function eligible(w) {
    if (!w || String(w.s) !== "Done") return false;
    if (quoreKey(w)) return false;
    var t = ms(storedClose(w));
    return t != null && t >= reviewStartMs();
  }

  function reviewList(list) {
    return (list || []).filter(eligible).sort(function (a, b) {
      return (ms(storedClose(b)) || 0) - (ms(storedClose(a)) || 0);
    });
  }

  function formatWhen(iso, lang) {
    try {
      if (root.HHQWoDates && root.HHQWoDates.formatWhen) {
        var shared = root.HHQWoDates.formatWhen(iso, lang);
        if (shared) return shared;
      }
    } catch (e) {}
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    var locale = lang === "es" ? "es-MX" : "en-US";
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: TZ,
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(d);
    } catch (e2) {
      return "";
    }
  }

  function closedLine(w, lang) {
    var iso = storedClose(w);
    var text = formatWhen(iso, lang);
    if (!text) return "";
    var label = lang === "es" ? "Cerrada" : "Closed";
    return '<div class="wo-closed-when"><span>' + esc(label) + '</span> <span class="raw">' + esc(text) + "</span></div>";
  }

  function aliasRole(role) {
    var key = role == null ? "" : String(role);
    var map = {
      "JR Corporate": "Above Property",
      corporate: "Above Property",
      above_property: "Above Property",
      gm: "GM",
      agm: "AGM"
    };
    return map[key] || key;
  }

  function seesReview(input) {
    input = input || {};
    if (input.portfolio) return false;
    var auth = aliasRole(input.authRole);
    var surface = aliasRole(input.surfaceRole || input.authRole);
    if (auth === "GM" || auth === "AGM") return true;
    return (auth === "Above Property") && (surface === "GM" || surface === "AGM");
  }

  function currentViewer() {
    var auth = "";
    var surface = "";
    var portfolio = false;
    try { auth = typeof authRole === "function" ? (authRole() || "") : ""; } catch (e) { auth = ""; }
    try { surface = (typeof S !== "undefined" && S && S.role) || auth; } catch (e2) { surface = auth; }
    try { portfolio = !!(root.HHQHome && HHQHome.corporatePortfolioNow && HHQHome.corporatePortfolioNow()); } catch (e3) { portfolio = false; }
    return { authRole: auth, surfaceRole: surface, portfolio: portfolio };
  }

  function ackOf(w, acks) {
    var id = idOf(w);
    if (!id) return null;
    if (acks && acks[id]) return acks[id];
    if (demoAcks[id]) return demoAcks[id];
    return null;
  }

  function marker(w, lang, viewer, acks) {
    if (!seesReview(viewer || currentViewer())) return "";
    if (!eligible(w)) return "";
    var ack = ackOf(w, acks);
    if (ack) return '<span class="pill VC">' + esc(lang === "es" ? "Enterada" : "Acknowledged") + "</span>";
    return '<span class="pill OD">' + esc(lang === "es" ? "Necesita revisión" : "Needs review") + "</span>";
  }

  function plainTitle(w) {
    try {
      if (typeof ftPlain === "function") return String(ftPlain(w, w && w.t) || "");
    } catch (e) {}
    return String((w && (w.t || w.note)) || "");
  }

  function photoSrcs(w) {
    var srcs = [];
    var seen = {};
    function add(src) {
      src = String(src || "");
      if (!src || seen[src]) return;
      seen[src] = 1;
      srcs.push(src);
    }
    if (w && w.photo) add(w.photo);
    try {
      if (root.HHQPhotos && HHQPhotos.thumbsOf) {
        var id = idOf(w);
        HHQPhotos.thumbsOf("work_order", id, "after").forEach(add);
        HHQPhotos.thumbsOf("work_order", id, "before").forEach(add);
      }
    } catch (e) {}
    return srcs;
  }

  function photoHtml(w, lang) {
    var srcs = photoSrcs(w);
    if (!srcs.length) return '<p class="wo-nophoto">' + esc(lang === "es" ? "Sin foto" : "No photo attached") + "</p>";
    return srcs.map(function (src) {
      return '<button type="button" class="wo-photo-open" data-src="' + esc(src) + '" onclick="HHQWoClose.openPhoto(this.getAttribute(\'data-src\'))"><img class="prev" alt="" src="' + esc(src) + '"></button>';
    }).join("");
  }

  function itemHtml(w, lang, withButton) {
    var es = lang === "es";
    var room = String((w && (w.room || w.location)) || "");
    var title = plainTitle(w);
    var who = closerName(w);
    var when = formatWhen(storedClose(w), lang);
    var html = '<div class="db-wo-close"><b>' + esc(room || (es ? "Sin área" : "No area")) + "</b>";
    if (String(w && w.source || "") === "guest_survey") {
      html += ' <span class="pill wo-survey">' + esc(es ? "Encuesta de huésped" : "Guest survey") + "</span>";
    }
    if (title) html += '<div class="raw">' + esc(title) + "</div>";
    if (who) html += "<div><small>" + esc((es ? "Cerrada por " : "Closed by ") + who) + "</small></div>";
    if (when) html += "<div><small>" + esc((es ? "Cerrada " : "Closed ") + when) + "</small></div>";
    html += photoHtml(w, lang);
    if (withButton) {
      html += '<button type="button" class="btn" style="min-height:44px" data-id="' + esc(idOf(w)) + '" onclick="HHQWoClose.ack(this.getAttribute(\'data-id\'))">' + esc(es ? "Enterado" : "Acknowledge") + "</button>";
    }
    return html + "</div>";
  }

  function foldLib() {
    var lib = root.HHQAckFold;
    if (!lib && typeof require === "function") {
      try { lib = require("./ack-fold.js"); } catch (e) { lib = null; }
    }
    return lib;
  }

  function homeHtml(opts) {
    opts = opts || {};
    var lang = opts.lang === "es" ? "es" : "en";
    var viewer = opts.viewer || currentViewer();
    if (!seesReview(viewer)) return "";
    var list = reviewList(opts.rows || []);
    if (!list.length) return "";
    var acks = opts.acks || null;
    var can = opts.canAck != null ? !!opts.canAck : canAcknowledge();
    var lib = foldLib();
    var mapped = list.map(function (w) {
      var row = { assignmentId: idOf(w), id: idOf(w), w: w };
      var ack = ackOf(w, acks);
      if (ack) row.ack = ack;
      return row;
    });
    var split = lib && lib.split ? lib.split(mapped, acks || {}) : {
      open: mapped.filter(function (row) { return !row.ack; }),
      done: mapped.filter(function (row) { return !!row.ack; })
    };
    var openLines = split.open.map(function (row) {
      return '<li class="db-miss">' + itemHtml(row.w, lang, can) + "</li>";
    }).join("");
    var doneHtml = "";
    if (split.done.length && lib && lib.compactRow && lib.group) {
      doneHtml = lib.group(split.done.map(function (row) {
        var title = String((row.w && (row.w.room || row.w.location)) || "");
        return lib.compactRow({
          id: row.assignmentId,
          icon: "✓",
          title: title,
          ack: lib.ackOf ? lib.ackOf(row, acks || {}) : row.ack,
          fullHtml: itemHtml(row.w, lang, false),
          undo: can ? "HHQWoClose.undo(this.getAttribute('data-id'))" : "",
          lang: lang
        });
      }).join(""), split.done.length, lang, "wo-close");
    }
    var es = lang === "es";
    var listHtml = openLines ? "<ul>" + openLines + "</ul>" : "";
    return '<section class="card db-sec" id="dbWoClose"><h3>' + esc(es ? "Órdenes cerradas por revisar" : "Closed work orders to review") + "</h3>" + listHtml + doneHtml + "</section>";
  }

  function remoteNow() {
    try { return typeof useRemote === "function" && !!useRemote(); } catch (e) { return false; }
  }

  function canAcknowledge() {
    if (!seesReview(currentViewer())) return false;
    if (!remoteNow()) return true;
    return tableState === "ready";
  }

  function client() {
    try {
      if (typeof sb !== "undefined" && sb && typeof sb.rpc === "function") return sb;
    } catch (e) {}
    try {
      if (root.sb && typeof root.sb.rpc === "function") return root.sb;
    } catch (e2) {}
    return null;
  }

  function missingMessage(error) {
    var msg = String((error && (error.message || error.details || error.code || error)) || "");
    return /does not exist|schema cache|PGRST202|PGRST205|42P01|42883|could not find the function|relation/i.test(msg);
  }

  function applyLive(rows) {
    var map = {};
    (rows || []).forEach(function (row) {
      if (!row || row.work_order_id == null) return;
      map[String(row.work_order_id)] = { by: row.acked_name || "", at: row.acked_at || "" };
    });
    liveAcks = map;
  }

  function currentAcks() {
    var map = {};
    Object.keys(demoAcks).forEach(function (id) { map[id] = demoAcks[id]; });
    Object.keys(liveAcks).forEach(function (id) { map[id] = liveAcks[id]; });
    return map;
  }

  function loadAcks(hotel) {
    if (!remoteNow()) return Promise.resolve(false);
    var c = client();
    if (!c || !hotel) return Promise.resolve(false);
    if (ackLoad) return ackLoad;
    ackLoad = c.rpc("list_work_order_close_acks", { p_hotel: hotel }).then(function (res) {
      ackLoad = null;
      if (res && res.error) {
        if (missingMessage(res.error)) tableState = "missing";
        return false;
      }
      tableState = "ready";
      applyLive(res && res.data);
      return true;
    }, function (err) {
      ackLoad = null;
      if (missingMessage(err)) tableState = "missing";
      return false;
    });
    return ackLoad;
  }

  function ack(id) {
    var key = String(id || "");
    if (!key || !canAcknowledge()) return;
    if (!remoteNow() || tableState !== "ready") {
      if (remoteNow()) return;
      var who = "";
      try { who = (typeof cw === "function" && cw()) || ""; } catch (e) { who = ""; }
      if (!demoAcks[key]) demoAcks[key] = { by: who, at: new Date().toISOString() };
      if (typeof render === "function") render();
      return;
    }
    var num = Number(key);
    if (!isFinite(num)) return;
    var c = client();
    if (!c) return;
    c.rpc("acknowledge_work_order_close", { p_work_order_id: num }).then(function (res) {
      if (res && res.error) return;
      var hotel = "";
      try { hotel = (typeof S !== "undefined" && S && S.hotel) || ""; } catch (e) { hotel = ""; }
      ackLoad = null;
      loadAcks(hotel).then(function () {
        if (typeof render === "function") render();
      });
    }, function () {});
  }

  function undo(id) {
    var key = String(id || "");
    if (!key) return false;
    if (!remoteNow() || tableState !== "ready") {
      if (remoteNow()) return false;
      delete demoAcks[key];
      if (typeof render === "function") render();
      return true;
    }
    var num = Number(key);
    if (!isFinite(num)) return false;
    var c = client();
    if (!c) return false;
    c.rpc("undo_work_order_close", { p_work_order_id: num }).then(function (res) {
      if (res && res.error) return;
      var hotel = "";
      try { hotel = (typeof S !== "undefined" && S && S.hotel) || ""; } catch (e) { hotel = ""; }
      if (liveAcks && typeof liveAcks === "object") delete liveAcks[key];
      ackLoad = null;
      loadAcks(hotel).then(function () {
        if (typeof render === "function") render();
      });
    }, function () {});
    return true;
  }

  function openPhoto(src) {
    if (!src || typeof document === "undefined") return;
    var old = document.getElementById("woPhotoView");
    if (old) old.remove();
    var box = document.createElement("div");
    box.id = "woPhotoView";
    box.setAttribute("role", "dialog");
    box.style.cssText = "position:fixed;inset:0;z-index:80;background:#000c;display:flex;align-items:center;justify-content:center;padding:16px";
    var img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.style.cssText = "max-width:100%;max-height:100%;object-fit:contain;background:#fff";
    var btn = document.createElement("button");
    btn.type = "button";
    var es = false;
    try { es = typeof LANG !== "undefined" && LANG === "es"; } catch (e) { es = false; }
    btn.textContent = es ? "Cerrar" : "Close";
    btn.style.cssText = "position:absolute;top:12px;right:12px;min-height:44px;min-width:44px;padding:8px 14px;border:0;border-radius:10px;background:#fff;color:#14365d;font-weight:800";
    btn.onclick = function () { box.remove(); };
    box.addEventListener("click", function (event) { if (event.target === box) box.remove(); });
    box.appendChild(img);
    box.appendChild(btn);
    document.body.appendChild(box);
  }

  function examplePhoto() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#dbe7ff"/><rect x="36" y="48" width="568" height="300" rx="16" fill="#14365d"/><text x="320" y="210" text-anchor="middle" fill="#ffffff" font-size="42" font-family="sans-serif">EXAMPLE</text><text x="320" y="420" text-anchor="middle" fill="#14365d" font-size="28" font-family="sans-serif">Towel bar</text></svg>';
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  function ensureDemo() {
    var demo = true;
    try { demo = typeof exampleMode !== "function" || exampleMode(); } catch (e) { demo = true; }
    if (!demo || typeof D !== "function") return false;
    var d = D();
    if (!d || !Array.isArray(d.wo) || d._demoClosedWo) return false;
    var newer = new Date(Date.parse(SHIP_AT) + 60 * 60 * 1000).toISOString();
    var recent = new Date(Date.parse(SHIP_AT) + 30 * 60 * 1000).toISOString();
    var old = "2026-11-01T15:00:00.000Z";
    var next = d.wo.reduce(function (max, w) { return Math.max(max, Number(w && w.id) || 0); }, 0);
    d.wo.push({
      id: next + 1,
      room: "305",
      t: "Loose towel bar",
      p: "Low",
      s: "Done",
      photo: examplePhoto(),
      photo_paths: [],
      comments: [],
      closedAt: newer,
      closedBy: "Luis Ortega (EX)",
      ex: 1,
      demoClose: 1
    });
    d.wo.push({
      id: next + 2,
      room: "Hall 2",
      t: "Burned-out sconce",
      p: "Med",
      s: "Done",
      photo: "",
      photo_paths: [],
      comments: [],
      closedAt: recent,
      closedBy: "",
      ex: 1,
      demoClose: 1
    });
    d.wo.push({
      id: next + 3,
      room: "104",
      t: "Imported door closer",
      p: "Low",
      s: "Done",
      photo: "",
      photo_paths: [],
      comments: [],
      closedAt: old,
      ex: 1,
      demoClose: 1
    });
    d.wo.push({
      id: next + 4,
      room: "210",
      t: "Duplicate lamp ticket",
      p: "Low",
      s: "Duplicate",
      photo: "",
      photo_paths: [],
      comments: [],
      closedAt: recent,
      ex: 1,
      demoClose: 1
    });
    d._demoClosedWo = 1;
    return true;
  }

  function ensureSurveyDemo() {
    var demo = true;
    try { demo = typeof exampleMode !== "function" || exampleMode(); } catch (e) { demo = true; }
    if (!demo || typeof D !== "function") return false;
    var d = D();
    if (!d || !Array.isArray(d.wo) || d._demoSurveyWo) return false;
    if (d.wo.some(function (w) { return w && w.demoSurvey; })) { d._demoSurveyWo = 1; return false; }
    var next = d.wo.reduce(function (max, w) { return Math.max(max, Number(w && w.id) || 0); }, 0);
    var closedAt = new Date(Date.parse(SHIP_AT) + 2 * 60 * 60 * 1000).toISOString();
    d.wo.push({
      id: next + 1,
      room: "101",
      t: "EXAMPLE guest survey: toilet needs a look",
      p: "High",
      s: "Open",
      photo: "",
      photo_paths: [],
      comments: [],
      source: "guest_survey",
      surveyIssueId: null,
      ex: 1,
      demoSurvey: 1
    });
    d.wo.push({
      id: next + 2,
      room: "214",
      t: "EXAMPLE guest survey: shower needs a look",
      p: "Med",
      s: "Done",
      photo: "",
      photo_paths: [],
      comments: [],
      closedAt: closedAt,
      closedBy: "Example Lead (EX)",
      source: "guest_survey",
      surveyIssueId: null,
      ex: 1,
      demoSurvey: 1
    });
    d._demoSurveyWo = 1;
    return true;
  }

  function refreshAcks() {
    if (!seesReview(currentViewer()) || !remoteNow()) return;
    var hotel = "";
    try { hotel = (typeof S !== "undefined" && S && S.hotel) || ""; } catch (e) { hotel = ""; }
    if (!hotel || askedHotel === hotel || tableState === "missing") return;
    askedHotel = hotel;
    loadAcks(hotel).then(function () {
      if (typeof render === "function") render();
    });
  }

  var api = {
    TZ: TZ,
    PAGE: PAGE,
    SHIP_AT: SHIP_AT,
    isOpen: isOpen,
    modeOf: modeOf,
    ordered: ordered,
    visible: visible,
    reviewStartMs: reviewStartMs,
    quoreKey: quoreKey,
    storedClose: storedClose,
    closerName: closerName,
    eligible: eligible,
    reviewList: reviewList,
    formatWhen: formatWhen,
    closedLine: closedLine,
    seesReview: seesReview,
    marker: marker,
    photoSrcs: photoSrcs,
    homeHtml: homeHtml,
    noteClose: noteClose,
    canAcknowledge: canAcknowledge,
    ack: ack,
    undo: undo,
    openPhoto: openPhoto,
    ensureDemo: ensureDemo,
    ensureSurveyDemo: ensureSurveyDemo,
    refreshAcks: refreshAcks,
    examplePhoto: examplePhoto,
    _acks: function () { return { demo: demoAcks, live: liveAcks, table: tableState }; },
    _reset: function () {
      sessionClosed = {};
      demoAcks = {};
      liveAcks = [];
      tableState = "unknown";
      ackLoad = null;
      askedHotel = "";
    },
    _setTable: function (state) { tableState = state; }
  };

  root.HHQWoClose = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
