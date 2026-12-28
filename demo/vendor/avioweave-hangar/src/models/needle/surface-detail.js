// surface-detail.js - Needle's close-up surface layer (0.6.3): panel seams, fasteners, access plates, fuel caps,
// walkways, light wear and (0.8.1) a faint, well-kept exhaust stain behind the two exhaust stacks, as generated maps
// in the model's own uv spaces. The generic machinery (stamps, packing, finishes, shader, switch, environment map)
// lives in src/common/surface-detail.js since 0.8.1 and is re-exported here, so older imports keep working.
//
//   maps (one set per uv space, shared by every plane and level):
//     fuselage  the fuselage paint uv (shape.js paintUV: u = Z0 -> Z1, v = keel -> top), 2048 x 512
//     surface   the wing / tail / fin picture (shape.js surfaceUV atlas), 2048 x 1024
//
// Drawn in the shader over whatever paint shows (procedural pattern or mask livery), after the color, so the paint
// follows the panels. The tail number gets the same fuselage maps at its own spot, so seams pass through the letters.
// Levels: high = cavity + normals + roughness / metalness maps + soot; medium = a fainter cavity and the soot; low =
// flat finish values only. Off: the shader's branches are skipped and the environment map removed, so the paint is
// exactly the 0.6.2 look (test/browser-surface.mjs compares pixels).
import { Z0, Z1, section, WING, wingChord, wingLE, wingSurfaceY, STAB, ELEV, FIN, RUDDER, clamp } from './shape.js';
import { NOSE_END } from './livery-uv.js';
import { MAIN_PZ, MAIN_WELL, NOSE_WELL } from './wells.js';
import { field, stamp, seam, plate, ring, fastener, soft, grain, streak, packField } from '../../common/surface-detail.js';
export {
  FINISHES, FINISH_NAMES, normFinish, PART_FINISH, packField, texel, environmentTexture, ENV_INTENSITY, detailUniforms, sharedDetail,
  FINISH_COAT, CLEARCOAT, setFinishUniforms, addDetailShader, ensureDetailUv, slotTexture, surfaceDetailSwitch, SOOT_TINT,
} from '../../common/surface-detail.js';

/** The two exhaust stacks: they leave the lower cowl just ahead of its aft edge, angled down and aft (meters). */
export const EXHAUST = Object.freeze({ x: 0.25, z0: -2.84, z1: -2.66, drop: 0.075, r: 0.022, wall: 0.0025, inside: 0.03 });

// ------------------------------------------------------------------ the panel layout (meters, documented)
/** Fuselage features: z stations (m), v = keel (0) -> top (1) of the local section. Tests sample these. */
export const PANEL = Object.freeze({
  firewall: NOSE_END,                                     // the cowl's aft edge (firewall seam), full height
  cowlSplit: { v: 0.52, z0: Z0 + 0.06, z1: NOSE_END },    // upper / lower cowl split line
  cowlFasteners: 0.12,                                    // quarter-turn fasteners every 12 cm along split and firewall
  oilDoor: { z0: -3.2, z1: -2.95, v0: 0.7, v1: 0.88 },
  buttLines: [0.35, 1.6, 2.35, 3.3],                      // fuselage skin butt joints, full height (1.6 runs under the tail number)
  lapLine: { v: 0.38, z0: NOSE_END, z1: Z1 - 0.15 },      // the side skin's lap joint
  tailPlate: { z0: 2.8, z1: 3.0, v0: 0.24, v1: 0.4 },     // tail cone inspection plate
  step: { z0: 0.08, z1: 0.3, v0: 0.17, v1: 0.27 },        // step plate below the wing root's trailing edge (rough)
  handle: { z0: 0.45, z1: 0.6, v0: 0.7, v1: 0.77 },       // recessed hand-hold plate
  antennaTop: { z0: 0.8, z1: 1.02, v0: 0.976, v1: 1 },    // antenna base plates (bare metal)
  antennaBelly: { z0: 1.33, z1: 1.47, v0: 0, v1: 0.03 },
  staticPort: { z: 2.6, v: 0.5, r: 0.013 },               // static port (metal ring) on both sides
  rootFairing: { z0: WING.rootLE - 0.05, z1: WING.rootLE + WING.rootChord + 0.05 },   // wing-root fairing edge
  exhaustStain: { z0: -2.7, z1: -1.25, v0: 0.0, v1: 0.3, amount: 0.5 },   // 0.8.1: soot streaks aft of the stacks
});
/** Wing / tail / fin features: s = span from the center line (m), c = chord fraction (leading 0 -> trailing 1). */
export const WING_PANEL = Object.freeze({
  ribLines: [1.55, 2.65, 3.75],                           // chordwise skin joints, top and bottom, LE -> hinge line
  sparLine: 0.27,                                         // spanwise joint over the main spar (faint)
  rootSeam: WING.root + 0.06,                             // wing-root fairing seam
  fuelCap: { s: 1.95, c: 0.24, r: 0.04 },                 // top only, metal rim, light grime round it
  plates: [{ s: 1.2, c: 0.46 }, { s: 2.25, c: 0.46 }, { s: 3.45, c: 0.42 }],   // underside inspection plates, r 6 cm
  walkway: { s0: WING.root + 0.03, s1: 0.78, c0: 0.22, c1: 0.68 },            // non-slip walkway, top
  stabRib: 0.85, finRib: 0.62,                            // stabilizer / fin chordwise joints (s in m)
});

// ------------------------------------------------------------------ uv of a point in each space
const insetUV = (x) => clamp(x, 0.002, 0.998);
const piece = (z, le, hinge, te, split) => (z < hinge ? split * clamp((z - le) / (hinge - le)) : split + (1 - split) * clamp((z - hinge) / (te - hinge)));
export const fuselageUV = (z, v) => [(z - Z0) / (Z1 - Z0), v];
/** Wing atlas uv for span s, chord fraction c; upper or lower picture (the lower one is mirrored, shape.js). */
export function wingUV(s, c, upper) {
  const u = insetUV(s / WING.span) * 0.5;
  return [upper ? u : 1 - u, insetUV(c) * 0.5];
}
export function stabUV(s, c) {   // c along the whole chord (stab + elevator)
  const z = STAB.le(s) + c * (ELEV.le(s) + ELEV.chord(s) - STAB.le(s)), h = ELEV.le(s);
  return [insetUV(s / STAB.span) * 0.5, 0.5 + insetUV(piece(z, STAB.le(s), h, h + ELEV.chord(s), 0.6)) * 0.5];
}
export function finUV(s, c) {
  const z = FIN.le(s) + c * (RUDDER.le(s) + RUDDER.chord(s) - FIN.le(s)), h = RUDDER.le(s);
  return [0.5 + insetUV(s / FIN.span) * 0.5, 0.5 + insetUV(piece(z, FIN.le(s), h, h + RUDDER.chord(s), 0.64)) * 0.5];
}

// ------------------------------------------------------------------ fuselage maps
const FUSE_W = 2048, FUSE_H = 512;
const FUSE_LEN = Z1 - Z0;
const heightAt = (z) => { const q = section(z); return q.top - q.bot; };
/** Height field and the rest for the fuselage (paint uv). Exported for tests. */
export function fuselageField(W = FUSE_W, H = FUSE_H) {
  const F = field(W, H), mU = FUSE_LEN, U = (z) => (z - Z0) / FUSE_LEN;
  const vline = (z, v0 = 0, v1 = 1, depth = 1) => seam(F, [U(z), v0], [U(z), v1], mU, heightAt(z), depth);
  const hline = (v, z0, z1, depth = 1) => { const n = Math.max(1, Math.ceil((z1 - z0) / 0.25)); for (let k = 0; k < n; k++) { const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n; seam(F, [U(a), v], [U(b), v], mU, heightAt((a + b) / 2), depth); } };
  const P = PANEL;
  // cowl: firewall seam, split line, oil door, quarter-turn fasteners (bare stainless heads)
  vline(P.firewall);
  hline(P.cowlSplit.v, P.cowlSplit.z0, P.cowlSplit.z1);
  for (let z = P.cowlSplit.z0 + 0.06; z < P.cowlSplit.z1 - 0.03; z += P.cowlFasteners) fastener(F, U(z), P.cowlSplit.v + 0.012, mU, heightAt(z), { metal: true });
  for (let v = 0.08; v < 0.97; v += P.cowlFasteners / heightAt(P.firewall)) fastener(F, U(P.firewall - 0.02), v, mU, heightAt(P.firewall), { metal: true });
  { const o = P.oilDoor, zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, (o.v1 - o.v0) / 2 * h, 0.025, mU, h);
    for (const z of [o.z0 + 0.03, o.z1 - 0.03]) fastener(F, U(z), o.v1 - 0.02, mU, h, { metal: true }); }
  // fuselage skin: butt lines, lap line
  for (const z of P.buttLines) vline(z, 0, 1, 0.8);
  hline(P.lapLine.v, P.lapLine.z0, P.lapLine.z1, 0.7);
  // plates
  for (const [o, opts] of [[P.tailPlate, {}], [P.step, { rough: 0.4 }], [P.handle, { dark: 0.25 }]]) {
    const zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, (o.v1 - o.v0) / 2 * h, 0.012, mU, h, {
      fill: (i) => { if (opts.rough) F.r[i] += opts.rough * (0.75 + 0.25 * grain(i)); if (opts.dark) F.c[i] *= 1 - opts.dark; },
    });
    if (o === P.tailPlate) for (const [dz, dv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) fastener(F, U(zc + dz * ((o.z1 - o.z0) / 2 - 0.015)), (o.v0 + o.v1) / 2 + dv * ((o.v1 - o.v0) / 2 - 0.015 / h), mU, h);
  }
  // antenna base plates and the static port: bare metal
  for (const o of [P.antennaTop, P.antennaBelly]) {
    const zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, Math.max(0.006, (o.v1 - o.v0) / 2 * h), 0.006, mU, h, { fill: (i) => { F.m[i] = 1; F.r[i] = Math.max(F.r[i], 0.55); } });
  }
  { const s = P.staticPort, h = heightAt(s.z);
    stamp(F, U(s.z), s.v, mU, h, s.r * 1.4, (px, py, i) => { const d = Math.hypot(px, py); if (d < s.r) { F.m[i] = 1; F.r[i] = Math.max(F.r[i], 0.52); } if (d < s.r * 0.35) F.c[i] *= 0.55; });
    ring(F, U(s.z), s.v, s.r, mU, h, 0.6); }
  // the wing-root fairing's edge on the fuselage: just above where the wing's upper surface meets the side
  { const r = P.rootFairing, n = 24, pts = [];
    for (let k = 0; k <= n; k++) {
      const z = r.z0 + (r.z1 - r.z0) * k / n, q = section(z), cf = clamp((z - WING.rootLE) / WING.rootChord);
      const y = wingSurfaceY(WING.root, cf, true) + 0.05 * Math.sin(Math.PI * clamp((z - r.z0) / (r.z1 - r.z0)));
      pts.push([U(z), clamp((y - q.bot) / (q.top - q.bot))]);
    }
    for (let k = 0; k < n; k++) seam(F, pts[k], pts[k + 1], mU, heightAt(r.z0 + (r.z1 - r.z0) * (k + 0.5) / n), 0.7); }
  // light wear: a faint, well-kept exhaust stain (soot channel: a warm grey tint) streaking aft from each stack along
  // the belly and up the lower side as the airflow carries it; belly grime, grime by the nose gear
  { const e = P.exhaustStain, h = heightAt(e.z0), len = e.z1 - e.z0;
    streak(F, U(e.z0), e.v0 + 0.03, mU, h, { len, w0: 0.06, w1: 0.2, drift: (e.v1 - e.v0) * h * 0.7, amount: e.amount, lanes: 3, rough: 0.03, seed: 1, fade: 0.9 });
    streak(F, U(e.z0 + 0.05), e.v0 + 0.06, mU, h, { len: len * 0.7, w0: 0.025, w1: 0.07, drift: (e.v1 - e.v0) * h * 0.5, amount: e.amount * 0.35, lanes: 2, rough: 0.02, seed: 4 }); }
  soft(F, 0.5, 0.0, mU, heightAt(0), FUSE_LEN, (px, py) => Math.max(0, 1 - Math.abs(py) / 0.06), { dark: 0.04, rough: 0.08 });
  { const zc = (NOSE_WELL.za + NOSE_WELL.zb) / 2, h = heightAt(zc), half = (NOSE_WELL.zb - NOSE_WELL.za) / 2 + 0.1;
    soft(F, U(zc), 0.0, mU, h, half, (px, py) => Math.max(0, 1 - Math.abs(px) / half) * Math.max(0, 1 - Math.abs(py) / 0.14), { dark: 0.05, rough: 0.1 }); }
  return F;
}

// ------------------------------------------------------------------ wing / tail / fin maps
const SURF_W = 2048, SURF_H = 1024;
/** Height field and the rest for the wing atlas (surfaceUV layout). Exported for tests. */
export function surfaceField(W = SURF_W, H = SURF_H) {
  const F = field(W, H), WP = WING_PANEL;
  // meters per atlas unit: a region is half the atlas each way
  const mWing = (s) => [2 * WING.span, 2 * wingChord(s)];
  const wseg = (s0, c0, s1, c1, upper, depth = 1) => {
    const n = Math.max(1, Math.ceil(Math.hypot(s1 - s0, (c1 - c0) * wingChord(s0)) / 0.2));
    for (let k = 0; k < n; k++) {
      const a = [s0 + (s1 - s0) * k / n, c0 + (c1 - c0) * k / n], b = [s0 + (s1 - s0) * (k + 1) / n, c0 + (c1 - c0) * (k + 1) / n];
      const [mu, mv] = mWing((a[0] + b[0]) / 2);
      seam(F, wingUV(a[0], a[1], upper), wingUV(b[0], b[1], upper), mu, mv, depth);
    }
  };
  for (const upper of [true, false]) {
    for (const s of WP.ribLines) wseg(s, 0.002, s, 0.74, upper, 0.8);          // to the flap / aileron hinge line
    wseg(WING.root, WP.sparLine, WING.tipStart, WP.sparLine, upper, 0.45);
    wseg(WP.rootSeam, 0.0, WP.rootSeam, 0.998, upper, 0.8);
  }
  // fuel cap (top): a raised cap with a bare metal rim and a little grime round it
  { const f = WP.fuelCap, [u, v] = wingUV(f.s, f.c, true), [mu, mv] = mWing(f.s);
    stamp(F, u, v, mu, mv, f.r * 2.2, (px, py, i) => {
      const d = Math.hypot(px, py);
      if (d < f.r) { F.h[i] += 0.5 * (1 - d / f.r); F.r[i] = Math.max(F.r[i], 0.5); }
      if (d > f.r * 0.72 && d < f.r) F.m[i] = 1;
      if (d >= f.r && d < f.r * 2.2) { const k = 1 - (d - f.r) / (f.r * 1.2); F.c[i] *= 1 - 0.06 * k; F.r[i] += 0.1 * k; }
    });
    ring(F, u, v, f.r, mu, mv, 0.9); }
  // underside inspection plates: a round seam and six screws (painted)
  for (const p of WP.plates) {
    const [u, v] = wingUV(p.s, p.c, false), [mu, mv] = mWing(p.s), r = 0.06;
    ring(F, u, v, r, mu, mv);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; fastener(F, u + Math.cos(a) * (r - 0.012) / mu * (1), v + Math.sin(a) * (r - 0.012) / mv, mu, mv); }
  }
  // non-slip walkway on the wing root (top): rough and a touch darker, with grit
  { const w = WP.walkway, sc = (w.s0 + w.s1) / 2, cc = (w.c0 + w.c1) / 2, [u, v] = wingUV(sc, cc, true), [mu, mv] = mWing(sc);
    const hx = (w.s1 - w.s0) / 2, hy = (w.c1 - w.c0) / 2 * wingChord(sc);
    plate(F, u, v, hx, hy, 0.01, mu, mv, { fill: (i) => { F.r[i] += 0.42 + 0.08 * grain(i); F.c[i] *= 0.95 - 0.03 * grain(i + 7); } }); }
  // grime under the wing round the main wheel well
  { const b = MAIN_WELL.bay, sc = (b.x0 + b.x1) / 2, cc = (MAIN_PZ - wingLE(sc)) / wingChord(sc), [u, v] = wingUV(sc, cc, false), [mu, mv] = mWing(sc);
    soft(F, u, v, mu, mv, 0.5, (px, py) => Math.max(0, 1 - Math.hypot(px / 0.5, py / 0.45)), { dark: 0.05, rough: 0.12 }); }
  // stabilizer and fin: a chordwise joint each, and a small plate on the stabilizer
  { const s = WP.stabRib, n = 6;
    for (let k = 0; k < n; k++) { const a = stabUV(s, 0.6 * k / n), b = stabUV(s, 0.6 * (k + 1) / n); seam(F, a, b, 2 * STAB.span, 2 * STAB.chord(s), 0.8); }
    const [u, v] = stabUV(0.35, 0.3); ring(F, u, v, 0.035, 2 * STAB.span, 2 * STAB.chord(0.35)); }
  { const s = WP.finRib, n = 6;
    for (let k = 0; k < n; k++) { const a = finUV(s, 0.6 * k / n), b = finUV(s, 0.6 * (k + 1) / n); seam(F, a, b, 2 * FIN.span, 2 * FIN.chord(s), 0.8); } }
  return F;
}

let cache = null;
/** The shared map sets { fuselage, surface } (made once). */
export function detailMaps() {
  if (!cache) cache = { fuselage: packField(fuselageField()), surface: packField(surfaceField()) };
  return cache;
}
