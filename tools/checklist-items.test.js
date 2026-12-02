"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

require("../data/mspwe-fd-lists.js");
require("../daily-assign.js");
require("../shift-pick.js");
const lists = require("../mspwe-fd-lists.js");
const items = require("../checklist-items.js");

function memoryStorage() {
  const bag = {};
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : null; },
    setItem(key, value) { bag[key] = String(value); },
    removeItem(key) { delete bag[key]; }
  };
}

test("every Golden Valley front desk step is a checkbox, with figures on count steps", () => {
  const expected = {
    AM: { checkbox: 32, number: 9, text: 1, amount: 2, photo: 0, photoFlag: 2 },
    PM: { checkbox: 19, number: 8, text: 1, amount: 3, photo: 0, photoFlag: 3 },
    "Night Audit": { checkbox: 26, number: 5, text: 1, amount: 3, photo: 0, photoFlag: 3 }
  };
  lists.lists().forEach((list) => {
    const kinds = items.countKinds(list.items);
    assert.deepEqual(kinds, expected[list.shift], list.shift);
    assert.equal(kinds.checkbox + kinds.number + kinds.text + kinds.amount + kinds.photo, list.items.length);
  });
  const drop = lists.byShift("PM").items.find((item) => item.count === "drop");
  assert.equal(drop.photo, "if_positive");
  assert.equal(items.needsPhoto(drop, { value: 0 }), false);
  assert.equal(items.needsPhoto(drop, { value: 40 }), true);
  const start = lists.byShift("AM").items.find((item) => item.n === 2);
  assert.equal(start.photo, "required");
  assert.equal(items.needsPhoto(start, { value: 300 }), true);
  const end = lists.byShift("AM").items.find((item) => item.n === 38);
  assert.equal(end.photo, "required");
});

test("a list is not complete until required checks, figures, and drop photos are in", () => {
  const list = lists.byShift("PM");
  const start = list.items.find((item) => item.n === 2);
  const drop = list.items.find((item) => item.n === 23);
  const notes = list.items.find((item) => item.n === 30);
  const uniform = list.items.find((item) => item.n === 1);
  assert.equal(items.isComplete(uniform, { done: true }), true);
  assert.equal(items.isComplete(uniform, { done: false }), false);
  assert.equal(items.isComplete(start, { done: true }), false);
  assert.equal(items.isComplete(start, { done: true, value: 300 }), false);
  assert.equal(items.isComplete(start, { done: true, value: 300 }, list), true);
  assert.equal(items.isComplete(start, { done: true, value: 300 }, { id: 4, department: "maintenance" }), false);
  assert.equal(items.isComplete(start, { done: true, value: 300, photo: "data:image/jpeg;base64,xx" }), true);
  assert.equal(items.isComplete(start, { done: true, value: 0, photo: "data:image/jpeg;base64,xx" }), true);
  assert.equal(items.isComplete(drop, { done: true, value: 0 }), true);
  assert.equal(items.isComplete(drop, { done: true, value: 25 }), false);
  assert.equal(items.isComplete(drop, { done: true, value: 25, photo: "data:image/png;base64,xx" }), true);
  assert.equal(items.isComplete(notes, { done: true, text: "   " }), false);
  assert.equal(items.isComplete(notes, { done: true, text: "None" }), true);
  const results = {};
  list.items.forEach((item) => {
    const row = { done: true, value: 0, text: "None", photo: "" };
    if (item.type === "amount") {
      row.value = item.count === "drop" ? 0 : 300;
      if (item.photo === "required" || (item.photo === "if_positive" && row.value > 0)) row.photo = "data:image/jpeg;base64,xx";
    }
    results[items.itemKey(item)] = row;
  });
  assert.equal(items.canComplete(list, results), true);
  results[items.itemKey(drop)] = { done: true, value: 12, photo: "" };
  assert.equal(items.canComplete(list, results), true);
  assert.equal(items.missing(list.items, results, list).length, 0);
  assert.equal(items.isComplete(drop, { done: true, value: 12, photo: "" }, { id: 4, department: "maintenance" }), false);
  assert.equal(items.missing(list.items, results).map((item) => item.n).join(), "23");
  results[items.itemKey(notes)] = { done: true, text: "" };
  assert.equal(items.canComplete(list, results), false);
});

test("demo results store who and when, and the card has checkboxes and entry fields", () => {
  const storage = memoryStorage();
  const list = lists.byShift("AM");
  const item = list.items.find((row) => row.n === 8);
  const key = items.itemKey(item);
  items.saveResults(list, { [key]: { done: true, value: 3, text: "", photo: "", by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" } }, "2026-11-30", storage);
  const loaded = items.loadResults(list, "2026-11-30", storage);
  assert.equal(items.normalize(loaded[key]).value, 3);
  assert.equal(items.normalize(loaded[key]).by, "Jordan Lee (EX)");
  const html = items.listCardHtml(list, "en", loaded);
  assert.match(html, /id="mspweFdList-8"/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /inputmode="numeric"/);
  assert.match(html, /OOS\/OOO rooms/);
  assert.match(html, /steps still need a check, a figure, or a photo/);
  assert.match(html, /By Jordan Lee \(EX\)/);
  const es = items.listCardHtml(list, "es", loaded);
  assert.match(es, /habitaciones OOS\/OOO/);
  assert.match(es, /pasos necesitan una marca, una cifra o una foto/);
  const amountHtml = items.rowHtml(list, list.items.find((row) => row.n === 2), 1, { done: true, value: 300 }, { lang: "en" });
  assert.match(amountHtml, /ck-compact/);
  assert.match(amountHtml, /\$300\.00/);
  assert.equal(amountHtml.includes("Photo required"), false);
  const blocked = items.rowHtml({ id: 4, department: "maintenance" }, list.items.find((row) => row.n === 2), 1, { done: true, value: 300 }, { lang: "en" });
  assert.match(blocked, /inputmode="decimal"/);
  assert.match(blocked, /Photo required/);
  const dropHtml = items.rowHtml(lists.byShift("PM"), lists.byShift("PM").items.find((row) => row.n === 23), 22, { done: true, value: 40 }, { lang: "en" });
  assert.match(dropHtml, /ck-compact/);
  assert.equal(dropHtml.includes("Photo required"), false);
  const figure = list.items.find((row) => row.n === 4);
  const figureHtml = items.rowHtml(list, figure, 3, { done: true }, { lang: "en" });
  assert.match(figureHtml, /type="checkbox"/);
  assert.match(figureHtml, / checked/);
  assert.equal(figureHtml.includes("ck-compact"), false);
});

test("the public list file has no real staff names or credentials", () => {
  const src = fs.readFileSync(path.join(__dirname, "../data/mspwe-fd-lists.js"), "utf8");
  assert.equal(/\b(Larry|Efran|Tori|Willy)\b/i.test(src), false);
  assert.equal(/password\s*:|\[REDACTED\]/i.test(src), false);
  assert.match(lists.cardHtml(lists.byShift("AM"), "en"), /type="checkbox"/);
  assert.match(lists.cardHtml(lists.byShift("AM"), "en"), /inputmode="decimal"/);
});

test("runComplete leaves untyped lists on the old any-checked rule", () => {
  const loose = { items: [{ n: 1, en: "Stock ice", es: "Surta hielo" }, { n: 2, en: "Wipe the bar", es: "Limpie la barra" }] };
  assert.equal(items.usesStrictComplete(loose), false);
  assert.equal(items.runComplete(loose, { "Stock ice": true }), true);
  assert.equal(items.runComplete(loose, {}), false);
  assert.equal(items.usesStrictComplete(lists.byShift("AM")), true);
  assert.equal(items.runComplete(lists.byShift("AM"), {}), false);
});

test("completed steps collapse to a compact line, and unchecked steps stay full size", () => {
  const list = lists.byShift("AM");
  const uniform = list.items.find((item) => item.n === 1);
  const start = list.items.find((item) => item.n === 2);
  const compact = items.rowHtml(list, uniform, 0, { done: true, by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" }, { lang: "en" });
  assert.match(compact, /ck-compact/);
  assert.match(compact, /ck-compact-label/);
  assert.match(compact, /Jordan Lee \(EX\)/);
  assert.match(compact, /type="checkbox"/);
  assert.match(compact, /ChecklistItems\.toggle\(8,0,this\.checked\)/);
  const compactLabel = compact.slice(compact.indexOf("<label"), compact.indexOf("</label>"));
  assert.match(compactLabel, /type="checkbox"/);
  assert.match(compactLabel, /Proper uniform and name tag/);
  const opened = items.rowHtml(list, uniform, 0, { done: true, by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" }, { lang: "en", expand: true });
  assert.match(opened, /type="checkbox"/);
  assert.match(opened, /ck-collapse/);
  assert.match(opened, />Hide</);
  const esOpen = items.rowHtml(list, uniform, 0, { done: true, by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" }, { lang: "es", expand: true });
  assert.match(esOpen, />Ocultar</);
  const open = items.rowHtml(list, uniform, 0, { done: false }, { lang: "en" });
  assert.match(open, /type="checkbox"/);
  assert.equal(open.includes("ck-compact"), false);
  const incompleteAmount = items.rowHtml(list, start, 1, { done: true, value: 300 }, { lang: "en" });
  assert.match(incompleteAmount, /ck-compact/);
  assert.match(incompleteAmount, /\$300\.00/);
  const stillOpen = items.rowHtml({ id: 4, department: "maintenance" }, start, 1, { done: true, value: 300 }, { lang: "en" });
  assert.match(stillOpen, /inputmode="decimal"/);
  assert.equal(stillOpen.includes("ck-compact"), false);
  const photo = "data:image/jpeg;base64,xx";
  const doneAmt = items.rowHtml(list, start, 1, { done: true, value: 300, photo, by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" }, { lang: "en" });
  assert.match(doneAmt, /ck-compact/);
  assert.match(doneAmt, /\$300\.00/);
  assert.match(doneAmt, /ck-thumb/);
  const html = items.listCardHtml(list, "en", { "n:1": { done: true, by: "Jordan Lee (EX)", at: "2026-11-30T18:15:00-06:00" } });
  assert.match(html, /class="card span-all ck-card"/);
  assert.match(html, /ck-compact/);
  const src = fs.readFileSync(path.join(__dirname, "../checklist-items.js"), "utf8");
  assert.match(src, /column-span:\s*all/);
  assert.match(src, /max-width:none/);
  assert.match(src, /NOCOLS\.push\("check"\)/);
  assert.match(src, /label\.ck-hit/);
  assert.match(src, /width:28px;height:28px/);
  assert.match(src, /white-space:normal/);
  assert.match(src, /\.ck-compact-main\{[^}]*display:flex/);
  assert.match(src, /prefers-reduced-motion:reduce/);
  assert.match(src, /ck-celebrate-mark" data-keep-emoji/);
  const cardFn = src.slice(src.indexOf("function listCardHtml"), src.indexOf("function liveLists"));
  assert.equal(cardFn.includes("celebrate"), false);
});

function fdViewer() {
  return { id: "mspwe-fd", user_id: "mspwe-fd", name: "Jordan Lee", role: "Front Desk", hotel: "MSPWE" };
}
function fillDone(list, item) {
  const row = { done: true, value: null, text: "", photo: "" };
  if (item.type === "amount") row.value = item.count === "drop" ? 0 : 300;
  else if (item.type === "number") row.value = 1;
  else if (item.type === "text") row.text = "None";
  return row;
}

test("tapping the checkbox or the item row checks that item, and not someone else's list", () => {
  const fd = fdViewer();
  global.meUser = () => fd;
  const am = lists.byShift("AM");
  const pm = lists.byShift("PM");
  const uniform = am.items.find((item) => item.n === 1);
  const open = items.rowHtml(am, uniform, 0, { done: false }, { lang: "en" });
  const hit = open.slice(open.indexOf("<label"), open.indexOf("</label>"));
  assert.match(hit, /type="checkbox"/);
  assert.match(hit, /onchange="ChecklistItems\.toggle\(8,0,this\.checked\)"/);
  assert.match(hit, /Proper uniform and name tag/);
  assert.equal(open.includes("<audio"), false);
  const es = items.rowHtml(am, uniform, 0, { done: false }, { lang: "es" });
  assert.match(es, /Uniforme adecuado y gafete con nombre/);
  assert.equal(items.mayToggle(am, fd), true);
  assert.equal(items.mayToggle(pm, fd), false);
  assert.equal(items.mayToggle({ id: 4, department: "housekeeping" }, fd), true);
  assert.equal(items.mayToggle(am, { id: "mspwe-gm", role: "GM", hotel: "MSPWE" }), true);
  assert.equal(items.mayToggle(pm, { id: "mspwe-agm", role: "AGM", hotel: "MSPWE" }), true);
  assert.equal(items.mayToggle(am, { id: "corp", role: "Above Property", hotel: "MSPWE" }), true);
  global.HHQPreview = { active: () => true, blocks: () => true };
  assert.equal(items.mayToggle(am, fd), false);
  delete global.HHQPreview;
  const pmBefore = pm.results;
  items.toggle(9, 0, true);
  assert.equal(pm.results, pmBefore);
  items.setValue(9, 1, "300");
  assert.equal(pm.results, pmBefore);
  delete am.results;
  items.toggle(8, 0, true);
  assert.equal(items.resultOf(am, uniform, am.results).done, true);
  items.toggle(8, 0, false);
  assert.equal(items.resultOf(am, uniform, am.results).done, false);
  delete am.results;
  delete global.meUser;
});

test("a front desk home card is only that person's list, with Print emergency and no Authorized Payment", () => {
  const fd = fdViewer();
  const html = lists.homeCardsHtml(fd, "en");
  assert.match(html, /mspweFdList-8/);
  assert.equal(html.includes("mspweFdList-9"), false);
  assert.equal(html.includes("mspweFdList-10"), false);
  assert.match(html, /ChecklistItems\.toggle\(8,/);
  assert.equal(html.includes("ChecklistItems.toggle(9,"), false);
  assert.equal(html.includes("ChecklistItems.toggle(10,"), false);
  assert.equal(html.includes("Authorized Payment"), false);
  assert.match(html, /Print emergency reports/);
  const es = lists.homeCardsHtml(fd, "es");
  assert.match(es, /Imprimir reportes de emergencia/);
  assert.match(es, /Uniforme adecuado y gafete con nombre/);
  assert.equal(lists.homeCardsHtml({ id: "mspwe-gm", role: "GM", hotel: "MSPWE" }, "en"), "");
});

test("celebration fires once when the checklist becomes done, and not when an already-done list is shown", () => {
  const src = fs.readFileSync(path.join(__dirname, "../checklist-items.js"), "utf8");
  assert.equal(src.includes("new Audio"), false);
  assert.equal(src.includes(".mp3"), false);
  assert.equal(items.celebrationCopy("en").title, "Checklist complete");
  assert.equal(items.celebrationCopy("es").title, "Lista completa");
  const list = lists.byShift("AM");
  const last = list.items[list.items.length - 1];
  assert.equal(last.en, "Print emergency reports");
  items.resetCelebrations();
  const done = {};
  list.items.forEach((item) => { done[items.itemKey(item)] = fillDone(list, item); });
  const before = Object.assign({}, done);
  delete before[items.itemKey(last)];
  assert.equal(items.runComplete(list, before), false);
  assert.equal(items.runComplete(list, done), true);
  assert.equal(items.celebrateTransition(list, true, true), false);
  assert.equal(items.celebrationCount(), 0);
  assert.equal(items.lastCelebration(), null);
  assert.equal(items.celebrateTransition(list, false, true), true);
  assert.equal(items.celebrationCount(), 1);
  assert.equal(items.lastCelebration().id, 8);
  assert.equal(items.celebrateTransition(list, true, true), false);
  assert.equal(items.celebrateTransition(list, false, true), false);
  assert.equal(items.celebrationCount(), 1);
  assert.equal(items.celebrateTransition(list, true, false), false);
  assert.equal(items.celebrateTransition(list, false, true), true);
  assert.equal(items.celebrationCount(), 2);
  items.resetCelebrations();
  assert.equal(items.celebrateTransition(list, true, true), false);
  assert.equal(items.celebrationCount(), 0);
  global.meUser = () => fdViewer();
  list.results = before;
  items.resetCelebrations();
  items.toggle(8, list.items.length - 1, true);
  assert.equal(items.runComplete(list, list.results), true);
  assert.equal(items.celebrationCount(), 1);
  items.toggle(8, list.items.length - 1, true);
  assert.equal(items.celebrationCount(), 1);
  delete list.results;
  delete global.meUser;
  items.resetCelebrations();
});
