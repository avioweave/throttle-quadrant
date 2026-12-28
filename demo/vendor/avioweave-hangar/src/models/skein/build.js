// build.js - one level of detail of Skein: envelope (gores, crown, parachute vent, load tapes, turning vents), skirt,
// cables, burner frame with double burner, flames and pilot light, basket with padded rim and fuel tanks, and the
// people aboard. Returns { group, pose(p), setLivery(livery, textures), materials, liveryMeshes }.
import * as THREE from 'three';
import { BASKET, BURNER, MOUTH_Y, SKIRT, ENVELOPE, T_CROWN, T_VENT, T_EQUATOR, envelopePoint, profileAt, paintV, goreV, crownUV } from './shape.js';
import { atlasUV, atlasFor } from '../../common/livery-design.js';
import { mergeStill } from '../needle/lod.js';

export const SKEIN_DETAIL = {
  high: { merge: false, cols: 6, rowsA: 44, rowsB: 10, tapes: 'ribbon', seg: 16, people: true, tanks: true, simple: false },
  medium: { merge: true, cols: 3, rowsA: 18, rowsB: 5, tapes: 'lines', seg: 10, people: true, tanks: true, simple: false },
  low: { merge: true, cols: 1, rowsA: 7, rowsB: 2, tapes: 'none', seg: 6, people: false, tanks: false, simple: true },
};
const LAYOUT = atlasFor('balloon');
const lu = (asset, u, v) => atlasUV(asset, u, v, LAYOUT);

/** A glow hook: the envelope lit from inside by the burner, in its own colors (runs before the livery hook). */
function addGlow(material, glow) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.skeinGlow = glow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 skeinGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * skeinGlow;');
  };
  material.customProgramCacheKey = () => 'skein-glow';
  return material;
}

export function buildSkeinLevel(D, { gores = 16, liveryU, glow }) {
  const group = new THREE.Group();
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.02, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const M = {
    envelope: addGlow(std(0xffffff, { side: THREE.DoubleSide, roughness: 0.8 }), glow),
    skirt: addGlow(std(0xffffff, { side: THREE.DoubleSide, roughness: 0.85 }), glow),
    basket: std(0xffffff, { roughness: 0.95 }),
    rim: std(0x553322, { roughness: 0.75 }), floor: std(0x4a3a2a, { roughness: 1 }),
    frame: std(0x9aa0a6, { metalness: 0.7, roughness: 0.35 }), can: std(0xc8ccd0, { metalness: 0.85, roughness: 0.25 }),
    tank: std(0xdedede, { metalness: 0.5, roughness: 0.4 }), padding: std(0x223355, { roughness: 0.8 }),
    tape: std(0x1548ac, { roughness: 0.7 }), slit: std(0x1a1d22, { side: THREE.DoubleSide, roughness: 1 }),
    skin: std(0xd9a47c, { roughness: 0.8 }), hair: std(0x3a2a20, { roughness: 0.9 }), pants: std(0x2d3540, { roughness: 0.9 }),
    marks: new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false, side: THREE.DoubleSide }),
  };
  M.envelope.userData.role = 'base'; M.tape.userData.role = 'accent'; M.rim.userData.role = 'stripe'; M.padding.userData.role = 'accent';
  const liveryMeshes = [];
  const n = gores;

  // ---- envelope: every gore its own strip (so a livery gore repeats once per gore); band A mouth -> crown cut,
  // band B crown cut -> vent edge (crown projection). uv = procedural paint (u round the whole envelope, v crown..mouth)
  function strip(t0, t1, rows, crown) {
    const pos = [], uv = [], luv = [], idx = [], p = new THREE.Vector3(), cols = D.cols;
    for (let g = 0; g < n; g++) {
      const base = pos.length / 3;
      for (let r = 0; r <= rows; r++) {
        const t = t0 + (t1 - t0) * (r / rows);
        for (let c = 0; c <= cols; c++) {
          const x = c / cols; envelopePoint(g, x, t, n, p);
          pos.push(p.x, p.y, p.z); uv.push((g + x) / n, paintV(t));
          const l = crown ? lu('crown', ...crownUV(p.x, p.z)) : lu('gore', x, goreV(t));
          luv.push(l[0], l[1]);
        }
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const a = base + r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
        idx.push(a, b, e, a, e, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('liveryUv', new THREE.Float32BufferAttribute(luv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }
  const envA = mesh(strip(0, T_CROWN, D.rowsA, false), M.envelope, group, 'envelope');
  const envB = mesh(strip(T_CROWN, T_VENT, D.rowsB, true), M.envelope, group, 'crown');
  liveryMeshes.push(envA, envB);
  // the parachute vent: a cap that lifts (and opens a ring gap) when the vent line is pulled
  const capGeo = strip(T_VENT - 0.012, 1, Math.max(2, D.rowsB >> 1), true);
  const vent = new THREE.Group(); vent.name = 'parachute'; group.add(vent);
  const cap = mesh(capGeo, M.envelope, vent, 'parachute-cap'); liveryMeshes.push(cap);

  // ---- load tapes along every gore seam
  if (D.tapes !== 'none') {
    const rows = D.rowsA + D.rowsB, p = new THREE.Vector3(), q = new THREE.Vector3();
    if (D.tapes === 'ribbon') {
      const pos = [], idx = [], w = 0.05;
      for (let g = 0; g < n; g++) {
        const b0 = pos.length / 3;
        for (let r = 0; r <= rows; r++) {
          const t = T_VENT * (r / rows);
          envelopePoint(g, 0, t, n, p); const out = new THREE.Vector3(p.x, 0, p.z).normalize();
          const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(w);
          q.copy(p).addScaledVector(out, 0.02);
          pos.push(q.x - side.x, q.y, q.z - side.z, q.x + side.x, q.y, q.z + side.z);
        }
        for (let r = 0; r < rows; r++) { const a = b0 + r * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      M.tape.side = THREE.DoubleSide; mesh(geo, M.tape, group, 'load-tapes');
    } else {
      const pts = [];
      for (let g = 0; g < n; g++) for (let r = 0; r < rows; r++) { envelopePoint(g, 0, T_VENT * r / rows, n, p); envelopePoint(g, 0, T_VENT * (r + 1) / rows, n, q); pts.push(p.clone().multiplyScalar(1.002), q.clone().multiplyScalar(1.002)); }
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1548ac })); l.name = 'load-tapes'; group.add(l);
      M.tapeLine = l.material;
    }
  }
  // ---- turning vents: two slits at the equator on opposite sides; one opens with `turn`
  const slits = [-1, 1].map((s) => {
    const { r, y } = profileAt(T_EQUATOR), m = mesh(new THREE.PlaneGeometry(0.5, 2.6), M.slit, group, s < 0 ? 'turn-vent-left' : 'turn-vent-right');
    m.position.set(s * (r * (1 + ENVELOPE.bulge) + 0.03), y - 2.5, 0); m.rotation.y = Math.PI / 2; m.scale.x = 0.01;
    return m;
  });

  // ---- skirt: wraps once round the mouth (livery u = angle, v top -> bottom)
  {
    const seg = Math.max(n, D.seg * 2), rows = D.simple ? 1 : 4, pos = [], uv = [], luv = [], idx = [], r0 = profileAt(0).r;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= seg; i++) {
      const v = r / rows, a = (i / seg) * Math.PI * 2, rr = r0 * (1 + SKIRT.flare * v * v) * 0.995;
      pos.push(Math.sin(a) * rr, MOUTH_Y - SKIRT.h * v, -Math.cos(a) * rr); uv.push(i / seg, 1); const l = lu('skirt', i / seg, v); luv.push(l[0], l[1]);
    }
    for (let r = 0; r < rows; r++) for (let i = 0; i < seg; i++) { const a = r * (seg + 1) + i, b = a + 1, d = a + seg + 1, e = d + 1; idx.push(a, e, b, a, d, e); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('liveryUv', new THREE.Float32BufferAttribute(luv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    liveryMeshes.push(mesh(geo, M.skirt, group, 'skirt'));
  }

  // ---- cables: from each tape's foot at the mouth down to the burner frame corners, then the frame to the basket
  {
    const pts = [], p = new THREE.Vector3(), f = BURNER.frame / 2;
    const corners = [[-f, -f], [f, -f], [f, f], [-f, f]];
    for (let g = 0; g < n; g++) {
      envelopePoint(g, 0, 0, n, p);
      const a = Math.atan2(p.x, -p.z), k = Math.round(((a + Math.PI * 2 + Math.PI / 4) % (Math.PI * 2)) / (Math.PI / 2)) % 4;
      const c = [corners[1], corners[2], corners[3], corners[0]][k] || corners[0];
      pts.push(p.clone(), new THREE.Vector3(c[0], BURNER.y + 0.25, c[1]));
    }
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2a2d31 })); l.name = 'cables'; group.add(l);
  }

  // ---- basket: wicker walls (livery: one basket panel per face), floor, padded rim, uprights to the burner frame
  const B = BASKET;
  {
    const faces = [ // [center, normal-ish rotation, width]
      [[0, B.h / 2, -B.d / 2], Math.PI, B.w], [[B.w / 2, B.h / 2, 0], Math.PI / 2, B.d], [[0, B.h / 2, B.d / 2], 0, B.w], [[-B.w / 2, B.h / 2, 0], -Math.PI / 2, B.d],
    ];
    faces.forEach(([c, ry, w], i) => {
      const geo = new THREE.PlaneGeometry(w, B.h, 1, 1), uv = geo.attributes.uv, luv = new Float32Array(uv.count * 2);
      for (let k = 0; k < uv.count; k++) { const l = lu('basket', uv.getX(k), 1 - uv.getY(k)); luv[k * 2] = l[0]; luv[k * 2 + 1] = l[1]; }
      geo.setAttribute('liveryUv', new THREE.BufferAttribute(luv, 2));
      const m = mesh(geo, M.basket, group, 'basket-side-' + i); m.position.set(...c); m.rotation.y = ry; liveryMeshes.push(m);
      const inner = mesh(geo, M.basket, group, 'basket-inside-' + i); inner.position.set(...c); inner.rotation.y = ry + Math.PI; inner.position.multiplyScalar(0.985); inner.position.y = c[1];
      liveryMeshes.push(inner);
    });
    const floor = mesh(new THREE.BoxGeometry(B.w, B.floor, B.d), M.floor, group, 'basket-floor'); floor.position.y = B.floor / 2;
    const seg = D.simple ? 4 : 8;
    for (const [len, x, z, ry] of [[B.w, 0, -B.d / 2, 0], [B.w, 0, B.d / 2, 0], [B.d, -B.w / 2, 0, Math.PI / 2], [B.d, B.w / 2, 0, Math.PI / 2]]) {
      const r = mesh(new THREE.CapsuleGeometry(B.rim, len, 2, seg), M.rim, group, 'rim'); r.rotation.z = Math.PI / 2; r.rotation.y = ry; r.position.set(x, B.h, z);
      if (ry) { r.rotation.set(Math.PI / 2, 0, 0); }
    }
    // uprights (flexi poles in padded sleeves) from the corners to the burner frame
    const f = BURNER.frame / 2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const a = new THREE.Vector3(sx * (B.w / 2 - 0.08), B.h, sz * (B.d / 2 - 0.08)), b = new THREE.Vector3(sx * f, BURNER.y, sz * f);
      const len = a.distanceTo(b), m = mesh(new THREE.CylinderGeometry(0.035, 0.04, len, D.simple ? 4 : 8), M.padding, group, 'upright');
      m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
    if (D.tanks) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const t = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.85, D.seg), M.tank, group, 'fuel-tank'); t.position.set(sx * (B.w / 2 - 0.2), 0.48, sz * (B.d / 2 - 0.2));
      const cv = mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.5, D.seg, 1, true), M.padding, group, 'tank-cover'); cv.position.copy(t.position); cv.position.y = 0.55;
    }
  }
  // ---- burner: square frame, two burner cans with coils, pilot lights, flames
  const burner = new THREE.Group(); burner.name = 'burner'; burner.position.y = BURNER.y; group.add(burner);
  {
    const f = BURNER.frame;
    for (const [x, z, ry] of [[0, -f / 2, 0], [0, f / 2, 0], [-f / 2, 0, Math.PI / 2], [f / 2, 0, Math.PI / 2]]) {
      const bar = mesh(new THREE.BoxGeometry(f + 0.04, 0.04, 0.04), M.frame, burner, 'burner-frame'); bar.position.set(x, 0, z); bar.rotation.y = ry;
    }
    for (const x of [-0.17, 0.17]) {
      const can = mesh(new THREE.CylinderGeometry(BURNER.can, BURNER.can * 0.85, BURNER.canH, D.seg, 1, D.simple ? false : true), M.can, burner, 'burner-can'); can.position.set(x, 0.18, 0);
      if (!D.simple) { const coil = mesh(new THREE.TorusGeometry(BURNER.can * 0.75, 0.02, 4, D.seg), M.frame, burner, 'burner-coil'); coil.rotation.x = Math.PI / 2; coil.position.set(x, 0.3, 0); }
    }
    if (!D.simple) { const pad = mesh(new THREE.BoxGeometry(f * 0.9, 0.12, 0.12), M.padding, burner, 'burner-handle'); pad.position.set(0, -0.06, f / 2 - 0.05); }
  }
  const flameTex = (() => {   // soft vertical gradient, white-yellow core to transparent tip
    const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(255,250,215,0.95)'); gr.addColorStop(0.18, 'rgba(255,196,80,0.85)'); gr.addColorStop(0.5, 'rgba(255,118,28,0.45)'); gr.addColorStop(1, 'rgba(255,70,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const flames = [-0.17, 0.17].map((x) => {
    const geo = new THREE.CylinderGeometry(0.21, 0.06, 1, D.simple ? 6 : 14, 1, true); geo.translate(0, 0.5, 0);   // (0.7.0: narrow at the nozzle, widening and fading up)
    const m = mesh(geo, flameMat, burner, 'flame'); m.position.set(x, 0.4, 0); m.scale.set(1, 0.01, 1); m.visible = false; return m;
  });
  const pilotMat = new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pilots = [-0.17, 0.17].map((x) => { const m = mesh(new THREE.ConeGeometry(0.025, 0.09, 6, 1, true), pilotMat, burner, 'pilot-light'); m.position.set(x + 0.06, 0.42, 0); return m; });
  // strobe on the frame, instrument light on the rim
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0x555555, toneMapped: false });
  const strobe = mesh(new THREE.SphereGeometry(0.035, 8, 6), strobeMat, burner, 'strobe-lens'); strobe.position.set(BURNER.frame / 2, 0.05, -BURNER.frame / 2);
  const panelMat = new THREE.MeshBasicMaterial({ color: 0x20262c, toneMapped: false });
  const panel = mesh(new THREE.BoxGeometry(0.28, 0.16, 0.05), panelMat, group, 'instruments'); panel.position.set(0, B.h + 0.12, -B.d / 2 + 0.02); panel.rotation.x = -0.5;

  // ---- people: pilot at the front (by the instruments), passengers in the other spots
  const people = [];
  const anchors = {}, spots = [[0.32, -0.24], [-0.32, -0.24], [0.32, 0.26], [-0.32, 0.26]];
  const anchor = (name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); group.add(o); anchors[name] = o; return o; };
  anchor('seatMount', spots[0][0], BASKET.floor, spots[0][1]);   // where the pilot stands (feet on the basket floor)
  anchors.spots = spots.map(([x, z], i) => anchor(i ? `spot${i}` : 'pilotSpot', x, BASKET.floor, z));
  anchor('burner', 0, BURNER.y, 0); anchor('basket', 0, BASKET.h, 0); anchor('top', 0, MOUTH_Y + ENVELOPE.height, 0);
  if (D.people) {
    const coats = [0x8a2b2b, 0x2b5a8a, 0x3c7a4a, 0x8a6a2b];
    spots.forEach(([x, z], i) => {
      const p = new THREE.Group(); p.name = i ? 'passenger' : 'pilot'; group.add(p);
      const coat = std(coats[i]); const seg = D.seg > 10 ? 12 : 8;
      const legs = mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.8, seg), M.pants, p, 'legs'); legs.position.y = 0.46;
      const body = mesh(new THREE.CapsuleGeometry(0.17, 0.42, 3, seg), coat, p, 'torso'); body.position.y = 1.15;
      const head = mesh(new THREE.SphereGeometry(0.11, seg, seg >> 1), M.skin, p, 'head'); head.position.y = 1.62;
      const hat = mesh(new THREE.SphereGeometry(0.115, seg, seg >> 1, 0, Math.PI * 2, 0, Math.PI / 2), i ? M.hair : M.padding, p, 'hat'); hat.position.y = 1.64;
      p.position.set(x, 0, z); p.rotation.y = Math.atan2(x, -z) + Math.PI;   // facing out a little
      p.userData = { legs, body, head, hat };
      people.push(p);
    });
  }
  // ---- registration on two opposite sides at the widest part (decals on the envelope)
  const marks = [];
  {
    const cols = 10, rows = 3, span = 0.11, tc = T_EQUATOR, dt = 0.045;
    for (const [side, center] of [[1, 0.25], [-1, 0.75]]) {
      const pos = [], uv = [], idx = [], p = new THREE.Vector3();
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        const f = center + (c / cols - 0.5) * span, t = tc + dt - (2 * dt) * (r / rows);
        envelopePoint(Math.floor(f * n), (f * n) % 1, t, n, p); p.multiplyScalar(1.006);
        pos.push(p.x, p.y, p.z); uv.push(1 - c / cols, 1 - r / rows);   // (0.7.0: reads upright from outside; was turned half round)
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b, e, a, e, d); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      marks.push(mesh(geo, M.marks, group, 'registration'));
    }
  }

  if (D.merge) mergeStill(group, ['turn-vent-left', 'turn-vent-right', 'registration', 'instruments']);

  // ---- paint and liveries
  for (const k of ['envelope', 'skirt', 'basket']) M[k].userData.livery = 'balloon';
  function setLivery(l, { envelopeTex, basketTex, marksTex }) {
    M.envelope.map = envelopeTex; M.envelope.needsUpdate = true;
    M.skirt.color.setHex(l.colors.base);
    M.basket.map = basketTex; M.basket.needsUpdate = true;
    M.rim.color.setHex(l.colors.primary); M.tape.color.setHex(l.colors.accent); if (M.tapeLine) M.tapeLine.color.setHex(l.colors.accent);
    M.padding.color.setHex(l.colors.accent);
    M.marks.map = marksTex; M.marks.needsUpdate = true; for (const m of marks) m.visible = !!marksTex;
  }
  function pose(p) {
    vent.position.y = p.vent * 0.7;                   // the cap lifts, opening a ring to spill air
    slits[0].scale.x = Math.max(0.01, -p.turn); slits[1].scale.x = Math.max(0.01, p.turn);
    const on = p.flame > 0.02;
    flames.forEach((f, i) => {
      f.visible = on;
      const flick = 1 + 0.12 * Math.sin(p.time * 37 + i * 2.1) + 0.08 * Math.sin(p.time * 61 + i);
      f.scale.set(0.8 + 0.4 * p.flame, Math.max(0.01, p.flame * 2.6 * flick), 0.8 + 0.4 * p.flame);
    });
    flameMat.opacity = Math.min(1, p.flame * 1.2);
    for (const pl of pilots) pl.visible = p.pilotLight;
    strobeMat.color.setHex(p.lit.strobe ? 0xffffff : 0x555555);
    panelMat.color.setHex(p.lit.panel ? 0x9fe8b0 : 0x20262c);
    people.forEach((q, i) => {
      q.visible = (i === 0 && p.pilot !== false) || (i > 0 && i <= p.crew);
      const sit = p.pose === 'seated', u = q.userData;
      u.legs.scale.y = sit ? 0.55 : 1; u.legs.position.y = sit ? 0.29 : 0.46;
      u.body.position.y = sit ? 0.78 : 1.15; u.head.position.y = sit ? 1.25 : 1.62; u.hat.position.y = sit ? 1.27 : 1.64;
    });
  }
  return { group, pose, setLivery, materials: M, liveryMeshes, flames, people, burner, anchors, groundY: 0, parts: { vent, slits } };
}
