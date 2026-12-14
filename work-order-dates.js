/* Work-order dates. Date created is the stored created_at only.
   Date updated is a later stored change: updated_at when status, description,
   or a photo changed after creation, otherwise closed_at when that close
   time is later than creation. A local clock, a comment that never left
   this device, or a time equal to creation is not shown as Date updated. */
(function (root) {
  "use strict";

  var TZ = "America/Chicago";

  function ms(value) {
    if (value == null || value === "") return null;
    var n = Date.parse(value);
    return isNaN(n) ? null : n;
  }

  function first(row, keys) {
    var i;
    if (!row) return "";
    for (i = 0; i < keys.length; i++) {
      if (row[keys[i]]) return String(row[keys[i]]);
    }
    return "";
  }

  function createdIso(row) {
    var value = first(row, ["createdAt", "created_at"]);
    return ms(value) == null ? "" : value;
  }

  function laterIso(row, keys, created) {
    var value = first(row, keys);
    var t = ms(value);
    if (t == null || created == null || t <= created) return "";
    return value;
  }

  function updatedChoice(row) {
    var created = ms(createdIso(row));
    var updated = laterIso(row, ["updatedAt", "updated_at"], created);
    var closed = laterIso(row, ["closedAt", "closed_at"], created);
    if (!updated && !closed) return null;
    if (updated && (!closed || ms(updated) >= ms(closed))) return { iso: updated, source: "updated_at" };
    return { iso: closed, source: "closed_at" };
  }

  function formatWhen(iso, lang) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    var locale = lang === "es" ? "es-MX" : "en-US";
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: TZ,
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(d);
    } catch (e) {
      return "";
    }
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function i18nEs() {
    var dict = null;
    try {
      if (typeof I18N !== "undefined" && I18N && I18N.es) dict = I18N.es;
    } catch (e) {}
    if (!dict && root.I18N && root.I18N.es) dict = root.I18N.es;
    return dict || null;
  }

  function label(en, lang) {
    if (lang !== "es") return en;
    var dict = i18nEs();
    if (dict && dict[en]) return dict[en];
    if (typeof t === "function") {
      try {
        var hit = t(en);
        if (hit && hit !== en) return hit;
      } catch (e2) {}
    }
    return en;
  }

  function rememberPhoto(row, iso) {
    var tms = ms(iso);
    if (!row || tms == null) return false;
    var created = ms(createdIso(row));
    if (created != null && tms <= created) return false;
    row.updatedAt = String(iso);
    return true;
  }

  function html(row, lang) {
    var created = createdIso(row);
    var updated = updatedChoice(row);
    var bits = [];
    var createdLabel = label("Date created", lang);
    var updatedLabel = label("Date updated", lang);
    if (created) {
      var createdText = formatWhen(created, lang);
      if (createdText) bits.push('<div class="wo-when wo-created"><span>' + esc(createdLabel) + '</span> <span class="raw">' + esc(createdText) + "</span></div>");
    }
    if (updated) {
      var updatedText = formatWhen(updated.iso, lang);
      if (updatedText) bits.push('<div class="wo-when wo-updated"><span>' + esc(updatedLabel) + '</span> <span class="raw">' + esc(updatedText) + "</span></div>");
    }
    return bits.length ? '<div class="wo-when-block">' + bits.join("") + "</div>" : "";
  }

  var api = {
    TZ: TZ,
    createdIso: createdIso,
    updatedChoice: updatedChoice,
    formatWhen: formatWhen,
    rememberPhoto: rememberPhoto,
    html: html
  };

  root.HHQWoDates = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
