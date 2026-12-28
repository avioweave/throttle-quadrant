// lod-model.js - the level-of-detail plumbing every hangar model shares: put the built levels into one LOD object,
// add the far and dot stages on the low level (lod-stages.js, 0.6.6), switch by screen size with hysteresis, pick a
// stage ('high' | 'medium' | 'low' | 'far' | 'dot' | 'auto') and count what each one draws.
import * as THREE from 'three';
import { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw } from '../models/needle/lod.js';
import { STAGES, prepareStages, screenDistance, pickStage, HYSTERESIS } from './lod-stages.js';

export { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw, STAGES };

/** A THREE.LOD that switches the five stages by screen size, with hysteresis (the renderer calls update(camera)). */
class StagedLOD extends THREE.LOD {
  constructor() { super(); this.stageCtl = null; }
  update(camera) { this.stageCtl?.auto(camera); }
}

/**
 * build(levelName) -> a level ({ group, ... }) for each wanted built level (high, medium, low). The far and dot
 * stages come with the low level. Returns { lod, L, built, stages, setLevel, current, stage, stats, choice, refresh }.
 * options: { levels, distances: { medium, low, far, dot }, hysteresis, far: { cell, size }, liveryU }
 */
export function makeLod(name, build, { levels = STAGES, distances = {}, hysteresis = HYSTERESIS, far = {}, liveryU = null } = {}) {
  const want = levels.map((l) => levelName(l));
  const built = LOD_LEVELS.filter((l) => want.includes(l) || (l === 'low' && (want.includes('far') || want.includes('dot'))));
  if (!built.length) built.push('high');
  const stages = [...built, ...(built.includes('low') ? ['far', 'dot'] : [])];
  const dist = { ...DEFAULT_LOD_DISTANCES, ...distances };
  const lod = new StagedLOD(); lod.name = name;
  const L = {};
  for (const lv of built) { L[lv] = build(lv); lod.addLevel(L[lv].group, built[0] === lv ? 0 : dist[lv]); }
  const st = built.includes('low') ? prepareStages(L.low, { ...far, liveryU }) : null;
  const thresholds = stages.map((s, i) => ({ stage: s, at: i === 0 ? 0 : dist[s] }));
  let chosen = 'auto', stage = stages[0];
  const levelOf = (s) => (s === 'far' || s === 'dot' ? 'low' : s);
  function show(s) {
    stage = s;
    for (const lv of built) L[lv].group.visible = lv === levelOf(s);
    lod._currentLevel = built.indexOf(levelOf(s));
    if (st) st.apply(s);
  }
  const ctl = {
    auto(camera) {
      const wp = new THREE.Vector3().setFromMatrixPosition(lod.matrixWorld), cp = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), d = wp.distanceTo(cp);
      if (chosen !== 'auto') { if (stage === 'far' || stage === 'dot') st.apply(stage); }   // re-hide what a pose showed
      else {
        const next = pickStage(screenDistance(d, camera), thresholds, stage, hysteresis);
        if (next !== stage || next === 'far' || next === 'dot') show(next);
      }
      // one pixel's size at the model (a 1000-pixel-tall view): lights keep a few pixels on the far stages
      if (st && camera.isPerspectiveCamera) st.glowFloor(2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (camera.zoom || 1) / 1000);
    },
  };
  lod.stageCtl = ctl;
  const out = {
    lod, L, built, stages, dist, stagesCtl: st, thresholds,
    get choice() { return chosen; },
    setLevel(x) {
      chosen = levelName(x);
      if (chosen !== 'auto' && !stages.includes(chosen)) chosen = built[0];
      lod.autoUpdate = true;   // update(camera) runs every frame: it switches in auto and keeps far / dot applied when fixed
      show(chosen === 'auto' ? stage : chosen);
      return chosen;
    },
    current: () => levelOf(stage),
    stage: () => stage,
    /** Paint changed: the dot's mean color is measured again (at once if the dot is showing). */
    refresh: () => st?.refresh(),
    /** Pick the stage for a camera now (what the renderer does each frame in auto). */
    updateFor: (camera) => ctl.auto(camera),
    stats: () => Object.fromEntries(stages.map((k) => {
      const was = stage; show(k); const c = countDraw(L[levelOf(k)].group); show(was);
      return [k, { ...c, distance: k === stages[0] ? 0 : dist[k] }];
    })),
  };
  return out;
}

/** Which meshes of a level take which paint role (materials tagged userData.role): { base: [names], ... }. */
export function paintParts(root) {
  const out = { base: new Set(), stripe: new Set(), accent: new Set() };
  root.traverse((o) => { const r = o.isMesh && o.material?.userData?.role; if (r && out[r]) out[r].add(o.name || '(unnamed)'); });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}
