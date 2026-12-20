// Excel downloads: wide columns, bold header, peso number format, totals, and the HTTP endpoints.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { openDatabase } from '../src/db/database.js';
import { seedDatabase, SAMPLE_PASSWORDS } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { buildFines, buildLoans, reportToXlsx } from '../src/services/reportService.js';
import { cellValue, columnWidth } from '../src/utils/xlsx.js';

const read = async (buffer) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb.worksheets[0];
};

let db, server, base, cookie, token;
before(async () => {
  db = await openDatabase(':memory:');
  await seedDatabase(db);
  server = createApp({ db }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
  const res = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'emman.manalo@library.example.edu', password: SAMPLE_PASSWORDS.librarian }),
  });
  cookie = res.headers.get('set-cookie')?.split(';')[0]; // the browser sends this cookie with download links
  token = (await res.json()).token;
});
after(async () => { await new Promise((r) => server.close(r)); await db.close(); });

describe('Excel report formatting', () => {
  test('columns are wide enough for their longest text', async () => {
    const ws = await read((await reportToXlsx(await buildLoans(db))).buffer);
    const book = ws.getColumn(2); // Book titles are long
    const longest = Math.max(...(await buildLoans(db)).rows.map((r) => r.title.length));
    assert.ok(book.width >= Math.min(longest, 57), `Book column width ${book.width} should fit ${longest} characters`);
    assert.ok(ws.getColumn(1).width >= 'Loan ID'.length);
  });

  test('header is bold, coloured and frozen; money uses the peso format', async () => {
    const ws = await read((await reportToXlsx(await buildLoans(db))).buffer);
    assert.equal(ws.getCell('A1').value, 'Loan ID');
    assert.equal(ws.getCell('A1').font.bold, true);
    assert.equal(ws.getCell('A1').fill.fgColor.argb, 'FF2443A6');
    assert.equal(ws.views[0].state, 'frozen');
    assert.equal(typeof ws.getCell('L2').value, 'number'); // Fine (PHP) is a real number
    assert.match(ws.getCell('L2').numFmt, /₱/);
    assert.ok(ws.autoFilter);
  });

  test('fines sheet ends with bold total, paid and unpaid rows that add up', async () => {
    const ws = await read((await reportToXlsx(await buildFines(db))).buffer);
    const last = ws.rowCount;
    const [total, paid, unpaid] = [last - 2, last - 1, last].map((r) => ws.getRow(r));
    assert.equal(total.getCell(2).value, 'Total fines');
    assert.equal(total.getCell(2).font.bold, true);
    assert.equal(total.getCell(12).value, paid.getCell(12).value + unpaid.getCell(12).value);
  });

  test('boundary: empty values stay empty, not 0 or "undefined"', () => {
    const money = { key: 'fine', label: 'Fine', type: 'money' };
    assert.equal(cellValue({}, money), null);
    assert.equal(cellValue({ title: undefined }, { key: 'title', label: 'Title' }), '');
    assert.equal(columnWidth({ key: 'x', label: 'Rank' }, []), 10); // never narrower than a minimum
  });
});

describe('GET /api/reports/*.xlsx', () => {
  const get = (path) => fetch(`${base}${path}`, { headers: { ...(cookie ? { Cookie: cookie } : {}), ...(cookie ? {} : { Authorization: `Bearer ${token}` }) } });

  test('fines.xlsx downloads as an Excel attachment', async () => {
    const res = await get('/reports/fines.xlsx');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /spreadsheetml/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="?fines-\d{4}-\d{2}-\d{2}\.xlsx"?/);
    const ws = await read(Buffer.from(await res.arrayBuffer()));
    assert.equal(ws.name, 'Fines');
  });

  test('loans.xlsx follows the status filter and rejects a bad one', async () => {
    const ok = await get('/reports/loans.xlsx?status=overdue');
    assert.equal(ok.status, 200);
    const ws = await read(Buffer.from(await ok.arrayBuffer()));
    for (let r = 2; r <= ws.rowCount; r++) assert.equal(ws.getRow(r).getCell(10).value, 'Overdue');
    assert.equal((await get('/reports/loans.xlsx?status=lost')).status, 400);
  });

  test('anyone not logged in cannot download reports', async () => {
    const res = await fetch(`${base}/reports/most-borrowed.xlsx`);
    assert.equal(res.status, 401);
  });
});
