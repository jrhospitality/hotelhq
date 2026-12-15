/* Golden Valley (MSPWE) does not have a generator, an AED, or a shuttle.
   Those names stay off that hotel's preventive maintenance, checklists,
   assignment, and job generator. Hampton and SpringHill keep the same names.
   Property-walk cabinets, CPR training, and Question of the Day are not matched. */
(function (root) {
  "use strict";

  var HOTEL = "MSPWE";

  function text(value) {
    return String(value == null ? "" : value).trim().toLowerCase().replace(/\s+/g, " ");
  }

  function atGoldenValley(hotel) {
    return String(hotel || "") === HOTEL;
  }

  function isRetiredPm(value) {
    var s = text(value);
    if (!s) return false;
    if (s === "aed" || s === "aeds") return true;
    if (/(^|[^a-z])aeds? log($|[^a-z])/.test(s)) return true;
    if (s.indexOf("generator load") >= 0) return true;
    if (s.indexOf("prueba de carga del generador") >= 0) return true;
    if (s.indexOf("shuttle/vehicle") >= 0) return true;
    if (s.indexOf("shuttle y veh") >= 0) return true;
    return false;
  }

  function isRetiredEquipment(row) {
    if (!row) return false;
    var type = text(row.type || row.equip_type);
    var tag = text(row.tag);
    if (type === "generator" || tag === "derived-generator") return true;
    if (type.indexOf("shuttle") >= 0 || tag.indexOf("shuttle") >= 0) return true;
    return false;
  }

  function hiddenAt(hotel, value) {
    return atGoldenValley(hotel) && isRetiredPm(value);
  }

  function hiddenEquipment(hotel, row) {
    return atGoldenValley(hotel) && isRetiredEquipment(row);
  }

  function catalogItems(items, hotel) {
    return (items || []).filter(function (item) {
      if (!item || !atGoldenValley(hotel)) return !!item;
      return !isRetiredPm(item.a) && !isRetiredPm(item.title_en);
    });
  }

  function scheduleVisible(schedule, hotel) {
    if (!schedule || schedule.active === false) return false;
    if (hiddenAt(hotel, schedule.title_en) || hiddenAt(hotel, schedule.title_es) || hiddenAt(hotel, schedule.area)) return false;
    return true;
  }

  function taskCancelled(task) {
    var status = text(task && task.status);
    return status === "cancelled" || status === "canceled";
  }

  function taskOpen(task, hotel) {
    if (!task || task.done || taskCancelled(task)) return false;
    if (hiddenAt(hotel, task.asset) || hiddenAt(hotel, task.title_en) || hiddenAt(hotel, task.title_es)) return false;
    return true;
  }

  function alertAsset(body) {
    return text(String(body || "").split(" · ")[0]);
  }

  function hiddenOverdueAlert(notification) {
    if (!notification || notification.event !== "pm_overdue") return false;
    var hotel = notification.hotel_id || notification.hotel || "";
    if (!atGoldenValley(hotel)) return false;
    var pack = notification.payload || {};
    var bodies = [];
    if (pack.en && pack.en.body) bodies.push(pack.en.body);
    if (pack.es && pack.es.body) bodies.push(pack.es.body);
    if (notification.body) bodies.push(notification.body);
    return bodies.some(function (body) { return isRetiredPm(alertAsset(body)); });
  }

  var api = {
    HOTEL: HOTEL,
    atGoldenValley: atGoldenValley,
    isRetiredPm: isRetiredPm,
    isRetiredEquipment: isRetiredEquipment,
    hiddenAt: hiddenAt,
    hiddenEquipment: hiddenEquipment,
    catalogItems: catalogItems,
    scheduleVisible: scheduleVisible,
    taskCancelled: taskCancelled,
    taskOpen: taskOpen,
    hiddenOverdueAlert: hiddenOverdueAlert
  };
  root.HHQPmAssets = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
