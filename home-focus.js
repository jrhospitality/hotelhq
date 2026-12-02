/* Home shows at most four compact pieces: a Today summary, urgent alerts,
   the role's main actions, and a collapsed More section. Cards with nothing
   to show are omitted. On Front Desk (and Night Audit), a Daily Briefing card sits at the top after Today, above Local Tips. Local Tips, Sales
   Leads, Guest Requests, and New Request sit just after urgent alerts and
   any shuttle status. Sales Leads by Hotel (#slRollup) stays in More for
   other roles. The GM and AGM hotel home starts with the night audit check,
   then the Daily Briefing, today's checklists, out of order, guest issues,
   chargebacks, and labor, then Deep cleans and guestroom PM completion,
   then Today through AR. Those two stay visible when the stored lists are
   empty. The housekeeping lead home keeps Deep cleans visible the same way.
   Above Property sees that same hotel home when drilled into a hotel or
   previewing a GM or AGM. The portfolio home does not get a hotel briefing.
   Nothing is removed from its own screen. */
(function (root) {
  "use strict";

  function L(en, es) {
    return (typeof LANG !== "undefined" && LANG === "es") ? es : en;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function todayModel(role, snap) {
    snap = snap || {};
    function row(n, en, es, go) {
      var item = { n: String(n), en: en, es: es };
      if (go) item.go = go;
      return item;
    }
    var items;
    if (role === "Shuttle Driver" && snap.shuttle === false) {
      return { noteEn: "No shuttle at this property.", noteEs: "No hay shuttle en esta propiedad.", items: [] };
    }
    if (role === "Front Desk") {
      items = moveItems(snap).concat([
        row(num(snap.dirty), "Dirty", "Sucios"),
        row(num(snap.openWo), "Open WOs", "Órdenes", "wo")
      ]);
    } else if (role === "Housekeeping") items = [row(num(snap.dirty), "Dirty", "Sucios"), row(num(snap.rfi), "To inspect", "Por inspeccionar"), row(num(snap.esc), "Escalations", "Escalaciones")];
    else if (role === "Housekeeper") items = [row(snap.done == null ? "0/0" : snap.done, "Done", "Listos"), row(num(snap.progress), "In progress", "En proceso"), row(num(snap.dnd), "DND / refused", "No molestar")];
    else if (role === "Maintenance") items = [row(num(snap.openWo), "Open WOs", "Órdenes", "wo"), row(num(snap.overduePm), "Overdue PMs", "PM atrasados"), row(num(snap.check) + "%", "Checklist", "Lista")];
    else if (role === "Shuttle Driver") items = [row(num(snap.runs), "Runs left", "Viajes"), row(num(snap.check) + "%", "Checklist", "Lista")];
    else if (role === "House Person" || role === "Laundry Attendant" || role === "Breakfast Attendant") items = [row(num(snap.openReq), "Open requests", "Solicitudes"), row(num(snap.check) + "%", "Checklist", "Lista")];
    else {
      var occText;
      if (snap.occ != null && snap.occ !== "") {
        occText = (root.FeedFreshness && FeedFreshness.formatOccPct && FeedFreshness.formatOccPct(snap.occ)) || (String(snap.occ) + "%");
      } else {
        occText = snap.occText || L("No live feed", "Sin datos en vivo");
      }
      items = [row(occText, "Occupancy", "Ocupación")];
      if (seesRevenue(role)) items.push(row(adrText(snap), "ADR", "ADR"));
      items = items.concat(moveItems(snap));
      if (role === "GM" || role === "AGM") items = items.concat(gmFeedItems(snap));
      items.push(row(num(snap.dirty), "Dirty", "Sucios"));
      items.push(row(snap.issues != null ? snap.issues : num(snap.openWo), "Open issues", "Asuntos", "wo"));
    }
    if (seesDirty(role, items)) items = insertAfterDirty(items, snap);
    return { noteEn: "", noteEs: "", items: items.slice(0, 10), note: snap.occNote || "" };
  }
  function num(v) { return v == null || v === "" ? 0 : v; }
  function seesRevenue(role) {
    return role === "GM" || role === "AGM" || role === "Above Property" || role === "JR Corporate";
  }
  function formatAdr(n) {
    if (n == null || n === "") return null;
    var v = Number(n);
    if (!isFinite(v)) return null;
    return "$" + v.toFixed(2);
  }
  function moveText(expected, remaining) {
    if (expected == null || expected === "") {
      return remaining == null || remaining === "" ? null : String(remaining);
    }
    if (remaining == null || remaining === "") return String(expected);
    return String(remaining) + L(" of ", " de ") + String(expected);
  }
  function noFeedText(snap) {
    return (snap && snap.occText) || L("No live feed", "Sin datos en vivo");
  }
  function hasLiveCounts(snap) {
    snap = snap || {};
    if (snap.noLiveFeed) return false;
    return snap.occ != null || snap.arr != null || snap.dep != null || snap.adr != null;
  }
  function feedCountText(expected, remaining, snap) {
    var text = moveText(expected, remaining);
    if (text != null) return text;
    if (hasLiveCounts(snap)) return "0";
    return noFeedText(snap);
  }
  function adrText(snap) {
    snap = snap || {};
    var text = formatAdr(snap.adr);
    if (text) return text;
    return noFeedText(snap);
  }
  function moveItems(snap) {
    snap = snap || {};
    return [
      { n: feedCountText(snap.arr, snap.arrRemaining, snap), en: "Arrivals", es: "Llegadas" },
      { n: feedCountText(snap.dep != null ? snap.dep : snap.departures, snap.depRemaining, snap), en: "Departures", es: "Salidas" }
    ];
  }
  function formatCount(n) {
    var v = Number(n);
    if (!isFinite(v)) return "";
    var rounded = Math.round(v);
    try { return new Intl.NumberFormat("en-US").format(rounded); } catch (e) { return String(rounded); }
  }
  function bookedDetail(box) {
    var en = [];
    var es = [];
    if (box.forToday != null && box.forToday !== "") {
      en.push(formatCount(box.forToday) + " for today");
      es.push(formatCount(box.forToday) + " para hoy");
    }
    if (box.forFuture != null && box.forFuture !== "") {
      en.push(formatCount(box.forFuture) + " for future");
      es.push(formatCount(box.forFuture) + " para el futuro");
    }
    return { en: en.join(" · "), es: es.join(" · ") };
  }
  function bookedItem(snap) {
    var box = snap && snap.bookedToday;
    if (!box) return null;
    if (box.stale) {
      return {
        kpi: "booked-today",
        n: "",
        en: "Booked today",
        es: "Reservado hoy",
        noteEn: box.noteEn || box.note || "",
        noteEs: box.noteEs || box.note || ""
      };
    }
    if (box.booked == null || box.booked === "") return null;
    var item = { kpi: "booked-today", n: formatCount(box.booked), en: "Booked today", es: "Reservado hoy" };
    var detail = bookedDetail(box);
    if (detail.en) {
      item.detailEn = detail.en;
      item.detailEs = detail.es;
    }
    return item;
  }
  function gmFeedItems(snap) {
    return [bookedItem(snap)].filter(Boolean);
  }
  function countOutOfOrder(rooms) {
    var ooo = 0;
    var oos = 0;
    (rooms || []).forEach(function (x) {
      if (!x) return;
      var s = String(x.s || x.fo_status || x.hk_status || "").toUpperCase();
      var flow = String(x.flow || "").toLowerCase();
      var status = String(x.status || "").toLowerCase();
      var isOos = x.oos === true || s === "OOS" || flow === "oos";
      var isOoo = x.ooo === true || s === "OOO" || flow === "ooo" || status === "ooo";
      if (isOos) oos += 1;
      if (isOoo && !isOos) ooo += 1;
      if (isOoo && isOos && x.ooo === true) ooo += 1;
    });
    return { ooo: ooo, oos: oos };
  }
  function outOfOrderText(ooo, oos) {
    var n = ooo == null || ooo === "" ? 0 : ooo;
    var extra = oos == null || oos === "" ? 0 : oos;
    if (Number(extra) > 0) return String(n) + " OOO · " + String(extra) + " OOS";
    return String(n);
  }
  function oooItem(snap) {
    var item = { n: outOfOrderText(snap && snap.ooo, snap && snap.oos), en: "Out of order", es: "Fuera de servicio", go: "rooms", filter: "ooo" };
    return item;
  }
  function seesDirty(role, items) {
    if (role === "Front Desk" || role === "Housekeeping" || role === "GM" || role === "AGM" || role === "Above Property" || role === "JR Corporate") return true;
    return (items || []).some(function (item) { return item && item.en === "Dirty"; });
  }
  function insertAfterDirty(items, snap) {
    items = (items || []).slice();
    var item = oooItem(snap || {});
    var idx = -1;
    for (var i = 0; i < items.length; i++) if (items[i] && items[i].en === "Dirty") idx = i;
    if (idx >= 0) items.splice(idx + 1, 0, item);
    else items.push(item);
    return items;
  }

  function portfolioRow(code, name, snap) {
    if (!snap) return { hotel: code, name: name || code, metric: "—", metricEn: "Occ", metricEs: "Ocup.", issues: "—" };
    var occ = snap.occ != null && snap.occ !== "";
    return {
      hotel: code,
      name: name || code,
      metric: occ ? ((root.FeedFreshness && FeedFreshness.formatOccPct && FeedFreshness.formatOccPct(snap.occ)) || (String(snap.occ) + "%")) : (snap.ready != null ? String(snap.ready) : "—"),
      metricEn: occ ? "Occ" : "Rooms ready",
      metricEs: occ ? "Ocup." : "Cuartos listos",
      issues: snap.issues != null ? snap.issues : 0
    };
  }
  function hotelsFor(role, own, all, sees) {
    return (all || []).filter(function (hotel) { return sees(role, own, hotel); });
  }
  function slotFor(id) {
    if (id === "hhqToday" || id === "uxHero") return "today";
    if (id === "hhqFdBrief") return "briefing";
    if (id === "hhqUrgent") return "urgent";
    if (id === "hhqActions") return "actions";
    if (id === "hhqMore" || id === "hhqFocus") return "shell";
    if (id === "gsHome") return "scores";
    return "more";
  }
  function cardIsEmpty(card) {
    card = card || {};
    if (card.keep) return false;
    if (card.id === "hhqDeep" || card.id === "hhqPm") return false;
    var rows = Number(card.rows) || 0;
    if (rows > 0) return false;
    if (card.badge === 0 && (card.id === "opsList" || card.id === "alerts" || card.id === "reminders")) return true;
    if (card.id === "mtMgrHome" && card.count === 0) return true;
    if ((card.id === "mtDayBanner" || card.id === "todayCard" || card.id === "alerts") && rows === 0) return true;
    var text = String(card.text || "").replace(/\s+/g, " ").trim();
    if (!text && !card.controls) return true;
    var low = text.toLowerCase();
    var empty = [
      "no alerts.", "no alerts", "sin alertas.", "no hay alertas.",
      "nothing urgent right now.", "nada urgente por ahora.",
      "nothing here yet.", "nada aquí todavía.",
      "no requests yet.", "aún no hay solicitudes.",
      "no open punch issues.",
      "no meetings today.", "no hay reuniones hoy.",
      "none right now.", "nada por ahora."
    ];
    if (empty.indexOf(low) >= 0) return true;
    if (!card.controls && text.length < 180 && /nothing here yet|nada aquí todavía|no alerts|nothing urgent|nada urgente|no requests yet|aún no hay solicitudes|no meetings today|no hay reuniones|no open punch/i.test(text)) return true;
    return false;
  }
  function urgentItems(input) {
    input = input || {};
    var items = [];
    if (input.featureMeet !== false && input.canMeet !== false && input.meetings > 0) items.push({ kind: "meeting", n: input.meetings });
    if (input.overdueWo > 0) items.push({ kind: "wo", n: input.overdueWo });
    if (input.overduePm > 0 && input.seesPm) items.push({ kind: "pm", n: input.overduePm });
    if (input.overdueTasks > 0) items.push({ kind: "task", n: input.overdueTasks });
    if (input.lateRush > 0) items.push({ kind: "rush", n: input.lateRush });
    return items;
  }

  function homeMode(role) {
    var key = role == null ? "" : String(role);
    var alias = { "JR Corporate": "Above Property", corporate: "Above Property", above_property: "Above Property" };
    key = alias[key] || key;
    return key === "Above Property" ? "data" : "ops";
  }
  function dataCards(input) {
    input = input || {};
    var cards = [];
    function add(id, value, en, es, hint) {
      if (value == null || value === "") return;
      cards.push({ id: id, value: String(value), en: en, es: es, hint: hint || "" });
    }
    add("occ", input.occ, "Occupancy", "Ocupación", input.occHint);
    add("adr", input.adr, "ADR", "ADR", input.adrHint);
    add("revpar", input.revpar, "RevPAR", "RevPAR", input.revparHint);
    add("labor", input.laborVar, "Labor vs plan", "Labor contra el plan", input.laborHint);
    add("wo", input.openWo, "Open work orders", "Órdenes abiertas", input.woHint);
    if (cards.length && cards[cards.length - 1].id === "wo") cards[cards.length - 1].go = "wo";
    add("ooo", input.ooo, "Out of order", "Fuera de servicio", input.oooHint);
    if (cards.length && cards[cards.length - 1].id === "ooo") cards[cards.length - 1].go = "rooms";
    add("score", input.score, "Guest score", "Calificación", input.scoreHint);
    add("leads", input.leads, "Sales leads", "Prospectos", input.leadsHint);
    add("response", input.avgHours, "Avg response hrs", "Horas de respuesta", input.responseHint);
    return cards;
  }
  function compareColumns(rows) {
    var cols = [
      { id: "occ", en: "Occ", es: "Ocup." },
      { id: "adr", en: "ADR", es: "ADR" },
      { id: "revpar", en: "RevPAR", es: "RevPAR" },
      { id: "labor", en: "Labor vs plan", es: "Labor vs plan" },
      { id: "wo", en: "Open WOs", es: "Órdenes" },
      { id: "ooo", en: "OOO", es: "Fuera" },
      { id: "score", en: "Guest score", es: "Calificación" },
      { id: "leads", en: "Leads", es: "Prospectos" },
      { id: "hours", en: "Avg response", es: "Respuesta" }
    ];
    return cols.filter(function (col) {
      return (rows || []).some(function (row) { return row && row[col.id] != null && row[col.id] !== ""; });
    });
  }
  function sparkPath(values, w, h) {
    var nums = (values || []).map(Number).filter(function (n) { return isFinite(n); });
    if (nums.length < 2) return "";
    var min = Math.min.apply(null, nums);
    var max = Math.max.apply(null, nums);
    var span = max - min || 1;
    var width = w || 112;
    var height = h || 28;
    return nums.map(function (n, i) {
      var x = (i / (nums.length - 1)) * width;
      var y = height - ((n - min) / span) * (height - 4) - 2;
      return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }).join(" ");
  }
  function opsSections(input) {
    input = input || {};
    var out = [];
    if (input.tasks && input.tasks.length) out.push("tasks");
    if (input.rooms && input.rooms.length) out.push("rooms");
    if (input.alerts && input.alerts.length) out.push("alerts");
    if (input.notes && input.notes.length) out.push("notes");
    if (input.orders && input.orders.length) out.push("orders");
    if (input.checks && input.checks.length) out.push("checks");
    return out;
  }

  function isFrontDeskRole(role) {
    var key = role == null ? "" : String(role);
    return key === "Front Desk" || key === "Night Audit" || key === "Night Auditor" || key === "night_audit";
  }
  function fdHomeOrder() {
    return ["guest_request", "guest_issues", "sales_lead", "local_tips", "guest_requests"];
  }
  function fdGuestRequestHtml() {
    return '<section class="card hhq-fd-go" id="hhqFdGuest"><button type="button" class="btn" style="width:100%" onclick="hhqFdGuest()">' +
      esc(L("Guest request", "Solicitud de huésped")) + "</button></section>";
  }
  function fdIssuesHtml() {
    return '<section class="card hhq-fd-go" id="hhqFdIssues"><button type="button" class="btn" style="width:100%" onclick="go(\'gi\')">' +
      esc(L("Guest issues", "Quejas de huéspedes")) + "</button></section>";
  }
  function fdSalesLeadHtml() {
    return '<section class="card hhq-fd-go" id="hhqFdSales"><button type="button" class="btn" id="slCapture" style="width:100%" onclick="if(window.slOpen)slOpen()">' +
      esc(L("Sales Lead", "Prospecto de ventas")) + "</button></section>";
  }
  function fdActionsHtml() {
    return fdGuestRequestHtml() + fdIssuesHtml() + fdSalesLeadHtml();
  }
  function isShuttleStatus(el) {
    if (!el || el.nodeType !== 1) return false;
    var id = String(el.id || "");
    var cls = String(el.className || "");
    var blob = (id + " " + cls).toLowerCase();
    if (/^(shutlive|shuttlestatus|tmshome|shutstatus|shuttle-status)$/i.test(id)) return true;
    if (/(shuttle-status|shut-live|tms-home|shuttlelive|shutstatus)/i.test(blob)) return true;
    try {
      if (el.querySelector && el.querySelector("[data-shuttle-status], .tms-status, .shut-live, #shutLive")) return true;
    } catch (e) {}
    return false;
  }
  function isPtsSurface(el) {
    if (!el || el.nodeType !== 1) return false;
    var id = String(el.id || "");
    if (id === "hhqPts" || id === "ptsCard") return true;
    var html = String(el.outerHTML || "");
    var text = String(el.textContent || "").replace(/\s+/g, " ");
    if (html.indexOf("go('pts')") >= 0 && /My Points|Mis Puntos|Points & Rewards|Puntos y premios|⭐/.test(text)) return true;
    return false;
  }
  function fdTipsHtml() {
    return '<section class="card hhq-fd-go" id="hhqFdTips"><button type="button" class="btn" style="width:100%" onclick="go(\'recs\')">' +
      esc(L("Local Tips", "Tips locales")) + "</button></section>";
  }
  function fdNewRequestHtml() {
    return '<section class="card hhq-fd-go" id="hhqFdNewReq"><button type="button" class="btn" style="width:100%" onclick="if(window.HQ&&HQ.open)HQ.open()">' +
      esc(L("New request", "Nueva solicitud")) + "</button></section>";
  }
  function gmHomeOrder() {
    return ["night_audit", "briefing", "checklists", "ooo", "guest_issues", "chargebacks", "labor", "occupancy", "adr", "arrivals", "departures", "booked_today", "dirty", "parking", "ar"];
  }
  function leaderKpiModel(model) {
    model = model || { items: [] };
    var hide = { "Out of order": 1, "Open issues": 1 };
    return {
      noteEn: model.noteEn,
      noteEs: model.noteEs,
      note: model.note,
      items: (model.items || []).filter(function (item) { return item && !hide[item.en]; })
    };
  }
  function oooCardHtml(snap, canOpen) {
    snap = snap || {};
    var label = L("Out of order", "Fuera de servicio");
    var allow = typeof canOpen === "function" ? canOpen : function () { return true; };
    var inner = "<b>" + esc(outOfOrderText(snap.ooo, snap.oos)) + "</b><span>" + esc(label) + "</span>";
    if (allow("rooms")) {
      return "<button type=\"button\" class=\"hhq-ooo\" id=\"hhqOoo\" onclick=\"" + roomsOnclick({}) + "\" aria-label=\"" + esc(label) + "\">" + inner + "</button>";
    }
    return "<div class=\"hhq-ooo\" id=\"hhqOoo\">" + inner + "</div>";
  }
  function guestIssueCardHtml(counts) {
    counts = counts || {};
    var known = counts.open != null && counts.open !== "";
    var open = known ? Number(counts.open) : null;
    if (known && (!isFinite(open) || open < 0)) open = 0;
    var due = Number(counts.due);
    if (!isFinite(due) || due < 0) due = 0;
    var example = counts.example ? "<span class=\"ex\">" + esc(L("EXAMPLE", "EJEMPLO")) + "</span> " : "";
    var label = L("Guest issues", "Quejas de huéspedes");
    var detail = !known
      ? L("Open the guest-issue log", "Abrir el registro de quejas")
      : (open + " " + L("open", "abiertas") + (due ? " · " + due + " " + L("due before checkout", "por salir") : ""));
    var badge = known ? "<b>" + esc(String(open)) + "</b>" : "";
    return "<button type=\"button\" class=\"hhq-gi\" id=\"hhqGi\" onclick=\"go('gi')\" aria-label=\"" + esc(label) + "\">" +
      example + "<span>" + esc(label) + "</span>" + badge + "<small>" + esc(detail) + "</small></button>";
  }
  function hidesReservationHome(role) {
    var key = role == null ? "" : String(role);
    return key === "Above Property" || key === "JR Corporate" || key === "above_property" || key === "corporate";
  }
  function corporateSurface(role) {
    var key = role == null ? "" : String(role);
    return key === "GM" || hidesReservationHome(key);
  }
  function checklistLinkHtml() {
    return "<section class=\"card hhq-gm-check\" id=\"hhqGmChecks\"><h3>" + esc(L("Today's checklists", "Listas de hoy")) + "</h3>" +
      "<button type=\"button\" class=\"btn\" onclick=\"go('gmc')\">" + esc(L("Open today's checklists", "Abrir las listas de hoy")) + "</button></section>";
  }


  var ISSUE_TABS = { wo: 1, gi: 1 };
  var ISSUE_DEPTS = { all: 1, mine: 1, Housekeeping: 1, Maintenance: 1, Breakfast: 1, "Front Desk": 1, GM: 1 };

  function canOpenTab(tab, access) {
    tab = String(tab || "");
    access = access || {};
    if (!tab) return false;
    var nav = access.nav || [];
    var tiles = access.tiles || [];
    if (nav.indexOf(tab) >= 0 || tiles.indexOf(tab) >= 0) return true;
    if (access.reports && (tab === "health" || tab === "score")) return true;
    return false;
  }
  function accessNow() {
    var role = "";
    try { role = (typeof S !== "undefined" && S.role) || ""; } catch (e) {}
    var nav = [], tiles = [], reports = false, signed = true;
    try { signed = typeof meUser !== "function" || !!meUser(); } catch (e2) { signed = false; }
    try { if (typeof navFor === "function") nav = navFor(role) || []; } catch (e3) {}
    try { if (typeof tilesFor === "function") tiles = tilesFor(role) || []; } catch (e4) {}
    try { reports = typeof canSeeReports === "function" && canSeeReports(); } catch (e5) {}
    return { role: role, nav: nav, tiles: tiles, reports: reports, signed: signed };
  }
  function liveCanOpenTab(tab, access) {
    access = access || accessNow();
    if (access.signed === false) return false;
    return canOpenTab(tab, access);
  }
  function canUseHotel(code, access) {
    if (!code || !/^[A-Z0-9]+$/.test(String(code))) return false;
    try { if (typeof HOTELS !== "undefined" && !HOTELS[code]) return false; } catch (e) {}
    access = access || accessNow();
    try {
      if (root.HHQ && HHQ.seesHotel) {
        var own = "";
        try { var u = meUser(); own = (u && u.hotel) || ""; } catch (e2) {}
        return HHQ.seesHotel(access.role || roleNow(), own, code);
      }
    } catch (e3) {}
    try {
      if (typeof can === "function" && can("see.allHotels")) return true;
    } catch (e4) {}
    try { return typeof S !== "undefined" && S.hotel === code; } catch (e5) {}
    return false;
  }
  function issuesOnclick(opts) {
    opts = opts || {};
    var tab = ISSUE_TABS[opts.tab] ? opts.tab : "wo";
    var parts = ["tab:'" + tab + "'"];
    if (opts.hotel && /^[A-Z0-9]+$/.test(String(opts.hotel))) parts.push("hotel:'" + opts.hotel + "'");
    if (opts.dept && ISSUE_DEPTS[opts.dept]) parts.push("dept:'" + opts.dept + "'");
    return "hhqOpenIssues({" + parts.join(",") + "})";
  }
  function openIssues(opts, env) {
    opts = opts || {};
    env = env || {};
    var tab = ISSUE_TABS[opts.tab] ? opts.tab : "wo";
    var access = env.access || accessNow();
    if (access.signed === false || !canOpenTab(tab, access)) return { ok: false, tab: tab };
    var state = env.state || (typeof S !== "undefined" ? S : {});
    if (tab === "wo") state.wof = "open";
    if (tab === "gi" && opts.dept && ISSUE_DEPTS[opts.dept]) state.giv = opts.dept;
    var hotel = opts.hotel;
    var allowedHotel = hotel && (env.canHotel ? env.canHotel(hotel) : canUseHotel(hotel, access));
    if (allowedHotel) {
      state.hotel = hotel;
      state.hhqDrill = 1;
      if (env.setSite) env.setSite(hotel);
      else {
        try { if (typeof sset === "function" && typeof LAST_SITE !== "undefined") sset(LAST_SITE, hotel); } catch (e) {}
      }
    }
    if (env.go) env.go(tab);
    else if (typeof go === "function") go(tab);
    return { ok: true, tab: tab, hotel: state.hotel, wof: state.wof, giv: state.giv };
  }
  function roomsOnclick(opts) {
    opts = opts || {};
    var parts = ["tab:'rooms'", "filter:'ooo'"];
    if (opts.hotel && /^[A-Z0-9]+$/.test(String(opts.hotel))) parts.push("hotel:'" + opts.hotel + "'");
    return "hhqOpenRooms({" + parts.join(",") + "})";
  }
  function kpiClick(go, opts) {
    if (go === "rooms") return roomsOnclick(opts || {});
    return issuesOnclick({ tab: go, hotel: opts && opts.hotel });
  }
  function openRooms(opts, env) {
    opts = opts || {};
    env = env || {};
    var tab = "rooms";
    var access = env.access || accessNow();
    if (access.signed === false || !canOpenTab(tab, access)) return { ok: false, tab: tab };
    var state = env.state || (typeof S !== "undefined" ? S : {});
    var filter = opts.filter === "all" ? "all" : "ooo";
    state.board = filter;
    var hotel = opts.hotel;
    var allowedHotel = hotel && (env.canHotel ? env.canHotel(hotel) : canUseHotel(hotel, access));
    if (allowedHotel) {
      state.hotel = hotel;
      state.hhqDrill = 1;
      if (env.setSite) env.setSite(hotel);
      else {
        try { if (typeof sset === "function" && typeof LAST_SITE !== "undefined") sset(LAST_SITE, hotel); } catch (e) {}
      }
    }
    try { if (!env.state && typeof save === "function") save(); } catch (e2) {}
    if (env.go) env.go(tab);
    else if (typeof go === "function") go(tab);
    return { ok: true, tab: tab, hotel: state.hotel, board: state.board };
  }
  function kpiHtml(model, canOpen) {
    model = model || { items: [] };
    if (model.noteEn) return "<p class=\"hhq-note\">" + esc(L(model.noteEn, model.noteEs)) + "</p>";
    if (!model.items || !model.items.length) return "";
    var allow = canOpen || liveCanOpenTab;
    var four = model.items.length >= 4 ? " hhq-kpis-4" : "";
    return "<div class=\"hhq-kpis hhq-slim" + four + "\">" + model.items.map(function (item) {
      var label = L(item.en, item.es);
      var bits = [];
      if (item.n != null && item.n !== "") bits.push("<b>" + esc(item.n) + "</b>");
      if (item.detailEn || item.detailEs) bits.push("<small class=\"hhq-kpi-detail\">" + esc(L(item.detailEn, item.detailEs)) + "</small>");
      var note = (item.noteEn || item.noteEs) ? L(item.noteEn || item.note, item.noteEs || item.note) : (item.note || "");
      if (note) bits.push("<small class=\"hhq-stale-note\">" + esc(note) + "</small>");
      bits.push("<span>" + esc(label) + "</span>");
      var inner = bits.join("");
      var clickable = item.go && allow(item.go);
      if (clickable) {
        return "<button type=\"button\" class=\"hhq-kpi-go\" onclick=\"" + kpiClick(item.go, { hotel: item.hotel, filter: item.filter }) + "\" aria-label=\"" + esc(label) + "\">" + inner + "</button>";
      }
      var attr = item.kpi ? " data-kpi=\"" + esc(item.kpi) + "\"" : "";
      return "<div" + attr + ">" + inner + "</div>";
    }).join("") + "</div>" + (model.note ? "<p class=\"hhq-stale-note\">" + esc(model.note) + "</p>" : "");
  }
  function statCardHtml(card, canOpen) {
    card = card || {};
    var allow = canOpen || liveCanOpenTab;
    var inner = "<b>" + esc(card.value) + "</b><span>" + esc(L(card.en, card.es)) + "</span>" + (card.hint ? "<small>" + esc(card.hint) + "</small>" : "");
    if (card.go && allow(card.go)) {
      return "<button type=\"button\" class=\"hhq-kpi-go\" data-kpi=\"" + esc(card.id) + "\" onclick=\"" + kpiClick(card.go) + "\" aria-label=\"" + esc(L(card.en, card.es)) + "\">" + inner + "</button>";
    }
    return "<div data-kpi=\"" + esc(card.id) + "\"><b>" + esc(card.value) + "</b><span>" + esc(L(card.en, card.es)) + "</span>" + (card.hint ? "<small>" + esc(card.hint) + "</small>" : "") + "</div>";
  }
  function compareCellHtml(row, col, canOpen) {
    var val = row[col.id];
    var text = val == null || val === "" ? "—" : val;
    var allow = canOpen || liveCanOpenTab;
    if (col.id === "wo" && allow("wo") && row.code) {
      return "<td><button type=\"button\" class=\"hhq-cmp-go\" onclick=\"" + issuesOnclick({ tab: "wo", hotel: row.code }) + "\" aria-label=\"" + esc(L("Open work orders", "Órdenes abiertas")) + "\">" + esc(text) + "</button></td>";
    }
    if (col.id === "ooo" && allow("rooms") && row.code) {
      return "<td><button type=\"button\" class=\"hhq-cmp-go\" onclick=\"" + roomsOnclick({ hotel: row.code }) + "\" aria-label=\"" + esc(L("Out of order", "Fuera de servicio")) + "\">" + esc(text) + "</button></td>";
    }
    return "<td>" + esc(text) + "</td>";
  }
  function hotelRowHtml(row, opts) {
    opts = opts || {};
    var allow = opts.canOpen || liveCanOpenTab;
    var code = row.hotel || row.code || "";
    var issues = "<span><b>" + esc(row.issues) + "</b><small>" + esc(L("Open issues", "Asuntos")) + "</small></span>";
    if (allow("wo") && code) {
      issues = "<button type=\"button\" class=\"hhq-hotel-issues\" onclick=\"" + issuesOnclick({ tab: "wo", hotel: code }) + "\" aria-label=\"" + esc(L("Open issues", "Asuntos")) + "\"><b>" + esc(row.issues) + "</b><small>" + esc(L("Open issues", "Asuntos")) + "</small></button>";
    }
    return "<div class=\"hhq-hotel\">" +
      "<button type=\"button\" class=\"hhq-hotel-main\" onclick=\"hhqOpenHotel('" + esc(code) + "')\">" +
      "<span><b>" + esc(row.brand || row.hotel || code) + "</b><small>" + esc(row.name) + "</small></span>" +
      "<span><b>" + esc(row.metric) + "</b><small>" + esc(L(row.metricEn, row.metricEs)) + "</small></span>" +
      "</button>" + issues +
      "<span class=\"hhq-go\" aria-hidden=\"true\">›</span></div>";
  }

  function isoDay(value) {
    var day = String(value || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
  }
  function shiftDay(iso, n) {
    var p = String(iso).split("-");
    var d = new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function daySpan(a, b) {
    var pa = String(a).split("-");
    var pb = String(b).split("-");
    var da = new Date(+pa[0], +pa[1] - 1, +pa[2], 12, 0, 0, 0);
    var db = new Date(+pb[0], +pb[1] - 1, +pb[2], 12, 0, 0, 0);
    return Math.round((da - db) / 864e5);
  }
  function applyDeepCleanRows(state, roomRows, eventRows) {
    state = state || {};
    var rooms = {};
    var cycle = Number(state.cycle) || 90;
    (roomRows || []).forEach(function (row) {
      if (!row || row.room == null || String(row.room) === "") return;
      var days = Number(row.cycle_days);
      if (days >= 7 && days <= 365) cycle = days;
      rooms[String(row.room)] = {
        last: isoDay(row.last_done),
        st: "",
        who: row.assignee_label ? String(row.assignee_label) : ""
      };
    });
    var latest = {};
    var hist = [];
    (eventRows || []).forEach(function (ev) {
      if (!ev || ev.room == null || !rooms[String(ev.room)]) return;
      var key = String(ev.room);
      var at = String(ev.at || "");
      if (!latest[key] || at >= latest[key].at) latest[key] = { at: at, event: ev.event };
      if (ev.event === "done" && isoDay(ev.at)) hist.push({ n: key, d: isoDay(ev.at), by: "" });
    });
    Object.keys(latest).forEach(function (room) {
      var kind = latest[room].event;
      if (kind === "start") rooms[room].st = "prog";
      else if (kind === "assign") rooms[room].st = "asg";
    });
    state.cycle = cycle;
    state.rooms = rooms;
    state.hist = hist;
    state.ex = 0;
    state.loaded = true;
    return state;
  }
  function deepCleanForHome(state, live) {
    state = state || {};
    if (live && state.ex) return { loaded: false, rooms: {}, hist: [], cycle: state.cycle || 90, ex: 0 };
    return state;
  }
  function deepCleanModel(state, today) {
    state = state || {};
    var rooms = state.rooms || {};
    var names = Object.keys(rooms);
    var todayIso = isoDay(today);
    var cycle = Number(state.cycle) || 90;
    if (!names.length) {
      return {
        empty: true,
        loaded: state.loaded === true,
        example: false,
        rooms: 0,
        overdue: 0,
        undated: 0,
        soon: 0,
        inCycle: 0,
        cycle: state.cycle || null
      };
    }
    var overdue = 0;
    var undated = 0;
    var soon = 0;
    var inCycle = 0;
    names.forEach(function (name) {
      var last = isoDay(rooms[name] && rooms[name].last);
      if (!last || !todayIso) { undated += 1; return; }
      var left = daySpan(shiftDay(last, cycle), todayIso);
      if (left < 0) overdue += 1;
      else {
        inCycle += 1;
        if (left <= 14) soon += 1;
      }
    });
    return {
      empty: false,
      loaded: true,
      example: !!state.ex,
      rooms: names.length,
      overdue: overdue,
      undated: undated,
      soon: soon,
      inCycle: inCycle,
      cycle: cycle
    };
  }
  function deepCleanCardHtml(model) {
    model = model || { empty: true, loaded: false };
    var title = L("Deep cleans", "Limpiezas profundas");
    var body;
    if (model.empty) {
      body = model.loaded
        ? L("No deep-clean rooms on file.", "No hay cuartos de limpieza profunda registrados.")
        : L("Deep cleans are not loaded.", "Las limpiezas profundas no están cargadas.");
    } else if (model.undated && model.undated === model.rooms) {
      body = model.rooms + " " + L("rooms on file. No last-done dates stored.", "cuartos registrados. No hay fechas de última limpieza.");
    } else {
      var bits = [];
      if (model.example) bits.push(L("EXAMPLE", "EJEMPLO"));
      bits.push(model.overdue + " " + L("overdue", "atrasadas"));
      bits.push(model.inCycle + " " + L("in cycle", "en ciclo"));
      if (model.undated) bits.push(model.undated + " " + L("without a last-done date", "sin fecha de última limpieza"));
      body = bits.join(" · ");
    }
    return '<section class="card hhq-stay" id="hhqDeep"><h3>' + esc(title) + "</h3><p>" + esc(body) + '</p><button type="button" class="btn2" onclick="go(\'dc\')">' + esc(L("Open deep cleans", "Abrir limpiezas profundas")) + "</button></section>";
  }
  function pmCompletionCardHtml(model) {
    model = model || { empty: true, programs: [] };
    var title = L("PM completion", "Avance de PM");
    var sub = L("Guestrooms this quarter", "Habitaciones este trimestre");
    var programs = (model.programs || []).filter(function (row) { return row && row.total != null && row.done != null; });
    var body = "<p>" + esc(L("No guestroom PM tasks stored for this quarter.", "No hay tareas de PM de habitaciones guardadas este trimestre.")) + "</p>";
    if (!model.empty && programs.length) {
      body = programs.map(function (row) {
        var pace = row.pace === "behind" ? L("Behind", "Atrasado") : (row.pace === "on_pace" ? L("On pace", "Al día") : "");
        var name = L(row.title_en || "Guestrooms", row.title_es || "Habitaciones");
        return "<p><b>" + esc(row.done + "/" + row.total) + "</b> " + esc(name) + (pace ? " · " + esc(pace) : "") + "</p>";
      }).join("");
    }
    return '<section class="card hhq-stay" id="hhqPm"><h3>' + esc(title) + '</h3><p><small>' + esc(sub) + "</small></p>" + body + '<button type="button" class="btn2" onclick="go(\'pm\')">' + esc(L("Open preventive maintenance", "Abrir mantenimiento preventivo")) + "</button></section>";
  }

  var api = {
    todayModel: todayModel,
    kpiHtml: kpiHtml,
    portfolioRow: portfolioRow,
    hotelsFor: hotelsFor,
    slotFor: slotFor,
    cardIsEmpty: cardIsEmpty,
    urgentItems: urgentItems,
    homeMode: homeMode,
    dataCards: dataCards,
    compareColumns: compareColumns,
    sparkPath: sparkPath,
    opsSections: opsSections,
    isFrontDeskRole: isFrontDeskRole,
    fdHomeOrder: fdHomeOrder,
    isShuttleStatus: isShuttleStatus,
    isPtsSurface: isPtsSurface,
    fdTipsHtml: fdTipsHtml,
    fdNewRequestHtml: fdNewRequestHtml,
    fdGuestRequestHtml: fdGuestRequestHtml,
    fdIssuesHtml: fdIssuesHtml,
    fdSalesLeadHtml: fdSalesLeadHtml,
    fdActionsHtml: fdActionsHtml,
    gmHomeOrder: gmHomeOrder,
    leaderKpiModel: leaderKpiModel,
    oooCardHtml: oooCardHtml,
    guestIssueCardHtml: guestIssueCardHtml,
    checklistLinkHtml: checklistLinkHtml,
    hidesReservationHome: hidesReservationHome,
    corporateSurface: corporateSurface,
    canOpenTab: canOpenTab,
    liveCanOpenTab: liveCanOpenTab,
    openIssues: openIssues,
    issuesOnclick: issuesOnclick,
    openRooms: openRooms,
    roomsOnclick: roomsOnclick,
    countOutOfOrder: countOutOfOrder,
    outOfOrderText: outOfOrderText,
    formatAdr: formatAdr,
    moveText: moveText,
    seesRevenue: seesRevenue,
    kpiHtml: kpiHtml,
    statCardHtml: statCardHtml,
    compareCellHtml: compareCellHtml,
    hotelRowHtml: hotelRowHtml,
    applyDeepCleanRows: applyDeepCleanRows,
    deepCleanForHome: deepCleanForHome,
    deepCleanModel: deepCleanModel,
    deepCleanCardHtml: deepCleanCardHtml,
    pmCompletionCardHtml: pmCompletionCardHtml
  };
  root.HHQHome = api;
  root.hhqOpenIssues = function (opts, env) { return openIssues(opts, env); };
  root.hhqOpenRooms = function (opts, env) { return openRooms(opts, env); };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined" || typeof V === "undefined") return;

  var folding = false;
  var PLACE = /no requests yet|aún no hay solicitudes|nothing here yet|nada aquí todavía|no alerts|nothing urgent|nada urgente|none yet|none right now|nada por ahora|no meetings today|no hay reuniones|no open punch/i;

  function roleNow() {
    try { return authRole() || S.role || ""; } catch (e) { return (typeof S !== "undefined" && S.role) || ""; }
  }
  function can(cap) {
    try { if (root.HHQ && HHQ.can) return !!HHQ.can(roleNow(), cap); } catch (e) {}
    return false;
  }
  function featureOn(hotel, feature) {
    try { if (root.HotelFeatures && HotelFeatures.on) return HotelFeatures.on(hotel, feature) !== false; } catch (e) {}
    return true;
  }
  function corporatePortfolio() {
    if (!can("see.allHotels")) return false;
    var role = "";
    try { role = (typeof S !== "undefined" && S.role) || ""; } catch (e) { role = ""; }
    if (role && !corporateSurface(role)) return false;
    return !S.hhqDrill;
  }
  root.HHQHome.corporatePortfolioNow = corporatePortfolio;
  function seenHotels() {
    var own = "";
    try { var u = meUser(); own = (u && u.hotel) || ""; } catch (e) {}
    var all = Object.keys(typeof HOTELS !== "undefined" ? HOTELS : {});
    return hotelsFor(roleNow(), own, all, function (role, hotelOwn, hotel) {
      try { if (root.HHQ && HHQ.seesHotel) return HHQ.seesHotel(role, hotelOwn, hotel); } catch (e) {}
      return can("see.allHotels") || !hotelOwn || hotelOwn === hotel;
    });
  }
  function snapOf(hotel) {
    var bag = (typeof S !== "undefined" && S.h) ? S.h[hotel] : null;
    if (!bag) return null;
    var rooms = bag.rooms || [];
    var openWo = (bag.wo || []).filter(function (w) { return w.s !== "Done"; }).length;
    var esc = (bag.esc || []).filter(function (x) { return x.st !== "Resolved" && x.st !== "Acknowledged"; }).length;
    var F = root.FeedFreshness;
    var stale = !!(F && F.isStaleFor && F.isStaleFor("hotelkey_live", hotel));
    var live = F && F.occupancyOf ? F.occupancyOf(hotel) : null;
    var picked = F && F.pickDisplayOccupancy
      ? F.pickDisplayOccupancy(live, bag.fc && bag.fc[0], {
          stale: stale,
          demo: F.demoNow && F.demoNow()
        })
      : (live && live.occ != null ? live : null);
    var occ = picked && picked.occ != null ? picked.occ : null;
    var arr = picked && picked.arrivals != null ? picked.arrivals : null;
    var arrRemaining = picked && picked.arrivalsRemaining != null ? picked.arrivalsRemaining : (live && live.arrivalsRemaining != null ? live.arrivalsRemaining : null);
    var dep = picked && picked.departures != null ? picked.departures : (live && live.departures != null ? live.departures : null);
    var depRemaining = picked && picked.departuresRemaining != null ? picked.departuresRemaining : (live && live.departuresRemaining != null ? live.departuresRemaining : null);
    var adr = picked && picked.adr != null ? picked.adr : (live && live.adr != null ? live.adr : null);
    if (occ != null && F && F.formatOccPct) occ = Number(picked.occ);
    var occNote = "";
    if (stale && F && F.staleNote) {
      var last = F.lastUpdatedFor ? F.lastUpdatedFor("hotelkey_live", hotel) : (picked && picked.observedAt);
      occNote = F.staleNote(last, typeof LANG !== "undefined" ? LANG : "en").text;
    }
    var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
    var bookedToday = F && F.bookedTodayDisplay ? F.bookedTodayDisplay(hotel, lang) : null;
    var noLiveFeed = occ == null && !(F && F.demoNow && F.demoNow()) && (!F || !F.hasLiveFeed || !F.hasLiveFeed(hotel));
    var out = countOutOfOrder(rooms);
    var liveOoo = live && live.ooo != null ? live.ooo : null;
    var liveOos = live && live.oos != null ? live.oos : null;
    var ooo = rooms.length ? out.ooo : (liveOoo != null ? liveOoo : out.ooo);
    var oos = rooms.length ? out.oos : (liveOos != null ? liveOos : out.oos);
    return {
      openWo: openWo,
      dirty: rooms.filter(function (x) { return /D$/.test(x.s || ""); }).length,
      ready: rooms.filter(function (x) { return x.s === "VC" || x.s === "OC"; }).length,
      rfi: rooms.filter(function (x) { return x.s === "RFI"; }).length,
      esc: esc,
      occ: occ,
      arr: arr,
      arrRemaining: arrRemaining,
      dep: dep,
      depRemaining: depRemaining,
      adr: adr,
      ooo: ooo,
      oos: oos,
      issues: openWo + esc,
      occNote: occNote,
      bookedToday: bookedToday,
      noLiveFeed: noLiveFeed,
      occText: occ == null ? (noLiveFeed ? L("No live feed", "Sin datos en vivo") : "") : ""
    };
  }
  function liveSnap() {
    var hotel = S.hotel;
    var base = snapOf(hotel) || {};
    var role = S.role;
    base.shuttle = featureOn(hotel, "shuttle") && (hotel === "MSPAM" || hotel === "MSPMS");
    if (role === "Maintenance" || role === "Shuttle Driver" || role === "House Person" || role === "Laundry Attendant" || role === "Breakfast Attendant") {
      try { base.check = typeof lpct === "function" ? lpct(role) : 0; } catch (e) { base.check = 0; }
    }
    if (role === "Shuttle Driver") {
      try { base.runs = typeof SH === "function" ? SH().runs.filter(function (x) { return x.st !== "Complete"; }).length : 0; } catch (e2) { base.runs = 0; }
    }
    if (role === "House Person" || role === "Laundry Attendant" || role === "Breakfast Attendant") {
      try { base.openReq = typeof myReqs === "function" ? myReqs().filter(function (x) { return x.st !== "Done"; }).length : 0; } catch (e3) { base.openReq = 0; }
    }
    if (role === "Housekeeper") {
      var me = "";
      try { me = cw(); } catch (e5) { me = ""; }
      var rooms = ((S.h || {})[hotel] || {}).rooms || [];
      var mine = rooms.filter(function (x) { return x.hk === me && ((/VD|OD|RFI/).test(x.s || "") || x.x || x.t1); });
      base.done = mine.filter(function (x) { return x.t1 || x.s === "RFI"; }).length + "/" + mine.length;
      base.progress = mine.filter(function (x) { return x.t0 && !x.t1; }).length;
      base.dnd = mine.filter(function (x) { return x.x; }).length;
    }
    return base;
  }
  function overduePm() {
    var n = 0;
    if (typeof eqList === "function") n += eqList().filter(function (e) { return e.od; }).length;
    if (typeof pmToday === "function") n += pmToday().filter(function (x) { return x.od && !x.done; }).length;
    return n;
  }
  function overdueWo() {
    var bag = (S.h || {})[S.hotel] || {};
    var today = typeof ld === "function" ? ld() : "";
    return (bag.wo || []).filter(function (w) {
      if (!w || w.s === "Done") return false;
      if (w.od || w.overdue) return true;
      return !!(w.due && today && String(w.due) < today);
    }).length;
  }
  function overdueTasks(role) {
    if (typeof ITEMS !== "function" || typeof od !== "function") return 0;
    return ITEMS().filter(function (it) {
      if (!od(it)) return false;
      var grp = String(it.grp || "");
      if (role === "GM" || role === "AGM") return grp.indexOf("GM") === 0;
      if (role === "Front Desk") return it.def === "Front Desk" || grp.indexOf("Front Desk") === 0;
      if (role === "Housekeeping") return it.def === "Housekeeping" || grp.indexOf("Housekeeping") === 0;
      if (role === "Maintenance") return it.def === "Maintenance" || grp.indexOf("Maintenance") === 0;
      return it.def === role || grp.indexOf(role) === 0;
    }).length;
  }
  function lateRush(role) {
    var allowed = role === "Housekeeper" || can("rush.see");
    if (!allowed || typeof rushList !== "function" || typeof rushLate !== "function") return 0;
    var rows = rushList().filter(rushLate);
    if (role === "Housekeeper") {
      var me = "";
      try { me = cw(); } catch (e) { me = ""; }
      rows = rows.filter(function (r) { return !r.hk || r.hk === me; });
    }
    return rows.length;
  }
  function seesPm() {
    try {
      if (typeof tilesFor === "function" && (tilesFor(S.role) || []).indexOf("pm") >= 0) return true;
    } catch (e) {}
    return S.role === "GM" || S.role === "Maintenance" || can("pm.manage");
  }
  function realRows(el) {
    var n = 0;
    el.querySelectorAll(".li, .td-row, .mt-line, .miss-row, .rhline, .gs-jump, .tile, tbody tr").forEach(function (row) {
      var text = (row.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || PLACE.test(text)) return;
      n++;
    });
    return n;
  }
  function isQuiet(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.id === "hhqFocus" || el.id === "uxHero" || el.id === "hhqToday") return false;
    if (el.id === "hhqDeep" || el.id === "hhqPm") return false;
    if (el.classList && el.classList.contains("ux-sec")) return true;
    var badge = el.querySelector(".badge");
    var badgeN = badge ? parseInt(badge.textContent, 10) : null;
    var countEl = el.id === "mtMgrHome" ? el.querySelector("b") : null;
    return cardIsEmpty({
      id: el.id,
      rows: realRows(el),
      badge: badge && (badge.classList.contains("zero") || badgeN === 0) ? 0 : (badge ? badgeN : null),
      count: countEl ? parseInt(countEl.textContent, 10) || 0 : null,
      text: (el.textContent || "").replace(/\s+/g, " ").trim(),
      controls: !!el.querySelector("input, textarea, select, img, canvas, table")
    });
  }
  function titleOf(el) {
    if (el.id === "slRollup" || el.id === "slHome") {
      var heading = el.querySelector("h3, h2");
      if (heading && heading.textContent.trim()) return heading.textContent.replace(/\s+/g, " ").trim().slice(0, 72);
      return L("Sales leads", "Prospectos");
    }
    if (el.classList.contains("grid")) return L("Screens", "Pantallas");
    if (el.classList.contains("onc-home") || el.id === "oncMe") return L("On the clock", "En el reloj");
    if (el.id === "deviceNote") return L("Saved on this device", "Guardado en este aparato");
    if (el.id === "pwaInstall") return L("Install HotelHQ", "Instalar HotelHQ");
    if (el.classList.contains("fm-home")) return L("Floor map", "Mapa del piso");
    var head = el.querySelector("h2, h3");
    var text = (head ? head.textContent : el.textContent) || "";
    text = text.replace(/\s+/g, " ").trim();
    return text.slice(0, 72) || L("Details", "Detalle");
  }
  function wrap(el) {
    if (!el || el.tagName === "DETAILS") return el;
    var box = document.createElement("details");
    box.className = "hhq-fold";
    var sum = document.createElement("summary");
    sum.textContent = titleOf(el);
    box.appendChild(sum);
    box.appendChild(el);
    return box;
  }
  function meetingUrgent() {
    var feature = featureOn(S.hotel, "meetings");
    var allowed = can("meetings");
    if (!feature || !allowed) return [];
    var items = [];
    var day = document.getElementById("mtDayBanner");
    if (day) {
      [].forEach.call(day.querySelectorAll(".mt-line"), function (line, i) {
        if (i > 2) return;
        var name = ((line.querySelector("b") || {}).textContent || "").trim() || L("Meeting", "Reunión");
        var spans = [].map.call(line.querySelectorAll("span"), function (s) { return (s.textContent || "").trim(); });
        var label = L("Meeting today", "Reunión hoy") + " · " + name;
        if (spans[0]) label += " · " + spans[0];
        if (spans[1]) label += " · " + spans[1];
        items.push({ label: label, onclick: line.getAttribute("onclick") || "go('meetings')" });
      });
    }
    if (!items.length) {
      var mgr = document.getElementById("mtMgrHome");
      var n = mgr ? parseInt(((mgr.querySelector("b") || {}).textContent || "0"), 10) || 0 : 0;
      if (urgentItems({ featureMeet: true, canMeet: true, meetings: n }).some(function (it) { return it.kind === "meeting"; })) {
        items.push({ label: n + " " + L("meetings today", "reuniones hoy"), onclick: "go('meetings')" });
      }
    }
    return items;
  }
  function loopFollowUps() {
    if (typeof giLoopQueue !== "function") return [];
    try {
      return giLoopQueue().filter(function (g) { return g && g.room; }).map(function (g) {
        return {
          label: L("Close the loop with room ", "Cierra el ciclo con la hab. ") + g.room,
          onclick: "go('gi')"
        };
      });
    } catch (e) { return []; }
  }
  function urgentButtons() {
    var role = S.role;
    var items = loopFollowUps().concat(meetingUrgent());
    var where = corporatePortfolio() ? S.hotel + " · " : "";
    var pmOk = seesPm();
    urgentItems({
      overdueWo: overdueWo(),
      overduePm: pmOk ? overduePm() : 0,
      seesPm: pmOk,
      overdueTasks: overdueTasks(role),
      lateRush: lateRush(role),
      meetings: 0
    }).forEach(function (it) {
      if (it.kind === "wo") items.push({ label: it.n + " " + L("overdue work orders", "órdenes atrasadas"), onclick: "go('wo')" });
      if (it.kind === "pm") items.push({ label: it.n + " " + L("overdue work", "trabajo atrasado"), onclick: "go('pm')" });
      if (it.kind === "task") items.push({ label: it.n + " " + L("overdue tasks", "tareas atrasadas"), onclick: "go('" + (role === "GM" || role === "AGM" ? "gmc" : "check") + "')" });
      if (it.kind === "rush") items.push({ label: it.n + " " + L("overdue rush rooms", "cuartos urgentes atrasados"), onclick: "go('rushq')" });
    });
    if (where) items.forEach(function (item) { item.label = where + item.label; });
    return items;
  }
  function hotelButtons() {
    return seenHotels().map(function (code) {
      var full = (typeof HOTELS !== "undefined" && HOTELS[code]) || code;
      var parts = String(full).split(" · ");
      var row = portfolioRow(code, parts[1] || "", snapOf(code));
      row.brand = parts[0] || code;
      return hotelRowHtml(row);
    }).join("");
  }
  function finite(v) {
    if (v == null || v === "") return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function avgOf(list) {
    var nums = (list || []).map(finite).filter(function (n) { return n != null; });
    if (!nums.length) return null;
    return nums.reduce(function (s, n) { return s + n; }, 0) / nums.length;
  }
  function fmtSignedHours(n) {
    if (n == null || !isFinite(Number(n))) return null;
    var v = Math.round(Number(n) * 10) / 10;
    return (v > 0 ? "+" : "") + v + "h";
  }
  function fmtPct(n) {
    if (n == null || !isFinite(Number(n))) return null;
    return String(Math.round(Number(n))) + "%";
  }
  function money(n) {
    if (n == null || !isFinite(Number(n))) return null;
    return "$" + (Math.round(Number(n) * 100) / 100).toFixed(2);
  }
  var scoreMemo = null;
  var leadMemo = null;
  function liveApp() {
    try { if (typeof authMode !== "undefined" && authMode === "live") return true; } catch (e) {}
    try { if (root.HOTELHQ_CONFIG && String(root.HOTELHQ_CONFIG.mode) === "live") return true; } catch (e2) {}
    return false;
  }
  function scoreBundle() {
    var day = new Date().toISOString().slice(0, 10);
    if (scoreMemo && scoreMemo.day === day) return scoreMemo.data;
    if (!root.GuestScores || !GuestScores.buildDemo) return null;
    try {
      scoreMemo = { day: day, data: GuestScores.buildDemo(day) };
      return scoreMemo.data;
    } catch (e) { return null; }
  }
  function leadBundle() {
    var day = new Date().toISOString().slice(0, 10);
    if (leadMemo && leadMemo.day === day) return leadMemo.data;
    if (!root.SalesLeads || !SalesLeads.buildDemo || !SalesLeads.rollup) return null;
    try {
      leadMemo = { day: day, data: SalesLeads.buildDemo(day) };
      return leadMemo.data;
    } catch (e2) { return null; }
  }
  function hotelFacts(code) {
    var bag = (typeof S !== "undefined" && S.h) ? (S.h[code] || {}) : {};
    var fc = bag.fc || [];
    var first = fc[0] || {};
    var F = root.FeedFreshness;
    var live = F && F.occupancyOf ? F.occupancyOf(code) : null;
    var picked = F && F.pickDisplayOccupancy
      ? F.pickDisplayOccupancy(live, first, {
          stale: F.isStaleFor && F.isStaleFor("hotelkey_live", code),
          demo: F.demoNow && F.demoNow()
        })
      : (live && finite(live.occ) != null ? live : null);
    var occ = picked && finite(picked.occ) != null ? finite(picked.occ) : null;
    var liveAdr = live && finite(live.adr) != null ? finite(live.adr) : (picked && finite(picked.adr) != null ? finite(picked.adr) : null);
    var adr = liveAdr != null ? liveAdr : (first.adr != null && first.adr !== "" ? finite(first.adr) : (bag.adr != null ? finite(bag.adr) : null));
    var revpar = first.revpar != null && first.revpar !== "" ? finite(first.revpar) : (bag.revpar != null ? finite(bag.revpar) : null);
    var series = (picked && picked.source === "demo")
      ? fc.map(function (row) { return row && row.occ != null ? finite(row.occ) : null; }).filter(function (n) { return n != null; })
      : (occ != null ? [occ] : []);
    var occHint = "";
    if (F && F.isStaleFor && F.isStaleFor("hotelkey_live", code) && F.staleNote) {
      occHint = F.staleNote(F.lastUpdatedFor ? F.lastUpdatedFor("hotelkey_live", code) : (picked && picked.observedAt), typeof LANG !== "undefined" ? LANG : "en").text;
    }
    var labor = null;
    if (bag.labor && bag.labor.length) {
      labor = bag.labor.reduce(function (sum, row) {
        return sum + (finite(row.a) || 0) - (finite(row.p) || 0);
      }, 0);
    }
    if (F && F.isStaleFor && F.isStaleFor("labor_he", code)) labor = null;
    var openWo = bag.wo ? bag.wo.filter(function (w) { return w && w.s !== "Done"; }).length : null;
    var score = null;
    var goal = null;
    if (featureOn(code, "guest_scores") && !liveApp()) {
      var packed = scoreBundle();
      if (packed && root.GuestScores && GuestScores.summarize) {
        var today = scoreMemo.day;
        var sum = GuestScores.summarize(packed.surveys, today, code, "itr", "topbox");
        if (sum && sum.wave && sum.wave.n > 0 && sum.wave.value != null) score = sum.wave.value;
        if (GuestScores.monthRows) {
          var months = GuestScores.monthRows(packed.surveys, packed.goals, today, code, "itr", "topbox");
          for (var i = months.length - 1; i >= 0; i--) {
            if (months[i].goal != null) { goal = months[i].goal; break; }
          }
        }
      }
    }
    var leads = null;
    var hours = null;
    if (featureOn(code, "sales_leads") && !liveApp()) {
      var leadsData = leadBundle();
      if (leadsData) {
        var rolled = SalesLeads.rollup(leadsData.leads, [code]);
        var row = rolled && rolled[0];
        if (row) {
          leads = row.total;
          hours = row.avgHours;
        }
      }
    } else if (featureOn(code, "sales_leads") && root.SalesLeads && SalesLeads.currentState && SalesLeads.rollup) {
      var stored = null;
      try { stored = SalesLeads.currentState(); } catch (eLead) { stored = null; }
      if (stored && stored.origin === "supabase") {
        var liveRolled = SalesLeads.rollup(stored.leads, [code]);
        var liveRow = liveRolled && liveRolled[0];
        if (liveRow) {
          leads = liveRow.total;
          hours = liveRow.avgHours;
        }
      }
    }
    if (F && F.isStaleFor && F.isStaleFor("guest_survey", code)) score = null;
    var rooms = bag.rooms || [];
    var out = countOutOfOrder(rooms);
    var liveOoo = live && live.ooo != null ? live.ooo : null;
    var liveOos = live && live.oos != null ? live.oos : null;
    var ooo = rooms.length ? out.ooo : (liveOoo != null ? liveOoo : out.ooo);
    var oos = rooms.length ? out.oos : (liveOos != null ? liveOos : out.oos);
    return {
      code: code,
      occ: occ,
      occHint: occHint,
      noLiveFeed: occ == null && !(F && F.demoNow && F.demoNow()) && (!F || !F.hasLiveFeed || !F.hasLiveFeed(code)),
      adr: adr,
      revpar: revpar,
      series: series,
      labor: labor,
      openWo: openWo,
      ooo: ooo,
      oos: oos,
      oooHint: occHint,
      score: score,
      goal: goal,
      leads: leads,
      hours: hours
    };
  }
  function dataBoardHtml() {
    var hotels = seenHotels();
    var facts = hotels.map(hotelFacts);
    var cards = dataCards({
      occ: (root.FeedFreshness && FeedFreshness.formatOccPct && FeedFreshness.formatOccPct(avgOf(facts.map(function (f) { return f.occ; })))) || fmtPct(avgOf(facts.map(function (f) { return f.occ; }))),
      adr: money(avgOf(facts.map(function (f) { return f.adr; }))),
      revpar: money(avgOf(facts.map(function (f) { return f.revpar; }))),
      laborVar: fmtSignedHours((function () {
        var rows = facts.filter(function (f) { return f.labor != null; });
        if (!rows.length) return null;
        return rows.reduce(function (s, f) { return s + f.labor; }, 0);
      })()),
      openWo: (function () {
        var rows = facts.filter(function (f) { return f.openWo != null; });
        if (!rows.length) return null;
        return String(rows.reduce(function (s, f) { return s + f.openWo; }, 0));
      })(),
      ooo: (function () {
        var rows = facts.filter(function (f) { return f.ooo != null || f.oos != null; });
        if (!rows.length) return null;
        return outOfOrderText(
          rows.reduce(function (s, f) { return s + (f.ooo || 0); }, 0),
          rows.reduce(function (s, f) { return s + (f.oos || 0); }, 0)
        );
      })(),
      oooHint: (function () {
        var notes = facts.map(function (f) { return f.oooHint; }).filter(Boolean);
        return notes.length ? notes[0] : "";
      })(),
      score: (function () {
        var n = avgOf(facts.map(function (f) { return f.score; }));
        return n == null ? null : (Math.round(n * 10) / 10).toFixed(1) + "%";
      })(),
      scoreHint: (function () {
        var n = avgOf(facts.map(function (f) { return f.goal; }));
        return n == null ? "" : L("Goal", "Meta") + " " + (Math.round(n * 10) / 10).toFixed(1) + "%";
      })(),
      leads: (function () {
        var rows = facts.filter(function (f) { return f.leads != null; });
        if (!rows.length) return null;
        return String(rows.reduce(function (s, f) { return s + f.leads; }, 0));
      })(),
      avgHours: (function () {
        var n = avgOf(facts.map(function (f) { return f.hours; }));
        if (n == null) return null;
        return root.SalesLeads && SalesLeads.formatHours ? SalesLeads.formatHours(n) : (Math.round(n * 10) / 10).toFixed(1);
      })()
    });
    var display = facts.map(function (f) {
      var full = (typeof HOTELS !== "undefined" && HOTELS[f.code]) || f.code;
      var parts = String(full).split(" · ");
      var scoreText = f.score == null ? null : (Math.round(f.score * 10) / 10).toFixed(1) + "%";
      if (scoreText && f.goal != null) scoreText += " · " + (Math.round(f.goal * 10) / 10).toFixed(1) + "%";
      return {
        code: f.code,
        name: parts[1] || "",
        series: f.series,
        occ: f.occ == null
          ? (f.noLiveFeed ? L("No live feed", "Sin datos en vivo") : null)
          : ((root.FeedFreshness && FeedFreshness.formatOccPct && FeedFreshness.formatOccPct(f.occ)) || (String(f.occ) + "%")),
        adr: money(f.adr),
        revpar: money(f.revpar),
        labor: fmtSignedHours(f.labor),
        wo: f.openWo == null ? null : String(f.openWo),
        ooo: (f.ooo == null && f.oos == null) ? null : outOfOrderText(f.ooo, f.oos),
        score: scoreText,
        leads: f.leads == null ? null : String(f.leads),
        hours: f.hours == null ? null : (root.SalesLeads && SalesLeads.formatHours ? SalesLeads.formatHours(f.hours) : String(f.hours))
      };
    });
    var cols = compareColumns(display);
    var kpi = cards.length ? "<div class=\"hhq-kpis hhq-stat\" id=\"hhqStat\">" + cards.map(function (card) {
      return statCardHtml(card);
    }).join("") + "</div>" : "";
    var sparks = display.filter(function (row) { return sparkPath(row.series); });
    var spark = sparks.length ? "<div class=\"hhq-sparks\" id=\"hhqSparks\">" + sparks.map(function (row) {
      var d = sparkPath(row.series);
      return "<button type=\"button\" class=\"hhq-spark\" onclick=\"hhqOpenHotel('" + esc(row.code) + "')\"><b>" + esc(row.code) + "</b><svg viewBox=\"0 0 112 28\" width=\"112\" height=\"28\" aria-hidden=\"true\"><path d=\"" + d + "\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg><span>" + esc(row.occ || "") + "</span></button>";
    }).join("") + "</div>" : "";
    var table = display.length ? "<div class=\"hhq-scroll\"><table class=\"hhq-cmp\" id=\"hhqCompare\"><thead><tr><th>" + esc(L("Hotel", "Hotel")) + "</th>" + cols.map(function (col) {
      return "<th>" + esc(L(col.en, col.es)) + "</th>";
    }).join("") + "</tr></thead><tbody>" + display.map(function (row) {
      return "<tr><td><button type=\"button\" class=\"hhq-hotel-link\" onclick=\"hhqOpenHotel('" + esc(row.code) + "')\"><b>" + esc(row.code) + "</b><small>" + esc(row.name) + "</small></button></td>" + cols.map(function (col) {
        return compareCellHtml(row, col);
      }).join("") + "</tr>";
    }).join("") + "</tbody></table></div>" : "";
    if (!kpi && !spark && !table) return "";
    return "<div class=\"hhq-board\" id=\"hhqData\"><p class=\"hhq-day\">" + esc(L("Portfolio", "Portafolio")) + "</p>" + kpi + spark + table + "</div>";
  }
  function labelOf(it) {
    var label = it && it.label;
    try { if (typeof bi === "function") return String(bi(label) || ""); } catch (e) {}
    if (Array.isArray(label)) return String(label[0] || "");
    if (label && typeof label === "object") return String(label.en || label.es || "");
    return String(label || "");
  }
  function opsModel() {
    var bag = (S.h || {})[S.hotel] || {};
    var tasks = [];
    try {
      if (typeof myReqs === "function") {
        myReqs().filter(function (row) { return row && row.st !== "Done"; }).slice(0, 4).forEach(function (row) {
          tasks.push(String(row.text || row.t || L("Request", "Solicitud")));
        });
      }
    } catch (e) {}
    if (S.role === "Housekeeper") {
      var me = "";
      try { me = cw(); } catch (e2) { me = ""; }
      (bag.rooms || []).filter(function (room) {
        return room.hk === me && (/D$|RFI/.test(room.s || "")) && !room.t1;
      }).slice(0, 4).forEach(function (room) {
        tasks.push(L("Room", "Cuarto") + " " + room.n);
      });
    }
    var checks = [];
    if (typeof ITEMS === "function" && typeof isD === "function") {
      checks = ITEMS().filter(function (it) {
        if (S.role !== "GM" && String(it.key || "").indexOf("GM-") === 0) return false;
        var grp = String(it.grp || "");
        var mine = it.def === S.role || grp.indexOf(S.role) === 0 || (S.role === "GM" && grp.indexOf("GM") === 0);
        if (!mine) return false;
        try { return !isD(it.key, it.per); } catch (err) { return false; }
      }).slice(0, 4).map(labelOf).filter(Boolean);
    }
    var notes = (bag.notes || []).slice(0, 2).map(function (note) {
      return { title: String(note.sh || ""), text: String(note.t || "") };
    }).filter(function (note) { return note.text; });
    var orders = (bag.wo || []).filter(function (row) { return row && row.s !== "Done"; }).slice(0, 4).map(function (row) {
      return { room: String(row.room || ""), text: String(row.t || ""), status: String(row.s || ""), pri: String(row.p || "") };
    });
    var rooms = bag.rooms || [];
    return { tasks: tasks, rooms: rooms, notes: notes, orders: orders, checks: checks };
  }
  function opsPanelHtml() {
    var model = opsModel();
    var keys = opsSections(model);
    if (!keys.length) return "";
    var statusName = {
      VC: ["Vacant clean", "Vacío limpio"],
      VD: ["Vacant dirty", "Vacío sucio"],
      OC: ["Occupied clean", "Ocupado limpio"],
      OD: ["Occupied dirty", "Ocupado sucio"],
      OOO: ["Out of order", "Fuera de servicio"],
      RFI: ["Ready to inspect", "Listo p/ inspección"]
    };
    function jump(id, en, es) {
      return "<button type=\"button\" class=\"hhq-jump\" onclick=\"go('" + id + "')\">" + esc(L(en, es)) + "</button>";
    }
    var blocks = {
      tasks: function () {
        return "<section id=\"hhqTasks\"><div class=\"hhq-hd\"><h3>" + esc(L("Today's tasks", "Tareas de hoy")) + "</h3>" + jump("my", "Open", "Abrir") + "</div><ul>" + model.tasks.map(function (line) {
          return "<li>" + esc(line) + "</li>";
        }).join("") + "</ul></section>";
      },
      rooms: function () {
        var counts = {};
        model.rooms.forEach(function (room) {
          var key = room.s || "";
          if (!key) return;
          counts[key] = (counts[key] || 0) + 1;
        });
        var pills = Object.keys(counts).map(function (key) {
          var name = statusName[key] || [key, key];
          return "<span class=\"pill " + esc(key) + "\">" + esc(counts[key] + " " + L(name[0], name[1])) + "</span>";
        }).join("");
        if (!pills) return "";
        return "<section id=\"hhqRooms\"><div class=\"hhq-hd\"><h3>" + esc(L("Room status", "Estado de cuartos")) + "</h3>" + jump("rooms", "Board", "Tablero") + "</div><div class=\"hhq-pills\">" + pills + "</div></section>";
      },
      notes: function () {
        return "<section id=\"hhqNotes\"><div class=\"hhq-hd\"><h3>" + esc(L("Shift notes", "Notas de turno")) + "</h3>" + jump("notes", "Open", "Abrir") + "</div>" + model.notes.map(function (note) {
          return "<p><b>" + esc(note.title) + "</b> " + esc(note.text) + "</p>";
        }).join("") + "</section>";
      },
      orders: function () {
        return "<section id=\"hhqOrders\"><div class=\"hhq-hd\"><h3>" + esc(L("Work orders", "Órdenes")) + "</h3>" + jump("wo", "Open", "Abrir") + "</div><ul>" + model.orders.map(function (row) {
          var cls = row.status === "Done" ? "VC" : row.status === "In Progress" ? "OD" : (row.pri === "High" ? "VD" : "OC");
          var pill = "<span class=\"pill " + cls + "\">" + esc(row.status || row.pri || "") + "</span> ";
          return "<li>" + pill + "<b>" + esc(row.room) + "</b> " + esc(row.text) + "</li>";
        }).join("") + "</ul></section>";
      },
      checks: function () {
        var all = typeof canSeeAllChecklists === "function" && canSeeAllChecklists();
        var open = all ? jump("check", "Open", "Abrir") : "";
        var lines = (model.checks && model.checks.length) ? "<ul>" + model.checks.map(function (line) {
          return "<li>" + esc(line) + "</li>";
        }).join("") + "</ul>" : "";
        if (!all && !lines) return "";
        return "<section id=\"hhqChecks\"><div class=\"hhq-hd\"><h3>" + esc(L("Checklists", "Listas")) + "</h3>" + open + "</div>" + lines + "</section>";
      }
    };
    return "<div class=\"hhq-ops\" id=\"hhqOps\">" + keys.map(function (key) {
      return blocks[key] ? blocks[key]() : "";
    }).join("") + "</div>";
  }
  function placeCapture(top) {
    if (!(root.RevenueCapture && RevenueCapture.homeHtml)) return;
    var html = RevenueCapture.homeHtml();
    if (!html) return;
    var todayBox = top && top.querySelector ? top.querySelector("#hhqToday") : null;
    if (!todayBox) {
      if (top && top.insertAdjacentHTML) top.insertAdjacentHTML("beforeend", html);
      return;
    }
    var anchor = todayBox.querySelector(".hhq-kpis") || todayBox.querySelector("#hhqStat") || todayBox.querySelector("#hhqCompare") || todayBox.querySelector("#hhqSparks");
    if (anchor) anchor.insertAdjacentHTML("afterend", html);
    else todayBox.insertAdjacentHTML("beforeend", html);
  }
  function arrivalOnHome() {
    var role = roleNow();
    if (hidesReservationHome(role)) return false;
    if (root.GuestRequests && GuestRequests.canSeeHome) return !!GuestRequests.canSeeHome(role);
    return true;
  }
  function isGmAgmHome() {
    var auth = roleNow();
    var surface = "";
    try { surface = (typeof S !== "undefined" && S.role) || ""; } catch (e) { surface = ""; }
    if (root.HHQBrief && HHQBrief.showHomeBrief) {
      return !!HHQBrief.showHomeBrief({
        authRole: auth,
        surfaceRole: surface || auth,
        portfolio: corporatePortfolio()
      });
    }
    if (auth !== "GM" && auth !== "AGM") return false;
    if (isFrontDeskRole(auth)) return false;
    if (corporatePortfolio()) return false;
    return true;
  }
  function guestIssueCounts() {
    var demo = true;
    try {
      if (typeof authMode !== "undefined" && authMode === "live") demo = false;
      if (root.HOTELHQ_CONFIG && String(root.HOTELHQ_CONFIG.mode) === "live") demo = false;
    } catch (e) { demo = true; }
    if (typeof giOpen !== "function") return { open: null, due: 0, example: false };
    var rows = [];
    var dueRows = [];
    try { rows = giOpen() || []; } catch (e2) { return { open: null, due: 0, example: false }; }
    try { if (typeof giDue === "function") dueRows = giDue() || []; } catch (e3) { dueRows = []; }
    function keep(list) {
      return (list || []).filter(function (row) { return row && (demo || !row.ex); });
    }
    rows = keep(rows);
    dueRows = keep(dueRows);
    return {
      open: rows.length,
      due: dueRows.length,
      example: !!(demo && rows.length && rows.every(function (row) { return row && row.ex; }))
    };
  }
  function liveTodayIso() {
    try {
      if (typeof ld === "function") {
        var day = String(ld() || "");
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
      }
    } catch (e) {}
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function liveDeepClean() {
    var state = { loaded: false, rooms: {}, cycle: 90, ex: 0 };
    try {
      if (root.QPX && typeof QPX.dcState === "function") state = QPX.dcState() || state;
      else if (typeof dcState === "function") state = dcState() || state;
    } catch (e) {}
    var live = false;
    try { live = typeof useRemote === "function" && !!useRemote(); } catch (e2) {}
    return deepCleanModel(deepCleanForHome(state, live), liveTodayIso());
  }
  function livePmCompletion() {
    var empty = { empty: true, programs: [] };
    if (!(root.HHQRoomPm && HHQRoomPm.guestroomCompletion) || typeof D !== "function") return empty;
    var bag;
    try { bag = D() || {}; } catch (e) { return empty; }
    var rooms = [];
    if (bag.roomNumbers && bag.roomNumbers.length) rooms = bag.roomNumbers.map(String);
    else rooms = (bag.rooms || []).map(function (r) { return r && r.n != null ? String(r.n) : ""; }).filter(Boolean);
    try {
      return HHQRoomPm.guestroomCompletion({
        asOf: liveTodayIso(),
        rooms: rooms,
        schedules: bag.pmSched || [],
        tasks: bag.pmTaskSlim || []
      }) || empty;
    } catch (e3) { return empty; }
  }
  function placeHkDeep(top) {
    if (!top || !top.insertAdjacentHTML) return;
    var role = "";
    try { role = S.role || ""; } catch (e) { role = ""; }
    if (role !== "Housekeeping") return;
    var html = deepCleanCardHtml(liveDeepClean());
    if (html) top.insertAdjacentHTML("beforeend", html);
  }
  function placeGmBrief(top) {
    if (!top || !top.insertAdjacentHTML || !isGmAgmHome()) return;
    var auditOpts = null;
    var auth = "";
    try { auth = authRole() || ""; } catch (e) { auth = ""; }
    if (auth === "Above Property" || auth === "JR Corporate" || auth === "above_property" || auth === "corporate") {
      var hotel = "";
      var surface = "";
      try { hotel = S.hotel || ""; surface = S.role || ""; } catch (e2) {}
      if (/^[A-Z0-9]+$/.test(String(hotel))) auditOpts = { hotel: hotel, role: surface === "AGM" ? "AGM" : "GM" };
    }
    var audit = (window.NightAudit && NightAudit.homeHtml) ? (NightAudit.homeHtml(auditOpts) || "") : "";
    var brief = (window.HHQBrief && HHQBrief.inlineHtml) ? (HHQBrief.inlineHtml() || "") : "";
    var checks = (window.DailyAssign && DailyAssign.homeHtml) ? (DailyAssign.homeHtml() || "") : "";
    if (!checks) checks = checklistLinkHtml();
    var ooo = oooCardHtml(liveSnap(), liveCanOpenTab);
    var gi = guestIssueCardHtml(guestIssueCounts());
    var cb = (window.Chargebacks && Chargebacks.homeHtml) ? (Chargebacks.homeHtml() || "") : "";
    var labor = (window.DailyLabor && DailyLabor.homeHtml) ? (DailyLabor.homeHtml() || "") : "";
    var deep = deepCleanCardHtml(liveDeepClean());
    var pm = pmCompletionCardHtml(livePmCompletion());
    // Night audit stays above Today. The scores card is inserted under the Today KPIs.
    var above = audit + brief + checks + ooo + gi + cb + labor + deep + pm;
    var todayBox = top.querySelector ? top.querySelector("#hhqToday") : null;
    if (above) {
      if (todayBox) todayBox.insertAdjacentHTML("beforebegin", above);
      else top.insertAdjacentHTML("afterbegin", above);
    }
    var ar = (window.AccountsReceivable && AccountsReceivable.homeHtml) ? (AccountsReceivable.homeHtml() || "") : "";
    var req = (window.GuestRequests && GuestRequests.homeSlotHtml) ? (GuestRequests.homeSlotHtml() || "") : "";
    var below = "<div id=\"hhqParkSlot\"></div>" + ar + req;
    if (todayBox) todayBox.insertAdjacentHTML("afterend", below);
    else top.insertAdjacentHTML("beforeend", below);
  }
  function buildTop(hi, search) {
    var section = document.createElement("section");
    section.id = "uxHero";
    section.className = "hhq-home " + (corporatePortfolio() ? "hhq-data-home" : "hhq-ops-home");
    var today = document.createElement("div");
    today.className = "hhq-today";
    today.id = "hhqToday";
    if (hi) today.appendChild(hi);
    if (corporatePortfolio()) {
      today.insertAdjacentHTML("beforeend", dataBoardHtml());
    } else {
      if (can("see.allHotels") && S.hhqDrill) {
        today.insertAdjacentHTML("beforeend", "<button type=\"button\" class=\"hhq-back\" onclick=\"hhqPortfolio()\">‹ " + esc(L("All hotels", "Todos los hoteles")) + "</button>");
      }
      var model = todayModel(S.role, liveSnap());
      if (isGmAgmHome()) model = leaderKpiModel(model);
      today.insertAdjacentHTML("beforeend", "<p class=\"hhq-day\">" + esc(L("Today", "Hoy")) + "</p>" + kpiHtml(model));
    }
    if (search) today.appendChild(search);
    section.appendChild(today);
    var urgent = urgentButtons();
    if (urgent.length) {
      var box = document.createElement("div");
      box.className = "hhq-urgent";
      box.id = "hhqUrgent";
      urgent.forEach(function (item) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = item.label;
        btn.setAttribute("onclick", item.onclick);
        box.appendChild(btn);
      });
      section.appendChild(box);
    }
    return section;
  }
  function placeActions(section, actions) {
    if (!actions.length) return;
    var grid = document.createElement("div");
    grid.className = "hhq-actions";
    grid.id = "hhqActions";
    actions.forEach(function (btn) { grid.appendChild(btn); });
    section.appendChild(grid);
  }
  function signedIn() {
    return typeof meUser === "function" && !!meUser();
  }
  function settingPin() {
    try { var u = meUser(); return !!(u && u.pin_reset_required); } catch (e) { return false; }
  }
  function fold() {
    if (folding || settingPin() || typeof S === "undefined" || S.tab !== "home" || !signedIn()) return;
    var app = document.getElementById("app");
    if (!app || app.querySelector("#hhqFocus")) return;
    folding = true;
    try {
      var kids = [].slice.call(app.children);
      var hero = document.getElementById("uxHero");
      var hi = hero ? hero.querySelector(".ux-hi") : null;
      var search = hero ? hero.querySelector(".ux-search") : null;
      var nextBtn = null;
      if (hero) {
        var pri = hero.querySelector(".ux-act.pri") || hero.querySelector(".ux-act");
        if (pri) nextBtn = pri.cloneNode(true);
        [].slice.call(hero.querySelectorAll(".ux-act, .ux-acts")).forEach(function (node) { node.remove(); });
        hero.removeAttribute("id");
      }
      var shell = document.createElement("div");
      shell.id = "hhqFocus";
      var top = buildTop(hi, search);
      var desk = isFrontDeskRole(S.role);
      var leader = isGmAgmHome();
      if (window.StaffBanners && StaffBanners.homeHtml) {
        var banHtml = StaffBanners.homeHtml();
        if (banHtml) {
          if (leader) {
            var banToday = top.querySelector("#hhqToday");
            if (banToday) banToday.insertAdjacentHTML("afterbegin", banHtml);
            else top.insertAdjacentHTML("afterbegin", banHtml);
          } else top.insertAdjacentHTML("afterbegin", banHtml);
        }
        try { if (StaffBanners.refresh) StaffBanners.refresh(); } catch (eBan) {}
      }
      if (!desk && !leader && arrivalOnHome() && window.GuestRequests && GuestRequests.homeHtml) {
        var reqHtml = GuestRequests.homeHtml();
        var todayBox = top.querySelector("#hhqToday");
        if (reqHtml && todayBox) {
          var hello = todayBox.querySelector(".ux-hi");
          if (hello) hello.insertAdjacentHTML("afterend", reqHtml);
          else todayBox.insertAdjacentHTML("afterbegin", reqHtml);
        }
      }
      if (desk) {
        var actions = document.createElement("div");
        actions.id = "hhqFdActions";
        actions.className = "hhq-fd-shortcuts";
        actions.innerHTML = fdActionsHtml();
        var todayFirst = top.querySelector("#hhqToday");
        if (todayFirst) todayFirst.insertAdjacentElement("afterend", actions);
        else top.insertBefore(actions, top.firstChild);
      }
      if (desk && window.HHQFdBrief && HHQFdBrief.homeHtml) {
        var briefHtml = HHQFdBrief.homeHtml();
        var actionBox = top.querySelector("#hhqFdActions");
        var todayBox = top.querySelector("#hhqToday");
        if (briefHtml && actionBox) actionBox.insertAdjacentHTML("afterend", briefHtml);
        else if (briefHtml && todayBox) todayBox.insertAdjacentHTML("afterend", briefHtml);
        else if (briefHtml) top.insertAdjacentHTML("afterbegin", briefHtml);
        try { if (HHQFdBrief.refresh) HHQFdBrief.refresh(); } catch (eBrief) {}
      }
      if (desk) {
        var cluster = document.createElement("div");
        cluster.id = "hhqFdShortcuts";
        cluster.className = "hhq-fd-shortcuts";
        cluster.insertAdjacentHTML("beforeend", fdTipsHtml());
        if (arrivalOnHome() && window.GuestRequests && GuestRequests.homeHtml) {
          var deskReq = GuestRequests.homeHtml();
          if (deskReq) cluster.insertAdjacentHTML("beforeend", deskReq);
        }
        top.appendChild(cluster);
      }
      if (leader) {
        placeGmBrief(top);
        if (window.DrawerCount && DrawerCount.homeHtml) top.insertAdjacentHTML("beforeend", DrawerCount.homeHtml());
        if (window.HHQDone && HHQDone.homeHtml) top.insertAdjacentHTML("beforeend", HHQDone.homeHtml());
        placeCapture(top);
        if (window.GuestComments && GuestComments.homeHtml) top.insertAdjacentHTML("beforeend", GuestComments.homeHtml());
      } else {
        placeHkDeep(top);
        if (window.DailyAssign && DailyAssign.homeHtml) top.insertAdjacentHTML("beforeend", DailyAssign.homeHtml());
        if (typeof canSeeAllChecklists === "function" && !canSeeAllChecklists() && window.MspweFdLists && MspweFdLists.homeCardsHtml) {
          var ownLists = MspweFdLists.homeCardsHtml();
          if (ownLists) top.insertAdjacentHTML("beforeend", ownLists);
        }
        if (window.DrawerCount && DrawerCount.homeHtml) top.insertAdjacentHTML("beforeend", DrawerCount.homeHtml());
        if (window.HHQDone && HHQDone.homeHtml) top.insertAdjacentHTML("beforeend", HHQDone.homeHtml());
        if (window.AccountsReceivable && AccountsReceivable.homeHtml) top.insertAdjacentHTML("beforeend", AccountsReceivable.homeHtml());
        if (window.Chargebacks && Chargebacks.homeHtml) top.insertAdjacentHTML("beforeend", Chargebacks.homeHtml());
        if (window.NightAudit && NightAudit.homeHtml) top.insertAdjacentHTML("beforeend", NightAudit.homeHtml());
        placeCapture(top);
        if (window.DailyLabor && DailyLabor.homeHtml) top.insertAdjacentHTML("beforeend", DailyLabor.homeHtml());
        if (window.GuestComments && GuestComments.homeHtml) top.insertAdjacentHTML("beforeend", GuestComments.homeHtml());
      }
      var pair = document.createElement("div");
      pair.className = "hhq-pair";
      pair.id = "hhqPair";
      if (window.HHQNotes && HHQNotes.homeHtml) pair.insertAdjacentHTML("beforeend", HHQNotes.homeHtml());
      if (window.HHQTiles && HHQTiles.homeHtml) pair.insertAdjacentHTML("beforeend", HHQTiles.homeHtml());
      if (pair.childNodes.length) top.appendChild(pair);
      shell.appendChild(top);
      if (nextBtn) {
        var todayEl = shell.querySelector("#hhqToday");
        if (todayEl) {
          var next = document.createElement("div");
          next.className = "hq-next";
          next.id = "hqNext";
          var kick = document.createElement("p");
          kick.className = "hq-kicker";
          kick.textContent = L("Next", "Siguiente");
          next.appendChild(kick);
          next.appendChild(nextBtn);
          var kpis = todayEl.querySelector(".hhq-kpis");
          if (kpis) kpis.insertAdjacentElement("afterend", next);
          else todayEl.appendChild(next);
        }
      }
      var more = document.createElement("details");
      more.id = "hhqMore";
      if (window.HHQMore && HHQMore.expanded && HHQMore.expanded()) more.open = true;
      var sum = document.createElement("summary");
      sum.textContent = L("More", "Más");
      var body = document.createElement("div");
      body.id = "hhqMoreBody";
      more.appendChild(sum);
      more.appendChild(body);
      if (window.HHQMore && HHQMore.homeHtml) body.insertAdjacentHTML("beforeend", HHQMore.homeHtml());
      shell.appendChild(more);
      app.insertBefore(shell, app.firstChild);
      kids.forEach(function (el) {
        if (!el.parentNode || el === shell || el.id === "hhqFocus") return;
        if (leader && el.id === "pkHome") {
          var slot = document.getElementById("hhqParkSlot");
          if (slot) { slot.replaceWith(el); return; }
        }
        if (leader && /tab:'gi'/.test((el.getAttribute && el.getAttribute("onclick")) || "")) {
          el.remove();
          return;
        }
        if (el === hero) {
          [].slice.call(hero.querySelectorAll(".ux-sec")).forEach(function (node) { node.remove(); });
          if (!(hero.textContent || "").replace(/\s+/g, "").length) { hero.remove(); return; }
        }
        if (el.classList && el.classList.contains("warn")) {
          var today = document.getElementById("hhqToday");
          if (today) today.insertBefore(el, today.children[1] || null);
          return;
        }
        if (desk && isPtsSurface(el)) { el.remove(); return; }
        if (desk && (el.id === "slHome" || (el.getAttribute && /hhqOpenIssues\(\{tab:'gi'/.test(el.getAttribute("onclick") || "")))) { el.remove(); return; }
        if (isShuttleStatus(el)) {
          var clusterEl = document.getElementById("hhqFdShortcuts");
          if (desk && clusterEl) { top.insertBefore(el, clusterEl); return; }
          var shuttleAt = top.querySelector("#hhqUrgent") || top.querySelector("#hhqToday");
          if (shuttleAt && shuttleAt.nextSibling) top.insertBefore(el, shuttleAt.nextSibling);
          else top.appendChild(el);
          return;
        }
        if (el.id === "qotd") {
          var anchor = (desk && top.querySelector("#hhqFdShortcuts")) || top.querySelector("#hhqUrgent") || top.querySelector("#hhqToday");
          if (anchor && anchor.nextSibling) top.insertBefore(el, anchor.nextSibling);
          else top.appendChild(el);
          return;
        }
        if (leader && (el.id === "naHome" || (el.querySelector && el.querySelector("#naHome")))) {
          if (el.id === "naHome") el.remove();
          else el.querySelector("#naHome").remove();
          if (el.id === "naHome" || !el.parentNode) return;
        }
        if (el.id === "gsHome") {
          var todayBox = top.querySelector("#hhqToday") || document.getElementById("hhqToday");
          if (todayBox) {
            var kpis = todayBox.querySelector(".hhq-kpis");
            var day = todayBox.querySelector(".hhq-day");
            if (kpis) kpis.insertAdjacentElement("afterend", el);
            else if (day) day.insertAdjacentElement("afterend", el);
            else todayBox.appendChild(el);
            return;
          }
        }
        if (el.id === "hhqDeep" || el.id === "hhqPm") { top.appendChild(el); return; }
        if (isQuiet(el)) { el.remove(); return; }
        body.appendChild(wrap(el));
      });
      var parkSlot = document.getElementById("hhqParkSlot");
      if (parkSlot && !parkSlot.childNodes.length) parkSlot.remove();
    } finally { folding = false; }
  }
  function tidy() {
    if (folding || settingPin() || typeof S === "undefined" || S.tab !== "home" || !signedIn()) return;
    var app = document.getElementById("app");
    var body = document.getElementById("hhqMoreBody");
    if (!app || !body || !document.getElementById("hhqFocus")) return;
    var stray = [].filter.call(app.children, function (el) { return el.id !== "hhqFocus"; });
    if (!stray.length) return;
    folding = true;
    try {
      stray.forEach(function (el) {
        if (isGmAgmHome() && document.getElementById("naHome") && (el.id === "naHome" || (el.querySelector && el.querySelector("#naHome")))) {
          if (el.id === "naHome") { el.remove(); return; }
          el.querySelector("#naHome").remove();
          if (!el.parentNode) return;
        }
        if (el.id === "hhqDeep" || el.id === "hhqPm") {
          var homeTop = document.getElementById("uxHero") || document.getElementById("hhqFocus");
          if (homeTop) homeTop.appendChild(el);
          else body.appendChild(el);
          return;
        }
        if (isQuiet(el)) el.remove();
        else body.appendChild(wrap(el));
      });
    } finally { folding = false; }
  }

  root.hhqOpenHotel = function (code) {
    if (!/^[A-Z0-9]+$/.test(String(code || ""))) return;
    if (!can("see.allHotels")) return;
    if (typeof HOTELS !== "undefined" && !HOTELS[code]) return;
    S.hhqDrill = 1;
    if (S.hotel !== code && typeof setHotel === "function") setHotel(code);
    else {
      if (typeof save === "function") save();
      if (typeof render === "function") render();
    }
  };
  root.hhqFdGuest = function () {
    try {
      S.nrf = S.nrf || { kind: "guest_request", cat: "towels", room: "", note: "", pri: "med" };
      S.nrf.kind = "guest_request";
    } catch (e) {}
    if (root.HQ && HQ.open) HQ.open();
  };
  root.hhqPortfolio = function () {
    if (!can("see.allHotels")) return;
    S.hhqDrill = 0;
    if (typeof save === "function") save();
    if (typeof render === "function") render();
  };

  var css = document.createElement("style");
  css.textContent = [
    "#hhqFocus{display:block}",
    "#uxHero.hhq-home{background:transparent;color:inherit;padding:0;margin:0}",
    ".hhq-today{background:#fff;border-radius:12px;padding:12px;margin:0 0 8px;box-shadow:0 1px 3px #0001}",
    ".hhq-day{margin:0 0 8px;font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#55606f}",
    ".hhq-note{margin:0;font-weight:700}",
    ".hhq-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
    "@media(min-width:640px){.hhq-kpis.hhq-slim{grid-template-columns:repeat(3,minmax(0,1fr))}}",
    ".hhq-kpis div,.hhq-kpis button.hhq-kpi-go{background:#eef3fa;border-radius:10px;text-align:center;padding:8px 4px;min-width:0}",
    ".hhq-kpis b{display:block;font-size:22px;line-height:1.15}",
    ".hhq-kpis div,.hhq-kpis button.hhq-kpi-go{overflow:visible}",
    ".hhq-kpis span{display:block;font-size:12px;color:#55606f;font-weight:700;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}",
    ".hhq-kpis small{display:block;margin-top:2px;color:#55606f;font-size:11px;line-height:1.3;font-weight:700}",
    ".hhq-kpis button.hhq-kpi-go,.hhq-cmp-go,.hhq-hotel-issues,.hhq-hotel-main{border:0;font:inherit;color:inherit;cursor:pointer;background:transparent}",
    ".hhq-kpis button.hhq-kpi-go{width:100%}",
    ".hhq-kpis button.hhq-kpi-go:focus-visible,.hhq-cmp-go:focus-visible,.hhq-hotel-issues:focus-visible,.hhq-hotel-main:focus-visible{outline:2px solid #14365d;outline-offset:2px}",
    ".hhq-cmp-go{min-height:44px;padding:0 4px;font-weight:700;text-decoration:underline}",
    ".hhq-hotels{display:flex;flex-direction:column}",
    ".hhq-hotel{display:grid;grid-template-columns:minmax(0,2.2fr) .9fr auto;gap:6px;align-items:center;width:100%;text-align:left;background:#fff;border:0;border-bottom:1px solid #e6ebf2;min-height:64px;padding:8px 2px;border-radius:0}",
    ".hhq-hotel-main{display:grid;grid-template-columns:minmax(0,1.5fr) .7fr;gap:6px;align-items:center;min-height:44px;padding:0;text-align:left}",
    ".hhq-hotel-issues{min-height:44px;padding:0;text-align:left}",
    ".hhq-hotel b{display:block;font-size:16px}",
    ".hhq-hotel small{display:block;color:#55606f;font-weight:650;font-size:12px;line-height:1.2}",
    ".hhq-go{font-size:22px;color:#14365d}",
    ".hhq-back{display:inline-flex;align-items:center;background:#eef3fa;border:0;border-radius:10px;min-height:44px;font-weight:800;margin:0 0 8px;padding:0 12px}",
    ".hhq-urgent{background:#fff7f2;border-radius:12px;padding:0 12px;margin:0 0 8px}",
    ".hhq-urgent button{display:flex;align-items:center;width:100%;text-align:left;background:transparent;border:0;border-bottom:1px solid #f0e2d6;border-radius:0;min-height:36px!important;font-weight:700;font-size:14px;line-height:1.3;color:#7a2e0e;padding:6px 0;white-space:normal}",
    ".hhq-urgent button:last-child{border-bottom:0}",
    ".hhq-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 8px}",
    "#hhqFocus .ux-act{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;width:100%;background:#fff;color:#14365d;border:0;border-radius:12px;min-height:76px;padding:10px;box-shadow:0 1px 3px #0001;text-align:left}",
    "#hhqFocus .ux-act .chev{display:none}",
    "#hhqFocus .ux-act .ic{width:28px;height:28px;font-size:22px}",
    "#hhqFocus .ux-act small{display:block;color:#55606f;font-weight:600}",
    "#hhqFocus .ux-act.pri{background:#14365d;color:#fff}",
    "#hhqFocus .ux-act.pri small{color:#e7eef8}",
    "#hhqFocus .ux-hi{color:#14365d;font-size:20px;font-weight:800;margin:0 0 6px}",
    "#hhqFocus .ux-search{width:100%;text-align:left;background:#eef3fa;color:#243044;border:0;border-radius:12px;min-height:48px;margin:8px 0 0}",
    "#hhqMore{background:#fff;border:1px solid #e6e8ee;border-radius:12px;padding:4px 12px 12px;margin:0 0 12px;box-shadow:0 1px 2px rgba(16,24,40,.05)}",
    "#hhqMore > summary{min-height:44px;display:flex;align-items:center;font-weight:800;letter-spacing:.04em;text-transform:uppercase;font-size:13px;color:#5c6570;cursor:pointer}",
    ".hhq-fold{border-top:1px solid #e6ebf2}",
    ".hhq-fold > summary{min-height:48px;display:flex;align-items:center;font-weight:700;cursor:pointer}",
    ".hhq-today .warn{margin:0 0 8px}",
    "@media(min-width:1024px){",
    "#uxHero.hhq-home{display:flex;flex-direction:column;gap:16px}",
    "#uxHero.hhq-home>.hhq-today,#uxHero.hhq-home>.hhq-urgent,#uxHero.hhq-home>.hhq-brief,#uxHero.hhq-home>.hhq-fd-brief,#uxHero.hhq-home>.hhq-pair{margin:0}",
    ".hhq-urgent{padding:0 14px}",
    ".hhq-urgent button{min-height:34px!important;padding:5px 0}",
    ".hhq-kpis,.hhq-kpis.hhq-slim,.hhq-kpis.hhq-kpis-4{grid-template-columns:repeat(3,minmax(0,1fr))}",
    ".hhq-kpis span{white-space:normal;overflow:visible}",
    ".hhq-pair{display:grid;grid-template-columns:minmax(280px,.9fr) minmax(0,1.2fr);gap:16px;align-items:start}",
    ".hhq-pair:not(:has(.hhq-notes)){grid-template-columns:1fr}",
    "#hhqMore{margin-top:16px;background:#fff;border:1px solid #e6e8ee;border-radius:12px}",
    "#uxHero.hhq-home>.hhq-ops{grid-column:1/-1}",
    "#uxHero.hhq-home.hhq-data-home>.hhq-today{grid-column:1/-1}",
    "}",
    ".hhq-today,.hhq-urgent,#hhqMore,.hhq-ops section{background:var(--surface,#fff);border:1px solid var(--line,#e6e8ee);box-shadow:var(--shadow,0 1px 2px rgba(16,24,40,.05))}",
    ".hhq-urgent{background:var(--warn-bg,#fff7ed);border-color:var(--warn-line,#fed7aa)}",
    ".hhq-stat{grid-template-columns:repeat(auto-fit,minmax(148px,1fr));gap:8px}",
    ".hhq-stat div,.hhq-slim div{background:var(--surface-2,#f7f8fa);border:1px solid var(--line,#e6e8ee);border-radius:12px;padding:12px 8px}",
    ".hhq-stat small{display:block;margin-top:4px;color:var(--muted,#5c6570);font-size:12px;font-weight:650}",
    ".hhq-slim{margin-top:8px}",
    ".hhq-ooo,.hhq-gi{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;margin:0 0 8px;padding:12px 14px;border:1px solid var(--line,#e6e8ee);border-radius:14px;background:#fff;color:inherit;text-align:left;font:inherit;box-shadow:0 1px 2px rgba(16,24,40,.06)}",
    ".hhq-stay{margin:0 0 8px}",
    ".hhq-stay h3{margin:0 0 6px}",
    ".hhq-stay p{margin:0 0 8px}",
    ".hhq-stay .btn2{width:100%}",
    ".hhq-ooo b,.hhq-gi b{margin-left:auto;font-size:22px}",
    ".hhq-gi small{color:#55606f;font-weight:650}",
    ".hhq-gm-check{margin:0 0 8px}",
    ".hhq-fd-shortcuts{display:flex;flex-direction:column;gap:8px;margin:8px 0}",
    ".hhq-fd-shortcuts .hhq-fd-go{margin:0;padding:10px 12px;background:var(--surface,#fff);border:1px solid var(--line,#e6e8ee);border-radius:12px}",
    ".hhq-fd-shortcuts .hhq-fd-go .btn{width:100%;min-height:48px;font-weight:800}",
    ".hhq-ops-home .hhq-actions{margin-top:8px}",
    ".hhq-ops-home .ux-act{min-height:88px;font-size:16px}",
    "#hhqFocus .ux-act{background:var(--surface,#fff);color:var(--ink,#1c1f26);border:1px solid var(--line,#e6e8ee)}",
    "#hhqFocus .ux-act.pri{background:var(--accent,#3b5bdb);color:#fff;border-color:transparent}",
    "#hhqFocus .ux-hi{color:var(--ink,#1c1f26)}",
    "#hhqFocus .ux-search{background:var(--surface-2,#f7f8fa);color:var(--ink,#1c1f26);border:1px solid var(--line,#e6e8ee)}",
    ".hhq-board{display:flex;flex-direction:column;gap:12px}",
    ".hhq-sparks{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}",
    ".hhq-spark{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:var(--surface,#fff);border:1px solid var(--line,#e6e8ee);border-radius:12px;min-height:48px;padding:8px 10px;color:var(--accent,#3b5bdb)}",
    ".hhq-spark b{min-width:64px}",
    ".hhq-spark span{margin-left:auto;color:var(--ink,#1c1f26);font-weight:700}",
    ".hhq-scroll{overflow:auto;border:1px solid var(--line,#e6e8ee);border-radius:12px}",
    ".hhq-cmp{width:100%;border-collapse:separate;border-spacing:0;font-size:14px}",
    ".hhq-cmp th{position:sticky;top:0;background:var(--surface-2,#f7f8fa);color:var(--muted,#5c6570);font-size:12px;letter-spacing:.04em;text-transform:uppercase;text-align:left;padding:8px 12px;border-bottom:1px solid var(--line,#e6e8ee)}",
    ".hhq-cmp td{padding:8px 12px;border-bottom:1px solid var(--line,#e6e8ee);vertical-align:middle}",
    ".hhq-cmp tbody tr:nth-child(even) td{background:var(--zebra,#fafbfc)}",
    ".hhq-hotel-link{display:flex;flex-direction:column;align-items:flex-start;background:transparent;border:0;padding:0;min-height:44px;color:inherit;font-weight:700}",
    ".hhq-hotel-link small{color:var(--muted,#5c6570);font-weight:600}",
    ".hhq-ops{display:grid;gap:8px;margin-top:8px}",
    ".hhq-ops section{border-radius:12px;padding:8px 12px 12px}",
    ".hhq-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".hhq-ops h3{margin:8px 0;font-size:15px}",
    ".hhq-ops ul{margin:0;padding-left:18px}",
    ".hhq-ops li,.hhq-ops p{margin:0 0 8px;line-height:1.4}",
    ".hhq-pills{display:flex;flex-wrap:wrap;gap:8px}",
    ".hhq-jump{background:var(--surface-2,#f7f8fa);border:1px solid var(--line,#e6e8ee);border-radius:10px;min-height:36px;font-weight:700;padding:0 12px}",
    "@media(min-width:1024px){",
    ".hhq-ops{grid-template-columns:1fr 1fr}",
    ".hhq-ops section:last-child:nth-child(odd){grid-column:1/-1}",
    "}"
  ].join("");
  document.head.appendChild(css);

  var obs = new MutationObserver(function () { tidy(); });
  var watched = document.getElementById("app");
  if (watched) obs.observe(watched, { childList: true });

  setTimeout(function () {
    if (typeof render !== "function") return;
    var prev = render;
    root.render = function () {
      var result = prev.apply(this, arguments);
      try { fold(); } catch (e) {}
      return result;
    };
    try { if (typeof meUser === "function" && meUser() && S.tab === "home") fold(); } catch (e2) {}
  }, 0);
})(typeof window !== "undefined" ? window : globalThis);
