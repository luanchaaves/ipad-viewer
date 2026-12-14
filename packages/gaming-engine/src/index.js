/**
 * NEXUS — Gaming Telemetry & PresentMon Analytics Engine
 * Rigorous calculations for FPS, Frametime, 1% Low, 0.1% Low, and Stutter Analysis
 */

/**
 * Calculate statistical percentiles and metrics from an array of frametimes (in milliseconds)
 */
export function analyzeFrametimes(frametimesMs) {
  if (!Array.isArray(frametimesMs) || frametimesMs.length === 0) {
    return {
      fpsCurrent: null,
      fpsAvg: null,
      fpsMin: null,
      fps1PctLow: null,
      fps01PctLow: null,
      frametimeAvgMs: null,
      stutterCount: 0,
      stutterPct: 0
    };
  }

  const count = frametimesMs.length;
  // Convert frametimes to FPS: FPS_i = 1000 / t_i
  const fpsList = frametimesMs.map(t => (t > 0 ? 1000 / t : 0));
  
  // Current FPS (latest frame)
  const latestFt = frametimesMs[frametimesMs.length - 1];
  const fpsCurrent = latestFt > 0 ? Math.round(1000 / latestFt) : 0;

  // Average FPS
  const totalDuration = frametimesMs.reduce((a, b) => a + b, 0);
  const fpsAvg = totalDuration > 0 ? Math.round((count * 1000) / totalDuration) : 0;
  const frametimeAvgMs = parseFloat((totalDuration / count).toFixed(2));

  // Sort ascending for percentiles
  const sortedFps = [...fpsList].sort((a, b) => a - b);
  const fpsMin = Math.round(sortedFps[0]);

  // 1% Low: Value at 1st percentile of sorted FPS
  const idx1Pct = Math.max(0, Math.floor(count * 0.01));
  const fps1PctLow = Math.round(sortedFps[idx1Pct]);

  // 0.1% Low: Value at 0.1st percentile of sorted FPS
  const idx01Pct = Math.max(0, Math.floor(count * 0.001));
  const fps01PctLow = Math.round(sortedFps[idx01Pct]);

  // Stutter detection: A frame is considered a stutter if its frametime is >= 33.3ms
  // (drops below 30 FPS target) or exceeds 1.5x average frametime
  const stutters = frametimesMs.filter(ft => ft >= 33.3 || (frametimeAvgMs > 0 && ft >= frametimeAvgMs * 1.5));
  const stutterCount = stutters.length;
  const stutterPct = parseFloat(((stutterCount / count) * 100).toFixed(2));

  return {
    fpsCurrent,
    fpsAvg,
    fpsMin,
    fps1PctLow,
    fps01PctLow,
    frametimeAvgMs,
    stutterCount,
    stutterPct
  };
}

/**
 * Format Hardware Sensor Values with Unit
 */
export function formatSensor(val, unit = '', decimals = 0) {
  if (val === null || val === undefined) return 'N/A';
  return `${Number(val).toFixed(decimals)}${unit}`;
}

/**
 * Ingest and Parse raw PresentMon CSV stream
 * Expected header includes: Application, ProcessID, msBetweenPresents (frametime in ms)
 */
export function parsePresentMonCsv(csvText) {
  if (!csvText || typeof csvText !== 'string') {
    return { application: null, frametimesMs: [], stats: analyzeFrametimes([]) };
  }

  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) {
    return { application: null, frametimesMs: [], stats: analyzeFrametimes([]) };
  }

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const appIdx = headers.findIndex(h => h.includes('application') || h.includes('process'));
  const ftIdx = headers.findIndex(h => h.includes('msbetweenpresents') || h.includes('msbetweendisplaychange') || h.includes('frametime') || h.includes('dt'));

  let application = null;
  const frametimesMs = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim());
    if (cols.length <= Math.max(appIdx, ftIdx)) continue;

    if (appIdx !== -1 && cols[appIdx]) {
      application = cols[appIdx].replace(/\.exe$/i, '');
    }

    if (ftIdx !== -1) {
      const ft = parseFloat(cols[ftIdx]);
      if (!isNaN(ft) && ft > 0 && ft < 1000) {
        frametimesMs.push(ft);
      }
    }
  }

  return {
    application,
    sampleCount: frametimesMs.length,
    frametimesMs,
    stats: analyzeFrametimes(frametimesMs)
  };
}

