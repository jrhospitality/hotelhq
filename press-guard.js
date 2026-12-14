/* Keep a tab or side-menu click when a refresh lands mid-press.
   render() rebuilds #nav and #app with innerHTML. If that runs between
   pointerdown/touchstart and the click, the pressed button is gone and
   iOS Safari fires no click. Hold those refreshes while a finger is down,
   through pointerup/touchend and the click, plus a short grace if the
   click never comes. A render that comes from the press itself (PIN keys,
   Sign in, the menu click) still paints immediately. Nav, tab, and menu
   markup that has not changed is left in place so the pressed node stays.
   This file loads last so the hold wraps every other render() hook. */
(function () {
  "use strict";
  var presses = 0;
  var userEvents = 0;
  var pending = false;
  var painting = false;
  var safety = 0;
  var graceTimer = 0;
  var pressedNode = null;
  var contacts = Object.create(null);
  var htmlQueue = [];
  var applyingHtml = false;
  var inner = function () {};
  var GRACE_MS = 100;

  function editable(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag !== "INPUT") return false;
    var type = String(el.type || "text").toLowerCase();
    return type !== "button" && type !== "submit" && type !== "checkbox" && type !== "radio" && type !== "file" && type !== "hidden";
  }

  function contactCount() {
    var n = 0;
    for (var k in contacts) n++;
    return n;
  }

  function clearContacts() {
    for (var k in contacts) delete contacts[k];
  }

  function htmlSame(el, value) {
    var next = value == null ? "" : String(value);
    try {
      if (el.innerHTML === next) return true;
      var probe = el.ownerDocument.createElement(el.tagName);
      probe.innerHTML = next;
      return probe.innerHTML === el.innerHTML;
    } catch (e) { return false; }
  }

  function guardedTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.id === "nav" || el.id === "role" || el.id === "sbNav" || el.id === "side") return true;
    if (pressedNode && el.contains && el.contains(pressedNode)) return true;
    return false;
  }

  function replacingPressedControl(el) {
    // A finger still on a nav, tab, or menu control. Keep that node through
    // the pointerdown turn as well, so a refresh in that turn cannot cancel
    // the click. A press elsewhere (the PIN pad, Sign in) may still repaint.
    if (contactCount() === 0 || !pressedNode || !pressedNode.closest) return false;
    var host = pressedNode.closest("#nav, #role, #sbNav");
    if (!host) return false;
    return el === host || (el.contains && el.contains(host));
  }

  function applyHtmlQueue() {
    if (!htmlQueue.length || applyingHtml) return;
    var batch = htmlQueue.splice(0);
    applyingHtml = true;
    try {
      batch.forEach(function (job) {
        if (!job.el || !job.el.isConnected || !htmlDesc) return;
        if (htmlSame(job.el, job.value)) return;
        htmlDesc.set.call(job.el, job.value);
      });
    } finally { applyingHtml = false; }
  }

  function flush() {
    if (presses > 0 || painting) return;
    if (!pending && !htmlQueue.length) return;
    var el = document.activeElement;
    if (editable(el)) {
      if (!el._hhqHoldFlush) {
        el._hhqHoldFlush = true;
        el.addEventListener("blur", function onBlur() {
          el._hhqHoldFlush = false;
          flush();
        }, { once: true });
      }
      return;
    }
    if (!pending) {
      applyHtmlQueue();
      return;
    }
    htmlQueue.length = 0;
    var run = inner;
    pending = false;
    painting = true;
    try { run(); }
    catch (e) { if (window.console && console.warn) console.warn(e); }
    finally { painting = false; }
  }

  function guarded() {
    if (!painting && presses > 0 && userEvents === 0) {
      pending = true;
      return;
    }
    pending = false;
    if (painting) return inner.apply(this, arguments);
    htmlQueue.length = 0;
    painting = true;
    try { return inner.apply(this, arguments); }
    finally { painting = false; }
  }
  guarded._hhqPressGuard = true;
  guarded._hhqState = function () {
    return { presses: presses, userEvents: userEvents, contacts: contactCount() };
  };

  function enterUserEvent() {
    // Raised only while this event is dispatching, so the press's own handler
    // (PIN key, Sign in, the menu click) still paints. It drops on the way
    // back up, before the next task, so a refresh cannot slip through on a timer.
    userEvents++;
    setTimeout(function () {
      if (userEvents > 0) userEvents--;
    }, 0);
  }

  function leaveUserEvent() {
    if (userEvents > 0) userEvents--;
  }

  ["pointerdown", "pointerup", "pointercancel", "click", "input", "change", "keydown", "keyup", "touchstart"].forEach(function (type) {
    document.addEventListener(type, enterUserEvent, true);
    document.addEventListener(type, leaveUserEvent, false);
  });

  function armSafety() {
    clearTimeout(safety);
    safety = setTimeout(function () {
      clearContacts();
      presses = 0;
      pressedNode = null;
      clearTimeout(graceTimer);
      graceTimer = 0;
      flush();
    }, 2500);
  }

  function beginContact(key, e) {
    if (contacts[key]) return;
    contacts[key] = 1;
    presses++;
    clearTimeout(graceTimer);
    graceTimer = 0;
    if (e && e.target && e.target.nodeType === 1) pressedNode = e.target;
    armSafety();
  }

  function endContact(key) {
    if (!contacts[key]) return;
    delete contacts[key];
    // The click that follows touchend can land a frame later. Keep the hold
    // until that click, or a short grace if the finger slid off.
    if (contactCount() === 0 && presses > 0) {
      clearTimeout(graceTimer);
      graceTimer = setTimeout(releaseHold, GRACE_MS);
    }
  }

  function releaseHold() {
    clearTimeout(graceTimer);
    graceTimer = 0;
    if (contactCount() > 0) return;
    presses = 0;
    pressedNode = null;
    flush();
  }

  // Window capture runs before every document listener, so a pointerdown
  // handler that calls render() still sees the press and cannot replace the
  // button under the finger.
  window.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    beginContact("p" + e.pointerId, e);
  }, true);

  document.addEventListener("pointerup", function (e) {
    endContact("p" + e.pointerId);
  }, true);

  document.addEventListener("pointercancel", function (e) {
    endContact("p" + e.pointerId);
  }, true);

  window.addEventListener("touchstart", function (e) {
    var list = e.changedTouches || [];
    for (var i = 0; i < list.length; i++) beginContact("t" + list[i].identifier, e);
  }, true);

  document.addEventListener("touchend", function (e) {
    var list = e.changedTouches || [];
    for (var i = 0; i < list.length; i++) endContact("t" + list[i].identifier);
  }, true);

  document.addEventListener("touchcancel", function (e) {
    var list = e.changedTouches || [];
    for (var i = 0; i < list.length; i++) endContact("t" + list[i].identifier);
  }, true);

  // Bubble, so the button's own click handler has already navigated.
  document.addEventListener("click", function () {
    if (contactCount() > 0 || presses === 0) return;
    clearTimeout(graceTimer);
    graceTimer = setTimeout(releaseHold, 0);
  }, false);

  window.addEventListener("blur", function () {
    clearTimeout(safety);
    clearTimeout(graceTimer);
    graceTimer = 0;
    clearContacts();
    presses = 0;
    pressedNode = null;
    setTimeout(flush, 0);
  });

  var htmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  if (htmlDesc && htmlDesc.set && htmlDesc.get) {
    Object.defineProperty(Element.prototype, "innerHTML", {
      configurable: true,
      enumerable: htmlDesc.enumerable,
      get: htmlDesc.get,
      set: function (value) {
        if (!applyingHtml && guardedTarget(this)) {
          if (htmlSame(this, value)) return;
          if ((presses > 0 && userEvents === 0) || replacingPressedControl(this)) {
            htmlQueue.push({ el: this, value: value == null ? "" : String(value) });
            pending = true;
            return;
          }
        }
        return htmlDesc.set.call(this, value);
      }
    });
  }

  function install() {
    if (typeof render !== "function" || render === guarded) return;
    inner = render;
    window.render = guarded;
  }

  // Menu code wraps render() on a timer, and Ask HotelHQ wraps it again on
  // DOMContentLoaded. Install after both, once, so this hold stays on the outside.
  function arm() {
    setTimeout(install, 0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm, { once: true });
  else arm();
})();
