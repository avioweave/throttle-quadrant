// state.js - what Skein's update(state, dt) accepts, and a small flight model for apps that don't have their own.
// Pure math: no three.js, no page, unit tested.
//
//   state = {
//     burner:     true / false or 0..1   the main burner blast (the flame, its roar-light and the heat)
//     pilotLight: true (default) / false  the small blue pilot flame that lights the burner
//     vent:       0..1   the parachute vent in the crown pulled open (spills hot air: descend)
//     turn:       -1..1  the turning vents on the envelope's side (a slow yaw: - left, + right)
//     yaw:        degrees  the heading the balloon is drawn at (an app's flight model owns it; stepFlight gives one)
//     crew, pose: passengers 0..3 and 'standing' | 'seated' (also build options)
//     lights:     { strobe, panel }   a basket-mounted strobe and the instrument light
//     blink, instant
//   }
//
// The envelope always stays inflated (this is a model of a balloon in flight, or standing ready).
import { clamp, approach } from '../needle/state.js';
export { flashOn, FLASH, MODES, normMode } from '../needle/state.js';

const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
export const LIGHT_NAMES = ['strobe', 'panel'];
export const POSES = ['standing', 'seated'];
export const MAX_CREW = 3;
/** How fast things follow (per second): the flame flares quickly, the glow lags a little, vents move at hand speed. */
export const RATES = { flame: 9, glow: 3, vent: 1.2, turn: 1.5 };

export function normSkeinState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  return {
    burner: clamp(num(s.burner, 0)), pilotLight: s.pilotLight === undefined ? true : !!s.pilotLight,
    vent: clamp(num(s.vent, 0)), turn: clamp(num(s.turn, 0), -1, 1),
    yaw: num(s.yaw, 0), crew: s.crew === undefined ? null : Math.round(clamp(num(s.crew, 0), 0, MAX_CREW)),
    pose: POSES.includes(s.pose) ? s.pose : null,
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink, instant: !!s.instant,
  };
}
export const restSkein = () => ({ flame: 0, glow: 0, vent: 0, turn: 0 });
export function stepSkein(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  const flame = go(m.flame, n.burner, RATES.flame);
  return { flame, glow: go(m.glow, flame, RATES.glow), vent: go(m.vent, n.vent, RATES.vent), turn: go(m.turn, n.turn, RATES.turn) };
}

/**
 * A simple hot-air flight model: the burner heats the envelope air, it cools on its own and faster with the vent
 * open; lift above equilibrium gives a vertical speed (m/s, capped like a real balloon's ~5 m/s); the turning vents
 * give a slow yaw (about 6 degrees a second at full). sim = { altitude (m above the ground), vs, heat, yaw }.
 */
export const FLIGHT = { heatRate: 0.11, cool: 0.012, ventCool: 0.12, lift: 26, maxVs: 5, drag: 0.6, yawRate: 6, ground: 0 };
export const restFlight = () => ({ altitude: 0, vs: 0, heat: 0.5, yaw: 0 });
export function stepFlight(sim, input = {}, dt = 0) {
  dt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const burner = clamp(num(input.burner, 0)), vent = clamp(num(input.vent, 0)), turn = clamp(num(input.turn, 0), -1, 1);
  let heat = clamp(sim.heat + (burner * FLIGHT.heatRate - (sim.heat - 0.42) * FLIGHT.cool - vent * FLIGHT.ventCool) * dt, 0.3, 1);
  const want = clamp((heat - 0.5) * FLIGHT.lift, -FLIGHT.maxVs, FLIGHT.maxVs);
  let vs = sim.vs + (want - sim.vs) * Math.min(1, FLIGHT.drag * dt);
  let altitude = sim.altitude + vs * dt;
  if (altitude <= FLIGHT.ground) { altitude = FLIGHT.ground; vs = Math.max(0, vs); heat = Math.max(heat, 0.5 - 0.05); }
  return { altitude, vs, heat, yaw: (sim.yaw + turn * FLIGHT.yawRate * dt + 360) % 360 };
}
/**
 * Sightseeing autopilot: short burner blasts to climb gently to `target` meters and hold there (about 1 m/s up),
 * with a very slow turn so the view goes round. Returns the input for stepFlight / update.
 */
export function sightseeing(sim, target = 120, t = 0) {
  const err = target - sim.altitude, wantVs = target <= FLIGHT.ground ? clamp(err * 0.05, -0.8, -0.3) : clamp(err * 0.05, -0.8, 1.0);   // (landing: a gentle 0.3 m/s to touchdown)
  // (0.7.0) burn by the envelope's heat, not the climb rate: the climb follows the heat with a lag, so burning on the
  // rate overshot to 2 m/s. The heat that holds a climb rate is 0.5 + rate / lift.
  const need = 0.5 + wantVs / FLIGHT.lift;
  const burner = sim.heat < need - 0.004 ? 1 : 0;
  const vent = sim.heat > need + 0.03 || sim.vs > wantVs + 0.6 ? 0.4 : 0;
  return { burner, vent, turn: 0.15 + 0.05 * Math.sin(t * 0.05) };
}

/** The balloon's phase for a readout (0.7.0): 'ground' | 'climbing' | 'cruising' | 'descending' | 'landed'. */
export function flightPhase(sim, target, wasAirborne = false) {
  if (sim.altitude <= FLIGHT.ground + 0.05 && Math.abs(sim.vs) < 0.05) return wasAirborne ? 'landed' : 'ground';
  if (target > FLIGHT.ground && Math.abs(target - sim.altitude) < 10) return 'cruising';   // (within the autopilot's hold band)
  return target > sim.altitude ? 'climbing' : 'descending';
}
