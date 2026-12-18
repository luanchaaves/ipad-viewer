import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync, spawn } from 'node:child_process';
import { analyzeFrametimes, parsePresentMonCsv } from '../../../packages/gaming-engine/src/index.js';
import {
  getWindowsAudioState,
  getWindowsAudioStateFast,
  setWindowsAudio,
  setWindowsAudioFast,
  getWindowsMediaSessions,
  controlWindowsMediaSession,
  discoverAllowlistedApps,
  launchAllowlistedApp,
  openAuthorizedHttpsUrl,
  getNvidiaCaptureTelemetry,
  triggerNvidiaCaptureAction,
  triggerNvidiaCaptureActionFast
} from './win-native.js';
import { getSharedAudioDaemon, stopSharedAudioDaemon } from './win-audio-daemon.js';
import { BUILTIN_GAME_PROFILES, discoverInstalledGames, matchRunningGameProcess } from './game-discovery.js';

export const AGENT_VERSION = '2.5.0';

export const GAME_CATALOG = BUILTIN_GAME_PROFILES;

/**
 * NEXUS — Real Windows Workstation Telemetry & Authorized Control Agent
 * Strict separation:
 *   A) Passive Telemetry Agent (CPU, GPU, RAM, VRAM, PresentMon, Core Audio, GSMTC, NVIDIA App)
 *   B) Authorized Control Agent (outbound HTTPS command channel, strict allowlist, TTL, idempotency,
 *      anti-replay, emergency kill-switch, and P0 permanent lock-action protection).
 */
export class WindowsAgent {
  constructor({
    nexusUrl = 'http://localhost:3000',
    deviceId = 'pc-gamer-win11',
    apiKey = null,
    csvPath = null,
    presentMonPath = null,
    controlEnabled = process.env.NEXUS_CONTROL_ENABLED === 'true',
    allowLockAction = false,
    dryRun = undefined
  } = {}) {
    this.nexusUrl = nexusUrl;
    this.deviceId = deviceId;
    this.apiKey = apiKey;
    this.csvPath = csvPath || path.resolve(os.tmpdir(), 'nexus_presentmon.csv');
    this.presentMonPath = presentMonPath || process.env.PRESENTMON_PATH || null;
    this.foregroundApp = null;
    this.currentGame = null;
    this.currentGameExe = null;
    this.currentGameMeta = null;
    this.gameSessionStartedAt = null;
    this.recentFrametimes = [];
    this._maxFrametimeBuffer = 2000; // Sufficient for statistical 1% Low (>=100) and 0.1% Low (>=1000)
    this._sessionFrames = 0;
    this._sessionDurationMs = 0;
    this.cachedGpu = null;
    this._cachedPhysicalCores = null;
    this.discordRunning = false;
    this.lastCpuTicks = this._getCpuTicks();
    this.lastPerCoreTicks = this._getPerCoreCpuTicks();
    this.lastCollectedMetrics = null;
    this.isPaired = Boolean(apiKey);
    this.connectionStatus = apiKey ? 'INITIALIZED' : 'UNAUTHENTICATED';
    this.retryCount = 0;
    this._server = null;
    this._serverPort = null;
    this._isHeartbeating = false;
    this.presentMonProc = null;
    this.presentMonTargetExe = null;
    this._pmStdoutBuffer = '';
    this._pmHeaderIndices = null;
    this._pmLastStartAttemptAt = 0;
    this._pmAccessDenied = false;
    this.lastPresentMonDataAt = null;
    this.lastPresentMonError = null;

    // P0 Safety & Control Hardening
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.NEXUS_TEST_MODE === 'true' || Boolean(process.env.NODE_TEST_CONTEXT);
    this.dryRun = dryRun !== undefined ? Boolean(dryRun) : isTestEnv;
    this.controlEnabled = Boolean(controlEnabled);
    this.controlKillSwitch = false;
    // P0 Preventive Suspension: remote LockWorkStation is strictly disabled by default
    this.allowLockAction = Boolean(allowLockAction) && !this.dryRun;
    this._executedCommands = new Map(); // commandId -> { result, executedAt }
    this.actionAuditLog = [];

    // Throttled native caches (keep CPU overhead minimal on PC-LUAN)
    this._audioCache = { value: null, at: 0 };
    this._mediaCache = { value: null, at: 0 };
    this._captureCache = { value: null, at: 0 };
    this._appsCache = { value: null, at: 0 };
    this._gamesCache = { value: BUILTIN_GAME_PROFILES, at: 0 };
    this._customGames = [];
    this._cmdChannelRunning = false;
    this._cmdChannelAbort = null;
  }

  _getUniversalGameCatalog() {
    if (this.dryRun || os.platform() !== 'win32') {
      return discoverInstalledGames({ customGames: this._customGames });
    }
    const now = Date.now();
    if (!this._gamesCache.at || (now - this._gamesCache.at) > 300000) {
      try {
        const list = discoverInstalledGames({ customGames: this._customGames });
        this._gamesCache = { value: list, at: now };
      } catch {}
    }
    return this._gamesCache.value || BUILTIN_GAME_PROFILES;
  }

  updateCustomGames(customGames = []) {
    if (!Array.isArray(customGames)) return;
    const prevKey = JSON.stringify(this._customGames);
    const nextKey = JSON.stringify(customGames);
    if (prevKey !== nextKey) {
      this._customGames = customGames;
      this._gamesCache.at = 0; // Refresh universal catalog cleanly
    }
  }

  _getCpuTicks() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      for (const type in cpu.times) {
        total += cpu.times[type];
      }
      idle += cpu.times.idle;
    }
    return { idle, total };
  }

  _getPerCoreCpuTicks() {
    return os.cpus().map(cpu => {
      let total = 0;
      for (const type in cpu.times) total += cpu.times[type];
      return { idle: cpu.times.idle, total };
    });
  }

  calculatePerCoreCpuUsage() {
    const current = this._getPerCoreCpuTicks();
    const prev = this.lastPerCoreTicks || current;
    this.lastPerCoreTicks = current;
    return current.map((c, idx) => {
      const p = prev[idx] || c;
      const idleDiff = c.idle - p.idle;
      const totalDiff = c.total - p.total;
      if (totalDiff <= 0) return 0;
      return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
    });
  }

  discoverPhysicalCpuCores() {
    if (this._cachedPhysicalCores !== null) return this._cachedPhysicalCores;
    const logical = os.cpus().length || 1;
    if (os.platform() === 'win32' && !this.dryRun) {
      try {
        const out = execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfCores -Sum).Sum"', {
          timeout: 2500, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
        }).trim();
        const parsed = parseInt(out, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          this._cachedPhysicalCores = parsed;
          return parsed;
        }
      } catch {}
    }
    this._cachedPhysicalCores = Math.max(1, Math.floor(logical / 2));
    return this._cachedPhysicalCores;
  }

  /**
   * Calculate Real CPU Usage % between measurements
   */
  calculateCpuUsage() {
    const current = this._getCpuTicks();
    const idleDiff = current.idle - this.lastCpuTicks.idle;
    const totalDiff = current.total - this.lastCpuTicks.total;
    this.lastCpuTicks = current;

    if (totalDiff <= 0) return 0;
    const usage = Math.round((1 - idleDiff / totalDiff) * 100);
    return Math.max(0, Math.min(100, usage));
  }

  /**
   * Discover GPU dynamically via WMI/CIM or OS detection
   */
  discoverGpu() {
    if (this.cachedGpu !== null) return this.cachedGpu;

    if (os.platform() === 'win32') {
      try {
        const cmd = 'powershell -NoProfile -Command "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"';
        const stdout = execSync(cmd, { timeout: 3000, encoding: 'utf8' });
        const lines = stdout.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        // Prefer discrete GPU over integrated if multiple
        const discrete = lines.find(l => /geforce|rtx|gtx|radeon|arc/i.test(l)) || lines[0];
        this.cachedGpu = discrete || 'Standard Graphics Adapter';
        return this.cachedGpu;
      } catch {
        this.cachedGpu = 'Standard Windows Display Adapter';
        return this.cachedGpu;
      }
    }

    this.cachedGpu = 'Non-Windows Host Display';
    return this.cachedGpu;
  }

  /**
   * Query Real Hardware GPU Sensors (nvidia-smi, LibreHardwareMonitor, WMI)
   * Returns authentic readings or null if no real sensor is accessible.
   */
  _queryRealGpuSensors() {
    if (os.platform() === 'win32' && !this.dryRun) {
      // 1. Single fast nvidia-smi query for all authentic discrete GPU metrics (never mixes iGPU)
      try {
        const out = execSync(
          'nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,clocks.gr,clocks.mem,power.draw,fan.speed --format=csv,noheader,nounits',
          { timeout: 2000, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
        );
        const firstLine = out.trim().split(/\r?\n/)[0] || '';
        const rawParts = firstLine.split(',').map(s => s.trim());
        const num = (v) => {
          if (!v || /n\/a|not supported/i.test(v)) return null;
          const n = parseFloat(v);
          return Number.isFinite(n) ? n : null;
        };
        const gpuUsage = num(rawParts[0]);
        const gpuTemp = num(rawParts[1]);
        const vramUsed = num(rawParts[2]);
        const vramTotal = num(rawParts[3]);
        if (gpuUsage !== null && gpuTemp !== null) {
          return {
            gpuUsagePct: Math.round(gpuUsage),
            gpuTempC: Math.round(gpuTemp),
            gpuHotspotTempC: null, // Reported only if a dedicated sensor (e.g. LibreHardwareMonitor) provides it
            vramUsedMb: vramUsed !== null ? Math.round(vramUsed) : null,
            vramTotalMb: vramTotal !== null ? Math.round(vramTotal) : null,
            gpuClockMhz: num(rawParts[4]) !== null ? Math.round(num(rawParts[4])) : null,
            gpuMemClockMhz: num(rawParts[5]) !== null ? Math.round(num(rawParts[5])) : null,
            gpuPowerW: num(rawParts[6]) !== null ? Math.round(num(rawParts[6]) * 10) / 10 : null,
            gpuFanPct: num(rawParts[7]) !== null ? Math.round(num(rawParts[7])) : null
          };
        }
      } catch {}
    }

    // No synthetic simulation: return null when sensors are not accessible
    return {
      gpuUsagePct: null,
      gpuTempC: null,
      gpuHotspotTempC: null,
      vramUsedMb: null,
      vramTotalMb: null,
      gpuClockMhz: null,
      gpuMemClockMhz: null,
      gpuPowerW: null,
      gpuFanPct: null
    };
  }

  /**
   * Resolve PresentMon Binary Path
   */
  getPresentMonPath() {
    if (this.presentMonPath && fs.existsSync(this.presentMonPath)) {
      return this.presentMonPath;
    }
    const candidates = [
      process.env.PRESENTMON_PATH,
      'C:\\Tools\\PresentMon\\PresentMon.exe',
      'C:\\Program Files\\PresentMon\\PresentMon.exe'
    ].filter(Boolean);

    for (const c of candidates) {
      if (fs.existsSync(c)) {
        this.presentMonPath = c;
        return c;
      }
    }

    if (os.platform() === 'win32') {
      try {
        const out = execSync('where PresentMon.exe', { encoding: 'utf8', timeout: 1000, stdio: ['pipe', 'pipe', 'ignore'] }).trim();
        const first = out.split(/\r?\n/)[0]?.trim();
        if (first && fs.existsSync(first)) {
          this.presentMonPath = first;
          return first;
        }
      } catch {}
    }

    return null;
  }

  /**
   * Start Live PresentMon Child Process Stream
   */
  _recordPresentMonError(errMessage) {
    this.lastPresentMonError = errMessage;
    if (errMessage && /access denied|performance log users|elevated privilege/i.test(errMessage)) {
      this._pmAccessDenied = true;
    }
    if (errMessage) {
      console.error(`[WindowsAgent] PresentMon Error: ${errMessage}`);
    }
  }

  /**
   * Start Live PresentMon Child Process Stream
   */
  startPresentMon(gameExe, gamePid = null) {
    if (os.platform() !== 'win32' || !gameExe) return false;

    const pidNum = Number.isInteger(gamePid) && gamePid > 0 ? gamePid : null;

    // If already tracking this exact game & PID, keep existing process
    if (
      this.presentMonProc &&
      this.presentMonTargetExe === gameExe &&
      (!pidNum || this.presentMonTargetPid === pidNum)
    ) {
      return true;
    }

    // Backoff on repeated failures (and avoid looping endlessly when ETW permissions are missing)
    const now = Date.now();
    const backoffMs = this._pmAccessDenied ? 60000 : 15000;
    if (this._pmLastStartAttemptAt && (now - this._pmLastStartAttemptAt) < backoffMs) {
      return false;
    }
    this._pmLastStartAttemptAt = now;

    // Stop any existing process before starting a new target
    this.stopPresentMon();

    const pmBin = this.getPresentMonPath();
    if (!pmBin) {
      this._recordPresentMonError('PresentMon executable not found on host');
      return false;
    }

    try {
      this._pmStdoutBuffer = '';
      this._pmHeaderIndices = null;
      this.recentFrametimes = [];
      this._sessionFrames = 0;
      this._sessionDurationMs = 0;
      this.lastPresentMonDataAt = null;
      this.lastPresentMonError = null;
      this._pmAccessDenied = false;

      // Prefer --process_id when PID is known: PresentMon itself warns that --process_name
      // cannot target protected processes (e.g. EA AntiCheat / FC27) without elevation.
      const targetArgs = pidNum
        ? ['--process_id', String(pidNum)]
        : ['--process_name', gameExe];

      const args = [
        ...targetArgs,
        '--session_name', 'nexus_pm',
        '--stop_existing_session',
        '--output_stdout',
        '--v1_metrics',
        '--no_console_stats'
      ];

      const proc = spawn(pmBin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });

      this.presentMonProc = proc;
      this.presentMonTargetExe = gameExe;
      this.presentMonTargetPid = pidNum;

      proc.stdout.on('data', (chunk) => {
        this._handlePresentMonStdout(chunk.toString('utf8'));
      });

      proc.stderr.on('data', (chunk) => {
        const raw = chunk.toString('utf8');
        const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const line of lines) {
          // Ignore PresentMon multi-line non-fatal warnings unless an actual error appears
          if (/^error:/i.test(line) || /failed to start trace session|access denied/i.test(line)) {
            this._recordPresentMonError(line);
          }
        }
      });

      proc.on('error', (err) => {
        this._recordPresentMonError(err?.message || String(err));
        if (this.presentMonProc === proc) {
          this.presentMonProc = null;
          this.presentMonTargetExe = null;
          this.presentMonTargetPid = null;
          this.recentFrametimes = [];
          this.lastPresentMonDataAt = null;
        }
      });

      proc.on('exit', (code, signal) => {
        if (code !== 0 && code !== null) {
          this._recordPresentMonError(
            this.lastPresentMonError || `PresentMon exited with code ${code}${signal ? ` (${signal})` : ''}`
          );
        }
        if (this.presentMonProc === proc) {
          this.presentMonProc = null;
          this.presentMonTargetExe = null;
          this.presentMonTargetPid = null;
          this.recentFrametimes = [];
          this.lastPresentMonDataAt = null;
        }
      });

      return true;
    } catch (err) {
      this._recordPresentMonError(err?.message || String(err));
      this.presentMonProc = null;
      this.presentMonTargetExe = null;
      this.presentMonTargetPid = null;
      this.recentFrametimes = [];
      this.lastPresentMonDataAt = null;
      return false;
    }
  }

  /**
   * Stop Live PresentMon Process & Clean ETW Session
   */
  stopPresentMon() {
    if (this.presentMonProc) {
      try {
        const pid = this.presentMonProc.pid;
        this.presentMonProc.kill('SIGTERM');
        if (os.platform() === 'win32' && pid) {
          try {
            execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore', timeout: 1000 });
          } catch {}
        }
      } catch {}
      this.presentMonProc = null;
      this.presentMonTargetExe = null;
      this.presentMonTargetPid = null;
      // Cleanly terminate our named ETW session so it never stays orphaned
      if (os.platform() === 'win32' && !this.dryRun) {
        const pmBin = this.getPresentMonPath();
        if (pmBin) {
          try {
            execSync(`"${pmBin}" --session_name nexus_pm --terminate_existing_session`, {
              stdio: 'ignore',
              timeout: 1200,
              windowsHide: true
            });
          } catch {}
        }
      }
    }
    this._pmStdoutBuffer = '';
    this._pmHeaderIndices = null;
    this.recentFrametimes = [];
    this._sessionFrames = 0;
    this._sessionDurationMs = 0;
    this.lastPresentMonDataAt = null;
  }

  /**
   * Handle Incremental PresentMon STDOUT Chunks (strict header matching — zero fixed-column guessing)
   */
  _handlePresentMonStdout(chunk) {
    this._pmStdoutBuffer += chunk;
    const lines = this._pmStdoutBuffer.split(/\r?\n/);
    this._pmStdoutBuffer = lines.pop() || '';

    const targetNorm = this.presentMonTargetExe ? this.presentMonTargetExe.replace(/\.exe$/i, '').toLowerCase() : null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const low = trimmed.toLowerCase();
      if (low.includes('application') && (low.includes('msbetweenpresents') || low.includes('frametime') || low.includes('msbetweendisplaychange'))) {
        const headers = low.split(',').map(h => h.trim());
        const appIdx = headers.findIndex(h => h === 'application' || h.includes('application') || h === 'processname');
        let ftIdx = headers.findIndex(h => h === 'msbetweenpresents' || h === 'frametime');
        if (ftIdx === -1) ftIdx = headers.findIndex(h => h.includes('msbetweenpresents') || h.includes('frametime') || h.includes('msbetweendisplaychange'));
        this._pmHeaderIndices = { appIdx, ftIdx };
        continue;
      }

      if (trimmed.startsWith('//') || low.startsWith('warning:') || low.startsWith('error:')) {
        if (low.startsWith('error:') || low.includes('access denied')) {
          this._recordPresentMonError(trimmed);
        }
        continue;
      }

      // Strictly require matched CSV header before parsing numeric columns (never guess index 8!)
      if (!this._pmHeaderIndices || this._pmHeaderIndices.ftIdx === -1) continue;

      const cols = trimmed.split(',').map(c => c.trim());
      const { appIdx, ftIdx } = this._pmHeaderIndices;
      if (cols.length <= Math.max(appIdx, ftIdx)) continue;

      if (targetNorm && appIdx !== -1 && cols[appIdx]) {
        const rowApp = cols[appIdx].replace(/\.exe$/i, '').toLowerCase();
        // When PresentMon is targeting a protected process via --process_id (e.g. EA AntiCheat / FC27),
        // PresentMon already filters strictly to that PID and emits '<unknown>' for Application.
        const isPidFilteredUnknown = this.presentMonTargetPid && (rowApp === '<unknown>' || rowApp === 'unknown');
        if (!isPidFilteredUnknown && rowApp !== targetNorm) continue;
      }

      const ft = parseFloat(cols[ftIdx]);
      if (!isNaN(ft) && ft > 0 && ft < 1000) {
        this.recentFrametimes.push(ft);
        if (this.recentFrametimes.length > this._maxFrametimeBuffer) {
          this.recentFrametimes.shift();
        }
        this._sessionFrames++;
        this._sessionDurationMs += ft;
        this.lastPresentMonDataAt = Date.now();
        this.lastPresentMonError = null;
        this._pmAccessDenied = false;
      }
    }
  }

  /**
   * Query Running Processes (Name + PID) for Known Game Executables + Discord status in a SINGLE fast PowerShell call
   */
  detectActiveGame() {
    if (os.platform() === 'win32' && !this.dryRun) {
      try {
        const cmd = 'powershell -NoProfile -Command "Get-Process | ForEach-Object { \\"$($_.ProcessName)|$($_.Id)\\" }"';
        const stdout = execSync(cmd, { timeout: 2000, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
        const procs = new Set();
        const pidMap = new Map();
        for (const rawLine of stdout.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          const sep = line.lastIndexOf('|');
          const name = (sep > 0 ? line.slice(0, sep) : line).trim().toLowerCase();
          const pid = sep > 0 ? parseInt(line.slice(sep + 1), 10) : NaN;
          if (!name) continue;
          procs.add(name);
          if (Number.isInteger(pid) && pid > 0 && !pidMap.has(name)) {
            pidMap.set(name, pid);
          }
        }
        this.discordRunning = procs.has('discord');
        const hit = matchRunningGameProcess(procs, this._getUniversalGameCatalog());
        if (hit && hit.game) {
          const g = hit.game;
          const matchedStem = String(hit.matchedExe || g.proc || '').replace(/\.exe$/i, '').toLowerCase();
          const matchedPid = pidMap.get(matchedStem) || null;
          if (this.currentGame !== g.name || (matchedPid && this.currentGamePid && this.currentGamePid !== matchedPid)) {
            this.gameSessionStartedAt = new Date().toISOString();
            this._sessionFrames = 0;
            this._sessionDurationMs = 0;
            this._pmLastStartAttemptAt = 0;
          }
          this.currentGame = g.name;
          this.currentGameExe = hit.matchedExe || g.proc;
          this.currentGamePid = matchedPid;
          this.currentGameMeta = g;
          return g.name;
        }
      } catch {}
    }

    this.currentGame = null;
    this.currentGameExe = null;
    this.currentGamePid = null;
    this.currentGameMeta = null;
    this.gameSessionStartedAt = null;
    return null;
  }

  getGamingTelemetryState() {
    if (!this.currentGame) return 'NO_GAME';
    if (this.lastPresentMonError) return 'CAPTURE_ERROR';
    if (this.lastPresentMonDataAt && (Date.now() - this.lastPresentMonDataAt <= 5000) && this.recentFrametimes.length > 0) {
      return 'LIVE';
    }
    if (this.presentMonProc) return 'STALE';
    return this.getPresentMonPath() ? 'CAPTURE_ERROR' : 'UNAVAILABLE';
  }

  /**
   * Calculate PresentMon statistical metrics from active buffer.
   * Cross-platform calculation decoupled from Windows process spawning.
   * Automatically invalidates stale samples if PresentMon stopped emitting data (> 5000ms ago).
   */
  calculatePresentMonMetrics(gameName = this.currentGame) {
    // Invalidate stale samples if PresentMon stopped emitting data (> 5000ms ago)
    if (this.lastPresentMonDataAt && (Date.now() - this.lastPresentMonDataAt > 5000)) {
      this.recentFrametimes = [];
      this.lastPresentMonDataAt = null;
      return null;
    }

    if (!this.recentFrametimes || this.recentFrametimes.length === 0) {
      return null;
    }

    const stats = analyzeFrametimes(this.recentFrametimes, { requireMinSamples: true });
    const sessionFpsAvg = this._sessionDurationMs > 0 ? Math.round((this._sessionFrames * 1000) / this._sessionDurationMs) : stats.fpsAvg;
    return {
      activeGame: gameName || this.currentGame,
      ...stats,
      sessionFpsAvg,
      sessionFrames: this._sessionFrames,
      recentFrametimes: this.recentFrametimes.slice(-160), // Cap network payload while keeping full 2000-sample stats
      telemetryState: 'LIVE',
      source: 'presentmon_live_stdout',
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Real PresentMon Integration & Detection
   * Captures frametime stats from live PresentMon process or CSV stream.
   * Returns null if PresentMon is not running or unavailable.
   */
  capturePresentMonMetrics() {
    // Cross-platform: In non-Windows environments (e.g. Linux CI / Unit Tests),
    // calculate metrics from buffered stream data without attempting win32 child_process execution.
    if (os.platform() !== 'win32') {
      return this.calculatePresentMonMetrics();
    }

    // Lifecycle: If a game is active, ensure PresentMon is streaming (preferring PID for AntiCheat-protected games like FC27)
    if (this.currentGameExe) {
      if (
        !this.presentMonProc ||
        this.presentMonTargetExe !== this.currentGameExe ||
        (this.currentGamePid && this.presentMonTargetPid !== this.currentGamePid)
      ) {
        this.startPresentMon(this.currentGameExe, this.currentGamePid);
      }
    } else if (!this.currentGame) {
      if (this.presentMonProc) {
        this.stopPresentMon();
      }
      this.recentFrametimes = [];
      this.lastPresentMonDataAt = null;
      return null;
    }

    // 1. Live stream samples from PresentMon STDOUT
    const streamMetrics = this.calculatePresentMonMetrics();
    if (streamMetrics) {
      return streamMetrics;
    }

    // 2. Safe fallback for external non-locked CSV (e.g. offline testing or separate logger)
    try {
      const targetFile = this.csvPath;
      if (fs.existsSync(targetFile)) {
        const stats = fs.statSync(targetFile);
        const ageMs = Date.now() - stats.mtimeMs;
        // Reject stale CSV (must be modified within the last 5000ms by an active capture)
        if (ageMs <= 5000) {
          const csv = fs.readFileSync(targetFile, 'utf8');
          return this.ingestPresentMonCsv(csv);
        }
      }
    } catch {}

    // Invalidate and return null when no valid samples are available
    this.recentFrametimes = [];
    return null;
  }

  _getCachedNativeTelemetry() {
    if (this.dryRun || os.platform() !== 'win32') {
      return {
        audio: { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, source: 'UNAVAILABLE' },
        media: { available: false, sessions: [], activeSession: null, source: 'UNAVAILABLE' },
        capture: { preferredProvider: 'NVIDIA_APP', nvidiaInstalled: false, overlayRunning: false, obsInstalled: false, hotkeys: {}, clipsCount: 0, clips: [], source: 'UNAVAILABLE' },
        installedApps: []
      };
    }
    const now = Date.now();
    if (!this._audioCache.value || now - this._audioCache.at > 4000) {
      this._audioCache = { value: getWindowsAudioState(), at: now };
    }
    if (!this._mediaCache.value || now - this._mediaCache.at > 4000) {
      this._mediaCache = { value: getWindowsMediaSessions({ includeThumbnail: true }), at: now };
    }
    if (!this._captureCache.value || now - this._captureCache.at > 15000) {
      this._captureCache = { value: getNvidiaCaptureTelemetry(), at: now };
    }
    if (!this._appsCache.value || now - this._appsCache.at > 30000) {
      this._appsCache = {
        value: discoverAllowlistedApps().map(({ _exe, _args, _protocol, _urlFallback, ...pub }) => pub),
        at: now
      };
    }
    return {
      audio: this._audioCache.value,
      media: this._mediaCache.value,
      capture: this._captureCache.value,
      installedApps: this._appsCache.value
    };
  }

  /**
   * Collect Live Workstation Telemetry
   * All unmonitored sensors strictly return null.
   */
  getSystemMetrics() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const cpus = os.cpus();
    const cpuUsagePct = this.calculateCpuUsage();
    const cpuPerCorePct = this.calculatePerCoreCpuUsage();
    const cpuPhysicalCores = this.discoverPhysicalCpuCores();
    const activeGame = this.detectActiveGame();
    const gpuSensors = this._queryRealGpuSensors();
    const presentMonStats = this.capturePresentMonMetrics();
    const telemetryState = this.getGamingTelemetryState();
    const native = this._getCachedNativeTelemetry();

    const presentMonRemediation = this._pmAccessDenied
      ? 'Adicionar o usuário local ao grupo "Usuários de log de desempenho" (Performance Log Users) via PowerShell elevado e efetuar novo logon.'
      : null;

    const snapshot = {
      agentVersion: AGENT_VERSION,
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpuModel: cpus[0]?.model || 'Standard CPU',
      cpuCores: cpus.length,
      cpuPhysicalCores,
      cpuUsagePct,
      cpuPerCorePct,
      ramTotalMb: Math.round(totalMem / (1024 * 1024)),
      ramUsedMb: Math.round(usedMem / (1024 * 1024)),
      ramFreeMb: Math.round(freeMem / (1024 * 1024)),
      ramUsagePct: Math.round((usedMem / totalMem) * 100),
      gpuModel: this.discoverGpu(),
      gpuUsagePct: gpuSensors.gpuUsagePct,
      gpuTempC: gpuSensors.gpuTempC,
      gpuHotspotTempC: gpuSensors.gpuHotspotTempC,
      vramUsedMb: gpuSensors.vramUsedMb,
      vramTotalMb: gpuSensors.vramTotalMb,
      gpuClockMhz: gpuSensors.gpuClockMhz,
      gpuMemClockMhz: gpuSensors.gpuMemClockMhz,
      gpuPowerW: gpuSensors.gpuPowerW,
      gpuFanPct: gpuSensors.gpuFanPct,
      activeGame: activeGame || null,
      activeGameMeta: this.currentGameMeta ? { ...this.currentGameMeta, sessionStartedAt: this.gameSessionStartedAt } : null,
      foregroundApp: this.foregroundApp || (activeGame ? activeGame : 'Desktop'),
      discordRunning: this.discordRunning,
      gamingTelemetry: presentMonStats,
      telemetryState,
      presentMon: {
        installed: Boolean(this.getPresentMonPath()),
        running: Boolean(this.presentMonProc),
        state: telemetryState,
        accessDenied: this._pmAccessDenied,
        lastError: this.lastPresentMonError || null,
        remediation: presentMonRemediation,
        lastSampleAt: this.lastPresentMonDataAt ? new Date(this.lastPresentMonDataAt).toISOString() : null,
        bufferSize: this.recentFrametimes.length
      },
      audio: native.audio,
      media: native.media,
      capture: native.capture,
      installedApps: native.installedApps,
      installedGames: this._getUniversalGameCatalog()
        .filter(g => g.installed || g.custom)
        .map(g => ({
          id: g.id, name: g.name, proc: g.proc, aliases: g.aliases, platform: g.platform,
          steamAppId: g.steamAppId, slug: g.slug, accent: g.accent, secondary: g.secondary,
          installed: Boolean(g.installed), discoverySource: g.discoverySource,
          assets: g.assets ? {
            icon: g.assets.icon || null,
            logo: g.assets.logo || null,
            cover: g.assets.cover || null,
            source: g.assets.source || 'GENERIC_FALLBACK'
          } : null
        })),
      controlCapabilities: {
        agentVersion: AGENT_VERSION,
        controlEnabled: this.controlEnabled,
        killSwitch: this.controlKillSwitch,
        allowLockAction: this.allowLockAction,
        outboundChannel: true,
        fastLongPollChannel: this._cmdChannelRunning,
        interactiveSession: os.platform() === 'win32' ? (process.env.SESSIONNAME || 'Console') !== 'Services' : true,
        supportedActions: [
          'action.control.ping',
          'action.audio.set_volume', 'action.audio.step_volume', 'action.audio.mute', 'action.audio.mic_mute',
          'action.media.play_pause', 'action.media.play', 'action.media.pause', 'action.media.next', 'action.media.previous', 'action.media.shuffle', 'action.media.repeat',
          'action.app.launch', 'action.url.open', 'action.focus.toggle',
          'action.capture.start_recording', 'action.capture.stop_recording', 'action.capture.record_toggle',
          'action.capture.instant_replay', 'action.capture.toggle_replay', 'action.capture.screenshot',
          'action.capture.overlay', 'action.capture.open_gallery', 'action.capture.open_clip'
        ]
      },
      uptimeSeconds: Math.round(os.uptime()),
      source: 'windows_agent_counters',
      updatedAt: new Date().toISOString()
    };
    this.lastCollectedMetrics = snapshot;
    return snapshot;
  }

  /**
   * Ingest Raw PresentMon CSV Log or Frametime Array
   */
  ingestPresentMonCsv(csvData) {
    const parsed = parsePresentMonCsv(csvData);
    if (parsed.application) {
      this.currentGame = parsed.application;
    }
    this.recentFrametimes = parsed.frametimesMs;
    return {
      activeGame: this.currentGame,
      ...parsed.stats,
      sampleCount: parsed.sampleCount,
      recentFrametimes: [...parsed.frametimesMs],
      source: 'presentmon_etw_csv',
      timestamp: new Date().toISOString()
    };
  }

  ingestFrametimes(frametimesMs, gameName = null) {
    if (gameName) this.currentGame = gameName;
    this.recentFrametimes = frametimesMs;
    const stats = analyzeFrametimes(frametimesMs);

    return {
      activeGame: this.currentGame,
      ...stats,
      sampleCount: frametimesMs.length,
      recentFrametimes: [...frametimesMs],
      source: 'frametime_ingestion',
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Pair with NEXUS Core
   */
  async pair({ nexusUrl, pairingCode, token = null }) {
    this.nexusUrl = nexusUrl || this.nexusUrl;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${this.nexusUrl}/api/v1/devices/pair`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          deviceId: this.deviceId,
          deviceName: `Windows Workstation (${os.hostname()})`,
          platform: os.platform(),
          arch: os.arch(),
          pairingCode
        })
      });
      const data = await res.json();
      if (data.success) {
        this.isPaired = true;
        this.apiKey = data.apiKey;
        this.connectionStatus = 'PAIRED';
        return { success: true, apiKey: data.apiKey };
      }
      return { success: false, error: data.error };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Send Heartbeat Telemetry to standardized /api/v1/devices/heartbeat endpoint
   */
  async sendHeartbeat() {
    if (!this.nexusUrl) return false;
    if (!this.apiKey) {
      this.connectionStatus = 'UNAUTHENTICATED';
      return false;
    }
    if (this._isHeartbeating) {
      return false; // Prevent concurrent overlapping heartbeat execution
    }
    this._isHeartbeating = true;
    try {
      const metrics = this.getSystemMetrics();
      const headers = {
        'Content-Type': 'application/json',
        'X-Device-Key': this.apiKey,
        'Authorization': `Bearer ${this.apiKey}`
      };
      const payload = JSON.stringify({
        deviceId: this.deviceId,
        metrics
      });

      let res = await fetch(`${this.nexusUrl}/api/v1/devices/heartbeat`, {
        method: 'POST',
        headers,
        body: payload
      });

      if (!res.ok && res.status === 404) {
        // Fallback to legacy endpoint if core has not updated
        res = await fetch(`${this.nexusUrl}/api/v1/agents/heartbeat`, {
          method: 'POST',
          headers,
          body: payload
        });
      }

      if (res.ok) {
        this.connectionStatus = 'ONLINE';
        this.retryCount = 0;
        // Outbound HTTPS Control Channel: process any authorized pending commands returned by Core API
        try {
          const hbBody = await res.json();
          if (hbBody?.controlPolicy) {
            this.controlKillSwitch = Boolean(hbBody.controlPolicy.killSwitch);
          }
          if (Array.isArray(hbBody?.customGames)) {
            this.updateCustomGames(hbBody.customGames);
          }
          if (this.controlEnabled && !this.controlKillSwitch && Array.isArray(hbBody?.pendingCommands) && hbBody.pendingCommands.length > 0) {
            for (const cmd of hbBody.pendingCommands) {
              const execRes = await this.executeCommandEnvelopeAsync({ ...cmd, serverTime: hbBody.serverTime || null });
              await this.ackCommand(cmd.commandId, execRes);
            }
          }
        } catch {}
        return true;
      }
      this.connectionStatus = 'DEGRADED';
      return false;
    } catch {
      this.connectionStatus = 'DISCONNECTED';
      this.retryCount++;
      return false;
    } finally {
      this._isHeartbeating = false;
    }
  }

  /**
   * Decoupled Outbound HTTPS Long-Poll Command Channel (ZERO inbound Windows ports!)
   * Eliminates heartbeat wait latency: Core API wakes this loop in <3ms when a command arrives,
   * and PersistentAudioDaemon executes Core Audio commands in ~25ms!
   */
  startCommandChannel() {
    if (this._cmdChannelRunning || !this.controlEnabled || !this.nexusUrl || !this.apiKey) return false;
    this._cmdChannelRunning = true;
    if (os.platform() === 'win32' && !this.dryRun) {
      getSharedAudioDaemon().start().catch(() => {});
    }

    const loop = async () => {
      let backoffMs = 500;
      while (this._cmdChannelRunning) {
        if (!this.apiKey || this.controlKillSwitch) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
        const ctrl = new AbortController();
        this._cmdChannelAbort = ctrl;
        try {
          const url = `${this.nexusUrl}/api/v1/devices/commands/poll?deviceId=${encodeURIComponent(this.deviceId)}&waitMs=25000`;
          const res = await fetch(url, {
            method: 'GET',
            headers: {
              'X-Device-Key': this.apiKey,
              'Authorization': `Bearer ${this.apiKey}`,
              'Accept': 'application/json'
            },
            signal: ctrl.signal
          });
          if (!res.ok) {
            if (res.status === 404) {
              // Core API older than 2.5 — sleep quietly and rely on heartbeat fallback
              await new Promise(r => setTimeout(r, 15000));
            } else {
              await new Promise(r => setTimeout(r, Math.min(10000, backoffMs)));
              backoffMs = Math.min(10000, backoffMs * 1.6);
            }
            continue;
          }
          backoffMs = 500;
          const body = await res.json().catch(() => ({}));
          if (body?.controlPolicy) {
            this.controlKillSwitch = Boolean(body.controlPolicy.killSwitch);
          }
          if (Array.isArray(body?.pendingCommands) && body.pendingCommands.length > 0 && !this.controlKillSwitch) {
            for (const cmd of body.pendingCommands) {
              const execRes = await this.executeCommandEnvelopeAsync({ ...cmd, serverTime: body.serverTime || null });
              await this.ackCommand(cmd.commandId, execRes);
            }
          }
        } catch (err) {
          if (!this._cmdChannelRunning) break;
          const jitter = Math.floor(Math.random() * 400);
          await new Promise(r => setTimeout(r, Math.min(10000, backoffMs) + jitter));
          backoffMs = Math.min(10000, backoffMs * 1.6);
        } finally {
          this._cmdChannelAbort = null;
        }
      }
    };
    loop().catch(() => {});
    return true;
  }

  stopCommandChannel() {
    this._cmdChannelRunning = false;
    if (this._cmdChannelAbort) {
      try { this._cmdChannelAbort.abort(); } catch {}
      this._cmdChannelAbort = null;
    }
    stopSharedAudioDaemon();
  }

  /**
   * Async ultra-fast command envelope executor using PersistentAudioDaemon (~25ms for Core Audio)
   * Preserves all P0 safety guards (idempotency, anti-replay, TTL, kill-switch, audit, lock suspension).
   */
  async executeCommandEnvelopeAsync(envelope = {}) {
    const t0 = Date.now();
    const {
      commandId = null,
      actionKey = '',
      params = {},
      issuedBy = 'unknown',
      expiresAt = null,
      remainingTtlMs = null,
      serverTime = null,
      confirmed = false
    } = envelope;

    // Fast path for non-Windows or dryRun or non-async-accelerated actions
    const fastAudioActions = new Set([
      'action.media.volume', 'action.audio.set_volume', 'action.audio.step_volume',
      'action.media.mute', 'action.audio.mute', 'action.audio.mic_mute'
    ]);
    const fastCaptureActions = new Set([
      'action.capture.start_recording', 'action.capture.stop_recording', 'action.capture.record_toggle',
      'action.capture.instant_replay', 'action.capture.toggle_replay', 'action.capture.screenshot',
      'action.capture.overlay', 'action.capture.open_gallery', 'action.capture.open_clip'
    ]);

    const isWinLive = os.platform() === 'win32' && !this.dryRun;
    if (!isWinLive || (!fastAudioActions.has(actionKey) && !fastCaptureActions.has(actionKey))) {
      const res = this.executeCommandEnvelope(envelope);
      return { ...res, execMs: Date.now() - t0 };
    }

    // Run identical P0 envelope guards before async fast execution
    if (this.controlKillSwitch) {
      return this.executeCommandEnvelope(envelope);
    }
    if (commandId && this._executedCommands.has(commandId)) {
      return this.executeCommandEnvelope(envelope);
    }
    if (typeof remainingTtlMs === 'number' && Number.isFinite(remainingTtlMs) && remainingTtlMs <= 0) {
      return this.executeCommandEnvelope(envelope);
    }
    if (typeof remainingTtlMs !== 'number' && expiresAt) {
      const expMs = typeof expiresAt === 'number' ? expiresAt : new Date(expiresAt).getTime();
      const refNowMs = serverTime ? new Date(serverTime).getTime() : Date.now();
      if (Number.isFinite(expMs) && Number.isFinite(refNowMs) && refNowMs > expMs) {
        return this.executeCommandEnvelope(envelope);
      }
    }

    let res;
    if (fastAudioActions.has(actionKey)) {
      if (actionKey === 'action.media.volume' || actionKey === 'action.audio.set_volume') {
        const level = typeof params.level === 'number' ? Math.max(0, Math.min(100, Math.round(params.level))) : 50;
        const out = await setWindowsAudioFast({ op: 'set_volume', level });
        if (out.success) this._audioCache = { value: out.audio, at: Date.now() };
        res = out.success
          ? { success: true, verifiedEffect: out.verifiedEffect, fastDaemon: out.fastDaemon, level, audio: out.audio, message: `Volume ajustado para ${out.audio?.volumePct ?? level}% via Core Audio` }
          : { success: false, error: out.error || 'Falha no Windows Core Audio' };
      } else if (actionKey === 'action.audio.step_volume') {
        const delta = typeof params.delta === 'number' ? Math.max(-25, Math.min(25, Math.round(params.delta))) : 5;
        const out = await setWindowsAudioFast({ op: 'step_volume', level: delta });
        if (out.success) this._audioCache = { value: out.audio, at: Date.now() };
        res = out.success
          ? { success: true, verifiedEffect: out.verifiedEffect, fastDaemon: out.fastDaemon, audio: out.audio, message: `Volume (${delta >= 0 ? '+' : ''}${delta}%) → ${out.audio?.volumePct ?? '?'}%` }
          : { success: false, error: out.error || 'Falha ao ajustar volume' };
      } else if (actionKey === 'action.media.mute' || actionKey === 'action.audio.mute') {
        const op = typeof params.muted === 'boolean' ? 'set_mute' : 'toggle_mute';
        const out = await setWindowsAudioFast({ op, muted: params.muted });
        if (out.success) this._audioCache = { value: out.audio, at: Date.now() };
        res = out.success
          ? { success: true, verifiedEffect: out.verifiedEffect, fastDaemon: out.fastDaemon, audio: out.audio, message: `Áudio ${out.audio?.muted ? 'mutado' : 'ativo'} via Core Audio` }
          : { success: false, error: out.error || 'Falha ao alternar mute' };
      } else if (actionKey === 'action.audio.mic_mute') {
        const op = typeof params.muted === 'boolean' ? 'set_mic_mute' : 'toggle_mic_mute';
        const out = await setWindowsAudioFast({ op, muted: params.muted });
        if (out.success) this._audioCache = { value: out.audio, at: Date.now() };
        res = out.success
          ? { success: true, verifiedEffect: out.verifiedEffect, fastDaemon: out.fastDaemon, audio: out.audio, message: `Microfone ${out.audio?.micMuted ? 'mutado' : 'ativo'} via Core Audio` }
          : { success: false, error: out.error || 'Falha ao alternar microfone' };
      }
    } else if (fastCaptureActions.has(actionKey)) {
      const mapAct = {
        'action.capture.start_recording': 'start_recording',
        'action.capture.stop_recording': 'stop_recording',
        'action.capture.record_toggle': 'recordToggle',
        'action.capture.instant_replay': 'instantReplaySave',
        'action.capture.toggle_replay': 'instantReplayToggle',
        'action.capture.screenshot': 'screenshot',
        'action.capture.overlay': 'overlayToggle',
        'action.capture.open_gallery': 'open_gallery',
        'action.capture.open_clip': 'open_clip'
      };
      const out = await triggerNvidiaCaptureActionFast(mapAct[actionKey], params);
      if (out.capture) this._captureCache = { value: out.capture, at: Date.now() };
      res = out;
    }

    const execMs = Date.now() - t0;
    const finalRes = { ...(res || { success: false, error: 'NO_RESULT' }), execMs };
    if (commandId) {
      this._executedCommands.set(commandId, { result: finalRes, executedAt: Date.now() });
      if (this._executedCommands.size > 500) {
        const oldestKey = this._executedCommands.keys().next().value;
        this._executedCommands.delete(oldestKey);
      }
    }
    this.actionAuditLog.unshift({
      commandId, actionKey, issuedBy, status: finalRes.success ? 'CONFIRMED' : 'FAILED',
      success: Boolean(finalRes.success), execMs, message: finalRes.message || finalRes.error || null,
      timestamp: new Date().toISOString()
    });
    if (this.actionAuditLog.length > 200) this.actionAuditLog.length = 200;
    return finalRes;
  }

  /**
   * Acknowledge an outbound control command back to NEXUS Core API
   */
  async ackCommand(commandId, result) {
    if (!this.nexusUrl || !this.apiKey || !commandId) return false;
    try {
      let status = 'FAILED';
      if (result?.success) {
        status = 'CONFIRMED';
      } else if (result?.code === 'COMMAND_EXPIRED') {
        status = 'EXPIRED';
      } else if (['CONTROL_KILL_SWITCH_ACTIVE', 'LOCK_ACTION_SUSPENDED_P0', 'LOCK_FORBIDDEN_IN_TEST_MODE', 'EXPLICIT_CONFIRMATION_REQUIRED'].includes(result?.code)) {
        status = 'DENIED';
      } else if (result?.state === 'UNAVAILABLE' || result?.code === 'UNSUPPORTED') {
        status = 'UNSUPPORTED';
      }

      const freshState = {};
      if (result?.audio) freshState.audio = result.audio;
      if (result?.media) freshState.media = result.media;
      if (result?.capture) freshState.capture = result.capture;

      const res = await fetch(`${this.nexusUrl}/api/v1/devices/commands/${encodeURIComponent(commandId)}/ack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Key': this.apiKey,
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          deviceId: this.deviceId,
          commandId,
          status,
          result,
          freshState: Object.keys(freshState).length ? freshState : undefined,
          executedAt: new Date().toISOString()
        })
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Execute a hardened command envelope with ID, TTL, idempotency, anti-replay, kill-switch & origin audit.
   */
  executeCommandEnvelope(envelope = {}) {
    const {
      commandId = null,
      actionKey = '',
      params = {},
      issuedBy = 'unknown',
      expiresAt = null,
      remainingTtlMs = null,
      serverTime = null,
      confirmed = false
    } = envelope;

    const recordAudit = (status, res) => {
      this.actionAuditLog.unshift({
        commandId,
        actionKey,
        issuedBy,
        status,
        success: Boolean(res?.success),
        code: res?.code || null,
        message: res?.message || res?.error || null,
        timestamp: new Date().toISOString()
      });
      if (this.actionAuditLog.length > 200) this.actionAuditLog.length = 200;
      return res;
    };

    if (this.controlKillSwitch) {
      return recordAudit('BLOCKED_KILL_SWITCH', {
        success: false,
        code: 'CONTROL_KILL_SWITCH_ACTIVE',
        error: 'Controle remoto desativado pelo botão de emergência (Kill-Switch ativo)'
      });
    }

    if (commandId && this._executedCommands.has(commandId)) {
      const prev = this._executedCommands.get(commandId);
      return recordAudit('REPLAY_IGNORED', {
        ...prev.result,
        replayed: true,
        idempotent: true
      });
    }

    // Clock-skew-resilient TTL check: prefer server-computed remainingTtlMs or serverTime reference
    // so small NTP drift between VM and Windows workstation never falsely discards fresh commands.
    if (typeof remainingTtlMs === 'number' && Number.isFinite(remainingTtlMs)) {
      if (remainingTtlMs <= 0) {
        return recordAudit('EXPIRED', {
          success: false,
          code: 'COMMAND_EXPIRED',
          error: 'Comando expirado (TTL excedido) — descartado sem execução'
        });
      }
    } else if (expiresAt) {
      const expMs = typeof expiresAt === 'number' ? expiresAt : new Date(expiresAt).getTime();
      const refNowMs = serverTime ? new Date(serverTime).getTime() : Date.now();
      if (Number.isFinite(expMs) && Number.isFinite(refNowMs) && refNowMs > expMs) {
        return recordAudit('EXPIRED', {
          success: false,
          code: 'COMMAND_EXPIRED',
          error: 'Comando expirado (TTL excedido) — descartado sem execução'
        });
      }
    }

    const res = this.executeAction(actionKey, { ...params, _confirmed: confirmed, _commandId: commandId });

    if (commandId) {
      this._executedCommands.set(commandId, { result: res, executedAt: Date.now() });
      if (this._executedCommands.size > 500) {
        const oldestKey = this._executedCommands.keys().next().value;
        this._executedCommands.delete(oldestKey);
      }
    }

    return recordAudit(res.success ? 'EXECUTED' : 'REJECTED', res);
  }

  /**
   * Execute Pre-Registered Allowlisted Actions
   * P0 Safety:
   * - In test / dryRun mode, NEVER invokes OS commands (LockWorkStation, SendKeys, Start-Process, Registry).
   * - action.workstation.lock is preventively suspended by default (allowLockAction=false) and requires explicit confirmation.
   */
  executeAction(actionKey, params = {}) {
    const isWinLive = os.platform() === 'win32' && !this.dryRun;

    switch (actionKey) {
      case 'action.control.ping': {
        return {
          success: true,
          verifiedEffect: true,
          agentVersion: AGENT_VERSION,
          hostname: os.hostname(),
          pid: process.pid,
          controlEnabled: this.controlEnabled,
          interactiveSession: os.platform() === 'win32' ? (process.env.SESSIONNAME || 'Console') !== 'Services' : true,
          presentMonState: this.getGamingTelemetryState(),
          message: `Canal de controle confirmado em ${os.hostname()} (Agent v${AGENT_VERSION}, sessão interativa)`
        };
      }

      case 'action.media.volume':
      case 'action.audio.set_volume': {
        const level = typeof params.level === 'number' ? Math.max(0, Math.min(100, Math.round(params.level))) : 50;
        if (isWinLive) {
          const out = setWindowsAudio({ op: 'set_volume', level });
          if (out.success) {
            this._audioCache = { value: out.audio, at: Date.now() };
            return { success: true, message: `Volume ajustado para ${level}% via Windows Core Audio`, level, audio: out.audio };
          }
          return { success: false, error: out.error || 'Falha no Windows Core Audio' };
        }
        return { success: true, dryRun: this.dryRun, message: `Volume adjusted to ${level}% (${this.dryRun ? 'dry-run' : 'non-win32'})`, level };
      }

      case 'action.audio.step_volume': {
        const delta = typeof params.delta === 'number' ? Math.max(-25, Math.min(25, Math.round(params.delta))) : 5;
        if (isWinLive) {
          const out = setWindowsAudio({ op: 'step_volume', level: delta });
          if (out.success) {
            this._audioCache = { value: out.audio, at: Date.now() };
            return { success: true, message: `Volume ajustado (${delta >= 0 ? '+' : ''}${delta}%) → ${out.audio?.volumePct ?? '?'}%`, audio: out.audio };
          }
          return { success: false, error: out.error || 'Falha ao ajustar volume' };
        }
        return { success: true, dryRun: this.dryRun, delta, message: `Volume stepped by ${delta}% (dry-run)` };
      }

      case 'action.media.mute':
      case 'action.audio.mute': {
        if (isWinLive) {
          const op = typeof params.muted === 'boolean' ? 'set_mute' : 'toggle_mute';
          const out = setWindowsAudio({ op, muted: params.muted });
          if (out.success) {
            this._audioCache = { value: out.audio, at: Date.now() };
            return { success: true, message: `Áudio ${out.audio?.muted ? 'mutado' : 'ativo'} via Windows Core Audio`, audio: out.audio };
          }
          return { success: false, error: out.error || 'Falha ao alternar mute' };
        }
        return { success: true, dryRun: this.dryRun, message: `Audio muted/unmuted (${this.dryRun ? 'dry-run' : 'non-win32'})` };
      }

      case 'action.audio.mic_mute': {
        if (isWinLive) {
          const op = typeof params.muted === 'boolean' ? 'set_mic_mute' : 'toggle_mic_mute';
          const out = setWindowsAudio({ op, muted: params.muted });
          if (out.success) {
            this._audioCache = { value: out.audio, at: Date.now() };
            return { success: true, message: `Microfone ${out.audio?.micMuted ? 'mutado' : 'ativo'} via Windows Core Audio`, audio: out.audio };
          }
          return { success: false, error: out.error || 'Falha ao alternar microfone' };
        }
        return { success: true, dryRun: this.dryRun, message: `Microphone mute toggled (${this.dryRun ? 'dry-run' : 'non-win32'})` };
      }

      case 'action.media.play_pause':
      case 'action.media.play':
      case 'action.media.pause':
      case 'action.media.next':
      case 'action.media.previous':
      case 'action.media.seek':
      case 'action.media.shuffle':
      case 'action.media.repeat': {
        const op = actionKey.replace('action.media.', '');
        if (isWinLive) {
          const out = controlWindowsMediaSession({ op, sessionId: params.sessionId || null, positionSec: params.positionSec ?? null });
          if (out.success) {
            this._mediaCache = { value: getWindowsMediaSessions({ includeThumbnail: true }), at: Date.now() };
            return { ...out, media: this._mediaCache.value };
          }
          return out;
        }
        return { success: true, dryRun: this.dryRun, op, message: `Media '${op}' executed (${this.dryRun ? 'dry-run' : 'non-win32'})` };
      }

      case 'action.workstation.lock': {
        // P0 Permanent Hardening: NEVER execute LockWorkStation in tests/dryRun or while preventively suspended!
        if (this.dryRun) {
          return {
            success: false,
            dryRun: true,
            code: 'LOCK_FORBIDDEN_IN_TEST_MODE',
            error: 'P0 Policy: LockWorkStation é estritamente proibido em testes automatizados e dry-run'
          };
        }
        if (!this.allowLockAction) {
          return {
            success: false,
            code: 'LOCK_ACTION_SUSPENDED_P0',
            error: 'Ação de bloqueio remoto suspensa preventivamente (P0). Reabilite apenas após homologação física explícita pelo proprietário.'
          };
        }
        if (params._confirmed !== true && params.confirmed !== true) {
          return {
            success: false,
            code: 'EXPLICIT_CONFIRMATION_REQUIRED',
            error: 'Confirmação explícita obrigatória para bloquear a estação de trabalho'
          };
        }
        if (os.platform() === 'win32') {
          try {
            execSync('rundll32.exe user32.dll,LockWorkStation', { timeout: 2000, stdio: 'ignore' });
            return { success: true, message: 'Workstation session locked via user32.dll (explicitly confirmed)' };
          } catch (err) {
            return { success: false, error: `Failed to lock workstation: ${err.message}` };
          }
        }
        return { success: true, message: 'Workstation session locked (non-Windows host)' };
      }

      case 'action.app.launch': {
        const app = String(params.app || '').toLowerCase().trim();
        const allowedKeys = ['discord', 'spotify', 'steam', 'chrome', 'edge', 'vscode', 'antigravity', 'claude', 'chatgpt', 'terminal', 'explorer', 'calculator', 'nvidia_app', 'obs'];
        if (!allowedKeys.includes(app)) {
          return { success: false, code: 'UNSUPPORTED', error: `App '${params.app}' is not in the execution allowlist` };
        }
        if (isWinLive) {
          const out = launchAllowlistedApp(app);
          if (out.success) this.foregroundApp = app;
          return out;
        }
        this.foregroundApp = app;
        return { success: true, dryRun: this.dryRun, app, message: `Application '${app}' launch validated (${this.dryRun ? 'dry-run' : 'non-win32'})` };
      }

      case 'action.url.open': {
        const urlStr = String(params.url || '').trim();
        if (!urlStr.startsWith('https://')) {
          return { success: false, error: 'Only authorized HTTPS URLs are permitted' };
        }
        if (isWinLive) {
          return openAuthorizedHttpsUrl(urlStr);
        }
        return { success: true, dryRun: this.dryRun, url: urlStr, message: `Authorized HTTPS URL validated (dry-run)` };
      }

      case 'action.capture.record_toggle':
      case 'action.capture.instant_replay':
      case 'action.capture.screenshot':
      case 'action.capture.overlay':
      case 'action.capture.open_gallery': {
        const mapAct = {
          'action.capture.record_toggle': 'recordToggle',
          'action.capture.instant_replay': 'instantReplaySave',
          'action.capture.screenshot': 'screenshot',
          'action.capture.overlay': 'overlayToggle',
          'action.capture.open_gallery': 'open_gallery'
        };
        const logical = mapAct[actionKey];
        if (this.dryRun) {
          return { success: true, dryRun: true, state: 'DRY_RUN_VALIDATED', action: logical, message: `NVIDIA Capture '${logical}' validated (never starts recording in tests)` };
        }
        if (os.platform() === 'win32') {
          const out = triggerNvidiaCaptureAction(logical);
          this._captureCache = { value: getNvidiaCaptureTelemetry(), at: Date.now() };
          return { ...out, capture: this._captureCache.value };
        }
        return { success: false, state: 'UNAVAILABLE', error: 'NVIDIA Capture requires Windows host' };
      }

      case 'action.focus.toggle': {
        if (isWinLive) {
          try {
            const script = `
              $path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings';
              if (Test-Path $path) {
                $curr = (Get-ItemProperty -Path $path -Name 'NOC_GlobalSetting_Toast' -ErrorAction SilentlyContinue).NOC_GlobalSetting_Toast;
                $newVal = if ($curr -eq 0) { 1 } else { 0 };
                Set-ItemProperty -Path $path -Name 'NOC_GlobalSetting_Toast' -Value $newVal -ErrorAction SilentlyContinue;
              }
            `;
            execSync(`powershell -NoProfile -NonInteractive -Command "${script.replace(/\r?\n\s*/g, ' ')}"`, { timeout: 3000, stdio: 'ignore', windowsHide: true });
            this.focusMode = !this.focusMode;
            return { success: true, message: `Focus mode set to ${this.focusMode ? 'ACTIVE' : 'INACTIVE'} via Windows Notification Manager` };
          } catch (err) {
            return { success: false, error: `Failed to toggle focus mode: ${err.message}` };
          }
        }
        this.focusMode = !this.focusMode;
        return { success: true, dryRun: this.dryRun, message: `Focus mode toggled to ${this.focusMode ? 'ACTIVE' : 'INACTIVE'} (${this.dryRun ? 'dry-run' : 'non-win32'})` };
      }

      default:
        return { success: false, error: `Action '${actionKey}' is not implemented or not recognized in allowlist` };
    }
  }

  /**
   * Start local HTTP server to receive authenticated action dispatches from NEXUS Core API
   */
  startServer(port = 3001) {
    if (this._server) return Promise.resolve(this._serverPort);
    return new Promise((resolve, reject) => {
      this._server = http.createServer((req, res) => {
        const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
        if (req.method === 'POST' && url.pathname === '/api/v1/actions/execute') {
          const providedKey = req.headers['x-device-key'] || req.headers.authorization?.replace(/^Bearer\s+/, '');
          if (!this.apiKey || !providedKey || providedKey !== this.apiKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, error: 'Unauthorized: Missing or invalid device authentication key (fail-closed)' }));
          }

          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', () => {
            try {
              const { actionKey, params = {} } = JSON.parse(body || '{}');
              const result = this.executeAction(actionKey, params);
              res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify(result));
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: 'Invalid JSON payload: ' + err.message }));
            }
          });
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Endpoint not found' }));
      });

      this._server.listen(port, '0.0.0.0', () => {
        this._serverPort = this._server.address().port;
        resolve(this._serverPort);
      });
      this._server.on('error', reject);
    });
  }

  stopServer() {
    return new Promise((resolve) => {
      if (this._server) {
        if (typeof this._server.closeAllConnections === 'function') {
          this._server.closeAllConnections();
        }
        this._server.close(() => {
          this._server = null;
          this._serverPort = null;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }
}
