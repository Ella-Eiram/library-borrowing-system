// Sends one email. Which way depends on the settings in .env (or on Render):
//   0. EMAILJS_SERVICE_ID + EMAILJS_TEMPLATE_ID + EMAILJS_PUBLIC_KEY + EMAILJS_PRIVATE_KEY set
//        -> EmailJS REST API over HTTPS, sent through the Gmail connected in EmailJS.
//           Works on a laptop AND on Render; no Google Cloud setup. Free: 200 emails a month.
//   1. GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN set
//        -> Gmail API over HTTPS, sent from the library's Gmail. Works on a laptop AND on Render.
//   2. GMAIL_USER + GMAIL_APP_PASSWORD set
//        -> Gmail SMTP (nodemailer). Works on a laptop only: Render's free plan blocks SMTP ports.
//   3. RESEND_API_KEY set -> Resend email API over HTTPS
//   4. none of these      -> the email is saved as a text file in notices/ and marked "simulated"
// Whichever way it goes, the student reads it in Gmail on their laptop or phone.
import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { config } from '../config.js';

const RESEND_URL = 'https://api.resend.com/emails';
const EMAILJS_URL = 'https://api.emailjs.com/api/v1.0/email/send';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

// Sample accounts use made-up addresses (…@students.example.edu). Never send real mail to them:
// it would bounce and hurt the sender's reputation. Those notices are saved as files instead.
const FAKE_DOMAIN = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net|edu)|test|invalid|localhost)$/i;
export const isDeliverable = (email) => typeof email === 'string' && email.includes('@') && !FAKE_DOMAIN.test(email);

export function emailProvider() {
  if (config.emailjsServiceId && config.emailjsTemplateId && config.emailjsPublicKey && config.emailjsPrivateKey) return 'emailjs';
  if (config.gmailUser && config.gmailClientId && config.gmailClientSecret && config.gmailRefreshToken) return 'gmail-api';
  if (config.gmailUser && config.gmailAppPassword) return 'gmail';
  if (config.resendApiKey) return 'resend';
  return 'file';
}

// One Gmail connection, created the first time an email is sent and reused after that.
let gmail;
export function gmailTransport() {
  gmail ??= nodemailer.createTransport({
    service: 'gmail', // smtp.gmail.com, port 465, TLS
    auth: { user: config.gmailUser, pass: config.gmailAppPassword },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return gmail;
}
// Tests replace the transport so no real email is sent.
export const setGmailTransport = (t) => { gmail = t; };

async function postOrThrow(url, options, what) {
  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10000), ...options });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`${what} returned ${res.status} ${detail.slice(0, 200)}`);
  }
  return res.json();
}

// Google gives a short-lived access token (about 1 hour) in exchange for the long-lived refresh token.
let accessToken = null; // { value, expiresAt }
export const resetGmailToken = () => { accessToken = null; };
async function getGmailAccessToken() {
  if (accessToken && accessToken.expiresAt > Date.now() + 60_000) return accessToken.value;
  const data = await postOrThrow(GOOGLE_TOKEN_URL, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.gmailClientId,
      client_secret: config.gmailClientSecret,
      refresh_token: config.gmailRefreshToken,
      grant_type: 'refresh_token',
    }),
  }, 'Google sign-in');
  accessToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 };
  return accessToken.value;
}

// Builds the full email (headers, text and HTML parts, UTF-8 subject) and sends it with the Gmail API.
async function sendWithGmailApi({ from, to, subject, text, html }) {
  const raw = await new MailComposer({ from, to, subject, text, html }).compile().build();
  const token = await getGmailAccessToken();
  await postOrThrow(GMAIL_SEND_URL, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ raw: raw.toString('base64url') }),
  }, 'Gmail API');
}

// The EmailJS template must use these variables: To Email {{to_email}}, Subject {{subject}},
// Content {{{html}}} (three braces so the HTML is not escaped), From Name {{from_name}}.
async function sendWithEmailJs({ to, toName, subject, text, html }) {
  const res = await fetch(EMAILJS_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: config.emailjsServiceId,
      template_id: config.emailjsTemplateId,
      user_id: config.emailjsPublicKey,
      accessToken: config.emailjsPrivateKey,
      template_params: {
        to_email: to,
        to_name: toName || to,
        from_name: config.mailFromName,
        subject,
        message: text,
        html: html || `<pre style="font-family:inherit">${text}</pre>`,
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`EmailJS returned ${res.status} ${detail.slice(0, 200)}`);
  }
}

async function sendWithResend({ to, subject, text, html }) {
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.resendApiKey}` },
    body: JSON.stringify({ from: config.mailFrom, to, subject, text, html }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Email API returned ${res.status} ${detail.slice(0, 200)}`);
  }
}

async function saveAsFile({ to, subject, text }) {
  await fs.mkdir(config.noticeDir, { recursive: true });
  const safe = subject.replace(/[^a-z0-9]+/gi, '-').slice(0, 40);
  const file = path.join(config.noticeDir, `${Date.now()}-${safe}.txt`);
  await fs.writeFile(file, `To: ${to}\nSubject: ${subject}\n\n${text}\n`, 'utf8');
}

/**
 * Sends (or saves) one email. Never throws: returns { channel, status, error? }
 *   channel: 'email' | 'file'    status: 'sent' | 'simulated' | 'failed'
 */
export async function sendMail({ to, toName, subject, text, html }) {
  const provider = emailProvider();
  try {
    if (provider === 'file' || !isDeliverable(to)) {
      await saveAsFile({ to, subject, text });
      return { channel: 'file', status: 'simulated' };
    }
    const message = {
      from: { name: config.mailFromName, address: config.gmailUser },
      to: toName ? { name: toName, address: to } : to,
      subject,
      text,
      html,
    };
    if (provider === 'emailjs') {
      await sendWithEmailJs({ to, toName, subject, text, html });
    } else if (provider === 'gmail-api') {
      await sendWithGmailApi(message);
    } else if (provider === 'gmail') {
      await gmailTransport().sendMail(message);
    } else {
      await sendWithResend({ to, subject, text, html });
    }
    return { channel: 'email', status: 'sent' };
  } catch (err) {
    console.error(`[mail] could not send "${subject}" to ${to}:`, err.message);
    return { channel: 'email', status: 'failed', error: err.message };
  }
}
