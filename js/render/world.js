// Builds the 3D world for a track: road, railings, terrain, water, sky, decorations
// and the props named in the track data. Everything is generated from the Track.

import * as THREE from 'three';
import {
  mat, glow, geo, roadTexture, checkerTexture, chevronTexture, softDotTexture,
  planetTexture, stripeTexture, canvasTexture, mudTexture, iceTexture,
} from './materials.js';
import { createRng, clamp, lerp, smoothstep } from '../core/math.js';
import { jungleDecor, arcticDecor, spaceDecor, spaceSky } from './decor.js';

export const THEMES = {
  jungle: {
    skyTop: '#4fa8f0', skyBottom: '#d8f1ff', fog: '#cfeedd', fogNear: 160, fogFar: 640,
    hemi: ['#e4f5ff', '#4b6b2c', 1.6], sun: ['#fff2d9', 2.8], sunDir: [0.55, 1, 0.35],
    exposure: 1.0, boost: '#ffb000', ice: '#bfefff',
  },
  arctic: {
    skyTop: '#060d28', skyBottom: '#23406e', fog: '#1d3158', fogNear: 160, fogFar: 700,
    hemi: ['#9fb8f0', '#2e3c62', 1.15], sun: ['#c4d6ff', 1.5], sunDir: [-0.4, 1, 0.3],
    exposure: 0.92, boost: '#46d7ff', ice: '#b8ecff',
  },
  space: {
    skyTop: '#05030f', skyBottom: '#1a0c36', fog: '#120a2a', fogNear: 300, fogFar: 1100,
    hemi: ['#c5b5ff', '#24123f', 1.5], sun: ['#ffffff', 2.6], sunDir: [0.35, 1, -0.45],
    exposure: 1.05, boost: '#ff4fd8', ice: '#9fe8ff',
  },
};

// ---- geometry helpers ----------------------------------------------------------------

/** A strip that follows the track between lateral offsets lat0 and lat1 (numbers or functions). */
function ribbonGeometry(track, { s0 = 0, len = null, lat0, lat1, y = 0.02, step = 2, vScale = 1 / 16, skip = null, ramp = false }) {
  const total = len ?? track.length;
  const n = Math.max(1, Math.ceil(total / step));
  const pos = [];
  const uv = [];
  const idx = [];
  for (let k = 0; k <= n; k++) {
    const s = s0 + (total * k) / n;
    const f = track.frameAt(s);
    const a = typeof lat0 === 'function' ? lat0(s, f) : lat0;
    const b = typeof lat1 === 'function' ? lat1(s, f) : lat1;
    const sr = Math.min(s, s0 + total - 0.02);
    const ra = ramp ? track.rampHeight(sr, a * 0.98) : 0;
    const rb = ramp ? track.rampHeight(sr, b * 0.98) : 0;
    pos.push(f.x + f.nx * a, f.y + y + ra, f.z + f.nz * a, f.x + f.nx * b, f.y + y + rb, f.z + f.nz * b);
    const v = (s - s0) * vScale;
    uv.push(0, v, 1, v);
  }
  for (let k = 0; k < n; k++) {
    if (skip && skip(s0 + (total * (k + 0.5)) / n)) continue;
    const a = 2 * k;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Vertical side of the road slab. side = +1 right, -1 left. */
function slabSideGeometry(track, side, depth) {
  const n = Math.ceil(track.length / 2);
  const pos = [];
  const idx = [];
  for (let k = 0; k <= n; k++) {
    const s = (track.length * k) / n;
    const f = track.frameAt(s);
    const lat = side * (f.hw + 0.15);
    const x = f.x + f.nx * lat;
    const z = f.z + f.nz * lat;
    pos.push(x, f.y + 0.02, z, x, f.y - depth, z);
  }
  for (let k = 0; k < n; k++) {
    if (track.inGap((track.length * (k + 0.5)) / n)) continue;
    const a = 2 * k;
    if (side > 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Railing along one side. `profile` = [[lateralOffset, height], ...] across the wall. */
function wallGeometry(track, side, profile, uScale = 0.25) {
  const { n } = track;
  const pos = [];
  const uv = [];
  const idx = [];
  const np = profile.length;
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    const wall = side > 0 ? track.wallR[k] : track.wallL[k];
    for (let p = 0; p < np; p++) {
      const lat = side * (wall + profile[p][0]);
      pos.push(track.x[k] + track.nx[k] * lat, track.y[k] + profile[p][1], track.z[k] + track.nz[k] * lat);
      uv.push(i * track.ds * uScale, p / (np - 1));
    }
  }
  const isVoid = side > 0 ? track.voidR : track.voidL;
  for (let i = 0; i < n; i++) {
    if (isVoid[i] || isVoid[(i + 1) % n]) continue;
    for (let p = 0; p < np - 1; p++) {
      const a = i * np + p;
      const b = a + 1;
      const c = a + np;
      const d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Positions every `spacing` units along the railings (for posts). */
function railPoints(track, spacing) {
  const out = [];
  for (let s = 0; s < track.length; s += spacing) {
    const i = Math.floor(s / track.ds) % track.n;
    for (const side of [1, -1]) {
      if ((side > 0 ? track.voidR : track.voidL)[i]) continue;
      const lat = side * (side > 0 ? track.wallR[i] : track.wallL[i]);
      out.push({ x: track.x[i] + track.nx[i] * lat, y: track.y[i], z: track.z[i] + track.nz[i] * lat, side, i });
    }
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

function compose(p, r = [0, 0, 0], s = 1) {
  _e.set(r[0], r[1], r[2]);
  _q.setFromEuler(_e);
  if (typeof s === 'number') _s.set(s, s, s);
  else _s.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_v.set(p[0], p[1], p[2]), _q, _s);
}

const part = (geometry, material, p = [0, 0, 0], r = [0, 0, 0], s = 1, opts = {}) => ({
  geometry, material, matrix: compose(p, r, s), ...opts,
});

/** One InstancedMesh per prefab part, all sharing the instance transforms. */
function instanced(parts, transforms, { colors = null } = {}) {
  const g = new THREE.Group();
  if (!transforms.length) return g;
  for (const pt of parts) {
    const im = new THREE.InstancedMesh(pt.geometry, pt.material, transforms.length);
    transforms.forEach((t, i) => {
      _m.multiplyMatrices(t, pt.matrix);
      im.setMatrixAt(i, _m);
      if (pt.colorize && colors) im.setColorAt(i, colors[i]);
    });
    im.castShadow = pt.castShadow ?? true;
    im.receiveShadow = pt.receiveShadow ?? false;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}

// ---- terrain -----------------------------------------------------------------------------

function trackBounds(track) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.x[i]);
    maxX = Math.max(maxX, track.x[i]);
    minZ = Math.min(minZ, track.z[i]);
    maxZ = Math.max(maxZ, track.z[i]);
  }
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
}

/** Distance from every grid cell to the centre line, plus road height and widths there. */
function distanceGrid(track, margin, cell) {
  const b = trackBounds(track);
  const x0 = b.minX - margin;
  const z0 = b.minZ - margin;
  const nx = Math.ceil((b.maxX - b.minX + margin * 2) / cell) + 1;
  const nz = Math.ceil((b.maxZ - b.minZ + margin * 2) / cell) + 1;
  const size = nx * nz;
  const dist = new Float32Array(size).fill(Infinity);
  const roadY = new Float32Array(size);
  const hw = new Float32Array(size);
  const wall = new Float32Array(size);
  const R = 90;
  const rc = Math.ceil(R / cell);
  for (let i = 0; i < track.n; i++) {
    const x = track.x[i];
    const z = track.z[i];
    const ci = Math.round((x - x0) / cell);
    const cj = Math.round((z - z0) / cell);
    const w = Math.max(track.voidL[i] ? track.hw[i] + 1.5 : track.wallL[i], track.voidR[i] ? track.hw[i] + 1.5 : track.wallR[i]);
    for (let dj = -rc; dj <= rc; dj++) {
      const j = cj + dj;
      if (j < 0 || j >= nz) continue;
      for (let di = -rc; di <= rc; di++) {
        const ii = ci + di;
        if (ii < 0 || ii >= nx) continue;
        const px = x0 + ii * cell;
        const pz = z0 + j * cell;
        const d = Math.hypot(px - x, pz - z);
        const c = j * nx + ii;
        if (d < dist[c]) {
          dist[c] = d;
          roadY[c] = track.y[i];
          hw[c] = track.hw[i];
          wall[c] = w;
        }
      }
    }
  }
  return { x0, z0, nx, nz, cell, dist, roadY, hw, wall, bounds: b };
}

function gridCell(grid, x, z) {
  const i = Math.round((x - grid.x0) / grid.cell);
  const j = Math.round((z - grid.z0) / grid.cell);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return -1;
  return j * grid.nx + i;
}

function hills(x, z, amp) {
  return amp * (Math.sin(x * 0.013 + 0.4) * Math.cos(z * 0.011 - 0.3)
    + 0.5 * Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.7)
    + 0.22 * Math.sin((x + z) * 0.07));
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const ex = bx - ax;
  const ez = bz - az;
  const t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
  return Math.hypot(px - (ax + ex * t), pz - (az + ez * t));
}

const tmpColor = new THREE.Color();

function buildTerrain(track, themeId, grid, water) {
  const { x0, z0, nx, nz, cell } = grid;
  const heights = new Float32Array(nx * nz);
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  const jungle = themeId === 'jungle';
  const palette = jungle
    ? ['#4c9a36', '#3f8b2f', '#5aa83f', '#6bb548']
    : ['#dfe8f5', '#d2deee', '#e8eff9', '#c9d6e9'];
  const edge = jungle ? '#8d6b3b' : '#b9c8de';
  const sand = '#c9b27a';
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = x0 + i * cell;
      const z = z0 + j * cell;
      const amp = jungle ? 4 : 7;
      const base = hills(x, z, amp) + (jungle ? 0 : 2);
      const d = grid.dist[k];
      let h;
      let nearRoad = 0;
      if (!Number.isFinite(d)) h = base;
      else {
        const ry = grid.roadY[k];
        const inner = grid.wall[k] + 2;
        if (d < grid.hw[k] + 1) h = ry - 0.35;
        else if (d < inner) h = ry - 0.08;
        else h = lerp(ry - 0.08, base + Math.min(0, ry) , smoothstep(inner, inner + 50, d));
        nearRoad = 1 - smoothstep(grid.wall[k] - 1, grid.wall[k] + 4, d);
      }
      let wet = 0;
      if (water) {
        for (const seg of water.river) {
          const dr = distToSegment(x, z, seg[0], seg[1], seg[2], seg[3]);
          if (dr < water.width + 6) {
            const t = smoothstep(water.width - 3, water.width + 6, dr);
            h = Math.min(h, lerp(-3.2, h, t));
            wet = Math.max(wet, 1 - t);
          }
        }
        for (const lake of water.lakes) {
          const dl = Math.hypot(x - lake.x, z - lake.z);
          if (dl < lake.r + 8) {
            const t = smoothstep(lake.r - 4, lake.r + 8, dl);
            h = Math.min(h, lerp(-3.2, h, t));
            wet = Math.max(wet, 1 - t);
          }
        }
      }
      heights[k] = h;
      pos[k * 3] = x;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = z;
      const n = clamp((Math.sin(x * 0.11 + z * 0.08) + Math.sin(x * 0.037 - z * 0.051)) * 0.25 + 0.5, 0, 0.999);
      const fi = n * (palette.length - 1);
      c.set(palette[Math.floor(fi)]).lerp(tmpColor.set(palette[Math.ceil(fi)]), fi - Math.floor(fi));
      c.lerp(new THREE.Color(edge), nearRoad * 0.55);
      if (wet > 0) c.lerp(new THREE.Color(sand), clamp(wet * 1.4, 0, 1));
      col[k * 3] = c.r;
      col[k * 3 + 1] = c.g;
      col[k * 3 + 2] = c.b;
    }
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c2 = a + nx;
      const d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const terrain = new THREE.Mesh(g, m);
  terrain.receiveShadow = true;
  return { mesh: terrain, heights };
}

function terrainHeight(grid, heights, x, z) {
  const fx = (x - grid.x0) / grid.cell;
  const fz = (z - grid.z0) / grid.cell;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= grid.nx - 1 || j >= grid.nz - 1) return 0;
  const tx = fx - i;
  const tz = fz - j;
  const h00 = heights[j * grid.nx + i];
  const h10 = heights[j * grid.nx + i + 1];
  const h01 = heights[(j + 1) * grid.nx + i];
  const h11 = heights[(j + 1) * grid.nx + i + 1];
  return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
}

/** Random spots away from the road (and out of the water). */
function scatter(grid, heights, rng, count, { minClear = 4, maxDist = Infinity, minH = -0.6, tries = 8 } = {}) {
  const out = [];
  const { x0, z0, nx, nz, cell } = grid;
  for (let n = 0; n < count * tries && out.length < count; n++) {
    const x = x0 + rng() * (nx - 1) * cell;
    const z = z0 + rng() * (nz - 1) * cell;
    const k = gridCell(grid, x, z);
    if (k < 0) continue;
    const d = grid.dist[k];
    if (Number.isFinite(d) && d < grid.wall[k] + minClear) continue;
    if (Number.isFinite(maxDist) && !(d < maxDist)) continue;
    const h = heights ? terrainHeight(grid, heights, x, z) : 0;
    if (h < minH) continue;
    out.push({ x, y: h, z, d });
  }
  return out;
}

// ---- sky -------------------------------------------------------------------------------------

function skyDome(top, bottom) {
  const m = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 1.4 + 0.08, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottom, top, pow(h, 0.75)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), m);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

function starField(count, rng, size = 2.2) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * r * 900;
    pos[i * 3 + 1] = Math.abs(u) * 900 * (u < -0.2 ? -1 : 1);
    pos[i * 3 + 2] = Math.sin(a) * r * 900;
    c.setHSL(0.55 + rng() * 0.2, 0.5, 0.75 + rng() * 0.25);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

function aurora() {
  const m = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float time; varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 18.0 + time * 0.6) * 0.5 + sin(vUv.x * 7.0 - time * 0.35) * 0.5;
        float band = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        float streaks = 0.55 + 0.45 * sin(vUv.x * 120.0 + wave * 3.0 + time);
        vec3 green = vec3(0.2, 1.0, 0.55);
        vec3 violet = vec3(0.65, 0.3, 1.0);
        vec3 col = mix(green, violet, smoothstep(0.35, 1.0, vUv.y + wave * 0.15));
        float a = band * streaks * (0.55 + 0.45 * wave) * 0.85;
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const g = new THREE.Group();
  const curtains = [
    { a: 0.2, r: 650, h: 200, y: 160, arc: 1.6 },
    { a: 2.3, r: 700, h: 240, y: 190, arc: 1.3 },
    { a: 4.2, r: 620, h: 180, y: 150, arc: 1.2 },
  ];
  for (const cfg of curtains) {
    const geom = new THREE.CylinderGeometry(cfg.r, cfg.r, cfg.h, 64, 1, true, cfg.a, cfg.arc);
    const mesh = new THREE.Mesh(geom, m);
    mesh.position.y = cfg.y + cfg.h / 2;
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  g.userData.material = m;
  return g;
}

function mesh(g, m, p, s = 1, r) {
  const o = new THREE.Mesh(g, m);
  o.position.set(p[0], p[1], p[2]);
  if (typeof s === 'number') o.scale.setScalar(s);
  else o.scale.set(s[0], s[1], s[2]);
  if (r) o.rotation.set(r[0], r[1], r[2]);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

// ---- props --------------------------------------------------------------------------------

function textTexture(text, { bg = '#1b1b2b', fg = '#ffffff', accent = '#ffcc33', w = 1024, h = 160 } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const sq = h / 4;
    for (let i = 0; i < w / sq; i++) {
      g.fillStyle = i % 2 ? '#111' : '#f5f5f5';
      g.fillRect(i * sq, 0, sq, sq * 0.5);
      g.fillStyle = i % 2 ? '#f5f5f5' : '#111';
      g.fillRect(i * sq, h - sq * 0.5, sq, sq * 0.5);
    }
    g.font = `900 ${Math.round(h * 0.5)}px system-ui, "Segoe UI", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = accent;
    g.strokeText(text, w / 2, h / 2 + 4);
    g.fillStyle = fg;
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

function startGate(track, themeId) {
  const g = new THREE.Group();
  const f = track.frameAt(0);
  const colors = { jungle: '#8a5a2b', arctic: '#2f6fd6', space: '#6a5cff' };
  const pillarMat = mat(colors[themeId] ?? '#888');
  const span = f.hw + 1.6;
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(geo.rbox(1.3, 7.5, 1.3, 0.3), pillarMat);
    p.position.set(f.x + f.nx * span * side, f.y + 3.75, f.z + f.nz * span * side);
    p.castShadow = true;
    g.add(p);
    const cap = new THREE.Mesh(geo.sphere(), pillarMat);
    cap.scale.setScalar(0.85);
    cap.position.set(f.x + f.nx * span * side, f.y + 7.7, f.z + f.nz * span * side);
    g.add(cap);
  }
  // The banner reads right from both sides.
  const bannerMat = new THREE.MeshBasicMaterial({ map: textTexture('VILDA VARVET', { accent: themeId === 'space' ? '#ff4fd8' : '#ffcc33' }) });
  for (const back of [0, 1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(span * 2 + 1.2, 2.4), bannerMat);
    banner.position.set(f.x + f.tx * (back ? 0.03 : -0.03), f.y + 6.6, f.z + f.tz * (back ? 0.03 : -0.03));
    banner.rotation.y = f.heading + (back ? 0 : Math.PI);
    g.add(banner);
  }
  // Checkered line across the road.
  const line = new THREE.Mesh(
    ribbonGeometry(track, { s0: -1, len: 2, lat0: (s, fr) => -fr.hw, lat1: (s, fr) => fr.hw, y: 0.05, step: 1, vScale: 0.5 }),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
  );
  line.receiveShadow = true;
  g.add(line);
  return g;
}

function propRuins(track, pr, rng) {
  const g = new THREE.Group();
  const stone = mat('#8f9a86');
  const moss = mat('#5f8f44');
  const f = track.frameAt(track.wrapS(pr.s0));
  const span = f.hw + 2.2;
  for (const side of [-1, 1]) {
    const x = f.x + f.nx * span * side;
    const z = f.z + f.nz * span * side;
    for (let i = 0; i < 4; i++) g.add(mesh(geo.box(), i % 2 ? stone : mat('#a3ad97'), [x, f.y + 0.9 + i * 1.8, z], [2.2, 1.8, 2.2], [0, f.heading + (rng() - 0.5) * 0.1, 0]));
    g.add(mesh(geo.sphere(), moss, [x, f.y + 7.4, z], [1.5, 0.5, 1.5]));
  }
  const lintel = mesh(geo.box(), stone, [f.x, f.y + 8.1, f.z], [span * 2 + 2.6, 1.6, 2.4], [0, f.heading, 0]);
  g.add(lintel);
  for (let i = 0; i < 7; i++) {
    const lat = lerp(-span, span, i / 6);
    const len = 1.5 + rng() * 3;
    g.add(mesh(geo.cyl(5), moss, [f.x + f.nx * lat, f.y + 7.3 - len / 2, f.z + f.nz * lat], [0.08, len, 0.08]));
  }
  // A big stone elephant head watching the road.
  const head = new THREE.Group();
  const hf = track.frameAt(track.wrapS(pr.s0 + 18));
  const hl = -(hf.hw + 11);
  head.position.set(hf.x + hf.nx * hl, hf.y, hf.z + hf.nz * hl);
  head.rotation.y = hf.heading + Math.PI / 2;
  head.add(mesh(geo.box(), stone, [0, 1.5, 0], [6, 3, 6]));
  head.add(mesh(geo.ico(1), mat('#9aa58f'), [0, 6, 0], [3.4, 3.2, 3.2]));
  for (const sx of [-1, 1]) head.add(mesh(geo.cyl(10), stone, [sx * 3.4, 6.2, -0.5], [2.4, 0.4, 2.4], [0, 0, Math.PI / 2]));
  head.add(mesh(geo.tapered(0.6, 8), stone, [0, 3.6, 2.6], [0.8, 3.5, 0.8], [0.3, 0, 0]));
  for (const sx of [-1, 1]) head.add(mesh(geo.sphere(), glow('#7dffb0'), [sx * 1.2, 6.8, 2.8], 0.45));
  head.add(mesh(geo.sphere(), moss, [0, 8.8, 0], [2.5, 0.8, 2.5]));
  g.add(head);
  // Fallen blocks.
  for (let i = 0; i < 10; i++) {
    const s = track.wrapS(pr.s0 + (rng() - 0.5) * 60);
    const ff = track.frameAt(s);
    const lat = (rng() < 0.5 ? -1 : 1) * (ff.hw + 9 + rng() * 14);
    g.add(mesh(geo.box(), rng() < 0.5 ? stone : moss, [ff.x + ff.nx * lat, ff.y + 0.6, ff.z + ff.nz * lat], [1.5 + rng() * 2, 1.2 + rng(), 1.5 + rng() * 2], [rng() * 0.3, rng() * 3, rng() * 0.3]));
  }
  return g;
}

function propBridge(track, pr) {
  const g = new THREE.Group();
  const wood = mat('#8b5a2b');
  const plankTex = stripeTexture('#8b5a2b', '#a06a35', 2);
  const deckMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.9 });
  const s0 = track.wrapS(pr.s0 - 6);
  const len = pr.len + 12;
  const deck = new THREE.Mesh(
    ribbonGeometry(track, { s0, len, lat0: (s, f) => -f.hw - 1.4, lat1: (s, f) => f.hw + 1.4, y: -0.12, step: 1, vScale: 0.6 }),
    deckMat,
  );
  deck.receiveShadow = true;
  g.add(deck);
  for (let s = 0; s <= len; s += 3) {
    const f = track.frameAt(s0 + s);
    for (const side of [-1, 1]) {
      const lat = side * (f.hw + 1.1);
      g.add(mesh(geo.cyl(6), wood, [f.x + f.nx * lat, f.y + 0.7, f.z + f.nz * lat], [0.14, 1.6, 0.14]));
      if (s % 12 === 0) g.add(mesh(geo.cyl(6), wood, [f.x + f.nx * lat, f.y - 2.5, f.z + f.nz * lat], [0.4, 5, 0.4]));
    }
  }
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(
      ribbonGeometry(track, { s0, len, lat0: (s, f) => side * (f.hw + 1.05), lat1: (s, f) => side * (f.hw + 1.25), y: 1.45, step: 1 }),
      wood,
    );
    g.add(rail);
  }
  return g;
}

function propIgloos(track, pr, rng) {
  const g = new THREE.Group();
  const snow = mat('#f4f9ff', { roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const s = track.wrapS(pr.s0 + i * 14 - 10);
    const f = track.frameAt(s);
    const side = i % 2 ? 1 : -1;
    const lat = side * (f.hw + 12 + rng() * 6);
    const ig = new THREE.Group();
    ig.position.set(f.x + f.nx * lat, f.y - 0.1, f.z + f.nz * lat);
    ig.rotation.y = f.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), snow);
    dome.castShadow = true;
    ig.add(dome);
    for (let r = 1; r < 4; r++) ig.add(mesh(geo.torus(0.04), mat('#c9d9ea'), [0, r * 0.75, 0], [Math.sqrt(9.8 - (r * 0.75) ** 2), Math.sqrt(9.8 - (r * 0.75) ** 2), 1], [Math.PI / 2, 0, 0]));
    const door = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 10, 1, false, 0, Math.PI), snow);
    door.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    door.position.set(0, 0, 3.2);
    ig.add(door);
    ig.add(mesh(geo.sphere(), mat('#2a1d4a'), [0, 0.7, 4.25], [0.8, 0.8, 0.1]));
    ig.add(mesh(geo.sphere(), glow('#ffb347', 0.8), [0, 0.7, 4.2], [0.5, 0.5, 0.05]));
    g.add(ig);
  }
  return g;
}

function propTunnel(track, pr) {
  const g = new THREE.Group();
  const s0 = track.wrapS(pr.s0 - 4);
  const len = pr.len + 8;
  const n = Math.ceil(len / 1.5);
  const seg = 14;
  const pos = [];
  const idx = [];
  for (let k = 0; k <= n; k++) {
    const f = track.frameAt(s0 + (len * k) / n);
    const r = f.hw + 1.6;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI;
      const lat = Math.cos(a) * r;
      pos.push(f.x + f.nx * lat, f.y + Math.sin(a) * r * 0.75 - 0.2, f.z + f.nz * lat);
    }
  }
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < seg; j++) {
      const a = k * (seg + 1) + j;
      const b = a + seg + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const ice = new THREE.MeshStandardMaterial({
    color: '#a9e4ff', emissive: '#1d6fb0', emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.1,
    transparent: true, opacity: 0.42, side: THREE.DoubleSide, flatShading: true, depthWrite: false,
  });
  g.add(new THREE.Mesh(geom, ice));
  for (let s = 0; s <= len; s += 8) {
    const f = track.frameAt(s0 + s);
    const r = f.hw + 1.6;
    g.add(mesh(geo.torus(0.12), mat('#d9f4ff', { emissive: '#7fd8ff', emissiveIntensity: 0.6 }), [f.x, f.y - 0.2, f.z], [r, r * 0.75, r], [0, f.heading + Math.PI / 2, 0]));
    for (const side of [-1, 1]) {
      const lat = side * (f.hw + 0.9);
      g.add(mesh(geo.sphere(), glow('#7fe9ff'), [f.x + f.nx * lat, f.y + 1.2, f.z + f.nz * lat], 0.25));
    }
  }
  return g;
}

function propSkiJump(track, pr) {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const f = track.frameAt(track.wrapS(pr.s0 - 30 + i * 8));
    for (const side of [-1, 1]) {
      const lat = side * (f.hw + 2);
      const x = f.x + f.nx * lat;
      const z = f.z + f.nz * lat;
      g.add(mesh(geo.cyl(5), mat('#dddddd'), [x, f.y + 1.6, z], [0.07, 3.2, 0.07]));
      g.add(mesh(geo.box(), mat(i % 2 ? '#e0443a' : '#2f6fd6'), [x, f.y + 2.8, z], [0.05, 0.8, 1.1], [0, f.heading, 0]));
    }
  }
  return g;
}

function propLake(track, pr) {
  const f = track.frameAt(track.wrapS(pr.s0 + pr.len / 2));
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(48, 40),
    new THREE.MeshStandardMaterial({ color: '#bfe9ff', roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.9 }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(f.x, f.y - 0.06, f.z);
  lake.receiveShadow = true;
  const g = new THREE.Group();
  g.add(lake);
  return g;
}

function propRings(track, pr, animated) {
  const g = new THREE.Group();
  const colors = ['#4ff0ff', '#ff4fd8', '#ffd23f'];
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const f = track.frameAt(track.wrapS(pr.s0 + i * 22));
    const r = f.hw + 2.5;
    const ring = mesh(geo.torus(0.08), glow(colors[i % 3], 0.95, true), [f.x, f.y + 1, f.z], [r, r, r], [0, f.heading, 0]);
    rings.push({ ring, r });
    g.add(ring);
  }
  animated.push((t) => rings.forEach(({ ring, r }, i) => ring.scale.setScalar(r * (1 + Math.sin(t * 3 + i) * 0.04))));
  return g;
}

function spaceStation(track) {
  const g = new THREE.Group();
  const f = track.frameAt(30);
  const lat = -(f.hw + 70);
  g.position.set(f.x + f.nx * lat, f.y + 25, f.z + f.nz * lat);
  const hull = mat('#c8ccd8', { metalness: 0.5, roughness: 0.35 });
  g.add(mesh(geo.torus(0.12), hull, [0, 0, 0], 22, [Math.PI / 2, 0, 0]));
  g.add(mesh(geo.cyl(12), hull, [0, 0, 0], [4, 30, 4]));
  for (let i = 0; i < 4; i++) g.add(mesh(geo.cyl(6), hull, [0, 0, 0], [0.8, 44, 0.8], [Math.PI / 2, (i * Math.PI) / 4, 0]));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.add(mesh(geo.box(), glow(i % 2 ? '#ffd27a' : '#7ff0ff'), [Math.cos(a) * 22, 0, Math.sin(a) * 22], [1.2, 0.6, 1.2]));
  }
  for (const sx of [-1, 1]) g.add(mesh(geo.box(), mat('#3047a8', { metalness: 0.6, roughness: 0.3 }), [sx * 30, 0, 0], [16, 0.3, 7]));
  return g;
}

// ---- features on the road -------------------------------------------------------------------

/** The two sloping sides and the back wall of a jump ramp. */
function rampSidesGeometry(track, r) {
  const n = Math.max(2, Math.ceil(r.len));
  const pos = [];
  const pt = (s, side, up) => {
    const f = track.frameAt(s);
    const lat = side < 0 ? Math.max(r.lat0, -f.hw) : Math.min(r.lat1, f.hw);
    return [f.x + f.nx * lat, f.y + up, f.z + f.nz * lat];
  };
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < n; k++) {
    const sa = r.s0 + (r.len * k) / n;
    const sb = r.s0 + (r.len * (k + 1)) / n;
    const ha = (r.h * k) / n + 0.05;
    const hb = (r.h * (k + 1)) / n + 0.05;
    for (const side of [-1, 1]) quad(pt(sa, side, 0), pt(sa, side, ha), pt(sb, side, hb), pt(sb, side, 0));
  }
  const end = r.s0 + r.len - 0.02;
  quad(pt(end, -1, 0), pt(end, -1, r.h + 0.05), pt(end, 1, r.h + 0.05), pt(end, 1, 0));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function jumpPadModel(track, jp, theme, animated) {
  const mid = track.wrapS(jp.s0 + jp.len / 2);
  const f = track.frameAt(mid);
  const pad = new THREE.Group();
  pad.position.set(f.x + f.nx * jp.lat, f.y + 0.02, f.z + f.nz * jp.lat);
  pad.rotation.y = f.heading;
  const w = (jp.lat1 - jp.lat0) / 2;
  const l = jp.len / 2 + 0.6;
  if (theme === THEMES.jungle) {
    const spots = canvasTexture(256, 128, (gg, cw, ch) => {
      gg.fillStyle = '#e0322f';
      gg.fillRect(0, 0, cw, ch);
      gg.fillStyle = '#fff6e8';
      for (let i = 0; i < 16; i++) {
        gg.beginPath();
        gg.ellipse(((i * 53) % cw) + 10, ((i * 37) % (ch - 30)) + 10, 10 + (i % 3) * 5, 8 + (i % 2) * 5, 0, 0, Math.PI * 2);
        gg.fill();
      }
    });
    const cap = new THREE.Mesh(geo.hemi(), new THREE.MeshStandardMaterial({ map: spots, roughness: 0.45 }));
    cap.scale.set(w, 0.6, l);
    cap.receiveShadow = true;
    pad.add(cap);
    animated.push((t) => cap.scale.set(w * (1 + Math.sin(t * 4) * 0.03), 0.6 * (1 - Math.sin(t * 4) * 0.08), l));
  } else if (theme === THEMES.arctic) {
    const ring = new THREE.Mesh(geo.torus(0.25), mat('#bfefff', { emissive: '#3ab8ff', emissiveIntensity: 0.5, roughness: 0.1 }));
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(w, l, 0.6);
    pad.add(ring);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 32), glow('#7fe9ff', 0.85));
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.04;
    hole.scale.set(w * 0.8, l * 0.8, 1);
    pad.add(hole);
    const steam = [];
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(geo.lowSphere(), mat('#ffffff', { opacity: 0.45, roughness: 1, depthWrite: false }));
      pad.add(puff);
      steam.push(puff);
    }
    animated.push((t) => steam.forEach((puff, i) => {
      const ph = (t * 0.7 + i / steam.length) % 1;
      puff.position.set(Math.sin(i * 2.3) * w * 0.4, ph * 4, Math.cos(i * 1.7) * l * 0.4);
      puff.scale.setScalar(0.4 + ph * 1.1);
    }));
  } else {
    const hex = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, 6), glow('#ff4fd8', 0.55, true));
    hex.scale.set(w, 1, l);
    pad.add(hex);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 6), glow('#4ff0ff'));
    edge.rotation.set(Math.PI / 2, 0, Math.PI / 6);
    edge.scale.set(w, l, 1);
    edge.position.y = 0.12;
    pad.add(edge);
    const arrows = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.2, l * 1.4), new THREE.MeshBasicMaterial({ map: chevronTexture('#ffffff'), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
    arrows.rotation.x = -Math.PI / 2;
    arrows.position.y = 0.14;
    pad.add(arrows);
    animated.push((t) => {
      arrows.material.map.offset.y = -t * 1.4;
      hex.material.opacity = 0.45 + Math.sin(t * 6) * 0.15;
    });
  }
  return pad;
}

function roadFeatures(track, theme, animated) {
  const g = new THREE.Group();
  const chevron = chevronTexture(theme.boost);
  const padMat = new THREE.MeshBasicMaterial({ map: chevron, transparent: true, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  for (const b of track.boostPads) {
    const m = new THREE.Mesh(ribbonGeometry(track, { s0: b.s0, len: b.len, lat0: b.lat0, lat1: b.lat1, y: 0.06, step: 1, vScale: 1 / 4 }), padMat);
    g.add(m);
  }
  animated.push((t) => {
    chevron.offset.y = -t * 1.6;
  });
  const patchOpts = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  const iceMat = new THREE.MeshStandardMaterial({ map: iceTexture(), roughness: 0.05, metalness: 0.25, opacity: 0.9, ...patchOpts });
  const mudMat = new THREE.MeshStandardMaterial({ map: mudTexture(), roughness: 0.3, metalness: 0.05, ...patchOpts });
  for (const p of track.patches) {
    const m = new THREE.Mesh(
      ribbonGeometry(track, {
        s0: p.s0, len: p.len, step: 1,
        lat0: (s, f) => Math.max(p.lat0, -(f.hw + 5)), lat1: (s, f) => Math.min(p.lat1, f.hw + 5),
        y: 0.04, vScale: 1 / p.len,
      }),
      p.kind === 'ice' ? iceMat : mudMat,
    );
    m.receiveShadow = true;
    g.add(m);
  }
  const rampTex = theme === THEMES.space ? chevronTexture('#ffd23f') : stripeTexture(theme === THEMES.arctic ? '#2f6fd6' : '#8b5a2b', theme === THEMES.arctic ? '#ffffff' : '#c08848', 6);
  const rampMat = new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.7, side: THREE.DoubleSide });
  const sideColor = theme === THEMES.space ? '#3a2c66' : theme === THEMES.arctic ? '#1d4f9c' : '#6b4524';
  for (const r of track.ramps) {
    const top = new THREE.Mesh(ribbonGeometry(track, { s0: r.s0, len: r.len, lat0: (s, f) => Math.max(r.lat0, -f.hw), lat1: (s, f) => Math.min(r.lat1, f.hw), y: 0.05, step: 1, vScale: 1 / 3, ramp: true }), rampMat);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);
    const sides = new THREE.Mesh(rampSidesGeometry(track, r), mat(sideColor, { doubleSide: true }));
    sides.castShadow = true;
    g.add(sides);
  }
  for (const jp of track.jumpPads) g.add(jumpPadModel(track, jp, theme, animated));
  for (const gp of track.gaps) {
    for (const s of [gp.s0, gp.s1]) {
      const m = new THREE.Mesh(
        ribbonGeometry(track, { s0: s - (s === gp.s0 ? 1.2 : 0), len: 1.2, lat0: (q, f) => -f.hw, lat1: (q, f) => f.hw, y: 0.05, step: 0.6, vScale: 1 }),
        new THREE.MeshBasicMaterial({ map: stripeTexture('#ffd23f', '#1b1b1b', 10), side: THREE.DoubleSide }),
      );
      m.material.map.rotation = Math.PI / 2;
      g.add(m);
    }
  }
  return g;
}

// ---- water (jungle) ------------------------------------------------------------------------------

function jungleWater(track, grid) {
  const bridge = track.props.find((p) => p.type === 'bridge');
  if (!bridge) return null;
  const f = track.frameAt(track.wrapS(bridge.s0 + bridge.len / 2));
  // The lake sits at the point of the infield furthest from the road.
  let best = null;
  const { x0, z0, nx, nz, cell } = grid;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const d = grid.dist[k];
      if (!Number.isFinite(d) || d < 35 || (best && d <= best.d)) continue;
      const x = x0 + i * cell;
      const z = z0 + j * cell;
      const p = track.project(x, z, -1);
      if (p.lateral > 0 === track.netTurn > 0) continue; // must be on the inside of the loop
      if (!best || d > best.d) best = { x, z, d };
    }
  }
  const lakes = best ? [{ x: best.x, z: best.z, r: Math.min(42, best.d - 20) }] : [];
  const dir = { x: f.nx, z: f.nz };
  const toLake = best ? Math.sign((best.x - f.x) * dir.x + (best.z - f.z) * dir.z) : 1;
  const far = 400;
  const river = [[f.x, f.z, f.x - dir.x * toLake * far, f.z - dir.z * toLake * far]];
  if (best) river.push([f.x, f.z, best.x, best.z]);
  return { river, lakes, width: 11 };
}

// ---- main entry ---------------------------------------------------------------------------------

/** Builds everything for one track. Returns { group, theme, update(t, dt, camera) }. */
export function buildWorld(track, { density = 1 } = {}) {
  const themeId = track.theme;
  const theme = THEMES[themeId];
  const rng = createRng(track.length | 0);
  const group = new THREE.Group();
  const animated = [];

  // Sky (follows the camera).
  const sky = new THREE.Group();
  sky.add(skyDome(theme.skyTop, theme.skyBottom));
  if (themeId !== 'jungle') sky.add(starField(themeId === 'space' ? 4500 : 1600, rng, themeId === 'space' ? 2.4 : 1.8));
  if (themeId === 'arctic') {
    const au = aurora();
    sky.add(au);
    animated.push((t) => {
      au.userData.material.uniforms.time.value = t;
    });
    sky.add(mesh(geo.sphere(2), glow('#f2f6ff'), [-300, 420, -500], 28));
    sky.add(mesh(geo.sphere(2), glow('#bcd4ff', 0.25, true), [-300, 420, -500], 50));
  }
  if (themeId === 'jungle') {
    sky.add(mesh(geo.sphere(2), glow('#fff6d8'), [400, 520, 300], 30));
    const cloud = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#e8f1fb', emissiveIntensity: 0.75, roughness: 1 });
    for (let i = 0; i < 22; i++) {
      const a = rng() * Math.PI * 2;
      const r = 500 + rng() * 300;
      const c = new THREE.Group();
      c.position.set(Math.cos(a) * r, 220 + rng() * 120, Math.sin(a) * r);
      for (let k = 0; k < 5; k++) {
        const m = new THREE.Mesh(geo.blob(400 + k, 0.12, 2), cloud);
        m.position.set((k - 2) * 18, rng() * 8 + (k % 2) * 6, rng() * 14);
        m.scale.set(22 + rng() * 14, 12 + rng() * 9, 18);
        c.add(m);
      }
      sky.add(c);
    }
  }
  if (themeId === 'space') spaceSky(sky, rng, animated);
  sky.traverse((o) => {
    if (o.material) o.material.fog = false;
  });
  group.add(sky);

  // Road.
  const L = track.length;
  const roadTex = roadTexture(themeId);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex, roughness: 0.92, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    ...(themeId === 'space' ? { emissive: '#ffffff', emissiveMap: roadTex, emissiveIntensity: 0.4 } : {}),
  });
  const road = new THREE.Mesh(
    ribbonGeometry(track, {
      lat0: (s, f) => -f.hw - 0.15, lat1: (s, f) => f.hw + 0.15,
      vScale: Math.round(L / 18) / L, skip: (s) => track.inGap(s),
    }),
    roadMat,
  );
  road.receiveShadow = true;
  group.add(road);
  const slabMat = mat(themeId === 'space' ? '#3a3a5e' : themeId === 'arctic' ? '#a8c4e0' : '#6e4b2a', { metalness: themeId === 'space' ? 0.5 : 0 });
  const depth = themeId === 'space' ? 2.2 : 1.6;
  for (const side of [-1, 1]) group.add(new THREE.Mesh(slabSideGeometry(track, side, depth), slabMat));
  if (themeId === 'space') {
    const under = new THREE.Mesh(
      ribbonGeometry(track, { lat0: (s, f) => f.hw + 0.15, lat1: (s, f) => -f.hw - 0.15, y: -depth, skip: (s) => track.inGap(s) }),
      mat('#262640', { metalness: 0.5 }),
    );
    group.add(under);
    const edgeGlow = glow('#4ff0ff', 0.9, true);
    for (const side of [-1, 1]) {
      group.add(new THREE.Mesh(
        ribbonGeometry(track, { lat0: (s, f) => side * (f.hw + 0.15), lat1: (s, f) => side * (f.hw + 0.35), y: -0.4, skip: (s) => track.inGap(s) }),
        edgeGlow,
      ));
    }
  }

  // Railings.
  if (themeId === 'jungle') {
    const plank = new THREE.MeshStandardMaterial({ map: stripeTexture('#7a4f2a', '#946238', 4), roughness: 0.9, side: THREE.DoubleSide });
    for (const side of [-1, 1]) group.add(new THREE.Mesh(wallGeometry(track, side, [[0, 0], [0, 1.15]]), plank));
    const posts = railPoints(track, 5).map((p) => compose([p.x, p.y + 0.7, p.z], [0, 0, 0], [0.22, 1.4, 0.22]));
    group.add(instanced([part(geo.cyl(6), mat('#5e3b1f'), [0, 0, 0])], posts));
  } else if (themeId === 'arctic') {
    const bank = mat('#f4f8ff', { roughness: 0.75, smooth: true });
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(wallGeometry(track, side, [[-0.7, -0.3], [-0.3, 0.7], [0.3, 1.05], [0.9, 0.75], [1.6, -0.3]]), bank);
      w.receiveShadow = true;
      w.castShadow = true;
      group.add(w);
    }
    const poles = railPoints(track, 14).map((p) => compose([p.x, p.y + 1.4, p.z], [0, 0, 0], [0.08, 2.8, 0.08]));
    group.add(instanced([
      part(geo.cyl(5), mat('#e0443a'), [0, 0.25, 0], [0, 0, 0], [1, 0.5, 1]),
      part(geo.cyl(5), mat('#ffffff'), [0, -0.25, 0], [0, 0, 0], [1, 0.5, 1]),
    ], poles));
  } else {
    const panel = new THREE.MeshBasicMaterial({ color: '#4ff0ff', transparent: true, opacity: 0.18, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const bar = glow('#7ff6ff');
    for (const side of [-1, 1]) {
      group.add(new THREE.Mesh(wallGeometry(track, side, [[0, 0], [0, 0.95]]), panel));
      group.add(new THREE.Mesh(wallGeometry(track, side, [[0, 0.95], [0, 1.1]]), bar));
    }
    const posts = railPoints(track, 8).map((p) => compose([p.x, p.y + 0.55, p.z], [0, 0, 0], [0.12, 1.1, 0.12]));
    group.add(instanced([part(geo.cyl(6), mat('#9aa0c8', { metalness: 0.6, roughness: 0.3 }), [0, 0, 0])], posts));
  }

  // Ground, water and decorations.
  let water = null;
  if (themeId === 'jungle' || themeId === 'arctic') {
    const grid = distanceGrid(track, 280, 4);
    if (themeId === 'jungle') water = jungleWater(track, grid);
    const { mesh: terrain, heights } = buildTerrain(track, themeId, grid, water);
    group.add(terrain);
    const ctx = {
      group, track, rng, density, animated, water, theme: themeId, bounds: grid.bounds,
      scatter: (count, opts) => scatter(grid, heights, rng, count, opts),
      ground: (x, z) => terrainHeight(grid, heights, x, z),
    };
    if (themeId === 'jungle') jungleDecor(ctx);
    else arcticDecor(ctx);
    if (water) {
      const b = grid.bounds;
      const wm = new THREE.MeshStandardMaterial({ color: '#2b93ad', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.82 });
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(b.maxX - b.minX + 560, b.maxZ - b.minZ + 560), wm);
      wp.rotation.x = -Math.PI / 2;
      wp.position.set(b.cx, -1.3, b.cz);
      wp.receiveShadow = true;
      group.add(wp);
      animated.push((t) => {
        wp.position.y = -1.3 + Math.sin(t * 0.8) * 0.06;
      });
    }
  } else {
    spaceDecor({ group, track, rng, density, animated, theme: themeId, bounds: trackBounds(track), ground: () => 0 });
    group.add(spaceStation(track));
  }

  // Props named in the track data.
  for (const pr of track.props) {
    if (pr.type === 'ruins') group.add(propRuins(track, pr, rng));
    else if (pr.type === 'bridge') group.add(propBridge(track, pr));
    else if (pr.type === 'igloos') group.add(propIgloos(track, pr, rng));
    else if (pr.type === 'tunnel') group.add(propTunnel(track, pr));
    else if (pr.type === 'skijump') group.add(propSkiJump(track, pr));
    else if (pr.type === 'lake') group.add(propLake(track, pr));
    else if (pr.type === 'rings') group.add(propRings(track, pr, animated));
  }
  group.add(startGate(track, themeId));
  group.add(roadFeatures(track, theme, animated));

  return {
    group,
    theme,
    themeId,
    sky,
    update(t, dt, camera) {
      if (camera) sky.position.copy(camera.position);
      for (const fn of animated) fn(t, dt);
    },
  };
}
