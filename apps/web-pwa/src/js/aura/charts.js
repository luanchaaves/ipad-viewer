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
  }

  getPerfProfile() {
    return document.body?.dataset?.perf || 'balanced';
  }

  shouldAnimate() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return this.getPerfProfile() !== 'eco';
  }

  mount(id, el, option) {
    if (!el || typeof window.echarts === 'undefined') return null;

    const existing = this.instances.get(id);
    if (existing && existing.el === el && !existing.chart.isDisposed()) {
      // Incremental update without destroying or restarting initial mount animations
      existing.chart.setOption({ ...option, animation: this.shouldAnimate(), animationDurationUpdate: 320 }, { notMerge: false });
      return existing.chart;
    }

    if (existing) this.dispose(id);

    const chart = window.echarts.init(el, null, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, this.getPerfProfile() === 'high' ? 2 : 1.5)
    });

    const animEnabled = this.shouldAnimate();
    chart.setOption({
      animation: animEnabled,
      animationDuration: animEnabled ? 480 : 0,
      animationEasing: 'cubicOut',
      animationDurationUpdate: animEnabled ? 300 : 0,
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
    for (const id of Array.from(this.instances.keys())) {
      this.dispose(id);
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
   * Luminous single radial gauge (GPU Temp, CPU, RAM, Health)
   */
  buildRadialGaugeOption({ value, max = 100, color = PALETTE.glacier, unit = '%', label = '' }) {
    const isNum = value !== null && value !== undefined && Number.isFinite(Number(value));
    const displayVal = isNum ? Number(value) : 0;
    return {
      series: [{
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
          itemStyle: { color }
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
          valueAnimation: false,
          fontSize: 21,
          fontWeight: 700,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          color: PALETTE.pearl,
          offsetCenter: [0, label ? '-8%' : '4%'],
          formatter: () => (isNum ? `${Math.round(displayVal * 10) / 10}${unit}` : 'N/D')
        }
      }]
    };
  }

  /**
   * Interactive Multi-Series Smooth Area Chart with Touch Crosshair Tooltip
   */
  buildAreaSeriesOption({ labels = [], series = [], ySuffix = '%' }) {
    return {
      grid: { left: 38, right: 14, top: 18, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(17, 22, 38, 0.96)',
        borderColor: 'rgba(244, 246, 255, 0.14)',
        textStyle: { color: PALETTE.pearl, fontSize: 12, fontFamily: 'Plus Jakarta Sans, sans-serif' },
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(244, 246, 255, 0.22)', width: 1 } }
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
        name: s.name,
        type: 'line',
        smooth: 0.42,
        showSymbol: labels.length <= 2,
        symbolSize: 6,
        data: s.data,
        lineStyle: { width: 2.4, color: s.color },
        itemStyle: { color: s.color },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${s.color}48` },
            { offset: 1, color: `${s.color}00` }
          ])
        }
      }))
    };
  }
}

export { PALETTE };
