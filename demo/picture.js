// picture.js - a simple 2D picture of the throttle quadrant, seen from the pilot's seat. It mirrors what the
// library reports (levers, switches, buttons) and what the quadrant was last sent (lights).
// hitTest() turns a click on the picture into a control, so the demo can be driven with the mouse.
//
// Layout follows the maker's product photos and published reviews (not to scale):
//   top strip of the front face: the five-way selector (labels ALT, VS, HDG, CRS, IAS stacked on its left), the
//     seven autopilot mode buttons HDG NAV APR REV ALT VS IAS, then the DEC / INC knob
//   right of that strip: the AUTO PILOT button; below it the spring-loaded FLAPS paddle
//   left wing: the three gear lights in a triangle (N on top, L and R below) and under them the GEAR lever (UP / DOWN)
//   middle of the face: the seven rocker switches in a row, and under them the annunciator panel (2 rows of 7)
//   in front of the face: the six levers (forward = up in the picture) with the detent zone at the back end,
//     and the pitch trim wheel standing on the left side
export const PICTURE_W = 900, PICTURE_H = 640;

const AP_BUTTONS = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS'];
export const MODES_TOP_DOWN = ['ALT', 'VS', 'HDG', 'CRS', 'IAS'];      // as printed beside the selector (the display uses it)
const STRIP = { x: 185, y: 14, w: 550, h: 84 };
const SELECTOR = { labelX: 207, top: 26, step: 15, x: 252, y: 56, r: 18 };
const AP = { x: 286, y: 36, w: 46, h: 40, gap: 54 };
const KNOB = { x: 696, y: 56, r: 30 };
const AUTOPILOT = { x: 765, y: 30, w: 80, h: 52 };
const FLAPS = { x: 775, y: 132, w: 60, h: 150 };
const SW = { x: 185, y: 112, w: 44, h: 52, pitch: 550 / 7 };
export const ANNUNCIATOR_ROWS = [
  ['MASTER_WARNING', 'ENGINE_FIRE', 'LOW_OIL_PRESSURE', 'LOW_FUEL_PRESSURE', 'ANTI_ICE', 'STARTER_ENGAGED', 'APU'],
  ['MASTER_CAUTION', 'VACUUM', 'LOW_HYD_PRESSURE', 'AUX_FUEL_PUMP', 'PARKING_BRAKE', 'LOW_VOLTS', 'DOOR'],
];
const WARNING = new Set(['MASTER_WARNING', 'ENGINE_FIRE']);           // red; the rest amber
const HANDLE = { 1: [29], 2: [9], 3: [10, 30], 4: [11, 48], 5: [12] };   // buttons on each lever's handle
const ANN = { x: 186, y: 208, w: 74, h: 36, gap: 5 };
const GEAR_LIGHTS = { LEFT: [62, 100], NOSE: [95, 40], RIGHT: [128, 100] };
const GEAR = { x: 65, y: 140, w: 60, h: 145 };
const BODY = { x: 150, y: 305, w: 620, h: 325 };
const TRIM = { x: 162, y: 345, w: 48, h: 250 };
const LEVER = { x: 285, gap: 82, top: 368, bottom: 528, detentTop: 545, detentBottom: 585, half: 28 };
const HANDLE_HALF = 21, DETENT_HALF = 18;
const TRIM_CLICKS_PER_TURN = 24;   // a guess: how many clicks the wheel makes per full turn (for the grey patch)
// Handles fitted, per slot: 'blue' | 'red' | 'black' | 'black-ga' (black with a go-around button) | 'white' | 'none'.
// Default = the test quadrant as fitted now: blue, blue, red, red, go-around handle, empty slot 6.
export const DEFAULT_HANDLES = { 1: 'blue', 2: 'blue', 3: 'red', 4: 'red', 5: 'black-ga', 6: 'none' };
// The box holds 12 handles (retail listings for model HC003042): 6 general aviation (black, blue and red tips, one
// with the go-around button) and 6 commercial (a speedbrake, 4 thrust levers with flip-up reverser triggers, and a
// notched flap lever). 'white' stays for other handles.
export const HANDLE_CHOICES = {
  blue: 'blue', red: 'red', black: 'black', 'black-ga': 'black, go-around button', white: 'white',
  speedbrake: 'commercial: speedbrake', thrust: 'commercial: thrust lever (reverser trigger)', flap: 'commercial: flap lever',
  none: 'none (empty slot)',
};
const HANDLE_LOOK = {
  blue: { fill: '#2f6fdf', text: '#fff' }, red: { fill: '#d23b2f', text: '#fff' }, black: { fill: '#1b1f24', text: '#fff' },
  'black-ga': { fill: '#1b1f24', text: '#fff', button: true }, white: { fill: '#e8e6df', text: '#111' },
  speedbrake: { fill: '#5b6168', text: '#fff', tag: 'SPD BRK' },
  thrust: { fill: '#8d939b', text: '#111', trigger: true },
  flap: { fill: '#b9bec4', text: '#111', notches: true },
};
// Heights of the printed marks on the face beside the slots (same rows on every strip)
const ROW = { top: 374, line: 382, armed: 392, red: [430, 470, 510], flight: 537, detent: [553, 577] };

const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const apBox = (i) => ({ x: AP.x + i * AP.gap, y: AP.y, w: AP.w, h: AP.h });
const swBox = (i) => ({ x: SW.x + i * SW.pitch + (SW.pitch - SW.w) / 2, y: SW.y, w: SW.w, h: SW.h });
const SWITCH_NOTCH = '#c9d1d9';   // the light notch marking the pressed-in end of a rocker
const rockerBox = (b) => ({ x: b.x + 7, y: b.y + 4, w: b.w - 14, h: b.h - 8 });   // the rocker inside its bezel
const annBox = (r, c) => ({ x: ANN.x + c * (ANN.w + ANN.gap), y: ANN.y + r * (ANN.h + ANN.gap), w: ANN.w, h: ANN.h });
const modeY = (mode) => SELECTOR.top + MODES_TOP_DOWN.indexOf(mode) * SELECTOR.step;
const leverX = (n) => LEVER.x + (n - 1) * LEVER.gap;
const leverY = (v) => LEVER.bottom - v * (LEVER.bottom - LEVER.top);       // value 1 = pushed all the way forward (up)
export const leverValueAt = (y) => Math.min(1, Math.max(0, (LEVER.bottom - y) / (LEVER.bottom - LEVER.top)));
/** The selector position nearest to a height on the picture (for dragging along the labels). */
export const nearestMode = (y) => MODES_TOP_DOWN[Math.min(4, Math.max(0, Math.round((y - SELECTOR.top) / SELECTOR.step)))];
export const GEOMETRY = { knob: KNOB };

const C = { face: '#16191d', edge: '#3a4048', part: '#262b31', partEdge: '#4a515a', text: '#e6edf3', dim: '#8b949e', pick: '#ffd166' };

/**
 * Draw the quadrant.
 * view: { state: quadrant.state (or the demo's merged view of it), shown: lights { NAME: bool } | null, canLight,
 *         trimTurns, flaps (notches, 0-3), switchLabels { 1: 'BATTERY' }, leverLabels { 1: 'throttle' },
 *         handles { 1: 'blue', ..., 6: 'none' } (see DEFAULT_HANDLES) }
 */
export function drawPicture(ctx, view) {
  const st = view.state || {};
  const lit = view.shown || {};
  const btn = st.buttons || {};
  ctx.save();
  ctx.clearRect(0, 0, PICTURE_W, PICTURE_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // the front face, and the lever box in front of it
  ctx.fillStyle = C.face; roundRect(ctx, 0, 0, PICTURE_W, 300, 18); ctx.fill();
  ctx.strokeStyle = C.edge; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#111418'; roundRect(ctx, BODY.x, BODY.y, BODY.w, BODY.h, 16); ctx.fill(); ctx.stroke();

  // --- autopilot strip: selector, seven mode buttons, DEC / INC knob
  ctx.fillStyle = '#0d1014'; roundRect(ctx, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 8); ctx.fill();
  for (const mode of MODES_TOP_DOWN) {
    const on = st.selector === mode;
    ctx.fillStyle = on ? C.pick : C.dim; ctx.font = `${on ? 700 : 500} 11px system-ui, sans-serif`;
    ctx.fillText(mode, SELECTOR.labelX, modeY(mode));
  }
  circle(ctx, SELECTOR.x, SELECTOR.y, SELECTOR.r, '#2b3036', C.partEdge);
  if (st.selector) {
    const a = Math.atan2(modeY(st.selector) - SELECTOR.y, SELECTOR.labelX + 14 - SELECTOR.x);
    ctx.strokeStyle = C.pick; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(SELECTOR.x, SELECTOR.y);
    ctx.lineTo(SELECTOR.x + Math.cos(a) * (SELECTOR.r - 3), SELECTOR.y + Math.sin(a) * (SELECTOR.r - 3)); ctx.stroke();
  } else { ctx.fillStyle = C.dim; ctx.font = '12px system-ui'; ctx.fillText('?', SELECTOR.x, SELECTOR.y); }
  AP_BUTTONS.forEach((name, i) => apButton(ctx, apBox(i), name, btn[name], lit[name]));
  // The knob is a relative encoder: the page can't know where it points, only which way it just turned. So no
  // pointer: after each click the half it turned toward (DEC left, INC right) lights up with an arrow, then fades.
  circle(ctx, KNOB.x, KNOB.y, KNOB.r, '#2b3036', C.partEdge);
  const flash = view.knobFlash || 0;                        // +1 = INC just clicked, -1 = DEC, 0 = none
  const fade = view.knobFade ?? 1;                          // 1 = just clicked .. 0 = gone
  if (flash) {
    ctx.save(); ctx.globalAlpha = Math.max(0.15, fade);
    ctx.fillStyle = C.pick; ctx.beginPath();
    ctx.arc(KNOB.x, KNOB.y, KNOB.r - 1, flash > 0 ? -Math.PI / 2 : Math.PI / 2, flash > 0 ? Math.PI / 2 : Math.PI * 1.5);
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.strokeStyle = C.partEdge; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(KNOB.x, KNOB.y - KNOB.r); ctx.lineTo(KNOB.x, KNOB.y + KNOB.r); ctx.stroke();
  for (const [word, arrow, dir] of [['DEC', '↺', -1], ['INC', '↻', 1]]) {
    const on = flash === dir;
    ctx.fillStyle = on ? '#111' : C.dim;
    ctx.font = `700 ${on ? 15 : 12}px system-ui`; ctx.fillText(arrow, KNOB.x + dir * 13, KNOB.y - 5);
    ctx.font = '700 9px system-ui'; ctx.fillText(word, KNOB.x + dir * 13, KNOB.y + 9);
  }

  // --- right wing: AUTO PILOT button, FLAPS paddle (springs back to the middle)
  apButton(ctx, AUTOPILOT, 'AUTOPILOT', btn.AUTOPILOT, lit.AUTOPILOT);
  ctx.fillStyle = C.part; roundRect(ctx, FLAPS.x, FLAPS.y, FLAPS.w, FLAPS.h, 8); ctx.fill();
  const fy = st.flaps === 'up' ? FLAPS.y + 25 : st.flaps === 'down' ? FLAPS.y + FLAPS.h - 25 : FLAPS.y + FLAPS.h / 2;
  ctx.fillStyle = '#efeadf'; roundRect(ctx, FLAPS.x + 6, fy - 11, FLAPS.w - 12, 22, 4); ctx.fill();
  ctx.fillStyle = C.dim; ctx.font = '600 11px system-ui';
  ctx.fillText('FLAPS', FLAPS.x + FLAPS.w / 2, FLAPS.y - 10);
  ctx.font = '10px system-ui'; ctx.fillText('up', FLAPS.x + FLAPS.w + 14, FLAPS.y + 25); ctx.fillText('down', FLAPS.x + FLAPS.w + 14, FLAPS.y + FLAPS.h - 25);
  if (view.flaps !== undefined) { ctx.font = '600 11px system-ui'; ctx.fillText(`notch ${view.flaps}`, FLAPS.x + FLAPS.w / 2, FLAPS.y + FLAPS.h + 10); }

  // --- left wing: gear lights triangle and the gear lever
  ctx.strokeStyle = C.partEdge; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(...GEAR_LIGHTS.NOSE); ctx.lineTo(...GEAR_LIGHTS.RIGHT); ctx.lineTo(...GEAR_LIGHTS.LEFT); ctx.closePath(); ctx.stroke();
  ctx.fillStyle = C.text; ctx.font = '700 12px system-ui'; ctx.fillText('GEAR', 95, 80);
  for (const [g, [x, y]] of Object.entries(GEAR_LIGHTS)) {
    const green = lit[`GEAR_${g}_GREEN`], red = lit[`GEAR_${g}_RED`];
    circle(ctx, x, y, 12, green && red ? '#ffb000' : green ? '#6dff86' : red ? '#ff4a2f' : '#2a2f35', C.partEdge);
  }
  ctx.fillStyle = C.dim; ctx.font = '600 10px system-ui';
  ctx.fillText('N', 95, 20); ctx.fillText('L', 42, 112); ctx.fillText('R', 148, 112);
  ctx.fillStyle = C.part; roundRect(ctx, GEAR.x, GEAR.y, GEAR.w, GEAR.h, 8); ctx.fill();
  ctx.fillStyle = '#0d1014'; roundRect(ctx, GEAR.x + GEAR.w / 2 - 6, GEAR.y + 14, 12, GEAR.h - 28, 6); ctx.fill();
  const gy = st.gear === 'up' ? GEAR.y + 28 : st.gear === 'down' ? GEAR.y + GEAR.h - 28 : GEAR.y + GEAR.h / 2;
  circle(ctx, GEAR.x + GEAR.w / 2, gy, 17, '#e6edf3', C.dim);
  ctx.fillStyle = C.dim; ctx.font = '600 11px system-ui';
  ctx.fillText('UP', GEAR.x + GEAR.w + 18, GEAR.y + 28); ctx.fillText('DOWN', GEAR.x + GEAR.w + 24, GEAR.y + GEAR.h - 28);

  // --- seven rocker switches, as on the real quadrant: a dark plastic rocker in a bezel that tips up or down.
  // The tilt is only subtle shading (pressed-in end darker and recessed, raised end a little lighter gray, never
  // white, so nothing bright looks like a lit "on" side). The position cue that doesn't depend on shading: a small
  // light notch on the end that is pressed in. Up = top end pressed in (notch at the top).
  // Before the first report (position unknown) the rocker is drawn level, with no notch.
  for (let i = 0; i < 7; i++) {
    const b = swBox(i), pos = st.switches?.[i + 1], cx = b.x + b.w / 2, r = rockerBox(b), half = r.h / 2;
    ctx.fillStyle = '#07080a'; roundRect(ctx, b.x, b.y, b.w, b.h, 6); ctx.fill();     // bezel
    ctx.strokeStyle = C.partEdge; ctx.lineWidth = 2; ctx.stroke();
    for (const [end, y] of [['up', r.y], ['down', r.y + half]]) {
      const pressed = pos === end;
      ctx.fillStyle = !pos ? '#24282e' : pressed ? '#121418' : '#2f343b';
      roundRect(ctx, r.x, y, r.w, half, 4); ctx.fill();
      if (pos && !pressed) {                               // raised end: a faint highlight on its outer edge
        ctx.fillStyle = '#3d434b'; ctx.fillRect(r.x + 3, end === 'up' ? y + 1 : y + half - 3, r.w - 6, 2);
      }
      if (pressed) {                                       // recessed end: inner shadow, then the notch
        ctx.fillStyle = '#050607'; ctx.fillRect(r.x + 2, end === 'up' ? y + 1 : y + half - 3, r.w - 4, 2);
        ctx.fillStyle = SWITCH_NOTCH; roundRect(ctx, r.x + r.w * 0.2, y + half / 2 - 2, r.w * 0.6, 4, 2); ctx.fill();
      }
    }
    ctx.strokeStyle = '#07080a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x, r.y + half); ctx.lineTo(r.x + r.w, r.y + half); ctx.stroke();   // pivot line
    // label under the switch: number and name, the name's last word on a second line if it is long
    const words = `${i + 1} ${view.switchLabels?.[i + 1] || ''}`.trim().split(' ');
    const lines = words.join(' ').length > 11 && words.length > 2 ? [words.slice(0, -1).join(' '), words.at(-1)] : [words.join(' ')];
    ctx.fillStyle = C.dim; ctx.font = '600 10px system-ui';
    lines.forEach((t, k) => ctx.fillText(t, cx, b.y + b.h + 10 + k * 12));
  }

  // --- annunciator panel: 14 warning lights (red for the two warnings, amber for the cautions)
  ANNUNCIATOR_ROWS.forEach((row, r) => row.forEach((name, c) => {
    const b = annBox(r, c), on = !!lit[name];
    ctx.fillStyle = on ? (WARNING.has(name) ? '#ff4a2f' : '#ffb000') : '#24211a'; roundRect(ctx, b.x, b.y, b.w, b.h, 4); ctx.fill();
    ctx.fillStyle = on ? '#111' : '#6b6455'; ctx.font = '700 10px system-ui';
    const words = name.replace(/_/g, ' ').split(' ');
    if (words.length === 1) ctx.fillText(words[0], b.x + b.w / 2, b.y + b.h / 2);
    else {
      const top = words.length > 2 ? words.slice(0, 2) : words.slice(0, 1);
      ctx.fillText(top.join(' '), b.x + b.w / 2, b.y + 12); ctx.fillText(words.slice(top.length).join(' '), b.x + b.w / 2, b.y + 25);
    }
  }));
  if (!view.canLight) { ctx.fillStyle = C.dim; ctx.font = '11px system-ui'; ctx.fillText('(lights need WebHID: the game controller path cannot set them)', STRIP.x + STRIP.w / 2, 294); }

  // --- printed scales between the lever slots (plain markings, as on the test quadrant's face)
  drawScales(ctx);

  // --- six levers: slot, handle (as fitted: color, or none), and the detent zone at the back end
  const fitted = view.handles || DEFAULT_HANDLES;
  for (let n = 1; n <= 6; n++) {
    const x = leverX(n), v = st.levers?.[n], past = st.pastDetent?.[n], h = HANDLE_LOOK[fitted[n]] || HANDLE_LOOK.black;
    ctx.fillStyle = '#05070a'; roundRect(ctx, x - 5, LEVER.top - 6, 10, LEVER.detentBottom - LEVER.top + 6, 4); ctx.fill();
    ctx.fillStyle = past ? C.pick : '#24211a'; roundRect(ctx, x - DETENT_HALF, LEVER.detentTop, DETENT_HALF * 2, LEVER.detentBottom - LEVER.detentTop, 4); ctx.fill();
    ctx.fillStyle = past ? '#111' : '#6b6455'; ctx.font = '600 8px system-ui'; ctx.fillText('DETENT', x, (LEVER.detentTop + LEVER.detentBottom) / 2);
    if (v !== null && v !== undefined) {
      const y = leverY(v);
      if (fitted[n] === 'none') {
        // empty slot: no handle, but the lever's axis still reports; a thin stub shows where the bare lever is
        ctx.fillStyle = '#5a626c'; roundRect(ctx, x - 8, y - 4, 16, 8, 2); ctx.fill();
        ctx.fillStyle = C.dim; ctx.font = '600 9px system-ui'; ctx.fillText(`${Math.round(v * 100)}%`, x, y - 12);
      } else {
        ctx.fillStyle = h.fill; roundRect(ctx, x - HANDLE_HALF, y - 11, HANDLE_HALF * 2, 22, 5); ctx.fill();
        ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = h.text; ctx.font = '700 10px system-ui'; ctx.fillText(`${Math.round(v * 100)}%`, x + (h.button ? 5 : 0), y + 1);
        if (h.button) circle(ctx, x - HANDLE_HALF + 8, y, 4.5, '#8b949e', '#111');   // the go-around button on the handle
        if (h.trigger) { ctx.fillStyle = '#2b3036'; roundRect(ctx, x - 12, y + 11, 24, 6, 2); ctx.fill(); }   // flip-up reverser trigger
        if (h.notches) { ctx.fillStyle = '#6b7178'; for (let k = -2; k <= 2; k++) ctx.fillRect(x + k * 8 - 1.5, y - 11, 3, 5); }   // notched top
        if (h.tag) { ctx.fillStyle = C.dim; ctx.font = '600 8px system-ui'; ctx.fillText(h.tag, x, y + 18); }
      }
      // a button on this handle held (go-around, reverser...): a yellow dot on the handle's corner
      if ((HANDLE[n] || []).some((b) => st.pressed?.has?.(b))) circle(ctx, x + HANDLE_HALF - 2, y - 10, 6, C.pick, '#111');
    }
    ctx.fillStyle = C.text; ctx.font = '700 13px system-ui'; ctx.fillText(String(n), x, LEVER.top - 44);
    ctx.fillStyle = C.dim; ctx.font = '11px system-ui';
    ctx.fillText(fitted[n] === 'none' ? 'no handle' : view.leverLabels?.[n] || '', x, LEVER.top - 28);
    if (n === 6 && fitted[6] === 'black-ga') { ctx.fillStyle = C.pick; ctx.font = '600 9px system-ui'; ctx.fillText('no button contacts', x, LEVER.top - 16); }
    if (v === null || v === undefined) ctx.fillText('—', x, (LEVER.top + LEVER.bottom) / 2);   // not reported yet
  }
  ctx.fillStyle = C.dim; ctx.font = '10px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('forward ▲', BODY.x + BODY.w - 10, LEVER.top - 44); ctx.fillText('back ▼', BODY.x + BODY.w - 10, LEVER.detentBottom + 18);
  ctx.textAlign = 'center';

  // --- trim wheel: ridges move as it turns (top = forward = nose down)
  ctx.fillStyle = C.part; roundRect(ctx, TRIM.x, TRIM.y, TRIM.w, TRIM.h, 12); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(TRIM.x, TRIM.y, TRIM.w, TRIM.h); ctx.clip();
  const off = (((view.trimTurns || 0) * 6) % 16 + 16) % 16;
  // the wheel has a grey patch on its rim, so you can count its turns: it rolls past once per turn
  // (TRIM_CLICKS_PER_TURN clicks), drawn on the visible front half of the rim
  const turn = ((((view.trimTurns || 0) % TRIM_CLICKS_PER_TURN) + TRIM_CLICKS_PER_TURN) % TRIM_CLICKS_PER_TURN) / TRIM_CLICKS_PER_TURN;
  const bandY = TRIM.y - 40 + turn * (TRIM.h + 40) * 2;     // half the turn in view, half round the back
  if (bandY < TRIM.y + TRIM.h) { ctx.fillStyle = '#8a9099'; ctx.fillRect(TRIM.x + 4, bandY, TRIM.w - 8, 40); }
  ctx.strokeStyle = C.partEdge; ctx.lineWidth = 3;
  for (let y = TRIM.y - 16 + off; y < TRIM.y + TRIM.h + 16; y += 16) { ctx.beginPath(); ctx.moveTo(TRIM.x + 9, y); ctx.lineTo(TRIM.x + TRIM.w - 9, y); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = C.dim; ctx.font = '600 10px system-ui';
  ctx.fillText('TRIM', TRIM.x + TRIM.w / 2, TRIM.y - 26); ctx.fillText('▲ nose dn', TRIM.x + TRIM.w / 2, TRIM.y - 12);
  ctx.fillText('▼ nose up', TRIM.x + TRIM.w / 2, TRIM.y + TRIM.h + 12);
  ctx.restore();
}

/** Picture coordinates -> which control is there (or null). */
export function hitTest(x, y) {
  if (x >= SELECTOR.labelX - 20 && x <= SELECTOR.labelX + 16 && y >= SELECTOR.top - 8 && y <= modeY('IAS') + 8) return { kind: 'selector', mode: nearestMode(y) };
  if (Math.hypot(x - SELECTOR.x, y - SELECTOR.y) <= SELECTOR.r + 4) return { kind: 'selector', mode: null };   // grab it and drag
  if (Math.hypot(x - KNOB.x, y - KNOB.y) <= KNOB.r) return { kind: 'knob', delta: x < KNOB.x ? -1 : +1 };
  for (let i = 0; i < AP_BUTTONS.length; i++) if (inBox(apBox(i), x, y)) return { kind: 'button', name: AP_BUTTONS[i] };
  if (inBox(AUTOPILOT, x, y)) return { kind: 'button', name: 'AUTOPILOT' };
  for (let i = 0; i < 7; i++) if (inBox(swBox(i), x, y)) return { kind: 'switch', n: i + 1 };
  if (inBox(GEAR, x, y)) return { kind: 'gear', position: y < GEAR.y + GEAR.h / 2 ? 'up' : 'down' };
  if (inBox(FLAPS, x, y)) return { kind: 'flaps', position: y < FLAPS.y + FLAPS.h / 2 ? 'up' : 'down' };
  if (inBox(TRIM, x, y)) return { kind: 'trim', delta: y < TRIM.y + TRIM.h / 2 ? -1 : +1 };
  for (let n = 1; n <= 6; n++) {
    if (Math.abs(x - leverX(n)) > LEVER.half) continue;
    if (y >= LEVER.detentTop && y <= LEVER.detentBottom) return { kind: 'detent', n };
    if (y >= LEVER.top - 14 && y < LEVER.detentTop) return { kind: 'lever', n, value: leverValueAt(y) };
  }
  return null;
}

/** The middle of a control, for tests that click with the mouse: controlPoint('button', 'HDG'). */
export function controlPoint(kind, name) {
  if (kind === 'selector') return [SELECTOR.labelX, modeY(name)];
  if (kind === 'knob') return [KNOB.x + (name > 0 ? 14 : -14), KNOB.y];
  if (kind === 'button') { const b = name === 'AUTOPILOT' ? AUTOPILOT : apBox(AP_BUTTONS.indexOf(name)); return [b.x + b.w / 2, b.y + b.h / 2 + 6]; }
  if (kind === 'switch') { const b = swBox(name - 1); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'gear') return [GEAR.x + GEAR.w / 2, name === 'up' ? GEAR.y + 25 : GEAR.y + GEAR.h - 25];
  if (kind === 'flaps') return [FLAPS.x + FLAPS.w / 2, name === 'up' ? FLAPS.y + 25 : FLAPS.y + FLAPS.h - 25];
  if (kind === 'trim') return [TRIM.x + TRIM.w / 2, name < 0 ? TRIM.y + 30 : TRIM.y + TRIM.h - 30];
  if (kind === 'detent') return [leverX(name), (LEVER.detentTop + LEVER.detentBottom) / 2];
  if (kind === 'lever') return [leverX(name[0]), leverY(name[1])];                   // name = [lever, value]
  if (kind === 'annunciator') {
    for (let r = 0; r < 2; r++) { const c = ANNUNCIATOR_ROWS[r].indexOf(name); if (c >= 0) { const b = annBox(r, c); return [b.x + b.w / 2, b.y + b.h / 2]; } }
  }
  if (kind === 'gearLight') return GEAR_LIGHTS[name];
  if (kind === 'apLight') { const b = name === 'AUTOPILOT' ? AUTOPILOT : apBox(AP_BUTTONS.indexOf(name)); return [b.x + b.w / 2, b.y + 8]; }
  // the middle of a rocker's top ('up') or bottom ('down') end, for tests
  if (kind === 'switchEnd') { const r = rockerBox(swBox(name[0] - 1)); return [r.x + r.w / 2, name[1] === 'up' ? r.y + r.h / 4 : r.y + r.h * 3 / 4]; }
  if (kind === 'flapsPaddle') return [FLAPS.x + FLAPS.w / 2, name === 'up' ? FLAPS.y + 25 : name === 'down' ? FLAPS.y + FLAPS.h - 25 : FLAPS.y + FLAPS.h / 2];
  return null;
}

// The marks printed on the face between the slots, as on the test quadrant (left to right):
//   1|2 DOWN, a line, ARMED, three red lines, the thick white flight-detent line, a red line in the detent zone, UP
//   2|3 a white line, then three white ticks joined by a vertical line (a white-only bracket), two red detent lines joined
//   3|4 a 45 to 0 scale (1-degree ticks, longer every 5) from the third line down to the last detent line
//   4|5 the mirror image of 2|3          5|6 FLAP UP, 0 2 5 10 15 25 30 40, FLAP DOWN in the detent zone
//   right of 6: a line with ticks for 0, 1, 2, 3 and Full at the bottom
function drawScales(ctx) {
  const mid = (n) => leverX(n) + LEVER.gap / 2;          // the strip between slot n and n + 1
  const RED_M = '#d84a3a', WHITE_M = '#d8dde3';
  const hline = (x1, x2, y, color, w = 1.5) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); };
  const vline = (x, y1, y2, color) => { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke(); };
  const text = (t, x, y, size = 8, color = WHITE_M) => { ctx.fillStyle = color; ctx.font = `700 ${size}px system-ui`; ctx.fillText(t, x, y); };
  // 1|2: speed brake style
  let m = mid(1);
  text('DOWN', m, ROW.top); hline(m - 12, m + 12, ROW.line, WHITE_M); text('ARMED', m, ROW.armed);
  for (const y of ROW.red) hline(m - 10, m + 10, y, RED_M);
  hline(m - 14, m + 14, ROW.flight, WHITE_M, 3.5); hline(m - 10, m + 10, ROW.detent[0], RED_M); text('UP', m, ROW.detent[1] + 2);
  // 2|3 and its mirror 4|5: white line, a white-only bracket of three ticks, two joined red detent lines
  // (side = +1: bracket's vertical line on the left; the mirror strip puts it on the right)
  for (const [n, side] of [[2, 1], [4, -1]]) {
    m = mid(n);
    const redEnd = m - side * 12, whiteEnd = m + side * 12, whiteStart = m - side * 8;   // bracket centered
    hline(redEnd, whiteEnd, ROW.line, WHITE_M);
    for (const y of ROW.red) hline(whiteStart, m + side * 8, y, WHITE_M);   // white only: no red ticks beside these
    vline(whiteStart, ROW.red[0], ROW.red[2], WHITE_M);
    for (const y of ROW.detent) hline(redEnd, whiteEnd, y, RED_M);
    vline(redEnd, ROW.detent[0], ROW.detent[1], RED_M);
  }
  // 3|4: 45 down to 0, one tick per degree from each side, longer every 5
  m = mid(3);
  const y45 = ROW.red[1], y0 = ROW.detent[1], per = (y0 - y45) / 45;
  for (let d = 45; d >= 0; d--) {
    const y = y45 + (45 - d) * per, long = d % 5 === 0, len = long ? 7 : 3;
    hline(m - 19, m - 19 + len, y, WHITE_M, 1); hline(m + 19 - len, m + 19, y, WHITE_M, 1);
    if (long) text(String(d), m, y + 0.5, 7);
  }
  // 5|6: flaps
  m = mid(5);
  text('FLAP', m, ROW.top - 2); text('UP', m, ROW.top + 7);
  const flaps = [0, 2, 5, 10, 15, 25, 30, 40], fy0 = 398, fy1 = ROW.flight - 10;
  flaps.forEach((f, i) => { const y = fy0 + i * (fy1 - fy0) / (flaps.length - 1); hline(m - 7, m + 7, y - 6, WHITE_M, 1); text(String(f), m, y + 1, 8); });
  for (const y of ROW.red) hline(m - 19, m - 12, y, RED_M);
  text('FLAP', m, ROW.detent[0] + 2); text('DOWN', m, ROW.detent[0] + 11);
  hline(m - 18, m - 10, ROW.detent[1] + 6, WHITE_M); hline(m + 10, m + 18, ROW.detent[1] + 6, WHITE_M);
  // right of slot 6: 0, 1, 2, 3, Full
  m = leverX(6) + 34;
  vline(m - 6, ROW.line, ROW.detent[0], WHITE_M);
  [0, 1, 2, 3].forEach((k, i) => { const y = ROW.line + i * (ROW.red[2] - ROW.line) / 3; hline(m - 6, m - 1, y, WHITE_M, 1); text(String(k), m + 5, y + 0.5, 8); });
  text('Full', m, ROW.detent[1], 8);
}

// An autopilot button: a cap with a light bar across its top edge that the computer switches.
function apButton(ctx, b, name, pressed, lit) {
  ctx.fillStyle = pressed ? '#3d444d' : C.part; roundRect(ctx, b.x, b.y, b.w, b.h, 5); ctx.fill();
  ctx.strokeStyle = C.partEdge; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = lit ? '#6dff86' : '#1e3323'; roundRect(ctx, b.x + 6, b.y + 5, b.w - 12, 6, 3); ctx.fill();
  ctx.fillStyle = C.text; ctx.font = '600 11px system-ui';
  if (name === 'AUTOPILOT') { ctx.fillText('AUTO', b.x + b.w / 2, b.y + 25); ctx.fillText('PILOT', b.x + b.w / 2, b.y + 39); }
  else ctx.fillText(name, b.x + b.w / 2, b.y + b.h / 2 + 5);
}
function circle(ctx, x, y, r, fill, stroke) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
