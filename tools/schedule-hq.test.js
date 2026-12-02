const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "../schedule-hq.js"), "utf8");

test("the Golden Valley builder publishes shifts and stays off the other hotels", () => {
  assert.match(src, /MSPWE/);
  assert.match(src, /origin === "hotelhq"/);
  assert.match(src, /Copy last week/);
  assert.match(src, /Publish week/);
  assert.match(src, /Previous week/);
  assert.match(src, /Schedule changed/);
  assert.match(src, /budgetCard\(dates\(\)\)/);
  assert.match(src, /schedule_published/);
  assert.match(src, /user_ids/);
  assert.match(src, /My schedule/);
  assert.doesNotMatch(src, /MSPAM|MSPMS/);
  assert.doesNotMatch(src, /time clock|payroll|PIN|punch/i);
});

test("the schedule page script is loaded after the labor plan", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.match(html, /labor-plan\.js"><\/script>\s*<script src="schedule-hq\.js"><\/script>/);
});
