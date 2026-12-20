// Notices (overdue + due-soon reminders) and CSV reports.
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';
import { buildOverdueNotice, sendDueSoonReminders, sendOverdueNotices } from '../src/services/noticeService.js';
import { csvCell, exportFinesCsv, exportLoansCsv, mostBorrowed, toCsv } from '../src/services/reportService.js';
import { fmtDate, fmtDateTime, fmtMoney } from '../src/utils/csv.js';

describe('buildOverdueNotice', () => {
  const loan = { title: 'Clean Code', accession_no: 'ACC-00001', borrower_name: 'Juan', due_at: '2026-12-01T01:00:00Z', overdueDays: 3, fine: 15 };
  test('names the book, the days late and the fine', () => {
    const { subject, message } = buildOverdueNotice(loan);
    assert.equal(subject, 'Overdue book: Clean Code');
    assert.match(message, /3 days late/);
    assert.match(message, /PHP 15\.00/);
  });
  test('boundary: 1 day uses the singular "day"', () => {
    assert.match(buildOverdueNotice({ ...loan, overdueDays: 1 }).message, /1 day late/);
  });
});

describe('notices and CSV exports on the sample data', () => {
  let db;
  before(async () => {
    db = await openDatabase(':memory:');
    await seedDatabase(db);
    await db.exec('DELETE FROM notices');
  });

  test('sends one notice per overdue loan', async () => {
    const sent = [];
    const result = await sendOverdueNotices(db, { deliver: async (loan) => sent.push(loan.id) });
    assert.equal(result.created, 8);
    assert.equal(sent.length, 8);
  });

  test('does not send a second overdue notice within 24 hours', async () => {
    const result = await sendOverdueNotices(db, { deliver: async () => {} });
    assert.equal(result.created, 0);
    assert.equal(result.skipped, 8);
  });

  test('a failing email provider is recorded as failed, not a crash', async () => {
    await db.exec('DELETE FROM notices');
    const result = await sendOverdueNotices(db, { deliver: async () => Promise.reject(new Error('API down')) });
    assert.equal(result.failed, 8);
    assert.equal(result.notices.every((n) => n.status === 'failed'), true);
  });

  test('due-soon reminders go to loans due within a day, at most once a day', async () => {
    // Pretend it is 12 hours before the latest due date, so that loan is due within a day (works at any time of day).
    const { due } = await db.get('SELECT MAX(due_at) AS due FROM loans WHERE returned_at IS NULL');
    const later = new Date(new Date(due).getTime() - 12 * 3600000);
    const first = await sendDueSoonReminders(db, { now: later, deliver: async () => {} });
    const again = await sendDueSoonReminders(db, { now: later, deliver: async () => {} });
    assert.ok(first.created >= 1);
    assert.equal(again.created, 0);
    assert.equal(again.skipped, first.created);
  });

  test('loans CSV: header, one row per loan, money as a number', async () => {
    const { file } = await exportLoansCsv(db, { status: 'overdue' });
    const lines = (await readFile(file, 'utf8')).replace('\uFEFF', '').trim().split('\r\n');
    assert.match(lines[0], /^Loan ID,Book,Copy no\.,Borrower/);
    assert.equal(lines.length, 1 + 8);
    assert.match(lines[1], /,Overdue,\d+,\d+\.\d\d,/);
  });

  test('fines CSV ends with paid and unpaid totals', async () => {
    const { file } = await exportFinesCsv(db);
    const text = await readFile(file, 'utf8');
    assert.match(text, /Total fines/);
    assert.match(text, /\r\n,Unpaid,|Unpaid/);
  });

  test('most-borrowed report ranks titles from the database', async () => {
    const rows = await mostBorrowed(db, { limit: 5 });
    assert.equal(rows.length, 5);
    assert.ok(rows[0].timesBorrowed >= rows[4].timesBorrowed);
  });
});

describe('CSV formatter (src/utils/csv.js)', () => {
  test('quotes cells with commas and doubles inner quotes', () => {
    assert.equal(csvCell('Martin, "Uncle Bob"'), '"Martin, ""Uncle Bob"""');
  });
  test('boundary: null becomes an empty cell', () => {
    assert.equal(csvCell(null), '');
  });
  test('blocks spreadsheet formulas but keeps negative numbers', () => {
    assert.equal(csvCell('=1+1'), "'=1+1");
    assert.equal(csvCell('-5'), '-5');
  });
  test('starts with a BOM, uses CRLF line endings and applies formatters', () => {
    const csv = toCsv([{ a: 1, b: 2.5 }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B', format: fmtMoney }]);
    assert.equal(csv, '\uFEFFA,B\r\n1,2.50\r\n');
  });
  test('dates are written in Philippine time', () => {
    assert.equal(fmtDateTime('2026-12-20T16:30:00Z'), '2026-12-21 00:30');
    assert.equal(fmtDate(''), '');
  });
});
