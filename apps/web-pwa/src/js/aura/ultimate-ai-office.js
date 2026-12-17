/**
 * NEXUS AURA — AI Office (Lightweight Animated SVG/CSS Multi-Agent Virtual Office)
 * Renders ONLY real registered AI Providers & authentic ingested agents/subagents from PostgreSQL.
 * Zero fabricated 5-person teams; lightweight pure SVG/CSS optimized for iPad A9 24/7 operation.
 */
import { esc, pill } from './utils.js';

const STATE_STYLE = {
  PLANNING: { label: 'Planejando', color: '#8075F5', anim: 'ai-bob' },
  WORKING: { label: 'Trabalhando', color: '#43C9EF', anim: 'ai-type' },
  TOOL_RUNNING: { label: 'Executando Ferramenta', color: '#38BDF8', anim: 'ai-type' },
  TESTING: { label: 'Executando Testes', color: '#45D4A4', anim: 'ai-pulse' },
  AWAITING_APPROVAL: { label: 'Aguardando Aprovação', color: '#F4B86A', anim: 'ai-alert' },
  BLOCKED: { label: 'Bloqueado', color: '#FB7185', anim: 'ai-alert' },
  IDLE: { label: 'Ocioso', color: '#94A3B8', anim: '' },
  COMPLETED: { label: 'Concluído', color: '#45D4A4', anim: '' },
  DISCONNECTED: { label: 'Desconectado', color: '#64748B', anim: '' }
};

function agentDeskSvg(agent, selected) {
  const st = STATE_STYLE[agent.state] || STATE_STYLE.IDLE;
  const active = ['PLANNING', 'WORKING', 'TOOL_RUNNING', 'TESTING', 'AWAITING_APPROVAL'].includes(agent.state);
  return `
    <svg viewBox="0 0 120 96" width="120" height="96" aria-hidden="true" style="display:block; margin:0 auto;">
      <defs>
        <linearGradient id="scr-${esc(agent.agentId)}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${st.color}" stop-opacity="${active ? '0.45' : '0.12'}"/>
          <stop offset="100%" stop-color="#0F172A" stop-opacity="0.9"/>
        </linearGradient>
      </defs>
      <!-- Desk surface -->
      <rect x="14" y="64" width="92" height="10" rx="4" fill="rgba(148,163,184,0.22)" stroke="${selected ? st.color : 'rgba(255,255,255,0.1)'}" stroke-width="1"/>
      <!-- Monitor -->
      <rect x="34" y="34" width="52" height="28" rx="5" fill="url(#scr-${esc(agent.agentId)})" stroke="${st.color}" stroke-width="${active ? '1.6' : '0.9'}"/>
      <rect x="55" y="62" width="10" height="4" fill="rgba(148,163,184,0.35)"/>
      <!-- Animated code/progress bars on monitor -->
      <rect x="41" y="42" width="${active ? '26' : '14'}" height="3" rx="1.5" fill="${st.color}" opacity="${active ? '0.9' : '0.35'}">
        ${active ? '<animate attributeName="width" values="14;36;22;36;14" dur="2.6s" repeatCount="indefinite"/>' : ''}
      </rect>
      <rect x="41" y="49" width="20" height="3" rx="1.5" fill="#F4F6FF" opacity="${active ? '0.55' : '0.2'}">
        ${active ? '<animate attributeName="width" values="28;12;32;18;28" dur="3.1s" repeatCount="indefinite"/>' : ''}
      </rect>
      <!-- Stylized Agent Avatar -->
      <g>
        ${active ? '<animateTransform attributeName="transform" type="translate" values="0,0; 0,-2; 0,0" dur="1.8s" repeatCount="indefinite"/>' : ''}
        <circle cx="60" cy="18" r="9" fill="#1E293B" stroke="${st.color}" stroke-width="1.8"/>
        <circle cx="57" cy="17" r="1.4" fill="${st.color}"/>
        <circle cx="63" cy="17" r="1.4" fill="${st.color}"/>
        <path d="M47 33 C47 26 73 26 73 33" fill="#1E293B" stroke="${st.color}" stroke-width="1.4"/>
      </g>
      <!-- Status Beacon -->
      <circle cx="96" cy="20" r="5" fill="${st.color}" opacity="${active ? '0.95' : '0.35'}">
        ${agent.state === 'AWAITING_APPROVAL' || agent.state === 'BLOCKED' ? '<animate attributeName="r" values="4;7;4" dur="1.2s" repeatCount="indefinite"/>' : ''}
      </circle>
    </svg>
  `;
}

export function renderUltimateAiOffice(stage, data, { onNavigate, onRefresh }) {
  const providers = Array.isArray(data?.providers) ? data.providers : [];
  const agents = Array.isArray(data?.officeAgents) ? data.officeAgents : [];
  const events = Array.isArray(data?.recentEvents) ? data.recentEvents : [];
  const stats = data?.stats || {};

  let selectedAgentId = stage._aiSelAgent || agents[0]?.agentId || null;
  let filterProvider = stage._aiFilterProv || 'ALL';

  const paint = () => {
    stage._aiSelAgent = selectedAgentId;
    stage._aiFilterProv = filterProvider;

    const visibleAgents = filterProvider === 'ALL' ? agents : agents.filter(a => a.providerId === filterProvider || a.providerType === filterProvider);
    const selected = visibleAgents.find(a => a.agentId === selectedAgentId) || visibleAgents[0] || null;

    stage.innerHTML = `
      <div class="aura-hero" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">AI Office · Escritório Virtual Multiagente</div>
            <div class="aura-sub">Telemetria baseada exclusivamente em eventos reais assinados (metadados operacionais · zero agentes fictícios)</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${pill(`${stats.providersConfigured ?? providers.length} PROVEDORES`, 'iris')}
            ${pill(`${stats.activeAgents ?? 0} ATIVOS`, (stats.activeAgents ?? 0) > 0 ? 'jade' : 'muted')}
            ${(stats.awaitingApproval ?? 0) > 0 ? pill(`${stats.awaitingApproval} AGUARDANDO APROVAÇÃO`, 'amber') : ''}
            <button type="button" id="ai-studio-btn" class="aura-btn primary">Configurar AI Providers</button>
            <button type="button" id="ai-refresh-btn" class="aura-btn">Atualizar</button>
          </div>
        </div>
      </div>

      ${providers.length > 0 ? `
        <div class="aura-segmented" style="margin-bottom:14px; flex-wrap:wrap;">
          <button type="button" data-ai-prov="ALL" class="aura-seg-btn ${filterProvider === 'ALL' ? 'active' : ''}">Todos os Provedores (${agents.length})</button>
          ${providers.map(p => `<button type="button" data-ai-prov="${esc(p.id)}" class="aura-seg-btn ${filterProvider === p.id ? 'active' : ''}">${esc(p.name)} (${esc(p.provider)})</button>`).join('')}
        </div>
      ` : ''}

      <div class="aura-grid-2" style="grid-template-columns: 1.55fr 1fr; align-items:start;">
        <div class="aura-card" style="min-height:320px;">
          <div class="aura-card-head">
            <div class="aura-card-title">Estações de Trabalho Ativas (${visibleAgents.length})</div>
            <span class="aura-sub">Toque em um personagem para inspecionar</span>
          </div>
          ${visibleAgents.length > 0 ? `
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(168px, 1fr)); gap:12px;">
              ${visibleAgents.map(a => {
                const st = STATE_STYLE[a.state] || STATE_STYLE.IDLE;
                const isSel = selected?.agentId === a.agentId;
                return `
                  <button type="button" data-ai-agent="${esc(a.agentId)}" style="
                    background:${isSel ? 'rgba(67,201,239,0.12)' : 'rgba(255,255,255,0.03)'};
                    border:1px solid ${isSel ? st.color : 'rgba(255,255,255,0.08)'};
                    border-radius:14px; padding:10px; text-align:center; color:var(--aura-pearl); cursor:pointer;
                  ">
                    ${agentDeskSvg(a, isSel)}
                    <div style="font-weight:700; font-size:13px; margin-top:4px;">${esc(a.agentName)}</div>
                    <div class="aura-sub" style="font-size:11px;">${esc(a.providerType)}${a.project ? ` · ${esc(a.project)}` : ''}</div>
                    <div style="margin-top:6px;">
                      <span class="aura-pill" style="background:${st.color}22; color:${st.color}; border-color:${st.color}55; font-size:10px;">${esc(st.label)}</span>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
          ` : `
            <div style="padding:28px 16px; text-align:center;">
              <div style="font-size:15px; font-weight:600; margin-bottom:6px;">Escritório em Standby — Nenhum evento de agente recebido</div>
              <div class="aura-sub" style="max-width:460px; margin:0 auto 12px;">
                Cadastre <strong>Claude Code</strong>, <strong>Antigravity</strong>, <strong>OpenAI Codex</strong> ou <strong>ChatGPT</strong> na aba <em>AI Providers</em> do Integration Studio e publique hooks/eventos em <span class="aura-mono">POST /api/v1/ai/events</span>.
              </div>
              <button type="button" id="ai-empty-studio-btn" class="aura-btn primary">Cadastrar AI Provider no Studio</button>
            </div>
          `}
        </div>

        <div class="aura-card">
          <div class="aura-card-head"><div class="aura-card-title">Inspetor do Agente</div>${selected ? pill(selected.providerType, 'iris') : ''}</div>
          ${selected ? `
            <div class="aura-list">
              <div class="aura-list-row"><span>Nome / ID</span><span class="aura-mono">${esc(selected.agentName)} (${esc(selected.agentId)})</span></div>
              <div class="aura-list-row"><span>Estado</span><span>${pill((STATE_STYLE[selected.state] || STATE_STYLE.IDLE).label, selected.state === 'BLOCKED' ? 'rose' : 'glacier')}</span></div>
              <div class="aura-list-row"><span>Workspace / Projeto</span><span class="aura-mono">${esc(selected.workspace || 'N/D')} · ${esc(selected.project || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Atividade Permitida</span><span>${esc(selected.activity || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Agente Pai / Subagentes</span><span class="aura-mono">${esc(selected.parentAgentId || 'Raiz')} · ${selected.subagents?.length || 0} sub(s)</span></div>
              <div class="aura-list-row"><span>Início / Última Atividade</span><span class="aura-mono" style="font-size:11px;">${selected.startedAt ? esc(new Date(selected.startedAt).toLocaleTimeString('pt-BR')) : 'N/D'} → ${selected.lastActivityAt ? esc(new Date(selected.lastActivityAt).toLocaleTimeString('pt-BR')) : 'N/D'}</span></div>
              <div class="aura-list-row"><span>Ferramentas</span><span class="aura-mono" style="font-size:11px;">${selected.toolsUsed?.length ? esc(selected.toolsUsed.join(', ')) : 'N/D'}</span></div>
              <div class="aura-list-row"><span>Tokens / Custo</span><span class="aura-mono">${selected.tokensUsed != null ? selected.tokensUsed.toLocaleString('pt-BR') : 'N/D'} · ${selected.costUsd != null ? `US$ ${selected.costUsd}` : 'N/D'}</span></div>
            </div>
          ` : '<div class="aura-sub">Selecione um agente ativo no escritório virtual para inspecionar seus metadados operacionais.</div>'}
        </div>
      </div>

      <div class="aura-card" style="margin-top:14px;">
        <div class="aura-card-head"><div class="aura-card-title">Timeline de Eventos Reais (${events.length})</div><span class="aura-sub">Metadados deduplicados · sem conteúdo de código ou conversas</span></div>
        <div class="aura-list" style="max-height:220px; overflow-y:auto;">
          ${events.length ? events.map(e => `
            <div class="aura-list-row" style="font-size:12px;">
              <div><strong>${esc(e.agentName || e.agentId)}</strong> (${esc(e.providerType || 'AI')}) · ${esc(e.state)} ${e.activity ? `— ${esc(e.activity)}` : ''} ${e.toolName ? `<span class="aura-pill muted">${esc(e.toolName)}</span>` : ''}</div>
              <div class="aura-sub aura-mono">${e.timestamp ? esc(new Date(e.timestamp).toLocaleTimeString('pt-BR')) : ''}</div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum evento registrado.</div>'}
        </div>
      </div>
    `;

    stage.querySelectorAll('[data-ai-prov]').forEach(b => b.addEventListener('click', () => { filterProvider = b.dataset.aiProv; paint(); }));
    stage.querySelectorAll('[data-ai-agent]').forEach(b => b.addEventListener('click', () => { selectedAgentId = b.dataset.aiAgent; paint(); }));
    stage.querySelector('#ai-studio-btn')?.addEventListener('click', () => onNavigate && onNavigate('settings'));
    stage.querySelector('#ai-empty-studio-btn')?.addEventListener('click', () => onNavigate && onNavigate('settings'));
    stage.querySelector('#ai-refresh-btn')?.addEventListener('click', () => onRefresh && onRefresh());
  };

  paint();
}
