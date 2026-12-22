#!/usr/bin/env node
/* Build the staff-sync roster payload from Hotel Effectiveness CSV exports.
   Does not post unless --post is set. The token stays in the environment.

     node tools/parse-he-roster.js --hotel MSPWE --roster roster.csv
     node tools/parse-he-roster.js --hotel MSPWE --roster roster.csv --schedule schedule.csv --punches punches.csv --post
*/
"use strict";

var fs = require("fs");
var roster = require("./he-roster.js");

var DEFAULT_URL = "https://clxvmtbmveusrbxacnxe.supabase.co/functions/v1/ingest-he-roster";

function arg(name) {
  var i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1] || process.argv[i + 1].indexOf("--") === 0) return "";
  return process.argv[i + 1];
}
function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  var hotel = arg("--hotel").toUpperCase();
  var rosterPath = arg("--roster");
  if (!hotel || !rosterPath) fail("Need --hotel and --roster.");
  var payload = roster.buildPayload({
    hotel: hotel,
    employees: roster.readRoster(fs.readFileSync(rosterPath, "utf8")),
    schedule: arg("--schedule") ? roster.readDays(fs.readFileSync(arg("--schedule"), "utf8")) : [],
    punches: arg("--punches") ? roster.readDays(fs.readFileSync(arg("--punches"), "utf8")) : []
  });
  process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
  if (process.argv.indexOf("--post") < 0) return;
  var token = process.env.HOTELHQ_HE_ROSTER_TOKEN || "";
  if (!token) fail("Set HOTELHQ_HE_ROSTER_TOKEN in the environment. Do not pass the token as an argument.");
  var url = process.env.HOTELHQ_HE_ROSTER_URL || DEFAULT_URL;
  var res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(payload)
  });
  var body = await res.text();
  if (!res.ok) fail("Ingest failed (" + res.status + "): " + body.slice(0, 400));
}

main().catch(function (err) { fail(err && err.message ? err.message : "failed"); });
