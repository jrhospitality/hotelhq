/* Golden Valley schedule builder. Phase 1 only: shifts for the
   Saturday-Friday week, compared with the forecast-flexed hours.
   Later phases are described in the pull request. Hampton and
   SpringHill stay on the existing schedule screen. */
(function (root) {
  "use strict";
  if (typeof document === "undefined") return;

  var HOTEL = "MSPWE";
  var POSITIONS = ["Front Desk", "HK Lead", "Housekeeper", "Breakfast Attendant", "House Person", "Laundry Attendant", "Maintenance"];

  function tx(en, es) {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? es : en; } catch (e) { return en; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function role() {
    try { return typeof authRole === "function" ? authRole() : ""; } catch (e) { return ""; }
  }
  function canBuild() {
    var who = role();
    return typeof S !== "undefined" && S.hotel === HOTEL && (who === "GM" || who === "AGM" || who === "Above Property");
  }
  function dates() {
    if (typeof weekDates !== "function" || typeof ymd !== "function") return [];
    return weekDates(S.wk || 0).map(ymd);
  }
  function mine() {
    return (S.shifts || []).filter(function (shift) { return shift && shift.scope === HOTEL && shift.origin === "hotelhq"; });
  }
  function weekShifts(list) {
    var days = dates();
    return (list || mine()).filter(function (shift) { return days.indexOf(shift.date) >= 0; });
  }
  function published() {
    var days = dates();
    if (!days.length) return false;
    return !!((S.pub || {})[HOTEL + "|" + days[0]]);
  }
  function people(pos) {
    if (typeof schedPeople === "function") return schedPeople(pos).filter(function (person) { return person.hotel === HOTEL && person.active !== false; });
    return [];
  }
  function hours(start, end) {
    if (typeof shHrs === "function") return shHrs(start, end);
    return 0;
  }
  function add(pos, uid, date, start, end) {
    if (!canBuild()) return;
    var person = (typeof USERS !== "undefined" ? USERS : []).filter(function (user) { return user.id === uid && user.hotel === HOTEL; })[0];
    if (!person || dates().indexOf(date) < 0 || hours(start, end) <= 0) return;
    S.shifts = S.shifts || [];
    S.shifts.push({ id: (typeof sid === "function" ? sid() : "hq" + Date.now()), scope: HOTEL, pos: pos, who: person.name, uid: person.id, date: date, start: start, end: end, origin: "hotelhq" });
    afterEdit();
  }
  function remove(id) {
    if (!canBuild()) return;
    S.shifts = (S.shifts || []).filter(function (shift) { return !(shift.origin === "hotelhq" && shift.id === id); });
    afterEdit();
  }
  function copyWeek() {
    if (!canBuild()) return;
    var days = dates();
    var prev = (typeof weekDates === "function" ? weekDates((S.wk || 0) - 1) : []).map(function (day) { return ymd(day); });
    var map = {};
    prev.forEach(function (day, i) { map[day] = days[i]; });
    var added = 0;
    (S.shifts || []).filter(function (shift) { return shift.origin === "hotelhq" && shift.scope === HOTEL && map[shift.date]; }).forEach(function (shift) {
      var date = map[shift.date];
      var exists = (S.shifts || []).some(function (other) {
        return other.origin === "hotelhq" && other.uid === shift.uid && other.pos === shift.pos && other.date === date && other.start === shift.start && other.end === shift.end;
      });
      if (exists) return;
      S.shifts.push({ id: (typeof sid === "function" ? sid() : "hq" + Date.now() + added), scope: HOTEL, pos: shift.pos, who: shift.who, uid: shift.uid, date: date, start: shift.start, end: shift.end, origin: "hotelhq" });
      added += 1;
    });
    afterEdit();
  }
  function afterEdit() {
    save();
    if (published()) notifyPublished(true);
    render();
  }
  function notifyPublished(changed) {
    var days = dates();
    var range = (days[0] || "") + "–" + (days[6] || "");
    var title = changed ? tx("Schedule changed", "Horario cambiado") : tx("Schedule published", "Horario publicado");
    var body = changed
      ? tx("Golden Valley schedule for " + range + " changed.", "El horario de Golden Valley del " + range + " cambió.")
      : tx("Golden Valley schedule for " + range + " is published.", "El horario de Golden Valley del " + range + " está publicado.");
    var roles = [];
    var ids = [];
    weekShifts().forEach(function (shift) {
      if (shift.uid && ids.indexOf(shift.uid) < 0) ids.push(shift.uid);
      var person = (typeof USERS !== "undefined" ? USERS : []).filter(function (user) { return user.id === shift.uid; })[0];
      if (person && roles.indexOf(person.role) < 0) roles.push(person.role);
    });
    if (typeof careAlert === "function") careAlert(title, body, { roles: roles, hotel: HOTEL, kind: "schedule_published" });
    try {
      if (typeof useRemote === "function" && useRemote() && root.sb) {
        root.sb.from("notifications").insert({
          event: "schedule_published",
          hotel_id: HOTEL,
          payload: { week: range, changed: !!changed, user_ids: ids },
          pending_action: "initial",
          status: "pending",
          requires_ack: false
        }).then(function () {}, function () {});
      }
    } catch (e) {}
  }
  function publish() {
    if (!canBuild()) return;
    var days = dates();
    if (!days.length) return;
    S.pub = S.pub || {};
    S.pub[HOTEL + "|" + days[0]] = 1;
    save();
    notifyPublished(false);
    render();
  }
  function budgetHtml() {
    if (!root.HHQLaborPlan || !HHQLaborPlan.budgetCard) return "";
    return HHQLaborPlan.budgetCard(dates());
  }
  function pager() {
    var days = dates();
    var label = days.length ? days[0] + " – " + days[6] : "";
    return "<div class=\"row\"><button type=\"button\" class=\"btn2\" onclick=\"HHQSched.week(-1)\">" + esc(tx("Previous week", "Semana anterior")) + "</button><b>" + esc(label) + "</b><button type=\"button\" class=\"btn2\" onclick=\"HHQSched.week(1)\">" + esc(tx("Next week", "Semana siguiente")) + "</button></div>";
  }
  function builder() {
    var days = dates();
    var on = published();
    var rows = POSITIONS.map(function (pos) {
      var staff = people(pos);
      var options = staff.map(function (person) { return "<option value=\"" + esc(person.id) + "\">" + esc(person.name) + "</option>"; }).join("");
      if (!options) options = "<option value=\"\">" + esc(tx("No staff in this position", "Nadie en este puesto")) + "</option>";
      var minePos = weekShifts().filter(function (shift) { return shift.pos === pos; });
      var total = 0;
      minePos.forEach(function (shift) { total += hours(shift.start, shift.end); });
      var list = minePos.map(function (shift) {
        return "<li><span class=\"raw\">" + esc(shift.date) + " " + esc(shift.start) + "–" + esc(shift.end) + " · " + esc(shift.who) + " · " + esc(String(Math.round(hours(shift.start, shift.end) * 100) / 100)) + "</span> <button type=\"button\" onclick=\"HHQSched.remove('" + esc(shift.id) + "')\">" + esc(tx("Remove", "Quitar")) + "</button></li>";
      }).join("");
      return "<section class=\"card\" data-pos=\"" + esc(pos) + "\"><h3>" + esc(pos) + "</h3><p>" + esc(tx("Scheduled this week: " + (Math.round(total * 100) / 100) + " hours", "Programadas esta semana: " + (Math.round(total * 100) / 100) + " horas")) + "</p><ul>" + (list || "<li>" + esc(tx("No HotelHQ shifts yet.", "Aún no hay turnos de HotelHQ.")) + "</li>") + "</ul><div class=\"row\"><select id=\"hqWho-" + esc(pos) + "\">" + options + "</select><select id=\"hqDay-" + esc(pos) + "\">" + days.map(function (day) { return "<option value=\"" + esc(day) + "\">" + esc(day) + "</option>"; }).join("") + "</select><input id=\"hqStart-" + esc(pos) + "\" value=\"07:00\" aria-label=\"start\"><input id=\"hqEnd-" + esc(pos) + "\" value=\"15:00\" aria-label=\"end\"><button type=\"button\" class=\"btn\" onclick=\"HHQSched.add('" + esc(pos) + "')\">" + esc(tx("Add shift", "Agregar turno")) + "</button></div></section>";
    }).join("");
    return "<div class=\"raw\" id=\"hqSched\"><h2>" + esc(tx("Schedule to these hours", "Programa a estas horas")) + "</h2>" + pager() + "<p>" + esc(tx(on ? "Published. Staff can see only their own shifts." : "Draft. Publish when the week is ready.", on ? "Publicado. Cada persona ve solo sus turnos." : "Borrador. Publica cuando la semana esté lista.")) + "</p><p>" + esc(tx("Imported Hotel Effectiveness hours are used only until a HotelHQ schedule exists for this week.", "Las horas importadas de Hotel Effectiveness se usan solo hasta que exista un horario de HotelHQ para esta semana.")) + "</p>" + budgetHtml() + "<div class=\"row\"><button type=\"button\" class=\"btn2\" onclick=\"HHQSched.copy()\">" + esc(tx("Copy last week", "Copiar la semana pasada")) + "</button><button type=\"button\" class=\"btn\" onclick=\"HHQSched.publish()\">" + esc(tx("Publish week", "Publicar semana")) + "</button></div>" + rows + "</div>";
  }
  function staffPage() {
    var me = null;
    try { me = typeof meUser === "function" ? meUser() : null; } catch (e) { me = null; }
    if (!published()) return "<div class=\"card\" id=\"hqMine\"><h2>" + esc(tx("My schedule", "Mi horario")) + "</h2><p>" + esc(tx("No published shifts this week.", "No hay turnos publicados esta semana.")) + "</p></div>";
    var rows = weekShifts().filter(function (shift) { return me && (shift.uid === me.id || shift.who === me.name); });
    var list = rows.map(function (shift) {
      return "<li class=\"raw\">" + esc(shift.date) + " · " + esc(shift.pos) + " · " + esc(shift.start) + "–" + esc(shift.end) + " · " + esc(String(Math.round(hours(shift.start, shift.end) * 100) / 100)) + " " + esc(tx("hours", "horas")) + "</li>";
    }).join("");
    return "<div class=\"raw\" id=\"hqMine\"><h2>" + esc(tx("My schedule", "Mi horario")) + "</h2><p>" + esc(tx("Published shifts only.", "Solo turnos publicados.")) + "</p><ul>" + (list || "<li>" + esc(tx("No published shifts this week.", "No hay turnos publicados esta semana.")) + "</li>") + "</ul></div>";
  }
  root.HHQSched = {
    add: function (pos) {
      var who = document.getElementById("hqWho-" + pos);
      var day = document.getElementById("hqDay-" + pos);
      var start = document.getElementById("hqStart-" + pos);
      var end = document.getElementById("hqEnd-" + pos);
      if (!who || !day || !start || !end) return;
      add(pos, who.value, day.value, start.value, end.value);
    },
    remove: remove,
    copy: copyWeek,
    publish: publish,
    week: function (n) {
      if (typeof setWeek === "function") { setWeek(n); return; }
      S.wk = (S.wk || 0) + n;
      if (typeof render === "function") render();
    },
    page: function () { return canBuild() ? builder() : staffPage(); }
  };
  if (typeof V !== "undefined" && V.sched && !V.sched._hq) {
    var prev = V.sched;
    V.sched = function () {
      try {
        if (typeof S !== "undefined" && S.hotel === HOTEL && !S.hqGrid) return root.HHQSched.page();
      } catch (e) {}
      return prev.apply(this, arguments);
    };
    V.sched._hq = true;
  }
  var css = document.createElement("style");
  css.textContent = "#hqSched .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#hqSched input{max-width:110px}";
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
