// Excel (.xlsx) writer for the report downloads. Unlike CSV (plain text), an Excel file keeps
// formatting: wide columns, a bold coloured header, peso money format, frozen header row,
// filter buttons and bold total rows. Built with the exceljs npm package.
import ExcelJS from 'exceljs';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2443A6' } };
const STRIPE_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F5F9' } };
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4E9F5' } };
const BORDER = { style: 'thin', color: { argb: 'FFD5DBE7' } };
const PESO = '"₱"#,##0.00';

/** The value one cell gets: real numbers for number and money columns, text for the rest. */
export function cellValue(row, col) {
  const raw = row[col.key];
  if (col.type === 'money' || col.type === 'number') {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  const v = col.format ? col.format(raw, row) : raw;
  return v === null || v === undefined ? '' : String(v);
}

/** Column width from the longest text in it (Excel width ≈ number of characters). */
export function columnWidth(col, rows) {
  const lengths = rows.map((r) => {
    const v = cellValue(r, col);
    if (v === null || v === '') return 0;
    return col.type === 'money' ? `₱${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`.length : String(v).length;
  });
  return Math.min(Math.max(col.label.length, ...lengths, 6) + 4, 62);
}

/**
 * Builds the workbook and returns it as a Buffer.
 * rows: data objects; a row with `total: true` is styled as a bold total row; `{}` is a blank row.
 * columns: [{ key, label, type?: 'money' | 'number' | 'text', format?(value, row) }]
 */
export async function toXlsx({ sheetName = 'Report', rows, columns }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'University Library';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }], // header stays visible while scrolling
    properties: { defaultRowHeight: 20 },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  ws.columns = columns.map((c) => ({ key: c.key, width: columnWidth(c, rows) }));

  const header = ws.addRow(columns.map((c) => c.label));
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
  });

  let dataIndex = 0;
  for (const row of rows) {
    const blank = Object.keys(row).length === 0;
    const r = ws.addRow(blank ? [] : columns.map((c) => cellValue(row, c)));
    if (blank) continue;
    r.height = 20;
    const striped = !row.total && dataIndex++ % 2 === 1;
    columns.forEach((c, i) => {
      const cell = r.getCell(i + 1);
      cell.alignment = { vertical: 'middle', horizontal: c.type === 'money' || c.type === 'number' ? 'right' : 'left', indent: 1 };
      if (c.type === 'money') cell.numFmt = PESO;
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      if (row.total) { cell.font = { bold: true }; cell.fill = TOTAL_FILL; } else if (striped) cell.fill = STRIPE_FILL;
    });
  }

  // Filter buttons on the header, only over the data rows (not the totals).
  const dataRows = rows.filter((r) => !r.total && Object.keys(r).length).length;
  if (dataRows) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + dataRows, column: columns.length } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** library-report-2026-12-21.xlsx */
export const xlsxFileName = (csvName) => csvName.replace(/\.csv$/, '.xlsx');
