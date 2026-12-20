// Reports: most-borrowed titles, dashboard totals, and CSV export saved with fs.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import * as Loans from '../models/loanModel.js';
import { countUsersByRole } from '../models/userModel.js';
import { describeLoan, rankMostBorrowed, summarizeFines } from './rules.js';
import { getLoans } from './loanService.js';
import { csvFileName, fmtDateTime, fmtMoney, fmtYesNo, toCsv } from '../utils/csv.js';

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

// ---- CSV exports (formatting rules live in src/utils/csv.js) ----
export { csvCell, toCsv } from '../utils/csv.js';

const STATUS_LABEL = { active: 'On loan', overdue: 'Overdue', returned: 'Returned' };

export const MOST_BORROWED_COLUMNS = [
  { key: 'rank', label: 'Rank' },
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'timesBorrowed', label: 'Times borrowed' },
];

export const LOAN_COLUMNS = [
  { key: 'id', label: 'Loan ID' },
  { key: 'title', label: 'Book' },
  { key: 'accession_no', label: 'Copy no.' },
  { key: 'borrower_name', label: 'Borrower' },
  { key: 'borrower_id_number', label: 'ID number' },
  { key: 'borrower_email', label: 'Email' },
  { key: 'borrowed_at', label: 'Borrowed (PH time)', format: fmtDateTime },
  { key: 'due_at', label: 'Due (PH time)', format: fmtDateTime },
  { key: 'returned_at', label: 'Returned (PH time)', format: fmtDateTime },
  { key: 'status', label: 'Status', format: (s) => STATUS_LABEL[s] ?? s },
  { key: 'overdueDays', label: 'Days late' },
  { key: 'fine', label: 'Fine (PHP)', format: fmtMoney },
  { key: 'finePaid', label: 'Fine paid', format: (paid, row) => (row.id && row.fine > 0 ? fmtYesNo(paid) : '') },
];

/** Saves CSV text in reports/ (fs) and returns { file, filename }. */
async function saveCsv(filename, csv) {
  await fs.mkdir(config.reportDir, { recursive: true });
  const file = path.join(config.reportDir, filename);
  await fs.writeFile(file, csv, 'utf8');
  return { file, filename };
}

/** Most-borrowed titles, optional date range. */
export async function exportMostBorrowedCsv(db, options = {}) {
  const rows = await mostBorrowed(db, { ...options, limit: options.limit ?? 50 });
  const saved = await saveCsv(csvFileName('most-borrowed'), toCsvText(rows, MOST_BORROWED_COLUMNS));
  return saved.file;
}

/** Loans list with the same filters as the Loans page (status: active, overdue, returned, unpaid). */
export async function exportLoansCsv(db, { status, q } = {}) {
  const loans = await getLoans(db, { status, q });
  return saveCsv(csvFileName('loans', status || 'all'), toCsvText(loans, LOAN_COLUMNS));
}

/** Every loan that has a fine, with paid / unpaid totals at the bottom. */
export async function exportFinesCsv(db) {
  const loans = (await getLoans(db)).filter((l) => l.fine > 0);
  const totals = summarizeFines(loans);
  const rows = [
    ...loans,
    {},
    { title: 'Total fines', fine: totals.total },
    { title: 'Paid', fine: totals.paid },
    { title: 'Unpaid', fine: totals.unpaid },
  ];
  const columns = LOAN_COLUMNS.map((c) =>
    c.key === 'fine' ? { ...c, format: (v) => (v === undefined ? '' : fmtMoney(v)) } : c);
  return saveCsv(csvFileName('fines'), toCsvText(rows, columns));
}

const toCsvText = (rows, columns) => toCsv(rows, columns);
