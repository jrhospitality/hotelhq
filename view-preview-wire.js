/* Paints the staff-view preview and keeps it read-only.
   The signed-in id stays in S.uid. While a preview is open, meUser() returns
   a display record (id, name, role, hotel) so the existing pages render with
   that person's role and hotel. The record has no PIN and no Hotel
   Effectiveness code. Saves, acknowledgements, punches, checklist checks,
   and point approvals return before they change anything. */
(function (root) {
  "use strict";

  var P = root.HHQPreview;
  if (!P || typeof document === "undefined") return;

  var realMe = typeof meUser === "function" ? meUser : function () { return null; };
  var held = null;

  function lang() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function people() {
    try { return (typeof USERS !== "undefined" && USERS) || []; } catch (e) { return []; }
  }
  function findPerson(id) {
    var want = String(id || "");
    var list = people();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && (list[i].id === want || list[i].user_id === want)) return list[i];
    }
    return null;
  }
  function snapshot() {
    return {
      role: S.role,
      hotel: S.hotel,
      tab: S.tab,
      hhqDrill: S.hhqDrill || 0,
      naHotel: S.naHotel || ""
    };
  }
  function faceOf(sub) {
    if (root.HHQScreen && HHQScreen.surface) return HHQScreen.surface(sub && sub.role);
    return { role: (sub && sub.role) || "", screenRole: (sub && (sub.viewRole || sub.role)) || "", portfolio: false };
  }
  function applySurface() {
    var sub = P.subject();
    if (!sub) return;
    var face = faceOf(sub);
    S.role = face.screenRole;
    if (sub.hotel) {
      S.hotel = sub.hotel;
      S.naHotel = sub.hotel;
    } else if (held) {
      S.hotel = held.hotel;
      S.naHotel = held.naHotel || "";
    }
    S.tab = "home";
    S.hhqDrill = face.portfolio ? 0 : 0;
  }
  function enter(id) {
    var real = realMe();
    var person = findPerson(id);
    if (!real || !person || !P.canPreview(real, person)) return;
    if (!P.active()) held = snapshot();
    var result = P.start(real, person);
    if (!result.ok) return;
    applySurface();
    if (typeof render === "function") render();
    try { scrollTo(0, 0); } catch (e) {}
  }
  function leave() {
    P.stop();
    if (held) {
      S.role = held.role;
      S.hotel = held.hotel;
      S.tab = held.tab || "home";
      S.hhqDrill = held.hhqDrill || 0;
      S.naHotel = held.naHotel || "";
      held = null;
    }
    if (typeof render === "function") render();
    try { scrollTo(0, 0); } catch (e2) {}
  }
  P.exit = leave;
  P.realUser = function () { return realMe(); };
  function personForRole(role, hotel) {
    var want = P.norm(role);
    var list = people().filter(function (person) {
      if (!person || person.active === false) return false;
      if (P.norm(person.role) !== want) return false;
      if (hotel && person.hotel && person.hotel !== hotel) return false;
      if (hotel && !person.hotel && want !== "Above Property") return false;
      return true;
    });
    list.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || "")); });
    return list[0] || null;
  }
  var corePosition = P.startPosition;
  P.viewPosition = function (role) {
    var real = realMe();
    if (!real || !P.canOpen(real)) return { ok: false, error: "denied" };
    var hotel = (held && held.hotel) || S.hotel;
    var person = personForRole(role, hotel);
    if (person && P.canPreview(real, person)) {
      enter(person.id);
      return { ok: !!P.active() };
    }
    var was = P.active();
    if (!was) held = snapshot();
    var result = corePosition(real, role, hotel);
    if (!result || !result.ok) {
      if (!was) { held = null; P.stop(); }
      return result;
    }
    applySurface();
    if (typeof render === "function") render();
    try { scrollTo(0, 0); } catch (e) {}
    return result;
  };
  root.hhqPreviewEnter = enter;

  if (typeof enforceAccess === "function") {
    var prevEnforce = enforceAccess;
    enforceAccess = function () {
      var out = prevEnforce.apply(this, arguments);
      if (!P.active()) return out;
      var sub = P.subject();
      if (!sub) return out;
      var face = faceOf(sub);
      S.role = face.screenRole;
      if (sub.hotel) {
        S.hotel = sub.hotel;
        S.naHotel = sub.hotel;
      }
      return out;
    };
  }

  var shownMe = function () {
    var real = realMe();
    if (!real || !P.active()) return real;
    var shown = P.displayUser(P.subject());
    return shown || real;
  };
  try { meUser = shownMe; } catch (e) {}
  root.meUser = shownMe;

  function guard(name, kind) {
    var fn = root[name];
    if (typeof fn !== "function" || fn.__hhqPreview) return;
    var wrapped = function () {
      if (P.blocks(kind)) return;
      return fn.apply(this, arguments);
    };
    wrapped.__hhqPreview = true;
    root[name] = wrapped;
  }
  ["tg", "sbToggle"].forEach(function (name) { guard(name, "checklist"); });
  ["acknowledgeAlert", "ackAlert", "ackEsc", "undoAlert", "undoEsc", "grAck", "grUndo"].forEach(function (name) { guard(name, "acknowledge"); });
  ["nmApprove", "nmDeny"].forEach(function (name) { guard(name, "approve"); });
  ["setHomeTiles", "queuePush", "resetStaffPin", "savePreferred", "addW", "addN", "addChkNote", "setHkPri", "addI"].forEach(function (name) {
    guard(name, "write");
  });
  if (root.OTX) {
    ["clockOut", "load", "carry", "task", "cfg"].forEach(function (name) {
      var fn = root.OTX[name];
      if (typeof fn !== "function") return;
      root.OTX[name] = function () {
        if (P.blocks(name === "clockOut" ? "punch" : "write")) return;
        return fn.apply(this, arguments);
      };
    });
  }
  if (typeof signOut === "function") {
    var prevOut = signOut;
    signOut = function () {
      P.stop();
      held = null;
      return prevOut.apply(this, arguments);
    };
  }

  function blockedQuery() {
    var done = Promise.resolve({ data: null, error: { message: "Preview only" } });
    var stub = {
      eq: function () { return stub; },
      neq: function () { return stub; },
      in: function () { return stub; },
      is: function () { return stub; },
      order: function () { return stub; },
      limit: function () { return stub; },
      select: function () { return stub; },
      single: function () { return done; },
      maybeSingle: function () { return done; },
      then: done.then.bind(done),
      catch: done.catch.bind(done)
    };
    return stub;
  }
  function guardClient(client) {
    if (!client || client.__hhqPreview || typeof client.from !== "function") return;
    var origFrom = client.from.bind(client);
    client.from = function (table) {
      var query = origFrom(table);
      ["insert", "update", "upsert", "delete"].forEach(function (method) {
        if (!query || typeof query[method] !== "function") return;
        var orig = query[method].bind(query);
        query[method] = function () {
          if (P.blocks("write")) return blockedQuery();
          return orig.apply(null, arguments);
        };
      });
      return query;
    };
    if (typeof client.rpc === "function") {
      var origRpc = client.rpc.bind(client);
      client.rpc = function (name, args) {
        if (P.blocksRpc(name)) return Promise.resolve({ data: null, error: { message: "Preview only" } });
        return origRpc(name, args);
      };
    }
    client.__hhqPreview = true;
  }
  function watchClient() {
    try { guardClient(root.sb); } catch (e) {}
  }

  function allowedNode(node) {
    if (!node || !node.closest) return false;
    if (node.closest("[data-preview-allow]")) return true;
    if (node.closest("#signout, #deskSignout, #shiftStay, #hdone, #hbar")) return true;
    if (node.closest("summary")) return true;
    var sub = P.subject();
    if (sub && sub.role === "Above Property" && node.closest("#hotel")) return true;
    if (sub && (sub.role === "GM" || sub.role === "AGM" || sub.role === "Above Property") && node.closest("#role")) return true;
    var el = node.closest("[onclick]");
    return !!(el && P.allowsClick(el.getAttribute("onclick")));
  }
  function blockEvent(e) {
    if (!P.active()) return;
    if (allowedNode(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    var text = P.label(P.subject(), P.viewer(), lang());
    try { if (typeof showToast === "function") showToast(text.note); } catch (err) {}
  }
  document.addEventListener("click", blockEvent, true);
  document.addEventListener("change", blockEvent, true);
  document.addEventListener("submit", blockEvent, true);
  document.addEventListener("keydown", function (e) {
    if (!P.active() || (e.key !== "Enter" && e.key !== " ")) return;
    if (allowedNode(e.target)) return;
    var tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") blockEvent(e);
  }, true);

  function roleText(role) {
    try { if (typeof roleName === "function") return roleName(role); } catch (e) {}
    return role || "";
  }
  function hotelText(code) {
    if (!code) return lang() === "es" ? "JR Corporativo" : "JR Corporate";
    try { if (typeof HOTELS !== "undefined" && HOTELS[code]) return HOTELS[code]; } catch (e) {}
    return code;
  }
  function paintBar() {
    var bar = document.getElementById("hhqPreviewBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "hhqPreviewBar";
      bar.setAttribute("role", "status");
      var hdr = document.getElementById("hdr");
      if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(bar, hdr.nextSibling);
      else document.body.insertBefore(bar, document.body.firstChild);
    }
    if (!P.active()) {
      bar.hidden = true;
      bar.textContent = "";
      document.body.classList.remove("hhq-previewing");
      return;
    }
    var text = P.label(P.subject(), P.viewer(), lang());
    var sub = P.subject();
    var position = roleText(sub.role) || text.position;
    bar.hidden = false;
    bar.textContent = "";
    bar.setAttribute("data-view-as", sub.role || "");
    document.body.classList.add("hhq-previewing");
    var title = document.createElement("span");
    title.id = "hhqPreviewTitle";
    title.textContent = (lang() === "es" ? "Viendo como " : "Viewing as ") + position + " - ";
    var exit = document.createElement("button");
    exit.type = "button";
    exit.id = "hhqPreviewExit";
    exit.setAttribute("data-preview-allow", "exit");
    exit.textContent = text.exit;
    exit.onclick = leave;
    title.appendChild(exit);
    bar.appendChild(title);
  }
  function paintPicker() {
    var roleBox = document.getElementById("role");
    if (!roleBox || !roleBox.parentNode) return;
    var slot = document.getElementById("previewSlot");
    if (!slot) {
      slot = document.createElement("div");
      slot.id = "previewSlot";
      roleBox.parentNode.insertBefore(slot, roleBox.nextSibling);
    }
    var real = (typeof meUser === "function" ? meUser() : null) || realMe();
    slot.textContent = "";
    if (!real || !P.canOpen(real)) {
      slot.hidden = true;
      return;
    }
    var list = P.candidates(real, people());
    if (!list.length && !P.active()) {
      slot.hidden = true;
      return;
    }
    slot.hidden = false;
    var text = P.label(P.subject(), P.viewer() || P.card(real), lang());
    var lab = document.createElement("label");
    lab.className = "login-lab";
    lab.htmlFor = "hhqPreviewPick";
    lab.textContent = text.pick;
    var select = document.createElement("select");
    select.id = "hhqPreviewPick";
    select.setAttribute("data-preview-allow", "pick");
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = text.placeholder;
    select.appendChild(blank);
    var showHotel = normRole(real.role) === "Above Property";
    list.forEach(function (person) {
      var opt = document.createElement("option");
      opt.value = person.id;
      opt.textContent = person.name + " · " + roleText(person.role) + (showHotel && person.hotel ? " · " + person.hotel : "");
      select.appendChild(opt);
    });
    var current = P.subject();
    select.value = current ? current.id : "";
    select.onchange = function () {
      if (!select.value) { if (P.active()) leave(); return; }
      enter(select.value);
    };
    slot.appendChild(lab);
    slot.appendChild(select);
  }
  function normRole(role) {
    try { return P.norm(role); } catch (e) { return role || ""; }
  }
  function paint() {
    watchClient();
    try { paintBar(); } catch (e) {}
    try { paintPicker(); } catch (e2) {}
  }

  var css = document.createElement("style");
  css.textContent = [
    "#hhqPreviewBar{position:sticky;top:0;z-index:80;display:flex;align-items:center;background:#7a2e0e;color:#fff;padding:4px 12px;font-weight:800;font-size:14px;line-height:1.2}",
    "#hhqPreviewBar[hidden]{display:none}",
    "#hhqPreviewTitle{display:flex;align-items:center;font-size:14px}",
    "#hhqPreviewExit{margin:0 0 0 4px;padding:0;border:0;background:transparent;color:#fff;font:inherit;font-weight:800;text-decoration:underline;min-height:32px;cursor:pointer}",
    "#previewSlot{margin-top:8px}",
    "#previewSlot select{width:100%;min-height:44px}"
  ].join("");
  document.head.appendChild(css);

  setTimeout(function () {
    if (typeof render !== "function") return;
    var prev = render;
    render = function () {
      var out = prev.apply(this, arguments);
      try { paint(); } catch (e) {}
      return out;
    };
    try { if (realMe()) render(); } catch (e2) {}
  }, 0);
})(typeof window !== "undefined" ? window : globalThis);
