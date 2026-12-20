// /api/notices and /api/reports
import path from 'node:path';
import * as Loans from '../models/loanModel.js';
import { sendDueSoonReminders, sendOverdueNotices } from '../services/noticeService.js';
import { emailProvider } from '../services/mailer.js';
import {
  buildFines, buildLoans, buildMostBorrowed, dashboardSummary, exportFinesCsv, exportLoansCsv, exportMostBorrowedCsv,
  mostBorrowed, reportToXlsx,
} from '../services/reportService.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import { validateId } from '../utils/validators.js';

export async function listNotices(req, res) {
  const isStudent = req.user.role === 'student';
  const notices = await Loans.listNotices(req.app.locals.db, { userId: isStudent ? req.user.id : undefined });
  // The technical reason a send failed is for librarians only.
  res.json(isStudent ? notices.map(({ error, ...n }) => n) : notices);
}

// POST /api/notices/overdue: overdue notices + due-soon reminders, each at most once a day per loan
export async function sendOverdue(req, res) {
  const db = req.app.locals.db;
  const overdue = await sendOverdueNotices(db);
  const reminders = await sendDueSoonReminders(db);
  const created = overdue.created + reminders.created;
  res.status(created > 0 ? 201 : 200).json({
    ...overdue,
    reminders: { created: reminders.created, skipped: reminders.skipped, failed: reminders.failed },
    provider: emailProvider(),
  });
}

// GET /api/notices/status: which email service is switched on (for the Notices page)
export function emailStatus(req, res) {
  res.json({ provider: emailProvider() });
}

export async function removeNotice(req, res) {
  const id = validateId(req.params.id, 'Notice id');
  const notice = await Loans.findNoticeById(req.app.locals.db, id);
  if (!notice) throw notFound(`Notice #${id} was not found.`);
  if (req.user.role === 'student') throw forbidden();
  await Loans.deleteNotice(req.app.locals.db, id);
  res.status(204).end();
}

function readRange(query) {
  const range = {};
  for (const key of ['from', 'to']) {
    if (!query[key]) continue;
    const d = new Date(query[key]);
    if (Number.isNaN(d.getTime())) throw badRequest(`"${key}" must be a date like 2026-12-01`);
    range[key] = key === 'to' ? new Date(d.getTime() + 86399999).toISOString() : d.toISOString();
  }
  if (range.from && range.to && range.from > range.to) throw badRequest('"from" must be before "to"');
  return range;
}

export async function summary(req, res) {
  res.json(await dashboardSummary(req.app.locals.db));
}

export async function mostBorrowedReport(req, res) {
  const limit = req.query.limit ? Number(req.query.limit) : 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw badRequest('limit must be a whole number from 1 to 100');
  res.json(await mostBorrowed(req.app.locals.db, { ...readRange(req.query), limit }));
}

export async function mostBorrowedCsv(req, res) {
  const file = await exportMostBorrowedCsv(req.app.locals.db, readRange(req.query));
  res.download(file, path.basename(file));
}

const LOAN_STATUSES = ['active', 'overdue', 'returned', 'unpaid'];
function readLoanFilters({ status, q }) {
  if (status && !LOAN_STATUSES.includes(status)) throw badRequest(`status must be one of: ${LOAN_STATUSES.join(', ')}`);
  return { status: status || undefined, q: q?.trim() };
}

// GET /api/reports/loans.csv?status=&q=  (same filters as the Loans page)
export async function loansCsv(req, res) {
  const { file, filename } = await exportLoansCsv(req.app.locals.db, readLoanFilters(req.query));
  res.download(file, filename);
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function sendXlsx(res, report) {
  const { buffer, filename } = await reportToXlsx(report);
  res.attachment(filename).type(XLSX_TYPE).send(buffer);
}

// GET /api/reports/*.xlsx: the same reports as formatted Excel files (wide columns, bold header, peso format)
export async function mostBorrowedXlsx(req, res) {
  await sendXlsx(res, await buildMostBorrowed(req.app.locals.db, readRange(req.query)));
}
export async function loansXlsx(req, res) {
  await sendXlsx(res, await buildLoans(req.app.locals.db, readLoanFilters(req.query)));
}
export async function finesXlsx(req, res) {
  await sendXlsx(res, await buildFines(req.app.locals.db));
}

// GET /api/reports/fines.csv  (every loan with a fine, plus totals)
export async function finesCsv(req, res) {
  const { file, filename } = await exportFinesCsv(req.app.locals.db);
  res.download(file, filename);
}
