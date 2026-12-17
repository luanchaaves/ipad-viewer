import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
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
 * Classify IPv4 and IPv6 addresses (including IPv4-mapped IPv6 ::ffff:*) against SSRF policies.
 */
export function isForbiddenIpAddress(rawIp, { allowPrivateLan = false, allowLoopback = false } = {}) {
  if (!rawIp || typeof rawIp !== 'string') return { forbidden: true, reason: 'Invalid IP address' };
  let ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      ip = tail;
    } else if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(tail)) {
      const [hi, lo] = tail.split(':').map(h => parseInt(h, 16));
      ip = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    } else {
      return { forbidden: true, reason: 'Malformed IPv4-mapped IPv6 address blocked' };
    }
  }

  // Unspecified / loopback / metadata / link-local IPv6
  if (ip === '::' || ip === '0:0:0:0:0:0:0:0') return { forbidden: true, reason: 'Unspecified IPv6 address blocked' };
  if (ip === '::1') return allowLoopback ? { forbidden: false } : { forbidden: true, reason: 'IPv6 loopback blocked' };
  if (/^fe[89ab][0-9a-f]:/.test(ip)) return { forbidden: true, reason: 'IPv6 link-local address blocked' };
  if (/^f[cd][0-9a-f]{2}:/.test(ip)) {
    return allowPrivateLan ? { forbidden: false } : { forbidden: true, reason: 'IPv6 ULA private network blocked' };
  }

  // IPv4 checks
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return { forbidden: true, reason: '0.0.0.0/8 unspecified network blocked' };
    if (a === 169 && b === 254) return { forbidden: true, reason: 'Cloud metadata / link-local 169.254.0.0/16 blocked' };
    if (a === 127) return allowLoopback ? { forbidden: false } : { forbidden: true, reason: 'IPv4 loopback 127.0.0.0/8 blocked' };
    if (a === 100 && b >= 64 && b <= 127) {
      return allowPrivateLan ? { forbidden: false } : { forbidden: true, reason: 'CGNAT 100.64.0.0/10 blocked' };
    }
    const isPrivateV4 = a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
    if (isPrivateV4 && !allowPrivateLan) {
      return { forbidden: true, reason: 'Private RFC1918 address blocked for this integration type' };
    }
  }

  return { forbidden: false };
}

/**
 * Validate outbound integration/healthcheck URLs against SSRF, IPv6 bypasses, and insecure protocols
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

  if (host === 'metadata.google.internal' || host === 'metadata' || host.endsWith('.internal.metadata')) {
    return { valid: false, error: 'SSRF protection blocked metadata hostname' };
  }

  const isLoopbackHost = host === 'localhost' || host.endsWith('.localhost');
  if (isLoopbackHost && !allowLoopback) {
    return { valid: false, error: 'SSRF protection blocked loopback destination' };
  }

  if (net.isIP(host)) {
    const ipCheck = isForbiddenIpAddress(host, { allowPrivateLan, allowLoopback });
    if (ipCheck.forbidden) {
      return { valid: false, error: `SSRF protection blocked address: ${ipCheck.reason}` };
    }
  }

  return { valid: true, url: parsed.toString(), hostname: host, protocol: parsed.protocol };
}

/**
 * DNS-Rebinding-Safe Endpoint Validator: resolves all A/AAAA records and rejects forbidden IPs.
 */
export async function validateSafeEndpointWithDns(urlStr, { requireHttps = true, allowPrivateLan = false, allowLoopback = false } = {}) {
  const base = validateSafeEndpointUrl(urlStr, { requireHttps, allowPrivateLan, allowLoopback });
  if (!base.valid) return base;

  const host = base.hostname;
  if (net.isIP(host)) return base;

  try {
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    for (const rec of records) {
      const ipCheck = isForbiddenIpAddress(rec.address, { allowPrivateLan, allowLoopback });
      if (ipCheck.forbidden) {
        return { valid: false, error: `DNS rebinding / SSRF blocked resolved IP (${rec.address}): ${ipCheck.reason}` };
      }
    }
    return { ...base, resolvedAddresses: records.map(r => r.address) };
  } catch {
    // Unresolvable hostnames fail safely during connect; still allow syntax save for offline LAN aliases unless forbidden
    return base;
  }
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

