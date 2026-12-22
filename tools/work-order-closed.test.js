const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const closed = require("../work-order-closed.js");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const brief = fs.readFileSync(path.join(root, "daily-briefing.js"), "utf8");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261214_work_order_close_acks.sql"), "utf8");

function row(partial) {
  return Object.assign({ id: 0, room: "100", t: "Sample", p: "Low", s: "Open", photo: "" }, partial);
}

test("Closed is newest first and Open and All keep the existing order", () => {
  closed._reset();
  const list = [
    row({ id: 1, s: "Open" }),
    row({ id: 2, s: "Done", updatedAt: "2026-12-10T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z" }),
    row({ id: 3, s: "Done", closedAt: "2026-12-12T15:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" }),
    row({ id: 4, s: "Rejected", createdAt: "2026-12-11T00:00:00.000Z" }),
    row({ id: 5, s: "Duplicate", closedAt: "2026-12-13T15:00:00.000Z" }),
    row({ id: 6, s: "In Progress" }),
    row({ id: 7, s: "Done", closedAt: "2026-12-12T15:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" })
  ];
  assert.deepEqual(closed.ordered(list, "open").map((item) => item.w.id), [1, 6]);
  assert.deepEqual(closed.ordered(list, "all").map((item) => item.w.id), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(closed.ordered(list, "closed").map((item) => item.w.id), [5, 3, 7, 4, 2]);
  assert.deepEqual(closed.ordered(list, undefined).map((item) => item.w.id), [1, 2, 3, 4, 5, 6, 7]);
  const many = [];
  for (let n = 0; n < 55; n++) many.push(row({ id: n + 1, s: "Done", closedAt: new Date(Date.UTC(2026, 11, 1, n)).toISOString() }));
  const page = closed.visible(many, "closed", 50);
  assert.equal(page.rows.length, 50);
  assert.equal(page.more, 5);
  assert.equal(page.rows[0].w.id, 55);
  assert.equal(closed.visible(many, "all", 50).more, 5);
  assert.equal(closed.visible(many, "open", 1).rows.length, 0);
});

test("a closed date is the stored closed_at in Chicago and is never filled in", () => {
  closed._reset();
  const dated = row({ s: "Done", closedAt: "2026-12-01T15:22:00.000Z", updatedAt: "2026-12-02T15:22:00.000Z" });
  const blank = row({ s: "Done", updatedAt: "2026-12-02T15:22:00.000Z", createdAt: "2026-11-01T15:22:00.000Z" });
  assert.equal(closed.formatWhen("2026-12-01T15:22:00.000Z", "en"), "Dec 1, 2026, 9:22 AM");
  assert.equal(closed.formatWhen("2026-12-01T15:22:00.000Z", "es"), "1 dic 2026, 9:22 a.m.");
  assert.match(closed.closedLine(dated, "en"), /Dec 1, 2026, 9:22 AM/);
  assert.doesNotMatch(closed.closedLine(dated, "en"), /Dec 2/);
  assert.equal(closed.closedLine(blank, "en"), "");
  assert.equal(closed.closedLine(blank, "es"), "");
  assert.equal(closed.storedClose(blank), "");
});

test("review starts at December 14, 4:38 PM Central and skips Quore imports", () => {
  closed._reset();
  const ship = Date.parse(closed.SHIP_AT);
  assert.equal(closed.reviewStartMs(), ship);
  assert.equal(new Date(ship).toLocaleString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", month: "short", day: "numeric", year: "numeric" }), "Dec 14, 2026, 4:38 PM");
  const after = new Date(ship + 2 * 60 * 60 * 1000).toISOString();
  const edge = new Date(closed.reviewStartMs()).toISOString();
  const before = new Date(ship - 60 * 1000).toISOString();
  const list = [
    row({ id: 1, s: "Done", closedAt: before }),
    row({ id: 2, s: "Done", closedAt: edge, room: "305", t: "Loose towel bar" }),
    row({ id: 3, s: "Done", closedAt: after }),
    row({ id: 4, s: "Duplicate", closedAt: after }),
    row({ id: 5, s: "Rejected", closedAt: after }),
    row({ id: 6, s: "Open" }),
    row({ id: 7, s: "Done", updatedAt: after }),
    row({ id: 8, s: "Done", closedAt: after, i18n: { quore_key: "imported-1" } }),
    row({ id: 9, s: "Done", closedAt: after, quoreKey: "imported-2" })
  ];
  assert.deepEqual(closed.reviewList(list).map((w) => w.id), [3, 2]);
  assert.equal(closed.eligible(list[0]), false);
  assert.equal(closed.eligible(list[6]), false);
  assert.equal(closed.eligible(list[7]), false);
  assert.equal(closed.eligible(list[8]), false);
  assert.equal(closed.quoreKey(list[7]), "imported-1");
  assert.equal(closed.marker(list[7], "en", { authRole: "GM", surfaceRole: "GM" }, {}), "");
  const gm = { authRole: "GM", surfaceRole: "GM" };
  const fd = { authRole: "Front Desk", surfaceRole: "Front Desk" };
  assert.match(closed.marker(list[2], "en", gm, {}), /Needs review/);
  assert.match(closed.marker(list[2], "es", gm, {}), /Necesita revisión/);
  assert.equal(closed.marker(list[0], "en", gm, {}), "");
  assert.equal(closed.marker(list[2], "en", fd, {}), "");
  assert.equal(closed.seesReview({ authRole: "AGM", surfaceRole: "AGM" }), true);
  assert.equal(closed.seesReview({ authRole: "Above Property", surfaceRole: "GM" }), true);
  assert.equal(closed.seesReview({ authRole: "Above Property", surfaceRole: "Front Desk" }), false);
  assert.equal(closed.seesReview({ authRole: "Housekeeping", surfaceRole: "Housekeeping" }), false);
  assert.equal(closed.seesReview({ authRole: "Maintenance", surfaceRole: "Maintenance" }), false);
  assert.equal(closed.seesReview({ authRole: "Above Property", surfaceRole: "GM", portfolio: true }), false);
});

test("an acknowledgement folds the briefing card and counts for both leaders", () => {
  closed._reset();
  const recent = new Date(Date.parse(closed.SHIP_AT) + 60 * 60 * 1000).toISOString();
  const rows = [
    row({ id: 8, room: "305", t: "Loose towel bar", s: "Done", closedAt: recent, closedBy: "Luis Ortega (EX)", photo: "data:image/svg+xml,example" }),
    row({ id: 9, room: "Hall 2", t: "Burned-out sconce", s: "Done", closedAt: recent, photo: "" })
  ];
  const viewer = { authRole: "GM", surfaceRole: "GM" };
  const open = closed.homeHtml({ rows: rows, lang: "en", viewer: viewer, canAck: true, acks: {} });
  assert.match(open, /Closed work orders to review/);
  assert.match(open, /Loose towel bar/);
  assert.match(open, /Closed by Luis Ortega \(EX\)/);
  assert.match(open, /Acknowledge/);
  assert.match(open, /data:image\/svg\+xml,example/);
  assert.match(open, /No photo attached/);
  assert.doesNotMatch(open, /hhq-ack-group/);
  const acked = closed.homeHtml({
    rows: rows,
    lang: "es",
    viewer: viewer,
    canAck: true,
    acks: { "8": { by: "Avery Cole (EX)", at: recent } }
  });
  assert.match(acked, /Órdenes cerradas por revisar/);
  assert.match(acked, /Sin foto/);
  assert.match(acked, /Enterado/);
  assert.match(acked, /hhq-ack-group/);
  assert.match(acked, /Mostrar enterados \(1\)/);
  assert.match(acked, /Deshacer/);
  assert.match(acked, /HHQWoClose\.undo/);
  assert.match(acked, /Avery Cole \(EX\)/);
  assert.equal(closed.homeHtml({ rows: rows, viewer: { authRole: "Front Desk", surfaceRole: "Front Desk" }, canAck: true }), "");
  const hidden = closed.homeHtml({ rows: rows, lang: "en", viewer: viewer, canAck: false, acks: {} });
  assert.match(hidden, /Loose towel bar/);
  assert.doesNotMatch(hidden, /onclick="HHQWoClose\.ack/);
  closed._acks().demo["8"] = { by: "Avery Cole (EX)", at: recent };
  assert.equal(closed.undo("8"), true);
  assert.equal(closed._acks().demo["8"], undefined);
});

test("the screen pages Closed and All, and the briefing asks for the review card", () => {
  const wo = html.slice(html.indexOf("wo(){"), html.indexOf("pm(){"));
  assert.match(wo, /S\.wof='open';S\.woPage=50;save\(\);render\(\)/);
  assert.match(wo, /S\.wof='closed';S\.woPage=50;save\(\);render\(\)/);
  assert.match(wo, /S\.wof='all';S\.woPage=50;save\(\);render\(\)/);
  assert.match(wo, /Abiertas/);
  assert.match(wo, /Cerradas/);
  assert.match(wo, /Todas/);
  assert.match(wo, /class="chip /);
  assert.match(wo, /woSet\(\$\{i\}/);
  assert.match(wo, /addWoComment\(\$\{i\}/);
  assert.match(wo, /window\.HHQWoClose/);
  assert.match(wo, /lib\.visible/);
  assert.doesNotMatch(html, /await signPaths\(d\.wo\)/);
  assert.match(html, /signVisibleWo\(\)/);
  assert.match(html, /createdAt:w\.created_at\|\|"",updatedAt:w\.updated_at\|\|"",closedAt:w\.closed_at\|\|""/);
  assert.match(brief, /closedBlock\(hotel\)/);
  assert.match(brief, /HHQWoClose/);
  assert.match(brief, /lib\.homeHtml/);
  assert.match(html, /src="work-order-closed.js"/);
  assert.ok(html.indexOf('src="ack-fold.js"') < html.indexOf('src="work-order-closed.js"'));
  assert.ok(html.indexOf('src="work-order-closed.js"') < html.indexOf('src="daily-briefing.js"'));
});

test("the acknowledgement migration is additive and does not change existing tables", () => {
  assert.match(sql, /create table if not exists public\.work_order_close_acks/);
  assert.match(sql, /work_order_id bigint primary key/);
  assert.match(sql, /hotel_id text not null/);
  assert.match(sql, /acked_by uuid/);
  assert.match(sql, /acked_at timestamptz/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /private\.is_mgr_of\(p_hotel\)/);
  assert.match(sql, /private\.is_mgr_of\(v_hotel\)/);
  assert.match(sql, /on conflict \(work_order_id\) do nothing/);
  assert.match(sql, /revoke all on table public\.work_order_close_acks from public, anon, authenticated/);
  assert.doesNotMatch(sql, /alter table public\.work_orders/i);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /hampton|springhill|hotel_features/i);
});
