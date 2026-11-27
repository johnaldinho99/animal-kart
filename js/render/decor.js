// Scenery around the tracks: trees and plants, animals, buildings, planets, UFOs …
// Repeated things are instanced (prefab + instancedPrefab) and one-off props are
// merged (StaticBatch), so there can be a lot of it without many draw calls.
//
// Every builder gets a context:
//   { group, track, rng, density, animated, scatter(count, opts), ground(x, z), bounds, water, theme }

import * as THREE from 'three';
import {
  mat, glow, geo, taperedTube, barkTexture, birchTexture, canvasTexture, softDotTexture,
  arrowSignTexture, neonSignTexture, windowTexture, planetSurface, lavaGlowTexture,
  cloudTexture, ringTexture, galaxyTexture, stripeTexture,
} from './materials.js';
import { compose, part, prefab, instancedPrefab, animatedPrefab, StaticBatch } from './build.js';
import { buildCharacter } from './models.js';
import { lerp, clamp } from '../core/math.js';

const TAU = Math.PI * 2;
const smallSphere = new THREE.SphereGeometry(1, 8, 6);
const midSphere = new THREE.SphereGeometry(1, 12, 9);
const lowHemi = new THREE.SphereGeometry(1, 14, 6, 0, TAU, 0, Math.PI / 2);
const thinCyl = new THREE.CylinderGeometry(1, 1, 1, 8);
const cheapTorus = new THREE.TorusGeometry(1, 0.25, 6, 18);

/** A flat flower head with `lobes` petals (double-sided material). */
function flowerHeadGeometry(lobes = 5, steps = 30) {
  const pos = [0, 0.08, 0];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const r = 0.45 + 0.55 * Math.abs(Math.cos((a * lobes) / 2));
    pos.push(Math.cos(a) * r, 0.14 * r * r, Math.sin(a) * r);
  }
  const idx = [];
  for (let i = 1; i <= steps; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const flowerHead = flowerHeadGeometry(5);
const flowerHead6 = flowerHeadGeometry(6);

// ---- small helpers ---------------------------------------------------------------------------

function helpers(ctx) {
  const { rng } = ctx;
  const N = (n) => Math.max(1, Math.round(n * ctx.density));
  const place = (pts, a, b, extra = {}) => pts.map((p) => compose(
    [p.x, (p.y ?? 0) + (extra.dy ?? 0), p.z],
    [extra.tilt ? (rng() - 0.5) * extra.tilt : 0, rng() * TAU, extra.tilt ? (rng() - 0.5) * extra.tilt : 0],
    lerp(a, b, rng()),
  ));
  const tints = (n, colors) => Array.from({ length: n }, () => new THREE.Color(colors[Math.floor(rng() * colors.length)]));
  const near = (pts, d = 55) => pts.map((p) => !(p.d > d));
  const add = (pf, pts, a, b, opts = {}) => {
    if (!pts.length) return;
    ctx.group.add(instancedPrefab(pf, place(pts, a, b, opts), { colors: opts.colors ? tints(pts.length, opts.colors) : null, near: near(pts, opts.nearDist), shadows: opts.shadows ?? true }));
  };
  return { N, place, tints, near, add };
}

/** Points just outside the railing every `spacing` units, alternating sides. */
function besideTrack(track, spacing, extra = 1.5, offset = 0) {
  const out = [];
  let side = 1;
  for (let s = offset; s < track.length; s += spacing) {
    const f = track.frameAt(s);
    const i = f.i;
    side = -side;
    if ((side > 0 ? track.voidR : track.voidL)[i]) continue;
    if (track.inGap(s)) continue;
    const lat = side * ((side > 0 ? track.wallR[i] : track.wallL[i]) + extra);
    out.push({ x: f.x + f.nx * lat, y: f.y, z: f.z + f.nz * lat, s, side, heading: f.heading, d: Math.abs(lat) });
  }
  return out;
}

/** Arrow boards on the outside of sharp corners, facing the drivers. */
function cornerSigns(ctx, { fg, bg, post, holo = false }) {
  const { track, group } = ctx;
  const signs = { left: [], right: [] };
  let last = -1e9;
  for (let s = 0; s < track.length; s += 3) {
    const c = track.curvatureAhead(s, 2).signed;
    if (Math.abs(c) < 1 / 46 || s - last < 26) continue;
    last = s;
    const f = track.frameAt(s);
    const side = c > 0 ? 1 : -1; // outside of a left turn is on the right
    const i = f.i;
    const isVoid = (side > 0 ? track.voidR : track.voidL)[i];
    if (isVoid && !holo) continue;
    const lat = side * (isVoid ? f.hw + 2.5 : (side > 0 ? track.wallR[i] : track.wallL[i]) + 1.4);
    const m = compose([f.x + f.nx * lat, f.y, f.z + f.nz * lat], [0, f.heading + Math.PI, 0], 1);
    (c > 0 ? signs.left : signs.right).push(m);
  }
  for (const dir of ['left', 'right']) {
    if (!signs[dir].length) continue;
    const tex = arrowSignTexture(fg, bg, dir === 'left');
    const face = holo
      ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
    const parts = [part(new THREE.PlaneGeometry(4.2, 2.1), face, [0, 2.6, 0], [0, 0, 0], 1, { castShadow: !holo })];
    if (!holo) {
      for (const x of [-1.6, 1.6]) parts.push(part(thinCyl, post, [x, 1.0, -0.06], [0, 0, 0], [0.09, 2.0, 0.09]));
      parts.push(part(geo.rbox(4.5, 2.4, 0.12, 0.05), post, [0, 2.6, -0.1]));
    }
    group.add(instancedPrefab(prefab(parts), signs[dir], { shadows: !holo }));
  }
}

/** A flock of animals flying or wandering: one animated instanced prefab per part. */
function flock(ctx, { count, parts, path }) {
  const pf = prefab(parts.body);
  const wings = parts.wings ? prefab(parts.wings) : null;
  const base = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  const body = animatedPrefab(pf, count, (i, t, m) => {
    path(i, t, base);
    m.copy(base);
  });
  ctx.group.add(body.group);
  const fl = [];
  if (wings) {
    for (const side of [1, -1]) {
      const w = animatedPrefab(wings, count, (i, t, m) => {
        path(i, t, base);
        const flap = Math.sin(t * (parts.flapRate ?? 12) + i * 1.7) * (parts.flap ?? 0.7);
        rot.makeRotationZ(side * flap);
        tmp.makeScale(side, 1, 1);
        m.copy(base).multiply(rot).multiply(tmp);
      });
      ctx.group.add(w.group);
      fl.push(w);
    }
  }
  ctx.animated.push((t) => {
    body.update(t);
    for (const w of fl) w.update(t);
  });
}

// ---- jungle -------------------------------------------------------------------------------------

export function jungleDecor(ctx) {
  const { group, rng, scatter, track } = ctx;
  const { N, add } = helpers(ctx);
  const ringBark = barkTexture('#8d5d34', '#5a371b', true);
  ringBark.repeat.set(1, 4);
  const palmTrunk = new THREE.MeshStandardMaterial({ map: ringBark, roughness: 0.92 });
  const treeBark = barkTexture('#7a5233', '#4b2f19', false);
  treeBark.repeat.set(2, 2);
  const barkMat = new THREE.MeshStandardMaterial({ map: treeBark, roughness: 0.95 });
  const leafMat = mat('#ffffff', { doubleSide: true, roughness: 0.7 });
  const canopyMat = mat('#ffffff', { roughness: 0.82 });
  const brown = mat('#5b3a1c', { roughness: 0.7 });
  const green = mat('#3f9c3a', { roughness: 0.75 });
  const darkGreen = mat('#2c7a32', { roughness: 0.8 });
  const LEAVES = ['#2f9a3c', '#3aa845', '#27873a', '#4cb34a', '#58b83c'];

  // Palms with bent trunks, in three shapes.
  for (let v = 0; v < 3; v++) {
    const bend = 0.8 + v * 1.0;
    const h = 8 + v * 0.8;
    const parts = [part(taperedTube([[0, -0.3, 0], [bend * 0.12, h * 0.35, 0], [bend * 0.5, h * 0.7, 0], [bend, h, 0]], 0.46, 0.26, 10, 10), palmTrunk)];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + v;
      parts.push(part(geo.leaf(0.3, 0.55), leafMat, [bend, h - 0.1, 0], [-0.3 + (i % 3) * 0.2, a, 0], [3.7, 3.7, 3.9], { colorize: true }));
    }
    for (let i = 0; i < 3; i++) parts.push(part(smallSphere, brown, [bend + Math.sin(i * 2.1) * 0.4, h - 0.6, Math.cos(i * 2.1) * 0.4], [0, 0, 0], 0.32, { castShadow: false }));
    add(prefab(parts), scatter(N(48), { minClear: 4 }), 0.8, 1.35, { colors: LEAVES });
  }

  // Leafy trees: a trunk and a round, lumpy canopy.
  for (let v = 0; v < 2; v++) {
    const parts = [part(taperedTube([[0, -0.3, 0], [0.3 * v, 3, 0.2], [0.1, 6, 0]], 0.55, 0.32, 8, 6), barkMat)];
    const blobs = v ? [[0, 7.2, 0, 3.2], [1.8, 6.3, 0.9, 2.3], [-1.7, 6.6, -0.8, 2.4]] : [[0, 7.6, 0, 2.9], [1.5, 6.7, -1.2, 2.2], [-1.3, 6.9, 1.2, 2.3], [0.2, 8.6, 0.3, 2]];
    blobs.forEach(([x, y, z, s], i) => parts.push(part(geo.blob(i + v * 4 + 1, 0.16, 2), canopyMat, [x, y, z], [0, i, 0], [s, s * 0.85, s], { colorize: true })));
    add(prefab(parts), scatter(N(60), { minClear: 8 }), 0.9, 1.5, { colors: ['#2d8a35', '#1f6f2b', '#3d9b3a', '#2b7f3f', '#4a9e2f'] });
  }

  // A few giant trees with buttress roots and umbrella crowns.
  {
    const parts = [part(taperedTube([[0, -1, 0], [0.5, 7, 0.3], [0, 15, 0]], 1.5, 0.75, 12, 8), barkMat)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      parts.push(part(geo.blob(10 + i, 0.1, 1), barkMat, [Math.sin(a) * 1.6, 1.2, Math.cos(a) * 1.6], [0, a, 0], [0.45, 2.6, 2.4]));
    }
    for (const [y, s, x] of [[15.5, 8, 0], [17, 5.5, 2], [16.6, 5, -3]]) parts.push(part(geo.blob(20 + y, 0.12, 2), canopyMat, [x, y, 0], [0, y, 0], [s, s * 0.32, s], { colorize: true }));
    add(prefab(parts), scatter(N(10), { minClear: 26, maxDist: 160 }), 0.9, 1.2, { colors: ['#2a7d33', '#357f2a'] });
  }

  // Bamboo groves.
  {
    const stalk = mat('#8fbf3f', { roughness: 0.5 });
    const node = mat('#6f9a2c', { roughness: 0.6 });
    const parts = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const r = 0.4 + (i % 3) * 0.35;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      const h = 6 + ((i * 37) % 5);
      parts.push(part(thinCyl, stalk, [x, h / 2 - 0.2, z], [0.04 * Math.sin(a), 0, 0.04 * Math.cos(a)], [0.13, h, 0.13]));
      for (let y = 1.5; y < h; y += 2.2) parts.push(part(thinCyl, node, [x, y, z], [0, 0, 0], [0.16, 0.1, 0.16], { castShadow: false }));
      for (let k = 0; k < 1; k++) parts.push(part(geo.leaf(0.2, 0.4), leafMat, [x, h - 0.6 - k, z], [-0.2, a + k * 2, 0], 1.6, { colorize: true, castShadow: false }));
    }
    add(prefab(parts), scatter(N(36), { minClear: 3 }), 0.8, 1.3, { colors: ['#6fbf3f', '#5aa83a'] });
  }

  // Banana plants, with a bunch of bananas.
  {
    const parts = [part(geo.tapered(0.6, 10), green, [0, 1.1, 0], [0, 0, 0], [0.3, 2.2, 0.3])];
    for (let i = 0; i < 6; i++) parts.push(part(geo.leaf(0.55, 0.65), leafMat, [0, 2.1, 0], [-0.55 + (i % 2) * 0.25, (i / 6) * TAU, 0], [2.6, 2.6, 3.0], { colorize: true }));
    const yellow = mat('#ffd83b', { roughness: 0.5 });
    for (let i = 0; i < 6; i++) parts.push(part(smallSphere, yellow, [0.35 + Math.sin(i) * 0.12, 1.5 - (i % 3) * 0.16, Math.cos(i * 1.3) * 0.15], [0.3, 0, 0.5], [0.07, 0.22, 0.07], { castShadow: false }));
    add(prefab(parts), scatter(N(45), { minClear: 2.5, maxDist: 90 }), 0.8, 1.3, { colors: LEAVES });
  }

  // Ferns and bushes.
  {
    const parts = [];
    for (let i = 0; i < 7; i++) parts.push(part(geo.leaf(0.16, 0.7), leafMat, [0, 0.15, 0], [-0.5, (i / 7) * TAU, 0], [2.2, 2.2, 2.4], { colorize: true, castShadow: false }));
    add(prefab(parts), scatter(N(200), { minClear: 1.2, maxDist: 70 }), 0.7, 1.4, { colors: ['#3b9e3a', '#2f8a34', '#56b248'], shadows: false });
    const bush = [0, 1, 2].map((i) => part(geo.blob(30 + i, 0.2, 1), canopyMat, [[0, 0.7, 0], [0.9, 0.55, 0.4], [-0.7, 0.5, -0.5]][i], [0, i, 0], [[1.4, 1.1, 1.4], [1, 0.8, 1], [0.9, 0.75, 0.9]][i], { colorize: true }));
    add(prefab(bush), scatter(N(210), { minClear: 2.2 }), 0.7, 1.4, { colors: ['#47a63c', '#5bb546', '#3c9634', '#2f8a34'], nearDist: 35 });
  }

  // Flowers in every colour, and a few giant ones.
  {
    const petal = mat('#ffffff', { doubleSide: true, roughness: 0.55 });
    const parts = [
      part(thinCyl, darkGreen, [0, 0.35, 0], [0, 0, 0], [0.04, 0.7, 0.04], { castShadow: false }),
      part(flowerHead, petal, [0, 0.72, 0], [0.25, 0, 0], 0.32, { colorize: true, castShadow: false }),
      part(smallSphere, mat('#ffd23f', { emissive: '#7a5200', emissiveIntensity: 0.4 }), [0, 0.78, 0.02], [0, 0, 0], 0.09, { castShadow: false }),
    ];
    add(prefab(parts), scatter(N(420), { minClear: 1, maxDist: 55 }), 0.8, 1.5, { colors: ['#ff5d8f', '#ffd23f', '#ff8c42', '#c77dff', '#ffffff', '#ff4f6e', '#5fd3ff'], shadows: false });
    const big = [
      part(flowerHead6, petal, [0, 0.25, 0], [0, 0, 0], 2.2, { colorize: true }),
      part(midSphere, mat('#ffe27a', { emissive: '#8a5a00', emissiveIntensity: 0.3 }), [0, 0.45, 0], [0, 0, 0], [0.8, 0.35, 0.8]),
    ];
    add(prefab(big), scatter(N(18), { minClear: 3, maxDist: 60 }), 0.8, 1.3, { colors: ['#e8344e', '#ff6fb0', '#b04bff'] });
  }

  // Mushrooms: red ones with white dots, and glowing ones in the shade.
  {
    const stem = mat('#f4ead2', { roughness: 0.8 });
    const capMat = mat('#ffffff', { roughness: 0.5 });
    const dots = mat('#ffffff', { roughness: 0.6 });
    const parts = [part(geo.tapered(0.8, 10), stem, [0, 0.4, 0], [0, 0, 0], [0.22, 0.8, 0.22]), part(lowHemi, capMat, [0, 0.75, 0], [0, 0, 0], [0.75, 0.5, 0.75], { colorize: true })];
    for (let i = 0; i < 4; i++) parts.push(part(smallSphere, dots, [Math.sin(i * 1.6) * 0.42, 1.03 + (i % 2) * 0.05, Math.cos(i * 1.6) * 0.42], [0, 0, 0], 0.09, { castShadow: false }));
    add(prefab(parts), scatter(N(90), { minClear: 1.5, maxDist: 80 }), 0.6, 1.6, { colors: ['#e0322f', '#ff6a2a', '#b23bd6'], nearDist: 30 });
    const glowCap = mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.4 });
    const gparts = [];
    for (let i = 0; i < 3; i++) {
      const x = [0, 0.6, -0.5][i];
      const z = [0, 0.3, 0.4][i];
      const h = [1, 0.6, 0.75][i];
      gparts.push(part(thinCyl, stem, [x, h / 2, z], [0, 0, 0], [0.07, h, 0.07], { castShadow: false }));
      gparts.push(part(lowHemi, glowCap, [x, h, z], [0, 0, 0], [0.32, 0.22, 0.32], { colorize: true, castShadow: false }));
    }
    add(prefab(gparts), scatter(N(50), { minClear: 2, maxDist: 120 }), 0.8, 1.6, { colors: ['#4ff0ff', '#9b6bff', '#6dff9e'], shadows: false });
  }

  // Mossy rocks.
  for (let v = 0; v < 2; v++) {
    const parts = [part(geo.blob(40 + v, 0.22, 2), mat('#ffffff', { roughness: 0.92 }), [0, 0.5, 0], [0, 0, 0], [1.3, 0.95, 1.1], { colorize: true }), part(geo.blob(50 + v, 0.15, 1), mat('#5e9c3c', { roughness: 0.95 }), [0.1, 1.15, 0], [0, 0, 0], [0.95, 0.3, 0.8])];
    add(prefab(parts), scatter(N(60), { minClear: 2 }), 0.6, 2.4, { colors: ['#8a8f80', '#7b8072', '#9a9d8c', '#6f7466'] });
  }

  // Tiki torches along the road, with flickering flames.
  const torches = besideTrack(track, 26, 1.2, 8);
  {
    const wood = mat('#6b4524', { roughness: 0.85 });
    const parts = [part(geo.tapered(0.7, 8), wood, [0, 1.3, 0], [0, 0, 0], [0.12, 2.6, 0.12]), part(geo.tapered(1.6, 10), wood, [0, 2.75, 0], [0, 0, 0], [0.22, 0.4, 0.22]), part(cheapTorus, mat('#d9a441'), [0, 2.55, 0], [Math.PI / 2, 0, 0], [0.17, 0.17, 0.5])];
    group.add(instancedPrefab(prefab(parts), torches.map((p) => compose([p.x, p.y, p.z], [0, rng() * TAU, 0], 1))));
    const flameGeo = new THREE.ConeGeometry(1, 1, 10);
    flameGeo.translate(0, 0.5, 0);
    const flames = prefab([part(flameGeo, glow('#ffb347', 0.9, true), [0, 0, 0], [0, 0, 0], [0.25, 0.7, 0.25]), part(flameGeo, glow('#fff1a8', 0.9, true), [0, 0, 0], [0, 0, 0], [0.13, 0.45, 0.13])]);
    const fl = animatedPrefab(flames, torches.length, (i, t, m) => {
      const p = torches[i];
      const s = 1 + Math.sin(t * 13 + i * 2.7) * 0.15 + Math.sin(t * 23 + i) * 0.08;
      m.copy(compose([p.x, p.y + 2.9, p.z], [Math.sin(t * 7 + i) * 0.1, 0, Math.cos(t * 9 + i) * 0.1], [s, s * (1 + Math.sin(t * 17 + i) * 0.2), s]));
    });
    group.add(fl.group);
    ctx.animated.push((t) => fl.update(t));
  }

  cornerSigns(ctx, { fg: '#ffd23f', bg: '#5a2d0c', post: mat('#6b4524') });

  // Parrots circling high up, and butterflies over the road.
  {
    const body = [
      part(smallSphere, mat('#ffffff', { roughness: 0.5 }), [0, 0, 0], [0, 0, 0], [0.35, 0.35, 0.8], { colorize: true }),
      part(smallSphere, mat('#ffd23f'), [0, 0.05, 0.75], [0, 0, 0], [0.16, 0.12, 0.25]),
      part(geo.leaf(0.25, 0.1), mat('#2e86de', { doubleSide: true }), [0, 0.05, -0.5], [0.2, Math.PI, 0], [1, 1, 1.2]),
    ];
    const wings = [part(geo.leaf(0.45, 0.15), mat('#ffffff', { doubleSide: true }), [0.15, 0.1, 0.1], [0, Math.PI / 2, 0], [1.3, 1, 1.5])];
    const b = ctx.bounds;
    const birds = Array.from({ length: N(16) }, (_, i) => ({ cx: b.cx + (rng() - 0.5) * 300, cz: b.cz + (rng() - 0.5) * 300, r: 30 + rng() * 60, y: 28 + rng() * 30, sp: (0.2 + rng() * 0.25) * (rng() < 0.5 ? 1 : -1), ph: rng() * TAU, i }));
    const dir = new THREE.Vector3();
    flock(ctx, {
      count: birds.length,
      parts: { body, wings, flap: 0.8, flapRate: 11 },
      path(i, t, m) {
        const bd = birds[i];
        const a = bd.ph + t * bd.sp;
        dir.set(Math.cos(a) * bd.sp, 0, -Math.sin(a) * bd.sp);
        m.copy(compose([bd.cx + Math.sin(a) * bd.r, bd.y + Math.sin(t * 0.9 + i) * 2, bd.cz + Math.cos(a) * bd.r], [0, Math.atan2(dir.x, dir.z), -bd.sp * 1.2], 1.4));
      },
    });
    const colorsB = ['#ff4f6e', '#3fd2ff', '#ffd23f', '#b06bff'];
    for (let c = 0; c < colorsB.length; c++) {
      const wingMat = mat(colorsB[c], { doubleSide: true, emissive: colorsB[c], emissiveIntensity: 0.25 });
      const pts = scatter(N(10), { minClear: 1, maxDist: 30 });
      flock(ctx, {
        count: pts.length,
        parts: { body: [part(smallSphere, mat('#222'), [0, 0, 0], [0, 0, 0], [0.04, 0.04, 0.18])], wings: [part(flowerHead, wingMat, [0.18, 0, 0], [0, 0, 0], 0.22)], flap: 1.1, flapRate: 18 },
        path(i, t, m) {
          const p = pts[i];
          const a = t * 0.6 + i * 2.1;
          m.copy(compose([p.x + Math.sin(a) * 3, p.y + 1.4 + Math.sin(t * 2.3 + i) * 0.5, p.z + Math.cos(a * 1.3) * 3], [0, a, 0], 1));
        },
      });
    }
  }

  // Lily pads and lotus flowers on the lake, crocodiles peeking out of the river.
  const water = ctx.water;
  if (water?.lakes?.length) {
    const lake = water.lakes[0];
    const padGeo = new THREE.CircleGeometry(1, 18, 0.3, TAU - 0.6);
    padGeo.rotateX(-Math.PI / 2);
    const pads = [];
    for (let i = 0; i < N(60); i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * (lake.r - 3);
      pads.push({ x: lake.x + Math.cos(a) * r, y: -1.22, z: lake.z + Math.sin(a) * r });
    }
    add(prefab([part(padGeo, mat('#3f9c3a', { doubleSide: true, roughness: 0.5 }), [0, 0, 0], [0, 0, 0], 1, { castShadow: false })]), pads, 0.7, 1.8, { shadows: false });
    add(prefab([part(flowerHead6, mat('#ff8fc7', { doubleSide: true, emissive: '#5a1030', emissiveIntensity: 0.3 }), [0, 0.15, 0], [0, 0, 0], 0.5, { castShadow: false }), part(smallSphere, mat('#ffe27a'), [0, 0.25, 0], [0, 0, 0], 0.12)]), pads.filter((p, i) => i % 4 === 0), 0.8, 1.2, { shadows: false });
  }
  if (water?.river?.length) {
    const batch = new StaticBatch();
    const skin = mat('#4e7d3a', { roughness: 0.6 });
    const [x0, z0, x1, z1] = water.river[0];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    for (const t of [40, 70, 105]) {
      const x = x0 + dx * t + -dz * (rng() - 0.5) * 8;
      const z = z0 + dz * t + dx * (rng() - 0.5) * 8;
      const yaw = Math.atan2(dx, dz) + (rng() - 0.5) * 2;
      const root = new THREE.Group();
      root.position.set(x, -1.45, z);
      root.rotation.y = yaw;
      root.add(new THREE.Mesh(geo.rbox(1.1, 0.5, 3.2, 0.24), skin));
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(midSphere, skin);
        eye.position.set(sx * 0.35, 0.35, -0.9);
        eye.scale.setScalar(0.26);
        root.add(eye);
        const pupil = new THREE.Mesh(smallSphere, mat('#ffe14a', { emissive: '#3a3000', emissiveIntensity: 0.4 }));
        pupil.position.set(sx * 0.35, 0.42, -0.7);
        pupil.scale.setScalar(0.12);
        root.add(pupil);
        const nostril = new THREE.Mesh(smallSphere, mat('#2d4a22'));
        nostril.position.set(sx * 0.18, 0.25, 1.45);
        nostril.scale.setScalar(0.08);
        root.add(nostril);
      }
      batch.addObject(root);
    }
    group.add(batch.build());
    waterfall(ctx, x0, z0, dx, dz);
  }

  // Huts on stilts and totem poles.
  hutsAndTotems(ctx);
  volcano(ctx);
  distantHills(ctx, ['#3c7f3a', '#356f35', '#4a8a3f'], 0.9);
}

function waterfall(ctx, x0, z0, dx, dz) {
  const { group, rng } = ctx;
  const dist = 150;
  const cx = x0 + dx * dist;
  const cz = z0 + dz * dist;
  const yaw = Math.atan2(dx, dz);
  const batch = new StaticBatch();
  const rock = mat('#7d8270', { roughness: 0.95 });
  const moss = mat('#4f8a3a', { roughness: 0.95 });
  for (let i = 0; i < 16; i++) {
    const side = (i / 15 - 0.5) * 60;
    const h = 10 + Math.abs(side) * 0.4 + rng() * 6;
    const m = compose([cx + -dz * side + dx * (rng() * 4), h / 2 - 4, cz + dx * side + dz * (rng() * 4)], [0, rng() * TAU, 0], [8 + rng() * 5, h, 7 + rng() * 4]);
    batch.add(geo.blob(60 + i, 0.18, 2), rock, m);
    batch.add(geo.blob(80 + i, 0.15, 1), moss, compose([cx + -dz * side, h - 4, cz + dx * side], [0, rng(), 0], [7, 2, 6]));
  }
  group.add(batch.build());
  const tex = stripeTexture('#e9f8ff', '#9fd8f2', 10);
  tex.repeat.set(3, 2);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(16, 20, 1, 1), new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.88, roughness: 0.2, emissive: '#bfefff', emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  fall.position.set(cx - dx * 4.2, 5.5, cz - dz * 4.2);
  fall.rotation.y = yaw + Math.PI;
  group.add(fall);
  const foamMat = glow('#ffffff', 0.55, false);
  const foam = animatedPrefab(prefab([part(smallSphere, foamMat)]), 24, (i, t, m) => {
    const ph = (t * 0.8 + i / 24) % 1;
    const side = ((i * 7) % 24) / 24 - 0.5;
    m.copy(compose([cx - dx * 6 + -dz * side * 15, -2 + ph * 3, cz - dz * 6 + dx * side * 15], [0, 0, 0], 1 + ph * 1.6));
  });
  group.add(foam.group);
  ctx.animated.push((t) => {
    tex.offset.y = t * 1.6;
    foam.update(t);
  });
}

function hutsAndTotems(ctx) {
  const { group, track, rng } = ctx;
  const batch = new StaticBatch();
  const wood = mat('#8b5a2b', { roughness: 0.85 });
  const straw = mat('#d9b35b', { roughness: 0.95 });
  const ruins = track.props.find((p) => p.type === 'ruins');
  for (let i = 0; i < 4; i++) {
    const f = track.frameAt(track.wrapS((ruins?.s0 ?? 0) + 60 + i * 140));
    const side = i % 2 ? 1 : -1;
    const lat = side * (f.hw + 22 + rng() * 10);
    const g = new THREE.Group();
    g.position.set(f.x + f.nx * lat, ctx.ground(f.x + f.nx * lat, f.z + f.nz * lat), f.z + f.nz * lat);
    g.rotation.y = f.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (const [x, z] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) {
      const leg = new THREE.Mesh(thinCyl, wood);
      leg.position.set(x, 1.5, z);
      leg.scale.set(0.18, 3, 0.18);
      g.add(leg);
    }
    const floor = new THREE.Mesh(geo.rbox(4.6, 0.3, 4.6, 0.1), wood);
    floor.position.y = 3;
    g.add(floor);
    const walls = new THREE.Mesh(geo.rbox(3.8, 2.4, 3.8, 0.2), mat('#c69a5c', { roughness: 0.9 }));
    walls.position.y = 4.3;
    g.add(walls);
    const roof = new THREE.Mesh(geo.cone(16), straw);
    roof.position.y = 6.6;
    roof.scale.set(3.6, 2.6, 3.6);
    g.add(roof);
    const door = new THREE.Mesh(geo.rbox(1.1, 1.7, 0.1, 0.05), mat('#3b2412'));
    door.position.set(0, 4, 1.92);
    g.add(door);
    batch.addObject(g);
  }
  if (ruins) {
    const tex = canvasTexture(64, 256, (gg, w, h) => {
      gg.fillStyle = '#9b5e2e';
      gg.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        gg.fillStyle = ['#c0392b', '#2e86c1', '#27ae60', '#f4d03f'][i];
        gg.fillRect(0, i * 64 + 6, w, 10);
        gg.fillStyle = '#1b1b1b';
        gg.fillRect(14, i * 64 + 26, 10, 10);
        gg.fillRect(40, i * 64 + 26, 10, 10);
        gg.fillRect(18, i * 64 + 44, 28, 6);
      }
    }, { repeat: true });
    const totem = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const f = track.frameAt(track.wrapS(ruins.s0 + (i - 1.5) * 16));
      const side = i % 2 ? 1 : -1;
      const lat = side * (f.hw + 7);
      const g = new THREE.Group();
      g.position.set(f.x + f.nx * lat, f.y, f.z + f.nz * lat);
      g.rotation.y = f.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
      const pole = new THREE.Mesh(geo.cyl(14), totem);
      pole.position.y = 3;
      pole.scale.set(0.8, 6, 0.8);
      g.add(pole);
      const wings = new THREE.Mesh(geo.rbox(4, 0.5, 0.3, 0.12), mat('#e67e22'));
      wings.position.y = 5.2;
      g.add(wings);
      const top = new THREE.Mesh(geo.cone(14), mat('#c0392b'));
      top.position.y = 6.6;
      top.scale.set(0.9, 1.2, 0.9);
      g.add(top);
      batch.addObject(g);
    }
  }
  group.add(batch.build());
}

function volcano(ctx) {
  const { group } = ctx;
  const b = ctx.bounds;
  const rad = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 420;
  const a = 2.3;
  const x = b.cx + Math.cos(a) * rad;
  const z = b.cz + Math.sin(a) * rad;
  const g = new THREE.Group();
  g.position.set(x, -10, z);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(34, 190, 170, 48, 4), mat('#6b5a4c', { roughness: 0.95 }));
  cone.position.y = 85;
  g.add(cone);
  const green = new THREE.Mesh(new THREE.CylinderGeometry(150, 205, 50, 48), mat('#3f7a35', { roughness: 0.95 }));
  green.position.y = 25;
  g.add(green);
  const lava = new THREE.Mesh(new THREE.CircleGeometry(30, 32), glow('#ff7a1a'));
  lava.rotation.x = -Math.PI / 2;
  lava.position.y = 169;
  g.add(lava);
  const stream = new THREE.Mesh(new THREE.PlaneGeometry(10, 120), glow('#ff6a00', 0.9));
  stream.position.set(0, 110, 120);
  stream.rotation.x = -0.75;
  g.add(stream);
  group.add(g);
  // Smoke rising from the crater.
  const dot = softDotTexture();
  const puffs = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#8c8580', transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
    g.add(sp);
    puffs.push(sp);
  }
  ctx.animated.push((t) => {
    puffs.forEach((sp, i) => {
      const ph = (t * 0.05 + i / puffs.length) % 1;
      sp.position.set(Math.sin(i * 3 + t * 0.2) * 12 + ph * 40, 175 + ph * 160, Math.cos(i * 2) * 10);
      sp.scale.setScalar(40 + ph * 120);
      sp.material.opacity = 0.55 * (1 - ph);
    });
  });
}

function distantHills(ctx, colors, scale = 1) {
  const { group, rng } = ctx;
  const b = ctx.bounds;
  const rad = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 300;
  const batch = new StaticBatch();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rng() * 0.15;
    const r = rad + rng() * 120;
    const w = (110 + rng() * 90) * scale;
    batch.add(geo.blob(100 + i, 0.12, 2), mat(colors[i % colors.length], { roughness: 1 }), compose([b.cx + Math.cos(a) * r, -12, b.cz + Math.sin(a) * r], [0, rng() * TAU, 0], [w, (40 + rng() * 50) * scale, w * 0.8]));
  }
  group.add(batch.build({ shadows: false }));
}

// ---- arctic -------------------------------------------------------------------------------------

export function arcticDecor(ctx) {
  const { group, rng, scatter, track } = ctx;
  const { N, add } = helpers(ctx);
  const snow = mat('#f6faff', { roughness: 0.75 });
  const trunk = mat('#5b3d26', { roughness: 0.9 });
  const needles = mat('#ffffff', { roughness: 0.85 });

  // Snowy pines in three heights.
  for (let v = 0; v < 3; v++) {
    const layers = 4 + v;
    const parts = [part(thinCyl, trunk, [0, 0.9, 0], [0, 0, 0], [0.35, 1.8, 0.35])];
    for (let i = 0; i < layers; i++) {
      const y = 2.2 + i * 1.75;
      const r = 2.8 - i * (2.1 / layers);
      parts.push(part(geo.cone(16), needles, [0, y, 0], [0, i, 0], [r, 2.6, r], { colorize: true }));
      parts.push(part(geo.cone(16), snow, [0, y + 0.55, 0], [0, i, 0], [r * 0.82, 1.5, r * 0.82]));
    }
    add(prefab(parts), scatter(N(140), { minClear: 4.5 }), 0.8, 1.7, { colors: ['#1f5a45', '#245f4a', '#1a4f3d', '#2a6a50'] });
  }

  // Frosty birches.
  {
    const bark = new THREE.MeshStandardMaterial({ map: birchTexture(), roughness: 0.8 });
    const parts = [part(taperedTube([[0, -0.3, 0], [0.2, 3, 0], [0, 7, 0.1]], 0.3, 0.15, 8, 6), bark)];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      parts.push(part(taperedTube([[0, 3.5 + i * 0.8, 0], [Math.sin(a) * 1.2, 4.8 + i * 0.8, Math.cos(a) * 1.2], [Math.sin(a) * 1.8, 5.8 + i * 0.7, Math.cos(a) * 1.8]], 0.1, 0.04, 5, 4), bark));
    }
    for (const [x, y, z, s] of [[0, 7.2, 0, 1.8], [1.4, 6.4, 0.6, 1.3], [-1.2, 6.6, -0.7, 1.4]]) parts.push(part(geo.blob(y * 3, 0.2, 1), mat('#e6f2ff', { roughness: 0.6, opacity: 0.92 }), [x, y, z], [0, 0, 0], s));
    add(prefab(parts), scatter(N(50), { minClear: 5 }), 0.8, 1.3);
  }

  // Snowmen everywhere: different hats, scarves and arm poses.
  snowmen(ctx, N);

  // Rocks with snow on top, ice crystals.
  add(prefab([part(geo.blob(70, 0.2, 2), mat('#6f7c8f', { roughness: 0.9 }), [0, 0.5, 0], [0, 0, 0], [1.5, 1, 1.3]), part(geo.blob(71, 0.12, 1), snow, [0, 1.15, 0], [0, 0, 0], [1.3, 0.35, 1.15])]), scatter(N(70), { minClear: 2 }), 0.6, 2);
  const crystal = mat('#9fe8ff', { emissive: '#3ab8ff', emissiveIntensity: 0.7, roughness: 0.15, opacity: 0.85, flat: true });
  const crystal2 = mat('#e0b8ff', { emissive: '#9a5bff', emissiveIntensity: 0.6, roughness: 0.15, opacity: 0.85, flat: true });
  add(prefab([part(geo.octa(), crystal, [0, 1.6, 0], [0, 0, 0.2], [0.6, 1.8, 0.6]), part(geo.octa(), crystal, [0.6, 1, 0.3], [0.3, 0, -0.4], [0.4, 1.1, 0.4]), part(geo.octa(), crystal2, [-0.5, 0.8, -0.2], [-0.3, 0, 0.5], [0.35, 0.9, 0.35])]), scatter(N(60), { minClear: 6, maxDist: 70 }), 0.8, 2);

  // Lanterns along the road (it is night up here).
  const lamps = besideTrack(track, 24, 1.3, 5);
  {
    const iron = mat('#2b2f3a', { roughness: 0.5, metalness: 0.4 });
    const parts = [
      part(thinCyl, iron, [0, 1.4, 0], [0, 0, 0], [0.08, 2.8, 0.08]),
      part(geo.rbox(0.5, 0.65, 0.5, 0.08), iron, [0, 3.05, 0]),
      part(midSphere, glow('#ffd68a'), [0, 3.05, 0], [0, 0, 0], 0.22),
      part(midSphere, glow('#ffb347', 0.3, true), [0, 3.05, 0], [0, 0, 0], 0.9, { castShadow: false }),
    ];
    group.add(instancedPrefab(prefab(parts), lamps.map((p) => compose([p.x, p.y, p.z], [0, p.heading, 0], 1))));
  }

  cornerSigns(ctx, { fg: '#ffffff', bg: '#2f6fd6', post: mat('#e0443a') });
  penguins(ctx, N);
  arcticAnimals(ctx);
  cabins(ctx);
  christmasTree(ctx);
  iceArches(ctx);
  skiLift(ctx);
  mountains(ctx);
}

function snowmen(ctx, N) {
  const { scatter } = ctx;
  const { add } = helpers(ctx);
  const snow = mat('#f8fbff', { roughness: 0.8 });
  const coal = mat('#1b1b1f', { roughness: 0.5 });
  const carrot = mat('#ff8a2a', { roughness: 0.6 });
  const stick = mat('#6b4524', { roughness: 0.9 });
  const cloth = mat('#ffffff', { roughness: 0.85 });
  const black = mat('#222226', { roughness: 0.6 });
  const SCARF = ['#e0443a', '#2f6fd6', '#2eb872', '#ffb400', '#c056e0', '#ff6fa8'];
  const base = (pose) => {
    const parts = [
      part(midSphere, snow, [0, 1, 0], [0, 0, 0], 1.05),
      part(midSphere, snow, [0, 2.35, 0], [0, 0, 0], 0.75),
      part(midSphere, snow, [0, 3.4, 0], [0, 0, 0], 0.52),
      part(geo.cone(10), carrot, [0, 3.38, 0.62], [Math.PI / 2, 0, 0], [0.09, 0.55, 0.09]),
      part(cheapTorus, cloth, [0, 2.95, 0], [Math.PI / 2, 0, 0], [0.56, 0.56, 0.7], { colorize: true }),
      part(geo.rbox(0.26, 0.7, 0.08, 0.04), cloth, [0.3, 2.55, 0.45], [0.2, 0, 0.15], 1, { colorize: true }),
    ];
    for (const sx of [-1, 1]) parts.push(part(smallSphere, coal, [sx * 0.18, 3.55, 0.44], [0, 0, 0], 0.06));
    for (let i = 0; i < 3; i++) parts.push(part(smallSphere, coal, [0, 2.55 - i * 0.28, 0.72 - Math.abs(i - 1) * 0.04], [0, 0, 0], 0.07));
    for (let i = 0; i < 5; i++) parts.push(part(smallSphere, coal, [Math.sin((i - 2) * 0.28) * 0.3, 3.2 - Math.abs(i - 2) * 0.04 + 0.08, 0.45], [0, 0, 0], 0.04));
    const arms = pose === 0 ? [[-1, 0.5], [1, 0.5]] : pose === 1 ? [[-1, 0.5], [1, -0.9]] : [[-1, -0.8], [1, -0.8]];
    for (const [sx, up] of arms) {
      parts.push(part(thinCyl, stick, [sx * 1.0, 2.55 + (up < 0 ? 0.35 : 0), 0], [0, 0, sx * (Math.PI / 2 - (up < 0 ? -0.6 : 0.4))], [0.05, 1.2, 0.05]));
    }
    return parts;
  };
  const hats = [
    [part(geo.cyl(14), black, [0, 4.15, 0], [0, 0, 0], [0.36, 0.7, 0.36]), part(geo.cyl(16), black, [0, 3.82, 0], [0, 0, 0], [0.58, 0.06, 0.58])],
    [part(lowHemi, cloth, [0, 3.72, 0], [0, 0, 0], [0.5, 0.45, 0.5], { colorize: true }), part(smallSphere, mat('#ffffff'), [0, 4.2, 0], [0, 0, 0], 0.15)],
    [part(geo.tapered(1.3, 14), mat('#9aa3b5', { metalness: 0.4, roughness: 0.4 }), [0, 4.05, 0], [0.15, 0, 0], [0.42, 0.6, 0.42])],
  ];
  for (let v = 0; v < 6; v++) {
    const parts = [...base(v % 3), ...hats[v % 3]];
    add(prefab(parts), scatter(N(8), { minClear: 3, maxDist: 45 }), 0.75, 1.25, { colors: SCARF });
  }
  // A few big snowmen standing further out.
  add(prefab([...base(0), ...hats[0]]), scatter(N(5), { minClear: 20, maxDist: 120 }), 2.4, 3.2, { colors: SCARF });
  // Piles of snowballs.
  add(prefab([part(midSphere, snow, [0, 0.4, 0], [0, 0, 0], 0.45), part(midSphere, snow, [0.7, 0.4, 0.2], [0, 0, 0], 0.45), part(midSphere, snow, [0.35, 0.4, 0.75], [0, 0, 0], 0.45), part(midSphere, snow, [0.35, 1.0, 0.3], [0, 0, 0], 0.45)]), scatter(N(30), { minClear: 1.5, maxDist: 40 }), 0.8, 1.2);
}

function penguins(ctx, N) {
  const { scatter, rng, group } = ctx;
  const blackM = mat('#1e2433', { roughness: 0.5 });
  const white = mat('#f4f6fa', { roughness: 0.6 });
  const orange = mat('#ff9a1f', { roughness: 0.5 });
  const parts = [
    part(midSphere, blackM, [0, 0.75, 0], [0, 0, 0], [0.5, 0.75, 0.45]),
    part(midSphere, white, [0, 0.7, 0.15], [0, 0, 0], [0.4, 0.62, 0.36]),
    part(midSphere, blackM, [0, 1.55, 0.02], [0, 0, 0], 0.33),
    part(midSphere, white, [0, 1.5, 0.2], [0, 0, 0], [0.24, 0.2, 0.18]),
    part(geo.cone(8), orange, [0, 1.5, 0.42], [Math.PI / 2, 0, 0], [0.08, 0.25, 0.06]),
    part(smallSphere, mat('#111'), [0.12, 1.62, 0.28], [0, 0, 0], 0.05),
    part(smallSphere, mat('#111'), [-0.12, 1.62, 0.28], [0, 0, 0], 0.05),
    part(smallSphere, orange, [0.18, 0.04, 0.15], [0, 0, 0], [0.14, 0.05, 0.22]),
    part(smallSphere, orange, [-0.18, 0.04, 0.15], [0, 0, 0], [0.14, 0.05, 0.22]),
    part(smallSphere, blackM, [0.5, 0.85, 0], [0, 0, -0.35], [0.1, 0.45, 0.22]),
    part(smallSphere, blackM, [-0.5, 0.85, 0], [0, 0, 0.35], [0.1, 0.45, 0.22]),
  ];
  const colonies = scatter(N(7), { minClear: 4, maxDist: 40 });
  const birds = [];
  for (const c of colonies) {
    const n = 4 + Math.floor(rng() * 5);
    for (let i = 0; i < n; i++) birds.push({ x: c.x + (rng() - 0.5) * 7, y: c.y, z: c.z + (rng() - 0.5) * 7, yaw: rng() * TAU, ph: rng() * TAU, walk: rng() < 0.4, s: 0.8 + rng() * 0.5 });
  }
  if (!birds.length) return;
  const anim = animatedPrefab(prefab(parts), birds.length, (i, t, m) => {
    const b = birds[i];
    const wob = Math.sin(t * 7 + b.ph) * 0.14;
    let x = b.x;
    let z = b.z;
    let yaw = b.yaw + Math.sin(t * 0.3 + b.ph) * 0.6;
    if (b.walk) {
      const a = t * 0.25 + b.ph;
      x += Math.sin(a) * 2.5;
      z += Math.cos(a) * 2.5;
      yaw = a + Math.PI / 2;
    }
    m.copy(compose([x, b.y + Math.abs(Math.sin(t * 7 + b.ph)) * 0.08, z], [0, yaw, wob], b.s));
  });
  group.add(anim.group);
  ctx.animated.push((t) => anim.update(t));
}

function arcticAnimals(ctx) {
  const { group, scatter, rng } = ctx;
  const batch = new StaticBatch();
  const fur = mat('#f3f1e8', { roughness: 0.85 });
  const nose = mat('#1b1b1f', { roughness: 0.4 });
  for (const p of scatter(4, { minClear: 8, maxDist: 70 })) {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = rng() * TAU;
    const body = new THREE.Mesh(midSphere, fur);
    body.position.y = 1.3;
    body.scale.set(1.1, 1, 1.9);
    g.add(body);
    const head = new THREE.Mesh(midSphere, fur);
    head.position.set(0, 1.9, 1.9);
    head.scale.set(0.6, 0.55, 0.7);
    g.add(head);
    const snout = new THREE.Mesh(midSphere, fur);
    snout.position.set(0, 1.75, 2.5);
    snout.scale.set(0.3, 0.25, 0.32);
    g.add(snout);
    const tip = new THREE.Mesh(smallSphere, nose);
    tip.position.set(0, 1.82, 2.8);
    tip.scale.setScalar(0.1);
    g.add(tip);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(smallSphere, fur);
      ear.position.set(sx * 0.4, 2.4, 1.75);
      ear.scale.setScalar(0.18);
      g.add(ear);
      const eye = new THREE.Mesh(smallSphere, nose);
      eye.position.set(sx * 0.22, 2.05, 2.45);
      eye.scale.setScalar(0.06);
      g.add(eye);
      for (const z of [-1.1, 1.1]) {
        const leg = new THREE.Mesh(geo.cyl(10), fur);
        leg.position.set(sx * 0.6, 0.45, z);
        leg.scale.set(0.35, 0.9, 0.35);
        g.add(leg);
      }
    }
    batch.addObject(g);
  }
  // Reindeer.
  const brown = mat('#8a6240', { roughness: 0.85 });
  const antler = mat('#d9c7a6', { roughness: 0.7 });
  for (const p of scatter(4, { minClear: 10, maxDist: 90 })) {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = rng() * TAU;
    const body = new THREE.Mesh(midSphere, brown);
    body.position.y = 1.6;
    body.scale.set(0.7, 0.7, 1.4);
    g.add(body);
    const neck = new THREE.Mesh(geo.cyl(10), brown);
    neck.position.set(0, 2.2, 1.1);
    neck.rotation.x = 0.6;
    neck.scale.set(0.28, 1, 0.28);
    g.add(neck);
    const head = new THREE.Mesh(midSphere, brown);
    head.position.set(0, 2.7, 1.55);
    head.scale.set(0.3, 0.3, 0.5);
    g.add(head);
    for (const sx of [-1, 1]) {
      const a = new THREE.Mesh(taperedTube([[sx * 0.15, 2.9, 1.45], [sx * 0.6, 3.6, 1.2], [sx * 0.9, 4.1, 1.5]], 0.06, 0.03, 5, 4), antler);
      g.add(a);
      const a2 = new THREE.Mesh(taperedTube([[sx * 0.55, 3.5, 1.25], [sx * 0.5, 3.9, 1.7]], 0.04, 0.02, 5, 3), antler);
      g.add(a2);
      for (const z of [-0.9, 0.9]) {
        const leg = new THREE.Mesh(thinCyl, brown);
        leg.position.set(sx * 0.35, 0.6, z);
        leg.scale.set(0.12, 1.3, 0.12);
        g.add(leg);
      }
    }
    batch.addObject(g);
  }
  group.add(batch.build());
}

function cabins(ctx) {
  const { group, track, rng } = ctx;
  const batch = new StaticBatch();
  const logsTex = barkTexture('#8a5a33', '#4a2c16', true);
  logsTex.rotation = Math.PI / 2;
  logsTex.repeat.set(3, 3);
  const logs = new THREE.MeshStandardMaterial({ map: logsTex, roughness: 0.9 });
  const roofMat = mat('#7a3b2e', { roughness: 0.8 });
  const snow = mat('#f6faff', { roughness: 0.7 });
  const win = new THREE.MeshBasicMaterial({ map: windowTexture(), toneMapped: false });
  const chimneys = [];
  const lights = [];
  for (let i = 0; i < 5; i++) {
    const f = track.frameAt(track.wrapS(120 + i * (track.length / 5)));
    const side = i % 2 ? 1 : -1;
    const lat = side * (f.hw + 26 + rng() * 14);
    const x = f.x + f.nx * lat;
    const z = f.z + f.nz * lat;
    const g = new THREE.Group();
    g.position.set(x, ctx.ground(x, z) - 0.2, z);
    g.rotation.y = f.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const walls = new THREE.Mesh(geo.rbox(6, 3.4, 5, 0.25), logs);
    walls.position.y = 1.7;
    g.add(walls);
    for (const sx of [-1, 1]) {
      const roof = new THREE.Mesh(geo.rbox(7, 0.35, 3.6, 0.12), roofMat);
      roof.position.set(0, 4.3, sx * 1.35);
      roof.rotation.x = sx * 0.62;
      g.add(roof);
      const cap = new THREE.Mesh(geo.rbox(7.1, 0.3, 3.5, 0.14), snow);
      cap.position.set(0, 4.55, sx * 1.42);
      cap.rotation.x = sx * 0.62;
      g.add(cap);
    }
    const chim = new THREE.Mesh(geo.rbox(0.8, 2.2, 0.8, 0.1), mat('#7d7d86'));
    chim.position.set(1.8, 5, -0.8);
    g.add(chim);
    const door = new THREE.Mesh(geo.rbox(1.2, 2.1, 0.12, 0.05), mat('#4a2c16'));
    door.position.set(0, 1.05, 2.52);
    g.add(door);
    for (const wx of [-1.9, 1.9]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), win);
      w.position.set(wx, 1.9, 2.53);
      g.add(w);
    }
    batch.addObject(g);
    g.updateMatrixWorld(true);
    chimneys.push(new THREE.Vector3(1.8, 6.2, -0.8).applyMatrix4(g.matrixWorld));
    // String lights from the cabin towards the road.
    for (let k = 0; k < 10; k++) {
      const t = k / 9;
      lights.push({ x: lerp(x, f.x + f.nx * (side * (f.hw + 3)), t), y: g.position.y + 3.6 - Math.sin(t * Math.PI) * 1.2, z: lerp(z, f.z + f.nz * (side * (f.hw + 3)), t), c: k % 4 });
    }
  }
  group.add(batch.build());
  const colors = ['#ff4a4a', '#ffd23f', '#4ff0ff', '#7dff6a'];
  for (let c = 0; c < 4; c++) {
    const pts = lights.filter((l) => l.c === c);
    if (pts.length) group.add(instancedPrefab(prefab([part(smallSphere, glow(colors[c]), [0, 0, 0], [0, 0, 0], 0.16, { castShadow: false })]), pts.map((p) => compose([p.x, p.y, p.z])), { shadows: false }));
  }
  // Chimney smoke.
  const smoke = animatedPrefab(prefab([part(midSphere, mat('#c9ced8', { opacity: 0.55, roughness: 1, depthWrite: false }))]), chimneys.length * 6, (i, t, m) => {
    const c = chimneys[Math.floor(i / 6)];
    const ph = (t * 0.25 + (i % 6) / 6) % 1;
    m.copy(compose([c.x + ph * 3 + Math.sin(t + i) * 0.4, c.y + ph * 7, c.z + ph * 1.5], [0, 0, 0], 0.4 + ph * 1.4));
  });
  group.add(smoke.group);
  ctx.animated.push((t) => smoke.update(t));
}

function christmasTree(ctx) {
  const { group, track } = ctx;
  const f = track.frameAt(track.length - 30);
  const lat = -(f.hw + 14);
  const x = f.x + f.nx * lat;
  const z = f.z + f.nz * lat;
  const y = ctx.ground(x, z);
  const batch = new StaticBatch();
  const green = mat('#1f6b47', { roughness: 0.8 });
  const snow = mat('#f6faff');
  batch.add(thinCyl, mat('#5b3d26'), compose([x, y + 1.5, z], [0, 0, 0], [0.8, 3, 0.8]));
  for (let i = 0; i < 6; i++) {
    const r = 6.5 - i * 0.95;
    batch.add(geo.cone(20), green, compose([x, y + 4.5 + i * 2.6, z], [0, i, 0], [r, 4.2, r]));
    batch.add(geo.cone(20), snow, compose([x, y + 5.3 + i * 2.6, z], [0, i, 0], [r * 0.8, 2.4, r * 0.8]));
  }
  for (let i = 0; i < 5; i++) batch.add(geo.rbox(1.6, 1.3, 1.6, 0.15), mat(['#e0443a', '#2f6fd6', '#ffd23f', '#2eb872', '#c056e0'][i]), compose([x + Math.cos(i * 1.3) * 4, y + 0.65, z + Math.sin(i * 1.3) * 4], [0, i, 0], 1));
  group.add(batch.build());
  const colors = ['#ff4a4a', '#ffd23f', '#4ff0ff', '#ff7ac6', '#7dff6a'];
  const balls = [];
  for (let i = 0; i < 46; i++) {
    const h = (i / 46) * 15;
    const r = (6.2 - h * 0.38) * 0.95;
    const a = i * 2.4;
    balls.push({ p: [x + Math.cos(a) * r, y + 3.2 + h, z + Math.sin(a) * r], c: i % colors.length });
  }
  for (let c = 0; c < colors.length; c++) {
    const pts = balls.filter((b) => b.c === c).map((b) => compose(b.p, [0, 0, 0], 1));
    group.add(instancedPrefab(prefab([part(smallSphere, glow(colors[c]), [0, 0, 0], [0, 0, 0], 0.32, { castShadow: false })]), pts, { shadows: false }));
  }
  const star = new THREE.Mesh(geo.octa(), glow('#ffe066'));
  star.position.set(x, y + 21, z);
  star.scale.set(1, 1.5, 0.4);
  group.add(star);
  ctx.animated.push((t) => {
    star.rotation.y = t * 1.2;
  });
}

function iceArches(ctx) {
  const { group, track } = ctx;
  const lake = track.props.find((p) => p.type === 'lake');
  if (!lake) return;
  const ice = new THREE.MeshStandardMaterial({ color: '#bfefff', emissive: '#4aa8ff', emissiveIntensity: 0.4, roughness: 0.1, transparent: true, opacity: 0.6, depthWrite: false });
  for (const k of [0.15, 0.85]) {
    const f = track.frameAt(track.wrapS(lake.s0 + lake.len * k));
    const r = f.hw + 4;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r, 0.9, 12, 40, Math.PI), ice);
    arch.position.set(f.x, f.y, f.z);
    arch.rotation.y = f.heading; // spans across the road
    group.add(arch);
  }
}

function skiLift(ctx) {
  const { group, track } = ctx;
  const ramp = track.ramps[0];
  if (!ramp) return;
  const f = track.frameAt(track.wrapS(ramp.s0 - 20));
  const side = 1;
  const start = new THREE.Vector3(f.x + f.nx * side * (f.hw + 18), f.y, f.z + f.nz * side * (f.hw + 18));
  const dir = new THREE.Vector3(f.nx * side, 0, f.nz * side);
  const towers = 6;
  const span = 32;
  const batch = new StaticBatch();
  const steel = mat('#4a5568', { metalness: 0.5, roughness: 0.4 });
  const tops = [];
  for (let i = 0; i < towers; i++) {
    const p = start.clone().addScaledVector(dir, i * span);
    const gy = ctx.ground(p.x, p.z);
    const h = 9 + i * 4;
    batch.add(geo.cyl(10), steel, compose([p.x, gy + h / 2, p.z], [0, 0, 0], [0.35, h, 0.35]));
    batch.add(geo.rbox(4, 0.3, 0.4, 0.1), steel, compose([p.x, gy + h, p.z], [0, Math.atan2(dir.x, dir.z) + Math.PI / 2, 0], 1));
    tops.push(new THREE.Vector3(p.x, gy + h, p.z));
  }
  for (let i = 0; i < towers - 1; i++) {
    const a = tops[i];
    const b = tops[i + 1];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const cable = new THREE.Mesh(thinCyl, steel);
    cable.position.copy(mid);
    cable.scale.set(0.05, len, 0.05);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    batch.addObject(cable);
  }
  group.add(batch.build());
  const chairParts = prefab([
    part(thinCyl, steel, [0, -1, 0], [0, 0, 0], [0.04, 2, 0.04]),
    part(geo.rbox(1.6, 0.15, 0.7, 0.06), mat('#e0443a'), [0, -2, 0]),
    part(geo.rbox(1.6, 0.8, 0.12, 0.06), mat('#e0443a'), [0, -1.6, -0.32]),
  ]);
  const count = 10;
  const total = (towers - 1) * span;
  const chairs = animatedPrefab(chairParts, count, (i, t, m) => {
    const u = ((t * 3 + (i / count) * total * 2) % (total * 2));
    const d = u < total ? u : total * 2 - u;
    const seg = Math.min(towers - 2, Math.floor(d / span));
    const k = (d - seg * span) / span;
    const p = tops[seg].clone().lerp(tops[seg + 1], k);
    m.copy(compose([p.x, p.y - 0.2, p.z], [0, Math.atan2(dir.x, dir.z), Math.sin(t * 1.5 + i) * 0.05], 1));
  });
  group.add(chairs.group);
  ctx.animated.push((t) => chairs.update(t));
}

function mountains(ctx) {
  const { group, rng } = ctx;
  const b = ctx.bounds;
  const rad = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 240;
  const batch = new StaticBatch();
  const rock = mat('#4a5a78', { roughness: 0.95 });
  const rock2 = mat('#3a4766', { roughness: 0.95 });
  const snow = mat('#eef4ff', { roughness: 0.8 });
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 20 : 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng() * 0.2 + ring * 0.1;
      const r = rad + ring * 220 + rng() * 120;
      const h = (120 + rng() * 140) * (ring ? 1.5 : 1);
      const w = (90 + rng() * 70) * (ring ? 1.4 : 1);
      const x = b.cx + Math.cos(a) * r;
      const z = b.cz + Math.sin(a) * r;
      const yaw = rng() * Math.PI;
      batch.add(geo.cone(24), ring ? rock2 : rock, compose([x, h / 2 - 5, z], [0, yaw, 0], [w, h, w]));
      batch.add(geo.cone(24), snow, compose([x, h - h * 0.21 - 4.5, z], [0, yaw, 0], [w * 0.43, h * 0.43, w * 0.43]));
    }
  }
  group.add(batch.build({ shadows: false }));
}

// ---- space -------------------------------------------------------------------------------------

export function spaceDecor(ctx) {
  const { group, track, rng } = ctx;
  const b = ctx.bounds;
  const { N } = helpers(ctx);

  // Asteroids drifting round the track (not on it).
  const rocks = [0, 1, 2].map((i) => prefab([part(geo.blob(200 + i, 0.25, 2), mat('#ffffff', { roughness: 0.9 }), [0, 0, 0], [0, 0, 0], 1, { colorize: true })]));
  const data = [];
  for (let t = 0; t < 6000 && data.length < N(240); t++) {
    const x = b.minX - 220 + rng() * (b.maxX - b.minX + 440);
    const z = b.minZ - 220 + rng() * (b.maxZ - b.minZ + 440);
    const y = -80 + rng() * 140;
    const p = track.project(x, z, -1);
    if (Math.abs(p.lateral) < p.hw + 20 && Math.abs(y - p.cy) < 28) continue;
    data.push({ x, y, z, s: 1 + rng() * rng() * 10, rx: rng() * 6, ry: rng() * 6, sx: (rng() - 0.5) * 0.6, sy: (rng() - 0.5) * 0.6, v: data.length % 3 });
  }
  const c = new THREE.Color();
  for (let v = 0; v < 3; v++) {
    const list = data.filter((d) => d.v === v);
    if (!list.length) continue;
    const a = animatedPrefab(rocks[v], list.length, (i, t, m) => {
      const d = list[i];
      m.copy(compose([d.x, d.y + Math.sin(t * 0.2 + i) * 1.5, d.z], [d.rx + t * d.sx, d.ry + t * d.sy, 0], d.s));
    });
    for (const { im } of a.meshes) {
      list.forEach((d, i) => im.setColorAt(i, c.setHSL(0.68 + rng() * 0.12, 0.18, 0.32 + rng() * 0.25)));
    }
    group.add(a.group);
    ctx.animated.push((t) => a.update(t));
  }

  cornerSigns(ctx, { fg: '#4ff0ff', bg: 'rgba(40,0,80,0.6)', post: mat('#9aa0c8'), holo: true });
  ufos(ctx);
  satellites(ctx);
  rockets(ctx);
  floatingIslands(ctx);
  billboards(ctx);
  astronaut(ctx);
}

function ufos(ctx) {
  const { group, rng, track } = ctx;
  const b = ctx.bounds;
  const hull = mat('#c8ccd8', { metalness: 0.7, roughness: 0.25 });
  const parts = [
    part(midSphere, hull, [0, 0, 0], [0, 0, 0], [3, 0.6, 3]),
    part(lowHemi, mat('#8ff3ff', { opacity: 0.55, roughness: 0.05, metalness: 0.2, emissive: '#1d6fb0', emissiveIntensity: 0.4 }), [0, 0.3, 0], [0, 0, 0], [1.3, 1.1, 1.3]),
    part(cheapTorus, glow('#ff4fd8'), [0, -0.05, 0], [Math.PI / 2, 0, 0], [2.95, 2.95, 1]),
    part(midSphere, glow('#7dff6a', 0.35, true), [0, -0.5, 0], [0, 0, 0], [1.6, 0.3, 1.6], { castShadow: false }),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    parts.push(part(smallSphere, glow(i % 2 ? '#ffd23f' : '#4ff0ff'), [Math.cos(a) * 2.5, -0.15, Math.sin(a) * 2.5], [0, 0, 0], 0.18, { castShadow: false }));
  }
  const list = [];
  for (let i = 0; i < 7; i++) {
    const s = rng() * track.length;
    const f = track.frameAt(s);
    const side = rng() < 0.5 ? -1 : 1;
    list.push({ s, side, off: f.hw + 14 + rng() * 25, h: 8 + rng() * 14, sp: 6 + rng() * 8, ph: rng() * TAU, orbit: i >= 4, cx: b.cx, cz: b.cz, r: 120 + rng() * 120 });
  }
  const anim = animatedPrefab(prefab(parts), list.length, (i, t, m) => {
    const u = list[i];
    if (u.orbit) {
      const a = u.ph + t * 0.12;
      m.copy(compose([u.cx + Math.cos(a) * u.r, 40 + Math.sin(t * 0.5 + i) * 8, u.cz + Math.sin(a) * u.r], [Math.sin(t + i) * 0.15, t * 2, 0], 1.3));
    } else {
      const f = track.frameAt(u.s + Math.sin(t * 0.2 + u.ph) * 20);
      const lat = u.side * u.off;
      m.copy(compose([f.x + f.nx * lat, f.y + u.h + Math.sin(t * 1.3 + i) * 1.5, f.z + f.nz * lat], [Math.sin(t * 0.8 + i) * 0.12, t * 1.5, Math.cos(t * 0.7 + i) * 0.12], 1));
    }
  });
  group.add(anim.group);
  ctx.animated.push((t) => anim.update(t));
}

function satellites(ctx) {
  const { group, rng, track } = ctx;
  const gold = mat('#d9a441', { metalness: 0.7, roughness: 0.3 });
  const panelTex = canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#1b3a8a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7fb2ff';
    g.lineWidth = 2;
    for (let x = 0; x <= w; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y <= h; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
  });
  const panel = new THREE.MeshStandardMaterial({ map: panelTex, metalness: 0.5, roughness: 0.3, emissive: '#10204a', emissiveIntensity: 0.4 });
  const pf = prefab([
    part(geo.rbox(1.6, 1.6, 2.2, 0.2), gold),
    part(geo.rbox(5, 0.08, 1.8, 0.03), panel, [3.4, 0, 0]),
    part(geo.rbox(5, 0.08, 1.8, 0.03), panel, [-3.4, 0, 0]),
    part(lowHemi, mat('#e8e8ee', { metalness: 0.3, roughness: 0.3, doubleSide: true }), [0, 1.2, 0.4], [0.5, 0, 0], [0.9, 0.4, 0.9]),
    part(midSphere, glow('#ff4a4a'), [0, 0.9, -1.2], [0, 0, 0], 0.15, { castShadow: false }),
  ]);
  const list = [];
  for (let i = 0; i < 6; i++) {
    const f = track.frameAt(rng() * track.length);
    const side = rng() < 0.5 ? -1 : 1;
    const lat = side * (f.hw + 18 + rng() * 30);
    list.push({ x: f.x + f.nx * lat, y: f.y + 12 + rng() * 20, z: f.z + f.nz * lat, sp: (rng() - 0.5) * 0.4, ph: rng() * TAU });
  }
  const anim = animatedPrefab(pf, list.length, (i, t, m) => {
    const s = list[i];
    m.copy(compose([s.x, s.y + Math.sin(t * 0.4 + s.ph) * 1.5, s.z], [0.3, s.ph + t * s.sp, 0.2], 1));
  });
  group.add(anim.group);
  ctx.animated.push((t) => anim.update(t));
}

function rockets(ctx) {
  const { group } = ctx;
  const b = ctx.bounds;
  // Wide end at the nozzle, tip trailing behind.
  const flameGeo = new THREE.ConeGeometry(1, 1, 12);
  flameGeo.rotateX(Math.PI);
  flameGeo.translate(0, -0.5, 0);
  const pf = prefab([
    part(geo.capsule(3), mat('#f4f4f8', { metalness: 0.2, roughness: 0.35 }), [0, 0, 0], [0, 0, 0], [1, 1, 1]),
    part(geo.cone(16), mat('#e0443a'), [0, 3.1, 0], [0, 0, 0], [1, 1.6, 1]),
    part(midSphere, mat('#4ff0ff', { emissive: '#1d6fb0', emissiveIntensity: 0.7 }), [0, 1, 0.9], [0, 0, 0], 0.35),
    part(geo.rbox(0.15, 1.6, 1.4, 0.05), mat('#e0443a'), [0.9, -1.8, 0]),
    part(geo.rbox(0.15, 1.6, 1.4, 0.05), mat('#e0443a'), [-0.9, -1.8, 0]),
    part(flameGeo, glow('#ffb347', 0.9, true), [0, -2.5, 0], [0, 0, 0], [0.7, 3.5, 0.7], { castShadow: false }),
    part(flameGeo, glow('#fff1a8', 0.9, true), [0, -2.5, 0], [0, 0, 0], [0.35, 2.2, 0.35], { castShadow: false }),
  ]);
  const r = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 60;
  const anim = animatedPrefab(pf, 2, (i, t, m) => {
    const a = t * (i ? -0.09 : 0.07) + i * 3;
    const x = b.cx + Math.cos(a) * r * (i ? 0.8 : 1.1);
    const z = b.cz + Math.sin(a) * r * (i ? 0.8 : 1.1);
    const y = 30 + i * 25 + Math.sin(t * 0.3 + i) * 10;
    // Nose along the direction of travel.
    const dx = -Math.sin(a) * (i ? -1 : 1);
    const dz = Math.cos(a) * (i ? -1 : 1);
    m.copy(compose([x, y, z], [Math.PI / 2, Math.atan2(dx, dz), 0], 1.6));
  });
  group.add(anim.group);
  ctx.animated.push((t) => anim.update(t));
}

function floatingIslands(ctx) {
  const { group, rng, track } = ctx;
  const rock = mat('#5b4f78', { roughness: 0.9 });
  const top = mat('#3fbf8f', { roughness: 0.8 });
  const stalk = mat('#b6ffde', { roughness: 0.6 });
  const bulbCols = ['#ff4fd8', '#4ff0ff', '#ffd23f', '#7dff6a'];
  const crystal = mat('#c9a7ff', { emissive: '#8a4fff', emissiveIntensity: 0.8, roughness: 0.15, flat: true });
  const islands = [];
  for (let i = 0; i < 8; i++) {
    const f = track.frameAt((i / 8) * track.length + rng() * 40);
    const side = i % 2 ? 1 : -1;
    const lat = side * (f.hw + 26 + rng() * 30);
    const g = new THREE.Group();
    const batch = new StaticBatch();
    const s = 5 + rng() * 6;
    batch.add(geo.blob(300 + i, 0.2, 2), rock, compose([0, -s * 0.5, 0], [0, 0, 0], [s, s * 1.1, s]));
    batch.add(geo.cyl(24), top, compose([0, 0.1, 0], [0, 0, 0], [s * 0.95, 0.5, s * 0.95]));
    for (let k = 0; k < 5; k++) {
      const a = rng() * TAU;
      const r = rng() * s * 0.7;
      const h = 2 + rng() * 3;
      batch.add(thinCyl, stalk, compose([Math.cos(a) * r, h / 2, Math.sin(a) * r], [0, 0, (rng() - 0.5) * 0.4], [0.12, h, 0.12]));
      batch.add(midSphere, glow(bulbCols[k % 4]), compose([Math.cos(a) * r, h, Math.sin(a) * r], [0, 0, 0], 0.45 + rng() * 0.3));
    }
    for (let k = 0; k < 3; k++) {
      const a = rng() * TAU;
      batch.add(geo.octa(), crystal, compose([Math.cos(a) * s * 0.5, 1.4, Math.sin(a) * s * 0.5], [0, a, 0.2], [0.6, 2 + rng() * 1.5, 0.6]));
    }
    g.add(batch.build());
    g.position.set(f.x + f.nx * lat, f.y + 4 + rng() * 14, f.z + f.nz * lat);
    group.add(g);
    islands.push({ g, y: g.position.y, ph: rng() * TAU });
  }
  ctx.animated.push((t) => {
    for (const isl of islands) {
      isl.g.position.y = isl.y + Math.sin(t * 0.5 + isl.ph) * 1.6;
      isl.g.rotation.y = Math.sin(t * 0.1 + isl.ph) * 0.3;
    }
  });
}

function billboards(ctx) {
  const { group, track } = ctx;
  const texts = [['KOMETKURVAN', '#4ff0ff', '#ff4fd8'], ['VILDA VARVET', '#ffd23f', '#4ff0ff'], ['SLÄPP INTE GASEN!', '#7dff6a', '#ff4fd8'], ['☄ AKTA KOMETEN ☄', '#ff9a3c', '#4ff0ff']];
  const frame = mat('#2b2f45', { metalness: 0.6, roughness: 0.3 });
  texts.forEach(([text, c1, c2], i) => {
    const f = track.frameAt(track.wrapS(60 + i * (track.length / texts.length)));
    const side = i % 2 ? 1 : -1;
    const lat = side * (f.hw + 9);
    const g = new THREE.Group();
    g.position.set(f.x + f.nx * lat, f.y + 7, f.z + f.nz * lat);
    g.rotation.y = f.heading + Math.PI + side * 0.5;
    g.add(new THREE.Mesh(geo.rbox(13, 3.7, 0.4, 0.15), frame));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 3.1), new THREE.MeshBasicMaterial({ map: neonSignTexture(text, c1, c2), toneMapped: false }));
    face.position.z = 0.22;
    g.add(face);
    for (const x of [-4.5, 4.5]) {
      const leg = new THREE.Mesh(thinCyl, frame);
      leg.position.set(x, -5, 0);
      leg.scale.set(0.2, 6.5, 0.2);
      g.add(leg);
    }
    group.add(g);
  });
}

function astronaut(ctx) {
  const { group, track } = ctx;
  const f = track.frameAt(track.length * 0.62);
  const lat = -(f.hw + 12);
  const root = new THREE.Group();
  root.position.set(f.x + f.nx * lat, f.y + 9, f.z + f.nz * lat);
  const ch = buildCharacter({ id: 'kanoshorning', color: '#f2f2f8', accent: '#ff8fc7' });
  ch.group.position.y = -1;
  root.add(ch.group);
  const helmet = new THREE.Mesh(geo.sphere(2), new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.3, depthWrite: false }));
  helmet.position.y = 0.3;
  helmet.scale.setScalar(0.95);
  root.add(helmet);
  const pack = new THREE.Mesh(geo.rbox(0.9, 1.1, 0.5, 0.15), mat('#e8e8ee'));
  pack.position.set(0, -0.6, -0.65);
  root.add(pack);
  group.add(root);
  ctx.animated.push((t) => {
    root.rotation.set(Math.sin(t * 0.3) * 0.5, t * 0.25, Math.cos(t * 0.23) * 0.4);
    root.position.y = f.y + 9 + Math.sin(t * 0.6) * 1.2;
    ch.animate(t, null);
  });
}

// ---- space sky: planets, suns, a black hole, comets ------------------------------------------------

export function spaceSky(sky, rng, animated) {
  const dot = softDotTexture();
  const defs = [
    { kind: 'bands', colors: ['#e9a35b', '#d9854a', '#f3c58b', '#c66a3a', '#fff0d0'], r: 130, pos: [-520, 230, -650], ring: ['#f3d9a8', '#c9a877', '#fff2d6'], tilt: 0.35 },
    { kind: 'earth', colors: ['#2a6fd6', '#3fae5a'], r: 70, pos: [650, 150, -300], clouds: true, moon: true },
    { kind: 'swirl', colors: ['#c77dff', '#9d4edd', '#e0aaff', '#7b2cbf'], r: 52, pos: [320, 310, 700] },
    { kind: 'rock', colors: ['#9be15d', '#3fb37f', '#c7f464', '#2d8a5a'], r: 34, pos: [-720, 90, 420] },
    { kind: 'lava', colors: ['#3a1d14', '#5a2a18', '#2a1410'], r: 48, pos: [120, 380, -820], lava: true },
    { kind: 'ice', colors: ['#dff4ff', '#a9ddff', '#ffffff'], r: 40, pos: [-260, 420, 620], ring: ['#bfefff', '#ffffff'], tilt: -0.6 },
    { kind: 'moon', colors: ['#b8b8c4', '#8e8e9c', '#d6d6e0'], r: 26, pos: [780, 260, 420] },
    { kind: 'bands', colors: ['#4fd1c5', '#2c7a7b', '#81e6d9', '#234e52'], r: 60, pos: [-860, 330, -120] },
  ];
  defs.forEach((d, i) => {
    const m = new THREE.MeshStandardMaterial({
      map: planetSurface(d.kind, d.colors, i + 3), roughness: 0.9, fog: false,
      emissive: d.lava ? '#ffffff' : '#1a1030', emissiveIntensity: d.lava ? 1.2 : 0.35,
      ...(d.lava ? { emissiveMap: lavaGlowTexture(i + 9) } : {}),
    });
    const p = new THREE.Mesh(new THREE.SphereGeometry(d.r, 48, 32), m);
    p.position.set(...d.pos);
    p.rotation.z = 0.3;
    sky.add(p);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: d.colors[0], transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.position.copy(p.position);
    halo.scale.setScalar(d.r * 3);
    sky.add(halo);
    if (d.ring) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(d.r * 1.4, d.r * 2.3, 96, 1), new THREE.MeshBasicMaterial({ map: ringTexture(d.ring, i), transparent: true, opacity: 0.8, side: THREE.DoubleSide, fog: false }));
      // Ring texture runs from the inside out: remap the UVs radially.
      const uv = ring.geometry.attributes.uv;
      const pos = ring.geometry.attributes.position;
      for (let k = 0; k < uv.count; k++) {
        const rr = Math.hypot(pos.getX(k), pos.getY(k));
        uv.setXY(k, (rr - d.r * 1.4) / (d.r * 0.9), 0.5);
      }
      ring.position.copy(p.position);
      ring.rotation.set(Math.PI / 2 + d.tilt, 0.2, 0);
      sky.add(ring);
    }
    let clouds = null;
    if (d.clouds) {
      clouds = new THREE.Mesh(new THREE.SphereGeometry(d.r * 1.03, 48, 32), new THREE.MeshStandardMaterial({ map: cloudTexture(i), transparent: true, depthWrite: false, fog: false, roughness: 1 }));
      clouds.position.copy(p.position);
      sky.add(clouds);
    }
    let moon = null;
    if (d.moon) {
      moon = new THREE.Mesh(new THREE.SphereGeometry(d.r * 0.22, 24, 16), new THREE.MeshStandardMaterial({ map: planetSurface('moon', ['#c9c9d4', '#9a9aa8'], 77), roughness: 0.95, fog: false }));
      sky.add(moon);
    }
    const spin = 0.02 + rng() * 0.04;
    animated.push((t) => {
      p.rotation.y = t * spin;
      if (clouds) clouds.rotation.y = t * spin * 1.6;
      if (moon) moon.position.set(p.position.x + Math.cos(t * 0.15) * d.r * 2.1, p.position.y + Math.sin(t * 0.15) * d.r * 0.5, p.position.z + Math.sin(t * 0.15) * d.r * 2.1);
    });
  });

  // Two suns.
  for (const [x, y, z, r, col] of [[900, 520, -500, 40, '#fff1c4'], [960, 470, -380, 22, '#ffb3e6']]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), glow(col));
    s.position.set(x, y, z);
    sky.add(s);
    const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: col, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    corona.position.set(x, y, z);
    corona.scale.setScalar(r * 6);
    sky.add(corona);
  }

  // A black hole with a glowing disk.
  const bh = new THREE.Group();
  bh.position.set(-200, 160, 880);
  bh.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: '#000000', fog: false })));
  const diskTex = canvasTexture(256, 256, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, w * 0.18, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.2, 'rgba(255,200,120,0.9)');
    grd.addColorStop(0.5, 'rgba(255,90,60,0.55)');
    grd.addColorStop(1, 'rgba(120,40,160,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.arc(w / 2, w / 2, w * (0.2 + i * 0.008), i * 0.7, i * 0.7 + 1.2);
      g.lineWidth = 2;
      g.stroke();
    }
  });
  const disk = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshBasicMaterial({ map: diskTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  disk.rotation.x = Math.PI / 2.3;
  bh.add(disk);
  sky.add(bh);
  animated.push((t) => {
    disk.rotation.z = t * 0.3;
  });

  // Nebulae and galaxies.
  for (const [col, x, y, z, s] of [['#ff4fd8', -300, 250, -800, 900], ['#4f7bff', 700, 200, 500, 1000], ['#8a4fff', 200, -100, -900, 800], ['#4ff0ff', -800, -50, 300, 700]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: col, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.position.set(x, y, z);
    sp.scale.setScalar(s);
    sky.add(sp);
  }
  const gtex = galaxyTexture();
  for (const [x, y, z, s, rot] of [[500, 500, 700, 300, 0.4], [-700, 420, -500, 220, 1.2]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: gtex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, rotation: rot }));
    sp.position.set(x, y, z);
    sp.scale.setScalar(s);
    sky.add(sp);
  }

  // Comets sliding slowly across the sky.
  const tailTex = canvasTexture(64, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.3, 'rgba(160,230,255,0.5)');
    grd.addColorStop(1, 'rgba(120,120,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(w / 2 - 6, 0);
    g.lineTo(w / 2 + 6, 0);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
  });
  const comets = [0, 1].map((i) => {
    const g = new THREE.Group();
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#e6fbff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    head.scale.setScalar(26);
    g.add(head);
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(30, 160), new THREE.MeshBasicMaterial({ map: tailTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    tail.position.y = -80;
    g.add(tail);
    sky.add(g);
    return { g, i };
  });
  animated.push((t) => {
    for (const { g, i } of comets) {
      const ph = ((t * 0.01 + i * 0.5) % 1) * 2 - 1;
      g.position.set(ph * 900, 420 - i * 120 + ph * 80, -700 + i * 1300);
      g.rotation.z = 1.1 + i * 0.3;
      g.lookAt(0, g.position.y, 0);
      g.rotateZ(1.2);
    }
  });
}

export { clamp };
