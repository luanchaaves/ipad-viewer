/**
 * NEXUS AURA — Memory-Safe Apache ECharts Lifecycle Manager
 * Optimized for iPad 5th Gen (Apple A9, 2 GB RAM, iPadOS 16 WebKit):
 * - Reuses existing ECharts instances on incremental telemetry updates (zero redraw churn)
 * - Enforces ResizeObserver cleanup & full .dispose() on view navigation (zero memory leaks)
 * - Adapts animation curves automatically to performance profile (HIGH / BALANCED / ECO) & prefers-reduced-motion
 */

const PALETTE = {
  obsidian: '#090C16',
  iris: '#8075F5',
  glacier: '#43C9EF',
  orchid: '#E87FC2',
  jade: '#45D4A4',
  amber: '#F4B86A',
  crimson: '#F85A79',
  pearl: '#F4F6FF',
  muted: '#8A94B2'
};

export class AuraChartManager {
  constructor() {
    this.instances = new Map(); // id -> { chart, ro, el }
    this._pendingMounts = [];
  }

  getPerfProfile() {
    return document.body?.dataset?.perf || 'balanced';
  }

  shouldAnimate() {
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (document.body?.dataset?.motion === 'minimal') return false;
    return this.getPerfProfile() !== 'eco';
  }

  mount(id, el, option) {
    if (!el || typeof window.echarts === 'undefined') return null;

    if (!el.isConnected) {
      // Queue until detached transition buffer is swapped into the live visible stage
      this._pendingMounts = this._pendingMounts.filter(m => m.id !== id);
      this._pendingMounts.push({ id, el, option });
      return null;
    }

    const animEnabled = this.shouldAnimate();
    const existing = this.instances.get(id);
    if (existing && existing.el === el && !existing.chart.isDisposed()) {
      // Incremental Data Motion update — preserves ECharts instance, tooltip, and smooth transitions
      existing.chart.setOption({
        ...option,
        animation: animEnabled,
        animationDurationUpdate: animEnabled ? 420 : 0,
        animationEasingUpdate: 'cubicOut'
      }, { notMerge: false, lazyUpdate: true });
      return existing.chart;
    }

    if (existing) this.dispose(id);

    const isIpadTurbo = document.body?.dataset?.ipadTurbo === 'true';
    const dpr = isIpadTurbo ? 1 : Math.min(window.devicePixelRatio || 1, this.getPerfProfile() === 'high' ? 2 : 1.5);
    const chart = window.echarts.init(el, null, {
      renderer: 'canvas',
      devicePixelRatio: dpr
    });

    const animDur = !animEnabled ? 0 : (isIpadTurbo ? 180 : 420);
    chart.setOption({
      animation: animEnabled,
      animationDuration: animDur,
      animationEasing: 'cubicOut',
      animationDurationUpdate: animEnabled ? (isIpadTurbo ? 160 : 360) : 0,
      animationEasingUpdate: 'cubicOut',
      ...option
    });

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!chart.isDisposed()) chart.resize();
      });
      ro.observe(el);
    }

    this.instances.set(id, { chart, ro, el });
    return chart;
  }

  dispose(id) {
    const entry = this.instances.get(id);
    if (!entry) return;
    try { if (entry.ro) entry.ro.disconnect(); } catch {}
    try { if (entry.chart && !entry.chart.isDisposed()) entry.chart.dispose(); } catch {}
    this.instances.delete(id);
  }

  disposeAll() {
    this._pendingMounts = [];
    for (const id of Array.from(this.instances.keys())) {
      this.dispose(id);
    }
  }

  flushPendingMounts() {
    const queue = this._pendingMounts.splice(0);
    for (const { id, el, option } of queue) {
      if (el && el.isConnected) {
        this.mount(id, el, option);
      }
    }
  }

  resizeAll() {
    for (const { chart } of this.instances.values()) {
      try { if (chart && !chart.isDisposed()) chart.resize(); } catch {}
    }
  }

  count() {
    return this.instances.size;
  }

  /**
   * Apple Fitness-inspired concentric 3-ring dial (Hosts, Apps, Health)
   */
  buildFitnessRingsOption(rings = []) {
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(17, 22, 38, 0.96)',
        borderColor: 'rgba(244, 246, 255, 0.14)',
        textStyle: { color: PALETTE.pearl, fontSize: 12, fontFamily: 'Plus Jakarta Sans, sans-serif' },
        formatter: (p) => `<strong>${p.name}</strong>: ${p.value}%`
      },
      polar: { radius: ['32%', '94%'] },
      angleAxis: { max: 100, startAngle: 90, show: false },
      radiusAxis: {
        type: 'category',
        data: rings.map(r => r.label),
        show: false
      },
      series: [{
        id: 'fitness-rings',
        type: 'bar',
        coordinateSystem: 'polar',
        roundCap: true,
        barWidth: 9,
        barCategoryGap: '30%',
        showBackground: true,
        backgroundStyle: { color: 'rgba(244, 246, 255, 0.08)' },
        data: rings.map(r => ({
          value: Math.max(0, Math.min(100, Number(r.value) || 0)),
          itemStyle: { color: r.color }
        }))
      }]
    };
  }

  /**
   * Luminous single radial gauge with semantic threshold color transitions & smooth value interpolation
   */
  buildRadialGaugeOption({ value, max = 100, color = PALETTE.glacier, unit = '%', label = '', warnAt = null, critAt = null }) {
    const isNum = value !== null && value !== undefined && Number.isFinite(Number(value));
    const displayVal = isNum ? Number(value) : 0;
    let activeColor = color;
    if (isNum) {
      if (critAt != null && displayVal >= critAt) activeColor = PALETTE.crimson;
      else if (warnAt != null && displayVal >= warnAt) activeColor = PALETTE.amber;
    }
    return {
      series: [{
        id: `gauge-${label || 'val'}`,
        type: 'gauge',
        startAngle: 90,
        endAngle: -270,
        min: 0,
        max,
        radius: '90%',
        pointer: { show: false },
        progress: {
          show: isNum,
          overlap: false,
          roundCap: true,
          clip: false,
          itemStyle: { color: activeColor }
        },
        axisLine: { lineStyle: { width: 9, color: [[1, 'rgba(244, 246, 255, 0.08)']] } },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        data: [{ value: displayVal, name: label }],
        title: {
          show: Boolean(label),
          offsetCenter: [0, '36%'],
          color: PALETTE.muted,
          fontSize: 11,
          fontWeight: 600,
          fontFamily: 'Plus Jakarta Sans, sans-serif'
        },
        detail: {
          valueAnimation: isNum && this.shouldAnimate(),
          fontSize: 21,
          fontWeight: 700,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          color: PALETTE.pearl,
          offsetCenter: [0, label ? '-8%' : '4%'],
          formatter: (v) => (isNum ? `${Math.round(Number(v) * 10) / 10}${unit}` : 'N/D')
        }
      }]
    };
  }

  /**
   * Interactive Multi-Series Smooth Area Chart with Touch Crosshair Tooltip & Series Highlighting
   */
  buildAreaSeriesOption({ labels = [], series = [], ySuffix = '%' }) {
    return {
      grid: { left: 40, right: 14, top: 20, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(17, 22, 38, 0.96)',
        borderColor: 'rgba(244, 246, 255, 0.14)',
        textStyle: { color: PALETTE.pearl, fontSize: 12, fontFamily: 'Plus Jakarta Sans, sans-serif' },
        axisPointer: {
          type: 'line',
          lineStyle: { color: 'rgba(67, 201, 239, 0.35)', width: 1.5, type: 'dashed' }
        }
      },
      xAxis: {
        type: 'category',
        boundaryGap: labels.length <= 1,
        data: labels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#6E7899', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }
      },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        splitLine: { lineStyle: { color: 'rgba(244, 246, 255, 0.055)' } },
        axisLabel: { color: '#6E7899', fontSize: 11, formatter: `{value}${ySuffix}`, fontFamily: 'JetBrains Mono, monospace' }
      },
      series: series.map(s => ({
        id: s.id || s.name,
        name: s.name,
        type: 'line',
        smooth: 0.42,
        showSymbol: labels.length <= 2,
        symbolSize: 6,
        emphasis: { focus: 'series', lineStyle: { width: 3.2 } },
        data: s.data,
        lineStyle: { width: 2.4, color: s.color },
        itemStyle: { color: s.color },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${s.color}4A` },
            { offset: 1, color: `${s.color}00` }
          ])
        }
      }))
    };
  }
}

export { PALETTE };
