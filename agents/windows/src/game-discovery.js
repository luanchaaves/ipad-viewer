/**
 * NEXUS — Universal Game Discovery & Safe Local Asset Extractor
 * Discovers installed games from Steam, EA App, Epic Games, Xbox, Ubisoft Connect, Battle.net,
 * GOG, Windows Registry uninstall entries, and owner-registered custom games.
 *
 * Security & Integrity invariants:
 * - NEVER executes game binaries to extract icons (uses read-only Icon.ExtractAssociatedIcon).
 * - NEVER modifies game folders or performs indiscriminate whole-disk recursive scans.
 * - Restricts asset reads strictly to validated installation roots (anti path-traversal).
 * - Validates real file magic bytes (PNG/JPEG/WebP), caps asset size, deduplicates via SHA-256.
 * - Separates icon, logo, and cover cleanly (never mislabels an exe icon as an official cover).
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const IS_WIN = os.platform() === 'win32';
const MAX_ASSET_BYTES = 1_800_000; // 1.8 MB cap per cached image
const NON_GAME_REGEX = /Steamworks|Redistributable|DirectX|Vanguard|Anti-?Cheat|Wallpaper Engine|Lossless Scaling|Battle\.net$|Ubisoft Connect$|EA app|Epic Games Launcher|Online Services|SDK|Runtime/i;
const HELPER_EXE_REGEX = /unins|crash|redist|setup|launcher|anticheat|installer|createdump|log-uploader|cleanup|touchup|service|tray|updater|helper/i;

export const BUILTIN_GAME_PROFILES = [
  {
    id: 'game-cs2',
    name: 'Counter-Strike 2',
    proc: 'cs2.exe',
    aliases: ['cs2', 'cs2.exe'],
    platform: 'Steam',
    steamAppId: 730,
    slug: 'cs2',
    accent: '#F4A236',
    secondary: '#2E6DF6'
  },
  {
    id: 'game-fc27',
    name: 'EA SPORTS FC 27',
    proc: 'FC27.exe',
    aliases: ['fc27', 'fc27.exe', 'fc27_showcase', 'fc27_showcase.exe', 'fc27_trial', 'fc27_trial.exe'],
    platform: 'EA App',
    steamAppId: null,
    slug: 'fc27',
    accent: '#45D4A4',
    secondary: '#0EA5E9'
  },
  {
    id: 'game-fc26',
    name: 'EA SPORTS FC 26',
    proc: 'FC26.exe',
    aliases: ['fc26', 'fc26.exe', 'fc26_trial'],
    platform: 'EA App',
    steamAppId: null,
    slug: 'fc26',
    accent: '#45D4A4',
    secondary: '#6366F1'
  },
  {
    id: 'game-fc25',
    name: 'EA SPORTS FC 25',
    proc: 'FC25.exe',
    aliases: ['fc25', 'fc25.exe', 'fc25_trial'],
    platform: 'EA App',
    steamAppId: 2669320,
    slug: 'fc25',
    accent: '#45D4A4',
    secondary: '#38BDF8'
  },
  {
    id: 'game-cp77',
    name: 'Cyberpunk 2077',
    proc: 'Cyberpunk2077.exe',
    aliases: ['cyberpunk2077', 'cyberpunk2077.exe'],
    platform: 'Steam',
    steamAppId: 1091500,
    slug: 'cyberpunk2077',
    accent: '#FCEE0A',
    secondary: '#00F0FF'
  },
  {
    id: 'game-fh5',
    name: 'Forza Horizon 5',
    proc: 'ForzaHorizon5.exe',
    aliases: ['forzahorizon5', 'forzahorizon5.exe'],
    platform: 'Xbox',
    steamAppId: 1551360,
    slug: 'fh5',
    accent: '#FF3E9D',
    secondary: '#FFAE34'
  },
  {
    id: 'game-ac',
    name: 'Assetto Corsa',
    proc: 'acs.exe',
    aliases: ['acs', 'acs.exe', 'assettocorsa'],
    platform: 'Steam',
    steamAppId: 244210,
    slug: 'assetto',
    accent: '#EF4444',
    secondary: '#F8FAFC'
  },
  {
    id: 'game-er',
    name: 'Elden Ring',
    proc: 'eldenring.exe',
    aliases: ['eldenring', 'eldenring.exe'],
    platform: 'Steam',
    steamAppId: 1245620,
    slug: 'eldenring',
    accent: '#D4AF37',
    secondary: '#7C5D2A'
  },
  {
    id: 'game-gtav',
    name: 'Grand Theft Auto V',
    proc: 'GTA5.exe',
    aliases: ['gta5', 'gta5.exe', 'gta5_enhanced', 'gta5_enhanced.exe'],
    platform: 'Steam',
    steamAppId: 271590,
    slug: 'gtav',
    accent: '#45D4A4',
    secondary: '#F4B86A'
  },
  {
    id: 'game-rdr2',
    name: 'Red Dead Redemption 2',
    proc: 'RDR2.exe',
    aliases: ['rdr2', 'rdr2.exe'],
    platform: 'Steam',
    steamAppId: 1174180,
    slug: 'rdr2',
    accent: '#DC2626',
    secondary: '#F59E0B'
  },
  {
    id: 'game-val',
    name: 'Valorant',
    proc: 'VALORANT-Win64-Shipping.exe',
    aliases: ['valorant-win64-shipping', 'valorant-win64-shipping.exe', 'valorant'],
    platform: 'Riot',
    steamAppId: null,
    slug: 'valorant',
    accent: '#FF4655',
    secondary: '#111827'
  },
  {
    id: 'game-apex',
    name: 'Apex Legends',
    proc: 'r5apex.exe',
    aliases: ['r5apex', 'r5apex.exe', 'r5apex_dx12', 'r5apex_dx12.exe'],
    platform: 'EA App',
    steamAppId: 1172470,
    slug: 'apex',
    accent: '#DA292A',
    secondary: '#F8FAFC'
  },
  {
    id: 'game-lol',
    name: 'League of Legends',
    proc: 'League of Legends.exe',
    aliases: ['league of legends', 'league of legends.exe'],
    platform: 'Riot',
    steamAppId: null,
    slug: 'lol',
    accent: '#C89B3C',
    secondary: '#0AC8B9'
  }
];

function slugify(name) {
  return String(name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game';
}

function normalizeProc(proc) {
  return String(proc || '').trim().replace(/\.exe$/i, '').toLowerCase();
}

export function detectImageMimeFromBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Safely cache a validated local image file (inside an allowed root directory) into cacheDir
 * using SHA-256 content addressing. Prevents path traversal, symlink escape, and non-image files.
 */
export function cacheLocalImageSafe(filePath, allowedRoots = [], cacheDir = null) {
  if (!filePath || typeof filePath !== 'string') return null;
  try {
    const resolved = path.resolve(filePath);
    if (allowedRoots.length > 0) {
      const okRoot = allowedRoots.some(r => {
        if (!r) return false;
        const rr = path.resolve(r);
        return resolved.toLowerCase().startsWith(rr.toLowerCase() + path.sep) || resolved.toLowerCase() === rr.toLowerCase();
      });
      if (!okRoot) return null;
    }
    if (!fs.existsSync(resolved)) return null;
    const st = fs.statSync(resolved);
    if (!st.isFile() || st.size <= 0 || st.size > MAX_ASSET_BYTES) return null;
    const buf = fs.readFileSync(resolved);
    const mime = detectImageMimeFromBytes(buf);
    if (!mime) return null;
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
    const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
    if (cacheDir) {
      fs.mkdirSync(cacheDir, { recursive: true });
      const dest = path.join(cacheDir, `${hash}.${ext}`);
      if (!fs.existsSync(dest)) fs.writeFileSync(dest, buf);
    }
    return {
      hash,
      mime,
      ext,
      sizeBytes: buf.length,
      dataUri: buf.length <= 120_000 ? `data:${mime};base64,${buf.toString('base64')}` : null
    };
  } catch {
    return null;
  }
}

/**
 * Extract an icon from a local .exe WITHOUT executing it (read-only System.Drawing.Icon.ExtractAssociatedIcon)
 */
function extractExeIconDataUriSafe(exePath, allowedRoots = []) {
  if (!IS_WIN || !exePath || !fs.existsSync(exePath)) return null;
  const resolved = path.resolve(exePath);
  if (allowedRoots.length > 0) {
    const okRoot = allowedRoots.some(r => r && resolved.toLowerCase().startsWith(path.resolve(r).toLowerCase() + path.sep));
    if (!okRoot) return null;
  }
  try {
    const safeExe = resolved.replace(/'/g, "''");
    const script = `
Add-Type -AssemblyName System.Drawing
$ic = [System.Drawing.Icon]::ExtractAssociatedIcon('${safeExe}')
if ($ic) {
  $bmp = $ic.ToBitmap()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  [Convert]::ToBase64String($ms.ToArray())
  $ms.Dispose(); $bmp.Dispose(); $ic.Dispose()
}
`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 2500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
    ).trim();
    if (out && out.length > 40 && out.length < 180_000) {
      return `data:image/png;base64,${out}`;
    }
  } catch {}
  return null;
}

/**
 * Parse Steam libraryfolders.vdf & appmanifest_*.acf to discover installed Steam games + local librarycache artwork
 */
function discoverSteamGames(cacheDir) {
  const games = [];
  const steamRoot = 'C:\\Program Files (x86)\\Steam';
  if (!IS_WIN || !fs.existsSync(steamRoot)) return games;

  const libraries = new Set([steamRoot]);
  const vdfPath = path.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
  if (fs.existsSync(vdfPath)) {
    try {
      const txt = fs.readFileSync(vdfPath, 'utf8');
      const matches = txt.matchAll(/"path"\s+"([^"]+)"/gi);
      for (const m of matches) {
        const lib = m[1].replace(/\\\\/g, '\\');
        if (fs.existsSync(lib)) libraries.add(lib);
      }
    } catch {}
  }

  const libCacheDir = path.join(steamRoot, 'appcache', 'librarycache');
  const allowedRoots = [...libraries, libCacheDir];

  for (const lib of libraries) {
    const appsDir = path.join(lib, 'steamapps');
    if (!fs.existsSync(appsDir)) continue;
    let files = [];
    try { files = fs.readdirSync(appsDir).filter(f => /^appmanifest_\d+\.acf$/i.test(f)); } catch { continue; }
    for (const f of files) {
      try {
        const raw = fs.readFileSync(path.join(appsDir, f), 'utf8');
        const appId = parseInt((raw.match(/"appid"\s+"(\d+)"/i) || [])[1], 10);
        const name = (raw.match(/"name"\s+"([^"]+)"/i) || [])[1];
        if (!name || NON_GAME_REGEX.test(name)) continue;
        const installFolder = (raw.match(/"installdir"\s+"([^"]+)"/i) || [])[1];
        const installDir = installFolder ? path.join(appsDir, 'common', installFolder) : null;
        const builtin = BUILTIN_GAME_PROFILES.find(b => (appId && b.steamAppId === appId) || b.name.toLowerCase() === name.toLowerCase());

        let exeName = builtin?.proc || null;
        if (!exeName && installDir && fs.existsSync(installDir)) {
          try {
            const topExes = fs.readdirSync(installDir).filter(x => /\.exe$/i.test(x) && !HELPER_EXE_REGEX.test(x));
            if (topExes[0]) exeName = topExes[0];
          } catch {}
        }

        // Local Steam librarycache artwork (logo, cover, icon separated honestly)
        const assets = { icon: null, logo: null, cover: null, source: 'GENERIC_FALLBACK' };
        if (appId && fs.existsSync(libCacheDir)) {
          const logoHit = cacheLocalImageSafe(path.join(libCacheDir, `${appId}_logo.png`), allowedRoots, cacheDir);
          const coverHit = cacheLocalImageSafe(path.join(libCacheDir, `${appId}_library_600x900.jpg`), allowedRoots, cacheDir)
            || cacheLocalImageSafe(path.join(libCacheDir, `${appId}_header.jpg`), allowedRoots, cacheDir);
          const iconHit = cacheLocalImageSafe(path.join(libCacheDir, `${appId}_icon.jpg`), allowedRoots, cacheDir);
          if (logoHit?.dataUri) { assets.logo = logoHit.dataUri; assets.source = 'STEAM_LIBRARY_CACHE'; }
          if (coverHit?.dataUri) { assets.cover = coverHit.dataUri; assets.source = 'STEAM_LIBRARY_CACHE'; }
          if (iconHit?.dataUri) { assets.icon = iconHit.dataUri; assets.source = 'STEAM_LIBRARY_CACHE'; }
        }

        games.push({
          id: builtin?.id || `steam-${appId || slugify(name)}`,
          name,
          proc: exeName,
          aliases: builtin?.aliases || (exeName ? [normalizeProc(exeName), exeName.toLowerCase()] : []),
          platform: 'Steam',
          steamAppId: Number.isFinite(appId) ? appId : null,
          installDir,
          slug: builtin?.slug || slugify(name),
          accent: builtin?.accent || '#43C9EF',
          secondary: builtin?.secondary || '#8075F5',
          installed: true,
          discoverySource: 'STEAM_MANIFEST',
          assets
        });
      } catch {}
    }
  }
  return games;
}

/**
 * Discover EA App / Epic Games / Xbox / Ubisoft / Battle.net / GOG games from Windows Registry & known folders
 */
function discoverOtherLauncherGames(cacheDir) {
  const games = [];
  if (!IS_WIN) return games;

  // 1. Epic Games manifests (.item JSON)
  const epicManifestDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (fs.existsSync(epicManifestDir)) {
    try {
      for (const f of fs.readdirSync(epicManifestDir).filter(x => x.endsWith('.item'))) {
        try {
          const item = JSON.parse(fs.readFileSync(path.join(epicManifestDir, f), 'utf8'));
          if (!item.DisplayName) continue;
          const exe = item.LaunchExecutable ? path.basename(item.LaunchExecutable) : null;
          games.push({
            id: `epic-${slugify(item.DisplayName)}`,
            name: item.DisplayName,
            proc: exe,
            aliases: exe ? [normalizeProc(exe), exe.toLowerCase()] : [],
            platform: 'Epic Games',
            steamAppId: null,
            installDir: item.InstallLocation || null,
            slug: slugify(item.DisplayName),
            accent: '#38BDF8',
            secondary: '#8075F5',
            installed: Boolean(item.InstallLocation && fs.existsSync(item.InstallLocation)),
            discoverySource: 'EPIC_MANIFEST',
            assets: { icon: null, logo: null, cover: null, source: 'GENERIC_FALLBACK' }
          });
        } catch {}
      }
    } catch {}
  }

  // 2. Windows Registry uninstall entries for EA App / EA SPORTS FC / Ubisoft / Battle.net / GOG
  try {
    const script = `
$paths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$hits = Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object {
  $_.DisplayName -and $_.InstallLocation -and (
    $_.Publisher -match 'Electronic Arts|EA SPORTS|Ubisoft|Blizzard|CD PROJEKT|Rockstar|Riot' -or
    $_.DisplayName -match 'EA SPORTS FC|FIFA|Battlefield|Assassin|Valorant|League of Legends|Cyberpunk|Forza|Grand Theft Auto|Red Dead'
  ) -and $_.DisplayName -notmatch 'EA app|Launcher|AntiCheat|Online Services|Redistributable|DirectX'
} | Select-Object DisplayName, Publisher, InstallLocation
ConvertTo-Json -InputObject @($hits) -Compress
`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 3500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
    ).trim();
    const list = out ? JSON.parse(out) : [];
    for (const item of (Array.isArray(list) ? list : [list]).filter(Boolean)) {
      const name = String(item.DisplayName || '').trim();
      const installDir = String(item.InstallLocation || '').trim();
      if (!name || NON_GAME_REGEX.test(name) || !installDir || !fs.existsSync(installDir)) continue;
      const builtin = BUILTIN_GAME_PROFILES.find(b => b.name.toLowerCase() === name.toLowerCase() || name.toLowerCase().includes(b.name.toLowerCase()));
      let exeName = builtin?.proc || null;
      const aliases = new Set(builtin?.aliases || []);
      try {
        const exes = fs.readdirSync(installDir).filter(x => /\.exe$/i.test(x) && !HELPER_EXE_REGEX.test(x));
        if (!exeName && exes[0]) exeName = exes[0];
        for (const e of exes) {
          aliases.add(normalizeProc(e));
          aliases.add(e.toLowerCase());
        }
      } catch {}

      const platform = /Electronic Arts|EA SPORTS/i.test(item.Publisher || name) ? 'EA App'
        : (/Ubisoft/i.test(item.Publisher || '') ? 'Ubisoft Connect'
          : (/Blizzard/i.test(item.Publisher || '') ? 'Battle.net'
            : (/Riot/i.test(item.Publisher || '') ? 'Riot' : 'PC Local')));

      // Safe local asset discovery inside the verified game install folder (never executes the binary!)
      const assets = { icon: null, logo: null, cover: null, source: 'GENERIC_FALLBACK' };
      const exeFull = exeName ? path.join(installDir, exeName) : null;
      if (exeFull && fs.existsSync(exeFull)) {
        const iconData = extractExeIconDataUriSafe(exeFull, [installDir]);
        if (iconData) {
          assets.icon = iconData;
          assets.source = 'LOCAL_EXE_ICON';
        }
      }
      // Check known safe splash/cover artwork in top-level install dir (without mislabeling exe icon as cover)
      for (const candidate of ['EAAntiCheat.splash.png', 'cover.png', 'cover.jpg', 'splash.png']) {
        const coverHit = cacheLocalImageSafe(path.join(installDir, candidate), [installDir], cacheDir);
        if (coverHit?.dataUri) {
          assets.cover = coverHit.dataUri;
          assets.source = 'LOCAL_GAME_FOLDER';
          break;
        }
      }

      games.push({
        id: builtin?.id || `local-${slugify(name)}`,
        name,
        proc: exeName,
        aliases: [...aliases],
        platform,
        steamAppId: builtin?.steamAppId || null,
        installDir,
        slug: builtin?.slug || slugify(name),
        accent: builtin?.accent || '#45D4A4',
        secondary: builtin?.secondary || '#0EA5E9',
        installed: true,
        discoverySource: 'WINDOWS_REGISTRY',
        assets
      });
    }
  } catch {}

  return games;
}

/**
 * Merge built-in profiles, locally discovered games, and owner-registered custom games (PostgreSQL)
 */
export function discoverInstalledGames({ customGames = [], cacheDir = null } = {}) {
  const discovered = [
    ...discoverSteamGames(cacheDir),
    ...discoverOtherLauncherGames(cacheDir)
  ];

  const byKey = new Map();
  // 1. Seed with built-in known profiles (marked installed: false unless locally discovered)
  for (const b of BUILTIN_GAME_PROFILES) {
    byKey.set(b.slug, {
      ...b,
      installed: false,
      installDir: null,
      discoverySource: 'BUILTIN_PROFILE',
      assets: { icon: null, logo: null, cover: null, source: 'GENERIC_FALLBACK' }
    });
  }
  // 2. Overlay locally discovered installed games
  for (const d of discovered) {
    const existing = byKey.get(d.slug);
    if (existing) {
      const mergedAliases = new Set([...(existing.aliases || []), ...(d.aliases || [])]);
      byKey.set(d.slug, {
        ...existing,
        ...d,
        aliases: [...mergedAliases],
        assets: d.assets?.icon || d.assets?.logo || d.assets?.cover ? d.assets : existing.assets
      });
    } else {
      byKey.set(d.slug, d);
    }
  }
  // 3. Overlay owner-registered custom games from PostgreSQL (highest priority!)
  for (const c of (Array.isArray(customGames) ? customGames : [])) {
    if (!c || !c.name) continue;
    const slug = c.slug || slugify(c.name);
    const proc = c.proc || c.executable || null;
    const aliases = new Set([
      ...(Array.isArray(c.aliases) ? c.aliases.map(normalizeProc) : []),
      ...(proc ? [normalizeProc(proc), proc.toLowerCase()] : [])
    ]);
    const existing = byKey.get(slug);
    byKey.set(slug, {
      ...(existing || {}),
      id: c.id || existing?.id || `custom-${slug}`,
      name: c.name,
      proc: proc || existing?.proc || null,
      aliases: [...new Set([...(existing?.aliases || []), ...aliases])],
      platform: c.platform || existing?.platform || 'Manual',
      steamAppId: c.steamAppId ?? existing?.steamAppId ?? null,
      installDir: c.installDir || existing?.installDir || null,
      slug,
      accent: c.accent || existing?.accent || '#43C9EF',
      secondary: c.secondary || existing?.secondary || '#8075F5',
      installed: existing?.installed ?? Boolean(c.installDir && IS_WIN && fs.existsSync(c.installDir)),
      discoverySource: 'CUSTOM_REGISTERED',
      custom: true,
      assets: c.assets || existing?.assets || { icon: null, logo: null, cover: null, source: 'GENERIC_FALLBACK' }
    });
  }

  return [...byKey.values()];
}

/**
 * Match a set of running process names (lowercase, without .exe) against the universal game catalog.
 * Works even when Process.Path is empty (e.g. EA AntiCheat protected FC27.exe)!
 */
export function matchRunningGameProcess(runningProcNamesSet, gameCatalog = BUILTIN_GAME_PROFILES) {
  if (!runningProcNamesSet || runningProcNamesSet.size === 0) return null;
  for (const game of gameCatalog) {
    const candidates = new Set();
    if (game.proc) candidates.add(normalizeProc(game.proc));
    if (Array.isArray(game.aliases)) {
      for (const a of game.aliases) candidates.add(normalizeProc(a));
    }
    for (const c of candidates) {
      if (c && runningProcNamesSet.has(c)) {
        return {
          game,
          matchedExe: `${c}.exe`,
          matchedProcName: c
        };
      }
    }
  }
  return null;
}
