// Ask HotelHQ model helper. Quotes help-guides.js only.
// The FAQ starts empty. An entry is kept only when both languages are copied
// from a guide section. This file does not read the database, and it must
// not log the question, the prompt, or the model key.

const GLUE = "a i how what where when can does do did the and for you your with this that from are was have has not any all why which will after before into about but my open tap set use como que donde para una uno los las con por del esta este eso sus tus mis hay mas muy pero porque cuando cual cuales puedo";

const SHARE_STOP = new Set(GLUE.split(" ").concat(["just", "than", "then", "them", "they", "our", "who", "its"]));

export const ROLES = [
  "Front Desk",
  "Housekeeper",
  "Laundry Attendant",
  "Housekeeping",
  "Maintenance",
  "GM",
  "AGM",
  "House Person",
  "Breakfast Attendant",
  "Shuttle Driver",
  "Night Audit",
  "Above Property",
  "JR Corporate"
];

const ROLE_OK = new Set(ROLES);

const REVENUE_Q = /room revenue|total revenue|mtd revenue|ytd revenue|revenue mtd|revenue ytd|budget vs|versus budget|adr\s*[x×]\s*rooms|ingreso de cuartos|ingreso total|ingresos del mes|ingresos del a[nñ]o/i;

const FLOOR_MAP = /floor maps?|mapa del piso|mapas del piso/i;

const MODEL_URL = "https://api.openai.com/v1/chat/completions";

export function fold(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function norm(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function canonRole(role) {
  const key = role == null ? "" : String(role).trim();
  if (key === "gm" || key === "GM") return "GM";
  if (key === "agm" || key === "AGM") return "AGM";
  if (key === "above_property" || key === "corporate" || key === "JR Corporate" || key === "Above Property") return "Above Property";
  if (ROLE_OK.has(key)) return key;
  return "";
}

export function maySeeRevenue(role) {
  const key = canonRole(role);
  return key === "GM" || key === "AGM" || key === "Above Property";
}

export function asksForPropertyRevenue(question) {
  return REVENUE_Q.test(String(question || ""));
}

export function mentionsFloorMap(section) {
  if (!section) return false;
  const bits = [];
  if (section.title) bits.push(section.title.en, section.title.es);
  if (section.body) bits.push(section.body.en, section.body.es);
  if (section.keywords && section.keywords.join) bits.push(section.keywords.join(" "));
  return FLOOR_MAP.test(bits.join("\n"));
}

export function projectCorpus(guides) {
  const list = guides && guides.GUIDES ? guides.GUIDES : [];
  return {
    faq: [],
    guides: list.map((guide) => ({
      id: guide.id,
      roles: (guide.roles || []).slice(),
      title: { en: guide.title.en, es: guide.title.es },
      sections: (guide.sections || []).map((section) => {
        const row = {
          id: section.id,
          title: { en: section.title.en, es: section.title.es },
          body: { en: section.body.en, es: section.body.es },
          keywords: (section.keywords || []).slice()
        };
        if (section.revenue) row.revenue = true;
        return row;
      })
    }))
  };
}

function addWords(set, text) {
  fold(text).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).forEach((word) => {
    if (word.length > 1) set.add(word);
  });
}

export function allowWords(corpus) {
  const set = new Set(GLUE.split(" ").filter(Boolean));
  (corpus && corpus.guides || []).forEach((guide) => {
    addWords(set, guide.title && guide.title.en);
    addWords(set, guide.title && guide.title.es);
    (guide.roles || []).forEach((role) => addWords(set, role));
    (guide.sections || []).forEach((section) => {
      addWords(set, section.title && section.title.en);
      addWords(set, section.title && section.title.es);
      addWords(set, section.body && section.body.en);
      addWords(set, section.body && section.body.es);
      if (section.keywords && section.keywords.join) addWords(set, section.keywords.join(" "));
    });
  });
  (corpus && corpus.faq || []).forEach((item) => {
    addWords(set, item && item.en);
    addWords(set, item && item.es);
  });
  return set;
}

export function scrubQuestion(question, corpus) {
  const allow = allowWords(corpus);
  const text = String(question || "").replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, " ").replace(/\d+/g, " ");
  const out = [];
  const wordRe = /[A-Za-z0-9\u00C0-\u024F]+/g;
  let match;
  while ((match = wordRe.exec(text))) {
    const raw = match[0];
    const folded = fold(raw);
    if (!folded || /^\d+$/.test(folded) || !allow.has(folded)) continue;
    out.push(raw);
    if (out.join(" ").length >= 200) break;
  }
  return out.join(" ").slice(0, 200);
}

export function keptFaq(corpus) {
  const bodies = { en: [], es: [] };
  (corpus && corpus.guides || []).forEach((guide) => {
    (guide.sections || []).forEach((section) => {
      if (!section.body) return;
      bodies.en.push(section.body.en || "");
      bodies.es.push(section.body.es || "");
    });
  });
  const out = [];
  (corpus && corpus.faq || []).forEach((item) => {
    const en = String(item && item.en || "");
    const es = String(item && item.es || "");
    if (!en || !es) return;
    if (!bodies.en.some((body) => body.includes(en))) return;
    if (!bodies.es.some((body) => body.includes(es))) return;
    out.push({ en, es });
  });
  return out;
}

export function visibleSections(corpus, role) {
  const rows = [];
  (corpus && corpus.guides || []).forEach((guide) => {
    (guide.sections || []).forEach((section) => {
      if (section.revenue && !maySeeRevenue(role)) return;
      if (mentionsFloorMap(section)) return;
      rows.push({ guide, section });
    });
  });
  return rows;
}

function contentWords(value) {
  const out = [];
  fold(value).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).forEach((word) => {
    if (word.length >= 3 && !SHARE_STOP.has(word)) out.push(word);
  });
  return out;
}

function sharesTerm(question, section, lang) {
  const want = new Set(contentWords(question));
  if (!want.size) return false;
  const blob = [
    section.title && section.title.en,
    section.title && section.title.es,
    section.body && section.body[lang],
    section.keywords && section.keywords.join ? section.keywords.join(" ") : ""
  ].join(" ");
  const have = new Set(contentWords(blob));
  for (const word of want) if (have.has(word)) return true;
  return false;
}

export function unknownAnswer(lang) {
  const es = lang === "es";
  return {
    known: false,
    lang: es ? "es" : "en",
    guideId: "",
    sectionId: "",
    title: "",
    guideTitle: "",
    text: es ? "No encuentro eso en las guías de HotelHQ." : "I don't know that from the HotelHQ guides."
  };
}

function promptFor(question, lang, role, corpus) {
  const lines = [
    "You answer how to use the HotelHQ app. Use only the guide sections and FAQ in this message.",
    "If the FAQ says none, there is no extra FAQ.",
    "Reply with JSON only. No markdown.",
    "If the guides and FAQ do not contain the answer, reply {\"known\":false}.",
    "If they do, reply {\"known\":true,\"guideId\":\"<id>\",\"sectionId\":\"<id>\",\"quotes\":[\"<exact sentence>\"]}.",
    "Copy each quote exactly from that one section in the requested language. Do not translate, paraphrase, or add steps, buttons, or screens.",
    "Do not answer with guest names, staff names, PINs, Hotel Effectiveness codes, money, labor numbers, reservations, or anything that is not written below.",
    "Do not repeat a name, PIN, or code from the question.",
    "",
    "Guides:"
  ];
  visibleSections(corpus, role).forEach((row) => {
    const title = row.guide.title && row.guide.title[lang] || "";
    const roles = (row.guide.roles || []).join(", ");
    const heading = row.section.title && row.section.title[lang] || "";
    const body = row.section.body && row.section.body[lang] || "";
    lines.push("guide " + row.guide.id + " | " + title + (roles ? " | roles: " + roles : ""));
    lines.push("section " + row.section.id + " | " + heading);
    lines.push(body);
    lines.push("");
  });
  const faq = keptFaq(corpus).map((item) => "- " + (lang === "es" ? item.es : item.en));
  lines.push("FAQ:");
  lines.push(faq.length ? faq.join("\n") : "none");
  const user = ["Language: " + lang];
  if (role) user.push("Role: " + role);
  user.push("Question: " + question);
  return [
    { role: "system", content: lines.join("\n") },
    { role: "user", content: user.join("\n") }
  ];
}

export function buildRequest(question, lang, role, corpus) {
  const safeLang = lang === "es" ? "es" : "en";
  const safeRole = canonRole(role);
  if (asksForPropertyRevenue(question) && !maySeeRevenue(safeRole)) {
    return { kind: "unknown", answer: unknownAnswer(safeLang) };
  }
  const scrubbed = scrubQuestion(question, corpus);
  if (!scrubbed) return { kind: "unknown", answer: unknownAnswer(safeLang) };
  return {
    kind: "model",
    lang: safeLang,
    role: safeRole,
    question: scrubbed,
    messages: promptFor(scrubbed, safeLang, safeRole, corpus)
  };
}

export function parseModelContent(content) {
  let text = String(content || "").trim();
  if (text.length > 4000) return null;
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  }
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value;
  } catch (_e) {
    return null;
  }
}

export function acceptParsed(parsed, ctx) {
  const lang = ctx && ctx.lang === "es" ? "es" : "en";
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (parsed.known === false) return unknownAnswer(lang);
  if (parsed.known !== true) return null;
  const corpus = ctx.corpus || { guides: [] };
  const guide = (corpus.guides || []).find((row) => row.id === parsed.guideId);
  if (!guide) return null;
  const section = (guide.sections || []).find((row) => row.id === parsed.sectionId);
  if (!section || !section.body) return null;
  if (section.revenue && !maySeeRevenue(ctx.role)) return null;
  if (mentionsFloorMap(section)) return null;
  const quotes = Array.isArray(parsed.quotes) ? parsed.quotes : null;
  if (!quotes || quotes.length < 1 || quotes.length > 4) return null;
  const body = norm(section.body[lang] || "");
  const lines = [];
  for (let i = 0; i < quotes.length; i++) {
    if (typeof quotes[i] !== "string") return null;
    const line = norm(quotes[i]);
    if (!line || line.length > 500 || body.indexOf(line) < 0) return null;
    lines.push(line);
  }
  if (!sharesTerm(ctx.question, section, lang)) return null;
  return {
    known: true,
    lang,
    guideId: guide.id,
    sectionId: section.id,
    title: section.title && section.title[lang] || "",
    guideTitle: guide.title && guide.title[lang] || "",
    text: lines.join("\n")
  };
}

function modelName(raw) {
  const name = String(raw || "").trim();
  if (!/^[A-Za-z0-9._:-]{1,64}$/.test(name)) return "gpt-4o-mini";
  if (name.indexOf("sk-") === 0) return "gpt-4o-mini";
  return name;
}

function json(status, body, cors) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

export async function handleAsk(req, opts) {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    "content-type": "application/json"
  };
  try {
    if (!req || req.method === "OPTIONS") return json(200, { ok: true }, cors);
    if (req.method !== "POST") return json(405, { error: "method" }, cors);
    const opt = opts || {};
    const key = String(opt.apiKey || "");
    if (!key) return json(503, { error: "config" }, cors);
    let raw = "";
    try {
      raw = await req.text();
    } catch (_e) {
      return json(400, { error: "body" }, cors);
    }
    if (raw.length > 2000) return json(400, { error: "body" }, cors);
    let payload = {};
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return json(400, { error: "body" }, cors);
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json(400, { error: "body" }, cors);
    const prepared = buildRequest(payload.question, payload.lang, payload.role, opt.corpus || { faq: [], guides: [] });
    if (prepared.kind === "unknown") return json(200, prepared.answer, cors);
    const fetchImpl = opt.fetchImpl;
    if (typeof fetchImpl !== "function") return json(503, { error: "config" }, cors);
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeoutMs = Number(opt.timeoutMs) > 0 ? Number(opt.timeoutMs) : 8000;
    const timer = setTimeout(() => { if (controller) controller.abort(); }, timeoutMs);
    try {
      const res = await fetchImpl(MODEL_URL, {
        method: "POST",
        signal: controller ? controller.signal : undefined,
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + key
        },
        body: JSON.stringify({
          model: modelName(opt.model),
          temperature: 0,
          max_tokens: 400,
          response_format: { type: "json_object" },
          messages: prepared.messages
        })
      });
      if (!res || !res.ok) return json(502, { error: "model" }, cors);
      const data = await res.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const accepted = acceptParsed(parseModelContent(content), {
        lang: prepared.lang,
        role: prepared.role,
        corpus: opt.corpus,
        question: prepared.question
      });
      if (!accepted) return json(422, { error: "answer" }, cors);
      return json(200, accepted, cors);
    } catch (_e) {
      return json(502, { error: "model" }, cors);
    } finally {
      clearTimeout(timer);
    }
  } catch (_e) {
    return json(500, { error: "model" }, cors);
  }
}
