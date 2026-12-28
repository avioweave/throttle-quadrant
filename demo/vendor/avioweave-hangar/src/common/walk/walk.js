// walk.js (0.8.0) - a small first-person walk system any model with a walkable inside can share: floors, box
// collision, doors, seats and several walkers. Pure data and math (no three.js, no page), node tested. Everything is
// plain JSON, so a game can save a walker, send it over a network later (multiplayer is planned, not built) or
// rebuild it with fromJSON.
//
// Coordinates are the vehicle's own frame in meters (x right, y up, z toward the back; yaw 0 faces -z, the nose).
//
//   space = {
//     floors: [{ id, min: [x, z], max: [x, z], y, requires?: ['door:main', 'ground'] }],   // where feet can go
//     solids: [{ id, min: [x, y, z], max: [x, y, z], requires? }],                          // boxes you bump into
//     doors:  [{ id, min: [x, y, z], max: [x, y, z], open: 0..1 }],   // solid while less than OPEN_ENOUGH open
//     seats:  [{ id, role: 'pilot' | 'copilot' | 'passenger', pose: 'seated', at: [x, y, z], yaw, standAt: [x, z] }],
//     flags:  { ground: true, ... },                                  // what `requires` can ask for besides doors
//   }
//   walker = { id, position: [x, y, z], yaw, pitch, seat: null | seatId }   (seat set = seated)
//
//   let me = newWalker('me', { position: [0, 0.85, 1], yaw: 0 });
//   me = stepWalker(space, me, { forward: 1, turn: 0, strafe: 0 }, dt, others);   // walls, seats and people stop you
//   ({ walkers } = sit(space, walkers, 'me'));                                     // the nearest free seat
//   const eye = eyeOf(me);                                                         // where a first-person camera goes

export const WALKER = { radius: 0.22, height: 1.75, eye: 1.62, seatedEye: 1.18, speed: 1.4, turnRate: 110, lookRate: 70, step: 0.45, reach: 1.3 };
export const OPEN_ENOUGH = 0.9;   // a door at least this open lets you through
export const ROLES = ['pilot', 'copilot', 'passenger'];

const num = (x, d = 0) => (Number.isFinite(x) ? x : d);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const v3 = (a, d = [0, 0, 0]) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? [a[0], a[1], a[2]] : d.slice());
const v2 = (a, d = [0, 0]) => (Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) ? [a[0], a[1]] : d.slice());

/** A clean copy of a space (bad entries dropped, numbers checked). Plain data in, plain data out. */
export function makeSpace(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const list = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object') : []);
  const req = (r) => (Array.isArray(r) ? r.filter((x) => typeof x === 'string') : []);
  return {
    floors: list(s.floors).map((f, i) => ({ id: String(f.id ?? `floor${i}`), min: v2(f.min), max: v2(f.max), y: num(f.y), requires: req(f.requires) })),
    solids: list(s.solids).map((b, i) => ({ id: String(b.id ?? `solid${i}`), min: v3(b.min), max: v3(b.max), requires: req(b.requires) })),
    doors: list(s.doors).map((d, i) => ({ id: String(d.id ?? `door${i}`), min: v3(d.min), max: v3(d.max), open: clamp(num(d.open), 0, 1) })),
    seats: list(s.seats).map((c, i) => ({ id: String(c.id ?? `seat${i}`), role: ROLES.includes(c.role) ? c.role : 'passenger', pose: c.pose === 'standing' ? 'standing' : 'seated', at: v3(c.at), yaw: num(c.yaw), standAt: v2(c.standAt, [num(c.at?.[0]), num(c.at?.[2])]) })),
    flags: s.flags && typeof s.flags === 'object' ? Object.fromEntries(Object.entries(s.flags).map(([k, v]) => [k, !!v])) : {},
  };
}

/** The space with one door set (0 shut .. 1 open); a new object. */
export function setDoor(space, id, open) {
  return { ...space, doors: space.doors.map((d) => (d.id === id ? { ...d, open: clamp(num(open), 0, 1) } : d)) };
}
/** The space with a flag set (e.g. 'ground': the vehicle is parked, so the ground outside the door is walkable). */
export function setFlag(space, name, on) { return { ...space, flags: { ...space.flags, [name]: !!on } }; }

/** Is a requirement list met? 'door:<id>' = that door open enough; anything else = a flag. */
export function allowed(space, requires = []) {
  return requires.every((r) => {
    if (r.startsWith('door:')) { const d = space.doors.find((x) => x.id === r.slice(5)); return !!d && d.open >= OPEN_ENOUGH; }
    return !!space.flags[r];
  });
}
const inRect = (f, x, z) => x >= f.min[0] - 1e-9 && x <= f.max[0] + 1e-9 && z >= f.min[1] - 1e-9 && z <= f.max[1] + 1e-9;

/** The highest open floor under (x, z) no higher than `fromY + step` (stairs up), or null. */
export function floorAt(space, x, z, fromY = Infinity, step = WALKER.step) {
  let best = null;
  for (const f of space.floors) {
    if (!inRect(f, x, z) || !allowed(space, f.requires) || f.y > fromY + step + 1e-9) continue;
    if (!best || f.y > best.y) best = f;
  }
  return best;
}

/** Does a circle (x, z, r) between heights y0..y1 overlap a box? */
function hitsBox(b, x, z, r, y0, y1) {
  if (b.max[1] <= y0 + 1e-6 || b.min[1] >= y1 - 1e-6) return false;
  const cx = clamp(x, b.min[0], b.max[0]), cz = clamp(z, b.min[2], b.max[2]);
  return (cx - x) ** 2 + (cz - z) ** 2 < r * r - 1e-9;
}

/**
 * Can a standing walker be at (x, z) coming from height fromY? Feet must be on open floor at the center and at four
 * points round the edge (no hanging over a gap or through a wall line), the body must miss every solid, every door
 * that is not open enough and every other walker. Returns the floor's y, or null if blocked.
 */
export function standAt(space, x, z, fromY, others = [], selfId = null, W = WALKER) {
  const f = floorAt(space, x, z, fromY, W.step);
  if (!f) return null;
  const r = W.radius;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    const g = floorAt(space, x + dx, z + dz, fromY, W.step);
    if (!g || Math.abs(g.y - f.y) > W.step) return null;
  }
  const y0 = f.y + W.step, y1 = f.y + W.height;
  for (const b of space.solids) if (allowed(space, b.requires) && hitsBox(b, x, z, r, y0, y1)) return null;
  for (const d of space.doors) if (d.open < OPEN_ENOUGH && hitsBox(d, x, z, r, y0, y1)) return null;
  for (const o of others) {
    if (!o || o.id === selfId || o.seat) continue;   // (seated people sit in their seat, which is a solid already)
    if (Math.abs(o.position[1] - f.y) > W.height) continue;
    if ((o.position[0] - x) ** 2 + (o.position[2] - z) ** 2 < (2 * r) ** 2 - 1e-9) return null;
  }
  return f.y;
}

/** A new walker (standing). */
export function newWalker(id, { position = [0, 0, 0], yaw = 0, pitch = 0 } = {}) {
  return { id: String(id), position: v3(position), yaw: num(yaw), pitch: clamp(num(pitch), -80, 80), seat: null };
}

/**
 * One step of walking. input = { forward -1..1, strafe -1..1 (right +), turn -1..1 (right +), look -1..1 (up +) }.
 * Seated walkers only turn their head. Moves that would hit something slide along it (x and z tried apart).
 * Returns a new walker; the old one is untouched.
 */
export function stepWalker(space, w, input = {}, dt = 0, others = [], W = WALKER) {
  dt = Math.max(0, num(dt));
  const forward = clamp(num(input.forward), -1, 1), strafe = clamp(num(input.strafe), -1, 1), turn = clamp(num(input.turn), -1, 1), look = clamp(num(input.look), -1, 1);
  const n = { ...w, position: w.position.slice() };
  n.yaw = (((n.yaw + turn * W.turnRate * dt) % 360) + 360) % 360;
  n.pitch = clamp(n.pitch + look * W.lookRate * dt, -80, 80);
  if (n.seat) return n;
  const a = (n.yaw * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a);   // yaw 0 faces -z
  let dx = (fx * forward + -fz * strafe) * W.speed * dt, dz = (fz * forward + fx * strafe) * W.speed * dt;
  const len = Math.hypot(dx, dz), max = W.speed * dt;
  if (len > max && len > 0) { dx *= max / len; dz *= max / len; }
  // walk in small pieces so a fast frame can't jump a wall
  const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (W.radius * 0.5)));
  for (let i = 0; i < pieces; i++) {
    const [x, y, z] = n.position, sx = dx / pieces, sz = dz / pieces;
    let ny = standAt(space, x + sx, z + sz, y, others, n.id, W);
    if (ny !== null) { n.position = [x + sx, ny, z + sz]; continue; }
    ny = standAt(space, x + sx, z, y, others, n.id, W);
    if (ny !== null && sx) { n.position = [x + sx, ny, z]; continue; }
    ny = standAt(space, x, z + sz, y, others, n.id, W);
    if (ny !== null && sz) { n.position = [x, ny, z + sz]; continue; }
    break;
  }
  return n;
}

/** The seats with who is in each: [{ ...seat, occupied: walkerId | null }]. */
export function seatList(space, walkers = []) {
  return space.seats.map((s) => ({ ...s, occupied: walkers.find((w) => w.seat === s.id)?.id ?? null }));
}

/**
 * Sit a walker down: in `seatId`, or the nearest free seat within reach. Returns { walkers, seat } (seat = the id, or
 * null when none was free and close enough; walkers unchanged then).
 */
export function sit(space, walkers, id, seatId = null, W = WALKER) {
  const me = walkers.find((w) => w.id === id);
  if (!me || me.seat) return { walkers, seat: me?.seat ?? null };
  const free = seatList(space, walkers).filter((s) => !s.occupied && (!seatId || s.id === seatId));
  const d = (s) => Math.hypot(s.standAt[0] - me.position[0], s.standAt[1] - me.position[2]);
  const pick = free.filter((s) => seatId || d(s) <= W.reach).sort((a, b) => d(a) - d(b))[0];
  if (!pick) return { walkers, seat: null };
  return { walkers: walkers.map((w) => (w.id === id ? { ...w, seat: pick.id, position: pick.at.slice(), yaw: pick.yaw, pitch: 0 } : w)), seat: pick.id };
}

/** Stand a seated walker up at the seat's stand-up spot (or stay seated if someone is standing there). */
export function stand(space, walkers, id, W = WALKER) {
  const me = walkers.find((w) => w.id === id);
  if (!me || !me.seat) return { walkers, stood: false };
  const s = space.seats.find((c) => c.id === me.seat);
  if (!s) return { walkers: walkers.map((w) => (w.id === id ? { ...w, seat: null } : w)), stood: true };
  const y = standAt(space, s.standAt[0], s.standAt[1], s.at[1] + W.step, walkers, id, W);
  if (y === null) return { walkers, stood: false };
  return { walkers: walkers.map((w) => (w.id === id ? { ...w, seat: null, position: [s.standAt[0], y, s.standAt[1]] } : w)), stood: true };
}

/** Where a first-person camera goes: { position: [x, y, z], yaw, pitch } (degrees), in the vehicle frame. */
export function eyeOf(w, W = WALKER) {
  return { position: [w.position[0], w.position[1] + (w.seat ? W.seatedEye - 0.45 : W.eye), w.position[2]], yaw: w.yaw, pitch: w.pitch };
}

/** A walker from saved JSON (text or object), checked; throws on garbage. */
export function fromJSON(x) {
  const o = typeof x === 'string' ? JSON.parse(x) : x;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string') throw new Error('not a walker (needs an id)');
  return { ...newWalker(o.id, o), seat: typeof o.seat === 'string' ? o.seat : null };
}
