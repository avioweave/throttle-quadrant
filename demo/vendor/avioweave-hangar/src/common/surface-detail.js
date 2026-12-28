// surface-detail.js - the shared close-up surface layer every hangar model uses (generalized from Needle 0.6.3 in
// 0.8.1): paint finishes, the raster stamps (seams, plates, rings, fasteners, rivet rows, soft wear, soot streaks),
// packing into a detail texture + a tangent-space normal map, a small code-drawn environment map, the shader hooks
// and the per-level on / off switch with clear-coat twins. Pure JS (no canvas, no assets), so node can test it.
//
// A model draws its own LAYOUT (where seams, plates and stains go, in its own uv space) with the stamps below, packs
// it with packField, and teaches its materials with addDetailShader. Packed maps:
//   detail  R cavity (1 = none, < 1 darkens the paint), G roughness offset (0.5 = the paint's own finish),
//           B metalness (1 = bare metal), A clean (1 = clean, < 1 = soot / heat stain, tinted by detailSootTint)
//   normal  tangent space, from the height field (recessed seams, raised fastener heads)
// Levels: high = cavity + normals + roughness / metalness + soot; medium = a fainter cavity and the soot; low = flat
// finish values only. Off: every branch is skipped and the environment map removed (pixel-identical paint).
import * as THREE from 'three';
import { FINISH_NAMES, normFinish } from '../models/needle/livery.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
// ------------------------------------------------------------------ finishes
/** Per color slot paint finish: roughness and metalness when surface detail is on. gloss is the default. */
export const FINISHES = Object.freeze({
  gloss: { roughness: 0.24, metalness: 0 },     // a well-kept, waxed light aircraft
  satin: { roughness: 0.45, metalness: 0 },
  matte: { roughness: 0.8, metalness: 0 },
  metallic: { roughness: 0.32, metalness: 0.65 }, // metallic paint (silver, gold): flakes under a clear coat, some diffuse left
});
export { FINISH_NAMES, normFinish };
/** Bare metal and rubber when surface detail is on (material roughness / metalness overrides). */
export const PART_FINISH = Object.freeze({
  metal: { roughness: 0.32, metalness: 1 },     // struts, fork, axles, hubcaps
  rim: { roughness: 0.3, metalness: 1 },        // wheel hubs
  pitot: { roughness: 0.28, metalness: 1 },     // pitot mast, tube and head
  spinner: { roughness: 0.22, metalness: 1 },   // a polished (unpainted) spinner
  rubber: { roughness: 0.92, metalness: 0 },    // tires, de-ice boots, prop boots
  baked: { roughness: 0.4, metalness: 0.05 },   // the low level's vertex-colored parts (mostly painted fairings and spinner at that size)
  heat: { roughness: 0.42, metalness: 0.6 },   // heat-tinted stainless exhaust tips (a little diffuse left: dull, not mirror)
  steel: { roughness: 0.35, metalness: 1 },     // machined steel: rotor heads, swashplates, hinges, buckles
  aluminum: { roughness: 0.42, metalness: 1 },  // bare / anodized aluminum tube (the color carries the anodizing)
  chrome: { roughness: 0.12, metalness: 1 },    // polished handles, carabiners
  carbon: { roughness: 0.3, metalness: 0 },     // carbon fiber under resin (the clear coat comes from the low roughness)
  plastic: { roughness: 0.55, metalness: 0 },   // molded plastic (HDPE tanks, knobs)
  fabric: { roughness: 0.85, metalness: 0 },    // webbing, harness cloth, padding
  nylon: { roughness: 0.55, metalness: 0 },     // rip-stop nylon (satin sheen)
  dacron: { roughness: 0.62, metalness: 0 },    // sail cloth
  fiberglass: { roughness: 0.3, metalness: 0 }, // gel-coated fiberglass pods
  line: { roughness: 0.4, metalness: 0 },       // sheathed lines (slightly glossy)
});
// ------------------------------------------------------------------ the raster
export const SEAM_W = 0.0045;     // half width of a seam's recess (m); about 2 px on the maps
/** An empty raster W x H: h height, c cavity, r roughness offset, m metal, s soot (0 clean .. 1). */
export function field(W, H) {
  const n = W * H;
  return { W, H, h: new Float32Array(n), c: new Float32Array(n).fill(1), r: new Float32Array(n).fill(0.5), m: new Float32Array(n), s: new Float32Array(n) };
}
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
/**
 * Paint one feature: a signed distance in meters `sd(du, dv)` around (u0, v0) where du, dv are meters from it
 * (mU, mV = meters per unit u and v there), within a box of `ext` meters; `fx(d, i)` writes the pixel.
 */
export function stamp(F, u0, v0, mU, mV, ext, fx) {
  const x0 = Math.max(0, Math.floor((u0 - ext / mU) * F.W)), x1 = Math.min(F.W - 1, Math.ceil((u0 + ext / mU) * F.W));
  const y0 = Math.max(0, Math.floor((v0 - ext / mV) * F.H)), y1 = Math.min(F.H - 1, Math.ceil((v0 + ext / mV) * F.H));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fx(((x + 0.5) / F.W - u0) * mU, ((y + 0.5) / F.H - v0) * mV, y * F.W + x);
}
export const seamAt = (F, i, k, depth = 1) => { F.h[i] -= depth * k; F.c[i] *= 1 - 0.2 * depth * k; F.r[i] += 0.1 * k; };
/** A straight seam from (u0, v0) to (u1, v1) (uv), in a frame of mU x mV meters per unit. */
export function seam(F, a, b, mU, mV, depth = 1) {
  const ax = a[0] * mU, ay = a[1] * mV, bx = b[0] * mU, by = b[1] * mV, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
  const cu = (a[0] + b[0]) / 2, cv = (a[1] + b[1]) / 2, ext = Math.hypot(dx, dy) / 2 + SEAM_W * 2;
  stamp(F, cu, cv, mU, mV, ext, (px, py, i) => {
    const X = px + cu * mU, Y = py + cv * mV, t = clamp(((X - ax) * dx + (Y - ay) * dy) / L2), d = Math.hypot(X - ax - t * dx, Y - ay - t * dy);
    if (d < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, d), depth);
  });
}
/** A rounded-rectangle outline seam (access door, plate), centered (u, v), half sizes hx, hy and radius in meters. */
export function plate(F, u, v, hx, hy, rad, mU, mV, { fill = null } = {}) {
  stamp(F, u, v, mU, mV, Math.max(hx, hy) + SEAM_W * 2, (px, py, i) => {
    const qx = Math.abs(px) - hx + rad, qy = Math.abs(py) - hy + rad;
    const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
    if (Math.abs(sd) < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, Math.abs(sd)), 0.8);
    if (fill && sd < 0) fill(i, px, py);
  });
}
/** A round seam (inspection plate, fuel cap edge) of radius r. */
export function ring(F, u, v, r, mU, mV, depth = 0.8) {
  stamp(F, u, v, mU, mV, r + SEAM_W * 2, (px, py, i) => {
    const d = Math.abs(Math.hypot(px, py) - r);
    if (d < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, d), depth);
  });
}
/** A fastener head: a 6 mm dome, slightly raised, dark at its edge; bare metal when `metal`. */
export function fastener(F, u, v, mU, mV, { r = 0.0055, metal = false } = {}) {
  stamp(F, u, v, mU, mV, r * 1.6, (px, py, i) => {
    const d = Math.hypot(px, py);
    if (d > r * 1.5) return;
    const head = 1 - smooth(r * 0.55, r, d), edge = Math.max(0, 1 - Math.abs(d - r) / (r * 0.45));
    F.h[i] += 0.7 * head * Math.sqrt(Math.max(0, 1 - (d / r) ** 2)); F.c[i] *= 1 - 0.16 * edge; F.r[i] += 0.06 * head;
    if (metal) F.m[i] = Math.max(F.m[i], head);
  });
}
/** A soft area: w(px, py) 0..1 within ext meters; darkens by `dark` and roughens by `rough`. */
export function soft(F, u, v, mU, mV, ext, w, { dark = 0, rough = 0 } = {}) {
  stamp(F, u, v, mU, mV, ext, (px, py, i) => { const k = w(px, py); if (k <= 0) return; F.c[i] *= 1 - dark * k; F.r[i] += rough * k; });
}
// a cheap deterministic grain (walkway grit, stain mottle): 0..1
export const grain = (i) => { let x = (i * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x & 1023) / 1023; };
/** Smooth value noise 0..1 at (x, y) in cells (deterministic), for soot mottle and streak edges. */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, h = (a, b) => grain((a * 73856093) ^ (b * 19349663));
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
}
/**
 * A soot / heat streak, well kept (a light tint, not grime): starts at (u0, v0) and runs `len` meters along +u (or
 * -u when len < 0), `w0` meters wide at the start widening to `w1`, `drift` meters of v drift over its length (the
 * airflow carries it up the side). Strength `amount` (0..1 of the soot tint) fades with length; a few lanes and a
 * soft mottle keep it from reading as a painted band. Also a touch duller (roughness) where it is strongest.
 */
export function streak(F, u0, v0, mU, mV, { len = 1, w0 = 0.04, w1 = 0.14, drift = 0, amount = 0.3, lanes = 3, rough = 0.06, seed = 1, fade = 1.3 } = {}) {
  const L = Math.abs(len), dir = Math.sign(len) || 1, ext = L + w1 * 2;
  stamp(F, u0 + dir * (L / 2) / mU, v0 + drift / 2 / mV, mU, mV, ext / 2 + w1, (px, py, i) => {
    const a = clamp((px * dir + L / 2) / L);           // 0 at the start .. 1 at the end
    if (px * dir < -L / 2 - w0 || a >= 1) return;
    const w = w0 + (w1 - w0) * Math.sqrt(a), y = py - (a - 0.5) * drift;
    const across = Math.abs(y) / w;
    if (across >= 1.2) return;
    const lane = 0.75 + 0.25 * Math.cos(across * Math.PI * lanes + seed);
    const mottle = 0.8 + 0.4 * noise2(px * 18 + seed * 7, py * 30);
    const start = smooth(-L / 2 - w0, -L / 2 + w0, px * dir);   // soft head
    const k = amount * start * (1 - a) ** fade * (1 - smooth(0.55, 1.2, across)) * lane * mottle;
    F.s[i] = Math.max(F.s[i], k); F.r[i] += rough * k;   // overlapping streaks don't stack into grime
  });
}
/** A row of rivets from a to b (uv), every `pitch` meters; flush (dome height 0.25) unless `raised`. */
export function rivetRow(F, a, b, mU, mV, { pitch = 0.05, r = 0.0032, raised = false, metal = false } = {}) {
  const L = Math.hypot((b[0] - a[0]) * mU, (b[1] - a[1]) * mV), n = Math.max(1, Math.round(L / pitch));
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
    stamp(F, u, v, mU, mV, r * 1.6, (px, py, i) => {
      const d = Math.hypot(px, py); if (d > r * 1.4) return;
      const head = 1 - smooth(r * 0.5, r, d), edge = Math.max(0, 1 - Math.abs(d - r) / (r * 0.5));
      F.h[i] += (raised ? 0.6 : 0.18) * head; F.c[i] *= 1 - (raised ? 0.12 : 0.07) * edge;
      if (metal) F.m[i] = Math.max(F.m[i], head * 0.8);
    });
  }
}
/** A round filler cap: raised, bare metal rim (r) round a painted / dark center, a placard plate beside it (no text). */
export function fillerCap(F, u, v, mU, mV, { r = 0.04, placard = null } = {}) {
  stamp(F, u, v, mU, mV, r * 1.8, (px, py, i) => {
    const d = Math.hypot(px, py);
    if (d < r) { F.h[i] += 0.5 * (1 - d / r); F.r[i] = Math.max(F.r[i], 0.45); }
    if (d > r * 0.7 && d < r) F.m[i] = 1;
    if (d < r * 0.22) F.c[i] *= 0.8;                    // the cap's flip handle recess
    if (d >= r && d < r * 1.8) { const k = 1 - (d - r) / (r * 0.8); F.c[i] *= 1 - 0.04 * k; }
  });
  ring(F, u, v, r, mU, mV, 0.9);
  if (placard) {   // { du, dv, hx, hy } meters: a slightly raised, smooth decal plate
    const pu = u + placard.du / mU, pv = v + placard.dv / mV;
    plate(F, pu, pv, placard.hx, placard.hy, 0.004, mU, mV, { fill: (i) => { F.h[i] += 0.12; F.r[i] -= 0.1; F.c[i] *= 0.97; } });
  }
}
/** Ripstop: a square grid of reinforcing threads every `cell` meters (raised, a touch glossier), over the whole map. */
export function ripstop(F, mU, mV, { cell = 0.006, thread = 0.0007, height = 0.35 } = {}) {
  for (let y = 0; y < F.H; y++) for (let x = 0; x < F.W; x++) {
    const X = ((x + 0.5) / F.W) * mU, Y = ((y + 0.5) / F.H) * mV, i = y * F.W + x;
    const dx = Math.abs(((X / cell) % 1 + 1) % 1 - 0.5) * cell, dy = Math.abs(((Y / cell) % 1 + 1) % 1 - 0.5) * cell;
    const g = Math.max(1 - smooth(thread * 0.4, thread * 1.6, cell / 2 - dx), 1 - smooth(thread * 0.4, thread * 1.6, cell / 2 - dy));
    F.h[i] += height * g; F.r[i] -= 0.05 * g;
  }
}
// ------------------------------------------------------------------ textures
/** Pack a field into the two textures: detail (R cavity, G roughness offset, B metal) and the normal map. */
export function packField(F, { normalScale = 1.4, wrap = false } = {}) {
  const { W, H } = F, n = W * H, d = new Uint8Array(n * 4), nm = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    d[i * 4] = Math.round(clamp(F.c[i]) * 255); d[i * 4 + 1] = Math.round(clamp(F.r[i]) * 255); d[i * 4 + 2] = Math.round(clamp(F.m[i]) * 255); d[i * 4 + 3] = Math.round((1 - clamp(F.s ? F.s[i] : 0)) * 255);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, hx = F.h[y * W + Math.min(W - 1, x + 1)] - F.h[y * W + Math.max(0, x - 1)], hy = F.h[Math.min(H - 1, y + 1) * W + x] - F.h[Math.max(0, y - 1) * W + x];
    const nx = -hx * normalScale * 0.5, ny = -hy * normalScale * 0.5, l = Math.hypot(nx, ny, 1);
    nm[i * 4] = Math.round((nx / l * 0.5 + 0.5) * 255); nm[i * 4 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); nm[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); nm[i * 4 + 3] = 255;
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    Object.assign(t, { colorSpace: THREE.NoColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, wrapS: wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, flipY: false });
    t.needsUpdate = true; return t;
  };
  return { detail: mk(d), normal: mk(nm), W, H, data: d };
}
/** Read a texel of a packed set at uv: { cavity, roughness (offset 0..1, 0.5 = paint), metal } (tests). */
export function texel(set, u, v) {
  const x = Math.min(set.W - 1, Math.max(0, Math.floor(u * set.W))), y = Math.min(set.H - 1, Math.max(0, Math.floor(v * set.H))), i = (y * set.W + x) * 4;
  return { cavity: set.data[i] / 255, roughness: set.data[i + 1] / 255, metal: set.data[i + 2] / 255, soot: 1 - set.data[i + 3] / 255 };
}
let env = null;
/**
 * A small neutral studio for reflections, drawn in code (no HDRI file, nothing to license): an equirectangular
 * 256 x 128 picture with a soft grey sky, a darker floor, a bright horizon band and two soft boxes for highlights.
 */
export function environmentTexture() {
  if (env) return env;
  const W = 256, H = 128, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, lon = ((x + 0.5) / W) * Math.PI * 2;
    // a dim hangar-like room (so the reflections don't brighten the paint overall) with two bright soft boxes for
    // the highlights and a faint horizon
    let c = lat > 0 ? 0.2 + 0.1 * Math.sin(lat) : 0.1 + 0.03 * Math.cos(lat);
    c += 0.06 * Math.exp(-(((lat - 0.02) / 0.07) ** 2));
    for (const [lo, la, s, k] of [[0.9, 0.75, 0.22, 1.5], [3.9, 0.55, 0.3, 0.9]]) {
      const dl = Math.atan2(Math.sin(lon - lo), Math.cos(lon - lo)), dd = Math.hypot(dl * Math.cos(la), lat - la);
      c += k * Math.exp(-((dd / s) ** 4));
    }
    const i = (y * W + x) * 4, v = Math.round(clamp(c / 1.6) * 255);
    d[i] = v; d[i + 1] = Math.round(v * 0.99); d[i + 2] = Math.min(255, Math.round(v * 1.03)); d[i + 3] = 255;
  }
  env = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  Object.assign(env, { colorSpace: THREE.SRGBColorSpace, mapping: THREE.EquirectangularReflectionMapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, flipY: true });
  env.needsUpdate = true;
  return env;
}
export const ENV_INTENSITY = 0.5;

// ------------------------------------------------------------------ shader
/** The soot / heat tint multiplied over the paint at full stain (a warm grey-brown; stains stay light). */
export const SOOT_TINT = new THREE.Vector3(0.42, 0.38, 0.34);
const oneTex = (() => { let t = null; return () => { if (!t) { t = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1); t.needsUpdate = true; } return t; }; })();
/** Uniforms for one material family on one level. set = detailMaps().fuselage | .surface | null. */
export function detailUniforms(set, { cavity = 1, maps = true, normals = true, soot = 1, shared } = {}) {
  return {
    detailOn: shared.detailOn, finishRough: shared.finishRough, finishMetal: shared.finishMetal, finishCoat: shared.finishCoat,
    detailMap: { value: set?.detail || oneTex() }, detailNormalMap: { value: set?.normal || oneTex() },
    detailSlots: { value: oneTex() },
    detailCavity: { value: set ? cavity : 0 }, detailMaps: { value: set && maps ? 1 : 0 }, detailNormals: { value: set && normals ? 1 : 0 },
    detailNormalScale: { value: 1 }, detailSoot: { value: set ? soot : 0 }, detailSootScale: shared.detailSootScale || { value: 1 }, detailSootTint: { value: SOOT_TINT.clone() },
    detailUvScale: { value: new THREE.Vector2(1, 1) },
  };
}
/** The uniforms every material of one plane shares: on / off and the finish per slot (primary, accent, base). */
export function sharedDetail() {
  return { detailOn: { value: 0 }, detailSootScale: { value: 1 }, finishRough: { value: new THREE.Vector3(0.24, 0.24, 0.24) }, finishMetal: { value: new THREE.Vector3() }, finishCoat: { value: new THREE.Vector3(1, 1, 1) } };
}
/** Clear coat per finish (high level only, MeshPhysicalMaterial): gloss and metallic paint have one, matte none. */
export const FINISH_COAT = Object.freeze({ gloss: 1, satin: 0.35, matte: 0, metallic: 1 });
export const CLEARCOAT = Object.freeze({ clearcoat: 0.6, clearcoatRoughness: 0.06 });
/** Put the finish of a livery into the shared uniforms (vector order: primary, accent, base, as the masks). */
export function setFinishUniforms(shared, finish) {
  const f = normFinish(finish);
  shared.finishRough.value.set(FINISHES[f.primary].roughness, FINISHES[f.accent].roughness, FINISHES[f.base].roughness);
  shared.finishMetal.value.set(FINISHES[f.primary].metalness, FINISHES[f.accent].metalness, FINISHES[f.base].metalness);
  shared.finishCoat?.value.set(FINISH_COAT[f.primary], FINISH_COAT[f.accent], FINISH_COAT[f.base]);
}
/**
 * Teach a MeshStandardMaterial (or MeshPhysicalMaterial) the detail layer. Add it AFTER addLiveryShader. `livery`: the material also paints
 * from mask liveries (then the finish follows the mask's slots). Meshes need a `detailUv` attribute.
 */
export function addDetailShader(material, U, { livery = false } = {}) {
  if (material.userData.detailShader) return material;
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 detailUv;\nvarying vec2 vDetailUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailUv = detailUv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_pars_fragment>', `#include <roughnessmap_pars_fragment>
uniform float detailOn, detailCavity, detailMaps, detailNormals, detailNormalScale, detailSoot, detailSootScale;
uniform vec3 detailSootTint;
uniform vec2 detailUvScale;
uniform sampler2D detailMap, detailNormalMap, detailSlots;
uniform vec3 finishRough, finishMetal, finishCoat;
varying vec2 vDetailUv;
vec3 detailWeights() {
  vec3 w = texture2D(detailSlots, vDetailUv).rgb;${livery ? `
  if (liveryOn > 0.5) w = texture2D(liveryMask, vLiveryUv).rgb;` : ''}
  return w / max(w.r + w.g + w.b, 1e-4);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec4 dTex = texture2D(detailMap, vDetailUv * detailUvScale);
  if (detailOn > 0.5) {
    diffuseColor.rgb *= mix(1.0, dTex.r, detailCavity);
    diffuseColor.rgb *= mix(vec3(1.0), detailSootTint, (1.0 - dTex.a) * detailSoot * detailSootScale);
  }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  if (detailOn > 0.5) {
    vec3 dw = detailWeights();
    roughnessFactor = clamp(dot(dw, finishRough) + detailMaps * (dTex.g - 0.5), 0.04, 1.0);
    metalnessFactor = clamp(max(dot(dw, finishMetal), detailMaps * dTex.b), 0.0, 1.0);
  }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  if (detailOn > 0.5) material.clearcoat *= dot(detailWeights(), finishCoat);
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (detailOn > 0.5 && detailNormals > 0.5) {
    vec3 mapN = texture2D(detailNormalMap, vDetailUv * detailUvScale).xyz * 2.0 - 1.0; mapN.xy *= detailNormalScale;
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vDetailUv * detailUvScale), st1 = dFdy(vDetailUv * detailUvScale);
    vec3 q1perp = cross(q1, normal), q0perp = cross(normal, q0);
    vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
    normal = normalize(mat3(T * sc, B * sc, normal) * mapN);
  }`);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|detail';
  material.userData.detailShader = true;
  material.needsUpdate = true;
  return material;
}
/** Give a geometry its detailUv: a copy of `uv` (or zeros). */
export function ensureDetailUv(g) {
  if (g.attributes.detailUv) return g;
  const uv = g.attributes.uv;
  g.setAttribute('detailUv', uv ? uv.clone() : new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

const slotTex = {};
/** A 1 x 1 slot picture: the finish of one color slot for a part painted in a single color. */
export function slotTexture(slot) {
  if (!slotTex[slot]) {
    const c = { primary: [255, 0, 0], accent: [0, 255, 0], base: [0, 0, 255] }[slot] || [0, 0, 255];
    const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1); t.needsUpdate = true; slotTex[slot] = t;
  }
  return slotTex[slot];
}
/**
 * The level's on / off switch for everything outside the shader: bare metal and rubber values, a polished spinner,
 * the environment map on every standard material. Off restores the materials exactly.
 */
export function surfaceDetailSwitch(group, { metal = [], rubber = [], baked = [], spinner = null, coat = [], parts = [] } = {}) {
  const saved = new Map();
  // clear coat (high level): a MeshPhysicalMaterial twin of each painted material, with the same shader hooks,
  // swapped in while detail is on and synced from the original every time (paint changes go to the original)
  const twins = new Map(coat.filter(Boolean).map((m) => [m, null]));
  const twinOf = (m) => {
    let t = twins.get(m);
    if (!t) { t = new THREE.MeshPhysicalMaterial(); twins.set(m, t); }
    THREE.MeshStandardMaterial.prototype.copy.call(t, m);
    t.defines = { STANDARD: '', PHYSICAL: '' };
    t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey; t.userData = m.userData;
    t.clearcoat = CLEARCOAT.clearcoat; t.clearcoatRoughness = CLEARCOAT.clearcoatRoughness; t.needsUpdate = true;
    return t;
  };
  const swap = (toTwin) => group.traverse((o) => {
    if (!o.isMesh) return;
    if (toTwin && twins.has(o.material)) o.material = twinOf(o.material);
    else if (!toTwin) for (const [m, t] of twins) if (t && o.material === t) o.material = m;
  });
  const keep = (m) => { if (!saved.has(m)) saved.set(m, { roughness: m.roughness, metalness: m.metalness, envMap: m.envMap, envMapIntensity: m.envMapIntensity }); };
  let on = false, spinMetal = false;
  const mats = () => { const set = new Set(); group.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m?.isMeshStandardMaterial) set.add(m); }); return set; };
  function apply() {
    swap(false);
    for (const m of mats()) {
      keep(m);
      const o = saved.get(m), want = on ? environmentTexture() : o.envMap;
      if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
      m.envMapIntensity = on ? ENV_INTENSITY : o.envMapIntensity;
    }
    const set = (list, f) => { for (const m of list) { if (!m) continue; keep(m); const o = saved.get(m); m.roughness = on ? f.roughness : o.roughness; m.metalness = on ? f.metalness : o.metalness; } };
    set(metal, PART_FINISH.metal); set(rubber, PART_FINISH.rubber); set(baked, PART_FINISH.baked);
    // generic parts: [{ materials: [...], finish: 'steel' | { roughness, metalness } }]
    for (const p of parts) set(p.materials || [], typeof p.finish === 'string' ? PART_FINISH[p.finish] : p.finish);
    if (spinner && spinBase) {
      // the spinner's own values come from setLivery each time (painted or polished): only a polished one changes
      const f = on && spinMetal ? PART_FINISH.spinner : spinBase;
      spinner.roughness = f.roughness; spinner.metalness = f.metalness;
    }
    if (on && twins.size) swap(true);
  }
  let spinBase = null;
  return {
    set(v) { on = !!v; apply(); return on; },
    /** Call right after setLivery set the spinner's values: polished (true) or painted. */
    spinnerMetal(v) { spinMetal = !!v; if (spinner) spinBase = { roughness: spinner.roughness, metalness: spinner.metalness }; apply(); },
    /** Paint changed (maps, colors): refresh the clear-coat twins. */
    refresh() { if (on) apply(); },
    get on() { return on; },
  };
}