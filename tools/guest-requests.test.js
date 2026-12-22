const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");
const crypto = require("node:crypto");
const gr = require("../guest-requests.js");

const root = path.join(__dirname, "..");
const TODAY = "2026-11-25";
const NOW = "2026-11-25T21:30:00.000Z";
const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261125_hotelkey_reservation_requests.sql"), "utf8");
const desk = { id: "mspwe-fd", role: "Front Desk", hotel: "MSPWE", name: "Jordan Lee" };
const agm = { id: "mspwe-agm", role: "AGM", hotel: "MSPWE", name: "Blake Morgan" };
const gm = { id: "mspwe-gm", role: "GM", hotel: "MSPWE", name: "Avery Cole" };
const corp = { id: "demo-corp-1", role: "Above Property", hotel: "MSPWE", name: "Alex Rivera" };
const other = { id: "mspam-fd", role: "Front Desk", hotel: "MSPAM", name: "Kim Nguyen" };
const hk = { id: "mspwe-hk", role: "Housekeeping", hotel: "MSPWE", name: "Grace Patel" };

function hashOf(kind, preferenceId, name, category, text) {
  return crypto.createHash("sha256").update([kind, preferenceId, name, category, text].join("\u001f"), "utf8").digest("hex");
}

test("content hash matches sha256 of the stored fields", () => {
  assert.equal(gr.sha256hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const line = {
    kind: "remarks",
    preferenceId: "",
    preferenceName: "",
    category: "",
    text: "EXAMPLE: high floor if one is open."
  };
  assert.equal(gr.contentHash(line), hashOf(line.kind, "", "", "", line.text));
  assert.equal(gr.contentHash(Object.assign({}, line, { text: "  " + line.text + " " })), gr.contentHash(line));
});

test("demo lines are example-only and group arrivals apart from in-house", () => {
  const model = gr.demoModel("MSPWE", TODAY);
  assert.equal(model.example, true);
  assert.ok(model.lines.length >= 8);
  model.lines.forEach((line) => {
    assert.equal(line.example, true);
    assert.equal(line.hotel, "MSPWE");
    assert.match(line.confirmation, /^EX-MSPWE-/);
    assert.match(line.reservationId, /^ex-mspwe-/);
    assert.doesNotMatch(line.text + line.preferenceName, /@|phone|555-/);
  });
  const arrivals = model.lines.filter((line) => gr.groupOf(line, TODAY) === "arrival");
  const inhouse = model.lines.filter((line) => line.status === "CHECKED_IN");
  assert.ok(arrivals.some((line) => line.kind === "preference" && line.preferenceName === "Late checkout"));
  assert.ok(arrivals.some((line) => line.kind === "remarks"));
  assert.ok(arrivals.some((line) => line.kind === "booking_remarks"));
  assert.ok(inhouse.length >= 3);
  inhouse.forEach((line) => assert.equal(gr.groupOf(line, TODAY), ""));
  assert.equal(model.lines.some((line) => line.preferenceName === "Quiet room" && gr.groupOf(line, TODAY) === ""), true);
  assert.equal(model.lines.some((line) => line.status === "CHECKED_OUT" && line.active === false), true);
  const pillows = model.lines.find((line) => line.preferenceId === "ex-pillow");
  assert.equal(gr.isAcknowledged(pillows, model.acks), true);
  const cards = gr.arrivalCards(model);
  assert.equal(cards.length, 3);
  assert.ok(gr.unackedCount(model) > 0);
  assert.equal(gr.unackedCount(model), cards.length);
});

test("front desk, GM, AGM, and corporate can acknowledge; housekeeping cannot", () => {
  const model = gr.demoModel("MSPWE", TODAY);
  const open = model.lines.find((line) => line.kind === "remarks" && gr.groupOf(line, TODAY) === "arrival");
  assert.equal(gr.canSeeHome("Front Desk"), true);
  assert.equal(gr.canSeeHome("GM"), true);
  assert.equal(gr.canSeeHome("AGM"), true);
  ["Above Property", "JR Corporate", "above_property", "corporate"].forEach((role) => {
    assert.equal(gr.canSeeHome(role), false, role);
  });
  assert.equal(gr.canSeeHome("Housekeeping"), false);
  assert.equal(gr.canSeeHome("Housekeeper"), false);
  assert.equal(gr.acknowledge(model, open.id, hk, "", NOW).ok, false);
  assert.equal(gr.acknowledge(model, open.id, other, "", NOW).error, "denied");
  [desk, agm, gm, corp].forEach((actor) => {
    const result = gr.acknowledge(model, open.id, actor, "EXAMPLE note", NOW);
    assert.equal(result.ok, true);
    assert.equal(result.ack.acknowledgedName, actor.name);
    assert.equal(result.ack.note, "EXAMPLE note");
    assert.equal(gr.isAcknowledged(open, result.model.acks), true);
    assert.equal(gr.unackedCount(result.model), gr.unackedCount(model) - 1);
  });
  const again = gr.acknowledge(gr.acknowledge(model, open.id, desk, "", NOW).model, open.id, desk, "Added later", NOW);
  assert.equal(again.ok, true);
  assert.equal(again.ack.note, "Added later");
  const back = gr.unacknowledge(again.model, open.id);
  assert.equal(back.ok, true);
  assert.equal(gr.isAcknowledged(open, back.model.acks), false);
  assert.equal(gr.unacknowledge(back.model, open.id).error, "missing");
  const shown = gr.cardHtml(again.model, { example: true, lang: "en", actor: desk });
  assert.match(shown, /Deshacer|Undo/);
  assert.match(shown, /Show acknowledged \(/);
});

test("a changed remark needs a new acknowledgment and a dropped stay stays on file", () => {
  const model = gr.demoModel("MSPWE", TODAY);
  const remark = model.lines.find((line) => line.kind === "remarks" && line.reservationId === "ex-mspwe-a");
  const acked = gr.acknowledge(model, remark.id, desk, "", NOW);
  const snapshot = acked.model.lines.filter((line) => {
    return line.hotel === "MSPWE" && line.active && line.id !== remark.id && line.preferenceId !== "ex-quiet";
  }).map((line) => ({
    reservation_id: line.reservationId,
    confirmation: line.confirmation,
    room: line.room,
    arrival: line.arrival,
    departure: line.departure,
    status: line.status,
    kind: line.kind,
    preference_id: line.preferenceId,
    preference_name: line.preferenceName,
    category: line.category,
    text: line.text
  }));
  snapshot.push({
    reservation_id: remark.reservationId,
    confirmation: remark.confirmation,
    room: "119",
    arrival: remark.arrival,
    departure: remark.departure,
    status: remark.status,
    kind: "remarks",
    text: "EXAMPLE: different sample wording."
  });
  const next = gr.applySnapshot(acked.model.lines, acked.model.acks, snapshot, "MSPWE", NOW);
  const updated = next.lines.find((line) => line.id === remark.id);
  assert.equal(updated.room, "119");
  assert.equal(updated.text, "EXAMPLE: different sample wording.");
  assert.notEqual(updated.contentHash, remark.contentHash);
  assert.equal(gr.isAcknowledged(updated, next.acks), false);
  assert.equal(next.acks.length, acked.model.acks.length);
  const quiet = next.lines.find((line) => line.preferenceId === "ex-quiet");
  assert.equal(quiet.active, false);
  assert.ok(next.lines.some((line) => line.id === quiet.id));
  const rejected = gr.applySnapshot(next.lines, next.acks, [{ kind: "nope" }], "MSPWE", NOW);
  assert.equal(rejected.rejected, true);
  assert.equal(rejected.lines.filter((line) => line.active).length, next.lines.filter((line) => line.active).length);
  const cleared = gr.applySnapshot(next.lines, next.acks, [], "MSPWE", NOW);
  assert.equal(cleared.seen, true);
  assert.equal(cleared.lines.filter((line) => line.hotel === "MSPWE" && line.active).length, 0);
  assert.equal(cleared.lines.length, next.lines.length);
});

test("the home card is bilingual, labeled EXAMPLE, and offers one-tap acknowledge", () => {
  const model = gr.demoModel("MSPWE", TODAY);
  const acked = gr.acknowledge(model, "ex-mspwe-b", desk, "", NOW);
  const en = gr.cardHtml(acked.model, { example: true, lang: "en", actor: desk });
  const es = gr.cardHtml(acked.model, { example: true, lang: "es", actor: desk });
  assert.match(en, /id="greqHome"/);
  assert.doesNotMatch(en, /id="grHome"/);
  assert.match(en, /Arrival requests/);
  assert.doesNotMatch(en, /In-house/);
  assert.match(en, /EXAMPLE/);
  assert.match(en, /No real guests/);
  assert.match(en, /Late checkout/);
  assert.match(en, /Acknowledge/);
  assert.match(en, /Show acknowledged \(/);
  assert.match(en, /hhq-ack-undo/);
  assert.match(en, /grUndo/);
  assert.match(en, /Rm 118/);
  assert.match(en, /EX-MSPWE-01/);
  assert.match(en, /Rm 128/);
  assert.doesNotMatch(en, /Quiet room/);
  assert.doesNotMatch(en, /checked out sample/);
  assert.doesNotMatch(en, /Extra pillows/);
  assert.doesNotMatch(en, /Hotel Collect Booking/);
  assert.match(es, /Solicitudes de llegada/);
  assert.doesNotMatch(es, /En casa/);
  assert.match(es, /EJEMPLO/);
  assert.match(es, /Confirmar/);
  assert.match(es, /No hay huéspedes reales/);
  const hidden = gr.cardHtml(model, { example: true, lang: "en", actor: hk });
  assert.equal(gr.canSeeHome(hk.role), false);
  assert.doesNotMatch(hidden, /onclick="grAck/);
  assert.equal(gr.cardHtml(gr.demoModel("MSPAM", TODAY), { example: true, lang: "en", actor: other }).includes("EX-MSPWE-"), false);
});

test("migration is additive, hotel-scoped, and keeps the device-token ingest", () => {
  assert.match(sql, /create table if not exists public\.hotelkey_reservation_requests/);
  assert.match(sql, /create table if not exists public\.hotelkey_reservation_request_acks/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /private\.my_hotels\(\)/);
  assert.match(sql, /'front_desk', 'gm', 'agm'/);
  assert.match(sql, /grant select on table public\.hotelkey_reservation_requests to authenticated/);
  assert.match(sql, /grant execute on function public\.acknowledge_hotelkey_request\(bigint, text\) to authenticated/);
  assert.match(sql, /grant execute on function public\.hotelkey_live_ingest\(text, jsonb\) to anon, authenticated/);
  assert.match(sql, /revoke all on function public\.acknowledge_hotelkey_request\(bigint, text\) from public, anon/);
  assert.match(sql, /revoke all on function private\.hotelkey_live_save_requests\(text, jsonb, timestamptz\) from public, anon/);
  assert.match(sql, /p -> 'requests'/);
  assert.match(sql, /extensions\.digest/);
  assert.match(sql, /E'\\x1f'/);
  assert.match(sql, /on conflict \(hotel, reservation_id, kind, preference_id\)/);
  assert.match(sql, /set active = false/);
  assert.match(sql, /requests_rejected/);
  assert.doesNotMatch(sql, /delete from public\.hotelkey_reservation_requests/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /grant insert on table public\.hotelkey_reservation_requests to anon/);
  assert.doesNotMatch(sql, /grant insert on table public\.hotelkey_reservation_requests to authenticated/);
  ["preference", "remarks", "stay_remarks", "billing_remarks", "housekeeping_remarks", "booking_remarks"].forEach((kind) => {
    assert.match(sql, new RegExp("'" + kind + "'"));
  });
  const example = JSON.parse(fs.readFileSync(path.join(root, "supabase/examples/hotelkey_live_requests.example.json"), "utf8"));
  assert.equal(example.body.p_token, "<device token>");
  assert.equal(example.body.p.requests.length, 6);
  assert.match(JSON.stringify(example), /EXAMPLE/);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const home = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  assert.match(html, /src="guest-requests\.js"/);
  assert.match(sw, /var CACHE_VERSION = "hotelhq-static-v2"/);
  assert.match(sw, /\.\/guest-requests\.js/);
  assert.match(home, /GuestRequests\.homeHtml/);
  assert.match(home, /#hhqToday/);
  const src = fs.readFileSync(path.join(root, "guest-requests.js"), "utf8");
  assert.match(src, /demoUi\(\)/);
  assert.match(src, /hotelkey_reservation_requests/);
  assert.match(src, /acknowledge_hotelkey_request/);
  assert.doesNotMatch(src, /service_role/);
  const liveSql = fs.readFileSync(path.join(root, "supabase/migrations/20261130_hotelkey_arrival_request_acks.sql"), "utf8");
  assert.match(liveSql, /create or replace function public\.acknowledge_hotelkey_reservation\(p_hotel text, p_reservation_id text, p_note text\)/);
  assert.match(liveSql, /grant execute on function public\.acknowledge_hotelkey_reservation\(text, text, text\) to authenticated/);
  assert.match(liveSql, /revoke all on function public\.acknowledge_hotelkey_reservation\(text, text, text\) from public, anon/);
  assert.match(liveSql, /America\/Chicago/);
  assert.match(liveSql, /status is distinct from 'CHECKED_OUT'/);
  assert.match(liveSql, /alter publication supabase_realtime add table public\.hotelkey_reservation_request_acks/);
  assert.match(liveSql, /alter publication supabase_realtime add table public\.guest_requests/);
  assert.match(liveSql, /alter table public\.hotelkey_reservation_request_acks replica identity full/);
  assert.match(liveSql, /alter table public\.guest_requests replica identity full/);
  assert.doesNotMatch(liveSql, /delete from/i);
  assert.doesNotMatch(liveSql, /drop table/i);
  assert.doesNotMatch(liveSql, /drop policy/i);
  assert.match(src, /acknowledge_hotelkey_reservation/);
  assert.match(src, /postgres_changes/);
  assert.match(src, /hotelkey_reservation_request_acks/);
  assert.match(src, /visibilitychange/);
  assert.match(src, /window\.addEventListener\("focus"/);
  const qp = fs.readFileSync(path.join(root, "quore-parity.js"), "utf8");
  assert.match(qp, /table:\s*"guest_requests"/);
  assert.match(qp, /postgres_changes/);
  assert.match(qp, /visibilitychange/);
  assert.match(qp, /qpListen/);
  const brief = fs.readFileSync(path.join(root, "fd-daily-briefing.js"), "utf8");
  assert.doesNotMatch(brief, /Arrival requests|fromGuestRequests|collectRequests/);
  assert.match(sql, /hotelkey_reservation_request_acks_select/);
  assert.match(sql, /private\.my_hotels\(\)/);
});

test("today's arrivals merge into one card and hide checkout, departure, and booking boilerplate", () => {
  const model = gr.demoModel("MSPWE", TODAY);
  assert.equal(gr.stripBoilerplate("Hotel Collect Booking - Collect Payment From Guest"), "");
  assert.equal(gr.stripBoilerplate("EXAMPLE: foam pillows. Hotel Collect Booking"), "EXAMPLE: foam pillows.");
  const cards = gr.arrivalCards(model);
  assert.deepEqual(cards.map((card) => card.room), ["118", "128", "204"]);
  const dup = cards.find((card) => card.room === "128");
  assert.equal(dup.lines.length, 3);
  assert.equal(dup.items.length, 1);
  assert.equal(dup.items[0].text, "EXAMPLE: complimentary parking for this stay.");
  assert.equal(dup.items[0].lineIds.length, 2);
  const room118 = cards.find((card) => card.room === "118");
  assert.equal(room118.items.length, 2);
  const later = model.lines.find((line) => line.preferenceName === "Quiet room");
  const departed = Object.assign({}, later, { arrival: TODAY, departure: "2026-11-24", status: "HOLD", active: true });
  const checkedOut = Object.assign({}, later, { arrival: TODAY, departure: "2026-11-27", status: "CHECKED_OUT", active: true });
  const inToday = Object.assign({}, later, { arrival: TODAY, departure: "2026-11-27", status: "CHECKED_IN", active: true, preferenceName: "Late checkout" });
  assert.equal(gr.isArrivalLine(departed, TODAY), false);
  assert.equal(gr.isArrivalLine(checkedOut, TODAY), false);
  assert.equal(gr.groupOf(later, TODAY), "");
  assert.equal(gr.isArrivalLine(inToday, TODAY), true);
  const one = gr.acknowledge(model, dup.items[0].lineIds[0], desk, "", NOW);
  assert.equal(one.ok, true);
  assert.ok(one.added.length >= 2);
  assert.equal(gr.isCardAcknowledged(gr.cardForId(one.model, dup.id), one.model.acks), true);
  assert.equal(gr.unackedCount(one.model), gr.unackedCount(model) - 1);
  const html = gr.cardHtml(model, { example: true, lang: "en", actor: desk });
  assert.equal((html.match(/complimentary parking for this stay/g) || []).length, 1);
  assert.doesNotMatch(html, /Hotel Collect Booking/);
});

test("the compact arrival-request link is a count and does not render the remark feed", () => {
  const html = gr.linkHtml(4, { lang: "en" });
  assert.match(html, /id="greqLink"/);
  assert.match(html, /Arrival requests/);
  assert.match(html, /4 unacknowledged/);
  assert.match(html, /GuestRequests\.openList\(\)/);
  assert.doesNotMatch(html, /Acknowledge/);
  assert.doesNotMatch(html, /greq-row/);
  assert.doesNotMatch(html, /EXAMPLE:/);
  const demo = gr.linkHtml(gr.unackedCount(gr.demoModel("MSPWE", TODAY)), { lang: "en", example: true });
  assert.match(demo, /EXAMPLE/);
  assert.match(demo, /unacknowledged/);
  assert.doesNotMatch(demo, /complimentary parking/);
  assert.doesNotMatch(demo, /greq-ack/);
  const waiting = gr.linkHtml(null, { lang: "en", note: "Not current, last updated Dec 1, 2026, 11:37 AM CT" });
  assert.match(waiting, /Open the list/);
  assert.match(waiting, /Not current, last updated/);
  assert.doesNotMatch(waiting, /unacknowledged/);
  const src = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  assert.match(src, /GuestRequests\.homeSlotHtml/);
  assert.match(src, /!desk && !leader && arrivalOnHome\(\) && window\.GuestRequests && GuestRequests\.homeHtml/);
  assert.match(src, /arrivalOnHome\(\) && window\.GuestRequests && GuestRequests\.homeHtml/);
});

test("a remote acknowledgment updates the live list and realtime stays off in tests", () => {
  const row = {
    request_id: "ex-mspwe-arr-book",
    hotel: "MSPWE",
    content_hash: "abc",
    acknowledged_name: "Chris (EX)",
    acknowledged_at: NOW,
    note: ""
  };
  const next = gr.applyAckRow([], row);
  assert.equal(next.length, 1);
  assert.equal(next[0].requestId, "ex-mspwe-arr-book");
  assert.equal(next[0].acknowledgedName, "Chris (EX)");
  const again = gr.applyAckRow(next, Object.assign({}, row, { note: "EXAMPLE note" }));
  assert.equal(again.length, 1);
  assert.equal(again[0].note, "EXAMPLE note");
  assert.equal(gr.startRealtime("MSPWE"), null);
  gr.stopRealtime();
});
