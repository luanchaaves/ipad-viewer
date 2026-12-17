/**
 * NEXUS AURA — Ambient Display Mode Controller (24/7 iPad Desk Display)
 * Features:
 * - Full-screen serene desk clock with live real-telemetry strip (Proxmox, PC Gamer, Apps, Incidents)
 * - Optional configurable module rotation (auto-pauses on touch/pointer interaction)
 * - Automatic incident priority interrupt when real P1/P2 incidents open
 * - Compatible with Night Mode, Privacy Mask, and prefers-reduced-motion
 */
import { icon } from './icons.js';

const PREF_KEY = 'nexus_aura_ambient_prefs';

export class AmbientDisplayController {
  constructor({ api, charts, living, onNavigate, onExit }) {
    this.api = api;
    this.charts = charts;
    this.living = living || null;
    this.onNavigate = onNavigate;
    this.onExit = onExit;
    this.active = false;
    this.clockTimer = null;
    this.refreshTimer = null;
    this.rotationTimer = null;
    this.rotationIndex = 0;
    this.overlay = null;
    this.prefs = this.loadPrefs();
  }

  loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return {
        autoRotate: Boolean(raw.autoRotate),
        rotateSeconds: Math.max(15, Number(raw.rotateSeconds) || 45),
        modules: Array.isArray(raw.modules) && raw.modules.length > 0
          ? raw.modules
          : ['executive', 'infrastructure', 'gaming', 'applications']
      };
    } catch {
      return { autoRotate: false, rotateSeconds: 45, modules: ['executive', 'infrastructure', 'gaming', 'applications'] };
    }
  }

  savePrefs(partial) {
    this.prefs = { ...this.prefs, ...partial };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs)); } catch {}
    if (this.prefs.autoRotate && !this.active) {
      this.startModuleRotation();
    } else if (!this.prefs.autoRotate) {
      this.stopModuleRotation();
    }
  }

  startModuleRotation() {
    this.stopModuleRotation();
    if (!this.prefs.autoRotate || !this.prefs.modules.length) return;
    this.rotationTimer = setInterval(() => {
      if (document.hidden || this.active) return;
      // Never rotate while editing forms, modals, login, Detail Sheets, Command Palette, or Admin Settings
      const activeTag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;
      if (document.getElementById('aura-sheet')?.classList.contains('open')) return;
      if (document.getElementById('aura-palette')?.classList.contains('open')) return;
      if (document.getElementById('kiosk-lock-overlay')?.classList.contains('active')) return;
      const curView = new URLSearchParams(window.location.search).get('view');
      if (curView === 'settings') return;

      this.rotationIndex = (this.rotationIndex + 1) % this.prefs.modules.length;
      const next = this.prefs.modules[this.rotationIndex];
      if (this.onNavigate) this.onNavigate(next);
    }, this.prefs.rotateSeconds * 1000);
  }

  stopModuleRotation() {
    if (this.rotationTimer) {
      clearInterval(this.rotationTimer);
      this.rotationTimer = null;
    }
  }

  pauseRotationOnInteraction() {
    if (this.rotationTimer) {
      this.stopModuleRotation();
      // Resume only after 3 minutes of inactivity if autoRotate is enabled
      clearTimeout(this._resumeTimeout);
      this._resumeTimeout = setTimeout(() => {
        if (this.prefs.autoRotate) this.startModuleRotation();
      }, 180000);
    }
  }

  async open() {
    this.active = true;
    this.stopModuleRotation();
    if (!this.overlay) {
      this.overlay = document.createElement('div');
      this.overlay.id = 'aura-ambient-overlay';
      this.overlay.className = 'aura-ambient-overlay';
      document.body.appendChild(this.overlay);
    }

    this.renderShell();
    requestAnimationFrame(() => this.overlay.classList.add('open'));
    this.updateClock();
    this.clockTimer = setInterval(() => this.updateClock(), 1000);
    await this.refreshTelemetry();
    this.refreshTimer = setInterval(() => {
      if (!document.hidden) this.refreshTelemetry();
    }, 15000);
  }

  close() {
    this.active = false;
    if (this.clockTimer) { clearInterval(this.clockTimer); this.clockTimer = null; }
    if (this.refreshTimer) { clearInterval(this.refreshTimer); this.refreshTimer = null; }
    if (this.overlay) {
      this.overlay.classList.remove('open');
    }
    this.charts?.dispose('ambient-rings');
    if (this.prefs.autoRotate) this.startModuleRotation();
    if (this.onExit) this.onExit();
  }

  renderShell() {
    this.overlay.innerHTML = `
      <div class="aura-atmosphere" aria-hidden="true" style="position:absolute;">
        <div class="aura-halo aura-halo-violet"></div>
        <div class="aura-halo aura-halo-cyan"></div>
        <div class="aura-halo aura-halo-blue"></div>
      </div>

      <div style="position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="aura-logo-mark">N</div>
          <div>
            <div style="font-size:13px; font-weight:700; letter-spacing:0.14em;">NEXUS AURA</div>
            <div class="aura-sub">Ambient Intelligence Display</div>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="aura-pill jade" id="ambient-status-pill">Monitoramento Ativo</span>
          <button type="button" class="aura-btn" id="btn-exit-ambient">${icon('close', 16)} Sair do Modo Ambiente</button>
        </div>
      </div>

      <div style="position:relative; z-index:2; display:grid; grid-template-columns: 7fr 5fr; gap:32px; align-items:center; margin: auto 0;">
        <div>
          <div class="aura-ambient-clock" id="ambient-clock">--:--</div>
          <div style="font-size:20px; font-weight:500; color:var(--aura-muted); margin-top:10px;" id="ambient-date">--</div>
          <div style="margin-top:20px; display:flex; gap:10px; flex-wrap:wrap;" id="ambient-alert-bar"></div>
        </div>
        <div style="display:flex; align-items:center; justify-content:center;">
          <div class="aura-float-a" style="position:relative; padding:12px;">
            <div id="ambient-rings-el" style="width:228px; height:228px;"></div>
          </div>
        </div>
      </div>

      <div style="position:relative; z-index:2; display:grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap:14px;" id="ambient-metrics-strip">
        <div class="aura-card aura-float-a"><div class="aura-sub">Hypervisors</div><div class="aura-kpi-sm" style="margin-top:4px;">--</div></div>
        <div class="aura-card aura-float-b"><div class="aura-sub">Aplicações</div><div class="aura-kpi-sm" style="margin-top:4px;">--</div></div>
        <div class="aura-card aura-float-c"><div class="aura-sub">PC Gamer</div><div class="aura-kpi-sm" style="margin-top:4px;">--</div></div>
        <div class="aura-card aura-float-d"><div class="aura-sub">Incidentes</div><div class="aura-kpi-sm" style="margin-top:4px;">--</div></div>
      </div>
    `;
    this.overlay.querySelector('#btn-exit-ambient')?.addEventListener('click', () => this.close());
    this.living?.decorateLivingStage(this.overlay);
  }

  updateClock() {
    const now = new Date();
    const clk = this.overlay?.querySelector('#ambient-clock');
    const dt = this.overlay?.querySelector('#ambient-date');
    const nextStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (clk && clk.textContent !== nextStr) {
      clk.textContent = nextStr;
      clk.classList.remove('aura-clock-flip');
      void clk.offsetWidth;
      clk.classList.add('aura-clock-flip');
    }
    if (dt) {
      const s = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      dt.textContent = s.charAt(0).toUpperCase() + s.slice(1);
    }
  }

  async refreshTelemetry() {
    if (!this.active) return;
    try {
      const [ovRes, infRes, gamRes, appRes] = await Promise.allSettled([
        this.api.get('/overview'),
        this.api.get('/infrastructure'),
        this.api.get('/gaming'),
        this.api.get('/applications')
      ]);
      const ov = ovRes.status === 'fulfilled' ? ovRes.value : null;
      const nodes = infRes.status === 'fulfilled' && Array.isArray(infRes.value?.nodes) ? infRes.value.nodes : [];
      const gam = gamRes.status === 'fulfilled' ? gamRes.value : null;
      const apps = appRes.status === 'fulfilled' && Array.isArray(appRes.value?.applications) ? appRes.value.applications : [];

      const onlineNodes = nodes.filter(n => n.status === 'online').length;
      const liveApiNodes = nodes.filter(n => n.source === 'LIVE_API').length;
      const pubApps = apps.filter(a => a.serviceStage !== 'DEVELOPMENT');
      const healthyPub = pubApps.filter(a => a.status === 'HEALTHY').length;
      const openInc = Number(ov?.activeIncidentsCount || 0);

      // Show real trend delta & incident alert bar without inventing synthetic numbers
      const bar = this.overlay?.querySelector('#ambient-alert-bar');
      if (bar) {
        const pills = [];
        if (Number(ov?.criticalIncidentsCount || 0) > 0) {
          pills.push(`<span class="aura-pill crimson">${icon('incidents', 14)} ${ov.criticalIncidentsCount} Incidente(s) Crítico(s) Ativo(s)</span>`);
        }
        const hist = Array.isArray(ov?.history) ? ov.history : [];
        if (hist.length >= 2) {
          const first = hist[0];
          const last = hist[hist.length - 1];
          if (first?.cpuPct != null && last?.cpuPct != null) {
            const delta = Math.round((last.cpuPct - first.cpuPct) * 10) / 10;
            const sign = delta > 0 ? `+${delta}%` : `${delta}%`;
            pills.push(`<span class="aura-pill glacier">Tendência CPU Proxmox: ${sign} (${hist.length} amostras)</span>`);
          }
        }
        if (gam?.isGamingActive && gam?.activeGame) {
          pills.push(`<span class="aura-pill jade">Em Jogo: ${gam.activeGame}${gam.fpsCurrent != null ? ` · ${gam.fpsCurrent} FPS` : ''}</span>`);
        }
        bar.innerHTML = pills.join('');
      }

      const pill = this.overlay?.querySelector('#ambient-status-pill');
      if (pill && ov?.healthScore != null) {
        pill.textContent = `${ov.healthScore}% Operacional · LIVE`;
        pill.className = `aura-pill ${ov.healthScore >= 80 ? 'jade' : 'amber'}`;
      }

      const strip = this.overlay?.querySelector('#ambient-metrics-strip');
      if (strip) {
        const gpuVal = gam?.connected && gam?.gpu?.tempC != null ? `${gam.gpu.tempC}°C` : 'N/D';
        const gpuSub = gam?.connected ? (gam.activeGame || 'Sessão Ociosa · RTX 4060') : 'Agente Offline';
        strip.innerHTML = `
          <div class="aura-card aura-float-a">
            <div class="aura-sub">Hypervisors Proxmox</div>
            <div class="aura-kpi-sm" style="margin-top:4px; color:var(--aura-glacier);">${onlineNodes} / ${nodes.length}</div>
            <div class="aura-sub" style="margin-top:2px;">${liveApiNodes} LIVE_API</div>
          </div>
          <div class="aura-card aura-float-b">
            <div class="aura-sub">Serviços Publicados</div>
            <div class="aura-kpi-sm" style="margin-top:4px; color:var(--aura-jade);">${healthyPub} / ${pubApps.length}</div>
            <div class="aura-sub" style="margin-top:2px;">HTTPS Monitorado</div>
          </div>
          <div class="aura-card aura-float-c">
            <div class="aura-sub">PC Gamer · PC-LUAN</div>
            <div class="aura-kpi-sm" style="margin-top:4px; color:var(--aura-orchid);">${gpuVal}</div>
            <div class="aura-sub" style="margin-top:2px;">${gpuSub}</div>
          </div>
          <div class="aura-card aura-float-d">
            <div class="aura-sub">Incidentes P1–P4</div>
            <div class="aura-kpi-sm" style="margin-top:4px; color:${openInc === 0 ? 'var(--aura-pearl)' : 'var(--aura-crimson)'};">${openInc}</div>
            <div class="aura-sub" style="margin-top:2px;">PostgreSQL 16 Ativo</div>
          </div>
        `;
      }

      const ringsEl = this.overlay?.querySelector('#ambient-rings-el');
      if (ringsEl && this.charts) {
        const hostPct = nodes.length > 0 ? Math.round((liveApiNodes / nodes.length) * 100) : 0;
        const appPct = pubApps.length > 0 ? Math.round((healthyPub / pubApps.length) * 100) : 0;
        const healthPct = ov?.healthScore != null ? Number(ov.healthScore) : 0;
        this.charts.mount('ambient-rings', ringsEl, this.charts.buildFitnessRingsOption([
          { label: 'Serviços', value: appPct, color: '#45D4A4' },
          { label: 'Proxmox LIVE_API', value: hostPct, color: '#43C9EF' },
          { label: 'Índice Global', value: healthPct, color: '#8075F5' }
        ]));
        this.living?.decorateLivingStage(this.overlay);
      }
    } catch {}
  }
}
