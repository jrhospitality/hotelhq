/* What a real sign-in sees for one position.
   View-as calls this same module. It does not keep its own nav, checklist,
   or revenue list. Caps live in permissions.js (HHQ.can). The screen role
   matches enterApp: GM, AGM, and Above Property open the GM shell, and only
   Above Property starts on the portfolio. */
(function (root) {
  "use strict";

  var SNAP = {
    occ: 81, adr: 120.5, arr: 4, dep: 3, dirty: 2, issues: 1, openWo: 1,
    rfi: 1, esc: 0, overduePm: 1, check: 50, runs: 1, openReq: 1,
    done: "1/2", progress: 0, dnd: 0, ooo: 1, oos: 0
  };

  function hh() { return root.HHQ || null; }
  function norm(role) {
    var H = hh();
    var key = role == null ? "" : String(role);
    if (H && H.norm) return H.norm(key) || key;
    if (key === "JR Corporate" || key === "corporate" || key === "above_property") return "Above Property";
    return key;
  }
  function can(role, cap) {
    var H = hh();
    if (!H || !H.can) return false;
    return !!H.can(norm(role), cap);
  }
  function authOf(role, opts) {
    if (opts && opts.authRole != null && String(opts.authRole) !== "") return norm(opts.authRole);
    return norm(role);
  }
  function surface(role) {
    var key = norm(role);
    var leader = can(key, "leader.viewAs");
    var corporate = can(key, "see.allHotels");
    var revenue = can(key, "revenue.see");
    var allChecks = can(key, "checklists.all");
    return {
      role: key,
      screenRole: (key === "GM" || key === "AGM" || key === "Above Property") ? "GM" : key,
      portfolio: corporate,
      leader: leader,
      allChecklists: allChecks,
      ownChecklist: !allChecks,
      revenue: revenue,
      adr: revenue,
      mtdYtd: revenue
    };
  }
  function hotelOpts(opts) {
    opts = opts || {};
    return {
      hotel: opts.hotel || "",
      shuttleHotels: opts.shuttleHotels || ["MSPAM", "MSPMS"],
      gamifyOff: !!opts.gamifyOff
    };
  }
  function dropShuttle(ids, opts) {
    var o = hotelOpts(opts);
    if (o.shuttleHotels.indexOf(o.hotel) >= 0) return ids;
    return ids.filter(function (id) { return id !== "shut"; });
  }
  function nav(role, navMap, opts) {
    var key = norm(role);
    var auth = authOf(role, opts);
    var n = ((navMap && navMap[key]) || ["home"]).slice();
    if (key === "Front Desk") n = n.filter(function (id) { return id !== "sched"; });
    if (!can(auth, "checklists.all")) n = n.filter(function (id) { return id !== "check" && id !== "ckhub"; });
    if (key === "Front Desk" || key === "front_desk") n = n.filter(function (id) { return id !== "ckhub" && id !== "walk"; });
    return dropShuttle(n, opts);
  }
  function tiles(role, tileMap, opts) {
    var key = norm(role);
    var auth = authOf(role, opts);
    var o = hotelOpts(opts);
    var t = ((tileMap && tileMap[key]) || []).slice();
    if (key === "Front Desk") t = t.filter(function (id) { return id !== "sched"; });
    if (o.gamifyOff || can(auth, "gamify.off")) t = t.filter(function (id) { return id !== "avatar" && id !== "avcredits"; });
    if (!can(auth, "checklists.all")) t = t.filter(function (id) { return id !== "check" && id !== "ckhub"; });
    if (key === "Front Desk" || key === "front_desk") t = t.filter(function (id) { return id !== "ckhub" && id !== "walk"; });
    return dropShuttle(t, opts);
  }
  function sideNav(navIds, tileIds, sections) {
    var seen = {};
    var ids = [];
    ["home"].concat(navIds || [], tileIds || []).forEach(function (id) {
      if (!id || seen[id]) return;
      seen[id] = 1;
      ids.push(id);
    });
    var allow = {};
    ids.forEach(function (id) { allow[id] = 1; });
    var used = {};
    var out = [];
    (sections || []).forEach(function (list) {
      (list || []).forEach(function (id) {
        if (allow[id] && !used[id]) {
          used[id] = 1;
          out.push(id);
        }
      });
    });
    ids.forEach(function (id) {
      if (!used[id]) out.push(id);
    });
    return out;
  }
  function homeSpec(role) {
    var face = surface(role);
    var H = root.HHQHome || null;
    var today = [];
    if (!face.portfolio && H && H.todayModel) {
      var model = H.todayModel(face.screenRole, SNAP);
      if ((face.role === "GM" || face.role === "AGM") && H.leaderKpiModel) model = H.leaderKpiModel(model);
      today = (model.items || []).map(function (item) { return item.en; });
    }
    var cards;
    if (face.portfolio) cards = ["portfolio"];
    else if (face.role === "GM" || face.role === "AGM") cards = (H && H.gmHomeOrder) ? H.gmHomeOrder().slice() : [];
    else if (H && H.isFrontDeskRole && H.isFrontDeskRole(face.role) && H.fdHomeOrder) cards = H.fdHomeOrder().slice();
    else cards = ["today", "own-checklist"];
    var adr = !!face.revenue && (face.portfolio || today.indexOf("ADR") >= 0 || cards.indexOf("adr") >= 0);
    return {
      role: face.role,
      screenRole: face.screenRole,
      portfolio: face.portfolio,
      leader: face.leader,
      allChecklists: face.allChecklists,
      ownChecklist: face.ownChecklist,
      revenue: face.revenue,
      adr: adr,
      mtdYtd: !!face.mtdYtd,
      today: today,
      cards: cards
    };
  }
  function loginScreen(role, opts) {
    opts = opts || {};
    var face = surface(role);
    var navOpts = {
      hotel: opts.hotel || "",
      shuttleHotels: opts.shuttleHotels,
      authRole: face.role,
      gamifyOff: can(face.role, "gamify.off")
    };
    var navIds = nav(face.screenRole, opts.nav, navOpts);
    var tileIds = tiles(face.screenRole, opts.tiles, navOpts);
    return {
      nav: navIds,
      tiles: tileIds,
      side: sideNav(navIds, tileIds, opts.sections),
      home: homeSpec(role)
    };
  }

  var api = {
    norm: norm,
    can: can,
    surface: surface,
    nav: nav,
    tiles: tiles,
    sideNav: sideNav,
    homeSpec: homeSpec,
    loginScreen: loginScreen
  };
  root.HHQScreen = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
