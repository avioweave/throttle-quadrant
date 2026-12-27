// plane.js - a simple, original low-wing single-engine propeller airplane with tricycle retractable landing gear,
// built from code with three.js. No page or demo coupling (it only creates canvases for its own textures), so it can
// be dropped into another three.js app that maps 'three' (import map or bundler).
//
// Model frame: meters, nose toward -Z, up +Y, right wing +X. The wheels' bottoms sit at plane.groundY.
//
// SKIN (LIVERY) CONTRACT - the same skins as the sister project's sport plane:
//   buildRetractablePlane({ registration, pattern, colors, paint })
//   colors  = { base, primary, accent } as 0xRRGGBB numbers (six palettes in livery.js; default red and navy)
//   pattern = 'stripes' | 'swoosh' | 'two-tone' | 'ribbon' | 'chevron' (default 'stripes')
//   registration = a made-up 5-character mark, default NAVIO (a nod to the AvioWeave family; it can't be a real US
//                  registration, because a US mark needs a digit 1-9 right after the N)
//   paint   = optional ready-made fuselage texture (THREE.Texture) or canvas in the convention below; without it the
//             pattern is drawn here (livery.js drawPaint)
//   Fuselage paint is ONE side-view texture, a 1024x256 canvas (CanvasTexture, sRGB, clamp to edge): u = 0 just behind
//   the spinner to 1 at the tail end, along the length; v = 0 at the keel to 1 at the top of the LOCAL cross-section
//   at that length station. Every fuselage skin vertex gets its uv from its rest position this way, so both sides use
//   the same texture (the right side shows it mirrored like the left).
//   Wingtips, elevator and rudder take colors.primary; 'swoosh' also paints the fin primary; 'swoosh' and 'two-tone'
//   paint the spinner primary (the others: polished metal). Registration marks go on both sides of the aft fuselage,
//   between the wing's trailing edge and the horizontal stabilizer, reading left to right from either side, in the
//   darkest livery color that contrasts with the base (livery.js marksColor).
//
// Moving parts and lights: plane.update(state, dt) with
//   { gear: { nose, left, right } (1 = down and locked, 0 = up), rpm, lights: { nav, beacon, strobe, taxi, landing,
//     panel }, avionics, pitotHeat, deIce, cowlOpen (0 closed .. 1 open; the flaps swing there in about half a second),
//     cabinBright (scales the cabin lights, e.g. 2 in daylight) }
// plane.anchors holds named Object3Ds at interesting places (for labels); plane.view reports what is shown.
import * as THREE from 'three';
import { normLivery, partColors, drawPaint, PAINT_W, PAINT_H, hexCss } from './livery.js';

export { LIVERY_PATTERNS, LIVERY_PALETTES, DEFAULT_LIVERY, marksColor, luminance, normLivery } from './livery.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ fuselage stations (z, keel y, top y, half width)
const Z0 = -3.9, Z1 = 3.9;     // just behind the spinner .. the tail end (the paint's u = 0 .. 1)
const STATIONS = [
  [-3.9, 0.98, 1.52, 0.40], [-3.5, 0.86, 1.64, 0.50], [-2.9, 0.80, 1.71, 0.56], [-2.2, 0.78, 1.74, 0.58],
  [-1.2, 0.78, 1.75, 0.58], [-0.2, 0.81, 1.74, 0.55], [0.8, 0.90, 1.69, 0.47], [1.8, 1.01, 1.62, 0.36],
  [2.8, 1.12, 1.55, 0.24], [3.5, 1.19, 1.49, 0.15], [3.9, 1.23, 1.45, 0.09],
];
// Catmull-Rom through the stations, one column at a time
function section(z) {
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
const EXP = 2.6;   // superellipse exponent of the body's cross-section (2 = ellipse, higher = boxier)
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);
function bodyPoint(z, theta, grow = 0) {   // theta 0 = right side, PI/2 = top
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  return new THREE.Vector3(spow(Math.cos(theta), 2 / EXP) * (q.hw + grow), cy + spow(Math.sin(theta), 2 / EXP) * (hh + grow), z);
}
/** x of the body's side surface at (z, y), on the right (+x) side. */
function sideX(z, y) {
  const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2;
  const s = clamp((y - cy) / hh, -1, 1);
  return q.hw * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), EXP)), 1 / EXP);
}

// ------------------------------------------------------------------ wing, tail: airfoil lofts
const DIHEDRAL = Math.tan(6 * Math.PI / 180);
const WING = { y0: 0.92, rootChord: 1.7, tipChord: 1.1, rootLE: -1.45, tipLE: -1.0, span: 5.0, tipStart: 4.6, root: 0.3 };
const wingChord = (s) => lerp(WING.rootChord, WING.tipChord, s / WING.span);
const wingLE = (s) => lerp(WING.rootLE, WING.tipLE, s / WING.span);
const wingY = (s) => WING.y0 + s * DIHEDRAL;
const wingT = (s) => lerp(0.15, 0.12, s / WING.span);
// four-digit style section: thickness distribution plus a little camber; returns [upper, lower] at chord fraction x
function foil(x, t, camber = 0.02) {
  const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const m = camber, p = 0.4, yc = x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x);
  return [yc + yt, yc - yt];
}
const FOIL_N = 14;
// closed loop of (x, y) chord-plane points: upper surface trailing edge -> leading edge -> lower back to the trailing edge
function foilLoop(t, camber, from = 0, to = 1) {
  const xs = Array.from({ length: FOIL_N + 1 }, (_, i) => from + (to - from) * (1 - Math.cos(Math.PI * i / FOIL_N)) / 2);
  const out = [];
  for (let i = FOIL_N; i >= 0; i--) out.push([xs[i], foil(xs[i], t, camber)[0]]);
  for (let i = 1; i < FOIL_N; i++) out.push([xs[i], foil(xs[i], t, camber)[1]]);
  return out;
}
/** Wing surface y at span s (>= 0) and chord fraction x: upper or lower. */
function wingSurfaceY(s, x, upper) {
  return wingY(s) + wingChord(s) * foil(x, wingT(s))[upper ? 0 : 1];
}

// Build an indexed tube from rings of equal length (closed around), optional end caps; flips winding if it came out
// inside-out, so normals face outward whichever side it is mirrored to.
function loft(rings, { capStart = false, capEnd = false, uv = null } = {}) {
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
  // signed volume tells whether the faces point out
  let vol = 0;
  const v = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  for (let k = 0; k < idx.length; k += 3) vol += v(idx[k]).dot(v(idx[k + 1]).cross(v(idx[k + 2])));
  if (vol < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv(g), 2));
  g.computeVertexNormals();
  return g;
}

function wingRings(side, s0, s1, steps, tipRound = false) {
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const s = lerp(s0, s1, i / steps);
    // the tip piece rounds off: thinner and shorter chord toward the very end
    const k = tipRound ? Math.sqrt(Math.max(0.05, 1 - ((s - s0) / (s1 - s0)) ** 2)) : 1;
    const c = wingChord(s) * (tipRound ? lerp(1, 0.72, (s - s0) / (s1 - s0)) : 1), le = wingLE(s) + (wingChord(s) - c) * 0.35;
    rings.push(foilLoop(wingT(s) * k, 0.02).map(([x, y]) => new THREE.Vector3(side * s, wingY(s) + y * c, le + x * c)));
  }
  return rings;
}

// a tail surface: stations along `spanAxis` from 0..span with chord placed along +z from `le(s)`
function tailLoft({ place, span, chord, le, t, steps = 5, from = 0, to = 1 }) {
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const s = span * i / steps, c = chord(s);
    rings.push(foilLoop(t, 0, from, to).map(([x, y]) => place(s, le(s) + x * c, y * c)));
  }
  return loft(rings, { capStart: true, capEnd: true });
}

// ------------------------------------------------------------------ textures made here
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
let GLOW = null;
function glowTexture() {
  if (GLOW) return GLOW;
  const c = canvas(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  GLOW = new THREE.CanvasTexture(c); GLOW.colorSpace = THREE.SRGBColorSpace;
  return GLOW;
}
function beamTexture() {   // along the cone: bright at the lamp, fading out
  const c = canvas(4, 128), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function propDiscTexture() {
  const c = canvas(256, 256), g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  gr.addColorStop(0, 'rgba(40,44,50,0.0)'); gr.addColorStop(0.25, 'rgba(40,44,50,0.55)'); gr.addColorStop(0.86, 'rgba(60,64,70,0.4)');
  gr.addColorStop(0.88, 'rgba(255,214,64,0.85)'); gr.addColorStop(0.97, 'rgba(255,214,64,0.7)'); gr.addColorStop(1, 'rgba(255,214,64,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function shimmerTexture() {   // wavy heat lines, scrolled upward
  const c = canvas(64, 128), g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,150,60,0.9)'; g.lineWidth = 3;
  for (const x0 of [14, 32, 50]) {
    g.beginPath();
    for (let y = 0; y <= 128; y += 4) { const x = x0 + Math.sin(y / 128 * Math.PI * 4 + x0) * 5; y ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping;
  return t;
}
function paintTexture(src, livery) {
  if (src?.isTexture) return src;
  let c = src;
  if (!c) { c = canvas(PAINT_W, PAINT_H); drawPaint(c.getContext('2d'), livery); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  return t;
}
function marksTexture(text, color, outline) {
  const c = canvas(512, 96), g = c.getContext('2d');
  g.font = '700 78px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  // a thin outline in the base color keeps the marks readable where a paint band runs under them
  g.strokeStyle = hexCss(outline); g.lineWidth = 10; g.strokeText(text, 256, 52, 500);
  g.fillStyle = hexCss(color); g.fillText(text, 256, 52, 500);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ the airplane
export function buildRetractablePlane({ registration, pattern, colors, paint } = {}) {
  const group = new THREE.Group();
  group.name = 'retractable-plane';
  const anchors = {};
  const anchor = (name, x, y, z, parent = group) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };

  // materials that follow the livery
  const M = {
    skin: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05 }),
    base: std(0xffffff), primary: std(0xffffff), fin: std(0xffffff), spinner: std(0xcccccc, { metalness: 0.6, roughness: 0.3 }),
    // struts and hubs: light and only a little metallic (with no environment map, shiny metal looks black)
    metal: std(0xc9ced5, { metalness: 0.3, roughness: 0.38 }), dark: std(0x2a2e33, { roughness: 0.8 }),
    tire: std(0x474c53, { roughness: 0.85 }), rim: std(0xe9edf1, { roughness: 0.4, metalness: 0.15 }),
    cowlFlap: std(0x6d7580, { roughness: 0.55, side: THREE.DoubleSide }), exit: new THREE.MeshBasicMaterial({ color: 0x0b0d10, side: THREE.DoubleSide }), well: new THREE.MeshBasicMaterial({ color: 0x15181c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    blade: std(0x23262a, { roughness: 0.6 }), tip: std(0xffd640, { roughness: 0.5 }),
    // nearly clear, so the cabin shows through (a faint blue edge tint and a shine)
    glass: new THREE.MeshStandardMaterial({ color: 0xb8d4ea, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, emissive: 0x000000, depthWrite: false }),
    boot: std(0x26292d, { roughness: 0.85, emissive: 0x000000 }),
  };

  // ---- fuselage (paint uv from the rest position, per the contract)
  const ringN = 40, zs = [];
  for (let i = 0; i <= 44; i++) zs.push(lerp(Z0, Z1, i / 44));
  const rings = zs.map((z) => Array.from({ length: ringN }, (_, j) => bodyPoint(z, (j / ringN) * Math.PI * 2)));
  const paintUV = (g) => {
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), q = section(z);
      uv[i * 2] = (z - Z0) / (Z1 - Z0); uv[i * 2 + 1] = clamp((p.getY(i) - q.bot) / (q.top - q.bot));
    }
    return uv;
  };
  // the cabin opening: the skin is cut away under the canopy (a smooth ellipse, in the skin's shader), so you can see
  // in through the glass
  const fuseGeo = loft(rings, { capEnd: true, uv: paintUV });
  M.skin.customProgramCacheKey = () => 'skin-cabin-cut';
  M.skin.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec2 e = vec2(vRest.x / ${CABIN.hx.toFixed(3)}, (vRest.z - (${CABIN.zc.toFixed(3)})) / ${CABIN.hz.toFixed(3)});
        if (vRest.y > 1.45 && dot(e, e) < 1.0) discard; }`);
  };
  mesh(fuseGeo, M.skin, group, 'fuselage');
  // cowling seam ring (a thin dark band) and the canopy (it sits a little into the body, so its rim meets the skin)
  mesh(loft([-2.92, -2.9].map((z) => Array.from({ length: ringN }, (_, j) => bodyPoint(z, (j / ringN) * Math.PI * 2, 0.004)))), M.dark, group, 'cowl-seam');
  const canopy = new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.48, 0.6, 1.25);
  const canopyMesh = mesh(canopy, M.glass, group, 'canopy');
  canopyMesh.position.set(0, 1.58, CABIN.zc); canopyMesh.renderOrder = 4;
  // a dark frame where the glass meets the skin, so the clear canopy still reads as a canopy
  {
    const topY = (x, z) => { const q = section(z), cy = (q.bot + q.top) / 2, hh = (q.top - q.bot) / 2; return cy + hh * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / q.hw), EXP)), 1 / EXP); };
    const glassY = (x, z) => 1.58 + 0.6 * Math.sqrt(Math.max(0, 1 - (x / 0.48) ** 2 - ((z - CABIN.zc) / 1.25) ** 2));
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const f = (i / 64) * Math.PI * 2, at = (t) => [0.48 * t * Math.cos(f), CABIN.zc + 1.25 * t * Math.sin(f)];
      let lo = 0, hi = 1;
      for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2, [x, z] = at(m); glassY(x, z) > topY(x, z) ? lo = m : hi = m; }
      const [x, z] = at(lo); pts.push(new THREE.Vector3(x, topY(x, z) + 0.006, z));
    }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, 0.016, 6, true), M.dark, group, 'canopy-frame');
  }
  const cabin = buildCabin(M, mesh, std);
  group.add(cabin.group);
  anchor('cabin', 0, 1.75, CABIN.zc - 0.4);

  // ---- wings (base), tips (primary)
  for (const side of [-1, 1]) {
    mesh(loft(wingRings(side, WING.root, WING.tipStart, 12), {}), M.base, group, side < 0 ? 'wing-left' : 'wing-right');
    mesh(loft(wingRings(side, WING.tipStart, WING.span, 4, true), { capEnd: true }), M.primary, group, side < 0 ? 'wingtip-left' : 'wingtip-right');
    // de-ice boot: the front of the airfoil, a hair outside the skin, from near the root to the tip piece
    const bootRings = [];
    for (let i = 0; i <= 10; i++) {
      const s = lerp(0.9, WING.tipStart - 0.05, i / 10), c = wingChord(s), le = wingLE(s);
      const loop = foilLoop(wingT(s), 0.02).filter(([x]) => x < 0.09);
      bootRings.push(loop.map(([x, y]) => new THREE.Vector3(side * s, wingY(s) + y * c * 1.02 + (y > 0 ? 0.003 : -0.003), le + x * c - 0.003)));
    }
    mesh(loft(bootRings), M.boot, group, 'deice-boot');
  }
  // ---- tail: stabilizer (base) + elevator (primary); fin (base or primary) + rudder (primary)
  for (const side of [-1, 1]) {
    const place = (s, z, y) => new THREE.Vector3(side * (0.06 + s), 1.36 + y, z);
    mesh(tailLoft({ place, span: 1.65, chord: (s) => lerp(0.5, 0.36, s / 1.65), le: (s) => 2.95 + s * 0.12, t: 0.1 }), M.base, group, 'stabilizer');
    mesh(tailLoft({ place, span: 1.65, chord: (s) => lerp(0.34, 0.26, s / 1.65), le: (s) => 2.95 + s * 0.12 + lerp(0.53, 0.39, s / 1.65), t: 0.09 }), M.primary, group, 'elevator');
    const bootRings = [];
    for (let i = 0; i <= 4; i++) {
      const s = lerp(0.2, 1.55, i / 4), c = lerp(0.5, 0.36, s / 1.65);
      bootRings.push(foilLoop(0.1, 0).filter(([x]) => x < 0.1).map(([x, y]) => new THREE.Vector3(side * (0.06 + s), 1.36 + y * c * 1.08, 2.95 + s * 0.12 + x * c - 0.004)));
    }
    mesh(loft(bootRings), M.boot, group, 'deice-boot');
  }
  const finPlace = (s, z, x) => new THREE.Vector3(x, 1.42 + s, z);
  mesh(tailLoft({ place: finPlace, span: 1.05, chord: (s) => lerp(0.82, 0.5, s / 1.05), le: (s) => 2.7 + s * 0.42, t: 0.11 }), M.fin, group, 'fin');
  mesh(tailLoft({ place: finPlace, span: 1.05, chord: (s) => lerp(0.42, 0.34, s / 1.05), le: (s) => 2.7 + s * 0.42 + lerp(0.86, 0.54, s / 1.05), t: 0.09 }), M.primary, group, 'rudder');

  // ---- propeller: spinner, two blades, a disc when it spins fast
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.set(0, 1.25, -3.92); group.add(prop);
  const spinGeo = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, i) => { const t = i / 11; return new THREE.Vector2(0.25 * Math.sqrt(Math.sin(t * Math.PI / 2)), -0.46 * (1 - t)); }), 24);
  spinGeo.rotateX(Math.PI / 2);   // lathe axis Y -> forward along -Z (tip at z = -0.46)
  spinGeo.scale(1, 1, -1); spinGeo.computeVertexNormals();
  const spinner = mesh(spinGeo, M.spinner, group, 'spinner'); spinner.position.copy(prop.position);
  spinGeo.scale(1, 1, -1); spinGeo.rotateX(-Math.PI / 2); spinGeo.rotateX(-Math.PI / 2); spinGeo.computeVertexNormals();
  const blades = new THREE.Group(); prop.add(blades);
  const bladeBoots = [];
  for (const dir of [1, -1]) {
    const b = new THREE.BoxGeometry(0.15, 0.82, 0.035, 1, 6, 1), p = b.attributes.position;
    for (let i = 0; i < p.count; i++) {   // taper toward the tip, twist a little
      const y = p.getY(i) + 0.41, t = y / 0.82, w = lerp(1, 0.55, t), tw = lerp(0.5, 0.15, t);
      const x = p.getX(i) * w, z = p.getZ(i);
      p.setXYZ(i, x * Math.cos(tw) - z * Math.sin(tw), y + 0.13, x * Math.sin(tw) + z * Math.cos(tw));
    }
    b.computeVertexNormals();
    const blade = new THREE.Group(); blade.rotation.z = dir > 0 ? 0 : Math.PI; blades.add(blade);
    mesh(b, M.blade, blade);
    const tip = new THREE.BoxGeometry(0.09, 0.08, 0.04); tip.translate(0, 0.9, 0); mesh(tip, M.tip, blade);
    const boot = new THREE.BoxGeometry(0.16, 0.22, 0.042); boot.translate(0, 0.27, 0); bladeBoots.push(mesh(boot, M.boot, blade));
  }
  const discMat = new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = mesh(new THREE.CircleGeometry(0.97, 48), discMat, prop, 'prop-disc'); disc.position.z = -0.02; disc.visible = false;
  anchor('propeller', 0, 1.25, -4.4);

  // ---- cowl flaps: one door each side on the lower back edge of the engine cover, hinged at its front edge; open,
  // its back edge swings out 34 degrees and shows the dark air exit behind it (big enough to see from the front left)
  const cowlFlaps = [], COWL_OPEN = 34 * Math.PI / 180, CF = { za: -3.52, zb: -2.93, t0: 198, t1: 262 };
  for (const side of [-1, 1]) {
    const th = (u) => { const d = lerp(CF.t0, CF.t1, u) * Math.PI / 180; return side < 0 ? d : Math.PI - d; };   // left: 198..262 deg; right mirrored
    const a = bodyPoint(CF.za, th(0), 0.006), b = bodyPoint(CF.za, th(1), 0.006), mid = a.clone().add(b).multiplyScalar(0.5);
    const hinge = new THREE.Group(); hinge.position.copy(mid); group.add(hinge);
    const g = surfacePatch((u, v) => bodyPoint(lerp(CF.za, CF.zb, v), th(u), 0.008 + 0.006 * v).sub(mid), 8, 4);
    mesh(g, M.cowlFlap, hinge, 'cowl-flap');
    // the air exit under the door: a dark patch on the skin, hidden by the closed door, seen when it swings out
    mesh(surfacePatch((u, v) => bodyPoint(lerp(CF.za + 0.06, CF.zb, v), th(u), 0.003), 8, 4), M.exit, group, 'cowl-exit');
    // open = the back edge moves away from the body's center line: pick the rotation sign that does that
    const axis = b.clone().sub(a).normalize(), rear = bodyPoint(CF.zb, th(0.5), 0.008).sub(mid);
    const outward = (sgn) => { const p = rear.clone().applyAxisAngle(axis, sgn * COWL_OPEN).add(mid); return Math.hypot(p.x, p.y - 1.25); };
    const sgn = outward(1) > outward(-1) ? 1 : -1;
    cowlFlaps.push({ hinge, axis, sgn });
  }
  anchor('cowl', bodyPoint(CF.zb, CF.t0 * Math.PI / 180 + 0.35, 0.03).x, bodyPoint(CF.zb, CF.t0 * Math.PI / 180 + 0.35, 0.03).y, CF.zb - 0.05);

  // ---- landing gear. Main legs fold inward into the wings; the nose leg folds back into the nose.
  const WHEEL_R = 0.21, NOSE_R = 0.17;
  const wheel = (r, w) => {
    const g = new THREE.Group();
    const tire = new THREE.TorusGeometry(r * 0.7, r * 0.3, 10, 24); tire.rotateY(Math.PI / 2); mesh(tire, M.tire, g);
    // a light rim on both faces, so the wheels read against a dark hangar
    const hub = new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 1.02, 18); hub.rotateZ(Math.PI / 2); mesh(hub, M.rim, g);
    for (const sx of [-1, 1]) {
      const edge = new THREE.TorusGeometry(r * 0.52, r * 0.045, 6, 24); edge.rotateY(Math.PI / 2); edge.translate(sx * w * 0.5, 0, 0); mesh(edge, M.rim, g);
    }
    return g;
  };
  const strut = (len, r = 0.03) => { const g = new THREE.CylinderGeometry(r, r, len, 10); g.translate(0, -len / 2, 0); return g; };
  const mains = {}, innerDoors = {};
  const MAIN_S = 1.85, MAIN_LEG = 0.74, MAIN_X = 0.38;   // pivot span, leg length, pivot chord fraction
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right';
    const pivot = new THREE.Group();
    const pz = wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S);
    // the pivot sits just above the lower skin and the wheel close beside the leg, so the folded wheel lies inside the
    // wing's thickness (it used to poke out of the top skin)
    pivot.position.set(side * MAIN_S, wingSurfaceY(MAIN_S, MAIN_X, false) + 0.035, pz); group.add(pivot);
    mesh(strut(MAIN_LEG), M.metal, pivot, `strut-${key}`);
    const w = wheel(WHEEL_R, 0.12); w.name = `wheel-${key}`; w.position.set(-side * 0.055, -MAIN_LEG, 0); pivot.add(w);
    // the door on the leg covers it when it's folded (outboard of the leg while down)
    const ld = new THREE.BoxGeometry(0.008, 0.5, 0.2); ld.translate(side * 0.05, -0.28, 0);
    mesh(ld, M.base, pivot, 'leg-door');
    mains[key] = pivot;
    // the wheel well: a dark patch just under the skin, seen when its door swings open
    const x0 = side * 0.62, x1 = side * (MAIN_S + 0.05), za = pz - 0.27, zb = pz + 0.27;
    const wellGeo = surfacePatch((u, v) => { const s = lerp(Math.abs(x0), Math.abs(x1), u), z = lerp(za, zb, v); const cx = (z - wingLE(s)) / wingChord(s); return new THREE.Vector3(side * s, wingSurfaceY(s, clamp(cx), false) - 0.006, z); });
    mesh(wellGeo, M.well, group, 'wheel-well');
    // inner wheel door: hinged at its inboard edge, swings down while the gear moves
    const hingeGroup = new THREE.Group(); hingeGroup.position.set(x0, wingSurfaceY(Math.abs(x0), clamp((pz - wingLE(0.62)) / wingChord(0.62)), false) - 0.014, pz); group.add(hingeGroup);
    const doorGeo = surfacePatch((u, v) => { const s = lerp(Math.abs(x0), Math.abs(x0) + 0.78, u), z = lerp(za + 0.02, zb - 0.02, v); const cx = (z - wingLE(s)) / wingChord(s); return new THREE.Vector3(side * s - x0, wingSurfaceY(s, clamp(cx), false) - 0.014 - hingeGroup.position.y, z - pz); });
    mesh(doorGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }), hingeGroup, 'main-door').material = M.baseDS ||= std(0xffffff, { side: THREE.DoubleSide });
    innerDoors[key] = hingeGroup;
    if (side < 0) anchor('mainGear', 0, -MAIN_LEG * 0.5, 0, pivot);
  }
  // nose gear
  const NOSE_Z = -3.05, nosePivot = new THREE.Group();
  nosePivot.position.set(0, 0.98, NOSE_Z); group.add(nosePivot);
  const groundY = mains.left.position.y - MAIN_LEG - WHEEL_R;   // where the main tires touch
  const noseLeg = nosePivot.position.y - groundY - NOSE_R;
  mesh(strut(noseLeg, 0.032), M.metal, nosePivot, 'strut-nose');
  const nw = wheel(NOSE_R, 0.1); nw.name = 'wheel-nose'; nw.position.y = -noseLeg; nosePivot.add(nw);
  const fork = new THREE.BoxGeometry(0.16, 0.05, 0.05); fork.translate(0, -noseLeg + NOSE_R * 0.95, 0); mesh(fork, M.metal, nosePivot);
  anchor('noseGear', 0, -noseLeg * 0.6, 0, nosePivot);
  // nose well and its two doors, hinged along their outer edges
  const nza = NOSE_Z - 0.2, nzb = NOSE_Z + 0.9;
  mesh(surfacePatch((u, v) => { const z = lerp(nza, nzb, v); return new THREE.Vector3(lerp(-0.13, 0.13, u), section(z).bot - 0.006, z); }), M.well, group, 'nose-well');
  const noseDoors = [];
  for (const side of [-1, 1]) {
    const h = new THREE.Group(), y0 = section(NOSE_Z).bot - 0.014;
    h.position.set(side * 0.135, y0, 0); group.add(h);
    mesh(surfacePatch((u, v) => { const z = lerp(nza + 0.02, nzb - 0.02, v); return new THREE.Vector3(-side * 0.13 * u, section(z).bot - 0.014 - y0, z); }), M.baseDS, h, 'nose-door');
    noseDoors.push([h, side]);
  }

  // jacks hold it up in a hangar so the gear can swing (scene code may hide them)
  const jacks = new THREE.Group(); jacks.name = 'jacks'; group.add(jacks);
  const jack = (x, z, top) => {
    const g = new THREE.CylinderGeometry(0.04, 0.04, top - groundY + 0.02, 8); g.translate(x, (top + groundY) / 2, z); mesh(g, M.dark, jacks);
    const base = new THREE.CylinderGeometry(0.02, 0.22, 0.14, 3); base.translate(x, groundY - 0.03, z); mesh(base, M.dark, jacks);
  };
  for (const side of [-1, 1]) jack(side * 3.2, wingLE(3.2) + 0.4 * wingChord(3.2), wingSurfaceY(3.2, 0.4, false));
  jack(0, 3.0, section(3.0).bot);

  // ---- pitot tube under the left wing, poking out ahead of the leading edge
  const PS = 3.05, pitot = new THREE.Group(); pitot.name = 'pitot';
  const pz = wingLE(PS) + 0.3 * wingChord(PS);
  pitot.position.set(-PS, wingSurfaceY(PS, 0.3, false), pz); group.add(pitot);
  const pitotMat = std(0xb9c0c8, { metalness: 0.8, roughness: 0.3, emissive: 0x000000 });
  const mast = new THREE.BoxGeometry(0.02, 0.13, 0.1); mast.translate(0, -0.06, 0); mesh(mast, pitotMat, pitot);
  const tubeLen = 0.3 * wingChord(PS) + 0.34;
  const tube = new THREE.CylinderGeometry(0.016, 0.016, tubeLen, 10); tube.rotateX(Math.PI / 2); tube.translate(0, -0.12, -tubeLen / 2 + 0.05);
  mesh(tube, pitotMat, pitot);
  const pitotTip = new THREE.Vector3(0, -0.12, -tubeLen + 0.05);
  anchor('pitot', 0, -0.12, -tubeLen * 0.6, pitot);
  const shimmer = new THREE.Sprite(new THREE.SpriteMaterial({ map: shimmerTexture(), transparent: true, depthWrite: false, opacity: 0.9, toneMapped: false }));
  shimmer.scale.set(0.3, 0.42, 1); shimmer.position.set(0, -0.02, -tubeLen * 0.55); shimmer.visible = false; pitot.add(shimmer);
  const pitotGlow = glowSprite(0xff7a2a, 0.5); pitotGlow.position.copy(pitotTip).add(new THREE.Vector3(0, 0, 0.12)); pitot.add(pitotGlow);

  // ---- outside lights: a lens that's always there, a glow sprite when lit
  const LAMP = {};
  const lamp = (name, pos, color, size, lensR = 0.045, parent = group) => {
    const lens = mesh(new THREE.SphereGeometry(lensR, 12, 8), new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens');
    lens.position.copy(pos);
    const glow = glowSprite(color, size); glow.position.copy(pos); parent.add(glow);
    const core = glowSprite(color, size * 0.42, THREE.NormalBlending); core.position.copy(pos); parent.add(core);   // shows in daylight
    LAMP[name] = { lens, glow, core, color, parent };
    anchor(name, pos.x, pos.y, pos.z, parent);
  };
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  lamp('navLeft', new THREE.Vector3(-WING.span - 0.01, wingY(WING.span), tipZ(0.22)), 0xff2a1f, 0.9);
  lamp('navRight', new THREE.Vector3(WING.span + 0.01, wingY(WING.span), tipZ(0.22)), 0x22ff55, 0.9);
  lamp('strobeLeft', new THREE.Vector3(-WING.span - 0.01, wingY(WING.span) + 0.02, tipZ(0.5)), 0xffffff, 1.6, 0.035);
  lamp('strobeRight', new THREE.Vector3(WING.span + 0.01, wingY(WING.span) + 0.02, tipZ(0.5)), 0xffffff, 1.6, 0.035);
  lamp('tail', new THREE.Vector3(0, 1.48, 3.93 + 0.0), 0xffffff, 0.8, 0.04);
  lamp('strobeTail', new THREE.Vector3(0, 1.62, 3.98), 0xffffff, 1.4, 0.03);
  lamp('beacon', new THREE.Vector3(0, 2.5, 3.3), 0xff1a1a, 1.4, 0.06);
  // landing light in the left wing's leading edge; taxi light on the nose gear leg (it folds away with the gear)
  const LL = 2.5;
  lamp('landing', new THREE.Vector3(-LL, wingSurfaceY(LL, 0.01, true) - 0.04, wingLE(LL) - 0.015), 0xfff6d8, 1.2, 0.06);
  lamp('taxi', new THREE.Vector3(0, -noseLeg * 0.42, -0.07), 0xffe8bc, 0.6, 0.04, nosePivot);
  const taxiBox = new THREE.BoxGeometry(0.1, 0.07, 0.06); taxiBox.translate(0, -noseLeg * 0.42, -0.03); mesh(taxiBox, M.metal, nosePivot);
  // light cones (taxi spreads wider and points lower)
  const beamTex = beamTexture();
  const cone = (from, length, radius, down, color, opacity, parent = group) => {
    const g = new THREE.ConeGeometry(radius, length, 28, 1, true);
    g.translate(0, -length / 2, 0);   // apex at the lamp, opening along -Y
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, map: beamTex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.position.copy(from); m.rotation.x = Math.PI / 2 - down;   // -Y -> -Z (forward), tipped down a little
    m.visible = false; parent.add(m);
    return m;
  };
  // landing: narrow, bright, reaching far ahead and a little down; taxi: wide, dim, aimed low and close
  LAMP.landing.cone = cone(LAMP.landing.lens.position, 5.5, 0.42, 0.06, 0xfff6dc, 0.42);
  LAMP.taxi.cone = cone(LAMP.taxi.lens.position, 1.6, 0.95, 0.42, 0xffe2b0, 0.16, nosePivot);

  // ---- registration marks on both sides of the aft fuselage (between the wing and the stabilizer)
  const marks = [];
  for (const side of [-1, 1]) {
    const za = 0.75, zb = 2.6, h = 0.24, yc = (z) => { const q = section(z); return q.bot + (q.top - q.bot) * 0.42; };
    const g = surfacePatch((u, v) => {
      const z = lerp(za, zb, u), y = yc(z) + (v - 0.5) * h;
      return new THREE.Vector3(side * (sideX(z, y) + 0.004), y, z);
    }, 16, 4);
    // u along the length; the right side reverses it so the text reads left to right from either side
    const uv = g.attributes.uv;
    if (side > 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const m = mesh(g, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), group, 'registration');
    marks.push(m);
  }

  // ---- livery
  let livery = null;
  function setLivery(l = {}, paintSrc) {
    livery = normLivery(l);
    const pc = partColors(livery);
    M.skin.map?.dispose?.();
    M.skin.map = paintTexture(paintSrc, livery); M.skin.needsUpdate = true;
    M.base.color.setHex(livery.colors.base); M.baseDS.color.setHex(livery.colors.base);
    M.primary.color.setHex(pc.wingtips);
    M.fin.color.setHex(pc.fin);
    if (pc.spinner == null) { M.spinner.color.setHex(0xd4d8dc); M.spinner.metalness = 0.75; M.spinner.roughness = 0.25; }
    else { M.spinner.color.setHex(pc.spinner); M.spinner.metalness = 0.1; M.spinner.roughness = 0.45; }
    const mt = marksTexture(livery.registration, pc.marks, livery.colors.base);
    for (const m of marks) { m.material.map?.dispose?.(); m.material.map = mt; m.material.needsUpdate = true; }
    view.livery = { ...livery, marks: pc.marks };
  }

  // ---- animation state
  let propAngle = 0, apparent = 0, time = 0, cowlPos = 0;
  const view = { gear: { nose: 1, left: 1, right: 1 }, doors: { nose: 1, left: 0, right: 0 }, rpm: 0, propAngle: 0, propDisc: 0, lights: {}, cabin: {}, pitotHeat: false, deIce: false, cowl: 0, cowlFlap: 0, cowlDeg: 0, livery: null };
  function update(s = {}, dt = 0) {
    time += dt;
    const g = s.gear || view.gear;
    // the doors open first, then the leg swings; at the end the doors close again (mains) or stay open (nose)
    const legOf = (x) => smooth((clamp(x) - 0.12) / 0.76);
    for (const side of ['left', 'right']) {
      const sgn = side === 'left' ? -1 : 1, f = clamp(g[side] ?? 1), leg = legOf(f);
      mains[side].rotation.z = -sgn * (1 - leg) * (Math.PI / 2 - Math.atan(DIHEDRAL));   // inward, along the wing
      const door = clamp(Math.min(f, 1 - f) / 0.12);
      innerDoors[side].rotation.z = -sgn * door * 1.45;   // outer edge swings down
      view.gear[side] = f; view.doors[side] = door;
    }
    const fn = clamp(g.nose ?? 1), nleg = legOf(fn);
    nosePivot.rotation.x = -(1 - nleg) * Math.PI / 2;
    const nd = clamp(fn / 0.12);
    for (const [h, side] of noseDoors) h.rotation.z = side * nd * 1.35;
    view.gear.nose = fn; view.doors.nose = nd;

    // propeller: turns at its real speed when slow (cranking); above ~300 rpm a disc takes over and the blades fade
    const rpm = Math.max(0, s.rpm || 0);
    propAngle = (propAngle + rpm / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    const blur = smooth((rpm - 250) / 500);
    apparent = blur > 0 ? (apparent + dt * 2.2) % (Math.PI * 2) : propAngle;   // slow apparent turn, no strobing
    blades.rotation.z = -(blur > 0 ? apparent : propAngle);
    disc.visible = blur > 0.01; discMat.opacity = 0.9 * blur;
    for (const m of [M.blade, M.tip]) { m.transparent = blur > 0; m.opacity = 1 - 0.8 * blur; }
    view.rpm = rpm; view.propAngle = propAngle; view.propDisc = blur;

    // cowl flaps: swing to the switch's position in about half a second
    const cowl = clamp(s.cowlOpen ?? 0);
    cowlPos += clamp(cowl - cowlPos, -dt * 2, dt * 2);
    const cf = smooth(cowlPos);
    for (const f of cowlFlaps) f.hinge.quaternion.setFromAxisAngle(f.axis, f.sgn * cf * COWL_OPEN);
    view.cowl = cowl; view.cowlFlap = cowlPos; view.cowlDeg = Math.round(cf * COWL_OPEN * 180 / Math.PI);

    // lights
    const L = s.lights || {};
    const lit = { navLeft: L.nav, navRight: L.nav, tail: L.nav, strobeLeft: L.strobe, strobeRight: L.strobe, strobeTail: L.strobe, beacon: L.beacon, landing: L.landing, taxi: L.taxi };
    // the taxi light shines only while the nose gear is down (folded away, it lights the inside of the nose)
    const taxiShining = !!L.taxi && fn >= 0.98;
    lit.taxi = taxiShining;
    for (const [name, on] of Object.entries(lit)) {
      const l = LAMP[name];
      l.lens.material.color.setHex(on ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = !!on;
      if (l.cone) l.cone.visible = !!on;
    }
    view.lights = { nav: !!L.nav, beacon: !!L.beacon, strobe: !!L.strobe, taxi: !!L.taxi, landing: !!L.landing, panel: !!L.panel, taxiShining };
    // cabin: PANEL = warm light on the instrument panel and seats; avionics = red glow from the radio stack
    cabin.set({ panel: !!L.panel, avionics: !!s.avionics, bright: s.cabinBright ?? 1 });
    view.cabin = { panel: !!L.panel, avionics: !!s.avionics };
    M.glass.emissive.setHex(s.deIce ? 0x0d3550 : 0x000000);

    // pitot heat: the tube glows orange and heat shimmer rises from it
    const heat = !!s.pitotHeat;
    pitotMat.emissive.setHex(heat ? 0xff5a10 : 0x000000); pitotMat.emissiveIntensity = heat ? 0.8 + 0.2 * Math.sin(time * 6) : 0;
    shimmer.visible = pitotGlow.visible = heat;
    if (heat) shimmer.material.map.offset.y = (time * 0.6) % 1;
    view.pitotHeat = heat;

    // de-ice: boots glow blue, the prop roots too, the windshield gets a blue tint (above)
    const ice = !!s.deIce;
    M.boot.color.setHex(ice ? 0x4fc3ff : 0x26292d); M.boot.emissive.setHex(ice ? 0x1a8fd6 : 0x000000);
    discMat.color.setHex(ice ? 0xbfe6ff : 0xffffff);
    view.deIce = ice;
    for (const b of bladeBoots) b.visible = true;
  }

  setLivery({ registration, pattern, colors }, paint);
  update({}, 0);
  return { group, anchors, groundY, update, setLivery, view, lamps: LAMP, get livery() { return livery; }, bounds: { length: Z1 - Z0 + 0.5, span: WING.span * 2 } };
}

// ------------------------------------------------------------------ the cabin under the canopy
// the opening in the top skin (an ellipse in plan: center z, half width, half length) and the cabin's length
const CABIN = { zc: -1.0, hx: 0.43, hz: 1.13, za: -2.12, zb: 0.12 };
function panelFaceTexture() {   // instrument panel face, 512x128: six round gauges left, radio stack in the middle
  const c = canvas(512, 128), g = c.getContext('2d');
  g.fillStyle = '#2b2f35'; g.fillRect(0, 0, 512, 128);
  const glow = canvas(512, 128), e = glow.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 6; i++) {
    const x = 46 + (i % 3) * 64, y = i < 3 ? 38 : 92;
    for (const [ctx, ring, face] of [[g, '#9aa1a9', '#0d0f12'], [e, '#ffcf8a', '#5a3a10']]) {
      ctx.fillStyle = face; ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ring; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 15 * Math.cos(i * 1.1), y - 15 * Math.sin(i * 1.1)); ctx.stroke();
    }
  }
  for (let i = 0; i < 4; i++) {   // switches and placards on the right
    g.fillStyle = '#c9ced5'; g.fillRect(380 + i * 30, 96, 8, 16);
    e.fillStyle = '#7a5520'; e.fillRect(376 + i * 30, 84, 16, 6);
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(glow);
  t.colorSpace = te.colorSpace = THREE.SRGBColorSpace;
  return [t, te];
}
function radioTexture() {   // the radio stack: dark boxes with red-lit displays (the emissive map is the displays only)
  const c = canvas(128, 160), g = c.getContext('2d'), glow = canvas(128, 160), e = glow.getContext('2d');
  g.fillStyle = '#16181c'; g.fillRect(0, 0, 128, 160); e.fillStyle = '#000'; e.fillRect(0, 0, 128, 160);
  for (let i = 0; i < 4; i++) {
    const y = 8 + i * 38;
    g.fillStyle = '#23262b'; g.fillRect(6, y, 116, 32);
    g.fillStyle = '#3a0d0b'; g.fillRect(14, y + 8, 64, 16);
    e.fillStyle = '#ff3a26'; e.fillRect(14, y + 8, 64, 16);
    e.fillStyle = '#ff6a4a'; for (let k = 0; k < 3; k++) e.fillRect(88 + k * 10, y + 12, 6, 8);
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(glow);
  t.colorSpace = te.colorSpace = THREE.SRGBColorSpace;
  return [t, te];
}
// Two small point lights that only the cabin's materials receive: added to the emitted light (so no shadows are
// needed to keep them from shining through the skin). Plain math, no pow().
function cabinLit(m, U) {
  m.customProgramCacheKey = () => 'cabin-lit';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 cabinLightPos[2];\nuniform vec3 cabinLightColor[2];')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 fp = -vViewPosition;
        for (int i = 0; i < 2; i++) {
          vec3 l = (viewMatrix * vec4(cabinLightPos[i], 1.0)).xyz - fp;
          float d2 = dot(l, l);
          float ndl = max(dot(normal, l * inversesqrt(max(d2, 1e-6))), 0.0);
          float fall = clamp(1.0 - d2 / 4.0, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * cabinLightColor[i] * (ndl * fall * fall / (d2 + 0.1));
        }
      }`);
  };
}
/** Seats, instrument panel, glareshield, yokes, an inside lining and the two cabin lights. set({ panel, avionics, bright }). */
function buildCabin(M, mesh, std0) {
  const group = new THREE.Group(); group.name = 'cabin';
  const cabinMats = [], std = (c, o) => { const m = std0(c, o); cabinMats.push(m); return m; };
  const CABIN_U = { cabinLightPos: { value: [new THREE.Vector3(), new THREE.Vector3()] }, cabinLightColor: { value: [new THREE.Vector3(), new THREE.Vector3()] } };
  const box = (w, h, d, mat, x, y, z, parent = group, name = '') => { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, parent, name); m.position.set(x, y, z); return m; };
  // the inside lining: the body's shape a little smaller, drawn from inside only (front and back walls included)
  const lining = std(0x6a655d, { roughness: 0.85, side: THREE.BackSide });
  const rings = [];
  for (let i = 0; i <= 12; i++) { const z = lerp(CABIN.za, CABIN.zb, i / 12); rings.push(Array.from({ length: 40 }, (_, j) => bodyPoint(z, (j / 40) * Math.PI * 2, -0.02))); }
  mesh(loft(rings, { capStart: true, capEnd: true }), lining, group, 'cabin-lining');
  const floorY = 0.98;
  box(0.94, 0.02, CABIN.zb - CABIN.za - 0.05, std(0x3d3a35, { roughness: 0.95 }), 0, floorY, (CABIN.za + CABIN.zb) / 2, group, 'cabin-floor');
  // seats: light tan, so they catch the cabin lights
  const seatMat = std(0xe0cba6, { roughness: 0.5 }), trim = std(0x8a7a64, { roughness: 0.6 });
  const seat = (x, z, w, backH, name) => {
    const s = new THREE.Group(); s.name = name; s.position.set(x, 0, z); group.add(s);
    box(w, 0.13, 0.46, seatMat, 0, floorY + 0.26, 0, s);
    box(w * 0.8, 0.2, 0.3, trim, 0, floorY + 0.1, 0, s);
    const back = new THREE.Group(); back.position.set(0, floorY + 0.3, 0.24); back.rotation.x = 0.2; s.add(back);   // leans back
    box(w, backH, 0.1, seatMat, 0, backH / 2, 0, back);
    if (backH > 0.45) box(w * 0.62, 0.15, 0.09, seatMat, 0, backH + 0.09, 0, back);   // headrest
    return s;
  };
  seat(-0.25, -1.08, 0.38, 0.5, 'seat-left'); seat(0.25, -1.08, 0.38, 0.5, 'seat-right');
  seat(0, -0.28, 0.86, 0.36, 'rear-bench');
  // instrument panel (faces back toward the seats), radio stack in its middle, glareshield on top
  const [faceTex, faceGlow] = panelFaceTexture(), [radioTex, radioGlow] = radioTexture();
  const PZ = -1.93, panelMat = std(0xffffff, { map: faceTex, emissiveMap: faceGlow, emissive: 0x000000, roughness: 0.7 });
  box(0.84, 0.3, 0.06, std(0x2b2f35, { roughness: 0.75 }), 0, 1.43, PZ - 0.03, group, 'instrument-panel');
  const face = mesh(new THREE.PlaneGeometry(0.84, 0.3), panelMat, group, 'panel-face'); face.position.set(0, 1.43, PZ + 0.002);
  const radioMat = std(0xffffff, { map: radioTex, emissiveMap: radioGlow, emissive: 0x000000, roughness: 0.6 });
  const radio = mesh(new THREE.PlaneGeometry(0.18, 0.24), radioMat, group, 'radio-stack'); radio.position.set(0.06, 1.42, PZ + 0.006);
  box(0.8, 0.04, 0.24, std(0x1d2024, { roughness: 0.9 }), 0, 1.6, PZ + 0.07, group, 'glareshield');
  // a red strip under the glareshield's back edge: the radio stack's glow seen from outside
  const lipMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  box(0.5, 0.012, 0.012, lipMat, 0.06, 1.575, PZ + 0.19, group, 'glareshield-lip');
  // yokes
  const yokeMat = std(0x1f2226, { roughness: 0.6 });
  for (const x of [-0.25, 0.25]) {
    const shaft = new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8); shaft.rotateX(Math.PI / 2);
    const m = mesh(shaft, yokeMat, group); m.position.set(x, 1.4, PZ + 0.12);
    box(0.22, 0.035, 0.03, yokeMat, x, 1.4, PZ + 0.25);
    for (const sx of [-1, 1]) box(0.03, 0.09, 0.03, yokeMat, x + sx * 0.1, 1.43, PZ + 0.25);
  }
  // the lights: warm white on the panel and seats (PANEL) and red from the radio stack (avionics). They are added in
  // the cabin's own materials only (see cabinLit), so no light shines through the skin onto the wings or the floor.
  const LP = [new THREE.Vector3(0, 1.58, -1.6), new THREE.Vector3(0.06, 1.4, -1.6)];   // panel flood, radio stack
  for (const m of cabinMats) cabinLit(m, CABIN_U);
  const panelGlow = glowSprite(0xffc27a, 0.8), radioGlow2 = glowSprite(0xff2a14, 0.9);
  panelGlow.position.set(0, 1.6, -1.72); radioGlow2.position.set(0.06, 1.52, -1.74);
  panelGlow.material.opacity = 0.5; radioGlow2.material.opacity = 0.75;
  group.add(panelGlow, radioGlow2);
  const warm = new THREE.Color(0xffc27a), red = new THREE.Color(0xff2a14);
  function set({ panel, avionics, bright = 1 }) {
    group.updateWorldMatrix(true, false);
    LP.forEach((p, i) => group.localToWorld(CABIN_U.cabinLightPos.value[i].copy(p)));
    CABIN_U.cabinLightColor.value[0].set(warm.r, warm.g, warm.b).multiplyScalar(panel ? 1.3 * bright : 0);
    CABIN_U.cabinLightColor.value[1].set(red.r, red.g, red.b).multiplyScalar(avionics ? 2.2 * bright : 0);
    panelMat.emissive.setHex(panel ? 0xffb35c : 0x000000); panelMat.emissiveIntensity = 1.4;
    radioMat.emissive.setHex(avionics ? 0xff3020 : 0x000000); radioMat.emissiveIntensity = 1.6;
    lipMat.color.setHex(avionics ? 0xff3a22 : panel ? 0x5a4020 : 0x000000);
    panelGlow.visible = !!panel; radioGlow2.visible = !!avionics;
  }
  return { group, set, uniforms: CABIN_U };
}

// a grid of points from f(u, v), u and v 0..1, with uv = (u, v)
function surfacePatch(f, nu = 8, nv = 8) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // face outward whichever way the grid was laid out: normals point away from the body's center line
  const n = g.attributes.normal, p0 = new THREE.Vector3(pos[0], pos[1], pos[2]), c = new THREE.Vector3(0, 1.25, p0.z);
  if (new THREE.Vector3(n.getX(0), n.getY(0), n.getZ(0)).dot(p0.clone().sub(c)) < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}
function glowSprite(color, size, blending = THREE.AdditiveBlending) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending, toneMapped: false, fog: false }));
  s.scale.set(size, size, 1); s.visible = false; s.renderOrder = 5;
  return s;
}
const dimColor = (hex) => { const c = new THREE.Color(hex).multiplyScalar(0.28); return c.getHex(); };
