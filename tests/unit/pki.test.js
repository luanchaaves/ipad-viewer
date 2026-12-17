import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const GENERATE_SCRIPT = path.join(ROOT_DIR, 'infrastructure/proxmox/generate-private-ca.sh');
const ROTATE_SCRIPT = path.join(ROOT_DIR, 'infrastructure/proxmox/rotate-or-revoke-ca.sh');
const NGINX_CONF = path.join(ROOT_DIR, 'infrastructure/nginx/nginx.conf');

function findBashAndOpenssl() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Git\\bin\\bash.exe',
        'C:\\Program Files\\Git\\usr\\bin\\bash.exe'
      ]
    : ['bash'];

  for (const bashBin of candidates) {
    const check = spawnSync(bashBin, ['-c', 'command -v openssl'], { encoding: 'utf8' });
    if (check.status === 0 && check.stdout.trim()) {
      return { bashBin };
    }
  }
  return null;
}

function toPosixPath(p) {
  if (process.platform !== 'win32') return p;
  return p.replace(/\\/g, '/');
}

test('PKI — Nginx serves /ca/nexus-root-ca.crl over HTTP (port 80) and HTTPS (port 443) as application/pkix-crl', () => {
  const conf = fs.readFileSync(NGINX_CONF, 'utf8');
  assert.ok(conf.includes('listen 80;'), 'Nginx must listen on port 80 for HTTP CDP retrieval');
  const crlMatches = conf.match(/location\s*=\s*\/ca\/nexus-root-ca\.crl/g) || [];
  assert.ok(crlMatches.length >= 2, 'Nginx must expose /ca/nexus-root-ca.crl on both port 80 (HTTP CDP) and port 443');
  assert.ok(conf.includes('default_type application/pkix-crl;'), 'CRL must use RFC 5280 MIME type application/pkix-crl');
  assert.ok(conf.includes('alias /etc/nginx/certs/ca.crl;'), 'Nginx must serve the binary DER ca.crl file');
});

test('PKI — generate-private-ca.sh & rotate-or-revoke-ca.sh preserve Root CA, emit CDP/SAN/EKU/KU/AKI and publish binary DER CRL', (t) => {
  const envTools = findBashAndOpenssl();
  if (!envTools) {
    // On Linux CI, bash + openssl MUST always be present; fail if missing on Linux!
    if (process.platform !== 'win32') {
      assert.fail('bash and openssl must be installed in Linux CI for PKI regression tests');
    }
    t.skip('Git Bash + OpenSSL not found on this Windows host');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-pki-test-'));
  const certsDir = path.join(tmpDir, 'certs');
  // RFC 5737 TEST-NET-3 documentation IP (zero private LAN IPs in tests)
  const testIp = '203.0.113.31';
  const testDns = 'nexus.home.arpa';
  const expectedCdp = `http://${testIp}/ca/nexus-root-ca.crl`;

  const runBash = (cmd, extraEnv = {}) => {
    const res = spawnSync(envTools.bashBin, ['-c', cmd], {
      encoding: 'utf8',
      env: {
        ...process.env,
        MSYS_NO_PATHCONV: '1',
        MSYS2_ARG_CONV_EXCL: '*',
        NEXUS_IP: testIp,
        NEXUS_DNS: testDns,
        CERTS_DIR: toPosixPath(certsDir),
        ...extraEnv
      }
    });
    if (res.status !== 0) {
      throw new Error(`Bash command failed (rc=${res.status}):\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
    }
    return res.stdout;
  };

  try {
    const genPosix = toPosixPath(GENERATE_SCRIPT);
    const rotPosix = toPosixPath(ROTATE_SCRIPT);
    const certsPosix = toPosixPath(certsDir);

    // 1. Initial CA + Leaf + DER CRL generation
    runBash(`bash "${genPosix}"`);

    const caSha1Initial = runBash(`openssl x509 -in "${certsPosix}/ca.crt" -noout -fingerprint -sha1`).trim();
    const serial1 = runBash(`openssl x509 -in "${certsPosix}/server.crt" -noout -serial`).trim();
    const certText = runBash(`openssl x509 -in "${certsPosix}/server.crt" -noout -text`);

    // Assert all required X.509 extensions on leaf certificate
    assert.ok(certText.includes(`IP Address:${testIp}`), 'Leaf cert must contain SAN IP');
    assert.ok(certText.includes(`DNS:${testDns}`), 'Leaf cert must contain primary SAN DNS');
    assert.ok(certText.includes('DNS:nexus-core.local'), 'Leaf cert must contain secondary SAN DNS');
    assert.ok(certText.includes('TLS Web Server Authentication'), 'Leaf cert must include serverAuth EKU');
    assert.ok(certText.includes('Digital Signature'), 'Leaf cert must include Digital Signature Key Usage');
    assert.ok(certText.includes('Key Encipherment'), 'Leaf cert must include Key Encipherment Key Usage');
    assert.ok(certText.includes('X509v3 Authority Key Identifier'), 'Leaf cert must include AKI');
    assert.ok(certText.includes(`URI:${expectedCdp}`), `Leaf cert must include HTTP CDP ${expectedCdp}`);

    // Assert key matches leaf certificate
    const certPub = runBash(`openssl x509 -in "${certsPosix}/server.crt" -noout -pubkey`).trim();
    const keyPub = runBash(`openssl pkey -in "${certsPosix}/server.key" -pubout`).trim();
    assert.equal(certPub, keyPub, 'Leaf private key must match leaf certificate public key');

    // Assert ca.crl is binary DER (ASN.1 SEQUENCE tag 0x30, NOT PEM ASCII) and ca.crl.pem is PEM
    const derBuf = fs.readFileSync(path.join(certsDir, 'ca.crl'));
    assert.equal(derBuf[0], 0x30, 'Published ca.crl MUST start with ASN.1 SEQUENCE byte 0x30 (binary DER)');
    assert.equal(derBuf.toString('utf8').includes('BEGIN X509 CRL'), false, 'Published ca.crl MUST NOT be PEM ASCII');

    const pemStr = fs.readFileSync(path.join(certsDir, 'ca.crl.pem'), 'utf8');
    assert.ok(pemStr.includes('-----BEGIN X509 CRL-----'), 'Internal ca.crl.pem must be PEM format');

    // Assert OpenSSL verifies DER CRL signature against Root CA & verifies leaf with CRL check
    runBash(`openssl crl -inform DER -in "${certsPosix}/ca.crl" -CAfile "${certsPosix}/ca.crt" -noout`);
    const verifyOut = runBash(`openssl verify -CAfile "${certsPosix}/ca.crt" -crl_check -CRLfile "${certsPosix}/ca.crl.pem" "${certsPosix}/server.crt"`);
    assert.ok(verifyOut.includes(': OK'), 'Leaf cert must pass openssl verify -crl_check');

    // 2. Rotate leaf certificate without regenerating Root CA (and without revoking old cert yet)
    const oldCertCopy = path.join(tmpDir, 'server-old.crt');
    fs.copyFileSync(path.join(certsDir, 'server.crt'), oldCertCopy);

    runBash(`bash "${rotPosix}" rotate-server`);

    const caSha1AfterRotate = runBash(`openssl x509 -in "${certsPosix}/ca.crt" -noout -fingerprint -sha1`).trim();
    const serial2 = runBash(`openssl x509 -in "${certsPosix}/server.crt" -noout -serial`).trim();
    assert.equal(caSha1AfterRotate, caSha1Initial, 'Root CA thumbprint MUST remain identical after leaf rotation');
    assert.notEqual(serial2, serial1, 'Rotated leaf certificate must have a new unique serial');

    // Verify new cert passes CRL check and old cert was NOT prematurely revoked
    runBash(`openssl verify -CAfile "${certsPosix}/ca.crt" -crl_check -CRLfile "${certsPosix}/ca.crl.pem" "${certsPosix}/server.crt"`);
    runBash(`openssl verify -CAfile "${certsPosix}/ca.crt" -crl_check -CRLfile "${certsPosix}/ca.crl.pem" "${toPosixPath(oldCertCopy)}"`);

    // 3. Refresh CRL (simulating weekly cron) MUST keep ca.crl in binary DER
    runBash(`bash "${rotPosix}" refresh-crl`);
    const derAfterCron = fs.readFileSync(path.join(certsDir, 'ca.crl'));
    assert.equal(derAfterCron[0], 0x30, 'Cron refresh-crl MUST keep ca.crl in binary DER format');
    assert.equal(derAfterCron.toString('utf8').includes('BEGIN X509 CRL'), false, 'Cron refresh-crl MUST NOT write PEM to ca.crl');

    // 4. Explicit revocation of old cert updates DER + PEM CRL so old cert fails -crl_check while new cert passes
    runBash(`bash "${rotPosix}" revoke "${toPosixPath(oldCertCopy)}"`);
    const derAfterRevoke = fs.readFileSync(path.join(certsDir, 'ca.crl'));
    assert.equal(derAfterRevoke[0], 0x30, 'Post-revocation ca.crl must remain binary DER');

    runBash(`openssl verify -CAfile "${certsPosix}/ca.crt" -crl_check -CRLfile "${certsPosix}/ca.crl.pem" "${certsPosix}/server.crt"`);
    const revokedCheck = spawnSync(
      envTools.bashBin,
      ['-c', `openssl verify -CAfile "${certsPosix}/ca.crt" -crl_check -CRLfile "${certsPosix}/ca.crl.pem" "${toPosixPath(oldCertCopy)}"`],
      { encoding: 'utf8' }
    );
    assert.notEqual(revokedCheck.status, 0, 'Revoked certificate MUST fail openssl verify -crl_check');
    assert.ok((revokedCheck.stdout + revokedCheck.stderr).toLowerCase().includes('revoked'), 'Failure must report certificate revoked');

    // 5. Verify PUBLIC_CERTS_DIR isolates ca.key completely outside Nginx mount
    const pubDir = path.join(tmpDir, 'certs-public');
    runBash(`bash "${rotPosix}" refresh-crl`, { PUBLIC_CERTS_DIR: toPosixPath(pubDir) });
    assert.equal(fs.existsSync(path.join(pubDir, 'ca.crt')), true);
    assert.equal(fs.existsSync(path.join(pubDir, 'ca.crl')), true);
    assert.equal(fs.existsSync(path.join(pubDir, 'server.crt')), true);
    assert.equal(fs.existsSync(path.join(pubDir, 'server.key')), true);
    assert.equal(fs.existsSync(path.join(pubDir, 'ca.key')), false, 'ca.key MUST NEVER be present in Nginx PUBLIC_CERTS_DIR');

    // 6. Verify partial CA absence (ca.crt without ca.key) fails safely instead of regenerating Root CA
    const partialDir = path.join(tmpDir, 'partial-ca');
    fs.mkdirSync(partialDir, { recursive: true });
    fs.copyFileSync(path.join(certsDir, 'ca.crt'), path.join(partialDir, 'ca.crt'));
    const partialRes = spawnSync(envTools.bashBin, ['-c', `bash "${genPosix}"`], {
      encoding: 'utf8',
      env: {
        ...process.env,
        MSYS_NO_PATHCONV: '1',
        MSYS2_ARG_CONV_EXCL: '*',
        NEXUS_IP: testIp,
        NEXUS_DNS: testDns,
        CERTS_DIR: toPosixPath(partialDir)
      }
    });
    assert.notEqual(partialRes.status, 0, 'Partial Root CA files must fail closed rather than silently regenerating a new Root CA');
    assert.ok((partialRes.stdout + partialRes.stderr).includes('Partial Root CA files detected'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
