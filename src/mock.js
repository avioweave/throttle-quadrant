// mock.js - pretend throttle quadrants, for tests and for trying a page without hardware.
//
// Each one imitates what the library sees from a real quadrant: one HID device that describes its reports (a
// MADE-UP descriptor: six 12-bit axes in 16-bit fields and 48 one-bit buttons; the real descriptor has not been
// read yet), sends input reports when something moves, and accepts the 4-byte light report. It can also pose as
// a game controller for the Gamepad API path (first 32 buttons only, like Chrome).
//
//   const bus = createMockQuadrants(1);
//   const quadrants = new ThrottleQuadrants({ hid: bus.hid, gamepads: bus.gamepads });
//   const q = await quadrants.connect();               // the "chooser" hands out the quadrants in order
//   bus.quadrants[0].setLever(1, 0.8); bus.quadrants[0].click('AUTOPILOT'); bus.quadrants[0].gear('up');
//   bus.quadrants[0].lights   -> { HDG: false, ..., AUTOPILOT: true, ... } (what the real lights would show)
import {
  VENDOR_ID, PRODUCT_ID, BUTTON_BY_ID, BUTTON_BY_NUMBER, SELECTOR_MODES, DEFAULT_LEVERS, LIGHT_BYTES, decodeLightReport,
} from './protocol.js';
import { GAMEPAD_AXES } from './gamepad.js';

const event = (type, props) => Object.assign(new Event(type), props);
const AXES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'];
const MAX = 4095;
const REPORT_ID = 1;
const usage = (pageId, id) => (pageId << 16) | id;

// What Chrome would show in HIDDevice.collections for that made-up layout.
function collections(featureBytes) {
  return [{
    usagePage: 0x01, usage: 0x04, type: 1, children: [],
    inputReports: [{ reportId: REPORT_ID, items: [
      { usages: AXES.map((_, i) => usage(0x01, 0x30 + i)), reportSize: 16, reportCount: 6, logicalMinimum: 0, logicalMaximum: MAX },
      { isRange: true, usageMinimum: usage(0x09, 1), usageMaximum: usage(0x09, 48), reportSize: 1, reportCount: 48, logicalMinimum: 0, logicalMaximum: 1 },
      { isConstant: true, reportSize: 1, reportCount: 16 },
    ] }],
    featureReports: [{ reportId: 0, items: [{ usages: [usage(0xff00, 1)], reportSize: 8, reportCount: featureBytes }] }],
  }];
}

function makeMock(opts, index) {
  const pressed = new Set();
  const axes = Object.fromEntries(AXES.map((a) => [a, 0]));
  const reports = [];                                  // every light report the page sent, newest last
  const num = (b) => (typeof b === 'number' ? b : BUTTON_BY_ID[b]?.number);
  const set = (b, on) => { const n = num(b); if (!n) throw new Error(`mock: unknown button ${b}`); if (on) pressed.add(n); else pressed.delete(n); };
  // where the quadrant starts: selector on ALT, gear down, every switch down
  set('SELECT_ALT', true); set('GEAR_DOWN', true);
  for (let n = 1; n <= 7; n++) set(`SWITCH${n}_DOWN`, true);
  let revealed = false;                                // the Gamepad API hides a controller until first input

  const hidDevice = new EventTarget();
  Object.assign(hidDevice, {
    vendorId: VENDOR_ID, productId: PRODUCT_ID, productName: 'Throttle quadrant (mock)', opened: false,
    collections: opts.noDescriptor ? [] : collections(opts.featureBytes || LIGHT_BYTES),
    async open() { if (opts.failOpen) throw new DOMException('Failed to open the device.', 'NotAllowedError'); this.opened = true; if (!opts.quietOnOpen) setTimeout(send, 0); },
    async close() { this.opened = false; },
    async sendFeatureReport(reportId, data) {
      if (!this.opened) throw new DOMException('The device must be opened first.', 'InvalidStateError');
      if (opts.failFeature) throw new DOMException('Failed to write the feature report.', 'NotAllowedError');
      const u8 = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength ?? data.length);
      reports.push({ reportId, bytes: u8.slice() });
      await new Promise((r) => setTimeout(r, opts.writeMs ?? 0));   // a real USB write takes a moment
    },
  });
  const bytes = () => {
    const u8 = new Uint8Array(20);
    AXES.forEach((a, i) => { const v = Math.round(axes[a] * MAX); u8[i * 2] = v & 0xff; u8[i * 2 + 1] = v >> 8; });
    for (const n of pressed) if (n >= 1 && n <= 48) u8[12 + ((n - 1) >> 3)] |= 1 << ((n - 1) & 7);
    return u8;
  };
  function send() {
    revealed = true;
    if (!hidDevice.opened) return;
    const u8 = bytes();
    hidDevice.dispatchEvent(event('inputreport', { device: hidDevice, reportId: REPORT_ID, data: new DataView(u8.buffer) }));
  }
  const pulse = (b) => { set(b, true); send(); set(b, false); send(); };

  return {
    hidDevice, reports, index,
    get bytes() { return bytes(); },
    get pressed() { return new Set(pressed); },
    get axes() { return { ...axes }; },
    /** what the real lights would show from the last light report (null before the first) */
    get lights() { const r = reports[reports.length - 1]; return r ? decodeLightReport(r.bytes) : null; },
    press(b) { set(b, true); send(); },
    release(b) { set(b, false); send(); },
    click(b) { this.press(b); this.release(b); },
    isPressed(b) { return pressed.has(num(b)); },
    /** move an axis by its HID name ('X', 'Rz' ...) to 0..1 */
    axis(name, value) { axes[name] = Math.min(1, Math.max(0, value)); send(); },
    /** move lever 1-6 to 0..1 (uses the default lever -> axis table, which the mock simply assumes is right) */
    setLever(n, value) { this.axis(DEFAULT_LEVERS[n], value); },
    /** pull a lever back past its detent (true) or bring it forward again (false) */
    detent(n, past) { this.hold(n === 6 ? 33 : 23 + n, past); },
    hold(b, on) { set(b, on); send(); },
    setSelector(mode) { for (const m of SELECTOR_MODES) set('SELECT_' + m, m === mode); send(); },
    /** steps > 0 = clockwise; one report with the button pressed, then one without, per click */
    turnKnob(steps = 1) { for (let i = 0; i < Math.abs(steps); i++) pulse(steps > 0 ? 'KNOB_UP' : 'KNOB_DOWN'); },
    /** steps > 0 = nose up */
    trim(steps = 1) { for (let i = 0; i < Math.abs(steps); i++) pulse(steps > 0 ? 'TRIM_UP' : 'TRIM_DOWN'); },
    /** 'up' | 'down' | 'center' (the lever springs back to center when let go) */
    flaps(position) { set('FLAPS_UP', position === 'up'); set('FLAPS_DOWN', position === 'down'); send(); },
    gear(position) { set('GEAR_UP', position === 'up'); set('GEAR_DOWN', position === 'down'); send(); },
    setSwitch(n, position) { set(`SWITCH${n}_UP`, position === 'up'); set(`SWITCH${n}_DOWN`, position === 'down'); send(); },
    switchPosition(n) { return pressed.has(num(`SWITCH${n}_UP`)) ? 'up' : 'down'; },
    /** send any raw input report bytes */
    raw(u8, reportId = REPORT_ID) { if (hidDevice.opened) hidDevice.dispatchEvent(event('inputreport', { device: hidDevice, reportId, data: new DataView(new Uint8Array(u8).buffer) })); },
    /** this quadrant as the Gamepad API would show it (Chrome: 32 buttons at most), or null before first input */
    asGamepad() {
      if (!revealed) return null;
      return {
        id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)', index, connected: true, mapping: '',
        buttons: Array.from({ length: 32 }, (_, i) => ({ pressed: pressed.has(i + 1), value: pressed.has(i + 1) ? 1 : 0 })),
        axes: GAMEPAD_AXES.slice(0, 6).map((a) => axes[a] * 2 - 1),
      };
    },
    names: BUTTON_BY_NUMBER,
  };
}

/**
 * n pretend quadrants behind one pretend navigator.hid (and a pretend navigator.getGamepads()).
 * opts: { failOpen, failFeature, noDescriptor, quietOnOpen, featureBytes, writeMs }
 */
export function createMockQuadrants(n = 1, opts = {}) {
  const mocks = Array.from({ length: n }, (_, i) => makeMock(opts, i));
  const hid = new EventTarget();
  const granted = new Set();
  const ok = (filters) => filters?.some((f) => f.vendorId === VENDOR_ID && f.productId === PRODUCT_ID);
  for (const m of mocks) {
    m.hidDevice.forget = async () => { await m.hidDevice.close(); granted.delete(m); };
    m.unplug = () => { m.hidDevice.opened = false; m.gone = true; hid.dispatchEvent(event('disconnect', { device: m.hidDevice })); };
    m.plugIn = () => { m.gone = false; if (granted.has(m)) hid.dispatchEvent(event('connect', { device: m.hidDevice })); };
  }
  // The real chooser lets the user pick one device; here it hands out the first one not granted yet, or the first
  // one that is not open (the real chooser also lists devices allowed before).
  let forced = null;
  hid.requestDevice = async ({ filters }) => {
    if (forced !== null) { const m = mocks[forced]; forced = null; granted.add(m); return [m.hidDevice]; }
    const m = ok(filters) && (mocks.find((x) => !granted.has(x)) || mocks.find((x) => !x.hidDevice.opened));
    if (!m) return [];                                 // the user closed the chooser
    granted.add(m); return [m.hidDevice];
  };
  hid.getDevices = async () => mocks.filter((m) => granted.has(m)).map((m) => m.hidDevice);
  const gamepads = { getGamepads: () => mocks.map((m) => (m.gone ? null : m.asGamepad())) };
  return { hid, gamepads, quadrants: mocks, pickNext(i) { forced = i; } };
}
