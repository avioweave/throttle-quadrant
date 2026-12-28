// lod-stages.js (0.6.6) - the two far stages every hangar model shares, and the switching between all five.
//
//   high, medium, low - built levels (each model's own builders)
//   far  - the low level with its geometry clustered on a 30 cm grid (sub-pixel at that range): same meshes, same
//          materials, so paint, design, lights and animation are exactly the low level's; only triangles drop
//   dot  - one lit 20-triangle blob, the model's size, in the model's area-weighted mean color, plus the lit lights'
//          glow sprites (a few pixels: color and lights are all that's left to see)
//
// Switching follows screen size, not raw distance: the distances are for a 50-degree vertical field of view, and a
// narrower field (zoomed in) or camera.zoom stretches them. Each switch has a hysteresis band (default 10 %), so a
// model sitting right on a threshold does not flicker between two stages.
import * as THREE from 'three';

export const STAGES = ['high', 'medium', 'low', 'far', 'dot'];
export const REF_FOV = 50;
export const HYSTERESIS = 0.1;

// ---- far: vertex clustering
const q = (x, s) => Math.round(x / s);
/**
 * Cluster a geometry's vertices on a grid of `cell` meters (local units scaled by `scale`). Vertices merge only when
 * they also share uv / liveryUv / color / normal buckets, so texture seams, hard edges and color regions stay where
 * they are. Returns a new indexed geometry (null if nothing is left).
 */
export function clusterGeometry(geo, cell, scale = 1) {
  const pos = geo.attributes.position, n = pos.count, names = Object.keys(geo.attributes);
  const keyOf = new Map(), cluster = new Int32Array(n), sums = [], counts = [];
  const c = cell / Math.max(1e-6, scale);
  for (let i = 0; i < n; i++) {
    let k = `${q(pos.getX(i), c)},${q(pos.getY(i), c)},${q(pos.getZ(i), c)}`;
    for (const a of names) {
      if (a === 'position') continue;
      const at = geo.attributes[a], s = a === 'normal' ? 1.1 : 0.25;   // normals: hard edges (over ~60 degrees) stay
      for (let j = 0; j < at.itemSize; j++) k += '|' + q(at.array[i * at.itemSize + j], s);
    }
    let id = keyOf.get(k);
    if (id === undefined) { id = sums.length; keyOf.set(k, id); sums.push(Object.fromEntries(names.map((a) => [a, new Float64Array(geo.attributes[a].itemSize)]))); counts.push(0); }
    cluster[i] = id; counts[id]++;
    for (const a of names) { const at = geo.attributes[a]; for (let j = 0; j < at.itemSize; j++) sums[id][a][j] += at.array[i * at.itemSize + j]; }
  }
  const idx = geo.index ? geo.index.array : Array.from({ length: n }, (_, i) => i), out = [];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = cluster[idx[t]], b = cluster[idx[t + 1]], d = cluster[idx[t + 2]];
    if (a !== b && b !== d && a !== d) out.push(a, b, d);
  }
  if (!out.length) return null;
  const g = new THREE.BufferGeometry();
  for (const a of names) {
    const s = geo.attributes[a].itemSize, arr = new Float32Array(sums.length * s);
    for (let id = 0; id < sums.length; id++) for (let j = 0; j < s; j++) arr[id * s + j] = sums[id][a][j] / counts[id];
    if (a === 'normal') for (let id = 0; id < sums.length; id++) { const v = new THREE.Vector3().fromArray(arr, id * 3); if (v.lengthSq() > 1e-12) v.normalize().toArray(arr, id * 3); }
    g.setAttribute(a, new THREE.BufferAttribute(arr, s));
  }
  g.setIndex(out);
  return g;
}

// ---- dot: the mean color
const pixels = new WeakMap();
function readImage(img, ver = 0) {
  if (!img || typeof document === 'undefined') return null;
  const hit = pixels.get(img);
  if (hit && hit.ver === ver) return hit;
  try {
    const W = 64, H = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H)?.data;
    if (!data || data.length !== W * H * 4) return null;
    const r = { W, H, data, ver }; pixels.set(img, r); return r;
  } catch { return null; }
}
const tmp = new THREE.Color();
function sample(px, u, v, srgb = true) {
  const x = Math.min(px.W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * px.W)));
  const y = Math.min(px.H - 1, Math.max(0, Math.floor((1 - (v - Math.floor(v))) * px.H)));
  const i = (y * px.W + x) * 4;
  return srgb ? tmp.setRGB(px.data[i] / 255, px.data[i + 1] / 255, px.data[i + 2] / 255, THREE.SRGBColorSpace).clone()
    : new THREE.Color(px.data[i] / 255, px.data[i + 1] / 255, px.data[i + 2] / 255);
}
/**
 * Area-weighted mean surface color (linear) of what `root` draws: material color x vertex color x the map (or the
 * design masks, through the shared livery uniforms) sampled per triangle. Glass, glows and additive parts are left
 * out. Without a readable picture (node), maps count as white.
 */
export function meanColor(root, liveryU = null, dirs = null) {
  const sum = new THREE.Color(0, 0, 0); let total = 0;
  const dsum = dirs ? dirs.map(() => new THREE.Color(0, 0, 0)) : null, dtot = dirs ? dirs.map(() => 0) : null, nrm = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.dot) return;
    for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
    const mat = o.material;
    if (!mat || Array.isArray(mat) || mat.blending === THREE.AdditiveBlending || !mat.color || (mat.transparent && mat.opacity < 0.05) || mat.depthWrite === false) return;
    const weight = mat.transparent ? mat.opacity : 1;   // tinted glass counts as its own dark color, by how opaque it is
    const g = o.geometry, pos = g.attributes.position, uv = g.attributes.uv, luv = g.attributes.liveryUv, col = mat.vertexColors ? g.attributes.color : null;
    const map = mat.map ? readImage(mat.map.image, mat.map.version) : null;
    const design = mat.userData.liveryShader && liveryU?.liveryOn.value > 0.5 && luv ? readImage(liveryU.liveryMask.value?.image, liveryU.liveryMask.value?.version) : null;
    m.multiplyMatrices(inv, o.matrixWorld);
    const idx = g.index ? g.index.array : null, count = idx ? idx.length : pos.count;
    for (let t = 0; t + 2 < count; t += 3) {
      const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m); b.fromBufferAttribute(pos, i1).applyMatrix4(m); c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      if (!(area > 0)) continue;
      const k = mat.color.clone();
      if (col) k.multiply(new THREE.Color((col.getX(i0) + col.getX(i1) + col.getX(i2)) / 3, (col.getY(i0) + col.getY(i1) + col.getY(i2)) / 3, (col.getZ(i0) + col.getZ(i1) + col.getZ(i2)) / 3));
      if (design) {
        const w = sample(design, (luv.getX(i0) + luv.getX(i1) + luv.getX(i2)) / 3, (luv.getY(i0) + luv.getY(i1) + luv.getY(i2)) / 3, false);
        const s = Math.max(1e-4, w.r + w.g + w.b);
        k.copy(liveryU.liveryPrimary.value).multiplyScalar(w.r / s).add(liveryU.liveryAccent.value.clone().multiplyScalar(w.g / s)).add(liveryU.liveryBase.value.clone().multiplyScalar(w.b / s));
      } else if (map && uv) {
        const tm = mat.map, u0 = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3, v0 = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
        const p2 = new THREE.Vector2(u0, v0); if (tm.matrixAutoUpdate) tm.updateMatrix(); p2.applyMatrix3(tm.matrix);
        k.multiply(sample(map, p2.x, p2.y, tm.colorSpace === THREE.SRGBColorSpace));
      }
      if (dirs) {
        // per direction: surfaces facing that way count most (two-sided: thin canopies show both faces)
        nrm.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
        for (let j = 0; j < dirs.length; j++) { const w = area * weight * Math.pow(Math.abs(nrm.dot(dirs[j])), 2); if (w > 0) { dsum[j].add(k.clone().multiplyScalar(w)); dtot[j] += w; } }
      }
      sum.add(k.multiplyScalar(area * weight)); total += area * weight;
    }
  });
  const mean = total > 0 ? sum.multiplyScalar(1 / total) : new THREE.Color(0.5, 0.5, 0.5);
  if (!dirs) return mean;
  return dsum.map((cc, j) => (dtot[j] > 0 ? cc.multiplyScalar(1 / dtot[j]) : mean.clone()));
}

/** Boxes [{ size: [x, y, z], at: [x, y, z], rotZ? }] or cylinders [{ disc: r, h, at }] -> one flat-shaded geometry. */
export function silhouetteGeometry(parts) {
  const geos = parts.map((p) => {
    const g = p.disc ? new THREE.CylinderGeometry(p.disc, p.disc, p.h || 0.02, p.sides || 6, 1, false) : new THREE.BoxGeometry(...p.size);
    if (p.rotZ) g.rotateZ(p.rotZ);
    if (p.rotX) g.rotateX(p.rotX);
    if (p.rotY) g.rotateY(p.rotY);
    g.translate(...p.at);
    const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n;
  });
  const pos = [], nrm = [];
  for (const g of geos) { pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
const BLOB = 1.25;   // measured (browser-lod.mjs, day): this gives the low level's pixel count at the dot distance
const DOT_SHADE = 0.72;   // measured (browser-lod.mjs): an unshaded blob read 15-35 % lighter than the low level at the dot distance   // the blob's share of the spread ellipsoid (thin wings and tail cover less than a solid shell)
function surfaceMoments(group, inv) {
  const s1 = new THREE.Vector3(), s2 = new THREE.Vector3(); let A = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4();
  group.traverse((o) => {
    if (!o.isMesh || o.userData.dot || !o.visible || o.material?.blending === THREE.AdditiveBlending || o.material?.depthWrite === false) return;
    const g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(m); b.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(m); c.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(m);
      const ar = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2; if (!(ar > 0)) continue;
      const p = a.clone().add(b).add(c).divideScalar(3);
      s1.addScaledVector(p, ar); s2.add(p.clone().multiply(p).multiplyScalar(ar)); A += ar;
    }
  });
  const center = s1.clone().divideScalar(A || 1), v = s2.divideScalar(A || 1).sub(center.clone().multiply(center));
  return { center, sigma: new THREE.Vector3(Math.sqrt(Math.max(v.x, 1e-4)), Math.sqrt(Math.max(v.y, 1e-4)), Math.sqrt(Math.max(v.z, 1e-4))) };
}

/**
 * Prepare the far and dot stages on a built low level. opts: { cell (m, default 0.3), size: {x,y,z} (the blob's
 * full size, default from the surface spread), blob (a model's own scale on that), liveryU }. Returns { apply(stage), refresh(), stats(), dot }.
 */
export function prepareStages(low, { cell = 0.3, size = null, blob = 1, liveryU = null, silhouette = null } = {}) {
  const group = low.group;
  group.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = [];
  const sigOf = (g) => Object.entries(g.attributes).map(([k, a]) => `${k}:${a.version}`).join(',') + (g.index ? `|${g.index.version}` : '');
  // (sizes are measured again each time: some models shape a mesh in its first pose, after this runs)
  function recluster(x) {
    x.sig = sigOf(x.near);
    if (x.far) x.far.dispose();
    x.near.computeBoundingBox();
    const dims = x.near.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(x.scale).toArray().sort((a, b) => a - b);
    // parts smaller than a cell across are under a pixel at the far distance: they go (unless marked farKeep)
    x.tiny = !x.o.userData.farKeep && dims[2] < cell;
    // a thin part (blade, strut, skid) keeps its width: the cell is at most half the part's middle dimension, so it
    // still shows as a line of pixels instead of collapsing to nothing
    x.cell = Math.min(cell, Math.max(0.02, dims[1] / 2));
    x.far = x.tiny ? null : clusterGeometry(x.near, x.cell, x.scale);
  }
  group.traverse((o) => {
    if (!o.isMesh || o.userData.dot) return;
    const s = new THREE.Vector3(); new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    const x = { o, near: o.geometry, far: null, tiny: false, cell, scale: Math.max(s.x, s.y, s.z), sig: '' };
    recluster(x);
    meshes.push(x);
  });
  // the blob: an icosahedron stretched to the model's size, lit like the model
  // its size from the surface's area-weighted spread per axis (an ellipsoid's surface has sigma ~ a / sqrt 3), so
  // thin long parts (rotor blades, lines) that cover few pixels don't inflate it
  // (measured when the dot is painted: some models shape their meshes in the first pose, after this runs)
  const dim = new THREE.Vector3(1, 1, 1);
  function fitBlob() {
    if (silhouette) return;
    group.updateWorldMatrix(true, true); inv.copy(group.matrixWorld).invert();
    const mom = surfaceMoments(group, inv);
    dim.copy(size ? new THREE.Vector3(size.x, size.y, size.z) : mom.sigma.clone().multiplyScalar(2 * Math.sqrt(3) * BLOB * blob));
    dot.scale.copy(dim); dot.position.copy(mom.center);
  }
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.05 });
  // two-toned like the model: each blob vertex takes the mean color of the surfaces facing its way (a white top and
  // a red belly show as such from above and below), so the dot matches the side the camera sees
  // (0.6.7) or a crude silhouette of the model (silhouette(): a few boxes in the model's frame, <= 60 triangles):
  // its faces take the colors by facing the same way
  const dotGeo = silhouette ? silhouetteGeometry(silhouette()) : new THREE.IcosahedronGeometry(0.5, 0);
  const dirsOf = () => {
    const p = dotGeo.attributes.position, n = dotGeo.attributes.normal, out = [];
    for (let i = 0; i < p.count; i++) out.push(silhouette ? new THREE.Vector3().fromBufferAttribute(n, i).normalize() : new THREE.Vector3().fromBufferAttribute(p, i).multiply(dim).normalize());
    return out;
  };
  dotGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(dotGeo.attributes.position.count * 3).fill(0.5), 3));
  const dot = new THREE.Mesh(dotGeo, dotMat);
  dot.name = 'lod-dot'; dot.userData.dot = true; dot.visible = false;
  group.add(dot);
  const lines = []; group.traverse((o) => { if (o.isLine) lines.push(o); });
  let stage = 'low', dirty = true;
  const hidden = new Set();
  function refresh() { dirty = true; if (stage === 'dot') apply('dot'); }
  function paintDot() {
    if (!dirty) return;
    const was = stage; if (was !== 'low') setGeometry('low');
    // x DOT_SHADE: a convex blob shows more of its sunlit side than a real airframe (undersides, wing shadows)
    fitBlob();
    const dirs = dirsOf(), cols = meanColor(group, liveryU, dirs), ca = dotGeo.attributes.color;
    cols.forEach((cc, i) => ca.setXYZ(i, cc.r * DOT_SHADE, cc.g * DOT_SHADE, cc.b * DOT_SHADE)); ca.needsUpdate = true;
    dotMat.userData.mean = meanColor(group, liveryU).multiplyScalar(DOT_SHADE); dirty = false;
    if (was !== 'low') setGeometry(was);
  }
  function setGeometry(s) {
    for (const x of meshes) {
      if (x.o.geometry !== x.far) x.near = x.o.geometry;   // a model may swap or edit geometry (livery uv): follow it
      if (s === 'far' && sigOf(x.near) !== x.sig) recluster(x);
      const g = s === 'far' ? x.far : x.near;
      if (g) x.o.geometry = g;
    }
  }
  function apply(s) {
    if (s !== 'far' && s !== 'dot') s = 'low';
    // restore what the last stage hid (unless the pose hid it since)
    for (const o of hidden) o.visible = true;
    hidden.clear();
    setGeometry(s);
    if (s === 'far') for (const x of meshes) if (!x.far && x.o.visible) { x.o.visible = false; hidden.add(x.o); }
    if (s === 'dot') {
      paintDot();
      for (const x of meshes) if (x.o.visible) { x.o.visible = false; hidden.add(x.o); }
      for (const l of lines) if (l.visible) { l.visible = false; hidden.add(l); }   // (suspension lines: sub-pixel)
    }
    dot.visible = s === 'dot';
    stage = s;
    return s;
  }
  function triangles(s) {
    if (s === 'dot') return dotGeo.attributes.position.count / 3;
    let n = 0;
    for (const x of meshes) { const g = s === 'far' ? x.far : x.near; if (g) n += Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3); }
    return n;
  }
  // lights stay visible far away: glow sprites grow to at least `px` pixels (pxMeters = one pixel's size there)
  const sprites = []; group.traverse((o) => { if (o.isSprite) sprites.push({ o, s: o.scale.clone() }); });
  function glowFloor(pxMeters, px = 6) {
    for (const { o, s } of sprites) { const k = (stage === 'far' || stage === 'dot') ? Math.max(1, px * pxMeters / Math.max(s.x, 1e-6)) : 1; o.scale.set(s.x * k, s.y * k, s.z); }
  }
  return { apply, refresh, dot, glowFloor, sprites, get stage() { return stage; }, triangles, meshes, meanColor: () => { const was = stage; apply('low'); const c = meanColor(group, liveryU); apply(was); return c; } };
}

/** Effective distance for switching: the distance a 50-degree camera would need for the same screen size. */
export function screenDistance(d, camera) {
  if (camera?.isPerspectiveCamera) return d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(REF_FOV) / 2) / (camera.zoom || 1);
  return d;
}

/**
 * The stage for an effective distance, starting from `current`, with hysteresis: moving to a coarser stage needs
 * the threshold plus h/2, coming back needs it minus h/2. thresholds: [{ stage, at }] in order, first at 0.
 */
export function pickStage(eff, thresholds, current, h = HYSTERESIS) {
  let i = Math.max(0, thresholds.findIndex((t) => t.stage === current));
  while (i + 1 < thresholds.length && eff >= thresholds[i + 1].at * (1 + h / 2)) i++;
  while (i > 0 && eff < thresholds[i].at * (1 - h / 2)) i--;
  return thresholds[i].stage;
}
