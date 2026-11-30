/* Compact layout for acknowledged items: one muted row, tap to expand.
   Unacknowledged items stay full-size and stay first. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function chicagoYmd(date) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(date || new Date());
    } catch (e) {
      return "";
    }
  }

  function chicagoDayStartIso(date) {
    var ymd = chicagoYmd(date || new Date());
    if (!ymd) return new Date(Date.now() - 36 * 3600 * 1000).toISOString();
    var candidates = [new Date(ymd + "T00:00:00-06:00"), new Date(ymd + "T00:00:00-05:00")];
    for (var i = 0; i < candidates.length; i++) {
      var at = candidates[i];
      if (isNaN(at.getTime())) continue;
      if (chicagoYmd(at) !== ymd) continue;
      try {
        var hour = new Intl.DateTimeFormat("en-US", {
          timeZone: TZ,
          hour: "2-digit",
          hourCycle: "h23"
        }).format(at);
        if (hour === "00") return at.toISOString();
      } catch (e) {}
    }
    return candidates[0].toISOString();
  }

  function isChicagoToday(iso) {
    if (!iso) return false;
    try { return chicagoYmd(new Date(iso)) === chicagoYmd(new Date()); } catch (e) { return false; }
  }

  function lookLikeName(value) {
    var s = String(value == null ? "" : value).trim();
    if (!s || s.length > 120) return "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return "";
    if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(s)) return "";
    return s;
  }

  function formatAt(value, lang) {
    if (value == null || value === "") return "";
    var raw = String(value);
    var date = new Date(raw);
    if (isNaN(date.getTime())) return raw;
    var es = lang === "es";
    try {
      var time = date.toLocaleTimeString(es ? "es-MX" : "en-US", {
        timeZone: TZ,
        hour: "numeric",
        minute: "2-digit"
      });
      if (isChicagoToday(raw)) return time;
      var day = date.toLocaleDateString(es ? "es-MX" : "en-US", {
        timeZone: TZ,
        month: "short",
        day: "numeric"
      });
      return day + " " + time;
    } catch (e) {
      return raw;
    }
  }

  function ackFields(ack) {
    ack = ack || {};
    return {
      by: lookLikeName(ack.by || ack.acknowledgedBy || ack.acknowledged_by_name || ack.acknowledgedName || ack.acknowledged_name || ack.ackBy),
      at: ack.at || ack.acknowledgedAt || ack.acknowledged_at || ack.ackAt || ""
    };
  }

  function byline(ack, lang) {
    var fields = ackFields(ack);
    var when = formatAt(fields.at, lang);
    var es = lang === "es";
    if (fields.by && when) {
      return es ? ("Enterado por " + fields.by + " a las " + when + " CT") : ("Acknowledged by " + fields.by + " at " + when + " CT");
    }
    if (fields.by) {
      return es ? ("Enterado por " + fields.by) : ("Acknowledged by " + fields.by);
    }
    if (when) {
      return es ? ("Enterado a las " + when + " CT") : ("Acknowledged at " + when + " CT");
    }
    return es ? "Enterado" : "Acknowledged";
  }

  function sectionTitle(n, lang) {
    return (lang === "es" ? "Enterados" : "Acknowledged") + " (" + Number(n || 0) + ")";
  }

  function isAcked(row, acked) {
    if (!row) return false;
    if (row.ack || row.acknowledgedAt || row.acknowledged_at || row.acknowledgedBy || row.acknowledged_by) return true;
    if (acked && acked[String(row.assignmentId != null ? row.assignmentId : row.id)]) return true;
    return false;
  }

  function ackOf(row, acked) {
    if (!row) return null;
    if (row.ack) return row.ack;
    if (row.acknowledgedAt || row.acknowledged_at || row.acknowledgedBy || row.acknowledged_by || row.acknowledged_by_name || row.acknowledgedName) {
      return {
        by: row.acknowledgedBy || row.acknowledged_by_name || row.acknowledgedName || row.acknowledged_name || row.ackBy,
        at: row.acknowledgedAt || row.acknowledged_at || row.ackAt
      };
    }
    if (acked) return acked[String(row.assignmentId != null ? row.assignmentId : row.id)] || null;
    return null;
  }

  function split(rows, acked) {
    var open = [];
    var done = [];
    (rows || []).forEach(function (row) {
      if (isAcked(row, acked)) done.push(row);
      else open.push(row);
    });
    return { open: open, done: done };
  }

  function compactRow(opts) {
    opts = opts || {};
    var lang = opts.lang === "es" ? "es" : "en";
    var icon = opts.icon == null ? "✓" : opts.icon;
    var title = opts.title == null ? "" : String(opts.title);
    var id = opts.id == null ? "" : String(opts.id);
    return '<details class="hhq-ack-row"' + (id ? ' data-ack-id="' + esc(id) + '"' : "") + ">" +
      "<summary>" +
      '<span class="hhq-ack-ico" aria-hidden="true">' + esc(icon) + "</span>" +
      '<span class="hhq-ack-title">' + esc(title) + "</span>" +
      '<span class="hhq-ack-by">' + esc(byline(opts.ack, lang)) + "</span>" +
      "</summary>" +
      '<div class="hhq-ack-full">' + (opts.fullHtml || "") + "</div>" +
      "</details>";
  }

  function group(rowsHtml, n, lang) {
    if (!n) return "";
    return '<details class="hhq-ack-group"><summary>' + esc(sectionTitle(n, lang)) + "</summary>" + (rowsHtml || "") + "</details>";
  }

  var CSS = [
    ".hhq-ack-group{margin:8px 0 0;padding-top:4px;border-top:1px solid #e6e8ee}",
    ".hhq-ack-group>summary,.hhq-ack-row>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;min-height:40px}",
    ".hhq-ack-group>summary::-webkit-details-marker,.hhq-ack-row>summary::-webkit-details-marker{display:none}",
    ".hhq-ack-group>summary{color:#5c6570;font-weight:750;padding:0 2px}",
    ".hhq-ack-group>summary::before{content:'▸';display:inline-block;width:1em;color:#8b93a0}",
    ".hhq-ack-group[open]>summary::before{content:'▾'}",
    ".hhq-ack-row{color:#5c6570;opacity:.78;margin:0;border-radius:8px}",
    ".hhq-ack-row>summary{width:100%;padding:2px 4px;border-radius:8px;flex-wrap:wrap;row-gap:0}",
    ".hhq-ack-row[open]{opacity:1;background:#f7f8fa}",
    ".hhq-ack-ico{flex:0 0 auto;font-weight:800;color:#1a7f37}",
    ".hhq-ack-title{flex:1 1 auto;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:calc(100% - 1.8em)}",
    ".hhq-ack-by{flex:1 1 100%;font-size:12px;font-weight:650;white-space:normal;text-align:left;padding-left:1.7em}",
    ".hhq-ack-full{padding:4px 8px 10px 28px;color:#1d2433;opacity:1}",
    ".hhq-ack-full .btn,.hhq-ack-full button.btn{display:none}"
  ].join("");

  function injectCss() {
    if (typeof document === "undefined") return;
    if (document.getElementById("hhqAckFoldCss")) return;
    var style = document.createElement("style");
    style.id = "hhqAckFoldCss";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  var api = {
    esc: esc,
    chicagoYmd: chicagoYmd,
    chicagoDayStartIso: chicagoDayStartIso,
    isChicagoToday: isChicagoToday,
    lookLikeName: lookLikeName,
    formatAt: formatAt,
    ackFields: ackFields,
    byline: byline,
    sectionTitle: sectionTitle,
    isAcked: isAcked,
    ackOf: ackOf,
    split: split,
    compactRow: compactRow,
    group: group,
    injectCss: injectCss
  };

  root.HHQAckFold = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined") injectCss();
})(typeof window !== "undefined" ? window : globalThis);
