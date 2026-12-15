/* Keep a HotelHQ sign-in on this device until Sign out.
   Live mode only. Demo never calls this.
   The Supabase client stores the session in localStorage and mirrors it to
   IndexedDB. Opening the app, or bringing it back, refreshes the access token.
   A network blip does not sign the person out. A rejected refresh token does.
   This device signs out after 30 days with no open (IDLE_MS).
   Published schedule_shifts rows are the clock, in the device's local time
   (the hotels use America/Chicago). Labor-plan hours are not a clock-out.
   SHIFT_GRACE_MS after the shift ends (30 minutes): a wide desktop (shared
   front desk) signs out. A phone or tablet asks "Still working?" and stays
   signed in until they choose. No published shift that day means stay.
   Signing in after the shift already ended does not immediately sign them out.
   Sign out on this device does not clear another device. */
(function (root) {
  const IDLE_MS = 30 * 24 * 60 * 60 * 1000;
  const SHIFT_GRACE_MS = 30 * 60 * 1000;
  const REFRESH_LEAD_MS = 60 * 1000;
  const SEEN_KEY = "hhq_session_seen";
  const STARTED_KEY = "hhq_session_started";
  const STAY_KEY = "hhq_shift_stay";
  const AUTH_KEY = "hhq-auth";
  const COPY = {
    en: {
      signedIn: "Signed in:",
      switchUser: "Sign out / Switch user",
      shiftEnded: "Your shift ended. Still working?",
      stay: "Stay signed in",
      signOut: "Sign out"
    },
    es: {
      signedIn: "Sesión:",
      switchUser: "Salir / Cambiar usuario",
      shiftEnded: "Tu turno terminó. ¿Sigues trabajando?",
      stay: "Seguir conectado",
      signOut: "Salir"
    }
  };

  function text(lang, key) {
    const bag = COPY[lang === "es" ? "es" : "en"];
    return bag[key] || COPY.en[key] || "";
  }

  function num(value) {
    const n = Number(value);
    return n > 0 ? n : 0;
  }

  function idleExpired(lastSeen, now) {
    const seen = num(lastSeen);
    if (!seen) return false;
    return now - seen >= IDLE_MS;
  }

  function needsRefresh(session, now, leadMs) {
    if (!session || !session.expires_at) return false;
    const lead = leadMs == null ? REFRESH_LEAD_MS : leadMs;
    return session.expires_at * 1000 - now <= lead;
  }

  function refreshKind(error) {
    if (!error) return "ok";
    const status = Number(error.status || error.statusCode || 0);
    const msg = String(error.message || error.error_description || error.code || error.name || error).toLowerCase();
    if (status === 0 || status >= 500) return "retry";
    if (/failed to fetch|network|timeout|load failed|offline|aborted/.test(msg)) return "retry";
    if (status === 400 || status === 401 || status === 403) return "fatal";
    if (/invalid_grant|invalid refresh|refresh token|already used|session not found|user not found|not authenticated/.test(msg)) return "fatal";
    return "retry";
  }

  function authOptions(storage) {
    return {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: storage,
      storageKey: AUTH_KEY
    };
  }

  function fold(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function samePerson(shift, person) {
    if (!shift || !person) return false;
    const emp = String(shift.employee || "");
    const ids = [person.user_id, person.id].filter(function (id) { return id; }).map(String);
    if (emp && ids.indexOf(emp) >= 0) return true;
    const who = fold(shift.who || shift.name);
    const name = fold(person.name);
    return !!(who && name && who === name);
  }

  function parseAt(dateStr, hm) {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
    const t = /^(\d{1,2}):(\d{2})/.exec(String(hm || ""));
    if (!d || !t) return null;
    const hour = +t[1];
    const minute = +t[2];
    if (hour > 23 || minute > 59) return null;
    return new Date(+d[1], +d[2] - 1, +d[3], hour, minute, 0, 0).getTime();
  }

  function windowOf(shift) {
    const start = parseAt(shift.date || shift.shift_date, shift.start || shift.start_time);
    let end = parseAt(shift.date || shift.shift_date, shift.end || shift.end_time);
    if (start == null || end == null) return null;
    if (end <= start) end += 24 * 60 * 60 * 1000;
    return { start: start, end: end };
  }

  function relevantWindows(shifts, person, now) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    const startOfToday = day.getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    return (shifts || []).filter(function (shift) {
      return samePerson(shift, person);
    }).map(windowOf).filter(Boolean).filter(function (span) {
      return span.start >= startOfToday || (span.start >= startOfYesterday && span.end > startOfToday);
    }).sort(function (a, b) {
      return a.end - b.end || a.start - b.start;
    });
  }

  function shiftDecision(opts) {
    opts = opts || {};
    const now = opts.now;
    const surface = opts.surface === "desk" ? "desk" : "phone";
    const windows = relevantWindows(opts.shifts, opts.person, now);
    if (!windows.length) return { action: "stay", reason: "no_schedule" };
    const on = windows.filter(function (span) { return now >= span.start && now < span.end; }).pop();
    if (on) return { action: "stay", reason: "on_shift", end: on.end };
    const past = windows.filter(function (span) { return now >= span.end; });
    if (!past.length) return { action: "stay", reason: "before_shift" };
    const last = past[past.length - 1];
    if (opts.signedInAt && opts.signedInAt >= last.end) {
      return { action: "stay", reason: "signed_in_after", end: last.end };
    }
    const deadline = last.end + SHIFT_GRACE_MS;
    if (surface === "desk") {
      if (now < deadline) return { action: "stay", reason: "grace", end: last.end, deadline: deadline };
      return { action: "sign_out", reason: "shift_ended", end: last.end, deadline: deadline };
    }
    if (opts.stayedEnd && opts.stayedEnd >= last.end) {
      return { action: "stay", reason: "stayed", end: last.end, deadline: deadline };
    }
    return { action: "prompt", reason: "shift_ended", end: last.end, deadline: deadline };
  }

  function readRaw(storage, key) {
    try { return storage.getItem(key); } catch (e) { return null; }
  }

  function writeRaw(storage, key, value) {
    try { storage.setItem(key, String(value)); } catch (e) {}
  }

  function dropRaw(storage, key) {
    try { storage.removeItem(key); } catch (e) {}
  }

  function readSeen(storage) { return num(readRaw(storage, SEEN_KEY)); }
  function writeSeen(now, storage) { writeRaw(storage, SEEN_KEY, now); }
  function readStarted(storage) { return num(readRaw(storage, STARTED_KEY)); }
  function writeStarted(now, storage) { writeRaw(storage, STARTED_KEY, now); }

  function readStay(person, storage) {
    let raw = null;
    try { raw = JSON.parse(readRaw(storage, STAY_KEY) || "null"); } catch (e) { raw = null; }
    if (!raw || !num(raw.end)) return 0;
    const ids = [person && person.user_id, person && person.id].filter(function (id) { return id; }).map(String);
    if (raw.id && ids.length && ids.indexOf(String(raw.id)) < 0) return 0;
    return num(raw.end);
  }

  function writeStay(person, end, storage) {
    const id = String((person && (person.user_id || person.id)) || "");
    writeRaw(storage, STAY_KEY, JSON.stringify({ id: id, end: end }));
  }

  function clearDevice(storage) {
    dropRaw(storage, SEEN_KEY);
    dropRaw(storage, STARTED_KEY);
    dropRaw(storage, STAY_KEY);
  }

  function noteSignIn(now, storage) {
    writeSeen(now, storage);
    writeStarted(now, storage);
    dropRaw(storage, STAY_KEY);
  }

  function mirrorStorage(primary, secondary) {
    return {
      getItem: function (key) {
        const local = readRaw(primary, key);
        if (local != null && local !== "") return local;
        const alt = secondary.getItem(key);
        if (alt && typeof alt.then === "function") {
          return alt.then(function (value) {
            if (value != null && value !== "") writeRaw(primary, key, value);
            return value == null ? null : String(value);
          });
        }
        if (alt != null && alt !== "") writeRaw(primary, key, alt);
        return alt == null ? null : String(alt);
      },
      setItem: function (key, value) {
        writeRaw(primary, key, value);
        return secondary.setItem(key, value);
      },
      removeItem: function (key) {
        dropRaw(primary, key);
        return secondary.removeItem(key);
      }
    };
  }

  function memoryStorage(seed) {
    const bag = Object.assign({}, seed || {});
    return {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : null; },
      setItem: function (key, value) { bag[key] = String(value); },
      removeItem: function (key) { delete bag[key]; }
    };
  }

  function idbStorage() {
    const DB = "hotelhq-session";
    const STORE = "kv";
    function open() {
      return new Promise(function (resolve) {
        try {
          if (typeof indexedDB === "undefined") { resolve(null); return; }
          const req = indexedDB.open(DB, 1);
          req.onupgradeneeded = function () {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }
    function run(mode, fn) {
      return open().then(function (db) {
        if (!db) return null;
        return new Promise(function (resolve) {
          try {
            const tx = db.transaction(STORE, mode);
            const out = fn(tx.objectStore(STORE));
            tx.oncomplete = function () { resolve(out); };
            tx.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      });
    }
    return {
      getItem: function (key) {
        return open().then(function (db) {
          if (!db) return null;
          return new Promise(function (resolve) {
            try {
              const tx = db.transaction(STORE, "readonly");
              const req = tx.objectStore(STORE).get(key);
              req.onsuccess = function () { resolve(req.result == null ? null : String(req.result)); };
              req.onerror = function () { resolve(null); };
            } catch (e) { resolve(null); }
          });
        });
      },
      setItem: function (key, value) {
        return run("readwrite", function (store) { store.put(String(value), key); });
      },
      removeItem: function (key) {
        return run("readwrite", function (store) { store.delete(key); });
      }
    };
  }

  let fallbackStore = null;
  function localStore() {
    try {
      if (typeof localStorage !== "undefined" && localStorage) return localStorage;
    } catch (e) {}
    if (!fallbackStore) fallbackStore = memoryStorage();
    return fallbackStore;
  }

  let browserBag = null;
  function browserStorage() {
    if (!browserBag) browserBag = mirrorStorage(localStore(), idbStorage());
    return browserBag;
  }

  function warm() {
    const local = localStore();
    const idb = idbStorage();
    const keys = [AUTH_KEY, SEEN_KEY, STARTED_KEY, STAY_KEY];
    return Promise.all(keys.map(function (key) {
      return Promise.resolve(idb.getItem(key)).then(function (value) {
        if (value == null || value === "") return;
        if (readRaw(local, key) == null) writeRaw(local, key, value);
      }).catch(function () {});
    })).then(function () {
      try {
        if (root.navigator && root.navigator.storage && root.navigator.storage.persist) {
          return root.navigator.storage.persist();
        }
      } catch (e) {}
      return false;
    }).catch(function () { return false; });
  }

  async function claim(client, now, storage) {
    now = now || Date.now();
    storage = storage || browserStorage();
    let session = null;
    try {
      const got = await client.auth.getSession();
      session = got && got.data && got.data.session;
    } catch (e) {
      return null;
    }
    if (!session) return null;
    if (idleExpired(readSeen(storage), now)) {
      try { await client.auth.signOut({ scope: "local" }); } catch (e) {}
      clearDevice(storage);
      return null;
    }
    if (!readStarted(storage)) writeStarted(now, storage);
    writeSeen(now, storage);
    if (!needsRefresh(session, now)) return session;
    try {
      const refreshed = await client.auth.refreshSession();
      if (refreshed && refreshed.data && refreshed.data.session) return refreshed.data.session;
      if (refreshKind(refreshed && refreshed.error) === "fatal") {
        try { await client.auth.signOut({ scope: "local" }); } catch (e) {}
        clearDevice(storage);
        return null;
      }
    } catch (e) {
      if (refreshKind(e) === "fatal") {
        try { await client.auth.signOut({ scope: "local" }); } catch (e2) {}
        clearDevice(storage);
        return null;
      }
    }
    return session;
  }

  let watching = false;
  function watch(fn) {
    if (watching || typeof fn !== "function" || typeof document === "undefined") return;
    watching = true;
    let timer = 0;
    const run = function () {
      clearTimeout(timer);
      timer = setTimeout(function () { fn(); }, 250);
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") run();
    });
    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", run);
      window.addEventListener("focus", run);
    }
    setInterval(fn, 60000);
  }

  const api = {
    IDLE_MS: IDLE_MS,
    SHIFT_GRACE_MS: SHIFT_GRACE_MS,
    REFRESH_LEAD_MS: REFRESH_LEAD_MS,
    SEEN_KEY: SEEN_KEY,
    STARTED_KEY: STARTED_KEY,
    STAY_KEY: STAY_KEY,
    AUTH_KEY: AUTH_KEY,
    COPY: COPY,
    text: text,
    idleExpired: idleExpired,
    needsRefresh: needsRefresh,
    refreshKind: refreshKind,
    authOptions: authOptions,
    samePerson: samePerson,
    windowOf: windowOf,
    shiftDecision: shiftDecision,
    readSeen: readSeen,
    writeSeen: writeSeen,
    readStarted: readStarted,
    writeStarted: writeStarted,
    readStay: readStay,
    writeStay: writeStay,
    clearDevice: clearDevice,
    noteSignIn: noteSignIn,
    mirrorStorage: mirrorStorage,
    memoryStorage: memoryStorage,
    browserStorage: browserStorage,
    warm: warm,
    claim: claim,
    watch: watch
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HQSession = api;
})(typeof window !== "undefined" ? window : globalThis);
