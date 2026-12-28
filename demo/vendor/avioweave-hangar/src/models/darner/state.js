// state.js - what Darner's update(state, dt) accepts, and a small flight model with a cruise autopilot for apps that
// don't have their own. Pure math: no three.js, no page, unit tested.
//
//   state = {
//     rpm:      0..1 or true/false   the two ducted propellers (0 stopped .. 1 full power)
//     rudder:   -1..1   the rudders on the top and bottom fins (+ right)
//     elevator: -1..1   the elevators on the side fins (+ trailing edge up: nose up)
//     door:     0..1    the gondola's door (hinged at its front edge, swings out)
//     yaw:      degrees the heading it is drawn at (an app's flight model owns it; stepFlight gives one)
//     lights:   { nav, beacon, strobe, cabin }
//     blink, instant
//   }
import { clamp, approach } from '../needle/state.js';
export { flashOn, FLASH, MODES, normMode } from '../needle/state.js';

const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
export const LIGHT_NAMES = ['nav', 'beacon', 'strobe', 'cabin'];
/** How fast things follow (per second): props spool up and down, surfaces at servo speed, the door by hand. */
export const RATES = { rpm: 0.5, surface: 2, door: 0.7 };
export const LIMITS = { rudder: 25, elevator: 25 };   // degrees of travel

export function normDarnerState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  return {
    rpm: clamp(num(s.rpm, 0)), rudder: clamp(num(s.rudder, 0), -1, 1), elevator: clamp(num(s.elevator, 0), -1, 1),
    door: clamp(num(s.door, 0)), yaw: num(s.yaw, 0),
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink, instant: !!s.instant,
  };
}
export const restDarner = () => ({ rpm: 0, rudder: 0, elevator: 0, door: 0, spin: 0 });
export function stepDarner(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  const rpm = go(m.rpm, n.rpm, RATES.rpm);
  return { rpm, rudder: go(m.rudder, n.rudder, RATES.surface), elevator: go(m.elevator, n.elevator, RATES.surface), door: go(m.door, n.door, RATES.door), spin: (m.spin + rpm * 22 * dt) % (Math.PI * 2) };
}

/**
 * A simple blimp flight model: the propellers give airspeed (up to about 15 m/s, 30 knots: small blimps cruise at
 * 25-35 knots); the elevators pitch it into a climb or descent (at most 4 m/s); the rudders turn it, faster at speed.
 * Near neutral buoyancy it holds height on its own. sim = { x, z, altitude, speed, vs, yaw } (yaw 0 = flying -z).
 */
export const FLIGHT = { maxSpeed: 15, accel: 0.6, climb: 0.27, maxVs: 4, turn: 0.55, ground: 0 };
export const restFlight = () => ({ x: 0, z: 0, altitude: 0, speed: 0, vs: 0, yaw: 0 });
export function stepFlight(sim, input = {}, dt = 0) {
  dt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const thr = clamp(num(input.rpm, 0)), elev = clamp(num(input.elevator, 0), -1, 1), rud = clamp(num(input.rudder, 0), -1, 1);
  let speed = sim.speed + (thr * FLIGHT.maxSpeed - sim.speed) * Math.min(1, FLIGHT.accel * dt / 2);
  const wantVs = clamp(elev * speed * FLIGHT.climb, -FLIGHT.maxVs, FLIGHT.maxVs);
  let vs = sim.vs + (wantVs - sim.vs) * Math.min(1, 1.2 * dt);
  let altitude = sim.altitude + vs * dt;
  const onGround = altitude <= FLIGHT.ground;
  if (onGround) { altitude = FLIGHT.ground; vs = Math.max(0, vs); speed = Math.min(speed, 3); }   // (rolls slowly on its wheel at the mast)
  const yaw = (((sim.yaw + rud * speed * FLIGHT.turn * dt * (onGround ? 0 : 1)) % 360) + 360) % 360;
  const a = (yaw * Math.PI) / 180, move = onGround ? 0 : speed * dt;
  return { x: sim.x + Math.sin(a) * move, z: sim.z - Math.cos(a) * move, altitude, speed, vs, yaw };
}
/**
 * Cruise autopilot: climb at about 2.5 m/s to `target` meters and hold it, flying a slow circle (about 2.5 degrees a
 * second) so the view goes round; target 0 = descend at about 1 m/s, land and stop the propellers. Returns
 * { rpm, elevator, rudder } for stepFlight / update.
 */
export function cruise(sim, target = 80) {
  if (target <= FLIGHT.ground) {
    if (sim.altitude <= FLIGHT.ground + 0.02) return { rpm: 0, elevator: 0, rudder: 0 };
    const wantVs = sim.altitude > 6 ? -1.2 : -0.5;
    return { rpm: 0.35, elevator: clamp((wantVs - sim.vs) * 0.8 + wantVs / Math.max(2, sim.speed * FLIGHT.climb), -1, 0.5), rudder: 0 };
  }
  const err = target - sim.altitude, wantVs = clamp(err * 0.08, -2.5, 2.5);
  const k = Math.max(1, sim.speed * FLIGHT.climb);
  return { rpm: 0.65, elevator: clamp(wantVs / k + (wantVs - sim.vs) * 0.3, -1, 1), rudder: sim.altitude > 15 ? 0.3 : 0 };
}
/** The phase for a readout: 'ground' | 'climbing' | 'cruising' | 'descending' | 'landed'. */
export function flightPhase(sim, target, wasAirborne = false) {
  if (sim.altitude <= FLIGHT.ground + 0.05 && Math.abs(sim.vs) < 0.05) return wasAirborne ? 'landed' : 'ground';
  if (target > FLIGHT.ground && Math.abs(target - sim.altitude) < 8) return 'cruising';
  return target > sim.altitude ? 'climbing' : 'descending';
}
