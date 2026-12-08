// External API: Open Library (https://openlibrary.org/dev/docs/api/books). No key needed.
// Used by librarians to fill in book details and covers from an ISBN.
// [Topic: Promises] This function uses a .then() / .catch() / .finally() chain on purpose.
import { config } from '../config.js';
import { HttpError } from '../utils/httpError.js';
import { normalizeIsbn } from './rules.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // book details rarely change: keep them for a day
const cache = new Map();

export const clearIsbnCache = () => cache.clear();

export const coverUrlFor = (isbn, size = 'M') => `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg`;

/** Keeps only the fields the system needs from Open Library's large response. */
export function mapOpenLibraryBook(isbn, raw) {
  const year = Number(String(raw.publish_date ?? '').match(/\d{4}/)?.[0]) || null;
  return {
    isbn,
    title: raw.title ?? '',
    author: (raw.authors ?? []).map((a) => a.name).join(', ') || 'Unknown',
    publisher: raw.publishers?.[0]?.name ?? null,
    year,
    coverUrl: raw.cover ? coverUrlFor(isbn) : null,
    subjects: (raw.subjects ?? []).slice(0, 5).map((s) => s.name),
    source: 'Open Library',
  };
}

export function lookupIsbn(rawIsbn, { now = Date.now() } = {}) {
  let isbn;
  try {
    isbn = normalizeIsbn(String(rawIsbn ?? ''));
  } catch (err) {
    return Promise.reject(new HttpError(400, err.message));
  }

  const hit = cache.get(isbn);
  if (hit && hit.expires > now) return Promise.resolve({ ...hit.data, cached: true });

  const url = `${config.openLibraryBase}/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`;
  const started = Date.now();

  return fetch(url, {
    signal: AbortSignal.timeout(5000),
    headers: { 'User-Agent': 'PSU-ELEC3-LibrarySystem/1.0 (class project)' },
  })
    .then((res) => {
      if (res.status === 429) throw new HttpError(503, 'Open Library is busy right now. Wait a minute and try again.');
      if (!res.ok) throw new HttpError(502, `Open Library returned an error (${res.status}). Type the details manually.`);
      return res.json();
    })
    .then((json) => {
      const raw = json[`ISBN:${isbn}`];
      if (!raw) throw new HttpError(404, 'Open Library has no book with that ISBN. Type the details manually.');
      const data = mapOpenLibraryBook(isbn, raw);
      cache.set(isbn, { data, expires: now + CACHE_TTL_MS });
      return { ...data, cached: false };
    })
    .catch((err) => {
      if (err instanceof HttpError) throw err;
      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        throw new HttpError(504, 'Open Library took too long to answer. Try again or type the details manually.');
      }
      throw new HttpError(502, 'Open Library cannot be reached right now. Type the details manually.');
    })
    .finally(() => {
      if (config.env !== 'test') console.log(`[open-library] ISBN ${isbn} lookup took ${Date.now() - started} ms`);
    });
}
