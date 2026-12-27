// surfaces.js - moving surfaces the throttle quadrant demo needs that plane.js (copied unchanged from the
// AvioWeave Switch Panel demo) does not have: a flap behind each wing's inner trailing edge and a trim tab on the
// left elevator. Kept in its own file so plane.js can be copied again from the switch panel without merging.
//
//   const surfaces = addSurfaces(plane);         // plane = buildRetractablePlane(...)
//   surfaces.update({ flaps: 0..3 notches, trim: clicks (+ = nose up) });
//   surfaces.view -> { flapDeg, tabDeg }
//
// The wing numbers below repeat plane.js's WING table (meters, nose toward -Z, up +Y, right wing +X); if plane.js
// changes its wing, change them here too.
import * as THREE from 'three';

const DIHEDRAL = Math.tan(6 * Math.PI / 180);
const WING = { y0: 0.92, rootChord: 1.7, tipChord: 1.1, rootLE: -1.45, tipLE: -1.0, span: 5.0 };
const lerp = (a, b, t) => a + (b - a) * t;
const chord = (s) => lerp(WING.rootChord, WING.tipChord, s / WING.span);
const trailingEdge = (s) => lerp(WING.rootLE, WING.tipLE, s / WING.span) + chord(s);
const wingY = (s) => WING.y0 + s * DIHEDRAL;

export const FLAP_DEGREES = [0, 10, 20, 30];      // per notch
export const TAB_DEGREES_PER_CLICK = 2, TAB_MAX_DEGREES = 20;

// A thin tapered plate hinged along the line a -> b (its local X axis), reaching `depthA` / `depthB` back (+Z) at
// each end. The pivot group turns about that hinge line: rotation.x > 0 swings the back edge down.
function hingedPlate(parent, a, b, depthA, depthB, material, name) {
  const xAxis = b.clone().sub(a).normalize();
  const yAxis = new THREE.Vector3(0, 1, 0).sub(xAxis.clone().multiplyScalar(xAxis.y)).normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis);
  const frame = new THREE.Group(); frame.name = name + '-hinge';
  frame.position.copy(a);
  frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
  parent.add(frame);
  const pivot = new THREE.Group(); frame.add(pivot);
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(len, 0.022, 1, 1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {              // box from x 0..len, z 0..depth (tapering along the hinge)
    const x = p.getX(i) + len / 2, t = x / len, z = (p.getZ(i) + 0.5) * lerp(depthA, depthB, t);
    p.setXYZ(i, x, p.getY(i) - 0.006, z);
  }
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material); mesh.name = name; pivot.add(mesh);
  // a dark seam along the hinge, so the surface reads as a separate part
  const seam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.026, 0.02), new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.8 }));
  seam.position.set(len / 2, -0.006, 0.01); pivot.add(seam);
  return pivot;
}

export function addSurfaces(plane) {
  const group = plane.group;
  const wingMat = group.getObjectByName('wing-left')?.material || new THREE.MeshStandardMaterial({ color: 0xffffff });
  const tabMat = new THREE.MeshStandardMaterial({ color: 0xff9f1c, roughness: 0.5 });
  // flaps: behind the inner trailing edge of each wing, from beside the fuselage to about half span
  const S0 = 0.62, S1 = 2.55;
  const edge = (s, side) => new THREE.Vector3(side * s, wingY(s) + 0.004, trailingEdge(s) - 0.01);
  const flaps = [-1, 1].map((side) => {
    const [a, b, da, db] = side < 0 ? [edge(S1, -1), edge(S0, -1), 0.26 * chord(S1), 0.26 * chord(S0)] : [edge(S0, 1), edge(S1, 1), 0.26 * chord(S0), 0.26 * chord(S1)];
    return hingedPlate(group, a, b, da, db, wingMat, side < 0 ? 'flap-left' : 'flap-right');
  });
  // trim tab: on the trailing edge of the left elevator, inboard half (elevator edge per plane.js's tail loft)
  const elevatorEdge = (s) => new THREE.Vector3(-(0.06 + s), 1.36, 2.95 + s * 0.12 + lerp(0.53, 0.39, s / 1.65) + lerp(0.34, 0.26, s / 1.65) - 0.005);
  const tab = hingedPlate(group, elevatorEdge(0.95), elevatorEdge(0.3), 0.1, 0.1, tabMat, 'trim-tab');

  // anchors for labels
  const anchor = (name, v) => { const o = new THREE.Object3D(); o.name = name; o.position.copy(v); group.add(o); plane.anchors[name] = o; };
  anchor('flaps', edge((S0 + S1) / 2, -1).add(new THREE.Vector3(0, 0, 0.25)));
  anchor('trimTab', elevatorEdge(0.6).add(new THREE.Vector3(0, 0, 0.06)));

  let flapDeg = 0;
  const view = { flapDeg: 0, tabDeg: 0 };
  function update({ flaps: notches = 0, trim = 0 } = {}, dt = 0) {
    // flaps run electrically: about 10 degrees a second toward the selected notch
    const i = Math.max(0, Math.min(3, Math.round(notches)));
    const want = FLAP_DEGREES[i];
    flapDeg += Math.sign(want - flapDeg) * Math.min(Math.abs(want - flapDeg), dt > 0 ? dt * 10 : Infinity);
    for (const f of flaps) f.rotation.x = flapDeg * Math.PI / 180;
    // trim tab: opposite to the elevator it trims (nose up trim = elevator up = tab down)
    const tabDeg = Math.max(-TAB_MAX_DEGREES, Math.min(TAB_MAX_DEGREES, trim * TAB_DEGREES_PER_CLICK));
    tab.rotation.x = tabDeg * Math.PI / 180;
    view.flapDeg = flapDeg; view.tabDeg = tabDeg;
  }
  update({}, 0);
  return { update, view, flaps, tab };
}
