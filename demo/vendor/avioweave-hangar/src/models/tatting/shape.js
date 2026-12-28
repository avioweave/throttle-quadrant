// shape.js - Tatting's dimensions and the flexwing's surface: pure math (three.js vectors only), node tested.
//
// Tatting is a weight-shift ultralight: a three-wheel cart (the trike) hung under a stiff triangular flexwing, or the
// same wing alone flown by a prone pilot (the hang glider). Numbers follow public specs of single-seat trikes and
// hang gliders: wing span 9-10 m and area 14-16 m^2, nose angle 120-130 degrees, a triangular control frame, a
// pusher engine of 40-65 hp with a 1.5-1.7 m propeller, wheel track about 1.6 m.
//
// Frames: meters, up +Y, flying toward -Z, right +X. The cart's ground is y = 0. The wing frame's origin is the hang
// point (the top of the mast on the trike, the hang loop on the keel of the hang glider).
import * as THREE from 'three';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const DEG = Math.PI / 180;

// ---- the flexwing (wing frame): a swept delta. s = span fraction (-1 left tip .. 0 keel .. 1 right tip), x = chord
// fraction (0 leading edge .. 1 trailing edge)
export const WING = {
  halfSpan: 4.8,          // 9.6 m span
  nose: -1.7,             // the nose of the keel (z)
  sweepZ: 2.4,            // how far back the tips' leading edge sits (z): 26.6 degrees of sweep, a 127-degree nose
  rootChord: 2.45, tipChord: 0.8,
  keelY: 0.08,            // the keel tube above the hang point
  sailY: 0.12,            // the sail's chord line at the keel, above the hang point
  anhedral: 0.3,          // the tips sit this much lower than the keel (meters)
  washout: 7,             // degrees: the tips twisted nose-down (a flexwing's pitch stability)
  camber: 0.06, t0: 0.07, t1: 0.035,   // airfoil camber and thickness at the root and tip (fractions of chord)
  keelBack: 0.25,         // the keel runs this far past the trailing edge at the root
};
export const chordAt = (s) => lerp(WING.rootChord, WING.tipChord, Math.abs(s));
export const leZ = (s) => WING.nose + WING.sweepZ * Math.abs(s);
/** The sail's area (m^2): two trapezoids. */
export const wingArea = () => 2 * WING.halfSpan * (WING.rootChord + WING.tipChord) / 2;
/** The nose angle (degrees) between the two leading edges. */
export const noseAngle = () => 2 * Math.atan2(WING.halfSpan, WING.sweepZ) / DEG;

/** Airfoil at chord fraction x: { yc (camber line), t (half thickness) } as fractions of chord. */
export function foil(x, s = 0) {
  const t = lerp(WING.t0, WING.t1, Math.abs(s)), p = 0.3, m = WING.camber * (1 - 0.35 * Math.abs(s));
  const yc = x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * ((1 - 2 * p) + 2 * p * x - x * x);
  const ht = 5 * t * (0.2969 * Math.sqrt(Math.max(0, x)) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  return { yc, t: ht };
}
/**
 * A point on the sail (wing frame): span s, chord fraction x, upper (true) or lower surface. The section twists
 * nose-down toward the tips about its leading edge (washout) and the tips sit lower (anhedral).
 */
export function sailPoint(s, x, upper = true) {
  const a = Math.abs(s), c = chordAt(s), f = foil(x, s);
  const y = (f.yc + (upper ? f.t : -f.t)) * c, z = x * c;
  const tw = -WING.washout * a * DEG;   // nose-down twist: the trailing edge rises
  const ty = y * Math.cos(tw) - z * Math.sin(tw), tz = y * Math.sin(tw) + z * Math.cos(tw);
  return new THREE.Vector3(s * WING.halfSpan, WING.sailY - WING.anhedral * a * a + ty, leZ(s) + tz);
}
/** The leading edge point at span s (wing frame). */
export const lePoint = (s) => sailPoint(s, 0, true);

// ---- the trike's cart (cart frame, ground y = 0)
export const WHEEL = { r: 0.2, width: 0.12 };
export const CART = {
  nose: new THREE.Vector3(0, WHEEL.r, -1.3),        // nose wheel axle
  main: { x: 0.8, z: 0.3 },                          // main wheels (axle height = wheel radius)
  head: new THREE.Vector3(0, 0.56, -1.2),            // top of the steering head: the foot bar sits here
  keel: { y: 0.4, z0: -1.2, z1: 0.48 },              // the base tube
  mastBase: new THREE.Vector3(0, 0.4, 0.4),
  hang: new THREE.Vector3(0, 2.28, 0),               // top of the mast: the wing's hang point
  strutBase: new THREE.Vector3(0, 0.44, -1.12),      // the front strut, from the keel up to the mast top
  seat: { y: 0.56, z: -0.25, w: 0.42, d: 0.42 },
  backDeg: 22,                                       // the seat back's recline from vertical (the torso's is ~15)
  tank: { size: [0.36, 0.3, 0.16], at: [0, 0.62, 0.18] },
};
/** Where the mast is at height y (cart frame). */
export const mastAt = (y) => CART.mastBase.clone().lerp(CART.hang, (y - CART.mastBase.y) / (CART.hang.y - CART.mastBase.y));
// the pusher engine and propeller behind the mast
export const ENGINE = { at: new THREE.Vector3(0, 1.02, 0.52), size: [0.44, 0.34, 0.36], propZ: 0.84, propR: 0.82 };

// the control frame (A-frame) in the wing frame: apex on the keel at the hang point, base bar corners
export const AFRAME = {
  trike: { apex: new THREE.Vector3(0, WING.keelY, -0.05), corner: new THREE.Vector3(0.68, -1.12, -0.52), grip: 0.32 },
  hangglider: { apex: new THREE.Vector3(0, WING.keelY, -0.05), corner: new THREE.Vector3(0.7, -1.6, -0.52), grip: 0.32 },
};
/** The control frame's base bar point at x (wing frame). */
export const barPoint = (kind, x) => { const A = AFRAME[kind]; return new THREE.Vector3(x, A.corner.y, A.corner.z); };

// ---- the trike pilot, seated (cart frame)
export const PILOT = {
  hip: new THREE.Vector3(0, 0.68, -0.2), chest: new THREE.Vector3(0, 1.1, -0.13), head: new THREE.Vector3(0, 1.42, -0.08),
  shoulder: 0.2, hipW: 0.13, thigh: 0.47, shin: 0.48,
};
// ---- the hang glider (rig frame, flying): the hang point HG.hang above the floor; the prone pilot below it
export const HG = {
  hang: 2.2,               // the keel's hang point above the floor while flying
  strap: 1.0,              // the hang strap from the keel to the harness carabiner
  hipProne: new THREE.Vector3(0, -1.2, 0.28),   // hips in flight (wing frame)
  hipStand: new THREE.Vector3(0, -1.48, 0.05),  // hips standing on the ground (wing frame)
  proneDeg: 84,            // the body tipped forward from upright to prone
};
