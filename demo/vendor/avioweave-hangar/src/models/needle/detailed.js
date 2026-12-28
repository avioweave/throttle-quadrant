// detailed.js - builds Needle at the high or medium level of detail (see lod.js DETAIL for what changes between
// them). The low level has its own, much simpler builder (low.js). Each builder returns the same small interface:
//   { group, anchors, lamps, groundY, jacks, pose(p), setLivery(livery, textures) }
// where pose(p) puts every moving part and light where the shared animation (needle.js) says.
import * as THREE from 'three';
import {
  clamp, smooth, lerp, Z0, Z1, section, bodyPoint, sideX, paintUV, CABIN, CANOPY, CANOPY_TOP, glassY, canopyEdge, topY,
  DIHEDRAL, WING, wingChord, wingLE, wingY, wingT, foilLoop, wingSurfaceY, wingHingePoint, GAP, FLAP, AILERON, STAB, ELEV,
  TAB, FIN, RUDDER, stabPlace, finPlace, loft, wingRings, tailLoft, surfacePatch, makeHinge, surfaceUV, SPINNER, INLET,
} from './shape.js';
import { bladeGeometry, tintBladeTips } from './prop.js';
import { CANOPY_FRONT, CANOPY_REAR, CANOPY_SPLIT, CANOPY_SLIDE, hoodOffset, glassGeometry, glassPoint, bowPoints, railPoints } from './canopy.js';
import { shimmerTexture, propDiscTexture, beamTexture, glowSprite, dimColor } from './textures.js';
import { buildCabin } from './cabin.js';
import { fixture } from './lights.js';
import { addLiveryShader } from '../../common/livery-design.js';
import { NOSE_END } from './livery-uv.js';
import { mergeStill, mergeGeometries } from './lod.js';
import { LIMITS } from './state.js';
import { luminance } from './livery.js';

const UV_WING = surfaceUV('wing'), UV_TAIL = surfaceUV('tail'), UV_FIN = surfaceUV('fin');

const DEG = Math.PI / 180;

export function buildDetailed(D, { trimTabColor = null, liveryU = null } = {}) {
  const group = new THREE.Group();
  group.name = 'needle-' + D.name;
  const anchors = {};
  const anchor = (name, x, y, z, parent = group) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const P = (n) => Math.max(2, Math.round(n * D.patch));   // surface patch resolution
  const steps = (len) => Math.max(1, Math.round(len / D.wingStep));
  const n = D.foilN;

  // materials that follow the livery
  const M = {
    skin: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05 }),
    base: std(0xffffff), baseDS: std(0xffffff, { side: THREE.DoubleSide }), primary: std(0xffffff), fin: std(0xffffff),
    spinner: std(0xcccccc, { metalness: 0.6, roughness: 0.3, emissive: 0x000000 }),
    // struts and hubs: light and only a little metallic (with no environment map, shiny metal looks black)
    metal: std(0xc9ced5, { metalness: 0.3, roughness: 0.38 }), dark: std(0x2a2e33, { roughness: 0.8 }),
    tire: std(0x474c53, { roughness: 0.85 }), rim: std(0xe9edf1, { roughness: 0.4, metalness: 0.15 }),
    cowlFlap: std(0x6d7580, { roughness: 0.55, side: THREE.DoubleSide }), exit: new THREE.MeshBasicMaterial({ color: 0x0b0d10, side: THREE.DoubleSide }),
    well: new THREE.MeshBasicMaterial({ color: 0x15181c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    // the wings, tail and fin wear the surface paint picture (livery.js drawSurfacePaint)
    surface: std(0xffffff),
    // the blades' dark finish and yellow tips are vertex colors of one sculpted mesh (prop.js)
    blade: std(0xffffff, { roughness: 0.6, vertexColors: true }),
    // high: nearly clear, so the cabin shows through; medium: dark tinted (there is no cabin inside)
    glass: D.cabin
      ? new THREE.MeshStandardMaterial({ color: 0xb8d4ea, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, emissive: 0x000000, depthWrite: false, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color: 0x5d7488, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55, emissive: 0x000000, depthWrite: false, side: THREE.DoubleSide }),
    boot: std(0x26292d, { roughness: 0.85, emissive: 0x000000 }),
  };
  M.tab = trimTabColor == null ? M.surface : std(trimTabColor, { roughness: 0.5 });

  // ---- fuselage (paint uv from the rest position, per the livery contract)
  const ringN = D.ringN, zs = [];
  for (let i = 0; i <= D.zSteps; i++) zs.push(lerp(Z0, Z1, i / D.zSteps));
  // a ring exactly at the cowl's aft edge, so no triangle spans the nose and body islands of a mask livery
  if (!zs.some((z) => Math.abs(z - NOSE_END) < 0.03)) { zs.push(NOSE_END); zs.sort((a, b) => a - b); }
  const rings = zs.map((z) => Array.from({ length: ringN }, (_, j) => bodyPoint(z, (j / ringN) * Math.PI * 2)));
  const fuseGeo = loft(rings, { capEnd: true, uv: paintUV });
  if (D.cabin) {
    // the cabin opening: the skin is cut away under the canopy (a smooth ellipse, in the skin's shader), so you can
    // see in through the glass
    M.skin.customProgramCacheKey = () => 'skin-cabin-cut';
    M.skin.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { vec2 e = vec2(vRest.x / ${CABIN.hx.toFixed(3)}, (vRest.z - (${CABIN.zc.toFixed(3)})) / ${CABIN.hz.toFixed(3)});
          if (vRest.y > 1.45 && dot(e, e) < 1.0) discard; }`);
    };
  }
  mesh(fuseGeo, M.skin, group, 'fuselage');
  // ---- cowl front: a closed face behind the spinner (the body is not hollow), with two small cooling-air inlets
  // beside the spinner, dark inside
  {
    const C = new THREE.Vector3(0, 1.25, Z0 - 0.004), R0 = SPINNER.r + 0.005;
    const face = surfacePatch((u, v) => {
      const th = u * Math.PI * 2, outer = bodyPoint(Z0, th), inner = new THREE.Vector3(R0 * Math.cos(th), 1.25 + R0 * Math.sin(th), Z0 - 0.004);
      return v < 0.75 ? outer.lerp(inner, v / 0.75) : inner.lerp(C, (v - 0.75) / 0.25);
    }, ringN, 4, new THREE.Vector3(0, 1.25, Z0 + 1));
    mesh(face, M.base, group, 'cowl-front');
    // the intakes: rounded rectangles, dark inside, with a rim and three slats across
    const rr = (w, h, r) => { const sh = new THREE.Shape(), x = -w / 2, y = -h / 2; sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h); sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return sh; };
    for (const side of [-1, 1]) {
      const cx = side * INLET.x, cy = INLET.y;
      const hole = new THREE.ShapeGeometry(rr(INLET.w, INLET.h, 0.025), D.cabin ? 4 : 2); hole.rotateY(Math.PI); hole.translate(cx, cy, Z0 - 0.007);
      mesh(hole, M.exit, group, 'cowl-inlet');
      const rimPts = rr(INLET.w + 0.012, INLET.h + 0.012, 0.03).getSpacedPoints(D.cabin ? 32 : 12).map((p) => new THREE.Vector3(cx + p.x, cy + p.y, Z0 - 0.009));
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), D.cabin ? 40 : 12, 0.006, 5, true), M.base, group, 'cowl-inlet-lip');
      for (const k of [-1, 0, 1]) {
        const slat = new THREE.BoxGeometry(INLET.w * 0.9, 0.006, 0.01); slat.translate(cx, cy + k * INLET.h * 0.27, Z0 - 0.012);
        mesh(slat, M.dark, group, 'cowl-inlet-slat');
      }
    }
  }
  // ---- canopy: a fixed windscreen and a glass hood that slides back on two rails (canopy.js). A dark frame runs
  // round the opening where the glass meets the skin, with bows across the glass at the joint and the hood's ends.
  const edgeAt = (f, lift = 0) => canopyEdge(f).add(new THREE.Vector3(0, lift, 0));
  const frameTube = (pts, r, closed = false, segs = D.frameSeg[0] / 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), Math.max(8, segs | 0), r, D.frameSeg[1], closed);
  {
    const pts = Array.from({ length: 64 }, (_, i) => edgeAt((i / 64) * Math.PI * 2, 0.006));
    mesh(frameTube(pts, 0.016, true, D.frameSeg[0]), M.dark, group, 'canopy-frame');
    const [nu, nv] = D.canopy;
    const wind = mesh(glassGeometry(CANOPY_FRONT, CANOPY_SPLIT, Math.max(3, nu / 3 | 0), nv * 2), M.glass, group, 'windscreen'); wind.renderOrder = 4;
    mesh(frameTube(bowPoints(CANOPY_SPLIT - 0.012), 0.014), M.dark, group, 'windscreen-bow');
    for (const rail of railPoints(D.cabin ? 12 : 4)) mesh(frameTube(rail, 0.009, false, D.cabin ? 24 : 6), M.dark, group, 'canopy-rail');
  }
  const hood = new THREE.Group(); hood.name = 'canopy-hood'; group.add(hood);
  {
    const [nu, nv] = D.canopy;
    const glass = new THREE.Mesh(glassGeometry(CANOPY_SPLIT, CANOPY_REAR, nu, nv * 2), M.glass); glass.name = 'canopy-glass'; glass.renderOrder = 4; hood.add(glass);
    mesh(frameTube(bowPoints(CANOPY_SPLIT + 0.008, 16, 0.01), 0.016), M.dark, hood, 'canopy-bow');
    // the hood's lower edges: a frame strip along each side, so the moving part reads as one piece
    for (const v of [0.0005, 0.9995]) {
      const side = Array.from({ length: 17 }, (_, i) => glassPoint(i / 16, v, CANOPY_SPLIT + 0.002, CANOPY_REAR - 0.002, 0.006));
      mesh(frameTube(side, 0.012, false, D.frameSeg[0] / 3), M.dark, hood, 'canopy-sill');
    }
  }
  anchor('doors', 0.5, 1.75, CABIN.zc);
  anchor('canopy', 0, 2.0, (CANOPY_SPLIT + CANOPY_REAR) / 2);

  // ---- inside: the full cabin (high) or a dark floor patch under tinted glass (medium)
  let cabin;
  if (D.cabin) { cabin = buildCabin(mesh, std); group.add(cabin.group); }
  else {
    const dim = std(0x16191d, { roughness: 0.9, emissive: 0x000000 });
    mesh(surfacePatch((u, v) => {
      const f = u * Math.PI * 2, x = CABIN.hx * 0.98 * v * Math.cos(f), z = CABIN.zc + CABIN.hz * 0.98 * v * Math.sin(f);
      return new THREE.Vector3(x, topY(x, z) + 0.006, z);
    }, 16, 2, new THREE.Vector3(0, 1.0, CABIN.zc)), dim, group, 'cabin-shade').userData.keep = true;
    cabin = { set({ panel, avionics, bright = 1 }) { dim.emissive.setHex(avionics ? 0x501008 : panel ? 0x4a3012 : 0x000000); dim.emissiveIntensity = Math.min(2, bright); } };
  }
  anchor('cabin', 0, 1.75, CABIN.zc - 0.4);

  // ---- de-ice boots: rubber strips on the leading edges. Each keeps its flat shape and, per vertex, how far it
  // swells when inflated: three spanwise tubes (ridges), tapering to nothing at the boot's edges and ends.
  const boots = [];
  const boot = (rings) => {
    const g = loft(rings), N = rings[0].length, R = rings.length, p = g.attributes.position, nrm = g.attributes.normal;
    const amp = new Float32Array(p.count);
    for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) {
      const k = i * N + j, edge = Math.sin(Math.PI * j / (N - 1)), end = Math.pow(Math.sin(Math.PI * (i + 0.5) / R), 0.35);
      amp[k] = edge * end * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * 2 * 3 * j / (N - 1)), 2));   // three tubes
    }
    const m = mesh(g, M.boot, group, 'deice-boot'); m.userData.keep = true;
    boots.push({ mesh: m, base: Float32Array.from(p.array), normal: Float32Array.from(nrm.array), amp, last: -1 });
  };
  const BOOT_SWELL = 0.024;   // meters at full inflation, on the tubes
  function inflate(k) {
    for (const b of boots) {
      if (Math.abs(b.last - k) < 1e-4) continue;
      b.last = k;
      const p = b.mesh.geometry.attributes.position, a = p.array;
      for (let i = 0; i < b.amp.length; i++) { const d = k * BOOT_SWELL * b.amp[i]; for (let c = 0; c < 3; c++) a[i * 3 + c] = b.base[i * 3 + c] + b.normal[i * 3 + c] * d; }
      p.needsUpdate = true;
      if (k > 0) b.mesh.geometry.computeVertexNormals(); else b.mesh.geometry.attributes.normal.array.set(b.normal);
      b.mesh.geometry.attributes.normal.needsUpdate = true;
    }
  }
  // ---- wings: the fixed part ends at each hinge; flaps (inboard) and ailerons (outboard) fill the cut-outs
  const flaps = {}, ailerons = {};
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right';
    const cut = (x) => x - GAP / 2;
    const segs = [[WING.root, FLAP.s0, 1], [FLAP.s0, FLAP.s1, cut(FLAP.x)], [FLAP.s1, AILERON.s0, 1], [AILERON.s0, AILERON.s1, cut(AILERON.x)], [AILERON.s1, WING.tipStart, 1]];
    const geos = segs.map(([s0, s1, to]) => loft(wingRings(side, s0, s1, steps(s1 - s0), { to, n }), { capStart: true, capEnd: true, uv: UV_WING }));
    mesh(mergeGeometries(geos), M.surface, group, `wing-${key}`).geometry.computeVertexNormals();
    geos.forEach((g) => g.dispose());
    mesh(loft(wingRings(side, WING.tipStart, WING.span, D.tipSteps, { tipRound: true, n }), { capEnd: true, uv: UV_WING }), M.surface, group, `wingtip-${key}`);
    // a moving surface from s0..s1 starting at chord fraction x + GAP/2, hinged on its front edge
    const surface = (S, name, want, mat) => {
      const x0 = S.x + GAP / 2, s0 = S.s0 + 0.01, s1 = S.s1 - 0.01;
      const h = makeHinge(group, wingHingePoint(side, s0, x0), wingHingePoint(side, s1, x0), wingHingePoint(side, (s0 + s1) / 2, 1), want, `${name}-${key}-hinge`);
      const m = new THREE.Mesh(loft(wingRings(side, s0, s1, steps(s1 - s0), { from: x0, n: Math.max(4, Math.round(n / 2)) }), { capStart: true, capEnd: true, uv: UV_WING }), mat);
      m.name = `${name}-${key}`; h.add(m);
      return h;
    };
    flaps[key] = surface(FLAP, 'flap', new THREE.Vector3(0, -1, 0), M.surface);
    ailerons[key] = surface(AILERON, 'aileron', new THREE.Vector3(0, 1, 0), M.surface);
    // de-ice boot: the front of the airfoil, a hair outside the skin, from near the root to the tip piece
    const bootRings = [];
    for (let i = 0; i <= Math.max(2, steps(3.6)); i++) {
      const s = lerp(0.9, WING.tipStart - 0.05, i / Math.max(2, steps(3.6))), c = wingChord(s), le = wingLE(s);
      const loop = foilLoop(wingT(s), 0.02, 0, 1, Math.max(D.cabin ? 40 : 16, n)).filter(([x]) => x < 0.07);
      bootRings.push(loop.map(([x, y]) => new THREE.Vector3(side * s, wingY(s) + y * c * 1.02 + (y > 0 ? 0.003 : -0.003), le + x * c - 0.003)));
    }
    boot(bootRings);
  }
  anchor('flaps', -1.6, wingY(1.6), wingLE(1.6) + wingChord(1.6) + 0.1);
  anchor('ailerons', -3.7, wingY(3.7), wingLE(3.7) + wingChord(3.7) + 0.05);

  // ---- tail: stabilizer (base) + elevator halves (primary, a trim tab on the left one); fin + rudder (primary)
  const elevators = {};
  let tab = null;
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right', place = stabPlace(side), ts = D.tailSteps;
    mesh(tailLoft({ place, s1: STAB.span, chord: STAB.chord, le: STAB.le, t: STAB.t, steps: ts, n, uv: UV_TAIL }), M.surface, group, 'stabilizer');
    const a = place(0, ELEV.le(0), 0), b = place(STAB.span, ELEV.le(STAB.span), 0);
    const h = makeHinge(group, a, b, place(0.8, ELEV.le(0.8) + ELEV.chord(0.8), 0), new THREE.Vector3(0, 1, 0), `elevator-${key}-hinge`);
    const piece = (s0, s1, from, to) => tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: Math.max(1, Math.round(ts * (s1 - s0) / STAB.span)), from, to, n: from > 0 ? Math.max(4, Math.round(n / 2)) : n, uv: UV_TAIL });
    if (side > 0) h.add(new THREE.Mesh(piece(0, STAB.span, 0, 1), M.surface)).name = 'elevator';
    else {
      // three pieces (full, cut for the tab, full) make one part: a single mesh named 'elevator'
      const parts = [piece(0, TAB.s0, 0, 1), piece(TAB.s0, TAB.s1, 0, TAB.x - GAP / 2), piece(TAB.s1, STAB.span, 0, 1)];
      const merged = new THREE.Mesh(mergeGeometries(parts), M.surface); merged.name = 'elevator';
      merged.geometry.computeVertexNormals();
      parts.forEach((g) => g.dispose()); h.add(merged);
      // trim tab: rides on the elevator, hinged on its own front edge
      const x0 = TAB.x + GAP / 2, s0 = TAB.s0 + 0.01, s1 = TAB.s1 - 0.01;
      const ta = place(s0, ELEV.le(s0) + x0 * ELEV.chord(s0), 0), tb = place(s1, ELEV.le(s1) + x0 * ELEV.chord(s1), 0);
      const mid = (s0 + s1) / 2;
      tab = makeHinge(h.group, ta, tb, place(mid, ELEV.le(mid) + ELEV.chord(mid), 0), new THREE.Vector3(0, -1, 0), 'trim-tab-hinge', a);
      const tm = new THREE.Mesh(tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: 2, from: x0, n: 4, uv: UV_TAIL }), M.tab);
      tm.name = 'trim-tab'; tab.add(tm);
    }
    elevators[key] = h;
    const bootRings = [];
    for (let i = 0; i <= 4; i++) {
      const s = lerp(0.2, 1.55, i / 4), c = STAB.chord(s);
      bootRings.push(foilLoop(STAB.t, 0, 0, 1, Math.max(D.cabin ? 40 : 16, n)).filter(([x]) => x < 0.08).map(([x, y]) => new THREE.Vector3(side * (STAB.x0 + s), STAB.y + y * c * 1.08, STAB.le(s) + x * c - 0.004)));
    }
    boot(bootRings);
  }
  anchor('elevator', 0.9, 1.4, ELEV.le(0.9) + ELEV.chord(0.9));
  anchor('trimTab', -0.6, 1.38, ELEV.le(0.6) + ELEV.chord(0.6) + 0.06);
  mesh(tailLoft({ place: finPlace, s1: FIN.span, chord: FIN.chord, le: FIN.le, t: FIN.t, steps: D.tailSteps, n, uv: UV_FIN }), M.surface, group, 'fin');
  const ra = finPlace(0, RUDDER.le(0), 0), rb = finPlace(FIN.span, RUDDER.le(FIN.span), 0);
  const rudder = makeHinge(group, ra, rb, finPlace(0.5, RUDDER.le(0.5) + RUDDER.chord(0.5), 0), new THREE.Vector3(1, 0, 0), 'rudder-hinge');
  rudder.add(new THREE.Mesh(tailLoft({ place: finPlace, s1: FIN.span, chord: RUDDER.chord, le: RUDDER.le, t: RUDDER.t, steps: D.tailSteps, n, uv: UV_FIN }), M.surface)).name = 'rudder';
  anchor('rudder', 0, 2.0, RUDDER.le(0.6) + RUDDER.chord(0.6));

  // ---- small antennas on top and under the belly (high only)
  if (D.antennas) {
    const blade = new THREE.BoxGeometry(0.012, 0.22, 0.12); const bp = blade.attributes.position;
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) + 0.11; bp.setXYZ(i, bp.getX(i), y, bp.getZ(i) * lerp(1, 0.45, y / 0.22) + y * 0.35); }
    blade.computeVertexNormals(); blade.translate(0, topY(0, 0.9) - 0.01, 0.9);
    mesh(blade, M.dark, group, 'antenna-top');
    const whip = new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6); whip.translate(0, -0.21, 0); whip.rotateX(0.5); whip.translate(0, section(1.4).bot + 0.01, 1.4);
    mesh(whip, M.dark, group, 'antenna-belly');
  }

  // ---- propeller: spinner, two blades, a disc when it spins fast
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.set(0, 1.25, -3.92); group.add(prop);
  const spinGeo = new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => { const t = i / 13; return new THREE.Vector2(SPINNER.r * Math.pow(Math.sin(t * Math.PI / 2), 0.55), -SPINNER.len * (1 - t)); }), D.spinnerSeg);   // a round, bulbous spinner
  spinGeo.rotateX(Math.PI / 2);   // lathe axis Y -> forward along -Z (tip at z = -0.46), faces outward
  spinGeo.computeVertexNormals();
  const spinner = mesh(spinGeo, M.spinner, group, 'spinner'); spinner.position.copy(prop.position);
  // two sculpted blades (prop.js) coming out of the spinner 12 cm ahead of its base
  const BLADE_Z = -0.12;
  const blades = new THREE.Group(); blades.position.z = BLADE_Z; prop.add(blades);
  const bladeGeo = D.cabin ? bladeGeometry({ stations: 14, half: 8 }) : bladeGeometry({ stations: 6, half: 4 });
  for (const turn of [0, Math.PI]) {
    const blade = new THREE.Group(); blade.rotation.z = turn; blades.add(blade);
    mesh(bladeGeo, M.blade, blade, 'blade');
  }
  const discMat = new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = mesh(new THREE.CircleGeometry(0.97, D.cabin ? 48 : 20), discMat, prop, 'prop-disc'); disc.position.z = BLADE_Z; disc.visible = false;
  anchor('propeller', 0, 1.25, -4.4);

  // ---- cowl flaps: one door each side on the lower back edge of the engine cover, hinged at its front edge; open,
  // its back edge swings out and shows the dark air exit behind it
  const cowlFlaps = [], CF = { za: -3.52, zb: -2.93, t0: 198, t1: 262 };
  for (const side of [-1, 1]) {
    const th = (u) => { const d = lerp(CF.t0, CF.t1, u) * DEG; return side < 0 ? d : Math.PI - d; };   // left: 198..262 deg; right mirrored
    const a = bodyPoint(CF.za, th(0), 0.006), b = bodyPoint(CF.za, th(1), 0.006), mid = a.clone().add(b).multiplyScalar(0.5);
    const hinge = new THREE.Group(); hinge.position.copy(mid); group.add(hinge);
    mesh(surfacePatch((u, v) => bodyPoint(lerp(CF.za, CF.zb, v), th(u), 0.008 + 0.006 * v).sub(mid), P(8), P(4)), M.cowlFlap, hinge, 'cowl-flap');
    mesh(surfacePatch((u, v) => bodyPoint(lerp(CF.za + 0.06, CF.zb, v), th(u), 0.003), P(8), P(4)), M.exit, group, 'cowl-exit');
    // open = the back edge moves away from the body's center line: pick the rotation sign that does that
    const axis = b.clone().sub(a).normalize(), rear = bodyPoint(CF.zb, th(0.5), 0.008).sub(mid);
    const outward = (sgn) => { const p = rear.clone().applyAxisAngle(axis, sgn * LIMITS.cowlDeg * DEG).add(mid); return Math.hypot(p.x, p.y - 1.25); };
    cowlFlaps.push({ hinge, axis, sgn: outward(1) > outward(-1) ? 1 : -1 });
  }
  { const c = bodyPoint(CF.zb, CF.t0 * DEG + 0.35, 0.03); anchor('cowl', c.x, c.y, CF.zb - 0.05); }

  // ---- landing gear. Main legs fold inward into the wings; the nose leg folds back into the nose.
  const WHEEL_R = 0.21, NOSE_R = 0.17;
  const wheel = (r, w) => {
    const g = new THREE.Group();
    const tire = new THREE.TorusGeometry(r * 0.7, r * 0.3, D.tireSeg, D.wheelSeg); tire.rotateY(Math.PI / 2); mesh(tire, M.tire, g, 'tire');
    // the rim sits inside the tire's sidewalls (flush, never wider than the tire) with a shallow hubcap dome on
    // each face, centered on the axle
    const face = r * 0.21, hub = new THREE.CylinderGeometry(r * 0.5, r * 0.5, face * 2, Math.max(8, D.wheelSeg * 0.75 | 0)); hub.rotateZ(Math.PI / 2); mesh(hub, M.rim, g, 'rim');
    for (const sx of [-1, 1]) {
      const cap = new THREE.SphereGeometry(r * 0.26, Math.max(8, D.wheelSeg / 2 | 0), 4, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.scale(1, 0.22, 1); cap.rotateZ(-sx * Math.PI / 2); cap.translate(sx * face, 0, 0);
      mesh(cap, M.metal, g, 'hubcap');
    }
    return g;
  };
  const strut = (len, r = 0.03) => { const g = new THREE.CylinderGeometry(r, r, len, D.strutSeg); g.translate(0, -len / 2, 0); return g; };
  const mains = {}, innerDoors = {};
  const MAIN_S = 1.85, MAIN_LEG = 0.74, MAIN_X = 0.38;   // pivot span, leg length, pivot chord fraction
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right';
    const pivot = new THREE.Group();
    const pz = wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S);
    // the pivot sits just above the lower skin and the wheel close beside the leg, so the folded wheel lies inside the
    // wing's thickness
    pivot.position.set(side * MAIN_S, wingSurfaceY(MAIN_S, MAIN_X, false) + 0.035, pz); group.add(pivot);
    mesh(strut(MAIN_LEG), M.metal, pivot, `strut-${key}`);
    const w = wheel(WHEEL_R, 0.12); w.name = `wheel-${key}`; w.position.set(-side * 0.055, -MAIN_LEG, 0); pivot.add(w);
    { const ax = new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8); ax.rotateZ(Math.PI / 2); ax.translate(-side * 0.02, -MAIN_LEG, 0); mesh(ax, M.metal, pivot, 'axle'); }
    // a wheel fairing (spat) over the top and back of the main wheel; it folds into the wing with the wheel
    {
      // a teardrop shell, open underneath so the tire shows and touches the ground
      const f = new THREE.Group(); f.name = `fairing-${key}`; f.position.copy(w.position); pivot.add(f);
      const shell = new THREE.SphereGeometry(1, D.wheelSeg, Math.max(6, D.wheelSeg / 2 | 0), 0, Math.PI * 2, 0, Math.PI * 0.68);
      shell.scale(0.082, WHEEL_R * 1.22, WHEEL_R * 2.5);   // narrow enough to fold inside the wing shell.translate(0, 0.02, 0.05);
      mesh(shell, M.baseDS, f, 'fairing-shell');
    }
    const ld = new THREE.BoxGeometry(0.008, 0.5, 0.2); ld.translate(side * 0.05, -0.28, 0);   // the door on the leg
    mesh(ld, M.base, pivot, 'leg-door');
    mains[key] = pivot;
    // the wheel well: a dark patch just under the skin, seen when its door swings open
    const x0 = side * 0.62, x1 = side * (MAIN_S + 0.05), za = pz - 0.27, zb = pz + 0.27;
    mesh(surfacePatch((u, v) => { const s = lerp(Math.abs(x0), Math.abs(x1), u), z = lerp(za, zb, v); const cx = (z - wingLE(s)) / wingChord(s); return new THREE.Vector3(side * s, wingSurfaceY(s, clamp(cx), false) - 0.006, z); }, P(8), P(8)), M.well, group, 'wheel-well');
    // inner wheel door: hinged at its inboard edge, swings down while the gear moves
    const hingeGroup = new THREE.Group(); hingeGroup.position.set(x0, wingSurfaceY(Math.abs(x0), clamp((pz - wingLE(0.62)) / wingChord(0.62)), false) - 0.014, pz); group.add(hingeGroup);
    const doorGeo = surfacePatch((u, v) => { const s = lerp(Math.abs(x0), Math.abs(x0) + 0.78, u), z = lerp(za + 0.02, zb - 0.02, v); const cx = (z - wingLE(s)) / wingChord(s); return new THREE.Vector3(side * s - x0, wingSurfaceY(s, clamp(cx), false) - 0.014 - hingeGroup.position.y, z - pz); }, P(8), P(8));
    mesh(doorGeo, M.baseDS, hingeGroup, 'main-door');
    innerDoors[key] = hingeGroup;
    if (side < 0) anchor('mainGear', 0, -MAIN_LEG * 0.5, 0, pivot);
  }
  const NOSE_Z = -3.05, nosePivot = new THREE.Group();
  nosePivot.position.set(0, 0.98, NOSE_Z); group.add(nosePivot);
  const groundY = mains.left.position.y - MAIN_LEG - WHEEL_R;   // where the main tires touch
  const noseLeg = nosePivot.position.y - groundY - NOSE_R;
  // the oleo strut stops above the tire; a fork crown and two fork legs reach down either side of the wheel to the
  // axle (nothing passes through the wheel)
  const crownY = -noseLeg + NOSE_R + 0.045;
  mesh(strut(-crownY, 0.032), M.metal, nosePivot, 'strut-nose');
  const nw = wheel(NOSE_R, 0.1); nw.name = 'wheel-nose'; nw.position.y = -noseLeg; nosePivot.add(nw);
  {   // a shallow fairing over the top of the nose wheel (small enough to fold away with it)
    const shell = new THREE.SphereGeometry(1, D.wheelSeg, Math.max(6, D.wheelSeg / 2 | 0), 0, Math.PI * 2, 0, Math.PI * 0.42);
    // it sits over the top and back of the wheel: folded, that side faces up into the nose well
    shell.scale(0.07, NOSE_R * 1.15, NOSE_R * 1.5); shell.translate(0, -noseLeg + 0.01, NOSE_R * 0.55);
    mesh(shell, M.baseDS, nosePivot, 'fairing-nose');
  }
  {
    const legX = 0.075, crown = new THREE.CylinderGeometry(0.03, 0.03, legX * 2 + 0.03, D.strutSeg); crown.rotateZ(Math.PI / 2); crown.translate(0, crownY, 0);
    mesh(crown, M.metal, nosePivot, 'fork-crown');
    for (const sx of [-1, 1]) {
      const leg = new THREE.CylinderGeometry(0.014, 0.017, crownY + noseLeg, D.strutSeg); leg.translate(sx * legX, (crownY - noseLeg) / 2, 0);
      mesh(leg, M.metal, nosePivot, 'fork-leg');
    }
    const axle = new THREE.CylinderGeometry(0.014, 0.014, legX * 2 + 0.03, 8); axle.rotateZ(Math.PI / 2); axle.translate(0, -noseLeg, 0);
    mesh(axle, M.metal, nosePivot, 'axle');
  }
  anchor('noseGear', 0, -noseLeg * 0.6, 0, nosePivot);
  const nza = NOSE_Z - 0.2, nzb = NOSE_Z + 0.9;
  mesh(surfacePatch((u, v) => { const z = lerp(nza, nzb, v); return new THREE.Vector3(lerp(-0.13, 0.13, u), section(z).bot - 0.006, z); }, P(8), P(8)), M.well, group, 'nose-well');
  const noseDoors = [];
  for (const side of [-1, 1]) {
    const h = new THREE.Group(), y0 = section(NOSE_Z).bot - 0.014;
    h.position.set(side * 0.135, y0, 0); group.add(h);
    mesh(surfacePatch((u, v) => { const z = lerp(nza + 0.02, nzb - 0.02, v); return new THREE.Vector3(-side * 0.13 * u, section(z).bot - 0.014 - y0, z); }, P(8), P(8)), M.baseDS, h, 'nose-door');
    noseDoors.push([h, side]);
  }

  // jacks hold it up in a hangar so the gear can swing (hide them with plane.setJacks(false))
  const jacks = new THREE.Group(); jacks.name = 'jacks'; group.add(jacks);
  const jack = (x, z, top) => {
    const g = new THREE.CylinderGeometry(0.04, 0.04, top - groundY + 0.02, 8); g.translate(x, (top + groundY) / 2, z); mesh(g, M.dark, jacks);
    const base = new THREE.CylinderGeometry(0.02, 0.22, 0.14, 3); base.translate(x, groundY - 0.03, z); mesh(base, M.dark, jacks);
  };
  for (const side of [-1, 1]) jack(side * 3.2, wingLE(3.2) + 0.4 * wingChord(3.2), wingSurfaceY(3.2, 0.4, false));
  jack(0, 3.0, section(3.0).bot);

  // ---- pitot tube under the left wing, poking out ahead of the leading edge
  const PS = 3.05, PX = 0.12, pitot = new THREE.Group(); pitot.name = 'pitot';
  const ppz = wingLE(PS) + PX * wingChord(PS);
  pitot.position.set(-PS, wingSurfaceY(PS, PX, false), ppz); group.add(pitot);
  // only a little metallic: with no environment map, shiny metal renders near black and the mast vanishes, leaving
  // the tube looking like a loose rod under the wing
  const pitotMat = std(0xc3c9d0, { metalness: 0.25, roughness: 0.4, emissive: 0x000000 });
  // the mast: a faired blade screwed to the skin just behind the de-ice boot (its root sinks 3 cm into the wing so no
  // gap shows), swept forward so its foot is ahead of the leading edge: seen from above or below, the tube visibly
  // hangs from it instead of floating
  const PITOT_DROP = 0.1, FOOT = -(PX * wingChord(PS) + 0.02);
  const mast = new THREE.BoxGeometry(1, 1, 1); {
    const mp = mast.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const top = mp.getY(i) > 0, x = mp.getX(i), z = mp.getZ(i);
      // 18 cm chord and 3 cm thick at the root, 7 cm by 2 cm at the foot
      mp.setXYZ(i, x * (top ? 0.03 : 0.02), top ? 0.03 : -PITOT_DROP, top ? z * 0.18 : FOOT + 0.02 + z * 0.07);
    }
    mast.computeVertexNormals();
  }
  mesh(mast, pitotMat, pitot, 'pitot-mast');
  // the tube: from the mast's foot forward about 20 cm past the leading edge, a slightly fatter head at the front
  const tubeLen = 0.26, tubeBack = FOOT + 0.05;
  const tube = new THREE.CylinderGeometry(0.017, 0.017, tubeLen, D.strutSeg); tube.rotateX(Math.PI / 2); tube.translate(0, -PITOT_DROP, tubeBack - tubeLen / 2);
  mesh(tube, pitotMat, pitot, 'pitot-tube');
  const head = new THREE.CylinderGeometry(0.018, 0.021, 0.07, D.strutSeg); head.rotateX(Math.PI / 2); head.translate(0, -PITOT_DROP, tubeBack - tubeLen + 0.03);
  mesh(head, pitotMat, pitot, 'pitot-head');
  const pitotTip = new THREE.Vector3(0, -PITOT_DROP, tubeBack - tubeLen);
  anchor('pitot', 0, -PITOT_DROP, tubeBack - tubeLen * 0.6, pitot);
  let shimmer = null;
  if (D.shimmer) {
    shimmer = new THREE.Sprite(new THREE.SpriteMaterial({ map: shimmerTexture(), transparent: true, depthWrite: false, opacity: 0.9, toneMapped: false }));
    shimmer.scale.set(0.3, 0.42, 1); shimmer.position.set(0, -PITOT_DROP + 0.1, tubeBack - tubeLen * 0.55); shimmer.visible = false; pitot.add(shimmer);
  }
  const pitotGlow = glowSprite(0xff7a2a, 0.5); pitotGlow.position.copy(pitotTip).add(new THREE.Vector3(0, 0, 0.06)); pitot.add(pitotGlow);

  // ---- outside lights: a lens that's always there, a glow sprite when lit
  const LAMP = {};
  // each light is a real fixture (lights.js): a clear cover, the lamp inside (dim when off, its color when on) and a
  // glow when lit. kind = nav | strobe | tail | beacon | landing | taxi
  const clear = new THREE.MeshStandardMaterial({ color: 0xf0f5f9, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
  const lamp = (name, kind, pos, color, size, parent = group, side = 1) => {
    const f = fixture(kind, { seg: D.lens[0], side });
    const at = (g) => { g.translate(pos.x, pos.y, pos.z); return g; };
    // the lamp mesh sits at the lamp's own position (apps read lamps[name].lens.getWorldPosition to aim spot lights)
    f.lamp.translate(-f.lampAt.x, -f.lampAt.y, -f.lampAt.z);
    const lens = mesh(f.lamp, new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens'); lens.userData.keep = true;
    lens.position.copy(pos).add(f.lampAt);
    if (f.base) mesh(at(f.base), M.dark, parent, name + '-base').userData.keep = true;
    if (f.reflector) mesh(at(f.reflector), M.metal, parent, name + '-reflector').userData.keep = true;
    if (f.cover) { const c = mesh(at(f.cover), clear, parent, name + '-cover'); c.userData.keep = true; c.renderOrder = 4; }
    const lp = pos.clone().add(f.lampAt);
    const glow = glowSprite(color, size); glow.position.copy(lp); parent.add(glow);
    const core = glowSprite(color, size * 0.42, THREE.NormalBlending); core.position.copy(lp); parent.add(core);   // shows in daylight
    LAMP[name] = { lens, glow, core, color, parent, position: lp };
    anchor(name, lp.x, lp.y, lp.z, parent);
  };
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  lamp('navLeft', 'nav', new THREE.Vector3(-WING.span + 0.005, wingY(WING.span), tipZ(0.12)), 0xff2a1f, 0.9, group, -1);
  lamp('navRight', 'nav', new THREE.Vector3(WING.span - 0.005, wingY(WING.span), tipZ(0.12)), 0x22ff55, 0.9, group, 1);
  lamp('strobeLeft', 'strobe', new THREE.Vector3(-WING.span + 0.003, wingY(WING.span) + 0.004, tipZ(0.58)), 0xffffff, 1.6, group, -1);
  lamp('strobeRight', 'strobe', new THREE.Vector3(WING.span - 0.003, wingY(WING.span) + 0.004, tipZ(0.58)), 0xffffff, 1.6, group, 1);
  // the white tail light and tail strobe sit on the rudder's trailing edge, so they swing with it
  lamp('tail', 'tail', new THREE.Vector3(0, 1.48, 3.91).sub(ra), 0xffffff, 0.8, rudder.group);
  lamp('strobeTail', 'tail', new THREE.Vector3(0, 1.64, 3.95).sub(ra), 0xffffff, 1.4, rudder.group);
  lamp('beacon', 'beacon', new THREE.Vector3(0, FIN.y + FIN.span - 0.005, FIN.le(FIN.span) + 0.42 * FIN.chord(FIN.span)), 0xff1a1a, 1.4);
  // landing light recessed in the left wing's leading edge, taxi light in the right one, both behind clear covers
  const LL = 2.5, leAt = (side) => new THREE.Vector3(side * LL, wingY(LL) + 0.012 * wingChord(LL), wingLE(LL) + 0.012);
  lamp('landing', 'landing', leAt(-1), 0xfff6d8, 1.2);
  lamp('taxi', 'taxi', leAt(1), 0xffe8bc, 0.8);
  const beamTex = beamTexture();
  const cone = (from, length, radius, down, color, opacity, parent = group) => {
    const g = new THREE.ConeGeometry(radius, length, D.cabin ? 28 : 12, 1, true);
    g.translate(0, -length / 2, 0);   // apex at the lamp, opening along -Y
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, map: beamTex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.position.copy(from); m.rotation.x = Math.PI / 2 - down;   // -Y -> -Z (forward), tipped down a little
    m.visible = false; m.userData.keep = true; parent.add(m);
    return m;
  };
  // landing: narrow, bright, reaching far ahead and a little down; taxi: wide, dim, aimed low and close
  LAMP.landing.cone = cone(LAMP.landing.position, 5.5, 0.42, 0.06, 0xfff6dc, 0.42);
  LAMP.taxi.cone = cone(LAMP.taxi.position, 2.4, 1.1, 0.3, 0xffe2b0, 0.18);

  // ---- registration marks on both sides of the aft fuselage (between the wing and the stabilizer)
  const marks = [];
  // place = { za, zb, vc, h }: along the body from za to zb, centered vc of the way down from the roof (0) to the
  // keel (1), h tall. The default sits between the wing and the stabilizer; a mask livery moves it into its body ID box.
  const MARKS_DEFAULT = { za: 0.75, zb: 2.6, vc: 0.58, h: 0.24 };
  const marksGeometry = (side, { za, zb, vc, h }) => {
    const yc = (z) => { const q = section(z); return q.top - (q.top - q.bot) * vc; };
    const g = surfacePatch((u, v) => {
      const z = lerp(za, zb, u), y = yc(z) + (v - 0.5) * h;
      return new THREE.Vector3(side * (sideX(z, y) + 0.004), y, z);
    }, P(16), P(4));
    const uv = g.attributes.uv;   // u along the length; the right side reverses it so the text reads left to right
    if (side > 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    return g;
  };
  for (const side of [-1, 1]) {
    const m = mesh(marksGeometry(side, MARKS_DEFAULT), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), group, 'registration');
    m.userData.keep = true; m.userData.side = side;
    marks.push(m);
  }
  /** Move the registration (null = back to its usual place). */
  function placeMarks(place) {
    for (const m of marks) { const old = m.geometry; m.geometry = marksGeometry(m.userData.side, place || MARKS_DEFAULT); old.dispose(); }
  }

  // mask liveries (src/common/livery-design.js): the skin and the flying surfaces can paint from the design's masks
  M.skin.userData.livery = 'skin'; M.surface.userData.livery = 'surface';
  if (liveryU) { addLiveryShader(M.skin, liveryU); addLiveryShader(M.surface, liveryU); }

  if (D.merge) { mergeStill(group); mergeStill(jacks); }

  function setLivery(livery, { paint, marks: marksTex, surface, pc }) {
    M.skin.map = paint; M.skin.needsUpdate = true;
    M.surface.map = surface; M.surface.needsUpdate = true;
    tintBladeTips(bladeGeo, pc.propTip);
    M.base.color.setHex(livery.colors.base); M.baseDS.color.setHex(livery.colors.base);
    M.primary.color.setHex(pc.wingtips);
    M.fin.color.setHex(pc.fin);
    if (pc.spinner == null) { M.spinner.color.setHex(0xd4d8dc); M.spinner.metalness = 0.35; M.spinner.roughness = 0.3; M.spinner.emissiveIntensity = 0; }   // polished, but light without an environment map
    else {
      // painted: a glossy finish (no metal, which goes grey without an environment map). A light paint gets a faint
      // self-light so it reads as white like the banner's spinner even under the dim hangar lights.
      M.spinner.color.setHex(pc.spinner); M.spinner.metalness = 0; M.spinner.roughness = 0.24;
      M.spinner.emissive.setHex(pc.spinner); M.spinner.emissiveIntensity = luminance(pc.spinner) > 0.8 ? 0.22 : 0;
    }
    for (const m of marks) { m.material.map = marksTex; m.material.needsUpdate = true; }
  }

  /** Put everything where the shared animation says (see needle.js for the fields of p). */
  function pose(p) {
    for (const side of ['left', 'right']) {
      const sgn = side === 'left' ? -1 : 1;
      mains[side].rotation.z = -sgn * (1 - p.legs[side]) * (Math.PI / 2 - Math.atan(DIHEDRAL));   // inward, along the wing
      innerDoors[side].rotation.z = -sgn * p.gearDoors[side] * 1.45;   // outer edge swings down
    }
    nosePivot.rotation.x = -(1 - p.legs.nose) * Math.PI / 2;
    for (const [h, side] of noseDoors) h.rotation.z = side * p.gearDoors.nose * 1.35;
    blades.rotation.z = -p.bladeAngle;
    disc.visible = p.blur > 0.01; discMat.opacity = 0.9 * p.blur;
    M.blade.transparent = p.blur > 0; M.blade.opacity = 1 - 0.8 * p.blur;
    const cf = smooth(p.motion.cowl);
    for (const f of cowlFlaps) f.hinge.quaternion.setFromAxisAngle(f.axis, f.sgn * cf * LIMITS.cowlDeg * DEG);
    // control surfaces, flaps, trim tab, cabin doors
    const m = p.motion, A = p.angles;
    ailerons.right.set(A.aileron * DEG); ailerons.left.set(-A.aileron * DEG);
    elevators.right.set(A.elevator * DEG); elevators.left.set(A.elevator * DEG);
    rudder.set(A.rudder * DEG);
    flaps.right.set(A.flaps * DEG); flaps.left.set(A.flaps * DEG);
    tab.set(A.tab * DEG);
    // the hood rolls back and lifts a little to clear the body behind the cabin
    const o = hoodOffset(m.canopy); hood.position.set(0, o.y, o.z);
    // lights
    for (const [name, on] of Object.entries(p.lit)) {
      const l = LAMP[name]; if (!l) continue;
      l.lens.material.color.setHex(on ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = !!on;
      if (l.cone) l.cone.visible = !!on;
    }
    cabin.set(p.cabin);
    // demo mode only: glows that explain what a switch does (a real airplane shows none of these)
    const demo = p.mode === 'demo';
    M.glass.emissive.setHex(demo && p.deIce ? 0x0d3550 : 0x000000);
    pitotMat.emissive.setHex(demo && p.pitotHeat ? 0xff5a10 : 0x000000); pitotMat.emissiveIntensity = demo && p.pitotHeat ? 0.8 + 0.2 * Math.sin(p.time * 6) : 0;
    pitotGlow.visible = demo && p.pitotHeat;
    if (shimmer) { shimmer.visible = demo && p.pitotHeat; if (shimmer.visible) shimmer.material.map.offset.y = (p.time * 0.6) % 1; }
    M.boot.color.setHex(demo && p.deIce ? 0x4fc3ff : 0x26292d); M.boot.emissive.setHex(demo && p.deIce ? 0x1a8fd6 : 0x000000);
    discMat.color.setHex(demo && p.deIce ? 0xbfe6ff : 0xffffff);
    // both modes: the boots really inflate and deflate while de-ice is on
    inflate(p.boots);
  }

  return { group, anchors, lamps: LAMP, groundY, jacks, pose, setLivery, placeMarks, materials: M, parts: { flaps, ailerons, elevators, rudder, tab, hood, boots, pitotGlow, shimmer } };
}
