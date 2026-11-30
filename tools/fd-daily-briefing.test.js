const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const brief = require("../fd-daily-briefing.js");
const gr = require("../guest-requests.js");

test("empty sections are omitted and counts use open items", () => {
  const secs = brief.sections({
    notes: [{ id: "n1", line: "Late arrivals noted", unread: true }],
    vips: [{ id: "v1", line: "Taylor Kim (EX) · Rm 305 · IHG Diamond Elite", eliteTier: "IHG Diamond Elite", room: "305" }],
    meetings: [],
    groups: [{ id: "g1", line: "Demo Soccer Club (EX) · 12 rooms" }],
    shuttle: null,
    requests: [],
    ooo: [{ id: "o1", line: "Rm 202", room: "202" }],
    weather: [{ id: "w1", line: "48°F, light rain (EXAMPLE)" }],
    events: []
  });
  assert.deepEqual(secs.map((s) => s.id), ["notes", "vips", "groups", "ooo", "weather"]);
  assert.equal(secs.find((s) => s.id === "vips").count, 1);
  assert.equal(brief.sections({}).length, 0);
  assert.equal(brief.openCount(secs), 5);
});

test("VIP section keeps elite tiers only", () => {
  assert.equal(brief.isEliteTier("IHG Diamond Elite"), true);
  assert.equal(brief.isEliteTier("Hilton Diamond"), true);
  assert.equal(brief.isEliteTier("Marriott Titanium"), true);
  assert.equal(brief.isEliteTier("Ambassador"), true);
  assert.equal(brief.isEliteTier("Silver"), false);
  assert.equal(brief.isEliteTier("Club member"), false);
  const secs = brief.sections({
    vips: [
      { id: "a", line: "Rm 412 · anniversary, champagne at check-in (EXAMPLE)" },
      { id: "b", line: "Rm 305 · elite member, early arrival (EXAMPLE)", room: "305" },
      { id: "c", line: "Pat Lee (EX) · Rm 210 · IHG Platinum Elite", eliteTier: "IHG Platinum Elite", room: "210" }
    ]
  });
  assert.equal(secs.length, 1);
  assert.deepEqual(secs[0].open.map((row) => row.id), ["b", "c"]);
});

test("manual briefing lines parse rooms and drop non-elite VIPs", () => {
  const man = brief.fromManual({
    vips: ["Rm 412 · anniversary, champagne at check-in (EXAMPLE)", "Rm 305 · elite member, early arrival (EXAMPLE)"],
    groups: ["Demo Soccer Club · 12 rooms · buses at 3 PM (EXAMPLE)"],
    events: ["Demo: school fundraiser in the ballroom at 6 PM (EXAMPLE)"],
    wx: "Demo: 48°F, light rain this afternoon (EXAMPLE)",
    ex: 1
  });
  assert.equal(man.vips.length, 1);
  assert.equal(man.vips[0].room, "305");
  assert.equal(man.groups.length, 1);
  assert.equal(man.weather.length, 1);
  assert.equal(man.events.length, 1);
});

test("demo data uses example names only and includes Spanish labels", () => {
  const demo = brief.demoEntries(new Date("2026-11-30T18:00:00Z"));
  const blob = JSON.stringify(demo);
  assert.match(blob, /\(EX\)|EXAMPLE/);
  assert.doesNotMatch(blob, /\b(SSN|passport|email@|@gmail)\b/i);
  demo.vips.forEach((row) => assert.equal(brief.isEliteVip(row), true));
  const htmlEs = brief.cardHtml(brief.sections(demo), "es");
  const htmlEn = brief.cardHtml(brief.sections(demo), "en");
  assert.match(htmlEn, /id="hhqFdBrief"/);
  assert.match(htmlEn, /Daily briefing/);
  assert.match(htmlEn, /VIP arrivals/);
  assert.match(htmlEn, /Taylor Kim \(EX\)/);
  assert.match(htmlEs, /Informe diario/);
  assert.match(htmlEs, /Llegadas VIP/);
  assert.match(htmlEs, /Notas de turno/);
  assert.match(htmlEs, /Enterado/);
  assert.match(htmlEs, /Salones|Grupos|Clima|Eventos/);
});

test("acknowledged briefing items collapse into a compact group", () => {
  const demo = brief.demoEntries();
  const acked = { "ex-vip-2": { by: "Jordan Lee (EX)", at: "2026-11-30T15:15:00Z" } };
  const secs = brief.sections(demo, acked);
  const vips = secs.find((s) => s.id === "vips");
  assert.equal(vips.count, 1);
  assert.equal(vips.done.length, 1);
  assert.equal(vips.done[0].id, "ex-vip-2");
  const html = brief.cardHtml(secs, "en");
  assert.match(html, /hhq-ack-group/);
  assert.match(html, /Acknowledged \(1\)/);
  assert.match(html, /Sam Ortiz \(EX\)/);
  assert.ok(html.indexOf("Got it") < html.indexOf("Acknowledged (1)"));
});

test("live entry rows map to sections without extra guest fields", () => {
  const mapped = brief.fromEntryRows([
    { id: 1, kind: "vip", guest_label: "Chris Park (EX)", room: "122", elite_tier: "Diamond", note: "Late arrival" },
    { id: 2, kind: "vip", guest_label: "Alex (EX)", room: "100", elite_tier: "Silver" },
    { id: 3, kind: "group", title: "Robotics Team (EX)", rooms_count: 6, in_house: false, note: "Bus at 4" },
    { id: 4, kind: "weather", title: "Flurries after 8 PM", archived_at: "2026-11-30T01:00:00Z" },
    { id: 5, kind: "weather", title: "Clear and cold" }
  ]);
  assert.equal(mapped.vips.length, 1);
  assert.match(mapped.vips[0].line, /Chris Park \(EX\).*122.*Diamond/);
  assert.equal(mapped.groups[0].roomsCount, 6);
  assert.equal(mapped.weather.length, 1);
  assert.equal(mapped.weather[0].line, "Clear and cold");
});

test("migration is additive and the script loads before home-focus", () => {
  const root = path.join(__dirname, "..");
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261130_fd_daily_briefing.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.fd_briefing_entries/);
  assert.match(sql, /create table if not exists public\.fd_briefing_acks/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /elite_tier/);
  assert.match(sql, /guest_label/);
  assert.match(sql, /private\.is_mgr_of/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const src = html.indexOf('src="fd-daily-briefing.js"');
  const focus = html.indexOf('src="home-focus.js"');
  assert.ok(src > 0 && focus > src);
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /fd-daily-briefing\.js/);
});

test("arrival requests sit under shift notes and use merged HotelKey cards", () => {
  const model = gr.demoModel("MSPWE", "2026-11-25");
  const rows = brief.fromGuestRequests(model);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.room), ["118", "128", "204"]);
  const room128 = rows.find((row) => row.room === "128");
  assert.match(room128.line, /Rm 128/);
  assert.match(room128.line, /complimentary parking for this stay/);
  assert.doesNotMatch(room128.line, /Hotel Collect Booking/);
  assert.equal(rows.some((row) => /Extra pillows|Quiet room|checked out/.test(row.line)), false);
  const secs = brief.sections({
    notes: [{ id: "n1", line: "Late arrivals noted", unread: true }],
    requests: rows,
    vips: [{ id: "v1", line: "Taylor Kim (EX) · Rm 305 · IHG Diamond Elite", eliteTier: "IHG Diamond Elite", room: "305" }]
  });
  assert.deepEqual(secs.map((s) => s.id), ["notes", "requests", "vips"]);
  assert.equal(secs.find((s) => s.id === "requests").en, "Arrival requests");
  assert.equal(secs.find((s) => s.id === "requests").es, "Solicitudes de llegada");
  const html = brief.cardHtml(secs, "en");
  assert.match(html, /Arrival requests/);
  assert.ok(html.indexOf("Arrival requests") < html.indexOf("VIP arrivals"));
  const htmlEs = brief.cardHtml(secs, "es");
  assert.match(htmlEs, /Solicitudes de llegada/);
});
