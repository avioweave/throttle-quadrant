// autopilot-display.js - an on-screen autopilot display for the throttle quadrant.
//
// The quadrant has the autopilot's controls (the IAS / CRS / HDG / VS / ALT selector, the DEC / INC knob and the
// HDG NAV APR REV ALT VS IAS AUTO PILOT buttons with their lights) but no display of its own. This draws one on the
// page: the five numbers the autopilot holds, the one the selector points at highlighted, and the eight mode lights.
// Look and digits follow the AvioWeave Multi Panel demo (https://github.com/lewismoten/avioweave-multi-panel,
// demo/picture.js, MIT, same author): red 7-segment digits on a black window, amber button caps, a white AP cap.
//
//   drawDisplay(ctx, { selected: { ALT, VS, IAS, HDG, CRS }, mode: 'HDG' | null, ap: { HDG: true, ... },
//                      powered: true, goAround: false })
//   displayHit(x, y)   -> { kind: 'mode', mode } | { kind: 'button', name } | null   (for clicks on the display)
export const DISPLAY_W = 660, DISPLAY_H = 172;

// The five readouts, left to right: label, how many digit cells, how the value is written into them
const READOUTS = [
  { mode: 'ALT', cells: 5, text: (v) => String(v) },
  { mode: 'VS', cells: 5, text: (v) => (v < 0 ? '-' : '') + String(Math.abs(v)) },
  { mode: 'IAS', cells: 3, text: (v) => String(v) },
  { mode: 'HDG', cells: 3, text: (v) => String(v).padStart(3, '0') },
  { mode: 'CRS', cells: 3, text: (v) => String(v).padStart(3, '0') },
];
const BUTTONS = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];
const DIGIT = { w: 20, h: 42, pitch: 25, t: 4 };
const WINDOW = { x: 12, y: 26, w: DISPLAY_W - 24, h: 82 };
const BTN = { y: 120, w: 72, h: 40, gap: 8 };
const RED = '#ff4a2f', RED_OFF = '#331410', AMBER = '#ffa53a', AMBER_OFF = '#4a3018', WHITE = '#f4f4ee', WHITE_OFF = '#4a4c50';
const PICK = '#ffd166';

// Where each readout sits: spread evenly across the window
const GAP = (WINDOW.w - READOUTS.reduce((n, r) => n + r.cells * DIGIT.pitch, 0)) / (READOUTS.length + 1);
const readoutBox = (i) => {
  let x = WINDOW.x + GAP;
  for (let k = 0; k < i; k++) x += READOUTS[k].cells * DIGIT.pitch + GAP;
  return { x: x - 8, y: WINDOW.y + 4, w: READOUTS[i].cells * DIGIT.pitch + 11, h: WINDOW.h - 8 };
};
const buttonBox = (i) => {
  const total = BUTTONS.length * BTN.w + (BUTTONS.length - 1) * BTN.gap;
  return { x: (DISPLAY_W - total) / 2 + i * (BTN.w + BTN.gap), y: BTN.y, w: BTN.w, h: BTN.h };
};

export function drawDisplay(ctx, view) {
  const on = !!view.powered;
  ctx.save();
  ctx.clearRect(0, 0, DISPLAY_W, DISPLAY_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#16191d'; roundRect(ctx, 0, 0, DISPLAY_W, DISPLAY_H, 14); ctx.fill();
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '600 11px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#8b949e';
  ctx.fillText('AUTOPILOT DISPLAY (on screen)', 14, 14);
  ctx.textAlign = 'right';
  if (view.goAround) { ctx.fillStyle = AMBER; ctx.font = '800 12px system-ui'; ctx.fillText('GO AROUND', DISPLAY_W - 14, 14); }
  else { ctx.fillText(on ? 'avionics ON (with the battery)' : 'avionics off: switch 1 BATTERY up', DISPLAY_W - 14, 14); }
  ctx.textAlign = 'center';

  // the black window with the five numbers; the selected one framed and its label bright
  ctx.fillStyle = '#050505'; roundRect(ctx, WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h, 8); ctx.fill();
  READOUTS.forEach((r, i) => {
    const b = readoutBox(i), picked = on && view.mode === r.mode;
    if (picked) { ctx.strokeStyle = PICK; ctx.lineWidth = 2; roundRect(ctx, b.x, b.y, b.w, b.h, 6); ctx.stroke(); }
    ctx.fillStyle = picked ? PICK : on ? '#c9a49c' : '#3a3f46'; ctx.font = `${picked ? 800 : 600} 12px system-ui`;
    ctx.fillText(r.mode, b.x + b.w / 2, b.y + 11);
    const text = on ? r.text(view.selected?.[r.mode] ?? 0).padStart(r.cells, ' ') : ' '.repeat(r.cells);
    for (let c = 0; c < r.cells; c++) digit(ctx, text[c], b.x + 8 + c * DIGIT.pitch, b.y + 24);
  });

  // the eight mode buttons: the cap glows when its light is on (AP white, the rest amber), as on the multi panel
  BUTTONS.forEach((name, i) => {
    const b = buttonBox(i), lit = on && !!view.ap?.[name], ap = name === 'AUTOPILOT';
    ctx.fillStyle = lit ? (ap ? WHITE : AMBER) : (ap ? WHITE_OFF : AMBER_OFF); roundRect(ctx, b.x, b.y, b.w, b.h, 5); ctx.fill();
    ctx.fillStyle = lit ? '#16191d' : '#c9d1d9'; ctx.font = '700 13px system-ui';
    ctx.fillText(ap ? 'AP' : name, b.x + b.w / 2, b.y + b.h / 2 + 1);
  });
  ctx.restore();
}

/** Display coordinates -> what is there: a readout (choose that mode) or a mode button. */
export function displayHit(x, y) {
  for (let i = 0; i < READOUTS.length; i++) { const b = readoutBox(i); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: 'mode', mode: READOUTS[i].mode }; }
  for (let i = 0; i < BUTTONS.length; i++) { const b = buttonBox(i); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: 'button', name: BUTTONS[i] }; }
  return null;
}
/** The middle of a readout or button, for tests: displayPoint('mode', 'HDG'), displayPoint('button', 'NAV'). */
export function displayPoint(kind, name) {
  const b = kind === 'mode' ? readoutBox(READOUTS.findIndex((r) => r.mode === name)) : buttonBox(BUTTONS.indexOf(name));
  return [b.x + b.w / 2, b.y + b.h / 2 + (kind === 'mode' ? 8 : 0)];
}

// 7-segment digit, segments a-g the usual way (a top, b top right, c bottom right, d bottom, e bottom left,
// f top left, g middle), as in the multi panel demo
const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
function digit(ctx, ch, x, y) {
  const lit = SEGMENTS[ch] ?? '', { w, h, t } = DIGIT;
  const seg = { a: [x + t, y, w - 2 * t, t], d: [x + t, y + h - t, w - 2 * t, t], g: [x + t, y + h / 2 - t / 2, w - 2 * t, t],
    f: [x, y + t, t, h / 2 - t], b: [x + w - t, y + t, t, h / 2 - t], e: [x, y + h / 2, t, h / 2 - t], c: [x + w - t, y + h / 2, t, h / 2 - t] };
  for (const [name, [sx, sy, sw, sh]] of Object.entries(seg)) { ctx.fillStyle = lit.includes(name) ? RED : RED_OFF; ctx.fillRect(sx, sy, sw, sh); }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
