// shape.js - Skein's sizes and the envelope's natural shape. Pure math (three.js only for the curve), node tested.
//
// A generic sport balloon of about 2,550 m3 (90,000 cubic feet; the common 3-4 person size): envelope 19.8 m tall and
// 16.6 m across, the mouth 4.2 m across, a 1.4 x 1.1 m wicker basket for a pilot and up to three passengers. Model
// frame: basket floor on y = 0, x right, z toward the back, meters.
import * as THREE from 'three';

export const BASKET = { w: 1.4, d: 1.1, h: 1.12, rim: 0.07, floor: 0.06 };
export const BURNER = { y: 2.45, frame: 0.72, can: 0.17, canH: 0.42 };
export const MOUTH_Y = 5.4;                  // the mouth ring (bottom of the envelope, top of the skirt)
export const SKIRT = { h: 1.9, flare: 0.25 };
export const ENVELOPE = { height: 19.8, maxR: 8.28, ventR: 1.6, crownR: 3.6, bulge: 0.028 };   // (0.7.0: 2,550 m3, a 90,000 cubic-foot envelope)
export const TOP_Y = MOUTH_Y + ENVELOPE.height;

// the profile from the mouth (first point) to the crown top (last), as (radius, height above the mouth)
const PROFILE = [[2.3, 0], [3.5, 1.8], [5.7, 4.8], [7.6, 7.9], [8.7, 10.8], [9.0, 13.2], [8.6, 15.6], [7.4, 17.6], [5.3, 19.2], [3.0, 20.3], [1.0, 20.9], [0, 21]];
const KR = ENVELOPE.maxR / 9.0, KY = ENVELOPE.height / 21;   // the drawn profile (a 21 m, 18 m-wide shape) scaled to size
const curve = new THREE.CatmullRomCurve3(PROFILE.map(([r, y]) => new THREE.Vector3(r * KR, y * KY, 0)), false, 'centripetal');
const TABLE = curve.getSpacedPoints(400).map((p) => ({ r: Math.max(0, p.x), y: p.y }));
/** The profile at arc fraction t (0 mouth .. 1 crown top): { r, y } (y measured from the model's floor). */
export function profileAt(t) {
  const f = Math.min(1, Math.max(0, t)) * (TABLE.length - 1), i = Math.min(TABLE.length - 2, Math.floor(f)), k = f - i;
  return { r: TABLE[i].r + (TABLE[i + 1].r - TABLE[i].r) * k, y: MOUTH_Y + TABLE[i].y + (TABLE[i + 1].y - TABLE[i].y) * k };
}
/** The arc fraction where the radius first drops below r on the way to the top (the crown cut, the vent edge). */
export function tAtTopRadius(r) {
  for (let i = TABLE.length - 1; i > 0; i--) if (TABLE[i - 1].r >= r) return (i - 1 + (TABLE[i - 1].r - r) / Math.max(1e-6, TABLE[i - 1].r - TABLE[i].r)) / (TABLE.length - 1);
  return 0;
}
export const T_CROWN = tAtTopRadius(ENVELOPE.crownR);   // above this the crown (a top projection for liveries)
export const T_VENT = tAtTopRadius(ENVELOPE.ventR);     // the parachute vent's edge
/** The fraction of the way round where the widest point is (for the registration and the turning vents). */
export const T_EQUATOR = (() => { let best = 0, bi = 0; TABLE.forEach((p, i) => { if (p.r > best) { best = p.r; bi = i; } }); return bi / (TABLE.length - 1); })();

/** A point on the envelope: gore g of n, x across the gore (0..1), arc fraction t. The fabric bulges between tapes. */
export function envelopePoint(g, x, t, n, out = new THREE.Vector3()) {
  const { r, y } = profileAt(t), a = ((g + x) / n) * Math.PI * 2;
  const bulge = 1 + ENVELOPE.bulge * Math.sin(Math.PI * x) * Math.min(1, r / 3);
  return out.set(Math.sin(a) * r * bulge, y, -Math.cos(a) * r * bulge);
}
/** The envelope's volume (m^3) from the profile (a solid of revolution, mouth to top). */
export function envelopeVolume() { let v = 0; for (let i = 0; i + 1 < TABLE.length; i++) { const a = TABLE[i], b = TABLE[i + 1]; v += Math.PI * (b.y - a.y) * (a.r * a.r + a.r * b.r + b.r * b.r) / 3; } return v; }
/** Paint height v: 0 at the crown top .. 1 at the mouth (by arc length). */
export const paintV = (t) => 1 - t;
/** Livery V on a gore: 0 at the crown cut .. 1 at the mouth (Fleet: V=0 meets the crown, V=1 the skirt). */
export const goreV = (t) => Math.min(1, Math.max(0, (T_CROWN - t) / T_CROWN));
/** Livery crown projection (top view, centered): (x, z) -> (u, v), front (-z) at the top. */
export const crownUV = (x, z) => [0.5 + x / (2 * ENVELOPE.crownR), 0.5 + z / (2 * ENVELOPE.crownR)];
