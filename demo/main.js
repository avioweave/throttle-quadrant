// main.js - the demo page: a tiny pretend airplane driven by one or more throttle quadrants.
//
//   index.html                  real quadrant (Chrome / Edge): click Connect quadrant, pick it in the browser's window
//   index.html?mock=1           a pretend quadrant behind Connect (&quadrants=2 for two), clickable like the preview
//   index.html?mock=1&real=1    the same, but its picture behaves like a REAL quadrant's (for testing that path)
// Without any quadrant the page shows a pretend quadrant ("preview") you can click, so it works everywhere.
import { ThrottleQuadrants, createMockQuadrants, LIGHTS, AXIS_NAMES, LEVERS } from '../src/index.js';
import { createAirplane, step, lightsFor, turnKnob, pressApButton, moveFlaps, SWITCH_NAMES, LEVER_NAMES } from './airplane.js';
import { drawPicture, hitTest, leverValueAt, nearestMode, GEOMETRY, PICTURE_W, PICTURE_H } from './picture.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(4, Number(params.get('quadrants')) || 1)) : 0;
const bus = mockCount ? createMockQuadrants(mockCount) : null;
const actLikeReal = params.has('real');
const quadrants = new ThrottleQuadrants(bus ? { hid: bus.hid, gamepads: bus.gamepads } : {});
const plane = createAirplane();
const support = ThrottleQuadrants.support();
const canUseHid = !!bus || (support.hid && support.secure);
const LEVER_COLORS = { 1: '#1b1f24', 2: '#2f6fdf', 3: '#d23b2f' };   // GA colors: black throttle, blue prop, red mixture
const AP_NAMES = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];

// ---------------------------------------------------------------- what the quadrant controls do
// Every hardware event also clears the matching on-screen override (see pageControls): the hardware wins.
function wire(q, label) {
  q.userData.trimTurns = 0;
  const over = (q.userData.over = { levers: {}, switches: {}, pastDetent: {}, buttons: {} });
  q.addEventListener('lever', (e) => { delete over.levers[e.detail.lever]; if (e.detail.lever <= 3) plane.levers[e.detail.lever] = e.detail.value; });
  q.addEventListener('detent', (e) => {
    delete over.pastDetent[e.detail.lever];
    if (e.detail.lever === 1) plane.reverse = e.detail.past;
    log(`${label}: lever ${e.detail.lever} ${e.detail.past ? 'pulled back past the detent' : 'forward of the detent'}`);
  });
  q.addEventListener('button', (e) => {
    delete over.buttons[e.detail.control];
    if (e.detail.pressed && AP_NAMES.includes(e.detail.control)) pressApButton(plane, e.detail.control);
    if (AP_NAMES.includes(e.detail.control) || /^LEVER\d_[AB]$/.test(e.detail.control)) log(`${label}: ${e.detail.control} (button ${e.detail.number}) ${e.detail.pressed ? 'pressed' : 'released'}`);
  });
  q.addEventListener('selector', (e) => { over.selector = undefined; plane.mode = e.detail.mode; log(`${label}: selector → ${e.detail.mode}`); });
  q.addEventListener('knob', (e) => { turnKnob(plane, e.detail.delta); log(`${label}: knob ${e.detail.delta > 0 ? '+1' : '-1'}${plane.mode ? ` (${plane.mode})` : ' (turn the selector first)'}`); });
  q.addEventListener('trim', (e) => { plane.trim += e.detail.delta; q.userData.trimTurns += e.detail.delta; log(`${label}: trim ${e.detail.delta > 0 ? 'nose up' : 'nose down'}`); });
  q.addEventListener('flaps', (e) => { over.flaps = undefined; moveFlaps(plane, e.detail.position); if (e.detail.position !== 'center') log(`${label}: flaps lever ${e.detail.position} → notch ${plane.flaps}`); });
  q.addEventListener('gear', (e) => { over.gear = undefined; plane.gearDown = e.detail.position === 'down'; log(`${label}: gear lever ${e.detail.position}`); });
  q.addEventListener('switch', (e) => { delete over.switches[e.detail.switch]; plane.switches[e.detail.switch] = e.detail.position === 'up'; log(`${label}: switch ${e.detail.switch} (${SWITCH_NAMES[e.detail.switch]}) ${e.detail.position}`); });
  q.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
  q.addEventListener('log', (e) => log(`${label}: ${e.detail.message}`));
}

// What the picture shows: the quadrant's own report, with any on-screen changes laid on top.
function viewState(q) {
  const s = q.state, o = q.userData.over;
  return {
    ...s, selector: o.selector ?? s.selector, gear: o.gear ?? s.gear, flaps: o.flaps ?? s.flaps,
    levers: { ...s.levers, ...o.levers }, switches: { ...s.switches, ...o.switches },
    pastDetent: { ...s.pastDetent, ...o.pastDetent }, buttons: { ...s.buttons, ...o.buttons },
  };
}

// What a click or drag on a picture does. A pretend quadrant gets its controls moved (the library then reports
// them exactly like real hardware). A real quadrant can't be moved from the page, so its picture drives the pretend
// airplane directly and remembers the change in userData.over so the picture visibly follows the click.
function mockControls(mock) {
  const detentButton = (n) => (n === 6 ? 33 : 23 + n);
  return {
    setLever: (n, v) => mock.setLever(n, v),
    isPastDetent: (n) => mock.isPressed(detentButton(n)),
    setDetent: (n, past) => { if (past) mock.setLever(n, 0); mock.detent(n, past); },
    setSelector: (m) => mock.setSelector(m),
    turnKnob: (d) => mock.turnKnob(d),
    trim: (d) => mock.trim(d),
    toggleSwitch: (n) => mock.setSwitch(n, mock.switchPosition(n) === 'up' ? 'down' : 'up'),
    gear: (pos) => mock.gear(pos),
    press: (name) => mock.press(name), release: (name) => mock.release(name),
    flaps: (pos) => mock.flaps(pos),
  };
}
function pageControls(q, label) {
  const o = q.userData.over;
  const say = (text) => log(`${label}: ${text} (on screen)`);
  return {
    setLever: (n, v) => { o.levers[n] = v; if (n <= 3) plane.levers[n] = v; },
    isPastDetent: (n) => !!viewState(q).pastDetent[n],
    setDetent: (n, past) => {
      o.pastDetent[n] = past;
      if (past) { o.levers[n] = 0; if (n <= 3) plane.levers[n] = 0; }
      if (n === 1) plane.reverse = past;
      say(`lever ${n} ${past ? 'pulled back past the detent' : 'forward of the detent'}`);
    },
    setSelector: (m) => { if (viewState(q).selector !== m) { o.selector = m; plane.mode = m; say(`selector → ${m}`); } },
    turnKnob: (d) => { turnKnob(plane, d); say(`knob ${d > 0 ? '+1' : '-1'}`); },
    trim: (d) => { plane.trim += d; q.userData.trimTurns += d; say(`trim ${d > 0 ? 'nose up' : 'nose down'}`); },
    toggleSwitch: (n) => {
      const up = viewState(q).switches[n] !== 'up';
      o.switches[n] = up ? 'up' : 'down'; plane.switches[n] = up;
      say(`switch ${n} (${SWITCH_NAMES[n]}) ${o.switches[n]}`);
    },
    gear: (pos) => { o.gear = pos; plane.gearDown = pos === 'down'; say(`gear lever ${pos}`); },
    press: (name) => { o.buttons[name] = true; pressApButton(plane, name); say(`${name} pressed`); },
    release: (name) => { delete o.buttons[name]; },
    flaps: (pos) => { o.flaps = pos === 'center' ? undefined : pos; moveFlaps(plane, pos); if (pos !== 'center') say(`flaps lever ${pos} → notch ${plane.flaps}`); },
  };
}

// Mouse (or finger) on a picture -> controls. Click buttons, switches, gear, flaps, DETENT boxes; drag the levers;
// click or drag along the selector labels; click either half of the knob or drag around it; click or drag the trim wheel.
function clickable(canvas, controls) {
  let held = null, drag = null;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * PICTURE_W / r.width, (e.clientY - r.top) * PICTURE_H / r.height]; };
  const knobAngle = (x, y) => Math.atan2(y - GEOMETRY.knob.y, x - GEOMETRY.knob.x) * 180 / Math.PI;
  canvas.addEventListener('pointerdown', (e) => {
    const [x, y] = pos(e);
    const hit = hitTest(x, y);
    if (!hit) return;
    canvas.setPointerCapture?.(e.pointerId);
    if (hit.kind === 'selector') { if (hit.mode) controls.setSelector(hit.mode); drag = { kind: 'selector' }; }
    if (hit.kind === 'knob') { controls.turnKnob(hit.delta); drag = { kind: 'knob', last: knobAngle(x, y), acc: 0 }; }
    if (hit.kind === 'trim') { controls.trim(hit.delta); drag = { kind: 'trim', lastY: y }; }
    if (hit.kind === 'switch') controls.toggleSwitch(hit.n);
    if (hit.kind === 'gear') controls.gear(hit.position);
    if (hit.kind === 'detent') controls.setDetent(hit.n, !controls.isPastDetent(hit.n));
    if (hit.kind === 'button') { controls.press(hit.name); held = () => controls.release(hit.name); }
    if (hit.kind === 'flaps') { controls.flaps(hit.position); held = () => controls.flaps('center'); }   // spring-loaded
    if (hit.kind === 'lever') {
      if (controls.isPastDetent(hit.n)) controls.setDetent(hit.n, false);                        // pushed forward again
      controls.setLever(hit.n, hit.value);
      drag = { kind: 'lever', n: hit.n };
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = pos(e);
    if (drag.kind === 'lever') controls.setLever(drag.n, leverValueAt(y));
    if (drag.kind === 'selector') controls.setSelector(nearestMode(y));
    if (drag.kind === 'knob') {
      const a = knobAngle(x, y);
      drag.acc += ((a - drag.last + 540) % 360) - 180; drag.last = a;
      while (drag.acc >= 20) { controls.turnKnob(1); drag.acc -= 20; }        // one click per 20 degrees, clockwise = +1
      while (drag.acc <= -20) { controls.turnKnob(-1); drag.acc += 20; }
    }
    if (drag.kind === 'trim') {
      while (y - drag.lastY >= 12) { controls.trim(1); drag.lastY += 12; }   // drag down = roll it back = nose up
      while (drag.lastY - y >= 12) { controls.trim(-1); drag.lastY -= 12; }
    }
  });
  const letGo = () => { if (held) { held(); held = null; } drag = null; };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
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
  $('previewBox').hidden = true;                 // real (or pretend) quadrants replace the preview
  const mock = q.hidDevice ? bus?.quadrants.find((m) => m.hidDevice === q.hidDevice) : bus?.quadrants[q.gamepadIndex];
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Turns every light on this quadrant on for 3 seconds, to see which one it is">Light test</button>
    <button type="button" class="forget" title="Disconnect this quadrant and make the browser forget it">Disconnect &amp; forget</button>
    <p class="hint"></p><canvas width="${PICTURE_W}" height="${PICTURE_H}"></canvas><p class="raw"></p><details class="levers"></details>`;
  card.querySelector('h3').textContent = `Throttle quadrant “${q.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.hint').textContent = mock && !actLikeReal
    ? 'Click and drag the picture: it moves this pretend quadrant\'s controls.'
    : 'Click and drag the picture to fly without touching the quadrant; moving a real control takes over again.';
  card.querySelector('.identify').onclick = () => q.identify();
  card.querySelector('.identify').hidden = !q.canLight;
  card.querySelector('.forget').onclick = () => (q.source === 'hid' ? quadrants.forget(q) : q.close()).catch((err) => log('⚠ ' + err.message));
  q.userData.card = card;
  q.userData.ctx = card.querySelector('canvas').getContext('2d');
  wire(q, q.id);
  clickable(card.querySelector('canvas'), mock && !actLikeReal ? mockControls(mock) : pageControls(q, q.id));
  leverSetup(q, card.querySelector('.levers'));
  $('quadrantList').append(card);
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
$('preview').width = PICTURE_W; $('preview').height = PICTURE_H;
preview.userData.ctx = $('preview').getContext('2d');
clickable($('preview'), mockControls(previewBus.quadrants[0]));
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
      state: viewState(q), shown: q.canLight ? q.shown : null, canLight: q.canLight, trimTurns: q.userData.trimTurns,
      flaps: plane.flaps, switchLabels: SWITCH_NAMES, leverLabels: LEVER_NAMES, leverColors: LEVER_COLORS,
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
window.demo = { plane, quadrants, bus, preview, previewBus, tick, viewState };
