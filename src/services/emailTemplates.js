// The four emails the library sends. Each returns { subject, text, html }.
// Pure functions (no database, no network), so they are easy to test.
// Emails use inline styles because most email apps (Gmail included) ignore <style> blocks.
import { config } from '../config.js';
import { formatPeso } from './rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const longDate = (iso) => new Date(iso).toLocaleString('en-PH', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
});
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });

/** Wraps the message in a simple, readable email layout. tone: 'ok' | 'warn' | 'late' */
function layout({ heading, tone = 'ok', lines, rows }) {
  const color = { ok: '#2443a6', warn: '#8a5400', late: '#b4162c' }[tone];
  const table = rows
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#4a5672">${esc(k)}</td><td style="padding:6px 0;font-weight:700;color:#16233f">${esc(v)}</td></tr>`)
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#16233f">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="background:#fff;border:1px solid #d6dbe5;border-radius:10px;overflow:hidden">
    <div style="background:${color};color:#fff;padding:16px 20px;font-size:18px;font-weight:700">${esc(heading)}</div>
    <div style="padding:20px;font-size:15px;line-height:1.6">
      ${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')}
      <table style="border-collapse:collapse;margin:8px 0 16px;font-size:15px">${table}</table>
      <a href="${esc(config.appUrl)}/app#/loans" style="display:inline-block;background:#2443a6;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:700">Open My loans</a>
    </div>
  </div>
  <p style="font-size:12px;color:#4a5672;margin:12px 4px">University Library · Loans last ${config.policy.loanDays} days · Late fine ${formatPeso(config.policy.finePerDay)} per day${config.policy.fineCap > 0 ? `, at most ${formatPeso(config.policy.fineCap)} per book` : ''}</p>
</div></body></html>`;
}

const asText = (greeting, lines, rows) =>
  [greeting, '', ...lines, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', `My loans: ${config.appUrl}/app#/loans`, '', 'University Library'].join('\n');

export function borrowReceipt(loan) {
  const rows = [['Book', loan.title], ['Copy no.', loan.accession_no], ['Borrowed', longDate(loan.borrowed_at)], ['Due', longDate(loan.due_at)]];
  const lines = [`You borrowed "${loan.title}". Please return it on or before the due date.`,
    `Late returns cost ${formatPeso(config.policy.finePerDay)} a day.`];
  return {
    subject: `Borrowed: ${loan.title} (due ${shortDate(loan.due_at)})`,
    text: asText(`Hello ${loan.borrower_name},`, lines, rows),
    html: layout({ heading: 'Book borrowed', tone: 'ok', lines: [`Hello ${loan.borrower_name},`, ...lines], rows }),
  };
}

export function returnReceipt(loan) {
  const late = loan.fine > 0;
  const rows = [['Book', loan.title], ['Copy no.', loan.accession_no], ['Due', longDate(loan.due_at)], ['Returned', longDate(loan.returned_at)],
    ['Days late', String(loan.overdueDays)], ['Fine', late ? `${formatPeso(loan.fine)}${loan.finePaid ? ' (paid)' : ' (please pay at the library desk)'}` : 'None']];
  const lines = [late
    ? `We received "${loan.title}". It was ${loan.overdueDays} day${loan.overdueDays === 1 ? '' : 's'} late, so a fine of ${formatPeso(loan.fine)} applies.`
    : `We received "${loan.title}" on time. Thank you!`];
  return {
    subject: late ? `Returned late: ${loan.title} (fine ${formatPeso(loan.fine)})` : `Returned: ${loan.title}`,
    text: asText(`Hello ${loan.borrower_name},`, lines, rows),
    html: layout({ heading: late ? 'Book returned late' : 'Book returned', tone: late ? 'warn' : 'ok', lines: [`Hello ${loan.borrower_name},`, ...lines], rows }),
  };
}

export function dueSoonReminder(loan) {
  const rows = [['Book', loan.title], ['Copy no.', loan.accession_no], ['Due', longDate(loan.due_at)]];
  const lines = [`Reminder: "${loan.title}" is due soon.`,
    `Return it on time to avoid a fine of ${formatPeso(config.policy.finePerDay)} a day.`];
  return {
    subject: `Reminder: ${loan.title} is due ${shortDate(loan.due_at)}`,
    text: asText(`Hello ${loan.borrower_name},`, lines, rows),
    html: layout({ heading: 'Due soon', tone: 'warn', lines: [`Hello ${loan.borrower_name},`, ...lines], rows }),
  };
}

export function overdueNotice(loan) {
  const rows = [['Book', loan.title], ['Copy no.', loan.accession_no], ['Was due', longDate(loan.due_at)],
    ['Days late', String(loan.overdueDays)], ['Fine so far', formatPeso(loan.fine)]];
  const lines = [`"${loan.title}" is ${loan.overdueDays} day${loan.overdueDays === 1 ? '' : 's'} late, and the fine so far is ${formatPeso(loan.fine)}.`,
    'The fine grows each day until the book is returned. Please return it to the library desk as soon as you can.'];
  return {
    subject: `Overdue book: ${loan.title}`,
    text: asText(`Hello ${loan.borrower_name},`, lines, rows),
    html: layout({ heading: 'Overdue book', tone: 'late', lines: [`Hello ${loan.borrower_name},`, ...lines], rows }),
  };
}
