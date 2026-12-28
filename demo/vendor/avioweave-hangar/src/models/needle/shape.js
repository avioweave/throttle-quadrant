// shape.js - Needle's shape as numbers and small geometry helpers: the body's cross-sections, the wing and tail
// airfoils, where the moving surfaces are cut out, and a few mesh builders (loft, surface patch) shared by every
// level of detail. No materials, no page access.
//
// Model frame: meters, nose toward -Z, up +Y, right wing +X.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ fuselage stations (z, keel y, top y, half width)
export const Z0 = -3.9, Z1 = 3.9;     // just behind the spinner .. the tail end (the paint's u = 0 .. 1)
export const STATIONS = [
  [-3.9, 0.98, 1.52, 0.40], [-3.5, 0.86, 1.64, 0.50], [-2.9, 0.80, 1.71, 0.56], [-2.2, 0.78, 1.74, 0.58],
  [-1.2, 0.78, 1.75, 0.58], [-0.2, 0.81, 1.74, 0.55], [0.8, 0.90, 1.69, 0.47], [1.8, 1.01, 1.62, 0.36],
  [2.8, 1.12, 1.55, 0.24], [3.5, 1.19, 1.49, 0.15], [3.9, 1.23, 1.45, 0.09],
];
/** The body's cross-section at length station z: keel y, top y and half width (a smooth curve through STATIONS). */
export function section(z) {
  const S = STATIONS, n = S.length;
  z = clamp(z, Z0, Z1);
  let i = 0;
  while (i < n - 2 && z > S[i + 1][0]) i++;
  const t = (z - S[i][0]) / (S[i + 1][0] - S[i][0]);
  const p = (k) => S[Math.max(0, Math.min(n - 1, k))];
  const cr = (c) => {
    const a = p(i - 1)[c], b = p(i)[c], d = p(i + 1)[c], e = p(i + 2)[c];
    return 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (-a + 3 * b - 3 * d + e) * t * t * t);
  };
  return { bot: cr(1), top: cr(2), hw: cr(3) };
}
export const EXP = 2.6;   // superellipse exponent of the body's cross-section (2 = ellipse, higher = boxier)
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);
/** A point on the body's skin at station z and angle theta (0 = right side, PI/2 = top), pushed out by `grow`. */
export function bodyPoint(z, theta, grow = 0) {
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  return new THREE.Vector3(spow(Math.cos(theta), 2 / EXP) * (q.hw + grow), cy + spow(Math.sin(theta), 2 / EXP) * (hh + grow), z);
}
/** x of the body's side surface at (z, y), on the right (+x) side. */
export function sideX(z, y) {
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  const s = clamp((y - cy) / hh, -1, 1);
  return q.hw * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), EXP)), 1 / EXP);
}
/** y of the body's top surface at (x, z). */
export function topY(x, z) {
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  return cy + hh * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / q.hw), EXP)), 1 / EXP);
}
/** Paint uv for the fuselage (see livery.js): u along the length, v keel -> top of the local section. */
export function paintUV(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), q = section(z);
    uv[i * 2] = (z - Z0) / (Z1 - Z0); uv[i * 2 + 1] = clamp((p.getY(i) - q.bot) / (q.top - q.bot));
  }
  return uv;
}

// ------------------------------------------------------------------ cabin and canopy
// The opening in the top skin (an ellipse in plan: center z, half width, half length) and the cabin's length.
export const CABIN = { zc: -1.0, hx: 0.43, hz: 1.13, za: -2.12, zb: 0.12 };
// The canopy is part of an ellipsoid: center (0, CANOPY.y, CABIN.zc), half sizes rx, ry, rz.
export const CANOPY = { y: 1.56, rx: 0.48, ry: 0.68, rz: 1.25 };   // a tall clear bubble
export const glassY = (x, z) => CANOPY.y + CANOPY.ry * Math.sqrt(Math.max(0, 1 - (x / CANOPY.rx) ** 2 - ((z - CABIN.zc) / CANOPY.rz) ** 2));
/** Where the glass meets the skin, at angle f around the canopy (0 = right side, PI/2 = toward the tail). */
export function canopyEdge(f) {
  const at = (t) => [CANOPY.rx * t * Math.cos(f), CABIN.zc + CANOPY.rz * t * Math.sin(f)];
  let lo = 0, hi = 1;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2, [x, z] = at(m); glassY(x, z) > topY(x, z) ? lo = m : hi = m; }
  const [x, z] = at(lo);
  return new THREE.Vector3(x, topY(x, z), z);
}
export const CANOPY_TOP = CANOPY.y + CANOPY.ry;   // the hinge line of the two gull-wing cabin doors

// ------------------------------------------------------------------ nose
// the spinner (round, bulbous; base at the cowl front) and the two cowl intakes beside it
export const SPINNER = { r: 0.205, len: 0.36 };
export const INLET = { x: 0.31, y: 1.2, w: 0.15, h: 0.1 };

// ------------------------------------------------------------------ wing and tail
export const DIHEDRAL = Math.tan(6 * Math.PI / 180);
export const WING = { y0: 0.92, rootChord: 1.7, tipChord: 1.1, rootLE: -1.45, tipLE: -1.0, span: 5.0, tipStart: 4.6, root: 0.3 };
export const wingChord = (s) => lerp(WING.rootChord, WING.tipChord, s / WING.span);
export const wingLE = (s) => lerp(WING.rootLE, WING.tipLE, s / WING.span);
export const wingY = (s) => WING.y0 + s * DIHEDRAL;
export const wingT = (s) => lerp(0.15, 0.12, s / WING.span);
// Moving surfaces: span range (s0..s1 from the center line) and the hinge's chord fraction x. The fixed wing ends
// at x - GAP/2, the moving part starts at x + GAP/2.
export const GAP = 0.02;
export const FLAP = { s0: 0.66, s1: 2.55, x: 0.75 };
export const AILERON = { s0: 2.75, s1: 4.58, x: 0.75 };
// tail: stabilizer, elevator, fin and rudder chords and leading edges (s = distance out along the surface)
export const STAB = { span: 1.65, y: 1.31, x0: 0.06, chord: (s) => lerp(0.5, 0.36, s / 1.65), le: (s) => 2.95 + s * 0.12, t: 0.1 };
export const ELEV = { chord: (s) => lerp(0.34, 0.26, s / 1.65), le: (s) => 2.95 + s * 0.12 + lerp(0.53, 0.39, s / 1.65), t: 0.09 };
export const TAB = { s0: 0.22, s1: 1.12, x: 0.6 };   // trim tab: back 40% of the left elevator's chord, inboard
// a tall fin, swept back a little
export const FIN = { span: 1.3, y: 1.42, chord: (s) => lerp(0.84, 0.46, s / 1.3), le: (s) => 2.68 + s * 0.52, t: 0.11 };
export const RUDDER = { chord: (s) => lerp(0.42, 0.3, s / 1.3), le: (s) => 2.68 + s * 0.52 + lerp(0.88, 0.5, s / 1.3), t: 0.09 };
export const stabPlace = (side) => (s, z, y) => new THREE.Vector3(side * (STAB.x0 + s), STAB.y + y, z);
export const finPlace = (s, z, x) => new THREE.Vector3(x, FIN.y + s, z);

/** A four-digit style section: thickness distribution plus a little camber; returns [upper, lower] at chord x. */
export function foil(x, t, camber = 0.02) {
  const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const m = camber, p = 0.4, yc = x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x);
  return [yc + yt, yc - yt];
}
/** Camber line height (chord units) at chord fraction x: where a hinge sits. */
export const camberY = (x, camber = 0.02) => (foil(x, 0, camber)[0]);
/** Closed loop of (x, y) chord-plane points from chord fraction `from` to `to`: upper surface back to front, then the
 * lower surface front to back. With to < 1 the loop closes with a flat face (a hinge face). n = points per surface. */
export function foilLoop(t, camber, from = 0, to = 1, n = 14) {
  const xs = Array.from({ length: n + 1 }, (_, i) => from + (to - from) * (1 - Math.cos(Math.PI * i / n)) / 2);
  const out = [];
  for (let i = n; i >= 0; i--) out.push([xs[i], foil(xs[i], t, camber)[0]]);
  // a cut-off end (a hinge face) gets its own lower corner, so the face is flat and square to the chord
  for (let i = from > 0 ? 0 : 1; i < (to < 1 ? n + 1 : n); i++) out.push([xs[i], foil(xs[i], t, camber)[1]]);
  return out;
}
/** Wing surface y at span s (>= 0) and chord fraction x: upper or lower. */
export function wingSurfaceY(s, x, upper) {
  return wingY(s) + wingChord(s) * foil(x, wingT(s))[upper ? 0 : 1];
}
/** A point on the wing's camber line (where hinges go) at span s, chord fraction x, on `side` (-1 left, 1 right). */
export const wingHingePoint = (side, s, x) => new THREE.Vector3(side * s, wingY(s) + wingChord(s) * camberY(x), wingLE(s) + x * wingChord(s));

// ------------------------------------------------------------------ mesh builders
/** An indexed tube from rings of equal length (closed around), optional end caps. Flips the winding if it came out
 * inside-out, so normals face outward whichever side it is mirrored to. */
export function loft(rings, { capStart = false, capEnd = false, uv = null } = {}) {
  const R = rings.length, N = rings[0].length, pos = [], idx = [];
  for (const ring of rings) for (const p of ring) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + (j + 1) % N, c = (i + 1) * N + j, d = (i + 1) * N + (j + 1) % N;
    idx.push(a, c, b, b, c, d);
  }
  const cap = (ring, flip) => {   // separate rim vertices so the cap keeps flat normals
    const base = pos.length / 3, ctr = new THREE.Vector3();
    ring.forEach((p) => ctr.add(p)); ctr.divideScalar(ring.length);
    for (const p of ring) pos.push(p.x, p.y, p.z);
    pos.push(ctr.x, ctr.y, ctr.z);
    for (let j = 0; j < N; j++) flip ? idx.push(base + N, base + (j + 1) % N, base + j) : idx.push(base + N, base + j, base + (j + 1) % N);
  };
  if (capStart) cap(rings[0], false);
  if (capEnd) cap(rings[R - 1], true);
  // signed volume tells whether the faces point out (measured around the shape's own center)
  const ctr = new THREE.Vector3(); for (let k = 0; k < pos.length; k += 3) ctr.add(new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]));
  ctr.divideScalar(pos.length / 3);
  let vol = 0;
  const v = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]).sub(ctr);
  for (let k = 0; k < idx.length; k += 3) vol += v(idx[k]).dot(v(idx[k + 1]).cross(v(idx[k + 2])));
  if (vol < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv(g), 2));
  g.computeVertexNormals();
  return g;
}

/** Wing rings on one side from span s0 to s1, chord fraction from..to; tipRound shrinks toward the very tip. */
export function wingRings(side, s0, s1, steps, { tipRound = false, from = 0, to = 1, n = 14 } = {}) {
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const s = lerp(s0, s1, i / steps);
    const k = tipRound ? Math.sqrt(Math.max(0.05, 1 - ((s - s0) / (s1 - s0)) ** 2)) : 1;
    const c = wingChord(s) * (tipRound ? lerp(1, 0.72, (s - s0) / (s1 - s0)) : 1), le = wingLE(s) + (wingChord(s) - c) * 0.35;
    rings.push(foilLoop(wingT(s) * k, 0.02, from, to, n).map(([x, y]) => new THREE.Vector3(side * s, wingY(s) + y * c, le + x * c)));
  }
  return rings;
}

/** A tail surface: stations along the span s0..s1 with chord along +z from le(s), placed by place(s, z, y). */
export function tailLoft({ place, s0 = 0, s1, chord, le, t, steps = 5, from = 0, to = 1, n = 14, caps = true, uv = null }) {
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const s = lerp(s0, s1, i / steps), c = chord(s);
    rings.push(foilLoop(t, 0, from, to, n).map(([x, y]) => place(s, le(s) + x * c, y * c)));
  }
  return loft(rings, { capStart: caps, capEnd: caps, uv });
}

/** A grid of points from f(u, v), u and v 0..1, with uv = (u, v). Faces point away from the body's center line
 * (or away from `center` when given). */
export function surfacePatch(f, nu = 8, nv = 8, center = null) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal, mid = Math.floor((nv / 2)) * (nu + 1) + Math.floor(nu / 2);
  const p0 = new THREE.Vector3(pos[mid * 3], pos[mid * 3 + 1], pos[mid * 3 + 2]);
  const c = center ? center.clone() : new THREE.Vector3(0, 1.25, p0.z);
  if (new THREE.Vector3(n.getX(mid), n.getY(mid), n.getZ(mid)).dot(p0.clone().sub(c)) < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

/**
 * A hinge: a group whose origin sits on the hinge line a -> b, so parts built in model coordinates are moved by -a
 * and added to it. set(radians) turns it; a positive angle moves the point `ref` toward the direction `want`
 * (worked out here, so mirrored parts never need a hand-picked sign). `origin` is the parent's own model-space
 * origin when the parent is itself a moving part (the trim tab rides on the elevator).
 */
export function makeHinge(parent, a, b, ref, want, name, origin = null) {
  const axis = b.clone().sub(a).normalize();
  const group = new THREE.Group(); group.name = name;
  group.position.copy(a); if (origin) group.position.sub(origin);
  parent.add(group);
  const r = ref.clone().sub(a), d = r.clone().applyAxisAngle(axis, 0.05).sub(r);
  const sgn = d.dot(want) >= 0 ? 1 : -1;
  const hinge = {
    group, a: a.clone(), axis, sgn, angle: 0,
    /** add a mesh whose geometry is in model coordinates */
    add(mesh) { mesh.geometry.translate(-a.x, -a.y, -a.z); group.add(mesh); return mesh; },
    set(rad) { hinge.angle = rad; group.quaternion.setFromAxisAngle(axis, sgn * rad); },
  };
  return hinge;
}

// ------------------------------------------------------------------ wing and tail paint (surface atlas uv)
// uv for the wing / tail paint picture (livery.js SURFACE_REGIONS): u = span fraction, v = chord fraction, with
// the hinge line at a fixed v in each region. Computed from the rest position, before a part is put on its hinge.
// The atlas texture is drawn with flipY = false, so uv (0, 0) is the picture's top left corner.
const piece = (z, le, hinge, te, split) => (z < hinge ? split * clamp((z - le) / (hinge - le)) : split + (1 - split) * clamp((z - hinge) / (te - hinge)));
const inset = (x) => clamp(x, 0.002, 0.998);
/** uv callback for loft(): which = 'wing' | 'tail' | 'fin'. */
export const surfaceUV = (which) => (g) => {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let u, v, ox = 0, oy = 0.5;
    if (which === 'wing') {
      const s = Math.max(0, Math.abs(x)), c = wingChord(s), le = wingLE(s), cf = clamp((z - le) / c);
      u = s / WING.span; v = cf;
      const upper = y >= wingY(s) + c * camberY(cf);
      ox = upper ? 0 : 0.5; oy = 0;
    } else if (which === 'tail') {
      const s = Math.max(0, Math.abs(x) - STAB.x0), hinge = ELEV.le(s);
      u = s / STAB.span; v = piece(z, STAB.le(s), hinge, hinge + ELEV.chord(s), 0.6);
    } else {
      const s = Math.max(0, y - FIN.y), hinge = RUDDER.le(s);
      u = s / FIN.span; v = piece(z, FIN.le(s), hinge, hinge + RUDDER.chord(s), 0.64); ox = 0.5;
    }
    // the underside region is mirrored (its tip at the atlas middle, next to the top's tip), so the wingtip cap's
    // triangles that join an upper and a lower vertex blend between two nearly equal points instead of smearing
    // across the whole atlas
    const mirror = which === 'wing' && ox === 0.5;
    uv[i * 2] = mirror ? 1 - inset(u) * 0.5 : ox + inset(u) * 0.5; uv[i * 2 + 1] = oy + inset(v) * 0.5;
  }
  return uv;
};

// ------------------------------------------------------------------ inside the body
/**
 * Is the point (x, y, z) inside the fuselage, at least `margin` meters in from the skin? Points under the canopy
 * glass (inside the cabin opening) count as inside too. Used to keep cabin parts from poking through the skin.
 */
export function insideHull(x, y, z, margin = 0) {
  if (z < Z0 || z > Z1) return false;
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  const a = q.hw - margin, b = hh - margin;
  if (a > 0 && b > 0 && Math.pow(Math.abs(x) / a, EXP) + Math.pow(Math.abs(y - cy) / b, EXP) <= 1) return true;
  const ex = x / (CABIN.hx - margin), ez = (z - CABIN.zc) / (CABIN.hz - margin);
  return y > cy && ex * ex + ez * ez < 1 && y < glassY(x, z) - margin;
}
