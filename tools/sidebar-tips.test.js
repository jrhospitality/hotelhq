const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "readability.css"), "utf8");

function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  assert.ok(start >= 0, name);
  const open = src.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error("unclosed " + name);
}

test("collapsed rail tooltip is fixed on the body, instant, and high contrast", () => {
  assert.match(css, /#sbTip\{[\s\S]*position:fixed;/);
  assert.match(css, /#sbTip\{[\s\S]*z-index:30;/);
  assert.match(css, /#sbTip\{[\s\S]*pointer-events:none;/);
  assert.match(css, /#sbTip\{[\s\S]*background:var\(--ink\);/);
  assert.match(css, /#sbTip\{[\s\S]*color:#fff;/);
  assert.match(css, /#sbTip\{[\s\S]*font-size:var\(--fs-sm\);/);
  assert.match(css, /#sbTip\{[\s\S]*font-weight:700;/);
  assert.match(css, /#sbTip\[hidden\]\{display:none!important\}/);
  assert.doesNotMatch(css, /#side\s+#sbTip|#sbNav\s+#sbTip/);
  assert.match(html, /document\.body\.appendChild\(tip\)/);
  assert.match(html, /document\.addEventListener\("pointerover", sbTipOver\)/);
  assert.match(html, /document\.addEventListener\("focusin", sbTipFocus\)/);
  assert.match(html, /document\.addEventListener\("scroll", sbTipScroll, true\)/);
  assert.match(html, /document\.elementFromPoint\(sbTipX, sbTipY\)/);
  assert.match(extractFn(html, "sbTipScroll"), /sbTipUnderPointer\(\)/);
  const show = extractFn(html, "sbTipShow");
  assert.equal(show.includes("setTimeout"), false);
  assert.match(show, /btn\.removeAttribute\("title"\)/);
  assert.match(html, /if\(mini&&label\) btn\.setAttribute\("title", label\)/);
  assert.match(html, /else btn\.removeAttribute\("title"\)/);
  assert.match(html, /if\(!mini\)\{sbTipQuiet=false;sbTipHide\(\);return\}/);
  assert.match(html, /if\(window\.sbTipSync\)sbTipSync\(\)/);
});

test("nav, search, and the collapse control carry the active-language label", () => {
  const rItem = html.split("\n").find((line) => line.startsWith("function rItem("));
  assert.ok(rItem);
  assert.match(rItem, /aria-label="\$\{escH\(label\)\}"/);
  assert.match(rItem, /data-sbtip="\$\{escH\(label\)\}"/);
  assert.match(rItem, /<em>\$\{label\}<\/em>/);
  assert.equal(rItem.includes("title="), false);
  assert.match(html, /data-sbtip="\$\{escH\(name\)\}"/);
  assert.match(html, /const name=bx\("Search","Buscar"\)/);
  assert.match(html, /aria-label="\$\{escH\(bx\("Search screens and rooms","Buscar pantallas y cuartos"\)\)\}"/);
  assert.match(html, /const label=S\.sbMini\?bx\("Expand menu","Abrir menú"\):bx\("Collapse menu","Cerrar menú"\)/);
  assert.match(html, /col\.setAttribute\("data-sbtip",label\)/);
  assert.match(html, /col\.setAttribute\("aria-label",label\)/);

  const ctx = {
    S: { tab: "wo" },
    M: { wo: ["x", "Work orders"], notes: ["x", "Guest's notes"] },
    LANG: "es",
    I18N: { es: { "Work orders": "Órdenes de trabajo", "Guest's notes": "Notas del huésped" } }
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn(html, "escH") + "\n" + extractFn(html, "t") + "\n" + rItem, ctx);
  const es = ctx.rItem("wo");
  assert.match(es, /aria-label="Órdenes de trabajo"/);
  assert.match(es, /data-sbtip="Órdenes de trabajo"/);
  assert.match(es, /<em>Órdenes de trabajo<\/em>/);
  assert.match(es, /aria-current="page"/);
  const quoted = ctx.rItem("notes");
  assert.match(quoted, /aria-label="Notas del huésped"/);
  assert.match(quoted, /data-sbtip="Notas del huésped"/);
  ctx.LANG = "en";
  ctx.S.tab = "home";
  const en = ctx.rItem("notes");
  assert.match(en, /aria-label="Guest&#39;s notes"/);
  assert.match(en, /data-sbtip="Guest&#39;s notes"/);
  assert.match(en, /<em>Guest's notes<\/em>/);
});

test("tooltip text prefers the visible label and sits just to the right of the rail", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(extractFn(html, "sbTipLabel") + "\n" + extractFn(html, "sbTipPos"), ctx);
  assert.equal(ctx.sbTipLabel({
    getAttribute(name) { return name === "data-sbtip" ? " Schedule " : "Longer accessible name"; },
    querySelector() { return { textContent: "Ignored" }; }
  }), "Schedule");
  assert.equal(ctx.sbTipLabel({
    getAttribute() { return ""; },
    querySelector() { return { textContent: "  Room\nboard " }; }
  }), "Room board");
  assert.equal(ctx.sbTipLabel({
    getAttribute(name) { return name === "aria-label" ? "Expand menu" : ""; },
    querySelector() { return null; }
  }), "Expand menu");
  assert.equal(ctx.sbTipLabel(null), "");

  const beside = ctx.sbTipPos({ top: 100, height: 48, right: 40 }, 76, 120, 32, 1280, 800);
  assert.equal(beside.left, 86);
  assert.equal(beside.top, 108);
  assert.equal(beside.arrow, 16);
  assert.ok(beside.left >= 76);

  const low = ctx.sbTipPos({ top: 780, height: 40, right: 76 }, 76, 80, 40, 1280, 800);
  assert.equal(low.top, 752);
  assert.equal(low.arrow, 32);
  assert.ok(low.top + 40 <= 792);

  const high = ctx.sbTipPos({ top: 0, height: 20, right: 76 }, 76, 80, 40, 1280, 800);
  assert.equal(high.top, 8);
  assert.equal(high.arrow, 8);
});
