/**
 * NEXUS AURA — Complete 16-Module Signature Edition View Suite
 * Cohesive Obsidian/Midnight/Iris/Glacier/Orchid/Jade/Amber/Pearl Design System.
 * Zero emojis, zero synthetic data in PRODUCTION, full real interactivity & Slide-Over Detail Sheets.
 */
import { icon } from './icons.js';
import { PALETTE } from './charts.js';
import { LivingInterfaceEngine } from './living-engine.js';
import { renderIntegrationStudio } from './studio-integrations.js';
import { renderUltimateNoc, updateUltimateNocInPlace } from './ultimate-noc.js';
import { renderUltimateControlDeck, updateUltimateControlInPlace } from './ultimate-control.js';
import { renderUltimateAiOffice } from './ultimate-ai-office.js';
import { renderApplicationDetail, renderPersonalKanban, appBrandBadge } from './ultimate-apps-kanban.js';

function gameLogoBadge(name, accent = '#43C9EF', secondary = '#8075F5', size = 44) {
  const n = String(name || '').toLowerCase();
  let code = 'GM';
  let shape = `<polygon points="18,6 30,13 30,27 18,34 6,27 6,13" fill="none" stroke="${esc(accent)}" stroke-width="2.2"/><circle cx="18" cy="20" r="4" fill="${esc(accent)}"/>`;
  if (n.includes('counter-strike') || n.includes('cs2')) {
    code = 'CS2';
    shape = `<circle cx="18" cy="18" r="12" fill="none" stroke="${esc(accent)}" stroke-width="2.2"/><path d="M18 3v6M18 27v6M3 18h6M27 18h6" stroke="${esc(accent)}" stroke-width="2.2" stroke-linecap="round"/><circle cx="18" cy="18" r="3" fill="${esc(secondary)}"/>`;
  } else if (n.includes('cyberpunk')) {
    code = 'CP77';
    shape = `<path d="M7 11l11-4 11 4v11l-11 7-11-7z" fill="none" stroke="${esc(accent)}" stroke-width="2.2"/><path d="M12 18h12M15 23h6" stroke="${esc(secondary)}" stroke-width="2.2" stroke-linecap="round"/>`;
  } else if (n.includes('forza')) {
    code = 'FH5';
    shape = `<path d="M7 25c2-7 8-12 15-12h7l-5 12H7z" fill="none" stroke="${esc(accent)}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="13" cy="25" r="2.2" fill="${esc(secondary)}"/><circle cx="24" cy="25" r="2.2" fill="${esc(secondary)}"/>`;
  } else if (n.includes('elden')) {
    code = 'ER';
    shape = `<circle cx="18" cy="18" r="10" fill="none" stroke="${esc(accent)}" stroke-width="2"/><circle cx="14" cy="20" r="5" fill="none" stroke="${esc(secondary)}" stroke-width="1.6"/><circle cx="22" cy="20" r="5" fill="none" stroke="${esc(secondary)}" stroke-width="1.6"/>`;
  } else if (n.includes('gta') || n.includes('grand theft')) {
    code = 'GTA';
    shape = `<rect x="7" y="9" width="22" height="18" rx="4" fill="none" stroke="${esc(accent)}" stroke-width="2.2"/><path d="M12 18h12M18 12v12" stroke="${esc(secondary)}" stroke-width="2" stroke-linecap="round"/>`;
  } else if (n.includes('valorant')) {
    code = 'VAL';
    shape = `<path d="M8 10l9 16h-4L6 14v-4h2zm20 0v4l-5 8h-4l7-12h2z" fill="${esc(accent)}"/>`;
  } else if (n.includes('apex')) {
    code = 'APX';
    shape = `<path d="M18 6l12 22h-6l-6-11-6 11H6L18 6z" fill="none" stroke="${esc(accent)}" stroke-width="2.2" stroke-linejoin="round"/>`;
  } else if (n.includes('league')) {
    code = 'LOL';
    shape = `<path d="M13 8v19h12v-4h-8V8h-4z" fill="${esc(accent)}"/>`;
  } else {
    code = String(name || 'PC').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PC';
  }
  return `
    <div style="width:${size}px; height:${size}px; border-radius:12px; flex-shrink:0; display:flex; flex-direction:column; align-items:center; justify-content:center; background:linear-gradient(135deg, ${esc(accent)}26, ${esc(secondary)}20); border:1px solid ${esc(accent)}55; box-shadow:0 6px 18px rgba(0,0,0,0.28);" title="${esc(name || 'Workstation')}">
      <svg width="${Math.round(size * 0.62)}" height="${Math.round(size * 0.62)}" viewBox="0 0 36 36" aria-hidden="true">${shape}</svg>
      ${size >= 40 ? `<span style="font-size:8.5px; font-weight:800; letter-spacing:0.06em; color:${esc(accent)}; margin-top:-2px;">${esc(code)}</span>` : ''}
    </div>
  `;
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function fmtGb(bytes) {
  if (bytes == null || !Number.isFinite(Number(bytes))) return 'N/D';
  return `${(Number(bytes) / (1024 ** 3)).toFixed(1)} GB`;
}

function fmtPct(val) {
  if (val == null || !Number.isFinite(Number(val))) return 'N/D';
  const n = Number(val);
  const pct = n <= 1 && n >= 0 ? n * 100 : n;
  return `${Math.round(pct * 10) / 10}%`;
}

function fmtUptime(sec) {
  if (sec == null || !Number.isFinite(Number(sec))) return 'N/D';
  const s = Number(sec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtTime(iso) {
  if (!iso) return 'N/D';
  try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  catch { return 'N/D'; }
}

function greetingPt() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Bom dia, Luan';
  if (h >= 12 && h < 18) return 'Boa tarde, Luan';
  return 'Boa noite, Luan';
}

function datePt() {
  const s = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function sourcePill(src) {
  const s = src || 'UNAVAILABLE';
  const cls = s === 'LIVE_API' || s === 'LIVE_AGENT' ? 'jade'
    : s === 'LIVE_PROBE' ? 'amber'
    : s === 'DEMO' ? 'iris'
    : 'muted';
  return `<span class="aura-pill ${cls}">${esc(s)}</span>`;
}

export const MODULE_CATALOG = [
  { key: 'executive',      label: 'Overview',        icon: 'overview',    dock: true },
  { key: 'infrastructure', label: 'Infraestrutura',  icon: 'server',      dock: true },
  { key: 'noc',            label: 'Rede UniFi',      icon: 'network',     dock: true },
  { key: 'gaming',         label: 'Cockpit Gamer',   icon: 'gaming',      dock: true },
  { key: 'applications',   label: 'Aplicações',      icon: 'apps',        dock: true },
  { key: 'devops',         label: 'DevOps',          icon: 'devops',      dock: false },
  { key: 'incidents',      label: 'Incidentes',      icon: 'incidents',   dock: false },
  { key: 'soc',            label: 'Segurança SOC',   icon: 'shield',      dock: false },
  { key: 'workstation',    label: 'Workstation',     icon: 'workstation', dock: false },
  { key: 'ai',             label: 'Agentes IA',      icon: 'ai',          dock: false },
  { key: 'bi',             label: 'BI Executivo',    icon: 'bi',          dock: false },
  { key: 'streaming',      label: 'Streaming OBS',   icon: 'streaming',   dock: false },
  { key: 'deck',           label: 'Stream Deck',     icon: 'deck',        dock: false },
  { key: 'automation',     label: 'Automações',      icon: 'automation',  dock: false },
  { key: 'personal',       label: 'Pessoal',         icon: 'personal',    dock: false },
  { key: 'studio',         label: 'Estúdio',         icon: 'studio',      dock: false },
  { key: 'settings',       label: 'Configurações',   icon: 'settings',    dock: false }
];

function openHostDetailSheet(app, node) {
  const src = node.source || 'UNAVAILABLE';
  const cpuStr = fmtPct(node.cpu);
  const ramPct = (node.mem != null && node.maxmem) ? Math.round((node.mem / node.maxmem) * 1000) / 10 : null;
  const swapStr = node.swap?.total ? `${Math.round((node.swap.used || 0) / (1024 ** 2))} MB / ${fmtGb(node.swap.total)}` : 'N/D';
  const workloads = Array.isArray(node.workloads) ? node.workloads : [];
  const pools = Array.isArray(node.storage?.pools) ? node.storage.pools : [];

  app.openSheet({
    title: `Proxmox · ${node.node || node.alias}`,
    subtitle: `${node.alias && node.alias !== node.node ? `Alias ${node.alias} · ` : ''}${node.pveVersion || node.role || 'Hypervisor'}`,
    badgeHtml: sourcePill(src),
    bodyHtml: `
      <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:10px;">
        <div class="aura-card" style="padding:14px;"><div class="aura-sub">CPU</div><div class="aura-kpi-sm" style="color:var(--aura-glacier);margin-top:4px;">${esc(cpuStr)}</div><div class="aura-sub">${node.maxcpu ? `${node.maxcpu} vCPUs` : 'N/D'}</div></div>
        <div class="aura-card" style="padding:14px;"><div class="aura-sub">Memória RAM</div><div class="aura-kpi-sm" style="color:var(--aura-iris);margin-top:4px;">${ramPct != null ? `${ramPct}%` : 'N/D'}</div><div class="aura-sub">${fmtGb(node.mem)} / ${fmtGb(node.maxmem)}</div></div>
        <div class="aura-card" style="padding:14px;"><div class="aura-sub">Swap</div><div class="aura-kpi-sm" style="font-size:16px;margin-top:4px;">${esc(swapStr)}</div></div>
        <div class="aura-card" style="padding:14px;"><div class="aura-sub">Uptime & Latência</div><div class="aura-kpi-sm" style="font-size:16px;margin-top:4px;">${esc(fmtUptime(node.uptime))}</div><div class="aura-sub">${node.latencyMs != null ? `${node.latencyMs} ms` : 'N/D'}</div></div>
      </div>

      <div>
        <div class="aura-card-title" style="margin-bottom:8px;">${icon('server', 15)} Workloads Ativos (${workloads.length})</div>
        <div class="aura-list">
          ${workloads.length > 0 ? workloads.map(w => `
            <div class="aura-list-row">
              <div>
                <div style="font-weight:600; font-size:13px;">${esc(w.name)}</div>
                <div class="aura-sub aura-mono">${esc((w.type || '').toUpperCase())} ${esc(w.vmid)} · ${fmtGb(w.mem)}</div>
              </div>
              <span class="aura-pill ${w.status === 'running' ? 'jade' : 'amber'}">${esc((w.status || 'N/D').toUpperCase())}</span>
            </div>
          `).join('') : `<div class="aura-sub">${src === 'LIVE_API' ? 'Nenhum workload reportado neste host.' : 'Credencial PVEAuditor pendente para listar VMs/LXCs via API.'}</div>`}
        </div>
      </div>

      ${pools.length > 0 ? `
        <div>
          <div class="aura-card-title" style="margin-bottom:8px;">${icon('apps', 15)} Armazenamento (${pools.length})</div>
          <div class="aura-list">
            ${pools.map(p => {
              const pct = (p.usedBytes != null && p.totalBytes) ? Math.round((p.usedBytes / p.totalBytes) * 100) : null;
              return `
                <div class="aura-list-row" style="flex-direction:column; align-items:stretch; gap:6px;">
                  <div style="display:flex; justify-content:space-between;">
                    <span style="font-weight:600;">${esc(p.storage)} <span class="aura-sub">(${esc(p.type)})</span></span>
                    <span class="aura-mono" style="font-size:12px;">${fmtGb(p.usedBytes)} / ${fmtGb(p.totalBytes)}</span>
                  </div>
                  <div class="aura-bar-track"><div class="aura-bar-fill" style="width:${pct ?? 0}%; background:var(--aura-glacier);"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <div class="aura-sub" style="margin-top:auto;">Última coleta: ${esc(node.updatedAt ? new Date(node.updatedAt).toLocaleString('pt-BR') : 'N/D')} · Auth: ${esc(node.authStatus || 'N/D')}</div>
    `
  });
}

export const AuraViews = {
  // ==========================================================================
  // 1. EXECUTIVE OVERVIEW — Asymmetric Editorial Bento (1024x768 First)
  // ==========================================================================
  executive: {
    title: 'Executive Overview',
    render: async (stage, { api, charts, app }) => {
      const [ovRes, infRes, appRes, netRes, gamRes, incRes, secRes] = await Promise.allSettled([
        api.get('/overview'),
        api.get('/infrastructure'),
        api.get('/applications'),
        api.get('/network'),
        api.get('/gaming'),
        api.get('/incidents'),
        api.get('/security')
      ]);

      const ov = ovRes.status === 'fulfilled' && ovRes.value ? ovRes.value : {};
      const nodes = infRes.status === 'fulfilled' && Array.isArray(infRes.value?.nodes) ? infRes.value.nodes : [];
      const apps = appRes.status === 'fulfilled' && Array.isArray(appRes.value?.applications) ? appRes.value.applications : [];
      const net = netRes.status === 'fulfilled' && netRes.value ? netRes.value : {};
      const gam = gamRes.status === 'fulfilled' && gamRes.value ? gamRes.value : {};
      const inc = incRes.status === 'fulfilled' && incRes.value ? incRes.value : { incidents: [], stats: {} };
      const sec = secRes.status === 'fulfilled' && secRes.value ? secRes.value : {};

      const onlineNodes = nodes.filter(n => n.status === 'online');
      const liveApiNodes = nodes.filter(n => n.source === 'LIVE_API');
      const pubApps = apps.filter(a => a.serviceStage !== 'DEVELOPMENT');
      const healthyPub = pubApps.filter(a => a.status === 'HEALTHY');
      const openInc = Number(ov.activeIncidentsCount ?? (inc.incidents || []).filter(i => i.status !== 'RESOLVED').length);
      const healthVal = ov.healthScore != null ? Number(ov.healthScore) : null;
      const avgAppLat = healthyPub.length > 0
        ? Math.round(healthyPub.reduce((s, a) => s + (a.latencyMs || 0), 0) / healthyPub.length)
        : null;

      const history = Array.isArray(ov.history) ? ov.history : [];
      const netSrc = net.telemetrySource || net.metrics?.source || 'UNAVAILABLE';
      const gpuTemp = gam.connected && gam.gpu?.tempC != null ? `${gam.gpu.tempC}°C` : 'N/D';
      const gpuLoad = gam.connected && gam.gpu?.usagePct != null ? gam.gpu.usagePct : null;
      const cpuLoad = gam.connected && gam.cpu?.usagePct != null ? gam.cpu.usagePct : null;
      const auditEvents = Array.isArray(sec.recentAuditLogs) ? sec.recentAuditLogs.slice(0, 4) : [];

      const now = new Date();
      const clockStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const selectedRange = Number(app.viewState?.execRange) || 15;

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <!-- HERO BAND: Greeting + Single Desk Clock + Apple Fitness Concentric Rings -->
          <div class="aura-card hero-accent span-12" id="exec-hero-card" style="padding:14px 20px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap;">
              <div style="min-width:220px;">
                <div class="aura-hero-greeting" style="font-size:24px;">${greetingPt()}</div>
                <div class="aura-sub" id="exec-hero-sub" style="margin-top:3px;">${datePt()} · ${liveApiNodes.length}/${nodes.length} Proxmox LIVE_API · PostgreSQL 16</div>
              </div>

              <div style="display:flex; align-items:center; gap:18px; margin-left:auto;">
                <div style="text-align:right;">
                  <div class="aura-hero-clock" id="aura-hero-clock" style="font-size:40px;">${clockStr}</div>
                  <div style="margin-top:5px; display:flex; justify-content:flex-end; gap:8px;">
                    <span class="aura-pill ${healthVal != null && healthVal >= 80 ? 'jade' : 'amber'}" id="exec-health-pill">${healthVal != null ? `${healthVal}% Operacional` : 'Coleta Ativa'}</span>
                  </div>
                </div>
                <div id="exec-fitness-rings" style="width:82px; height:82px; flex-shrink:0;" title="Anéis: Serviços, Proxmox LIVE_API, Saúde Global"></div>
              </div>
            </div>
          </div>

          <!-- PROTAGONIST LEFT (7 cols): Interactive ECharts Compute & Latency Area Chart -->
          <div class="aura-card elevated span-7" style="min-height:228px;">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('activity', 16)} Telemetria Consolidada · Proxmox & Apps</span>
              <div class="aura-segmented" id="exec-range-seg">
                <button type="button" class="aura-seg-btn ${selectedRange === 15 ? 'active' : ''}" data-points="15">15m</button>
                <button type="button" class="aura-seg-btn ${selectedRange === 30 ? 'active' : ''}" data-points="30">30m</button>
                <button type="button" class="aura-seg-btn ${selectedRange === 60 ? 'active' : ''}" data-points="60">1h</button>
              </div>
            </div>
            <div id="exec-main-chart" class="aura-chart-hero" style="flex:1; width:100%; min-height:166px;"></div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px; font-size:11px; color:var(--aura-muted);">
              <span>RAM Média Proxmox (Iris) · CPU Média Proxmox (Glacier)</span>
              <span class="aura-mono" id="exec-samples-lbl">${history.length} amostra(s) real(is)</span>
            </div>
          </div>

          <!-- COMPANION RIGHT (5 cols): Proxmox Fleet + PC Gamer Ambient Tile -->
          <div class="span-5" style="display:flex; flex-direction:column; gap:var(--gap);">
            <div class="aura-card" style="flex:1;">
              <div class="aura-card-head" style="margin-bottom:8px;">
                <span class="aura-card-title">${icon('server', 16)} Hypervisors Proxmox</span>
                <span class="aura-pill glacier" id="exec-hosts-pill">${onlineNodes.length} / ${nodes.length} Online</span>
              </div>
              <div class="aura-list" id="exec-hosts-list" style="gap:6px;">
                ${nodes.map((n, idx) => {
                  const isApi = n.source === 'LIVE_API';
                  const cpuStr = fmtPct(n.cpu);
                  const memStr = fmtGb(n.mem);
                  return `
                    <div class="aura-list-row clickable" data-host-idx="${idx}" style="padding:7px 11px; min-height:42px;">
                      <div style="min-width:0;">
                        <div style="display:flex; align-items:center; gap:7px; font-weight:600; font-size:13px;">
                          <span style="width:7px;height:7px;border-radius:50%;background:${isApi ? 'var(--aura-jade)' : 'var(--aura-amber)'};flex-shrink:0;"></span>
                          <span>${esc(n.node || n.alias)}</span>
                          <span class="aura-pill ${isApi ? 'jade' : 'amber'}" style="padding:2px 7px; font-size:10px;">${isApi ? 'LIVE_API' : (n.source || 'PROBE')}</span>
                        </div>
                        <div class="aura-sub aura-mono" id="exec-host-stat-${idx}" style="font-size:11px; margin-top:2px;">${isApi ? `CPU ${cpuStr} · RAM ${memStr}` : `Porta 8006 · ${n.latencyMs != null ? `${n.latencyMs} ms` : 'N/D'}`}</div>
                      </div>
                      <span style="color:var(--aura-muted);">${icon('chevronRight', 15)}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="aura-card interactive" id="exec-gaming-tile">
              <div class="aura-card-head" style="margin-bottom:8px;">
                <span class="aura-card-title">${icon('gaming', 16)} PC Gamer · PC-LUAN</span>
                <span class="aura-pill ${gam.connected ? 'jade' : 'muted'}" id="exec-gam-pill">${gam.connected ? (gam.activeGame || 'Sessão Ociosa') : 'Offline'}</span>
              </div>
              <div style="display:flex; align-items:baseline; justify-content:space-between; gap:12px;">
                <div class="aura-kpi" id="exec-gpu-temp" style="color:var(--aura-orchid);">${esc(gpuTemp)}</div>
                <div style="text-align:right;">
                  <div style="font-size:13px; font-weight:600;">${esc(gam.gpu?.model || 'RTX 4060')}</div>
                  <div class="aura-sub aura-mono" id="exec-gpu-loads">GPU ${gpuLoad != null ? `${gpuLoad}%` : 'N/D'} · CPU ${cpuLoad != null ? `${cpuLoad}%` : 'N/D'}</div>
                </div>
              </div>
              <div class="aura-bar-track" style="margin-top:10px;">
                <div class="aura-bar-fill" id="exec-gpu-bar" style="width:${gpuLoad ?? 0}%; background:linear-gradient(90deg, var(--aura-orchid), var(--aura-iris));"></div>
              </div>
            </div>
          </div>

          <!-- SECONDARY EDITORIAL ROW: Applications, UniFi Network, Incidents & Timeline -->
          <div class="aura-card interactive span-4 span-md-6" data-nav="applications">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('apps', 15)} Aplicações Publicadas</span>
              <span class="aura-pill jade" id="exec-apps-pill">${healthyPub.length}/${pubApps.length} Saudáveis</span>
            </div>
            <div class="aura-kpi" style="color:var(--aura-jade);"><span id="exec-apps-healthy">${healthyPub.length}</span> <span style="font-size:16px; color:var(--aura-muted); font-weight:500;">/ ${pubApps.length} prod</span></div>
            <div class="aura-sub" id="exec-apps-lat" style="margin-top:6px;">Latência média ${avgAppLat != null ? `${avgAppLat} ms` : 'N/D'} · ${apps.length - pubApps.length} em dev</div>
          </div>

          <div class="aura-card interactive span-4 span-md-6" data-nav="noc">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('network', 15)} Rede UniFi SDN</span>
              ${sourcePill(netSrc)}
            </div>
            ${(() => {
              const nm = net.metrics || {};
              const unifiAuth = Boolean(nm.authenticated || netSrc === 'LIVE_API');
              const devOnline = nm.devicesOnline ?? (Array.isArray(net.devices) ? net.devices.filter(d => d.status === 'HEALTHY').length : null);
              const devTotal = nm.devicesTotal ?? (Array.isArray(net.devices) ? net.devices.length : null);
              const clientsTotal = nm.totalClients ?? nm.apClients ?? null;
              const headline = unifiAuth
                ? (nm.internetLatencyMs != null ? `UniFi conectado · ${nm.internetLatencyMs} ms WAN` : 'UniFi conectado · Latência WAN: N/D')
                : (nm.connectionState === 'AUTH_FAILED' ? 'Falha de autenticação UniFi' : 'Aguardando configuração UniFi');
              const devSummary = Array.isArray(net.devices) && net.devices.length > 0
                ? `${devOnline}/${devTotal} equip · ${clientsTotal != null ? `${clientsTotal} clientes` : 'clientes N/D'} · ${Array.isArray(net.segments) ? net.segments.length : 'N/D'} VLANs`
                : 'Controlador não autenticado';
              return `
                <div class="aura-kpi-sm" id="exec-net-wan" style="margin-top:4px; color:${unifiAuth ? 'var(--aura-glacier)' : 'var(--aura-amber)'};">
                  ${esc(headline)}
                </div>
                <div class="aura-sub" id="exec-net-sub" style="margin-top:8px;">${esc(devSummary)}</div>
              `;
            })()}
          </div>

          <div class="aura-card interactive span-4" data-nav="incidents">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('incidents', 15)} Incidentes & Auditoria</span>
              <span class="aura-pill ${openInc === 0 ? 'jade' : 'crimson'}" id="exec-inc-pill">${openInc} Abertos</span>
            </div>
            <div style="display:flex; align-items:baseline; justify-content:space-between;">
              <div class="aura-kpi" id="exec-inc-count" style="color:${openInc === 0 ? 'var(--aura-pearl)' : 'var(--aura-crimson)'};">${openInc}</div>
              <div class="aura-sub" style="text-align:right;">
                SLA: ${inc.stats?.slaCompliance != null ? `${inc.stats.slaCompliance}%` : 'N/D'}<br/>
                MTTR: ${inc.stats?.mttrMinutes != null ? `${inc.stats.mttrMinutes} min` : 'N/D'}
              </div>
            </div>
            ${auditEvents.length > 0 ? `<div class="aura-sub" style="margin-top:8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Último evento: ${esc(auditEvents[0].actor)} · ${esc(auditEvents[0].action)}</div>` : ''}
          </div>
        </div>
      `;

      // Persist nodes snapshot for live Detail Sheet taps
      app.viewState.execNodes = nodes;
      app.viewState.execHistory = history;

      // Mount Apple Fitness 3-ring dial
      const ringsEl = stage.querySelector('#exec-fitness-rings');
      const hostPct = nodes.length > 0 ? Math.round((liveApiNodes.length / nodes.length) * 100) : 0;
      const appPct = pubApps.length > 0 ? Math.round((healthyPub.length / pubApps.length) * 100) : 0;
      charts.mount('exec-rings', ringsEl, charts.buildFitnessRingsOption([
        { label: 'Serviços', value: appPct, color: PALETTE.jade },
        { label: 'Proxmox LIVE_API', value: hostPct, color: PALETTE.glacier },
        { label: 'Saúde Global', value: healthVal ?? 0, color: PALETTE.iris }
      ]));

      // Mount interactive ECharts area chart (strictly real samples from history buffer)
      const renderMainChart = (maxPts, histSrc = app.viewState.execHistory || history) => {
        const slice = histSrc.slice(-maxPts);
        const chartEl = stage.querySelector('#exec-main-chart');
        if (!chartEl) return;
        if (slice.length === 0) {
          chartEl.innerHTML = `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--aura-muted);font-size:13px;">Aguardando primeiras amostras reais de telemetria...</div>`;
          return;
        }
        const labels = slice.map(s => fmtTime(s.ts));
        charts.mount('exec-area', chartEl, charts.buildAreaSeriesOption({
          labels,
          ySuffix: '%',
          series: [
            { id: 'ram-pve', name: 'RAM Proxmox (%)', color: PALETTE.iris, data: slice.map(s => s.ramPct) },
            { id: 'cpu-pve', name: 'CPU Proxmox (%)', color: PALETTE.glacier, data: slice.map(s => s.cpuPct) }
          ]
        }));
      };
      renderMainChart(selectedRange, history);

      stage.querySelectorAll('#exec-range-seg .aura-seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          stage.querySelectorAll('#exec-range-seg .aura-seg-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          const pts = Number(btn.dataset.points) || 15;
          app.viewState.execRange = pts;
          renderMainChart(pts, app.viewState.execHistory || history);
        });
      });

      // Interactive tap-to-inspect Proxmox hosts
      stage.querySelectorAll('[data-host-idx]').forEach(row => {
        row.addEventListener('click', () => {
          const curNodes = app.viewState.execNodes || nodes;
          const n = curNodes[Number(row.dataset.hostIdx)];
          if (n) openHostDetailSheet(app, n);
        });
      });
      stage.querySelector('#exec-gaming-tile')?.addEventListener('click', () => app.navigate('gaming'));
      stage.querySelectorAll('[data-nav]').forEach(card => {
        card.addEventListener('click', () => app.navigate(card.dataset.nav));
      });
    },

    // In-place incremental update — preserves scroll, 15m/30m/1h range, ECharts instances, tooltips & open Detail Sheets!
    updateInPlace: async (stage, { api, charts, app, living, signal }) => {
      const [ovRes, infRes, appRes, gamRes] = await Promise.allSettled([
        api.get('/overview', { signal }),
        api.get('/infrastructure', { signal }),
        api.get('/applications', { signal }),
        api.get('/gaming', { signal })
      ]);
      const ov = ovRes.status === 'fulfilled' && ovRes.value ? ovRes.value : null;
      const nodes = infRes.status === 'fulfilled' && Array.isArray(infRes.value?.nodes) ? infRes.value.nodes : null;
      const apps = appRes.status === 'fulfilled' && Array.isArray(appRes.value?.applications) ? appRes.value.applications : null;
      const gam = gamRes.status === 'fulfilled' && gamRes.value ? gamRes.value : null;

      if (nodes) {
        app.viewState.execNodes = nodes;
        const liveApiNodes = nodes.filter(n => n.source === 'LIVE_API');
        const onlineNodes = nodes.filter(n => n.status === 'online');
        const hp = stage.querySelector('#exec-hosts-pill');
        if (hp) hp.textContent = `${onlineNodes.length} / ${nodes.length} Online`;
        nodes.forEach((n, idx) => {
          const el = stage.querySelector(`#exec-host-stat-${idx}`);
          if (el) {
            const nextTxt = n.source === 'LIVE_API'
              ? `CPU ${fmtPct(n.cpu)} · RAM ${fmtGb(n.mem)}`
              : `Porta 8006 · ${n.latencyMs != null ? `${n.latencyMs} ms` : 'N/D'}`;
            if (el.textContent !== nextTxt) el.textContent = nextTxt;
          }
        });
        const ringsEl = stage.querySelector('#exec-fitness-rings');
        if (ringsEl && ov) {
          const pubApps = (apps || []).filter(a => a.serviceStage !== 'DEVELOPMENT');
          const healthyPub = pubApps.filter(a => a.status === 'HEALTHY');
          const hostPct = nodes.length > 0 ? Math.round((liveApiNodes.length / nodes.length) * 100) : 0;
          const appPct = pubApps.length > 0 ? Math.round((healthyPub.length / pubApps.length) * 100) : 0;
          charts.mount('exec-rings', ringsEl, charts.buildFitnessRingsOption([
            { label: 'Serviços', value: appPct, color: PALETTE.jade },
            { label: 'Proxmox LIVE_API', value: hostPct, color: PALETTE.glacier },
            { label: 'Saúde Global', value: ov.healthScore != null ? Number(ov.healthScore) : 0, color: PALETTE.iris }
          ]));
        }
      }

      if (ov && Array.isArray(ov.history) && ov.history.length > 0) {
        app.viewState.execHistory = ov.history;
        const maxPts = Number(app.viewState?.execRange) || 15;
        const slice = ov.history.slice(-maxPts);
        const chartEl = stage.querySelector('#exec-main-chart');
        if (chartEl) {
          charts.mount('exec-area', chartEl, charts.buildAreaSeriesOption({
            labels: slice.map(s => fmtTime(s.ts)),
            ySuffix: '%',
            series: [
              { id: 'ram-pve', name: 'RAM Proxmox (%)', color: PALETTE.iris, data: slice.map(s => s.ramPct) },
              { id: 'cpu-pve', name: 'CPU Proxmox (%)', color: PALETTE.glacier, data: slice.map(s => s.cpuPct) }
            ]
          }));
        }
        const lbl = stage.querySelector('#exec-samples-lbl');
        if (lbl) lbl.textContent = `${ov.history.length} amostra(s) real(is)`;
        const healthPill = stage.querySelector('#exec-health-pill');
        if (healthPill && ov.healthScore != null) {
          healthPill.textContent = `${ov.healthScore}% Operacional`;
        }
      }

      if (gam) {
        const tempEl = stage.querySelector('#exec-gpu-temp');
        const prevTemp = tempEl?.textContent;
        if (tempEl && living) {
          living.animateNumber(tempEl, gam.connected ? gam.gpu?.tempC : null, { suffix: '°C' });
        }
        const loadsEl = stage.querySelector('#exec-gpu-loads');
        if (loadsEl) {
          loadsEl.textContent = `GPU ${gam.connected && gam.gpu?.usagePct != null ? `${gam.gpu.usagePct}%` : 'N/D'} · CPU ${gam.connected && gam.cpu?.usagePct != null ? `${gam.cpu.usagePct}%` : 'N/D'}`;
        }
        const barEl = stage.querySelector('#exec-gpu-bar');
        if (barEl) barEl.style.width = `${gam.connected && gam.gpu?.usagePct != null ? gam.gpu.usagePct : 0}%`;
        const pillEl = stage.querySelector('#exec-gam-pill');
        if (pillEl) pillEl.textContent = gam.connected ? (gam.activeGame || 'Sessão Ociosa') : 'Offline';
        if (prevTemp && tempEl && prevTemp !== tempEl.textContent) {
          living?.triggerDataPulse(stage.querySelector('#exec-gaming-tile'));
        }
      }

      if (apps) {
        const pubApps = apps.filter(a => a.serviceStage !== 'DEVELOPMENT');
        const healthyPub = pubApps.filter(a => a.status === 'HEALTHY');
        const avgLat = healthyPub.length > 0 ? Math.round(healthyPub.reduce((s, a) => s + (a.latencyMs || 0), 0) / healthyPub.length) : null;
        const hp = stage.querySelector('#exec-apps-pill');
        if (hp) hp.textContent = `${healthyPub.length}/${pubApps.length} Saudáveis`;
        const hc = stage.querySelector('#exec-apps-healthy');
        if (hc && living) living.animateNumber(hc, healthyPub.length);
        const lt = stage.querySelector('#exec-apps-lat');
        if (lt) lt.textContent = `Latência média ${avgLat != null ? `${avgLat} ms` : 'N/D'} · ${apps.length - pubApps.length} em dev`;
      }

      try {
        const net = await api.get('/network', { signal });
        if (net) {
          const nm = net.metrics || {};
          const unifiAuth = Boolean(nm.authenticated || net.telemetrySource === 'LIVE_API');
          const wanEl = stage.querySelector('#exec-net-wan');
          if (wanEl) {
            wanEl.textContent = unifiAuth
              ? (nm.internetLatencyMs != null ? `UniFi conectado · ${nm.internetLatencyMs} ms WAN` : 'UniFi conectado · Latência WAN: N/D')
              : (nm.connectionState === 'AUTH_FAILED' ? 'Falha de autenticação UniFi' : 'Aguardando configuração UniFi');
          }
          const subEl = stage.querySelector('#exec-net-sub');
          if (subEl && Array.isArray(net.devices) && net.devices.length > 0) {
            const onlineC = nm.devicesOnline ?? net.devices.filter(d => d.status === 'HEALTHY').length;
            const totalC = nm.devicesTotal ?? net.devices.length;
            const clientsC = nm.totalClients ?? nm.apClients ?? null;
            subEl.textContent = `${onlineC}/${totalC} equip · ${clientsC != null ? `${clientsC} clientes` : 'clientes N/D'} · ${Array.isArray(net.segments) ? net.segments.length : 'N/D'} VLANs`;
          }
        }
      } catch {}
    }
  },

  // ==========================================================================
  // 2. INFRASTRUCTURE CENTER — 3-Host Topology + ECharts Gauges + Detail Sheet
  // ==========================================================================
  infrastructure: {
    title: 'Infrastructure Center',
    render: async (stage, { api, charts, app }) => {
      let nodes = [];
      try {
        const res = await api.get('/infrastructure');
        if (res && Array.isArray(res.nodes)) nodes = res.nodes;
      } catch {}

      const liveApiCount = nodes.filter(n => n.source === 'LIVE_API').length;
      const probeCount = nodes.filter(n => n.source === 'LIVE_PROBE').length;
      const totalWl = nodes.reduce((s, n) => s + (n.workloads?.length || 0), 0);

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <!-- Fleet Summary + Visual 3-Host Topology Ribbon -->
          <div class="aura-card hero-accent span-12">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
              <div>
                <div style="font-size:18px; font-weight:700;">Topologia Proxmox VE · ${nodes.length} Nós Independentes</div>
                <div class="aura-sub" style="margin-top:3px;">LIVE_API: ${liveApiCount} · LIVE_PROBE: ${probeCount} · Workloads reais descobertos: ${totalWl} · Toque em qualquer host para detalhes</div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${nodes.map((n, i) => `
                  <button type="button" class="aura-btn" data-host-open="${i}" style="min-height:38px; padding:0 12px;">
                    <span class="live-pulse ${n.source === 'LIVE_API' ? '' : 'offline'}"></span>
                    ${esc(n.node || n.alias)}
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- Per-Host Cards with ECharts Radial Gauges -->
          ${nodes.map((n, idx) => {
            const isApi = n.source === 'LIVE_API';
            const ramPct = (n.mem != null && n.maxmem) ? Math.round((n.mem / n.maxmem) * 1000) / 10 : null;
            const cpuPct = n.cpu != null ? Math.round((n.cpu <= 1 ? n.cpu * 100 : n.cpu) * 10) / 10 : null;
            const workloads = Array.isArray(n.workloads) ? n.workloads : [];
            return `
              <div class="aura-card elevated interactive span-6" data-host-open="${idx}">
                <div class="aura-card-head">
                  <div>
                    <div style="font-size:16px; font-weight:700; color:var(--aura-pearl);">${esc(n.node || n.alias)}</div>
                    <div class="aura-sub">${esc(n.pveVersion || n.role || 'Proxmox VE')} · ${n.latencyMs != null ? `${n.latencyMs} ms` : 'N/D'}</div>
                  </div>
                  ${sourcePill(n.source)}
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; align-items:center; margin:4px 0 10px;">
                  <div id="infra-cpu-${idx}" class="aura-gauge-box" style="height:112px;"></div>
                  <div id="infra-ram-${idx}" class="aura-gauge-box" style="height:112px;"></div>
                </div>

                <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--aura-muted); padding-top:10px; border-top:1px solid var(--aura-border);">
                  <span id="infra-ram-txt-${idx}">RAM: ${fmtGb(n.mem)} / ${fmtGb(n.maxmem)}</span>
                  <span id="infra-up-txt-${idx}">Uptime: ${esc(fmtUptime(n.uptime))}</span>
                  <span>${workloads.length} workload(s)</span>
                </div>

                ${workloads.length > 0 ? `
                  <div class="aura-list" style="margin-top:10px;">
                    ${workloads.map(w => `
                      <div class="aura-list-row" style="padding:7px 10px;">
                        <span style="font-weight:600; font-size:12.5px;">${esc(w.name)} <span class="aura-sub aura-mono">(${esc(w.type)} ${esc(w.vmid)})</span></span>
                        <span class="aura-pill ${w.status === 'running' ? 'jade' : 'amber'}">${esc((w.status || '').toUpperCase())}</span>
                      </div>
                    `).join('')}
                  </div>
                ` : (!isApi ? `<div class="aura-sub" style="margin-top:10px;">Credencial PVEAuditor pendente — configure em <strong>Configurações → Integration Studio</strong> para habilitar LIVE_API.</div>` : '')}
              </div>
            `;
          }).join('')}
        </div>
      `;

      app.viewState.infraNodes = nodes;
      nodes.forEach((n, idx) => {
        const cpuPct = n.cpu != null ? Math.round((n.cpu <= 1 ? n.cpu * 100 : n.cpu) * 10) / 10 : null;
        const ramPct = (n.mem != null && n.maxmem) ? Math.round((n.mem / n.maxmem) * 1000) / 10 : null;
        charts.mount(`infra-cpu-${idx}`, stage.querySelector(`#infra-cpu-${idx}`), charts.buildRadialGaugeOption({ value: cpuPct, color: PALETTE.glacier, label: 'CPU', warnAt: 75, critAt: 90 }));
        charts.mount(`infra-ram-${idx}`, stage.querySelector(`#infra-ram-${idx}`), charts.buildRadialGaugeOption({ value: ramPct, color: PALETTE.iris, label: 'RAM', warnAt: 80, critAt: 92 }));
      });

      stage.querySelectorAll('[data-host-open]').forEach(el => {
        el.addEventListener('click', () => {
          const curNodes = app.viewState.infraNodes || nodes;
          const n = curNodes[Number(el.dataset.hostOpen)];
          if (n) openHostDetailSheet(app, n);
        });
      });
    },
    updateInPlace: async (stage, { api, charts, app, signal }) => {
      let nodes = [];
      try {
        const res = await api.get('/infrastructure', { signal });
        if (res && Array.isArray(res.nodes)) nodes = res.nodes;
      } catch { return; }
      app.viewState.infraNodes = nodes;
      nodes.forEach((n, idx) => {
        const cpuPct = n.cpu != null ? Math.round((n.cpu <= 1 ? n.cpu * 100 : n.cpu) * 10) / 10 : null;
        const ramPct = (n.mem != null && n.maxmem) ? Math.round((n.mem / n.maxmem) * 1000) / 10 : null;
        charts.mount(`infra-cpu-${idx}`, stage.querySelector(`#infra-cpu-${idx}`), charts.buildRadialGaugeOption({ value: cpuPct, color: PALETTE.glacier, label: 'CPU', warnAt: 75, critAt: 90 }));
        charts.mount(`infra-ram-${idx}`, stage.querySelector(`#infra-ram-${idx}`), charts.buildRadialGaugeOption({ value: ramPct, color: PALETTE.iris, label: 'RAM', warnAt: 80, critAt: 92 }));
        const ramTxt = stage.querySelector(`#infra-ram-txt-${idx}`);
        if (ramTxt) ramTxt.textContent = `RAM: ${fmtGb(n.mem)} / ${fmtGb(n.maxmem)}`;
        const upTxt = stage.querySelector(`#infra-up-txt-${idx}`);
        if (upTxt) upTxt.textContent = `Uptime: ${fmtUptime(n.uptime)}`;
      });
    }
  },

  // ==========================================================================
  // 3. NOC & NETWORK — Full UniFi Network Intelligence (USG-3P, Switch 18-Port, AP AC LR, Real VLANs)
  // ==========================================================================
  noc: {
    title: 'NOC & Rede UniFi',
    render: async (stage, { api, charts, app }) => {
      let net = {};
      try { net = await api.get('/network') || {}; } catch {}
      renderUltimateNoc(stage, net, { charts, api, app });
    },
    updateInPlace: async (stage, { api, charts, signal }) => {
      try {
        const net = await api.get('/network', { signal });
        if (net) updateUltimateNocInPlace(stage, net, { charts });
      } catch {}
    }
  },

  // ==========================================================================
  // 4. COCKPIT GAMER — Apple Fitness × Luxury Automotive Telemetry Cluster
  // ==========================================================================
  gaming: {
    title: 'Cockpit Gamer',
    render: async (stage, { api, charts }) => {
      let g = {};
      try { g = await api.get('/gaming') || {}; } catch {}

      const connected = Boolean(g.connected);
      const activeGame = g.activeGame || null;
      const isPlaying = Boolean(g.isGamingActive && activeGame);
      const gpu = g.gpu || {};
      const cpu = g.cpu || {};
      const ram = g.ram || {};
      const vramPct = (gpu.vramUsedMb != null && gpu.vramTotalMb) ? Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100) : null;
      const frametimes = Array.isArray(g.recentFrametimes) ? g.recentFrametimes : [];
      const hwHistory = Array.isArray(g.history) ? g.history : [];

      const gameMeta = g.activeGameMeta || null;
      const sessions = Array.isArray(g.sessions) ? g.sessions : [];
      const catalog = Array.isArray(g.gameCatalog) ? g.gameCatalog : [];
      const pm = g.presentMon || {};
      const telState = g.telemetryState || (isPlaying ? (g.fpsCurrent != null ? 'LIVE' : 'UNAVAILABLE') : 'NO_GAME');
      const telTone = telState === 'LIVE' ? 'jade' : (telState === 'NO_GAME' ? 'muted' : (telState === 'STALE' ? 'amber' : 'crimson'));
      const dynAccent = isPlaying && gameMeta?.accent ? gameMeta.accent : '#43C9EF';
      const dynSec = isPlaying && gameMeta?.secondary ? gameMeta.secondary : '#8075F5';
      const sessElapsedSec = isPlaying && gameMeta?.sessionStartedAt
        ? Math.max(0, Math.floor((Date.now() - new Date(gameMeta.sessionStartedAt).getTime()) / 1000))
        : null;

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter" style="--gam-accent:${esc(dynAccent)}; --gam-sec:${esc(dynSec)};">
          <!-- Hero Gaming Status Banner with Dynamic Game Theme Palette & Local SVG Emblem -->
          <div class="aura-card hero-accent span-12 ${isPlaying ? 'gaming-active-hero' : ''}" id="gam-hero-card" style="${isPlaying ? `border-color:${esc(dynAccent)}66; background:linear-gradient(135deg, ${esc(dynAccent)}22, ${esc(dynSec)}18, rgba(15,23,42,0.86));` : ''}">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px;">
              <div style="display:flex; align-items:center; gap:14px; min-width:0;">
                ${gameLogoBadge(isPlaying ? activeGame : 'PC-LUAN', dynAccent, dynSec, 54)}
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span class="aura-pill ${connected ? 'jade' : 'crimson'}" id="gam-conn-pill">${connected ? 'LIVE_AGENT · ONLINE' : 'OFFLINE'}</span>
                    <span class="aura-pill ${isPlaying ? 'jade' : 'muted'}" id="gam-state-pill" style="${isPlaying ? `border-color:${esc(dynAccent)}; color:${esc(dynAccent)};` : ''}">${isPlaying ? `EM JOGO · ${esc(activeGame)}` : 'Sessão Ociosa · Monitoramento de Hardware'}</span>
                    <span class="aura-pill ${telTone}" id="gam-tel-state-pill">PresentMon: ${esc(telState)}</span>
                    ${isPlaying && gameMeta?.steamAppId ? `<span class="aura-pill muted aura-mono">Steam #${gameMeta.steamAppId}</span>` : ''}
                    ${sessElapsedSec != null ? `<span class="aura-pill iris aura-mono" id="gam-stopwatch">⏱ ${fmtUptime(sessElapsedSec)}</span>` : ''}
                  </div>
                  <div style="font-size:19px; font-weight:700; margin-top:6px;">${isPlaying ? `${esc(activeGame)} · ` : ''}${esc(gpu.model || 'Workstation PC-LUAN')}</div>
                  <div class="aura-sub">${esc((cpu.model || 'CPU N/D').trim())} · ${cpu.cores ?? 'N/D'}N/${cpu.threads ?? 'N/D'}T · ${ram.totalGb != null ? `${ram.totalGb} GB RAM` : 'RAM N/D'}${gpu.clockMhz != null ? ` · GPU ${gpu.clockMhz} MHz` : ''}${gpu.fanPct != null ? ` · Fan ${gpu.fanPct}%` : ''}${gpu.powerW != null ? ` · ${gpu.powerW}W` : ''}</div>
                </div>
              </div>

              <div style="display:flex; gap:18px; align-items:baseline;">
                <div style="text-align:right;">
                  <div class="aura-sub">FPS Atual</div>
                  <div class="aura-hero-clock" id="gam-fps-now" style="font-size:${isPlaying && g.fpsCurrent != null ? '54px' : '42px'}; transition:font-size 220ms var(--ease-out-expo), color 220ms ease; color:${isPlaying && g.fpsCurrent != null ? esc(dynAccent) : 'var(--aura-muted)'};">${isPlaying && g.fpsCurrent != null ? g.fpsCurrent : 'N/D'}</div>
                </div>
                <div style="display:flex; flex-direction:column; gap:3px; font-size:12px; color:var(--aura-muted);" class="aura-mono">
                  <span>Média: <strong id="gam-fps-avg" style="color:var(--aura-pearl);">${isPlaying && g.fpsAvg != null ? `${g.fpsAvg} FPS` : 'N/D'}</strong></span>
                  <span>1% Low: <strong id="gam-fps-1p" style="color:var(--aura-glacier);">${isPlaying && g.fps1PctLow != null ? `${g.fps1PctLow} FPS` : 'N/D'}</strong></span>
                  <span>0.1% Low: <strong id="gam-fps-01p" style="color:var(--aura-iris);">${isPlaying && g.fps01PctLow != null ? `${g.fps01PctLow} FPS` : 'N/D'}</strong></span>
                  <span>Frametime: <strong id="gam-ft-avg" style="color:var(--aura-pearl);">${isPlaying && g.frametimeAvgMs != null ? `${g.frametimeAvgMs} ms` : 'N/D'}</strong></span>
                  <span>Stutters: <strong id="gam-stutters" style="color:var(--aura-pearl);">${isPlaying && g.stutterCount != null ? g.stutterCount : 'N/D'}</strong></span>
                </div>
              </div>
            </div>
            ${(telState === 'CAPTURE_ERROR' && (pm.lastError || pm.remediation)) ? `
              <div id="gam-pm-alert" style="margin-top:10px; padding:9px 12px; border-radius:10px; background:rgba(244,184,106,0.1); border:1px solid rgba(244,184,106,0.38); font-size:12px; color:var(--aura-pearl);">
                <strong style="color:var(--aura-amber);">PresentMon ETW (${esc(telState)}):</strong> ${esc(pm.remediation || pm.lastError)}
              </div>
            ` : ''}
          </div>

          <!-- 4 Apple-Fitness Luminous Radial Instrument Rings (Threshold-Colored) -->
          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">GPU Térmica</span><span class="aura-sub aura-mono" id="gam-gpu-pct-sub">${gpu.usagePct != null ? `${gpu.usagePct}%` : 'N/D'}</span></div>
            <div id="gam-ring-temp" class="aura-gauge-box" style="height:132px;"></div>
            <div class="aura-sub" id="gam-hotspot-sub" style="text-align:center;">Hotspot: ${gpu.hotspotC != null ? `${gpu.hotspotC}°C` : 'N/D'}</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">GPU Carga</span><span class="aura-sub">RTX 4060</span></div>
            <div id="gam-ring-gpu" class="aura-gauge-box" style="height:132px;"></div>
            <div class="aura-sub" id="gam-vram-sub" style="text-align:center;">VRAM ${gpu.vramUsedGb != null ? `${gpu.vramUsedGb}/${gpu.vramTotalGb} GB` : 'N/D'}</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">CPU Uso</span><span class="aura-sub">Ryzen 7</span></div>
            <div id="gam-ring-cpu" class="aura-gauge-box" style="height:132px;"></div>
            <div class="aura-sub" style="text-align:center;">${cpu.cores ?? 'N/D'}N / ${cpu.threads ?? 'N/D'}T</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">RAM Sistema</span><span class="aura-sub" id="gam-ram-gb-sub">${ram.usedGb != null ? `${ram.usedGb} GB` : 'N/D'}</span></div>
            <div id="gam-ring-ram" class="aura-gauge-box" style="height:132px;"></div>
            <div class="aura-sub" id="gam-vram-pct-sub" style="text-align:center;">VRAM: ${vramPct != null ? `${vramPct}%` : 'N/D'}</div>
          </div>

          <!-- Dynamic Live Chart: PresentMon Frametimes when gaming, or Real Hardware Telemetry History when idle -->
          <div class="aura-card elevated span-12" style="min-height:220px;">
            <div class="aura-card-head">
              <span class="aura-card-title" id="gam-chart-title">${icon('activity', 16)} ${isPlaying && frametimes.length >= 2 ? 'Osciloscópio de Frametime Real (PresentMon 2.6.1 · ms)' : 'Histórico Real de Hardware · GPU & CPU (PC-LUAN)'}</span>
              <span class="aura-pill ${isPlaying ? 'jade' : 'glacier'}" id="gam-chart-pill">${isPlaying ? `${frametimes.length} frames reais` : `${hwHistory.length} amostra(s) LIVE_AGENT`}</span>
            </div>
            <div id="gam-main-chart" class="aura-chart-lg" style="height:165px; width:100%;"></div>
          </div>

          <!-- Personal Game Library (Discovered + Custom PostgreSQL) & Sessions History -->
          <div class="aura-card span-5">
            <div class="aura-card-head">
              <span class="aura-card-title">Biblioteca de Jogos (Universal)</span>
              <div style="display:flex; gap:6px; align-items:center;">
                <span class="aura-pill muted">${(g.installedGames?.length || catalog.length)} títulos</span>
                <button type="button" id="gam-add-custom-btn" class="aura-btn" style="min-height:30px; padding:0 9px; font-size:11px;">+ Jogo</button>
              </div>
            </div>
            <div id="gam-custom-form" style="display:none; margin-bottom:10px; padding:10px; border-radius:10px; background:rgba(15,23,42,0.72); border:1px solid rgba(67,201,239,0.3);">
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:6px;">
                <input id="gam-cf-name" class="aura-input" placeholder="Nome (ex.: EA SPORTS FC 27)" style="padding:6px 8px; font-size:12px;">
                <input id="gam-cf-proc" class="aura-input" placeholder="Executável (ex.: FC27.exe)" style="padding:6px 8px; font-size:12px;">
                <input id="gam-cf-plat" class="aura-input" placeholder="Plataforma (EA App, Steam...)" style="padding:6px 8px; font-size:12px;">
                <input id="gam-cf-alias" class="aura-input" placeholder="Aliases (fc27, fc27_trial)" style="padding:6px 8px; font-size:12px;">
              </div>
              <div style="display:flex; justify-content:flex-end; gap:6px;">
                <button type="button" id="gam-cf-cancel" class="aura-btn" style="min-height:30px; font-size:11px;">Cancelar</button>
                <button type="button" id="gam-cf-save" class="aura-btn primary" style="min-height:30px; font-size:11px;">Salvar no PostgreSQL</button>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(158px, 1fr)); gap:8px;">
              ${(Array.isArray(g.installedGames) && g.installedGames.length > 0 ? g.installedGames : catalog).map(c => `
                <div style="display:flex; align-items:center; gap:9px; padding:7px 9px; border-radius:10px; border:1px solid ${esc(c.accent || '#43C9EF')}40; background:linear-gradient(135deg, ${esc(c.accent || '#43C9EF')}14, ${esc(c.secondary || c.accent || '#8075F5')}08);">
                  ${c.assets?.icon ? `<img src="${esc(c.assets.icon)}" alt="" style="width:30px; height:30px; border-radius:8px; object-fit:contain; flex-shrink:0;">` : gameLogoBadge(c.name, c.accent || '#43C9EF', c.secondary || '#8075F5', 30)}
                  <div style="min-width:0;">
                    <div style="font-size:11.5px; font-weight:700; color:var(--aura-pearl); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(c.name)}</div>
                    <div class="aura-sub aura-mono" style="font-size:10px; color:${esc(c.accent || '#43C9EF')};">${esc(c.platform || (c.steamAppId ? `Steam #${c.steamAppId}` : 'PC Local'))}${c.proc ? ` · ${esc(c.proc)}` : ''}</div>
                  </div>
                </div>
              `).join('')}
            </div>
            <div class="aura-sub" style="margin-top:10px;">Descoberta universal (Steam, EA App, Epic, Xbox, Registro & manuais). PresentMon ETW puramente observacional.</div>
          </div>

          <div class="aura-card span-7">
            <div class="aura-card-head"><span class="aura-card-title">Histórico Real de Sessões (PostgreSQL)</span><span class="aura-pill glacier">${sessions.length} sessão(ões)</span></div>
            ${sessions.length > 0 ? `
              <table class="aura-table">
                <thead><tr><th>Jogo</th><th>Duração</th><th>FPS Méd</th><th>1% Low</th><th>Stutters</th><th>GPU Máx</th></tr></thead>
                <tbody>
                  ${sessions.slice(0, 6).map(s => `
                    <tr>
                      <td style="font-weight:600;">${esc(s.gameName)}</td>
                      <td class="aura-mono">${fmtUptime(s.durationSec)}</td>
                      <td class="aura-mono">${s.fpsAvg ?? 'N/D'}</td>
                      <td class="aura-mono">${s.fps1PctLow ?? 'N/D'}</td>
                      <td class="aura-mono">${s.stutterCount ?? 0}</td>
                      <td class="aura-mono">${s.gpuTempMaxC != null ? `${s.gpuTempMaxC}°C` : 'N/D'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : '<div class="aura-sub" style="padding:14px 0;">Nenhuma sessão de jogo finalizada registrada ainda — sessões reais (CS2, Cyberpunk 2077, etc.) são gravadas automaticamente no PostgreSQL ao encerrar o jogo.</div>'}
          </div>
        </div>
      `;

      stage.querySelector('#gam-add-custom-btn')?.addEventListener('click', () => {
        const f = stage.querySelector('#gam-custom-form');
        if (f) f.style.display = f.style.display === 'none' ? 'block' : 'none';
      });
      stage.querySelector('#gam-cf-cancel')?.addEventListener('click', () => {
        const f = stage.querySelector('#gam-custom-form');
        if (f) f.style.display = 'none';
      });
      stage.querySelector('#gam-cf-save')?.addEventListener('click', async () => {
        const name = (stage.querySelector('#gam-cf-name')?.value || '').trim();
        const proc = (stage.querySelector('#gam-cf-proc')?.value || '').trim();
        const platform = (stage.querySelector('#gam-cf-plat')?.value || 'Manual').trim();
        const aliases = (stage.querySelector('#gam-cf-alias')?.value || '').trim();
        if (!name || !proc) return;
        try {
          await api.post('/gaming/catalog', { name, proc, platform, aliases });
          const f = stage.querySelector('#gam-custom-form');
          if (f) f.style.display = 'none';
        } catch {}
      });

      charts.mount('gam-temp', stage.querySelector('#gam-ring-temp'), charts.buildRadialGaugeOption({ value: gpu.tempC, max: 100, unit: '°C', color: PALETTE.orchid, label: 'Core', warnAt: 76, critAt: 86 }));
      charts.mount('gam-gpu',  stage.querySelector('#gam-ring-gpu'),  charts.buildRadialGaugeOption({ value: gpu.usagePct, max: 100, unit: '%', color: PALETTE.glacier, label: 'GPU', warnAt: 88, critAt: 97 }));
      charts.mount('gam-cpu',  stage.querySelector('#gam-ring-cpu'),  charts.buildRadialGaugeOption({ value: cpu.usagePct, max: 100, unit: '%', color: PALETTE.jade, label: 'CPU', warnAt: 80, critAt: 92 }));
      charts.mount('gam-ram',  stage.querySelector('#gam-ring-ram'),  charts.buildRadialGaugeOption({ value: ram.usagePct, max: 100, unit: '%', color: PALETTE.iris, label: 'RAM', warnAt: 82, critAt: 93 }));

      const chartEl = stage.querySelector('#gam-main-chart');
      if (isPlaying && frametimes.length >= 2) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: frametimes.map((_, i) => `#${i + 1}`),
          ySuffix: 'ms',
          series: [{ id: 'frametime', name: 'Frametime (ms)', color: PALETTE.jade, data: frametimes }]
        }));
      } else if (hwHistory.length >= 1) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: hwHistory.map(s => fmtTime(s.ts)),
          ySuffix: '%',
          series: [
            { id: 'gpu-load', name: 'GPU Carga (%)', color: PALETTE.orchid, data: hwHistory.map(s => s.gpuUsagePct) },
            { id: 'cpu-load', name: 'CPU Uso (%)', color: PALETTE.glacier, data: hwHistory.map(s => s.cpuUsagePct) },
            { id: 'gpu-temp', name: 'GPU Temp (°C)', color: PALETTE.amber, data: hwHistory.map(s => s.gpuTempC) }
          ]
        }));
      } else {
        chartEl.innerHTML = `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--aura-muted);font-size:13px;">Coletando amostras contínuas do Windows Agent (intervalo 3s)...</div>`;
      }
    },
    updateInPlace: async (stage, { api, charts, living, signal }) => {
      let g = {};
      try { g = await api.get('/gaming', { signal }) || {}; } catch { return; }
      const connected = Boolean(g.connected);
      const gpu = g.gpu || {};
      const cpu = g.cpu || {};
      const ram = g.ram || {};
      const isPlaying = Boolean(g.isGamingActive && g.activeGame);
      const frametimes = Array.isArray(g.recentFrametimes) ? g.recentFrametimes : [];
      const hwHistory = Array.isArray(g.history) ? g.history : [];
      const vramPct = (gpu.vramUsedMb != null && gpu.vramTotalMb) ? Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100) : null;

      // Smooth Gaming Active <-> Standby hero transition
      const hero = stage.querySelector('#gam-hero-card');
      if (hero) hero.classList.toggle('gaming-active-hero', isPlaying);
      const connPill = stage.querySelector('#gam-conn-pill');
      if (connPill) {
        connPill.className = `aura-pill ${connected ? 'jade' : 'crimson'}`;
        connPill.textContent = connected ? 'LIVE_AGENT · ONLINE' : 'OFFLINE';
      }
      const statePill = stage.querySelector('#gam-state-pill');
      if (statePill) {
        statePill.className = `aura-pill ${isPlaying ? 'jade' : 'muted'}`;
        statePill.textContent = isPlaying ? `EM JOGO · ${g.activeGame}` : 'Sessão Ociosa · Monitoramento de Hardware';
      }
      const telState = g.telemetryState || (isPlaying ? (g.fpsCurrent != null ? 'LIVE' : 'UNAVAILABLE') : 'NO_GAME');
      const telTone = telState === 'LIVE' ? 'jade' : (telState === 'NO_GAME' ? 'muted' : (telState === 'STALE' ? 'amber' : 'crimson'));
      const telPill = stage.querySelector('#gam-tel-state-pill');
      if (telPill) {
        telPill.className = `aura-pill ${telTone}`;
        telPill.textContent = `PresentMon: ${telState}`;
      }
      const fpsNow = stage.querySelector('#gam-fps-now');
      if (fpsNow) {
        const hasFps = isPlaying && g.fpsCurrent != null;
        fpsNow.style.fontSize = hasFps ? '54px' : '42px';
        fpsNow.style.color = hasFps ? 'var(--aura-jade)' : 'var(--aura-muted)';
        if (living) living.animateNumber(fpsNow, hasFps ? g.fpsCurrent : null);
        else fpsNow.textContent = hasFps ? String(g.fpsCurrent) : 'N/D';
      }
      const setTxt = (sel, txt) => { const el = stage.querySelector(sel); if (el) el.textContent = txt; };
      setTxt('#gam-fps-avg', isPlaying && g.fpsAvg != null ? `${g.fpsAvg} FPS` : 'N/D');
      setTxt('#gam-fps-1p', isPlaying && g.fps1PctLow != null ? `${g.fps1PctLow} FPS` : 'N/D');
      setTxt('#gam-fps-01p', isPlaying && g.fps01PctLow != null ? `${g.fps01PctLow} FPS` : 'N/D');
      setTxt('#gam-ft-avg', isPlaying && g.frametimeAvgMs != null ? `${g.frametimeAvgMs} ms` : 'N/D');
      setTxt('#gam-stutters', isPlaying && g.stutterCount != null ? String(g.stutterCount) : 'N/D');
      setTxt('#gam-gpu-pct-sub', gpu.usagePct != null ? `${gpu.usagePct}%` : 'N/D');
      setTxt('#gam-hotspot-sub', `Hotspot: ${gpu.hotspotC != null ? `${gpu.hotspotC}°C` : 'N/D'}`);
      setTxt('#gam-vram-sub', `VRAM ${gpu.vramUsedGb != null ? `${gpu.vramUsedGb}/${gpu.vramTotalGb} GB` : 'N/D'}`);
      setTxt('#gam-ram-gb-sub', ram.usedGb != null ? `${ram.usedGb} GB` : 'N/D');
      setTxt('#gam-vram-pct-sub', `VRAM: ${vramPct != null ? `${vramPct}%` : 'N/D'}`);

      stage.querySelector('#gam-add-custom-btn')?.addEventListener('click', () => {
        const f = stage.querySelector('#gam-custom-form');
        if (f) f.style.display = f.style.display === 'none' ? 'block' : 'none';
      });
      stage.querySelector('#gam-cf-cancel')?.addEventListener('click', () => {
        const f = stage.querySelector('#gam-custom-form');
        if (f) f.style.display = 'none';
      });
      stage.querySelector('#gam-cf-save')?.addEventListener('click', async () => {
        const name = (stage.querySelector('#gam-cf-name')?.value || '').trim();
        const proc = (stage.querySelector('#gam-cf-proc')?.value || '').trim();
        const platform = (stage.querySelector('#gam-cf-plat')?.value || 'Manual').trim();
        const aliases = (stage.querySelector('#gam-cf-alias')?.value || '').trim();
        if (!name || !proc) return;
        try {
          await api.post('/gaming/catalog', { name, proc, platform, aliases });
          const f = stage.querySelector('#gam-custom-form');
          if (f) f.style.display = 'none';
        } catch {}
      });

      charts.mount('gam-temp', stage.querySelector('#gam-ring-temp'), charts.buildRadialGaugeOption({ value: gpu.tempC, max: 100, unit: '°C', color: PALETTE.orchid, label: 'Core', warnAt: 76, critAt: 86 }));
      charts.mount('gam-gpu',  stage.querySelector('#gam-ring-gpu'),  charts.buildRadialGaugeOption({ value: gpu.usagePct, max: 100, unit: '%', color: PALETTE.glacier, label: 'GPU', warnAt: 88, critAt: 97 }));
      charts.mount('gam-cpu',  stage.querySelector('#gam-ring-cpu'),  charts.buildRadialGaugeOption({ value: cpu.usagePct, max: 100, unit: '%', color: PALETTE.jade, label: 'CPU', warnAt: 80, critAt: 92 }));
      charts.mount('gam-ram',  stage.querySelector('#gam-ring-ram'),  charts.buildRadialGaugeOption({ value: ram.usagePct, max: 100, unit: '%', color: PALETTE.iris, label: 'RAM', warnAt: 82, critAt: 93 }));

      const chartPill = stage.querySelector('#gam-chart-pill');
      if (chartPill) {
        chartPill.className = `aura-pill ${isPlaying ? 'jade' : 'glacier'}`;
        chartPill.textContent = isPlaying ? `${frametimes.length} frames reais` : `${hwHistory.length} amostra(s) LIVE_AGENT`;
      }
      const chartEl = stage.querySelector('#gam-main-chart');
      if (isPlaying && frametimes.length >= 2) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: frametimes.map((_, i) => `#${i + 1}`),
          ySuffix: 'ms',
          series: [{ id: 'frametime', name: 'Frametime (ms)', color: PALETTE.jade, data: frametimes }]
        }));
      } else if (hwHistory.length >= 1) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: hwHistory.map(s => fmtTime(s.ts)),
          ySuffix: '%',
          series: [
            { id: 'gpu-load', name: 'GPU Carga (%)', color: PALETTE.orchid, data: hwHistory.map(s => s.gpuUsagePct) },
            { id: 'cpu-load', name: 'CPU Uso (%)', color: PALETTE.glacier, data: hwHistory.map(s => s.cpuUsagePct) },
            { id: 'gpu-temp', name: 'GPU Temp (°C)', color: PALETTE.amber, data: hwHistory.map(s => s.gpuTempC) }
          ]
        }));
      }
    }
  },

  // ==========================================================================
  // 5. APPLICATIONS CENTER — Product Portfolio with Filters & View Switcher
  // ==========================================================================
  applications: {
    title: 'Applications Center',
    render: async (stage, { api, app }) => {
      let apps = [];
      try {
        const res = await api.get('/applications');
        if (res && Array.isArray(res.applications)) apps = res.applications;
      } catch {}

      let filterStage = app.viewState?.appsFilter || 'ALL';
      let viewMode = app.viewState?.appsViewMode || 'grid';

      const paint = () => {
        app.viewState.appsFilter = filterStage;
        app.viewState.appsViewMode = viewMode;
        const filtered = apps.filter(a => {
          const stg = a.serviceStage || 'PUBLISHED';
          if (filterStage === 'PUBLISHED') return stg !== 'DEVELOPMENT';
          if (filterStage === 'DEVELOPMENT') return stg === 'DEVELOPMENT';
          return true;
        });

        stage.innerHTML = `
          <div class="aura-grid aura-view-enter">
            <div class="aura-card span-12" style="padding:14px 18px;">
              <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
                <div class="aura-segmented" id="apps-filter">
                  <button type="button" class="aura-seg-btn ${filterStage === 'ALL' ? 'active' : ''}" data-f="ALL">Todos (${apps.length})</button>
                  <button type="button" class="aura-seg-btn ${filterStage === 'PUBLISHED' ? 'active' : ''}" data-f="PUBLISHED">Produção (${apps.filter(a => a.serviceStage !== 'DEVELOPMENT').length})</button>
                  <button type="button" class="aura-seg-btn ${filterStage === 'DEVELOPMENT' ? 'active' : ''}" data-f="DEVELOPMENT">Desenvolvimento (${apps.filter(a => a.serviceStage === 'DEVELOPMENT').length})</button>
                </div>
                <div class="aura-segmented" id="apps-view-mode">
                  <button type="button" class="aura-seg-btn ${viewMode === 'grid' ? 'active' : ''}" data-m="grid">Grade</button>
                  <button type="button" class="aura-seg-btn ${viewMode === 'compact' ? 'active' : ''}" data-m="compact">Compacta</button>
                </div>
              </div>
            </div>

            ${viewMode === 'grid' ? filtered.map((a, i) => {
              const healthy = a.status === 'HEALTHY';
              const isDev = a.serviceStage === 'DEVELOPMENT';
              const pillCls = healthy ? 'jade' : (isDev ? 'iris' : 'crimson');
              return `
                <div class="aura-card elevated interactive span-4 span-md-6" data-app-i="${i}">
                  <div class="aura-card-head">
                    <span class="aura-pill ${isDev ? 'iris' : 'muted'}">${isDev ? 'DEV' : 'PROD'}</span>
                    <span class="aura-pill ${pillCls}">${esc(a.status || 'UNKNOWN')}</span>
                  </div>
                  <div style="display:flex; align-items:center; gap:12px;">
                    ${appBrandBadge(a.name, a.id)}
                    <div style="min-width:0;">
                      <div style="font-size:15.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</div>
                      <div class="aura-sub" style="margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.url || '')}</div>
                    </div>
                  </div>
                  <div style="display:flex; justify-content:space-between; margin-top:14px; padding-top:10px; border-top:1px solid var(--aura-border); font-size:12px;" class="aura-mono">
                    <span style="color:var(--aura-glacier);">${a.latencyMs != null ? `${a.latencyMs} ms` : 'N/D'}</span>
                    <span style="color:var(--aura-muted);">HTTP ${a.httpCode ?? 'N/D'}</span>
                    <span style="color:${a.tlsExpiryDays != null && a.tlsExpiryDays < 15 ? 'var(--aura-amber)' : 'var(--aura-jade)'};">${a.tlsExpiryDays != null ? `TLS ${a.tlsExpiryDays}d` : 'TLS N/D'}</span>
                  </div>
                </div>
              `;
            }).join('') : `
              <div class="aura-card span-12">
                <table class="aura-table">
                  <thead><tr><th>Aplicação</th><th>Ambiente</th><th>Estado</th><th>HTTP</th><th>Latência</th><th>TLS</th></tr></thead>
                  <tbody>
                    ${filtered.map((a, i) => `
                      <tr style="cursor:pointer;" data-app-i="${i}">
                        <td style="font-weight:600;">${esc(a.name)}</td>
                        <td><span class="aura-pill ${a.serviceStage === 'DEVELOPMENT' ? 'iris' : 'muted'}">${esc(a.serviceStage || 'PUBLISHED')}</span></td>
                        <td><span class="aura-pill ${a.status === 'HEALTHY' ? 'jade' : (a.serviceStage === 'DEVELOPMENT' ? 'amber' : 'crimson')}">${esc(a.status)}</span></td>
                        <td class="aura-mono">${esc(a.httpCode ?? 'N/D')}</td>
                        <td class="aura-mono">${a.latencyMs != null ? `${a.latencyMs} ms` : 'N/D'}</td>
                        <td class="aura-mono">${a.tlsExpiryDays != null ? `${a.tlsExpiryDays}d` : 'N/D'}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </div>
        `;

        stage.querySelectorAll('#apps-filter .aura-seg-btn').forEach(b => b.addEventListener('click', () => { filterStage = b.dataset.f; paint(); }));
        stage.querySelectorAll('#apps-view-mode .aura-seg-btn').forEach(b => b.addEventListener('click', () => { viewMode = b.dataset.m; paint(); }));
        stage.querySelectorAll('[data-app-i]').forEach(el => {
          el.addEventListener('click', async () => {
            const a = filtered[Number(el.dataset.appI)];
            if (!a) return;
            const loadDetail = async (range = '24h') => {
              stage.innerHTML = `<div class="aura-card" style="padding:28px; text-align:center;" class="aura-sub">Carregando inteligência individual de ${esc(a.name)} (${range})...</div>`;
              let det = null;
              try { det = await api.get(`/applications/${encodeURIComponent(a.id)}/details?range=${encodeURIComponent(range)}`); } catch {}
              renderApplicationDetail(stage, det || { application: a, metrics: {}, series: {} }, {
                range,
                charts: app.charts,
                onRangeChange: (nextRange) => loadDetail(nextRange),
                onBack: () => paint(),
                onNavigate: (v) => app.navigate(v)
              });
            };
            loadDetail('24h');
          });
        });
      };
      paint();
    }
  },

  // ==========================================================================
  // 6. DEVOPS COMMAND — GitHub ALL Auto-Discovery & Honest CI vs DORA Separation
  // ==========================================================================
  devops: {
    title: 'DevOps Command',
    render: async (stage, { api, app }) => {
      let d = {};
      try { d = await api.get('/devops') || {}; } catch {}
      const configured = Boolean(d.configured);
      const src = configured ? 'LIVE_API' : (d.source || 'UNAVAILABLE');
      const pipelines = Array.isArray(d.pipelines) ? d.pipelines : [];
      const discoveredCount = d.discoveredReposCount ?? (Array.isArray(d.repositories) ? d.repositories.length : 0);
      const isAllMode = d.repoMode === 'ALL';
      const dora = d.dora || {};
      const ci = dora.ciMetrics || {};
      const alerts = Array.isArray(ci.failureAlerts) ? ci.failureAlerts : [];

      let catFilter = 'ALL'; // ALL | PRODUCTION | DEVELOPMENT | DEPENDABOT
      let searchRepo = '';

      const paint = () => {
        const shown = pipelines.filter(w => {
          if (catFilter !== 'ALL' && (w.category || 'DEVELOPMENT') !== catFilter) return false;
          if (searchRepo) {
            const q = searchRepo.toLowerCase();
            if (!String(w.repository || w.repo || '').toLowerCase().includes(q) && !String(w.workflow || '').toLowerCase().includes(q)) return false;
          }
          return true;
        });

        stage.innerHTML = `
          <div class="aura-grid aura-view-enter">
            <div class="aura-card hero-accent span-12">
              <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
                <div>
                  <div style="font-size:18px; font-weight:700;">GitHub Actions · Pipelines Reais & Qualidade de CI</div>
                  <div class="aura-sub" style="margin-top:3px;">${configured ? `Conectado via API GitHub · Escopo ${isAllMode ? 'ALL (Auto-Descoberta Públicos, Privados e Futuros)' : 'Projetos Selecionados'} · Rate limit: ${d.rateLimitRemaining ?? 'N/D'}` : 'Integração aguardando PAT fine-grained read-only. Zero pipelines sintéticas.'}</div>
                </div>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  ${configured ? `<span class="aura-pill ${isAllMode ? 'jade' : 'iris'}">${isAllMode ? `ALL · ${discoveredCount} REPOS` : `${discoveredCount} REPOS`}</span>` : ''}
                  ${sourcePill(src)}
                  ${app.currentUser?.role === 'ADMIN' ? `<button type="button" class="aura-btn primary" id="devops-open-studio" style="min-height:36px; font-size:12px;">${configured ? 'Gerenciar no Studio' : 'Configurar GitHub no Studio'}</button>` : ''}
                </div>
              </div>
            </div>

            ${alerts.length > 0 ? `
              <div class="aura-card span-12" style="padding:12px 16px; border-color:rgba(251,113,133,0.45); background:rgba(251,113,133,0.08);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                  <div><strong>Alertas de Falha de CI (${alerts.length}):</strong> ${alerts.slice(0, 3).map(a => `${esc(a.repository)} (${esc(a.category)})`).join(' · ')}</div>
                  <span class="aura-pill crimson">ATENÇÃO CI</span>
                </div>
              </div>
            ` : ''}

            <div class="aura-card elevated span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Repositórios Autorizados</span>${sourcePill(src)}</div><div class="aura-kpi">${discoveredCount}</div><div class="aura-sub">${pipelines.length} run(s) de CI observados</div></div>
            <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Taxa de Sucesso CI</span><span class="aura-pill glacier">CI</span></div><div class="aura-kpi">${ci.ciSuccessRatePct != null ? `${ci.ciSuccessRatePct}%` : 'N/D'}</div><div class="aura-sub">${ci.succeededRuns ?? 0} OK · ${ci.failedRuns ?? 0} falhas</div></div>
            <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Duração Média CI</span><span class="aura-pill iris">CI</span></div><div class="aura-kpi">${ci.avgDurationSec != null ? `${ci.avgDurationSec}s` : 'N/D'}</div><div class="aura-sub">Prod ${ci.byCategory?.PRODUCTION ?? 0} · Dev ${ci.byCategory?.DEVELOPMENT ?? 0} · Bot ${ci.byCategory?.DEPENDABOT ?? 0}</div></div>
            <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Métricas DORA</span><span class="aura-pill muted">UNAVAILABLE</span></div><div class="aura-kpi-sm">N/D</div><div class="aura-sub">CI ≠ Deployments · Sem DORA sintético</div></div>

            <div class="aura-card span-12">
              <div class="aura-card-head" style="flex-wrap:wrap; gap:10px;">
                <span class="aura-card-title">${icon('devops', 16)} Pipelines GitHub Actions (${shown.length})</span>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                  <div class="aura-segmented">
                    ${[
                      ['ALL', `Todos (${pipelines.length})`],
                      ['PRODUCTION', `Produção (${ci.byCategory?.PRODUCTION ?? 0})`],
                      ['DEVELOPMENT', `Dev (${ci.byCategory?.DEVELOPMENT ?? 0})`],
                      ['DEPENDABOT', `Dependabot (${ci.byCategory?.DEPENDABOT ?? 0})`]
                    ].map(([k, lbl]) => `<button type="button" data-dev-cat="${k}" class="aura-seg-btn ${catFilter === k ? 'active' : ''}">${lbl}</button>`).join('')}
                  </div>
                  <input id="dev-search" class="aura-input" placeholder="Filtrar repo/workflow..." value="${esc(searchRepo)}" style="width:180px; padding:6px 10px;">
                </div>
              </div>
              <table class="aura-table">
                <thead><tr><th>Repositório</th><th>Categoria</th><th>Branch</th><th>Workflow</th><th>Status</th><th>Atualizado</th></tr></thead>
                <tbody>
                  ${shown.length > 0 ? shown.map(w => `
                    <tr>
                      <td style="font-weight:600;">
                        ${w.htmlUrl ? `<a href="${esc(w.htmlUrl)}" target="_blank" rel="noopener" style="color:var(--aura-glacier); text-decoration:none;">${esc(w.repository || w.repo || w.name)}</a>` : esc(w.repository || w.repo || w.name)}
                        ${w.private ? '<span class="aura-pill muted" style="font-size:9px; margin-left:4px;">PRIV</span>' : ''}
                      </td>
                      <td><span class="aura-pill ${w.category === 'PRODUCTION' ? 'jade' : (w.category === 'DEPENDABOT' ? 'amber' : 'iris')}">${esc(w.category || 'DEV')}</span></td>
                      <td class="aura-mono">${esc(w.branch || w.head_branch || 'N/D')}</td>
                      <td>${esc(w.workflow || w.name || 'CI')}</td>
                      <td><span class="aura-pill ${(w.conclusion === 'success' || w.status === 'SUCCESS') ? 'jade' : ((w.conclusion === 'failure' || w.status === 'FAILURE') ? 'crimson' : 'amber')}">${esc((w.conclusion || w.status || 'N/D').toUpperCase())}</span></td>
                      <td class="aura-sub">${esc(w.updatedAt ? new Date(w.updatedAt).toLocaleString('pt-BR') : 'N/D')}</td>
                    </tr>
                  `).join('') : `<tr><td colspan="6" class="aura-sub" style="text-align:center; padding:24px;">${configured ? 'Nenhuma execução de CI corresponde ao filtro selecionado.' : 'Nenhum PAT GitHub configurado. Cadastre em Configurações → Integration Studio.'}</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
        stage.querySelector('#devops-open-studio')?.addEventListener('click', () => app.navigate('settings'));
        stage.querySelectorAll('[data-dev-cat]').forEach(b => b.addEventListener('click', () => { catFilter = b.dataset.devCat; paint(); }));
        stage.querySelector('#dev-search')?.addEventListener('input', (e) => { searchRepo = e.target.value; paint(); });
      };
      paint();
    }
  },

  // ==========================================================================
  // 7. AI OFFICE — Animated Lightweight SVG/CSS Multi-Agent Virtual Office
  // ==========================================================================
  ai: {
    title: 'AI Office',
    render: async (stage, { api, app }) => {
      let data = { providers: [], officeAgents: [], recentEvents: [], stats: {} };
      try { data = await api.get('/ai/office') || data; } catch {}
      renderUltimateAiOffice(stage, data, {
        api,
        onNavigate: (v) => app.navigate(v),
        onRefresh: () => app.navigate('ai')
      });
    }
  },

  // ==========================================================================
  // 8. BUSINESS INTELLIGENCE (Fixed Endpoint /business + Working Privacy Mask)
  // ==========================================================================
  bi: {
    title: 'Business Intelligence',
    render: async (stage, { api, kiosk, app }) => {
      let data = {};
      try { data = await api.get('/business') || {}; } catch {}
      const src = data.source || data.telemetrySource || 'UNAVAILABLE';
      const masked = kiosk ? kiosk.isFinancialMasked : true;
      const cls = masked ? 'financial-sensitive financial-mask' : 'financial-sensitive revealed';
      const sysList = Array.isArray(data.systems) ? data.systems : [];

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card hero-accent span-12" style="flex-direction:row; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:12px;">
              ${icon('eye', 20)}
              <div>
                <div style="font-size:16px; font-weight:700;">Indicadores Executivos · Privacidade Protegida</div>
                <div class="aura-sub">Privacy Masking ativo por padrão no iPad 24/7 · Origem: <strong>${esc(src)}</strong> · Zero duplicação de ERPs</div>
              </div>
            </div>
            <button type="button" class="aura-btn primary" id="aura-bi-mask-btn">${masked ? 'Revelar Valores' : 'Ocultar Valores'}</button>
          </div>
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">MRR Agregado</span>${sourcePill(src)}</div><div class="aura-kpi ${cls}">${esc(data.revenue?.mrr ?? data.mrr ?? 'N/D')}</div><div class="aura-sub">Conector ERP somente-leitura pendente</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Parceiros Ativos</span></div><div class="aura-kpi ${cls}">${esc(data.partners?.active ?? data.activePartners ?? 'N/D')}</div><div class="aura-sub">RoboLed Partner · Sem dados fictícios</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">ARR Projetado</span></div><div class="aura-kpi ${cls}">${esc(data.revenue?.arr ?? data.arr ?? 'N/D')}</div><div class="aura-sub">Exibe apenas dados agregados reais</div></div>
          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('apps', 16)} Ecossistema Empresarial Supervisionado</span><button type="button" class="aura-btn" id="bi-open-apps" style="min-height:34px; font-size:12px;">Abrir Applications Center</button></div>
            <div class="aura-list">
              ${sysList.length > 0 ? sysList.map(s => `<div class="aura-list-row"><span style="font-weight:600;">${esc(s.name)}</span>${sourcePill(s.source || src)}</div>`).join('') : `
                <div class="aura-list-row"><span>RoboLed Partner (Website, Cotação, Contrato, Marketing, Gestão)</span><span class="aura-pill glacier">Disponibilidade HTTPS Monitorada</span></div>
                <div class="aura-list-row"><span>AutoDetail ERP / Bruno Wash</span><span class="aura-pill glacier">Disponibilidade HTTPS Monitorada</span></div>
                <div class="aura-list-row"><span>GrowthOS & Portfólio Luan Chaves</span><span class="aura-pill muted">Supervisão de Saúde Ativa</span></div>
              `}
            </div>
          </div>
        </div>
      `;
      stage.querySelector('#aura-bi-mask-btn')?.addEventListener('click', (e) => {
        const nowMasked = kiosk?.toggleFinancialMask();
        e.currentTarget.textContent = nowMasked ? 'Revelar Valores' : 'Ocultar Valores';
      });
      stage.querySelector('#bi-open-apps')?.addEventListener('click', () => app.navigate('applications'));
    }
  },

  // ==========================================================================
  // 9. SOC (Fixed Contract: reads sec.runtimeSecurity.* + graceful KIOSK RBAC)
  // ==========================================================================
  soc: {
    title: 'Security Operations Center',
    render: async (stage, { api, app }) => {
      let sec = null;
      let rbacBlocked = false;
      try {
        sec = await api.get('/security');
      } catch (err) {
        if (String(err?.message).includes('403')) rbacBlocked = true;
      }

      if (rbacBlocked) {
        stage.innerHTML = `
          <div class="aura-grid aura-view-enter">
            <div class="aura-card hero-accent span-12" style="padding:24px;">
              <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px;">
                <div>
                  <div style="font-size:18px; font-weight:700;">SOC · Acesso Restrito a OPERATOR / ADMIN</div>
                  <div class="aura-sub" style="margin-top:4px;">Sua sessão atual (${esc(app.currentUser?.role || 'KIOSK')}) possui proteção RBAC que impede a leitura de trilhas de auditoria administrativas.</div>
                </div>
                <button type="button" class="aura-btn primary" id="soc-switch-admin">Entrar como ADMIN</button>
              </div>
            </div>
          </div>
        `;
        stage.querySelector('#soc-switch-admin')?.addEventListener('click', () => app.logoutAndLock());
        return;
      }

      const rt = sec?.runtimeSecurity || {};
      const fSum = sec?.findingsSummary || {};
      const logs = Array.isArray(sec?.recentAuditLogs) ? sec.recentAuditLogs : [];

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">PKI & TLS</span><span class="aura-pill jade">VERIFICADO</span></div><div class="aura-kpi-sm" style="color:var(--aura-jade);">CA + CRL DER</div><div class="aura-sub">TLS Pinning: ${rt.tlsPinningConfigured ? 'Ativo' : 'Pendente'} · ca.key isolada</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Sessões PG16</span>${sourcePill(sec?.runtimeControlsSource || 'LIVE_API')}</div><div class="aura-kpi">${esc(rt.activeSessionsCount ?? 'N/D')}</div><div class="aura-sub">HttpOnly + SameSite=Strict</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Agentes Pareados</span></div><div class="aura-kpi">${esc(rt.pairedDevicesCount ?? 'N/D')}</div><div class="aura-sub">${rt.onlineDevicesCount ?? 0} online · Read-only ${rt.readOnlyActionsMode ? 'ON' : 'OFF'}</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Achados Auditoria</span><span class="aura-pill muted">HISTORICAL</span></div><div class="aura-kpi">${esc(fSum.open ?? 0)} <span style="font-size:14px;color:var(--aura-muted);">abertos</span></div><div class="aura-sub">${fSum.closed ?? 0} fechados · ${fSum.acceptedRisks ?? 0} aceitos</div></div>

          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('shield', 16)} Trilha de Auditoria PostgreSQL</span><span class="aura-pill glacier">${logs.length} eventos recentes</span></div>
            <table class="aura-table">
              <thead><tr><th>Horário</th><th>Ator</th><th>Ação</th><th>Recurso</th><th>Resultado</th></tr></thead>
              <tbody>
                ${logs.length > 0 ? logs.slice(0, 12).map(l => `
                  <tr>
                    <td class="aura-mono aura-sub">${esc(l.timestamp ? new Date(l.timestamp).toLocaleString('pt-BR') : 'N/D')}</td>
                    <td style="font-weight:600;">${esc(l.actor || 'system')}</td>
                    <td class="aura-mono">${esc(l.action || 'N/D')}</td>
                    <td>${esc(l.resource || 'N/D')}</td>
                    <td><span class="aura-pill ${(l.result === 'OK' || l.result === 'SUCCESS' || l.result === 'ALLOWED') ? 'jade' : 'amber'}">${esc(l.result || 'OK')}</span></td>
                  </tr>
                `).join('') : `<tr><td colspan="5" class="aura-sub" style="text-align:center;">Sem eventos de auditoria registrados.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 10. WORKSTATION CENTER (Fixed Contract: reads lastHeartbeatAt + Real ECharts Gauges)
  // ==========================================================================
  workstation: {
    title: 'Workstation Center',
    render: async (stage, { api, charts, app }) => {
      const [dRes, gRes] = await Promise.allSettled([api.get('/devices'), api.get('/gaming')]);
      const devices = dRes.status === 'fulfilled' && Array.isArray(dRes.value?.devices) ? dRes.value.devices : [];
      const gam = gRes.status === 'fulfilled' ? gRes.value : {};
      const gpu = gam?.gpu || {};
      const cpu = gam?.cpu || {};
      const ram = gam?.ram || {};

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card hero-accent span-12">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
              <div>
                <div style="font-size:18px; font-weight:700;">Workstation & Agentes Pareados</div>
                <div class="aura-sub" style="margin-top:3px;">Telemetria contínua via HTTPS estrito (Root CA privada) · Modo read-only protegido</div>
              </div>
              <button type="button" class="aura-btn primary" id="ws-open-gaming" style="min-height:36px; font-size:12px;">Abrir Cockpit Gamer</button>
            </div>
          </div>

          ${devices.length > 0 ? devices.map(d => {
            const on = d.status === 'ONLINE';
            const hbTs = d.lastHeartbeatAt || d.lastSeen || null;
            return `
              <div class="aura-card elevated span-6">
                <div class="aura-card-head">
                  <span class="aura-card-title">${icon('workstation', 16)} ${esc(d.name || d.id)}</span>
                  <span class="aura-pill ${on ? 'jade' : 'crimson'}">${esc(d.status || 'OFFLINE')}</span>
                </div>
                <div class="aura-kpi-sm">${esc(gpu.model || d.platform || 'Windows 11')}</div>
                <div class="aura-sub" style="margin-top:4px;">${esc((cpu.model || '').trim() || d.arch || 'x64')} · ${ram.totalGb != null ? `${ram.totalGb} GB RAM` : 'RAM N/D'}</div>
                <div class="aura-list" style="margin-top:12px;">
                  <div class="aura-list-row"><span>Identificador</span><span class="aura-mono">${esc(d.id)}</span></div>
                  <div class="aura-list-row"><span>Último Heartbeat</span><span class="aura-mono" id="ws-hb-${esc(d.id)}">${hbTs ? `${new Date(hbTs).toLocaleTimeString('pt-BR')} (${LivingInterfaceEngine.formatAge(hbTs)})` : 'N/D'}</span></div>
                  <div class="aura-list-row"><span>Política</span><span class="aura-pill amber">READ-ONLY</span></div>
                </div>
              </div>
            `;
          }).join('') : `<div class="aura-card span-6"><div class="aura-sub">Nenhuma workstation pareada.</div></div>`}

          <div class="aura-card elevated span-6">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('activity', 16)} Sensores Reais em Tempo Real</span>
              ${sourcePill(gam?.connected ? 'LIVE_AGENT' : 'UNAVAILABLE')}
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; align-items:center;">
              <div id="ws-gauge-cpu" class="aura-gauge-box" style="height:126px;"></div>
              <div id="ws-gauge-gpu" class="aura-gauge-box" style="height:126px;"></div>
            </div>
            <div class="aura-sub aura-mono" style="text-align:center; margin-top:6px;">
              GPU Temp: ${gpu.tempC != null ? `${gpu.tempC}°C` : 'N/D'} · RAM: ${ram.usagePct != null ? `${ram.usagePct}%` : 'N/D'} · VRAM: ${gpu.vramUsedGb != null ? `${gpu.vramUsedGb}/${gpu.vramTotalGb} GB` : 'N/D'}
            </div>
          </div>
        </div>
      `;

      charts.mount('ws-cpu', stage.querySelector('#ws-gauge-cpu'), charts.buildRadialGaugeOption({ value: cpu.usagePct, color: PALETTE.glacier, label: 'CPU', warnAt: 80, critAt: 92 }));
      charts.mount('ws-gpu', stage.querySelector('#ws-gauge-gpu'), charts.buildRadialGaugeOption({ value: gpu.usagePct, color: PALETTE.orchid, label: 'GPU', warnAt: 85, critAt: 96 }));
      stage.querySelector('#ws-open-gaming')?.addEventListener('click', () => app.navigate('gaming'));
    },
    updateInPlace: async (stage, { api, charts, signal }) => {
      try {
        const gam = await api.get('/gaming', { signal });
        charts.mount('ws-cpu', stage.querySelector('#ws-gauge-cpu'), charts.buildRadialGaugeOption({ value: gam?.cpu?.usagePct, color: PALETTE.glacier, label: 'CPU', warnAt: 80, critAt: 92 }));
        charts.mount('ws-gpu', stage.querySelector('#ws-gauge-gpu'), charts.buildRadialGaugeOption({ value: gam?.gpu?.usagePct, color: PALETTE.orchid, label: 'GPU', warnAt: 85, critAt: 96 }));
      } catch {}
    }
  },

  // ==========================================================================
  // 11. STREAMING CENTER (Fixed Contract: reads s.obs.* + Studio shortcut)
  // ==========================================================================
  streaming: {
    title: 'Streaming Center',
    render: async (stage, { api, app }) => {
      let s = {};
      try { s = await api.get('/streaming') || {}; } catch {}
      const obs = s.obs || {};
      const on = Boolean(obs.configured && obs.status === 'CONNECTED');
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card hero-accent span-12">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
              <div>
                <div style="font-size:18px; font-weight:700;">OBS Studio WebSocket v5 & Mídia</div>
                <div class="aura-sub" style="margin-top:3px;">${on ? 'Conectado ao OBS WebSocket v5 em modo supervisão.' : 'OBS Studio não instalado ou WebSocket v5 não vinculado ainda.'}</div>
              </div>
              <div style="display:flex; gap:8px; align-items:center;">
                ${sourcePill(on ? 'LIVE_API' : 'UNAVAILABLE')}
                ${app.currentUser?.role === 'ADMIN' ? `<button type="button" class="aura-btn primary" id="stream-open-studio" style="min-height:36px; font-size:12px;">Configurar OBS no Studio</button>` : ''}
              </div>
            </div>
          </div>
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">${icon('streaming', 16)} OBS Studio</span>${sourcePill(on ? 'LIVE_API' : 'UNAVAILABLE')}</div><div class="aura-kpi-sm">${on ? (obs.isStreaming ? 'AO VIVO' : 'STANDBY') : 'Não Configurado'}</div><div class="aura-sub">${esc(obs.error || 'Aguardando WebSocket v5')}</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Cena Ativa</span></div><div class="aura-kpi-sm">${esc(obs.activeScene ?? 'N/D')}</div><div class="aura-sub">Gravação: ${on ? (obs.isRecording ? 'ATIVA' : 'INATIVA') : 'N/D'}</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Política de Controle</span><span class="aura-pill amber">READ-ONLY</span></div><div class="aura-kpi-sm">Bloqueado</div><div class="aura-sub">Ações remotas exigem desbloqueio explícito</div></div>
        </div>
      `;
      stage.querySelector('#stream-open-studio')?.addEventListener('click', () => app.navigate('settings'));
    }
  },

  // ==========================================================================
  // 12. CONTROL DECK — Stream Deck, Core Audio, GSMTC Now Playing, NVIDIA Capture & Discord
  // ==========================================================================
  deck: {
    title: 'Control Deck & Mídia',
    render: async (stage, { api, app }) => {
      const [deckData, controlState, discordData] = await Promise.all([
        api.get('/streamdeck').catch(() => ({ pages: [] })),
        api.get('/control/state').catch(() => ({})),
        api.get('/discord').catch(() => ({}))
      ]);
      renderUltimateControlDeck(stage, {
        deckData,
        controlState,
        discordData,
        userRole: app.currentUser?.role || 'VIEWER',
        api,
        app,
        onNavigate: (v) => app.navigate(v)
      });
    },
    updateInPlace: async (stage, { api, signal }) => {
      try {
        const cs = await api.get('/control/state', { signal });
        if (cs) updateUltimateControlInPlace(stage, cs);
      } catch {}
    }
  },

  // ==========================================================================
  // 13. AUTOMATION CENTER
  // ==========================================================================
  automation: {
    title: 'Central de Automações',
    render: async (stage, { api }) => {
      let rules = [];
      try {
        const res = await api.get('/automations');
        rules = Array.isArray(res?.automations) ? res.automations : (Array.isArray(res?.rules) ? res.rules : []);
      } catch {}
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">Regras Ativas</span></div><div class="aura-kpi">${rules.filter(r => r.enabled).length}</div><div class="aura-sub">Persistidas em PostgreSQL 16</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Circuit Breaker</span><span class="aura-pill jade">ARMADO</span></div><div class="aura-kpi-sm" style="color:var(--aura-jade);">CLOSED</div><div class="aura-sub">Proteção contra loops e flapping</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Aprovação Humana</span><span class="aura-pill amber">OBRIGATÓRIA</span></div><div class="aura-kpi-sm">Read-Only</div><div class="aura-sub">Zero execuções destrutivas autônomas</div></div>
          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('automation', 16)} Regras Persistidas em PostgreSQL</span><span class="aura-pill glacier">${rules.length} regra(s)</span></div>
            ${rules.length > 0 ? `<div class="aura-list">${rules.map(r => `<div class="aura-list-row"><span style="font-weight:600;">${esc(r.name || r.id)}</span><span class="aura-pill ${r.enabled ? 'jade' : 'muted'}">${r.enabled ? 'ATIVA' : 'INATIVA'}</span></div>`).join('')}</div>`
            : `<div class="aura-sub" style="padding:24px; text-align:center;">Nenhuma regra de automação cadastrada em PostgreSQL. Regras configuradas via API ficam registradas e auditadas aqui.</div>`}
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 14. INCIDENT CENTER (Interactive Filters + Real Ack/Resolve + In-Place Update)
  // ==========================================================================
  incidents: {
    title: 'Central de Incidentes',
    render: async (stage, { api, app }) => {
      let incidents = [];
      let stats = {};
      try {
        const res = await api.get('/incidents');
        if (res) { incidents = Array.isArray(res.incidents) ? res.incidents : []; stats = res.stats || {}; }
      } catch {}
      let incFilter = app.viewState?.incFilter || 'OPEN'; // OPEN | ALL | RESOLVED

      const paint = () => {
        app.viewState.incFilter = incFilter;
        const open = incidents.filter(i => i.status !== 'RESOLVED');
        const resolved = incidents.filter(i => i.status === 'RESOLVED');
        const shown = incFilter === 'OPEN' ? open : (incFilter === 'RESOLVED' ? resolved : incidents);
        const p1 = open.filter(i => i.severity === 'P1_CRITICAL').length;
        const mttr = stats.mttrMinutes != null ? `${stats.mttrMinutes} min` : (stats.avgMttrMinutes != null ? `${stats.avgMttrMinutes} min` : 'N/D');

        stage.innerHTML = `
          <div class="aura-grid aura-view-enter">
            <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">Críticos (P1)</span></div><div class="aura-kpi" style="color:${p1 === 0 ? 'var(--aura-jade)' : 'var(--aura-crimson)'};">${p1}</div><div class="aura-sub">Indisponibilidades reais</div></div>
            <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Abertos (P1–P4)</span></div><div class="aura-kpi">${open.length}</div><div class="aura-sub">Deduplicados por origem</div></div>
            <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">MTTR & SLA</span></div><div class="aura-kpi-sm">${esc(mttr)}</div><div class="aura-sub">SLA: ${stats.slaCompliance != null ? `${stats.slaCompliance}%` : 'N/D'}</div></div>

            <div class="aura-card span-12">
              <div class="aura-card-head" style="flex-wrap:wrap;">
                <span class="aura-card-title">${icon('incidents', 16)} Fila de Incidentes PostgreSQL</span>
                <div class="aura-segmented" id="inc-filter-seg">
                  <button type="button" class="aura-seg-btn ${incFilter === 'OPEN' ? 'active' : ''}" data-if="OPEN">Abertos (${open.length})</button>
                  <button type="button" class="aura-seg-btn ${incFilter === 'RESOLVED' ? 'active' : ''}" data-if="RESOLVED">Resolvidos (${resolved.length})</button>
                  <button type="button" class="aura-seg-btn ${incFilter === 'ALL' ? 'active' : ''}" data-if="ALL">Todos (${incidents.length})</button>
                </div>
              </div>
              ${shown.length > 0 ? `<div class="aura-list">${shown.map(i => `
                <div class="aura-list-row">
                  <div><div style="font-weight:600;">${esc(i.title)}</div><div class="aura-sub aura-mono">${esc(i.severity)} · ${esc(i.source)} · ${esc(i.status)}</div></div>
                  <div style="display:flex; gap:8px;">
                    ${i.status !== 'RESOLVED' ? `<button type="button" class="aura-btn" data-ack="${esc(i.id)}" style="min-height:36px;">Reconhecer</button><button type="button" class="aura-btn primary" data-res="${esc(i.id)}" style="min-height:36px;">Resolver</button>` : `<span class="aura-pill jade">RESOLVED</span>`}
                  </div>
                </div>
              `).join('')}</div>` : `<div class="aura-sub" style="padding:24px; text-align:center;">Nenhum incidente nesta categoria. Monitoramento contínuo de 30s ativo.</div>`}
            </div>
          </div>
        `;

        stage.querySelectorAll('#inc-filter-seg .aura-seg-btn').forEach(b => b.addEventListener('click', () => { incFilter = b.dataset.if; paint(); }));
        stage.querySelectorAll('[data-ack]').forEach(b => b.addEventListener('click', async () => { await api.post(`/incidents/${encodeURIComponent(b.dataset.ack)}/ack`, {}); app.navigate('incidents'); }));
        stage.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', async () => { await api.post(`/incidents/${encodeURIComponent(b.dataset.res)}/resolve`, { notes: 'Resolvido via NEXUS AURA' }); app.navigate('incidents'); }));
      };
      paint();
    }
  },

  // ==========================================================================
  // 15. PERSONAL WORKSPACE — Trello-Style Kanban & Notes Persisted in PostgreSQL 16
  // ==========================================================================
  personal: {
    title: 'Personal Workspace · Kanban',
    render: async (stage, { api, app }) => {
      const loadKanban = async (boardId = null) => {
        const qs = boardId ? `?boardId=${encodeURIComponent(boardId)}` : '';
        const data = await api.get(`/personal/kanban${qs}`).catch(() => ({ boards: [], cards: [], notes: '' }));
        renderPersonalKanban(stage, data, {
          api,
          canWrite: app.currentUser?.role === 'ADMIN' || app.currentUser?.role === 'OPERATOR',
          onReload: (nextBoardId) => loadKanban(nextBoardId)
        });
      };
      await loadKanban(stage._kbBoardId || null);
    }
  },

  // ==========================================================================
  // 16. STUDIO & LIVING INTERFACE — Performance, Motion Intensity, Idle Experience & Rotation
  // ==========================================================================
  studio: {
    title: 'Estúdio & Living Interface',
    render: async (stage, { app }) => {
      const lp = app.living.prefs;
      const curPerf = app.perfProfile;
      const curCompact = document.body.classList.contains('aura-compact');
      const favCandidates = ['executive', 'infrastructure', 'gaming', 'applications', 'noc', 'soc'];

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card hero-accent span-12">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
              <div>
                <div style="font-size:18px; font-weight:700;">Living Interface Engine · Movimento, Performance & Estado Ocioso</div>
                <div class="aura-sub" style="margin-top:3px;">Pausa automaticamente quando a aba fica oculta, durante formulários/modais, ou com <code>prefers-reduced-motion</code>.</div>
              </div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="aura-btn primary" id="btn-launch-ambient">${icon('ambient', 16)} Abrir Display Ambiente</button>
                <button type="button" class="aura-btn" id="btn-reset-prefs">Restaurar Padrão</button>
              </div>
            </div>
          </div>

          <div class="aura-card elevated span-6">
            <div class="aura-card-head"><span class="aura-card-title">${icon('studio', 16)} Perfil de Performance (iPad A9)</span><span class="aura-pill glacier">${esc(curPerf.toUpperCase())}</span></div>
            <div class="aura-sub" style="margin-bottom:10px;">BALANCED é o padrão recomendado para operação 24/7 no iPad 5ª Geração (2 GB RAM).</div>
            <div class="aura-segmented" id="perf-picker">
              <button type="button" class="aura-seg-btn ${curPerf === 'high' ? 'active' : ''}" data-perf="high">HIGH</button>
              <button type="button" class="aura-seg-btn ${curPerf === 'balanced' ? 'active' : ''}" data-perf="balanced">BALANCED</button>
              <button type="button" class="aura-seg-btn ${curPerf === 'eco' ? 'active' : ''}" data-perf="eco">ECO</button>
            </div>

            <div style="margin-top:16px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span class="aura-sub">Intensidade de Movimento</span>
              <div class="aura-segmented" id="motion-picker">
                <button type="button" class="aura-seg-btn ${lp.motionIntensity === 'living' ? 'active' : ''}" data-mot="living">Viva</button>
                <button type="button" class="aura-seg-btn ${lp.motionIntensity === 'calm' ? 'active' : ''}" data-mot="calm">Calma</button>
                <button type="button" class="aura-seg-btn ${lp.motionIntensity === 'minimal' ? 'active' : ''}" data-mot="minimal">Mínima</button>
              </div>
            </div>

            <div style="margin-top:14px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span class="aura-sub">Densidade Visual</span>
              <div class="aura-segmented" id="density-picker">
                <button type="button" class="aura-seg-btn ${!curCompact ? 'active' : ''}" data-d="comfortable">Confortável</button>
                <button type="button" class="aura-seg-btn ${curCompact ? 'active' : ''}" data-d="compact">Compacta</button>
              </div>
            </div>
          </div>

          <div class="aura-card elevated span-6">
            <div class="aura-card-head"><span class="aura-card-title">${icon('ambient', 16)} Experiência Ociosa (Sem Interação)</span><span class="aura-pill ${lp.idleEnabled ? 'jade' : 'muted'}">${lp.idleEnabled ? `${lp.idleTimeoutSec}s` : 'Desativada'}</span></div>
            <div class="aura-list">
              <div class="aura-list-row">
                <span>Ativar modo ocioso automático</span>
                <button type="button" class="aura-btn ${lp.idleEnabled ? 'primary' : ''}" id="btn-toggle-idle" style="min-height:34px; padding:0 12px; font-size:12px;">${lp.idleEnabled ? 'Ativo' : 'Desativado'}</button>
              </div>
              <div class="aura-list-row" style="flex-wrap:wrap;">
                <span>Tempo de inatividade</span>
                <div class="aura-segmented" id="idle-timeout-picker">
                  <button type="button" class="aura-seg-btn ${lp.idleTimeoutSec === 30 ? 'active' : ''}" data-sec="30">30s</button>
                  <button type="button" class="aura-seg-btn ${lp.idleTimeoutSec === 60 ? 'active' : ''}" data-sec="60">60s</button>
                  <button type="button" class="aura-seg-btn ${lp.idleTimeoutSec === 120 ? 'active' : ''}" data-sec="120">120s</button>
                </div>
              </div>
              <div class="aura-list-row" style="flex-wrap:wrap;">
                <span>Ação ao ficar ocioso</span>
                <div class="aura-segmented" id="idle-action-picker">
                  <button type="button" class="aura-seg-btn ${lp.idleAction === 'ambient' ? 'active' : ''}" data-act="ambient">Relógio Ambiente</button>
                  <button type="button" class="aura-seg-btn ${lp.idleAction === 'rotate' ? 'active' : ''}" data-act="rotate">Rotacionar</button>
                  <button type="button" class="aura-seg-btn ${lp.idleAction === 'home' ? 'active' : ''}" data-act="home">Overview</button>
                </div>
              </div>
              <div class="aura-list-row">
                <span>Privacidade financeira automática no estado ocioso</span>
                <button type="button" class="aura-btn ${lp.idlePrivacyMask ? 'primary' : ''}" id="btn-toggle-idle-mask" style="min-height:34px; padding:0 12px; font-size:12px;">${lp.idlePrivacyMask ? 'Protegido' : 'Desligado'}</button>
              </div>
            </div>
          </div>

          <div class="aura-card span-12">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('overview', 16)} Rotação de Módulos Favoritos & Horário Noturno</span>
              <span class="aura-pill ${lp.autoRotate ? 'jade' : 'muted'}">${lp.autoRotate ? `A cada ${lp.rotateSeconds}s` : 'Rotação Manual'}</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${favCandidates.map(k => {
                  const active = (lp.favoriteModules || []).includes(k);
                  const cat = MODULE_CATALOG.find(m => m.key === k);
                  return `<button type="button" class="aura-btn ${active ? 'primary' : ''}" data-fav-mod="${k}" style="min-height:36px; padding:0 12px; font-size:12px;">${esc(cat?.label || k)}</button>`;
                }).join('')}
              </div>
              <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <button type="button" class="aura-btn ${lp.autoRotate ? 'primary' : ''}" id="btn-toggle-rotate" style="min-height:36px; font-size:12px;">${lp.autoRotate ? 'Pausar Rotação' : 'Ativar Rotação'}</button>
                <div class="aura-segmented" id="rot-sec-picker">
                  <button type="button" class="aura-seg-btn ${lp.rotateSeconds === 30 ? 'active' : ''}" data-rsec="30">30s</button>
                  <button type="button" class="aura-seg-btn ${lp.rotateSeconds === 45 ? 'active' : ''}" data-rsec="45">45s</button>
                  <button type="button" class="aura-seg-btn ${lp.rotateSeconds === 60 ? 'active' : ''}" data-rsec="60">60s</button>
                </div>
              </div>
            </div>
            <div class="aura-sub">Modo noturno programado: ${lp.nightStartHour}h–${lp.nightEndHour}h · Tocar em qualquer ponto da tela pausa imediatamente a rotação. Formulários, modais e Integration Studio nunca são interrompidos.</div>
          </div>
        </div>
      `;

      stage.querySelectorAll('#perf-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.setPerfProfile(b.dataset.perf); app.navigate('studio'); }));
      stage.querySelectorAll('#motion-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.living.savePrefs({ motionIntensity: b.dataset.mot }); app.navigate('studio'); }));
      stage.querySelectorAll('#density-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.setDensity(b.dataset.d); app.navigate('studio'); }));
      stage.querySelector('#btn-toggle-idle')?.addEventListener('click', () => { app.living.savePrefs({ idleEnabled: !lp.idleEnabled }); app.navigate('studio'); });
      stage.querySelector('#btn-toggle-idle-mask')?.addEventListener('click', () => { app.living.savePrefs({ idlePrivacyMask: !lp.idlePrivacyMask }); app.navigate('studio'); });
      stage.querySelectorAll('#idle-timeout-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.living.savePrefs({ idleTimeoutSec: Number(b.dataset.sec) }); app.navigate('studio'); }));
      stage.querySelectorAll('#idle-action-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.living.savePrefs({ idleAction: b.dataset.act }); app.navigate('studio'); }));
      stage.querySelectorAll('#rot-sec-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.living.savePrefs({ rotateSeconds: Number(b.dataset.rsec) }); app.navigate('studio'); }));
      stage.querySelectorAll('[data-fav-mod]').forEach(b => b.addEventListener('click', () => {
        const mod = b.dataset.favMod;
        const cur = new Set(lp.favoriteModules || []);
        if (cur.has(mod) && cur.size > 1) cur.delete(mod);
        else cur.add(mod);
        app.living.savePrefs({ favoriteModules: [...cur] });
        app.navigate('studio');
      }));
      stage.querySelector('#btn-launch-ambient')?.addEventListener('click', () => app.ambient.open());
      stage.querySelector('#btn-toggle-rotate')?.addEventListener('click', () => { app.living.savePrefs({ autoRotate: !lp.autoRotate }); app.navigate('studio'); });
      stage.querySelector('#btn-reset-prefs')?.addEventListener('click', () => {
        app.setPerfProfile('balanced');
        app.setDensity('comfortable');
        app.living.savePrefs({
          motionIntensity: 'living',
          idleEnabled: true,
          idleTimeoutSec: 60,
          idleAction: 'ambient',
          autoRotate: false,
          rotateSeconds: 45,
          idlePrivacyMask: true,
          favoriteModules: ['executive', 'infrastructure', 'gaming', 'applications']
        });
        app.navigate('studio');
      });
    }
  },

  settings: {
    title: 'Configurações & Integration Studio',
    render: async (stage, { api, kiosk, app }) => {
      const [readyRes, infRes, netRes, devRes, meRes] = await Promise.allSettled([
        api.get('/ready'), api.get('/infrastructure'), api.get('/network'), api.get('/devices'), api.get('/auth/me')
      ]);
      const ready = readyRes.status === 'fulfilled' ? readyRes.value : {};
      const nodes = infRes.status === 'fulfilled' && Array.isArray(infRes.value?.nodes) ? infRes.value.nodes : [];
      const net = netRes.status === 'fulfilled' ? netRes.value : {};
      const devices = devRes.status === 'fulfilled' && Array.isArray(devRes.value?.devices) ? devRes.value.devices : [];
      const me = meRes.status === 'fulfilled' ? meRes.value?.user : null;
      const pgOk = Boolean(ready?.postgresReady ?? ready?.ready);

      let activeSubTab = me?.role === 'ADMIN' ? 'integrations' : 'system';

      const paintSettings = async () => {
        stage.innerHTML = `
          <div class="aura-grid aura-view-enter">
            <div class="aura-card hero-accent span-12">
              <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
                <div>
                  <div style="font-size:18px; font-weight:700;">NEXUS AURA · Signature Edition</div>
                  <div class="aura-sub">Sessão: ${esc(me?.username || 'N/D')} (${esc(me?.role || 'N/D')}) · Modo: ${esc(ready?.mode || 'PRODUCTION')}</div>
                </div>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <div class="aura-segmented" id="settings-sub-tabs">
                    <button type="button" class="aura-seg-btn ${activeSubTab === 'integrations' ? 'active' : ''}" data-sub="integrations">Integration Studio</button>
                    <button type="button" class="aura-seg-btn ${activeSubTab === 'system' ? 'active' : ''}" data-sub="system">Sistema & PKI</button>
                  </div>
                  <span class="aura-pill ${pgOk ? 'jade' : 'crimson'}">PostgreSQL 16 ${pgOk ? 'OK' : 'OFFLINE'}</span>
                </div>
              </div>
            </div>

            ${activeSubTab === 'integrations' ? `<div id="integration-studio-mount" class="aura-grid span-12" style="padding:0;"></div>` : `
              <div class="aura-card span-6">
                <div class="aura-card-head"><span class="aura-card-title">${icon('server', 16)} Conectores Ativos</span></div>
                <div class="aura-list">
                  <div class="aura-list-row"><span>PostgreSQL 16</span><span class="aura-pill ${pgOk ? 'jade' : 'crimson'}">${pgOk ? 'CONNECTED' : 'DOWN'}</span></div>
                  <div class="aura-list-row"><span>Proxmox VE (${nodes.length} nós)</span><span class="aura-pill glacier">${nodes.filter(n => n.source === 'LIVE_API').length} LIVE_API / ${nodes.filter(n => n.source === 'LIVE_PROBE').length} PROBE</span></div>
                  <div class="aura-list-row"><span>UniFi SDN</span>${sourcePill(net?.telemetrySource)}</div>
                  <div class="aura-list-row"><span>Windows Agent</span><span class="aura-pill ${devices.some(d => d.status === 'ONLINE') ? 'jade' : 'amber'}">${devices.filter(d => d.status === 'ONLINE').length}/${devices.length} ONLINE</span></div>
                </div>
              </div>

              <div class="aura-card span-6">
                <div class="aura-card-head"><span class="aura-card-title">${icon('shield', 16)} Sessão, PKI & iPad A9 Performance</span></div>
                <div class="aura-list" style="margin-bottom:14px;">
                  <div class="aura-list-row"><span>Certificado Root CA</span><a href="/ca/nexus-root-ca.crt" style="color:var(--aura-glacier); font-weight:600; text-decoration:none;">Baixar .crt</a></div>
                  <div class="aura-list-row"><span>Lista de Revogação (DER)</span><a href="/ca/nexus-root-ca.crl" style="color:var(--aura-glacier); font-weight:600; text-decoration:none;">Baixar .crl</a></div>
                  <div class="aura-list-row">
                    <span>Modo iPad A9 Turbo (WebKit 16)</span>
                    <button type="button" class="aura-btn ${app.ipadTurbo ? 'primary' : ''}" id="set-ipad-turbo-btn" style="min-height:34px; padding:0 12px; font-size:12px;">${app.ipadTurbo ? 'ATIVO' : 'DESLIGADO'}</button>
                  </div>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="aura-btn primary" id="set-ready-btn">Testar /ready</button>
                  <button type="button" class="aura-btn" id="set-ping-ctrl-btn">Testar Controle PC</button>
                  <button type="button" class="aura-btn" id="set-export-diag-btn">Exportar Self-Health</button>
                  <button type="button" class="aura-btn" id="set-rotate-btn">Renovar Sessão</button>
                  <button type="button" class="aura-btn danger" id="set-logout-btn">Encerrar Sessão</button>
                </div>
                <div id="set-fb" class="aura-sub" style="margin-top:10px; color:var(--aura-jade);"></div>
              </div>

              <div class="aura-card span-12" id="set-self-health-card">
                <div class="aura-card-head">
                  <span class="aura-card-title">${icon('activity', 16)} NEXUS Self-Health & Diagnóstico Operacional (Sanitizado)</span>
                  <span class="aura-pill glacier">SW nexus-aura-v12</span>
                </div>
                <div id="set-self-health-body" class="aura-sub">Carregando diagnóstico sanitizado...</div>
              </div>
            `}
          </div>
        `;

        stage.querySelectorAll('#settings-sub-tabs .aura-seg-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            activeSubTab = btn.dataset.sub;
            paintSettings();
          });
        });

        if (activeSubTab === 'integrations') {
          const mount = stage.querySelector('#integration-studio-mount');
          if (mount) {
            await renderIntegrationStudio(mount, { api, app, currentUser: me });
          }
        } else {
          const fb = (msg) => { const el = stage.querySelector('#set-fb'); if (el) el.textContent = msg; };
          let latestDiag = null;
          const loadSelfHealth = async () => {
            const box = stage.querySelector('#set-self-health-body');
            if (!box) return;
            try {
              const t0 = performance.now();
              const d = await api.get('/diagnostics/self-health');
              const apiMs = Math.round(performance.now() - t0);
              latestDiag = { ...d, frontend: { swCache: 'nexus-aura-v12', ipadTurbo: app.ipadTurbo, perfProfile: app.perfProfile, sseConnected: app.stream.isConnected, apiLatencyMs: apiMs } };
              const ws = d.workstation || {};
              box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                  <div class="aura-list-row"><span>Backend / DB</span><span class="aura-mono">v${esc(d.backend?.version)} · ${esc(d.backend?.dbEngine)}</span></div>
                  <div class="aura-list-row"><span>SSE / Latência API</span><span class="aura-mono">${app.stream.isConnected ? 'LIVE' : 'OFFLINE'} · ${apiMs} ms</span></div>
                  <div class="aura-list-row"><span>Windows Agent</span><span class="aura-mono">${ws.connected ? 'ONLINE' : 'OFFLINE'} · v${esc(ws.agentVersion || 'legacy')}</span></div>
                  <div class="aura-list-row"><span>Canal de Controle</span><span class="aura-pill ${ws.controlChannelReady ? 'jade' : 'amber'}">${ws.controlChannelReady ? 'PRONTO' : 'BLOQUEADO'}</span></div>
                  <div class="aura-list-row"><span>Comandos Pendentes / RTT</span><span class="aura-mono">${ws.pendingCommands ?? 0} · ${ws.avgResponseMs != null ? `${ws.avgResponseMs} ms` : 'N/D'}</span></div>
                  <div class="aura-list-row"><span>PresentMon ETW</span><span class="aura-mono">${esc(ws.presentMon?.state || 'UNAVAILABLE')}</span></div>
                </div>
                <div class="aura-sub" style="margin-top:8px;">
                  Sensores disponíveis (${(ws.availableSensors || []).length}): ${esc((ws.availableSensors || []).join(', ') || 'Nenhum')} ·
                  Indisponíveis (${(ws.unavailableSensors || []).length}): ${esc((ws.unavailableSensors || []).join(', ') || 'Nenhum')}
                </div>
                ${ws.presentMon?.remediation ? `<div class="aura-sub" style="margin-top:6px; color:var(--aura-amber);">PresentMon: ${esc(ws.presentMon.remediation)}</div>` : ''}
              `;
            } catch (err) {
              box.textContent = `Falha ao consultar diagnóstico: ${err.message}`;
            }
          };
          loadSelfHealth();

          stage.querySelector('#set-ipad-turbo-btn')?.addEventListener('click', () => {
            app.setIpadTurbo(!app.ipadTurbo);
            paintSettings();
          });
          stage.querySelector('#set-ready-btn')?.addEventListener('click', async () => {
            const r = await api.get('/ready');
            fb(`HTTP 200 — ready:${r.ready}, mode:${r.mode}`);
          });
          stage.querySelector('#set-ping-ctrl-btn')?.addEventListener('click', async () => {
            fb('Enviando ping seguro (action.control.ping) ao Windows Agent...');
            try {
              const r = await api.post('/control/dispatch', { actionKey: 'action.control.ping', params: {} });
              fb(`Canal de Controle: ${r.status} ${r.responseMs != null ? `(${r.responseMs} ms)` : ''} — ${r.message || r.error || ''}`);
              loadSelfHealth();
            } catch (err) {
              fb(`Erro no teste de controle: ${err.message}`);
            }
          });
          stage.querySelector('#set-export-diag-btn')?.addEventListener('click', () => {
            if (!latestDiag) return fb('Aguarde o carregamento do Self-Health.');
            const blob = new Blob([JSON.stringify(latestDiag, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `nexus-self-health-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            fb('Relatório sanitizado exportado (zero tokens/senhas/IPs).');
          });
          stage.querySelector('#set-rotate-btn')?.addEventListener('click', async () => {
            const r = await api.post('/auth/refresh', {});
            if (r?.refreshed) {
              app.stream.connect();
              fb(`Sessão rotacionada com sucesso.`);
            }
          });
          stage.querySelector('#set-logout-btn')?.addEventListener('click', () => app.logoutAndLock());
        }
      };

      await paintSettings();
    }
  }
};
