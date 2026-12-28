// shape.js - Darner's sizes, the envelope's shape and the gondola layout (walls, windows, door, seats), plus the walk
// space the gondola makes for the shared walk system (src/common/walk/walk.js). Pure math, node tested.
//
// A generic small passenger blimp (a non-rigid airship: the envelope keeps its shape from gas pressure): envelope
// 52 m long and 12.8 m across, about 4,100 m3 of helium; four tail fins in a + with a rudder and elevators; a gondola
// 7.2 m long and 2.3 m wide for a pilot, a copilot and six passengers; two ducted propellers on outriggers. Model
// frame: the landing wheel on y = 0, x right, z toward the tail, meters (the nose faces -z).

export const ENVELOPE = { length: 52, radius: 6.4, axisY: 9.6, noseZ: -21, maxAt: 0.4, tailPow: 0.85 };
export const TAIL_Z = ENVELOPE.noseZ + ENVELOPE.length;

/** The envelope's radius at a fraction t along it (0 nose .. 1 tail): an elliptic nose, a long tapering tail. */
export function radiusAt(t) {
  const { radius: R, maxAt: m, tailPow: p } = ENVELOPE;
  if (t <= 0 || t >= 1) return 0;
  if (t < m) return R * Math.sqrt(Math.max(0, 1 - ((m - t) / m) ** 2));
  return R * Math.max(0, 1 - ((t - m) / (1 - m)) ** 2) ** p;
}
export const tAtZ = (z) => (z - ENVELOPE.noseZ) / ENVELOPE.length;
export const radiusAtZ = (z) => radiusAt(tAtZ(z));
/** The envelope's volume (m3), a solid of revolution. */
export function envelopeVolume(steps = 2000) {
  let v = 0; const dz = ENVELOPE.length / steps;
  for (let i = 0; i < steps; i++) { const r = radiusAt((i + 0.5) / steps); v += Math.PI * r * r * dz; }
  return v;
}
/** The underside of the envelope (y) at z. */
export const envelopeBottom = (z) => ENVELOPE.axisY - radiusAtZ(z);

// ---- gondola: floor, walls, roof as boxes (thick walls, closed); openings for windows and the door
const T = 0.07;   // wall thickness
export const GONDOLA = {
  front: -4.2, rear: 3.0, halfW: 1.15, wall: T,
  belly: 0.7, floor: 0.85, ceiling: 2.85, roof: 2.95,   // y: bottom of the floor slab, floor top, ceiling, roof top
  sill: 1.65, head: 2.6,                                 // window bottoms and tops
  windscreen: { halfW: 0.98, y0: 1.72, y1: 2.78 },
  windows: [[-3.55, -2.55], [-2.25, -1.25], [-0.95, 0.05], [0.35, 1.3]],   // the same on both sides (z ranges)
  door: { side: 1, z0: 1.6, z1: 2.5, top: 2.72 },        // on the right, hinged at its front edge, swings out
  wheel: { z: 2.1, r: 0.3 },
};
GONDOLA.inner = GONDOLA.halfW - T;
export const ENGINE = { x: 2.35, y: 2.05, z: 0.0, duct: 0.78, tube: 0.07, ductZ: 0.75, ductLen: 0.45, prop: 0.7, blades: 5 };
export const FIN = { rootZ0: 20.5, rootZ1: 29.6, tipZ0: 25.2, tipZ1: 29.4, tipR: 7.6, hingeZ: 27.7, thick: 0.2 };
export const FIN_ANGLES = { top: 0, right: Math.PI / 2, bottom: Math.PI, left: -Math.PI / 2 };   // a + of four fins (roll angle from the top, clockwise seen from behind)

/**
 * Openings in each wall: rectangles in the wall's own (along, up) coordinates. Side walls: along = z; the front wall:
 * along = x.
 */
export function wallOpenings(side) {
  const G = GONDOLA;
  if (side === 'front') return [{ a0: -G.windscreen.halfW, a1: G.windscreen.halfW, y0: G.windscreen.y0, y1: G.windscreen.y1, kind: 'window' }];
  if (side === 'rear') return [];
  const s = side === 'right' ? 1 : -1, list = G.windows.map(([a0, a1]) => ({ a0, a1, y0: G.sill, y1: G.head, kind: 'window' }));
  if (G.door.side === s) list.push({ a0: G.door.z0, a1: G.door.z1, y0: G.floor, y1: G.door.top, kind: 'door' });
  return list;
}
/**
 * A wall split into solid boxes round its openings: [{ a0, a1, y0, y1 }] (grid cells merged along each row).
 * Covers along a0..a1 and up y0..y1.
 */
export function wallCells(openings, a0, a1, y0, y1) {
  const as = [...new Set([a0, a1, ...openings.flatMap((o) => [o.a0, o.a1])])].filter((x) => x >= a0 && x <= a1).sort((p, q) => p - q);
  const ys = [...new Set([y0, y1, ...openings.flatMap((o) => [o.y0, o.y1])])].filter((y) => y >= y0 && y <= y1).sort((p, q) => p - q);
  const cells = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    let run = null;
    for (let i = 0; i + 1 < as.length; i++) {
      const ca = (as[i] + as[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      const open = openings.some((o) => ca > o.a0 && ca < o.a1 && cy > o.y0 && cy < o.y1);
      if (open) { if (run) cells.push(run); run = null; continue; }
      if (run) run.a1 = as[i + 1]; else run = { a0: as[i], a1: as[i + 1], y0: ys[j], y1: ys[j + 1] };
    }
    if (run) cells.push(run);
  }
  return cells;
}

// ---- inside: two crew seats at the front, six passenger seats in three rows, a panel, a rear cabinet
const SEAT = { w: 0.5, d: 0.52, h: 0.45, back: 0.68 };
export { SEAT };
export const SEATS = (() => {
  const G = GONDOLA, x = G.inner - 0.06 - SEAT.w / 2;
  const out = [
    { id: 'pilot', role: 'pilot', x: -x + 0.05, z: -2.85 },
    { id: 'copilot', role: 'copilot', x: x - 0.05, z: -2.85 },
  ];
  [-1.55, -0.55, 0.45].forEach((z, i) => { out.push({ id: `p${i * 2 + 1}`, role: 'passenger', x: -x, z }); out.push({ id: `p${i * 2 + 2}`, role: 'passenger', x, z }); });
  // (stand-up spots in the aisle beside each seat, a little toward its side, so the nearest seat is the one you face;
  // the crew stand just behind their seats)
  return out.map((s) => ({ id: s.id, role: s.role, pose: 'seated', at: [s.x, G.floor + SEAT.h, s.z], yaw: 0, standAt: s.role === 'passenger' ? [Math.sign(s.x) * 0.22, s.z - 0.05] : [Math.sign(s.x) * 0.2, s.z + 0.62] }));
})();
export const PANEL = { z0: GONDOLA.front + GONDOLA.wall, z1: GONDOLA.front + 0.62, y1: GONDOLA.floor + 0.88 };
export const CABINET = { z0: 2.55, z1: GONDOLA.rear - GONDOLA.wall, y1: GONDOLA.floor + 1.0, x0: -GONDOLA.inner, x1: 0.35 };
/** A seat's solid box (the seat and its back) for the walk system and the geometry. */
export function seatBox(s) {
  const [x, , z] = s.at, G = GONDOLA;
  return { id: `seat-${s.id}`, min: [x - SEAT.w / 2, G.floor, z - SEAT.d / 2], max: [x + SEAT.w / 2, G.floor + SEAT.h + SEAT.back, z + SEAT.d / 2 + 0.08] };
}

/**
 * The walk space the gondola makes (walk.js format), doors as given. The floor inside, the doorway (through the
 * wall, only with the door open), a step under the door and the ground round the blimp (only when parked, flag
 * 'ground'); the seats, panel, cabinet, landing wheel and engine pods are solids. Walls are where the floor ends.
 */
export function walkSpaceDef({ door = 0, ground = true } = {}) {
  const G = GONDOLA, D = G.door, r = G.inner, s = D.side;
  return {
    floors: [
      { id: 'cabin', min: [-r, G.front + G.wall], max: [r, G.rear - G.wall], y: G.floor },
      { id: 'doorway', min: [s > 0 ? r - 0.01 : -G.halfW - 0.02, D.z0 + 0.02], max: [s > 0 ? G.halfW + 0.02 : -r + 0.01, D.z1 - 0.02], y: G.floor, requires: ['door:main'] },
      { id: 'step', min: [s > 0 ? G.halfW - 0.02 : -G.halfW - 0.52, D.z0 + 0.02], max: [s > 0 ? G.halfW + 0.52 : -G.halfW + 0.02, D.z1 - 0.02], y: 0.42, requires: ['door:main', 'ground'] },
      { id: 'ground', min: [-14, -24], max: [14, 34], y: 0, requires: ['ground'] },
    ],
    solids: [
      ...SEATS.map(seatBox),
      { id: 'panel', min: [-r, G.floor, PANEL.z0], max: [r, PANEL.y1, PANEL.z1] },
      { id: 'cabinet', min: [CABINET.x0, G.floor, CABINET.z0], max: [CABINET.x1, CABINET.y1, CABINET.z1] },
      // outside (only reachable on the ground): the gondola itself, the wheel, the engine pods and ducts
      // (the gondola seen from the ground: a box below the cabin floor, so people outside bump into it and people
      // inside, whose bodies start above the floor, never touch it)
      { id: 'gondola-below', min: [-G.halfW - 0.02, 0, G.front - 0.3], max: [G.halfW + 0.02, G.floor - 0.01, G.rear + 0.1], requires: ['ground'] },
      ...[-1, 1].map((k) => ({ id: k < 0 ? 'engine-left' : 'engine-right', min: [k * ENGINE.x - ENGINE.duct - 0.1, ENGINE.y - ENGINE.duct - 0.1, ENGINE.z - 0.7], max: [k * ENGINE.x + ENGINE.duct + 0.1, ENGINE.y + ENGINE.duct + 0.1, ENGINE.ductZ + ENGINE.ductLen + 0.1] })),
    ],
    doors: [{ id: 'main', min: [s > 0 ? r - 0.02 : -G.halfW - 0.04, G.floor, D.z0], max: [s > 0 ? G.halfW + 0.04 : -r + 0.02, D.top, D.z1], open: door }],
    seats: SEATS.map((x) => ({ ...x, at: x.at.slice(), standAt: x.standAt.slice() })),
    flags: { ground: !!ground },
  };
}
