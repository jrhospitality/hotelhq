/* Live photo proof for gated completions (work orders, PM tasks, and the
   shared picker used on inspections). Uploads go to the private
   portal-photos bucket as <hotel>/<entity>/<id>/<file> and are recorded
   in the photos table so the PHOTO_REQUIRED database gate can pass.
   GM and Above Property may close a work order with no after photo.
   A view-as preview uses the previewed role. Other completions stay gated. */
(function (root) {
  "use strict";

  var BUCKET = "portal-photos";
  var MAX_BYTES = 10 * 1024 * 1024;
  var ALLOWED = { "image/jpeg": 1, "image/jpg": 1, "image/png": 1, "image/webp": 1, "image/heic": 1, "image/heif": 1 };
  var DEFAULT_REQ = {
    "work_order:after": { entity_type: "work_order", step: "after", mode: "required", min_photos: 1, active: true, camera_only: true, label_en: "Work order – after (to close)", label_es: "Orden de trabajo – después (para cerrar)" },
    "pm_task:after": { entity_type: "pm_task", step: "after", mode: "required", min_photos: 1, active: true, camera_only: true, label_en: "PM completed", label_es: "PM completado" }
  };
  var DEPT = { work_order: "maintenance", pm_task: "maintenance", inspection: "housekeeping" };

  var reqs = [];
  var photos = [];
  var previews = {};
  var errors = {};
  var needed = {};
  var loadedHotel = "";
  var loading = null;
  var forceMobile = null;
  var actorOverride = null;
  var ROLE_ALIAS = {
    "JR Corporate": "Above Property",
    corporate: "Above Property",
    above_property: "Above Property",
    gm: "GM",
    GM: "GM"
  };

  function tx(en, es) {
    var lang = (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en";
    if (typeof t === "function") {
      var hit = t(en);
      if (hit && hit !== en) return hit;
    }
    return lang === "es" ? es : en;
  }

  function esc(s) {
    if (typeof escH === "function") return escH(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isMobile() {
    if (forceMobile != null) return !!forceMobile;
    if (typeof window === "undefined") return false;
    try {
      if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return true;
    } catch (e) {}
    var ua = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "";
    return /Android|iPhone|iPad|iPod/i.test(ua);
  }

  function captureAttr() {
    return isMobile() ? ' capture="environment"' : "";
  }

  function keyOf(entity, entityId, step) {
    return String(entity || "") + ":" + String(entityId || "") + ":" + String(step || "");
  }

  function localStoreKey() {
    var hotel = (typeof S !== "undefined" && S && S.hotel) ? S.hotel : "demo";
    return "jrphotos_live_" + hotel;
  }

  function readLocal() {
    if (typeof localStorage === "undefined") return {};
    try { return JSON.parse(localStorage.getItem(localStoreKey()) || "{}") || {}; } catch (e) { return {}; }
  }

  function writeLocal(obj) {
    if (typeof localStorage === "undefined") return;
    try { localStorage.setItem(localStoreKey(), JSON.stringify(obj)); } catch (e) {}
  }

  function hotelId() {
    return (typeof S !== "undefined" && S && S.hotel) ? S.hotel : "";
  }

  function roleKey(role) {
    var key = role == null ? "" : String(role).replace(/^\s+|\s+$/g, "");
    if (root.HHQ && root.HHQ.norm) {
      try {
        var named = root.HHQ.norm(key);
        if (named) key = named;
      } catch (e) {}
    }
    return ROLE_ALIAS[key] || key;
  }

  function actingRole() {
    if (actorOverride != null) return roleKey(actorOverride);
    try {
      if (root.HHQPreview && typeof root.HHQPreview.active === "function" && root.HHQPreview.active()) {
        var sub = root.HHQPreview.subject && root.HHQPreview.subject();
        if (sub && sub.role) return roleKey(sub.role);
      }
    } catch (e) {}
    try {
      if (typeof authRole === "function") {
        var live = authRole();
        if (live) return roleKey(live);
      }
    } catch (e2) {}
    return "";
  }

  function photoCloseExempt(role) {
    var key = role == null ? actingRole() : roleKey(role);
    return key === "GM" || key === "Above Property";
  }

  function remote() {
    return typeof useRemote === "function" && !!useRemote() && !!(root.sb || (typeof sb !== "undefined" && sb));
  }

  function client() {
    return root.sb || (typeof sb !== "undefined" ? sb : null);
  }

  function safeName(name) {
    var base = String(name || "photo.jpg").split(/[/\\]/).pop() || "photo.jpg";
    base = base.replace(/[^A-Za-z0-9._-]/g, "_");
    if (!/\.[A-Za-z0-9]+$/.test(base)) base += ".jpg";
    return base.slice(-80);
  }

  function storagePath(hotel, entity, entityId, fileName, now) {
    var ts = (now != null ? now : Date.now());
    return String(hotel) + "/" + String(entity) + "/" + String(entityId) + "/" + ts + "-" + safeName(fileName);
  }

  function requirement(entity, step, hotel) {
    var hid = hotel || hotelId();
    var i, r;
    for (i = 0; i < reqs.length; i++) {
      r = reqs[i];
      if (r && r.entity_type === entity && r.step === step && r.active !== false && (!r.hotel_id || r.hotel_id === hid)) return r;
    }
    return DEFAULT_REQ[entity + ":" + step] || null;
  }

  function minRequired(entity, step, hotel) {
    var r = requirement(entity, step, hotel);
    if (!r || r.active === false) return 0;
    if (r.mode === "required") return Math.max(1, Number(r.min_photos) || 1);
    return 0;
  }

  function listed(entity, entityId, step) {
    var k = keyOf(entity, entityId, step);
    var have = photos.filter(function (p) {
      return p.entity_type === entity && String(p.entity_id) === String(entityId) && (p.step === step || step === "*");
    });
    var extra = previews[k] ? [previews[k]] : [];
    var loc = (readLocal()[k] || []).map(function (p) { return p; });
    if (typeof photosFor === "function" && entity === "work_order" && step === "after") {
      loc = loc.concat(photosFor("wo_after_" + entityId) || []);
    }
    return have.concat(extra, loc);
  }

  function countHave(entity, entityId, step) {
    var seen = {};
    return listed(entity, entityId, step).filter(function (p) {
      var id = p.id || p.storage_path || p.u;
      if (!id || seen[id]) return false;
      seen[id] = 1;
      return true;
    }).length;
  }

  function hasRequired(entity, entityId, step, hotel) {
    var need = minRequired(entity, step, hotel);
    if (need <= 0) return true;
    return countHave(entity, entityId, step) >= need;
  }

  function mimeOk(file) {
    if (!file) return false;
    var typ = String(file.type || "").toLowerCase();
    if (ALLOWED[typ]) return true;
    var name = String(file.name || "").toLowerCase();
    return /\.(jpe?g|png|webp|heic|heif)$/.test(name);
  }

  function errorText(code, lang) {
    var es = (lang || ((typeof LANG !== "undefined" && LANG === "es") ? "es" : "en")) === "es";
    var map = {
      missing: es ? "Agrega una foto para continuar." : "Add a photo to continue.",
      wo_after: es ? "Agrega una foto de después para cerrar esta orden." : "Add an after photo to close this work order.",
      pm_after: es ? "Agrega una foto para marcar este PM como listo." : "Add a photo to mark this PM done.",
      type: es ? "Elige una foto (JPEG, PNG o similar)." : "Choose a photo (JPEG, PNG, or similar).",
      size: es ? "Esa foto es demasiado grande (máximo 10 MB)." : "That photo is too large (max 10 MB).",
      permission: es ? "No tienes permiso para guardar esta foto." : "You do not have permission to save this photo.",
      upload: es ? "La foto no se subió. Inténtalo de nuevo." : "The photo did not upload. Try again.",
      record: es ? "La foto se subió, pero no quedó registrada. Inténtalo de nuevo." : "The photo uploaded, but it was not recorded. Try again."
    };
    return map[code] || map.upload;
  }

  function classifyError(err) {
    var msg = String((err && (err.message || err.error_description || err)) || "").toLowerCase();
    var status = err && (err.statusCode || err.status);
    if (status === 401 || status === 403 || /permission|not allowed|row-level|rls|unauthorized|forbidden/.test(msg)) return "permission";
    if (/too large|maximum|payload|entity too large|file size/.test(msg)) return "size";
    if (/mime|not a valid|invalid type|image/.test(msg) && /type|mime/.test(msg)) return "type";
    return "upload";
  }

  function setError(entity, entityId, step, code, raw) {
    var k = keyOf(entity, entityId, step);
    errors[k] = { code: code || "upload", raw: raw || "", text: errorText(code) };
    return errors[k];
  }

  function clearError(entity, entityId, step) {
    delete errors[keyOf(entity, entityId, step)];
  }

  function markNeeded(entity, entityId, step) {
    needed[keyOf(entity, entityId, step)] = true;
    if (!hasRequired(entity, entityId, step)) setError(entity, entityId, step, entity === "pm_task" ? "pm_after" : entity === "work_order" ? "wo_after" : "missing");
  }

  function currentUserId() {
    var c = client();
    try {
      if (c && c.auth && c.auth.getSession) {
        /* session is already on sbSession in the app when useRemote() is true */
      }
    } catch (e) {}
    if (typeof sbSession !== "undefined" && sbSession && sbSession.user && sbSession.user.id) return sbSession.user.id;
    var u = typeof meUser === "function" ? meUser() : null;
    return (u && (u.user_id || u.id)) || null;
  }

  function saveLocalPhoto(entity, entityId, step, dataUrl, fileName) {
    var k = keyOf(entity, entityId, step);
    var store = readLocal();
    store[k] = store[k] || [];
    store[k].push({ u: dataUrl, at: new Date().toISOString(), name: fileName || "", by: currentUserId() || "" });
    writeLocal(store);
    if (typeof photosFor === "function" && entity === "work_order" && step === "after" && typeof photoTake !== "function") {
      /* photosFor is the demo store; we also write the live local store. */
    }
    return store[k][store[k].length - 1];
  }

  function previewFile(file, cb) {
    if (!file || typeof FileReader === "undefined") { if (cb) cb(""); return; }
    var r = new FileReader();
    r.onload = function () { if (cb) cb(String(r.result || "")); };
    r.onerror = function () { if (cb) cb(""); };
    r.readAsDataURL(file);
  }

  function validateFile(file) {
    if (!file) return "missing";
    if (!mimeOk(file)) return "type";
    if (file.size && file.size > MAX_BYTES) return "size";
    return "";
  }

  async function uploadFile(file, opts) {
    opts = opts || {};
    var entity = opts.entity;
    var entityId = opts.entityId;
    var step = opts.step || "after";
    var hotel = opts.hotel || hotelId();
    var check = validateFile(file);
    if (check) {
      var ev = setError(entity, entityId, step, check);
      return { ok: false, error: ev.text, code: check };
    }
    clearError(entity, entityId, step);
    var path = storagePath(hotel, entity, entityId, file.name, opts.now);
    var source = opts.captureSource || (isMobile() ? "camera" : "library");
    if (source !== "camera" && source !== "library") source = "library";

    if (!remote()) {
      return new Promise(function (resolve) {
        previewFile(file, function (url) {
          if (!url) {
            var ev2 = setError(entity, entityId, step, "upload");
            resolve({ ok: false, error: ev2.text, code: "upload" });
            return;
          }
          var row = saveLocalPhoto(entity, entityId, step, url, file.name);
          previews[keyOf(entity, entityId, step)] = { u: url, pending: false };
          if (entity === "work_order" && step === "after" && typeof localStorage !== "undefined") {
            try {
              var demoKey = "wo_after_" + entityId;
              var raw = {};
              try { raw = JSON.parse(localStorage.getItem("jrphotos_" + hotel) || "{}") || {}; } catch (e) { raw = {}; }
              raw[demoKey] = (raw[demoKey] || []).concat([{ u: url, at: new Date().toISOString(), by: currentUserId() || "", fresh: true }]);
              try { localStorage.setItem("jrphotos_" + hotel, JSON.stringify(raw)); } catch (e2) {}
            } catch (e3) {}
          }
          resolve({ ok: true, path: path, url: url, local: true, row: row });
        });
      });
    }

    var c = client();
    var uid = currentUserId();
    if (!c || !hotel || !entityId || !uid) {
      var ev3 = setError(entity, entityId, step, "upload");
      return { ok: false, error: ev3.text, code: "upload" };
    }
    try {
      var up = await c.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "image/jpeg",
        upsert: false
      });
      if (up.error) {
        var code = classifyError(up.error);
        var ev4 = setError(entity, entityId, step, code, up.error.message || up.error);
        return { ok: false, error: ev4.text, code: code, raw: up.error };
      }
      var body = {
        hotel_id: hotel,
        department: opts.department || DEPT[entity] || "maintenance",
        entity_type: entity,
        entity_id: String(entityId),
        step: step,
        storage_path: path,
        uploaded_by: uid,
        captured_at: new Date().toISOString(),
        capture_source: source,
        room_number: opts.room ? String(opts.room) : null
      };
      var ins = await c.from("photos").insert(body).select().single();
      if (ins.error) {
        var ev5 = setError(entity, entityId, step, "record", ins.error.message || ins.error);
        return { ok: false, error: ev5.text, code: "record", raw: ins.error, path: path };
      }
      var url = "";
      try {
        var signed = await c.storage.from(BUCKET).createSignedUrl(path, 3600);
        if (signed.data && signed.data.signedUrl) url = signed.data.signedUrl;
      } catch (e) {}
      var row = ins.data || body;
      row.url = url;
      photos.push(row);
      previews[keyOf(entity, entityId, step)] = { u: url, pending: false };
      return { ok: true, path: path, url: url, row: row };
    } catch (err) {
      var code2 = classifyError(err);
      var ev6 = setError(entity, entityId, step, code2, err && err.message);
      return { ok: false, error: ev6.text, code: code2, raw: err };
    }
  }

  async function signRows(rows) {
    var c = client();
    if (!remote() || !c) return false;
    var pending = (rows || []).filter(function (row) { return row && row.storage_path && !row.url; });
    if (!pending.length) return false;
    var changed = false;
    var i = 0;
    while (i < pending.length) {
      var batch = pending.slice(i, i + 50);
      i += batch.length;
      try {
        var signed = await c.storage.from(BUCKET).createSignedUrls(batch.map(function (row) { return row.storage_path; }), 3600);
        var urls = (signed && signed.data) || [];
        urls.forEach(function (item, n) {
          if (item && item.signedUrl && batch[n]) {
            batch[n].url = item.signedUrl;
            changed = true;
          }
        });
      } catch (e) {}
    }
    return changed;
  }

  async function signMissing(entity, ids) {
    var want = null;
    if (ids) {
      want = {};
      ids.forEach(function (id) { if (id != null && id !== "") want[String(id)] = true; });
    }
    return signRows(photos.filter(function (row) {
      if (!row || row.url || !row.storage_path) return false;
      if (entity && row.entity_type !== entity) return false;
      if (want && !want[String(row.entity_id)]) return false;
      return true;
    }));
  }

  async function loadForHotel(hotel) {
    hotel = hotel || hotelId();
    var c = client();
    if (!remote() || !c || !hotel) return { ok: false };
    if (loading && loadedHotel === hotel) return loading;
    loadedHotel = hotel;
    loading = Promise.all([
      c.from("photo_requirements").select("hotel_id,entity_type,step,mode,min_photos,spot_rate,camera_only,active,label_en,label_es").eq("hotel_id", hotel),
      c.from("photos").select("id,hotel_id,department,entity_type,entity_id,step,storage_path,room_number,captured_at,capture_source").eq("hotel_id", hotel)
    ]).then(async function (parts) {
      var r = parts[0], p = parts[1];
      if (!r.error && Array.isArray(r.data)) reqs = r.data;
      if (!p.error && Array.isArray(p.data)) {
        photos = p.data;
        await signRows(photos.filter(function (row) { return row && row.entity_type !== "work_order"; }));
      }
      return { ok: true };
    }).catch(function () { return { ok: false }; }).then(function (res) {
      loading = null;
      return res;
    });
    return loading;
  }

  function thumbsOf(entity, entityId, step) {
    return listed(entity, entityId, step).map(function (p) {
      return p.url || p.u || p.src || "";
    }).filter(Boolean);
  }

  function slotHtml(opts) {
    opts = opts || {};
    var entity = opts.entity;
    var entityId = opts.entityId;
    var step = opts.step || "after";
    var k = keyOf(entity, entityId, step);
    var hotelNeeds = minRequired(entity, step) > 0 || !!opts.required;
    var optional = !!opts.optional;
    var need = hotelNeeds && !optional;
    var have = thumbsOf(entity, entityId, step);
    var err = errors[k];
    var want = needed[k];
    var inputId = "hhq-ph-" + String(entity || "").replace(/[^A-Za-z0-9_-]/g, "") + "-" + String(entityId || "").replace(/[^A-Za-z0-9_-]/g, "") + "-" + String(step || "").replace(/[^A-Za-z0-9_-]/g, "");
    var label = have.length ? tx("Change photo", "Cambiar foto") : tx("Add photo", "Agregar foto");
    if (optional && !have.length) label = tx("Photo (optional)", "Foto (opcional)");
    var hint = isMobile()
      ? tx("Take a photo or choose one", "Toma una foto o elige una")
      : tx("Choose a photo", "Elige una foto");
    if (need) hint = tx("Photo required", "Foto requerida") + " · " + hint;
    else if (optional && have.length) hint = tx("Photo (optional)", "Foto (opcional)") + " · " + hint;
    var thumbs = have.map(function (src) {
      return '<img class="prev hhq-photo-thumb" alt="" src="' + esc(src) + '">';
    }).join("");
    var errHtml = "";
    if (err && (want || err.code !== "wo_after" && err.code !== "pm_after" && err.code !== "missing")) {
      errHtml = '<p class="bad hhq-photo-err">' + esc(err.text) + "</p>";
    } else if (want && !have.length && !optional) {
      errHtml = '<p class="bad hhq-photo-err">' + esc((err && err.text) || errorText(entity === "pm_task" ? "pm_after" : entity === "work_order" ? "wo_after" : "missing")) + "</p>";
    }
    var room = opts.room != null ? String(opts.room) : "";
    var dept = opts.department || DEPT[entity] || "";
    return '<div class="hhq-photo-proof"' + (optional ? ' data-optional="1"' : "") + ' data-entity="' + esc(entity) + '" data-entity-id="' + esc(entityId) + '" data-step="' + esc(step) + '" data-room="' + esc(room) + '" data-dept="' + esc(dept) + '">' +
      thumbs +
      errHtml +
      '<label class="photo-pick" for="' + esc(inputId) + '"><span class="pp-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></span><span class="pp-tx"><b>' + esc(label) + "</b><small>" + esc(hint) + "</small></span>" +
      '<input type="file" id="' + esc(inputId) + '" accept="image/*"' + captureAttr() + ' onchange="HHQPhotos.onPick(this)"></label></div>';
  }

  function woAfterHtml(w) {
    if (!w) return "";
    var hotelNeeds = minRequired("work_order", "after") > 0;
    var exempt = hotelNeeds && photoCloseExempt();
    return slotHtml({
      entity: "work_order",
      entityId: w.sb_id || w.id,
      step: "after",
      room: w.room,
      department: "maintenance",
      required: hotelNeeds && !exempt,
      optional: exempt
    });
  }

  function pmAfterHtml(task) {
    if (!task) return "";
    return slotHtml({
      entity: "pm_task",
      entityId: task.sb_id || task.id,
      step: "after",
      room: task.room || task.asset,
      department: "maintenance",
      required: minRequired("pm_task", "after") > 0
    });
  }

  function canCloseWorkOrder(w) {
    if (!w) return false;
    if (photoCloseExempt()) return true;
    return hasRequired("work_order", w.sb_id || w.id, "after");
  }

  function canCompletePm(task) {
    if (!task) return false;
    return hasRequired("pm_task", task.sb_id || task.id, "after");
  }

  async function onPick(input) {
    var wrap = input && input.closest ? input.closest(".hhq-photo-proof") : null;
    if (!wrap) return { ok: false };
    var entity = wrap.getAttribute("data-entity");
    var entityId = wrap.getAttribute("data-entity-id");
    var step = wrap.getAttribute("data-step") || "after";
    var file = input.files && input.files[0];
    var check = validateFile(file);
    if (check) {
      setError(entity, entityId, step, check);
      if (typeof render === "function") render();
      return { ok: false, code: check, error: errorText(check) };
    }
    var k = keyOf(entity, entityId, step);
    previewFile(file, function (url) {
      if (url) previews[k] = { u: url, pending: true };
      if (typeof render === "function") render();
    });
    var res = await uploadFile(file, {
      entity: entity,
      entityId: entityId,
      step: step,
      room: wrap.getAttribute("data-room") || "",
      department: wrap.getAttribute("data-dept") || DEPT[entity],
      captureSource: isMobile() ? "camera" : "library"
    });
    if (res && res.ok && !res.local && entity === "work_order" && res.row && res.row.uploaded_at && !res.row.stale && root.HHQWoDates && HHQWoDates.rememberPhoto && typeof D === "function") {
      var bag = D();
      var wo = bag && (bag.wo || []).find(function (row) { return String(row.sb_id || row.id) === String(entityId); });
      if (wo) HHQWoDates.rememberPhoto(wo, res.row.uploaded_at);
    }
    if (typeof render === "function") render();
    return res;
  }

  function installI18n() {
    if (typeof I18N === "undefined" || !I18N.es) return;
    Object.assign(I18N.es, {
      "Add photo": "Agregar foto",
      "Change photo": "Cambiar foto",
      "Photo required": "Foto requerida",
      "Photo (optional)": "Foto (opcional)",
      "Take a photo or choose one": "Toma una foto o elige una",
      "Choose a photo": "Elige una foto",
      "Add an after photo to close this work order": "Agrega una foto de después para cerrar esta orden",
      "Add a photo to mark this PM done.": "Agrega una foto para marcar este PM como listo.",
      "The photo did not upload. Try again.": "La foto no se subió. Inténtalo de nuevo.",
      "The photo uploaded, but it was not recorded. Try again.": "La foto se subió, pero no quedó registrada. Inténtalo de nuevo.",
      "You do not have permission to save this photo.": "No tienes permiso para guardar esta foto.",
      "Choose a photo (JPEG, PNG, or similar).": "Elige una foto (JPEG, PNG o similar).",
      "That photo is too large (max 10 MB).": "Esa foto es demasiado grande (máximo 10 MB)."
    });
  }

  var api = {
    BUCKET: BUCKET,
    MAX_BYTES: MAX_BYTES,
    isMobile: isMobile,
    captureAttr: captureAttr,
    storagePath: storagePath,
    safeName: safeName,
    requirement: requirement,
    minRequired: minRequired,
    hasRequired: hasRequired,
    roleKey: roleKey,
    actingRole: actingRole,
    photoCloseExempt: photoCloseExempt,
    setActorRole: function (role) { actorOverride = role == null ? null : String(role); },
    countHave: countHave,
    errorText: errorText,
    classifyError: classifyError,
    validateFile: validateFile,
    markNeeded: markNeeded,
    clearError: clearError,
    slotHtml: slotHtml,
    woAfterHtml: woAfterHtml,
    pmAfterHtml: pmAfterHtml,
    canCloseWorkOrder: canCloseWorkOrder,
    canCompletePm: canCompletePm,
    upload: uploadFile,
    onPick: onPick,
    loadForHotel: loadForHotel,
    signMissing: signMissing,
    listed: listed,
    thumbsOf: thumbsOf,
    setRequirements: function (rows) { reqs = Array.isArray(rows) ? rows.slice() : []; },
    setPhotos: function (rows) { photos = Array.isArray(rows) ? rows.slice() : []; },
    setMobile: function (v) { forceMobile = (v == null) ? null : !!v; },
    reset: function () {
      reqs = [];
      photos = [];
      previews = {};
      errors = {};
      needed = {};
      loadedHotel = "";
      loading = null;
      forceMobile = null;
      actorOverride = null;
    },
    _state: function () {
      return { reqs: reqs, photos: photos, previews: previews, errors: errors, needed: needed };
    }
  };

  root.HHQPhotos = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  installI18n();
})(typeof window !== "undefined" ? window : globalThis);
