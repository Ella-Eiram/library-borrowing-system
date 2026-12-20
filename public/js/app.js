// Main app: a small hash router (#/catalog, #/loans, ...) with one view per page.
// Students and librarians see different menus; the server checks roles again on every request.
import { api, busy, coverImg, date, dateTime, h, peso, showFieldErrors, toast } from './api.js';
import { setupPwa } from './pwa.js';

setupPwa(document.querySelector('#install'));

const view = document.querySelector('#view');
const nav = document.querySelector('#nav');
const who = document.querySelector('#who');
const dialog = document.querySelector('#dialog');
let me = null; // { user, standing, policy }
let categories = [];

const MENUS = {
  student: [
    ['#/catalog', 'Find books'],
    ['#/loans', 'My loans'],
    ['#/notices', 'My notices'],
    ['#/account', 'My account'],
  ],
  librarian: [
    ['#/dashboard', 'Dashboard'],
    ['#/loans', 'Loans'],
    ['#/books', 'Catalog'],
    ['#/users', 'Users'],
    ['#/notices', 'Notices'],
    ['#/reports', 'Reports'],
    ['#/account', 'My account'],
  ],
};

// ---------------------------------------------------------------- helpers
const state = (cls, text, action = '') => `<div class="${cls}"><p>${h(text)}</p>${action}</div>`;
const loading = (text = 'Loading…') => `<div class="loading" role="status">${h(text)}</div>`;
const badge = (status, label = status) => `<span class="badge ${h(status)}">${h(label)}</span>`;
const todayIso = () => new Date().toISOString().slice(0, 10);

const DAY = 86400000;
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

/** The date-due stamp: navy when on time, amber when due within 2 days, red when late, gray when returned. */
function dueStamp(loan) {
  if (loan.status === 'returned') {
    return `<span class="stamp done"><span class="stamp-label">RETURNED</span><span class="stamp-date">${shortDate(loan.returned_at)}</span></span>`;
  }
  const daysLeft = Math.ceil((new Date(loan.due_at) - Date.now()) / DAY);
  const tone = loan.status === 'overdue' ? 'late' : daysLeft <= 2 ? 'soon' : '';
  return `<span class="stamp ${tone}"><span class="stamp-label">${loan.status === 'overdue' ? 'OVERDUE' : 'DUE'}</span><span class="stamp-date">${shortDate(loan.due_at)}</span></span>`;
}

/** Plain-language line under a loan: "Due in 3 days", "5 days late. Fine so far: ₱25.00". */
function dueNote(loan) {
  if (loan.status === 'returned') {
    if (!loan.fine) return '<p class="due-note ok">Returned on time</p>';
    return `<p class="due-note ${loan.finePaid ? 'ok' : 'late'}">Returned ${loan.overdueDays} day${loan.overdueDays === 1 ? '' : 's'} late. Fine ${peso(loan.fine)}${loan.finePaid ? ', paid' : ', not yet paid'}</p>`;
  }
  if (loan.status === 'overdue') {
    return `<p class="due-note late">${loan.overdueDays} day${loan.overdueDays === 1 ? '' : 's'} late. Fine so far: ${peso(loan.fine)}</p>`;
  }
  const daysLeft = Math.ceil((new Date(loan.due_at) - Date.now()) / DAY);
  const text = daysLeft <= 0 ? 'Due today' : daysLeft === 1 ? 'Due tomorrow' : `Due in ${daysLeft} days`;
  return `<p class="due-note ${daysLeft <= 2 ? 'soon' : 'ok'}">${text}</p>`;
}

function standingBanner(s) {
  if (!s) return '';
  const max = me.policy.maxActiveLoans;
  if (!s.allowed) {
    return `<div class="banner error"><strong>Borrowing is paused.</strong><ul>${s.reasons.map((r) => `<li>${h(r)}</li>`).join('')}</ul></div>`;
  }
  const slots = Array.from({ length: max }, (_, i) => `<span class="slot ${i < s.activeLoans ? 'used' : ''}"></span>`).join('');
  const left = max - s.activeLoans;
  const owed = s.unpaidFines > 0 ? ` You owe ${peso(s.unpaidFines)} in fines.` : '';
  return `<div class="banner ok allowance"><span class="slots" aria-hidden="true">${slots}</span>
    <span>You can borrow <strong>${left} more book${left === 1 ? '' : 's'}</strong> (${s.activeLoans} of ${max} out).${owed}</span></div>`;
}

function fineCell(loan) {
  if (!loan.fine) return '<span class="muted">—</span>';
  if (loan.status !== 'returned') return `${peso(loan.fine)}<span class="sub">so far</span>`;
  return `${peso(loan.fine)} ${loan.finePaid ? badge('returned', 'Paid') : badge('unpaid', 'Unpaid')}`;
}

/** Opens the dialog with a form. `onSubmit(form)` may throw an API error to show inside the form. */
function openFormDialog(title, bodyHtml, submitLabel, onSubmit, { danger = false } = {}) {
  dialog.innerHTML = `
    <form id="dialog-form" novalidate>
      <h2 id="dialog-title">${h(title)}</h2>
      ${bodyHtml}
      <p class="form-message field-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button type="button" class="secondary" data-close>Cancel</button>
        <button type="submit" class="${danger ? 'danger' : ''}">${h(submitLabel)}</button>
      </div>
    </form>`;
  const form = dialog.querySelector('form');
  const message = form.querySelector('.form-message');
  form.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    message.hidden = true;
    try {
      await busy(form.querySelector('button[type=submit]'), () => onSubmit(form));
      dialog.close();
    } catch (err) {
      if (!showFieldErrors(form, err)) {
        message.textContent = err.message;
        message.hidden = false;
      }
    }
  });
  dialog.showModal();
  form.querySelector('input, select, textarea, button[type=submit]')?.focus();
  return form;
}

const confirmDialog = (title, text, label, action) =>
  openFormDialog(title, `<p>${h(text)}</p>`, label, action, { danger: true });

async function refreshMe() {
  me = await api('GET', '/auth/me');
  return me;
}

/** Runs a list loader and shows a loading state, then an error state with a retry button if it fails. */
async function withStates(container, loader) {
  container.innerHTML = loading();
  try {
    await loader();
  } catch (err) {
    container.innerHTML = `<div class="error-state" role="alert"><p>${h(err.message)}</p><button class="secondary" data-retry>Try again</button></div>`;
    container.querySelector('[data-retry]').addEventListener('click', () => withStates(container, loader));
  }
}

// ---------------------------------------------------------------- student: catalog
async function catalogView() {
  view.innerHTML = `
    <div class="page-head"><div><h1>Hello, ${h(me.user.name.split(' ')[0])}</h1><p>Find a book and borrow it. Loans last ${me.policy.loanDays} days; pick the book up at the library desk.</p></div></div>
    <div id="standing">${standingBanner(me.standing)}</div>
    <form class="card row" id="filter" role="search">
      <div class="grow"><label for="q">Search title, author or ISBN</label><input id="q" name="q" type="search"></div>
      <div><label for="category">Category</label><select id="category" name="category"><option value="">All</option>${categories.map((c) => `<option>${h(c)}</option>`).join('')}</select></div>
      <label class="check"><input type="checkbox" name="available" checked> Available only</label>
    </form>
    <div id="results"></div>`;
  const form = view.querySelector('#filter');
  const results = view.querySelector('#results');

  const load = () => withStates(results, async () => {
    const f = new FormData(form);
    const qs = new URLSearchParams({ q: f.get('q'), category: f.get('category'), available: f.get('available') ? 'true' : 'false' });
    const books = await api('GET', `/books?${qs}`);
    if (!books.length) {
      results.innerHTML = state('empty', 'No books match your search. Try a shorter word, another category, or untick "Available only".');
      return;
    }
    const canBorrow = me.standing?.allowed;
    results.innerHTML = `<p class="result-count">${books.length} title${books.length === 1 ? '' : 's'}</p><div class="books">${books.map((b) => `
      <article class="book">
        ${coverImg(b.coverUrl, b.title)}
        <div>
          <h3>${h(b.title)}</h3>
          <div class="meta">${h(b.author)}${b.year ? `, ${b.year}` : ''}<br>${h(b.category)}</div>
          <div class="foot">
            ${b.availableCopies > 0 ? badge('available', `${b.availableCopies} of ${b.totalCopies} available`) : badge('borrowed', 'All copies out')}
            <button class="small" data-borrow="${b.id}" data-title="${h(b.title)}" ${b.availableCopies > 0 && canBorrow ? '' : 'disabled'}>Borrow</button>
          </div>
        </div>
      </article>`).join('')}</div>`;
  });

  let timer;
  form.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(load, 300);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    load();
  });
  results.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-borrow]');
    if (!btn) return;
    const due = new Date(Date.now() + me.policy.loanDays * 86400000);
    openFormDialog('Borrow this book?', `<p><strong>${h(btn.dataset.title)}</strong></p><p>Due on <strong>${date(due.toISOString())}</strong>. Late returns cost ${peso(me.policy.finePerDay)} a day.</p>`, 'Borrow', async () => {
      const loan = await api('POST', '/loans', { bookId: Number(btn.dataset.borrow) });
      toast(`Borrowed "${loan.title}" (copy ${loan.accession_no}). Due ${date(loan.due_at)}.`);
      await refreshMe();
      view.querySelector('#standing').innerHTML = standingBanner(me.standing);
      load();
    });
  });
  load();
}

// ---------------------------------------------------------------- student: my loans
function loanCard(l) {
  return `<article class="loan-card ${l.status}">
    ${coverImg(l.cover_url, l.title)}
    <div><h3>${h(l.title)}</h3><span class="muted">${h(l.author)}</span>
      <div class="muted">Copy ${h(l.accession_no)}, borrowed ${date(l.borrowed_at)}</div>${dueNote(l)}</div>
    ${dueStamp(l)}
  </article>`;
}

async function myLoansView() {
  view.innerHTML = `<div class="page-head"><div><h1>My loans</h1><p>Return books at the library desk on or before the date on the stamp.</p></div></div>
    <div id="standing">${standingBanner(me.standing)}</div><div id="list"></div>`;
  const list = view.querySelector('#list');
  await withStates(list, async () => {
    const loans = await api('GET', '/loans');
    const open = loans.filter((l) => l.status !== 'returned').sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
    const past = loans.filter((l) => l.status === 'returned');
    list.innerHTML = `<h2>Borrowed now</h2>
      ${open.length ? `<div class="loan-cards">${open.map(loanCard).join('')}</div>` : state('empty', 'You have no borrowed books.', '<a class="btn" href="#/catalog">Find a book</a>')}
      <h2 class="mt">History</h2>
      ${past.length ? `<div class="loan-cards">${past.map(loanCard).join('')}</div>` : state('empty', 'Books you return will be listed here.')}`;
  });
}

// ---------------------------------------------------------------- notices (both roles)
async function noticesView() {
  const isLib = me.user.role === 'librarian';
  view.innerHTML = `<div class="page-head"><div><h1>${isLib ? 'Notices and emails' : 'My notices'}</h1>
    <p class="muted" id="notice-intro">${isLib ? 'Every email the library sends: borrow and return receipts, due-soon reminders and overdue notices.' : 'Emails the library sent you: borrow and return receipts, reminders and overdue notices.'}</p></div>
    ${isLib ? '<button id="send">Send reminders and overdue notices</button>' : ''}</div><div id="list"></div>`;
  if (isLib) {
    api('GET', '/notices/status').then(({ provider }) => {
      const text = provider === 'file'
        ? ' Email is off: messages are saved as files and marked "simulated". Add the Gmail settings in .env (or on Render) to send real email.'
        : ` Email is on (${provider === 'emailjs' ? 'EmailJS' : provider === 'gmail-api' ? 'Gmail API' : provider === 'gmail' ? 'Gmail' : 'Resend'}): messages go to each student's real email address.`;
      view.querySelector('#notice-intro').textContent += text;
    }).catch(() => {});
  }
  const list = view.querySelector('#list');
  const load = () => withStates(list, async () => {
    const notices = await api('GET', '/notices');
    if (!notices.length) {
      list.innerHTML = state('empty', 'No notices yet.');
      return;
    }
    list.innerHTML = notices.map((n) => `<article class="card">
      <div class="page-head flush"><div><h3>${h(n.subject)}</h3>
      <small class="muted">${dateTime(n.createdAt)}${isLib ? `, to ${h(n.borrowerName)} (${h(n.borrowerEmail)})` : ''}</small></div>
      <div>${badge(n.status)} ${isLib ? `<button class="small danger" data-del="${n.id}">Delete</button>` : ''}</div></div>
      ${isLib && n.status === 'failed' && n.error ? `<p class="send-error"><strong>Why it failed:</strong> ${h(n.error)}</p>` : ''}
      <details><summary>Show message</summary><pre class="message">${h(n.message)}</pre></details></article>`).join('');
  });
  if (isLib) {
    view.querySelector('#send').addEventListener('click', async (e) => {
      try {
        const r = await busy(e.currentTarget, () => api('POST', '/notices/overdue'));
        toast(`${r.created} overdue notice(s) and ${r.reminders.created} reminder(s) sent; ${r.skipped + r.reminders.skipped} skipped (already sent today)${r.failed + r.reminders.failed ? `; ${r.failed + r.reminders.failed} failed` : ''}.`);
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-del]');
      if (btn) confirmDialog('Delete notice?', 'This removes the notice from the history.', 'Delete', async () => {
        await api('DELETE', `/notices/${btn.dataset.del}`);
        toast('Notice deleted.');
        load();
      });
    });
  }
  load();
}

// ---------------------------------------------------------------- account (both roles)
function accountView() {
  const u = me.user;
  view.innerHTML = `<div class="page-head"><h1>My account</h1></div>
    <form class="card" id="account" novalidate>
      <div class="form-grid">
        <div class="field"><label for="a-name">Full name</label><input id="a-name" name="name" value="${h(u.name)}"></div>
        <div class="field"><label for="a-email">Email</label><input id="a-email" name="email" type="email" value="${h(u.email)}"></div>
        <div class="field"><label for="a-id">${u.role === 'student' ? 'Student number' : 'Staff ID'}</label><input id="a-id" name="idNumber" value="${h(u.idNumber ?? '')}"></div>
        <div class="field"><label for="a-pw">New password</label><input id="a-pw" name="password" type="password" autocomplete="new-password"><p class="hint">Leave blank to keep your password.</p></div>
      </div>
      <p class="muted">Role: ${badge(u.role)}</p>
      <button type="submit">Save changes</button>
    </form>`;
  const form = view.querySelector('#account');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await busy(form.querySelector('button'), () => api('PUT', `/users/${u.id}`, Object.fromEntries(new FormData(form))));
      showFieldErrors(form, null);
      await refreshMe();
      renderShell();
      toast('Account updated.');
    } catch (err) {
      if (!showFieldErrors(form, err)) toast(err.message, 'error');
    }
  });
}

// ---------------------------------------------------------------- librarian: dashboard
async function dashboardView() {
  view.innerHTML = `<div class="page-head"><div><h1>Good day, ${h(me.user.name.split(' ')[0])}</h1><p>Today is ${date(new Date().toISOString())}. Overdue books are listed first so you can follow up.</p></div>
    <button id="send">Send reminders and overdue notices</button></div><div id="stats">${loading()}</div>
    <h2>Overdue books</h2><div id="overdue"></div>`;
  const stats = view.querySelector('#stats');
  const overdue = view.querySelector('#overdue');
  const load = async () => {
    withStates(stats, async () => {
      const s = await api('GET', '/reports/summary');
      stats.innerHTML = `<div class="stats">
        <div class="stat"><div class="label">Books on loan</div><div class="value">${s.loans.active + s.loans.overdue}</div></div>
        <div class="stat alert"><div class="label">Overdue</div><div class="value">${s.loans.overdue}</div></div>
        <div class="stat"><div class="label">Unpaid fines</div><div class="value">${peso(s.fines.unpaid)}</div></div>
        <div class="stat"><div class="label">Titles / copies available</div><div class="value">${s.books} / ${s.copies.available ?? 0}</div></div>
        <div class="stat"><div class="label">Students / librarians</div><div class="value">${s.users.student ?? 0} / ${s.users.librarian ?? 0}</div></div>
      </div>`;
    });
    withStates(overdue, async () => {
      const loans = await api('GET', '/loans?status=overdue');
      overdue.innerHTML = loans.length ? loanTable(loans) : state('empty', 'No overdue books right now.');
    });
  };
  view.querySelector('#send').addEventListener('click', async (e) => {
    try {
      const r = await busy(e.currentTarget, () => api('POST', '/notices/overdue'));
      toast(`${r.created} overdue notice(s) and ${r.reminders.created} reminder(s) sent; ${r.skipped + r.reminders.skipped} already sent today.`);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  overdue.addEventListener('click', (e) => loanAction(e, load));
  load();
}

// ---------------------------------------------------------------- librarian: loans
function loanTable(loans) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>Book</th><th>Borrower</th><th>Borrowed</th><th>Due</th><th class="num">Fine</th><th><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${loans.map((l) => `<tr>
      <td data-label="Book"><strong>${h(l.title)}</strong><span class="sub">${h(l.accession_no)}</span></td>
      <td data-label="Borrower">${h(l.borrower_name)}<span class="sub">${h(l.borrower_id_number ?? '')}</span></td>
      <td data-label="Borrowed">${shortDate(l.borrowed_at)}</td>
      <td data-label="Due">${dueStamp(l)}${l.status === 'overdue' ? `<span class="sub">${l.overdueDays} day${l.overdueDays === 1 ? '' : 's'} late</span>` : ''}</td>
      <td data-label="Fine" class="num">${fineCell(l)}</td>
      <td class="actions">
        ${l.status !== 'returned' ? `<button class="small" data-return="${l.id}" data-title="${h(l.title)}" data-fine="${l.fine}">Return</button>` : ''}
        ${l.status === 'returned' && l.fine > 0 && !l.finePaid ? `<button class="small secondary" data-pay="${l.id}" data-fine="${l.fine}">Mark paid</button>` : ''}
        ${l.status === 'returned' && (l.fine === 0 || l.finePaid) ? `<button class="small danger" data-delete-loan="${l.id}">Delete</button>` : ''}
      </td></tr>`).join('')}</tbody></table></div>`;
}

function loanAction(e, reload) {
  const ret = e.target.closest('[data-return]');
  const pay = e.target.closest('[data-pay]');
  const del = e.target.closest('[data-delete-loan]');
  if (ret) {
    const fine = Number(ret.dataset.fine);
    openFormDialog('Return book', `<p><strong>${h(ret.dataset.title)}</strong></p><p>${fine > 0 ? `Fine due on return: <strong>${peso(fine)}</strong>.` : 'Returned on time. No fine.'}</p>`, 'Confirm return', async () => {
      const loan = await api('PATCH', `/loans/${ret.dataset.return}/return`);
      toast(loan.fine > 0 ? `Returned. Fine: ${peso(loan.fine)} (unpaid).` : 'Returned on time. No fine.');
      reload();
    });
  } else if (pay) {
    openFormDialog('Record fine payment', `<p>Mark <strong>${peso(pay.dataset.fine)}</strong> as paid at the desk?</p>`, 'Mark paid', async () => {
      await api('PATCH', `/loans/${pay.dataset.pay}/pay`);
      toast('Fine marked as paid.');
      reload();
    });
  } else if (del) {
    confirmDialog('Delete loan record?', 'This removes a settled loan from the history, with its notices.', 'Delete', async () => {
      await api('DELETE', `/loans/${del.dataset.deleteLoan}`);
      toast('Loan record deleted.');
      reload();
    });
  }
}

async function loansView() {
  if (me.user.role === 'student') return myLoansView();
  view.innerHTML = `<div class="page-head"><h1>Loans</h1></div>
    <form class="card" id="checkout" novalidate>
      <h2>Check out a book at the desk</h2>
      <div class="row">
        <div class="grow"><label for="co-user">Student</label><select id="co-user" name="userId"><option value="">Loading…</option></select></div>
        <div class="grow"><label for="co-book">Book</label><select id="co-book" name="bookId"><option value="">Loading…</option></select></div>
        <button type="submit">Check out</button>
      </div>
      <p id="co-standing" class="hint" aria-live="polite"></p>
    </form>
    <form class="row" id="filter" role="search">
      <div class="grow"><label for="lq">Search book, borrower or copy no.</label><input id="lq" name="q" type="search"></div>
      <div><label for="ls">Status</label><select id="ls" name="status">
        <option value="">All</option><option value="active">On loan</option><option value="overdue">Overdue</option>
        <option value="returned">Returned</option><option value="unpaid">Unpaid fines</option></select></div>
      <a class="btn" id="loans-xlsx" href="/api/reports/loans.xlsx" download>Download Excel</a>
      <a class="btn secondary" id="loans-csv" href="/api/reports/loans.csv" download>CSV</a>
    </form>
    <div id="list" class="mt"></div>`;
  const list = view.querySelector('#list');
  const filter = view.querySelector('#filter');
  const checkout = view.querySelector('#checkout');

  const loadOptions = async () => {
    const [students, books] = await Promise.all([api('GET', '/users?role=student'), api('GET', '/books?available=true')]);
    checkout.userId.innerHTML = `<option value="">Choose a student</option>${students.map((s) => `<option value="${s.id}">${h(s.name)} (${h(s.idNumber ?? s.email)})</option>`).join('')}`;
    checkout.bookId.innerHTML = `<option value="">Choose a book</option>${books.map((b) => `<option value="${b.id}">${h(b.title)} (${b.availableCopies} left)</option>`).join('')}`;
  };
  const load = () => withStates(list, async () => {
    const f = new FormData(filter);
    const qs = new URLSearchParams({ q: f.get('q'), status: f.get('status') });
    view.querySelector('#loans-xlsx').href = `/api/reports/loans.xlsx?${qs}`; // downloads follow the same filters
    view.querySelector('#loans-csv').href = `/api/reports/loans.csv?${qs}`;
    const loans = await api('GET', `/loans?${qs}`);
    list.innerHTML = loans.length ? `<p class="result-count">${loans.length} loan${loans.length === 1 ? '' : 's'}</p>${loanTable(loans)}` : state('empty', 'No loans match.');
  });

  checkout.userId.addEventListener('change', async () => {
    const out = view.querySelector('#co-standing');
    if (!checkout.userId.value) return (out.textContent = '');
    try {
      const s = await api('GET', `/loans/standing/${checkout.userId.value}`);
      out.textContent = s.allowed ? `OK to borrow: ${s.activeLoans} of ${me.policy.maxActiveLoans} books out, unpaid fines ${peso(s.unpaidFines)}.` : `Cannot borrow: ${s.reasons.join(' ')}`;
    } catch (err) {
      out.textContent = err.message;
    }
  });
  checkout.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const loan = await busy(checkout.querySelector('button'), () => api('POST', '/loans', Object.fromEntries(new FormData(checkout))));
      showFieldErrors(checkout, null);
      toast(`Checked out "${loan.title}" (${loan.accession_no}) to ${loan.borrower_name}. Due ${date(loan.due_at)}.`);
      checkout.reset();
      view.querySelector('#co-standing').textContent = '';
      loadOptions();
      load();
    } catch (err) {
      if (!showFieldErrors(checkout, err)) toast(err.message, 'error');
    }
  });
  let timer;
  filter.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  filter.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  list.addEventListener('click', (e) => loanAction(e, () => { load(); loadOptions(); }));
  loadOptions().catch((err) => toast(err.message, 'error'));
  load();
}

// ---------------------------------------------------------------- librarian: catalog
function bookFormFields(b = {}) {
  return `
    <div class="row">
      <div class="grow"><label for="b-isbn">ISBN</label><input id="b-isbn" name="isbn" value="${h(b.isbn ?? '')}" inputmode="numeric" placeholder="9780132350884"></div>
      <button type="button" class="secondary" id="lookup">Fill from Open Library</button>
    </div>
    <p class="hint" id="lookup-status" aria-live="polite">Type an ISBN and press the button to fill in the details.</p>
    <div class="field"><label for="b-title">Title</label><input id="b-title" name="title" value="${h(b.title ?? '')}"></div>
    <div class="field"><label for="b-author">Author</label><input id="b-author" name="author" value="${h(b.author ?? '')}"></div>
    <div class="form-grid">
      <div class="field"><label for="b-pub">Publisher</label><input id="b-pub" name="publisher" value="${h(b.publisher ?? '')}"></div>
      <div class="field"><label for="b-year">Year</label><input id="b-year" name="year" inputmode="numeric" value="${h(b.year ?? '')}"></div>
      <div class="field"><label for="b-cat">Category</label><select id="b-cat" name="category"><option value="">Choose</option>${categories.map((c) => `<option ${c === b.category ? 'selected' : ''}>${h(c)}</option>`).join('')}</select></div>
    </div>
    <input type="hidden" name="coverUrl" value="${h(b.coverUrl ?? '')}">`;
}

function wireLookup(form) {
  const status = form.querySelector('#lookup-status');
  form.querySelector('#lookup').addEventListener('click', async (e) => {
    const isbn = form.isbn.value.trim();
    if (!isbn) {
      status.textContent = 'Type an ISBN first.';
      return;
    }
    status.textContent = 'Looking up Open Library…';
    try {
      const book = await busy(e.currentTarget, () => api('GET', `/books/lookup/${encodeURIComponent(isbn)}`));
      form.isbn.value = book.isbn;
      form.title.value = book.title;
      form.author.value = book.author;
      form.publisher.value = book.publisher ?? '';
      form.year.value = book.year ?? '';
      form.coverUrl.value = book.coverUrl ?? '';
      status.textContent = `Filled from Open Library${book.cached ? ' (cached)' : ''}. Check the details and choose a category.`;
    } catch (err) {
      status.textContent = err.message;
    }
  });
}

async function booksView() {
  view.innerHTML = `<div class="page-head"><h1>Catalog</h1><button id="add">Add book</button></div>
    <form class="row" id="filter" role="search">
      <div class="grow"><label for="bq">Search title, author or ISBN</label><input id="bq" name="q" type="search"></div>
      <div><label for="bc">Category</label><select id="bc" name="category"><option value="">All</option>${categories.map((c) => `<option>${h(c)}</option>`).join('')}</select></div>
    </form><div id="list" class="mt"></div>`;
  const list = view.querySelector('#list');
  const filter = view.querySelector('#filter');
  let books = [];
  const load = () => withStates(list, async () => {
    const f = new FormData(filter);
    books = await api('GET', `/books?${new URLSearchParams({ q: f.get('q'), category: f.get('category') })}`);
    list.innerHTML = books.length ? `<div class="table-wrap"><table>
      <thead><tr><th><span class="sr-only">Cover</span></th><th>Title</th><th>Category</th><th>ISBN</th><th class="num">Available</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${books.map((b) => `<tr>
        <td data-label="Cover">${coverImg(b.coverUrl, b.title, 'mini-cover')}</td>
        <td data-label="Title"><strong>${h(b.title)}</strong><span class="sub">${h(b.author)}${b.year ? `, ${b.year}` : ''}</span></td>
        <td data-label="Category">${h(b.category)}</td>
        <td data-label="ISBN">${h(b.isbn ?? '—')}</td>
        <td data-label="Available" class="num">${b.availableCopies} / ${b.totalCopies}</td>
        <td class="actions"><button class="small secondary" data-copies="${b.id}">Copies</button><button class="small secondary" data-edit="${b.id}">Edit</button><button class="small danger" data-del="${b.id}">Delete</button></td>
      </tr>`).join('')}</tbody></table></div>` : state('empty', 'No books match.');
  });

  view.querySelector('#add').addEventListener('click', () => {
    const form = openFormDialog('Add book', `${bookFormFields()}
      <div class="form-grid"><div class="field"><label for="b-copies">Number of copies</label><input id="b-copies" name="copies" inputmode="numeric" value="1"></div>
      <div class="field"><label for="b-shelf">Shelf</label><input id="b-shelf" name="shelf" placeholder="CS-01"></div></div>`, 'Add book', async (f) => {
      const book = await api('POST', '/books', Object.fromEntries(new FormData(f)));
      toast(`Added "${book.title}" with ${book.copies.length} copies.`);
      load();
    });
    wireLookup(form);
  });

  list.addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    const copies = e.target.closest('[data-copies]');
    if (edit) {
      const book = books.find((b) => b.id === Number(edit.dataset.edit));
      const form = openFormDialog('Edit book', bookFormFields(book), 'Save', async (f) => {
        await api('PUT', `/books/${book.id}`, Object.fromEntries(new FormData(f)));
        toast('Book updated.');
        load();
      });
      wireLookup(form);
    } else if (del) {
      const book = books.find((b) => b.id === Number(del.dataset.del));
      confirmDialog('Delete book?', `"${book.title}" and its copies will be removed. Books with loan history cannot be deleted.`, 'Delete', async () => {
        await api('DELETE', `/books/${book.id}`);
        toast('Book deleted.');
        load();
      });
    } else if (copies) {
      copiesDialog(Number(copies.dataset.copies), load);
    }
  });
  let timer;
  filter.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  filter.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  load();
}

async function copiesDialog(bookId, reloadBooks) {
  const book = await api('GET', `/books/${bookId}`).catch((err) => toast(err.message, 'error'));
  if (!book) return;
  const form = openFormDialog(`Copies of ${book.title}`, `
    <div class="table-wrap"><table><thead><tr><th>Copy no.</th><th>Shelf</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${book.copies.map((c) => `<tr>
      <td data-label="Copy no.">${h(c.accessionNo)}</td><td data-label="Shelf">${h(c.shelf)}</td>
      <td data-label="Status">${c.status === 'borrowed' ? badge('borrowed') : `<select data-copy-status="${c.id}" aria-label="Status of ${h(c.accessionNo)}">${['available', 'repair', 'lost'].map((s) => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`}</td>
      <td class="actions">${c.status === 'borrowed' ? '' : `<button type="button" class="small danger" data-copy-del="${c.id}">Remove</button>`}</td></tr>`).join('')}</tbody></table></div>
    <div class="row mt"><div class="grow"><label for="c-shelf">Add a copy on shelf</label><input id="c-shelf" name="shelf" placeholder="CS-01"></div></div>`,
  'Add copy', async (f) => {
    await api('POST', `/books/${bookId}/copies`, { shelf: f.shelf.value });
    toast('Copy added.');
    reloadBooks();
  });
  form.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-copy-status]');
    if (!sel) return;
    try {
      await api('PUT', `/copies/${sel.dataset.copyStatus}`, { status: sel.value });
      toast('Copy status saved.');
      reloadBooks();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  form.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy-del]');
    if (!btn) return;
    try {
      await api('DELETE', `/copies/${btn.dataset.copyDel}`);
      btn.closest('tr').remove();
      toast('Copy removed.');
      reloadBooks();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// ---------------------------------------------------------------- librarian: users
function userFields(u = {}, { isNew }) {
  return `<div class="field"><label for="u-name">Full name</label><input id="u-name" name="name" value="${h(u.name ?? '')}"></div>
    <div class="field"><label for="u-email">Email</label><input id="u-email" name="email" type="email" value="${h(u.email ?? '')}"></div>
    <div class="form-grid">
      <div class="field"><label for="u-id">ID number</label><input id="u-id" name="idNumber" value="${h(u.idNumber ?? '')}"></div>
      <div class="field"><label for="u-role">Role</label><select id="u-role" name="role">${['student', 'librarian'].map((r) => `<option ${r === (u.role ?? 'student') ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
    </div>
    <div class="field"><label for="u-pw">${isNew ? 'Password' : 'New password'}</label><input id="u-pw" name="password" type="password" autocomplete="new-password">
    <p class="hint">${isNew ? 'At least 8 characters with a letter and a number.' : 'Leave blank to keep the current password.'}</p></div>`;
}

async function usersView() {
  view.innerHTML = `<div class="page-head"><h1>Users</h1><button id="add">Add user</button></div>
    <form class="row" id="filter" role="search">
      <div class="grow"><label for="uq">Search name, email or ID</label><input id="uq" name="q" type="search"></div>
      <div><label for="ur">Role</label><select id="ur" name="role"><option value="">All</option><option value="student">Students</option><option value="librarian">Librarians</option></select></div>
    </form><div id="list" class="mt"></div>`;
  const list = view.querySelector('#list');
  const filter = view.querySelector('#filter');
  let users = [];
  const load = () => withStates(list, async () => {
    const f = new FormData(filter);
    users = await api('GET', `/users?${new URLSearchParams({ q: f.get('q'), role: f.get('role') })}`);
    list.innerHTML = users.length ? `<p class="result-count">${users.length} account${users.length === 1 ? '' : 's'}</p><div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>ID number</th><th>Role</th><th class="num">Books out</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${users.map((u) => `<tr>
        <td data-label="Name"><strong>${h(u.name)}</strong></td><td data-label="Email">${h(u.email)}</td>
        <td data-label="ID number">${h(u.idNumber ?? '—')}</td><td data-label="Role">${badge(u.role)}</td>
        <td data-label="Books out" class="num">${u.activeLoans}</td>
        <td class="actions"><button class="small secondary" data-edit="${u.id}">Edit</button>${u.id === me.user.id ? '' : `<button class="small danger" data-del="${u.id}">Delete</button>`}</td></tr>`).join('')}</tbody></table></div>` : state('empty', 'No accounts match.');
  });
  view.querySelector('#add').addEventListener('click', () => openFormDialog('Add user', userFields({}, { isNew: true }), 'Create account', async (f) => {
    const user = await api('POST', '/users', Object.fromEntries(new FormData(f)));
    toast(`Created ${user.role} account for ${user.name}.`);
    load();
  }));
  list.addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    if (edit) {
      const user = users.find((u) => u.id === Number(edit.dataset.edit));
      openFormDialog(`Edit ${user.name}`, userFields(user, { isNew: false }), 'Save', async (f) => {
        const body = Object.fromEntries(new FormData(f));
        if (!body.password) delete body.password;
        if (user.id === me.user.id) delete body.role;
        await api('PUT', `/users/${user.id}`, body);
        toast('Account updated.');
        load();
      });
    } else if (del) {
      const user = users.find((u) => u.id === Number(del.dataset.del));
      confirmDialog('Delete account?', `${user.name} (${user.email}) will be removed. Accounts with loan history cannot be deleted.`, 'Delete', async () => {
        await api('DELETE', `/users/${user.id}`);
        toast('Account deleted.');
        load();
      });
    }
  });
  let timer;
  filter.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  filter.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  load();
}

// ---------------------------------------------------------------- librarian: reports
async function reportsView() {
  view.innerHTML = `<div class="page-head"><h1>Most borrowed books</h1></div>
    <form class="card row" id="range">
      <div><label for="from">From</label><input id="from" name="from" type="date"></div>
      <div><label for="to">To</label><input id="to" name="to" type="date" max="${todayIso()}"></div>
      <button type="submit">Show</button>
      <a class="btn secondary" id="xlsx" href="/api/reports/most-borrowed.xlsx" download>Download Excel</a>
      <a class="btn secondary" id="csv" href="/api/reports/most-borrowed.csv" download>CSV</a>
    </form><div id="list" class="card"></div>
    <section class="card">
      <h2>More downloads</h2>
      <p class="muted"><strong>Excel</strong> files open ready to read: wide columns, a bold header, ₱ amounts and filter buttons. <strong>CSV</strong> is plain data for importing into other programs. Dates are in Philippine time.</p>
      <table class="downloads"><tbody>
        <tr><th scope="row">All loans</th><td><a class="btn small" href="/api/reports/loans.xlsx" download>Excel</a> <a class="btn small secondary" href="/api/reports/loans.csv" download>CSV</a></td></tr>
        <tr><th scope="row">Overdue loans</th><td><a class="btn small" href="/api/reports/loans.xlsx?status=overdue" download>Excel</a> <a class="btn small secondary" href="/api/reports/loans.csv?status=overdue" download>CSV</a></td></tr>
        <tr><th scope="row">Fines with totals</th><td><a class="btn small" href="/api/reports/fines.xlsx" download>Excel</a> <a class="btn small secondary" href="/api/reports/fines.csv" download>CSV</a></td></tr>
      </tbody></table>
    </section>`;
  const form = view.querySelector('#range');
  const list = view.querySelector('#list');
  const load = () => withStates(list, async () => {
    const qs = new URLSearchParams(Object.entries(Object.fromEntries(new FormData(form))).filter(([, v]) => v));
    view.querySelector('#xlsx').href = `/api/reports/most-borrowed.xlsx?${qs}`;
    view.querySelector('#csv').href = `/api/reports/most-borrowed.csv?${qs}`;
    const rows = await api('GET', `/reports/most-borrowed?${qs}&limit=10`);
    if (!rows.length) {
      list.innerHTML = state('empty', 'No loans in this period.');
      return;
    }
    const max = rows[0].timesBorrowed;
    list.innerHTML = `<ol class="bars">${rows.map((r) => `<li>
      <strong>${r.rank}</strong>
      <div><div class="bar-label">${h(r.title)} <small class="muted">${h(r.author)}</small></div><div class="bar-track"><div class="bar-fill" data-pct="${Math.round((r.timesBorrowed / max) * 100)}"></div></div></div>
      <span class="num">${r.timesBorrowed}×</span></li>`).join('')}</ol>`;
    list.querySelectorAll('.bar-fill').forEach((bar) => { bar.style.width = `${bar.dataset.pct}%`; });
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  load();
}

// ---------------------------------------------------------------- router and shell
const ROUTES = {
  '#/catalog': catalogView,
  '#/loans': loansView,
  '#/notices': noticesView,
  '#/account': accountView,
  '#/dashboard': dashboardView,
  '#/books': booksView,
  '#/users': usersView,
  '#/reports': reportsView,
};

function renderShell() {
  const menu = MENUS[me.user.role];
  nav.innerHTML = menu.map(([href, label]) => `<a href="${href}">${h(label)}</a>`).join('');
  who.innerHTML = `<span class="name">${h(me.user.name)}<span class="role">${me.user.role === 'librarian' ? 'Librarian' : 'Student'}</span></span>
    <button class="small secondary" id="logout">Log out</button>`;
  who.querySelector('#logout').addEventListener('click', async () => {
    await api('POST', '/auth/logout').catch(() => {});
    location.assign('/');
  });
  markCurrent();
}

function markCurrent() {
  nav.querySelectorAll('a').forEach((a) => {
    if (a.getAttribute('href') === location.hash) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

async function route() {
  const allowed = MENUS[me.user.role].map(([href]) => href);
  if (!allowed.includes(location.hash)) {
    location.replace(allowed[0]);
    return;
  }
  markCurrent();
  if (dialog.open) dialog.close();
  try {
    await ROUTES[location.hash]();
    document.title = `${nav.querySelector('[aria-current]')?.textContent ?? 'Library'} · Library Borrowing System`;
  } catch (err) {
    view.innerHTML = state('error-state', err.message);
  }
}

async function start() {
  try {
    await refreshMe();
  } catch (err) {
    if (!navigator.onLine || /Cannot reach the server/.test(err.message)) {
      view.innerHTML = '<div class="empty"><h1>You\'re offline</h1><p>Your loans, due dates and fines need an internet connection.</p><p><a class="btn" href="/app">Try again</a></p></div>';
      return;
    }
    location.replace('/');
    return;
  }
  categories = await api('GET', '/books/categories').catch(() => []);
  renderShell();
  window.addEventListener('hashchange', async () => {
    if (me.user.role === 'student') await refreshMe().catch(() => {});
    route();
  });
  route();
}

start();
