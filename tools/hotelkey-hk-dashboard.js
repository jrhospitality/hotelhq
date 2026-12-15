/* HotelKey housekeeping dashboard parser for the Golden Valley mini PC.
   The pull script is NOT in this repo. It lives on the mini PC at
   C:\Users\HotelOps\Tools\hotelhq-pull\ and already GETs
   {region}/v4/ihg/properties/{pid}/dashboard/housekeeping?date=YYYY-MM-DD
   every 300 seconds. That parser drops assignment fields before it posts
   the body to public.hotelkey_live_ingest.

   Deploy: copy this file into that folder. Where the script builds the
   ingest body from the saved dashboard JSON, add:

     var hkDash = require("./hotelkey-hk-dashboard.js");
     var hkPart = hkDash.ingestFields(dashboard, businessDate);
     if (hkPart) Object.assign(payload, hkPart);

   Omit hk_assignments when the dashboard JSON did not parse. An array,
   including an empty one, replaces that date. Do not add any HotelKey
   write. The dashboard call stays GET only. This file does not call
   the network. Hampton and SpringHill do not need this file.
*/
(function (root) {
  "use strict";

  var ROOM = /^[A-Za-z0-9-]{1,10}$/;
  var DATE = /^\d{4}-\d{2}-\d{2}$/;

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function text(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  function first(row, keys) {
    if (!row || typeof row !== "object") return "";
    var i;
    for (i = 0; i < keys.length; i++) {
      if (row[keys[i]] != null && row[keys[i]] !== "") return row[keys[i]];
    }
    return "";
  }

  function unwrap(body) {
    var node = body && typeof body === "object" ? body : {};
    if (node.housekeeping_schedules || node.housekeeper_groups || node.room_groups) return node;
    if (node.data && typeof node.data === "object") return unwrap(node.data);
    if (node.result && typeof node.result === "object") return unwrap(node.result);
    if (node.payload && typeof node.payload === "object") return unwrap(node.payload);
    return node;
  }

  function cleanRoom(value) {
    var room = text(value);
    return ROOM.test(room) ? room : "";
  }

  function roomOf(value) {
    if (value == null) return "";
    if (typeof value === "string" || typeof value === "number") return cleanRoom(value);
    return cleanRoom(first(value, ["room", "room_number", "room_no", "roomNumber", "number"]));
  }

  function serviceOf(row) {
    var nested = row && (row.service_type || row.serviceType || row.service);
    var nestedCode = "";
    var nestedName = "";
    if (nested && typeof nested === "object") {
      nestedCode = text(first(nested, ["code", "service_code", "id"]));
      nestedName = text(first(nested, ["name", "service_name"]));
    } else if (typeof nested === "string") {
      nestedName = text(nested);
    }
    var code = text(first(row, ["service_code", "service_type_code", "serviceTypeCode"]) || nestedCode).toUpperCase();
    var name = text(first(row, ["service_name", "service_type_name", "serviceTypeName"]) || nestedName).toUpperCase();
    var blob = (code + " " + name).replace(/[^A-Z0-9]+/g, " ");
    if (/(^| )SO( |$)|STAYOVER|STAY OVER/.test(blob) || blob.trim() === "STAY") return "SO";
    if (/(^| )CO( |$)|CHECKOUT|CHECK OUT/.test(blob)) return "CO";
    return "";
  }

  function priorityOf(value) {
    var raw = text(value).toLowerCase();
    if (!raw || raw === "normal" || raw === "low" || raw === "none" || raw === "0" || raw === "false") return "normal";
    if (/rush|urgent|high|stat/.test(raw)) return "rush";
    if (/priority|medium|\bmed\b/.test(raw) || raw === "1" || raw === "true") return "priority";
    return "normal";
  }

  function flag(value) {
    if (value === true || value === 1) return true;
    var raw = text(value).toLowerCase();
    return raw === "true" || raw === "t" || raw === "1" || raw === "yes";
  }

  function userId(row) {
    var id = text(first(row, ["assigned_user_id", "hotelkey_user_id", "housekeeper_id", "user_id"]));
    if (!id || id.length > 80) return "";
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) return "";
    return id;
  }

  function userName(row) {
    var name = text(first(row, ["assigned_user", "assigned_user_name", "hotelkey_user_name", "housekeeper_name", "user_name", "name"]));
    return name.slice(0, 80);
  }

  function sequenceOf(row) {
    var raw = first(row, ["assigned_sequence_no", "sequence_no", "sequence"]);
    var n = Number(raw);
    return isFinite(n) ? Math.trunc(n) : null;
  }

  function groupList(groups, name) {
    if (!groups || typeof groups !== "object") return [];
    if (Array.isArray(groups[name])) return groups[name];
    var lower = name.toLowerCase();
    if (Array.isArray(groups[lower])) return groups[lower];
    return [];
  }

  function blank(room) {
    return {
      room: room,
      hotelkey_user_id: "",
      hotelkey_user_name: "",
      sequence_no: null,
      service_code: "",
      priority: "normal",
      dnd: false,
      denied_service: false
    };
  }

  function readDashboard(body) {
    var dash = unwrap(body);
    var byRoom = {};
    var order = [];
    function slot(room) {
      if (!byRoom[room]) {
        byRoom[room] = blank(room);
        order.push(room);
      }
      return byRoom[room];
    }

    asArray(dash.housekeeping_schedules || dash.schedules).forEach(function (row) {
      var room = roomOf(row);
      if (!room) return;
      var item = slot(room);
      var id = userId(row);
      if (id) {
        item.hotelkey_user_id = id;
        item.hotelkey_user_name = userName(row);
      }
      var seq = sequenceOf(row);
      if (seq != null) item.sequence_no = seq;
      var service = serviceOf(row);
      if (service) item.service_code = service;
      if (first(row, ["priority", "priority_name"])) item.priority = priorityOf(first(row, ["priority", "priority_name"]));
      if (flag(first(row, ["dnd", "do_not_disturb"]))) item.dnd = true;
      if (flag(first(row, ["denied_service", "denied", "refused"]))) item.denied_service = true;
    });

    var groups = asArray(dash.housekeeper_groups || dash.housekeepers);
    var skipped = [];
    groups.forEach(function (group) {
      var rooms = asArray(group && (group.room_ids || group.rooms)).map(roomOf).filter(Boolean);
      var id = userId(group);
      var name = userName(group);
      if (!rooms.length) {
        if (id || name) skipped.push({ hotelkey_user_id: id, hotelkey_user_name: name, reason: "no rooms" });
        return;
      }
      rooms.forEach(function (room) {
        var item = slot(room);
        if (!item.hotelkey_user_id && id) {
          item.hotelkey_user_id = id;
          item.hotelkey_user_name = name;
        }
      });
    });

    var roomGroups = dash.room_groups || dash.roomGroups || {};
    groupList(roomGroups, "UNASSIGNED_ROOMS").forEach(function (value) {
      var room = roomOf(value);
      if (room) slot(room);
    });
    groupList(roomGroups, "DND_ROOMS").forEach(function (value) {
      var room = roomOf(value);
      if (room) slot(room).dnd = true;
    });
    groupList(roomGroups, "DENIED_SERVICE_ROOMS").forEach(function (value) {
      var room = roomOf(value);
      if (room) slot(room).denied_service = true;
    });

    return {
      rows: order.map(function (room) { return byRoom[room]; }),
      skipped: skipped
    };
  }

  function assignmentsFromDashboard(body) {
    return readDashboard(body).rows;
  }

  function ingestFields(dashboard, businessDate) {
    var date = text(businessDate);
    if (date && !DATE.test(date)) return null;
    var parsed = readDashboard(dashboard);
    var fields = { hk_assignments: parsed.rows };
    if (date) fields.hk_business_date = date;
    return fields;
  }

  var api = {
    readDashboard: readDashboard,
    assignmentsFromDashboard: assignmentsFromDashboard,
    ingestFields: ingestFields,
    serviceOf: serviceOf,
    priorityOf: priorityOf
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HHQHkDashboard = api;
})(typeof window !== "undefined" ? window : globalThis);
