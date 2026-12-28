// lights.js - Needle's light fixtures as shapes, so the lights read like real aircraft lights instead of balls:
//   nav     a clear teardrop fairing on the wingtip with a colored lamp inside (red left, green right)
//   strobe  a small clear lens unit on a dark base, aft on the wingtip
//   tail    a small clear lens on the rudder's trailing edge
//   beacon  a low red dome on a dark base (fin top)
//   landing / taxi  recessed in the wing's leading edge: a reflector and lamp behind a clear cover
// Each builder returns { cover, lamp, base, reflector } geometries (any may be null) around the origin; detailed.js
// makes meshes of them, low.js bakes them into its vertex-colored mesh. Units are meters; forward is -Z.
import * as THREE from 'three';

/** seg = roundness (segments around); side = -1 left, 1 right (nav lights face outboard). */
export function fixture(kind, { seg = 12, side = 1, coarse = false } = {}) {
  const S = Math.max(4, seg | 0), rows = coarse ? 3 : 10, out = { cover: null, lamp: null, base: null, reflector: null, lampAt: new THREE.Vector3() };
  switch (kind) {
    case 'nav': {
      // a teardrop: blunt at the front, tapering back, flattened a little, its inner half buried in the wingtip
      const L = 0.17, R = 0.036, pts = [];
      for (let i = 0; i <= rows; i++) { const t = i / rows; pts.push(new THREE.Vector2(Math.max(0.0005, R * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.0001)), 0.55) * (1 - 0.55 * t)), t * L)); }
      const g = new THREE.LatheGeometry(pts, S); g.rotateX(Math.PI / 2); g.scale(0.85, 0.75, 1); g.translate(side * 0.012, 0, -0.03);
      out.cover = g;
      out.lampAt.set(side * 0.016, 0, 0.01);
      out.lamp = coarse ? new THREE.OctahedronGeometry(0.012) : new THREE.SphereGeometry(0.012, Math.max(4, S / 2 | 0), 4); out.lamp.translate(out.lampAt.x, 0, out.lampAt.z);
      break;
    }
    case 'strobe': {
      const g = coarse ? new THREE.BoxGeometry(0.024, 0.024, 0.06) : new THREE.CapsuleGeometry(0.014, 0.035, 3, Math.max(4, S / 2 | 0));
      if (coarse) g.rotateX(-Math.PI / 2); g.rotateX(Math.PI / 2); g.translate(side * 0.012, 0.004, 0);
      out.cover = g;
      out.base = new THREE.BoxGeometry(0.02, 0.012, 0.07); out.base.translate(side * 0.004, -0.008, 0);
      out.lampAt.set(side * 0.012, 0.004, 0);
      out.lamp = new THREE.SphereGeometry(0.007, 4, 3); out.lamp.translate(out.lampAt.x, out.lampAt.y, 0);
      break;
    }
    case 'tail': {
      const g = new THREE.CylinderGeometry(0.016, 0.019, 0.04, Math.max(4, S / 2 | 0)); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.012);
      out.cover = g;
      out.lampAt.set(0, 0, 0.014);
      out.lamp = new THREE.SphereGeometry(0.008, 4, 3); out.lamp.translate(0, 0, 0.014);
      break;
    }
    case 'beacon': {
      out.base = new THREE.CylinderGeometry(0.062, 0.066, 0.014, S); out.base.translate(0, 0.007, 0);
      // the low red dome is the lamp itself: it glows when lit
      const d = new THREE.SphereGeometry(0.052, S, coarse ? 1 : Math.max(3, S / 3 | 0), 0, Math.PI * 2, 0, Math.PI / 2); d.scale(1, 0.62, 1); d.translate(0, 0.014, 0);
      out.lamp = d; out.lampAt.set(0, 0.03, 0);
      break;
    }
    default: {   // landing, taxi: recessed in the leading edge behind a clear, swept cover
      const c = new THREE.SphereGeometry(1, S, coarse ? 1 : Math.max(3, S / 2 | 0), 0, Math.PI * 2, 0, Math.PI / 2);
      c.rotateX(-Math.PI / 2); c.scale(0.085, 0.04, 0.012);   // a shallow clear cover, nearly flush with the skin
      out.cover = c;
      out.reflector = new THREE.CircleGeometry(0.04, S); out.reflector.rotateY(Math.PI); out.reflector.translate(0, 0, 0.016);
      out.lampAt.set(0, 0, 0.004);
      out.lamp = new THREE.SphereGeometry(0.013, Math.max(4, S / 2 | 0), 4); out.lamp.translate(0, 0, 0.004);
      break;
    }
  }
  return out;
}
