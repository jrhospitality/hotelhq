"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

require("../data/mspwe-fd-lists.js");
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
    PM: { checkbox: 18, number: 8, text: 1, amount: 3, photo: 0, photoFlag: 3 },
    "Night Audit": { checkbox: 25, number: 5, text: 1, amount: 3, photo: 0, photoFlag: 3 }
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
  assert.equal(items.canComplete(list, results, "2026-12-31"), true);
  results[items.itemKey(drop)] = { done: true, value: 12, photo: "" };
  assert.equal(items.canComplete(list, results, "2026-12-31"), false);
  assert.equal(items.missing(list.items, results).map((item) => item.n).join(), "23");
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
  assert.match(amountHtml, /inputmode="decimal"/);
  assert.match(amountHtml, /\$300\.00/);
  const dropHtml = items.rowHtml(lists.byShift("PM"), lists.byShift("PM").items.find((row) => row.n === 23), 22, { done: true, value: 40 }, { lang: "en" });
  assert.match(dropHtml, /Photo required/);
});

test("the public list file has no real staff names or credentials", () => {
  const src = fs.readFileSync(path.join(__dirname, "../data/mspwe-fd-lists.js"), "utf8");
  assert.equal(/\b(Larry|Efran|Tori|Willy)\b/i.test(src), false);
  assert.equal(/password\s*:|\[REDACTED\]/i.test(src), false);
  assert.match(lists.cardHtml(lists.byShift("AM"), "en", "2026-12-31"), /type="checkbox"/);
  assert.match(lists.cardHtml(lists.byShift("AM"), "en", "2026-12-31"), /inputmode="decimal"/);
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
  assert.equal(compact.includes('type="checkbox"'), false);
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
  assert.match(incompleteAmount, /inputmode="decimal"/);
  assert.equal(incompleteAmount.includes("ck-compact"), false);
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
  assert.match(src, /#app\.cols \.ck-card button\.ck-row\.ck-compact,/);
  assert.match(src, /button\.ck-row\.ck-compact\{display:flex;flex-direction:row;flex-wrap:nowrap/);
  assert.match(src, /\.ck-compact-main\{[^}]*display:inline-flex/);
});

test("cash checklist lines stay through December 31, 2026 and are off on January 1, 2027", () => {
  const last = "2026-12-31";
  const next = "2027-01-01";
  const shifts = ["AM", "PM", "Night Audit"];
  shifts.forEach((shift) => {
    const list = lists.byShift(shift);
    const cash = list.items.filter((item) => items.isCashChecklistItem(item));
    assert.ok(cash.length > 0, shift);
    cash.forEach((item) => {
      assert.equal(item.through, "2026-12-31", shift + " " + item.n);
      assert.equal(items.shownOn(item, last), true);
      assert.equal(items.shownOn(item, next), false);
    });
    const dec = items.listCardHtml(list, "en", {}, last);
    const jan = items.listCardHtml(list, "en", {}, next);
    const decEs = items.listCardHtml(list, "es", {}, last);
    const janEs = items.listCardHtml(list, "es", {}, next);
    cash.forEach((item) => {
      assert.match(dec, new RegExp(item.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.match(decEs, new RegExp(item.es.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.equal(jan.includes(item.en), false);
      assert.equal(janEs.includes(item.es), false);
    });
    assert.match(jan, /Kipsu|HotelKey|uniform|Uniforme|gafete|correo/);
    const open = {};
    list.items.forEach((item) => {
      if (items.isCashChecklistItem(item)) return;
      const row = { done: true, value: 1, text: "None", photo: "data:image/jpeg;base64,xx" };
      open[items.itemKey(item)] = row;
    });
    assert.equal(items.canComplete(list, open, next), true);
    assert.equal(items.canComplete(list, open, last), false);
    assert.equal(list.items.length, shift === "AM" ? 44 : shift === "PM" ? 30 : 34);
  });
  assert.equal(items.shownOn({ en: "Log into Kipsu, respond to all guest messages, and keep it open", es: "Inicia sesión en Kipsu, responde todos los mensajes de huéspedes y mantenlo abierto" }, next), true);
  assert.equal(items.shownOn("Count drawer", last), true);
  assert.equal(items.shownOn("Count drawer", next), false);
  assert.equal(items.shownOn("Count in Cash Drawer ($300) Post into Quore. You are responsible for the cash drawer, let manager know if the drawer is not at $300 at the beginning of your shift.", next), false);
  assert.equal(items.shownOn("Count out Cash Drawer to $300. If you have a drop include cashier close report within drop envelope.", next), false);
  assert.equal(items.shownOn("Ensure FD Keys and Visionline Program Key are in Cash Drawer.", next), true);
  assert.equal(items.shownOn("AR / cash audit", next), true);
  assert.equal(items.shownOn("Auditoría de cuentas por cobrar y caja", next), true);
  assert.equal(items.shownOn({ en: "Count the bank and confirm the starting amount in the Staff Portal", es: "Cuente la caja (fondo) y confirme el monto inicial en el Staff Portal" }, next), true);
  assert.equal(items.shownOn({ en: "Do the cash drop in the Staff Portal and record any over/short", es: "Haga el depósito de efectivo en el Staff Portal y registre cualquier sobrante o faltante" }, next), true);
  assert.equal(items.isCashChecklistItem({ en: "Notify a manager when opening the last box of keys", es: "Avisa a un gerente al abrir la última caja de llaves" }), false);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/manual/20261201_cash_checklist_through.sql"), "utf8");
  assert.match(sql, /2026-12-31/);
  assert.match(sql, /MSPWE/);
  assert.match(sql, /front_desk/);
  assert.doesNotMatch(sql, /delete from|drop table|drop column|truncate/i);
  assert.doesNotMatch(sql, /active\s*=\s*true/i);
  assert.match(sql, /Do not apply/);
});
