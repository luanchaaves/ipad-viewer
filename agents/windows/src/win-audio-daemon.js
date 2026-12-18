/**
 * NEXUS — Persistent Local Windows Core Audio & SendInput Helper Daemon
 * Compiles COM IAudioEndpointVolume + IMMDeviceEnumerator + SendInput C# bridge ONCE at startup
 * and serves line-delimited JSON requests over stdio in ~15-40ms (vs ~1,600ms cold PowerShell spawn!).
 *
 * Security invariants:
 * - Strict local IPC over private stdin/stdout pipes only (ZERO open network ports).
 * - Fixed allowlist of operations (get_state, set_volume, step_volume, set_mute, toggle_mute,
 *   set_mic_mute, toggle_mic_mute, list_devices, send_chord).
 * - Auto-recovers cleanly on unexpected exit; zero orphan child processes on shutdown.
 */
import os from 'node:os';
import { spawn } from 'node:child_process';

const IS_WIN = os.platform() === 'win32';

const DAEMON_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid id, int clsCtx, IntPtr activationParams, out IAudioEndpointVolume aev);
  int OpenPropertyStore(int stgmAccess, out IPropertyStore properties);
  int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
}

[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
  int GetCount(out uint pcDevices);
  int Item(uint nDevice, out IMMDevice ppDevice);
}

[Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
  int GetCount(out uint cProps);
  int GetAt(uint iProp, out PROPERTYKEY pkey);
  int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
}

[StructLayout(LayoutKind.Sequential)]
struct PROPERTYKEY {
  public Guid fmtid;
  public uint pid;
}

[StructLayout(LayoutKind.Sequential)]
struct PROPVARIANT {
  public ushort vt;
  public ushort r1, r2, r3;
  public IntPtr val1;
  public IntPtr val2;
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject {}

[StructLayout(LayoutKind.Sequential)]
public struct INPUT {
  public uint type;
  public INPUTUNION u;
}

[StructLayout(LayoutKind.Explicit)]
public struct INPUTUNION {
  [FieldOffset(0)] public KEYBDINPUT ki;
  [FieldOffset(0)] public MOUSEINPUT mi;
}

[StructLayout(LayoutKind.Sequential)]
public struct MOUSEINPUT {
  public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
}

[StructLayout(LayoutKind.Sequential)]
public struct KEYBDINPUT {
  public ushort wVk;
  public ushort wScan;
  public uint dwFlags;
  public uint time;
  public IntPtr dwExtraInfo;
}

public static class NexusFastNative {
  private static readonly Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
  private static readonly Guid PKEY_FriendlyName_FmtId = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0");

  [DllImport("user32.dll", SetLastError = true)]
  private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  [DllImport("user32.dll")]
  private static extern uint MapVirtualKeyW(uint uCode, uint uMapType);

  private static IMMDevice GetDefaultDevice(int dataFlow) {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
    IMMDevice dev;
    int hr = enumerator.GetDefaultAudioEndpoint(dataFlow, 1, out dev);
    return hr == 0 ? dev : null;
  }

  private static string GetDeviceName(IMMDevice dev) {
    if (dev == null) return null;
    try {
      IPropertyStore store;
      if (dev.OpenPropertyStore(0, out store) != 0 || store == null) return null;
      var pk = new PROPERTYKEY { fmtid = PKEY_FriendlyName_FmtId, pid = 14 };
      PROPVARIANT pv;
      if (store.GetValue(ref pk, out pv) == 0 && pv.vt == 31 && pv.val1 != IntPtr.Zero) {
        return Marshal.PtrToStringUni(pv.val1);
      }
    } catch {}
    return null;
  }

  private static string Esc(string s) {
    if (s == null) return "null";
    return "\\"" + s.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"").Replace("\\r", "").Replace("\\n", " ") + "\\"";
  }

  private static string ListEndpointsJson(int dataFlow, string defaultId) {
    var sb = new StringBuilder("[");
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
      IMMDeviceCollection col;
      if (enumerator.EnumAudioEndpoints(dataFlow, 1, out col) == 0 && col != null) {
        uint count;
        col.GetCount(out count);
        bool first = true;
        for (uint i = 0; i < count && i < 20; i++) {
          IMMDevice d;
          if (col.Item(i, out d) == 0 && d != null) {
            string id; d.GetId(out id);
            string name = GetDeviceName(d) ?? ("Device " + i);
            if (!first) sb.Append(",");
            first = false;
            sb.Append("{\\"id\\":").Append(Esc(id)).Append(",\\"name\\":").Append(Esc(name)).Append(",\\"isDefault\\":").Append(id == defaultId ? "true" : "false").Append("}");
          }
        }
      }
    } catch {}
    sb.Append("]");
    return sb.ToString();
  }

  public static string GetStateJson(bool includeDevices) {
    float renderVol = -1; bool renderMute = false; string renderName = null; string renderId = null; bool renderOk = false;
    bool micMute = false; string micName = null; string micId = null; bool micOk = false;
    try {
      var dev = GetDefaultDevice(0);
      if (dev != null) {
        dev.GetId(out renderId);
        renderName = GetDeviceName(dev);
        Guid iid = IID_IAudioEndpointVolume;
        IAudioEndpointVolume vol;
        if (dev.Activate(ref iid, 23, IntPtr.Zero, out vol) == 0 && vol != null) {
          vol.GetMasterVolumeLevelScalar(out renderVol);
          vol.GetMute(out renderMute);
          renderOk = true;
        }
      }
    } catch {}
    try {
      var mic = GetDefaultDevice(1);
      if (mic != null) {
        mic.GetId(out micId);
        micName = GetDeviceName(mic);
        Guid iid = IID_IAudioEndpointVolume;
        IAudioEndpointVolume mvol;
        if (mic.Activate(ref iid, 23, IntPtr.Zero, out mvol) == 0 && mvol != null) {
          mvol.GetMute(out micMute);
          micOk = true;
        }
      }
    } catch {}
    int pct = renderOk && renderVol >= 0 ? (int)Math.Round(renderVol * 100f) : -1;
    var extra = includeDevices
      ? ",\\"outputDevices\\":" + ListEndpointsJson(0, renderId) + ",\\"inputDevices\\":" + ListEndpointsJson(1, micId)
      : "";
    return "{" +
      "\\"available\\":" + (renderOk ? "true" : "false") + "," +
      "\\"volumePct\\":" + (pct >= 0 ? pct.ToString() : "null") + "," +
      "\\"muted\\":" + (renderOk ? (renderMute ? "true" : "false") : "null") + "," +
      "\\"outputDevice\\":" + Esc(renderName) + "," +
      "\\"micAvailable\\":" + (micOk ? "true" : "false") + "," +
      "\\"micMuted\\":" + (micOk ? (micMute ? "true" : "false") : "null") + "," +
      "\\"inputDevice\\":" + Esc(micName) +
      extra +
    "}";
  }

  public static bool SetMasterVolume(float scalar) {
    var dev = GetDefaultDevice(0);
    if (dev == null) return false;
    Guid iid = IID_IAudioEndpointVolume;
    IAudioEndpointVolume vol;
    if (dev.Activate(ref iid, 23, IntPtr.Zero, out vol) != 0 || vol == null) return false;
    float clamped = Math.Max(0f, Math.Min(1f, scalar));
    return vol.SetMasterVolumeLevelScalar(clamped, Guid.Empty) == 0;
  }

  public static bool StepMasterVolume(int deltaPct) {
    var dev = GetDefaultDevice(0);
    if (dev == null) return false;
    Guid iid = IID_IAudioEndpointVolume;
    IAudioEndpointVolume vol;
    if (dev.Activate(ref iid, 23, IntPtr.Zero, out vol) != 0 || vol == null) return false;
    float cur;
    vol.GetMasterVolumeLevelScalar(out cur);
    int nextPct = Math.Max(0, Math.Min(100, (int)Math.Round(cur * 100f) + deltaPct));
    return vol.SetMasterVolumeLevelScalar(nextPct / 100f, Guid.Empty) == 0;
  }

  public static bool SetMute(int dataFlow, bool mute) {
    var dev = GetDefaultDevice(dataFlow);
    if (dev == null) return false;
    Guid iid = IID_IAudioEndpointVolume;
    IAudioEndpointVolume vol;
    if (dev.Activate(ref iid, 23, IntPtr.Zero, out vol) != 0 || vol == null) return false;
    return vol.SetMute(mute, Guid.Empty) == 0;
  }

  public static bool ToggleMute(int dataFlow) {
    var dev = GetDefaultDevice(dataFlow);
    if (dev == null) return false;
    Guid iid = IID_IAudioEndpointVolume;
    IAudioEndpointVolume vol;
    if (dev.Activate(ref iid, 23, IntPtr.Zero, out vol) != 0 || vol == null) return false;
    bool cur;
    vol.GetMute(out cur);
    return vol.SetMute(!cur, Guid.Empty) == 0;
  }

  public static bool SendChord(int[] vks, int holdMs) {
    if (vks == null || vks.Length == 0) return false;
    int sz = Marshal.SizeOf(typeof(INPUT));
    var downs = new INPUT[vks.Length];
    for (int i = 0; i < vks.Length; i++) {
      ushort vk = (ushort)vks[i];
      ushort scan = (ushort)MapVirtualKeyW(vk, 0);
      downs[i] = new INPUT {
        type = 1,
        u = new INPUTUNION { ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = 0 } }
      };
    }
    uint sentDown = SendInput((uint)downs.Length, downs, sz);
    System.Threading.Thread.Sleep(Math.Max(40, Math.Min(400, holdMs)));
    var ups = new INPUT[vks.Length];
    for (int i = 0; i < vks.Length; i++) {
      ushort vk = (ushort)vks[vks.Length - 1 - i];
      ushort scan = (ushort)MapVirtualKeyW(vk, 0);
      ups[i] = new INPUT {
        type = 1,
        u = new INPUTUNION { ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = 2 } }
      };
    }
    uint sentUp = SendInput((uint)ups.Length, ups, sz);
    return sentDown > 0 && sentUp > 0;
  }
}
"@ -ErrorAction Stop

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $op = "$($req.op)"
    $ok = $false
    $stateJson = $null
    switch ($op) {
      'get_state'       { $ok = $true; $stateJson = [NexusFastNative]::GetStateJson([bool]$req.includeDevices) }
      'set_volume'      { $ok = [NexusFastNative]::SetMasterVolume([float]([double]$req.level / 100.0)); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'step_volume'     { $ok = [NexusFastNative]::StepMasterVolume([int]$req.delta); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'set_mute'        { $ok = [NexusFastNative]::SetMute(0, [bool]$req.muted); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'toggle_mute'     { $ok = [NexusFastNative]::ToggleMute(0); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'set_mic_mute'    { $ok = [NexusFastNative]::SetMute(1, [bool]$req.muted); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'toggle_mic_mute' { $ok = [NexusFastNative]::ToggleMute(1); $stateJson = [NexusFastNative]::GetStateJson($false) }
      'send_chord'      {
        $arr = [int[]]@($req.vks | ForEach-Object { [int]$_ })
        $hold = if ($req.holdMs) { [int]$req.holdMs } else { 120 }
        $ok = [NexusFastNative]::SendChord($arr, $hold)
        $stateJson = 'null'
      }
      default           { $ok = $false; $stateJson = 'null' }
    }
    $out = '{"id":' + ($id | ConvertTo-Json -Compress) + ',"ok":' + ($ok.ToString().ToLower()) + ',"state":' + $stateJson + '}'
    [Console]::Out.WriteLine($out)
    [Console]::Out.Flush()
  } catch {
    $errMsg = ($_.Exception.Message -replace '[\\r\\n]+',' ').Replace('\\','\\\\').Replace('"','\\"')
    [Console]::Out.WriteLine('{"id":null,"ok":false,"error":"' + $errMsg + '"}')
    [Console]::Out.Flush()
  }
}
`;

export class PersistentAudioDaemon {
  constructor() {
    this._proc = null;
    this._ready = false;
    this._readyPromise = null;
    this._buffer = '';
    this._seq = 0;
    this._pending = new Map();
    this._disposed = false;
  }

  start() {
    if (!IS_WIN || this._disposed) return Promise.resolve(false);
    if (this._ready && this._proc && !this._proc.killed) return Promise.resolve(true);
    if (this._readyPromise) return this._readyPromise;

    this._readyPromise = new Promise((resolve) => {
      try {
        const encoded = Buffer.from(DAEMON_SCRIPT, 'utf16le').toString('base64');
        const proc = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
          { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }
        );
        this._proc = proc;
        this._buffer = '';

        const startupTimer = setTimeout(() => {
          if (!this._ready) {
            this._readyPromise = null;
            resolve(false);
          }
        }, 12000);

        proc.stdout.on('data', (chunk) => {
          this._buffer += chunk.toString('utf8');
          const lines = this._buffer.split(/\r?\n/);
          this._buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            let parsed = null;
            try { parsed = JSON.parse(trimmed); } catch { continue; }
            if (parsed.ready === true) {
              clearTimeout(startupTimer);
              this._ready = true;
              resolve(true);
              continue;
            }
            if (parsed.id && this._pending.has(parsed.id)) {
              const entry = this._pending.get(parsed.id);
              this._pending.delete(parsed.id);
              clearTimeout(entry.timer);
              entry.resolve(parsed);
            }
          }
        });

        proc.on('exit', () => {
          clearTimeout(startupTimer);
          this._ready = false;
          this._proc = null;
          this._readyPromise = null;
          for (const [, entry] of this._pending) {
            clearTimeout(entry.timer);
            entry.resolve({ ok: false, error: 'DAEMON_EXITED' });
          }
          this._pending.clear();
          resolve(false);
        });

        proc.on('error', () => {
          clearTimeout(startupTimer);
          this._ready = false;
          this._proc = null;
          this._readyPromise = null;
          resolve(false);
        });
      } catch {
        this._readyPromise = null;
        resolve(false);
      }
    });

    return this._readyPromise;
  }

  async request(payload, timeoutMs = 1500) {
    if (!IS_WIN || this._disposed) return { ok: false, error: 'NON_WINDOWS_HOST' };
    const started = await this.start();
    if (!started || !this._proc || !this._proc.stdin?.writable) {
      return { ok: false, error: 'DAEMON_UNAVAILABLE' };
    }
    const id = `r${++this._seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        resolve({ ok: false, error: 'DAEMON_TIMEOUT' });
      }, timeoutMs);
      this._pending.set(id, { resolve, timer });
      try {
        this._proc.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        resolve({ ok: false, error: err?.message || 'STDIN_WRITE_FAILED' });
      }
    });
  }

  stop() {
    this._disposed = true;
    this._ready = false;
    this._readyPromise = null;
    if (this._proc) {
      try { this._proc.stdin?.end(); } catch {}
      try { this._proc.kill('SIGTERM'); } catch {}
      this._proc = null;
    }
    for (const [, entry] of this._pending) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'DAEMON_STOPPED' });
    }
    this._pending.clear();
  }
}

let sharedDaemon = null;
export function getSharedAudioDaemon() {
  if (!sharedDaemon) sharedDaemon = new PersistentAudioDaemon();
  return sharedDaemon;
}
export function stopSharedAudioDaemon() {
  if (sharedDaemon) {
    sharedDaemon.stop();
    sharedDaemon = null;
  }
}
