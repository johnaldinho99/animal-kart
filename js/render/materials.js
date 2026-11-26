// Shared materials, geometries and procedurally drawn textures (no image files).

import * as THREE from 'three';

const matCache = new Map();

/** Flat-shaded standard material, cached by its settings. */
export function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: opts.smooth ? false : true,
      roughness: opts.roughness ?? 0.8,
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

export const geo = {
  sphere: (seg = 1) => cachedGeo(`sphere${seg}`, () => new THREE.SphereGeometry(1, 10 * seg, 8 * seg)),
  lowSphere: () => cachedGeo('lowSphere', () => new THREE.SphereGeometry(1, 6, 4)),
  box: () => cachedGeo('box', () => new THREE.BoxGeometry(1, 1, 1)),
  cyl: (seg = 10) => cachedGeo(`cyl${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg)),
  cone: (seg = 10) => cachedGeo(`cone${seg}`, () => new THREE.ConeGeometry(1, 1, seg)),
  tapered: (top, seg = 10) => cachedGeo(`tap${top}|${seg}`, () => new THREE.CylinderGeometry(top, 1, 1, seg)),
  torus: (tube = 0.2, arc = Math.PI * 2) => cachedGeo(`torus${tube}|${arc}`, () => new THREE.TorusGeometry(1, tube, 8, 20, arc)),
  ico: (detail = 0) => cachedGeo(`ico${detail}`, () => new THREE.IcosahedronGeometry(1, detail)),
  dodeca: () => cachedGeo('dodeca', () => new THREE.DodecahedronGeometry(1, 0)),
  octa: () => cachedGeo('octa', () => new THREE.OctahedronGeometry(1, 0)),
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
