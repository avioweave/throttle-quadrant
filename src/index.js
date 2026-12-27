// AvioWeave Throttle Quadrant (avioweave-throttle-quadrant), part of the AvioWeave family of browser-based flight
// simulator peripherals: read the six levers, buttons, switches, gear and flaps levers, trim wheel and autopilot
// knob of a USB throttle quadrant (USB 294B:1901), and set its autopilot button lights, gear lights and warning
// lights, from a web page (WebHID, or the Gamepad API without lights). No dependencies, no build step.
export const VERSION = '0.2.0';
export { ThrottleQuadrants, FILTERS } from './quadrants.js';
export { ThrottleQuadrant } from './quadrant.js';
export { createMockQuadrants } from './mock.js';
export { inputLayout, decodeInputReport, readBits, featureLength, describeCollections, descriptorSummary } from './hid-report.js';
export { GAMEPAD_AXES, isQuadrantGamepad, gamepadFrame } from './gamepad.js';
export {
  VENDOR_ID, PRODUCT_ID, OLD_VENDOR_ID, OLD_PRODUCT_ID, BUTTONS, BUTTON_BY_ID, BUTTON_BY_NUMBER, AP_BUTTONS,
  HANDLE_BUTTONS, HANDLE_SLOT_BUTTON, HANDLE_CONTACTS, HANDLE_SECOND_CONTACT, GO_AROUND_BUTTONS, SELECTOR_MODES, LEVERS, SWITCHES, AXIS_NAMES, DEFAULT_LEVERS, LIGHTS, LIGHT_BY_NAME, LIGHT_BYTES, ANNUNCIATORS, GEARS,
  buildLightReport, decodeLightReport, gearLights, decodeButtons, findMovedAxis, toHex,
} from './protocol.js';
