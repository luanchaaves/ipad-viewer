/**
 * NEXUS — Shared UI Components & SVG Visualizer Library
 * Reusable, lightweight, zero-dependency components optimized for iPadOS 16 WebKit (1024x768)
 * and responsive desktop/ultrawide viewports.
 */

// ---------------------------------------------------------------------------
// 1. Crisp Professional SVG Icons (Lucide-inspired, 0 external dependencies)
// ---------------------------------------------------------------------------
export const ICONS = {
  server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/></svg>',
  cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>',
  gpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="12" x="3" y="6" rx="2"/><path d="M7 10h1.5a1.5 1.5 0 0 1 0 3H7v-3Z"/><path d="M13 10h3"/><path d="M13 14h2"/><path d="M6 18h12"/><path d="M2 10v4"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
  wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/></svg>',
  network: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/></svg>',
  gamepad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="6"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="1" x2="7" y1="14" y2="14"/><line x1="9" x2="15" y1="8" y2="8"/><line x1="17" x2="23" y1="16" y2="16"/></svg>',
  hardDrive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/></svg>',
  zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>',
  alertCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',
  checkCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  volumeX: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/></svg>',
  thermometer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/></svg>',
  fan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a2.028 2.028 0 0 0 2.219-.887l2.842-4.832a6.082 6.082 0 0 1 8.216 2.115 6.082 6.082 0 0 1-.806 8.528l-4.71-3.04a2.028 2.028 0 0 0-2.385.122l-2.17 3.548z"/><circle cx="12" cy="12" r="2"/></svg>',
  gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>',
  radio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  crosshair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>',
  maximize: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>'
};

export function getIcon(name, size = 18, extraClass = '') {
  const svg = ICONS[name] || ICONS.activity;
  return `<span class="nexus-svg-icon ${extraClass}" style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;line-height:0;">${svg}</span>`;
}

// ---------------------------------------------------------------------------
// 2. High-Contrast Status Badges (Clear distinction: LIVE, DEMO, OFFLINE, STALE)
// ---------------------------------------------------------------------------
export function renderStatusPill(status = 'LIVE', label = null, timestamp = null) {
  const normalized = String(status).toUpperCase();
  let badgeClass = 'status-pill-live';
  let dotClass = 'pulse-dot-live';
  let displayLabel = label || normalized;

  switch (normalized) {
    case 'LIVE':
      badgeClass = 'status-pill-live';
      dotClass = 'pulse-dot-live';
      displayLabel = label || 'LIVE STREAM';
      break;
    case 'DEMO':
      badgeClass = 'status-pill-demo';
      dotClass = 'pulse-dot-demo';
      displayLabel = label || 'DEMO FIXTURE';
      break;
    case 'OFFLINE':
    case 'DISCONNECTED':
      badgeClass = 'status-pill-offline';
      dotClass = 'pulse-dot-offline';
      displayLabel = label || 'OFFLINE';
      break;
    case 'STALE':
    case 'DEGRADED':
      badgeClass = 'status-pill-stale';
      dotClass = 'pulse-dot-stale';
      displayLabel = label || 'STALE DATA';
      break;
    case 'HEALTHY':
    case 'ONLINE':
      badgeClass = 'status-pill-live';
      dotClass = 'pulse-dot-live';
      displayLabel = label || 'HEALTHY';
      break;
    default:
      badgeClass = 'status-pill-neutral';
      dotClass = 'pulse-dot-neutral';
      displayLabel = label || normalized;
  }

  const timeTip = timestamp ? `<span class="pill-timestamp" title="${timestamp}">${timestamp}</span>` : '';

  return `
    <span class="nexus-status-pill ${badgeClass}">
      <span class="pill-dot ${dotClass}"></span>
      <span class="pill-text">${displayLabel}</span>
      ${timeTip}
    </span>
  `;
}

// ---------------------------------------------------------------------------
// 3. Lightweight Native SVG Circular Arc Gauge (GPU Accelerated)
// ---------------------------------------------------------------------------
export function renderCircularGauge(percent = 0, {
  label = '',
  unit = '%',
  color = '#00f0ff',
  trackColor = 'rgba(255,255,255,0.08)',
  size = 90,
  strokeWidth = 8,
  glow = true
} = {}) {
  const safePercent = Math.min(100, Math.max(0, Number(percent) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // Use a 270 degree open arc for a tactical speedometer look
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength - (arcLength * (safePercent / 100));
  const center = size / 2;

  return `
    <div class="circular-gauge-container" style="width:${size}px; height:${size}px; position:relative; display:inline-flex; align-items:center; justify-content:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform: rotate(135deg); transform-origin: 50% 50%;">
        <!-- Background Track -->
        <circle
          cx="${center}" cy="${center}" r="${radius}"
          fill="none"
          stroke="${trackColor}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${arcLength} ${circumference}"
          stroke-linecap="round"
        />
        <!-- Active Value Arc -->
        <circle
          cx="${center}" cy="${center}" r="${radius}"
          fill="none"
          stroke="${color}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${arcLength} ${circumference}"
          stroke-dashoffset="${strokeDashoffset}"
          stroke-linecap="round"
          style="transition: stroke-dashoffset 0.4s ease; ${glow ? `filter: drop-shadow(0 0 6px ${color}88);` : ''}"
        />
      </svg>
      <div class="gauge-center-content" style="position:absolute; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; pointer-events:none;">
        <span class="gauge-val" style="font-family:var(--font-mono); font-size:${Math.round(size * 0.24)}px; font-weight:700; color:var(--text-main); line-height:1;">${safePercent}${unit}</span>
        ${label ? `<span class="gauge-sub" style="font-size:${Math.max(9, Math.round(size * 0.11))}px; font-weight:600; text-transform:uppercase; letter-spacing:0.5px; color:var(--text-muted); margin-top:2px;">${label}</span>` : ''}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 4. Lightweight Native SVG Sparkline (Zero canvas memory pressure on iPadOS)
// ---------------------------------------------------------------------------
export function renderSparklineSVG(data = [], {
  width = 300,
  height = 38,
  color = '#00ff88',
  fillColor = null,
  strokeWidth = 2,
  min = null,
  max = null
} = {}) {
  const isResponsive = typeof width === 'string' && width.includes('%');
  const viewBoxW = isResponsive ? 300 : (Number(width) || 300);
  const safeHeight = Number(height) || 38;
  const gradId = 'spark-grad-' + Math.random().toString(36).substring(2, 9);

  if (!data || data.length < 2) {
    return `<svg width="${isResponsive ? '100%' : viewBoxW}" height="${safeHeight}" viewBox="0 0 ${viewBoxW} ${safeHeight}" preserveAspectRatio="none" class="sparkline-svg" style="display:block;width:100%;height:${safeHeight}px;"><line x1="0" y1="${safeHeight/2}" x2="${viewBoxW}" y2="${safeHeight/2}" stroke="${color}" stroke-width="1" stroke-dasharray="2,2" opacity="0.4"/></svg>`;
  }

  const values = data.map(v => Number(v) || 0);
  const minVal = min !== null ? min : Math.min(...values);
  const maxVal = max !== null ? max : Math.max(...values);
  const range = (maxVal - minVal) || 1;
  const paddingY = 4;
  const usableH = safeHeight - (paddingY * 2);

  const points = values.map((val, idx) => {
    const x = (idx / (values.length - 1)) * viewBoxW;
    const y = safeHeight - paddingY - ((val - minVal) / range) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${points.join(' L ')}`;
  const areaPath = `M 0,${safeHeight} L ${points.join(' L ')} L ${viewBoxW},${safeHeight} Z`;

  return `
    <svg width="${isResponsive ? '100%' : viewBoxW}" height="${safeHeight}" viewBox="0 0 ${viewBoxW} ${safeHeight}" preserveAspectRatio="none" class="sparkline-svg" style="display:block; width:100%; height:${safeHeight}px; overflow:visible;">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="${fillColor || `url(#${gradId})`}" />
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0 0 4px ${color}66);" />
    </svg>
  `;
}

// ---------------------------------------------------------------------------
// 5. Segmented LED Load Meter (Tactical Mission & Cockpit)
// ---------------------------------------------------------------------------
export function renderSegmentedBar(value = 0, max = 100, {
  segments = 12,
  color = '#00f0ff',
  height = 8,
  glow = true
} = {}) {
  const activeCount = Math.round((Math.min(max, Math.max(0, value)) / max) * segments);
  let html = `<div class="segmented-meter" style="display:flex; gap:3px; width:100%; height:${height}px; align-items:center;">`;
  
  for (let i = 0; i < segments; i++) {
    const isActive = i < activeCount;
    // Gradual color warning on high values
    let segColor = color;
    if (i >= segments * 0.85) segColor = '#ff3366';
    else if (i >= segments * 0.70) segColor = '#ffaa00';

    html += `
      <div class="seg-block" style="
        flex: 1;
        height: 100%;
        border-radius: 2px;
        background: ${isActive ? segColor : 'rgba(255,255,255,0.08)'};
        ${isActive && glow ? `box-shadow: 0 0 6px ${segColor}88;` : ''}
        transition: background 0.2s ease;
      "></div>
    `;
  }
  html += `</div>`;
  return html;
}

// ---------------------------------------------------------------------------
// 6. Automotive Cockpit Dial Gauge (Inspired by Porsche GT / Hypercar telemetry)
// ---------------------------------------------------------------------------
export function renderAutomotiveDial(value = 0, min = 0, max = 100, {
  label = 'RPM',
  unit = '',
  color = '#00a2ff',
  size = 140,
  redlinePercent = 85
} = {}) {
  const safeVal = Math.min(max, Math.max(min, Number(value) || 0));
  const percent = ((safeVal - min) / (max - min)) * 100;
  const radius = (size - 20) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75; // 270 degrees sweep
  const offset = arcLength - (arcLength * (percent / 100));

  // Ticks at 0%, 25%, 50%, 75%, 100%
  let ticksSvg = '';
  const numTicks = 9;
  for (let i = 0; i < numTicks; i++) {
    const tickP = i / (numTicks - 1);
    const angleDeg = 135 + (tickP * 270);
    const angleRad = (angleDeg * Math.PI) / 180;
    const isRedline = (tickP * 100) >= redlinePercent;
    const tickColor = isRedline ? '#ff3366' : 'rgba(255,255,255,0.3)';
    const rInner = radius - 6;
    const rOuter = radius - 1;
    const x1 = center + rInner * Math.cos(angleRad);
    const y1 = center + rInner * Math.sin(angleRad);
    const x2 = center + rOuter * Math.cos(angleRad);
    const y2 = center + rOuter * Math.sin(angleRad);
    ticksSvg += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${tickColor}" stroke-width="${i % 2 === 0 ? 2 : 1}" />`;
  }

  const isCurrentRedline = percent >= redlinePercent;
  const activeColor = isCurrentRedline ? '#ff3366' : color;

  return `
    <div class="automotive-dial" style="position:relative; width:${size}px; height:${size}px; display:inline-flex; align-items:center; justify-content:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <!-- Base Track -->
        <circle
          cx="${center}" cy="${center}" r="${radius}"
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          stroke-width="8"
          stroke-dasharray="${arcLength} ${circumference}"
          stroke-linecap="round"
          style="transform: rotate(135deg); transform-origin: 50% 50%;"
        />
        <!-- Redline Section Marker -->
        <circle
          cx="${center}" cy="${center}" r="${radius}"
          fill="none"
          stroke="rgba(255,51,102,0.25)"
          stroke-width="8"
          stroke-dasharray="${arcLength * ((100 - redlinePercent) / 100)} ${circumference}"
          stroke-dashoffset="${-(arcLength * (redlinePercent / 100))}"
          stroke-linecap="round"
          style="transform: rotate(135deg); transform-origin: 50% 50%;"
        />
        <!-- Ticks -->
        ${ticksSvg}
        <!-- Active Value Sweep -->
        <circle
          cx="${center}" cy="${center}" r="${radius}"
          fill="none"
          stroke="${activeColor}"
          stroke-width="8"
          stroke-dasharray="${arcLength} ${circumference}"
          stroke-dashoffset="${offset}"
          stroke-linecap="round"
          style="transform: rotate(135deg); transform-origin: 50% 50%; transition: stroke-dashoffset 0.3s ease, stroke 0.3s ease; filter: drop-shadow(0 0 8px ${activeColor}88);"
        />
      </svg>
      <!-- Center Display -->
      <div style="position:absolute; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; pointer-events:none;">
        <span style="font-family:var(--font-mono); font-size:${Math.round(size * 0.22)}px; font-weight:800; color:#fff; line-height:1; letter-spacing:-0.5px;">${safeVal}</span>
        ${unit ? `<span style="font-family:var(--font-mono); font-size:${Math.round(size * 0.10)}px; font-weight:600; color:${activeColor}; margin-top:2px;">${unit}</span>` : ''}
        ${label ? `<span style="font-size:${Math.round(size * 0.085)}px; font-weight:700; text-transform:uppercase; letter-spacing:0.8px; color:#8a99ad; margin-top:3px;">${label}</span>` : ''}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 7. Portuguese Localization & Greeting Helpers
// ---------------------------------------------------------------------------
export function getGreeting(name = 'Luan') {
  const hour = new Date().getHours();
  let timeGreeting = 'Boa noite';
  if (hour >= 5 && hour < 12) timeGreeting = 'Bom dia';
  else if (hour >= 12 && hour < 18) timeGreeting = 'Boa tarde';
  return `${timeGreeting}, ${name}`;
}

export function formatDatePtBR(date = new Date()) {
  const days = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const dayName = days[date.getDay()];
  const dayNum = date.getDate();
  const monthName = months[date.getMonth()];
  const year = date.getFullYear();
  return `${dayName}, ${dayNum} de ${monthName} de ${year}`;
}

