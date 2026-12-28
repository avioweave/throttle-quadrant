// skein.js - Skein (working name): a generic hot-air balloon built from code with three.js, in three levels of detail.
// An envelope of N vertical gores (16 by default) with load tapes, a crown with a parachute vent, turning vents and a
// skirt; cables down to a burner frame with a double burner (flames that blast on command, blue pilot lights); a
// wicker basket with a padded rim, fuel tanks, a pilot and up to three passengers (standing or seated). The envelope
// glows from inside when the burner fires. Wears the shared paint system and AvioWeave Fleet 'balloon' liveries.
//
//   const balloon = buildSkein({ pattern, second, colors, registration, gores, crew, pose, mode, level, levels })
//   scene.add(balloon.group);          // basket floor on y = 0; put it at your altitude
//   balloon.update({ burner: 1, vent: 0, turn: 0, lights: { strobe: true }, blink: true }, dt);
//   balloon.applyDesign(designFromRecord(entry, catalogUrl, { type: 'balloon', palette: 'colorful' }));
import * as THREE from 'three';
import { normModelLivery, hexCss } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { liveryUniforms, setLiveryUniforms, addLiveryShader, loadLiveryAtlas, loadLiveryDesign } from '../../common/livery-design.js';
import { marksTexture } from '../needle/textures.js';
import { SKEIN_PAINT, DEFAULT_GORES, envelopePaintAt } from './paint.js';
import { buildSkeinLevel, SKEIN_DETAIL } from './build.js';
import { TOP_Y, ENVELOPE, BURNER, BASKET, MOUTH_Y, envelopeVolume } from './shape.js';
import { normSkeinState, restSkein, stepSkein, flashOn, normMode, MAX_CREW, POSES } from './state.js';

export const SKEIN_LOD_DISTANCES = { medium: 70, low: 180, far: 420, dot: 1400 };   // (the balloon is 21 m tall)
const TEX_W = 1024, TEX_H = 512;

/** The envelope picture: u = round the envelope (gore after gore), v = crown top .. mouth. */
export function drawEnvelope(g, { pattern, second, colors }, gores = DEFAULT_GORES, w = TEX_W, h = TEX_H) {
  const css = { base: hexCss(colors.base), primary: hexCss(colors.primary), accent: hexCss(colors.accent) };
  const img = g.createImageData(w, h), rgb = Object.fromEntries(Object.entries(css).map(([k, c]) => [k, [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))]));
  for (let x = 0; x < w; x++) {
    const f = ((x + 0.5) / w) * gores, gi = Math.floor(f), gx = f - gi;
    for (let y = 0; y < h; y++) {
      const c = rgb[envelopePaintAt(pattern, gi, gx, (y + 0.5) / h, second, gores)], i = (y * w + x) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(0,0,0,0.10)';   // faint seams along the load tapes
  for (let i = 0; i <= gores; i++) g.fillRect(Math.round((i / gores) * w) - 1, 0, 2, h);
}
/** Wicker: a tan basket weave, 256 x 128. */
function wickerTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#8a6a3c'; g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 256; x += 16) {
    const o = (y / 8) % 2 ? 8 : 0;
    g.fillStyle = (x / 16 + y / 8) % 2 ? '#b08850' : '#9c7642'; g.fillRect((x + o) % 256, y + 1, 14, 6);
  }
  g.fillStyle = 'rgba(40,25,10,0.5)'; for (let x = 0; x < 256; x += 16) g.fillRect(x, 0, 2, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.anisotropy = 4;
  return t;
}

/** The dot stage's outline (0.7.0): the envelope as two six-sided drums and the basket; 60 triangles. */
const skeinSilhouette = () => [
  { disc: 7.8, h: 7.5, at: [0, MOUTH_Y + 12.3, 0] }, { disc: 4.8, h: 8.5, at: [0, MOUTH_Y + 4.5, 0] }, { size: [BASKET.w, BASKET.h, BASKET.d], at: [0, BASKET.h / 2, 0] },
];

export function buildSkein({ pattern, second, wingPattern, colors, registration, gores = DEFAULT_GORES, crew = 2, pose = 'standing', pilot = true, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  gores = Math.max(8, Math.min(32, Math.round(gores) || DEFAULT_GORES));
  const liveryU = liveryUniforms(), glow = { value: new THREE.Color(0, 0, 0) };
  const lodm = makeLod('skein', (lv) => buildSkeinLevel(SKEIN_DETAIL[lv], { gores, liveryU, glow }), { levels, distances: { ...SKEIN_LOD_DISTANCES, ...lodDistances }, liveryU, far: { cell: 0.6, silhouette: skeinSilhouette } });
  const { lod, L, built } = lodm;
  for (const k of built) for (const m of ['envelope', 'skirt', 'basket']) addLiveryShader(L[k].materials[m], liveryU);
  const light = new THREE.PointLight(0xffa04a, 0, 30, 1.6); light.position.set(0, BURNER.y + 5, 0); light.name = 'burner-glow'; lod.add(light);
  const basketTex = wickerTexture();

  let livery = null, own = [];
  function setLivery(l = {}) {
    livery = normModelLivery(SKEIN_PAINT, l);
    const c = document.createElement('canvas'); c.width = TEX_W; c.height = TEX_H;
    drawEnvelope(c.getContext('2d'), livery, gores);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping;
    const lum = ((livery.colors.base >> 16) & 255) * 0.3 + ((livery.colors.base >> 8) & 255) * 0.59 + (livery.colors.base & 255) * 0.11;
    const marks = livery.registration ? marksTexture(livery.registration, lum > 140 ? 0x16181c : 0xffffff, livery.colors.base) : null;
    for (const k of built) L[k].setLivery(livery, { envelopeTex: t, basketTex, marksTex: marks });
    for (const x of own) x.dispose(); own = [t, marks].filter(Boolean);
    lodm.refresh();   // the dot's colors
    view.livery = { ...livery };
    return livery;
  }

  // ---- Fleet 'balloon' liveries: gore (repeats once per gore, clamps crown -> skirt), crown (top projection),
  // skirt (wraps once), basket (one panel per face). The procedural paint stays underneath.
  let design = null, designAtlas = null;
  function setDesign(d = null, atlas = null) {
    if (d && !atlas) throw new Error('setDesign needs the mask atlas: await loadLiveryAtlas(design) first, or use applyDesign');
    if (d && d.type !== 'balloon') throw new Error(`Skein wears balloon liveries, not ${d.type || 'airplane'}`);
    design = d || null; designAtlas = d ? atlas : null;
    setLiveryUniforms(liveryU, design, designAtlas);
    lodm.refresh();
    for (const k of built) L[k].materials.basket.map = design ? null : basketTex;
    for (const k of built) L[k].materials.basket.needsUpdate = true;
    view.design = design ? { id: design.id, name: design.name, version: design.version, palette: design.palette, colors: { ...design.colors } } : null;
    return design;
  }
  async function applyDesign(src, options = {}) {
    const d = typeof src === 'string' ? await loadLiveryDesign(src, { type: 'balloon', ...options }) : src;
    if (d.type !== 'balloon') throw new Error(`Skein wears balloon liveries, not ${d.type || 'airplane'}`);
    return setDesign(d, await loadLiveryAtlas(d));
  }
  function setDesignColors(c, palette) {
    if (!design) return null;
    const num = (x) => (typeof x === 'number' ? x : parseInt(String(x).replace('#', ''), 16)), next = { ...design.colors };
    for (const k of ['primary', 'accent', 'base']) if (c?.[k] != null && Number.isFinite(num(c[k]))) next[k] = num(c[k]);
    return setDesign({ ...design, colors: next, palette: palette || design.palette }, designAtlas);
  }

  let motion = restSkein(), time = 0, last = {}, visualMode = normMode(mode);
  let people = Math.max(0, Math.min(MAX_CREW, Math.round(crew))), stance = POSES.includes(pose) ? pose : 'standing', showPilot = pilot !== false;
  const view = { model: 'skein', burner: 0, flame: 0, glow: 0, vent: 0, turn: 0, crew: people, pose: stance, mode: visualMode, level: 'high', livery: null, design: null };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normSkeinState(last);
    if (n.crew !== null) people = n.crew;
    if (n.pose) stance = n.pose;
    motion = stepSkein(motion, n, dt);
    const strobe = n.lights.strobe && flashOn('strobe', time, n.blink);
    const lit = { strobe, panel: n.lights.panel };
    const p = { flame: motion.flame, vent: motion.vent, turn: motion.turn, pilotLight: n.pilotLight, lit, time, crew: people, pose: stance, mode: visualMode, pilot: showPilot };
    for (const k of built) L[k].pose(p);
    lod.rotation.y = -n.yaw * Math.PI / 180;
    // the glow: the envelope lit from inside, subtle (sim); demo mode shows a little even at rest so you see it
    const g = Math.max(motion.glow, visualMode === 'demo' ? 0.15 : 0);
    glow.value.setRGB(0.55 * g, 0.32 * g, 0.12 * g);
    light.intensity = motion.glow * 60;
    Object.assign(view, {
      burner: n.burner, flame: motion.flame, glow: motion.glow, vent: motion.vent, turn: motion.turn, yaw: n.yaw, pilotLight: n.pilotLight,
      crew: people, pose: stance, lights: { ...n.lights, blink: n.blink }, lit: { ...lit }, mode: visualMode,
      highlights: { restGlow: visualMode === 'demo' }, level: lodm.stage(), pilot: showPilot,
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }

  setLivery({ pattern, second: second ?? wingPattern, colors, registration });
  lodm.setLevel(level);
  update({ instant: true }, 0);
  return {
    model: 'skein', wearsLiveries: true, liveryType: 'balloon',
    group: lod, lod, levels: L, builtLevels: built.slice(), groundY: 0, floorY: 0,
    get anchors() { return L[built[0]].anchors; },
    update, setLivery, view, setLevel: lodm.setLevel, lodStats: lodm.stats, setMode, setJacks() {},
    setDesign, applyDesign, setDesignColors, get design() { return design; }, get designAtlas() { return designAtlas; }, liveryUniforms: liveryU,
    setCrew(k) { people = Math.max(0, Math.min(MAX_CREW, Math.round(k) || 0)); update({ ...last, crew: people }, 0); return people; },
    setPose(x) { stance = POSES.includes(x) ? x : stance; update({ ...last, pose: stance }, 0); return stance; },
    paint: SKEIN_PAINT, gores, specs: { height: TOP_Y, diameter: ENVELOPE.maxR * 2, volume: Math.round(envelopeVolume()) },
    paintParts: () => paintParts(L[built[0]].group),
    get mode() { return visualMode; }, get level() { return lodm.stage(); }, get levelChoice() { return lodm.choice; }, stages: lodm.stages.slice(), lodStages: lodm,
    get pilot() { return showPilot; },
    /** Hide the pilot (and passengers stay as set): the basket, burner and its handle stay; seatMount is the pilot's spot. */
    setPilot(on) { showPilot = on !== false; update({ ...last, instant: false }, 0); return showPilot; },
    get seatMount() { return L[built[0]].anchors.seatMount; },
    get crewAnchors() { const a = L[built[0]].anchors; return { seatMount: a.seatMount, spots: a.spots }; },
    get livery() { return livery; },
    setRegistration: (text) => setLivery({ ...livery, registration: text }),
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (x) => setLivery({ ...livery, pattern: x }),
    setSecond: (x) => setLivery({ ...livery, second: x }),
    setWingPattern: (x) => setLivery({ ...livery, second: x }),
    bounds: { length: ENVELOPE.maxR * 2, span: ENVELOPE.maxR * 2, height: TOP_Y },
  };
}
