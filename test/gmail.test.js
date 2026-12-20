// Real email from a Gmail account, with the Gmail connection replaced by a fake (no internet, no real emails).
// The settings are put in process.env BEFORE the app's modules load, like a real .env file.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.GMAIL_USER = 'library.demo@gmail.com';
process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
process.env.MAIL_FROM_NAME = 'University Library';
const { sendMail, emailProvider, setGmailTransport } = await import('../src/services/mailer.js');
const { config } = await import('../src/config.js');

const fakeTransport = (behaviour) => {
  const sent = [];
  return { sent, sendMail: async (msg) => { sent.push(msg); return behaviour(msg); } };
};

describe('sendMail with GMAIL_USER + GMAIL_APP_PASSWORD', () => {
  test('uses Gmail, and the spaces Google shows in the App Password are removed', () => {
    assert.equal(emailProvider(), 'gmail');
    assert.equal(config.gmailAppPassword, 'abcdefghijklmnop');
  });

  test('sends from the library Gmail to the student', async () => {
    const t = fakeTransport(() => ({ messageId: '<x@gmail.com>' }));
    setGmailTransport(t);
    const r = await sendMail({ to: 'student@gmail.com', toName: 'Juan', subject: 'Borrowed: Clean Code', text: 'Hi', html: '<p>Hi</p>' });
    assert.deepEqual(r, { channel: 'email', status: 'sent' });
    assert.equal(t.sent.length, 1);
    assert.deepEqual(t.sent[0].from, { name: 'University Library', address: 'library.demo@gmail.com' });
    assert.deepEqual(t.sent[0].to, { name: 'Juan', address: 'student@gmail.com' });
    assert.equal(t.sent[0].subject, 'Borrowed: Clean Code');
    assert.equal(t.sent[0].html, '<p>Hi</p>');
  });

  test('sample (made-up) addresses are never sent through Gmail', async () => {
    const t = fakeTransport(() => ({}));
    setGmailTransport(t);
    const r = await sendMail({ to: 'juan.delacruz@students.example.edu', subject: 'x', text: 'x' });
    assert.equal(r.status, 'simulated');
    assert.equal(t.sent.length, 0);
  });

  test('a wrong App Password is reported as failed, not thrown', async () => {
    setGmailTransport(fakeTransport(() => { throw new Error('Invalid login: 535 Username and Password not accepted'); }));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
    assert.match(r.error, /535/);
  });

  test('boundary: a blocked or slow connection is reported as failed', async () => {
    setGmailTransport(fakeTransport(() => { throw Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' }); }));
    const r = await sendMail({ to: 'student@gmail.com', subject: 'x', text: 'x' });
    assert.equal(r.status, 'failed');
  });
});
