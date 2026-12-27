// quadrant.js - one throttle quadrant: its six levers, its buttons and switches, and its lights.
//
// You normally don't create these yourself: ThrottleQuadrants (quadrants.js) finds the device and hands you one
// ThrottleQuadrant per physical quadrant. A quadrant gets its input in one of two ways:
//   - WebHID (the normal way): every button, switch and lever, AND the lights can be set.
//   - Gamepad API (fallback): levers and buttons 1-32 only (Chrome shows at most 32 buttons of a game
//     controller, so the 7 toggle switches, button 48 and lever 6's detent are missing), and no lights.
// Both are turned into the same "frame" ({ buttons: Set of pressed button numbers, axes: { X: 0..1, ... } }), so
// everything below works the same either way.
//
// Events (a ThrottleQuadrant is an EventTarget; every detail also has `quadrant`):
//   'lever'     { lever: 1-6, value: 0..1 }                 a lever moved (0 = one end, 1 = the other)
//   'detent'    { lever: 1-6, past: true | false }           a lever went back past its detent (or came forward)
//   'button'    { control: 'HDG' | 'GEAR_UP' | ..., number, pressed }   ANY button changed (see protocol.js);
//               a number the tables don't list arrives as control 'BUTTON_<number>'
//   'selector'  { mode: 'IAS' | 'CRS' | 'HDG' | 'VS' | 'ALT' }           the rotary selector moved
//   'knob'      { delta: +1 clockwise | -1 }                 one click of the autopilot knob (every rising edge
//                                                            of button 13 / 14, even a press that lasts one report)
//   'trim'      { delta: +1 nose up | -1 nose down }         one click of the trim wheel
//   'flaps'     { position: 'up' | 'center' | 'down' }       the spring-loaded flaps lever
//   'gear'      { position: 'up' | 'down' }                  the gear lever
//   'switch'    { switch: 1-7, position: 'up' | 'down' }     a toggle switch
//   'input'     { frame, state }                             every report (for testers and logs)
//   'disconnect', 'log', 'error' { message }
import {
  BUTTONS, LEVERS, SWITCHES, LIGHTS, LIGHT_BYTES, DEFAULT_LEVERS, BUTTON_BY_ID, BUTTON_BY_NUMBER,
  decodeButtons, buildLightReport, decodeLightReport, gearLights, findMovedAxis,
} from './protocol.js';
import { inputLayout, decodeInputReport, featureLength, describeCollections, descriptorSummary } from './hid-report.js';

// identify() lights everything except the red gear lights: red + green together makes amber, which one source
// warns might not be good for the lights.
const ALL_LIGHTS = Object.fromEntries(LIGHTS.map((l) => [l.name, !/^GEAR_.*_RED$/.test(l.name)]));

export class ThrottleQuadrant extends EventTarget {
  /**
   * @param {object} o  { hidDevice (WebHID) or gamepad: true, id, number,
   *                      levers: { 1: 'Y', ... } which axis each lever is, invert: { 1: true } flip a lever,
   *                      leverStep: smallest change that sends a 'lever' event (default 0.002) }
   */
  constructor(o = {}) {
    super();
    this.hidDevice = o.hidDevice || null;
    this.source = this.hidDevice ? 'hid' : 'gamepad';
    this.id = o.id || 'quadrant';
    this.number = o.number || 0;
    this.levers = { ...DEFAULT_LEVERS, ...(o.levers || {}) };
    this.invert = { ...(o.invert || {}) };
    this.leverStep = o.leverStep ?? 0.002;
    this.state = blankState();
    this.pulses = { KNOB_UP: 0, KNOB_DOWN: 0, TRIM_UP: 0, TRIM_DOWN: 0 };   // clicks counted so far (for testers)
    this.output = {};                           // lights the app asked for
    this.sent = null;                           // bytes of the last light report the quadrant accepted
    this.sending = false;
    this.userData = {};                         // free space for your app
    this._onReport = (e) => this.handleReport(e.reportId, new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
  }

  /** Lights can only be set over WebHID (the Gamepad API has no way to send them). */
  get canLight() { return this.source === 'hid'; }
  get connected() { return this.source === 'gamepad' ? !this.closed : !!this.hidDevice?.opened; }

  _emit(type, detail = {}) { const e = new Event(type); e.detail = { quadrant: this, ...detail }; this.dispatchEvent(e); }
  _log(message) { this._emit('log', { message }); }

  async open() {
    if (!this.hidDevice) return this;
    try { if (!this.hidDevice.opened) await this.hidDevice.open(); } catch (e) {
      throw new Error(`Could not open the quadrant (${e.message}). Quit any other program that uses it, unplug it, plug it back in and try again.`);
    }
    this.layout = inputLayout(this.hidDevice.collections);
    // what the device's own description declares, as one plain line for testers (from collections only: no I/O)
    this.descriptor = describeCollections(this.hidDevice.collections);
    this.descriptorText = descriptorSummary(this.descriptor);
    this.featureBytes = featureLength(this.hidDevice.collections, 0) || LIGHT_BYTES;
    this.hidDevice.addEventListener('inputreport', this._onReport);
    const counts = [...this.layout.values()].map((r) => `${r.fields.filter((f) => f.kind !== 'axis').length} buttons, ${r.fields.filter((f) => f.kind === 'axis').length} axes`);
    this._log(`open: ${this.hidDevice.productName || 'throttle quadrant'}; reports: ${counts.join(' / ') || 'none described'}; light report ${this.featureBytes} bytes`);
    this.sent = null;
    this._flush();                              // all lights off, so leftovers from another program go away
    return this;
  }

  // ---------------------------------------------------------------- input
  /** A raw WebHID input report (report id + bytes after it). */
  handleReport(reportId, bytes) {
    const frame = decodeInputReport(this.layout || new Map(), reportId, bytes);
    if (frame) this.handleFrame(frame, bytes);
    else this._log(`report id ${reportId} is not in the device's description; ignored`);
  }

  /** A decoded frame: { buttons: Set of pressed button numbers, axes: { X: 0..1, ... } } (from HID or a gamepad). */
  handleFrame(frame, bytes = null) {
    const old = this.state;
    const now = decodeButtons(frame.buttons);
    const levers = {};
    for (const n of LEVERS) {
      const v = frame.axes[this.levers[n]];
      levers[n] = v === undefined ? null : (this.invert[n] ? 1 - v : v);
    }
    this.state = { ...now, pressed: new Set(frame.buttons), axes: { ...frame.axes }, levers };
    this._emit('input', { frame, bytes, state: this.state });

    for (const b of BUTTONS) {
      const was = old.pressed.has(b.number), is = frame.buttons.has(b.number);
      if (was !== is) this._emit('button', { control: b.id, number: b.number, pressed: is });
    }
    // a button number the tables don't list (the descriptor may declare more than 48): still report it
    for (const n of new Set([...old.pressed, ...frame.buttons])) {
      if (BUTTON_BY_NUMBER[n]) continue;
      const was = old.pressed.has(n), is = frame.buttons.has(n);
      if (was !== is) this._emit('button', { control: `BUTTON_${n}`, number: n, pressed: is });
    }
    if (now.selector && now.selector !== old.selector) this._emit('selector', { mode: now.selector });
    if (now.gear && now.gear !== old.gear) this._emit('gear', { position: now.gear });
    if (now.flaps !== old.flaps) this._emit('flaps', { position: now.flaps });
    for (const n of SWITCHES) if (now.switches[n] && now.switches[n] !== old.switches[n]) this._emit('switch', { switch: n, position: now.switches[n] });
    for (const n of LEVERS) if (now.pastDetent[n] !== old.pastDetent[n]) this._emit('detent', { lever: n, past: now.pastDetent[n] });
    for (const n of LEVERS) {
      const v = levers[n], o = old.levers[n];
      if (v !== null && (o === null || Math.abs(v - o) >= this.leverStep)) this._emit('lever', { lever: n, value: v });
      else if (v !== null) this.state.levers[n] = o;   // tiny jitter: keep the last reported value
    }
    // The knob and the trim wheel send a short press per click, often lasting a single report. Count every rising
    // edge (pressed now, not pressed in the report before), once per report, and each direction on its own: a
    // report where both directions start (a fast back-and-forth) gives two events, not a +1 and -1 that cancel out.
    for (const [id, type, delta] of [['KNOB_UP', 'knob', 1], ['KNOB_DOWN', 'knob', -1], ['TRIM_UP', 'trim', 1], ['TRIM_DOWN', 'trim', -1]]) {
      const n = BUTTON_BY_ID[id].number;
      if (frame.buttons.has(n) && !old.pressed.has(n)) { this.pulses[id]++; this._emit(type, { delta }); }
    }
  }

  // ---------------------------------------------------------------- lever setup
  /** Say which axis a lever moves ('X', 'Y', 'Z', 'Rx', 'Ry', 'Rz', ...), and whether to flip it. */
  setLeverAxis(lever, axis, invert = this.invert[lever] || false) {
    this.levers[lever] = axis;
    this.invert[lever] = !!invert;
    this.state.levers[lever] = null;            // next frame reports the lever fresh
  }

  /**
   * "Teach" a lever: resolves with the axis that moves while the user moves that lever (and remembers it).
   * Ask the user to move only that lever, all the way. Rejects after `timeoutMs`.
   */
  learnLever(lever, { timeoutMs = 20000, min = 0.25 } = {}) {
    const start = { ...this.state.axes };
    return new Promise((resolve, reject) => {
      const onInput = () => {
        for (const k of Object.keys(this.state.axes)) if (!(k in start)) start[k] = this.state.axes[k];
        const axis = findMovedAxis(start, this.state.axes, min);
        if (!axis) return;
        done(); this.setLeverAxis(lever, axis); resolve(axis);
      };
      const timer = setTimeout(() => { done(); reject(new Error(`Lever ${lever}: no axis moved in ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
      const done = () => { clearTimeout(timer); this.removeEventListener('input', onInput); };
      this.addEventListener('input', onInput);
    });
  }

  // ---------------------------------------------------------------- lights
  /** Turn one light on or off by name (see LIGHTS in protocol.js), e.g. setLight('LOW_VOLTS', true). */
  setLight(name, on) { this.setLights({ [name]: on }); }
  /** Set several lights at once: { HDG: true, DOOR: false } (lights not listed keep their state). */
  setLights(map) {
    buildLightReport(map);                      // throws now on a typo, not later inside the USB queue
    const t = this._target();
    for (const [k, v] of Object.entries(map)) t[k] = !!v;
    this._flush();
  }
  /** Gear lights by color: { left: 'green', nose: 'red', right: 'off' } ('amber' = red + green together). */
  setGear(colors) { this.setLights(gearLights(colors)); }
  /** Every light off. */
  clear() { const t = this._target(); for (const k of Object.keys(t)) t[k] = false; this._flush(); }
  /** What the quadrant shows now (decoded from the last report it accepted), for on-page mirrors. */
  get shown() { return this.sent ? decodeLightReport(this.sent) : null; }
  // While identify() flashes the lights, app updates are kept aside and shown when it ends.
  _target() { return this._identifyTimer ? this._keep : this.output; }

  /** Light everything (gear lights green) for `ms`, to see which quadrant is which (or that the lights work at all). */
  identify(ms = 3000) {
    if (!this._identifyTimer) this._keep = this.output;
    this.output = { ...ALL_LIGHTS };
    this._flush();
    clearTimeout(this._identifyTimer);
    this._identifyTimer = setTimeout(() => { this._identifyTimer = null; this.output = this._keep; this._flush(); }, ms);
  }

  // One report on its way at a time; anything set meanwhile goes next (newest wins); an unchanged report is not
  // sent again, so apps can call setLights() every frame for free.
  async _flush() {
    if (!this.canLight || this.sending || !this.connected) return;
    const report = buildLightReport(this.output);
    if (this.sent && report.every((b, i) => b === this.sent[i])) return;
    this.sending = true;
    try {
      // as many bytes as the descriptor says (the sources send 4 after report id 0), padded with zeros
      const data = new Uint8Array(Math.max(this.featureBytes || LIGHT_BYTES, LIGHT_BYTES));
      data.set(report);
      await this.hidDevice.sendFeatureReport(0, data);
      this.sent = report;
    } catch (e) {
      this.sent = null;
      this._emit('error', { message: `Could not set the lights (${e.message})` });
      this.sending = false;
      return;
    }
    this.sending = false;
    this._flush();
  }

  /** Resolves when every light change so far has reached the quadrant (handy in tests). */
  async settled() { while (this.sending) await new Promise((r) => setTimeout(r, 1)); }

  async close() {
    if (this.closed) return;                    // a forget() and an unplug event can both arrive
    this.closed = true;
    clearTimeout(this._identifyTimer);
    if (this.hidDevice) {
      this.hidDevice.removeEventListener('inputreport', this._onReport);
      try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch { /* already gone */ }
    }
    this._emit('disconnect');
  }

  /** Close, and make the browser forget the permission, so the next connect() shows the chooser again. */
  async forget() { await this.close(); await this.hidDevice?.forget?.(); }
}

function blankState() {
  const s = decodeButtons(new Set());
  return { ...s, flaps: 'center', pressed: new Set(), axes: {}, levers: Object.fromEntries(LEVERS.map((n) => [n, null])) };
}
