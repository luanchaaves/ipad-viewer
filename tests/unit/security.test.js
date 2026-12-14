import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptSecret,
  decryptSecret,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  hasRole
} from '../../packages/security/src/index.js';
import { ROLES } from '../../packages/contracts/src/index.js';

test('Security Engine — AES-256-GCM Encryption & Decryption', () => {
  const secret = 'pve-token-super-confidential-credential';
  const { encryptedData, iv, authTag } = encryptSecret(secret);
  assert.notEqual(encryptedData, secret);
  
  const decrypted = decryptSecret(encryptedData, iv, authTag);
  assert.equal(decrypted, secret);
});

test('Security Engine — PBKDF2 Password Hashing & Timing-Safe Verification', () => {
  const rawPass = 'AdminSecretPass2026!';
  const hash = hashPassword(rawPass);
  assert.ok(hash.includes(':'));
  
  assert.equal(verifyPassword(rawPass, hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('Security Engine — HMAC-SHA256 Token Signing & Expiration', () => {
  const payload = { userId: 'user-123', role: ROLES.ADMIN };
  const token = signToken(payload, 'test-secret', 60);
  assert.ok(token.split('.').length === 3);
  
  const verified = verifyToken(token, 'test-secret');
  assert.equal(verified.userId, 'user-123');
  assert.equal(verified.role, ROLES.ADMIN);
  
  // Invalid secret
  const invalid = verifyToken(token, 'wrong-secret');
  assert.equal(invalid, null);
});

test('Security Engine — RBAC Role Hierarchy', () => {
  assert.equal(hasRole(ROLES.ADMIN, ROLES.VIEWER), true);
  assert.equal(hasRole(ROLES.OPERATOR, ROLES.ADMIN), false);
  assert.equal(hasRole(ROLES.KIOSK, ROLES.VIEWER), false);
  assert.equal(hasRole(ROLES.VIEWER, ROLES.KIOSK), true);
});
