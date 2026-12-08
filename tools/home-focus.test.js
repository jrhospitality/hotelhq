const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const home = require("../home-focus.js");
const hhq = require("../permissions.js");

test("each role's today summary stays compact", () => {
  const snap = { arr: 42, dirty: 9, openWo: 4, rfi: 2, esc: 1, occ: 88, issues: 5, ready: 12, overduePm: 1, check: 40, runs: 3, openReq: 2, done: "3/8", progress: 1, dnd: 0, adr: 93.97, dep: 33 };
  ["Front Desk", "Housekeeping", "Housekeeper", "Maintenance", "Shuttle Driver", "House Person", "Laundry Attendant", "Breakfast Attendant", "GM", "AGM"].forEach((role) => {
    const model = home.todayModel(role, snap);
    assert.ok(model.items.length >= 1 && model.items.length <= 8, role);
  });
  assert.deepEqual(home.todayModel("Front Desk", snap).items.map((item) => item.en), ["Arrivals", "Departures", "Dirty", "Out of order", "Open WOs"]);
  assert.equal(home.todayModel("GM", snap).items[0].n, "88%");
  assert.deepEqual(home.todayModel("GM", snap).items.map((item) => item.en), ["Occupancy", "ADR", "Arrivals", "Departures", "Dirty", "Out of order", "Open issues"]);
  assert.deepEqual(home.todayModel("AGM", snap).items.map((item) => item.en), ["Occupancy", "ADR", "Arrivals", "Departures", "Dirty", "Out of order", "Open issues"]);
  assert.deepEqual(home.todayModel("JR Corporate", snap).items.map((item) => item.en), ["Occupancy", "ADR", "Arrivals", "Departures", "Dirty", "Out of order", "Open issues"]);
  assert.equal(home.todayModel("Front Desk", snap).items.some((item) => item.en === "ADR"), false);
  assert.deepEqual(home.todayModel("Housekeeping", snap).items.map((item) => item.en), ["Dirty", "Out of order", "To inspect", "Escalations"]);
  assert.deepEqual(home.todayModel("Housekeeper", snap).items.map((item) => item.en), ["Done", "In progress", "DND / refused"]);
  assert.equal(home.todayModel("GM", { dirty: 42, issues: 3, noLiveFeed: true }).items[0].n, "No live feed");
  const noFeed = home.todayModel("GM", { dirty: 42, issues: 3, noLiveFeed: true });
  assert.equal(noFeed.items.find((item) => item.en === "ADR").n, "No live feed");
  assert.equal(noFeed.items.find((item) => item.en === "Arrivals").n, "No live feed");
  assert.equal(noFeed.items.find((item) => item.en === "Departures").n, "No live feed");
  const staleSnap = { occ: 50.4, adr: 93.97, arr: 29, arrRemaining: null, dep: 33, depRemaining: 0, dirty: 42, issues: 3, occNote: "Not current, last updated Nov 30, 2026, 3:45 PM CT" };
  const staleModel = home.todayModel("GM", staleSnap);
  assert.equal(staleModel.items[0].n, "50.4%");
  assert.equal(staleModel.items.find((item) => item.en === "ADR").n, "$93.97");
  assert.equal(staleModel.items.find((item) => item.en === "Arrivals").n, "29");
  assert.equal(staleModel.items.find((item) => item.en === "Departures").n, "0 of 33");
  assert.match(staleModel.note, /Not current, last updated/);
  const html = home.kpiHtml(staleModel);
  assert.match(html, /50\.4%/);
  assert.match(html, /\$93\.97/);
  assert.match(html, /0 of 33/);
  assert.match(html, /hhq-stale-note/);
  assert.match(html, /Not current, last updated/);
  assert.doesNotMatch(html, />—</);
  assert.match(home.kpiHtml(staleModel), /grid|hhq-kpis/);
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
  assert.equal(home.slotFor("gsHome"), "scores");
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

test("front desk home puts guest request, issues, and sales lead first", () => {
  assert.deepEqual(home.fdHomeOrder(), ["guest_request", "guest_issues", "sales_lead", "local_tips", "guest_requests"]);
  const actions = home.fdActionsHtml();
  assert.match(actions, /id="hhqFdGuest"/);
  assert.match(actions, /hhqFdGuest\(\)/);
  assert.match(actions, /Guest request/);
  assert.match(actions, /id="hhqFdIssues"/);
  assert.match(actions, /go\('gi'\)/);
  assert.match(actions, /Guest issues/);
  assert.match(actions, /id="hhqFdSales"/);
  assert.match(actions, /id="slCapture"/);
  assert.match(actions, /slOpen\(\)/);
  assert.match(actions, /Sales Lead/);
  const focus = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  assert.match(focus, /Solicitud de huésped/);
  assert.match(focus, /Quejas de huéspedes/);
  assert.match(focus, /Prospecto de ventas/);
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.match(html, /"Front Desk":\["home","my","rooms","notes"\]/);
  assert.doesNotMatch(html, /"Front Desk":\["[^"]*"sched"/);
  assert.match(html, /S\.role==="Front Desk"&&t==="sched"\)return/);
  assert.match(html, /if\(!exampleMode\(\)\)return \{source:"empty"/);
  const guest = actions.indexOf("hhqFdGuest");
  const issues = actions.indexOf("hhqFdIssues");
  const sales = actions.indexOf("hhqFdSales");
  assert.ok(guest < issues && issues < sales);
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


test("today and dashboard show out-of-order counts and open the room board filtered to OOO", () => {
  assert.deepEqual(home.countOutOfOrder([
    { n: 101, s: "VD" },
    { n: 102, s: "OOO" },
    { n: 103, flow: "ooo" },
    { n: 104, oos: true, s: "OOS" }
  ]), { ooo: 2, oos: 1 });
  assert.equal(home.outOfOrderText(2, 0), "2");
  assert.equal(home.outOfOrderText(2, 1), "2 OOO · 1 OOS");
  const snap = { occ: 50.4, dirty: 34, issues: 3, ooo: 2, oos: 1, occNote: "Not current, last updated Nov 30, 2026, 3:45 PM CT" };
  const model = home.todayModel("GM", snap);
  const ooo = model.items.find((item) => item.en === "Out of order");
  assert.equal(ooo.n, "2 OOO · 1 OOS");
  assert.equal(ooo.es, "Fuera de servicio");
  assert.equal(ooo.go, "rooms");
  assert.equal(ooo.filter, "ooo");
  assert.match(model.note, /Not current, last updated/);
  const html = home.kpiHtml(model, (tab) => tab === "rooms" || tab === "wo");
  assert.match(html, /hhqOpenRooms\(\{tab:'rooms',filter:'ooo'\}\)/);
  assert.match(html, /aria-label="Out of order"/);
  assert.match(html, /hhq-stale-note/);
  assert.doesNotMatch(html, />—</);
  const blocked = home.kpiHtml(model, () => false);
  assert.equal(blocked.includes("hhqOpenRooms"), false);
  const card = home.dataCards({ ooo: "2" }).find((row) => row.id === "ooo");
  assert.equal(card.en, "Out of order");
  assert.equal(card.es, "Fuera de servicio");
  assert.equal(card.go, "rooms");
  const cols = home.compareColumns([{ ooo: "2" }]);
  assert.equal(cols.some((col) => col.id === "ooo"), true);
  const cell = home.compareCellHtml({ code: "MSPWE", ooo: "2" }, { id: "ooo" }, (tab) => tab === "rooms");
  assert.match(cell, /hhqOpenRooms\(\{tab:'rooms',filter:'ooo',hotel:'MSPWE'\}\)/);
  const calls = [];
  const state = { hotel: "MSPWE", tab: "home" };
  const ok = home.openRooms({ tab: "rooms", filter: "ooo" }, {
    access: { nav: [], tiles: ["rooms"], signed: true },
    state,
    go: (tab) => calls.push(tab)
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.board, "ooo");
  assert.deepEqual(calls, ["rooms"]);
  const denied = home.openRooms({ filter: "ooo" }, {
    access: { tiles: ["wo"], signed: true },
    state: {},
    go: (tab) => calls.push(tab)
  });
  assert.equal(denied.ok, false);
  assert.deepEqual(calls, ["rooms"]);
});

test("the GM daily briefing is placed above the Today row and stays visible in the glance layout", () => {
  const focus = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  const glance = fs.readFileSync(path.join(__dirname, "../glance-home.js"), "utf8");
  const brief = fs.readFileSync(path.join(__dirname, "../daily-briefing.js"), "utf8");
  assert.match(focus, /function placeGmBrief/);
  assert.match(focus, /todayBox\.insertAdjacentHTML\("beforebegin", above\)/);
  assert.match(focus, /placeGmBrief\(top\)/);
  assert.match(focus, /HHQBrief\.showHomeBrief/);
  assert.match(focus, /corporatePortfolioNow = corporatePortfolio/);
  const scorePlace = focus.slice(focus.indexOf('el.id === "gsHome"'), focus.indexOf('el.id === "gsHome"') + 700);
  assert.match(scorePlace, /hhq-kpis/);
  assert.match(scorePlace, /insertAdjacentElement\("afterend", el\)/);
  assert.doesNotMatch(scorePlace, /beforebegin/);
  const aboveLine = focus.slice(focus.indexOf("var above = audit"), focus.indexOf("var above = audit") + 80);
  assert.match(aboveLine, /var above = audit \+ oooRooms \+ brief \+/);
  assert.doesNotMatch(focus, /HHQBrief\.inlineHtml\) top\.insertAdjacentHTML\("beforeend"/);
  assert.doesNotMatch(glance, /#uxHero\.glance-on \.hhq-brief\{display:none/);
  assert.match(brief, /#uxHero\.hhq-home \.hhq-brief,#uxHero\.glance-on \.hhq-brief\{display:block!important\}/);
  assert.doesNotMatch(brief, /#uxHero\.glance-on \.hhq-brief:has\(#dbMissed\) \.hhq-brief-grid/);
  assert.match(glance, /surface === "GM" \|\| surface === "AGM"/);
  assert.match(focus, /HHQFdBrief\.homeHtml/);
  assert.match(focus, /todayBox\.insertAdjacentHTML\("afterend", briefHtml\)/);
});

test("GM and AGM home order puts night audit above the briefing and Today", () => {
  assert.deepEqual(home.gmHomeOrder(), ["night_audit", "ooo_rooms", "briefing", "checklists", "ooo", "guest_issues", "chargebacks", "labor", "occupancy", "adr", "arrivals", "departures", "booked_today", "dirty", "parking", "ar"]);
  const snap = { occ: 50.4, adr: 93.97, arr: 12, dep: 9, dirty: 4, issues: 9, ooo: 2, oos: 1 };
  const model = home.leaderKpiModel(home.todayModel("GM", snap));
  assert.deepEqual(model.items.map((item) => item.en), ["Occupancy", "ADR", "Arrivals", "Departures", "Dirty"]);
  assert.equal(home.todayModel("GM", snap).items.find((item) => item.en === "Open issues").go, "wo");
  assert.equal(home.todayModel("Front Desk", snap).items.some((item) => item.en === "Open issues"), false);
  const ooo = home.oooCardHtml({ ooo: 2, oos: 1 }, (tab) => tab === "rooms");
  assert.match(ooo, /id="hhqOoo"/);
  assert.match(ooo, /hhqOpenRooms\(\{tab:'rooms',filter:'ooo'\}\)/);
  assert.match(ooo, /2 OOO · 1 OOS/);
  assert.equal(home.oooCardHtml({ ooo: 1, oos: 0 }, () => false).includes("hhqOpenRooms"), false);
  const gi = home.guestIssueCardHtml({ open: 2, due: 1 });
  assert.match(gi, /onclick="go\('gi'\)"/);
  assert.match(gi, />2<\/b>/);
  assert.match(gi, /2 open · 1 due before checkout/);
  assert.doesNotMatch(gi, /go\('wo'\)/);
  const unknown = home.guestIssueCardHtml({ open: null });
  assert.match(unknown, /Open the guest-issue log/);
  assert.doesNotMatch(unknown, /<b>/);
  assert.match(home.checklistLinkHtml(), /go\('gmc'\)/);
  assert.match(home.checklistLinkHtml(), /Today&#39;s checklists/);
  const focus = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  const stack = focus.slice(focus.indexOf("function placeGmBrief"), focus.indexOf("function buildTop"));
  const marks = ["NightAudit.homeHtml", "HHQBrief.inlineHtml", "DailyAssign.homeHtml", "oooCardHtml", "guestIssueCardHtml", "Chargebacks.homeHtml", "DailyLabor.homeHtml", "AccountsReceivable.homeHtml", "GuestRequests.homeSlotHtml", "hhqParkSlot"];
  assert.match(stack, /var above = audit \+ oooRooms \+ brief \+/);
  assert.ok(stack.indexOf("NightAudit.homeHtml") < stack.indexOf("OooRooms.homeHtml"));
  assert.ok(stack.indexOf("OooRooms.homeHtml") < stack.indexOf("HHQBrief.inlineHtml"));
  assert.match(stack, /auditOpts = \{ hotel: hotel, role: surface === "AGM" \? "AGM" : "GM" \}/);
  assert.match(focus, /NightAudit\.homeHtml\(\)\)/);
  let at = -1;
  marks.forEach((mark) => {
    const found = stack.indexOf(mark);
    assert.ok(found > at, mark);
    at = found;
  });
  assert.match(focus, /!desk && !leader && arrivalOnHome\(\) && window\.GuestRequests && GuestRequests\.homeHtml/);
  assert.match(focus, /arrivalOnHome\(\) && window\.GuestRequests && GuestRequests\.homeHtml/);
  assert.match(focus, /GuestRequests\.homeHtml\(\)/);
  ["Above Property", "JR Corporate", "above_property", "corporate"].forEach((role) => {
    assert.equal(home.hidesReservationHome(role), true, role);
  });
  ["GM", "AGM", "Front Desk", "Night Audit"].forEach((role) => {
    assert.equal(home.hidesReservationHome(role), false, role);
  });
  assert.match(focus, /isGmAgmHome\(\)/);
  assert.match(focus, /leaderKpiModel\(model\)/);
});


test("today shows live ADR to leaders only, and arrivals or departures with remaining vs total", () => {
  assert.equal(home.formatAdr(93.97), "$93.97");
  assert.equal(home.formatAdr(93), "$93.00");
  assert.equal(home.moveText(29, null), "29");
  assert.equal(home.moveText(33, 0), "0 of 33");
  assert.equal(home.seesRevenue("GM"), true);
  assert.equal(home.seesRevenue("AGM"), true);
  assert.equal(home.seesRevenue("JR Corporate"), true);
  assert.equal(home.seesRevenue("Front Desk"), false);
  assert.equal(home.seesRevenue("Housekeeping"), false);
  const snap = { occ: 51.28, adr: 93, arr: 30, dep: 33, depRemaining: 0, dirty: 34, issues: 5, ooo: 0 };
  const gm = home.todayModel("GM", snap);
  assert.deepEqual(gm.items.map((item) => item.en), ["Occupancy", "ADR", "Arrivals", "Departures", "Dirty", "Out of order", "Open issues"]);
  assert.equal(gm.items.find((item) => item.en === "ADR").n, "$93.00");
  assert.equal(gm.items.find((item) => item.en === "Arrivals").n, "30");
  assert.equal(gm.items.find((item) => item.en === "Departures").n, "0 of 33");
  assert.equal(home.todayModel("Front Desk", snap).items.some((item) => item.en === "ADR"), false);
  const src = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  assert.match(src, /minmax\(0,1fr\)/);
  assert.match(src, /@media\(min-width:640px\)\{\.hhq-kpis\.hhq-slim\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  assert.match(src, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("GM and AGM Today row keeps booked today and leaves same-day bookings off", () => {
  const snap = {
    occ: 53.85,
    adr: 95.25,
    arr: 18,
    dep: 26,
    depRemaining: 0,
    dirty: 69,
    issues: 4,
    ooo: 0,
    bookedToday: { booked: 21, forToday: 3, forFuture: 18 },
    sameDay: { actual: 27, mtd: 344, ytd: 3421, dateEn: "Nov 30, 2026", dateEs: "30 nov 2026", stale: false }
  };
  const gm = home.todayModel("GM", snap);
  assert.deepEqual(gm.items.map((item) => item.en), [
    "Occupancy", "ADR", "Arrivals", "Departures", "Booked today", "Dirty", "Out of order", "Open issues"
  ]);
  assert.equal(gm.items.find((item) => item.en === "Arrivals").n, "18");
  assert.equal(gm.items.find((item) => item.en === "Booked today").n, "21");
  assert.equal(gm.items.find((item) => item.en === "Booked today").detailEn, "3 for today · 18 for future");
  assert.equal(gm.items.some((item) => item.kpi === "same-day"), false);
  const shown = home.leaderKpiModel(gm);
  assert.deepEqual(shown.items.map((item) => item.en), [
    "Occupancy", "ADR", "Arrivals", "Departures", "Booked today", "Dirty"
  ]);
  const agm = home.todayModel("AGM", snap);
  assert.equal(agm.items.some((item) => item.en === "Booked today"), true);
  assert.equal(home.todayModel("Front Desk", snap).items.some((item) => item.kpi === "booked-today"), false);
  assert.equal(home.todayModel("Housekeeping", snap).items.some((item) => item.kpi === "booked-today"), false);
  assert.equal(home.todayModel("JR Corporate", snap).items.some((item) => item.en === "Booked today"), false);
  assert.equal(home.todayModel("Above Property", snap).items.some((item) => item.kpi === "booked-today"), false);
  const plain = home.todayModel("GM", { occ: 70, adr: 100, arr: 10, dep: 8, dirty: 1, issues: 0, ooo: 0 });
  assert.equal(plain.items.some((item) => item.en === "Booked today"), false);
  const html = home.kpiHtml(gm);
  assert.match(html, /data-kpi="booked-today"/);
  assert.match(html, />21<\/b>/);
  assert.match(html, /3 for today · 18 for future/);
  assert.doesNotMatch(html, /data-kpi="same-day"/);
  assert.doesNotMatch(html, /Same Day Bookings/);
  assert.doesNotMatch(html, /room night/i);
  assert.doesNotMatch(html, /27/);
  assert.doesNotMatch(html, /344/);
  global.LANG = "es";
  try {
    const es = home.kpiHtml(home.todayModel("AGM", snap));
    assert.match(es, /Reservado hoy/);
    assert.match(es, /3 para hoy · 18 para el futuro/);
    assert.doesNotMatch(es, /Reservas del mismo día/);
    assert.doesNotMatch(es, /room night/i);
  } finally {
    delete global.LANG;
  }
  const staleSnap = {
    occ: 53.85,
    adr: 95.25,
    arr: 18,
    dep: 26,
    dirty: 1,
    issues: 0,
    ooo: 0,
    occNote: "Not current, last updated Dec 1, 2026, 10:00 AM CT",
    bookedToday: {
      stale: true,
      booked: 21,
      forToday: 3,
      forFuture: 18,
      noteEn: "Not current, last updated Dec 1, 2026, 10:00 AM CT",
      noteEs: "No está actualizado, última actualización 1 dic 2026, 10:00 a.m. CT"
    }
  };
  const staleHtml = home.kpiHtml(home.todayModel("GM", staleSnap));
  assert.match(staleHtml, /data-kpi="booked-today"/);
  assert.match(staleHtml, /Not current, last updated Dec 1, 2026, 10:00 AM CT/);
  assert.doesNotMatch(staleHtml, /data-kpi="booked-today"[^>]*>[^<]*<b>21<\/b>/);
  assert.doesNotMatch(staleHtml, /3 for today/);
  assert.doesNotMatch(staleHtml, /room night/i);
  const focus = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  assert.match(focus, /bookedTodayDisplay/);
  assert.doesNotMatch(focus, /sameDayDisplay/);
  assert.doesNotMatch(focus, /Same Day Bookings/);
  assert.doesNotMatch(focus, /room night/i);
  assert.doesNotMatch(focus, /hotelkey_live_reservation_activity/);
});

test("live sales-lead KPIs use stored counts, and a click opens the leads list", () => {
  const sl = require("../sales-leads.js");
  const demo = sl.buildDemo("2026-12-01T16:00:00.000Z");
  assert.equal(demo.leads.length, 5);
  const kept = home.liveLeadState(demo, true);
  assert.equal(kept.origin, "example");
  assert.equal(home.leadDisplay(kept, sl.HOTELS).total, 5);

  const discarded = home.liveLeadState(demo, false);
  assert.equal(discarded.origin, "empty");
  assert.deepEqual(discarded.leads, []);
  const none = home.leadDisplay(discarded, sl.HOTELS);
  assert.equal(none.total, 0);
  assert.equal(none.avgHours, null);
  sl.HOTELS.forEach((code) => {
    assert.equal(none.byHotel[code].leads, 0);
    assert.equal(none.byHotel[code].hours, null);
  });

  const stored = {
    origin: "supabase",
    leads: [],
    rollup: sl.HOTELS.map((hotel) => ({ hotel, total: 0, responded: 0, awaiting: 0, avgHours: null }))
  };
  const live = home.leadDisplay(home.liveLeadState(stored, false), sl.HOTELS);
  assert.equal(live.total, 0);
  assert.equal(live.avgHours, null);
  assert.equal(home.leadDisplay({ origin: "loading", leads: [] }, sl.HOTELS), null);
  assert.equal(home.leadDisplay({ origin: "error", leads: [] }, sl.HOTELS), null);

  const answered = home.leadDisplay({
    origin: "supabase",
    leads: [],
    rollup: [
      { hotel: "MSPWE", total: 1, responded: 1, awaiting: 0, avgHours: 4 },
      { hotel: "MSPAM", total: 0, responded: 0, awaiting: 0, avgHours: null },
      { hotel: "MSPMS", total: 0, responded: 0, awaiting: 0, avgHours: null }
    ]
  }, sl.HOTELS);
  assert.equal(answered.total, 1);
  assert.equal(answered.byHotel.MSPWE.hours, 4);
  assert.equal(answered.byHotel.MSPAM.leads, 0);
  assert.equal(answered.byHotel.MSPAM.hours, null);
  const waiting = home.leadDisplay({
    origin: "supabase",
    leads: [],
    rollup: [{ hotel: "MSPWE", total: 1, responded: 0, awaiting: 1, avgHours: null }]
  }, ["MSPWE"]);
  assert.equal(waiting.total, 1);
  assert.equal(waiting.avgHours, null);
  assert.equal(waiting.byHotel.MSPWE.hours, null);
  assert.deepEqual(home.dataCards({ leads: "1", avgHours: waiting.avgHours }).map((card) => card.id), ["leads"]);

  const zero = home.dataCards({ leads: String(live.total), avgHours: live.avgHours });
  assert.deepEqual(zero.map((card) => card.id), ["leads"]);
  assert.equal(zero[0].value, "0");
  assert.equal(zero[0].en, "Sales leads");
  assert.equal(zero[0].es, "Prospectos");
  assert.equal(zero[0].go, "sleads");
  const withTime = home.dataCards({ leads: "1", avgHours: sl.formatHours(answered.avgHours) });
  const response = withTime.find((card) => card.id === "response");
  assert.equal(response.value, "4");
  assert.equal(response.en, "Avg response hrs");
  assert.equal(response.es, "Horas de respuesta");
  assert.equal(response.go, "sleads");

  const allow = (tab) => tab === "sleads";
  const deny = () => false;
  const stat = home.statCardHtml(zero[0], allow);
  assert.match(stat, /data-kpi="leads"/);
  assert.match(stat, /hhqOpenLeads\(\{tab:'sleads'\}\)/);
  assert.match(stat, /aria-label="Sales leads"/);
  assert.match(stat, />0<\/b><span>Sales leads<\/span>/);
  assert.equal(home.statCardHtml(zero[0], deny).includes("button"), false);
  const time = home.statCardHtml(response, allow);
  assert.match(time, /hhqOpenLeads\(\{tab:'sleads'\}\)/);
  assert.match(time, /aria-label="Avg response hrs"/);
  assert.match(time, />4<\/b><span>Avg response hrs<\/span>/);

  const cols = home.compareColumns(sl.HOTELS.map((code) => ({
    code,
    leads: "0",
    hours: null
  })));
  assert.deepEqual(cols.map((col) => col.id), ["leads"]);
  assert.equal(cols[0].en, "Leads");
  assert.equal(cols[0].es, "Prospectos");
  const cell = home.compareCellHtml({ code: "MSPWE", leads: "0" }, { id: "leads" }, allow);
  assert.match(cell, /hhqOpenLeads\(\{tab:'sleads',hotel:'MSPWE'\}\)/);
  assert.match(cell, />0</);
  assert.match(cell, /aria-label="Sales leads"/);
  const hourCell = home.compareCellHtml({ code: "MSPAM", hours: "4" }, { id: "hours" }, allow);
  assert.match(hourCell, /hhqOpenLeads\(\{tab:'sleads',hotel:'MSPAM'\}\)/);
  assert.match(hourCell, /aria-label="Avg response hrs"/);
  assert.equal(home.compareCellHtml({ code: "MSPWE", leads: "0" }, { id: "leads" }, deny).includes("button"), false);

  global.LANG = "es";
  try {
    const esStat = home.statCardHtml(zero[0], allow);
    assert.match(esStat, /aria-label="Prospectos"/);
    assert.match(esStat, />0<\/b><span>Prospectos<\/span>/);
    const esTime = home.statCardHtml(response, allow);
    assert.match(esTime, /aria-label="Horas de respuesta"/);
    assert.match(esTime, />4<\/b><span>Horas de respuesta<\/span>/);
    const esCell = home.compareCellHtml({ code: "MSPMS", leads: "0" }, { id: "leads" }, allow);
    assert.match(esCell, /aria-label="Prospectos"/);
    assert.match(esCell, /hhqOpenLeads\(\{tab:'sleads',hotel:'MSPMS'\}\)/);
  } finally {
    delete global.LANG;
  }

  const calls = [];
  const state = { hotel: "MSPWE", tab: "home" };
  const opened = home.openLeads({}, {
    access: { tiles: ["sleads"], signed: true },
    state,
    go: (tab) => calls.push(tab)
  });
  assert.equal(opened.ok, true);
  assert.equal(state.hotel, "MSPWE");
  assert.deepEqual(calls, ["sleads"]);
  const drilled = home.openLeads({ hotel: "MSPAM" }, {
    access: { tiles: ["sleads"], signed: true },
    state,
    go: (tab) => calls.push(tab),
    canHotel: (code) => code === "MSPAM"
  });
  assert.equal(drilled.ok, true);
  assert.equal(state.hotel, "MSPAM");
  assert.equal(state.hhqDrill, undefined);
  assert.deepEqual(calls, ["sleads", "sleads"]);
  global.authRole = () => "Above Property";
  global.meUser = () => ({ hotel: null, role: "Above Property" });
  const corp = { hotel: "MSPWE", tab: "home" };
  const switched = home.openLeads({ hotel: "MSPMS" }, {
    access: { role: "GM", tiles: ["sleads"], signed: true },
    state: corp,
    go: (tab) => calls.push(tab)
  });
  assert.equal(switched.ok, true);
  assert.equal(corp.hotel, "MSPMS");
  global.authRole = () => "GM";
  global.meUser = () => ({ hotel: "MSPWE", role: "GM" });
  const own = { hotel: "MSPWE", tab: "home" };
  const stayed = home.openLeads({ hotel: "MSPAM" }, {
    access: { role: "GM", tiles: ["sleads"], signed: true },
    state: own,
    go: (tab) => calls.push(tab)
  });
  assert.equal(stayed.ok, true);
  assert.equal(own.hotel, "MSPWE");
  delete global.authRole;
  delete global.meUser;
  const desk = home.openLeads({}, {
    access: { tiles: ["slead"], signed: true },
    state: { hotel: "MSPWE", tab: "home" },
    go: (tab) => calls.push(tab)
  });
  assert.equal(desk.ok, false);
  assert.deepEqual(calls, ["sleads", "sleads", "sleads", "sleads"]);

  const src = fs.readFileSync(path.join(__dirname, "../home-focus.js"), "utf8");
  const demoFn = src.slice(src.indexOf("function demoLeadsNow"), src.indexOf("function leadBundle"));
  assert.match(demoFn, /if \(liveApp\(\)\) return false/);
  const body = src.slice(src.indexOf("function leadBundle"), src.indexOf("function hotelFacts"));
  const liveFrom = body.indexOf("currentState");
  assert.ok(liveFrom > 0);
  assert.match(body.slice(0, liveFrom), /demoLeadsNow\(\)/);
  assert.match(body.slice(0, liveFrom), /buildDemo/);
  assert.doesNotMatch(body.slice(liveFrom), /buildDemo/);
  assert.match(body, /liveLeadState\(/);
  const facts = src.slice(src.indexOf("function hotelFacts"), src.indexOf("function dataBoardHtml"));
  assert.doesNotMatch(facts, /buildDemo/);
  assert.match(facts, /leadDisplay\(leadBundle\(\)/);
  const palette = fs.readFileSync(path.join(__dirname, "../decision-charts.js"), "utf8");
  assert.match(palette, /\.hhq-kpis button\.hhq-kpi-go/);
});
