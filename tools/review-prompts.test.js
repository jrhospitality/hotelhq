const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const rp = require("../review-prompts.js");
const fold = require("../ack-fold.js");

const root = path.join(__dirname, "..");
const porter = { id: "s1", name: "Sample Porter", hotel: "MSPWE", preferred_name: "", aliases: [] };
const other = { id: "s2", name: "Sample Porter", hotel: "MSPAM", preferred_name: "", aliases: [] };

function survey(over) {
  return Object.assign({
    id: "41",
    hotel: "MSPWE",
    date: "2026-11-30",
    room: "",
    source: "medallia",
    itr: null,
    comment: ""
  }, over);
}

test("a stored comment with no text does not become a suggestion", () => {
  assert.equal(rp.suggest(survey({ itr: 4 }), [porter]), null);
  assert.equal(rp.suggest(survey({ comment: "   " }), [porter]), null);
  assert.deepEqual(rp.promptsFor([survey({ comment: "" })], [porter], "MSPWE"), []);
});

test("a ticket uses only a stored room and tells the GM to look one up when it is missing", () => {
  const bare = rp.suggest(survey({
    comment: "The shower in 214 leaks and the drain is slow."
  }), [porter]);
  assert.equal(bare.ticket, true);
  assert.equal(bare.roomKnown, false);
  assert.equal(bare.room, "");
  assert.equal(bare.followup, "apologize");
  assert.match(bare.suggestionEn, /Look the room up/);
  assert.doesNotMatch(bare.suggestionEn, /room 214/);
  assert.equal(bare.undecided.some((item) => item.code === "room"), true);
  const known = rp.suggest(survey({
    room: "214",
    comment: "The shower leaks."
  }), [porter]);
  assert.equal(known.room, "214");
  assert.match(known.suggestionEn, /room 214/);
  assert.match(known.suggestionEn, /does not create the ticket/);
  assert.equal(rp.roomOf({ room: "n/a" }), "");
  assert.equal(rp.roomOf({ room: "Lobby" }), "");
});

test("praise requires a full staff name from that hotel and does not post points", () => {
  const hit = rp.suggest(survey({
    itr: 10,
    comment: "Sample Porter was wonderful at breakfast."
  }), [porter, other]);
  assert.equal(hit.praise.length, 1);
  assert.equal(hit.praise[0].name, "Sample Porter");
  assert.equal(hit.ticket, false);
  assert.equal(hit.followup, "more");
  assert.match(hit.suggestionEn, /Points are not posted/);
  assert.match(hit.suggestionEs, /no se publican puntos/);
  const miss = rp.suggest(survey({
    itr: 10,
    comment: "The breakfast was wonderful."
  }), [porter]);
  assert.deepEqual(miss.praise, []);
  assert.equal(miss.undecided.some((item) => item.code === "praise-name"), true);
  const shortName = rp.suggest(survey({
    itr: 10,
    comment: "Joy was wonderful."
  }), [{ id: "s3", name: "Joy", hotel: "MSPWE" }]);
  assert.deepEqual(shortName.praise, []);
  const rude = rp.suggest(survey({
    comment: "Sample Porter was rude at the desk."
  }), [porter]);
  assert.deepEqual(rude.praise, []);
  assert.equal(rude.followup, "apologize");
  assert.equal(rude.undecided.some((item) => item.code === "not-praise"), true);
});

test("a low score without a work-order clue does not invent a ticket", () => {
  const row = rp.suggest(survey({
    itr: 4,
    comment: "Not a good stay overall."
  }), [porter]);
  assert.equal(row.ticket, false);
  assert.equal(row.followup, "apologize");
  assert.match(row.suggestionEn, /no ticket is suggested/);
  assert.equal(row.undecided.some((item) => item.code === "ticket-kind"), true);
});

test("the briefing block is empty unless the viewer is a GM or AGM and the surveys are live", () => {
  const live = {
    role: "GM",
    origin: "live",
    hotel: "MSPWE",
    surveys: [survey({ comment: "The wifi was not working." })],
    staff: [porter],
    acks: {},
    lang: "en"
  };
  const html = rp.homeHtml("MSPWE", live);
  assert.match(html, /id="dbReviews"/);
  assert.match(html, /Suggested next step/);
  assert.match(html, /Open guest issues/);
  assert.match(html, /Acknowledge/);
  assert.match(html, /The wifi was not working/);
  assert.doesNotMatch(html, /mailto:|gsWo|confirm_mention|openai|quore/i);
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { origin: "example" })), "");
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "Above Property" })), "");
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "AGM", surveys: [] })), "");
  const es = rp.homeHtml("MSPWE", Object.assign({}, live, { lang: "es" }));
  assert.match(es, /Siguiente paso sugerido/);
  assert.match(es, /Abrir quejas de huéspedes/);
  assert.match(es, /Enterado/);
});

test("acknowledged suggestions fold for today and older ones leave the list", () => {
  const rows = rp.promptsFor([survey({ id: "7", comment: "The toilet is broken." })], [], "MSPWE");
  const today = new Date(new Date(fold.chicagoDayStartIso()).getTime() + 60 * 60 * 1000).toISOString();
  const open = rp.renderHtml(rows, "en", {});
  assert.match(open, /Acknowledge/);
  assert.doesNotMatch(open, /hhq-ack-group/);
  const done = rp.renderHtml(rows, "en", { "7": { by: "Avery Cole (EX)", at: today } });
  assert.match(done, /hhq-ack-group/);
  assert.match(done, /Acknowledged by Avery Cole \(EX\)/);
  assert.equal(rp.renderHtml(rows, "en", { "7": { by: "Avery Cole (EX)", at: "2020-01-01T15:00:00Z" } }), "");
});

test("the page wires the suggestion into the briefing and does not add a second inbox", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const brief = fs.readFileSync(path.join(root, "daily-briefing.js"), "utf8");
  const src = fs.readFileSync(path.join(root, "review-prompts.js"), "utf8");
  assert.ok(html.indexOf('src="review-prompts.js"') < html.indexOf('src="daily-briefing.js"'));
  assert.ok(html.indexOf('src="ack-fold.js"') < html.indexOf('src="review-prompts.js"'));
  assert.match(sw, /"\.\/review-prompts\.js"/);
  assert.match(brief, /ReviewPrompts/);
  assert.match(brief, /reviewBlock\(hotel\)/);
  assert.doesNotMatch(src, /openai|anthropic|generativelanguage|mailto:|gsWo|confirm_mention|ptsAwardTo/i);
  assert.doesNotMatch(src, /service_role|SUPABASE_SERVICE|eyJ/);
});

test("acknowledgements are GM and AGM only and do not copy the comment", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261201_guest_review_prompt_acks.sql"), "utf8");
  assert.match(sql, /guest_review_prompt_leader/);
  assert.match(sql, /not \(select private\.is_above\(\)\)/);
  assert.match(sql, /'gm', 'agm'/);
  assert.match(sql, /acknowledge_guest_review_prompt/);
  assert.match(sql, /list_guest_review_prompt_acks/);
  assert.match(sql, /on conflict \(survey_id\) do nothing/);
  assert.doesNotMatch(sql, /delete from|drop table/i);
  assert.doesNotMatch(sql, /body_en|guest_name|comment_text/i);
  assert.match(sql, /The comment text is not copied here/);
});
