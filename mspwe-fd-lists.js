/* Golden Valley front desk checklists are the Golden Valley Success Lists (templates 8, 9, 10).
   The built-in Quore front desk lists stay hidden at MSPWE. Each person sees
   only the list assigned to them that day. Other hotels and departments are
   unchanged: their shared Quore lists are not daily assignments. */
(function (root) {
  "use strict";

  var IDS = { AM: 8, PM: 9, "Night Audit": 10 };
  var OLD_NAMES = [
    "1st Shift - AM Check list",
    "2nd Shift - PM checklist",
    "3rd Shift - Night Audit Checklist"
  ];

  function lists() {
    return root.MSPWE_FD_LISTS || [];
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function normDept(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, "_");
  }
  function isFrontDeskList(list) {
    if (!list) return false;
    if (OLD_NAMES.indexOf(list.name) >= 0) return true;
    var role = normDept(list.role || list.def);
    return role === "front_desk";
  }
  function byShift(shift) {
    return lists().filter(function (list) { return list.shift === shift; })[0] || null;
  }
  function byId(id) {
    var n = Number(id);
    return lists().filter(function (list) { return list.id === n; })[0] || null;
  }
  function today() {
    try { if (typeof ld === "function") return ld(); } catch (e) {}
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function viewerNow() {
    var user = null;
    try { user = typeof meUser === "function" ? meUser() : null; } catch (e) { user = null; }
    if (!user) return { id: "", name: "", role: "", hotel: "" };
    var hotel = "";
    try { hotel = (typeof S !== "undefined" && S.hotel) || user.hotel || ""; } catch (e2) { hotel = user.hotel || ""; }
    return { id: user.user_id || user.id || "", name: user.name || "", role: user.role || "", hotel: hotel };
  }
  function assignedShift(viewer) {
    viewer = viewer || {};
    var DA = root.DailyAssign;
    if (DA && DA.mineShift) {
      var cached = DA.mineShift(viewer);
      if (cached) return cached;
    }
    var SP = root.ShiftPick;
    var day = today();
    if (SP && SP.liveAnswer) {
      var live = SP.liveAnswer(viewer, day);
      if (live) return live;
    }
    if (SP && SP.answerOf && (!SP.isDemo || SP.isDemo())) {
      var picked = SP.answerOf(viewer, day);
      if (picked) return picked;
    }
    if (DA && DA.plan && DA.exampleInput && (!SP || !SP.isDemo || SP.isDemo())) {
      var input = DA.exampleInput(day);
      if (SP && SP.demoInput) input = SP.demoInput(input, viewer, day);
      var row = DA.plan(input).filter(function (item) {
        return item.employee === viewer.id && item.department === "front_desk" && item.kind === "checklist";
      })[0];
      if (row) return row.shift;
    }
    return "";
  }
  function assignedId(viewer) {
    return IDS[assignedShift(viewer)] || 0;
  }
  function forViewer(viewer) {
    var list = byId(assignedId(viewer));
    return list ? [shownList(list)] : [];
  }
  var SNOW_N = { 8: [46, 47], 9: [32, 33], 10: [36, 37] };
  function snowPair(list) {
    var nums = SNOW_N[Number(list && list.id)];
    if (!nums) return [];
    return [
      { n: nums[0], en: "Snow removal", es: "Remoción de nieve" },
      { n: nums[1], en: "Put down salt", es: "Poner sal" }
    ];
  }
  function realSnowDay(condition) {
    if (!condition || typeof condition !== "object") return false;
    if (condition.demo === true || condition.example === true || condition.ex === true || condition.ex === 1) return false;
    if (String(condition.source || "").trim().toLowerCase() !== "nws") return false;
    if (condition.hotel && String(condition.hotel) !== "MSPWE") return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(condition.date || ""))) return false;
    return condition.snow === true || condition.freezingRain === true;
  }
  function weatherNow() {
    /* Hotels have no coordinates, and there is no weather table.
       The daily briefing weather line is typed text, including example copy.
       realSnowDay accepts only a structured National Weather Service
       condition for MSPWE on a Chicago calendar date. */
    return null;
  }
  function shownList(list, condition) {
    if (!list) return list;
    if (condition === undefined) condition = weatherNow();
    if (!realSnowDay(condition)) return list;
    var have = {};
    (list.items || []).forEach(function (item) { if (item && item.n != null) have[item.n] = true; });
    var extra = snowPair(list).filter(function (item) { return !have[item.n]; });
    if (!extra.length) return list;
    return Object.assign({}, list, { items: (list.items || []).concat(extra) });
  }
  function canSeeAllChecklists(viewer) {
    try {
      if (typeof root.canSeeAllChecklists === "function") {
        var me = null;
        try { me = typeof meUser === "function" ? meUser() : null; } catch (e) { me = null; }
        if (!viewer || (me && (me.id === viewer.id || me.user_id === viewer.id || me.role === viewer.role && !viewer.id))) {
          if (me) return root.canSeeAllChecklists();
        }
      }
    } catch (e) {}
    var role = (viewer && viewer.role) || "";
    return role === "GM" || role === "AGM" || role === "Above Property";
  }
  function isOfficialFdList(list) {
    var id = Number(list && list.id);
    return id === 8 || id === 9 || id === 10;
  }
  function showLiveList(list, viewer) {
    if (!list) return false;
    var dept = normDept(list.department || list.role || list.def);
    var hotel = (viewer && viewer.hotel) || "";
    try { if (!hotel && typeof S !== "undefined") hotel = S.hotel || ""; } catch (e) {}
    if (canSeeAllChecklists(viewer)) {
      if (hotel === "MSPWE" && dept === "front_desk") return isOfficialFdList(list);
      return true;
    }
    if (dept === "front_desk" || isOfficialFdList(list)) {
      if (!isOfficialFdList(list)) return false;
      return Number(list.id) === assignedId(viewer || {});
    }
    return false;
  }
  function homeCardsHtml(viewer, lang) {
    viewer = viewer || viewerNow();
    if (canSeeAllChecklists(viewer)) return "";
    lang = lang || (typeof LANG !== "undefined" && LANG === "es" ? "es" : "en");
    var cards = forViewer(viewer).map(function (list) { return cardHtml(list, lang); }).filter(Boolean);
    try {
      if (typeof D === "function") {
        (D().sbLists || []).forEach(function (list) {
          if (!showLiveList(list, viewer)) return;
          if (cards.some(function (html) { return html.indexOf("mspweFdList-" + list.id) >= 0; })) return;
          var CI = root.ChecklistItems;
          if (CI && CI.listCardHtml) cards.push(CI.listCardHtml(list, lang, list.results || {}));
        });
      }
    } catch (e) {}
    return cards.join("");
  }
  function keepItem(item, hotel) {
    if (hotel !== "MSPWE" || !item) return true;
    if (normDept(item.def) === "front_desk") return false;
    if (OLD_NAMES.indexOf(item.grp) >= 0) return false;
    return true;
  }
  function pickResults(list, liveRows, stored) {
    var id = Number(list && list.id);
    var live = (liveRows || []).filter(function (row) { return row && Number(row.id) === id; })[0];
    if (live && live.results && typeof live.results === "object") return live.results;
    if (list && list.results && typeof list.results === "object" && Object.keys(list.results).length) return list.results;
    if (stored && typeof stored === "object") return stored;
    return {};
  }
  function alignLive(list) {
    var official = byId(list && list.id);
    if (!official || !official.items) return list;
    list.items = shownList(official).items;
    if (official.shift) list.shift = official.shift;
    return list;
  }
  function cardHtml(list, lang) {
    if (!list) return "";
    var CI = root.ChecklistItems;
    if (CI && CI.listCardHtml) {
      var liveRows = [];
      try { if (typeof D === "function") liveRows = D().sbLists || []; } catch (e) {}
      var stored = CI.loadResults ? CI.loadResults(list) : null;
      return CI.listCardHtml(shownList(list), lang || "en", pickResults(list, liveRows, stored));
    }
    var es = lang === "es";
    var title = es ? list.name_es : list.name_en;
    var rows = ((shownList(list).items) || []).map(function (item, i) {
      if (item && item.type === "amount" && root.DrawerCount && root.DrawerCount.checklistRow) {
        return root.DrawerCount.checklistRow({ id: list.id, shift: list.shift }, item, i);
      }
      return "<label class=\"li\"><span>" + esc(es ? item.es : item.en) + "</span></label>";
    }).join("");
    return "<div class=\"card span-all ck-card\" id=\"mspweFdList-" + esc(list && list.id != null ? list.id : "x") + "\"><h3>" + esc(title) + "</h3>" + rows + "</div>";
  }

  var api = {
    IDS: IDS,
    OLD_NAMES: OLD_NAMES,
    lists: lists,
    byShift: byShift,
    byId: byId,
    isFrontDeskList: isFrontDeskList,
    assignedShift: assignedShift,
    assignedId: assignedId,
    forViewer: forViewer,
    snowPair: snowPair,
    realSnowDay: realSnowDay,
    weatherNow: weatherNow,
    shownList: shownList,
    pickResults: pickResults,
    alignLive: alignLive,
    showLiveList: showLiveList,
    canSeeAllChecklists: canSeeAllChecklists,
    homeCardsHtml: homeCardsHtml,
    keepItem: keepItem,
    cardHtml: cardHtml
  };
  root.MspweFdLists = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function stripBuiltIn() {
    var quore = root.QUORE;
    if (!quore || !quore.lists || !quore.lists.MSPWE) return;
    quore.lists.MSPWE = quore.lists.MSPWE.filter(function (list) { return !isFrontDeskList(list); });
  }
  stripBuiltIn();
  if (typeof ITEMS === "function") {
    var prevItems = ITEMS;
    ITEMS = function () {
      var hotel = typeof S !== "undefined" ? S.hotel : "";
      return prevItems().filter(function (item) { return keepItem(item, hotel); });
    };
  }
  if (typeof sbCheckCard === "function") {
    var prevCard = sbCheckCard;
    sbCheckCard = function () {
      if (typeof S === "undefined" || S.hotel !== "MSPWE" || typeof D !== "function") return prevCard();
      var viewer = viewerNow();
      var saved = D().sbLists;
      (saved || []).forEach(alignLive);
      D().sbLists = (saved || []).filter(function (list) { return showLiveList(list, viewer); });
      try { return prevCard(); } finally { D().sbLists = saved; }
    };
  }
  if (typeof V !== "undefined" && typeof V.check === "function") {
    var prevCheck = V.check;
    V.check = function () {
      var viewer = viewerNow();
      var lang = typeof LANG !== "undefined" && LANG === "es" ? "es" : "en";
      if (!canSeeAllChecklists(viewer)) {
        var own = homeCardsHtml(viewer, lang);
        var empty = lang === "es" ? "No hay una lista asignada para hoy." : "No checklist is assigned for today.";
        return "<h2>" + (lang === "es" ? "Lista de hoy" : "Today's checklist") + "</h2>" + (own || ('<div class="card"><p>' + empty + "</p></div>"));
      }
      var html = prevCheck();
      if (typeof S === "undefined" || S.hotel !== "MSPWE") return html;
      try { if (typeof useRemote === "function" && useRemote()) return html; } catch (e) {}
      if (html.indexOf("mspweFdList-") < 0) {
        html += lists().map(function (list) { return cardHtml(list, lang); }).join("");
      }
      return html;
    };
  }
  try {
    if (typeof render === "function") {
      var prevRender = render;
      render = function () {
        try {
          if (typeof S !== "undefined" && !canSeeAllChecklists(viewerNow())) {
            var desk = viewerNow();
            var fd = desk.role === "Front Desk" || desk.role === "front_desk";
            if (S.tab === "check" || (fd && (S.tab === "ckhub" || S.tab === "walk" || S.tab === "winter"))) S.tab = "home";
          }
        } catch (e) {}
        var out = prevRender.apply(this, arguments);
        try {
          if (!canSeeAllChecklists(viewerNow()) && typeof document !== "undefined" && document.querySelectorAll) {
            document.querySelectorAll("[onclick*=\"go('check')\"]").forEach(function (el) { el.remove(); });
            var desk = viewerNow();
            if (desk.role === "Front Desk" || desk.role === "front_desk") {
              document.querySelectorAll("[onclick*=\"go('ckhub')\"],[onclick*=\"go('walk')\"],[onclick*=\"go('winter')\"]").forEach(function (el) { el.remove(); });
            }
          }
        } catch (e2) {}
        return out;
      };
    }
  } catch (e) {}
})(typeof window !== "undefined" ? window : globalThis);
