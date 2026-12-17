/**
 * NEXUS AURA — Integration Studio (ADMIN-only Guided Configuration)
 * Zero .env edits, zero Docker restarts, zero secret exposure (write-only AES-256-GCM).
 * Supports: Proxmox multi-host, UniFi Controller, GitHub, Windows Agent, OBS, Applications, External Backup (Restic).
 */
import { icon } from './icons.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

const CATEGORY_META = {
  PROXMOX: {
    label: 'Proxmox VE',
    badge: 'MULTI-HOST',
    iconKey: 'server',
    accent: 'glacier',
    desc: 'Conecte hypervisors independentes via API Token PVEAuditor (privsep=1) com TLS Pinning assistido.',
    endpointPlaceholder: 'https://host-proxmox:8006',
    secretLabel: 'Token Secret (PVEAPIToken — write-only)'
  },
  UNIFI: {
    label: 'UniFi SDN',
    badge: 'VIEW-ONLY',
    iconKey: 'network',
    accent: 'iris',
    desc: 'Conecte o UniFi Network Controller usando conta local dedicada exclusivamente View Only.',
    endpointPlaceholder: 'https://unifi-controller:8443',
    secretLabel: 'Senha View-Only (write-only)'
  },
  GITHUB: {
    label: 'GitHub',
    badge: 'READ-ONLY PAT',
    iconKey: 'devops',
    accent: 'orchid',
    desc: 'Monitore repositórios, Actions e DORA reais via Fine-Grained Personal Access Token read-only.',
    endpointPlaceholder: 'https://api.github.com',
    secretLabel: 'Fine-Grained PAT Read-Only (write-only)'
  },
  WORKSTATION: {
    label: 'Windows Agent',
    badge: 'PKI STRICT',
    iconKey: 'gaming',
    accent: 'jade',
    desc: 'Supervisão de agentes pareados via HTTPS estrito (Root CA privada + CRL DER).',
    endpointPlaceholder: '',
    secretLabel: ''
  },
  OBS: {
    label: 'OBS Studio',
    badge: 'WEBSOCKET V5',
    iconKey: 'streaming',
    accent: 'amber',
    desc: 'Conecte o OBS WebSocket v5 para telemetria real de cenas, gravação e transmissão.',
    endpointPlaceholder: 'ws://workstation-lan:4455',
    secretLabel: 'Senha WebSocket OBS (write-only)'
  },
  APPLICATION: {
    label: 'Aplicações',
    badge: 'HTTPS PROBE',
    iconKey: 'apps',
    accent: 'jade',
    desc: 'Cadastre endpoints HTTPS produtivos ou em desenvolvimento no agendador de health checks ao vivo.',
    endpointPlaceholder: 'https://servico.seudominio.com.br',
    secretLabel: ''
  },
  BACKUP: {
    label: 'Backup Restic',
    badge: 'OFF-HOST',
    iconKey: 'shield',
    accent: 'amber',
    desc: 'Configure destino externo autorizado (SFTP, S3, B2, REST) com validação antes de qualquer prune.',
    endpointPlaceholder: 'sftp:backup@nas.local:/backups/nexus-restic',
    secretLabel: 'Senha de Criptografia Restic (write-only)'
  },
  DISCORD: {
    label: 'Discord',
    badge: 'OFFICIAL API',
    iconKey: 'deck',
    accent: 'iris',
    desc: 'Integração autorizada com Discord (Bot oficial com permissões mínimas ou Modo Local Windows). Zero self-bots ou tokens pessoais.',
    endpointPlaceholder: 'https://discord.com/api/v10',
    secretLabel: 'Bot Token Oficial Discord (opcional em LOCAL_ONLY · write-only)'
  },
  AI_PROVIDER: {
    label: 'AI Providers',
    badge: 'AI OFFICE',
    iconKey: 'ai',
    accent: 'glacier',
    desc: 'Cadastre Claude Code, Antigravity, OpenAI Codex, ChatGPT ou agentes customizados para o AI Office via eventos/hooks assinados.',
    endpointPlaceholder: 'hook://nexus/ai-events',
    secretLabel: 'Chave de Ingestão X-AI-Provider-Key (write-only)'
  }
};

function statusPill(status) {
  const s = String(status || 'UNCONFIGURED').toUpperCase();
  if (['AUTHENTICATED_READ_ONLY', 'REACHABLE', 'LIVE_AGENT', 'READY_VERIFIED', 'ONLINE', 'HEALTHY'].includes(s)) {
    return `<span class="aura-pill jade">${esc(s)}</span>`;
  }
  if (['UNCONFIGURED', 'UNKNOWN', 'DISCONNECTED'].includes(s)) {
    return `<span class="aura-pill muted">${esc(s)}</span>`;
  }
  return `<span class="aura-pill crimson">${esc(s)}</span>`;
}

export async function renderIntegrationStudio(container, { api, app, currentUser }) {
  const isAdmin = currentUser?.role === 'ADMIN';

  if (!isAdmin) {
    container.innerHTML = `
      <div class="aura-card elevated span-12" style="padding:24px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px;">
          <div style="display:flex; align-items:center; gap:14px;">
            <div style="width:44px; height:44px; border-radius:14px; display:flex; align-items:center; justify-content:center; background:rgba(128,117,245,0.16); color:var(--aura-iris);">${icon('shield', 22)}</div>
            <div>
              <div style="font-size:17px; font-weight:700;">Integration Studio · Acesso Restrito a ADMIN</div>
              <div class="aura-sub" style="margin-top:3px;">Sessão atual: <strong>${esc(currentUser?.username || 'kiosk')}</strong> (${esc(currentUser?.role || 'KIOSK')}). Credenciais e conectores só podem ser configurados por administradores autenticados.</div>
            </div>
          </div>
          <button type="button" class="aura-btn primary" id="studio-switch-admin">Entrar como ADMIN</button>
        </div>
      </div>
    `;
    container.querySelector('#studio-switch-admin')?.addEventListener('click', () => {
      app.logoutAndLock();
    });
    return;
  }

  let studioData = null;
  let activeCat = 'PROXMOX';
  let editingId = null;
  let probedTls = null;
  let discoveredGhRepos = null; // In-memory list returned by POST /integrations/github/discover-repos
  let feedback = null;
  // Strictly in-memory form draft state during editing — NEVER written to localStorage/sessionStorage.
  // Cleared immediately upon save, cancel, category switch, navigation away, or session end.
  let draft = null;

  const clearDraft = () => {
    if (draft) {
      draft.secret = '';
      draft = null;
    }
    probedTls = null;
  };

  // Wipe temporary in-memory draft & secret if session ends or page hides
  const onSessionEnd = () => { clearDraft(); };
  window.addEventListener('nexus:session-ended', onSessionEnd);
  window.addEventListener('pagehide', onSessionEnd, { once: true });

  const captureDraftFromDom = () => {
    const form = container.querySelector('#is-form');
    if (!form) return;
    const val = (sel) => {
      const el = container.querySelector(sel);
      return el ? el.value : undefined;
    };
    const checked = (sel) => {
      const el = container.querySelector(sel);
      return el ? Boolean(el.checked) : undefined;
    };
    draft = {
      ...(draft || {}),
      cat: activeCat,
      editingId,
      name: val('#is-name'),
      endpoint: val('#is-endpoint'),
      secret: val('#is-secret'),
      alias: val('#is-alias'),
      tokenId: val('#is-token-id'),
      username: val('#is-username'),
      site: val('#is-site'),
      owner: val('#is-owner'),
      repoMode: container.querySelector('#is-gh-mode .aura-seg-btn.active')?.dataset?.ghMode || draft?.repoMode,
      repos: val('#is-repos'),
      serviceStage: val('#is-stage'),
      retentionDaily: val('#is-ret-d'),
      retentionWeekly: val('#is-ret-w'),
      retentionMonthly: val('#is-ret-m'),
      authorizedDest: checked('#is-auth-dest'),
      pinnedFingerprint: val('#is-fingerprint'),
      tlsConfirmed: checked('#is-tls-confirmed')
    };
  };

  const loadData = async () => {
    studioData = await api.get('/integrations/studio');
  };

  try {
    await loadData();
  } catch (err) {
    container.innerHTML = `<div class="aura-card span-12"><div class="aura-sub" style="color:var(--aura-crimson);">Falha ao carregar Integration Studio: ${esc(err.message)}</div></div>`;
    return;
  }

  const paint = () => {
    const meta = CATEGORY_META[activeCat];
    const allDyn = Array.isArray(studioData?.integrations) ? studioData.integrations : [];
    const catDyn = allDyn.filter(i => String(i.type).toUpperCase() === activeCat);
    const eff = studioData?.effectiveState || {};
    const editingRec = editingId ? catDyn.find(i => i.id === editingId) : null;

    // Effective runtime summary cards per category
    let liveSummaryHtml = '';
    if (activeCat === 'PROXMOX') {
      const nodes = Array.isArray(eff.proxmox) ? eff.proxmox : [];
      liveSummaryHtml = `
        <div class="aura-list">
          ${nodes.length ? nodes.map(n => `
            <div class="aura-list-row" style="gap:10px; flex-wrap:wrap;">
              <div>
                <div style="font-weight:600;">${esc(n.alias || n.name)} <span class="aura-pill ${n.configSource === 'POSTGRES_DYNAMIC' ? 'iris' : 'muted'}" style="margin-left:6px;">${esc(n.configSource)}</span></div>
                <div class="aura-sub aura-mono" style="font-size:11px;">${esc(n.endpoint || 'N/D')} · ${esc(n.tokenId || 'sem token')}</div>
              </div>
              <div style="display:flex; gap:6px; align-items:center;">
                <span class="aura-pill ${n.configured ? 'jade' : 'amber'}">${n.configured ? 'CONFIGURADO' : 'PENDENTE'}</span>
                ${n.pinnedFingerprint ? `<span class="aura-pill glacier" title="${esc(n.pinnedFingerprint)}">TLS PINNED</span>` : '<span class="aura-pill amber">SEM PIN</span>'}
              </div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum hypervisor configurado ainda.</div>'}
        </div>
      `;
    } else if (activeCat === 'UNIFI') {
      const u = eff.unifi || {};
      liveSummaryHtml = `
        <div class="aura-list">
          <div class="aura-list-row"><span>Controller URL</span><span class="aura-mono">${esc(u.endpoint || 'N/D')}</span></div>
          <div class="aura-list-row"><span>Usuário View-Only · Site</span><span class="aura-mono">${esc(u.username || 'N/D')} · ${esc(u.site || 'default')}</span></div>
          <div class="aura-list-row"><span>Origem · Estado</span><span><span class="aura-pill muted">${esc(u.configSource || 'UNCONFIGURED')}</span> ${statusPill(u.configured ? u.authStatus : 'UNCONFIGURED')}</span></div>
        </div>
      `;
    } else if (activeCat === 'GITHUB') {
      const g = eff.github || {};
      const isAllMode = g.repoMode === 'ALL';
      liveSummaryHtml = `
        <div class="aura-list">
          <div class="aura-list-row"><span>Owner / Org</span><span class="aura-mono">${esc(g.owner || 'N/D')}</span></div>
          <div class="aura-list-row"><span>Escopo de Repositórios</span><span class="aura-pill ${isAllMode ? 'jade' : 'iris'}">${isAllMode ? 'ALL · AUTO-SYNC' : `SELECIONADOS (${(g.repos || []).length})`}</span></div>
          <div class="aura-list-row"><span>Repositórios Descobertos</span><span class="aura-mono">${g.discoveredReposCount != null ? `${g.discoveredReposCount} autorizados` : (isAllMode ? 'Auto-descoberta ativa' : `${(g.repos || []).length} fixos`)}</span></div>
          <div class="aura-list-row"><span>Token · Rate Limit</span><span><span class="aura-pill ${g.configured ? 'jade' : 'amber'}">${g.configured ? 'PAT ATIVO' : 'SEM PAT'}</span> <span class="aura-mono" style="margin-left:6px;">${g.rateLimitRemaining ?? 'N/D'}</span></span></div>
        </div>
      `;
    } else if (activeCat === 'WORKSTATION') {
      const devs = Array.isArray(eff.workstation?.devices) ? eff.workstation.devices : [];
      liveSummaryHtml = `
        <div class="aura-list">
          ${devs.length ? devs.map(d => `
            <div class="aura-list-row" style="gap:10px; flex-wrap:wrap;">
              <div>
                <div style="font-weight:600;">${esc(d.name || d.id)} <span class="aura-mono aura-sub">(${esc(d.id)})</span></div>
                <div class="aura-sub">Plataforma: ${esc(d.platform || 'N/D')} · Último heartbeat: ${d.lastHeartbeatAt ? esc(new Date(d.lastHeartbeatAt).toLocaleString('pt-BR')) : 'N/D'}</div>
              </div>
              <div style="display:flex; gap:8px; align-items:center;">
                ${statusPill(d.status)}
                <button type="button" class="aura-btn danger" data-revoke-dev="${esc(d.id)}" style="padding:6px 10px; font-size:11px;">Revogar</button>
              </div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum dispositivo pareado.</div>'}
        </div>
      `;
    } else if (activeCat === 'OBS') {
      const o = eff.obs || {};
      liveSummaryHtml = `
        <div class="aura-list">
          <div class="aura-list-row"><span>Endpoint WebSocket</span><span class="aura-mono">${esc(o.endpoint || 'N/D')}</span></div>
          <div class="aura-list-row"><span>Origem · Estado</span><span><span class="aura-pill muted">${esc(o.configSource || 'UNCONFIGURED')}</span> <span class="aura-pill ${o.configured ? 'jade' : 'muted'}">${o.configured ? 'CONFIGURADO' : 'INATIVO'}</span></span></div>
        </div>
      `;
    } else if (activeCat === 'APPLICATION') {
      const targets = Array.isArray(eff.applications?.targets) ? eff.applications.targets : [];
      liveSummaryHtml = `
        <div class="aura-list" style="max-height:220px; overflow-y:auto;">
          ${targets.map(t => `
            <div class="aura-list-row">
              <div><span style="font-weight:600;">${esc(t.name)}</span> <span class="aura-pill ${t.isDynamic ? 'iris' : 'muted'}" style="margin-left:6px;">${t.isDynamic ? 'DYNAMIC' : 'CORE'}</span></div>
              <div class="aura-mono" style="font-size:12px;">${t.latencyMs != null ? `${t.latencyMs}ms` : 'N/D'} · ${statusPill(t.status)}</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (activeCat === 'BACKUP') {
      const b = eff.backup || {};
      const hs = b.hostStatus || null;
      liveSummaryHtml = `
        <div class="aura-list">
          <div class="aura-list-row"><span>Destino Configurado</span><span class="aura-mono">${esc(b.repository || 'Pendente')}</span></div>
          <div class="aura-list-row"><span>Autorizado · Senha AES-GCM</span><span><span class="aura-pill ${b.authorizedDest ? 'jade' : 'amber'}">${b.authorizedDest ? 'AUTORIZADO' : 'PENDENTE'}</span> <span class="aura-pill ${b.hasSecret ? 'jade' : 'amber'}">${b.hasSecret ? 'SALVA' : 'AUSENTE'}</span></span></div>
          <div class="aura-list-row"><span>Autenticação · Repositório</span><span><span class="aura-pill ${hs?.authVerified ? 'jade' : 'muted'}">${hs?.authVerified ? 'VERIFICADA' : 'NÃO VERIFICADA'}</span> <span class="aura-pill ${hs?.repositoryExists === true ? 'jade' : 'muted'}">${hs?.repositoryExists === true ? 'EXISTE' : (hs?.repositoryExists === false ? 'INEXISTENTE' : 'N/D')}</span></span></div>
          <div class="aura-list-row"><span>Backup · Restauração</span><span><span class="aura-pill ${hs?.backupExecuted ? 'jade' : 'muted'}">${hs?.backupExecuted ? 'EXECUTADO' : 'PENDENTE'}</span> <span class="aura-pill ${hs?.restoreVerified ? 'jade' : 'muted'}">${hs?.restoreVerified ? 'VERIFICADA' : 'PENDENTE'}</span></span></div>
          <div class="aura-list-row"><span>Retenção</span><span class="aura-mono">${b.retentionDaily ?? 7}d / ${b.retentionWeekly ?? 4}w / ${b.retentionMonthly ?? 6}m</span></div>
        </div>
      `;
    } else if (activeCat === 'DISCORD') {
      const dc = eff.discord || {};
      liveSummaryHtml = `
        <div class="aura-list">
          <div class="aura-list-row"><span>Modo Autorizado</span><span class="aura-mono">${esc(dc.mode || 'LOCAL_ONLY')}</span></div>
          <div class="aura-list-row"><span>Estado · Token Bot</span><span>${statusPill(dc.lastStatus || 'UNCONFIGURED')} <span class="aura-pill ${dc.hasSecret ? 'jade' : 'muted'}">${dc.hasSecret ? 'BOT SALVO' : 'LOCAL ONLY'}</span></span></div>
          <div class="aura-list-row"><span>Compliance</span><span class="aura-sub">Zero self-bots · Zero gravação de chamadas</span></div>
        </div>
      `;
    } else if (activeCat === 'AI_PROVIDER') {
      const aps = Array.isArray(eff.aiProviders) ? eff.aiProviders : [];
      liveSummaryHtml = `
        <div class="aura-list">
          ${aps.length ? aps.map(p => `
            <div class="aura-list-row">
              <div><strong>${esc(p.name)}</strong> <span class="aura-pill iris">${esc(p.provider)}</span></div>
              <div>${statusPill(p.lastStatus || 'READY_FOR_EVENTS')}</div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum AI Provider cadastrado. Cadastre Claude Code, Antigravity, OpenAI Codex ou ChatGPT ao lado para ativar o AI Office.</div>'}
          <div class="aura-list-row"><span>Endpoint de Ingestão</span><span class="aura-mono" style="font-size:11px;">POST /api/v1/ai/events (Header X-AI-Provider-Key)</span></div>
        </div>
      `;
    }

    // Dynamic form per category — uses in-memory draft when present so TLS discovery/banner updates NEVER wipe inputs!
    const showForm = activeCat !== 'WORKSTATION';
    const supportsTls = activeCat === 'PROXMOX' || activeCat === 'UNIFI';
    const d = (draft && draft.cat === activeCat && draft.editingId === editingId) ? draft : null;
    const defaultName = activeCat === 'UNIFI' ? 'UniFi Controller' : activeCat === 'GITHUB' ? 'GitHub DevOps' : activeCat === 'OBS' ? 'OBS Studio' : activeCat === 'BACKUP' ? 'Off-Host Restic Backup' : '';
    const curName = d?.name !== undefined ? d.name : (editingRec?.name || defaultName);
    const curEndpoint = d?.endpoint !== undefined ? d.endpoint : (editingRec?.endpoint || (activeCat === 'GITHUB' ? 'https://api.github.com' : ''));
    const curSecret = d?.secret || '';
    const curCfg = editingRec?.config || {};

    let extraFieldsHtml = '';
    if (activeCat === 'PROXMOX') {
      const aliasVal = d?.alias !== undefined ? d.alias : (curCfg.alias || '');
      const tokenIdVal = d?.tokenId !== undefined ? d.tokenId : (curCfg.tokenId || 'nexus-monitor@pve!nexus-token');
      extraFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Alias do Node (ex.: pve-01)</label>
            <input id="is-alias" class="aura-input" placeholder="pve-01" value="${esc(aliasVal)}">
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Token ID (user@realm!token)</label>
            <input id="is-token-id" class="aura-input aura-mono" placeholder="nexus-monitor@pve!nexus-token" value="${esc(tokenIdVal)}">
          </div>
        </div>
      `;
    } else if (activeCat === 'UNIFI') {
      const userVal = d?.username !== undefined ? d.username : (curCfg.username || 'nexus-monitor');
      const siteVal = d?.site !== undefined ? d.site : (curCfg.site || 'default');
      extraFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Usuário Local View-Only</label>
            <input id="is-username" class="aura-input" placeholder="nexus-monitor" value="${esc(userVal)}">
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Site UniFi</label>
            <input id="is-site" class="aura-input aura-mono" placeholder="default" value="${esc(siteVal)}">
          </div>
        </div>
      `;
    } else if (activeCat === 'GITHUB') {
      const ownerVal = d?.owner !== undefined ? d.owner : (curCfg.owner || eff.github?.owner || 'luanchaaves');
      const curGhMode = d?.repoMode || curCfg.repoMode || eff.github?.repoMode || 'ALL';
      const reposVal = d?.repos !== undefined
        ? d.repos
        : (curGhMode === 'ALL' ? 'ALL' : (Array.isArray(curCfg.repos) ? curCfg.repos.join(', ') : (curCfg.repos || '')));
      const selectedSet = new Set(
        String(reposVal || '').split(',').map(s => s.trim()).filter(s => s && s.toUpperCase() !== 'ALL' && s.toUpperCase() !== 'TODOS')
      );
      extraFieldsHtml = `
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <div class="aura-segmented" id="is-gh-mode">
            <button type="button" class="aura-seg-btn ${curGhMode === 'ALL' ? 'active' : ''}" data-gh-mode="ALL">Todos os repositórios (ALL)</button>
            <button type="button" class="aura-seg-btn ${curGhMode !== 'ALL' ? 'active' : ''}" data-gh-mode="SELECTED">Projetos específicos</button>
          </div>
          <button type="button" class="aura-btn" id="is-gh-discover-btn" style="min-height:36px; padding:0 12px; font-size:12px;">Descobrir Repositórios (PAT Atual)</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 2fr; gap:10px;">
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Owner / Organização</label>
            <input id="is-owner" class="aura-input aura-mono" placeholder="luanchaaves" value="${esc(ownerVal)}">
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">${curGhMode === 'ALL' ? 'Escopo Automático (ALL / Todos)' : 'Repositórios (separados por vírgula ou ALL)'}</label>
            <input id="is-repos" class="aura-input aura-mono" ${curGhMode === 'ALL' ? 'readonly' : ''} placeholder="ALL ou owner/repo1, owner/repo2" value="${esc(curGhMode === 'ALL' ? 'ALL' : reposVal)}">
          </div>
        </div>
        <div class="aura-sub" style="font-size:11.5px;">
          ${curGhMode === 'ALL'
            ? 'Modo <strong>ALL</strong> ativo: descobre e sincroniza automaticamente todos os repositórios autorizados pelo PAT (públicos, privados e novos projetos futuros) com cache e controle de rate limit.'
            : 'Modo <strong>Projetos específicos</strong>: informe nomes separados por vírgula ou toque nos repositórios descobertos abaixo.'}
        </div>
        ${Array.isArray(discoveredGhRepos) ? `
          <div class="aura-card" style="padding:10px 12px; background:rgba(15,20,36,0.65); max-height:170px; overflow-y:auto;">
            <div class="aura-sub" style="margin-bottom:8px; font-weight:600; color:var(--aura-glacier);">
              Repositórios autorizados pelo PAT (${discoveredGhRepos.length} encontrados · ${discoveredGhRepos.filter(r => r.private).length} privados):
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              ${discoveredGhRepos.map(r => {
                const isSel = curGhMode === 'ALL' || selectedSet.has(r.fullName) || selectedSet.has(r.name);
                return `<button type="button" class="aura-btn ${isSel ? 'primary' : ''}" data-gh-pick="${esc(r.fullName)}" style="min-height:30px; padding:0 10px; font-size:11px;">
                  ${esc(r.name)} <span style="opacity:0.75; font-size:10px;">${r.private ? 'PRIV' : 'PUB'}</span>
                </button>`;
              }).join('')}
            </div>
          </div>
        ` : ''}
      `;
    } else if (activeCat === 'APPLICATION') {
      const stageVal = d?.serviceStage !== undefined ? d.serviceStage : (curCfg.serviceStage || 'PUBLISHED');
      extraFieldsHtml = `
        <div>
          <label class="aura-sub" style="display:block; margin-bottom:4px;">Estágio do Serviço</label>
          <select id="is-stage" class="aura-input">
            <option value="PUBLISHED" ${stageVal === 'PUBLISHED' ? 'selected' : ''}>PRODUCTION (PUBLISHED)</option>
            <option value="DEVELOPMENT" ${stageVal === 'DEVELOPMENT' ? 'selected' : ''}>DEVELOPMENT (sem incidentes P1)</option>
            <option value="PLANNED" ${stageVal === 'PLANNED' ? 'selected' : ''}>PLANNED</option>
          </select>
        </div>
      `;
    } else if (activeCat === 'BACKUP') {
      const retD = d?.retentionDaily !== undefined ? d.retentionDaily : (curCfg.retentionDaily ?? 7);
      const retW = d?.retentionWeekly !== undefined ? d.retentionWeekly : (curCfg.retentionWeekly ?? 4);
      const retM = d?.retentionMonthly !== undefined ? d.retentionMonthly : (curCfg.retentionMonthly ?? 6);
      const authDest = d?.authorizedDest !== undefined ? d.authorizedDest : Boolean(curCfg.authorizedDest);
      extraFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Retenção Diária</label>
            <input id="is-ret-d" type="number" min="1" max="90" class="aura-input aura-mono" value="${esc(retD)}">
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Retenção Semanal</label>
            <input id="is-ret-w" type="number" min="1" max="52" class="aura-input aura-mono" value="${esc(retW)}">
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Retenção Mensal</label>
            <input id="is-ret-m" type="number" min="1" max="36" class="aura-input aura-mono" value="${esc(retM)}">
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; margin-top:8px; font-size:13px; cursor:pointer;">
          <input type="checkbox" id="is-auth-dest" ${authDest ? 'checked' : ''}>
          <span>Confirmo que este destino externo está autorizado para backups Restic (obrigatório antes de prune).</span>
        </label>
      `;
    } else if (activeCat === 'DISCORD') {
      const modeVal = d?.discordMode !== undefined ? d.discordMode : (curCfg.mode || 'LOCAL_ONLY');
      extraFieldsHtml = `
        <div>
          <label class="aura-sub" style="display:block; margin-bottom:4px;">Modo de Integração Oficial</label>
          <select id="is-discord-mode" class="aura-input">
            <option value="LOCAL_ONLY" ${modeVal === 'LOCAL_ONLY' ? 'selected' : ''}>LOCAL_ONLY (Abrir app + Mute Mic via Core Audio — sem token)</option>
            <option value="BOT_API" ${modeVal === 'BOT_API' ? 'selected' : ''}>BOT_API (Bot Oficial Discord com permissões mínimas)</option>
          </select>
        </div>
      `;
    } else if (activeCat === 'AI_PROVIDER') {
      const provVal = d?.aiProvider !== undefined ? d.aiProvider : (curCfg.provider || 'CLAUDE_CODE');
      const wsVal = d?.aiWorkspace !== undefined ? d.aiWorkspace : (curCfg.workspace || 'ipad-viewer');
      const methVal = d?.aiMethod !== undefined ? d.aiMethod : (curCfg.method || 'WEBHOOK_EVENTS');
      extraFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Provedor de IA</label>
            <select id="is-ai-provider" class="aura-input">
              ${['CLAUDE_CODE', 'ANTIGRAVITY', 'OPENAI_CODEX', 'CHATGPT', 'CUSTOM'].map(p => `<option value="${p}" ${provVal === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="aura-sub" style="display:block; margin-bottom:4px;">Método de Telemetria</label>
            <select id="is-ai-method" class="aura-input">
              <option value="WEBHOOK_EVENTS" ${methVal === 'WEBHOOK_EVENTS' ? 'selected' : ''}>Eventos / Webhooks (/api/v1/ai/events)</option>
              <option value="HOOKS" ${methVal === 'HOOKS' ? 'selected' : ''}>Hooks Locais Autorizados</option>
              <option value="HTTPS_POLL" ${methVal === 'HTTPS_POLL' ? 'selected' : ''}>Endpoint HTTPS Autorizado</option>
            </select>
          </div>
        </div>
        <div>
          <label class="aura-sub" style="display:block; margin-bottom:4px;">Workspace / Projeto Padrão</label>
          <input id="is-ai-workspace" class="aura-input" placeholder="ex.: ipad-viewer" value="${esc(wsVal)}">
        </div>
      `;
    }

    const fpVal = probedTls?.fingerprint256 || (d?.pinnedFingerprint !== undefined ? d.pinnedFingerprint : (curCfg.pinnedFingerprint || ''));
    const tlsConfirmed = d?.tlsConfirmed !== undefined ? d.tlsConfirmed : true;
    const tlsSectionHtml = supportsTls ? `
      <div class="aura-card" style="padding:12px; background:rgba(15,20,36,0.65); border:1px solid var(--aura-border);">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
          <span style="font-size:12px; font-weight:600; color:var(--aura-glacier);">TLS Pinning · Verificação antes do envio de credenciais</span>
          <button type="button" class="aura-btn" id="is-probe-tls-btn" style="padding:6px 12px; font-size:12px;">Descobrir Certificado TLS</button>
        </div>
        <input id="is-fingerprint" class="aura-input aura-mono" style="font-size:11px;" placeholder="SHA-256 Fingerprint (AA:BB:CC:...)" value="${esc(fpVal)}">
        ${probedTls ? `
          <div style="margin-top:8px; padding:8px 10px; border-radius:10px; background:rgba(67,201,239,0.1); font-size:11px;" class="aura-mono">
            <div><strong>Subject:</strong> ${esc(probedTls.subject)} · <strong>Issuer:</strong> ${esc(probedTls.issuer)}</div>
            <div><strong>Validade:</strong> ${esc(probedTls.validFrom)} → ${esc(probedTls.validTo)}</div>
            <label style="display:flex; align-items:center; gap:6px; margin-top:6px; font-family:inherit; color:var(--aura-pearl); cursor:pointer;">
              <input type="checkbox" id="is-tls-confirmed" ${tlsConfirmed ? 'checked' : ''}>
              <span>Confirmo a identidade do certificado apresentado pelo servidor.</span>
            </label>
          </div>
        ` : ''}
      </div>
    ` : '';

    container.innerHTML = `
      <div class="aura-card elevated span-12" style="padding:16px 20px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <div>
            <div style="font-size:17px; font-weight:700;">Integration Studio · Configuração Assistida ao Vivo</div>
            <div class="aura-sub" style="margin-top:2px;">Precedência única: <strong>PostgreSQL (AES-256-GCM)</strong> sobrescreve defaults do <code>.env</code> sem reiniciar containers. Segredos são estritamente <em>write-only</em>.</div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="aura-pill jade">HOT-RELOAD ATIVO</span>
            <span class="aura-pill iris">WRITE-ONLY SECRETS</span>
            <span class="aura-pill glacier">SSRF GUARD</span>
          </div>
        </div>
        <div class="aura-segmented" id="studio-cat-tabs" style="margin-top:14px; flex-wrap:wrap;">
          ${Object.entries(CATEGORY_META).map(([k, m]) => `
            <button type="button" class="aura-seg-btn ${activeCat === k ? 'active' : ''}" data-cat="${k}">${esc(m.label)}</button>
          `).join('')}
        </div>
      </div>

      ${feedback ? `
        <div class="aura-card span-12" style="padding:12px 16px; border-color:${feedback.ok ? 'rgba(69,212,164,0.45)' : 'rgba(244,107,122,0.5)'};">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <span style="font-size:13px; color:${feedback.ok ? 'var(--aura-jade)' : 'var(--aura-crimson)'}; font-weight:600;">${esc(feedback.message)}</span>
            <button type="button" class="aura-btn" id="studio-dismiss-fb" style="padding:4px 10px; font-size:11px;">Fechar</button>
          </div>
        </div>
      ` : ''}

      <div class="aura-card span-5 span-md-12">
        <div class="aura-card-head">
          <span class="aura-card-title">${icon(meta.iconKey, 16)} Estado Efetivo · ${esc(meta.label)}</span>
          <span class="aura-pill ${meta.accent}">${esc(meta.badge)}</span>
        </div>
        <div class="aura-sub" style="margin-bottom:12px;">${esc(meta.desc)}</div>
        ${liveSummaryHtml}
      </div>

      <div class="aura-card elevated span-7 span-md-12">
        <div class="aura-card-head">
          <span class="aura-card-title">${icon('studio', 16)} ${showForm ? (editingRec ? `Editar / Rotacionar: ${esc(editingRec.name)}` : `Configurar ${esc(meta.label)}`) : 'Pareamento Seguro de Workstation'}</span>
          ${editingRec ? '<button type="button" class="aura-btn" id="is-cancel-edit" style="padding:5px 10px; font-size:11px;">Novo Registro</button>' : ''}
        </div>
        ${showForm ? `
          <form id="is-form" style="display:flex; flex-direction:column; gap:10px;">
            <div style="display:grid; grid-template-columns:1fr 1.5fr; gap:10px;">
              <div>
                <label class="aura-sub" style="display:block; margin-bottom:4px;">Nome da Integração</label>
                <input id="is-name" class="aura-input" required placeholder="Ex.: Proxmox PVE01" value="${esc(curName)}">
              </div>
              <div>
                <label class="aura-sub" style="display:block; margin-bottom:4px;">Endpoint Autorizado</label>
                <input id="is-endpoint" class="aura-input aura-mono" required placeholder="${esc(meta.endpointPlaceholder)}" value="${esc(curEndpoint)}">
              </div>
            </div>
            ${extraFieldsHtml}
            ${meta.secretLabel ? `
              <div>
                <label class="aura-sub" style="display:block; margin-bottom:4px;">${esc(meta.secretLabel)}</label>
                <input id="is-secret" type="password" autocomplete="new-password" class="aura-input aura-mono" value="${esc(curSecret)}" placeholder="${editingRec?.hasSecret ? '•••••••• (AES-256-GCM salvo — deixe vazio para manter)' : 'Insira o segredo (nunca exibido após salvar)'}">
              </div>
            ` : ''}
            ${tlsSectionHtml}
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
              <button type="submit" class="aura-btn primary">Salvar & Aplicar ao Vivo</button>
              <span class="aura-sub" style="align-self:center; font-size:11px;">Sem editar .env · Sem reiniciar Docker</span>
            </div>
          </form>
        ` : `
          <div class="aura-sub" style="line-height:1.6;">
            O pareamento do Windows Agent usa HTTPS estrito validado pela Root CA privada do NEXUS (<code>/ca/nexus-root-ca.crt</code> + CRL DER).
            Novas estações podem ser pareadas com o código de pareamento administrativo via <code>POST /api/v1/devices/pair</code> ou revogadas acima imediatamente.
          </div>
        `}
      </div>

      ${catDyn.length > 0 ? `
        <div class="aura-card span-12">
          <div class="aura-card-head">
            <span class="aura-card-title">${icon('shield', 16)} Registros Dinâmicos no PostgreSQL (${catDyn.length})</span>
            <span class="aura-pill iris">DIAGNÓSTICO & HISTÓRICO DE FALHAS</span>
          </div>
          <div class="aura-list">
            ${catDyn.map(rec => {
              const diag = rec.config?.lastDiagnostic || null;
              const failures = Array.isArray(rec.config?.failureHistory) ? rec.config.failureHistory : [];
              return `
                <div class="aura-card" style="padding:14px; background:rgba(15,20,36,0.55); margin-bottom:10px;">
                  <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
                    <div>
                      <div style="font-size:15px; font-weight:700;">${esc(rec.name)} ${statusPill(rec.lastStatus)}</div>
                      <div class="aura-sub aura-mono" style="font-size:11px; margin-top:2px;">
                        ${esc(rec.endpoint || 'N/D')} · Segredo: ${rec.hasSecret ? 'AES-256-GCM' : 'Nenhum'} · Último teste: ${rec.lastTestedAt ? esc(new Date(rec.lastTestedAt).toLocaleString('pt-BR')) : 'Nunca'}
                      </div>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="aura-btn primary" data-test-id="${esc(rec.id)}" style="padding:7px 12px; font-size:12px;">Testar Auth</button>
                      <button type="button" class="aura-btn" data-reconn-id="${esc(rec.id)}" style="padding:7px 12px; font-size:12px;">Reconectar</button>
                      <button type="button" class="aura-btn" data-edit-id="${esc(rec.id)}" style="padding:7px 12px; font-size:12px;">Editar / Rotacionar</button>
                      <button type="button" class="aura-btn danger" data-del-id="${esc(rec.id)}" style="padding:7px 12px; font-size:12px;">Remover</button>
                    </div>
                  </div>
                  ${diag ? `
                    <div style="margin-top:8px; font-size:12px; color:${diag.error ? 'var(--aura-amber)' : 'var(--aura-jade)'};">
                      Diagnóstico: ${esc(diag.details || diag.error || diag.status)} ${diag.latencyMs != null ? `(${diag.latencyMs}ms)` : ''}
                    </div>
                  ` : ''}
                  ${failures.length > 0 ? `
                    <div class="aura-sub" style="margin-top:6px; font-size:11px;">
                      Histórico recente de falhas (${failures.length}): ${failures.slice(0, 3).map(f => `${new Date(f.timestamp).toLocaleTimeString('pt-BR')} [${f.status}] ${f.error || ''}`).map(esc).join(' · ')}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    `;

    // Bind category tabs (clears temporary in-memory draft & secret on switch)
    container.querySelectorAll('#studio-cat-tabs .aura-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.cat;
        editingId = null;
        clearDraft();
        paint();
      });
    });

    container.querySelector('#studio-dismiss-fb')?.addEventListener('click', () => {
      captureDraftFromDom();
      feedback = null;
      paint();
    });
    container.querySelector('#is-cancel-edit')?.addEventListener('click', () => {
      editingId = null;
      clearDraft();
      paint();
    });

    // TLS Fingerprint discovery — preserves ALL typed form fields & temporary in-memory secret!
    container.querySelector('#is-probe-tls-btn')?.addEventListener('click', async () => {
      captureDraftFromDom();
      const endpoint = draft?.endpoint?.trim() || container.querySelector('#is-endpoint')?.value?.trim();
      if (!endpoint) {
        feedback = { ok: false, message: 'Informe o endpoint HTTPS antes de descobrir o certificado TLS.' };
        return paint();
      }
      feedback = { ok: true, message: 'Executando handshake TLS sem envio de credenciais...' };
      paint();
      try {
        const res = await api.post('/integrations/probe-tls', { type: activeCat, endpoint });
        if (res?.success) {
          probedTls = res;
          if (draft) draft.pinnedFingerprint = res.fingerprint256 || draft.pinnedFingerprint;
          feedback = { ok: true, message: `Certificado descoberto (${res.subject}). Revise e confirme o fingerprint antes de salvar.` };
        } else {
          probedTls = null;
          feedback = { ok: false, message: `Falha no TLS probe: ${res?.error || 'Erro desconhecido'}` };
        }
      } catch (err) {
        probedTls = null;
        feedback = { ok: false, message: `Falha no TLS probe: ${err.message}` };
      }
      paint();
    });

    // GitHub ALL / SELECTED mode toggle & live authorized repository discovery (preserves stored PAT & form draft!)
    container.querySelectorAll('#is-gh-mode .aura-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        captureDraftFromDom();
        if (!draft) draft = { cat: activeCat, editingId };
        const nextMode = btn.dataset.ghMode;
        draft.repoMode = nextMode;
        if (nextMode === 'ALL') {
          draft.repos = 'ALL';
        } else if (String(draft.repos || '').trim().toUpperCase() === 'ALL') {
          draft.repos = Array.isArray(discoveredGhRepos)
            ? discoveredGhRepos.slice(0, 8).map(r => r.fullName).join(', ')
            : '';
        }
        paint();
      });
    });

    container.querySelector('#is-gh-discover-btn')?.addEventListener('click', async () => {
      captureDraftFromDom();
      const tempSecret = draft?.secret?.trim() || undefined;
      const owner = draft?.owner?.trim() || undefined;
      feedback = { ok: true, message: 'Descobrindo repositórios autorizados pelo PAT no GitHub (com paginação)...' };
      paint();
      try {
        const res = await api.post('/integrations/github/discover-repos', {
          secret: tempSecret,
          owner,
          forceRefresh: true
        });
        if (res?.success) {
          discoveredGhRepos = Array.isArray(res.repos) ? res.repos : [];
          feedback = {
            ok: true,
            message: `${res.total} repositório(s) autorizado(s) descoberto(s) (${res.privateCount} privados) · Rate limit restante: ${res.rateLimitRemaining ?? 'N/D'}.`
          };
          await loadData();
        } else {
          feedback = { ok: false, message: res?.error || 'Falha ao descobrir repositórios no GitHub' };
        }
      } catch (err) {
        feedback = { ok: false, message: `Erro na descoberta GitHub: ${err.message}` };
      }
      paint();
    });

    container.querySelectorAll('[data-gh-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        captureDraftFromDom();
        if (!draft) draft = { cat: activeCat, editingId };
        const repoFull = btn.dataset.ghPick;
        draft.repoMode = 'SELECTED';
        const curList = String(draft.repos || '').split(',').map(s => s.trim()).filter(s => s && s.toUpperCase() !== 'ALL' && s.toUpperCase() !== 'TODOS');
        const idx = curList.indexOf(repoFull);
        if (idx >= 0) curList.splice(idx, 1);
        else curList.push(repoFull);
        draft.repos = curList.join(', ');
        paint();
      });
    });

    // Save & Hot-Reload form
    container.querySelector('#is-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      captureDraftFromDom();
      const name = container.querySelector('#is-name')?.value?.trim();
      const endpoint = container.querySelector('#is-endpoint')?.value?.trim();
      const secret = container.querySelector('#is-secret')?.value?.trim() || undefined;
      const config = {};

      if (activeCat === 'PROXMOX') {
        config.alias = container.querySelector('#is-alias')?.value?.trim() || name;
        config.tokenId = container.querySelector('#is-token-id')?.value?.trim() || null;
        const fp = container.querySelector('#is-fingerprint')?.value?.trim();
        if (probedTls && container.querySelector('#is-tls-confirmed') && !container.querySelector('#is-tls-confirmed').checked) {
          feedback = { ok: false, message: 'Confirme a identidade do certificado TLS antes de salvar o fingerprint.' };
          return paint();
        }
        if (fp) config.pinnedFingerprint = fp;
      } else if (activeCat === 'UNIFI') {
        config.username = container.querySelector('#is-username')?.value?.trim() || 'nexus-monitor';
        config.site = container.querySelector('#is-site')?.value?.trim() || 'default';
        const fp = container.querySelector('#is-fingerprint')?.value?.trim();
        if (probedTls && container.querySelector('#is-tls-confirmed') && !container.querySelector('#is-tls-confirmed').checked) {
          feedback = { ok: false, message: 'Confirme a identidade do certificado TLS antes de salvar o fingerprint.' };
          return paint();
        }
        if (fp) config.pinnedFingerprint = fp;
      } else if (activeCat === 'GITHUB') {
        config.owner = container.querySelector('#is-owner')?.value?.trim() || 'luanchaaves';
        const selectedMode = container.querySelector('#is-gh-mode .aura-seg-btn.active')?.dataset?.ghMode || 'ALL';
        const reposRaw = container.querySelector('#is-repos')?.value?.trim() || '';
        const isAllTxt = ['ALL', '*', 'TODOS', 'TODOS OS REPOSITÓRIOS', 'TODOS OS REPOSITORIOS'].includes(reposRaw.toUpperCase());
        if (selectedMode === 'ALL' || isAllTxt || !reposRaw) {
          config.repoMode = 'ALL';
          config.repos = ['ALL'];
        } else {
          config.repoMode = 'SELECTED';
          config.repos = reposRaw.split(',').map(s => s.trim()).filter(Boolean);
        }
      } else if (activeCat === 'APPLICATION') {
        config.serviceStage = container.querySelector('#is-stage')?.value || 'PUBLISHED';
      } else if (activeCat === 'BACKUP') {
        config.retentionDaily = Number(container.querySelector('#is-ret-d')?.value || 7);
        config.retentionWeekly = Number(container.querySelector('#is-ret-w')?.value || 4);
        config.retentionMonthly = Number(container.querySelector('#is-ret-m')?.value || 6);
        config.authorizedDest = Boolean(container.querySelector('#is-auth-dest')?.checked);
      } else if (activeCat === 'DISCORD') {
        config.mode = container.querySelector('#is-discord-mode')?.value || 'LOCAL_ONLY';
      } else if (activeCat === 'AI_PROVIDER') {
        config.provider = container.querySelector('#is-ai-provider')?.value || 'CLAUDE_CODE';
        config.method = container.querySelector('#is-ai-method')?.value || 'WEBHOOK_EVENTS';
        config.workspace = container.querySelector('#is-ai-workspace')?.value?.trim() || null;
        config.privacyMetadataOnly = true;
      }

      const payload = { id: editingId || undefined, type: activeCat, name, endpoint, enabled: true, config };
      if (secret) payload.secret = secret;

      try {
        const res = await api.post('/integrations', payload);
        if (res?.success) {
          feedback = { ok: true, message: `Integração '${res.integration.name}' salva no PostgreSQL e aplicada ao vivo (hot-reload).` };
          editingId = null;
          clearDraft();
          await loadData();
        } else {
          feedback = { ok: false, message: res?.error || 'Falha ao salvar integração' };
        }
      } catch (err) {
        feedback = { ok: false, message: `Erro ao salvar: ${err.message}` };
      }
      paint();
    });

    // Test, Reconnect, Edit, Delete buttons (capture draft so unsaved inputs are preserved!)
    container.querySelectorAll('[data-test-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        captureDraftFromDom();
        const id = btn.dataset.testId;
        feedback = { ok: true, message: 'Executando teste real de conectividade, TLS e permissões...' };
        paint();
        try {
          const r = await api.post(`/integrations/${encodeURIComponent(id)}/test`, {});
          feedback = {
            ok: Boolean(r?.success),
            message: r?.success
              ? `Teste APROVADO [${r.status}] (${r.latencyMs ?? 0}ms): ${r.details || 'OK'}`
              : `Teste FALHOU [${r?.status || 'ERROR'}]: ${r?.error || 'Verifique credenciais/TLS'}`
          };
          await loadData();
        } catch (err) {
          feedback = { ok: false, message: `Erro no teste: ${err.message}` };
        }
        paint();
      });
    });

    container.querySelectorAll('[data-reconn-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        captureDraftFromDom();
        const id = btn.dataset.reconnId;
        try {
          const r = await api.post(`/integrations/${encodeURIComponent(id)}/reconnect`, {});
          feedback = { ok: Boolean(r?.success), message: r?.success ? 'Conector reconectado e caches renovados ao vivo.' : (r?.error || 'Falha ao reconectar') };
          await loadData();
        } catch (err) {
          feedback = { ok: false, message: `Erro ao reconectar: ${err.message}` };
        }
        paint();
      });
    });

    container.querySelectorAll('[data-edit-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        editingId = btn.dataset.editId;
        clearDraft();
        paint();
        container.querySelector('#is-form')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      });
    });

    container.querySelectorAll('[data-del-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delId;
        try {
          const r = await api.del(`/integrations/${encodeURIComponent(id)}`);
          feedback = { ok: Boolean(r?.success), message: r?.success ? 'Registro removido do PostgreSQL e conectores ressincronizados.' : 'Falha ao remover' };
          if (editingId === id) { editingId = null; clearDraft(); }
          await loadData();
        } catch (err) {
          feedback = { ok: false, message: `Erro ao remover: ${err.message}` };
        }
        paint();
      });
    });

    container.querySelectorAll('[data-revoke-dev]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.revokeDev;
        try {
          await api.del(`/devices/${encodeURIComponent(id)}`);
          feedback = { ok: true, message: `Dispositivo '${id}' revogado.` };
          await loadData();
        } catch (err) {
          feedback = { ok: false, message: `Erro ao revogar: ${err.message}` };
        }
        paint();
      });
    });
  };

  paint();
}
