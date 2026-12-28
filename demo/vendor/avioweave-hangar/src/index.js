// AvioWeave Hangar - AvioWeave's own 3D vehicle models for three.js games and demos. Plain ES modules, no build step;
// 'three' is a peer dependency (map it with an import map or let your bundler resolve it).
//
//   import { buildNeedle, MODELS } from '@lewismoten/avioweave-hangar';
//   const plane = buildNeedle({ registration: 'NAVIO' });
//   scene.add(plane.group);
//   plane.update({ gear: { nose: 1, left: 1, right: 1 }, lights: { nav: true } }, dt);
import { buildNeedle } from './models/needle/needle.js';
import { MODES } from './models/needle/state.js';
import { LIVERY_PATTERNS, WING_PATTERNS, LIVERY_PRESETS } from './models/needle/livery.js';
import { buildWhorl } from './models/whorl/whorl.js';
import { WHORL_PAINT } from './models/whorl/paint.js';
import { buildBobbin } from './models/bobbin/bobbin.js';
import { BOBBIN_PAINT } from './models/bobbin/paint.js';
import { buildTatting } from './models/tatting/tatting.js';
import { TATTING_PAINT } from './models/tatting/paint.js';
import { buildSkein } from './models/skein/skein.js';
import { SKEIN_PAINT } from './models/skein/paint.js';
import { buildDarner } from './models/darner/darner.js';
import { DARNER_PAINT } from './models/darner/paint.js';

import { LIVERY_SURFACES, LIVERY_ASSETS } from './common/livery-design.js';
export { LIVERY_SURFACES, LIVERY_ASSETS, ATLAS as LIVERY_ATLAS, ATLASES as LIVERY_ATLASES, atlasFor, atlasUV, sourceUV, designFromJson, loadLiveryDesign, loadLiveryAtlas, bodyIdRect, liveryPaint, addLiveryShader, liveryUniforms, setLiveryUniforms } from './common/livery-design.js';
export { liverySpot, islandOf, islandUV, addLiveryUV, NOSE_END, surfaceKeyOf, STANDARD_SURFACES, designRemap, remapLiveryUV } from './models/needle/livery-uv.js';
export {
  LIVERY_TYPES, LIVERY_PALETTE_NAMES, DEFAULT_LIVERIES_BASE, LIVERY_CHANNEL, LIVERY_SELECTION_KEY, THUMB_ASSET, surfaceMatrix, composeMatrix,
  invertMatrix, applyMatrix, isIdentity, recordVersion, recordTypes, recordBase, paletteColors, hasColorful, resolveSurface, designFromRecord,
  thumbnailUrl, filterCatalog, findDesign, catalogRecords, liveriesBase, loadLiveryCatalog, normSelection, noLiveryApi,
} from './common/livery-catalog.js';
export const VERSION = '0.8.0';
export { SCHEME_FORMAT, SCHEME_VERSION, SchemeError, parseColorText, colorHex, schemeOf, schemeToString, schemeToJson, parseScheme, applyScheme, schemeToParam, schemeFromUrl } from './common/scheme.js';
export { findPreset } from './common/paint.js';

export { NEEDLE_PAINT } from './models/needle/paint-decl.js';
import { NEEDLE_PAINT } from './models/needle/paint-decl.js';

/**
 * Every model in the hangar: id -> { name, kind, description, modes, paint, build(options) }. The shared contract
 * every model follows:
 *   build({ registration, pattern, second (Needle: wingPattern), colors, mode, level, levels, ... }) -> { group,
 *     update(state, dt), view, setMode('sim' | 'demo'), mode, setLevel(level), lodStats(), setLivery(livery),
 *     livery, groundY, bounds, ... }
 *   mode 'sim' = realistic visuals only (the default); 'demo' = extra visuals that explain what is happening.
 *   update() takes the model's own state (see its state.js); a model ignores fields it has no part for.
 *   paint: which parts take the base, stripe and accent colors, the patterns, the second pattern list and the named
 *     schemes (validated by paintProblems in src/common/paint.js). The color sets (PALETTES) are shared by all.
 */
export const MODELS = {
  needle: {
    name: 'Needle',
    kind: 'airplane',
    aircraftType: 'airplane',   // the AvioWeave Liveries type (catalog types.airplane)
    modes: MODES,
    description: 'A generic low-wing single-engine trainer with retractable tricycle landing gear.',
    paint: NEEDLE_PAINT,
    build: buildNeedle,
  },
  whorl: {
    name: 'Whorl',
    kind: 'helicopter',
    aircraftType: 'helicopter',   // the AvioWeave Liveries type (catalog types.helicopter)
    modes: MODES,
    description: 'A generic light single-engine helicopter: three-blade main rotor, tail rotor, skids, hinged and sliding doors, a steerable searchlight.',
    paint: WHORL_PAINT,
    build: buildWhorl,
  },
  bobbin: {
    name: 'Bobbin',
    kind: 'paraglider',
    aircraftType: 'paraglider',   // the AvioWeave Liveries type (catalog types.paraglider)
    modes: MODES,
    description: 'A generic paraglider: an arched ram-air canopy with open cells, cascading lines, a pilot in a pod harness and an optional paramotor with a round cage.',
    paint: BOBBIN_PAINT,
    build: buildBobbin,
  },
  tatting: {
    name: 'Tatting',
    kind: 'trike',
    aircraftType: null,   // no AvioWeave Liveries type for weight-shift wings yet
    modes: MODES,
    variants: ['trike', 'hangglider', 'cart'],
    description: 'A generic weight-shift ultralight: a one-seat three-wheel trike with a pusher engine under a stiff triangular flexwing; also the same wing as a hang glider with a prone pilot, or the cart alone.',
    paint: TATTING_PAINT,
    build: buildTatting,
  },
  skein: {
    name: 'Skein',
    kind: 'balloon',
    aircraftType: 'balloon',   // the AvioWeave Liveries type (catalog types.balloon)
    modes: MODES,
    description: 'A generic hot-air balloon of about 2,550 m3: sixteen gores with load tapes, a parachute vent and turning vents, a double burner with flames and pilot lights, a wicker basket with a pilot and up to three passengers.',
    paint: SKEIN_PAINT,
    build: buildSkein,
  },
  darner: {
    name: 'Darner',
    kind: 'blimp',
    aircraftType: null,   // (0.8.0) AvioWeave Fleet blimp liveries are not mapped onto Darner yet
    modes: MODES,
    walkable: true,       // the gondola has a walk space (walkSpace(), walkers, sit / stand, eyeMatrix)
    description: 'A generic small passenger blimp: a 52 m envelope of about 4,100 m3, four fins with rudders and elevators, two ducted propellers and a gondola for a pilot, a copilot and six passengers that you can walk around in.',
    paint: DARNER_PAINT,
    build: buildDarner,
  },
};

/**
 * The aircraft type of AvioWeave Liveries each model wears (MODELS[id].paint.livery.type), or null. Whorl
 * (helicopter) and Bobbin (paraglider) don't have livery UV islands yet: Fleet helicopter and paraglider designs
 * need new UV work on those models (Bobbin's canopy has 48 cells, Fleet's strips 32).
 */
export const liveryTypeOf = (id) => MODELS[id]?.paint?.livery?.type || null;
/** The first model that wears a livery type ('airplane' -> 'needle'), or null. */
export const modelForLiveryType = (type) => Object.keys(MODELS).find((id) => liveryTypeOf(id) === type) || null;

/** Build a model by id (see MODELS). */
export function buildModel(id, options) {
  const m = Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
  if (!m) throw new Error(`No model named "${id}" in the hangar (try: ${Object.keys(MODELS).join(', ')})`);
  return m.build(options);
}

export { buildNeedle, buildWhorl, buildBobbin, buildTatting, buildSkein, buildDarner };
/** The name the device demos used before the hangar existed; same function as buildNeedle. */
export const buildRetractablePlane = buildNeedle;

export {
  LIVERY_PATTERNS, LIVERY_PALETTES, DEFAULT_LIVERY, DEFAULT_REGISTRATION, PAINT_W, PAINT_H, normLivery, partColors,
  marksColor, luminance, contrast, parseColor, hexCss, cleanRegistration, isMadeUpRegistration, isRealRegistration, isValidRegistration, normRegistration, patternBands,
  paintAt, drawPaint, LIVERY_PRESETS, WING_PATTERNS, SURFACE_W, SURFACE_H, SURFACE_REGIONS, drawSurfacePaint,
} from './models/needle/livery.js';
export {
  normState, stepMotion, restMotion, flashOn, LIMITS, RATES, LIGHT_NAMES, MODES, normMode, DEMO_SWING, surfaceAngles, FLASH,
  flashesPerMinute, BOOT_CYCLE, bootInflation,
} from './models/needle/state.js';
export { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw } from './models/needle/lod.js';
export { STAGES as LOD_STAGES, pickStage, screenDistance } from './common/lod-stages.js';   // (0.6.6)
export {
  PAINT_ROLES, ROLE_KEY, roleColor, PALETTES, normColors, paintProblems, normModelLivery, stepList, SIDE_PATTERNS, sideBands, sidePaintAt,
  drawSidePaint,
} from './common/paint.js';
export { WHORL_PAINT, WHORL_PATTERNS, WHORL_PRESETS, TIP_PATTERNS, TIP_COLORS } from './models/whorl/paint.js';
export {
  ROTOR, SEARCHLIGHT, normWhorlState, restWhorl, stepWhorl, rotorRpm, coning, discTilt, searchlightAngles, rotorBlur,
} from './models/whorl/state.js';
export { BOBBIN_PAINT, BOBBIN_PRESETS, CANOPY_PATTERNS, UNDERSIDE_PATTERNS, CELLS, canopyPaintAt } from './models/bobbin/paint.js';
export { normBobbinState, restBobbin, stepBobbin, attitude, brakeDrop, propBlur, LIMITS as BOBBIN_LIMITS } from './models/bobbin/state.js';
export { drawCanopy, BOBBIN_LOD_DISTANCES } from './models/bobbin/bobbin.js';
export { PHASES, launchPhase, launchPose, LAUNCH } from './common/ultralight/launch.js';
export { TATTING_PAINT, TATTING_PRESETS, SAIL_PATTERNS, sailPaintAt } from './models/tatting/paint.js';
export { normTattingState, restTatting, stepTatting, wingAngles, VARIANTS as TATTING_VARIANTS, LIMITS as TATTING_LIMITS } from './models/tatting/state.js';
export { drawSail, TATTING_LOD_DISTANCES } from './models/tatting/tatting.js';
export { WING as TATTING_WING, wingArea, noseAngle } from './models/tatting/shape.js';
export { SKEIN_PAINT, SKEIN_PRESETS, ENVELOPE_PATTERNS, CROWN_PATTERNS, envelopePaintAt } from './models/skein/paint.js';
export { normSkeinState, restSkein, stepSkein, stepFlight, restFlight, sightseeing, flightPhase, FLIGHT as SKEIN_FLIGHT } from './models/skein/state.js';
export { drawEnvelope, SKEIN_LOD_DISTANCES } from './models/skein/skein.js';
export { ENVELOPE, BASKET, envelopeVolume } from './models/skein/shape.js';   // foot takeoff and landing (0.6.8)
export { DARNER_PAINT, DARNER_PRESETS, ENVELOPE_PATTERNS as DARNER_PATTERNS, FIN_PATTERNS, envelopePaintAt as darnerPaintAt } from './models/darner/paint.js';
export { normDarnerState, restDarner, stepDarner, stepFlight as stepBlimpFlight, restFlight as restBlimpFlight, cruise, flightPhase as blimpPhase, FLIGHT as DARNER_FLIGHT, LIMITS as DARNER_LIMITS } from './models/darner/state.js';
export { drawEnvelope as drawBlimpEnvelope, DARNER_LOD_DISTANCES, BOARDING_SPOT } from './models/darner/darner.js';
export { ENVELOPE as DARNER_ENVELOPE, GONDOLA, SEATS as DARNER_SEATS, walkSpaceDef as darnerWalkSpace, envelopeVolume as blimpVolume } from './models/darner/shape.js';
// the walk system any walkable model shares (0.8.0)
export { WALKER, OPEN_ENOUGH, makeSpace, setDoor, setFlag, allowed, floorAt, standAt, newWalker, stepWalker, seatList, sit, stand, eyeOf, fromJSON as walkerFromJSON } from './common/walk/walk.js';
