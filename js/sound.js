/* =========================================================
   sound.js – tiny synthesized sounds (no audio files needed)
   Built with the Web Audio API. The AudioContext is created
   lazily on the first user gesture, as browsers require.
   ========================================================= */
(function (global) {
  'use strict';

  let ctx = null;
  let enabled = true;
  let lastTick = 0;

  function getCtx() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /** Plays one short tone. */
  function tone(freq, start, duration, type, volume) {
    const c = getCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime + start);
    gain.gain.setValueAtTime(0.0001, c.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(volume, c.currentTime + start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + duration);
    osc.connect(gain).connect(c.destination);
    osc.start(c.currentTime + start);
    osc.stop(c.currentTime + start + duration + 0.02);
  }

  global.Sound = {
    /** Call from a click handler so audio is allowed later. */
    unlock() { if (enabled) getCtx(); },
    setEnabled(v) { enabled = !!v; },
    isEnabled() { return enabled; },

    /** "Click" when the pointer passes a segment border (throttled). */
    tick() {
      if (!enabled) return;
      const now = performance.now();
      if (now - lastTick < 30) return;
      lastTick = now;
      tone(1500, 0, 0.035, 'triangle', 0.08);
    },

    /** Short fanfare for the winner. */
    win() {
      if (!enabled) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14));
      tone(1046.5, 0.36, 0.5, 'sine', 0.12);
    },
  };
})(window);
