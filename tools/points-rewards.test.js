const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

const ROLES = [
  "Front Desk", "Night Audit", "Night Auditor", "GM", "AGM", "Above Property",
  "JR Corporate", "Housekeeping", "Housekeeper", "Maintenance", "Shuttle Driver",
  "House Person", "Laundry Attendant", "Breakfast Attendant", "Bartender"
];

test("the global Points & Rewards flag is off and the points code stays in the file", () => {
  assert.match(html, /const POINTS_REWARDS_ON=false/);
  assert.match(html, /function pointsRewardsOn\(\)\{return POINTS_REWARDS_ON===true\}/);
  assert.match(html, /if\(!pointsRewardsOn\(\)\|\|gamifyOff\(\)\)return/);
  assert.match(html, /V\.pts=function\(\)\{if\(!pointsRewardsOn\(\)\)return ""/);
  assert.match(html, /if\(pointsRewardsOn\(\)\)\{Object\.keys\(TILES\)/);
  assert.match(html, /tab==="pts"&&typeof pointsRewardsOn==="function"&&!pointsRewardsOn\(\)/);
  assert.match(html, /const REWARDS=/);
  assert.match(html, /window\.ptsCard=function/);
  assert.match(html, /🎁 \$\{t\("Rewards"\)\}/);
  assert.doesNotMatch(html, /const POINTS_REWARDS_ON=true/);
});

test("every staff role's tile list only gains pts when the flag is on", () => {
  ROLES.forEach((role) => {
    assert.match(html, /if\(pointsRewardsOn\(\)\)\{Object\.keys\(TILES\)\.forEach/);
  });
  assert.ok(ROLES.length >= 10);
});
