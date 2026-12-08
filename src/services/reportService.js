// Reports: most-borrowed titles, dashboard totals, and CSV export saved with fs.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import * as Loans from '../models/loanModel.js';
import { countUsersByRole } from '../models/userModel.js';
import { describeLoan, rankMostBorrowed, summarizeFines } from './rules.js';

export async function mostBorrowed(db, { from, to, limit = 10 } = {}) {
  const rows = await Loans.listLoanBooks(db, { from, to });
  return rankMostBorrowed(rows, limit);
}

export async function dashboardSummary(db, asOf = new Date()) {
  const [loanRows, roles, books, copies] = await Promise.all([
    Loans.listLoans(db),
    countUsersByRole(db),
    db.get('SELECT COUNT(*) AS n FROM books'),
    db.all('SELECT status, COUNT(*) AS n FROM copies GROUP BY status'),
  ]);
  const loans = loanRows.map((row) => describeLoan(row, asOf, config.policy));
  const byStatus = { active: 0, overdue: 0, returned: 0 };
  for (const loan of loans) byStatus[loan.status] += 1;
  return {
    books: books.n,
    copies: Object.fromEntries(copies.map((c) => [c.status, c.n])),
    users: Object.fromEntries(roles.map((r) => [r.role, r.count])),
    loans: { total: loans.length, ...byStatus },
    fines: summarizeFines(loans),
  };
}

/** Escapes one CSV cell: wraps in quotes when needed and doubles inner quotes. */
export const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows, columns) {
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const lines = rows.map((row) => columns.map((c) => csvCell(row[c.key])).join(','));
  return [header, ...lines].join('\n') + '\n';
}

/** Writes the most-borrowed report to reports/ and returns the file path. */
export async function exportMostBorrowedCsv(db, options = {}) {
  const rows = await mostBorrowed(db, { ...options, limit: options.limit ?? 50 });
  const csv = toCsv(rows, [
    { key: 'rank', label: 'Rank' },
    { key: 'title', label: 'Title' },
    { key: 'author', label: 'Author' },
    { key: 'timesBorrowed', label: 'Times borrowed' },
  ]);
  await fs.mkdir(config.reportDir, { recursive: true });
  const file = path.join(config.reportDir, `most-borrowed-${new Date().toISOString().slice(0, 10)}.csv`);
  await fs.writeFile(file, csv, 'utf8');
  return file;
}
