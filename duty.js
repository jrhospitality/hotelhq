/* On duty / off duty.
   A published schedule_shifts row turns someone on when they open HotelHQ
   during that shift, and off 30 minutes after the shift ends. With no
   published shift, on duty lasts at most 16 hours. Demo mode keeps this on
   the device and does not subscribe to push. */
(function (root) {
  "use strict";

  var GRACE_MS = 30 * 60 * 1000;
  var MAX_MS = 16 * 60 * 60 * 1000;
  var ZONE = "America/Chicago";

  var COPY = {
    en: {
      title: "Duty",
      on: "On duty",
      off: "Off duty",
      onForShift: "On duty for your scheduled shift.",
      suggest: "Your scheduled shift has started. You're still off duty.",
      ended: "Your shift ended, you're now off duty.",
      stay: "Stay on duty",
      max: "You've been on duty for 16 hours, so HotelHQ switched you off.",
      always: "Always notify me, even off duty",
      roster: "On duty now",
      nobody: "No one else is on duty.",
      demo: "Demo mode shows this switch and does not send push notifications.",
      since: "Since",
      pushOff: "Off duty means no push. Turn on duty to be notified."
    },
    es: {
      title: "Turno",
      on: "En turno",
      off: "Fuera de turno",
      onForShift: "En turno según tu horario.",
      suggest: "Tu turno programado ya empezó. Sigues fuera de turno.",
      ended: "Tu turno terminó y ahora estás fuera de turno.",
      stay: "Seguir de turno",
      max: "Llevas 16 horas en turno, así que HotelHQ te pasó a fuera de turno.",
      always: "Avisarme siempre, aunque esté fuera de turno",
      roster: "En turno ahora",
      nobody: "Nadie más está en turno.",
      demo: "El modo demo muestra este interruptor y no envía notificaciones push.",
      since: "Desde",
      pushOff: "Fuera de turno no hay push. Ponte en turno para recibir avisos."
    }
  };

  function copy(lang) {
    return lang === "es" ? COPY.es : COPY.en;
  }

  function blank() {
    return {
      status: "off",
      onAt: null,
      offAt: null,
      offReason: null,
      stayOn: false,
      stayShiftEnd: null,
      alwaysNotify: false
    };
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function addDays(dateStr, days) {
    var p = String(dateStr).slice(0, 10).split("-");
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + days));
    return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate());
  }

  function offsetMinutes(instant) {
    var fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    var parts = {};
    fmt.formatToParts(instant).forEach(function (part) { parts[part.type] = part.value; });
    var wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
    return Math.round((wall - instant.getTime()) / 60000);
  }

  function wallToUtc(dateStr, timeStr) {
    var clock = String(timeStr || "00:00").split(":");
    var h = +clock[0] || 0;
    var m = +clock[1] || 0;
    var s = +clock[2] || 0;
    var p = String(dateStr).slice(0, 10).split("-");
    var guess = Date.UTC(+p[0], +p[1] - 1, +p[2], h, m, s);
    var off = offsetMinutes(new Date(guess));
    var utc = guess - off * 60000;
    var off2 = offsetMinutes(new Date(utc));
    if (off2 !== off) utc = guess - off2 * 60000;
    return new Date(utc);
  }

  function clockMinutes(timeStr) {
    var clock = String(timeStr || "").split(":");
    if (clock.length < 2) return null;
    return (+clock[0] || 0) * 60 + (+clock[1] || 0);
  }

  function windows(shifts) {
    return (shifts || []).filter(function (shift) {
      return shift && shift.published !== false && shift.date && shift.start && shift.end;
    }).map(function (shift) {
      if (shift.startAt && shift.endAt) {
        return { start: new Date(shift.startAt), end: new Date(shift.endAt) };
      }
      var start = wallToUtc(shift.date, shift.start);
      var endDate = shift.date;
      var startMin = clockMinutes(shift.start);
      var endMin = clockMinutes(shift.end);
      if (startMin != null && endMin != null && endMin <= startMin) endDate = addDays(shift.date, 1);
      return { start: start, end: wallToUtc(endDate, shift.end) };
    }).filter(function (win) {
      return !isNaN(win.start.getTime()) && !isNaN(win.end.getTime()) && win.end > win.start;
    });
  }

  function covering(wins, at) {
    var t = at instanceof Date ? at.getTime() : new Date(at).getTime();
    var hit = null;
    wins.forEach(function (win) {
      if (win.start.getTime() <= t && t < win.end.getTime()) {
        if (!hit || win.end > hit.end) hit = win;
      }
    });
    return hit;
  }

  function sameInstant(a, b) {
    if (!a || !b) return false;
    var left = new Date(a).getTime();
    var right = b instanceof Date ? b.getTime() : new Date(b).getTime();
    return !isNaN(left) && !isNaN(right) && Math.abs(left - right) < 1000;
  }

  function deadlineFor(row, wins, now) {
    var onAt = new Date(row.onAt);
    var cap = new Date(onAt.getTime() + MAX_MS);
    if (!wins.length) return { at: cap, reason: "max_hours", shiftEnd: null };
    var during = covering(wins, onAt);
    if (during && !(row.stayOn && sameInstant(row.stayShiftEnd, during.end))) {
      return { at: new Date(during.end.getTime() + GRACE_MS), reason: "shift_end", shiftEnd: during.end };
    }
    var current = covering(wins, now);
    if (current && !(row.stayOn && sameInstant(row.stayShiftEnd, current.end))) {
      return { at: new Date(current.end.getTime() + GRACE_MS), reason: "shift_end", shiftEnd: current.end };
    }
    return { at: cap, reason: "max_hours", shiftEnd: null };
  }

  function clone(row) {
    var next = blank();
    var src = row || {};
    next.status = src.status === "on" ? "on" : "off";
    next.onAt = src.onAt || null;
    next.offAt = src.offAt || null;
    next.offReason = src.offReason || null;
    next.stayOn = !!src.stayOn;
    next.stayShiftEnd = src.stayShiftEnd || null;
    next.alwaysNotify = !!src.alwaysNotify;
    return next;
  }

  function expire(row, shifts, now) {
    var next = clone(row);
    var when = now instanceof Date ? now : new Date(now);
    var notify = null;
    if (next.status === "on" && next.onAt) {
      var mark = deadlineFor(next, windows(shifts), when);
      if (when.getTime() >= mark.at.getTime()) {
        next.status = "off";
        next.offAt = mark.at.toISOString();
        next.offReason = mark.reason;
        next.stayOn = false;
        if (mark.reason === "shift_end") notify = "shift_end";
      }
    }
    return { row: next, notify: notify };
  }

  function openApp(row, shifts, now) {
    var when = now instanceof Date ? now : new Date(now);
    var expired = expire(row, shifts, when);
    var next = expired.row;
    var wins = windows(shifts);
    var current = covering(wins, when);
    var suggest = false;
    var turnedOn = false;
    if (current && next.status !== "on") {
      var offAt = next.offAt ? new Date(next.offAt).getTime() : NaN;
      var manual = next.offReason === "manual" && !isNaN(offAt) && current.start.getTime() <= offAt && offAt < current.end.getTime();
      if (manual) suggest = true;
      else {
        next = clone(next);
        next.status = "on";
        next.onAt = when.toISOString();
        next.offAt = null;
        next.offReason = null;
        next.stayOn = false;
        next.stayShiftEnd = null;
        turnedOn = true;
      }
    }
    return {
      row: next,
      notify: expired.notify,
      suggest: suggest,
      turnedOn: turnedOn,
      scheduledNow: !!current,
      hasSchedule: wins.length > 0
    };
  }

  function lastEnded(wins, now) {
    var t = now.getTime();
    var hit = null;
    wins.forEach(function (win) {
      if (win.end.getTime() <= t && (!hit || win.end > hit.end)) hit = win;
    });
    return hit;
  }

  function manualSet(row, shifts, now, status) {
    var when = now instanceof Date ? now : new Date(now);
    var next = clone(row);
    var wins = windows(shifts);
    if (status === "on") {
      var ended = lastEnded(wins, when);
      var inGrace = ended && when.getTime() < ended.end.getTime() + GRACE_MS;
      var past = ended && !covering(wins, when) && !inGrace;
      next.status = "on";
      next.onAt = when.toISOString();
      next.offAt = null;
      next.offReason = null;
      next.stayOn = !!past;
      next.stayShiftEnd = past ? ended.end.toISOString() : null;
    } else {
      next.status = "off";
      next.offAt = when.toISOString();
      next.offReason = "manual";
      next.stayOn = false;
    }
    return next;
  }

  function stay(row, shifts, now) {
    var when = now instanceof Date ? now : new Date(now);
    var next = clone(row);
    var ended = lastEnded(windows(shifts), when);
    next.status = "on";
    next.onAt = when.toISOString();
    next.offAt = null;
    next.offReason = null;
    next.stayOn = true;
    next.stayShiftEnd = ended ? ended.end.toISOString() : (row && row.stayShiftEnd) || null;
    return next;
  }

  function allowPush(person, duty, event) {
    if (event === "duty_shift_ended") return true;
    if (!person) return false;
    var row = duty || null;
    if (row && row.status === "on") return true;
    var role = String(person.role || "");
    if (row && (row.alwaysNotify || row.always_notify) && (role === "gm" || role === "agm")) return true;
    return false;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function roleLabel(role, lang) {
    var key = String(role || "");
    var map = {
      gm: ["GM", "GM"],
      agm: ["AGM", "AGM"],
      above_property: ["Above Property", "Sobre la propiedad"],
      front_desk: ["Front Desk", "Recepción"],
      hk_lead: ["Housekeeping", "Housekeeping"],
      housekeeper: ["Housekeeper", "Camarista"],
      maintenance: ["Maintenance", "Mantenimiento"],
      house_person: ["House Person", "House person"],
      laundry: ["Laundry", "Lavandería"],
      breakfast: ["Breakfast", "Desayuno"],
      shuttle_driver: ["Shuttle", "Shuttle"],
      bartender: ["Bartender", "Bar"],
      sales_manager: ["Sales", "Ventas"]
    };
    var pair = map[key];
    if (!pair) return key;
    return lang === "es" ? pair[1] : pair[0];
  }

  function clockLabel(iso, lang) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleTimeString(lang === "es" ? "es" : "en", {
        timeZone: ZONE,
        hour: "numeric",
        minute: "2-digit"
      });
    } catch (e) {
      return "";
    }
  }

  function homeHtml(view) {
    view = view || {};
    var lang = view.lang === "es" ? "es" : "en";
    var text = copy(lang);
    var on = view.status === "on";
    var lines = [];
    if (view.demo) lines.push(text.demo);
    if (on && view.scheduledNow) lines.push(text.onForShift);
    if (!on && view.suggest) lines.push(text.suggest);
    if (!on && view.offReason === "shift_end") lines.push(text.ended);
    if (!on && view.offReason === "max_hours") lines.push(text.max);
    if (!on && !view.suggest && view.offReason !== "shift_end" && view.offReason !== "max_hours") lines.push(text.pushOff);
    var stayBtn = !on && view.offReason === "shift_end"
      ? "<button type=\"button\" class=\"btn\" id=\"dutyStay\" onclick=\"HHQDuty.stay()\">" + esc(text.stay) + "</button>"
      : "";
    var always = view.canAlways
      ? "<label class=\"duty-always\"><input type=\"checkbox\" id=\"dutyAlways\"" + (view.alwaysNotify ? " checked" : "") + " onchange=\"HHQDuty.always(this.checked)\"> " + esc(text.always) + "</label>"
      : "";
    var roster = "";
    if (view.manager) {
      var people = view.roster || [];
      var items = people.length
        ? people.map(function (person) {
          var when = clockLabel(person.onAt, lang);
          return "<li><b>" + esc(person.name || "") + "</b> <small>" + esc(roleLabel(person.role, lang)) + (when ? " · " + esc(text.since) + " " + esc(when) : "") + "</small></li>";
        }).join("")
        : "<li><small>" + esc(text.nobody) + "</small></li>";
      roster = "<div class=\"duty-roster\"><b>" + esc(text.roster) + "</b><ul>" + items + "</ul></div>";
    }
    var note = view.iosNote ? "<p class=\"warn\">" + esc(view.iosNote) + "</p>" : "";
    return "<section class=\"card duty-card " + (on ? "on" : "off") + "\" id=\"dutyCard\"><h2>" + esc(text.title) + "</h2>"
      + "<button type=\"button\" class=\"btn duty-toggle\" id=\"dutyToggle\" aria-pressed=\"" + (on ? "true" : "false") + "\" onclick=\"HHQDuty.toggle()\">" + esc(on ? text.on : text.off) + "</button>"
      + stayBtn
      + lines.map(function (line) { return "<p>" + esc(line) + "</p>"; }).join("")
      + always + note + roster + "</section>";
  }

  var api = {
    GRACE_MS: GRACE_MS,
    MAX_MS: MAX_MS,
    ZONE: ZONE,
    copy: copy,
    blank: blank,
    windows: windows,
    expire: expire,
    openApp: openApp,
    manualSet: manualSet,
    stay: stay,
    allowPush: allowPush,
    homeHtml: homeHtml,
    wallToUtc: wallToUtc
  };
  root.HHQDuty = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var state = null;
  var stateKey = "";
  var roster = [];
  var started = false;
  var stayOnce = false;

  function lang() {
    return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
  }
  function live() {
    return typeof useRemote === "function" && !!useRemote() && root.sb;
  }
  function me() {
    try { return typeof meUser === "function" ? meUser() : null; } catch (e) { return null; }
  }
  function hotel() {
    return (typeof S !== "undefined" && S && S.hotel) || "";
  }
  function manager() {
    var role = "";
    try { role = typeof authRole === "function" ? authRole() : ""; } catch (e) { role = ""; }
    return role === "GM" || role === "AGM" || role === "Above Property";
  }
  function canAlways() {
    var role = "";
    try { role = typeof authRole === "function" ? authRole() : ""; } catch (e) { role = ""; }
    return role === "GM" || role === "AGM";
  }
  function publishedShift(shift) {
    if (!shift) return false;
    if (shift.published === false) return false;
    if (typeof shiftPublished === "function") return !!shiftPublished(shift);
    return shift.published !== false;
  }
  function localShifts() {
    var who = me();
    if (!who || typeof S === "undefined" || !S) return [];
    return (S.shifts || []).filter(function (shift) {
      if (!publishedShift(shift)) return false;
      var mine = (shift.uid && shift.uid === who.id) || (shift.who && shift.who === who.name);
      if (!mine) return false;
      if (shift.scope && hotel() && shift.scope !== hotel() && shift.scope !== "SHUTTLE") return false;
      return true;
    }).map(function (shift) {
      return { date: shift.date, start: shift.start, end: shift.end, published: true };
    });
  }
  function bag() {
    if (typeof S === "undefined" || !S) return blank();
    S.dutyByUser = S.dutyByUser || {};
    var who = me();
    var key = who && who.id ? who.id : "self";
    if (!S.dutyByUser[key]) S.dutyByUser[key] = blank();
    return S.dutyByUser[key];
  }
  function saveLocal(row) {
    var who = me();
    var key = who && who.id ? who.id : "self";
    if (typeof S === "undefined" || !S) return;
    S.dutyByUser = S.dutyByUser || {};
    S.dutyByUser[key] = row;
    if (typeof save === "function") save();
  }
  function fromServer(data) {
    data = data || {};
    return {
      status: data.status === "on" ? "on" : "off",
      onAt: data.on_at || null,
      offAt: data.off_at || null,
      offReason: data.off_reason || null,
      stayOn: !!data.stay_on,
      stayShiftEnd: data.stay_shift_end || null,
      alwaysNotify: !!data.always_notify,
      suggest: !!data.suggest,
      scheduledNow: !!data.scheduled_now,
      turnedOn: !!data.turned_on
    };
  }
  function viewOf(row, extra) {
    extra = extra || {};
    var scheduled = extra.scheduledNow;
    if (scheduled == null) scheduled = !!covering(windows(localShifts()), new Date());
    return {
      lang: lang(),
      status: row.status,
      offReason: row.offReason,
      suggest: !!extra.suggest,
      scheduledNow: !!scheduled && row.status === "on",
      demo: !live(),
      canAlways: canAlways(),
      alwaysNotify: !!row.alwaysNotify,
      manager: manager(),
      roster: roster,
      iosNote: iosNote()
    };
  }
  function iosNote() {
    try {
      if (typeof isIos === "function" && isIos() && typeof isStandalone === "function" && !isStandalone()) {
        return lang() === "es"
          ? "En iPhone, agrega este sitio a la pantalla de inicio. Las notificaciones push necesitan iOS 16.4 o posterior y la app instalada."
          : "On iPhone, add this site to the Home Screen first. Push notifications need iOS 16.4 or newer and the installed app.";
      }
    } catch (e) {}
    return "";
  }
  function localRoster(row) {
    if (!manager()) return [];
    var who = me();
    var list = [];
    if (row.status === "on" && who) {
      list.push({ name: who.name || "", role: who.role || "", onAt: row.onAt });
    }
    return list;
  }
  function paint(row, extra) {
    extra = extra || {};
    state = {
      status: row.status,
      onAt: row.onAt,
      offAt: row.offAt,
      offReason: row.offReason,
      stayOn: !!row.stayOn,
      stayShiftEnd: row.stayShiftEnd || null,
      alwaysNotify: !!row.alwaysNotify,
      suggest: extra.suggest != null ? !!extra.suggest : !!row.suggest,
      scheduledNow: extra.scheduledNow != null ? !!extra.scheduledNow : !!row.scheduledNow
    };
    if (!live()) roster = localRoster(state);
    if (typeof render === "function") render();
    if (extra.turnedOn) promptPush();
  }
  function promptPush() {
    if (!live() || typeof enableNotifications !== "function") return;
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") return;
    } catch (e) {}
    enableNotifications();
  }
  function applyLocal(op) {
    var result = op(bag(), localShifts(), new Date());
    var row = result.row || result;
    saveLocal(row);
    paint(row, result);
  }
  function refresh() {
    if (!me() || !hotel()) return;
    if (!live()) {
      applyLocal(openApp);
      return;
    }
    root.sb.rpc("sync_my_duty", { p_hotel: hotel() }).then(function (res) {
      if (!res || res.error || !res.data) {
        applyLocal(openApp);
        return;
      }
      var row = fromServer(res.data);
      paint(row, { suggest: row.suggest, scheduledNow: row.scheduledNow, turnedOn: row.turnedOn });
      if (manager()) loadRoster();
    }, function () { applyLocal(openApp); });
  }
  function loadRoster() {
    if (!live() || !manager()) return;
    root.sb.rpc("hotel_on_duty", { p_hotel: hotel() }).then(function (res) {
      if (!res || res.error) return;
      roster = (res.data || []).map(function (person) {
        return { name: person.display_name || "", role: person.role || "", onAt: person.on_at || null };
      });
      if (typeof render === "function") render();
    }, function () {});
  }
  function toggle() {
    var next = state && state.status === "on" ? "off" : "on";
    if (!live()) {
      applyLocal(function (row, shifts, now) {
        return { row: manualSet(row, shifts, now, next), suggest: false, turnedOn: next === "on" };
      });
      return;
    }
    root.sb.rpc("set_my_duty", { p_status: next, p_hotel: hotel(), p_always: null }).then(function (res) {
      if (!res || res.error || !res.data) return;
      var row = fromServer(res.data);
      paint(row, { suggest: row.suggest, scheduledNow: row.scheduledNow, turnedOn: next === "on" });
      if (manager()) loadRoster();
    }, function () {});
  }
  function stayOn() {
    stripStay();
    if (!live()) {
      applyLocal(function (row, shifts, now) { return { row: stay(row, shifts, now), suggest: false }; });
      return;
    }
    root.sb.rpc("stay_on_duty", { p_hotel: hotel() }).then(function (res) {
      if (!res || res.error || !res.data) return;
      paint(fromServer(res.data), { suggest: false, scheduledNow: false });
      if (manager()) loadRoster();
    }, function () {});
  }
  function always(on) {
    if (!canAlways()) return;
    var status = state && state.status === "on" ? "on" : "off";
    if (!live()) {
      var row = clone(bag());
      row.alwaysNotify = !!on;
      saveLocal(row);
      paint(row, {});
      return;
    }
    root.sb.rpc("set_my_duty", { p_status: status, p_hotel: hotel(), p_always: !!on }).then(function (res) {
      if (!res || res.error || !res.data) return;
      paint(fromServer(res.data), {});
    }, function () {});
  }
  function stripStay() {
    try {
      var url = new URL(location.href);
      if (!url.searchParams.has("duty")) return;
      url.searchParams.delete("duty");
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (e) {}
  }
  function consumeStay() {
    if (stayOnce || !me()) return;
    var flag = "";
    try { flag = new URLSearchParams(location.search).get("duty") || ""; } catch (e) { flag = ""; }
    if (flag !== "stay") return;
    stayOnce = true;
    stayOn();
  }
  api.toggle = toggle;
  api.stay = stayOn;
  api.always = always;
  api.refresh = refresh;
  function userKey() {
    var who = me();
    return who && who.id ? String(who.id) : "";
  }
  api.card = function () {
    if (!me() || (typeof S !== "undefined" && S.tab && S.tab !== "home")) return "";
    var key = userKey();
    if (key !== stateKey) {
      state = null;
      roster = [];
      stateKey = key;
    }
    var row = state || bag();
    return homeHtml(viewOf(row, { suggest: row.suggest, scheduledNow: row.scheduledNow }));
  };

  if (typeof V !== "undefined" && V.home && !V.home._duty) {
    var prevHome = V.home;
    V.home = function () {
      var html = "";
      try { html = api.card(); } catch (e) { html = ""; }
      return html + prevHome.apply(this, arguments);
    };
    V.home._duty = true;
  }
  if (typeof render === "function") {
    var prevRender = render;
    root.render = function () {
      var out = prevRender.apply(this, arguments);
      try {
        if (me()) {
          var key = userKey();
          if (!started) {
            started = true;
            stateKey = key;
            refresh();
            setInterval(refresh, 5 * 60 * 1000);
          } else if (key && key !== stateKey) {
            state = null;
            roster = [];
            stateKey = key;
            refresh();
          }
        }
        consumeStay();
      } catch (e2) {}
      return out;
    };
  }
  var css = document.createElement("style");
  css.textContent = "#dutyCard{border:2px solid #14365d}#dutyCard.on{background:#e7f6ee}#dutyCard.off{background:#f4f6f8}#dutyCard h2{margin:0 0 8px}#dutyCard .duty-toggle{width:100%;min-height:56px;font-size:20px;font-weight:800}#dutyCard .duty-always{display:flex;gap:8px;align-items:center;margin-top:8px}#dutyCard .duty-roster ul{margin:6px 0 0;padding-left:18px}#dutyCard .duty-roster li{margin:4px 0}";
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
