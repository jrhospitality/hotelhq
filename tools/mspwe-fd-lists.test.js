"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

require("../data/mspwe-fd-lists.js");
require("../daily-assign.js");
require("../shift-pick.js");
const lists = require("../mspwe-fd-lists.js");

const root = path.join(__dirname, "..");

test("The Success Lists match templates 8, 9 and 10, including the $300 amount items", () => {
  assert.deepEqual(lists.lists().map((list) => [list.id, list.shift, list.items.length]), [
    [8, "AM", 30],
    [9, "PM", 25],
    [10, "Night Audit", 27]
  ]);
  const am = lists.byShift("AM").items[1];
  assert.equal(am.n, 2);
  assert.equal(am.type, "amount");
  assert.equal(am.count, "start");
  assert.equal(am.expected, 300);
  assert.equal(lists.byShift("PM").items.filter((item) => item.count === "drop").length, 1);
  assert.equal(lists.byShift("Night Audit").items.filter((item) => item.count === "end" && item.expected === 300).length, 1);
  const text = lists.lists().map((list) => list.items.map((item) => item.en + "\n" + item.es).join("\n")).join("\n");
  assert.equal(/email the agm/i.test(text), false);
  assert.equal(/kipsu/i.test(text), false);
  assert.equal(lists.byShift("AM").items.some((item) => item.n === 5), false);
  assert.match(lists.byShift("AM").items.find((item) => item.n === 6).en, /^Log into Concerto/);
  assert.equal(lists.byShift("PM").items.some((item) => item.n === 5), false);
  assert.match(lists.byShift("PM").items.find((item) => item.n === 6).en, /^Read the HotelHQ Shift Notes/);
  const night = lists.byShift("Night Audit");
  assert.equal(night.items.some((item) => item.n === 6), false);
  assert.equal(night.items.find((item) => item.n === 4).en, "Log into systems: HotelKey, FD Email, and Concerto");
  assert.equal(night.items.find((item) => item.n === 4).es, "Inicia sesión en los sistemas: HotelKey, correo de recepción y Concerto");
  assert.match(night.items.find((item) => item.n === 5).en, /^Read the HotelHQ Shift Notes/);
  assert.match(night.items.find((item) => item.n === 7).en, /^Check new Concerto/);
  assert.match(lists.byShift("AM").name_en, /Front Desk Shift Success List - AM/);
  const amList = lists.byShift("AM");
  assert.equal(amList.items.some((item) => item.n === 12), false);
  assert.equal(amList.items.some((item) => item.en === "Run the Authorized Payment Report: Reports → HotelKey → Authorized Payment"), false);
  assert.equal(amList.items.find((item) => item.n === 14).en, "Early check-in before 1 PM: the guest must be an IHG Rewards member; if not, offer enrollment before honoring early check-in");
  assert.equal(amList.items.find((item) => item.n === 1).en, "Proper uniform and name tag");
  assert.equal(amList.items.some((item) => [13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 41, 44].includes(item.n)), false);
  assert.equal(amList.items.find((item) => item.n === 38).en, "Count the cash drawer, enter the amount in the HotelHQ drawer count, and close out the shift");
  assert.equal(lists.byShift("PM").items.some((item) => [11, 12, 13, 14, 15].includes(item.n)), false);
  assert.equal(lists.byShift("PM").items.find((item) => item.n === 23).count, "drop");
  assert.equal(lists.byShift("Night Audit").items.some((item) => [10, 11, 16, 20, 21, 22, 24].includes(item.n)), false);
  assert.equal(lists.byShift("Night Audit").items.find((item) => item.n === 25).en, "Third-party reservations: document issues in HotelHQ Shift Notes");
  assert.equal(amList.items[amList.items.length - 1].n, 45);
  lists.lists().forEach((list) => {
    const added = list.items.filter((item) => item.en === "Print emergency reports");
    assert.equal(added.length, 1);
    assert.equal(added[0].es, "Imprimir reportes de emergencia");
    assert.equal(added[0], list.items[list.items.length - 1]);
  });
  assert.equal(lists.byShift("PM").items[lists.byShift("PM").items.length - 1].n, 31);
  assert.equal(lists.byShift("Night Audit").items[lists.byShift("Night Audit").items.length - 1].n, 35);
  const picked = lists.pickResults(amList, [{ id: 8, results: { "n:1": { done: true } } }], {});
  assert.equal(picked["n:1"].done, true);
  assert.deepEqual(lists.pickResults(amList, [], { "n:3": { done: true } })["n:3"].done, true);
});

test("a person sees only the Golden Valley front desk list assigned to them", () => {
  const fd = { id: "mspwe-fd", role: "Front Desk", hotel: "MSPWE" };
  assert.equal(lists.assignedShift(fd), "AM");
  assert.deepEqual(lists.forViewer(fd).map((list) => list.id), [8]);
  const gm = { id: "mspwe-gm", role: "GM", hotel: "MSPWE" };
  assert.deepEqual(lists.forViewer(gm), []);
  assert.equal(lists.showLiveList({ id: 9, department: "front_desk" }, fd), false);
  assert.equal(lists.showLiveList({ id: 8, department: "front_desk" }, fd), true);
  assert.equal(lists.showLiveList({ id: 11, department: "front_desk" }, fd), false);
  assert.equal(lists.showLiveList({ id: 4, department: "housekeeping" }, gm), true);
  assert.equal(lists.showLiveList({ id: 9, department: "front_desk" }, gm), true);
  assert.equal(lists.showLiveList({ id: 10, department: "front_desk" }, gm), true);
  assert.equal(lists.showLiveList({ id: 8, department: "front_desk" }, { id: "mspwe-agm", role: "AGM", hotel: "MSPWE" }), true);
  assert.equal(lists.showLiveList({ id: 8, department: "front_desk" }, { id: "corp", role: "Above Property", hotel: "MSPWE" }), true);
  assert.equal(lists.showLiveList({ id: 4, department: "housekeeping" }, fd), false);
  assert.equal(lists.canSeeAllChecklists(gm), true);
  assert.equal(lists.canSeeAllChecklists({ role: "AGM" }), true);
  assert.equal(lists.canSeeAllChecklists({ role: "Above Property" }), true);
  assert.equal(lists.canSeeAllChecklists(fd), false);
  assert.equal(lists.homeCardsHtml(gm), "");
  assert.match(lists.homeCardsHtml(fd, "en"), /mspweFdList-8/);
  const src = fs.readFileSync(path.join(root, "mspwe-fd-lists.js"), "utf8");
  assert.match(src, /html \+= lists\(\)\.map\(function \(list\) \{ return cardHtml\(list, lang\); \}\)/);

  assert.equal(lists.isFrontDeskList({ name: "1st Shift - AM Check list", role: "Front Desk" }), true);
  assert.equal(lists.isFrontDeskList({ name: "Daily Maintenance Checklist", role: "Maintenance" }), false);
  assert.equal(lists.keepItem({ def: "Front Desk", grp: "1st Shift - AM Check list" }, "MSPWE"), false);
  assert.equal(lists.keepItem({ def: "Housekeeping", grp: "Housekeeping daily" }, "MSPWE"), true);
  assert.equal(lists.keepItem({ def: "Front Desk", grp: "1st Shift - AM Check list" }, "MSPAM"), true);
});

test("snow removal and salt stay hidden until a real Golden Valley snow or freezing-rain day", () => {
  assert.equal(lists.weatherNow(), null);
  lists.lists().forEach((list) => {
    const shown = lists.shownList(list);
    assert.equal(shown.items.some((item) => item.en === "Snow removal" || item.en === "Put down salt"), false);
    assert.equal(shown, list);
  });
  const demo = { source: "nws", hotel: "MSPWE", date: "2026-12-01", snow: true, demo: true, ex: 1 };
  assert.equal(lists.realSnowDay(demo), false);
  assert.equal(lists.realSnowDay({ source: "briefing", hotel: "MSPWE", date: "2026-12-01", snow: true }), false);
  assert.equal(lists.realSnowDay({ source: "nws", hotel: "MSPWE", date: "2026-12-01", snow: false, freezingRain: false }), false);
  assert.equal(lists.realSnowDay({ source: "nws", hotel: "MSPAM", date: "2026-12-01", snow: true }), false);
  assert.equal(lists.realSnowDay({ source: "nws", hotel: "MSPWE", date: "today", snow: true }), false);
  const snow = { source: "nws", hotel: "MSPWE", date: "2026-12-01", snow: true };
  const ice = { source: "nws", hotel: "MSPWE", date: "2026-12-02", freezingRain: true };
  assert.equal(lists.realSnowDay(snow), true);
  assert.equal(lists.realSnowDay(ice), true);
  const am = lists.shownList(lists.byShift("AM"), snow);
  assert.deepEqual(am.items.slice(0, 11).map((item) => item.n), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 14]);
  assert.equal(am.items.some((item) => item.n === 12), false);
  assert.equal(am.items[am.items.length - 3].en, "Print emergency reports");
  assert.deepEqual(am.items.slice(-2).map((item) => [item.n, item.en, item.es]), [
    [46, "Snow removal", "Remoción de nieve"],
    [47, "Put down salt", "Poner sal"]
  ]);
  assert.equal(/sand/i.test(am.items.slice(-2).map((item) => item.en + item.es).join(" ")), false);
  assert.deepEqual(lists.shownList(lists.byShift("PM"), ice).items.slice(-2).map((item) => item.n), [32, 33]);
  assert.deepEqual(lists.shownList(lists.byShift("Night Audit"), snow).items.slice(-2).map((item) => [item.n, item.en]), [
    [36, "Snow removal"],
    [37, "Put down salt"]
  ]);
});

test("Golden Valley home shows only that person's assignments; other hotels keep the team list", () => {
  const daily = require("../daily-assign.js");
  const rows = daily.plan(daily.exampleInput("2026-11-25"));
  const gm = { id: "mspwe-gm", role: "GM", hotel: "MSPWE" };
  const own = daily.homeScope(rows, gm).map((row) => row.employee);
  assert.ok(own.every((id) => id === "mspwe-gm"));
  assert.equal(own.includes("mspwe-fd"), false);
  const other = daily.homeScope(rows, { id: "mspam-fd", role: "GM", hotel: "MSPAM" });
  assert.ok(other.some((row) => row.employee === "mspam-fd"));
});

test("missed Golden Valley checklists are recorded once and acknowledged in the briefing, not pushed", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261127_mspwe_fd_overdue_alert.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.checklist_overdue_notices/);
  assert.match(sql, /add column if not exists acknowledged_at timestamptz/);
  assert.match(sql, /add column if not exists acknowledged_by uuid/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.checklist_overdue_notices/);
  assert.match(sql, /private\.notify_mspwe_overdue_checklists/);
  assert.match(sql, /on conflict \(assignment_id\) do nothing/);
  assert.match(sql, /public\.list_mspwe_missed_checklists/);
  assert.match(sql, /public\.acknowledge_mspwe_missed_checklist/);
  assert.match(sql, /private\.is_mgr_of\('MSPWE'\)/);
  assert.match(sql, /acknowledged_by = \(select auth\.uid\(\)\)/);
  assert.match(sql, /n\.acknowledged_at is null/);
  assert.doesNotMatch(sql, /queue_notification/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  const push = fs.readFileSync(path.join(root, "supabase/functions/send-push/index.ts"), "utf8");
  assert.equal(push.includes('n.event === "checklist_overdue"'), false);
  const brief = require("../daily-briefing.js");
  const sample = brief.demoMissed();
  assert.equal(sample[0].person, "Jordan Lee (EX)");
  const html = brief.missedHtml(sample, "en");
  assert.match(html, /id="dbMissed"/);
  assert.match(html, /Missed checklists/);
  assert.match(html, /Jordan Lee \(EX\)/);
  assert.match(html, /Front Desk Shift Success List - PM/);
  assert.match(html, /Due 11:00 PM/);
  assert.match(html, /Acknowledge/);
  assert.match(brief.missedHtml(sample, "es"), /Listas no terminadas/);
  assert.equal(brief.withoutAcknowledged(sample, { demo: { by: "Avery Cole (EX)", at: "2026-11-27T23:05:00Z" } }).length, 0);
});

test("guest-messaging steps are gone from checklist copy, and the live update does not delete history", () => {
  const skip = new Set([
    "20261201_mspwe_fd_checklist_drop_kipsu.sql",
    "mspwe-fd-lists.test.js"
  ]);
  function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      if (name === "node_modules" || name === ".git" || name === "vendor") continue;
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(js|html|sql|json|md|css)$/.test(name) || skip.has(name)) continue;
      assert.equal(/kipsu/i.test(fs.readFileSync(full, "utf8")), false, full);
    }
  }
  walk(root);
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261201_mspwe_fd_checklist_drop_kipsu.sql"), "utf8");
  assert.match(sql, /update public\.checklist_templates t/);
  assert.match(sql, /t\.id in \(8, 9, 10\)/);
  assert.match(sql, /t\.hotel_id = 'MSPWE'/);
  assert.match(sql, /t\.department = 'front_desk'/);
  assert.match(sql, /Log into systems: HotelKey, FD Email, and Concerto/);
  assert.match(sql, /Inicia sesión en los sistemas: HotelKey, correo de recepción y Concerto/);
  assert.match(sql, /order by e\.ord/);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /checklist_runs/);
  assert.doesNotMatch(sql, /checklist_item_state/);
  assert.doesNotMatch(sql, /daily_assignments/);
  assert.doesNotMatch(sql, /->>'\s*n\s*'/);
  const home = require("../home-focus.js");
  assert.equal(home.gmHomeOrder()[0], "night_audit");
});
