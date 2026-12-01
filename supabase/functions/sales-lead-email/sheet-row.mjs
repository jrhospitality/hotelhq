// Row shape for the sales-leads Google Sheet, tab Leads, columns A–Q.
// No credentials, staff addresses, or guest data belong in this file.

export const SHEET_ID = "1qrSrdGd5ZaLIE0aA7ssC3yeQIgQaibqsgSaN87gHWuc";
export const SHEET_TAB = "Leads";
export const SHEET_HOTEL = "MSPWE";

export const SHEET_HEADERS = [
  "Lead ID",
  "Submitted (CT)",
  "Hotel",
  "Contact First",
  "Contact Last",
  "Phone",
  "Email",
  "Needs",
  "Needs (Other)",
  "Group Start",
  "Group End",
  "Notes",
  "Entered By",
  "Status",
  "Email Status",
  "Responded",
  "Responded On"
];

export function sheetHotel(hotel) {
  return String(hotel == null ? "" : hotel).replace(/\s+/g, " ").trim() === SHEET_HOTEL;
}

export function submittedCt(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  }).formatToParts(date);
  const pick = (type) => {
    const part = parts.find((item) => item.type === type);
    return part ? part.value : "";
  };
  const hour = String(Number(pick("hour")));
  const period = pick("dayPeriod").toUpperCase();
  return `${pick("year")}-${pick("month")}-${pick("day")} ${hour}:${pick("minute")} ${period} CT`;
}

function cellText(value) {
  if (value == null) return "";
  return String(value);
}

export function leadSheetValues(lead, emailStatus) {
  const needs = Array.isArray(lead.needs) ? lead.needs.map((item) => String(item)) : [];
  const responded = !!lead.responded_at;
  const row = [
    Number(lead.id),
    submittedCt(lead.created_at),
    cellText(lead.hotel).trim(),
    cellText(lead.contact_first),
    cellText(lead.contact_last),
    cellText(lead.contact_phone),
    cellText(lead.contact_email),
    needs.join(", "),
    cellText(lead.needs_other),
    cellText(lead.group_start),
    cellText(lead.group_end),
    cellText(lead.notes),
    cellText(lead.created_by_name),
    cellText(lead.status || "New"),
    cellText(emailStatus),
    responded,
    responded ? submittedCt(lead.responded_at) : ""
  ];
  if (row.length !== SHEET_HEADERS.length) {
    throw new Error("sheet_width");
  }
  return row;
}

export function sheetHasLead(column, id) {
  const want = String(id == null ? "" : id).trim();
  if (!want) return false;
  return (column || []).some((cell) => String(cell == null ? "" : cell).trim() === want);
}

function valuesUrl(range) {
  return `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(range)}`;
}

export function sheetReadUrl() {
  return valuesUrl(`${SHEET_TAB}!A:A`);
}

export function sheetAppendUrl() {
  return `${valuesUrl(`${SHEET_TAB}!A:Q`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
}
