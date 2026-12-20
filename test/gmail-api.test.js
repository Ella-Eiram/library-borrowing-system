// Gmail API (the way that also works on Render), with fetch mocked: no internet, no real emails.
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.GMAIL_USER = 'library.demo@gmail.com';
process.env.GMAIL_CLIENT_ID = 'client-id';
process.env.GMAIL_CLIENT_SECRET = 'client-secret';
process.env.GMAIL_REFRESH_TOKEN = 'refresh-token';
const { sendMail, emailProvider, resetGmailToken } = await import('../src/services/mailer.js');

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const googleOk = async (url) => (String(url).includes('oauth2')
  ? json({ access_token: 'access-1', expires_in: 3600 })
  : json({ id: 'msg-1' }));

beforeEach(() => resetGmailToken());
afterEach(() => mock.restoreAll());

describe('sendMail with the Gmail API', () => {
  test('is chosen first when the Gmail API settings are present', () => {
    assert.equal(emailProvider(), 'gmail-api');
  });

  test('gets an access token, then sends the email from the library Gmail', async () => {
    const f = mock.method(globalThis, 'fetch', googleOk);
    const r = await sendMail({ to: 'student@gmail.com', toName: 'Juan', subject: 'Overdue book: Clean Code (₱100)', text: 'Hi', html: '<p>Hi</p>' });
    assert.deepEqual(r, { channel: 'email', status: 'sent' });
    assert.equal(f.mock.callCount(), 2);

    const [tokenUrl, tokenReq] = f.mock.calls[0].arguments;
    assert.equal(tokenUrl, 'https://oauth2.googleapis.com/token');
    assert.equal(tokenReq.body.get('grant_type'), 'refresh_token');
    assert.equal(tokenReq.body.get('refresh_token'), 'refresh-token');

    const [sendUrl, sendReq] = f.mock.calls[1].arguments;
    assert.equal(sendUrl, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(sendReq.headers.Authorization, 'Bearer access-1');
    const mime = Buffer.from(JSON.parse(sendReq.body).raw, 'base64url').toString();
    assert.match(mime, /From: University Library <library\.demo@gmail\.com>/);
    assert.match(mime, /To: Juan <student@gmail\.com>/);
    assert.match(mime, /Subject: =\?UTF-8\?/); // ₱ sign safely encoded
    assert.match(mime, /text\/html/);
  });

  test('reuses the access token for the next email (one sign-in per hour)', async () => {
    const f = mock.method(globalThis, 'fetch', googleOk);
    await sendMail({ to: 'a@gmail.com', subject: 'x', text: 'x' });
    await sendMail({ to: 'b@gmail.com', subject: 'y', text: 'y' });
    assert.equal(f.mock.calls.filter((c) => String(c.arguments[0]).includes('oauth2')).length, 1);
  });

  test('an expired or revoked refresh token is reported as failed, not thrown', async () => {
    mock.method(globalThis, 'fetch', async () => json({ error: 'invalid_grant' }, 400));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
    assert.match(r.error, /Google sign-in returned 400/);
  });

  test('a Gmail API error is reported as failed', async () => {
    mock.method(globalThis, 'fetch', async (url) => (String(url).includes('oauth2')
      ? json({ access_token: 'a', expires_in: 3600 }) : json({ error: { message: 'Insufficient Permission' } }, 403)));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
    assert.match(r.error, /Gmail API returned 403/);
  });

  test('sample (made-up) addresses never reach Google', async () => {
    const f = mock.method(globalThis, 'fetch', googleOk);
    const r = await sendMail({ to: 'juan@students.example.edu', subject: 'x', text: 'x' });
    assert.equal(r.status, 'simulated');
    assert.equal(f.mock.callCount(), 0);
  });
});
