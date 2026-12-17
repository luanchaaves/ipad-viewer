import crypto from 'node:crypto';
import { ROLES } from '../../contracts/src/index.js';

const ALGORITHM = 'aes-256-gcm';

function resolveEncryptionKey(keyHex) {
  const isStrictProd = process.env.NODE_ENV === 'production';
  const raw = keyHex || process.env.NEXUS_ENCRYPTION_KEY;
  if (!raw) {
    if (isStrictProd) {
      throw new Error('FATAL: NEXUS_ENCRYPTION_KEY must be explicitly configured in PRODUCTION mode.');
    }
    return Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  // Derive deterministic 32-byte key via SHA-256 when passphrase-style secret is provided
  return crypto.createHash('sha256').update(raw).digest();
}

/**
 * Encrypt sensitive integration credentials using AES-256-GCM
 */
export function encryptSecret(plaintext, keyHex) {
  const key = resolveEncryptionKey(keyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return {
    encryptedData: encrypted,
    iv: iv.toString('hex'),
    authTag: authTag,
    keyVersion: 1
  };
}

/**
 * Decrypt sensitive credentials using AES-256-GCM
 */
export function decryptSecret(encryptedData, ivHex, authTagHex, keyHex) {
  const key = resolveEncryptionKey(keyHex);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/**
 * Mask secret values so credentials are never returned verbatim to the frontend
 */
export function maskSecret(value) {
  if (!value || typeof value !== 'string') return null;
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 2)}••••••${value.slice(-2)}`;
}

/**
 * Validate outbound integration/healthcheck URLs against SSRF and insecure protocols
 */
export function validateSafeEndpointUrl(urlStr, { requireHttps = true, allowPrivateLan = false, allowLoopback = false } = {}) {
  if (!urlStr || typeof urlStr !== 'string') {
    return { valid: false, error: 'URL is required' };
  }
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    return { valid: false, error: 'Malformed URL' };
  }

  const allowedProtocols = requireHttps ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return { valid: false, error: requireHttps ? 'HTTPS protocol is required for authenticated endpoints' : `Unsupported protocol: ${parsed.protocol}` };
  }

  const host = (parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return { valid: false, error: 'Missing hostname' };

  // Block cloud metadata & link-local ranges unconditionally
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host.startsWith('fe80:')
  ) {
    return { valid: false, error: 'SSRF protection blocked metadata or link-local address' };
  }

  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.startsWith('127.');
  if (isLoopback && !allowLoopback) {
    return { valid: false, error: 'SSRF protection blocked loopback destination' };
  }

  const isPrivateIpv4 =
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);

  if (isPrivateIpv4 && !allowPrivateLan) {
    return { valid: false, error: 'SSRF protection blocked private network address for this integration type' };
  }

  return { valid: true, url: parsed.toString(), hostname: host, protocol: parsed.protocol };
}

/**
 * Hash password securely with native PBKDF2
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify password against salt:hash
 */
export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const verifyHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(verifyHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveJwtSecret(secret) {
  const s = secret || process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET must be explicitly configured in production.');
  }
  return 'nexus-default-secret-change-in-prod';
}

/**
 * Create a signed HMAC-SHA256 token (self-contained JWT-like)
 */
export function signToken(payload, secret, expiresInSeconds = 86400) {
  const s = resolveJwtSecret(secret);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const jti = crypto.randomUUID();
  const body = Buffer.from(JSON.stringify({ ...payload, exp, jti })).toString('base64url');
  
  const signature = crypto
    .createHmac('sha256', s)
    .update(`${header}.${body}`)
    .digest('base64url');
    
  return `${header}.${body}.${signature}`;
}

/**
 * Verify and decode an HMAC-SHA256 token
 */
export function verifyToken(token, secret) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    
    const [header, body, signature] = parts;
    const s = resolveJwtSecret(secret);
    
    const expectedSig = crypto
      .createHmac('sha256', s)
      .update(`${header}.${body}`)
      .digest('base64url');
      
    const bufA = Buffer.from(signature, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
    
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * RBAC Role Level Checker
 */
const ROLE_HIERARCHY = {
  [ROLES.ADMIN]: 100,
  [ROLES.OPERATOR]: 80,
  [ROLES.VIEWER]: 40,
  [ROLES.KIOSK]: 20,
  [ROLES.AGENT]: 50
};

export function hasRole(userRole, requiredRole) {
  const userLevel = ROLE_HIERARCHY[userRole] || 0;
  const requiredLevel = ROLE_HIERARCHY[requiredRole] || 100;
  return userLevel >= requiredLevel;
}

/**
 * Audit Log Formatter with Correlation ID
 */
export function createAuditEntry({ actor, action, resource, result = 'SUCCESS', correlationId, details = {} }) {
  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actor: actor || 'ANONYMOUS',
    action,
    resource,
    result,
    correlationId: correlationId || crypto.randomUUID(),
    details
  };
}

/**
 * Sliding Window In-Memory Rate Limiter
 */
export class RateLimiter {
  constructor({ windowMs = 60000, maxRequests = 100 } = {}) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.hits = new Map();
  }

  isAllowed(key) {
    const now = Date.now();
    const timestamps = this.hits.get(key) || [];
    const validTimestamps = timestamps.filter(t => now - t < this.windowMs);

    if (validTimestamps.length >= this.maxRequests) {
      this.hits.set(key, validTimestamps);
      return false;
    }

    validTimestamps.push(now);
    this.hits.set(key, validTimestamps);
    return true;
  }

  reset(key) {
    this.hits.delete(key);
  }
}

/**
 * Log Sanitization Helper
 * Redacts passwords, tokens, API keys, and sensitive authorization headers
 */
export function sanitizeLog(data) {
  if (typeof data !== 'string') {
    try {
      data = JSON.stringify(data);
    } catch {
      return String(data);
    }
  }

  return data
    .replace(/Bearer\s+[a-zA-Z0-9.\-_]+/gi, 'Bearer [REDACTED]')
    .replace(/PVEAPIToken=[^;\s&"']+/gi, 'PVEAPIToken=[REDACTED]')
    .replace(/(password|passwd|kioskPin|secret|token|apiKey)["']?\s*[:=]\s*["']?([^"'\s,}]+)/gi, '$1: "[REDACTED]"')
    .replace(/authorization["']?\s*[:=]\s*["']?[^"'\n,}]+/gi, 'authorization: "[REDACTED]"');
}

/**
 * Standard HTTP Security Headers
 */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' *; frame-ancestors 'none'"
};

