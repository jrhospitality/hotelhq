/* Inventory vs par lists.
   Each list is the stored department plus category. Headings name those
   stored values. They are not renamed to linen, market, or any other
   order-guide title. A blank par or on-hand stays blank and is not a count. */
(function (root) {
  "use strict";

  var DEPT = {
    breakfast: ["Breakfast", "Desayuno"],
    front_desk: ["Front desk", "Recepción"],
    housekeeping: ["Housekeeping", "Ama de llaves"],
    laundry: ["Laundry", "Lavandería"]
  };
  var CAT = {
    food: ["Food", "Comida"],
    supply: ["Supply", "Suministros"]
  };
  var ORDER = [
    "breakfast\u001ffood",
    "breakfast\u001fsupply",
    "front_desk\u001ffood",
    "front_desk\u001fsupply",
    "housekeeping\u001fsupply",
    "housekeeping\u001ffood",
    "laundry\u001fsupply",
    "laundry\u001ffood"
  ];

  function numOrNull(v) {
    if (v == null || v === "") return null;
    var n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function numText(v) {
    var n = numOrNull(v);
    if (n == null) return "";
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return String(n);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function part(map, code, lang) {
    if (!code) return "";
    var pair = map[code];
    if (!pair) return String(code).replace(/_/g, " ");
    return lang === "es" ? pair[1] : pair[0];
  }
  function listLabel(group, lang) {
    var dept = part(DEPT, group && group.dept, lang);
    var cat = part(CAT, group && group.cat, lang);
    if (dept && cat) return dept + " · " + cat;
    return dept || cat || "";
  }
  function itemLabel(item, lang) {
    var es = item && item.it_es ? String(item.it_es).trim() : "";
    if (lang === "es" && es) return es;
    return item && item.it != null ? String(item.it) : "";
  }
  function key(item) {
    return [
      String(item && item.dept || "").trim(),
      String(item && item.cat || "").trim(),
      String(item && item.it || "")
    ].join("\u001f");
  }
  function fromRow(row) {
    row = row || {};
    return {
      it: row.item == null ? "" : String(row.item),
      it_es: row.item_es == null ? "" : String(row.item_es),
      par: numOrNull(row.par),
      oh: numOrNull(row.on_hand),
      u: row.unit == null ? "" : String(row.unit),
      dept: row.department == null ? "" : String(row.department),
      cat: row.category == null ? "" : String(row.category),
      active: row.active !== false,
      sb_id: row.id == null ? null : row.id
    };
  }
  function isLow(item) {
    var par = numOrNull(item && item.par);
    var oh = numOrNull(item && item.oh);
    if (par == null || oh == null) return false;
    return oh < par * 0.5;
  }
  function groups(items) {
    var map = new Map();
    (items || []).forEach(function (item) {
      if (!item || item.active === false) return;
      var dept = String(item.dept || "").trim();
      var cat = String(item.cat || "").trim();
      var id = dept + "\u001f" + cat;
      if (!map.has(id)) map.set(id, { dept: dept, cat: cat, items: [] });
      map.get(id).items.push(item);
    });
    return Array.from(map.values()).map(function (group) {
      group.items.sort(function (a, b) {
        return String(a.it || "").localeCompare(String(b.it || ""), "en", { sensitivity: "base" });
      });
      return group;
    }).sort(function (a, b) {
      var ia = ORDER.indexOf(a.dept + "\u001f" + a.cat);
      var ib = ORDER.indexOf(b.dept + "\u001f" + b.cat);
      if (ia < 0) ia = 1000;
      if (ib < 0) ib = 1000;
      if (ia !== ib) return ia - ib;
      return (a.dept + "\u001f" + a.cat).localeCompare(b.dept + "\u001f" + b.cat);
    });
  }
  function lowItems(items) {
    return (items || []).filter(function (item) {
      return item && item.active !== false && isLow(item);
    });
  }
  function orderLine(item, lang) {
    var use = lang === "es" ? "es" : "en";
    var list = listLabel({ dept: String(item && item.dept || "").trim(), cat: String(item && item.cat || "").trim() }, use);
    var name = itemLabel(item, use);
    var par = numOrNull(item && item.par);
    var oh = numOrNull(item && item.oh);
    var qty = par == null || oh == null ? null : par - oh;
    var stored = [String(item && item.dept || "").trim(), String(item && item.cat || "").trim()].filter(Boolean).join("/");
    var shown = numText(qty);
    var text = (list ? list + (stored ? " (" + stored + ")" : "") + " · " : "") + String(item && item.it || name) + " ×" + shown;
    return { list: list, name: name, qty: qty, code: stored, text: text };
  }
  function rowBody(hotelId, item) {
    var body = {
      hotel_id: hotelId,
      item: item && item.it != null ? String(item.it) : "",
      unit: item && item.u ? String(item.u) : null,
      par: numOrNull(item && item.par),
      on_hand: numOrNull(item && item.oh)
    };
    var dept = String(item && item.dept || "").trim();
    if (dept) body.department = dept;
    var cat = String(item && item.cat || "").trim();
    if (cat) body.category = cat;
    return body;
  }
  function render(items, lang, nameOf) {
    var list = items || [];
    var sections = groups(list);
    if (!sections.length) sections = [{ dept: "", cat: "", items: [] }];
    return sections.map(function (g) {
      var label = listLabel(g, lang);
      var head = label ? '<h3 class="raw">' + esc(label) + "</h3>" : "";
      var rows = g.items.map(function (x) {
        var i = list.indexOf(x);
        if (i < 0) return "";
        var low = isLow(x);
        var name = typeof nameOf === "function" ? nameOf(x) : itemLabel(x, lang);
        return "<tr><td class=\"raw\">" + esc(name) + "</td><td class=\"raw\">" + esc(numText(x.par)) + "</td><td><input style=\"width:70px\" type=\"number\" value=\"" + esc(numText(x.oh)) + "\" onchange=\"setInvOh(" + i + ",this.value)\"></td><td class=\"" + (low ? "bad" : "good") + "\">" + (low ? "LOW" : "OK") + "</td></tr>";
      }).join("");
      var id = (g.dept || "") + "/" + (g.cat || "");
      return "<div class=\"card\" data-inv-list=\"" + esc(id) + "\">" + head + "<table><tr><th>Item</th><th>Par</th><th>On hand</th><th></th></tr>" + rows + "</table></div>";
    }).join("");
  }

  var api = {
    numOrNull: numOrNull,
    listLabel: listLabel,
    itemLabel: itemLabel,
    key: key,
    fromRow: fromRow,
    isLow: isLow,
    groups: groups,
    lowItems: lowItems,
    orderLine: orderLine,
    rowBody: rowBody,
    parText: function (item) { return numText(item && item.par); },
    ohText: function (item) { return numText(item && item.oh); },
    render: render
  };
  root.HHQInv = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
