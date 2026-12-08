// Request handling for /api/auth. Controllers read the request, call services/models, and send JSON.
import { config } from '../config.js';
import { TOKEN_COOKIE } from '../middleware/auth.js';
import * as Users from '../models/userModel.js';
import { createToken, hashPassword, verifyPassword } from '../services/auth.js';
import { getBorrowerStanding } from '../services/loanService.js';
import { unauthorized } from '../utils/httpError.js';
import { validateLogin, validateRegistration } from '../utils/validators.js';

function setSession(res, user) {
  const token = createToken(user);
  res.cookie(TOKEN_COOKIE, token, {
    httpOnly: true, // client JavaScript cannot read it
    sameSite: 'lax',
    secure: config.env === 'production',
    maxAge: config.sessionHours * 3600 * 1000,
  });
  return token;
}

// POST /api/auth/register  (anyone can create a student account)
export async function register(req, res) {
  const input = validateRegistration(req.body);
  const passwordHash = await hashPassword(input.password);
  const user = await Users.insertUser(req.app.locals.db, { ...input, passwordHash });
  const token = setSession(res, user);
  res.status(201).json({ user, token });
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = validateLogin(req.body);
  const row = await Users.findUserByEmail(req.app.locals.db, email);
  // Same message for "no such email" and "wrong password", so attackers cannot guess emails.
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw unauthorized('Email or password is incorrect.');
  }
  const user = await Users.findUserById(req.app.locals.db, row.id);
  const token = setSession(res, user);
  res.json({ user, token });
}

// POST /api/auth/logout
export function logout(req, res) {
  res.clearCookie(TOKEN_COOKIE);
  res.status(204).end();
}

// GET /api/auth/me
export async function me(req, res) {
  const standing = req.user.role === 'student' ? await getBorrowerStanding(req.app.locals.db, req.user.id) : null;
  res.json({ user: req.user, standing, policy: config.policy });
}
