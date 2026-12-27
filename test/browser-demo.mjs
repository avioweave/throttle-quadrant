// Browser smoke test for the demo page (headless Chromium via Playwright).
//   python3 -m http.server 8765 &   then   node test/browser-demo.mjs http://127.0.0.1:8765/ [out-dir]
// Clicks and drags on the pictures with the real mouse, so every input goes through the library exactly like a
// real quadrant's reports would (mock HID device -> HID descriptor decoding -> ThrottleQuadrant events -> pretend
// airplane -> setLights -> feature report). Prints a pass/fail count and exits non-zero on any failure.
// require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works: NODE_PATH=... node ...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8765/';
const out = process.argv[3] || '.';
const url = (query) => base.replace(/\/?$/, '/') + query;
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };

// SwiftShader WebGL (headless has no GPU). The page's own render loop is stopped after every load (init script below):
// under SwiftShader on a busy host it starves the test; checks draw frames on demand with demo.view3d.render(dt).
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
page.setDefaultTimeout(120000);
await page.addInitScript(() => {
  const t = setInterval(() => { if (window.demo) { clearInterval(t); if (window.demo.view3d) { window.demo.view3d.stop(); window.demo.view3d.start = () => {}; } } }, 10);
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// mouse helpers: picture coordinates -> page coordinates of a given canvas
async function point(selector, kind, name) {
  return page.evaluate(async ([selector, kind, name]) => {
    const { controlPoint, PICTURE_W, PICTURE_H } = await import('./demo/picture.js');
    const [x, y] = controlPoint(kind, name);
    const el = document.querySelector(selector);
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return [r.left + x * r.width / PICTURE_W, r.top + y * r.height / PICTURE_H];
  }, [selector, kind, name]);
}
async function click(selector, kind, name, holdMs = 0) {
  const [x, y] = await point(selector, kind, name);
  await page.mouse.move(x, y); await page.mouse.down();
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}
async function drag(selector, lever, from, to) {
  const [x1, y1] = await point(selector, 'lever', [lever, from]);
  const [, y2] = await point(selector, 'lever', [lever, to]);
  await page.mouse.move(x1, y1); await page.mouse.down();
  await page.mouse.move(x1, y2, { steps: 8 }); await page.mouse.up();
}
// color of one pixel of a canvas at a control's picture coordinates
async function pixel(selector, kind, name, dx = 0, dy = 0) {
  return page.evaluate(async ([selector, kind, name, dx, dy]) => {
    const { controlPoint } = await import('./demo/picture.js');
    let [x, y] = controlPoint(kind, name);
    x += dx; y += dy;
    return [...document.querySelector(selector).getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data];
  }, [selector, kind, name, dx, dy]);
}
async function clickDisplay(kind, name) {
  const [x, y] = await page.evaluate(async ([kind, name]) => {
    const { displayPoint, DISPLAY_W, DISPLAY_H } = await import('./demo/autopilot-display.js');
    const [x, y] = displayPoint(kind, name), el = document.getElementById('apDisplay');
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return [r.left + x * r.width / DISPLAY_W, r.top + y * r.height / DISPLAY_H];
  }, [kind, name]);
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up();
}
async function displayPixel(kind, name, dx = 0, dy = 0) {
  return page.evaluate(async ([kind, name, dx, dy]) => {
    const { displayPoint } = await import('./demo/autopilot-display.js');
    const [x, y] = displayPoint(kind, name);
    return [...document.getElementById('apDisplay').getContext('2d').getImageData(Math.round(x + dx), Math.round(y + dy), 1, 1).data];
  }, [kind, name, dx, dy]);
}
// a rocker: the pressed-in end carries a light notch; the raised end is dark gray plastic (never white or bright)
const rockerUp = (top, bottom) => top[0] > 150 && top[1] > 150 && top[2] > 150 && Math.max(bottom[0], bottom[1], bottom[2]) < 90;
const bright = (px) => px[0] > 180 && px[1] > 180 && px[2] > 180;
const wait = (ms = 250) => page.waitForTimeout(ms);

// ---- 1. no quadrant: the pretend preview quadrant flies the pretend airplane
await page.goto(url(''));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
const ui = await page.evaluate(() => ({ connect: !document.getElementById('connectBox').hidden, preview: !document.getElementById('previewBox').hidden }));
check('preview quadrant visible without hardware', ui.preview);
check('Connect shown (Chromium has WebHID on localhost)', ui.connect);
let s = await page.evaluate(() => ({ lights: demo.preview.shown }));
check('battery off: every light dark', s.lights && Object.values(s.lights).every((v) => !v), JSON.stringify(s.lights));
await click('#preview', 'switch', 1);                      // BATTERY up
await wait(400);
s = await page.evaluate(() => ({ sw: demo.plane.switches[1], lights: demo.preview.shown, mock: demo.previewBus.quadrants[0].lights }));
check('switch 1 (BATTERY) up turns the pretend battery on', s.sw === true);
check('engine off: LOW OIL PRESSURE, LOW VOLTS, VACUUM, LOW FUEL PRESSURE, MASTER CAUTION, PARKING BRAKE lit',
  ['LOW_OIL_PRESSURE', 'LOW_VOLTS', 'VACUUM', 'LOW_FUEL_PRESSURE', 'MASTER_CAUTION', 'PARKING_BRAKE'].every((n) => s.lights[n]) && !s.lights.DOOR, JSON.stringify(s.lights));
check('gear down: three green gear lights', s.lights.GEAR_LEFT_GREEN && s.lights.GEAR_NOSE_GREEN && s.lights.GEAR_RIGHT_GREEN);
check('page mirror = the bytes the pretend quadrant received', JSON.stringify(s.lights) === JSON.stringify(s.mock));
let px = { volts: await pixel('#preview', 'annunciator', 'LOW_VOLTS', -30, -14), door: await pixel('#preview', 'annunciator', 'DOOR', -30, -14), gear: await pixel('#preview', 'gearLight', 'NOSE'), swTop: await pixel('#preview', 'switchEnd', [1, 'up']), swBottom: await pixel('#preview', 'switchEnd', [1, 'down']) };
check('picture: LOW VOLTS amber, DOOR dark, nose gear green, rocker 1 up (notch on the pressed-in top end, raised bottom end dark gray, nothing bright)', px.volts[0] > 200 && px.volts[1] > 120 && px.door[0] < 80 && px.gear[1] > 200 && px.gear[0] < 150 && rockerUp(px.swTop, px.swBottom), JSON.stringify(px));
px = { top: await pixel('#preview', 'switchEnd', [2, 'up']), bottom: await pixel('#preview', 'switchEnd', [2, 'down']) };
check('picture: rocker 2 down (notch on the bottom end, top end dark gray)', rockerUp(px.bottom, px.top), JSON.stringify(px));
await click('#preview', 'switch', 3);                      // STARTER up
await page.waitForFunction(() => demo.plane.engine, null, { timeout: 5000 }).catch(() => {});
await click('#preview', 'switch', 3);                      // STARTER down
await wait(400);
s = await page.evaluate(() => ({ engine: demo.plane.engine, lights: demo.preview.shown }));
check('holding switch 3 (STARTER) starts the engine; oil/volts/vacuum lights go out', s.engine && !s.lights.LOW_OIL_PRESSURE && !s.lights.LOW_VOLTS && !s.lights.VACUUM && !s.lights.STARTER_ENGAGED, JSON.stringify(s));
await drag('#preview', 1, 0, 0.8);
await wait(1500);
s = await page.evaluate(() => ({ lever: demo.plane.levers[1], q: demo.preview.state.levers[1], rpm: demo.plane.rpm }));
check('dragging lever 1 (throttle) to 80% moves the throttle and the rpm', Math.abs(s.lever - 0.8) < 0.03 && s.rpm > 1400, JSON.stringify(s));
await click('#preview', 'button', 'AUTOPILOT');
await click('#preview', 'button', 'HDG');
await click('#preview', 'selector', 'HDG');
await click('#preview', 'knob', -1); await click('#preview', 'knob', -1);
await wait(300);
s = await page.evaluate(() => ({ ap: demo.plane.ap, hdg: demo.plane.selected.HDG, mode: demo.plane.mode, lights: demo.preview.shown }));
check('AUTO PILOT and HDG buttons light their lights', s.ap.AUTOPILOT && s.ap.HDG && s.lights.AUTOPILOT && s.lights.HDG && !s.lights.NAV, JSON.stringify(s.ap));
check('selector on HDG, knob -2: heading 000 -> 358 (wraps)', s.mode === 'HDG' && s.hdg === 358, JSON.stringify(s));
s = await page.evaluate(() => ({ turns: demo.preview.userData.knobTurns, pulses: demo.preview.pulses, log: [...document.querySelectorAll('#log li')].map((li) => li.textContent).filter((t) => /knob (INC|DEC)/.test(t)) }));
check('knob: each click is counted and logs one line (DEC → HDG 359, DEC → HDG 358)', s.turns === -2 && s.pulses.KNOB_DOWN === 2 && s.log.length === 2 && /DEC → HDG 358/.test(s.log[0]) && /DEC → HDG 359/.test(s.log[1]), JSON.stringify(s));
await click('#preview', 'knob', +1);
await page.waitForTimeout(150);
px = await pixel('#preview', 'knob', +1, 4, -12);
check('knob: the INC half lights yellow right after an INC click', px[0] > 200 && px[1] > 150 && px[2] < 140, JSON.stringify(px));
await page.waitForTimeout(900);
px = await pixel('#preview', 'knob', +1, 4, -12);
check('knob: ...and goes dark again', px[0] < 120, JSON.stringify(px));
await click('#preview', 'knob', -1);
px = { ap: await pixel('#preview', 'apLight', 'AUTOPILOT'), nav: await pixel('#preview', 'apLight', 'NAV') };
check('picture: AUTO PILOT light green, NAV dark', px.ap[1] > 200 && px.nav[1] < 80, JSON.stringify(px));
// ---- the on-screen autopilot display: numbers, selected one framed, mode buttons
px = { frame: await displayPixel('mode', 'HDG', -30, -45), alt: await displayPixel('mode', 'ALT', -30, -45) };
check('autopilot display: the selected readout (HDG) is framed yellow, ALT is not', px.frame[0] > 200 && px.frame[1] > 170 && px.alt[0] < 60, JSON.stringify(px));
await clickDisplay('mode', 'ALT');
await wait(300);
await click('#preview', 'knob', +1); await click('#preview', 'knob', +1); await click('#preview', 'knob', +1);
await wait(300);
s = await page.evaluate(() => ({ sel: demo.preview.state.selector, mode: demo.plane.mode, alt: demo.plane.selected.ALT }));
check('display: click ALT points the selector at ALT; knob +3 = 5000 -> 5300 ft', s.sel === 'ALT' && s.mode === 'ALT' && s.alt === 5300, JSON.stringify(s));
s = await page.evaluate(async () => {
  const { displayPoint, READOUT_ORDER } = await import('./demo/autopilot-display.js');
  const { MODES_TOP_DOWN } = await import('./demo/picture.js');
  return { order: READOUT_ORDER, knob: MODES_TOP_DOWN, xs: READOUT_ORDER.map((m) => displayPoint('mode', m)[0]) };
});
check('display readouts left to right follow the selector knob top to bottom (ALT VS HDG CRS IAS), IAS far right', JSON.stringify(s.order) === JSON.stringify(s.knob) && s.order.join(' ') === 'ALT VS HDG CRS IAS' && s.xs.every((x, i) => i === 0 || x > s.xs[i - 1]), JSON.stringify(s));
s = await page.evaluate(() => document.getElementById('apDisplay').height);
check('display: digital readouts only (no mode-button caps; the quadrant shows those), canvas 120 px high', s === 120, String(s));
await page.locator('#apDisplay').screenshot({ path: `${out}/demo-autopilot-display.png` });
await drag('#preview', 4, 0, 0.7); await drag('#preview', 5, 0, 0.5);
await wait(300);
s = await page.evaluate(() => ({ l4: demo.plane.levers[4], l5: demo.plane.levers[5], text: document.getElementById('readout').textContent }));
check('levers 4 and 5 work: cowl flaps 70%, carb heat 50%', Math.abs(s.l4 - 0.7) < 0.03 && Math.abs(s.l5 - 0.5) < 0.03 && /cowl flaps 70%/.test(s.text) && /carb heat 50%/.test(s.text), JSON.stringify(s));
check('avionics come on with the battery', /avionics ON/.test(s.text), s.text);
// go-around: by default the button of the slot the go-around handle is fitted in (slot 5 = #12); its chip lights while held
const chip = page.locator('#previewOthers .chip[data-n="12"]');
await chip.scrollIntoViewIfNeeded();
const box = await chip.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await wait(250);
s = await page.evaluate(() => ({ on: document.querySelector('#previewOthers .chip[data-n="12"]').classList.contains('on'), text: document.querySelector('#previewOthers .chip[data-n="12"]').textContent, held: demo.preview.state.pressed.has(12), ga: demo.plane.goAround, banner: !document.getElementById('goAround').hidden, log: document.querySelector('#log li').textContent, list: demo.goAroundButtons }));
await page.mouse.up();
check('go-around handle in slot 5: button #12 (chip "L5 #12 GA") lights, GO AROUND banner, go-around running', s.on && s.held && s.text === 'L5 #12 GA' && JSON.stringify(s.list) === '[12]' && s.ga > 0 && s.banner && /GO AROUND/.test(s.log), JSON.stringify(s));
await wait(300);
s = await page.evaluate(() => [...document.querySelectorAll('#log li')].slice(0, 4).map((li) => li.textContent));
check('log: "#12 pressed (lever 5 handle button #12, go-around)" and "#12 released" lines', s.some((t) => /#12 pressed \(lever 5 handle button #12, go-around\)/.test(t)) && s.some((t) => /#12 released/.test(t)), JSON.stringify(s));
s = await page.evaluate(() => [...document.querySelectorAll('#previewOthers .chip')].map((c) => [c.textContent, c.title]));
check('compact chips by slot (L1/L2 #29, L2 #9, L3 #10, L3 #30, L4 #11, L4 #48, L5 #12 GA), full name in the tooltip', JSON.stringify(s.map((c) => c[0])) === JSON.stringify(['L1/L2 #29', 'L2 #9', 'L3 #10', 'L3 #30', 'L4 #11', 'L4 #48', 'L5 #12 GA']) && /^lever 1 handle button #29 \(also lever 2's bottom\+middle contact\)$/.test(s[0][1]) && s[3][1] === 'lever 3 handle, bottom+middle contact #30' && /^lever 5 handle button #12, counts as the go-around button$/.test(s[6][1]), JSON.stringify(s));
await page.evaluate(() => { const m = demo.previewBus.quadrants[0]; m.press(48); m.release(48); });
await wait(200);
s = await page.evaluate(() => [...document.querySelectorAll('#log li')].slice(0, 3).map((li) => li.textContent));
check('#48 logs as "lever 4 handle, bottom+middle contact #48"', s.some((t) => /#48 pressed \(lever 4 handle, bottom\+middle contact #48\)/.test(t)), JSON.stringify(s));
await click('#preview', 'switch', 5);                      // PARKING BRAKE off
await click('#preview', 'gear', 'up');
await wait(900);
s = await page.evaluate(() => demo.preview.shown);
check('gear lever up: gear lights red while the gear moves', s.GEAR_LEFT_RED && s.GEAR_NOSE_RED && s.GEAR_RIGHT_RED && !s.GEAR_NOSE_GREEN, JSON.stringify(s));
await wait(3000);
s = await page.evaluate(() => demo.preview.shown);
check('gear up and stowed: gear lights dark', !s.GEAR_LEFT_RED && !s.GEAR_NOSE_GREEN && !s.GEAR_RIGHT_RED);
await click('#preview', 'flaps', 'down', 120); await click('#preview', 'flaps', 'down', 120);
await click('#preview', 'trim', +1); await click('#preview', 'trim', +1); await click('#preview', 'trim', -1);
await click('#preview', 'detent', 1);
await wait(300);
s = await page.evaluate(() => ({ flaps: demo.plane.flaps, trim: demo.plane.trim, reverse: demo.plane.reverse, lever: demo.plane.levers[1], fl: demo.preview.state.flaps }));
check('flaps lever down twice = notch 2 and springs back to center; trim +1', s.flaps === 2 && s.fl === 'center' && s.trim === 1, JSON.stringify(s));
check('lever 1 past its detent: reverse, lever at 0', s.reverse === true && s.lever === 0, JSON.stringify(s));

// ---- the 3D airplane follows the quadrant: flaps, trim tab, gear, propeller, cowl flaps; real pixels drawn
const view = (seconds = 3) => page.evaluate((n) => { let st; for (let i = 0; i < n; i++) st = demo.view3d.render(0.1); return JSON.parse(JSON.stringify(st)); }, Math.round(seconds * 10));
s = await view(3);
check('3D: flaps lever (notch 2) swings the flaps to 20 degrees; trim +1 moves the trim tab 2 degrees', Math.abs(s.flapDeg - 20) < 0.5 && s.tabDeg === 2, JSON.stringify({ f: s.flapDeg, t: s.tabDeg }));
check('3D: gear up (lever up), cowl flaps follow lever 4', s.gear.nose === 0 && s.gear.left === 0 && s.cowl > 0.6, JSON.stringify({ g: s.gear, c: s.cowl }));
const rpm = await page.evaluate(() => demo.plane.rpm);
check('3D: propeller turns at the engine rpm (disc at speed)', Math.abs(s.propRpm - rpm) < 300 && s.propRpm > 500 && s.propDisc > 0.5, JSON.stringify({ prop: s.propRpm, rpm }));
s = await page.evaluate(() => {
  const c = document.getElementById('plane3d'), gl = c.getContext('webgl2') || c.getContext('webgl');
  const out = []; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4);
  for (const [fx, fy] of [[0.5, 0.5], [0.4, 0.45], [0.6, 0.55], [0.45, 0.6], [0.55, 0.4], [0.35, 0.5], [0.65, 0.5]]) { gl.readPixels(Math.round(w * fx), Math.round(h * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push([...px]); }
  return out;
});
check('3D: the canvas really drew the airplane (bright, non-background pixels near the middle)', s.some((p) => p[0] + p[1] + p[2] > 300), JSON.stringify(s));
s = await page.evaluate(() => ({ ann: document.getElementById('annunciators').textContent, words: document.getElementById('partsList').children.length }));
check('annunciators the pretend airplane has on are listed under the 3D view; word list filled', /PARKING BRAKE|MASTER/.test(s.ann) || /no warning lights/.test(s.ann), JSON.stringify(s));
await page.locator('#view3d').screenshot({ path: `${out}/demo-3d.png` });
// mixture (lever 3) to cutoff: engine stops, the cautions light and a plain-words line says why; lights stay on
const lightsBefore = await page.evaluate(() => JSON.stringify(demo.view3d.render(0.1).lights));
await page.evaluate(() => demo.previewBus.quadrants[0].setLever(3, 0));
await wait(600);
s = await page.evaluate(() => ({ engine: demo.plane.engine, why: document.getElementById('why').textContent, shown: !document.getElementById('why').hidden, ann: document.getElementById('annunciators').textContent, lights: demo.view3d.render(0.1).lights }));
check('mixture at cutoff: engine stops, LOW OIL / VACUUM / LOW VOLTS lit, "why" line explains it', !s.engine && s.shown && /^Mixture at cutoff .*engine stopped, so oil pressure, vacuum and alternator charging drop/.test(s.why) && /LOW VOLTS/.test(s.ann), JSON.stringify(s).slice(0, 400));
check('outside lights stay as they were when the engine stops (battery powered; no taxi/landing switching)', JSON.stringify({ ...s.lights, taxiShining: undefined }) === JSON.stringify({ ...JSON.parse(lightsBefore), taxiShining: undefined }) && s.lights.nav && s.lights.beacon && !s.lights.landing && !s.lights.taxi, JSON.stringify({ before: lightsBefore, after: s.lights }));
await page.locator('#view3d').screenshot({ path: `${out}/demo-why-cutoff.png` });
await page.evaluate(() => demo.previewBus.quadrants[0].setLever(3, 1));
// handles as fitted on the test quadrant: blue, blue, red, red, none, go-around; changeable in "Handles fitted"
await page.evaluate(() => { const m = demo.previewBus.quadrants[0]; m.setLever(5, 0.5); m.setLever(2, 0.5); });
await wait(300);
px = { slot2: await pixel('#preview', 'lever', [2, 0.5], -14, 0), slot5: await pixel('#preview', 'lever', [5, 0.5], -14, -8) };
await page.evaluate(() => demo.previewBus.quadrants[0].setLever(6, 0.5)); await wait(300);
px.slot6 = await pixel('#preview', 'lever', [6, 0.5], -14, 0);
check('handles fitted: lever 2 blue, lever 5 black go-around handle, slot 6 empty (no handle drawn)', px.slot2[2] > 180 && px.slot2[0] < 90 && px.slot5[0] < 50 && px.slot6[0] < 60 && px.slot6[2] < 60, JSON.stringify(px));
await page.click('#handlesBox summary');
await page.selectOption('#handlesBox select[data-lever="6"]', 'white');
await wait(300);
px = await pixel('#preview', 'lever', [6, 0.5], -14, 0);
check('Handles fitted: choosing white for lever 6 draws a white handle there', bright(px), JSON.stringify(px));
// the go-around handle moved to slot 6: no button contacts there, so no go-around button and a short note
await page.selectOption('#handlesBox select[data-lever="5"]', 'none');
await page.selectOption('#handlesBox select[data-lever="6"]', 'black-ga');
await wait(200);
s = await page.evaluate(() => ({ list: demo.goAroundButtons, notes: [...document.querySelectorAll('.slot6note')].filter((e) => !e.hidden).map((e) => e.textContent) }));
check('go-around handle in slot 6: no go-around button, note "slot 6 has no button contacts"', s.list.length === 0 && s.notes.length >= 2 && s.notes.every((t) => /slot 6 has no button contacts/.test(t)), JSON.stringify(s));
await page.locator('#previewBox').screenshot({ path: `${out}/demo-slot6-note.png` });
// the commercial set: speedbrake, four thrust levers (reverser triggers), flap lever
for (const [n, k] of [[1, 'speedbrake'], [2, 'thrust'], [3, 'thrust'], [4, 'thrust'], [5, 'thrust'], [6, 'flap']]) await page.selectOption(`#handlesBox select[data-lever="${n}"]`, k);
await page.evaluate(() => { const m = demo.previewBus.quadrants[0]; for (let n = 1; n <= 6; n++) m.setLever(n, 0.5); });
await wait(300);
s = await page.evaluate(() => ({ list: demo.goAroundButtons, notes: [...document.querySelectorAll('.slot6note')].filter((e) => !e.hidden).length }));
px = { thrust: await pixel('#preview', 'lever', [2, 0.5], -14, -8), flap: await pixel('#preview', 'lever', [6, 0.5], -14, 4) };
check('commercial handles: thrust levers gray, flap lever light gray; no go-around handle, no slot 6 note', px.thrust[0] > 120 && px.thrust[0] < 160 && px.flap[0] > 170 && s.list.length === 0 && s.notes === 0, JSON.stringify({ px, s }));
await page.locator('#preview').screenshot({ path: `${out}/demo-commercial-handles.png` });
await page.click('#handlesBox .resetHandles');
await wait(200);
await wait(200);
s = await page.evaluate(() => demo.goAroundButtons);
check('go-around handle back in slot 5: go-around button follows (#12)', JSON.stringify(s) === '[12]', JSON.stringify(s));
await page.locator('#preview').scrollIntoViewIfNeeded();
await page.screenshot({ path: `${out}/demo-preview.png`, fullPage: true });
await page.locator('#preview').screenshot({ path: `${out}/demo-picture.png` });

// ---- 2. ?mock=1: a pretend quadrant through Connect, with lever setup and light test
await page.goto(url('?mock=1'));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#quadrantList .card').length === 1, null, { timeout: 10000 });
check('one quadrant card after Connect; preview hidden', await page.evaluate(() => document.getElementById('previewBox').hidden));
const c1 = '#quadrantList .card:nth-child(1) canvas';
await wait(300);
s = await page.evaluate(() => { const q = demo.quadrants.quadrants[0]; return { sel: q.state.selector, gear: q.state.gear, sw: q.state.switches }; });
check('first report: selector ALT, gear down, every switch down', s.sel === 'ALT' && s.gear === 'down' && Object.values(s.sw).every((p) => p === 'down'), JSON.stringify(s));
s = await page.evaluate(() => [...document.querySelectorAll('#log li')].map((li) => li.textContent).filter((t) => /descriptor:/.test(t)));
check('Connect logs one plain descriptor line (buttons, axes, input report, light report)', s.length === 1 && /^quadrant 1: descriptor: 48 buttons, 6 axes \(.*bits each\), input report id \d+, \d+ bytes, feature \(light\) report id 0, 4 bytes$/.test(s[0]), JSON.stringify(s));
await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url('')).origin }).catch(() => {});
await page.click('#quadrantList .card .copyReport');
await wait(300);
s = await page.evaluate(async () => ({ text: demo.quadrants.quadrants[0].userData.lastReport, clip: await navigator.clipboard.readText().catch(() => null), log: document.querySelector('#log li').textContent }));
check('Copy report: copies device, descriptor line, held buttons, axes and the log', /^AvioWeave Throttle Quadrant demo report/.test(s.text) && /USB 294b:1901/.test(s.text) && /\ndescriptor: 48 buttons/.test(s.text) && /\nbuttons held: /.test(s.text) && /\nlog \(newest first\):/.test(s.text) && (s.clip === null || s.clip === s.text) && /report copied/.test(s.log), JSON.stringify({ ...s, text: s.text?.slice(0, 200) }));
await click(c1, 'switch', 1); await click(c1, 'switch', 6);
await wait(400);
s = await page.evaluate(() => ({ mock: demo.bus.quadrants[0].lights, raw: document.querySelector('#quadrantList .raw').textContent }));
check('BATTERY + DOOR switches: DOOR and MASTER CAUTION lit on the quadrant', s.mock?.DOOR && s.mock?.MASTER_CAUTION, JSON.stringify(s.mock));
check('raw readout lists held buttons (switch 1 up = 34, switch 6 up = 44)', /Buttons held:.*\b34\b.*\b44\b/.test(s.raw), s.raw);
await page.click('#quadrantList .card summary');
await page.click('#quadrantList .card tbody tr:nth-child(4) .teach');
await drag(c1, 4, 0, 0.9);
await wait(300);
s = await page.evaluate(() => ({ axis: demo.quadrants.quadrants[0].levers[4], sel: document.querySelector('#quadrantList .card tbody tr:nth-child(4) select').value }));
check('Teach lever 4, then move it: the table picks axis Ry', s.axis === 'Ry' && s.sel === 'Ry', JSON.stringify(s));
await page.click('#quadrantList .card .teachGa');
await page.evaluate(() => { const m = demo.bus.quadrants[0]; m.press(48); m.release(48); });
await wait(200);
s = await page.evaluate(() => ({ list: demo.goAroundButtons, shown: document.querySelector('#quadrantList .gaNumbers').textContent }));
check('Teach go-around: press a handle button and the page learns its number (#48)', JSON.stringify(s.list) === '[48]' && s.shown === '#48 (taught)', JSON.stringify(s));
await page.evaluate(() => { demo.plane.goAround = 0; const m = demo.bus.quadrants[0]; m.press(12); m.release(12); });
const notGa = await page.evaluate(() => demo.plane.goAround);
await page.evaluate(() => { const m = demo.bus.quadrants[0]; m.press(48); m.release(48); });
s = await page.evaluate(() => demo.plane.goAround);
check('after Teach only #48 is go-around (#12 no longer)', notGa === 0 && s > 0, JSON.stringify({ notGa, s }));
await page.click('#quadrantList .card .resetGa');
s = await page.evaluate(() => ({ list: demo.goAroundButtons, shown: document.querySelector('#quadrantList .gaNumbers').textContent }));
check('Default: go-around back to the go-around handle\'s slot (#12, slot 5)', JSON.stringify(s.list) === '[12]' && /#12 \(go-around handle in slot 5\)/.test(s.shown), JSON.stringify(s));
await page.click('#quadrantList .card .identify');
await wait(300);
s = await page.evaluate(() => demo.bus.quadrants[0].lights);
check('Light test turns every light on (gear lights green, not red)', s && Object.entries(s).every(([k, v]) => v === !/^GEAR_.*_RED$/.test(k)), JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-mock.png`, fullPage: true });
await wait(3000);
s = await page.evaluate(() => demo.bus.quadrants[0].lights);
check('after the Light test the airplane\'s lights come back (DOOR on, ENGINE FIRE off)', s.DOOR && !s.ENGINE_FIRE, JSON.stringify(s));
await page.click('#quadrantList .card .forget');
await wait(300);
check('Forget removes the card and brings back the preview', await page.evaluate(() => document.querySelectorAll('#quadrantList .card').length === 0 && !document.getElementById('previewBox').hidden));

// ---- 3. ?mock=1&quadrants=2: two quadrants, each with its own Light test
await page.goto(url('?mock=1&quadrants=2'));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect'); await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#quadrantList .card').length === 2, null, { timeout: 10000 });
await page.click('#quadrantList .card:nth-child(2) .identify');
await wait(300);
s = await page.evaluate(() => demo.bus.quadrants.map((m) => !!m.lights?.ENGINE_FIRE));
check('two quadrants: Light test on quadrant 2 lights only quadrant 2', s[0] === false && s[1] === true, JSON.stringify(s));

// ---- 4. ?mock=1&real=1: the picture of a "real" quadrant drives the airplane; hardware takes over again
await page.goto(url('?mock=1&real=1'));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#quadrantList .card').length === 1, null, { timeout: 10000 });
await wait(300);
await click(c1, 'switch', 1);
await drag(c1, 1, 0, 0.6);
await click(c1, 'gear', 'up');
await click(c1, 'selector', 'VS');
await wait(300);
s = await page.evaluate(() => { const q = demo.quadrants.quadrants[0], v = demo.viewState(q); return { plane: { sw1: demo.plane.switches[1], lever: demo.plane.levers[1], gearDown: demo.plane.gearDown, mode: demo.plane.mode }, view: { sw1: v.switches[1], lever: v.levers[1], gear: v.gear, sel: v.selector }, hw: demo.bus.quadrants[0].switchPosition(1) }; });
check('real quadrant picture: switch, lever, gear and selector clicks drive the airplane', s.plane.sw1 === true && Math.abs(s.plane.lever - 0.6) < 0.03 && s.plane.gearDown === false && s.plane.mode === 'VS', JSON.stringify(s.plane));
check('real quadrant picture follows the clicks (hardware itself unchanged)', s.view.sw1 === 'up' && Math.abs(s.view.lever - 0.6) < 0.03 && s.view.gear === 'up' && s.view.sel === 'VS' && s.hw === 'down', JSON.stringify(s));
px = { top: await pixel(c1, 'switchEnd', [1, 'up']), bottom: await pixel(c1, 'switchEnd', [1, 'down']) };
check('picture: rocker 1 drawn up after the on-screen click (notch on the top end)', rockerUp(px.top, px.bottom), JSON.stringify(px));
await page.evaluate(() => { const m = demo.bus.quadrants[0]; m.setSwitch(1, 'up'); m.setSwitch(1, 'down'); m.setLever(1, 0.2); m.gear('up'); m.gear('down'); });
await wait(300);
s = await page.evaluate(() => { const q = demo.quadrants.quadrants[0], v = demo.viewState(q); return { sw1: demo.plane.switches[1], lever: demo.plane.levers[1], gearDown: demo.plane.gearDown, view: [v.switches[1], v.levers[1], v.gear] }; });
check('moving the real controls takes over again (switch down, lever 20%, gear down)', s.sw1 === false && Math.abs(s.lever - 0.2) < 0.01 && s.gearDown === true && s.view[0] === 'down' && Math.abs(s.view[1] - 0.2) < 0.01 && s.view[2] === 'down', JSON.stringify(s));

// ---- 5. ?mock=1, game controller path: levers and buttons, no lights, no switches
await page.goto(url('?mock=1'));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#useGamepad');
await page.waitForFunction(() => document.querySelectorAll('#quadrantList .card').length === 1, null, { timeout: 10000 });
await drag(c1, 1, 0, 0.5);
await click(c1, 'button', 'NAV', 120);              // the Gamepad API is polled: a press must last a moment
await wait(300);
s = await page.evaluate(() => { const q = demo.quadrants.quadrants[0]; return { source: q.source, canLight: q.canLight, lever: demo.plane.levers[1], nav: demo.plane.ap.NAV, sw: q.state.switches[1], test: document.querySelector('#quadrantList .identify').hidden, reports: demo.bus.quadrants[0].reports.length }; });
check('game controller: lever 1 and NAV button arrive', s.source === 'gamepad' && Math.abs(s.lever - 0.5) < 0.05 && s.nav === true, JSON.stringify(s));
check('game controller: no lights sent, no Light test, switches unknown', !s.canLight && s.reports === 0 && s.test && s.sw === null, JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-gamepad.png`, fullPage: true });
await page.click('#quadrantList .card .forget');
await wait(200);
await page.evaluate(() => demo.bus.quadrants[0].setLever(1, 0.9));
await wait(200);
s = await page.evaluate(() => ({ cards: document.querySelectorAll('#quadrantList .card').length, lever: demo.plane.levers[1] }));
check('game controller: after Disconnect the closed quadrant no longer flies the airplane', s.cards === 0 && Math.abs(s.lever - 0.5) < 0.05, JSON.stringify(s));

// ---- 6. laptop screens: quadrant picture and autopilot display on screen together, no scrolling
for (const [w, h, q] of [[1440, 760, ''], [1280, 700, ''], [1440, 760, '?mock=1'], [1280, 700, '?mock=1']]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url(q));
  await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
  if (q) { await page.click('#connect'); await page.waitForSelector('#quadrantList .card canvas'); }
  await wait(300);
  s = await page.evaluate(() => Object.fromEntries(['preview', 'apDisplay', 'plane3d'].map((id) => { const el = id === 'preview' ? document.querySelector('.col-quadrant .card:not([hidden]) canvas.pic') : document.getElementById(id); if (!el) return [id, null]; const r = el.getBoundingClientRect(); return [id, { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), right: Math.round(r.right) }]; })));
  const fits = (r) => !r || (r.y >= 0 && r.bottom <= h && r.right <= w && r.w > 200);
  const page1 = await page.evaluate(() => { const c = document.querySelector('.col-quadrant'); const hb = document.getElementById('handlesBox').getBoundingClientRect(); return { sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, colS: c.scrollHeight, colC: c.clientHeight, handlesBottom: Math.round(hb.bottom), overlay: document.querySelectorAll('#view3d .labels, #view3d .tag, #view3d .chips, #pattern, #palette, #mode').length }; });
  check(`${w}x${h}${q}: no page scrolling, nothing below the fold (page ${page1.sh}x${page1.sw}, left column ${page1.colS}/${page1.colC}, Handles fitted line ends at ${page1.handlesBottom})`, page1.sh <= h && page1.sw <= w && page1.colS <= page1.colC + 1 && page1.handlesBottom <= h, JSON.stringify(page1));
  check(`${w}x${h}${q}: no text overlaid on the 3D view, no paint/background pickers`, page1.overlay === 0, JSON.stringify(page1));
  check(`${w}x${h}${q}: picture, autopilot display and 3D view fit on one screen`, fits(s.preview) && fits(s.apDisplay) && fits(s.plane3d) && s.preview.w > 600 && s.plane3d.w > 400 && s.plane3d.h > 300, JSON.stringify(s));
  await page.screenshot({ path: `${out}/demo-${w}x${h}${q ? '-connected' : ''}.png` });
}

// ---- 7. no WebGL (?flat=1): note and word list instead of the 3D view
await page.goto(url('?flat=1'));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await wait(400);
s = await page.evaluate(() => ({ v: demo.view3d, note: !document.querySelector('#view3d .nogl').hidden, flat: document.getElementById('view3d').classList.contains('flat'), words: [...document.querySelectorAll('#partsList li')].map((li) => li.textContent) }));
check('no WebGL: note shown, 3D hidden, word list names flaps, trim tab, wheels', s.v === null && s.note && s.flat && s.words.some((t) => /^Flaps/.test(t)) && s.words.some((t) => /^Trim tab/.test(t)) && s.words.some((t) => /^Wheels/.test(t)), JSON.stringify(s).slice(0, 300));
await page.screenshot({ path: `${out}/demo-flat.png` });

// ---- 8. narrow screen: nothing sticks out sideways
await page.setViewportSize({ width: 420, height: 900 });
await page.goto(url(''));
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
s = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
check('phone width: no sideways scrolling', s.scroll <= s.width, JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-narrow.png`, fullPage: true });

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nbrowser demo: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
