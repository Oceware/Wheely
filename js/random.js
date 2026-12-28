/* =========================================================
   random.js – unbiased random numbers
   Uses the Web Crypto API (crypto.getRandomValues), which is
   available on every modern browser served over HTTPS
   (GitHub Pages is always HTTPS). Falls back to Math.random
   only if Web Crypto is missing.
   ========================================================= */
(function (global) {
  'use strict';

  const hasCrypto = !!(global.crypto && typeof global.crypto.getRandomValues === 'function');
  const buf = new Uint32Array(1);
  const RANGE = 0x100000000; // 2^32

  /** Returns a random 32-bit unsigned integer. */
  function uint32() {
    if (hasCrypto) {
      global.crypto.getRandomValues(buf);
      return buf[0];
    }
    return Math.floor(Math.random() * RANGE);
  }

  /** Random float in [0, 1). */
  function float() {
    return uint32() / RANGE;
  }

  /**
   * Uniform random integer in [0, n).
   * Rejection sampling removes modulo bias, so every name has
   * exactly the same probability of being picked.
   */
  function int(n) {
    if (!Number.isInteger(n) || n <= 0) throw new RangeError('n must be a positive integer');
    const limit = RANGE - (RANGE % n);
    let x;
    do { x = uint32(); } while (x >= limit);
    return x % n;
  }

  /** Fisher–Yates shuffle (returns a new array). */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  global.SecureRandom = { int, float, shuffle, isCryptographic: hasCrypto };
})(window);
