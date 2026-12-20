# Library Borrowing and Overdue Notification System

Borrow books, track due dates and fines automatically, list overdue books, send overdue notices, and see the most-borrowed titles.

**Live URL:** https://library-borrowing-system-67r2.onrender.com  ·  **Architecture:** https://library-borrowing-system-67r2.onrender.com/architecture  ·  **Compare page:** https://library-borrowing-system-67r2.onrender.com/compare

ELEC3 Node.js Case Study **CS-12** · ELEC3-A Group 4 · Pangasinan State University · BSIT IV · SY 2026-2027

---

## 1. Project title and description

**Library Borrowing and Overdue Notification System**: a Node.js/Express web app with its own REST API, a JavaScript frontend and a SQLite database, deployed on Render.

## 2. Problem statement, objectives and intended users

**Problem.** The library logs borrowed books in a notebook, so overdue books and fines are hard to track.

**Objectives**
1. Keep a catalog of titles and of every physical copy (accession number, shelf, status).
2. Record borrow and return transactions and compute due dates automatically (7 days).
3. Compute fines automatically: ₱100 for every late day, starting on the first day (a partial day counts as a day).
4. Show an overdue list and generate overdue notices (email or saved file).
5. Report the most-borrowed titles, with CSV export.
6. Enforce borrowing rules: at most 3 books at a time, no borrowing with an overdue book or with ₱100+ unpaid fines.

**Intended users**

| Role | What they do |
|---|---|
| Student | Creates an account, searches the catalog, borrows books, sees loans, due dates, fines and notices |
| Librarian | Checks books out and in at the desk, records fine payments, manages books/copies/users, sends notices, views reports |

## 3. Features

| Feature | Student | Librarian |
|---|---|---|
| Register / log in / log out / edit own account | ✓ | ✓ |
| Catalog search by title, author, ISBN, category; cover images; availability | ✓ | ✓ |
| Borrow a book (self-service) with due date shown before confirming | ✓ | |
| Desk checkout to any student, with that student's standing shown first | | ✓ |
| My loans: borrowed now and history, fines paid/unpaid | ✓ | |
| Return a book: fine computed automatically | | ✓ |
| Record fine payment | | ✓ |
| Overdue list on the dashboard, totals (on loan, overdue, unpaid fines) | | ✓ |
| **Email to the student's real address** (from the library's Gmail): borrow receipt, return receipt with fine, due-tomorrow reminder, overdue notice; once a day per loan | ✓ (receives) | ✓ (sends) |
| **Excel and CSV downloads**: loans (any filter), overdue, fines with totals, most borrowed. Excel files come formatted (wide columns, bold header, ₱ amounts, filters); CSV is plain data | | ✓ |
| **Install as an app (PWA)** on phone or computer; opens offline | ✓ | ✓ |
| Notices inbox | ✓ (own) | ✓ (all) |
| Add / edit / delete books, **fill details from Open Library by ISBN** | | ✓ |
| Manage copies (add, mark lost / under repair, remove) | | ✓ |
| Manage users (add students or librarians, edit, delete) | | ✓ |
| Most-borrowed report with date range + CSV download | | ✓ |

Screenshots (replace with your own from the live site):

| Librarian dashboard | Student catalog on a phone |
|---|---|
| ![Dashboard](public/screens/engineered-desktop.png) | ![Catalog on phone](public/screens/engineered-phone.png) |

**Email setup (EmailJS, works on the live site).**
1. Sign up at [emailjs.com](https://www.emailjs.com). **Email Services → Add New Service → Gmail → Connect Account** (sign in with the library Gmail, allow sending) → **Create Service**. Copy the **Service ID**.
2. **Email Templates → Create New Template**. Subject: `{{subject}}`. Content (switch to *Code*): `{{{html}}}`. Settings on the right: **To Email** `{{to_email}}`, **From Name** `{{from_name}}`. Save and copy the **Template ID**.
3. **Account → General**: copy the **Public Key** and **Private Key**. **Account → Security**: turn on **Allow EmailJS API for non-browser applications**.
4. Put the four `EMAILJS_...` values in `.env` and in Render → Environment, then redeploy.

**Optional: Gmail API instead of EmailJS.**
1. [console.cloud.google.com](https://console.cloud.google.com) → create a project → *APIs & Services → Library* → enable **Gmail API**.
2. *Google Auth Platform* → **Branding**: app name, your Gmail as support and developer email. **Audience**: External, then **Publish app** (in Testing, Google expires the token after 7 days). **Data access**: add scope `.../auth/gmail.send`.
3. **Clients → Create client → Desktop app**; copy the Client ID and Client secret into `.env` with `GMAIL_USER`.
4. `npm run gmail:token` → sign in with that Gmail → *Advanced → Go to (unsafe)* (normal for a student project) → **Continue**. Copy the printed `GMAIL_REFRESH_TOKEN` into `.env`.
5. Add the same four `GMAIL_...` values in Render → Environment and redeploy.

**Installing the app (PWA).** On the live site, Chrome or Edge shows **Install app** (top bar, or the install icon in the address bar); on Android use the menu → *Install app*; on iPhone/iPad tap **Share → Add to Home Screen**. The installed app opens in its own window, has a home-screen icon, and shows an offline page when there is no internet. Files: `public/manifest.webmanifest`, `public/sw.js`, `public/js/pwa.js`, `public/icons/`.

## 4. Tech stack

| Part | Choice |
|---|---|
| Language / runtime | JavaScript, Node.js 22 LTS (ES Modules, `"type": "module"`) |
| Framework | Express 5 |
| Database | SQLite through `sqlite3` + `sqlite` (async/await wrapper) |
| Frontend | Plain HTML, CSS (light/dark mode) and ES-module JavaScript using `fetch` |
| npm packages | `express`, `sqlite3`, `sqlite`, `helmet`, `cors`, `nodemailer` (builds the email; App Password option), `exceljs` (formatted Excel downloads) (no devDependencies needed) |
| Built-in modules | `fs`, `fs/promises`, `path`, `url`, `crypto`, `events`, `node:test`, `node:assert` |
| Testing | Node.js built-in test runner (`node --test`) |
| Hosting | Render free web service |

## 5. System architecture

- In the app: [`/architecture`](https://YOUR-SERVICE.onrender.com/architecture)
- In the repo: [`docs/architecture.html`](docs/architecture.html) (rebuild with `npm run docs`)

```
Users (student, librarian)
   │ HTTPS
Render (npm start) ── GitHub (auto-deploy)
   │ static files + fetch("/api/...") JSON
Frontend  public/index.html, app.html, js/app.js, js/api.js
   │ REST · JSON · cookie / Bearer token
Backend   helmet → cors → express.json → requestLogger → requireAuth → requireRole → controller → errorHandler
          routes/ → controllers/ → services/ (rules, loanService, noticeService, reportService, openLibrary, auth, events) → models/
   │ SQL (async, ? placeholders)          │ HTTPS fetch, 5 s timeout, 24 h cache
Data: SQLite (users, books, copies,   External: Open Library Books + Covers (live),
      loans, notices) + logs/,                  EmailJS email via Gmail (live when keys are set)
      notices/, reports/ files
```

## 6. Course topics map

| Syllabus topic | File → function |
|---|---|
| Variables, constants, data types, operators, conditionals, loops, arrays, objects | `src/services/rules.js` → `computeFine`, `checkBorrowEligibility`, `normalizeIsbn` (for loop with check-digit math), `rankMostBorrowed` (object as counter) |
| Functions and methods (parameters, return values, arrow functions, string/array/object methods) | `rules.js` → `summarizeFines` (`reduce`), `rankMostBorrowed` (`Object.values().sort().slice().map()`); `models/userModel.js` → `updateUser` (`Object.entries().filter().map()`); `src/config.js` → `toNumber` |
| Callback functions | `src/services/events.js` → `fs.mkdir` / `fs.appendFile(path, data, cb)` and `libraryEvents.on(...)` listeners; `src/services/auth.js` → `scryptAsync` wraps `crypto.scrypt(pw, salt, len, cb)`; `middleware/logger.js` → `res.on('finish', cb)`; array callbacks everywhere |
| Sync vs async, blocking vs non-blocking | Async: every DB call (`src/db/database.js`, `models/*`), `fetch` in `openLibrary.js`, file writes in `reportService.js`. Sync on purpose: `openDatabase` uses `fs.readFileSync`/`mkdirSync` once at startup only, never in a request handler; `rules.js` helpers are pure sync functions |
| Promises (`.then/.catch/.finally`, async/await) | `src/services/openLibrary.js` → `lookupIsbn` (`.then().then().catch().finally()` chain); async/await in services and controllers; `Promise.all` in `reportService.dashboardSummary` |
| Error handling (`throw`, `try...catch...finally`, async errors) | `src/utils/httpError.js` (`HttpError`); `src/db/database.js` → `withTransaction` (try/catch + rollback); `public/js/api.js` → `busy` (try/finally); `src/middleware/errorHandler.js` → one JSON error format |
| Modules (ES Modules, CommonJS awareness) | Whole project uses `import`/`export`; `src/config.js` rebuilds `__dirname` with `fileURLToPath(import.meta.url)` because ES Modules do not have it (CommonJS does) |
| npm and package.json | `package.json` → dependencies and scripts `prestart`, `start`, `dev`, `seed`, `test`, `test:slop`, `docs` |
| Built-in modules (fs, path, events, crypto, url) | `fs`: `events.js`, `reportService.js` (CSV files via `utils/csv.js`), `noticeService.js` (notice files), `logger.js` (stream); `path`: `config.js`; `events`: `events.js`; `crypto`: `auth.js` (scrypt, HMAC, randomBytes, timingSafeEqual); `url`: `config.js` |
| Web server, HTTP methods, REST, JSON | `src/app.js`, `src/routes/*.js` (GET, POST, PUT, PATCH, DELETE) |
| Middleware (built-in, custom, third-party, error-handling) | `src/app.js` → `express.json`, `express.static` (built-in); `helmet`, `cors` (third-party); `middleware/logger.js` → `requestLogger`, `middleware/auth.js` → `requireAuth`, `requireRole` (custom); `middleware/errorHandler.js` → `errorHandler` (error-handling) |
| Git and GitHub | This repository: feature branches, pull requests, commits from every member (section 16) |

## 7. RESTful API

Base path `/api`. Bodies and responses are JSON. Errors always look like `{ "error": "message" }` (400 responses also include `fields`). Log in first; the token is set as an httpOnly cookie and also returned as `token` for Postman (`Authorization: Bearer <token>`).

| Method | Path | Description | Request body | Sample response | Role |
|---|---|---|---|---|---|
| GET | `/health` | Server check | – | `200 {"status":"ok"}` | public |
| POST | `/auth/register` | Create a student account and log in | `{name, email, password, idNumber?}` | `201 {user, token}` · `400` · `409` email used | public |
| POST | `/auth/login` | Log in | `{email, password}` | `200 {user, token}` · `401` | public |
| POST | `/auth/logout` | Log out | – | `204` | any |
| GET | `/auth/me` | Current user, borrowing standing, policy | – | `200 {user, standing, policy}` | any logged in |
| GET | `/users?role=&q=` | List accounts | – | `200 [{id,name,email,role,idNumber,activeLoans}]` | librarian |
| POST | `/users` | Create a student or librarian | `{name, email, password, role, idNumber?}` | `201 {user}` · `400` · `409` | librarian |
| GET | `/users/:id` | One account with standing | – | `200` · `403` · `404` | librarian, or self |
| PUT | `/users/:id` | Edit account (role: librarian only) | `{name?, email?, idNumber?, password?, role?}` | `200` · `400` · `404` | librarian, or self |
| DELETE | `/users/:id` | Delete account (not with books out) | – | `204` · `404` · `409` | librarian |
| GET | `/books?q=&category=&available=true` | Search catalog | – | `200 [{id,title,author,isbn,category,coverUrl,totalCopies,availableCopies}]` | any logged in |
| GET | `/books/categories` | Category list | – | `200 ["Computing", …]` | any logged in |
| GET | `/books/:id` | Book with its copies | – | `200 {…, copies:[…]}` · `404` | any logged in |
| POST | `/books` | Add book and N copies | `{title, author, category, isbn?, publisher?, year?, copies?, shelf?}` | `201 {…, copies}` · `400` · `409` ISBN exists | librarian |
| PUT | `/books/:id` | Edit book | any book fields | `200` · `400` · `404` | librarian |
| DELETE | `/books/:id` | Delete book (no loan history) | – | `204` · `404` · `409` | librarian |
| GET | `/books/lookup/:isbn` | **Open Library** ISBN lookup | – | `200 {isbn,title,author,publisher,year,coverUrl,cached}` · `400` · `404` · `502/504` | librarian |
| GET | `/books/:id/copies` | Copies of a book | – | `200 [{id,accessionNo,shelf,status}]` | any logged in |
| POST | `/books/:id/copies` | Add a copy | `{shelf}` | `201` · `400` · `404` | librarian |
| PUT | `/copies/:id` | Change shelf or status (available/lost/repair) | `{shelf?, status?}` | `200` · `400` · `404` · `409` on loan | librarian |
| DELETE | `/copies/:id` | Remove a copy | – | `204` · `404` · `409` | librarian |
| GET | `/loans?status=&q=&userId=` | Loans (students: own only). status = active, overdue, returned, unpaid | – | `200 [{id,title,borrower_name,due_at,status,overdueDays,fine,finePaid}]` · `400` | any logged in |
| GET | `/loans/:id` | One loan | – | `200` · `403` · `404` | owner or librarian |
| POST | `/loans` | Borrow. Student: `{bookId}`; librarian: `{bookId, userId}` | see left | `201 {…loan, due_at}` · `400` · `404` · `409` limit/overdue/fines/no copy | any logged in |
| PATCH | `/loans/:id/return` | Return; fine computed | – | `200 {status:"returned", fine}` · `404` · `409` | librarian |
| PATCH | `/loans/:id/pay` | Record fine payment | – | `200 {finePaid:true}` · `404` · `409` | librarian |
| DELETE | `/loans/:id` | Delete a settled, returned loan | – | `204` · `404` · `409` | librarian |
| GET | `/loans/standing` / `/loans/standing/:userId` | Can this student borrow? | – | `200 {allowed, reasons, activeLoans, unpaidFines}` | student (self) / librarian |
| GET | `/notices` | Notices (students: own) | – | `200 [{subject,message,status,createdAt}]` | any logged in |
| POST | `/notices/overdue` | Send notices for overdue loans | – | `201 {created, skipped, failed, notices}` | librarian |
| DELETE | `/notices/:id` | Delete a notice | – | `204` · `404` | librarian |
| GET | `/reports/summary` | Dashboard totals | – | `200 {books, copies, users, loans, fines}` | librarian |
| GET | `/reports/most-borrowed?from=&to=&limit=` | Most-borrowed titles | – | `200 [{rank,title,author,timesBorrowed}]` · `400` | librarian |
| GET | `/reports/most-borrowed.csv?from=&to=` | Same report as a CSV download (saved in `reports/`) | – | `200 text/csv` | librarian |
| GET | `/reports/loans.csv?status=&q=` | Loans as an Excel-friendly CSV (same filters as the Loans page) | – | `200 text/csv` · `400` | librarian |
| GET | `/reports/fines.csv` | Every loan with a fine, plus total / paid / unpaid rows | – | `200 text/csv` | librarian |
| GET | `/reports/loans.xlsx?status=&q=` · `/reports/fines.xlsx` · `/reports/most-borrowed.xlsx?from=&to=` | The same reports as formatted Excel files: wide columns, bold blue header, frozen header, filter buttons, ₱ number format, bold totals | – | `200 xlsx` · `400` | librarian |
| GET | `/notices/status` | Which email service is on (`emailjs`, `gmail-api`, `gmail`, `resend` or `file`) | – | `200 {provider}` | librarian |

## 8. External APIs

| API | Link | Used for | Key? |
|---|---|---|---|
| Open Library Books API | https://openlibrary.org/dev/docs/api/books | Fill title, author, publisher and year from an ISBN (`src/services/openLibrary.js`). Called from the server, 5 s timeout, 24 h cache, friendly 404/502/504 messages | No |
| Open Library Covers API | https://openlibrary.org/dev/docs/api/covers | Book cover images by ISBN; placeholder letter when missing | No |
| EmailJS REST API | https://www.emailjs.com/docs/rest-api/send/ | Sends borrow/return receipts, due-soon reminders and overdue notices through the library's Gmail (connected in EmailJS) to students' real email (`src/services/mailer.js`, `emailTemplates.js`). HTTPS, so it works on Render. Free: 200 emails/month. Optional fallbacks: Gmail API, Gmail App Password (laptop only), Resend. Without settings, emails are saved in `notices/` as "simulated"; sample accounts (`@example.edu`) are never emailed | Yes (public + private key) |

**Payments:** none. Fines are paid in cash at the library desk and the librarian records the payment (`PATCH /api/loans/:id/pay`).

## 9. Installation and run

Requires **Node.js 22 or newer** and Git.

```bash
git clone https://github.com/YOUR-ACCOUNT/library-borrowing-system.git
cd library-borrowing-system
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm start                   # installs dependencies (prestart), seeds an empty DB, starts on http://localhost:3000
npm run dev                 # development: restarts on every save, reads .env
npm run seed                # reset the database to the sample data
npm run gmail:token         # one time: get GMAIL_REFRESH_TOKEN for the Gmail API
npm test                    # run all tests
```

`npm run dev` needs a `.env` file (copy `.env.example`).

## 10. Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PORT` | no | 3000 | Port (Render sets its own) |
| `NODE_ENV` | no | development | `production` on Render (secure cookies) |
| `SESSION_SECRET` | **yes in production** | dev-only value | Signs login tokens |
| `DB_FILE` | no | `data/library.db` | SQLite file |
| `LIBRARIAN_EMAIL` / `LIBRARIAN_NAME` / `LIBRARIAN_PASSWORD` | no | sample | Real Gmail login for the main librarian (LIB-001); password defaults to `Librarian123` |
| `STUDENT_EMAIL` / `STUDENT_NAME` / `STUDENT_PASSWORD` | no | sample | Real Gmail login for the main demo student (2023-00001); password defaults to `Student123` |
| `EMAILJS_SERVICE_ID` | for email | empty | EmailJS → Email Services (the connected Gmail) |
| `EMAILJS_TEMPLATE_ID` | for email | empty | EmailJS → Email Templates |
| `EMAILJS_PUBLIC_KEY` | for email | empty | EmailJS → Account → API keys |
| `EMAILJS_PRIVATE_KEY` | for email | empty | EmailJS → Account → API keys |
| `GMAIL_USER` | Gmail API / App Password | empty | Gmail address that sends the emails (optional ways) |
| `GMAIL_CLIENT_ID` | Gmail API | empty | OAuth client ID (Google Cloud, Desktop app) |
| `GMAIL_CLIENT_SECRET` | Gmail API | empty | OAuth client secret |
| `GMAIL_REFRESH_TOKEN` | Gmail API | empty | From `npm run gmail:token` |
| `GMAIL_APP_PASSWORD` | laptop-only option | empty | 16-letter App Password (Render's free plan blocks this way) |
| `MAIL_FROM_NAME` | no | University Library | Sender name |
| `APP_URL` | no | Render URL / localhost | Address used in email links |
| `RESEND_API_KEY` | no | empty | Alternative email API |
| `MAIL_FROM` | no | `Library <onboarding@resend.dev>` | Sender of notices |
| `LOAN_DAYS` | no | 7 | Loan length |
| `FINE_PER_DAY` | no | 100 | Fine per late day (₱) |
| `FINE_CAP` | no | 0 | Maximum fine per loan (₱); 0 = no maximum |
| `MAX_ACTIVE_LOANS` | no | 3 | Books a student may hold |
| `BLOCK_FINE_THRESHOLD` | no | 100 | Unpaid fines (₱) that block borrowing |

## 11. Database setup and sample data

Schema: [`src/db/schema.sql`](src/db/schema.sql). Tables are created automatically on start.

```
users (id, name, email UNIQUE, password_hash, role student|librarian, id_number UNIQUE, created_at)
books (id, isbn UNIQUE, title, author, publisher, year, category, cover_url, created_at)
copies (id, book_id → books, accession_no UNIQUE, shelf, status available|borrowed|lost|repair)
loans (id, copy_id → copies, user_id → users, borrowed_at, due_at, returned_at, fine_amount, fine_paid, fine_paid_at, processed_by → users)
notices (id, loan_id → loans, user_id → users, channel email|file, status sent|simulated|failed, subject, message, created_at)

books 1───* copies 1───* loans *───1 users
                          loans 1───* notices
```

Seed: `npm run seed` (clears and reloads). The server also seeds automatically when the database is empty, because Render's free plan has no permanent disk. All names and emails are made up; passwords are hashed with scrypt.

| Role / table | Records |
|---|---|
| Students | 20 |
| Librarians | 20 |
| books | 30 |
| copies | 72 (50 available, 20 borrowed, 1 lost, 1 under repair) |
| loans | 52 (32 returned, 12 on loan, 8 overdue) |
| notices | 39 |

**Test accounts (sample data only)**

| Role | Email | Password | Note |
|---|---|---|---|
| Student | `maria.santos@students.example.edu` | `Student123` | 2 books out, can borrow 1 more |
| Student | `miguel.navarro@students.example.edu` | `Student123` | has an overdue book, borrowing is paused |
| Librarian | `trisha.salazar@library.example.edu` | `Librarian123` | |

Every sample student uses `Student123` and every sample librarian uses `Librarian123`. Emails are `firstname.lastname@students.example.edu` / `@library.example.edu`.

## 12. Testing

```bash
npm test                       # 117 tests, Node.js built-in runner
npm test > docs/test-results.txt
npm run test:slop              # the same rule tests against ai-slop/rules.js
```

| File | Covers |
|---|---|
| `test/rules.test.js` | Every business rule: positive, negative and boundary cases (due date, late days, fine and cap, status, eligibility limits, fine totals, ranking, ISBN check digits) |
| `test/auth.test.js` | Password hashing (resolved and rejected Promises), token signing, tampering and expiry |
| `test/openLibrary.test.js` | External API with `mock.method(globalThis, 'fetch')`: success, cache, 404, 500, timeout, invalid ISBN |
| `test/notices-reports.test.js` | Overdue notices and due-soon reminders with a mocked sender, once-a-day guard, failed sender, report ranking, loans/fines CSV, CSV formatter (BOM, CRLF, quoting, formula protection, PH dates) |
| `test/email.test.js` | Email templates (borrow, return, reminder, overdue), HTML escaping, made-up addresses never emailed |
| `test/xlsx.test.js` | Excel downloads: column widths, bold frozen header, peso format, totals that add up, endpoints, filter validation, login required |
| `test/emailjs.test.js` | EmailJS with `fetch` mocked: URL, keys, template variables; made-up addresses skipped; API error and timeout reported as failed |
| `test/gmail-api.test.js` | Gmail API with `fetch` mocked: token exchange, send URL, Bearer token, MIME From/To/UTF-8 subject, token reuse, revoked token and API errors reported as failed |
| `test/gmail.test.js` | Gmail sending with a fake connection: sender, recipient, App Password spaces removed, wrong password and timeout reported as failed |
| `test/api.test.js` | Starts the app on a free port and calls endpoints with `fetch`: 200, 201, 204, 400, 401, 403, 404, 409; full borrow → return → pay workflow |

Test results screenshot: `docs/test-results.png` (add yours).

## 13. Deployment

Platform: **Render** (free web service).

1. Push the repository to GitHub.
2. On render.com: **New → Blueprint**, choose the repository (uses `render.yaml`), or **New → Web Service** with build command `npm install` and start command `npm start`.
3. Environment: `NODE_VERSION=22`, `NODE_ENV=production`, `SESSION_SECRET` (long random text), and for real email the four `EMAILJS_...` keys.
4. Open the live URL, log in with a sample account, and test the main workflow and the ISBN lookup.
5. Put the URL at the top of this README, in the repository's About box, and in the Remarks column of the sign-up sheet.

Free-tier limits: the service sleeps after 15 minutes without traffic and takes about a minute to wake (open the URL a few minutes before presenting). There is no permanent disk, so the SQLite file resets on restart or redeploy; the server reseeds sample data when the database is empty, and anything added during a demo is lost on the next restart.

## 14. AI slop vs. engineered comparison

- Slop UI: [`ai-slop/index.html`](ai-slop/index.html) (one prompt: "make a library borrowing system dashboard in html", accepted as is)
- Slop feature: the same file's `borrow()` and [`ai-slop/rules.js`](ai-slop/rules.js)
- Live comparison page: [`/compare`](https://YOUR-SERVICE.onrender.com/compare)

| Before (desktop) | After (desktop) |
|---|---|
| ![slop](public/screens/slop-desktop.png) | ![engineered](public/screens/engineered-desktop.png) |

| Area | AI slop | Engineered |
|---|---|---|
| Code structure | One HTML file, inline CSS/JS, no backend | routes / controllers / services / models / middleware modules |
| Readability | `var`, short names, no comments | Small named functions, topic comments |
| Validation | None | Every POST/PUT validated on the server, field messages in forms |
| Error handling | None | try/catch, one JSON error format, friendly API-failure messages, retry buttons |
| Security | XSS via `innerHTML`, hard-coded key, no login | scrypt passwords, signed httpOnly cookie, roles, parameterized SQL, helmet CSP, escaped output |
| Accessibility | Low contrast, no labels, no focus styles | Labels, visible focus, skip link, live regions, light/dark contrast |
| Responsiveness | 900 px table overflows on phones | Phone-first; tables become cards |
| Performance | Static fake data | Indexed queries, 24 h API cache, lazy covers, debounced search |
| Tests | None; rules fail **21 of 34** | **117 of 117** pass |
| Documentation | None | This README, architecture and compare pages |

## 15. AI usage disclosure

List every AI tool your group used and what for, for example:

| Tool | Used for |
|---|---|
| Claude (Anthropic) | Starting scaffold of the backend, tests and pages; reviewed, changed and tested by the group |
| (add yours) | |

Every member reviewed the code and can explain it without AI help.

## 16. Contributors

| Name | GitHub username | Role |
|---|---|---|
| Rhuella Marie C. Untalan (leader) | [@Ella-Eiram](https://github.com/Ella-Eiram) | Loans workflow (rules, borrow/return/pay), deployment, README |
| John Louie C. Caasi | [@johnlouiecaasi-arch](https://github.com/johnlouiecaasi-arch) | Auth and users (login, roles, middleware), student pages, API tests |
| Daniel Eidderf P. Manaois | [@danieleidderfm-cpu](https://github.com/jdanieleidderfm-cpu) | Catalog, copies, Open Library API, notices and reports, architecture and compare pages |
