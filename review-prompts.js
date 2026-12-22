/* Suggestions on the GM or AGM view from stored guest comments.
   Reads guest_surveys (ITR) and guest_reviews (overall score on its own scale).
   Only comments from the last 7 Chicago days. Rules only. No guessed room,
   no guessed staff name, no ticket, no points, and no guest contact.
   Acknowledge appears only after the acknowledgement function exists.
   Demo samples are not suggestions. */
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
    "air conditioning", "a/c", "no funciona", "no funciono", "sin agua caliente", "aire acondicionado",
    "leaf blower"
  ];
  var NOISE_WORDS = ["noise", "loud", "ruido", "ruidoso"];
  var AMBIENT_WORDS = ["interstate", "highway", "freeway", "traffic", "street", "airport", "autopista", "carretera", "trafico", "aeropuerto"];
  var VAGUE_WORDS = ["problem", "issue", "maintenance", "problema", "mantenimiento"];
  var VAGUE_PHRASES = ["something wrong"];
  var WINDOW_DAYS = 7;
  var PRAISE_WORDS = [
    "thank", "thanks", "thanked", "great", "excellent", "wonderful", "amazing", "helpful",
    "friendly", "kind", "best", "loved", "appreciated", "outstanding", "fantastic", "gracious",
    "gracias", "excelente", "amable", "maravilloso", "maravillosa", "increible", "atento", "atenta", "gentil"
  ];
  var COMPLAINT_WORDS = [
    "rude", "unhelpful", "ignored", "worst", "terrible", "horrible", "awful", "disappointed",
    "upset", "angry", "complaint", "refund",
    "grosero", "grosera", "maleducado", "maleducada", "peor", "pesimo",
    "queja", "decepcion", "molesto", "molesta", "enojado", "enojada"
  ];
  var NEGATIONS = { no: 1, not: 1, never: 1, without: 1, wasnt: 1, isnt: 1, didnt: 1, dont: 1, cannot: 1, cant: 1 };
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
  function otherDefect(text) {
    var words = [];
    for (var i = 0; i < TICKET_WORDS.length; i++) {
      if (NOISE_WORDS.indexOf(TICKET_WORDS[i]) < 0) words.push(TICKET_WORDS[i]);
    }
    if (hasAny(text, words)) return true;
    for (var p = 0; p < TICKET_PHRASES.length; p++) if (hasPhrase(text, TICKET_PHRASES[p])) return true;
    return false;
  }
  function wordList(text) {
    return fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  }
  function ambientNoiseOnly(text) {
    if (otherDefect(text)) return false;
    var pieces = String(text || "").split(/[.!?\n;]+/);
    var tokens = [];
    pieces.forEach(function (piece, sentence) {
      wordList(piece).forEach(function (word) {
        tokens.push({ word: word, sentence: sentence });
      });
    });
    function linked(index) {
      var here = tokens[index];
      for (var k = 0; k < tokens.length; k++) {
        if (AMBIENT_WORDS.indexOf(tokens[k].word) < 0) continue;
        if (tokens[k].sentence === here.sentence) return true;
      }
      return false;
    }
    var linkedNoise = false;
    var freeNoise = false;
    for (var i = 0; i < tokens.length; i++) {
      if (NOISE_WORDS.indexOf(tokens[i].word) < 0) continue;
      if (linked(i)) linkedNoise = true;
      else freeNoise = true;
    }
    if (freeNoise) return false;
    return linkedNoise;
  }
  function vagueSignal(text) {
    if (hasAny(text, VAGUE_WORDS)) return true;
    for (var i = 0; i < VAGUE_PHRASES.length; i++) if (hasPhrase(text, VAGUE_PHRASES[i])) return true;
    return false;
  }
  function tagText(survey) {
    var tags = survey && (survey.tags || survey.issueTags || survey.issue_tags);
    if (!Array.isArray(tags)) return "";
    return tags.map(function (tag) { return String(tag || ""); }).join(" ");
  }
  function num(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }
  function scoreParts(survey) {
    if (!survey) return { kind: "", score: null, scale: null };
    if (survey.scoreKind === "overall" || survey.overallScore != null || survey.overall_score != null) {
      return {
        kind: "overall",
        score: num(survey.score != null ? survey.score : (survey.overallScore != null ? survey.overallScore : survey.overall_score)),
        scale: num(survey.scale != null ? survey.scale : (survey.overallScale != null ? survey.overallScale : survey.overall_scale))
      };
    }
    if (survey.scoreKind === "itr" || survey.itr != null) {
      var itr = num(survey.itr != null ? survey.itr : survey.score);
      return { kind: "itr", score: itr, scale: itr == null ? null : 10 };
    }
    return { kind: "", score: null, scale: null };
  }
  function isLow(parts) {
    if (!parts || parts.score == null || parts.scale == null) return false;
    if (parts.kind === "itr") return parts.scale === 10 && parts.score >= 0 && parts.score <= 6;
    if (parts.kind === "overall" && parts.scale === 10) return parts.score >= 0 && parts.score <= 6;
    if (parts.kind === "overall" && parts.scale === 5) return parts.score >= 0 && parts.score <= 2;
    return false;
  }
  function isHigh(parts) {
    if (!parts || parts.score == null || parts.scale == null) return false;
    if (parts.scale === 10) return parts.score >= 9;
    if (parts.scale === 5) return parts.score >= 5;
    return false;
  }
  function readsAsComplaint(text) {
    var words = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
    for (var i = 0; i < words.length; i++) {
      if (COMPLAINT_WORDS.indexOf(words[i]) < 0) continue;
      var negated = false;
      var start = Math.max(0, i - 4);
      for (var j = start; j < i; j++) if (NEGATIONS[words[j]]) negated = true;
      if (!negated) return true;
    }
    return false;
  }
  function scoreLabel(parts) {
    if (!parts || parts.score == null || parts.scale == null) return "";
    if (parts.kind === "itr" && parts.scale === 10) return "ITR " + parts.score + " of 10";
    if (parts.kind === "overall") return String(parts.score) + " of " + String(parts.scale);
    return "";
  }
  function chicagoDay(value) {
    if (value == null || value === "") return "";
    var raw = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    var date = new Date(raw);
    if (isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(date);
    } catch (e) { return ""; }
  }
  function addDays(iso, days) {
    var p = String(iso || "").split("-").map(Number);
    var d = new Date(Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1));
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function windowStart(now) {
    return addDays(chicagoDay(now || new Date()), -(WINDOW_DAYS - 1));
  }
  function inWindow(survey, now) {
    if (!survey) return false;
    var start = windowStart(now);
    var end = chicagoDay(now || new Date());
    function inside(day) { return !!day && day >= start && day <= end; }
    return inside(chicagoDay(survey.date || survey.reviewDate || survey.surveyDate)) || inside(chicagoDay(survey.createdAt || survey.created_at));
  }
  function roomOf(survey) {
    var room = String(survey && survey.room != null ? survey.room : "").trim();
    if (!room || room.length > 12 || ROOM_SKIP[fold(room)]) return "";
    if (!/\d/.test(room)) return "";
    if (!/^[A-Za-z0-9-]{1,12}$/.test(room)) return "";
    return room;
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
  function surveyTicketNote(survey) {
    if (!survey || survey.hotel !== "MSPWE") return null;
    var items = survey.surveyIssues || [];
    if (!items.length) return null;
    var ids = [];
    var waiting = false;
    items.forEach(function (item) {
      if (!item) return;
      var n = item.workOrderId != null ? item.workOrderId : item.work_order_id;
      if (n != null && String(n) !== "" && String(n) !== "0") ids.push(String(n));
      else if (String(item.status || "") === "needs_room") waiting = true;
    });
    if (!ids.length && !waiting) return null;
    return { ids: ids, waiting: waiting };
  }
  function surveyTicketSentences(note) {
    var en = [];
    var es = [];
    if (!note) return { en: en, es: es };
    if (note.ids.length === 1) {
      en.push("Work order #" + note.ids[0] + " was created automatically.");
      es.push("La orden de trabajo #" + note.ids[0] + " se creó automáticamente.");
    } else if (note.ids.length > 1) {
      en.push("Work orders #" + note.ids.join(" and #") + " were created automatically.");
      es.push("Las órdenes de trabajo #" + note.ids.join(" y #") + " se crearon automáticamente.");
    }
    if (note.waiting) {
      en.push("Waiting for the room on your Daily Briefing.");
      es.push("Esperando la habitación en tu Resumen diario.");
    }
    return { en: en, es: es };
  }
  function suggest(survey, staff) {
    if (!survey || HOTELS.indexOf(survey.hotel) < 0) return null;
    var comment = commentOf(survey);
    if (!comment) return null;
    var room = roomOf(survey);
    var parts = scoreParts(survey);
    var low = isLow(parts);
    var high = isHigh(parts);
    var blob = comment + " " + tagText(survey);
    var specific = ticketSignal(blob) && !ambientNoiseOnly(blob);
    var vague = !specific && vagueSignal(comment);
    var ticket = specific;
    var praiseWords = hasAny(comment, PRAISE_WORDS);
    var complaint = readsAsComplaint(comment);
    var named = praiseMatches(comment, staff, survey.hotel);
    var apologize = low || specific || (complaint && !high);
    var praise = (praiseWords && !low && !specific && !complaint) ? named : [];
    var followup = null;
    if (apologize) followup = "apologize";
    else if (vague) followup = "more";
    if (!ticket && !praise.length && !followup) return null;
    var en = [];
    var es = [];
    var undecided = [];
    var surveyNote = ticket ? surveyTicketNote(survey) : null;
    var surveyLines = surveyTicketSentences(surveyNote);
    if (surveyNote) {
      en.push.apply(en, surveyLines.en);
      es.push.apply(es, surveyLines.es);
      if (!room && surveyNote.waiting) {
        undecided.push({
          code: "room",
          en: "The room number is not stored, so it cannot be filled in.",
          es: "El número de habitación no está guardado, así que no se puede llenar."
        });
      }
    } else if (ticket && room) {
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
      en.push("The score is low on its own scale, but the comment does not say what to ticket, so no ticket is suggested.");
      es.push("La calificación es baja en su propia escala, pero el comentario no dice qué ticket abrir, así que no se sugiere un ticket.");
      undecided.push({
        code: "ticket-kind",
        en: "A low score does not say whether the follow-up is maintenance or something else.",
        es: "Una calificación baja no dice si el seguimiento es de mantenimiento u otra cosa."
      });
    }
    if (vague && !low) {
      en.push("The comment is not specific, so this is only a request for more information.");
      es.push("El comentario no es concreto, así que esto es solo un pedido de más información.");
    }
    if (praise.length) {
      var names = joinNames(praise);
      en.push("Praise " + names + " only if you decide they earned it. Points are not posted from here.");
      es.push("Elogia a " + names + " solo si decides que lo merecen. Desde aquí no se publican puntos.");
    } else if (named.length && (low || specific || (complaint && !high))) {
      en.push("The comment names " + joinNames(named) + ". Points are not suggested.");
      es.push("El comentario nombra a " + joinNames(named) + ". No se sugieren puntos.");
      undecided.push({
        code: "not-praise",
        en: "A staff name is in the comment, and points are not suggested.",
        es: "Hay un nombre del personal en el comentario, y no se sugieren puntos."
      });
    }
    if (parts.kind !== "itr" && parts.kind !== "overall" && parts.score != null) {
      undecided.push({
        code: "scale",
        en: "The score has no scale, so it is not treated as low.",
        es: "La calificación no tiene escala, así que no se toma como baja."
      });
    }
    if (followup === "apologize") {
      en.push("Follow up with the guest to apologize. This screen does not contact the guest.");
      es.push("Da seguimiento al huésped para disculparte. Esta pantalla no contacta al huésped.");
    } else if (followup === "more") {
      en.push("Follow up with the guest to get more information. This screen does not contact the guest.");
      es.push("Da seguimiento al huésped para pedir más información. Esta pantalla no contacta al huésped.");
    }
    if (!en.length) return null;
    var line = suggestion({ en: en, es: es });
    return {
      id: String(survey.id),
      sourceTable: survey.sourceTable || "",
      sourceId: survey.sourceId != null ? Number(survey.sourceId) : null,
      hotel: survey.hotel,
      date: chicagoDay(survey.date || survey.reviewDate || survey.surveyDate),
      source: sourceOf(survey.source),
      room: room,
      roomKnown: !!room,
      scoreKind: parts.kind,
      scoreLabel: scoreLabel(parts),
      comment: comment,
      ticket: ticket,
      specific: specific,
      praise: praise,
      followup: followup,
      suggestionEn: line.en,
      suggestionEs: line.es,
      undecided: undecided,
      surveyNote: surveyNote
    };
  }
  function sourceOf(value) {
    var text = String(value || "").trim();
    if (!text || text.length > 40) return "";
    if (!/^[A-Za-z0-9 .+-]+$/.test(text)) return "";
    return text;
  }
  function promptsFor(surveys, staff, hotel, now) {
    return (surveys || []).map(function (survey) {
      if (hotel && survey && survey.hotel !== hotel) return null;
      if (!inWindow(survey, now)) return null;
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
  function withoutAck(acks, id) {
    var next = {};
    var drop = String(id || "");
    Object.keys(acks || {}).forEach(function (key) {
      if (key !== drop) next[key] = acks[key];
    });
    return next;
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
    if (row.surveyNote) {
      var status = surveyTicketSentences(row.surveyNote);
      (lang === "es" ? status.es : status.en).forEach(function (line) { lines.push(line); });
    } else if (row.ticket) {
      lines.push(row.roomKnown
        ? tx(lang, "Ticket: room " + row.room + " is stored. Open Guest Issues and type it yourself.", "Ticket: la habitación " + row.room + " está guardada. Abre Quejas de huéspedes y escríbela tú mismo.")
        : tx(lang, "Ticket: look the room up. None is stored on this review.", "Ticket: busca la habitación. Esta reseña no trae ninguna."));
    }
    if (row.praise.length) {
      lines.push(tx(lang, "Praise: " + joinNames(row.praise) + ". Points stay unposted until a GM or AGM approves them somewhere that already does that.", "Elogio: " + joinNames(row.praise) + ". Los puntos siguen sin publicarse hasta que un GM o AGM los apruebe donde eso ya existe."));
    }
    if (row.followup === "apologize") {
      lines.push(tx(lang, "Follow up: apologize. This does not message the guest.", "Seguimiento: discúlpate. Esto no envía un mensaje al huésped."));
    } else if (row.followup === "more") {
      lines.push(tx(lang, "Follow up: get more information. This does not message the guest.", "Seguimiento: pide más información. Esto no envía un mensaje al huésped."));
    }
    return lines;
  }
  function cardInner(row, lang, withButtons, ackReady) {
    var suggestionText = lang === "es" ? row.suggestionEs : row.suggestionEn;
    var meta = [];
    if (row.date) meta.push(row.date);
    if (row.source) meta.push(row.source);
    meta.push(row.roomKnown
      ? tx(lang, "Room " + row.room, "Habitación " + row.room)
      : tx(lang, "No room stored", "Sin habitación guardada"));
    if (row.scoreLabel) meta.push(row.scoreLabel);
    var limits = (row.undecided || []).map(function (item) {
      return "<li>" + esc(lang === "es" ? item.es : item.en) + "</li>";
    }).join("");
    var buttons = "";
    if (withButtons) {
      var open = row.ticket
        ? "<button type=\"button\" class=\"btn\" data-id=\"" + esc(row.id) + "\" onclick=\"HHQReview.openIssue(this.getAttribute('data-id'))\">" +
          esc(tx(lang, "Open guest issues", "Abrir quejas de huéspedes")) + "</button>"
        : "";
      var ack = ackReady
        ? "<button type=\"button\" class=\"btn2\" data-id=\"" + esc(row.id) + "\" onclick=\"HHQReview.ack(this.getAttribute('data-id'))\">" +
          esc(tx(lang, "Acknowledge", "Enterado")) + "</button>"
        : "";
      var stay = ackReady
        ? tx(lang, "This stays until you acknowledge it.", "Sigue aquí hasta que lo marques como enterado.")
        : tx(lang, "This is from the last 7 days. It leaves this list after those 7 days.", "Esto es de los últimos 7 días. Sale de la lista al pasar esos 7 días.");
      buttons = (open || ack ? "<div class=\"rp-acts\">" + open + ack + "</div>" : "") +
        "<p class=\"rp-stay\">" + esc(stay) + "</p>";
    }
    return "<p class=\"rp-meta\">" + esc(meta.join(" · ")) + "</p>" +
      "<p class=\"rp-quote\">“" + esc(row.comment) + "”</p>" +
      "<ul class=\"rp-list\">" + promptLines(row, lang).map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") + "</ul>" +
      "<p class=\"rp-next\">" + esc(suggestionText) + "</p>" +
      (limits ? "<p class=\"rp-limit\">" + esc(tx(lang, "Cannot decide", "No se puede decidir")) + "</p><ul class=\"rp-list\">" + limits + "</ul>" : "") +
      buttons;
  }
  function renderHtml(rows, lang, acks, ackReady) {
    lang = lang === "es" ? "es" : "en";
    var split = splitRows(rows, ackReady ? acks : {});
    if (!split.open.length && !split.done.length) return "";
    var lib = foldLib();
    var open = split.open.map(function (row) {
      return "<article class=\"rp-card\" id=\"rp-" + esc(row.id) + "\">" + cardInner(row, lang, true, !!ackReady) + "</article>";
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
          undo: ackReady ? "HHQReview.undo(this.getAttribute('data-id'))" : "",
          lang: lang
        });
      }).join(""), split.done.length, lang, "reviews");
    }
    return "<section class=\"card db-sec\" id=\"dbReviews\"><h3>" + esc(tx(lang, "Guest reviews", "Comentarios de huéspedes")) + "</h3>" +
      "<p class=\"rp-note\">" + esc(tx(lang, "Suggestions from comments in the last 7 days. Nothing here creates a ticket, posts points, or contacts a guest.", "Sugerencias de comentarios de los últimos 7 días. Aquí no se crea un ticket, no se publican puntos y no se contacta al huésped.")) + "</p>" +
      open + done + "</section>";
  }
  function canSee(model, hotel) {
    if (!model || model.origin !== "live" || model.portfolio) return false;
    var viewed = model.role;
    if (viewed !== "GM" && viewed !== "AGM") return false;
    var signed = model.signedRole || viewed;
    var target = hotel || model.hotel;
    if (!target || HOTELS.indexOf(target) < 0) return false;
    if (model.hotel && model.hotel !== target) return false;
    if (signed === "GM" || signed === "AGM") {
      var own = model.ownHotel || model.hotel;
      return own === target;
    }
    return signed === "Above Property" || signed === "JR Corporate";
  }
  function homeHtml(hotel, model) {
    if (model === undefined) model = liveModel(hotel);
    if (!canSee(model, hotel)) return "";
    var rows = promptsFor(model.surveys, model.staff, hotel || model.hotel, model.now);
    lastRows = rows;
    return renderHtml(rows, model.lang, model.acks, model.ackReady);
  }

  var api = {
    HOTELS: HOTELS,
    WINDOW_DAYS: WINDOW_DAYS,
    suggest: suggest,
    promptsFor: promptsFor,
    inWindow: inWindow,
    scoreParts: scoreParts,
    isLow: isLow,
    renderHtml: renderHtml,
    homeHtml: homeHtml,
    withoutAck: withoutAck,
    canSee: canSee,
    roomOf: roomOf,
    splitRows: splitRows
  };
  var lastRows = [];
  var feed = { hotel: "", rows: null, loading: false, ackReady: false, acks: {} };
  root.ReviewPrompts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function normRole(role) {
    if (role === "gm") return "GM";
    if (role === "agm") return "AGM";
    if (role === "above_property" || role === "JR Corporate") return "Above Property";
    return role || "";
  }
  function previewOn() {
    try { return !!(root.HHQPreview && HHQPreview.active && HHQPreview.active()); } catch (e) { return false; }
  }
  function signedRole() {
    try {
      if (previewOn() && HHQPreview.viewer) return normRole(HHQPreview.viewer().role);
    } catch (e) {}
    try { return normRole(typeof authRole === "function" ? authRole() : ""); } catch (e2) { return ""; }
  }
  function viewedRole() {
    try {
      if (previewOn() && HHQPreview.subject) return normRole(HHQPreview.subject().role);
    } catch (e) {}
    try { return normRole(typeof S !== "undefined" ? S.role : ""); } catch (e2) { return ""; }
  }
  function viewedHotel() {
    try {
      if (previewOn() && HHQPreview.subject && HHQPreview.subject().hotel) return HHQPreview.subject().hotel;
    } catch (e) {}
    try { return (typeof S !== "undefined" && S.hotel) || ""; } catch (e2) { return ""; }
  }
  function portfolioHome() {
    var role = signedRole();
    if (role !== "Above Property") return false;
    if (previewOn()) return false;
    try { return !S.hhqDrill; } catch (e) { return true; }
  }
  function ownHotel() {
    var role = signedRole();
    if (role !== "GM" && role !== "AGM") return "";
    try {
      if (previewOn() && HHQPreview.subject) return HHQPreview.subject().hotel || "";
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
  function liveOn() {
    try { if (typeof authMode !== "undefined" && authMode === "live") return true; } catch (e) {}
    try { if (root.HOTELHQ_CONFIG && String(root.HOTELHQ_CONFIG.mode) === "live") return true; } catch (e2) {}
    return false;
  }
  function mapSurvey(row) {
    return {
      id: "s-" + row.id,
      sourceTable: "guest_surveys",
      sourceId: Number(row.id),
      hotel: row.hotel,
      date: String(row.survey_date || "").slice(0, 10),
      createdAt: row.created_at || "",
      room: row.room || "",
      source: row.source || "",
      comment: row.comment || "",
      scoreKind: "itr",
      itr: row.itr
    };
  }
  function mapReview(row) {
    return {
      id: "r-" + row.id,
      sourceTable: "guest_reviews",
      sourceId: Number(row.id),
      hotel: row.hotel_id,
      date: String(row.review_date || "").slice(0, 10),
      createdAt: row.created_at || "",
      room: row.room_number || "",
      source: row.source || "",
      comment: row.review_text || "",
      scoreKind: "overall",
      score: row.overall_score,
      scale: row.overall_scale,
      tags: row.issue_tags || []
    };
  }
  function ackKey(row) {
    var source = row.source === "guest_reviews" ? "r-" : "s-";
    return source + row.source_id;
  }
  function missingFn(error) {
    var text = String((error && (error.message || error.code)) || "");
    return /does not exist|PGRST202|42883|schema cache/i.test(text);
  }
  function ensureFeed(hotel) {
    if (!liveOn() || !remoteOn() || !hotel) {
      feed = { hotel: hotel || "", rows: [], loading: false, ackReady: false, acks: {} };
      return feed;
    }
    if (feed.hotel === hotel && (feed.rows || feed.loading)) return feed;
    feed = { hotel: hotel, rows: [], loading: true, ackReady: false, acks: {} };
    var start = windowStart(new Date());
    var client = sbClient();
    var surveys = client.from("guest_surveys").select("id,hotel,survey_date,room,source,itr,comment,created_at").eq("hotel", hotel).or("survey_date.gte." + start + ",created_at.gte." + start).limit(200);
    var reviews = client.from("guest_reviews").select("id,hotel_id,room_number,source,review_date,overall_score,overall_scale,review_text,created_at,issue_tags").eq("hotel_id", hotel).or("review_date.gte." + start + ",created_at.gte." + start).limit(200);
    var acks = client.rpc("list_guest_review_prompt_acks", { p_hotel: hotel });
    Promise.all([surveys, reviews, acks]).then(function (res) {
      if (feed.hotel !== hotel) return;
      var sres = res[0] || {}, rres = res[1] || {}, ares = res[2] || {};
      var rows = [];
      if (!sres.error && sres.data) rows = rows.concat(sres.data.map(mapSurvey));
      if (!rres.error && rres.data) rows = rows.concat(rres.data.map(mapReview));
      var map = {};
      var ready = !(ares && ares.error);
      if (ready) {
        (ares.data || []).forEach(function (row) {
          if (!row || row.source_id == null) return;
          map[ackKey(row)] = { by: row.acknowledged_name || "", at: row.acknowledged_at || "" };
        });
      } else if (ares.error && !missingFn(ares.error) && !/Preview only/i.test(String(ares.error.message || ""))) {
        ready = false;
      }
      function publish() {
        if (feed.hotel !== hotel) return;
        feed = { hotel: hotel, rows: rows, loading: false, ackReady: ready, acks: map };
        try { if (typeof render === "function") render(); } catch (e) {}
      }
      var reviewIds = [];
      if (hotel === "MSPWE") {
        rows.forEach(function (row) {
          if (row && row.sourceTable === "guest_reviews" && row.sourceId != null) reviewIds.push(row.sourceId);
        });
      }
      if (!reviewIds.length) { publish(); return; }
      client.from("survey_issue_items").select("review_id,status,work_order_id").in("review_id", reviewIds).then(function (ires) {
        if (feed.hotel !== hotel) return;
        var byId = {};
        if (ires && !ires.error && ires.data) {
          ires.data.forEach(function (item) {
            if (!item || item.review_id == null) return;
            var key = String(item.review_id);
            if (!byId[key]) byId[key] = [];
            byId[key].push({ status: item.status || "", workOrderId: item.work_order_id });
          });
        }
        rows.forEach(function (row) {
          if (!row || row.sourceTable !== "guest_reviews") return;
          var items = byId[String(row.sourceId)];
          if (items && items.length) row.surveyIssues = items;
        });
        publish();
      }, publish);
    }, function () {
      if (feed.hotel !== hotel) return;
      feed.loading = false;
      feed.rows = feed.rows || [];
    });
    return feed;
  }
  function liveModel(hotel) {
    if (!liveOn()) return null;
    var state = ensureFeed(hotel);
    return {
      role: viewedRole(),
      signedRole: signedRole(),
      ownHotel: ownHotel(),
      portfolio: portfolioHome(),
      origin: "live",
      hotel: hotel,
      surveys: state.rows || [],
      staff: staffFor(hotel),
      acks: state.acks || {},
      ackReady: !!state.ackReady,
      lang: langNow()
    };
  }
  api.homeHtml = function (hotel, model) {
    if (model === undefined) model = liveModel(hotel);
    return homeHtml(hotel, model);
  };

  root.HHQReview = {
    openIssue: function (id) {
      if (previewOn()) return;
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
      if (previewOn() || !feed.ackReady) return;
      var row = null;
      lastRows.forEach(function (item) { if (String(item.id) === String(id)) row = item; });
      if (!row || !row.sourceTable || !row.sourceId) return;
      var hotel = viewedHotel();
      var client = sbClient();
      if (!remoteOn() || !client) return;
      client.rpc("acknowledge_guest_review_prompt", { p_source: row.sourceTable, p_source_id: row.sourceId }).then(function (res) {
        if (!res || res.error) return;
        var who = "";
        try { who = (meUser() && meUser().name) || ""; } catch (e) { who = ""; }
        if (feed.hotel === hotel) {
          feed.acks = feed.acks || {};
          feed.acks[String(id)] = { by: who, at: new Date().toISOString() };
        }
        try { if (typeof render === "function") render(); } catch (e2) {}
      }, function () {});
    },
    undo: function (id) {
      if (previewOn() || !feed.ackReady) return;
      var row = null;
      lastRows.forEach(function (item) { if (String(item.id) === String(id)) row = item; });
      if (!row || !row.sourceTable || !row.sourceId) return;
      var hotel = viewedHotel();
      var client = sbClient();
      if (!remoteOn() || !client) return;
      client.rpc("undo_guest_review_prompt", { p_source: row.sourceTable, p_source_id: row.sourceId }).then(function (res) {
        if (!res || res.error) return;
        if (feed.hotel === hotel) feed.acks = withoutAck(feed.acks, id);
        try { if (typeof render === "function") render(); } catch (e2) {}
      }, function () {});
    }
  };

  function paint() {
    var existing = document.getElementById("dbReviews");
    if (existing) return;
    var tab = "";
    try { tab = S.tab || ""; } catch (e) { tab = ""; }
    if (tab !== "home") return;
    var hotel = viewedHotel();
    var html = "";
    try { html = api.homeHtml(hotel) || ""; } catch (e2) { html = ""; }
    if (!html) return;
    var today = document.getElementById("hhqToday");
    var top = document.getElementById("uxHero") || today;
    if (!top) return;
    if (today) today.insertAdjacentHTML("beforebegin", html);
    else top.insertAdjacentHTML("afterbegin", html);
  }
  setTimeout(function () {
    if (typeof render !== "function") return;
    var prev = render;
    root.render = function () {
      var result = prev.apply(this, arguments);
      try { paint(); } catch (e) {}
      return result;
    };
  }, 0);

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
