/* Forgot PIN requests and the Daily Briefing card.
   A request does not change a PIN. The GM or AGM reset does.
   Demo mode keeps the rows on this page and does not call Supabase.
   Email delivery is not offered. staff_contacts.email is the later hook. */
(function (root) {
  "use strict";

  var LIMITS = { perUser: 3, perHotel: 30, dayMs: 24 * 60 * 60 * 1000, hourMs: 60 * 60 * 1000 };
  var SITES = { MSPWE: 1, MSPAM: 1, MSPMS: 1, CORP: 1 };
  var ROLE = {
    above_property: "Above Property",
    gm: "GM",
    agm: "AGM",
    front_desk: "Front Desk",
    hk_lead: "Housekeeping",
    housekeeper: "Housekeeper",
    maintenance: "Maintenance",
    shuttle_driver: "Shuttle Driver",
    house_person: "House Person",
    laundry: "Laundry Attendant",
    breakfast: "Breakfast Attendant"
  };
  var demoRows = [];
  var demoLog = [];
  var cache = { hotel: "", rows: [], loading: false };
  var lastError = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function langOf(lang) {
    if (lang === "es" || lang === "en") return lang;
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function L(en, es, lang) {
    return langOf(lang) === "es" ? es : en;
  }
  function atMs(v) {
    if (typeof v === "number") return v;
    var t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
  }
  function displayRole(role) {
    var key = String(role || "");
    return ROLE[key] || key;
  }
  function confirmation(lang) {
    return L(
      "If this name is on the team, the managers for that hotel will see a request. The PIN does not change.",
      "Si este nombre está en el equipo, los gerentes de ese hotel verán la solicitud. El PIN no cambia.",
      lang
    );
  }
  function targetHotel(user, picked) {
    if (!user || user.active === false || !SITES[picked]) return "";
    var home = user.hotel || "";
    if (picked === "CORP") return home ? "" : "CORP";
    if (!home || user.role === "Above Property") return "CORP";
    var extras = Array.isArray(user.extra_hotels) ? user.extra_hotels : [];
    if (home === picked || extras.indexOf(picked) >= 0) return picked;
    return "";
  }
  function decide(rows, input, now) {
    var list = rows || [];
    var userId = String(input && input.userId || "");
    var hotel = String(input && input.hotel || "");
    var at = typeof now === "number" ? now : Date.now();
    if (!userId || !SITES[hotel]) return { record: false };
    if (list.some(function (row) { return row && String(row.userId) === userId && !row.ack; })) return { record: false };
    var day = list.filter(function (row) {
      return row && String(row.userId) === userId && at - atMs(row.createdAt) < LIMITS.dayMs;
    }).length;
    if (day >= LIMITS.perUser) return { record: false };
    var hour = list.filter(function (row) {
      return row && row.hotel === hotel && at - atMs(row.createdAt) < LIMITS.hourMs;
    }).length;
    if (hour >= LIMITS.perHotel) return { record: false };
    return { record: true };
  }
  function submitDemo(input) {
    input = input || {};
    var user = input.user || {};
    var hotel = targetHotel(user, input.picked);
    var now = typeof input.now === "number" ? input.now : Date.now();
    if (hotel && user.id && decide(demoRows, { userId: user.id, hotel: hotel }, now).record) {
      demoRows.unshift({
        id: "demo-req-" + demoRows.length,
        hotel: hotel,
        userId: String(user.id),
        name: String(user.name || ""),
        role: String(user.role || ""),
        createdAt: now,
        ack: null
      });
    }
    return { ok: true };
  }
  function markReset(userId, ack) {
    var at = (ack && ack.at) || new Date().toISOString();
    var by = (ack && ack.by) || "";
    function stamp(row) {
      if (!row || String(row.userId) !== String(userId) || row.ack) return;
      row.ack = { by: by, at: at };
    }
    demoRows.forEach(stamp);
    (cache.rows || []).forEach(stamp);
    demoLog.push({ targetId: String(userId || ""), by: by, at: at });
    lastError = "";
  }
  function resetDemo() {
    demoRows = [];
    demoLog = [];
    cache = { hotel: "", rows: [], loading: false };
    lastError = "";
  }
  function logEntries() {
    return demoLog.map(function (row) { return { targetId: row.targetId, by: row.by, at: row.at }; });
  }
  function emailResetHook() {
    return { offered: false, channel: "staff_contacts.email" };
  }
  function foldLib() {
    if (root.HHQAckFold) return root.HHQAckFold;
    if (typeof require === "function") {
      try { return require("./ack-fold.js"); } catch (e) { return null; }
    }
    return null;
  }
  function showAck(row) {
    if (!row || !row.ack || !row.ack.at) return false;
    var lib = foldLib();
    if (lib && lib.isChicagoToday) return lib.isChicagoToday(row.ack.at);
    return true;
  }
  function personFor(row) {
    var list = [];
    try { list = (typeof USERS !== "undefined" && USERS) || []; } catch (e) { list = []; }
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (u && (u.id === row.userId || u.user_id === row.userId)) return u;
    }
    return {
      id: row.userId,
      user_id: row.userId,
      name: row.name || "",
      role: displayRole(row.role),
      hotel: row.hotel === "CORP" ? null : row.hotel
    };
  }
  function canResetRow(row) {
    try {
      if (!root.HQAuth || typeof meUser !== "function") return false;
      return !!root.HQAuth.canResetPin(meUser(), personFor(row));
    } catch (e) { return false; }
  }
  function line(row, lang, withButton, canReset) {
    var es = lang === "es";
    var when = "";
    try {
      when = new Date(row.createdAt).toLocaleString(es ? "es-MX" : "en-US", {
        timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
      });
    } catch (e) { when = ""; }
    var role = displayRole(row.role);
    var html = "<span><b>" + esc(row.name || L("Team member", "Persona del equipo", lang)) + "</b>" +
      (role ? " · " + esc(role) : "") +
      (when ? "<small>" + esc((es ? "Pedido " : "Asked ") + when) + "</small>" : "") + "</span>";
    if (withButton && canReset(row)) {
      html += "<button type=\"button\" class=\"btn\" data-id=\"" + esc(row.userId) + "\" onclick=\"HHQPinReset.resetFromBrief(this.getAttribute('data-id'))\">" +
        esc(L("Reset PIN", "Restablecer PIN", lang)) + "</button>";
    } else if (withButton) {
      html += "<small>" + esc(L(
        "A manager at this person's hotel, or JR Corporate, resets this PIN.",
        "Un gerente del hotel de esta persona, o JR Corporativo, restablece este PIN.",
        lang
      )) + "</small>";
    }
    return html;
  }
  function htmlFor(rows, opts) {
    opts = opts || {};
    var lang = langOf(opts.lang);
    var hotel = String(opts.hotel || "");
    var canReset = typeof opts.canReset === "function" ? opts.canReset : function () { return false; };
    var want = (rows || []).filter(function (row) {
      if (!row) return false;
      if (row.hotel === hotel) return true;
      return !!opts.above && row.hotel === "CORP";
    });
    var open = want.filter(function (row) { return !row.ack; });
    var done = want.filter(function (row) { return row.ack && showAck(row); });
    if (!open.length && !done.length && !lastError) return "";
    var openHtml = open.map(function (row) {
      return "<li class=\"db-miss\">" + line(row, lang, true, canReset) + "</li>";
    }).join("");
    var doneHtml = "";
    var lib = foldLib();
    if (done.length && lib && lib.compactRow && lib.group) {
      doneHtml = lib.group(done.map(function (row) {
        return lib.compactRow({
          id: row.id,
          icon: "✓",
          title: row.name || "",
          ack: row.ack,
          fullHtml: line(row, lang, false, canReset),
          locked: lang === "es"
            ? "El PIN ya se restableció. Esto no se puede deshacer."
            : "PIN already reset. This can't be undone.",
          lang: lang
        });
      }).join(""), done.length, lang, "pin-reset");
    }
    var err = lastError ? "<p class=\"bad\">" + esc(L(lastError, "No puedes restablecer este PIN.", lang)) + "</p>" : "";
    var title = L("PIN reset requests", "Solicitudes para restablecer el PIN", lang);
    return "<section class=\"card db-sec raw\" id=\"dbPinReset\"><h3>" + esc(title) + "</h3>" + err +
      (openHtml ? "<ul>" + openHtml + "</ul>" : "") + doneHtml + "</section>";
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && !!useRemote() && root.sb && root.sb.from; } catch (e) { return false; }
  }
  function mapRow(r) {
    return {
      id: r.id,
      hotel: r.hotel_id || r.hotel,
      userId: r.user_id || r.userId,
      name: r.staff_name || r.name || "",
      role: r.staff_role || r.role || "",
      createdAt: r.created_at || r.createdAt,
      ack: r.acknowledged_at ? { by: r.acknowledged_name || "", at: r.acknowledged_at } : (r.ack || null)
    };
  }
  function ensure(hotel) {
    if (!remoteOn()) return;
    if (cache.hotel === hotel && (cache.rows.length || cache.loading)) return;
    cache.hotel = hotel;
    cache.loading = true;
    root.sb.from("pin_reset_requests").select("id,hotel_id,user_id,staff_name,staff_role,created_at,acknowledged_at,acknowledged_name").order("created_at", { ascending: false }).limit(40).then(function (res) {
      if (cache.hotel !== hotel) return;
      cache.loading = false;
      cache.rows = (!res || res.error ? [] : (res.data || [])).map(mapRow);
      if (typeof render === "function") render();
    }, function () {
      if (cache.hotel !== hotel) return;
      cache.loading = false;
      cache.rows = [];
    });
  }
  function aboveNow() {
    try {
      var role = typeof authRole === "function" ? authRole() : "";
      return role === "Above Property" || role === "JR Corporate";
    } catch (e) { return false; }
  }
  function currentRows() {
    if (remoteOn()) return cache.rows || [];
    return demoRows;
  }
  function html(hotel, lang) {
    ensure(hotel);
    return htmlFor(currentRows(), { hotel: hotel, lang: lang, above: aboveNow(), canReset: canResetRow });
  }
  function resetFromBrief(userId) {
    lastError = "";
    if (typeof root.resetStaffPin === "function") root.resetStaffPin(String(userId || ""));
  }
  function fail(message) {
    lastError = message || "You can't reset this PIN.";
  }

  var api = {
    LIMITS: LIMITS,
    confirmation: confirmation,
    targetHotel: targetHotel,
    decide: decide,
    submitDemo: submitDemo,
    markReset: markReset,
    resetDemo: resetDemo,
    logEntries: logEntries,
    emailResetHook: emailResetHook,
    htmlFor: htmlFor,
    html: html,
    resetFromBrief: resetFromBrief,
    fail: fail,
    displayRole: displayRole
  };
  root.HHQPinReset = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  var css = document.createElement("style");
  css.textContent = "#dbPinReset{grid-column:1/-1}#dbPinReset ul{list-style:none;margin:8px 0 0;padding:0}#dbPinReset .db-miss{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid #e6e8ee}#dbPinReset small{display:block;color:#5c6570;font-weight:650}#dbPinReset .btn{min-height:44px}";
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
