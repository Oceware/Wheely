/* =========================================================
   themes.js – colour schemes for the wheel and the interface

   Each scheme is a named set of segment colours. The interface
   accent colours (buttons, active tab, pointer dot…) are derived
   automatically from the selected scheme, darkened until they are
   readable on white, so every scheme – including the user's own
   custom one – produces a coherent, accessible design.
   ========================================================= */
(function (global) {
  'use strict';

  /** Built-in schemes. The first one is the default. */
  const SCHEMES = [
    { id: 'pastel',   name: 'Soft Pastel',    group: 'Pastel', accent: '#B39DEB',
      colors: ['#F8B4C4', '#FBD1A2', '#FDF0A6', '#BDE7C1', '#A9D8F0', '#C9B8F0', '#F6C6E6', '#B5E3DC'] },
    { id: 'sorbet',   name: 'Sorbet',         group: 'Pastel', accent: '#FF8A94',
      colors: ['#FF9AA2', '#FFB7B2', '#FFDAC1', '#E2F0CB', '#B5EAD7', '#C7CEEA', '#F3C4FB', '#FFE5A5'] },
    { id: 'ocean',    name: 'Ocean Mist',     group: 'Pastel', accent: '#7FB2F0',
      colors: ['#A8DADC', '#BEE3F8', '#C3D0F5', '#B8E0D2', '#D6EADF', '#9AD1D4', '#CDE7F0', '#AFCBFF'] },
    { id: 'garden',   name: 'Spring Garden',  group: 'Pastel', accent: '#7CC4A0',
      colors: ['#C9E4C5', '#F7D6E0', '#FFF3B0', '#B9E5E8', '#E4C1F9', '#D0F4DE', '#FCE1A8', '#A9DEF9'] },
    { id: 'lavender', name: 'Lavender Dusk',  group: 'Pastel', accent: '#B9A6D3',
      colors: ['#E0BBE4', '#B9A6D3', '#D9A5C8', '#FEC8D8', '#FFDFD3', '#C3B1E1', '#AFA3DB', '#F4D1E8'] },
    { id: 'terra',    name: 'Peach & Sage',   group: 'Pastel', accent: '#E3A07A',
      colors: ['#F4C7AB', '#E8D5B7', '#B7C9A8', '#D8E2DC', '#FFCAD4', '#F3D2C1', '#C9D6B8', '#EAC4A8'] },
    { id: 'retro',    name: 'Retro',          group: 'Bold', accent: '#2A9D8F',
      colors: ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51', '#8AB17D'] },
    { id: 'vivid',    name: 'Vivid',          group: 'Bold', accent: '#6366F1',
      colors: ['#6366F1', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444',
               '#8B5CF6', '#14B8A6', '#F97316', '#84CC16', '#06B6D4', '#E11D48'] },
  ];

  const DEFAULT_ID = 'pastel';
  const CUSTOM_ID = 'custom';
  const MIN_CUSTOM = 2;
  const MAX_CUSTOM = 12;

  /* ---------------- Colour maths ---------------- */

  const isHex = (s) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const hue = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
  }

  /** WCAG relative luminance. */
  function luminance(hex) {
    return hexToRgb(hex)
      .map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** Dark or white text, whichever reads better on `bg`. */
  function textOn(bg) {
    return contrast(bg, '#2B2540') >= contrast(bg, '#FFFFFF') ? '#2B2540' : '#FFFFFF';
  }

  /** Darkens a colour (keeping its hue) until it has `ratio` contrast with white. */
  function readableOnWhite(hex, ratio = 4.5) {
    let [h, s, l] = rgbToHsl(...hexToRgb(hex));
    s = Math.min(0.72, Math.max(s, 0.35));     // keep some colour, but never harsh
    let out = rgbToHex(...hslToRgb(h, s, l));
    while (contrast(out, '#FFFFFF') < ratio && l > 0.05) {
      l -= 0.02;
      out = rgbToHex(...hslToRgb(h, s, l));
    }
    return out;
  }

  /** Mixes a colour with white (amount 0..1 of white). */
  function tint(hex, amount) {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  }

  /**
   * Base colour for the accent when a scheme doesn't name one (custom
   * schemes): the most saturated colour, avoiding yellows and
   * yellow-greens, which turn muddy once darkened for readability.
   */
  function accentBase(colors) {
    const hue = (c) => rgbToHsl(...hexToRgb(c))[0] * 360;
    const sat = (c) => rgbToHsl(...hexToRgb(c))[1];
    const good = colors.filter((c) => { const h = hue(c); return h < 40 || h > 150; });
    return (good.length ? good : colors).slice().sort((a, b) => sat(b) - sat(a))[0];
  }

  /**
   * Interface colours for a palette (`preferred` = the scheme's own accent base):
   *   accent / accent2 : readable on white (buttons, links, pointer)
   *   accentSoft       : very light tint for backgrounds and highlights
   *   blobs            : three tints for the page background
   */
  function uiColors(colors, preferred) {
    const base = isHex(preferred) ? preferred : accentBase(colors);
    const accent = readableOnWhite(base, 4.5);
    // Second accent: an analogous hue (+35°) for soft gradients (winner name)
    const [h, s, l] = rgbToHsl(...hexToRgb(accent));
    // (rotated the other way if that would land on muddy yellow-greens)
    let h2 = (h + 35 / 360) % 1;
    if (h2 * 360 > 40 && h2 * 360 < 150) h2 = (h - 35 / 360 + 1) % 1;
    const accent2 = readableOnWhite(rgbToHex(...hslToRgb(h2, s, l)), 3.2);
    return {
      accent,
      accent2,
      accentSoft: tint(base, 0.82),
      blobs: [tint(colors[0], 0.35), tint(colors[Math.floor(colors.length / 2)], 0.35), tint(colors[colors.length - 1], 0.45)],
    };
  }

  /* ---------------- Public API ---------------- */

  function get(id, customColors) {
    if (id === CUSTOM_ID) {
      const colors = sanitizeCustom(customColors);
      return { id: CUSTOM_ID, name: 'My colors', group: 'Custom', colors };
    }
    return SCHEMES.find((s) => s.id === id) || SCHEMES[0];
  }

  function sanitizeCustom(colors) {
    const list = Array.isArray(colors) ? colors.filter(isHex).map((c) => c.toUpperCase()).slice(0, MAX_CUSTOM) : [];
    return list.length >= MIN_CUSTOM ? list : SCHEMES[0].colors.slice();
  }

  /**
   * Colour for every segment. Cycles through the palette and makes
   * sure the last segment never has the same colour as the first
   * one, since they touch on the wheel.
   */
  function segmentColors(palette, n) {
    const k = palette.length;
    const out = [];
    for (let i = 0; i < n; i++) out.push(palette[i % k]);
    if (n > 1 && k >= 3 && out[n - 1] === out[0]) {
      out[n - 1] = palette.find((c) => c !== out[0] && c !== out[n - 2]) || out[n - 1];
    }
    return out;
  }

  global.Themes = {
    SCHEMES, DEFAULT_ID, CUSTOM_ID, MIN_CUSTOM, MAX_CUSTOM,
    get, isValidId: (id) => id === CUSTOM_ID || SCHEMES.some((s) => s.id === id),
    sanitizeCustom, segmentColors, uiColors, textOn, isHex,
  };
})(window);
