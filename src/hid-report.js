// hid-report.js - read the quadrant's raw USB input reports by following the device's own HID report descriptor.
//
// Why: no public, permissively licensed source documents the Bravo's exact input report bytes (OpenFlight calls
// its layout "estimated"). But every HID device describes its own reports, and WebHID hands that description to
// the page as `device.collections`. So instead of hard-coding byte positions we walk the description: "48 one-bit
// buttons starting at button 1", "a 12-bit X axis from 0 to 4095", and so on. That is the standard USB HID
// format (USB-IF "Device Class Definition for HID" and "HID Usage Tables"), nothing Bravo-specific.
// Pure functions: no browser needed, tested with made-up descriptors in test/.
import { AXIS_NAMES } from './protocol.js';

const BUTTON_PAGE = 0x09;
const DESKTOP_PAGE = 0x01;
const page = (u) => u >>> 16;            // WebHID usages are "extended": usage page in the top 16 bits
const id = (u) => u & 0xffff;

/** All input report items of a device, by report id, in descriptor order (collections can nest). */
function itemsByReport(collections, out = new Map()) {
  for (const c of collections || []) {
    for (const r of c.inputReports || []) {
      const list = out.get(r.reportId || 0) || [];
      list.push(...(r.items || []));
      out.set(r.reportId || 0, list);
    }
    itemsByReport(c.children, out);
  }
  return out;
}

/**
 * Turn WebHID's `collections` into a simple map: reportId -> { bits, fields: [...] }.
 * Each field: { kind: 'button', number, offset, size }  or  { kind: 'axis', name, offset, size, min, max }
 *          or { kind: 'buttonArray', offset, size, count, first, min } (rare "array" style buttons)
 * Offsets are in bits, counted from the first byte after the report id (WebHID strips the id).
 */
export function inputLayout(collections) {
  const layout = new Map();
  for (const [reportId, items] of itemsByReport(collections)) {
    const fields = [];
    let offset = 0;
    for (const it of items) {
      const size = it.reportSize || 0, count = it.reportCount || 0;
      const usageAt = (i) => {
        if (it.isRange) return (it.usageMinimum || 0) + i;
        const u = it.usages || [];
        return u.length ? u[Math.min(i, u.length - 1)] : 0;
      };
      if (!it.isConstant && it.isArray && page(it.isRange ? it.usageMinimum : usageAt(0)) === BUTTON_PAGE) {
        fields.push({ kind: 'buttonArray', offset, size, count, first: id(it.usageMinimum || usageAt(0)), min: it.logicalMinimum || 0 });
      } else if (!it.isConstant) {
        for (let i = 0; i < count; i++) {
          const u = usageAt(i), at = offset + i * size;
          if (page(u) === BUTTON_PAGE && id(u) > 0) fields.push({ kind: 'button', number: id(u), offset: at, size });
          if (page(u) === DESKTOP_PAGE && id(u) >= 0x30 && id(u) <= 0x38) {
            fields.push({ kind: 'axis', name: AXIS_NAMES[id(u) - 0x30], offset: at, size, min: it.logicalMinimum ?? 0, max: it.logicalMaximum ?? ((1 << size) - 1) });
          }
        }
      }
      offset += size * count;
    }
    layout.set(reportId, { bits: offset, fields });
  }
  return layout;
}

/** Read `size` bits starting at bit `offset` (HID packs fields least significant bit first). */
export function readBits(bytes, offset, size) {
  let v = 0;
  for (let i = 0; i < size; i++) {
    const bit = offset + i;
    if ((bytes[bit >> 3] >> (bit & 7)) & 1) v += 2 ** i;
  }
  return v;
}

/**
 * Decode one input report with a layout from inputLayout().
 * Returns { buttons: Set of pressed button numbers, axes: { X: 0..1, ... } } or null for a report id we don't know.
 */
export function decodeInputReport(layout, reportId, bytes) {
  const r = layout.get(reportId || 0);
  if (!r) return null;
  const buttons = new Set(), axes = {};
  for (const f of r.fields) {
    if (f.offset + (f.size * (f.count || 1)) > bytes.length * 8) continue;     // short report: skip what is missing
    if (f.kind === 'button') { if (readBits(bytes, f.offset, f.size)) buttons.add(f.number); }
    else if (f.kind === 'buttonArray') {
      for (let i = 0; i < f.count; i++) {
        const v = readBits(bytes, f.offset + i * f.size, f.size);
        if (v >= f.min && v !== 0) buttons.add(f.first + (v - f.min));
      }
    } else {
      let v = readBits(bytes, f.offset, f.size);
      if (f.min < 0 && v >= 2 ** (f.size - 1)) v -= 2 ** f.size;            // signed field
      axes[f.name] = f.max > f.min ? Math.min(1, Math.max(0, (v - f.min) / (f.max - f.min))) : 0;
    }
  }
  return { buttons, axes };
}

/**
 * What the device's own description declares, for testers: { buttons, axes: [{ name, bits }], inputReports:
 * [{ id, bytes }], featureReports: [{ id, bytes }] }. Pure: reads WebHID's `collections` only (no device I/O).
 * Byte counts are without the report id byte (WebHID hands it over separately).
 */
export function describeCollections(collections) {
  const layout = inputLayout(collections), buttons = new Set(), axes = [];
  for (const r of layout.values()) {
    for (const f of r.fields) {
      if (f.kind === 'button') buttons.add(f.number);
      if (f.kind === 'buttonArray') for (let i = 0; i < f.count; i++) buttons.add(`array${f.offset}:${i}`);
      if (f.kind === 'axis') axes.push({ name: f.name, bits: f.size });
    }
  }
  const features = new Map();
  const walk = (list) => {
    for (const c of list || []) {
      for (const r of c.featureReports || []) {
        const id = r.reportId || 0;
        features.set(id, (features.get(id) || 0) + (r.items || []).reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0));
      }
      walk(c.children);
    }
  };
  walk(collections);
  return {
    buttons: buttons.size, axes,
    inputReports: [...layout].map(([id, r]) => ({ id, bytes: Math.ceil(r.bits / 8) })),
    featureReports: [...features].map(([id, bits]) => ({ id, bytes: Math.ceil(bits / 8) })),
  };
}

/** One plain line from describeCollections(): "descriptor: 48 buttons, 6 axes (X Y Z Rx Ry Rz, 16 bits each), ...". */
export function descriptorSummary(d) {
  if (!d.inputReports.length && !d.featureReports.length) return 'descriptor: none described by the browser';
  const sizes = [...new Set(d.axes.map((a) => a.bits))];
  const axes = d.axes.length
    ? `${d.axes.length} axes (${d.axes.map((a) => a.name).join(' ')}, ${sizes.length === 1 ? `${sizes[0]} bits each` : d.axes.map((a) => `${a.name} ${a.bits}`).join(' / ') + ' bits'})`
    : '0 axes';
  const inputs = d.inputReports.map((r) => `input report id ${r.id}, ${r.bytes} bytes`).join('; ') || 'no input report';
  const lights = d.featureReports.map((r) => `feature (light) report id ${r.id}, ${r.bytes} bytes`).join('; ') || 'no feature (light) report';
  return `descriptor: ${d.buttons} buttons, ${axes}, ${inputs}, ${lights}`;
}

/** Bytes of the feature report with this id, from the descriptor (null if the browser does not say). */
export function featureLength(collections, reportId = 0) {
  let bits = 0, found = false;
  const walk = (list) => {
    for (const c of list || []) {
      for (const r of c.featureReports || []) {
        if ((r.reportId || 0) !== reportId) continue;
        found = true;
        for (const it of r.items || []) bits += (it.reportSize || 0) * (it.reportCount || 0);
      }
      walk(c.children);
    }
  };
  walk(collections);
  return found && bits ? Math.ceil(bits / 8) : null;
}
