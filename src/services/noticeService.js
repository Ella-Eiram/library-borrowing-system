// Notices: the emails the library sends, and the record of each one in the notices table.
//   - borrow receipt      (when a book is borrowed)
//   - return receipt      (when a book is returned, with the fine if late)
//   - due-soon reminder   (books due within 24 hours; sent with the "Send notices" button)
//   - overdue notice      (books past their due date; sent with the "Send notices" button)
// How each email is delivered (Gmail, Resend, or saved as a file) is decided in mailer.js.
import { config } from '../config.js';
import * as Loans from '../models/loanModel.js';
import { libraryEvents } from './events.js';
import { describeLoan, DAY_MS } from './rules.js';
import { sendMail } from './mailer.js';
import { borrowReceipt, dueSoonReminder, overdueNotice, returnReceipt } from './emailTemplates.js';

/** Kept for the seed script and tests: subject + plain-text message of an overdue notice. */
export function buildOverdueNotice(loan) {
  const { subject, text } = overdueNotice(loan);
  return { subject, message: text };
}

/**
 * Sends one email for a loan and records it in the notices table.
 * `deliver` (optional) replaces the real sender in tests.
 */
async function sendAndRecord(db, loan, email, deliver, now = new Date()) {
  let outcome;
  if (deliver) {
    try {
      await deliver(loan, { subject: email.subject, message: email.text });
      outcome = { channel: 'email', status: 'sent' };
    } catch (err) {
      console.error(`Notice for loan ${loan.id} failed:`, err.message);
      outcome = { channel: 'email', status: 'failed', error: err.message };
    }
  } else {
    outcome = await sendMail({ to: loan.borrower_email, toName: loan.borrower_name, ...email });
  }
  const notice = await Loans.insertNotice(db, {
    loanId: loan.id, userId: loan.user_id, channel: outcome.channel, status: outcome.status,
    subject: email.subject, message: email.text, error: outcome.error ? String(outcome.error).slice(0, 300) : null, createdAt: now,
  });
  libraryEvents.emit('notice:created', { id: notice.id, loanId: loan.id, status: outcome.status, subject: email.subject });
  return notice;
}

/** Receipts never break borrowing or returning: if sending fails, the loan is still saved. */
async function safely(work) {
  try {
    return await work();
  } catch (err) {
    console.error('[notice] could not record receipt:', err.message);
    return null;
  }
}

export const sendBorrowReceipt = (db, loan, opts = {}) => safely(() => sendAndRecord(db, loan, borrowReceipt(loan), opts.deliver));
export const sendReturnReceipt = (db, loan, opts = {}) => safely(() => sendAndRecord(db, loan, returnReceipt(loan), opts.deliver));

/** True if this loan already got a notice of this kind in the last 24 hours. */
async function notifiedToday(db, loanId, subjectPrefix, now) {
  const last = await Loans.lastNoticeFor(db, loanId, subjectPrefix);
  return Boolean(last && now.getTime() - new Date(last.created_at).getTime() < DAY_MS);
}

async function sendBatch(db, loans, kind, build, { now, deliver }) {
  const result = { created: 0, skipped: 0, failed: 0, notices: [] };
  for (const loan of loans) {
    if (await notifiedToday(db, loan.id, kind, now)) {
      result.skipped += 1;
      continue;
    }
    const notice = await sendAndRecord(db, loan, build(loan), deliver, now);
    if (notice.status === 'failed') result.failed += 1;
    else result.created += 1;
    result.notices.push(notice);
  }
  return result;
}

/** One notice per overdue loan, at most once a day. Returns { created, skipped, failed, notices }. */
export async function sendOverdueNotices(db, { now = new Date(), deliver } = {}) {
  const open = await Loans.listLoans(db, { open: true });
  const overdue = open.map((row) => describeLoan(row, now, config.policy)).filter((l) => l.status === 'overdue');
  return sendBatch(db, overdue, 'Overdue book:', overdueNotice, { now, deliver });
}

/** One reminder per loan due within the next 24 hours, at most once a day. */
export async function sendDueSoonReminders(db, { now = new Date(), deliver } = {}) {
  const open = await Loans.listLoans(db, { open: true });
  const dueSoon = open
    .map((row) => describeLoan(row, now, config.policy))
    .filter((l) => l.status === 'active' && new Date(l.due_at).getTime() - now.getTime() <= DAY_MS);
  return sendBatch(db, dueSoon, 'Reminder:', dueSoonReminder, { now, deliver });
}
