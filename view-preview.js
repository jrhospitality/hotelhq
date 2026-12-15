/* Read-only view of another position's HotelHQ screen.
   The signed-in session does not change. Who may open it is HHQ.can(role,
   "leader.viewAs"), the same cap a real sign-in uses. The screen, nav, and
   gates come from HHQScreen, the same module a real sign-in uses. A GM or
   AGM may open someone at their own hotel. Above Property may open any hotel.
   The card is id, name, role, and hotel. It never carries a PIN or a Hotel
   Effectiveness code. */
(function (root) {
  "use strict";

  var ALIAS = {
    "JR Corporate": "Above Property",
    corporate: "Above Property",
    above_property: "Above Property",
    gm: "GM",
    agm: "AGM",
    front_desk: "Front Desk",
    hk_lead: "Housekeeping",
    "HK Lead": "Housekeeping"
  };
  var READ_RPC = {
    qotd_get_freq: 1,
    qotd_pending: 1,
    qotd_pool_health: 1,
    qotd_get_points: 1,
    qotd_team_missing: 1,
    staff_sign_in_search: 1,
    staff_sign_in_directory: 1
  };
  var NAV_CLICK = /^(go|setRole|setHotel|hhqOpenIssues|hhqOpenRooms|hhqOpenHotel|hhqPortfolio|hhqDrill|hhqDrillBack|tp|respBack|qaGo)\(/;
  var state = null;

  function norm(role) {
    var key = role == null ? "" : String(role);
    if (root.HHQ && root.HHQ.norm) {
      try { return root.HHQ.norm(key) || key; } catch (e) {}
    }
    return ALIAS[key] || key;
  }
  function screenApi() { return root.HHQScreen || null; }
  function hotelOf(person) {
    var hotel = person && person.hotel != null ? String(person.hotel).trim() : "";
    if (!hotel || hotel === "CORP" || hotel === "JR Corporate") return "";
    return hotel;
  }
  function cleanId(person) {
    var id = String((person && (person.id || person.user_id)) || "");
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) return "";
    return id;
  }
  function cleanName(person) {
    var preferred = person && person.preferred_name ? String(person.preferred_name).replace(/^\s+|\s+$/g, "") : "";
    var name = person && person.name ? String(person.name).replace(/^\s+|\s+$/g, "") : "";
    var shown = preferred || name;
    return shown.length > 80 ? shown.slice(0, 80) : shown;
  }
  function card(person) {
    person = person || {};
    return {
      id: cleanId(person),
      name: cleanName(person),
      role: norm(person.role),
      hotel: hotelOf(person)
    };
  }
  function withView(row) {
    row.viewRole = row.role;
    return row;
  }
  function copy(row) {
    if (!row) return null;
    return { id: row.id, name: row.name, role: row.role, hotel: row.hotel, viewRole: row.viewRole };
  }
  function samePerson(a, b) {
    if (!a || !b || !a.id || !b.id) return false;
    if (a.id === b.id) return true;
    var left = String(a.user_id || "");
    var right = String(b.user_id || "");
    return (!!left && (left === b.id || left === right)) || (!!right && right === a.id);
  }
  function canOpen(viewer) {
    var role = norm(viewer && viewer.role);
    if (root.HHQ && root.HHQ.can) return !!root.HHQ.can(role, "leader.viewAs");
    return false;
  }
  function canPreview(viewer, subject) {
    if (!viewer || !subject) return false;
    if (!canOpen(viewer)) return false;
    var who = card(viewer);
    var them = card(subject);
    if (!who.id || !them.id || !them.name || !them.role) return false;
    if (samePerson(viewer, subject) || who.id === them.id) return false;
    if (subject.active === false) return false;
    if (norm(viewer.role) === "Above Property") return true;
    return !!who.hotel && who.hotel === them.hotel;
  }
  function candidates(viewer, people) {
    return (people || []).filter(function (person) {
      return canPreview(viewer, person);
    }).map(card).sort(function (a, b) {
      if (a.hotel !== b.hotel) return a.hotel < b.hotel ? -1 : 1;
      return a.name < b.name ? -1 : 1;
    });
  }
  function start(viewer, subject) {
    if (!canPreview(viewer, subject)) return { ok: false, error: "denied" };
    state = { viewer: card(viewer), subject: withView(card(subject)), position: false };
    return { ok: true, preview: copy(state.subject) };
  }
  function startPosition(viewer, position, hotel) {
    if (!canOpen(viewer)) return { ok: false, error: "denied" };
    var role = norm(position);
    if (!role) return { ok: false, error: "denied" };
    var face = screenApi() ? screenApi().surface(role) : { role: role, screenRole: role };
    if (face.role === norm(viewer.role) && role === "GM") return { ok: false, error: "home" };
    var row = withView(card({ id: "view-as", name: role, role: role, hotel: hotel || hotelOf(viewer) }));
    row.position = true;
    state = { viewer: card(viewer), subject: row, position: true };
    return { ok: true, preview: copy(state.subject), surface: face };
  }
  function screenFor(role, opts) {
    var api = screenApi();
    if (!api || !api.loginScreen) return null;
    var key = role == null ? (state && state.subject && state.subject.role) : role;
    if (!key) return null;
    return api.loginScreen(key, opts || {});
  }
  function stop() { state = null; }
  function active() { return !!state; }
  function subject() { return state ? copy(state.subject) : null; }
  function viewer() { return state ? copy(state.viewer) : null; }
  function displayUser(person) {
    var row = person ? withView(card(person)) : (state && state.subject);
    if (!row || !row.id) return null;
    return { id: row.id, user_id: row.id, name: row.name, role: row.role, hotel: row.hotel || "", active: true };
  }
  function blocks(action) {
    if (!state) return false;
    if (action === "navigate" || action === "exit" || action === "render") return false;
    return true;
  }
  function blocksRpc(name) {
    if (!state) return false;
    return !READ_RPC[String(name || "")];
  }
  function allowsClick(code) {
    if (!state) return true;
    return NAV_CLICK.test(String(code || "").replace(/\s+/g, ""));
  }
  function label(preview, who, lang) {
    preview = preview || subject() || { name: "", role: "", hotel: "" };
    who = who || viewer() || { name: "" };
    var es = lang === "es";
    var position = norm(preview.role || "");
    var banner = es ? ("Viendo como " + position + " - Salir") : ("Viewing as " + position + " - Exit");
    var hotel = preview.hotel || (es ? "JR Corporativo" : "JR Corporate");
    return {
      kicker: es ? "Viendo como" : "Viewing as",
      banner: banner,
      position: position,
      title: banner,
      detail: position + " · " + hotel,
      note: "",
      exit: es ? "Salir" : "Exit",
      pick: es ? "Ver la página de otra persona" : "Preview a person's view",
      placeholder: es ? "Elige a una persona" : "Choose a person",
      signedInAs: who.name || ""
    };
  }

  var api = {
    norm: norm,
    card: card,
    canOpen: canOpen,
    canPreview: canPreview,
    candidates: candidates,
    start: start,
    startPosition: startPosition,
    screenFor: screenFor,
    stop: stop,
    active: active,
    subject: subject,
    viewer: viewer,
    displayUser: displayUser,
    blocks: blocks,
    blocksRpc: blocksRpc,
    allowsClick: allowsClick,
    label: label
  };
  root.HHQPreview = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
