const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const icons = require("../icons.js");

test("ui emoji become inline svg and stay out of the markup", () => {
  const html = icons.replaceIcons("🏠 Home 🛏️ 🔧");
  assert.match(html, /<svg class="i"/);
  assert.equal(html.includes("🏠"), false);
  assert.equal(html.includes("🛏️"), false);
  assert.equal(html.includes("🔧"), false);
  assert.match(icons.iconHtml("🏠"), /viewBox="0 0 24 24"/);
  assert.match(icons.iconHtml("🏠"), /stroke="currentColor"/);
  assert.equal(icons.iconHtml("not-an-icon"), "");
});

test("signed-in icons are swapped before the next paint, in a fixed nav slot", () => {
  const src = fs.readFileSync(path.join(__dirname, "../icons.js"), "utf8");
  assert.match(src, /function schedule\(\) \{[\s\S]*?if \(painting\) return;[\s\S]*?flush\(\);/);
  assert.equal(/setTimeout\(\s*flush/.test(src), false);
  const page = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.match(page, /nav button\{[^}]*justify-content:flex-start/);
  assert.match(page, /nav button>span:not\(\.badge\)\{[^}]*width:28px;height:28px/);
  assert.match(page, /nav button>span:not\(\.badge\) svg\.i\{width:22px;height:22px/);
  const desk = page.slice(page.indexOf("@media (min-width:768px)"));
  assert.equal(/nav button\{[^}]*justify-content:center/.test(desk), false);
});
