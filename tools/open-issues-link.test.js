const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const focus = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
const brief = fs.readFileSync(path.join(root, "daily-briefing.js"), "utf8");
const glance = fs.readFileSync(path.join(root, "glance-home.js"), "utf8");

test("the GM dashboard Open WOs, Open issues, and guest-issue counts open the matching lists", () => {
  assert.match(html, /hhqOpenIssues\(\{tab:'wo'\}\)/);
  assert.match(html, /<button type="button" class="kpi-go" onclick="hhqOpenIssues\(\{tab:'wo'\}\)"/);
  assert.match(html, /<button type="button" class="hhq-issue-link" onclick="hhqOpenIssues\(\{tab:'wo'\}\)">Open issues<\/button>/);
  assert.match(html, /hhqOpenIssues\(\{tab:'gi'\}\)/);
  assert.match(html, /hhqOpenIssues\(\{tab:'gi',dept:'\$\{giDept\}'\}\)/);
  assert.doesNotMatch(html, /<div onclick="go\('gi'\)" style="cursor:pointer">/);
  assert.doesNotMatch(html, /<div class="card"><h3>Open issues<\/h3>/);
});

test("the work-order screen can show only open tickets and keeps original row indexes", () => {
  assert.match(html, /window\.HHQWoClose/);
  assert.match(html, /rows\.map\(\(\{w,i\}\)=>/);
  assert.match(html, /woSet\(\$\{i\}/);
  assert.match(html, /addWoComment\(\$\{i\}/);
  assert.match(html, /S\.wof='open';S\.woPage=50;save\(\);render\(\)/);
  assert.match(html, /S\.wof='closed';S\.woPage=50;save\(\);render\(\)/);
  assert.match(html, /S\.wof='all';S\.woPage=50;save\(\);render\(\)/);
  assert.match(html, /No open work orders/);
});

test("home, briefing, and glance share the same open-issues jump", () => {
  assert.match(focus, /root\.hhqOpenIssues/);
  assert.match(focus, /state\.wof = "open"/);
  assert.match(brief, /hhqOpenIssues/);
  assert.match(brief, /db-wo-go/);
  assert.match(glance, /hhqOpenIssues\(\{tab:'wo'\}\)/);
  assert.match(glance, /hhqOpenIssues\(\{tab:'wo',hotel:'" \+ esc\(row\.code\) \+ "'\}\)/);
  const focusTag = html.indexOf('src="home-focus.js"');
  const glanceTag = html.indexOf('src="glance-home.js"');
  const briefTag = html.indexOf('src="daily-briefing.js"');
  assert.ok(briefTag > 0 && focusTag > briefTag && glanceTag > focusTag);
});
