/**
 * NEXUS — Native Windows Systems Bridge (PC-LUAN)
 * Provides real Windows Core Audio (COM IAudioEndpointVolume), Windows GSMTC
 * (GlobalSystemMediaTransportControlsSessionManager), NVIDIA App / ShadowPlay
 * registry hotkey & clip discovery, and strictly allowlisted local app launching.
 *
 * Security & Safety invariants:
 * - Zero arbitrary shell execution or caller-supplied arguments.
 * - Never calls LockWorkStation or starts recordings in test/dry-run mode.
 * - Returns authentic null/UNAVAILABLE states when a subsystem is not present.
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { getSharedAudioDaemon } from './win-audio-daemon.js';

const IS_WIN = os.platform() === 'win32';

// Map Win32 Virtual-Key codes (read from NVIDIA NVSPCAPS registry) to human labels & SendInput codes
const VK_NAMES = {
  16: 'Shift', 17: 'Ctrl', 18: 'Alt',
  65: 'A', 66: 'B', 67: 'C', 68: 'D', 69: 'E', 70: 'F', 71: 'G', 72: 'H',
  73: 'I', 74: 'J', 75: 'K', 76: 'L', 77: 'M', 78: 'N', 79: 'O', 80: 'P',
  81: 'Q', 82: 'R', 83: 'S', 84: 'T', 85: 'U', 86: 'V', 87: 'W', 88: 'X',
  89: 'Y', 90: 'Z',
  112: 'F1', 113: 'F2', 114: 'F3', 115: 'F4', 116: 'F5', 117: 'F6',
  118: 'F7', 119: 'F8', 120: 'F9', 121: 'F10', 122: 'F11', 123: 'F12',
  192: '`'
};

function runPowerShell(script, timeoutMs = 4500) {
  if (!IS_WIN) return { ok: false, error: 'NON_WINDOWS_HOST', stdout: '' };
  try {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const stdout = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    );
    return { ok: true, stdout: stdout.trim() };
  } catch (err) {
    return { ok: false, error: err?.message || 'POWERSHELL_FAILED', stdout: (err?.stdout || '').toString().trim() };
  }
}

// Inline C# COM Core Audio bridge (reads/sets exact master volume, mute, mic mute & output device name)
const CORE_AUDIO_CSHARP = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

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
  int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject {}

public static class NexusCoreAudio {
  private static readonly Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
  private static readonly Guid PKEY_FriendlyName_FmtId = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0");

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
    return "\\"" + s.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"") + "\\"";
  }

  public static string GetStateJson() {
    float renderVol = -1; bool renderMute = false; string renderName = null; bool renderOk = false;
    bool micMute = false; string micName = null; bool micOk = false;
    try {
      var dev = GetDefaultDevice(0);
      if (dev != null) {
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
    return "{" +
      "\\"available\\":" + (renderOk ? "true" : "false") + "," +
      "\\"volumePct\\":" + (pct >= 0 ? pct.ToString() : "null") + "," +
      "\\"muted\\":" + (renderOk ? (renderMute ? "true" : "false") : "null") + "," +
      "\\"outputDevice\\":" + Esc(renderName) + "," +
      "\\"micAvailable\\":" + (micOk ? "true" : "false") + "," +
      "\\"micMuted\\":" + (micOk ? (micMute ? "true" : "false") : "null") + "," +
      "\\"inputDevice\\":" + Esc(micName) +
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
}
"@ -ErrorAction Stop
`;

export function getWindowsAudioState() {
  if (!IS_WIN) {
    return { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, inputDevice: null, source: 'UNAVAILABLE' };
  }
  const res = runPowerShell(`${CORE_AUDIO_CSHARP}\n[NexusCoreAudio]::GetStateJson()`, 5000);
  if (!res.ok || !res.stdout) {
    return { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, inputDevice: null, source: 'UNAVAILABLE', error: res.error };
  }
  try {
    const parsed = JSON.parse(res.stdout);
    return { ...parsed, source: parsed.available ? 'LIVE_AGENT' : 'UNAVAILABLE', collectedAt: new Date().toISOString() };
  } catch {
    return { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, inputDevice: null, source: 'UNAVAILABLE' };
  }
}

export function setWindowsAudio({ op, level, muted }) {
  if (!IS_WIN) return { success: false, error: 'NON_WINDOWS_HOST' };
  let cmd = '';
  if (op === 'set_volume') {
    const pct = Math.max(0, Math.min(100, Math.round(Number(level))));
    const scalar = (pct / 100).toFixed(3);
    cmd = `[void][NexusCoreAudio]::SetMasterVolume([float]${scalar}); [NexusCoreAudio]::GetStateJson()`;
  } else if (op === 'step_volume') {
    const delta = Math.max(-25, Math.min(25, Math.round(Number(level || 5))));
    cmd = `
      $st = [NexusCoreAudio]::GetStateJson() | ConvertFrom-Json;
      $next = [Math]::Max(0, [Math]::Min(100, ([int]$st.volumePct) + (${delta})));
      [void][NexusCoreAudio]::SetMasterVolume([float]($next / 100.0));
      [NexusCoreAudio]::GetStateJson()
    `;
  } else if (op === 'toggle_mute') {
    cmd = `[void][NexusCoreAudio]::ToggleMute(0); [NexusCoreAudio]::GetStateJson()`;
  } else if (op === 'set_mute') {
    cmd = `[void][NexusCoreAudio]::SetMute(0, $${Boolean(muted)}); [NexusCoreAudio]::GetStateJson()`;
  } else if (op === 'toggle_mic_mute') {
    cmd = `[void][NexusCoreAudio]::ToggleMute(1); [NexusCoreAudio]::GetStateJson()`;
  } else if (op === 'set_mic_mute') {
    cmd = `[void][NexusCoreAudio]::SetMute(1, $${Boolean(muted)}); [NexusCoreAudio]::GetStateJson()`;
  } else {
    return { success: false, error: `Unsupported audio op: ${op}` };
  }

  const res = runPowerShell(`${CORE_AUDIO_CSHARP}\n${cmd}`, 5000);
  if (!res.ok) return { success: false, verifiedEffect: false, error: res.error || 'CORE_AUDIO_EXEC_FAILED' };
  try {
    const state = JSON.parse(res.stdout);
    let verifiedEffect = Boolean(state?.available);
    if (op === 'set_volume' && state?.volumePct != null) {
      const targetPct = Math.max(0, Math.min(100, Math.round(Number(level))));
      verifiedEffect = Math.abs(state.volumePct - targetPct) <= 2;
    } else if (op === 'set_mute' && state?.muted != null) {
      verifiedEffect = state.muted === Boolean(muted);
    } else if (op === 'set_mic_mute' && state?.micMuted != null) {
      verifiedEffect = state.micMuted === Boolean(muted);
    }
    return {
      success: true,
      verifiedEffect,
      audio: { ...state, source: 'LIVE_AGENT', collectedAt: new Date().toISOString() }
    };
  } catch {
    return { success: true, verifiedEffect: false, audio: null };
  }
}

/**
 * Ultra-fast (~25ms) Core Audio state query backed by PersistentAudioDaemon (zero PowerShell cold spawn!)
 */
export async function getWindowsAudioStateFast({ includeDevices = false } = {}) {
  if (!IS_WIN) {
    return { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, inputDevice: null, outputDevices: [], inputDevices: [], source: 'UNAVAILABLE' };
  }
  const daemon = getSharedAudioDaemon();
  const r = await daemon.request({ op: 'get_state', includeDevices }, 1500);
  if (r.ok && r.state) {
    return { ...r.state, source: r.state.available ? 'LIVE_AGENT' : 'UNAVAILABLE', collectedAt: new Date().toISOString() };
  }
  return getWindowsAudioState();
}

/**
 * Ultra-fast (~25ms) Core Audio command execution backed by PersistentAudioDaemon with real COM readback verification
 */
export async function setWindowsAudioFast({ op, level, muted }) {
  if (!IS_WIN) return { success: false, verifiedEffect: false, error: 'NON_WINDOWS_HOST' };
  const daemon = getSharedAudioDaemon();
  const payload = { op };
  if (op === 'set_volume') payload.level = Math.max(0, Math.min(100, Math.round(Number(level))));
  else if (op === 'step_volume') payload.delta = Math.max(-25, Math.min(25, Math.round(Number(level || 5))));
  else if (op === 'set_mute' || op === 'set_mic_mute') payload.muted = Boolean(muted);

  const r = await daemon.request(payload, 1500);
  if (r.ok && r.state) {
    const state = r.state;
    let verifiedEffect = Boolean(state.available);
    if (op === 'set_volume' && state.volumePct != null) {
      verifiedEffect = Math.abs(state.volumePct - payload.level) <= 2;
    } else if (op === 'set_mute' && state.muted != null) {
      verifiedEffect = state.muted === payload.muted;
    } else if (op === 'set_mic_mute' && state.micMuted != null) {
      verifiedEffect = state.micMuted === payload.muted;
    }
    return {
      success: true,
      verifiedEffect,
      fastDaemon: true,
      audio: { ...state, source: 'LIVE_AGENT', collectedAt: new Date().toISOString() }
    };
  }
  return setWindowsAudio({ op, level, muted });
}

/**
 * Query real Windows GSMTC (GlobalSystemMediaTransportControlsSessionManager)
 * Discovers Spotify, YouTube (Chrome/Edge), VLC, etc. with real metadata, timeline, capabilities & thumbnail.
 */
export function getWindowsMediaSessions({ includeThumbnail = true } = {}) {
  if (!IS_WIN) {
    return { available: false, sessions: [], activeSession: null, source: 'UNAVAILABLE' };
  }
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  if (-not $netTask.Wait(2000)) { return $null }
  return $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$current = $mgr.GetCurrentSession()
$currentId = if ($current) { $current.SourceAppUserModelId } else { $null }
$out = @()
foreach ($s in $mgr.GetSessions()) {
  try {
    $pb = $s.GetPlaybackInfo()
    $tl = $s.GetTimelineProperties()
    $props = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $ctrl = $pb.Controls
    $thumbB64 = $null
    if (${includeThumbnail ? '$true' : '$false'} -and $props -and $props.Thumbnail) {
      try {
        $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($stream -and $stream.Size -gt 0 -and $stream.Size -le 90000) {
          $reader = [Windows.Storage.Streams.DataReader]::new($stream)
          $loaded = Await ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
          $bytes = New-Object byte[] $loaded
          $reader.ReadBytes($bytes)
          $ct = if ($stream.ContentType) { $stream.ContentType } else { 'image/jpeg' }
          $thumbB64 = "data:$ct;base64," + [Convert]::ToBase64String($bytes)
          $reader.Dispose()
          $stream.Dispose()
        }
      } catch {}
    }
    $out += [PSCustomObject]@{
      sessionId = $s.SourceAppUserModelId
      isCurrent = ($s.SourceAppUserModelId -eq $currentId)
      playbackStatus = "$($pb.PlaybackStatus)".ToUpper()
      title = if ($props) { $props.Title } else { $null }
      artist = if ($props) { $props.Artist } else { $null }
      album = if ($props) { $props.AlbumTitle } else { $null }
      positionSec = if ($tl) { [Math]::Round($tl.Position.TotalSeconds, 1) } else { $null }
      durationSec = if ($tl) { [Math]::Round($tl.EndTime.TotalSeconds, 1) } else { $null }
      shuffleActive = $pb.IsShuffleActive
      repeatMode = if ($pb.AutoRepeatMode) { "$($pb.AutoRepeatMode)".ToUpper() } else { 'NONE' }
      thumbnail = $thumbB64
      capabilities = @{
        canPlay = [bool]$ctrl.IsPlayEnabled
        canPause = [bool]$ctrl.IsPauseEnabled
        canPlayPause = [bool]$ctrl.IsPlayPauseToggleEnabled
        canNext = [bool]$ctrl.IsNextEnabled
        canPrev = [bool]$ctrl.IsPreviousEnabled
        canSeek = [bool]$ctrl.IsPlaybackPositionEnabled
        canShuffle = [bool]$ctrl.IsShuffleEnabled
        canRepeat = [bool]$ctrl.IsRepeatEnabled
      }
    }
  } catch {}
}
ConvertTo-Json -InputObject $out -Depth 5 -Compress
`;
  const res = runPowerShell(script, 5000);
  if (!res.ok) {
    return { available: false, sessions: [], activeSession: null, source: 'UNAVAILABLE', error: res.error };
  }
  try {
    const raw = res.stdout ? JSON.parse(res.stdout) : [];
    const list = (Array.isArray(raw) ? raw : [raw]).filter(Boolean).map(s => {
      const idLow = String(s.sessionId || '').toLowerCase();
      let appName = s.sessionId || 'Media Player';
      let appKey = 'other';
      if (idLow.includes('spotify')) { appName = 'Spotify'; appKey = 'spotify'; }
      else if (idLow.includes('chrome')) { appName = 'Google Chrome (YouTube/Web)'; appKey = 'chrome'; }
      else if (idLow.includes('msedge') || idLow.includes('edge')) { appName = 'Microsoft Edge'; appKey = 'edge'; }
      else if (idLow.includes('firefox')) { appName = 'Firefox'; appKey = 'firefox'; }
      else if (idLow.includes('vlc')) { appName = 'VLC'; appKey = 'vlc'; }
      return { ...s, appName, appKey };
    });
    const active = list.find(s => s.playbackStatus === 'PLAYING') || list.find(s => s.isCurrent) || list[0] || null;
    return {
      available: true,
      sessions: list,
      activeSession: active,
      source: 'LIVE_AGENT',
      collectedAt: new Date().toISOString()
    };
  } catch {
    return { available: true, sessions: [], activeSession: null, source: 'LIVE_AGENT', collectedAt: new Date().toISOString() };
  }
}

export function controlWindowsMediaSession({ op, sessionId = null, positionSec = null } = {}) {
  if (!IS_WIN) return { success: false, error: 'NON_WINDOWS_HOST' };
  const allowedOps = ['play_pause', 'play', 'pause', 'next', 'previous', 'seek', 'shuffle', 'repeat'];
  if (!allowedOps.includes(op)) return { success: false, error: `Unsupported media op: ${op}` };

  const safeSession = sessionId ? String(sessionId).replace(/'/g, "''") : '';
  const seekTicks = typeof positionSec === 'number' && Number.isFinite(positionSec) && positionSec >= 0
    ? Math.round(positionSec * 10000000)
    : 0;

  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  if (-not $netTask.Wait(2500)) { return $false }
  return $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$target = $null
$want = '${safeSession}'
if ($want) {
  foreach ($s in $mgr.GetSessions()) { if ($s.SourceAppUserModelId -eq $want) { $target = $s; break } }
}
if (-not $target) { $target = $mgr.GetCurrentSession() }
if (-not $target) {
  $all = $mgr.GetSessions()
  if ($all.Count -gt 0) { $target = $all[0] }
}
if (-not $target) { Write-Output '{"ok":false,"error":"NO_ACTIVE_MEDIA_SESSION"}'; exit 0 }
$res = $false
switch ('${op}') {
  'play_pause' { $res = Await ($target.TryTogglePlayPauseAsync()) ([bool]) }
  'play'       { $res = Await ($target.TryPlayAsync()) ([bool]) }
  'pause'      { $res = Await ($target.TryPauseAsync()) ([bool]) }
  'next'       { $res = Await ($target.TrySkipNextAsync()) ([bool]) }
  'previous'   { $res = Await ($target.TrySkipPreviousAsync()) ([bool]) }
  'seek'       { $res = Await ($target.TryChangePlaybackPositionAsync([int64]${seekTicks})) ([bool]) }
  'shuffle'    {
    $cur = [bool]$target.GetPlaybackInfo().IsShuffleActive
    $res = Await ($target.TryChangeShuffleActiveAsync(-not $cur)) ([bool])
  }
  'repeat'     {
    $cur = "$($target.GetPlaybackInfo().AutoRepeatMode)"
    $next = if ($cur -eq 'None') { [Windows.Media.MediaPlaybackAutoRepeatMode]::List } elseif ($cur -eq 'List') { [Windows.Media.MediaPlaybackAutoRepeatMode]::Track } else { [Windows.Media.MediaPlaybackAutoRepeatMode]::None }
    $res = Await ($target.TryChangeAutoRepeatModeAsync($next)) ([bool])
  }
}
Write-Output ("{\`"ok\`":" + ($res.ToString().ToLower()) + ",\`"sessionId\`":\`"" + $target.SourceAppUserModelId.Replace('\\','\\\\') + "\`"}")
`;
  const res = runPowerShell(script, 5000);
  if (!res.ok || !res.stdout) return { success: false, error: res.error || 'GSMTC_CONTROL_FAILED' };
  try {
    const parsed = JSON.parse(res.stdout);
    return parsed.ok
      ? { success: true, op, sessionId: parsed.sessionId, message: `Media '${op}' executed on ${parsed.sessionId}` }
      : { success: false, error: parsed.error || `Session declined '${op}'` };
  } catch {
    return { success: false, error: 'INVALID_GSMTC_RESPONSE' };
  }
}

/**
 * Discover installed allowlisted applications on Windows (strict local allowlist)
 */
export function discoverAllowlistedApps() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const catalog = [
    { key: 'discord', name: 'Discord', category: 'COMMS', exe: path.join(localAppData, 'Discord', 'Update.exe'), args: ['--processStart', 'Discord.exe'], protocol: 'discord://' },
    { key: 'spotify', name: 'Spotify', category: 'MEDIA', exe: path.join(appData, 'Spotify', 'Spotify.exe'), args: [], protocol: 'spotify:' },
    { key: 'steam', name: 'Steam', category: 'GAMING', exe: 'C:\\Program Files (x86)\\Steam\\steam.exe', args: [], protocol: 'steam://open/main' },
    { key: 'chrome', name: 'Google Chrome', category: 'BROWSER', exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: [] },
    { key: 'edge', name: 'Microsoft Edge', category: 'BROWSER', exe: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', args: [] },
    { key: 'vscode', name: 'VS Code', category: 'DEV', exe: path.join(localAppData, 'Programs', 'Microsoft VS Code', 'Code.exe'), args: [] },
    { key: 'terminal', name: 'Windows Terminal', category: 'DEV', exe: path.join(localAppData, 'Microsoft', 'WindowsApps', 'wt.exe'), args: [] },
    { key: 'explorer', name: 'Explorador de Arquivos', category: 'SYSTEM', exe: 'C:\\Windows\\explorer.exe', args: [] },
    { key: 'calculator', name: 'Calculadora', category: 'SYSTEM', exe: 'C:\\Windows\\System32\\calc.exe', args: [] },
    { key: 'nvidia_app', name: 'NVIDIA App', category: 'CAPTURE', exe: 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA App\\CEF\\NVIDIA App.exe', args: [] },
    { key: 'obs', name: 'OBS Studio', category: 'CAPTURE', exe: 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe', args: [] },
    { key: 'antigravity', name: 'Antigravity', category: 'AI', exe: path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'), args: [], urlFallback: null },
    { key: 'claude', name: 'Claude', category: 'AI', exe: path.join(localAppData, 'AnthropicClaude', 'claude.exe'), args: [], urlFallback: 'https://claude.ai' },
    { key: 'chatgpt', name: 'ChatGPT', category: 'AI', exe: path.join(localAppData, 'Programs', 'ChatGPT', 'ChatGPT.exe'), args: [], urlFallback: 'https://chatgpt.com' }
  ];

  return catalog.map(app => {
    const installed = IS_WIN && Boolean(app.exe && fs.existsSync(app.exe));
    return {
      key: app.key,
      name: app.name,
      category: app.category,
      installed,
      launchMethod: installed ? 'LOCAL_EXE' : (app.protocol ? 'PROTOCOL' : (app.urlFallback ? 'AUTHORIZED_HTTPS_URL' : 'UNAVAILABLE')),
      available: IS_WIN && (installed || Boolean(app.protocol) || Boolean(app.urlFallback)),
      _exe: app.exe,
      _args: app.args,
      _protocol: app.protocol || null,
      _urlFallback: app.urlFallback || null
    };
  });
}

const APPROVED_URL_HOSTS = new Set([
  'claude.ai', 'chatgpt.com', 'github.com', 'open.spotify.com',
  'www.youtube.com', 'youtube.com', 'discord.com', 'store.steampowered.com',
  'luanchaves.com.br', 'roboledpartner.com.br'
]);

export function launchAllowlistedApp(appKey) {
  if (!IS_WIN) return { success: false, error: 'NON_WINDOWS_HOST' };
  const entry = discoverAllowlistedApps().find(a => a.key === String(appKey || '').toLowerCase());
  if (!entry) return { success: false, error: `Application '${appKey}' is not in the authorized local allowlist` };
  if (!entry.available) return { success: false, error: `Application '${entry.name}' is not installed on this workstation` };

  try {
    if (entry.installed && entry._exe) {
      const child = spawn(entry._exe, entry._args || [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      return { success: true, app: entry.key, name: entry.name, method: 'LOCAL_EXE', message: `${entry.name} aberto no desktop` };
    }
    const targetUri = entry._protocol || entry._urlFallback;
    if (targetUri) {
      const child = spawn('cmd.exe', ['/c', 'start', '', targetUri], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      return { success: true, app: entry.key, name: entry.name, method: entry._protocol ? 'PROTOCOL' : 'AUTHORIZED_HTTPS_URL', message: `${entry.name} iniciado via ${entry._protocol ? 'protocolo local' : 'URL HTTPS autorizada'}` };
    }
    return { success: false, error: `No valid launch path for '${entry.name}'` };
  } catch (err) {
    return { success: false, error: `Failed to launch ${entry.name}: ${err.message}` };
  }
}

export function openAuthorizedHttpsUrl(urlStr) {
  if (!IS_WIN) return { success: false, error: 'NON_WINDOWS_HOST' };
  let parsed;
  try {
    parsed = new URL(String(urlStr || ''));
  } catch {
    return { success: false, error: 'Invalid URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { success: false, error: 'Only HTTPS URLs are allowed' };
  }
  if (!APPROVED_URL_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { success: false, error: `Host '${parsed.hostname}' is not in the authorized URL allowlist` };
  }
  const child = spawn('cmd.exe', ['/c', 'start', '', parsed.toString()], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return { success: true, url: parsed.toString(), message: `URL autorizada aberta: ${parsed.hostname}` };
}

/**
 * NVIDIA App / ShadowPlay Real Discovery (installation, actual NVSPCAPS registry hotkeys & local clips metadata)
 * Never exposes arbitrary directories or starts recordings automatically.
 */
export function getNvidiaCaptureTelemetry() {
  const nvidiaAppPath = 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA App\\CEF\\NVIDIA App.exe';
  const nvidiaOverlayPath = 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA App\\CEF\\NVIDIA Overlay.exe';
  const obsPath = 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe';

  if (!IS_WIN) {
    return {
      preferredProvider: 'NVIDIA_APP',
      nvidiaInstalled: false,
      overlayInstalled: false,
      overlayRunning: false,
      obsInstalled: false,
      hotkeys: {},
      clipsDir: null,
      clips: [],
      source: 'UNAVAILABLE'
    };
  }

  const nvidiaInstalled = fs.existsSync(nvidiaAppPath);
  const overlayInstalled = fs.existsSync(nvidiaOverlayPath);
  const obsInstalled = fs.existsSync(obsPath);

  // Check if NVIDIA Overlay is running & read REAL configured hotkeys, save path & DVRBufferLen from NVSPCAPS registry
  let overlayRunning = false;
  let configuredClipsDir = null;
  let instantReplayDurationSec = null;
  let diskFreeGb = null;
  let diskTotalGb = null;
  const hotkeys = {};
  const regRes = runPowerShell(`
$running = @(Get-Process -Name 'NVIDIA Overlay','nvcontainer' -ErrorAction SilentlyContinue).Count -gt 0
$props = Get-ItemProperty 'HKCU:\\Software\\NVIDIA Corporation\\Global\\ShadowPlay\\NVSPCAPS' -ErrorAction SilentlyContinue
$keys = @{}
foreach ($prefix in @('ManualHKey','DVRHKey','ScreenshotHKey','GFEOverlayHKeyV2','IRToggleHKey','MicToggleHKey')) {
  $cntProp = "$($prefix)Count"
  $rawCnt = $props.$cntProp
  if ($rawCnt -and $rawCnt.Length -ge 1 -and $rawCnt[0] -gt 0) {
    $arr = @()
    for ($i = 0; $i -lt $rawCnt[0]; $i++) {
      $b = $props."$prefix$i"
      if ($b -and $b.Length -ge 1) { $arr += [int]$b[0] }
    }
    $keys[$prefix] = $arr
  }
}
$saveDir = $null
if ($props.DefaultPathW) {
  try { $saveDir = [System.Text.Encoding]::Unicode.GetString($props.DefaultPathW).TrimEnd([char]0) } catch {}
}
$dvrSec = $null
if ($props.DVRBufferLen -and $props.DVRBufferLen.Length -ge 4) {
  try { $dvrSec = [BitConverter]::ToUInt32($props.DVRBufferLen, 0) } catch {}
}
$drive = Get-PSDrive -Name 'C' -ErrorAction SilentlyContinue
$freeGb = if ($drive) { [Math]::Round($drive.Free / 1GB, 1) } else { $null }
$totalGb = if ($drive) { [Math]::Round(($drive.Free + $drive.Used) / 1GB, 1) } else { $null }
ConvertTo-Json -InputObject @{ overlayRunning = $running; keys = $keys; saveDir = $saveDir; dvrSec = $dvrSec; freeGb = $freeGb; totalGb = $totalGb } -Depth 4 -Compress
`, 3000);

  if (regRes.ok && regRes.stdout) {
    try {
      const parsed = JSON.parse(regRes.stdout);
      overlayRunning = Boolean(parsed.overlayRunning);
      if (parsed.saveDir && fs.existsSync(parsed.saveDir)) configuredClipsDir = parsed.saveDir;
      if (typeof parsed.dvrSec === 'number' && parsed.dvrSec > 0) instantReplayDurationSec = parsed.dvrSec;
      if (typeof parsed.freeGb === 'number') diskFreeGb = parsed.freeGb;
      if (typeof parsed.totalGb === 'number') diskTotalGb = parsed.totalGb;
      const mapName = {
        ManualHKey: 'recordToggle',
        DVRHKey: 'instantReplaySave',
        ScreenshotHKey: 'screenshot',
        GFEOverlayHKeyV2: 'overlayToggle',
        IRToggleHKey: 'instantReplayToggle',
        MicToggleHKey: 'micToggle'
      };
      for (const [regKey, logical] of Object.entries(mapName)) {
        const codes = parsed.keys?.[regKey];
        if (Array.isArray(codes) && codes.length > 0) {
          hotkeys[logical] = {
            vkCodes: codes,
            label: codes.map(c => VK_NAMES[c] || `VK_${c}`).join('+')
          };
        }
      }
    } catch {}
  }

  // List recent clips metadata strictly inside authorized NVIDIA capture folder (never exposes raw arbitrary FS)
  const videosDir = path.join(os.homedir(), 'Videos');
  const clipsDir = configuredClipsDir || (fs.existsSync(path.join(videosDir, 'NVIDIA')) ? path.join(videosDir, 'NVIDIA') : (fs.existsSync(videosDir) ? videosDir : null));
  const clips = [];
  let activeRecordingFile = null;
  const nowMs = Date.now();
  if (clipsDir && fs.existsSync(clipsDir)) {
    const allowedExts = new Set(['.mp4', '.mkv', '.png', '.jpg', '.jpeg', '.webp']);
    const scanDir = (dir, depth = 0) => {
      if (depth > 2 || clips.length >= 30) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          scanDir(full, depth + 1);
        } else if (e.isFile()) {
          const ext = path.extname(e.name).toLowerCase();
          if (!allowedExts.has(ext)) continue;
          try {
            const st = fs.statSync(full);
            const ageMs = nowMs - st.mtimeMs;
            const isVideo = ['.mp4', '.mkv'].includes(ext);
            // Detect actively written video file (modified within last 6s & still held open/locked for write by NVIDIA)
            let isLockedForWrite = false;
            if (isVideo && ageMs <= 8000) {
              try {
                const fd = fs.openSync(full, 'r+');
                fs.closeSync(fd);
              } catch (openErr) {
                if (openErr && (openErr.code === 'EBUSY' || openErr.code === 'EPERM' || openErr.code === 'EACCES')) {
                  isLockedForWrite = true;
                }
              }
            }
            if (isLockedForWrite) {
              activeRecordingFile = { name: e.name, folder: path.basename(dir), sizeMb: Math.round((st.size / (1024 * 1024)) * 10) / 10, startedAt: st.birthtime.toISOString() };
            }
            clips.push({
              name: e.name,
              relPath: path.relative(clipsDir, full).replace(/\\/g, '/'),
              game: path.basename(dir),
              folder: path.basename(dir),
              type: isVideo ? (/DVR|Replay/i.test(e.name) ? 'REPLAY' : 'VIDEO') : 'SCREENSHOT',
              sizeBytes: st.size,
              sizeMb: Math.round((st.size / (1024 * 1024)) * 10) / 10,
              createdAt: st.mtime.toISOString(),
              isRecordingNow: isLockedForWrite
            });
          } catch {}
        }
      }
    };
    scanDir(clipsDir);
    clips.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  const recordingState = activeRecordingFile
    ? 'RECORDING'
    : (overlayRunning ? 'READY' : (nvidiaInstalled ? 'UNKNOWN' : 'UNAVAILABLE'));

  return {
    preferredProvider: nvidiaInstalled ? 'NVIDIA_APP' : (obsInstalled ? 'OBS_STUDIO' : 'UNAVAILABLE'),
    nvidiaInstalled,
    overlayInstalled,
    overlayRunning,
    obsInstalled,
    hotkeys,
    instantReplayDurationSec,
    instantReplayConfigured30s: instantReplayDurationSec === 30,
    diskFreeGb,
    diskTotalGb,
    clipsDir: clipsDir ? path.basename(clipsDir) : null,
    clipsCount: clips.length,
    clips: clips.slice(0, 20),
    recordingState,
    activeRecording: activeRecordingFile,
    source: (nvidiaInstalled || obsInstalled) ? 'LIVE_AGENT' : 'UNAVAILABLE',
    collectedAt: new Date().toISOString()
  };
}

/**
 * Trigger an authorized NVIDIA App capture action using hardware-scan-code SendInput via PersistentAudioDaemon.
 * Distinguishes HOTKEY_DISPATCHED vs RECORDING_ACTIVE vs FILE_SAVED vs STATE_MISMATCH vs UNAVAILABLE.
 */
export async function triggerNvidiaCaptureActionFast(action, params = {}) {
  if (!IS_WIN) return { success: false, state: 'UNAVAILABLE', error: 'NON_WINDOWS_HOST' };
  const snapBefore = getNvidiaCaptureTelemetry();
  if (!snapBefore.nvidiaInstalled && !snapBefore.overlayInstalled) {
    return { success: false, state: 'UNAVAILABLE', error: 'NVIDIA App / Overlay não está instalado neste host' };
  }

  const videosDir = path.join(os.homedir(), 'Videos');
  const clipsBase = fs.existsSync(path.join(videosDir, 'NVIDIA')) ? path.join(videosDir, 'NVIDIA') : videosDir;

  if (action === 'open_gallery') {
    if (fs.existsSync(clipsBase)) {
      const child = spawn('explorer.exe', [clipsBase], { detached: true, stdio: 'ignore' });
      child.unref();
      return { success: true, state: 'COMMAND_EXECUTED', message: 'Pasta de capturas NVIDIA aberta no Explorador de Arquivos' };
    }
    return { success: false, state: 'UNAVAILABLE', error: 'Pasta de capturas não encontrada' };
  }

  if (action === 'open_clip' && params?.relPath) {
    const target = path.resolve(clipsBase, String(params.relPath));
    if (!target.toLowerCase().startsWith(path.resolve(clipsBase).toLowerCase() + path.sep) || !fs.existsSync(target)) {
      return { success: false, state: 'FAILED', error: 'Arquivo de captura inválido ou fora da pasta autorizada' };
    }
    const child = spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' });
    child.unref();
    return { success: true, state: 'COMMAND_EXECUTED', message: `Clipe selecionado no Explorador: ${path.basename(target)}` };
  }

  // Prevent blind start/stop toggle conflicts when real state is known
  if (action === 'start_recording' && snapBefore.recordingState === 'RECORDING') {
    return { success: false, state: 'STATE_MISMATCH', error: 'Uma gravação já está ativa no momento (arquivo de vídeo em escrita).' };
  }
  if (action === 'stop_recording' && snapBefore.recordingState !== 'RECORDING' && !params?.forceToggle) {
    // Still allow explicit stop if owner confirms toggle, otherwise warn honestly
    return { success: false, state: 'STATE_MISMATCH', error: 'Nenhuma gravação ativa detectada no disco. Use "Alternar Gravação" se o NVIDIA Overlay estiver gravando em outro diretório.' };
  }

  const logicalKey = (action === 'start_recording' || action === 'stop_recording') ? 'recordToggle' : action;
  const hk = snapBefore.hotkeys?.[logicalKey];
  if (!hk || !Array.isArray(hk.vkCodes) || hk.vkCodes.length === 0) {
    return { success: false, state: 'UNAVAILABLE', error: `Atalho NVIDIA para '${logicalKey}' não configurado no registro NVSPCAPS` };
  }

  const vkList = hk.vkCodes.map(n => Number(n)).filter(n => n > 0 && n < 255);
  const daemon = getSharedAudioDaemon();
  const sendRes = await daemon.request({ op: 'send_chord', vks: vkList, holdMs: 130 }, 1800);
  if (!sendRes.ok) {
    return triggerNvidiaCaptureAction(logicalKey);
  }

  // Wait briefly (650ms) and re-inspect the capture directory to check for real OS file confirmation!
  await new Promise(r => setTimeout(r, 650));
  const snapAfter = getNvidiaCaptureTelemetry();
  const prevTop = snapBefore.clips[0]?.name || null;
  const newTop = snapAfter.clips[0]?.name || null;
  const newClipCreated = Boolean(newTop && newTop !== prevTop);

  let state = 'HOTKEY_DISPATCHED';
  let message = `Atalho NVIDIA (${hk.label}) enviado via SendInput`;
  if (action === 'start_recording' && snapAfter.recordingState === 'RECORDING') {
    state = 'RECORDING';
    message = `Gravação iniciada e confirmada (${snapAfter.activeRecording?.name || 'MP4 ativo'})`;
  } else if (action === 'stop_recording' && snapAfter.recordingState !== 'RECORDING') {
    state = 'SAVED';
    message = `Gravação finalizada e salva (${newTop || 'verifique Videos\\NVIDIA'})`;
  } else if (newClipCreated) {
    state = 'SAVED';
    message = `Captura salva e confirmada: ${newTop} (${snapAfter.clips[0]?.sizeMb} MB)`;
  } else if (logicalKey === 'instantReplaySave') {
    message = `Atalho Instant Replay (${hk.label}) enviado — duração configurada no NVIDIA App: ${snapAfter.instantReplayDurationSec ?? 'N/D'}s`;
  }

  return {
    success: true,
    state,
    hotkeyUsed: hk.label,
    overlayRunning: snapAfter.overlayRunning,
    newClip: newClipCreated ? snapAfter.clips[0] : null,
    capture: snapAfter,
    message
  };
}

/**
 * Trigger an authorized NVIDIA App capture hotkey using the REAL VK codes read from NVSPCAPS registry.
 * Distinguishes HOTKEY_DISPATCHED vs FILE_CONFIRMED vs UNAVAILABLE.
 */
export function triggerNvidiaCaptureAction(action) {
  if (!IS_WIN) return { success: false, state: 'UNAVAILABLE', error: 'NON_WINDOWS_HOST' };
  const snapBefore = getNvidiaCaptureTelemetry();
  if (!snapBefore.nvidiaInstalled && !snapBefore.overlayInstalled) {
    return { success: false, state: 'UNAVAILABLE', error: 'NVIDIA App / Overlay não está instalado neste host' };
  }

  if (action === 'open_gallery') {
    const videosNvidia = path.join(os.homedir(), 'Videos', 'NVIDIA');
    const target = fs.existsSync(videosNvidia) ? videosNvidia : path.join(os.homedir(), 'Videos');
    if (fs.existsSync(target)) {
      const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' });
      child.unref();
      return { success: true, state: 'COMMAND_EXECUTED', message: 'Galeria local de capturas aberta no Windows Explorer' };
    }
    return { success: false, state: 'UNAVAILABLE', error: 'Pasta Videos\\NVIDIA não encontrada' };
  }

  const hk = snapBefore.hotkeys?.[action];
  if (!hk || !Array.isArray(hk.vkCodes) || hk.vkCodes.length === 0) {
    return { success: false, state: 'UNAVAILABLE', error: `Atalho NVIDIA para '${action}' não configurado no registro NVSPCAPS` };
  }

  const vkList = hk.vkCodes.map(n => Number(n)).filter(n => n > 0 && n < 255);
  const res = runPowerShell(`
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NexusKeySender {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void SendChord(byte[] vks) {
    foreach (var k in vks) keybd_event(k, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(60);
    for (int i = vks.Length - 1; i >= 0; i--) keybd_event(vks[i], 0, 2, UIntPtr.Zero);
  }
}
"@
[NexusKeySender]::SendChord([byte[]]@(${vkList.join(',')}))
Write-Output 'OK'
`, 3000);

  if (!res.ok) {
    return { success: false, state: 'FAILED', error: res.error || 'Falha ao enviar atalho NVIDIA' };
  }

  return {
    success: true,
    state: 'HOTKEY_DISPATCHED',
    hotkeyUsed: hk.label,
    overlayRunning: snapBefore.overlayRunning,
    message: `Atalho real NVIDIA (${hk.label}) enviado — aguardando confirmação de arquivo em Videos\\NVIDIA`
  };
}
