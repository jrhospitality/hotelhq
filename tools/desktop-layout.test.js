const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("desktop layout starts at 1024px and the phone bottom nav stays in the base CSS", () => {
  const html = read("index.html");
  assert.match(html, /function rMode\(\)\{const w=innerWidth;return w>=1024\?"desk":w>=768\?"tab":"phone"\}/);
  assert.match(html, /@media \(min-width:1024px\)\{[\s\S]*#side\{display:flex/);
  assert.match(html, /main,main\.wide\{max-width:1200px/);
  assert.match(html, /nav\{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:1px solid #ddd;display:flex;z-index:5\}/);
  assert.equal(html.includes("min-width:1200px"), false);
  const ux = read("ux.js");
  assert.match(ux, /rMode\(\)==="desk"/);
  assert.match(ux, /@media\(min-width:1024px\)\{[\s\S]*\.ux-overlay\{align-items:center/);
  assert.match(ux, /More","Más"/);
  const hub = read("ops-hub.js");
  assert.match(hub, /id = "hhqFabs"/);
  assert.match(hub, /#hhqFabs\{position:fixed;[^}]*flex-direction:column/);
  assert.match(hub, /#hhqFabs #askHqBtn,#hhqFabs \.ops-btn\{position:static\}/);
  assert.doesNotMatch(hub, /getElementById\("uxHelpBtn"\)/);
  assert.doesNotMatch(hub, /bottom:76px/);
});

test("home stays a today, urgent, and actions grid with English and Spanish labels", () => {
  const home = read("home-focus.js");
  assert.match(home, /@media\(min-width:1024px\)\{/);
  assert.match(home, /#uxHero\.hhq-home\{display:flex/);
  assert.match(home, /\.hhq-today/);
  assert.match(home, /\.hhq-urgent/);
  assert.match(home, /\.hhq-actions/);
  assert.match(home, /L\("Today", "Hoy"\)/);
  assert.match(home, /L\("More", "Más"\)/);
  assert.match(home, /details/);
  assert.doesNotMatch(home, /<details[^>]*\sopen/);
});

test("service worker cache version moved so clients pick up the desktop build", () => {
  const sw = read("sw.js");
  assert.match(sw, /var CACHE_VERSION = "hotelhq-static-v1"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v37"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v20"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v19"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v18"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v17"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v16"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v15"/);
  assert.doesNotMatch(sw, /hotelhq-shell-v14"/);
  assert.match(sw, /\.\/more-menu\.js/);
  assert.match(sw, /\.\/home-focus\.js/);
  assert.doesNotMatch(sw, /hotelhq-shell-v1"/);
});

test("navy sidebar hotel text stays light while the sign-in card keeps dark ink", () => {
  const css = read("readability.css");
  assert.match(css, /\.hotel-kicker\{[\s\S]*?color:#3e4a59;/);
  assert.match(css, /\.hotel-now b\{display:block;font-size:17px;line-height:1\.3;color:#1f2328\}/);
  assert.match(css, /\.login \.login-lab\{[\s\S]*?color:#1f2328;/);
  assert.match(
    css,
    /#side \.sb-top \.hotel-kicker,\s*#side \.sb-top \.hotel-switch \.login-lab,\s*#side \.sb-top \.hotel-empty,\s*#side \.sb-top #roleLabel\{\s*color:#d7e3ef;\s*\}/
  );
  assert.match(css, /#side \.sb-top \.hotel-now b\{color:#fff\}/);
  assert.match(css, /#app \.kp button\{min-height:68px!important/);
  const html = read("index.html");
  assert.match(html, /"Current hotel":"Hotel actual"/);
  assert.match(html, /"Switch hotel":"Cambiar hotel"/);
  assert.match(html, /"Department":"Departamento"/);
  assert.match(html, /hotel-kicker">\$\{escH\(t\("Current hotel"\)\)\}/);
  assert.match(html, /login-lab" for="hotelFind">\$\{escH\(t\("Switch hotel"\)\)\}/);
});

test("live mode drops Prototype from the tab title and the sidebar EXAMPLE badge", () => {
  const html = read("index.html");
  assert.match(html, /<title>HotelHQ<\/title>/);
  assert.doesNotMatch(html, /<title>[^<]*(Prototype|prototipo)/i);
  assert.match(html, /name="apple-mobile-web-app-title" content="HotelHQ"/);
  const fn = html.match(/function paintTitle\(\)\{document\.title=authMode==="live"\?t\("HotelHQ"\):t\("HotelHQ \(Prototype\)"\)\}/);
  const badgeLine = html.match(/const badge=\$\("sbex"\);badge\.hidden=authMode==="live";badge\.textContent=authMode==="live"\?"":t\("EXAMPLE"\)/);
  assert.ok(fn, "paintTitle");
  assert.ok(badgeLine, "sidebar badge");
  assert.match(html, /applyConfigMode\(\);\npaintTitle\(\);/);
  assert.match(html, /function render\(\)\{\n  paintTitle\(\);/);
  assert.ok(html.includes('if($("hex")){$("hex").hidden=authMode==="live";$("hex").textContent=t("EXAMPLE")}'));
  assert.match(html, /demo\?'<span class="ex">EXAMPLE<\/span>':""/);
  assert.match(html, /"HotelHQ \(Prototype\)":"HotelHQ \(prototipo\)"/);
  assert.match(html, /Roster \(EXAMPLE\)/);
  assert.match(html, /EXAMPLE standards/);
  assert.match(html, /Example data/);
  assert.doesNotMatch(html, /document\.title=t\("HotelHQ \(Prototype\)"\)/);
  assert.doesNotMatch(html, /\$\("sbex"\)\.textContent=t\("EXAMPLE"\)/);

  function paint(mode, lang) {
    const ctx = {
      authMode: mode,
      LANG: lang,
      I18N: { es: { "HotelHQ (Prototype)": "HotelHQ (prototipo)", EXAMPLE: "EJEMPLO" } },
      document: { title: "" },
      el: { hidden: false, textContent: "stale" }
    };
    vm.createContext(ctx);
    vm.runInContext(
      "function $(id){return el}" +
      "function t(key){return LANG==='es'&&I18N.es[key]!=null?I18N.es[key]:key}" +
      fn[0] +
      badgeLine[0] +
      ";paintTitle();",
      ctx
    );
    return { title: ctx.document.title, hidden: ctx.el.hidden, text: ctx.el.textContent };
  }

  assert.deepEqual(paint("live", "en"), { title: "HotelHQ", hidden: true, text: "" });
  assert.deepEqual(paint("live", "es"), { title: "HotelHQ", hidden: true, text: "" });
  assert.deepEqual(paint("demo", "en"), { title: "HotelHQ (Prototype)", hidden: false, text: "EXAMPLE" });
  assert.deepEqual(paint("demo", "es"), { title: "HotelHQ (prototipo)", hidden: false, text: "EJEMPLO" });
});
