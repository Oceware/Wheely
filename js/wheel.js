/* =========================================================
   wheel.js – draws the wheel on a <canvas> and animates spins

   Geometry
   --------
   - The wheel is rotated by `rotation` radians (clockwise,
     canvas convention). Segment i covers the wheel-local angles
     [i * seg, (i + 1) * seg] where seg = 2π / n.
   - The pointer is fixed at the top of the wheel, i.e. at the
     screen angle POINTER = -π/2.
   - The segment under the pointer is therefore
       floor( mod(POINTER - rotation, 2π) / seg )
     This single formula (indexAt) is used both to choose the
     final angle and to report the winner, which guarantees the
     announced winner is exactly the segment under the pointer.
   ========================================================= */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const POINTER = -Math.PI / 2;

  /** Positive modulo. */
  const mod = (a, m) => ((a % m) + m) % m;

  /** Ease-out quartic: fast start, long smooth slowdown. */
  const easeOut = (t) => 1 - Math.pow(1 - t, 4);

  /** Picks black or white text depending on the segment colour. */
  function textColorFor(hex) {
    const c = hex.replace('#', '');
    const r = parseInt(c.substr(0, 2), 16) / 255;
    const g = parseInt(c.substr(2, 2), 16) / 255;
    const b = parseInt(c.substr(4, 2), 16) / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.6 ? '#1f2937' : '#ffffff';
  }

  class Wheel {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{onTick?: Function}} options  onTick is called each time
     *        a new segment passes under the pointer.
     */
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.segments = [];          // [{ label, color }]
      this.rotation = 0;
      this.spinning = false;
      this.highlight = -1;         // index to emphasise after a spin
      this.emptyMessage = 'Add names to get started';
      this.onTick = options.onTick || null;
      this.size = 0;

      // Redraw crisply whenever the canvas changes size (responsive layout)
      if ('ResizeObserver' in global) {
        new ResizeObserver(() => this.resize()).observe(canvas);
      } else {
        global.addEventListener('resize', () => this.resize());
      }
      this.resize();
    }

    /** Matches the canvas bitmap to its CSS size × devicePixelRatio. */
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const css = Math.max(1, Math.round(Math.min(rect.width, rect.height)));
      const dpr = global.devicePixelRatio || 1;
      if (css === this.size && this.canvas.width === Math.round(css * dpr)) return;
      this.size = css;
      this.canvas.width = Math.round(css * dpr);
      this.canvas.height = Math.round(css * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.draw();
    }

    setSegments(segments) {
      this.segments = segments;
      this.highlight = -1;
      this.draw();
    }

    setHighlight(index) {
      this.highlight = index;
      this.draw();
    }

    /** Index of the segment currently under the pointer (or -1). */
    indexAt(rotation = this.rotation) {
      const n = this.segments.length;
      if (!n) return -1;
      const seg = TAU / n;
      const local = mod(POINTER - rotation, TAU);
      return Math.min(n - 1, Math.floor(local / seg));
    }

    /* ---------------- Drawing ---------------- */

    draw() {
      const ctx = this.ctx;
      const size = this.size;
      if (!size) return;
      const cx = size / 2, cy = size / 2;
      const rim = Math.max(6, size * 0.022);
      const radius = size / 2 - rim - 2;
      ctx.clearRect(0, 0, size, size);

      // Outer rim
      ctx.beginPath();
      ctx.arc(cx, cy, size / 2 - 1, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      const n = this.segments.length;
      if (!n) {
        this._drawEmpty(cx, cy, radius);
        return;
      }

      const seg = TAU / n;
      const hubR = size * 0.11;

      // Font size: limited by the radius and by the segment thickness
      const textR = radius * 0.62;
      let fontSize = Math.min(radius * 0.085, 2 * textR * Math.sin(Math.min(seg, Math.PI) / 2) * 0.62);
      fontSize = Math.max(0, Math.min(fontSize, 30));
      const showText = fontSize >= 7;
      const maxTextWidth = radius - hubR - radius * 0.12;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.rotation);

      for (let i = 0; i < n; i++) {
        const { label, color } = this.segments[i];
        const start = i * seg;
        const dimmed = this.highlight >= 0 && this.highlight !== i;

        // Segment
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, start, start + seg);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        if (n > 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = Math.max(1, size * 0.003);
          ctx.stroke();
        }
        if (dimmed) {
          ctx.fillStyle = 'rgba(10,12,30,0.55)';
          ctx.fill();
        }

        // Label, written along the radius, right-aligned near the rim
        if (showText) {
          ctx.save();
          ctx.rotate(start + seg / 2);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${fontSize}px Inter, "Segoe UI", system-ui, sans-serif`;
          ctx.fillStyle = dimmed ? 'rgba(255,255,255,0.45)' : textColorFor(color);
          ctx.fillText(this._fit(label, maxTextWidth), radius - radius * 0.07, 0);
          ctx.restore();
        }
      }
      ctx.restore();

      // Highlight ring around the winning segment
      if (this.highlight >= 0 && this.highlight < n) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.rotation);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, this.highlight * seg, (this.highlight + 1) * seg);
        ctx.closePath();
        ctx.lineWidth = Math.max(3, size * 0.008);
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.restore();
      }

      // Small studs on the rim (purely decorative)
      const studs = Math.min(36, Math.max(12, n));
      ctx.fillStyle = 'rgba(17,24,39,0.18)';
      for (let i = 0; i < studs; i++) {
        const a = this.rotation + (i / studs) * TAU;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * (radius + rim / 2), cy + Math.sin(a) * (radius + rim / 2), rim * 0.22, 0, TAU);
        ctx.fill();
      }
    }

    _drawEmpty(cx, cy, radius) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TAU);
      const g = ctx.createLinearGradient(0, 0, this.size, this.size);
      g.addColorStop(0, '#2a2f55');
      g.addColorStop(1, '#3b2a5a');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fs = Math.max(12, radius * 0.07);
      ctx.font = `600 ${fs}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(this.emptyMessage, cx, cy + radius * 0.42, radius * 1.4);
    }

    /** Shortens a label with "…" so it fits inside the segment. */
    _fit(text, maxWidth) {
      const ctx = this.ctx;
      if (ctx.measureText(text).width <= maxWidth) return text;
      let lo = 0, hi = text.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) lo = mid; else hi = mid - 1;
      }
      return text.slice(0, lo).trimEnd() + '…';
    }

    /* ---------------- Spinning ---------------- */

    /**
     * Spins the wheel so that segment `targetIndex` ends under the
     * pointer. The target itself is chosen randomly by the caller.
     * The landing point inside the segment is also random (never on
     * a border), and the number of full turns varies, so every spin
     * looks different.
     *
     * @returns {Promise<number>} the index actually under the pointer
     *          once the wheel has stopped (always === targetIndex).
     */
    spinTo(targetIndex, durationMs) {
      const n = this.segments.length;
      if (!n || this.spinning) return Promise.resolve(-1);

      const seg = TAU / n;
      // Land somewhere between 15% and 85% of the segment width
      const offset = (0.15 + SecureRandom.float() * 0.7) * seg;
      const desired = POINTER - (targetIndex * seg + offset);
      const delta = mod(desired - this.rotation, TAU);
      const turns = Math.max(3, Math.round(durationMs / 1000)) + SecureRandom.int(3);

      const from = this.rotation;
      const to = from + turns * TAU + delta;
      const t0 = performance.now();

      this.spinning = true;
      this.highlight = -1;
      let lastIndex = this.indexAt();

      return new Promise((resolve) => {
        const frame = (now) => {
          const t = Math.min(1, (now - t0) / durationMs);
          this.rotation = from + (to - from) * easeOut(t);
          this.draw();

          const idx = this.indexAt();
          if (idx !== lastIndex) {
            lastIndex = idx;
            if (this.onTick) this.onTick(idx);
          }

          if (t < 1) {
            requestAnimationFrame(frame);
          } else {
            // Snap exactly to the final angle and normalise it
            this.rotation = mod(to, TAU);
            this.spinning = false;
            this.draw();
            resolve(this.indexAt());
          }
        };
        requestAnimationFrame(frame);
      });
    }
  }

  global.Wheel = Wheel;
})(window);
