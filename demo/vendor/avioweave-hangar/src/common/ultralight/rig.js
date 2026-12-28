// rig.js (0.6.8) - pilot-rig helpers shared by the ultralights (Bobbin now; the trike and hang glider next): limbs as
// stretched capsules, parts placed between two points, two-bone leg IK with a knee direction hint, and the leg
// poses (seated with the heels on a speed bar, standing, running).
import * as THREE from 'three';
import { gaitFoot } from './launch.js';

const Y = new THREE.Vector3(0, 1, 0);
/** A unit capsule (CapsuleGeometry(r, 1)) of radius r stretched from a to b. */
export function setLimb(m, a, b, r) {
  const d = b.clone().sub(a), len = Math.max(0.01, d.length());
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(Y, d.normalize());
  m.scale.set(1, len / (1 + 2 * r), 1);
}
/** A unit-length part along +y placed from a to b (thick = x/z scale). */
export function placeBetween(m, a, b, thick = null) {
  const d = b.clone().sub(a), len = d.length();
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(Y, d.normalize());
  m.scale.set(thick ?? 1, len, thick ?? 1);
}
/**
 * Two-bone IK: the knee for hip -> ankle with bone lengths L1 (thigh), L2 (shin). hint = the way the knee should
 * point (up when seated, forward when standing); only its part across the leg counts. An ankle out of reach is
 * pulled in along the leg.
 */
export function kneeFor(hip, ankle, L1, L2, hint = Y) {
  const d = ankle.clone().sub(hip), len = Math.min(Math.max(d.length(), Math.abs(L1 - L2) + 1e-4), L1 + L2 - 1e-4), dir = d.normalize();
  const a = (L1 * L1 + len * len - L2 * L2) / (2 * len), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const across = hint.clone().addScaledVector(dir, -hint.dot(dir));
  if (across.lengthSq() < 1e-8) across.set(0, 0, -1).addScaledVector(dir, -dir.z);
  return hip.clone().addScaledVector(dir, a).addScaledVector(across.normalize(), h);
}
/** Where an ankle can reach: the target moved in toward the hip to at most `reach` (so a foot never floats). */
export function reachable(hip, ankle, reach) {
  const d = ankle.clone().sub(hip);
  return d.length() <= reach ? ankle.clone() : hip.clone().addScaledVector(d.normalize(), reach);
}
/**
 * Standing / running ankle for one foot: on the ground (groundY = the ground's height in the rig's frame) under
 * the hip, offset by the gait. sole = ankle height above the sole. Returns { ankle, planted }.
 */
export function groundAnkle(hip, side, groundY, gaitPhase, run, { sole = 0.075, width = 0.14, ahead = -0.04, liftH = 0.12 } = {}) {
  // run (0 .. 1) scales the whole stride: near standstill the feet close in under the hips (squaring up after a
  // landing) without a jump between stance and swing
  const g = gaitFoot(gaitPhase);
  const z = hip.z + ahead + g.z * run, y = groundY + sole + g.lift * liftH * run;
  return { ankle: new THREE.Vector3(side * width, y, z), planted: g.planted && run > 0.999 };
}
