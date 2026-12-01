/* Interactive checklist items for HotelHQ.
   Every step has a checkbox. Count, amount, and note steps also take a
   typed entry. Cash drops over $0 also need a photo.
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
  function frontDeskList(list) {
    if (!list) return false;
    var id = Number(list.id);
    if (id === 8 || id === 9 || id === 10) return true;
    var dept = String(list.department || list.role || "").trim().toLowerCase().replace(/\s+/g, "_");
    return dept === "front_desk";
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
  function isComplete(item, result, list) {
    result = normalize(result);
    if (isRequired(item) && !result.done) return false;
    if (!result.done) return true;
    /* Desktop front desk has no camera. A photo on these lists never blocks Done. */
    if (frontDeskList(list) && itemType(item) === "photo") return true;
    if (!hasEntry(item, result)) return false;
    if (needsPhoto(item, result) && !result.photo && !frontDeskList(list)) return false;
    return true;
  }
  function missing(items, results, list) {
    results = results || {};
    return (items || []).filter(function (item) {
      return !isComplete(item, results[itemKey(item)] || results[item && item.en], list);
    });
  }
  function tally(items, results, list) {
    items = items || [];
    results = results || {};
    var done = 0, i, item, ok;
    for (i = 0; i < items.length; i++) {
      item = items[i];
      ok = isComplete(item, results[itemKey(item)] || results[item && item.en], list);
      if (ok) done++;
    }
    return { done: done, open: items.length - done, total: items.length, complete: items.length > 0 && done === items.length };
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
    if (!(res.done && isComplete(item, res, list))) return true;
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
  function hitHtml(listId, index, checked, inner) {
    var boxId = "ck-" + listId + "-" + index;
    return '<label class="ck-hit"><input type="checkbox" id="' + esc(boxId) + '"' +
      (checked ? " checked" : "") +
      ' onchange="ChecklistItems.toggle(' + listId + "," + index + ',this.checked)">' +
      '<span class="ck-copy">' + inner + "</span></label>";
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
    var inner = '<span class="ck-compact-main"><span class="ck-compact-label">' + esc(label) + "</span>" +
      (bits ? "<small>" + esc(bits) + "</small>" : "") + "</span>";
    var details = '<button type="button" class="ck-details" onclick="ChecklistItems.expand(' + listId + "," + index + ')">' +
      esc(es ? "Detalles" : "Details") + "</button>";
    return '<div class="ck-row ck-compact ck-done" id="ck-' + listId + "-" + index + '-mini">' +
      hitHtml(listId, index, true, inner) + details + thumb + "</div>";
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
    var invalid = res.done && !isComplete(item, res, list);
    var complete = res.done && isComplete(item, res, list);
    if (complete && !opts.expand && !isRowOpen(list, index, item, res)) return compactHtml(list, item, index, res, opts);
    var cls = "ck-row" + (invalid ? " ck-bad" : "") + (complete ? " ck-done" : "");
    var boxId = "ck-" + listId + "-" + index;
    var copy = '<span class="ck-label">' + esc(label) +
      (hint && type !== "checkbox" ? "<small>" + esc(hint) + "</small>" : "") +
      (whenLabel(res, lang) ? "<small>" + esc(whenLabel(res, lang)) + "</small>" : "") +
      "</span>";
    var hide = complete
      ? '<button type="button" class="ck-collapse" onclick="ChecklistItems.expand(' + listId + "," + index + ')">' + esc(es ? "Ocultar" : "Hide") + "</button>"
      : "";
    var html = '<div class="' + cls + '"><div class="ck-line">' + hitHtml(listId, index, res.done, copy) + hide + "</div>";
    var extra = "";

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
      extra += '<span class="ck-in"><input type="text" inputmode="' + mode + '" placeholder="' + esc(ph) +
        '" aria-label="' + esc(label) + '" id="' + esc(boxId + "-val") + '" value="' + esc(val) + '"' +
        (invalid ? ' aria-invalid="true"' : "") +
        ' onchange="ChecklistItems.setValue(' + listId + "," + index + ',this.value)">' +
        '<button type="button" class="btn2" onclick="ChecklistItems.setValue(' + listId + "," + index + ",document.getElementById('" + boxId + "-val').value)\">" +
        esc(es ? "Guardar" : "Save") + "</button></span>";
      if (saved) extra += "<small class=\"ck-saved\">" + esc(saved) + "</small>";
    }
    if (type === "text") {
      extra += '<textarea class="ck-note" rows="2" placeholder="' + esc(hint) + '" aria-label="' + esc(label) +
        '" id="' + esc(boxId + "-text") + '"' + (invalid ? ' aria-invalid="true"' : "") +
        ' onchange="ChecklistItems.setText(' + listId + "," + index + ',this.value)">' + esc(res.text) + "</textarea>";
    }
    if (type === "photo" || needsPhoto(item, res) || item && item.photo) {
      var photoNeed = needsPhoto(item, res) && !frontDeskList(list);
      extra += '<label class="photo-pick ck-photo">' +
        '<span class="pp-tx">' + esc(photoNeed ? (es ? "Foto requerida" : "Photo required") : (es ? "Foto (opcional)" : "Photo (optional)")) +
        (res.photo ? "<small>" + esc(es ? "Foto guardada" : "Photo saved") + "</small>" : "") + "</span>" +
        '<input type="file" accept="image/*" capture="environment" onchange="ChecklistItems.setPhoto(' + listId + "," + index + ',this)">' +
        "</label>";
      if (res.photo) extra += '<img class="prev" alt="" src="' + esc(res.photo) + '">';
    }
    if (extra) html += '<div class="ck-extra">' + extra + "</div>";
    html += "</div>";
    return html;
  }

  function listCardHtml(list, lang, results) {
    if (!list) return "";
    lang = lang || langNow();
    var es = lang === "es";
    results = results || list.results || {};
    var counts = tally(list.items, results, list);
    var left = missing(list.items, results, list);
    var title = es ? (list.name_es || list.name_en || list.name) : (list.name_en || list.name);
    var pct = counts.total ? Math.round(100 * counts.done / counts.total) : 0;
    var head = "<h3>" + esc(title) + "</h3><small class=\"ck-progress\">" +
      esc(counts.done + "/" + counts.total + (es ? " hechas" : " done")) + "</small>" +
      '<span class="ck-meter" role="progressbar" aria-valuemin="0" aria-valuemax="' + counts.total + '" aria-valuenow="' + counts.done + '"><span style="width:' + pct + '%"></span></span>';
    if (counts.complete) {
      head += '<p class="ck-ok">' + esc(es ? "Lista completa. Cada paso tiene su marca o cifra." : "List complete. Every step has a check or a figure.") + "</p>";
    } else if (left.length) {
      head += '<p class="ck-flag">' + esc(left.length + (es
        ? (left.length === 1 ? " paso necesita una marca, una cifra o una foto" : " pasos necesitan una marca, una cifra o una foto")
        : (left.length === 1 ? " step still needs a check, a figure, or a photo" : " steps still need a check, a figure, or a photo"))) + "</p>";
    }
    var rows = (list.items || []).map(function (item, i) {
      return rowHtml(list, item, i, results[itemKey(item)] || results[item && item.en], { lang: lang });
    }).join("");
    return '<div class="card span-all ck-card" id="mspweFdList-' + esc(list && list.id != null ? list.id : "x") + '">' + head + rows + "</div>";
  }

  function liveLists() {
    try { return (typeof D === "function" && D().sbLists) || []; } catch (e) { return []; }
  }
  function officialList(id) {
    var lists = [];
    try { lists = (root.MspweFdLists && root.MspweFdLists.lists && root.MspweFdLists.lists()) || root.MSPWE_FD_LISTS || []; } catch (e) { lists = root.MSPWE_FD_LISTS || []; }
    return (lists || []).filter(function (row) { return row && Number(row.id) === Number(id); })[0] || null;
  }
  function findList(listId) {
    var id = Number(listId);
    var official = officialList(id);
    var live = liveLists().filter(function (row) { return row && Number(row.id) === id; })[0] || null;
    if (!isDemo() && live) {
      /* Screen copy is the bundled Front Desk list, so a click uses the same steps as the card. */
      if (official && official.items) {
        var shown = official;
        try {
          if (root.MspweFdLists && root.MspweFdLists.shownList) shown = root.MspweFdLists.shownList(official) || official;
        } catch (e2) {}
        live.items = (shown && shown.items) || official.items;
        if (official.shift) live.shift = official.shift;
      }
      return live;
    }
    if (official) return official;
    return live;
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
    var wasComplete = runComplete(list, results);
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
    celebrateTransition(list, wasComplete, runComplete(list, results));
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
    if (!list || !mayToggle(list)) {
      revertBox(listId, index, !on);
      return;
    }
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
    if (!list || !mayToggle(list)) return;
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
    if (!list || !mayToggle(list)) return;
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
    if (!list || !mayToggle(list) || !input || !input.files || !input.files[0]) return;
    var item = (list.items || [])[index];
    if (!item) return;
    shrinkPhoto(input.files[0], function (url) {
      if (!url) return;
      var cur = resultOf(list, item, currentResults(list));
      bump(list, item, { done: cur.done || needsPhoto(item, Object.assign({}, cur, { photo: url, value: cur.value })), photo: url });
      redraw();
    });
  }
  function mayToggle(list, viewer) {
    if (!list) return false;
    try {
      var preview = root.HHQPreview;
      if (preview && typeof preview.active === "function" && preview.active() && typeof preview.blocks === "function" && preview.blocks("checklist")) return false;
    } catch (e) {}
    var id = Number(list.id);
    if (id !== 8 && id !== 9 && id !== 10) return true;
    var FD = root.MspweFdLists;
    viewer = viewer || viewerNow();
    if (FD && typeof FD.canSeeAllChecklists === "function" && FD.canSeeAllChecklists(viewer)) return true;
    if (FD && typeof FD.assignedId === "function") return id === Number(FD.assignedId(viewer));
    return true;
  }
  function revertBox(listId, index, checked) {
    if (typeof document === "undefined") return;
    var box = document.getElementById("ck-" + Number(listId) + "-" + index);
    if (box) box.checked = !!checked;
  }
  var played = {};
  var celebrationCount = 0;
  var lastCelebration = null;
  function celebrateKey(list) {
    return String(list && list.id != null ? list.id : "") + "|" + todayIso();
  }
  function celebrationCopy(lang) {
    var es = lang === "es";
    return {
      title: es ? "Lista completa" : "Checklist complete",
      note: es ? "Todos los pasos requeridos están listos." : "Every required step is done."
    };
  }
  function celebrateTransition(list, wasComplete, nowComplete) {
    var key = celebrateKey(list);
    if (!nowComplete) {
      delete played[key];
      return false;
    }
    if (wasComplete || played[key]) return false;
    played[key] = true;
    celebrationCount += 1;
    lastCelebration = { id: list && list.id, key: key };
    playCelebration(list);
    return true;
  }
  function resetCelebrations() {
    played = {};
    celebrationCount = 0;
    lastCelebration = null;
  }
  function playCelebration(list) {
    if (typeof document === "undefined" || !document.body) return;
    var copy = celebrationCopy(langNow());
    var old = document.getElementById("ckCelebrate");
    if (old) old.remove();
    var node = document.createElement("div");
    node.id = "ckCelebrate";
    node.className = "ck-celebrate";
    node.setAttribute("role", "status");
    node.setAttribute("aria-live", "polite");
    var colors = ["#0d7a32", "#176270", "#f2b705", "#0c3d5c", "#7ec8d4", "#b7e4c7"];
    var dots = "";
    for (var i = 0; i < colors.length; i++) {
      var left = 42 + (i % 3) * 8;
      var top = 42 + (i % 2) * 6;
      dots += '<span class="ck-dot" style="left:' + left + "%;top:" + top + "%;background:" + colors[i] + ";animation-delay:" + (i * 0.06) + 's"></span>';
    }
    node.innerHTML = '<div class="ck-celebrate-card"><span class="ck-celebrate-mark" data-keep-emoji aria-hidden="true">✓</span><p>' +
      esc(copy.title) + "</p><small>" + esc(copy.note) + "</small></div>" + dots;
    document.body.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.remove(); }, 2200);
  }
  function canComplete(list, results) {
    return tally(list && list.items, results || (list && list.results) || {}, list).complete;
  }
  function usesStrictComplete(list) {
    return ((list && list.items) || []).some(function (it) {
      return it && (it.required === true || (it.type && it.type !== "checkbox") || it.photo);
    });
  }
  function runComplete(list, results) {
    results = results || (list && list.results) || {};
    if (!usesStrictComplete(list)) {
      return Object.keys(results).some(function (key) {
        var raw = results[key];
        return raw === true || (raw && raw.done);
      });
    }
    return canComplete(list, results);
  }

  var api = {
    TYPES: TYPES,
    STORE: STORE,
    isDemo: isDemo,
    itemType: itemType,
    frontDeskList: frontDeskList,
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
    mayToggle: mayToggle,
    celebrateTransition: celebrateTransition,
    resetCelebrations: resetCelebrations,
    celebrationCopy: celebrationCopy,
    lastCelebration: function () { return lastCelebration; },
    celebrationCount: function () { return celebrationCount; },
    currentResults: currentResults,
    persist: persist
  };
  root.ChecklistItems = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  var css = document.createElement("style");
  css.textContent = [
    "#app.cols .ck-card,#app.cols [id^=mspweFdList-],.ck-card,.ck-card.f2,#app .card.ck-card,#app .card.ck-card.f2{column-span:all;display:flex!important;flex-direction:column;flex-wrap:nowrap;align-items:stretch;width:100%;max-width:100%;box-sizing:border-box;float:none;grid-column:1/-1}",
    "#app .ck-card>h3{font-size:22px;line-height:1.3;margin:0 0 4px}",
    "#app .ck-card .ck-progress{display:block;font-size:15px;line-height:1.4;color:#3e4a59;font-weight:650}",
    "#app .ck-card .ck-meter{display:block;height:8px;margin:8px 0 14px;border-radius:99px;background:#e6e8ee;overflow:hidden}",
    "#app .ck-card .ck-meter>span{display:block;height:100%;background:#0d7a32;border-radius:99px}",
    "#app .ck-card .ck-flag,#app .ck-card .ck-ok{font-size:16px;line-height:1.4;margin:0 0 12px}",
    "#app.cols .ck-card .ck-row,#app .ck-card .ck-row{display:flex;flex-direction:column;align-items:stretch;gap:8px;width:100%;max-width:100%;margin:0 0 10px;padding:8px 12px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;text-align:left;background:#fff;border:1px solid #d5dbe3;border-radius:12px;min-height:0;float:none}",
    "#app .ck-card .ck-row.ck-done,#app .ck-card .ck-compact{background:#f3faf6;border-color:#b7e4c7;box-shadow:inset 4px 0 0 #0d7a32}",
    "#app .ck-card .ck-bad{background:#fff7ed;border-color:#fed7aa;box-shadow:inset 4px 0 0 #c2410c}",
    "#app .ck-card .ck-line,#app .ck-card .ck-compact{display:flex;flex-direction:row;align-items:flex-start;gap:8px;width:100%}",
    "#app .ck-card label.ck-hit{display:flex;flex-direction:row;align-items:flex-start;gap:14px;width:100%;min-height:48px;margin:0;padding:6px 2px;box-sizing:border-box;cursor:pointer;text-align:left;touch-action:manipulation}",
    "#app .ck-card .ck-line label.ck-hit,#app .ck-card .ck-compact label.ck-hit{flex:1;width:auto;min-width:0}",
    "#app .ck-card label.ck-hit input[type=checkbox]{flex:none;width:28px;height:28px;min-width:28px;min-height:28px;margin:1px 0 0;accent-color:#0d7a32}",
    "#app .ck-card label.ck-hit:focus-within{outline:3px solid #0c3d5c;outline-offset:2px;border-radius:10px}",
    "#app .ck-card .ck-copy{display:flex;flex-direction:column;align-items:flex-start;gap:2px;flex:1;min-width:0}",
    "#app .ck-card .ck-label,#app .ck-card .ck-compact-label{display:block;font-weight:650;font-size:17px;line-height:1.45;text-align:left;color:#1c2430;overflow-wrap:anywhere;word-break:break-word;white-space:normal}",
    "#app .ck-card .ck-label small,#app .ck-card .ck-compact small{display:block;font-weight:550;color:#3e4a59;font-size:15px;line-height:1.4;white-space:normal}",
    "#app .ck-card .ck-done .ck-label,#app .ck-card .ck-compact .ck-compact-label{font-weight:600}",
    "#app .ck-card .ck-collapse,#app .ck-card .ck-details{flex:none;margin:8px 0 0 auto;border:0;background:transparent;color:#0c3d5c;font:inherit;font-size:15px;font-weight:750;cursor:pointer;padding:8px;min-height:44px}",
    "#app .ck-card .ck-extra{display:flex;flex-direction:column;gap:8px;width:100%;padding:0 0 6px 42px;box-sizing:border-box}",
    "#app .ck-card .ck-in,#app .ck-card .ck-note,#app .ck-card .ck-photo,#app .ck-card .ck-saved,#app .ck-card .prev{width:100%;max-width:none;margin-left:0;box-sizing:border-box}",
    "#app .ck-card .ck-in{display:flex;flex-wrap:wrap;align-items:center;gap:8px}",
    "#app .ck-card .ck-in input{flex:1 1 140px;width:100%;max-width:none;min-width:0;box-sizing:border-box;font-size:17px}",
    "#app .ck-card .ck-in .btn2{flex:none}",
    "#app .ck-card .ck-note{min-height:72px;font-size:17px}",
    "#app .ck-card .ck-photo{margin-top:0}",
    "#app .ck-card .prev{max-width:160px;height:auto}",
    "#app .ck-card .ck-flag{color:#9a3412;font-weight:800}",
    "#app .ck-card .ck-ok{color:#166534;font-weight:800}",
    "#app .ck-card .ck-saved{color:#3e4a59;font-weight:650;font-size:15px}",
    "#app .ck-card .ck-compact-main{flex:1;min-width:0;width:auto;display:flex;flex-direction:column;align-items:flex-start;gap:2px}",
    "#app .ck-card .ck-thumb{width:36px;height:36px;object-fit:cover;border-radius:6px;flex:none;margin-top:8px}",
    ".ck-celebrate{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;pointer-events:none;animation:ckFade 2.1s ease forwards}",
    ".ck-celebrate-card{background:#fff;border:1px solid #b7e4c7;border-radius:16px;box-shadow:0 10px 30px rgba(16,24,40,.12);padding:18px 22px;text-align:center;max-width:min(320px,calc(100% - 32px))}",
    ".ck-celebrate-mark{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:#e8f6ee;color:#0d7a32;font-size:32px;font-weight:800;animation:ckPop .45s ease}",
    ".ck-celebrate-card p{margin:8px 0 0;font-size:20px;font-weight:750;color:#1c2430;line-height:1.3}",
    ".ck-celebrate-card small{display:block;margin-top:4px;font-size:15px;color:#3e4a59}",
    ".ck-dot{position:absolute;width:8px;height:8px;border-radius:50%;animation:ckRise 1s ease forwards}",
    "@keyframes ckPop{0%{transform:scale(.7);opacity:0}40%{transform:scale(1.08);opacity:1}100%{transform:scale(1);opacity:1}}",
    "@keyframes ckRise{0%{transform:translateY(8px);opacity:0}20%{opacity:1}100%{transform:translateY(-46px);opacity:0}}",
    "@keyframes ckFade{0%{opacity:0}12%{opacity:1}70%{opacity:1}100%{opacity:0}}",
    "@media (prefers-reduced-motion:reduce){.ck-celebrate,.ck-celebrate-mark,.ck-dot{animation:none}}"
  ].join("\n");
  document.head.appendChild(css);
  try { if (typeof NOCOLS !== "undefined" && NOCOLS.indexOf("check") < 0) NOCOLS.push("check"); } catch (e) {}
})(typeof window !== "undefined" ? window : globalThis);
