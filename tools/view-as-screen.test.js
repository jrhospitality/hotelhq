const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const previewSrc = fs.readFileSync(path.join(root, "view-preview.js"), "utf8");
const wireSrc = fs.readFileSync(path.join(root, "view-preview-wire.js"), "utf8");

require("../permissions.js");
require("../home-focus.js");
const screen = require("../role-screen.js");
const preview = require("../view-preview.js");

function grab(source, name) {
  const match = source.match(new RegExp("(?:const|let|var) " + name + "=([\\s\\S]*?);"));
  if (!match) throw new Error("missing " + name);
  return vm.runInNewContext("(" + match[1] + ")");
}

const NAV = grab(html, "NAV");
const TILES = grab(html, "TILES");
const ROLES = html.match(/ROLES=(\[[^\]]+\])/);
const POSITIONS = vm.runInNewContext(ROLES[1]).concat(["AGM", "Above Property", "JR Corporate"]);
const RSEC = vm.runInNewContext(html.match(/const RSEC=(\[[\s\S]*?\]);/)[1]);
const SECTIONS = RSEC.map((row) => row[2]);
POSITIONS.filter((role) => role !== "AGM" && role !== "Above Property" && role !== "JR Corporate").forEach((role) => {
  TILES[role] = TILES[role] || [];
  if (!TILES[role].includes("brief") && !["Shuttle Driver", "House Person", "Laundry Attendant"].includes(role)) {
    TILES[role].push("brief");
  }
});

function login(role, hotel) {
  return screen.loginScreen(role, {
    hotel: hotel,
    nav: NAV,
    tiles: TILES,
    sections: SECTIONS,
    shuttleHotels: ["MSPAM", "MSPMS"]
  });
}

const gm = { id: "mspwe-gm", name: "Avery Cole", role: "GM", hotel: "MSPWE" };

test("view-as uses the sign-in screen, not a second nav or role list", () => {
  assert.equal(previewSrc.includes("LEADERS"), false);
  assert.equal(previewSrc.includes("const NAV"), false);
  assert.match(previewSrc, /HHQ\.can\(role, "leader\.viewAs"\)/);
  assert.match(previewSrc, /loginScreen/);
  assert.match(wireSrc, /HHQScreen\.surface/);
  assert.match(wireSrc, /Viewing as /);
  assert.match(wireSrc, /hhqPreviewExit/);
  assert.match(html, /HHQScreen\.nav\(role, ?NAV, ?hhqScreenOpts\(\)\)/);
  assert.match(html, /HHQScreen\.tiles\(role, ?TILES, ?hhqScreenOpts\(\)\)/);
  assert.match(html, /HHQScreen\.sideNav\(navFor\(S\.role\), ?tilesFor\(S\.role\), ?sections\)/);
  assert.match(html, /HHQPreview\.viewPosition\(r\)/);
  assert.match(html, /HHQ\.can\(r, ?"checklists\.all"\)/);
  assert.ok(html.indexOf('src="role-screen.js"') < html.indexOf('src="view-preview.js"'));
  assert.ok(html.indexOf('src="permissions.js"') < html.indexOf('src="role-screen.js"'));
});

test("view-as nav and home match a real sign-in for every position", () => {
  ["MSPWE", "MSPAM"].forEach((hotel) => {
    POSITIONS.forEach((role) => {
      preview.stop();
      const real = login(role, hotel);
      const opened = preview.startPosition(gm, role, hotel);
      if (role === "GM") {
        assert.equal(opened.ok, false);
        return;
      }
      assert.equal(opened.ok, true, role);
      const viewed = preview.screenFor(preview.subject().role, {
        hotel: hotel,
        nav: NAV,
        tiles: TILES,
        sections: SECTIONS,
        shuttleHotels: ["MSPAM", "MSPMS"]
      });
      assert.deepEqual(viewed.nav, real.nav, role + " nav " + hotel);
      assert.deepEqual(viewed.tiles, real.tiles, role + " tiles " + hotel);
      assert.deepEqual(viewed.side, real.side, role + " side " + hotel);
      assert.deepEqual(viewed.home, real.home, role + " home " + hotel);
      assert.equal(viewed.side.join("|"), real.side.join("|"));
    });
  });
});

test("Front Desk, Housekeeping, and Maintenance lose leader screens in view-as and in a real sign-in", () => {
  ["Front Desk", "Housekeeping", "Maintenance"].forEach((role) => {
    preview.stop();
    const real = login(role, "MSPWE");
    preview.startPosition(gm, role, "MSPWE");
    const viewed = preview.screenFor(null, {
      hotel: "MSPWE",
      nav: NAV,
      tiles: TILES,
      sections: SECTIONS,
      shuttleHotels: ["MSPAM", "MSPMS"]
    });
    assert.deepEqual(viewed, real, role);
    assert.equal(viewed.home.allChecklists, false, role);
    assert.equal(viewed.home.ownChecklist, true, role);
    assert.equal(viewed.home.adr, false, role);
    assert.equal(viewed.home.mtdYtd, false, role);
    assert.equal(viewed.home.revenue, false, role);
    assert.equal(viewed.nav.includes("check"), false, role);
    assert.equal(viewed.tiles.includes("check"), false, role);
    assert.equal(viewed.side.includes("check"), false, role);
    assert.equal(viewed.side.includes("gmc"), false, role);
    assert.equal(viewed.today ? false : viewed.home.today.includes("ADR"), false, role);
    assert.equal(preview.label(preview.subject(), preview.viewer(), "en").banner, "Viewing as " + role + " - Exit");
  });
  const ids = (list) => Array.from(list);
  assert.deepEqual(ids(login("Front Desk", "MSPWE").nav), ["home", "my", "rooms", "notes"]);
  assert.deepEqual(ids(login("Housekeeping", "MSPWE").nav), ["home", "sched", "myrooms", "rooms", "insp", "esc"]);
  assert.deepEqual(ids(login("Maintenance", "MSPWE").nav), ["home", "sched", "my", "wo", "pm", "equip", "pmsch"]);

  const hkHub = screen.nav("Housekeeping", { Housekeeping: ["home", "check", "ckhub"] }, {
    hotel: "MSPWE",
    authRole: "Housekeeping",
    shuttleHotels: ["MSPAM", "MSPMS"]
  });
  assert.deepEqual(Array.from(hkHub), ["home"]);
  const gmHub = screen.nav("GM", { GM: ["home", "check", "ckhub"] }, {
    hotel: "MSPWE",
    authRole: "GM",
    shuttleHotels: ["MSPAM", "MSPMS"]
  });
  assert.deepEqual(Array.from(gmHub), ["home", "check", "ckhub"]);

  const overlay = screen.tiles("Front Desk", TILES, {
    hotel: "MSPWE",
    authRole: "GM",
    shuttleHotels: ["MSPAM", "MSPMS"]
  });
  assert.equal(overlay.includes("check"), true);
  assert.equal(login("Front Desk", "MSPWE").tiles.includes("check"), false);

  const leader = login("GM", "MSPWE");
  assert.equal(leader.home.allChecklists, true);
  assert.equal(leader.home.adr, true);
  assert.equal(leader.home.mtdYtd, true);
  assert.equal(leader.home.ownChecklist, false);
  const agm = login("AGM", "MSPWE");
  assert.equal(agm.home.screenRole, "GM");
  assert.equal(agm.home.adr, true);
  assert.equal(agm.home.allChecklists, true);
  assert.deepEqual(agm.nav, leader.nav);
  const corp = login("Above Property", "MSPWE");
  assert.equal(corp.home.portfolio, true);
  assert.equal(corp.home.screenRole, "GM");
  assert.equal(corp.home.revenue, true);
  assert.equal(corp.home.mtdYtd, true);
  preview.stop();
});
