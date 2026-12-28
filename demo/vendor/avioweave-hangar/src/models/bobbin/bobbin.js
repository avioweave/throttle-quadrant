// bobbin.js - Bobbin (working name): a generic paraglider built from code with three.js, in three levels of detail. An
// arched ram-air canopy with 48 cells and open cell mouths, suspension lines cascading down to four risers, a pilot
// seated in a pod harness with hands on the brakes, a speed bar, and an optional paramotor (back-mounted engine,
// propeller and round cage). Wears the shared paint system (src/common/paint.js; declaration in paint.js).
//
//   const glider = buildBobbin({ pattern, second, colors, paramotor, mode, level, levels, lodDistances })
//   scene.add(glider.group);            // a THREE.LOD; flying toward -Z, up +Y, right +X, meters, floor y = 0
//   glider.update(state, dt);           // every frame; state is described in state.js
//   glider.setMode('sim' | 'demo');     // realistic only (default), or with teaching highlights
//   glider.setParamotor(true | false);  glider.setLevel(...);  glider.lodStats();  glider.paintParts()
import * as THREE from 'three';
import { noLiveryApi } from '../../common/livery-catalog.js';
import { normModelLivery, hexCss, presetLivery } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { BOBBIN_PAINT, CELLS, canopyPaintAt } from './paint.js';
import { buildBobbinLevel, BOBBIN_DETAIL } from './build.js';
import { MOUTH, ARC, HANG } from './shape.js';
import { normBobbinState, restBobbin, stepBobbin, attitude, brakeDrop, propBlur, flashOn, normMode } from './state.js';
import { stepLaunch, launchPose, gaitRate } from '../../common/ultralight/launch.js';

export const BOBBIN_LOD_DISTANCES = { medium: 40, low: 110, far: 260, dot: 900 };
const TEX_W = 1024, TEX_H = 512;

/** The canopy picture: u = span (left tip .. right tip), v = around the airfoil (upper trailing edge .. leading edge ..
 * lower trailing edge), every cell painted by the pattern, dark cell mouths at the front of the lower surface. */
export function drawCanopy(g, { pattern, second, colors }) {
  const css = { base: hexCss(colors.base), primary: hexCss(colors.primary), accent: hexCss(colors.accent), mouth: '#14161a' };
  const cw = TEX_W / CELLS;
  for (let i = 0; i < CELLS; i++) {
    let runKey = null, runY = 0;
    const flush = (y) => { if (runKey) { g.fillStyle = css[runKey]; g.fillRect(Math.floor(i * cw), runY, Math.ceil(cw) + 1, y - runY); } };
    for (let y = 0; y <= TEX_H; y++) {
      let key = null;
      if (y < TEX_H) {
        const v = (y + 0.5) / TEX_H, upper = v < 0.5, x = upper ? (1 + Math.cos(Math.PI * 2 * v)) / 2 : (1 - Math.cos(Math.PI * (2 * v - 1))) / 2;
        key = !upper && x < MOUTH ? 'mouth' : canopyPaintAt(pattern, i, x, upper, second);
      }
      if (key !== runKey) { flush(y); runKey = key; runY = y; }
    }
  }
  // the ribs show as faint seams between the cells, and between the cell mouths a strip of cloth
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i <= CELLS; i++) g.fillRect(Math.round(i * cw) - 1, 0, 2, TEX_H);
  const mouthEnd = Math.round(TEX_H * (0.5 + Math.acos(1 - 2 * MOUTH) / Math.PI / 2));
  g.fillStyle = css.base;
  for (let i = 0; i <= CELLS; i++) g.fillRect(Math.round(i * cw) - 2, TEX_H / 2, 4, mouthEnd - TEX_H / 2);
}

// (Bobbin's dot stays the two-tone blob: a box outline of the arc wing measured further from the low level's look)
export function buildBobbin({ pattern, second, wingPattern, colors, paramotor = true, pilot = true, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  const lodm = makeLod('bobbin', (lv) => buildBobbinLevel(BOBBIN_DETAIL[lv]), { levels, distances: { ...BOBBIN_LOD_DISTANCES, ...lodDistances }, far: { cell: 0.36 } });   // (0.6.8: the paramotor's parts; 36 cm is still about a pixel at 260 m)
  const { lod, L, built } = lodm;
  const main = L[built[0]];

  let livery = null, own = null;
  function setLivery(l = {}) {
    livery = normModelLivery(BOBBIN_PAINT, l);
    const c = document.createElement('canvas'); c.width = TEX_W; c.height = TEX_H;
    drawCanopy(c.getContext('2d'), livery);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
    for (const k of built) L[k].setLivery(livery, { canopyTex: t });
    lodm.refresh();   // the dot's mean color (0.6.6)
    if (own) own.dispose(); own = t;
    view.livery = { ...livery };
    return livery;
  }

  let motion = restBobbin(), propAngle = 0, time = 0, last = {}, visualMode = normMode(mode), fitted = !!paramotor;
  let launch = { progress: 1, direction: 0 }, gait = 0.175, landed = false;   // flying; gait phase starts with one foot mid-stance
  let showPilot = pilot !== false;
  const view = { model: 'bobbin', brakes: { left: 0, right: 0 }, speedbar: 0, mode: visualMode, level: 'high', livery: null };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normBobbinState({ paramotor: fitted, ...last });
    fitted = n.paramotor;
    motion = stepBobbin(motion, n, dt);
    const rpm = fitted ? n.rpm : 0;
    propAngle = (propAngle + rpm / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    const strobe = n.lights.strobe && flashOn('strobe', time, n.blink);
    const lit = { navLeft: n.lights.nav, navRight: n.lights.nav, strobe };
    const att = attitude(motion, visualMode), real = attitude(motion, 'sim'), blur = propBlur(rpm);
    // the foot-launch cycle (src/common/ultralight/launch.js): progress 0 standing .. 1 flying
    const before = launch;
    launch = stepLaunch(launch.progress, n.onGround, dt, undefined, n.instant);
    if (launch.progress <= 0 && before.direction < 0) landed = true;   // a landing reached the ground (instant: 'ground')
    if (launch.direction > 0) landed = false;
    const LP = launchPose(launch.progress, launch.direction, landed);
    if (launch.progress <= 0.12) gait = 0.175;   // standing: feet square, ready to step off
    else gait = (gait + gaitRate(LP.speed) * dt) % 1;
    const p = { motion, attitude: att, paramotor: fitted, rpm, propAngle, propBlur: blur, lit, mode: visualMode, time, launch: { ...LP, gait }, pilot: showPilot };
    for (const k of built) L[k].pose(p);
    Object.assign(view, {
      brakes: { left: motion.left, right: motion.right }, speedbar: motion.speedbar,
      bankDeg: real.bank, pitchDeg: real.pitch, shownBankDeg: att.bank, shownPitchDeg: att.pitch,
      trailingEdgeDrop: { left: brakeDrop(motion, -0.8), right: brakeDrop(motion, 0.8) },
      rpm, propAngle, propDisc: blur, paramotor: fitted,
      lights: { ...n.lights, blink: n.blink }, lit: { ...lit }, mode: visualMode,
      highlights: { lineColors: visualMode === 'demo', propArc: visualMode === 'demo' && fitted && rpm > 0 },
      level: lodm.stage(),
      // the launch for apps and games: phase, progress, and the root motion to move the model by (m/s forward)
      pilot: showPilot,
      launch: { phase: LP.phase, progress: +LP.progress.toFixed(4), cycle: +LP.cycle.toFixed(4), direction: launch.direction, onGround: n.onGround, speed: +LP.speed.toFixed(3), airborne: +LP.airborne.toFixed(3), flare: +LP.flare.toFixed(3), sit: +LP.sit.toFixed(3), gait: +gait.toFixed(4) },
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }
  function setParamotor(on) { fitted = !!on; update({ ...last, paramotor: fitted }, 0); return fitted; }
  /** Show or hide the pilot (0.6.8). Hidden, the harness, lines, risers, brake handles and speed bar stay in their
   * rest places, and seatMount / handleLeft / handleRight / footBar say where to put your own character. */
  function setPilot(on) { showPilot = on !== false; update({ ...last, instant: false }, 0); return showPilot; }

  setLivery({ pattern, second: second ?? wingPattern, colors });
  lodm.setLevel(level);
  update({ instant: true }, 0);
  return {
    ...noLiveryApi('Bobbin', 'paraglider'),   // Fleet paraglider designs need UV islands on Bobbin first
    model: 'bobbin', group: lod, lod, levels: L, builtLevels: built.slice(), anchors: main.anchors, lamps: main.lamps, groundY: main.groundY, floorY: 0,
    update, setLivery, view, setLevel: lodm.setLevel, lodStats: lodm.stats, setMode, setParamotor, setPilot, setJacks() {},
    get pilot() { return showPilot; },
    /** Where a character goes (0.6.8): the seat's hip point (seatMount: origin between the hips, +y up the reclined
     * back, -z forward), the brake handles and the speed bar's middle. Object3Ds that move with the glider; read their
     * world positions with getWorldPosition after update(). */
    get seatMount() { return main.anchors.seatMount; },
    get crewAnchors() { const a = main.anchors; return { seatMount: a.seatMount, handleLeft: a.handleLeft, handleRight: a.handleRight, footBar: a.footBar }; },
    paint: BOBBIN_PAINT,
    paintParts: () => paintParts(L[built[0]].group),
    get mode() { return visualMode; }, get level() { return lodm.stage(); }, stages: lodm.stages.slice(), lodStages: lodm, get levelChoice() { return lodm.choice; },
    get livery() { return livery; }, get paramotor() { return fitted; },
    setRegistration: () => livery,   // a paraglider wears no tail number
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (p) => setLivery({ ...livery, pattern: p }),
    setSecond: (p) => setLivery({ ...livery, second: p }),
    setWingPattern: (p) => setLivery({ ...livery, second: p }),
    /** A named scheme by name, e.g. setPreset('Charcoal & Gold'): pattern, second pattern and colors. */
    setPreset: (name) => setLivery(presetLivery(BOBBIN_PAINT, name, livery)),
    bounds: { length: 3.2, span: ARC.A * 2 * Math.sin(ARC.theta), height: ARC.y0 + ARC.B + 0.5, hang: HANG.y },
  };
}
