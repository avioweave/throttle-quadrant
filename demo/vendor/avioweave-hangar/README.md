# AvioWeave Hangar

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
| `needle` | **Needle** | A generic low-wing single-engine trainer with retractable tricycle landing gear, a bubble canopy with two gull-wing cabin doors, flaps, ailerons, elevator with a trim tab, rudder, cowl flaps, every outside light, a lit cabin, pitot heat and de-ice. Three levels of detail. | Ready (0.1.0) |
| `spindle` | **Spindle** | A generic high-wing single-engine trainer with fixed landing gear. | Next; not in the package yet |

### Planned models

Not built yet; all working names and generic designs. Each name comes from thread, spinning or weaving.

- **Bobbin**: a paraglider (not built yet).
- **Twine**: a two-wing (biplane) trainer of the kind flown in the 1940s.
- **Heddle**: a tilt-rotor that takes off straight up, then tips its rotors forward to fly like an airplane.
- **Whorl**: a helicopter, with rescue, medical, police, news and private paint schemes.
- **Silk**: a sailplane (a glider with long, thin wings and no engine).
- **Sampler**: an experimental lightweight aircraft.
- **Doily**: a flying saucer, just for fun.

Every model goes into the same `MODELS` registry (`{ name, kind, description, build }`, where `kind` is
`'airplane'`, `'helicopter'`, `'glider'` and so on) and takes the same paint (`{ registration, pattern, colors }`) and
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
npm install three github:lewismoten/avioweave-hangar#v0.1.0
```

or in `package.json`: `"@lewismoten/avioweave-hangar": "github:lewismoten/avioweave-hangar#v0.1.0"`.

With a bundler (Vite, webpack, esbuild) just import it. Without one, map `three` with an import map and point at the
files (copy `src/` anywhere you like):

```html
<script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js" } }</script>
<script type="module">
  import * as THREE from 'three';
  import { buildNeedle } from './vendor/avioweave-hangar/src/index.js';

  const plane = buildNeedle({ registration: 'NAVIO', pattern: 'stripes' });
  scene.add(plane.group);                      // a THREE.LOD: three levels of detail in one object
  plane.group.position.set(0, -plane.groundY, 0);   // stand it on y = 0

  function frame(dt) {                          // dt = seconds since the last frame
    plane.update({
      gear: { nose: 1, left: 1, right: 1 },     // 1 = down, 0 = up
      rpm: 2300,
      lights: { nav: true, beacon: true, strobe: true },
      blink: true,
      controls: { aileron: 0, elevator: 0, rudder: 0 },
      flaps: 0, trim: 0, doors: { left: 0, right: 0 },
    }, dt);
    renderer.render(scene, camera);
  }
</script>
```

Every frame you hand `update()` what the airplane *should* be doing; the model moves its parts there at a believable
speed (flaps take about three seconds to go all the way down, doors about a second). Leave a field out and it uses
the default (gear down, everything off, controls centered).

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
| **Trim tab** | A small strip on the back edge of the left elevator. Holding the nose at the right angle by hand all flight is tiring, so the pilot sets trim: the tab moves the *opposite* way to the elevator, and the air pushing on it holds the elevator where it was set. **Trim holds the nose** so the pilot can let go. | `trim` -1 (nose down) .. 1 (nose up) |
| **Flaps** | Panels on the back edge of the wings, near the body, that hinge down. Down, they let the wing lift more at slow speed, so the airplane can land slower and steeper. Up for cruising. | `flaps` 0 (up) .. 1 (30 degrees down) |
| **Cowl flaps** | Two small doors under the engine cover. The engine is cooled by air flowing through the cover; opening them lets more hot air out (on the ground and in climbs), closing them keeps the engine warm in cruise. | `cowlOpen` 0 .. 1 |
| **Landing gear** | The wheels. "Retractable" means they fold away after takeoff to cut drag: here the main wheels fold inward into the wings and the nose wheel folds back into the nose, with doors that open and close around them. | `gear.nose`, `gear.left`, `gear.right` 0 (up) .. 1 (down) |
| **Cabin doors** | The bubble canopy is two halves that hinge up along the top, like gull wings, so people can climb in from either wing. | `doors.left`, `doors.right` 0 (shut) .. 1 (open) |
| **Propeller** | Turned by the engine, it pulls the airplane forward. Starting, it turns slowly (the starter motor cranks it); running, it spins too fast to see, so the model shows a blurred disc with yellow tips. | `rpm` |
| **Navigation lights** | Steady lights that show other pilots which way you are pointing: **red on the left wingtip, green on the right**, white on the tail. Seeing red on the left and green on the right means the airplane is coming toward you. | `lights.nav` |
| **Beacon** | A red flashing light on top of the fin. It is turned on before the engine starts and means "this airplane is running, stay clear". | `lights.beacon` (+ `blink: true` to flash) |
| **Strobes** | Very bright white flashes on the wingtips and tail, so other aircraft can see you from far away. | `lights.strobe` (+ `blink: true` to flash) |
| **Taxi light** | A wide, dim light on the nose gear leg for driving around the airport. It folds away with the gear, so it only shines when the nose gear is down. | `lights.taxi` |
| **Landing light** | A narrow, bright light in the left wing's front edge that reaches far ahead, for takeoff and landing. | `lights.landing` |
| **Panel light** | Lights the instrument panel and the cabin at night (warm white). | `lights.panel` |
| **Avionics** | The radios and navigation boxes in the middle of the panel; their displays glow red. | `avionics` |
| **Pitot heat** | The pitot tube under the left wing measures airspeed from the air rushing into it. Ice could block it, so it has a heater: the model shows it glowing orange with heat shimmer. | `pitotHeat` |
| **De-ice** | Rubber "boots" on the front edges of the wings and tail, and the propeller roots, that break off ice. The model shows them as a simple blue glow (and a blue tint on the windshield). | `deIce` |

## API

```js
import { buildNeedle, buildModel, MODELS, VERSION } from '@lewismoten/avioweave-hangar';
```

### `buildNeedle(options)` (also exported as `buildRetractablePlane`; `buildModel('needle', options)` does the same)

| Option | Default | Meaning |
| --- | --- | --- |
| `registration` | `'NAVIO'` | The tail number painted on both sides (see Paint). |
| `pattern` | `'stripes'` | `'stripes'`, `'swoosh'`, `'two-tone'`, `'ribbon'` or `'chevron'`. |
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
| `setPattern(name)`, `setRegistration(text)` | Change one thing. A tail number that could be real is replaced by NAVIO. |
| `livery` | The livery in use (colors as numbers). |
| `setJacks(on)` | Show or hide the hangar stands. |
| `anchors` | Named `Object3D`s at interesting places (`cabin`, `doors`, `propeller`, `cowl`, `pitot`, `flaps`, `ailerons`, `elevator`, `trimTab`, `rudder`, `mainGear`, `noseGear`, each light), for labels or effects. |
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
| `blink` | true/false | false | true: the beacon flashes once a second and the strobes double-flash. false: they glow steadily. |
| `avionics`, `pitotHeat`, `deIce` | true/false | false | |
| `cowlOpen` | 0..1 (or true/false) | 0 | Travels in about half a second. |
| `cabinBright` | 0 and up | 1 | Scales the cabin lights (try 2 in daylight). |
| `controls` | `{ aileron, elevator, rudder }` -1..1 | 0 | Full travel: ailerons 18 degrees, elevator 22, rudder 25. Each travels fully in a third of a second. |
| `flaps` | 0..1 | 0 | 1 = 30 degrees, about 10 degrees a second. Notches are up to you (the demo uses 0, 10, 20, 30 degrees). |
| `trim` | -1..1 | 0 | 1 = the tab 20 degrees down (nose-up trim). |
| `doors` | `{ left, right }` 0..1, a single number for both, or `{ cabin }` | 0 | 1 = open 68 degrees. |
| `instant` | true/false | false | Jump straight there (no travel), e.g. for the first frame. |

Numbers outside a range are clamped and anything missing or nonsense falls back to the default, so `update()` never
throws on bad input. `normState(state)` (exported) shows exactly what the model will use.

`view` has `gear`, `doors` (the *gear* doors, `{ nose, left, right }`), `cabinDoors`, `rpm`, `propDisc` (0..1 blur),
`lights` (what you asked, plus `taxiShining`), `lit` (each lamp right now, including flash phase), `cowlDeg`,
`flapDeg`, `tabDeg`, `controls`, `surfaceDeg`, `pitotHeat`, `deIce`, `livery` and `level`.

## Levels of detail (LOD)

A model drawn small in the distance doesn't need all its triangles. Needle comes as three versions of the same
airplane inside one `THREE.LOD`, and three.js picks one each frame by distance from the camera.

| Level | Triangles | Draw calls | What it has |
| --- | --- | --- | --- |
| `high` | 22,518 | 117 | Everything: smooth curves, the cabin under the canopy (seats, instrument panel, radio stack, control wheels, lining), de-ice boots, antennas, rim details. |
| `medium` | 4,716 | 68 | Same shape with about a quarter of the segments; no cabin (dark tinted glass over a dark floor instead), no antennas; parts that never move merged into one mesh per material. Keeps the paint and the tail number. |
| `low` | 638 | 16 | Simple tapered shapes with the colors baked in (vertex colors); the fuselage keeps the paint texture. Still moves its gear, propeller, flaps and control surfaces and shows every light as a glow. No tail number, trim tab, doors, cowl flaps, pitot tube or de-ice glow. |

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
- The tail number is drawn in the darkest livery color that contrasts with the base.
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
| D | Cabin doors open / shut |
| C | Cowl flaps open / shut |
| F / Shift+F | Flaps down / up one notch |
| ← → | Ailerons (hold) |
| ↑ ↓ | Elevator: nose down / up (hold) |
| Z X | Rudder: nose left / right (hold) |
| [ ] / T | Trim nose down / up / center |
| 1-6 | Nav, beacon, strobe, taxi, landing, panel lights |
| 7 8 9 | Avionics, pitot heat, de-ice |
| B | Flashing beacon and strobes on / off |
| P / K | Next paint pattern / next color set |
| R | Edit the tail number (Enter to paint it, Esc to leave) |
| V / 0 | Detail level: cycle high, medium, low / back to automatic |
| S | The three levels side by side |
| N | Dim hangar / daylight |
| J | Jacks under the wings |
| O | Reset the camera |

Drag to turn the camera and scroll to zoom out and watch the level of detail switch. Three color pickers set the
base, primary and accent colors by hand. The panel beside the view shows each level's triangles and draw calls and
what the current frame cost.

## Keeping copies in sync (no build step)

The AvioWeave device demos (switch panel, throttle quadrant) are static pages, so they keep a copy of this package's
files in `demo/vendor/avioweave-hangar/`. Each lists the package in its `package.json` (from GitHub, pinned to a tag)
and has `npm run sync-hangar`, which copies the installed package there and writes its version; a unit test there
fails if the copy ever differs from the installed package. To update a demo: bump the tag, `npm install`,
`npm run sync-hangar`, commit.

## Tests

```sh
npm test                                     # unit tests: paint, tail number rule, state clamping, keys, package
python3 -m http.server 18761 &
NODE_PATH=/path/to/node_modules node test/browser-demo.mjs http://127.0.0.1:18761/ shots/
```

The browser test (Playwright, headless Chromium with SwiftShader) presses every key and checks what moved, checks
that nothing scrolls at 1440x760 and 1280x700, that triangle counts go strictly down from high to medium to low,
that the level switches with camera distance, that the tail number editor redraws the marks, and that there are no
console errors. It saves screenshots of each level, open doors, a custom paint and the side-by-side lineup.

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
- The body's cross-section is a superellipse (a rounded square between a circle and a box); its outline along the
  length is a Catmull-Rom spline through eleven made-up stations.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Lewis Moten.
