// paint.js - Tatting's paint declaration for the shared paint system (src/common/paint.js) and the sail patterns.
// The sail is painted from one picture: u runs across the span (left tip .. right tip), v around the airfoil (upper
// trailing edge .. leading edge .. lower trailing edge), the same layout as Bobbin's canopy. Pure data, node tested.
import { PALETTES } from '../../common/paint.js';

export const SAIL_PATTERNS = ['avioweave', 'tips', 'chevrons', 'sunburst', 'two-tone', 'goose'];
export const UNDERSIDE_PATTERNS = ['matching', 'plain', 'reversed'];

/**
 * The color key ('base' | 'primary' | 'accent') of the sail at span s (-1 .. 1) and chord fraction x (0 leading
 * edge .. 1 trailing edge), upper or lower surface.
 */
export function sailPaintAt(pattern, s, x, upper = true, underside = 'matching') {
  if (!upper && underside === 'plain') return 'base';
  const d = Math.abs(s);
  let k;
  switch (pattern) {
    case 'tips':        // plain middle, the outer third in the stripe color behind an accent band
      k = d > 0.7 ? 'primary' : d > 0.64 ? 'accent' : 'base'; break;
    case 'chevrons': {  // V shapes pointing at the nose
      const t = (d * 2.2 + x * 1.4) % 1.1;
      k = t < 0.2 ? 'primary' : t < 0.3 ? 'accent' : 'base'; break;
    }
    case 'sunburst': {  // rays fanning out from the keel's trailing edge
      const ang = Math.atan2(s * 2.4, 1.1 - x), ray = Math.floor((ang + Math.PI / 2) / (Math.PI / 13));
      k = d > 0.93 ? 'accent' : ray % 2 ? 'primary' : 'base'; break;
    }
    case 'two-tone':    // the leading half in the stripe color, an accent line between
      k = x < 0.4 ? 'primary' : x < 0.46 ? 'accent' : 'base'; break;
    case 'goose':       // a goose's wing: a pale sail, dark outer primaries along the trailing tips, an accent bar
      k = d > 0.62 && x > 0.35 - (d - 0.62) * 0.6 ? 'primary' : (x > 0.18 && x < 0.26 && d < 0.62) ? 'accent' : 'base'; break;
    default:            // avioweave: a stripe-color leading edge band, an accent line behind it, stripe tips
      k = d > 0.88 ? 'primary' : x < 0.12 ? 'primary' : x < 0.17 ? 'accent' : 'base'; break;
  }
  if (!upper && underside === 'reversed') k = k === 'base' ? 'primary' : k === 'primary' ? 'base' : k;
  return k;
}

export const TATTING_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', second: 'matching', colors: PALETTES[0] },
  // a generic goose-gray scheme for flying with birds (pale sail, dark tips, warm gray bar); no real organization
  { name: 'goose', pattern: 'goose', second: 'matching', colors: { base: 0xe8e4dc, primary: 0x262626, accent: 0x8a7d6e } },
  { name: 'sunrise', pattern: 'sunburst', second: 'matching', colors: { base: 0xffc93c, primary: 0xe8501c, accent: 0x7a1f12 } },
  { name: 'high-vis', pattern: 'tips', second: 'plain', colors: { base: 0xf2f2ee, primary: 0xff6a00, accent: 0x1a1a1a } },
  { name: 'cross-country', pattern: 'chevrons', second: 'reversed', colors: { base: 0xf4f4ef, primary: 0x1d3c78, accent: 0xd62b2b } },
  { name: 'Charcoal & Gold', pattern: 'two-tone', second: 'matching', colors: PALETTES.find((p) => p.name === 'Charcoal & Gold') },
];

export const TATTING_PAINT = {
  roles: {
    base: ['sail', 'helmet', 'nose fairing'],
    stripe: ['sail pattern', 'seat', 'harness and pod'],
    accent: ['sail accents', 'cart frame', 'wheel hubs'],
  },
  patternLabel: 'Sail',
  patterns: SAIL_PATTERNS,
  second: { label: 'Underside', patterns: UNDERSIDE_PATTERNS },
  presets: TATTING_PRESETS,
  registration: false,   // US ultralights (14 CFR 103) carry no registration mark
};
