// quadrants.js - finds throttle quadrants and keeps one ThrottleQuadrant per physical quadrant.
//
//   const quadrants = new ThrottleQuadrants();
//   button.onclick = async () => { const q = await quadrants.connect(); q.setLight('AUTOPILOT', true); };
//   quadrants.reconnect();     // on page load: reopens quadrants the site may already use, no clicks
//   quadrants.useGamepad();    // fallback without WebHID: levers + buttons 1-32, no lights
//
// Each quadrant is ONE HID device (levers, buttons and lights together), so one chooser pick = one quadrant.
// WebHID gives no serial number, so quadrants get the lowest free number (quadrant 1, 2 ...) in the order they
// open; quadrant.identify() lights everything on that one for 3 seconds.
//
// Events: 'connect' { quadrant }, 'disconnect' { quadrant }, 'error' { message }.
import { VENDOR_ID, PRODUCT_ID, OLD_VENDOR_ID, OLD_PRODUCT_ID } from './protocol.js';
import { ThrottleQuadrant } from './quadrant.js';
import { isQuadrantGamepad, gamepadFrame, frameKey } from './gamepad.js';

export const FILTERS = [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }, { vendorId: OLD_VENDOR_ID, productId: OLD_PRODUCT_ID }];
const isQuadrant = (d) => FILTERS.some((f) => d.vendorId === f.vendorId && d.productId === f.productId);

export class ThrottleQuadrants extends EventTarget {
  /**
   * @param {object} o  { hid (default navigator.hid; tests pass a mock), gamepads (default navigator; anything with
   *                      getGamepads()), levers, invert, leverStep (passed to every ThrottleQuadrant) }
   */
  constructor(o = {}) {
    super();
    this.hid = o.hid !== undefined ? o.hid : (globalThis.navigator?.hid || null);
    this.gamepads = o.gamepads !== undefined ? o.gamepads : (globalThis.navigator?.getGamepads ? globalThis.navigator : null);
    this.quadrantOptions = { levers: o.levers, invert: o.invert, leverStep: o.leverStep };
    this.quadrants = [];
    this.opening = new Set();                  // devices being opened right now (a plug-in event can race connect())
    if (this.hid) {
      // a quadrant the site was allowed to use is plugged in again: open it without a click
      this.hid.addEventListener('connect', (e) => { if (isQuadrant(e.device)) this._open(e.device).catch((err) => this._error(err.message)); });
      this.hid.addEventListener('disconnect', (e) => { this.quadrants.find((q) => q.hidDevice === e.device)?.close(); });
    }
  }

  /** What this browser can do: { hid, gamepad, secure } (WebHID needs Chrome or Edge, over https or localhost). */
  static support() {
    return { hid: !!globalThis.navigator?.hid, gamepad: !!globalThis.navigator?.getGamepads, secure: globalThis.isSecureContext !== false };
  }

  _emit(type, detail) { const e = new Event(type); e.detail = detail; this.dispatchEvent(e); }
  _error(message) { this._emit('error', { message }); }
  _freeNumber() { let n = 1; while (this.quadrants.some((q) => q.number === n)) n++; return n; }
  _add(q) {
    q.addEventListener('disconnect', () => { this.quadrants = this.quadrants.filter((x) => x !== q); this._emit('disconnect', { quadrant: q }); });
    this.quadrants.push(q);
    this._emit('connect', { quadrant: q });
    return q;
  }

  /** Shows the browser's chooser (call it from a click). Resolves with the new ThrottleQuadrant. */
  async connect() {
    if (!this.hid) throw new Error('This browser has no WebHID. Use Chrome or Edge on a computer, or useGamepad().');
    const devices = await this.hid.requestDevice({ filters: FILTERS });
    if (!devices.length) throw new DOMException('No quadrant was picked.', 'NotFoundError');
    const fresh = devices.filter((d) => !this.quadrants.some((q) => q.hidDevice === d));
    if (!fresh.length) throw new Error('That quadrant is already connected. Click Connect again and pick the other one in the list.');
    const opened = [];
    for (const d of fresh) opened.push(await this._open(d));
    return opened[0];
  }

  /** Reopens every quadrant the site is already allowed to use (no chooser, no click needed). */
  async reconnect() {
    if (!this.hid) return [];
    const out = [];
    for (const d of (await this.hid.getDevices()).filter(isQuadrant)) out.push(await this._open(d).catch((e) => { this._error(e.message); return null; }));
    return out.filter(Boolean);
  }

  async _open(device) {
    const known = this.quadrants.find((q) => q.hidDevice === device);
    if (known || this.opening.has(device)) return known;
    this.opening.add(device);
    try {
      const number = this._freeNumber();
      const q = new ThrottleQuadrant({ ...this.quadrantOptions, hidDevice: device, number, id: `quadrant ${number}` });
      await q.open();
      return this._add(q);
    } finally { this.opening.delete(device); }
  }

  /**
   * Fallback: watch the Gamepad API for quadrants (no chooser, no lights, buttons 1-32 only). A quadrant shows up
   * as a 'connect' event after the user first moves a lever or presses a button. Call stopGamepad() to end it.
   */
  useGamepad({ intervalMs = 16 } = {}) {
    if (!this.gamepads) throw new Error('This browser has no Gamepad API.');
    if (this._padTimer) {
      // already watching: forget quadrants the app closed, so the next poll offers them again
      for (const [index, entry] of this._pads) if (entry.quadrant.closed) this._pads.delete(index);
      return;
    }
    this._pads = new Map();                    // gamepad index -> { quadrant, key }
    const poll = () => {
      const list = [...(this.gamepads.getGamepads() || [])];
      for (const [index, entry] of this._pads) {
        if (!list[index] || !isQuadrantGamepad(list[index])) { this._pads.delete(index); entry.quadrant.close(); }
      }
      list.forEach((gp, index) => {
        if (!gp || !isQuadrantGamepad(gp)) return;
        let entry = this._pads.get(index);
        if (!entry) {
          const number = this._freeNumber();
          const q = new ThrottleQuadrant({ ...this.quadrantOptions, number, id: `quadrant ${number} (game controller)` });
          q.gamepadIndex = index;
          entry = { quadrant: q, key: '' };
          this._pads.set(index, entry);
          this._add(q);
        }
        if (entry.quadrant.closed) return;     // closed by the app: stays quiet until useGamepad() is called again
        const key = frameKey(gp);
        if (key !== entry.key) { entry.key = key; entry.quadrant.handleFrame(gamepadFrame(gp)); }
      });
    };
    this._padTimer = setInterval(poll, intervalMs);
    poll();
  }

  stopGamepad() {
    clearInterval(this._padTimer); this._padTimer = null;
    for (const { quadrant } of this._pads?.values() || []) quadrant.close();
    this._pads = new Map();
  }

  /** Disconnect one quadrant and drop the browser's permission for it (the next connect() shows the chooser). */
  async forget(quadrant) { await quadrant.forget(); }

  /** Disconnect every quadrant and drop every quadrant permission of this site (clean slate for testing). */
  async forgetAll() {
    for (const q of [...this.quadrants]) await q.forget();
    if (this.hid) for (const d of (await this.hid.getDevices()).filter(isQuadrant)) await d.forget?.();
  }
}
