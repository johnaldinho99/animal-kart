// Obstacles on the road. Pure logic.
//
//   roller  rolls across the road and back (a boulder, a giant snowball, an asteroid).
//           Driving into it spins you out.
//   block   a crate / snowman / crystal in the road. It breaks when you hit it, which
//           costs speed unless you are boosting, and comes back after a while.
//   bumper  a solid post that bounces you away.
// Jump pads are part of the road surface and are handled in kart.js.

import { CONFIG } from '../config.js';
import { hitKart } from './kart.js';

const H = CONFIG.hazards;
const KART_R = CONFIG.physics.kartRadius;

/** Lateral position of a roller at `time`. */
export function rollerLateral(track, h, time) {
  const hw = track.frameAt(h.s).hw;
  return Math.sin((time / h.period) * Math.PI * 2 + h.phase) * (hw + 1.2) * h.amp;
}

function placeAt(track, o, lat) {
  const p = track.pointAt(o.s, lat);
  o.x = p.x;
  o.z = p.z;
  o.lat = lat;
}

export function createHazards(track) {
  return track.hazards.map((h, id) => {
    const cfg = H[h.type];
    const o = {
      id,
      type: h.type,
      s: h.s,
      lat: h.lat ?? 0,
      r: h.r ?? cfg.radius,
      period: h.period ?? cfg.period ?? 0,
      phase: h.phase ?? 0,
      amp: h.amp ?? cfg.amp ?? 0,
      x: 0, y: 0, z: 0,
      vlat: 0,
      roll: 0,
      active: true,
      timer: 0,
      flash: 0,
    };
    placeAt(track, o, o.type === 'roller' ? rollerLateral(track, o, 0) : o.lat);
    o.y = track.heightAt(o.s) + (o.type === 'roller' ? o.r : 0);
    return o;
  });
}

function hitsKart(o, k, radius) {
  const dx = k.x - o.x;
  const dz = k.z - o.z;
  const r = radius + KART_R;
  const base = o.type === 'roller' ? o.y - o.r : o.y;
  return dx * dx + dz * dz < r * r && k.y > base - 2 && k.y < base + radius * 2 + 1.5;
}

function bounceOff(o, k, events) {
  const dx = k.x - o.x;
  const dz = k.z - o.z;
  const d = Math.hypot(dx, dz) || 1e-3;
  const nx = dx / d;
  const nz = dz / d;
  const overlap = o.r + KART_R - d;
  k.x += nx * overlap;
  k.z += nz * overlap;
  const vn = k.vx * nx + k.vz * nz;
  if (vn < 0) {
    const out = Math.max(-vn * H.bumper.restitution, H.bumper.kick);
    k.vx += nx * (out - vn);
    k.vz += nz * (out - vn);
    if (-vn > 3) {
      o.flash = 1;
      events.push({ type: 'bumper', kart: k, hazard: o, strength: -vn });
    }
  }
}

/** Moves the rollers, brings broken blocks back and resolves contact with the karts. */
export function updateHazards(race, dt) {
  const { track, events } = race;
  for (const o of race.hazards) {
    o.flash = Math.max(0, o.flash - dt * 3);
    if (o.type === 'roller') {
      const lat = rollerLateral(track, o, race.time);
      o.vlat = (lat - o.lat) / dt;
      o.roll += (lat - o.lat) / o.r;
      placeAt(track, o, lat);
    } else if (o.type === 'block' && !o.active) {
      o.timer -= dt;
      const clear = race.karts.every((k) => Math.hypot(k.x - o.x, k.z - o.z) > 5);
      if (o.timer <= 0 && clear) {
        o.active = true;
        events.push({ type: 'blockBack', hazard: o });
      }
    }
    for (const k of race.karts) {
      if (k.falling > 0) continue;
      if (o.type === 'roller') {
        if (!hitsKart(o, k, o.r)) continue;
        if (k.cometTime > 0) continue;
        hitKart(k, 'roller', events, null);
      } else if (o.type === 'block') {
        if (!o.active || !hitsKart(o, k, o.r)) continue;
        o.active = false;
        o.timer = H.block.respawn;
        const smash = k.cometTime > 0 || k.boostTime > 0;
        if (!smash) {
          k.vx *= H.block.speedKeep;
          k.vz *= H.block.speedKeep;
          k.wobble = H.block.wobble;
        }
        events.push({ type: 'blockBreak', kart: k, hazard: o, smash });
      } else if (o.type === 'bumper') {
        if (k.cometTime > 0 || !hitsKart(o, k, o.r)) continue;
        bounceOff(o, k, events);
      }
    }
  }
}
