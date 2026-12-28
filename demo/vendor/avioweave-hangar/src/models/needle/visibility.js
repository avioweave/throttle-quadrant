// visibility.js - which of Needle's outside lights a viewer can see, and how strongly: each light shines only into
// its real coverage (14 CFR 23.1385-23.1401: the left red and right green nav lights forward through 110 degrees to
// their own side, the white tail light 140 degrees aft, the anticollision strobes and beacon all round), and the
// airframe hides a light behind the wing, the fuselage, the tail or (from the cockpit) behind the seat backs and the
// pilot's own head. Pure math over a low-poly proxy of the airframe (shape.js), node tested; detailed.js scales each
// light's halo by it every frame.
import { insideHull, CABIN, glassY, WING, wingLE, wingChord, wingSurfaceY, wingY, STAB, ELEV, FIN, RUDDER, sideX, clamp } from './shape.js';
import { finThickness, BEACON_X } from './lights.js';

const DEG = 180 / Math.PI;
/** Coverage of each light, horizontal angles in degrees. */
export const LIGHT_COVERAGE = {
  navLeft: { type: 'nav', side: -1, to: 110 }, navRight: { type: 'nav', side: 1, to: 110 },
  tail: { type: 'aft', half: 70 },
  strobeLeft: { type: 'wide', side: -1 }, strobeRight: { type: 'wide', side: 1 },
  strobeTail: { type: 'aft', half: 110 },
  beacon: { type: 'all' },
  landing: { type: 'cone', half: 22 }, taxi: { type: 'cone', half: 40 },
};
const soft = (x, w = 4) => clamp(x / w + 0.5);   // 0..1 across a 4-degree edge

/** 0..1: how much of the light reaches direction d (unit vector from the lamp toward the viewer, model frame). */
export function coverage(name, d) {
  const c = LIGHT_COVERAGE[name];
  if (!c) return 1;
  switch (c.type) {
    case 'nav': { const a = Math.atan2(c.side * d.x, -d.z) * DEG; return soft(c.to - a) * soft(a + 2); }   // 0 = ahead, + toward its side
    case 'aft': { const a = Math.abs(Math.atan2(d.x, d.z)) * DEG; return soft(c.half - a); }                // 0 = straight back
    case 'wide': { const a = Math.atan2(c.side * d.x, -d.z) * DEG; return soft(a + 12); }                   // its own side, a little past
    case 'cone': return soft(c.half - Math.acos(clamp(-d.z, -1, 1)) * DEG);
    default: return 1;
  }
}

/** The cabin, where the eye is in a cockpit view: inside the body, within the canopy's footprint, above the floor. */
export function inCabin(p) {
  const e = (p.x / CABIN.hx) ** 2 + ((p.z - CABIN.zc) / CABIN.hz) ** 2;
  return e < 1 && p.y > 0.98 && p.y < glassY(p.x, p.z);
}
/** Solid parts of the airframe proxy (the cabin's glass counts as clear). */
export function solidAt(p) {
  const s = Math.abs(p.x);
  if (insideHull(p.x, p.y, p.z, 0.01) && !inCabin(p)) return 'fuselage';
  if (s > 0.3 && s <= WING.span) {
    const cx = (p.z - wingLE(s)) / wingChord(s);
    if (cx > 0 && cx < 1 && p.y > wingSurfaceY(s, cx, false) && p.y < wingSurfaceY(s, cx, true)) return 'wing';
  }
  const ss = s - STAB.x0;
  if (ss >= 0 && ss <= STAB.span) {
    const le = STAB.le(ss), te = ELEV.le(ss) + ELEV.chord(ss), c = te - le;
    if (p.z > le && p.z < te && Math.abs(p.y - STAB.y) < 0.5 * STAB.t * c) return 'stabilizer';
  }
  const fs = p.y - FIN.y;
  if (fs >= 0 && fs <= FIN.span) {
    const le = FIN.le(fs), te = RUDDER.le(fs) + RUDDER.chord(fs), c = te - le;
    if (p.z > le && p.z < te && Math.abs(p.x) < 0.5 * FIN.t * c) return 'fin';
  }
  return null;
}
/** What blocks the line from the lamp to the eye (null = clear). The first few cm at the lamp are its own mount. */
export function blocker(lamp, eye, { skip = 0.07, samples = 64 } = {}) {
  const dx = eye.x - lamp.x, dy = eye.y - lamp.y, dz = eye.z - lamp.z, len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  for (let i = 1; i < samples; i++) {
    const t = skip / len + (1 - skip / len) * (i / samples);
    if (t >= 1) break;
    const hit = solidAt({ x: lamp.x + dx * t, y: lamp.y + dy * t, z: lamp.z + dz * t });
    if (hit) return hit;
  }
  return null;
}

/**
 * How much of a light's halo the viewer sees: { k (0..1), cockpit (the eye is in the cabin), why }.
 * In the cockpit, lights behind the pilot (more than 100 degrees from straight ahead) are hidden by the seat backs,
 * headrests and the pilot's own head; the wingtip lights the pilot can see out of the side show only dimly.
 */
export function lightVisibility(name, lamp, eye) {
  const dx = eye.x - lamp.x, dy = eye.y - lamp.y, dz = eye.z - lamp.z, len = Math.hypot(dx, dy, dz) || 1e-9;
  const d = { x: dx / len, y: dy / len, z: dz / len };
  const cockpit = inCabin(eye);
  let k = coverage(name, d);
  if (k <= 0) return { k: 0, cockpit, why: 'outside its coverage' };
  if (cockpit) {
    const back = Math.acos(clamp(-(lamp.z - eye.z) / len, -1, 1)) * DEG;   // angle from straight ahead, seen from the seat
    if (back > 100) return { k: 0, cockpit, why: 'behind the seat' };
  }
  const b = blocker(lamp, eye);
  if (b) return { k: 0, cockpit, why: 'behind the ' + b };
  return { k, cockpit, why: '' };
}

/** Where each light's lamp is, model frame, controls at rest (the same places detailed.js and low.js use). */
export function lampPositions() {
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  return {
    navLeft: { x: -WING.span - 0.02, y: wingY(WING.span), z: tipZ(0.12) - 0.03 }, navRight: { x: WING.span + 0.02, y: wingY(WING.span), z: tipZ(0.12) - 0.03 },
    strobeLeft: { x: -WING.span - 0.01, y: wingY(WING.span) + 0.01, z: tipZ(0.58) }, strobeRight: { x: WING.span + 0.01, y: wingY(WING.span) + 0.01, z: tipZ(0.58) },
    tail: { x: 0, y: 1.48, z: 3.93 }, strobeTail: { x: 0, y: 1.64, z: 3.97 },
    beacon: { x: 0, y: FIN.y + FIN.span + 0.025, z: FIN.le(FIN.span) + BEACON_X * FIN.chord(FIN.span) },
  };
}
/** The pilot's eye (left seat) and a rear passenger's eye, model frame. */
export const EYES = { pilot: { x: -0.21, y: 1.98, z: -0.98 }, passenger: { x: 0.2, y: 1.92, z: -0.2 } };
export { finThickness, sideX };
