// Database access for loans (borrow/return transactions) and notices.
const LOAN_SELECT = `SELECT l.id, l.copy_id, l.user_id, l.borrowed_at, l.due_at, l.returned_at,
    l.fine_amount, l.fine_paid, l.fine_paid_at, l.processed_by,
    c.accession_no, c.book_id, b.title, b.author, b.cover_url,
    u.name AS borrower_name, u.email AS borrower_email, u.id_number AS borrower_id_number
  FROM loans l
  JOIN copies c ON c.id = l.copy_id
  JOIN books b  ON b.id = c.book_id
  JOIN users u  ON u.id = l.user_id`;

export async function listLoans(db, { userId, open, q } = {}) {
  const where = [];
  const params = [];
  if (userId) {
    where.push('l.user_id = ?');
    params.push(userId);
  }
  if (open === true) where.push('l.returned_at IS NULL');
  if (open === false) where.push('l.returned_at IS NOT NULL');
  if (q) {
    where.push('(b.title LIKE ? OR u.name LIKE ? OR c.accession_no LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  return db.all(`${LOAN_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.borrowed_at DESC`, params);
}

export async function findLoanById(db, id) {
  return db.get(`${LOAN_SELECT} WHERE l.id = ?`, id);
}

export async function insertLoan(db, { copyId, userId, borrowedAt, dueAt, processedBy }) {
  const result = await db.run(
    'INSERT INTO loans (copy_id, user_id, borrowed_at, due_at, processed_by) VALUES (?, ?, ?, ?, ?)',
    copyId, userId, borrowedAt, dueAt, processedBy ?? null,
  );
  return result.lastID;
}

export async function markReturned(db, id, { returnedAt, fineAmount, processedBy }) {
  await db.run(
    'UPDATE loans SET returned_at = ?, fine_amount = ?, fine_paid = CASE WHEN ? = 0 THEN 1 ELSE 0 END, processed_by = ? WHERE id = ?',
    returnedAt, fineAmount, fineAmount, processedBy ?? null, id,
  );
}

export async function markFinePaid(db, id, paidAt) {
  await db.run('UPDATE loans SET fine_paid = 1, fine_paid_at = ? WHERE id = ?', paidAt, id);
}

export async function deleteLoan(db, id) {
  const result = await db.run('DELETE FROM loans WHERE id = ?', id);
  return result.changes > 0;
}

export async function setCopyStatus(db, copyId, status) {
  await db.run('UPDATE copies SET status = ? WHERE id = ?', status, copyId);
}

/** Every loan with its book, for the most-borrowed report. */
export async function listLoanBooks(db, { from, to } = {}) {
  const where = [];
  const params = [];
  if (from) {
    where.push('l.borrowed_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('l.borrowed_at <= ?');
    params.push(to);
  }
  return db.all(
    `SELECT c.book_id, b.title, b.author FROM loans l
     JOIN copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
    params,
  );
}

// ---- notices ----
export async function insertNotice(db, { loanId, userId, channel, status, subject, message, error = null, createdAt = new Date() }) {
  const result = await db.run(
    'INSERT INTO notices (loan_id, user_id, channel, status, subject, message, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    loanId, userId, channel, status, subject, message, error, createdAt.toISOString(),
  );
  return db.get('SELECT * FROM notices WHERE id = ?', result.lastID);
}

export async function listNotices(db, { userId } = {}) {
  return db.all(
    `SELECT n.id, n.loan_id AS loanId, n.user_id AS userId, n.channel, n.status, n.subject, n.message, n.error,
            n.created_at AS createdAt, u.name AS borrowerName, u.email AS borrowerEmail, b.title
     FROM notices n
     JOIN users u ON u.id = n.user_id
     JOIN loans l ON l.id = n.loan_id
     JOIN copies c ON c.id = l.copy_id
     JOIN books b ON b.id = c.book_id
     ${userId ? 'WHERE n.user_id = ?' : ''}
     ORDER BY n.created_at DESC`,
    userId ? [userId] : [],
  );
}

export async function findNoticeById(db, id) {
  return db.get('SELECT id, loan_id AS loanId, user_id AS userId FROM notices WHERE id = ?', id);
}

export async function deleteNotice(db, id) {
  const result = await db.run('DELETE FROM notices WHERE id = ?', id);
  return result.changes > 0;
}

/** Latest notice for a loan; `subjectPrefix` limits it to one kind (e.g. 'Overdue book:'). */
export async function lastNoticeFor(db, loanId, subjectPrefix = '') {
  return db.get(
    "SELECT created_at FROM notices WHERE loan_id = ? AND subject LIKE ? || '%' ORDER BY created_at DESC LIMIT 1",
    loanId, subjectPrefix,
  );
}
