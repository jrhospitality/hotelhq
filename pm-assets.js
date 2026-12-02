/* Golden Valley does not have a generator or an AED.
   These names stay off the Preventive Maintenance list, assignment, and
   job generator. Property-walk cabinets, CPR training, and Question of
   the Day are different screens and are not matched here. */
(function (root) {
  "use strict";

  function text(value) {
    return String(value == null ? "" : value).trim().toLowerCase().replace(/\s+/g, " ");
  }

  function isRetiredPm(value) {
    var s = text(value);
    if (!s) return false;
    if (s === "aed" || s === "aeds") return true;
    if (/(^|[^a-z])aeds? log($|[^a-z])/.test(s)) return true;
    if (s.indexOf("generator load") >= 0) return true;
    if (s.indexOf("prueba de carga del generador") >= 0) return true;
    return false;
  }

  function isRetiredEquipment(row) {
    if (!row) return false;
    var type = text(row.type || row.equip_type);
    var tag = text(row.tag);
    return type === "generator" || tag === "derived-generator";
  }

  function catalogItems(items) {
    return (items || []).filter(function (item) {
      return item && !isRetiredPm(item.a) && !isRetiredPm(item.title_en);
    });
  }

  function scheduleVisible(schedule) {
    if (!schedule || schedule.active === false) return false;
    if (isRetiredPm(schedule.title_en) || isRetiredPm(schedule.title_es) || isRetiredPm(schedule.area)) return false;
    return true;
  }

  function taskCancelled(task) {
    var status = text(task && task.status);
    return status === "cancelled" || status === "canceled";
  }

  function taskOpen(task) {
    if (!task || task.done || taskCancelled(task)) return false;
    if (isRetiredPm(task.asset) || isRetiredPm(task.title_en) || isRetiredPm(task.title_es)) return false;
    return true;
  }

  var api = {
    isRetiredPm: isRetiredPm,
    isRetiredEquipment: isRetiredEquipment,
    catalogItems: catalogItems,
    scheduleVisible: scheduleVisible,
    taskCancelled: taskCancelled,
    taskOpen: taskOpen
  };
  root.HHQPmAssets = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
