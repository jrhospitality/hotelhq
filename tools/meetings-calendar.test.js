const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const mt = require("../meetings.js");
const brief = require("../fd-daily-briefing.js");

const NOW = "2026-10-29T15:00:00.000Z";
const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261130_meeting_calendar_live.sql"), "utf8");
const gm = { role: "GM", hotel: "MSPAM", id: "gm1" };
const fd = { role: "Front Desk", hotel: "MSPAM", id: "fd1" };
const agm = { role: "AGM", hotel: "MSPAM", id: "ag1" };
const hp = { role: "House Person", hotel: "MSPAM", id: "hp1" };
const corp = { role: "JR Corporate", hotel: null, id: "corp" };

function demo() { return mt.buildDemo(NOW); }
function byId(state, id) { return state.bookings.find((row) => row.id === id); }

test("day view uses a lane per room and a bookable slot", () => {
  const state = demo();
  const html = mt.renderPage(state, {
    actor: fd,
    now: NOW,
    hotel: "MSPAM",
    lang: "en",
    ui: { screen: "cal", view: "day", date: "2026-10-29" }
  });
  assert.match(html, /id="mtDay"/);
  assert.match(html, /class="mt-lanes"/);
  assert.match(html, /Sample Atrium/);
  assert.match(html, /mtSlot\(/);
  assert.match(html, /Book/);
  assert.equal(mt.isLiveState(state), false);
  assert.match(html, /EXAMPLE/);
});

test("live pages drop the sample banner and hide book slots for viewers", () => {
  const state = demo();
  state.origin = "live";
  const html = mt.renderPage(state, {
    actor: hp,
    now: NOW,
    hotel: "MSPAM",
    lang: "en",
    ui: { screen: "cal", view: "day", date: "2026-10-29" }
  });
  assert.equal(html.includes("EXAMPLE"), false);
  assert.equal(html.includes("Sample groups for this demo"), false);
  assert.equal(html.includes("id=\"mtNew\""), false);
  assert.equal(html.includes("mtSlot("), false);
  assert.match(html, /Sample Midwest Training/);
  assert.equal(mt.isLiveState(state), true);
});

test("an empty hotel tells the GM to add rooms instead of inventing names", () => {
  const state = { v: 1, origin: "live", rooms: [], bookings: [], tasks: [], settings: {}, alerts: [], dayAlerts: {} };
  const gmPage = mt.renderPage(state, {
    actor: gm,
    now: NOW,
    hotel: "MSPWE",
    lang: "en",
    on: true,
    ui: { screen: "cal", view: "day", date: "2026-11-30" }
  });
  assert.match(gmPage, /Golden Valley has one meeting room\. Add it to start booking\./);
  assert.match(gmPage, /id="mtAddRoom"/);
  assert.equal(gmPage.includes("<select id=\"mtRoomPick\">"), false);
  assert.equal(/Sample Lakeside|Sample Atrium|Sample Lake Room|Sample Huddle/.test(gmPage), false);
  const fdPage = mt.renderPage(state, {
    actor: { role: "Front Desk", hotel: "MSPWE", id: "fd2" },
    now: NOW,
    hotel: "MSPWE",
    lang: "en",
    on: true,
    ui: { screen: "cal", view: "day", date: "2026-11-30" }
  });
  assert.match(fdPage, /The GM adds Golden Valley&#39;s one meeting room/);
  assert.equal(fdPage.includes("id=\"mtAddRoom\""), false);
  assert.equal(fdPage.includes("id=\"mtAddBooking\""), false);
  const edit = mt.renderPage(state, {
    actor: gm,
    now: NOW,
    hotel: "MSPWE",
    lang: "es",
    on: true,
    ui: { screen: "edit", date: "2026-11-30" }
  });
  assert.match(edit, /id="mtNeedRoom"/);
  assert.match(edit, /Agrégala para empezar a reservar/);
  assert.equal(edit.includes("<select"), false);
  const setup = mt.renderPage(state, {
    actor: gm,
    now: NOW,
    hotel: "MSPWE",
    lang: "en",
    on: true,
    ui: { screen: "rooms" }
  });
  assert.match(setup, /id="mtOneRoom"/);
  assert.match(setup, /Add the meeting room/);
  assert.match(setup, /id="mtRoomCap" type="number" min="1" max="500" value=""/);
  assert.equal(/name="mtRoomStyle"[^>]*checked/.test(setup), false);
});

test("a GM can override a room conflict and an AGM cannot", () => {
  const state = demo();
  const soon = byId(state, "b-MSPAM-soon");
  const overlap = Object.assign({}, soon, { id: "", groupName: "Sample Overflow", contactName: "Sales desk" });
  const blocked = mt.saveBooking(state, overlap, fd, []);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "conflict");
  const agmTry = mt.saveBooking(state, Object.assign({}, overlap, { gmOverride: true }), agm, []);
  assert.equal(agmTry.ok, false);
  assert.equal(agmTry.error, "conflict");
  const forced = mt.saveBooking(state, Object.assign({}, overlap, { gmOverride: true }), gm, []);
  assert.equal(forced.ok, true);
  assert.equal(forced.booking.gmOverride, true);
  assert.equal(forced.booking.contactName, "Sales desk");
  assert.equal(forced.state.bookings.filter((row) => row.roomId === soon.roomId && row.status !== "cancelled").length >= 2, true);
});

test("cancelling is a status change and a later booking can use the room", () => {
  const state = demo();
  const soon = byId(state, "b-MSPAM-soon");
  const cancelled = mt.saveBooking(state, Object.assign({}, soon, { status: "cancelled" }), fd, []);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.booking.status, "cancelled");
  assert.equal(cancelled.booking.id, soon.id);
  const next = mt.saveBooking(cancelled.state, Object.assign({}, soon, { id: "", groupName: "Sample Follow-on", status: "tentative" }), fd, []);
  assert.equal(next.ok, true);
  assert.equal(next.booking.status, "tentative");
  assert.notEqual(next.booking.id, soon.id);
});

test("the daily briefing only lists today's non-cancelled meetings", () => {
  const state = demo();
  const today = mt.liveBookings(state, "MSPAM", "2026-10-29");
  assert.ok(today.length);
  assert.equal(today.some((row) => row.status === "cancelled"), false);
  assert.equal(mt.liveBookings(state, "MSPAM", "2026-11-30").length, 0);
  const cancelled = state.bookings.filter((row) => row.hotel === "MSPAM" && row.date === "2026-10-29" && row.status === "cancelled");
  const allDay = mt.dayEvents(state, "MSPAM", "2026-10-29");
  assert.equal(today.length, allDay.length - cancelled.length);
  const secs = brief.sections({
    meetings: today.map((row) => ({ id: row.id, line: row.groupName + " · " + row.start }))
  });
  assert.equal(secs.length, 1);
  assert.equal(secs[0].id, "meetings");
  const html = brief.cardHtml(secs, "en");
  assert.match(html, /Sample/);
  assert.match(html, /Meeting rooms|Meetings|Salones/);
});

test("the live calendar migration is additive and does not seed room names", () => {
  assert.match(sql, /add column if not exists contact_name/);
  assert.match(sql, /add column if not exists gm_override/);
  assert.match(sql, /meeting_upsert_booking/);
  assert.match(sql, /private\.meeting_can_override/);
  assert.match(sql, /meeting_can_edit/);
  assert.match(sql, /alter publication supabase_realtime add table/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /insert into public\.meeting_rooms/i);
  assert.doesNotMatch(sql, /Sample Lakeside|Sample Atrium|Sample Lake Room/);
  assert.doesNotMatch(sql, /Bhakta|Uselman/);
});

test("live row mapping keeps hotel fields and contact without inventing rooms", () => {
  global.Meetings = mt;
  const live = require("../meetings-live.js");
  const room = live.mapRoom({ id: 12, hotel: "MSPWE", name: "Ballroom", capacity: 40, styles: ["theater", "classroom"], active: true });
  assert.deepEqual(room, { id: "12", hotel: "MSPWE", name: "Ballroom", capacity: 40, styles: ["theater", "classroom"], active: true, example: false });
  const row = live.mapBooking({
    id: 88,
    hotel: "MSPWE",
    room_id: 12,
    status: "definite",
    group_name: "Sample Rotary",
    contact_name: "Sales desk",
    onsite_phone: "5550100199",
    starts_at: "2026-11-30T16:00:00.000Z",
    ends_at: "2026-11-30T18:00:00.000Z",
    setup_min: 30,
    teardown_min: 15,
    guaranteed_count: 20,
    expected_count: 22,
    setup_style: "classroom",
    av_projector: true,
    av_screen: false,
    av_mic: false,
    av_speaker: false,
    av_flipchart: false,
    wifi_code: null,
    fb_coffee: true,
    fb_breakfast: false,
    fb_lunch: false,
    fb_snacks: false,
    dietary_notes: null,
    billing_notes: null,
    special_notes: "Water station",
    cleanup_assignee: null,
    setup_enabled: false,
    setup_lead_min: 0,
    setup_assignee: null,
    headcount_ok: false,
    av_ok: false,
    fb_ok: false,
    setup_ok: false,
    reminder_sent: null,
    hour_alert_sent: null,
    cleanup_task_id: null,
    setup_task_id: null,
    gm_override: false,
    created_by: null,
    booked_by_name: null
  });
  assert.equal(row.hotel, "MSPWE");
  assert.equal(row.roomId, "12");
  assert.equal(row.groupName, "Sample Rotary");
  assert.equal(row.contactName, "Sales desk");
  assert.equal(row.date, "2026-11-30");
  assert.equal(row.start, "10:00");
  assert.equal(row.end, "12:00");
  assert.equal(row.av.projector, true);
  assert.equal(row.fb.coffee, true);
  assert.equal(live.rpcError({ message: "conflict" }), "conflict");
  const args = live.bookingArgs(row, true);
  assert.equal(args.p_id, 88);
  assert.equal(args.p_room_id, 12);
  assert.equal(args.p_contact, "Sales desk");
  assert.equal(args.p_gm_override, true);
  assert.equal(row.createdBy, "");
  assert.equal(row.createdByName, "");
});

test("index and the service worker load the live calendar script", () => {
  const index = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sw = fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8");
  assert.match(index, /<script src="meetings\.js"><\/script>/);
  assert.match(index, /<script src="meetings-live\.js"><\/script>/);
  assert.ok(index.indexOf("meetings-live.js") > index.indexOf("meetings.js"));
  assert.match(sw, /\.\/meetings\.js/);
  assert.match(sw, /\.\/meetings-live\.js/);
});

function oneRoom() {
  return {
    v: 1,
    origin: "live",
    rooms: [{ id: 4, hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: true, example: false }],
    bookings: [{
      id: "b1",
      hotel: "MSPWE",
      roomId: "4",
      status: "definite",
      groupName: "Sample Rotary",
      contactName: "Sales desk",
      phone: "5550100199",
      date: "2026-11-02",
      start: "10:00",
      end: "12:00",
      setupMin: 15,
      teardownMin: 10,
      guaranteed: 8,
      expected: 9,
      style: "classroom",
      av: { projector: true, screen: false, mic: false, speaker: false, flipchart: false, wifi: "SAMPLE-WIFI" },
      fb: { coffee: true, breakfast: false, lunch: false, snacks: false, dietary: "" },
      billing: "",
      notes: "Water station",
      createdBy: "",
      createdByName: "Sample Clerk",
      checks: { headcount: false, av: false, fb: false, setup: false }
    }],
    tasks: [],
    settings: {},
    alerts: []
  };
}

test("one active room is selected for the month calendar and the booking form", () => {
  assert.deepEqual(mt.roomChoice("4"), { screen: "cal", view: "month", roomId: "4" });
  assert.deepEqual(mt.roomChoice(""), { screen: "cal", view: "day", roomId: "" });
  const state = oneRoom();
  const base = { now: NOW, hotel: "MSPWE", lang: "en", on: true };
  const month = mt.renderPage(state, Object.assign({ actor: fd }, base, { ui: { screen: "cal", view: "month", date: "2026-11-02" } }));
  assert.match(month, /id="mtMonth"/);
  assert.match(month, /id="mtAddBooking"/);
  assert.match(month, /Add booking/);
  assert.match(month, /mtRoom\('4'\)/);
  assert.match(month, /mtRoom\(''\)/);
  assert.match(month, /mtView\('day'\)/);
  assert.match(month, /data-date="2026-11-02"/);
  assert.match(month, /Sample Rotary/);
  assert.match(month, /10:00 AM/);
  assert.match(month, /mtDayBook\('2026-11-02','4'\)/);
  assert.equal(/555|010-0199|SAMPLE-WIFI/.test(month), false);
  const viewer = mt.renderPage(state, Object.assign({ actor: hp }, base, { ui: { screen: "cal", view: "month", date: "2026-11-02" } }));
  assert.match(viewer, /Sample Rotary/);
  assert.equal(viewer.includes("id=\"mtAddBooking\""), false);
  assert.equal(viewer.includes("mtDayBook("), false);
  assert.match(viewer, /mtJump\('2026-11-02'\)/);
  const day = mt.renderPage(state, Object.assign({ actor: fd }, base, { ui: { screen: "cal", view: "day", date: "2026-11-02" } }));
  assert.match(day, /id="mtAddBooking"/);
  assert.match(day, /id="mtDay"/);
  const form = mt.renderPage(state, Object.assign({ actor: fd }, base, { ui: { screen: "edit", date: "2026-11-02" } }));
  assert.match(form, /id="mtRoomLocked"/);
  assert.match(form, /Sample Room/);
  assert.match(form, /id="mtRoomPick" value="4"/);
  assert.equal(form.includes("<select id=\"mtRoomPick\">"), false);
  assert.match(form, /Classroom/);
  const beo = mt.renderPage(state, Object.assign({ actor: fd }, base, { ui: { screen: "beo", bookingId: "b1" } }));
  assert.match(beo, /id="mtBooker"/);
  assert.match(beo, /Booked by/);
  assert.match(beo, /Sample Clerk/);
  assert.match(beo, /Sales desk/);
  assert.match(beo, /Water station/);
  assert.match(beo, /Coffee break/);
  assert.match(beo, /Projector/);
  assert.match(beo, /\(555\) 010-0199/);
  assert.match(beo, /SAMPLE-WIFI/);
  state.bookings[0].createdByName = "";
  const unnamed = mt.renderPage(state, Object.assign({ actor: fd }, base, { ui: { screen: "beo", bookingId: "b1" }, lang: "es" }));
  assert.match(unnamed, /Reservó/);
  assert.match(unnamed, /No está registrado/);
  assert.equal(unnamed.includes("Sample Clerk"), false);
});

test("several rooms still use the dropdown, and an inactive room is not a choice", () => {
  const many = mt.renderPage(demo(), {
    actor: fd,
    now: NOW,
    hotel: "MSPAM",
    lang: "en",
    ui: { screen: "edit", bookingId: "b-MSPAM-soon" }
  });
  assert.match(many, /<select id="mtRoomPick">/);
  assert.equal(many.includes("id=\"mtRoomLocked\""), false);
  const dark = {
    v: 1, origin: "live", rooms: [{ id: "4", hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: false, example: false }],
    bookings: [], tasks: [], settings: {}, alerts: []
  };
  const page = mt.renderPage(dark, { actor: gm, now: NOW, hotel: "MSPWE", lang: "en", on: true, ui: { screen: "edit" } });
  assert.match(page, /id="mtNeedRoom"/);
  assert.equal(page.includes("Sample Room"), false);
  assert.equal(page.includes("<select"), false);
});

test("a live Golden Valley room is kept when the booking query fails and a second room is refused", () => {
  global.Meetings = mt;
  const live = require("../meetings-live.js");
  const prev = {
    hotel: "MSPWE",
    origin: "live",
    rooms: [{ id: "4", hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: true, example: false }],
    bookings: [{ id: "b1", hotel: "MSPWE", groupName: "Sample Rotary", example: false }]
  };
  const kept = live.applyFetch("MSPWE", { error: { message: "rooms down" } }, { data: [] }, { data: [] }, { data: [] }, prev);
  assert.equal(kept.ok, true);
  assert.equal(kept.state.rooms[0].name, "Sample Room");
  const shown = live.applyFetch(
    "MSPWE",
    { data: [{ id: 9, hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: true }] },
    { error: { message: "beo down" } },
    { data: [] },
    { data: [] },
    prev
  );
  assert.equal(shown.ok, true);
  assert.equal(shown.state.rooms[0].id, "9");
  assert.equal(shown.state.rooms[0].example, false);
  assert.equal(shown.state.bookings[0].groupName, "Sample Rotary");
  const placed = live.placeRoom({
    hotel: "MSPWE",
    rooms: [{ id: "r-MSPWE-large", hotel: "MSPWE", name: "Sample Lakeside", example: true }],
    bookings: []
  }, { hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: true }, 9);
  assert.equal(placed.origin, "live");
  assert.equal(placed.rooms.length, 1);
  assert.equal(placed.rooms[0].id, "9");
  assert.equal(placed.rooms[0].example, false);
  assert.equal(placed.rooms.some((room) => room.name === "Sample Lakeside"), false);
  const named = live.mapBooking({
    id: 3, hotel: "MSPWE", room_id: 9, starts_at: "2026-11-30T16:00:00.000Z", ends_at: "2026-11-30T18:00:00.000Z",
    booked_by_name: "Sample Clerk", created_by: "user-1"
  });
  assert.equal(named.createdByName, "Sample Clerk");
  assert.equal(named.createdBy, "user-1");
  assert.equal(live.rpcError({ message: "one room" }), "oneroom");
  const we = { role: "GM", hotel: "MSPWE", id: "gmwe" };
  const empty = { v: 1, origin: "live", rooms: [], bookings: [], tasks: [], settings: {}, alerts: [] };
  const first = mt.saveRoom(empty, { hotel: "MSPWE", name: "Sample Room", capacity: 12, styles: ["classroom"], active: true }, we);
  assert.equal(first.ok, true);
  const second = mt.saveRoom(first.state, { hotel: "MSPWE", name: "Sample Other", capacity: 8, styles: ["theater"], active: true }, we);
  assert.equal(second.ok, false);
  assert.equal(second.error, "oneroom");
  assert.equal(first.state.rooms.length, 1);
  const rooms = mt.renderPage(first.state, { actor: we, now: NOW, hotel: "MSPWE", lang: "en", on: true, ui: { screen: "rooms" } });
  assert.match(rooms, /id="mtOneRoom"/);
  assert.match(rooms, /This hotel has one meeting room/);
  assert.match(rooms, /Sample Room/);
  assert.equal(rooms.includes(">Add room<"), false);
});

test("the one-room migration does not seed a room or turn on another hotel", () => {
  const one = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261201_meeting_one_room.sql"), "utf8");
  assert.match(one, /meeting_booker_name/);
  assert.match(one, /booked_by_name/);
  assert.match(one, /raise exception 'one room'/);
  assert.match(one, /security_invoker = true/);
  assert.match(one, /revoke all on function private\.meeting_booker_name/);
  assert.doesNotMatch(one, /insert into public\.hotel_features/i);
  assert.doesNotMatch(one, /MSPAM|MSPMS/);
  assert.doesNotMatch(one, /Bhakta|Uselman|Ballroom|Lakeside/);
  assert.equal(/values\s*\(\s*'MSPWE'/i.test(one), false);
});
