/**
 * Zero-dependency, memory-safe Canvas 2D chart renderer.
 * Designed specifically for iPadOS 16 WebKit 24/7 Kiosk mode.
 * Fixes memory leaks by maintaining a bounded Float32Array ring buffer.
 */
export class MemorySafeChart {
  constructor(canvasElement, options = {}) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d', { alpha: true });
    this.maxPoints = options.maxPoints || 60;
    this.color = options.color || '#00f0ff';
    this.fillColor = options.fillColor || 'rgba(0, 240, 255, 0.1)';
    this.label = options.label || '';
    this.minY = options.minY !== undefined ? options.minY : 0;
    this.maxY = options.maxY !== undefined ? options.maxY : 100;
    this.fixedRange = options.minY !== undefined && options.maxY !== undefined;
    
    // Fixed pre-allocated Float32Array buffer
    this.buffer = new Float32Array(this.maxPoints);
    this.length = 0;
    
    this.resize();
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => this.resize());
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // limit to 2x for iPad A9 GPU memory saving
    this.width = rect.width || this.canvas.parentElement?.clientWidth || 300;
    this.height = rect.height || this.canvas.parentElement?.clientHeight || 120;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  push(value) {
    if (this.length < this.maxPoints) {
      this.buffer[this.length++] = value;
    } else {
      // Shift left in-place (no array reallocation)
      this.buffer.copyWithin(0, 1);
      this.buffer[this.maxPoints - 1] = value;
    }
    this.render();
  }

  setData(dataArray) {
    const slice = dataArray.slice(-this.maxPoints);
    this.length = slice.length;
    for (let i = 0; i < slice.length; i++) {
      this.buffer[i] = slice[i];
    }
    this.render();
  }

  render() {
    const { ctx, width, height, buffer, length, color, fillColor } = this;
    if (!ctx || width === 0 || height === 0) return;

    ctx.clearRect(0, 0, width, height);

    if (length < 2) return;

    // Calculate dynamic range if not fixed
    let min = this.minY;
    let max = this.maxY;
    if (!this.fixedRange) {
      min = buffer[0];
      max = buffer[0];
      for (let i = 1; i < length; i++) {
        if (buffer[i] < min) min = buffer[i];
        if (buffer[i] > max) max = buffer[i];
      }
      if (min === max) { min -= 1; max += 1; }
    }

    const range = max - min || 1;
    const padding = 6;
    const chartHeight = height - padding * 2;
    const stepX = (width - padding * 2) / (this.maxPoints - 1);

    // Subtle Grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, padding);
    ctx.lineTo(width - padding, padding);
    ctx.moveTo(padding, height / 2);
    ctx.lineTo(width - padding, height / 2);
    ctx.moveTo(padding, height - padding);
    ctx.lineTo(width - padding, height - padding);
    ctx.stroke();

    // Data path
    ctx.beginPath();
    for (let i = 0; i < length; i++) {
      const val = buffer[i];
      const x = padding + i * stepX;
      const normalized = (val - min) / range;
      const y = height - padding - (normalized * chartHeight);

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }

    // Stroke line
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Fill underneath
    const lastX = padding + (length - 1) * stepX;
    ctx.lineTo(lastX, height - padding);
    ctx.lineTo(padding, height - padding);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();

    // Current value dot
    const currentVal = buffer[length - 1];
    const currentNorm = (currentVal - min) / range;
    const currentY = height - padding - (currentNorm * chartHeight);
    
    ctx.beginPath();
    ctx.arc(lastX, currentY, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
