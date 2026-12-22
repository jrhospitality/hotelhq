/* Hotel Effectiveness employee roster, schedule, and punches for staff sync.
   Names in tests are fictional. Do not commit a real export.
   Employee ids are kept here because profiles.he_employee_id is how later
   syncs match people. PINs, SSNs, and badges are refused. */
"use strict";

var HOTELS = {
  MSPWE: { hePropertyId: "118172", enabled: true },
  MSPMS: { hePropertyId: "", enabled: false },
  MSPAM: { hePropertyId: "", enabled: false }
};

var SECRET_HEADER = /^(pin|password|passwd|ssn|social security|badge|badge id|clock id|punch code)$/;

function foldHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function splitLine(line, sep) {
  return String(line || "").split(sep).map(function (cell) {
    return cell.replace(/^"|"$/g, "").trim();
  });
}

function detectSep(text) {
  var first = String(text || "").split(/\r?\n/).filter(Boolean)[0] || "";
  if (first.indexOf("\t") >= 0) return "\t";
  return ",";
}

function parseTable(text) {
  var sep = detectSep(text);
  var lines = String(text || "").split(/\r?\n/).filter(function (line) { return line.trim(); });
  if (lines.length < 2) return { headers: [], rows: [] };
  var headers = splitLine(lines[0], sep).map(foldHeader);
  headers.forEach(function (header) {
    if (SECRET_HEADER.test(header)) {
      var err = new Error("refusing PIN, SSN, or badge column");
      err.code = "secret";
      throw err;
    }
  });
  var rows = lines.slice(1).map(function (line) {
    var cells = splitLine(line, sep);
    var row = {};
    headers.forEach(function (header, i) { row[header] = cells[i] || ""; });
    return row;
  });
  return { headers: headers, rows: rows };
}

function pick(row, names) {
  for (var i = 0; i < names.length; i++) {
    if (row[names[i]]) return row[names[i]];
  }
  return "";
}

function readRoster(text) {
  var table = parseTable(text);
  return table.rows.map(function (row) {
    return {
      he_employee_id: pick(row, ["employee id", "employee code", "emp id", "he employee id", "id"]),
      name: pick(row, ["employee name", "employee", "associate name", "associate", "name"]),
      position: pick(row, ["position", "job title", "job", "position title"])
    };
  }).filter(function (row) { return row.name; });
}

function readDays(text) {
  var table = parseTable(text);
  return table.rows.map(function (row) {
    return {
      he_employee_id: pick(row, ["employee id", "employee code", "emp id", "he employee id", "id"]),
      name: pick(row, ["employee name", "employee", "associate name", "associate", "name"]),
      work_date: pick(row, ["date", "work date", "shift date", "punch date"])
    };
  }).filter(function (row) { return row.name && /^\d{4}-\d{2}-\d{2}$/.test(row.work_date); });
}

function buildPayload(opts) {
  opts = opts || {};
  var hotel = String(opts.hotel || "").toUpperCase();
  if (!HOTELS[hotel]) throw new Error("unknown hotel");
  return {
    hotel: hotel,
    he_property_id: HOTELS[hotel].hePropertyId || "",
    employees: opts.employees || [],
    schedule: opts.schedule || [],
    punches: opts.punches || []
  };
}

module.exports = {
  HOTELS: HOTELS,
  readRoster: readRoster,
  readDays: readDays,
  buildPayload: buildPayload
};
