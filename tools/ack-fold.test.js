const test = require("node:test");
const assert = require("node:assert/strict");
const fold = require("../ack-fold.js");

test("byline uses the Chicago clock and English or Spanish", () => {
  const ack = { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" };
  assert.equal(fold.byline(ack, "en"), "Acknowledged by Avery Cole (EX) at 11:05 AM CT");
  assert.match(fold.byline(ack, "es"), /Enterado por Avery Cole \(EX\) a las/);
  assert.match(fold.byline(ack, "es"), /11:05/);
  assert.equal(fold.lookLikeName("3d6c8a10-1111-2222-3333-444455556666"), "");
  assert.equal(fold.byline({ at: "2026-11-30T17:05:00Z" }, "en"), "Acknowledged at 11:05 AM CT");
});

test("acknowledged items are grouped under a collapsed section", () => {
  const split = fold.split([
    { assignmentId: "open", person: "Jordan Lee (EX)" },
    { assignmentId: "done", person: "Sam Reyes (EX)", ack: { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" } }
  ]);
  assert.deepEqual(split.open.map((row) => row.assignmentId), ["open"]);
  assert.deepEqual(split.done.map((row) => row.assignmentId), ["done"]);
  const row = fold.compactRow({
    id: "done",
    title: "Front Desk PM",
    ack: { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" },
    fullHtml: "<p>Due 11:00 PM</p>",
    lang: "en"
  });
  assert.match(row, /class="hhq-ack-row"/);
  assert.match(row, /Front Desk PM/);
  assert.match(row, /Acknowledged by Avery Cole \(EX\) at 11:05 AM/);
  assert.match(row, /Due 11:00 PM/);
  const group = fold.group(row, 1, "en");
  assert.match(group, /<details class="hhq-ack-group">/);
  assert.match(group, /Acknowledged \(1\)/);
  assert.match(fold.group(row, 2, "es"), /Enterados \(2\)/);
  assert.equal(fold.group(row, 0, "en"), "");
});

test("Chicago day start is midnight in America/Chicago", () => {
  const start = fold.chicagoDayStartIso(new Date("2026-11-30T18:00:00Z"));
  assert.equal(fold.chicagoYmd(new Date(start)), "2026-11-30");
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "2-digit",
    hourCycle: "h23"
  }).format(new Date(start));
  assert.equal(hour, "00");
  assert.equal(fold.isChicagoToday(start) || fold.chicagoYmd(new Date(start)) === "2026-11-30", true);
});
