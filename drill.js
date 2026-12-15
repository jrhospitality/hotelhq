/* Dashboard drill-through. A number, tile, bar, or row opens the screen
   that already holds that detail, with the matching filter. When no screen
   exists, a short list opens instead. Back returns to the screen you left.
   Revenue figures stay with GM, AGM, and corporate. A staff checklist list
   is only that person's rows. Live mode drops example rows. */
(function (root) {
  "use strict";

  var KEYS = ["wof", "board", "pmf", "invf", "giv", "gt", "arBucket", "gsPeriod", "gsMetric", "gsMonth", "dcf", "myf", "woOpenId", "grv", "hotel", "hhqDrill"];
  var CATALOG = [
    { id: "wo-open", tab: "wo", state: { wof: "open" }, en: "Open work orders", es: "Órdenes abiertas" },
    { id: "wo-overdue", tab: "wo", state: { wof: "overdue" }, en: "Overdue work orders", es: "Órdenes atrasadas" },
    { id: "rooms-dirty", tab: "rooms", state: { board: "dirty" }, en: "Dirty rooms", es: "Cuartos sucios" },
    { id: "rooms-cleaned", tab: "rooms", state: { board: "cleaned" }, en: "Clean rooms", es: "Cuartos limpios" },
    { id: "rooms-ready", tab: "rooms", state: { board: "ready" }, en: "Inspected rooms", es: "Cuartos inspeccionados" },
    { id: "rooms-progress", tab: "rooms", state: { board: "progress" }, en: "In progress", es: "En proceso" },
    { id: "rooms-ooo", tab: "rooms", state: { board: "ooo" }, en: "Out of order", es: "Fuera de servicio" },
    { id: "rooms-rfi", tab: "hhqdetail", kind: "rfi", en: "Rooms to inspect", es: "Por inspeccionar" },
    { id: "pm-due", tab: "pm", state: { pmf: "due" }, en: "PMs due", es: "PM por vencer" },
    { id: "pm-overdue", tab: "pm", state: { pmf: "overdue" }, en: "Overdue PMs", es: "PM atrasados" },
    { id: "pm-week", tab: "pm", state: { pmf: "week" }, en: "PMs this week", es: "PM de esta semana" },
    { id: "inv-low", tab: "inv", state: { invf: "low" }, en: "Low stock", es: "Inventario bajo" },
    { id: "labor", tab: "lcmd", alt: "labor", en: "Labor", es: "Labor" },
    { id: "occ", tab: "fc", en: "Occupancy", es: "Ocupación" },
    { id: "arrivals", tab: "fc", en: "Arrivals", es: "Llegadas" },
    { id: "departures", tab: "fc", en: "Departures", es: "Salidas" },
    { id: "booked", tab: "fc", en: "Rooms booked", es: "Cuartos reservados" },
    { id: "gi", tab: "gi", state: { giv: "all" }, en: "Guest issues", es: "Quejas de huéspedes" },
    { id: "check-missed", tab: "hhqdetail", kind: "missed", en: "Missed checklists", es: "Listas no terminadas" },
    { id: "check", tab: "check", own: true, en: "Checklists", es: "Listas" },
    { id: "gmc", tab: "gmc", own: true, en: "GM checklists", es: "Listas del GM" },
    { id: "gmc-daily", tab: "gmc", own: true, state: { gt: "Daily" }, en: "GM daily", es: "Diaria del GM" },
    { id: "gmc-weekly", tab: "gmc", own: true, state: { gt: "Weekly" }, en: "GM weekly", es: "Semanal del GM" },
    { id: "gmc-monthly", tab: "gmc", own: true, state: { gt: "Monthly" }, en: "GM monthly", es: "Mensual del GM" },
    { id: "ar", tab: "ar", en: "Accounts receivable", es: "Cuentas por cobrar" },
    { id: "ar-over90", tab: "ar", state: { arBucket: "over_90" }, en: "AR over 90", es: "CxC de más de 90" },
    { id: "ar-bucket", tab: "ar", en: "AR aging", es: "Antigüedad de CxC" },
    { id: "gss", tab: "gscores", en: "Guest scores", es: "Calificaciones" },
    { id: "meetings", tab: "meetings", en: "Meeting rooms", es: "Salones" },
    { id: "leads", tab: "sleads", en: "Sales leads", es: "Prospectos" },
    { id: "naudit", tab: "naudit", en: "Night audit", es: "Auditoría nocturna" },
    { id: "esc", tab: "esc", en: "Escalations", es: "Escalaciones" },
    { id: "health", tab: "health", en: "Room health", es: "Salud del cuarto" },
    { id: "scorecard", tab: "score", en: "Cleaning scorecard", es: "Tarjeta de limpieza" },
    { id: "notes", tab: "notes", en: "Shift notes", es: "Notas de turno" },
    { id: "shuttle", tab: "shut", en: "Shuttle", es: "Shuttle" },
    { id: "train", tab: "train", en: "Training", es: "Capacitación" },
    { id: "inspx", tab: "inspx", en: "Inspections", es: "Inspecciones" },
    { id: "permits", tab: "permits", en: "Licenses and permits", es: "Licencias y permisos" },
    { id: "gcomm", tab: "gcomm", en: "Guest comments", es: "Comentarios de huéspedes" },
    { id: "rev", tab: "rev", revenue: true, en: "Revenue", es: "Ingresos" },
    { id: "insp", tab: "insp", en: "Room inspections", es: "Inspecciones de cuartos" },
    { id: "adr", tab: "rev", alt: "hhqdetail", kind: "adr", revenue: true, en: "ADR", es: "ADR" },
    { id: "revpar", tab: "rev", alt: "hhqdetail", kind: "revpar", revenue: true, en: "RevPAR", es: "RevPAR" },
    { id: "pace", tab: "hhqdetail", kind: "pace", en: "Pace", es: "Ritmo" },
    { id: "dc", tab: "dc", en: "Deep cleans", es: "Limpiezas profundas" },
    { id: "dc-overdue", tab: "dc", state: { dcf: "over" }, en: "Overdue deep cleans", es: "Limpiezas profundas atrasadas" },
    { id: "greq", tab: "greq", en: "Guest requests", es: "Solicitudes" },
    { id: "rush", tab: "rushq", en: "Rush rooms", es: "Habitaciones urgentes" },
    { id: "my", tab: "my", en: "My tasks", es: "Mis tareas" },
    { id: "my-overdue", tab: "my", state: { myf: "overdue" }, en: "Overdue tasks", es: "Tareas atrasadas" },
    { id: "myrooms", tab: "myrooms", en: "My rooms", es: "Mis cuartos" },
    { id: "onclock", tab: "onclock", en: "On the clock", es: "En el reloj" },
    { id: "order", tab: "order", en: "Orders", es: "Pedidos" },
    { id: "vips", tab: "hhqdetail", kind: "vips", en: "VIP arrivals", es: "Llegadas VIP" },
    { id: "groups", tab: "hhqdetail", kind: "groups", en: "Groups", es: "Grupos" },
    { id: "events", tab: "hhqdetail", kind: "events", en: "Events", es: "Eventos" },
    { id: "alerts", tab: "hhqdetail", kind: "alerts", en: "Urgent alerts", es: "Alertas urgentes" }
  ];

  function find(id) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
    return null;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function tx(lang, en, es) { return lang === "es" ? es : en; }
  function leaderRole(role) {
    return role === "GM" || role === "AGM" || role === "Above Property" || role === "JR Corporate";
  }
  function revenueOk(env) {
    env = env || {};
    if (typeof env.revenue === "boolean") return env.revenue;
    var role = env.role || "";
    try { if (root.HHQ && root.HHQ.can) return !!root.HHQ.can(role, "revenue.see"); } catch (e) {}
    return leaderRole(role);
  }
  function tabOk(env, tab) {
    if (!tab) return false;
    if (tab === "hhqdetail") return true;
    if (env && typeof env.canTab === "function") return !!env.canTab(tab);
    return true;
  }
  function hotelOk(env, code) {
    if (!code) return false;
    if (!/^[A-Z0-9]+$/.test(String(code))) return false;
    if (env && typeof env.canHotel === "function") return !!env.canHotel(code);
    return true;
  }
  function exampleRow(row) {
    if (!row) return true;
    if (row.example || row.ex) return true;
    if (row.source === "example") return true;
    var blob = [row.title, row.meta, row.person, row.line].join(" ");
    return /\(EX\)/.test(blob);
  }
  function stripLive(rows, live) {
    rows = rows || [];
    if (!live) return rows.filter(Boolean);
    return rows.filter(function (row) { return row && !exampleRow(row); });
  }
  function ownMissed(rows, env) {
    if (!env || !env.ownOnly) return rows;
    var name = String(env.name || "").trim().toLowerCase();
    if (!name) return [];
    return rows.filter(function (row) {
      return String(row.person || row.title || "").toLowerCase().indexOf(name) >= 0;
    });
  }

  function allowed(id, env) {
    var dest = find(id);
    if (!dest) return false;
    env = env || {};
    if (dest.revenue && !revenueOk(env)) return false;
    if (dest.tab === "hhqdetail") return true;
    if (dest.own && env.canSeeAll === false) return tabOk(env, "my") || tabOk(env, "hhqdetail");
    if (tabOk(env, dest.tab)) return true;
    if (dest.alt && tabOk(env, dest.alt)) return true;
    if (env.tab && env.tab === dest.tab) return true;
    return false;
  }

  function pickTab(dest, env) {
    if ((dest.own || dest.id === "check" || dest.id.indexOf("gmc") === 0) && env && env.canSeeAll === false) return "my";
    if (tabOk(env, dest.tab)) return dest.tab;
    if (dest.alt && (dest.alt === "hhqdetail" || tabOk(env, dest.alt))) return dest.alt;
    if (env && env.tab === dest.tab) return dest.tab;
    return "";
  }

  function stateFor(dest, spec) {
    var state = {};
    var base = dest.state || {};
    Object.keys(base).forEach(function (key) { state[key] = base[key]; });
    if (spec.bucket) state.arBucket = String(spec.bucket);
    if (spec.gt) state.gt = String(spec.gt);
    if (spec.focus && dest.tab === "wo") state.woOpenId = String(spec.focus);
    if (dest.id === "gss") {
      if (spec.metric) state.gsMetric = String(spec.metric);
      if (spec.period) {
        var period = String(spec.period);
        if (/^\d{4}-\d{2}/.test(period)) state.gsMonth = period.slice(0, 7);
        else state.gsPeriod = period;
      }
    }
    if (spec.state) Object.keys(spec.state).forEach(function (key) { state[key] = spec.state[key]; });
    return state;
  }

  function paceRows(env, kind, spec) {
    var bag = (env && env.pace) || {};
    var period = spec && spec.period;
    var lines = [
      { id: "today", en: "Last night", es: "Anoche" },
      { id: "mtd", en: "Month to date", es: "Mes a la fecha" },
      { id: "ytd", en: "Year to date", es: "Año a la fecha" }
    ];
    return lines.filter(function (line) { return !period || line.id === period; }).map(function (line) {
      var value = bag[kind] && bag[kind][line.id] != null ? bag[kind][line.id] : null;
      return {
        title: tx(env.lang, line.en, line.es),
        meta: value == null || value === "" ? tx(env.lang, "No figure on this feed", "No hay cifra en esta fuente") : String(value),
        example: !!bag.example
      };
    });
  }
  function missedRows(env, spec) {
    var rows = ownMissed((env && env.missed) || [], env);
    if (spec && spec.focus) {
      rows = rows.filter(function (row) { return String(row.assignmentId || "") === String(spec.focus); });
    }
    return rows.map(function (row) {
      var title = env.lang === "es" ? (row.checklistEs || row.checklistEn || "") : (row.checklistEn || "");
      return {
        title: row.person || title || tx(env.lang, "Checklist", "Lista"),
        meta: (row.person ? title + " · " : "") + tx(env.lang, "Due ", "Vence ") + (row.dueLabel || ""),
        example: !!(row.example || /\(EX\)/.test(String(row.person || ""))),
        drill: env.canSeeAll === false ? "my" : "check"
      };
    });
  }
  function listRows(env, kind) {
    var bag = (env && env.lists && env.lists[kind]) || [];
    return bag.map(function (row) {
      if (typeof row === "string") return { title: row, meta: "" };
      return { title: row.line || row.title || "", meta: row.meta || "", example: !!(row.example || row.ex) };
    });
  }
  function detailRows(kind, spec, env) {
    env = env || {};
    spec = spec || {};
    var rows = [];
    if (kind === "missed") rows = missedRows(env, spec);
    else if (kind === "adr" || kind === "revpar") {
      if (!revenueOk(env)) return [];
      rows = paceRows(env, kind, spec);
    } else if (kind === "pace") rows = paceRows(env, spec.metric || "occ", spec);
    else if (kind === "rfi") rows = ((env && env.rooms) || []).map(function (room) {
      return { title: tx(env.lang, "Room", "Cuarto") + " " + room, meta: tx(env.lang, "Ready to inspect", "Listo para inspeccionar"), drill: "insp" };
    });
    else if (kind === "vips" || kind === "groups" || kind === "events" || kind === "alerts") rows = listRows(env, kind);
    else if (kind === "ar") rows = ((env && env.ar) || []).map(function (row) {
      return {
        title: row.title || "",
        meta: row.meta || "",
        example: row.source === "example" || row.example
      };
    });
    return stripLive(rows, !!env.live);
  }

  function buildSession(dest, spec, env) {
    var kind = dest.kind || "";
    if (dest.tab === "hhqdetail" || (dest.alt === "hhqdetail" && pickTab(dest, env) === "hhqdetail")) {
      var rows = detailRows(kind, spec, env);
      return {
        kind: kind,
        titleEn: dest.en,
        titleEs: dest.es,
        noteEn: kind === "ar" ? "Company totals on this feed. Guest folio lines appear only when the feed already has them." : "",
        noteEs: kind === "ar" ? "Totales por empresa en esta fuente. Las líneas de folio aparecen solo si la fuente ya las trae." : "",
        rows: rows
      };
    }
    return null;
  }

  function open(spec, env) {
    if (typeof spec === "string") spec = { id: spec };
    spec = spec || {};
    if (spec.getAttribute) spec = fromEl(spec);
    env = env || {};
    var dest = find(spec.id);
    if (!dest) return { ok: false, reason: "unknown" };
    if (dest.revenue && !revenueOk(env)) return { ok: false, reason: "revenue" };
    var tab = pickTab(dest, env);
    if (!tab) return { ok: false, reason: "role" };
    var state = stateFor(dest, spec);
    if (tab === "my" && (dest.id === "my-overdue" || dest.id === "check-missed")) {
      if (dest.id === "my-overdue") state.myf = "overdue";
    }
    if (tab !== "hhqdetail" && dest.kind && dest.alt === "hhqdetail" && tab === "hhqdetail") {
      /* pickTab already chose hhqdetail */
    }
    var useDetail = tab === "hhqdetail";
    var session = null;
    if (useDetail || (dest.kind && tab === "hhqdetail")) {
      session = buildSession(dest, spec, env) || {
        kind: dest.kind || "",
        titleEn: dest.en,
        titleEs: dest.es,
        rows: detailRows(dest.kind, spec, env)
      };
    }
    var hotel = spec.hotel && hotelOk(env, spec.hotel) ? spec.hotel : "";
    return { ok: true, id: dest.id, tab: tab, state: state, hotel: hotel, back: env.tab || "home", session: session };
  }

  var api = {
    catalog: function () { return CATALOG.map(function (row) { return { id: row.id, tab: row.tab, alt: row.alt || "", en: row.en, es: row.es, revenue: !!row.revenue, own: !!row.own, state: row.state || null, kind: row.kind || "" }; }); },
    find: find,
    allowed: allowed,
    open: open,
    detailRows: detailRows,
    stripLive: stripLive,
    revenueOk: revenueOk
  };
  root.HHQDrill = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  var backSnap = null;
  var session = null;
  var opening = false;

  function fromEl(el) {
    return {
      id: el.getAttribute("data-drill") || "",
      hotel: el.getAttribute("data-hotel") || "",
      focus: el.getAttribute("data-focus") || "",
      period: el.getAttribute("data-period") || "",
      metric: el.getAttribute("data-metric") || "",
      bucket: el.getAttribute("data-bucket") || "",
      gt: el.getAttribute("data-gt") || ""
    };
  }
  function liveNow() {
    try { if (typeof authMode !== "undefined" && authMode === "live") return true; } catch (e) {}
    try { if (root.HOTELHQ_CONFIG && String(root.HOTELHQ_CONFIG.mode) === "live") return true; } catch (e2) {}
    return false;
  }
  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function roleNow() {
    try { return (typeof authRole === "function" && authRole()) || (typeof S !== "undefined" && S && S.role) || ""; } catch (e) { return ""; }
  }
  function nameNow() {
    try {
      var me = typeof meUser === "function" ? meUser() : null;
      return (me && (me.preferred_name || me.name)) || "";
    } catch (e) { return ""; }
  }
  function seesAll() {
    var role = roleNow();
    try { if (typeof canSeeAllChecklists === "function") return !!canSeeAllChecklists(); } catch (e) {}
    return leaderRole(role);
  }
  function missedNow() {
    try {
      if (root.HHQBrief && root.HHQBrief.currentMissed) return root.HHQBrief.currentMissed() || [];
    } catch (e) {}
    return [];
  }
  function listsNow() {
    var out = { vips: [], groups: [], events: [], alerts: [] };
    try {
      if (root.HHQFdBrief && root.HHQFdBrief.gather) {
        var bag = root.HHQFdBrief.gather() || {};
        ["vips", "groups", "events"].forEach(function (key) {
          out[key] = (bag[key] || []).map(function (row) {
            return { line: row.line || "", example: !!row.example };
          });
        });
      }
    } catch (e) {}
    try {
      if (root.HHQBrief && root.HHQBrief.currentAlerts) out.alerts = root.HHQBrief.currentAlerts() || [];
    } catch (e2) {}
    return out;
  }
  function roomsNow() {
    var nums = [];
    try {
      var rooms = (typeof D === "function" && D().rooms) || [];
      rooms.forEach(function (room) {
        if (!room) return;
        if (room.s === "RFI") nums.push(String(room.n || room.room || ""));
      });
    } catch (e) {}
    return nums.filter(Boolean);
  }
  function paceNow() {
    var out = { example: false, adr: {}, revpar: {}, occ: {} };
    try {
      if (root.NightAudit && root.NightAudit.currentFeed && root.HQCharts && root.HQCharts.pacePoints) {
        var hotel = (typeof S !== "undefined" && S && S.hotel) || "";
        var feed = root.NightAudit.currentFeed(hotel);
        var points = root.HQCharts.pacePoints(feed);
        if (points && points.lines) {
          out.example = points.origin === "example";
          ["adr", "revpar", "occupancy"].forEach(function (key) {
            var line = points.lines[key];
            if (!line) return;
            var slot = key === "occupancy" ? "occ" : key;
            out[slot] = { today: line.today, mtd: line.mtd, ytd: line.ytd };
          });
        }
      }
    } catch (e) {}
    return out;
  }
  function arNow() {
    var rows = [];
    try {
      if (!(root.AccountsReceivable && root.AccountsReceivable.accountBuckets)) return rows;
      var model = root.AccountsReceivable.currentModel ? root.AccountsReceivable.currentModel() : null;
      if (!model) return rows;
      var hotel = (typeof S !== "undefined" && S && (S.arHotel || S.hotel)) || "";
      var bucket = (typeof S !== "undefined" && S && S.arBucket) || "";
      var accounts = [];
      ["aging", "invoices"].forEach(function (section) {
        var part = root.AccountsReceivable.accountBuckets(model, hotel, section, "pep") || [];
        accounts = accounts.concat(part);
      });
      accounts.forEach(function (row) {
        if (bucket && row.bucket !== bucket && !(bucket === "over_90" && row.bucket === "d90_plus")) return;
        rows.push({
          title: row.companyLabel || row.accountCode || "",
          meta: (row.bucket || "") + (row.amount != null ? " · " + row.amount : ""),
          source: row.source || ""
        });
      });
    } catch (e) {}
    return rows;
  }
  function liveEnv() {
    var role = roleNow();
    return {
      role: role,
      name: nameNow(),
      live: liveNow(),
      lang: langNow(),
      tab: (typeof S !== "undefined" && S && S.tab) || "home",
      hotel: (typeof S !== "undefined" && S && S.hotel) || "",
      canSeeAll: seesAll(),
      ownOnly: !seesAll(),
      revenue: revenueOk({ role: role }),
      canTab: function (tab) {
        if (tab === "hhqdetail") return true;
        try { if (root.HHQHome && root.HHQHome.liveCanOpenTab) return !!root.HHQHome.liveCanOpenTab(tab); } catch (e) {}
        return true;
      },
      canHotel: function (code) {
        try {
          if (root.HHQ && root.HHQ.seesHotel) {
            var own = "";
            try { var me = meUser(); own = (me && me.hotel) || ""; } catch (e2) {}
            return root.HHQ.seesHotel(role, own, code);
          }
        } catch (e) {}
        try { return typeof S !== "undefined" && S && S.hotel === code; } catch (e3) {}
        return false;
      },
      missed: missedNow(),
      pace: paceNow(),
      lists: listsNow(),
      rooms: roomsNow(),
      ar: arNow()
    };
  }
  function snapshot() {
    var values = {};
    if (typeof S === "undefined" || !S) return { tab: "home", values: values };
    KEYS.forEach(function (key) { values[key] = S[key]; });
    return { tab: S.tab || "home", values: values };
  }
  function remember() {
    if (typeof S === "undefined" || !S) return;
    if (backSnap && S.tab !== backSnap.tab) return;
    backSnap = snapshot();
  }
  function applyResult(result) {
    if (typeof S === "undefined" || !S || !result || !result.ok) return result;
    remember();
    opening = true;
    Object.keys(result.state || {}).forEach(function (key) { S[key] = result.state[key]; });
    if (result.hotel) {
      S.hotel = result.hotel;
      S.hhqDrill = 1;
    }
    if (result.session) session = result.session;
    try { if (typeof save === "function") save(); } catch (e) {}
    if (result.tab === "hhqdetail") {
      S.tab = "hhqdetail";
      try { if (typeof render === "function") render(); } catch (e2) {}
      try { scrollTo(0, 0); } catch (e3) {}
    } else if (typeof go === "function") {
      go(result.tab);
    }
    opening = false;
    return result;
  }
  function restore() {
    var saved = backSnap;
    backSnap = null;
    session = null;
    if (typeof S === "undefined" || !S) return;
    opening = true;
    if (!saved) S.tab = "home";
    else {
      S.tab = saved.tab || "home";
      KEYS.forEach(function (key) {
        if (saved.values[key] === undefined) delete S[key];
        else S[key] = saved.values[key];
      });
    }
    try { if (typeof save === "function") save(); } catch (e) {}
    try { if (typeof render === "function") render(); } catch (e2) {}
    try { scrollTo(0, 0); } catch (e3) {}
    opening = false;
  }
  function detailHtml() {
    var lang = langNow();
    var box = session || { titleEn: "Details", titleEs: "Detalle", rows: [] };
    var title = tx(lang, box.titleEn || "Details", box.titleEs || "Detalle");
    var note = tx(lang, box.noteEn || "", box.noteEs || "");
    var rows = box.rows || [];
    var list = rows.map(function (row) {
      var inner = "<span><b>" + esc(row.title || "") + "</b>" + (row.meta ? "<small>" + esc(row.meta) + "</small>" : "") + "</span><span class=\"hhq-chev\" aria-hidden=\"true\">›</span>";
      if (!row.drill) return "<div class=\"li hhq-row\">" + inner + "</div>";
      return "<button type=\"button\" class=\"li hhq-tap\" data-drill=\"" + esc(row.drill) + "\" onclick=\"hhqDrill(this)\">" + inner + "</button>";
    }).join("");
    var empty = rows.length ? "" : "<p class=\"hhq-stale-note\">" + esc(tx(lang, "Nothing in this list.", "No hay nada en esta lista.")) + "</p>";
    return "<h2>" + esc(title) + "</h2>" +
      (note ? "<p class=\"hhq-stale-note\">" + esc(note) + "</p>" : "") +
      "<div class=\"card\" id=\"hhqDetail\">" + empty + list + "</div>";
  }
  function paintChrome() {
    installWraps();
    var app = document.getElementById("app");
    if (!app || typeof S === "undefined" || !S) return;
    if (backSnap && S.tab !== backSnap.tab && !app.querySelector(".hhq-back")) {
      var bar = document.createElement("button");
      bar.type = "button";
      bar.className = "hhq-back hhq-tap";
      bar.setAttribute("onclick", "hhqDrillBack()");
      var lang = langNow();
      bar.innerHTML = "<span aria-hidden=\"true\">‹</span> " + (lang === "es" ? "Volver" : "Back");
      app.insertBefore(bar, app.firstChild);
    }
    if (S.woOpenId) {
      var card = app.querySelector("[data-wo]");
      var nodes = app.querySelectorAll("[data-wo]");
      for (var i = 0; i < nodes.length; i++) {
        if (String(nodes[i].getAttribute("data-wo")) === String(S.woOpenId)) card = nodes[i];
      }
      if (card && String(card.getAttribute("data-wo")) === String(S.woOpenId)) {
        card.classList.add("hhq-hit");
        try { card.scrollIntoView({ block: "center" }); } catch (e) {}
      }
    }
    if (S.gsMonth) {
      var month = document.getElementById("gs-m-" + S.gsMonth);
      if (month) {
        month.classList.add("hhq-hit");
        try { month.scrollIntoView({ block: "center" }); } catch (e2) {}
      }
    }
  }
  function installWraps() {
    if (root.hhqOpenIssues && !root.hhqOpenIssues.__drill) {
      var prevIssues = root.hhqOpenIssues;
      var wrappedIssues = function (opts, env) {
        if (!env) { remember(); opening = true; }
        try { return prevIssues(opts, env); }
        finally { if (!env) opening = false; }
      };
      wrappedIssues.__drill = true;
      root.hhqOpenIssues = wrappedIssues;
    }
    if (root.hhqOpenRooms && !root.hhqOpenRooms.__drill) {
      var prevRooms = root.hhqOpenRooms;
      var wrappedRooms = function (opts, env) {
        if (!env) { remember(); opening = true; }
        try { return prevRooms(opts, env); }
        finally { if (!env) opening = false; }
      };
      wrappedRooms.__drill = true;
      root.hhqOpenRooms = wrappedRooms;
    }
    if (typeof root.go === "function" && !root.go.__drill) {
      var prevGo = root.go;
      var wrappedGo = function (tab) {
        if (!opening && backSnap) backSnap = null;
        return prevGo(tab);
      };
      wrappedGo.__drill = true;
      root.go = wrappedGo;
    }
    if (typeof root.render === "function" && !root.render.__drill) {
      var prevRender = root.render;
      var wrappedRender = function () {
        var out = prevRender.apply(this, arguments);
        try { paintChrome(); } catch (e) {}
        return out;
      };
      wrappedRender.__drill = true;
      root.render = wrappedRender;
    }
  }

  if (typeof document === "undefined") return;

  if (typeof root.M !== "undefined") root.M.hhqdetail = ["📋", "Details"];
  else if (typeof M !== "undefined") M.hhqdetail = ["📋", "Details"];
  try { if (typeof I18N !== "undefined" && I18N.es) I18N.es.Details = "Detalle"; } catch (e) {}
  if (typeof V !== "undefined") V.hhqdetail = detailHtml;

  root.hhqDrill = function (spec) {
    var result = open(spec, liveEnv());
    if (!result.ok) return result;
    return applyResult(result);
  };
  root.hhqDrillBack = restore;
  root.HHQDrill.currentSession = function () { return session; };

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    var el = ev.target && ev.target.closest ? ev.target.closest("[data-drill]") : null;
    if (!el || el.tagName === "BUTTON" || el.tagName === "A") return;
    ev.preventDefault();
    root.hhqDrill(el);
  });

  var css = document.createElement("style");
  css.textContent = [
    ".hhq-tap{cursor:pointer;position:relative}",
    ".hhq-tap:focus-visible,.kpi-go:focus-visible,.glance-tile:focus-visible,.db-wo-go:focus-visible{outline:2px solid #14365d;outline-offset:2px}",
    ".hhq-tap:active,.kpi-go:active,.glance-tile:active,.db-wo-go:active,.hhq-kpi-go:active{transform:scale(.98)}",
    "@media(prefers-reduced-motion:reduce){.hhq-tap:active,.kpi-go:active,.glance-tile:active{transform:none}}",
    ".hhq-chev{font-weight:800;color:#14365d}",
    "button.hhq-tap .hhq-chev{margin-left:6px}",
    ".kpi button.kpi-go,.hhq-kpis button.hhq-kpi-go,.glance-tile{position:relative}",
    ".kpi button.kpi-go::after,.glance-tile::after{content:\"›\";position:absolute;top:4px;right:6px;font-weight:800;color:#14365d;opacity:.7}",
    "button.li.hhq-tap{width:100%;border:0;border-bottom:1px solid #eee;background:transparent;font:inherit;color:inherit;text-align:left;min-height:48px}",
    "button.li.hhq-tap small{display:block;color:#55606f;font-weight:650}",
    ".hhq-back{display:inline-flex;align-items:center;gap:6px;background:#eef3fa;border:0;border-radius:10px;min-height:44px;font:inherit;font-weight:800;margin:0 0 8px;padding:0 12px;color:#14365d}",
    ".hhq-hit{outline:2px solid #14365d;border-radius:12px}",
    ".ar-bucket-go{display:block;width:100%;min-height:44px;border:0;background:transparent;font:inherit;color:inherit;text-align:center}",
    ".ar-bucket-go.on{outline:2px solid #14365d}",
    "svg .hhq-tap{cursor:pointer}",
    "@media(max-width:700px){.hhq-tap,.kpi-go,.hhq-kpi-go{min-height:44px}}"
  ].join("");
  document.head.appendChild(css);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installWraps);
  else installWraps();
})(typeof window !== "undefined" ? window : globalThis);
