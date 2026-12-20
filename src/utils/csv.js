// CSV formatter: builds CSV files that open cleanly in Excel and Google Sheets.
// - UTF-8 with a BOM, so "₱" and accented names (José Rizal) display correctly in Excel
// - CRLF line endings (the CSV standard, RFC 4180)
// - quotes around cells that contain commas, quotes or line breaks
// - protection against "CSV injection": a cell starting with = + - @ is prefixed with '
//   so a spreadsheet never runs it as a formula
// - readable dates in Philippine time and money as plain numbers you can sum

export const BOM = '\uFEFF';
const TZ = 'Asia/Manila';

/** Escapes one cell. */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Turns an array of objects into CSV text. columns: [{ key, label, format? }] */
export function toCsv(rows, columns, { bom = true } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('columns are required');
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => csvCell(c.format ? c.format(row[c.key], row) : row[c.key])).join(','));
  return (bom ? BOM : '') + [header, ...lines].join('\r\n') + '\r\n';
}

// ---- formatters used by the column lists ----

/** 2026-12-20 (Philippine date) */
export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: TZ }); // en-CA gives YYYY-MM-DD
}

/** 2026-12-20 14:05 (Philippine time, 24-hour) */
export function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  return `${fmtDate(iso)} ${time}`;
}

/** 25 -> "25.00" (a number, so the spreadsheet can add the column up) */
export const fmtMoney = (n) => (Number(n) || 0).toFixed(2);

export const fmtYesNo = (v) => (v ? 'Yes' : 'No');

/** A file name like loans-overdue-2026-12-20.csv */
export function csvFileName(...parts) {
  const slug = parts.filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-');
  return `${slug}-${fmtDate(new Date().toISOString())}.csv`;
}
