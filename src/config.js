// Central configuration. Every value can be overridden in .env (see .env.example).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// [Topic: built-in modules: path, url] __dirname does not exist in ES Modules, so we rebuild it.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Read .env (KEY=value lines) so `npm start` works the same on every Node.js version.
// Values already set by the hosting platform (Render) win over the file.
function loadDotEnv(file = path.join(ROOT_DIR, '.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, raw] = match;
    const value = raw.replace(/^(['"])(.*)\1$/, '$2').trim();
    if (process.env[key] === undefined && value !== '') process.env[key] = value;
  }
}
loadDotEnv();

const toNumber = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && value !== '' && value !== undefined ? n : fallback;
};

export const config = Object.freeze({
  env: process.env.NODE_ENV || 'development',
  port: toNumber(process.env.PORT, 3000),
  dbFile: process.env.DB_FILE || path.join(ROOT_DIR, 'data', 'library.db'),
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  sessionHours: toNumber(process.env.SESSION_HOURS, 8),
  logDir: path.join(ROOT_DIR, 'logs'),
  noticeDir: path.join(ROOT_DIR, 'notices'),
  reportDir: path.join(ROOT_DIR, 'reports'),
  publicDir: path.join(ROOT_DIR, 'public'),
  openLibraryBase: process.env.OPEN_LIBRARY_BASE || 'https://openlibrary.org',
  // Address used in email links. Render sets RENDER_EXTERNAL_URL automatically.
  appUrl: (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${toNumber(process.env.PORT, 3000)}`).replace(/\/$/, ''),
  // Email from a Gmail account (see src/services/mailer.js). GMAIL_APP_PASSWORD is a 16-letter
  // App Password from myaccount.google.com/apppasswords, NOT the normal Gmail password.
  gmailUser: process.env.GMAIL_USER || '',
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
  // Optional: real email and name for the main librarian account (sample data, password Librarian123)
  librarianEmail: (process.env.LIBRARIAN_EMAIL || '').trim(),
  librarianName: (process.env.LIBRARIAN_NAME || '').trim(),
  librarianPassword: process.env.LIBRARIAN_PASSWORD || '', // blank = Librarian123
  // Optional: real email and name for the main demo student (sample data, password Student123)
  studentEmail: (process.env.STUDENT_EMAIL || '').trim(),
  studentName: (process.env.STUDENT_NAME || '').trim(),
  studentPassword: process.env.STUDENT_PASSWORD || '', // blank = Student123
  // EmailJS (easiest; sends from your connected Gmail, works on Render). See README "Email setup".
  emailjsServiceId: process.env.EMAILJS_SERVICE_ID || '',
  emailjsTemplateId: process.env.EMAILJS_TEMPLATE_ID || '',
  emailjsPublicKey: process.env.EMAILJS_PUBLIC_KEY || '',
  emailjsPrivateKey: process.env.EMAILJS_PRIVATE_KEY || '',
  // Gmail API (works on Render too). Get the refresh token once with: npm run gmail:token
  gmailClientId: process.env.GMAIL_CLIENT_ID || '',
  gmailClientSecret: process.env.GMAIL_CLIENT_SECRET || '',
  gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN || '',
  mailFromName: process.env.MAIL_FROM_NAME || 'University Library',
  resendApiKey: process.env.RESEND_API_KEY || '',
  mailFrom: process.env.MAIL_FROM || 'Library <onboarding@resend.dev>',
  // Library policy (used by src/services/rules.js)
  policy: Object.freeze({
    loanDays: toNumber(process.env.LOAN_DAYS, 7),
    finePerDay: toNumber(process.env.FINE_PER_DAY, 100),
    fineCap: toNumber(process.env.FINE_CAP, 0),
    maxActiveLoans: toNumber(process.env.MAX_ACTIVE_LOANS, 3),
    blockFineThreshold: toNumber(process.env.BLOCK_FINE_THRESHOLD, 100),
  }),
});
