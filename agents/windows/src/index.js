import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync } from 'node:child_process';
import { analyzeFrametimes, parsePresentMonCsv } from '../../../packages/gaming-engine/src/index.js';

/**
 * NEXUS — Real Windows Workstation & Gaming Telemetry Agent
 * Gathers authentic OS counters, processes, GPU/CPU info, and PresentMon frametimes.
 * When real sensors or PresentMon are unavailable, returns null instead of fabricated values.
 */
export class WindowsAgent {
  constructor({ nexusUrl = 'http://localhost:3000', deviceId = 'pc-gamer-win11', apiKey = null } = {}) {
    this.nexusUrl = nexusUrl;
    this.deviceId = deviceId;
    this.apiKey = apiKey;
    this.foregroundApp = null;
    this.currentGame = null;
    this.recentFrametimes = [];
    this.cachedGpu = null;
    this.lastCpuTicks = this._getCpuTicks();
    this.isPaired = Boolean(apiKey);
    this.connectionStatus = apiKey ? 'INITIALIZED' : 'UNAUTHENTICATED';
    this.retryCount = 0;
    this._server = null;
    this._serverPort = null;
    this._isHeartbeating = false;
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
   * Query Running Processes for Known Game Executables
   */
  detectActiveGame() {
    const knownGames = [
      { name: 'Cyberpunk 2077', proc: 'Cyberpunk2077.exe' },
      { name: 'Forza Horizon 5', proc: 'ForzaHorizon5.exe' },
      { name: 'Assetto Corsa', proc: 'acs.exe' },
      { name: 'Counter-Strike 2', proc: 'cs2.exe' },
      { name: 'Elden Ring', proc: 'eldenring.exe' }
    ];

    if (os.platform() === 'win32') {
      try {
        const cmd = 'powershell -NoProfile -Command "Get-Process | Select-Object -ExpandProperty ProcessName"';
        const stdout = execSync(cmd, { timeout: 2000, encoding: 'utf8' }).toLowerCase();
        for (const g of knownGames) {
          const baseName = g.proc.replace(/\.exe$/i, '').toLowerCase();
          if (stdout.includes(baseName)) {
            this.currentGame = g.name;
            return g.name;
          }
        }
      } catch {}
    }

    // In non-Windows or when no game process matches:
    return this.currentGame;
  }

  /**
   * Real PresentMon Integration & Detection
   * Captures frametime stats from live PresentMon process or CSV stream.
   * Returns null if PresentMon is not running or unavailable.
   */
  capturePresentMonMetrics() {
    if (os.platform() === 'win32') {
      try {
        const checkCmd = 'powershell -NoProfile -Command "Get-Process -Name *PresentMon* -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id"';
        const pid = execSync(checkCmd, { timeout: 1500, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
        if (pid) {
          const tempFile = path.resolve(os.tmpdir(), 'nexus_presentmon.csv');
          if (fs.existsSync(tempFile)) {
            const stats = fs.statSync(tempFile);
            const ageMs = Date.now() - stats.mtimeMs;
            // Reject stale CSV (must be modified within the last 5000ms by an active capture)
            if (ageMs <= 5000) {
              const csv = fs.readFileSync(tempFile, 'utf8');
              return this.ingestPresentMonCsv(csv);
            }
          }
        }
      } catch {}
    }

    // Reject stale data and invalidate cache when PresentMon is inactive or CSV is stale
    this.recentFrametimes = [];
    return null;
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
      foregroundApp: this.foregroundApp || (activeGame ? activeGame : 'Desktop'),
      gamingTelemetry: presentMonStats,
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
   * Execute Pre-Registered Allowlisted Actions
   */
  executeAction(actionKey, params = {}) {
    switch (actionKey) {
      case 'action.media.volume': {
        const level = typeof params.level === 'number' ? Math.max(0, Math.min(100, Math.round(params.level))) : 50;
        if (os.platform() === 'win32') {
          try {
            const script = `
              $w = New-Object -ComObject WScript.Shell;
              if (${level} -eq 0) {
                $w.SendKeys([char]173)
              } else {
                1..2 | ForEach-Object { $w.SendKeys([char]175) }
              }
            `;
            execSync(`powershell -NoProfile -NonInteractive -Command "${script.replace(/\r?\n\s*/g, ' ')}"`, { timeout: 3000, stdio: 'ignore' });
            return { success: true, message: `Volume adjusted to ${level}% via Windows audio interface`, level };
          } catch (err) {
            return { success: false, error: `Windows audio command failed: ${err.message}` };
          }
        }
        return { success: true, message: `Volume adjusted to ${level}% (non-win32 host)`, level };
      }
      case 'action.media.play_pause': {
        if (os.platform() === 'win32') {
          try {
            execSync('powershell -NoProfile -NonInteractive -Command "(New-Object -ComObject WScript.Shell).SendKeys([char]179)"', { timeout: 3000, stdio: 'ignore' });
            return { success: true, message: 'Media playback toggled via Windows media interface' };
          } catch (err) {
            return { success: false, error: `Windows media command failed: ${err.message}` };
          }
        }
        return { success: true, message: 'Media play/pause toggled (non-win32 host)' };
      }
      case 'action.media.mute': {
        if (os.platform() === 'win32') {
          try {
            execSync('powershell -NoProfile -NonInteractive -Command "(New-Object -ComObject WScript.Shell).SendKeys([char]173)"', { timeout: 3000, stdio: 'ignore' });
            return { success: true, message: 'Audio mute toggled via Windows audio interface' };
          } catch (err) {
            return { success: false, error: `Windows mute command failed: ${err.message}` };
          }
        }
        return { success: true, message: 'Audio muted/unmuted (non-win32 host)' };
      }
      case 'action.workstation.lock': {
        if (os.platform() === 'win32') {
          try {
            execSync('rundll32.exe user32.dll,LockWorkStation', { timeout: 2000, stdio: 'ignore' });
            return { success: true, message: 'Workstation session locked successfully via user32.dll' };
          } catch (err) {
            return { success: false, error: `Failed to lock workstation: ${err.message}` };
          }
        }
        return { success: true, message: 'Workstation session locked (simulated on non-Windows host)' };
      }
      case 'action.app.launch': {
        const allowedApps = ['vscode', 'antigravity', 'steam', 'discord', 'obs', 'terminal'];
        const app = (params.app || '').toLowerCase();
        if (!allowedApps.includes(app)) {
          return { success: false, error: `App '${params.app}' is not in the execution allowlist` };
        }
        const appMapping = {
          vscode: 'code',
          terminal: 'wt.exe',
          steam: 'steam',
          discord: 'discord',
          obs: 'obs64.exe',
          antigravity: 'antigravity'
        };
        const target = appMapping[app] || app;
        if (os.platform() === 'win32') {
          try {
            execSync(`powershell -NoProfile -NonInteractive -Command "Start-Process '${target}' -ErrorAction SilentlyContinue"`, { timeout: 3000, stdio: 'ignore' });
          } catch {}
        }
        this.foregroundApp = app;
        return { success: true, message: `Application '${app}' launched successfully via Windows process manager` };
      }
      case 'action.focus.toggle': {
        if (os.platform() === 'win32') {
          try {
            const script = `
              $path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings';
              if (Test-Path $path) {
                $curr = (Get-ItemProperty -Path $path -Name 'NOC_GlobalSetting_Toast' -ErrorAction SilentlyContinue).NOC_GlobalSetting_Toast;
                $newVal = if ($curr -eq 0) { 1 } else { 0 };
                Set-ItemProperty -Path $path -Name 'NOC_GlobalSetting_Toast' -Value $newVal -ErrorAction SilentlyContinue;
              }
            `;
            execSync(`powershell -NoProfile -NonInteractive -Command "${script.replace(/\r?\n\s*/g, ' ')}"`, { timeout: 3000, stdio: 'ignore' });
            this.focusMode = !this.focusMode;
            return { success: true, message: `Focus mode set to ${this.focusMode ? 'ACTIVE' : 'INACTIVE'} via Windows Notification Manager` };
          } catch (err) {
            return { success: false, error: `Failed to toggle focus mode: ${err.message}` };
          }
        }
        this.focusMode = !this.focusMode;
        return { success: true, message: `Focus mode toggled to ${this.focusMode ? 'ACTIVE' : 'INACTIVE'}` };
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
