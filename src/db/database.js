// Opens the SQLite database and creates the tables.
// [Topic: async vs sync] All queries go through the async `sqlite` wrapper so request handlers
// never block the event loop. The only sync calls (mkdirSync, readFileSync) run once at startup.
import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

// fileURLToPath also works on Windows (C:\...) paths.
const SCHEMA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export async function openDatabase(filename = config.dbFile) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = await open({ filename, driver: sqlite3.Database });
  await db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  await db.exec('PRAGMA foreign_keys = ON;');
  // Older databases were made before notices had an "error" column: add it once.
  const cols = await db.all('PRAGMA table_info(notices)');
  if (!cols.some((c) => c.name === 'error')) await db.exec('ALTER TABLE notices ADD COLUMN error TEXT');
  return db;
}

// One SQLite connection is shared, so transactions are queued one after another.
let queue = Promise.resolve();

/** Runs `work(db)` inside BEGIN/COMMIT; rolls back if it throws. */
export function withTransaction(db, work) {
  const run = async () => {
    await db.exec('BEGIN IMMEDIATE');
    try {
      const result = await work(db);
      await db.exec('COMMIT');
      return result;
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {}); // keep the queue alive after a failure
  return next;
}
