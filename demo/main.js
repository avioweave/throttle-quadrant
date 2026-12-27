// main.js - the demo page: a tiny pretend airplane driven by one or more throttle quadrants.
//
//   index.html            real quadrant (Chrome / Edge): click Connect quadrant, pick it in the browser's window
//   index.html?mock=1     a pretend quadrant behind Connect (&quadrants=2 for two), clickable like the preview
// Without any quadrant the page shows a pretend quadrant ("preview") you can click, so it works everywhere.
import { ThrottleQuadrants, createMockQuadrants, LIGHTS, AXIS_NAMES, LEVERS } from '../src/index.js';
import { createAirplane, step, lightsFor, turnKnob, pressApButton, moveFlaps, SWITCH_NAMES, LEVER_NAMES } from './airplane.js';
import { drawPicture, hitTest, leverValueAt, PICTURE_W, PICTURE_H } from './picture.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(4, Number(params.get('quadrants')) || 1)) : 0;
const bus = mockCount ? createMockQuadrants(mockCount) : null;
const quadrants = new ThrottleQuadrants(bus ? { hid: bus.hid, gamepads: bus.gamepads } : {});
const plane = createAirplane();
const support = ThrottleQuadrants.support();
const canUseHid = !!bus || (support.hid && support.secure);
const LEVER_COLORS = { 1: '#1b1f24', 2: '#2f6fdf', 3: '#d23b2f' };   // GA colors: black throttle, blue prop, red mixture
const AP_NAMES = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];

// ---------------------------------------------------------------- what the quadrant controls do
function wire(q, label) {
  q.userData.trimTurns = 0;
  q.addEventListener('lever', (e) => { if (e.detail.lever <= 3) plane.levers[e.detail.lever] = e.detail.value; });
  q.addEventListener('detent', (e) => { if (e.detail.lever === 1) plane.reverse = e.detail.past; log(`${label}: lever ${e.detail.lever} ${e.detail.past ? 'pulled back past the detent' : 'forward of the detent'}`); });
  q.addEventListener('button', (e) => {
    if (e.detail.pressed && AP_NAMES.includes(e.detail.control)) pressApButton(plane, e.detail.control);
    if (AP_NAMES.includes(e.detail.control) || /^LEVER\d_[AB]$/.test(e.detail.control)) log(`${label}: ${e.detail.control} (button ${e.detail.number}) ${e.detail.pressed ? 'pressed' : 'released'}`);
  });
  q.addEventListener('selector', (e) => { plane.mode = e.detail.mode; log(`${label}: selector → ${e.detail.mode}`); });
  q.addEventListener('knob', (e) => { turnKnob(plane, e.detail.delta); log(`${label}: knob ${e.detail.delta > 0 ? '+1' : '-1'}${plane.mode ? ` (${plane.mode})` : ' (turn the selector first)'}`); });
  q.addEventListener('trim', (e) => { plane.trim += e.detail.delta; q.userData.trimTurns += e.detail.delta; log(`${label}: trim ${e.detail.delta > 0 ? 'nose up' : 'nose down'}`); });
  q.addEventListener('flaps', (e) => { moveFlaps(plane, e.detail.position); if (e.detail.position !== 'center') log(`${label}: flaps lever ${e.detail.position} → notch ${plane.flaps}`); });
  q.addEventListener('gear', (e) => { plane.gearDown = e.detail.position === 'down'; log(`${label}: gear lever ${e.detail.position}`); });
  q.addEventListener('switch', (e) => { plane.switches[e.detail.switch] = e.detail.position === 'up'; log(`${label}: switch ${e.detail.switch} (${SWITCH_NAMES[e.detail.switch]}) ${e.detail.position}`); });
  q.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
  q.addEventListener('log', (e) => log(`${label}: ${e.detail.message}`));
}

// Mouse on a picture -> the pretend quadrant's controls (only pretend quadrants can be clicked; a real one is mirrored)
function clickable(canvas, mock) {
  let held = null, dragLever = 0;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * PICTURE_W / r.width, (e.clientY - r.top) * PICTURE_H / r.height]; };
  canvas.addEventListener('pointerdown', (e) => {
    const hit = hitTest(...pos(e));
    if (!hit) return;
    if (hit.kind === 'selector') mock.setSelector(hit.mode);
    if (hit.kind === 'knob') mock.turnKnob(hit.delta);
    if (hit.kind === 'trim') mock.trim(hit.delta);
    if (hit.kind === 'switch') mock.setSwitch(hit.n, mock.switchPosition(hit.n) === 'up' ? 'down' : 'up');
    if (hit.kind === 'gear') mock.gear(hit.position);
    if (hit.kind === 'detent') { const past = !mock.isPressed(hit.n === 6 ? 33 : 23 + hit.n); if (past) mock.setLever(hit.n, 0); mock.detent(hit.n, past); }
    if (hit.kind === 'button') { mock.press(hit.name); held = () => mock.release(hit.name); }
    if (hit.kind === 'flaps') { mock.flaps(hit.position); held = () => mock.flaps('center'); }   // spring-loaded
    if (hit.kind === 'lever') {
      dragLever = hit.n; canvas.setPointerCapture?.(e.pointerId);
      if (mock.isPressed(hit.n === 6 ? 33 : 23 + hit.n)) mock.detent(hit.n, false);           // pushed forward again
      mock.setLever(hit.n, hit.value);
    }
  });
  canvas.addEventListener('pointermove', (e) => { if (dragLever) mock.setLever(dragLever, leverValueAt(pos(e)[1])); });
  const letGo = () => { dragLever = 0; if (held) { held(); held = null; } };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointerleave', () => { if (!dragLever) letGo(); });
}

// ---------------------------------------------------------------- lever setup table (which axis is which lever)
function leverSetup(q, box) {
  box.innerHTML = '<summary>Lever setup (which axis each lever moves)</summary><table><thead><tr><th>Lever</th><th>Used as</th><th>Axis</th><th>Flip</th><th></th></tr></thead><tbody></tbody></table>';
  for (const n of LEVERS) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${n}</td><td>${LEVER_NAMES[n]}</td><td><select>${AXIS_NAMES.map((a) => `<option>${a}</option>`).join('')}</select></td>
      <td><input type="checkbox" title="Flip this lever (forward reads 0 instead of 100%)"></td><td><button type="button" class="teach">Teach</button></td>`;
    const sel = tr.querySelector('select'), flip = tr.querySelector('input'), teach = tr.querySelector('.teach');
    sel.value = q.levers[n]; flip.checked = !!q.invert[n];
    sel.onchange = flip.onchange = () => q.setLeverAxis(n, sel.value, flip.checked);
    teach.onclick = async () => {
      teach.textContent = `Move lever ${n} now…`;
      try { const axis = await q.learnLever(n); sel.value = axis; log(`${q.id}: lever ${n} is axis ${axis}`); }
      catch (err) { log('⚠ ' + err.message); }
      teach.textContent = 'Teach';
    };
    box.querySelector('tbody').append(tr);
  }
}

// ---------------------------------------------------------------- one card per connected quadrant
quadrants.addEventListener('connect', (e) => {
  const q = e.detail.quadrant;
  const mock = q.hidDevice ? bus?.quadrants.find((m) => m.hidDevice === q.hidDevice) : bus?.quadrants[q.gamepadIndex];
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Turns every light on this quadrant on for 3 seconds">Light test</button>
    <button type="button" class="forget" title="Disconnect this quadrant and make the browser forget it">Disconnect &amp; forget</button>
    <canvas width="${PICTURE_W}" height="${PICTURE_H}"></canvas><p class="raw"></p><details class="levers"></details>`;
  card.querySelector('h3').textContent = `Throttle quadrant “${q.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.identify').onclick = () => q.identify();
  card.querySelector('.identify').hidden = !q.canLight;
  card.querySelector('.forget').onclick = () => (q.source === 'hid' ? quadrants.forget(q) : q.close()).catch((err) => log('⚠ ' + err.message));
  q.userData.card = card;
  q.userData.ctx = card.querySelector('canvas').getContext('2d');
  if (mock) clickable(card.querySelector('canvas'), mock);
  leverSetup(q, card.querySelector('.levers'));
  wire(q, q.id);
  $('quadrantList').append(card);
  $('previewBox').hidden = true;                 // real (or pretend) quadrants replace the preview
  log(`${q.id} connected (${q.source === 'hid' ? 'WebHID: buttons, switches, levers and lights' : 'game controller: levers and buttons 1-32, no lights'})`);
});
quadrants.addEventListener('disconnect', (e) => {
  e.detail.quadrant.userData.card?.remove();
  $('previewBox').hidden = quadrants.quadrants.length > 0;
  log(`${e.detail.quadrant.id} disconnected`);
});
quadrants.addEventListener('error', (e) => log('⚠ ' + e.detail.message));

// ---------------------------------------------------------------- the preview: a pretend quadrant for everyone
const previewBus = createMockQuadrants(1);
const previewQuadrants = new ThrottleQuadrants({ hid: previewBus.hid, gamepads: null });
const preview = await previewQuadrants.connect();
wire(preview, 'preview');
preview.userData.ctx = $('preview').getContext('2d');
clickable($('preview'), previewBus.quadrants[0]);
previewBus.quadrants[0].setLever(2, 1); previewBus.quadrants[0].setLever(3, 1);   // propeller and mixture forward
previewBus.quadrants[0].setSwitch(5, 'up');      // parking brake set, as an airplane is left

// ---------------------------------------------------------------- buttons on the page
$('connectBox').hidden = !canUseHid;
$('noHid').hidden = canUseHid;
$('connect').onclick = async () => {
  try { await quadrants.connect(); } catch (err) { if (err.name !== 'NotFoundError') log('⚠ ' + err.message); }
};
$('forgetAll').onclick = () => quadrants.forgetAll().then(() => log('All quadrants disconnected and forgotten.')).catch((err) => log('⚠ ' + err.message));
$('useGamepad').hidden = !(support.gamepad || bus);
$('useGamepad').onclick = () => {
  try {
    quadrants.useGamepad();
    log('Watching for the quadrant as a game controller: move a lever or press a button on it.');
    if (bus) bus.quadrants[0].setLever(2, 1);    // pretend mode: "the user moved a lever", so the browser reveals it
  }
  catch (err) { log('⚠ ' + err.message); }
};
if (canUseHid) quadrants.reconnect();            // quadrants allowed on an earlier visit come back with no click

// ---------------------------------------------------------------- 10 times a second: fly, light, draw
const allLights = (on) => Object.fromEntries(LIGHTS.map((l) => [l.name, !!on[l.name]]));
function tick() {
  step(plane, 0.1);
  const lights = allLights(lightsFor(plane));
  const list = [...quadrants.quadrants, ...($('previewBox').hidden ? [] : [preview])];
  for (const q of list) {
    if (q.canLight) q.setLights(lights);         // unchanged lights are not sent again, so this is cheap
    drawPicture(q.userData.ctx, {
      state: q.state, shown: q.shown, canLight: q.canLight, trimTurns: q.userData.trimTurns, flaps: plane.flaps,
      switchLabels: SWITCH_NAMES, leverLabels: LEVER_NAMES, leverColors: LEVER_COLORS,
    });
    const raw = q.userData.card?.querySelector('.raw');
    if (raw) raw.textContent = `Axes: ${Object.entries(q.state.axes).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ') || '(none yet)'}  |  Buttons held: ${[...q.state.pressed].sort((a, b) => a - b).join(', ') || 'none'}`;
  }
  const p = plane, s = p.selected, on = (b) => (b ? 'ON' : 'off');
  const gear = p.gearPos >= 1 ? 'down (3 green)' : p.gearPos <= 0 ? 'up' : 'moving (red)';
  $('readout').textContent = `Engine ${p.engine ? 'running' : p.cranking ? 'cranking…' : 'stopped'} · ${Math.round(p.rpm)} rpm · ${Math.round(p.speed)} kt${p.reverse ? ' · REVERSE' : ''} · gear ${gear} · flaps ${p.flaps} · trim ${p.trim > 0 ? '+' : ''}${p.trim}` +
    `  |  Battery ${on(p.switches[1])} · fuel pump ${on(p.switches[2])} · parking brake ${on(p.switches[5])} · door ${p.switches[6] ? 'OPEN' : 'closed'}` +
    `  |  Autopilot ${p.ap.AUTOPILOT ? 'ON' : 'off'} · selector ${p.mode || '?'} · ALT ${s.ALT} · VS ${s.VS} · IAS ${s.IAS} · HDG ${String(s.HDG).padStart(3, '0')} · CRS ${String(s.CRS).padStart(3, '0')}`;
}
setInterval(tick, 100);
tick();

function log(text) {
  const logList = $('log');
  const li = document.createElement('li'); li.textContent = text;
  logList.prepend(li);
  while (logList.children.length > 16) logList.lastChild.remove();
}

// for tests and the browser console
window.demo = { plane, quadrants, bus, preview, previewBus, tick };
