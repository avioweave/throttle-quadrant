// parts.js - what the 3D airplane shows, from the pretend airplane (airplane.js). Pure: no page, no three.js, so it
// is tested with node and also gives the word list (for phones, and browsers without WebGL, where the word list is
// all there is).
import { avionicsOn, LEVER_NAMES } from './airplane.js';
import { ANNUNCIATORS, LIGHT_BY_NAME } from '../src/index.js';

/**
 * The pretend airplane's outside lights. The quadrant has no light switches, so they stay steady: nav lights, the
 * beacon and the panel lights are on whenever the battery is (they run on battery power, so stopping the engine
 * does not turn them off); strobes, taxi and landing lights stay off.
 */
export function outsideLights(p) {
  const bat = !!p.switches[1];
  return { nav: bat, panel: bat, beacon: bat, strobe: false, taxi: false, landing: false };
}

/**
 * Plain words for why the lit annunciators are lit (one short line each), for the "why is this lit?" line beside
 * them. `lights` is lightsFor(p).
 */
export function whyLit(p, lights) {
  if (!p.switches[1]) return [];
  if (p.switches[7]) return ['LIGHT TEST (switch 7): every lamp on.'];
  const out = [], mixture = p.levers[3] ?? 1;
  if (lights.LOW_OIL_PRESSURE || lights.VACUUM || lights.LOW_VOLTS) {
    out.push(!p.engine && mixture < 0.05
      ? 'Mixture at cutoff (lever 3 all the way back): engine stopped, so oil pressure, vacuum and alternator charging drop (LOW OIL PRESSURE, VACUUM, LOW VOLTS).'
      : 'Engine not running: no oil pressure, vacuum or alternator charging (LOW OIL PRESSURE, VACUUM, LOW VOLTS). Start it: hold switch 3 STARTER up with the mixture (lever 3) forward.');
  }
  if (lights.LOW_FUEL_PRESSURE) out.push('LOW FUEL PRESSURE: engine stopped and the FUEL PUMP (switch 2) is off.');
  if (lights.AUX_FUEL_PUMP) out.push('AUX FUEL PUMP: switch 2 is on.');
  if (lights.STARTER_ENGAGED) out.push('STARTER ENGAGED: switch 3 is up.');
  if (lights.ANTI_ICE) out.push('ANTI ICE: switch 4 is on.');
  if (lights.PARKING_BRAKE) out.push('PARKING BRAKE: switch 5 is up.');
  if (lights.DOOR) out.push('DOOR: switch 6 is up (door open).');
  if (lights.MASTER_CAUTION) out.push('MASTER CAUTION: at least one caution above is lit.');
  if (lights.MASTER_WARNING) out.push('MASTER WARNING: gear up with the power at idle while moving (landing without wheels?).');
  return out;
}

/** The state plane.update() and the flaps / trim tab take, from the pretend airplane. */
export function sceneState(p) {
  const bat = !!p.switches[1];
  return {
    gear: { nose: p.gearPos, left: p.gearPos, right: p.gearPos },
    rpm: p.rpm,
    lights: outsideLights(p),
    avionics: avionicsOn(p),
    pitotHeat: bat && !!p.switches[4],              // ANTI ICE covers the pitot tube too
    deIce: bat && !!p.switches[4],
    cowlOpen: p.levers[4] ?? 0,                     // lever 4 = cowl flaps
    flaps: p.flaps,
    trim: p.trim,
  };
}

/** The annunciator lights the pretend airplane has on now (names, in panel order). */
export const litAnnunciators = (lights) => ANNUNCIATORS.filter((n) => lights[n]);
export const annunciatorLabel = (n) => LIGHT_BY_NAME[n].label;

const wheel = (v) => (v >= 1 ? 'down and locked' : v <= 0 ? 'up (folded away)' : 'moving');
const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;

/** [name, state, what it means] for each part the 3D view shows, plus the ones it can't (door, parking brake). */
export function partItems(p) {
  const bat = !!p.switches[1], L = outsideLights(p), s = sceneState(p);
  return [
    ['Battery', bat ? 'on' : 'off', 'Switch 1 BATTERY. Everything electric needs it.'],
    ['Avionics', s.avionics ? 'on (with the battery)' : 'off', 'No avionics switch on the quadrant: the autopilot and its display come on with the battery.'],
    ['Propeller', p.engine ? `turning, ${Math.round(p.rpm)} rpm` : p.rpm > 5 ? 'cranking (starter)' : 'still', 'Switch 3 STARTER cranks the engine; lever 1 throttle, lever 2 propeller, lever 3 mixture (all the way back stops it).'],
    ['Fuel pump', p.switches[2] ? 'running' : 'off', 'Switch 2 FUEL PUMP. The electric backup pump.'],
    ['Wheels', wheel(p.gearPos), 'Gear lever. About 3 seconds, needs the battery; the gear lights show green down, red moving, off up.'],
    ['Flaps', `notch ${p.flaps} (${[0, 10, 20, 30][p.flaps]}°)`, 'Flaps lever: push down for one more notch, up for one less. The panels behind the wing swing down.'],
    ['Trim tab', `${p.trim > 0 ? '+' : ''}${p.trim} (${p.trim > 0 ? 'nose up' : p.trim < 0 ? 'nose down' : 'neutral'})`, 'Trim wheel. The orange tab on the left elevator moves the other way to the elevator it trims.'],
    ['Cowl flaps', pct(p.levers[4]), `Lever 4 (${LEVER_NAMES[4]}): doors under the engine cover open to let cooling air out.`],
    ['Carb heat', pct(p.levers[5]), `Lever 5 (${LEVER_NAMES[5]}): warms the engine's intake air against ice; costs a little rpm.`],
    ['Cabin heat', pct(p.levers[6]), `Lever 6 (${LEVER_NAMES[6]}).`],
    ['Anti-ice', bat && p.switches[4] ? 'on' : 'off', 'Switch 4 ANTI ICE: wing and tail boots glow blue, the pitot tube glows orange.'],
    ['Nav, beacon and panel lights', L.nav ? 'on' : 'off', 'On whenever the battery is on, engine running or not (the quadrant has no light switches).'],
    ['Strobes, taxi and landing lights', 'off', 'Kept off: the quadrant has no switches for them.'],
    ['Parking brake', p.switches[5] ? 'set' : 'off', 'Switch 5 PARKING BRAKE (not drawn on the airplane).'],
    ['Door', p.switches[6] ? 'open' : 'closed', 'Switch 6 DOOR (not drawn on the airplane; the DOOR light shows it).'],
  ];
}
