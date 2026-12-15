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
  assert.match(html, /let pinPointerAt=0/);
  assert.match(html, /pinPointerAt=Date\.now\(\)/);
  assert.match(html, /if\(pinPointerAt&&Date\.now\(\)-pinPointerAt<800\)return/);
  assert.match(html, /if\(pinPointerAt&&Date\.now\(\)-pinPointerAt<800\)\{e\.preventDefault\(\);e\.stopPropagation\(\)\}/);
  assert.match(html, /if\(e\.currentTarget&&e\.currentTarget\._pinDown\)return/);
  assert.match(html, /function pinPadHtml\(goLabel, goKey\)/);
  assert.equal(html.includes('onclick="pinKey('), false);
  assert.equal(html.includes('onclick="signIn()"'), false);
  assert.match(html, /\$\{pinPadHtml\("Sign in","go"\)\}/);
  assert.match(html, /\$\{pinPadHtml\("Save","save"\)\}/);
  assert.match(html, /onpointerdown="pinPress\(event,'\$\{key\}'\)"/);
  const downs = html.match(/onpointerdown="[^"]+"/g) || [];
  assert.deepEqual(downs, ["onpointerdown=\"pinPress(event,'${key}')\""]);
});

test("a failed new PIN returns to the new-PIN step through render()", () => {
  assert.match(html, /function pinSaveRejected\(error\)/);
  assert.match(html, /trivial\|retired\|4 to 6 digits/);
  assert.match(html, /loginErr="PINs do not match\.";setPinMode="";setPinA="";setPinB="";render\(\);return/);
  assert.match(html, /loginErr=pinSaveRejected\(error\)\?"That PIN is too easy or was retired\. Pick another\.":"Could not save the PIN\. Try again\."/);
  assert.match(html, /"Could not save the PIN\. Try again\.":"No se pudo guardar el PIN\. Inténtalo otra vez\."/);
  assert.equal(html.includes('setPinMode="";setPinA="";setPinB="";renderSetPin()'), false);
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
