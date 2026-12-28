// darner.js - Darner (working name): a generic small passenger blimp built from code with three.js, in five stages of
// detail, with a gondola you can walk around in. The envelope (52 m, about 4,100 m3) with nose battens and a mooring
// cone, four fins in a + with rudders and elevators, the gondola (windows, a door, two crew seats and six passenger
// seats, a panel, an elevator wheel, a cabin light), two ducted propellers on outriggers, a landing wheel and lights.
// The walk system (src/common/walk/walk.js) does the walking; Darner supplies the walk space and draws the people.
//
//   const blimp = buildDarner({ colors, registration, passengers: 2 });
//   scene.add(blimp.group);                                     // landing wheel on y = 0
//   blimp.update({ rpm: 0.6, rudder: 0, elevator: 0, door: 0, lights: { nav: true }, onGround: true }, dt);
//   blimp.addWalker('me'); blimp.walk('me', { forward: 1 }, dt); blimp.sit('me'); camera.matrix = blimp.eyeMatrix('me');
import * as THREE from 'three';
import { normModelLivery, hexCss } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { marksTexture } from '../needle/textures.js';
import { makeSpace, allowed, newWalker, stepWalker, sit as sitDown, stand as standUp, seatList, eyeOf, standAt, fromJSON, WALKER } from '../../common/walk/walk.js';
import { DARNER_PAINT, envelopePaintAt } from './paint.js';
import { buildDarnerLevel, DARNER_DETAIL } from './build.js';
import { ENVELOPE, GONDOLA, SEATS, TAIL_Z, envelopeVolume, walkSpaceDef } from './shape.js';
import { normDarnerState, restDarner, stepDarner, flashOn, normMode } from './state.js';

export const DARNER_LOD_DISTANCES = { medium: 110, low: 280, far: 650, dot: 1400 };   // (the blimp is 52 m long)
const TEX_W = 1024, TEX_H = 256;

/** The envelope picture: u = the way round (0 top), v = nose (top row) .. tail. */
export function drawEnvelope(g, { pattern, colors }, w = TEX_W, h = TEX_H) {
  const rgb = Object.fromEntries(['base', 'primary', 'accent'].map((k) => { const c = hexCss(colors[k]); return [k, [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))]; }));
  const img = g.createImageData(w, h);
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    const c = rgb[envelopePaintAt(pattern, (x + 0.5) / w, (y + 0.5) / h)], i = (y * w + x) * 4;
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** The dot stage's outline: the envelope as two six-sided drums and the gondola; 60 triangles. */
const darnerSilhouette = () => [
  { disc: 6.2, h: 30, at: [0, ENVELOPE.axisY, -3], rotX: Math.PI / 2 }, { disc: 3.6, h: 14, at: [0, ENVELOPE.axisY, 19], rotX: Math.PI / 2 },
  { size: [GONDOLA.halfW * 2, GONDOLA.roof - GONDOLA.belly, GONDOLA.rear - GONDOLA.front], at: [0, (GONDOLA.roof + GONDOLA.belly) / 2, (GONDOLA.front + GONDOLA.rear) / 2] },
];

/** Where a walker who boards is put: the aisle just inside the door. */
export const BOARDING_SPOT = [0, GONDOLA.floor, (GONDOLA.door.z0 + GONDOLA.door.z1) / 2];

export function buildDarner({ pattern, second, wingPattern, colors, registration, passengers = 2, pilot = true, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  const lodm = makeLod('darner', (lv) => buildDarnerLevel(DARNER_DETAIL[lv]), { levels, distances: { ...DARNER_LOD_DISTANCES, ...lodDistances }, far: { cell: 0.5, silhouette: darnerSilhouette } });
  const { lod, L, built } = lodm;

  let livery = null, own = [];
  function setLivery(l = {}) {
    livery = normModelLivery(DARNER_PAINT, l);
    const c = document.createElement('canvas'); c.width = TEX_W; c.height = TEX_H;
    drawEnvelope(c.getContext('2d'), livery);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping;
    const lum = ((livery.colors.base >> 16) & 255) * 0.3 + ((livery.colors.base >> 8) & 255) * 0.59 + (livery.colors.base & 255) * 0.11;
    const marks = livery.registration ? marksTexture(livery.registration, lum > 140 ? 0x16181c : 0xffffff, livery.colors.base) : null;
    for (const k of built) L[k].setLivery(livery, { envelopeTex: t, marksTex: marks });
    for (const x of own) x.dispose(); own = [t, marks].filter(Boolean);
    lodm.refresh();
    view.livery = { ...livery };
    return livery;
  }

  // ---- people aboard: walkers (walk.js), JSON all the way. The pilot sits in the pilot seat unless pilot: false;
  // passengers (0..6) sit in the passenger seats in order.
  let walkers = [], viewer = null, onGround = true;
  const seatsOf = (role) => SEATS.filter((s) => s.role === role);
  function seatWalker(id, seat) { return { ...newWalker(id, { position: seat.at, yaw: seat.yaw }), seat: seat.id }; }
  function crew(n, withPilot) {
    const out = withPilot ? [seatWalker('pilot', SEATS[0])] : [];
    seatsOf('passenger').slice(0, Math.max(0, Math.min(6, Math.round(n) || 0))).forEach((s, i) => out.push(seatWalker(`passenger${i + 1}`, s)));
    return out;
  }
  let showPilot = pilot !== false, people = Math.max(0, Math.min(6, Math.round(passengers) || 0));
  walkers = crew(people, showPilot);
  const space = () => makeSpace(walkSpaceDef({ door: motion.door, ground: onGround }));
  function drawPeople() { for (const k of built) L[k].setWalkers(walkers, { hide: viewer ? [viewer] : [] }); }
  const findW = (id) => walkers.find((w) => w.id === id) || null;
  const replace = (w) => { walkers = walkers.map((x) => (x.id === w.id ? w : x)); drawPeople(); return w; };

  // ---- Show systems: the walk space drawn inside the gondola (green floors where feet can go, orange solids), high only
  let overlay = null;
  function walkOverlay() {
    if (overlay || !L.high) return overlay;
    overlay = new THREE.Group(); overlay.name = 'walk-space'; L.high.group.add(overlay);
    const def = makeSpace(walkSpaceDef({ door: 1, ground: true }));
    const floorMat = new THREE.MeshBasicMaterial({ color: 0x2ee66b, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    for (const f of def.floors) {
      if (f.id === 'ground') continue;   // (the ground round the blimp: everywhere, not worth drawing)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(f.max[0] - f.min[0], f.max[1] - f.min[1]), floorMat); m.rotation.x = -Math.PI / 2;
      m.position.set((f.min[0] + f.max[0]) / 2, f.y + 0.012, (f.min[1] + f.max[1]) / 2); m.name = `walk-floor-${f.id}`; m.userData.requires = f.requires; overlay.add(m);
    }
    const lineMat = new THREE.LineBasicMaterial({ color: 0xff9a2e });
    for (const b of [...def.solids.filter((x) => !x.requires.length), ...def.doors]) {
      const size = b.max.map((v, i) => v - b.min[i]), e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), lineMat);
      e.position.set(...b.max.map((v, i) => (v + b.min[i]) / 2)); e.name = `walk-solid-${b.id}`; e.userData.door = def.doors.includes(b); overlay.add(e);
    }
    return overlay;
  }
  function showOverlay() {
    const o = visualMode === 'demo' ? walkOverlay() : overlay;
    if (!o) return;
    o.visible = visualMode === 'demo';
    const sp = space();
    for (const c of o.children) c.visible = c.userData.door ? motion.door < 0.9 : !c.userData.requires || allowed(sp, c.userData.requires);
  }

  let motion = restDarner(), time = 0, last = {}, visualMode = normMode(mode);
  const view = { model: 'darner', rpm: 0, rudder: 0, elevator: 0, door: 0, yaw: 0, mode: visualMode, level: 'high', livery: null, walkers: [], onGround: true };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normDarnerState(last);
    onGround = last.onGround !== false;
    motion = stepDarner(motion, n, dt);
    const lit = { nav: n.lights.nav, cabin: n.lights.cabin, beacon: n.lights.beacon && flashOn('beacon', time, n.blink), strobe: n.lights.strobe && flashOn('strobe', time, n.blink) };
    const p = { ...motion, lit, time, mode: visualMode };
    for (const k of built) L[k].pose(p);
    lod.rotation.y = -n.yaw * Math.PI / 180;
    showOverlay();
    Object.assign(view, {
      rpm: motion.rpm, rudder: motion.rudder, elevator: motion.elevator, door: motion.door, yaw: n.yaw, lights: { ...n.lights, blink: n.blink }, lit: { ...lit },
      mode: visualMode, level: lodm.stage(), onGround, highlights: { walkSpace: visualMode === 'demo' }, walkers: walkers.map((w) => ({ ...w, position: w.position.slice() })), pilot: showPilot,
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }

  /** A camera matrix (world) for a walker's eyes: the vehicle's transform, then the eye spot, yaw and pitch. */
  function eyeMatrix(id, out = new THREE.Matrix4()) {
    const w = findW(id); if (!w) return null;
    const e = eyeOf(w); lod.updateWorldMatrix(true, false);
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...e.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(e.pitch * Math.PI / 180, -e.yaw * Math.PI / 180, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    return out.multiplyMatrices(lod.matrixWorld, local);
  }

  setLivery({ pattern, second: second ?? wingPattern, colors, registration });
  lodm.setLevel(level);
  update({ instant: true }, 0);
  drawPeople();
  return {
    model: 'darner', wearsLiveries: false, liveryType: null,
    group: lod, lod, levels: L, builtLevels: built.slice(), groundY: 0, floorY: 0,
    get anchors() { return L[built[0]].anchors; },
    update, setLivery, view, setLevel: lodm.setLevel, lodStats: lodm.stats, setMode, setJacks() {},
    paint: DARNER_PAINT, specs: { length: ENVELOPE.length, diameter: ENVELOPE.radius * 2, volume: Math.round(envelopeVolume()), seats: SEATS.length },
    paintParts: () => paintParts(L[built[0]].group),
    get mode() { return visualMode; }, get level() { return lodm.stage(); }, get levelChoice() { return lodm.choice; }, stages: lodm.stages.slice(), lodStages: lodm,
    get livery() { return livery; },
    setRegistration: (text) => setLivery({ ...livery, registration: text }),
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (x) => setLivery({ ...livery, pattern: x }),
    setSecond: (x) => setLivery({ ...livery, second: x }),
    setWingPattern: (x) => setLivery({ ...livery, second: x }),
    bounds: { length: ENVELOPE.length, span: ENVELOPE.radius * 2 + 2.4, height: ENVELOPE.axisY + ENVELOPE.radius },
    get pilot() { return showPilot; },
    /** Hide or show the pilot in the pilot seat (a walker with id 'pilot'). */
    setPilot(on) {
      showPilot = on !== false;
      if (!showPilot) walkers = walkers.filter((w) => w.id !== 'pilot');
      else if (!findW('pilot') && !walkers.some((w) => w.seat === 'pilot')) walkers = [seatWalker('pilot', SEATS[0]), ...walkers];
      drawPeople(); update({ ...last, instant: false }, 0); return showPilot;
    },
    get seatMount() { return L[built[0]].anchors.seatMount; },
    // ---- the walk system (0.8.0)
    /** The walk space now (walk.js format): floors, solids, the door as it stands, the seats; 'ground' when parked. */
    walkSpace: space,
    /** The seats with who sits in each: [{ id, role, pose, at, yaw, standAt, occupied }]. */
    seats: () => seatList(space(), walkers),
    get walkers() { return walkers.map((w) => ({ ...w, position: w.position.slice() })); },
    /** Replace everyone aboard (JSON from a save or another player); bad entries throw. */
    setWalkers(list = []) { walkers = list.map(fromJSON); drawPeople(); return this.walkers; },
    /** A new walker standing at `position` (default: the aisle inside the door); null if that spot is taken. */
    addWalker(id, { position = BOARDING_SPOT, yaw = 270 } = {}) {
      if (findW(id)) return findW(id);
      const y = standAt(space(), position[0], position[2], position[1], walkers, id);
      if (y === null) return null;
      const w = newWalker(id, { position: [position[0], y, position[2]], yaw }); walkers = [...walkers, w]; drawPeople(); return w;
    },
    removeWalker(id) { walkers = walkers.filter((w) => w.id !== id); if (viewer === id) viewer = null; drawPeople(); },
    /** One step for a walker: input { forward, strafe, turn, look } (-1..1), dt seconds. Returns the walker. */
    walk(id, input, dt) { const w = findW(id); return w ? replace(stepWalker(space(), w, input, dt, walkers)) : null; },
    /** Sit in seatId, or the nearest free seat in reach. Returns the seat id or null. */
    sit(id, seatId = null) { const r = sitDown(space(), walkers, id, seatId); walkers = r.walkers; drawPeople(); return r.seat; },
    stand(id) { const r = standUp(space(), walkers, id); walkers = r.walkers; drawPeople(); return r.stood; },
    /** The walker whose eyes the camera uses (not drawn, so the camera isn't inside a head); null = none. */
    setViewer(id) { viewer = id || null; drawPeople(); return viewer; },
    get viewer() { return viewer; },
    eye: (id) => { const w = findW(id); return w ? eyeOf(w) : null; },
    eyeMatrix,
    walker: WALKER,
    /** Passengers seated by number (0..6), keeping other walkers. */
    setPassengers(k) {
      people = Math.max(0, Math.min(6, Math.round(k) || 0));
      walkers = [...walkers.filter((w) => !/^passenger\d+$/.test(w.id)), ...crew(people, false).filter((p) => !walkers.some((w) => w.seat === p.seat && !/^passenger\d+$/.test(w.id)))];
      drawPeople(); return people;
    },
    tailZ: TAIL_Z,
  };
}
