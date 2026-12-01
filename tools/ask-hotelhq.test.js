const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const guides = require("../help-guides.js");

async function logic() {
  return import("../supabase/functions/ask-hotelhq/logic.mjs");
}
async function corpusMod() {
  return import("../supabase/functions/ask-hotelhq/corpus.mjs");
}

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("the guide corpus matches help-guides.js and the FAQ is empty", async () => {
  const { projectCorpus, keptFaq } = await logic();
  const { corpus } = await corpusMod();
  assert.deepEqual(corpus.faq, []);
  assert.deepEqual(corpus, projectCorpus(guides));
  const invented = {
    faq: [{ en: "Tap the secret admin screen.", es: "Toca la pantalla secreta." }],
    guides: corpus.guides
  };
  assert.deepEqual(keptFaq(invented), []);
  const sentence = corpus.guides[0].sections[0].body.en.slice(0, 40);
  const copied = {
    faq: [{ en: sentence, es: corpus.guides[0].sections[0].body.es.slice(0, 40) }],
    guides: corpus.guides
  };
  const enOk = corpus.guides[0].sections[0].body.en.includes(sentence);
  const esOk = corpus.guides[0].sections[0].body.es.includes(copied.faq[0].es);
  if (enOk && esOk) assert.equal(keptFaq(copied).length, 1);
  else assert.equal(keptFaq(copied).length, 0);
  const blob = JSON.stringify(corpus);
  assert.equal(blob.includes("@"), false);
  assert.equal(/\b\d{4,6}\b/.test(blob), false);
  assert.equal(/sb_publishable_|sb_secret_|eyJ|sk-/.test(blob), false);
});

test("the model call quotes a guide sentence and drops secrets", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  const question = "How do I post a shift handoff? Zebediah Qorl pin 2468 zeb.qorl@example.com ZZ9CODE12345";
  let calls = 0;
  let seen = "";
  const res = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({
      question,
      lang: "en",
      role: "Zebediah Qorl",
      pin: "2468",
      staff: "Zebediah Qorl",
      pnl: "12240"
    })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async (url, init) => {
      calls += 1;
      seen = String(init.body || "");
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      assert.equal(init.headers.authorization, "Bearer not-a-real-model-secret");
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          known: true,
          guideId: "front_desk",
          sectionId: "notes",
          quotes: ["tap Post handoff"]
        }) } }]
      }), { status: 200 });
    }
  });
  const body = await res.json();
  assert.equal(calls, 1);
  assert.equal(res.status, 200);
  assert.equal(body.known, true);
  assert.equal(body.guideId, "front_desk");
  assert.equal(body.sectionId, "notes");
  assert.equal(body.text, "tap Post handoff");
  assert.equal(body.lang, "en");
  const outbound = JSON.parse(seen);
  const prompt = outbound.messages.map((row) => row.content).join("\n");
  assert.match(prompt, /tap Post handoff/);
  assert.match(prompt, /FAQ:\nnone/);
  assert.equal(prompt.includes("2468"), false);
  assert.equal(prompt.includes("12345"), false);
  assert.equal(prompt.includes("12240"), false);
  assert.equal(prompt.toLowerCase().includes("zebediah"), false);
  assert.equal(prompt.toLowerCase().includes("qorl"), false);
  assert.equal(prompt.includes("@"), false);
  assert.equal(prompt.includes("not-a-real-model-secret"), false);
  assert.equal(prompt.includes("Role:"), false);
  assert.equal(seen.includes("not-a-real-model-secret"), false);
  assert.equal(JSON.stringify(body).includes("not-a-real-model-secret"), false);
  assert.equal(JSON.stringify(body).includes("2468"), false);
});

test("Spanish quotes stay in Spanish and a paraphrase is refused", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  const ok = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "¿Cómo publico el pase del turno?", lang: "es", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        known: true,
        guideId: "front_desk",
        sectionId: "notes",
        quotes: ["toca Publicar pase"]
      }) } }]
    }), { status: 200 })
  });
  const quoted = await ok.json();
  assert.equal(quoted.lang, "es");
  assert.equal(quoted.text, "toca Publicar pase");
  assert.match(quoted.title, /Notas de turno/);

  const bad = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "How do I post a shift handoff?", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        known: true,
        guideId: "front_desk",
        sectionId: "notes",
        quotes: ["Press the Post handoff button."]
      }) } }]
    }), { status: 200 })
  });
  assert.equal(bad.status, 422);
  const refused = await bad.json();
  assert.equal(refused.error, "answer");
  assert.equal(JSON.stringify(refused).includes("Press"), false);
});

test("an uncovered question does not invent steps", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  const res = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "What is the guest wifi password?", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async (_url, init) => {
      assert.equal(String(init.body).toLowerCase().includes("wifi"), false);
      assert.equal(String(init.body).toLowerCase().includes("password"), false);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "{\"known\":false,\"text\":\"Try the front office binder.\"}" } }]
      }), { status: 200 });
    }
  });
  const body = await res.json();
  assert.equal(body.known, false);
  assert.equal(body.text, "I don't know that from the HotelHQ guides.");
  assert.equal(body.text.includes("binder"), false);
  assert.equal(body.text.includes("wifi"), false);
});

test("revenue sections stay out of a front-desk prompt and a revenue question is not sent", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  let front = "";
  await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "Where is ADR on the portfolio?", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async (_url, init) => {
      front = String(init.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "{\"known\":false}" } }]
      }), { status: 200 });
    }
  });
  assert.equal(front.includes("RevPAR"), false);
  assert.equal(front.includes("do not get those figures"), false);

  let gm = "";
  await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "Where is ADR on the portfolio?", lang: "en", role: "GM" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async (_url, init) => {
      gm = String(init.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "{\"known\":false}" } }]
      }), { status: 200 });
    }
  });
  assert.match(gm, /RevPAR/);

  let called = false;
  const denied = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "What is MTD room revenue? It was $12,240", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async () => { called = true; return new Response("no"); }
  });
  const body = await denied.json();
  assert.equal(called, false);
  assert.equal(body.known, false);
  assert.equal(JSON.stringify(body).includes("12240"), false);
  assert.equal(JSON.stringify(body).includes("12,240"), false);
});

test("a missing key, a model error, or a timeout does not leak the secret", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  let called = false;
  const missing = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "How do I post a shift handoff?", lang: "en" })
  }), {
    corpus,
    apiKey: "",
    fetchImpl: async () => { called = true; return new Response("no"); }
  });
  assert.equal(called, false);
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), { error: "config" });

  const blew = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "How do I post a shift handoff?", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    fetchImpl: async () => { throw new Error("Bearer not-a-real-model-secret"); }
  });
  assert.equal(blew.status, 502);
  const errText = JSON.stringify(await blew.json());
  assert.equal(errText.includes("not-a-real-model-secret"), false);
  assert.equal(errText.includes("Bearer"), false);

  const slow = await api.handleAsk(new Request("https://example.test/ask-hotelhq", {
    method: "POST",
    body: JSON.stringify({ question: "How do I post a shift handoff?", lang: "en", role: "Front Desk" })
  }), {
    corpus,
    apiKey: "not-a-real-model-secret",
    timeoutMs: 20,
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
    })
  });
  assert.equal(slow.status, 502);
  assert.equal(JSON.stringify(await slow.json()).includes("not-a-real-model-secret"), false);
});

test("the repo documents the Supabase secret and does not store one", () => {
  const files = [
    "ask-hotelhq.js",
    "README.md",
    "supabase/functions/ask-hotelhq/index.ts",
    "supabase/functions/ask-hotelhq/logic.mjs",
    "supabase/functions/ask-hotelhq/corpus.mjs"
  ].map(read).join("\n");
  assert.match(read("README.md"), /HOTELHQ_ASK_API_KEY/);
  assert.match(read("README.md"), /supabase secrets set HOTELHQ_ASK_API_KEY=\.\.\./);
  assert.match(read("supabase/functions/ask-hotelhq/index.ts"), /HOTELHQ_ASK_API_KEY/);
  assert.match(read("supabase/functions/ask-hotelhq/index.ts"), /--no-verify-jwt/);
  assert.doesNotMatch(files, /sk-[A-Za-z0-9]{8,}/);
  assert.doesNotMatch(files, /sb_secret_[A-Za-z0-9]/);
  assert.doesNotMatch(files, /eyJ[A-Za-z0-9_-]{20,}/);
  assert.doesNotMatch(files, /HOTELHQ_ASK_API_KEY\s*=\s*["']?[A-Za-z0-9_\-]{8,}/);
  assert.doesNotMatch(read("supabase/functions/ask-hotelhq/logic.mjs"), /console\./);
  assert.doesNotMatch(read("supabase/functions/ask-hotelhq/index.ts"), /console\./);
  assert.doesNotMatch(read("supabase/functions/ask-hotelhq/index.ts"), /SERVICE_ROLE|createClient|\.from\(|\.rpc\(/);
  assert.doesNotMatch(read("ask-hotelhq.js"), /openai|anthropic|api[_-]?key|sb_secret/i);
  assert.match(read("ask-hotelhq.js"), /guides\(\)\.answer/);
  assert.match(read("ask-hotelhq.js"), /says it does not know/);
});

test("the on-device scrub matches the server and drops names, PINs, and mail", async () => {
  const api = await logic();
  const { corpus } = await corpusMod();
  const ask = require("../ask-hotelhq.js");
  const question = "How do I post a shift handoff? Zebediah Qorl pin 2468 zeb.qorl@example.com";
  assert.equal(ask.scrub(question), api.scrubQuestion(question, corpus));
  const safe = ask.scrub(question);
  assert.match(safe, /handoff/);
  assert.match(safe, /pin/i);
  assert.equal(/\d/.test(safe), false);
  assert.equal(safe.toLowerCase().includes("zebediah"), false);
  assert.equal(safe.toLowerCase().includes("qorl"), false);
  assert.equal(safe.includes("@"), false);
  assert.equal(ask.roleForAsk("Zebediah Qorl"), "");
  assert.equal(ask.roleForAsk("Front Desk"), "Front Desk");
  assert.equal(ask.roleForAsk("JR Corporate"), "Above Property");
  const prev = global.HOTELHQ_CONFIG;
  try {
    global.HOTELHQ_CONFIG = { mode: "demo", supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co", supabaseKey: "publishable-test" };
    assert.equal(ask.liveEndpoint(), null);
    global.HOTELHQ_CONFIG = { mode: "live", supabaseUrl: "http://clxvmtbmveusrbxacnxe.supabase.co", supabaseKey: "publishable-test" };
    assert.equal(ask.liveEndpoint(), null);
    global.HOTELHQ_CONFIG = { mode: "live", supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co", supabaseKey: "" };
    assert.equal(ask.liveEndpoint(), null);
    global.HOTELHQ_CONFIG = { mode: "live", supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co/", supabaseKey: "publishable-test" };
    assert.deepEqual(ask.liveEndpoint(), {
      url: "https://clxvmtbmveusrbxacnxe.supabase.co",
      key: "publishable-test"
    });
  } finally {
    global.HOTELHQ_CONFIG = prev;
  }
  const quote = ask.acceptRemote({
    known: true,
    guideId: "front_desk",
    sectionId: "notes",
    text: "tap Post handoff\nPress the Post handoff button."
  }, "en", "Front Desk");
  assert.equal(quote, null);
  const good = ask.acceptRemote({
    known: true,
    guideId: "front_desk",
    sectionId: "notes",
    text: "tap Post handoff",
    title: "Invented title"
  }, "en", "Front Desk");
  assert.equal(good.text, "tap Post handoff");
  assert.equal(good.title, "Shift notes and handoff");
  assert.equal(good.video, "media/help/front-desk-en.mp4");
  const revenue = ask.acceptRemote({
    known: true,
    guideId: "gm",
    sectionId: "whocansee",
    text: "A missing revenue block is left out."
  }, "en", "Front Desk");
  assert.equal(revenue, null);
  const gm = ask.acceptRemote({
    known: true,
    guideId: "gm",
    sectionId: "whocansee",
    text: "A missing revenue block is left out."
  }, "en", "GM");
  assert.equal(gm.text, "A missing revenue block is left out.");
});

function loadAsk(cfg) {
  const nodes = {};
  function makeNode(tag) {
    const node = {
      tag: tag,
      children: [],
      style: {},
      className: "",
      textContent: "",
      value: "",
      listeners: {},
      appendChild(child) { this.children.push(child); return child; },
      setAttribute() {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
      remove() {},
      focus() {},
      closest() { return null; }
    };
    let id = "";
    Object.defineProperty(node, "id", {
      configurable: true,
      get() { return id; },
      set(value) {
        id = String(value || "");
        if (id) nodes[id] = node;
      }
    });
    let html = "";
    Object.defineProperty(node, "innerHTML", {
      configurable: true,
      get() { return html; },
      set(value) {
        html = String(value == null ? "" : value);
        if (html === "") node.children.length = 0;
      }
    });
    return node;
  }
  const calls = [];
  let release = null;
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    URL,
    LANG: "en",
    authRole: () => "Front Desk",
    HOTELHQ_CONFIG: cfg,
    navigator: { onLine: true },
    document: {
      readyState: "complete",
      head: makeNode("head"),
      body: makeNode("body"),
      getElementById(id) { return nodes[id] || null; },
      createElement(tag) { return makeNode(tag); },
      addEventListener() {}
    },
    fetch(url, init) {
      calls.push({ url, init });
      return new Promise((resolve) => { release = resolve; });
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("help-guides.js"), sandbox, { filename: "help-guides.js" });
  vm.runInContext(read("ask-hotelhq.js"), sandbox, { filename: "ask-hotelhq.js" });
  return {
    sandbox,
    calls,
    release(value) { if (release) release(value); },
    answer() {
      const box = nodes.askHqA;
      const title = box.children.find((child) => child.tag === "h3");
      const text = box.children.find((child) => child.tag === "p");
      return { title: title ? title.textContent : "", text: text ? text.textContent : "" };
    }
  };
}

test("demo mode quotes the guide and does not call the network", async () => {
  const page = loadAsk({ mode: "demo", supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co", supabaseKey: "" });
  page.sandbox.AskHotelHQ.open();
  page.sandbox.document.getElementById("askHqQ").value = "How do I post a shift handoff?";
  const result = await page.sandbox.AskHotelHQ.ask();
  assert.equal(page.calls.length, 0);
  assert.equal(result.known, true);
  assert.match(page.answer().text, /Post handoff/);
  assert.match(page.answer().text, /The log lists the notes/);
  page.sandbox.LANG = "es";
  page.sandbox.document.getElementById("askHqQ").value = "¿Cómo marco un cuarto limpio?";
  const es = await page.sandbox.AskHotelHQ.ask();
  assert.equal(page.calls.length, 0);
  assert.equal(es.lang, "es");
  assert.match(page.answer().text, /Listo \/ Limpio/);
});

test("live mode keeps the on-device quote unless a guide quote comes back", async () => {
  const cfg = {
    mode: "live",
    supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co",
    supabaseKey: "publishable-test"
  };
  const page = loadAsk(cfg);
  page.sandbox.AskHotelHQ.open();
  page.sandbox.document.getElementById("askHqQ").value = "How do I post a shift handoff? Zebediah Qorl 2468";
  const pending = page.sandbox.AskHotelHQ.ask();
  assert.equal(page.calls.length, 1);
  assert.match(page.answer().text, /The log lists the notes/);
  const sent = JSON.parse(page.calls[0].init.body);
  assert.equal(sent.lang, "en");
  assert.equal(sent.role, "Front Desk");
  assert.equal(sent.question.includes("2468"), false);
  assert.equal(sent.question.toLowerCase().includes("zebediah"), false);
  assert.equal(sent.question.toLowerCase().includes("qorl"), false);
  assert.equal(page.calls[0].init.body.includes("publishable-test"), false);
  assert.equal(page.calls[0].url, "https://clxvmtbmveusrbxacnxe.supabase.co/functions/v1/ask-hotelhq");
  page.release({
    ok: true,
    status: 200,
    json() {
      return Promise.resolve({
        known: true,
        guideId: "front_desk",
        sectionId: "notes",
        text: "tap Post handoff",
        title: "Invented title"
      });
    }
  });
  const upgraded = await pending;
  assert.equal(upgraded.text, "tap Post handoff");
  assert.equal(page.answer().text, "tap Post handoff");
  assert.equal(page.answer().title, "Shift notes and handoff");
  page.sandbox.document.getElementById("askHqQ").value = "What is MTD room revenue? It was 12240";
  const denied = await page.sandbox.AskHotelHQ.ask();
  assert.equal(page.calls.length, 1);
  assert.equal(denied.known, false);
  assert.equal(page.answer().text.includes("12240"), false);
  assert.match(page.answer().text, /don't know/);

  const down = loadAsk(cfg);
  down.sandbox.fetch = () => Promise.reject(new Error("missing"));
  down.sandbox.AskHotelHQ.open();
  down.sandbox.document.getElementById("askHqQ").value = "How do I post a shift handoff?";
  const first = await down.sandbox.AskHotelHQ.ask();
  assert.match(first.text, /The log lists the notes/);
  assert.match(down.answer().text, /The log lists the notes/);
  let secondCalls = 0;
  const orig = down.sandbox.fetch;
  down.sandbox.fetch = () => { secondCalls += 1; return orig(); };
  await down.sandbox.AskHotelHQ.ask();
  assert.equal(secondCalls, 0);
  assert.match(down.answer().text, /Post handoff/);
});

test("a synchronous fetch failure keeps the on-device quote", async () => {
  const page = loadAsk({
    mode: "live",
    supabaseUrl: "https://clxvmtbmveusrbxacnxe.supabase.co",
    supabaseKey: "publishable-test"
  });
  page.sandbox.fetch = function () { throw new Error("down"); };
  page.sandbox.AskHotelHQ.open();
  page.sandbox.document.getElementById("askHqQ").value = "How do I post a shift handoff?";
  const result = await page.sandbox.AskHotelHQ.ask();
  assert.match(result.text, /Post handoff/);
  assert.match(page.answer().text, /The log lists the notes/);
});

test("a floor-map quote is refused while that feature is off", () => {
  const ask = require("../ask-hotelhq.js");
  const guide = guides.guideById("front_desk");
  const section = {
    id: "floor_map",
    title: { en: "Floor map", es: "Mapa del piso" },
    keywords: ["floor", "map"],
    body: {
      en: "Open More and tap Floor map to see the rooms on each floor.",
      es: "Abre Más y toca Mapa del piso para ver los cuartos de cada piso."
    }
  };
  guide.sections.push(section);
  const prev = global.FloorMaps;
  try {
    global.FloorMaps = { ENABLED: false };
    assert.equal(ask.acceptRemote({
      known: true,
      guideId: "front_desk",
      sectionId: "floor_map",
      text: "Open More and tap Floor map to see the rooms on each floor."
    }, "en", "Front Desk"), null);
    global.FloorMaps = { ENABLED: true };
    const shown = ask.acceptRemote({
      known: true,
      guideId: "front_desk",
      sectionId: "floor_map",
      text: "Open More and tap Floor map to see the rooms on each floor."
    }, "en", "Front Desk");
    assert.equal(shown.sectionId, "floor_map");
  } finally {
    guide.sections.pop();
    global.FloorMaps = prev;
  }
});
