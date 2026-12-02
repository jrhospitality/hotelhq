"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "../readability.css"), "utf8");

test("one keypad press is taken on pointerdown and a second click does not repeat it", () => {
  assert.match(html, /function pinPress\(e, key\)/);
  assert.match(html, /if\(e\.cancelable\)e\.preventDefault\(\)/);
  assert.match(html, /if\(e\.currentTarget&&e\.currentTarget\._pinDown\)return/);
  assert.match(html, /function pinPadHtml\(goLabel, goKey\)/);
  assert.equal(html.includes('onclick="pinKey('), false);
  assert.equal(html.includes('onclick="signIn()"'), false);
  assert.match(html, /\$\{pinPadHtml\("Sign in","go"\)\}/);
  assert.match(html, /onpointerdown="pinPress\(event,'\$\{key\}'\)"/);
});

test("Sign in shows a busy state and ignores a second tap while the first request is running", () => {
  assert.match(html, /if\(signInBusy\)return/);
  assert.match(html, /signInBusy=true/);
  assert.match(html, /function paintSigningIn\(\)/);
  assert.match(html, /b\.setAttribute\("aria-busy","true"\)/);
  assert.match(html, /b\.textContent=t\("Signing in…"\)/);
  assert.match(html, /finally \{ signInBusy=false; \}/);
  assert.match(html, /I18N\.es\["Signing in…"\]="Entrando…"/);
});

test("keypad buttons opt out of double-tap zoom", () => {
  assert.match(html, /\.kp button\{[^}]*touch-action:manipulation/);
  assert.match(css, /#app \.kp button\{[^}]*touch-action:manipulation/);
});
