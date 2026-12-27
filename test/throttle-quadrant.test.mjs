// Run with:  node --test test/
// Everything here runs against the pretend quadrant (src/mock.js); no hardware or browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ThrottleQuadrants, createMockQuadrants, BUTTONS, BUTTON_BY_NUMBER, LIGHTS, LIGHT_BY_NAME, ANNUNCIATORS,
  buildLightReport, decodeLightReport, gearLights, decodeButtons, findMovedAxis, inputLayout, decodeInputReport,
  readBits, featureLength, gamepadFrame, isQuadrantGamepad, DEFAULT_LEVERS, FILTERS,
} from '../src/index.js';

const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const collect = (target, type) => { const list = []; target.addEventListener(type, (e) => list.push(e.detail)); return list; };
async function setup(n = 1, opts = {}, qopts = {}) {
  const bus = createMockQuadrants(n, opts);
  const quadrants = new ThrottleQuadrants({ hid: bus.hid, gamepads: bus.gamepads, ...qopts });
  return { bus, quadrants };
}

// ---- button table: Sporty's X-Plane sheet, RoystonS' notes and OpenFlight agree on these numbers
test('button numbers 1-48 match the sources', () => {
  assert.equal(BUTTONS.length, 48);
  assert.deepEqual(BUTTONS.map((b) => b.number).sort((a, b) => a - b), Array.from({ length: 48 }, (_, i) => i + 1));
  assert.equal(new Set(BUTTONS.map((b) => b.id)).size, 48, 'ids are unique');
  const expect = {
    1: 'HDG', 2: 'NAV', 3: 'APR', 4: 'REV', 5: 'ALT', 6: 'VS', 7: 'IAS', 8: 'AUTOPILOT', 13: 'KNOB_UP', 14: 'KNOB_DOWN',
    15: 'FLAPS_DOWN', 16: 'FLAPS_UP', 17: 'SELECT_IAS', 18: 'SELECT_CRS', 19: 'SELECT_HDG', 20: 'SELECT_VS', 21: 'SELECT_ALT',
    22: 'TRIM_DOWN', 23: 'TRIM_UP', 24: 'LEVER1_DETENT', 28: 'LEVER5_DETENT', 31: 'GEAR_UP', 32: 'GEAR_DOWN', 33: 'LEVER6_DETENT',
    34: 'SWITCH1_UP', 35: 'SWITCH1_DOWN', 40: 'SWITCH4_UP', 47: 'SWITCH7_DOWN', 48: 'LEVER4_B',
  };
  for (const [n, id] of Object.entries(expect)) assert.equal(BUTTON_BY_NUMBER[n].id, id, `button ${n}`);
});

// ---- light table: BetterBravoLights, danderio's scripts and OpenFlight all give this layout
test('every light sits on its own byte and bit, as the sources list them', () => {
  assert.equal(LIGHTS.length, 28);
  assert.equal(ANNUNCIATORS.length, 14, 'the product page counts 14 indicator lights');
  const spot = { HDG: [0, 0x01], AUTOPILOT: [0, 0x80], GEAR_LEFT_GREEN: [1, 0x01], GEAR_RIGHT_RED: [1, 0x20], MASTER_WARNING: [1, 0x40],
    ENGINE_FIRE: [1, 0x80], LOW_OIL_PRESSURE: [2, 0x01], MASTER_CAUTION: [2, 0x20], LOW_HYD_PRESSURE: [2, 0x80], AUX_FUEL_PUMP: [3, 0x01],
    PARKING_BRAKE: [3, 0x02], LOW_VOLTS: [3, 0x04], DOOR: [3, 0x08] };
  for (const [name, [byte, mask]] of Object.entries(spot)) {
    const r = buildLightReport({ [name]: true });
    const want = new Uint8Array(4); want[byte] = mask;
    assert.deepEqual(r, want, name);
  }
  const all = buildLightReport(Object.fromEntries(LIGHTS.map((l) => [l.name, true])));
  assert.deepEqual([...all], [0xff, 0xff, 0xff, 0x0f], 'the 4 high bits of the last byte are unused');
  assert.deepEqual(decodeLightReport(all), Object.fromEntries(LIGHTS.map((l) => [l.name, true])));
  assert.equal(decodeLightReport(new Uint8Array([0x80, 0, 0, 0x08])).DOOR, true);
  assert.throws(() => buildLightReport({ LANDING_LIGHT: true }), /Unknown light "LANDING_LIGHT"/);
  assert.deepEqual(gearLights({ left: 'green', nose: 'red', right: 'amber' }), {
    GEAR_LEFT_GREEN: true, GEAR_LEFT_RED: false, GEAR_NOSE_GREEN: false, GEAR_NOSE_RED: true, GEAR_RIGHT_GREEN: true, GEAR_RIGHT_RED: true });
  assert.throws(() => gearLights({ left: 'blue' }), /green, red, amber or off/);
  assert.equal(LIGHT_BY_NAME.STARTER_ENGAGED.label, 'STARTER ENGAGED');
});

test('decodeButtons turns button numbers into words', () => {
  const s = decodeButtons(new Set([19, 31, 15, 34, 37, 24]));
  assert.equal(s.selector, 'HDG');
  assert.equal(s.gear, 'up');
  assert.equal(s.flaps, 'down');
  assert.equal(s.switches[1], 'up');
  assert.equal(s.switches[2], 'down');
  assert.equal(s.switches[3], null, 'neither button: unknown (e.g. Gamepad API, which never sees switches)');
  assert.equal(s.pastDetent[1], true);
  assert.equal(s.pastDetent[6], false);
  assert.equal(decodeButtons(new Set([17, 18])).selector, null, 'two selector buttons at once: between positions');
  assert.equal(findMovedAxis({ X: 0.1, Y: 0.5 }, { X: 0.12, Y: 0.9 }), 'Y');
  assert.equal(findMovedAxis({ X: 0.1 }, { X: 0.15 }), null);
});

// ---- reading reports from the device's own description (standard HID, nothing Bravo-specific)
test('inputLayout + decodeInputReport follow the HID descriptor', () => {
  assert.equal(readBits(new Uint8Array([0b10110000, 0b00000001]), 4, 5), 0b11011);
  const ext = (p, id) => (p << 16) | id;
  const collections = [{ children: [{
    inputReports: [{ reportId: 2, items: [
      { usages: [ext(1, 0x31)], reportSize: 8, reportCount: 1, logicalMinimum: -127, logicalMaximum: 127 },   // signed Y
      { isRange: true, usageMinimum: ext(9, 1), usageMaximum: ext(9, 4), reportSize: 1, reportCount: 4 },
      { isConstant: true, reportSize: 4, reportCount: 1 },
      { isArray: true, isRange: true, usageMinimum: ext(9, 10), usageMaximum: ext(9, 20), reportSize: 8, reportCount: 2, logicalMinimum: 1, logicalMaximum: 11 },
    ] }],
    featureReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 64 }] }],
  }] }];
  const layout = inputLayout(collections);
  assert.equal(layout.get(2).bits, 8 + 4 + 4 + 16);
  const f = decodeInputReport(layout, 2, new Uint8Array([0x81, 0b0101, 3, 0]));   // Y = -127, buttons 1+3, array: button 12
  assert.equal(f.axes.Y, 0);
  assert.deepEqual([...f.buttons].sort((a, b) => a - b), [1, 3, 12]);
  assert.equal(decodeInputReport(layout, 2, new Uint8Array([0x7f, 0, 0, 0])).axes.Y, 1);
  assert.equal(decodeInputReport(layout, 9, new Uint8Array(4)), null, 'unknown report id');
  assert.equal(featureLength(collections, 0), 64);
  assert.equal(featureLength([], 0), null);
});

// ---- the library against a pretend quadrant
test('connect: first report gives selector, gear and switches; levers move with the default axes', async () => {
  const { bus, quadrants } = await setup();
  const q = await quadrants.connect();
  const ev = { sel: collect(q, 'selector'), gear: collect(q, 'gear'), sw: collect(q, 'switch'), lever: collect(q, 'lever') };
  await settle();
  assert.equal(q.id, 'quadrant 1');
  assert.equal(q.source, 'hid');
  assert.equal(q.state.selector, 'ALT');
  assert.deepEqual(ev.sel.map((e) => e.mode), ['ALT']);
  assert.deepEqual(ev.gear.map((e) => e.position), ['down']);
  assert.equal(ev.sw.length, 7);
  assert.ok(ev.sw.every((e) => e.position === 'down'));
  assert.equal(ev.lever.length, 6, 'every lever reported once at 0');
  const m = bus.quadrants[0];
  m.setLever(1, 0.75);
  m.setLever(6, 1);
  const last = (n) => ev.lever.filter((e) => e.lever === n).at(-1).value;
  assert.ok(Math.abs(last(1) - 0.75) < 0.001);
  assert.equal(last(6), 1);
  assert.equal(m.axes[DEFAULT_LEVERS[1]], 0.75, 'lever 1 is the Y axis by default');
  const before = ev.lever.length;
  m.axis('Y', 0.7505);                                   // jitter below leverStep: no event
  assert.equal(ev.lever.length, before);
});

test('knob and trim count one click per pulse; flaps, gear, detents, switches and buttons report changes', async () => {
  const { bus, quadrants } = await setup();
  const q = await quadrants.connect(); await settle();
  const ev = { knob: collect(q, 'knob'), trim: collect(q, 'trim'), flaps: collect(q, 'flaps'), gear: collect(q, 'gear'),
    detent: collect(q, 'detent'), sw: collect(q, 'switch'), btn: collect(q, 'button'), sel: collect(q, 'selector') };
  const m = bus.quadrants[0];
  m.turnKnob(3); m.turnKnob(-1); m.trim(2); m.trim(-3);
  assert.deepEqual(ev.knob.map((e) => e.delta), [1, 1, 1, -1]);
  assert.equal(ev.trim.reduce((n, e) => n + e.delta, 0), -1);
  m.flaps('down'); m.flaps('center'); m.flaps('up'); m.flaps('center');
  assert.deepEqual(ev.flaps.map((e) => e.position), ['down', 'center', 'up', 'center']);
  m.gear('up');
  assert.deepEqual(ev.gear.map((e) => e.position), ['up']);
  m.detent(2, true); m.detent(6, true); m.detent(2, false);
  assert.deepEqual(ev.detent.map((e) => [e.lever, e.past]), [[2, true], [6, true], [2, false]]);
  m.setSwitch(3, 'up');
  assert.deepEqual(ev.sw.map((e) => [e.switch, e.position]), [[3, 'up']]);
  m.setSelector('HDG');
  assert.deepEqual(ev.sel.map((e) => e.mode), ['HDG']);
  ev.btn.length = 0;
  m.click('AUTOPILOT');
  assert.deepEqual(ev.btn.map((e) => [e.control, e.number, e.pressed]), [['AUTOPILOT', 8, true], ['AUTOPILOT', 8, false]]);
  m.click('LEVER4_B');
  assert.equal(ev.btn.at(-1).number, 48);
});

// The knob's clicks are short presses of buttons 13 (INC) and 14 (DEC), often lasting one report: every rising edge
// must count, however fast they come, and the demo must see one event per click.
test('knob: every rising edge counts, also one-report pulses, back-to-back clicks and both directions at once', async () => {
  const { bus, quadrants } = await setup();
  const q = await quadrants.connect(); await settle();
  const knob = collect(q, 'knob'), m = bus.quadrants[0];
  const report = (...held) => { for (const n of [13, 14]) m.hold(n, held.includes(n)); };
  // five fast INC clicks, each pressed for exactly one report
  for (let i = 0; i < 5; i++) { report(13); report(); }
  assert.deepEqual(knob.map((e) => e.delta), [1, 1, 1, 1, 1]);
  // turning fast: INC, then DEC straight after with no empty report in between, then INC again
  knob.length = 0;
  report(13); report(14); report(13); report();
  assert.deepEqual(knob.map((e) => e.delta), [1, -1, 1]);
  // a press held over several reports (another control moving meanwhile) is still one click
  knob.length = 0;
  report(14); m.setLever(1, 0.3); m.setLever(1, 0.4); report();
  assert.deepEqual(knob.map((e) => e.delta), [-1]);
  // both directions starting in the same report: two clicks, not a +1 and -1 that cancel out
  knob.length = 0;
  const u8 = m.bytes; u8[12 + 1] |= (1 << 4) | (1 << 5);     // buttons 13 and 14 (bits 12 and 13 of the button field)
  m.raw(u8);
  assert.deepEqual(knob.map((e) => e.delta).sort(), [-1, 1]);
  assert.deepEqual({ up: q.pulses.KNOB_UP, down: q.pulses.KNOB_DOWN }, { up: 5 + 2 + 1, down: 1 + 1 + 1 });
  // the mock's own turnKnob (press report, release report) gives one event per click too
  knob.length = 0; m.setLever(1, 0.5);                       // a normal report: 13 and 14 released again
  m.turnKnob(4); m.turnKnob(-2);
  assert.deepEqual(knob.map((e) => e.delta), [1, 1, 1, 1, -1, -1]);
});

test('handle buttons and button numbers the tables do not list still arrive as button events', async () => {
  const { quadrants } = await setup();
  const { HANDLE_BUTTONS, GO_AROUND_BUTTONS, HANDLE_SLOT_BUTTON, HANDLE_CONTACTS, HANDLE_SECOND_CONTACT } = await import('../src/index.js');
  assert.deepEqual(Object.keys(HANDLE_BUTTONS).map(Number).sort((a, b) => a - b), [9, 10, 11, 12, 29, 30, 48]);
  assert.ok(GO_AROUND_BUTTONS.every((n) => n in HANDLE_BUTTONS));
  // seen on a real quadrant: a go-around handle reports #29, #9, #10, #11, #12 in slots 1-5; slot 6 has no contacts
  assert.deepEqual(HANDLE_SLOT_BUTTON, { 1: 29, 2: 9, 3: 10, 4: 11, 5: 12 });
  assert.deepEqual(HANDLE_CONTACTS, { 1: 2, 2: 3, 3: 3, 4: 3, 5: 2, 6: 0 });
  // seen: bottom+middle contact of slots 2-4 reports #29, #30, #48 (top+middle: nothing)
  assert.deepEqual(HANDLE_SECOND_CONTACT, { 2: 29, 3: 30, 4: 48 });
  for (const slot of Object.keys(HANDLE_SECOND_CONTACT)) assert.equal(HANDLE_CONTACTS[slot], 3);
  for (const [slot, n] of Object.entries(HANDLE_SLOT_BUTTON)) assert.equal(HANDLE_BUTTONS[n], Number(slot));
  const q = await quadrants.connect(); await settle();
  const btn = collect(q, 'button');
  q.handleFrame({ buttons: new Set([...q.state.pressed, 60]), axes: { ...q.state.axes } });
  q.handleFrame({ buttons: new Set([...q.state.pressed].filter((n) => n !== 60)), axes: { ...q.state.axes } });
  assert.deepEqual(btn.map((e) => [e.control, e.number, e.pressed]), [['BUTTON_60', 60, true], ['BUTTON_60', 60, false]]);
});

test('lever setup: custom axes, invert, setLeverAxis and learnLever', async () => {
  const { bus, quadrants } = await setup(1, {}, { levers: { 1: 'X', 2: 'Y' }, invert: { 2: true } });
  const q = await quadrants.connect(); await settle();
  const m = bus.quadrants[0];
  m.axis('X', 0.3); m.axis('Y', 0.2);
  assert.ok(Math.abs(q.state.levers[1] - 0.3) < 0.001);
  assert.ok(Math.abs(q.state.levers[2] - 0.8) < 0.001, 'inverted');
  q.setLeverAxis(3, 'Z', true);
  m.axis('Z', 0.1);
  assert.ok(Math.abs(q.state.levers[3] - 0.9) < 0.001);
  const learning = q.learnLever(5, { timeoutMs: 500 });
  m.axis('Rz', 0.1); m.axis('Rz', 0.6);
  assert.equal(await learning, 'Rz');
  assert.equal(q.levers[5], 'Rz');
  await assert.rejects(q.learnLever(4, { timeoutMs: 30 }), /no axis moved/);
});

test('lights: one 4-byte feature report, coalesced, unchanged reports not resent, padded to the descriptor', async () => {
  const { bus, quadrants } = await setup(1, { writeMs: 3 });
  const q = await quadrants.connect(); await q.settled(); await settle();
  const m = bus.quadrants[0];
  assert.deepEqual(m.reports[0], { reportId: 0, bytes: new Uint8Array(4) }, 'all lights off on open');
  for (let i = 0; i < 20; i++) q.setLights({ HDG: i % 2 === 0, AUTOPILOT: true });
  q.setGear({ left: 'green', nose: 'green', right: 'red' });
  q.setLight('LOW_VOLTS', true);
  await settle(30); await q.settled();
  assert.ok(m.reports.length <= 4, `coalesced: ${m.reports.length} reports for 22 calls`);
  const l = m.lights;
  assert.ok(l.AUTOPILOT && l.GEAR_LEFT_GREEN && l.GEAR_RIGHT_RED && l.LOW_VOLTS && !l.HDG && !l.GEAR_RIGHT_GREEN);
  assert.deepEqual(q.shown, l, 'page mirror = what the quadrant accepted');
  const n = m.reports.length;
  q.setLights({ AUTOPILOT: true }); await settle(10);
  assert.equal(m.reports.length, n, 'same lights: nothing sent');
  assert.throws(() => q.setLight('NOPE', true), /Unknown light/);
  q.identify(30); await settle(10); await q.settled();
  assert.ok(Object.entries(m.lights).every(([k, v]) => v === !/_RED$/.test(k)), 'identify lights everything, gear lights green only');
  q.setLight('DOOR', true);                              // set during identify: kept aside
  await settle(60); await q.settled();
  assert.ok(m.lights.DOOR && m.lights.AUTOPILOT && !m.lights.HDG, 'identify restores the app lights plus the change');
  q.clear(); await settle(10); await q.settled();
  assert.ok(Object.values(m.lights).every((v) => !v));

  const big = await setup(1, { featureBytes: 64 });
  const q2 = await big.quadrants.connect(); q2.setLight('DOOR', true); await settle(10); await q2.settled();
  const last = big.bus.quadrants[0].reports.at(-1).bytes;
  assert.equal(last.length, 64);
  assert.deepEqual([...last.slice(0, 5)], [0, 0, 0, 0x08, 0]);
});

test('errors: failed open and failed light write are plain messages', async () => {
  const a = await setup(1, { failOpen: true });
  await assert.rejects(a.quadrants.connect(), /Could not open the quadrant/);
  const b = await setup(1, { failFeature: true });
  const q = await b.quadrants.connect();
  const errs = collect(q, 'error');
  q.setLight('APU', true); await settle(10);
  assert.ok(errs.some((e) => /Could not set the lights/.test(e.message)));
});

test('Gamepad API fallback: shows up after first input, levers and buttons 1-32, no switches, no lights', async () => {
  const { bus, quadrants } = await setup();
  const connects = collect(quadrants, 'connect');
  quadrants.useGamepad({ intervalMs: 2 });
  await settle(10);
  assert.equal(connects.length, 0, 'hidden until the user touches it');
  const m = bus.quadrants[0];
  m.setLever(1, 0.5);
  await settle(10);
  assert.equal(connects.length, 1);
  const q = connects[0].quadrant;
  assert.equal(q.source, 'gamepad');
  assert.equal(q.canLight, false);
  assert.ok(Math.abs(q.state.levers[1] - 0.5) < 0.01);
  assert.equal(q.state.gear, 'down');
  assert.equal(q.state.switches[1], null, 'switches are buttons 34-47: past Chrome\'s 32-button limit');
  const knob = collect(q, 'knob');
  m.press('KNOB_UP'); await settle(10); m.release('KNOB_UP'); await settle(10);
  assert.deepEqual(knob.map((e) => e.delta), [1]);
  q.setLight('DOOR', true); await settle(5);
  assert.equal(m.reports.length, 0, 'nothing is sent over the Gamepad API');
  assert.equal(isQuadrantGamepad({ id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)' }), true);
  assert.equal(isQuadrantGamepad({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)' }), false);
  const f = gamepadFrame({ buttons: [{ pressed: true }, { pressed: false }], axes: [-1, 0, 1] });
  assert.deepEqual([...f.buttons], [1]);
  assert.deepEqual(f.axes, { X: 0, Y: 0.5, Z: 1 });
  m.unplug(); await settle(10);
  assert.equal(quadrants.quadrants.length, 0, 'unplugged controller goes away');
  quadrants.stopGamepad();
});

test('Gamepad API: a quadrant the app closed stays quiet, and useGamepad() again brings it back', async () => {
  const { bus, quadrants } = await setup();
  const connects = collect(quadrants, 'connect');
  quadrants.useGamepad({ intervalMs: 2 });
  const m = bus.quadrants[0];
  m.setLever(1, 0.5); await settle(10);
  const q = connects[0].quadrant;
  const levers = collect(q, 'lever');
  await q.close();
  m.setLever(1, 0.9); await settle(10);
  assert.equal(levers.length, 0, 'closed quadrant sends no more events');
  assert.equal(quadrants.quadrants.length, 0);
  quadrants.useGamepad();
  await settle(10);
  assert.equal(connects.length, 2, 'offered again as a new quadrant');
  assert.ok(Math.abs(connects[1].quadrant.state.levers[1] - 0.9) < 0.01);
  quadrants.stopGamepad();
});

test('several quadrants, reconnect, unplug, forget', async () => {
  const { bus, quadrants } = await setup(2);
  assert.ok(FILTERS.some((f) => f.vendorId === 0x294b && f.productId === 0x1901));
  const a = await quadrants.connect(), b = await quadrants.connect();
  assert.deepEqual([a.number, b.number], [1, 2]);
  bus.pickNext(0);
  await assert.rejects(quadrants.connect(), /already connected/);
  bus.quadrants[0].unplug(); await settle();
  assert.equal(quadrants.quadrants.length, 1);
  bus.quadrants[0].plugIn(); await settle();
  assert.equal(quadrants.quadrants.length, 2);
  assert.equal(quadrants.quadrants.find((q) => q.hidDevice === bus.quadrants[0].hidDevice).number, 1, 'lowest free number');
  const fresh = new ThrottleQuadrants({ hid: bus.hid, gamepads: null });
  assert.equal((await fresh.reconnect()).length, 2, 'next visit: both allowed quadrants come back without a chooser');
  for (const q of [...fresh.quadrants]) await q.close();
  await quadrants.reconnect();
  await quadrants.forget(quadrants.quadrants[0]);
  assert.equal((await bus.hid.getDevices()).length, 1);
  await quadrants.forgetAll();
  assert.equal(quadrants.quadrants.length, 0);
  assert.equal((await bus.hid.getDevices()).length, 0);
});

test('descriptor summary: built from collections only, logged on open, no device I/O for it', async () => {
  const { describeCollections, descriptorSummary } = await import('../src/index.js');
  const { bus, quadrants } = await setup();
  const dev = bus.quadrants[0];
  const d = describeCollections(dev.hidDevice.collections);
  assert.equal(d.buttons, 48);
  assert.equal(d.axes.length, 6);
  assert.deepEqual(d.featureReports, [{ id: 0, bytes: 4 }]);
  const line = descriptorSummary(d);
  assert.match(line, /^descriptor: 48 buttons, 6 axes \(.+, \d+ bits each\), input report id \d+, \d+ bytes, feature \(light\) report id 0, 4 bytes$/);
  const q = await quadrants.connect(); await settle();
  assert.equal(q.descriptorText, line);
  assert.equal(descriptorSummary(describeCollections([])), 'descriptor: none described by the browser');
});
