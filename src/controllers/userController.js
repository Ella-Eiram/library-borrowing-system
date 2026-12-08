// /api/users: librarians manage accounts; a student may read and edit only their own profile.
import * as Users from '../models/userModel.js';
import { hashPassword } from '../services/auth.js';
import { getBorrowerStanding } from '../services/loanService.js';
import { conflict, forbidden, notFound } from '../utils/httpError.js';
import { ROLES, validateId, validateRegistration, validateUserUpdate } from '../utils/validators.js';

const isLibrarian = (user) => user.role === 'librarian';

export async function list(req, res) {
  const role = ROLES.includes(req.query.role) ? req.query.role : undefined;
  res.json(await Users.listUsers(req.app.locals.db, { role, q: req.query.q?.trim() }));
}

export async function getOne(req, res) {
  const id = validateId(req.params.id, 'User id');
  if (!isLibrarian(req.user) && req.user.id !== id) throw forbidden('You can only view your own account.');
  const user = await Users.findUserById(req.app.locals.db, id);
  if (!user) throw notFound(`User #${id} was not found.`);
  const standing = user.role === 'student' ? await getBorrowerStanding(req.app.locals.db, id) : null;
  res.json({ ...user, standing });
}

export async function create(req, res) {
  const input = validateRegistration(req.body, { allowRole: true });
  const passwordHash = await hashPassword(input.password);
  const user = await Users.insertUser(req.app.locals.db, { ...input, passwordHash });
  res.status(201).json(user);
}

export async function update(req, res) {
  const id = validateId(req.params.id, 'User id');
  if (!isLibrarian(req.user) && req.user.id !== id) throw forbidden('You can only edit your own account.');
  const existing = await Users.findUserById(req.app.locals.db, id);
  if (!existing) throw notFound(`User #${id} was not found.`);
  const { password, ...fields } = validateUserUpdate(req.body, { allowRole: isLibrarian(req.user) });
  if (fields.role && id === req.user.id && fields.role !== req.user.role) {
    throw conflict('You cannot change your own role.');
  }
  if (password) fields.passwordHash = await hashPassword(password);
  res.json(await Users.updateUser(req.app.locals.db, id, fields));
}

export async function remove(req, res) {
  const id = validateId(req.params.id, 'User id');
  if (id === req.user.id) throw conflict('You cannot delete the account you are logged in with.');
  const user = await Users.findUserById(req.app.locals.db, id);
  if (!user) throw notFound(`User #${id} was not found.`);
  const open = await req.app.locals.db.get('SELECT COUNT(*) AS n FROM loans WHERE user_id = ? AND returned_at IS NULL', id);
  if (open.n > 0) throw conflict(`${user.name} still has ${open.n} borrowed book(s).`);
  await Users.deleteUser(req.app.locals.db, id);
  res.status(204).end();
}
