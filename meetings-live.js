/* Live sync for the meeting room calendar. Demo mode keeps using meetings.js
   on-device sample data and never calls Supabase. When the staff session is
   on, this loads rooms and bookings for the signed-in hotel, writes through
   meeting_upsert_booking, and refreshes on Realtime or window focus.
   No room names are invented here. The GM adds rooms. */
(function (root) {
  "use strict";

  var Meetings = root.Meetings;
  if (!Meetings) return;

  var live = {
    hotel: "",
    state: "idle",
    data: emptyState(""),
    channel: null,
    focusBound: false,
    fetchTimer: 0,
    message: ""
  };

  function emptyState(hotel) {
    return {
      v: 1,
      origin: "live",
      hotel: hotel || "",
      rooms: [],
      bookings: [],
      tasks: [],
      settings: {},
      alerts: [],
      dayAlerts: {}
    };
  }
  function useLive() {
    try { return typeof useRemote === "function" && useRemote(); } catch (e) { return false; }
  }
  function client() {
    try { return (typeof sb !== "undefined" && sb) || root.sb || null; } catch (e) { return null; }
  }
  function hotelNow() {
    try { return (root.S && S.hotel) || ""; } catch (e) { return ""; }
  }
  function pad(n) { n = String(n); return n.length < 2 ? "0" + n : n; }
  function hmFromIso(iso) {
    if (typeof Meetings.chicagoDate !== "function") return { date: "", hm: "" };
    var date = Meetings.chicagoDate(iso);
    var parts = null;
    try {
      var d = new Date(iso);
      var g = { hour: "", minute: "" };
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(d).forEach(function (part) {
        if (part.type === "hour" || part.type === "minute") g[part.type] = part.value;
      });
      if (g.hour === "24") g.hour = "00";
      if (g.hour.length === 1) g.hour = "0" + g.hour;
      if (g.minute.length === 1) g.minute = "0" + g.minute;
      parts = g;
    } catch (e) { parts = { hour: "00", minute: "00" }; }
    return { date: date, hm: (parts.hour || "00") + ":" + (parts.minute || "00") };
  }
  function mapRoom(row) {
    if (!row) return null;
    return {
      id: String(row.id),
      hotel: row.hotel,
      name: row.name,
      capacity: Number(row.capacity) || 0,
      styles: Array.isArray(row.styles) ? row.styles.slice() : [],
      active: row.active !== false,
      example: false
    };
  }
  function mapBooking(row) {
    if (!row) return null;
    var start = hmFromIso(row.starts_at);
    var end = hmFromIso(row.ends_at);
    return {
      id: String(row.id),
      hotel: row.hotel,
      roomId: String(row.room_id),
      status: row.status,
      groupName: row.group_name || "",
      contactName: row.contact_name || "",
      phone: row.onsite_phone || "",
      date: start.date,
      start: start.hm,
      end: end.hm,
      setupMin: Number(row.setup_min) || 0,
      teardownMin: Number(row.teardown_min) || 0,
      guaranteed: Number(row.guaranteed_count) || 0,
      expected: Number(row.expected_count) || 0,
      style: row.setup_style || "",
      av: {
        projector: !!row.av_projector,
        screen: !!row.av_screen,
        mic: !!row.av_mic,
        speaker: !!row.av_speaker,
        flipchart: !!row.av_flipchart,
        wifi: row.wifi_code || ""
      },
      fb: {
        coffee: !!row.fb_coffee,
        breakfast: !!row.fb_breakfast,
        lunch: !!row.fb_lunch,
        snacks: !!row.fb_snacks,
        dietary: row.dietary_notes || ""
      },
      billing: row.billing_notes || "",
      notes: row.special_notes || "",
      cleanupAssigneeId: row.cleanup_assignee || "",
      setupEnabled: !!row.setup_enabled,
      setupLeadMin: Number(row.setup_lead_min) || 0,
      setupAssigneeId: row.setup_assignee || "",
      checks: {
        headcount: !!row.headcount_ok,
        av: !!row.av_ok,
        fb: !!row.fb_ok,
        setup: !!row.setup_ok
      },
      reminderSent: row.reminder_sent || "",
      hourAlertSent: row.hour_alert_sent || "",
      cleanupTaskId: row.cleanup_task_id ? String(row.cleanup_task_id) : "",
      setupTaskId: row.setup_task_id ? String(row.setup_task_id) : "",
      gmOverride: !!row.gm_override,
      createdBy: row.created_by ? String(row.created_by) : "",
      createdByName: String(row.booked_by_name || "").trim(),
      example: false
    };
  }
  function mapTask(row) {
    if (!row) return null;
    return {
      id: String(row.id),
      hotel: row.hotel,
      bookingId: String(row.booking_id),
      kind: row.kind,
      assigneeId: row.assignee_user || "",
      assigneeName: "",
      assigneeRole: row.assignee_role || "",
      roomName: row.room_name || "",
      style: row.setup_style || "",
      notes: row.notes || "",
      textEn: row.notes || "",
      textEs: row.notes || "",
      dueAt: row.due_at,
      createdAt: row.created_at,
      status: row.status || "Open",
      example: false
    };
  }
  function buildState(hotel, rooms, bookings, tasks, settingsRows) {
    var state = emptyState(hotel);
    state.rooms = (rooms || []).map(mapRoom).filter(Boolean);
    state.bookings = (bookings || []).map(mapBooking).filter(Boolean);
    state.tasks = (tasks || []).map(mapTask).filter(Boolean);
    var settings = {};
    (settingsRows || []).forEach(function (row) {
      if (row && row.hotel) settings[row.hotel] = { hotel: row.hotel, dayAlertHour: Number(row.day_alert_hour) || 6 };
    });
    if (!settings[hotel]) settings[hotel] = Meetings.defaultSettings(hotel);
    state.settings = settings;
    return state;
  }
  function bookingArgs(booking, override) {
    var starts = Meetings.fromChicagoLocal(booking.date + "T" + booking.start);
    var ends = Meetings.fromChicagoLocal(booking.date + "T" + booking.end);
    var av = booking.av || {};
    var fb = booking.fb || {};
    var id = booking.id && /^\d+$/.test(String(booking.id)) ? Number(booking.id) : null;
    var roomId = booking.roomId && /^\d+$/.test(String(booking.roomId)) ? Number(booking.roomId) : null;
    return {
      p_id: id,
      p_hotel: booking.hotel,
      p_room_id: roomId,
      p_status: booking.status,
      p_group_name: booking.groupName,
      p_contact: booking.contactName || "",
      p_phone: booking.phone || "",
      p_starts: starts,
      p_ends: ends,
      p_setup_min: booking.setupMin || 0,
      p_teardown_min: booking.teardownMin || 0,
      p_guaranteed: booking.guaranteed || 0,
      p_expected: booking.expected || 0,
      p_style: booking.style,
      p_av_projector: !!av.projector,
      p_av_screen: !!av.screen,
      p_av_mic: !!av.mic,
      p_av_speaker: !!av.speaker,
      p_av_flipchart: !!av.flipchart,
      p_wifi: av.wifi || "",
      p_fb_coffee: !!fb.coffee,
      p_fb_breakfast: !!fb.breakfast,
      p_fb_lunch: !!fb.lunch,
      p_fb_snacks: !!fb.snacks,
      p_dietary: fb.dietary || "",
      p_billing: booking.billing || "",
      p_notes: booking.notes || "",
      p_cleanup_assignee: booking.cleanupAssigneeId || "",
      p_setup_enabled: !!booking.setupEnabled,
      p_setup_lead_min: booking.setupLeadMin || 0,
      p_setup_assignee: booking.setupAssigneeId || "",
      p_gm_override: !!override
    };
  }
  function rpcError(error) {
    var msg = String((error && (error.message || error.details)) || "");
    if (/one room/i.test(msg)) return "oneroom";
    if (/conflict/i.test(msg)) return "conflict";
    if (/not allowed/i.test(msg)) return "role";
    if (/unknown hotel/i.test(msg)) return "hotel";
    if (/unknown room/i.test(msg)) return "room";
    if (/style/i.test(msg)) return "style";
    if (/name required/i.test(msg)) return "name";
    if (/capacity/i.test(msg)) return "capacity";
    if (/phone/i.test(msg)) return "phone";
    if (/time/i.test(msg)) return "time";
    if (/contact/i.test(msg)) return "contact";
    return "save";
  }
  function placeRoom(state, room, id) {
    var hotel = (room && room.hotel) || (state && state.hotel) || "";
    var next = emptyState(hotel);
    next.bookings = (state && state.bookings) ? state.bookings.slice() : [];
    next.tasks = (state && state.tasks) ? state.tasks.slice() : [];
    next.settings = (state && state.settings) ? state.settings : {};
    next.rooms = ((state && state.rooms) || []).filter(function (row) { return row && !row.example; });
    if (id == null || id === "" || !room) return next;
    var saved = {
      id: String(id),
      hotel: room.hotel || hotel,
      name: room.name,
      capacity: Number(room.capacity) || 0,
      styles: Array.isArray(room.styles) ? room.styles.slice() : [],
      active: room.active !== false,
      example: false
    };
    next.rooms = next.rooms.filter(function (row) { return String(row.id) !== saved.id; });
    next.rooms.push(saved);
    return next;
  }
  function applyFetch(hotel, roomsRes, bookingsRes, tasksRes, settingsRes, prev) {
    var roomsErr = !!(roomsRes && roomsRes.error);
    var bookErr = !!(bookingsRes && bookingsRes.error);
    if (roomsErr && bookErr) return { ok: false, state: prev && prev.hotel === hotel ? prev : emptyState(hotel) };
    var state = buildState(
      hotel,
      roomsErr ? [] : ((roomsRes && roomsRes.data) || []),
      bookErr ? [] : ((bookingsRes && bookingsRes.data) || []),
      (tasksRes && tasksRes.data) || [],
      (settingsRes && settingsRes.data) || []
    );
    if (roomsErr && prev && prev.hotel === hotel) {
      state.rooms = (prev.rooms || []).filter(function (room) { return room && !room.example; });
    }
    if (bookErr && prev && prev.hotel === hotel) state.bookings = (prev.bookings || []).slice();
    state.rooms = (state.rooms || []).filter(function (room) { return room && !room.example; });
    state.bookings = (state.bookings || []).filter(function (booking) { return booking && !booking.example; });
    return { ok: true, state: state };
  }
  function paint(briefingToo) {
    try {
      if (briefingToo !== false && root.HHQFdBrief && typeof root.HHQFdBrief.paint === "function") root.HHQFdBrief.paint();
    } catch (e) {}
    try { if (typeof render === "function") render(); } catch (e2) {}
  }
  function loadLive(hotel, force) {
    if (!useLive()) return;
    if (!hotel || !Meetings.HOTELS || Meetings.HOTELS.indexOf(hotel) < 0) return;
    if (!force && live.hotel === hotel && (live.state === "loading" || live.state === "ready" || live.state === "error")) {
      startRealtime(hotel);
      return;
    }
    var keep = live.hotel === hotel && live.state === "ready";
    live.hotel = hotel;
    if (!keep) {
      live.state = "loading";
      live.data = emptyState(hotel);
      live.message = "";
    }
    var sbClient = client();
    if (!sbClient || !sbClient.from) {
      live.state = "error";
      return;
    }
    Promise.all([
      sbClient.from("meeting_rooms").select("id,hotel,name,capacity,styles,active,sort_order").eq("hotel", hotel).order("sort_order").order("id"),
      sbClient.from("meeting_beo").select("*").eq("hotel", hotel).order("starts_at"),
      sbClient.from("meeting_tasks").select("id,hotel,booking_id,kind,assignee_role,assignee_user,room_name,setup_style,notes,due_at,status,created_at").eq("hotel", hotel),
      sbClient.from("meeting_settings").select("hotel,day_alert_hour").eq("hotel", hotel)
    ]).then(function (rows) {
      if (live.hotel !== hotel) return;
      var rooms = rows[0] || {};
      var bookings = rows[1] || {};
      var tasks = rows[2] || {};
      var settings = rows[3] || {};
      var applied = applyFetch(hotel, rooms, bookings, tasks, settings, keep ? live.data : null);
      if (!applied.ok) {
        if (!keep) {
          live.state = "error";
          live.data = emptyState(hotel);
        }
        live.message = "save";
      } else {
        live.data = applied.state;
        live.state = "ready";
        live.message = "";
      }
      startRealtime(hotel);
      paint(true);
    }, function () {
      if (live.hotel !== hotel) return;
      if (!keep) live.state = "error";
      startRealtime(hotel);
      paint(true);
    });
  }
  function stopRealtime() {
    var sbClient = client();
    if (live.channel && sbClient && typeof sbClient.removeChannel === "function") {
      try { sbClient.removeChannel(live.channel); } catch (e) {}
    }
    live.channel = null;
  }
  function startRealtime(hotel) {
    if (!useLive()) return null;
    var sbClient = client();
    if (!hotel || !sbClient || typeof sbClient.channel !== "function") return null;
    if (live.channel && live.channel._hhqHotel === hotel) return live.channel;
    stopRealtime();
    var ch = sbClient.channel("hhq-meetings-" + hotel);
    ["meeting_bookings", "meeting_rooms", "meeting_tasks", "meeting_settings"].forEach(function (table) {
      ch.on("postgres_changes", { event: "*", schema: "public", table: table, filter: "hotel=eq." + hotel }, function () {
        scheduleFetch(hotel);
      });
    });
    ch.subscribe();
    ch._hhqHotel = hotel;
    live.channel = ch;
    bindFocus();
    return ch;
  }
  function scheduleFetch(hotel) {
    if (live.fetchTimer) clearTimeout(live.fetchTimer);
    live.fetchTimer = setTimeout(function () {
      live.fetchTimer = 0;
      loadLive(hotel || live.hotel, true);
    }, 250);
  }
  function onFocus() {
    if (!useLive()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    if (live.hotel) loadLive(live.hotel, true);
  }
  function bindFocus() {
    if (live.focusBound || typeof document === "undefined") return;
    live.focusBound = true;
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") onFocus();
    });
    if (typeof window !== "undefined") window.addEventListener("focus", onFocus);
  }
  function currentLive() {
    var hotel = hotelNow();
    if (useLive() && hotel && hotel !== live.hotel) loadLive(hotel, false);
    else if (useLive() && hotel) startRealtime(hotel);
    return live.data && live.data.hotel === hotel ? live.data : emptyState(hotel);
  }
  function afterSave(id, notice) {
    loadLive(hotelNow(), true);
    if (id && typeof root.mtOpen === "function") {
      try { root.mtOpen(String(id)); } catch (e) {}
    }
    if (notice && Meetings) {
      try { /* notice is set by meetings.js after render */ } catch (e2) {}
    }
    paint(true);
  }

  if (typeof Meetings.attachLive === "function") {
    Meetings.attachLive({
      current: function () {
        if (!useLive()) return null;
        return currentLive();
      },
      skipSweep: true,
      saveBooking: function (booking, opts) {
        var sbClient = client();
        if (!sbClient || !sbClient.rpc) return Promise.resolve({ ok: false, error: "save" });
        return sbClient.rpc("meeting_upsert_booking", bookingArgs(booking, !!(opts && opts.override))).then(function (res) {
          if (res.error) return { ok: false, error: rpcError(res.error) };
          afterSave(res.data);
          return { ok: true, id: res.data };
        }, function () { return { ok: false, error: "save" }; });
      },
      saveRoom: function (input) {
        var sbClient = client();
        if (!sbClient || !sbClient.rpc) return Promise.resolve({ ok: false, error: "save" });
        var id = input.id && /^\d+$/.test(String(input.id)) ? Number(input.id) : null;
        return sbClient.rpc("meeting_save_room", {
          p_id: id,
          p_hotel: input.hotel,
          p_name: input.name,
          p_capacity: Number(input.capacity) || 0,
          p_styles: input.styles || [],
          p_active: input.active !== false
        }).then(function (res) {
          if (res.error) return { ok: false, error: rpcError(res.error) };
          var savedId = res.data;
          var base = live.data && live.data.hotel === input.hotel ? live.data : emptyState(input.hotel);
          live.hotel = input.hotel;
          live.data = placeRoom(base, input, savedId);
          live.state = "ready";
          loadLive(input.hotel, true);
          return { ok: true, id: savedId == null ? "" : String(savedId) };
        }, function () { return { ok: false, error: "save" }; });
      },
      saveSettings: function (input) {
        var sbClient = client();
        if (!sbClient || !sbClient.rpc) return Promise.resolve({ ok: false, error: "save" });
        return sbClient.rpc("meeting_save_settings", {
          p_hotel: input.hotel,
          p_hour: Number(input.dayAlertHour)
        }).then(function (res) {
          if (res.error) return { ok: false, error: "save" };
          loadLive(input.hotel, true);
          return { ok: true };
        }, function () { return { ok: false, error: "save" }; });
      },
      setCheck: function (id, key, on) {
        var sbClient = client();
        if (!sbClient || !sbClient.rpc) return Promise.resolve({ ok: false, error: "save" });
        return sbClient.rpc("meeting_set_check", {
          p_id: Number(id),
          p_key: key,
          p_on: !!on
        }).then(function (res) {
          if (res.error) return { ok: false, error: "role" };
          loadLive(hotelNow(), true);
          return { ok: true };
        }, function () { return { ok: false, error: "save" }; });
      }
    });
  }

  Meetings.mapLiveBooking = mapBooking;
  Meetings.mapLiveRoom = mapRoom;
  Meetings.buildLiveState = buildState;
  Meetings.bookingRpcArgs = bookingArgs;
  Meetings.liveRpcError = rpcError;
  Meetings.ensureLive = function (hotel) { loadLive(hotel || hotelNow(), false); };
  Meetings.refreshLive = function (hotel) { loadLive(hotel || hotelNow(), true); };

  try {
    if (useLive() && hotelNow()) loadLive(hotelNow(), false);
  } catch (e) {}

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      mapRoom: mapRoom,
      mapBooking: mapBooking,
      buildState: buildState,
      placeRoom: placeRoom,
      applyFetch: applyFetch,
      bookingArgs: bookingArgs,
      rpcError: rpcError
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
