// Sample data. Run again any time with:  npm run seed   (it clears and reloads every table)
// All names and emails are made up. Passwords are stored hashed (scrypt).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, withTransaction } from './database.js';
import { hashPassword } from '../services/auth.js';
import { coverUrlFor } from '../services/openLibrary.js';
import { config } from '../config.js';
import { computeDueDate, computeFine, computeOverdueDays, DAY_MS, normalizeIsbn } from '../services/rules.js';
import { buildOverdueNotice } from '../services/noticeService.js';

export const SAMPLE_PASSWORDS = { student: 'Student123', librarian: 'Librarian123' };

const FIRST = ['Juan', 'Maria', 'Jose', 'Ana', 'Mark', 'Kristine', 'Paolo', 'Liza', 'Carlo', 'Bea', 'Miguel', 'Joy',
  'Rafael', 'Camille', 'Andrei', 'Nicole', 'Gabriel', 'Patricia', 'Lorenzo', 'Angelica', 'Emman', 'Trisha',
  'Vincent', 'Rhea', 'Jerome', 'Shiela', 'Arvin', 'Danica', 'Kevin', 'Mae', 'Noel', 'Grace', 'Ramon', 'Ella',
  'Bryan', 'Hazel', 'Dennis', 'Irene', 'Marvin', 'Faith'];
const LAST = ['Dela Cruz', 'Santos', 'Reyes', 'Bautista', 'Garcia', 'Mendoza', 'Ramos', 'Aquino', 'Villanueva',
  'Castillo', 'Navarro', 'Flores', 'Domingo', 'Soriano', 'Valdez', 'Gonzales', 'Fernandez', 'Lopez', 'Tolentino',
  'Pascual', 'Manalo', 'Salazar', 'Cruz', 'Agustin', 'Mercado', 'Ocampo', 'De Leon', 'Rivera', 'Torres', 'Ignacio',
  'Rosario', 'Del Mundo', 'Sison', 'Galang', 'Marquez', 'Padilla', 'Javier', 'Corpuz', 'Abad', 'Estrada'];

// [isbn, title, author, publisher, year, category, shelf]
const BOOKS = [
  ['9780132350884', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', 2008, 'Computing', 'CS-01'],
  ['9781593279509', 'Eloquent JavaScript (3rd ed.)', 'Marijn Haverbeke', 'No Starch Press', 2018, 'Computing', 'CS-01'],
  ['9780596517748', 'JavaScript: The Good Parts', 'Douglas Crockford', "O'Reilly Media", 2008, 'Computing', 'CS-01'],
  ['9780135957059', 'The Pragmatic Programmer (20th Anniversary ed.)', 'David Thomas, Andrew Hunt', 'Addison-Wesley', 2019, 'Computing', 'CS-02'],
  ['9780201633610', 'Design Patterns', 'Erich Gamma, Richard Helm, Ralph Johnson, John Vlissides', 'Addison-Wesley', 1994, 'Computing', 'CS-02'],
  ['9780262033848', 'Introduction to Algorithms (3rd ed.)', 'Thomas H. Cormen et al.', 'MIT Press', 2009, 'Computing', 'CS-02'],
  ['9781449373320', 'Designing Data-Intensive Applications', 'Martin Kleppmann', "O'Reilly Media", 2017, 'Computing', 'CS-03'],
  ['9780134685991', 'Effective Java (3rd ed.)', 'Joshua Bloch', 'Addison-Wesley', 2018, 'Computing', 'CS-03'],
  ['9780131103627', 'The C Programming Language (2nd ed.)', 'Brian W. Kernighan, Dennis M. Ritchie', 'Prentice Hall', 1988, 'Computing', 'CS-03'],
  ['9780596007126', 'Head First Design Patterns', 'Eric Freeman, Elisabeth Robson', "O'Reilly Media", 2004, 'Computing', 'CS-04'],
  ['9780735619678', 'Code Complete (2nd ed.)', 'Steve McConnell', 'Microsoft Press', 2004, 'Computing', 'CS-04'],
  ['9780134757599', 'Refactoring (2nd ed.)', 'Martin Fowler', 'Addison-Wesley', 2018, 'Computing', 'CS-04'],
  ['9780132126953', 'Computer Networks (5th ed.)', 'Andrew S. Tanenbaum, David J. Wetherall', 'Pearson', 2010, 'Computing', 'CS-05'],
  ['9781118063330', 'Operating System Concepts (9th ed.)', 'Abraham Silberschatz et al.', 'Wiley', 2012, 'Computing', 'CS-05'],
  ['9780073523323', 'Database System Concepts (6th ed.)', 'Abraham Silberschatz, Henry F. Korth, S. Sudarshan', 'McGraw-Hill', 2010, 'Computing', 'CS-05'],
  ['9780201835953', 'The Mythical Man-Month', 'Frederick P. Brooks Jr.', 'Addison-Wesley', 1995, 'Business', 'BU-01'],
  ['9780307887894', 'The Lean Startup', 'Eric Ries', 'Crown Business', 2011, 'Business', 'BU-01'],
  ['9780374533557', 'Thinking, Fast and Slow', 'Daniel Kahneman', 'Farrar, Straus and Giroux', 2013, 'Self-help', 'SH-01'],
  ['9780735211292', 'Atomic Habits', 'James Clear', 'Avery', 2018, 'Self-help', 'SH-01'],
  ['9780062316097', 'Sapiens: A Brief History of Humankind', 'Yuval Noah Harari', 'Harper', 2015, 'History', 'HI-01'],
  ['9780143039693', 'Noli Me Tangere', 'José Rizal', 'Penguin Classics', 2006, 'Filipiniana', 'FI-01'],
  ['9780143106395', 'El Filibusterismo', 'José Rizal', 'Penguin Classics', 2011, 'Filipiniana', 'FI-01'],
  ['9780061120084', 'To Kill a Mockingbird', 'Harper Lee', 'Harper Perennial', 2006, 'Fiction', 'FC-01'],
  ['9780451524935', 'Nineteen Eighty-Four', 'George Orwell', 'Signet Classics', 1961, 'Fiction', 'FC-01'],
  ['9780743273565', 'The Great Gatsby', 'F. Scott Fitzgerald', 'Scribner', 2004, 'Fiction', 'FC-02'],
  ['9780547928227', 'The Hobbit', 'J. R. R. Tolkien', 'Houghton Mifflin Harcourt', 2012, 'Fiction', 'FC-02'],
  ['9780316769488', 'The Catcher in the Rye', 'J. D. Salinger', 'Little, Brown', 1991, 'Fiction', 'FC-02'],
  ['9780140449136', 'Crime and Punishment', 'Fyodor Dostoevsky', 'Penguin Classics', 2003, 'Fiction', 'FC-03'],
  ['9780262510875', 'Structure and Interpretation of Computer Programs (2nd ed.)', 'Harold Abelson, Gerald Jay Sussman', 'MIT Press', 1996, 'Computing', 'CS-06'],
  ['9780201485677', 'Refactoring: Improving the Design of Existing Code', 'Martin Fowler', 'Addison-Wesley', 1999, 'Computing', 'CS-06'],
];

/** Small seeded random generator, so `npm run seed` gives the same data every time. */
function makeRandom(seed = 12) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const slug = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '');

// LIBRARIAN_EMAIL / STUDENT_EMAIL (and _NAME) in .env or on Render give the first librarian and the
// first student a real Gmail login that survives every reseed (Render's free plan starts with an
// empty database after a restart). Everyone else keeps a made-up address that is never emailed.
export const mainLibrarianEmail = () => config.librarianEmail || 'emman.manalo@library.example.edu';
export const mainStudentEmail = () => config.studentEmail || 'juan.delacruz@students.example.edu';

async function buildUsers() {
  const users = [];
  for (let i = 0; i < 40; i++) {
    const role = i < 20 ? 'student' : 'librarian';
    const first = FIRST[i];
    const last = LAST[i];
    const domain = role === 'student' ? 'students.example.edu' : 'library.example.edu';
    users.push({
      name: `${first} ${last}`,
      email: `${slug(first)}.${slug(last)}@${domain}`,
      role,
      idNumber: role === 'student' ? `2023-${String(i + 1).padStart(5, '0')}` : `LIB-${String(i - 19).padStart(3, '0')}`,
      passwordHash: await hashPassword(SAMPLE_PASSWORDS[role]),
    });
  }
  if (config.studentEmail) {
    users[0].email = config.studentEmail.toLowerCase();
    if (config.studentName) users[0].name = config.studentName;
    if (config.studentPassword) users[0].passwordHash = await hashPassword(config.studentPassword);
  }
  if (config.librarianEmail) {
    users[20].email = config.librarianEmail.toLowerCase();
    if (config.librarianName) users[20].name = config.librarianName;
    if (config.librarianPassword) users[20].passwordHash = await hashPassword(config.librarianPassword);
  }
  return users;
}

export async function clearDatabase(db) {
  await db.exec('DELETE FROM notices; DELETE FROM loans; DELETE FROM copies; DELETE FROM books; DELETE FROM users;');
  await db.exec("DELETE FROM sqlite_sequence WHERE name IN ('notices','loans','copies','books','users');");
}

export async function seedDatabase(db, { now = new Date() } = {}) {
  const rand = makeRandom();
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const users = await buildUsers(); // hashing is async, done before the transaction

  return withTransaction(db, async (tx) => {
    await clearDatabase(tx);

    const userIds = [];
    for (const u of users) {
      const r = await tx.run('INSERT INTO users (name, email, password_hash, role, id_number) VALUES (?, ?, ?, ?, ?)',
        u.name, u.email, u.passwordHash, u.role, u.idNumber);
      userIds.push({ id: r.lastID, ...u });
    }
    const students = userIds.filter((u) => u.role === 'student');
    const librarians = userIds.filter((u) => u.role === 'librarian');

    const copies = [];
    let accession = 1;
    for (const [index, [isbn, title, author, publisher, year, category, shelf]] of BOOKS.entries()) {
      normalizeIsbn(isbn); // throws if a sample ISBN is mistyped
      const r = await tx.run('INSERT INTO books (isbn, title, author, publisher, year, category, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
        isbn, title, author, publisher, year, category, coverUrlFor(isbn));
      const count = index < 12 ? 3 : 2; // popular titles get more copies
      for (let c = 0; c < count; c++) {
        const accessionNo = `ACC-${String(accession++).padStart(5, '0')}`;
        const cr = await tx.run('INSERT INTO copies (book_id, accession_no, shelf, status) VALUES (?, ?, ?, ?)',
          r.lastID, accessionNo, shelf, 'available');
        copies.push({ id: cr.lastID, bookIndex: index });
      }
    }
    // One copy is marked lost and one under repair, so every status appears.
    await tx.run("UPDATE copies SET status = 'lost' WHERE id = ?", copies.at(-1).id);
    await tx.run("UPDATE copies SET status = 'repair' WHERE id = ?", copies.at(-3).id);
    const usable = copies.slice(0, -3).concat(copies.at(-2));

    // Popular books are picked more often, so the most-borrowed report has a clear ranking.
    const weightedCopy = (free) => {
      const popular = free.filter((c) => c.bookIndex < 8);
      return rand() < 0.6 && popular.length ? pick(popular) : pick(free);
    };

    const loans = [];
    const openCopyIds = new Set();
    const addLoan = async ({ student, borrowedAt, returnedAt, finePaid }) => {
      const free = usable.filter((c) => !openCopyIds.has(c.id));
      const copy = weightedCopy(free);
      const dueAt = computeDueDate(borrowedAt, 7);
      let fine = 0;
      if (returnedAt) fine = computeFine(computeOverdueDays(dueAt, returnedAt));
      else openCopyIds.add(copy.id);
      const paid = returnedAt ? (fine === 0 || finePaid ? 1 : 0) : 0;
      const r = await tx.run(
        `INSERT INTO loans (copy_id, user_id, borrowed_at, due_at, returned_at, fine_amount, fine_paid, fine_paid_at, processed_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        copy.id, student.id, borrowedAt.toISOString(), dueAt.toISOString(), returnedAt?.toISOString() ?? null,
        fine, paid, paid && fine > 0 ? returnedAt.toISOString() : null, pick(librarians).id,
      );
      if (!returnedAt) await tx.run("UPDATE copies SET status = 'borrowed' WHERE id = ?", copy.id);
      loans.push({ id: r.lastID, student, borrowedAt, dueAt, returnedAt, fine });
    };
    // A time d days ago, during library hours (9 AM to 5 PM Philippine time = 01:00 to 09:00 UTC).
    const daysAgo = (d) => {
      const t = new Date(now.getTime() - d * DAY_MS);
      t.setUTCHours(1 + Math.floor(rand() * 8), Math.floor(rand() * 60), 0, 0);
      return t > now ? new Date(now.getTime() - 3600 * 1000) : t; // never in the future
    };

    // 32 returned loans over the last 90 days (some late, some fines unpaid)
    for (let i = 0; i < 32; i++) {
      const borrowedDaysAgo = 20 + Math.floor(rand() * 70);
      const keptDays = 2 + Math.floor(rand() * 13); // 2 to 14 days, so some are late
      const borrowedAt = daysAgo(borrowedDaysAgo);
      const returnedAt = new Date(borrowedAt.getTime() + keptDays * DAY_MS + 3 * 3600 * 1000);
      await addLoan({ student: students[(i * 7) % 20], borrowedAt, returnedAt, finePaid: rand() < 0.6 });
    }
    // 12 open loans that are not yet due
    for (let i = 0; i < 12; i++) {
      await addLoan({ student: students[i % 10], borrowedAt: daysAgo(Math.floor(rand() * 6)) });
    }
    // 8 overdue loans, for students 11 to 18
    for (let i = 0; i < 8; i++) {
      await addLoan({ student: students[10 + i], borrowedAt: daysAgo(9 + Math.floor(rand() * 20)) });
    }

    // Notices: a first notice 1 day after the due date and a reminder 4 days after,
    // for every late loan (returned late or still out), if that day has already passed.
    let noticeCount = 0;
    for (const loan of loans) {
      const lateUntil = loan.returnedAt ?? now;
      if (lateUntil <= loan.dueAt) continue;
      const book = await tx.get(
        'SELECT b.title, c.accession_no FROM loans l JOIN copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id WHERE l.id = ?',
        loan.id,
      );
      for (const afterDays of [1, 4]) {
        const sentAt = new Date(loan.dueAt.getTime() + afterDays * DAY_MS);
        if (sentAt > lateUntil) continue;
        const overdueDays = computeOverdueDays(loan.dueAt, sentAt);
        const { subject, message } = buildOverdueNotice({
          ...book, borrower_name: loan.student.name, due_at: loan.dueAt.toISOString(), overdueDays, fine: computeFine(overdueDays),
        });
        await tx.run(
          'INSERT INTO notices (loan_id, user_id, channel, status, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          loan.id, loan.student.id, 'file', 'simulated', subject, message, sentAt.toISOString(),
        );
        noticeCount += 1;
      }
    }

    return {
      users: { student: students.length, librarian: librarians.length },
      books: BOOKS.length,
      copies: copies.length,
      loans: loans.length,
      notices: noticeCount,
    };
  });
}

export async function seedIfEmpty(db) {
  const { n } = await db.get('SELECT COUNT(*) AS n FROM users');
  if (n > 0) return null;
  return seedDatabase(db);
}

// Run directly: npm run seed
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const db = await openDatabase();
  const counts = await seedDatabase(db);
  console.log('Sample data loaded:', counts);
  console.log(`Test logins -> student: ${mainStudentEmail()} / ${SAMPLE_PASSWORDS.student}`);
  console.log(`               librarian: ${mainLibrarianEmail()} / ${SAMPLE_PASSWORDS.librarian}`);
  await db.close();
}
