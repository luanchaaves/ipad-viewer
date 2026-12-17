/**
 * NEXUS AURA — Complete 16-Module Signature Edition View Suite
 * Cohesive Obsidian/Midnight/Iris/Glacier/Orchid/Jade/Amber/Pearl Design System.
 * Zero emojis, zero synthetic data in PRODUCTION, full real interactivity & Slide-Over Detail Sheets.
 */
import { icon } from './icons.js';
import { PALETTE } from './charts.js';
import { renderIntegrationStudio } from './studio-integrations.js';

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

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <!-- HERO BAND: Greeting + Single Desk Clock + Apple Fitness Concentric Rings -->
          <div class="aura-card hero-accent span-12" style="padding:14px 20px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap;">
              <div style="min-width:220px;">
                <div class="aura-hero-greeting" style="font-size:24px;">${greetingPt()}</div>
                <div class="aura-sub" style="margin-top:3px;">${datePt()} · ${liveApiNodes.length}/${nodes.length} Proxmox LIVE_API · PostgreSQL 16</div>
              </div>

              <div style="display:flex; align-items:center; gap:18px; margin-left:auto;">
                <div style="text-align:right;">
                  <div class="aura-hero-clock" id="aura-hero-clock" style="font-size:40px;">${clockStr}</div>
                  <div style="margin-top:5px; display:flex; justify-content:flex-end; gap:8px;">
                    <span class="aura-pill ${healthVal != null && healthVal >= 80 ? 'jade' : 'amber'}">${healthVal != null ? `${healthVal}% Operacional` : 'Coleta Ativa'}</span>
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
                <button type="button" class="aura-seg-btn active" data-points="15">15m</button>
                <button type="button" class="aura-seg-btn" data-points="30">30m</button>
                <button type="button" class="aura-seg-btn" data-points="60">1h</button>
              </div>
            </div>
            <div id="exec-main-chart" style="flex:1; width:100%; min-height:166px;"></div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px; font-size:11px; color:var(--aura-muted);">
              <span>RAM Média Proxmox (Iris) · CPU Média Proxmox (Glacier)</span>
              <span class="aura-mono">${history.length} amostra(s) real(is)</span>
            </div>
          </div>

          <!-- COMPANION RIGHT (5 cols): Proxmox Fleet + PC Gamer Ambient Tile -->
          <div class="span-5" style="display:flex; flex-direction:column; gap:var(--gap);">
            <div class="aura-card" style="flex:1;">
              <div class="aura-card-head" style="margin-bottom:8px;">
                <span class="aura-card-title">${icon('server', 16)} Hypervisors Proxmox</span>
                <span class="aura-pill glacier">${onlineNodes.length} / ${nodes.length} Online</span>
              </div>
              <div class="aura-list" style="gap:6px;">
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
                        <div class="aura-sub aura-mono" style="font-size:11px; margin-top:2px;">${isApi ? `CPU ${cpuStr} · RAM ${memStr}` : `Porta 8006 · ${n.latencyMs != null ? `${n.latencyMs} ms` : 'N/D'}`}</div>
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
                <span class="aura-pill ${gam.connected ? 'jade' : 'muted'}">${gam.connected ? (gam.activeGame || 'Sessão Ociosa') : 'Offline'}</span>
              </div>
              <div style="display:flex; align-items:baseline; justify-content:space-between; gap:12px;">
                <div class="aura-kpi" style="color:var(--aura-orchid);">${esc(gpuTemp)}</div>
                <div style="text-align:right;">
                  <div style="font-size:13px; font-weight:600;">${esc(gam.gpu?.model || 'RTX 4060')}</div>
                  <div class="aura-sub aura-mono">GPU ${gpuLoad != null ? `${gpuLoad}%` : 'N/D'} · CPU ${cpuLoad != null ? `${cpuLoad}%` : 'N/D'}</div>
                </div>
              </div>
              <div class="aura-bar-track" style="margin-top:10px;">
                <div class="aura-bar-fill" style="width:${gpuLoad ?? 0}%; background:linear-gradient(90deg, var(--aura-orchid), var(--aura-iris));"></div>
              </div>
            </div>
          </div>

          <!-- SECONDARY EDITORIAL ROW: Applications, UniFi Network, Incidents & Timeline -->
          <div class="aura-card interactive span-4 span-md-6" data-nav="applications">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('apps', 15)} Aplicações Publicadas</span>
              <span class="aura-pill jade">${healthyPub.length}/${pubApps.length} Saudáveis</span>
            </div>
            <div class="aura-kpi" style="color:var(--aura-jade);">${healthyPub.length} <span style="font-size:16px; color:var(--aura-muted); font-weight:500;">/ ${pubApps.length} prod</span></div>
            <div class="aura-sub" style="margin-top:6px;">Latência média ${avgAppLat != null ? `${avgAppLat} ms` : 'N/D'} · ${apps.length - pubApps.length} em dev</div>
          </div>

          <div class="aura-card interactive span-4 span-md-6" data-nav="noc">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('network', 15)} Rede UniFi SDN</span>
              ${sourcePill(netSrc)}
            </div>
            <div class="aura-kpi-sm" style="margin-top:4px; color:${netSrc === 'LIVE_API' ? 'var(--aura-glacier)' : 'var(--aura-amber)'};">
              ${net.metrics?.internetLatencyMs != null ? `${net.metrics.internetLatencyMs} ms WAN` : 'Aguardando API'}
            </div>
            <div class="aura-sub" style="margin-top:8px;">USG-3P · US-16-150W · AC LR · ${net.segments?.length ?? 5} VLANs</div>
          </div>

          <div class="aura-card interactive span-4" data-nav="incidents">
            <div class="aura-card-head" style="margin-bottom:8px;">
              <span class="aura-card-title">${icon('incidents', 15)} Incidentes & Auditoria</span>
              <span class="aura-pill ${openInc === 0 ? 'jade' : 'crimson'}">${openInc} Abertos</span>
            </div>
            <div style="display:flex; align-items:baseline; justify-content:space-between;">
              <div class="aura-kpi" style="color:${openInc === 0 ? 'var(--aura-pearl)' : 'var(--aura-crimson)'};">${openInc}</div>
              <div class="aura-sub" style="text-align:right;">
                SLA: ${inc.stats?.slaCompliance != null ? `${inc.stats.slaCompliance}%` : 'N/D'}<br/>
                MTTR: ${inc.stats?.mttrMinutes != null ? `${inc.stats.mttrMinutes} min` : 'N/D'}
              </div>
            </div>
            ${auditEvents.length > 0 ? `<div class="aura-sub" style="margin-top:8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Último evento: ${esc(auditEvents[0].actor)} · ${esc(auditEvents[0].action)}</div>` : ''}
          </div>
        </div>
      `;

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
      const renderMainChart = (maxPts) => {
        const slice = history.slice(-maxPts);
        const chartEl = stage.querySelector('#exec-main-chart');
        if (slice.length === 0) {
          chartEl.innerHTML = `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--aura-muted);font-size:13px;">Aguardando primeiras amostras reais de telemetria...</div>`;
          return;
        }
        const labels = slice.map(s => fmtTime(s.ts));
        charts.mount('exec-area', chartEl, charts.buildAreaSeriesOption({
          labels,
          ySuffix: '%',
          series: [
            { name: 'RAM Proxmox (%)', color: PALETTE.iris, data: slice.map(s => s.ramPct) },
            { name: 'CPU Proxmox (%)', color: PALETTE.glacier, data: slice.map(s => s.cpuPct) }
          ]
        }));
      };
      renderMainChart(15);

      stage.querySelectorAll('#exec-range-seg .aura-seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          stage.querySelectorAll('#exec-range-seg .aura-seg-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          renderMainChart(Number(btn.dataset.points) || 15);
        });
      });

      // Interactive tap-to-inspect Proxmox hosts
      stage.querySelectorAll('[data-host-idx]').forEach(row => {
        row.addEventListener('click', () => {
          const n = nodes[Number(row.dataset.hostIdx)];
          if (n) openHostDetailSheet(app, n);
        });
      });
      stage.querySelector('#exec-gaming-tile')?.addEventListener('click', () => app.navigate('gaming'));
      stage.querySelectorAll('[data-nav]').forEach(card => {
        card.addEventListener('click', () => app.navigate(card.dataset.nav));
      });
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
                  <div id="infra-cpu-${idx}" style="height:112px;"></div>
                  <div id="infra-ram-${idx}" style="height:112px;"></div>
                </div>

                <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--aura-muted); padding-top:10px; border-top:1px solid var(--aura-border);">
                  <span>RAM: ${fmtGb(n.mem)} / ${fmtGb(n.maxmem)}</span>
                  <span>Uptime: ${esc(fmtUptime(n.uptime))}</span>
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
                ` : (!isApi ? `<div class="aura-sub" style="margin-top:10px;">Credencial PVEAuditor pendente — exibindo apenas alcance TCP (LIVE_PROBE).</div>` : '')}
              </div>
            `;
          }).join('')}
        </div>
      `;

      nodes.forEach((n, idx) => {
        const cpuPct = n.cpu != null ? Math.round((n.cpu <= 1 ? n.cpu * 100 : n.cpu) * 10) / 10 : null;
        const ramPct = (n.mem != null && n.maxmem) ? Math.round((n.mem / n.maxmem) * 1000) / 10 : null;
        charts.mount(`infra-cpu-${idx}`, stage.querySelector(`#infra-cpu-${idx}`), charts.buildRadialGaugeOption({ value: cpuPct, color: PALETTE.glacier, label: 'CPU' }));
        charts.mount(`infra-ram-${idx}`, stage.querySelector(`#infra-ram-${idx}`), charts.buildRadialGaugeOption({ value: ramPct, color: PALETTE.iris, label: 'RAM' }));
      });

      stage.querySelectorAll('[data-host-open]').forEach(el => {
        el.addEventListener('click', () => {
          const n = nodes[Number(el.dataset.hostOpen)];
          if (n) openHostDetailSheet(app, n);
        });
      });
    }
  },

  // ==========================================================================
  // 3. NOC & NETWORK — Interactive UniFi Topology + VLAN Matrix
  // ==========================================================================
  noc: {
    title: 'NOC & Rede UniFi',
    render: async (stage, { api, app }) => {
      let net = {};
      try { net = await api.get('/network') || {}; } catch {}
      const m = net.metrics || {};
      const src = net.telemetrySource || m.source || 'UNAVAILABLE';
      const segments = Array.isArray(net.segments) ? net.segments : [
        { vlan: 1, name: 'Gerenciamento', status: 'DOCUMENTED' },
        { vlan: 2, name: 'V_WIFI (iPad)', status: 'DOCUMENTED' },
        { vlan: 3, name: 'V_CFTV', status: 'DOCUMENTED' },
        { vlan: 4, name: 'V_LAB (NEXUS)', status: 'DOCUMENTED' },
        { vlan: 5, name: 'V_STUDIO', status: 'DOCUMENTED' }
      ];

      const devices = [
        { id: 'usg', name: 'FW-01 · USG-3P', role: 'Gateway / Firewall', metric: m.internetLatencyMs != null ? `WAN ${m.internetLatencyMs} ms` : 'Latência WAN N/D', color: PALETTE.iris },
        { id: 'sw',  name: 'SW-01 · US-16-150W', role: 'Switch PoE Core', metric: m.switchPoEUsageWatts != null ? `PoE ${m.switchPoEUsageWatts}W` : 'PoE N/D (Aguardando API)', color: PALETTE.glacier },
        { id: 'ap',  name: `AP-01 · ${m.apModel || 'AC LR'}`, role: 'Access Point Wi-Fi', metric: m.apClients != null ? `${m.apClients} Clientes` : 'Clientes N/D (Aguardando API)', color: PALETTE.jade }
      ];

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card hero-accent span-12">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('network', 16)} Topologia UniFi SDN · Equipamentos Reais</span>
              ${sourcePill(src)}
            </div>
            <div style="display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:16px; position:relative; padding:8px 0;">
              ${devices.map((d, idx) => `
                <div class="aura-card interactive" data-net-idx="${idx}" style="border-color:${d.color}44;">
                  <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
                    <span style="width:10px;height:10px;border-radius:50%;background:${d.color};"></span>
                    <span class="aura-sub">${esc(d.role)}</span>
                  </div>
                  <div style="font-size:16px; font-weight:700;">${esc(d.name)}</div>
                  <div class="aura-sub aura-mono" style="margin-top:6px; color:${d.color};">${esc(d.metric)}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="aura-card span-12">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('shield', 16)} Segmentação de VLANs</span>
              <span class="aura-pill muted">${segments.length} Segmentos</span>
            </div>
            <table class="aura-table">
              <thead><tr><th>VLAN</th><th>Segmento</th><th>Origem</th></tr></thead>
              <tbody>
                ${segments.map(s => `
                  <tr>
                    <td class="aura-mono">VLAN ${esc(s.vlan ?? s.id)}</td>
                    <td style="font-weight:600;">${esc(s.name)}</td>
                    <td>${sourcePill(src === 'LIVE_API' ? 'LIVE_API' : 'HISTORICAL')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      stage.querySelectorAll('[data-net-idx]').forEach(el => {
        el.addEventListener('click', () => {
          const d = devices[Number(el.dataset.netIdx)];
          app.openSheet({
            title: d.name,
            subtitle: d.role,
            badgeHtml: sourcePill(src),
            bodyHtml: `
              <div class="aura-card"><div class="aura-sub">Métrica Atual</div><div class="aura-kpi-sm" style="margin-top:6px;">${esc(d.metric)}</div></div>
              <div class="aura-sub">${src === 'LIVE_API' ? 'Telemetria coletada em tempo real do UniFi Controller.' : 'Controlador alcançável na porta 8443 (LIVE_PROBE). Configure UNIFI_PASSWORD (usuário View Only nexus-monitor) em /opt/nexus/config/.env para habilitar clientes, tráfego e PoE em tempo real.'}</div>
            `
          });
        });
      });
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

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <!-- Hero Gaming Status Banner -->
          <div class="aura-card hero-accent span-12">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px;">
              <div>
                <div style="display:flex; align-items:center; gap:10px;">
                  <span class="aura-pill ${connected ? 'jade' : 'crimson'}">${connected ? 'LIVE_AGENT · ONLINE' : 'OFFLINE'}</span>
                  <span class="aura-pill ${isPlaying ? 'iris' : 'muted'}">${isPlaying ? esc(activeGame) : 'Sessão Ociosa · Monitoramento de Hardware'}</span>
                </div>
                <div style="font-size:20px; font-weight:700; margin-top:8px;">${esc(gpu.model || 'Workstation PC-LUAN')}</div>
                <div class="aura-sub">${esc((cpu.model || 'CPU N/D').trim())} · ${cpu.cores ?? 'N/D'}C / ${cpu.threads ?? 'N/D'}T · ${ram.totalGb != null ? `${ram.totalGb} GB RAM` : 'RAM N/D'}</div>
              </div>

              <div style="display:flex; gap:18px; align-items:baseline;">
                <div style="text-align:right;">
                  <div class="aura-sub">FPS Instantâneo</div>
                  <div class="aura-hero-clock" style="font-size:44px; color:${isPlaying ? 'var(--aura-jade)' : 'var(--aura-muted)'};">${isPlaying && g.fpsCurrent != null ? g.fpsCurrent : 'N/D'}</div>
                </div>
                <div style="display:flex; flex-direction:column; gap:3px; font-size:12px; color:var(--aura-muted);" class="aura-mono">
                  <span>Média: <strong style="color:var(--aura-pearl);">${isPlaying && g.fpsAvg ? `${g.fpsAvg} FPS` : 'N/D'}</strong></span>
                  <span>1% Low: <strong style="color:var(--aura-glacier);">${isPlaying && g.fps1PctLow ? `${g.fps1PctLow} FPS` : 'N/D'}</strong></span>
                  <span>0.1% Low: <strong style="color:var(--aura-iris);">${isPlaying && g.fps01PctLow ? `${g.fps01PctLow} FPS` : 'N/D'}</strong></span>
                  <span>Stutters: <strong style="color:var(--aura-pearl);">${isPlaying ? (g.stutterCount ?? 0) : '0'}</strong></span>
                </div>
              </div>
            </div>
          </div>

          <!-- 4 Apple-Fitness Luminous Radial Instrument Rings -->
          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">GPU Térmica</span><span class="aura-sub aura-mono">${gpu.usagePct != null ? `${gpu.usagePct}%` : 'N/D'}</span></div>
            <div id="gam-ring-temp" style="height:132px;"></div>
            <div class="aura-sub" style="text-align:center;">Hotspot: ${gpu.hotspotC != null ? `${gpu.hotspotC}°C` : 'N/D'}</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">GPU Carga</span><span class="aura-sub">RTX 4060</span></div>
            <div id="gam-ring-gpu" style="height:132px;"></div>
            <div class="aura-sub" style="text-align:center;">VRAM ${gpu.vramUsedGb != null ? `${gpu.vramUsedGb}/${gpu.vramTotalGb} GB` : 'N/D'}</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">CPU Uso</span><span class="aura-sub">Ryzen 7</span></div>
            <div id="gam-ring-cpu" style="height:132px;"></div>
            <div class="aura-sub" style="text-align:center;">${cpu.cores ?? 'N/D'}N / ${cpu.threads ?? 'N/D'}T</div>
          </div>

          <div class="aura-card elevated span-3 span-md-6">
            <div class="aura-card-head" style="margin-bottom:4px;"><span class="aura-card-title">RAM Sistema</span><span class="aura-sub">${ram.usedGb != null ? `${ram.usedGb} GB` : 'N/D'}</span></div>
            <div id="gam-ring-ram" style="height:132px;"></div>
            <div class="aura-sub" style="text-align:center;">VRAM: ${vramPct != null ? `${vramPct}%` : 'N/D'}</div>
          </div>

          <!-- Dynamic Live Chart: PresentMon Frametimes when gaming, or Real Hardware Telemetry History when idle -->
          <div class="aura-card elevated span-12" style="min-height:220px;">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('activity', 16)} ${isPlaying && frametimes.length >= 2 ? 'Osciloscópio de Frametime Real (PresentMon 2.6.1 · ms)' : 'Histórico Real de Hardware · GPU & CPU (PC-LUAN)'}</span>
              <span class="aura-pill ${isPlaying ? 'jade' : 'glacier'}">${isPlaying ? `${frametimes.length} frames reais` : `${hwHistory.length} amostra(s) LIVE_AGENT`}</span>
            </div>
            <div id="gam-main-chart" style="height:165px; width:100%;"></div>
          </div>
        </div>
      `;

      charts.mount('gam-temp', stage.querySelector('#gam-ring-temp'), charts.buildRadialGaugeOption({ value: gpu.tempC, max: 100, unit: '°C', color: PALETTE.orchid, label: 'Core' }));
      charts.mount('gam-gpu',  stage.querySelector('#gam-ring-gpu'),  charts.buildRadialGaugeOption({ value: gpu.usagePct, max: 100, unit: '%', color: PALETTE.glacier, label: 'GPU' }));
      charts.mount('gam-cpu',  stage.querySelector('#gam-ring-cpu'),  charts.buildRadialGaugeOption({ value: cpu.usagePct, max: 100, unit: '%', color: PALETTE.jade, label: 'CPU' }));
      charts.mount('gam-ram',  stage.querySelector('#gam-ring-ram'),  charts.buildRadialGaugeOption({ value: ram.usagePct, max: 100, unit: '%', color: PALETTE.iris, label: 'RAM' }));

      const chartEl = stage.querySelector('#gam-main-chart');
      if (isPlaying && frametimes.length >= 2) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: frametimes.map((_, i) => `#${i + 1}`),
          ySuffix: 'ms',
          series: [{ name: 'Frametime (ms)', color: PALETTE.jade, data: frametimes }]
        }));
      } else if (hwHistory.length >= 1) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: hwHistory.map(s => fmtTime(s.ts)),
          ySuffix: '%',
          series: [
            { name: 'GPU Carga (%)', color: PALETTE.orchid, data: hwHistory.map(s => s.gpuUsagePct) },
            { name: 'CPU Uso (%)', color: PALETTE.glacier, data: hwHistory.map(s => s.cpuUsagePct) },
            { name: 'GPU Temp (°C)', color: PALETTE.amber, data: hwHistory.map(s => s.gpuTempC) }
          ]
        }));
      } else {
        chartEl.innerHTML = `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--aura-muted);font-size:13px;">Coletando amostras contínuas do Windows Agent (intervalo 3s)...</div>`;
      }
    },
    updateInPlace: async (stage, { api, charts }) => {
      let g = {};
      try { g = await api.get('/gaming') || {}; } catch { return; }
      const gpu = g.gpu || {};
      const cpu = g.cpu || {};
      const ram = g.ram || {};
      const isPlaying = Boolean(g.isGamingActive && g.activeGame);
      const frametimes = Array.isArray(g.recentFrametimes) ? g.recentFrametimes : [];
      const hwHistory = Array.isArray(g.history) ? g.history : [];

      charts.mount('gam-temp', stage.querySelector('#gam-ring-temp'), charts.buildRadialGaugeOption({ value: gpu.tempC, max: 100, unit: '°C', color: PALETTE.orchid, label: 'Core' }));
      charts.mount('gam-gpu',  stage.querySelector('#gam-ring-gpu'),  charts.buildRadialGaugeOption({ value: gpu.usagePct, max: 100, unit: '%', color: PALETTE.glacier, label: 'GPU' }));
      charts.mount('gam-cpu',  stage.querySelector('#gam-ring-cpu'),  charts.buildRadialGaugeOption({ value: cpu.usagePct, max: 100, unit: '%', color: PALETTE.jade, label: 'CPU' }));
      charts.mount('gam-ram',  stage.querySelector('#gam-ring-ram'),  charts.buildRadialGaugeOption({ value: ram.usagePct, max: 100, unit: '%', color: PALETTE.iris, label: 'RAM' }));

      const chartEl = stage.querySelector('#gam-main-chart');
      if (isPlaying && frametimes.length >= 2) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: frametimes.map((_, i) => `#${i + 1}`),
          ySuffix: 'ms',
          series: [{ name: 'Frametime (ms)', color: PALETTE.jade, data: frametimes }]
        }));
      } else if (hwHistory.length >= 1) {
        charts.mount('gam-line', chartEl, charts.buildAreaSeriesOption({
          labels: hwHistory.map(s => fmtTime(s.ts)),
          ySuffix: '%',
          series: [
            { name: 'GPU Carga (%)', color: PALETTE.orchid, data: hwHistory.map(s => s.gpuUsagePct) },
            { name: 'CPU Uso (%)', color: PALETTE.glacier, data: hwHistory.map(s => s.cpuUsagePct) },
            { name: 'GPU Temp (°C)', color: PALETTE.amber, data: hwHistory.map(s => s.gpuTempC) }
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

      let filterStage = 'ALL'; // ALL | PUBLISHED | DEVELOPMENT
      let viewMode = 'grid';   // grid | compact

      const paint = () => {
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
                  <div style="font-size:16px; font-weight:700;">${esc(a.name)}</div>
                  <div class="aura-sub" style="margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.url || '')}</div>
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
          el.addEventListener('click', () => {
            const a = filtered[Number(el.dataset.appI)];
            app.openSheet({
              title: a.name,
              subtitle: a.url || 'Endpoint monitorado',
              badgeHtml: `<span class="aura-pill ${a.status === 'HEALTHY' ? 'jade' : 'amber'}">${esc(a.status)}</span>`,
              bodyHtml: `
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                  <div class="aura-card" style="padding:14px;"><div class="aura-sub">Latência</div><div class="aura-kpi-sm" style="margin-top:4px;">${a.latencyMs != null ? `${a.latencyMs} ms` : 'N/D'}</div></div>
                  <div class="aura-card" style="padding:14px;"><div class="aura-sub">HTTP Status</div><div class="aura-kpi-sm" style="margin-top:4px;">${esc(a.httpCode ?? 'N/D')}</div></div>
                  <div class="aura-card" style="padding:14px;"><div class="aura-sub">Validade TLS</div><div class="aura-kpi-sm" style="margin-top:4px;">${a.tlsExpiryDays != null ? `${a.tlsExpiryDays} dias` : 'N/D'}</div></div>
                  <div class="aura-card" style="padding:14px;"><div class="aura-sub">Disponibilidade Observada</div><div class="aura-kpi-sm" style="margin-top:4px;">${a.uptimePct != null ? `${a.uptimePct}%` : 'N/D'}</div></div>
                </div>
                <div class="aura-sub">Estágio: ${esc(a.serviceStage || 'PUBLISHED')} · Probes: ${a.totalChecks ?? 0} · Última checagem: ${esc(a.lastCheckAt ? new Date(a.lastCheckAt).toLocaleString('pt-BR') : 'N/D')}</div>
              `
            });
          });
        });
      };
      paint();
    }
  },

  // ==========================================================================
  // 6. DEVOPS COMMAND
  // ==========================================================================
  devops: {
    title: 'DevOps Command',
    render: async (stage, { api }) => {
      let d = {};
      try { d = await api.get('/devops') || {}; } catch {}
      const src = d.source || d.telemetrySource || 'UNAVAILABLE';
      const repos = Array.isArray(d.repositories) ? d.repositories : [];
      const workflows = Array.isArray(d.workflows) ? d.workflows : (Array.isArray(d.runs) ? d.runs : []);
      const dora = d.dora || {};

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">GitHub</span>${sourcePill(src)}</div><div class="aura-kpi">${repos.length}</div><div class="aura-sub">Repositórios</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Deploy Freq</span><span class="aura-pill muted">DORA</span></div><div class="aura-kpi-sm">${esc(dora.deploymentFrequency ?? 'N/D')}</div><div class="aura-sub">Amostra real</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Failure Rate</span><span class="aura-pill muted">DORA</span></div><div class="aura-kpi-sm">${esc(dora.changeFailureRate ?? 'N/D')}</div><div class="aura-sub">CI Runs reais</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Lead Time</span><span class="aura-pill muted">DORA</span></div><div class="aura-kpi-sm">${esc(dora.leadTime ?? 'N/D')}</div><div class="aura-sub">Sem valores sintéticos</div></div>

          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('devops', 16)} Pipelines GitHub Actions</span>${sourcePill(src)}</div>
            <table class="aura-table">
              <thead><tr><th>Repositório</th><th>Branch</th><th>Workflow</th><th>Status</th><th>Atualizado</th></tr></thead>
              <tbody>
                ${workflows.length > 0 ? workflows.map(w => `
                  <tr>
                    <td style="font-weight:600;">${esc(w.repo || w.repository)}</td>
                    <td class="aura-mono">${esc(w.branch || w.head_branch || 'N/D')}</td>
                    <td>${esc(w.name || w.workflow || 'CI')}</td>
                    <td><span class="aura-pill ${(w.conclusion === 'success' || w.status === 'SUCCESS') ? 'jade' : 'amber'}">${esc((w.conclusion || w.status || 'N/D').toUpperCase())}</span></td>
                    <td class="aura-sub">${esc(w.updatedAt || w.updated_at || 'N/D')}</td>
                  </tr>
                `).join('') : `<tr><td colspan="5" class="aura-sub" style="text-align:center; padding:22px;">Não configurado — informe um PAT fine-grained read-only em GITHUB_TOKEN no servidor para acompanhar pipelines reais.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 7. AI COMMAND CENTER
  // ==========================================================================
  ai: {
    title: 'AI Command Center',
    render: async (stage, { api }) => {
      let data = { agents: [], status: 'STANDBY', source: 'UNAVAILABLE' };
      try { data = await api.get('/ai') || data; } catch {}
      const agents = Array.isArray(data.agents) ? data.agents : [];
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">${icon('ai', 16)} Orquestrador</span>${sourcePill(data.source)}</div><div class="aura-kpi" style="color:var(--aura-iris);">${esc(data.status || 'STANDBY')}</div><div class="aura-sub">Zero agentes simulados em produção</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Agentes Conectados</span></div><div class="aura-kpi">${agents.length}</div><div class="aura-sub">Ativos via heartbeat real</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Taxa de Sucesso</span></div><div class="aura-kpi">${esc(data.successRate ?? 'N/D')}</div><div class="aura-sub">Execuções verificadas</div></div>
          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">Inventário de Agentes</span><span class="aura-pill muted">${agents.length} Conectado(s)</span></div>
            ${agents.length > 0 ? `<div class="aura-list">${agents.map(a => `<div class="aura-list-row"><span style="font-weight:600;">${esc(a.name || a.id)}</span><span class="aura-pill jade">${esc(a.status)}</span></div>`).join('')}</div>`
            : `<div class="aura-sub" style="padding:18px; text-align:center;">STANDBY — Nenhum agente externo conectado em produção.</div>`}
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 8. BUSINESS INTELLIGENCE (Privacy Masked)
  // ==========================================================================
  bi: {
    title: 'Business Intelligence',
    render: async (stage, { api, kiosk }) => {
      let data = {};
      try { data = await api.get('/bi') || {}; } catch {}
      const src = data.source || data.telemetrySource || 'UNAVAILABLE';
      const masked = kiosk ? kiosk.isFinancialMasked : true;
      const cls = masked ? 'financial-sensitive financial-mask' : 'financial-sensitive revealed';
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card span-12" style="flex-direction:row; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:10px;">${icon('eye', 18)} <span class="aura-sub">Privacy Masking protege indicadores financeiros no iPad 24/7 · Fonte: <strong>${esc(src)}</strong></span></div>
            <button type="button" class="aura-btn primary" id="aura-bi-mask-btn">Alternar Máscara</button>
          </div>
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">MRR Agregado</span>${sourcePill(src)}</div><div class="aura-kpi ${cls}">${esc(data.mrr ?? 'N/D')}</div><div class="aura-sub">Conector ERP não vinculado</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Parceiros Ativos</span></div><div class="aura-kpi ${cls}">${esc(data.activePartners ?? 'N/D')}</div><div class="aura-sub">Sem valores sintéticos</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">ARR Projetado</span></div><div class="aura-kpi ${cls}">${esc(data.arr ?? 'N/D')}</div><div class="aura-sub">Somente dados reais agregados</div></div>
        </div>
      `;
      stage.querySelector('#aura-bi-mask-btn')?.addEventListener('click', () => kiosk?.toggleFinancialMask());
    }
  },

  // ==========================================================================
  // 9. SOC (Security Operations Center)
  // ==========================================================================
  soc: {
    title: 'Security Operations Center',
    render: async (stage, { api }) => {
      let sec = {};
      try { sec = await api.get('/security') || {}; } catch {}
      const logs = Array.isArray(sec.recentAuditLogs) ? sec.recentAuditLogs : (Array.isArray(sec.auditLogs) ? sec.auditLogs : []);
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">PKI & TLS</span><span class="aura-pill jade">VERIFICADO</span></div><div class="aura-kpi-sm" style="color:var(--aura-jade);">CA + CRL DER</div><div class="aura-sub">ca.key isolada do Nginx</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Sessões PG16</span></div><div class="aura-kpi">${esc(sec.activeSessions ?? 'N/D')}</div><div class="aura-sub">HttpOnly + SameSite=Strict</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Agentes Pareados</span></div><div class="aura-kpi">${esc(sec.pairedDevices ?? 'N/D')}</div><div class="aura-sub">Read-only enforcement</div></div>
          <div class="aura-card span-3 span-md-6"><div class="aura-card-head"><span class="aura-card-title">Falhas Auth</span></div><div class="aura-kpi">${esc(sec.failedLogins24h ?? 'N/D')}</div><div class="aura-sub">Rate limit + CSRF Origin</div></div>

          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('shield', 16)} Trilha de Auditoria PostgreSQL</span><span class="aura-pill glacier">${logs.length} eventos</span></div>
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
                `).join('') : `<tr><td colspan="5" class="aura-sub" style="text-align:center;">Sem eventos de auditoria disponíveis para esta permissão.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 10. WORKSTATION CENTER
  // ==========================================================================
  workstation: {
    title: 'Workstation Center',
    render: async (stage, { api }) => {
      const [dRes, gRes] = await Promise.allSettled([api.get('/devices'), api.get('/gaming')]);
      const devices = dRes.status === 'fulfilled' && Array.isArray(dRes.value?.devices) ? dRes.value.devices : [];
      const gam = gRes.status === 'fulfilled' ? gRes.value : {};
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          ${devices.length > 0 ? devices.map(d => {
            const on = d.status === 'ONLINE';
            return `
              <div class="aura-card elevated span-6">
                <div class="aura-card-head">
                  <span class="aura-card-title">${icon('workstation', 16)} ${esc(d.name || d.id)}</span>
                  <span class="aura-pill ${on ? 'jade' : 'crimson'}">${esc(d.status || 'OFFLINE')}</span>
                </div>
                <div class="aura-kpi-sm">${esc(gam.gpu?.model || d.platform || 'Windows 11')}</div>
                <div class="aura-sub aura-mono" style="margin-top:6px;">
                  CPU ${gam.cpu?.usagePct != null ? `${gam.cpu.usagePct}%` : 'N/D'} · GPU ${gam.gpu?.tempC != null ? `${gam.gpu.tempC}°C` : 'N/D'} · RAM ${gam.ram?.usagePct != null ? `${gam.ram.usagePct}%` : 'N/D'}
                </div>
                <div class="aura-sub" style="margin-top:10px;">Último heartbeat: ${esc(d.lastSeen ? new Date(d.lastSeen).toLocaleString('pt-BR') : 'N/D')} · Modo read-only ativo</div>
              </div>
            `;
          }).join('') : `<div class="aura-card span-12"><div class="aura-sub">Nenhuma workstation pareada.</div></div>`}
        </div>
      `;
    }
  },

  // ==========================================================================
  // 11. STREAMING CENTER
  // ==========================================================================
  streaming: {
    title: 'Streaming Center',
    render: async (stage, { api }) => {
      let s = {};
      try { s = await api.get('/streaming') || {}; } catch {}
      const on = Boolean(s.connected || s.obsConnected);
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">${icon('streaming', 16)} OBS Studio</span>${sourcePill(on ? 'LIVE_API' : 'UNAVAILABLE')}</div><div class="aura-kpi-sm">${on ? (s.streaming ? 'AO VIVO' : 'STANDBY') : 'Não Configurado'}</div><div class="aura-sub">OBS WebSocket ausente no PC-LUAN</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Cena Ativa</span></div><div class="aura-kpi-sm">${esc(s.currentScene ?? 'N/D')}</div><div class="aura-sub">Gravação: ${s.recording != null ? (s.recording ? 'ATIVA' : 'INATIVA') : 'N/D'}</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Política de Controle</span><span class="aura-pill amber">READ-ONLY</span></div><div class="aura-kpi-sm">Bloqueado</div><div class="aura-sub">Sem execução remota em produção</div></div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 12. STREAM DECK
  // ==========================================================================
  deck: {
    title: 'Stream Deck',
    render: async (stage, { api }) => {
      const actions = [
        { key: 'action.media.mute', label: 'Silenciar Áudio', desc: 'Media' },
        { key: 'action.focus.toggle', label: 'Modo Foco', desc: 'Contexto' },
        { key: 'action.workstation.lock', label: 'Bloquear PC', desc: 'Workstation' },
        { key: 'action.app.launch', label: 'Abrir Steam', desc: 'Gaming' }
      ];
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card span-12">
            <div class="aura-card-head">
              <span class="aura-card-title">${icon('deck', 16)} Superfície Tátil de Comandos</span>
              <span class="aura-pill amber">READ-ONLY ATIVO (HTTP 403)</span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:12px;">
              ${actions.map(a => `
                <button type="button" class="aura-card interactive" data-deck-key="${esc(a.key)}" style="align-items:flex-start; text-align:left; min-height:92px;">
                  <div class="aura-sub">${esc(a.desc)}</div>
                  <div style="font-size:15px; font-weight:700; margin-top:6px;">${esc(a.label)}</div>
                  <div class="aura-sub" style="margin-top:auto; font-size:11px; color:var(--aura-amber);">Bloqueado em Read-Only</div>
                </button>
              `).join('')}
            </div>
            <div id="deck-feedback" class="aura-sub" style="margin-top:12px;"></div>
          </div>
        </div>
      `;
      stage.querySelectorAll('[data-deck-key]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const r = await api.executeAction(btn.dataset.deckKey, {});
          const fb = stage.querySelector('#deck-feedback');
          if (fb) fb.textContent = r?.error || 'Ação não autorizada em modo read-only.';
        });
      });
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
          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('automation', 16)} Regras Persistidas em PostgreSQL</span><span class="aura-pill glacier">${rules.length} regra(s)</span></div>
            ${rules.length > 0 ? `<div class="aura-list">${rules.map(r => `<div class="aura-list-row"><span style="font-weight:600;">${esc(r.name || r.id)}</span><span class="aura-pill ${r.enabled ? 'jade' : 'muted'}">${r.enabled ? 'ATIVA' : 'INATIVA'}</span></div>`).join('')}</div>`
            : `<div class="aura-sub" style="padding:18px; text-align:center;">Nenhuma automação cadastrada em PostgreSQL.</div>`}
          </div>
        </div>
      `;
    }
  },

  // ==========================================================================
  // 14. INCIDENT CENTER (Interactive Filters + Real Ack/Resolve)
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
      const open = incidents.filter(i => i.status !== 'RESOLVED');
      const p1 = open.filter(i => i.severity === 'P1_CRITICAL').length;
      const mttr = stats.mttrMinutes != null ? `${stats.mttrMinutes} min` : (stats.avgMttrMinutes != null ? `${stats.avgMttrMinutes} min` : 'N/D');

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-4"><div class="aura-card-head"><span class="aura-card-title">Críticos (P1)</span></div><div class="aura-kpi" style="color:${p1 === 0 ? 'var(--aura-jade)' : 'var(--aura-crimson)'};">${p1}</div><div class="aura-sub">Indisponibilidades reais</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">Abertos (P1–P4)</span></div><div class="aura-kpi">${open.length}</div><div class="aura-sub">Deduplicados por origem</div></div>
          <div class="aura-card span-4"><div class="aura-card-head"><span class="aura-card-title">MTTR & SLA</span></div><div class="aura-kpi-sm">${esc(mttr)}</div><div class="aura-sub">SLA: ${stats.slaCompliance != null ? `${stats.slaCompliance}%` : 'N/D'}</div></div>

          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('incidents', 16)} Fila de Incidentes PostgreSQL</span><span class="aura-pill ${open.length === 0 ? 'jade' : 'crimson'}">${open.length} Abertos</span></div>
            ${open.length > 0 ? `<div class="aura-list">${open.map(i => `
              <div class="aura-list-row">
                <div><div style="font-weight:600;">${esc(i.title)}</div><div class="aura-sub aura-mono">${esc(i.severity)} · ${esc(i.source)}</div></div>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="aura-btn" data-ack="${esc(i.id)}" style="min-height:36px;">Reconhecer</button>
                  <button type="button" class="aura-btn primary" data-res="${esc(i.id)}" style="min-height:36px;">Resolver</button>
                </div>
              </div>
            `).join('')}</div>` : `<div class="aura-sub" style="padding:20px; text-align:center;">Nenhum incidente aberto. Monitoramento contínuo de 30s ativo.</div>`}
          </div>
        </div>
      `;

      stage.querySelectorAll('[data-ack]').forEach(b => b.addEventListener('click', async () => { await api.post(`/incidents/${encodeURIComponent(b.dataset.ack)}/ack`, {}); app.navigate('incidents'); }));
      stage.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', async () => { await api.post(`/incidents/${encodeURIComponent(b.dataset.res)}/resolve`, { notes: 'Resolvido via NEXUS AURA' }); app.navigate('incidents'); }));
    }
  },

  // ==========================================================================
  // 15. PERSONAL CENTER
  // ==========================================================================
  personal: {
    title: 'Espaço Pessoal',
    render: async (stage) => {
      const notes = (() => { try { return localStorage.getItem('nexus_scratchpad') || ''; } catch { return ''; } })();
      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card span-6"><div class="aura-card-head"><span class="aura-card-title">Ambiente Físico</span><span class="aura-pill muted">UNAVAILABLE</span></div><div class="aura-kpi-sm">N/D</div><div class="aura-sub">Nenhum sensor ambiental IoT pareado</div></div>
          <div class="aura-card span-6"><div class="aura-card-head"><span class="aura-card-title">Agenda Externa</span><span class="aura-pill muted">UNAVAILABLE</span></div><div class="aura-kpi-sm">N/D</div><div class="aura-sub">Conector de calendário não vinculado</div></div>
          <div class="aura-card span-12">
            <div class="aura-card-head"><span class="aura-card-title">${icon('personal', 16)} Notas Rápidas (Autosave Local)</span></div>
            <textarea id="aura-notes" style="width:100%; height:150px; background:rgba(9,12,22,0.55); border:1px solid var(--aura-border); border-radius:14px; color:var(--aura-pearl); padding:14px; font-family:var(--font-family); font-size:14px; resize:none; outline:none;" placeholder="Toque para registrar notas rápidas...">${esc(notes)}</textarea>
          </div>
        </div>
      `;
      stage.querySelector('#aura-notes')?.addEventListener('input', e => { try { localStorage.setItem('nexus_scratchpad', e.target.value); } catch {} });
    }
  },

  // ==========================================================================
  // 16. STUDIO & SETTINGS — Performance Profile, Ambient Mode, Density & Session
  // ==========================================================================
  studio: {
    title: 'Estúdio & Personalização',
    render: async (stage, { app }) => {
      const ambientPrefs = app.ambient.prefs;
      const curPerf = app.perfProfile;
      const curCompact = document.body.classList.contains('aura-compact');

      stage.innerHTML = `
        <div class="aura-grid aura-view-enter">
          <div class="aura-card elevated span-6">
            <div class="aura-card-head"><span class="aura-card-title">${icon('studio', 16)} Perfil de Performance (iPad A9)</span><span class="aura-pill glacier">${esc(curPerf.toUpperCase())}</span></div>
            <div class="aura-sub" style="margin-bottom:12px;">BALANCED é o padrão recomendado para o iPad 5ª Geração (2 GB RAM).</div>
            <div class="aura-segmented" id="perf-picker">
              <button type="button" class="aura-seg-btn ${curPerf === 'high' ? 'active' : ''}" data-perf="high">HIGH</button>
              <button type="button" class="aura-seg-btn ${curPerf === 'balanced' ? 'active' : ''}" data-perf="balanced">BALANCED</button>
              <button type="button" class="aura-seg-btn ${curPerf === 'eco' ? 'active' : ''}" data-perf="eco">ECO</button>
            </div>
            <div style="margin-top:16px; display:flex; align-items:center; justify-content:space-between;">
              <span class="aura-sub">Densidade visual</span>
              <div class="aura-segmented" id="density-picker">
                <button type="button" class="aura-seg-btn ${!curCompact ? 'active' : ''}" data-d="comfortable">Confortável</button>
                <button type="button" class="aura-seg-btn ${curCompact ? 'active' : ''}" data-d="compact">Compacta</button>
              </div>
            </div>
          </div>

          <div class="aura-card elevated span-6">
            <div class="aura-card-head"><span class="aura-card-title">${icon('ambient', 16)} Modo Ambiente & Rotação</span><span class="aura-pill ${ambientPrefs.autoRotate ? 'jade' : 'muted'}">${ambientPrefs.autoRotate ? `${ambientPrefs.rotateSeconds}s` : 'Manual'}</span></div>
            <div class="aura-sub" style="margin-bottom:12px;">Rotação automática pausa imediatamente ao tocar na tela.</div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
              <button type="button" class="aura-btn primary" id="btn-launch-ambient">${icon('ambient', 16)} Abrir Display Ambiente</button>
              <button type="button" class="aura-btn" id="btn-toggle-rotate">${ambientPrefs.autoRotate ? 'Pausar Rotação' : 'Ativar Rotação (45s)'}</button>
              <button type="button" class="aura-btn" id="btn-reset-prefs">Restaurar Padrão</button>
            </div>
          </div>
        </div>
      `;

      stage.querySelectorAll('#perf-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.setPerfProfile(b.dataset.perf); app.navigate('studio'); }));
      stage.querySelectorAll('#density-picker .aura-seg-btn').forEach(b => b.addEventListener('click', () => { app.setDensity(b.dataset.d); app.navigate('studio'); }));
      stage.querySelector('#btn-launch-ambient')?.addEventListener('click', () => app.ambient.open());
      stage.querySelector('#btn-toggle-rotate')?.addEventListener('click', () => { app.ambient.savePrefs({ autoRotate: !ambientPrefs.autoRotate }); app.navigate('studio'); });
      stage.querySelector('#btn-reset-prefs')?.addEventListener('click', () => {
        app.setPerfProfile('balanced');
        app.setDensity('comfortable');
        app.ambient.savePrefs({ autoRotate: false, rotateSeconds: 45 });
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
                <div class="aura-card-head"><span class="aura-card-title">${icon('shield', 16)} Sessão, PKI & Controles</span></div>
                <div class="aura-list" style="margin-bottom:14px;">
                  <div class="aura-list-row"><span>Certificado Root CA</span><a href="/ca/nexus-root-ca.crt" style="color:var(--aura-glacier); font-weight:600; text-decoration:none;">Baixar .crt</a></div>
                  <div class="aura-list-row"><span>Lista de Revogação (DER)</span><a href="/ca/nexus-root-ca.crl" style="color:var(--aura-glacier); font-weight:600; text-decoration:none;">Baixar .crl</a></div>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="aura-btn primary" id="set-ready-btn">Testar /ready</button>
                  <button type="button" class="aura-btn" id="set-rotate-btn">Renovar Sessão</button>
                  <button type="button" class="aura-btn" id="set-night-btn">Modo Noturno</button>
                  <button type="button" class="aura-btn danger" id="set-logout-btn">Encerrar Sessão</button>
                </div>
                <div id="set-fb" class="aura-sub" style="margin-top:10px; color:var(--aura-jade);"></div>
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
          stage.querySelector('#set-ready-btn')?.addEventListener('click', async () => {
            const r = await api.get('/ready');
            fb(`HTTP 200 — ready:${r.ready}, mode:${r.mode}`);
          });
          stage.querySelector('#set-rotate-btn')?.addEventListener('click', async () => {
            const r = await api.post('/auth/refresh', {});
            if (r?.refreshed) {
              app.stream.connect();
              fb(`Sessão rotacionada com sucesso.`);
            }
          });
          stage.querySelector('#set-night-btn')?.addEventListener('click', () => kiosk?.toggleNightMode());
          stage.querySelector('#set-logout-btn')?.addEventListener('click', () => app.logoutAndLock());
        }
      };

      await paintSettings();
    }
  }
};
