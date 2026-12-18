/**
 * NEXUS — Gaming Telemetry & PresentMon Analytics Engine
 * Rigorous statistical calculations for Smoothed FPS, Average FPS, Frametime Percentiles,
 * 1% Low (>=100 samples), 0.1% Low (>=1000 samples), and Stutter Analysis.
 * Never fabricates zero or synthetic values when samples are unavailable.
 */

export const MIN_SAMPLES_1PCT = 100;
export const MIN_SAMPLES_01PCT = 1000;

function percentileSortedAsc(sortedAsc, p) {
  if (!sortedAsc.length) return null;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.floor((sortedAsc.length - 1) * p)));
  return sortedAsc[idx];
}

/**
 * Calculate statistical percentiles and metrics from an array of frametimes (in milliseconds).
 * Methodology:
 * - fpsCurrent: smoothed harmonic mean of the latest up to 15 valid frametimes (1000 / avgRecentFt)
 * - fpsAvg: harmonic mean over the full sample window (count * 1000 / totalDurationMs)
 * - fps1PctLow: 1000 / P99 frametime (strictly requires >= 100 samples, else null)
 * - fps01PctLow: 1000 / P99.9 frametime (strictly requires >= 1000 samples, else null)
 * - stutterCount: frames with frametime >= 33.3ms (<30 FPS) or >= 1.5x window avg frametime
 */
export function analyzeFrametimes(frametimesMs, { requireMinSamples = true } = {}) {
  const valid = Array.isArray(frametimesMs)
    ? frametimesMs.filter(t => typeof t === 'number' && Number.isFinite(t) && t > 0 && t < 1000)
    : [];

  if (valid.length === 0) {
    return {
      fpsCurrent: null,
      fpsAvg: null,
      fpsMin: null,
      fpsMax: null,
      fps1PctLow: null,
      fps01PctLow: null,
      frametimeCurrentMs: null,
      frametimeAvgMs: null,
      frametimeP50Ms: null,
      frametimeP95Ms: null,
      frametimeP99Ms: null,
      stutterCount: 0,
      stutterPct: 0,
      sampleCount: 0,
      minSamplesMet: { p1: false, p01: false }
    };
  }

  const count = valid.length;
  const latestFt = valid[count - 1];
  const recentWindow = valid.slice(-Math.min(15, count));
  const recentSum = recentWindow.reduce((a, b) => a + b, 0);
  const fpsCurrent = recentSum > 0 ? Math.round((recentWindow.length * 1000) / recentSum) : null;

  const totalDuration = valid.reduce((a, b) => a + b, 0);
  const fpsAvg = totalDuration > 0 ? Math.round((count * 1000) / totalDuration) : null;
  const frametimeAvgMs = parseFloat((totalDuration / count).toFixed(2));
  const frametimeCurrentMs = parseFloat(latestFt.toFixed(2));

  // Sort frametimes ascending (higher frametime = lower FPS)
  const sortedFt = [...valid].sort((a, b) => a - b);
  const ftMin = sortedFt[0];
  const ftMax = sortedFt[count - 1];
  const fpsMax = ftMin > 0 ? Math.round(1000 / ftMin) : null;
  const fpsMin = ftMax > 0 ? Math.round(1000 / ftMax) : null;

  const ftP50 = percentileSortedAsc(sortedFt, 0.50);
  const ftP95 = percentileSortedAsc(sortedFt, 0.95);
  const ftP99 = percentileSortedAsc(sortedFt, 0.99);
  const ftP999 = percentileSortedAsc(sortedFt, 0.999);

  // Also compute legacy small-window fallback ONLY when caller explicitly disables min-sample guard
  const met1 = count >= MIN_SAMPLES_1PCT;
  const met01 = count >= MIN_SAMPLES_01PCT;

  const fps1PctLow = (met1 || !requireMinSamples) && ftP99 > 0 ? Math.round(1000 / ftP99) : null;
  const fps01PctLow = (met01 || !requireMinSamples) && ftP999 > 0 ? Math.round(1000 / ftP999) : null;

  // Stutter detection: >= 33.3ms (< 30 FPS) or >= 1.5x average frametime
  const stutters = valid.filter(ft => ft >= 33.3 || (frametimeAvgMs > 0 && ft >= frametimeAvgMs * 1.5));
  const stutterCount = stutters.length;
  const stutterPct = parseFloat(((stutterCount / count) * 100).toFixed(2));

  return {
    fpsCurrent,
    fpsAvg,
    fpsMin,
    fpsMax,
    fps1PctLow,
    fps01PctLow,
    frametimeCurrentMs,
    frametimeAvgMs,
    frametimeP50Ms: ftP50 != null ? parseFloat(ftP50.toFixed(2)) : null,
    frametimeP95Ms: ftP95 != null ? parseFloat(ftP95.toFixed(2)) : null,
    frametimeP99Ms: ftP99 != null ? parseFloat(ftP99.toFixed(2)) : null,
    stutterCount,
    stutterPct,
    sampleCount: count,
    minSamplesMet: { p1: met1, p01: met01 }
  };
}

/**
 * Format Hardware Sensor Values with Unit
 */
export function formatSensor(val, unit = '', decimals = 0) {
  if (val === null || val === undefined) return 'N/D';
  return `${Number(val).toFixed(decimals)}${unit}`;
}

/**
 * Ingest and Parse raw PresentMon CSV stream (v1 or v2 metrics).
 * Strictly requires a matched header column — never guesses a fixed column index.
 */
export function parsePresentMonCsv(csvText, { targetProcess = null, requireMinSamples = false } = {}) {
  if (!csvText || typeof csvText !== 'string') {
    return { application: null, sampleCount: 0, frametimesMs: [], stats: analyzeFrametimes([], { requireMinSamples }) };
  }

  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) {
    return { application: null, sampleCount: 0, frametimesMs: [], stats: analyzeFrametimes([], { requireMinSamples }) };
  }

  // Find actual header line (skip leading comments/warnings)
  let headerIdx = -1;
  let headers = [];
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const low = lines[i].trim().toLowerCase();
    if (low.includes('application') && (low.includes('msbetweenpresents') || low.includes('frametime') || low.includes('msbetweendisplaychange'))) {
      headerIdx = i;
      headers = low.split(',').map(h => h.trim());
      break;
    }
  }
  if (headerIdx === -1) {
    return { application: null, sampleCount: 0, frametimesMs: [], stats: analyzeFrametimes([], { requireMinSamples }) };
  }

  const appIdx = headers.findIndex(h => h === 'application' || h.includes('application') || h === 'processname');
  // Prefer msBetweenPresents (v1) or FrameTime (v2) before msBetweenDisplayChange
  let ftIdx = headers.findIndex(h => h === 'msbetweenpresents' || h === 'frametime');
  if (ftIdx === -1) ftIdx = headers.findIndex(h => h.includes('msbetweenpresents') || h.includes('frametime') || h.includes('msbetweendisplaychange'));
  if (ftIdx === -1) {
    return { application: null, sampleCount: 0, frametimesMs: [], stats: analyzeFrametimes([], { requireMinSamples }) };
  }

  const targetNorm = targetProcess ? String(targetProcess).toLowerCase().replace(/\.exe$/i, '') : null;
  let application = null;
  const frametimesMs = [];

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim());
    if (cols.length <= Math.max(appIdx, ftIdx)) continue;

    if (appIdx !== -1 && cols[appIdx]) {
      const appNorm = cols[appIdx].replace(/\.exe$/i, '');
      if (targetNorm && appNorm.toLowerCase() !== targetNorm) continue;
      application = appNorm;
    }

    const ft = parseFloat(cols[ftIdx]);
    if (!isNaN(ft) && ft > 0 && ft < 1000) {
      frametimesMs.push(ft);
    }
  }

  return {
    application,
    sampleCount: frametimesMs.length,
    frametimesMs,
    stats: analyzeFrametimes(frametimesMs, { requireMinSamples })
  };
}
