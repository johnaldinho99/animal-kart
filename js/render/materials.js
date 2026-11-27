// Shared materials, geometries and procedurally drawn textures (no image files).

import * as THREE from 'three';

const matCache = new Map();

/**
 * Smooth-shaded standard material, cached by its settings.
 * opts.flat gives hard facets (used for crystals).
 */
export function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: !!opts.flat,
      roughness: opts.roughness ?? 0.62,
      metalness: opts.metalness ?? 0,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: opts.opacity != null && opts.opacity < 1,
      opacity: opts.opacity ?? 1,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: opts.depthWrite ?? true,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Unlit, glowing material (does not need light). */
export function glow(color, opacity = 1, additive = false) {
  const key = `glow|${color}|${opacity}|${additive}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1 || additive,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive && opacity >= 1,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    matCache.set(key, m);
  }
  return m;
}

const geoCache = new Map();
function cachedGeo(key, make) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

// Geometry detail: 1 = full, lower on the "low" graphics setting.
let detail = 1;
export function setDetail(d) {
  detail = d;
}
const seg = (n, min = 3) => Math.max(min, Math.round(n * detail));

/**
 * A box with rounded edges (w x h x d, edge radius r). Built from a subdivided box whose
 * vertices are pushed onto the rounded surface, so the normals stay smooth round the edges.
 */
function roundedBox(w, h, d, r, steps = 2) {
  r = Math.max(0.0005, Math.min(r, w / 2, h / 2, d / 2));
  const n = steps * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const half = 0.5 / n;
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const v = new THREE.Vector3();
  const nv = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    nv.set(v.x - Math.sign(v.x) * half, v.y - Math.sign(v.y) * half, v.z - Math.sign(v.z) * half).normalize();
    pos.setXYZ(i, inner.x * Math.sign(v.x) + nv.x * r, inner.y * Math.sign(v.y) + nv.y * r, inner.z * Math.sign(v.z) + nv.z * r);
    nor.setXYZ(i, nv.x, nv.y, nv.z);
  }
  return g;
}

/** Welds vertices at the same position (a tiny version of BufferGeometryUtils.mergeVertices). */
function mergeVertices(g) {
  const pos = g.attributes.position;
  const map = new Map();
  const verts = [];
  const index = [];
  const src = g.index ? g.index.array : null;
  const count = src ? src.length : pos.count;
  for (let k = 0; k < count; k++) {
    const i = src ? src[k] : k;
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let id = map.get(key);
    if (id == null) {
      id = verts.length / 3;
      verts.push(x, y, z);
      map.set(key, id);
    }
    index.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  return out;
}

/** An icosphere pushed in and out by a little noise: smooth, round rocks and bushes. */
function blob(seed, amount = 0.18, sub = 3) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, sub));
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const a = seed * 1.7 + 0.3;
  const b = seed * 2.9 + 1.1;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 2.3 + a) * Math.sin(v.y * 2.9 + b) * Math.sin(v.z * 2.1 + a * 0.7)
      + 0.5 * Math.sin(v.x * 5.1 + b) * Math.sin(v.z * 4.7 + a);
    v.multiplyScalar(1 + n * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * A tube along `points` whose radius goes from r0 to r1: bent palm trunks, branches,
 * tails. Smooth normals; u runs round the tube and v along it.
 */
export function taperedTube(points, r0, r1, radial = 10, along = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(along, false);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    curve.getPointAt(t, P);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      N.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize();
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r);
      nor.push(N.x, N.y, N.z);
      uv.push(j / radial, t);
    }
  }
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** A curved, pointed leaf along +z (length 1), `width` wide, drooping by `droop`. Use double-sided. */
function leafGeometry(width = 0.35, droop = 0.35, steps = 7, fold = 0.25) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const w = Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.8 * width;
    const y = -t * t * droop;
    // left edge, the raised middle rib, right edge
    pos.push(-w, y - w * fold, t, 0, y, t, w, y - w * fold, t);
  }
  for (let i = 0; i < steps; i++) {
    const a = i * 3;
    const b = a + 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const geo = {
  sphere: (q = 1) => cachedGeo(`sphere${q}|${detail}`, () => new THREE.SphereGeometry(1, seg(q > 1 ? 26 : 18), seg(q > 1 ? 18 : 13))),
  lowSphere: () => cachedGeo(`lowSphere|${detail}`, () => new THREE.SphereGeometry(1, seg(14), seg(10))),
  hemi: () => cachedGeo(`hemi|${detail}`, () => new THREE.SphereGeometry(1, seg(24), seg(10), 0, Math.PI * 2, 0, Math.PI / 2)),
  box: () => cachedGeo('box', () => new THREE.BoxGeometry(1, 1, 1)),
  /** Rounded box with real dimensions (no scaling needed, so the edges stay round). */
  rbox: (w, h, d, r) => cachedGeo(`rbox${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r.toFixed(3)}`, () => roundedBox(w, h, d, r)),
  cyl: (n = 20) => cachedGeo(`cyl${n}|${detail}`, () => new THREE.CylinderGeometry(1, 1, 1, seg(n))),
  cone: (n = 20) => cachedGeo(`cone${n}|${detail}`, () => new THREE.ConeGeometry(1, 1, seg(n))),
  tapered: (top, n = 18) => cachedGeo(`tap${top}|${n}|${detail}`, () => new THREE.CylinderGeometry(top, 1, 1, seg(n))),
  torus: (tube = 0.2, arc = Math.PI * 2) => cachedGeo(`torus${tube}|${arc}|${detail}`, () => new THREE.TorusGeometry(1, tube, seg(10), seg(30), arc)),
  capsule: (len = 1) => cachedGeo(`caps${len}|${detail}`, () => new THREE.CapsuleGeometry(1, len, seg(8), seg(20))),
  ico: (d = 0) => cachedGeo(`ico${d}`, () => new THREE.IcosahedronGeometry(1, d)),
  dodeca: () => cachedGeo('dodeca', () => new THREE.DodecahedronGeometry(1, 0)),
  octa: () => cachedGeo('octa', () => new THREE.OctahedronGeometry(1, 0)),
  blob: (seed = 1, amount = 0.18, sub = 3) => cachedGeo(`blob${seed}|${amount}|${sub}|${detail}`, () => blob(seed, amount, detail < 1 ? Math.max(1, sub - 1) : sub)),
  leaf: (width = 0.35, droop = 0.35) => cachedGeo(`leaf${width}|${droop}`, () => leafGeometry(width, droop)),
};

// ---- canvas textures --------------------------------------------------------

export function canvasTexture(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 8;
  return t;
}

/** Soft round speckles, `count` of them, in random colours from `colors`. */
function speckle(g, w, h, colors, count, rMin = 0.8, rMax = 2.4, alpha = 0.55) {
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.35 + Math.random() * 0.65);
    g.fillStyle = colors[i % colors.length];
    const r = rMin + Math.random() * (rMax - rMin);
    g.beginPath();
    g.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

function softBand(g, x, width, h, color) {
  const grd = g.createLinearGradient(x, 0, x + width, 0);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.5, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(x, 0, width, h);
}

function curbs(g, w, h, a, b) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? a : b;
    g.fillRect(0, (i * h) / n, w * 0.045, h / n);
    g.fillRect(w * 0.955, (i * h) / n, w * 0.045, h / n);
  }
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(w * 0.045, 0, w * 0.006, h);
  g.fillRect(w * 0.949, 0, w * 0.006, h);
}

/** Road surface per theme. u runs across the road, v along it (repeats). */
export function roadTexture(theme) {
  return canvasTexture(512, 512, (g, w, h) => {
    if (theme === 'jungle') {
      g.fillStyle = '#b37c4b';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, ['#9c6a3e', '#c9925c', '#8a5c35', '#a87444', '#d3a06a'], 9000);
      speckle(g, w, h, ['#7e5531', '#6f4a2a'], 500, 2, 5, 0.25);
      softBand(g, w * 0.24, w * 0.14, h, 'rgba(85,52,26,0.35)');
      softBand(g, w * 0.62, w * 0.14, h, 'rgba(85,52,26,0.35)');
      curbs(g, w, h, '#f4efe6', '#d6453a');
    } else if (theme === 'arctic') {
      g.fillStyle = '#dde8f3';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, ['#c7d6e6', '#f4f8fd', '#b9c9dc', '#e9f0f8', '#ffffff'], 9000);
      softBand(g, w * 0.24, w * 0.13, h, 'rgba(110,135,170,0.28)');
      softBand(g, w * 0.63, w * 0.13, h, 'rgba(110,135,170,0.28)');
      curbs(g, w, h, '#ffffff', '#2f6fd6');
    } else {
      g.fillStyle = '#2a1f4a';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, ['#33265a', '#241a40', '#3a2c66'], 4000);
      g.strokeStyle = 'rgba(120,220,255,0.28)';
      g.lineWidth = 3;
      for (let x = 0; x <= w; x += w / 8) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (let y = 0; y <= h; y += h / 8) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.fillStyle = '#4ff0ff';
      g.fillRect(0, 0, w * 0.035, h);
      g.fillStyle = '#ff4fd8';
      g.fillRect(w * 0.965, 0, w * 0.035, h);
    }
  }, { repeat: true });
}

/** A puddle-shaped patch with soft edges, stretched over a whole surface patch. */
function patchTexture(draw) {
  return canvasTexture(256, 512, (g, w, h) => {
    g.save();
    g.filter = 'blur(6px)';
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const y = h * (0.12 + (i / 8) * 0.76);
      const rx = w * (0.36 + Math.sin(i * 1.7) * 0.06);
      g.ellipse(w / 2 + Math.sin(i * 2.3) * w * 0.04, y, rx, h * 0.12, 0, 0, Math.PI * 2);
    }
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
    g.globalCompositeOperation = 'source-in';
    draw(g, w, h);
    g.globalCompositeOperation = 'source-over';
  });
}

export function mudTexture() {
  return patchTexture((g, w, h) => {
    g.fillStyle = '#5b3b1d';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#6e4824', '#4a2f16', '#7a522b'], 2500, 2, 6, 0.6);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = 'rgba(160,120,80,0.35)';
      g.beginPath();
      g.ellipse(w * (0.25 + Math.random() * 0.5), h * Math.random(), 10 + Math.random() * 22, 6 + Math.random() * 12, Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

export function iceTexture() {
  return patchTexture((g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#9fe4ff');
    grd.addColorStop(0.5, '#5cc4f2');
    grd.addColorStop(1, '#b8ecff');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      let x = Math.random() * w;
      let y = Math.random() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (Math.random() - 0.5) * 60;
        y += (Math.random() - 0.5) * 60;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

export function checkerTexture() {
  return canvasTexture(128, 32, (g, w, h) => {
    const n = 16;
    const s = w / n;
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < h / s; y++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#f5f5f5';
        g.fillRect(x * s, y * s, s, s);
      }
    }
  });
}

export function chevronTexture(color) {
  return canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    for (let y = 0; y < h; y += 32) {
      g.beginPath();
      g.moveTo(6, y + 26);
      g.lineTo(w / 2, y + 6);
      g.lineTo(w - 6, y + 26);
      g.lineTo(w - 6, y + 34);
      g.lineTo(w / 2, y + 14);
      g.lineTo(6, y + 34);
      g.closePath();
      g.fill();
    }
  }, { repeat: true });
}

export function pawTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#ffd34d');
    grd.addColorStop(0.5, '#ff7ac6');
    grd.addColorStop(1, '#5fd3ff');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = 'rgba(255,255,255,0.95)';
    const pad = (x, y, rx, ry) => {
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    };
    pad(64, 78, 22, 18);
    pad(36, 50, 9, 11);
    pad(54, 36, 9, 11);
    pad(74, 36, 9, 11);
    pad(92, 50, 9, 11);
  });
}

export function stripeTexture(a, b, stripes = 8) {
  return canvasTexture(64, 64, (g, w, h) => {
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect(0, (i * h) / stripes, w, h / stripes);
    }
  }, { repeat: true });
}

/** Soft round sprite for particles and glows. */
export function softDotTexture() {
  return canvasTexture(64, 64, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  });
}

/** Banded planet texture. */
export function planetTexture(colors, seed = 1) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return canvasTexture(256, 128, (g, w, h) => {
    let y = 0;
    while (y < h) {
      const bh = 4 + rnd() * 18;
      g.fillStyle = colors[Math.floor(rnd() * colors.length)];
      g.fillRect(0, y, w, bh + 1);
      y += bh;
    }
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.08})`;
      g.beginPath();
      g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 30, 2 + rnd() * 5, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
}

// ---- more textures for the decorations ------------------------------------------------

/** Tiny seeded random for repeatable textures. */
function seeded(seed) {
  let x = seed * 9301 + 49297;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
}

/** Bark with rings (palm trunks) or streaks (other trees). u = round, v = along. */
export function barkTexture(base, dark, rings = true) {
  return canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const r = seeded(3);
    if (rings) {
      for (let y = 0; y < h; y += 14 + r() * 6) {
        g.fillStyle = dark;
        g.globalAlpha = 0.5;
        g.fillRect(0, y, w, 3 + r() * 2);
      }
    } else {
      for (let i = 0; i < 40; i++) {
        g.fillStyle = dark;
        g.globalAlpha = 0.25 + r() * 0.3;
        g.fillRect(r() * w, r() * h, 1 + r() * 2, 10 + r() * 40);
      }
    }
    g.globalAlpha = 1;
  }, { repeat: true });
}

/** White birch bark with dark marks. */
export function birchTexture() {
  return canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#f2f2ee';
    g.fillRect(0, 0, w, h);
    const r = seeded(11);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = r() < 0.7 ? '#2b2b2b' : '#7d7d78';
      const y = r() * h;
      g.fillRect(r() * w * 0.6, y, 8 + r() * 30, 2 + r() * 4);
    }
  }, { repeat: true });
}

/** Wooden planks with nails, for crates. */
export function crateTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#b07a42';
    g.fillRect(0, 0, w, h);
    const r = seeded(5);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#a06d39' : '#bd8749';
      g.fillRect(0, (i * h) / 4 + 2, w, h / 4 - 4);
      for (let k = 0; k < 10; k++) {
        g.fillStyle = 'rgba(90,55,25,0.35)';
        g.fillRect(r() * w, (i * h) / 4 + 4 + r() * (h / 4 - 10), 10 + r() * 30, 1.5);
      }
    }
    g.strokeStyle = '#6b4220';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.beginPath();
    g.moveTo(8, 8);
    g.lineTo(w - 8, h - 8);
    g.stroke();
    g.fillStyle = '#3d2a18';
    for (const [x, y] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) {
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Carved stone with spiral marks (the rolling temple boulder). */
export function carvedStoneTexture() {
  return canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#9a9483';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#8a8474', '#aaa493', '#7d7868'], 2500, 1, 3, 0.5);
    g.strokeStyle = 'rgba(60,55,45,0.6)';
    g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const cx = (i + 0.5) * (w / 4);
      g.beginPath();
      for (let a = 0; a < Math.PI * 6; a += 0.2) {
        const r = a * 2.2;
        g.lineTo(cx + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(80,130,60,0.35)';
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 20, 5 + Math.random() * 10, 0, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: true });
}

/** A carved totem face, for the jungle bumpers. */
export function totemTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#9b5e2e';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const y0 = (i * h) / 3;
      g.fillStyle = ['#c0392b', '#2e86c1', '#27ae60'][i];
      g.fillRect(0, y0 + 4, w, 8);
      g.fillStyle = '#f4d03f';
      for (const x of [w * 0.32, w * 0.68]) {
        g.beginPath();
        g.ellipse(x, y0 + h / 6, 18, 14, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1b1b1b';
        g.beginPath();
        g.arc(x, y0 + h / 6, 7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#f4d03f';
      }
      g.fillStyle = '#5d2e0f';
      g.fillRect(w * 0.35, y0 + h / 4 + 6, w * 0.3, 12);
      g.fillStyle = '#ffffff';
      for (let k = 0; k < 5; k++) g.fillRect(w * 0.36 + k * 14, y0 + h / 4 + 6, 8, 6);
    }
  }, { repeat: true });
}

/** Planet surfaces. kind: 'bands' | 'rock' | 'lava' | 'earth' | 'ice' | 'moon' | 'swirl'. */
export function planetSurface(kind, colors, seed = 1) {
  const r = seeded(seed);
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, w, h);
    if (kind === 'bands' || kind === 'swirl') {
      let y = 0;
      while (y < h) {
        const bh = 4 + r() * 22;
        g.fillStyle = colors[Math.floor(r() * colors.length)];
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + y) * (kind === 'swirl' ? 8 : 2));
        g.lineTo(w, y + bh);
        for (let x = w; x >= 0; x -= 16) g.lineTo(x, y + bh + Math.sin(x * 0.025 + y * 2) * (kind === 'swirl' ? 8 : 2));
        g.closePath();
        g.fill();
        y += bh;
      }
      if (kind === 'bands') {
        g.fillStyle = colors[colors.length - 1];
        g.globalAlpha = 0.8;
        g.beginPath();
        g.ellipse(w * 0.62, h * 0.62, 34, 18, 0, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
    } else if (kind === 'earth') {
      g.fillStyle = colors[1];
      for (let i = 0; i < 14; i++) {
        g.beginPath();
        const cx = r() * w;
        const cy = h * (0.2 + r() * 0.6);
        for (let a = 0; a < Math.PI * 2; a += 0.4) {
          const rr = 20 + r() * 40;
          g.lineTo(cx + Math.cos(a) * rr * 1.6, cy + Math.sin(a) * rr);
        }
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, 14);
      g.fillRect(0, h - 14, w, 14);
    } else {
      // rock, lava, ice, moon: blotches and craters
      for (let i = 0; i < 300; i++) {
        g.globalAlpha = 0.25 + r() * 0.4;
        g.fillStyle = colors[1 + Math.floor(r() * (colors.length - 1))];
        g.beginPath();
        g.ellipse(r() * w, r() * h, 4 + r() * 26, 3 + r() * 16, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      if (kind === 'moon' || kind === 'rock') {
        for (let i = 0; i < 40; i++) {
          const x = r() * w;
          const y = r() * h;
          const rr = 3 + r() * 14;
          g.fillStyle = 'rgba(0,0,0,0.25)';
          g.beginPath();
          g.arc(x, y, rr, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.25)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(x - 1, y - 1, rr, Math.PI, Math.PI * 1.8);
          g.stroke();
        }
      }
      if (kind === 'lava' || kind === 'ice') {
        g.strokeStyle = kind === 'lava' ? '#ff7a1a' : '#ffffff';
        g.lineWidth = kind === 'lava' ? 3 : 2;
        for (let i = 0; i < 30; i++) {
          g.beginPath();
          let x = r() * w;
          let y = r() * h;
          g.moveTo(x, y);
          for (let k = 0; k < 6; k++) {
            x += (r() - 0.5) * 50;
            y += (r() - 0.5) * 30;
            g.lineTo(x, y);
          }
          g.stroke();
        }
      }
    }
  });
}

/** Glowing cracks for the lava planet (used as emissive map). */
export function lavaGlowTexture(seed = 4) {
  const r = seeded(seed);
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ff6a00';
    g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      g.lineWidth = 2 + r() * 4;
      g.beginPath();
      let x = r() * w;
      let y = r() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += (r() - 0.5) * 60;
        y += (r() - 0.5) * 36;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

/** Soft white clouds on a transparent background (an extra sphere round the earth planet). */
export function cloudTexture(seed = 2) {
  const r = seeded(seed);
  return canvasTexture(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.filter = 'blur(4px)';
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 60; i++) {
      g.beginPath();
      g.ellipse(r() * w, h * (0.1 + r() * 0.8), 10 + r() * 40, 4 + r() * 10, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Ring for gas giants and the black hole's disk: radial gradient bands. */
export function ringTexture(colors, seed = 3) {
  const r = seeded(seed);
  return canvasTexture(256, 8, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      g.fillStyle = colors[Math.floor((x / w) * colors.length + r() * 0.6) % colors.length];
      g.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(x * 0.11 + r()));
      g.fillRect(x, 0, 1, h);
    }
    g.globalAlpha = 1;
  });
}

/** A neon sign with text on a dark panel. */
export function neonSignTexture(text, color = '#4ff0ff', glowColor = '#ff4fd8') {
  return canvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = 'rgba(12,8,30,0.92)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = glowColor;
    g.lineWidth = 12;
    g.shadowColor = glowColor;
    g.shadowBlur = 30;
    g.strokeRect(16, 16, w - 32, h - 32);
    g.font = '900 120px system-ui, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 40;
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 6);
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.5;
    g.fillText(text, w / 2, h / 2 + 6);
    g.globalAlpha = 1;
  });
}

/** Big chevron arrow sign for corners. */
export function arrowSignTexture(fg, bg, left = true) {
  return canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 70;
      g.beginPath();
      if (left) {
        g.moveTo(x + 40, 14);
        g.lineTo(x, h / 2);
        g.lineTo(x + 40, h - 14);
        g.lineTo(x + 62, h - 14);
        g.lineTo(x + 22, h / 2);
        g.lineTo(x + 62, 14);
      } else {
        g.moveTo(x, 14);
        g.lineTo(x + 40, h / 2);
        g.lineTo(x, h - 14);
        g.lineTo(x + 22, h - 14);
        g.lineTo(x + 62, h / 2);
        g.lineTo(x + 22, 14);
      }
      g.closePath();
      g.fill();
    }
  });
}

/** Spiral galaxy sprite. */
export function galaxyTexture() {
  return canvasTexture(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    const c = w / 2;
    const grd = g.createRadialGradient(c, c, 0, c, c, c * 0.35);
    grd.addColorStop(0, 'rgba(255,240,220,1)');
    grd.addColorStop(1, 'rgba(255,200,160,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1600; i++) {
      const arm = i % 2;
      const t = Math.random();
      const a = t * Math.PI * 3 + arm * Math.PI + (Math.random() - 0.5) * 0.5;
      const r = t * c * 0.95;
      g.fillStyle = `rgba(${200 + Math.random() * 55},${180 + Math.random() * 60},255,${0.5 * (1 - t)})`;
      g.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 2, 2);
    }
  });
}

/** Window with warm light and a cross (cabins). */
export function windowTexture() {
  return canvasTexture(64, 64, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 1.4);
    grd.addColorStop(0, '#fff3c4');
    grd.addColorStop(1, '#ffad42');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a3a1e';
    g.fillRect(w / 2 - 3, 0, 6, h);
    g.fillRect(0, h / 2 - 3, w, 6);
    g.strokeStyle = '#5a3a1e';
    g.lineWidth = 8;
    g.strokeRect(0, 0, w, h);
  });
}
