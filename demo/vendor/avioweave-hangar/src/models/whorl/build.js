// build.js - builds Whorl at one level of detail (WHORL_DETAIL). Every level has the same outline, paint, moving
// parts and lights; lower levels use fewer segments, drop the cabin interior and merge still parts. Returns
//   { group, anchors, lamps, groundY, pose(p), setLivery(livery, textures), materials, parts }
// pose(p) puts the rotors, doors, searchlight and lights where whorl.js says.
import * as THREE from 'three';
import { loft, surfacePatch, foilLoop } from '../needle/shape.js';
import { mergeStill, mergeGeometries } from '../needle/lod.js';
import { glowSprite, dimColor, beamTexture } from '../needle/textures.js';
import {
  lerp, clamp, smooth, Z0, Z1, section, bodyPoint, paintU, paintV, PILOT_DOOR, CABIN_DOOR, DOOR_SLIDE, PILOT_SWING,
  COWL, MAST, HUB, TAIL_ROTOR, STAB, ENDPLATE, FIN, SKID, GROUND_Y,
} from './shape.js';
import { ROTOR } from './state.js';

const DEG = Math.PI / 180;

export const WHORL_DETAIL = {
  high: { name: 'high', ringN: 40, zSteps: 64, interior: true, liner: true, bladeSeg: 16, discSeg: 72, tube: [40, 8], lens: [12, 8], merge: false, glassOpacity: 0.2, doorSeg: [10, 8], cutDoors: true },
  medium: { name: 'medium', ringN: 16, zSteps: 24, interior: false, liner: true, bladeSeg: 4, discSeg: 32, tube: [14, 5], lens: [6, 4], merge: true, glassOpacity: 0.72, doorSeg: [4, 3], cutDoors: true },
  low: { name: 'low', ringN: 8, zSteps: 11, interior: false, liner: false, bladeSeg: 1, discSeg: 12, tube: [6, 3], lens: [4, 3], merge: true, glassOpacity: 0.85, doorSeg: [1, 1], cutDoors: false, simple: true },
};

/** x of the body skin at station z and height y (right side; the superellipse solved for x). */
export function sideX(z, y) {
  const q = section(z), yc = (q.top + q.bot) / 2, hh = (q.top - q.bot) / 2;
  const sy = clamp(Math.abs((y - yc) / hh), 0, 1);
  const sn = Math.pow(sy, q.exp / 2), cs = Math.sqrt(Math.max(0, 1 - sn * sn));
  return Math.pow(cs, 2 / q.exp) * q.hw;
}
/** A point on the skin from paint space (u along the length, v up the section), right (+1) or left (-1) side. */
export function skinPoint(side, z, v, out = 0) {
  const q = section(z), y = q.bot + v * (q.top - q.bot);
  return new THREE.Vector3(side * (sideX(z, y) + out), y, z);
}
const paintUV = (g) => {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); uv[i * 2] = clamp(paintU(z)); uv[i * 2 + 1] = paintV(p.getY(i), z); }
  return uv;
};

export function buildWhorlLevel(D) {
  const group = new THREE.Group(); group.name = 'whorl-' + D.name;
  const anchors = {}, LAMP = {};
  const anchor = (name, x, y, z, parent = group) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const role = (m, r) => { m.userData.role = r; return m; };   // which paint role a material takes (paintParts)

  // ---- materials: paint roles first
  const M = {
    skin: role(std(0xffffff, { roughness: 0.38, alphaTest: 0.5 }), 'base'),          // body: the side paint + window/door cut-outs
    door: role(std(0xffffff, { roughness: 0.38, alphaTest: 0.5, side: THREE.DoubleSide }), 'base'),
    base: role(std(0xffffff, { roughness: 0.4 }), 'base'),
    stripe: role(std(0xffffff, { roughness: 0.4 }), 'stripe'),
    accent: role(std(0xffffff, { roughness: 0.4 }), 'accent'),
    glass: null, doorGlass: null,
    _glass: new THREE.MeshStandardMaterial({ color: D.interior ? 0xa9c7dd : 0x3d4f60, roughness: 0.05, metalness: 0.2, transparent: true, opacity: D.glassOpacity, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide }),
    liner: std(0x3a3f46, { roughness: 0.85, side: THREE.BackSide }),
    dark: std(0x24272b, { roughness: 0.7 }), metal: std(0xaeb4bb, { roughness: 0.35, metalness: 0.4 }),
    skid: std(0x3b4046, { roughness: 0.45, metalness: 0.3 }), grille: std(0x24272c, { roughness: 0.9, side: THREE.DoubleSide }),
    blade: std(0xffffff, { vertexColors: true, roughness: 0.45, metalness: 0.15, transparent: true }),
    rubber: std(0x1d1f22, { roughness: 0.9 }),
  };
  // the body's windows show through a cut-out map; the door windows are their own small meshes (no map)
  M.glass = M._glass; delete M._glass;
  M.doorGlass = M.glass.clone(); M.doorGlass.alphaTest = 0;

  // ---- fuselage: one loft from the nose to the end of the boom, painted from the side (shared side patterns)
  const ringN = D.ringN;
  const zAt = (t) => Z0 + (Z1 - Z0) * (t < 0.5 ? 2 * t * t * 0.55 / 0.5 : 0.275 + (t - 0.5) / 0.5 * 0.725);   // more rings at the cabin
  const zs = Array.from({ length: D.zSteps + 1 }, (_, i) => Math.min(Z1, zAt(i / D.zSteps)));
  zs.sort((a, b) => a - b);
  const ringsAt = (zz, grow = 0) => zz.map((z) => Array.from({ length: ringN }, (_, j) => bodyPoint(z, (j / ringN) * Math.PI * 2 + (D.simple ? Math.PI / ringN : 0), grow)));
  mesh(loft(ringsAt(zs), { capStart: true, capEnd: true, uv: paintUV }), M.skin, group, 'fuselage');
  // glass: the cabin part of the body again, 4 mm outside, drawn only where the windows are (inverse cut-out)
  const cabinZ = zs.filter((z) => z <= 0.75);
  const glass = mesh(loft(ringsAt(cabinZ, 0.004), { capStart: true, uv: paintUV }), M.glass, group, 'glass'); glass.renderOrder = 4; glass.userData.keep = true;
  if (D.liner) mesh(loft(ringsAt(cabinZ.filter((z) => z > Z0 + 0.04), -0.02), { capStart: true, capEnd: true }), M.liner, group, 'cabin-lining');

  // ---- engine cowling on the roof, with intake grilles and an exhaust
  {
    const n = D.simple ? 3 : D.interior ? 18 : 8, ring = D.simple ? 6 : D.interior ? 24 : 12;
    const rings = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = lerp(COWL.z0, COWL.z1, t), f = Math.pow(Math.sin(Math.PI * clamp(t * 0.92 + 0.04)), 0.45);
      const hw = COWL.hw * f * (1 - 0.25 * t), top = COWL.y0 + (COWL.top - COWL.y0) * f * (1 - 0.15 * t);
      rings.push(Array.from({ length: ring }, (_, j) => {
        const th = j / ring * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        return new THREE.Vector3(Math.sign(c) * Math.pow(Math.abs(c), 0.75) * hw, COWL.y0 - 0.08 + (s > 0 ? Math.pow(s, 0.75) * (top - COWL.y0 + 0.08) : s * 0.05), z);
      }));
    }
    mesh(loft(rings, { capStart: true, capEnd: true }), M.base, group, 'cowling');
    if (!D.simple) for (const side of [-1, 1]) {
      // engine air intakes: a dark screen on each side of the cowling with a few slats across it
      const x = side * (COWL.hw * 0.9 + 0.006), y0 = COWL.y0 + 0.1, y1 = COWL.y0 + 0.24, z0 = -0.32, z1 = 0.02;
      mesh(surfacePatch((u, v) => new THREE.Vector3(x, lerp(y0, y1, v), lerp(z0, z1, u)), 1, 1, new THREE.Vector3(0, COWL.y0, -0.15)), M.grille, group, 'intake');
      if (D.interior) for (let k = 1; k < 4; k++) {
        const slat = new THREE.BoxGeometry(0.012, 0.01, z1 - z0); slat.translate(x + side * 0.004, lerp(y0, y1, k / 4), (z0 + z1) / 2);
        mesh(slat, M.metal, group, 'intake-slat');
      }
    }
    const ex = new THREE.CylinderGeometry(0.075, 0.09, 0.32, D.simple ? 6 : 14, 1, true); ex.rotateX(-1.1); ex.translate(0.12, COWL.y0 + 0.24, COWL.z1 - 0.18);
    mesh(ex, M.dark, group, 'exhaust');
    const mast = new THREE.CylinderGeometry(MAST.r, MAST.r * 1.25, MAST.y1 - MAST.y0, D.simple ? 6 : 16); mast.translate(0, (MAST.y0 + MAST.y1) / 2, MAST.z);
    mesh(mast, M.metal, group, 'mast');
  }

  // ---- doors: a hinged pilot door and a sliding cabin door each side, cut from the body's own paint
  const doors = {};
  const doorGeo = (side, Dd, z0, z1, v0, v1, out, seg) => {
    const g = surfacePatch((u, v) => skinPoint(side, lerp(z0, z1, u), lerp(v0, v1, v), out), seg[0], seg[1], new THREE.Vector3(0, 1.25, (z0 + z1) / 2));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(paintUV(g), 2));
    return g;
  };
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right';
    for (const [Dd, kind] of [[PILOT_DOOR, 'pilot'], [CABIN_DOOR, 'cabin']]) {
      const out = kind === 'cabin' ? 0.012 : 0.006;
      const pivot = new THREE.Group(); pivot.name = `${kind}-door-${key}`;
      // the hinged door turns about its front edge; the sliding door just moves
      const front = skinPoint(side, Dd.z0, (Dd.v0 + Dd.v1) / 2, out);
      if (kind === 'pilot') pivot.position.set(front.x, 0, front.z);
      group.add(pivot);
      const g = doorGeo(side, Dd, Dd.z0, Dd.z1, Dd.v0, Dd.v1, out, D.doorSeg);
      if (kind === 'pilot') g.translate(-front.x, 0, -front.z);
      mesh(g, M.door, pivot, `${kind}-door`);
      // the door's window: glass a hair outside the door skin
      const w = Dd.win, a = lerp(Dd.z0, Dd.z1, w.inset), b = lerp(Dd.z0, Dd.z1, 1 - w.inset);
      const wg = doorGeo(side, Dd, a, b, w.v0, w.v1, out + 0.003, [Math.max(1, D.doorSeg[0] - 2), Math.max(1, D.doorSeg[1] - 2)]);
      if (kind === 'pilot') wg.translate(-front.x, 0, -front.z);
      const wm = mesh(wg, M.doorGlass, pivot, `${kind}-door-window`); wm.renderOrder = 4;
      if (!D.simple) {   // a dark handle
        const h = new THREE.BoxGeometry(0.02, 0.025, 0.12); const hp = skinPoint(side, Dd.z1 - 0.12, 0.5, out + 0.012);
        h.translate(hp.x - (kind === 'pilot' ? front.x : 0), hp.y, hp.z - (kind === 'pilot' ? front.z : 0)); mesh(h, M.dark, pivot, 'door-handle');
      }
      doors[`${kind}-${key}`] = { pivot, side, kind };
    }
    // the sliding door's rails above and below it, reaching back as far as it slides
    if (!D.simple) for (const v of [CABIN_DOOR.v0 - 0.02, CABIN_DOOR.v1 + 0.015]) {
      const pts = Array.from({ length: 7 }, (_, i) => skinPoint(side, lerp(CABIN_DOOR.z0, CABIN_DOOR.z1 + DOOR_SLIDE.back * 0.9, i / 6), v, 0.006));
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), D.tube[0] / 4 | 0 || 4, 0.012, 5), M.dark, group, 'door-rail');
    }
  }
  anchor('doors', 0.8, 1.3, (CABIN_DOOR.z0 + CABIN_DOOR.z1) / 2);
  anchor('pilotDoors', 0.8, 1.3, (PILOT_DOOR.z0 + PILOT_DOOR.z1) / 2);

  // ---- inside: seats, the instrument panel and controls (high only)
  let panelMat = null;
  if (D.interior) {
    const seat = std(0x2c3036, { roughness: 0.7 }), floorY = 0.66;
    const box = (w, h, d, mat, x, y, z, name, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); const m = mesh(g, mat, group, name); m.position.set(x, y, z); m.rotation.x = rx; return m; };
    box(0.96, 0.04, 2.2, M.dark, 0, floorY + 0.02, -0.75, 'cabin-floor');
    for (const x of [-0.34, 0.34]) {
      box(0.46, 0.1, 0.48, seat, x, floorY + 0.36, -0.95, 'pilot-seat');
      box(0.46, 0.62, 0.09, seat, x, floorY + 0.68, -0.66, 'pilot-seat-back', -0.12);
      const stick = new THREE.CylinderGeometry(0.014, 0.018, 0.5, 6); stick.translate(x, floorY + 0.25, -1.3); mesh(stick, M.dark, group, 'cyclic');
    }
    box(1.3, 0.1, 0.5, seat, 0, floorY + 0.34, 0.25, 'rear-bench');
    box(1.3, 0.62, 0.1, seat, 0, floorY + 0.7, 0.52, 'rear-bench-back', -0.08);
    // panel and glareshield; its displays glow with avionics on
    panelMat = std(0x1a1c20, { emissive: 0x000000, roughness: 0.6 });
    box(1.05, 0.34, 0.06, panelMat, 0, 1.28, -1.72, 'instrument-panel', 0.35);
    box(1.1, 0.05, 0.3, M.dark, 0, 1.47, -1.78, 'glareshield');
    box(0.26, 0.42, 0.42, M.dark, 0, floorY + 0.25, -1.5, 'console');
  }
  anchor('cabin', 0, 1.4, -0.9);

  // ---- tail: stabilizer with endplates, the fin above and below the boom, a tail skid
  const nf = D.simple ? 3 : D.interior ? 12 : 6;
  {
    const loop = foilLoop(0.13, 0, 0, 1, nf);
    const rings = [-1, 1].map((sx) => loop.map(([x, y]) => new THREE.Vector3(sx * STAB.half, STAB.y + y * STAB.chord, STAB.z + x * STAB.chord)));
    mesh(loft(rings, { capStart: true, capEnd: true }), M.stripe, group, 'stabilizer');
    for (const sx of [-1, 1]) {
      const eloop = foilLoop(0.12, 0, 0, 1, nf);
      const er = [STAB.y - ENDPLATE.h * 0.35, STAB.y + ENDPLATE.h * 0.65].map((y, k) => eloop.map(([x, t]) => new THREE.Vector3(sx * (STAB.half + 0.012) + t * ENDPLATE.chord, y, STAB.z + 0.06 + k * 0.08 + x * ENDPLATE.chord)));
      mesh(loft(er, { capStart: true, capEnd: true }), M.accent, group, 'endplate');
    }
    // fin: swept, from under the boom to well above it; the top 18 cm takes the stripe color
    const floop = foilLoop(0.12, 0, 0, 1, nf), chordAt = (y) => lerp(0.82, 0.42, clamp((y - FIN.bottom) / (FIN.top - FIN.bottom))), leAt = (y) => FIN.z0 + (y - FIN.bottom) * FIN.sweep * 0.55;
    const finRing = (y) => floop.map(([x, t]) => new THREE.Vector3(t * chordAt(y), y, leAt(y) + x * chordAt(y)));
    const ys = D.simple ? [FIN.bottom, FIN.top - 0.18] : [FIN.bottom, 1.35, 1.7, 2.0, FIN.top - 0.18];
    mesh(loft(ys.map(finRing), { capStart: true, capEnd: true }), M.base, group, 'fin');
    mesh(loft([FIN.top - 0.18, FIN.top].map(finRing), { capStart: true, capEnd: true }), M.stripe, group, 'fin-tip');
    const skid = new THREE.CylinderGeometry(0.018, 0.018, 0.5, D.simple ? 4 : 8); skid.rotateX(Math.PI / 2 - 0.5); skid.translate(0, FIN.bottom - 0.02, leAt(FIN.bottom) + 0.45);
    mesh(skid, M.skid, group, 'tail-skid');
    // tail rotor gearbox on the left of the fin
    const gb = new THREE.CylinderGeometry(0.06, 0.07, 0.2, D.simple ? 6 : 12); gb.rotateZ(Math.PI / 2); gb.translate(TAIL_ROTOR.x / 2, TAIL_ROTOR.y, TAIL_ROTOR.z);
    mesh(gb, M.dark, group, 'tail-gearbox');
  }

  // ---- skids: two long tubes curling up at the front, two bowed cross tubes, step pads by the doors
  {
    const r = SKID.r, [ts, rs] = D.tube;
    for (const sx of [-1, 1]) {
      const x = sx * SKID.x;
      const pts = [[SKID.z1, r], [SKID.z1 - 1, r], [SKID.z0 + 0.4, r], [SKID.z0, r + 0.01], [SKID.z0 - 0.18, r + 0.08], [SKID.z0 - 0.3, r + 0.24]].map(([z, y]) => new THREE.Vector3(x, y, z));
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), ts, r, rs), M.skid, group, 'skid');
      if (!D.simple) { const st = new THREE.BoxGeometry(0.16, 0.03, 0.3); st.translate(x - sx * 0.02, r + 0.05, (CABIN_DOOR.z0 + CABIN_DOOR.z1) / 2); mesh(st, M.accent, group, 'skid-step'); }
    }
    for (const z of SKID.cross) {
      const pts = [[-SKID.x, r], [-0.98, 0.32], [-0.75, 0.56], [-0.4, 0.64], [0.4, 0.64], [0.75, 0.56], [0.98, 0.32], [SKID.x, r]].map(([x, y]) => new THREE.Vector3(x, y, z));
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), ts, r * 1.05, rs), M.skid, group, 'cross-tube');
    }
  }

  // ---- registration on both sides of the tail boom (the marks texture is Needle's)
  const marks = [];
  for (const side of [-1, 1]) {
    const za = 2.55, zb = 4.25;
    const g = surfacePatch((u, v) => skinPoint(side, lerp(za, zb, u), lerp(0.2, 0.8, v), 0.004), D.simple ? 2 : 8, 2, new THREE.Vector3(0, 1.45, (za + zb) / 2));
    const uv = g.attributes.uv; if (side > 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const m = mesh(g, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), group, 'registration');
    m.userData.keep = true; marks.push(m);
  }

  // ---- main rotor: hub, three blades that droop at rest and cone up at speed, and a blur disc at speed
  const rotorTilt = new THREE.Group(); rotorTilt.name = 'rotor-tilt'; rotorTilt.position.copy(HUB); group.add(rotorTilt);
  const rotor = new THREE.Group(); rotor.name = 'main-rotor'; rotorTilt.add(rotor);
  const hub = new THREE.CylinderGeometry(0.2, 0.24, 0.14, D.simple ? 6 : 20); mesh(hub, M.metal, rotor, 'rotor-hub');
  const cap = new THREE.SphereGeometry(0.12, D.simple ? 6 : 14, 6, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 0.07, 0); mesh(cap, M.metal, rotor, 'rotor-cap');
  const R = ROTOR.radius, R0 = 0.3, CH = 0.3;
  const bladeGeo = (() => {
    // a thin cambered blade along +x from R0 to R, chord across z, tip swept back a little; vertex colors for the
    // tip bands (two rings a hair apart at each band edge keep the colors crisp)
    const loop = foilLoop(0.12, 0.01, 0, 1, D.simple ? 2 : D.interior ? 8 : 4);
    const steps = Math.max(1, D.bladeSeg), xs = Array.from({ length: steps + 1 }, (_, i) => lerp(R0, R, i / steps));
    if (!D.simple) for (const e of [0.2, 0.4]) xs.push(R - e - 0.002, R - e + 0.002);
    xs.sort((a, b) => a - b);
    const rings = xs.map((x) => {
      const tipT = clamp((x - (R - 0.35)) / 0.35), ch = CH * (1 - 0.25 * tipT);
      return loop.map(([cx, cy]) => new THREE.Vector3(x, cy * ch, -ch * 0.25 + cx * ch + tipT * 0.08));
    });
    const g = loft(rings, { capStart: true, capEnd: true });
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  })();
  const bladePivots = [];
  for (let k = 0; k < ROTOR.blades; k++) {
    const arm = new THREE.Group(); arm.rotation.y = k * Math.PI * 2 / ROTOR.blades; rotor.add(arm);
    const flap = new THREE.Group(); flap.position.x = 0.18; arm.add(flap);   // the flapping hinge, just outside the hub
    const b = new THREE.Mesh(bladeGeo, M.blade); b.name = 'main-blade'; b.position.x = -0.18; flap.add(b);
    bladePivots.push(flap);
  }
  const discMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.25, R, D.discSeg, 1), discMat); disc.name = 'rotor-disc'; disc.rotation.x = -Math.PI / 2; disc.visible = false; rotorTilt.add(disc);
  // demo only: the tip-path plane drawn as a ring, so the disc's tilt is easy to read
  const tipRing = new THREE.Mesh(new THREE.TorusGeometry(R, 0.03, 4, D.discSeg), new THREE.MeshBasicMaterial({ color: 0x4fd6ff, transparent: true, opacity: 0.85, toneMapped: false }));
  tipRing.name = 'tip-path-ring'; tipRing.rotation.x = Math.PI / 2; tipRing.visible = false; tipRing.userData.keep = true; rotorTilt.add(tipRing);
  anchor('rotor', R * 0.6, HUB.y + 0.1, HUB.z);

  // ---- tail rotor: two blades on the left of the fin, axis across the body; pedals change their pitch
  const tail = new THREE.Group(); tail.name = 'tail-rotor'; tail.position.copy(TAIL_ROTOR); group.add(tail);
  const TR = ROTOR.tailRadius;
  const tbGeo = (() => {
    const loop = foilLoop(0.12, 0, 0, 1, D.simple ? 2 : 4), rings = [];
    const ys = D.simple ? [0.08, TR] : [0.08, TR - 0.182, TR - 0.178, TR - 0.092, TR - 0.088, TR];
    for (const y of ys) rings.push(loop.map(([cx, cy]) => new THREE.Vector3(cy * 0.14, y, -0.035 + cx * 0.14)));
    const g = loft(rings, { capStart: true, capEnd: true });
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  })();
  const tailPitch = [];
  for (let k = 0; k < ROTOR.tailBlades; k++) {
    const arm = new THREE.Group(); arm.rotation.x = k * Math.PI; tail.add(arm);
    const pitch = new THREE.Group(); arm.add(pitch);
    const b = new THREE.Mesh(tbGeo, M.blade); b.name = 'tail-blade'; pitch.add(b);
    tailPitch.push(pitch);
  }
  const thub = new THREE.CylinderGeometry(0.05, 0.05, 0.08, D.simple ? 6 : 10); thub.rotateZ(Math.PI / 2); mesh(thub, M.metal, tail, 'tail-hub');
  const tdiscMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const tdisc = new THREE.Mesh(new THREE.RingGeometry(0.07, TR, Math.max(8, D.discSeg / 2 | 0), 1), tdiscMat); tdisc.name = 'tail-disc'; tdisc.rotation.y = Math.PI / 2; tdisc.visible = false; group.add(tdisc); tdisc.position.copy(TAIL_ROTOR);
  const tailRing = new THREE.Mesh(new THREE.TorusGeometry(TR, 0.015, 4, Math.max(8, D.discSeg / 2 | 0)), new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.9, toneMapped: false }));
  tailRing.name = 'tail-path-ring'; tailRing.rotation.y = Math.PI / 2; tailRing.position.copy(TAIL_ROTOR); tailRing.visible = false; tailRing.userData.keep = true; group.add(tailRing);
  anchor('tailRotor', TAIL_ROTOR.x - 0.1, TAIL_ROTOR.y + TR * 0.6, TAIL_ROTOR.z);

  // ---- searchlight: under the right side of the cabin on a turret; pan turns it, tilt aims it down
  const SL = new THREE.Vector3(0.46, 0.5, -1.55);
  const slMount = new THREE.Group(); slMount.name = 'searchlight'; slMount.position.copy(SL); group.add(slMount);
  const bracket = new THREE.CylinderGeometry(0.03, 0.04, 0.12, D.simple ? 4 : 8); bracket.translate(0, 0.07, 0); mesh(bracket, M.dark, slMount, 'searchlight-bracket');
  const slPan = new THREE.Group(); slMount.add(slPan);
  const slTilt = new THREE.Group(); slPan.add(slTilt);
  const yoke = new THREE.BoxGeometry(0.3, 0.03, 0.06); yoke.translate(0, 0.0, 0); mesh(yoke, M.dark, slPan, 'searchlight-yoke');
  const housing = new THREE.CylinderGeometry(0.11, 0.095, 0.26, D.simple ? 6 : 18); housing.rotateX(Math.PI / 2); housing.translate(0, -0.1, 0.02);
  mesh(housing, M.stripe, slTilt, 'searchlight-housing');
  const lensMat = new THREE.MeshBasicMaterial({ color: dimColor(0xfff3d6), toneMapped: false });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, D.simple ? 6 : 18), lensMat); lens.name = 'searchlight-lens'; lens.rotation.y = Math.PI; lens.position.set(0, -0.1, -0.111); slTilt.add(lens);
  const beamTex = beamTexture();
  const BEAM = { length: 18, half: 6 * DEG };
  const beamGeo = new THREE.ConeGeometry(Math.tan(BEAM.half) * BEAM.length, BEAM.length, D.simple ? 8 : 28, 1, true); beamGeo.translate(0, -BEAM.length / 2, 0); beamGeo.rotateX(Math.PI / 2);   // apex at the lens, along -Z
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff3d6, map: beamTex, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.name = 'searchlight-beam'; beam.position.set(0, -0.1, -0.12); beam.visible = false; beam.userData.keep = true; slTilt.add(beam);
  const slGlow = glowSprite(0xfff3d6, 0.9); slGlow.position.set(0, -0.1, -0.14); slTilt.add(slGlow);
  // where the beam lands: a soft spot on the ground (in model space: the model stands on y = 0)
  const spotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,245,220,0.9)'); gr.addColorStop(0.6, 'rgba(255,240,210,0.35)'); gr.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const spot = new THREE.Mesh(new THREE.CircleGeometry(1, D.simple ? 8 : 32), new THREE.MeshBasicMaterial({ map: spotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  spot.name = 'searchlight-spot'; spot.rotation.x = -Math.PI / 2; spot.visible = false; spot.userData.keep = true; group.add(spot);
  // demo only: a thin line from the lamp to where it points, so the aim is easy to follow
  const aimLine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }));
  aimLine.name = 'searchlight-aim'; aimLine.visible = false; aimLine.userData.keep = true; group.add(aimLine);
  anchor('searchlightLamp', 0, -0.1, -0.12, slTilt);

  // ---- outside lights: lens + glow, like Needle
  const lamp = (name, pos, color, size, lensR = 0.04, parent = group) => {
    // far away (low) a light is its glow only; the lens would be a pixel
    const l = D.simple ? { material: new THREE.MeshBasicMaterial(), position: pos.clone() }
      : mesh(new THREE.SphereGeometry(lensR, D.lens[0], D.lens[1]), new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens');
    if (!D.simple) { l.position.copy(pos); l.userData.keep = true; }
    const glow = glowSprite(color, size); glow.position.copy(pos); parent.add(glow);
    const core = glowSprite(color, size * 0.42, THREE.NormalBlending); core.position.copy(pos); parent.add(core);
    LAMP[name] = { lens: l, glow, core, color };
    anchor(name, pos.x, pos.y, pos.z, parent);
  };
  lamp('navLeft', new THREE.Vector3(-STAB.half - 0.035, STAB.y + 0.02, STAB.z + 0.02), 0xff2a1f, 0.8);
  lamp('navRight', new THREE.Vector3(STAB.half + 0.035, STAB.y + 0.02, STAB.z + 0.02), 0x22ff55, 0.8);
  lamp('strobeLeft', new THREE.Vector3(-STAB.half - 0.03, STAB.y + ENDPLATE.h * 0.65 + 0.02, STAB.z + 0.2), 0xffffff, 1.5, 0.03);
  lamp('strobeRight', new THREE.Vector3(STAB.half + 0.03, STAB.y + ENDPLATE.h * 0.65 + 0.02, STAB.z + 0.2), 0xffffff, 1.5, 0.03);
  lamp('tail', new THREE.Vector3(0, 1.48, Z1 + 0.03), 0xffffff, 0.7, 0.035);
  lamp('beacon', new THREE.Vector3(0, FIN.top + 0.04, FIN.z0 + (FIN.top - FIN.bottom) * FIN.sweep * 0.55 + 0.2), 0xff1a1a, 1.4, 0.05);
  lamp('beaconBelly', new THREE.Vector3(0, 0.5, 0.3), 0xff1a1a, 0.8, 0.045);
  lamp('landing', new THREE.Vector3(0, 0.66, -2.3), 0xfff6d8, 1.1, 0.06);
  const landCone = (() => {
    const g = new THREE.ConeGeometry(0.5, 6, D.simple ? 8 : 24, 1, true); g.translate(0, -3, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xfff6dc, map: beamTex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.position.copy(LAMP.landing.lens.position); m.rotation.x = Math.PI / 2 - 0.35; m.visible = false; m.userData.keep = true; group.add(m);
    return m;
  })();
  LAMP.landing.cone = landCone;

  // the parts that never move become one mesh per material (medium and low)
  if (D.merge) mergeStill(group);

  // ---- paint
  function setLivery(livery, { paint, mask, doorMask, glassMask, marks: marksTex, tips, discTex, tailDiscTex }) {
    const c = livery.colors;
    M.skin.map = paint; M.skin.alphaMap = D.cutDoors ? mask.cut : mask.noDoors; M.skin.needsUpdate = true;
    M.door.map = paint; M.door.alphaMap = doorMask; M.door.needsUpdate = true;
    M.glass.alphaMap = glassMask; M.glass.needsUpdate = true;
    M.base.color.setHex(c.base); M.stripe.color.setHex(c.primary); M.accent.color.setHex(c.accent);
    for (const m of marks) { m.material.map = marksTex; m.material.needsUpdate = true; }
    // blade colors: dark gray, with the tip bands (outermost first)
    const dark = new THREE.Color(0x2b2e33), cols = tips.map((h) => new THREE.Color(h));
    for (const [g, along, len] of [[bladeGeo, 'x', R], [tbGeo, 'y', TR]]) {
      const p = g.attributes.position, col = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const r = along === 'x' ? p.getX(i) : p.getY(i), band = Math.floor((len - r) / (along === 'x' ? 0.2 : 0.09) + 1e-4);
        const cc = band < cols.length ? cols[band] : dark;
        col.setXYZ(i, cc.r, cc.g, cc.b);
      }
      col.needsUpdate = true;
    }
    discMat.map = discTex; discMat.needsUpdate = true;
    tdiscMat.map = tailDiscTex; tdiscMat.needsUpdate = true;
  }

  // ---- pose: everything the shared animation (whorl.js) says
  const SL_BASE = new THREE.Vector3(), SL_DIR = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  function pose(p) {
    rotorTilt.rotation.set(p.tilt.pitch * DEG, 0, -p.tilt.roll * DEG);   // nose-up cyclic tips the disc back; roll right lowers the right side
    rotor.rotation.y = p.mainAngle;
    for (const f of bladePivots) f.rotation.z = p.coneDeg * DEG;
    M.blade.opacity = 1 - 0.75 * p.mainBlur;
    disc.visible = p.mainBlur > 0.01; discMat.opacity = 0.75 * p.mainBlur; disc.position.y = Math.sin(p.coneDeg * DEG) * R * 0.55;
    tail.rotation.x = p.tailAngle;
    for (const t of tailPitch) t.rotation.y = p.tilt.pedal * DEG;
    tail.children.forEach((c) => { if (c.name !== 'tail-hub') c.visible = p.tailBlur < 0.97; });
    tdisc.visible = p.tailBlur > 0.01; tdiscMat.opacity = 0.8 * p.tailBlur;
    const demo = p.mode === 'demo';
    tipRing.visible = demo; tipRing.position.y = Math.sin(p.coneDeg * DEG) * R;
    tailRing.visible = demo;
    // doors
    for (const d of Object.values(doors)) {
      const k = d.kind === 'pilot' ? (d.side < 0 ? p.pilotLeft : p.pilotRight) : (d.side < 0 ? p.doorLeft : p.doorRight);
      if (d.kind === 'pilot') d.pivot.rotation.y = d.side * smooth(k) * PILOT_SWING * DEG;
      else d.pivot.position.set(d.side * DOOR_SLIDE.out * smooth(k / 0.15), 0, DOOR_SLIDE.back * smooth((k - 0.1) / 0.9));
    }
    // searchlight: pan about the vertical, tilt down; beam, glow and ground spot when on
    slPan.rotation.y = -p.searchlight.pan * DEG;
    slTilt.rotation.x = -p.searchlight.tilt * DEG;
    const on = !!p.lit.searchlight;
    lensMat.color.setHex(on ? 0xfff3d6 : dimColor(0xfff3d6)); beam.visible = on; slGlow.visible = on;
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    lens.getWorldPosition(SL_BASE).applyMatrix4(inv);
    slTilt.getWorldQuaternion(tmpQ); tmpQ.premultiply(new THREE.Quaternion().setFromRotationMatrix(inv));
    SL_DIR.set(0, 0, -1).applyQuaternion(tmpQ);
    const h = SL_BASE.y - GROUND_Y, down = -SL_DIR.y, dist = down > 0.05 ? h / down : Infinity;
    const hits = Number.isFinite(dist) && dist < 60;
    if (hits) {
      const at = SL_BASE.clone().addScaledVector(SL_DIR, dist);
      spot.position.set(at.x, GROUND_Y + 0.01, at.z);
      const r = Math.tan(BEAM.half) * dist, along = Math.atan2(SL_DIR.x, SL_DIR.z);
      spot.scale.set(r, r / Math.max(0.2, down), 1); spot.rotation.set(-Math.PI / 2, 0, along);
      aimLine.position.copy(SL_BASE).add(at).multiplyScalar(0.5); aimLine.scale.set(1, dist, 1);
      aimLine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SL_DIR.clone().negate());
    }
    spot.visible = on && hits;
    aimLine.visible = demo && on && hits;
    // lights
    for (const [name, l] of Object.entries(LAMP)) {
      const lit = !!p.lit[name];
      l.lens.material.color.setHex(lit ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = lit;
      if (l.cone) l.cone.visible = lit;
    }
    if (panelMat) { panelMat.emissive.setHex(p.avionics ? 0x3a7a9a : p.lit.panel ? 0x4a3012 : 0x000000); panelMat.emissiveIntensity = Math.min(2, p.cabinBright); }
    // demo: the glass glows faintly blue-green when a door is moving or open, a teaching hint that it can open
  }

  return {
    group, anchors, lamps: LAMP, groundY: GROUND_Y, pose, setLivery, materials: M,
    parts: { rotor, rotorTilt, disc, tipRing, tail, tdisc, tailRing, doors, searchlight: { mount: slMount, pan: slPan, tilt: slTilt, beam, spot, aimLine, lens }, bladeGeo, tbGeo, marks },
    beam: BEAM,
  };
}
