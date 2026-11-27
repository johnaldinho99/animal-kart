// Models built from smooth primitives: the hybrid animals, vehicles, items, item boxes
// and the obstacles on the road. Every model faces +z with y up.

import * as THREE from 'three';
import { mat, glow, geo, pawTexture, crateTexture, carvedStoneTexture, totemTexture } from './materials.js';

// ---- building blocks ---------------------------------------------------------

function mesh(g, m, p, s, r) {
  const o = new THREE.Mesh(g, m);
  if (p) o.position.set(p[0], p[1], p[2]);
  if (s != null) {
    if (typeof s === 'number') o.scale.setScalar(s);
    else o.scale.set(s[0], s[1], s[2]);
  }
  if (r) o.rotation.set(r[0], r[1], r[2]);
  o.castShadow = true;
  return o;
}
const ball = (m, p, s, r) => mesh(geo.sphere(), m, p, s, r);
const orb = (m, p, s, r) => mesh(geo.sphere(2), m, p, s, r);
const rod = (m, p, s, r) => mesh(geo.cyl(), m, p, s, r);
const spike = (m, p, s, r) => mesh(geo.cone(), m, p, s, r);

/** A box with rounded edges, built at its real size so the rounding is not stretched. */
function block(m, p, s, r, round = 0.45) {
  const [w, h, d] = typeof s === 'number' ? [s, s, s] : s;
  const o = new THREE.Mesh(geo.rbox(w, h, d, Math.min(w, h, d) * round), m);
  if (p) o.position.set(p[0], p[1], p[2]);
  if (r) o.rotation.set(r[0], r[1], r[2]);
  o.castShadow = true;
  return o;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A cylinder from point a to point b. */
function limb(m, a, b, radius, radiusB = radius) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  const g = radiusB === radius ? geo.cyl(14) : geo.tapered(radiusB / radius, 14);
  const o = new THREE.Mesh(g, m);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  o.scale.set(radius, len, radius);
  o.quaternion.setFromUnitVectors(UP, dir.normalize());
  o.castShadow = true;
  return o;
}

function group(...children) {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

/** Marks a part as animated so mergeStatic leaves it alone. */
function live(o) {
  o.userData.live = true;
  return o;
}

/**
 * Merges all non-animated meshes under `root` into one mesh per material
 * (a kart goes from ~70 draw calls to ~25).
 */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o === root) return;
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.live) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const [material, geos] of buckets) {
    let count = 0;
    for (const g of geos) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    let off = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, off * 3);
      nor.set(g.attributes.normal.array, off * 3);
      off += g.attributes.position.count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const m = new THREE.Mesh(merged, material);
    m.castShadow = true;
    root.add(m);
  }
}

/** Merges the meshes inside each animated part, so a wing or an ear is one draw call. */
function mergeLiveParts(root) {
  const lives = [];
  root.traverse((o) => {
    if (o !== root && o.userData.live && !o.isMesh) lives.push(o);
  });
  for (const o of lives) mergeStatic(o);
}

function eyes(parent, { x, y, z, size, iris = null, pupil = '#151515', spread = 0 }) {
  const list = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(sx * x, y, z);
    e.rotation.y = sx * spread;
    e.add(ball(mat('#ffffff', { roughness: 0.25 }), [0, 0, 0], size));
    if (iris) e.add(mesh(geo.lowSphere(), mat(iris, { roughness: 0.25 }), [0, 0, size * 0.55], [size * 0.7, size * 0.7, size * 0.5]));
    e.add(mesh(geo.lowSphere(), mat(pupil, { roughness: 0.15 }), [0, 0, size * (iris ? 0.78 : 0.62)], size * (iris ? 0.4 : 0.55)));
    e.add(mesh(geo.lowSphere(), glow('#ffffff'), [size * 0.22, size * 0.28, size * 0.98], size * 0.15));
    parent.add(e);
    list.push(e);
  }
  return list;
}

/** Arms from the shoulders to the steering wheel. */
function arms(parent, m, radius = 0.1, shoulderY = 0.82) {
  for (const sx of [-1, 1]) {
    parent.add(limb(m, [sx * 0.4, shoulderY, 0.08], [sx * 0.21, 0.55, 0.62], radius, radius * 0.85));
    parent.add(orb(m, [sx * 0.2, 0.55, 0.64], radius * 1.25));
  }
}

// ---- the hybrid animals --------------------------------------------------------

const CHARACTER_BUILDERS = {
  krokofant(c, g) {
    const skin = mat(c.color);
    const dark = mat('#3d7b36');
    const belly = mat('#d3e6a6');
    const pink = mat(c.accent);
    const ivory = mat('#f6f0dc');
    g.add(ball(skin, [0, 0.52, -0.05], [0.64, 0.58, 0.62]));
    g.add(ball(belly, [0, 0.48, 0.28], [0.44, 0.42, 0.32]));
    for (let i = 0; i < 4; i++) g.add(spike(dark, [0, 0.98 - i * 0.14, -0.28 - i * 0.16], [0.1, 0.24, 0.1], [-0.5 - i * 0.25, 0, 0]));
    const tail = live(group(
      spike(skin, [0, 0, -0.55], [0.26, 1.1, 0.2], [-Math.PI / 2, 0, 0]),
      spike(dark, [0, 0.2, -0.35], [0.07, 0.2, 0.07], [-0.3, 0, 0]),
      spike(dark, [0, 0.15, -0.65], [0.06, 0.16, 0.06], [-0.3, 0, 0]),
    ));
    tail.position.set(0, 0.35, -0.55);
    tail.rotation.x = 0.35;
    g.add(tail);
    g.add(ball(skin, [0, 1.3, 0.04], 0.47));
    const ears = [];
    for (const sx of [-1, 1]) {
      const ear = live(group(
        rod(skin, [0, 0, 0], [0.46, 0.06, 0.4], [0, 0, Math.PI / 2]),
        rod(pink, [sx * 0.035, 0, 0.02], [0.34, 0.05, 0.3], [0, 0, Math.PI / 2]),
      ));
      ear.position.set(sx * 0.44, 1.3, -0.08);
      ear.rotation.y = sx * -0.45;
      g.add(ear);
      ears.push(ear);
    }
    g.add(limb(skin, [0, 1.2, 0.42], [0, 1.0, 0.66], 0.13, 0.1));
    g.add(limb(skin, [0, 1.0, 0.66], [0, 0.8, 0.74], 0.1, 0.08));
    g.add(limb(skin, [0, 0.8, 0.74], [0, 0.84, 0.88], 0.08, 0.07));
    g.add(spike(ivory, [-0.16, 1.07, 0.5], [0.05, 0.28, 0.05], [1.9, 0, 0.3]));
    g.add(spike(ivory, [0.16, 1.07, 0.5], [0.05, 0.28, 0.05], [1.9, 0, -0.3]));
    eyes(g, { x: 0.19, y: 1.46, z: 0.36, size: 0.1 });
    arms(g, skin, 0.12);
    return (t) => {
      for (const [i, e] of ears.entries()) e.rotation.y = (i ? 1 : -1) * (-0.45 + Math.sin(t * 3 + i) * 0.18);
      tail.rotation.y = Math.sin(t * 2.2) * 0.3;
    };
  },

  bjornfjaril(c, g) {
    const fur = mat(c.color);
    const tan = mat('#d7a86e');
    const black = mat('#1d1512');
    g.add(ball(fur, [0, 0.52, -0.05], [0.62, 0.6, 0.6]));
    g.add(ball(tan, [0, 0.5, 0.3], [0.42, 0.44, 0.28]));
    g.add(ball(fur, [0, 1.3, 0.02], 0.46));
    for (const sx of [-1, 1]) {
      g.add(ball(fur, [sx * 0.32, 1.68, -0.02], 0.15));
      g.add(ball(tan, [sx * 0.32, 1.68, 0.06], [0.09, 0.09, 0.05]));
    }
    g.add(ball(tan, [0, 1.18, 0.4], [0.22, 0.17, 0.18]));
    g.add(ball(black, [0, 1.25, 0.56], [0.08, 0.06, 0.06]));
    eyes(g, { x: 0.17, y: 1.4, z: 0.38, size: 0.08 });
    for (const sx of [-1, 1]) {
      g.add(limb(black, [sx * 0.12, 1.7, 0.08], [sx * 0.3, 2.15, 0.25], 0.025));
      g.add(ball(mat(c.accent), [sx * 0.3, 2.17, 0.26], 0.07));
    }
    const wingMatA = mat(c.accent, { doubleSide: true, roughness: 0.4, emissive: '#3a1460' });
    const wingMatB = mat('#ff8fd0', { doubleSide: true, roughness: 0.4, emissive: '#4a1033' });
    const spot = mat('#ffe066', { doubleSide: true });
    const wings = [];
    for (const sx of [-1, 1]) {
      const w = live(new THREE.Group());
      w.position.set(sx * 0.15, 0.85, -0.5);
      w.add(ball(wingMatA, [sx * 0.55, 0.35, 0], [0.6, 0.48, 0.04], [0, 0, sx * 0.35]));
      w.add(ball(wingMatB, [sx * 0.45, -0.25, 0.02], [0.4, 0.32, 0.04], [0, 0, sx * -0.4]));
      w.add(ball(spot, [sx * 0.7, 0.45, 0.04], [0.14, 0.14, 0.03]));
      w.add(ball(spot, [sx * 0.5, -0.27, 0.05], [0.09, 0.09, 0.03]));
      g.add(w);
      wings.push(w);
    }
    arms(g, fur, 0.13);
    return (t, k) => {
      const speed = k ? Math.min(1, Math.abs(k.speed) / 30) : 0.4;
      const flap = Math.sin(t * (4 + speed * 10)) * (0.25 + speed * 0.35);
      wings[0].rotation.y = 0.5 + flap;
      wings[1].rotation.y = -0.5 - flap;
    };
  },

  lamaval(c, g) {
    const blue = mat(c.color);
    const belly = mat('#dcecff');
    const wool = mat(c.accent);
    const dark = mat('#5a4636');
    g.add(ball(blue, [0, 0.55, -0.2], [0.68, 0.58, 0.82]));
    g.add(ball(belly, [0, 0.38, 0.05], [0.52, 0.34, 0.6]));
    for (let i = 0; i < 4; i++) g.add(block(mat('#a9c8f2'), [0, 0.22 + i * 0.03, 0.1 + i * 0.12], [0.5, 0.025, 0.5]));
    const fluke = live(group(
      ball(blue, [0.32, 0, 0], [0.38, 0.06, 0.2], [0, 0.4, 0]),
      ball(blue, [-0.32, 0, 0], [0.38, 0.06, 0.2], [0, -0.4, 0]),
    ));
    fluke.position.set(0, 0.75, -1.15);
    g.add(fluke);
    g.add(rod(blue, [0, 1.15, -0.35], [0.06, 0.12, 0.06]));
    g.add(limb(wool, [0, 0.8, 0.18], [0, 1.6, 0.26], 0.2, 0.16));
    for (let i = 0; i < 4; i++) g.add(ball(wool, [0, 0.95 + i * 0.18, 0.24], [0.23 - i * 0.015, 0.12, 0.2]));
    const head = live(new THREE.Group());
    head.position.set(0, 1.78, 0.32);
    head.add(ball(wool, [0, 0, 0], [0.26, 0.24, 0.32]));
    head.add(ball(mat('#efe0c4'), [0, -0.06, 0.26], [0.16, 0.13, 0.16]));
    head.add(ball(dark, [0, -0.02, 0.4], [0.05, 0.03, 0.03]));
    for (const sx of [-1, 1]) head.add(spike(wool, [sx * 0.14, 0.3, -0.05], [0.06, 0.3, 0.05], [-0.2, 0, sx * -0.25]));
    head.add(ball(wool, [0, 0.22, 0.05], [0.14, 0.1, 0.14]));
    eyes(head, { x: 0.13, y: 0.06, z: 0.2, size: 0.07, spread: 0.25 });
    g.add(head);
    arms(g, blue, 0.11, 0.72);
    return (t) => {
      fluke.rotation.x = Math.sin(t * 3) * 0.25;
      head.rotation.z = Math.sin(t * 1.7) * 0.08;
    };
  },

  pingvinhaj(c, g) {
    const navy = mat(c.color);
    const white = mat('#f4f6fa');
    const orange = mat(c.accent);
    const fin = mat('#6f8fb6');
    g.add(ball(navy, [0, 0.62, -0.05], [0.56, 0.68, 0.54]));
    g.add(ball(white, [0, 0.58, 0.2], [0.42, 0.55, 0.36]));
    g.add(ball(navy, [0, 1.38, 0.0], 0.42));
    g.add(ball(white, [0, 1.3, 0.24], [0.3, 0.26, 0.22]));
    g.add(spike(orange, [0, 1.3, 0.5], [0.09, 0.25, 0.07], [Math.PI / 2, 0, 0]));
    g.add(block(mat('#20141a'), [0, 1.15, 0.38], [0.3, 0.06, 0.06]));
    for (let i = -2; i <= 2; i++) g.add(spike(white, [i * 0.055, 1.13, 0.415], [0.022, 0.06, 0.02], [Math.PI, 0, 0]));
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) g.add(block(mat('#1b2538'), [sx * 0.39, 1.3 - i * 0.07, 0.05], [0.02, 0.03, 0.12]));
    const dorsal = live(spike(fin, [0, 1.95, -0.12], [0.09, 0.55, 0.28], [-0.35, 0, 0]));
    g.add(dorsal);
    g.add(spike(fin, [0, 0.4, -0.75], [0.06, 0.45, 0.3], [-1.9, 0, 0]));
    eyes(g, { x: 0.16, y: 1.48, z: 0.33, size: 0.085 });
    for (const sx of [-1, 1]) g.add(ball(orange, [sx * 0.2, 0.1, 0.42], [0.13, 0.05, 0.2]));
    for (const sx of [-1, 1]) {
      g.add(limb(navy, [sx * 0.42, 0.85, 0.04], [sx * 0.23, 0.56, 0.6], 0.1, 0.06));
      g.add(ball(navy, [sx * 0.21, 0.55, 0.63], [0.08, 0.05, 0.12]));
    }
    return (t) => {
      dorsal.rotation.z = Math.sin(t * 2.5) * 0.12;
    };
  },

  kamelont(c, g) {
    const skin = new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.55 });
    const belly = new THREE.MeshStandardMaterial({ color: '#c8f2e4', roughness: 0.6 });
    const hump = mat(c.accent);
    g.add(ball(skin, [0, 0.55, -0.05], [0.58, 0.55, 0.62]));
    g.add(ball(belly, [0, 0.5, 0.26], [0.4, 0.4, 0.3]));
    g.add(ball(hump, [0, 1.02, -0.22], [0.3, 0.28, 0.28]));
    g.add(ball(hump, [0, 0.92, -0.58], [0.26, 0.24, 0.24]));
    const tail = live(mesh(geo.torus(0.28, Math.PI * 1.6), skin, [0, 0.35, -0.85], [0.3, 0.3, 0.3], [0, Math.PI / 2, 0]));
    g.add(tail);
    g.add(ball(skin, [0, 1.32, 0.06], [0.4, 0.38, 0.46]));
    g.add(spike(skin, [0, 1.65, -0.15], [0.22, 0.4, 0.2], [-0.6, 0, 0]));
    g.add(block(mat('#1f3d36'), [0, 1.18, 0.47], [0.36, 0.04, 0.06]));
    const turretEyes = [];
    for (const sx of [-1, 1]) {
      const e = live(new THREE.Group());
      e.position.set(sx * 0.3, 1.42, 0.2);
      e.add(ball(skin, [0, 0, 0], [0.16, 0.16, 0.16]));
      e.add(orb(mat('#f7f7f2', { smooth: true }), [0, 0, 0.1], 0.1));
      e.add(orb(mat('#111', { smooth: true }), [0, 0, 0.18], 0.05));
      g.add(e);
      turretEyes.push(e);
    }
    arms(g, skin, 0.1);
    const color = new THREE.Color();
    const base = new THREE.Color(c.color);
    const hsl = {};
    base.getHSL(hsl);
    return (t) => {
      color.setHSL((hsl.h + Math.sin(t * 0.35) * 0.18 + 1) % 1, hsl.s, hsl.l);
      skin.color.copy(color);
      belly.color.copy(color).lerp(new THREE.Color('#ffffff'), 0.6);
      turretEyes[0].rotation.set(Math.sin(t * 1.3) * 0.5, Math.sin(t * 0.9) * 0.7, 0);
      turretEyes[1].rotation.set(Math.cos(t * 1.1) * 0.5, Math.sin(t * 1.4 + 2) * 0.7, 0);
      tail.rotation.z = Math.sin(t * 2) * 0.2;
    };
  },

  ugglekatt(c, g) {
    const fur = mat(c.color);
    const cream = mat('#fbe3bd');
    const brown = mat('#8a5428');
    const beak = mat('#f6c044');
    g.add(ball(fur, [0, 0.52, -0.05], [0.5, 0.55, 0.5]));
    g.add(ball(cream, [0, 0.5, 0.2], [0.36, 0.42, 0.3]));
    for (let i = 0; i < 3; i++) g.add(block(mat('#d9822b'), [0, 0.75 - i * 0.18, -0.48], [0.5, 0.05, 0.12]));
    g.add(ball(fur, [0, 1.25, 0.02], [0.47, 0.42, 0.42]));
    g.add(ball(cream, [0, 1.2, 0.27], [0.34, 0.26, 0.2]));
    for (const sx of [-1, 1]) {
      g.add(spike(fur, [sx * 0.27, 1.65, -0.02], [0.13, 0.3, 0.1], [0, 0, sx * -0.3]));
      g.add(spike(mat('#ffb3c0'), [sx * 0.265, 1.63, 0.03], [0.07, 0.2, 0.04], [0, 0, sx * -0.3]));
      g.add(spike(brown, [sx * 0.34, 1.85, -0.04], [0.04, 0.18, 0.04], [0, 0, sx * -0.6]));
    }
    for (const sx of [-1, 1]) g.add(orb(mat('#7a4a22', { smooth: true }), [sx * 0.17, 1.3, 0.3], [0.17, 0.17, 0.08]));
    eyes(g, { x: 0.17, y: 1.3, z: 0.33, size: 0.13, iris: c.accent });
    g.add(spike(beak, [0, 1.14, 0.43], [0.06, 0.16, 0.05], [Math.PI / 2 + 0.5, 0, 0]));
    for (const sx of [-1, 1]) {
      for (const dy of [-0.03, 0.03]) g.add(limb(mat('#ffffff'), [sx * 0.12, 1.12 + dy, 0.4], [sx * 0.42, 1.12 + dy * 3, 0.36], 0.008));
    }
    const wings = [];
    for (const sx of [-1, 1]) {
      const w = live(ball(brown, [sx * 0.5, 0.62, -0.12], [0.12, 0.38, 0.32], [0, 0, sx * 0.2]));
      g.add(w);
      wings.push(w);
    }
    const tail = live(group(
      limb(fur, [0, 0, 0], [0, 0.35, -0.2], 0.07),
      limb(fur, [0, 0.35, -0.2], [0, 0.75, -0.05], 0.065, 0.05),
    ));
    tail.position.set(0, 0.35, -0.5);
    g.add(tail);
    arms(g, fur, 0.09);
    return (t) => {
      tail.rotation.z = Math.sin(t * 3) * 0.35;
      for (const [i, w] of wings.entries()) w.rotation.z = (i ? 1 : -1) * (0.2 + Math.abs(Math.sin(t * 6)) * 0.25);
    };
  },

  papegojapa(c, g) {
    const fur = mat('#7b4a26');
    const tan = mat('#d9a46a');
    const red = mat(c.color);
    const beak = mat('#f2c230');
    g.add(ball(fur, [0, 0.52, -0.05], [0.5, 0.56, 0.48]));
    g.add(ball(tan, [0, 0.5, 0.2], [0.36, 0.42, 0.3]));
    const tail = live(mesh(geo.torus(0.12, Math.PI * 1.5), fur, [0, 0.9, -0.85], [0.42, 0.42, 0.42], [0, Math.PI / 2, 0]));
    g.add(limb(fur, [0, 0.4, -0.4], [0, 0.6, -0.85], 0.06));
    g.add(tail);
    g.add(ball(red, [0, 1.3, 0.02], [0.44, 0.44, 0.46]));
    g.add(ball(mat('#ffffff'), [0, 1.33, 0.26], [0.3, 0.2, 0.22]));
    const beakG = live(group(
      ball(beak, [0, 0, 0], [0.17, 0.17, 0.22]),
      spike(beak, [0, -0.1, 0.16], [0.08, 0.22, 0.08], [Math.PI * 0.85, 0, 0]),
      ball(mat('#3a3a3a'), [0, -0.12, -0.02], [0.13, 0.08, 0.13]),
    ));
    beakG.position.set(0, 1.22, 0.44);
    g.add(beakG);
    const crest = [c.accent, '#3fa34d', '#ffd23f'].map((col, i) =>
      spike(mat(col), [0, 1.7 + i * 0.02, -0.05 - i * 0.12], [0.08, 0.42, 0.08], [-0.4 - i * 0.35, 0, 0]));
    const crestG = live(group(...crest));
    g.add(crestG);
    for (const sx of [-1, 1]) g.add(ball(tan, [sx * 0.44, 1.3, -0.02], [0.1, 0.13, 0.06]));
    eyes(g, { x: 0.2, y: 1.42, z: 0.3, size: 0.09, spread: 0.3 });
    arms(g, fur, 0.085);
    return (t) => {
      beakG.rotation.x = Math.max(0, Math.sin(t * 7)) * 0.25;
      crestG.rotation.x = Math.sin(t * 2.5) * 0.12;
      tail.rotation.x = Math.sin(t * 2) * 0.2;
    };
  },

  kanoshorning(c, g) {
    const fur = mat(c.color);
    const white = mat('#ffffff');
    const pink = mat(c.accent);
    const horn = mat('#efe2c2');
    g.add(ball(fur, [0, 0.5, -0.05], [0.5, 0.52, 0.5]));
    g.add(ball(white, [0, 0.48, 0.2], [0.36, 0.4, 0.3]));
    g.add(ball(white, [0, 0.45, -0.55], 0.2));
    g.add(ball(fur, [0, 1.22, 0.03], [0.42, 0.4, 0.44]));
    for (const sx of [-1, 1]) g.add(ball(mat('#c9c9d4'), [sx * 0.2, 1.08, 0.34], [0.14, 0.11, 0.1]));
    const ears = [];
    for (const sx of [-1, 1]) {
      const ear = live(group(
        ball(fur, [0, 0.45, 0], [0.12, 0.48, 0.07]),
        ball(pink, [0, 0.45, 0.04], [0.07, 0.38, 0.04]),
      ));
      ear.position.set(sx * 0.18, 1.5, -0.05);
      ear.rotation.z = sx * -0.18;
      g.add(ear);
      ears.push(ear);
    }
    g.add(spike(horn, [0, 1.3, 0.52], [0.1, 0.42, 0.1], [0.55, 0, 0]));
    g.add(spike(horn, [0, 1.52, 0.38], [0.06, 0.2, 0.06], [0.3, 0, 0]));
    g.add(ball(pink, [0, 1.16, 0.45], [0.06, 0.04, 0.04]));
    g.add(block(white, [-0.035, 1.0, 0.42], [0.06, 0.09, 0.03]));
    g.add(block(white, [0.035, 1.0, 0.42], [0.06, 0.09, 0.03]));
    eyes(g, { x: 0.2, y: 1.32, z: 0.3, size: 0.09, spread: 0.2 });
    arms(g, fur, 0.09);
    return (t, k) => {
      const lean = k ? Math.min(0.6, Math.abs(k.speed) / 50) : 0.1;
      for (const [i, e] of ears.entries()) {
        e.rotation.x = -lean + Math.sin(t * 4 + i) * 0.06;
        e.rotation.z = (i ? 1 : -1) * (0.18 + Math.sin(t * 3 + i * 2) * 0.05);
      }
    };
  },
};

/** Returns { group, animate(t, kart) } for a character. */
export function buildCharacter(character) {
  const g = new THREE.Group();
  const build = CHARACTER_BUILDERS[character.id] ?? CHARACTER_BUILDERS.pingvinhaj;
  const anim = build(character, g) ?? (() => {});
  return { group: g, animate: anim };
}

// ---- vehicles --------------------------------------------------------------------

function wheel(radius, width) {
  const w = new THREE.Group();
  const spin = new THREE.Group();
  const rubber = mat('#1d1d24', { roughness: 0.85 });
  const metal = mat('#d7dbe4', { metalness: 0.6, roughness: 0.3 });
  // A fat torus is the tyre, a cylinder fills the middle.
  spin.add(mesh(geo.torus(0.42), rubber, [0, 0, 0], [radius * 0.7, radius * 0.7, width * 1.2], [0, Math.PI / 2, 0]));
  spin.add(rod(rubber, [0, 0, 0], [radius * 0.62, width * 0.9, radius * 0.62], [0, 0, Math.PI / 2]));
  spin.add(rod(metal, [0, 0, 0], [radius * 0.48, width * 1.02, radius * 0.48], [0, 0, Math.PI / 2]));
  spin.add(block(metal, [0, 0, 0], [width * 1.06, radius * 0.95, radius * 0.16]));
  w.add(spin);
  mergeStatic(spin);
  return { pivot: w, spin };
}

const flameGeo = (() => {
  const g = new THREE.ConeGeometry(1, 1, 10);
  g.translate(0, 0.5, 0);
  g.rotateX(-Math.PI / 2);
  return g;
})();

/** Returns { group, wheels, steer, exhausts, seat, hover } for a vehicle painted `color`. */
export function buildVehicle(vehicleId, color) {
  const g = new THREE.Group();
  const paint = mat(color, { roughness: 0.45, metalness: 0.15 });
  const dark = mat('#2d2d36');
  const metal = mat('#9aa0ab', { metalness: 0.5, roughness: 0.35 });
  const wheels = [];
  const steer = [];
  const exhausts = [];
  let seat = new THREE.Vector3(0, 0.6, -0.3);
  let hover = null;
  const addWheel = (x, y, z, r, w, front) => {
    const wh = wheel(r, w);
    live(wh.pivot);
    wh.pivot.position.set(x, y, z);
    g.add(wh.pivot);
    wheels.push({ spin: wh.spin, r });
    if (front) steer.push(wh.pivot);
  };

  if (vehicleId === 'buggy') {
    g.add(block(paint, [0, 0.66, 0], [1.3, 0.32, 2.1]));
    g.add(block(paint, [0, 0.82, 0.86], [1.2, 0.22, 0.55], [0.3, 0, 0]));
    g.add(block(dark, [0, 0.52, 1.12], [1.5, 0.16, 0.16]));
    g.add(block(dark, [0, 0.55, -1.1], [1.4, 0.14, 0.14]));
    const cage = mat('#3a3d46', { metalness: 0.4, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      g.add(limb(cage, [sx * 0.6, 0.8, -0.75], [sx * 0.5, 2.05, -0.55], 0.05));
      g.add(limb(cage, [sx * 0.6, 0.8, 0.35], [sx * 0.5, 2.05, 0.05], 0.05));
      g.add(limb(cage, [sx * 0.5, 2.05, -0.55], [sx * 0.5, 2.05, 0.05], 0.05));
    }
    g.add(limb(cage, [-0.5, 2.05, -0.55], [0.5, 2.05, -0.55], 0.05));
    g.add(limb(cage, [-0.5, 2.05, 0.05], [0.5, 2.05, 0.05], 0.05));
    for (const sx of [-1, 1]) g.add(orb(glow('#fff3b0'), [sx * 0.4, 0.86, 1.13], 0.09));
    g.add(mesh(geo.torus(0.35), mat('#1c1c22'), [0, 1.0, -1.18], [0.38, 0.38, 0.38]));
    g.add(block(dark, [0, 0.82, -0.35], [0.8, 0.22, 0.75]));
    g.add(block(dark, [0, 1.15, -0.72], [0.8, 0.7, 0.14]));
    for (const [x, z] of [[-0.88, 0.75], [0.88, 0.75], [-0.88, -0.78], [0.88, -0.78]]) {
      addWheel(x, 0.55, z, 0.55, 0.42, z > 0);
      g.add(limb(metal, [x * 0.7, 0.68, z], [x * 0.95, 0.55, z], 0.05));
    }
    exhausts.push(new THREE.Vector3(0.38, 0.7, -1.2), new THREE.Vector3(-0.38, 0.7, -1.2));
    seat = new THREE.Vector3(0, 0.92, -0.25);
  } else if (vehicleId === 'hover') {
    g.add(orb(paint, [0, 0.62, 0], [1.05, 0.32, 1.4]));
    g.add(mesh(geo.torus(0.22), dark, [0, 0.5, 0], [1.08, 1.32, 1], [Math.PI / 2, 0, 0]));
    const ring = mesh(geo.torus(0.12), glow('#5ff3ff', 0.9, true), [0, 0.28, 0], [0.95, 1.2, 1], [Math.PI / 2, 0, 0]);
    g.add(ring);
    g.add(block(dark, [0, 0.86, -0.3], [0.78, 0.2, 0.7]));
    g.add(block(dark, [0, 1.18, -0.68], [0.78, 0.64, 0.14]));
    const fan = new THREE.Group();
    fan.position.set(0, 1.05, -1.15);
    fan.add(mesh(geo.torus(0.12), metal, [0, 0, 0], 0.55));
    const blades = live(new THREE.Group());
    for (let i = 0; i < 3; i++) blades.add(block(mat('#e8e8ee'), [0, 0, 0], [0.9, 0.12, 0.03], [0, 0, (i * Math.PI) / 3]));
    fan.add(blades);
    fan.add(block(dark, [0, -0.55, 0.15], [0.1, 0.5, 0.1]));
    g.add(fan);
    g.add(block(paint, [0, 0.82, 0.95], [0.5, 0.1, 0.4], [0.2, 0, 0]));
    exhausts.push(new THREE.Vector3(0, 1.05, -1.25));
    seat = new THREE.Vector3(0, 0.95, -0.15);
    hover = { ring, blades };
  } else if (vehicleId === 'sofa') {
    const cushion = mat(new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35).getStyle(), { roughness: 0.9 });
    g.add(block(paint, [0, 0.55, 0], [1.7, 0.42, 1.55]));
    g.add(block(cushion, [-0.33, 0.83, 0.12], [0.62, 0.17, 1.15]));
    g.add(block(cushion, [0.33, 0.83, 0.12], [0.62, 0.17, 1.15]));
    g.add(block(paint, [0, 1.2, -0.65], [1.7, 0.85, 0.32]));
    g.add(block(cushion, [-0.33, 1.2, -0.45], [0.6, 0.6, 0.12]));
    g.add(block(cushion, [0.33, 1.2, -0.45], [0.6, 0.6, 0.12]));
    for (const sx of [-1, 1]) g.add(block(paint, [sx * 0.84, 0.98, 0.05], [0.28, 0.48, 1.4]));
    const rocket = mat('#c4c8d2', { metalness: 0.4, roughness: 0.35 });
    const red = mat('#e0443a');
    for (const sx of [-1, 1]) {
      g.add(rod(rocket, [sx * 0.5, 0.82, -1.15], [0.24, 0.9, 0.24], [Math.PI / 2, 0, 0]));
      g.add(spike(rocket, [sx * 0.5, 0.82, -0.6], [0.24, 0.3, 0.24], [Math.PI / 2, 0, 0]));
      g.add(rod(dark, [sx * 0.5, 0.82, -1.65], [0.18, 0.15, 0.18], [Math.PI / 2, 0, 0]));
      g.add(block(red, [sx * 0.5, 1.05, -1.4], [0.04, 0.3, 0.4]));
      g.add(block(red, [sx * 0.78, 0.82, -1.4], [0.3, 0.04, 0.4]));
      exhausts.push(new THREE.Vector3(sx * 0.5, 0.82, -1.72));
    }
    g.add(limb(dark, [0, 0.8, 0.7], [0, 1.25, 0.6], 0.04));
    for (const [x, z] of [[-0.65, 0.6], [0.65, 0.6], [-0.65, -0.55], [0.65, -0.55]]) addWheel(x, 0.2, z, 0.2, 0.18, z > 0);
    seat = new THREE.Vector3(0, 0.92, -0.05);
  } else {
    // Gokart
    g.add(block(paint, [0, 0.32, 0], [1.4, 0.16, 2.3]));
    g.add(block(paint, [0, 0.4, 1.22], [1.0, 0.22, 0.55], [-0.12, 0, 0]));
    g.add(rod(dark, [0, 0.3, 1.52], [0.06, 1.6, 0.06], [0, 0, Math.PI / 2]));
    for (const sx of [-1, 1]) g.add(block(paint, [sx * 0.72, 0.42, 0.05], [0.3, 0.26, 1.15]));
    g.add(block(mat('#f4f4f4'), [0, 0.53, 1.36], [0.5, 0.02, 0.3]));
    g.add(block(dark, [0, 0.52, -0.35], [0.8, 0.3, 0.7]));
    g.add(block(dark, [0, 0.9, -0.72], [0.8, 0.7, 0.14]));
    g.add(block(mat('#575862'), [0, 0.62, -1.08], [0.72, 0.46, 0.46]));
    for (const sx of [-1, 1]) {
      g.add(rod(metal, [sx * 0.2, 0.66, -1.42], [0.08, 0.36, 0.08], [Math.PI / 2, 0, 0]));
      exhausts.push(new THREE.Vector3(sx * 0.2, 0.66, -1.6));
    }
    g.add(block(paint, [0, 1.12, -1.25], [1.5, 0.06, 0.32]));
    for (const sx of [-1, 1]) g.add(block(dark, [sx * 0.6, 0.85, -1.25], [0.06, 0.5, 0.2]));
    addWheel(-0.8, 0.36, 0.85, 0.36, 0.32, true);
    addWheel(0.8, 0.36, 0.85, 0.36, 0.32, true);
    addWheel(-0.82, 0.42, -0.8, 0.42, 0.44, false);
    addWheel(0.82, 0.42, -0.8, 0.42, 0.44, false);
    seat = new THREE.Vector3(0, 0.62, -0.3);
  }
  return { group: g, wheels, steer, exhausts, seat, hover };
}

// ---- complete kart ---------------------------------------------------------------

const shieldMat = new THREE.MeshStandardMaterial({
  color: '#9be8ff', emissive: '#3ac8ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.28,
  roughness: 0.1, metalness: 0.2, depthWrite: false,
});

/** A character in its vehicle. Returns handles used by the renderer to animate it. */
export function buildKart(character, vehicle) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const veh = buildVehicle(vehicle.id, character.kart);
  body.add(veh.group);
  mergeStatic(veh.group);
  const ch = buildCharacter(character);
  mergeLiveParts(ch.group);
  mergeStatic(ch.group);
  ch.group.position.copy(veh.seat);
  body.add(ch.group);
  const wheelG = new THREE.Group();
  wheelG.position.copy(veh.seat).add(new THREE.Vector3(0, 0.52, 0.72));
  wheelG.rotation.x = -0.9;
  wheelG.add(mesh(geo.torus(0.25), mat('#26262c'), [0, 0, 0], 0.24));
  wheelG.add(block(mat('#26262c'), [0, 0, 0], [0.42, 0.05, 0.05]));
  body.add(wheelG);
  const flameMat = glow('#ffb347', 0.95, true);
  const flameCore = glow('#fff6c8', 0.95, true);
  const flames = veh.exhausts.map((p) => {
    const f = new THREE.Group();
    f.position.copy(p);
    f.add(new THREE.Mesh(flameGeo, flameMat));
    const core = new THREE.Mesh(flameGeo, flameCore);
    core.scale.set(0.5, 0.5, 0.6);
    f.add(core);
    f.visible = false;
    body.add(f);
    return f;
  });
  const shield = new THREE.Mesh(geo.sphere(2), shieldMat);
  shield.scale.setScalar(2.1);
  shield.position.y = 1.1;
  shield.visible = false;
  root.add(shield);
  // The comet: layers of fire round the kart and a long burning tail.
  const comet = new THREE.Group();
  comet.position.y = 1.1;
  const outer = new THREE.Mesh(geo.sphere(), cometMat('#ff7a1a', 0.16));
  outer.scale.setScalar(2.5);
  const inner = new THREE.Mesh(geo.sphere(), cometMat('#ffd27a', 0.2));
  inner.scale.setScalar(1.9);
  // Short enough that the chase camera stays outside it.
  const tail = new THREE.Mesh(cometTailGeo, cometMat('#ff6a1a', 0.22));
  tail.scale.set(1.7, 1.7, 4.2);
  const tail2 = new THREE.Mesh(cometTailGeo, cometMat('#fff1a8', 0.26));
  tail2.scale.set(0.95, 0.95, 3);
  comet.add(outer, inner, tail, tail2);
  comet.visible = false;
  root.add(comet);
  const orbit = [0, 1, 2].map(() => {
    const c = buildItemModel('coconut');
    c.scale.setScalar(0.55);
    c.visible = false;
    root.add(c);
    return c;
  });
  const trail = [0, 1, 2].map(() => {
    const b = buildItemModel('banana');
    b.visible = false;
    root.add(b);
    return b;
  });
  return { root, body, veh, ch, flames, shield, steeringWheel: wheelG, comet, cometParts: { outer, inner, tail, tail2 }, orbit, trail };
}

function cometMat(color, opacity) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

const cometTailGeo = (() => {
  const g = new THREE.ConeGeometry(1, 1, 18, 1, true);
  g.translate(0, -0.5, 0);
  g.rotateX(Math.PI / 2);
  return g;
})();

// ---- items ---------------------------------------------------------------------------

export function buildItemModel(type) {
  const g = new THREE.Group();
  if (type === 'banana') {
    const yellow = mat('#ffd83b');
    const tip = mat('#6b4a1f');
    for (let i = 0; i < 3; i++) {
      const petal = ball(yellow, [0, 0, 0.4], [0.24, 0.09, 0.55]);
      const holder = group(petal);
      holder.rotation.y = (i * Math.PI * 2) / 3;
      holder.rotation.x = -0.15;
      g.add(holder);
    }
    g.add(ball(yellow, [0, 0.12, 0], [0.24, 0.2, 0.24]));
    g.add(rod(tip, [0, 0.36, 0], [0.06, 0.22, 0.06]));
    g.position.y = 0.1;
  } else if (type === 'coconut') {
    g.add(ball(mat('#6b4423'), [0, 0, 0], 0.85));
    for (const [x, y] of [[-0.2, 0.25], [0.2, 0.25], [0, -0.05]]) g.add(ball(mat('#2a1a0e'), [x, y, 0.78], 0.13));
  } else if (type === 'bee') {
    const yellow = mat('#ffcc1a');
    const black = mat('#1b1b1b');
    g.add(ball(yellow, [0, 0, 0], [0.5, 0.45, 0.65]));
    g.add(ball(black, [0, 0, -0.12], [0.51, 0.46, 0.12]));
    g.add(ball(black, [0, 0, -0.38], [0.42, 0.38, 0.1]));
    g.add(ball(black, [0, 0.05, 0.62], 0.3));
    g.add(spike(black, [0, 0, -0.75], [0.1, 0.3, 0.1], [-Math.PI / 2, 0, 0]));
    eyes(g, { x: 0.14, y: 0.15, z: 0.78, size: 0.1 });
    const wingMat = glow('#ffffff', 0.55);
    const wings = [];
    for (const sx of [-1, 1]) {
      const w = group(ball(wingMat, [sx * 0.4, 0, 0], [0.42, 0.04, 0.24]));
      w.position.set(0, 0.42, 0.05);
      g.add(w);
      wings.push(w);
    }
    g.userData.wings = wings;
  } else if (type === 'honey') {
    const honey = mat('#f2a516', { roughness: 0.15, metalness: 0.1, opacity: 0.88, smooth: true });
    g.add(mesh(geo.cyl(24), honey, [0, 0.03, 0], [2.8, 0.06, 2.8]));
    for (const [x, z, s] of [[1.3, 0.5, 0.5], [-1.1, 1.0, 0.4], [0.2, -1.4, 0.45], [-1.4, -0.7, 0.3]]) {
      g.add(orb(honey, [x, 0.06, z], [s, 0.18, s]));
    }
  } else if (type === 'tornado') {
    const m = new THREE.MeshStandardMaterial({ color: '#d7dde6', transparent: true, opacity: 0.55, roughness: 0.6, depthWrite: false });
    for (let i = 0; i < 7; i++) {
      const r = 0.5 + i * 0.32;
      g.add(mesh(geo.torus(0.25), m, [Math.sin(i) * 0.15, 0.3 + i * 0.62, 0], [r, r, r * 0.9], [Math.PI / 2, 0, 0]));
    }
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

let pawMat = null;
export function buildItemBox() {
  if (!pawMat) {
    const tex = pawTexture();
    pawMat = new THREE.MeshStandardMaterial({
      map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.9, roughness: 0.3,
    });
  }
  const g = new THREE.Group();
  const cube = new THREE.Mesh(geo.rbox(1.5, 1.5, 1.5, 0.28), pawMat);
  cube.castShadow = true;
  g.add(cube);
  g.add(orb(glow('#ffffff', 0.6, true), [0, 0, 0], 0.45));
  return g;
}

// ---- obstacles -----------------------------------------------------------------------

/**
 * The look of an obstacle per theme. Returns a group; the renderer moves it.
 *   roller: userData.ball is rotated as it rolls.
 *   bumper: userData.flash are materials whose glow pulses when someone bounces off.
 */
export function buildHazardModel(type, theme) {
  const g = new THREE.Group();
  const flash = [];
  if (type === 'roller') {
    const b = new THREE.Group();
    if (theme === 'jungle') {
      b.add(mesh(geo.sphere(2), new THREE.MeshStandardMaterial({ map: carvedStoneTexture(), roughness: 0.85 }), [0, 0, 0], 2.2));
      for (let i = 0; i < 5; i++) b.add(mesh(geo.blob(500 + i, 0.2, 1), mat('#5e9c3c', { roughness: 0.95 }), [Math.sin(i * 2.1) * 1.9, Math.cos(i * 1.3) * 1.2, Math.cos(i * 2.1) * 1.9], 0.45));
    } else if (theme === 'arctic') {
      b.add(mesh(geo.blob(510, 0.06, 3), mat('#f7fbff', { roughness: 0.8 }), [0, 0, 0], 2.2));
      for (let i = 0; i < 7; i++) b.add(mesh(geo.blob(520 + i, 0.25, 1), mat('#e3eefc', { roughness: 0.85 }), [Math.sin(i * 2.4) * 2, Math.cos(i * 1.7) * 1.4, Math.cos(i * 2.4) * 2], 0.5));
    } else {
      b.add(mesh(geo.blob(530, 0.24, 3), mat('#776a92', { roughness: 0.9 }), [0, 0, 0], 2.05));
      const veins = mat('#4ff0ff', { emissive: '#4ff0ff', emissiveIntensity: 1.3, roughness: 0.2, flat: true });
      for (let i = 0; i < 6; i++) b.add(mesh(geo.octa(), veins, [Math.sin(i * 2.4) * 1.9, Math.cos(i * 1.9) * 1.3, Math.cos(i * 2.4) * 1.9], [0.35, 0.7, 0.35], [i, i * 2, 0]));
    }
    g.add(b);
    g.userData.ball = b;
  } else if (type === 'block') {
    if (theme === 'jungle') {
      g.add(mesh(geo.rbox(2.5, 2.5, 2.5, 0.2), new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.8 }), [0, 1.25, 0]));
      const yellow = mat('#ffd83b', { roughness: 0.5 });
      for (let i = 0; i < 3; i++) g.add(mesh(geo.sphere(), yellow, [-0.5 + i * 0.5, 2.62, 0], [0.13, 0.13, 0.5], [0, 0.3 * i, 0.4]));
    } else if (theme === 'arctic') {
      const snow = mat('#f8fbff', { roughness: 0.8 });
      g.add(ball(snow, [0, 0.95, 0], 1.0));
      g.add(ball(snow, [0, 2.2, 0], 0.72));
      g.add(ball(snow, [0, 3.2, 0], 0.5));
      g.add(spike(mat('#ff8a2a'), [0, 3.18, 0.6], [0.09, 0.5, 0.09], [Math.PI / 2, 0, 0]));
      for (const sx of [-1, 1]) g.add(ball(mat('#1b1b1f'), [sx * 0.17, 3.34, 0.42], 0.06));
      g.add(mesh(geo.torus(0.3), mat('#e0443a'), [0, 2.78, 0], [0.52, 0.52, 0.6], [Math.PI / 2, 0, 0]));
      g.add(mesh(geo.tapered(1.3), mat('#2f6fd6'), [0, 3.82, 0], [0.4, 0.55, 0.4]));
      for (const sx of [-1, 1]) g.add(limb(mat('#6b4524'), [sx * 0.6, 2.3, 0], [sx * 1.4, 2.9, 0.1], 0.05));
    } else {
      g.add(mesh(geo.cyl(6), mat('#3a3a5e', { metalness: 0.6, roughness: 0.3 }), [0, 0.2, 0], [1.4, 0.4, 1.4]));
      const c1 = mat('#7ff6ff', { emissive: '#2ad0ff', emissiveIntensity: 1.1, roughness: 0.1, opacity: 0.85, flat: true });
      const c2 = mat('#ff9ff0', { emissive: '#ff4fd8', emissiveIntensity: 1, roughness: 0.1, opacity: 0.85, flat: true });
      g.add(mesh(geo.octa(), c1, [0, 1.6, 0], [0.75, 1.6, 0.75], [0, 0.3, 0]));
      g.add(mesh(geo.octa(), c2, [0.75, 1.1, 0.3], [0.45, 1.0, 0.45], [0.3, 0, -0.4]));
      g.add(mesh(geo.octa(), c1, [-0.7, 1.0, -0.3], [0.4, 0.9, 0.4], [-0.3, 0, 0.5]));
    }
  } else if (type === 'bumper') {
    if (theme === 'jungle') {
      const tex = totemTexture();
      tex.repeat.set(2, 1.4);
      const wood = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, emissive: '#ffb347', emissiveIntensity: 0 });
      flash.push(wood);
      g.add(mesh(geo.cyl(20), wood, [0, 2.3, 0], [1.6, 4.6, 1.6]));
      g.add(block(mat('#e67e22'), [0, 3.9, 0], [4.2, 0.55, 0.4]));
      g.add(spike(mat('#c0392b'), [0, 5.2, 0], [1.6, 1.4, 1.6]));
    } else if (theme === 'arctic') {
      const ice = new THREE.MeshStandardMaterial({ color: '#bfefff', emissive: '#3ab8ff', emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.8, flatShading: true });
      flash.push(ice);
      g.add(mesh(new THREE.CylinderGeometry(1.35, 1.6, 4.8, 6), ice, [0, 2.4, 0]));
      g.add(mesh(new THREE.ConeGeometry(1.35, 1.4, 6), ice, [0, 5.5, 0]));
      g.add(mesh(geo.torus(0.4), mat('#f6faff', { roughness: 0.8 }), [0, 0.15, 0], [1.6, 1.6, 0.8], [Math.PI / 2, 0, 0]));
    } else {
      const metal = mat('#c8ccd8', { metalness: 0.7, roughness: 0.25 });
      g.add(mesh(geo.cyl(24), metal, [0, 0.35, 0], [1.6, 0.7, 1.6]));
      const ringMat = new THREE.MeshStandardMaterial({ color: '#4ff0ff', emissive: '#4ff0ff', emissiveIntensity: 0.8, roughness: 0.2 });
      const capMat = new THREE.MeshStandardMaterial({ color: '#ff4fd8', emissive: '#ff4fd8', emissiveIntensity: 0.5, roughness: 0.25 });
      flash.push(ringMat, capMat);
      g.add(mesh(geo.torus(0.25), ringMat, [0, 0.95, 0], [1.5, 1.5, 1.5], [Math.PI / 2, 0, 0]));
      g.add(mesh(geo.cyl(24), metal, [0, 1.3, 0], [1.1, 0.7, 1.1]));
      g.add(mesh(geo.hemi(), capMat, [0, 1.65, 0], [1.45, 0.8, 1.45]));
    }
  }
  g.userData.flash = flash;
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}
