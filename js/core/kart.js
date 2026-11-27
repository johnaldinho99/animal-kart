// Arcade kart physics. Pure logic: no DOM, no Three.js.
//
// A kart keeps a world-space velocity. Each step the engine pushes it along the
// heading and "grip" removes the sideways part; low grip (drift, ice) lets it slide.
// Steering rotates the heading; positive steer turns right (heading decreases).

import { CONFIG, physicsParams } from '../config.js';
import { clamp, approach, wrapAngle, headingOf } from './math.js';

const P = CONFIG.physics;

export function createKart({ id = 0, character, vehicle, isPlayer = false }) {
  return {
    id,
    character,
    vehicle,
    isPlayer,
    name: character.name,
    params: physicsParams(character, vehicle),
    speedMul: 1,
    accelMul: 1,
    x: 0, y: 0, z: 0, heading: 0,
    prevX: 0, prevY: 0, prevZ: 0, prevHeading: 0,
    vx: 0, vz: 0, vy: 0,
    speed: 0,
    grounded: true,
    airTime: 0,
    trackIdx: -1, s: 0, lateral: 0,
    distance: 0, lap: 1, rank: 1,
    lapStart: 0, lapTimes: [],
    finished: false, finishTime: 0, place: 0,
    drift: { active: false, dir: 0, charge: 0, tier: 0 },
    prevDriftInput: false,
    hop: 0,
    boostTime: 0, boostPower: 1,
    spinTime: 0, spinTotal: 1,
    slowTime: 0,
    shieldTime: 0,
    invulnTime: 0,
    falling: 0, fallS: 0,
    item: null, itemUses: 0, itemTimer: 0, roulette: 0, pendingItem: null,
    cometTime: 0, cometS: null, cometLat: 0, wobble: 0, onJumpPad: false,
    catchUp: 0, gapToLeader: 0, overtakeCooldown: 0,
    surface: 'road', onPad: false,
    wrongWayTime: 0, wrongWay: false,
    stuckTime: 0,
    startHold: 0, floodTime: 0,
    throttle: 0, steer: 0,
  };
}

/** Puts a kart on the track at arc length s and lateral offset, facing forward. */
export function placeKart(k, track, s, lateral = 0) {
  const p = track.pointAt(s, lateral);
  k.x = p.x;
  k.z = p.z;
  k.y = track.heightAt(s);
  k.heading = p.heading;
  k.vx = k.vz = k.vy = 0;
  k.grounded = true;
  const proj = track.project(k.x, k.z, -1, k.y);
  k.trackIdx = proj.i;
  k.s = proj.s;
  k.lateral = proj.lateral;
  k.prevX = k.x;
  k.prevY = k.y;
  k.prevZ = k.z;
  k.prevHeading = k.heading;
}

export function giveBoost(k, time, power) {
  if (k.boostTime <= 0) k.boostPower = power;
  else k.boostPower = Math.max(k.boostPower, power);
  k.boostTime = Math.max(k.boostTime, time);
}

export function cancelDrift(k) {
  k.drift.active = false;
  k.drift.charge = 0;
  k.drift.tier = 0;
}

/** True while the three orbiting coconuts can still block a hit. */
function hasOrbit(k) {
  return k.item === 'coconut3' && k.itemUses > 0 && k.roulette <= 0;
}

/**
 * Applies a hit from an item or obstacle. Returns true if it had an effect.
 * kind: 'banana' | 'coconut' | 'bee' | 'tornado' | 'honey' | 'roar' | 'comet' | 'roller'
 */
export function hitKart(k, kind, events, attacker = null) {
  if (k.falling > 0 || k.cometTime > 0 || (k.finished && kind !== 'honey')) return false;
  const I = CONFIG.items;
  if (kind === 'honey') {
    if (k.slowTime <= 0) {
      if (k.shieldTime > 0) {
        k.shieldTime = 0;
        events.push({ type: 'shieldPop', kart: k });
        return false;
      }
      events.push({ type: 'sticky', kart: k });
    }
    k.slowTime = I.honey.slowTime;
    return true;
  }
  if (k.invulnTime > 0) return false;
  if (k.shieldTime > 0) {
    k.shieldTime = 0;
    k.invulnTime = 0.4;
    events.push({ type: 'shieldPop', kart: k });
    return false;
  }
  if ((kind === 'banana' || kind === 'coconut' || kind === 'bee') && hasOrbit(k)) {
    k.itemUses -= 1;
    if (k.itemUses <= 0) {
      k.item = null;
      k.itemUses = 0;
    }
    k.invulnTime = 0.3;
    events.push({ type: 'orbitBlock', kart: k });
    return false;
  }
  const spin = kind === 'tornado' ? I.tornado.spinTime : kind === 'comet' ? I.spinTime * 1.3 : I.spinTime;
  k.spinTime = spin;
  k.spinTotal = spin;
  k.vx *= I.spinKeep;
  k.vz *= I.spinKeep;
  k.boostTime = 0;
  cancelDrift(k);
  const launch = kind === 'tornado' ? I.tornado.launch : kind === 'comet' ? 8 : kind === 'roller' ? 5 : 0;
  if (launch) {
    k.vy = launch;
    k.grounded = false;
  }
  k.invulnTime = spin + I.hitInvuln * 0.5;
  events.push({ type: 'hit', kart: k, kind, attacker });
  return true;
}

function startFalling(k, events) {
  if (k.falling > 0) return;
  k.falling = 1e-4;
  k.fallS = k.s;
  k.grounded = false;
  cancelDrift(k);
  events.push({ type: 'fall', kart: k });
}

/** Puts a fallen kart back on the road a little before where it fell. */
export function respawn(k, track, events) {
  let s = track.wrapS(k.fallS - 6);
  // Falling on the way into a jump puts you down on the far side; you could
  // never make the jump again from a standstill.
  let pastGap = false;
  for (const g of track.gaps) {
    const toGap = track.deltaS(k.fallS, g.s0);
    if (track.inSpan(k.fallS, g) || track.inSpan(s, g) || (toGap >= 0 && toGap < 45)) {
      s = track.wrapS(g.s1 + 5);
      pastGap = true;
    }
  }
  if (!pastGap) {
    for (const r of track.ramps) {
      if (track.inSpan(s, r)) s = track.wrapS(r.s0 - 4);
    }
  }
  placeKart(k, track, s, 0);
  k.y += 2.5;
  k.grounded = false;
  k.falling = 0;
  k.airTime = 0;
  k.spinTime = 0;
  k.boostTime = 0;
  k.slowTime = 0;
  k.cometTime = 0;
  k.cometS = null;
  k.invulnTime = P.respawnInvuln;
  events.push({ type: 'respawn', kart: k });
}

// ---- the comet -----------------------------------------------------------------------

/** No dropping out of comet mode over a hole: the kart would just fall in. */
function cometUnsafe(track, s) {
  for (const g of track.gaps) {
    const d = track.deltaS(s, g.s0);
    if (track.inSpan(s, g) || (d >= 0 && d < 30)) return true;
  }
  return false;
}

/** The comet keeps to the middle but swerves around solid bumpers. */
function cometLane(track, s, hw) {
  let want = 0;
  for (const h of track.hazards) {
    if (h.type !== 'bumper') continue;
    const d = track.deltaS(s, h.s);
    if (d < -4 || d > 40) continue;
    const r = (h.r ?? CONFIG.hazards.bumper.radius) + P.kartRadius + 1.2;
    if (Math.abs(want - h.lat) < r) want = h.lat + (h.lat > 0 ? -r : r);
  }
  return clamp(want, -hw * 0.8, hw * 0.8);
}

/**
 * While the comet lasts the kart flies along the track on its own, ignoring the input.
 * It keeps its own arc length (cometS) instead of re-projecting every step, so ramps
 * and slopes can never hold it back.
 */
function stepComet(k, track, dt, events) {
  const C = CONFIG.items.comet;
  if (k.cometS == null) {
    k.cometS = k.s;
    k.cometLat = k.lateral;
  }
  k.cometTime -= dt;
  if (k.cometTime <= 0 && cometUnsafe(track, k.cometS)) k.cometTime = dt;
  const top = k.params.topSpeed * C.speedMul;
  k.speed = Math.min(top, Math.max(k.speed, 12) + C.accel * dt);
  const s = k.cometS + k.speed * dt;
  const f = track.frameAt(s);
  k.cometLat = approach(k.cometLat, cometLane(track, s, f.hw), 10 * dt);
  const lat = k.cometLat;
  const x = f.x + f.nx * lat;
  const z = f.z + f.nz * lat;
  k.vx = (x - k.x) / dt;
  k.vz = (z - k.z) / dt;
  k.heading = headingOf(k.vx, k.vz);
  k.x = x;
  k.z = z;
  k.y = f.y + track.rampHeight(s, lat);
  k.vy = 0;
  k.grounded = true;
  k.airTime = 0;
  k.spinTime = 0;
  k.slowTime = 0;
  k.throttle = 1;
  k.steer = 0;
  cancelDrift(k);
  k.distance += track.deltaS(k.s, s);
  k.cometS = track.wrapS(s);
  k.s = k.cometS;
  k.lateral = lat;
  k.trackIdx = f.i;
  k.surface = 'road';
  k.wrongWayTime = 0;
  k.wrongWay = false;
  if (k.cometTime <= 0) {
    k.cometTime = 0;
    k.cometS = null;
    k.invulnTime = Math.max(k.invulnTime, 0.8);
    giveBoost(k, 0.7, CONFIG.boost.power);
    events.push({ type: 'cometEnd', kart: k });
  }
}

function surfaceTopSpeed(k, surface) {
  const p = k.params;
  let top = p.topSpeed * k.speedMul;
  if (k.boostTime > 0) return top * k.boostPower;
  if (surface === 'offroad') top *= p.offroadMul;
  else if (surface === 'mud') top *= Math.min(0.8, CONFIG.surfaces.mud.speedMul * (p.offroadMul / 0.63));
  if (k.slowTime > 0) top *= CONFIG.items.honey.speedMul;
  return top;
}

/**
 * Advances one kart by dt. `input` = { throttle: -1..1, steer: -1..1 (right +), drift: bool }.
 * Pushes events (wall, jump, land, driftStart, driftTier, miniTurbo, boostPad, fall, respawn).
 */
export function stepKart(k, input, track, dt, events) {
  const params = k.params;
  const D = CONFIG.drift;
  k.boostTime = Math.max(0, k.boostTime - dt);
  k.slowTime = Math.max(0, k.slowTime - dt);
  k.shieldTime = Math.max(0, k.shieldTime - dt);
  k.invulnTime = Math.max(0, k.invulnTime - dt);
  k.spinTime = Math.max(0, k.spinTime - dt);
  k.hop = Math.max(0, k.hop - dt);
  k.floodTime = Math.max(0, k.floodTime - dt);
  k.wobble = Math.max(0, k.wobble - dt);
  const gravity = P.gravity * track.gravityMul;

  if (k.cometTime > 0 && k.falling <= 0) {
    stepComet(k, track, dt, events);
    return;
  }

  if (k.falling > 0) {
    k.falling += dt;
    k.vy -= gravity * dt;
    k.y += k.vy * dt;
    k.x += k.vx * dt;
    k.z += k.vz * dt;
    k.vx *= 0.985;
    k.vz *= 0.985;
    if (k.falling > P.fallTime) respawn(k, track, events);
    return;
  }

  const control = k.spinTime <= 0;
  let throttle = control ? clamp(input.throttle ?? 0, -1, 1) : 0;
  const steer = control ? clamp(input.steer ?? 0, -1, 1) : 0;
  if (k.floodTime > 0) throttle = 0;
  k.throttle = throttle;
  k.steer = steer;

  const proj = track.project(k.x, k.z, k.trackIdx, k.y);
  const surface = k.grounded ? track.surfaceAt(proj.s, proj.lateral, proj.hw) : 'air';

  const fx = Math.sin(k.heading);
  const fz = Math.cos(k.heading);
  const rx = -fz;
  const rz = fx;
  let vf = k.vx * fx + k.vz * fz;
  let vl = k.vx * rx + k.vz * rz;
  const top = surfaceTopSpeed(k, surface);

  if (k.grounded) {
    const accel = params.accel * k.accelMul;
    if (k.boostTime > 0) {
      if (vf < top) vf = Math.min(top, vf + CONFIG.boost.accel * dt);
    } else if (throttle > 0) {
      if (vf < top) {
        const r = clamp(vf / top, 0, 1);
        vf = Math.min(top, vf + accel * throttle * (1 - 0.85 * r * r) * dt);
      }
    } else if (throttle < 0) {
      if (vf > 0.5) vf = Math.max(0, vf + P.brake * throttle * dt);
      else vf = Math.max(-P.reverseSpeed, vf + accel * 0.6 * throttle * dt);
    } else {
      vf = approach(vf, 0, P.coastDecel * dt);
    }
    if (vf > top) {
      const decel = surface === 'offroad' || surface === 'mud' ? P.offroadOverspeedDecel : P.overspeedDecel;
      vf = Math.max(top, vf - decel * dt);
    }
    if (k.spinTime > 0) vf *= Math.exp(-2.2 * dt);
    let grip = P.grip;
    if (k.drift.active) grip = P.driftGrip;
    else if (surface === 'ice') grip = P.iceGrip;
    else if (surface === 'offroad') grip = P.offroadGrip;
    vl *= Math.exp(-grip * dt);
  } else {
    vf *= Math.exp(-0.05 * dt);
  }

  // ---- drifting ----
  const dr = k.drift;
  const driftInput = !!input.drift && control;
  if (driftInput && !k.prevDriftInput && k.grounded) k.hop = D.hopTime;
  if (!dr.active) {
    if (driftInput && k.grounded && Math.abs(steer) > 0.35 && vf > D.minSpeed) {
      dr.active = true;
      dr.dir = steer > 0 ? 1 : -1;
      dr.charge = 0;
      dr.tier = 0;
      events.push({ type: 'driftStart', kart: k });
    }
  } else {
    const cancel = vf < D.minSpeed * 0.6 || !control;
    if (!driftInput || cancel) {
      if (!cancel && dr.tier > 0) {
        giveBoost(k, D.boostTime[dr.tier - 1], CONFIG.boost.power);
        events.push({ type: 'miniTurbo', kart: k, tier: dr.tier });
      }
      cancelDrift(k);
    } else if (k.grounded) {
      const into = steer * dr.dir;
      const rate = 1 + (into > 0 ? D.chargeInto * into : D.chargeOut * -into);
      dr.charge += dt * rate;
      const tier = dr.charge >= D.tiers[2] ? 3 : dr.charge >= D.tiers[1] ? 2 : dr.charge >= D.tiers[0] ? 1 : 0;
      if (tier > dr.tier) {
        dr.tier = tier;
        events.push({ type: 'driftTier', kart: k, tier });
      }
    }
  }
  k.prevDriftInput = driftInput;

  // ---- steering ----
  const speedAbs = Math.abs(vf);
  const handling = params.turnRate / 2.1;
  let yaw;
  if (dr.active) {
    yaw = dr.dir * (D.baseRate + D.steerRate * steer * dr.dir) * handling;
  } else {
    const low = clamp(speedAbs / P.minTurnSpeed, 0, 1);
    const high = 1 - P.highSpeedTurnLoss * clamp(speedAbs / params.topSpeed, 0, 1);
    yaw = steer * params.turnRate * low * high * (vf < -0.5 ? -1 : 1);
  }
  if (!k.grounded) yaw *= P.airTurn;
  if (k.spinTime > 0) yaw = 0;
  k.heading = wrapAngle(k.heading - yaw * dt);

  // ---- integrate ----
  k.vx = fx * vf + rx * vl;
  k.vz = fz * vf + rz * vl;
  k.x += k.vx * dt;
  k.z += k.vz * dt;
  k.speed = vf;

  let p = track.project(k.x, k.z, proj.i, k.y);

  // ---- railings ----
  const r = P.kartRadius;
  for (const side of [1, -1]) {
    const isVoid = side > 0 ? p.voidR : p.voidL;
    if (isVoid) continue;
    const limit = (side > 0 ? p.wallR : p.wallL) - r;
    const pen = p.lateral * side - limit;
    if (pen <= 0) continue;
    const nx = p.nx * side;
    const nz = p.nz * side;
    k.x -= nx * pen;
    k.z -= nz * pen;
    p.lateral -= pen * side;
    const vn = k.vx * nx + k.vz * nz;
    if (vn > 0) {
      k.vx -= nx * vn * (1 + P.wallRestitution);
      k.vz -= nz * vn * (1 + P.wallRestitution);
      const sp = Math.hypot(k.vx, k.vz) || 1;
      const loss = 1 - P.wallSpeedLoss * clamp((vn / sp) * 1.6, 0, 1);
      k.vx *= loss;
      k.vz *= loss;
      if (vn > 5) events.push({ type: 'wall', kart: k, strength: vn });
      if (vn > 9 && dr.active) cancelDrift(k);
    }
  }

  // ---- ground and air ----
  const ground = track.groundAt(p);
  if (k.grounded) {
    if (ground == null) {
      k.grounded = false;
      k.airTime = 0;
    } else {
      const free = k.y + k.vy * dt - 0.5 * gravity * dt * dt;
      if (ground < free - P.launchThreshold) {
        k.grounded = false;
        k.airTime = 0;
        if (k.vy > 3) events.push({ type: 'jump', kart: k });
      } else {
        k.vy = clamp((ground - k.y) / dt, -30, 30);
        k.y = ground;
      }
    }
  }
  if (!k.grounded) {
    k.airTime += dt;
    k.vy -= gravity * dt;
    k.y += k.vy * dt;
    if (ground != null && k.y <= ground && k.y > ground - 1.5) {
      const impact = -k.vy;
      k.y = ground;
      k.vy = 0;
      k.grounded = true;
      if (k.airTime > 0.3) events.push({ type: 'land', kart: k, strength: impact });
      k.airTime = 0;
    } else if (k.y < p.cy - 3) {
      startFalling(k, events);
    }
  }

  // ---- boost pads ----
  const onPad = k.grounded && track.onBoostPad(p.s, p.lateral);
  if (onPad) {
    giveBoost(k, CONFIG.boost.padTime * (1 + CONFIG.items.catchUp.pad * k.catchUp), CONFIG.boost.padPower);
    if (!k.onPad) events.push({ type: 'boostPad', kart: k });
  }
  k.onPad = onPad;

  // ---- jump pads ----
  const jp = k.grounded ? track.jumpPadAt(p.s, p.lateral) : null;
  if (jp && !k.onJumpPad) {
    const J = CONFIG.hazards.jumper;
    k.vy = jp.launch ?? J.launch;
    k.grounded = false;
    k.airTime = 0;
    giveBoost(k, J.boost, CONFIG.boost.padPower);
    events.push({ type: 'jumpPad', kart: k, pad: jp });
  }
  k.onJumpPad = !!jp;

  // ---- progress along the track ----
  k.distance += track.deltaS(k.s, p.s);
  k.s = p.s;
  k.lateral = p.lateral;
  k.trackIdx = p.i;
  k.surface = k.grounded ? track.surfaceAt(p.s, p.lateral, p.hw) : 'air';

  const along = fx * p.tx + fz * p.tz;
  if (along < -0.35 && Math.abs(vf) > 3) k.wrongWayTime += dt;
  else k.wrongWayTime = Math.max(0, k.wrongWayTime - dt * 2);
  k.wrongWay = k.wrongWayTime > 1.2;
}

/** Pushes two overlapping karts apart; heavier karts move less. */
export function collideKarts(a, b, events) {
  if (a.falling > 0 || b.falling > 0 || a.cometTime > 0 || b.cometTime > 0) return;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const rr = P.kartRadius * 2;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr || Math.abs(a.y - b.y) > 2) return;
  const d = Math.sqrt(d2) || 1e-3;
  const nx = dx / d;
  const nz = dz / d;
  const ia = 1 / a.params.mass;
  const ib = 1 / b.params.mass;
  const sum = ia + ib;
  const overlap = rr - d;
  a.x -= nx * overlap * (ia / sum);
  a.z -= nz * overlap * (ia / sum);
  b.x += nx * overlap * (ib / sum);
  b.z += nz * overlap * (ib / sum);
  const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (rv < 0) {
    const j = (-(1 + P.kartRestitution) * rv) / sum;
    a.vx -= j * ia * nx;
    a.vz -= j * ia * nz;
    b.vx += j * ib * nx;
    b.vz += j * ib * nz;
    if (-rv > 4) events.push({ type: 'bump', kart: a, other: b, strength: -rv });
  }
}
