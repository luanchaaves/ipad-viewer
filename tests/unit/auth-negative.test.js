import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES } from '../../packages/contracts/src/index.js';
import {
  signToken,
  verifyToken,
  hasRole,
  RateLimiter,
  sanitizeLog,
  verifyPassword,
  hashPassword
} from '../../packages/security/src/index.js';

test('Negative Auth — Hierarchy & Permission Rejection Matrix', () => {
  // Test matrix: [UserRole, RequiredRole, ShouldPass]
  const matrix = [
    // Kiosk trying admin actions -> MUST FAIL
    [ROLES.KIOSK, ROLES.ADMIN, false],
    [ROLES.KIOSK, ROLES.OPERATOR, false],
    // Viewer trying operator/admin actions -> MUST FAIL
    [ROLES.VIEWER, ROLES.OPERATOR, false],
    [ROLES.VIEWER, ROLES.ADMIN, false],
    // Operator trying admin actions -> MUST FAIL
    [ROLES.OPERATOR, ROLES.ADMIN, false],

    // Permitted hierarchy
    [ROLES.ADMIN, ROLES.ADMIN, true],
    [ROLES.ADMIN, ROLES.OPERATOR, true],
    [ROLES.ADMIN, ROLES.VIEWER, true],
    [ROLES.OPERATOR, ROLES.OPERATOR, true],
    [ROLES.OPERATOR, ROLES.VIEWER, true],
    [ROLES.VIEWER, ROLES.VIEWER, true]
  ];

  for (const [userRole, requiredRole, expected] of matrix) {
    const actual = hasRole(userRole, requiredRole);
    assert.equal(actual, expected, `Role ${userRole} checking for ${requiredRole} expected ${expected}`);
  }
});

test('Negative Auth — Token Tampering & Expiration', () => {
  const validToken = signToken({ username: 'kiosk-01', role: ROLES.KIOSK }, 'test-secret', 3600);
  assert.ok(verifyToken(validToken, 'test-secret'));

  // 1. Tampered payload
  const parts = validToken.split('.');
  const tamperedPayload = Buffer.from(JSON.stringify({ username: 'admin', role: ROLES.ADMIN })).toString('base64url');
  const forgedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
  assert.equal(verifyToken(forgedToken, 'test-secret'), null, 'Forged token signature must fail verification');

  // 2. Wrong secret
  assert.equal(verifyToken(validToken, 'attacker-secret'), null, 'Verification with wrong secret must fail');

  // 3. Expired token
  const expiredToken = signToken({ username: 'kiosk-01', role: ROLES.KIOSK }, 'test-secret', -10);
  assert.equal(verifyToken(expiredToken, 'test-secret'), null, 'Expired token must fail verification');

  // 4. Malformed tokens
  assert.equal(verifyToken('not.a.valid.jwt.token', 'test-secret'), null);
  assert.equal(verifyToken('', 'test-secret'), null);
  assert.equal(verifyToken(null, 'test-secret'), null);
});

test('Negative Auth — Password Hashing & Timing-Safe Verification', () => {
  const hash = hashPassword('CorrectPassword123!');
  assert.equal(verifyPassword('CorrectPassword123!', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
  assert.equal(verifyPassword('', hash), false);
  assert.equal(verifyPassword('CorrectPassword123!', 'corrupted:hash'), false);
});

test('Negative Auth — Rate Limiting & Brute Force Mitigation', () => {
  const limiter = new RateLimiter({ windowMs: 1000, maxRequests: 3 });
  const clientIp = '10.0.13.99';

  assert.equal(limiter.isAllowed(clientIp), true);
  assert.equal(limiter.isAllowed(clientIp), true);
  assert.equal(limiter.isAllowed(clientIp), true);
  // 4th request within window should be blocked
  assert.equal(limiter.isAllowed(clientIp), false, '4th request must be rate limited');
  assert.equal(limiter.isAllowed(clientIp), false, 'Subsequent request must still be rate limited');

  // Other client IP should not be affected
  assert.equal(limiter.isAllowed('10.0.13.100'), true);
});

test('Security — Sensitive Data Log Sanitization', () => {
  const rawLog = 'User login failed for admin with password: "SuperSecretPassword!" and token: "eyJhbGciOi..."';
  const sanitized = sanitizeLog(rawLog);

  assert.ok(!sanitized.includes('SuperSecretPassword!'));
  assert.ok(sanitized.includes('[REDACTED]'));

  const authHeader = 'curl -H "Authorization: Bearer my-secret-jwt-token"';
  const sanitizedAuth = sanitizeLog(authHeader);
  assert.ok(!sanitizedAuth.includes('my-secret-jwt-token'));
  assert.ok(sanitizedAuth.includes('[REDACTED]'));
});
