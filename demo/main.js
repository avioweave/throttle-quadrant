// main.js - the demo page: a tiny pretend airplane driven by one or more throttle quadrants.
//
//   index.html                  real quadrant (Chrome / Edge): click Connect quadrant, pick it in the browser's window
//   index.html?mock=1           a pretend quadrant behind Connect (&quadrants=2 for two), clickable like the preview
//   index.html?mock=1&real=1    the same, but its picture behaves like a REAL quadrant's (for testing that path)
//   index.html?flat=1           acts as if the browser had no WebGL (no 3D view, the word list carries everything)
// Without any quadrant the page shows a pretend quadrant ("preview") you can click, so it works everywhere.
import { ThrottleQuadrants, createMockQuadrants, LIGHTS, AXIS_NAMES, LEVERS, HANDLE_BUTTONS, HANDLE_SLOT_BUTTON, HANDLE_SECOND_CONTACT, BUTTON_BY_NUMBER } from '../src/index.js';
import { createAirplane, step, lightsFor, turnKnob, shownValue, pressApButton, moveFlaps, goAround, avionicsOn, SWITCH_NAMES, LEVER_NAMES } from './airplane.js';
import { drawPicture, hitTest, leverValueAt, nearestMode, GEOMETRY, PICTURE_W, PICTURE_H, DEFAULT_HANDLES, HANDLE_CHOICES } from './picture.js';
import { drawDisplay, displayHit, DISPLAY_W, DISPLAY_H } from './autopilot-display.js';
import { partItems, litAnnunciators, annunciatorLabel, whyLit } from './parts.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(4, Number(params.get('quadrants')) || 1)) : 0;
const bus = mockCount ? createMockQuadrants(mockCount) : null;
const actLikeReal = params.has('real');
const quadrants = new ThrottleQuadrants(bus ? { hid: bus.hid, gamepads: bus.gamepads } : {});
const plane = createAirplane();
const support = ThrottleQuadrants.support();
const canUseHid = !!bus || (support.hid && support.secure);
// every handle button seen on a real quadrant, slot by slot: slot 1 #29; slot 2 #9 (+ #29 on its bottom+middle
// contact); slot 3 #10 and #30; slot 4 #11 and #48; slot 5 #12 (protocol.js HANDLE_SLOT_BUTTON, HANDLE_SECOND_CONTACT)
const SLOT_ORDER = [29, 9, 10, 30, 11, 48, 12];
const GA_KEY = 'avioweave-throttle-quadrant.goAround';
const HANDLES_KEY = 'avioweave-throttle-quadrant.handles';

// ---------------------------------------------------------------- handles fitted (how the pictures draw the levers)
// The handles plug onto the levers, so each quadrant can look different. Default: the test quadrant's setup.
let handles = { ...DEFAULT_HANDLES };
try { const v = JSON.parse(localStorage.getItem(HANDLES_KEY)); if (v) for (const n of LEVERS) if (v[n] in HANDLE_CHOICES) handles[n] = v[n]; } catch { /* none saved */ }
function handlesSetting(box) {
  box.innerHTML = '<summary>Handles fitted (how the pictures draw each lever; the go-around handle\'s slot picks the go-around button) <span class="slot6note warnText" hidden></span></summary><p></p>';
  const row = box.querySelector('p');
  for (const n of LEVERS) {
    const label = document.createElement('label');
    label.innerHTML = `Lever ${n} <select data-lever="${n}">${Object.entries(HANDLE_CHOICES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`;
    const sel = label.querySelector('select'); sel.value = handles[n];
    sel.onchange = () => { handles = { ...handles, [n]: sel.value }; try { localStorage.setItem(HANDLES_KEY, JSON.stringify(handles)); } catch { /* private mode */ } handlesChanged(); };
    row.append(label, ' ');
  }
  const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Default'; reset.className = 'resetHandles';
  reset.onclick = () => { handles = { ...DEFAULT_HANDLES }; try { localStorage.removeItem(HANDLES_KEY); } catch { /* */ } box.querySelectorAll('select').forEach((s) => { s.value = handles[s.dataset.lever]; }); handlesChanged(); };
  row.append(reset);
  handlesChanged();
}
// Slot 6 has no metal contacts for a handle button (seen on a real quadrant): a go-around handle there can't report.
const SLOT6_NOTE = 'slot 6 has no button contacts';
function slot6Notes() {
  const note = handles[6] === 'black-ga' ? SLOT6_NOTE : '';
  document.querySelectorAll('.slot6note').forEach((el) => { el.textContent = note ? `(go-around handle: ${note})` : ''; el.hidden = !note; });
}
function handlesChanged() {
  slot6Notes();
  if (!taughtGoAround) setGoAround(null);   // the default follows the go-around handle
}

// ---------------------------------------------------------------- go-around button (which button numbers count)
// Default: the button of the slot the go-around handle is fitted in ("Handles fitted"; slot 1 = #29, 2 = #9, 3 = #10,
// 4 = #11, 5 = #12, slot 6 none). "Teach" stores one number instead, until "Default".
function loadTaught() {
  try { const v = JSON.parse(localStorage.getItem(GA_KEY)); if (Array.isArray(v) && v.length) return v.map(Number); } catch { /* none saved */ }
  return null;
}
const goAroundFromHandles = () => LEVERS.filter((n) => handles[n] === 'black-ga' && HANDLE_SLOT_BUTTON[n]).map((n) => HANDLE_SLOT_BUTTON[n]);
let taughtGoAround = loadTaught();
let goAroundButtons = taughtGoAround || goAroundFromHandles();
let teachGoAround = null;                    // a function waiting for the next button press, while teaching
/** list = taught button numbers, or null for the default (follow the go-around handle) */
function setGoAround(list) {
  taughtGoAround = list;
  goAroundButtons = list || goAroundFromHandles();
  try { if (!list) localStorage.removeItem(GA_KEY); else localStorage.setItem(GA_KEY, JSON.stringify(list)); } catch { /* private mode */ }
  document.querySelectorAll('.gaNumbers').forEach((el) => { el.textContent = goAroundText(); });
}
function goAroundText() {
  if (taughtGoAround) return `${taughtGoAround.map((n) => '#' + n).join(', ')} (taught)`;
  if (goAroundButtons.length) return `${goAroundButtons.map((n) => '#' + n).join(', ')} (go-around handle in slot ${goAroundButtons.map((n) => HANDLE_BUTTONS[n]).join(', ')})`;
  return handles[6] === 'black-ga' ? `none: ${SLOT6_NOTE}` : 'none (no go-around handle fitted)';
}
// A button the picture does not draw on its own: the handle buttons, and any number the tables don't list
const isOtherButton = (n) => n in HANDLE_BUTTONS || !BUTTON_BY_NUMBER[n];
const SLOT_OF = Object.fromEntries(Object.entries(HANDLE_SLOT_BUTTON).map(([slot, n]) => [n, Number(slot)]));
const SECOND_OF = Object.fromEntries(Object.entries(HANDLE_SECOND_CONTACT).map(([slot, n]) => [n, Number(slot)]));
const slotsOf = (n) => [...new Set([SLOT_OF[n], SECOND_OF[n]].filter(Boolean))].sort();
function otherName(n) {
  if (n === 29) return 'lever 1 handle button #29 (also lever 2\'s bottom+middle contact)';
  if (n in SLOT_OF) return `lever ${SLOT_OF[n]} handle button #${n}`;
  if (n in SECOND_OF) return `lever ${SECOND_OF[n]} handle, bottom+middle contact #${n}`;
  return `button #${n}, not in the tables`;
}

// One click of the autopilot knob: flash its DEC or INC half in the picture, change the selected number, log it
function knobClick(q, label, delta, suffix = '') {
  q.userData.knobTurns += delta;
  q.userData.knobFlash = { dir: delta, at: performance.now() };
  const v = turnKnob(plane, delta);
  log(`${label}: knob ${delta > 0 ? 'INC' : 'DEC'}${v === null ? ' (turn the selector first)' : ` → ${plane.mode} ${shownValue(plane, plane.mode)}`}${suffix}`);
}
function handleButton(q, label, n, pressed, suffix = '') {
  if (isOtherButton(n)) {
    log(`${label}: #${n} ${pressed ? 'pressed' : 'released'} (${otherName(n)}${goAroundButtons.includes(n) ? ', go-around' : ''})${suffix}`);
    if (!SLOT_ORDER.includes(n)) q.userData.seen.add(n);   // unlisted numbers get a chip once seen
    if (pressed) q.userData.lastPress[n] = performance.now();
  }
  if (!pressed) return;
  if (teachGoAround) { teachGoAround(n); return; }
  if (goAroundButtons.includes(n)) { goAround(plane); log(`${label}: GO AROUND (button #${n}): full power, flaps 1`); }
}
const AP_NAMES = ['HDG', 'NAV', 'APR', 'REV', 'ALT', 'VS', 'IAS', 'AUTOPILOT'];

// ---------------------------------------------------------------- what the quadrant controls do
// Every hardware event also clears the matching on-screen override (see pageControls): the hardware wins.
function wire(q, label) {
  Object.assign(q.userData, { trimTurns: 0, knobTurns: 0, knobFlash: { dir: 0, at: 0 }, seen: new Set(), lastPress: {} });
  const over = (q.userData.over = { levers: {}, switches: {}, pastDetent: {}, buttons: {}, numbers: new Set() });
  q.addEventListener('lever', (e) => { delete over.levers[e.detail.lever]; plane.levers[e.detail.lever] = e.detail.value; });
  q.addEventListener('detent', (e) => {
    delete over.pastDetent[e.detail.lever];
    if (e.detail.lever === 1) plane.reverse = e.detail.past;
    log(`${label}: lever ${e.detail.lever} ${e.detail.past ? 'pulled back past the detent' : 'forward of the detent'}`);
  });
  q.addEventListener('button', (e) => {
    delete over.buttons[e.detail.control];
    if (e.detail.pressed && AP_NAMES.includes(e.detail.control)) pressApButton(plane, e.detail.control);
    over.numbers.delete(e.detail.number);
    if (AP_NAMES.includes(e.detail.control)) log(`${label}: ${e.detail.control} (button ${e.detail.number}) ${e.detail.pressed ? 'pressed' : 'released'}`);
    handleButton(q, label, e.detail.number, e.detail.pressed);
  });
  q.addEventListener('selector', (e) => { over.selector = undefined; plane.mode = e.detail.mode; log(`${label}: selector → ${e.detail.mode}`); });
  q.addEventListener('knob', (e) => knobClick(q, label, e.detail.delta));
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
    levers: { ...s.levers, ...o.levers }, switches: { ...s.switches, ...o.switches }, pressed: new Set([...s.pressed, ...o.numbers]),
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
    pressNumber: (n) => mock.press(n), releaseNumber: (n) => mock.release(n),
  };
}
function pageControls(q, label) {
  const o = q.userData.over;
  const say = (text) => log(`${label}: ${text} (on screen)`);
  return {
    setLever: (n, v) => { o.levers[n] = v; plane.levers[n] = v; },
    isPastDetent: (n) => !!viewState(q).pastDetent[n],
    setDetent: (n, past) => {
      o.pastDetent[n] = past;
      if (past) { o.levers[n] = 0; plane.levers[n] = 0; }
      if (n === 1) plane.reverse = past;
      say(`lever ${n} ${past ? 'pulled back past the detent' : 'forward of the detent'}`);
    },
    setSelector: (m) => { if (viewState(q).selector !== m) { o.selector = m; plane.mode = m; say(`selector → ${m}`); } },
    turnKnob: (d) => knobClick(q, label, d, ' (on screen)'),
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
    pressNumber: (n) => { o.numbers.add(n); handleButton(q, label, n, true, ' (on screen)'); },
    releaseNumber: (n) => { if (o.numbers.delete(n)) handleButton(q, label, n, false, ' (on screen)'); },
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

// ---------------------------------------------------------------- other buttons strip
// Every button the picture doesn't draw by itself (lever handle buttons, numbers the tables don't list) as a chip
// that lights while it is held. Click a chip to press that button from the page.
function otherButtons(q, box, controls) {
  box.innerHTML = '<span class="hint" title="Buttons on the lever handles (L1 = lever 1), and any button number the tables don\'t list once pressed. An empty handle slot reports nothing; slot 6 has no button contacts.">Handle buttons:</span> <span class="chips"></span> <span class="hint slot6note" hidden></span>';
  box.addEventListener('pointerdown', (e) => {
    const n = Number(e.target.dataset?.n); if (!n) return;
    controls.pressNumber(n);
    const up = () => { controls.releaseNumber(n); removeEventListener('pointerup', up); };
    addEventListener('pointerup', up);
  });
  q.userData.others = box.querySelector('.chips');
  slot6Notes();
}
function drawOthers(q) {
  const el = q.userData.others; if (!el) return;
  const pressed = viewState(q).pressed, now = performance.now();
  const list = [...SLOT_ORDER, ...[...q.userData.seen].sort((a, b) => a - b)];
  list.forEach((n, i) => {
    let c = el.children[i];
    if (!c || Number(c.dataset.n) !== n) { c = document.createElement('button'); c.type = 'button'; c.className = 'chip'; c.dataset.n = n; el.insertBefore(c, el.children[i] || null); }
    // compact: "L5 #12 GA"; the full name ("lever 5 handle button #12") is in the tooltip and the log
    const slots = slotsOf(n);
    const text = `${slots.length ? `L${slots.join('/L')} ` : ''}#${n}${goAroundButtons.includes(n) ? ' GA' : ''}`;
    if (c.textContent !== text) c.textContent = text;
    c.title = `${otherName(n)}${goAroundButtons.includes(n) ? ', counts as the go-around button' : ''}`;
    c.classList.toggle('on', pressed.has(n) || now - (q.userData.lastPress[n] || 0) < 300);
  });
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
  // go-around: which handle button(s) count; Teach = press the button and the page learns its number
  const ga = document.createElement('p');
  ga.innerHTML = 'Go-around button: <b class="gaNumbers"></b> <button type="button" class="teachGa">Teach</button> <button type="button" class="resetGa" title="Back to the button of the slot the go-around handle is fitted in (Handles fitted)">Default</button>';
  ga.querySelector('.gaNumbers').textContent = goAroundText();
  const teachGa = ga.querySelector('.teachGa');
  teachGa.onclick = () => {
    teachGa.textContent = 'Press the go-around button now…';
    teachGoAround = (n) => { teachGoAround = null; setGoAround([n]); teachGa.textContent = 'Teach'; log(`go-around button is now #${n}`); };
  };
  ga.querySelector('.resetGa').onclick = () => { teachGoAround = null; teachGa.textContent = 'Teach'; setGoAround(null); };
  box.append(ga);
}

// ---------------------------------------------------------------- one card per connected quadrant
quadrants.addEventListener('connect', (e) => {
  const q = e.detail.quadrant;
  $('previewBox').hidden = true;                 // real (or pretend) quadrants replace the preview
  const mock = q.hidDevice ? bus?.quadrants.find((m) => m.hidDevice === q.hidDevice) : bus?.quadrants[q.gamepadIndex];
  const card = document.createElement('div');
  card.className = 'card qcard';                  // qcard: a connected quadrant, a little less room for its picture
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Turns every light on this quadrant on for 3 seconds, to see which one it is">Light test</button>
    <button type="button" class="forget" title="Disconnect this quadrant and make the browser forget it">Forget</button>
    <button type="button" class="copyReport" title="Copy a plain-text report (device, descriptor, held buttons, axes, the log) to paste into a message">Copy report</button>
    <canvas class="pic" width="${PICTURE_W}" height="${PICTURE_H}"></canvas><div class="others"></div><p class="hint"></p><p class="raw"></p><details class="levers"></details>`;
  card.querySelector('h3').textContent = `Throttle quadrant “${q.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.hint').textContent = mock && !actLikeReal
    ? 'Click and drag the picture: it moves this pretend quadrant\'s controls.'
    : 'Click and drag the picture to fly without touching the quadrant; moving a real control takes over again.';
  card.querySelector('.identify').onclick = () => q.identify();
  card.querySelector('.copyReport').onclick = () => copyReport(q, card.querySelector('.copyReport'));
  card.querySelector('.identify').hidden = !q.canLight;
  card.querySelector('.forget').onclick = () => (q.source === 'hid' ? quadrants.forget(q) : q.close()).catch((err) => log('⚠ ' + err.message));
  q.userData.card = card;
  q.userData.ctx = card.querySelector('canvas').getContext('2d');
  wire(q, q.id);
  const controls = (q.userData.controls = mock && !actLikeReal ? mockControls(mock) : pageControls(q, q.id));
  clickable(card.querySelector('canvas'), controls);
  otherButtons(q, card.querySelector('.others'), controls);
  leverSetup(q, card.querySelector('.levers'));
  $('quadrantList').append(card);
  log(`${q.id} connected (${q.source === 'hid' ? 'WebHID: buttons, switches, levers and lights' : 'game controller: levers and buttons 1-32, no lights'})`);
  // what the device describes itself as (read from the browser's copy of the descriptor: nothing is sent or read)
  if (q.descriptorText) log(`${q.id}: ${q.descriptorText}`);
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
preview.userData.controls = mockControls(previewBus.quadrants[0]);
clickable($('preview'), preview.userData.controls);
otherButtons(preview, $('previewOthers'), preview.userData.controls);

handlesSetting($('handlesBox'));

// ---------------------------------------------------------------- the on-screen autopilot display
// Clicks go to the first connected quadrant's picture controls (or the preview's), so the picture's selector and
// buttons, the quadrant's lights and the display all agree.
const apCtx = $('apDisplay').getContext('2d');
const activeControls = () => (quadrants.quadrants.find((q) => q.userData.controls) || preview).userData.controls;
$('apDisplay').addEventListener('pointerdown', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const hit = displayHit((e.clientX - r.left) * DISPLAY_W / r.width, (e.clientY - r.top) * DISPLAY_H / r.height);
  if (!hit) return;
  const c = activeControls();
  if (hit.kind === 'mode') c.setSelector(hit.mode);
});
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

// ---------------------------------------------------------------- the 3D airplane (or, without WebGL, words only)
let view3d = null;
if (!params.has('flat')) {
  try { view3d = (await import('./plane3d/scene.js')).createView3d($('view3d')); } catch (err) { console.warn('3D view not available:', err); }
}
if (view3d) {
  view3d.sync(plane);
  view3d.start();
  // one fixed look, as on the switch panel demo: its default paint (white, red and navy stripes) in a dim hangar
  $('camera').onchange = () => view3d.setView($('camera').value);
} else {
  $('view3d').classList.add('flat');
  $('view3d').querySelector('.nogl').hidden = false;
}
const WARNINGS = new Set(['MASTER_WARNING', 'ENGINE_FIRE']);
function drawWords(lights) {
  // the warning lights the pretend airplane has on (the same ones the quadrant shows)
  const lit = litAnnunciators(lights), ann = $('annunciators');
  const html = lit.length ? lit.map((n) => `<span class="${WARNINGS.has(n) ? 'warn' : ''}">${annunciatorLabel(n)}</span>`).join('') : 'no warning lights on';
  if (ann.dataset.html !== html) { ann.innerHTML = html; ann.dataset.html = html; }
  // ...and why each is lit, in plain words (e.g. the mixture at cutoff stops the engine)
  const why = whyLit(plane, lightsFor(plane)).join(' '), whyEl = $('why');
  if (whyEl.textContent !== why) { whyEl.textContent = why; whyEl.hidden = !why; }
  const items = partItems(plane), list = $('partsList');
  items.forEach(([name, state, what], i) => {
    const li = list.children[i] || list.appendChild(document.createElement('li'));
    const text = `${name}: ${state}. ${what}`;
    if (li.dataset.text !== text) { li.dataset.text = text; li.innerHTML = ''; const b = document.createElement('b'); b.textContent = `${name}: ${state}.`; li.append(b, ` ${what}`); }
  });
}

// ---------------------------------------------------------------- 10 times a second: fly, light, draw
const allLights = (on) => Object.fromEntries(LIGHTS.map((l) => [l.name, !!on[l.name]]));
function tick() {
  step(plane, 0.1);
  const lights = allLights(lightsFor(plane));
  drawWords(lights);
  const list = [...quadrants.quadrants, ...($('previewBox').hidden ? [] : [preview])];
  for (const q of list) {
    if (q.canLight) q.setLights(lights);         // unchanged lights are not sent again, so this is cheap
    const f = q.userData.knobFlash;
    drawPicture(q.userData.ctx, {
      state: viewState(q), shown: q.canLight ? q.shown : null, canLight: q.canLight, trimTurns: q.userData.trimTurns,
      knobFlash: performance.now() - f.at < 700 ? f.dir : 0, knobFade: 1 - (performance.now() - f.at) / 700,
      flaps: plane.flaps, switchLabels: SWITCH_NAMES, leverLabels: LEVER_NAMES, handles,
    });
    drawOthers(q);
    const raw = q.userData.card?.querySelector('.raw'), k = q.pulses;
    const rawText = `Axes: ${Object.entries(q.state.axes).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ') || '(none yet)'}  |  Buttons held: ${[...q.state.pressed].sort((a, b) => a - b).join(', ') || 'none'}` +
      `  |  Clicks counted: knob INC (#13) ${k.KNOB_UP} · DEC (#14) ${k.KNOB_DOWN} · trim up (#23) ${k.TRIM_UP} · down (#22) ${k.TRIM_DOWN}`;
    if (raw && raw.textContent !== rawText) { raw.textContent = rawText; raw.title = rawText; }
  }
  const p = plane, s = p.selected, on = (b) => (b ? 'ON' : 'off');
  drawDisplay(apCtx, { selected: p.selected, mode: p.mode, powered: avionicsOn(p), goAround: p.goAround > 0 });
  const gear = p.gearPos >= 1 ? 'down (3 green)' : p.gearPos <= 0 ? 'up' : 'moving (red)';
  const pct = (n) => `${Math.round((p.levers[n] ?? 0) * 100)}%`;
  $('readout').textContent = `Engine ${p.engine ? 'running' : p.cranking ? 'cranking…' : 'stopped'} · ${Math.round(p.rpm)} rpm · ${Math.round(p.speed)} kt${p.reverse ? ' · REVERSE' : ''} · gear ${gear} · flaps ${p.flaps} · trim ${p.trim > 0 ? '+' : ''}${p.trim}` +
    ` · cowl flaps ${pct(4)} · carb heat ${pct(5)} · cabin heat ${pct(6)}` +
    `  |  Battery ${on(p.switches[1])} · avionics ${on(avionicsOn(p))} (with the battery) · fuel pump ${on(p.switches[2])} · parking brake ${on(p.switches[5])} · door ${p.switches[6] ? 'OPEN' : 'closed'}` +
    `  |  Autopilot ${p.ap.AUTOPILOT ? 'ON' : 'off'} · selector ${p.mode || '?'} · ALT ${s.ALT} · VS ${s.VS} · IAS ${s.IAS} · HDG ${shownValue(p, 'HDG')} · CRS ${shownValue(p, 'CRS')}`;
  $('goAround').hidden = !(p.goAround > 0);
}
setInterval(tick, 100);
tick();

// ---------------------------------------------------------------- Copy report (for testers to paste)
function reportText(q) {
  const d = q.hidDevice, hex = (n) => (n ?? 0).toString(16).padStart(4, '0');
  return [
    'AvioWeave Throttle Quadrant demo report',
    `page: ${location.href}`,
    `browser: ${navigator.userAgent}`,
    `quadrant: ${q.id}, ${q.source === 'hid' ? 'WebHID' : 'game controller'}${d ? `, "${d.productName || ''}" USB ${hex(d.vendorId)}:${hex(d.productId)}` : ''}`,
    q.descriptorText || 'descriptor: (not available on this path)',
    `buttons held: ${[...q.state.pressed].sort((a, b) => a - b).join(', ') || 'none'}`,
    `axes: ${Object.entries(q.state.axes).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ') || '(none yet)'}`,
    `levers: ${Object.entries(q.state.levers).map(([n, v]) => `${n}=${v === null ? '?' : v.toFixed(3)}`).join(' ')}`,
    `clicks counted: knob INC ${q.pulses.KNOB_UP}, DEC ${q.pulses.KNOB_DOWN}; trim up ${q.pulses.TRIM_UP}, down ${q.pulses.TRIM_DOWN}`,
    'log (newest first):',
    ...[...$('log').children].map((li) => '  ' + li.textContent),
  ].join('\n');
}
async function copyReport(q, button) {
  const text = reportText(q);
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    // older or locked-down browsers: select a hidden text box and copy that
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  q.userData.lastReport = text;
  button.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { button.textContent = 'Copy report'; }, 1500);
  log(ok ? `${q.id}: report copied (${text.split('\n').length} lines); paste it into a message` : `${q.id}: could not copy the report`);
}

function log(text) {
  const logList = $('log');
  const li = document.createElement('li'); li.textContent = text;
  logList.prepend(li);
  while (logList.children.length > 16) logList.lastChild.remove();
}

// for tests and the browser console
window.demo = { reportText, plane, quadrants, bus, preview, previewBus, tick, viewState, view3d, partItems, get goAroundButtons() { return goAroundButtons; } };
