# AvioWeave Hangar

![AvioWeave Hangar](docs/social-preview-640.jpg)

AvioWeave Hangar. Part of the AvioWeave family of browser-based flight simulator projects. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software. The hangar holds AvioWeave's own 3D vehicle
models: free to drop into your own three.js games and demos.

> **Working name.** "AvioWeave Hangar" and the model names below are working names until they are confirmed. The
> package name and the code may change with them.

**Live demo:** https://lewismoten.github.io/avioweave-hangar/ (any browser with WebGL; everything runs from the
keyboard)

Plain JavaScript modules, no build step. [three.js](https://threejs.org/) is the only thing it needs (a peer
dependency: you bring your own copy).

## The models

| Id | Name (working name) | What it is | Status |
| --- | --- | --- | --- |
| `needle` | **Needle** | A generic low-wing single-engine trainer with retractable tricycle landing gear, a one-piece bubble canopy that slides back over a two-seat side-by-side cockpit, wheel fairings, flaps, ailerons, elevator with a trim tab, rudder, cowl flaps, a rounded cowl with two air intakes beside a round spinner, a sculpted two-blade propeller, every outside light, a lit cabin with seats, pitot heat, inflating de-ice boots and propeller heat. Sim and demo modes. Three levels of detail. | Ready (0.3.0) |
| `spindle` | **Spindle** | A generic high-wing single-engine trainer with fixed landing gear. | Next; not in the package yet ([plan](docs/spindle-plan.md)) |

### Planned models

Not built yet; all working names and generic designs. Each name comes from thread, spinning or weaving.

- **Bobbin**: a paraglider (not built yet).
- **Twine**: a two-wing (biplane) trainer of the kind flown in the 1940s.
- **Heddle**: a tilt-rotor that takes off straight up, then tips its rotors forward to fly like an airplane.
- **Whorl**: a helicopter, with rescue, medical, police, news and private paint schemes.
- **Silk**: a sailplane (a glider with long, thin wings and no engine).
- **Sampler**: an experimental lightweight aircraft.
- **Doily**: a flying saucer, just for fun.

Every model goes into the same `MODELS` registry (`{ name, kind, description, modes, build }`, where `kind` is
`'airplane'`, `'helicopter'`, `'glider'` and so on) and takes the same paint (`{ registration, pattern, wingPattern,
colors }`), the same visual `mode` (`'sim'` or `'demo'`, see below) and
`update(state, dt)` shape. A model simply ignores state fields it has no part for (a glider has no `rpm`, a saucer
no gear), so a game can drive any of them with the same code.

The models are original designs built from code. They are not copies of any real aircraft and carry no maker's
names, logos or paint schemes.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience. The models keep the thread theme: a **needle** pulls the thread
through (and suits a sleek plane that tucks its wheels away), a **spindle** is the rod that spins thread, and a
**bobbin** is the spool a loom's thread winds on. The default tail number, NAVIO, is a nod to AvioWeave too.

## Quick start

Install it straight from GitHub (it is not on the npm registry):

```sh
npm install three github:lewismoten/avioweave-hangar#v0.3.0
```

or in `package.json`: `"@lewismoten/avioweave-hangar": "github:lewismoten/avioweave-hangar#v0.3.0"`.

With a bundler (Vite, webpack, esbuild) just import it. Without one, map `three` with an import map and point at the
files (copy `src/` anywhere you like):

```html
<script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js" } }</script>
<script type="module">
  import * as THREE from 'three';
  import { buildNeedle } from './vendor/avioweave-hangar/src/index.js';

  const plane = buildNeedle({ registration: 'NAVIO', mode: 'sim' });   // the AvioWeave paint scheme
  scene.add(plane.group);                      // a THREE.LOD: three levels of detail in one object
  plane.group.position.set(0, -plane.groundY, 0);   // stand it on y = 0

  function frame(dt) {                          // dt = seconds since the last frame
    plane.update({
      gear: { nose: 1, left: 1, right: 1 },     // 1 = down, 0 = up
      rpm: 2300,
      lights: { nav: true, beacon: true, strobe: true },
      blink: true,
      controls: { aileron: 0, elevator: 0, rudder: 0 },
      flaps: 0, trim: 0, canopy: 0,
    }, dt);
    renderer.render(scene, camera);
  }
</script>
```

Every frame you hand `update()` what the airplane *should* be doing; the model moves its parts there at a believable
speed (flaps take about three seconds to go all the way down, the canopy about two seconds). Leave a field out and it uses
the default (gear down, everything off, controls centered).

## Sim and demo modes

Every hangar model has two looks, chosen with the `mode` option or live with `plane.setMode('sim' | 'demo')`:

| | `'sim'` (default) | `'demo'` |
| --- | --- | --- |
| Meant for | A game or simulator: only what you would see on the real airplane | Teaching and device demos: extra visuals that explain what a switch does |
| Pitot heat | Nothing to see (a real heated pitot tube looks the same hot or cold) | The tube glows orange, with heat shimmer |
| De-ice | The rubber boots inflate and deflate | The boots inflate *and* glow blue, the windshield tints blue |
| Trim tab, ailerons, elevator, rudder | Their real angles | Swung 1.5 times further (`DEMO_SWING`), so small moves are easy to see. `view.surfaceDeg` and `view.tabDeg` still report the real angles; `view.shownDeg` has what is drawn |
| Flaps, gear, lights, flash rates | Real | The same (never exaggerated) |

`view.highlights` tells which demo-only visuals are showing (`{ pitotGlow, deIceGlow }`). The AvioWeave device demos
(switch panel, throttle quadrant) build in demo mode; the hangar demo starts in sim mode.

Model frame: meters; the nose points toward **-Z**, up is **+Y**, the right wing is **+X**. The wheels touch at
`plane.groundY` (about -0.31 m), so move the group up by `-groundY` to stand it on the floor. Span 10 m, length 8.3 m.

## The parts of an airplane, in plain words

You don't need to have flown to use the model. Here is what each moving part and light is for, and which field of
`update()` moves it.

| Part | What it does in a real airplane | `update()` field |
| --- | --- | --- |
| **Ailerons** | Hinged strips on the back edge of each wing, near the tips. They move opposite ways: one up, one down. The wing with the lowered aileron lifts more, so the airplane **rolls** (tips one wing down) to turn. | `controls.aileron` -1 (roll left) .. 1 (roll right) |
| **Elevator** | The hinged back half of the small horizontal tail wing. Up tips the tail down and the nose up: it **pitches** the nose up or down. Pulling the control wheel back raises it. | `controls.elevator` -1 (nose down) .. 1 (nose up) |
| **Rudder** | The hinged back part of the upright tail fin, moved by the pilot's feet. It swings the nose left or right: **yaw**. Pilots use it with the ailerons to keep turns smooth. | `controls.rudder` -1 (nose left) .. 1 (nose right) |
| **Trim tab** | A strip on the back 40% of the left elevator, from near the body to past the middle. Holding the nose at the right angle by hand all flight is tiring, so the pilot sets trim: the tab moves the *opposite* way to the elevator, and the air pushing on it holds the elevator where it was set. **Trim holds the nose** so the pilot can let go. | `trim` -1 (nose down) .. 1 (nose up) |
| **Flaps** | Panels on the back edge of the wings, near the body, that hinge down. Down, they let the wing lift more at slow speed, so the airplane can land slower and steeper. Up for cruising. | `flaps` 0 (up) .. 1 (30 degrees down) |
| **Cowl flaps** | Two small doors under the engine cover. The engine is cooled by air flowing through the cover; opening them lets more hot air out (on the ground and in climbs), closing them keeps the engine warm in cruise. | `cowlOpen` 0 .. 1 |
| **Landing gear** | The wheels. "Retractable" means they fold away after takeoff to cut drag: here the main wheels fold inward into the wings and the nose wheel folds back into the nose, with doors that open and close around them. | `gear.nose`, `gear.left`, `gear.right` 0 (up) .. 1 (down) |
| **Sliding canopy** | The clear bubble over the cockpit. The front part (the windscreen) is fixed; the rest rolls back on two rails along the top of the body so people can step in from the wing, and forward again to close. Pilots often taxi with it open a little for air. | `canopy` 0 (shut) .. 1 (open) |
| **Wheel fairings** | Smooth covers over the wheels that cut drag. Here they are small enough to fold away with the wheels. | (always there) |
| **Propeller** | Turned by the engine, it pulls the airplane forward. Starting, it turns slowly (the starter motor cranks it); running, it spins too fast to see, so the model shows a blurred disc. The tips are painted (white on the AvioWeave scheme, yellow on the others) so people can see a turning propeller. | `rpm` |
| **Navigation lights** | Steady lights that show other pilots which way you are pointing: **red on the left wingtip, green on the right**, white on the tail. Seeing red on the left and green on the right means the airplane is coming toward you. | `lights.nav` |
| **Beacon** | A red flashing light on top of the fin. It is turned on before the engine starts and means "this airplane is running, stay clear". One flash every 1.2 s (50 a minute). | `lights.beacon` (+ `blink: true` to flash) |
| **Strobes** | Very bright white flashes on the wingtips and tail, so other aircraft can see you from far away. A quick double flash every second (60 a minute). | `lights.strobe` (+ `blink: true` to flash) |
| **Taxi light** | A wide, dim light on the nose gear leg for driving around the airport. It folds away with the gear, so it only shines when the nose gear is down. | `lights.taxi` |
| **Landing light** | A narrow, bright light in the left wing's front edge that reaches far ahead, for takeoff and landing. | `lights.landing` |
| **Panel light** | Lights the instrument panel and the cabin at night (warm white). | `lights.panel` |
| **Avionics** | The radios and navigation boxes in the middle of the panel; their displays glow red. | `avionics` |
| **Pitot heat** | The pitot tube under the left wing measures airspeed from the air rushing into it. Ice could block it, so it has an electric heater. A real one shows nothing when it is on, so sim mode shows nothing; demo mode makes it glow orange with heat shimmer. | `pitotHeat` |
| **De-ice boots** | Black rubber strips on the front edges of the wings and tail with air tubes inside. Switched on, air swells the tubes for a couple of seconds to crack ice off, then sucks them flat again, over and over. Both modes show the boots swelling (about 2 cm on the tubes) for 2.4 s every 6 s; real systems wait a minute or more between cycles. Demo mode also makes them glow blue. | `deIce` |
| **Propeller heat** | Electric heaters in the propeller blades' roots that keep ice off them. Nothing to see on a real airplane or in either mode; the state is there for your systems. | `propHeat` |

## API

```js
import { buildNeedle, buildModel, MODELS, VERSION } from '@lewismoten/avioweave-hangar';
```

### `buildNeedle(options)` (also exported as `buildRetractablePlane`; `buildModel('needle', options)` does the same)

| Option | Default | Meaning |
| --- | --- | --- |
| `registration` | `'NAVIO'` | The tail number painted on both sides (see Paint). |
| `pattern` | `'avioweave'` | Body paint: `'avioweave'` (two swooshes from the nose up into the fin), `'stripes'`, `'swoosh'`, `'two-tone'`, `'ribbon'` or `'chevron'`. |
| `wingPattern` | `'avioweave'` | Wing and tail paint: `'avioweave'` (colored wingtips and fin top, a stripe up the fin), `'classic'`, `'tip-bands'`, `'stripes'`, `'two-tone'`, `'checker'` or `'sunburst'`. |
| `mode` | `'sim'` | `'sim'` (realistic only) or `'demo'` (extra visuals that explain; see Sim and demo modes). |
| `colors` | red and navy on white | `{ base, primary, accent }`, each `0xRRGGBB` or a CSS color (`'#0b6e4f'`, `'rgb(11 110 79)'`, `'navy'`). |
| `paint` | drawn for you | A ready-made fuselage texture (`THREE.Texture`) or canvas, 1024 x 256 (see Paint). |
| `level` | `'auto'` | Which level of detail to show: `'high'`, `'medium'`, `'low'`, or `'auto'` (switch by camera distance). |
| `levels` | all three | Build only some levels, e.g. `['high']` or `['low']`, to save memory. |
| `lodDistances` | `{ medium: 25, low: 70 }` | Meters from the camera where each level starts (with `level: 'auto'`). |
| `trimTabColor` | the primary color | Paint the trim tab another color, e.g. `0xff9f1c` to make it easy to spot. |
| `jacks` | `true` | Show the three stands that hold it up in a hangar (so the gear can swing). |

### What it returns

| Member | Meaning |
| --- | --- |
| `group` | The `THREE.LOD` to add to your scene (same object as `lod`). |
| `update(state, dt)` | Move everything toward `state` over `dt` seconds. Returns `view`. |
| `view` | What is shown right now (see below), handy for HUDs and tests. |
| `setLevel(level)` | `'high'`, `'medium'`, `'low'`, `'auto'` (or 0, 1, 2). |
| `level` / `levelChoice` | The level being drawn / what was asked for (`'auto'` or a fixed level). |
| `lodStats()` | `{ high: { triangles, drawCalls, distance }, medium: ..., low: ... }` for what each level would draw now. |
| `setLivery({ registration, pattern, colors }, paint?)` | Repaint everything (all levels). |
| `setColors({ base, primary, accent })` | Change some colors, keep the rest. |
| `setPattern(name)`, `setWingPattern(name)`, `setRegistration(text)` | Change one thing. A tail number that could be real is replaced by NAVIO. |
| `setMode('sim' \| 'demo')` / `mode` | Switch the look at once (redraws with the last state) / the current one. |
| `livery` | The livery in use (colors as numbers). |
| `setJacks(on)` | Show or hide the hangar stands. |
| `anchors` | Named `Object3D`s at interesting places (`cabin`, `canopy`, `doors`, `propeller`, `cowl`, `pitot`, `flaps`, `ailerons`, `elevator`, `trimTab`, `rudder`, `mainGear`, `noseGear`, each light), for labels or effects. |
| `lamps` | The light lenses and glow sprites, by name (for aiming your own spot lights). |
| `groundY` | Height of the wheels' bottoms in the model frame. |
| `levels` | Each level's own parts (`levels.high.parts.flaps.left` etc.), if you want to reach in. |
| `bounds` | `{ length, span }` in meters. |

### `update(state, dt)`: the state

| Field | Range | Default | Notes |
| --- | --- | --- | --- |
| `gear` | `{ nose, left, right }` 0..1 | all 1 (down) | In between = the leg is moving. The doors open first, then the leg swings. Your code decides how fast the gear travels. Leave it out to keep the last position. |
| `rpm` | 0 and up | 0 | Below ~250 the blades turn at their real speed; above ~750 a disc only. |
| `lights` | `{ nav, beacon, strobe, taxi, landing, panel }` true/false | all off | |
| `blink` | true/false | false | true: the beacon and strobes flash at the real rates above. false: they glow steadily. |
| `avionics`, `pitotHeat`, `deIce`, `propHeat` | true/false | false | The boot cycle starts when `deIce` turns on. |
| `cowlOpen` | 0..1 (or true/false) | 0 | Travels in about half a second. |
| `cabinBright` | 0 and up | 1 | Scales the cabin lights (try 2 in daylight). |
| `controls` | `{ aileron, elevator, rudder }` -1..1 | 0 | Full travel: ailerons 18 degrees, elevator 22, rudder 25. Each travels fully in a third of a second. |
| `flaps` | 0..1 | 0 | 1 = 30 degrees, about 10 degrees a second. Notches are up to you (the demo uses 0, 10, 20, 30 degrees). |
| `trim` | -1..1 | 0 | 1 = the tab 20 degrees down (nose-up trim); the elevator settles 5 degrees up with it. |
| `canopy` | 0..1 | 0 | 1 = the hood rolled 62 cm back (and lifted 3.5 cm to clear the body). |
| `doors` | a number, `{ cabin }` or `{ left, right }` | 0 | The 0.1 and 0.2 name: opens the canopy as far as the largest value. |
| `instant` | true/false | false | Jump straight there (no travel), e.g. for the first frame. |

Numbers outside a range are clamped and anything missing or nonsense falls back to the default, so `update()` never
throws on bad input. `normState(state)` (exported) shows exactly what the model will use.

`view` has `gear`, `doors` (the *gear* doors, `{ nose, left, right }`), `canopy` (0..1), `canopyOpen`, `cabinDoors` (both = the canopy, for older code), `rpm`, `propDisc` (0..1 blur),
`lights` (what you asked, plus `taxiShining`), `lit` (each lamp right now, including flash phase), `cowlDeg`,
`flapDeg`, `tabDeg`, `controls`, `surfaceDeg` (real angles), `shownDeg` (drawn angles), `pitotHeat`, `deIce`,
`propHeat`, `boots` (0 flat .. 1 inflated), `mode`, `highlights`, `livery` and `level`.

## Levels of detail (LOD)

A model drawn small in the distance doesn't need all its triangles. Needle comes as three versions of the same
airplane inside one `THREE.LOD`, and three.js picks one each frame by distance from the camera.

| Level | Triangles | Draw calls | What it has |
| --- | --- | --- | --- |
| `high` | 27,626 | 133 | Everything: smooth curves, the cabin under the canopy (seats, instrument panel, radio stack, control wheels, lining), inflating de-ice boots, wheel fairings, canopy rails, antennas, rim details, a 14-station sculpted propeller. |
| `medium` | 5,892 | 71 | Same shape with about a quarter of the segments; no cabin (dark tinted glass over a dark floor instead), no antennas, a 6-station propeller; parts that never move merged into one mesh per material. Keeps the paint, the tail number and the boots. |
| `low` | 986 | 19 | Simple tapered shapes; the body keeps its paint and the wings and tail keep the wing paint picture, the rest has colors baked in. Still moves its gear, propeller (a few-point version of the same blade), flaps, control surfaces and trim tab, and shows every light as a glow. The canopy hood slides. No tail number, cowl flaps, pitot tube, wheel fairings or boots. |

Counted with the demo's starting state (gear down, nav lights and beacon on); each lit light adds a sprite or two,
so the numbers change a little with what is switched on. `plane.lodStats()` gives the live numbers.

Guidance:

- **One airplane the player looks at** (a hangar, a cockpit game, a menu): `level: 'high'`.
- **A few airplanes around an airport**: `level: 'auto'` (the default). Medium starts at 25 m and low at 70 m from
  the camera; change them with `lodDistances`.
- **Many airplanes** (traffic, parked rows): `levels: ['medium', 'low']` or just `['low']`, to skip building the
  cabin at all.
- All levels share one paint texture and keep the same outline and colors, so the switch is hard to spot. The low
  level adds the paint texture and one merged mesh; everything else is a few small moving parts.

## Paint

- `colors.base` is the body color, `primary` the main stripe, wingtips, elevator and rudder, `accent` the thin second
  stripe (the "trim" color in paint talk). `swoosh` also paints the fin and spinner primary, `two-tone` the spinner.
- Fourteen ready-made color sets (`LIVERY_PALETTES`): AvioWeave (white, navy, sky blue) first, then the original six
  on light bases; each light set is followed by one on a colored base, so stepping through them alternates.
- Named paint schemes (`LIVERY_PRESETS`): `AvioWeave` (the default: white with a navy and a sky-blue swoosh from
  the nose up into the fin, matching wingtips and fin top, white spinner and propeller tips) and
  `classic red and navy` (the 0.1 and 0.2 default: stripes, classic wings). Pass one as the livery:
  `buildNeedle({ ...LIVERY_PRESETS[1] })`.
- `wingPattern` paints the wings and tail: `classic` (primary tips, ailerons, elevator, rudder), `tip-bands`,
  `stripes`, `two-tone` (colored undersides), `checker` and `sunburst` (rays from the wing roots). They are drawn
  on one 1024 x 512 picture (`drawSurfacePaint`, regions in `SURFACE_REGIONS`) that every level uses.
- The tail number is drawn in the livery color that contrasts most with the base: dark marks on light bases,
  light marks on dark ones.
- **Tail numbers are always made up.** A real United States registration is N followed by a digit 1-9 (N123AB), so
  the model only accepts marks that start with N followed by a letter or 0 (NAVIO, N0WRN, NWEAVE), up to six
  letters and digits. Anything else falls back to NAVIO: other countries' marks could belong to a real airplane.
- Your own fuselage art: a 1024 x 256 canvas or texture where x runs from just behind the spinner (left) to the tail
  end (right), and y from the top of the body (top) to the keel (bottom) at each point along the length. Both sides
  of the airplane use the same picture. `drawPaint(ctx, livery)` draws the built-in patterns in that layout, and
  `paintAt(pattern, u, v)` tells which color is where.

## The demo

`index.html` + `demo/` (GitHub Pages friendly, no build step). One model in a hangar, driven only by the keyboard and
not wired to any hardware:

| Key | Does |
| --- | --- |
| Space | Start / stop the engine |
| G | Landing gear up / down |
| D | Slide the canopy open / shut |
| C | Cowl flaps open / shut |
| F / Shift+F | Flaps down / up one notch |
| ← → | Ailerons (hold) |
| ↑ ↓ | Elevator: nose down / up (hold) |
| Z X | Rudder: nose left / right (hold) |
| [ ] / T | Trim nose down / up / center (the side panel's NOSE DN .. NOSE UP bar shows it) |
| 1 | Navigation lights |
| 2 or B | Beacon (B only ever toggles the beacon) |
| 3 | Strobes |
| 4 5 6 | Taxi, landing, panel lights |
| 7 8 9 | Avionics, pitot heat, de-ice boots |
| H | Propeller heat |
| M | Sim / demo mode (also the switch at the top of the side panel) |
| P / W / K | Next body pattern / next wing pattern / next color set |
| R | Edit the tail number (paints as you type; Enter or leaving the box applies; Esc leaves) |
| V / 0 | Detail level: cycle high, medium, low / back to automatic |
| S | The three levels side by side |
| N | Dim hangar / daylight |
| J | Jacks under the wings |
| Shift+1 .. Shift+6 | Camera: nose close-up, tail and elevator, left wing, cabin, three-quarter view, top view |
| Shift+arrows | Pan the camera |
| = / − | Zoom in (down to 0.8 m) / out |
| O | Reset the camera |

With the mouse: drag to turn, right-drag or Shift-drag to pan, scroll to zoom (zoom out to watch the level of
detail switch). Three color pickers set the base, primary and accent colors by hand. The side panel shows each
level's triangles and draw calls and what the current frame cost. Nothing is drawn over the 3D view.

Earlier versions had B switch between steady and flashing lights, which read as "B makes things faster"; there is
no speed control. The demo always flashes the beacon and strobes at the real rates.

## Keeping copies in sync (no build step)

The AvioWeave device demos (switch panel, throttle quadrant) are static pages, so they keep a copy of this package's
files in `demo/vendor/avioweave-hangar/`. Each lists the package in its `package.json` (from GitHub, pinned to a tag)
and has `npm run sync-hangar`, which copies the installed package there and writes its version; a unit test there
fails if the copy ever differs from the installed package. To update a demo: bump the tag, `npm install`,
`npm run sync-hangar`, commit.

## Tests

```sh
npm test                                     # unit tests: paint, tail numbers, state, flash rates, boots, keys, seats, propeller
python3 -m http.server 18761 &
NODE_PATH=/path/to/node_modules node test/browser-demo.mjs http://127.0.0.1:18761/ shots/
```

The browser test (Playwright, headless Chromium with SwiftShader) presses every key and checks what moved, checks
that nothing scrolls at 1440x760 and 1280x700, that triangle counts go strictly down from high to medium to low,
that the level switches with camera distance, that the tail number editor redraws the marks, and that there are no
console errors. It also checks the trim tab's travel and indicator, flash counts, sim/demo glows, boot swelling,
camera views, panning and zooming, color sets, wing patterns and typing a tail number. It saves screenshots of each
level, the canopy open, nose and propeller close-ups, the cabin, the trim tab at full travel, boots inflated and flat,
each wing pattern, a custom paint and the side-by-side lineup. The seat check (every seat corner inside the body)
runs in node with three.js (`npm install` brings it in as a development dependency).

## Where it came from

- **Needle** started as the 3D airplane in the AvioWeave Switch Panel demo (first committed there on 2026-12-27,
  "one 3D quarter view of a retractable-gear airplane next to the panel"). The AvioWeave Throttle Quadrant demo kept a
  copy of the same files and added flaps and a trim tab next to it. Moving it here gives one copy both demos install.
  The hangar added the three levels of detail, the cabin doors, ailerons, elevator, rudder, flaps and trim tab as
  real cut-out surfaces on hinges, free color picking, tail number editing and flashing lights.
- Its paint contract (the five patterns, six color sets and the 1024 x 256 side-view texture layout) is shared with a
  different airplane model, a high-wing trainer, in a sister project, so both can wear the same skins. No geometry
  was shared: Needle's shape is its own code.
- Built in a white room: from the public three.js documentation, published airfoil math and general, public
  knowledge of how small airplanes work. No other project's models, code or drawings were copied, and no
  manufacturer's documents were used.

## Credits

- [three.js](https://threejs.org/) (MIT License, three.js authors): the 3D engine. The demo carries a copy of r170
  (`demo/vendor/three.module.min.js`, with its license in `demo/vendor/three-LICENSE`).
- Wing and tail sections use the published NACA four-digit airfoil equations (thickness and camber formulas from US
  government research reports, public domain).
- Anticollision light flash rates: 14 CFR 25.1401(c) and the pre-2017 14 CFR 23.1401(c) ("an effective flash
  frequency of not less than 40, nor more than 100, cycles per minute"), from the eCFR
  (https://www.ecfr.gov/current/title-14/section-25.1401) and govinfo.gov's 2014 edition of part 23.
- How pneumatic de-ice boots and heated pitot tubes work: the FAA's public Pilot's Handbook of Aeronautical
  Knowledge (FAA-H-8083-25), chapter on aircraft systems (ice control).
- The body's cross-section is a superellipse (a rounded square between a circle and a box); its outline along the
  length is a Catmull-Rom spline through eleven made-up stations.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Lewis Moten.
