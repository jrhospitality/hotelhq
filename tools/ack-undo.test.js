const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261222_undo_acknowledgements.sql"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("undo migration clears acknowledgements and leaves the underlying rows", () => {
  assert.match(sql, /undo_mspwe_missed_checklist/);
  assert.match(sql, /set acknowledged_at = null/);
  assert.match(sql, /acknowledged_by = null/);
  assert.match(sql, /private\.is_mgr_of\('MSPWE'\)/);
  assert.match(sql, /undo_work_order_close/);
  assert.match(sql, /delete from public\.work_order_close_acks/);
  assert.match(sql, /undo_guest_review_prompt/);
  assert.match(sql, /delete from public\.guest_review_prompt_acks/);
  assert.match(sql, /guest_review_prompt_leader/);
  assert.match(sql, /undo_hotelkey_reservation/);
  assert.match(sql, /delete from public\.hotelkey_reservation_request_acks/);
  assert.match(sql, /a\.content_hash = q\.content_hash/);
  assert.doesNotMatch(sql, /delete from public\.hotelkey_reservation_requests/i);
  assert.doesNotMatch(sql, /delete from public\.checklist_overdue_notices/i);
  assert.doesNotMatch(sql, /delete from public\.work_orders/i);
  assert.match(sql, /fd_briefing_acks_delete/);
  assert.match(sql, /grant delete on table public\.fd_briefing_acks/);
  assert.match(sql, /undo_my_shift_note/);
  assert.match(sql, /delete from public\.shift_note_acks/);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /undo_acknowledge_alert/);
  assert.match(sql, /pin_reset_requests is not here/);
  assert.doesNotMatch(sql, /drop table /i);
  assert.doesNotMatch(sql, /pin_hash|temporary pin|908172/i);
});

test("alerts and escalations offer undo and keep the fold key", () => {
  assert.match(html, /function undoAlert/);
  assert.match(html, /function undoEsc/);
  assert.match(html, /undo_acknowledge_alert/);
  assert.match(html, /undo:"undoAlert\(this\.getAttribute\('data-id'\)\)"/);
  assert.match(html, /undo:"undoEsc\(this\.getAttribute\('data-id'\)\)"/);
  assert.match(html, /,"alerts"\)/);
  assert.match(html, /,"esc"\)/);
  const wire = fs.readFileSync(path.join(root, "view-preview-wire.js"), "utf8");
  assert.match(wire, /undoAlert/);
  assert.match(wire, /grUndo/);
});
