// paint.js - Skein's paint declaration for the shared paint system (src/common/paint.js) and the envelope patterns.
// The envelope is painted gore by gore: a pattern says which color each gore takes at a height v (0 at the crown's
// top .. 1 at the mouth). Pure data and math, node tested.
import { PALETTES } from '../../common/paint.js';

export const DEFAULT_GORES = 16;
export const ENVELOPE_PATTERNS = ['avioweave', 'stripes', 'panels', 'band', 'sunburst', 'spiral'];
export const CROWN_PATTERNS = ['matching', 'plain', 'ring'];

/**
 * The color key of the envelope at gore `g` (0 .. gores-1) across-gore position `x` (0..1) and height `v` (0 crown
 * top .. 1 mouth). second = the crown pattern (the top fifth).
 */
export function envelopePaintAt(pattern, g, x, v, second = 'matching', gores = DEFAULT_GORES) {
  if (v < 0.2 && second !== 'matching') {
    if (second === 'plain') return 'base';
    return v < 0.06 ? 'base' : v < 0.12 ? 'accent' : v < 0.17 ? 'primary' : 'base';   // ring
  }
  switch (pattern) {
    case 'stripes':    // whole gores alternate
      return g % 2 ? 'primary' : 'base';
    case 'panels': {   // alternating panels: gores split into horizontal panels, checkered
      const row = Math.floor(v * 8);
      return (g + row) % 2 ? 'primary' : (row === 4 ? 'accent' : 'base');
    }
    case 'band':       // a plain envelope with a wide band round the equator, accent edges
      return v > 0.42 && v < 0.58 ? 'primary' : (v > 0.39 && v < 0.61) ? 'accent' : 'base';
    case 'sunburst': { // rays from the crown, every other gore, narrowing toward the mouth
      const w = 0.5 * (1 - v * 0.8);
      if (v > 0.86) return 'accent';
      return g % 2 && Math.abs(x - 0.5) < w ? 'primary' : 'base';
    }
    case 'spiral': {   // a band winding once round the envelope from crown to mouth
      const t = ((g + x) / gores + v * 0.9) % 1;
      return t < 0.16 ? 'primary' : t < 0.2 ? 'accent' : 'base';
    }
    default:           // avioweave: base, a stripe-color crown, an accent ring, a stripe-color band near the mouth
      return v < 0.16 ? 'primary' : v < 0.19 ? 'accent' : (v > 0.74 && v < 0.84) ? 'primary' : 'base';
  }
}

export const SKEIN_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', second: 'matching', colors: PALETTES[0] },
  { name: 'rainbow stripes', pattern: 'stripes', second: 'ring', colors: { base: 0xffd23f, primary: 0xd7263d, accent: 0x1b998b } },
  { name: 'harlequin', pattern: 'panels', second: 'plain', colors: { base: 0xf4f1e8, primary: 0x2e294e, accent: 0xf46036 } },
  { name: 'sunrise', pattern: 'sunburst', second: 'matching', colors: { base: 0xffc93c, primary: 0xe8501c, accent: 0x7a1f12 } },
  { name: 'meadow', pattern: 'band', second: 'ring', colors: { base: 0x2f6f4e, primary: 0xf2e8cf, accent: 0xbc4b51 } },
];

export const SKEIN_PAINT = {
  roles: {
    base: ['envelope gores', 'skirt'],
    stripe: ['envelope pattern', 'basket rim padding'],
    accent: ['envelope accents', 'load tapes', 'burner frame padding'],
  },
  patternLabel: 'Envelope',
  patterns: ENVELOPE_PATTERNS,
  second: { label: 'Crown', patterns: CROWN_PATTERNS },
  presets: SKEIN_PRESETS,
  registration: true,   // balloons carry their registration on the envelope
  livery: { format: 'aeroweave-mask', versions: [2], type: 'balloon', surfaces: ['balloon.gore', 'balloon.skirt', 'balloon.basket', 'balloon.crown'], assets: ['gore', 'crown', 'skirt', 'basket'] },
};
