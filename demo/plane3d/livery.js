// livery.js - the paint ("livery") contract shared with the sport plane in a sister project, so both airplanes can
// wear the same skins. Pure data and math: no three.js, no DOM (drawPaint draws onto a 2D context you hand it).
//
//   livery  = { registration, pattern, colors }
//   colors  = { base, primary, accent }      0xRRGGBB numbers
//   pattern = 'stripes' | 'swoosh' | 'two-tone' | 'ribbon' | 'chevron'
//   registration: a made-up 5-character mark, default NAVIO (a nod to the AvioWeave family). It can't be a real US
//   registration: a US mark needs a digit 1-9 right after the N.
//
// Fuselage paint is ONE side-view texture, 1024 x 256: u = 0 just behind the spinner to 1 at the tail end (along the
// length), v = 0 at the keel to 1 at the top of the LOCAL cross-section at that length station. Canvas x = u * 1024,
// canvas y = (1 - v) * 256 (the top of the canvas is the top of the body; the nose is on the left).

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

/** Fill in anything missing or unknown with the default (stripes, red and navy, NAVIO). */
export function normLivery({ registration, pattern, colors } = {}) {
  const c = { ...DEFAULT_LIVERY.colors, ...(colors || {}) };
  delete c.name;
  const reg = typeof registration === 'string' && /^[A-Z0-9]{1,6}$/i.test(registration) ? registration.toUpperCase() : DEFAULT_REGISTRATION;
  return { registration: reg, pattern: LIVERY_PATTERNS.includes(pattern) ? pattern : DEFAULT_LIVERY.pattern, colors: { base: c.base, primary: c.primary, accent: c.accent } };
}

/** Relative brightness 0..1 of a 0xRRGGBB color (Rec. 709 weights, as the sister project uses). */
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
