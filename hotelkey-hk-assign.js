/* Golden Valley (MSPWE) mirrors HotelKey housekeeping assignments onto the
   room board. Confident name matches link themselves. Ambiguous names and
   names with no match wait on the lead screen. An owner can mark a HotelKey
   user not housekeeping so that prompt does not come back.
   Hampton (MSPAM) and SpringHill (MSPMS) are unchanged.
   Demo mode does not invent HotelKey rows. No network from this file's
   pure helpers. Live writes use the signed-in session. */
(function (root) {
  "use strict";

  var MIRROR_HOTEL = "MSPWE";
  var TZ = "America/Chicago";
  var SUFFIX = { jr: 1, sr: 1, ii: 1, iii: 1, iv: 1 };
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var refreshing = false;
  var pollTimer = 0;
  var view = { review: [], assignments: [], maps: [], fetchedAt: null };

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

  function canonical(raw) {
    var text = String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    var comma = text.indexOf(",");
    if (comma >= 0) {
      var last = text.slice(0, comma).trim();
      var rest = text.slice(comma + 1).trim();
      if (last && rest) text = rest + " " + last;
    }
    text = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    return text.split(" ").filter(function (word) { return word && !SUFFIX[word]; }).join(" ");
  }
  function firstLast(name) {
    var words = canonical(name).split(" ").filter(Boolean);
    if (words.length < 2) return "";
    return words[0] + " " + words[words.length - 1];
  }
  function unique(list) {
    var out = [];
    var seen = {};
    (list || []).forEach(function (item) {
      if (!item || seen[item]) return;
      seen[item] = 1;
      out.push(item);
    });
    return out;
  }
  function personId(person) {
    if (!person) return "";
    return String(person.user_id || person.id || "");
  }
  function displayName(person) {
    if (!person) return "";
    return String(person.preferred_name || person.name || person.n || "").trim();
  }
  function nameKeys(person) {
    var raws = [person && person.name, person && (person.preferred_name || person.preferredName)];
    var aliases = person && (person.aliases || person.alias);
    if (typeof aliases === "string") aliases = aliases.split(",");
    (Array.isArray(aliases) ? aliases : []).forEach(function (alias) { raws.push(alias); });
    var exact = [];
    var fl = [];
    raws.forEach(function (raw) {
      var full = canonical(raw);
      if (!full) return;
      exact.push(full);
      var pair = firstLast(full);
      if (pair) fl.push(pair);
    });
    return { exact: unique(exact), fl: unique(fl) };
  }
  function staffAt(staff, hotel) {
    return (staff || []).filter(function (person) {
      if (!person || person.active === false) return false;
      var code = person.hotel || person.hotel_id || "";
      if (hotel && code !== hotel) return false;
      return !!personId(person) && !!(person.name || person.preferred_name || person.n);
    }).map(function (person) {
      var keys = nameKeys(person);
      return {
        id: personId(person),
        name: displayName(person),
        legal: String(person.name || person.n || "").trim(),
        exact: keys.exact,
        fl: keys.fl
      };
    });
  }
  function attendantsOf(assignments) {
    var by = {};
    (assignments || []).forEach(function (row) {
      if (!row || row.example || row.demo) return;
      var id = String(row.hotelkey_user_id || "").trim();
      if (!id || !row.room) return;
      if (!by[id]) {
        by[id] = {
          hotelkey_user_id: id,
          hotelkey_user_name: String(row.hotelkey_user_name || "").trim(),
          rooms: []
        };
      }
      if (row.hotelkey_user_name) by[id].hotelkey_user_name = String(row.hotelkey_user_name).trim();
      by[id].rooms.push(String(row.room));
    });
    return Object.keys(by).map(function (id) { return by[id]; }).filter(function (row) {
      return row.rooms.length > 0;
    });
  }
  function mapByUser(maps) {
    var by = {};
    (maps || []).forEach(function (row) {
      if (!row || !row.hotelkey_user_id) return;
      by[String(row.hotelkey_user_id)] = row;
    });
    return by;
  }
  function matchOne(name, people) {
    var full = canonical(name);
    var pair = firstLast(full);
    var exactHits = people.filter(function (person) { return person.exact.indexOf(full) >= 0; });
    if (exactHits.length === 1) return { kind: "exact", people: exactHits };
    if (exactHits.length > 1) return { kind: "ambiguous", people: exactHits };
    var flHits = pair ? people.filter(function (person) { return person.fl.indexOf(pair) >= 0; }) : [];
    if (flHits.length === 1) return { kind: "firstlast", people: flHits };
    if (flHits.length > 1) return { kind: "ambiguous", people: flHits };
    return { kind: "none", people: [] };
  }
  function planLinks(assignments, staff, maps, hotel) {
    var people = staffAt(staff, hotel || MIRROR_HOTEL);
    var known = mapByUser(maps);
    var auto = [];
    var review = [];
    attendantsOf(assignments).forEach(function (attendant) {
      var prior = known[attendant.hotelkey_user_id];
      if (prior && prior.ignored) return;
      if (prior && prior.staff_id && !prior.ignored) return;
      var hit = matchOne(attendant.hotelkey_user_name, people);
      var row = {
        hotelkey_user_id: attendant.hotelkey_user_id,
        hotelkey_user_name: attendant.hotelkey_user_name,
        rooms: attendant.rooms,
        kind: hit.kind,
        staff_id: hit.people.length === 1 ? hit.people[0].id : "",
        candidates: hit.people.map(function (person) { return person.id; })
      };
      if (hit.kind === "exact" || hit.kind === "firstlast") auto.push(row);
      else review.push(row);
    });
    var claimed = {};
    auto.forEach(function (row) {
      if (!claimed[row.staff_id]) claimed[row.staff_id] = [];
      claimed[row.staff_id].push(row);
    });
    var kept = [];
    auto.forEach(function (row) {
      if (claimed[row.staff_id].length > 1) {
        row.kind = "shared";
        review.push(row);
      } else kept.push(row);
    });
    return { auto: kept, review: review };
  }
  function linkChoice(action, hotelkeyUserId, staffId) {
    var id = String(hotelkeyUserId || "").trim();
    if (!id) return null;
    if (action === "ignore") {
      return { hotelkey_user_id: id, staff_id: null, ignored: true };
    }
    if (action === "link" && staffId) {
      return { hotelkey_user_id: id, staff_id: String(staffId), ignored: false };
    }
    return null;
  }
  function creditsFor(serviceCode, roomStatus) {
    var status = String(roomStatus || "").toUpperCase();
    if (status === "VD" || status === "OOO") return 1;
    if (status === "OD") return 0.5;
    var code = String(serviceCode || "").toUpperCase();
    if (code === "CO") return 1;
    if (code === "SO") return 0.5;
    return 0.5;
  }
  function mirrorOn(hotel, live) {
    return !!live && hotel === MIRROR_HOTEL;
  }
  function autoAssignAllowed(hotel, live) {
    return !mirrorOn(hotel, live);
  }
  function rowsForBoard(rows, opts) {
    opts = opts || {};
    if (opts.demo) return [];
    return (rows || []).filter(function (row) { return row && !row.example && !row.demo; });
  }
  function keepInMyRooms(room, me) {
    if (!room || room.hkUnlinked || room.hkIgnored) return false;
    return String(room.hk || "") === String(me || "");
  }
  function applyMirror(rooms, assignments, maps, staff) {
    var links = mapByUser(maps);
    var people = {};
    staffAt(staff, "").forEach(function (person) { people[person.id] = person; });
    (staff || []).forEach(function (person) {
      var id = personId(person);
      if (id && !people[id]) people[id] = { id: id, name: displayName(person) };
    });
    var byRoom = {};
    rowsForBoard(assignments, { demo: false }).forEach(function (row) {
      if (row && row.room) byRoom[String(row.room)] = row;
    });
    (rooms || []).forEach(function (room) {
      var src = byRoom[String(room.n)];
      if (!src || !src.hotelkey_user_id) {
        if (room.hkMirror) {
          room.hk = "";
          room.hkUnlinked = false;
          room.hkIgnored = false;
          room.hkMirror = false;
          room.hkStaffId = "";
        }
        return;
      }
      var link = links[String(src.hotelkey_user_id)];
      room.hkMirror = true;
      room.hkService = src.service_code || "";
      room.hkCredits = creditsFor(src.service_code, room.s);
      if (link && link.ignored) {
        room.hk = src.hotelkey_user_name || "";
        room.hkUnlinked = false;
        room.hkIgnored = true;
        room.hkStaffId = "";
        return;
      }
      if (link && link.staff_id && people[String(link.staff_id)]) {
        room.hk = people[String(link.staff_id)].name || "";
        room.hkUnlinked = false;
        room.hkIgnored = false;
        room.hkStaffId = String(link.staff_id);
        return;
      }
      room.hk = src.hotelkey_user_name || "";
      room.hkUnlinked = true;
      room.hkIgnored = false;
      room.hkStaffId = "";
    });
    return rooms || [];
  }
  function staleText(lastUpdated, lang, now, demo) {
    if (demo) return "";
    var F = root.FeedFreshness;
    if (!F || !F.statusOf || !F.staleNote) return "";
    var status = F.statusOf({
      feed: "hotelkey_live",
      lastUpdated: lastUpdated,
      now: now,
      mode: "live"
    });
    if (status.state !== "stale") return "";
    return F.staleNote(status.lastUpdated, langNow(lang)).text;
  }
  function saveRows(choices, hotel) {
    return (choices || []).filter(Boolean).map(function (row) {
      var body = {
        hotel_id: hotel,
        hotelkey_user_id: row.hotelkey_user_id,
        staff_id: row.ignored ? null : row.staff_id,
        ignored: !!row.ignored
      };
      if (!body.ignored && body.staff_id && !UUID.test(body.staff_id)) return null;
      return body;
    }).filter(Boolean);
  }

  function hotelNow() {
    try { if (typeof S !== "undefined" && S.hotel) return S.hotel; } catch (e) {}
    return "";
  }
  function liveNow() {
    try { return typeof useRemote === "function" && !!useRemote(); } catch (e) { return false; }
  }
  function chicagoYmd() {
    if (typeof ld === "function") {
      try { return ld(); } catch (e) {}
    }
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date());
    } catch (e2) {
      return new Date().toISOString().slice(0, 10);
    }
  }
  function roomsNow() {
    try { if (typeof D === "function") return D().rooms || []; } catch (e) {}
    return [];
  }
  function staffNow(hotel) {
    try { if (typeof USERS !== "undefined" && USERS) return USERS.filter(function (person) {
      return (person.hotel || person.hotel_id) === hotel;
    }); } catch (e) {}
    return [];
  }
  function actorRole() {
    try {
      if (typeof authRole === "function") return authRole();
      if (typeof S !== "undefined") return S.role || "";
    } catch (e) {}
    return "";
  }
  function canManage(role) {
    if (root.HHQHkBoard && typeof HHQHkBoard.canManage === "function") return !!HHQHkBoard.canManage(role);
    if (root.HHQ && typeof HHQ.can === "function") return !!HHQ.can(role, "board.hk");
    var r = String(role || "");
    return r === "Housekeeping" || r === "hk_lead" || r === "HK Lead"
      || r === "GM" || r === "AGM" || r === "Above Property" || r === "JR Corporate"
      || r === "gm" || r === "agm" || r === "above_property" || r === "corporate";
  }
  function sbClient() {
    if (root.sb && typeof root.sb.from === "function") return root.sb;
    try { if (typeof sb !== "undefined" && sb && typeof sb.from === "function") return sb; } catch (e) {}
    return null;
  }
  function newestFetched(rows) {
    var best = null;
    (rows || []).forEach(function (row) {
      if (!row || !row.fetched_at) return;
      if (!best || String(row.fetched_at) > String(best)) best = row.fetched_at;
    });
    return best;
  }

  function reviewHtml(review, people, lang) {
    var rows = (review || []).map(function (row, index) {
      var hint = row.kind === "none"
        ? L("No HotelHQ name matched. Pick the person, or mark not housekeeping.", "Ningún nombre de HotelHQ coincidió. Elige a la persona o márcala como no es ama de llaves.", lang)
        : L("More than one HotelHQ name matches. Pick the right person, or mark not housekeeping.", "Hay más de un nombre en HotelHQ. Elige a la persona correcta o márcala como no es ama de llaves.", lang);
      var options = "<option value=\"\">" + esc(L("Choose a HotelHQ person", "Elige a una persona de HotelHQ", lang)) + "</option>"
        + (people || []).map(function (person) {
          return "<option value=\"" + esc(person.id) + "\">" + esc(person.name) + "</option>";
        }).join("");
      return "<div class=\"li hhk-link\"><span style=\"flex:1\"><b class=\"raw\">" + esc(row.hotelkey_user_name || row.hotelkey_user_id) + "</b><br><small>" + esc(hint) + "</small></span>"
        + "<select id=\"hhk-staff-" + index + "\" aria-label=\"" + esc(L("HotelHQ person", "Persona de HotelHQ", lang)) + "\">" + options + "</select>"
        + "<button type=\"button\" class=\"btn\" onclick=\"HHQHkAssign.confirm(" + index + ")\">" + esc(L("Link", "Vincular", lang)) + "</button>"
        + "<button type=\"button\" class=\"btn2\" onclick=\"HHQHkAssign.ignore(" + index + ")\">" + esc(L("Not housekeeping", "No es ama de llaves", lang)) + "</button></div>";
    }).join("");
    if (!rows) return "";
    return "<div class=\"card hhk-link-card\"><h3>" + esc(L("Link HotelKey attendants", "Vincular camaristas de HotelKey", lang)) + "</h3>"
      + "<p class=\"wlnote\">" + esc(L("Confident names link themselves. These still need a person, or Not housekeeping so HotelHQ does not ask again.", "Los nombres claros se vinculan solos. Estos todavía necesitan una persona, o No es ama de llaves para que HotelHQ no vuelva a preguntar.", lang)) + "</p>"
      + rows + "</div>";
  }
  function linkCard(lang) {
    if (!view.review.length) return "";
    return reviewHtml(view.review, staffAt(staffNow(hotelNow()), hotelNow()), lang);
  }
  function roomNotes(lang) {
    var lines = [];
    roomsNow().forEach(function (room) {
      if (room && room.hkUnlinked) {
        lines.push(String(room.n) + " · " + (room.hk || "") + " — " + L("assigned in HotelKey, not linked", "asignado en HotelKey, sin vincular", lang));
      } else if (room && room.hkIgnored) {
        lines.push(String(room.n) + " · " + (room.hk || "") + " — " + L("not housekeeping", "no es ama de llaves", lang));
      }
    });
    if (!lines.length) return "";
    return "<p class=\"wlnote hhk-unlinked\">" + lines.map(esc).join("<br>") + "</p>";
  }
  function staleHtml(lang) {
    var F = root.FeedFreshness;
    if (!F || !F.noteFor || !mirrorOn(hotelNow(), liveNow())) return "";
    return F.noteFor("hotelkey_live", hotelNow(), lang) || "";
  }
  function hideAuto(html, lang, hotel, live) {
    var code = hotel == null ? hotelNow() : hotel;
    var on = live == null ? liveNow() : live;
    if (autoAssignAllowed(code, on)) return html;
    var note = "<p class=\"wlnote\">" + esc(L(
      "HotelKey assigns these rooms. Auto-assign is off at Golden Valley.",
      "HotelKey asigna estos cuartos. El auto-asignado está apagado en Golden Valley.",
      lang
    )) + "</p>";
    return String(html || "").replace(/<button[^>]*onclick="autoHK\(\)"[^>]*>[\s\S]*?<\/button>/, note);
  }
  function markCard(html, room, lang) {
    if (!room) return html;
    var note = room.hkUnlinked
      ? L("assigned in HotelKey, not linked", "asignado en HotelKey, sin vincular", lang)
      : room.hkIgnored
        ? L("not housekeeping", "no es ama de llaves", lang)
        : "";
    if (!note) return html;
    var text = String(html || "");
    var i = text.lastIndexOf("</div>");
    var bit = "<div class=\"wlnote hhk-flag\">" + esc(note) + "</div>";
    if (i < 0) return text + bit;
    return text.slice(0, i) + bit + text.slice(i);
  }

  function writeMap(client, rows) {
    if (!rows.length) return Promise.resolve();
    return client.from("hotelkey_staff_map").upsert(rows, { onConflict: "hotel_id,hotelkey_user_id" }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    });
  }
  function syncBoard(client, hotel, date) {
    if (!client || typeof client.rpc !== "function") return Promise.resolve();
    return client.rpc("hotelkey_hk_sync_board", { p_hotel: hotel, p_date: date }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    });
  }
  function paint() {
    try { if (typeof render === "function") render(); } catch (e) {}
  }
  function refresh() {
    if (refreshing) return Promise.resolve();
    var hotel = hotelNow();
    if (!mirrorOn(hotel, liveNow())) return Promise.resolve();
    var client = sbClient();
    if (!client) return Promise.resolve();
    refreshing = true;
    var date = chicagoYmd();
    return Promise.all([
      client.from("hotelkey_hk_assignments").select("room,hotelkey_user_id,hotelkey_user_name,sequence_no,service_code,priority,dnd,denied_service,fetched_at,business_date").eq("hotel_id", hotel).eq("business_date", date),
      client.from("hotelkey_staff_map").select("hotelkey_user_id,staff_id,ignored,confirmed_by,confirmed_at").eq("hotel_id", hotel)
    ]).then(function (res) {
      if ((res[0] && res[0].error) || (res[1] && res[1].error)) throw (res[0] && res[0].error) || res[1].error;
      var assignments = rowsForBoard((res[0] && res[0].data) || [], { demo: false });
      var maps = (res[1] && res[1].data) || [];
      var staff = staffNow(hotel);
      var plan = planLinks(assignments, staff, maps, hotel);
      var autos = saveRows(plan.auto.map(function (row) {
        return { hotelkey_user_id: row.hotelkey_user_id, staff_id: row.staff_id, ignored: false };
      }), hotel);
      var next = maps.slice();
      autos.forEach(function (row) { next.push(row); });
      view.review = plan.review;
      view.assignments = assignments;
      view.maps = next;
      view.fetchedAt = newestFetched(assignments);
      applyMirror(roomsNow(), assignments, next, staff);
      var writes = Promise.resolve();
      if (canManage(actorRole())) {
        writes = writeMap(client, autos).then(function () {
          return syncBoard(client, hotel, date);
        });
      }
      return writes;
    }).then(function () {
      refreshing = false;
      paint();
    }, function () {
      refreshing = false;
      paint();
    });
  }
  function persistChoice(choice) {
    var hotel = hotelNow();
    var client = sbClient();
    if (!choice || !mirrorOn(hotel, liveNow()) || !canManage(actorRole()) || !client) return Promise.resolve();
    var rows = saveRows([choice], hotel);
    if (!rows.length && !choice.ignored) return Promise.resolve();
    var body = choice.ignored
      ? [{ hotel_id: hotel, hotelkey_user_id: choice.hotelkey_user_id, staff_id: null, ignored: true }]
      : rows;
    if (!body.length) return Promise.resolve();
    return writeMap(client, body).then(function () {
      view.maps = (view.maps || []).filter(function (row) {
        return String(row.hotelkey_user_id) !== choice.hotelkey_user_id;
      }).concat(body);
      view.review = (view.review || []).filter(function (row) {
        return String(row.hotelkey_user_id) !== choice.hotelkey_user_id;
      });
      applyMirror(roomsNow(), view.assignments, view.maps, staffNow(hotel));
      return syncBoard(client, hotel, chicagoYmd());
    }).then(function () { paint(); }, function () { paint(); });
  }

  var api = {
    MIRROR_HOTEL: MIRROR_HOTEL,
    canonical: canonical,
    firstLast: firstLast,
    planLinks: planLinks,
    linkChoice: linkChoice,
    creditsFor: creditsFor,
    mirrorOn: mirrorOn,
    autoAssignAllowed: autoAssignAllowed,
    rowsForBoard: rowsForBoard,
    keepInMyRooms: keepInMyRooms,
    applyMirror: applyMirror,
    staleText: staleText,
    saveRows: saveRows,
    attendantsOf: attendantsOf,
    L: L,
    reviewHtml: reviewHtml,
    linkCard: linkCard,
    hideAuto: hideAuto,
    markCard: markCard,
    refresh: refresh
  };

  api.confirm = function (index) {
    var row = view.review[index];
    if (!row) return;
    var sel = typeof document !== "undefined" ? document.getElementById("hhk-staff-" + index) : null;
    var staffId = sel && sel.value;
    persistChoice(linkChoice("link", row.hotelkey_user_id, staffId));
  };
  api.ignore = function (index) {
    var row = view.review[index];
    if (!row) return;
    persistChoice(linkChoice("ignore", row.hotelkey_user_id, null));
  };

  function install() {
    if (typeof autoHK === "function" && !autoHK._hhqHkAssign) {
      var prevAuto = autoHK;
      autoHK = function () {
        if (!autoAssignAllowed(hotelNow(), liveNow())) return;
        return prevAuto.apply(this, arguments);
      };
      autoHK._hhqHkAssign = true;
    }
    if (typeof roomAssignCard === "function" && !roomAssignCard._hhqHkAssign) {
      var prevCard = roomAssignCard;
      roomAssignCard = function () {
        var lang = langNow();
        var html = hideAuto(prevCard.apply(this, arguments), lang);
        if (!mirrorOn(hotelNow(), liveNow())) return html;
        return staleHtml(lang) + linkCard(lang) + html + roomNotes(lang);
      };
      roomAssignCard._hhqHkAssign = true;
    }
    if (typeof boardCard === "function" && !boardCard._hhqHkAssign) {
      var prevBoard = boardCard;
      boardCard = function (room) {
        return markCard(prevBoard.apply(this, arguments), room, langNow());
      };
      boardCard._hhqHkAssign = true;
    }
    if (typeof hydrate === "function" && !hydrate._hhqHkAssign) {
      var prevHydrate = hydrate;
      hydrate = async function () {
        var out = await prevHydrate.apply(this, arguments);
        try { await refresh(); } catch (e) {}
        return out;
      };
      hydrate._hhqHkAssign = true;
    }
    if (!pollTimer && typeof setInterval === "function") {
      pollTimer = setInterval(function () { refresh(); }, 300000);
    }
  }

  root.HHQHkAssign = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  install();
})(typeof window !== "undefined" ? window : globalThis);
