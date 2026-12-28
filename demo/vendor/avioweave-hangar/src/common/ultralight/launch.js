// launch.js (0.6.8) - the foot-launch cycle shared by Bobbin (paraglider / paramotor) and the hang glider: one
// progress value runs from standing (0) to flying (1); a takeoff runs it up, a landing runs it back down, and either
// can turn round half way. Pure math (no three.js), unit tested.
//
//   takeoff (8 s): stand with the wing laid out behind -> start running, the lines come tight and the wing rises
//   overhead -> faster run -> the feet leave the ground -> sit back, legs up.
//   landing: the same path backwards, plus a flare (both brakes) round the touchdown; after it the run slows, the
//   wing sinks behind and the pilot stands.
export const LAUNCH = { seconds: 8, runSpeed: 6, flySpeed: 10, wingDownDeg: 96, stride: 0.6, stance: 0.35 };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The phase names (0.6.8), in the order a flight goes through them:
 *   ground    standing, wing laid out behind (never flown, or a takeoff not started)
 *   running   takeoff: running, the wing coming up overhead, feet still on the ground
 *   launching takeoff: the feet leave the ground, the pilot sits back into the harness
 *   flying    in the air (also the start of a landing, legs coming down)
 *   flaring   landing: both brakes pulled round the touchdown, feet reaching for the ground
 *   landed    landing: on the ground, running out and stopping; stays 'landed' when stopped
 */
export const PHASES = ['ground', 'running', 'launching', 'flying', 'flaring', 'landed'];
export function launchPhase(p, direction = 0, landed = false, { speed = null, airborne = null } = {}) {
  p = clamp(p);
  if (p >= 1) return 'flying';
  if (p <= 0) return landed ? 'landed' : 'ground';
  const air = airborne ?? smooth((p - 0.68) / 0.1);
  if (direction < 0) return air >= 1 && p > 0.82 ? 'flying' : air > 0 ? 'flaring' : 'landed';
  if (direction === 0) return landed && air <= 0 ? 'landed' : air > 0 ? 'launching' : 'ground';
  return air > 0 ? 'launching' : (speed ?? 1) > 0 ? 'running' : 'ground';
}

/** Move progress toward the target (true = on the ground, 0; false = flying, 1). Returns { progress, direction }. */
export function stepLaunch(progress, onGround, dt, seconds = LAUNCH.seconds, instant = false) {
  const to = onGround ? 0 : 1;
  if (instant) return { progress: to, direction: 0 };
  const d = Math.sign(to - progress), p = d > 0 ? Math.min(to, progress + dt / seconds) : Math.max(to, progress - dt / seconds);
  return { progress: p, direction: p === to ? 0 : d };
}

/**
 * What the body and wing do at a progress (0 stand .. 1 fly). direction: +1 takeoff, -1 landing, 0 settled.
 *   wing: 0 laid out behind .. 1 overhead      wingDeg: how far behind the wing is rotated about the hang point
 *   speed: forward ground speed (m/s), the root motion a game moves the model by
 *   run: 0 still .. 1 running (gait amplitude)  airborne: 0 feet on the ground .. 1 flying
 *   sit: 0 standing legs .. 1 seated in the harness      lean: torso lean from the flying pose (deg, - = forward)
 *   flare: both brakes pulled by the landing round the touchdown (0 .. 0.85)      phase: a name for apps (PHASES)
 *   cycle: how much of the current takeoff or landing is done (0 .. 1; a landing counts down from the air)
 * landed: true once a landing has reached the ground (so the end of a landing reads 'landed', a fresh start 'ground').
 */
export function launchPose(p, direction = 0, landed = false) {
  p = clamp(p);
  const wing = smooth((p - 0.12) / 0.33);
  const speed = p < 0.12 ? 0 : p < 0.45 ? lerp(0, 3, smooth((p - 0.12) / 0.33)) : p < 0.72 ? lerp(3, LAUNCH.runSpeed, (p - 0.45) / 0.27) : lerp(LAUNCH.runSpeed, LAUNCH.flySpeed, smooth((p - 0.72) / 0.28));
  const airborne = smooth((p - 0.68) / 0.1);
  const sit = smooth((p - 0.78) / 0.2);
  const run = smooth(speed / 0.6) * (1 - airborne);
  // standing upright is 14 degrees forward of the reclined flying seat; running leans 30 degrees forward of it
  const lean = lerp(lerp(-14, -30, smooth(speed / 3)), 0, sit);
  const flare = direction < 0 ? 0.85 * Math.max(0, 1 - Math.abs(p - 0.7) / 0.12) : 0;
  const phase = launchPhase(p, direction, landed, { speed, airborne });
  return { progress: p, cycle: direction < 0 ? 1 - p : p, wing, wingDeg: (1 - wing) * LAUNCH.wingDownDeg, speed, run, airborne, sit, lean, flare, phase };
}

/**
 * The running gait for one foot: phase 0..1 (stance first: 0 .. stance, the foot planted and sliding back as the body
 * runs over it; then the swing forward through the air). Returns { z, lift, planted } in meters relative to the
 * hip (z + = behind). Planted feet move back at exactly the run speed (stride / stance per cycle), so on the ground
 * they stand still while the model is moved forward by `speed`.
 */
export function gaitFoot(phase, stride = LAUNCH.stride, stance = LAUNCH.stance) {
  const ph = ((phase % 1) + 1) % 1;
  if (ph < stance) return { z: -stride / 2 + stride * ph / stance, lift: 0, planted: true };
  const t = (ph - stance) / (1 - stance);
  return { z: stride / 2 - stride * (1 - Math.cos(Math.PI * t)) / 2, lift: Math.sin(Math.PI * t), planted: false };
}
/** How fast a gait phase runs (cycles per second) at a ground speed: planted feet then keep pace with the ground. */
export const gaitRate = (speed, stride = LAUNCH.stride, stance = LAUNCH.stance) => stance * speed / stride;
