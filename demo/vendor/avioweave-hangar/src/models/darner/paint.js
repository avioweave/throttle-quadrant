// paint.js - Darner's paint declaration for the shared paint system (src/common/paint.js) and the envelope patterns.
// The envelope picture: u = the way round (0 top, 0.25 right side, 0.5 underneath, 0.75 left side), v = nose (0) to
// tail (1). Pure data and math, node tested.
import { PALETTES } from '../../common/paint.js';

export const ENVELOPE_PATTERNS = ['avioweave', 'band', 'caps', 'stripes'];
export const FIN_PATTERNS = ['matching', 'plain', 'colored'];

/** How high round the envelope a point is: 1 on top, 0 at the sides, -1 underneath. */
export const heightRound = (u) => Math.cos(u * Math.PI * 2);

/** The color key of the envelope at (u, v). */
export function envelopePaintAt(pattern, u, v) {
  const e = heightRound(u);
  switch (pattern) {
    case 'band':      // one wide band along the middle of each side, accent edges
      return Math.abs(e) < 0.16 && v > 0.08 && v < 0.94 ? 'primary' : Math.abs(e) < 0.21 && v > 0.07 && v < 0.95 ? 'accent' : 'base';
    case 'caps':      // nose and tail in the stripe color with accent rings
      return v < 0.07 || v > 0.9 ? 'primary' : (v < 0.085 || v > 0.885) ? 'accent' : 'base';
    case 'stripes': { // two long stripes along the top and the belly
      const s = Math.abs(e - 0.55) < 0.09 || Math.abs(e + 0.5) < 0.09;
      return v > 0.05 && v < 0.96 && s ? 'primary' : 'base';
    }
    default: {        // avioweave: a swoosh rising from the belly at the nose to the middle at the tail, accent line over it
      const c = -0.55 + 0.6 * v;
      if (v < 0.05) return 'base';
      return Math.abs(e - c) < 0.13 ? 'primary' : (e - c > 0.15 && e - c < 0.21) ? 'accent' : 'base';
    }
  }
}

export const DARNER_PRESETS = [
  { name: 'AvioWeave', pattern: 'avioweave', second: 'matching', colors: PALETTES[0] },
  { name: 'silver and red', pattern: 'band', second: 'colored', colors: { base: 0xc9ccd1, primary: 0xc8102e, accent: 0x1d2a44 } },
  { name: 'sky', pattern: 'caps', second: 'matching', colors: { base: 0xeaf3fb, primary: 0x2f80c8, accent: 0xf2b134 } },
  { name: 'night watch', pattern: 'stripes', second: 'plain', colors: { base: 0x2a2f38, primary: 0xf2f2f2, accent: 0xe8501c } },
];

export const DARNER_PAINT = {
  roles: {
    base: ['envelope', 'gondola upper walls', 'fins'],
    stripe: ['envelope pattern', 'gondola lower walls', 'rudder and elevators (matching)'],
    accent: ['envelope accents', 'propeller ducts', 'nose cone'],
  },
  patternLabel: 'Envelope',
  patterns: ENVELOPE_PATTERNS,
  second: { label: 'Fins', patterns: FIN_PATTERNS },
  presets: DARNER_PRESETS,
  registration: true,   // on both sides of the envelope, aft
};
