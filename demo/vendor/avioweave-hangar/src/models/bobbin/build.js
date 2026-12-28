// build.js - builds Bobbin at one level of detail (BOBBIN_DETAIL): the arched ram-air canopy with its cells, the
// suspension lines cascading down to the risers, the pilot seated in a pod harness, and the optional paramotor
// (back-mounted engine, propeller and round cage). Returns
//   { group, anchors, lamps, groundY, pose(p), setLivery(livery, textures), materials, parts }
import * as THREE from 'three';
import { mergeStill } from '../needle/lod.js';
import { loft } from '../needle/shape.js';
import { glowSprite, dimColor } from '../needle/textures.js';
import { CELLS } from './paint.js';
import { canopyPoint, ribs, riserTops, ROWS, HANG, lerp, clamp, chord, arc } from './shape.js';
import { brakeDrop } from './state.js';
import { setLimb, placeBetween, kneeFor, groundAnkle } from '../../common/ultralight/rig.js';
import { buildPowerplant } from '../../common/ultralight/powerplant.js';

const DEG = Math.PI / 180;
export const PIVOT = new THREE.Vector3(0, 4.2, 0);   // the glider banks and pitches about this point (between pilot and wing)

export const BOBBIN_DETAIL = {
  high: { name: 'high', spanPerCell: 4, loopN: 36, bulge: 1, attachEvery: 2, cascade: 3, brakesEvery: 3, seg: 14, cage: { tube: 72, spokes: 12, rings: [0.24, 0.4, 0.56] }, lens: [10, 6], merge: false },
  medium: { name: 'medium', spanPerCell: 2, loopN: 16, bulge: 1, attachEvery: 4, cascade: 3, brakesEvery: 6, seg: 7, cage: { tube: 32, spokes: 8, rings: [0.4] }, lens: [6, 4], merge: true },
  low: { name: 'low', spanPerCell: 0.25, loopN: 8, bulge: 0, attachEvery: 12, cascade: 1, brakesEvery: 12, seg: 4, cage: { tube: 14, spokes: 4, rings: [] }, lens: [4, 3], merge: true, simple: true },
};

// line colors: sim = what real lines look like (dark, brakes orange); demo = each group its own bright color
const LINE_SIM = { A: 0x4a4f57, B: 0x4a4f57, C: 0x4a4f57, D: 0x4a4f57, brake: 0xd9822b };
const LINE_DEMO = { A: 0xff4d4d, B: 0xffd23f, C: 0x3fd2ff, D: 0x6dff6d, brake: 0xff8c1a };

export function buildBobbinLevel(D) {
  const group = new THREE.Group(); group.name = 'bobbin-' + D.name;
  const rig = new THREE.Group(); rig.name = 'rig'; group.add(rig);   // everything that banks and pitches
  const anchors = {}, LAMP = {};
  const anchor = (name, x, y, z, parent = rig) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...extra });
  const mesh = (geo, mat, parent = rig, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const role = (m, r) => { m.userData.role = r; return m; };
  const M = {
    canopy: role(std(0xffffff, { roughness: 0.55, side: THREE.DoubleSide }), 'base'),
    harness: role(std(0xffffff, { roughness: 0.7 }), 'stripe'),
    speedbar: role(std(0xffffff, { roughness: 0.5 }), 'stripe'),
    helmet: role(std(0xffffff, { roughness: 0.3 }), 'base'),
    frame: role(std(0xffffff, { roughness: 0.35, metalness: 0.3 }), 'base'),
    cage: role(std(0xffffff, { roughness: 0.4, metalness: 0.2 }), 'accent'),
    riser: role(std(0xffffff, { roughness: 0.8 }), 'accent'),
    suit: std(0x37404c, { roughness: 0.8 }), skin: std(0xc99a7a, { roughness: 0.7 }), dark: std(0x202327, { roughness: 0.7 }),
    metal: std(0xb4bac1, { roughness: 0.3, metalness: 0.5 }), engine: std(0x2b2e33, { roughness: 0.5, metalness: 0.4 }),
    tank: std(0xe9ecef, { roughness: 0.4, transparent: true, opacity: 0.85 }), visor: std(0x1b2a3a, { roughness: 0.1, metalness: 0.3 }),
    blade: std(0x2a2c30, { roughness: 0.5, transparent: true }), accentDark: std(0xc0392b, { roughness: 0.5 }),
  };

  // ---- canopy: a grid over span s and the airfoil loop v, painted from one picture (u = span, v = loop)
  const spanRings = Math.max(4, Math.round(CELLS * D.spanPerCell));
  const ss = Array.from({ length: spanRings + 1 }, (_, i) => -1 + 2 * i / spanRings);
  const N = D.loopN, loopV = Array.from({ length: N + 1 }, (_, j) => j / N);
  const loopXU = loopV.map((v) => (v < 0.5 ? { x: (1 + Math.cos(Math.PI * 2 * v)) / 2, upper: true } : { x: (1 - Math.cos(Math.PI * (2 * v - 1))) / 2, upper: false }));
  const canopyGeo = new THREE.BufferGeometry();
  const cuv = [], cidx = [];
  for (let i = 0; i < ss.length; i++) for (let j = 0; j <= N; j++) cuv.push((ss[i] + 1) / 2, loopV[j]);
  for (let i = 0; i < ss.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; cidx.push(a, c, b, b, c, d); }
  // the two end ribs (wingtips) closed with a fan
  const capBase = ss.length * (N + 1);
  for (const [k, ring] of [[0, 0], [1, ss.length - 1]]) {
    const o = capBase + k * (N + 2);
    for (let j = 0; j <= N; j++) cuv.push(ring / (ss.length - 1), loopV[j]);
    cuv.push(ring / (ss.length - 1), 0.25);
    for (let j = 0; j < N; j++) cidx.push(o + N + 1, o + j, o + j + 1);
  }
  const cposAll = new Float32Array((capBase + 2 * (N + 2)) * 3);
  canopyGeo.setAttribute('position', new THREE.BufferAttribute(cposAll, 3));
  canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  canopyGeo.setIndex(cidx);
  const canopy = mesh(canopyGeo, M.canopy, rig, 'canopy'); canopy.userData.keep = true;
  // the wing on the ground (0.6.8): the whole wing and its lines rotate back about the hang point by wingDeg and
  // anything that would go below the ground lies on it (a wing laid out behind the pilot, or sinking after landing)
  const W = { deg: 0, groundY: -100 };
  const HP = new THREE.Vector3(0, HANG.y, HANG.z);
  // laid out, the wing lies on its top surface, leading edge toward the pilot: each section also folds back about its
  // leading edge (lay, up to 84 degrees, so 180 in all); rising, it first stands up into a wall, then comes overhead
  const layDeg = () => 84 * Math.min(1, Math.max(0, (W.deg - 30) / 66)) ** 0.8;
  const layX = (q, s) => {
    const b = layDeg(); if (b <= 0) return q;
    const le = canopyPoint(s, 0, true, { bulge: 0 }), a = b * DEG, y = q.y - le.y, z = q.z - le.z;
    return q.set(q.x, le.y + y * Math.cos(a) - z * Math.sin(a), le.z + y * Math.sin(a) + z * Math.cos(a));
  };
  const wingX = (q) => {
    if (W.deg > 0) { const a = W.deg * DEG, y = q.y - HP.y, z = q.z - HP.z; q.set(q.x, HP.y + y * Math.cos(a) - z * Math.sin(a), HP.z + y * Math.sin(a) + z * Math.cos(a)); }
    if (q.y < W.groundY + 0.03) q.y = W.groundY + 0.03;
    return q;
  };
  let lastShape = '';
  function shapeCanopy(m) {
    const key = `${m.left.toFixed(4)}|${m.right.toFixed(4)}|${W.deg.toFixed(3)}|${W.groundY.toFixed(3)}`;
    if (key === lastShape) return; lastShape = key;
    const P = canopyGeo.attributes.position, a = P.array;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i], drop = brakeDrop(m, s);
      // laid out on the ground the cells are empty: no bulge, the airfoil pressed thin
      const flat = Math.min(1, W.deg / 60);
      for (let j = 0; j <= N; j++) { const q = canopyPoint(s, loopXU[j].x, loopXU[j].upper, { drop, bulge: D.bulge * (1 - flat) }); wingX(layX(q, s)); a.set([q.x, q.y, q.z], (i * (N + 1) + j) * 3); }
    }
    for (const [k, ring] of [[0, 0], [1, ss.length - 1]]) {
      const o = capBase + k * (N + 2), c = new THREE.Vector3();
      for (let j = 0; j <= N; j++) { const src = (ring * (N + 1) + j) * 3; a.copyWithin((o + j) * 3, src, src + 3); c.x += a[src]; c.y += a[src + 1]; c.z += a[src + 2]; }
      c.divideScalar(N + 1); a.set([c.x, c.y, c.z], (o + N + 1) * 3);
    }
    P.needsUpdate = true; canopyGeo.computeVertexNormals(); canopyGeo.computeBoundingSphere();
  }
  anchor('canopy', 0, arc(0).p.y + 0.3, 0.2);

  // ---- risers: two flat straps a side from the carabiners up to where the lines start
  const risers = [];
  for (const side of [-1, 1]) for (const k of ['a', 'r']) {
    const m = mesh(new THREE.BoxGeometry(0.025, 1, 0.006), M.riser, rig, 'riser'); m.userData.keep = true;
    risers.push({ m, side, k });
  }

  // ---- suspension lines: rows A-D cascade in groups to junctions, then down to the risers; brake lines from the
  // trailing edge to the handles. One LineSegments mesh, rebuilt when the canopy moves.
  const R = ribs(), half = CELLS / 2;
  const lineDefs = [];   // { kind, from: () => point, to } built per pose
  const attachRibs = [];  // per side: rib indices from the middle out, every attachEvery, skipping the very tips
  for (let k = Math.max(1, D.attachEvery / 2 | 0); k < half - 0.5; k += D.attachEvery) attachRibs.push(k);
  const brakeRibs = [];
  for (let k = Math.round(half * 0.2); k <= half; k += D.brakesEvery) brakeRibs.push(Math.min(half, k));
  const rowNames = D.simple ? ['A', 'C'] : ['A', 'B', 'C', 'D'];
  const nLines = (() => {
    let n = 0; const groups = Math.ceil(attachRibs.length / D.cascade);
    n += rowNames.length * 2 * (attachRibs.length + (D.cascade > 1 ? groups : 0));
    const bg = Math.ceil(brakeRibs.length / 3);
    n += 2 * (brakeRibs.length + bg + 1);
    return n + 8;
  })();
  const linePos = new Float32Array(nLines * 6), lineCol = new Float32Array(nLines * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
  const lines = new THREE.LineSegments(lineGeo, lineMat); lines.name = 'lines'; lines.frustumCulled = false; rig.add(lines);
  let lineKinds = [];
  let lastLines = '', lastMode = '';
  function buildLines(m, hands, mode) {
    const key = `${m.left.toFixed(4)}|${m.right.toFixed(4)}|${m.speedbar.toFixed(4)}|${hands.l.toArray().join()}|${hands.r.toArray().join()}|${W.deg.toFixed(3)}|${W.groundY.toFixed(3)}`;
    const colors = mode === 'demo' ? LINE_DEMO : LINE_SIM;
    if (key === lastLines && mode === lastMode) return;
    lastLines = key; lastMode = mode;
    let n = 0; lineKinds = [];
    const seg = (a, b, kind) => { linePos.set([a.x, a.y, a.z, b.x, b.y, b.z], n * 6); const c = new THREE.Color(colors[kind]); lineCol.set([c.r, c.g, c.b, c.r, c.g, c.b], n * 6); lineKinds.push(kind); n++; };
    for (const side of [-1, 1]) {
      const T = tops(side, m.speedbar);
      for (const row of rowNames) {
        const top = row === 'A' || row === 'B' ? T.a : T.r;
        const pts = attachRibs.map((k) => { const s = R[half + side * k], drop = brakeDrop(m, s); return wingX(layX(canopyPoint(s, ROWS[row], false, { drop, bulge: 0 }), s)); });
        for (let g = 0; g < pts.length; g += D.cascade) {
          const grp = pts.slice(g, g + D.cascade);
          if (D.cascade > 1) {
            const c = grp.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(grp.length);
            const j = wingX(c.clone().lerp(top, 0.3));
            for (const p of grp) seg(p, j, row);
            seg(j, top, row);
          } else for (const p of grp) seg(p, top, row);
        }
      }
      // brakes: trailing edge points -> two cascades -> the handle (through the rear riser's pulley)
      const hand = side < 0 ? hands.l : hands.r, pulley = T.r.clone().add(new THREE.Vector3(0, -0.05, 0.03));
      const te = brakeRibs.map((k) => { const s = R[half + side * k], drop = brakeDrop(m, s); return wingX(layX(canopyPoint(s, 0.995, true, { drop, bulge: 0 }), s)); });
      const mainJ = wingX(te.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(Math.max(1, te.length)).lerp(pulley, 0.55));
      for (let g = 0; g < te.length; g += 3) {
        const grp = te.slice(g, g + 3), c = grp.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(grp.length), j = wingX(c.clone().lerp(mainJ, 0.35));
        for (const p of grp) seg(p, j, 'brake');
        seg(j, mainJ, 'brake');
      }
      seg(mainJ, pulley, 'brake'); seg(pulley, hand, 'brake');
    }
    lineGeo.setDrawRange(0, n * 2);
    lineGeo.attributes.position.needsUpdate = true; lineGeo.attributes.color.needsUpdate = true;
  }

  // ---- the pilot, seated in a pod harness, hands on the brake handles. The upper body (torso, head, arms, harness
  // back, the paramotor on the back) is one group that leans about the hips (standing, running, seated, 0.6.8);
  // the legs are posed by IK in the rig's frame (seated: heels on the speed bar; standing and running: on the ground)
  const seg = D.seg;
  const BACK_DEG = 20;
  const upperPivot = new THREE.Group(); upperPivot.name = 'upper-body'; rig.add(upperPivot);
  const upper = new THREE.Group(); upperPivot.add(upper);
  const limb = (r, mat, name, parent = rig) => { const m = mesh(new THREE.CapsuleGeometry(r, 1, Math.max(2, seg / 3 | 0), seg), mat, parent, name); m.userData.keep = true; return m; };
  const P = {
    hip: new THREE.Vector3(0, 1.1, 0.06), chest: new THREE.Vector3(0, 1.5, 0.16), neck: new THREE.Vector3(0, 1.66, 0.2), head: new THREE.Vector3(0, 1.8, 0.21),
    shoulder: (side) => new THREE.Vector3(side * 0.2, 1.58, 0.16), knee: (side) => new THREE.Vector3(side * 0.13, 1.1, -0.38), foot: (side) => new THREE.Vector3(side * 0.14, 0.74, -0.56),
  };
  upperPivot.position.copy(P.hip); upper.position.copy(P.hip).negate();
  const torso = limb(0.13, M.suit, 'pilot-torso', upper); setLimb(torso, P.hip, P.chest, 0.13);   // (0.6.8: a 26 cm deep chest, was 34)
  const neck = limb(0.06, M.skin, 'pilot-neck', upper); setLimb(neck, P.chest, P.head, 0.06);
  const head = mesh(new THREE.SphereGeometry(0.115, seg, Math.max(4, seg * 0.7 | 0)), M.helmet, upper, 'helmet'); head.position.copy(P.head); head.scale.set(1, 1.08, 1.15); head.userData.keep = true;
  if (!D.simple) {
    const visor = mesh(new THREE.SphereGeometry(0.118, seg, 6, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.38, Math.PI * 0.3), M.visor, upper, 'visor');
    visor.position.copy(P.head); visor.scale.copy(head.scale); visor.userData.keep = true;
  }
  const legs = [], podParts = [], legParts = {};
  for (const side of [-1, 1]) {
    const thigh = limb(0.075, M.suit, 'pilot-thigh'), shin = limb(0.06, M.suit, 'pilot-shin');
    // the boot: its ankle at the origin, sole 7.5 cm below, toes forward
    const bg = new THREE.BoxGeometry(0.1, 0.09, 0.24); bg.translate(0, -0.03, -0.06);
    const boot = mesh(bg, M.dark, rig, 'boot'); boot.userData.keep = true;
    legs.push(thigh, shin, boot); legParts[side] = { thigh, shin, boot };
  }
  const arms = { '-1': [], '1': [] };
  for (const side of [-1, 1]) arms[side] = [limb(0.05, M.suit, 'pilot-upper-arm', upper), limb(0.043, M.suit, 'pilot-forearm', upper), mesh(new THREE.SphereGeometry(0.045, seg, D.simple ? 3 : 5), M.dark, upper, 'glove')];
  arms['-1'][2].userData.keep = arms['1'][2].userData.keep = true;
  // the hand throttle in the right hand (paramotor only): a grip with a trigger that closes with the rpm
  const throttle = new THREE.Group(); throttle.name = 'hand-throttle'; upper.add(throttle);
  let trigger = new THREE.Object3D();   // (low: under a pixel at its range, left out)
  if (!D.simple) {
    const grip = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 8), M.dark, throttle, 'throttle-grip'); grip.userData.keep = true;
    trigger = mesh(new THREE.BoxGeometry(0.012, 0.06, 0.02), M.accentDark, throttle, 'throttle-trigger'); trigger.position.set(0, 0, -0.03); trigger.userData.keep = true;
  }
  // harness: a seat board (hinged at its back edge: level under the thighs seated, hanging behind the legs standing),
  // a back protector, side shells and a pod around the legs; a reserve container in front
  const seatHinge = new THREE.Group(); seatHinge.name = 'seat-hinge'; seatHinge.position.set(0, 1.0, 0.2); rig.add(seatHinge);
  {
    const box = (w, h, d, mat, pos, rx = 0, name = 'harness', parent = upper) => { const m = mesh(new THREE.BoxGeometry(w, h, d, 1, 1, 1), mat, parent, name); m.position.copy(pos); m.rotation.x = rx; return m; };
    box(0.44, 0.05, 0.46, M.harness, new THREE.Vector3(0, 0.98, -0.02).sub(seatHinge.position), 0.08, 'harness-seat', seatHinge);   // just under the thighs
    // the back pad (0.6.8): from its bottom edge just behind the hips, reclined BACK_DEG (6 degrees more than the
    // torso), so it opens away from the pilot's back instead of reading as leaning in; in front of the paramotor
    // frame (tests: bobbin-068)
    const bh = 0.62, bot = new THREE.Vector3(0, 0.999, 0.225), ba = BACK_DEG * DEG;
    box(0.46, bh, 0.1, M.harness, bot.clone().add(new THREE.Vector3(0, Math.cos(ba) * bh / 2, Math.sin(ba) * bh / 2)), ba, 'harness-back').userData.keep = true;   // (own mesh on every level: tested)
    if (!D.simple) {
      for (const side of [-1, 1]) box(0.05, 0.32, 0.5, M.harness, new THREE.Vector3(side * 0.24, 1.12, 0.05), 0.1, 'harness-side');
      // the pod (free flight only): a streamlined cocoon round the legs from the seat to past the feet; with a
      // paramotor the pilot flies an open seat harness, legs free to run for the take-off
      const podRings = [];
      const steps = Math.max(4, seg), around = Math.max(6, seg + 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, z = lerp(0.08, -0.82, t), y = lerp(1.04, 0.86, t) - 0.04 * Math.sin(Math.PI * t);
        const w = 0.25 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.9)), 0.5), h = 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.88)), 0.5);
        podRings.push(Array.from({ length: around }, (_, j) => { const a = j / around * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * w, y + Math.sin(a) * h, z); }));
      }
      const podMesh = mesh(loft(podRings, { capStart: true, capEnd: true }), M.harness, rig, 'harness-pod'); podMesh.userData.keep = true;
      podParts.push(podMesh);
      box(0.24, 0.12, 0.2, M.dark, new THREE.Vector3(0, 1.18, -0.14), 0.2, 'reserve');
      for (const side of [-1, 1]) {   // shoulder straps up to the carabiners
        const st = mesh(new THREE.BoxGeometry(0.04, 1, 0.012), M.dark, upper, 'strap'); placeBetween(st, new THREE.Vector3(side * 0.16, 1.55, 0.2), new THREE.Vector3(side * HANG.x, HANG.y, HANG.z));
      }
    }
  }
  // speed bar: a bar in front of the feet on two lines up to the front risers; pushing it moves it forward and down
  const speedbar = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.4, Math.max(4, seg / 2 | 0)), M.speedbar, rig, 'speed-bar'); speedbar.rotation.z = Math.PI / 2; speedbar.userData.keep = true;
  // the feet push the bar (legPose): at 0 they rest and the bar hangs just in front of the toes; to 0.3 they lift
  // and the heels hook onto it with the knees bent; from there to 1 the knees extend and the bar goes forward and
  // down with the heels on it. Two-bone IK, the knee bending up as when seated (the same idea as the hands on the
  // brake handles).
  const hipOf = (side) => P.hip.clone().add(new THREE.Vector3(side * 0.11, 0, 0));
  const L1 = hipOf(1).distanceTo(P.knee(1)), L2 = P.knee(1).distanceTo(P.foot(1));
  const BAR_REST = new THREE.Vector3(0, 0.78, -0.78);           // hanging just in front of the resting toes
  const BAR_STOW = new THREE.Vector3(0, 0.86, 0.12);            // standing: hanging under the seat, out of the legs' way
  const reachPt = (k, down) => { const d = new THREE.Vector3(0, -down, -1).normalize(); return P.hip.clone().addScaledVector(d, k * (L1 + L2)); };
  const SOLE = new THREE.Vector3(0, -0.075 - 0.014, -0.02);      // the bar's center below the ankle when the heel is on it
  // the bar where the heels hook on (ankles at 72 % of the leg's reach, knees bent) and at full push (96 %)
  const ENGAGE = reachPt(0.72, 0.25).add(SOLE), FULL = reachPt(0.96, 0.3).add(SOLE);   // (legs out level enough to clear the seat's front edge)
  /** { bar, feet: { -1, 1 } } for a speed bar setting (model frame of the rig). */
  function legPose(sb) {
    const t = clamp(sb / 0.3), u = clamp((sb - 0.3) / 0.7), sm = t * t * (3 - 2 * t);
    const barC = sb <= 0.3 ? BAR_REST.clone().lerp(ENGAGE, sm) : ENGAGE.clone().lerp(FULL, u);
    const feet = {};
    for (const side of [-1, 1]) {
      const onBar = barC.clone().add(new THREE.Vector3(side * 0.14, 0, 0)).sub(SOLE);   // the ankle that puts the heel on the bar
      feet[side] = sb <= 0.3 ? P.foot(side).lerp(onBar, sm) : onBar;
    }
    return { bar: barC, feet };
  }
  const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, -1), Q0 = new THREE.Quaternion();
  /** Legs for a speed bar setting and a launch pose L (sit 1 = seated as in flight; 0 = standing / running). */
  function placeLegs(sb, L = null) {
    const S = legPose(sb), sit = L ? L.sit : 1, out = { bar: S.bar.clone(), legs: {} };
    for (const side of [-1, 1]) {
      const hip = hipOf(side);
      let ankle = S.feet[side], planted = false;
      if (sit < 1) {
        const g = groundAnkle(hip, side, L.groundY, L.gait + (side > 0 ? 0.5 : 0), L.run);
        ankle = g.ankle.lerp(ankle, sit); planted = g.planted && sit === 0 && L.airborne === 0;
      }
      const hint = FWD.clone().lerp(UP, sit).normalize(), knee = kneeFor(hip, ankle, L1, L2, hint);
      // a target out of reach is pulled in along the leg (kneeFor clamps), so the ankle drawn is where the shin ends
      const shinDir = ankle.clone().sub(knee).normalize(), shown = knee.clone().addScaledVector(shinDir, L2);
      const { thigh, shin, boot } = legParts[side];
      setLimb(thigh, hip, knee, 0.075); setLimb(shin, knee, shown, 0.06);
      // the boot: flat on the ground standing, turned with the shin when seated (toes come up as the leg straightens)
      const rest = P.foot(side).sub(P.knee(side)).normalize();
      boot.position.copy(shown); boot.quaternion.copy(Q0).slerp(new THREE.Quaternion().setFromUnitVectors(rest, shinDir), sit);
      out.legs[side] = { hip, knee, ankle: shown, planted };
    }
    out.bar = BAR_STOW.clone().lerp(S.bar, sit);
    return out;
  }
  anchor('pilot', 0, 1.5, 0.1);
  anchor('harness', 0, 1.1, 0.25);
  // where your own character goes (0.6.8): the seat's hip point, leaning with the upper body (origin between the
  // hips, +y up the torso's recline, -z forward); the brake handles; the speed bar's middle
  const seatMount = anchor('seatMount', P.hip.x, P.hip.y, P.hip.z, upper);
  seatMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), P.chest.clone().sub(P.hip).normalize());
  const handleL = anchor('handleLeft', -0.3, 1.78, 0.08, upper), handleR = anchor('handleRight', 0.3, 1.78, 0.08, upper);
  const footBar = anchor('footBar', 0, 0.78, -0.78);
  // the pilot's own meshes (hidden with pilot: false): body, head, arms, legs
  const pilotParts = [torso, neck, head, ...legs, ...arms['-1'], ...arms['1']];
  upper.traverse((o) => { if (o.name === 'visor') pilotParts.push(o); });
  // the brake handles: small toggles on the brake lines where the hands hold them (seen with or without a pilot)
  const toggles = {};
  for (const side of [-1, 1]) {
    if (D.simple) { toggles[side] = new THREE.Object3D(); continue; }   // (low: under a pixel at its range)
    const t = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.09, Math.max(4, seg / 2 | 0)), M.dark, upper, 'brake-handle'); t.userData.keep = true; toggles[side] = t;
  }

  // ---- paramotor (src/common/ultralight/powerplant.js): frame, engine, reduction drive, tank, propeller and the
  // segmented cage, hung from the carabiners by two arms; it rides on the pilot's back (the upper-body group)
  // (0.6.8) the unit sits MOTOR_BACK further back than 0.6.6 had it, so the harness's back pad fits between the
  // pilot's reclined back and the frame (the frame came within 2.5 cm of the shoulders); the arms still end on the
  // carabiners
  const MOTOR_BACK = 0.12;
  const motor = new THREE.Group(); motor.name = 'paramotor'; motor.position.z = MOTOR_BACK; upper.add(motor);
  const C = new THREE.Vector3(0, 1.2, 0.66), CAGE_R = 0.7, PROP_R = 0.62;
  const pp = buildPowerplant({ parent: motor, mesh, M, D, C, propR: PROP_R, cageR: CAGE_R, hang: { x: HANG.x, y: HANG.y, z: HANG.z - MOTOR_BACK } });
  const { cage, prop, disc, propRing } = pp;
  anchor('paramotor', 0, 1.2, 0.5, motor);

  // ---- lights: small nav lights on the cage sides (or the harness without a motor), a strobe on top
  const lamp = (name, pos, color, size, parent) => {
    const l = D.simple ? null : mesh(new THREE.SphereGeometry(0.022, D.lens[0], D.lens[1]), new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens');
    if (l) { l.position.copy(pos); l.userData.keep = true; }
    const glow = glowSprite(color, size); glow.position.copy(pos); parent.add(glow);
    const core = glowSprite(color, size * 0.42, THREE.NormalBlending); core.position.copy(pos); parent.add(core);
    LAMP[name] = { lens: l, glow, core, color, parent };
  };
  lamp('navLeft', new THREE.Vector3(-CAGE_R - 0.03, C.y, C.z - 0.02), 0xff2a1f, 0.5, motor);
  lamp('navRight', new THREE.Vector3(CAGE_R + 0.03, C.y, C.z - 0.02), 0x22ff55, 0.5, motor);
  lamp('strobe', new THREE.Vector3(0, C.y + CAGE_R + 0.04, C.z - 0.02), 0xffffff, 1.2, motor);
  const free = new THREE.Group(); free.name = 'free-flight-lights'; upper.add(free);
  lamp('navLeftHarness', new THREE.Vector3(-0.27, 1.15, 0.12), 0xff2a1f, 0.4, free);
  lamp('navRightHarness', new THREE.Vector3(0.27, 1.15, 0.12), 0x22ff55, 0.4, free);
  lamp('strobeHelmet', new THREE.Vector3(0, P.head.y + 0.14, P.head.z + 0.02), 0xffffff, 1.0, free);

  if (D.merge) { mergeStill(rig); mergeStill(upper); mergeStill(motor); }

  function setLivery(livery, { canopyTex }) {
    const c = livery.colors;
    M.canopy.map = canopyTex; M.canopy.needsUpdate = true;
    M.harness.color.setHex(c.primary); M.speedbar.color.setHex(c.primary);
    M.helmet.color.setHex(c.base); M.frame.color.setHex(c.base);
    M.cage.color.setHex(c.accent); M.riser.color.setHex(c.accent);
  }

  // ---- pose
  const groundY = 0;
  const hands = { l: new THREE.Vector3(), r: new THREE.Vector3() };
  const lean = new THREE.Quaternion();
  /** A point of the upper body (its rest position) where the lean puts it, in the rig's frame. */
  const upperX = (v) => v.clone().sub(P.hip).applyQuaternion(lean).add(P.hip);
  const rotBack = (from, v) => { const d = v.clone().sub(from), a = W.deg * DEG; return wingX(from.clone().add(new THREE.Vector3(d.x, d.y * Math.cos(a) - d.z * Math.sin(a), d.y * Math.sin(a) + d.z * Math.cos(a)))); };
  /** Riser tops: the carabiner rides with the upper body; the risers point at the wing (back with it on the ground). */
  function tops(side, sb) { const T = riserTops(side, sb), hang = upperX(T.hang); return { hang, a: rotBack(hang, T.a.clone().sub(T.hang).add(hang)), r: rotBack(hang, T.r.clone().sub(T.hang).add(hang)) }; }
  let legState = placeLegs(0), rigY = 0;
  // rig height over the ground while the feet carry the pilot: hips 0.9 m up standing, 0.76 m running (knees bent)
  const HIP_STAND = 0.9, HIP_RUN = 0.76;
  function pose(p) {
    const L = p.launch || { sit: 1, airborne: 1, run: 0, wingDeg: 0, lean: 0, gait: 0, flare: 0, speed: 0 };
    const air = L.airborne;
    const flare = L.flare || 0, m = flare > 0 ? { ...p.motion, left: Math.max(p.motion.left, flare), right: Math.max(p.motion.right, flare) } : p.motion;
    // height: grounded, the hips stand over the feet; from the lift-off the rig climbs to its flying place (y = 0)
    const hipH = lerp(HIP_STAND, HIP_RUN, L.run);
    rigY = lerp(hipH - P.hip.y, 0, air);
    // the whole glider banks (brake difference) and pitches (flare, speed bar) about PIVOT, only once flying
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.attitude.pitch * DEG * air, 0, -p.attitude.bank * DEG * air, 'ZXY'));
    rig.quaternion.copy(q); rig.position.copy(PIVOT).sub(PIVOT.clone().applyQuaternion(q)); rig.position.y += rigY;
    W.deg = L.wingDeg; W.groundY = air < 1 ? -rigY : -100;
    shapeCanopy(m);
    // the upper body leans about the hips; the seat board swings down behind the legs when standing
    lean.setFromAxisAngle(new THREE.Vector3(1, 0, 0), L.lean * DEG); upperPivot.quaternion.copy(lean);
    seatHinge.rotation.x = -88 * DEG * (1 - L.sit);
    // hands: on the brake handles by the rear risers, pulled down toward the hips (in the upper body's frame)
    const inv = lean.clone().invert();
    for (const side of [-1, 1]) {
      const pull = side < 0 ? m.left : m.right, T = tops(side, m.speedbar);
      const handU = new THREE.Vector3(side * 0.3, lerp(1.78, 1.12, pull), lerp(0.08, 0.16, pull));
      (side < 0 ? hands.l : hands.r).copy(upperX(handU));
      const sh = P.shoulder(side), elbow = sh.clone().lerp(handU, 0.5).add(new THREE.Vector3(side * 0.12, -0.08 + 0.08 * pull, 0.06));
      const [ua, fa, gl] = arms[side];
      setLimb(ua, sh, elbow, 0.05); setLimb(fa, elbow, handU, 0.043); gl.position.copy(handU);
      (side < 0 ? handleL : handleR).position.copy(handU); toggles[side].position.copy(handU).add(new THREE.Vector3(0, -0.03, 0));
      if (side > 0) { throttle.position.copy(handU).add(new THREE.Vector3(0.01, -0.02, -0.01)); throttle.rotation.x = 0.4; trigger.rotation.x = -0.5 * Math.min(1, p.rpm / 2700); }
      for (const r of risers) if (r.side === side) placeBetween(r.m, T.hang, r.k === 'a' ? T.a : T.r);
      void inv;
    }
    legState = placeLegs(m.speedbar, { ...L, groundY: -rigY }); speedbar.position.copy(legState.bar); footBar.position.copy(legState.bar);
    legState.rigY = rigY;
    buildLines(m, hands, p.mode);
    // paramotor
    motor.visible = p.paramotor; free.visible = !p.paramotor; throttle.visible = p.paramotor;
    for (const pm of podParts) pm.visible = !p.paramotor && L.sit >= 1;
    for (const lg of legs) lg.visible = !!(p.paramotor || D.simple || L.sit < 1);
    // no pilot (0.6.8): hide the body; the harness, risers, lines, handles and speed bar keep their places
    if (p.pilot === false) for (const pm of pilotParts) pm.visible = false;
    else for (const pm of pilotParts) if (!legs.includes(pm)) pm.visible = true;
    pp.pose({ propAngle: p.propAngle, propBlur: p.propBlur, demoArc: p.mode === 'demo' && p.paramotor && p.rpm > 0 });
    for (const [name, l] of Object.entries(LAMP)) {
      const base = name.replace(/Harness|Helmet/, ''), lit = !!p.lit[base];
      if (l.lens) l.lens.material.color.setHex(lit ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = lit;
    }
  }

  return {
    group, anchors, lamps: LAMP, groundY, pose, setLivery, materials: M,
    parts: { rig, upper: upperPivot, canopy, lines, motor, prop, disc, propRing, risers, speedbar, free, cage, structure: pp.structure, throttle, seat: seatHinge, lineKinds: () => lineKinds.slice(), lineSegments: () => { const out = []; const a = lineGeo.attributes.position.array; for (let i = 0; i < lineGeo.drawRange.count / 2; i++) out.push([new THREE.Vector3(a[i * 6], a[i * 6 + 1], a[i * 6 + 2]), new THREE.Vector3(a[i * 6 + 3], a[i * 6 + 4], a[i * 6 + 5])]); return out; } },
    legs: () => legState, legLengths: { thigh: L1, shin: L2 }, PROP_R,
    lineCount: () => lineGeo.drawRange.count / 2,
  };
}
