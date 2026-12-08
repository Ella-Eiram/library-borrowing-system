// Overdue notices and CSV reports.
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';
import { buildOverdueNotice, sendOverdueNotices } from '../src/services/noticeService.js';
import { csvCell, toCsv, mostBorrowed } from '../src/services/reportService.js';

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

describe('sendOverdueNotices (with a mocked email sender)', () => {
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

  test('does not send a second notice within 24 hours', async () => {
    const result = await sendOverdueNotices(db, { deliver: async () => {} });
    assert.equal(result.created, 0);
    assert.equal(result.skipped, 8);
  });

  test('a failing email provider is recorded as failed, not a crash', async () => {
    await db.exec('DELETE FROM notices');
    const result = await sendOverdueNotices(db, { deliver: async () => Promise.reject(new Error('SMTP down')) });
    assert.equal(result.failed, 8);
    assert.equal(result.notices.every((n) => n.status === 'failed'), true);
  });

  test('most-borrowed report ranks titles from the database', async () => {
    const rows = await mostBorrowed(db, { limit: 5 });
    assert.equal(rows.length, 5);
    assert.ok(rows[0].timesBorrowed >= rows[4].timesBorrowed);
  });
});

describe('CSV export helpers', () => {
  test('quotes cells with commas and doubles inner quotes', () => {
    assert.equal(csvCell('Martin, "Uncle Bob"'), '"Martin, ""Uncle Bob"""');
  });
  test('boundary: null becomes an empty cell', () => {
    assert.equal(csvCell(null), '');
  });
  test('builds a header line and one line per row', () => {
    const csv = toCsv([{ a: 1, b: 'x' }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
    assert.equal(csv, 'A,B\n1,x\n');
  });
});
