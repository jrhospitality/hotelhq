const test = require("node:test");
const assert = require("node:assert/strict");
const fold = require("../ack-fold.js");

test("byline uses the Chicago clock and English or Spanish", () => {
  const ack = { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" };
  const en = fold.byline(ack, "en");
  assert.match(en, /Acknowledged by Avery Cole \(EX\) at /);
  assert.match(en, /11:05 AM CT/);
  if (fold.isChicagoToday(ack.at)) assert.equal(en, "Acknowledged by Avery Cole (EX) at 11:05 AM CT");
  else assert.match(en, /Nov 30/);
  assert.match(fold.byline(ack, "es"), /Enterado por Avery Cole \(EX\) a las/);
  assert.match(fold.byline(ack, "es"), /11:05/);
  assert.equal(fold.lookLikeName("3d6c8a10-1111-2222-3333-444455556666"), "");
  const bare = fold.byline({ at: "2026-11-30T17:05:00Z" }, "en");
  assert.match(bare, /Acknowledged at /);
  assert.match(bare, /11:05 AM CT/);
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
  assert.match(row, /Acknowledged by Avery Cole \(EX\) at .*11:05 AM/);
  assert.match(row, /Due 11:00 PM/);
  assert.doesNotMatch(row, /<details/);
  const group = fold.group(row, 1, "en", "checklists");
  assert.match(group, /class="hhq-ack-group"/);
  assert.match(group, /class="hhq-ack-toggle"/);
  assert.match(group, /Show acknowledged \(1\)/);
  assert.match(group, /hidden/);
  assert.match(group, /Due 11:00 PM/);
  assert.match(fold.group(row, 2, "es", "checklists"), /Mostrar enterados \(2\)/);
  assert.equal(fold.group(row, 0, "en"), "");
});

test("the acknowledged toggle stays open across another render and shows the full row", () => {
  fold.resetOpen();
  const row = fold.compactRow({
    id: "done",
    title: "Front Desk PM",
    ack: { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" },
    fullHtml: '<button type="button" class="btn">Acknowledge</button><p>Due 11:00 PM</p>',
    undo: "HHQBrief.undoMiss(this.getAttribute('data-id'))",
    lang: "en"
  });
  assert.match(row, /class="btn2 hhq-ack-undo"/);
  assert.match(row, />Undo</);
  assert.match(row, /HHQBrief\.undoMiss/);
  assert.match(fold.css, /\.hhq-ack-full \.btn:not\(\.hhq-ack-undo\)/);
  assert.match(fold.css, /\.hhq-ack-undo/);
  const shut = fold.group(row, 1, "en", "stay");
  assert.match(shut, /aria-expanded="false"/);
  assert.match(shut, /data-open="0"/);
  assert.equal(fold.toggleKey("stay"), true);
  const open = fold.group(row, 1, "en", "stay");
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /data-open="1"/);
  assert.match(open, /Hide acknowledged \(1\)/);
  assert.match(open, /Due 11:00 PM/);
  assert.doesNotMatch(open, / hidden/);
  const again = fold.group(row, 1, "en", "stay");
  assert.match(again, /data-open="1"/);
  assert.match(again, /Hide acknowledged \(1\)/);
  assert.equal(fold.toggleKey("stay"), false);
  assert.match(fold.group(row, 1, "es", "stay"), /Mostrar enterados \(1\)/);
  const locked = fold.compactRow({
    id: "pin",
    title: "Jordan Lee (EX)",
    ack: { by: "Avery Cole (EX)", at: "2026-11-30T17:05:00Z" },
    locked: "PIN already reset. This can't be undone.",
    fullHtml: "<p>Asked today</p>",
    lang: "en"
  });
  assert.match(locked, /hhq-ack-locked/);
  assert.match(locked, /PIN already reset/);
  assert.doesNotMatch(locked, /hhq-ack-undo/);
  const esUndo = fold.compactRow({ id: "x", title: "Nota", ack: { by: "Avery Cole (EX)" }, undo: "HHQFdBrief.undo(this.getAttribute('data-id'))", lang: "es" });
  assert.match(esUndo, />Deshacer</);
  fold.resetOpen();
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
