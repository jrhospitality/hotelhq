const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const inv = require("../inventory.js");

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8");

function row(fields) {
  return Object.assign({ it: "Item", par: null, oh: null, u: "", dept: "", cat: "", active: true }, fields);
}

test("a stored row keeps a blank par and on-hand instead of turning them into 0", () => {
  const item = inv.fromRow({
    id: 9,
    item: "Milk",
    item_es: "Leche",
    department: "breakfast",
    category: "food",
    unit: "ea",
    par: null,
    on_hand: null,
    active: true
  });
  assert.equal(item.par, null);
  assert.equal(item.oh, null);
  assert.equal(item.dept, "breakfast");
  assert.equal(item.cat, "food");
  assert.equal(inv.parText(item), "");
  assert.equal(inv.ohText(item), "");
  assert.equal(inv.fromRow({ item: "Soap", par: "0", on_hand: "4" }).par, 0);
  assert.equal(inv.parText({ par: 0 }), "0");
  assert.equal(inv.fromRow({ item: "Soap", par: "12.5", on_hand: "" }).par, 12.5);
});

test("null par is not a par for LOW, and a missing count is not treated as zero", () => {
  assert.equal(inv.isLow(row({ par: null, oh: 0 })), false);
  assert.equal(inv.isLow(row({ par: null, oh: null })), false);
  assert.equal(inv.isLow(row({ par: 10, oh: null })), false);
  assert.equal(inv.isLow(row({ par: 0, oh: 0 })), false);
  assert.equal(inv.isLow(row({ par: 10, oh: 5 })), false);
  assert.equal(inv.isLow(row({ par: 10, oh: 4 })), true);
  assert.equal(inv.isLow(row({ par: 10, oh: 0 })), true);
});

test("each stored department and category is its own list, in English and Spanish", () => {
  const items = [
    row({ it: "Milk", it_es: "Leche", dept: "breakfast", cat: "food" }),
    row({ it: "Milk", dept: "front_desk", cat: "food" }),
    row({ it: "Napkin", dept: "breakfast", cat: "supply" }),
    row({ it: "Emery", dept: "front_desk", cat: "supply" }),
    row({ it: "Duvet", dept: "housekeeping", cat: "supply" }),
    row({ it: "Gloves", dept: "housekeeping", cat: "supply" }),
    row({ it: "Detergent", dept: "laundry", cat: "supply" }),
    row({ it: "Old", dept: "housekeeping", cat: "supply", active: false })
  ];
  const groups = inv.groups(items);
  assert.deepEqual(groups.map((g) => g.dept + "/" + g.cat), [
    "breakfast/food",
    "breakfast/supply",
    "front_desk/food",
    "front_desk/supply",
    "housekeeping/supply",
    "laundry/supply"
  ]);
  assert.deepEqual(groups[0].items.map((x) => x.it), ["Milk"]);
  assert.deepEqual(groups[2].items.map((x) => x.it), ["Milk"]);
  assert.deepEqual(groups[4].items.map((x) => x.it), ["Duvet", "Gloves"]);
  assert.equal(inv.listLabel(groups[0], "en"), "Breakfast · Food");
  assert.equal(inv.listLabel(groups[0], "es"), "Desayuno · Comida");
  assert.equal(inv.listLabel(groups[2], "en"), "Front desk · Food");
  assert.equal(inv.listLabel(groups[2], "es"), "Recepción · Comida");
  assert.equal(inv.listLabel(groups[3], "en"), "Front desk · Supply");
  assert.equal(inv.listLabel(groups[3], "es"), "Recepción · Suministros");
  assert.equal(inv.listLabel(groups[4], "en"), "Housekeeping · Supply");
  assert.equal(inv.listLabel(groups[4], "es"), "Ama de llaves · Suministros");
  assert.equal(inv.listLabel(groups[1], "es"), "Desayuno · Suministros");
  assert.equal(inv.listLabel(groups[5], "en"), "Laundry · Supply");
  assert.equal(inv.listLabel(groups[5], "es"), "Lavandería · Suministros");
  assert.equal(inv.listLabel({ dept: "housekeeping", cat: "supply" }, "en").includes("Linen"), false);
  assert.equal(inv.listLabel({ dept: "front_desk", cat: "food" }, "en").includes("Market"), false);
});

test("the screen renders one table per list and does not print a blank par as 0", () => {
  const items = [
    row({ it: "Cookies", dept: "front_desk", cat: "food", par: null, oh: null }),
    row({ it: "Soap", dept: "housekeeping", cat: "supply", par: 10, oh: 1 }),
    row({ it: "Towel", dept: "housekeeping", cat: "supply", par: 8, oh: null }),
    row({ it: "Bleach", dept: "laundry", cat: "supply", par: 0, oh: 0 })
  ];
  const en = inv.render(items, "en");
  assert.match(en, /data-inv-list="front_desk\/food"/);
  assert.match(en, /data-inv-list="housekeeping\/supply"/);
  assert.match(en, /data-inv-list="laundry\/supply"/);
  assert.match(en, /Front desk · Food/);
  assert.match(en, /Housekeeping · Supply/);
  assert.match(en, /<td class="raw"><\/td><td><input[^>]*value=""/);
  assert.match(en, /Soap<\/td><td class="raw">10<\/td>/);
  assert.match(en, /class="bad">LOW/);
  assert.match(en, /Towel<\/td><td class="raw">8<\/td><td><input[^>]*value=""/);
  assert.match(en, /Bleach<\/td><td class="raw">0<\/td>/);
  assert.equal(en.includes("Cookies</td><td class=\"raw\">0</td>"), false);
  assert.equal(en.includes(">Linen<"), false);
  assert.equal(en.includes(">Market<"), false);
  const es = inv.render([row({ it: "Milk", it_es: "Leche", dept: "breakfast", cat: "food", par: null, oh: null })], "es");
  assert.match(es, /Desayuno · Comida/);
  assert.match(es, />Leche</);
  const demo = inv.render([row({ it: "King sheets", par: 120, oh: 84 })], "en");
  assert.match(demo, /data-inv-list="\/"/);
  assert.equal(demo.includes("<h3"), false);
});

test("a count keeps the stored department and category, and an order names the list", () => {
  const item = row({ it: "Milk", dept: "breakfast", cat: "food", par: 10, oh: 2, u: "ea" });
  const body = inv.rowBody("MSPWE", item);
  assert.equal(body.department, "breakfast");
  assert.equal(body.category, "food");
  assert.equal(body.par, 10);
  assert.equal(body.on_hand, 2);
  assert.equal(body.hotel_id, "MSPWE");
  assert.equal(Object.prototype.hasOwnProperty.call(body, "item_es"), false);
  const blank = inv.rowBody("MSPWE", row({ it: "Cookies", dept: "front_desk", cat: "food", par: null, oh: null }));
  assert.equal(blank.department, "front_desk");
  assert.equal(blank.category, "food");
  assert.equal(blank.par, null);
  assert.equal(blank.on_hand, null);
  const unlabeled = inv.rowBody("MSPWE", row({ it: "King sheets", par: 120, oh: 80 }));
  assert.equal(Object.prototype.hasOwnProperty.call(unlabeled, "department"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(unlabeled, "category"), false);
  const line = inv.orderLine(item, "en");
  assert.equal(line.list, "Breakfast · Food");
  assert.equal(line.code, "breakfast/food");
  assert.equal(line.qty, 8);
  assert.match(line.text, /Breakfast · Food \(breakfast\/food\) · Milk ×8/);
  assert.equal(inv.orderLine(item, "es").list, "Desayuno · Comida");
  assert.equal(inv.key(item) === inv.key(row({ it: "Milk", dept: "front_desk", cat: "food" })), false);
});

test("the live screen loads active rows, saves the stored list, and orders by that list", () => {
  assert.match(html, /src="inventory\.js"/);
  assert.ok(html.indexOf('src="inventory.js"') < html.indexOf("function invBody"));
  assert.match(sw, /\.\/inventory\.js/);
  assert.match(html, /dbSelect\("inventory_items",\{eq:\{hotel_id:h,active:true\},limit:5000\}\)/);
  assert.match(html, /HHQInv\.fromRow/);
  assert.match(html, /HHQInv\.render/);
  assert.match(html, /function setInvOh/);
  assert.doesNotMatch(html, /par:Number\(x\.par\)\|\|0/);
  assert.doesNotMatch(html, /oh:Number\(x\.on_hand\)\|\|0/);
  assert.doesNotMatch(html, /\.oh=\+this\.value/);
  const body = html.slice(html.indexOf("function invBody"), html.indexOf("function orderBody"));
  assert.match(body, /HHQInv\.rowBody/);
  assert.doesNotMatch(body, /department:writeDept\("housekeeping"\)/);
  assert.match(body, /if\(!body\.department\)body\.department=writeDept\("housekeeping"\)/);
  assert.match(html, /HHQInv\.lowItems/);
  assert.match(html, /HHQInv\.orderLine/);
  assert.match(html, /HHQInv\.key/);
});
