// tatting.js - Tatting (working name): a weight-shift ultralight built from code with three.js, in three levels of
// detail plus the far and dot stages. One model, three variants:
//   'trike'       a one-seat three-wheel cart with a foot-steered nose wheel, a mast to the hang point, a front strut,
//                 a pusher engine and propeller, hung under a stiff triangular flexwing (9.6 m, 15.6 m^2); the pilot
//                 flies it by moving the control bar (push out = climb, pull in = dive and speed, sideways = roll)
//   'hangglider'  the same wing alone with a pilot in a zip harness: prone in flight, and launching and landing on
//                 foot (the shared foot-launch cycle, src/common/ultralight/launch.js)
//   'cart'        the trike without its wing: a small ground vehicle
// Tatting is the knotted lace made with a small shuttle (the trike shuttles along under its wing).
//
//   const t = buildTatting({ variant, pattern, second, colors, pilot, mode, level, levels, lodDistances })
//   scene.add(t.group);  t.update(state, dt);  t.setVariant('hangglider');  t.setPilot(false);  t.crewAnchors
import * as THREE from 'three';
import { noLiveryApi } from '../../common/livery-catalog.js';
import { normModelLivery, hexCss, presetLivery } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { TATTING_PAINT, sailPaintAt } from './paint.js';
import { buildTattingLevel, TATTING_DETAIL, loopAt } from './build.js';
import { WING, CART, HG, ENGINE, wingArea, noseAngle } from './shape.js';
import { normTattingState, restTatting, stepTatting, wingAngles, propBlur, flashOn, normMode, normVariant, VARIANTS, LIMITS } from './state.js';
import { stepLaunch, launchPose, gaitRate } from '../../common/ultralight/launch.js';

export const TATTING_LOD_DISTANCES = { medium: 40, low: 110, far: 260, dot: 900 };
const TEX_W = 1024, TEX_H = 512;
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/** The sail picture: u = span (left tip .. right tip), v = around the airfoil; faint batten seams on top. */
export function drawSail(g, { pattern, second, colors }) {
  const css = { base: hexCss(colors.base), primary: hexCss(colors.primary), accent: hexCss(colors.accent) };
  const cw = 4;
  for (let cx = 0; cx < TEX_W; cx += cw) {
    const s = ((cx + cw / 2) / TEX_W) * 2 - 1;
    let runKey = null, runY = 0;
    for (let y = 0; y <= TEX_H; y++) {
      let key = null;
      if (y < TEX_H) { const L = loopAt((y + 0.5) / TEX_H); key = sailPaintAt(pattern, s, L.x, L.upper, second); }
      if (key !== runKey) { if (runKey) { g.fillStyle = css[runKey]; g.fillRect(cx, runY, cw, y - runY); } runKey = key; runY = y; }
    }
  }
  g.fillStyle = 'rgba(0,0,0,0.14)';
  for (let k = -8; k <= 8; k++) { if (!k) continue; const x = Math.round((k / 9 + 1) / 2 * TEX_W); g.fillRect(x - 1, 0, 2, TEX_H / 2 * 0.92); }
}

/** The dot stage's outline: the two wing halves (swept slabs) and the cart or pilot; 36-48 triangles. */
const silhouetteOf = (variant) => () => {
  const parts = [];
  const hy = variant === 'hangglider' ? HG.hang : CART.hang.y;
  if (variant !== 'cart') for (const sd of [-1, 1]) {
    const len = Math.hypot(WING.halfSpan, WING.sweepZ), c = (WING.rootChord + WING.tipChord) / 2;
    parts.push({ size: [len, 0.12, c * 0.95], rotY: sd * Math.atan2(WING.sweepZ, WING.halfSpan), at: [sd * WING.halfSpan / 2, hy + 0.05, WING.nose + WING.sweepZ / 2 + c * 0.5] });
  }
  if (variant === 'hangglider') parts.push({ size: [0.45, 0.35, 1.7], at: [0, hy - 1.15, 0.25] });
  else parts.push({ size: [0.9, 1.1, 2.2], at: [0, 0.7, -0.3] }, { size: [0.12, 1.6, 0.12], at: [0, 1.5, 0.2] });
  return parts;
};

export function buildTatting({ variant = 'trike', pattern, second, wingPattern, colors, pilot = true, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  let kind = normVariant(variant);
  const sets = {};   // one LOD set per variant, built when first shown
  const root = new THREE.Group(); root.name = 'tatting';
  function setFor(v) {
    if (sets[v]) return sets[v];
    const lodm = makeLod(`tatting-${v}`, (lv) => buildTattingLevel(TATTING_DETAIL[lv], v), { levels, distances: { ...TATTING_LOD_DISTANCES, ...lodDistances }, far: { cell: 0.45, silhouette: silhouetteOf(v) } });
    sets[v] = lodm; lodm.lod.visible = false; root.add(lodm.lod);
    if (livery) applyPaint(lodm);
    lodm.setLevel(chosenLevel);
    return lodm;
  }
  let livery = null, own = null, chosenLevel = level;
  function applyPaint(lodm) { for (const k of lodm.built) lodm.L[k].setLivery(livery, { sailTex: own }); lodm.refresh(); }
  function setLivery(l = {}) {
    livery = normModelLivery(TATTING_PAINT, l);
    const c = document.createElement('canvas'); c.width = TEX_W; c.height = TEX_H;
    drawSail(c.getContext('2d'), livery);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
    const old = own; own = t;
    for (const s of Object.values(sets)) applyPaint(s);
    if (old) old.dispose();
    view.livery = { ...livery };
    return livery;
  }

  let motion = restTatting(), propAngle = 0, time = 0, last = {}, visualMode = normMode(mode), showPilot = pilot !== false;
  let launch = { progress: 1, direction: 0 }, gait = 0.175, landed = false;
  const view = { model: 'tatting', variant: kind, bar: { pitch: 0, roll: 0 }, steer: 0, mode: visualMode, level: 'high', livery: null };
  let cur = null;
  function show(v) {
    kind = normVariant(v);
    for (const [k, s] of Object.entries(sets)) s.lod.visible = k === kind;
    cur = setFor(kind); cur.lod.visible = true;
    return cur;
  }
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normTattingState(last);
    if (n.variant && n.variant !== kind) show(n.variant);
    if (n.onGround === undefined) n.onGround = kind !== 'hangglider';   // a trike sits on its wheels, a hang glider flies
    motion = stepTatting(motion, n, dt);
    const hg = kind === 'hangglider', trike = kind === 'trike';
    const rpm = trike ? n.rpm : 0;
    propAngle = (propAngle + rpm / 60 / 2.62 * Math.PI * 2 * dt) % (Math.PI * 2);   // a 2.62 : 1 reduction drive
    const strobe = n.lights.strobe && flashOn('strobe', time, n.blink);
    const lit = { strobe, navLeft: n.lights.nav, navRight: n.lights.nav };
    // the hang glider's foot-launch cycle (progress 0 standing .. 1 flying); the trike climbs away or settles
    const before = launch;
    launch = stepLaunch(launch.progress, n.onGround, dt, undefined, n.instant);
    if (launch.progress <= 0 && before.direction < 0) landed = true;
    if (launch.direction > 0) landed = false;
    const LP = launchPose(launch.progress, launch.direction, landed);
    if (launch.progress <= 0.12) gait = 0.175; else gait = (gait + gaitRate(LP.speed) * dt) % 1;
    const air = trike ? smooth(motion.air) : hg ? LP.airborne : 0;
    const W = wingAngles(motion, hg ? 'hangglider' : 'trike', visualMode, air);
    if (hg) { W.pitch += 8 * (1 - LP.airborne) + LIMITS.flareDeg * LP.flare; }   // carried nose-up on the ground; the landing flare
    const p = { wing: W, steer: motion.steer, climb: trike ? LIMITS.climb * smooth(motion.air) : 0, rpm, propAngle, propBlur: propBlur(rpm), lit, mode: visualMode, time, launch: { ...LP, gait }, pilot: showPilot };
    for (const k of cur.built) cur.L[k].pose(p);
    Object.assign(view, {
      variant: kind, bar: { pitch: motion.pitch, roll: motion.roll }, steer: motion.steer,
      wingPitchDeg: W.pitch, wingRollDeg: W.roll, bankDeg: W.bank, rpm, propAngle, propDisc: p.propBlur,
      lights: { ...n.lights, blink: n.blink }, lit: { ...lit }, mode: visualMode, pilot: showPilot,
      flying: +air.toFixed(4), level: cur.stage(),
      launch: hg ? { phase: LP.phase, progress: +LP.progress.toFixed(4), cycle: +LP.cycle.toFixed(4), direction: launch.direction, onGround: n.onGround, speed: +LP.speed.toFixed(3), airborne: +LP.airborne.toFixed(3), flare: +LP.flare.toFixed(3), prone: +LP.sit.toFixed(3), gait: +gait.toFixed(4) }
        : trike ? { phase: motion.air >= 1 ? 'flying' : motion.air <= 0 ? (n.onGround ? 'ground' : 'ground') : n.onGround ? 'landing' : 'climbing', progress: +motion.air.toFixed(4), cycle: +(n.onGround ? 1 - motion.air : motion.air).toFixed(4), direction: motion.air > 0 && motion.air < 1 ? (n.onGround ? -1 : 1) : 0, onGround: n.onGround, speed: 0 } : null,
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }
  function setPilot(on) { showPilot = on !== false; update({ ...last, instant: false }, 0); return showPilot; }
  function setVariant(v) { show(v); last = { ...last, variant: kind }; update({ ...last, instant: true }, 0); return kind; }

  show(kind);
  setLivery({ pattern, second: second ?? wingPattern, colors });
  update({ instant: true, variant: kind }, 0);
  const levelObj = () => cur.L[cur.built[0]];
  const api = {
    ...noLiveryApi('Tatting', 'trike'),
    model: 'tatting', group: root, get lod() { return cur.lod; }, get levels() { return cur.L; }, get builtLevels() { return cur.built.slice(); },
    get anchors() { return levelObj().anchors; }, get lamps() { return levelObj().lamps; }, groundY: 0, floorY: 0,
    update, setLivery, view, setMode, setPilot, setVariant, setJacks() {},
    setLevel(l) { chosenLevel = l; for (const s of Object.values(sets)) s.setLevel(l); return cur.stage(); },
    lodStats: () => cur.stats(),
    paint: TATTING_PAINT,
    paintParts: () => paintParts(levelObj().group),
    get mode() { return visualMode; }, get level() { return cur.stage(); }, get stages() { return cur.stages.slice(); }, get lodStages() { return cur; }, get levelChoice() { return cur.choice; },
    get livery() { return livery; }, get variant() { return kind; }, variants: VARIANTS.slice(), get pilot() { return showPilot; },
    get seatMount() { return levelObj().anchors.seatMount; },
    get crewAnchors() { const a = levelObj().anchors; return { seatMount: a.seatMount, handleLeft: a.handleLeft, handleRight: a.handleRight, footBar: a.footBar || null }; },
    setRegistration: () => livery,   // US ultralights wear no registration
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (p) => setLivery({ ...livery, pattern: p }),
    setSecond: (p) => setLivery({ ...livery, second: p }),
    setWingPattern: (p) => setLivery({ ...livery, second: p }),
    setPreset: (name) => setLivery(presetLivery(TATTING_PAINT, name, livery)),
    get bounds() { return { length: kind === 'hangglider' ? 3.2 : 3.4, span: kind === 'cart' ? 1.8 : WING.halfSpan * 2, height: (kind === 'hangglider' ? HG.hang : CART.hang.y) + 0.5, hang: kind === 'hangglider' ? HG.hang : CART.hang.y }; },
    specs: { span: WING.halfSpan * 2, area: +wingArea().toFixed(2), noseAngle: +noseAngle().toFixed(1), propDiameter: ENGINE.propR * 2 },
  };
  return api;
}
