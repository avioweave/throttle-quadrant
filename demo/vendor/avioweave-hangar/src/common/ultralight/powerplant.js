// powerplant.js (0.6.8) - the ultralight engine unit shared by Bobbin's paramotor and (next) the trike: a small
// two-stroke with cooling fins and exhaust, a reduction drive up to the propeller shaft, a two-blade propeller with
// its blur disc, and, for a back-pack paramotor, the frame, carabiner arms, fuel tank and a segmented cage with net.
//
// Every structural part records its centerline and radius in `structure` ({ kind: 'ring' | 'segment' | 'poly' }) so
// tests measure exact contact (the frame is one connected piece) and propeller clearance (nothing within 5 cm).
// Real paramotors (public specs, e.g. typical 80-200 cc units): 110-140 cm propellers, 125-150 cm cages in two to
// four hoop segments joined by sleeves, reduction 2.5-3.5 : 1 by belt or gears.
import * as THREE from 'three';
import { placeBetween } from './rig.js';

const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * opts: { parent, mesh(geo, mat, parent, name), M (materials: frame, cage, engine, metal, tank, blade),
 *         D: { simple, cage: { tube, spokes, rings } }, C (prop center), propR, cageR, hang: { x, y, z } (carabiners),
 *         backpack: true (frame, arms, tank, cage), engine: 'paramotor' | 'trike' (0.6.9: a two-cylinder
 *         liquid-cooled block at `engineAt`, size [w, h, d], with radiator, exhaust and a gearbox behind it) }
 * Returns { structure, cage: { parts }, prop, disc, discMat, propRing, pose({ propAngle, propBlur, demoArc }) }.
 */
export function buildPowerplant({ parent, mesh, M, D, C, propR = 0.62, cageR = 0.7, hang, backpack = true, engine = 'paramotor', engineAt = null, engineSize = [0.44, 0.34, 0.36] }) {
  const structure = [], cage = { parts: [] };
  const add = (part) => { structure.push(part); return part; };
  const tube = (pts, r, mat, name, segs = 12) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    mesh(new THREE.TubeGeometry(curve, D.simple ? 3 : segs, r, D.simple ? 3 : 6), mat, parent, name);
    add({ kind: 'poly', name, pts: curve.getPoints(48), r });
  };
  const rod = (a, b, r, mat, name, sides = 6, list = null) => {
    const m = mesh(new THREE.CylinderGeometry(r, r, 1, D.simple ? 4 : sides), mat, parent, name); placeBetween(m, a, b);
    const part = add({ kind: 'segment', name, a: a.clone(), b: b.clone(), r }); if (list) list.push(part);
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (backpack) {
    // frame: two uprights, two cross tubes, a ring the cage spokes bolt to, and the arms forward to the carabiners
    for (const side of [-1, 1]) {
      tube([V(side * 0.2, 0.74, 0.36), V(side * 0.2, 1.2, 0.38), V(side * 0.18, 1.66, 0.36)], 0.015, M.frame, 'frame');
      tube([V(side * 0.2, 1.05, 0.365), V(side * 0.3, 1.2, 0.18), V(side * 0.26, 1.42, 0.04), V(side * hang.x, hang.y, hang.z)], 0.014, M.frame, 'arm');
    }
    rod(V(-0.2, 0.9, 0.372), V(0.2, 0.9, 0.372), 0.013, M.frame, 'frame-cross');
    rod(V(-0.2, 1.5, 0.37), V(0.2, 1.5, 0.37), 0.013, M.frame, 'frame-cross');
    const hub = new THREE.TorusGeometry(0.2, 0.012, D.simple ? 3 : 6, D.simple ? 6 : 32); hub.translate(C.x, C.y, 0.38);
    mesh(hub, M.frame, parent, 'cage-mount-ring'); add({ kind: 'ring', name: 'cage-mount-ring', c: V(C.x, C.y, 0.38), R: 0.2, r: 0.012 });
  }
  if (engine === 'trike') {
    // (0.6.9) a trike's engine: a two-cylinder, liquid-cooled two-stroke of about 50-65 hp (0.45 m wide), cylinders
    // up, a radiator below, the exhaust curling under it, a reduction gearbox at the back driving the prop shaft
    const E = engineAt, [w, h, d] = engineSize;
    const box = (sx, sy, sz, at, mat, name) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(at.x, at.y, at.z); mesh(g, mat, parent, name); add({ kind: 'box', name, c: at.clone(), half: V(sx / 2, sy / 2, sz / 2) }); };
    box(w, h * 0.55, d, V(E.x, E.y - h * 0.2, E.z), M.engine, 'engine');                        // crankcase
    for (const x of [-0.11, 0.11]) {                                                              // two cylinders and heads
      const cy = new THREE.CylinderGeometry(0.075, 0.08, h * 0.45, D.simple ? 6 : 14); cy.translate(E.x + x, E.y + h * 0.25, E.z); mesh(cy, M.engine, parent, 'cylinder');
      add({ kind: 'segment', name: 'cylinder', a: V(E.x + x, E.y + h * 0.03, E.z), b: V(E.x + x, E.y + h * 0.47, E.z), r: 0.08 });
      if (!D.simple) for (let k = 0; k < 4; k++) { const fin = new THREE.BoxGeometry(0.17, 0.01, 0.17); fin.translate(E.x + x, E.y + h * 0.18 + k * 0.035, E.z); mesh(fin, M.engine, parent, 'cylinder-fin'); }
    }
    box(w * 0.8, 0.05, d * 0.7, V(E.x, E.y - h * 0.475 - 0.024, E.z), M.metal, 'radiator');   // (under the crankcase, touching it)
    const gz = E.z + d / 2, pz = C.z - 0.02;
    rod(V(E.x, C.y, gz), V(E.x, C.y, gz + 0.1), 0.085, M.engine, 'gearbox', 14);                // reduction gearbox, inline
    if (!D.simple) {
      const ex = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(E.x - 0.11, E.y - h * 0.1, E.z - d / 2), V(E.x - 0.16, E.y - h * 0.55, E.z - d / 2 - 0.05), V(E.x + 0.12, E.y - h * 0.62, E.z - d / 2 - 0.02), V(E.x + 0.2, E.y - h * 0.5, E.z + d / 2)]), 16, 0.03, 8);
      mesh(ex, M.metal, parent, 'exhaust');
    }
    rod(V(C.x, C.y, gz + 0.1), V(C.x, C.y, pz), 0.04, M.metal, 'prop-hub', 12);
  } else {
    // engine low on the frame (cylinder axis along the thrust line), its mount, the reduction drive up to the shaft
    const EY = C.y - 0.2;
    const eng = new THREE.CylinderGeometry(0.1, 0.11, 0.2, D.simple ? 6 : 16); eng.rotateX(Math.PI / 2); eng.translate(0, EY, 0.47); mesh(eng, M.engine, parent, 'engine');
    add({ kind: 'segment', name: 'engine', a: V(0, EY, 0.37), b: V(0, EY, 0.57), r: 0.1 });
    if (backpack) rod(V(0, 0.9, 0.372), V(0, EY - 0.09, 0.44), 0.025, M.frame, 'engine-mount');
    rod(V(0, EY - 0.04, 0.6), V(0, C.y + 0.04, 0.6), 0.045, M.engine, 'reduction-drive', 10);
    if (!D.simple) {
      for (let k = 0; k < 5; k++) { const fin = new THREE.BoxGeometry(0.26, 0.012, 0.12); fin.translate(0, EY + 0.09 + k * 0.022, 0.46); mesh(fin, M.engine, parent, 'cylinder-fin'); }
      const ex = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.08, EY - 0.06, 0.5), V(0.22, EY - 0.2, 0.5), V(0.18, EY - 0.32, 0.56)]), 10, 0.025, 8);
      mesh(ex, M.metal, parent, 'exhaust');
    }
    if (backpack) { const tank = new THREE.BoxGeometry(0.34, 0.16, 0.2, 1, 1, 1); tank.translate(0, 0.76, 0.42); mesh(tank, M.tank, parent, 'fuel-tank'); }
    rod(V(C.x, C.y, 0.56), V(C.x, C.y, C.z - 0.02), 0.045, M.metal, 'prop-hub', 12);
  }

  if (backpack) {
    // the cage: nothing enters the propeller's disc (0.6.3). The main hoop rings the prop plane 8 cm outside the tips,
    // in four segments joined by sleeves (0.6.8, as real cages pack down); spokes from the frame's mount ring to a
    // front ring ahead of the prop plane; straight struts join front ring, hoop and rear ring; the net is on the rear
    // ring, 16 cm behind the blades.
    const ZP = C.z - 0.02, ZF = ZP - 0.14, ZR = ZP + 0.16;
    const ring = (z, r, name, arcs = 1) => {
      for (let k = 0; k < arcs; k++) {
        const g = new THREE.TorusGeometry(cageR, r, D.simple ? 3 : 6, Math.max(3, Math.round(D.cage.tube / arcs)), Math.PI * 2 / arcs - (arcs > 1 ? 0.012 : 0));
        g.rotateZ(k * Math.PI * 2 / arcs + Math.PI / 4 + (arcs > 1 ? 0.006 : 0)); g.translate(C.x, C.y, z); mesh(g, M.cage, parent, arcs > 1 ? `${name}-segment` : name);
      }
      const part = add({ kind: 'ring', name, c: V(C.x, C.y, z), R: cageR, r }); cage.parts.push(part);
    };
    ring(ZP, 0.016, 'cage-hoop', D.simple ? 1 : 4);
    if (!D.simple) {
      // the sleeves over the hoop joints (at 45, 135, 225, 315 degrees)
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * Math.PI / 2, p = V(C.x + Math.cos(a) * cageR, C.y + Math.sin(a) * cageR, ZP), t = V(-Math.sin(a), Math.cos(a), 0).multiplyScalar(0.035);
        rod(p.clone().sub(t), p.clone().add(t), 0.022, M.metal, 'cage-sleeve', 8, cage.parts);
      }
      ring(ZF, 0.011, 'cage-ring-front'); ring(ZR, 0.011, 'cage-ring-rear');
    }
    for (let k = 0; k < D.cage.spokes; k++) {
      const a = k / D.cage.spokes * Math.PI * 2, at = (r, z) => V(C.x + Math.cos(a) * r, C.y + Math.sin(a) * r, z);
      rod(at(0.2, 0.38), at(cageR, ZF), 0.008, M.cage, 'cage-spoke', 4, cage.parts);
      rod(at(cageR, ZF), at(cageR, D.simple ? ZP : ZR), 0.007, M.cage, 'cage-strut', 4, cage.parts);   // (low: spokes and struts meet without the front ring)
    }
    if (D.cage.rings.length) {
      const pts = [];
      for (const r of D.cage.rings) for (let k = 0; k < 48; k++) {
        const a0 = k / 48 * Math.PI * 2, a1 = (k + 1) / 48 * Math.PI * 2;
        pts.push(C.x + Math.cos(a0) * r, C.y + Math.sin(a0) * r, ZR, C.x + Math.cos(a1) * r, C.y + Math.sin(a1) * r, ZR);
      }
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; pts.push(C.x + Math.cos(a) * 0.12, C.y + Math.sin(a) * 0.12, ZR, C.x + Math.cos(a) * cageR, C.y + Math.sin(a) * cageR, ZR); }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const net = new THREE.LineSegments(ng, new THREE.LineBasicMaterial({ color: 0x9aa1a9, transparent: true, opacity: 0.55 })); net.name = 'cage-net'; parent.add(net);
      for (let i = 0; i < pts.length; i += 6) cage.parts.push({ kind: 'segment', name: 'cage-net', a: V(pts[i], pts[i + 1], pts[i + 2]), b: V(pts[i + 3], pts[i + 4], pts[i + 5]), r: 0.002 });
    }
  }

  // propeller: two slim tapered, twisted blades along +x / -x, a blur disc, and the demo's arc ring
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.copy(C).add(V(0, 0, -0.02)); parent.add(prop);
  {
    const st = D.simple ? 2 : 8, pos = [], idx = [];
    for (let i = 0; i <= st; i++) {
      const k = propR / 0.62, r = lerp(0.05, propR, i / st), ch = lerp(0.09, 0.04, i / st) * Math.min(1.5, k), tw = lerp(30, 10, i / st) * DEG;
      for (const [cx, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { const lz = cx * ch, ly = (t - 0.5) * 0.012; pos.push(r, ly * Math.cos(tw) - lz * Math.sin(tw), ly * Math.sin(tw) + lz * Math.cos(tw)); }
    }
    for (let i = 0; i < st; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    for (const turn of [0, Math.PI]) { const b = new THREE.Mesh(g, M.blade); b.name = 'prop-blade'; b.rotation.z = turn; b.material.side = THREE.DoubleSide; prop.add(b); }
  }
  const discMat = new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.06, propR, D.simple ? 12 : 40), discMat); disc.name = 'prop-disc'; disc.position.copy(prop.position); disc.visible = false; disc.userData.keep = true; parent.add(disc);
  const propRing = new THREE.Mesh(new THREE.TorusGeometry(propR, 0.012, 4, D.simple ? 12 : 48), new THREE.MeshBasicMaterial({ color: 0xff8c1a, toneMapped: false, transparent: true, opacity: 0.9 }));
  propRing.name = 'prop-arc'; propRing.position.copy(prop.position); propRing.visible = false; propRing.userData.keep = true; parent.add(propRing);

  function pose({ propAngle = 0, propBlur = 0, demoArc = false }) {
    prop.rotation.z = -propAngle;
    prop.children.forEach((b) => { b.visible = propBlur < 0.97; });
    M.blade.opacity = 1 - 0.8 * propBlur;
    disc.visible = propBlur > 0.01; discMat.opacity = 0.45 * propBlur;
    propRing.visible = demoArc;
  }
  return { structure, cage, prop, disc, discMat, propRing, pose };
}

/** Exact distance from a point to a recorded structure part's surface (negative = inside it). */
export function partDistance(part, p) {
  if (part.kind === 'ring') { const q = p.clone().sub(part.c); return Math.hypot(Math.hypot(q.x, q.y) - part.R, q.z) - part.r; }
  const seg = (a, b) => { const ab = b.clone().sub(a), t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()))); return a.clone().addScaledVector(ab, t).distanceTo(p); };
  if (part.kind === 'segment') return seg(part.a, part.b) - part.r;
  if (part.kind === 'box') { const q = p.clone().sub(part.c), o = V3(Math.max(0, Math.abs(q.x) - part.half.x), Math.max(0, Math.abs(q.y) - part.half.y), Math.max(0, Math.abs(q.z) - part.half.z)); return o.length() || -Math.min(part.half.x - Math.abs(q.x), part.half.y - Math.abs(q.y), part.half.z - Math.abs(q.z)); }
  let d = Infinity; for (let i = 0; i + 1 < part.pts.length; i++) d = Math.min(d, seg(part.pts[i], part.pts[i + 1])); return d - part.r;
}
/** Points along a part's centerline, about `step` meters apart. */
export function partSamples(part, step = 0.004) {
  const out = [];
  if (part.kind === 'ring') { const n = Math.ceil(part.R * Math.PI * 2 / step); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; out.push(part.c.clone().add(new THREE.Vector3(Math.cos(a) * part.R, Math.sin(a) * part.R, 0))); } return out; }
  if (part.kind === 'box') { const o = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) o.push(part.c.clone().add(V3(x * part.half.x, y * part.half.y, z * part.half.z))); return o; }
  const chain = part.kind === 'segment' ? [part.a, part.b] : part.pts;
  for (let i = 0; i + 1 < chain.length; i++) { const n = Math.max(1, Math.ceil(chain[i].distanceTo(chain[i + 1]) / step)); for (let k = 0; k < n; k++) out.push(chain[i].clone().lerp(chain[i + 1], k / n)); }
  out.push(chain[chain.length - 1].clone());
  return out;
}
