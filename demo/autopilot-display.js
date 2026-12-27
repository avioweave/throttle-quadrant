// autopilot-display.js - an on-screen autopilot display for the throttle quadrant.
//
// The quadrant has the autopilot's controls (the ALT / VS / HDG / CRS / IAS selector, the DEC / INC knob and the
// mode buttons, whose own lights show which modes are on) but no digital display. This draws one on the page: the
// five numbers the autopilot holds, left to right in the selector's printed top-to-bottom order (picture.js
// MODES_TOP_DOWN), with the one the selector points at framed. Look and digits follow the AvioWeave Multi Panel demo
// (https://github.com/lewismoten/avioweave-multi-panel, demo/picture.js, MIT, same author): red 7-segment digits on a
// black window.
//
//   drawDisplay(ctx, { selected: { ALT, VS, IAS, HDG, CRS }, mode: 'HDG' | null, powered: true, goAround: false })
//   displayHit(x, y)   -> { kind: 'mode', mode } | null   (click a readout to point the selector at it)
import { MODES_TOP_DOWN } from './picture.js';

export const DISPLAY_W = 660, DISPLAY_H = 120;

// How many digit cells each readout has, and how its value is written into them
const FORMAT = {
  ALT: { cells: 5, text: (v) => String(v) },
  VS: { cells: 5, text: (v) => (v < 0 ? '-' : '') + String(Math.abs(v)) },
  HDG: { cells: 3, text: (v) => String(v).padStart(3, '0') },
  CRS: { cells: 3, text: (v) => String(v).padStart(3, '0') },
  IAS: { cells: 3, text: (v) => String(v) },
};
export const READOUT_ORDER = [...MODES_TOP_DOWN];          // ALT, VS, HDG, CRS, IAS: same as the knob's list
const READOUTS = READOUT_ORDER.map((mode) => ({ mode, ...FORMAT[mode] }));
const DIGIT = { w: 20, h: 42, pitch: 25, t: 4 };
const WINDOW = { x: 12, y: 26, w: DISPLAY_W - 24, h: 82 };
const RED = '#ff4a2f', RED_OFF = '#331410', AMBER = '#ffa53a';
const PICK = '#ffd166';

// Where each readout sits: spread evenly across the window
const GAP = (WINDOW.w - READOUTS.reduce((n, r) => n + r.cells * DIGIT.pitch, 0)) / (READOUTS.length + 1);
const readoutBox = (i) => {
  let x = WINDOW.x + GAP;
  for (let k = 0; k < i; k++) x += READOUTS[k].cells * DIGIT.pitch + GAP;
  return { x: x - 8, y: WINDOW.y + 4, w: READOUTS[i].cells * DIGIT.pitch + 11, h: WINDOW.h - 8 };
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

  ctx.restore();
}

/** Display coordinates -> the readout there (click it to point the selector at that mode), or null. */
export function displayHit(x, y) {
  for (let i = 0; i < READOUTS.length; i++) { const b = readoutBox(i); if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: 'mode', mode: READOUTS[i].mode }; }
  return null;
}
/** The middle of a readout's digits, for tests: displayPoint('mode', 'HDG'). */
export function displayPoint(kind, name) {
  const b = readoutBox(READOUTS.findIndex((r) => r.mode === name));
  return [b.x + b.w / 2, b.y + b.h / 2 + 8];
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
