-- Library Borrowing and Overdue Notification System: SQLite schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('student', 'librarian')),
  id_number     TEXT    UNIQUE,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS books (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  isbn       TEXT    UNIQUE,
  title      TEXT    NOT NULL,
  author     TEXT    NOT NULL,
  publisher  TEXT,
  year       INTEGER,
  category   TEXT    NOT NULL,
  cover_url  TEXT,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS copies (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id      INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  accession_no TEXT    NOT NULL UNIQUE,
  shelf        TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'available'
               CHECK (status IN ('available', 'borrowed', 'lost', 'repair')),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS loans (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  copy_id      INTEGER NOT NULL REFERENCES copies(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  borrowed_at  TEXT    NOT NULL,
  due_at       TEXT    NOT NULL,
  returned_at  TEXT,
  fine_amount  REAL    NOT NULL DEFAULT 0,
  fine_paid    INTEGER NOT NULL DEFAULT 0,
  fine_paid_at TEXT,
  processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id    INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel    TEXT    NOT NULL CHECK (channel IN ('email', 'file')),
  status     TEXT    NOT NULL CHECK (status IN ('sent', 'simulated', 'failed')),
  subject    TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  error      TEXT,   -- why a send failed (shown to librarians on the Notices page)
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_loans_user   ON loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_open   ON loans(returned_at);
CREATE INDEX IF NOT EXISTS idx_copies_book  ON copies(book_id);
CREATE INDEX IF NOT EXISTS idx_notices_loan ON notices(loan_id);
