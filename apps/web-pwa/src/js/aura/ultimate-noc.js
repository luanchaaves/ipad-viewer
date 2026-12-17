/**
 * NEXUS AURA — Network Intelligence (Full UniFi SDN NOC)
 * Connected-root lifecycle with true non-destructive updateUltimateNocInPlace():
 * NEVER rebuilds DOM or resets tab/port selection on telemetry heartbeats!
 */
import { esc, fmtUptime, pill, numOrNd } from './utils.js';

function fmtBytes(b) {
  if (typeof b !== 'number' || !Number.isFinite(b) || b < 0) return 'N/D';
  if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  if (b >= 1e3) return `${(b / 1e3).toFixed(0)} KB`;
  return `${b} B`;
}

function mountWanChart(stage, history, m, charts) {
  const el = stage.querySelector('#noc-wan-chart');
  if (!el || !charts) return;
  const latS = Array.isArray(history?.wanLatencyMs) ? history.wanLatencyMs : [];
  const rxS = Array.isArray(history?.wanRxMbps) ? history.wanRxMbps : [];
  if (latS.length > 0 || rxS.length > 0) {
    const labels = (latS.length >= rxS.length ? latS : rxS).map(p =>
      new Date(p.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    charts.mount('noc-wan-chart', el, {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: { textStyle: { color: '#94A3B8', fontSize: 11 }, top: 0 },
      grid: { top: 28, left: 38, right: 16, bottom: 24 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#64748B', fontSize: 10 } },
      yAxis: { type: 'value', axisLabel: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      series: [
        { id: 'wan-lat', name: 'Latência WAN (ms)', type: 'line', smooth: true, data: latS.map(p => p.value), lineStyle: { color: '#43C9EF', width: 2 }, areaStyle: { color: 'rgba(67,201,239,0.14)' }, showSymbol: false },
        { id: 'wan-rx', name: 'Download WAN (Mbps)', type: 'line', smooth: true, data: rxS.map(p => p.value), lineStyle: { color: '#8075F5', width: 2 }, showSymbol: false }
      ]
    });
  } else {
    el.innerHTML = `<div style="height:100%; display:flex; align-items:center; justify-content:center;" class="aura-sub">Coletando histórico real em PostgreSQL (amostra atual: WAN ${m.internetLatencyMs ?? 'N/D'}ms · ${m.wanRxMbps ?? 'N/D'} Mbps)...</div>`;
  }
}

export function renderUltimateNoc(stage, initialData, { charts, api, app }) {
  let data = initialData || {};
  const persisted = app?.viewState || {};
  let activeTab = persisted.nocTab || stage._nocTab || 'overview';
  let selectedPortIdx = persisted.nocPortIdx || stage._nocPortIdx || null;

  const paint = () => {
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

    if (selectedPortIdx == null) {
      selectedPortIdx = sw?.ports?.find(p => p.up)?.portIdx ?? 1;
    }

    stage._nocTab = activeTab;
    stage._nocPortIdx = selectedPortIdx;
    if (app?.viewState) {
      app.viewState.nocTab = activeTab;
      app.viewState.nocPortIdx = selectedPortIdx;
    }

    const renderPortMatrix = () => {
      if (!sw || !Array.isArray(sw.ports) || sw.ports.length === 0) {
        return '<div class="aura-sub">Matriz de portas indisponível — conecte a API autenticada do UniFi.</div>';
      }
      const sel = sw.ports.find(p => p.portIdx === selectedPortIdx) || sw.ports[0];
      return `
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(84px, 1fr)); gap:8px; margin-bottom:14px;">
          ${sw.ports.map(p => {
            const isSel = p.portIdx === sel?.portIdx;
            const border = isSel ? 'var(--aura-glacier)' : (p.up ? 'rgba(69,212,164,0.45)' : 'rgba(255,255,255,0.08)');
            const bg = isSel ? 'rgba(67,201,239,0.18)' : (p.up ? 'rgba(69,212,164,0.08)' : 'rgba(255,255,255,0.025)');
            const spd = p.up ? (p.speedMbps >= 1000 ? '1G' : `${p.speedMbps || '?'}M`) : 'OFF';
            return `
              <button type="button" data-noc-port="${p.portIdx}" aria-pressed="${isSel}" style="
                display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px;
                padding:8px 4px; border-radius:10px; border:1.5px solid ${border}; background:${bg};
                color:var(--aura-pearl); cursor:pointer; min-height:66px; transition:transform 140ms ease, border-color 140ms ease;
              ">
                <div style="display:flex; align-items:center; gap:4px; font-size:11px; font-weight:700;">
                  <span style="width:7px; height:7px; border-radius:50%; background:${p.up ? '#45D4A4' : '#4B5563'};"></span>
                  <span>P${p.portIdx}</span>
                  ${p.media === 'SFP' ? '<span style="font-size:9px; color:var(--aura-iris);">SFP</span>' : ''}
                </div>
                <div class="aura-mono" style="font-size:10px; color:${p.up ? 'var(--aura-jade)' : 'var(--aura-muted)'};">${spd}</div>
                ${p.poePowerW > 0 ? `<div class="aura-mono" style="font-size:9px; color:var(--aura-amber);">PoE ${p.poePowerW}W</div>` : (p.isUplink ? '<div style="font-size:9px; color:var(--aura-glacier);">UPLINK</div>' : '<div style="font-size:9px; opacity:0.35;">—</div>')}
              </button>
            `;
          }).join('')}
        </div>
        ${sel ? `
          <div id="noc-port-detail" class="aura-card" style="padding:16px; background:rgba(15,23,42,0.62); border-color:rgba(67,201,239,0.28);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
              <div>
                <div id="noc-port-detail-title" style="font-weight:700; font-size:15px;">Porta ${sel.portIdx} — ${esc(sel.name)} ${sel.isUplink ? pill('UPLINK', 'glacier') : ''}</div>
                <div class="aura-sub">Mídia: ${esc(sel.media)} · Modo somente leitura (alteração de portas/PoE bloqueada)</div>
              </div>
              <div>${sel.up ? pill(`ONLINE · ${sel.speedMbps || '?'} Mbps ${sel.fullDuplex ? 'FDX' : ''}`, 'jade') : pill('DESCONECTADA', 'muted')}</div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:10px;">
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

    let bodyHtml = '';
    if (activeTab === 'overview') {
      const nodes = Array.isArray(topo.nodes) ? topo.nodes : [];
      const links = Array.isArray(topo.links || topo.edges) ? (topo.links || topo.edges) : [];
      bodyHtml = `
        <div class="aura-grid" style="margin-bottom:14px;">
          ${devices.map(d => {
            const targetTab = d.role === 'GATEWAY' ? 'firewall' : (d.role === 'SWITCH' ? 'switch' : 'ap');
            return `
              <button type="button" data-noc-tab="${targetTab}" class="aura-card elevated interactive span-4 span-md-6" style="text-align:left; cursor:pointer;">
                <div class="aura-card-head" style="margin-bottom:6px; width:100%;">
                  <span style="font-weight:700; font-size:15px;">${esc(d.name)}</span>
                  ${pill(d.status || 'UNKNOWN', d.status === 'HEALTHY' ? 'jade' : 'amber')}
                </div>
                <div class="aura-sub" style="margin-bottom:10px;">${esc(d.model)} ${d.modelCode ? `· <span class="aura-mono">${esc(d.modelCode)}</span>` : ''}</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; width:100%; font-size:12px;">
                  <div>CPU: <span class="aura-mono" id="noc-ov-cpu-${esc(d.role)}">${numOrNd(d.cpuUsagePct, '%')}</span></div>
                  <div>RAM: <span class="aura-mono" id="noc-ov-ram-${esc(d.role)}">${numOrNd(d.ramUsagePct, '%')}</span></div>
                  <div>Uptime: <span class="aura-mono">${fmtUptime(d.uptime)}</span></div>
                  <div>IP: <span class="aura-mono">${esc(d.ip || 'N/D')}</span></div>
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="aura-grid">
          <div class="aura-card span-6">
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
                      ${esc(l.port || '')} ${l.speed ? `· ${esc(l.speed)}` : ''} ${l.poeWatts ? `· PoE ${l.poeWatts}W` : ''}
                      ${pill(l.provenance || 'LIVE_API', l.provenance === 'LIVE_API' ? 'jade' : 'muted')}
                    </div>
                  </div>
                `;
              }).join('') : '<div class="aura-sub">Nenhum link descoberto.</div>'}
            </div>
          </div>
          <div class="aura-card span-6">
            <div class="aura-card-head">
              <div class="aura-card-title">Série Temporal WAN & Clientes (PostgreSQL)</div>
              ${pill(m.source || 'UNAVAILABLE', m.authenticated ? 'jade' : 'amber')}
            </div>
            <div id="noc-wan-chart" style="height:240px; width:100%;"></div>
          </div>
        </div>
      `;
    } else if (activeTab === 'firewall') {
      bodyHtml = gw ? `
        <div id="noc-panel-firewall" class="aura-grid">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">CPU USG-3P</div><div class="aura-kpi" id="noc-fw-cpu">${numOrNd(gw.cpuUsagePct, '%')}</div><div class="aura-sub">Firmware ${esc(gw.firmware || 'N/D')}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Memória RAM</div><div class="aura-kpi" id="noc-fw-ram">${numOrNd(gw.ramUsagePct, '%')}</div><div class="aura-sub">Uptime ${fmtUptime(gw.uptime)}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Latência WAN / Drops</div><div class="aura-kpi" id="noc-fw-lat">${numOrNd(m.internetLatencyMs, 'ms')}</div><div class="aura-sub">Drops: ${m.wanDrops ?? 'N/D'} · WAN ${esc(m.wanStatus || 'N/D')}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Tráfego WAN (DL / UL)</div><div class="aura-kpi-sm" id="noc-fw-traf">${m.wanRxMbps != null ? `${m.wanRxMbps}↓ / ${m.wanTxMbps}↑ Mbps` : 'N/D'}</div><div class="aura-sub">Link ${gw.wan?.speedMbps ? `${gw.wan.speedMbps} Mbps` : 'N/D'}</div></div>
          <div class="aura-card span-12">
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
        </div>
      ` : '<div class="aura-card"><div class="aura-sub">Gateway USG-3P indisponível.</div></div>';
    } else if (activeTab === 'switch') {
      bodyHtml = sw ? `
        <div id="noc-panel-switch" class="aura-grid">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">CPU / RAM Switch</div><div class="aura-kpi-sm" id="noc-sw-cpuram">${numOrNd(sw.cpuUsagePct, '%')} / ${numOrNd(sw.ramUsagePct, '%')}</div><div class="aura-sub">Firmware ${esc(sw.firmware || 'N/D')}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Consumo PoE</div><div class="aura-kpi" id="noc-sw-poe">${sw.poeWattsUsed != null ? `${sw.poeWattsUsed}W` : 'N/D'}</div><div class="aura-sub">Capacidade real: ${sw.poeWattsMax != null ? `${sw.poeWattsMax}W` : 'N/D'}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Portas Ativas</div><div class="aura-kpi">${sw.portsActive ?? 'N/D'} / ${sw.portsTotal ?? 'N/D'}</div><div class="aura-sub">16 RJ45 PoE+ + 2 SFP</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Temperatura / Uptime</div><div class="aura-kpi" id="noc-sw-temp">${numOrNd(sw.temperatureC, '°C')}</div><div class="aura-sub">Uptime ${fmtUptime(sw.uptime)}</div></div>
          <div class="aura-card span-12">
            <div class="aura-card-head">
              <div class="aura-card-title">Painel Interativo de Portas — ${esc(sw.name)} (${esc(sw.model)})</div>
              ${pill('READ-ONLY', 'iris')}
            </div>
            ${renderPortMatrix()}
          </div>
        </div>
      ` : '<div class="aura-card"><div class="aura-sub">Switch US-16-150W indisponível.</div></div>';
    } else if (activeTab === 'ap') {
      bodyHtml = ap ? `
        <div id="noc-panel-ap" class="aura-grid">
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Modelo Reconciliado</div><div style="font-weight:700; font-size:15px; margin:6px 0;">${esc(ap.model)}</div><div class="aura-sub">Código API: <span class="aura-mono">${esc(ap.modelCode || 'N/D')}</span> · FW ${esc(ap.firmware || 'N/D')}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">CPU / RAM AP</div><div class="aura-kpi-sm" id="noc-ap-cpuram">${numOrNd(ap.cpuUsagePct, '%')} / ${numOrNd(ap.ramUsagePct, '%')}</div><div class="aura-sub">Temp: ${ap.hasTemperature ? `${ap.temperatureC}°C` : 'N/D (sem sensor)'}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Clientes Wi-Fi</div><div class="aura-kpi" id="noc-ap-clients">${ap.clientsConnected ?? 'N/D'}</div><div class="aura-sub">Uptime ${fmtUptime(ap.uptime)}</div></div>
          <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Uplink Switch</div><div class="aura-kpi-sm">${ap.uplink?.speedMbps ? `${ap.uplink.speedMbps} Mbps` : 'N/D'}</div><div class="aura-sub">Porta remota: ${ap.uplink?.uplinkRemotePort ?? 'N/D'}</div></div>
          <div class="aura-card span-6">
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
          <div class="aura-card span-6">
            <div class="aura-card-head"><div class="aura-card-title">Clientes Wireless Associados (${(ap.apClients || []).length})</div></div>
            <div class="aura-list" style="max-height:280px; overflow-y:auto;">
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
        <div id="noc-panel-vlans" class="aura-grid">
          <div class="aura-card span-12">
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
          <div class="aura-card span-12">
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
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="aura-card hero-accent" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">Network Intelligence · UniFi SDN NOC</div>
            <div class="aura-sub" id="noc-sub-summary">
              Controlador ${esc(ctrl.version ? `v${ctrl.version}` : 'N/D')} · Site '${esc(ctrl.site || 'default')}' ·
              ${m.authenticated ? `Autenticado (${m.devicesOnline ?? devices.length}/${m.devicesTotal ?? devices.length} online · ${m.totalClients ?? 'N/D'} clientes)` : `Estado: ${esc(m.connectionState || 'UNCONFIGURED')}`}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span id="noc-pill-auth">${pill(m.authenticated ? 'UNIFI CONECTADO' : (m.connectionState || 'DESCONECTADO'), m.authenticated ? 'jade' : 'amber')}</span>
            <span id="noc-pill-wan">${pill(`WAN ${m.internetLatencyMs != null ? `${m.internetLatencyMs}ms` : 'N/D'}`, m.internetLatencyMs != null ? 'glacier' : 'muted')}</span>
            <span id="noc-pill-poe">${pill(`PoE ${m.switchPoEUsageWatts != null ? `${m.switchPoEUsageWatts}W` : 'N/D'}`, 'iris')}</span>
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
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.nocTab;
        paint();
      });
    });
    stage.querySelectorAll('[data-noc-port]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedPortIdx = Number(btn.dataset.nocPort);
        paint();
      });
    });
    stage.querySelector('#noc-refresh-btn')?.addEventListener('click', async () => {
      const btn = stage.querySelector('#noc-refresh-btn');
      if (btn) { btn.disabled = true; btn.textContent = 'Atualizando...'; }
      try {
        const fresh = await api.get('/network');
        if (fresh) { data = fresh; paint(); }
      } catch {
        if (btn) { btn.disabled = false; btn.textContent = 'Atualizar'; }
      }
    });

    if (activeTab === 'overview') {
      mountWanChart(stage, history, m, charts);
    }
  };

  paint();
}

/**
 * Strictly non-destructive in-place update on telemetry tick:
 * NEVER rebuilds DOM, NEVER resets active tab or selected switch port!
 */
export function updateUltimateNocInPlace(stage, data, { charts }) {
  if (!stage || !stage.isConnected || !data) return;
  const m = data.metrics || {};
  const devices = Array.isArray(data.devices) ? data.devices : [];
  const ctrl = data.controller || {};
  const gw = devices.find(d => d.role === 'GATEWAY');
  const sw = devices.find(d => d.role === 'SWITCH');
  const ap = devices.find(d => d.role === 'ACCESS_POINT');

  const setHtml = (sel, html) => { const el = stage.querySelector(sel); if (el) el.innerHTML = html; };
  const setTxt = (sel, txt) => { const el = stage.querySelector(sel); if (el) el.textContent = txt; };

  setHtml('#noc-pill-wan', pill(`WAN ${m.internetLatencyMs != null ? `${m.internetLatencyMs}ms` : 'N/D'}`, m.internetLatencyMs != null ? 'glacier' : 'muted'));
  setHtml('#noc-pill-poe', pill(`PoE ${m.switchPoEUsageWatts != null ? `${m.switchPoEUsageWatts}W` : 'N/D'}`, 'iris'));
  setTxt('#noc-sub-summary', `Controlador ${ctrl.version ? `v${ctrl.version}` : 'N/D'} · Site '${ctrl.site || 'default'}' · ${m.authenticated ? `Autenticado (${m.devicesOnline ?? devices.length}/${m.devicesTotal ?? devices.length} online · ${m.totalClients ?? 'N/D'} clientes)` : `Estado: ${m.connectionState || 'UNCONFIGURED'}`}`);

  for (const d of devices) {
    setTxt(`#noc-ov-cpu-${d.role}`, numOrNd(d.cpuUsagePct, '%'));
    setTxt(`#noc-ov-ram-${d.role}`, numOrNd(d.ramUsagePct, '%'));
  }
  if (gw) {
    setTxt('#noc-fw-cpu', numOrNd(gw.cpuUsagePct, '%'));
    setTxt('#noc-fw-ram', numOrNd(gw.ramUsagePct, '%'));
    setTxt('#noc-fw-lat', numOrNd(m.internetLatencyMs, 'ms'));
    setTxt('#noc-fw-traf', m.wanRxMbps != null ? `${m.wanRxMbps}↓ / ${m.wanTxMbps}↑ Mbps` : 'N/D');
  }
  if (sw) {
    setTxt('#noc-sw-cpuram', `${numOrNd(sw.cpuUsagePct, '%')} / ${numOrNd(sw.ramUsagePct, '%')}`);
    setTxt('#noc-sw-poe', sw.poeWattsUsed != null ? `${sw.poeWattsUsed}W` : 'N/D');
    setTxt('#noc-sw-temp', numOrNd(sw.temperatureC, '°C'));
  }
  if (ap) {
    setTxt('#noc-ap-cpuram', `${numOrNd(ap.cpuUsagePct, '%')} / ${numOrNd(ap.ramUsagePct, '%')}`);
    setTxt('#noc-ap-clients', String(ap.clientsConnected ?? 'N/D'));
  }
  if (stage._nocTab === 'overview') {
    mountWanChart(stage, data.history || {}, m, charts);
  }
}
