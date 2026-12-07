// /api/loans: borrow, return, pay fine. Students see only their own loans.
import * as LoanService from '../services/loanService.js';
import { validateId, validateLoanRequest } from '../utils/validators.js';
import { badRequest } from '../utils/httpError.js';

const STATUSES = ['active', 'overdue', 'returned', 'unpaid'];

export async function list(req, res) {
  const { status, q } = req.query;
  if (status && !STATUSES.includes(status)) throw badRequest(`status must be one of: ${STATUSES.join(', ')}`);
  const userId = req.user.role === 'student' ? req.user.id : Number(req.query.userId) || undefined;
  res.json(await LoanService.getLoans(req.app.locals.db, { userId, status, q: q?.trim() }));
}

export async function getOne(req, res) {
  res.json(await LoanService.getLoan(req.app.locals.db, validateId(req.params.id, 'Loan id'), req.user));
}

// POST /api/loans { bookId }  (student borrows for themself)
// POST /api/loans { bookId, userId }  (librarian checks out a book to a student at the desk)
export async function create(req, res) {
  const isLibrarian = req.user.role === 'librarian';
  const { bookId, userId } = validateLoanRequest(req.body, { isLibrarian });
  const loan = await LoanService.borrowBook(req.app.locals.db, {
    bookId, userId: isLibrarian ? userId : req.user.id, actor: req.user,
  });
  res.status(201).json(loan);
}

export async function returnBook(req, res) {
  const loan = await LoanService.returnLoan(req.app.locals.db, { loanId: validateId(req.params.id, 'Loan id'), actor: req.user });
  res.json(loan);
}

export async function payFine(req, res) {
  res.json(await LoanService.payFine(req.app.locals.db, { loanId: validateId(req.params.id, 'Loan id') }));
}

export async function remove(req, res) {
  await LoanService.removeLoan(req.app.locals.db, validateId(req.params.id, 'Loan id'));
  res.status(204).end();
}

export async function standing(req, res) {
  const userId = req.user.role === 'student' ? req.user.id : validateId(req.params.userId, 'User id');
  res.json(await LoanService.getBorrowerStanding(req.app.locals.db, userId));
}
