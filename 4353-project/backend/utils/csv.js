// Cells starting with = + - @ (or tab/CR) can run as formulas in Excel/Sheets,
// so text cells get a leading ' to force them to be treated as plain text.
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return "";
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && FORMULA_START.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(columns, rows) {
  const header = columns.map((c) => cell(c.label)).join(",");
  const lines = rows.map((r) => columns.map((c) => cell(r[c.key])).join(","));
  return [header, ...lines].join("\r\n") + "\r\n";
}

module.exports = { cell, toCsv };
