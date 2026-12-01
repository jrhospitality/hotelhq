/* Interactive checklist items for HotelHQ.
   Every step has a checkbox. Count, amount, and note steps also take a
   typed entry. Cash drops over $0 also need a photo.
   Cash handling steps stay on a checklist through 2026-12-31 and are
   left off checklists dated 2027-01-01 or later. The steps stay in the
   template, and saved answers stay on the run.
   Demo keeps answers on this device. Live writes checklist_runs.results
   through the existing save/sync path. Each save stores who and when. */
(function (root) {
  "use strict";

  var STORE = "hhq.fdCheckResults";
  var TYPES = ["checkbox", "number", "text", "amount", "photo"];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function isDemo() {
    try { return (root.HOTELHQ_CONFIG || {}).mode !== "live"; } catch (e) { return true; }
  }
  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function todayIso() {
    try { if (typeof ld === "function") return ld(); } catch (e) {}
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function viewerNow() {
    var user = null;
    try { user = typeof meUser === "function" ? meUser() : null; } catch (e) { user = null; }
    if (!user) return { id: "", name: "", role: "", hotel: "" };
    var hotel = "";
    try { hotel = (typeof S !== "undefined" && S.hotel) || user.hotel || ""; } catch (e2) { hotel = user.hotel || ""; }
    return { id: user.user_id || user.id || "", name: user.name || "", role: user.role || "", hotel: hotel };
  }
  function itemType(item) {
    var t = item && item.type ? String(item.type) : "checkbox";
    return TYPES.indexOf(t) >= 0 ? t : "checkbox";
  }
  function itemKey(item) {
    if (!item) return "";
    if (item.n != null) return "n:" + item.n;
    return String(item.en || item.es || "");
  }
  function isRequired(item) {
    return !item || item.required !== false;
  }
  function parseNumber(value) {
    var text = String(value == null ? "" : value).trim().replace(/,/g, "");
    if (text === "" || !/^-?\d+(\.\d+)?$/.test(text)) return null;
    var n = Number(text);
    return isFinite(n) ? n : null;
  }
  function parseAmount(value) {
    var DC = root.DrawerCount;
    if (DC && DC.parseAmount) return DC.parseAmount(value);
    var text = String(value == null ? "" : value).replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
    var n = Math.round(Number(text) * 100) / 100;
    return isFinite(n) && n <= 100000 ? n : null;
  }
  function money(n) {
    var DC = root.DrawerCount;
    if (DC && DC.money) return DC.money(n);
    if (n == null || !isFinite(n)) return "";
    var sign = n < 0 ? "-" : "";
    return sign + "$" + Math.abs(n).toFixed(2);
  }
  function normalize(raw) {
    if (raw === true || raw === false) {
      return { done: !!raw, value: null, text: "", photo: "", by: "", at: "" };
    }
    if (raw && typeof raw === "object") {
      return {
        done: !!raw.done,
        value: raw.value == null || raw.value === "" ? null : Number(raw.value),
        text: raw.text ? String(raw.text) : "",
        photo: raw.photo ? String(raw.photo) : "",
        by: raw.by ? String(raw.by) : "",
        at: raw.at ? String(raw.at) : ""
      };
    }
    return { done: false, value: null, text: "", photo: "", by: "", at: "" };
  }
  function needsPhoto(item, result) {
    var flag = item && item.photo;
    if (!flag) return itemType(item) === "photo";
    if (flag === "if_positive") return result && result.value != null && Number(result.value) > 0;
    return flag === true || flag === "required";
  }
  function hasEntry(item, result) {
    var type = itemType(item);
    result = normalize(result);
    if (type === "number") return result.value != null && isFinite(result.value);
    if (type === "amount") return result.value != null && isFinite(result.value) && result.value >= 0;
    if (type === "text") return String(result.text || "").trim().length > 0;
    if (type === "photo") return !!result.photo;
    return true;
  }
  function isComplete(item, result) {
    result = normalize(result);
    if (isRequired(item) && !result.done) return false;
    if (!result.done) return true;
    if (!hasEntry(item, result)) return false;
    if (needsPhoto(item, result) && !result.photo) return false;
    return true;
  }
  function missing(items, results) {
    results = results || {};
    return (items || []).filter(function (item) {
      return !isComplete(item, results[itemKey(item)] || results[item && item.en]);
    });
  }
  function tally(items, results) {
    items = items || [];
    results = results || {};
    var done = 0, i, item, ok;
    for (i = 0; i < items.length; i++) {
      item = items[i];
      ok = isComplete(item, results[itemKey(item)] || results[item && item.en]);
      if (ok) done++;
    }
    return { done: done, open: items.length - done, total: items.length, complete: items.length > 0 && done === items.length };
  }
  var CASH_THROUGH = "2026-12-31";

  function itemBlob(item) {
    if (item == null) return "";
    if (typeof item === "string") return item;
    if (Array.isArray(item)) return itemBlob(item[0]);
    if (typeof item === "object") {
      return [item.en, item.es, item.label].filter(function (v) {
        return v != null && typeof v !== "object";
      }).join("\n");
    }
    return String(item);
  }
  function isCashChecklistItem(item) {
    if (!item) return false;
    var low = itemBlob(item).toLowerCase();
    if (/count the bank|staff portal|cuente la caja \(fondo\)|haga el dep[oó]sito/.test(low)) return false;
    if (/ar\s*\/\s*cash audit/.test(low) || /auditor[ií]a de cuentas por cobrar/.test(low)) return false;
    if (/\bkeys?\b/.test(low) && /cash drawer/.test(low) && !/count|drop/.test(low)) return false;
    if (typeof item === "object" && !Array.isArray(item) && item.type === "amount" && (item.count === "start" || item.count === "end" || item.count === "drop")) return true;
    if (/cash drawer/.test(low)) return true;
    if (/\bcount drawer\b/.test(low)) return true;
    if (/cash drop/.test(low)) return true;
    if (/drop overages/.test(low)) return true;
    if (/drawer is not \$300/.test(low)) return true;
    if (/dep[oó]sito de efectivo/.test(low)) return true;
    if (/cuenta la caja|cuente la caja|deja la caja/.test(low)) return true;
    if (/caja no tiene \$300/.test(low)) return true;
    if (/deposita los sobrantes/.test(low)) return true;
    return false;
  }
  function throughDate(item) {
    if (item && typeof item === "object" && !Array.isArray(item) && item.through) {
      var explicit = String(item.through).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(explicit)) return explicit;
    }
    if (isCashChecklistItem(item)) return CASH_THROUGH;
    return "";
  }
  function shownOn(item, date) {
    var through = throughDate(item);
    if (!through) return true;
    var day = String(date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return true;
    return day <= through;
  }
  function listDay(list, date) {
    if (date) return String(date).slice(0, 10);
    var raw = list && (list.work_date || list.run_date || list.date);
    if (raw) return String(raw).slice(0, 10);
    return todayIso();
  }
  function activeItems(list, date) {
    var day = listDay(list, date);
    return ((list && list.items) || []).filter(function (item) { return shownOn(item, day); });
  }
  function countKinds(items) {
    var out = { checkbox: 0, number: 0, text: 0, amount: 0, photo: 0, photoFlag: 0 };
    (items || []).forEach(function (item) {
      out[itemType(item)]++;
      if (item && item.photo) out.photoFlag++;
    });
    return out;
  }

  function storeKey(list, date) {
    return [list && (list.hotel || list.hotel_id) || "MSPWE", date || todayIso(), list && list.id].join("|");
  }
  function readAll(storage) {
    try { return JSON.parse((storage || root.localStorage).getItem(STORE) || "{}") || {}; } catch (e) { return {}; }
  }
  function writeAll(bag, storage) {
    try { (storage || root.localStorage).setItem(STORE, JSON.stringify(bag)); } catch (e) {}
  }
  function loadResults(list, date, storage) {
    var bag = readAll(storage);
    var row = bag[storeKey(list, date)] || {};
    return row.results || {};
  }
  function saveResults(list, results, date, storage) {
    var bag = readAll(storage);
    bag[storeKey(list, date)] = { results: results, updated: new Date().toISOString() };
    writeAll(bag, storage);
    return results;
  }
  function resultOf(list, item, results) {
    results = results || (list && list.results) || {};
    return normalize(results[itemKey(item)] || results[item && item.en]);
  }

  function hintFor(item, lang) {
    var es = lang === "es";
    if (item && (es ? item.hint_es : item.hint_en)) return es ? item.hint_es : item.hint_en;
    var type = itemType(item);
    if (type === "amount") {
      if (item && item.count === "drop") return es ? "Monto del depósito" : "Drop amount";
      return (es ? "Esperado " : "Expected ") + money(item && item.expected != null ? Number(item.expected) : 300);
    }
    if (type === "number") return (es ? item.unit_es : item.unit_en) || (es ? "Cantidad" : "Count");
    if (type === "text") return es ? "Escribe una nota" : "Enter a note";
    if (type === "photo") return es ? "Toma una foto" : "Take a photo";
    return "";
  }
  function whenLabel(result, lang) {
    if (!result || !result.done && !result.at) return "";
    var who = result.by || "";
    var at = result.at ? String(result.at) : "";
    var time = "";
    if (at) {
      try {
        var d = new Date(at);
        if (!isNaN(d.getTime())) {
          time = d.toLocaleString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
        }
      } catch (e) { time = at; }
    }
    var bits = [];
    if (who) bits.push(who);
    if (time) bits.push(time);
    if (!bits.length) return "";
    return (lang === "es" ? "Por " : "By ") + bits.join(" · ");
  }


  var OPEN = {};
  function openKey(listId, index) {
    return String(listId) + ":" + String(index);
  }
  function isRowOpen(list, index, item, result) {
    var res = normalize(result);
    if (!(res.done && isComplete(item, res))) return true;
    return !!OPEN[openKey(list && list.id, index)];
  }
  function expand(listId, index) {
    var k = openKey(listId, index);
    OPEN[k] = !OPEN[k];
    redraw();
  }
  function compactValue(item, result, lang) {
    var es = lang === "es";
    var type = itemType(item);
    result = normalize(result);
    if (type === "amount" && result.value != null && isFinite(result.value)) return money(result.value);
    if (type === "number" && result.value != null && isFinite(result.value)) {
      var unit = (es ? item && item.unit_es : item && item.unit_en) || "";
      return String(result.value) + (unit ? " " + unit : "");
    }
    if (type === "text" && result.text) {
      var text = String(result.text).trim();
      return text.length > 40 ? text.slice(0, 37) + "…" : text;
    }
    return "";
  }
  function compactHtml(list, item, index, result, opts) {
    opts = opts || {};
    var lang = opts.lang || langNow();
    var es = lang === "es";
    var res = normalize(result);
    var listId = list && list.id != null ? Number(list.id) : 0;
    var label = es ? (item.es || item.en || "") : (item.en || item.es || "");
    var val = compactValue(item, res, lang);
    var who = whenLabel(res, lang);
    var bits = [val, who].filter(Boolean).join(" · ");
    var thumb = res.photo ? '<img class="ck-thumb" alt="" src="' + esc(res.photo) + '">' : "";
    var aria = (es ? "Mostrar paso: " : "Show step: ") + label;
    return '<button type="button" class="ck-row ck-compact" id="ck-' + listId + "-" + index + '-mini"' +
      ' onclick="ChecklistItems.expand(' + listId + "," + index + ')" aria-expanded="false" aria-label="' + esc(aria) + '">' +
      '<span class="ck-mark" aria-hidden="true">✓</span>' +
      '<span class="ck-compact-main"><span class="ck-compact-label">' + esc(label) + "</span>" +
      (bits ? "<small>" + esc(bits) + "</small>" : "") +
      "</span>" + thumb + "</button>";
  }

  function rowHtml(list, item, index, result, opts) {
    opts = opts || {};
    var lang = opts.lang || langNow();
    var es = lang === "es";
    var type = itemType(item);
    var res = normalize(result);
    var listId = list && list.id != null ? Number(list.id) : 0;
    var label = es ? (item.es || item.en || "") : (item.en || item.es || "");
    var hint = hintFor(item, lang);
    var invalid = res.done && !isComplete(item, res);
    var cls = "li ck-row" + (invalid ? " ck-bad" : "") + (res.done && isComplete(item, res) ? " ck-done" : "");
    var boxId = "ck-" + listId + "-" + index;
    var complete = res.done && isComplete(item, res);
    if (complete && !opts.expand && !isRowOpen(list, index, item, res)) return compactHtml(list, item, index, res, opts);
    var html = '<label class="' + cls + '"><span class="ck-top"><input type="checkbox" id="' + esc(boxId) + '"' +
      (res.done ? " checked" : "") +
      ' onchange="ChecklistItems.toggle(' + listId + "," + index + ',this.checked)">' +
      '<span class="ck-label">' + esc(label) + (hint && type !== "checkbox" ? "<small>" + esc(hint) + "</small>" : "") +
      (whenLabel(res, lang) ? "<small>" + esc(whenLabel(res, lang)) + "</small>" : "") +
      "</span>" +
      (complete ? '<button type="button" class="ck-collapse" onclick="event.preventDefault();event.stopPropagation();ChecklistItems.expand(' + listId + "," + index + ')">' + esc(es ? "Ocultar" : "Hide") + "</button>" : "") +
      "</span>";

    if (type === "amount" || type === "number") {
      var val = res.value == null ? "" : (type === "amount" ? Number(res.value).toFixed(2) : String(res.value));
      var ph = type === "amount" ? "$0.00" : "0";
      var mode = type === "amount" ? "decimal" : "numeric";
      var saved = "";
      if (type === "amount" && res.value != null) {
        saved = money(res.value);
        if (item && item.expected != null && item.count !== "drop") {
          var variance = Math.round((Number(res.value) - Number(item.expected)) * 100) / 100;
          if (variance) saved += (es ? " · Diferencia " : " · Variance ") + money(variance);
        }
      }
      html += '<span class="ck-in"><input type="text" inputmode="' + mode + '" placeholder="' + esc(ph) +
        '" aria-label="' + esc(label) + '" id="' + esc(boxId + "-val") + '" value="' + esc(val) + '"' +
        (invalid ? ' aria-invalid="true"' : "") +
        ' onchange="ChecklistItems.setValue(' + listId + "," + index + ',this.value)">' +
        '<button type="button" class="btn2" onclick="ChecklistItems.setValue(' + listId + "," + index + ",document.getElementById('" + boxId + "-val').value)\">" +
        esc(es ? "Guardar" : "Save") + "</button></span>";
      if (saved) html += "<small class=\"ck-saved\">" + esc(saved) + "</small>";
    }
    if (type === "text") {
      html += '<textarea class="ck-note" rows="2" placeholder="' + esc(hint) + '" aria-label="' + esc(label) +
        '" id="' + esc(boxId + "-text") + '"' + (invalid ? ' aria-invalid="true"' : "") +
        ' onchange="ChecklistItems.setText(' + listId + "," + index + ',this.value)">' + esc(res.text) + "</textarea>";
    }
    if (type === "photo" || needsPhoto(item, res) || item && item.photo) {
      var photoNeed = needsPhoto(item, res);
      html += '<label class="photo-pick ck-photo">' +
        '<span class="pp-tx">' + esc(photoNeed ? (es ? "Foto requerida" : "Photo required") : (es ? "Foto (opcional)" : "Photo (optional)")) +
        (res.photo ? "<small>" + esc(es ? "Foto guardada" : "Photo saved") + "</small>" : "") + "</span>" +
        '<input type="file" accept="image/*" capture="environment" onchange="ChecklistItems.setPhoto(' + listId + "," + index + ',this)">' +
        "</label>";
      if (res.photo) html += '<img class="prev" alt="" src="' + esc(res.photo) + '">';
    }
    html += "</label>";
    return html;
  }

  function listCardHtml(list, lang, results, date) {
    if (!list) return "";
    lang = lang || langNow();
    var es = lang === "es";
    var day = listDay(list, date);
    results = results || list.results || {};
    var visible = (list.items || []).map(function (item, i) {
      return { item: item, i: i };
    }).filter(function (row) { return shownOn(row.item, day); });
    var visItems = visible.map(function (row) { return row.item; });
    var counts = tally(visItems, results);
    var left = missing(visItems, results);
    var title = es ? (list.name_es || list.name_en || list.name) : (list.name_en || list.name);
    var head = "<h3>" + esc(title) + "</h3><small>" +
      esc(counts.done + "/" + counts.total + (es ? " hechas" : " done")) + "</small>";
    if (counts.complete) {
      head += '<p class="ck-ok">' + esc(es ? "Lista completa. Cada paso tiene su marca o cifra." : "List complete. Every step has a check or a figure.") + "</p>";
    } else if (left.length) {
      head += '<p class="ck-flag">' + esc(left.length + (es
        ? (left.length === 1 ? " paso necesita una marca, una cifra o una foto" : " pasos necesitan una marca, una cifra o una foto")
        : (left.length === 1 ? " step still needs a check, a figure, or a photo" : " steps still need a check, a figure, or a photo"))) + "</p>";
    }
    var rows = visible.map(function (row) {
      return rowHtml(list, row.item, row.i, results[itemKey(row.item)] || results[row.item && row.item.en], { lang: lang });
    }).join("");
    return '<div class="card span-all ck-card" id="mspweFdList-' + esc(list && list.id != null ? list.id : "x") + '">' + head + rows + "</div>";
  }

  function liveLists() {
    try { return (typeof D === "function" && D().sbLists) || []; } catch (e) { return []; }
  }
  function findList(listId) {
    var id = Number(listId);
    if (!isDemo()) {
      var live = liveLists().filter(function (row) { return row && Number(row.id) === id; })[0];
      if (live) return live;
    }
    var lists = [];
    try { lists = (root.MspweFdLists && root.MspweFdLists.lists && root.MspweFdLists.lists()) || root.MSPWE_FD_LISTS || []; } catch (e) { lists = root.MSPWE_FD_LISTS || []; }
    var hit = (lists || []).filter(function (row) { return row && Number(row.id) === id; })[0];
    if (hit) return hit;
    return liveLists().filter(function (row) { return row && Number(row.id) === id; })[0] || null;
  }
  function currentResults(list) {
    if (list && list.results && typeof list.results === "object") return list.results;
    return loadResults(list);
  }
  function persist(list, results) {
    if (list) list.results = results;
    if (isDemo()) saveResults(list, results);
    try { if (typeof save === "function") save(); } catch (e) {}
  }
  function bump(list, item, patch, results) {
    results = results || currentResults(list);
    var key = itemKey(item);
    var cur = normalize(results[key] || results[item && item.en]);
    var viewer = viewerNow();
    var next = {
      done: patch.done != null ? !!patch.done : cur.done,
      value: patch.value !== undefined ? patch.value : cur.value,
      text: patch.text !== undefined ? String(patch.text) : cur.text,
      photo: patch.photo !== undefined ? patch.photo : cur.photo,
      by: viewer.name || viewer.id || cur.by,
      at: new Date().toISOString()
    };
    if (patch.done === false && patch.value === undefined && patch.text === undefined && patch.photo === undefined) {
      next.value = cur.value;
      next.text = cur.text;
      next.photo = cur.photo;
    }
    results[key] = next;
    persist(list, results);
    return next;
  }
  function redraw() {
    if (typeof render === "function") render();
  }
  function maybeLogCash(list, item, amount) {
    var DC = root.DrawerCount;
    if (!DC || itemType(item) !== "amount") return;
    var viewer = viewerNow();
    if (!viewer || !viewer.id) return;
    if (DC.record) {
      DC.record(viewer, list.shift || "", item, amount, list.id, null);
      return;
    }
    if (!isDemo() || !DC.entry) return;
    var row = DC.entry({ amount: amount, item: item, hotel: viewer.hotel, date: todayIso(), shift: list.shift, user: viewer.id, name: viewer.name });
    if (!row) return;
  }

  function toggle(listId, index, on) {
    var list = findList(listId);
    if (!list) return;
    var item = (list.items || [])[index];
    if (!item) return;
    var results = currentResults(list);
    var cur = resultOf(list, item, results);
    if (on && !hasEntry(item, cur)) {
      /* Checking an entry step without a figure leaves it incomplete. */
    }
    bump(list, item, { done: !!on }, results);
    redraw();
  }
  function setValue(listId, index, value) {
    var list = findList(listId);
    if (!list) return;
    var item = (list.items || [])[index];
    if (!item) return;
    var type = itemType(item);
    var parsed = type === "amount" ? parseAmount(value) : parseNumber(value);
    if (parsed == null) {
      if (typeof document !== "undefined") {
        var box = document.getElementById("ck-" + Number(listId) + "-" + index + "-val");
        if (box) box.setAttribute("aria-invalid", "true");
      }
      return;
    }
    maybeLogCash(list, item, type === "amount" ? String(parsed) : null);
    bump(list, item, { done: true, value: parsed });
    redraw();
  }
  function setText(listId, index, value) {
    var list = findList(listId);
    if (!list) return;
    var item = (list.items || [])[index];
    if (!item) return;
    var text = String(value == null ? "" : value);
    bump(list, item, { done: text.trim().length > 0, text: text });
    redraw();
  }
  function shrinkPhoto(file, done) {
    if (!file || typeof FileReader === "undefined") { done(""); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var src = reader.result;
      if (typeof Image === "undefined" || typeof document === "undefined") { done(src); return; }
      var img = new Image();
      img.onload = function () {
        var max = 1280, w = img.width, h = img.height;
        if (w > max || h > max) {
          var scale = Math.min(max / w, max / h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        try {
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          done(canvas.toDataURL("image/jpeg", 0.7));
        } catch (e) { done(src); }
      };
      img.onerror = function () { done(src); };
      img.src = src;
    };
    reader.onerror = function () { done(""); };
    reader.readAsDataURL(file);
  }
  function setPhoto(listId, index, input) {
    var list = findList(listId);
    if (!list || !input || !input.files || !input.files[0]) return;
    var item = (list.items || [])[index];
    if (!item) return;
    shrinkPhoto(input.files[0], function (url) {
      if (!url) return;
      var cur = resultOf(list, item, currentResults(list));
      bump(list, item, { done: cur.done || needsPhoto(item, Object.assign({}, cur, { photo: url, value: cur.value })), photo: url });
      redraw();
    });
  }
  function canComplete(list, results, date) {
    return tally(activeItems(list, date), results || (list && list.results) || {}).complete;
  }
  function usesStrictComplete(list) {
    return ((list && list.items) || []).some(function (it) {
      return it && (it.required === true || (it.type && it.type !== "checkbox") || it.photo);
    });
  }
  function runComplete(list, results, date) {
    results = results || (list && list.results) || {};
    var active = activeItems(list, date);
    if (!usesStrictComplete({ items: active })) {
      return Object.keys(results).some(function (key) {
        var raw = results[key];
        return raw === true || (raw && raw.done);
      });
    }
    return tally(active, results).complete;
  }

  var api = {
    TYPES: TYPES,
    STORE: STORE,
    isDemo: isDemo,
    itemType: itemType,
    itemKey: itemKey,
    isRequired: isRequired,
    parseNumber: parseNumber,
    parseAmount: parseAmount,
    normalize: normalize,
    needsPhoto: needsPhoto,
    hasEntry: hasEntry,
    isComplete: isComplete,
    missing: missing,
    tally: tally,
    countKinds: countKinds,
    CASH_THROUGH: CASH_THROUGH,
    isCashChecklistItem: isCashChecklistItem,
    throughDate: throughDate,
    shownOn: shownOn,
    listDay: listDay,
    activeItems: activeItems,
    loadResults: loadResults,
    saveResults: saveResults,
    resultOf: resultOf,
    rowHtml: rowHtml,
    listCardHtml: listCardHtml,
    expand: expand,
    compactValue: compactValue,
    toggle: toggle,
    setValue: setValue,
    setText: setText,
    setPhoto: setPhoto,
    canComplete: canComplete,
    usesStrictComplete: usesStrictComplete,
    runComplete: runComplete,
    currentResults: currentResults,
    persist: persist
  };
  root.ChecklistItems = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  var css = document.createElement("style");
  css.textContent = "#app.cols .ck-card,#app.cols [id^=\"mspweFdList-\"],.ck-card,.ck-card.f2,#app .card.ck-card,#app .card.ck-card.f2{column-span:all;display:flex!important;flex-direction:column;flex-wrap:nowrap;align-items:stretch;width:100%;max-width:100%;box-sizing:border-box;float:none;grid-column:1/-1}\n#app.cols .ck-card .ck-row,#app .ck-card .ck-row,label.li.ck-row{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:8px;width:100%;max-width:100%;margin:0;padding:10px 0;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;text-align:left;border-top:1px solid #e6e8ee;border-bottom:0;min-height:0;float:none}\n#app .ck-card .ck-top{display:flex;flex-direction:row;align-items:flex-start;justify-content:flex-start;gap:10px;width:100%;text-align:left}\n#app .ck-card .ck-top input[type=checkbox]{flex:none;margin:3px 0 0;width:18px;height:18px}\n#app .ck-card .ck-label{display:flex;flex-direction:column;align-items:flex-start;gap:2px;font-weight:650;font-size:16px;line-height:1.35;text-align:left;flex:1;min-width:0;overflow-wrap:anywhere;word-break:break-word}\n#app .ck-card .ck-label small{font-weight:500;color:#5c6570;font-size:13px}\n#app .ck-card .ck-collapse{flex:none;margin-left:auto;border:0;background:transparent;color:#5c6570;font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:0 0 0 8px}\n#app .ck-card .ck-in,#app .ck-card .ck-note,#app .ck-card .ck-photo,#app .ck-card .ck-saved,#app .ck-card .prev{width:calc(100% - 28px);max-width:calc(100% - 28px);margin-left:28px;box-sizing:border-box}\n#app .ck-card .ck-in{display:flex;flex-wrap:wrap;align-items:center;gap:8px}\n#app .ck-card .ck-in input{flex:1 1 100%;width:100%;max-width:none;min-width:0;box-sizing:border-box;font-size:16px}\n#app .ck-card .ck-in .btn2{flex:none}\n#app .ck-card .ck-note{min-height:64px;font-size:16px}\n#app .ck-card .ck-photo{margin-top:0}\n#app .ck-card .prev{max-width:160px;height:auto}\n#app .ck-card .ck-flag{color:#9a3412;font-weight:800}\n#app .ck-card .ck-ok{color:#166534;font-weight:800}\n#app .ck-card .ck-bad{background:#fff7ed}\n#app .ck-card .ck-saved{color:#5c6570;font-weight:650}\n#app.cols .ck-card button.ck-row.ck-compact,#app .ck-card button.ck-row.ck-compact,button.ck-row.ck-compact{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:8px;padding:6px 0;min-height:36px;border:0;border-top:1px solid #e6e8ee;background:transparent;color:#5c6570;cursor:pointer;font:inherit;text-align:left}\n#app .ck-card .ck-mark{flex:none;width:auto;display:inline-block;color:#16794c;font-weight:800;font-size:15px;line-height:1}\n#app .ck-card .ck-compact-main{flex:1;min-width:0;width:auto;display:inline-flex;flex-direction:column;align-items:flex-start;gap:0}\n#app .ck-card .ck-compact-label{font-weight:650;font-size:13px;color:#5c6570;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n#app .ck-card .ck-compact small{font-size:11px;font-weight:500;color:#7a8490;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n#app .ck-card .ck-thumb{width:28px;height:28px;object-fit:cover;border-radius:4px;flex:none}";
  document.head.appendChild(css);
  try { if (typeof NOCOLS !== "undefined" && NOCOLS.indexOf("check") < 0) NOCOLS.push("check"); } catch (e) {}
})(typeof window !== "undefined" ? window : globalThis);
