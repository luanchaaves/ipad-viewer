/**
 * NEXUS AURA — Application Intelligence (Individual Dashboards) & Personal Workspace (PostgreSQL Kanban)
 */
import { esc, pill, numOrNd } from './utils.js';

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
    <div class="aura-hero" style="padding:18px 22px; margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <button type="button" id="app-det-back" class="aura-btn">← Aplicações</button>
            <span style="font-size:18px; font-weight:700;">${esc(app.name || app.id)}</span>
            ${pill(app.serviceStage || 'PUBLISHED', app.serviceStage === 'PUBLISHED' ? 'iris' : 'amber')}
            ${pill(app.status || 'UNKNOWN', app.status === 'HEALTHY' ? 'jade' : 'rose')}
          </div>
          <div class="aura-sub" style="margin-top:6px;">
            ${app.url ? `<a href="${esc(app.url)}" target="_blank" rel="noopener" style="color:var(--aura-glacier);">${esc(app.url)}</a>` : 'Sem URL pública'} ·
            ${esc(detail?.observabilityNote || '')}
          </div>
        </div>
        <div class="aura-segmented">
          ${['15m', '1h', '24h', '7d', '30d'].map(r => `<button type="button" data-app-range="${r}" class="aura-seg-btn ${range === r ? 'active' : ''}">${r}</button>`).join('')}
        </div>
      </div>
    </div>

    <div class="aura-grid-4" style="margin-bottom:14px;">
      <div class="aura-card"><div class="aura-sub">Latência Atual / Média</div><div class="aura-kpi">${numOrNd(m.currentLatencyMs, 'ms')}</div><div class="aura-sub">Média (${range}): ${numOrNd(m.avgLatencyMs, 'ms')}</div></div>
      <div class="aura-card"><div class="aura-sub">Percentis p50 / p95 / p99</div><div class="aura-kpi" style="font-size:19px;">${m.p50Ms ?? 'N/D'} / ${m.p95Ms ?? 'N/D'} / ${m.p99Ms ?? 'N/D'} ms</div><div class="aura-sub">${m.samplesCount || 0} amostra(s) reais</div></div>
      <div class="aura-card"><div class="aura-sub">Taxa Sucesso HTTP</div><div class="aura-kpi">${m.httpSuccessRatePct != null ? `${m.httpSuccessRatePct}%` : 'N/D'}</div><div class="aura-sub">Último HTTP: ${app.httpCode ?? 'N/D'}</div></div>
      <div class="aura-card"><div class="aura-sub">Certificado TLS</div><div class="aura-kpi">${tls?.daysRemaining != null ? `${tls.daysRemaining}d` : 'N/D'}</div><div class="aura-sub">${tls?.issuer ? esc(tls.issuer) : 'Sem HTTPS inspecionável'}</div></div>
    </div>

    <div class="aura-grid-2" style="margin-bottom:14px;">
      <div class="aura-card">
        <div class="aura-card-head"><div class="aura-card-title">Histórico de Latência (${range})</div>${pill('PostgreSQL', 'glacier')}</div>
        <div id="app-det-lat-chart" style="height:210px;"></div>
      </div>
      <div class="aura-card">
        <div class="aura-card-head"><div class="aura-card-title">Mapa de Disponibilidade & Host</div>${pill(host.sharedHost ? 'HOST COMPARTILHADO' : 'HOST DEDICADO', host.sharedHost ? 'amber' : 'jade')}</div>
        <div style="display:flex; flex-wrap:wrap; gap:3px; margin-bottom:12px;">
          ${avSeries.length ? avSeries.slice(-60).map(s => `<span title="${new Date(s.ts).toLocaleString('pt-BR')} · HTTP ${s.httpCode ?? '?'}" style="width:10px; height:22px; border-radius:3px; background:${s.up ? '#45D4A4' : '#FB7185'}; display:inline-block;"></span>`).join('') : '<div class="aura-sub">Acumulando amostras de disponibilidade em PostgreSQL...</div>'}
        </div>
        <div class="aura-list">
          <div class="aura-list-row"><span>Infraestrutura</span><span class="aura-mono">${esc(host.hostName || 'N/D')}</span></div>
          <div class="aura-list-row"><span>Aviso de Atribuição</span><span class="aura-sub" style="text-align:right; max-width:300px;">${esc(host.note || '')}</span></div>
          ${tls ? `<div class="aura-list-row"><span>Validade TLS</span><span class="aura-mono" style="font-size:11px;">${esc(tls.validTo || 'N/D')}</span></div>` : ''}
        </div>
      </div>
    </div>

    <div class="aura-grid-2">
      <div class="aura-card">
        <div class="aura-card-head">
          <div class="aura-card-title">Pipelines GitHub Associadas (${pipes.length})</div>
          <button type="button" id="app-det-devops" class="aura-btn" style="padding:5px 10px; font-size:11px;">Abrir DevOps</button>
        </div>
        <div class="aura-list">
          ${pipes.length ? pipes.map(p => `
            <div class="aura-list-row" style="font-size:12px;">
              <div><strong>${esc(p.workflow)}</strong> <span class="aura-sub">(${esc(p.branch || '')})</span></div>
              <div>${pill(p.status, p.status === 'SUCCESS' ? 'jade' : (p.status === 'FAILURE' ? 'rose' : 'amber'))}</div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhuma pipeline GitHub correspondente encontrada.</div>'}
        </div>
      </div>
      <div class="aura-card">
        <div class="aura-card-head">
          <div class="aura-card-title">Incidentes Relacionados (${incs.length})</div>
          <button type="button" id="app-det-inc" class="aura-btn" style="padding:5px 10px; font-size:11px;">Abrir Incidentes</button>
        </div>
        <div class="aura-list">
          ${incs.length ? incs.map(i => `
            <div class="aura-list-row" style="font-size:12px;">
              <div><strong>${esc(i.title)}</strong></div>
              <div>${pill(i.status, i.status === 'RESOLVED' ? 'jade' : 'rose')}</div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum incidente registrado para esta aplicação.</div>'}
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
      series: [{ type: 'line', smooth: true, data: latSeries.map(p => p.value), lineStyle: { color: '#43C9EF', width: 2 }, areaStyle: { color: 'rgba(67,201,239,0.16)' }, showSymbol: false }]
    });
  } else if (el) {
    el.innerHTML = `<div style="height:100%; display:flex; align-items:center; justify-content:center;" class="aura-sub">Amostra atual: ${numOrNd(app.latencyMs, 'ms')} — histórico crescendo no PostgreSQL.</div>`;
  }
}

const PRIO_COLOR = { URGENT: '#FB7185', HIGH: '#F4B86A', MEDIUM: '#43C9EF', LOW: '#45D4A4' };

export function renderPersonalKanban(stage, data, { api, canWrite, onReload }) {
  const boards = Array.isArray(data?.boards) ? data.boards : [];
  let activeBoardId = stage._kbBoardId || data?.activeBoardId || boards[0]?.id || null;
  let cards = Array.isArray(data?.cards) ? [...data.cards] : [];
  let notesText = data?.notes || '';
  let viewMode = stage._kbViewMode || 'board'; // 'board' | 'calendar' | 'notes'
  let searchQuery = stage._kbSearch || '';
  let prioFilter = stage._kbPrio || 'ALL';
  let editingCard = null;
  let dragCardId = null;

  const paint = () => {
    stage._kbBoardId = activeBoardId;
    stage._kbViewMode = viewMode;
    stage._kbSearch = searchQuery;
    stage._kbPrio = prioFilter;

    const board = boards.find(b => b.id === activeBoardId) || boards[0];
    const cols = Array.isArray(board?.columns) ? board.columns : [];
    const filteredCards = cards.filter(c => {
      if (c.archived) return false;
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
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(215px, 1fr)); gap:12px; align-items:start;">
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
                        background:rgba(15,23,42,0.72); border:1px solid rgba(255,255,255,0.08);
                        border-left:3px solid ${PRIO_COLOR[c.priority] || '#43C9EF'};
                        border-radius:10px; padding:10px; cursor:${canWrite ? 'grab' : 'pointer'};
                      ">
                        <div style="font-weight:600; font-size:13px; margin-bottom:4px;">${esc(c.title)}</div>
                        ${c.description ? `<div class="aura-sub" style="font-size:11px; margin-bottom:6px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${esc(c.description)}</div>` : ''}
                        <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:6px;">
                          <span class="aura-pill muted" style="font-size:10px; color:${PRIO_COLOR[c.priority] || '#43C9EF'};">${esc(c.priority)}</span>
                          ${c.dueDate ? `<span class="aura-pill muted" style="font-size:10px;">📅 ${esc(c.dueDate)}</span>` : ''}
                          ${chk.length ? `<span class="aura-pill muted" style="font-size:10px;">☑ ${chkDone}/${chk.length}</span>` : ''}
                          ${(c.labels || []).map(l => `<span class="aura-pill iris" style="font-size:10px;">${esc(l)}</span>`).join('')}
                        </div>
                        ${canWrite ? `
                          <div style="display:flex; justify-content:space-between; gap:4px; margin-top:6px;">
                            <div style="display:flex; gap:4px;">
                              ${colIdx > 0 ? `<button type="button" data-kb-move="${esc(c.id)}:${esc(cols[colIdx - 1].id)}" class="aura-btn" style="padding:3px 7px; font-size:11px;" title="Mover para ${esc(cols[colIdx - 1].title)}">←</button>` : ''}
                              ${colIdx < cols.length - 1 ? `<button type="button" data-kb-move="${esc(c.id)}:${esc(cols[colIdx + 1].id)}" class="aura-btn" style="padding:3px 7px; font-size:11px;" title="Mover para ${esc(cols[colIdx + 1].title)}">→</button>` : ''}
                            </div>
                            <button type="button" data-kb-edit="${esc(c.id)}" class="aura-btn" style="padding:3px 8px; font-size:11px;">Editar</button>
                          </div>
                        ` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
                ${canWrite ? `<button type="button" data-kb-add="${esc(col.id)}" class="aura-btn" style="width:100%; margin-top:10px; font-size:12px;">+ Novo Card</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (viewMode === 'calendar') {
      const withDates = filteredCards.filter(c => c.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
      mainHtml = `
        <div class="aura-card">
          <div class="aura-card-head"><div class="aura-card-title">Calendário de Vencimentos (${withDates.length})</div></div>
          <div class="aura-list">
            ${withDates.length ? withDates.map(c => `
              <div class="aura-list-row">
                <div><strong>${esc(c.title)}</strong> <span class="aura-pill muted">${esc(c.priority)}</span></div>
                <div class="aura-mono">📅 ${esc(c.dueDate)}</div>
              </div>
            `).join('') : '<div class="aura-sub">Nenhum card com data de vencimento definida.</div>'}
          </div>
        </div>
      `;
    } else {
      mainHtml = `
        <div class="aura-card">
          <div class="aura-card-head"><div class="aura-card-title">Anotações Pessoais (PostgreSQL)</div>${canWrite ? '<button type="button" id="kb-save-notes" class="aura-btn primary">Salvar Anotações</button>' : ''}</div>
          <textarea id="kb-notes-area" class="aura-input" rows="10" style="width:100%; resize:vertical; font-family:inherit;" ${!canWrite ? 'readonly' : ''}>${esc(notesText)}</textarea>
        </div>
      `;
    }

    const modalHtml = editingCard ? `
      <div style="position:fixed; inset:0; background:rgba(5,8,18,0.75); display:flex; align-items:center; justify-content:center; z-index:900; padding:16px;">
        <div class="aura-card" style="width:100%; max-width:520px; max-height:88vh; overflow-y:auto; padding:20px;">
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
            <div style="display:flex; justify-content:space-between; gap:8px; margin-top:6px;">
              ${editingCard.id ? '<button type="button" id="kb-m-del" class="aura-btn danger">Excluir</button>' : '<span></span>'}
              <button type="button" id="kb-m-save" class="aura-btn primary">Salvar no PostgreSQL</button>
            </div>
          </div>
        </div>
      </div>
    ` : '';

    stage.innerHTML = `
      <div class="aura-hero" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">Personal Workspace · Kanban & Produtividade</div>
            <div class="aura-sub">Persistência integral em PostgreSQL 16 · Progresso: ${doneCards}/${totalCards} concluídos (${progressPct}%)</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="kb-board-sel" class="aura-input" style="width:auto; padding:6px 10px;">
              ${boards.map(b => `<option value="${esc(b.id)}" ${b.id === board?.id ? 'selected' : ''}>${esc(b.name)} (${esc(b.category)})</option>`).join('')}
            </select>
            ${canWrite ? '<button type="button" id="kb-new-board" class="aura-btn">+ Board</button>' : ''}
          </div>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div class="aura-segmented">
          <button type="button" data-kb-mode="board" class="aura-seg-btn ${viewMode === 'board' ? 'active' : ''}">Quadro Kanban</button>
          <button type="button" data-kb-mode="calendar" class="aura-seg-btn ${viewMode === 'calendar' ? 'active' : ''}">Calendário</button>
          <button type="button" data-kb-mode="notes" class="aura-seg-btn ${viewMode === 'notes' ? 'active' : ''}">Anotações</button>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input id="kb-search" class="aura-input" placeholder="Buscar cards..." value="${esc(searchQuery)}" style="width:180px; padding:6px 10px;">
          <select id="kb-prio-filter" class="aura-input" style="width:auto; padding:6px 10px;">
            <option value="ALL" ${prioFilter === 'ALL' ? 'selected' : ''}>Todas Prioridades</option>
            ${['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map(p => `<option value="${p}" ${prioFilter === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
      </div>

      ${mainHtml}
      ${modalHtml}
    `;

    stage.querySelectorAll('[data-kb-mode]').forEach(b => b.addEventListener('click', () => { viewMode = b.dataset.kbMode; paint(); }));
    stage.querySelector('#kb-board-sel')?.addEventListener('change', (e) => { activeBoardId = e.target.value; onReload && onReload(activeBoardId); });
    stage.querySelector('#kb-search')?.addEventListener('input', (e) => { searchQuery = e.target.value; paint(); });
    stage.querySelector('#kb-prio-filter')?.addEventListener('change', (e) => { prioFilter = e.target.value; paint(); });

    stage.querySelector('#kb-new-board')?.addEventListener('click', async () => {
      const name = window.prompt('Nome do novo board (ex.: RoboLed Partner, Pessoal):');
      if (!name || !name.trim()) return;
      const r = await api.post('/personal/kanban/boards', { name: name.trim(), category: 'PROJETO' });
      if (r?.board?.id) { activeBoardId = r.board.id; onReload && onReload(activeBoardId); }
    });

    stage.querySelectorAll('[data-kb-add]').forEach(b => {
      b.addEventListener('click', () => {
        editingCard = { id: null, boardId: board?.id, columnId: b.dataset.kbAdd, title: '', description: '', priority: 'MEDIUM', dueDate: '', labels: [], checklist: [] };
        paint();
      });
    });

    stage.querySelectorAll('[data-kb-edit]').forEach(b => {
      b.addEventListener('click', () => {
        const c = cards.find(x => x.id === b.dataset.kbEdit);
        if (c) { editingCard = { ...c }; paint(); }
      });
    });

    stage.querySelectorAll('[data-kb-move]').forEach(b => {
      b.addEventListener('click', async () => {
        const [cardId, targetCol] = b.dataset.kbMove.split(':');
        const r = await api.request(`/personal/kanban/cards/${encodeURIComponent(cardId)}`, { method: 'PATCH', body: JSON.stringify({ columnId: targetCol }) });
        if (r?.card) {
          cards = cards.map(x => x.id === cardId ? r.card : x);
          paint();
        }
      });
    });

    // HTML5 Desktop Drag & Drop
    stage.querySelectorAll('[data-kb-card]').forEach(el => {
      el.addEventListener('dragstart', () => { dragCardId = el.dataset.kbCard; });
    });
    stage.querySelectorAll('[data-kb-col]').forEach(colEl => {
      colEl.addEventListener('dragover', (e) => { e.preventDefault(); });
      colEl.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (!dragCardId || !canWrite) return;
        const targetCol = colEl.dataset.kbCol;
        const movedId = dragCardId;
        dragCardId = null;
        const r = await api.request(`/personal/kanban/cards/${encodeURIComponent(movedId)}`, { method: 'PATCH', body: JSON.stringify({ columnId: targetCol }) });
        if (r?.card) { cards = cards.map(x => x.id === movedId ? r.card : x); paint(); }
      });
    });

    stage.querySelector('#kb-save-notes')?.addEventListener('click', async () => {
      notesText = stage.querySelector('#kb-notes-area')?.value || '';
      await api.request('/personal/notes', { method: 'PUT', body: JSON.stringify({ notes: notesText }) });
    });

    stage.querySelector('#kb-modal-close')?.addEventListener('click', () => { editingCard = null; paint(); });
    stage.querySelector('#kb-m-save')?.addEventListener('click', async () => {
      const title = (stage.querySelector('#kb-m-title')?.value || '').trim();
      if (!title) return;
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
        }))
      };
      if (editingCard.id) {
        const r = await api.request(`/personal/kanban/cards/${encodeURIComponent(editingCard.id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
        if (r?.card) cards = cards.map(x => x.id === editingCard.id ? r.card : x);
      } else {
        const r = await api.post('/personal/kanban/cards', payload);
        if (r?.card) cards.push(r.card);
      }
      editingCard = null;
      paint();
    });
    stage.querySelector('#kb-m-del')?.addEventListener('click', async () => {
      if (!editingCard?.id) return;
      await api.request(`/personal/kanban/cards/${encodeURIComponent(editingCard.id)}`, { method: 'DELETE' });
      cards = cards.filter(x => x.id !== editingCard.id);
      editingCard = null;
      paint();
    });
  };

  paint();
}
