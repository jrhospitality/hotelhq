/* Housekeepers today picker on the Rooms board.
   Leads pick who can receive rooms. Auto-assign splits only among the
   selected people, using the existing floor and credit balance. The
   day's selection is shared across leads. Demo data uses example names. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var DEMO_KEY = "jrportal_hk_board_pools_v1";
  var HOTELS = ["MSPWE", "MSPAM", "MSPMS"];
  var OPEN_FLOWS = { dirty: 1, progress: 1, reclean: 1, cleaned: 1 };
  var HK_ROLES = {
    Housekeeper: 1, housekeeper: 1, Housekeeping: 1, housekeeping: 1,
    "HK Lead": 1, hk_lead: 1, "Exec Housekeeper": 1, "Executive Housekeeper": 1
  };
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var liveHotel = "";
  var liveDate = "";
  var liveState = "";
  var liveRow = null;
  var liveChannel = null;
  var fetchTimer = 0;
  var selectedRooms = {};
  var picked = null;
  var grantHotels = [];
  var grantTicket = 0;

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
  function hotelOk(hotel) { return HOTELS.indexOf(hotel) >= 0; }
  function listedHotels(actor) {
    if (actor && Array.isArray(actor.hkBoardHotels)) return actor.hkBoardHotels;
    if (actor && Array.isArray(actor.hk_board_hotels)) return actor.hk_board_hotels;
    return grantHotels;
  }
  function grantAt(actor) {
    var hotel = actor && (actor.hotel || actor.hotel_id) || "";
    if (!hotel) return false;
    return listedHotels(actor).indexOf(hotel) >= 0;
  }
  function canManage(role, actor) {
    var allowed = false;
    if (root.HHQ && typeof HHQ.can === "function") allowed = !!HHQ.can(role, "board.hk");
    else {
      var r = String(role || "");
      allowed = r === "Housekeeping" || r === "hk_lead" || r === "HK Lead"
        || r === "Exec Housekeeper" || r === "Executive Housekeeper"
        || r === "GM" || r === "AGM" || r === "Above Property" || r === "JR Corporate"
        || r === "gm" || r === "agm" || r === "above_property" || r === "corporate";
    }
    if (allowed) return true;
    if (!actor) return false;
    if (actor.role && String(actor.role) !== String(role || "")) return false;
    return grantAt(actor);
  }
  function withBoardNav(ids, role, actor) {
    var list = (ids || []).slice();
    if (!grantAt(actor)) return list;
    if (!actor || !actor.role || String(role || "") !== String(actor.role)) return list;
    if (list.indexOf("rooms") >= 0) return list;
    var at = list.indexOf("myrooms");
    if (at >= 0) list.splice(at + 1, 0, "rooms");
    else list.push("rooms");
    return list;
  }
  function isHousekeeper(person) {
    if (!person) return false;
    if (person.active === false) return false;
    return !!HK_ROLES[person.role];
  }
  function personId(person) {
    if (!person) return "";
    var id = String(person.user_id || person.id || "");
    return id;
  }
  function displayName(person) {
    if (!person) return "";
    return String(person.preferred_name || person.n || person.name || "").trim();
  }
  function chicagoYmd(now) {
    if (typeof ld === "function") {
      try { return ld(); } catch (e) {}
    }
    var date = now instanceof Date ? now : new Date(now || Date.now());
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
      }).format(date);
    } catch (e) {
      return date.toISOString().slice(0, 10);
    }
  }
  function creditOf(room) {
    var s = String((room && room.s) || "");
    return s === "VD" ? 1 : 0.5;
  }
  function roomMinutes(room, standards) {
    var std = standards || {};
    var status = String((room && room.s) || "");
    var kind = room && room.kind;
    if (root.HHQDone && typeof HHQDone.cleanKind === "function") {
      try { kind = HHQDone.cleanKind(room); } catch (e) { kind = kind || ""; }
    }
    if (!kind) kind = (status === "OD") ? "stayover" : "checkout";
    var key = kind === "stayover" ? "stayover" : kind === "deep" ? "deep" : kind === "suite" ? "suite" : "checkout";
    var n = Number(std[key]);
    return isFinite(n) ? n : null;
  }
  function assignedRooms(rooms, name) {
    return (rooms || []).filter(function (room) {
      return room && room.hk === name && OPEN_FLOWS[room.flow || ""] ;
    });
  }
  function loadFor(rooms, name, standards) {
    var list = assignedRooms(rooms, name);
    var credits = 0;
    var minutes = 0;
    var hasMin = false;
    list.forEach(function (room) {
      credits += creditOf(room);
      var mins = roomMinutes(room, standards);
      if (mins != null) { minutes += mins; hasMin = true; }
    });
    return {
      rooms: list.length,
      credits: credits,
      minutes: hasMin ? minutes : null
    };
  }
  function housekeepersAt(staff, hotel) {
    return (staff || []).filter(function (person) {
      if (!isHousekeeper(person)) return false;
      var code = person.hotel || person.hotel_id || "";
      if (hotel && code && code !== hotel) return false;
      return true;
    });
  }
  function onShiftPeople(staff, onShift) {
    var names = {};
    (onShift || []).forEach(function (row) {
      var name = displayName(row) || String(row && row.n || "");
      if (name) names[name] = 1;
      var id = personId(row);
      if (id) names[id] = 1;
    });
    return (staff || []).filter(function (person) {
      return names[displayName(person)] || names[personId(person)] || names[person.n];
    });
  }
  function defaultKeys(onShift) {
    var keys = [];
    var seen = {};
    (onShift || []).forEach(function (person) {
      var key = personKey(person);
      if (!key || seen[key]) return;
      seen[key] = 1;
      keys.push(key);
    });
    return keys;
  }
  function personKey(person) {
    var id = personId(person);
    if (id && UUID.test(id)) return id;
    return displayName(person) || id;
  }
  function inPool(person, selectedKeys) {
    if (!person || !selectedKeys) return false;
    var keys = selectedKeys;
    if (keys.indexOf(personKey(person)) >= 0) return true;
    if (keys.indexOf(displayName(person)) >= 0) return true;
    if (keys.indexOf(personId(person)) >= 0) return true;
    return false;
  }
  function flipKey(selectedKeys, key) {
    var had = (selectedKeys || []).indexOf(key) >= 0;
    var next = [];
    (selectedKeys || []).forEach(function (item) {
      if (item && item !== key) next.push(item);
    });
    if (!had && key) next.push(key);
    return next;
  }
  function autoAssign(rooms, names) {
    var pool = (names || []).filter(Boolean).map(function (n) { return { n: n, c: 0 }; });
    var dirty = (rooms || []).filter(function (x) {
      return x && x.s && String(x.s).match(/VD|OD/) && !x.t1;
    }).slice().sort(function (a, b) { return a.n - b.n; });
    if (!pool.length) return rooms || [];
    var fl = {};
    dirty.forEach(function (x) {
      var f = Math.floor(x.n / 100);
      var w = x.s == "VD" ? 1 : 0.5;
      var p = pool.slice().sort(function (a, b) { return a.c - b.c; })[0];
      var same = pool.find(function (q) { return fl[q.n] == f && q.c <= p.c + 1; });
      if (same) p = same;
      p.c += w;
      fl[p.n] = f;
      x.hk = p.n;
    });
    return rooms || [];
  }
  function assignRooms(rooms, numbers, name) {
    var want = {};
    (numbers || []).forEach(function (n) { want[String(n)] = 1; });
    var moves = [];
    (rooms || []).forEach(function (room) {
      if (!want[String(room.n)]) return;
      var from = room.hk || "";
      if (from === name) return;
      room.hk = name;
      moves.push(moveLog(room, from, name, "manual"));
    });
    return moves;
  }
  function moveLog(room, from, to, why, at, by, standards) {
    return {
      room: room && room.n,
      from: from || "",
      to: to || "",
      at: at || new Date().toISOString(),
      why: why || "manual",
      by: by || "",
      credits: creditOf(room),
      minutes: roomMinutes(room, standards)
    };
  }
  function helperCredits(move) {
    /* The person who takes the room keeps its credits and minutes.
       That is the existing helper credit: checkout VD = 1, stayover OD = 0.5,
       plus target minutes from labor standards when they are set. */
    if (!move) return { credits: 0, minutes: null };
    return { credits: Number(move.credits) || 0, minutes: move.minutes };
  }
  function keysFromRow(row) {
    var keys = [];
    var seen = {};
    function add(k) {
      var key = String(k || "");
      if (!key || seen[key]) return;
      seen[key] = 1;
      keys.push(key);
    }
    (row && row.user_ids || []).forEach(add);
    (row && row.names || []).forEach(add);
    return keys;
  }
  function rowFromKeys(people, keys) {
    var userIds = [];
    var names = [];
    var seenId = {};
    var seenName = {};
    (people || []).forEach(function (person) {
      if (!inPool(person, keys)) return;
      var id = personId(person);
      if (id && UUID.test(id) && !seenId[id]) {
        seenId[id] = 1;
        userIds.push(id);
      }
      var name = displayName(person);
      if (name && !seenName[name]) {
        seenName[name] = 1;
        names.push(name);
      }
    });
    (keys || []).forEach(function (key) {
      if (UUID.test(key)) {
        if (!seenId[key]) { seenId[key] = 1; userIds.push(key); }
      } else if (key && !seenName[key]) {
        seenName[key] = 1;
        names.push(key);
      }
    });
    return { user_ids: userIds, names: names };
  }
  function standardsNow(hotel) {
    try {
      if (root.HHQLaborStd && HHQLaborStd.roomMinutes) {
        return HHQLaborStd.roomMinutes(hotel, chicagoYmd());
      }
    } catch (e) {}
    return null;
  }

  var api = {
    canManage: canManage,
    grantAt: grantAt,
    withBoardNav: withBoardNav,
    isHousekeeper: isHousekeeper,
    housekeepersAt: housekeepersAt,
    onShiftPeople: onShiftPeople,
    defaultKeys: defaultKeys,
    personKey: personKey,
    inPool: inPool,
    flipKey: flipKey,
    creditOf: creditOf,
    roomMinutes: roomMinutes,
    loadFor: loadFor,
    autoAssign: autoAssign,
    assignRooms: assignRooms,
    moveLog: moveLog,
    helperCredits: helperCredits,
    keysFromRow: keysFromRow,
    rowFromKeys: rowFromKeys,
    L: L
  };

  function demoUi() {
    try { return typeof useRemote === "function" ? !useRemote() : true; } catch (e) { return true; }
  }
  function actorNow() {
    var role = "";
    var hotel = "";
    var name = "";
    var id = "";
    try {
      if (typeof authRole === "function") role = authRole();
      else if (typeof S !== "undefined") role = S.role || "";
    } catch (e) {}
    try { if (typeof S !== "undefined") hotel = S.hotel || ""; } catch (e2) {}
    try {
      if (typeof meUser === "function") {
        var me = meUser() || {};
        name = me.name || "";
        id = me.user_id || me.id || "";
        if (!hotel) hotel = me.hotel || "";
        if (!role) role = me.role || "";
      }
    } catch (e3) {}
    try { if (!name && typeof cw === "function") name = cw(); } catch (e4) {}
    var hotels = grantHotels.slice();
    try {
      if (typeof meUser === "function") {
        var mine = meUser() || {};
        if (Array.isArray(mine.hkBoardHotels)) hotels = mine.hkBoardHotels.slice();
        else if (Array.isArray(mine.hk_board_hotels)) hotels = mine.hk_board_hotels.slice();
      }
    } catch (e5) {}
    return { role: role, hotel: hotel, name: name, id: id, user_id: id, hkBoardHotels: hotels };
  }
  function staffList(hotel) {
    var people = [];
    try {
      if (typeof USERS !== "undefined" && USERS && USERS.length) people = USERS;
    } catch (e) {}
    if (!people.length) {
      try {
        if (typeof ST === "function") {
          people = (ST() || []).map(function (row) {
            return { n: row.n, name: row.n, role: row.role, hotel: hotel, shift: row.shift, days: row.days };
          });
        }
      } catch (e2) {}
    }
    return housekeepersAt(people, hotel);
  }
  function shiftList() {
    try { if (typeof onS === "function") return onS("Housekeeper") || []; } catch (e) {}
    return [];
  }
  function loadDemo(hotel, date) {
    var bag = {};
    try { bag = JSON.parse(localStorage.getItem(DEMO_KEY) || "{}") || {}; } catch (e) { bag = {}; }
    if (typeof D === "function") {
      try {
        var d = D();
        if (d && d.hkBoardPools && d.hkBoardPools[hotel + "|" + date]) {
          return d.hkBoardPools[hotel + "|" + date];
        }
      } catch (e2) {}
    }
    return bag[hotel + "|" + date] || null;
  }
  function saveDemo(hotel, date, row) {
    var key = hotel + "|" + date;
    try {
      var bag = JSON.parse(localStorage.getItem(DEMO_KEY) || "{}") || {};
      bag[key] = row;
      localStorage.setItem(DEMO_KEY, JSON.stringify(bag));
    } catch (e) {}
    try {
      if (typeof D === "function") {
        var d = D();
        d.hkBoardPools = d.hkBoardPools || {};
        d.hkBoardPools[key] = row;
        if (typeof save === "function") save();
      }
    } catch (e2) {}
  }
  function storedRow(hotel, date) {
    if (!demoUi() && liveHotel === hotel && liveDate === date && liveState === "ready") {
      return liveRow;
    }
    if (demoUi()) return loadDemo(hotel, date);
    return liveRow && liveHotel === hotel && liveDate === date ? liveRow : null;
  }
  function selectedKeysFor(hotel, date, people, onShift) {
    var row = storedRow(hotel, date);
    if (row && (row.user_ids || row.names)) return keysFromRow(row);
    return defaultKeys(onShiftPeople(people, onShift));
  }
  function rememberMoves(moves) {
    if (!moves || !moves.length || typeof D !== "function") return;
    try {
      var d = D();
      d.hkMoves = d.hkMoves || [];
      moves.forEach(function (row) { d.hkMoves.push(row); });
    } catch (e) {}
  }
  function writeMoves(moves, hotel, date) {
    rememberMoves(moves);
    if (demoUi() || typeof sb === "undefined" || !sb || !sb.from) return;
    (moves || []).forEach(function (move) {
      var fromId = uuidFor(move.from, hotel);
      var toId = uuidFor(move.to, hotel);
      var byId = actorNow().user_id;
      var body = {
        hotel_id: hotel,
        room_number: String(move.room || ""),
        work_date: date,
        from_user: fromId,
        to_user: toId,
        reason: move.why || "manual",
        minutes: move.minutes != null ? Math.round(move.minutes) : null,
        by_user: UUID.test(byId) ? byId : null
      };
      try { sb.from("hk_reassignments").insert(body).then(function () {}, function () {}); } catch (e) {}
    });
  }
  function uuidFor(name, hotel) {
    if (!name) return null;
    if (UUID.test(name)) return name;
    var hit = staffList(hotel).filter(function (person) { return displayName(person) === name; })[0];
    var id = hit ? personId(hit) : "";
    return UUID.test(id) ? id : null;
  }
  function persistPool(hotel, date, keys, people) {
    var row = Object.assign({ hotel_id: hotel, work_date: date }, rowFromKeys(people, keys));
    if (demoUi()) {
      saveDemo(hotel, date, row);
      liveRow = row;
      liveHotel = hotel;
      liveDate = date;
      liveState = "ready";
      return;
    }
    liveRow = row;
    liveHotel = hotel;
    liveDate = date;
    if (typeof sb === "undefined" || !sb || !sb.from) return;
    var actor = actorNow();
    var body = {
      hotel_id: hotel,
      work_date: date,
      user_ids: row.user_ids,
      names: row.names,
      updated_by: UUID.test(actor.user_id) ? actor.user_id : null
    };
    sb.from("hk_board_pools").upsert(body, { onConflict: "hotel_id,work_date" }).then(function (res) {
      if (res && res.data && res.data[0]) liveRow = res.data[0];
    }, function () {});
  }
  function loadLive(hotel, date, force) {
    if (demoUi() || !hotelOk(hotel)) return;
    if (!force && liveHotel === hotel && liveDate === date && (liveState === "loading" || liveState === "ready")) {
      startRealtime(hotel);
      return;
    }
    liveHotel = hotel;
    liveDate = date;
    liveState = "loading";
    if (typeof sb === "undefined" || !sb || !sb.from) {
      liveState = "error";
      return;
    }
    sb.from("hk_board_pools").select("id,hotel_id,work_date,user_ids,names,updated_by,updated_at")
      .eq("hotel_id", hotel).eq("work_date", date).limit(1)
      .then(function (res) {
        if (liveHotel !== hotel || liveDate !== date) return;
        if (res && res.error) liveState = "error";
        else {
          liveRow = (res && res.data && res.data[0]) || null;
          liveState = "ready";
        }
        startRealtime(hotel);
        if (typeof S !== "undefined" && S.tab === "rooms" && typeof render === "function") render();
      }, function () {
        if (liveHotel !== hotel || liveDate !== date) return;
        liveState = "error";
        startRealtime(hotel);
      });
  }
  function startRealtime(hotel) {
    if (demoUi()) return null;
    if (!hotelOk(hotel) || !root.sb || typeof root.sb.channel !== "function") return null;
    if (liveChannel && liveChannel._hhqHotel === hotel) return liveChannel;
    if (liveChannel && root.sb && typeof root.sb.removeChannel === "function") {
      try { root.sb.removeChannel(liveChannel); } catch (e) {}
      liveChannel = null;
    }
    var ch = root.sb.channel("hhq-hk-board-" + hotel);
    ch.on("postgres_changes", { event: "*", schema: "public", table: "hk_board_pools", filter: "hotel_id=eq." + hotel }, function (payload) {
      var row = payload && payload.new;
      if (row && String(row.work_date || "").slice(0, 10) === (liveDate || chicagoYmd())) {
        liveRow = row;
        liveState = "ready";
        if (typeof S !== "undefined" && S.tab === "rooms" && typeof render === "function") render();
      } else {
        if (fetchTimer) clearTimeout(fetchTimer);
        fetchTimer = setTimeout(function () { loadLive(liveHotel, liveDate, true); }, 250);
      }
    });
    ch.subscribe();
    ch._hhqHotel = hotel;
    liveChannel = ch;
    return ch;
  }

  function roomsNow() {
    try { return (typeof D === "function" && D().rooms) || []; } catch (e) { return []; }
  }
  function selectedRoomNumbers() {
    return Object.keys(selectedRooms).filter(function (n) { return selectedRooms[n]; });
  }
  api.selectedRoomNumbers = selectedRoomNumbers;
  api.toggleRoom = function (n) {
    var key = String(n);
    if (selectedRooms[key]) delete selectedRooms[key];
    else selectedRooms[key] = 1;
    if (typeof render === "function") render();
  };
  api.clearRooms = function () {
    selectedRooms = {};
    if (typeof render === "function") render();
  };
  api.togglePerson = function (key) {
    var actor = actorNow();
    if (!canManage(actor.role, actor)) return;
    var date = chicagoYmd();
    var people = staffList(actor.hotel);
    var onShift = onShiftPeople(people, shiftList());
    var keys = flipKey(selectedKeysFor(actor.hotel, date, people, onShift), key);
    persistPool(actor.hotel, date, keys, people);
    if (typeof render === "function") render();
  };
  api.assignTo = function (key) {
    var actor = actorNow();
    if (!canManage(actor.role, actor)) return;
    var numbers = selectedRoomNumbers();
    if (!numbers.length) {
      api.togglePerson(key);
      return;
    }
    var people = staffList(actor.hotel);
    var person = people.filter(function (row) { return personKey(row) === key || displayName(row) === key; })[0];
    var name = person ? displayName(person) : key;
    var date = chicagoYmd();
    var rooms = roomsNow();
    var moves = assignRooms(rooms, numbers, name);
    moves.forEach(function (move) { move.by = actor.name; });
    writeMoves(moves, actor.hotel, date);
    var keys = selectedKeysFor(actor.hotel, date, people, onShiftPeople(people, shiftList()));
    if (keys.indexOf(personKey(person || { name: name })) < 0 && keys.indexOf(name) < 0) {
      keys = keys.concat([person ? personKey(person) : name]);
      persistPool(actor.hotel, date, keys, people);
    }
    selectedRooms = {};
    if (typeof save === "function") save();
    if (typeof render === "function") render();
  };

  function chipLabel(person, rooms, onShift, selected, standards, lang) {
    var name = displayName(person);
    var load = loadFor(rooms, name, standards);
    var bits = [load.rooms + " " + (load.rooms === 1 ? L("room", "cuarto", lang) : L("rooms", "cuartos", lang))];
    bits.push((load.credits % 1 ? load.credits.toFixed(1) : String(load.credits)) + " " + L("cr", "créd", lang));
    if (load.minutes != null) bits.push(Math.round(load.minutes) + " " + L("min", "min", lang));
    var shift = onShift ? L("On shift", "En turno", lang) : L("Off shift", "Fuera de turno", lang);
    return { name: name, meta: bits.join(" · "), shift: shift, selected: selected, onShift: onShift };
  }
  function peopleState(hotel, date) {
    var people = staffList(hotel);
    var onShift = onShiftPeople(people, shiftList());
    var keys = selectedKeysFor(hotel, date, people, onShift);
    var onIds = {};
    onShift.forEach(function (person) {
      onIds[personKey(person)] = 1;
      onIds[displayName(person)] = 1;
    });
    return { people: people, onShift: onShift, keys: keys, onIds: onIds };
  }
  function sectionHtml(lang) {
    var actor = actorNow();
    if (!canManage(actor.role, actor)) return "";
    if (!demoUi()) loadLive(actor.hotel, chicagoYmd(), false);
    var state = peopleState(actor.hotel, chicagoYmd());
    var rooms = roomsNow();
    var standards = standardsNow(actor.hotel);
    var pickedRooms = selectedRoomNumbers();
    var hint = pickedRooms.length
      ? L("Rooms selected: {n}. Tap a housekeeper to assign them.", "Cuartos elegidos: {n}. Toca una camarista para asignárselos.", lang).replace("{n}", String(pickedRooms.length))
      : L("On-shift people start selected. Tap a chip to add or remove someone from auto-assign. Select rooms, then tap a housekeeper to assign them.", "El personal en turno empieza marcado. Toca una ficha para sumar o quitar a alguien del auto-asignado. Elige cuartos y luego toca una camarista para asignárselos.", lang);
    var chips = state.people.map(function (person) {
      var key = personKey(person);
      var selected = inPool(person, state.keys);
      var on = !!(state.onIds[key] || state.onIds[displayName(person)]);
      var info = chipLabel(person, rooms, on, selected, standards, lang);
      var action = pickedRooms.length ? "assignTo" : "togglePerson";
      return "<button type=\"button\" class=\"chip hkb-chip" + (selected ? " on" : "") + "\" aria-pressed=\"" + (selected ? "true" : "false") + "\" onclick=\"HHQHkBoard." + action + "('" + esc(key).replace(/'/g, "\\'") + "')\">"
        + "<span class=\"raw\">" + esc(info.name) + "</span>"
        + "<small>" + esc(info.meta) + "</small>"
        + "<span class=\"hkb-shift" + (on ? "" : " hkb-off") + "\">" + esc(info.shift) + "</span>"
        + "</button>";
    }).join("");
    if (!chips) chips = "<p class=\"wlnote\">" + esc(L("No housekeepers are on this hotel list yet.", "Todavía no hay camaristas en la lista de este hotel.", lang)) + "</p>";
    var clear = pickedRooms.length
      ? "<button type=\"button\" class=\"chip\" onclick=\"HHQHkBoard.clearRooms()\">" + esc(L("Clear room selection", "Quitar selección de cuartos", lang)) + "</button>"
      : "";
    return "<div class=\"card hkb-card\"><h3>" + esc(L("Housekeepers today", "Camaristas de hoy", lang)) + "</h3>"
      + "<p class=\"wlnote\">" + esc(hint) + "</p>"
      + "<div class=\"chips hkb-chips\">" + chips + "</div>"
      + clear
      + "</div>";
  }
  function enhanceTable(html) {
    if (!html) return html;
    return String(html).replace(/<tr><th>Room<\/th>/, "<tr><th></th><th>Room</th>")
      .replace(/<tr><td class="raw">(\d+)<\/td>/g, function (_, n) {
        var on = selectedRooms[String(n)] ? " checked" : "";
        return "<tr><td><label class=\"hkb-pick\"><input type=\"checkbox\" " + on + " onchange=\"HHQHkBoard.toggleRoom(" + n + ")\" aria-label=\"" + esc(L("Select room", "Elegir cuarto")) + " " + n + "\"></label></td><td class=\"raw\">" + n + "</td>";
      });
  }
  function enhanceBoard(html, room) {
    var actor = actorNow();
    if (!html || !room || !canManage(actor.role, actor)) return html;
    var on = selectedRooms[String(room.n)] ? " checked" : "";
    return "<label class=\"hkb-pick hkb-board-pick\"><input type=\"checkbox\" " + on + " onchange=\"HHQHkBoard.toggleRoom(" + room.n + ")\" aria-label=\"" + esc(L("Select room", "Elegir cuarto")) + " " + room.n + "\"></label>" + html;
  }
  function relabelAuto(html, lang) {
    return String(html || "")
      .replace(/Auto-assign dirty rooms to on-shift housekeepers/g, L("Auto-assign dirty rooms", "Autoasignar cuartos sucios", lang))
      .replace(/On shift:[\s\S]*?where possible\./, L("Splits only among the selected housekeepers, balanced by credits (checkout VD=1, stayover OD=0.5) and kept on the same floor where possible.", "Se reparte solo entre las camaristas elegidas, por créditos (salida VD=1, continuación OD=0.5) y se mantiene en el mismo piso cuando se puede.", lang));
  }

  api.sectionHtml = sectionHtml;
  api.chipLabel = chipLabel;
  api.enhanceTable = enhanceTable;
  api.enhanceBoard = enhanceBoard;
  api.install = install;
  api.startRealtime = startRealtime;

  function install() {
    if (typeof autoHK === "function" && !autoHK._hhqHkBoard) {
      var prevAuto = autoHK;
      autoHK = function (q) {
        var actor = actorNow();
        var date = chicagoYmd();
        var people = staffList(actor.hotel);
        var onShift = onShiftPeople(people, shiftList());
        var keys = selectedKeysFor(actor.hotel, date, people, onShift);
        var names = people.filter(function (person) { return inPool(person, keys); }).map(displayName).filter(Boolean);
        if (!names.length) return;
        if (typeof D !== "function") return;
        var d = D();
        var before = {};
        (d.rooms || []).forEach(function (room) { before[String(room.n)] = room.hk || ""; });
        autoAssign(d.rooms, names);
        if (q) return;
        var moves = [];
        (d.rooms || []).forEach(function (room) {
          var from = before[String(room.n)] || "";
          if ((room.hk || "") === from) return;
          var row = moveLog(room, from, room.hk, "auto");
          row.by = actor.name;
          moves.push(row);
        });
        writeMoves(moves, actor.hotel, date);
        if (typeof save === "function") save();
        if (typeof render === "function") render();
      };
      autoHK._hhqHkBoard = true;
    }
    if (typeof asg === "function" && !asg._hhqHkBoard) {
      var prevAsg = asg;
      asg = function (n, a) {
        var room = null;
        try { room = (typeof D === "function" && (D().rooms || []).find(function (r) { return String(r.n) === String(n); })) || null; } catch (e) {}
        var from = room ? (room.hk || "") : "";
        var out = prevAsg.apply(this, arguments);
        if (room && (room.hk || a) && (room.hk || a) !== from) {
          var actor = actorNow();
          var move = moveLog(room, from, room.hk || a, "manual");
          move.by = actor.name;
          writeMoves([move], actor.hotel, chicagoYmd());
        }
        return out;
      };
      asg._hhqHkBoard = true;
    }
    if (typeof roomAssignCard === "function" && !roomAssignCard._hhqHkBoard) {
      var prevCard = roomAssignCard;
      roomAssignCard = function () {
        var lang = langNow();
        var body = relabelAuto(prevCard.apply(this, arguments), lang);
        body = enhanceTable(body);
        return sectionHtml(lang) + body;
      };
      roomAssignCard._hhqHkBoard = true;
    }
    if (typeof boardCard === "function" && !boardCard._hhqHkBoard) {
      var prevBoard = boardCard;
      boardCard = function (r) {
        return enhanceBoard(prevBoard.apply(this, arguments), r);
      };
      boardCard._hhqHkBoard = true;
    }
    if (typeof root.navFor === "function" && !root.navFor._hhqHkBoard) {
      var prevNav = root.navFor;
      root.navFor = function (role) {
        return withBoardNav(prevNav.apply(this, arguments) || [], role, actorNow());
      };
      root.navFor._hhqHkBoard = true;
    }
    if (typeof root.tilesFor === "function" && !root.tilesFor._hhqHkBoard) {
      var prevTiles = root.tilesFor;
      root.tilesFor = function (role) {
        return withBoardNav(prevTiles.apply(this, arguments) || [], role, actorNow());
      };
      root.tilesFor._hhqHkBoard = true;
    }
    if (typeof applySessionProfile === "function" && !applySessionProfile._hhqHkBoard) {
      var prevProfile = applySessionProfile;
      applySessionProfile = async function () {
        var out = await prevProfile.apply(this, arguments);
        try { loadGrants(); } catch (e) {}
        return out;
      };
      applySessionProfile._hhqHkBoard = true;
    }
    try { loadGrants(); } catch (e2) {}
  }
  function loadGrants() {
    if (demoUi()) return;
    var client = null;
    try { client = (typeof sb !== "undefined" && sb) || root.sb; } catch (e) { client = root.sb; }
    if (!client || typeof client.from !== "function") return;
    var ticket = ++grantTicket;
    Promise.resolve(client.from("hk_board_grants").select("hotel_id").eq("active", true)).then(function (res) {
      if (ticket !== grantTicket) return;
      if (!res || res.error || !Array.isArray(res.data)) return;
      var next = [];
      res.data.forEach(function (row) {
        var hotel = row && row.hotel_id;
        if (hotelOk(hotel) && next.indexOf(hotel) < 0) next.push(hotel);
      });
      grantHotels = next;
      try { if (typeof render === "function") render(); } catch (e2) {}
    }, function () {});
  }

  root.HHQHkBoard = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  install();
  var css = document.createElement("style");
  css.textContent = [
    ".hkb-card .hkb-chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}",
    ".hkb-chip{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-height:48px;min-width:140px;max-width:100%;text-align:left;padding:8px 12px}",
    ".hkb-chip small{font-weight:650;opacity:.85}",
    ".hkb-shift{font-size:11px;font-weight:800;letter-spacing:.02em;text-transform:uppercase}",
    ".hkb-off{opacity:.75}",
    ".hkb-pick{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px}",
    ".hkb-pick input{width:22px;height:22px}",
    ".hkb-board-pick{position:absolute;top:4px;right:4px}",
    ".board .rb{position:relative}",
    "@media (max-width:640px){.hkb-chip{flex:1 1 calc(50% - 8px);min-width:0}}"
  ].join("");
  document.head.appendChild(css);
})(typeof window !== "undefined" ? window : globalThis);
