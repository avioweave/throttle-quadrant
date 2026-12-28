// livery-uv.js - Needle's UV islands for AeroWeave mask liveries (src/common/livery-design.js), in SOURCE coordinates:
//   wing   both wings, top and bottom (and flaps, ailerons): u = root (at the fuselage side) -> tip, v = leading -> trailing
//   wing   both stabilizers (and the elevator, trim tab): the same, root at the fuselage
//   fin    fin and rudder, both sides: u = leading -> trailing edge, v = tip -> root
//   nose   the cowling sides, from behind the spinner to the cowl's aft edge: u = forward -> aft, v = roof -> keel
//   body   the fuselage aft of the cowl: u = forward -> aft, v = roof -> keel (a side projection, so the roof and
//          belly carry the design's top and bottom rows: "extend neighboring UVs")
// Each triangle is given to one island (by its middle) and gets its own corners (the geometry is made non-indexed),
// so a seam - nose to body, stabilizer to fin, the wingtip cap's top to bottom - never blends two islands.
import * as THREE from 'three';
import { Z0, Z1, section, clamp, WING, wingChord, wingLE, STAB, ELEV, FIN, RUDDER } from './shape.js';
import { atlasUV } from '../../common/livery-design.js';

export const NOSE_END = -2.9;                       // the cowling's aft edge (the nose and body islands meet here)
const WING_ROOT_X = section(-1.0).hw;                 // the fuselage side at the wing: the wing island's root
const STAB_ROOT_X = section(3.15).hw;

/** Which island a triangle belongs to, from its middle (airplane coordinates). kind = 'skin' | 'surface'. */
export function islandOf(kind, x, y, z) {
  if (kind === 'skin') return z < NOSE_END ? 'nose' : 'body';
  if (z > 2.5 && Math.abs(x) < 0.16 && y > FIN.y - 0.03) return 'fin';
  if (z > 2.5) return 'stab';
  return 'wing';
}
/** Source (asset, u, v) of a point on an island. */
export function islandUV(island, x, y, z) {
  const q = (zz) => section(zz), vside = (zz) => { const s = q(zz); return clamp((s.top - y) / (s.top - s.bot)); };
  switch (island) {
    case 'nose': return ['nose', clamp((z - Z0) / (NOSE_END - Z0)), vside(z)];
    case 'body': return ['body', clamp((z - NOSE_END) / (Z1 - NOSE_END)), vside(z)];
    case 'wing': {
      const s = Math.abs(x);
      return ['wing', clamp((s - WING_ROOT_X) / (WING.span - WING_ROOT_X)), clamp((z - wingLE(s)) / wingChord(s))];
    }
    case 'stab': {
      const s = clamp(Math.abs(x) - STAB.x0, 0, STAB.span), le = STAB.le(s), te = ELEV.le(s) + ELEV.chord(s);
      return ['wing', clamp((Math.abs(x) - STAB_ROOT_X) / (STAB.x0 + STAB.span - STAB_ROOT_X)), clamp((z - le) / (te - le))];
    }
    default: {   // fin
      const s = clamp(y - FIN.y, 0, FIN.span), le = FIN.le(s), te = RUDDER.le(s) + RUDDER.chord(s);
      return ['fin', clamp((z - le) / (te - le)), 1 - s / FIN.span];
    }
  }
}
/** The source spot for a point (both steps above): { island, asset, u, v }. */
export function liverySpot(kind, x, y, z) {
  const island = islandOf(kind, x, y, z), [asset, u, v] = islandUV(island, x, y, z);
  return { island, asset, u, v };
}

/**
 * Give every mesh under `root` whose material is marked (material.userData.livery = 'skin' | 'surface') a
 * `liveryUv` attribute (mask atlas coordinates), worked out in root's frame with the moving parts at rest.
 * Done once per level, the first time a design is shown.
 */
export function addLiveryUV(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4();
  const seen = new Set(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.traverse((m) => {
    const kind = m.isMesh && m.material?.userData?.livery;
    if (!kind || m.geometry.attributes.liveryUv) return;
    let g = m.geometry;
    if (seen.has(g)) g = g.clone();
    if (g.index) g = g.toNonIndexed();
    if (g !== m.geometry) m.geometry = g;
    seen.add(g);
    rel.multiplyMatrices(inv, m.matrixWorld);
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i + 2 < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(rel); b.fromBufferAttribute(p, i + 1).applyMatrix4(rel); c.fromBufferAttribute(p, i + 2).applyMatrix4(rel);
      const island = islandOf(kind, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
      [a, b, c].forEach((v, k) => { const [asset, u, w] = islandUV(island, v.x, v.y, v.z), t = atlasUV(asset, u, w); uv[(i + k) * 2] = t[0]; uv[(i + k) * 2 + 1] = t[1]; });
    }
    g.setAttribute('liveryUv', new THREE.BufferAttribute(uv, 2));
  });
}

/** Where the registration goes for a body ID rectangle [u0, v0, u1, v1] (source body coordinates): z span, center v, height. */
export function marksPlacement(rect, aspect = 7.7) {
  const [u0, v0, u1, v1] = rect, zAt = (u) => NOSE_END + u * (Z1 - NOSE_END);
  const zc = zAt((u0 + u1) / 2), s = section(zc), len = zAt(u1) - zAt(u0), tall = (v1 - v0) * (s.top - s.bot);
  const h = Math.min(tall * 0.62, (len * 0.86) / aspect);
  return { za: zc - (h * aspect) / 2, zb: zc + (h * aspect) / 2, vc: (v0 + v1) / 2, h };
}
