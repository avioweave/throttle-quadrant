// gamepad.js - read the quadrant as an ordinary game controller (the browser's Gamepad API), the fallback when
// WebHID is missing (Firefox, Safari) or not allowed. Pure helpers; ThrottleQuadrants.useGamepad() polls them.
//
// Limits of this path (why WebHID is the normal way):
//   - Chrome shows at most 32 buttons per controller (Chromium's Gamepad::kButtonsLengthCap = 32), so buttons 33-48
//     (lever 6's detent, all 7 toggle switches, lever 4's second button) never arrive.
//   - The Gamepad API can't send anything to a device, so the lights stay dark.
//   - Browsers only reveal a controller after you press one of its buttons or move a lever (privacy rule).

// Chromium gives a controller's axes fixed places by HID usage: X = axes[0], Y = 1, Z = 2, Rx = 3, Ry = 4, Rz = 5
// (gamepad_device_mac.mm and the Windows raw-input code compute "usage - 0x30"). Linux numbers only the axes that
// exist, which is the same order when a device has all six, as the sources say this one does. Not yet checked on
// a real quadrant.
export const GAMEPAD_AXES = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz', 'Slider', 'Dial', 'Wheel'];

/** Is this Gamepad the quadrant? Chrome's id reads like "Bravo Throttle Quadrant (Vendor: 294b Product: 1901)". */
export function isQuadrantGamepad(gp) {
  const s = String(gp?.id || '').toLowerCase();
  return (s.includes('294b') && s.includes('1901')) || /bravo throttle/.test(s);
}

/** Gamepad -> the same frame the HID path makes: { buttons: Set of 1-based numbers, axes: { X: 0..1, ... } }. */
export function gamepadFrame(gp) {
  const buttons = new Set();
  gp.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) buttons.add(i + 1); });
  const axes = {};
  gp.axes.forEach((v, i) => { if (GAMEPAD_AXES[i]) axes[GAMEPAD_AXES[i]] = Math.min(1, Math.max(0, (v + 1) / 2)); });
  return { buttons, axes };
}

/** Cheap "did anything change" check, so we only decode frames that differ. */
export function frameKey(gp) {
  return gp.buttons.map((b) => (b.pressed ? 1 : 0)).join('') + '|' + gp.axes.map((v) => v.toFixed(3)).join(',');
}
