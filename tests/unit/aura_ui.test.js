import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const PWA_PUBLIC = path.join(ROOT, 'apps/web-pwa/public');
const PWA_SRC = path.join(ROOT, 'apps/web-pwa/src');

test('NEXUS AURA — Self-hosted Apache ECharts & Plus Jakarta Sans / JetBrains Mono assets present (zero external CDNs)', () => {
  const requiredAssets = [
    'vendor/echarts/echarts.min.js',
    'vendor/fonts/plus-jakarta-sans-latin-400-normal.woff2',
    'vendor/fonts/plus-jakarta-sans-latin-500-normal.woff2',
    'vendor/fonts/plus-jakarta-sans-latin-600-normal.woff2',
    'vendor/fonts/plus-jakarta-sans-latin-700-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-400-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-600-normal.woff2'
  ];
  for (const rel of requiredAssets) {
    const full = path.join(PWA_PUBLIC, rel);
    assert.ok(fs.existsSync(full), `Missing local self-hosted asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 1000, `Asset unexpectedly empty: ${rel}`);
  }

  const html = fs.readFileSync(path.join(PWA_SRC, 'index.html'), 'utf8');
  assert.equal(html.includes('https://'), false, 'index.html must not load external CDN scripts or fonts');
  assert.ok(html.includes('/vendor/echarts/echarts.min.js'), 'index.html must load local ECharts');
  assert.ok(html.includes('/css/aura.css'), 'index.html must load NEXUS AURA Design System stylesheet');
});

test('NEXUS AURA — Official Design System palette tokens, tabular numerals, reduced-motion & performance profiles', () => {
  const css = fs.readFileSync(path.join(PWA_SRC, 'css/aura.css'), 'utf8');
  for (const token of ['#090C16', '#151B2D', '#8075F5', '#43C9EF', '#E87FC2', '#45D4A4', '#F4B86A', '#F4F6FF']) {
    assert.ok(css.includes(token), `aura.css missing official NEXUS AURA color token ${token}`);
  }
  assert.ok(css.includes('tabular-nums'), 'aura.css must enforce tabular numerals for live metrics');
  assert.ok(css.includes('prefers-reduced-motion'), 'aura.css must respect prefers-reduced-motion');
  assert.ok(css.includes('data-perf="eco"'), 'aura.css must support ECO performance profile');
  assert.ok(css.includes('auraOrbitCW') && css.includes('auraOrbitCCW'), 'aura.css must define counter-rotating orbital keyframes');
  assert.ok(css.includes('auraGlideViolet') && css.includes('auraGlideCyan') && css.includes('auraGlideBlue'), 'aura.css must define violet/cyan/blue gliding halos');
  assert.ok(css.includes('auraFloatY'), 'aura.css must define desynchronized vertical floating keyframes');
  assert.ok(css.includes('@media (max-width: 900px)'), 'aura.css must include iPad Portrait 768x1024 breakpoint');
});

test('NEXUS AURA — Zero hardcoded demo PINs, zero localStorage tokens, all 16 modules & SW cache invalidation', async () => {
  const { AuraViews, MODULE_CATALOG } = await import('../../apps/web-pwa/src/js/aura/views.js');
  const expectedModules = [
    'executive', 'infrastructure', 'noc', 'gaming', 'applications', 'devops',
    'ai', 'bi', 'soc', 'workstation', 'streaming', 'deck',
    'automation', 'incidents', 'personal', 'studio', 'settings'
  ];
  for (const key of expectedModules) {
    assert.ok(AuraViews[key] && typeof AuraViews[key].render === 'function', `AuraViews missing module: ${key}`);
    assert.ok(MODULE_CATALOG.some(m => m.key === key), `MODULE_CATALOG missing module: ${key}`);
  }

  const sw = fs.readFileSync(path.join(PWA_PUBLIC, 'sw.js'), 'utf8');
  assert.match(sw, /nexus-aura-v\d+/, 'Service Worker cache must be bumped for NEXUS AURA');
  assert.ok(sw.includes('/js/aura/studio-integrations.js'), 'Service Worker must cache Integration Studio asset');
  assert.ok(sw.includes('/js/aura/living-engine.js'), 'Service Worker must cache Living Interface Engine asset');
  assert.ok(sw.includes('/api/') && sw.includes('/ca/'), 'Service Worker must never cache /api/ or /ca/');

  // Verify telemetry_tick updates views in place (never rebuilds DOM via navigate silent)
  const appJs = fs.readFileSync(path.join(PWA_SRC, 'js/app.js'), 'utf8');
  assert.ok(appJs.includes('refreshCurrentViewInPlace'), 'app.js must use refreshCurrentViewInPlace for telemetry_tick');
  assert.equal(appJs.includes('this.navigate(this.currentViewKey, { silent: true })'), false, 'telemetry_tick must NEVER call navigate()');
  assert.ok(appJs.includes('AbortController'), 'navigate() must use AbortController to prevent race conditions');

  // Verify updateInPlace exists on core live views & contract fixes hold
  for (const key of ['executive', 'infrastructure', 'noc', 'gaming', 'workstation']) {
    assert.equal(typeof AuraViews[key].updateInPlace, 'function', `AuraViews.${key} must implement updateInPlace()`);
  }
  const viewsJs = fs.readFileSync(path.join(PWA_SRC, 'js/aura/views.js'), 'utf8');
  assert.equal(viewsJs.includes("api.get('/bi')"), false, 'BI module must call /business, not /bi');
  assert.ok(viewsJs.includes("api.get('/business')"), 'BI module must call /business');
  assert.ok(viewsJs.includes('d.lastHeartbeatAt'), 'Workstation module must read lastHeartbeatAt');
  assert.ok(viewsJs.includes('sec?.runtimeSecurity'), 'SOC module must read runtimeSecurity');
  assert.ok(viewsJs.includes('s.obs'), 'Streaming module must read s.obs');

  // Verify Integration Studio preserves form draft in memory only (zero localStorage/sessionStorage calls)
  const studioJs = fs.readFileSync(path.join(PWA_SRC, 'js/aura/studio-integrations.js'), 'utf8');
  const studioExec = studioJs.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  assert.equal(studioExec.includes('localStorage'), false, 'Integration Studio must NEVER write secrets or drafts to localStorage');
  assert.equal(studioExec.includes('sessionStorage'), false, 'Integration Studio must NEVER write secrets or drafts to sessionStorage');
  assert.ok(studioJs.includes('captureDraftFromDom') && studioJs.includes('clearDraft'), 'Integration Studio must preserve draft during TLS discovery and clear on save/cancel/logout');
  assert.ok(studioJs.includes('nexus:session-ended'), 'Integration Studio must wipe in-memory secret on session end');

  const filesToScan = [
    path.join(PWA_SRC, 'index.html'),
    path.join(PWA_SRC, 'js/app.js'),
    path.join(PWA_SRC, 'js/kiosk.js'),
    path.join(PWA_SRC, 'js/aura/views.js'),
    path.join(PWA_SRC, 'js/aura/ambient.js'),
    path.join(PWA_SRC, 'js/aura/living-engine.js'),
    path.join(PWA_SRC, 'js/aura/studio-integrations.js')
  ];
  for (const f of filesToScan) {
    const content = fs.readFileSync(f, 'utf8');
    assert.equal(content.includes("'1337'"), false, `Hardcoded demo PIN 1337 prohibited in ${path.basename(f)}`);
  }
});
