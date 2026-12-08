// External API: the real fetch is replaced with a mock, so tests never depend on the internet.
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearIsbnCache, lookupIsbn, mapOpenLibraryBook } from '../src/services/openLibrary.js';

const ISBN = '9780132350884';
const sample = {
  [`ISBN:${ISBN}`]: {
    title: 'Clean Code',
    authors: [{ name: 'Robert C. Martin' }],
    publishers: [{ name: 'Prentice Hall' }],
    publish_date: '2008',
    cover: { medium: 'x' },
    subjects: [{ name: 'Agile software development' }],
  },
};
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => clearIsbnCache());
afterEach(() => mock.restoreAll());

describe('lookupIsbn (Open Library)', () => {
  test('resolves with only the fields the system needs', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => jsonResponse(sample));
    const book = await lookupIsbn('978-0-13-235088-4');
    assert.equal(book.title, 'Clean Code');
    assert.equal(book.author, 'Robert C. Martin');
    assert.equal(book.year, 2008);
    assert.match(book.coverUrl, /covers\.openlibrary\.org\/b\/isbn\/9780132350884-M\.jpg/);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('second lookup comes from the cache (no second API call)', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => jsonResponse(sample));
    await lookupIsbn(ISBN);
    const again = await lookupIsbn(ISBN);
    assert.equal(again.cached, true);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('rejects with 404 when Open Library does not know the ISBN', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({}));
    await assert.rejects(lookupIsbn(ISBN), (err) => err.status === 404);
  });

  test('rejects with 502 and a friendly message when the API is down', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({ error: 'down' }, 500));
    await assert.rejects(lookupIsbn(ISBN), (err) => err.status === 502 && /manually/.test(err.message));
  });

  test('rejects with 504 on a timeout', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    });
    await assert.rejects(lookupIsbn(ISBN), (err) => err.status === 504);
  });

  test('rejects an invalid ISBN without calling the API', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => jsonResponse(sample));
    await assert.rejects(lookupIsbn('12345'), (err) => err.status === 400);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});

describe('mapOpenLibraryBook', () => {
  test('boundary: missing optional fields become safe defaults', () => {
    const book = mapOpenLibraryBook(ISBN, { title: 'X' });
    assert.deepEqual([book.author, book.publisher, book.year, book.coverUrl], ['Unknown', null, null, null]);
  });
});
