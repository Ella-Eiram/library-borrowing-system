// Email: templates, the fake-address guard, and and saving to a file when no email account is set.
import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { borrowReceipt, dueSoonReminder, overdueNotice, returnReceipt } from '../src/services/emailTemplates.js';
import { isDeliverable, sendMail } from '../src/services/mailer.js';

const loan = {
  id: 1, title: 'Clean Code', accession_no: 'ACC-00001', borrower_name: 'Juan Dela Cruz',
  borrowed_at: '2026-12-01T01:00:00Z', due_at: '2026-12-08T01:00:00Z', returned_at: '2026-12-11T02:00:00Z',
  overdueDays: 4, fine: 20, finePaid: false,
};

afterEach(() => mock.restoreAll());

describe('email templates', () => {
  test('borrow receipt names the book and the due date', () => {
    const e = borrowReceipt(loan);
    assert.match(e.subject, /^Borrowed: Clean Code \(due December 8, 2026\)$/);
    assert.match(e.text, /ACC-00001/);
    assert.match(e.html, /<html>/);
  });
  test('late return receipt shows the fine', () => {
    assert.match(returnReceipt(loan).subject, /Returned late: Clean Code \(fine PHP 20\.00\)/);
  });
  test('boundary: on-time return has no fine', () => {
    const e = returnReceipt({ ...loan, fine: 0, overdueDays: 0 });
    assert.equal(e.subject, 'Returned: Clean Code');
    assert.match(e.text, /Fine: None/);
  });
  test('reminder and overdue subjects start with the words used to avoid duplicates', () => {
    assert.match(dueSoonReminder(loan).subject, /^Reminder:/);
    assert.match(overdueNotice(loan).subject, /^Overdue book:/);
  });
  test('text in emails is escaped in HTML', () => {
    assert.ok(!borrowReceipt({ ...loan, title: '<script>x</script>' }).html.includes('<script>x'));
  });
});

describe('isDeliverable', () => {
  test('real addresses are deliverable', () => {
    assert.equal(isDeliverable('rhuella@gmail.com'), true);
  });
  test('sample (made-up) addresses are never emailed', () => {
    assert.equal(isDeliverable('juan.delacruz@students.example.edu'), false);
    assert.equal(isDeliverable('a@b.test'), false);
  });
  test('boundary: empty or missing email', () => {
    assert.equal(isDeliverable(''), false);
    assert.equal(isDeliverable(undefined), false);
  });
});

describe('sendMail without an email key', () => {
  test('saves the email as a file and reports "simulated"', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
    const r = await sendMail({ to: 'someone@gmail.com', subject: 'Test', text: 'Hello' });
    assert.deepEqual(r, { channel: 'file', status: 'simulated' });
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});
