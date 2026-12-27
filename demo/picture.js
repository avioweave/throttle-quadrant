// picture.js - a simple 2D picture of the throttle quadrant (not to scale, layout approximate) that mirrors what
// the library reports (levers, switches, buttons) and what the quadrant was last sent (lights).
// hitTest() turns a click on the picture into a control, so the demo can drive pretend quadrants with the mouse.
export const PICTURE_W = 900, PICTURE_H = 615;

const AP_NAMES = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];
const SELECTOR = { x: 80, y: 95, labelR: 58, r: 26 };
const MODE_ANGLES = { IAS: 200, CRS: 235, HDG: 270, VS: 305, ALT: 340 };
const KNOB = { x: 190, y: 95, r: 36 };
const AP = { x: 266, y: 62, w: 64, h: 58, gap: 76 };
export const ANNUNCIATOR_ROWS = [
  ['MASTER_WARNING', 'ENGINE_FIRE', 'LOW_OIL_PRESSURE', 'LOW_FUEL_PRESSURE', 'ANTI_ICE', 'STARTER_ENGAGED', 'APU'],
  ['MASTER_CAUTION', 'VACUUM', 'LOW_HYD_PRESSURE', 'AUX_FUEL_PUMP', 'PARKING_BRAKE', 'LOW_VOLTS', 'DOOR'],
];
const WARNING = new Set(['MASTER_WARNING', 'ENGINE_FIRE']);           // red; the rest amber
const ANN = { x: 33, y: 172, w: 114, h: 42, gap: 6 };
const SW = { x: 48, y: 292, w: 54, h: 70, gap: 122 };
const GEAR = { x: 30, y: 440, w: 70, h: 150 };
const GEAR_LIGHTS = { x: 128, ys: [460, 510, 560], names: ['LEFT', 'NOSE', 'RIGHT'] };
const FLAPS = { x: 170, y: 440, w: 60, h: 150 };
const LEVER = { x: 300, gap: 82, top: 445, bottom: 550, detentTop: 560, detentBottom: 593, half: 26 };
const TRIM = { x: 790, y: 440, w: 70, h: 150 };

const at = (deg, r) => [SELECTOR.x + Math.cos(deg * Math.PI / 180) * r, SELECTOR.y + Math.sin(deg * Math.PI / 180) * r];
const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const apBox = (i) => ({ x: AP.x + i * AP.gap, y: AP.y, w: AP.w, h: AP.h });
const swBox = (i) => ({ x: SW.x + i * SW.gap, y: SW.y, w: SW.w, h: SW.h });
const leverX = (n) => LEVER.x + (n - 1) * LEVER.gap;
const leverY = (v) => LEVER.bottom - v * (LEVER.bottom - LEVER.top);       // value 1 = pushed all the way forward (up)

/**
 * Draw the quadrant.
 * view: { state: quadrant.state, shown: lights { NAME: bool } | null, canLight, trimTurns, flaps (notches, 0-3),
 *         switchLabels { 1: 'BATTERY' }, leverLabels { 1: 'throttle' }, leverColors { 1: '#111' } }
 */
export function drawPicture(ctx, view) {
  const st = view.state || {};
  const lit = view.shown || {};
  const pressed = st.pressed || new Set();
  const btn = st.buttons || {};
  ctx.save();
  ctx.fillStyle = '#16191d'; roundRect(ctx, 0, 0, PICTURE_W, PICTURE_H, 18); ctx.fill();
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  // --- autopilot row: selector, knob, eight buttons with their lights
  label(ctx, 'AUTOPILOT', 20, 20, 'left');
  for (const [mode, deg] of Object.entries(MODE_ANGLES)) {
    const [x, y] = at(deg, SELECTOR.labelR);
    ctx.fillStyle = st.selector === mode ? '#ffd166' : '#8b949e';
    ctx.font = `${st.selector === mode ? 700 : 500} 13px system-ui, sans-serif`;
    ctx.fillText(mode, x, y);
  }
  circle(ctx, SELECTOR.x, SELECTOR.y, SELECTOR.r, '#2b3036', '#4a515a');
  if (st.selector) {
    const [px, py] = at(MODE_ANGLES[st.selector], SELECTOR.r - 4);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(SELECTOR.x, SELECTOR.y); ctx.lineTo(px, py); ctx.stroke();
  } else { ctx.fillStyle = '#8b949e'; ctx.font = '12px system-ui'; ctx.fillText('?', SELECTOR.x, SELECTOR.y); }
  circle(ctx, KNOB.x, KNOB.y, KNOB.r, '#2b3036', '#4a515a');
  ctx.fillStyle = '#8b949e'; ctx.font = '600 20px system-ui';
  ctx.fillText('−', KNOB.x - 16, KNOB.y); ctx.fillText('+', KNOB.x + 16, KNOB.y);
  ctx.strokeStyle = '#4a515a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(KNOB.x, KNOB.y - KNOB.r); ctx.lineTo(KNOB.x, KNOB.y + KNOB.r); ctx.stroke();
  AP_NAMES.forEach((name, i) => {
    const b = apBox(i);
    ctx.fillStyle = btn[name] ? '#3d444d' : '#262b31'; roundRect(ctx, b.x, b.y, b.w, b.h, 6); ctx.fill();
    ctx.strokeStyle = '#4a515a'; ctx.stroke();
    ctx.fillStyle = lit[name] ? '#6dff86' : '#1e3323'; roundRect(ctx, b.x + 8, b.y + 6, b.w - 16, 8, 3); ctx.fill();
    ctx.fillStyle = '#e6edf3'; ctx.font = '600 12px system-ui';
    ctx.fillText(name === 'AUTOPILOT' ? 'AUTO PILOT' : name, b.x + b.w / 2, b.y + 36);
  });

  // --- annunciator panel: 14 warning lights (red for the two warnings, amber for the cautions)
  label(ctx, 'ANNUNCIATOR PANEL', 20, ANN.y - 12, 'left');
  ANNUNCIATOR_ROWS.forEach((row, r) => row.forEach((name, c) => {
    const x = ANN.x + c * (ANN.w + ANN.gap), y = ANN.y + r * (ANN.h + ANN.gap), on = !!lit[name];
    ctx.fillStyle = on ? (WARNING.has(name) ? '#ff4a2f' : '#ffb000') : '#24211a'; roundRect(ctx, x, y, ANN.w, ANN.h, 4); ctx.fill();
    ctx.fillStyle = on ? '#111' : '#6b6455'; ctx.font = '700 11px system-ui';
    const words = name.replace(/_/g, ' ').split(' ');
    const half = Math.ceil(words.length / 2);
    if (words.length > 2) { ctx.fillText(words.slice(0, half).join(' '), x + ANN.w / 2, y + 14); ctx.fillText(words.slice(half).join(' '), x + ANN.w / 2, y + 29); }
    else ctx.fillText(words.join(' '), x + ANN.w / 2, y + ANN.h / 2);
  }));
  if (!view.canLight) { ctx.fillStyle = '#8b949e'; ctx.font = '12px system-ui'; ctx.fillText('(lights need WebHID: the game controller path cannot set them)', PICTURE_W / 2, ANN.y + 2 * ANN.h + 14); }

  // --- seven toggle switches
  for (let i = 0; i < 7; i++) {
    const b = swBox(i), pos = st.switches?.[i + 1];
    ctx.fillStyle = '#262b31'; roundRect(ctx, b.x, b.y, b.w, b.h, 6); ctx.fill();
    ctx.strokeStyle = '#4a515a'; ctx.stroke();
    const cy = pos === 'up' ? b.y + 16 : pos === 'down' ? b.y + b.h - 16 : b.y + b.h / 2;
    ctx.strokeStyle = pos ? '#c9d1d9' : '#555'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(b.x + b.w / 2, b.y + b.h / 2); ctx.lineTo(b.x + b.w / 2, cy); ctx.stroke();
    circle(ctx, b.x + b.w / 2, cy, 7, pos ? '#e6edf3' : '#555', null);
    ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
    ctx.fillText(`${i + 1} ${view.switchLabels?.[i + 1] || ''}`.trim(), b.x + b.w / 2, b.y + b.h + 12);
  }

  // --- gear lever and the three gear lights
  ctx.fillStyle = '#262b31'; roundRect(ctx, GEAR.x, GEAR.y, GEAR.w, GEAR.h, 8); ctx.fill();
  const gy = st.gear === 'up' ? GEAR.y + 28 : st.gear === 'down' ? GEAR.y + GEAR.h - 28 : GEAR.y + GEAR.h / 2;
  ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(GEAR.x + GEAR.w / 2, GEAR.y + GEAR.h / 2); ctx.lineTo(GEAR.x + GEAR.w / 2, gy); ctx.stroke();
  circle(ctx, GEAR.x + GEAR.w / 2, gy, 16, '#e6edf3', '#8b949e');
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText('GEAR UP', GEAR.x + GEAR.w / 2, GEAR.y - 8); ctx.fillText('DOWN', GEAR.x + GEAR.w / 2, GEAR.y + GEAR.h + 12);
  GEAR_LIGHTS.names.forEach((g, i) => {
    const green = lit[`GEAR_${g}_GREEN`], red = lit[`GEAR_${g}_RED`];
    const color = green && red ? '#ffb000' : green ? '#6dff86' : red ? '#ff4a2f' : '#2a2f35';
    circle(ctx, GEAR_LIGHTS.x, GEAR_LIGHTS.ys[i], 13, color, '#4a515a');
    ctx.fillStyle = '#8b949e'; ctx.fillText(g[0], GEAR_LIGHTS.x + 22, GEAR_LIGHTS.ys[i]);
  });

  // --- flaps lever (springs back to the middle) with the pretend airplane's flap notches
  ctx.fillStyle = '#262b31'; roundRect(ctx, FLAPS.x, FLAPS.y, FLAPS.w, FLAPS.h, 8); ctx.fill();
  const fy = st.flaps === 'up' ? FLAPS.y + 25 : st.flaps === 'down' ? FLAPS.y + FLAPS.h - 25 : FLAPS.y + FLAPS.h / 2;
  ctx.fillStyle = '#e6edf3'; roundRect(ctx, FLAPS.x + 8, fy - 9, FLAPS.w - 16, 18, 4); ctx.fill();
  ctx.fillStyle = '#8b949e'; ctx.fillText('FLAPS', FLAPS.x + FLAPS.w / 2, FLAPS.y - 8);
  if (view.flaps !== undefined) ctx.fillText(`notch ${view.flaps}`, FLAPS.x + FLAPS.w / 2, FLAPS.y + FLAPS.h + 12);

  // --- six levers: track, handle, and the "past the detent" zone at the bottom
  for (let n = 1; n <= 6; n++) {
    const x = leverX(n), v = st.levers?.[n];
    ctx.fillStyle = '#0d1014'; roundRect(ctx, x - 5, LEVER.top - 6, 10, LEVER.bottom - LEVER.top + 12, 4); ctx.fill();
    const past = st.pastDetent?.[n];
    ctx.fillStyle = past ? '#ffd166' : '#24211a'; roundRect(ctx, x - LEVER.half, LEVER.detentTop, LEVER.half * 2, LEVER.detentBottom - LEVER.detentTop, 4); ctx.fill();
    ctx.fillStyle = past ? '#111' : '#6b6455'; ctx.font = '600 10px system-ui'; ctx.fillText('DETENT', x, (LEVER.detentTop + LEVER.detentBottom) / 2);
    if (v !== null && v !== undefined) {
      const y = leverY(v);
      ctx.fillStyle = view.leverColors?.[n] || '#9aa4ae'; roundRect(ctx, x - 22, y - 10, 44, 20, 5); ctx.fill();
      ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.fillStyle = '#e6edf3'; ctx.font = '700 13px system-ui'; ctx.fillText(String(n), x, LEVER.top - 38);
    ctx.fillStyle = '#8b949e'; ctx.font = '11px system-ui';
    ctx.fillText(view.leverLabels?.[n] || '', x, LEVER.top - 23);
    ctx.fillText(v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`, x + 36, LEVER.bottom - 4);
  }

  // --- trim wheel: ridges move as it turns
  ctx.fillStyle = '#262b31'; roundRect(ctx, TRIM.x, TRIM.y, TRIM.w, TRIM.h, 10); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(TRIM.x, TRIM.y, TRIM.w, TRIM.h); ctx.clip();
  const off = (((view.trimTurns || 0) * 6) % 16 + 16) % 16;
  ctx.strokeStyle = '#4a515a'; ctx.lineWidth = 3;
  for (let y = TRIM.y - 16 + off; y < TRIM.y + TRIM.h + 16; y += 16) { ctx.beginPath(); ctx.moveTo(TRIM.x + 12, y); ctx.lineTo(TRIM.x + TRIM.w - 12, y); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText('TRIM ▲ nose dn', TRIM.x + TRIM.w / 2, TRIM.y - 8); ctx.fillText('▼ nose up', TRIM.x + TRIM.w / 2, TRIM.y + TRIM.h + 12);
  ctx.restore();
}

/** Picture coordinates -> which control is there (or null). */
export function hitTest(x, y) {
  for (const [mode, deg] of Object.entries(MODE_ANGLES)) {
    const [lx, ly] = at(deg, SELECTOR.labelR);
    if (Math.hypot(x - lx, y - ly) < 20) return { kind: 'selector', mode };
  }
  if (Math.hypot(x - KNOB.x, y - KNOB.y) <= KNOB.r) return { kind: 'knob', delta: x < KNOB.x ? -1 : +1 };
  for (let i = 0; i < AP_NAMES.length; i++) if (inBox(apBox(i), x, y)) return { kind: 'button', name: AP_NAMES[i] };
  for (let i = 0; i < 7; i++) if (inBox(swBox(i), x, y)) return { kind: 'switch', n: i + 1 };
  if (inBox(GEAR, x, y)) return { kind: 'gear', position: y < GEAR.y + GEAR.h / 2 ? 'up' : 'down' };
  if (inBox(FLAPS, x, y)) return { kind: 'flaps', position: y < FLAPS.y + FLAPS.h / 2 ? 'up' : 'down' };
  if (inBox(TRIM, x, y)) return { kind: 'trim', delta: y < TRIM.y + TRIM.h / 2 ? -1 : +1 };
  for (let n = 1; n <= 6; n++) {
    if (Math.abs(x - leverX(n)) > LEVER.half) continue;
    if (y >= LEVER.detentTop && y <= LEVER.detentBottom) return { kind: 'detent', n };
    if (y >= LEVER.top - 12 && y < LEVER.detentTop) return { kind: 'lever', n, value: leverValueAt(y) };
  }
  return null;
}
export const leverValueAt = (y) => Math.min(1, Math.max(0, (LEVER.bottom - y) / (LEVER.bottom - LEVER.top)));

/** The middle of a control, for tests that click with the mouse: controlPoint('button', 'HDG'). */
export function controlPoint(kind, name) {
  if (kind === 'selector') return at(MODE_ANGLES[name], SELECTOR.labelR);
  if (kind === 'knob') return [KNOB.x + (name > 0 ? 16 : -16), KNOB.y];
  if (kind === 'button') { const b = apBox(AP_NAMES.indexOf(name)); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'switch') { const b = swBox(name - 1); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'gear') return [GEAR.x + GEAR.w / 2, name === 'up' ? GEAR.y + 25 : GEAR.y + GEAR.h - 25];
  if (kind === 'flaps') return [FLAPS.x + FLAPS.w / 2, name === 'up' ? FLAPS.y + 25 : FLAPS.y + FLAPS.h - 25];
  if (kind === 'trim') return [TRIM.x + TRIM.w / 2, name < 0 ? TRIM.y + 30 : TRIM.y + TRIM.h - 30];
  if (kind === 'detent') return [leverX(name), (LEVER.detentTop + LEVER.detentBottom) / 2];
  if (kind === 'lever') return [leverX(name[0]), leverY(name[1])];                   // name = [lever, value]
  if (kind === 'annunciator') {
    for (let r = 0; r < 2; r++) { const c = ANNUNCIATOR_ROWS[r].indexOf(name); if (c >= 0) return [ANN.x + c * (ANN.w + ANN.gap) + ANN.w / 2, ANN.y + r * (ANN.h + ANN.gap) + ANN.h / 2]; }
  }
  if (kind === 'gearLight') { const i = GEAR_LIGHTS.names.indexOf(name); return [GEAR_LIGHTS.x, GEAR_LIGHTS.ys[i]]; }
  if (kind === 'apLight') { const b = apBox(AP_NAMES.indexOf(name)); return [b.x + b.w / 2, b.y + 10]; }
  return null;
}

function label(ctx, text, x, y, align) { ctx.save(); ctx.textAlign = align; ctx.fillStyle = '#8b949e'; ctx.font = '700 11px system-ui'; ctx.fillText(text, x, y); ctx.restore(); }
function circle(ctx, x, y, r, fill, stroke) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
