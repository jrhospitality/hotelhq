const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const brief = fs.readFileSync(path.join(__dirname, "../fd-daily-briefing.js"), "utf8");

function seedBody() {
  const start = html.indexOf("function seed(h,i)");
  const end = html.indexOf("if(!S){S=", start);
  assert.ok(start > 0 && end > start);
  return html.slice(start, end);
}

test("every hotel seed starts with an empty shift-note list", () => {
  const body = seedBody();
  assert.match(body, /notes:\[\]/);
  assert.doesNotMatch(body, /notes:\[\{sh:"Night Audit"/);
  assert.doesNotMatch(body, /2 late arrivals guaranteed/);
});

test("live replaces shift notes with the database rows, including an empty list", () => {
  assert.match(html, /if\(!exampleMode\(\)\)d\.notes=notes\.map/);
  assert.match(html, /\.filter\(n=>!exampleShiftNote\(n\)\)/);
  assert.match(html, /function exampleShiftNote\(n\)/);
  assert.match(html, /d\.notes=d\.notes\.filter\(n=>!exampleShiftNote\(n\)\)/);
});

test("the marked example note is only attached for demo hotels that still have the example seed", () => {
  assert.match(html, /const DEMO_SHIFT_NOTE=/);
  assert.match(html, /ex:1/);
  assert.match(html, /if\(exampleMode\(\)\)\{if\(d\.exampleSeed&&!d\.notes\.length&&!d\._demoNote\)/);
});

test("the front desk briefing does not keep an example note on live", () => {
  assert.match(brief, /if \(!demoUi\(\)\) notes = notes\.filter/);
  assert.match(brief, /note\.ex \|\| note\.example/);
});
