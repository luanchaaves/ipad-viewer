/**
 * NEXUS AURA — Network Intelligence (Full UniFi SDN NOC)
 * Individual deep dashboards for USG-3P Firewall, US-16-150W Switch (interactive 18-port matrix),
 * Access Point (reconciled U7LR / UAP-AC-LR radios & clients), real VLAN segments, and dynamic uplink topology.
 */
import { esc, fmtUptime, pill, numOrNd } from './utils.js';

function fmtBytes(b) {
  if (typeof b !== 'number' || !Number.isFinite(b) || b < 0) return 'N/D';
  if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  if (b >= 1e3) return `${(b / 1e3).toFixed(0)} KB`;
  return `${b} B`;
}

export function renderUltimateNoc(stage, data, { charts, onRefresh }) {
  const m = data?.metrics || {};
  const devices = Array.isArray(data?.devices) ? data.devices : [];
  const segments = Array.isArray(data?.segments) ? data.segments : [];
  const topo = data?.topology || { nodes: [], links: [] };
  const events = Array.isArray(data?.events) ? data.events : [];
  const history = data?.history || {};
  const ctrl = data?.controller || {};

  const gw = devices.find(d => d.role === 'GATEWAY') || null;
  const sw = devices.find(d => d.role === 'SWITCH') || null;
  const ap = devices.find(d => d.role === 'ACCESS_POINT') || null;

  let activeTab = stage._nocTab || 'overview';
  let selectedPortIdx = stage._nocPortIdx || (sw?.ports?.find(p => p.up)?.portIdx ?? 1);

  const renderPortMatrix = () => {
    if (!sw || !Array.isArray(sw.ports) || sw.ports.length === 0) {
      return '<div class="aura-sub">Matriz de portas indisponível — conecte a API autenticada do UniFi.</div>';
    }
    const sel = sw.ports.find(p => p.portIdx === selectedPortIdx) || sw.ports[0];
    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(74px, 1fr)); gap:8px; margin-bottom:14px;">
        ${sw.ports.map(p => {
          const isSel = p.portIdx === sel?.portIdx;
          const border = isSel ? 'var(--aura-glacier)' : (p.up ? 'rgba(69,212,164,0.45)' : 'rgba(255,255,255,0.08)');
          const bg = isSel ? 'rgba(67,201,239,0.16)' : (p.up ? 'rgba(69,212,164,0.08)' : 'rgba(255,255,255,0.025)');
          const spd = p.up ? (p.speedMbps >= 1000 ? '1G' : `${p.speedMbps || '?'}M`) : 'OFF';
          return `
            <button type="button" data-noc-port="${p.portIdx}" style="
              display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px;
              padding:8px 4px; border-radius:10px; border:1px solid ${border}; background:${bg};
              color:var(--aura-pearl); cursor:pointer; min-height:66px; transition:transform 140ms ease;
            ">
              <div style="display:flex; align-items:center; gap:4px; font-size:11px; font-weight:700;">
                <span style="width:7px; height:7px; border-radius:50%; background:${p.up ? '#45D4A4' : '#4B5563'};"></span>
                <span>P${p.portIdx}</span>
                ${p.media === 'SFP' ? '<span style="font-size:9px; color:var(--aura-iris);">SFP</span>' : ''}
              </div>
              <div class="aura-mono" style="font-size:10px; color:${p.up ? 'var(--aura-jade)' : 'var(--aura-muted)'};">${spd}</div>
              ${p.poePowerW > 0 ? `<div class="aura-mono" style="font-size:9px; color:var(--aura-amber);">⚡${p.poePowerW}W</div>` : (p.isUplink ? '<div style="font-size:9px; color:var(--aura-glacier);">UPLINK</div>' : '<div style="font-size:9px; opacity:0.35;">—</div>')}
            </button>
          `;
        }).join('')}
      </div>
      ${sel ? `
        <div class="aura-card" style="padding:14px; background:rgba(15,23,42,0.55);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
              <div style="font-weight:700; font-size:14px;">Porta ${sel.portIdx} — ${esc(sel.name)} ${sel.isUplink ? pill('UPLINK', 'glacier') : ''}</div>
              <div class="aura-sub">Mídia: ${esc(sel.media)} · Modo somente leitura (alteração de portas/PoE bloqueada)</div>
            </div>
            <div>${sel.up ? pill(`ONLINE · ${sel.speedMbps || '?'} Mbps ${sel.fullDuplex ? 'FDX' : ''}`, 'jade') : pill('DESCONECTADA', 'muted')}</div>
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:10px;">
            <div class="aura-list-row" style="flex-direction:column; align-items:flex-start;">
              <span class="aura-sub">PoE</span>
              <span class="aura-mono">${sel.poePowerW > 0 ? `${sel.poePowerW} W ativo` : (sel.poeCapable ? '0.0 W (suportado)' : 'N/A')}</span>
            </div>
            <div class="aura-list-row" style="flex-direction:column; align-items:flex-start;">
              <span class="aura-sub">RX / TX Total</span>
              <span class="aura-mono">${fmtBytes(sel.rxBytes)} / ${fmtBytes(sel.txBytes)}</span>
            </div>
            <div class="aura-list-row" style="flex-direction:column; align-items:flex-start;">
              <span class="aura-sub">Erros / Descartes</span>
              <span class="aura-mono">${sel.rxErrors ?? 0} RX · ${sel.txErrors ?? 0} TX</span>
            </div>
            <div class="aura-list-row" style="flex-direction:column; align-items:flex-start;">
              <span class="aura-sub">Dispositivos na Porta</span>
              <span class="aura-mono">${sel.clients?.length ? sel.clients.map(c => esc(c.hostname || c.ip)).join(', ') : (sel.isUplink ? 'Uplink Gateway' : 'Sem clientes detectados')}</span>
            </div>
          </div>
        </div>
      ` : ''}
    `;
  };

  const paint = () => {
    stage._nocTab = activeTab;
    stage._nocPortIdx = selectedPortIdx;

    let bodyHtml = '';
    if (activeTab === 'overview') {
      const nodes = Array.isArray(topo.nodes) ? topo.nodes : [];
      const links = Array.isArray(topo.links || topo.edges) ? (topo.links || topo.edges) : [];
      bodyHtml = `
        <div class="aura-grid-2">
          <div class="aura-card">
            <div class="aura-card-head">
              <div class="aura-card-title">Topologia Dinâmica & Uplinks Reais</div>
              ${pill(topo.source || 'HISTORICAL', topo.source === 'LIVE_API' ? 'jade' : 'amber')}
            </div>
            <div class="aura-list">
              ${links.length ? links.map(l => {
                const srcN = nodes.find(n => n.id === l.source);
                const dstN = nodes.find(n => n.id === l.target);
                return `
                  <div class="aura-list-row" style="flex-wrap:wrap; gap:6px;">
                    <div>
                      <span style="font-weight:600;">${esc(srcN?.label || l.source)}</span>
                      <span style="color:var(--aura-glacier); margin:0 6px;">──▶</span>
                      <span style="font-weight:600;">${esc(dstN?.label || l.target)}</span>
                    </div>
                    <div class="aura-mono" style="font-size:11px;">
                      ${esc(l.port || '')} ${l.speed ? `· ${esc(l.speed)}` : ''} ${l.poeWatts ? `· ⚡${l.poeWatts}W` : ''}
                      ${pill(l.provenance || 'LIVE_API', l.provenance === 'LIVE_API' ? 'jade' : 'muted')}
                    </div>
                  </div>
                `;
              }).join('') : '<div class="aura-sub">Nenhum link descoberto.</div>'}
            </div>
          </div>
          <div class="aura-card">
            <div class="aura-card-head">
              <div class="aura-card-title">Série Temporal WAN & Clientes (PostgreSQL)</div>
              ${pill(m.source || 'UNAVAILABLE', m.authenticated ? 'jade' : 'amber')}
            </div>
            <div id="noc-wan-chart" style="height:220px;"></div>
          </div>
        </div>
        <div class="aura-card" style="margin-top:14px;">
          <div class="aura-card-head">
            <div class="aura-card-title">Equipamentos Descobertos no Site '${esc(ctrl.site || 'default')}'</div>
            <span class="aura-sub">Toque em um equipamento para abrir o dashboard individual</span>
          </div>
          <div class="aura-grid-3">
            ${devices.map(d => {
              const targetTab = d.role === 'GATEWAY' ? 'firewall' : (d.role === 'SWITCH' ? 'switch' : 'ap');
              return `
                <button type="button" data-noc-tab="${targetTab}" class="aura-card" style="text-align:left; cursor:pointer; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08);">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                    <div style="font-weight:700; font-size:14px;">${esc(d.name)}</div>
                    ${pill(d.status || 'UNKNOWN', d.status === 'HEALTHY' ? 'jade' : 'amber')}
                  </div>
                  <div class="aura-sub" style="margin-bottom:8px;">${esc(d.model)} ${d.modelCode ? `· <span class="aura-mono">${esc(d.modelCode)}</span>` : ''}</div>
                  <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:12px;">
                    <div>CPU: <span class="aura-mono">${numOrNd(d.cpuUsagePct, '%')}</span></div>
                    <div>RAM: <span class="aura-mono">${numOrNd(d.ramUsagePct, '%')}</span></div>
                    <div>Uptime: <span class="aura-mono">${fmtUptime(d.uptime)}</span></div>
                    <div>IP: <span class="aura-mono">${esc(d.ip || 'N/D')}</span></div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (activeTab === 'firewall') {
      bodyHtml = gw ? `
        <div class="aura-grid-4">
          <div class="aura-card"><div class="aura-sub">CPU USG-3P</div><div class="aura-kpi">${numOrNd(gw.cpuUsagePct, '%')}</div><div class="aura-sub">Firmware ${esc(gw.firmware || 'N/D')}</div></div>
          <div class="aura-card"><div class="aura-sub">Memória RAM</div><div class="aura-kpi">${numOrNd(gw.ramUsagePct, '%')}</div><div class="aura-sub">Uptime ${fmtUptime(gw.uptime)}</div></div>
          <div class="aura-card"><div class="aura-sub">Latência WAN / Drops</div><div class="aura-kpi">${numOrNd(m.internetLatencyMs, 'ms')}</div><div class="aura-sub">Drops: ${m.wanDrops ?? 'N/D'} · WAN ${esc(m.wanStatus || 'N/D')}</div></div>
          <div class="aura-card"><div class="aura-sub">Tráfego WAN (DL / UL)</div><div class="aura-kpi" style="font-size:20px;">${m.wanRxMbps != null ? `${m.wanRxMbps}↓ / ${m.wanTxMbps}↑ Mbps` : 'N/D'}</div><div class="aura-sub">Link ${gw.wan?.speedMbps ? `${gw.wan.speedMbps} Mbps` : 'N/D'}</div></div>
        </div>
        <div class="aura-card" style="margin-top:14px;">
          <div class="aura-card-head"><div class="aura-card-title">Interfaces Físicas — ${esc(gw.name)} (${esc(gw.model)})</div>${pill(gw.source, 'jade')}</div>
          <div class="aura-list">
            ${(gw.ports || []).map(p => `
              <div class="aura-list-row">
                <div><strong>${esc(p.name)}</strong> (Porta ${p.portIdx})</div>
                <div class="aura-mono">${p.up ? `${p.speedMbps || '?'} Mbps ${p.fullDuplex ? 'Full' : ''}` : 'DOWN'} · RX ${fmtBytes(p.rxBytes)} / TX ${fmtBytes(p.txBytes)}</div>
              </div>
            `).join('') || '<div class="aura-sub">Interfaces não reportadas.</div>'}
          </div>
        </div>
      ` : '<div class="aura-card"><div class="aura-sub">Gateway USG-3P indisponível.</div></div>';
    } else if (activeTab === 'switch') {
      bodyHtml = sw ? `
        <div class="aura-grid-4">
          <div class="aura-card"><div class="aura-sub">CPU / RAM Switch</div><div class="aura-kpi" style="font-size:22px;">${numOrNd(sw.cpuUsagePct, '%')} / ${numOrNd(sw.ramUsagePct, '%')}</div><div class="aura-sub">Firmware ${esc(sw.firmware || 'N/D')}</div></div>
          <div class="aura-card"><div class="aura-sub">Consumo PoE</div><div class="aura-kpi">${sw.poeWattsUsed != null ? `${sw.poeWattsUsed}W` : 'N/D'}</div><div class="aura-sub">Capacidade real: ${sw.poeWattsMax != null ? `${sw.poeWattsMax}W` : 'N/D'}</div></div>
          <div class="aura-card"><div class="aura-sub">Portas Ativas</div><div class="aura-kpi">${sw.portsActive ?? 'N/D'} / ${sw.portsTotal ?? 'N/D'}</div><div class="aura-sub">16 RJ45 PoE+ + 2 SFP</div></div>
          <div class="aura-card"><div class="aura-sub">Temperatura / Uptime</div><div class="aura-kpi">${numOrNd(sw.temperatureC, '°C')}</div><div class="aura-sub">Uptime ${fmtUptime(sw.uptime)}</div></div>
        </div>
        <div class="aura-card" style="margin-top:14px;">
          <div class="aura-card-head">
            <div class="aura-card-title">Painel Interativo de Portas — ${esc(sw.name)} (${esc(sw.model)})</div>
            ${pill('READ-ONLY', 'iris')}
          </div>
          ${renderPortMatrix()}
        </div>
      ` : '<div class="aura-card"><div class="aura-sub">Switch US-16-150W indisponível.</div></div>';
    } else if (activeTab === 'ap') {
      bodyHtml = ap ? `
        <div class="aura-grid-4">
          <div class="aura-card"><div class="aura-sub">Modelo Reconciliado</div><div style="font-weight:700; font-size:15px; margin:6px 0;">${esc(ap.model)}</div><div class="aura-sub">Código API: <span class="aura-mono">${esc(ap.modelCode || 'N/D')}</span> · FW ${esc(ap.firmware || 'N/D')}</div></div>
          <div class="aura-card"><div class="aura-sub">CPU / RAM AP</div><div class="aura-kpi" style="font-size:22px;">${numOrNd(ap.cpuUsagePct, '%')} / ${numOrNd(ap.ramUsagePct, '%')}</div><div class="aura-sub">Temp: ${ap.hasTemperature ? `${ap.temperatureC}°C` : 'N/D (sem sensor)'}</div></div>
          <div class="aura-card"><div class="aura-sub">Clientes Wi-Fi</div><div class="aura-kpi">${ap.clientsConnected ?? 'N/D'}</div><div class="aura-sub">Uptime ${fmtUptime(ap.uptime)}</div></div>
          <div class="aura-card"><div class="aura-sub">Uplink Switch</div><div class="aura-kpi" style="font-size:20px;">${ap.uplink?.speedMbps ? `${ap.uplink.speedMbps} Mbps` : 'N/D'}</div><div class="aura-sub">Porta remota: ${ap.uplink?.uplinkRemotePort ?? 'N/D'}</div></div>
        </div>
        <div class="aura-grid-2" style="margin-top:14px;">
          <div class="aura-card">
            <div class="aura-card-head"><div class="aura-card-title">Rádios & Utilização de Canal</div>${pill('AC LR · Dual-Band', 'glacier')}</div>
            <div class="aura-list">
              ${(ap.radios || []).map(r => `
                <div class="aura-list-row" style="flex-wrap:wrap; gap:6px;">
                  <div><strong>${esc(r.band)}</strong> · Canal <span class="aura-mono">${esc(String(r.channel ?? 'N/D'))}</span> (${r.widthMhz ? `HT${r.widthMhz}` : 'N/D'})</div>
                  <div class="aura-mono" style="font-size:12px;">Util: ${numOrNd(r.channelUtilPct, '%')} · ${r.clients} clientes · ${numOrNd(r.txPowerDbm, ' dBm')} · Exp: ${numOrNd(r.satisfaction, '%')}</div>
                </div>
              `).join('') || '<div class="aura-sub">Rádios indisponíveis.</div>'}
            </div>
            <div class="aura-card-title" style="margin:14px 0 8px;">SSIDs Ativos</div>
            <div class="aura-list">
              ${(ap.ssids || []).map(s => `
                <div class="aura-list-row">
                  <span><strong>${esc(s.essid)}</strong> (${esc(s.band)} · Ch ${s.channel ?? '?'})</span>
                  <span class="aura-mono">${s.clients} clientes · Satisfação ${numOrNd(s.satisfaction, '%')}</span>
                </div>
              `).join('') || '<div class="aura-sub">Nenhum SSID reportado.</div>'}
            </div>
          </div>
          <div class="aura-card">
            <div class="aura-card-head"><div class="aura-card-title">Clientes Wireless Associados (${(ap.apClients || []).length})</div></div>
            <div class="aura-list" style="max-height:260px; overflow-y:auto;">
              ${(ap.apClients || []).map(c => `
                <div class="aura-list-row" style="font-size:12px;">
                  <div><strong>${esc(c.hostname)}</strong> <span class="aura-sub aura-mono">${esc(c.ip || '')}</span></div>
                  <div class="aura-mono">${c.signalDbm != null ? `${c.signalDbm} dBm` : 'N/D'} · ${c.txRateKbps ? `${Math.round(c.txRateKbps / 1000)}M` : ''}</div>
                </div>
              `).join('') || '<div class="aura-sub">Nenhum cliente wireless listado.</div>'}
            </div>
          </div>
        </div>
      ` : '<div class="aura-card"><div class="aura-sub">Access Point indisponível.</div></div>';
    } else if (activeTab === 'vlans') {
      bodyHtml = `
        <div class="aura-card">
          <div class="aura-card-head">
            <div class="aura-card-title">Segmentos de Rede & VLANs (${segments.length})</div>
            ${pill(segments[0]?.source || 'HISTORICAL', segments[0]?.source === 'LIVE_API' ? 'jade' : 'amber')}
          </div>
          <div style="overflow-x:auto;">
            <table class="aura-table">
              <thead><tr><th>VLAN</th><th>Nome</th><th>Sub-rede / Gateway</th><th>Propósito</th><th>Clientes</th><th>Tráfego</th><th>Origem</th></tr></thead>
              <tbody>
                ${segments.map(s => `
                  <tr>
                    <td class="aura-mono">${s.vlanId ?? 'VPN'}</td>
                    <td><strong>${esc(s.name)}</strong></td>
                    <td class="aura-mono">${esc(s.subnet || 'N/D')}</td>
                    <td>${esc(s.purpose || 'corporate')}</td>
                    <td class="aura-mono">${s.clientsCount ?? 'N/D'}</td>
                    <td class="aura-mono">${s.rxBytes != null ? `${fmtBytes(s.rxBytes)} / ${fmtBytes(s.txBytes)}` : 'N/D'}</td>
                    <td>${pill(s.source || 'HISTORICAL', s.source === 'LIVE_API' ? 'jade' : 'muted')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="aura-card" style="margin-top:14px;">
          <div class="aura-card-head"><div class="aura-card-title">Eventos Recentes do Controlador</div><span class="aura-sub">${events.length} registro(s)</span></div>
          <div class="aura-list">
            ${events.length ? events.map(e => `
              <div class="aura-list-row" style="font-size:12px;">
                <span>${esc(e.message)}</span>
                <span class="aura-sub aura-mono">${e.timestamp ? esc(new Date(e.timestamp).toLocaleString('pt-BR')) : ''}</span>
              </div>
            `).join('') : '<div class="aura-sub">Nenhum evento operacional recente retornado pelo controlador.</div>'}
          </div>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="aura-hero" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">Network Intelligence · UniFi SDN NOC</div>
            <div class="aura-sub">
              Controlador ${esc(ctrl.version ? `v${ctrl.version}` : 'N/D')} · Site '${esc(ctrl.site || 'default')}' ·
              ${m.authenticated ? `Autenticado (${m.devicesOnline ?? devices.length}/${m.devicesTotal ?? devices.length} online · ${m.totalClients ?? 'N/D'} clientes)` : `Estado: ${esc(m.connectionState || 'UNCONFIGURED')}`}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            ${pill(m.authenticated ? 'UNIFI CONECTADO' : (m.connectionState || 'DESCONECTADO'), m.authenticated ? 'jade' : 'amber')}
            ${pill(`WAN ${m.internetLatencyMs != null ? `${m.internetLatencyMs}ms` : 'N/D'}`, m.internetLatencyMs != null ? 'glacier' : 'muted')}
            ${pill(`PoE ${m.switchPoEUsageWatts != null ? `${m.switchPoEUsageWatts}W` : 'N/D'}`, 'iris')}
            <button type="button" id="noc-refresh-btn" class="aura-btn">Atualizar</button>
          </div>
        </div>
      </div>

      <div class="aura-segmented" style="margin-bottom:14px; flex-wrap:wrap;">
        ${[
          ['overview', 'Visão Geral & Topologia'],
          ['firewall', 'Firewall (USG-3P)'],
          ['switch', `Switch (${sw?.portsTotal || 18} Portas)`],
          ['ap', 'Access Point (AC LR)'],
          ['vlans', `VLANs (${segments.length}) & Eventos`]
        ].map(([k, lbl]) => `<button type="button" data-noc-tab="${k}" class="aura-seg-btn ${activeTab === k ? 'active' : ''}">${lbl}</button>`).join('')}
      </div>

      ${bodyHtml}
    `;

    stage.querySelectorAll('[data-noc-tab]').forEach(btn => {
      btn.addEventListener('click', () => { activeTab = btn.dataset.nocTab; paint(); });
    });
    stage.querySelectorAll('[data-noc-port]').forEach(btn => {
      btn.addEventListener('click', () => { selectedPortIdx = Number(btn.dataset.nocPort); paint(); });
    });
    stage.querySelector('#noc-refresh-btn')?.addEventListener('click', () => onRefresh && onRefresh());

    // Mount real ECharts WAN history chart on overview tab
    if (activeTab === 'overview' && charts) {
      const el = stage.querySelector('#noc-wan-chart');
      const latS = Array.isArray(history.wanLatencyMs) ? history.wanLatencyMs : [];
      const rxS = Array.isArray(history.wanRxMbps) ? history.wanRxMbps : [];
      if (el && (latS.length > 0 || rxS.length > 0)) {
        const labels = (latS.length >= rxS.length ? latS : rxS).map(p => new Date(p.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        charts.mount('noc-wan-chart', el, {
          backgroundColor: 'transparent',
          tooltip: { trigger: 'axis' },
          legend: { textStyle: { color: '#94A3B8', fontSize: 11 }, top: 0 },
          grid: { top: 28, left: 38, right: 16, bottom: 24 },
          xAxis: { type: 'category', data: labels, axisLabel: { color: '#64748B', fontSize: 10 } },
          yAxis: { type: 'value', axisLabel: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
          series: [
            { name: 'Latência WAN (ms)', type: 'line', smooth: true, data: latS.map(p => p.value), lineStyle: { color: '#43C9EF', width: 2 }, areaStyle: { color: 'rgba(67,201,239,0.14)' }, showSymbol: false },
            { name: 'Download WAN (Mbps)', type: 'line', smooth: true, data: rxS.map(p => p.value), lineStyle: { color: '#8075F5', width: 2 }, showSymbol: false }
          ]
        });
      } else if (el) {
        el.innerHTML = `<div style="height:100%; display:flex; align-items:center; justify-content:center;" class="aura-sub">Coletando histórico real em PostgreSQL (amostra atual: WAN ${m.internetLatencyMs ?? 'N/D'}ms · ${m.wanRxMbps ?? 'N/D'} Mbps)...</div>`;
      }
    }
  };

  paint();
}
