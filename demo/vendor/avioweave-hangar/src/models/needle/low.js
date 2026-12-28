// low.js - Needle at the low level of detail: a few hundred triangles for far away. The same outline as the other
// levels (it uses the same section, wing and tail numbers with very few points). The fuselage keeps the paint
// texture and the wings and tail keep the wing paint picture (so every paint pattern looks the same at every level);
// the canopy, spinner, gear and blades have their colors baked into the mesh (vertex colors). Still moving: gear,
// propeller, flaps, ailerons, elevator with its trim tab, rudder. Lights are glow sprites only. No cabin, cowl
// flaps, doors, pitot tube, de-ice boots or registration marks: at this distance they would be a pixel or two.
import * as THREE from 'three';
import {
  lerp, Z0, Z1, bodyPoint, paintUV, canopyEdge, glassY, CABIN, DIHEDRAL, WING, wingChord, wingLE, wingY, wingSurfaceY,
  wingHingePoint, GAP, FLAP, AILERON, STAB, ELEV, TAB, FIN, RUDDER, stabPlace, finPlace, loft, wingRings, tailLoft,
  surfacePatch, makeHinge, surfaceUV, SPINNER,
} from './shape.js';
import { propDiscTexture, glowSprite } from './textures.js';
import { bladeGeometry, tintBladeTips } from './prop.js';
import { CANOPY_FRONT, CANOPY_REAR, CANOPY_SPLIT, CANOPY_SLIDE, glassGeometry } from './canopy.js';
import { mergeGeometries } from './lod.js';

const DEG = Math.PI / 180;
const FIXED = { glass: 0x24303b, metal: 0xc9ced5, tire: 0x3c4046, dark: 0x2a2e33 };
const UV_WING = surfaceUV('wing'), UV_TAIL = surfaceUV('tail'), UV_FIN = surfaceUV('fin');

export function buildLow({ trimTabColor = null } = {}) {
  const group = new THREE.Group(); group.name = 'needle-low';
  const anchors = {}, LAMP = {};
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.05 });
  const surf = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 });
  const tabMat = trimTabColor == null ? surf : new THREE.MeshStandardMaterial({ color: trimTabColor, roughness: 0.5 });
  const colored = [];   // { geometry, keys } for recoloring when the livery changes
  // give a geometry a color key ('spinner' or one of FIXED) and drop its uv
  const key = (g, k) => { g.deleteAttribute('uv'); g.userData.keys = new Array(g.attributes.position.count).fill(k); return g; };
  const paintable = (g) => {
    const keys = g.userData.keys;
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(keys.length * 3), 3));
    colored.push({ geometry: g, keys });
    return g;
  };
  const combine = (geos) => { const g = mergeGeometries(geos); g.userData.keys = geos.flatMap((x) => x.userData.keys); g.computeVertexNormals(); return paintable(g); };

  // ---- fuselage: 8 sides, 7 stations, capped at both ends, keeps the paint texture
  const rings = Array.from({ length: 7 }, (_, i) => lerp(Z0, Z1, i / 6)).map((z) => Array.from({ length: 8 }, (_, j) => bodyPoint(z, (j / 8) * Math.PI * 2 + Math.PI / 8)));
  const fuse = new THREE.Mesh(loft(rings, { capStart: true, capEnd: true, uv: paintUV }), skin); fuse.name = 'fuselage'; group.add(fuse);

  // ---- canopy and spinner: one vertex-colored mesh
  const still = [];
  still.push(key(glassGeometry(CANOPY_FRONT, CANOPY_SPLIT, 2, 4), 'glass'));   // windscreen
  // the sliding hood: its own small mesh, moved by pose()
  const hood = new THREE.Mesh(paintable(key(glassGeometry(CANOPY_SPLIT, CANOPY_REAR, 3, 4), 'glass')), mat); hood.name = 'canopy-hood'; group.add(hood);
  const spin = new THREE.ConeGeometry(SPINNER.r, SPINNER.len, 8); spin.rotateX(-Math.PI / 2); spin.translate(0, 1.25, -3.92 - SPINNER.len / 2);
  still.push(key(spin, 'spinner'));
  const stillMesh = new THREE.Mesh(combine(still), mat); stillMesh.name = 'still-parts'; group.add(stillMesh);
  still.forEach((g) => g.dispose());

  // ---- fixed wings, wingtips, stabilizer and fin: one mesh with the wing paint picture
  const fixed = [];
  for (const side of [-1, 1]) {
    const cut = FLAP.x - GAP / 2;
    for (const [s0, s1, to] of [[WING.root, FLAP.s0, 1], [FLAP.s0, FLAP.s1, cut], [FLAP.s1, AILERON.s0, 1], [AILERON.s0, AILERON.s1, cut], [AILERON.s1, WING.tipStart, 1]]) {
      fixed.push(loft(wingRings(side, s0, s1, 1, { to, n: 3 }), { capStart: true, capEnd: true, uv: UV_WING }));
    }
    fixed.push(loft(wingRings(side, WING.tipStart, WING.span, 1, { tipRound: true, n: 3 }), { capStart: true, capEnd: true, uv: UV_WING }));
    fixed.push(tailLoft({ place: stabPlace(side), s1: STAB.span, chord: STAB.chord, le: STAB.le, t: STAB.t, steps: 1, n: 3, uv: UV_TAIL }));
  }
  fixed.push(tailLoft({ place: finPlace, s1: FIN.span, chord: FIN.chord, le: FIN.le, t: FIN.t, steps: 1, n: 3, uv: UV_FIN }));
  const fixedMesh = new THREE.Mesh(mergeGeometries(fixed), surf); fixedMesh.geometry.computeVertexNormals(); fixedMesh.name = 'wings-and-tail'; group.add(fixedMesh);
  fixed.forEach((g) => g.dispose());

  // ---- moving surfaces (same hinge lines as the other levels)
  const parts = { flaps: {}, ailerons: {}, elevators: {} };
  let tab = null;
  for (const side of [-1, 1]) {
    const k = side < 0 ? 'left' : 'right';
    const surface = (S, name, want) => {
      const x0 = S.x + GAP / 2, s0 = S.s0 + 0.01, s1 = S.s1 - 0.01;
      const h = makeHinge(group, wingHingePoint(side, s0, x0), wingHingePoint(side, s1, x0), wingHingePoint(side, (s0 + s1) / 2, 1), want, `${name}-${k}-hinge`);
      h.add(new THREE.Mesh(loft(wingRings(side, s0, s1, 1, { from: x0, n: 2 }), { capStart: true, capEnd: true, uv: UV_WING }), surf)).name = `${name}-${k}`;
      return h;
    };
    parts.flaps[k] = surface(FLAP, 'flap', new THREE.Vector3(0, -1, 0));
    parts.ailerons[k] = surface(AILERON, 'aileron', new THREE.Vector3(0, 1, 0));
    const place = stabPlace(side), a = place(0, ELEV.le(0), 0), b = place(STAB.span, ELEV.le(STAB.span), 0);
    const h = makeHinge(group, a, b, place(0.8, ELEV.le(0.8) + ELEV.chord(0.8), 0), new THREE.Vector3(0, 1, 0), `elevator-${k}-hinge`);
    const piece = (s0, s1, from, to) => tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: 1, from, to, n: 2, uv: UV_TAIL });
    if (side > 0) h.add(new THREE.Mesh(piece(0, STAB.span, 0, 1), surf)).name = 'elevator';
    else {
      const ps = [piece(0, TAB.s0, 0, 1), piece(TAB.s0, TAB.s1, 0, TAB.x - GAP / 2), piece(TAB.s1, STAB.span, 0, 1)];
      const e = new THREE.Mesh(mergeGeometries(ps), surf); e.geometry.computeVertexNormals(); e.name = 'elevator'; h.add(e);
      ps.forEach((g) => g.dispose());
      const x0 = TAB.x + GAP / 2, s0 = TAB.s0 + 0.01, s1 = TAB.s1 - 0.01, mid = (s0 + s1) / 2;
      tab = makeHinge(h.group, place(s0, ELEV.le(s0) + x0 * ELEV.chord(s0), 0), place(s1, ELEV.le(s1) + x0 * ELEV.chord(s1), 0), place(mid, ELEV.le(mid) + ELEV.chord(mid), 0), new THREE.Vector3(0, -1, 0), 'trim-tab-hinge', a);
      tab.add(new THREE.Mesh(tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: 1, from: x0, n: 2, uv: UV_TAIL }), tabMat)).name = 'trim-tab';
    }
    parts.elevators[k] = h;
  }
  const ra = finPlace(0, RUDDER.le(0), 0), rb = finPlace(FIN.span, RUDDER.le(FIN.span), 0);
  const rudder = makeHinge(group, ra, rb, finPlace(0.5, RUDDER.le(0.5) + RUDDER.chord(0.5), 0), new THREE.Vector3(1, 0, 0), 'rudder-hinge');
  rudder.add(new THREE.Mesh(tailLoft({ place: finPlace, s1: FIN.span, chord: RUDDER.chord, le: RUDDER.le, t: RUDDER.t, steps: 1, n: 3, uv: UV_FIN }), surf)).name = 'rudder';

  // ---- gear: a box leg and a short 8-sided wheel per leg (same pivots and lengths as the other levels)
  const MAIN_S = 1.85, MAIN_LEG = 0.74, MAIN_X = 0.38, WHEEL_R = 0.21, NOSE_R = 0.17, NOSE_Z = -3.05;
  const legGeo = (len, wheelR, wheelX, w) => {
    const leg = key(new THREE.BoxGeometry(0.06, len, 0.06), 'metal'); leg.translate(0, -len / 2, 0);
    const wh = key(new THREE.CylinderGeometry(wheelR, wheelR, w, 8), 'tire'); wh.rotateZ(Math.PI / 2); wh.translate(wheelX, -len, 0);
    const g = combine([leg, wh]); leg.dispose(); wh.dispose(); return g;
  };
  const mains = {};
  for (const side of [-1, 1]) {
    const k = side < 0 ? 'left' : 'right', pivot = new THREE.Group();
    pivot.position.set(side * MAIN_S, wingSurfaceY(MAIN_S, MAIN_X, false) + 0.035, wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S));
    const m = new THREE.Mesh(legGeo(MAIN_LEG, WHEEL_R, -side * 0.055, 0.12), mat); m.name = `gear-${k}`; pivot.add(m);
    group.add(pivot); mains[k] = pivot;
  }
  const groundY = mains.left.position.y - MAIN_LEG - WHEEL_R;
  const nosePivot = new THREE.Group(); nosePivot.position.set(0, 0.98, NOSE_Z); group.add(nosePivot);
  const noseLeg = nosePivot.position.y - groundY - NOSE_R;
  { const m = new THREE.Mesh(legGeo(noseLeg, NOSE_R, 0, 0.1), mat); m.name = 'gear-nose'; nosePivot.add(m); }

  // ---- propeller: the same sculpted blade with very few points (prop.js), and the blur disc when it turns fast
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.set(0, 1.25, -3.92); group.add(prop);
  const blades = new THREE.Group(); blades.position.z = -0.12; prop.add(blades);
  let bladesGeo = null;
  {
    const one = bladeGeometry({ stations: 4, half: 2 }), two = one.clone(); two.rotateZ(Math.PI);
    const g = mergeGeometries([one, two]); g.computeVertexNormals();
    const f = one.userData.isTip; g.userData.isTip = new Uint8Array([...f, ...f]); bladesGeo = g;
    one.dispose(); two.dispose();
    blades.add(new THREE.Mesh(g, mat)).name = 'blades';
  }
  const discMat = new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.97, 12), discMat); disc.position.z = -0.12; disc.visible = false; prop.add(disc);

  // ---- lights: glow sprites only (a little bigger, so they still show from far away)
  const lamp = (name, pos, color, size, parent = group) => {
    const glow = glowSprite(color, size * 1.4); glow.position.copy(pos); parent.add(glow);
    LAMP[name] = { glow, color };
  };
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  lamp('navLeft', new THREE.Vector3(-WING.span - 0.01, wingY(WING.span), tipZ(0.22)), 0xff2a1f, 0.9);
  lamp('navRight', new THREE.Vector3(WING.span + 0.01, wingY(WING.span), tipZ(0.22)), 0x22ff55, 0.9);
  lamp('strobeLeft', new THREE.Vector3(-WING.span - 0.01, wingY(WING.span) + 0.02, tipZ(0.5)), 0xffffff, 1.6);
  lamp('strobeRight', new THREE.Vector3(WING.span + 0.01, wingY(WING.span) + 0.02, tipZ(0.5)), 0xffffff, 1.6);
  lamp('tail', new THREE.Vector3(0, 1.48, 3.93).sub(ra), 0xffffff, 0.8, rudder.group);
  lamp('strobeTail', new THREE.Vector3(0, 1.62, 3.98).sub(ra), 0xffffff, 1.4, rudder.group);
  lamp('beacon', new THREE.Vector3(0, 2.5, 3.3), 0xff1a1a, 1.4);
  lamp('landing', new THREE.Vector3(-2.5, wingSurfaceY(2.5, 0.01, true) - 0.04, wingLE(2.5) - 0.015), 0xfff6d8, 1.2);
  lamp('taxi', new THREE.Vector3(0, -noseLeg * 0.42, -0.07), 0xffe8bc, 0.6, nosePivot);

  function setLivery(livery, { paint, surface, pc }) {
    skin.map = paint; skin.needsUpdate = true;
    surf.map = surface; surf.needsUpdate = true;
    tintBladeTips(bladesGeo, pc.propTip);
    const hex = { spinner: pc.spinner ?? 0xd4d8dc, ...FIXED };
    const lin = Object.fromEntries(Object.entries(hex).map(([k, h]) => [k, new THREE.Color(h)]));
    for (const { geometry, keys } of colored) {
      const c = geometry.attributes.color;
      keys.forEach((k, i) => { const col = lin[k] || lin.dark; c.setXYZ(i, col.r, col.g, col.b); });
      c.needsUpdate = true;
    }
  }

  function pose(p) {
    for (const side of ['left', 'right']) {
      const sgn = side === 'left' ? -1 : 1;
      mains[side].rotation.z = -sgn * (1 - p.legs[side]) * (Math.PI / 2 - Math.atan(DIHEDRAL));
    }
    nosePivot.rotation.x = -(1 - p.legs.nose) * Math.PI / 2;
    blades.rotation.z = -p.bladeAngle;
    blades.visible = p.blur < 0.95;
    disc.visible = p.blur > 0.01; discMat.opacity = 0.9 * p.blur;
    const A = p.angles;
    parts.ailerons.right.set(A.aileron * DEG); parts.ailerons.left.set(-A.aileron * DEG);
    parts.elevators.right.set(A.elevator * DEG); parts.elevators.left.set(A.elevator * DEG);
    rudder.set(A.rudder * DEG);
    parts.flaps.right.set(A.flaps * DEG); parts.flaps.left.set(A.flaps * DEG);
    tab.set(A.tab * DEG);
    const c = p.motion.canopy, cs = c * c * (3 - 2 * c); hood.position.set(0, cs * CANOPY_SLIDE.lift, cs * CANOPY_SLIDE.back);
    for (const [name, on] of Object.entries(p.lit)) if (LAMP[name]) LAMP[name].glow.visible = !!on;
  }

  return { group, anchors, lamps: LAMP, groundY, jacks: null, pose, setLivery, parts: { ...parts, rudder, tab, hood } };
}
