const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const dl = require("../daily-labor.js");
const rpm = require("../room-pm.js");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("labor plan default and schedule helpers start the week on Saturday", () => {
  assert.match(html, /wkStart:6/);
  assert.match(html, /wkStart\|\|6/);
  assert.match(html, /catch\(e\)\{return 6\}/);
  assert.match(html, /Labor week starts Saturday/);
  assert.match(html, /function mondayOfDate\(date\)\{const d=new Date\(date\+"T12:00:00"\);d\.setDate\(d\.getDate\(\)-\(\(d\.getDay\(\)\+1\)%7\)\);return ymd\(d\)\}/);
  assert.match(html, /function mondayOf\(off\)\{const n=new Date\(\);n\.setHours\(12,0,0,0\);n\.setDate\(n\.getDate\(\)-\(\(n\.getDay\(\)\+1\)%7\)\+7\*\(off\|\|0\)\);return n\}/);
  assert.match(html, /const mon=d=>\{const x=new Date\(d\);x\.setHours\(0,0,0,0\);x\.setDate\(x\.getDate\(\)-\(\(x\.getDay\(\)\+1\)%7\)\);return x\}/);
  assert.match(html, /const monOf=s=>\{const d=dt\(s\);d\.setDate\(d\.getDate\(\)-\(\(d\.getDay\(\)\+1\)%7\)\);return iso\(d\)\},di=s=>\(dt\(s\)\.getDay\(\)\+1\)%7;/);
  assert.match(html, /const di=\(new Date\(\)\.getDay\(\)\+1\)%7/);
  assert.match(html, /const fri=ymd\(weekDates\(0\)\[6\]\), sun=ymd\(weekDates\(0\)\[1\]\), thu=ymd\(weekDates\(0\)\[5\]\);/);
  assert.match(html, /days:\[0,0,1,1,1,1,1\]/);
  assert.match(html, /Sat\.\.Fri plan hours/);
});

test("labor day labels and seed patterns follow Saturday through Friday", () => {
  const dn = '[["Sat","Sáb"],["Sun","Dom"],["Mon","Lun"],["Tue","Mar"],["Wed","Mié"],["Thu","Jue"],["Fri","Vie"]]';
  assert.equal((html.split('DN=' + dn).length - 1) + (html.split('const DN=' + dn).length - 1) > 0, true);
  assert.equal(html.split(dn).length - 1, 3);
  assert.match(html, /const DOWLAB=\["Sat","Sun","Mon","Tue","Wed","Thu","Fri"\];/);
  assert.match(html, /"Front Desk":\{days:\[0,2,3,4,5,6\],a:"07:00",b:"15:00",over:\{4:\["06:00","16:00"\]\}\}/);
  assert.match(html, /"Housekeeping":\{days:\[2,3,4,5,6\],a:"07:00",b:"15:00"\}/);
  assert.match(html, /"Breakfast Attendant":\{days:\[0,2,3,4,5,6\],a:"05:30",b:"13:30",over:\{6:\["05:00","14:00"\]\}\}/);
  assert.match(html, /\[\[6,"Sat–Fri \(HE\)","Sáb–Vie \(HE\)"\],\[1,"Mon–Sun","Lun–Dom"\],\[5,"Fri–Thu \(payroll\)","Vie–Jue \(nómina\)"\]\]/);
});

test("unrelated checklist and PM weeks stay Monday-based", () => {
  assert.match(html, /function pk\(t,o=0\)\{[\s\S]*n\.getDate\(\)-\(\(n\.getDay\(\)\+6\)%7\)\+7\*o/);
  assert.equal(rpm.mondayOf("2026-11-25"), "2026-11-23");
  assert.equal(rpm.mondayOf("2026-11-30"), "2026-11-30");
  assert.equal(dl.laborWeekStart("2026-11-30"), "2026-11-28");
  assert.notEqual(dl.laborWeekStart("2026-11-25"), rpm.mondayOf("2026-11-25"));
});
