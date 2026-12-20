// Real email through Brevo, with fetch mocked (no internet, no real emails sent).
// The settings are put in process.env BEFORE the app's modules load, like a real .env file.
import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.BREVO_API_KEY = 'test-key';
process.env.MAIL_FROM_EMAIL = 'library.demo@gmail.com';
process.env.MAIL_FROM_NAME = 'University Library';
const { sendMail, emailProvider } = await import('../src/services/mailer.js');

afterEach(() => mock.restoreAll());

describe('sendMail with BREVO_API_KEY', () => {
  test('uses Brevo', () => {
    assert.equal(emailProvider(), 'brevo');
  });

  test('posts the email to Brevo with the key, sender and recipient', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{"messageId":"x"}', { status: 201 }));
    const r = await sendMail({ to: 'student@gmail.com', toName: 'Juan', subject: 'Borrowed: Clean Code', text: 'Hi', html: '<p>Hi</p>' });
    assert.deepEqual(r, { channel: 'email', status: 'sent' });
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(options.headers['api-key'], 'test-key');
    const body = JSON.parse(options.body);
    assert.deepEqual(body.sender, { name: 'University Library', email: 'library.demo@gmail.com' });
    assert.deepEqual(body.to, [{ email: 'student@gmail.com', name: 'Juan' }]);
    assert.equal(body.subject, 'Borrowed: Clean Code');
  });

  test('sample (made-up) addresses are never sent to Brevo', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
    const r = await sendMail({ to: 'juan.delacruz@students.example.edu', subject: 'x', text: 'x' });
    assert.equal(r.status, 'simulated');
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('a Brevo error is reported as failed, not thrown', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('{"message":"sender not verified"}', { status: 400 }));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
    assert.match(r.error, /400/);
  });

  test('boundary: a timeout is reported as failed', async () => {
    mock.method(globalThis, 'fetch', async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); });
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
  });
});
