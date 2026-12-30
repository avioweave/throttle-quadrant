<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Throttle Quadrant

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Throttle Quadrant: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Throttle Quadrant. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave
is a collection of open-source libraries that connects physical flight simulator hardware to web browsers, enabling
cross-platform cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

This library talks to a USB throttle quadrant straight from a web page: it reads the six levers, the autopilot
buttons, the rotary selector and knob, the gear lever, the flaps lever, the trim wheel and the seven toggle switches,
and it sets the eight autopilot button lights, the three gear lights and the fourteen warning lights of the
annunciator panel. Plain JavaScript modules (WebHID, with a Gamepad API fallback), no dependencies, no build step.

Works with the **Honeycomb Bravo Throttle Quadrant**, USB id `294B:1901`. Not made, endorsed or supported by
Honeycomb; the name is used only to say which hardware this talks to.

**Live demo:** https://avioweave.github.io/throttle-quadrant/ (Chrome or Edge; works without a quadrant too)

> Status: 0.2.0, early. Built from published documentation and first tested on a real quadrant (macOS + Chrome):
> the chooser, every light, every switch, all six levers and their detents, the handle buttons and the autopilot knob
> work (see What we learned on real hardware). The input side reads the device's own HID description, so it does not depend on
> guessed bytes.

## What the quadrant is

A throttle quadrant is the box of levers and switches that sits next to a pilot's knee (or between the two pilots)
in a real airplane. This one adds an autopilot panel and a strip of warning lights on top. To the computer it is a
simple input and output device: it reports raw positions (how far each lever is pushed, which buttons are held, which
way each switch points), and it lights exactly the lights the computer tells it to. It knows nothing about engines,
landing gear or autopilots. Your page holds the airplane (or anything else) and decides what the levers and lights
mean; the demo's pretend airplane is one example.

This is what publicly available documentation and permissively licensed open-source projects show (see Sources).
We did not and will not reverse engineer the manufacturer's driver or software.

### What it looks like

Described from the maker's product photos and published reviews (see Sources), as seen from the pilot's seat. The
demo's picture follows this layout (not to scale):

- **The front face** is a dark panel standing up behind the levers.
  - Along its top runs the **autopilot strip**: on the left a small five-way rotary **selector** with its positions
    printed beside it from top to bottom (ALT, VS, HDG, CRS, IAS); then seven square buttons in a row (HDG, NAV, APR,
    REV, ALT, VS, IAS); then a round **knob** marked DEC (decrease) and INC (increase).
  - To the right of that strip, on its own, sits the **AUTO PILOT** button. Below it, the white **FLAPS** paddle
    moves up and down and springs back to the middle.
  - On the left wing are the three **gear lights**, set in a triangle marked GEAR: N (nose wheel) on top, L (left)
    and R (right) below. Under them is the **gear lever** in a vertical slot, UP at the top and DOWN at the bottom.
  - In the middle, under the autopilot strip, is a row of **seven toggle switches**, and under those the
    **annunciator panel**: two rows of seven labeled warning lights.
- **The levers** come out of a curved box in front of the face: six slots, side by side, each lever sliding forward
  (away from you) and back. Near the back end of each slot is the detent.
- **The trim wheel** stands upright on the left side of the lever box, like a slice of a wheel: roll the top forward
  for nose down, back for nose up.

### A tour of the controls, for people who have never flown

Every part has a plain job. Here is what each one does in a real airplane, and what the library reports for it.

**The six levers.** They slide forward (away from you) and back. Each one is an analog axis: the library reports
it as a number from 0 to 1. Honeycomb's product page says the quadrant comes with two sets of lever handles, one for
general aviation (small propeller airplanes) and one for airliners ("commercial"), and that the levers cover "flaps,
spoilers and thrust reverser for single to four-engine aircraft". Which handle you put on which lever is up to you. The usual
meanings:

- **Throttle** (black handle in small airplanes): engine power. Forward = more power, back = idle.
- **Propeller** (blue): how fast the propeller (and engine) may turn. Forward = fast, for takeoff and climbing;
  back a little = slower and quieter for cruising.
- **Mixture** (red): how much fuel goes in with the air. Forward = rich (full fuel). All the way back = "idle
  cut-off", which starves and stops the engine; that is how you switch off a piston engine.
- **Speed brake / spoilers** (airliners): panels on top of the wing that pop up to spoil lift and slow down.
- **Detent:** each lever has a notch near its back end. Pulling a lever back past that notch presses an extra
  button. In airliners, pulling the thrust levers into that zone selects **reverse thrust**, which pushes air
  forward to slow the airplane after landing. The library reports this as a `detent` event.
- **Buttons on the handles:** some handles carry a button. A **go-around** or **TOGA** button (Take-Off / Go-Around:
  full power for takeoff or for aborting a landing) is the usual one; the commercial handles also have small
  **reverser** levers you lift. The handles plug onto the levers, so which buttons exist depends on which handles are
  fitted: a lever with a plain handle, or a slot with no handle at all, reports nothing. The sources disagree on which
  button number belongs to which handle (see the protocol section), so the library names them neutrally (`LEVER1_A`,
  `LEVER3_B` and so on) and lists them in `HANDLE_BUTTONS`. `HANDLE_SLOT_BUTTON` gives the button each slot reports (seen
  on a real quadrant: slot 1 = 29, 2 = 9, 3 = 10, 4 = 11, 5 = 12; slot 6 has no button contacts) and
  `HANDLE_CONTACTS` the contacts counted in each slot. `GO_AROUND_BUTTONS` (all five) is for apps that don't know
  where the go-around handle sits. The demo's **Teach** button lets you pick yours.

**The autopilot strip** (top of the front face). An autopilot flies the airplane for you; these buttons tell it what to hold.
Each button has a light that the computer turns on when that mode is active.

- **AUTO PILOT** (`AUTOPILOT`): the master switch. Nothing else is flown automatically until this is on.
- **HDG** (heading): fly toward a compass direction you dial in.
- **NAV** (navigation): follow a radio beacon or a GPS route.
- **APR** (approach): follow the guidance down to a runway.
- **REV** (reverse, also called back course): follow an approach signal from the "wrong" end of a runway.
- **ALT** (altitude): hold the current height.
- **VS** (vertical speed): climb or descend at a set rate, in feet per minute.
- **IAS** (indicated airspeed): hold a set speed, in knots.
- **The rotary selector** (`selector`): points at IAS, CRS (course), HDG, VS or ALT, and chooses which number the
  knob changes.
- **The knob** (`knob`): one event per click, +1 clockwise (INC), -1 counter-clockwise (DEC). Each click is a short
  press of button 13 or 14 that may last a single report; the library counts every rising edge (`pulses` keeps a
  running count per direction).

**The gear lever and its three lights.** Many airplanes fold their wheels ("landing gear") into the body after
takeoff. Lever up = wheels up, lever down = wheels down. The three lights (left wheel, nose wheel, right wheel) show
**green** for down and locked, **red** while the wheel is moving, and **off** when it is up and stowed. The lights
do not follow the lever by themselves: your page decides, so it can show the gear taking a few seconds to move.

**The flaps lever.** Flaps are panels on the back of the wing that slide out to let the airplane fly slower for
landing. This lever springs back to the middle: push it down to add one notch of flaps, up to take one away. The
library reports `up`, `down` and `center`.

**The trim wheel.** Trim takes the pressure off the controls so the airplane holds its nose where you want it
without you pushing. One event per click: +1 nose up, -1 nose down.

**The seven toggle switches.** Plain up/down rocker switches, numbered 1 to 7 left to right, for anything you like
(the demo draws them as dark rockers with a small light notch on the end that is pressed in: notch at the top =
up):
lights, fuel pump, battery. The library reports each one as `up` or `down`.

**The annunciator panel** (14 warning lights). "Annunciator" just means "announcer": each light announces one
problem or state so the pilot does not have to read every gauge. In real airplanes red means act now, amber means
pay attention. The library can switch each one on or off:

| Light | What it would mean in a real airplane |
| --- | --- |
| MASTER WARNING | Something serious is wrong somewhere; look at the other lights. Red. |
| ENGINE FIRE | A fire detector on an engine has triggered. Red. |
| LOW OIL PRESSURE | The engine's oil pump is not pushing enough oil. Normal when the engine is stopped. |
| LOW FUEL PRESSURE | Fuel is not reaching the engine with enough pressure. |
| ANTI ICE | The ice protection (heated or de-iced wing, propeller, sensors) is switched on. |
| STARTER ENGAGED | The electric starter motor is turning the engine. Should go out once the engine runs. |
| APU | The auxiliary power unit (a small extra engine in airliners that powers the airplane on the ground) is running. |
| MASTER CAUTION | Something needs attention; look at the amber lights. |
| VACUUM | The engine-driven vacuum pump that spins some flight instruments' gyroscopes is low. Normal with the engine off. |
| LOW HYD PRESSURE | The hydraulic system (which moves gear, flaps or brakes in bigger airplanes) has lost pressure. |
| AUX FUEL PUMP | The electric backup ("auxiliary") fuel pump is switched on. |
| PARKING BRAKE | The parking brake is set; don't try to taxi. |
| LOW VOLTS | The electrical system is running on battery alone (alternator not charging). Normal with the engine off. |
| DOOR | A door is not closed and locked. |

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## Tested hardware

Written for the Honeycomb Bravo Throttle Quadrant (Honeycomb's product page lists SKU **HC003042**; the tested unit
is printed model HC003042), USB vendor `0x294B`, product `0x1901`. The smaller "Bravo Lite" (gear
lights only) is a different product and is not covered.

| System | Status |
| --- | --- |
| macOS + Chrome (through a USB-C hub) | Tested on model HC003042. Seen on a real quadrant: chooser and connect, all lights, all switches, levers 1-6 and their detents, every fitted handle's button (slots 1-5), autopilot knob clicks. |
| Windows + Chrome/Edge | Not yet tested on real hardware. |
| Linux + Chrome (udev rule) | Not yet tested on real hardware. |

### What we learned on real hardware

Model HC003042 (printed on the unit), macOS + Chrome, plugged in through a USB-C hub:

| Part | Seen on a real quadrant |
| --- | --- |
| WebHID chooser and Connect | lists the quadrant (no driver needed) and opens it |
| First report on open | sent at once: right after "quadrant 1 connected" the log listed every switch (7 LIGHT TEST down, 1-6 up), "gear lever down" and "selector → IAS" before anything was touched, so the picture starts with the real positions |
| Annunciator lights | all 14 work |
| Autopilot button lights | all 8 work |
| Gear lights | work (green, red, off) |
| Toggle switches 1-7 | all respond, and the positions the picture shows right after Connect or a page reload match the real switches |
| Levers 1-6 | all six report, **including 4 and 5** (an earlier demo wrongly called 4 and 5 unused). With the default lever table each real lever moves its own lever in the picture, the right way (forward = 100%), and its buttons match |
| Lever detents | all six register: pulling each lever back past its notch turns its DETENT box yellow (`detent` events, buttons 24-28 and 33) |
| Autopilot knob (DEC / INC) | clicks register in both directions. The knob is a relative encoder, so the demo shows only which way it turned: each click lights the DEC (↺) or INC (↻) half for a moment, changes the selected number and logs one line; the card's raw line counts the clicks of buttons 13 and 14 |
| Handle buttons | every handle's button is detected (seen on a real quadrant). The go-around button works in slots 1-5: the same handle moved slot to slot reports #29, #9, #10, #11, #12 (table below). In slot 6 it reports nothing: that slot has no button contacts |

#### Lever handle slots

Seen on a real quadrant (the handle button numbers by moving one go-around handle from slot to slot; the contacts by
looking into each slot):

| Slot | Handle button | Metal contacts in the slot |
| --- | --- | --- |
| 1 | #29 | 2 |
| 2 | #9 | 3 |
| 3 | #10 | 3 |
| 4 | #11 | 3 |
| 5 | #12 | 2 |
| 6 | none | 0 (a handle fitted here can't report a button; expected, not a fault) |

The third contact in slots 2-4 (seen on a real quadrant, by bridging the slot's contacts with no handle fitted):

| Slot | Bottom + middle contact | Top + middle contact |
| --- | --- | --- |
| 2 | #29 | nothing |
| 3 | #30 | nothing |
| 4 | #48 | nothing |

#29 is also slot 1's handle button, so slot 2's bottom + middle contact and slot 1's handle send the same number.
The library lists these as `HANDLE_SECOND_CONTACT`; the demo's Handle buttons row shows them as `L1/L2 #29`,
`L3 #30` and `L4 #48`.

The box holds 12 handles, according to retail listings for model HC003042
([Newegg](https://www.newegg.com/p/N82E16826858005): "12 x Throttle Levers";
[Aircraft Spruce](https://www.aircraftspruce.com/catalog/pspages/honeycombbravo.php): "Throttle Levers (Twelve)"):
6 general aviation handles (black, blue and red tips, one with the TOGA / go-around button) and 6 commercial
handles (a speedbrake, 4 thrust levers with flip-up thrust reverser triggers, and a notched flap lever). That fits the
gray handles that lock together (the thrust levers) and the flap-shaped handle found with the test quadrant; none of
the commercial handles has been tried yet. Which button a reverser trigger sends is not confirmed: RoystonS' notes
say buttons 9-12 are the "reverser lever" on the commercial handles (the slot's button), and the triggers probably
use the 3-contact slots 2-4, but neither is seen on a real quadrant. Fit one, pull its trigger and watch the
**Handle buttons** row or the log for the number.

The quadrant has no avionics switch, so the demo's avionics (autopilot lights and display) come on with switch 1,
the BATTERY. Switch 7 stays a plain lamp test.

### Hands-on test (for the first time on real hardware)

Quit any simulator and Honeycomb software first, so nothing else drives the lights.

1. Open the [live demo](https://avioweave.github.io/throttle-quadrant/) in Chrome, or serve the repo
   (`python3 -m http.server 8000`) and open `http://localhost:8000/`.
2. Click **Connect quadrant**. The chooser should list the quadrant; pick it. A card appears, and the log shows
   `quadrant 1 connected (…)` and a line like `quadrant 1: descriptor: 48 buttons, 6 axes (X Y Z Rx Ry Rz, 16 bits
   each), input report id 0, 14 bytes, feature (light) report id 0, 4 bytes` (built from the browser's copy of the
   device's description; nothing is sent to or read from the quadrant for it). Click **Copy report** on the card to
   copy the device ids, that line, the held buttons, the axes and the log as plain text to paste into a message.
3. Before touching anything: the picture should already show the selector, the gear lever and the seven switches in
   the right places (seen on a real quadrant: it sends a report as soon as it is opened).
4. Click **Light test**. All 8 autopilot lights, all 14 annunciator lights and the 3 gear lights (green) should
   light for 3 seconds, then go dark.
5. Move levers 1 to 6, one at a time, all the way. The same lever should move in the picture, reading 100% when
   pushed forward. If a different lever moves, open **Lever setup**, click **Teach** for that lever and move it;
   write down which axis it picked. If it reads 0% forward, tick **Flip**.
6. Pull each lever back past its notch. Its DETENT box should turn yellow (seen on a real quadrant for all six levers:
   buttons 24-28 and 33).
7. Press every autopilot button; turn the selector through IAS, CRS, HDG, VS, ALT; turn the knob a few clicks each
   way (one log line per click?); roll the trim wheel both ways (forward should say nose down); push the flaps lever
   up and down; move the gear lever up and down.
8. Flip each of the seven switches, left to right. The same switch should flip in the picture, and the "Buttons
   held" line should change.
9. Press the buttons on the lever handles you have fitted and write down the numbers the "Buttons held" line shows.
10. Fly the pretend airplane: switch 1 (BATTERY) up lights LOW OIL PRESSURE, LOW VOLTS, VACUUM, LOW FUEL PRESSURE,
    MASTER CAUTION, PARKING BRAKE and three green gear lights; hold switch 3 (STARTER) up until the engine runs and
    those warnings go out; switch 5 down, gear lever up: gear lights red for 3 seconds, then dark.
11. Reload the page: the quadrant should come back without a click. Then click **Forget** on the card and reload:
    Connect is needed again.
12. Click **Forget all quadrants**, reload, click **Use as game controller instead** and move a lever. A card
    marked "(game controller)" should appear; levers and autopilot buttons work, switches show unknown (expected).
13. Send back the log lines, the numbers from steps 2, 5 and 9, and anything that did not match.

## Try the demo

Open the [live demo](https://avioweave.github.io/throttle-quadrant/), or serve `index.html` through any
web server (static files, relative paths):

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page fits one screen on a wide display (no page scrolling at 1440x760 or 1280x700). On the left is the picture
of the quadrant, with the row of handle buttons under it and the **Handles fitted** line at the bottom. On the right,
from top to bottom: the autopilot display, the 3D airplane with the warning lights it has on and a "why" line under
it, the View menu, and a dock that scrolls inside itself (the readout, the log, "The airplane, part by part" and
"How to try it").

The page flies a tiny pretend single-engine airplane. Lever 1 is the throttle, lever 2 the propeller, lever 3 the
mixture, lever 4 the cowl flaps, lever 5 the carb heat and lever 6 the cabin heat. Switch 1 is the BATTERY (no
battery, no lights, like a real cockpit; the avionics come on with it, since the quadrant has no avionics switch),
2 the FUEL PUMP, 3 the STARTER, 4 ANTI ICE, 5 the PARKING BRAKE, 6 the DOOR and 7 a LIGHT TEST (every lamp on). The
warning lights follow the pretend airplane: with the engine stopped, LOW OIL PRESSURE, LOW VOLTS and VACUUM are lit,
and they go out once it runs. Pulling lever 3 (mixture) all the way back is "idle cutoff": the engine stops and
those three light again. A plain-words line beside the warning lights always says why each lit one is lit. The gear lights go red while the gear moves. The autopilot buttons switch their own
lights, and each knob click lights the DEC (↺) or INC (↻) half of the pictured knob for a moment and changes the
number the selector points at (the knob is a relative encoder, so the page shows only which way it turned, not where
it points) (ALT by 100 ft, VS by 100 fpm, IAS by 1 kt, HDG and CRS by 1 degree, wrapping 359 → 000).

Above the 3D view is an **autopilot display**. The quadrant has the autopilot's controls (selector, knob, mode
buttons whose own lights show the modes) but no digital display, so the page draws one, styled after the
[AvioWeave Multi Panel](https://github.com/avioweave/multi-panel) demo's display: ALT, VS, HDG, CRS and
IAS in red 7-segment digits, left to right in the order printed beside the selector (top to bottom), with the one
the selector points at framed in yellow. It is dark until the battery (and so the avionics) is on. Click a number to
point the selector at it.

The seven switches are drawn as rocker switches like the real ones: a dark rocker that tips up or down, the
pressed-in end slightly darker and marked with a small light notch (notch at the top = up), the label below. The picture draws the levers with the handles fitted on the test quadrant (blue, blue, red, red, a handle with a
go-around button, then an empty slot 6) and the marks printed beside the slots: DOWN / ARMED / UP, the flight-detent line
and red detent-zone lines, a 45 to 0 degree scale, FLAP UP 0 2 5 10 15 25 30 40 FLAP DOWN, and 0 1 2 3 Full. The
trim wheel shows a grey patch that rolls past once per turn. Open **Handles fitted** under the picture to match your
own quadrant (blue, red, black, black with a go-around button, white, the commercial speedbrake, thrust lever with
reverser trigger or flap lever, or none per lever; kept in the browser). An
empty slot's lever still reports its axis.

Under the autopilot display, a **3D airplane** (a retractable-gear single, seen in a hangar from behind the left wing; a View menu
switches to the front; no labels over it) moves with the quadrant: the levers set the propeller speed (it blurs into a disc when the
engine runs) and lever 4 opens the cowl flaps; the gear lever folds the wheels (the quadrant's gear lights go red
while they move, green when down and locked, off when up); the flaps lever swings the flaps behind the wing
(0, 10, 20, 30 degrees); the trim wheel moves the orange trim tab on the left elevator (the opposite way to the
elevator it trims); switch 4 ANTI ICE lights the wing boots and the pitot heat. The quadrant has no light switches,
so the outside lights stay steady: nav lights, beacon and panel lights on whenever the battery is on (stopping the
engine doesn't turn them off), strobes, taxi and landing lights off.
Under the view, the warning lights the pretend airplane has on are listed (the same ones the quadrant shows), with a
plain-words line saying why. "The airplane, part by part" in the dock is a word list naming every part's state.
Without WebGL (or with `?flat=1`) the page shows a note and the word list instead.

The airplane is Needle (working name) from the [AvioWeave Hangar](https://github.com/avioweave/hangar)
package (MIT, same author), AvioWeave's own 3D models; its flaps and trim tab are part of the model (the tab painted
orange here). This demo shows its most detailed level. The package is a development dependency
(`github:avioweave/hangar#v0.1.0`); because the demo has no build step, `npm run sync-hangar` copies the
installed package into `demo/vendor/avioweave-hangar/` (with a `VERSION.md`), and `test/hangar-sync.test.mjs` fails
if that copy differs from the installed package, so the AvioWeave demos stay in step. To update: bump the tag in
`package.json`, `npm install`, `npm run sync-hangar`, commit. The hangar scene (`demo/scene3d.js`) is adapted from
the [AvioWeave Switch Panel](https://github.com/avioweave/switch-panel) demo. No text is drawn over
the view, and it keeps one look: the switch panel's default paint (white with red and navy stripes) in a dim hangar. The 3D view uses [three.js](https://threejs.org/) (MIT license, copied unchanged into
`demo/vendor/three.module.min.js`, release r170, with its license in `demo/vendor/three-LICENSE`). The demo needs no
build step; the library in `src/` still has no dependencies.

Under each picture, a compact **Handle buttons** row lists the lever handle buttons (`L1 #29` … `L5 #12 GA`; the
full name, such as `lever 1 handle button #29`, is in the tooltip and the log). Buttons #30 and #48 and any number
the tables don't list get a chip only once pressed. Each chip lights while held and logs `#N pressed` /
`#N released`. A handle with no button, or an empty handle slot, reports nothing. Pressing
the go-around button gives full power and flaps 1 for five seconds with a GO AROUND banner. By default the
go-around button is the one of the slot where **Handles fitted** puts the go-around handle (slot 5 = #12 on the test
quadrant); with it in slot 6 the page notes that slot 6 has no button contacts. To pick a number yourself, open
**Lever setup**, click **Teach** next to Go-around button and press it (kept in the browser; **Default** goes back).

Without a quadrant the page shows a **pretend quadrant** you can click (buttons, selector labels, the two halves of
the knob, switches, gear lever, flaps lever, DETENT boxes, trim wheel) and whose levers you can drag. Add `?mock=1`
to the address for a pretend quadrant behind the Connect button (`&quadrants=2` for two): the same code path as a
real quadrant.

A real quadrant's picture can be clicked and dragged too. The quadrant itself can't be moved from the page, so the
click flies the pretend airplane directly and the picture shows the on-screen position (the demo keeps it in
`quadrant.userData`). As soon as you move that control on the hardware, the hardware wins again. Add `&real=1`
after `?mock=1` to try this with a pretend quadrant.

The page can only learn where the switches, gear lever and selector are from the quadrant's own reports. WebHID
has no way to ask a device for its current input, so if the quadrant only reports changes, the picture shows "?"
or the starting position until each control is moved once.

## Install

The package name is **`@avioweave/throttle-quadrant`**. It is plain ES modules with no build step, so you
can also copy the `src/` folder into your project, or install straight from GitHub (it is not on the npm registry):

```sh
npm install github:avioweave/throttle-quadrant
```

```js
import { ThrottleQuadrants } from '@avioweave/throttle-quadrant';
```

## Connect, read the levers, set the lights

```js
import { ThrottleQuadrants } from './src/index.js';

const quadrants = new ThrottleQuadrants();
connectButton.onclick = async () => {                 // browsers only show a chooser after a click
  const q = await quadrants.connect();                // pick the quadrant in Chrome's window
  q.addEventListener('lever', (e) => console.log(e.detail.lever, e.detail.value));          // 1, 0.42
  q.addEventListener('button', (e) => console.log(e.detail.control, e.detail.pressed));     // 'HDG', true
  q.addEventListener('gear', (e) => console.log(e.detail.position));                         // 'up'
  q.addEventListener('switch', (e) => console.log(e.detail.switch, e.detail.position));     // 3, 'up'
  q.setLights({ AUTOPILOT: true, LOW_VOLTS: true });  // lights not listed keep their state
  q.setGear({ left: 'green', nose: 'green', right: 'red' });
};
quadrants.reconnect();                                // next visit: reopens allowed quadrants, no clicks at all
```

## API in short

- `new ThrottleQuadrants(options)`: finds quadrants. Options: `levers` (which axis each lever is), `invert` (flip a
  lever), `leverStep` (smallest change that sends a `lever` event, default 0.002), `hid`, `gamepads` (tests).
  - `connect()` → a `ThrottleQuadrant` (shows the chooser; call it from a click)
  - `reconnect()` reopens every quadrant the site is already allowed to use (also happens by itself when an allowed
    quadrant is plugged back in)
  - `useGamepad()` / `stopGamepad()`: the fallback without WebHID (see below)
  - `forget(quadrant)` / `forgetAll()` disconnect and drop the browser's permission, so the chooser shows again
  - `quadrants` lists the open quadrants; events `connect`, `disconnect`, `error`
  - `ThrottleQuadrants.support()` → `{ hid, gamepad, secure }`
- `ThrottleQuadrant`: one physical quadrant.
  - `id` (`quadrant 1` …), `number`, `source` (`'hid'` or `'gamepad'`), `canLight`
  - events `lever` `{lever, value}`, `detent` `{lever, past}`, `button` `{control, number, pressed}` (every button,
    named as in the table below), `selector` `{mode}`, `knob` `{delta}`, `trim` `{delta}`, `flaps` `{position}`,
    `gear` `{position}`, `switch` `{switch, position}`, `input` (every report), `disconnect`, `error`, `log`
  - `state`: `{ levers, axes, pressed, buttons, selector, gear, flaps, switches, pastDetent }`
  - `setLight(name, on)`, `setLights({...})`, `setGear({left, nose, right})` with `'green' | 'red' | 'off' | 'amber'`,
    `clear()`, `identify(ms = 3000)` (every light on, gear lights green), `shown` (the lights the quadrant last accepted, for mirrors)
  - `setLeverAxis(lever, axis, invert)`, `learnLever(lever)` (resolves with the axis that moves)
  - `pulses`: knob and trim clicks counted so far, `{ KNOB_UP, KNOB_DOWN, TRIM_UP, TRIM_DOWN }` (for testers)
  - a button number the tables don't list still sends `button` with `control: 'BUTTON_<number>'`
  - `close()`, `forget()`, `userData` (free space for your app)
- Calling `setLights()` every frame is fine: one report travels at a time, the newest values win, and a report
  identical to the last one is not sent again. An unknown light name throws at once.
- `createMockQuadrants(n, opts)`: pretend quadrants for tests (`setLever`, `axis`, `press`, `release`, `click`,
  `hold`, `detent`, `setSelector`, `turnKnob`, `trim`, `flaps`, `gear`, `setSwitch`, `raw`, `lights`, `reports`,
  `asGamepad`, `unplug`, `plugIn`).
- Tables: `BUTTONS`, `HANDLE_BUTTONS` (handle button number → lever), `HANDLE_SLOT_BUTTON` (slot → button,
  seen on a real quadrant), `HANDLE_CONTACTS`, `HANDLE_SECOND_CONTACT` (slot → button of its bottom + middle
  contact), `GO_AROUND_BUTTONS` (any slot's button), `LIGHTS`, `ANNUNCIATORS`, `DEFAULT_LEVERS`.
- Pure helpers: `buildLightReport`, `decodeLightReport`, `gearLights`, `decodeButtons`, `findMovedAxis` (protocol.js);
  `inputLayout`, `decodeInputReport`, `featureLength`, `describeCollections` and `descriptorSummary` (what the
  device's description declares, as data and as one plain line; hid-report.js); `gamepadFrame` (gamepad.js).
- `quadrant.descriptor` / `quadrant.descriptorText`: that summary for an opened WebHID quadrant.

### Lever setup

Which lever moves which axis is a table you can change. The defaults come from the sources and are right for the
test quadrant (seen on a real quadrant: each lever moves its own lever in the picture, forward = 100%):

```js
new ThrottleQuadrants({ levers: { 1: 'Y', 2: 'X', 3: 'Rz', 4: 'Ry', 5: 'Rx', 6: 'Z' }, invert: { 3: true } });
q.setLeverAxis(4, 'Ry');            // change one later
await q.learnLever(4);              // or let the user move lever 4 and pick the axis that moved
```

The demo's **Lever setup** table does the same with a drop-down, a Flip box and a Teach button per lever.

### WebHID or Gamepad API

| | WebHID (`connect()`) | Gamepad API (`useGamepad()`) |
| --- | --- | --- |
| Browsers | Chrome, Edge | most browsers |
| Levers, autopilot, gear, flaps, trim, knob | yes | yes |
| 7 toggle switches, lever 6 detent, button 48 | yes | **no**: Chrome shows at most 32 buttons per game controller |
| Lights | yes | **no**: the Gamepad API can't send anything |
| Permission | one chooser click, remembered | none, but the browser hides the quadrant until you touch it |
| Knob and trim clicks | every report arrives | the page samples the state about 60 times a second, so a very short click may be missed (not yet measured on hardware) |

### More than one quadrant

Every quadrant is its own `ThrottleQuadrant` with its own levers, lights and events (one `connect()` click per
quadrant). WebHID gives no serial number, so quadrants are numbered in the order they open, and `identify()` lights
every light on one of them (gear lights green) for three seconds so you can see which is which.

## Browser support

| Browser | Throttle quadrant |
| --- | --- |
| Chrome, Edge (desktop) | yes (WebHID: everything) |
| Opera and other Chromium browsers | usually |
| Firefox, Safari | game controller path only (no lights, no switches); the demo's pretend quadrant always works |

WebHID needs a **secure context**: `https://…` or `http://localhost`, and a click the first time (the browser asks
which device to allow). Chrome hides HID devices whose collections it protects (keyboards, mice, security keys);
whether it lists this quadrant has not been checked on real hardware.

### macOS

Nothing should need installing: the quadrant is a standard HID device, which WebHID reads through macOS's own HID
driver. Quit simulators and other programs that set its lights first. (On the first real test, Chrome listed and
opened the quadrant with nothing installed.)

### Windows

The quadrant is a standard HID game controller, so WebHID should reach it alongside or without Honeycomb's software.
If other software keeps setting the lights, quit it. (Not yet confirmed on real hardware.)

### Linux

Your user needs permission to open the device. A udev rule, for example
`/etc/udev/rules.d/70-throttle-quadrant.rules`:

```
KERNEL=="hidraw*", ATTRS{idVendor}=="294b", ATTRS{idProduct}=="1901", MODE="0660", TAG+="uaccess"
```

then `sudo udevadm control --reload` and replug the quadrant.

## If something looks wrong

- A lever moves the wrong lever in the picture: use **Lever setup → Teach**, or pass `levers` (see Lever setup).
- A lever reads 100% when pulled back: tick **Flip**, or pass `invert: { n: true }`.
- Switches, gear and selector show "?" until moved: the quadrant may only report changes; touch each once.
- The lights stay dark but buttons work: make sure you used **Connect** (WebHID), not the game controller path,
  and that no other program is setting the lights; then try unplugging the quadrant for a moment.
- Listen to the `input` event (or read the demo's "Axes / Buttons held" line) to see every raw report while testing.

## How it works (protocol)

The quadrant is one USB HID device, vendor `0x294B`, product `0x1901` (OpenFlight also lists `0x04D8:0xE6D5` for
early units; the library's chooser filter includes it).

**Input** (quadrant → computer). Rather than trusting a guessed byte layout, the library reads the device's own HID
report descriptor (WebHID's `device.collections`) and decodes every report from it: button usages become button
numbers, Generic Desktop usages X, Y, Z, Rx, Ry, Rz become named axes, scaled to 0-1 by their logical range. This is
the standard USB HID format, not something specific to this product. Source key: **S** = Sporty's setup sheet,
**R** = RoystonS' control notes, **O** = OpenFlight. Button numbers start at 1 (Gamepad API index = number - 1).

| Button | Library name | Meaning | Sources |
| --- | --- | --- | --- |
| 1-7 | `HDG` `NAV` `APR` `REV` `ALT` `VS` `IAS` | autopilot mode buttons (held while pressed) | S, R, O agree |
| 8 | `AUTOPILOT` | AUTO PILOT master button | S, R, O agree |
| 9-12 | `LEVER2_A` … `LEVER5_A` | a button on the handle of lever 2-5 | S: "TOGA button"; R: "go-around button (GA handles) / reverser lever (commercial handles)"; O: "reverse handle" |
| 13 / 14 | `KNOB_UP` / `KNOB_DOWN` | knob one click clockwise / counter-clockwise | S, R, O agree |
| 15 / 16 | `FLAPS_DOWN` / `FLAPS_UP` | flaps lever held down / up (springs back) | S, R, O agree |
| 17-21 | `SELECT_IAS` `SELECT_CRS` `SELECT_HDG` `SELECT_VS` `SELECT_ALT` | selector position (held while it rests there) | S, R, O agree |
| 22 / 23 | `TRIM_DOWN` / `TRIM_UP` | trim wheel one click nose down / nose up | S, R, O agree (R: forward = down) |
| 24-28 | `LEVER1_DETENT` … `LEVER5_DETENT` | lever 1-5 pulled back past its detent (held) | S: "detent"; R: "beyond the flight detent"; O: "reverse zone" (same thing) |
| 29 | `LEVER1_A` | lever 1 handle button | S: "lever 1 TOGA"; R: "lever 1 A **and** lever 2 B"; O: "lever 1 reverse handle / 2nd function" |
| 30 | `LEVER3_B` | second button on lever 3 | S: "commercial lever TOGA"; R: "lever 3 B"; O: "2nd function" |
| 31 / 32 | `GEAR_UP` / `GEAR_DOWN` | gear lever position (held) | S, R, O agree |
| 33 | `LEVER6_DETENT` | lever 6 past its detent | S, R, O agree |
| 34-47 | `SWITCH1_UP`, `SWITCH1_DOWN` … `SWITCH7_DOWN` | toggle switch n up = 32 + 2n, down = 33 + 2n (held) | S, R, O agree; danderio's MIT script shows the same bits |
| 48 | `LEVER4_B` | second button on lever 4 | S: "commercial lever TOGA"; R: "lever 4 B"; O: "2nd function" |

| Lever | Default axis | Sources |
| --- | --- | --- |
| 1 | Y | R: "L-Axis Y"; S lists it as X-Plane axis 1 |
| 2 | X | R: "L-Axis X"; S: X-Plane axis 0 |
| 3 | Rz | R: "R-Axis Z"; S: X-Plane axis 4 |
| 4 | Ry | R: "R-Axis Y"; S: X-Plane axis 3 |
| 5 | Rx | R: "R-Axis X"; S: X-Plane axis 2 |
| 6 | Z | R: "L-Axis Z"; S: X-Plane axis 5 |

MSFS's "L-Axis X/Y/Z" and "R-Axis X/Y/Z" are taken to mean HID X/Y/Z and Rx/Ry/Rz. Sporty's X-Plane numbers fit
that if X-Plane counts X, Y, Rx, Ry, Rz, Z (our inference, not stated anywhere). OpenFlight describes 7 axes (five
throttles, flaps, spoiler) in 12 bits but calls its own layout estimated; Honeycomb's product page says six levers.
In the Gamepad API, Chromium puts X, Y, Z, Rx, Ry, Rz at `axes[0]` to `axes[5]` (on macOS and Windows it computes
"usage - 0x30"; on Linux it numbers only the axes present, which is the same order when all six exist).

**Output** (computer → quadrant): HID SET_REPORT, type feature, report id 0, followed by 4 data bytes.
Every light is one bit:

| Data byte | Bit 0 | Bit 1 | Bit 2 | Bit 3 | Bit 4 | Bit 5 | Bit 6 | Bit 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | HDG | NAV | APR | REV | ALT | VS | IAS | AUTO PILOT |
| 1 | left gear green | left gear red | nose gear green | nose gear red | right gear green | right gear red | MASTER WARNING | ENGINE FIRE |
| 2 | LOW OIL PRESSURE | LOW FUEL PRESSURE | ANTI ICE | STARTER ENGAGED | APU | MASTER CAUTION | VACUUM | LOW HYD PRESSURE |
| 3 | AUX FUEL PUMP | PARKING BRAKE | LOW VOLTS | DOOR | (unused) | (unused) | (unused) | (unused) |

The sources number these bytes 1-4 because they count the report id as byte 0. In WebHID it is
`device.sendFeatureReport(0, fourBytes)`; the library sends as many bytes as the device's descriptor declares for
feature report 0 (padding with zeros), and at least 4.

### Where the sources agree and where they don't

- **Lights:** BetterBravoLights, danderio's scripts and OpenFlight give the same 28 bits in the same 4 bytes after
  report id 0, and RoystonS' notes match. OpenFlight calls BetterBravoLights "production-tested" and says it
  checked its own table against it.
- **Report length:** all three hand over report id 0 plus 4 bytes. None says what the descriptor declares, so the
  library pads to whatever the descriptor says.
- **Amber gear lights:** only RoystonS shows red and green lit together making amber, and he warns it might shorten
  the lights' life. `setGear` allows `'amber'`; the demo never uses it.
- **Handle buttons 9-12, 29, 30, 48:** the three sources describe the same buttons differently (TOGA, go-around,
  reverser, "second function"). On a real quadrant a go-around handle reports 29, 9, 10, 11, 12 in slots 1-5
  (`HANDLE_SLOT_BUTTON`), and bridging the bottom + middle contacts of slots 2, 3, 4 reports 29, 30, 48
  (`HANDLE_SECOND_CONTACT`). The library keeps neutral names (`LEVER1_A` …).
- **Axes:** see the lever table above. OpenFlight's 7-axis estimate disagrees with the other two and with the
  product page.
- **Early USB ids** `04D8:E6D5`: OpenFlight only.

### Not confirmed yet (needs the real quadrant)

- The real HID descriptor: how many buttons and axes it declares, their bit sizes, and the feature report length
  (the demo log prints them in one `descriptor:` line on Connect, and **Copy report** copies it). No public source gives it, so the mock's descriptor is made up (six
  12-bit axes in 16-bit fields, 48 one-bit buttons, a 4-byte feature report); the library does not depend on it.
- That the Gamepad API path sees the quadrant under the id `… (Vendor: 294b Product: 1901)` in Chrome.

### Sources

Reimplemented from the documented behavior below; no code was copied from any of them. Read on 2026-12-27.

- Royston Shufflebotham, **BetterBravoLights** ([GitHub](https://github.com/RoystonS/BetterBravoLights), MIT):
  `LightNames.cs` and `UsbLogic.cs` for the light bits and the 5-byte feature write (report id 0 + 4 bytes).
- Danny Del Rio, **Honeycomb-Bravo-Lua_scripts** ([GitHub](https://github.com/danderio/Honeycomb-Bravo-Lua_scripts),
  MIT): the light bits (`HoneycombBravoLEDs.lua`) and the toggle switch bits (`BravoToggles.lua`).
- EffortlessMetrics, **OpenFlight**, crate `flight-hotas-honeycomb`
  ([GitHub](https://github.com/EffortlessMetrics/OpenFlight), MIT OR Apache-2.0): README light table, USB ids
  (including the early Microchip ids), and its button list in `bravo.rs`.
- Royston Shufflebotham, **honeycomb** notes ([GitHub](https://github.com/RoystonS/honeycomb), public notes, no
  license stated; only facts were used): `bravo-controls.md` (button numbers, lever axes, held vs. momentary
  buttons) and `bravo-lights.md` (light addresses, amber gear lights).
- Sporty's Pilot Shop, **"Honeycomb Bravo Throttle Quadrant Configuration for X-Plane 11"** (public PDF sheet
  "10503", hosted by iPad Pilot News; no license stated; only facts were used): button numbers 1-48 and axes 0-5.
- Honeycomb, [Bravo Throttle Quadrant product page](https://flyhoneycomb.com/products/bravo-throttle-quadrant):
  six levers, 7 switches, 14 indicator lights, GA and commercial handles, TOGA lever, gear lights, SKU; its product
  photos for the layout in "What it looks like" (looked at, not copied).
- Retail listings for model HC003042: [Newegg](https://www.newegg.com/p/N82E16826858005) and
  [Aircraft Spruce](https://www.aircraftspruce.com/catalog/pspages/honeycombbravo.php) (box contents: 12 handles,
  6 general aviation with a TOGA / go-around button, 6 commercial with flaps, speedbrake and thrust reversers).
- X-Plained, [Hardware Review: Honeycomb Bravo Throttle Quadrant](https://www.x-plained.com/hardware-review-honeycomb-bravo-throttle-quadrant/),
  Key.Aero, [Honeycomb Aeronautical's Bravo Throttle Quadrant](https://www.key.aero/article/honeycomb-aeronauticals-bravo-throttle-quadrant),
  and MSFS Setup's [printable Bravo map](https://msfssetup.com/guides/honeycomb-bravo-printable-keybind-map/):
  where the selector, knob, AUTO PILOT button, gear lever, flaps paddle, switches and annunciator panel sit.
- Chromium, `device/gamepad` (BSD-3-Clause): the 32-button limit (`kButtonsLengthCap`) and the axis order of the
  Gamepad API.
- USB-IF, *Device Class Definition for HID 1.11* and *HID Usage Tables*: report descriptors, usage pages.
- Chrome for Developers, [Connecting to uncommon HID devices](https://developer.chrome.com/docs/capabilities/hid)
  (WebHID, feature reports, protected collections).

**White room.** Only public documentation and permissively licensed (MIT, BSD, Apache) projects were read. No GPL
or LGPL source was opened (several Bravo projects are GPL-3.0 or LGPL-2.1: XHoneycombBravo, zoal-honeycomb,
Honeycomb-Bravo-Plugin, honeycomb-xplane-linux, hcbravo; a web search summary displayed short snippets of some of
them, which were not used). Honeycomb's own software was not downloaded, run or examined. Honeycomb did not publish a
protocol manual that we could find.

## Tests

```sh
npm test                                   # = node --test test/: library against the mock quadrants, plus the demo airplane rules
node test/browser-demo.mjs URL [shotsdir]  # demo page test with Playwright: real mouse clicks and drags on the
                                           # pictures, 3D state and real pixels (SwiftShader WebGL), layout at
                                           # 1440x760 and 1280x700, no-WebGL word list; screenshots into shotsdir
```

## License

MIT, see [LICENSE](LICENSE).
