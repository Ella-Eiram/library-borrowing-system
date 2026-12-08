// API endpoints: the app starts on a free test port with an in-memory database, and we call it with fetch.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { seedDatabase, SAMPLE_PASSWORDS } from '../src/db/seed.js';

let server;
let base;
let db;
const tokens = {};

async function api(method, path, { body, as } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (as) headers.authorization = `Bearer ${tokens[as]}`;
  const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  db = await openDatabase(':memory:');
  await seedDatabase(db);
  server = createApp({ db }).listen(0); // port 0 = any free port
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;

  const lib = await api('POST', '/auth/login', { body: { email: 'emman.manalo@library.example.edu', password: SAMPLE_PASSWORDS.librarian } });
  tokens.librarian = lib.body.token;
  const stu = await api('POST', '/auth/login', { body: { email: 'juan.delacruz@students.example.edu', password: SAMPLE_PASSWORDS.student } });
  tokens.student = stu.body.token;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

describe('auth', () => {
  test('POST /auth/register creates a student (201)', async () => {
    const r = await api('POST', '/auth/register', { body: { name: 'New Student', email: 'new.student@students.example.edu', password: 'Newpass123' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.user.role, 'student');
    assert.equal(r.body.user.password_hash, undefined);
  });
  test('POST /auth/register rejects a weak password (400)', async () => {
    const r = await api('POST', '/auth/register', { body: { name: 'X Y', email: 'x@students.example.edu', password: 'short' } });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /Password/);
  });
  test('POST /auth/register with a used email (409)', async () => {
    const r = await api('POST', '/auth/register', { body: { name: 'Juan Again', email: 'juan.delacruz@students.example.edu', password: 'Another123' } });
    assert.equal(r.status, 409);
  });
  test('wrong password (401)', async () => {
    const r = await api('POST', '/auth/login', { body: { email: 'juan.delacruz@students.example.edu', password: 'nope12345' } });
    assert.equal(r.status, 401);
  });
  test('no token (401) and wrong role (403)', async () => {
    assert.equal((await api('GET', '/loans')).status, 401);
    assert.equal((await api('GET', '/users', { as: 'student' })).status, 403);
  });
});

describe('books', () => {
  test('GET /books lists the catalog (200)', async () => {
    const r = await api('GET', '/books', { as: 'student' });
    assert.equal(r.status, 200);
    assert.ok(r.body.length >= 20);
  });
  test('GET /books/:id unknown id (404)', async () => {
    const r = await api('GET', '/books/9999', { as: 'student' });
    assert.equal(r.status, 404);
    assert.deepEqual(Object.keys(r.body), ['error']);
  });
  test('POST /books validates input (400)', async () => {
    const r = await api('POST', '/books', { as: 'librarian', body: { title: '', category: 'Cooking' } });
    assert.equal(r.status, 400);
    assert.ok(r.body.fields.title && r.body.fields.category);
  });
  test('POST, PUT, DELETE /books (201, 200, 204)', async () => {
    const created = await api('POST', '/books', {
      as: 'librarian', body: { title: 'Test Book', author: 'A. Writer', category: 'Reference', isbn: '9780131103627', copies: 2 },
    });
    // That ISBN is already in the sample data, so the API answers 409
    assert.equal(created.status, 409);
    const ok = await api('POST', '/books', { as: 'librarian', body: { title: 'Test Book', author: 'A. Writer', category: 'Reference', copies: 2 } });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.copies.length, 2);
    const updated = await api('PUT', `/books/${ok.body.id}`, { as: 'librarian', body: { title: 'Test Book (2nd ed.)' } });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Test Book (2nd ed.)');
    assert.equal((await api('DELETE', `/books/${ok.body.id}`, { as: 'librarian' })).status, 204);
    assert.equal((await api('GET', `/books/${ok.body.id}`, { as: 'librarian' })).status, 404);
  });
  test('students cannot add books (403)', async () => {
    const r = await api('POST', '/books', { as: 'student', body: { title: 'X', author: 'Y', category: 'Fiction' } });
    assert.equal(r.status, 403);
  });
});

describe('borrow, return and pay (main workflow)', () => {
  test('a student borrows a book; it is due in 7 days (201)', async () => {
    const book = (await api('GET', '/books?available=true', { as: 'student' })).body.find((b) => b.availableCopies > 1);
    const r = await api('POST', '/loans', { as: 'student', body: { bookId: book.id } });
    assert.equal(r.status, 201);
    assert.equal(r.body.status, 'active');
    const days = (new Date(r.body.due_at) - new Date(r.body.borrowed_at)) / 86400000;
    assert.equal(days, 7);
  });
  test('the limit of 3 books is enforced (409)', async () => {
    // Juan had 2 sample loans + 1 above = 3
    const book = (await api('GET', '/books?available=true', { as: 'student' })).body[0];
    const r = await api('POST', '/loans', { as: 'student', body: { bookId: book.id } });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /limit 3/);
  });
  test('POST /loans without a book (400)', async () => {
    assert.equal((await api('POST', '/loans', { as: 'student', body: {} })).status, 400);
  });
  test('a student with an overdue book is blocked (409)', async () => {
    const overdue = (await api('GET', '/loans?status=overdue', { as: 'librarian' })).body[0];
    const book = (await api('GET', '/books?available=true', { as: 'librarian' })).body[0];
    const r = await api('POST', '/loans', { as: 'librarian', body: { bookId: book.id, userId: overdue.user_id } });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /overdue/);
  });
  test('returning an overdue book computes the fine, then the fine is paid', async () => {
    const overdue = (await api('GET', '/loans?status=overdue', { as: 'librarian' })).body[0];
    const returned = await api('PATCH', `/loans/${overdue.id}/return`, { as: 'librarian' });
    assert.equal(returned.status, 200);
    assert.equal(returned.body.status, 'returned');
    assert.equal(returned.body.fine, Math.min(overdue.overdueDays * 5, 200));
    assert.equal((await api('PATCH', `/loans/${overdue.id}/return`, { as: 'librarian' })).status, 409);
    const paid = await api('PATCH', `/loans/${overdue.id}/pay`, { as: 'librarian' });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.finePaid, true);
  });
  test('a student sees only their own loans', async () => {
    const r = await api('GET', '/loans', { as: 'student' });
    const me = await api('GET', '/auth/me', { as: 'student' });
    assert.ok(r.body.every((l) => l.user_id === me.body.user.id));
  });
  test('unknown loan (404) and invalid status filter (400)', async () => {
    assert.equal((await api('PATCH', '/loans/99999/return', { as: 'librarian' })).status, 404);
    assert.equal((await api('GET', '/loans?status=lost', { as: 'librarian' })).status, 400);
  });
});

describe('reports and notices', () => {
  test('GET /reports/most-borrowed (200)', async () => {
    const r = await api('GET', '/reports/most-borrowed?limit=5', { as: 'librarian' });
    assert.equal(r.status, 200);
    assert.equal(r.body[0].rank, 1);
  });
  test('GET /reports/most-borrowed with a bad date (400)', async () => {
    assert.equal((await api('GET', '/reports/most-borrowed?from=yesterday', { as: 'librarian' })).status, 400);
  });
  test('GET /notices for a student returns only their notices', async () => {
    const r = await api('GET', '/notices', { as: 'student' });
    assert.equal(r.status, 200);
    const me = await api('GET', '/auth/me', { as: 'student' });
    assert.ok(r.body.every((n) => n.userId === me.body.user.id));
  });
  test('unknown API route (404 JSON)', async () => {
    const r = await api('GET', '/nothing-here');
    assert.equal(r.status, 404);
    assert.ok(r.body.error);
  });
});
