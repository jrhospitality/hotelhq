const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const guides = require("../help-guides.js");

const root = path.join(__dirname, "..");

test("four day-one guides stay inside real screens and carry both languages", () => {
  assert.deepEqual(guides.GUIDES.slice(0, 4).map((guide) => guide.id), ["front_desk", "housekeeping", "maintenance", "gm"]);
  assert.deepEqual(guides.GUIDES.slice(4).map((guide) => guide.id), ["guest_request", "hk_board", "maint_ticket", "breakfast", "corporate"]);
  const blob = JSON.stringify(guides.GUIDES);
  assert.equal(blob.includes("@"), false);
  assert.equal(/\b\d{4,6}\b/.test(blob), false);
  assert.equal(/sb_publishable_|eyJ/.test(blob), false);
  assert.equal(/hotel effectiveness/i.test(blob), false);
  guides.GUIDES.forEach((guide) => {
    assert.ok(guide.title.en && guide.title.es);
    const filmed = !!(guide.video && guides.mediaOk(guide.video.en) && guides.mediaOk(guide.video.es));
    if (filmed) {
      ["en", "es"].forEach((lang) => {
        const caps = guides.captionsFor(guide, lang);
        assert.ok(guides.mediaOk(caps.en));
        assert.ok(guides.mediaOk(caps.es));
        assert.equal(fs.existsSync(path.join(root, guide.video[lang])), true, guide.video[lang]);
        assert.equal(fs.existsSync(path.join(root, caps.en)), true);
        assert.equal(fs.existsSync(path.join(root, caps.es)), true);
      });
    } else {
      assert.equal(guide.video, undefined);
    }
    const ids = guide.sections.map((section) => section.id);
    if (filmed) {
      assert.equal(ids.includes("pin"), true);
      assert.equal(ids.includes("home"), true);
    }
    guide.sections.forEach((section) => {
      assert.ok(section.body.en.length > 40);
      assert.ok(section.body.es.length > 40);
      assert.equal(section.body.en === section.body.es, false);
    });
  });
  assert.deepEqual(guides.guideForRole("Housekeeper").id, "housekeeping");
  assert.deepEqual(guides.guideForRole("Laundry Attendant").id, "housekeeping");
  assert.deepEqual(guides.guideForRole("Housekeeping").id, "housekeeping");
  assert.deepEqual(guides.guideForRole("AGM").id, "gm");
  const lead = guides.guideById("housekeeping").sections.find((section) => section.id === "lead");
  assert.ok(lead);
  assert.match(lead.body.en, /Auto-assign dirty rooms/);
  assert.match(lead.body.en, /Ready to Inspect/);
  assert.match(lead.body.es, /Pass/);
  assert.match(guides.guideById("housekeeping").sections.find((section) => section.id === "laundry").body.en, /Load done/);
  const page = guides.pageHtml("en", { role: "GM" });
  ["Guest request", "Build the housekeeping board", "Create a maintenance ticket", "Breakfast attendant", "JR Corporate home"].forEach((title) => {
    assert.match(page, new RegExp(title));
  });
  const board = page.split('id="help-hk_board"')[1].split("</details>")[0];
  assert.equal(board.includes("help-watch"), false);
  assert.equal(board.includes("<video"), false);
  assert.match(page, /media\/help\/gm-en\.mp4/);
  assert.match(guides.pageHtml("es", { role: "Front Desk" }), /Solicitud de huésped/);
  const request = guides.answer("How do I create a guest request?", { lang: "en", role: "Front Desk" });
  assert.equal(request.guideId, "guest_request");
  assert.equal(request.sectionId, "create");
  assert.equal(request.video, "");
  const built = guides.answer("How do I build the housekeeping board?", { lang: "en", role: "Housekeeping" });
  assert.equal(built.guideId, "hk_board");
  const ticket = guides.answer("How do I create a maintenance ticket?", { lang: "en", role: "Maintenance" });
  assert.equal(ticket.guideId, "maint_ticket");
  assert.equal(ticket.sectionId, "create");
  const hidden = guides.answer("What is ADR on the Today row?", { lang: "en", role: "Front Desk" });
  assert.equal(hidden.known, false);
  const shown = guides.answer("What is ADR on the Today row?", { lang: "en", role: "GM" });
  assert.equal(shown.sectionId, "whocansee");
  assert.equal(guides.pageHtml("en", { role: "Front Desk" }).includes("Parking capture"), false);
  assert.match(guides.pageHtml("en", { role: "AGM" }), /Parking capture/);
});

test("answers quote one guide section in the question language and refuse the rest", () => {
  const notes = guides.answer("How do I post a shift handoff?", { uiLang: "es", role: "Front Desk" });
  assert.equal(notes.known, true);
  assert.equal(notes.lang, "en");
  assert.equal(notes.guideId, "front_desk");
  assert.equal(notes.sectionId, "notes");
  assert.equal(notes.text, guides.guideById("front_desk").sections.find((row) => row.id === "notes").body.en);
  assert.match(notes.text, /Post handoff/);
  assert.equal(notes.video, "media/help/front-desk-en.mp4");

  const clean = guides.answer("¿Cómo marco un cuarto limpio?", { uiLang: "en", role: "Housekeeper" });
  assert.equal(clean.known, true);
  assert.equal(clean.lang, "es");
  assert.equal(clean.guideId, "housekeeping");
  assert.equal(clean.sectionId, "rooms");
  assert.match(clean.text, /Listo \/ Limpio/);
  assert.equal(clean.text.includes("Post handoff"), false);

  const forced = guides.answer("work order photo", { lang: "es", role: "Maintenance" });
  assert.equal(forced.lang, "es");
  assert.equal(forced.sectionId, "orders");
  assert.match(forced.text, /Agregar foto/);

  const pin = guides.answer("How do I set my PIN?", { lang: "en", role: "GM" });
  assert.equal(pin.guideId, "gm");
  assert.equal(pin.sectionId, "pin");

  const inspect = guides.answer("How do I inspect a room?", { lang: "en", role: "Housekeeping" });
  assert.equal(inspect.known, true);
  assert.equal(inspect.guideId, "housekeeping");
  assert.equal(inspect.sectionId, "lead");
  assert.match(inspect.text, /Do not pass a room you cleaned/);
  const assign = guides.answer("¿Cómo asigno cuartos?", { lang: "es", role: "Housekeeping" });
  assert.equal(assign.sectionId, "lead");
  assert.match(assign.text, /Auto-assign dirty rooms/);

  ["What is the guest wifi password?", "How do I change the Opera rate code?", ""].forEach((question) => {
    const miss = guides.answer(question, { lang: "en", role: "Front Desk" });
    assert.equal(miss.known, false);
    assert.equal(miss.video, "");
    assert.match(miss.text, /don't know/);
    assert.equal(miss.text.includes("Opera"), false);
  });
  const missEs = guides.answer("¿Cuál es la contraseña del wifi del huésped?", { lang: "es" });
  assert.equal(missEs.known, false);
  assert.match(missEs.text, /No encuentro eso/);
});

test("Ask HotelHQ skips a floor-map step while that feature is off", () => {
  const blob = JSON.stringify(guides.GUIDES);
  assert.equal(/floor map/i.test(blob), false);
  assert.equal(/mapa del piso/i.test(blob), false);
  const guide = guides.guideById("front_desk");
  const section = {
    id: "floor_map",
    title: { en: "Floor map", es: "Mapa del piso" },
    keywords: ["floor", "map", "mapa", "piso"],
    body: {
      en: "Open More and tap Floor map to see the rooms on each floor.",
      es: "Abre Más y toca Mapa del piso para ver los cuartos de cada piso."
    }
  };
  guide.sections.push(section);
  const prev = global.FloorMaps;
  try {
    global.FloorMaps = { ENABLED: false };
    const hidden = guides.answer("Where is the floor map?", { lang: "en", role: "Front Desk" });
    assert.notEqual(hidden.sectionId, "floor_map");
    assert.equal(guides.pageHtml("en", { role: "Front Desk" }).includes("Open More and tap Floor map"), false);
    const hiddenEs = guides.answer("¿Dónde está el mapa del piso?", { lang: "es", role: "Front Desk" });
    assert.notEqual(hiddenEs.sectionId, "floor_map");
    global.FloorMaps = { ENABLED: true };
    const shown = guides.answer("Where is the floor map?", { lang: "en", role: "Front Desk" });
    assert.equal(shown.sectionId, "floor_map");
    assert.match(shown.text, /Open More and tap Floor map/);
    assert.match(guides.pageHtml("es", { role: "Front Desk" }), /Mapa del piso para ver los cuartos/);
  } finally {
    guide.sections.pop();
    global.FloorMaps = prev;
  }
});

test("the help page and Ask button are wired without a new secret", () => {
  const page = guides.pageHtml("es", { role: "Front Desk", openId: "front_desk" });
  assert.match(page, /id="helpHub"/);
  assert.match(page, /Recepción — primer día/);
  assert.match(page, /media\/help\/front-desk-es\.mp4/);
  assert.match(page, /srclang="es"[^>]*default|default[^>]*srclang="es"/);
  assert.match(page, /Repetir el recorrido/);
  assert.equal(page.includes("<script"), false);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const ask = fs.readFileSync(path.join(root, "ask-hotelhq.js"), "utf8");
  const guideSrc = fs.readFileSync(path.join(root, "help-guides.js"), "utf8");
  const menu = fs.readFileSync(path.join(root, "more-menu.js"), "utf8");
  assert.match(html, /src="help-guides\.js"/);
  assert.match(html, /src="ask-hotelhq\.js"/);
  assert.match(sw, /help-guides\.js/);
  assert.match(sw, /ask-hotelhq\.js/);
  assert.match(sw, /var CACHE_VERSION = "hotelhq-static-v2"/);
  assert.doesNotMatch(sw, /mp4\|vtt/);
  assert.match(ask, /askHqBtn/);
  assert.match(ask, /Replay tour/);
  assert.match(ask, /Repetir el recorrido/);
  assert.match(ask, /Open guides/);
  assert.match(ask, /Abrir guías/);
  assert.match(ask, /uxTour\(1\)/);
  assert.match(ask, /go\("guides"\)/);
  const ux = fs.readFileSync(path.join(root, "ux.js"), "utf8");
  assert.doesNotMatch(ux, /id="uxHelpBtn"/);
  assert.match(ux, /#askHqBtn/);
  assert.match(ux, /Tap Ask HotelHQ anytime for help or to replay this tour/);
  assert.match(ux, /Toca Pregunta a HotelHQ cuando quieras para pedir ayuda o repetir este recorrido/);
  assert.match(ask, /Ask HotelHQ/);
  assert.match(ask, /Pregunta a HotelHQ/);
  assert.match(guideSrc, /I don't know that from the HotelHQ guides/);
  assert.match(ask, /says it does not know/);
  assert.doesNotMatch(ask, /openai|anthropic|api[_-]?key|sb_secret/i);
  assert.match(menu, /go\(\\'guides\\'\)/);
  assert.match(menu, /Help & tour/);
  assert.match(menu, /Ayuda y recorrido/);
});
