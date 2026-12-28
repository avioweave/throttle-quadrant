// build.js - one level of detail of Darner: the envelope (nose battens and mooring cone), four fins with rudders and
// elevators, the gondola (thick walls with windows and a door; at high detail the inside: floor, ceiling, crew and
// passenger seats, panel, elevator wheel, pedals, cabinet, a cabin light), two ducted propellers on outriggers, the
// landing wheel, lights, the registration and the people aboard (walkers drawn from walk-system data).
// Returns { group, pose(p), setLivery(livery, textures), setWalkers(list), materials, parts, anchors }.
import * as THREE from 'three';
import { ENVELOPE, TAIL_Z, radiusAt, radiusAtZ, envelopeBottom, GONDOLA, ENGINE, FIN, FIN_ANGLES, SEATS, SEAT, PANEL, CABINET, wallOpenings, wallCells } from './shape.js';
import { LIMITS } from './state.js';
import { glowSprite, dimColor } from '../needle/textures.js';
import { mergeStill } from '../needle/lod.js';

export const DARNER_DETAIL = {
  high: { around: 40, along: 56, interior: true, battens: true, figures: true, duct: 28, lens: [10, 8], glass: 0.22, merge: false, simple: false },
  medium: { around: 24, along: 30, interior: false, battens: true, figures: false, duct: 16, lens: [6, 4], glass: 0.62, merge: true, simple: false },
  low: { around: 12, along: 14, interior: false, battens: false, figures: false, duct: 8, lens: null, glass: 1, merge: true, simple: true },
};

/** Boxes gathered into one mesh per material (few draw calls). face(name, box) -> material key or null (skip). */
class BoxBatch {
  constructor(remap = (k) => k) { this.buckets = new Map(); this.boxes = []; this.remap = remap; }
  box(min, max, face, tag = '') {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const f = typeof face === 'function' ? face : () => face;
    this.boxes.push({ min, max, tag });
    const quads = {
      px: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
      nx: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      py: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
      ny: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
      pz: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      nz: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    };
    for (const [name, [a, b, c, d, n]] of Object.entries(quads)) {
      const key = this.remap(f(name)); if (!key) continue;
      if (!this.buckets.has(key)) this.buckets.set(key, { pos: [], nrm: [], uv: [] });
      const B = this.buckets.get(key);
      for (const p of [a, b, c, a, c, d]) { B.pos.push(...p); B.nrm.push(...n); }
      B.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
  }
  build(parent, M, prefix) {
    const out = {};
    for (const [key, B] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
      const m = new THREE.Mesh(g, M[key]); m.name = `${prefix}-${key}`; parent.add(m); out[key] = m;
    }
    return out;
  }
}

/** A person: legs, torso, head, hair; pose('standing' | 'seated'). Feet (standing) or hips (seated) at the origin. */
function makeFigure(M, coat, seg = 10) {
  const g = new THREE.Group(); g.name = 'figure';
  const add = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; g.add(m); return m; };
  const thighs = add(new THREE.BoxGeometry(0.34, 0.15, 0.46), M.pants, 'thighs');
  const shins = add(new THREE.BoxGeometry(0.3, 0.45, 0.13), M.pants, 'shins');
  const legs = add(new THREE.CylinderGeometry(0.14, 0.12, 0.86, seg), M.pants, 'legs');
  const torso = add(new THREE.CapsuleGeometry(0.17, 0.4, 3, seg), coat, 'torso');
  const head = add(new THREE.SphereGeometry(0.105, seg, seg >> 1), M.skin, 'head');
  const hair = add(new THREE.SphereGeometry(0.11, seg, seg >> 1, 0, Math.PI * 2, 0, Math.PI / 2.2), M.hair, 'hair');
  g.userData.pose = (p) => {
    const sit = p === 'seated';
    legs.visible = !sit; thighs.visible = sit; shins.visible = sit;
    if (sit) {   // hips at the origin (the seat cushion), knees forward, shins down to the floor
      thighs.position.set(0, 0.06, -0.2); shins.position.set(0, -0.2, -0.43);
      torso.position.set(0, 0.42, 0.06); head.position.set(0, 0.88, 0.04); hair.position.set(0, 0.9, 0.05);
    } else {
      legs.position.set(0, 0.43, 0); torso.position.set(0, 1.12, 0); head.position.set(0, 1.58, 0); hair.position.set(0, 1.6, 0.01);
    }
  };
  g.userData.pose('standing');
  return g;
}

export function buildDarnerLevel(D) {
  const group = new THREE.Group();
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.02, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const G = GONDOLA, E = ENVELOPE;
  const M = {
    envelope: std(0xffffff, { roughness: 0.45 }), fin: std(0xffffff, { roughness: 0.5 }), control: std(0xffffff, { roughness: 0.5 }),
    skin: std(0xffffff, { roughness: 0.4 }), lower: std(0x1548ac, { roughness: 0.4 }), duct: std(0x1548ac, { roughness: 0.45 }),
    nose: std(0x1548ac, { roughness: 0.4, metalness: 0.3 }), batten: std(0x8a9099, { roughness: 0.5, metalness: 0.4 }),
    frame: std(0x2a2e34, { roughness: 0.8 }), trim: std(D.interior ? 0xc9cbc6 : 0x15181c, { roughness: 0.85 }),
    floorIn: std(D.interior ? 0x3a3f46 : 0x15181c, { roughness: 0.95 }), ceiling: std(D.interior ? 0xe4e4df : 0x15181c, { roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: D.glass >= 1 ? 0x1b2633 : 0x2a4256, roughness: 0.08, metalness: 0.1, transparent: D.glass < 1, opacity: D.glass, depthWrite: D.glass >= 1, side: D.glass < 1 ? THREE.DoubleSide : THREE.FrontSide }),
    seat: std(0x34465e, { roughness: 0.95 }), seatBase: std(0x6b7078, { metalness: 0.6, roughness: 0.4 }), panel: std(0x24272c, { roughness: 0.7 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x0c1a24, toneMapped: false }), lamp: new THREE.MeshBasicMaterial({ color: 0x6a6a64, toneMapped: false }),
    dark: std(0x15181c, { roughness: 0.9 }), cabinet: std(0x9a9d98, { roughness: 0.8 }), metal: std(0x9aa0a6, { metalness: 0.75, roughness: 0.35 }), tire: std(0x1c1d20, { roughness: 0.9 }),
    pod: std(0xdedfe0, { roughness: 0.45, metalness: 0.2 }), blade: std(0x2a2d31, { roughness: 0.6, side: THREE.DoubleSide, transparent: true }),
    disc: new THREE.MeshBasicMaterial({ color: 0x4a4e55, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    skinFace: std(0xd9a47c, { roughness: 0.8 }), hair: std(0x3a2a20, { roughness: 0.9 }), pants: std(0x2d3540, { roughness: 0.9 }),
    marks: new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false, side: THREE.DoubleSide }),
  };
  M.skin.userData.role = 'base'; M.envelope.userData.role = 'base'; M.fin.userData.role = 'base'; M.lower.userData.role = 'stripe'; M.duct.userData.role = 'accent';
  M.duct.side = THREE.DoubleSide;
  const PM = { pants: M.pants, skin: M.skinFace, hair: M.hair };
  const parts = {};

  // ---- envelope: a body of revolution along z; u = the way round (0 top, 0.25 right), v = nose .. tail
  {
    const S = D.along, R = D.around, pos = [], nrm = [], uv = [], idx = [];
    const tOf = (i) => 0.5 - 0.5 * Math.cos(Math.PI * i / S);
    for (let i = 0; i <= S; i++) {
      const t = tOf(i), r = radiusAt(t), z = E.noseZ + t * E.length, h = 1e-4;
      const dr = (radiusAt(Math.min(1, t + h)) - radiusAt(Math.max(0, t - h))) / (2 * h * E.length);
      for (let j = 0; j <= R; j++) {
        const u = j / R, a = u * Math.PI * 2, sx = Math.sin(a), cy = Math.cos(a);
        pos.push(sx * r, E.axisY + cy * r, z);
        const n = V(sx, cy, -dr); if (i === 0) n.set(0, 0, -1); if (i === S) n.set(0, 0, 1); n.normalize();
        nrm.push(n.x, n.y, n.z); uv.push(u, t);
      }
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    mesh(geo, M.envelope, group, 'envelope');
  }
  // the mooring cone on the nose and the nose battens (stiffeners the mast pulls on)
  {
    const cone = mesh(new THREE.ConeGeometry(0.42, 0.55, D.simple ? 8 : 20), M.nose, group, 'mooring-cone');
    cone.rotation.x = -Math.PI / 2; cone.position.set(0, E.axisY, E.noseZ - 0.12);
    if (D.battens) {
      const n = 12, steps = 8, pos = [], idx = [], w = 0.07, tEnd = 0.085;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, b0 = pos.length / 3;
        for (let s = 0; s <= steps; s++) {
          const t = 0.004 + (tEnd - 0.004) * (s / steps), r = radiusAt(t) + 0.02, z = E.noseZ + t * E.length;
          for (const o of [-w, w]) { const aa = a + o / Math.max(0.3, r); pos.push(Math.sin(aa) * r, E.axisY + Math.cos(aa) * r, z); }
        }
        for (let s = 0; s < steps; s++) { const q = b0 + s * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      M.batten.side = THREE.DoubleSide; mesh(geo, M.batten, group, 'nose-battens');
    }
  }

  // ---- fins: a fixed fin and its control surface (rudder top and bottom, elevators on the sides) on a hinge
  // (the fin is drawn in a plane: u along z, v out from the axis, w its thickness; then turned to its roll angle)
  const swap = new THREE.Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);   // (u, v, w) -> (x = -w, y = v, z = u)
  const finShape = (pts) => { const s = new THREE.Shape(); pts.forEach(([u, v], i) => (i ? s.lineTo(u, v) : s.moveTo(u, v))); s.closePath(); return s; };
  const finGeo = (pts, depth, du = 0) => {
    const g = new THREE.ExtrudeGeometry(finShape(pts), { depth, bevelEnabled: false, curveSegments: 1 });
    g.translate(-du, 0, -depth / 2); g.applyMatrix4(swap); g.computeVertexNormals(); return g;
  };
  const rootV = (z) => Math.max(0.35, radiusAtZ(z) - 0.12);
  const rootSteps = D.simple ? 2 : 6;
  const fixedPts = [], ctrlPts = [];
  for (let s = 0; s <= rootSteps; s++) { const z = FIN.rootZ0 + (FIN.hingeZ - FIN.rootZ0) * (s / rootSteps); fixedPts.push([z, rootV(z)]); }
  fixedPts.push([FIN.hingeZ, FIN.tipR], [FIN.tipZ0, FIN.tipR]);
  for (let s = 0; s <= 2; s++) { const z = FIN.hingeZ + (FIN.rootZ1 - FIN.hingeZ) * (s / 2); ctrlPts.push([z, rootV(z)]); }
  ctrlPts.push([FIN.tipZ1, FIN.tipR], [FIN.hingeZ, FIN.tipR]);
  const fins = {};
  for (const [name, phi] of Object.entries(FIN_ANGLES)) {
    const fg = new THREE.Group(); fg.name = `fin-${name}`; fg.position.set(0, E.axisY, 0); fg.rotation.z = -phi; group.add(fg);
    mesh(finGeo(fixedPts, FIN.thick), M.fin, fg, 'fin');
    const pivot = new THREE.Group(); pivot.name = name === 'top' || name === 'bottom' ? `rudder-${name}` : `elevator-${name}`; pivot.position.set(0, 0, FIN.hingeZ); fg.add(pivot);
    mesh(finGeo(ctrlPts, FIN.thick * 0.7, FIN.hingeZ), M.control, pivot, pivot.name);
    fins[name] = { group: fg, pivot };
  }
  parts.fins = fins;

  // ---- gondola: thick walls (outside: base color above the window sills, stripe color below; inside: trim)
  // (no inside at medium and low: the inner faces are one dark material, and skipped where the glass is opaque)
  const INNER = ['trim', 'floorIn', 'ceiling'];
  const remap = (k) => (!k || D.interior ? k : INNER.includes(k) ? (D.glass >= 1 ? null : 'dark') : k === 'frame' ? 'dark' : k);
  const bb = new BoxBatch(remap), r = G.inner, w = G.halfW, T = G.wall;
  const tone = (y1) => (y1 <= G.sill + 1e-6 ? 'lower' : 'skin');
  const sideWall = (s) => {
    for (const c of wallCells(wallOpenings(s > 0 ? 'right' : 'left'), G.front, G.rear, G.belly, G.roof)) {
      const x0 = s > 0 ? r : -w, x1 = s > 0 ? w : -r;
      bb.box([x0, c.y0, c.a0], [x1, c.y1, c.a1], (f) => (f === (s > 0 ? 'px' : 'nx') ? tone(c.y1) : f === (s > 0 ? 'nx' : 'px') ? 'trim' : 'frame'), 'wall');
    }
  };
  sideWall(-1); sideWall(1);
  for (const c of wallCells(wallOpenings('front'), -r, r, G.belly, G.roof)) bb.box([c.a0, c.y0, G.front], [c.a1, c.y1, G.front + T], (f) => (f === 'nz' ? tone(c.y1) : f === 'pz' ? 'trim' : 'frame'), 'wall');
  bb.box([-r, G.belly, G.rear - T], [r, G.roof, G.rear], (f) => (f === 'pz' ? 'skin' : f === 'nz' ? 'trim' : 'frame'), 'wall');
  bb.box([-w, G.belly, G.front], [w, G.floor, G.rear], (f) => (f === 'py' ? 'floorIn' : 'lower'), 'floor');
  bb.box([-w, G.ceiling, G.front], [w, G.roof, G.rear], (f) => (f === 'ny' ? 'ceiling' : 'skin'), 'roof');
  // a chin under the windscreen and a fairing up to the envelope (the suspension curtain is inside it)
  bb.box([-w + 0.05, G.belly + 0.05, G.front - 0.35], [w - 0.05, G.windscreen.y0 - 0.05, G.front], (f) => (f === 'pz' ? null : 'lower'), 'chin');
  const fairTop = Math.max(envelopeBottom(G.front + 0.9), envelopeBottom(G.rear - 0.7)) + 0.25;
  bb.box([-0.62, G.roof - 0.02, G.front + 0.9], [0.62, fairTop, G.rear - 0.7], 'skin', 'fairing');
  // window glass (thin panes in the middle of the wall) and the windscreen
  for (const s of [-1, 1]) for (const o of wallOpenings(s > 0 ? 'right' : 'left')) if (o.kind === 'window') {
    const xm = s * (r + T / 2); bb.box([xm - 0.006, o.y0, o.a0], [xm + 0.006, o.y1, o.a1], 'glass', 'glass');
  }
  { const o = wallOpenings('front')[0]; bb.box([o.a0, o.y0, G.front + T / 2 - 0.006], [o.a1, o.y1, G.front + T / 2 + 0.006], 'glass', 'glass'); }

  // ---- inside (high only): seats, panel with screens, the elevator wheel and pedals, a rear cabinet, the cabin light
  if (D.interior) {
    for (const s of SEATS) {
      const [x, y, z] = s.at, hw = SEAT.w / 2, hd = SEAT.d / 2;
      bb.box([x - hw + 0.08, G.floor, z - hd + 0.1], [x + hw - 0.08, y - 0.12, z + hd - 0.05], 'seatBase', 'seat');
      bb.box([x - hw, y - 0.12, z - hd], [x + hw, y, z + hd], 'seat', 'seat');
      bb.box([x - hw, y, z + hd], [x + hw, y + SEAT.back, z + hd + 0.08], 'seat', 'seat');
      bb.box([x - hw + 0.12, y + SEAT.back, z + hd + 0.01], [x + hw - 0.12, y + SEAT.back + 0.2, z + hd + 0.07], 'seat', 'seat');   // headrest
    }
    bb.box([-r, G.floor, PANEL.z0], [r, PANEL.y1, PANEL.z1], 'panel', 'panel');
    for (const x of [-0.62, -0.22, 0.22, 0.62]) bb.box([x - 0.17, PANEL.y1, PANEL.z0 + 0.12], [x + 0.17, PANEL.y1 + 0.2, PANEL.z0 + 0.16], (f) => (f === 'pz' ? 'screen' : 'panel'), 'screen');
    bb.box([CABINET.x0, G.floor, CABINET.z0], [CABINET.x1, CABINET.y1, CABINET.z1], 'cabinet', 'cabinet');
    bb.box([-0.16, G.ceiling - 0.02, -3.2], [0.16, G.ceiling, 2.3], (f) => (f === 'ny' ? 'lamp' : 'ceiling'), 'lamp');
    const p = SEATS[0].at;
    for (const dx of [-0.1, 0.1]) bb.box([p[0] + dx - 0.05, G.floor, -3.5], [p[0] + dx + 0.05, G.floor + 0.12, -3.3], 'seatBase', 'pedal');
    const wheel = mesh(new THREE.TorusGeometry(0.26, 0.025, 6, 20), M.frame, group, 'elevator-wheel');
    wheel.rotation.y = Math.PI / 2; wheel.position.set(-r + 0.1, G.floor + 0.78, p[2] - 0.05);
    parts.wheel = wheel;
  }
  const gm = bb.build(group, M, 'gondola');
  parts.gondolaMeshes = gm;
  // the cabin light: a lamp strip and (high) a soft light that shows through the windows at night
  if (D.interior) { const cl = new THREE.PointLight(0xfff1d8, 0, 6, 1.5); cl.position.set(0, G.ceiling - 0.3, -0.6); cl.name = 'cabin-light'; group.add(cl); parts.cabinLight = cl; }

  // ---- the door: hinged at its front edge on the outer skin, swings out (two tones like the wall)
  {
    const Dd = G.door, s = Dd.side, pivot = new THREE.Group(); pivot.name = 'door'; pivot.position.set(s * w, 0, Dd.z0); group.add(pivot);
    const db = new BoxBatch((k) => (D.interior || !['trim', 'frame'].includes(k) ? k : 'dark')), len = Dd.z1 - Dd.z0 - 0.01, xin = -s * T;
    const xa = Math.min(0, xin), xb = Math.max(0, xin);
    db.box([xa, G.floor + 0.01, 0.005], [xb, G.sill, len], (f) => (f === (s > 0 ? 'px' : 'nx') ? 'lower' : f === (s > 0 ? 'nx' : 'px') ? 'trim' : 'frame'));
    db.box([xa, G.sill, 0.005], [xb, Dd.top - 0.01, len], (f) => (f === (s > 0 ? 'px' : 'nx') ? 'skin' : f === (s > 0 ? 'nx' : 'px') ? 'trim' : 'frame'));
    if (!D.simple) db.box([s > 0 ? 0 : -0.04, G.floor + 1.0, len - 0.16], [s > 0 ? 0.04 : 0, G.floor + 1.05, len - 0.06], 'metal');
    db.build(pivot, M, 'door');
    parts.door = pivot;
    // a folding step under the door (shown with the door open)
    const step = mesh(new THREE.BoxGeometry(0.5, 0.05, Dd.z1 - Dd.z0 - 0.1), M.metal, group, 'door-step');
    step.position.set(s * (w + 0.27), 0.4, (Dd.z0 + Dd.z1) / 2); step.userData.keep = true; parts.step = step;
  }

  // ---- landing wheel under the gondola's back
  {
    const Wh = G.wheel;
    const tire = mesh(new THREE.CylinderGeometry(Wh.r, Wh.r, 0.2, D.simple ? 10 : 20), M.tire, group, 'wheel'); tire.rotation.z = Math.PI / 2; tire.position.set(0, Wh.r, Wh.z);
    const strut = mesh(new THREE.BoxGeometry(0.1, G.belly - Wh.r + 0.02, 0.12), M.metal, group, 'wheel-strut'); strut.position.set(0.16, (G.belly + Wh.r) / 2, Wh.z);
    const strut2 = mesh(new THREE.BoxGeometry(0.1, G.belly - Wh.r + 0.02, 0.12), M.metal, group, 'wheel-strut'); strut2.position.set(-0.16, (G.belly + Wh.r) / 2, Wh.z);
  }

  // ---- engines: outriggers, pods, ducts and propellers (pushers, the duct round the back of each pod)
  const props = [];
  for (const s of [-1, 1]) {
    const cx = s * ENGINE.x, cy = ENGINE.y;
    const arm = mesh(new THREE.BoxGeometry(ENGINE.x - w - 0.15, 0.14, 0.32), M.skin, group, 'outrigger'); arm.position.set(s * (w + (ENGINE.x - w - 0.15) / 2), cy, ENGINE.z);
    const pod = mesh(new THREE.CapsuleGeometry(0.24, 0.8, 4, D.simple ? 8 : 16), M.pod, group, 'engine-pod'); pod.rotation.x = Math.PI / 2; pod.position.set(cx, cy, ENGINE.z + 0.1);
    // duct: a closed ring (lathe of a thick airfoil-like section)
    const L = ENGINE.ductLen, R0 = ENGINE.duct;
    const prof = [[R0, 0], [R0 + 0.06, 0.03], [R0 + 0.09, 0.14], [R0 + 0.07, L], [R0 + 0.01, L], [R0 - 0.02, 0.16], [R0, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    const dg = new THREE.LatheGeometry(prof, D.duct); dg.rotateX(Math.PI / 2);
    const duct = mesh(dg, M.duct, group, 'duct'); duct.position.set(cx, cy, ENGINE.ductZ);
    if (!D.simple) for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 2, st = mesh(new THREE.BoxGeometry(0.04, R0 - 0.2, 0.08), M.metal, group, 'duct-stator');
      st.position.set(cx + Math.cos(a) * (R0 / 2 + 0.1), cy + Math.sin(a) * (R0 / 2 + 0.1), ENGINE.ductZ + L - 0.08); st.rotation.z = a - Math.PI / 2;
    }
    const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.set(cx, cy, ENGINE.ductZ + L * 0.45); group.add(prop);
    mesh(new THREE.SphereGeometry(0.13, D.simple ? 6 : 12, D.simple ? 4 : 8), M.pod, prop, 'spinner');
    const blades = [];
    for (let k = 0; k < (D.simple ? 3 : ENGINE.blades); k++) {
      const b = mesh(new THREE.BoxGeometry(0.11, ENGINE.prop - 0.1, 0.02), M.blade, prop, 'blade'); const a = (k / ENGINE.blades) * Math.PI * 2;
      b.position.set(Math.sin(a) * (ENGINE.prop / 2 + 0.05), Math.cos(a) * (ENGINE.prop / 2 + 0.05), 0); b.rotation.z = -a; b.rotation.y = 0.35; blades.push(b);
    }
    const disc = mesh(new THREE.RingGeometry(0.14, ENGINE.prop, D.simple ? 12 : 28), M.disc, prop, 'prop-disc'); disc.userData.keep = true;
    props.push({ prop, blades, disc });
  }
  parts.props = props;

  // ---- lights: nav (red left, green right on the outer sides of the ducts, white on the tail cone), red beacons on
  // top of the envelope and under the gondola, white strobes on the side fin tips
  const LAMP = {};
  const lamp = (name, pos, color, size, parent = group) => {
    const l = D.lens ? mesh(new THREE.SphereGeometry(0.06, D.lens[0], D.lens[1]), new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens') : null;
    if (l) { l.position.copy(pos); l.userData.keep = true; }
    const glow = glowSprite(color, size); glow.position.copy(pos); parent.add(glow);
    const core = glowSprite(color, size * 0.3, THREE.NormalBlending); core.position.copy(pos); parent.add(core);
    LAMP[name] = { lens: l, glow, core, color };
  };
  const navX = ENGINE.x + ENGINE.duct + 0.16;   // on the outer side of each duct (clear of the cabin windows)
  lamp('navLeft', V(-navX, ENGINE.y, ENGINE.ductZ + 0.15), 0xff2a1f, 1.2);
  lamp('navRight', V(navX, ENGINE.y, ENGINE.ductZ + 0.15), 0x22ff55, 1.2);
  lamp('navTail', V(0, E.axisY, TAIL_Z + 0.08), 0xffffff, 1.2);
  lamp('beaconTop', V(0, E.axisY + E.radius + 0.08, -1.0), 0xff2a1f, 1.8);
  lamp('beaconBottom', V(0, G.belly - 0.22, -1.6), 0xff2a1f, 0.7);   // (small and low: its glow stays under the cabin floor)
  lamp('strobeLeft', V(-FIN.tipR - 0.05, E.axisY, FIN.tipZ1 - 0.4), 0xffffff, 2.0);
  lamp('strobeRight', V(FIN.tipR + 0.05, E.axisY, FIN.tipZ1 - 0.4), 0xffffff, 2.0);

  // ---- registration: big letters on both sides of the envelope, aft of the middle, above the side line
  const marks = [];
  {
    const cols = 12, rows = 3, z0 = 8, z1 = 19, span = 0.32, up = 0.32;
    for (const s of [1, -1]) {
      const pos = [], uvs = [], idx = [];
      for (let rr = 0; rr <= rows; rr++) for (let c = 0; c <= cols; c++) {
        const z = z0 + (z1 - z0) * (c / cols), a = s * (Math.PI / 2 - up - span / 2 + span * (rr / rows)), rad = radiusAtZ(z) * 1.004 + 0.02;
        pos.push(Math.sin(a) * rad, E.axisY + Math.cos(a) * rad, z);
        uvs.push(s > 0 ? 1 - c / cols : c / cols, 1 - rr / rows);   // reads left to right from outside, both sides
      }
      for (let rr = 0; rr < rows; rr++) for (let c = 0; c < cols; c++) { const a = rr * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b, e, a, e, d); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      marks.push(mesh(geo, M.marks, group, 'registration'));
    }
  }

  // ---- people: walkers (walk-system data) drawn as simple figures, high detail only
  const figures = new THREE.Group(); figures.name = 'people'; group.add(figures);
  const coats = [0x2b4a6a, 0x8a2b2b, 0x3c7a4a, 0x8a6a2b, 0x5a3c7a, 0x2b7a7a, 0x7a4a2b, 0x4a4a4a];
  const byId = new Map();
  function setWalkers(list = [], { hide = [] } = {}) {
    if (!D.figures) return;
    const seen = new Set();
    list.forEach((wk, i) => {
      if (!wk || hide.includes(wk.id)) return;
      let f = byId.get(wk.id);
      if (!f) { f = makeFigure(PM, std(coats[byId.size % coats.length], { roughness: 0.85 }), 10); f.name = `person-${wk.id}`; figures.add(f); byId.set(wk.id, f); }
      f.userData.pose(wk.seat ? 'seated' : 'standing');
      f.position.set(...wk.position); f.rotation.y = -wk.yaw * Math.PI / 180; f.visible = true; seen.add(wk.id);
    });
    for (const [id, f] of byId) if (!seen.has(id)) f.visible = false;
  }

  // ---- anchors: where apps put their own things
  const anchors = {};
  const anchor = (name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); group.add(o); anchors[name] = o; return o; };
  anchor('seatMount', ...SEATS[0].at); anchor('gondola', 0, G.floor, (G.front + G.rear) / 2); anchor('doorway', G.door.side * w, G.floor, (G.door.z0 + G.door.z1) / 2);
  anchor('nose', 0, E.axisY, E.noseZ); anchor('tail', 0, E.axisY, TAIL_Z);

  if (D.merge) mergeStill(group, ['registration', 'mooring-cone']);

  // ---- paint
  function setLivery(l, { envelopeTex, marksTex }) {
    const c = l.colors;
    M.envelope.map = envelopeTex; M.envelope.needsUpdate = true;
    M.skin.color.setHex(c.base); M.lower.color.setHex(c.primary); M.duct.color.setHex(c.accent); M.nose.color.setHex(c.accent);
    const fin = l.second === 'colored' ? [c.primary, c.accent] : l.second === 'plain' ? [c.base, c.base] : [c.base, c.primary];
    M.fin.color.setHex(fin[0]); M.control.color.setHex(fin[1]);
    M.marks.map = marksTex; M.marks.needsUpdate = true; for (const m of marks) m.visible = !!marksTex;
  }
  function pose(p) {
    const k = (deg) => (deg * Math.PI) / 180, rud = k(p.rudder * LIMITS.rudder), ele = k(p.elevator * LIMITS.elevator);
    fins.top.pivot.rotation.y = rud; fins.bottom.pivot.rotation.y = -rud;
    fins.right.pivot.rotation.y = -ele; fins.left.pivot.rotation.y = ele;
    parts.door.rotation.y = G.door.side * p.door * THREE.MathUtils.degToRad(100);
    parts.step.visible = p.door > 0.5;
    const blur = Math.min(1, Math.max(0, (p.rpm - 0.25) / 0.45));
    for (const pr of props) { pr.prop.rotation.z = p.spin * (pr.prop.position.x > 0 ? 1 : -1); M.blade.opacity = 1 - 0.85 * blur; pr.disc.visible = blur > 0.01; }
    M.disc.opacity = 0.28 * blur;
    const on = (name, lit) => { const L = LAMP[name]; if (!L) return; L.glow.visible = lit; L.core.visible = lit; if (L.lens) L.lens.material.color.setHex(lit ? L.color : dimColor(L.color)); };
    on('navLeft', p.lit.nav); on('navRight', p.lit.nav); on('navTail', p.lit.nav);
    on('beaconTop', p.lit.beacon); on('beaconBottom', p.lit.beacon); on('strobeLeft', p.lit.strobe); on('strobeRight', p.lit.strobe);
    M.lamp.color.setHex(p.lit.cabin ? 0xfff4dc : 0x6a6a64);
    M.screen.color.setHex(p.rpm > 0.01 || p.lit.cabin ? 0x3fa7d6 : 0x0c1a24);
    if (parts.cabinLight) parts.cabinLight.intensity = p.lit.cabin ? 4 : 0;
  }
  return { group, pose, setLivery, setWalkers, materials: M, parts, anchors, lamps: LAMP, figures, boxes: bb.boxes, groundY: 0 };
}
