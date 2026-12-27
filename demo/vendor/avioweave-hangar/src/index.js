// AvioWeave Hangar - AvioWeave's own 3D vehicle models for three.js games and demos. Plain ES modules, no build step;
// 'three' is a peer dependency (map it with an import map or let your bundler resolve it).
//
//   import { buildNeedle, MODELS } from '@lewismoten/avioweave-hangar';
//   const plane = buildNeedle({ registration: 'NAVIO' });
//   scene.add(plane.group);
//   plane.update({ gear: { nose: 1, left: 1, right: 1 }, lights: { nav: true } }, dt);
import { buildNeedle } from './models/needle/needle.js';

export const VERSION = '0.1.0';

/** Every model in the hangar: id -> { name, kind, description, build(options) }. More vehicle types may come later. */
export const MODELS = {
  needle: {
    name: 'Needle',
    kind: 'airplane',
    description: 'A generic low-wing single-engine trainer with retractable tricycle landing gear.',
    build: buildNeedle,
  },
};

/** Build a model by id (see MODELS). */
export function buildModel(id, options) {
  const m = Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
  if (!m) throw new Error(`No model named "${id}" in the hangar (try: ${Object.keys(MODELS).join(', ')})`);
  return m.build(options);
}

export { buildNeedle };
/** The name the device demos used before the hangar existed; same function as buildNeedle. */
export const buildRetractablePlane = buildNeedle;

export {
  LIVERY_PATTERNS, LIVERY_PALETTES, DEFAULT_LIVERY, DEFAULT_REGISTRATION, PAINT_W, PAINT_H, normLivery, partColors,
  marksColor, luminance, parseColor, hexCss, cleanRegistration, isMadeUpRegistration, normRegistration, patternBands,
  paintAt, drawPaint,
} from './models/needle/livery.js';
export { normState, stepMotion, restMotion, flashOn, LIMITS, RATES, LIGHT_NAMES } from './models/needle/state.js';
export { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw } from './models/needle/lod.js';
