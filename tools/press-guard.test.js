"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const guard = fs.readFileSync(path.join(root, "press-guard.js"), "utf8");

test("press guard is the last script and the service worker caches it", () => {
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.equal(scripts[scripts.length - 1], "press-guard.js");
  assert.ok(scripts.indexOf("view-preview-wire.js") < scripts.indexOf("press-guard.js"));
  assert.match(sw, /\.\/press-guard\.js/);
  assert.match(guard, /presses > 0 && userEvents === 0/);
  assert.match(guard, /setTimeout\(install, 0\)/);
  assert.match(guard, /DOMContentLoaded/);
  assert.equal(guard.includes("pin-auth"), false);
});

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

async function mouse(cdp, type, x, y) {
  await cdp.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: 1
  });
}

async function touch(cdp, type, x, y) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: [{ x, y, id: 1, radiusX: 1, radiusY: 1 }]
  });
}

test("one click navigates when a refresh runs during the press", { timeout: 90000 }, async () => {
  const server = await serve(root);
  const port = await freePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "hhq-press-"));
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
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "addEventListener('error', function (e) { window.__guardErr = (window.__guardErr || '') + e.message + ' @ ' + (e.filename || '') + ':' + e.lineno + '\\n'; });"
    });
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1400,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    const origin = "http://127.0.0.1:" + server.address().port + "/index.html";
    await cdp.send("Page.navigate", { url: origin });
    await pageEval(cdp, `new Promise((resolve) => {
      if (document.readyState === "complete") resolve(true);
      else addEventListener("load", () => resolve(true), { once: true });
    })`);
    const booted = await pageEval(cdp, `new Promise((resolve) => {
      const started = Date.now();
      (function check() {
        if (typeof render === "function" && render._hhqPressGuard && document.getElementById("loginHotel")) {
          resolve({ guard: true, ms: Date.now() - started });
          return;
        }
        if (Date.now() - started > 8000) resolve({
          guard: !!(typeof render === "function" && render._hhqPressGuard),
          ms: Date.now() - started,
          src: typeof render === "function" ? Function.prototype.toString.call(render).slice(0, 240) : typeof render,
          scripts: [...document.scripts].map((s) => s.src).slice(-5),
          err: window.__guardErr || ""
        });
        else setTimeout(check, 20);
      })();
    })`);
    assert.equal(booted.guard, true, "press guard wrapped render() " + JSON.stringify(booted));

    const picked = await pageEval(cdp, `(() => {
      const hotel = document.getElementById("loginHotel");
      hotel.value = "MSPWE";
      filterHotelPick("MSPWE");
      const hotelHit = document.querySelector("#loginHotelHits button");
      if (!hotelHit) return { ok: false, step: "hotel" };
      hotelHit.click();
      const name = document.getElementById("loginFind");
      name.value = "Avery";
      filterLogin("Avery");
      const hit = [...document.querySelectorAll("#nameHits .name-hit")].find((b) => /Avery Cole/.test(b.textContent));
      if (!hit) return { ok: false, step: "name" };
      hit.click();
      return { ok: true, pin: loginPin, uid: loginUid };
    })()`);
    assert.equal(picked.ok, true, JSON.stringify(picked));

    const digit = await pageEval(cdp, `(() => {
      const btn = [...document.querySelectorAll(".kp button")].find((b) => b.textContent.trim() === "2");
      btn.scrollIntoView({ block: "center" });
      const box = btn.getBoundingClientRect();
      btn.dataset.pressToken = "digit";
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
    await mouse(cdp, "mouseMoved", digit.x, digit.y);
    await mouse(cdp, "mousePressed", digit.x, digit.y);
    await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 0))`);
    const midDigit = await pageEval(cdp, `(() => {
      const btn = document.querySelector("[data-press-token='digit']");
      render();
      return {
        pin: loginPin,
        connected: !!(btn && btn.isConnected),
        dots: (document.getElementById("pinDots") || {}).textContent || ""
      };
    })()`);
    assert.equal(midDigit.pin, "2", JSON.stringify(midDigit));
    assert.equal(midDigit.connected, true, "PIN key was removed during the press");
    assert.match(midDigit.dots, /•/);
    await mouse(cdp, "mouseReleased", digit.x, digit.y);
    const afterDigit = await pageEval(cdp, `loginPin`);
    assert.equal(afterDigit, "2", "a second click repeated the PIN digit");

    await pageEval(cdp, `(() => { pinKey("c"); "2101".split("").forEach(pinKey); return loginPin; })()`);
    const sign = await pageEval(cdp, `(() => {
      const btn = document.querySelector(".login-go");
      const box = btn.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
    await mouse(cdp, "mouseMoved", sign.x, sign.y);
    await mouse(cdp, "mousePressed", sign.x, sign.y);
    const signed = await pageEval(cdp, `(() => ({
      uid: S.uid,
      nav: document.querySelectorAll("#nav button").length,
      desk: document.body.classList.contains("m-desk")
    }))()`);
    assert.equal(signed.uid, "mspwe-gm");
    assert.ok(signed.nav >= 4, "Sign in paint was deferred: " + JSON.stringify(signed));
    assert.equal(signed.desk, true);
    await mouse(cdp, "mouseReleased", sign.x, sign.y);
    await pageEval(cdp, `(() => {
      if (typeof welcomeDismiss === "function") welcomeDismiss();
      if (window.HHQContact && HHQContact.skip) HHQContact.skip();
      try { localStorage.setItem("hhq_tour_" + S.uid, "1"); } catch (e) {}
      if (typeof uxTourEnd === "function") uxTourEnd();
      const later = document.getElementById("pwaLater");
      if (later) later.click();
      render();
      return true;
    })()`);

    async function shown() {
      return pageEval(cdp, `(() => {
        const on = document.querySelector("#nav button.on, #nav button[aria-current='page']");
        const code = on ? (on.getAttribute("onclick") || "") : "";
        const match = code.match(/go\\('([^']+)'\\)/);
        return { state: S.tab, shown: match ? match[1] : "", nav: document.querySelectorAll("#nav button").length };
      })()`);
    }

    async function pressDuringRender(tabId) {
      const spot = await pageEval(cdp, `(() => {
        const btn = [...document.querySelectorAll("#nav button")].find((b) => (b.getAttribute("onclick") || "").indexOf("go('${tabId}')") >= 0);
        if (!btn) return null;
        btn.scrollIntoView({ block: "center", inline: "nearest" });
        btn.dataset.pressToken = "menu";
        const box = btn.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, label: btn.innerText };
      })()`);
      assert.ok(spot, "missing menu button " + tabId);
      const before = await shown();
      await mouse(cdp, "mouseMoved", spot.x, spot.y);
      await mouse(cdp, "mousePressed", spot.x, spot.y);
      await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 0))`);
      const mid = await pageEval(cdp, `(() => {
        const btn = document.querySelector("[data-press-token='menu']");
        render();
        render();
        const on = document.querySelector("#nav button.on, #nav button[aria-current='page']");
        const code = on ? (on.getAttribute("onclick") || "") : "";
        const match = code.match(/go\\('([^']+)'\\)/);
        return { connected: !!(btn && btn.isConnected), shown: match ? match[1] : "", state: S.tab, hold: render._hhqState ? render._hhqState() : null, nav: document.querySelectorAll("#nav button").length };
      })()`);
      assert.equal(mid.connected, true, tabId + " button was destroyed mid-press " + JSON.stringify(mid));
      assert.equal(mid.shown, before.shown, tabId + " changed before mouseup");
      assert.equal(mid.state, before.state);
      await mouse(cdp, "mouseReleased", spot.x, spot.y);
      await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 30))`);
      const after = await shown();
      assert.equal(after.state, tabId, JSON.stringify(after));
      assert.equal(after.shown, tabId, "screen did not follow the click: " + JSON.stringify(after));
    }

    await pageEval(cdp, `(() => { S.tab = "home"; render(); return S.tab; })()`);
    await pressDuringRender("sched");
    await pageEval(cdp, `(() => { go("home"); return S.tab; })()`);
    await pressDuringRender("wo");

    const held = await pageEval(cdp, `(() => {
      go("home");
      const brand = document.querySelector(".sb-brand");
      const box = brand.getBoundingClientRect();
      const btn = [...document.querySelectorAll("#nav button")].find((b) => (b.getAttribute("onclick") || "").indexOf("go('sched')") >= 0);
      btn.dataset.pressToken = "hold";
      const menu = btn.getBoundingClientRect();
      return {
        menuX: menu.left + menu.width / 2,
        menuY: menu.top + menu.height / 2,
        brandX: box.left + box.width / 2,
        brandY: box.top + box.height / 2
      };
    })()`);
    await mouse(cdp, "mouseMoved", held.menuX, held.menuY);
    await mouse(cdp, "mousePressed", held.menuX, held.menuY);
    await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 0))`);
    const heldMid = await pageEval(cdp, `(() => {
      S.tab = "wo";
      render();
      const btn = document.querySelector("[data-press-token='hold']");
      const on = document.querySelector("#nav button.on, #nav button[aria-current='page']");
      const code = on ? (on.getAttribute("onclick") || "") : "";
      return { connected: !!(btn && btn.isConnected), shown: (code.match(/go\\('([^']+)'\\)/) || [])[1] || "", state: S.tab };
    })()`);
    assert.equal(heldMid.connected, true);
    assert.equal(heldMid.state, "wo");
    assert.equal(heldMid.shown, "home", "held refresh painted before the pointer came up");
    await mouse(cdp, "mouseMoved", held.brandX, held.brandY);
    await mouse(cdp, "mouseReleased", held.brandX, held.brandY);
    await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 30))`);
    const heldAfter = await shown();
    assert.equal(heldAfter.state, "wo");
    assert.equal(heldAfter.shown, "wo", "held refresh never painted: " + JSON.stringify(heldAfter));

    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true
    });
    await pageEval(cdp, `new Promise((resolve) => {
      go("home");
      setTimeout(() => { render(); resolve(document.body.className); }, 200);
    })`);
    const phone = await pageEval(cdp, `document.body.classList.contains("m-phone")`);
    assert.equal(phone, true);
    await pressDuringRender("wo");

    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1400,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await pageEval(cdp, `new Promise((resolve) => setTimeout(() => { render(); resolve(true); }, 200))`);
    const preview = await pageEval(cdp, `(() => {
      hhqPreviewEnter("mspwe-fd");
      return { active: !!(window.HHQPreview && HHQPreview.active()), role: S.role, tab: S.tab, uid: S.uid };
    })()`);
    assert.equal(preview.active, true, JSON.stringify(preview));
    assert.equal(preview.role, "Front Desk");
    assert.equal(preview.uid, "mspwe-gm");
    await pressDuringRender("notes");
    const exited = await pageEval(cdp, `(() => {
      HHQPreview.exit();
      return { active: HHQPreview.active(), role: S.role, uid: S.uid, tab: S.tab };
    })()`);
    assert.equal(exited.active, false);
    assert.equal(exited.role, "GM");
    assert.equal(exited.uid, "mspwe-gm");
  } finally {
    if (cdp) try { cdp.close(); } catch (e) {}
    if (chrome && chrome.exitCode == null && !chrome.killed) chrome.kill("SIGKILL");
    await new Promise((resolve) => {
      if (!chrome || chrome.exitCode != null) resolve();
      else chrome.once("exit", resolve);
    });
    server.close();
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 }); } catch (e) {}
  }
});

test("a real touch keeps the Rooms button when a refresh lands mid-press", { timeout: 120000 }, async () => {
  const server = await serve(root);
  const port = await freePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "hhq-touch-"));
  const chrome = launchChrome(port, userData);
  const phones = [
    { name: "iPhone 13", width: 390, height: 844, deviceScaleFactor: 3 },
    { name: "Pixel 7", width: 412, height: 915, deviceScaleFactor: 2.625 }
  ];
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
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "addEventListener('error', function (e) { window.__bootErr = (window.__bootErr || '') + e.message + ' @ ' + (e.filename || '') + ':' + e.lineno + '\\n'; });"
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    for (const phone of phones) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: phone.width,
        height: phone.height,
        deviceScaleFactor: phone.deviceScaleFactor,
        mobile: true
      });
      const origin = "http://127.0.0.1:" + server.address().port + "/index.html?phone=" + encodeURIComponent(phone.name);
      try {
        await pageEval(cdp, `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} return true; })()`);
      } catch (e) {}
      await cdp.send("Page.navigate", { url: "about:blank" });
      await cdp.send("Page.navigate", { url: origin });
      await pageEval(cdp, `new Promise((resolve) => {
        if (document.readyState === "complete") resolve(true);
        else addEventListener("load", () => resolve(true), { once: true });
      })`);
      const booted = await pageEval(cdp, `new Promise((resolve) => {
        const started = Date.now();
        (function check() {
          if (typeof render === "function" && render._hhqPressGuard && document.getElementById("loginHotel")) resolve({ mode: authMode });
          else if (Date.now() - started > 12000) resolve({
            mode: "timeout",
            ready: document.readyState,
            hotel: !!document.getElementById("loginHotel"),
            guard: typeof render === "function" && !!render._hhqPressGuard,
            href: location.href,
            err: window.__bootErr || "",
            text: (document.body && document.body.innerText || "").slice(0, 180)
          });
          else setTimeout(check, 20);
        })();
      })`);
      assert.equal(booted.mode, "demo", phone.name + " stayed on the demo " + JSON.stringify(booted));
      const picked = await pageEval(cdp, `(() => {
        const hotel = document.getElementById("loginHotel");
        hotel.value = "MSPWE";
        filterHotelPick("MSPWE");
        const hotelHit = document.querySelector("#loginHotelHits button");
        if (!hotelHit) return { ok: false, step: "hotel" };
        hotelHit.click();
        const name = document.getElementById("loginFind");
        name.value = "Jordan";
        filterLogin("Jordan");
        const hit = [...document.querySelectorAll("#nameHits .name-hit")].find((b) => /Jordan Lee/.test(b.textContent));
        if (!hit) return { ok: false, step: "name" };
        hit.click();
        "2110".split("").forEach(pinKey);
        const sign = document.querySelector(".login-go");
        if (sign) sign.click();
        try { localStorage.setItem("hhq_tour_" + S.uid, "1"); } catch (e) {}
        if (typeof welcomeDismiss === "function") welcomeDismiss();
        if (window.HHQContact && HHQContact.skip) HHQContact.skip();
        if (typeof uxTourEnd === "function") uxTourEnd();
        const later = document.getElementById("pwaLater");
        if (later) later.click();
        go("home");
        return { ok: S.uid === "mspwe-fd" && S.role === "Front Desk", mode: authMode, phone: document.body.classList.contains("m-phone") };
      })()`);
      assert.equal(picked.ok, true, phone.name + " " + JSON.stringify(picked));
      assert.equal(picked.mode, "demo");
      await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 250))`);
      const spot = await pageEval(cdp, `(() => {
        const btn = [...document.querySelectorAll("#nav button")].find((b) => (b.getAttribute("onclick") || "").indexOf("go('rooms')") >= 0);
        if (!btn) return null;
        btn.dataset.pressToken = "rooms";
        const box = btn.getBoundingClientRect();
        window.__touchWatch = { mutated: false, atClick: null };
        const nav = document.getElementById("nav");
        const obs = new MutationObserver(function () { window.__touchWatch.mutated = true; });
        obs.observe(nav, { childList: true });
        document.addEventListener("click", function () {
          const node = document.querySelector("[data-press-token='rooms']");
          window.__touchWatch.atClick = { connected: !!(node && node.isConnected), mutated: window.__touchWatch.mutated, tab: S.tab };
        }, true);
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, label: btn.innerText };
      })()`);
      assert.ok(spot, phone.name + " is missing the Rooms button");
      await touch(cdp, "touchStart", spot.x, spot.y);
      await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 60))`);
      const mid = await pageEval(cdp, `(() => {
        const btn = document.querySelector("[data-press-token='rooms']");
        const before = !!(btn && btn.isConnected);
        render();
        render();
        const after = document.querySelector("[data-press-token='rooms']");
        return { before, connected: !!(after && after.isConnected), same: after === btn, tab: S.tab, mutated: window.__touchWatch.mutated };
      })()`);
      assert.equal(mid.before, true, phone.name);
      assert.equal(mid.connected, true, phone.name + " rebuilt #nav while the finger was down");
      assert.equal(mid.same, true, phone.name);
      assert.equal(mid.tab, "home", phone.name);
      assert.equal(mid.mutated, false, phone.name + " changed nav children mid-press");
      await touch(cdp, "touchEnd", spot.x, spot.y);
      await pageEval(cdp, `new Promise((resolve) => setTimeout(resolve, 200))`);
      const after = await pageEval(cdp, `(() => {
        const on = document.querySelector("#nav button.on, #nav button[aria-current='page']");
        const code = on ? (on.getAttribute("onclick") || "") : "";
        return { tab: S.tab, shown: (code.match(/go\\('([^']+)'\\)/) || [])[1] || "", atClick: window.__touchWatch.atClick };
      })()`);
      assert.equal(after.tab, "rooms", phone.name + " " + JSON.stringify(after));
      assert.equal(after.shown, "rooms", phone.name);
      assert.equal(after.atClick && after.atClick.connected, true, phone.name + " removed the pressed button before click " + JSON.stringify(after.atClick));
      assert.equal(after.atClick.mutated, false, phone.name + " rebuilt #nav before the click");
    }
  } finally {
    if (cdp) try { cdp.close(); } catch (e) {}
    if (chrome && chrome.exitCode == null && !chrome.killed) chrome.kill("SIGKILL");
    await new Promise((resolve) => {
      if (!chrome || chrome.exitCode != null) resolve();
      else chrome.once("exit", resolve);
    });
    server.close();
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 }); } catch (e) {}
  }
});
