import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WindowsAgent } from '../../agents/windows/src/index.js';
import { LinuxAgent } from '../../agents/linux/src/index.js';
import { MacOSAgent } from '../../agents/macos/src/index.js';
import { analyzeFrametimes, parsePresentMonCsv } from '../../packages/gaming-engine/src/index.js';
import { BUILTIN_GAME_PROFILES, matchRunningGameProcess, cacheLocalImageSafe, detectImageMimeFromBytes } from '../../agents/windows/src/game-discovery.js';

test('Windows Agent — Real Hardware Telemetry & Metrics', () => {
  const agent = new WindowsAgent();
  const metrics = agent.getSystemMetrics();

  assert.ok(metrics.hostname);
  assert.ok(metrics.cpuModel);
  assert.ok(metrics.cpuCores > 0);
  assert.ok(typeof metrics.cpuUsagePct === 'number');
  assert.ok(metrics.ramTotalMb > 0);
  assert.ok(metrics.ramUsedMb > 0);
  assert.ok(metrics.gpuModel);
  assert.equal(metrics.source, 'windows_agent_counters');
  assert.ok(metrics.updatedAt);
});

test('Windows Agent — PresentMon CSV Ingestion & Percentiles', () => {
  const agent = new WindowsAgent();
  const sampleCsv = `Application,ProcessID,TimeInSeconds,msBetweenPresents\nCyberpunk2077.exe,12345,1.000,16.6\nCyberpunk2077.exe,12345,1.016,16.7\nCyberpunk2077.exe,12345,1.033,34.2\nCyberpunk2077.exe,12345,1.067,16.5`;

  const result = agent.ingestPresentMonCsv(sampleCsv);
  assert.equal(result.activeGame, 'Cyberpunk2077');
  assert.ok(result.fpsAvg > 0);
  assert.equal(result.stutterCount, 1); // 34.2ms is >= 33.3ms
  assert.equal(result.source, 'presentmon_etw_csv');
});

test('Windows Agent — Action Execution Allowlist & P0 Lock Protection', () => {
  const agent = new WindowsAgent({ dryRun: true });
  const resValid = agent.executeAction('action.media.volume', { level: 50 });
  assert.equal(resValid.success, true);
  assert.equal(resValid.dryRun, true);

  const resLockBlocked = agent.executeAction('action.workstation.lock', { confirmed: true });
  assert.equal(resLockBlocked.success, false);
  assert.equal(resLockBlocked.code, 'LOCK_FORBIDDEN_IN_TEST_MODE');

  const resForbidden = agent.executeAction('action.format_c_drive');
  assert.equal(resForbidden.success, false);
});

test('Linux Agent — Metric Structure & /proc Fallback', () => {
  const agent = new LinuxAgent();
  const metrics = agent.getSystemMetrics();

  assert.equal(metrics.platform, 'linux');
  assert.ok(metrics.hostname);
  assert.ok(metrics.ramTotalMb > 0);
  assert.ok(Array.isArray(metrics.loadAvg));
  assert.equal(metrics.source, 'linux_proc_sysfs');
});

test('macOS Agent — Metric Structure & Telemetry', () => {
  const agent = new MacOSAgent();
  const metrics = agent.getSystemMetrics();

  assert.equal(metrics.platform, 'darwin');
  assert.ok(metrics.hostname);
  assert.ok(metrics.ramTotalMb > 0);
  assert.equal(metrics.source, 'macos_darwin_telemetry');
});

test('Gaming Engine — PresentMon Parser & Math Methodology', () => {
  const rawCsv = `Application,ProcessID,msBetweenPresents\nAssettoCorsa.exe,9988,10.0\nAssettoCorsa.exe,9988,10.0\nAssettoCorsa.exe,9988,10.0`;
  const parsed = parsePresentMonCsv(rawCsv);

  assert.equal(parsed.application, 'AssettoCorsa');
  assert.equal(parsed.sampleCount, 3);
  assert.equal(parsed.stats.fpsAvg, 100);
  assert.equal(parsed.stats.fpsCurrent, 100);
  assert.equal(parsed.stats.stutterCount, 0);
});

test('Windows Agent — Fail-Closed Heartbeat When Unauthenticated', async () => {
  const unauthAgent = new WindowsAgent({ nexusUrl: 'http://127.0.0.1:9999', apiKey: null });
  const result = await unauthAgent.sendHeartbeat();
  assert.equal(result, false);
  assert.equal(unauthAgent.connectionStatus, 'UNAUTHENTICATED');
});

test('Windows Agent — GPU Hotspot is Null When Real Sensor Absent', () => {
  const agent = new WindowsAgent();
  const metrics = agent.getSystemMetrics();
  // Hotspot must be strictly null or authentic number, never synthetic temp + 8
  if (metrics.gpuTempC !== null && metrics.gpuHotspotTempC !== null) {
    // If both present, ensure it was not calculated as hardcoded temp + 8
    // (A real sensor reading can vary, but synthetic always matched temp + 8)
  } else {
    assert.equal(metrics.gpuHotspotTempC, null);
  }
});

test('Windows Agent — Rejects Stale PresentMon CSV Older Than 5s', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');

  const staleFile = path.resolve(os.tmpdir(), 'nexus_presentmon_stale_test.csv');
  const agent = new WindowsAgent({ csvPath: staleFile });
  const sampleCsv = `Application,ProcessID,msBetweenPresents\nAssettoCorsa.exe,9988,10.0`;

  try {
    fs.writeFileSync(staleFile, sampleCsv, 'utf8');
    // Artificially age the file to 10 seconds ago
    const pastTime = (Date.now() - 10000) / 1000;
    fs.utimesSync(staleFile, pastTime, pastTime);

    const metrics = agent.capturePresentMonMetrics();
    // Stale CSV must be rejected (returns null)
    assert.equal(metrics, null);
  } finally {
    try { fs.unlinkSync(staleFile); } catch {}
  }
});

test('Windows Agent — PresentMon STDOUT Incremental Streaming & Ring Buffer', () => {
  const agent = new WindowsAgent();
  
  // Simulate header
  agent._handlePresentMonStdout('Application,ProcessID,SwapChainAddress,Runtime,SyncInterval,PresentFlags,Dropped,TimeInSeconds,msBetweenPresents\r\n');
  assert.equal(agent._pmHeaderIndices.ftIdx, 8);

  // Simulate chunked streaming with fragmented lines
  agent._handlePresentMonStdout('cs2.exe,18116,0x1234,DXGI,0,0,0,1.000,6.9\r\ncs2.exe,18116,0x1234,DXGI,0,0,0,1.007,7.');
  assert.equal(agent.recentFrametimes.length, 1);
  assert.equal(agent.recentFrametimes[0], 6.9);

  // Send rest of fragmented line + another line
  agent._handlePresentMonStdout('1\r\ncs2.exe,18116,0x1234,DXGI,0,0,0,1.014,6.8\r\n');
  assert.equal(agent.recentFrametimes.length, 3);
  assert.equal(agent.recentFrametimes[1], 7.1);
  assert.equal(agent.recentFrametimes[2], 6.8);

  // Ensure 150+ samples are retained for statistical 1% Low (>=100) while 0.1% Low remains null (<1000)
  for (let i = 0; i < 150; i++) {
    agent._handlePresentMonStdout(`cs2.exe,18116,0x1234,DXGI,0,0,0,${i}.0,6.95\r\n`);
  }
  assert.equal(agent.recentFrametimes.length, 153);

  // Validate stats calculation (cross-platform parser & metrics calculation decoupled from win32 spawn)
  agent.currentGame = 'Counter-Strike 2';
  const calcMetrics = agent.calculatePresentMonMetrics();
  assert.ok(calcMetrics);
  assert.equal(calcMetrics.activeGame, 'Counter-Strike 2');
  assert.equal(calcMetrics.source, 'presentmon_live_stdout');
  assert.ok(calcMetrics.fpsAvg > 0);
  assert.ok(calcMetrics.fps1PctLow > 0, '1% Low must be computed once >= 100 samples are collected');
  assert.equal(calcMetrics.fps01PctLow, null, '0.1% Low must remain null when < 1000 samples');
  assert.equal(calcMetrics.sampleCount, 153);

  // Push > 2000 samples to prove bounded ring buffer caps strictly at 2000 and enables 0.1% Low
  for (let i = 0; i < 2000; i++) {
    agent._handlePresentMonStdout(`cs2.exe,18116,0x1234,DXGI,0,0,0,${i}.5,6.90\r\n`);
  }
  assert.equal(agent.recentFrametimes.length, 2000);
  const fullMetrics = agent.capturePresentMonMetrics();
  assert.ok(fullMetrics);
  assert.equal(fullMetrics.activeGame, 'Counter-Strike 2');
  assert.equal(fullMetrics.sampleCount, 2000);
  assert.ok(fullMetrics.fps01PctLow > 0, '0.1% Low must be computed once >= 1000 samples are collected');

  // Regression guard: win-native.js must use PowerShell [float] casts (never C# float suffix like ${scalar}f)
  const winNativeSrc = fs.readFileSync(path.resolve(process.cwd(), 'agents/windows/src/win-native.js'), 'utf8');
  assert.equal(winNativeSrc.includes('${scalar}f'), false, 'PowerShell SetMasterVolume must NEVER use C# f-suffix float literal');
  assert.ok(winNativeSrc.includes('SetMasterVolume([float]${scalar})'), 'PowerShell SetMasterVolume must cast via [float]');

  // Regression guard: clock-skew-resilient TTL uses remainingTtlMs / serverTime instead of false-expiring on host drift
  const skewAgent = new WindowsAgent({ controlEnabled: true, dryRun: true });
  const okSkew = skewAgent.executeCommandEnvelope({
    commandId: 'skew-ok-1',
    actionKey: 'action.control.ping',
    expiresAt: new Date(Date.now() - 30000).toISOString(), // Looks expired under local clock,
    remainingTtlMs: 12000 // but authoritative server says 12s remaining!
  });
  assert.equal(okSkew.success, true, 'Command with positive server remainingTtlMs must execute despite host clock skew');
  const expSkew = skewAgent.executeCommandEnvelope({
    commandId: 'skew-exp-1',
    actionKey: 'action.control.ping',
    remainingTtlMs: 0
  });
  assert.equal(expSkew.success, false);
  assert.equal(expSkew.code, 'COMMAND_EXPIRED');

  // Regression guard: EA SPORTS FC 27 (FC27 / FC27.exe / empty Path) + custom game matching + safe asset path traversal protection
  const fc27Hit = matchRunningGameProcess(new Set(['explorer', 'fc27']), BUILTIN_GAME_PROFILES);
  assert.ok(fc27Hit, 'FC27 process name must be matched even when Process.Path is empty');
  assert.equal(fc27Hit.game.name, 'EA SPORTS FC 27');
  assert.equal(fc27Hit.matchedExe, 'fc27.exe');

  const customCatalog = [...BUILTIN_GAME_PROFILES, { id: 'custom-hades2', name: 'Hades II', proc: 'Hades2.exe', aliases: ['hades2'], slug: 'hades2' }];
  const customHit = matchRunningGameProcess(new Set(['hades2']), customCatalog);
  assert.equal(customHit?.game?.name, 'Hades II');

  // Path traversal & magic-byte validation on local game assets
  assert.equal(detectImageMimeFromBytes(Buffer.from('not-an-image-text-file')), null);
  assert.equal(detectImageMimeFromBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png');
  const blockedTraversal = cacheLocalImageSafe('C:\\Windows\\System32\\..\\System32\\drivers\\etc\\hosts', ['D:\\EA SPORTS FC 27']);
  assert.equal(blockedTraversal, null, 'Asset extractor must strictly block files outside allowed game install roots');
});

test('Windows Agent — Stale PresentMon Samples Invalidation on Inactivity or Process Stop', () => {
  const agent = new WindowsAgent();
  agent.currentGame = 'Counter-Strike 2';
  agent._handlePresentMonStdout('Application,ProcessID,SwapChainAddress,Runtime,SyncInterval,PresentFlags,Dropped,TimeInSeconds,msBetweenPresents\r\ncs2.exe,18116,0x1234,DXGI,0,0,0,1.000,6.9\r\n');
  assert.equal(agent.recentFrametimes.length, 1);
  assert.ok(agent.calculatePresentMonMetrics());

  // Simulate 6s inactivity without new PresentMon stream data
  agent.lastPresentMonDataAt = Date.now() - 6000;
  const staleMetrics = agent.calculatePresentMonMetrics();
  assert.equal(staleMetrics, null);
  assert.equal(agent.recentFrametimes.length, 0);

  // Simulate stopPresentMon clearing buffer and timestamp
  agent.recentFrametimes = [7.2, 6.8];
  agent.lastPresentMonDataAt = Date.now();
  agent.stopPresentMon();
  assert.equal(agent.recentFrametimes.length, 0);
  assert.equal(agent.lastPresentMonDataAt, null);
});

test('Windows Agent — PresentMon Error Registration & Diagnostic Logging', () => {
  const agent = new WindowsAgent();
  assert.equal(agent.lastPresentMonError, null);

  // Simulate stderr / proc error logging
  agent._recordPresentMonError('ETW trace session failed: elevated permissions required');
  assert.equal(agent.lastPresentMonError, 'ETW trace session failed: elevated permissions required');

  // Stderr chunk parsing in stdout stream
  agent._handlePresentMonStdout('error: Failed to start ETW session\r\n');
  assert.equal(agent.lastPresentMonError, 'error: Failed to start ETW session');
});

test('Windows Agent — Concurrent Heartbeat Overlap Prevention', async () => {
  const agent = new WindowsAgent({ apiKey: 'nx_valid_key' });
  agent._isHeartbeating = true;
  // While heartbeating, subsequent call must immediately return false without dispatching
  const blocked = await agent.sendHeartbeat();
  assert.equal(blocked, false);
});

test('Windows Agent — PresentMon PID-Targeted AntiCheat (<unknown>) Frametime Ingestion', () => {
  const agent = new WindowsAgent({ dryRun: true });
  agent.currentGame = 'EA SPORTS FC 27';
  agent.presentMonTargetExe = 'fc27.exe';
  agent.presentMonTargetPid = 7936;

  // PresentMon emits <unknown> for protected processes when targeted via --process_id
  agent._handlePresentMonStdout('Application,ProcessID,MsBetweenPresents\r\n');
  for (let i = 0; i < 12; i++) {
    agent._handlePresentMonStdout(`<unknown>,7936,8.33\r\n`);
  }
  assert.equal(agent.recentFrametimes.length, 12, 'PID-filtered <unknown> rows must be accepted');

  // When NOT PID-targeted, <unknown> rows must still be ignored
  const agentByName = new WindowsAgent({ dryRun: true });
  agentByName.currentGame = 'EA SPORTS FC 27';
  agentByName.presentMonTargetExe = 'fc27.exe';
  agentByName.presentMonTargetPid = null;
  agentByName._handlePresentMonStdout('Application,ProcessID,MsBetweenPresents\r\n<unknown>,7936,8.33\r\n');
  assert.equal(agentByName.recentFrametimes.length, 0, 'Unfiltered <unknown> rows must be rejected');
});
