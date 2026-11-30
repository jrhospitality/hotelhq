const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const home = require("../home-focus.js");
const hhq = require("../permissions.js");

test("each role's today summary stays within four counts", () => {
  const snap = { arr: 42, dirty: 9, openWo: 4, rfi: 2, esc: 1, occ: 88, issues: 5, ready: 12, overduePm: 1, check: 40, runs: 3, openReq: 2, done: "3/8", progress: 1, dnd: 0 };
  ["Front Desk", "Housekeeping", "Housekeeper", "Maintenance", "Shuttle Driver", "House Person", "Laundry Attendant", "Breakfast Attendant", "GM", "AGM"].forEach((role) => {
    const model = home.todayModel(role, snap);
    assert.ok(model.items.length >= 1 && model.items.length <= 4, role);
  });
  assert.deepEqual(home.todayModel("Front Desk", snap).items.map((item) => item.en), ["Arrivals", "Dirty", "Open WOs"]);
  assert.equal(home.todayModel("GM", snap).items[0].n, "88%");
  assert.equal(home.todayModel("GM", { dirty: 42, issues: 3, noLiveFeed: true }).items[0].n, "No live feed");
  const staleSnap = { occ: 50.4, dirty: 42, issues: 3, occNote: "Not current, last updated Nov 30, 2026, 3:45 PM CT" };
  const staleModel = home.todayModel("GM", staleSnap);
  assert.equal(staleModel.items[0].n, "50.4%");
  assert.match(staleModel.note, /Not current, last updated/);
  const html = home.kpiHtml(staleModel);
  assert.match(html, /50\.4%/);
  assert.match(html, /hhq-stale-note/);
  assert.match(html, /Not current, last updated/);
  assert.doesNotMatch(html, />—</);
  assert.equal(home.todayModel("Shuttle Driver", { shuttle: false }).items.length, 0);
  assert.match(home.todayModel("Shuttle Driver", { shuttle: false }).noteEs, /shuttle/i);
});

test("corporate rows use occupancy or rooms ready and stay inside the hotels this role can see", () => {
  const withOcc = home.portfolioRow("MSPWE", "Golden Valley", { occ: 88, ready: 12, issues: 4 });
  assert.equal(withOcc.metric, "88%");
  assert.equal(withOcc.metricEn, "Occ");
  assert.equal(withOcc.issues, 4);
  const ready = home.portfolioRow("MSPAM", "Airport", { occ: null, ready: 12, issues: 0 });
  assert.equal(ready.metric, "12");
  assert.equal(ready.metricEs, "Cuartos listos");
  const hotels = home.hotelsFor("GM", "MSPWE", ["MSPWE", "MSPAM", "MSPMS"], hhq.seesHotel);
  assert.deepEqual(hotels, ["MSPWE"]);
  assert.deepEqual(home.hotelsFor("Above Property", null, ["MSPWE", "MSPAM", "MSPMS"], hhq.seesHotel), ["MSPWE", "MSPAM", "MSPMS"]);
});

test("urgent alerts are meetings today and overdue work, and they respect switches", () => {
  assert.deepEqual(home.urgentItems({ meetings: 2, featureMeet: false, canMeet: true }), []);
  assert.deepEqual(home.urgentItems({ meetings: 2, featureMeet: true, canMeet: false }), []);
  assert.equal(home.urgentItems({ meetings: 0, overdueWo: 0, overduePm: 3, seesPm: false, overdueTasks: 0 }).length, 0);
  const shown = home.urgentItems({ meetings: 1, canMeet: true, featureMeet: true, overdueWo: 2, overduePm: 1, seesPm: true, overdueTasks: 4, lateRush: 1 });
  assert.deepEqual(shown.map((item) => item.kind), ["meeting", "wo", "pm", "task", "rush"]);
});

test("empty cards hide and the sales-lead rollup stays under More", () => {
  assert.equal(home.cardIsEmpty({ id: "alerts", rows: 0, text: "Open alerts No alerts." }), true);
  assert.equal(home.cardIsEmpty({ id: "todayCard", rows: 0, text: "Today Nothing urgent right now." }), true);
  assert.equal(home.cardIsEmpty({ id: "opsList", rows: 0, badge: 0, text: "Requests No requests yet." }), true);
  assert.equal(home.cardIsEmpty({ id: "mtMgrHome", rows: 0, count: 0, text: "Meetings today 0" }), true);
  assert.equal(home.cardIsEmpty({ id: "mtDayBanner", rows: 1, text: "Today's events Sample Board" }), false);
  assert.equal(home.cardIsEmpty({ id: "slRollup", rows: 3, text: "Sales Leads by Hotel" }), false);
  assert.equal(home.slotFor("slRollup"), "more");
  assert.equal(home.slotFor("slHome"), "more");
  assert.equal(home.slotFor("wn-card"), "more");
  assert.equal(home.slotFor("gsHome"), "more");
  assert.equal(home.slotFor("pkHome"), "more");
  assert.equal(home.slotFor("hhqToday"), "today");
  assert.equal(home.slotFor("hhqUrgent"), "urgent");
  assert.equal(home.slotFor("hhqActions"), "actions");
});

test("corporate home is data-forward and every other role stays operations-forward", () => {
  assert.equal(home.homeMode("Above Property"), "data");
  assert.equal(home.homeMode("JR Corporate"), "data");
  ["GM", "AGM", "Front Desk", "Housekeeping", "Housekeeper", "Maintenance", "Shuttle Driver", "House Person", "Laundry Attendant", "Breakfast Attendant"].forEach((role) => {
    assert.equal(home.homeMode(role), "ops", role);
  });
  const cards = home.dataCards({ occ: "81%", adr: null, revpar: null, laborVar: "+1.2h", openWo: "4", score: null, leads: "3", avgHours: "5.0" });
  assert.deepEqual(cards.map((card) => card.id), ["occ", "labor", "wo", "leads", "response"]);
  const cols = home.compareColumns([
    { occ: "80%", adr: null, revpar: null, wo: "2", leads: "1", hours: null },
    { occ: "70%", adr: null, revpar: null, wo: "0", leads: null, hours: null }
  ]);
  assert.deepEqual(cols.map((col) => col.id), ["occ", "wo", "leads"]);
  assert.equal(home.sparkPath([68, 74, 88]).startsWith("M"), true);
  assert.equal(home.sparkPath([88]), "");
  assert.deepEqual(home.opsSections({ tasks: ["Lobby"], rooms: [], alerts: [], notes: [], orders: [{ id: 1 }], checks: [] }), ["tasks", "orders"]);
  assert.deepEqual(home.opsSections({}), []);
});

test("home focus loads after the sales-lead rollup", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sales = html.indexOf('src="sales-leads.js"');
  const focus = html.indexOf('src="home-focus.js"');
  assert.ok(sales > 0 && focus > sales);
});

test("front desk home puts tips, sales leads, guest requests, and new request after alerts", () => {
  assert.deepEqual(home.fdHomeOrder(), ["local_tips", "sales_leads", "guest_requests", "new_request"]);
  assert.equal(home.isFrontDeskRole("Front Desk"), true);
  assert.equal(home.isFrontDeskRole("Night Audit"), true);
  assert.equal(home.isFrontDeskRole("Night Auditor"), true);
  assert.equal(home.isFrontDeskRole("GM"), false);
  assert.equal(home.isFrontDeskRole("Housekeeper"), false);
  assert.equal(home.slotFor("slHome"), "more");
  assert.equal(home.slotFor("hhqUrgent"), "urgent");
  assert.equal(home.slotFor("hhqFdBrief"), "briefing");
  const tips = home.fdTipsHtml();
  const neu = home.fdNewRequestHtml();
  assert.match(tips, /id="hhqFdTips"/);
  assert.match(tips, /go\('recs'\)/);
  assert.match(tips, /Local Tips/);
  assert.match(neu, /id="hhqFdNewReq"/);
  assert.match(neu, /HQ\.open/);
  assert.match(neu, /New request/);
  assert.equal(home.isShuttleStatus({ nodeType: 1, id: "shutLive", className: "", querySelector: () => null }), true);
  assert.equal(home.isShuttleStatus({ nodeType: 1, id: "opsList", className: "card", querySelector: () => null }), false);
  assert.equal(home.isPtsSurface({ nodeType: 1, id: "hhqPts", className: "", outerHTML: "", textContent: "" }), true);
});

test("front desk daily briefing script loads before home-focus", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const brief = html.indexOf('src="fd-daily-briefing.js"');
  const focus = html.indexOf('src="home-focus.js"');
  assert.ok(brief > 0 && focus > brief);
});

test("live occupancy helper is used on the home KPIs and demo 68 is not treated as live occupancy", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const focus = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  assert.match(html, /function occTodayText/);
  assert.match(html, /occTodayText\(\)/);
  assert.doesNotMatch(html, /<div><b>\$\{d\.fc\[0\]\.occ\}%<\/b>Occ today/);
  assert.match(html, /forecast occupancy/);
  assert.match(focus, /pickDisplayOccupancy/);
});

test("open-issues KPIs carry a work-order target and become buttons only when the role can open that screen", () => {
  const snap = { arr: 42, dirty: 9, openWo: 4, rfi: 2, esc: 1, occ: 88, issues: 5, ready: 12, overduePm: 1, check: 40, runs: 3, openReq: 2, done: "3/8", progress: 1, dnd: 0 };
  assert.equal(home.todayModel("GM", snap).items.find((item) => item.en === "Open issues").go, "wo");
  assert.equal(home.todayModel("AGM", snap).items.find((item) => item.en === "Open issues").go, "wo");
  assert.equal(home.todayModel("Front Desk", snap).items.find((item) => item.en === "Open WOs").go, "wo");
  assert.equal(home.todayModel("Maintenance", snap).items.find((item) => item.en === "Open WOs").go, "wo");
  assert.equal(home.todayModel("Housekeeping", snap).items.find((item) => item.en === "Dirty").go, undefined);
  const woCard = home.dataCards({ openWo: "4" }).find((card) => card.id === "wo");
  assert.equal(woCard.go, "wo");
  const allow = (tab) => tab === "wo";
  const deny = () => false;
  const gm = home.kpiHtml(home.todayModel("GM", snap), allow);
  assert.match(gm, /hhqOpenIssues\(\{tab:'wo'\}\)/);
  assert.match(gm, /<button type="button" class="hhq-kpi-go"/);
  assert.match(gm, /aria-label="Open issues"/);
  assert.match(gm, />5<\/b><span>Open issues<\/span>/);
  const blocked = home.kpiHtml(home.todayModel("GM", snap), deny);
  assert.equal(blocked.includes("hhqOpenIssues"), false);
  assert.match(blocked, /<div><b>5<\/b><span>Open issues<\/span><\/div>/);
  const stat = home.statCardHtml(woCard, allow);
  assert.match(stat, /hhqOpenIssues\(\{tab:'wo'\}\)/);
  assert.equal(home.statCardHtml(woCard, deny).includes("hhqOpenIssues"), false);
  const cell = home.compareCellHtml({ code: "MSPWE", wo: "3" }, { id: "wo" }, allow);
  assert.match(cell, /hhqOpenIssues\(\{tab:'wo',hotel:'MSPWE'\}\)/);
  assert.equal(home.compareCellHtml({ code: "MSPWE", wo: "3" }, { id: "wo" }, deny).includes("button"), false);
});

test("openIssues sets an open filter, stays on a hotel the role can see, and does not navigate without permission", () => {
  assert.equal(home.canOpenTab("wo", { nav: ["home"], tiles: ["wo"] }), true);
  assert.equal(home.canOpenTab("gi", { nav: ["home"], tiles: ["wo"] }), false);
  assert.equal(home.canOpenTab("wo", { nav: [], tiles: [], signed: true }), false);
  const calls = [];
  const state = { hotel: "MSPAM", tab: "home" };
  const denied = home.openIssues({ tab: "wo", hotel: "MSPWE" }, {
    access: { nav: ["home"], tiles: ["gi"], signed: true },
    state,
    go: (tab) => calls.push(tab),
    canHotel: () => true
  });
  assert.deepEqual(denied, { ok: false, tab: "wo" });
  assert.deepEqual(calls, []);
  assert.equal(state.wof, undefined);
  const ok = home.openIssues({ tab: "wo", hotel: "MSPWE" }, {
    access: { nav: ["home", "wo"], tiles: [], signed: true },
    state,
    go: (tab) => calls.push(tab),
    canHotel: (code) => code === "MSPWE"
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.wof, "open");
  assert.equal(ok.hotel, "MSPWE");
  assert.deepEqual(calls, ["wo"]);
  const gi = home.openIssues({ tab: "gi", dept: "mine" }, {
    access: { nav: [], tiles: ["gi"], signed: true },
    state: {},
    go: (tab) => calls.push(tab)
  });
  assert.equal(gi.ok, true);
  assert.equal(gi.giv, "mine");
  const badDept = home.openIssues({ tab: "gi", dept: "nope" }, {
    access: { tiles: ["gi"], signed: true },
    state: {},
    go: (tab) => calls.push(tab)
  });
  assert.equal(badDept.giv, undefined);
  const skippedHotel = home.openIssues({ tab: "wo", hotel: "MSPMS" }, {
    access: { tiles: ["wo"], signed: true },
    state: { hotel: "MSPWE" },
    go: () => {},
    canHotel: () => false
  });
  assert.equal(skippedHotel.hotel, "MSPWE");
});

test("portfolio open-issues counts are a separate control from the hotel name", () => {
  const row = home.portfolioRow("MSPWE", "Golden Valley", { occ: 88, issues: 4 });
  row.brand = "MSPWE";
  const html = home.hotelRowHtml(row, { canOpen: (tab) => tab === "wo" });
  assert.match(html, /hhqOpenHotel\('MSPWE'\)/);
  assert.match(html, /hhqOpenIssues\(\{tab:'wo',hotel:'MSPWE'\}\)/);
  assert.match(html, /<button type="button" class="hhq-hotel-issues"/);
  const locked = home.hotelRowHtml(row, { canOpen: () => false });
  assert.equal(locked.includes("hhqOpenIssues"), false);
  assert.match(locked, /<span><b>4<\/b><small>Open issues<\/small><\/span>/);
});
