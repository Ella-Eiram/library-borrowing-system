// Sends one email. Which way depends on the settings in .env (or on Render):
//   1. GMAIL_USER + GMAIL_APP_PASSWORD set -> sent from that Gmail account (Gmail SMTP, via nodemailer)
//   2. RESEND_API_KEY set                  -> Resend email API over HTTPS
//   3. neither                             -> the email is saved as a text file in notices/ and marked "simulated"
// Note: Gmail SMTP works when the system runs on a laptop. Render's free plan blocks the SMTP
// ports, so on the free live site the send fails and the notice is recorded as "failed".
import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { config } from '../config.js';

const RESEND_URL = 'https://api.resend.com/emails';

// Sample accounts use made-up addresses (…@students.example.edu). Never send real mail to them:
// it would bounce and hurt the sender's reputation. Those notices are saved as files instead.
const FAKE_DOMAIN = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net|edu)|test|invalid|localhost)$/i;
export const isDeliverable = (email) => typeof email === 'string' && email.includes('@') && !FAKE_DOMAIN.test(email);

export function emailProvider() {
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
    if (provider === 'gmail') {
      await gmailTransport().sendMail({
        from: { name: config.mailFromName, address: config.gmailUser },
        to: toName ? { name: toName, address: to } : to,
        subject,
        text,
        html,
      });
    } else {
      await sendWithResend({ to, subject, text, html });
    }
    return { channel: 'email', status: 'sent' };
  } catch (err) {
    console.error(`[mail] could not send "${subject}" to ${to}:`, err.message);
    return { channel: 'email', status: 'failed', error: err.message };
  }
}
