/* Daily briefing for the GM or AGM at their own hotel.
   Every number comes from a source that already exists. A missing source is omitted. */
(function (root) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function canJumpWo() {
    try {
      if (root.HHQHome && HHQHome.liveCanOpenTab) return HHQHome.liveCanOpenTab("wo");
    } catch (e) {}
    return false;
  }
  function woOnclick() {
    try {
      if (root.HHQHome && HHQHome.issuesOnclick) return root.HHQHome.issuesOnclick({ tab: "wo" });
    } catch (e) {}
    return "hhqOpenIssues({tab:'wo'})";
  }
  function woWrap(inner, klass, labelEn, labelEs) {
    var label = L(labelEn || "Work orders", labelEs || "Órdenes de trabajo");
    if (!canJumpWo()) return "<div class=\"" + klass + "\">" + inner + "</div>";
    return "<button type=\"button\" class=\"" + klass + " db-wo-go\" onclick=\"" + woOnclick() + "\" aria-label=\"" + esc(label) + "\">" + inner + "</button>";
  }
  function canJumpRooms() {
    try {
      if (root.HHQHome && HHQHome.liveCanOpenTab) return HHQHome.liveCanOpenTab("rooms");
    } catch (e) {}
    return false;
  }
  function roomsOnclick() {
    try {
      if (root.HHQHome && HHQHome.roomsOnclick) return root.HHQHome.roomsOnclick({ tab: "rooms", filter: "ooo" });
    } catch (e) {}
    return "hhqOpenRooms({tab:'rooms',filter:'ooo'})";
  }
  function oooWrap(inner, klass) {
    var label = L("Out of order", "Fuera de servicio");
    if (!canJumpRooms()) return "<div class=\"" + klass + "\">" + inner + "</div>";
    return "<button type=\"button\" class=\"" + klass + " db-wo-go\" onclick=\"" + roomsOnclick() + "\" aria-label=\"" + esc(label) + "\">" + inner + "</button>";
  }

  function sections(input) {
    input = input || {};
    var out = [];
    if (input.occ != null && input.occ !== "") {
      var occ = String(input.occ);
      var occLabelEn = input.occSource === "forecast" ? "Occupancy forecast" : "Occupancy";
      var occLabelEs = input.occSource === "forecast" ? "Pronóstico de ocupación" : "Ocupación";
      out.push({ id: "occ", en: occLabelEn, es: occLabelEs, value: occ.indexOf("%") >= 0 ? occ : occ + "%" });
    }
    if (input.forecast != null && input.forecast !== "") {
      var fcVal = String(input.forecast);
      out.push({ id: "forecast", en: "Occupancy forecast", es: "Pronóstico de ocupación", value: fcVal.indexOf("%") >= 0 ? fcVal : fcVal + "%" });
    }
    function moveValue(expected, remaining) {
      if (expected == null || expected === "") return remaining == null || remaining === "" ? "" : String(remaining);
      if (remaining == null || remaining === "") return String(expected);
      return String(remaining) + " of " + String(expected);
    }
    var travel = [];
    if (input.arrivals != null && input.arrivals !== "") travel.push({ en: "Arrivals", es: "Llegadas", value: moveValue(input.arrivals, input.arrivalsRemaining) });
    if (input.departures != null && input.departures !== "") travel.push({ en: "Departures", es: "Salidas", value: moveValue(input.departures, input.departuresRemaining) });
    if (travel.length) out.push({ id: "travel", en: "Arrivals and departures", es: "Llegadas y salidas", rows: travel });
    if (input.ooo != null && input.ooo !== "") {
      var oooVal = String(input.ooo);
      if (input.oos != null && input.oos !== "" && Number(input.oos) > 0) {
        oooVal = String(input.ooo) + " OOO · " + String(input.oos) + " OOS";
      }
      out.push({
        id: "ooo",
        en: "Out of order",
        es: "Fuera de servicio",
        value: oooVal,
        note: input.oooNote || ""
      });
    }
    if (input.laborActual != null && input.laborActual !== "" && input.laborPlan != null && input.laborPlan !== "") {
      out.push({
        id: "labor",
        en: "Labor actual vs plan",
        es: "Labor real contra el plan",
        actual: String(input.laborActual),
        plan: String(input.laborPlan)
      });
    }
    if (input.openWo != null && input.openWo !== "") {
      out.push({
        id: "wo",
        en: "Work orders",
        es: "Órdenes de trabajo",
        open: String(input.openWo),
        overdue: input.overdueWo == null || input.overdueWo === "" ? null : String(input.overdueWo)
      });
    }
    if (input.meetings && input.meetings.length) out.push({ id: "meet", en: "Meeting rooms today", es: "Salones de hoy", items: input.meetings.slice() });
    if (input.leads && input.leads.length) out.push({ id: "leads", en: "Sales leads", es: "Prospectos", items: input.leads.slice() });
    if (input.alerts && input.alerts.length) out.push({ id: "alerts", en: "Urgent alerts", es: "Alertas urgentes", items: input.alerts.slice() });
    return out;
  }

  function fold() {
    var lib = root.HHQAckFold;
    if (!lib && typeof require === "function") {
      try { lib = require("./ack-fold.js"); } catch (e) { lib = null; }
    }
    return lib;
  }
  function demoMissed() {
    return [{
      assignmentId: "demo",
      person: "Jordan Lee (EX)",
      checklistEn: "Front Desk Shift Success List - PM",
      checklistEs: "Lista de éxito del turno de recepción - PM",
      dueLabel: "11:00 PM"
    }];
  }
  function demoAckedSample() {
    var at = "2026-11-30T15:15:00Z";
    try {
      var lib = fold();
      if (lib && lib.chicagoYmd) {
        at = lib.chicagoYmd(new Date()) + "T09:15:00";
        var start = lib.chicagoDayStartIso(new Date());
        var mid = new Date(new Date(start).getTime() + (9 * 60 + 15) * 60 * 1000);
        if (!isNaN(mid.getTime())) at = mid.toISOString();
      }
    } catch (e) {}
    return {
      assignmentId: "demo-acked",
      person: "Sam Reyes (EX)",
      checklistEn: "Front Desk Shift Success List - AM",
      checklistEs: "Lista de éxito del turno de recepción - AM",
      dueLabel: "3:00 PM",
      ack: { by: "Avery Cole (EX)", at: at }
    };
  }
  function withoutAcknowledged(rows, acked) {
    var lib = fold();
    if (lib && lib.split) return lib.split(rows, acked).open;
    var done = acked || {};
    return (rows || []).filter(function (row) {
      if (!row) return false;
      if (row.ack || row.acknowledgedAt || row.acknowledged_at) return false;
      return !done[String(row.assignmentId)];
    });
  }
  function missedLine(row, lang, withButton) {
    var es = lang === "es";
    var title = es ? (row.checklistEs || row.checklistEn) : row.checklistEn;
    var html = '<span><b>' + esc(row.person) + "</b> · " + esc(title) +
      "<small>" + esc((es ? "Vence " : "Due ") + (row.dueLabel || "")) + "</small></span>";
    if (withButton) {
      html += '<button type="button" class="btn2" data-id="' + esc(row.assignmentId) + '" onclick="HHQBrief.ackMiss(this.getAttribute(\'data-id\'))">' +
        esc(es ? "Enterado" : "Acknowledge") + "</button>";
    }
    return html;
  }
  function missedHtml(rows, lang, acked) {
    if (!rows || !rows.length) return "";
    var es = lang === "es";
    var lib = fold();
    var split = lib && lib.split ? lib.split(rows, acked) : { open: withoutAcknowledged(rows, acked), done: [] };
    if (!split.done.length && !split.open.length) return "";
    var openLines = split.open.map(function (row) {
      return '<li class="db-miss">' + missedLine(row, lang, true) + "</li>";
    }).join("");
    var doneHtml = "";
    if (split.done.length && lib && lib.compactRow) {
      doneHtml = lib.group(split.done.map(function (row) {
        var title = row.person || (es ? (row.checklistEs || row.checklistEn) : row.checklistEn) || "";
        return lib.compactRow({
          id: row.assignmentId,
          icon: "✓",
          title: title,
          ack: lib.ackOf(row, acked),
          fullHtml: missedLine(row, lang, false),
          undo: "HHQBrief.undoMiss(this.getAttribute('data-id'))",
          lang: lang
        });
      }).join(""), split.done.length, lang, "brief-missed");
    }
    var list = openLines ? "<ul>" + openLines + "</ul>" : "";
    return '<section class="card db-sec" id="dbMissed"><h3>' + esc(es ? "Listas no terminadas" : "Missed checklists") + "</h3>" + list + doneHtml + "</section>";
  }

  function aliasBriefRole(role) {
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
  function showHomeBrief(input) {
    input = input || {};
    if (input.portfolio) return false;
    var auth = aliasBriefRole(input.authRole);
    var surface = aliasBriefRole(input.surfaceRole);
    if (auth === "GM" || auth === "AGM") return true;
    return auth === "Above Property" && (surface === "GM" || surface === "AGM");
  }
  function weatherSection(hotel, opts) {
    opts = opts || {};
    var lang = opts.lang === "es" ? "es" : "en";
    var es = lang === "es";
    var title = es ? "Clima" : "Weather";
    var W = root.FdWeather;
    var body = "";
    if (W && W.briefingHtml) {
      body = W.briefingHtml(hotel, {
        lang: lang,
        demo: !!opts.demo,
        sample: opts.sample || "",
        manual: opts.manual || ""
      });
    } else if (opts.demo && opts.sample) {
      body = '<div class="raw">' + esc(opts.sample) + "</div>";
    } else {
      body = '<p class="hhq-stale-note">' + esc(es ? "Cargando el clima." : "Loading weather.") + "</p>";
    }
    var source = "";
    if (W && W.HOTEL === hotel) source = es ? "Fuente: Servicio Meteorológico Nacional" : "Source: National Weather Service";
    else if (opts.manual) source = es ? "Fuente: Entrada del GM" : "Source: GM entry";
    else if (hotel && hotel !== "MSPWE") source = es ? "Fuente: El pronóstico está activo para Golden Valley. Este hotel todavía no." : "Source: Weather feed is on for Golden Valley. This hotel is not on it yet.";
    var src = source ? '<div class="brsrc">' + esc(source) + "</div>" : "";
    return '<section class="card db-sec" id="dbWeather"><h3>' + esc(title) + "</h3>" + body + src + "</section>";
  }
  function surveyDateLabel(value, lang) {
    var raw = String(value || "");
    var day = raw.slice(0, 10);
    var stamp = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      var p = day.split("-").map(Number);
      stamp = new Date(Date.UTC(p[0], p[1] - 1, p[2], 18, 0, 0));
    } else if (raw) {
      stamp = new Date(raw);
    }
    if (!stamp || isNaN(stamp.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(lang === "es" ? "es" : "en-US", {
        timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric"
      }).format(stamp);
    } catch (e) { return day; }
  }
  function surveyDept(code, lang) {
    var key = String(code || "").toLowerCase();
    if (key === "housekeeping") return lang === "es" ? "Limpieza" : "Housekeeping";
    if (key === "maintenance") return lang === "es" ? "Mantenimiento" : "Maintenance";
    return String(code || "");
  }
  function surveyArea(value) {
    return String(value || "").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); });
  }
  function surveySummary(row, lang) {
    row = row || {};
    if (lang === "es") return row.summary_es || row.summaryEs || row.summary_en || row.summaryEn || "";
    return row.summary_en || row.summaryEn || row.summary_es || row.summaryEs || "";
  }
  function surveyHtml(rows, lang, errors) {
    lang = lang === "es" ? "es" : "en";
    rows = (rows || []).filter(Boolean);
    if (!rows.length) return "";
    errors = errors || {};
    var es = lang === "es";
    var items = rows.map(function (row) {
      var id = String(row.id == null ? "" : row.id);
      var area = row.public_area == null ? "" : String(row.public_area).trim();
      var hint = row.room_hint == null ? "" : String(row.room_hint).trim();
      var when = surveyDateLabel(row.review_date || row.reviewDate, lang);
      var chips = '<div class="db-survey-top"><span class="pill OC">' + esc(row.category || "") + "</span>";
      if (row.department) chips += '<span class="pill">' + esc(surveyDept(row.department, lang)) + "</span>";
      if (row.example) chips += '<span class="pill OD">' + esc(es ? "EJEMPLO" : "EXAMPLE") + "</span>";
      chips += "</div>";
      var date = when ? '<p class="db-survey-date">' + esc((es ? "Encuesta " : "Survey ") + when) + "</p>" : "";
      var summary = '<div class="raw">' + esc(surveySummary(row, lang)) + "</div>";
      var hintHtml = hint
        ? '<p class="db-survey-hint">' + esc(es
          ? "El comentario menciona la habitación " + hint + ". Confírmala antes de usarla."
          : "The comment mentions room " + hint + ". Confirm before using it.") + "</p>"
        : "";
      var maybe = row.maybe_resolved
        ? '<p class="db-survey-maybe">' + esc(es ? "Puede que se haya atendido durante la estadía." : "May have been handled during the stay.") + "</p>"
        : "";
      var err = errors[id] ? '<p class="db-survey-err" role="alert">' + esc(errors[id]) + "</p>" : "";
      var controls = area
        ? '<button type="button" class="btn" data-id="' + esc(id) + '" onclick="HHQBrief.surveyArea(this.getAttribute(\'data-id\'))">' +
          esc((es ? "Crear ticket para " : "Create ticket for ") + surveyArea(area)) + "</button>"
        : '<div class="db-survey-acts"><input id="dbSurveyRoom-' + esc(id) + '" inputmode="numeric" maxlength="4" autocomplete="off" spellcheck="false" aria-label="' +
          esc(es ? "Habitación" : "Room") + '" placeholder="' + esc(es ? "Habitación" : "Room") + '">' +
          '<button type="button" class="btn" data-id="' + esc(id) + '" onclick="HHQBrief.surveyRoom(this.getAttribute(\'data-id\'))">' +
          esc(es ? "Crear orden de trabajo" : "Create work order") + "</button></div>";
      var dismiss = '<button type="button" class="db-survey-dismiss" data-id="' + esc(id) + '" onclick="HHQBrief.surveyDismiss(this.getAttribute(\'data-id\'))">' +
        esc(es ? "Descartar" : "Dismiss") + "</button>";
      return '<li class="db-survey" data-id="' + esc(id) + '">' + chips + date + summary + hintHtml + maybe + err + controls + dismiss + "</li>";
    }).join("");
    return '<section class="card db-sec" id="dbSurvey"><h3>' + esc(es ? "Encuesta de huésped: busca la habitación" : "Guest survey: look up the room") + "</h3><ul>" + items + "</ul></section>";
  }
  function demoSurveyItems() {
    return [
      {
        id: "demo-room",
        review_date: "2026-12-01",
        department: "maintenance",
        category: "Toilet",
        priority: "High",
        summary_en: "EXAMPLE: toilet needs a look",
        summary_es: "EJEMPLO: el inodoro necesita revisión",
        public_area: null,
        room_hint: "101",
        maybe_resolved: false,
        example: true
      },
      {
        id: "demo-area",
        review_date: "2026-12-02",
        department: "housekeeping",
        category: "Cleanliness",
        priority: "Medium",
        summary_en: "EXAMPLE: pool area needs a look",
        summary_es: "EJEMPLO: el área de la alberca necesita revisión",
        public_area: "pool",
        room_hint: "",
        maybe_resolved: true,
        example: true
      }
    ];
  }
  var demoAckState = { extra: {}, cleared: {} };
  function stampDemo(rows) {
    return (rows || []).map(function (row) {
      if (!row) return row;
      var id = String(row.assignmentId);
      if (demoAckState.cleared[id]) {
        var copy = Object.assign({}, row);
        delete copy.ack;
        return copy;
      }
      if (demoAckState.extra[id]) return Object.assign({}, row, { ack: demoAckState.extra[id] });
      return row;
    });
  }
  function ackDemo(id, who, at) {
    var key = String(id || "");
    if (!key) return false;
    delete demoAckState.cleared[key];
    demoAckState.extra[key] = { by: who || "", at: at || new Date().toISOString() };
    return true;
  }
  function undoDemo(id) {
    var key = String(id || "");
    if (!key) return false;
    demoAckState.cleared[key] = true;
    delete demoAckState.extra[key];
    return true;
  }
  function resetDemoAcks() {
    demoAckState.extra = {};
    demoAckState.cleared = {};
  }

  function briefHomeHtml(opts) {
    opts = opts || {};
    if (!opts.show) return "";
    var es = opts.lang === "es";
    var title = es ? "Resumen diario" : "Daily Briefing";
    var full = '<button type="button" onclick="go(\'dbrief\')">' + esc(es ? "Resumen completo" : "Full briefing") + "</button>";
    var missed = opts.missed || "";
    var survey = opts.survey || "";
    var closed = opts.closed || "";
    var reviews = opts.reviews || "";
    var weather = opts.weather || "";
    var pins = opts.pins || "";
    if (opts.collapsed) {
      var show = '<button type="button" class="hhq-brief-bar" onclick="HHQBriefToggle()"><b>' + esc(title) + '</b><span>' + esc(es ? "Mostrar" : "Show") + "</span></button>";
      return '<section class="hhq-brief" id="hhqBrief"><div class="hhq-brief-hd">' + show + full + "</div>" + pins + missed + survey + closed + reviews + "</section>";
    }
    var bar = '<div class="hhq-brief-hd"><h3>' + esc(title) + '</h3><button type="button" onclick="HHQBriefToggle()">' + esc(es ? "Ocultar" : "Collapse") + "</button>" + full + "</div>";
    return '<section class="hhq-brief" id="hhqBrief">' + bar + (opts.grid || "") + weather + pins + missed + survey + closed + reviews + "</section>";
  }

  var api = {
    sections: sections,
    demoMissed: demoMissed,
    demoAckedSample: demoAckedSample,
    stampDemo: stampDemo,
    ackDemo: ackDemo,
    undoDemo: undoDemo,
    resetDemoAcks: resetDemoAcks,
    withoutAcknowledged: withoutAcknowledged,
    missedHtml: missedHtml,
    surveyHtml: surveyHtml,
    demoSurveyItems: demoSurveyItems,
    showHomeBrief: showHomeBrief,
    briefHomeHtml: briefHomeHtml,
    weatherSection: weatherSection
  };
  root.HHQBrief = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function L(en, es) { return (typeof LANG !== "undefined" && LANG === "es") ? es : en; }
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function hotelOf() {
    try {
      var u = meUser();
      if (u && u.hotel) return u.hotel;
      var role = "";
      try { role = authRole(); } catch (e2) { role = u && u.role; }
      if ((role === "Above Property" || role === "JR Corporate") && typeof S !== "undefined" && S.hotel) return S.hotel;
    } catch (e) {}
    return "";
  }
  function allowed() {
    var role = "";
    try { role = authRole(); } catch (e) { role = ""; }
    return role === "GM" || role === "AGM" || role === "Above Property" || role === "JR Corporate";
  }
  function bag(hotel) {
    try { return (S.h && S.h[hotel]) || {}; } catch (e) { return {}; }
  }
  function hours(rows, key) {
    if (!rows || !rows.length) return null;
    var sum = 0;
    var any = false;
    rows.forEach(function (row) {
      var n = num(row && row[key]);
      if (n == null) return;
      any = true;
      sum += n;
    });
    if (!any) return null;
    return Math.round(sum * 10) / 10;
  }
  function gather(hotel) {
    var data = bag(hotel);
    var fc = (data.fc && data.fc[0]) || {};
    var Fpre = root.FeedFreshness;
    var live = Fpre && Fpre.occupancyOf ? Fpre.occupancyOf(hotel) : null;
    var picked = Fpre && Fpre.pickDisplayOccupancy
      ? Fpre.pickDisplayOccupancy(live, fc, {
          stale: Fpre.isStaleFor && Fpre.isStaleFor("hotelkey_live", hotel),
          demo: Fpre.demoNow && Fpre.demoNow()
        })
      : (live && live.occ != null ? live : null);
    var occ = picked && picked.occ != null ? ((Fpre && Fpre.formatOccPct && Fpre.formatOccPct(picked.occ)) || picked.occ) : null;
    var arrivals = picked && picked.arrivals != null ? picked.arrivals : (fc.arr != null && fc.arr !== "" && Fpre && Fpre.demoNow && Fpre.demoNow() ? fc.arr : null);
    var arrivalsRemaining = picked && picked.arrivalsRemaining != null ? picked.arrivalsRemaining : null;
    var departures = picked && picked.departures != null ? picked.departures : (fc.dep != null && fc.dep !== "" && Fpre && Fpre.demoNow && Fpre.demoNow() ? fc.dep : (fc.departures != null && fc.departures !== "" && Fpre && Fpre.demoNow && Fpre.demoNow() ? fc.departures : null));
    var departuresRemaining = picked && picked.departuresRemaining != null ? picked.departuresRemaining : null;
    var openWo = null;
    var overdueWo = null;
    if (Array.isArray(data.wo)) {
      var today = "";
      try { today = typeof ld === "function" ? ld() : ""; } catch (e) { today = ""; }
      openWo = data.wo.filter(function (w) { return w && w.s !== "Done"; }).length;
      overdueWo = data.wo.filter(function (w) {
        if (!w || w.s === "Done") return false;
        if (w.od || w.overdue) return true;
        return !!(w.due && today && String(w.due) < today);
      }).length;
    }
    var meetings = [];
    try {
      if (root.Meetings && Meetings.currentState && Meetings.dayEvents && Meetings.chicagoDate) {
        var state = Meetings.currentState();
        var day = Meetings.chicagoDate(new Date().toISOString());
        if (state && day && (!root.HotelFeatures || HotelFeatures.on(hotel, "meetings") !== false)) {
          meetings = Meetings.dayEvents(state, hotel, day).filter(function (row) {
            return row && row.status !== "cancelled";
          }).map(function (row) {
            return (row.start || "") + (row.end ? "-" + row.end : "") + " " + (row.groupName || "");
          }).filter(function (line) { return line.trim(); });
        }
      }
    } catch (e2) { meetings = []; }
    var leads = [];
    try {
      if (root.SalesLeads && SalesLeads.currentState && SalesLeads.waitingLeads) {
        var leadsState = SalesLeads.currentState();
        if (leadsState && leadsState.origin !== "loading" && (!root.HotelFeatures || HotelFeatures.on(hotel, "sales_leads") !== false)) {
          leads = SalesLeads.waitingLeads(leadsState.leads, hotel).map(function (row) {
            var name = [row.contactFirst, row.contactLast].filter(Boolean).join(" ");
            return (row.status || "New") + (name ? " · " + name : "");
          });
        }
      }
    } catch (e3) { leads = []; }
    var alerts = [];
    if (overdueWo > 0) alerts.push(overdueWo + " " + L("overdue work orders", "órdenes atrasadas"));
    try {
      if (typeof pmToday === "function") {
        var latePm = pmToday().filter(function (row) { return row && row.od && !row.done; }).length;
        if (latePm > 0) alerts.push(latePm + " " + L("overdue preventive maintenance", "mantenimiento atrasado"));
      }
    } catch (e4) {}
    try {
      if (typeof rushList === "function" && typeof rushLate === "function") {
        var lateRush = rushList().filter(rushLate).length;
        if (lateRush > 0) alerts.push(lateRush + " " + L("overdue rush rooms", "cuartos urgentes atrasados"));
      }
    } catch (e5) {}
    var F = root.FeedFreshness;
    var liveStale = F && F.isStaleFor && F.isStaleFor("hotelkey_live", hotel);
    var laborStale = F && F.isStaleFor && F.isStaleFor("labor_he", hotel);
    var rooms = data.rooms || [];
    var out = (root.HHQHome && HHQHome.countOutOfOrder) ? HHQHome.countOutOfOrder(rooms) : (function () {
      var ooo = 0, oos = 0;
      rooms.forEach(function (x) {
        if (!x) return;
        var st = String(x.s || "").toUpperCase();
        var flow = String(x.flow || "").toLowerCase();
        if (x.oos === true || st === "OOS" || flow === "oos") oos += 1;
        else if (x.ooo === true || st === "OOO" || flow === "ooo") ooo += 1;
      });
      return { ooo: ooo, oos: oos };
    })();
    var liveOoo = live && live.ooo != null ? live.ooo : null;
    var liveOos = live && live.oos != null ? live.oos : null;
    var ooo = rooms.length ? out.ooo : (liveOoo != null ? liveOoo : out.ooo);
    var oos = rooms.length ? out.oos : (liveOos != null ? liveOos : out.oos);
    var oooNote = "";
    if (liveStale && F && F.staleNote) {
      oooNote = F.staleNote(F.lastUpdatedFor ? F.lastUpdatedFor("hotelkey_live", hotel) : (picked && picked.observedAt), typeof LANG !== "undefined" ? LANG : "en").text;
    }
    return {
      hotel: hotel,
      occ: liveStale ? null : occ,
      occSource: picked && picked.source === "live" ? "live" : (picked && picked.source === "demo" ? "demo" : null),
      arrivals: liveStale ? null : arrivals,
      arrivalsRemaining: liveStale ? null : arrivalsRemaining,
      departures: liveStale ? null : departures,
      departuresRemaining: liveStale ? null : departuresRemaining,
      ooo: ooo,
      oos: oos,
      oooNote: oooNote,
      laborActual: laborStale ? null : hours(data.labor, "a"),
      laborPlan: laborStale ? null : hours(data.labor, "p"),
      openWo: openWo,
      overdueWo: overdueWo,
      meetings: meetings,
      leads: leads,
      alerts: alerts
    };
  }
  function demoNow() {
    try { if (typeof authMode !== "undefined" && authMode === "live") return false; } catch (e) {}
    var cfg = root.HOTELHQ_CONFIG;
    if (cfg && String(cfg.mode) === "live") return false;
    return true;
  }
  function weatherOpts(hotel, lang) {
    var demo = demoNow();
    var sample = "";
    var manual = "";
    if (demo) {
      try {
        var brief = typeof brData === "function" ? brData() : null;
        sample = (brief && String(brief.wx || "").trim()) || "48°F, light rain this afternoon (EXAMPLE)";
      } catch (e) {
        sample = "48°F, light rain this afternoon (EXAMPLE)";
      }
    } else if (hotel !== "MSPWE") {
      try {
        var saved = typeof brData === "function" ? brData() : null;
        if (saved && saved.wx && !saved.ex) manual = String(saved.wx).trim();
      } catch (e2) { manual = ""; }
    }
    return { lang: lang, demo: demo, sample: sample, manual: manual };
  }
  function pageHtml() {
    if (!allowed()) return "<div class=\"raw db\"><h2>" + esc(L("Daily Briefing", "Resumen diario")) + "</h2><p>" + esc(L("This briefing is for the GM and AGM at their own hotel.", "Este resumen es para el GM y el AGM en su hotel.")) + "</p></div>";
    var hotel = hotelOf();
    if (!hotel) return "<div class=\"raw db\"><h2>" + esc(L("Daily Briefing", "Resumen diario")) + "</h2><p>" + esc(L("No hotel is assigned.", "No hay un hotel asignado.")) + "</p></div>";
    var blocks = sections(gather(hotel));
    var body = blocks.map(function (block) {
      if (block.value) {
        var valInner = "<h3>" + esc(L(block.en, block.es)) + "</h3><p class=\"db-big\">" + esc(block.value) + "</p>" + (block.note ? "<p class=\"hhq-stale-note\">" + esc(block.note) + "</p>" : "");
        return "<section class=\"card db-sec\">" + (block.id === "ooo" ? oooWrap(valInner, "db-wo-inner") : valInner) + "</section>";
      }
      if (block.rows) return "<section class=\"card db-sec\"><h3>" + esc(L(block.en, block.es)) + "</h3>" + block.rows.map(function (row) {
        return "<p><b>" + esc(row.value) + "</b> " + esc(L(row.en, row.es)) + "</p>";
      }).join("") + "</section>";
      if (block.id === "labor") return "<section class=\"card db-sec\"><h3>" + esc(L(block.en, block.es)) + "</h3><p class=\"db-big\">" + esc(block.actual) + "h</p><p>" + esc(L("Plan", "Plan")) + " " + esc(block.plan) + "h</p></section>";
      if (block.id === "wo") {
        var extra = block.overdue != null && block.overdue !== "0" ? "<p>" + esc(block.overdue) + " " + esc(L("overdue", "atrasadas")) + "</p>" : "";
        var woInner = "<h3>" + esc(L(block.en, block.es)) + "</h3><p class=\"db-big\">" + esc(block.open) + "</p><p>" + esc(L("open", "abiertas")) + "</p>" + extra;
        return "<section class=\"card db-sec\">" + woWrap(woInner, "db-wo-inner", block.en, block.es) + "</section>";
      }
      return "<section class=\"card db-sec\"><h3>" + esc(L(block.en, block.es)) + "</h3><ul>" + (block.items || []).map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("") + "</ul></section>";
    }).join("");
    var missed = hotel === "MSPWE" ? missedBlock(hotel) : "";
    var survey = surveyBlock(hotel);
    var closed = closedBlock(hotel);
    var reviews = reviewBlock(hotel);
    var pins = pinBlock(hotel);
    if (!body && !missed && !survey && !closed && !reviews && !pins) body = "<p class=\"db-missing\">" + esc(L("No feeds are connected for this hotel. This is not an all-clear.", "No hay datos conectados para este hotel. Esto no es un todo en orden.")) + "</p>";
    var name = (typeof HOTELS !== "undefined" && HOTELS[hotel]) || hotel;
    var F = root.FeedFreshness;
    var notes = "";
    var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
    var weather = weatherSection(hotel, weatherOpts(hotel, lang));
    if (F && F.noteFor) {
      notes += F.noteFor("hotelkey_live", hotel, lang) || "";
      notes += F.noteFor("labor_he", hotel, lang) || "";
    }
    return "<div class=\"raw db\" id=\"dbRoot\"><h2>" + esc(L("Daily Briefing", "Resumen diario")) + "</h2><p class=\"db-hotel\">" + esc(name) + "</p>" + notes + weather + pins + body + missed + survey + closed + reviews + "</div>";
  }

  if (typeof M !== "undefined") M.dbrief = ["📰", "Daily Briefing"];
  if (typeof I18N !== "undefined" && I18N.es) I18N.es["Daily Briefing"] = "Resumen diario";
  if (typeof V !== "undefined") V.dbrief = pageHtml;
  if (typeof tilesFor === "function") {
    var prevTiles = tilesFor;
    root.tilesFor = function (role) {
      var list = (prevTiles(role) || []).slice();
      var who = "";
      try { who = authRole() || role; } catch (e) { who = role; }
      if (role === "GM" && (who === "GM" || who === "AGM")) {
        list = list.filter(function (id) { return id !== "brief"; });
        if (list.indexOf("dbrief") < 0) list.push("dbrief");
      }
      if (role === "GM" && (who === "Above Property" || who === "JR Corporate")) {
        list = list.filter(function (id) { return id !== "brief"; });
        if (list.indexOf("dbrief") < 0) list.unshift("dbrief");
      }
      return list;
    };
  }
  try { if (typeof NOCOLS !== "undefined" && NOCOLS.indexOf("dbrief") < 0) NOCOLS.push("dbrief"); } catch (e6) {}

  function dayKey() { return new Date().toISOString().slice(0, 10); }
  function foldKey() {
    var uid = "";
    try { uid = (meUser() && meUser().id) || (typeof S !== "undefined" && S.uid) || ""; } catch (e) {}
    return "jrportal_brief_fold_" + uid + "_" + dayKey();
  }
  function collapsed() {
    try { return localStorage.getItem(foldKey()) === "1"; } catch (e) { return false; }
  }
  root.HHQBriefToggle = function () {
    try { localStorage.setItem(foldKey(), collapsed() ? "0" : "1"); } catch (e) {}
    if (typeof render === "function") render();
  };
  function compact(block) {
    if (block.value) {
      var mini = "<b>" + esc(block.value) + "</b><span>" + esc(L(block.en, block.es)) + "</span>" + (block.note ? "<small class=\"hhq-stale-note\">" + esc(block.note) + "</small>" : "");
      return block.id === "ooo" ? oooWrap(mini, "db-mini") : "<div class=\"db-mini\">" + mini + "</div>";
    }
    if (block.rows) return "<div class=\"db-mini\"><b>" + esc(block.rows.map(function (row) { return row.value + " " + L(row.en, row.es); }).join(" · ")) + "</b><span>" + esc(L(block.en, block.es)) + "</span></div>";
    if (block.id === "labor") return "<div class=\"db-mini\"><b>" + esc(block.actual) + "h</b><span>" + esc(L("Plan", "Plan")) + " " + esc(block.plan) + "h</span></div>";
    if (block.id === "wo") return woWrap("<b>" + esc(block.open) + "</b><span>" + esc(L("open", "abiertas")) + (block.overdue && block.overdue !== "0" ? " · " + esc(block.overdue) + " " + esc(L("overdue", "atrasadas")) : "") + "</span>", "db-mini", "Work orders", "Órdenes de trabajo");
    var first = (block.items || [])[0] || "";
    return "<div class=\"db-mini\"><b>" + esc(String(first).slice(0, 72)) + "</b><span>" + esc(L(block.en, block.es)) + "</span></div>";
  }
  var liveMiss = { hotel: "", rows: null, loading: false };
  function sbClient() {
    try {
      if (typeof sb !== "undefined" && sb && typeof sb.rpc === "function") return sb;
    } catch (e) {}
    try {
      if (root.sb && typeof root.sb.rpc === "function") return root.sb;
    } catch (e2) {}
    return null;
  }
  function dueLabel(stamp) {
    if (!stamp) return "";
    try {
      return new Date(stamp).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
    } catch (e) { return String(stamp); }
  }
  function ensureMissed(hotel) {
    if (hotel !== "MSPWE") return;
    var client = sbClient();
    try { if (!(typeof useRemote === "function" && useRemote() && client && client.rpc)) return; } catch (e) { return; }
    if (liveMiss.hotel === hotel && (liveMiss.rows || liveMiss.loading)) return;
    liveMiss = { hotel: hotel, rows: [], loading: true };
    client.rpc("list_mspwe_missed_checklists").then(function (res) {
      if (liveMiss.hotel !== hotel) return;
      liveMiss.loading = false;
      liveMiss.rows = (!res || res.error ? [] : (res.data || [])).map(function (row) {
        var mapped = {
          assignmentId: row.assignment_id,
          person: row.person_name || "",
          checklistEn: row.checklist_en || "Checklist",
          checklistEs: row.checklist_es || row.checklist_en || "Lista",
          dueLabel: dueLabel(row.due_at)
        };
        if (row.acknowledged_at) {
          mapped.ack = { by: row.acknowledged_name || "", at: row.acknowledged_at };
        }
        return mapped;
      });
      if (typeof render === "function") render();
    }, function () {
      if (liveMiss.hotel !== hotel) return;
      liveMiss.loading = false;
      liveMiss.rows = [];
    });
  }
  function missedRows(hotel) {
    if (hotel !== "MSPWE") return [];
    var remote = false;
    try { remote = typeof useRemote === "function" && useRemote(); } catch (e) { remote = false; }
    if (!remote) return stampDemo(demoMissed().concat([demoAckedSample()]));
    ensureMissed(hotel);
    return liveMiss.rows || [];
  }
  function pinBlock(hotel) {
    var lib = root.HHQPinReset;
    if (!lib || !lib.html) return "";
    var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
    try { return lib.html(hotel, lang) || ""; } catch (e) { return ""; }
  }
  function missedBlock(hotel) {
    return missedHtml(missedRows(hotel), (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en");
  }
  function reviewBlock(hotel) {
    try {
      var lib = root.ReviewPrompts;
      if (lib && lib.homeHtml) return lib.homeHtml(hotel) || "";
    } catch (e) {}
    return "";
  }
  function closedBlock(hotel) {
    try {
      var lib = root.HHQWoClose;
      if (!lib || !lib.homeHtml) return "";
      var rows = [];
      try { rows = (S.h && S.h[hotel] && S.h[hotel].wo) || []; } catch (e2) { rows = []; }
      var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
      return lib.homeHtml({ hotel: hotel, rows: rows, lang: lang }) || "";
    } catch (e) { return ""; }
  }
  root.HHQBrief.ackMiss = function (id) {
    var key = String(id || "");
    if (!key) return;
    var remote = false;
    var client = sbClient();
    try { remote = typeof useRemote === "function" && useRemote() && client && client.rpc; } catch (e) { remote = false; }
    if (!remote || key === "demo" || key === "demo-acked" || !/^\d+$/.test(key)) {
      var who = "";
      try { who = (meUser() && meUser().name) || ""; } catch (e2) { who = ""; }
      ackDemo(key, who);
      if (typeof render === "function") render();
      return;
    }
    client.rpc("acknowledge_mspwe_missed_checklist", { p_assignment_id: Number(key) }).then(function (res) {
      if (res && res.error) return;
      liveMiss = { hotel: "", rows: null, loading: false };
      if (typeof render === "function") render();
    }, function () {});
  };
  var liveSurvey = { hotel: "", rows: null, loading: false };
  var demoSurveyGone = {};
  var surveyErrors = {};
  function surveyRemote() {
    try { return typeof useRemote === "function" && !!useRemote(); } catch (e) { return false; }
  }
  function surveyLang() { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; }
  function surveySay(en, es) { return surveyLang() === "es" ? es : en; }
  function ensureSurvey(hotel) {
    var client = sbClient();
    try { if (!(surveyRemote() && client && client.rpc)) return; } catch (e) { return; }
    if (liveSurvey.hotel === hotel && (liveSurvey.rows || liveSurvey.loading)) return;
    liveSurvey = { hotel: hotel, rows: [], loading: true };
    client.rpc("list_survey_issues", { p_hotel: hotel }).then(function (res) {
      if (liveSurvey.hotel !== hotel) return;
      liveSurvey.loading = false;
      liveSurvey.rows = (!res || res.error || !Array.isArray(res.data)) ? [] : res.data;
      if (typeof render === "function") render();
    }, function () {
      if (liveSurvey.hotel !== hotel) return;
      liveSurvey.loading = false;
      liveSurvey.rows = [];
    });
  }
  function surveyRows(hotel) {
    if (!hotel) return [];
    if (!surveyRemote()) {
      if (hotel !== "MSPWE") return [];
      return demoSurveyItems().filter(function (row) { return !demoSurveyGone[String(row.id)]; });
    }
    ensureSurvey(hotel);
    if (liveSurvey.hotel !== hotel) return [];
    return liveSurvey.rows || [];
  }
  function surveyBlock(hotel) {
    if (!allowed()) return "";
    return surveyHtml(surveyRows(hotel), surveyLang(), surveyErrors);
  }
  function surveyToast(en, es) {
    try { if (typeof showToast === "function") showToast(surveySay(en, es)); } catch (e) {}
  }
  function roomMissingText() {
    return surveySay("That room isn't at this hotel.", "Esa habitación no es de este hotel.");
  }
  function setSurveyError(id, message) {
    surveyErrors[String(id)] = message || "";
    if (typeof render === "function") render();
  }
  function dropSurvey(id) {
    var key = String(id);
    demoSurveyGone[key] = true;
    if (liveSurvey.rows) liveSurvey.rows = liveSurvey.rows.filter(function (row) { return String(row.id) !== key; });
    delete surveyErrors[key];
  }
  function findSurvey(id) {
    var key = String(id);
    var hotel = "";
    try { hotel = hotelOf(); } catch (e) {}
    var rows = surveyRows(hotel);
    for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === key) return rows[i];
    return null;
  }
  function roomKnown(hotel, room) {
    var rooms = [];
    try { rooms = (S.h && S.h[hotel] && S.h[hotel].rooms) || []; } catch (e) { rooms = []; }
    return rooms.some(function (r) {
      return String(r && (r.n != null ? r.n : r.room_number) || "") === String(room);
    });
  }
  function priLocal(priority) {
    if (priority === "Low") return "Low";
    if (priority === "High" || priority === "Urgent") return "High";
    return "Med";
  }
  function rememberWorkOrder(hotel, id, room, item) {
    try {
      var d = S.h && S.h[hotel];
      if (!d) return;
      d.wo = d.wo || [];
      if (d.wo.some(function (w) { return String(w.id) === String(id); })) return;
      var title = surveyLang() === "es"
        ? (item.summary_es || item.summaryEs || item.summary_en || item.summaryEn || "")
        : (item.summary_en || item.summaryEn || item.summary_es || item.summaryEs || "");
      d.wo.unshift({
        id: id,
        sb_id: id,
        room: room,
        t: title,
        note: title,
        category: item.category || "",
        p: priLocal(item.priority),
        s: "Open",
        photo: "",
        photo_paths: [],
        comments: [],
        source: "guest_survey",
        surveyIssueId: item.id,
        ex: item.example ? 1 : 0,
        createdAt: new Date().toISOString()
      });
    } catch (e) {}
  }
  function reloadWorkOrders(hotel) {
    if (!surveyRemote() || typeof dbSelect !== "function" || typeof hhqMapWorkOrder !== "function") return;
    dbSelect("work_orders", { eq: { hotel_id: hotel }, order: "id" }).then(function (wos) {
      if (!wos || !wos.length) return;
      var d = S.h && S.h[hotel];
      if (!d) return;
      d._liveWo = 1;
      d.wo = wos.map(hhqMapWorkOrder);
      if (typeof render === "function") render();
    }, function () {});
  }
  function nextWoId(hotel) {
    var max = 0;
    try {
      ((S.h[hotel] && S.h[hotel].wo) || []).forEach(function (w) { max = Math.max(max, Number(w && w.id) || 0); });
    } catch (e) {}
    return max + 1;
  }
  function finishCreate(item, room, woId) {
    var hotel = "";
    try { hotel = hotelOf(); } catch (e) {}
    dropSurvey(item.id);
    if (woId != null && woId !== "") {
      rememberWorkOrder(hotel, woId, room, item);
      surveyToast("Work order #" + woId + " created", "Orden de trabajo #" + woId + " creada");
    }
    if (typeof render === "function") render();
    if (surveyRemote()) reloadWorkOrders(hotel);
  }
  function rpcFailText(error) {
    var msg = String((error && (error.message || error.details || error.code || error)) || error || "");
    if (/ROOM_NOT_FOUND/i.test(msg)) return roomMissingText();
    return surveySay("Could not create the work order.", "No se pudo crear la orden de trabajo.");
  }
  function surveyDemo(id) { return !surveyRemote() || String(id).indexOf("demo-") === 0; }
  root.HHQBrief.surveyRoom = function (id) {
    var item = findSurvey(id);
    if (!item || (item.public_area != null && String(item.public_area).trim())) return;
    var input = typeof document !== "undefined" ? document.getElementById("dbSurveyRoom-" + id) : null;
    var room = input ? String(input.value || "").replace(/\s+/g, "") : "";
    if (!/^\d{3,4}$/.test(room)) { setSurveyError(id, roomMissingText()); return; }
    var hotel = "";
    try { hotel = hotelOf(); } catch (e) {}
    if (surveyDemo(id)) {
      if (!roomKnown(hotel, room)) { setSurveyError(id, roomMissingText()); return; }
      finishCreate(item, room, nextWoId(hotel));
      return;
    }
    var client = sbClient();
    if (!client) return;
    client.rpc("survey_issue_set_room", { p_item: Number(id), p_room: room }).then(function (res) {
      if (!res || res.error || res.data == null || res.data === "") { setSurveyError(id, rpcFailText(res && res.error)); return; }
      finishCreate(item, room, res.data);
    }, function (err) { setSurveyError(id, rpcFailText(err)); });
  };
  root.HHQBrief.surveyArea = function (id) {
    var item = findSurvey(id);
    var area = item && item.public_area != null ? surveyArea(item.public_area) : "";
    if (!item || !area) return;
    var hotel = "";
    try { hotel = hotelOf(); } catch (e) {}
    if (surveyDemo(id)) { finishCreate(item, area, nextWoId(hotel)); return; }
    var client = sbClient();
    if (!client) return;
    client.rpc("survey_issue_ticket_area", { p_item: Number(id) }).then(function (res) {
      if (!res || res.error || res.data == null || res.data === "") { setSurveyError(id, rpcFailText(res && res.error)); return; }
      finishCreate(item, area, res.data);
    }, function (err) { setSurveyError(id, rpcFailText(err)); });
  };
  root.HHQBrief.surveyDismiss = function (id) {
    var item = findSurvey(id);
    if (!item) return;
    var reason = null;
    try { reason = window.prompt(surveySay("Reason to dismiss (optional)", "Motivo para descartar (opcional)")); } catch (e) { reason = ""; }
    if (reason == null) return;
    reason = String(reason).trim().slice(0, 200);
    if (surveyDemo(id)) { dropSurvey(id); if (typeof render === "function") render(); return; }
    var client = sbClient();
    if (!client) return;
    client.rpc("survey_issue_dismiss", { p_item: Number(id), p_reason: reason || null }).then(function (res) {
      if (res && res.error) return;
      dropSurvey(id);
      if (typeof render === "function") render();
    }, function () {});
  };
  root.HHQBrief.undoMiss = function (id) {
    var key = String(id || "");
    if (!key) return;
    var remote = false;
    var client = sbClient();
    try { remote = typeof useRemote === "function" && useRemote() && client && client.rpc; } catch (e) { remote = false; }
    if (!remote || key === "demo" || key === "demo-acked" || !/^\d+$/.test(key)) {
      undoDemo(key);
      if (typeof render === "function") render();
      return;
    }
    client.rpc("undo_mspwe_missed_checklist", { p_assignment_id: Number(key) }).then(function (res) {
      if (res && res.error) return;
      liveMiss = { hotel: "", rows: null, loading: false };
      if (typeof render === "function") render();
    }, function () {});
  };
  function inlineHtml() {
    var auth = "";
    var surface = "";
    var portfolio = false;
    try { auth = authRole() || ""; } catch (e) { auth = ""; }
    try { surface = (typeof S !== "undefined" && S.role) || ""; } catch (e2) { surface = ""; }
    try { portfolio = !!(root.HHQHome && HHQHome.corporatePortfolioNow && HHQHome.corporatePortfolioNow()); } catch (e3) { portfolio = false; }
    if (!showHomeBrief({ authRole: auth, surfaceRole: surface || auth, portfolio: portfolio })) return "";
    var hotel = hotelOf();
    if (!hotel) return "";
    var blocks = sections(gather(hotel));
    var missed = missedBlock(hotel);
    var survey = surveyBlock(hotel);
    var closed = closedBlock(hotel);
    var reviews = reviewBlock(hotel);
    var pins = pinBlock(hotel);
    var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
    var grid = blocks.length ? '<div class="hhq-brief-grid">' + blocks.map(compact).join("") + "</div>" : "";
    var weather = collapsed() ? "" : weatherSection(hotel, weatherOpts(hotel, lang));
    return briefHomeHtml({ show: true, lang: lang, collapsed: collapsed(), grid: grid, weather: weather, pins: pins || "", missed: missed || "", survey: survey || "", closed: closed || "", reviews: reviews || "" });
  }
  root.HHQBrief.inlineHtml = inlineHtml;

  var css = document.createElement("style");
  css.textContent = ".db-hotel{font-weight:750;color:#5c6570;margin:0 0 8px}.db-sec h3{margin:0 0 6px}.db-big{font-size:28px;font-weight:800;margin:0}.db-sec ul{margin:0;padding-left:18px}.db-sec li{margin:0 0 6px}#dbMissed ul{list-style:none;margin:8px 0 0;padding:0}#dbMissed .db-miss{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid #e6e8ee}#dbMissed small{display:block;color:#9a3412;font-weight:750}.hhq-brief{background:#fff;border:1px solid #e6e8ee;border-radius:12px;padding:12px;margin:0 0 12px}.hhq-brief-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.hhq-brief-hd h3{margin:0;flex:1}.hhq-brief-hd button,.hhq-brief-bar{background:#f7f8fa;border:1px solid #e6e8ee;border-radius:10px;min-height:36px;font-weight:750;padding:0 12px}.hhq-brief-bar{display:flex;width:100%;align-items:center;justify-content:space-between}.hhq-brief-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:10px}.db-mini{background:#f7f8fa;border:1px solid #e6e8ee;border-radius:12px;padding:10px}.db-wo-go{display:block;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer;background:#f7f8fa;border:1px solid #e6e8ee;border-radius:12px;padding:10px}.db-wo-inner.db-wo-go{background:transparent;border:0;padding:0}.db-wo-go:focus-visible{outline:2px solid #14365d;outline-offset:2px}.db-mini b{display:block;font-size:18px;line-height:1.2}.db-mini span{display:block;color:#5c6570;font-size:12px;font-weight:700}@media(min-width:1024px){#dbRoot{display:grid;grid-template-columns:1fr 1fr;gap:12px}#dbRoot>h2,#dbRoot>.db-hotel,#dbRoot>#dbWeather,#dbRoot>#dbMissed,#dbRoot>#dbSurvey,#dbRoot>#dbWoClose,#dbRoot>#dbReviews{grid-column:1/-1}#dbWoClose ul{list-style:none;margin:8px 0 0;padding:0}#dbWoClose .db-miss{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid #e6e8ee}#dbWoClose .db-wo-close{flex:1;min-width:0}#dbWoClose small{display:block;color:#5c6570;font-weight:650}}#uxHero.hhq-home .hhq-brief,#uxHero.glance-on .hhq-brief{display:block!important}#hhqToday>.hhq-brief{margin:0 0 10px}#dbSurvey ul{list-style:none;margin:8px 0 0;padding:0}#dbSurvey .db-survey{padding:10px 0;border-top:1px solid #e6e8ee}#dbSurvey .db-survey-top{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}#dbSurvey .db-survey-date,#dbSurvey .db-survey-hint{margin:0 0 6px;color:#5c6570;font-size:13px}#dbSurvey .db-survey-maybe{margin:0 0 6px;color:#9a3412;font-weight:700}#dbSurvey .raw{margin:0 0 6px}#dbSurvey .db-survey-err{color:#c0262d;font-weight:700;margin:0 0 6px}#dbSurvey .db-survey-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#dbSurvey .db-survey-acts input{max-width:140px;min-height:44px}#dbSurvey .db-survey-dismiss{background:none;border:0;padding:8px 0;min-height:44px;color:#14365d;font-weight:750;text-decoration:underline;cursor:pointer}";
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
