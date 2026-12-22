const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const sync = require("../staff-sync.js");
const roster = require("./he-roster.js");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const today = "2026-12-22";

function profile(extra) {
  return Object.assign({
    user_id: "u1",
    name: "Alex Example",
    hotel_id: "MSPWE",
    role: "housekeeper",
    active: true,
    he_employee_id: null,
    preferred_name: "",
    aliases: []
  }, extra || {});
}

test("role mapping follows the Hotel Effectiveness position", () => {
  assert.equal(sync.roleFromPosition("Room Attendant"), "housekeeper");
  assert.equal(sync.roleFromPosition("Front Desk Clerk"), "front_desk");
  assert.equal(sync.roleFromPosition("Hskp Supervisor"), "hk_lead");
  assert.equal(sync.roleFromPosition("Breakfast Attendant"), "breakfast");
  assert.equal(sync.roleFromPosition("Unknown Desk"), "");
});

test("a missing roster deactivates nobody", () => {
  const plan = sync.planSync({
    hotel: "MSPWE",
    rosterFresh: false,
    today: today,
    profiles: [profile()],
    roster: []
  });
  assert.equal(plan.skipped, "roster_missing");
  assert.deepEqual(plan.deactivate, []);
  assert.deepEqual(plan.create, []);
  assert.match(plan.noteEn, /nobody was deactivated/);
});

test("a unique name gone from the roster is deactivated, and corporate is ignored", () => {
  const plan = sync.planSync({
    hotel: "MSPWE",
    rosterFresh: true,
    today: today,
    roster: [{ he_employee_id: "E1", name: "Alex Example", position: "Room Attendant" }],
    profiles: [
      profile(),
      profile({ user_id: "u2", name: "Jordan Example", role: "front_desk" }),
      profile({ user_id: "corp", name: "Casey Example", hotel_id: null, role: "above_property" })
    ]
  });
  assert.deepEqual(plan.deactivate.map((row) => row.name), ["Jordan Example"]);
  assert.equal(plan.create.length, 0);
});

test("a GM missing from Hotel Effectiveness is flagged and kept active", () => {
  const plan = sync.planSync({
    hotel: "MSPWE",
    rosterFresh: true,
    today: today,
    roster: [{ he_employee_id: "E1", name: "Alex Example", position: "Room Attendant" }],
    profiles: [
      profile(),
      profile({ user_id: "gm", name: "Morgan Example", role: "gm" })
    ]
  });
  assert.deepEqual(plan.deactivate, []);
  assert.equal(plan.flag[0].kind, "leadership");
  assert.equal(plan.flag[0].name, "Morgan Example");
});

test("an ambiguous name is flagged and not deactivated or created", () => {
  const plan = sync.planSync({
    hotel: "MSPWE",
    rosterFresh: true,
    today: today,
    roster: [
      { he_employee_id: "E1", name: "Alex Example", position: "Room Attendant" },
      { he_employee_id: "E2", name: "Alex Example", position: "Laundry Attendant" }
    ],
    profiles: [profile()]
  });
  assert.deepEqual(plan.deactivate, []);
  assert.deepEqual(plan.create, []);
  assert.equal(plan.flag.some((row) => row.kind === "ambiguous"), true);
});

test("absence flags only after the configured weeks, and only when activity exists", () => {
  const base = {
    hotel: "MSPWE",
    rosterFresh: true,
    today: today,
    absenceWeeks: 3,
    roster: [{ he_employee_id: "E1", name: "Alex Example", position: "Room Attendant" }],
    profiles: [profile({ he_employee_id: "E1" })]
  };
  const noActivity = sync.planSync(base);
  assert.deepEqual(noActivity.flag, []);
  assert.deepEqual(noActivity.deactivate, []);

  const oneWeek = sync.planSync(Object.assign({}, base, {
    activity: [{ hotel_id: "MSPWE", name: "Alex Example", he_employee_id: "E1", work_date: "2026-12-20", user_id: "u1" }]
  }));
  assert.deepEqual(oneWeek.flag, []);

  const stale = sync.planSync(Object.assign({}, base, {
    activity: [{ hotel_id: "MSPWE", name: "Riley Example", work_date: "2026-12-20" }]
  }));
  assert.equal(stale.flag[0].kind, "absence");
  assert.deepEqual(stale.deactivate, []);
});

test("a roster person with no account is created with a mapped role", () => {
  const plan = sync.planSync({
    hotel: "MSPWE",
    rosterFresh: true,
    today: today,
    roster: [{ he_employee_id: "E9", name: "Riley Example", position: "Front Desk Clerk" }],
    profiles: []
  });
  assert.equal(plan.create.length, 1);
  assert.equal(plan.create[0].role, "front_desk");
  assert.equal(plan.create[0].he_employee_id, "E9");
  assert.match(plan.noteEn, /Added: Riley Example/);
  assert.match(plan.noteEn, /reset the PIN/);
  assert.equal(plan.noteEn.includes("PIN  "), false);
});

test("temporary PINs are 6 digits and reject trivial codes", () => {
  assert.equal(sync.pinAcceptable("482917"), true);
  assert.equal(sync.pinAcceptable("111111"), false);
  assert.equal(sync.pinAcceptable("123456"), false);
  assert.equal(sync.pinAcceptable("48291"), false);
});

test("the roster parser keeps employee ids and refuses a PIN column", () => {
  const rows = roster.readRoster("Employee ID,Employee Name,Position\nE1,Alex Example,Room Attendant\n");
  assert.deepEqual(rows, [{ he_employee_id: "E1", name: "Alex Example", position: "Room Attendant" }]);
  assert.throws(() => roster.readRoster("Name,PIN\nAlex Example,482917\n"), /PIN/);
});

test("the migration stays additive and does not delete staff", () => {
  const sql = read("supabase/migrations/20261222_staff_sync.sql");
  assert.match(sql, /staff-sync/);
  assert.match(sql, /15 12 \* \* \*/);
  assert.match(sql, /roster_missing/);
  assert.match(sql, /reactivate_staff/);
  assert.match(sql, /pin_reset_required = true/);
  assert.match(sql, /staff_invites/);
  assert.doesNotMatch(sql, /delete from public\.profiles/i);
  assert.doesNotMatch(sql, /delete from auth\.users/i);
  assert.match(sql, /hotel_id is not null/);
  const html = read("index.html");
  assert.match(html, /staff-sync\.js/);
  assert.ok(html.indexOf('src="staff-sync.js"') < html.indexOf('src="home-focus.js"'));
  assert.match(read("home-focus.js"), /StaffSync\.homeHtml/);
  assert.match(read("sw.js"), /staff-sync\.js/);
});

test("demo note and team copy use example names only", () => {
  const note = sync.demoNote();
  assert.match(note.note_en, /Alex Example/);
  assert.match(note.note_en, /Riley Example/);
  assert.equal(sync.canSeeNote("GM"), true);
  assert.equal(sync.canSeeNote("Front Desk"), false);
});
