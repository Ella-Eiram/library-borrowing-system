// Password hashing and login tokens: resolved and rejected Promises.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createToken, hashPassword, verifyPassword, verifyToken } from '../src/services/auth.js';

describe('hashPassword / verifyPassword', () => {
  test('resolves to a salted hash that verifies', async () => {
    const hash = await hashPassword('Secret123');
    assert.match(hash, /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
    assert.equal(await verifyPassword('Secret123', hash), true);
  });
  test('the same password gets a different hash each time (random salt)', async () => {
    assert.notEqual(await hashPassword('Secret123'), await hashPassword('Secret123'));
  });
  test('rejects an empty password (rejected Promise)', async () => {
    await assert.rejects(hashPassword(''), /Password is required/);
  });
  test('wrong password does not verify', async () => {
    const hash = await hashPassword('Secret123');
    assert.equal(await verifyPassword('Secret124', hash), false);
  });
  test('boundary: a malformed stored hash returns false instead of crashing', async () => {
    assert.equal(await verifyPassword('x', 'not-a-hash'), false);
  });
});

describe('createToken / verifyToken', () => {
  const user = { id: 7, role: 'student', name: 'Test' };
  test('a fresh token verifies', () => {
    assert.equal(verifyToken(createToken(user, { secret: 's' }), { secret: 's' }).sub, 7);
  });
  test('a tampered token is rejected', () => {
    const token = createToken(user, { secret: 's' });
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 1, role: 'librarian', exp: Date.now() + 1e6 })).toString('base64url');
    assert.equal(verifyToken(`${forged}.${sig}`, { secret: 's' }), null);
    assert.equal(verifyToken(`${body}.${sig}`, { secret: 'other' }), null);
  });
  test('boundary: an expired token is rejected', () => {
    const token = createToken(user, { secret: 's', hours: 1, now: 0 });
    assert.equal(verifyToken(token, { secret: 's', now: 3600 * 1000 }), null);
  });
});
