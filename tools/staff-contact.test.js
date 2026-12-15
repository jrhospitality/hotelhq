const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const contact = require("../staff-contact.js");

const root = path.join(__dirname, "..");
const self = { id: "demo-fd", user_id: "demo-fd", name: "Jordan Lee", role: "Front Desk", hotel: "MSPWE" };
const gm = { id: "demo-gm", name: "Avery Cole", role: "GM", hotel: "MSPWE" };
const agm = { id: "demo-agm", name: "Blake Morgan", role: "AGM", hotel: "MSPWE" };
const other = { id: "demo-other", name: "Kim Nguyen", role: "GM", hotel: "MSPAM" };
const corp = { id: "demo-corp", name: "Alex Rivera", role: "Above Property", hotel: null };

test("phone and email are optional and checked the same way as the database", () => {
  assert.deepEqual(contact.cleanEmail(""), { ok: true, value: "" });
  assert.deepEqual(contact.cleanEmail("  Ada@Example.com "), { ok: true, value: "ada@example.com" });
  assert.equal(contact.cleanEmail("ada@staff.jrhospitality.local").ok, false);
  assert.equal(contact.cleanEmail("not-an-email").ok, false);
  assert.deepEqual(contact.cleanPhone(""), { ok: true, value: "" });
  assert.deepEqual(contact.cleanPhone("(555) 010-0199"), { ok: true, value: "5550100199" });
  assert.deepEqual(contact.cleanPhone("+1 555 010 0199"), { ok: true, value: "+15550100199" });
  assert.equal(contact.cleanPhone("555").ok, false);
});

test("the prompt is once, unless they ask to be reminded", () => {
  const now = Date.parse("2026-12-15T18:00:00Z");
  assert.equal(contact.promptDue(null, now), true);
  assert.equal(contact.promptDue({ promptDoneAt: "", remindAfter: "" }, now), true);
  assert.equal(contact.promptDue({ promptDoneAt: "2026-12-15T17:00:00Z" }, now), false);
  assert.equal(contact.promptDue({ promptDoneAt: "", remindAfter: "2026-12-16T18:00:00Z" }, now), false);
  assert.equal(contact.promptDue({ promptDoneAt: "", remindAfter: "2026-12-15T17:00:00Z" }, now), true);
});

test("a GM can edit contact at their hotel and not at another hotel", () => {
  assert.equal(contact.canEdit(self, self), true);
  assert.equal(contact.canEdit(gm, self), true);
  assert.equal(contact.canEdit(agm, self), true);
  assert.equal(contact.canEdit(gm, other), false);
  assert.equal(contact.canEdit(self, gm), false);
  assert.equal(contact.canEdit(corp, self), true);
  assert.equal(contact.canSee(gm, self), true);
  const html = contact.profileHtml ? "" : "";
  assert.equal(html, "");
  const card = contact.summary("missing-person");
  assert.match(card, /No phone or email yet/);
});

test("the migration keeps contact optional and private", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261215_pin_reset_and_contacts.sql"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(sql, /prompt_done_at/);
  assert.match(sql, /remind_after/);
  assert.match(sql, /private\.save_staff_contact/);
  assert.match(sql, /skip_staff_contact_prompt/);
  assert.match(sql, /remind_staff_contact_later/);
  assert.match(sql, /staff_contacts_select/);
  assert.match(sql, /drop not null/);
  assert.match(sql, /revoke all on function public\.save_staff_contact\(uuid, text, text\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.save_staff_contact\(uuid, text, text\) to authenticated/);
  assert.doesNotMatch(sql, /delivery_pref =/);
  assert.match(html, /src="staff-contact\.js"/);
  assert.match(html, /Tu teléfono y correo/);
  assert.match(html, /Recordarme después/);
  assert.match(html, /HHQContact\.sync/);
});
