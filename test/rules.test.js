// Business rules: one positive, one negative and one boundary case per function.
// `npm run test:slop` runs this same file against ai-slop/rules.js to show what the slop version gets wrong.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const R = await import(process.env.RULES_IMPL ?? '../src/services/rules.js');
const DAY = 24 * 60 * 60 * 1000;
const due = new Date('2026-12-10T09:00:00.000Z');

describe('computeDueDate', () => {
  test('adds the loan days to the borrow date', () => {
    assert.equal(R.computeDueDate('2026-12-01T09:00:00.000Z', 7).toISOString(), '2026-12-08T09:00:00.000Z');
  });
  test('rejects zero or negative loan days', () => {
    assert.throws(() => R.computeDueDate('2026-12-01', 0), /Loan days/);
  });
  test('rejects an invalid borrow date', () => {
    assert.throws(() => R.computeDueDate('not a date', 7), /Invalid date/);
  });
  test('boundary: a 1-day loan is due exactly 24 hours later', () => {
    assert.equal(R.computeDueDate(due, 1).getTime() - due.getTime(), DAY);
  });
});

describe('computeOverdueDays', () => {
  test('counts whole days late', () => {
    assert.equal(R.computeOverdueDays(due, new Date(due.getTime() + 3 * DAY)), 3);
  });
  test('returns 0 (not a negative number) when returned early', () => {
    assert.equal(R.computeOverdueDays(due, new Date(due.getTime() - 2 * DAY)), 0);
  });
  test('boundary: exactly on the due time is not late', () => {
    assert.equal(R.computeOverdueDays(due, due), 0);
  });
  test('boundary: one minute late already counts as one day', () => {
    assert.equal(R.computeOverdueDays(due, new Date(due.getTime() + 60_000)), 1);
  });
});

describe('computeFine', () => {
  test('starts at PHP 100 on the first late day', () => {
    assert.equal(R.computeFine(1), 100);
  });
  test('charges PHP 100 for every late day', () => {
    assert.equal(R.computeFine(4), 400);
  });
  test('rejects negative days', () => {
    assert.throws(() => R.computeFine(-1), /Overdue days/);
  });
  test('rejects fractional days', () => {
    assert.throws(() => R.computeFine(1.5), /Overdue days/);
  });
  test('boundary: no maximum by default (30 days = PHP 3,000)', () => {
    assert.equal(R.computeFine(30), 3000);
  });
  test('boundary: an optional cap stops the fine at that amount', () => {
    assert.equal(R.computeFine(9, { fineCap: 1000 }), 900);
    assert.equal(R.computeFine(10, { fineCap: 1000 }), 1000);
    assert.equal(R.computeFine(11, { fineCap: 1000 }), 1000);
  });
  test('boundary: 0 days late is PHP 0', () => {
    assert.equal(R.computeFine(0), 0);
  });
});

describe('getLoanStatus', () => {
  test('returned loan', () => {
    assert.equal(R.getLoanStatus({ due_at: due, returned_at: due }), 'returned');
  });
  test('overdue loan', () => {
    assert.equal(R.getLoanStatus({ due_at: due, returned_at: null }, new Date(due.getTime() + DAY)), 'overdue');
  });
  test('rejects a loan without a due date', () => {
    assert.throws(() => R.getLoanStatus({}), /due date/);
  });
  test('boundary: still active at the exact due time', () => {
    assert.equal(R.getLoanStatus({ due_at: due, returned_at: null }, due), 'active');
  });
});

describe('checkBorrowEligibility', () => {
  test('allows a student in good standing', () => {
    assert.deepEqual(R.checkBorrowEligibility({ activeLoans: 1, overdueLoans: 0, unpaidFines: 0 }), { allowed: true, reasons: [] });
  });
  test('blocks a student with an overdue book', () => {
    const r = R.checkBorrowEligibility({ activeLoans: 1, overdueLoans: 1, unpaidFines: 0 });
    assert.equal(r.allowed, false);
    assert.match(r.reasons.join(' '), /overdue/);
  });
  test('rejects missing numbers', () => {
    assert.throws(() => R.checkBorrowEligibility({ activeLoans: 1 }), /must be a number/);
  });
  test('boundary: 2 loans may borrow, 3 loans (the limit) may not', () => {
    assert.equal(R.checkBorrowEligibility({ activeLoans: 2, overdueLoans: 0, unpaidFines: 0 }).allowed, true);
    assert.equal(R.checkBorrowEligibility({ activeLoans: 3, overdueLoans: 0, unpaidFines: 0 }).allowed, false);
  });
  test('boundary: PHP 99 unpaid is allowed, PHP 100 is blocked', () => {
    assert.equal(R.checkBorrowEligibility({ activeLoans: 0, overdueLoans: 0, unpaidFines: 99 }).allowed, true);
    assert.equal(R.checkBorrowEligibility({ activeLoans: 0, overdueLoans: 0, unpaidFines: 100 }).allowed, false);
  });
});

describe('summarizeFines', () => {
  test('adds paid and unpaid fines', () => {
    const r = R.summarizeFines([{ fine: 20, finePaid: true }, { fine: 15, finePaid: false }, { fine: 0 }]);
    assert.deepEqual(r, { total: 35, paid: 20, unpaid: 15, count: 2 });
  });
  test('rejects a non-array', () => {
    assert.throws(() => R.summarizeFines(null), /array/);
  });
  test('boundary: an empty list is all zeros', () => {
    assert.deepEqual(R.summarizeFines([]), { total: 0, paid: 0, unpaid: 0, count: 0 });
  });
});

describe('rankMostBorrowed', () => {
  const loans = [
    { book_id: 1, title: 'B', author: 'x' }, { book_id: 2, title: 'A', author: 'y' },
    { book_id: 1, title: 'B', author: 'x' }, { book_id: 3, title: 'C', author: 'z' },
  ];
  test('ranks by times borrowed', () => {
    const r = R.rankMostBorrowed(loans);
    assert.equal(r[0].title, 'B');
    assert.equal(r[0].timesBorrowed, 2);
    assert.equal(r[0].rank, 1);
  });
  test('rejects a limit below 1', () => {
    assert.throws(() => R.rankMostBorrowed(loans, 0), /limit/);
  });
  test('boundary: ties are sorted by title and the limit is respected', () => {
    const r = R.rankMostBorrowed(loans, 2);
    assert.equal(r.length, 2);
    assert.equal(r[1].title, 'A');
  });
});

describe('normalizeIsbn', () => {
  test('accepts a valid ISBN-13 with dashes', () => {
    assert.equal(R.normalizeIsbn('978-0-13-235088-4'), '9780132350884');
  });
  test('accepts a valid ISBN-10 ending in X', () => {
    assert.equal(R.normalizeIsbn('0-8044-2957-X'), '080442957X');
  });
  test('rejects a wrong check digit', () => {
    assert.throws(() => R.normalizeIsbn('9780132350885'), /check digit/);
  });
  test('boundary: 12 digits is rejected', () => {
    assert.throws(() => R.normalizeIsbn('978013235088'), /10 or 13/);
  });
});
