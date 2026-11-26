// The Three.js side of the game: owns the WebGL renderer, the race scene, the cameras,
// the menu showroom and the podium. Reads race state every frame; never changes it.

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildWorld } from './world.js';
import { buildKart, buildItemModel, buildItemBox, buildCharacter } from './models.js';
import { Effects } from './effects.js';
import { mat, glow, geo, canvasTexture } from './materials.js';
import { clamp, lerp, damp, wrapAngle } from '../core/math.js';

const tmp = new THREE.Vector3();

function toWorld(root, lx, ly, lz, out = new THREE.Vector3()) {
  const h = root.rotation.y;
  const c = Math.cos(h);
  const s = Math.sin(h);
  out.set(root.position.x + lx * c + lz * s, root.position.y + ly, root.position.z - lx * s + lz * c);
  return out;
}

function gradientDome(top, bottom) {
  const tex = canvasTexture(4, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, top);
    grd.addColorStop(1, bottom);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
  const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  return new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), m);
}

export class GameRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.3, 3000);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#444444', 1.5);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.5);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -70;
    sc.right = 70;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 1;
    sc.far = 420;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sunDir = new THREE.Vector3(0.5, 1, 0.3).normalize();
    this.effects = new Effects(this.scene);

    this.worldCache = new Map();
    this.world = null;
    this.race = null;
    this.kartViews = [];
    this.itemViews = new Map();
    this.boxViews = [];
    this.time = 0;
    this.cam = { heading: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 70, init: false, shake: 0, orbit: 0 };
    this.mode = 'race';
    this.follow = null;
    this.demoSwitch = 0;

    this._buildShowroom();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._applyShowOffset();
    this._pointScale();
  }

  /** Shifts the showroom/podium view so the models sit beside or between the menu panels. */
  _applyShowOffset() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.showCam.aspect = w / h;
    if (this.mode === 'podium') this.showCam.setViewOffset(w, h, 0, h * 0.1, w, h);
    else if (w > 900) this.showCam.setViewOffset(w, h, -w * 0.21, h * 0.14, w, h);
    else this.showCam.clearViewOffset();
    this.showCam.updateProjectionMatrix();
  }

  _pointScale() {
    const h = this.renderer.getDrawingBufferSize(tmp).y;
    this.effects.setScale(h / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
    this.showFx?.setScale(h / (2 * Math.tan((this.showCam.fov * Math.PI) / 360)));
  }

  /** Builds (or reuses) the world for a track; call before the race starts. */
  prepareWorld(track) {
    let world = this.worldCache.get(track.id);
    if (!world) {
      world = buildWorld(track);
      this.worldCache.set(track.id, world);
    }
    return world;
  }

  loadRace(race, { demo = false } = {}) {
    this.race = race;
    this.demo = demo;
    if (this.world) this.scene.remove(this.world.group);
    this.world = this.prepareWorld(race.track);
    this.scene.add(this.world.group);
    const th = this.world.theme;
    this.scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
    this.scene.background = new THREE.Color(th.skyBottom);
    this.hemi.color.set(th.hemi[0]);
    this.hemi.groundColor.set(th.hemi[1]);
    this.hemi.intensity = th.hemi[2];
    this.sun.color.set(th.sun[0]);
    this.sun.intensity = th.sun[1];
    this.sunDir.set(...th.sunDir).normalize();
    this.renderer.toneMappingExposure = th.exposure;

    for (const v of this.kartViews) this.scene.remove(v.root);
    this.kartViews = race.karts.map((k) => {
      const v = buildKart(k.character, k.vehicle);
      v.body.rotation.order = 'YXZ';
      Object.assign(v, { kart: k, wheelAngle: 0, pitch: 0, roll: 0, driftYaw: 0 });
      this.scene.add(v.root);
      return v;
    });
    for (const b of this.boxViews) this.scene.remove(b.mesh);
    this.boxViews = race.boxes.map((b) => {
      const mesh = buildItemBox();
      mesh.position.set(b.x, b.y, b.z);
      this.scene.add(mesh);
      return { box: b, mesh, appear: 1 };
    });
    for (const [, m] of this.itemViews) this.scene.remove(m);
    this.itemViews.clear();
    this.effects.clear();
    this.cam.init = false;
    this.follow = race.player ?? race.karts[0];
    this.demoSwitch = 0;
    this.mode = 'race';
  }

  // ---- per frame ----------------------------------------------------------------------------

  render(alpha, dt) {
    this.time += dt;
    if (this.mode === 'showroom' || this.mode === 'podium') {
      this._renderShowroom(dt);
      return;
    }
    const race = this.race;
    if (!race) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    for (const v of this.kartViews) this._syncKart(v, alpha, dt);
    this._syncBoxes(dt);
    this._syncItems(dt);
    this._updateCamera(dt);
    const target = this.kartViews.find((v) => v.kart === this.follow)?.root.position ?? this.cam.look;
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(this.sunDir, 180);
    this.world.update(this.time, dt, this.camera);
    if (this.world.themeId === 'arctic') this.effects.snow(this.camera.position);
    else if (this.world.themeId === 'jungle') this.effects.fireflies(this.camera.position);
    this.effects.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _syncKart(v, alpha, dt) {
    const k = v.kart;
    const x = lerp(k.prevX, k.x, alpha);
    const y = lerp(k.prevY, k.y, alpha);
    const z = lerp(k.prevZ, k.z, alpha);
    const h = k.prevHeading + wrapAngle(k.heading - k.prevHeading) * alpha;
    v.root.position.set(x, y, z);
    v.root.rotation.y = h;
    const hop = k.hop > 0 ? Math.sin((1 - k.hop / CONFIG.drift.hopTime) * Math.PI) * 0.35 : 0;
    const hover = v.veh.hover ? 0.22 + Math.sin(this.time * 5 + k.id) * 0.06 : 0;
    v.body.position.y = hop + hover;
    v.driftYaw = damp(v.driftYaw, k.drift.active ? -k.drift.dir * 0.3 : 0, 10, dt);
    const spin = k.spinTime > 0 ? (1 - k.spinTime / k.spinTotal) * Math.PI * 4 : 0;
    v.body.rotation.y = v.driftYaw + spin;
    const rollTarget = k.drift.active ? k.drift.dir * 0.1 : k.steer * 0.05 * Math.min(1, Math.abs(k.speed) / 20);
    v.roll = damp(v.roll, rollTarget, 8, dt);
    v.body.rotation.z = v.roll;
    const pitchTarget = k.grounded
      ? -Math.atan2(k.vy, Math.max(8, Math.abs(k.speed)))
      : clamp(-k.vy * 0.025, -0.45, 0.35);
    v.pitch = damp(v.pitch, pitchTarget, 8, dt);
    v.body.rotation.x = v.pitch;

    v.wheelAngle += (k.speed * dt) / 0.4;
    for (const w of v.veh.wheels) w.spin.rotation.x = (v.wheelAngle * 0.4) / w.r;
    for (const p of v.veh.steer) p.rotation.y = -k.steer * 0.45;
    v.steeringWheel.rotation.z = -k.steer * 0.9;
    if (v.veh.hover) v.veh.hover.blades.rotation.z += dt * (6 + Math.abs(k.speed));

    const boosting = k.boostTime > 0;
    for (const f of v.flames) {
      f.visible = boosting;
      if (boosting) {
        const s = 0.18 + Math.random() * 0.05;
        f.scale.set(s, s, (0.7 + Math.random() * 0.5) * k.boostPower);
      }
    }
    v.shield.visible = k.shieldTime > 0;
    if (v.shield.visible) v.shield.scale.setScalar(2.1 + Math.sin(this.time * 8) * 0.06);
    const blink = k.invulnTime > 0 && k.spinTime <= 0 && k.falling <= 0;
    v.root.visible = !blink || Math.floor(this.time * 16) % 2 === 0;
    v.ch.animate(this.time + k.id * 1.7, k);

    // Particles.
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    if (k.drift.active && k.grounded) {
      for (const side of [-1, 1]) this.effects.driftSparks(toWorld(v.root, side * 0.8, 0.1, -0.85, tmp), k.drift.tier, side, k.vx, k.vz);
    }
    if (boosting) {
      for (const e of v.veh.exhausts) this.effects.flame(toWorld(v.root, e.x, e.y + v.body.position.y, e.z - 0.3, tmp), fx, fz, k.boostPower);
      if (k.character.id === 'lamaval' && Math.random() < 0.5) this.effects.spout(toWorld(v.root, 0, 1.4, -0.35, tmp));
    }
    if (k.grounded && Math.abs(k.speed) > 6 && (k.surface === 'offroad' || k.surface === 'mud') && Math.random() < 0.6) {
      const kind = k.surface === 'mud' ? 'mud' : this.world.themeId === 'arctic' ? 'arctic' : 'offroad';
      this.effects.dust(toWorld(v.root, (Math.random() - 0.5) * 1.6, 0, -1, tmp), kind, k.vx, k.vz);
    }
    if (k.grounded && k.surface === 'ice' && Math.abs(k.speed) > 10 && Math.random() < 0.25) {
      this.effects.dust(toWorld(v.root, (Math.random() - 0.5) * 1.6, 0, -1, tmp), 'ice', k.vx, k.vz);
    }
  }

  _syncBoxes(dt) {
    for (const bv of this.boxViews) {
      const b = bv.box;
      if (!b.active) {
        bv.mesh.visible = false;
        bv.appear = 0;
        continue;
      }
      bv.appear = Math.min(1, bv.appear + dt * 2.5);
      bv.mesh.visible = true;
      bv.mesh.position.y = b.y + Math.sin(this.time * 2 + b.s) * 0.25;
      bv.mesh.rotation.set(this.time * 0.6 + b.lat, this.time * 1.1, 0);
      bv.mesh.scale.setScalar(bv.appear);
    }
  }

  _syncItems(dt) {
    const seen = new Set();
    for (const it of this.race.items) {
      seen.add(it.id);
      let m = this.itemViews.get(it.id);
      if (!m) {
        m = buildItemModel(it.type);
        m.rotation.y = Math.random() * Math.PI * 2;
        this.scene.add(m);
        this.itemViews.set(it.id, m);
      }
      m.position.set(it.x, it.y, it.z);
      if (it.type === 'coconut') {
        m.rotation.y = Math.atan2(it.vx, it.vz);
        m.rotation.x += dt * 14;
      } else if (it.type === 'bee') {
        m.rotation.y = it.heading;
        const flap = Math.sin(this.time * 60) * 0.6;
        m.userData.wings?.forEach((w, i) => {
          w.rotation.z = (i ? -1 : 1) * flap;
        });
      } else if (it.type === 'tornado') {
        m.rotation.y += dt * 10;
        if (Math.random() < 0.5) this.effects.dust(tmp.set(it.x, it.y, it.z), this.world.themeId === 'arctic' ? 'arctic' : this.world.themeId === 'space' ? 'space' : 'offroad', 0, 0);
      } else if (it.airborne) {
        m.rotation.x += dt * 9;
      } else if (it.type === 'banana') {
        m.rotation.x = 0;
      }
    }
    for (const [id, m] of this.itemViews) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        this.itemViews.delete(id);
      }
    }
  }

  _updateCamera(dt) {
    const race = this.race;
    const cs = this.cam;
    if (this.demo) {
      this.demoSwitch -= dt;
      if (this.demoSwitch <= 0 || !this.follow) {
        const ks = race.karts;
        this.follow = ks[Math.floor(Math.random() * ks.length)];
        this.demoSwitch = 9;
        cs.init = false;
      }
    }
    const v = this.kartViews.find((kv) => kv.kart === this.follow);
    if (!v) return;
    const k = v.kart;
    const pos = v.root.position;
    const h = v.root.rotation.y;
    if (!cs.init) {
      cs.heading = h;
      cs.pos.set(pos.x - Math.sin(h) * 8, pos.y + 3.5, pos.z - Math.cos(h) * 8);
      cs.look.copy(pos);
      cs.init = true;
    }
    cs.heading += wrapAngle(h - cs.heading) * (1 - Math.exp(-(k.spinTime > 0 ? 1.5 : 5) * dt));
    const dist = this.demo ? 10.5 : 7.4;
    const height = this.demo ? 4.2 : 3.1;
    let yaw = cs.heading;
    if (this.demo) yaw += Math.sin(this.time * 0.17) * 0.45;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const desired = tmp.set(pos.x - fx * dist, pos.y + height, pos.z - fz * dist);
    const look = new THREE.Vector3(pos.x + Math.sin(cs.heading) * 3, pos.y + 1.3, pos.z + Math.cos(cs.heading) * 3);

    if (!this.demo && race.phase === 'intro') {
      const t = clamp(race.phaseTime / CONFIG.introTime, 0, 1);
      const e = t * t * (3 - 2 * t);
      const f0 = race.track.frameAt(18);
      const g0 = race.track.frameAt(-18);
      const start = new THREE.Vector3(f0.x + f0.nx * 14, f0.y + 15, f0.z + f0.nz * 14);
      const startLook = new THREE.Vector3(g0.x, g0.y + 1, g0.z);
      cs.pos.lerpVectors(start, desired, e);
      cs.look.lerpVectors(startLook, look, e);
    } else if (!this.demo && k.finished) {
      cs.orbit += dt * 0.35;
      const a = h + Math.PI * 0.75 + cs.orbit;
      const want = new THREE.Vector3(pos.x + Math.sin(a) * 8.5, pos.y + 3.4, pos.z + Math.cos(a) * 8.5);
      cs.pos.lerp(want, 1 - Math.exp(-2.5 * dt));
      cs.look.lerp(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), 1 - Math.exp(-4 * dt));
    } else {
      cs.pos.x = desired.x;
      cs.pos.z = desired.z;
      cs.pos.y = damp(cs.pos.y, desired.y, k.falling > 0 ? 1 : 7, dt);
      cs.look.lerp(look, 1 - Math.exp(-14 * dt));
      if (k.falling > 0) cs.look.y = Math.max(cs.look.y, pos.y + 1);
    }
    // Keep the camera above the road.
    const p = race.track.project(cs.pos.x, cs.pos.z, k.trackIdx, cs.pos.y);
    if (Math.abs(p.lateral) < p.hw + 6) cs.pos.y = Math.max(cs.pos.y, p.cy + 1.4);

    const speedF = clamp(Math.abs(k.speed) / k.params.topSpeed, 0, 1.4);
    const fov = (this.demo ? 60 : 68) + speedF * 4 + (k.boostTime > 0 ? 7 : 0);
    cs.fov = damp(cs.fov, fov, 4, dt);
    cs.shake = Math.max(0, cs.shake - dt * 2.5);
    this.camera.position.copy(cs.pos);
    if (cs.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * cs.shake;
      this.camera.position.y += (Math.random() - 0.5) * cs.shake;
    }
    this.camera.lookAt(cs.look);
    if (this.debugCam) {
      this.camera.position.set(...this.debugCam.pos);
      this.camera.lookAt(...this.debugCam.look);
    }
    if (Math.abs(this.camera.fov - cs.fov) > 0.05) {
      this.camera.fov = cs.fov;
      this.camera.updateProjectionMatrix();
      this._pointScale();
    }
  }

  /** Visual reactions to race events (sound is handled elsewhere). */
  onEvents(events) {
    for (const e of events) {
      const k = e.kart;
      const isFollowed = k && k === this.follow;
      switch (e.type) {
        case 'hit':
          this.effects.hitStars(k.x, k.y, k.z);
          if (isFollowed) this.cam.shake = 0.6;
          break;
        case 'boxPickup':
          this.effects.boxBurst(e.box.x, e.box.y, e.box.z);
          break;
        case 'itemClash':
          this.effects.burst(e.x, e.y, e.z, [new THREE.Color('#ffd23f'), new THREE.Color('#ffffff')], 18, 7);
          this.effects.smoke(e.x, e.y, e.z, 8);
          break;
        case 'shieldPop':
          this.effects.burst(k.x, k.y + 1.2, k.z, [new THREE.Color('#9be8ff'), new THREE.Color('#ffffff')], 26, 7, 0.5);
          break;
        case 'sticky':
          this.effects.splash(k.x, k.y, k.z, '#f2a516');
          break;
        case 'land':
          if (e.strength > 8) this.effects.smoke(k.x, k.y, k.z, 6);
          if (isFollowed && e.strength > 10) this.cam.shake = 0.35;
          break;
        case 'wall':
          if (isFollowed && e.strength > 12) this.cam.shake = 0.3;
          break;
        case 'miniTurbo':
        case 'startBoost':
          for (const v of this.kartViews) {
            if (v.kart === k) this.effects.burst(k.x, k.y + 0.5, k.z, [new THREE.Color(['#ffe14a', '#ff4a3a', '#5dff6a'][(e.tier ?? 1) - 1])], 10, 4, 0.5, 0.4);
          }
          break;
        case 'finish':
          if (k.isPlayer) this.effects.confetti(k.x, k.y, k.z, 120);
          break;
        case 'respawn':
          this.effects.burst(k.x, k.y, k.z, [new THREE.Color('#ffffff'), new THREE.Color('#9be8ff')], 20, 5, 0.5);
          break;
        default:
          break;
      }
    }
  }

  // ---- showroom and podium ---------------------------------------------------------------------

  _buildShowroom() {
    const s = new THREE.Scene();
    s.add(gradientDome('#3a1c71', '#0d1b3d'));
    s.add(new THREE.HemisphereLight('#e8e4ff', '#2a2050', 1.6));
    const key = new THREE.DirectionalLight('#fff4e0', 2.6);
    key.position.set(4, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    s.add(key);
    const rim = new THREE.DirectionalLight('#7fd8ff', 1.4);
    rim.position.set(-6, 4, -6);
    s.add(rim);
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.3, 0.5, 48), mat('#2b2163', { roughness: 0.6, smooth: true }));
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    s.add(floor);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.05, 0.06, 8, 64), glow('#ff7ac6'));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    s.add(ring);
    this.showScene = s;
    this.showFloor = { floor, ring };
    this.showCam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    this.showCam.position.set(0, 3.4, 10.5);
    this.showCam.lookAt(0, 1.0, 0);
    this.showPivot = new THREE.Group();
    s.add(this.showPivot);
    this.podium = new THREE.Group();
    s.add(this.podium);
    this.showFx = new Effects(s);
    this.showKart = null;
  }

  showShowroom(character, vehicle) {
    this.mode = 'showroom';
    this.showFloor.floor.visible = true;
    this.showFloor.ring.visible = true;
    this.podium.clear();
    this.showFx.clear();
    if (this.showKart) this.showPivot.remove(this.showKart.root);
    this.showKart = buildKart(character, vehicle);
    this.showPivot.add(this.showKart.root);
    this.showCam.position.set(0, 3.6, 12.5);
    this.showCam.lookAt(0, 1.0, 0);
    this._applyShowOffset();
    this._pointScale();
  }

  /** Top three on a podium. entries: [{ character, vehicle }] in place order. */
  showPodium(entries) {
    this.mode = 'podium';
    if (this.showKart) this.showPivot.remove(this.showKart.root);
    this.showKart = null;
    this.showFloor.floor.visible = false;
    this.showFloor.ring.visible = false;
    this.podium.clear();
    this.podiumKarts = [];
    const spots = [
      { x: 0, h: 2.2, color: '#ffd23f' },
      { x: -4.4, h: 1.5, color: '#d9dde8' },
      { x: 4.4, h: 1.0, color: '#e09a5a' },
    ];
    entries.slice(0, 3).forEach((e, i) => {
      const sp = spots[i];
      const block = new THREE.Mesh(geo.box(), mat(sp.color, { roughness: 0.4, metalness: 0.3 }));
      block.scale.set(3.6, sp.h, 3.6);
      block.position.set(sp.x, sp.h / 2, 0);
      block.receiveShadow = true;
      block.castShadow = true;
      this.podium.add(block);
      const num = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({
        map: canvasTexture(128, 128, (g) => {
          g.fillStyle = '#ffffff';
          g.font = '900 110px system-ui, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(i + 1), 64, 70);
        }),
        transparent: true,
      }));
      num.position.set(sp.x, sp.h / 2, 1.81);
      this.podium.add(num);
      const kv = buildKart(e.character, e.vehicle);
      kv.root.position.set(sp.x, sp.h, 0);
      kv.root.rotation.y = 0.25 * -Math.sign(sp.x);
      kv.root.scale.setScalar(0.95);
      this.podium.add(kv.root);
      this.podiumKarts.push(kv);
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.5, 0.4, 48), mat('#2b2163', { roughness: 0.6, smooth: true }));
    base.position.y = -0.2;
    base.receiveShadow = true;
    this.podium.add(base);
    this.showCam.position.set(0, 5.5, 22);
    this.showCam.lookAt(0, 2.0, 0);
    this.showFx.clear();
    this.confettiTimer = 0;
    this._applyShowOffset();
    this._pointScale();
  }

  _renderShowroom(dt) {
    if (this.mode === 'showroom' && this.showKart) {
      this.showPivot.rotation.y += dt * 0.55;
      this.showKart.ch.animate(this.time, null);
      if (this.showKart.veh.hover) {
        this.showKart.body.position.y = 0.22 + Math.sin(this.time * 4) * 0.05;
        this.showKart.veh.hover.blades.rotation.z += dt * 8;
      }
    } else if (this.mode === 'podium') {
      this.podiumKarts?.forEach((kv, i) => {
        kv.ch.animate(this.time + i, null);
        kv.body.position.y = Math.max(0, Math.sin(this.time * 4 + i * 1.3)) * (i === 0 ? 0.45 : 0.2);
      });
      this.confettiTimer -= dt;
      if (this.confettiTimer <= 0) {
        this.showFx.confetti(0, 4, 0, 40);
        this.confettiTimer = 0.6;
      }
      this.showCam.position.x = Math.sin(this.time * 0.3) * 2;
      this.showCam.lookAt(0, 2.0, 0);
    }
    this.showFx.update(dt);
    this.renderer.render(this.showScene, this.showCam);
  }
}

/** Renders a small portrait of every character (for the menu cards). */
export function renderPortraits(characters, size = 160) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(size, size);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#55507a', 2.2));
  const key = new THREE.DirectionalLight('#fff4e0', 2.2);
  key.position.set(3, 5, 6);
  scene.add(key);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0, 1.45, 5.6);
  cam.lookAt(0, 1.15, 0);
  const urls = {};
  for (const c of characters) {
    const { group, animate } = buildCharacter(c);
    animate(0.6, null);
    group.rotation.y = 0.4;
    scene.add(group);
    r.render(scene, cam);
    urls[c.id] = r.domElement.toDataURL('image/png');
    scene.remove(group);
  }
  r.dispose();
  r.forceContextLoss();
  return urls;
}
