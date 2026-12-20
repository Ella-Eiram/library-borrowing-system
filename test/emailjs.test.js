// EmailJS (sends through the Gmail connected in EmailJS), with fetch mocked: no internet, no real emails.
import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EMAILJS_SERVICE_ID = 'service_abc';
process.env.EMAILJS_TEMPLATE_ID = 'template_xyz';
process.env.EMAILJS_PUBLIC_KEY = 'public-key';
process.env.EMAILJS_PRIVATE_KEY = 'private-key';
process.env.MAIL_FROM_NAME = 'University Library';
const { sendMail, emailProvider } = await import('../src/services/mailer.js');

afterEach(() => mock.restoreAll());

describe('sendMail with EmailJS', () => {
  test('is used when the four EmailJS settings are present', () => {
    assert.equal(emailProvider(), 'emailjs');
  });

  test('posts the email to EmailJS with the keys and template variables', async () => {
    const f = mock.method(globalThis, 'fetch', async () => new Response('OK', { status: 200 }));
    const r = await sendMail({ to: 'student@gmail.com', toName: 'Juan', subject: 'Borrowed: Clean Code', text: 'Hi', html: '<p>Hi</p>' });
    assert.deepEqual(r, { channel: 'email', status: 'sent' });
    const [url, options] = f.mock.calls[0].arguments;
    assert.equal(url, 'https://api.emailjs.com/api/v1.0/email/send');
    const body = JSON.parse(options.body);
    assert.equal(body.service_id, 'service_abc');
    assert.equal(body.template_id, 'template_xyz');
    assert.equal(body.user_id, 'public-key');
    assert.equal(body.accessToken, 'private-key');
    assert.deepEqual(body.template_params, {
      to_email: 'student@gmail.com', to_name: 'Juan', from_name: 'University Library',
      subject: 'Borrowed: Clean Code', message: 'Hi', html: '<p>Hi</p>',
    });
  });

  test('sample (made-up) addresses are never sent to EmailJS', async () => {
    const f = mock.method(globalThis, 'fetch', async () => new Response('OK'));
    const r = await sendMail({ to: 'juan@students.example.edu', subject: 'x', text: 'x' });
    assert.equal(r.status, 'simulated');
    assert.equal(f.mock.callCount(), 0);
  });

  test('an EmailJS error (for example API not allowed for servers) is reported as failed', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('API calls are disabled for non-browser applications', { status: 403 }));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
    assert.match(r.error, /EmailJS returned 403/);
  });

  test('boundary: a timeout is reported as failed', async () => {
    mock.method(globalThis, 'fetch', async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); });
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
  });
});

describe('a failed email keeps its reason for the Notices page', () => {
  test('the EmailJS error is saved with the notice', async () => {
    const { openDatabase } = await import('../src/db/database.js');
    const { seedDatabase } = await import('../src/db/seed.js');
    const { sendBorrowReceipt } = await import('../src/services/noticeService.js');
    const db = await openDatabase(':memory:');
    await seedDatabase(db);
    const { getLoans } = await import('../src/services/loanService.js');
    const [loan] = await getLoans(db, { status: 'active' });
    mock.method(globalThis, 'fetch', async () => new Response('The Public Key is invalid', { status: 400 }));
    const full = loan;
    await sendBorrowReceipt(db, { ...full, borrower_email: 'real.student@gmail.com' });
    const n = await db.get('SELECT status, error FROM notices ORDER BY id DESC LIMIT 1');
    assert.equal(n.status, 'failed');
    assert.match(n.error, /Public Key is invalid/);
    await db.close();
  });
});
