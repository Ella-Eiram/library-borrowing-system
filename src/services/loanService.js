// Main workflow: borrow a book, return it, pay the fine.
// Controllers call these functions; they combine the rules (rules.js) with the database (models).
import { config } from '../config.js';
import { withTransaction } from '../db/database.js';
import * as Books from '../models/bookModel.js';
import * as Loans from '../models/loanModel.js';
import * as Users from '../models/userModel.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { libraryEvents } from './events.js';
import { sendBorrowReceipt, sendReturnReceipt } from './noticeService.js';
import {
  checkBorrowEligibility, computeDueDate, computeFine, computeOverdueDays, describeLoan, summarizeFines,
} from './rules.js';

const policy = config.policy;

/** Loans with status/fine fields, optionally filtered by status ('active' | 'overdue' | 'returned' | 'unpaid'). */
export async function getLoans(db, { userId, status, q } = {}, asOf = new Date()) {
  const open = status === 'active' || status === 'overdue' ? true : status === 'returned' ? false : undefined;
  const rows = await Loans.listLoans(db, { userId, open, q });
  const loans = rows.map((row) => describeLoan(row, asOf, policy));
  if (status === 'unpaid') return loans.filter((l) => l.fine > 0 && !l.finePaid);
  return status ? loans.filter((l) => l.status === status) : loans;
}

export async function getLoan(db, id, user, asOf = new Date()) {
  const row = await Loans.findLoanById(db, id);
  if (!row) throw notFound(`Loan #${id} was not found.`);
  if (user.role === 'student' && row.user_id !== user.id) throw forbidden('You can only view your own loans.');
  return describeLoan(row, asOf, policy);
}

/** What a student owes and whether they may borrow. */
export async function getBorrowerStanding(db, userId, asOf = new Date()) {
  const loans = await getLoans(db, { userId }, asOf);
  const open = loans.filter((l) => l.status !== 'returned');
  const overdue = open.filter((l) => l.status === 'overdue');
  const unpaidReturned = loans.filter((l) => l.status === 'returned' && !l.finePaid);
  const fines = summarizeFines(loans);
  const unpaidFines = summarizeFines(unpaidReturned).unpaid;
  const eligibility = checkBorrowEligibility(
    { activeLoans: open.length, overdueLoans: overdue.length, unpaidFines },
    policy,
  );
  return { activeLoans: open.length, overdueLoans: overdue.length, unpaidFines, accruingFines: summarizeFines(overdue).total, fines, ...eligibility };
}

export async function borrowBook(db, { bookId, userId, actor }, now = new Date()) {
  const borrower = await Users.findUserById(db, userId);
  if (!borrower) throw notFound(`User #${userId} was not found.`);
  if (borrower.role !== 'student') throw badRequest('Only student accounts can borrow books.');

  const standing = await getBorrowerStanding(db, userId, now);
  if (!standing.allowed) throw conflict(standing.reasons.join(' '));

  const book = await Books.findBookById(db, bookId);
  if (!book) throw notFound(`Book #${bookId} was not found.`);

  const loanId = await withTransaction(db, async (tx) => {
    const copy = await Books.findAvailableCopy(tx, bookId);
    if (!copy) throw conflict(`All copies of "${book.title}" are borrowed right now.`);
    const dueAt = computeDueDate(now, policy.loanDays);
    const id = await Loans.insertLoan(tx, {
      copyId: copy.id, userId, borrowedAt: now.toISOString(), dueAt: dueAt.toISOString(), processedBy: actor.id,
    });
    await Loans.setCopyStatus(tx, copy.id, 'borrowed');
    return id;
  });

  const loan = describeLoan(await Loans.findLoanById(db, loanId), now, policy);
  libraryEvents.emit('loan:created', { loanId, userId, bookId, dueAt: loan.due_at });
  await sendBorrowReceipt(db, loan); // email the student; never fails the borrow
  return loan;
}

export async function returnLoan(db, { loanId, actor }, now = new Date()) {
  const row = await Loans.findLoanById(db, loanId);
  if (!row) throw notFound(`Loan #${loanId} was not found.`);
  if (row.returned_at) throw conflict('This book was already returned.');

  const overdueDays = computeOverdueDays(row.due_at, now);
  const fineAmount = computeFine(overdueDays, policy);

  await withTransaction(db, async (tx) => {
    await Loans.markReturned(tx, loanId, { returnedAt: now.toISOString(), fineAmount, processedBy: actor.id });
    await Loans.setCopyStatus(tx, row.copy_id, 'available');
  });

  const loan = describeLoan(await Loans.findLoanById(db, loanId), now, policy);
  libraryEvents.emit('loan:returned', { loanId, overdueDays, fineAmount });
  await sendReturnReceipt(db, loan); // email the student, with the fine if late
  return loan;
}

export async function payFine(db, { loanId }, now = new Date()) {
  const row = await Loans.findLoanById(db, loanId);
  if (!row) throw notFound(`Loan #${loanId} was not found.`);
  if (!row.returned_at) throw conflict('Return the book first. The final fine is computed on return.');
  if (Number(row.fine_amount) <= 0) throw conflict('This loan has no fine.');
  if (row.fine_paid) throw conflict('This fine is already paid.');
  await Loans.markFinePaid(db, loanId, now.toISOString());
  libraryEvents.emit('fine:paid', { loanId, amount: row.fine_amount });
  return describeLoan(await Loans.findLoanById(db, loanId), now, policy);
}

export async function removeLoan(db, loanId) {
  const row = await Loans.findLoanById(db, loanId);
  if (!row) throw notFound(`Loan #${loanId} was not found.`);
  if (!row.returned_at) throw conflict('An open loan cannot be deleted. Return the book first.');
  if (Number(row.fine_amount) > 0 && !row.fine_paid) throw conflict('This loan has an unpaid fine. Settle it before deleting.');
  await Loans.deleteLoan(db, loanId);
}
