const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const brief = require("../daily-briefing.js");
const rp = require("../review-prompts.js");
const closed = require("../work-order-closed.js");
const ooo = require("../ooo-rooms.js");

const root = path.join(__dirname, "..");

/* Operator SQL smoke (not CI; run in the SQL editor on a branch database):
   1. select * from private.survey_issue_preview('MSPWE', current_date - 30);
      should return rows.
   2. With the switch ON in a branch DB, insert a synthetic guest_reviews row
      (fake external_id, room 101, text 'Toilet plugged') and expect 1 work
      order with source = 'guest_survey'.
   3. Update that same row again and expect still 1 work order.
   Production stays off until private.survey_issue_settings.enabled is set true. */

function roomItem(over) {
  return Object.assign({
    id: "demo-room",
    review_date: "2026-12-01",
    department: "maintenance",
    category: "Toilet",
    priority: "High",
    summary_en: "EXAMPLE: toilet needs a look",
    summary_es: "EJEMPLO: el inodoro necesita revisión",
    public_area: null,
    room_hint: "101",
    maybe_resolved: false,
    example: true,
    comment: "Do not show this guest sentence."
  }, over);
}

test("the survey card renders a confirm-only room hint and never the guest text", () => {
  const html = brief.surveyHtml([roomItem(), brief.demoSurveyItems()[1]], "en", {
    "demo-room": "That room isn't at this hotel."
  });
  assert.match(html, /Guest survey: look up the room/);
  assert.match(html, /id="dbSurvey"/);
  assert.match(html, /Toilet/);
  assert.match(html, /Maintenance/);
  assert.match(html, /EXAMPLE/);
  assert.match(html, /Survey /);
  assert.match(html, /2026/);
  assert.match(html, /EXAMPLE: toilet needs a look/);
  assert.match(html, /The comment mentions room 101\. Confirm before using it\./);
  assert.match(html, /That room isn(?:'|&#39;)t at this hotel\./);
  assert.match(html, /Create work order/);
  assert.match(html, /Dismiss/);
  assert.match(html, /Cleanliness/);
  assert.match(html, /Housekeeping/);
  assert.match(html, /May have been handled during the stay\./);
  assert.match(html, /Create ticket for Pool/);
  assert.match(html, /id="dbSurveyRoom-demo-room"/);
  assert.doesNotMatch(html, /id="dbSurveyRoom-demo-room"[^>]*\svalue=/);
  assert.doesNotMatch(html, /Do not show this guest sentence/);
  assert.equal(brief.surveyHtml([], "en"), "");
  const es = brief.surveyHtml([roomItem(), brief.demoSurveyItems()[1]], "es");
  assert.match(es, /Encuesta de huésped: busca la habitación/);
  assert.match(es, /EJEMPLO: el inodoro necesita revisión/);
  assert.match(es, /El comentario menciona la habitación 101\. Confírmala antes de usarla\./);
  assert.match(es, /Crear orden de trabajo/);
  assert.match(es, /Descartar/);
  assert.match(es, /Limpieza/);
  assert.match(es, /Mantenimiento/);
  assert.match(es, /Puede que se haya atendido durante la estadía\./);
  assert.match(es, /Crear ticket para Pool/);
  assert.doesNotMatch(es, /Do not show this guest sentence/);
  const areaOnly = brief.surveyHtml([brief.demoSurveyItems()[1]], "en");
  assert.doesNotMatch(areaOnly, /dbSurveyRoom-/);
});

test("MSPWE suggestions name the automatic ticket or the briefing wait", () => {
  const porter = { id: "s1", name: "Sample Porter", hotel: "MSPWE", preferred_name: "", aliases: [] };
  const base = {
    id: "41",
    hotel: "MSPWE",
    date: "2026-12-01",
    room: "214",
    source: "medallia",
    comment: "The shower leaks."
  };
  const created = rp.suggest(Object.assign({}, base, {
    surveyIssues: [{ status: "ticketed", workOrderId: 12 }]
  }), [porter]);
  assert.match(created.suggestionEn, /Work order #12 was created automatically\./);
  assert.doesNotMatch(created.suggestionEn, /does not create the ticket/);
  assert.match(created.suggestionEn, /Follow up with the guest to apologize/);
  assert.match(created.suggestionEs, /La orden de trabajo #12 se creó automáticamente\./);
  const lines = rp.renderHtml([created], "en", {}, false);
  assert.match(lines, /Work order #12 was created automatically/);
  assert.match(lines, /Follow up: apologize/);
  const waiting = rp.suggest(Object.assign({}, base, {
    room: "",
    surveyIssues: [{ status: "needs_room", workOrderId: null }, { status: "ticketed", workOrderId: 4 }, { status: "ticketed", workOrderId: 9 }]
  }), []);
  assert.match(waiting.suggestionEn, /Work orders #4 and #9 were created automatically\./);
  assert.match(waiting.suggestionEn, /Waiting for the room on your Daily Briefing\./);
  assert.match(waiting.suggestionEs, /Esperando la habitación en tu Resumen diario\./);
  const plain = rp.suggest(base, [porter]);
  assert.match(plain.suggestionEn, /does not create the ticket/);
  const other = rp.suggest(Object.assign({}, base, {
    hotel: "MSPAM",
    surveyIssues: [{ status: "ticketed", workOrderId: 12 }]
  }), []);
  assert.match(other.suggestionEn, /does not create the ticket/);
  assert.doesNotMatch(other.suggestionEn, /created automatically/);
  const ms = rp.suggest(Object.assign({}, base, { hotel: "MSPMS" }), []);
  assert.match(ms.suggestionEn, /does not create the ticket/);
});

test("guest survey work orders carry a badge on the list, the briefing, and out-of-order rooms", () => {
  const recent = new Date(Date.parse(closed.SHIP_AT) + 60 * 60 * 1000).toISOString();
  const html = closed.homeHtml({
    rows: [{
      id: 15,
      room: "214",
      t: "EXAMPLE guest survey: shower needs a look",
      s: "Done",
      closedAt: recent,
      source: "guest_survey",
      photo: "",
      photo_paths: [],
      comments: []
    }],
    lang: "en",
    viewer: { authRole: "GM", surfaceRole: "GM" },
    canAck: true,
    acks: {}
  });
  assert.match(html, /Guest survey/);
  assert.match(html, /EXAMPLE guest survey: shower needs a look/);
  const es = closed.homeHtml({
    rows: [{ id: 15, room: "214", t: "EXAMPLE", s: "Done", closedAt: recent, source: "guest_survey" }],
    lang: "es",
    viewer: { authRole: "AGM", surfaceRole: "AGM" },
    canAck: false,
    acks: {}
  });
  assert.match(es, /Encuesta de huésped/);
  const plain = closed.homeHtml({
    rows: [{ id: 8, room: "305", t: "Loose towel bar", s: "Done", closedAt: recent }],
    lang: "en",
    viewer: { authRole: "GM", surfaceRole: "GM" },
    canAck: true,
    acks: {}
  });
  assert.doesNotMatch(plain, /Guest survey|Encuesta de huésped/);
  const model = ooo.build({
    hotel: "MSPWE",
    now: "2026-12-02T18:00:00.000Z",
    lang: "en",
    rooms: [{ hotel: "MSPWE", room: "302", ooo: true, source: "hotelhq", since: "2026-11-01T18:00:00.000Z" }],
    reasons: [{ hotel: "MSPWE", room: "302", reason: "renovation", since: "2026-11-01T18:00:00.000Z" }],
    orders: [{
      hotel: "MSPWE",
      room: "302",
      id: "9",
      title: "EXAMPLE guest survey: bath needs a look",
      status: "Open",
      source: "guest_survey",
      createdAt: "2026-11-01T18:00:00.000Z",
      updatedAt: "2026-12-01T18:00:00.000Z"
    }]
  });
  const list = ooo.listHtml(model, { lang: "es" });
  assert.match(list, /Encuesta de huésped/);
  assert.match(list, /EXAMPLE guest survey: bath needs a look/);
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(index, /function woSurveyBadge/);
  assert.match(index, /source:w\.source\|\|""/);
  assert.match(index, /surveyIssueId:w\.survey_issue_id/);
  assert.match(index, /S\.woSurvey=!S\.woSurvey/);
  assert.match(index, /Guest survey/);
  const floors = fs.readFileSync(path.join(root, "floor-maps.js"), "utf8");
  assert.match(floors, /Guest survey/);
  const orders = fs.readFileSync(path.join(root, "ooo-rooms.js"), "utf8");
  assert.match(orders, /source,survey_issue_id/);
});

test("send-push routes housekeeping survey tickets and keeps the HotelHQ portal", () => {
  const push = fs.readFileSync(path.join(root, "supabase/functions/send-push/index.ts"), "utf8");
  assert.match(push, /const PORTAL = "https:\/\/jrhospitality\.github\.io\/hotelhq\/"/);
  assert.doesNotMatch(push, /JR-staff-page/);
  const block = push.slice(push.indexOf('"work_order.created"'), push.indexOf('"pm_overdue"'));
  assert.match(block, /department,source/);
  assert.match(block, /housekeeping \? \["hk_lead", "gm", "agm"\] : \["maintenance", "gm", "agm"\]/);
  assert.match(block, /Guest survey · /);
  assert.match(block, /Encuesta · /);
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261215_survey_auto_work_orders.sql"), "utf8");
  assert.match(sql, /private\.survey_issue_settings/);
  assert.match(sql, /'MSPWE', false, 14/);
  assert.match(sql, /public\.list_survey_issues/);
  assert.doesNotMatch(sql, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  assert.doesNotMatch(sql, /@[a-z0-9.-]+\.[a-z]{2,}/i);
});
