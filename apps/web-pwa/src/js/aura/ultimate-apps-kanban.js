/**
 * NEXUS AURA — Application Intelligence (Individual Dashboards with Local Brand Badges)
 * & Personal Workspace (PostgreSQL Trello-Style Kanban with AURA Modals — ZERO window.prompt/alert/confirm!)
 */
import { esc, pill, numOrNd } from './utils.js';

export function appBrandBadge(name = '', id = '') {
  const s = `${name} ${id}`.toLowerCase();
  let bg = '#43C9EF'; let txt = 'AP';
  if (s.includes('roboled')) { bg = '#8075F5'; txt = 'RL'; }
  else if (s.includes('bruno') || s.includes('wash') || s.includes('autodetail')) { bg = '#43C9EF'; txt = 'BW'; }
  else if (s.includes('growth')) { bg = '#45D4A4'; txt = 'GO'; }
  else if (s.includes('luan') || s.includes('portal')) { bg = '#E87FC2'; txt = 'LC'; }
  else if (s.includes('finan')) { bg = '#F4B86A'; txt = 'FN'; }
  else if (s.includes('nexus')) { bg = '#6366F1'; txt = 'NX'; }
  else { txt = String(name || 'AP').slice(0, 2).toUpperCase(); }
  return `<span style="width:34px; height:34px; border-radius:10px; background:linear-gradient(135deg, ${bg}, ${bg}99); color:#090C16; font-weight:800; font-size:12px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; letter-spacing:0.03em;">${esc(txt)}</span>`;
}

export function renderApplicationDetail(stage, detail, { range, charts, onRangeChange, onBack, onNavigate }) {
  const app = detail?.application || {};
  const m = detail?.metrics || {};
  const tls = detail?.tlsCert || null;
  const pipes = Array.isArray(detail?.associatedPipelines) ? detail.associatedPipelines : [];
  const incs = Array.isArray(detail?.relatedIncidents) ? detail.relatedIncidents : [];
  const host = detail?.hostAttribution || {};
  const latSeries = detail?.series?.latency || [];
  const avSeries = detail?.series?.availability || [];

  stage.innerHTML = `
    <div id="app-detail-view">
      <div class="aura-card hero-accent" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <button type="button" id="app-det-back" class="aura-btn">← Aplicações</button>
              ${appBrandBadge(app.name, app.id)}
              <span style="font-size:18px; font-weight:700;">${esc(app.name || app.id)}</span>
              ${pill(app.serviceStage || 'PUBLISHED', app.serviceStage === 'PUBLISHED' ? 'iris' : 'amber')}
              ${pill(app.status || 'UNKNOWN', app.status === 'HEALTHY' ? 'jade' : 'crimson')}
            </div>
            <div class="aura-sub" style="margin-top:6px;">
              ${app.url ? `<a href="${esc(app.url)}" target="_blank" rel="noopener" style="color:var(--aura-glacier);">${esc(app.url)}</a>` : 'Sem URL pública'} ·
              ${esc(detail?.observabilityNote || 'Disponibilidade HTTP confirma resposta do endpoint, não funcionamento integral das regras de negócio.')}
            </div>
          </div>
          <div class="aura-segmented" id="app-det-ranges">
            ${['15m', '1h', '24h', '7d', '30d'].map(r => `<button type="button" data-app-range="${r}" class="aura-seg-btn ${range === r ? 'active' : ''}">${r}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="aura-grid" style="margin-bottom:14px;">
        <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Latência Atual / Média</div><div class="aura-kpi">${numOrNd(m.currentLatencyMs, 'ms')}</div><div class="aura-sub">Média (${range}): ${numOrNd(m.avgLatencyMs, 'ms')}</div></div>
        <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Percentis p50 / p95 / p99</div><div class="aura-kpi-sm">${m.p50Ms ?? 'N/D'} / ${m.p95Ms ?? 'N/D'} / ${m.p99Ms ?? 'N/D'} ms</div><div class="aura-sub">${m.samplesCount || 0} amostra(s) reais</div></div>
        <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Taxa Sucesso HTTP</div><div class="aura-kpi">${m.httpSuccessRatePct != null ? `${m.httpSuccessRatePct}%` : 'N/D'}</div><div class="aura-sub">Último HTTP: ${app.httpCode ?? 'N/D'}</div></div>
        <div class="aura-card elevated span-3 span-md-6"><div class="aura-sub">Certificado TLS</div><div class="aura-kpi">${tls?.daysRemaining != null ? `${tls.daysRemaining}d` : 'N/D'}</div><div class="aura-sub">${tls?.issuer ? esc(tls.issuer) : 'Sem HTTPS inspecionável'}</div></div>

        <div class="aura-card span-6">
          <div class="aura-card-head"><div class="aura-card-title">Histórico de Latência (${range})</div>${pill('PostgreSQL', 'glacier')}</div>
          <div id="app-det-lat-chart" style="height:210px; width:100%;"></div>
        </div>
        <div class="aura-card span-6">
          <div class="aura-card-head"><div class="aura-card-title">Mapa de Disponibilidade & Host</div>${pill(host.sharedHost ? 'HOST COMPARTILHADO' : 'HOST DEDICADO', host.sharedHost ? 'amber' : 'jade')}</div>
          <div style="display:flex; flex-wrap:wrap; gap:3px; margin-bottom:12px;">
            ${avSeries.length ? avSeries.slice(-60).map(s => `<span title="${new Date(s.ts).toLocaleString('pt-BR')} · HTTP ${s.httpCode ?? '?'}" style="width:10px; height:22px; border-radius:3px; background:${s.up ? '#45D4A4' : '#FB7185'}; display:inline-block;"></span>`).join('') : '<div class="aura-sub">Série histórica em coleta contínua no PostgreSQL (amostras aparecem automaticamente a cada ciclo).</div>'}
          </div>
          <div class="aura-list">
            <div class="aura-list-row"><span>Infraestrutura</span><span class="aura-mono">${esc(host.hostName || 'N/D')}</span></div>
            <div class="aura-list-row"><span>Aviso de Atribuição</span><span class="aura-sub" style="text-align:right; max-width:300px;">${esc(host.note || '')}</span></div>
            ${tls ? `<div class="aura-list-row"><span>Validade TLS</span><span class="aura-mono" style="font-size:11px;">${esc(tls.validTo || 'N/D')}</span></div>` : ''}
          </div>
        </div>

        <div class="aura-card span-6">
          <div class="aura-card-head">
            <div class="aura-card-title">Pipelines GitHub Associadas (${pipes.length})</div>
            <button type="button" id="app-det-devops" class="aura-btn" style="min-height:34px; font-size:12px;">Abrir DevOps</button>
          </div>
          <div class="aura-list">
            ${pipes.length ? pipes.map(p => `
              <div class="aura-list-row" style="font-size:12px;">
                <div><strong>${esc(p.workflow)}</strong> <span class="aura-sub">(${esc(p.branch || '')})</span></div>
                <div>${pill(p.status, p.status === 'SUCCESS' ? 'jade' : (p.status === 'FAILURE' ? 'crimson' : 'amber'))}</div>
              </div>
            `).join('') : '<div class="aura-sub">Nenhuma pipeline GitHub correspondente encontrada.</div>'}
          </div>
        </div>
        <div class="aura-card span-6">
          <div class="aura-card-head">
            <div class="aura-card-title">Incidentes Relacionados (${incs.length})</div>
            <button type="button" id="app-det-inc" class="aura-btn" style="min-height:34px; font-size:12px;">Abrir Incidentes</button>
          </div>
          <div class="aura-list">
            ${incs.length ? incs.map(i => `
              <div class="aura-list-row" style="font-size:12px;">
                <div><strong>${esc(i.title)}</strong></div>
                <div>${pill(i.status, i.status === 'RESOLVED' ? 'jade' : 'crimson')}</div>
              </div>
            `).join('') : '<div class="aura-sub">Nenhum incidente registrado para esta aplicação.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;

  stage.querySelector('#app-det-back')?.addEventListener('click', () => onBack && onBack());
  stage.querySelector('#app-det-devops')?.addEventListener('click', () => onNavigate && onNavigate('devops'));
  stage.querySelector('#app-det-inc')?.addEventListener('click', () => onNavigate && onNavigate('incidents'));
  stage.querySelectorAll('[data-app-range]').forEach(b => b.addEventListener('click', () => onRangeChange && onRangeChange(b.dataset.appRange)));

  const el = stage.querySelector('#app-det-lat-chart');
  if (el && charts && latSeries.length > 0) {
    charts.mount('app-det-lat-chart', el, {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      grid: { top: 18, left: 40, right: 16, bottom: 24 },
      xAxis: { type: 'category', data: latSeries.map(p => new Date(p.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })), axisLabel: { color: '#64748B', fontSize: 10 } },
      yAxis: { type: 'value', axisLabel: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      series: [{ id: 'app-lat', type: 'line', smooth: true, data: latSeries.map(p => p.value), lineStyle: { color: '#43C9EF', width: 2 }, areaStyle: { color: 'rgba(67,201,239,0.16)' }, showSymbol: false }]
    });
  } else if (el) {
    el.innerHTML = `<div style="height:100%; display:flex; align-items:center; justify-content:center;" class="aura-sub">Amostra atual: ${numOrNd(app.latencyMs, 'ms')} — série histórica em coleta contínua no PostgreSQL.</div>`;
  }
}

const PRIO_COLOR = { URGENT: '#FB7185', HIGH: '#F4B86A', MEDIUM: '#43C9EF', LOW: '#45D4A4' };

export function renderPersonalKanban(stage, data, { api, canWrite, onReload }) {
  let boards = Array.isArray(data?.boards) ? [...data.boards] : [];
  let activeBoardId = stage._kbBoardId || data?.activeBoardId || boards[0]?.id || null;
  let cards = Array.isArray(data?.cards) ? [...data.cards] : [];
  let notesText = data?.notes || '';
  let viewMode = stage._kbViewMode || 'board'; // 'board' | 'calendar' | 'notes'
  let searchQuery = stage._kbSearch || '';
  let prioFilter = stage._kbPrio || 'ALL';
  let showArchived = false;
  let editingCard = null;
  let boardModal = null; // { id: null | string, name, category }
  let feedback = null;   // { ok: boolean, text: string }
  let dragCardId = null;

  const paint = () => {
    stage._kbBoardId = activeBoardId;
    stage._kbViewMode = viewMode;
    stage._kbSearch = searchQuery;
    stage._kbPrio = prioFilter;

    const board = boards.find(b => b.id === activeBoardId) || boards[0];
    const cols = Array.isArray(board?.columns) ? board.columns : [];
    const filteredCards = cards.filter(c => {
      if (!showArchived && c.archived) return false;
      if (prioFilter !== 'ALL' && c.priority !== prioFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!String(c.title || '').toLowerCase().includes(q) && !String(c.description || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const totalCards = filteredCards.length;
    const doneColId = cols[cols.length - 1]?.id || 'col-done';
    const doneCards = filteredCards.filter(c => c.columnId === doneColId).length;
    const progressPct = totalCards > 0 ? Math.round((doneCards / totalCards) * 100) : 0;

    let mainHtml = '';
    if (viewMode === 'board') {
      mainHtml = `
        <div id="kb-board-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(215px, 1fr)); gap:12px; align-items:start;">
          ${cols.map((col, colIdx) => {
            const colCards = filteredCards.filter(c => c.columnId === col.id);
            return `
              <div class="aura-card" data-kb-col="${esc(col.id)}" style="padding:12px; border-top:3px solid ${esc(col.color || '#8075F5')}; min-height:260px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                  <div style="font-weight:700; font-size:13px;">${esc(col.title)}</div>
                  <span class="aura-pill muted">${colCards.length}</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                  ${colCards.map(c => {
                    const chk = Array.isArray(c.checklist) ? c.checklist : [];
                    const chkDone = chk.filter(i => i.done).length;
                    return `
                      <div draggable="${canWrite ? 'true' : 'false'}" data-kb-card="${esc(c.id)}" style="
                        background:rgba(15,23,42,0.78); border:1px solid rgba(255,255,255,0.09);
                        border-left:3px solid ${PRIO_COLOR[c.priority] || '#43C9EF'};
                        border-radius:10px; padding:10px; cursor:${canWrite ? 'grab' : 'pointer'};
                        opacity:${c.archived ? '0.6' : '1'};
                      ">
                        <div style="font-weight:600; font-size:13px; margin-bottom:4px;">${esc(c.title)}</div>
                        ${c.description ? `<div class="aura-sub" style="font-size:11px; margin-bottom:6px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${esc(c.description)}</div>` : ''}
                        <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:6px;">
                          <span class="aura-pill muted" style="font-size:10px; color:${PRIO_COLOR[c.priority] || '#43C9EF'};">${esc(c.priority)}</span>
                          ${c.dueDate ? `<span class="aura-pill muted" style="font-size:10px;">${esc(c.dueDate)}</span>` : ''}
                          ${chk.length ? `<span class="aura-pill muted" style="font-size:10px;">${chkDone}/${chk.length} subtarefas</span>` : ''}
                          ${(c.labels || []).map(l => `<span class="aura-pill iris" style="font-size:10px;">${esc(l)}</span>`).join('')}
                        </div>
                        ${canWrite ? `
                          <div style="display:flex; justify-content:space-between; gap:4px; margin-top:8px;">
                            <div style="display:flex; gap:4px;">
                              ${colIdx > 0 ? `<button type="button" data-kb-move="${esc(c.id)}:${esc(cols[colIdx - 1].id)}" class="aura-btn" style="min-height:32px; min-width:32px; padding:0 8px; font-size:12px;" title="Mover para ${esc(cols[colIdx - 1].title)}">←</button>` : ''}
                              ${colIdx < cols.length - 1 ? `<button type="button" data-kb-move="${esc(c.id)}:${esc(cols[colIdx + 1].id)}" class="aura-btn" style="min-height:32px; min-width:32px; padding:0 8px; font-size:12px;" title="Mover para ${esc(cols[colIdx + 1].title)}">→</button>` : ''}
                            </div>
                            <button type="button" data-kb-edit="${esc(c.id)}" class="aura-btn" style="min-height:32px; padding:0 10px; font-size:11px;">Editar</button>
                          </div>
                        ` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
                ${canWrite ? `<button type="button" data-kb-add="${esc(col.id)}" class="aura-btn" style="width:100%; margin-top:10px; min-height:38px; font-size:12px;">+ Novo Card</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (viewMode === 'calendar') {
      const withDates = filteredCards.filter(c => c.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
      mainHtml = `
        <div id="kb-calendar-view" class="aura-card">
          <div class="aura-card-head"><div class="aura-card-title">Calendário de Vencimentos (${withDates.length})</div></div>
          <div class="aura-list">
            ${withDates.length ? withDates.map(c => `
              <div class="aura-list-row">
                <div><strong>${esc(c.title)}</strong> <span class="aura-pill muted">${esc(c.priority)}</span></div>
                <div class="aura-mono">${esc(c.dueDate)}</div>
              </div>
            `).join('') : '<div class="aura-sub">Nenhum card com data de vencimento definida.</div>'}
          </div>
        </div>
      `;
    } else {
      mainHtml = `
        <div id="kb-notes-view" class="aura-card">
          <div class="aura-card-head"><div class="aura-card-title">Anotações Pessoais (PostgreSQL)</div>${canWrite ? '<button type="button" id="kb-save-notes" class="aura-btn primary">Salvar Anotações</button>' : ''}</div>
          <textarea id="kb-notes-area" class="aura-input" rows="10" style="width:100%; resize:vertical; font-family:inherit;" ${!canWrite ? 'readonly' : ''}>${esc(notesText)}</textarea>
        </div>
      `;
    }

    const cardModalHtml = editingCard ? `
      <div id="kb-card-modal" style="position:fixed; inset:0; background:rgba(5,8,18,0.78); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; z-index:900; padding:16px;">
        <div class="aura-card elevated" style="width:100%; max-width:520px; max-height:88vh; overflow-y:auto; padding:20px; background:#0F1629;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <div style="font-weight:700; font-size:16px;">${editingCard.id ? 'Editar Card' : 'Novo Card'}</div>
            <button type="button" id="kb-modal-close" class="aura-btn">Fechar</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <input id="kb-m-title" class="aura-input" placeholder="Título da tarefa" value="${esc(editingCard.title || '')}">
            <textarea id="kb-m-desc" class="aura-input" rows="3" placeholder="Descrição">${esc(editingCard.description || '')}</textarea>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <select id="kb-m-prio" class="aura-input">
                ${['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(p => `<option value="${p}" ${editingCard.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
              <input id="kb-m-due" type="date" class="aura-input" value="${esc(editingCard.dueDate || '')}">
            </div>
            <input id="kb-m-labels" class="aura-input" placeholder="Etiquetas separadas por vírgula" value="${esc((editingCard.labels || []).join(', '))}">
            <textarea id="kb-m-check" class="aura-input" rows="3" placeholder="Subtarefas (uma por linha; prefixe [x] para concluída)">${esc((editingCard.checklist || []).map(i => `${i.done ? '[x] ' : ''}${i.text}`).join('\n'))}</textarea>
            ${editingCard.id ? `<label style="display:flex; align-items:center; gap:8px; font-size:13px;"><input type="checkbox" id="kb-m-arch" ${editingCard.archived ? 'checked' : ''}> Arquivar card</label>` : ''}
            <div style="display:flex; justify-content:space-between; gap:8px; margin-top:6px;">
              ${editingCard.id ? '<button type="button" id="kb-m-del" class="aura-btn danger">Excluir</button>' : '<span></span>'}
              <button type="button" id="kb-m-save" class="aura-btn primary">Salvar no PostgreSQL</button>
            </div>
          </div>
        </div>
      </div>
    ` : '';

    const boardModalHtml = boardModal ? `
      <div id="kb-board-modal" style="position:fixed; inset:0; background:rgba(5,8,18,0.78); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; z-index:910; padding:16px;">
        <div class="aura-card elevated" style="width:100%; max-width:440px; padding:20px; background:#0F1629;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <div style="font-weight:700; font-size:16px;">${boardModal.id ? 'Editar Board' : 'Novo Board Kanban'}</div>
            <button type="button" id="kb-bm-close" class="aura-btn">Fechar</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <input id="kb-bm-name" class="aura-input" placeholder="Nome do board (ex.: RoboLed Partner)" value="${esc(boardModal.name || '')}">
            <select id="kb-bm-cat" class="aura-input">
              ${['PESSOAL', 'PROJETO', 'TRABALHO'].map(c => `<option value="${c}" ${boardModal.category === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:6px;">
              <button type="button" id="kb-bm-save" class="aura-btn primary">Salvar Board</button>
            </div>
          </div>
        </div>
      </div>
    ` : '';

    stage.innerHTML = `
      <div class="aura-card hero-accent" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">Personal Workspace · Kanban & Produtividade</div>
            <div class="aura-sub">Persistência integral em PostgreSQL 16 · Progresso: ${doneCards}/${totalCards} concluídos (${progressPct}%)</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="kb-board-sel" class="aura-input" style="width:auto; padding:6px 10px;">
              ${boards.map(b => `<option value="${esc(b.id)}" ${b.id === board?.id ? 'selected' : ''}>${esc(b.name)} (${esc(b.category)})</option>`).join('')}
            </select>
            ${canWrite ? '<button type="button" id="kb-edit-board" class="aura-btn">Editar Board</button>' : ''}
            ${canWrite ? '<button type="button" id="kb-new-board" class="aura-btn primary">+ Novo Board</button>' : ''}
          </div>
        </div>
      </div>

      ${feedback ? `<div id="kb-feedback" class="aura-card" style="padding:10px 14px; margin-bottom:12px; border-color:${feedback.ok ? 'rgba(69,212,164,0.45)' : 'rgba(251,113,133,0.5)'};">${esc(feedback.text)}</div>` : ''}

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div class="aura-segmented">
          <button type="button" data-kb-mode="board" class="aura-seg-btn ${viewMode === 'board' ? 'active' : ''}">Quadro Kanban</button>
          <button type="button" data-kb-mode="calendar" class="aura-seg-btn ${viewMode === 'calendar' ? 'active' : ''}">Calendário</button>
          <button type="button" data-kb-mode="notes" class="aura-seg-btn ${viewMode === 'notes' ? 'active' : ''}">Anotações</button>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <input id="kb-search" class="aura-input" placeholder="Buscar cards..." value="${esc(searchQuery)}" style="width:170px; padding:6px 10px;">
          <select id="kb-prio-filter" class="aura-input" style="width:auto; padding:6px 10px;">
            <option value="ALL" ${prioFilter === 'ALL' ? 'selected' : ''}>Todas Prioridades</option>
            ${['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map(p => `<option value="${p}" ${prioFilter === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
          <button type="button" id="kb-toggle-arch" class="aura-btn" style="min-height:36px; font-size:12px;">${showArchived ? 'Ocultar Arquivados' : 'Ver Arquivados'}</button>
        </div>
      </div>

      ${mainHtml}
      ${cardModalHtml}
      ${boardModalHtml}
    `;

    stage.querySelectorAll('[data-kb-mode]').forEach(b => b.addEventListener('click', () => { viewMode = b.dataset.kbMode; paint(); }));
    stage.querySelector('#kb-board-sel')?.addEventListener('change', (e) => { activeBoardId = e.target.value; onReload && onReload(activeBoardId); });
    stage.querySelector('#kb-search')?.addEventListener('input', (e) => { searchQuery = e.target.value; paint(); });
    stage.querySelector('#kb-prio-filter')?.addEventListener('change', (e) => { prioFilter = e.target.value; paint(); });
    stage.querySelector('#kb-toggle-arch')?.addEventListener('click', () => { showArchived = !showArchived; paint(); });

    stage.querySelector('#kb-new-board')?.addEventListener('click', () => {
      boardModal = { id: null, name: '', category: 'PROJETO' };
      paint();
      setTimeout(() => stage.querySelector('#kb-bm-name')?.focus(), 40);
    });
    stage.querySelector('#kb-edit-board')?.addEventListener('click', () => {
      if (!board) return;
      boardModal = { id: board.id, name: board.name, category: board.category || 'PESSOAL' };
      paint();
      setTimeout(() => stage.querySelector('#kb-bm-name')?.focus(), 40);
    });
    stage.querySelector('#kb-bm-close')?.addEventListener('click', () => { boardModal = null; paint(); });
    stage.querySelector('#kb-bm-save')?.addEventListener('click', async () => {
      const name = (stage.querySelector('#kb-bm-name')?.value || '').trim();
      const category = stage.querySelector('#kb-bm-cat')?.value || 'PROJETO';
      if (!name) { feedback = { ok: false, text: 'Informe o nome do board.' }; return paint(); }
      try {
        if (boardModal.id) {
          const r = await api.patch(`/personal/kanban/boards/${encodeURIComponent(boardModal.id)}`, { name, category });
          if (r?.board) boards = boards.map(b => b.id === boardModal.id ? r.board : b);
          feedback = { ok: true, text: `Board '${name}' atualizado no PostgreSQL.` };
        } else {
          const r = await api.post('/personal/kanban/boards', { name, category });
          if (r?.board) { boards.push(r.board); activeBoardId = r.board.id; cards = []; }
          feedback = { ok: true, text: `Board '${name}' criado no PostgreSQL.` };
        }
        boardModal = null;
        paint();
      } catch (err) {
        feedback = { ok: false, text: `Erro ao salvar board: ${err.message}` };
        paint();
      }
    });

    stage.querySelectorAll('[data-kb-add]').forEach(b => {
      b.addEventListener('click', () => {
        editingCard = { id: null, boardId: board?.id, columnId: b.dataset.kbAdd, title: '', description: '', priority: 'MEDIUM', dueDate: '', labels: [], checklist: [], archived: false };
        paint();
        setTimeout(() => stage.querySelector('#kb-m-title')?.focus(), 40);
      });
    });

    stage.querySelectorAll('[data-kb-edit]').forEach(b => {
      b.addEventListener('click', () => {
        const c = cards.find(x => x.id === b.dataset.kbEdit);
        if (c) { editingCard = { ...c }; paint(); }
      });
    });

    const moveCardToColumn = async (cardId, targetCol) => {
      try {
        const r = await api.patch(`/personal/kanban/cards/${encodeURIComponent(cardId)}`, { columnId: targetCol });
        if (r?.card) {
          cards = cards.map(x => x.id === cardId ? r.card : x);
          feedback = { ok: true, text: `Card '${r.card.title}' movido e salvo no PostgreSQL.` };
          paint();
        }
      } catch (err) {
        feedback = { ok: false, text: `Erro ao mover card: ${err.message}` };
        paint();
      }
    };

    stage.querySelectorAll('[data-kb-move]').forEach(b => {
      b.addEventListener('click', () => {
        const [cardId, targetCol] = b.dataset.kbMove.split(':');
        moveCardToColumn(cardId, targetCol);
      });
    });

    // HTML5 Desktop + Touch Drag & Drop
    stage.querySelectorAll('[data-kb-card]').forEach(el => {
      el.addEventListener('dragstart', () => { dragCardId = el.dataset.kbCard; });
      if (canWrite) {
        el.addEventListener('touchstart', () => { dragCardId = el.dataset.kbCard; }, { passive: true });
        el.addEventListener('touchend', (ev) => {
          if (!dragCardId || !ev.changedTouches?.[0]) return;
          const t = ev.changedTouches[0];
          const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('[data-kb-col]');
          const targetCol = hit?.dataset?.kbCol;
          const curCard = cards.find(x => x.id === dragCardId);
          if (targetCol && curCard && targetCol !== curCard.columnId) {
            moveCardToColumn(dragCardId, targetCol);
          }
          dragCardId = null;
        }, { passive: true });
      }
    });
    stage.querySelectorAll('[data-kb-col]').forEach(colEl => {
      colEl.addEventListener('dragover', (e) => { e.preventDefault(); });
      colEl.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!dragCardId || !canWrite) return;
        const targetCol = colEl.dataset.kbCol;
        const movedId = dragCardId;
        dragCardId = null;
        moveCardToColumn(movedId, targetCol);
      });
    });

    stage.querySelector('#kb-save-notes')?.addEventListener('click', async () => {
      notesText = stage.querySelector('#kb-notes-area')?.value || '';
      try {
        await api.put('/personal/notes', { notes: notesText });
        feedback = { ok: true, text: 'Anotações salvas no PostgreSQL 16.' };
      } catch (err) {
        feedback = { ok: false, text: `Erro ao salvar anotações: ${err.message}` };
      }
      paint();
    });

    stage.querySelector('#kb-modal-close')?.addEventListener('click', () => { editingCard = null; paint(); });
    stage.querySelector('#kb-m-save')?.addEventListener('click', async () => {
      const title = (stage.querySelector('#kb-m-title')?.value || '').trim();
      if (!title) { feedback = { ok: false, text: 'Informe o título do card.' }; return paint(); }
      const payload = {
        boardId: editingCard.boardId || board?.id,
        columnId: editingCard.columnId || cols[0]?.id,
        title,
        description: stage.querySelector('#kb-m-desc')?.value || '',
        priority: stage.querySelector('#kb-m-prio')?.value || 'MEDIUM',
        dueDate: stage.querySelector('#kb-m-due')?.value || null,
        labels: (stage.querySelector('#kb-m-labels')?.value || '').split(',').map(s => s.trim()).filter(Boolean),
        checklist: (stage.querySelector('#kb-m-check')?.value || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => ({
          done: /^\[x\]/i.test(l),
          text: l.replace(/^\[[ x]\]\s*/i, '')
        })),
        archived: Boolean(stage.querySelector('#kb-m-arch')?.checked)
      };
      try {
        if (editingCard.id) {
          const r = await api.patch(`/personal/kanban/cards/${encodeURIComponent(editingCard.id)}`, payload);
          if (r?.card) cards = cards.map(x => x.id === editingCard.id ? r.card : x);
          feedback = { ok: true, text: `Card '${title}' atualizado no PostgreSQL.` };
        } else {
          const r = await api.post('/personal/kanban/cards', payload);
          if (r?.card) cards.push(r.card);
          feedback = { ok: true, text: `Card '${title}' criado e salvo no PostgreSQL.` };
        }
        editingCard = null;
        paint();
      } catch (err) {
        feedback = { ok: false, text: `Erro ao salvar card: ${err.message}` };
        paint();
      }
    });
    stage.querySelector('#kb-m-del')?.addEventListener('click', async () => {
      if (!editingCard?.id) return;
      try {
        await api.del(`/personal/kanban/cards/${encodeURIComponent(editingCard.id)}`);
        cards = cards.filter(x => x.id !== editingCard.id);
        feedback = { ok: true, text: 'Card excluído do PostgreSQL.' };
        editingCard = null;
        paint();
      } catch (err) {
        feedback = { ok: false, text: `Erro ao excluir card: ${err.message}` };
        paint();
      }
    });
  };

  paint();
}
