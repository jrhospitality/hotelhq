const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const keep = require("../session-keep.js");

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;

function at(y, m, d, h, min) {
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

const person = { id: "person-1", user_id: "person-1", name: "Jordan Lee" };
const day = "2026-06-03";

function shift(start, end, extra) {
  return Object.assign({ date: day, start: start, end: end, who: "Jordan Lee", employee: "person-1", published: true }, extra || {});
}

test("idle limit is 30 days and a missing stamp does not sign anyone out", () => {
  assert.equal(keep.IDLE_MS, 30 * DAY);
  const now = at(2026, 6, 3, 12, 0);
  assert.equal(keep.idleExpired(null, now), false);
  assert.equal(keep.idleExpired("", now), false);
  assert.equal(keep.idleExpired(now - 29 * DAY, now), false);
  assert.equal(keep.idleExpired(now - keep.IDLE_MS, now), true);
  assert.equal(keep.idleExpired(now - keep.IDLE_MS - 1, now), true);
});

test("access token refreshes when it is inside the lead window", () => {
  const now = 1_700_000_000_000;
  const fresh = { expires_at: Math.floor((now + 10 * MIN) / 1000) };
  const due = { expires_at: Math.floor((now + 30 * 1000) / 1000) };
  const gone = { expires_at: Math.floor((now - MIN) / 1000) };
  assert.equal(keep.needsRefresh(fresh, now), false);
  assert.equal(keep.needsRefresh(due, now), true);
  assert.equal(keep.needsRefresh(gone, now), true);
  assert.equal(keep.needsRefresh(null, now), false);
});

test("a network miss keeps the session and a rejected refresh does not", () => {
  assert.equal(keep.refreshKind(null), "ok");
  assert.equal(keep.refreshKind({ message: "Failed to fetch" }), "retry");
  assert.equal(keep.refreshKind({ status: 503, message: "unavailable" }), "retry");
  assert.equal(keep.refreshKind({ status: 400, message: "invalid_grant" }), "fatal");
  assert.equal(keep.refreshKind({ status: 401, message: "invalid refresh token" }), "fatal");
  assert.equal(keep.refreshKind({ message: "something odd" }), "retry");
});

test("client options persist and refresh, and ignore URL fragments", () => {
  const storage = keep.memoryStorage();
  const opts = keep.authOptions(storage);
  assert.equal(opts.persistSession, true);
  assert.equal(opts.autoRefreshToken, true);
  assert.equal(opts.detectSessionInUrl, false);
  assert.equal(opts.storageKey, "hhq-auth");
  assert.equal(opts.storage, storage);
});

test("storage mirror restores a session the first store lost", async () => {
  const primary = keep.memoryStorage();
  const backup = keep.memoryStorage({ "hhq-auth": "{\"refresh\":\"kept\"}" });
  const both = keep.mirrorStorage(primary, backup);
  assert.equal(await both.getItem("hhq-auth"), "{\"refresh\":\"kept\"}");
  assert.equal(primary.getItem("hhq-auth"), "{\"refresh\":\"kept\"}");
  await both.setItem("hhq_session_seen", "5");
  assert.equal(backup.getItem("hhq_session_seen"), "5");
  await both.removeItem("hhq_session_seen");
  assert.equal(primary.getItem("hhq_session_seen"), null);
  assert.equal(backup.getItem("hhq_session_seen"), null);
});

test("no published shift today stays signed in", () => {
  const now = at(2026, 6, 3, 18, 0);
  const none = keep.shiftDecision({ now: now, shifts: [], person: person, surface: "desk", signedInAt: now - DAY });
  assert.equal(none.action, "stay");
  assert.equal(none.reason, "no_schedule");
  const otherDay = keep.shiftDecision({
    now: now,
    shifts: [shift("07:00", "15:00", { date: "2026-06-01" })],
    person: person,
    surface: "desk",
    signedInAt: now - DAY
  });
  assert.equal(otherDay.reason, "no_schedule");
  const otherPerson = keep.shiftDecision({
    now: now,
    shifts: [shift("07:00", "15:00", { who: "Someone Else", employee: "other" })],
    person: person,
    surface: "desk",
    signedInAt: now - DAY
  });
  assert.equal(otherPerson.reason, "no_schedule");
});

test("desktop signs out 30 minutes after the shift and not before", () => {
  assert.equal(keep.SHIFT_GRACE_MS, 30 * MIN);
  const end = at(2026, 6, 3, 15, 0);
  const signedInAt = at(2026, 6, 3, 7, 0);
  const base = { shifts: [shift("07:00", "15:00")], person: person, surface: "desk", signedInAt: signedInAt };
  assert.equal(keep.shiftDecision(Object.assign({ now: end - MIN }, base)).reason, "on_shift");
  assert.equal(keep.shiftDecision(Object.assign({ now: end + 29 * MIN }, base)).reason, "grace");
  const out = keep.shiftDecision(Object.assign({ now: end + 30 * MIN }, base));
  assert.equal(out.action, "sign_out");
  assert.equal(out.reason, "shift_ended");
  assert.equal(keep.shiftDecision(Object.assign({ now: end + 90 * MIN }, base)).action, "sign_out");
});

test("a phone asks before the desktop would sign out, and Stay keeps the session", () => {
  const end = at(2026, 6, 3, 15, 0);
  const signedInAt = at(2026, 6, 3, 7, 0);
  const shifts = [shift("07:00", "15:00")];
  const prompt = keep.shiftDecision({
    now: end + MIN,
    shifts: shifts,
    person: person,
    surface: "phone",
    signedInAt: signedInAt
  });
  assert.equal(prompt.action, "prompt");
  const later = keep.shiftDecision({
    now: end + 90 * MIN,
    shifts: shifts,
    person: person,
    surface: "phone",
    signedInAt: signedInAt
  });
  assert.equal(later.action, "prompt");
  const stayed = keep.shiftDecision({
    now: end + 90 * MIN,
    shifts: shifts,
    person: person,
    surface: "phone",
    signedInAt: signedInAt,
    stayedEnd: end
  });
  assert.equal(stayed.reason, "stayed");
});

test("signing in after the shift ended does not immediately sign them out", () => {
  const end = at(2026, 6, 3, 15, 0);
  const decision = keep.shiftDecision({
    now: end + 2 * 60 * MIN,
    shifts: [shift("07:00", "15:00")],
    person: person,
    surface: "desk",
    signedInAt: end + 5 * MIN
  });
  assert.equal(decision.reason, "signed_in_after");
});

test("an overnight shift lasts until its end the next morning", () => {
  const start = at(2026, 6, 3, 23, 0);
  const during = keep.shiftDecision({
    now: at(2026, 6, 4, 6, 0),
    shifts: [shift("23:00", "07:00")],
    person: person,
    surface: "desk",
    signedInAt: start
  });
  assert.equal(during.reason, "on_shift");
  const after = keep.shiftDecision({
    now: at(2026, 6, 4, 7, 30),
    shifts: [shift("23:00", "07:00")],
    person: person,
    surface: "desk",
    signedInAt: start
  });
  assert.equal(after.action, "sign_out");
});

test("a later shift the same day keeps them through the gap only until that shift ends", () => {
  const shifts = [shift("07:00", "15:00"), shift("15:00", "23:00")];
  const signedInAt = at(2026, 6, 3, 7, 0);
  assert.equal(keep.shiftDecision({
    now: at(2026, 6, 3, 15, 20),
    shifts: shifts,
    person: person,
    surface: "desk",
    signedInAt: signedInAt
  }).reason, "on_shift");
  assert.equal(keep.shiftDecision({
    now: at(2026, 6, 3, 23, 30),
    shifts: shifts,
    person: person,
    surface: "desk",
    signedInAt: signedInAt
  }).action, "sign_out");
});

test("name match and id match both find the shift", () => {
  const now = at(2026, 6, 3, 16, 0);
  const byName = keep.shiftDecision({
    now: now,
    shifts: [{ date: day, start: "07:00", end: "15:00", who: "jordan  lee" }],
    person: { name: "Jordan Lee" },
    surface: "desk",
    signedInAt: at(2026, 6, 3, 7, 0)
  });
  assert.equal(byName.action, "sign_out");
  assert.equal(keep.samePerson({ employee: "abc" }, { user_id: "abc", name: "Other" }), true);
  assert.equal(keep.samePerson({ who: "" }, { name: "" }), false);
});

test("claim refreshes a due session and drops a 30-day idle one", async () => {
  const storage = keep.memoryStorage();
  const now = at(2026, 6, 3, 12, 0);
  keep.writeSeen(now - keep.IDLE_MS - MIN, storage);
  const idleClient = {
    auth: {
      getSession: async () => ({ data: { session: { expires_at: Math.floor(now / 1000) + 3600, access_token: "a", refresh_token: "r" } } }),
      refreshSession: async () => { throw new Error("should not refresh"); },
      signOut: async () => { idleClient.signedOut = true; }
    }
  };
  assert.equal(await keep.claim(idleClient, now, storage), null);
  assert.equal(idleClient.signedOut, true);
  assert.equal(keep.readSeen(storage), 0);

  const fresh = keep.memoryStorage();
  keep.writeSeen(now - MIN, fresh);
  const next = { expires_at: Math.floor(now / 1000) + 3600, access_token: "new", refresh_token: "next" };
  const due = {
    auth: {
      getSession: async () => ({ data: { session: { expires_at: Math.floor(now / 1000) + 10, access_token: "old", refresh_token: "r" } } }),
      refreshSession: async () => ({ data: { session: next }, error: null }),
      signOut: async () => {}
    }
  };
  assert.equal(await keep.claim(due, now, fresh), next);
  assert.equal(keep.readSeen(fresh), now);

  const flaky = keep.memoryStorage();
  keep.noteSignIn(now - MIN, flaky);
  const kept = { expires_at: Math.floor(now / 1000) + 10, access_token: "old", refresh_token: "r" };
  const retry = {
    auth: {
      getSession: async () => ({ data: { session: kept } }),
      refreshSession: async () => ({ data: { session: null }, error: { message: "Failed to fetch" } }),
      signOut: async () => { retry.signedOut = true; }
    }
  };
  assert.equal(await keep.claim(retry, now, flaky), kept);
  assert.equal(retry.signedOut, undefined);
});

test("English and Spanish copy is present on the page", () => {
  assert.equal(keep.text("en", "signedIn"), "Signed in:");
  assert.equal(keep.text("es", "switchUser"), "Salir / Cambiar usuario");
  assert.equal(keep.text("es", "shiftEnded"), "Tu turno terminó. ¿Sigues trabajando?");
  assert.equal(keep.text("es", "stay"), "Seguir conectado");
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sw = fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8");
  assert.match(html, /src="session-keep\.js"/);
  assert.match(html, /persistSession:true/);
  assert.match(html, /autoRefreshToken:true/);
  assert.match(html, /detectSessionInUrl:false/);
  assert.match(html, /id="deskWho"/);
  assert.match(html, /id="deskSignout"/);
  assert.match(html, /id="shiftStay"/);
  assert.match(html, /Signed in:/);
  assert.match(html, /Sign out \/ Switch user/);
  assert.match(html, /Your shift ended\. Still working\?/);
  assert.match(html, /Stay signed in/);
  assert.match(html, /"Signed in:":"Sesión:"/);
  assert.match(html, /"Sign out \/ Switch user":"Salir \/ Cambiar usuario"/);
  assert.match(html, /"Your shift ended\. Still working\?":"Tu turno terminó\. ¿Sigues trabajando\?"/);
  assert.match(html, /"Stay signed in":"Seguir conectado"/);
  assert.match(html, /scope:"local"/);
  assert.match(html, /employee:s\.employee\|\|""/);
  assert.match(sw, /\.\/session-keep\.js/);
  assert.doesNotMatch(html, /sales-lead-email/);
});
