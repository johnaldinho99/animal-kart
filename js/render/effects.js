// Particle effects: drift sparks, boost flames, dust, snow, hit stars, confetti …

import * as THREE from 'three';
import { softDotTexture } from './materials.js';

const VERT = `
  attribute float psize;
  attribute float palpha;
  attribute vec3 pcolor;
  uniform float scale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = pcolor;
    vAlpha = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * scale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  uniform sampler2D map;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = texture2D(map, gl_PointCoord).a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }`;

class ParticleSystem {
  constructor(max, additive, texture) {
    this.max = max;
    this.next = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max).fill(1e9);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, scale: { value: 600 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.geometry = g;
  }

  emit(x, y, z, vx, vy, vz, color, size, life, { gravity = 0, drag = 0.5, grow = 0 } = {}) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
    this.size0[i] = size;
    this.grow[i] = grow;
    this.life[i] = life;
    this.age[i] = 0;
    this.grav[i] = gravity;
    this.drag[i] = drag;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      const t = age / this.life[i];
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
      this.size[i] = this.size0[i] * (1 + this.grow[i] * t);
    }
    const a = this.geometry.attributes;
    a.position.needsUpdate = true;
    a.pcolor.needsUpdate = true;
    a.psize.needsUpdate = true;
    a.palpha.needsUpdate = true;
  }

  clear() {
    this.age.fill(1e9);
    this.alpha.fill(0);
  }
}

const SPARK_COLORS = [null, new THREE.Color('#ffe14a'), new THREE.Color('#ff4a3a'), new THREE.Color('#5dff6a')];
const C = (hex) => new THREE.Color(hex);
const FLAME = [C('#ffb347'), C('#ff7a2a'), C('#fff1a8')];
const DUST = { offroad: C('#8a6a3c'), mud: C('#4d3218'), arctic: C('#ffffff'), space: C('#9f8cff'), ice: C('#d9f6ff') };
const STAR = [C('#ffe14a'), C('#ffffff'), C('#ffb3e6')];
const CONFETTI = ['#ff4a6e', '#ffd23f', '#4ff0ff', '#7dff6a', '#c77dff', '#ff9f43'].map(C);
const GOLD = ['#ffe066', '#fff3b0', '#ffc533'].map(C);
const DEBRIS = {
  jungle: ['#b07a42', '#8a5a2b', '#ffd83b'].map(C),
  arctic: ['#ffffff', '#e3eefc', '#ff8a2a'].map(C),
  space: ['#7ff6ff', '#ff9ff0', '#ffffff'].map(C),
};

export class Effects {
  constructor(scene) {
    const tex = softDotTexture();
    this.glow = new ParticleSystem(3200, true, tex);
    this.soft = new ParticleSystem(2600, false, tex);
    scene.add(this.glow.points);
    scene.add(this.soft.points);
    this.rnd = Math.random;
  }

  setScale(px) {
    this.glow.material.uniforms.scale.value = px;
    this.soft.material.uniforms.scale.value = px;
  }

  update(dt) {
    this.glow.update(dt);
    this.soft.update(dt);
  }

  clear() {
    this.glow.clear();
    this.soft.clear();
  }

  driftSparks(p, tier, side, vx, vz) {
    const col = SPARK_COLORS[tier] ?? C('#cfd6e6');
    const n = tier > 0 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const r = this.rnd;
      this.glow.emit(p.x, p.y + 0.15, p.z,
        vx * 0.3 + (r() - 0.5) * 4 + side * 2, 2 + r() * 3, vz * 0.3 + (r() - 0.5) * 4,
        col, tier > 0 ? 0.55 : 0.3, 0.25 + r() * 0.2, { gravity: 18, drag: 2 });
    }
  }

  flame(p, fx, fz, strength = 1) {
    const r = this.rnd;
    this.glow.emit(p.x, p.y, p.z, -fx * 6 + (r() - 0.5) * 2, 0.5 + r(), -fz * 6 + (r() - 0.5) * 2,
      FLAME[Math.floor(r() * 3)], 0.7 * strength, 0.2 + r() * 0.12, { drag: 3, grow: -0.6 });
  }

  dust(p, kind, vx, vz) {
    const r = this.rnd;
    const col = DUST[kind] ?? DUST.offroad;
    this.soft.emit(p.x + (r() - 0.5), p.y + 0.3, p.z + (r() - 0.5),
      -vx * 0.15 + (r() - 0.5) * 3, 1 + r() * 2, -vz * 0.15 + (r() - 0.5) * 3,
      col, 1.1 + r() * 0.8, 0.6 + r() * 0.4, { gravity: 2, drag: 2, grow: 1.2 });
  }

  burst(x, y, z, colors, count = 24, speed = 8, size = 0.7, life = 0.8) {
    const r = this.rnd;
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const u = r() * 2 - 1;
      const s = speed * (0.5 + r() * 0.5);
      const h = Math.sqrt(1 - u * u);
      this.glow.emit(x, y, z, Math.cos(a) * h * s, Math.abs(u) * s + 2, Math.sin(a) * h * s,
        colors[i % colors.length], size, life * (0.7 + r() * 0.6), { gravity: 10, drag: 1.5 });
    }
  }

  hitStars(x, y, z) {
    this.burst(x, y + 1.6, z, STAR, 28, 9, 0.8, 0.9);
  }

  boxBurst(x, y, z) {
    this.burst(x, y, z, CONFETTI, 22, 7, 0.55, 0.6);
  }

  splash(x, y, z, color) {
    const col = C(color);
    for (let i = 0; i < 18; i++) {
      const r = this.rnd;
      const a = r() * Math.PI * 2;
      this.soft.emit(x, y + 0.3, z, Math.cos(a) * 5 * r(), 3 + r() * 4, Math.sin(a) * 5 * r(), col, 0.6, 0.7, { gravity: 20, drag: 1 });
    }
  }

  smoke(x, y, z, count = 14) {
    const col = C('#b9b4c8');
    for (let i = 0; i < count; i++) {
      const r = this.rnd;
      this.soft.emit(x + (r() - 0.5) * 2, y + r() * 2, z + (r() - 0.5) * 2, (r() - 0.5) * 3, 1 + r() * 2, (r() - 0.5) * 3, col, 2.2, 1.1, { drag: 1.5, grow: 1.5 });
    }
  }

  confetti(x, y, z, count = 80) {
    for (let i = 0; i < count; i++) {
      const r = this.rnd;
      this.soft.emit(x + (r() - 0.5) * 10, y + 6 + r() * 6, z + (r() - 0.5) * 10,
        (r() - 0.5) * 6, r() * 4, (r() - 0.5) * 6,
        CONFETTI[i % CONFETTI.length], 0.45, 2.5 + r() * 1.5, { gravity: 3, drag: 1.2 });
    }
  }

  snow(cam) {
    const r = this.rnd;
    for (let i = 0; i < 3; i++) {
      this.soft.emit(cam.x + (r() - 0.5) * 70, cam.y + 12 + r() * 14, cam.z + (r() - 0.5) * 70,
        (r() - 0.5) * 1.5, -3 - r() * 2, (r() - 0.5) * 1.5, C('#ffffff'), 0.35, 5, { drag: 0.2 });
    }
  }

  fireflies(cam) {
    const r = this.rnd;
    if (r() > 0.35) return;
    this.glow.emit(cam.x + (r() - 0.5) * 80, cam.y - 2 + r() * 6, cam.z + (r() - 0.5) * 80,
      (r() - 0.5) * 1.5, (r() - 0.5) * 0.8, (r() - 0.5) * 1.5, C('#d9ff7a'), 0.4, 3, { drag: 0.1 });
  }

  /** A ring of light racing outwards (the jungle roar). */
  shockwave(x, y, z, color, radius) {
    const col = C(color);
    const n = 110;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sp = radius / 0.5;
      this.glow.emit(x + Math.cos(a), y + 0.6, z + Math.sin(a), Math.cos(a) * sp, 1 + this.rnd() * 2, Math.sin(a) * sp, col, 1.5, 0.5, { drag: 1.2 });
    }
    this.burst(x, y + 1, z, [col, C('#ffffff')], 30, 6, 0.9, 0.5);
  }

  /** Fire streaming off a comet. */
  cometTrail(p, fx, fz) {
    const r = this.rnd;
    for (let i = 0; i < 3; i++) {
      this.glow.emit(p.x + (r() - 0.5) * 2, p.y + (r() - 0.5) * 2, p.z + (r() - 0.5) * 2,
        -fx * 14 + (r() - 0.5) * 4, (r() - 0.5) * 3, -fz * 14 + (r() - 0.5) * 4,
        FLAME[Math.floor(r() * 3)], 1.6 + r(), 0.45 + r() * 0.3, { drag: 2, grow: -0.5 });
    }
  }

  /** Golden sparkles (the golden chili). */
  sparkle(p) {
    const r = this.rnd;
    this.glow.emit(p.x + (r() - 0.5) * 2.2, p.y + 0.5 + r() * 1.5, p.z + (r() - 0.5) * 2.2,
      (r() - 0.5) * 2, 1 + r() * 2, (r() - 0.5) * 2, GOLD[Math.floor(r() * GOLD.length)], 0.45, 0.6, { drag: 1, gravity: -1 });
  }

  /** Bits flying when a crate, snowman or crystal breaks. */
  debris(x, y, z, kind) {
    const cols = DEBRIS[kind] ?? DEBRIS.jungle;
    const r = this.rnd;
    for (let i = 0; i < 34; i++) {
      const a = r() * Math.PI * 2;
      const s = 3 + r() * 7;
      const sys = kind === 'space' ? this.glow : this.soft;
      sys.emit(x, y + 1 + r() * 1.5, z, Math.cos(a) * s, 3 + r() * 6, Math.sin(a) * s, cols[i % cols.length], 0.5 + r() * 0.5, 0.9 + r() * 0.4, { gravity: 18, drag: 0.8 });
    }
    if (kind === 'arctic') this.smoke(x, y, z, 10);
  }

  spout(p) {
    const r = this.rnd;
    this.soft.emit(p.x + (r() - 0.5) * 0.3, p.y, p.z + (r() - 0.5) * 0.3, (r() - 0.5) * 2, 7 + r() * 3, (r() - 0.5) * 2,
      C('#bfe9ff'), 0.4, 0.8, { gravity: 18, drag: 0.5 });
  }
}
