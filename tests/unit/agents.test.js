import test from 'node:test';
import assert from 'node:assert/strict';
import { WindowsAgent } from '../../agents/windows/src/index.js';
import { LinuxAgent } from '../../agents/linux/src/index.js';
import { MacOSAgent } from '../../agents/macos/src/index.js';
import { analyzeFrametimes, parsePresentMonCsv } from '../../packages/gaming-engine/src/index.js';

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

test('Windows Agent — Action Execution Allowlist', () => {
  const agent = new WindowsAgent();
  const resValid = agent.executeAction('action.media.volume', { level: 50 });
  assert.equal(resValid.success, true);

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
