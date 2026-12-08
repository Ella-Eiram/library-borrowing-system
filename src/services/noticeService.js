// Overdue notices. If RESEND_API_KEY is set, notices are emailed through the Resend API.
// Otherwise each notice is saved as a text file in notices/ and marked "simulated".
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import * as Loans from '../models/loanModel.js';
import { libraryEvents } from './events.js';
import { describeLoan, formatPeso, DAY_MS } from './rules.js';

/** Builds the subject and body of one overdue notice. Pure function: easy to test. */
export function buildOverdueNotice(loan) {
  const due = new Date(loan.due_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });
  const subject = `Overdue book: ${loan.title}`;
  const message = [
    `Hello ${loan.borrower_name},`,
    '',
    `Our records show that "${loan.title}" (copy ${loan.accession_no}) was due on ${due}.`,
    `It is now ${loan.overdueDays} day${loan.overdueDays === 1 ? '' : 's'} late, and the fine so far is ${formatPeso(loan.fine)}.`,
    'The fine grows each day until the book is returned. Please return it to the library desk as soon as you can.',
    '',
    'Thank you,',
    'University Library',
  ].join('\n');
  return { subject, message };
}

async function sendEmail({ to, subject, text }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.mailFrom, to, subject, text }),
  });
  if (!res.ok) throw new Error(`Email API returned ${res.status}`);
}

async function saveNoticeFile(loan, { subject, message }) {
  await fs.mkdir(config.noticeDir, { recursive: true });
  const file = path.join(config.noticeDir, `notice-loan${loan.id}-${Date.now()}.txt`);
  await fs.writeFile(file, `To: ${loan.borrower_email}\nSubject: ${subject}\n\n${message}\n`, 'utf8');
}

/**
 * Creates a notice for every overdue loan that has not had one in the last 24 hours.
 * Returns { created, skipped, failed, notices }.
 */
export async function sendOverdueNotices(db, { now = new Date(), deliver } = {}) {
  const open = await Loans.listLoans(db, { open: true });
  const overdue = open.map((row) => describeLoan(row, now, config.policy)).filter((l) => l.status === 'overdue');
  const result = { created: 0, skipped: 0, failed: 0, notices: [] };

  for (const loan of overdue) {
    const last = await Loans.lastNoticeFor(db, loan.id);
    if (last && now.getTime() - new Date(last.created_at).getTime() < DAY_MS) {
      result.skipped += 1;
      continue;
    }
    const content = buildOverdueNotice(loan);
    let channel = 'file';
    let status = 'simulated';
    try {
      if (deliver) {
        await deliver(loan, content);
        channel = 'email';
        status = 'sent';
      } else if (config.resendApiKey) {
        await sendEmail({ to: loan.borrower_email, subject: content.subject, text: content.message });
        channel = 'email';
        status = 'sent';
      } else {
        await saveNoticeFile(loan, content);
      }
    } catch (err) {
      console.error(`Notice for loan ${loan.id} failed:`, err.message);
      status = 'failed';
      result.failed += 1;
    }
    const notice = await Loans.insertNotice(db, { loanId: loan.id, userId: loan.user_id, channel, status, ...content });
    libraryEvents.emit('notice:created', { id: notice.id, loanId: loan.id, status });
    if (status !== 'failed') result.created += 1;
    result.notices.push(notice);
  }
  return result;
}
