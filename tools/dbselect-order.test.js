const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("capped dbSelect reads can ask for newest rows first", () => {
  assert.match(html, /if\(opts\.order\)q=q\.order\(opts\.order,\{ascending:false\}\);/);
});

test("work orders and PM tasks load newest first so open rows are not cut by the cap", () => {
  assert.match(html, /dbSelect\("work_orders",\{eq:\{hotel_id:h\},order:"id"\}\)/);
  assert.match(html, /dbSelect\("pm_tasks",\{eq:\{hotel_id:h\},limit:5000,order:"id"\}\)/);
});
