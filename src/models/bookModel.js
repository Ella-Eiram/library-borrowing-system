// Database access for books and their physical copies.
const BOOK_COLUMNS = `b.id, b.isbn, b.title, b.author, b.publisher, b.year, b.category,
  b.cover_url AS coverUrl, b.created_at AS createdAt,
  (SELECT COUNT(*) FROM copies c WHERE c.book_id = b.id) AS totalCopies,
  (SELECT COUNT(*) FROM copies c WHERE c.book_id = b.id AND c.status = 'available') AS availableCopies`;

export async function listBooks(db, { q, category, available } = {}) {
  const where = [];
  const params = [];
  if (q) {
    where.push('(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (category) {
    where.push('b.category = ?');
    params.push(category);
  }
  const rows = await db.all(
    `SELECT ${BOOK_COLUMNS} FROM books b ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.title`,
    params,
  );
  return available ? rows.filter((book) => book.availableCopies > 0) : rows;
}

export async function findBookById(db, id) {
  return db.get(`SELECT ${BOOK_COLUMNS} FROM books b WHERE b.id = ?`, id);
}

export async function insertBook(db, book) {
  const result = await db.run(
    'INSERT INTO books (isbn, title, author, publisher, year, category, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
    book.isbn ?? null, book.title, book.author, book.publisher ?? null, book.year ?? null, book.category, book.coverUrl ?? null,
  );
  return result.lastID;
}

export async function updateBook(db, id, fields) {
  const map = { isbn: 'isbn', title: 'title', author: 'author', publisher: 'publisher', year: 'year', category: 'category', coverUrl: 'cover_url' };
  const entries = Object.entries(fields).filter(([key]) => key in map);
  if (entries.length) {
    await db.run(
      `UPDATE books SET ${entries.map(([k]) => `${map[k]} = ?`).join(', ')} WHERE id = ?`,
      ...entries.map(([, v]) => v), id,
    );
  }
  return findBookById(db, id);
}

export async function deleteBook(db, id) {
  const result = await db.run('DELETE FROM books WHERE id = ?', id);
  return result.changes > 0;
}

// ---- copies ----
const COPY_COLUMNS = 'c.id, c.book_id AS bookId, c.accession_no AS accessionNo, c.shelf, c.status, c.created_at AS createdAt';

export async function listCopies(db, bookId) {
  return db.all(`SELECT ${COPY_COLUMNS} FROM copies c WHERE c.book_id = ? ORDER BY c.accession_no`, bookId);
}

export async function findCopyById(db, id) {
  return db.get(`SELECT ${COPY_COLUMNS} FROM copies c WHERE c.id = ?`, id);
}

export async function findAvailableCopy(db, bookId) {
  return db.get(`SELECT ${COPY_COLUMNS} FROM copies c WHERE c.book_id = ? AND c.status = 'available' ORDER BY c.id LIMIT 1`, bookId);
}

export async function insertCopy(db, { bookId, accessionNo, shelf, status = 'available' }) {
  const result = await db.run(
    'INSERT INTO copies (book_id, accession_no, shelf, status) VALUES (?, ?, ?, ?)',
    bookId, accessionNo, shelf, status,
  );
  return findCopyById(db, result.lastID);
}

export async function nextAccessionNo(db) {
  const row = await db.get("SELECT MAX(CAST(SUBSTR(accession_no, 5) AS INTEGER)) AS maxNo FROM copies WHERE accession_no LIKE 'ACC-%'");
  return `ACC-${String((row?.maxNo ?? 0) + 1).padStart(5, '0')}`;
}

export async function updateCopy(db, id, { shelf, status }) {
  const entries = Object.entries({ shelf, status }).filter(([, v]) => v !== undefined);
  if (entries.length) {
    await db.run(
      `UPDATE copies SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`,
      ...entries.map(([, v]) => v), id,
    );
  }
  return findCopyById(db, id);
}

export async function deleteCopy(db, id) {
  const result = await db.run('DELETE FROM copies WHERE id = ?', id);
  return result.changes > 0;
}
