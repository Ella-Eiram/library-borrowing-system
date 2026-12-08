// /api/books and /api/copies: the catalog and the physical copies of each title.
import { withTransaction } from '../db/database.js';
import * as Books from '../models/bookModel.js';
import { coverUrlFor, lookupIsbn } from '../services/openLibrary.js';
import { conflict, notFound } from '../utils/httpError.js';
import { CATEGORIES, validateBook, validateCopy, validateId } from '../utils/validators.js';

export async function list(req, res) {
  const { q, category, available } = req.query;
  const books = await Books.listBooks(req.app.locals.db, {
    q: q?.trim(),
    category: CATEGORIES.includes(category) ? category : undefined,
    available: available === 'true',
  });
  res.json(books);
}

export const categories = (req, res) => res.json(CATEGORIES);

export async function getOne(req, res) {
  const id = validateId(req.params.id, 'Book id');
  const book = await Books.findBookById(req.app.locals.db, id);
  if (!book) throw notFound(`Book #${id} was not found.`);
  res.json({ ...book, copies: await Books.listCopies(req.app.locals.db, id) });
}

export async function create(req, res) {
  const { copies = 1, ...input } = validateBook(req.body);
  const shelf = typeof req.body.shelf === 'string' && req.body.shelf.trim() ? req.body.shelf.trim().slice(0, 20) : 'NEW-01';
  if (input.isbn && !input.coverUrl) input.coverUrl = coverUrlFor(input.isbn);
  const db = req.app.locals.db;
  const id = await withTransaction(db, async (tx) => {
    const bookId = await Books.insertBook(tx, input);
    for (let i = 0; i < copies; i++) {
      await Books.insertCopy(tx, { bookId, accessionNo: await Books.nextAccessionNo(tx), shelf });
    }
    return bookId;
  });
  res.status(201).json({ ...(await Books.findBookById(db, id)), copies: await Books.listCopies(db, id) });
}

export async function update(req, res) {
  const id = validateId(req.params.id, 'Book id');
  const db = req.app.locals.db;
  if (!(await Books.findBookById(db, id))) throw notFound(`Book #${id} was not found.`);
  const { copies, ...fields } = validateBook(req.body, { partial: true });
  res.json(await Books.updateBook(db, id, fields));
}

export async function remove(req, res) {
  const id = validateId(req.params.id, 'Book id');
  const db = req.app.locals.db;
  const book = await Books.findBookById(db, id);
  if (!book) throw notFound(`Book #${id} was not found.`);
  const history = await db.get(
    'SELECT COUNT(*) AS n FROM loans l JOIN copies c ON c.id = l.copy_id WHERE c.book_id = ?', id,
  );
  if (history.n > 0) {
    throw conflict(`"${book.title}" has ${history.n} loan record(s). Mark its copies as lost instead of deleting it.`);
  }
  await Books.deleteBook(db, id);
  res.status(204).end();
}

// GET /api/books/lookup/:isbn  -> Open Library (external API), called from the server
export async function lookup(req, res) {
  res.json(await lookupIsbn(req.params.isbn));
}

// ---- copies ----
export async function listCopies(req, res) {
  const id = validateId(req.params.id, 'Book id');
  if (!(await Books.findBookById(req.app.locals.db, id))) throw notFound(`Book #${id} was not found.`);
  res.json(await Books.listCopies(req.app.locals.db, id));
}

export async function addCopy(req, res) {
  const bookId = validateId(req.params.id, 'Book id');
  const db = req.app.locals.db;
  if (!(await Books.findBookById(db, bookId))) throw notFound(`Book #${bookId} was not found.`);
  const { shelf } = validateCopy(req.body);
  const copy = await withTransaction(db, async (tx) =>
    Books.insertCopy(tx, { bookId, accessionNo: await Books.nextAccessionNo(tx), shelf }));
  res.status(201).json(copy);
}

export async function updateCopy(req, res) {
  const id = validateId(req.params.id, 'Copy id');
  const db = req.app.locals.db;
  const copy = await Books.findCopyById(db, id);
  if (!copy) throw notFound(`Copy #${id} was not found.`);
  const data = validateCopy(req.body, { partial: true });
  if (data.status && copy.status === 'borrowed') throw conflict('This copy is on loan. Return it before changing its status.');
  res.json(await Books.updateCopy(db, id, data));
}

export async function removeCopy(req, res) {
  const id = validateId(req.params.id, 'Copy id');
  const db = req.app.locals.db;
  const copy = await Books.findCopyById(db, id);
  if (!copy) throw notFound(`Copy #${id} was not found.`);
  if (copy.status === 'borrowed') throw conflict('This copy is on loan and cannot be deleted.');
  await Books.deleteCopy(db, id);
  res.status(204).end();
}
