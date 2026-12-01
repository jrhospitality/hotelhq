const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const preview = require("../view-preview.js");
const hhq = require("../permissions.js");
const home = require("../home-focus.js");
const requests = require("../guest-requests.js");

const root = path.join(__dirname, "..");
const gm = { id: "mspwe-gm", name: "Avery Cole", role: "GM", hotel: "MSPWE", pin: "2101", he_code: "HE-SECRET", email: "a@example.test" };
const agm = { id: "mspwe-agm", name: "Blake Morgan", role: "AGM", hotel: "MSPWE", pin: "2102" };
const desk = { id: "mspwe-fd", name: "Jordan Lee", role: "Front Desk", hotel: "MSPWE", pin: "2110", he_employee_id: "999001" };
const house = { id: "mspwe-hk", name: "Grace Patel", role: "Housekeeping", hotel: "MSPWE", pin: "2120" };
const other = { id: "mspam-fd", name: "Kim Nguyen", role: "Front Desk", hotel: "MSPAM", pin: "3110" };
const corp = { id: "demo-corp-1", name: "Alex Rivera", role: "Above Property", hotel: null, pin: "9001", he_id: "CORP-1" };
const corpAlias = { id: "demo-corp-2", name: "Morgan Ellis", role: "JR Corporate", hotel: null, pin: "9002" };
const vale = { id: "mspwe-vale", name: "Valeria Peña Solís", preferred_name: "Vale", role: "Housekeeper", hotel: "MSPWE", pin: "2180", aliases: ["Vale Peña"] };

function keys(row) {
  return Object.keys(row || {}).sort();
}

test("only GM, AGM, and Above Property can preview, and only the people they already oversee", () => {
  preview.stop();
  assert.equal(preview.canOpen(gm), true);
  assert.equal(preview.canOpen(agm), true);
  assert.equal(preview.canOpen(corp), true);
  assert.equal(preview.canOpen(corpAlias), true);
  assert.equal(preview.canOpen({ role: "above_property" }), true);
  assert.equal(preview.canOpen(desk), false);
  assert.equal(preview.canOpen(house), false);
  assert.equal(preview.canPreview(desk, gm), false);
  assert.equal(preview.canPreview(house, desk), false);
  assert.equal(preview.canPreview(gm, desk), true);
  assert.equal(preview.canPreview(agm, house), true);
  assert.equal(preview.canPreview(gm, agm), true);
  assert.equal(preview.canPreview(gm, other), false);
  assert.equal(preview.canPreview(agm, other), false);
  assert.equal(preview.canPreview(gm, corp), false);
  assert.equal(preview.canPreview(gm, gm), false);
  assert.equal(preview.canPreview(corp, other), true);
  assert.equal(preview.canPreview(corp, desk), true);
  assert.equal(preview.canPreview(corp, corpAlias), true);
  assert.equal(preview.canPreview(corpAlias, house), true);
  assert.equal(preview.canPreview(null, desk), false);
  assert.equal(preview.canPreview(gm, { id: "x", name: "Off", role: "Front Desk", hotel: "MSPWE", active: false }), false);
});

test("a preview card is name, role, and hotel, with no PIN or Hotel Effectiveness code", () => {
  preview.stop();
  const started = preview.start(gm, desk);
  assert.equal(started.ok, true);
  assert.deepEqual(keys(started.preview), ["hotel", "id", "name", "role", "viewRole"]);
  assert.equal(started.preview.name, "Jordan Lee");
  assert.equal(started.preview.role, "Front Desk");
  assert.equal(started.preview.viewRole, "Front Desk");
  assert.equal(started.preview.hotel, "MSPWE");
  const dumped = JSON.stringify(started.preview) + JSON.stringify(preview.displayUser());
  assert.equal(dumped.includes("2110"), false);
  assert.equal(dumped.includes("999001"), false);
  assert.equal(dumped.includes("HE-SECRET"), false);
  assert.equal(dumped.includes("pin"), false);
  const shown = preview.displayUser(desk);
  assert.deepEqual(keys(shown), ["active", "hotel", "id", "name", "role", "user_id"]);
  assert.equal(shown.role, "Front Desk");
  assert.equal(shown.pin, undefined);
  const named = preview.card(vale);
  assert.equal(named.name, "Vale");
  assert.equal(JSON.stringify(named).includes("2180"), false);
  assert.equal(JSON.stringify(named).includes("Peña"), false);
  preview.stop();
  assert.equal(preview.active(), false);
  assert.equal(preview.displayUser(), null);
});

test("the previewed role is the role the page already uses, so a non-leader hides revenue", () => {
  preview.stop();
  preview.start(gm, desk);
  const fd = preview.subject();
  assert.equal(fd.viewRole, "Front Desk");
  assert.equal(home.seesRevenue(fd.role), false);
  assert.equal(hhq.can(fd.role, "revenue.see"), false);
  assert.equal(hhq.can(fd.role, "leader.viewAs"), false);
  assert.equal(home.hidesReservationHome(fd.role), false);
  assert.equal(requests.canSeeHome(fd.role), true);
  preview.stop();

  preview.start(corp, gm);
  const leader = preview.subject();
  assert.equal(leader.role, "GM");
  assert.equal(leader.viewRole, "GM");
  assert.equal(leader.hotel, "MSPWE");
  assert.equal(home.seesRevenue(leader.role), true);
  assert.equal(home.hidesReservationHome(leader.role), false);
  preview.stop();

  preview.start(gm, agm);
  const assistant = preview.subject();
  assert.equal(assistant.role, "AGM");
  assert.equal(assistant.viewRole, "AGM");
  assert.notEqual(assistant.viewRole, "GM");
  assert.equal(home.seesRevenue(assistant.role), true);
  assert.equal(hhq.can(assistant.role, "leader.viewAs"), true);
  preview.stop();

  preview.start(agm, corp);
  assert.equal(preview.active(), false);
  preview.start(corp, corpAlias);
  const corporate = preview.subject();
  assert.equal(corporate.role, "Above Property");
  assert.equal(corporate.viewRole, "Above Property");
  assert.equal(corporate.hotel, "");
  assert.equal(home.hidesReservationHome(corporate.role), true);
  assert.equal(requests.canSeeHome(corporate.role), false);
  assert.equal(home.seesRevenue(corporate.role), true);
  assert.equal(home.corporateSurface(corporate.viewRole), true);
  preview.stop();
});

test("an Above Property preview is not rendered as a GM, and a GM preview keeps the GM home", () => {
  preview.stop();
  const opened = preview.start(corp, corpAlias);
  assert.equal(opened.ok, true);
  const corporate = preview.subject();
  assert.equal(corporate.role, "Above Property");
  assert.equal(corporate.viewRole, "Above Property");
  assert.notEqual(corporate.viewRole, "GM");
  assert.equal(corporate.hotel, "");
  assert.equal(home.corporateSurface(corporate.viewRole), true);
  assert.equal(home.corporateSurface("JR Corporate"), true);
  assert.equal(home.corporateSurface("Front Desk"), false);
  assert.equal(home.corporateSurface("AGM"), false);
  preview.stop();
  preview.start(corp, gm);
  const leader = preview.subject();
  assert.equal(leader.role, "GM");
  assert.equal(leader.viewRole, "GM");
  assert.equal(leader.hotel, "MSPWE");
  assert.equal(home.corporateSurface(leader.viewRole), true);
  preview.stop();
  const wire = fs.readFileSync(path.join(root, "view-preview-wire.js"), "utf8");
  const focus = fs.readFileSync(path.join(root, "home-focus.js"), "utf8");
  assert.match(wire, /sub\.role !== "GM" && S\.role === "GM"/);
  assert.match(focus, /corporateSurface\(role\)/);
});

test("preview blocks saves, acknowledgements, punches, checklists, and approvals", () => {
  preview.stop();
  assert.equal(preview.blocks("save"), false);
  assert.equal(preview.blocksRpc("acknowledge_alert"), false);
  assert.equal(preview.allowsClick("tg('x','Daily',true)"), true);
  preview.start(gm, house);
  ["save", "acknowledge", "ack", "punch", "checklist", "approve", "write", "mutate"].forEach(function (action) {
    assert.equal(preview.blocks(action), true, action);
  });
  assert.equal(preview.blocks("navigate"), false);
  assert.equal(preview.blocks("exit"), false);
  assert.equal(preview.blocksRpc("acknowledge_hotelkey_reservation"), true);
  assert.equal(preview.blocksRpc("set_my_pin"), true);
  assert.equal(preview.blocksRpc("set_my_home_tiles"), true);
  assert.equal(preview.blocksRpc("qotd_get_freq"), false);
  assert.equal(preview.blocksRpc("staff_sign_in_directory"), false);
  assert.equal(preview.allowsClick("go('rooms')"), true);
  assert.equal(preview.allowsClick("setRole('Front Desk')"), true);
  assert.equal(preview.allowsClick("tg('drawer','Daily',true)"), false);
  assert.equal(preview.allowsClick("acknowledgeAlert('1')"), false);
  assert.equal(preview.allowsClick("OTX.clockOut()"), false);
  assert.equal(preview.allowsClick("nmApprove('row')"), false);
  const text = preview.label(preview.subject(), preview.viewer(), "en");
  assert.match(text.title, /Preview of Grace Patel's view/);
  assert.match(text.note, /still signed in as Avery Cole/);
  assert.match(text.note, /Nothing on this screen is saved/);
  assert.equal(text.exit, "Exit preview");
  const es = preview.label(preview.subject(), preview.viewer(), "es");
  assert.match(es.title, /Vista previa de Grace Patel/);
  assert.match(es.note, /Sigues en tu sesión como Avery Cole/);
  preview.stop();
});

test("the page wires the preview after permissions and blocks the write paths", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const wire = fs.readFileSync(path.join(root, "view-preview-wire.js"), "utf8");
  assert.ok(index.indexOf('src="permissions-wire.js"') < index.indexOf('src="view-preview.js"'));
  assert.ok(index.indexOf('src="view-preview.js"') < index.indexOf('src="view-preview-wire.js"'));
  const logic = fs.readFileSync(path.join(root, "view-preview.js"), "utf8");
  assert.match(index, /HHQPreview&&HHQPreview\.blocks\("save"\)/);
  assert.match(wire, /guard\(name, "checklist"\)/);
  assert.match(wire, /guard\(name, "acknowledge"\)/);
  assert.match(wire, /guard\(name, "approve"\)/);
  assert.match(wire, /"punch"/);
  assert.match(wire, /P\.blocks\("write"\)/);
  assert.match(wire, /blocksRpc/);
  assert.match(wire, /addEventListener\("click", blockEvent, true\)/);
  assert.match(wire, /stopPropagation/);
  assert.match(wire, /displayUser/);
  assert.equal(wire.includes(".pin"), false);
  assert.equal(wire.includes("he_code"), false);
  assert.match(wire, /bar\.id = "hhqPreviewBar"/);
  assert.match(wire, /exit\.id = "hhqPreviewExit"/);
  assert.match(logic, /You are still signed in as/);
  assert.match(logic, /Nothing on this screen is saved/);
  const listed = preview.candidates(corp, [gm, desk, other, corp, house, { id: "gone", name: "Gone", role: "Front Desk", hotel: "MSPWE", active: false }]);
  assert.deepEqual(listed.map(function (row) { return row.id; }), ["mspam-fd", "mspwe-gm", "mspwe-hk", "mspwe-fd"]);
  assert.deepEqual(preview.candidates(desk, [gm, house]).length, 0);
  assert.deepEqual(preview.candidates(gm, [desk, other, house, corp]).map(function (row) { return row.id; }), ["mspwe-hk", "mspwe-fd"]);
});
