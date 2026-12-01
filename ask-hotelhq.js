/* Ask HotelHQ. The button and the sheet stay as they are.
   Every answer starts as a quote from help-guides.js on this device.
   Live mode may ask the ask-hotelhq function for a shorter quote from those
   same guides. Demo mode does not call out. If that call is missing, fails,
   has no server secret, or times out, the on-device quote stays.
   No model secret belongs in this file. */
(function (root) {
  "use strict";

  function L(en, es) {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? es : en; } catch (e) { return en; }
  }
  function roleNow() {
    try { return (typeof authRole === "function" && authRole()) || (typeof S !== "undefined" && S.role) || ""; }
    catch (e) { return ""; }
  }
  function uiLang() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function guides() { return root.HelpGuides; }

  var askTicket = 0;
  var remoteOff = false;
  var GLUE = "a i how what where when can does do did the and for you your with this that from are was have has not any all why which will after before into about but my open tap set use como que donde para una uno los las con por del esta este eso sus tus mis hay mas muy pero porque cuando cual cuales puedo";
  var ROLE_OK = {
    "Front Desk": 1, Housekeeper: 1, "Laundry Attendant": 1, Housekeeping: 1, Maintenance: 1,
    GM: 1, AGM: 1, "House Person": 1, "Breakfast Attendant": 1, "Shuttle Driver": 1,
    "Night Audit": 1, "Above Property": 1, "JR Corporate": 1
  };

  function foldWord(value) {
    return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function revenueKey(role) {
    var key = role == null ? "" : String(role);
    if (key === "gm" || key === "GM") return "GM";
    if (key === "agm" || key === "AGM") return "AGM";
    if (key === "above_property" || key === "corporate" || key === "JR Corporate" || key === "Above Property") return "Above Property";
    return key;
  }
  function maySeeRevenue(role) {
    var key = revenueKey(role);
    try {
      if (root.HHQ && root.HHQ.can) return !!root.HHQ.can(key, "revenue.see");
    } catch (e) {}
    return key === "GM" || key === "AGM" || key === "Above Property";
  }
  function asksForPropertyRevenue(question) {
    return /room revenue|total revenue|mtd revenue|ytd revenue|revenue mtd|revenue ytd|budget vs|versus budget|adr\s*[x×]\s*rooms|ingreso de cuartos|ingreso total|ingresos del mes|ingresos del a[nñ]o/i.test(String(question || ""));
  }
  function roleForAsk(role) {
    var key = revenueKey(role);
    if (key === "GM" || key === "AGM" || key === "Above Property") return key;
    if (ROLE_OK[key]) return key;
    return "";
  }
  function allowWords() {
    var set = {};
    GLUE.split(" ").forEach(function (word) { if (word) set[word] = 1; });
    var model = guides();
    if (!model || !model.GUIDES) return set;
    function add(text) {
      foldWord(text).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).forEach(function (word) {
        if (word.length > 1) set[word] = 1;
      });
    }
    model.GUIDES.forEach(function (guide) {
      add(guide.title && guide.title.en);
      add(guide.title && guide.title.es);
      (guide.roles || []).forEach(add);
      (guide.sections || []).forEach(function (section) {
        add(section.title && section.title.en);
        add(section.title && section.title.es);
        add(section.body && section.body.en);
        add(section.body && section.body.es);
        if (section.keywords && section.keywords.join) add(section.keywords.join(" "));
      });
    });
    return set;
  }
  function scrubSend(question) {
    var allow = allowWords();
    var text = String(question || "").replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, " ").replace(/\d+/g, " ");
    var out = [];
    var re = /[A-Za-z0-9\u00C0-\u024F]+/g;
    var match;
    while ((match = re.exec(text))) {
      var raw = match[0];
      var folded = foldWord(raw);
      if (!folded || /^\d+$/.test(folded) || !allow[folded]) continue;
      out.push(raw);
      if (out.join(" ").length >= 200) break;
    }
    return out.join(" ").slice(0, 200);
  }
  function normText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }
  function sectionHidden(section, role) {
    if (!section) return true;
    if (section.revenue && !maySeeRevenue(role)) return true;
    var off = false;
    try { off = !!(root.FloorMaps && root.FloorMaps.ENABLED === false); } catch (e) { off = false; }
    if (!off) return false;
    var bits = [];
    if (section.title) bits.push(section.title.en, section.title.es);
    if (section.body) bits.push(section.body.en, section.body.es);
    if (section.keywords && section.keywords.join) bits.push(section.keywords.join(" "));
    return /floor maps?|mapa del piso|mapas del piso/i.test(bits.join("\n"));
  }
  function mediaFor(guide, lang) {
    var video = "";
    var caps = { en: "", es: "" };
    var src = guide.video && guide.video[lang];
    if (src && guides().mediaOk(src)) {
      var both = guides().captionsFor(guide, lang);
      if (guides().mediaOk(both.en) && guides().mediaOk(both.es)) {
        video = src;
        caps = both;
      }
    }
    return { video: video, captions: caps };
  }
  function acceptRemote(payload, lang, role) {
    if (!payload || payload.known !== true || !guides() || !guides().guideById) return null;
    var guide = guides().guideById(payload.guideId);
    if (!guide) return null;
    var section = null;
    for (var i = 0; i < guide.sections.length; i++) {
      if (guide.sections[i].id === payload.sectionId) section = guide.sections[i];
    }
    if (!section || sectionHidden(section, role)) return null;
    var body = normText(section.body && section.body[lang]);
    var lines = String(payload.text || "").split("\n");
    var kept = [];
    for (var j = 0; j < lines.length; j++) {
      var line = normText(lines[j]);
      if (!line) continue;
      if (body.indexOf(line) < 0) return null;
      kept.push(line);
    }
    if (!kept.length || kept.length > 4) return null;
    var media = mediaFor(guide, lang);
    return {
      known: true,
      lang: lang,
      guideId: guide.id,
      sectionId: section.id,
      guideTitle: guide.title[lang],
      title: section.title[lang],
      text: kept.join("\n"),
      video: media.video,
      captions: media.captions
    };
  }
  function liveEndpoint() {
    try {
      var cfg = root.HOTELHQ_CONFIG || {};
      if (String(cfg.mode || "") !== "live") return null;
      var key = String(cfg.supabaseKey || "");
      var url = String(cfg.supabaseUrl || "").replace(/\/+$/, "");
      if (!key || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return null;
      return { url: url, key: key };
    } catch (e) { return null; }
  }
  function offline() {
    try { return root.navigator && root.navigator.onLine === false; } catch (e) { return false; }
  }

  function ensureBtn() {
    var btn = document.getElementById("askHqBtn");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "askHqBtn";
      btn.type = "button";
      btn.addEventListener("click", openAsk);
      document.body.appendChild(btn);
    }
    btn.textContent = L("Ask HotelHQ", "Pregunta a HotelHQ");
    btn.setAttribute("aria-label", btn.textContent);
    if (root.HQ && typeof root.HQ.placeFabs === "function") {
      try { root.HQ.placeFabs(); } catch (e) {}
    }
  }
  function closeAsk() {
    var panel = document.getElementById("askHqPanel");
    if (panel) panel.remove();
  }
  function openGuide(guideId, sectionId) {
    if (typeof meUser === "function" && !meUser()) {
      var model = guides();
      var guide = model && model.guideById(guideId);
      var section = guide && guide.sections.filter(function (row) { return row.id === sectionId; })[0];
      var box = document.getElementById("askHqA");
      if (guide && section && box) {
        var lang = uiLang();
        paintAnswer(box, {
          known: true,
          lang: lang,
          title: section.title[lang],
          text: section.body[lang],
          guideTitle: guide.title[lang],
          guideId: guide.id,
          sectionId: section.id,
          video: guide.video[lang],
          captions: model.captionsFor(guide, lang)
        });
      }
      return;
    }
    closeAsk();
    if (typeof go === "function") go("guides");
    setTimeout(function () {
      var el = document.getElementById("help-" + guideId + "-" + sectionId) || document.getElementById("help-" + guideId);
      if (!el) return;
      var details = el.closest ? el.closest("details") : null;
      if (details) details.open = true;
      el.scrollIntoView({ block: "start" });
    }, 60);
  }
  function paintAnswer(box, result) {
    box.innerHTML = "";
    var title = document.createElement("h3");
    title.textContent = result.known ? result.title : (result.lang === "es" ? "Sin respuesta" : "No answer");
    var text = document.createElement("p");
    text.textContent = result.text;
    box.appendChild(title);
    box.appendChild(text);
    if (!result.known) {
      var hint = document.createElement("p");
      hint.className = "ask-hint";
      hint.textContent = result.lang === "es"
        ? "Abre Ayuda para la guía de tu puesto."
        : "Open Help for your role's guide.";
      box.appendChild(hint);
      return;
    }
    var where = document.createElement("p");
    where.className = "ask-hint";
    where.textContent = result.guideTitle || "";
    box.appendChild(where);
    if (result.video && guides().mediaOk(result.video)) {
      var video = document.createElement("video");
      video.className = "help-video";
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.src = result.video;
      ["en", "es"].forEach(function (code) {
        var src = result.captions && result.captions[code];
        if (!src || !guides().mediaOk(src)) return;
        var track = document.createElement("track");
        track.kind = "captions";
        track.src = src;
        track.srclang = code;
        track.label = code === "es" ? "Español" : "English";
        if (code === result.lang) track.default = true;
        video.appendChild(track);
      });
      box.appendChild(video);
    }
    var open = document.createElement("button");
    open.type = "button";
    open.className = "btn";
    open.textContent = result.lang === "es" ? "Abrir esta guía" : "Open this guide";
    open.addEventListener("click", function () { openGuide(result.guideId, result.sectionId); });
    box.appendChild(open);
  }
  function ask() {
    var input = document.getElementById("askHqQ");
    var box = document.getElementById("askHqA");
    if (!input || !box || !guides()) return Promise.resolve();
    var question = input.value;
    var role = roleNow();
    var local = guides().answer(question, { uiLang: uiLang(), role: role });
    paintAnswer(box, local);
    var cfg = liveEndpoint();
    var safeQ = scrubSend(question);
    var blocked = asksForPropertyRevenue(question) && !maySeeRevenue(role);
    if (!cfg || remoteOff || !safeQ || blocked || offline() || typeof fetch !== "function") {
      return Promise.resolve(local);
    }
    var ticket = ++askTicket;
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, 4000);
    var headers = { "content-type": "application/json" };
    headers["api" + "key"] = cfg.key;
    headers.authorization = "Bearer " + cfg.key;
    var sentRole = roleForAsk(role);
    var pending;
    try {
      pending = Promise.resolve(fetch(cfg.url + "/functions/v1/ask-hotelhq", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({ question: safeQ, lang: local.lang, role: sentRole }),
        signal: controller ? controller.signal : undefined
      }));
    } catch (e) {
      remoteOff = true;
      clearTimeout(timer);
      return Promise.resolve(local);
    }
    return pending.then(function (res) {
      if (!res || res.status === 404 || res.status === 401 || res.status === 403 || res.status === 503 || res.status >= 500) {
        remoteOff = true;
        return null;
      }
      if (!res.ok) return null;
      return res.json();
    }).then(function (payload) {
      if (ticket !== askTicket || !payload) return local;
      var accepted = acceptRemote(payload, local.lang, role);
      if (!accepted) return local;
      var current = document.getElementById("askHqA");
      if (current && ticket === askTicket) paintAnswer(current, accepted);
      return accepted;
    }).catch(function () {
      if (ticket === askTicket) remoteOff = true;
      return local;
    }).then(function (result) {
      clearTimeout(timer);
      return result;
    });
  }
  function openAsk() {
    if (document.getElementById("askHqPanel")) { closeAsk(); return; }
    var panel = document.createElement("div");
    panel.id = "askHqPanel";
    panel.className = "ask-overlay";
    panel.addEventListener("click", function (event) { if (event.target === panel) closeAsk(); });
    var sheet = document.createElement("div");
    sheet.className = "ask-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    var head = document.createElement("div");
    head.className = "ask-head";
    var h = document.createElement("h2");
    h.textContent = L("Ask HotelHQ", "Pregunta a HotelHQ");
    var x = document.createElement("button");
    x.type = "button";
    x.className = "ask-x";
    x.textContent = "✕";
    x.setAttribute("aria-label", L("Close", "Cerrar"));
    x.addEventListener("click", closeAsk);
    head.appendChild(h);
    head.appendChild(x);
    var note = document.createElement("p");
    note.className = "ask-note";
    note.textContent = L(
      "Answers come only from the day-one guides. If it is not in a guide, HotelHQ says it does not know.",
      "Las respuestas salen solo de las guías del primer día. Si no está en una guía, HotelHQ dice que no lo sabe."
    );
    var input = document.createElement("textarea");
    input.id = "askHqQ";
    input.rows = 3;
    input.placeholder = L("Ask about sign-in, your rooms, a work order…", "Pregunta sobre la entrada, tus cuartos, una orden…");
    var row = document.createElement("div");
    row.className = "ask-row";
    var goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "btn";
    goBtn.textContent = L("Ask", "Preguntar");
    goBtn.addEventListener("click", ask);
    row.appendChild(goBtn);
    var links = document.createElement("div");
    links.className = "ask-links";
    var replay = document.createElement("button");
    replay.type = "button";
    replay.className = "ask-link";
    replay.textContent = L("Replay tour", "Repetir el recorrido");
    replay.addEventListener("click", function () {
      closeAsk();
      if (typeof uxTour === "function") uxTour(1);
    });
    var guidesLink = document.createElement("button");
    guidesLink.type = "button";
    guidesLink.className = "ask-link";
    guidesLink.textContent = L("Open guides", "Abrir guías");
    guidesLink.addEventListener("click", function () {
      closeAsk();
      if (typeof go === "function") go("guides");
    });
    links.appendChild(replay);
    links.appendChild(guidesLink);
    var box = document.createElement("div");
    box.id = "askHqA";
    box.className = "ask-answer";
    sheet.appendChild(head);
    sheet.appendChild(note);
    sheet.appendChild(input);
    sheet.appendChild(row);
    sheet.appendChild(links);
    sheet.appendChild(box);
    panel.appendChild(sheet);
    document.body.appendChild(panel);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) ask();
    });
    setTimeout(function () { input.focus(); }, 40);
  }

  function boot() {
    if (typeof M !== "undefined") {
      M.guides = ["📘", "How-to guides"];
      if (typeof I18N !== "undefined" && I18N.es) I18N.es["How-to guides"] = "Guías prácticas";
    }
    if (typeof V !== "undefined" && guides()) {
      V.guides = function () {
        var open = "";
        try { open = S.helpOpen || ""; } catch (e) { open = ""; }
        return guides().pageHtml(uiLang(), { role: roleNow(), openId: open });
      };
    }
    if (typeof go === "function") {
      var prevGo = go;
      go = function (tab) {
        if (tab === "guides") {
          if (typeof meUser === "function" && !meUser()) return;
          S.tab = "guides";
          try { save(); } catch (e) {}
          render();
          try { scrollTo(0, 0); } catch (e2) {}
          return;
        }
        return prevGo.apply(this, arguments);
      };
    }
    if (typeof render === "function") {
      var prevRender = render;
      render = function () {
        var out = prevRender.apply(this, arguments);
        ensureBtn();
        return out;
      };
    }
    if (typeof renderLogin === "function") {
      var prevLogin = renderLogin;
      renderLogin = function () {
        var out = prevLogin.apply(this, arguments);
        ensureBtn();
        return out;
      };
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeAsk();
    });
    ensureBtn();
    var css = document.createElement("style");
    css.textContent = [
      "#askHqBtn{min-height:48px;padding:0 14px;border:0;border-radius:999px;background:#14365d;color:#fff;font-weight:800;font-size:15px;box-shadow:0 8px 20px rgba(16,24,40,.18)}",
      "#hhqFabs #askHqBtn{position:static}",
      "body:has(#app .login) #askHqBtn{position:fixed;top:12px;bottom:auto;right:12px;left:auto;z-index:46}",
      "body.is-login:has(#app .login) #askHqBtn{top:88px}",
      ".ask-overlay{position:fixed;inset:0;background:#0008;z-index:140;display:flex;align-items:flex-end}",
      ".ask-sheet{background:#fff;width:100%;max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px;box-sizing:border-box}",
      ".ask-head{display:flex;align-items:center;gap:8px}.ask-head h2{flex:1;margin:0;font-size:20px}",
      ".ask-x{width:44px;height:44px;border:0;background:#eef1f5;border-radius:50%;font-size:18px}",
      ".ask-note,.ask-hint{color:#5c6570;font-size:14px}",
      "#askHqQ{width:100%;box-sizing:border-box;min-height:72px;font-size:16px;margin:8px 0}",
      ".ask-row{display:flex;gap:8px}.ask-row .btn{flex:1}",
      ".ask-links{display:flex;flex-wrap:wrap;gap:8px 16px;margin:4px 0 8px}",
      ".ask-link{background:none;border:0;padding:8px 0;min-height:44px;color:#14365d;font-weight:750;font-size:16px;text-decoration:underline}",
      ".ask-answer h3{margin:12px 0 6px}.ask-answer p{margin:0 0 8px;white-space:pre-wrap}",
      ".help-video{width:100%;max-height:320px;background:#111;border-radius:12px;margin:8px 0}",
      ".help-lead{margin:0 0 8px}",
      ".help-guide{background:#fff;border:1px solid #e6e8ee;border-radius:12px;padding:8px 12px;margin:8px 0}",
      ".help-guide summary{font-weight:800;min-height:44px;display:flex;align-items:center;cursor:pointer}",
      ".help-sec h3{margin:10px 0 4px;font-size:16px}.help-sec p{margin:0 0 8px}",
      ".help-replay{margin-bottom:8px}",
      "@media(min-width:1024px){.ask-overlay{align-items:center;justify-content:center;padding:24px}.ask-sheet{width:min(640px,100%);max-height:min(80vh,760px);border-radius:16px}}"
    ].join("");
    document.head.appendChild(css);
  }

  function resetRemote() { remoteOff = false; askTicket += 1; }
  root.AskHotelHQ = {
    open: openAsk,
    close: closeAsk,
    ask: ask,
    openGuide: openGuide,
    scrub: scrubSend,
    acceptRemote: acceptRemote,
    liveEndpoint: liveEndpoint,
    roleForAsk: roleForAsk,
    resetRemote: resetRemote
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.AskHotelHQ;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
