// state.js - what Needle's update(state, dt) accepts, cleaned up and clamped, and how the moving parts travel toward
// what was asked. Pure math: no three.js, no page, so it is unit tested on its own.
//
//   state = {
//     gear:     { nose, left, right }   1 = down and locked, 0 = up (in between = moving); default all down
//     rpm:      propeller turns a minute (0 = stopped; above ~300 the blades blur into a disc)
//     lights:   { nav, beacon, strobe, taxi, landing, panel }   true / false
//     blink:    true = the beacon and strobes flash like real ones; false (default) = they glow steadily
//     avionics: true = the radios' red displays glow in the cabin
//     pitotHeat, deIce: true / false
//     cowlOpen: 0 closed .. 1 open (a boolean works too)
//     cabinBright: scales the cabin lights (e.g. 2 in daylight), default 1
//     controls: { aileron, elevator, rudder }   -1 .. 1: aileron + = roll right, elevator + = nose up (stick back),
//               rudder + = nose right
//     flaps:    0 up .. 1 fully down
//     trim:     -1 .. 1 elevator trim, + = nose up (the tab moves the other way to the elevator it trims)
//     doors:    { left, right } 0 shut .. 1 open; a single number opens both; { cabin } works too
//     instant:  true = jump straight to the asked positions (no travel time), e.g. for the first frame
//   }
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
const unit = (x, fallback = 0) => clamp(num(x, fallback));
const signed = (x) => clamp(num(x, 0), -1, 1);

// How far each part can move, in degrees, and how fast it travels (fraction of full travel per second).
export const LIMITS = { flapDeg: 30, aileronDeg: 18, elevatorDeg: 22, rudderDeg: 25, trimTabDeg: 20, doorDeg: 68, cowlDeg: 34 };
export const RATES = { cowl: 2, flaps: 1 / 3, controls: 3, trim: 1.5, doors: 0.9 };

export const LIGHT_NAMES = ['nav', 'beacon', 'strobe', 'taxi', 'landing', 'panel'];

/** Fill in defaults and clamp everything to its range. Never throws, whatever it is given. */
export function normState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const g = s.gear && typeof s.gear === 'object' ? s.gear : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  const c = s.controls && typeof s.controls === 'object' ? s.controls : {};
  let doors;
  if (typeof s.doors === 'number' || typeof s.doors === 'boolean') doors = { left: unit(s.doors), right: unit(s.doors) };
  else {
    const d = s.doors && typeof s.doors === 'object' ? s.doors : {};
    const both = d.cabin;
    doors = { left: unit(d.left ?? both), right: unit(d.right ?? both) };
  }
  return {
    gear: { nose: unit(g.nose, 1), left: unit(g.left, 1), right: unit(g.right, 1) },
    rpm: Math.max(0, num(s.rpm, 0)),
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink,
    avionics: !!s.avionics, pitotHeat: !!s.pitotHeat, deIce: !!s.deIce,
    cowlOpen: unit(s.cowlOpen),
    cabinBright: Math.max(0, num(s.cabinBright, 1)),
    controls: { aileron: signed(c.aileron), elevator: signed(c.elevator), rudder: signed(c.rudder) },
    flaps: unit(s.flaps), trim: signed(s.trim), doors,
    instant: !!s.instant,
  };
}

/** Move `from` toward `to` by at most rate * dt. */
export const approach = (from, to, rate, dt) => from + clamp(to - from, -rate * Math.max(0, dt), rate * Math.max(0, dt));

/** Where the moving parts are now: a fresh motion record, all at rest (closed, up, centered). */
export const restMotion = () => ({ cowl: 0, flaps: 0, aileron: 0, elevator: 0, rudder: 0, trim: 0, doorLeft: 0, doorRight: 0 });

/** One step of travel toward the normalized state `n` (from normState). Returns a new motion record. */
export function stepMotion(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  return {
    cowl: go(m.cowl, n.cowlOpen, RATES.cowl),
    flaps: go(m.flaps, n.flaps, RATES.flaps),
    aileron: go(m.aileron, n.controls.aileron, RATES.controls),
    elevator: go(m.elevator, n.controls.elevator, RATES.controls),
    rudder: go(m.rudder, n.controls.rudder, RATES.controls),
    trim: go(m.trim, n.trim, RATES.trim),
    doorLeft: go(m.doorLeft, n.doors.left, RATES.doors),
    doorRight: go(m.doorRight, n.doors.right, RATES.doors),
  };
}

/**
 * Is a flashing light lit at time t (seconds)? beacon: one 0.25 s red flash a second (like a rotating beacon seen
 * from one side); strobe: two quick white flashes every 1.2 s. Steady when blink is off.
 */
export function flashOn(kind, t, blink = true) {
  if (!blink) return true;
  if (kind === 'beacon') return ((t % 1) + 1) % 1 < 0.25;
  if (kind === 'strobe') { const p = ((t % 1.2) + 1.2) % 1.2; return p < 0.06 || (p > 0.16 && p < 0.22); }
  return true;
}
