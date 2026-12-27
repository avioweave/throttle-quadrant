// protocol.js - what the throttle quadrant's buttons, levers and lights mean. Pure data and pure functions: no
// browser, no USB, so it runs (and is tested) anywhere.
//
// Where this comes from (see the README for the full tables, sources and licenses):
//   - button numbers 1-48: Sporty's "Honeycomb Bravo Configuration" sheet for X-Plane (public PDF), RoystonS'
//     public Bravo control notes, and OpenFlight's flight-hotas-honeycomb crate (MIT OR Apache-2.0)
//   - lever axes: RoystonS' notes (MSFS axis names) and Sporty's sheet (X-Plane axis numbers)
//   - lights: BetterBravoLights (MIT), danderio's Honeycomb-Bravo-Lua_scripts (MIT), OpenFlight (MIT OR Apache-2.0)
// Nothing here was copied from any program; the tables were rewritten from those documents.

export const VENDOR_ID = 0x294b;          // the quadrant maker's USB vendor id
export const PRODUCT_ID = 0x1901;         // Bravo Throttle Quadrant
// Per OpenFlight only: early units used Microchip's default ids. Listed so the chooser still offers such a unit.
export const OLD_VENDOR_ID = 0x04d8;
export const OLD_PRODUCT_ID = 0xe6d5;

// ---------------------------------------------------------------- buttons
// `number` is the 1-based joystick button number every source uses (Windows "button 1" = Gamepad API index 0).
// kind: 'press'  = pressed only while your finger holds it (autopilot buttons)
//       'pulse'  = a short press per click of a knob or wheel
//       'held'   = stays pressed while a lever or switch sits in that position (gear, selector, toggle switches)
//       'spring' = held while you push a spring-loaded lever away from the middle (flaps)
export const BUTTONS = [
  { number: 1, id: 'HDG', kind: 'press', label: 'HDG autopilot button' },
  { number: 2, id: 'NAV', kind: 'press', label: 'NAV autopilot button' },
  { number: 3, id: 'APR', kind: 'press', label: 'APR autopilot button' },
  { number: 4, id: 'REV', kind: 'press', label: 'REV autopilot button' },
  { number: 5, id: 'ALT', kind: 'press', label: 'ALT autopilot button' },
  { number: 6, id: 'VS', kind: 'press', label: 'VS autopilot button' },
  { number: 7, id: 'IAS', kind: 'press', label: 'IAS autopilot button' },
  { number: 8, id: 'AUTOPILOT', kind: 'press', label: 'AUTO PILOT master button' },
  { number: 9, id: 'LEVER2_A', kind: 'press', label: 'lever 2 handle button' },
  { number: 10, id: 'LEVER3_A', kind: 'press', label: 'lever 3 handle button' },
  { number: 11, id: 'LEVER4_A', kind: 'press', label: 'lever 4 handle button' },
  { number: 12, id: 'LEVER5_A', kind: 'press', label: 'lever 5 handle button' },
  { number: 13, id: 'KNOB_UP', kind: 'pulse', label: 'autopilot knob, one click clockwise (increase)' },
  { number: 14, id: 'KNOB_DOWN', kind: 'pulse', label: 'autopilot knob, one click counter-clockwise (decrease)' },
  { number: 15, id: 'FLAPS_DOWN', kind: 'spring', label: 'flaps lever pushed down' },
  { number: 16, id: 'FLAPS_UP', kind: 'spring', label: 'flaps lever pushed up' },
  { number: 17, id: 'SELECT_IAS', kind: 'held', label: 'selector on IAS' },
  { number: 18, id: 'SELECT_CRS', kind: 'held', label: 'selector on CRS' },
  { number: 19, id: 'SELECT_HDG', kind: 'held', label: 'selector on HDG' },
  { number: 20, id: 'SELECT_VS', kind: 'held', label: 'selector on VS' },
  { number: 21, id: 'SELECT_ALT', kind: 'held', label: 'selector on ALT' },
  { number: 22, id: 'TRIM_DOWN', kind: 'pulse', label: 'trim wheel, one click forward (nose down)' },
  { number: 23, id: 'TRIM_UP', kind: 'pulse', label: 'trim wheel, one click back (nose up)' },
  { number: 24, id: 'LEVER1_DETENT', kind: 'held', label: 'lever 1 pulled back past its detent' },
  { number: 25, id: 'LEVER2_DETENT', kind: 'held', label: 'lever 2 pulled back past its detent' },
  { number: 26, id: 'LEVER3_DETENT', kind: 'held', label: 'lever 3 pulled back past its detent' },
  { number: 27, id: 'LEVER4_DETENT', kind: 'held', label: 'lever 4 pulled back past its detent' },
  { number: 28, id: 'LEVER5_DETENT', kind: 'held', label: 'lever 5 pulled back past its detent' },
  { number: 29, id: 'LEVER1_A', kind: 'press', label: 'lever 1 handle button (also lever 2 second button)' },
  { number: 30, id: 'LEVER3_B', kind: 'press', label: 'lever 3 second button' },
  { number: 31, id: 'GEAR_UP', kind: 'held', label: 'gear lever up' },
  { number: 32, id: 'GEAR_DOWN', kind: 'held', label: 'gear lever down' },
  { number: 33, id: 'LEVER6_DETENT', kind: 'held', label: 'lever 6 pulled back past its detent' },
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [
    { number: 32 + n * 2, id: `SWITCH${n}_UP`, kind: 'held', label: `toggle switch ${n} up` },
    { number: 33 + n * 2, id: `SWITCH${n}_DOWN`, kind: 'held', label: `toggle switch ${n} down` },
  ]),
  { number: 48, id: 'LEVER4_B', kind: 'press', label: 'lever 4 second button' },
];
export const BUTTON_BY_ID = Object.fromEntries(BUTTONS.map((b) => [b.id, b]));
export const BUTTON_BY_NUMBER = Object.fromEntries(BUTTONS.map((b) => [b.number, b]));

export const AP_BUTTONS = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];
// Buttons on the lever handles, and the lever each sits on. Which ones exist depends on the handles fitted (the
// quadrant comes with general aviation and airliner handle sets); an empty handle slot reports nothing at all.
// All seen on a real quadrant: 29 and 9-12 by moving a go-around handle slot to slot, 30 and 48 by bridging the
// bottom and middle contacts of slots 3 and 4 (see HANDLE_SECOND_CONTACT; #29 is shared with slot 2's).
export const HANDLE_BUTTONS = { 29: 1, 9: 2, 10: 3, 30: 3, 11: 4, 48: 4, 12: 5 };
// The handle button each lever slot reports (seen on a real quadrant). Slot 6 has no button contacts.
export const HANDLE_SLOT_BUTTON = { 1: 29, 2: 9, 3: 10, 4: 11, 5: 12 };
// Metal contacts in each lever slot for the handle (counted on a real quadrant).
export const HANDLE_CONTACTS = { 1: 2, 2: 3, 3: 3, 4: 3, 5: 2, 6: 0 };
// Slots 2-4 have a third contact. Bridging the bottom and middle contacts reports this button (seen on a real
// quadrant); top + middle reports nothing on any slot. Slot 2's is #29, the same number as slot 1's handle button.
export const HANDLE_SECOND_CONTACT = { 2: 29, 3: 30, 4: 48 };
// Go-around (TOGA): a go-around handle's button reports the slot's button above (seen on a real quadrant in slots
// 1-5; Sporty's sheet and RoystonS' notes agree). With no slot known, any slot's button counts. Apps (and the demo's
// Teach button) can choose one number instead.
export const GO_AROUND_BUTTONS = [29, 9, 10, 11, 12];
export const SELECTOR_MODES = ['IAS', 'CRS', 'HDG', 'VS', 'ALT'];   // the five positions of the rotary selector
export const LEVERS = [1, 2, 3, 4, 5, 6];
export const SWITCHES = [1, 2, 3, 4, 5, 6, 7];
const DETENT_BUTTON = { 1: 24, 2: 25, 3: 26, 4: 27, 5: 28, 6: 33 };

// ---------------------------------------------------------------- levers (axes)
// HID names its axes by "usage": X, Y, Z, Rx, Ry, Rz ... (Generic Desktop usages 0x30 upward).
export const AXIS_NAMES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz', 'Slider', 'Dial', 'Wheel'];
// Which axis each lever moves. From RoystonS' notes (MSFS names: L-Axis X/Y/Z = X/Y/Z, R-Axis X/Y/Z = Rx/Ry/Rz);
// Sporty's X-Plane sheet lists the same pairs in another order. NOT checked on a real quadrant yet, so it is
// only a default: pass `levers` to ThrottleQuadrants, or call quadrant.setLeverAxis(), to change it.
export const DEFAULT_LEVERS = { 1: 'Y', 2: 'X', 3: 'Rz', 4: 'Ry', 5: 'Rx', 6: 'Z' };

// ---------------------------------------------------------------- lights
// The lights live in one HID feature report, report id 0, with 4 data bytes after the id.
// `byte` here counts from 0 in those 4 data bytes (the sources count from 1 because the report id is byte 0).
export const LIGHT_BYTES = 4;
export const LIGHTS = [
  { name: 'HDG', byte: 0, bit: 0, label: 'HDG button light' },
  { name: 'NAV', byte: 0, bit: 1, label: 'NAV button light' },
  { name: 'APR', byte: 0, bit: 2, label: 'APR button light' },
  { name: 'REV', byte: 0, bit: 3, label: 'REV button light' },
  { name: 'ALT', byte: 0, bit: 4, label: 'ALT button light' },
  { name: 'VS', byte: 0, bit: 5, label: 'VS button light' },
  { name: 'IAS', byte: 0, bit: 6, label: 'IAS button light' },
  { name: 'AUTOPILOT', byte: 0, bit: 7, label: 'AUTO PILOT button light' },
  { name: 'GEAR_LEFT_GREEN', byte: 1, bit: 0, label: 'left gear green' },
  { name: 'GEAR_LEFT_RED', byte: 1, bit: 1, label: 'left gear red' },
  { name: 'GEAR_NOSE_GREEN', byte: 1, bit: 2, label: 'nose gear green' },
  { name: 'GEAR_NOSE_RED', byte: 1, bit: 3, label: 'nose gear red' },
  { name: 'GEAR_RIGHT_GREEN', byte: 1, bit: 4, label: 'right gear green' },
  { name: 'GEAR_RIGHT_RED', byte: 1, bit: 5, label: 'right gear red' },
  { name: 'MASTER_WARNING', byte: 1, bit: 6, label: 'MASTER WARNING' },
  { name: 'ENGINE_FIRE', byte: 1, bit: 7, label: 'ENGINE FIRE' },
  { name: 'LOW_OIL_PRESSURE', byte: 2, bit: 0, label: 'LOW OIL PRESSURE' },
  { name: 'LOW_FUEL_PRESSURE', byte: 2, bit: 1, label: 'LOW FUEL PRESSURE' },
  { name: 'ANTI_ICE', byte: 2, bit: 2, label: 'ANTI ICE' },
  { name: 'STARTER_ENGAGED', byte: 2, bit: 3, label: 'STARTER ENGAGED' },
  { name: 'APU', byte: 2, bit: 4, label: 'APU' },
  { name: 'MASTER_CAUTION', byte: 2, bit: 5, label: 'MASTER CAUTION' },
  { name: 'VACUUM', byte: 2, bit: 6, label: 'VACUUM' },
  { name: 'LOW_HYD_PRESSURE', byte: 2, bit: 7, label: 'LOW HYD PRESSURE' },
  { name: 'AUX_FUEL_PUMP', byte: 3, bit: 0, label: 'AUX FUEL PUMP' },
  { name: 'PARKING_BRAKE', byte: 3, bit: 1, label: 'PARKING BRAKE' },
  { name: 'LOW_VOLTS', byte: 3, bit: 2, label: 'LOW VOLTS' },
  { name: 'DOOR', byte: 3, bit: 3, label: 'DOOR' },
];
export const LIGHT_BY_NAME = Object.fromEntries(LIGHTS.map((l) => [l.name, l]));
export const ANNUNCIATORS = LIGHTS.filter((l) => l.byte >= 1 && !l.name.startsWith('GEAR_')).map((l) => l.name);
export const GEARS = ['LEFT', 'NOSE', 'RIGHT'];

/** { HDG: true, DOOR: true } -> the 4 data bytes of the light report. An unknown name throws (typos show at once). */
export function buildLightReport(lights = {}) {
  const out = new Uint8Array(LIGHT_BYTES);
  for (const [name, on] of Object.entries(lights)) {
    const l = LIGHT_BY_NAME[name];
    if (!l) throw new Error(`Unknown light "${name}". Known lights: ${LIGHTS.map((x) => x.name).join(', ')}`);
    if (on) out[l.byte] |= 1 << l.bit;
  }
  return out;
}

/** The 4 data bytes -> { HDG: false, NAV: true, ... } for every light. */
export function decodeLightReport(bytes) {
  return Object.fromEntries(LIGHTS.map((l) => [l.name, !!((bytes[l.byte] || 0) & (1 << l.bit))]));
}

/**
 * Gear lights by color: { left: 'green', nose: 'red', right: 'off' } -> the six GEAR_* lights.
 * 'green' = down and locked, 'red' = moving, 'off' = up and stowed. 'amber' lights red and green together (one
 * source shows it works but warns it might not be good for the lights; use it sparingly).
 */
export function gearLights(colors = {}) {
  const out = {};
  for (const g of GEARS) {
    const c = colors[g.toLowerCase()] || 'off';
    if (!['green', 'red', 'off', 'amber'].includes(c)) throw new Error(`Gear light color must be green, red, amber or off (got "${c}")`);
    out[`GEAR_${g}_GREEN`] = c === 'green' || c === 'amber';
    out[`GEAR_${g}_RED`] = c === 'red' || c === 'amber';
  }
  return out;
}

// ---------------------------------------------------------------- reading the buttons
/**
 * A set of pressed button numbers -> plain words.
 * Returns { buttons: { HDG: true, ... every id }, selector: 'IAS'|...|null, gear: 'up'|'down'|null,
 *           flaps: 'up'|'down'|'center', switches: { 1: 'up'|'down'|null, ... }, pastDetent: { 1: bool, ... } }
 */
export function decodeButtons(pressed) {
  const has = (n) => pressed.has(n);
  const buttons = Object.fromEntries(BUTTONS.map((b) => [b.id, has(b.number)]));
  const sel = SELECTOR_MODES.filter((m) => buttons['SELECT_' + m]);
  const switches = {}, pastDetent = {};
  for (const n of SWITCHES) switches[n] = buttons[`SWITCH${n}_UP`] ? 'up' : buttons[`SWITCH${n}_DOWN`] ? 'down' : null;
  for (const n of LEVERS) pastDetent[n] = has(DETENT_BUTTON[n]);
  return {
    buttons,
    selector: sel.length === 1 ? sel[0] : null,          // none or two at once = between positions: unknown
    gear: buttons.GEAR_UP ? 'up' : buttons.GEAR_DOWN ? 'down' : null,
    flaps: buttons.FLAPS_UP ? 'up' : buttons.FLAPS_DOWN ? 'down' : 'center',
    switches, pastDetent,
  };
}

/**
 * Which axis moved most between two readings ({ X: 0.1, Y: 0.5 } style), or null if none moved at least `min`.
 * Used to let the user "teach" which axis a lever drives: note the axes, ask them to move the lever, compare.
 */
export function findMovedAxis(before, after, min = 0.2) {
  let best = null, most = min;
  for (const [name, v] of Object.entries(after)) {
    const d = Math.abs(v - (before[name] ?? v));
    if (d >= most) { most = d; best = name; }
  }
  return best;
}

export const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
