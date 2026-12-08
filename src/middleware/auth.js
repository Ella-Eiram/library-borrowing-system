// Custom auth middleware: reads the login token from a cookie (browser) or a Bearer header (Postman).
import { verifyToken } from '../services/auth.js';
import { findUserById } from '../models/userModel.js';
import { forbidden, unauthorized } from '../utils/httpError.js';

export const TOKEN_COOKIE = 'lib_token';

function readCookie(header, name) {
  if (!header) return null;
  const match = header.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function getTokenFromRequest(req) {
  const auth = req.get('authorization');
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return readCookie(req.headers.cookie, TOKEN_COOKIE);
}

/** Requires a valid login. Puts the user on req.user. */
export async function requireAuth(req, res, next) {
  try {
    const payload = verifyToken(getTokenFromRequest(req));
    if (!payload) throw unauthorized();
    const user = await findUserById(req.app.locals.db, payload.sub);
    if (!user) throw unauthorized('Your account no longer exists. Please log in again.');
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Role check, used after requireAuth: requireRole('librarian') */
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden(`Only ${roles.join(' or ')} accounts can do this.`));
  next();
};
