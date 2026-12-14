const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const photos = require("../photos-live.js");
const rpm = require("../room-pm.js");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const roomPm = fs.readFileSync(path.join(root, "room-pm.js"), "utf8");

function fresh() {
  photos.reset();
  return photos;
}

test("the storage path is hotel/entity/id/timestamp-filename on the portal-photos bucket", () => {
  const p = fresh();
  assert.equal(p.BUCKET, "portal-photos");
  assert.equal(p.storagePath("MSPWE", "work_order", "42", "after shot.jpg", 1700000000000), "MSPWE/work_order/42/1700000000000-after_shot.jpg");
  assert.equal(p.storagePath("MSPWE", "pm_task", "99", "evil/../x.png", 1), "MSPWE/pm_task/99/1-x.png");
  assert.match(p.safeName("Room 224 after!.JPG"), /Room_224_after_\.JPG/);
});

test("the file input accepts images and uses capture only on a phone", () => {
  const p = fresh();
  p.setMobile(false);
  assert.equal(p.captureAttr(), "");
  const desk = p.slotHtml({ entity: "work_order", entityId: "10", step: "after", required: true });
  assert.match(desk, /type="file"/);
  assert.match(desk, /accept="image\/\*"/);
  assert.doesNotMatch(desk, /capture="environment"/);
  assert.match(desk, /class="photo-pick"/);
  assert.match(desk, /Choose a photo/);
  p.setMobile(true);
  assert.equal(p.captureAttr(), ' capture="environment"');
  const phone = p.slotHtml({ entity: "work_order", entityId: "10", step: "after" });
  assert.match(phone, /type="file"/);
  assert.match(phone, /accept="image\/\*"/);
  assert.match(phone, /capture="environment"/);
  assert.match(phone, /Take a photo or choose one/);
});

test("closing a work order stays blocked until an after photo is on file", () => {
  const p = fresh();
  const wo = { id: 7, sb_id: 7, room: "204", photo: "data:image/jpeg;base64,before" };
  assert.equal(p.canCloseWorkOrder(wo), false);
  p.markNeeded("work_order", 7, "after");
  const htmlSlot = p.woAfterHtml(wo);
  assert.match(htmlSlot, /hhq-photo-proof/);
  assert.match(htmlSlot, /hhq-photo-err/);
  assert.match(htmlSlot, /Add an after photo to close this work order/);
  p.setPhotos([{ id: 1, entity_type: "work_order", entity_id: "7", step: "before", url: "https://example/before" }]);
  assert.equal(p.canCloseWorkOrder(wo), false);
  p.setPhotos([{ id: 2, entity_type: "work_order", entity_id: "7", step: "after", url: "https://example/after" }]);
  assert.equal(p.canCloseWorkOrder(wo), true);
  assert.equal(p.countHave("work_order", 7, "after"), 1);
});

test("PM completion stays blocked until an after photo is on file", () => {
  const p = fresh();
  const task = { id: "t1", sb_id: "t1", room: "331" };
  assert.equal(p.canCompletePm(task), false);
  p.markNeeded("pm_task", "t1", "after");
  const slot = p.pmAfterHtml(task);
  assert.match(slot, /Add a photo to mark this PM done/);
  assert.match(slot, /type="file"/);
  p.setPhotos([{ id: 3, entity_type: "pm_task", entity_id: "t1", step: "after", url: "https://example/pm" }]);
  assert.equal(p.canCompletePm(task), true);
});

test("upload failures are reported in English and Spanish", () => {
  const p = fresh();
  assert.equal(p.errorText("upload", "en"), "The photo did not upload. Try again.");
  assert.equal(p.errorText("upload", "es"), "La foto no se subió. Inténtalo de nuevo.");
  assert.equal(p.errorText("permission", "en"), "You do not have permission to save this photo.");
  assert.equal(p.errorText("permission", "es"), "No tienes permiso para guardar esta foto.");
  assert.equal(p.errorText("type", "es"), "Elige una foto (JPEG, PNG o similar).");
  assert.equal(p.errorText("size", "en"), "That photo is too large (max 10 MB).");
  assert.equal(p.errorText("record", "es"), "La foto se subió, pero no quedó registrada. Inténtalo de nuevo.");
  assert.equal(p.errorText("wo_after", "en"), "Add an after photo to close this work order.");
  assert.equal(p.errorText("pm_after", "es"), "Agrega una foto para marcar este PM como listo.");
  assert.equal(p.classifyError({ status: 403, message: "new row violates row-level security policy" }), "permission");
  assert.equal(p.validateFile({ type: "application/pdf", name: "x.pdf", size: 10 }), "type");
  assert.equal(p.validateFile({ type: "image/jpeg", name: "x.jpg", size: p.MAX_BYTES + 1 }), "size");
  assert.equal(p.validateFile({ type: "image/jpeg", name: "x.jpg", size: 1200 }), "");
});

test("a live upload writes the photos row with the entity and after step", async () => {
  const p = fresh();
  const inserted = [];
  const uploaded = [];
  global.useRemote = () => true;
  global.sbSession = { user: { id: "11111111-1111-1111-1111-111111111111" } };
  global.S = { hotel: "MSPWE" };
  global.sb = {
    storage: {
      from(bucket) {
        assert.equal(bucket, "portal-photos");
        return {
          upload(path, file, opts) {
            uploaded.push({ path, type: opts.contentType });
            return Promise.resolve({ data: { path }, error: null });
          },
          createSignedUrl(path) {
            return Promise.resolve({ data: { signedUrl: "https://signed/" + path }, error: null });
          }
        };
      }
    },
    from(table) {
      assert.equal(table, "photos");
      return {
        insert(body) {
          inserted.push(body);
          return {
            select() {
              return {
                single() {
                  return Promise.resolve({ data: Object.assign({ id: 9 }, body), error: null });
                }
              };
            }
          };
        }
      };
    }
  };
  const res = await p.upload(
    { type: "image/jpeg", name: "after.jpg", size: 2000 },
    { entity: "work_order", entityId: "55", step: "after", hotel: "MSPWE", room: "224", now: 1700000000000, captureSource: "library" }
  );
  assert.equal(res.ok, true);
  assert.equal(uploaded[0].path, "MSPWE/work_order/55/1700000000000-after.jpg");
  assert.equal(inserted[0].entity_type, "work_order");
  assert.equal(inserted[0].entity_id, "55");
  assert.equal(inserted[0].step, "after");
  assert.equal(inserted[0].hotel_id, "MSPWE");
  assert.equal(inserted[0].department, "maintenance");
  assert.equal(inserted[0].capture_source, "library");
  assert.equal(inserted[0].storage_path, uploaded[0].path);
  assert.equal(inserted[0].uploaded_by, "11111111-1111-1111-1111-111111111111");
  assert.equal(p.canCloseWorkOrder({ id: 55, sb_id: "55" }), true);
  delete global.sb;
  delete global.useRemote;
  delete global.sbSession;
  delete global.S;
});

test("the work-order and PM screens show the picker and still require a photo to close", () => {
  assert.match(html, /src="photos-live.js"/);
  assert.ok(html.indexOf('src="photos-live.js"') < html.indexOf('src="room-pm.js"'));
  assert.match(html, /HHQPhotos\.woAfterHtml\(w\)/);
  assert.match(html, /HHQPhotos\.canCloseWorkOrder\(w\)/);
  assert.match(html, /woSet\(\$\{i\}/);
  assert.doesNotMatch(html, /v==="Done"&&!w\.photo&&!photosFor/);
  assert.match(html, /async function finishPm/);
  assert.match(html, /HHQPhotos\.canCompletePm/);
  assert.match(html, /HHQPhotos\.pmAfterHtml/);
  assert.match(html, /id="pmFinishErr"/);
  assert.match(html, /HHQPhotos\.loadForHotel\(h\)/);
  // New work-order and inspection pickers no longer hard-code camera-only.
  const field = html.match(/function photoField\(\)\{return `[^`]+`\}/)[0];
  assert.match(field, /accept="image\/\*"/);
  assert.match(field, /HHQPhotos\.captureAttr\(\)/);
  assert.doesNotMatch(field, /capture="environment"/);
  const insp = html.match(/onchange="pvInsp\(this\)"[^`]*/);
  // The inspection input should use captureAttr, not a hard-coded capture.
  assert.match(html, /onchange="pvInsp\(this\)"/);
  assert.match(html, /pvInsp\(this\)">/);
  assert.match(html, /accept="image\/\*"\$\{typeof HHQPhotos!=="undefined"\?HHQPhotos\.captureAttr\(\):""\} onchange="pvInsp\(this\)"/);
  assert.match(roomPm, /HHQPhotos\.canCompletePm/);
  assert.match(roomPm, /HHQPhotos\.pmAfterHtml/);
  assert.match(roomPm, /HHQPhotos\.markNeeded\("pm_task"/);
});

test("room PM rows include the after-photo picker and complete() does not skip the gate", () => {
  const p = fresh();
  global.HHQPhotos = p;
  const card = rpm.cardHtml({
    asOf: "2026-11-30",
    rooms: ["201", "202"],
    programs: [{ id: "guestrooms", title_en: "Guestrooms", title_es: "Habitaciones", done: 0 }],
    staff: [{ id: "mt", name: "Maintenance Example", active: true }],
    tasks: []
  }, "en");
  // cardHtml is the program card, may not include task rows if plan generates them...
  // Build a row through the module by planning first.
  const plan = rpm.planHotel({
    asOf: "2026-11-30",
    rooms: ["201", "202"],
    programs: [{ id: "guestrooms", title_en: "Guestrooms", title_es: "Habitaciones", done: 0 }],
    staff: [{ id: "mt", name: "Maintenance Example", active: true }],
    tasks: []
  });
  assert.ok(plan);
  assert.match(roomPm, /photo = t\.done \? "" : \(root\.HHQPhotos && HHQPhotos\.pmAfterHtml/);
  assert.match(roomPm, /if \(on && root\.HHQPhotos && HHQPhotos\.canCompletePm && !HHQPhotos\.canCompletePm\(task\)\)/);
  delete global.HHQPhotos;
});

test("the photo gate is not weakened in the client", () => {
  const p = fresh();
  p.setRequirements([{ entity_type: "work_order", step: "after", mode: "required", min_photos: 1, active: true, hotel_id: "MSPWE" }]);
  assert.equal(p.minRequired("work_order", "after", "MSPWE"), 1);
  assert.equal(p.hasRequired("work_order", "1", "after", "MSPWE"), false);
  // Optional before photos do not satisfy the after gate.
  p.setPhotos([{ entity_type: "work_order", entity_id: "1", step: "before", url: "x" }]);
  assert.equal(p.hasRequired("work_order", "1", "after", "MSPWE"), false);
  p.setActorRole("Maintenance");
  assert.equal(p.canCloseWorkOrder({ id: "1", sb_id: "1" }), false);
});

test("GM and Above Property can close a work order without a photo", () => {
  const p = fresh();
  p.setRequirements([{ entity_type: "work_order", step: "after", mode: "required", min_photos: 1, active: true, hotel_id: "MSPWE" }]);
  global.S = { hotel: "MSPWE" };
  const wo = { id: 7, sb_id: 7, room: "204" };
  const exempt = {
    GM: true,
    gm: true,
    "Above Property": true,
    "JR Corporate": true,
    above_property: true,
    corporate: true,
    AGM: false,
    agm: false,
    Maintenance: false,
    maintenance: false,
    "Front Desk": false,
    front_desk: false,
    Housekeeping: false,
    Housekeeper: false,
    "House Person": false
  };
  Object.keys(exempt).forEach((role) => {
    p.setActorRole(role);
    assert.equal(p.photoCloseExempt(), exempt[role], role);
    assert.equal(p.canCloseWorkOrder(wo), exempt[role], role);
  });
  p.setActorRole("GM");
  const gm = p.woAfterHtml(wo);
  assert.match(gm, /Photo \(optional\)/);
  assert.match(gm, /data-optional="1"/);
  assert.match(gm, /class="photo-pick"/);
  assert.doesNotMatch(gm, /Photo required/);
  assert.doesNotMatch(gm, /Add an after photo to close this work order/);
  p.setActorRole("Above Property");
  assert.match(p.woAfterHtml(wo), /Photo \(optional\)/);
  p.setActorRole("Maintenance");
  const mt = p.woAfterHtml(wo);
  assert.match(mt, /Photo required/);
  assert.doesNotMatch(mt, /Photo \(optional\)/);
  assert.doesNotMatch(mt, /data-optional="1"/);
  p.setMobile(true);
  assert.match(p.woAfterHtml(wo), /Photo required/);
  assert.match(p.woAfterHtml(wo), /Take a photo or choose one/);
  global.LANG = "es";
  p.setActorRole("GM");
  assert.match(p.woAfterHtml(wo), /Foto \(opcional\)/);
  assert.doesNotMatch(p.woAfterHtml(wo), /Foto requerida/);
  p.setActorRole("Front Desk");
  assert.match(p.woAfterHtml(wo), /Foto requerida/);
  assert.doesNotMatch(p.woAfterHtml(wo), /Foto \(opcional\)/);
  p.setPhotos([{ id: 2, entity_type: "work_order", entity_id: "7", step: "after", url: "https://example/after" }]);
  p.setActorRole("Maintenance");
  assert.equal(p.canCloseWorkOrder(wo), true);
  delete global.LANG;
  p.setActorRole("GM");
  const task = { id: "t1", sb_id: "t1", room: "331" };
  assert.equal(p.canCompletePm(task), false);
  assert.match(p.pmAfterHtml(task), /Photo required/);
  assert.doesNotMatch(p.pmAfterHtml(task), /data-optional="1"/);
  delete global.S;
});

test("a view-as preview follows the previewed role", () => {
  delete global.LANG;
  const p = fresh();
  p.setRequirements([{ entity_type: "work_order", step: "after", mode: "required", min_photos: 1, active: true, hotel_id: "MSPWE" }]);
  global.S = { hotel: "MSPWE", role: "GM" };
  const wo = { id: 3, sb_id: 3, room: "118" };
  const preview = {
    on: true,
    role: "Maintenance"
  };
  global.authRole = () => "Above Property";
  global.HHQPreview = {
    active: () => preview.on,
    subject: () => ({ role: preview.role, id: "view-as" })
  };
  assert.equal(p.actingRole(), "Maintenance");
  assert.equal(p.canCloseWorkOrder(wo), false);
  assert.match(p.woAfterHtml(wo), /Photo required/);
  preview.role = "GM";
  assert.equal(p.canCloseWorkOrder(wo), true);
  assert.match(p.woAfterHtml(wo), /Photo \(optional\)/);
  preview.role = "AGM";
  assert.equal(p.canCloseWorkOrder(wo), false);
  preview.on = false;
  assert.equal(p.actingRole(), "Above Property");
  assert.equal(p.canCloseWorkOrder(wo), true);
  global.authRole = () => "AGM";
  assert.equal(p.canCloseWorkOrder(wo), false);
  assert.match(p.woAfterHtml(wo), /Photo required/);
  global.authRole = () => "GM";
  assert.equal(p.canCloseWorkOrder(wo), true);
  delete global.authRole;
  delete global.HHQPreview;
  delete global.S;
});

test("the database gate exempts gm and above_property and still checks everyone else", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261214_wo_close_photo_exempt_gm.sql"), "utf8");
  assert.match(sql, /create or replace function private\.trg_photo_gate\(\)/i);
  assert.match(sql, /private\.my_role\(\)/);
  assert.match(sql, /role_name is distinct from 'gm'/);
  assert.match(sql, /role_name is distinct from 'above_property'/);
  assert.match(sql, /lower\(btrim\(coalesce\(new\.status, ''\)\)\) in \('closed', 'done', 'completed'\)/);
  assert.match(sql, /require_photos\(new\.hotel_id, 'work_order', 'after', new\.id::text\)/);
  assert.match(sql, /coalesce\(array_length\(new\.photo_paths, 1\), 0\) = 0/);
  assert.match(sql, /when 'pm_tasks'/);
  assert.match(sql, /when 'room_turns'/);
  assert.match(sql, /when 'checklist_runs'/);
  assert.match(sql, /when 'bar_cash_drops'/);
  assert.match(sql, /when 'purchase_orders'/);
  assert.match(sql, /when 'lost_found_items'/);
  assert.match(sql, /when 'incident_reports'/);
  assert.match(sql, /pm_task', 'after'/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
  assert.doesNotMatch(sql, /drop trigger/i);
  assert.doesNotMatch(sql, /truncate/i);
  assert.match(html, /\.photo-pick\{[^}]*min-height:48px/);
  assert.match(html, /"Photo \(optional\)":"Foto \(opcional\)"/);
  assert.match(html, /HHQPhotos\.canCloseWorkOrder\(w\)/);
});
