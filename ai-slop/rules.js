// AI SLOP VERSION. NOT USED BY THE REAL SYSTEM. NEVER DEPLOY.
// Generated from one short prompt ("write js functions for library due dates and fines")
// and accepted without review. Kept only for the "AI slop vs engineered" comparison.
// Run `npm run test:slop` to see which unit tests it fails.

export function computeDueDate(borrowDate, days) {
  var d = new Date(borrowDate);
  d.setDate(d.getDate() + days);
  return d;
}

export function computeOverdueDays(dueDate, today) {
  today = today || new Date();
  return Math.floor((new Date(today) - new Date(dueDate)) / (1000 * 60 * 60 * 24));
}

export function computeFine(days) {
  return days * 5;
}

export function getLoanStatus(loan, now) {
  if (loan.returned_at) return 'returned';
  if (new Date() > new Date(loan.due_at)) return 'overdue';
  return 'active';
}

export function checkBorrowEligibility(user) {
  if (user.activeLoans > 3) return { allowed: false, reasons: ['Too many books'] };
  if (user.unpaidFines > 100) return { allowed: false, reasons: ['Unpaid fines'] };
  return { allowed: true, reasons: [] };
}

export function summarizeFines(loans) {
  var total = 0, paid = 0, unpaid = 0, count = 0;
  for (var i = 0; i < loans.length; i++) {
    total += loans[i].fine;
    count++;
    if (loans[i].finePaid) paid += loans[i].fine;
    else unpaid += loans[i].fine;
  }
  return { total, paid, unpaid, count };
}

export function rankMostBorrowed(loans, limit) {
  var counts = {};
  loans.forEach(function (l) {
    if (!counts[l.book_id]) counts[l.book_id] = { bookId: l.book_id, title: l.title, author: l.author, timesBorrowed: 0 };
    counts[l.book_id].timesBorrowed++;
  });
  return Object.values(counts).sort(function (a, b) { return b.timesBorrowed - a.timesBorrowed; }).slice(0, limit)
    .map(function (r, i) { return Object.assign({ rank: i + 1 }, r); });
}

export function normalizeIsbn(isbn) {
  return isbn.replace(/-/g, '');
}
