// airplane.js - a tiny pretend single-engine airplane, so the demo's levers, switches and lights mean something.
// Not a flight model: just enough cause and effect to show what each control and each warning light is for.
//
//   lever 1 = throttle (engine power)   lever 2 = propeller (engine speed limit)   lever 3 = mixture (fuel; all the
//   way back stops the engine)   lever 4 = cowl flaps (engine cooling doors)   lever 5 = carb heat (warms the
//   engine's intake air; costs a little rpm)   lever 6 = cabin heat
//   switch 1 BATTERY  2 FUEL PUMP  3 STARTER  4 ANTI ICE  5 PARKING BRAKE  6 DOOR  7 LIGHT TEST   (up = on)
//   The quadrant has no avionics switch, so the avionics (autopilot and its display) come on with the BATTERY.
//   A go-around button on a lever handle gives full power and a GO AROUND banner for a few seconds.
export const SWITCH_NAMES = { 1: 'BATTERY', 2: 'FUEL PUMP', 3: 'STARTER', 4: 'ANTI ICE', 5: 'PARKING BRAKE', 6: 'DOOR', 7: 'LIGHT TEST' };
export const LEVER_NAMES = { 1: 'throttle', 2: 'propeller', 3: 'mixture', 4: 'cowl flaps', 5: 'carb heat', 6: 'cabin heat' };
export const GO_AROUND_SECONDS = 5;
// What one knob click changes, and the limits (HDG and CRS wrap around the compass, 0-359)
export const KNOB_STEP = { ALT: 100, VS: 100, IAS: 1, HDG: 1, CRS: 1 };
export const LIMITS = { ALT: [0, 30000], VS: [-3000, 3000], IAS: [40, 250] };

export function createAirplane() {
  return {
    switches: { 1: false, 2: false, 3: false, 4: false, 5: true, 6: false, 7: false },
    levers: { 1: 0, 2: 1, 3: 1, 4: 0, 5: 0, 6: 0 },
    reverse: false,                   // lever 1 pulled back past its detent
    engine: false, cranking: 0, rpm: 0, speed: 0,
    gearDown: true, gearPos: 1,       // gearPos: 0 = up and stowed, 1 = down and locked, between = moving
    flaps: 0, trim: 0,
    goAround: 0,                      // seconds of go-around left (0 = none)
    ap: { HDG: false, NAV: false, APR: false, REV: false, ALT: false, VS: false, IAS: false, AUTOPILOT: false },
    selected: { ALT: 5000, VS: 500, IAS: 100, HDG: 0, CRS: 0 },
    mode: null,                       // where the rotary selector points
  };
}

/** No avionics switch on the quadrant: the avionics are powered whenever the battery is on. */
export const avionicsOn = (p) => !!p.switches[1];

/** One knob click (+1 / -1) changes the number the selector points at. Returns the new value, or null. */
export function turnKnob(p, delta) {
  if (!p.mode) return null;
  const s = p.selected, m = p.mode;
  s[m] += delta * KNOB_STEP[m];
  if (m === 'HDG' || m === 'CRS') s[m] = ((s[m] % 360) + 360) % 360;   // 0..359, wrapping
  else s[m] = Math.min(LIMITS[m][1], Math.max(LIMITS[m][0], s[m]));
  return s[m];
}
/** The selected value as the display and the log show it: headings with three digits (005). */
export const shownValue = (p, m) => (m === 'HDG' || m === 'CRS' ? String(p.selected[m]).padStart(3, '0') : String(p.selected[m]));
export function pressApButton(p, name) { if (name in p.ap) p.ap[name] = !p.ap[name]; }
export function moveFlaps(p, position) {
  if (position === 'down') p.flaps = Math.min(3, p.flaps + 1);
  if (position === 'up') p.flaps = Math.max(0, p.flaps - 1);
}
/** Go-around: full power for a few seconds and flaps back to one notch, as a pilot would when aborting a landing. */
export function goAround(p) { p.goAround = GO_AROUND_SECONDS; p.flaps = Math.min(p.flaps, 1); }

/** Advance the pretend airplane by dt seconds. */
export function step(p, dt) {
  const sw = p.switches, power = sw[1];
  p.goAround = Math.max(0, p.goAround - dt);
  const throttle = p.goAround > 0 ? 1 : p.levers[1] ?? 0;
  const [prop, mixture, carbHeat] = [p.levers[2] ?? 1, p.levers[3] ?? 1, p.levers[5] ?? 0];
  // starting: battery on, mixture in, starter held for 1.5 s
  if (sw[3] && power && !p.engine) { p.cranking += dt; if (p.cranking > 1.5 && mixture > 0.1) p.engine = true; } else p.cranking = 0;
  if (mixture < 0.05) p.engine = false;                   // mixture all the way back = "idle cut-off"
  const rpmTarget = p.engine ? Math.min(600 + 2100 * throttle, 1800 + 900 * prop) - 100 * carbHeat : (sw[3] && power ? 300 : 0);
  p.rpm += (rpmTarget - p.rpm) * Math.min(1, dt * 2);
  // speed: power pushes, flaps and the parking brake hold back, reverse slows us down fast
  const target = sw[5] ? 0 : Math.max(0, (p.rpm - 700) / 2000 * 140 - p.flaps * 6);
  p.speed += ((p.reverse && p.engine ? 0 : target) - p.speed) * Math.min(1, dt * (p.reverse ? 1.5 : 0.3));
  if (p.speed < 0.5) p.speed = 0;
  // electric gear: takes 3 seconds, and only moves with the battery on
  if (power) { const want = p.gearDown ? 1 : 0; p.gearPos += Math.sign(want - p.gearPos) * Math.min(Math.abs(want - p.gearPos), dt / 3); }
}

/** Which lights should be on, by the library's light names. No battery = everything dark, like a real cockpit. */
export function lightsFor(p) {
  const out = {};
  if (!p.switches[1]) return out;
  if (p.switches[7]) return Object.fromEntries(ALL.map((n) => [n, true]));   // LIGHT TEST: every bulb on
  const sw = p.switches;
  if (avionicsOn(p)) Object.assign(out, p.ap);     // autopilot lights live on the avionics power
  out.LOW_OIL_PRESSURE = !p.engine;                // the engine pumps the oil
  out.VACUUM = !p.engine;                          // ...and drives the vacuum pump for the gyro instruments
  out.LOW_VOLTS = !p.engine;                       // ...and the alternator: on battery alone the voltage is low
  out.LOW_FUEL_PRESSURE = !p.engine && !sw[2];     // the engine's own fuel pump, or the electric AUX pump
  out.AUX_FUEL_PUMP = sw[2];
  out.STARTER_ENGAGED = sw[3];
  out.ANTI_ICE = sw[4];
  out.PARKING_BRAKE = sw[5];
  out.DOOR = sw[6];
  out.MASTER_CAUTION = out.LOW_OIL_PRESSURE || out.LOW_FUEL_PRESSURE || out.VACUUM || out.LOW_VOLTS || out.DOOR;
  out.MASTER_WARNING = !p.gearDown && (p.levers[1] ?? 0) < 0.1 && p.speed > 20;   // gear up, power off: landing?
  for (const g of ['LEFT', 'NOSE', 'RIGHT']) {
    out[`GEAR_${g}_GREEN`] = p.gearPos >= 1;       // down and locked
    out[`GEAR_${g}_RED`] = p.gearPos > 0 && p.gearPos < 1;   // moving
  }
  return out;
}
const ALL = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT', 'GEAR_LEFT_GREEN', 'GEAR_NOSE_GREEN', 'GEAR_RIGHT_GREEN',
  'MASTER_WARNING', 'ENGINE_FIRE', 'LOW_OIL_PRESSURE', 'LOW_FUEL_PRESSURE', 'ANTI_ICE', 'STARTER_ENGAGED', 'APU', 'MASTER_CAUTION',
  'VACUUM', 'LOW_HYD_PRESSURE', 'AUX_FUEL_PUMP', 'PARKING_BRAKE', 'LOW_VOLTS', 'DOOR'];
