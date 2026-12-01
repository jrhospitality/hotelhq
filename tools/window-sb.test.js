const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("index.html exposes the lexical supabase client as window.sb", () => {
  const decl = html.match(/^let sb=null,[^\n]*\n/m);
  assert.ok(decl, "top-level let sb declaration");
  const expose = html.match(/^try\{Object\.defineProperty\(window,"sb",[^\n]*\n/m);
  assert.ok(expose, "window.sb getter");
  assert.ok(html.indexOf(expose[0]) > html.indexOf(decl[0]), "getter comes after the declaration");
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(decl[0] + expose[0] + "sb={from:function(){return 'ok'}};", ctx);
  assert.equal(typeof ctx.window.sb.from, "function");
  assert.equal(ctx.window.sb.from(), "ok");
  vm.runInContext("sb=null;", ctx);
  assert.equal(ctx.window.sb, null);
});
