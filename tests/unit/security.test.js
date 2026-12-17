import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptSecret,
  decryptSecret,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  hasRole,
  maskSecret,
  validateSafeEndpointUrl
} from '../../packages/security/src/index.js';
import { ROLES } from '../../packages/contracts/src/index.js';
import { ProxmoxAdapter } from '../../integrations/proxmox/src/index.js';
import { UniFiAdapter } from '../../integrations/unifi/src/index.js';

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

test('Security Engine — SSRF Guard, HTTPS Enforcement & Secret Masking', async () => {
  // Cloud metadata & loopback must be blocked
  assert.equal(validateSafeEndpointUrl('https://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateSafeEndpointUrl('https://127.0.0.1:8006').valid, false);
  assert.equal(validateSafeEndpointUrl('http://example.com', { requireHttps: true }).valid, false);
  assert.equal(validateSafeEndpointUrl('file:///etc/passwd', { requireHttps: false }).valid, false);
  assert.equal(validateSafeEndpointUrl('https://api.github.com').valid, true);

  // Secret masking never exposes full value
  const masked = maskSecret('super-secret-token-98765');
  assert.ok(masked.includes('••••••'));
  assert.ok(!masked.includes('secret'));

  // Proxmox & UniFi adapters reject insecure non-loopback HTTP authenticated requests
  const pve = new ProxmoxAdapter({
    isMock: false,
    nodes: [{ name: 'pve-03', baseUrl: 'http://pve-03.example.internal:8006', tokenId: 'nexus-monitor@pve!tok', tokenSecret: 'dummy' }]
  });
  const pveRes = await pve._queryNodeApi(pve.nodes[0], '/nodes');
  assert.equal(pveRes.ok, false);
  assert.ok(pveRes.error.includes('INSECURE_HTTP_REJECTED'));

  const unifi = new UniFiAdapter({
    isMock: false,
    controllerUrl: 'http://unifi.example.internal:8443',
    username: 'nexus-monitor',
    password: 'dummy-password'
  });
  const unifiRes = await unifi.login();
  assert.equal(unifiRes.ok, false);
  assert.equal(unifiRes.status, 400);
});
