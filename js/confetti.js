/* =========================================================
   confetti.js – lightweight confetti burst on a full-screen
   canvas. No library: a simple particle system with gravity,
   drag and rotation, stopped automatically when done.
   ========================================================= */
(function (global) {
  'use strict';

  const DEFAULT_COLORS = ['#6366F1', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#FDE68A', '#A78BFA'];

  function Confetti(canvas) {
    this.colors = DEFAULT_COLORS;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.running = false;
    this._frame = this._frame.bind(this);
  }

  /** Confetti uses the colours of the current wheel scheme. */
  Confetti.prototype.setColors = function (colors) {
    if (Array.isArray(colors) && colors.length) this.colors = colors.slice();
  };

  Confetti.prototype._resize = function () {
    const dpr = global.devicePixelRatio || 1;
    this.canvas.width = Math.round(global.innerWidth * dpr);
    this.canvas.height = Math.round(global.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /** Launches a burst from two lower corners plus the centre. */
  Confetti.prototype.burst = function () {
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this._resize();
    const w = global.innerWidth, h = global.innerHeight;
    const rnd = Math.random; // visual only, no need for crypto here
    const count = Math.min(220, Math.round(w / 5));
    const sources = [
      { x: 0, y: h * 0.75, angle: -Math.PI / 3 },
      { x: w, y: h * 0.75, angle: -2 * Math.PI / 3 },
      { x: w / 2, y: h * 0.45, angle: -Math.PI / 2, spread: Math.PI },
    ];
    for (let i = 0; i < count; i++) {
      const s = sources[i % sources.length];
      const spread = s.spread || 0.9;
      const a = s.angle + (rnd() - 0.5) * spread;
      const speed = (s.spread ? 6 : 11) + rnd() * 9;
      this.particles.push({
        x: s.x, y: s.y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        size: 6 + rnd() * 7,
        color: this.colors[(rnd() * this.colors.length) | 0],
        rot: rnd() * Math.PI, vr: (rnd() - 0.5) * 0.35,
        shape: rnd() < 0.3 ? 'circle' : 'rect',
        life: 0, maxLife: 140 + rnd() * 80,
      });
    }
    if (!this.running) {
      this.running = true;
      requestAnimationFrame(this._frame);
    }
  };

  Confetti.prototype._frame = function () {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const h = global.innerHeight;

    this.particles = this.particles.filter((p) => p.life < p.maxLife && p.y < h + 40);
    for (const p of this.particles) {
      p.life++;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.28; // drag + gravity
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      const fade = Math.min(1, (p.maxLife - p.life) / 30);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // scaleY with cos(rot) gives a nice "flipping paper" effect
        ctx.scale(1, Math.cos(p.rot * 2));
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      ctx.restore();
    }

    if (this.particles.length) {
      requestAnimationFrame(this._frame);
    } else {
      this.running = false;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  };

  global.Confetti = Confetti;
})(window);
