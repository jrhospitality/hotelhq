"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const GOOD = "5829";
const OTHER = "6402";

function mime(file) {
  const ext = path.extname(file);
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon"
  }[ext] || "application/octet-stream";
}

function serve(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      let name = decodeURIComponent(url.pathname);
      if (name.endsWith("/")) name += "index.html";
      const file = path.normalize(path.join(dir, name));
      if (file !== dir && !file.startsWith(dir + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
      }
      fs.readFile(file, (err, buf) => {
        if (err) {
          res.writeHead(404);
          res.end("missing");
          return;
        }
        res.writeHead(200, { "content-type": mime(file), "cache-control": "no-store" });
        res.end(buf);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function freePort() {
  return new Promise((resolve) => {
    const probe = http.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function waitFor(url, tries) {
  return new Promise((resolve, reject) => {
    const attempt = (left) => {
      fetch(url).then((res) => res.json()).then(resolve, () => {
        if (left <= 0) reject(new Error("Chrome did not open a debugging port"));
        else setTimeout(() => attempt(left - 1), 50);
      });
    };
    attempt(tries);
  });
}

function launchChrome(port, userData) {
  const bin = process.env.CHROME || "google-chrome";
  return spawn(bin, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--hide-scrollbars",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + userData,
    "about:blank"
  ], { stdio: "ignore" });
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let seq = 0;
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("devtools socket failed")));
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const job = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) job.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else job.resolve(msg.result);
  });
  return {
    ready,
    send(method, params) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params: params || {} }));
      });
    },
    close() { ws.close(); }
  };
}

async function pageEval(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.text || "page error";
    const desc = result.exceptionDetails.exception && result.exceptionDetails.exception.description;
    throw new Error(desc || text);
  }
  return result.result ? result.result.value : undefined;
}

test("demo set-PIN touch saves a good PIN, retries a mismatch, and rejects 1111", { timeout: 90000 }, async () => {
  const server = await serve(root);
  const port = await freePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "hhq-setpin-"));
  const chrome = launchChrome(port, userData);
  let cdp;
  try {
    await waitFor("http://127.0.0.1:" + port + "/json/version", 80);
    const tabs = await fetch("http://127.0.0.1:" + port + "/json/list").then((res) => res.json());
    const tab = tabs.find((item) => item.type === "page");
    assert.ok(tab && tab.webSocketDebuggerUrl, "Chrome page target");
    cdp = connect(tab.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    const origin = "http://127.0.0.1:" + server.address().port + "/index.html";
    await cdp.send("Page.navigate", { url: origin });
    await pageEval(cdp, `new Promise((resolve) => {
      if (document.readyState === "complete") resolve(true);
      else addEventListener("load", () => resolve(true), { once: true });
    })`);
    const booted = await pageEval(cdp, `new Promise((resolve) => {
      const started = Date.now();
      (function check() {
        const ready = typeof pinPress === "function" && typeof submitNewPin === "function" && document.getElementById("loginHotel") && Array.isArray(USERS) && USERS.length > 0 && authMode === "demo";
        if (ready) resolve({ ok: true, ms: Date.now() - started });
        else if (Date.now() - started > 8000) resolve({ ok: false, ms: Date.now() - started, mode: typeof authMode === "string" ? authMode : "" });
        else setTimeout(check, 30);
      })();
    })`);
    assert.equal(booted.ok, true, "demo login did not boot " + JSON.stringify(booted));

    await pageEval(cdp, `(() => {
      window.__pinTap = {
        key(label) {
          return [...document.querySelectorAll(".kp button")].find((el) => el.textContent.trim() === label) || null;
        },
        press(label) {
          const btn = this.key(label);
          if (!btn) return { ok: false, label: label };
          btn.scrollIntoView({ block: "center", inline: "nearest" });
          const r = btn.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          btn.dispatchEvent(new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            button: 0,
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true
          }));
          const under = document.elementFromPoint(x, y);
          const hit = under && under.closest ? under.closest("button") : null;
          if (hit) {
            hit.dispatchEvent(new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              button: 0,
              clientX: x,
              clientY: y
            }));
          }
          btn.dispatchEvent(new PointerEvent("pointerup", {
            bubbles: true,
            cancelable: true,
            button: 0,
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true
          }));
          return { ok: true, hit: hit ? hit.textContent.trim().slice(0, 24) : "" };
        },
        settle() {
          document.dispatchEvent(new PointerEvent("pointerup", {
            bubbles: true, cancelable: true, pointerId: 1, pointerType: "touch", isPrimary: true
          }));
          document.dispatchEvent(new PointerEvent("pointercancel", {
            bubbles: true, cancelable: true, pointerId: 1, pointerType: "touch", isPrimary: true
          }));
          return new Promise((resolve) => setTimeout(resolve, 220));
        },
        type(pin) {
          const hits = [];
          for (const d of String(pin)) hits.push(this.press(d));
          return hits;
        },
        screen() {
          const err = document.getElementById("loginErr");
          const step = document.querySelector(".step");
          const h2 = document.querySelector("#app h2");
          return {
            mode: setPinMode,
            a: setPinA,
            b: setPinB,
            login: loginPin,
            err: err ? err.textContent : "",
            step: step ? step.textContent : "",
            h2: h2 ? h2.textContent : "",
            keys: document.querySelectorAll(".kp button").length
          };
        }
      };
      return true;
    })()`);

    const keyboard = await pageEval(cdp, `(() => {
      pickHotel("MSPWE");
      loginPin = "";
      paintDots();
      const key = __pinTap.key("4");
      if (!key) return { missing: true, keys: document.querySelectorAll(".kp button").length };
      key.focus();
      key.click();
      const afterClick = loginPin;
      key.click();
      return { afterClick: afterClick, afterSpace: loginPin, keys: document.querySelectorAll(".kp button").length };
    })()`);
    assert.equal(keyboard.afterClick, "4", "Enter/click with no pointerdown did not type");
    assert.equal(keyboard.afterSpace, "44", "a second keyboard click did not type");

    const forgot = await pageEval(cdp, `(() => {
      const btn = [...document.querySelectorAll("button")].find((el) => el.textContent.trim() === "Forgot PIN?");
      if (!btn) return { missing: true };
      __pinTap.press("2");
      btn.click();
      const ghostBlocked = loginForgot === false;
      btn.dispatchEvent(new PointerEvent("pointerdown", {
        bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "touch", isPrimary: true
      }));
      btn.click();
      const opened = loginForgot === true;
      const copy = /Request a PIN reset/.test(document.body.textContent);
      if (typeof hideForgotPin === "function") hideForgotPin();
      return { ghostBlocked: ghostBlocked, opened: opened, copy: copy, forgot: loginForgot };
    })()`);
    assert.equal(forgot.missing, undefined, "Forgot PIN button is missing");
    assert.equal(forgot.ghostBlocked, true, "a keypad ghost click opened Forgot PIN " + JSON.stringify(forgot));
    assert.equal(forgot.opened, true, "a real tap did not open Forgot PIN " + JSON.stringify(forgot));
    assert.equal(forgot.copy, true, JSON.stringify(forgot));
    assert.equal(forgot.forgot, false);

    const signInGhost = await pageEval(cdp, `(() => {
      loginPin = "";
      paintDots();
      const first = __pinTap.press("1");
      const other = __pinTap.key("3");
      other.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      return { first: first, pin: loginPin };
    })()`);
    assert.equal(signInGhost.first.ok, true, JSON.stringify(signInGhost));
    assert.equal(signInGhost.pin, "1", "sign-in ghost click typed another digit " + JSON.stringify(signInGhost));

    const opened = await pageEval(cdp, `(async () => {
      await __pinTap.settle();
      const u = USERS.find((row) => row && row.role === "Front Desk" && row.hotel === "MSPWE" && row.active !== false);
      if (!u) return { ok: false, step: "user" };
      S.uid = u.id;
      S.hotel = u.hotel;
      S.role = u.role;
      S.tab = "home";
      const st = demoState(u);
      st.resetRequired = true;
      st.fails = 0;
      st.lockedUntil = 0;
      setPinMode = "";
      setPinA = "";
      setPinB = "";
      loginPin = "";
      loginErr = "";
      render();
      const view = __pinTap.screen();
      return { ok: view.h2 === "Set a new PIN" && view.mode === "new" && view.keys >= 12, view: view };
    })()`);
    assert.equal(opened.ok, true, "set-PIN screen did not open " + JSON.stringify(opened));

    const saved = await pageEval(cdp, `(() => {
      const typed = __pinTap.type(${JSON.stringify(GOOD)});
      const beforeSave = __pinTap.screen();
      const saveHit = __pinTap.press("Save");
      const confirm = __pinTap.screen();
      const confirmTyped = __pinTap.type(${JSON.stringify(GOOD)});
      const beforeDone = __pinTap.screen();
      __pinTap.press("Save");
      if (typeof welcomeDismiss === "function") welcomeDismiss();
      const u = meUser();
      const st = u ? demoState(u) : null;
      return {
        typed: typed.every((hit) => hit.ok),
        beforeSave: beforeSave,
        saveHit: saveHit.hit,
        confirm: confirm,
        confirmTyped: confirmTyped.every((hit) => hit.ok),
        beforeDone: beforeDone,
        kept: !!(st && st.pin === ${JSON.stringify(GOOD)} && st.resetRequired === false),
        mode: setPinMode,
        h2: (document.querySelector("#app h2") || {}).textContent || ""
      };
    })()`);
    assert.equal(saved.typed, true, JSON.stringify(saved));
    assert.equal(saved.beforeSave.a, GOOD, "new PIN picked up a ghost digit " + JSON.stringify(saved.beforeSave));
    assert.equal(saved.confirm.mode, "confirm", JSON.stringify(saved.confirm));
    assert.equal(saved.confirm.b, "", "Save's leftover click changed the confirm PIN (" + saved.saveHit + ") " + JSON.stringify(saved.confirm));
    assert.equal(saved.beforeDone.b, GOOD, JSON.stringify(saved.beforeDone));
    assert.equal(saved.kept, true, "good PIN did not save " + JSON.stringify(saved));
    assert.equal(saved.mode, "");
    assert.equal(/Set a new PIN/.test(saved.h2), false);

    const mismatch = await pageEval(cdp, `(async () => {
      await __pinTap.settle();
      const u = meUser();
      const st = demoState(u);
      st.resetRequired = true;
      setPinMode = "";
      setPinA = "";
      setPinB = "";
      loginPin = "";
      loginErr = "";
      render();
      __pinTap.type(${JSON.stringify(GOOD)});
      __pinTap.press("Save");
      __pinTap.type(${JSON.stringify(OTHER)});
      const saveHit = __pinTap.press("Save");
      const view = __pinTap.screen();
      const ghost = __pinTap.press("5");
      const afterGhost = __pinTap.screen();
      __pinTap.press("Clear");
      __pinTap.type(${JSON.stringify(GOOD)});
      __pinTap.press("Save");
      __pinTap.type(${JSON.stringify(GOOD)});
      __pinTap.press("Save");
      if (typeof welcomeDismiss === "function") welcomeDismiss();
      const done = demoState(meUser());
      return {
        saveHit: saveHit.hit,
        view: view,
        ghost: ghost.hit,
        afterGhost: afterGhost,
        kept: done.pin === ${JSON.stringify(GOOD)} && done.resetRequired === false,
        mode: setPinMode
      };
    })()`);
    assert.equal(mismatch.view.err, "PINs do not match.", JSON.stringify(mismatch.view));
    assert.equal(mismatch.view.mode, "new", JSON.stringify(mismatch.view));
    assert.equal(mismatch.view.step, "Enter a new PIN", JSON.stringify(mismatch.view));
    assert.equal(mismatch.view.a, "", JSON.stringify(mismatch.view));
    assert.equal(mismatch.view.b, "", JSON.stringify(mismatch.view));
    assert.equal(mismatch.view.login, "", "mismatch left digits in the sign-in field");
    assert.equal(mismatch.afterGhost.a, "5", "retry digit missed the new-PIN field " + JSON.stringify(mismatch.afterGhost));
    assert.equal(mismatch.afterGhost.login, "");
    assert.equal(mismatch.kept, true, "retry after a mismatch did not save");
    assert.equal(mismatch.mode, "");

    const easy = await pageEval(cdp, `(async () => {
      await __pinTap.settle();
      const u = meUser();
      const st = demoState(u);
      const before = st.pin;
      st.resetRequired = true;
      setPinMode = "";
      setPinA = "";
      setPinB = "";
      loginPin = "";
      loginErr = "";
      render();
      __pinTap.type("1111");
      const saveHit = __pinTap.press("Save");
      const view = __pinTap.screen();
      return {
        saveHit: saveHit.hit,
        view: view,
        unchanged: demoState(meUser()).pin === before && demoState(meUser()).resetRequired === true
      };
    })()`);
    assert.match(easy.view.err, /too easy/);
    assert.equal(easy.view.mode, "new", JSON.stringify(easy.view));
    assert.equal(easy.view.a, "", "1111 rejection kept or added digits " + JSON.stringify(easy));
    assert.equal(easy.view.login, "");
    assert.equal(easy.unchanged, true, "1111 was stored");

    const rules = await pageEval(cdp, `(async () => {
      await __pinTap.settle();
      const u = meUser();
      const prevMode = authMode;
      const prevUse = USE_SUPABASE;
      const prevSb = sb;
      const prevLang = LANG;
      authMode = "live";
      USE_SUPABASE = true;
      u.pin_reset_required = true;
      sb = { rpc: async () => ({ error: { message: "JWT expired", code: "PGRST301" } }) };
      setPinMode = "confirm";
      setPinA = ${JSON.stringify(GOOD)};
      setPinB = ${JSON.stringify(GOOD)};
      loginErr = "";
      await submitNewPin();
      const generic = __pinTap.screen();
      sb = { rpc: async () => ({ error: { message: "PIN must be 4 to 6 digits and not a retired or trivial code" } }) };
      u.pin_reset_required = true;
      setPinMode = "confirm";
      setPinA = ${JSON.stringify(GOOD)};
      setPinB = ${JSON.stringify(GOOD)};
      loginErr = "";
      await submitNewPin();
      const rule = __pinTap.screen();
      LANG = "es";
      sb = { rpc: async () => ({ error: { message: "permission denied", code: "42501" } }) };
      u.pin_reset_required = true;
      setPinMode = "confirm";
      setPinA = ${JSON.stringify(GOOD)};
      setPinB = ${JSON.stringify(GOOD)};
      loginErr = "";
      await submitNewPin();
      const es = __pinTap.screen();
      authMode = prevMode;
      USE_SUPABASE = prevUse;
      sb = prevSb;
      LANG = prevLang;
      u.pin_reset_required = false;
      return {
        ruleFn: pinSaveRejected({ message: "PIN must be 4 to 6 digits and not a retired or trivial code" }) === true
          && pinSaveRejected({ message: "not allowed" }) === false
          && pinSaveRejected({ message: "JWT expired" }) === false,
        generic: generic,
        rule: rule,
        es: es
      };
    })()`);
    assert.equal(rules.ruleFn, true);
    assert.equal(rules.generic.err, "Could not save the PIN. Try again.", JSON.stringify(rules.generic));
    assert.equal(rules.generic.mode, "new");
    assert.equal(rules.generic.a, "");
    assert.match(rules.rule.err, /too easy/);
    assert.equal(rules.rule.mode, "new");
    assert.equal(rules.es.err, "No se pudo guardar el PIN. Inténtalo otra vez.", JSON.stringify(rules.es));
    assert.equal(rules.es.mode, "new");
  } finally {
    if (cdp) try { cdp.close(); } catch (e) {}
    if (chrome && chrome.exitCode == null && !chrome.killed) chrome.kill("SIGKILL");
    await new Promise((resolve) => {
      if (!chrome || chrome.exitCode != null) resolve();
      else chrome.once("exit", resolve);
    });
    await new Promise((resolve) => server.close(resolve));
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 }); } catch (e) {}
  }
});
