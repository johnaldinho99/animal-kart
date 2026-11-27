// Item boxes, the item lottery and items out on the track. Pure logic.

import { CONFIG, ITEM_INFO } from '../config.js';
import { clamp, weightedPick, headingOf, wrapAngle } from './math.js';
import { hitKart, giveBoost, cancelDrift } from './kart.js';

const I = CONFIG.items;
const KART_R = CONFIG.physics.kartRadius;

/**
 * How much help a racer needs: 0 for the leader, 1 for last place. Being far behind
 * the leader counts too, so a big gap gives better items even in the middle of the pack.
 */
export function itemNeed(rank, racers, gap = 0) {
  const rankPart = racers > 1 ? (rank - 1) / (racers - 1) : 0;
  const cu = I.catchUp;
  return clamp(rankPart + cu.gapWeight * clamp(gap / cu.gapScale, 0, 1), 0, 1);
}

/** Picks an item for a racer at `rank` (1 = leader) out of `racers`. */
export function rollItem(rank, racers, rng, { gap = 0, exclude = null } = {}) {
  const need = itemNeed(rank, racers, gap);
  const table = I.odds.find((o) => need <= o.upTo) ?? I.odds[I.odds.length - 1];
  let weights = table.weights;
  if (exclude?.length) {
    weights = Object.fromEntries(Object.entries(weights).filter(([k]) => !exclude.includes(k)));
  }
  return weightedPick(weights, rng);
}

/** Multiplier for item boosts: the further back, the longer they last. */
export const boostScale = (k) => 1 + I.catchUp.boost * k.catchUp;

export function giveItem(k, type) {
  k.item = type;
  k.itemUses = ITEM_INFO[type]?.uses ?? 1;
  k.itemTimer = 0;
  k.pendingItem = null;
  k.roulette = 0;
}

export function createBoxes(track) {
  const boxes = [];
  for (const row of track.itemRows) {
    for (const lat of row.lats) {
      const p = track.pointAt(row.s, lat);
      boxes.push({ s: row.s, lat, x: p.x, y: track.heightAt(row.s) + 1.3, z: p.z, active: true, timer: 0 });
    }
  }
  return boxes;
}

/** Only one comet at a time, and a while between them. */
function cometBlocked(race) {
  return race.time < race.cometBlockedUntil
    || race.karts.some((o) => o.item === 'comet' || o.pendingItem === 'comet' || o.cometTime > 0);
}

export function updateBoxes(race, dt) {
  for (const b of race.boxes) {
    if (!b.active) {
      b.timer -= dt;
      if (b.timer <= 0) b.active = true;
    }
  }
  for (const k of race.karts) {
    if (k.falling > 0) continue;
    if (k.roulette > 0) {
      k.roulette -= dt;
      if (k.roulette <= 0) {
        giveItem(k, k.pendingItem);
        race.events.push({ type: 'itemReady', kart: k, item: k.item });
      }
    }
    for (const b of race.boxes) {
      if (!b.active) continue;
      const dx = k.x - b.x;
      const dz = k.z - b.z;
      if (dx * dx + dz * dz > I.boxRadius * I.boxRadius || Math.abs(k.y + 0.8 - b.y) > 3) continue;
      b.active = false;
      b.timer = I.boxRespawn;
      race.events.push({ type: 'boxPickup', kart: k, box: b });
      if (!k.item && k.roulette <= 0 && !k.finished) {
        k.pendingItem = rollItem(k.rank, race.karts.length, race.rng, {
          gap: k.gapToLeader,
          exclude: cometBlocked(race) ? ['comet'] : null,
        });
        k.roulette = k.isPlayer ? I.rouletteTime : 0.4;
        race.events.push({ type: 'roulette', kart: k });
      }
    }
  }
}

/** Timed items (the golden chili) run out on their own. */
export function updateHeld(race, dt) {
  for (const k of race.karts) {
    if (k.itemTimer <= 0) continue;
    k.itemTimer -= dt;
    if (k.itemTimer <= 0) {
      k.itemTimer = 0;
      k.item = null;
      k.itemUses = 0;
      race.events.push({ type: 'itemExpired', kart: k });
    }
  }
}

function forward(k) {
  return { fx: Math.sin(k.heading), fz: Math.cos(k.heading) };
}

function spawn(race, props) {
  const item = { id: race.nextItemId++, age: 0, dead: false, vx: 0, vy: 0, vz: 0, trackIdx: -1, ...props };
  race.items.push(item);
  return item;
}

/** Records where a resting item lies on the track (the NPCs use it to steer around). */
function pinToTrack(track, it) {
  const p = track.project(it.x, it.z, it.trackIdx, it.y);
  it.trackIdx = p.i;
  it.s = p.s;
  it.lat = p.lateral;
  const ground = track.groundAt(p);
  if (ground == null) it.dead = true;
  else it.y = ground;
}

/** Everyone close to `k` spins, nearby items are blown away and `k` gets a little boost. */
function roar(race, k) {
  const R = I.roar.radius;
  for (const o of race.karts) {
    if (o === k || o.falling > 0) continue;
    const dx = o.x - k.x;
    const dz = o.z - k.z;
    const d = Math.hypot(dx, dz);
    if (d > R || Math.abs(o.y - k.y) > 5) continue;
    if (hitKart(o, 'roar', race.events, k)) {
      o.vx += (dx / (d || 1)) * I.roar.push;
      o.vz += (dz / (d || 1)) * I.roar.push;
    }
  }
  for (const it of race.items) {
    if (it.dead || it.type === 'tornado') continue;
    if (Math.hypot(it.x - k.x, it.z - k.z) > R) continue;
    it.dead = true;
    race.events.push({ type: 'itemClash', x: it.x, y: it.y, z: it.z });
  }
  giveBoost(k, I.roar.boost, CONFIG.boost.power);
  race.events.push({ type: 'roar', kart: k, radius: R });
}

/**
 * Uses the kart's current item. `back` = throw / fire / drop it behind you
 * (Z for the player); otherwise it goes forward (Space).
 */
export function useItem(race, k, back = false) {
  const type = k.item;
  if (!type || k.roulette > 0) return;
  const { fx, fz } = forward(k);
  const track = race.track;
  const scale = boostScale(k);
  switch (type) {
    case 'banana':
    case 'banana3':
    case 'honey': {
      const kind = type === 'honey' ? 'honey' : 'banana';
      const cfg = I[kind];
      if (!back) {
        spawn(race, {
          type: kind, owner: k, x: k.x + fx * 2.5, y: k.y + 1.2, z: k.z + fz * 2.5,
          vx: k.vx + fx * I.banana.throwSpeed, vz: k.vz + fz * I.banana.throwSpeed, vy: I.banana.throwUp,
          airborne: true, life: cfg.life, trackIdx: k.trackIdx,
        });
      } else {
        const it = spawn(race, {
          type: kind, owner: k, x: k.x - fx * cfg.dropBack, y: k.y, z: k.z - fz * cfg.dropBack,
          airborne: false, life: cfg.life, trackIdx: k.trackIdx,
        });
        pinToTrack(track, it);
      }
      break;
    }
    case 'coconut':
    case 'coconut3': {
      const dir = back ? -1 : 1;
      const speed = Math.max(I.coconut.speed, Math.abs(k.speed) + 22);
      spawn(race, {
        type: 'coconut', owner: k,
        x: k.x + fx * 2.6 * dir, y: k.y + 0.8, z: k.z + fz * 2.6 * dir,
        vx: fx * speed * dir, vz: fz * speed * dir,
        life: I.coconut.life, bounces: 0, trackIdx: k.trackIdx,
      });
      break;
    }
    case 'bee': {
      const target = race.standings().find((o) => o.rank === k.rank - 1) ?? null;
      spawn(race, {
        type, owner: k, target,
        x: k.x, y: k.y + I.bee.height + 0.5, z: k.z,
        heading: k.heading, life: I.bee.life, s: k.s, trackIdx: k.trackIdx,
      });
      break;
    }
    case 'tornado': {
      spawn(race, {
        type, owner: k, s: track.wrapS(k.s + 4), x: k.x, y: k.y, z: k.z,
        life: I.tornado.life, hit: new Set([k.id]), trackIdx: k.trackIdx,
      });
      break;
    }
    case 'chili':
    case 'chili3':
      giveBoost(k, I.chili.time * scale, I.chili.power + I.catchUp.power * k.catchUp);
      break;
    case 'goldchili':
      if (k.itemTimer <= 0) k.itemTimer = I.goldchili.window * (1 + 0.3 * k.catchUp);
      giveBoost(k, I.goldchili.time * scale, I.goldchili.power + I.catchUp.power * k.catchUp);
      break;
    case 'shield':
      k.shieldTime = I.shield.time;
      break;
    case 'roar':
      roar(race, k);
      break;
    case 'comet':
      k.cometTime = I.comet.time * (1 + 0.25 * k.catchUp);
      k.spinTime = 0;
      k.slowTime = 0;
      k.invulnTime = 0;
      cancelDrift(k);
      race.cometBlockedUntil = race.time + k.cometTime + I.comet.blockFor;
      break;
    default:
      break;
  }
  race.events.push({ type: 'useItem', kart: k, item: type, back });
  if (ITEM_INFO[type]?.timed) return; // runs out by time (updateHeld)
  k.itemUses -= 1;
  if (k.itemUses <= 0) {
    k.item = null;
    k.itemUses = 0;
  }
}

function groundUnder(track, it) {
  const p = track.project(it.x, it.z, it.trackIdx, it.y);
  it.trackIdx = p.i;
  return { p, ground: track.groundAt(p) };
}

function updateThrown(race, it, dt) {
  const track = race.track;
  const g = CONFIG.physics.gravity * track.gravityMul;
  it.vy -= g * dt;
  it.x += it.vx * dt;
  it.y += it.vy * dt;
  it.z += it.vz * dt;
  const { ground, p } = groundUnder(track, it);
  if (ground != null && it.y <= ground && it.vy < 0) {
    it.y = ground;
    it.airborne = false;
    it.vx = it.vz = it.vy = 0;
    // Keep it on the road side of the railing.
    const lim = (p.lateral > 0 ? p.wallR : p.wallL) - 1;
    if (Math.abs(p.lateral) > lim && Number.isFinite(lim)) {
      const back = Math.abs(p.lateral) - lim;
      const side = Math.sign(p.lateral);
      it.x -= p.nx * back * side;
      it.z -= p.nz * back * side;
    }
    pinToTrack(track, it);
  } else if (it.y < p.cy - 8) {
    it.dead = true;
  }
}

function updateCoconut(race, it, dt) {
  const track = race.track;
  it.x += it.vx * dt;
  it.z += it.vz * dt;
  const { p, ground } = groundUnder(track, it);
  if (ground == null) {
    it.vy -= CONFIG.physics.gravity * track.gravityMul * dt;
    it.y += it.vy * dt;
    if (it.y < p.cy - 6) it.dead = true;
    return;
  }
  it.y = ground + I.coconut.radius;
  it.vy = 0;
  for (const side of [1, -1]) {
    if (side > 0 ? p.voidR : p.voidL) continue;
    const limit = (side > 0 ? p.wallR : p.wallL) - I.coconut.radius;
    const pen = p.lateral * side - limit;
    if (pen <= 0) continue;
    const nx = p.nx * side;
    const nz = p.nz * side;
    it.x -= nx * pen * 2;
    it.z -= nz * pen * 2;
    const vn = it.vx * nx + it.vz * nz;
    if (vn > 0) {
      it.vx -= 2 * vn * nx;
      it.vz -= 2 * vn * nz;
      it.bounces += 1;
      race.events.push({ type: 'bounce', item: it });
      if (it.bounces > I.coconut.bounces) it.dead = true;
    }
  }
  // Coconuts bounce off solid bumpers too.
  for (const h of race.hazards) {
    if (h.type !== 'bumper') continue;
    const dx = it.x - h.x;
    const dz = it.z - h.z;
    const d = Math.hypot(dx, dz);
    if (d > h.r + I.coconut.radius || d < 1e-3) continue;
    const nx = dx / d;
    const nz = dz / d;
    const vn = it.vx * nx + it.vz * nz;
    if (vn < 0) {
      it.vx -= 2 * vn * nx;
      it.vz -= 2 * vn * nz;
      it.bounces += 1;
      race.events.push({ type: 'bounce', item: it });
    }
    it.x = h.x + nx * (h.r + I.coconut.radius);
    it.z = h.z + nz * (h.r + I.coconut.radius);
  }
}

function updateBee(race, it, dt) {
  const track = race.track;
  const cfg = I.bee;
  const tgt = it.target;
  if (tgt && (tgt.finished || tgt.falling > 0)) it.target = null;
  let aimX;
  let aimZ;
  const p = track.project(it.x, it.z, it.trackIdx, it.y);
  it.trackIdx = p.i;
  it.s = p.s;
  const toTarget = it.target ? track.deltaS(p.s, it.target.s) : Infinity;
  if (it.target && toTarget > -4 && toTarget < cfg.homeDist) {
    aimX = it.target.x;
    aimZ = it.target.z;
  } else {
    const ahead = track.pointAt(p.s + 14, 0);
    aimX = ahead.x;
    aimZ = ahead.z;
    if (!it.target && it.age > 4) it.dead = true;
  }
  const want = headingOf(aimX - it.x, aimZ - it.z);
  const diff = wrapAngle(want - it.heading);
  it.heading = wrapAngle(it.heading + clamp(diff, -cfg.turnRate * dt, cfg.turnRate * dt));
  it.x += Math.sin(it.heading) * cfg.speed * dt;
  it.z += Math.cos(it.heading) * cfg.speed * dt;
  const ground = track.groundAt(p) ?? p.cy;
  it.y = ground + cfg.height + Math.sin(it.age * 9) * 0.25;
}

function updateTornado(race, it, dt) {
  const track = race.track;
  const cfg = I.tornado;
  it.s = track.wrapS(it.s + cfg.speed * dt);
  const f = track.frameAt(it.s);
  const lat = Math.sin(it.age * 2.1) * f.hw * cfg.sway;
  it.x = f.x + f.nx * lat;
  it.z = f.z + f.nz * lat;
  it.y = f.y;
  it.trackIdx = f.i;
}

function collides(it, k, radius) {
  const dx = k.x - it.x;
  const dz = k.z - it.z;
  const r = radius + KART_R;
  return dx * dx + dz * dz < r * r && Math.abs(k.y + 0.6 - it.y) < 2.6;
}

/** The bee goes off with a bang that knocks over everyone close to where it hit. */
function beeBlast(race, it, victim) {
  race.events.push({ type: 'beeBlast', x: it.x, y: it.y, z: it.z });
  for (const o of race.karts) {
    if (o === victim || o === it.owner || o.falling > 0) continue;
    if (Math.hypot(o.x - it.x, o.z - it.z) < I.bee.blast) hitKart(o, 'bee', race.events, it.owner);
  }
}

/** Moves all items and resolves hits against karts and other items. */
export function updateItems(race, dt) {
  const { events } = race;
  for (const it of race.items) {
    if (it.dead) continue;
    it.age += dt;
    if (it.age > it.life) {
      it.dead = true;
      continue;
    }
    if (it.type === 'banana' || it.type === 'honey') {
      if (it.airborne) updateThrown(race, it, dt);
    } else if (it.type === 'coconut') updateCoconut(race, it, dt);
    else if (it.type === 'bee') updateBee(race, it, dt);
    else if (it.type === 'tornado') updateTornado(race, it, dt);
    if (it.dead) continue;

    for (const k of race.karts) {
      if (k.falling > 0) continue;
      if (it.type === 'honey') {
        if (it.airborne || k.cometTime > 0) continue;
        if (k === it.owner && it.age < 1.5) continue;
        if (collides(it, k, I.honey.radius - KART_R * 0.5)) hitKart(k, 'honey', events, it.owner);
        continue;
      }
      if (it.type === 'tornado') {
        if (it.hit.has(k.id) || !collides(it, k, I.tornado.radius)) continue;
        it.hit.add(k.id);
        if (hitKart(k, 'tornado', events, it.owner)) events.push({ type: 'itemHit', item: it, kart: k });
        continue;
      }
      const arm = it.type === 'coconut' ? I.coconut.armTime : it.type === 'bee' ? 0.5 : 0.6;
      if (k === it.owner && it.age < arm) continue;
      if (it.type === 'banana' && it.airborne) continue;
      const radius = I[it.type].radius;
      if (!collides(it, k, radius)) continue;
      hitKart(k, it.type, events, it.owner);
      events.push({ type: 'itemHit', item: it, kart: k });
      if (it.type === 'bee') beeBlast(race, it, k);
      it.dead = true;
      break;
    }
  }

  // Projectiles knock out bananas and each other; the tornado sweeps up anything it passes.
  const live = race.items.filter((it) => !it.dead);
  for (let a = 0; a < live.length; a++) {
    const A = live[a];
    if (A.dead) continue;
    for (let b = a + 1; b < live.length; b++) {
      const B = live[b];
      if (B.dead) continue;
      const types = [A.type, B.type];
      const solid = (t) => t === 'banana' || t === 'coconut' || t === 'bee';
      const tornado = types.includes('tornado');
      if (!tornado && !(solid(A.type) && solid(B.type))) continue;
      if (!tornado && A.type === 'banana' && B.type === 'banana') continue;
      const ra = A.type === 'tornado' ? I.tornado.radius : I[A.type].radius;
      const rb = B.type === 'tornado' ? I.tornado.radius : I[B.type].radius;
      const dx = A.x - B.x;
      const dz = A.z - B.z;
      if (dx * dx + dz * dz > (ra + rb) * (ra + rb) || Math.abs(A.y - B.y) > 2.5) continue;
      if (tornado) {
        const other = A.type === 'tornado' ? B : A;
        if (other.type === 'tornado') continue;
        other.dead = true;
        events.push({ type: 'itemClash', x: other.x, y: other.y, z: other.z });
      } else {
        A.dead = true;
        B.dead = true;
        events.push({ type: 'itemClash', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2 });
      }
    }
  }
  race.items = race.items.filter((it) => !it.dead);
}

/**
 * Special contact rules between karts: a comet knocks over everyone it touches and
 * clears items out of its way, and the three orbiting coconuts hit karts that come close.
 */
export function kartContacts(race) {
  const { events } = race;
  for (const k of race.karts) {
    if (k.falling > 0) continue;
    if (k.cometTime > 0) {
      const reach = I.comet.radius + KART_R;
      for (const o of race.karts) {
        if (o === k || o.falling > 0 || o.cometTime > 0) continue;
        const dx = o.x - k.x;
        const dz = o.z - k.z;
        const d = Math.hypot(dx, dz);
        if (d > reach || Math.abs(o.y - k.y) > 3) continue;
        if (hitKart(o, 'comet', events, k)) {
          o.vx += (dx / (d || 1)) * 5;
          o.vz += (dz / (d || 1)) * 5;
        }
      }
      for (const it of race.items) {
        if (it.dead || it.type === 'tornado') continue;
        if (Math.hypot(it.x - k.x, it.z - k.z) > reach || Math.abs(it.y - k.y) > 3.5) continue;
        it.dead = true;
        events.push({ type: 'itemClash', x: it.x, y: it.y, z: it.z });
      }
      continue;
    }
    if (k.item !== 'coconut3' || k.itemUses <= 0 || k.roulette > 0) continue;
    const reach = I.orbit.radius + KART_R;
    for (const o of race.karts) {
      if (o === k || o.falling > 0 || o.invulnTime > 0) continue;
      if (Math.hypot(o.x - k.x, o.z - k.z) > reach || Math.abs(o.y - k.y) > 2) continue;
      const hadShield = o.shieldTime > 0;
      if (hitKart(o, 'coconut', events, k) || hadShield) {
        k.itemUses -= 1;
        events.push({ type: 'orbitHit', kart: k, other: o });
        if (k.itemUses <= 0) {
          k.item = null;
          k.itemUses = 0;
          break;
        }
      }
    }
  }
  race.items = race.items.filter((it) => !it.dead);
}
