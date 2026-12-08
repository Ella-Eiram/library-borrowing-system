// Input validation for every POST/PUT/PATCH body. Each function returns a clean object
// or throws HttpError(400) with a message the user can act on.
import { badRequest } from './httpError.js';
import { normalizeIsbn } from '../services/rules.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const ROLES = ['student', 'librarian'];
export const CATEGORIES = [
  'Computing', 'Mathematics', 'Science', 'Fiction', 'Filipiniana', 'History', 'Business', 'Self-help', 'Reference',
];
export const COPY_STATUSES = ['available', 'borrowed', 'lost', 'repair'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Collects all problems first, then throws once, so the form can show every message. */
function finish(errors, data) {
  const fields = Object.keys(errors);
  if (fields.length) throw badRequest(errors[fields[0]], errors);
  return data;
}

export function validateId(value, label = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`${label} must be a positive whole number`);
  return id;
}

export function validateRegistration(body = {}, { allowRole = false } = {}) {
  const errors = {};
  const name = text(body.name);
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const idNumber = text(body.idNumber);
  const role = allowRole ? text(body.role) || 'student' : 'student';

  if (name.length < 2) errors.name = 'Name must have at least 2 characters';
  else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer';
  if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Password must have at least 8 characters';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must contain at least one letter and one number';
  }
  if (!ROLES.includes(role)) errors.role = `Role must be one of: ${ROLES.join(', ')}`;
  if (idNumber && !/^[A-Za-z0-9-]{3,20}$/.test(idNumber)) {
    errors.idNumber = 'ID number may only use letters, numbers and dashes (3 to 20 characters)';
  }
  return finish(errors, { name, email, password, role, idNumber: idNumber || null });
}

export function validateUserUpdate(body = {}, { allowRole = false } = {}) {
  const errors = {};
  const data = {};
  if (body.name !== undefined) {
    data.name = text(body.name);
    if (data.name.length < 2 || data.name.length > 80) errors.name = 'Name must have 2 to 80 characters';
  }
  if (body.email !== undefined) {
    data.email = text(body.email).toLowerCase();
    if (!EMAIL_RE.test(data.email)) errors.email = 'Enter a valid email address';
  }
  if (body.idNumber !== undefined) {
    data.idNumber = text(body.idNumber) || null;
    if (data.idNumber && !/^[A-Za-z0-9-]{3,20}$/.test(data.idNumber)) {
      errors.idNumber = 'ID number may only use letters, numbers and dashes (3 to 20 characters)';
    }
  }
  if (body.password !== undefined && body.password !== '') {
    data.password = String(body.password);
    if (data.password.length < 8 || !/[A-Za-z]/.test(data.password) || !/\d/.test(data.password)) {
      errors.password = 'Password must have at least 8 characters with a letter and a number';
    }
  }
  if (body.role !== undefined) {
    if (!allowRole) errors.role = 'Only librarians can change roles';
    else if (!ROLES.includes(body.role)) errors.role = `Role must be one of: ${ROLES.join(', ')}`;
    else data.role = body.role;
  }
  if (!Object.keys(data).length && !Object.keys(errors).length) errors.body = 'Nothing to update';
  return finish(errors, data);
}

export function validateLogin(body = {}) {
  const errors = {};
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email) errors.email = 'Email is required';
  if (!password) errors.password = 'Password is required';
  return finish(errors, { email, password });
}

export function validateBook(body = {}, { partial = false } = {}) {
  const errors = {};
  const data = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('title')) {
    data.title = text(body.title);
    if (!data.title) errors.title = 'Title is required';
    else if (data.title.length > 200) errors.title = 'Title must be 200 characters or fewer';
  }
  if (!partial || has('author')) {
    data.author = text(body.author);
    if (!data.author) errors.author = 'Author is required';
  }
  if (!partial || has('category')) {
    data.category = text(body.category);
    if (!CATEGORIES.includes(data.category)) errors.category = `Category must be one of: ${CATEGORIES.join(', ')}`;
  }
  if (has('isbn') && text(String(body.isbn ?? ''))) {
    try {
      data.isbn = normalizeIsbn(String(body.isbn));
    } catch (err) {
      errors.isbn = err.message;
    }
  } else if (has('isbn')) data.isbn = null;
  if (has('publisher')) data.publisher = text(body.publisher) || null;
  if (has('year') && body.year !== '' && body.year !== null) {
    const year = Number(body.year);
    const max = new Date().getFullYear() + 1;
    if (!Number.isInteger(year) || year < 1450 || year > max) errors.year = `Year must be between 1450 and ${max}`;
    else data.year = year;
  } else if (has('year')) data.year = null;
  if (has('coverUrl')) {
    const url = text(body.coverUrl);
    if (url && !/^https:\/\/covers\.openlibrary\.org\//.test(url)) errors.coverUrl = 'Cover must come from covers.openlibrary.org';
    else data.coverUrl = url || null;
  }
  if (has('copies')) {
    const copies = Number(body.copies);
    if (!Number.isInteger(copies) || copies < 0 || copies > 20) errors.copies = 'Copies must be a whole number from 0 to 20';
    else data.copies = copies;
  }
  if (partial && !Object.keys(data).length && !Object.keys(errors).length) errors.body = 'Nothing to update';
  return finish(errors, data);
}

export function validateCopy(body = {}, { partial = false } = {}) {
  const errors = {};
  const data = {};
  if (!partial || body.shelf !== undefined) {
    data.shelf = text(body.shelf);
    if (!data.shelf) errors.shelf = 'Shelf location is required (for example CS-01)';
    else if (data.shelf.length > 20) errors.shelf = 'Shelf must be 20 characters or fewer';
  }
  if (body.status !== undefined) {
    if (!COPY_STATUSES.includes(body.status) || body.status === 'borrowed') {
      errors.status = 'Status must be available, lost or repair (borrowed is set by a loan)';
    } else data.status = body.status;
  }
  if (partial && !Object.keys(data).length && !Object.keys(errors).length) errors.body = 'Nothing to update';
  return finish(errors, data);
}

export function validateLoanRequest(body = {}, { isLibrarian }) {
  const errors = {};
  const bookId = Number(body.bookId);
  if (!Number.isInteger(bookId) || bookId < 1) errors.bookId = 'Choose a book to borrow';
  let userId;
  if (isLibrarian) {
    userId = Number(body.userId);
    if (!Number.isInteger(userId) || userId < 1) errors.userId = 'Choose the student who is borrowing';
  }
  return finish(errors, { bookId, userId });
}
