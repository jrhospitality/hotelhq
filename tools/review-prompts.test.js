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
  assert.equal(hit.followup, null);
  assert.doesNotMatch(hit.suggestionEn, /Follow up/);
  assert.match(hit.suggestionEn, /Points are not posted/);
  assert.match(hit.suggestionEs, /no se publican puntos/);
  assert.equal(rp.suggest(survey({
    itr: 10,
    comment: "The breakfast was wonderful."
  }), [porter]), null);
  assert.equal(rp.suggest(survey({
    itr: 10,
    comment: "Joy was wonderful."
  }), [{ id: "s3", name: "Joy", hotel: "MSPWE" }]), null);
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
  assert.equal(row.scoreKind, "itr");
  assert.equal(row.scoreLabel, "ITR 4 of 10");
  assert.match(row.suggestionEn, /no ticket is suggested/);
  assert.equal(row.undecided.some((item) => item.code === "ticket-kind"), true);
});

test("overall scores stay on their own scale and a missing scale is not a low ITR", () => {
  const perfect = rp.suggest(survey({
    scoreKind: "overall",
    score: 5,
    scale: 5,
    comment: "Sample Porter was wonderful."
  }), [porter]);
  assert.equal(perfect.followup, null);
  assert.equal(perfect.scoreLabel, "5 of 5");
  assert.equal(rp.isLow(rp.scoreParts(survey({ scoreKind: "overall", score: 5, scale: 5 }))), false);
  const poor = rp.suggest(survey({
    scoreKind: "overall",
    score: 2,
    scale: 5,
    comment: "The stay was ordinary."
  }), []);
  assert.equal(poor.followup, "apologize");
  assert.equal(poor.scoreLabel, "2 of 5");
  assert.doesNotMatch(poor.scoreLabel, /ITR/);
  const ten = rp.suggest(survey({
    scoreKind: "overall",
    score: 5,
    scale: 10,
    comment: "The stay was ordinary."
  }), []);
  assert.equal(ten.followup, "apologize");
  assert.equal(ten.scoreLabel, "5 of 10");
  const bare = rp.suggest(survey({
    scoreKind: "overall",
    score: 2,
    scale: null,
    comment: "The stay was ordinary."
  }), []);
  assert.equal(bare, null);
  assert.equal(rp.isLow(rp.scoreParts(survey({ scoreKind: "overall", score: 2, scale: null }))), false);
});

test("a high score with no defect and no praise name is not a card, and a vague note is not a ticket", () => {
  assert.equal(rp.suggest(survey({
    scoreKind: "overall",
    score: 10,
    scale: 10,
    comment: "Everything about the stay was fine."
  }), [porter]), null);
  var vague = rp.suggest(survey({
    scoreKind: "overall",
    score: 10,
    scale: 10,
    comment: "There was a problem during the stay."
  }), [porter]);
  assert.equal(vague.ticket, false);
  assert.equal(vague.followup, "more");
  assert.equal(vague.praise.length, 0);
  var lowVague = rp.suggest(survey({
    itr: 4,
    comment: "There was a problem during the stay."
  }), []);
  assert.equal(lowVague.ticket, false);
  assert.equal(lowVague.followup, "apologize");
  assert.equal(lowVague.undecided.some((item) => item.code === "ticket-kind"), true);
  var mixed = rp.suggest(survey({
    scoreKind: "overall",
    score: 10,
    scale: 10,
    comment: "Sample Porter was rude and also wonderful."
  }), [porter]);
  assert.equal(mixed, null);
  var midComplaint = rp.suggest(survey({
    scoreKind: "overall",
    score: 7,
    scale: 10,
    comment: "One complaint: the desk was rude."
  }), [porter]);
  assert.equal(midComplaint.ticket, false);
  assert.equal(midComplaint.followup, "apologize");
  assert.equal(midComplaint.praise.length, 0);
  var clear = rp.suggest(survey({
    scoreKind: "overall",
    score: 10,
    scale: 10,
    comment: "No complaints. Sample Porter was wonderful."
  }), [porter]);
  assert.equal(clear.praise.length, 1);
  assert.equal(clear.followup, null);
});

test("ambient outside noise is not a ticket, and hotel noise still is", () => {
  assert.equal(rp.suggest(survey({
    scoreKind: "overall",
    score: 4,
    scale: 5,
    comment: "The bed was comfortable. Highway noise was noticeable at night."
  }), []), null);
  var lowRoad = rp.suggest(survey({
    scoreKind: "overall",
    score: 2,
    scale: 5,
    comment: "Airport traffic was loud all night. The rest of the room was ordinary."
  }), []);
  assert.equal(lowRoad.ticket, false);
  assert.equal(lowRoad.followup, "apologize");
  var guests = rp.suggest(survey({
    comment: "Loud guests in the hall and a loud shower kept us up."
  }), []);
  assert.equal(guests.ticket, true);
  assert.equal(guests.followup, "apologize");
  var airport = rp.suggest(survey({
    scoreKind: "overall",
    score: 7,
    scale: 10,
    comment: "Great location near the airport. The people next door were loud all night."
  }), []);
  assert.equal(airport.ticket, true);
  assert.equal(airport.followup, "apologize");
  var shortAirport = rp.suggest(survey({
    scoreKind: "overall",
    score: 7,
    scale: 10,
    comment: "Great location near the airport. Loud neighbors all night."
  }), []);
  assert.equal(shortAirport.ticket, true);
  assert.equal(shortAirport.followup, "apologize");
  var shortStreet = rp.suggest(survey({
    scoreKind: "overall",
    score: 8,
    scale: 10,
    comment: "On the street. The TV was loud."
  }), []);
  assert.equal(shortStreet.ticket, true);
  var streetTv = rp.suggest(survey({
    scoreKind: "overall",
    score: 8,
    scale: 10,
    comment: "Easy to find on the street. The TV was loud and the signal was bad."
  }), []);
  assert.equal(streetTv.ticket, true);
  var highwayLow = rp.suggest(survey({
    scoreKind: "overall",
    score: 3,
    scale: 10,
    comment: "The highway noise kept us up."
  }), []);
  assert.equal(highwayLow.ticket, false);
  assert.equal(highwayLow.followup, "apologize");
  var blower = rp.suggest(survey({
    scoreKind: "overall",
    score: 7,
    scale: 10,
    comment: "A leaf blower ran outside the window for an hour."
  }), []);
  assert.equal(blower.ticket, true);
  var both = rp.suggest(survey({
    scoreKind: "overall",
    score: 7,
    scale: 10,
    comment: "The interstate is nearby. The refrigerator did not work."
  }), []);
  assert.equal(both.ticket, true);
});

test("only the last 7 Chicago days are suggested, from either stored date", () => {
  const now = "2026-12-01";
  const old = survey({ id: "9", date: "2026-07-01", comment: "The shower leaks.", createdAt: "2026-10-28T17:19:15Z" });
  const recent = survey({ id: "8", date: "2026-11-30", comment: "The shower leaks." });
  const arrived = survey({ id: "7", date: "2026-11-01", createdAt: "2026-11-30T18:39:05Z", comment: "The shower leaks." });
  assert.deepEqual(rp.promptsFor([old, recent, arrived], [], "MSPWE", now).map((row) => row.id), ["8", "7"]);
  assert.equal(rp.promptsFor([old], [], "MSPMS", now).length, 0);
});

test("the briefing block is empty unless the viewer is a GM or AGM and the surveys are live", () => {
  const live = {
    role: "GM",
    signedRole: "GM",
    ownHotel: "MSPWE",
    origin: "live",
    hotel: "MSPWE",
    now: "2026-12-01",
    ackReady: true,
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
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { ackReady: false })).includes("Acknowledge"), false);
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "Above Property", signedRole: "Above Property", portfolio: true })), "");
  assert.match(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "GM", signedRole: "Above Property", portfolio: false, ownHotel: "" })), /id="dbReviews"/);
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "Front Desk", signedRole: "Above Property", portfolio: false })), "");
  assert.equal(rp.homeHtml("MSPAM", Object.assign({}, live, { hotel: "MSPWE" })), "");
  assert.equal(rp.homeHtml("MSPWE", Object.assign({}, live, { role: "AGM", signedRole: "AGM", surveys: [] })), "");
  const es = rp.homeHtml("MSPWE", Object.assign({}, live, { lang: "es" }));
  assert.match(es, /Siguiente paso sugerido/);
  assert.match(es, /Abrir quejas de huéspedes/);
  assert.match(es, /Enterado/);
});

test("acknowledged suggestions fold for today and older ones leave the list", () => {
  const rows = rp.promptsFor([survey({ id: "7", comment: "The toilet is broken." })], [], "MSPWE", "2026-12-01");
  const today = new Date(new Date(fold.chicagoDayStartIso()).getTime() + 60 * 60 * 1000).toISOString();
  const open = rp.renderHtml(rows, "en", {}, true);
  assert.match(open, /Acknowledge/);
  assert.doesNotMatch(open, /hhq-ack-group/);
  const done = rp.renderHtml(rows, "en", { "7": { by: "Avery Cole (EX)", at: today } }, true);
  assert.match(done, /hhq-ack-group/);
  assert.match(done, /Acknowledged by Avery Cole \(EX\)/);
  assert.match(done, /HHQReview\.undo/);
  assert.match(done, /Show acknowledged \(1\)/);
  assert.deepEqual(rp.withoutAck({ "7": { by: "Avery Cole (EX)", at: today }, keep: { at: "x" } }, "7"), { keep: { at: "x" } });
  assert.equal(rp.renderHtml(rows, "en", { "7": { by: "Avery Cole (EX)", at: "2020-01-01T15:00:00Z" } }, true), "");
  assert.match(rp.renderHtml(rows, "en", { "7": { by: "Avery Cole (EX)", at: today } }, false), /The toilet is broken/);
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
  assert.match(sql, /on conflict \(source, source_id\) do nothing/);
  assert.match(sql, /guest_reviews/);
  assert.match(sql, /guest_surveys/);
  assert.match(sql, /acknowledge_guest_review_prompt\(text, bigint\)/);
  assert.doesNotMatch(sql, /delete from|drop table/i);
  assert.doesNotMatch(sql, /body_en|guest_name|comment_text/i);
  assert.match(sql, /The comment text is not copied here/);
});
