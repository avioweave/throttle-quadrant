// livery.js - Needle's paint ("livery"): which colors go where, the five paint patterns, the six ready-made color
// sets, the registration (tail number) rule and color parsing. Pure data and math: no three.js and no page access
// (drawPaint draws onto a 2D canvas context you hand it; parseColor only asks the page for CSS color names).
//
//   livery  = { registration, pattern, colors }
//   colors  = { base, primary, accent }      0xRRGGBB numbers or CSS colors ('#9c0d12', 'rgb(...)', 'navy')
//             base = the main body color, primary = the main stripe, wingtips, elevator and rudder,
//             accent = the thin second stripe ("trim" in paint talk)
//   pattern = 'stripes' | 'swoosh' | 'two-tone' | 'ribbon' | 'chevron'
//   registration: up to 6 letters and digits that start with N and do NOT have a digit 1-9 second, e.g. NAVIO
//             (the default, a nod to the AvioWeave family). A real United States registration is N followed by a
//             digit 1-9, so a mark like NAVIO or N0WRN can never belong to a real airplane. Anything else falls back
//             to the default: other countries' marks could be real.
//
// Fuselage paint is ONE side-view texture, 1024 x 256: u = 0 just behind the spinner to 1 at the tail end (along the
// length), v = 0 at the keel to 1 at the top of the LOCAL cross-section at that length station. Canvas x = u * 1024,
// canvas y = (1 - v) * 256 (the top of the canvas is the top of the body; the nose is on the left).
//
// The contract (patterns, palettes, texture layout) is shared with a different airplane model in a sister project,
// so both can wear the same skins.

export const LIVERY_PATTERNS = ['stripes', 'swoosh', 'two-tone', 'ribbon', 'chevron'];
export const LIVERY_PALETTES = [
  { name: 'red and navy', base: 0xf2f2ee, primary: 0x9c0d12, accent: 0x1d2a58 },
  { name: 'blue and gold', base: 0xf4f4ef, primary: 0x1d3c78, accent: 0xc9a227 },
  { name: 'teal and ochre', base: 0xf5f7f4, primary: 0x176b72, accent: 0xd0a446 },
  { name: 'brown and harvest gold', base: 0xf3ead2, primary: 0x6e3a1c, accent: 0xd9a22b },
  { name: 'green and copper', base: 0xeeeae0, primary: 0x2f5c3c, accent: 0xb06a30 },
  { name: 'charcoal and orange', base: 0xf0f0ee, primary: 0x363b42, accent: 0xe0702a },
];
export const DEFAULT_REGISTRATION = 'NAVIO';   // not a real US mark: those need a digit 1-9 right after the N
export const DEFAULT_LIVERY = { registration: DEFAULT_REGISTRATION, pattern: 'stripes', colors: LIVERY_PALETTES[0] };
export const PAINT_W = 1024, PAINT_H = 256;
const FALLBACK_MARKS = 0x1d2a58;

// ------------------------------------------------------------------ registration
/** Upper case, letters and digits only, at most 6 characters. */
export const cleanRegistration = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
/** True for a mark that can't be a real US registration: N, then a character that is not 1-9, 2-6 characters. */
export const isMadeUpRegistration = (text) => typeof text === 'string' && /^N[A-Z0][A-Z0-9]{0,4}$/.test(text);
/** The registration to paint: the cleaned text when it follows the rule above, otherwise the default. */
export function normRegistration(text) {
  const c = cleanRegistration(text);
  return isMadeUpRegistration(c) ? c : DEFAULT_REGISTRATION;
}

// ------------------------------------------------------------------ colors
let probe = null;
/**
 * A color as a 0xRRGGBB number. Takes numbers (0x9c0d12), '#9c0d12', '#c12', '0x9c0d12', '9c0d12', 'rgb(156 13 18)'
 * or 'rgb(156, 13, 18)', and in a browser any CSS color name ('navy'). Returns `fallback` for anything else.
 */
export function parseColor(c, fallback = null) {
  if (typeof c === 'number') return Number.isInteger(c) && c >= 0 && c <= 0xffffff ? c : fallback;
  if (typeof c !== 'string') return fallback;
  const s = c.trim().toLowerCase();
  let m;
  if ((m = /^(?:#|0x)?([0-9a-f]{6})$/.exec(s))) return parseInt(m[1], 16);
  if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s))) return parseInt(m[1] + m[1] + m[2] + m[2] + m[3] + m[3], 16);
  if ((m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/][^)]*)?\)$/.exec(s))) {
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    return r > 255 || g > 255 || b > 255 ? fallback : (r << 16) | (g << 8) | b;
  }
  if (/^[a-z]+$/.test(s) && typeof document !== 'undefined') {   // CSS names: let the browser look it up
    probe ||= document.createElement('canvas').getContext('2d');
    if (!probe) return fallback;
    probe.fillStyle = '#010203'; probe.fillStyle = s;
    const out = probe.fillStyle;
    if (out === '#010203' && s !== 'transparent') return fallback;   // unknown name: the probe color stayed
    return parseColor(out, fallback);
  }
  return fallback;
}

/** Fill in anything missing or unknown with the default (stripes, red and navy, NAVIO). */
export function normLivery({ registration, pattern, colors } = {}) {
  const d = DEFAULT_LIVERY.colors, c = colors || {};
  return {
    registration: normRegistration(registration),
    pattern: LIVERY_PATTERNS.includes(pattern) ? pattern : DEFAULT_LIVERY.pattern,
    colors: { base: parseColor(c.base, d.base), primary: parseColor(c.primary, d.primary), accent: parseColor(c.accent, d.accent) },
  };
}

/** Relative brightness 0..1 of a 0xRRGGBB color (Rec. 709 weights). */
export const luminance = (h) => (0.2126 * ((h >> 16) & 255) + 0.7152 * ((h >> 8) & 255) + 0.0722 * (h & 255)) / 255;

/** Registration color: the darkest livery color that contrasts with the base (luminance difference > 0.45). */
export const marksColor = (colors) => [colors.accent, colors.primary, FALLBACK_MARKS]
  .filter((c) => luminance(colors.base) - luminance(c) > 0.45).sort((a, b) => luminance(a) - luminance(b))[0] ?? FALLBACK_MARKS;

/** Which parts take which color besides the fuselage texture. */
export function partColors(livery) {
  const { pattern, colors } = normLivery(livery);
  return {
    wingtips: colors.primary, elevator: colors.primary, rudder: colors.primary,
    fin: pattern === 'swoosh' ? colors.primary : colors.base,
    spinner: pattern === 'swoosh' || pattern === 'two-tone' ? colors.primary : null,   // null = polished metal
    marks: marksColor(colors),
  };
}

export const hexCss = (h) => '#' + (h >>> 0).toString(16).padStart(6, '0');

/** The bands each pattern paints, as closed outlines in (u, v) paint space plus the color key of each. */
export function patternBands(pattern) {
  const line = (fn, n = 48, u0 = 0, u1 = 1) => Array.from({ length: n + 1 }, (_, i) => { const u = u0 + (u1 - u0) * i / n; return [u, fn(u)]; });
  const band = (lo, hi, key, u0 = 0, u1 = 1) => ({ key, outline: [...line(lo, 48, u0, u1), ...line(hi, 48, u0, u1).reverse()] });
  switch (pattern) {
    case 'swoosh': {   // from a point behind the spinner, sweeping down then up into the fin
      const mid = (u) => 0.55 - 0.32 * Math.sin(Math.PI * Math.min(1, u / 0.75)) + (u > 0.75 ? (u - 0.75) * 1.6 : 0);
      const w = (u) => 0.02 + 0.13 * Math.min(1, (u - 0.04) / 0.35);
      return [band((u) => mid(u) - w(u), (u) => mid(u) + w(u), 'primary', 0.04, 1),
        band((u) => mid(u) - w(u) - 0.07, (u) => mid(u) - w(u) - 0.045, 'accent', 0.1, 1)];
    }
    case 'two-tone':   // lower body primary up to a line under the cabin, with an accent pinstripe
      return [band(() => -0.01, () => 0.42, 'primary'), band(() => 0.45, () => 0.49, 'accent')];
    case 'ribbon': {   // a band that swells and pinches, with a thin accent line through it
      const mid = (u) => 0.5 + 0.06 * u;
      const w = (u) => 0.05 + 0.07 * (0.5 + 0.5 * Math.cos(u * Math.PI * 3));
      return [band((u) => mid(u) - w(u), (u) => mid(u) + w(u), 'primary'), band((u) => mid(u) - 0.012, (u) => mid(u) + 0.012, 'accent')];
    }
    case 'chevron': {  // a cheat line that kinks up to a point at the cabin's rear edge, with an accent line under it
      const tip = 0.5, mid = (u) => (u < tip ? 0.45 + (u / tip) * 0.2 : 0.65 - ((u - tip) / (1 - tip)) * 0.12);
      return [band((u) => mid(u) - 0.06, (u) => mid(u) + 0.06, 'primary'), band((u) => mid(u) - 0.11, (u) => mid(u) - 0.08, 'accent')];
    }
    default:           // stripes: two cheat lines, primary over accent, rising slightly toward the tail
      return [band((u) => 0.5 + 0.1 * u, (u) => 0.6 + 0.1 * u, 'primary'), band((u) => 0.42 + 0.1 * u, (u) => 0.46 + 0.1 * u, 'accent')];
  }
}

/** The paint key ('base' | 'primary' | 'accent') at (u, v), from the same bands the texture is drawn from. */
export function paintAt(pattern, u, v) {
  let key = 'base';
  for (const b of patternBands(pattern)) if (inside(b.outline, u, v)) key = b.key;
  return key;
}
function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}

/** Draw the default fuselage paint for a livery onto a 2D canvas context (PAINT_W x PAINT_H). */
export function drawPaint(g, livery) {
  const { pattern, colors } = normLivery(livery);
  g.fillStyle = hexCss(colors.base); g.fillRect(0, 0, PAINT_W, PAINT_H);
  for (const b of patternBands(pattern)) {
    g.fillStyle = hexCss(colors[b.key]); g.beginPath();
    b.outline.forEach(([u, v], i) => { const x = u * PAINT_W, y = (1 - v) * PAINT_H; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath(); g.fill();
  }
}
