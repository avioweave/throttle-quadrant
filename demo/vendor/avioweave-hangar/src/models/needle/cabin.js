// cabin.js - what you see through Needle's canopy at the high level of detail: an inside lining, floor, two front
// seats and a rear bench, the instrument panel with its radio stack, a glareshield, two control wheels ("yokes"),
// and two cabin lights (PANEL = warm white flood, AVIONICS = red glow from the radio displays).
import * as THREE from 'three';
import { CABIN, bodyPoint, lerp, loft } from './shape.js';
import { panelFaceTexture, radioTexture, glowSprite } from './textures.js';

// Two small point lights that only the cabin's materials receive: added to the emitted light, so no shadows are
// needed to keep them from shining through the skin onto the wings. Plain math, no pow().
function cabinLit(m, U) {
  m.customProgramCacheKey = () => 'cabin-lit';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 cabinLightPos[2];\nuniform vec3 cabinLightColor[2];')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 fp = -vViewPosition;
        for (int i = 0; i < 2; i++) {
          vec3 l = (viewMatrix * vec4(cabinLightPos[i], 1.0)).xyz - fp;
          float d2 = dot(l, l);
          float ndl = max(dot(normal, l * inversesqrt(max(d2, 1e-6))), 0.0);
          float fall = clamp(1.0 - d2 / 4.0, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * cabinLightColor[i] * (ndl * fall * fall / (d2 + 0.1));
        }
      }`);
  };
}

/** Build the cabin. Returns { group, set({ panel, avionics, bright }) }. */
export function buildCabin(mesh, std0) {
  const group = new THREE.Group(); group.name = 'cabin';
  const cabinMats = [], std = (c, o) => { const m = std0(c, o); cabinMats.push(m); return m; };
  const U = { cabinLightPos: { value: [new THREE.Vector3(), new THREE.Vector3()] }, cabinLightColor: { value: [new THREE.Vector3(), new THREE.Vector3()] } };
  const box = (w, h, d, mat, x, y, z, parent = group, name = '') => { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, parent, name); m.position.set(x, y, z); return m; };
  // the inside lining: the body's shape a little smaller, drawn from inside only (front and back walls included)
  const lining = std(0x6a655d, { roughness: 0.85, side: THREE.BackSide });
  const rings = [];
  for (let i = 0; i <= 12; i++) { const z = lerp(CABIN.za, CABIN.zb, i / 12); rings.push(Array.from({ length: 40 }, (_, j) => bodyPoint(z, (j / 40) * Math.PI * 2, -0.02))); }
  mesh(loft(rings, { capStart: true, capEnd: true }), lining, group, 'cabin-lining');
  const floorY = 0.98;
  box(0.94, 0.02, CABIN.zb - CABIN.za - 0.05, std(0x3d3a35, { roughness: 0.95 }), 0, floorY, (CABIN.za + CABIN.zb) / 2, group, 'cabin-floor');
  // seats: light tan, so they catch the cabin lights
  const seatMat = std(0xe0cba6, { roughness: 0.5 }), trim = std(0x8a7a64, { roughness: 0.6 });
  const seat = (x, z, w, backH, name) => {
    const s = new THREE.Group(); s.name = name; s.position.set(x, 0, z); group.add(s);
    box(w, 0.13, 0.46, seatMat, 0, floorY + 0.26, 0, s);
    box(w * 0.8, 0.2, 0.3, trim, 0, floorY + 0.1, 0, s);
    const back = new THREE.Group(); back.position.set(0, floorY + 0.3, 0.24); back.rotation.x = 0.2; s.add(back);   // leans back
    box(w, backH, 0.1, seatMat, 0, backH / 2, 0, back);
    if (backH > 0.45) box(w * 0.62, 0.15, 0.09, seatMat, 0, backH + 0.09, 0, back);   // headrest
    return s;
  };
  seat(-0.25, -1.08, 0.38, 0.5, 'seat-left'); seat(0.25, -1.08, 0.38, 0.5, 'seat-right');
  seat(0, -0.28, 0.86, 0.36, 'rear-bench');
  // instrument panel (faces back toward the seats), radio stack in its middle, glareshield on top
  const [faceTex, faceGlow] = panelFaceTexture(), [radioTex, radioGlow] = radioTexture();
  const PZ = -1.93, panelMat = std(0xffffff, { map: faceTex, emissiveMap: faceGlow, emissive: 0x000000, roughness: 0.7 });
  box(0.84, 0.3, 0.06, std(0x2b2f35, { roughness: 0.75 }), 0, 1.43, PZ - 0.03, group, 'instrument-panel');
  const face = mesh(new THREE.PlaneGeometry(0.84, 0.3), panelMat, group, 'panel-face'); face.position.set(0, 1.43, PZ + 0.002);
  const radioMat = std(0xffffff, { map: radioTex, emissiveMap: radioGlow, emissive: 0x000000, roughness: 0.6 });
  const radio = mesh(new THREE.PlaneGeometry(0.18, 0.24), radioMat, group, 'radio-stack'); radio.position.set(0.06, 1.42, PZ + 0.006);
  box(0.8, 0.04, 0.24, std(0x1d2024, { roughness: 0.9 }), 0, 1.6, PZ + 0.07, group, 'glareshield');
  // a red strip under the glareshield's back edge: the radio stack's glow seen from outside
  const lipMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  box(0.5, 0.012, 0.012, lipMat, 0.06, 1.575, PZ + 0.19, group, 'glareshield-lip');
  // control wheels ("yokes")
  const yokeMat = std(0x1f2226, { roughness: 0.6 });
  for (const x of [-0.25, 0.25]) {
    const shaft = new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8); shaft.rotateX(Math.PI / 2);
    const m = mesh(shaft, yokeMat, group); m.position.set(x, 1.4, PZ + 0.12);
    box(0.22, 0.035, 0.03, yokeMat, x, 1.4, PZ + 0.25);
    for (const sx of [-1, 1]) box(0.03, 0.09, 0.03, yokeMat, x + sx * 0.1, 1.43, PZ + 0.25);
  }
  const LP = [new THREE.Vector3(0, 1.58, -1.6), new THREE.Vector3(0.06, 1.4, -1.6)];   // panel flood, radio stack
  for (const m of cabinMats) cabinLit(m, U);
  const panelGlow = glowSprite(0xffc27a, 0.8), radioGlow2 = glowSprite(0xff2a14, 0.9);
  panelGlow.position.set(0, 1.6, -1.72); radioGlow2.position.set(0.06, 1.52, -1.74);
  panelGlow.material.opacity = 0.5; radioGlow2.material.opacity = 0.75;
  group.add(panelGlow, radioGlow2);
  const warm = new THREE.Color(0xffc27a), red = new THREE.Color(0xff2a14);
  function set({ panel, avionics, bright = 1 }) {
    group.updateWorldMatrix(true, false);
    LP.forEach((p, i) => group.localToWorld(U.cabinLightPos.value[i].copy(p)));
    U.cabinLightColor.value[0].set(warm.r, warm.g, warm.b).multiplyScalar(panel ? 1.3 * bright : 0);
    U.cabinLightColor.value[1].set(red.r, red.g, red.b).multiplyScalar(avionics ? 2.2 * bright : 0);
    panelMat.emissive.setHex(panel ? 0xffb35c : 0x000000); panelMat.emissiveIntensity = 1.4;
    radioMat.emissive.setHex(avionics ? 0xff3020 : 0x000000); radioMat.emissiveIntensity = 1.6;
    lipMat.color.setHex(avionics ? 0xff3a22 : panel ? 0x5a4020 : 0x000000);
    panelGlow.visible = !!panel; radioGlow2.visible = !!avionics;
  }
  return { group, set, uniforms: U };
}
