import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync, spawn } from 'node:child_process';
import { analyzeFrametimes, parsePresentMonCsv } from '../../../packages/gaming-engine/src/index.js';
import {
  getWindowsAudioState,
  setWindowsAudio,
  getWindowsMediaSessions,
  controlWindowsMediaSession,
  discoverAllowlistedApps,
  launchAllowlistedApp,
  openAuthorizedHttpsUrl,
  getNvidiaCaptureTelemetry,
  triggerNvidiaCaptureAction
} from './win-native.js';

export const GAME_CATALOG = [
  { name: 'Counter-Strike 2', proc: 'cs2.exe', steamAppId: 730, slug: 'cs2', accent: '#F4A236', secondary: '#2E6DF6' },
  { name: 'Cyberpunk 2077', proc: 'Cyberpunk2077.exe', steamAppId: 1091500, slug: 'cyberpunk2077', accent: '#FCEE0A', secondary: '#00F0FF' },
  { name: 'Forza Horizon 5', proc: 'ForzaHorizon5.exe', steamAppId: 1551360, slug: 'fh5', accent: '#FF3E9D', secondary: '#FFAE34' },
  { name: 'Assetto Corsa', proc: 'acs.exe', steamAppId: 244210, slug: 'assetto', accent: '#EF4444', secondary: '#F8FAFC' },
  { name: 'Elden Ring', proc: 'eldenring.exe', steamAppId: 1245620, slug: 'eldenring', accent: '#D4AF37', secondary: '#7C5D2A' },
  { name: 'Grand Theft Auto V', proc: 'GTA5.exe', steamAppId: 271590, slug: 'gtav', accent: '#45D4A4', secondary: '#F4B86A' },
  { name: 'Red Dead Redemption 2', proc: 'RDR2.exe', steamAppId: 1174180, slug: 'rdr2', accent: '#DC2626', secondary: '#F59E0B' },
  { name: 'Valorant', proc: 'VALORANT-Win64-Shipping.exe', steamAppId: null, slug: 'valorant', accent: '#FF4655', secondary: '#111827' },
  { name: 'Apex Legends', proc: 'r5apex.exe', steamAppId: 1172470, slug: 'apex', accent: '#DA292A', secondary: '#F8FAFC' },
  { name: 'League of Legends', proc: 'League of Legends.exe', steamAppId: null, slug: 'lol', accent: '#C89B3C', secondary: '#0AC8B9' }
];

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
    this.cachedGpu = null;
    this.lastCpuTicks = this._getCpuTicks();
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
    if (os.platform() === 'win32') {
      // 1. Try nvidia-smi if available
      try {
        const out = execSync('nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits', {
          timeout: 2000,
          encoding: 'utf8',
          stdio: ['pipe', 'pipe', 'ignore']
        });
        const parts = out.trim().split(',').map(s => parseFloat(s.trim()));
        if (parts.length >= 4 && !isNaN(parts[0]) && !isNaN(parts[1])) {
          let realHotspot = null;
          try {
            const cmd = 'powershell -NoProfile -Command "Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor -ErrorAction Stop | Where-Object { $_.SensorType -eq \'Temperature\' -and $_.Name -like \'*Hot Spot*\' } | Select-Object -First 1 -ExpandProperty Value"';
            const out = execSync(cmd, { timeout: 1500, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
            const val = parseFloat(out);
            if (!isNaN(val)) realHotspot = Math.round(val);
          } catch {}

          return {
            gpuUsagePct: Math.round(parts[0]),
            gpuTempC: Math.round(parts[1]),
            gpuHotspotTempC: realHotspot,
            vramUsedMb: Math.round(parts[2]),
            vramTotalMb: Math.round(parts[3])
          };
        }
      } catch {}

      // 2. Try LibreHardwareMonitor WMI namespace if running
      try {
        const cmd = 'powershell -NoProfile -Command "Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor -ErrorAction Stop | Select-Object -First 1 Name"';
        const out = execSync(cmd, { timeout: 2000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
        if (out) {
          // If LibreHardwareMonitor is responsive, we could query further
        }
      } catch {}
    }

    // No synthetic simulation: return null when sensors are not accessible
    return {
      gpuUsagePct: null,
      gpuTempC: null,
      gpuHotspotTempC: null,
      vramUsedMb: null,
      vramTotalMb: null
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
    if (errMessage) {
      console.error(`[WindowsAgent] PresentMon Error: ${errMessage}`);
    }
  }

  /**
   * Start Live PresentMon Child Process Stream
   */
  startPresentMon(gameExe) {
    if (os.platform() !== 'win32' || !gameExe) return false;

    // If already tracking this game, keep existing process
    if (this.presentMonProc && this.presentMonTargetExe === gameExe) {
      return true;
    }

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
      this.lastPresentMonDataAt = null;
      this.lastPresentMonError = null;

      const args = [
        '--process_name', gameExe,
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

      proc.stdout.on('data', (chunk) => {
        this._handlePresentMonStdout(chunk.toString('utf8'));
      });

      proc.stderr.on('data', (chunk) => {
        const errStr = chunk.toString('utf8').trim();
        if (errStr) {
          this._recordPresentMonError(errStr);
        }
      });

      proc.on('error', (err) => {
        this._recordPresentMonError(err?.message || String(err));
        if (this.presentMonProc === proc) {
          this.presentMonProc = null;
          this.presentMonTargetExe = null;
          this.recentFrametimes = [];
          this.lastPresentMonDataAt = null;
        }
      });

      proc.on('exit', (code, signal) => {
        if (code !== 0 && code !== null) {
          this._recordPresentMonError(`PresentMon exited with code ${code}${signal ? ` (${signal})` : ''}`);
        }
        if (this.presentMonProc === proc) {
          this.presentMonProc = null;
          this.presentMonTargetExe = null;
          this.recentFrametimes = [];
          this.lastPresentMonDataAt = null;
        }
      });

      return true;
    } catch (err) {
      this._recordPresentMonError(err?.message || String(err));
      this.presentMonProc = null;
      this.presentMonTargetExe = null;
      this.recentFrametimes = [];
      this.lastPresentMonDataAt = null;
      return false;
    }
  }

  /**
   * Stop Live PresentMon Process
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
    }
    this._pmStdoutBuffer = '';
    this._pmHeaderIndices = null;
    this.recentFrametimes = [];
    this.lastPresentMonDataAt = null;
  }

  /**
   * Handle Incremental PresentMon STDOUT Chunks
   */
  _handlePresentMonStdout(chunk) {
    this._pmStdoutBuffer += chunk;
    const lines = this._pmStdoutBuffer.split(/\r?\n/);
    this._pmStdoutBuffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed.toLowerCase().includes('application') && (trimmed.toLowerCase().includes('msbetweenpresents') || trimmed.toLowerCase().includes('frametime') || trimmed.toLowerCase().includes('processid'))) {
        const headers = trimmed.split(',').map(h => h.trim().toLowerCase());
        this._pmHeaderIndices = {
          appIdx: headers.findIndex(h => h.includes('application') || h.includes('process')),
          ftIdx: headers.findIndex(h => h.includes('msbetweenpresents') || h.includes('msbetweendisplaychange') || h.includes('frametime') || h.includes('dt'))
        };
        continue;
      }

      if (trimmed.startsWith('//') || trimmed.startsWith('warning:') || trimmed.startsWith('error:')) {
        if (trimmed.toLowerCase().startsWith('error:')) {
          this._recordPresentMonError(trimmed);
        }
        continue;
      }

      const cols = trimmed.split(',').map(c => c.trim());
      const ftIdx = (this._pmHeaderIndices && this._pmHeaderIndices.ftIdx !== -1) ? this._pmHeaderIndices.ftIdx : 8;
      if (cols.length > ftIdx) {
        const ft = parseFloat(cols[ftIdx]);
        if (!isNaN(ft) && ft > 0 && ft < 1000) {
          this.recentFrametimes.push(ft);
          if (this.recentFrametimes.length > 120) {
            this.recentFrametimes.shift();
          }
          this.lastPresentMonDataAt = Date.now();
        }
      }
    }
  }

  /**
   * Query Running Processes for Known Game Executables (with Steam App ID & session stopwatch)
   */
  detectActiveGame() {
    if (os.platform() === 'win32' && !this.dryRun) {
      try {
        const cmd = 'powershell -NoProfile -Command "Get-Process | Select-Object -ExpandProperty ProcessName"';
        const stdout = execSync(cmd, { timeout: 2000, encoding: 'utf8', windowsHide: true }).toLowerCase();
        const procs = new Set(stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean));
        for (const g of GAME_CATALOG) {
          const baseName = g.proc.replace(/\.exe$/i, '').toLowerCase();
          if (procs.has(baseName)) {
            if (this.currentGame !== g.name) {
              this.gameSessionStartedAt = new Date().toISOString();
            }
            this.currentGame = g.name;
            this.currentGameExe = g.proc;
            this.currentGameMeta = g;
            return g.name;
          }
        }
      } catch {}
    }

    this.currentGame = null;
    this.currentGameExe = null;
    this.currentGameMeta = null;
    this.gameSessionStartedAt = null;
    return null;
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

    const stats = analyzeFrametimes(this.recentFrametimes);
    return {
      activeGame: gameName || this.currentGame,
      ...stats,
      sampleCount: this.recentFrametimes.length,
      recentFrametimes: [...this.recentFrametimes],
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

    // Lifecycle: If a game is active, ensure PresentMon is streaming
    if (this.currentGameExe) {
      if (!this.presentMonProc || this.presentMonTargetExe !== this.currentGameExe) {
        this.startPresentMon(this.currentGameExe);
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
    const activeGame = this.detectActiveGame();
    const gpuSensors = this._queryRealGpuSensors();
    const presentMonStats = this.capturePresentMonMetrics();
    const native = this._getCachedNativeTelemetry();

    return {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpuModel: cpus[0]?.model || 'Standard CPU',
      cpuCores: cpus.length,
      cpuUsagePct,
      ramTotalMb: Math.round(totalMem / (1024 * 1024)),
      ramUsedMb: Math.round(usedMem / (1024 * 1024)),
      ramUsagePct: Math.round((usedMem / totalMem) * 100),
      gpuModel: this.discoverGpu(),
      gpuUsagePct: gpuSensors.gpuUsagePct,
      gpuTempC: gpuSensors.gpuTempC,
      gpuHotspotTempC: gpuSensors.gpuHotspotTempC,
      vramUsedMb: gpuSensors.vramUsedMb,
      vramTotalMb: gpuSensors.vramTotalMb,
      activeGame: activeGame || null,
      activeGameMeta: this.currentGameMeta ? { ...this.currentGameMeta, sessionStartedAt: this.gameSessionStartedAt } : null,
      foregroundApp: this.foregroundApp || (activeGame ? activeGame : 'Desktop'),
      gamingTelemetry: presentMonStats,
      audio: native.audio,
      media: native.media,
      capture: native.capture,
      installedApps: native.installedApps,
      controlCapabilities: {
        controlEnabled: this.controlEnabled,
        killSwitch: this.controlKillSwitch,
        allowLockAction: this.allowLockAction,
        outboundChannel: true
      },
      uptimeSeconds: Math.round(os.uptime()),
      source: 'windows_agent_counters',
      updatedAt: new Date().toISOString()
    };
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
          if (this.controlEnabled && !this.controlKillSwitch && Array.isArray(hbBody?.pendingCommands) && hbBody.pendingCommands.length > 0) {
            for (const cmd of hbBody.pendingCommands) {
              const execRes = this.executeCommandEnvelope(cmd);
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
   * Acknowledge an outbound control command back to NEXUS Core API
   */
  async ackCommand(commandId, result) {
    if (!this.nexusUrl || !this.apiKey || !commandId) return false;
    try {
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
          status: result?.success ? 'EXECUTED' : (result?.code === 'COMMAND_EXPIRED' ? 'EXPIRED' : 'REJECTED'),
          result,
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

    if (expiresAt) {
      const expMs = typeof expiresAt === 'number' ? expiresAt : new Date(expiresAt).getTime();
      if (Number.isFinite(expMs) && Date.now() > expMs) {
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
        const allowedKeys = ['discord', 'spotify', 'steam', 'chrome', 'edge', 'vscode', 'antigravity', 'claude', 'chatgpt', 'terminal', 'nvidia_app', 'obs'];
        if (!allowedKeys.includes(app)) {
          return { success: false, error: `App '${params.app}' is not in the execution allowlist` };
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
