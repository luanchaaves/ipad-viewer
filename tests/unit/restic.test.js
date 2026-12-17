import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const RESTIC_SCRIPT = path.join(ROOT_DIR, 'infrastructure/proxmox/restic-offhost-backup.sh');

function findBashBinary() {
  const candidates = process.platform === 'win32'
    ? ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files\\Git\\usr\\bin\\bash.exe']
    : ['/usr/bin/env'];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function toPosixPath(p) {
  if (process.platform !== 'win32') return p;
  return p.replace(/^([A-Za-z]):\\/, (_, d) => `/${d.toLowerCase()}/`).replace(/\\/g, '/');
}

test('Restic Script — Static Safety Guards Present (No Blind Auto-Init, No Unverified Prune)', () => {
  const src = fs.readFileSync(RESTIC_SCRIPT, 'utf8');
  assert.ok(src.includes('RESTIC_AUTHORIZED_DEST'), 'Must require explicit RESTIC_AUTHORIZED_DEST=true');
  assert.ok(src.includes('RESTIC_ALLOW_INIT'), 'Must gate restic init behind explicit RESTIC_ALLOW_INIT=true');
  assert.ok(src.includes('restic cat config'), 'Must inspect repository state with restic cat config');
  assert.ok(!src.includes('restic snapshots >/dev/null 2>&1 || restic init'), 'Must NEVER auto-init after generic snapshots failure');

  const execLines = src.split('\n').filter(l => !l.trim().startsWith('#')).join('\n');
  const backupIdx = execLines.indexOf('restic backup');
  const checkIdx = execLines.indexOf('restic check');
  const pruneIdx = execLines.indexOf('restic forget --prune');
  assert.ok(backupIdx > 0 && checkIdx > backupIdx && pruneIdx > checkIdx, 'Must execute backup -> check -> forget --prune strictly in order');
});

test('Restic Script — Behavioral Execution with Stubbed Restic Binary', (t) => {
  const bashBin = findBashBinary();
  if (!bashBin) {
    t.skip('No bash runtime found on host');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-restic-test-'));
  const binDir = path.join(tmpDir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const callLog = path.join(tmpDir, 'restic-calls.log');
  const pwFile = path.join(tmpDir, 'restic.pw');
  fs.writeFileSync(pwFile, 'dummy-test-passphrase\n');

  const stubRestic = path.join(binDir, 'restic');
  fs.writeFileSync(stubRestic, `#!/usr/bin/env bash
echo "$*" >> "${toPosixPath(callLog)}"
if [ "$1" = "cat" ] && [ "$2" = "config" ]; then
  case "\${MOCK_CAT_MODE:-ok}" in
    auth_error)
      echo "Fatal: wrong password or no key found" >&2
      exit 1
      ;;
    network_error)
      echo "Fatal: dial tcp: connection refused" >&2
      exit 1
      ;;
    missing_repo)
      echo "Fatal: unable to open config file: Is there a repository at the following location?" >&2
      exit 10
      ;;
    *)
      echo '{"id":"mock-repo"}'
      exit 0
      ;;
  esac
fi
if [ "$1" = "check" ] && [ "\${MOCK_CHECK_FAIL:-0}" = "1" ]; then
  echo "Fatal: repository integrity check failed" >&2
  exit 1
fi
exit 0
`, { mode: 0o755 });
  try { fs.chmodSync(stubRestic, 0o755); } catch {}

  const runWithEnv = (envFileContent, extraEnv = {}) => {
    fs.writeFileSync(callLog, '');
    const envPath = path.join(tmpDir, 'restic.env');
    fs.writeFileSync(envPath, envFileContent.replace(/\r\n/g, '\n'));
    const scriptArg = toPosixPath(RESTIC_SCRIPT);
    const args = process.platform === 'win32' ? [scriptArg] : ['bash', scriptArg];
    const pathSep = process.platform === 'win32' ? ':' : path.delimiter;
    const baseEnv = {
      ...process.env,
      RESTIC_ENV: toPosixPath(envPath),
      PATH: `${toPosixPath(binDir)}${pathSep}${process.platform === 'win32' ? '/usr/bin:/bin' : process.env.PATH}`,
      ...extraEnv
    };
    const res = spawnSync(bashBin, args, { env: baseEnv, encoding: 'utf8', timeout: 10000 });
    const calls = fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').filter(Boolean) : [];
    return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '', calls };
  };

  try {
    // 1. Missing RESTIC_AUTHORIZED_DEST=true must abort with exit 4 and ZERO restic calls
    const rUnauthDest = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="false"
`);
    assert.equal(rUnauthDest.status, 4);
    assert.equal(rUnauthDest.calls.length, 0);

    // 2. Unauthorized URI scheme must abort with exit 5 and ZERO restic calls
    const rBadUri = runWithEnv(`
RESTIC_REPOSITORY="/tmp/unapproved-dir"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
`);
    assert.equal(rBadUri.status, 5);
    assert.equal(rBadUri.calls.length, 0);

    // 3. Authentication failure (wrong password) must abort exit 1 — MUST NOT run init or prune
    const rAuthErr = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
RESTIC_ALLOW_INIT="true"
`, { MOCK_CAT_MODE: 'auth_error' });
    assert.equal(rAuthErr.status, 1);
    assert.ok(!rAuthErr.calls.some(c => c.startsWith('init')), 'Auth error must NEVER trigger restic init');
    assert.ok(!rAuthErr.calls.some(c => c.includes('--prune')), 'Auth error must NEVER trigger prune');

    // 4. Connectivity failure must abort exit 1 — MUST NOT run init or prune
    const rNetErr = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
RESTIC_ALLOW_INIT="true"
`, { MOCK_CAT_MODE: 'network_error' });
    assert.equal(rNetErr.status, 1);
    assert.ok(!rNetErr.calls.some(c => c.startsWith('init')), 'Network error must NEVER trigger restic init');

    // 5. Missing repository WITHOUT RESTIC_ALLOW_INIT=true must abort exit 3 (no auto-init!)
    const rMissingNoInit = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
RESTIC_ALLOW_INIT="false"
`, { MOCK_CAT_MODE: 'missing_repo' });
    assert.equal(rMissingNoInit.status, 3);
    assert.ok(!rMissingNoInit.calls.some(c => c.startsWith('init')), 'Missing repo without RESTIC_ALLOW_INIT must not init');

    // 6. Failed integrity check MUST block destructive forget --prune
    const rCheckFail = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
`, { MOCK_CAT_MODE: 'ok', MOCK_CHECK_FAIL: '1' });
    assert.notEqual(rCheckFail.status, 0);
    assert.ok(!rCheckFail.calls.some(c => c.includes('--prune')), 'Failed restic check must block forget --prune');

    // 7. Happy path runs cat config -> backup -> check -> forget --prune in exact sequence
    const rHappy = runWithEnv(`
RESTIC_REPOSITORY="sftp:user@nas.local:/backups/nexus"
RESTIC_PASSWORD_FILE="${toPosixPath(pwFile)}"
RESTIC_AUTHORIZED_DEST="true"
`, { MOCK_CAT_MODE: 'ok' });
    assert.equal(rHappy.status, 0);
    assert.equal(rHappy.calls[0], 'cat config');
    assert.ok(rHappy.calls[1].startsWith('backup '));
    assert.ok(rHappy.calls[2].startsWith('check '));
    assert.ok(rHappy.calls[3].startsWith('forget --prune'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
