/* Team banners that require acknowledgement.
   GM, AGM, and JR Corporate can post one for a hotel. Targeted staff see it
   pinned at the top of home until they tap Acknowledge. Demo data uses
   example names only. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var DEMO_KEY = "jrportal_staff_banners_v1";
  var HOTELS = ["MSPWE", "MSPAM", "MSPMS"];
  var MANAGE_ROLES = {
    GM: 1, AGM: 1, "Above Property": 1, "JR Corporate": 1,
    gm: 1, agm: 1, above_property: 1, corporate: 1
  };
  var ROLE_KEYS = {
    "Front Desk": ["front_desk"],
    front_desk: ["front_desk"],
    Housekeeping: ["hk_lead", "housekeeping"],
    "HK Lead": ["hk_lead", "housekeeping"],
    hk_lead: ["hk_lead", "housekeeping"],
    Housekeeper: ["housekeeper", "housekeeping"],
    housekeeper: ["housekeeper", "housekeeping"],
    Maintenance: ["maintenance"],
    maintenance: ["maintenance"],
    "Shuttle Driver": ["shuttle_driver", "shuttle"],
    shuttle_driver: ["shuttle_driver", "shuttle"],
    "House Person": ["house_person"],
    house_person: ["house_person"],
    "Laundry Attendant": ["laundry"],
    laundry: ["laundry"],
    "Breakfast Attendant": ["breakfast"],
    breakfast: ["breakfast"],
    Bartender: ["bartender", "bar"],
    bartender: ["bartender", "bar"],
    "Sales Manager": ["sales_manager", "sales"],
    sales_manager: ["sales_manager", "sales"],
    GM: ["gm", "management"],
    gm: ["gm", "management"],
    AGM: ["agm", "management"],
    agm: ["agm", "management"],
    "Above Property": ["above_property"],
    "JR Corporate": ["above_property"],
    above_property: ["above_property"],
    corporate: ["above_property"]
  };
  var AUDIENCE_ROLES = [
    { id: "front_desk", en: "Front Desk", es: "Recepción" },
    { id: "housekeeping", en: "Housekeeping", es: "Ama de llaves" },
    { id: "maintenance", en: "Maintenance", es: "Mantenimiento" },
    { id: "breakfast", en: "Breakfast", es: "Desayuno" },
    { id: "laundry", en: "Laundry", es: "Lavandería" },
    { id: "shuttle", en: "Shuttle", es: "Shuttle" },
    { id: "house_person", en: "House Person", es: "House Person" },
    { id: "bar", en: "Bar", es: "Bar" },
    { id: "management", en: "Management (GM / AGM)", es: "Gerencia (GM / AGM)" },
    { id: "sales", en: "Sales", es: "Ventas" }
  ];
  var ALLOWED_ROLES = {};
  AUDIENCE_ROLES.forEach(function (row) { ALLOWED_ROLES[row.id] = 1; });
  ["hk_lead", "housekeeper", "shuttle_driver", "bartender", "sales_manager", "gm", "agm", "night_audit"].forEach(function (id) {
    ALLOWED_ROLES[id] = 1;
  });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function langNow(lang) {
    if (lang === "es" || lang === "en") return lang;
    return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
  }
  function L(en, es, lang) { return langNow(lang) === "es" ? es : en; }
  function canManage(role) { return !!MANAGE_ROLES[role]; }
  function hotelOk(hotel) { return HOTELS.indexOf(hotel) >= 0; }
  function roleKeys(role) {
    var key = String(role == null ? "" : role);
    if (ROLE_KEYS[key]) return ROLE_KEYS[key].slice();
    var lower = key.toLowerCase().replace(/\s+/g, "_");
    if (ROLE_KEYS[lower]) return ROLE_KEYS[lower].slice();
    return lower ? [lower] : [];
  }
  function personId(person) {
    if (!person) return "";
    return String(person.user_id || person.id || "");
  }
  function displayName(person) {
    if (!person) return "";
    return String(person.preferred_name || person.name || "").trim();
  }
  function chicagoYmd(now) {
    var date = now instanceof Date ? now : new Date(now || Date.now());
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
      }).format(date);
    } catch (e) {
      return date.toISOString().slice(0, 10);
    }
  }
  function isActive(banner, today) {
    if (!banner) return false;
    if (banner.ended_at || banner.endedAt || banner.archived_at || banner.archivedAt) return false;
    var exp = banner.expires_on || banner.expiresOn || "";
    if (exp && String(exp).slice(0, 10) < String(today || chicagoYmd())) return false;
    return true;
  }
  function normalizeRoles(roles) {
    var out = [];
    var seen = {};
    (roles || []).forEach(function (role) {
      var id = String(role || "").toLowerCase().replace(/\s+/g, "_");
      if (!ALLOWED_ROLES[id] || seen[id]) return;
      seen[id] = 1;
      out.push(id);
    });
    return out;
  }
  function normalizeUserIds(ids) {
    var out = [];
    var seen = {};
    (ids || []).forEach(function (id) {
      var key = String(id || "");
      if (!key || seen[key]) return;
      seen[key] = 1;
      out.push(key);
    });
    return out;
  }
  function audienceOf(staff, banner) {
    var people = (staff || []).filter(function (person) {
      return person && person.active !== false && isTargeted(person, banner);
    });
    var seen = {};
    return people.filter(function (person) {
      var id = personId(person);
      if (!id || seen[id]) return false;
      seen[id] = 1;
      return true;
    });
  }
  function isTargeted(person, banner) {
    if (!person || !banner || person.active === false) return false;
    var hotel = banner.hotel || banner.hotel_id || "";
    if (hotel && person.hotel && person.hotel !== hotel) return false;
    if (banner.audience_all || banner.audienceAll) return true;
    var ids = normalizeUserIds(banner.audience_user_ids || banner.audienceUserIds);
    if (ids.indexOf(personId(person)) >= 0) return true;
    var roles = normalizeRoles(banner.audience_roles || banner.audienceRoles);
    if (!roles.length) return false;
    var keys = roleKeys(person.role);
    return keys.some(function (key) { return roles.indexOf(key) >= 0; });
  }
  function messageFor(banner, lang) {
    if (!banner) return "";
    if (langNow(lang) === "es") {
      var es = String(banner.message_es || banner.messageEs || "").trim();
      if (es) return es;
    }
    return String(banner.message_en || banner.messageEn || banner.message || "").trim();
  }
  function ackMap(acks) {
    var map = {};
    (acks || []).forEach(function (row) {
      if (!row) return;
      var bannerId = String(row.banner_id != null ? row.banner_id : (row.bannerId != null ? row.bannerId : ""));
      var user = String(row.user_id || row.userId || "");
      if (!bannerId || !user) return;
      if (!map[bannerId]) map[bannerId] = {};
      map[bannerId][user] = row;
    });
    return map;
  }
  function ackStats(banner, staff, acks) {
    var targets = audienceOf(staff, banner);
    var map = ackMap(acks);
    var id = String(banner && (banner.id != null ? banner.id : "") );
    var done = [];
    var pending = [];
    targets.forEach(function (person) {
      var row = map[id] && map[id][personId(person)];
      if (row) done.push(person);
      else pending.push(person);
    });
    return {
      total: targets.length,
      acknowledged: done.length,
      pending: pending,
      done: done
    };
  }
  function visibleFor(person, banners, acks, today) {
    if (!person) return [];
    var map = ackMap(acks);
    var uid = personId(person);
    return (banners || []).filter(function (banner) {
      if (!isActive(banner, today) || !isTargeted(person, banner)) return false;
      var id = String(banner.id != null ? banner.id : "");
      return !(map[id] && map[id][uid]);
    }).sort(function (a, b) {
      var ua = (a.priority || "") === "urgent" ? 0 : 1;
      var ub = (b.priority || "") === "urgent" ? 0 : 1;
      if (ua !== ub) return ua - ub;
      return String(b.created_at || b.createdAt || "").localeCompare(String(a.created_at || a.createdAt || ""));
    });
  }
  function searchStaff(staff, query) {
    var q = String(query || "").trim().toLowerCase();
    return (staff || []).filter(function (person) {
      if (!person || person.active === false) return false;
      if (!q) return true;
      var blob = [displayName(person), person.name, person.preferred_name, person.role, person.hotel].join(" ").toLowerCase();
      return blob.indexOf(q) >= 0;
    });
  }
  function hotelStaff(staff, hotel) {
    return (staff || []).filter(function (person) {
      return person && person.active !== false && person.hotel === hotel;
    });
  }
  function draftValid(draft) {
    draft = draft || {};
    var message = String(draft.message_en || draft.messageEn || "").trim();
    if (message.length < 1 || message.length > 500) return false;
    var es = String(draft.message_es || draft.messageEs || "").trim();
    if (es && es.length > 500) return false;
    if (draft.priority && draft.priority !== "normal" && draft.priority !== "urgent") return false;
    if (draft.audience_all || draft.audienceAll) return true;
    var roles = normalizeRoles(draft.audience_roles || draft.audienceRoles);
    var ids = normalizeUserIds(draft.audience_user_ids || draft.audienceUserIds);
    return roles.length > 0 || ids.length > 0;
  }
  function audienceLabel(banner, lang) {
    if (!banner) return "";
    if (banner.audience_all || banner.audienceAll) return L("All staff", "Todo el personal", lang);
    var parts = [];
    var roles = normalizeRoles(banner.audience_roles || banner.audienceRoles);
    AUDIENCE_ROLES.forEach(function (row) {
      if (roles.indexOf(row.id) >= 0) parts.push(L(row.en, row.es, lang));
    });
    var ids = normalizeUserIds(banner.audience_user_ids || banner.audienceUserIds);
    if (ids.length) parts.push(L(ids.length === 1 ? "1 person" : ids.length + " people", ids.length === 1 ? "1 persona" : ids.length + " personas", lang));
    return parts.join(L(", ", ", ", lang));
  }
  function exampleBanners(hotel, today) {
    return [{
      id: "ex-banner-1",
      hotel: hotel,
      message_en: "Team huddle in the back office at 3 PM today. (EXAMPLE)",
      message_es: "Reunión del equipo en la oficina a las 3 PM hoy. (EJEMPLO)",
      audience_all: true,
      audience_roles: [],
      audience_user_ids: [],
      priority: "normal",
      expires_on: today,
      created_at: today + "T12:00:00-06:00",
      created_by: "demo-gm"
    }];
  }
  function rowsForView(opts) {
    opts = opts || {};
    var hotel = opts.hotel || "";
    function keep(row) { return !!(row && (!hotel || row.hotel === hotel)); }
    if (!opts.demo) return (opts.live || []).filter(keep);
    var stored = opts.stored || [];
    if (stored.length) return stored.filter(keep);
    return exampleBanners(hotel, opts.today || "");
  }
  function emptyHtml(lang) {
    return "<p class=\"ban-empty\">" + esc(L("No team banners yet.", "Aún no hay avisos del equipo.", lang)) + "</p>";
  }
  function demoUi(cfg) {
    if (cfg === undefined) {
      try { if (typeof authMode !== "undefined" && authMode === "live") return false; } catch (e) {}
      cfg = root.HOTELHQ_CONFIG || null;
    }
    if (cfg && String(cfg.mode) === "live") return false;
    return true;
  }

  var api = {
    HOTELS: HOTELS,
    AUDIENCE_ROLES: AUDIENCE_ROLES,
    canManage: canManage,
    roleKeys: roleKeys,
    personId: personId,
    displayName: displayName,
    chicagoYmd: chicagoYmd,
    isActive: isActive,
    isTargeted: isTargeted,
    audienceOf: audienceOf,
    messageFor: messageFor,
    ackStats: ackStats,
    visibleFor: visibleFor,
    searchStaff: searchStaff,
    hotelStaff: hotelStaff,
    draftValid: draftValid,
    audienceLabel: audienceLabel,
    normalizeRoles: normalizeRoles,
    normalizeUserIds: normalizeUserIds,
    rowsForView: rowsForView,
    emptyHtml: emptyHtml,
    demoUi: demoUi,
    exampleBanners: exampleBanners
  };
  root.StaffBanners = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var liveHotel = "";
  var liveState = "";
  var liveBanners = [];
  var liveAcks = [];
  var liveChannel = null;
  var focusBound = false;
  var fetchTimer = 0;
  var compose = { open: false, query: "", roles: [], people: [], all: false, priority: "normal" };

  function actorNow() {
    var user = {};
    try { user = (typeof meUser === "function" && meUser()) || {}; } catch (e) { user = {}; }
    var role = "";
    try { role = (typeof authRole === "function" && authRole()) || user.role || ""; } catch (e2) { role = user.role || ""; }
    var hotel = user.hotel || "";
    try { if (!hotel && typeof S !== "undefined") hotel = S.hotel || ""; } catch (e3) {}
    return {
      id: personId(user),
      user_id: user.user_id || user.id || "",
      name: displayName(user) || user.name || "",
      role: role,
      hotel: hotel,
      active: user.active !== false
    };
  }
  function staffNow(hotel) {
    var list = [];
    try { list = (typeof USERS !== "undefined" && USERS.length) ? USERS : []; } catch (e) { list = []; }
    if (!list.length) {
      try { list = (typeof EXAMPLE_USERS !== "undefined") ? EXAMPLE_USERS : []; } catch (e2) { list = []; }
    }
    return hotelStaff(list, hotel);
  }
  function demoBag() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY) || "null") || { banners: [], acks: [] }; } catch (e) {
      return { banners: [], acks: [] };
    }
  }
  function saveDemo(bag) {
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(bag)); } catch (e) {}
  }
  function currentModel(hotel) {
    hotel = hotel || actorNow().hotel;
    var today = chicagoYmd();
    if (demoUi()) {
      var bag = demoBag();
      return {
        hotel: hotel,
        banners: rowsForView({ demo: true, stored: bag.banners || [], hotel: hotel, today: today }),
        acks: (bag.acks || []).filter(function (row) { return row && row.hotel === hotel; })
      };
    }
    return {
      hotel: hotel,
      banners: rowsForView({ demo: false, live: liveBanners, hotel: hotel, today: today }),
      acks: (liveAcks || []).filter(function (row) { return row && row.hotel === hotel; })
    };
  }

  function homeHtml() {
    var actor = actorNow();
    if (!actor.id || !hotelOk(actor.hotel)) return "";
    if (!demoUi()) ensureLive(actor.hotel);
    var lang = langNow();
    var model = currentModel(actor.hotel);
    var open = visibleFor(actor, model.banners, model.acks, chicagoYmd());
    if (!open.length) {
      if (!demoUi() && (liveState === "loading" || liveState === "")) return "";
      return "";
    }
    var cards = open.map(function (banner) {
      var urgent = banner.priority === "urgent";
      return '<article class="ban-card' + (urgent ? " ban-urgent" : "") + '" data-id="' + esc(banner.id) + '">' +
        (urgent ? '<p class="ban-kicker">' + esc(L("Urgent", "Urgente", lang)) + "</p>" : "") +
        '<p class="ban-msg">' + esc(messageFor(banner, lang)) + "</p>" +
        '<button type="button" class="btn" data-id="' + esc(banner.id) + '" onclick="StaffBanners.acknowledge(this.getAttribute(\'data-id\'))">' +
        esc(L("Acknowledge", "Enterado", lang)) + "</button></article>";
    }).join("");
    return '<section class="ban-home" id="hhqStaffBanners">' + cards + "</section>";
  }

  function pageHtml() {
    var actor = actorNow();
    var lang = langNow();
    if (!canManage(actor.role)) {
      return "<div class=\"card\"><p>" + esc(L("Only the GM, AGM, or corporate can post a team banner.", "Solo el GM, el AGM o corporativo puede publicar un aviso del equipo.", lang)) + "</p></div>";
    }
    var hotel = actor.hotel;
    if (!hotelOk(hotel)) {
      return "<div class=\"card\"><p>" + esc(L("Choose a hotel first.", "Elige un hotel primero.", lang)) + "</p></div>";
    }
    if (!demoUi()) ensureLive(hotel);
    var model = currentModel(hotel);
    var staff = staffNow(hotel);
    var form = compose.open ? composeHtml(hotel, staff, lang) : "";
    var rows = (model.banners || []).slice().sort(function (a, b) {
      var aa = isActive(a) ? 0 : 1;
      var ba = isActive(b) ? 0 : 1;
      if (aa !== ba) return aa - ba;
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
    var list = rows.length ? rows.map(function (banner) {
      return manageRowHtml(banner, staff, model.acks, lang);
    }).join("") : emptyHtml(lang);
    return "<h2>" + esc(L("Team banners", "Avisos del equipo", lang)) + "</h2>" +
      '<div class="card ban-page"><p class="ban-lead">' + esc(L("Post a banner that targeted staff must acknowledge. You can send it to all staff, chosen departments or roles, specific people, or a mix.", "Publica un aviso que el personal elegido debe confirmar. Puedes enviarlo a todo el personal, a departamentos o puestos, a personas concretas, o a una combinación.", lang)) + "</p>" +
      (compose.open ? "" : '<button type="button" class="btn" onclick="StaffBanners.openCompose()">' + esc(L("New banner", "Nuevo aviso", lang)) + "</button>") +
      form + '<div id="sbList">' + list + "</div></div>";
  }

  function composeHtml(hotel, staff, lang) {
    var people = searchStaff(staff, compose.query);
    var selected = {};
    (compose.people || []).forEach(function (id) { selected[id] = 1; });
    var rolesHtml = AUDIENCE_ROLES.map(function (row) {
      var on = (compose.roles || []).indexOf(row.id) >= 0;
      return '<label class="ban-check"><input type="checkbox" data-role="' + esc(row.id) + '"' + (on ? " checked" : "") +
        ' onchange="StaffBanners.toggleRole(this.getAttribute(\'data-role\'), this.checked)"> ' +
        esc(L(row.en, row.es, lang)) + "</label>";
    }).join("");
    var peopleHtml = people.map(function (person) {
      var id = personId(person);
      return '<label class="ban-check"><input type="checkbox" data-uid="' + esc(id) + '"' + (selected[id] ? " checked" : "") +
        ' onchange="StaffBanners.togglePerson(this.getAttribute(\'data-uid\'), this.checked)"> ' +
        "<span>" + esc(displayName(person) || person.name || "") + "</span> <small>" + esc(person.role || "") + "</small></label>";
    }).join("") || "<p class=\"ban-empty\">" + esc(L("No matching staff.", "No hay personal que coincida.", lang)) + "</p>";
    var draft = {
      message_en: compose.message_en || "",
      message_es: compose.message_es || "",
      audience_all: !!compose.all,
      audience_roles: compose.roles || [],
      audience_user_ids: compose.people || [],
      priority: compose.priority || "normal"
    };
    var preview = audienceOf(staff, Object.assign({ hotel: hotel }, draft));
    var count = preview.length;
    return '<form class="ban-form" onsubmit="StaffBanners.save(event)">' +
      "<label>" + esc(L("Message (English)", "Mensaje (inglés)", lang)) +
      '<textarea id="sbMsgEn" required maxlength="500" oninput="StaffBanners.remember()">' + esc(compose.message_en || "") + "</textarea></label>" +
      "<label>" + esc(L("Spanish (optional). English is shown if this is blank.", "Español (opcional). Si queda vacío, se muestra el inglés.", lang)) +
      '<textarea id="sbMsgEs" maxlength="500" oninput="StaffBanners.remember()">' + esc(compose.message_es || "") + "</textarea></label>" +
      '<fieldset class="ban-pri"><legend>' + esc(L("Priority", "Prioridad", lang)) + "</legend>" +
      '<label class="ban-check"><input type="radio" name="sbPri" value="normal"' + ((compose.priority || "normal") === "normal" ? " checked" : "") + ' onchange="StaffBanners.setPriority(\'normal\')"> ' + esc(L("Normal", "Normal", lang)) + "</label>" +
      '<label class="ban-check"><input type="radio" name="sbPri" value="urgent"' + (compose.priority === "urgent" ? " checked" : "") + ' onchange="StaffBanners.setPriority(\'urgent\')"> ' + esc(L("Urgent", "Urgente", lang)) + "</label></fieldset>" +
      "<label>" + esc(L("Expires (optional)", "Vence (opcional)", lang)) +
      '<input id="sbExp" type="date" value="' + esc(compose.expires_on || "") + '" oninput="StaffBanners.remember()"></label>' +
      '<fieldset class="ban-aud"><legend>' + esc(L("Who should see this", "Quién debe verlo", lang)) + "</legend>" +
      '<label class="ban-check ban-all"><input id="sbAll" type="checkbox"' + (compose.all ? " checked" : "") + ' onchange="StaffBanners.setAll(this.checked)"> ' +
      esc(L("All staff at this hotel", "Todo el personal de este hotel", lang)) + "</label>" +
      "<p>" + esc(L("Departments or roles", "Departamentos o puestos", lang)) + "</p>" +
      '<div class="ban-roles">' + rolesHtml + "</div>" +
      "<p>" + esc(L("Specific people", "Personas concretas", lang)) + "</p>" +
      '<input id="sbSearch" type="search" value="' + esc(compose.query || "") + '" placeholder="' + esc(L("Search staff", "Buscar personal", lang)) +
      '" oninput="StaffBanners.setQuery(this.value)" aria-label="' + esc(L("Search staff", "Buscar personal", lang)) + '">' +
      '<div class="ban-people" id="sbPeople">' + peopleHtml + "</div>" +
      '<p class="ban-count">' + esc(L("This banner goes to ", "Este aviso llega a ", lang) + count + L(count === 1 ? " person." : " people.", count === 1 ? " persona." : " personas.", lang)) + "</p>" +
      "</fieldset>" +
      '<p class="ban-err" id="sbErr"></p>' +
      '<div class="ban-actions"><button type="submit" class="btn">' + esc(L("Post banner", "Publicar aviso", lang)) +
      '</button><button type="button" class="btn2" onclick="StaffBanners.closeCompose()">' + esc(L("Cancel", "Cancelar", lang)) + "</button></div></form>";
  }

  function manageRowHtml(banner, staff, acks, lang) {
    var stats = ackStats(banner, staff, acks);
    var active = isActive(banner);
    var pending = (stats.pending || []).map(function (person) {
      return "<li>" + esc(displayName(person) || person.name || "") + " <small>" + esc(person.role || "") + "</small></li>";
    }).join("");
    var actions = "";
    if (active) {
      actions = '<div class="ban-actions"><button type="button" class="btn2" data-id="' + esc(banner.id) + '" onclick="StaffBanners.endBanner(this.getAttribute(\'data-id\'))">' +
        esc(L("End", "Terminar", lang)) + '</button><button type="button" class="btn2" data-id="' + esc(banner.id) + '" onclick="StaffBanners.archiveBanner(this.getAttribute(\'data-id\'))">' +
        esc(L("Archive", "Archivar", lang)) + "</button></div>";
    } else {
      actions = "<p class=\"ban-ended\">" + esc(L("Ended or archived", "Terminado o archivado", lang)) + "</p>";
    }
    return '<article class="ban-row' + (banner.priority === "urgent" ? " ban-urgent" : "") + (active ? "" : " ban-done") + '">' +
      (banner.priority === "urgent" ? '<p class="ban-kicker">' + esc(L("Urgent", "Urgente", lang)) + "</p>" : "") +
      '<p class="ban-msg">' + esc(messageFor(banner, lang)) + "</p>" +
      "<p class=\"ban-meta\">" + esc(audienceLabel(banner, lang)) + " · " +
      esc(L(stats.acknowledged + " of " + stats.total + " acknowledged", stats.acknowledged + " de " + stats.total + " confirmados", lang)) + "</p>" +
      (pending ? "<details><summary>" + esc(L("Who has not acknowledged", "Quién no ha confirmado", lang)) + " (" + stats.pending.length + ")</summary><ul>" + pending + "</ul></details>" : "") +
      actions + "</article>";
  }

  function readCompose() {
    var en = document.getElementById("sbMsgEn");
    var es = document.getElementById("sbMsgEs");
    var exp = document.getElementById("sbExp");
    if (en) compose.message_en = en.value;
    if (es) compose.message_es = es.value;
    if (exp) compose.expires_on = exp.value;
    return compose;
  }
  function showPage() {
    if (typeof S !== "undefined" && S.tab === "banners" && typeof render === "function") render();
  }
  function paintHome() {
    if (typeof document === "undefined") return;
    var current = document.getElementById("hhqStaffBanners");
    var html = homeHtml();
    if (current && html) { current.outerHTML = html; return; }
    if (current && !html) { current.remove(); return; }
    if (!html) return;
    var today = document.getElementById("hhqToday");
    var audit = document.getElementById("naHome");
    if (today && audit && today.parentNode && today.parentNode === audit.parentNode) {
      var follows = audit.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (follows) { today.insertAdjacentHTML("afterbegin", html); return; }
    }
    var focus = document.getElementById("hhqFocus");
    var top = focus && focus.firstChild;
    if (top && top.insertAdjacentHTML) top.insertAdjacentHTML("afterbegin", html);
  }

  api.homeHtml = homeHtml;
  api.page = pageHtml;
  api.openCompose = function () {
    compose = { open: true, query: "", roles: [], people: [], all: false, priority: "normal", message_en: "", message_es: "", expires_on: "" };
    showPage();
  };
  api.closeCompose = function () {
    compose.open = false;
    showPage();
  };
  api.remember = function () { readCompose(); };
  api.setPriority = function (value) { compose.priority = value === "urgent" ? "urgent" : "normal"; };
  api.setAll = function (on) { compose.all = !!on; readCompose(); showPage(); };
  api.toggleRole = function (role, on) {
    var id = String(role || "");
    compose.roles = normalizeRoles(compose.roles || []);
    var i = compose.roles.indexOf(id);
    if (on && i < 0) compose.roles.push(id);
    if (!on && i >= 0) compose.roles.splice(i, 1);
    readCompose();
    showPage();
  };
  api.togglePerson = function (id, on) {
    compose.people = normalizeUserIds(compose.people || []);
    var i = compose.people.indexOf(String(id || ""));
    if (on && i < 0) compose.people.push(String(id || ""));
    if (!on && i >= 0) compose.people.splice(i, 1);
    readCompose();
    showPage();
  };
  api.setQuery = function (value) {
    compose.query = String(value || "");
    readCompose();
    showPage();
  };
  api.save = function (event) {
    if (event && event.preventDefault) event.preventDefault();
    readCompose();
    var actor = actorNow();
    var draft = {
      hotel: actor.hotel,
      message_en: String(compose.message_en || "").trim(),
      message_es: String(compose.message_es || "").trim() || null,
      audience_all: !!compose.all,
      audience_roles: normalizeRoles(compose.roles),
      audience_user_ids: normalizeUserIds(compose.people),
      priority: compose.priority === "urgent" ? "urgent" : "normal",
      expires_on: compose.expires_on || null
    };
    var err = document.getElementById("sbErr");
    if (!canManage(actor.role) || !draftValid(draft)) {
      if (err) err.textContent = L("Add a message and choose who should see it.", "Escribe un mensaje y elige quién debe verlo.");
      return;
    }
    if (demoUi()) {
      var bag = demoBag();
      if (!bag.banners.length) bag.banners = exampleBanners(actor.hotel, chicagoYmd());
      draft.id = "demo-" + Date.now();
      draft.created_at = new Date().toISOString();
      draft.created_by = actor.id;
      bag.banners.unshift(draft);
      saveDemo(bag);
      compose.open = false;
      if (typeof render === "function") render();
      return;
    }
    if (typeof sb === "undefined" || !sb || !sb.from) {
      if (err) err.textContent = L("Could not post the banner.", "No se pudo publicar el aviso.");
      return;
    }
    sb.from("staff_banners").insert({
      hotel: draft.hotel,
      message_en: draft.message_en,
      message_es: draft.message_es,
      audience_all: draft.audience_all,
      audience_roles: draft.audience_roles,
      audience_user_ids: draft.audience_user_ids,
      priority: draft.priority,
      expires_on: draft.expires_on
    }).select("*").then(function (res) {
      if (res.error) {
        if (err) err.textContent = L("Could not post the banner.", "No se pudo publicar el aviso.");
        return;
      }
      compose.open = false;
      loadLive(actor.hotel, true);
    }, function () {
      if (err) err.textContent = L("Could not post the banner.", "No se pudo publicar el aviso.");
    });
  };
  api.acknowledge = function (id) {
    var actor = actorNow();
    var bannerId = id == null ? "" : id;
    if (!actor.id || bannerId === "") return;
    if (demoUi()) {
      var bag = demoBag();
      if (!bag.banners.length) bag.banners = exampleBanners(actor.hotel, chicagoYmd());
      var exists = (bag.acks || []).some(function (row) {
        return String(row.banner_id) === String(bannerId) && String(row.user_id) === String(actor.id);
      });
      if (!exists) {
        bag.acks = bag.acks || [];
        bag.acks.push({ banner_id: bannerId, user_id: actor.id, hotel: actor.hotel, acknowledged_at: new Date().toISOString() });
        saveDemo(bag);
      }
      if (typeof render === "function") render();
      else paintHome();
      return;
    }
    if (typeof sb === "undefined" || !sb || !sb.from) return;
    sb.from("staff_banner_acks").insert({
      banner_id: isFinite(Number(bannerId)) ? Number(bannerId) : bannerId,
      user_id: actor.user_id || actor.id,
      hotel: actor.hotel
    }).then(function (res) {
      if (res && res.error) return;
      liveAcks = (liveAcks || []).concat([{
        banner_id: bannerId,
        user_id: actor.user_id || actor.id,
        hotel: actor.hotel,
        acknowledged_at: new Date().toISOString()
      }]);
      paintHome();
      if (typeof S !== "undefined" && S.tab === "banners" && typeof render === "function") render();
    }, function () {});
  };
  function closeBanner(id, field) {
    var actor = actorNow();
    if (!canManage(actor.role) || id == null || id === "") return;
    var patch = {};
    patch[field] = new Date().toISOString();
    if (demoUi()) {
      var bag = demoBag();
      if (!bag.banners.length) bag.banners = exampleBanners(actor.hotel, chicagoYmd());
      bag.banners = (bag.banners || []).map(function (row) {
        if (String(row.id) !== String(id) || row[field]) return row;
        var copy = {};
        Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
        copy[field] = patch[field];
        return copy;
      });
      saveDemo(bag);
      if (typeof render === "function") render();
      return;
    }
    if (typeof sb === "undefined" || !sb || !sb.from) return;
    sb.from("staff_banners").update(patch).eq("id", id).then(function () {
      loadLive(actor.hotel, true);
    }, function () {});
  }
  api.endBanner = function (id) { closeBanner(id, "ended_at"); };
  api.archiveBanner = function (id) { closeBanner(id, "archived_at"); };

  function loadLive(hotel, force) {
    if (!hotelOk(hotel)) return;
    if (!force && liveHotel === hotel && (liveState === "loading" || liveState === "ready" || liveState === "error")) {
      startRealtime(hotel);
      return;
    }
    var keep = liveHotel === hotel && liveState === "ready";
    liveHotel = hotel;
    if (!keep) {
      liveState = "loading";
      liveBanners = [];
      liveAcks = [];
    }
    if (typeof sb === "undefined" || !sb || !sb.from) {
      liveState = "error";
      return;
    }
    Promise.all([
      sb.from("staff_banners").select("id,hotel,message_en,message_es,audience_all,audience_roles,audience_user_ids,priority,expires_on,created_by,created_at,ended_at,archived_at").eq("hotel", hotel).limit(200),
      sb.from("staff_banner_acks").select("banner_id,user_id,hotel,acknowledged_at").eq("hotel", hotel).limit(4000)
    ]).then(function (pair) {
      if (liveHotel !== hotel) return;
      var banners = pair[0] || {};
      var acks = pair[1] || {};
      if (banners.error || acks.error) {
        if (!keep) liveState = "error";
      } else {
        liveBanners = banners.data || [];
        liveAcks = acks.data || [];
        liveState = "ready";
      }
      startRealtime(hotel);
      paintHome();
      if (typeof S !== "undefined" && S.tab === "banners" && typeof render === "function") render();
    }, function () {
      if (liveHotel !== hotel) return;
      if (!keep) liveState = "error";
      startRealtime(hotel);
      paintHome();
    });
  }
  function ensureLive(hotel) { loadLive(hotel, false); }
  function stopRealtime() {
    if (liveChannel && root.sb && typeof root.sb.removeChannel === "function") {
      try { root.sb.removeChannel(liveChannel); } catch (e) {}
    }
    liveChannel = null;
  }
  function startRealtime(hotel) {
    if (demoUi()) return null;
    if (!hotelOk(hotel) || !root.sb || typeof root.sb.channel !== "function") return null;
    if (liveChannel && liveChannel._hhqHotel === hotel) return liveChannel;
    stopRealtime();
    var ch = root.sb.channel("hhq-staff-banners-" + hotel);
    ch.on("postgres_changes", { event: "*", schema: "public", table: "staff_banners", filter: "hotel=eq." + hotel }, function () {
      scheduleLiveFetch(hotel);
    });
    ch.on("postgres_changes", { event: "*", schema: "public", table: "staff_banner_acks", filter: "hotel=eq." + hotel }, function (payload) {
      var row = payload && payload.new;
      if (row && payload.eventType !== "DELETE") {
        liveAcks = (liveAcks || []).filter(function (ack) {
          return !(String(ack.banner_id) === String(row.banner_id) && String(ack.user_id) === String(row.user_id));
        }).concat([row]);
        paintHome();
        if (typeof S !== "undefined" && S.tab === "banners") scheduleLiveFetch(hotel);
      } else {
        scheduleLiveFetch(hotel);
      }
    });
    ch.subscribe();
    ch._hhqHotel = hotel;
    liveChannel = ch;
    bindFocusRefresh();
    return ch;
  }
  function scheduleLiveFetch(hotel) {
    if (fetchTimer) clearTimeout(fetchTimer);
    fetchTimer = setTimeout(function () {
      fetchTimer = 0;
      loadLive(hotel || liveHotel, true);
    }, 250);
  }
  function onAppFocus() {
    if (demoUi()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    if (liveHotel) loadLive(liveHotel, true);
  }
  function bindFocusRefresh() {
    if (focusBound || typeof document === "undefined") return;
    focusBound = true;
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") onAppFocus();
    });
    if (typeof window !== "undefined") window.addEventListener("focus", onAppFocus);
  }
  api.startRealtime = startRealtime;
  api.stopRealtime = stopRealtime;
  api.bindFocusRefresh = bindFocusRefresh;
  api.demoUi = demoUi;
  api.refresh = function () {
    var actor = actorNow();
    if (actor.hotel && !demoUi()) loadLive(actor.hotel, true);
    else paintHome();
  };
  api.resetDemo = function () {
    try { localStorage.removeItem(DEMO_KEY); } catch (e) {}
  };

  if (typeof M !== "undefined") M.banners = ["📢", "Team banners"];
  if (typeof I18N !== "undefined" && I18N.es) I18N.es["Team banners"] = "Avisos del equipo";
  if (typeof V !== "undefined") V.banners = function () { return api.page(); };
  if (typeof tilesFor === "function") {
    var prevTiles = tilesFor;
    root.tilesFor = function (role) {
      var list = (prevTiles(role) || []).slice();
      var who = actorNow().role || role;
      if (canManage(who) && list.indexOf("banners") < 0) list.splice(Math.min(2, list.length), 0, "banners");
      return list;
    };
  }
  try { if (typeof NOCOLS !== "undefined" && NOCOLS.indexOf("banners") < 0) NOCOLS.push("banners"); } catch (e) {}
  try { if (typeof RSEC !== "undefined" && RSEC[4] && RSEC[4][2].indexOf("banners") < 0) RSEC[4][2].push("banners"); } catch (e2) {}

  var css = document.createElement("style");
  css.textContent = [
    ".ban-home{display:flex;flex-direction:column;gap:8px;margin:0 0 12px}",
    ".ban-page,.ban-card,.ban-row,.ban-form{color:#1c2430;overflow:visible}",
    ".ban-card,.ban-row{background:#fff;border:1px solid #e2e6ec;border-left:4px solid #0c3d5c;border-radius:14px;padding:16px}",
    ".ban-msg{margin:0 0 8px;font-size:17px;line-height:1.5;font-weight:700;color:#1c2430;white-space:normal;overflow:visible;overflow-wrap:anywhere}",
    "#app .ban-card .btn,#app .ban-page>.btn,#app .ban-actions .btn,#app .ban-actions .btn2{min-height:48px!important;font-size:17px}",
    ".ban-card .btn{width:100%}",
    ".ban-urgent{border-left-color:#b42318;background:#fdecea;color:#1c2430}",
    ".ban-kicker{color:#b42318;font-size:13px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;margin:0 0 4px}",
    ".ban-page .ban-lead{margin:0 0 12px;font-size:17px;line-height:1.5;font-weight:600;color:#1c2430;white-space:normal;overflow-wrap:anywhere}",
    ".ban-form{display:flex;flex-direction:column;gap:10px;margin:12px 0;padding:12px;border:1px solid #e6e8ee;border-radius:12px;background:#f8fafc}",
    ".ban-form label,.ban-form fieldset,.ban-form legend{display:flex;flex-direction:column;gap:6px;font-size:17px;font-weight:700;color:#1c2430}",
    ".ban-form label.ban-check{flex-direction:row;align-items:center}",
    "#app .ban-check input[type=checkbox],#app .ban-check input[type=radio]{width:22px;min-width:22px;height:22px;min-height:22px!important;flex:none;margin:0;display:inline-block}",
    ".ban-check span{min-width:0}",
    ".ban-form textarea,.ban-form input[type=date],.ban-form input[type=search]{width:100%;min-height:48px;border:1px solid #d5dde6;border-radius:10px;padding:8px 10px;font:inherit;font-size:17px;color:#1c2430;background:#fff}",
    ".ban-form textarea{min-height:88px}",
    ".ban-check{display:flex;align-items:center;gap:8px;min-height:48px;font-size:17px;font-weight:650;margin:0;color:#1c2430}",
    ".ban-check small{font-size:15px;color:#3e4a59}",
    ".ban-roles,.ban-people{display:flex;flex-direction:column;max-height:220px;overflow:auto;padding:6px 0}",
    ".ban-count,.ban-meta,.ban-ended,.ban-empty{color:#3e4a59;font-size:17px;line-height:1.45;font-weight:650;white-space:normal;overflow-wrap:anywhere}",
    ".ban-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}",
    ".ban-actions button{flex:1 1 140px}",
    ".ban-err{color:#b42318;font-size:17px;font-weight:700;min-height:1em}",
    ".ban-row.ban-done{opacity:.85}",
    ".ban-row ul,.ban-row li{margin:6px 0 0;padding:0;color:#1c2430;font-size:17px;line-height:1.45}",
    ".ban-row ul{padding-left:18px}",
    ".ban-row summary{font-size:17px;line-height:1.4;color:#1c2430;min-height:48px;display:flex;align-items:center}",
    "@media (min-width:1024px){#app:has(.ban-page)>.pgbar.ux-sticky{position:static;top:auto}}"
  ].join("");
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
