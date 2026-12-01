/* Suggestions on the GM/AGM Daily Briefing from stored guest survey comments.
   Rules only. No network model, no guessed room, no guessed staff name.
   A suggestion does not create a ticket, post points, or contact a guest.
   Open guest issues only starts the form that is already in the app.
   Unacknowledged suggestions stay. Acknowledged ones fold like missed checklists.
   Above Property does not get this list. Demo samples are not suggestions. */
(function (root) {
  "use strict";

  var HOTELS = ["MSPWE", "MSPAM", "MSPMS"];
  var TICKET_WORDS = [
    "broken", "leak", "leaking", "mold", "mildew", "latch", "toilet", "shower", "drain",
    "wifi", "wi-fi", "internet", "noise", "loud", "smell", "odor", "dirty", "stain", "stained",
    "carpet", "lock", "locked", "pest", "bug", "roach", "hvac", "heating",
    "roto", "rota", "fuga", "gotea", "moho", "humedad", "pestillo", "ducha", "desague",
    "ruido", "ruidoso", "olor", "sucio", "sucia", "mancha", "alfombra", "cerradura", "insecto",
    "calefaccion"
  ];
  var TICKET_PHRASES = [
    "not working", "does not work", "did not work", "out of order", "no hot water",
    "air conditioning", "a/c", "no funciona", "no funciono", "sin agua caliente", "aire acondicionado"
  ];
  var PRAISE_WORDS = [
    "thank", "thanks", "thanked", "great", "excellent", "wonderful", "amazing", "helpful",
    "friendly", "kind", "best", "loved", "appreciated", "outstanding", "fantastic", "gracious",
    "gracias", "excelente", "amable", "maravilloso", "maravillosa", "increible", "atento", "atenta", "gentil"
  ];
  var COMPLAINT_WORDS = [
    "rude", "unhelpful", "ignored", "worst", "terrible", "horrible", "awful", "disappointed",
    "refund", "complaint", "upset", "angry",
    "grosero", "grosera", "maleducado", "maleducada", "nunca", "peor", "pesimo", "decepcion",
    "queja", "molesto", "molesta", "enojado", "enojada"
  ];
  var ROOM_SKIP = { na: 1, "n/a": 1, none: 1, unknown: 1, null: 1, undefined: 1, "-": 1, tbd: 1, guest: 1 };

  function tx(lang, en, es) { return lang === "es" ? es : en; }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function fold(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }
  function commentOf(survey) {
    return String(survey && (survey.comment || survey.commentEn) || "").replace(/\s+/g, " ").trim();
  }
  function hasWord(text, word) {
    var raw = fold(text);
    var needle = fold(word);
    if (!needle) return false;
    var escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|[^a-z0-9])" + escaped + "(?:$|[^a-z0-9])", "i").test(raw);
  }
  function hasAny(text, words) {
    for (var i = 0; i < words.length; i++) if (hasWord(text, words[i])) return true;
    return false;
  }
  function hasPhrase(text, phrase) {
    return fold(text).indexOf(fold(phrase)) >= 0;
  }
  function ticketSignal(text) {
    if (hasAny(text, TICKET_WORDS)) return true;
    for (var i = 0; i < TICKET_PHRASES.length; i++) if (hasPhrase(text, TICKET_PHRASES[i])) return true;
    return false;
  }
  function roomOf(survey) {
    var room = String(survey && survey.room != null ? survey.room : "").trim();
    if (!room || room.length > 12 || ROOM_SKIP[fold(room)]) return "";
    if (!/\d/.test(room)) return "";
    if (!/^[A-Za-z0-9-]{1,12}$/.test(room)) return "";
    return room;
  }
  function scoreOf(survey) {
    if (!survey || survey.itr == null || survey.itr === "") return null;
    var n = Number(survey.itr);
    if (!isFinite(n) || n < 0 || n > 10) return null;
    return n;
  }
  function nameIn(text, name) {
    var clean = String(name || "").trim();
    if (clean.length < 5) return false;
    var escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|[^A-Za-z])" + escaped + "(?:$|[^A-Za-z])", "i").test(String(text || ""));
  }
  function labelsFor(person) {
    var out = [];
    function add(value) {
      var text = String(value || "").trim();
      if (text.length < 5) return;
      if (out.indexOf(text) >= 0) return;
      out.push(text);
    }
    if (!person) return out;
    add(person.name);
    add(person.preferred_name || person.preferredName);
    (person.aliases || []).forEach(add);
    return out;
  }
  function displayName(person) {
    var preferred = String(person && (person.preferred_name || person.preferredName) || "").trim();
    if (preferred) return preferred;
    return String(person && person.name || "").trim();
  }
  function praiseMatches(text, staff, hotel) {
    var found = [];
    var seen = {};
    (staff || []).forEach(function (person) {
      if (!person || person.hotel !== hotel || !person.id || seen[person.id]) return;
      var hit = labelsFor(person).some(function (label) { return nameIn(text, label); });
      if (!hit) return;
      var name = displayName(person);
      if (!name) return;
      seen[person.id] = 1;
      found.push({ id: String(person.id), name: name });
    });
    return found;
  }
  function joinNames(rows) {
    return (rows || []).map(function (row) { return row.name; }).join(", ");
  }
  function suggestion(parts) {
    return {
      en: "Suggested next step: " + parts.en.join(" "),
      es: "Siguiente paso sugerido: " + parts.es.join(" ")
    };
  }
  function suggest(survey, staff) {
    if (!survey || HOTELS.indexOf(survey.hotel) < 0) return null;
    var comment = commentOf(survey);
    if (!comment) return null;
    var room = roomOf(survey);
    var score = scoreOf(survey);
    var low = score != null && score <= 6;
    var ticket = ticketSignal(comment);
    var praiseWords = hasAny(comment, PRAISE_WORDS);
    var complaint = hasAny(comment, COMPLAINT_WORDS) || low;
    var named = praiseMatches(comment, staff, survey.hotel);
    var praise = (!complaint && praiseWords) ? named : [];
    var followup = (ticket || complaint) ? "apologize" : "more";
    var en = [];
    var es = [];
    var undecided = [];
    if (ticket && room) {
      en.push("A ticket looks needed for room " + room + ". Open Guest Issues and type that room yourself. This does not create the ticket.");
      es.push("Parece que hace falta un ticket para la habitación " + room + ". Abre Quejas de huéspedes y escribe esa habitación tú mismo. Esto no crea el ticket.");
    } else if (ticket) {
      en.push("A ticket looks needed, and this review has no room. Look the room up before you open a ticket.");
      es.push("Parece que hace falta un ticket, y esta reseña no tiene habitación. Busca la habitación antes de abrir un ticket.");
      undecided.push({
        code: "room",
        en: "The room number is not stored, so it cannot be filled in.",
        es: "El número de habitación no está guardado, así que no se puede llenar."
      });
    } else if (low) {
      en.push("The score is low, but the comment does not say what to ticket, so no ticket is suggested.");
      es.push("La calificación es baja, pero el comentario no dice qué ticket abrir, así que no se sugiere un ticket.");
      undecided.push({
        code: "ticket-kind",
        en: "A low score does not say whether the follow-up is maintenance or something else.",
        es: "Una calificación baja no dice si el seguimiento es de mantenimiento u otra cosa."
      });
    }
    if (praise.length) {
      var names = joinNames(praise);
      en.push("Praise " + names + " only if you decide they earned it. Points are not posted from here.");
      es.push("Elogia a " + names + " solo si decides que lo merecen. Desde aquí no se publican puntos.");
    } else if (praiseWords && !complaint) {
      en.push("The comment sounds positive, but no staff name from this hotel is written in it, so nobody is suggested for praise.");
      es.push("El comentario suena positivo, pero no incluye el nombre de nadie de este hotel, así que no se sugiere un elogio.");
      undecided.push({
        code: "praise-name",
        en: "No staff name from this hotel is in the comment.",
        es: "El comentario no trae el nombre de nadie de este hotel."
      });
    } else if (named.length) {
      en.push("The comment names " + joinNames(named) + ". Points are not suggested.");
      es.push("El comentario nombra a " + joinNames(named) + ". No se sugieren puntos.");
      undecided.push({
        code: "not-praise",
        en: "A staff name is in the comment, and points are not suggested.",
        es: "Hay un nombre del personal en el comentario, y no se sugieren puntos."
      });
    }
    if (followup === "apologize") {
      en.push("Follow up with the guest to apologize. This screen does not contact the guest.");
      es.push("Da seguimiento al huésped para disculparte. Esta pantalla no contacta al huésped.");
    } else if (praise.length) {
      en.push("Follow up with the guest if you need more detail. An apology is not suggested. This screen does not contact the guest.");
      es.push("Da seguimiento al huésped si necesitas más detalle. No se sugiere una disculpa. Esta pantalla no contacta al huésped.");
    } else {
      en.push("Follow up with the guest to get more information. This screen does not contact the guest.");
      es.push("Da seguimiento al huésped para pedir más información. Esta pantalla no contacta al huésped.");
    }
    var line = suggestion({ en: en, es: es });
    return {
      id: String(survey.id),
      hotel: survey.hotel,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(survey.date || "")) ? String(survey.date) : "",
      source: sourceOf(survey.source),
      room: room,
      roomKnown: !!room,
      itr: score,
      comment: comment,
      ticket: ticket,
      praise: praise,
      followup: followup,
      suggestionEn: line.en,
      suggestionEs: line.es,
      undecided: undecided
    };
  }
  function sourceOf(value) {
    var text = String(value || "").trim();
    if (!text || text.length > 40) return "";
    if (!/^[A-Za-z0-9 .+-]+$/.test(text)) return "";
    return text;
  }
  function promptsFor(surveys, staff, hotel) {
    return (surveys || []).map(function (survey) {
      if (hotel && survey && survey.hotel !== hotel) return null;
      return suggest(survey, staff);
    }).filter(Boolean).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }
  function foldLib() {
    if (root.HHQAckFold) return root.HHQAckFold;
    if (typeof require === "function") {
      try { return require("./ack-fold.js"); } catch (e) {}
    }
    return null;
  }
  function ackToday(ack) {
    if (!ack || !ack.at) return false;
    var lib = foldLib();
    if (lib && lib.isChicagoToday) return lib.isChicagoToday(ack.at);
    return false;
  }
  function splitRows(rows, acks) {
    var open = [];
    var done = [];
    (rows || []).forEach(function (row) {
      var ack = acks && acks[String(row.id)];
      if (!ack || !ack.at) open.push(row);
      else if (ackToday(ack)) done.push({ row: row, ack: ack });
    });
    return { open: open, done: done };
  }
  function promptLines(row, lang) {
    var lines = [];
    if (row.ticket) {
      lines.push(row.roomKnown
        ? tx(lang, "Ticket: room " + row.room + " is stored. Open Guest Issues and type it yourself.", "Ticket: la habitación " + row.room + " está guardada. Abre Quejas de huéspedes y escríbela tú mismo.")
        : tx(lang, "Ticket: look the room up. None is stored on this review.", "Ticket: busca la habitación. Esta reseña no trae ninguna."));
    }
    if (row.praise.length) {
      lines.push(tx(lang, "Praise: " + joinNames(row.praise) + ". Points stay unposted until a GM or AGM approves them somewhere that already does that.", "Elogio: " + joinNames(row.praise) + ". Los puntos siguen sin publicarse hasta que un GM o AGM los apruebe donde eso ya existe."));
    }
    lines.push(row.followup === "apologize"
      ? tx(lang, "Follow up: apologize. This does not message the guest.", "Seguimiento: discúlpate. Esto no envía un mensaje al huésped.")
      : tx(lang, "Follow up: get more information. This does not message the guest.", "Seguimiento: pide más información. Esto no envía un mensaje al huésped."));
    return lines;
  }
  function cardInner(row, lang, withButtons) {
    var suggestionText = lang === "es" ? row.suggestionEs : row.suggestionEn;
    var meta = [];
    if (row.date) meta.push(row.date);
    if (row.source) meta.push(row.source);
    meta.push(row.roomKnown
      ? tx(lang, "Room " + row.room, "Habitación " + row.room)
      : tx(lang, "No room stored", "Sin habitación guardada"));
    if (row.itr != null) meta.push("ITR " + row.itr);
    var limits = (row.undecided || []).map(function (item) {
      return "<li>" + esc(lang === "es" ? item.es : item.en) + "</li>";
    }).join("");
    var buttons = "";
    if (withButtons) {
      var open = row.ticket
        ? "<button type=\"button\" class=\"btn\" data-id=\"" + esc(row.id) + "\" onclick=\"HHQReview.openIssue(this.getAttribute('data-id'))\">" +
          esc(tx(lang, "Open guest issues", "Abrir quejas de huéspedes")) + "</button>"
        : "";
      buttons = "<div class=\"rp-acts\">" + open +
        "<button type=\"button\" class=\"btn2\" data-id=\"" + esc(row.id) + "\" onclick=\"HHQReview.ack(this.getAttribute('data-id'))\">" +
        esc(tx(lang, "Acknowledge", "Enterado")) + "</button></div>" +
        "<p class=\"rp-stay\">" + esc(tx(lang, "This stays until you acknowledge it.", "Sigue aquí hasta que lo marques como enterado.")) + "</p>";
    }
    return "<p class=\"rp-meta\">" + esc(meta.join(" · ")) + "</p>" +
      "<p class=\"rp-quote\">“" + esc(row.comment) + "”</p>" +
      "<ul class=\"rp-list\">" + promptLines(row, lang).map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") + "</ul>" +
      "<p class=\"rp-next\">" + esc(suggestionText) + "</p>" +
      (limits ? "<p class=\"rp-limit\">" + esc(tx(lang, "Cannot decide", "No se puede decidir")) + "</p><ul class=\"rp-list\">" + limits + "</ul>" : "") +
      buttons;
  }
  function renderHtml(rows, lang, acks) {
    lang = lang === "es" ? "es" : "en";
    var split = splitRows(rows, acks);
    if (!split.open.length && !split.done.length) return "";
    var lib = foldLib();
    var open = split.open.map(function (row) {
      return "<article class=\"rp-card\" id=\"rp-" + esc(row.id) + "\">" + cardInner(row, lang, true) + "</article>";
    }).join("");
    var done = "";
    if (split.done.length && lib && lib.compactRow && lib.group) {
      done = lib.group(split.done.map(function (item) {
        var title = item.row.roomKnown
          ? tx(lang, "Room " + item.row.room, "Habitación " + item.row.room)
          : tx(lang, "Guest review", "Comentario de huésped");
        return lib.compactRow({
          id: item.row.id,
          icon: "✓",
          title: title,
          ack: item.ack,
          fullHtml: cardInner(item.row, lang, false),
          lang: lang
        });
      }).join(""), split.done.length, lang);
    }
    return "<section class=\"card db-sec\" id=\"dbReviews\"><h3>" + esc(tx(lang, "Guest reviews", "Comentarios de huéspedes")) + "</h3>" +
      "<p class=\"rp-note\">" + esc(tx(lang, "Suggestions from stored comments. Nothing here creates a ticket, posts points, or contacts a guest.", "Sugerencias a partir de comentarios guardados. Aquí no se crea un ticket, no se publican puntos y no se contacta al huésped.")) + "</p>" +
      open + done + "</section>";
  }
  function homeHtml(hotel, model) {
    if (model === undefined) model = liveModel(hotel);
    if (!model) return "";
    if (model.role !== "GM" && model.role !== "AGM") return "";
    if (model.origin !== "live") return "";
    if (hotel && model.hotel && model.hotel !== hotel) return "";
    var rows = promptsFor(model.surveys, model.staff, hotel || model.hotel);
    lastRows = rows;
    return renderHtml(rows, model.lang, model.acks);
  }

  var api = {
    HOTELS: HOTELS,
    suggest: suggest,
    promptsFor: promptsFor,
    renderHtml: renderHtml,
    homeHtml: homeHtml,
    roomOf: roomOf,
    splitRows: splitRows
  };
  var lastRows = [];
  var ackCache = { hotel: "", map: null, loading: false };
  root.ReviewPrompts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function roleNow() {
    try { return typeof authRole === "function" ? authRole() : ""; } catch (e) { return ""; }
  }
  function ownHotel() {
    try {
      var me = typeof meUser === "function" ? meUser() : null;
      return (me && me.hotel) || "";
    } catch (e) { return ""; }
  }
  function staffFor(hotel) {
    var rows = [];
    try { rows = (typeof USERS !== "undefined" && USERS.length) ? USERS : []; } catch (e) { rows = []; }
    return rows.filter(function (person) {
      return person && person.hotel === hotel && person.id && person.name;
    }).map(function (person) {
      return {
        id: person.id,
        name: person.name,
        preferred_name: person.preferred_name || "",
        aliases: person.aliases || [],
        hotel: person.hotel
      };
    });
  }
  function sbClient() {
    try { if (typeof sb !== "undefined" && sb && typeof sb.rpc === "function") return sb; } catch (e) {}
    try { if (root.sb && typeof root.sb.rpc === "function") return root.sb; } catch (e2) {}
    return null;
  }
  function remoteOn() {
    try { return typeof useRemote === "function" && useRemote() && !!sbClient(); } catch (e) { return false; }
  }
  function ensureAcks(hotel) {
    if (!remoteOn()) {
      ackCache = { hotel: hotel, map: ackCache.hotel === hotel ? (ackCache.map || {}) : {}, loading: false };
      return ackCache.map || {};
    }
    if (ackCache.hotel === hotel && (ackCache.map || ackCache.loading)) return ackCache.map || {};
    ackCache = { hotel: hotel, map: {}, loading: true };
    sbClient().rpc("list_guest_review_prompt_acks", { p_hotel: hotel }).then(function (res) {
      if (ackCache.hotel !== hotel) return;
      var map = {};
      if (res && !res.error) {
        (res.data || []).forEach(function (row) {
          if (!row || row.survey_id == null) return;
          map[String(row.survey_id)] = { by: row.acknowledged_name || "", at: row.acknowledged_at || "" };
        });
      }
      ackCache = { hotel: hotel, map: map, loading: false };
      try { if (typeof render === "function") render(); } catch (e) {}
    }, function () {
      if (ackCache.hotel !== hotel) return;
      ackCache.loading = false;
    });
    return {};
  }
  function liveModel(hotel) {
    var role = roleNow();
    if (role !== "GM" && role !== "AGM") return null;
    var own = ownHotel();
    if (!own || own !== hotel) return null;
    var bundle = null;
    try { bundle = root.GuestScores && GuestScores.currentBundle && GuestScores.currentBundle(); } catch (e) { bundle = null; }
    if (!bundle || bundle.origin !== "live") return null;
    return {
      role: role,
      origin: "live",
      hotel: hotel,
      surveys: (bundle.surveys || []).filter(function (row) { return row && row.hotel === hotel; }),
      staff: staffFor(hotel),
      acks: ensureAcks(hotel),
      lang: langNow()
    };
  }
  api.homeHtml = function (hotel, model) {
    if (model === undefined) model = liveModel(hotel);
    return homeHtml(hotel, model);
  };

  root.HHQReview = {
    openIssue: function (id) {
      var row = null;
      lastRows.forEach(function (item) { if (String(item.id) === String(id)) row = item; });
      if (!row || !row.ticket) return;
      try {
        if (typeof giForm === "function") giForm();
        if (typeof S !== "undefined" && S.gif) S.gif.room = row.roomKnown ? row.room : "";
      } catch (e) {}
      if (typeof go === "function") go("gi");
    },
    ack: function (id) {
      if (!/^\d{1,18}$/.test(String(id || ""))) return;
      var hotel = ownHotel();
      var client = sbClient();
      if (!remoteOn() || !client) return;
      client.rpc("acknowledge_guest_review_prompt", { p_survey_id: Number(id) }).then(function (res) {
        if (res && res.error) return;
        var who = "";
        try { who = (meUser() && meUser().name) || ""; } catch (e) { who = ""; }
        if (ackCache.hotel === hotel) {
          ackCache.map = ackCache.map || {};
          ackCache.map[String(id)] = { by: who, at: new Date().toISOString() };
        } else ackCache = { hotel: "", map: null, loading: false };
        try { if (typeof render === "function") render(); } catch (e2) {}
      }, function () {});
    }
  };

  var style = document.createElement("style");
  style.textContent = [
    "#dbReviews .rp-note{color:#3c4658;font-size:14px;margin:0 0 8px}",
    "#dbReviews .rp-card{border-top:1px solid #e6e8ee;padding:10px 0}",
    "#dbReviews .rp-meta,#dbReviews .rp-stay,#dbReviews .rp-limit{color:#5c6570;font-size:13px;margin:0 0 6px}",
    "#dbReviews .rp-quote{margin:0 0 6px}",
    "#dbReviews .rp-list{margin:0 0 8px;padding-left:18px}",
    "#dbReviews .rp-next{margin:0 0 8px}",
    "#dbReviews .rp-acts{display:flex;flex-wrap:wrap;gap:8px}",
    "#dbReviews .rp-acts .btn,#dbReviews .rp-acts .btn2{flex:1 1 140px}"
  ].join("");
  document.head.appendChild(style);
})(typeof window !== "undefined" ? window : globalThis);
