// state.js - what Tatting's update(state, dt) accepts, cleaned up and clamped, and how its controls travel. Pure
// math, node tested.
//
//   state = {
//     bar:      { pitch, roll } -1 .. 1. pitch +1 = the control bar pushed OUT (the wing's nose up: climb, slower),
//               -1 = pulled IN (nose down: dive, faster). roll +1 = roll right (the pilot moves the bar LEFT, his
//               weight right). A weight-shift wing has no rudder or ailerons: the pilot moves the wing.
//     steer:    -1 .. 1 the trike's nose wheel, by the feet on the foot bar (+1 = right)
//     rpm:      the pusher propeller's turns a minute (trike); above ~500 the blades blur into a disc
//     variant:  'trike' (default) | 'hangglider' | 'cart' (the trike without its wing: a ground vehicle)
//     lights:   { strobe, nav }  one white strobe (14 CFR 103: an anti-collision light for twilight), optional
//               small red / green LEDs at the wingtips
//     blink:    true = the strobe flashes at the real rate
//     onGround: trike: true = on its wheels (default; a landing settles there), false = flying (it climbs away)
//               hang glider: true = standing (landing: flare, run out), false = flying (default; takeoff: run,
//               launch). Each change takes 4 s (trike) or 8 s (hang glider) and can turn round half way
//     instant:  true = jump straight to the asked positions
//   }
import { clamp, approach } from '../needle/state.js';
export { flashOn, FLASH, MODES, normMode } from '../needle/state.js';

const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
const sym = (x) => clamp(num(x, 0), -1, 1);

export const VARIANTS = ['trike', 'hangglider', 'cart'];
export const RATES = { bar: 2.2, steer: 2.5, air: 1 / 4 };   // bar and steering: fraction of travel a second; the trike's climb-out: 4 s
export const LIMITS = { pitchDeg: 8, rollDeg: 8, hgPitchDeg: 12, hgRollDeg: 10, bankDeg: 25, steerDeg: 25, maxRpm: 6500, climb: 2.0, flareDeg: 22 };
export const LIGHT_NAMES = ['strobe', 'nav'];
export const normVariant = (v) => (VARIANTS.includes(v) ? v : 'trike');

/** Fill in defaults and clamp everything to its range. Never throws, whatever it is given. */
export function normTattingState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  const b = s.bar && typeof s.bar === 'object' ? s.bar : {};
  return {
    bar: { pitch: sym(b.pitch), roll: sym(b.roll) }, steer: sym(s.steer),
    rpm: clamp(num(s.rpm, 0), 0, LIMITS.maxRpm),
    variant: s.variant === undefined ? undefined : normVariant(s.variant),
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink, instant: !!s.instant, onGround: s.onGround === undefined ? undefined : !!s.onGround,   // (default per variant: tatting.js)
  };
}
export const restTatting = () => ({ pitch: 0, roll: 0, steer: 0, air: 1 });
/** One step of travel toward the normalized state `n` (air: the trike's 0 on its wheels .. 1 flying). */
export function stepTatting(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  return { pitch: go(m.pitch, n.bar.pitch, RATES.bar), roll: go(m.roll, n.bar.roll, RATES.bar), steer: go(m.steer, n.steer, RATES.steer), air: go(m.air, n.onGround ? 0 : 1, RATES.air) };
}
/**
 * The wing's angles relative to the pilot (degrees): pitch (+ = nose up) and roll (+ = right wing down), and the whole
 * aircraft's bank once flying. Demo mode exaggerates 1.5 times. kind: 'trike' | 'hangglider'.
 */
export function wingAngles(m, kind = 'trike', mode = 'sim', air = 1) {
  const k = mode === 'demo' ? 1.5 : 1, hg = kind === 'hangglider';
  return {
    pitch: m.pitch * (hg ? LIMITS.hgPitchDeg : LIMITS.pitchDeg) * k,
    roll: m.roll * (hg ? LIMITS.hgRollDeg : LIMITS.rollDeg) * k,
    bank: m.roll * LIMITS.bankDeg * k * air,
  };
}
/** How much the propeller blurs into a disc (0 sharp .. 1 all disc). */
export const propBlur = (rpm) => { const x = clamp((rpm - 500) / 1400); return x * x * (3 - 2 * x); };
