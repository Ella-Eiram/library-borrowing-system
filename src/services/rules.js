// Pure business rules of the library. No database, no network: easy to unit test.
// [Topic: JavaScript fundamentals] constants, operators, conditionals, loops, arrays, objects.
// [Topic: Functions and methods] parameters, return values, arrow functions, array/object methods.

export const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_POLICY = Object.freeze({
  loanDays: 7, // a book may be kept for 7 days
  finePerDay: 100, // PHP 100 for every day (or part of a day) late: 1 day = 100, 2 days = 200, ...
  fineCap: 0, // 0 = no maximum; set a number (for example 1000) to cap the fine for one loan
  maxActiveLoans: 3, // a student may hold up to 3 books at once
  blockFineThreshold: 100, // unpaid fines of PHP 100 or more block new borrowing
});

/** Turns a Date, ISO string or timestamp into a new Date, or throws if it is not a real date. */
export function toDate(value) {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (value === null || value === undefined || Number.isNaN(d.getTime())) {
    throw new TypeError('Invalid date');
  }
  return d;
}

/** Due date = borrow date + loan days. */
export function computeDueDate(borrowedAt, loanDays = DEFAULT_POLICY.loanDays) {
  if (!Number.isInteger(loanDays) || loanDays < 1) {
    throw new RangeError('Loan days must be a whole number of at least 1');
  }
  return new Date(toDate(borrowedAt).getTime() + loanDays * DAY_MS);
}

/** Whole days late. A partial day counts as a full day; returning exactly on time is 0. */
export function computeOverdueDays(dueAt, asOf = new Date()) {
  const diff = toDate(asOf).getTime() - toDate(dueAt).getTime();
  return diff <= 0 ? 0 : Math.ceil(diff / DAY_MS);
}

/** Fine for a number of late days: PHP 100 a day, with an optional cap per loan. */
export function computeFine(overdueDays, policy = DEFAULT_POLICY) {
  if (!Number.isInteger(overdueDays) || overdueDays < 0) {
    throw new RangeError('Overdue days must be a whole number of 0 or more');
  }
  const { finePerDay, fineCap } = { ...DEFAULT_POLICY, ...policy };
  const fine = overdueDays * finePerDay;
  return fineCap > 0 ? Math.min(fine, fineCap) : fine;
}

/** 'returned', 'overdue' or 'active' for one loan row. */
export function getLoanStatus(loan, asOf = new Date()) {
  if (!loan || !loan.due_at) throw new TypeError('A loan with a due date is required');
  if (loan.returned_at) return 'returned';
  return computeOverdueDays(loan.due_at, asOf) > 0 ? 'overdue' : 'active';
}

/** Adds computed fields (status, days late, fine so far) to a loan row from the database. */
export function describeLoan(loan, asOf = new Date(), policy = DEFAULT_POLICY) {
  const status = getLoanStatus(loan, asOf);
  const overdueDays = computeOverdueDays(loan.due_at, loan.returned_at ?? asOf);
  // A returned loan keeps the fine saved at return time; an open loan shows the fine so far.
  const fine = loan.returned_at ? Number(loan.fine_amount) || 0 : computeFine(overdueDays, policy);
  return { ...loan, status, overdueDays, fine, finePaid: Boolean(loan.fine_paid) };
}

/**
 * Can this student borrow another book?
 * Returns { allowed, reasons[] } so the screen can explain every problem at once.
 */
export function checkBorrowEligibility({ activeLoans, overdueLoans, unpaidFines }, policy = DEFAULT_POLICY) {
  const p = { ...DEFAULT_POLICY, ...policy };
  for (const [key, value] of Object.entries({ activeLoans, overdueLoans, unpaidFines })) {
    if (typeof value !== 'number' || value < 0 || Number.isNaN(value)) {
      throw new TypeError(`${key} must be a number of 0 or more`);
    }
  }
  const reasons = [];
  if (activeLoans >= p.maxActiveLoans) {
    reasons.push(`You already have ${activeLoans} borrowed books (limit ${p.maxActiveLoans}). Return one first.`);
  }
  if (overdueLoans > 0) {
    reasons.push(`You have ${overdueLoans} overdue book${overdueLoans === 1 ? '' : 's'}. Return ${overdueLoans === 1 ? 'it' : 'them'} first.`);
  }
  if (unpaidFines >= p.blockFineThreshold) {
    reasons.push(`Unpaid fines of PHP ${unpaidFines} must be settled at the library desk first.`);
  }
  return { allowed: reasons.length === 0, reasons };
}

/** Totals for a list of described loans (uses reduce with a callback). */
export function summarizeFines(loans) {
  if (!Array.isArray(loans)) throw new TypeError('loans must be an array');
  return loans.reduce(
    (sum, loan) => {
      const fine = Number(loan.fine) || 0;
      if (fine <= 0) return sum;
      sum.count += 1;
      sum.total += fine;
      if (loan.finePaid || loan.fine_paid) sum.paid += fine;
      else sum.unpaid += fine;
      return sum;
    },
    { total: 0, paid: 0, unpaid: 0, count: 0 },
  );
}

/** Ranks titles by number of loans. Input: [{ book_id, title, author }]. */
export function rankMostBorrowed(loans, limit = 10) {
  if (!Array.isArray(loans)) throw new TypeError('loans must be an array');
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be at least 1');
  const counts = {};
  for (const loan of loans) {
    const key = String(loan.book_id);
    counts[key] ??= { bookId: loan.book_id, title: loan.title, author: loan.author, timesBorrowed: 0 };
    counts[key].timesBorrowed += 1;
  }
  return Object.values(counts)
    .sort((a, b) => b.timesBorrowed - a.timesBorrowed || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map((row, i) => ({ rank: i + 1, ...row }));
}

/**
 * Cleans an ISBN (removes spaces and dashes) and checks its check digit.
 * Returns the clean ISBN-10 or ISBN-13, or throws a RangeError.
 */
export function normalizeIsbn(input) {
  if (typeof input !== 'string' && typeof input !== 'number') throw new RangeError('ISBN is required');
  const clean = String(input).replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(clean)) {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(clean[i]) * (i % 2 === 0 ? 1 : 3);
    const check = (10 - (sum % 10)) % 10;
    if (check !== Number(clean[12])) throw new RangeError('ISBN-13 check digit is wrong');
    return clean;
  }
  if (/^\d{9}[\dX]$/.test(clean)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      const digit = clean[i] === 'X' ? 10 : Number(clean[i]);
      sum += digit * (10 - i);
    }
    if (sum % 11 !== 0) throw new RangeError('ISBN-10 check digit is wrong');
    return clean;
  }
  throw new RangeError('ISBN must have 10 or 13 digits');
}

/** Formats an amount in pesos for notices and CSV files. */
export const formatPeso = (amount) => `PHP ${Number(amount || 0).toFixed(2)}`;
