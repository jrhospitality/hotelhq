const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dates = require("../work-order-dates.js");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261201_work_order_updated_at.sql"), "utf8");
const photos = fs.readFileSync(path.join(root, "photos-live.js"), "utf8");

const created = "2026-11-01T21:02:00.000Z";
const closed = "2026-11-23T15:03:00.000Z";
const changed = "2026-12-01T15:22:00.000Z";
const ES = { "Date created": "Fecha de creación", "Date updated": "Fecha de actualización" };

function withI18n(dict, fn) {
  global.I18N = { es: dict };
  try { return fn(); }
  finally { delete global.I18N; }
}

test("Chicago formatting uses America/Chicago in English and Spanish", () => {
  assert.equal(dates.TZ, "America/Chicago");
  assert.equal(dates.formatWhen(changed, "en"), "Dec 1, 2026, 9:22 AM");
  assert.equal(dates.formatWhen(changed, "es"), "1 dic 2026, 9:22 a.m.");
  assert.equal(dates.formatWhen("2026-07-01T15:22:00.000Z", "en"), "Jul 1, 2026, 10:22 AM");
  assert.equal(dates.formatWhen("", "en"), "");
  assert.equal(dates.formatWhen("not-a-date", "es"), "");
});

test("Date created comes only from created_at, and a missing time stays blank", () => {
  const shown = dates.html({ createdAt: created }, "en");
  assert.match(shown, /Date created/);
  assert.match(shown, /Nov 1, 2026, 3:02 PM/);
  assert.doesNotMatch(shown, /Date updated/);
  assert.equal(dates.html({ at: created, doneAt: closed, comments: [{ at: changed }] }, "en"), "");
  assert.equal(dates.html({}, "en"), "");
  assert.equal(dates.createdIso({ created_at: created }), created);
  assert.equal(dates.createdIso({ at: created }), "");
});

test("Date updated appears only when a stored change is later than creation", () => {
  const same = dates.html({ createdAt: created, updatedAt: created }, "en");
  assert.match(same, /Date created/);
  assert.doesNotMatch(same, /Date updated/);

  const open = dates.updatedChoice({ created_at: created, updated_at: null, closed_at: null, at: changed });
  assert.equal(open, null);

  const edited = dates.updatedChoice({ createdAt: created, updatedAt: changed, closedAt: null });
  assert.deepEqual(edited, { iso: changed, source: "updated_at" });
  const editedHtml = withI18n(ES, () => dates.html({ createdAt: created, updatedAt: changed }, "es"));
  assert.match(editedHtml, /Fecha de creación/);
  assert.match(editedHtml, /Fecha de actualización/);
  assert.doesNotMatch(editedHtml, />Date created</);
  assert.doesNotMatch(editedHtml, />Date updated</);
  assert.match(editedHtml, /Fecha de actualización<\/span> <span class="raw">1 dic 2026, 9:22 a\.m\./);
  const custom = withI18n({ "Date created": "Creada el", "Date updated": "Actualizada el" }, () => dates.html({ createdAt: created }, "es"));
  assert.match(custom, /Creada el/);
  assert.doesNotMatch(custom, /Fecha de creación/);

  const done = dates.updatedChoice({ createdAt: created, closedAt: closed });
  assert.deepEqual(done, { iso: closed, source: "closed_at" });
  assert.match(dates.html({ createdAt: created, closedAt: closed }, "en"), /Nov 23, 2026, 9:03 AM/);

  const newerEdit = dates.updatedChoice({ createdAt: created, updatedAt: changed, closedAt: closed });
  assert.deepEqual(newerEdit, { iso: changed, source: "updated_at" });

  assert.equal(dates.updatedChoice({ createdAt: created, updatedAt: "2026-10-01T00:00:00.000Z" }), null);
  assert.equal(dates.updatedChoice({ createdAt: created, closedAt: created }), null);
});

test("the work-order card and the GM open list both print the date block", () => {
  assert.match(html, /function woDatesHtml\(w\)/);
  assert.match(html, /HHQWoDates\.html\(w,lang\)/);
  assert.match(html, /\$\{woDatesHtml\(w\)\}/);
  const card = html.slice(html.indexOf("wo(){"), html.indexOf("pm(){"));
  const home = html.slice(html.indexOf("home(){"), html.indexOf("rooms(){"));
  assert.match(card, /woDatesHtml\(w\)/);
  assert.match(home, /woDatesHtml\(w\)/);
  assert.match(html, /"Date created":"Fecha de creación"/);
  assert.match(html, /"Date updated":"Fecha de actualización"/);
  assert.match(html, /createdAt:w\.created_at\|\|"",updatedAt:w\.updated_at\|\|"",closedAt:w\.closed_at\|\|""/);
  const body = html.slice(html.indexOf("function woBody"), html.indexOf("function inspBody"));
  assert.doesNotMatch(body, /created_at|updated_at|closed_at/);
  assert.match(html, /<script src="work-order-dates.js"><\/script>/);
  assert.match(html, /bx\("Date created","Fecha de creación"\),c=>qt\(c,"\.wo-created \.raw"\)/);
  assert.match(html, /bx\("Date updated","Fecha de actualización"\),c=>qt\(c,"\.wo-updated \.raw"\)/);
});

test("the migration adds updated_at and does not rewrite existing work orders", () => {
  assert.match(sql, /add column if not exists updated_at timestamptz/);
  assert.match(sql, /new\.updated_at := pg_catalog\.now\(\)/);
  assert.match(sql, /new\.status/);
  assert.match(sql, /new\.description/);
  assert.match(sql, /new\.photo_paths/);
  assert.match(sql, /entity_type is distinct from 'work_order'/);
  assert.match(sql, /coalesce\(new\.stale, false\)/);
  assert.match(sql, /revoke update \(updated_at\)/);
  assert.doesNotMatch(sql, /^\s*delete\b/im);
  assert.doesNotMatch(sql, /update public\.work_orders\s+set(?! updated_at)/i);
  assert.doesNotMatch(sql, /set updated_at = created_at/i);
  assert.doesNotMatch(sql, /set updated_at = closed_at/i);
});

test("a persisted work-order photo can carry the server upload time forward", () => {
  assert.match(photos, /HHQWoDates\.rememberPhoto/);
  assert.match(photos, /uploaded_at/);
  assert.doesNotMatch(photos, /rememberPhoto\([^)]*new Date\(\)/);
});
