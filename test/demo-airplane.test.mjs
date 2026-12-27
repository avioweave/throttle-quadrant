// Run with:  node --test test/
// The demo's pretend airplane (demo/airplane.js) is plain JavaScript, so its rules are tested here too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAirplane, turnKnob, shownValue, avionicsOn, lightsFor, goAround, step, KNOB_STEP } from '../demo/airplane.js';

test('knob steps: ALT 100 ft, VS 100 fpm, IAS 1 kt, HDG and CRS 1 degree wrapping 0-359, with limits', () => {
  const p = createAirplane();
  assert.equal(turnKnob(p, 1), null, 'no selector position known yet: nothing changes');
  assert.deepEqual(KNOB_STEP, { ALT: 100, VS: 100, IAS: 1, HDG: 1, CRS: 1 });
  p.mode = 'ALT'; turnKnob(p, 3); assert.equal(p.selected.ALT, 5300);
  for (let i = 0; i < 80; i++) turnKnob(p, -1);
  assert.equal(p.selected.ALT, 0, 'ALT stops at 0');
  p.mode = 'VS'; for (let i = 0; i < 40; i++) turnKnob(p, 1);
  assert.equal(p.selected.VS, 3000, 'VS stops at +3000');
  for (let i = 0; i < 10; i++) turnKnob(p, -1);
  assert.equal(p.selected.VS, 2000);
  p.mode = 'IAS'; turnKnob(p, 1); assert.equal(p.selected.IAS, 101);
  p.mode = 'HDG'; turnKnob(p, -1); assert.equal(p.selected.HDG, 359); assert.equal(shownValue(p, 'HDG'), '359');
  turnKnob(p, 1); turnKnob(p, 1); assert.equal(shownValue(p, 'HDG'), '001');
  p.mode = 'CRS'; for (let i = 0; i < 365; i++) turnKnob(p, 1);
  assert.equal(p.selected.CRS, 5);
});

test('no avionics switch: avionics and the autopilot lights come on with the battery', () => {
  const p = createAirplane();
  p.ap.AUTOPILOT = true;
  assert.equal(avionicsOn(p), false);
  assert.equal(!!lightsFor(p).AUTOPILOT, false);
  p.switches[1] = true;
  assert.equal(avionicsOn(p), true);
  assert.equal(lightsFor(p).AUTOPILOT, true);
});

test('go-around: full power and flaps 1 for a few seconds, then the throttle lever counts again', () => {
  const p = createAirplane();
  Object.assign(p.switches, { 1: true, 5: false }); p.engine = true; p.levers[1] = 0; p.flaps = 3;
  goAround(p);
  assert.equal(p.flaps, 1);
  for (let i = 0; i < 20; i++) step(p, 0.1);
  assert.ok(p.rpm > 2000, `full power while going around (rpm ${Math.round(p.rpm)})`);
  for (let i = 0; i < 60; i++) step(p, 0.1);
  assert.equal(p.goAround, 0);
  assert.ok(p.rpm < 1000, `back to idle afterwards (rpm ${Math.round(p.rpm)})`);
});

test('3D state from the pretend airplane: gear, flaps, trim, cowl flaps (lever 4), lights by simple rules', async () => {
  const { sceneState, outsideLights, partItems, litAnnunciators, whyLit } = await import('../demo/parts.js');
  const p = createAirplane();
  let s = sceneState(p);
  assert.deepEqual(s.gear, { nose: 1, left: 1, right: 1 });
  assert.equal(s.avionics, false);
  assert.deepEqual(outsideLights(p), { nav: false, panel: false, beacon: false, strobe: false, taxi: false, landing: false });
  Object.assign(p.switches, { 1: true, 4: true, 5: false }); p.engine = true; p.levers[1] = 0.3; p.levers[4] = 0.6; p.flaps = 2; p.trim = -3; p.gearPos = 0.4;
  s = sceneState(p);
  assert.deepEqual([s.flaps, s.trim, s.cowlOpen, s.gear.nose, s.avionics, s.deIce, s.pitotHeat], [2, -3, 0.6, 0.4, true, true, true]);
  // no light switches on the quadrant: steady outside lights, on the battery, whatever the engine and throttle do
  const steady = { nav: true, panel: true, beacon: true, strobe: false, taxi: false, landing: false };
  assert.deepEqual(outsideLights(p), steady);
  p.levers[1] = 0.9; p.gearPos = 1; assert.deepEqual(outsideLights(p), steady);
  p.engine = false; assert.deepEqual(outsideLights(p), steady, 'stopping the engine does not turn the lights off');
  p.engine = true;
  assert.ok(partItems(p).some(([name, state]) => name === 'Flaps' && /notch 2/.test(state)));
  assert.deepEqual(litAnnunciators(lightsFor(p)), ['ANTI_ICE']);
});

test('why is this lit: mixture cutoff explained, engine-off cautions, switches', async () => {
  const { whyLit } = await import('../demo/parts.js');
  const p = createAirplane();
  assert.deepEqual(whyLit(p, lightsFor(p)), [], 'battery off: nothing lit, nothing to explain');
  Object.assign(p.switches, { 1: true, 5: false }); p.engine = true; p.levers[3] = 1;
  assert.deepEqual(whyLit(p, lightsFor(p)), []);
  p.levers[3] = 0; step(p, 0.1);                     // mixture to cutoff
  assert.equal(p.engine, false);
  const why = whyLit(p, lightsFor(p));
  assert.match(why[0], /^Mixture at cutoff.*engine stopped, so oil pressure, vacuum and alternator charging drop/);
  assert.ok(why.some((t) => /^LOW FUEL PRESSURE/.test(t)) && why.some((t) => /^MASTER CAUTION/.test(t)));
  p.levers[3] = 1;
  assert.match(whyLit(p, lightsFor(p))[0], /^Engine not running/);
});
