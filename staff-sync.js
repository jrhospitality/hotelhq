/* Hotel Effectiveness staff sync for HotelHQ.
   Decision rules live here so tests can run them with fake names.
   The daily database job follows the same rules. Demo mode never calls
   the network. This file does not store PINs. */
(function (root) {
  "use strict";

  var HOTELS = { MSPWE: 1, MSPAM: 1, MSPMS: 1 };
  var DEFAULT_ABSENCE_WEEKS = 3;
  var MIN_ABSENCE_WEEKS = 2;
  var LEADERSHIP = { gm: 1, agm: 1, above_property: 1 };

  var POSITION_ROLE = [
    [/^(general manager|gm)$/i, "gm"],
    [/^(asst\.?|assistant) general manager$|^agm$/i, "agm"],
    [/front desk|night audit|guest service|gsr/i, "front_desk"],
    [/hskp supervisor|housekeeping supervisor|executive housekeeper|hk lead|hk supervisor/i, "hk_lead"],
    [/room attendant|housekeeper|housekeeping training|deep clean/i, "housekeeper"],
    [/maintenance/i, "maintenance"],
    [/shuttle|^driver$/i, "shuttle_driver"],
    [/houseperson|houseman|hskp houseman/i, "house_person"],
    [/laundry/i, "laundry"],
    [/breakfast/i, "breakfast"],
    [/bartender|^bar$/i, "bartender"],
    [/sales/i, "sales_manager"]
  ];

  function foldName(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function roleFromPosition(position) {
    var text = String(position || "").trim();
    if (!text) return "";
    for (var i = 0; i < POSITION_ROLE.length; i++) {
      if (POSITION_ROLE[i][0].test(text)) return POSITION_ROLE[i][1];
    }
    return "";
  }

  function pinAcceptable(pin) {
    var value = String(pin || "");
    if (!/^[0-9]{6}$/.test(value)) return false;
    if (/^([0-9])\1+$/.test(value)) return false;
    if (value === "123456" || value === "654321") return false;
    return true;
  }

  function namesOf(profile) {
    var out = [];
    var seen = {};
    function add(value) {
      var folded = foldName(value);
      if (!folded || seen[folded]) return;
      seen[folded] = 1;
      out.push(folded);
    }
    add(profile && profile.name);
    add(profile && profile.preferred_name);
    (Array.isArray(profile && profile.aliases) ? profile.aliases : []).forEach(add);
    return out;
  }

  function rosterKey(row) {
    var id = String(row && row.he_employee_id || "").trim();
    if (id) return "id:" + id;
    return "n:" + foldName(row && row.name);
  }

  function profileMatchesRoster(profile, row) {
    var hid = String(profile && profile.he_employee_id || "").trim();
    var rid = String(row && row.he_employee_id || "").trim();
    if (hid && rid && hid === rid) return true;
    var names = namesOf(profile);
    var target = foldName(row && row.name);
    return !!(target && names.indexOf(target) >= 0);
  }

  function hotelProfiles(profiles, hotel) {
    return (profiles || []).filter(function (row) {
      return row && row.hotel_id === hotel;
    });
  }

  function activityCoverage(activity, hotel, weeks, today) {
    var start = shiftDate(today, -7 * weeks);
    return (activity || []).some(function (row) {
      return row && row.hotel_id === hotel && row.work_date >= start && row.work_date <= today;
    });
  }

  function shiftDate(iso, days) {
    var parts = String(iso || "").split("-");
    var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function seenInWindow(profile, rosterRow, activity, hotel, weeks, today) {
    var start = shiftDate(today, -7 * weeks);
    var names = namesOf(profile);
    if (rosterRow) names = names.concat([foldName(rosterRow.name)]);
    var hid = String((profile && profile.he_employee_id) || (rosterRow && rosterRow.he_employee_id) || "").trim();
    var uid = profile && profile.user_id;
    return (activity || []).some(function (row) {
      if (!row || row.hotel_id !== hotel) return false;
      if (row.work_date < start || row.work_date > today) return false;
      if (uid && row.user_id && String(row.user_id) === String(uid)) return true;
      if (hid && row.he_employee_id && String(row.he_employee_id) === hid) return true;
      return names.indexOf(foldName(row.name)) >= 0;
    });
  }

  function planSync(input) {
    input = input || {};
    var hotel = String(input.hotel || "");
    var weeks = Number(input.absenceWeeks);
    if (!weeks || weeks < MIN_ABSENCE_WEEKS) weeks = DEFAULT_ABSENCE_WEEKS;
    var today = input.today || "2026-12-22";
    var result = {
      hotel: hotel,
      skipped: "",
      deactivate: [],
      flag: [],
      create: [],
      link: [],
      noteEn: "",
      noteEs: ""
    };
    if (!HOTELS[hotel]) {
      result.skipped = "unknown_hotel";
      return finish(result);
    }
    if (!input.rosterFresh) {
      result.skipped = "roster_missing";
      result.noteEn = "Staff sync skipped. The Hotel Effectiveness employee list is missing or stale, so nobody was deactivated or added.";
      result.noteEs = "Se omitió la sincronización. Falta la lista de empleados de Hotel Effectiveness o está vencida, así que no se desactivó ni se agregó a nadie.";
      return result;
    }

    var roster = (input.roster || []).filter(function (row) { return row && foldName(row.name); });
    var profiles = hotelProfiles(input.profiles, hotel);
    var activity = input.activity || [];
    var covered = activityCoverage(activity, hotel, weeks, today);
    var claimedProfiles = {};
    var claimedRoster = {};

    roster.forEach(function (row, index) {
      var matches = profiles.filter(function (profile) { return profileMatchesRoster(profile, row); });
      if (matches.length > 1) {
        result.flag.push(flag("ambiguous", row.name, "More than one HotelHQ profile matches this Hotel Effectiveness name."));
        claimedRoster[index] = 1;
        matches.forEach(function (profile) { claimedProfiles[profile.user_id] = 1; });
        return;
      }
      if (matches.length === 1) {
        var profile = matches[0];
        var others = roster.filter(function (other, otherIndex) {
          return otherIndex !== index && profileMatchesRoster(profile, other);
        });
        if (others.length) {
          result.flag.push(flag("ambiguous", profile.name, "This HotelHQ name matches more than one Hotel Effectiveness employee."));
          claimedRoster[index] = 1;
          claimedProfiles[profile.user_id] = 1;
          return;
        }
        claimedRoster[index] = 1;
        claimedProfiles[profile.user_id] = 1;
        if (profile.active === false) {
          result.flag.push(flag("returned", profile.name, "This person is back on the Hotel Effectiveness list and is still inactive. JR Corporate can reactivate the account."));
          return;
        }
        if (!profile.he_employee_id && row.he_employee_id) {
          result.link.push({ user_id: profile.user_id, he_employee_id: String(row.he_employee_id), name: profile.name });
        }
        if (covered && !seenInWindow(profile, row, activity, hotel, weeks, today)) {
          result.flag.push(flag("absence", profile.name, "Still on the Hotel Effectiveness list, but not on the schedule or punches for " + weeks + " weeks. Confirm before treating this as a departure."));
        }
      }
    });

    profiles.forEach(function (profile) {
      if (claimedProfiles[profile.user_id]) return;
      if (profile.hotel_id == null) return;
      if (profile.active === false) return;
      var matches = roster.filter(function (row) { return profileMatchesRoster(profile, row); });
      if (matches.length > 1) {
        result.flag.push(flag("ambiguous", profile.name, "This HotelHQ name matches more than one Hotel Effectiveness employee."));
        return;
      }
      if (LEADERSHIP[profile.role]) {
        result.flag.push(flag("leadership", profile.name, "This manager is not on the Hotel Effectiveness list. HotelHQ did not deactivate the account."));
        return;
      }
      result.deactivate.push({ user_id: profile.user_id, name: profile.name });
    });

    roster.forEach(function (row, index) {
      if (claimedRoster[index]) return;
      var matches = profiles.filter(function (profile) { return profileMatchesRoster(profile, row); });
      if (matches.length) return;
      var role = roleFromPosition(row.position);
      if (!role || role === "gm" || role === "agm") {
        result.flag.push(flag("unknown_role", row.name, "Hotel Effectiveness lists this person, but the position does not map to a staff role HotelHQ can create automatically."));
        return;
      }
      result.create.push({
        name: String(row.name).trim(),
        he_employee_id: String(row.he_employee_id || "").trim(),
        role: role,
        hotel_id: hotel
      });
    });

    return finish(result);
  }

  function flag(kind, name, detail) {
    return { kind: kind, name: String(name || "").trim(), detail: detail };
  }

  function finish(result) {
    if (result.skipped) return result;
    var deactivated = result.deactivate.map(function (row) { return row.name; });
    var flagged = result.flag.map(function (row) { return row.name; });
    var added = result.create.map(function (row) { return row.name; });
    result.noteEn = noteText("en", deactivated, flagged, added);
    result.noteEs = noteText("es", deactivated, flagged, added);
    return result;
  }

  function noteText(lang, deactivated, flagged, added) {
    var es = lang === "es";
    if (!deactivated.length && !flagged.length && !added.length) {
      return es
        ? "Sincronización de personal: no hubo cambios."
        : "Staff sync: no changes.";
    }
    var parts = [];
    parts.push(es ? "Sincronización de personal." : "Staff sync.");
    parts.push((es ? "Desactivados: " : "Deactivated: ") + (deactivated.join(", ") || (es ? "nadie" : "nobody")) + ".");
    parts.push((es ? "Para confirmar: " : "Flagged: ") + (flagged.join(", ") || (es ? "nadie" : "nobody")) + ".");
    parts.push((es ? "Agregados: " : "Added: ") + (added.join(", ") || (es ? "nadie" : "nobody")) + ".");
    if (added.length) {
      parts.push(es
        ? "Abre Equipo y restablece el PIN para dar un código temporal. El código no se guarda en esta nota."
        : "Open Team and reset the PIN to give a temporary code. The code is not stored in this note.");
    }
    return parts.join(" ");
  }

  function canSeeNote(role) {
    return role === "GM" || role === "AGM" || role === "Above Property" || role === "gm" || role === "agm" || role === "above_property";
  }

  function demoNote() {
    return {
      hotel_id: "MSPWE",
      note_en: "Staff sync. Deactivated: nobody. Flagged: Riley Example. Added: Alex Example. Open Team and reset the PIN to give a temporary code. The code is not stored in this note.",
      note_es: "Sincronización de personal. Desactivados: nadie. Para confirmar: Riley Example. Agregados: Alex Example. Abre Equipo y restablece el PIN para dar un código temporal. El código no se guarda en esta nota.",
      example: true
    };
  }

  var liveNote = null;
  var inactive = [];
  var refreshBusy = false;
  var lastNoteKey = "";
  var lastInactiveKey = "";

  function lang() {
    try { return LANG === "es" ? "es" : "en"; } catch (e) { return "en"; }
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch];
    });
  }

  function actorRole() {
    try { if (typeof authRole === "function") return authRole(); } catch (e) {}
    try { return S.role; } catch (e2) { return ""; }
  }

  function demoUi() {
    try { return typeof authMode !== "undefined" && authMode !== "live"; } catch (e) { return true; }
  }

  function homeHtml() {
    if (!canSeeNote(actorRole())) return "";
    var note = demoUi() ? demoNote() : liveNote;
    if (!note) return "";
    var text = lang() === "es" ? (note.note_es || note.note_en) : note.note_en;
    if (!text) return "";
    var tag = note.example ? ' <span class="pill OD">EXAMPLE</span>' : "";
    return '<div class="card" id="staffSyncNote"><h3>' + (lang() === "es" ? "Sincronización de personal" : "Staff sync") + tag + "</h3><p>" + esc(text) + "</p></div>";
  }

  function teamHtml() {
    if (actorRole() !== "Above Property") return "";
    var rows = demoUi()
      ? [{ user_id: "demo-inactive", name: "Casey Example", hotel_id: "MSPWE", role: "housekeeper" }]
      : inactive;
    if (!rows.length) return "";
    var title = lang() === "es" ? "Personal inactivo" : "Inactive staff";
    var action = lang() === "es" ? "Reactivar" : "Reactivate";
    return '<div class="card" id="staffSyncInactive"><h3>' + title + "</h3>" + rows.map(function (row) {
      return '<div class="li"><span style="flex:1"><b>' + esc(row.name) + "</b><br><small>" + esc(row.hotel_id || "") + "</small></span>"
        + '<button type="button" class="btn" onclick="StaffSync.reactivate(\'' + esc(row.user_id) + "')\">" + action + "</button></div>";
    }).join("") + "</div>";
  }

  function refresh() {
    if (demoUi() || refreshBusy) return;
    if (!root.sb || typeof root.sb.from !== "function") return;
    if (!canSeeNote(actorRole())) return;
    var hotel = "";
    try { hotel = S.hotel; } catch (e) {}
    refreshBusy = true;
    var pending = 1;
    function done() {
      pending -= 1;
      if (pending <= 0) refreshBusy = false;
    }
    root.sb.from("staff_sync_runs").select("hotel_id,note_en,note_es,ran_at").eq("hotel_id", hotel).order("ran_at", { ascending: false }).limit(1).then(function (res) {
      var next = res && res.data && res.data[0] ? res.data[0] : null;
      var key = next ? String(next.ran_at || "") + "|" + String(next.note_en || "") : "";
      liveNote = next;
      if (key !== lastNoteKey && typeof render === "function") {
        lastNoteKey = key;
        render();
      }
      done();
    }, function () { done(); });
    if (actorRole() === "Above Property" && typeof root.sb.rpc === "function") {
      pending += 1;
      root.sb.rpc("list_inactive_hotel_staff").then(function (res) {
        var next = (res && res.data) || [];
        var key = next.map(function (row) { return row.user_id; }).join(",");
        inactive = next;
        if (key !== lastInactiveKey && typeof render === "function" && typeof S !== "undefined" && S.tab === "team") {
          lastInactiveKey = key;
          render();
        }
        done();
      }, function () { done(); });
    }
  }

  function reactivate(userId) {
    if (demoUi()) {
      if (typeof showToast === "function") showToast(lang() === "es" ? "Demo: no se cambió la cuenta." : "Demo: the account was not changed.");
      return;
    }
    if (!root.sb || typeof root.sb.rpc !== "function") return;
    root.sb.rpc("reactivate_staff", { p_user: userId }).then(function (res) {
      if (res && res.error) {
        if (typeof showToast === "function") showToast(lang() === "es" ? "No se pudo reactivar." : "Could not reactivate.");
        return;
      }
      refresh();
    });
  }

  var api = {
    foldName: foldName,
    roleFromPosition: roleFromPosition,
    pinAcceptable: pinAcceptable,
    planSync: planSync,
    noteText: noteText,
    canSeeNote: canSeeNote,
    homeHtml: homeHtml,
    teamHtml: teamHtml,
    refresh: refresh,
    reactivate: reactivate,
    demoNote: demoNote,
    DEFAULT_ABSENCE_WEEKS: DEFAULT_ABSENCE_WEEKS,
    MIN_ABSENCE_WEEKS: MIN_ABSENCE_WEEKS
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StaffSync = api;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") refresh();
    });
  }
})(typeof window !== "undefined" ? window : globalThis);
