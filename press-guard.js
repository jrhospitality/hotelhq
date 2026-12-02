/* Keep a tab or side-menu click when a refresh lands mid-press.
   render() rebuilds #nav and #app with innerHTML. If that runs between
   pointerdown and pointerup, the pressed button is gone and the browser
   fires no click, so the tab never changes. Hold those refreshes while a
   pointer is down, and paint once after the click has run.
   A render that comes from the press itself (PIN keys, Sign in, the menu
   click) still paints immediately. This file loads last so the hold wraps
   every other render() hook. */
(function () {
  "use strict";
  var presses = 0;
  var userEvents = 0;
  var pending = false;
  var painting = false;
  var safety = 0;
  var inner = function () {};

  function editable(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag !== "INPUT") return false;
    var type = String(el.type || "text").toLowerCase();
    return type !== "button" && type !== "submit" && type !== "checkbox" && type !== "radio" && type !== "file" && type !== "hidden";
  }

  function flush() {
    if (!pending || presses > 0 || painting) return;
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
    painting = true;
    try { return inner.apply(this, arguments); }
    finally { painting = false; }
  }
  guarded._hhqPressGuard = true;

  function noteUserEvent() {
    // Stays raised through every listener on this event, including the button's
    // own handler, then drops before the next turn. A refresh that lands in
    // that next turn, still between press and release, is held.
    userEvents++;
    setTimeout(function () {
      if (userEvents > 0) userEvents--;
    }, 0);
  }

  ["pointerdown", "pointerup", "pointercancel", "click", "input", "change", "keydown", "keyup"].forEach(function (type) {
    document.addEventListener(type, noteUserEvent, true);
  });

  document.addEventListener("pointerdown", function (e) {
    presses++;
    clearTimeout(safety);
    safety = setTimeout(function () {
      if (presses > 0) {
        presses = 0;
        flush();
      }
    }, 2500);
    var pointerId = e.pointerId;
    var done = false;
    function finish(ev) {
      if (done || ev.pointerId !== pointerId) return;
      done = true;
      document.removeEventListener("pointerup", finish, true);
      document.removeEventListener("pointercancel", finish, true);
      // pointerup and the click that follows are the same turn. Wait one
      // turn so the click handler can navigate before the held paint runs.
      setTimeout(function () {
        if (presses > 0) presses--;
        if (presses === 0) flush();
      }, 0);
    }
    document.addEventListener("pointerup", finish, true);
    document.addEventListener("pointercancel", finish, true);
  }, true);

  window.addEventListener("blur", function () {
    clearTimeout(safety);
    presses = 0;
    setTimeout(flush, 0);
  });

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
