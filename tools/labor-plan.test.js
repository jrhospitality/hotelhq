const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const plan = require("../labor-plan.js");

const NOW = "2026-12-01T20:40:00Z";
const FRESH = "2026-12-01T13:30:50Z";
const STALE = "2026-10-26T23:06:08Z";

function stdRow(id, position, extra) {
  return Object.assign({
    id: id,
    position: position,
    kind: null,
    effective_from: "2026-10-01",
    effective_to: null,
    hours_per_occupied_room: 0
  }, extra);
}

const STANDARDS = [
  stdRow(1, "Asst General Manager", { fixed_hours_per_day: 5.71, occupancy_basis: "same_night" }),
  stdRow(2, "Breakfast Attendant", { fixed_hours_per_day: 0, occupancy_basis: "prior_night" }),
  stdRow(3, "Executive Housekeeper", { fixed_hours_per_day: 0, occupancy_basis: "same_night" }),
  stdRow(4, "Front Desk Clerk", { fixed_hours_per_day: 0, occupancy_basis: "same_night" }),
  stdRow(5, "Hskp Houseman", { fixed_hours_per_day: 0, occupancy_basis: "prior_night" }),
  stdRow(6, "Hskp Supervisor", { fixed_hours_per_day: 0, occupancy_basis: "prior_night" }),
  stdRow(7, "Laundry Attendant", { fixed_hours_per_day: 0, occupancy_basis: "prior_night" }),
  stdRow(8, "Maintenance Engineer", { fixed_hours_per_day: 0, occupancy_basis: "same_night" }),
  stdRow(9, "Room Attendant", {
    fixed_hours_per_day: 0,
    hours_per_occupied_room: 0.36,
    occupancy_basis: "prior_night",
    minutes_per_checkout: 30,
    minutes_per_stayover: 15,
    minutes_per_suite: 35
  })
];
const BANDS = [
  { standard_id: 2, min_occ: 1, max_occ: 90, hours_per_day: 5.5, minutes_per_room: 0 },
  { standard_id: 2, min_occ: 91, max_occ: 118, hours_per_day: 8.5, minutes_per_room: 0 },
  { standard_id: 4, min_occ: 1, max_occ: 90, hours_per_day: 18.28, minutes_per_room: 0 },
  { standard_id: 4, min_occ: 91, max_occ: 118, hours_per_day: 22.28, minutes_per_room: 0 },
  { standard_id: 5, min_occ: 0, max_occ: null, hours_per_day: 0, minutes_per_room: 5 },
  { standard_id: 6, min_occ: 0, max_occ: null, hours_per_day: 0, minutes_per_room: 5 },
  { standard_id: 7, min_occ: 0, max_occ: null, hours_per_day: 0, minutes_per_room: 5 }
];

function history() {
  return [
    { date: "2026-07-01", occupied: 10, coCleans: 2, soCleans: 2, suiteCleans: 9 },
    { date: "2026-06-30", occupied: 99, coCleans: null, soCleans: null },
    { date: "2026-07-02", occupied: 10, coCleans: 2, soCleans: 2 }
  ];
}
function forecast() {
  return [
    { date: "2026-11-30", rooms: 10, updatedAt: FRESH, provider: "lighthouse", source: "forecast", checkouts: 99 },
    { date: "2026-12-01", rooms: 76, updatedAt: FRESH, provider: "lighthouse", source: "forecast", checkouts: 1, stayovers: 1 }
  ];
}
function state(extra) {
  return plan.prepare(Object.assign({
    hotel: "MSPWE",
    now: NOW,
    forecast: forecast(),
    history: history(),
    standards: STANDARDS,
    bands: BANDS
  }, extra || {}));
}

test("clean ratio is rooms cleaned over rooms sold and ignores days without cleans", () => {
  const ratio = plan.cleanRatio(history());
  assert.equal(ratio.loaded, true);
  assert.equal(ratio.roomsSold, 20);
  assert.equal(ratio.roomsCleaned, 17);
  assert.equal(ratio.checkouts, 4);
  assert.equal(ratio.stayovers, 4);
  assert.equal(ratio.suites, 9);
  assert.equal(ratio.deeps, 0);
  assert.equal(ratio.checkoutCleans, 4);
  assert.equal(ratio.ratio, 17 / 20);
  assert.equal(ratio.split, true);
  assert.equal(ratio.from, "2026-07-01");
  assert.equal(ratio.to, "2026-07-02");
  assert.equal(ratio.days, 2);
});

test("a missing clean history stays not loaded", () => {
  const ratio = plan.cleanRatio([{ occupied: 10, coCleans: null, soCleans: null }]);
  assert.equal(ratio.loaded, false);
  assert.equal(ratio.split, false);
});

test("Golden Valley plan uses the Lighthouse forecast, not a flat 8 and not 0.36 per room", () => {
  const day = plan.dayPlan(state(), "2026-12-01");
  const by = {};
  day.positions.forEach((p) => { by[p.id] = p; });
  assert.equal(day.occupancy.inUse, "lighthouse");
  assert.equal(day.occupancy.rooms, 76);
  assert.equal(day.prior.rooms, 10);
  assert.equal(by.fd_clerk.hours, 24);
  assert.equal(by.fd_clerk.temporary, true);
  assert.equal(by.breakfast.hours, 5.5);
  assert.equal(by.hskp_houseman.hours, 10 * 5 / 60);
  assert.equal(by.hskp_sup.hours, 10 * 5 / 60);
  assert.equal(by.laundry.hours, 10 * 5 / 60);
  assert.equal(by.agm.hours, 5.71);
  assert.equal(by.maint_eng.hours, 0);
  assert.equal(by.exec_hk.hours, 0);
  assert.equal(by.room_att.calculated, true);
  assert.equal(by.room_att.rooms, 10);
  assert.equal(by.room_att.estCleans, 8.5);
  assert.equal(by.room_att.estCheckout, 2);
  assert.equal(by.room_att.estStayover, 2);
  assert.equal(by.room_att.estSuite, 4.5);
  assert.equal(by.room_att.hours, 2 * 0.5 + 2 * 0.25 + 4.5 * 35 / 60);
  assert.notEqual(by.room_att.hours, 10 * 0.36);
  assert.notEqual(by.fd_clerk.hours, 8);
  assert.equal(plan.scheduleFrom(state(), "Housekeeper", "2026-12-01").hours, Math.round((2 * 0.5 + 2 * 0.25 + 4.5 * 35 / 60) * 100) / 100);
  assert.equal(plan.scheduleFrom(state(), "Front Desk", "2026-12-01").hours, 24);
  assert.equal(plan.scheduleFrom(state(), "HK Lead", "2026-12-01").hours, Math.round((10 * 5 / 60) * 100) / 100);
});

test("a higher forecast band changes front desk and breakfast hours", () => {
  const high = state({
    forecast: [
      { date: "2026-11-30", rooms: 91, updatedAt: FRESH, provider: "lighthouse", source: "forecast" },
      { date: "2026-12-01", rooms: 100, updatedAt: FRESH, provider: "lighthouse", source: "forecast" }
    ]
  });
  const day = plan.dayPlan(high, "2026-12-01");
  const by = {};
  day.positions.forEach((p) => { by[p.id] = p; });
  assert.equal(by.fd_clerk.hours, 24);
  assert.equal(by.breakfast.hours, 8.5);
  const after = state({
    forecast: [
      { date: "2026-12-31", rooms: 100, updatedAt: FRESH, provider: "lighthouse", source: "forecast" },
      { date: "2027-01-01", rooms: 100, updatedAt: FRESH, provider: "lighthouse", source: "forecast" }
    ]
  });
  assert.equal(plan.dayPlan(after, "2026-12-31").positions.find((p) => p.id === "fd_clerk").hours, 24);
  const january = plan.dayPlan(after, "2027-01-01").positions.find((p) => p.id === "fd_clerk");
  assert.equal(january.hours, 22.28);
  assert.equal(january.temporary, undefined);
});

test("an override replaces the rooms used and keeps the original Lighthouse value", () => {
  const edited = state({ overrides: { "2026-12-01": 100 } });
  const day = plan.dayPlan(edited, "2026-12-01");
  assert.equal(day.occupancy.lighthouse, 76);
  assert.equal(day.occupancy.override, 100);
  assert.equal(day.occupancy.inUse, "override");
  const fd = day.positions.find((p) => p.id === "fd_clerk");
  assert.equal(fd.hours, 24);
  const later = state({
    forecast: [{ date: "2027-01-01", rooms: 76, updatedAt: FRESH, provider: "lighthouse", source: "forecast" }],
    overrides: { "2027-01-01": 100 }
  });
  assert.equal(plan.dayPlan(later, "2027-01-01").positions.find((p) => p.id === "fd_clerk").hours, 22.28);
  assert.equal(day.prior.inUse, "lighthouse");
  assert.equal(day.prior.rooms, 10);
});

test("a date without a current Lighthouse row cannot calculate variable hours", () => {
  const old = state({
    forecast: [{ date: "2026-12-08", rooms: 80, updatedAt: STALE, provider: "lighthouse", source: "forecast" }]
  });
  const day = plan.dayPlan(old, "2026-12-08");
  assert.equal(day.occupancy.current, false);
  assert.equal(day.occupancy.lighthouse, 80);
  assert.equal(day.occupancy.rooms, null);
  const fd = day.positions.find((p) => p.id === "fd_clerk");
  const agm = day.positions.find((p) => p.id === "agm");
  const breakfast = day.positions.find((p) => p.id === "breakfast");
  assert.equal(fd.calculated, true);
  assert.equal(fd.hours, 24);
  assert.equal(breakfast.calculated, false);
  assert.equal(breakfast.reason, "missing");
  assert.equal(agm.calculated, true);
  assert.equal(agm.hours, 5.71);
  const missing = plan.dayPlan(state({ forecast: [] }), "2026-12-09");
  assert.equal(missing.occupancy.present, false);
  assert.equal(missing.positions.find((p) => p.id === "fd_clerk").hours, 24);
  const january = state({
    forecast: [{ date: "2027-01-08", rooms: 80, updatedAt: STALE, provider: "lighthouse", source: "forecast" }]
  });
  const later = plan.dayPlan(january, "2027-01-08").positions.find((p) => p.id === "fd_clerk");
  assert.equal(later.calculated, false);
  assert.equal(later.reason, "stale");
});

test("an override still calculates when the Lighthouse row is not current", () => {
  const edited = state({
    forecast: [{ date: "2026-12-08", rooms: 80, updatedAt: STALE, provider: "lighthouse", source: "forecast" }],
    overrides: { "2026-12-08": 50 }
  });
  const day = plan.dayPlan(edited, "2026-12-08");
  assert.equal(day.occupancy.current, false);
  assert.equal(day.occupancy.inUse, "override");
  assert.equal(day.positions.find((p) => p.id === "fd_clerk").hours, 24);
  const after = state({
    forecast: [{ date: "2027-01-08", rooms: 80, updatedAt: STALE, provider: "lighthouse", source: "forecast" }],
    overrides: { "2027-01-08": 50 }
  });
  assert.equal(plan.dayPlan(after, "2027-01-08").positions.find((p) => p.id === "fd_clerk").hours, 18.28);
});

test("deep cleans count as checkouts and a missing stayover count is not guessed", () => {
  const deep = state({
    history: [{ date: "2026-07-01", occupied: 10, coCleans: 1, soCleans: 1, suiteCleans: 0, deepCleans: 2 }]
  });
  const ra = plan.dayPlan(deep, "2026-12-01").positions.find((p) => p.id === "room_att");
  assert.equal(deep.history.roomsCleaned, 4);
  assert.equal(deep.history.checkoutCleans, 3);
  assert.equal(ra.estCheckout, 3);
  assert.equal(ra.estStayover, 1);
  assert.equal(ra.hours, 3 * 0.5 + 1 * 0.25);
  assert.notEqual(ra.hours, 1 * 0.5 + 3 * 0.25);
  const none = state({ history: [] });
  const missing = plan.dayPlan(none, "2026-12-01").positions.find((p) => p.id === "room_att");
  assert.equal(missing.reason, "ratio");
  assert.equal(plan.scheduleFrom(none, "Housekeeper", "2026-12-01").calculated, false);
  assert.equal(plan.scheduleFrom(none, "Front Desk", "2026-12-01").calculated, true);
});

test("Hampton is outside this calculation and forecast edits stay with Golden Valley managers", () => {
  const hampton = plan.prepare({ hotel: "MSPAM", now: NOW, forecast: forecast(), history: history(), standards: STANDARDS, bands: BANDS });
  assert.equal(plan.dayPlan(hampton, "2026-12-01").enabled, false);
  assert.equal(plan.canEditForecast("GM", "MSPWE", "MSPWE"), true);
  assert.equal(plan.canEditForecast("AGM", "MSPWE", "MSPWE"), true);
  assert.equal(plan.canEditForecast("GM", "MSPAM", "MSPWE"), false);
  assert.equal(plan.canEditForecast("AGM", "MSPAM", "MSPWE"), false);
  assert.equal(plan.canEditForecast("Above Property", "MSPAM", "MSPWE"), true);
  assert.equal(plan.canEditForecast("Housekeeping", "MSPWE", "MSPWE"), false);
  assert.equal(plan.canEditForecast("Front Desk", "MSPWE", "MSPWE"), false);
  assert.equal(plan.canEditForecast("GM", "MSPWE", "MSPAM"), false);
});

test("the week budget stays fixed for salaried roles and flexes the variable ones", () => {
  const dates = ["2026-12-01", "2026-12-02"];
  const ready = state({
    forecast: forecast().concat([{ date: "2026-12-02", rooms: 76, updatedAt: FRESH, provider: "lighthouse", source: "forecast" }])
  });
  const report = plan.budget(ready, dates, {
    scheduled: { "fd_clerk|2026-12-01": 25, "fd_clerk|2026-12-02": 10 },
    actual: { "fd_clerk|2026-12-01": 8 },
    source: "imported"
  });
  const weekFd = report.week.find((row) => row.id === "fd_clerk");
  const weekAgm = report.week.find((row) => row.id === "agm");
  assert.equal(weekAgm.available, 11.42);
  assert.equal(weekAgm.fixed, true);
  assert.equal(weekFd.available, 48);
  assert.equal(weekFd.scheduled, 35);
  assert.equal(weekFd.actual, 8);
  assert.equal(weekFd.left, 13);
  assert.equal(weekFd.over, false);
  const day = report.days[0].positions.find((row) => row.id === "fd_clerk");
  assert.equal(day.available, 24);
  assert.equal(day.over, true);
  assert.equal(day.hoursOver, 1);
  const flags = plan.overages(report);
  assert.equal(flags.some((row) => row.positionId === "fd_clerk" && row.period === "2026-12-01"), true);
  const first = plan.alertChanges({}, flags);
  assert.equal(first.send.length, flags.length);
  const again = plan.alertChanges(first.state, flags);
  assert.equal(again.send.length, 0);
  const worse = flags.map((row) => Object.assign({}, row, { scheduled: row.scheduled + 2, available: row.available }));
  assert.equal(plan.alertChanges(first.state, worse).send.length > 0, true);
  const moved = flags.map((row) => Object.assign({}, row, { available: row.available + 1 }));
  assert.equal(plan.alertChanges(first.state, moved).send.length > 0, true);
  const text = plan.alertText(flags[0], "en");
  assert.match(text.title, /Over schedule · MSPWE/);
  assert.match(text.body, /Available/);
  assert.match(text.body, /Scheduled/);
  assert.match(text.body, /hours over/);
});

test("Front Desk is 24 hours a day through Dec 31 and AGM stays on its own line", () => {
  const before = plan.dayPlan(state(), "2026-11-30").positions.find((p) => p.id === "fd_clerk");
  assert.equal(before.hours, 18.28);
  assert.equal(before.temporary, undefined);
  const day = plan.dayPlan(state(), "2026-12-01");
  const fd = day.positions.find((p) => p.id === "fd_clerk");
  const agm = day.positions.find((p) => p.id === "agm");
  assert.equal(fd.hours, 24);
  assert.equal(fd.temporary, true);
  assert.equal(agm.hours, 5.71);
  assert.equal(agm.temporary, undefined);
  assert.notEqual(fd.hours, 18.28 + agm.hours);
  const src = fs.readFileSync(path.join(__dirname, "../labor-plan.js"), "utf8");
  assert.match(src, /Temporary: 24 FD hrs\/day while AGM open, through Dec 31/);
  assert.match(src, /from: "2026-12-01", through: "2026-12-31"/);
});

test("the schedule hook reads Golden Valley plan hours and the migration is review-only", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.match(html, /S\.hotel==="MSPWE"&&window\.HHQLaborPlan&&HHQLaborPlan\.scheduleHours/);
  assert.match(html, /plans\.some\(n=>n==null\)/);
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261201_mspwe_forecast_override.sql"), "utf8");
  assert.match(sql, /NOT APPLIED/);
  assert.match(sql, /hotel_id = 'MSPWE'/);
  assert.match(sql, /labor_forecast_override_audit/);
  assert.match(sql, /private\.is_above\(\)/);
  assert.match(sql, /'gm', 'agm'/);
  assert.doesNotMatch(sql, /insert into public\.daily_occupancy/i);
  assert.doesNotMatch(sql, /hotel_id = 'MSPAM'|hotel_id = 'MSPMS'/);
  assert.doesNotMatch(sql, /delete from public\.labor_standards/i);
  assert.doesNotMatch(sql, /drop table/i);
});
