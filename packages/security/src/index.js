import crypto from 'node:crypto';
import { ROLES } from '../../contracts/src/index.js';

const ALGORITHM = 'aes-256-gcm';

/**
 * Encrypt sensitive integration credentials using AES-256-GCM
 */
export function encryptSecret(plaintext, keyHex) {
  const key = Buffer.from(keyHex || process.env.NEXUS_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');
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
  const key = Buffer.from(keyHex || process.env.NEXUS_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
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

/**
 * Create a signed HMAC-SHA256 token (self-contained JWT-like)
 */
export function signToken(payload, secret, expiresInSeconds = 86400) {
  const s = secret || process.env.JWT_SECRET || 'nexus-default-secret-change-in-prod';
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
    const s = secret || process.env.JWT_SECRET || 'nexus-default-secret-change-in-prod';
    
    const expectedSig = crypto
      .createHmac('sha256', s)
      .update(`${header}.${body}`)
      .digest('base64url');
      
    if (signature !== expectedSig) return null;
    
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

