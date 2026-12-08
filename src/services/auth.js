// Password hashing and login tokens, using only the built-in crypto module.
import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { config } from '../config.js';

const KEY_LENGTH = 64;

// [Topic: Callback functions + Promises] crypto.scrypt is a Node.js callback API.
// We wrap it in a Promise so the rest of the code can use async/await.
function scryptAsync(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/** Returns "scrypt:<salt>:<hash>". The plain password is never stored. */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) throw new TypeError('Password is required');
  const salt = randomBytes(16).toString('hex');
  const key = await scryptAsync(password, salt);
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, salt, hashHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !salt || !hashHex) return false;
  const key = await scryptAsync(String(password), salt);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}

const b64url = (input) => Buffer.from(input).toString('base64url');
const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

/** A small signed token (like a JWT): base64url(payload).signature */
export function createToken(user, { secret = config.sessionSecret, hours = config.sessionHours, now = Date.now() } = {}) {
  const payload = { sub: user.id, role: user.role, name: user.name, exp: now + hours * 3600 * 1000 };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body, secret)}`;
}

/** Returns the payload, or null when the token is missing, tampered with or expired. */
export function verifyToken(token, { secret = config.sessionSecret, now = Date.now() } = {}) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  const expected = sign(body, secret);
  const a = Buffer.from(signature ?? '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}
