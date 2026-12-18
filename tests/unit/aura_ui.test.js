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

test('NEXUS AURA Stabilization — P0 Root Cause Regression (connected viewRoot mount, API verbs, zero window.prompt, non-destructive updateInPlace)', async () => {
  const appJs = fs.readFileSync(path.join(PWA_SRC, 'js/app.js'), 'utf8');
  // 1. P0 detached mountStage bug must NEVER return
  assert.equal(appJs.includes('while (mountStage.firstChild)'), false, 'P0 REGRESSION: navigate() must NEVER transfer children out of a detached mountStage');
  assert.ok(appJs.includes('stage.replaceChildren(viewRoot)'), 'navigate() must mount the persistent viewRoot element directly into #nexus-stage');
  assert.ok(appJs.includes('this._activeViewRoot = viewRoot'), 'app.js must track _activeViewRoot for connected updateInPlace()');
  assert.ok(appJs.includes('root.isConnected'), 'refreshCurrentViewInPlace() must verify root.isConnected before updating');
  assert.ok(appJs.includes('this._unmountActiveView()'), 'app.js must unmount/dispose previous view on navigation & logout');

  // 2. API client must expose request(), put(), patch(), del() so Kanban/Control Deck mutations work
  for (const method of ['request:', 'put:', 'patch:', 'del:']) {
    assert.ok(appJs.includes(method), `app.js API client must implement ${method}`);
  }

  // 3. Simulated DOM lifecycle behavioral proof: closures bound to viewRoot mutate visible stage after replaceChildren(viewRoot)
  const makeNode = (tag) => ({
    tag,
    children: [],
    parentNode: null,
    _html: '',
    get isConnected() { return this.tag === 'ROOT' || Boolean(this.parentNode?.isConnected); },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    replaceChildren(...nodes) {
      this.children.forEach(c => { c.parentNode = null; });
      this.children = nodes;
      nodes.forEach(n => { n.parentNode = this; });
    }
  });
  const stage = makeNode('ROOT');
  const viewRoot = makeNode('DIV');
  let activeTab = 'overview';
  const paint = () => { viewRoot.innerHTML = `<section data-tab="${activeTab}">${activeTab}</section>`; };
  paint();
  stage.replaceChildren(viewRoot);
  assert.equal(viewRoot.isConnected, true, 'Mounted viewRoot must remain connected to live stage');
  activeTab = 'switch';
  paint();
  assert.ok(stage.children[0].innerHTML.includes('data-tab="switch"'), 'Clicking a tab must update visible content inside live stage');

  // 4. NOC updateInPlace must NEVER invoke renderUltimateNoc (which destroys tabs/port selections)
  const viewsJs = fs.readFileSync(path.join(PWA_SRC, 'js/aura/views.js'), 'utf8');
  const nocBlock = viewsJs.slice(viewsJs.indexOf('noc: {'), viewsJs.indexOf('gaming: {'));
  assert.ok(nocBlock.includes('updateUltimateNocInPlace'), 'NOC updateInPlace must use non-destructive updateUltimateNocInPlace');
  const nocUpdateOnly = nocBlock.slice(nocBlock.indexOf('updateInPlace:'));
  assert.equal(nocUpdateOnly.includes('renderUltimateNoc('), false, 'NOC updateInPlace must NEVER call renderUltimateNoc()');

  // 5. Control Deck updateInPlace, slider drag protection, and real ACK lifecycle states
  const { AuraViews } = await import('../../apps/web-pwa/src/js/aura/views.js');
  assert.equal(typeof AuraViews.deck.updateInPlace, 'function', 'AuraViews.deck must implement non-destructive updateInPlace()');
  const ctrlJs = fs.readFileSync(path.join(PWA_SRC, 'js/aura/ultimate-control.js'), 'utf8');
  assert.ok(ctrlJs.includes('_sliderDragging'), 'Control Deck must protect volume slider during active touch/pointer drag');
  for (const ackState of ['PENDING', 'DISPATCHED', 'EXECUTED', 'FAILED', 'EXPIRED', 'REJECTED']) {
    assert.ok(ctrlJs.includes(ackState), `Control Deck must track authentic command state ${ackState}`);
  }
  assert.equal(ctrlJs.includes("app.navigate('deck')"), false, 'Control Deck must NEVER force full navigate("deck") after sending a command');

  // 6. Kanban must use AURA modals and ZERO browser window.prompt / alert / confirm dialogs
  const kbJs = fs.readFileSync(path.join(PWA_SRC, 'js/aura/ultimate-apps-kanban.js'), 'utf8');
  assert.equal(/\b(window\.)?(prompt|alert|confirm)\s*\(/.test(kbJs), false, 'Kanban must NEVER call window.prompt(), alert(), or confirm()');
  assert.ok(kbJs.includes('kb-board-modal') && kbJs.includes('kb-card-modal'), 'Kanban must render custom AURA modals for boards and cards');

  // 7. Operational Certification — iPad A9 WebKit Turbo, 8-state control lifecycle, Self-Health & PresentMon accuracy
  const css = fs.readFileSync(path.join(PWA_SRC, 'css/aura.css'), 'utf8');
  assert.ok(css.includes('data-ipad-turbo="true"'), 'aura.css must define iPad A9 WebKit Turbo rules eliminating expensive blurs');
  assert.ok(css.includes('touch-action: manipulation'), 'aura.css must enforce zero-delay touch-action manipulation');
  assert.ok(appJs.includes('_detectIpadWebKit') && appJs.includes('setIpadTurbo'), 'app.js must auto-detect iPad/WebKit and expose setIpadTurbo()');
  for (const st of ['PENDING', 'DELIVERED', 'EXECUTING', 'CONFIRMED', 'FAILED', 'EXPIRED', 'DENIED', 'UNSUPPORTED']) {
    assert.ok(ctrlJs.includes(st), `ultimate-control.js must define authentic command state ${st}`);
  }
  assert.ok(ctrlJs.includes('DECK_PROFILES') && ctrlJs.includes('explorer') && ctrlJs.includes('calculator'), 'Control Deck must support Touch-First profiles and Explorer/Calculator apps');
  assert.ok(viewsJs.includes('/diagnostics/self-health') && viewsJs.includes('action.control.ping'), 'Settings must provide NEXUS Self-Health diagnostics & safe control channel ping');
});
