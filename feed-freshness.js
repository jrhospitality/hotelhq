/* Shared freshness guard for external feeds shown in HotelHQ.
   Out-of-date feed values are hidden and replaced with a small bilingual
   note. Staff-entered HotelHQ data is never hidden. Demo data counts as fresh.
   HotelKey live uses hotelkey_live_heartbeat.last_success_at, or a row's
   observed_at, and is stale after 30 minutes. Daily imports are stale after
   the expected cadence plus a buffer (36 hours). */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";
  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var FEEDS = {
    hotelkey_live: {
      id: "hotelkey_live",
      en: "HotelKey live",
      es: "HotelKey en vivo",
      maxAgeMs: 30 * MINUTE,
      covers: ["occupancy", "room_status", "arrivals", "departures", "in_house", "reservation_activity", "arrival_requests", "housekeeping_assignments"]
    },
    night_audit: {
      id: "night_audit",
      en: "Night audit",
      es: "Auditoría nocturna",
      maxAgeMs: 36 * HOUR
    },
    closed_folio: {
      id: "closed_folio",
      en: "Closed folio",
      es: "Folio cerrado",
      maxAgeMs: 36 * HOUR
    },
    str_fair_share: {
      id: "str_fair_share",
      en: "STR and fair share",
      es: "STR y cuota justa",
      maxAgeMs: 36 * HOUR
    },
    labor_he: {
      id: "labor_he",
      en: "Labor and Hotel Effectiveness",
      es: "Labor y Hotel Effectiveness",
      maxAgeMs: 36 * HOUR
    },
    guest_survey: {
      id: "guest_survey",
      en: "Guest survey",
      es: "Encuesta de huéspedes",
      maxAgeMs: 36 * HOUR
    }
  };
  var MANAGE_ROLES = {
    GM: 1, AGM: 1, "Above Property": 1, "JR Corporate": 1,
    gm: 1, agm: 1, above_property: 1, corporate: 1
  };

  function feedOf(id) {
    if (!id) return null;
    if (typeof id === "object" && id.id) return FEEDS[id.id] || id;
    return FEEDS[id] || null;
  }
  function thresholdMs(id) {
    var feed = feedOf(id);
    return feed && feed.maxAgeMs ? feed.maxAgeMs : 36 * HOUR;
  }
  function isDemo(input) {
    input = input || {};
    if (input.demo === true || input.example === true) return true;
    var origin = String(input.origin || "");
    if (origin === "example" || origin === "demo") return true;
    var mode = String(input.mode || "");
    if (mode === "demo") return true;
    if (mode === "live") return false;
    if (input.cfg && String(input.cfg.mode) === "live") return false;
    if (input.cfg && String(input.cfg.mode) === "demo") return true;
    return false;
  }
  function toDate(value) {
    if (value == null || value === "") return null;
    if (value instanceof Date) {
      return isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === "number" && isFinite(value)) {
      var fromNum = new Date(value);
      return isNaN(fromNum.getTime()) ? null : fromNum;
    }
    var text = String(value).trim();
    if (!text) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      var parts = text.split("-");
      var noon = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 18, 0, 0));
      return isNaN(noon.getTime()) ? null : noon;
    }
    var parsed = new Date(text);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  /* A date-only stamp (audit_date, as_of) is treated as becoming current at
     the start of the next Chicago day, when a daily file would normally be in. */
  function dateOnlyStamp(value, now) {
    var text = String(value == null ? "" : value).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return toDate(value);
    var start = chicagoDayStart(text, now);
    if (!start) return toDate(value);
    return new Date(start.getTime() + 24 * HOUR);
  }
  function chicagoParts(date) {
    try {
      var fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      });
      var parts = fmt.formatToParts(date);
      var bag = {};
      parts.forEach(function (part) {
        if (part.type !== "literal") bag[part.type] = part.value;
      });
      return bag;
    } catch (e) {
      return null;
    }
  }
  function chicagoDayStart(ymd, now) {
    var text = String(ymd || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    var probe = now ? new Date(now.getTime()) : new Date();
    var parts = text.split("-");
    var guess = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
    probe.setTime(guess);
    var bag = chicagoParts(probe);
    if (!bag) return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 6, 0, 0));
    var hour = Number(bag.hour);
    var minute = Number(bag.minute);
    return new Date(probe.getTime() - ((hour * 60 + minute) * MINUTE) - (probe.getSeconds() * 1000) - probe.getMilliseconds());
  }
  function liveStamp(heartbeat, observedAt) {
    var success = heartbeat && (heartbeat.last_success_at || heartbeat.lastSuccessAt);
    var observed = observedAt || (heartbeat && (heartbeat.observed_at || heartbeat.observedAt));
    return toDate(success) || toDate(observed);
  }
  function statusOf(input) {
    input = input || {};
    var feed = feedOf(input.feed || input.id);
    var now = toDate(input.now) || new Date();
    if (isDemo(input)) {
      return { state: "fresh", feed: feed, lastUpdated: toDate(input.lastUpdated || input.last_updated) || now, now: now, demo: true };
    }
    var last = input.lastUpdated != null || input.last_updated != null
      ? toDate(input.lastUpdated || input.last_updated)
      : (input.dateOnly ? dateOnlyStamp(input.dateOnly, now) : liveStamp(input.heartbeat, input.observedAt || input.observed_at));
    if (!last) return { state: "missing", feed: feed, lastUpdated: null, now: now, demo: false };
    var maxAge = input.maxAgeMs != null ? Number(input.maxAgeMs) : thresholdMs(feed);
    var age = now.getTime() - last.getTime();
    if (age > maxAge) return { state: "stale", feed: feed, lastUpdated: last, now: now, demo: false, ageMs: age };
    return { state: "fresh", feed: feed, lastUpdated: last, now: now, demo: false, ageMs: age };
  }
  function isFresh(input) { return statusOf(input).state === "fresh"; }
  function isStale(input) { return statusOf(input).state === "stale"; }
  function formatCt(value, lang) {
    var date = toDate(value);
    if (!date) return "";
    var es = lang === "es";
    try {
      var text = new Intl.DateTimeFormat(es ? "es-MX" : "en-US", {
        timeZone: TZ,
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(date);
      return text.replace(/\s+/g, " ").trim() + " CT";
    } catch (e) {
      return date.toISOString() + " CT";
    }
  }
  function staleNote(lastUpdated, lang) {
    var when = formatCt(lastUpdated, lang);
    var en = when
      ? "Not current, last updated " + formatCt(lastUpdated, "en")
      : "Not current";
    var es = when
      ? "No está actualizado, última actualización " + formatCt(lastUpdated, "es")
      : "No está actualizado";
    var text = lang === "es" ? es : en;
    return { en: en, es: es, text: text };
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function staleNoteHtml(lastUpdated, lang) {
    var note = staleNote(lastUpdated, lang);
    return '<p class="hhq-stale-note">' + esc(note.text) + "</p>";
  }
  function feedLabel(feed, lang) {
    var row = feedOf(feed);
    if (!row) return String(feed || "");
    return lang === "es" ? row.es : row.en;
  }
  function feedIssue(feed, lastUpdated, lang) {
    var label = feedLabel(feed, "en");
    var labelEs = feedLabel(feed, "es");
    var whenEn = formatCt(lastUpdated, "en");
    var whenEs = formatCt(lastUpdated, "es");
    var en = whenEn
      ? "Feed issue: " + label + ", since " + whenEn
      : "Feed issue: " + label;
    var es = whenEs
      ? "Problema de fuente: " + labelEs + ", desde " + whenEs
      : "Problema de fuente: " + labelEs;
    return { en: en, es: es, text: lang === "es" ? es : en, feed: feedOf(feed), lastUpdated: toDate(lastUpdated) };
  }
  function feedIssues(rows, lang) {
    return (rows || []).filter(function (row) {
      return row && isStale(row);
    }).map(function (row) {
      var status = statusOf(row);
      return feedIssue(row.feed || row.id, status.lastUpdated, lang);
    });
  }
  function hideStale(input, value) {
    return isStale(input) ? null : value;
  }
  function valueOrNote(input, value, lang) {
    if (!isStale(input)) return value;
    return staleNote(statusOf(input).lastUpdated, lang).text;
  }
  function canSeeIssues(role) { return !!MANAGE_ROLES[role]; }

  var liveState = { stamps: {}, occupancy: {}, closedBooking: {}, loaded: false, loading: false };
  var demoOverride = null;
  function demoNow() {
    if (typeof demoOverride === "boolean") return demoOverride;
    try {
      if (typeof useRemote === "function" && useRemote()) return false;
    } catch (e) {}
    try {
      if (root.HOTELHQ_CONFIG && String(root.HOTELHQ_CONFIG.mode) === "live") return false;
    } catch (e2) {}
    try {
      if (typeof authMode !== "undefined" && authMode === "live") return false;
    } catch (e3) {}
    return true;
  }
  function stampBag(hotel, feedId) {
    var hotelBag = liveState.stamps[hotel] || {};
    return hotelBag[feedId] || null;
  }
  function isStaleFor(feedId, hotel, now) {
    if (demoNow()) return false;
    var stamp = stampBag(hotel, feedId);
    if (!stamp) return false;
    return isStale({ feed: feedId, lastUpdated: stamp, now: now });
  }
  function lastUpdatedFor(feedId, hotel) {
    return stampBag(hotel, feedId);
  }
  function noteFor(feedId, hotel, lang) {
    if (!isStaleFor(feedId, hotel)) return "";
    return staleNoteHtml(lastUpdatedFor(feedId, hotel), lang);
  }
  function issuesFor(hotels, lang, role) {
    if (!canSeeIssues(role)) return [];
    if (demoNow()) return [];
    var list = Array.isArray(hotels) ? hotels : (hotels ? [hotels] : Object.keys(liveState.stamps));
    var seen = {};
    var out = [];
    list.forEach(function (hotel) {
      var bag = liveState.stamps[hotel] || {};
      Object.keys(FEEDS).forEach(function (id) {
        if (!isStale({ feed: id, lastUpdated: bag[id] })) return;
        var key = id + ":" + String(bag[id]);
        if (seen[key]) return;
        seen[key] = 1;
        var issue = feedIssue(id, bag[id], lang);
        issue.hotel = hotel;
        out.push(issue);
      });
    });
    return out;
  }
  function issuesHtml(hotels, lang, role) {
    var rows = issuesFor(hotels, lang, role);
    if (!rows.length) return "";
    var title = lang === "es" ? "Problema de fuente" : "Feed issue";
    var items = rows.map(function (row) {
      return "<li>" + esc(row.text) + "</li>";
    }).join("");
    return '<section class="card hhq-feed-issue" id="hhqFeedIssue"><h3>' + esc(title) + "</h3><ul>" + items + "</ul></section>";
  }
  function finiteNum(v) {
    if (v == null || v === "") return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function extraBag(extra) {
    if (extra == null || extra === "") return null;
    if (typeof extra === "string") {
      try { extra = JSON.parse(extra); } catch (e) { return null; }
    }
    if (typeof extra !== "object") return null;
    return extra;
  }
  /* Front Desk booked-today box. Counts only, never revenue and never room nights. */
  function bookedTodayFromExtra(extra) {
    var bag = extraBag(extra);
    if (!bag || bag.booked_today == null || bag.booked_today === "") return null;
    var booked = finiteNum(bag.booked_today);
    if (booked == null) return null;
    return {
      booked: booked,
      forToday: finiteNum(bag.booked_today_for_cbd),
      forFuture: finiteNum(bag.booked_today_for_future)
    };
  }
  function chicagoNoon(ymd) {
    var start = chicagoDayStart(ymd);
    if (!start) return toDate(ymd);
    return new Date(start.getTime() + 12 * HOUR);
  }
  function formatAuditDay(ymd, lang) {
    var date = chicagoNoon(ymd);
    if (!date) return "";
    try {
      return new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", {
        timeZone: TZ,
        month: "short",
        day: "numeric",
        year: "numeric"
      }).format(date);
    } catch (e) {
      return String(ymd || "").slice(0, 10);
    }
  }
  /* Closed-day bookings are booked_today minus cancelled_today on that
     business date. They are counts, not room nights, and not the night audit. */
  function bookedCancelledFromExtra(extra) {
    var bag = extraBag(extra);
    if (!bag) return null;
    var booked = finiteNum(bag.booked_today);
    var cancelled = finiteNum(bag.cancelled_today);
    if (booked == null || cancelled == null) return null;
    return { booked: booked, cancelled: cancelled, net: booked - cancelled };
  }
  function businessDateOf(row) {
    return String((row && (row.business_date || row.businessDate)) || "").slice(0, 10);
  }
  function observedTime(row) {
    var date = toDate(row && (row.observed_at || row.observedAt));
    return date ? date.getTime() : 0;
  }
  function chicagoToday(now) {
    var parts = chicagoParts(toDate(now) || new Date());
    if (!parts || !parts.year || !parts.month || !parts.day) return "";
    return parts.year + "-" + parts.month + "-" + parts.day;
  }
  function pickClosedBookings(rows, currentByHotel, now) {
    var calendar = chicagoToday(now);
    var best = {};
    (rows || []).forEach(function (row) {
      if (!row || !row.hotel_id) return;
      var date = businessDateOf(row);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var current = currentByHotel && currentByHotel[row.hotel_id];
      var openDate = current && String(current.businessDate || "").slice(0, 10);
      if (!openDate) openDate = calendar;
      if (!openDate || date >= openDate) return;
      if (!bookedCancelledFromExtra(row.extra)) return;
      var have = best[row.hotel_id];
      if (!have) {
        best[row.hotel_id] = row;
        return;
      }
      var haveDate = businessDateOf(have);
      if (date > haveDate || (date === haveDate && observedTime(row) > observedTime(have))) best[row.hotel_id] = row;
    });
    var out = {};
    Object.keys(best).forEach(function (hotel) {
      var row = best[hotel];
      var counts = bookedCancelledFromExtra(row.extra);
      if (!counts) return;
      out[hotel] = {
        hotel: hotel,
        businessDate: businessDateOf(row),
        observedAt: row.observed_at || row.observedAt || null,
        booked: counts.booked,
        cancelled: counts.cancelled,
        net: counts.net
      };
    });
    return out;
  }
  function formatOccPct(n) {
    n = finiteNum(n);
    if (n == null) return null;
    var rounded = Math.round(n * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)) + "%";
    return rounded.toFixed(1) + "%";
  }
  function fromOccupancyRow(row) {
    if (!row || !row.hotel_id) return null;
    var occ = finiteNum(row.occ_pct != null ? row.occ_pct : row.occ);
    return {
      hotel: row.hotel_id,
      businessDate: row.business_date || row.businessDate || null,
      occ: occ,
      occupied: finiteNum(row.occupied),
      total: finiteNum(row.total_rooms != null ? row.total_rooms : row.total),
      vacant: finiteNum(row.vacant),
      ooo: finiteNum(row.ooo),
      oos: finiteNum(row.oos),
      adr: finiteNum(row.adr),
      arrivals: finiteNum(row.arrivals_expected != null ? row.arrivals_expected : row.arrivals),
      arrivalsRemaining: finiteNum(row.arrivals_remaining != null ? row.arrivals_remaining : row.arrivalsRemaining),
      departures: finiteNum(row.departures_expected != null ? row.departures_expected : row.departures),
      departuresRemaining: finiteNum(row.departures_remaining != null ? row.departures_remaining : row.departuresRemaining),
      inHouse: finiteNum(row.in_house != null ? row.in_house : row.inHouse),
      observedAt: row.observed_at || row.observedAt || null,
      bookedToday: bookedTodayFromExtra(row.extra)
    };
  }
  function occupancyRowRank(row) {
    if (!row) return null;
    var date = String(row.business_date || row.businessDate || "");
    var stamp = toDate(row.observed_at || row.observedAt);
    var hasOcc = finiteNum(row.occ_pct != null ? row.occ_pct : row.occ) != null;
    return { date: date, time: stamp ? stamp.getTime() : 0, hasOcc: hasOcc };
  }
  function betterOccupancyRow(next, have) {
    if (!next) return false;
    if (!have) return true;
    var a = occupancyRowRank(next);
    var b = occupancyRowRank(have);
    if (a.hasOcc !== b.hasOcc) return a.hasOcc;
    if (a.date !== b.date) return a.date > b.date;
    if (a.time !== b.time) return a.time > b.time;
    return false;
  }
  function pickLiveOccupancy(rows) {
    var best = {};
    (rows || []).forEach(function (row) {
      if (!row || !row.hotel_id) return;
      if (betterOccupancyRow(row, best[row.hotel_id])) best[row.hotel_id] = row;
    });
    var out = {};
    Object.keys(best).forEach(function (hotel) {
      var mapped = fromOccupancyRow(best[hotel]);
      if (mapped) out[hotel] = mapped;
    });
    return out;
  }
  function pickDisplayOccupancy(live, fallback, opts) {
    opts = opts || {};
    if (live && finiteNum(live.occ) != null) {
      return {
        source: "live",
        occ: finiteNum(live.occ),
        occupied: finiteNum(live.occupied),
        total: finiteNum(live.total),
        arrivals: finiteNum(live.arrivals),
        arrivalsRemaining: finiteNum(live.arrivalsRemaining),
        departures: finiteNum(live.departures),
        departuresRemaining: finiteNum(live.departuresRemaining),
        adr: finiteNum(live.adr),
        inHouse: finiteNum(live.inHouse),
        businessDate: live.businessDate || null,
        observedAt: live.observedAt || null,
        stale: !!opts.stale
      };
    }
    if (opts.demo && fallback && finiteNum(fallback.occ) != null) {
      return {
        source: "demo",
        occ: finiteNum(fallback.occ),
        arrivals: finiteNum(fallback.arr != null ? fallback.arr : fallback.arrivals),
        departures: finiteNum(fallback.dep != null ? fallback.dep : fallback.departures)
      };
    }
    return null;
  }
  function sbClient() {
    try {
      if (typeof sb !== "undefined" && sb && typeof sb.from === "function") return sb;
    } catch (e) {}
    try {
      if (root.sb && typeof root.sb.from === "function") return root.sb;
    } catch (e2) {}
    return null;
  }
  function hasLiveFeed(hotel) {
    if (!hotel) return false;
    if (liveState.occupancy[hotel]) return true;
    return !!stampBag(hotel, "hotelkey_live");
  }
  function noLiveFeedText(lang) {
    return lang === "es" ? "Sin datos en vivo" : "No live feed";
  }
  function occupancyOf(hotel) {
    if (demoNow()) return null;
    return liveState.occupancy[hotel] || null;
  }
  function closedBookingOf(hotel) {
    if (demoNow()) return null;
    return (liveState.closedBooking && liveState.closedBooking[hotel]) || null;
  }
  function bookedTodayDisplay(hotel, lang, now) {
    if (demoNow()) return null;
    var live = occupancyOf(hotel);
    var box = live && live.bookedToday;
    if (!box || box.booked == null) return null;
    if (isStaleFor("hotelkey_live", hotel, now)) {
      var when = lastUpdatedFor("hotelkey_live", hotel) || live.observedAt;
      return {
        stale: true,
        note: staleNote(when, lang === "es" ? "es" : "en").text,
        noteEn: staleNote(when, "en").text,
        noteEs: staleNote(when, "es").text
      };
    }
    return { stale: false, booked: box.booked, forToday: box.forToday, forFuture: box.forFuture };
  }
  function bookedYesterdayDisplay(hotel, lang, now) {
    if (demoNow()) return null;
    var row = closedBookingOf(hotel);
    if (!row || !row.businessDate || row.net == null) return null;
    var dateEn = formatAuditDay(row.businessDate, "en");
    var dateEs = formatAuditDay(row.businessDate, "es");
    var status = statusOf({ feed: "night_audit", dateOnly: row.businessDate, now: now });
    if (status.state !== "fresh") {
      var when = row.observedAt || chicagoNoon(row.businessDate);
      return {
        hotel: row.hotel,
        businessDate: row.businessDate,
        stale: true,
        dateEn: dateEn,
        dateEs: dateEs,
        note: staleNote(when, lang === "es" ? "es" : "en").text,
        noteEn: staleNote(when, "en").text,
        noteEs: staleNote(when, "es").text
      };
    }
    return {
      hotel: row.hotel,
      businessDate: row.businessDate,
      observedAt: row.observedAt || null,
      stale: false,
      booked: row.booked,
      cancelled: row.cancelled,
      net: row.net,
      dateEn: dateEn,
      dateEs: dateEs
    };
  }
  function occupancyCaption(hotel, lang) {
    var fallback = null;
    try {
      var store = root.S || (typeof S !== "undefined" ? S : null);
      var bag = store && store.h && store.h[hotel];
      fallback = bag && bag.fc && bag.fc[0] ? bag.fc[0] : null;
    } catch (e) { fallback = null; }
    var stale = isStaleFor("hotelkey_live", hotel);
    var last = lastUpdatedFor("hotelkey_live", hotel);
    var picked = pickDisplayOccupancy(occupancyOf(hotel), fallback, {
      stale: stale,
      demo: demoNow()
    });
    if (picked && finiteNum(picked.occ) != null) {
      var value = formatOccPct(picked.occ);
      var counts = (picked.source === "live" && picked.occupied != null && picked.total != null)
        ? value + " (" + picked.occupied + " of " + picked.total + ")"
        : value;
      var note = (picked.source === "live" && stale)
        ? staleNote(last || picked.observedAt, lang).text
        : "";
      return {
        value: value,
        counts: counts,
        source: picked.source,
        stale: !!(picked.source === "live" && stale),
        note: note,
        labelEn: picked.source === "live" ? "Occupancy" : "Example occupancy",
        labelEs: picked.source === "live" ? "Ocupación" : "Ocupación de ejemplo",
        live: picked
      };
    }
    if (demoNow()) return null;
    return {
      value: noLiveFeedText(lang),
      counts: noLiveFeedText(lang),
      source: "none",
      stale: false,
      note: "",
      labelEn: "Occupancy",
      labelEs: "Ocupación",
      live: null
    };
  }
  function occTodayText(hotel) {
    var cap = occupancyCaption(hotel);
    return cap ? cap.value : noLiveFeedText();
  }
  function setStamp(hotel, feedId, value) {
    if (!hotel || !feedId) return;
    if (!liveState.stamps[hotel]) liveState.stamps[hotel] = {};
    var date = toDate(value);
    liveState.stamps[hotel][feedId] = date;
  }
  function latestOf(rows, hotelKey, timeKeys) {
    var best = {};
    (rows || []).forEach(function (row) {
      if (!row) return;
      var hotel = row[hotelKey] || row.hotel || row.hotel_id;
      if (!hotel) return;
      var value = null;
      (timeKeys || []).some(function (key) {
        if (row[key] != null && row[key] !== "") {
          value = row[key];
          return true;
        }
        return false;
      });
      var raw = String(value).trim();
      var date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? dateOnlyStamp(raw) : toDate(value);
      if (!date) return;
      if (!best[hotel] || date.getTime() > best[hotel].getTime()) best[hotel] = date;
    });
    return best;
  }
  function mergeStamps(feedId, byHotel) {
    Object.keys(byHotel || {}).forEach(function (hotel) {
      setStamp(hotel, feedId, byHotel[hotel]);
    });
  }
  function hotelsToLoad() {
    try {
      if (root.HotelScope && HotelScope.hotelsToLoad && typeof authRole === "function" && typeof S !== "undefined") {
        return HotelScope.hotelsToLoad(authRole(), S.hotel).filter(Boolean);
      }
    } catch (e) {}
    try { if (typeof S !== "undefined" && S.hotel) return [S.hotel]; } catch (e2) {}
    return ["MSPWE", "MSPAM", "MSPMS"];
  }
  function langNow() {
    try { return (typeof LANG !== "undefined" && LANG === "es") ? "es" : "en"; } catch (e) { return "en"; }
  }
  function roleNow() {
    try {
      if (typeof authRole === "function") return authRole();
    } catch (e) {}
    try { if (typeof S !== "undefined" && S.role) return S.role; } catch (e2) {}
    return "";
  }
  function hotelNow() {
    try {
      var me = typeof meUser === "function" ? meUser() : null;
      if (me && me.hotel) return me.hotel;
    } catch (e) {}
    try { if (typeof S !== "undefined" && S.hotel) return S.hotel; } catch (e2) {}
    return "";
  }
  function applyOccupancy(rows) {
    (rows || []).forEach(function (row) {
      if (!row || !row.hotel_id) return;
      var stamp = toDate(row.observed_at);
      if (stamp) {
        var have = stampBag(row.hotel_id, "hotelkey_live");
        if (!have || stamp.getTime() > have.getTime()) setStamp(row.hotel_id, "hotelkey_live", stamp);
      }
    });
    var picked = pickLiveOccupancy(rows);
    Object.keys(picked).forEach(function (hotel) {
      liveState.occupancy[hotel] = picked[hotel];
    });
    if (!liveState.closedBooking) liveState.closedBooking = {};
    var closed = pickClosedBookings(rows, picked);
    Object.keys(closed).forEach(function (hotel) {
      liveState.closedBooking[hotel] = closed[hotel];
    });
  }
  function loadLive() {
    if (demoNow()) {
      liveState.loaded = true;
      return Promise.resolve(liveState);
    }
    var client = sbClient();
    if (!client || typeof client.from !== "function") {
      liveState.loaded = true;
      return Promise.resolve(liveState);
    }
    if (liveState.loading) return liveState.loading;
    var hotels = hotelsToLoad();
    function scoped(query, column) {
      if (hotels.length === 1) return query.eq(column, hotels[0]);
      if (hotels.length) return query.in(column, hotels);
      return query;
    }
    function settle(res) { return (res && !res.error && res.data) ? res.data : []; }
    liveState.loading = Promise.all([
      scoped(client.from("hotelkey_live_heartbeat").select("hotel_id,last_success_at,last_run_at,status"), "hotel_id").limit(20),
      scoped(client.from("hotelkey_live_occupancy").select("hotel_id,business_date,occ_pct,occupied,total_rooms,vacant,ooo,oos,adr,arrivals_expected,arrivals_remaining,departures_expected,departures_remaining,in_house,observed_at,extra").order("business_date", { ascending: false }), "hotel_id").limit(60),
      scoped(client.from("night_audit_reports").select("hotel,audit_date,received_at").order("received_at", { ascending: false }), "hotel").limit(30),
      scoped(client.from("ar_ledger_totals").select("hotel,audit_date"), "hotel").limit(40),
      scoped(client.from("ar_closed_folios").select("hotel,audit_date"), "hotel").limit(40),
      scoped(client.from("labor_daily_days").select("hotel_id,work_date,loaded_at").order("loaded_at", { ascending: false }), "hotel_id").limit(40),
      client.from("guest_score_snapshots").select("hotel,as_of,created_at").order("created_at", { ascending: false }).limit(80),
      client.from("guest_score_period_facts").select("hotel,as_of").order("as_of", { ascending: false }).limit(80),
      client.from("revenue_daily_facts").select("hotel,business_date,loaded_at").order("loaded_at", { ascending: false }).limit(40)
    ]).then(function (parts) {
      var beats = settle(parts[0]);
      beats.forEach(function (row) {
        setStamp(row.hotel_id, "hotelkey_live", liveStamp(row));
      });
      applyOccupancy(settle(parts[1]));
      mergeStamps("night_audit", latestOf(settle(parts[2]), "hotel", ["received_at", "audit_date"]));
      var folios = settle(parts[3]).concat(settle(parts[4]));
      mergeStamps("closed_folio", latestOf(folios, "hotel", ["audit_date"]));
      mergeStamps("labor_he", latestOf(settle(parts[5]), "hotel_id", ["loaded_at", "work_date"]));
      var surveys = settle(parts[6]);
      var periods = settle(parts[7]);
      mergeStamps("guest_survey", latestOf(surveys, "hotel", ["created_at", "as_of"]));
      if (!Object.keys(liveState.stamps).some(function (hotel) { return liveState.stamps[hotel].guest_survey; })) {
        mergeStamps("guest_survey", latestOf(periods, "hotel", ["as_of"]));
      }
      mergeStamps("str_fair_share", latestOf(settle(parts[8]), "hotel", ["loaded_at", "business_date"]));
      liveState.loaded = true;
      liveState.loading = null;
      return liveState;
    }, function () {
      liveState.loaded = true;
      liveState.loading = null;
      return liveState;
    });
    return liveState.loading;
  }
  function injectAfterHeading(html, extra) {
    if (!extra) return html;
    var text = String(html || "");
    var i = text.indexOf("</h2>");
    if (i >= 0) return text.slice(0, i + 5) + extra + text.slice(i + 5);
    return extra + text;
  }
  function scrubKpis(html, hotel, lang) {
    var out = String(html || "");
    if (isStaleFor("hotelkey_live", hotel)) {
      var note = esc(staleNote(lastUpdatedFor("hotelkey_live", hotel), lang).text);
      out = out.replace(/<b>([^<]*)<\/b>Occ today/g, "<b>$1</b><small class=\"hhq-stale-note\">" + note + "</small>Occ today");
      out = out.replace(/<b>([^<]*)<\/b>Arrivals/g, "<b>$1</b><small class=\"hhq-stale-note\">" + note + "</small>Arrivals");
    }
    if (isStaleFor("labor_he", hotel)) {
      var laborNote = esc(staleNote(lastUpdatedFor("labor_he", hotel), lang).text);
      out = out.replace(/<b([^>]*)>([^<]*)<\/b>Labor var hrs/g, "<b class=\"hhq-stale-note\">" + laborNote + "</b>");
    }
    return out;
  }
  var wrapped = false;
  function wrapViews() {
    if (wrapped || typeof V === "undefined") return;
    if (typeof V.home === "function" && !V.home._hhqFresh) {
      var prevHome = V.home;
      V.home = function () {
        var html = prevHome.apply(this, arguments) || "";
        var hotel = hotelNow();
        var lang = langNow();
        var role = roleNow();
        html = scrubKpis(html, hotel, lang);
        var alert = issuesHtml(canSeeIssues(role) && role === "Above Property" ? hotelsToLoad() : hotel, lang, role);
        return injectAfterHeading(html, alert);
      };
      V.home._hhqFresh = true;
    }
    if (typeof V.rooms === "function" && !V.rooms._hhqFresh) {
      var prevRooms = V.rooms;
      V.rooms = function () {
        var html = prevRooms.apply(this, arguments) || "";
        var hotel = hotelNow();
        var lang = langNow();
        var note = noteFor("hotelkey_live", hotel, lang);
        if (!note) return html;
        var banner = '<div class="card hhq-stale-banner" id="hhqRoomFresh">' + note + "</div>";
        return injectAfterHeading(html, banner);
      };
      V.rooms._hhqFresh = true;
    }
    wrapped = true;
  }
  function paint() {
    try { if (typeof render === "function") render(); } catch (e) {}
  }
  function install() {
    if (typeof document === "undefined") return;
    if (!document.getElementById("hhqFreshCss")) {
      var css = document.createElement("style");
      css.id = "hhqFreshCss";
      css.textContent = [
        ".hhq-stale-note{margin:0;color:#55606f;font-size:12px;font-weight:700;line-height:1.35}",
        ".hhq-stale-banner{background:#f7f8fa}",
        ".hhq-feed-issue{background:#fff8e6;border:1px solid #f0e2d6}",
        ".hhq-feed-issue h3{margin:0 0 6px}",
        ".hhq-feed-issue ul{margin:0;padding-left:18px}",
        ".hhq-feed-issue li{margin:2px 0;color:#3d4a5c;font-size:13px;font-weight:650}"
      ].join("");
      document.head.appendChild(css);
    }
    wrapViews();
    if (typeof hydrate === "function" && !hydrate._hhqFresh) {
      var prevHydrate = hydrate;
      hydrate = async function () {
        var out = await prevHydrate.apply(this, arguments);
        try { await loadLive(); } catch (e) {}
        return out;
      };
      hydrate._hhqFresh = true;
    }
    if (!demoNow()) {
      loadLive().then(function () { wrapViews(); paint(); }).catch(function () {});
    }
  }

  var api = {
    TZ: TZ,
    FEEDS: FEEDS,
    feedOf: feedOf,
    thresholdMs: thresholdMs,
    isDemo: isDemo,
    toDate: toDate,
    dateOnlyStamp: dateOnlyStamp,
    liveStamp: liveStamp,
    statusOf: statusOf,
    isFresh: isFresh,
    isStale: isStale,
    formatCt: formatCt,
    staleNote: staleNote,
    staleNoteHtml: staleNoteHtml,
    feedLabel: feedLabel,
    feedIssue: feedIssue,
    feedIssues: feedIssues,
    hideStale: hideStale,
    valueOrNote: valueOrNote,
    canSeeIssues: canSeeIssues,
    demoNow: demoNow,
    isStaleFor: isStaleFor,
    lastUpdatedFor: lastUpdatedFor,
    noteFor: noteFor,
    issuesFor: issuesFor,
    issuesHtml: issuesHtml,
    sbClient: sbClient,
    hasLiveFeed: hasLiveFeed,
    noLiveFeedText: noLiveFeedText,
    occupancyOf: occupancyOf,
    closedBookingOf: closedBookingOf,
    bookedTodayDisplay: bookedTodayDisplay,
    bookedYesterdayDisplay: bookedYesterdayDisplay,
    formatAuditDay: formatAuditDay,
    formatOccPct: formatOccPct,
    fromOccupancyRow: fromOccupancyRow,
    bookedTodayFromExtra: bookedTodayFromExtra,
    bookedCancelledFromExtra: bookedCancelledFromExtra,
    pickClosedBookings: pickClosedBookings,
    pickLiveOccupancy: pickLiveOccupancy,
    pickDisplayOccupancy: pickDisplayOccupancy,
    occupancyCaption: occupancyCaption,
    occTodayText: occTodayText,
    applyOccupancyRows: applyOccupancy,
    setStamp: setStamp,
    loadLive: loadLive,
    install: install,
    resetLive: function () {
      liveState = { stamps: {}, occupancy: {}, closedBooking: {}, loaded: false, loading: false };
      demoOverride = null;
    },
    _setDemoNow: function (value) {
      demoOverride = (value == null) ? null : !!value;
    },
    _state: function () { return liveState; }
  };
  root.FeedFreshness = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  install();
  setTimeout(function () { wrapViews(); }, 0);
})(typeof window !== "undefined" ? window : globalThis);
