# Audit: live demo, hardware mapping, sim/controls wiring (Jan 2027)

Scope: verified the live Pages demo in a real headless browser with mocked WebHID (no real
quadrant available to this session), checked the documented axis/button mapping against the
README's hardware facts (confirmed across two real-hardware sessions logged in the skill), checked
whether `avioweave/controls` and `avioweave/sim` actually consume this library, and ran both test
suites. No real bugs found; this file records the verification and the genuinely open hardware
questions that still need Lewis.

## Verified

- **Unit tests**: `node --test test/` — 22 tests, 21 pass, 1 skipped (environment-gated), 0 fail.
- **Live Pages demo** (`https://avioweave.github.io/throttle-quadrant/?mock=1`): loads clean, zero
  console errors/unhandled rejections. Pretend quadrant connects, handle buttons (L1/L2 #29, L2
  #9, L3 #10/#30, L4 #11/#48, L5 #12 GA) match the README's confirmed slot/contact table, switches/
  gear/selector/levers drive the plane and the picture follows.
- **Full browser-demo suite against the live site**: `test/browser-demo.mjs` — 79/79 passed
  (Teach/Default for the go-around handle, Light test toggling every light incl. gear
  green-not-red, two-quadrant isolation, real-picture takeover/release on hardware movement,
  Gamepad fallback with no lights/switches, layout at 1440x760/1280x700 both live and `?mock=1`,
  `?flat=1` word list, phone width, "no page errors").
- **Axis/button mapping vs README**: matches the two real-hardware sessions already logged —
  lights feature report id 0 + 4 bytes (byte0 HDG/NAV/APR/REV/ALT/VS/IAS/AUTOPILOT, byte1 gear
  lights + MASTER WARNING/ENGINE FIRE, byte2/byte3 per the README); buttons 1-48 incl. the
  confirmed handle-slot table (HANDLE_SLOT_BUTTON, HANDLE_CONTACTS) and third-contact bridging
  (#29/#30/#48 on slots 2-4); default lever axis table (forward = 100%) confirmed correct.
- **Wired into the org**: `avioweave/controls` has a real `quadrantAdapter` in
  `src/devices/families.js` exposing `axis:lever-1..6`, named buttons, `switch:1..7`,
  `select:gear`/`select:selector`, `encoder:knob`/`encoder:trim` — not vendored-but-unused.
  Consumed end-to-end by `avioweave/sim`'s `web/js/controls-bridge.js` (live and tested against
  `avioweave.github.io/sim/`, see that repo's own AUDIT.md).

## Needs Lewis (not guessed)

- **Third contact on handle slots 2-4 is still unconfirmed** (README already flags it as probably
  reverser triggers, per RoystonS's notes, but never confirmed on his unit) — re-stating so it
  isn't lost, not a new finding.
- **Buttons 30/48 have never actually been seen** despite being in the protocol table (library
  only has them from permissive third-party sources, not his hardware) — if he ever fits a
  commercial thrust handle with a working 3rd contact in those slots, the README's "never seen"
  note should be updated from whatever he reports, not assumed.
- **Knob DEC/INC direction display and the "extra" printed zone meaning elsewhere in the family
  (shared with the HOTAS throttle's printed scale) are by-eye, unit-specific readings** — flagging
  so a future pass treats them as provisional, not spec.

No code changes were made in this pass — the library, demo, and its upstream consumers are all
working as documented.
