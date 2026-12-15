/* Optional mobile phone and email.
   The one-time prompt can be saved, skipped, or reminded tomorrow.
   Demo mode keeps the rows on this device and does not call Supabase.
   Managers see and edit contact for staff at a hotel they manage. */
(function (root) {
  "use strict";

  var DAY = 24 * 60 * 60 * 1000;
  var KEY = "jrportal_contact";
  var memory = {};
  var live = {};
  var ready = false;
  var loading = false;
  var forced = false;
  var targetId = "";
  var draftPhone = "";
  var draftEmail = "";
  var note = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function lang() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function L(en, es) { return lang() === "es" ? es : en; }
  function cleanEmail(value) {
    var email = String(value == null ? "" : value).trim().toLowerCase();
    if (!email) return { ok: true, value: "" };
    if (email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, value: "" };
    if (email.slice(-("@staff.jrhospitality.local".length)) === "@staff.jrhospitality.local") return { ok: false, value: "" };
    return { ok: true, value: email };
  }
  function cleanPhone(value) {
    var phone = String(value == null ? "" : value).trim().replace(/[\s().-]/g, "");
    if (!phone) return { ok: true, value: "" };
    if (!/^\+?[0-9]{10,15}$/.test(phone)) return { ok: false, value: "" };
    return { ok: true, value: phone };
  }
  function promptDue(row, now) {
    var at = typeof now === "number" ? now : Date.now();
    if (!row || !row.promptDoneAt) {
      if (row && row.remindAfter && new Date(row.remindAfter).getTime() > at) return false;
      return true;
    }
    return false;
  }
  function bag() {
    if (typeof localStorage === "undefined") return memory;
    try {
      var parsed = JSON.parse(localStorage.getItem(KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) { return {}; }
  }
  function saveBag(next) {
    memory = next;
    if (typeof localStorage === "undefined") return;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {}
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && !!useRemote() && root.sb; } catch (e) { return false; }
  }
  function selfUser() {
    try {
      if (root.HHQPreview && HHQPreview.active && HHQPreview.active() && HHQPreview.viewer) return HHQPreview.viewer();
    } catch (e) {}
    try { return typeof meUser === "function" ? meUser() : null; } catch (e2) { return null; }
  }
  function selfId() {
    var u = selfUser();
    return u ? String(u.user_id || u.id || "") : "";
  }
  function mapRow(r) {
    if (!r) return null;
    return {
      email: r.email || "",
      phone: r.phone || "",
      promptDoneAt: r.prompt_done_at || r.promptDoneAt || "",
      remindAfter: r.remind_after || r.remindAfter || ""
    };
  }
  function get(id) {
    var key = String(id || "");
    if (!key) return null;
    if (remoteOn()) return live[key] || null;
    return mapRow(bag()[key] || null);
  }
  function putLocal(id, row) {
    var all = bag();
    all[String(id)] = {
      email: row.email || "",
      phone: row.phone || "",
      promptDoneAt: row.promptDoneAt || "",
      remindAfter: row.remindAfter || ""
    };
    saveBag(all);
  }
  function previewOn() {
    try { return !!(root.HHQPreview && HHQPreview.active && HHQPreview.active()); } catch (e) { return false; }
  }
  function canSee(actor, target) {
    if (!actor || !target) return false;
    var actorId = String(actor.user_id || actor.id || "");
    var targetId = String(target.user_id || target.id || "");
    if (actorId && targetId && actorId === targetId) return true;
    if (actor.role === "Above Property" || actor.role === "JR Corporate") return true;
    if (actor.role !== "GM" && actor.role !== "AGM") return false;
    if (!actor.hotel || !target.hotel || actor.hotel !== target.hotel) return false;
    return true;
  }
  function canEdit(actor, target) {
    if (previewOn()) return false;
    return canSee(actor, target);
  }
  function findUser(id) {
    var want = String(id || "");
    var list = [];
    try { list = (typeof USERS !== "undefined" && USERS) || []; } catch (e) { list = []; }
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (u && (u.id === want || u.user_id === want)) return u;
    }
    if (want && want === selfId()) return selfUser();
    return null;
  }
  function ensure() {
    if (!remoteOn()) { ready = true; return; }
    if (ready || loading || !root.sb.from) return;
    loading = true;
    root.sb.from("staff_contacts").select("user_id,email,phone,prompt_done_at,remind_after").limit(500).then(function (res) {
      loading = false;
      ready = true;
      live = {};
      if (res && !res.error) {
        (res.data || []).forEach(function (row) {
          if (row && row.user_id) live[String(row.user_id)] = mapRow(row);
        });
      }
      if (typeof render === "function") render();
    }, function () {
      loading = false;
      ready = true;
    });
  }
  function due() {
    var u = selfUser();
    if (!u || u.pin_reset_required) return false;
    if (previewOn()) return false;
    try { if (document.getElementById("welcome")) return false; } catch (e) {}
    if (remoteOn() && !ready) return false;
    return promptDue(get(selfId()), Date.now());
  }
  function close() {
    forced = false;
    targetId = "";
    note = "";
    draftPhone = "";
    draftEmail = "";
    try {
      var el = document.getElementById("contactPrompt");
      if (el) el.remove();
      if (!document.getElementById("welcome")) document.body.style.overflow = "";
    } catch (e) {}
  }
  function readDraft() {
    try {
      var phone = document.getElementById("contactPhone");
      var email = document.getElementById("contactEmail");
      if (phone) draftPhone = phone.value;
      if (email) draftEmail = email.value;
    } catch (e) {}
  }
  function paint() {
    if (typeof document === "undefined") return;
    readDraft();
    var id = targetId || selfId();
    var row = get(id) || { email: "", phone: "" };
    var phoneVal = draftPhone || row.phone || "";
    var emailVal = draftEmail || row.email || "";
    var who = findUser(id);
    var self = id && id === selfId();
    var title = self
      ? L("How can we reach you?", "¿Cómo te contactamos?")
      : L("Phone and email", "Teléfono y correo");
    var lead = self
      ? L("Phone and email are optional. You can skip this.", "El teléfono y el correo son opcionales. Puedes omitir esto.")
      : (who && who.name ? who.name : "");
    var extra = forced
      ? "<button type=\"button\" class=\"btn2\" onclick=\"HHQContact.close()\">" + esc(L("Close", "Cerrar")) + "</button>"
      : "<button type=\"button\" class=\"btn2\" onclick=\"HHQContact.skip()\">" + esc(L("Skip", "Omitir")) + "</button>" +
        "<button type=\"button\" class=\"btn2\" onclick=\"HHQContact.later()\">" + esc(L("Remind me later", "Recordarme después")) + "</button>";
    var html = "<div class=\"cp-in\" role=\"document\"><button type=\"button\" class=\"cp-lang\" onclick=\"HHQContact.toggleLang()\">" +
      (lang() === "es" ? "EN" : "ES") + "</button><h2 id=\"cpTitle\">" + esc(title) + "</h2><p>" + esc(lead) + "</p>" +
      "<label class=\"login-lab\" for=\"contactPhone\">" + esc(L("Mobile phone", "Teléfono móvil")) + "</label>" +
      "<input id=\"contactPhone\" inputmode=\"tel\" autocomplete=\"tel\" maxlength=\"40\" value=\"" + esc(phoneVal) + "\">" +
      "<label class=\"login-lab\" for=\"contactEmail\">" + esc(L("Email", "Correo")) + "</label>" +
      "<input id=\"contactEmail\" inputmode=\"email\" autocomplete=\"email\" maxlength=\"120\" value=\"" + esc(emailVal) + "\">" +
      "<div class=\"cp-actions\"><button type=\"button\" class=\"btn\" onclick=\"HHQContact.save()\">" + esc(L("Save", "Guardar")) + "</button>" +
      extra + "</div>" + (note ? "<p class=\"bad\" role=\"alert\">" + esc(note) + "</p>" : "") + "</div>";
    var el = document.getElementById("contactPrompt");
    if (!el) {
      el = document.createElement("div");
      el.id = "contactPrompt";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "cpTitle");
      document.body.appendChild(el);
      document.body.style.overflow = "hidden";
    }
    el.setAttribute("data-lang", lang());
    el.innerHTML = html;
  }
  function sync() {
    if (typeof document === "undefined") return;
    ensure();
    if (forced) {
      var el = document.getElementById("contactPrompt");
      if (!el || el.getAttribute("data-lang") !== lang()) paint();
      return;
    }
    if (!due()) { close(); return; }
    targetId = selfId();
    var open = document.getElementById("contactPrompt");
    if (open && open.getAttribute("data-lang") === lang()) return;
    paint();
  }
  function open(id) {
    var who = id ? findUser(id) : selfUser();
    if (!who || !canEdit(selfUser(), who)) return;
    forced = true;
    targetId = String(who.user_id || who.id || "");
    draftPhone = "";
    draftEmail = "";
    note = "";
    paint();
  }
  function invalidMessage(email, phone) {
    if (!email.ok) return L("That email is not valid.", "Ese correo no es válido.");
    if (!phone.ok) return L("That phone number is not valid.", "Ese teléfono no es válido.");
    return "";
  }
  function afterWrite(id, row, ok) {
    if (!ok) {
      note = L("Could not save the contact.", "No se pudo guardar el contacto.");
      paint();
      return;
    }
    if (remoteOn()) live[String(id)] = row;
    else putLocal(id, row);
    note = "";
    draftPhone = "";
    draftEmail = "";
    close();
    if (typeof render === "function") render();
  }
  function save() {
    readDraft();
    var id = targetId || selfId();
    var who = findUser(id);
    if (!who || !canEdit(selfUser(), who)) return;
    var email = cleanEmail(draftEmail);
    var phone = cleanPhone(draftPhone);
    var bad = invalidMessage(email, phone);
    if (bad) { note = bad; paint(); return; }
    var row = {
      email: email.value,
      phone: phone.value,
      promptDoneAt: new Date().toISOString(),
      remindAfter: ""
    };
    if (!remoteOn()) { afterWrite(id, row, true); return; }
    root.sb.rpc("save_staff_contact", {
      p_user: who.user_id || who.id,
      p_email: email.value || null,
      p_phone: phone.value || null
    }).then(function (res) {
      afterWrite(id, row, res && !res.error);
    }, function () { afterWrite(id, row, false); });
  }
  function skip() {
    var id = selfId();
    if (!id || previewOn()) return;
    var prev = get(id) || { email: "", phone: "" };
    var row = { email: prev.email || "", phone: prev.phone || "", promptDoneAt: new Date().toISOString(), remindAfter: "" };
    if (!remoteOn()) { afterWrite(id, row, true); return; }
    root.sb.rpc("skip_staff_contact_prompt").then(function (res) {
      afterWrite(id, row, res && !res.error);
    }, function () { afterWrite(id, row, false); });
  }
  function later() {
    var id = selfId();
    if (!id || previewOn()) return;
    var prev = get(id) || { email: "", phone: "" };
    var row = {
      email: prev.email || "",
      phone: prev.phone || "",
      promptDoneAt: "",
      remindAfter: new Date(Date.now() + DAY).toISOString()
    };
    if (!remoteOn()) { afterWrite(id, row, true); return; }
    root.sb.rpc("remind_staff_contact_later").then(function (res) {
      afterWrite(id, row, res && !res.error);
    }, function () { afterWrite(id, row, false); });
  }
  function toggleLang() {
    readDraft();
    if (typeof setLang === "function") setLang(lang() === "es" ? "en" : "es");
    else paint();
  }
  function summary(id) {
    var row = get(id);
    if (!row || (!row.phone && !row.email)) return L("No phone or email yet.", "Todavía no hay teléfono ni correo.");
    var bits = [];
    if (row.phone) bits.push(row.phone);
    if (row.email) bits.push(row.email);
    return bits.join(" · ");
  }
  function profileHtml(user) {
    var actor = null;
    try { actor = typeof meUser === "function" ? meUser() : null; } catch (e) { actor = null; }
    if (!canSee(actor, user)) return "";
    var id = String(user.user_id || user.id || "");
    var button = canEdit(actor, user)
      ? "<button type=\"button\" class=\"btn2\" onclick='HHQContact.open(" + JSON.stringify(id) + ")'>" + esc(L("Edit", "Editar")) + "</button>"
      : "";
    return "<div class=\"raw\"><p><b>" + esc(L("Phone and email", "Teléfono y correo")) + "</b><br>" + esc(summary(id)) + "</p>" + button + "</div>";
  }
  function homeCard() {
    var u = selfUser();
    if (!u) return "";
    var id = String(u.user_id || u.id || "");
    var button = canEdit(u, u)
      ? "<button type=\"button\" class=\"btn2\" onclick=\"HHQContact.open('')\">" + esc(L("Edit", "Editar")) + "</button>"
      : "";
    return "<div class=\"card raw\" id=\"myContact\"><h3>" + esc(L("Your phone and email", "Tu teléfono y correo")) + "</h3><p>" +
      esc(summary(id)) + "</p>" + button + "</div>";
  }
  function resetDemo() {
    memory = {};
    live = {};
    ready = false;
    loading = false;
    try { if (typeof localStorage !== "undefined") localStorage.removeItem(KEY); } catch (e) {}
    close();
  }

  var api = {
    cleanEmail: cleanEmail,
    cleanPhone: cleanPhone,
    promptDue: promptDue,
    canSee: canSee,
    canEdit: canEdit,
    get: get,
    summary: summary,
    profileHtml: profileHtml,
    homeCard: homeCard,
    open: open,
    close: close,
    save: save,
    skip: skip,
    later: later,
    sync: sync,
    toggleLang: toggleLang,
    resetDemo: resetDemo,
    DAY: DAY
  };
  root.HHQContact = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var css = document.createElement("style");
  css.textContent = "#contactPrompt{position:fixed;inset:0;z-index:80;background:rgba(20,28,43,.46);display:flex;align-items:flex-end;justify-content:center;padding:16px}#contactPrompt .cp-in{background:#fff;color:#1d2433;width:min(440px,100%);border-radius:16px;padding:16px;box-shadow:0 12px 40px rgba(16,24,40,.18)}#contactPrompt h2{margin:0 0 6px;font-size:22px}#contactPrompt input{width:100%;min-height:44px;margin:0 0 8px}#contactPrompt .cp-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}#contactPrompt .cp-actions .btn,#contactPrompt .cp-actions .btn2{min-height:44px}#contactPrompt .cp-lang{float:right;min-height:36px;border:1px solid #d5dbe3;border-radius:8px;background:#fff;font-weight:750}@media(min-width:720px){#contactPrompt{align-items:center}}";
  document.head.appendChild(css);

  if (typeof V !== "undefined" && V.home) {
    var prev = V.home;
    V.home = function () { return homeCard() + prev.apply(this, arguments); };
  }
})(typeof window !== "undefined" ? window : globalThis);
