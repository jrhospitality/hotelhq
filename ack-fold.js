/* Acknowledged items sit behind one button. Opening it shows the full
   rows immediately. The open or closed choice is remembered across render().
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

  function toggleLabel(n, lang, open) {
    var count = " (" + Number(n || 0) + ")";
    var es = lang === "es";
    if (open) return (es ? "Ocultar enterados" : "Hide acknowledged") + count;
    return (es ? "Mostrar enterados" : "Show acknowledged") + count;
  }

  var openKeys = {};

  function groupKey(key) {
    return key == null || key === "" ? "" : String(key);
  }

  function isOpen(key) {
    var id = groupKey(key);
    return !!(id && openKeys[id]);
  }

  function setOpen(key, open) {
    var id = groupKey(key);
    if (!id) return false;
    openKeys[id] = !!open;
    return openKeys[id];
  }

  function toggleKey(key) {
    var id = groupKey(key);
    if (!id) return false;
    openKeys[id] = !openKeys[id];
    return openKeys[id];
  }

  function resetOpen() {
    openKeys = {};
  }

  function undoControl(opts, lang) {
    opts = opts || {};
    if (opts.locked) return '<p class="hhq-ack-locked">' + esc(opts.locked) + "</p>";
    if (!opts.undo) return "";
    var label = lang === "es" ? "Deshacer" : "Undo";
    var id = opts.id == null ? "" : String(opts.id);
    return '<button type="button" class="btn2 hhq-ack-undo" data-id="' + esc(id) + '" onclick="' + esc(opts.undo) + '">' + esc(label) + "</button>";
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
    return '<article class="hhq-ack-row"' + (id ? ' data-ack-id="' + esc(id) + '"' : "") + ">" +
      '<div class="hhq-ack-head">' +
      '<span class="hhq-ack-ico" aria-hidden="true">' + esc(icon) + "</span>" +
      '<span class="hhq-ack-main">' +
      '<span class="hhq-ack-title">' + esc(title) + "</span>" +
      '<span class="hhq-ack-by">' + esc(byline(opts.ack, lang)) + "</span>" +
      "</span>" +
      undoControl(opts, lang) +
      "</div>" +
      '<div class="hhq-ack-full">' + (opts.fullHtml || "") + "</div>" +
      "</article>";
  }

  function applyOpen(group, open) {
    if (!group) return;
    var n = group.getAttribute("data-ack-n") || "0";
    var lang = group.getAttribute("data-ack-lang") || "en";
    group.setAttribute("data-open", open ? "1" : "0");
    var btn = group.querySelector ? group.querySelector(".hhq-ack-toggle") : null;
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    var label = group.querySelector ? group.querySelector(".hhq-ack-label") : null;
    if (label) label.textContent = toggleLabel(n, lang, open);
    var chev = group.querySelector ? group.querySelector(".hhq-ack-chevron") : null;
    if (chev) chev.textContent = open ? "▾" : "▸";
    var panel = group.querySelector ? group.querySelector(".hhq-ack-panel") : null;
    if (panel) {
      if (open) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "");
    }
  }

  function toggle(btn) {
    if (!btn || !btn.getAttribute) return false;
    var key = btn.getAttribute("data-ack-key") || "";
    var open = toggleKey(key);
    var group = btn.closest ? btn.closest(".hhq-ack-group") : null;
    applyOpen(group, open);
    return open;
  }

  function group(rowsHtml, n, lang, key) {
    if (!n) return "";
    var id = groupKey(key);
    var open = !!(id && openKeys[id]);
    var which = lang === "es" ? "es" : "en";
    var panel = '<div class="hhq-ack-panel"' + (open ? "" : " hidden") + ">" + (rowsHtml || "") + "</div>";
    return '<div class="hhq-ack-group" data-ack-key="' + esc(id) + '" data-ack-n="' + esc(String(n)) + '" data-ack-lang="' + which + '" data-open="' + (open ? "1" : "0") + '">' +
      '<button type="button" class="hhq-ack-toggle" data-ack-key="' + esc(id) + '" aria-expanded="' + (open ? "true" : "false") + '" onclick="HHQAckFold.toggle(this)">' +
      '<span class="hhq-ack-chevron" aria-hidden="true">' + (open ? "▾" : "▸") + "</span>" +
      '<span class="hhq-ack-label">' + esc(toggleLabel(n, which, open)) + "</span>" +
      "</button>" + panel + "</div>";
  }

  var CSS = [
    ".hhq-ack-group{margin:8px 0 0;padding-top:8px;border-top:1px solid var(--line,#e2e6ec)}",
    ".hhq-ack-toggle{display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:8px 16px;border:2px solid var(--brand,#0c3d5c);border-radius:999px;background:var(--accent-soft,#e6eef4);color:var(--brand,#0c3d5c);font:inherit;font-weight:800;font-size:15px;line-height:1.2;cursor:pointer;text-align:left}",
    ".hhq-ack-toggle:hover,.hhq-ack-toggle:focus-visible{background:#d5e4ef;outline:2px solid var(--brand,#0c3d5c);outline-offset:2px}",
    ".hhq-ack-chevron{flex:0 0 auto;width:1em;font-weight:800}",
    ".hhq-ack-panel{margin-top:8px}",
    ".hhq-ack-row{color:var(--ink,#1c2430);background:#fff;border:1px solid var(--line,#e2e6ec);border-radius:12px;padding:10px 12px;margin:0 0 8px}",
    ".hhq-ack-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap}",
    ".hhq-ack-ico{flex:0 0 auto;font-weight:800;color:var(--good,#0d7a32)}",
    ".hhq-ack-main{flex:1 1 160px;min-width:0}",
    ".hhq-ack-title{display:block;font-weight:750}",
    ".hhq-ack-by{display:block;margin-top:2px;font-size:13px;font-weight:650;color:var(--muted,#3e4a59)}",
    ".hhq-ack-full{padding-top:6px;color:var(--ink,#1c2430)}",
    ".hhq-ack-full .btn:not(.hhq-ack-undo),.hhq-ack-full button.btn:not(.hhq-ack-undo){display:none}",
    ".hhq-ack-undo,.hhq-ack-full .hhq-ack-undo{display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 auto;min-height:44px;padding:8px 14px;border:2px solid var(--brand,#0c3d5c);border-radius:10px;background:#fff;color:var(--brand,#0c3d5c);font-weight:800}",
    ".hhq-ack-locked{margin:0;flex:1 1 100%;font-size:14px;font-weight:750;color:var(--muted,#3e4a59)}"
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
    toggleLabel: toggleLabel,
    isOpen: isOpen,
    setOpen: setOpen,
    toggleKey: toggleKey,
    resetOpen: resetOpen,
    toggle: toggle,
    isAcked: isAcked,
    ackOf: ackOf,
    split: split,
    compactRow: compactRow,
    group: group,
    css: CSS,
    injectCss: injectCss
  };

  root.HHQAckFold = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined") injectCss();
})(typeof window !== "undefined" ? window : globalThis);
