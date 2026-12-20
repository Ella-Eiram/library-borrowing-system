// LIBRARIAN_EMAIL and STUDENT_EMAIL give the main demo accounts a real Gmail login that survives every reseed.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.LIBRARIAN_EMAIL = 'Library.Demo@Gmail.com';
process.env.LIBRARIAN_NAME = 'Rhuella Untalan';
process.env.STUDENT_EMAIL = 'demo.student@gmail.com';
process.env.LIBRARIAN_PASSWORD = 'MyLibrary#2026';
const { openDatabase } = await import('../src/db/database.js');
const { seedDatabase, mainLibrarianEmail, mainStudentEmail } = await import('../src/db/seed.js');
const { verifyPassword } = await import('../src/services/auth.js');

test('the main librarian gets the email and name from the settings', async () => {
  const db = await openDatabase(':memory:');
  await seedDatabase(db);
  const lib = await db.get("SELECT name, email, role, id_number FROM users WHERE id_number = 'LIB-001'");
  assert.deepEqual(lib, { name: 'Rhuella Untalan', email: 'library.demo@gmail.com', role: 'librarian', id_number: 'LIB-001' });
  assert.equal(mainLibrarianEmail(), 'Library.Demo@Gmail.com');
  const others = await db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'librarian' AND email LIKE '%@library.example.edu'");
  assert.equal(others.n, 19); // the other 19 sample librarians are unchanged
  const student = await db.get("SELECT name, email, role FROM users WHERE id_number = '2023-00001'");
  assert.deepEqual(student, { name: 'Juan Dela Cruz', email: 'demo.student@gmail.com', role: 'student' });
  assert.equal(mainStudentEmail(), 'demo.student@gmail.com');
  const hash = (await db.get("SELECT password_hash AS h FROM users WHERE id_number = 'LIB-001'")).h;
  assert.equal(await verifyPassword('MyLibrary#2026', hash), true); // private password, not the public sample one
  assert.equal(await verifyPassword('Librarian123', hash), false);
  await db.close();
});
