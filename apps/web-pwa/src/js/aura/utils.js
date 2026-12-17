/**
 * NEXUS AURA — Shared Safe Formatting & Pill Helpers
 * Preserves authentic zero measurements and renders null/undefined strictly as N/D.
 */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

export function pill(label, tone = 'muted') {
  return `<span class="aura-pill ${esc(tone)}">${esc(label)}</span>`;
}

export function numOrNd(val, suffix = '') {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return 'N/D';
  return `${val}${suffix}`;
}

export function fmtUptime(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return 'N/D';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
