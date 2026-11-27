// NPC drivers. Each NPC produces the same kind of input as the player
// ({ throttle, steer, drift, item, itemBack }) and drives with the same physics.

import { CONFIG } from '../config.js';
import { clamp, wrapAngle, headingOf, lerp, approach, hashString } from './math.js';
import { rollerLateral } from './hazards.js';

const roll = (key) => (hashString(key) % 1000) / 1000;

export function createAI(kart, difficulty, rng) {
  return {
    diff: CONFIG.difficulties[difficulty] ?? CONFIG.difficulties.medium,
    rng,
    lane: 0,
    laneTarget: (rng() * 2 - 1) * 0.5,
    laneTimer: 1 + rng() * 3,
    phase: rng() * 100,
    itemClock: 0,
    itemWait: null,
    stuck: 0,
    reverse: 0,
    driftDecided: false,
    driftThis: false,
  };
}

/** Moves `want` (lane, -1..1) off an obstacle at lane `oLat` with half-width `rf`. */
function dodge(want, oLat, rf) {
  if (Math.abs(want - oLat) >= rf) return want;
  let out = oLat + (want >= oLat ? rf : -rf);
  if (Math.abs(out) > 0.9) out = oLat + (want >= oLat ? -rf : rf);
  return out;
}

function avoidHazards(k, ai, race, want, hw) {
  const track = race.track;
  for (const it of race.items) {
    if ((it.type !== 'banana' && it.type !== 'honey') || it.airborne || it.s == null) continue;
    const gap = track.deltaS(k.s, it.s);
    if (gap < 3 || gap > 38) continue;
    if (roll(`${it.id}:${k.id}`) > ai.diff.avoid) continue;
    const rad = (it.type === 'honey' ? CONFIG.items.honey.radius : CONFIG.items.banana.radius) + 1.9;
    want = dodge(want, it.lat / hw, rad / hw);
  }
  // Obstacles. Solid bumpers are always avoided (bouncing around helps nobody);
  // blocks and rollers depend on the difficulty.
  const speed = Math.max(10, k.speed);
  for (const h of race.hazards) {
    const gap = track.deltaS(k.s, h.s);
    if (gap < 1 || gap > 42) continue;
    if (h.type === 'block' && (!h.active || k.boostTime > 0.3)) continue;
    const skill = h.type === 'bumper' ? Math.max(0.9, ai.diff.avoid) : ai.diff.avoid;
    if (roll(`h${h.id}:${k.id}:${k.lap}`) > skill) continue;
    let lat = h.lat;
    if (h.type === 'roller') lat = rollerLateral(track, h, race.time + gap / speed);
    want = dodge(want, lat / hw, (h.r + CONFIG.physics.kartRadius + 1.1) / hw);
  }
  return want;
}

function avoidTraffic(k, race, want, hw) {
  const track = race.track;
  for (const o of race.karts) {
    if (o === k || o.falling > 0) continue;
    const gap = track.deltaS(k.s, o.s);
    if (gap < 2 || gap > 14) continue;
    if (o.speed > k.speed + 2) continue;
    const oLat = o.lateral / hw;
    const room = 3 / hw;
    if (Math.abs(want - oLat) < room) {
      want = oLat + (oLat > 0 ? -room : room);
    }
  }
  return want;
}

function seekBoxes(k, ai, race, want, hw) {
  if (k.item || k.roulette > 0) return want;
  const track = race.track;
  let best = null;
  let bestGap = Infinity;
  for (const b of race.boxes) {
    if (!b.active) continue;
    const gap = track.deltaS(k.s, b.s);
    if (gap < 3 || gap > 40) continue;
    if (gap < bestGap - 0.5 || (Math.abs(gap - bestGap) <= 0.5 && Math.abs(b.lat - k.lateral) < Math.abs(best.lat - k.lateral))) {
      best = b;
      bestGap = gap;
    }
  }
  if (!best) return want;
  if (roll(`${Math.round(best.s)}:${k.id}:${k.lap}`) > ai.diff.seekBoxes) return want;
  return best.lat / hw;
}

/** Returns 'forward', 'back' or null (keep the item for now). */
function decideItem(k, race, held) {
  const track = race.track;
  const others = race.karts.filter((o) => o !== k && !o.finished && o.falling <= 0);
  const gap = (o) => track.deltaS(k.s, o.s);
  const behindClose = others.some((o) => {
    const g = gap(o);
    return g < -3 && g > -32 && Math.abs(o.lateral - k.lateral) < 7;
  });
  const aheadInSight = others.some((o) => {
    const g = gap(o);
    if (g < 6 || g > 60) return false;
    return Math.abs(wrapAngle(headingOf(o.x - k.x, o.z - k.z) - k.heading)) < 0.22;
  });
  const near = others.filter((o) => Math.hypot(o.x - k.x, o.z - k.z) < CONFIG.items.roar.radius * 0.8).length;
  const threatened = race.items.some((it) => it.type === 'bee' && it.target === k);
  const straight = track.curvatureAhead(k.s, 35).maxAbs < 1 / 90 || k.surface === 'offroad' || k.surface === 'mud';
  switch (k.item) {
    case 'banana':
    case 'banana3':
    case 'honey':
      if (behindClose) return 'back';
      if (aheadInSight && held > 1.5) return 'forward';
      return held > 7 ? 'back' : null;
    case 'coconut':
      if (aheadInSight) return 'forward';
      if (behindClose) return 'back';
      return held > 10 ? 'forward' : null;
    case 'coconut3':
      if (aheadInSight) return 'forward';
      if (behindClose && held > 4) return 'back';
      return held > 14 ? 'forward' : null;
    case 'bee':
    case 'tornado':
      return k.rank > 1 || held > 6 ? 'forward' : null;
    case 'chili':
    case 'chili3':
      return straight ? 'forward' : null;
    case 'goldchili':
      return (straight || held > 3) && k.boostTime < 0.25 ? 'forward' : null;
    case 'shield':
      return threatened || held > 2.5 ? 'forward' : null;
    case 'roar':
      return near > 0 || threatened || held > 10 ? 'forward' : null;
    case 'comet':
      return 'forward';
    default:
      return null;
  }
}

/** Returns this frame's input for an NPC kart. */
export function aiInput(k, ai, race, dt) {
  const track = race.track;
  const d = ai.diff;
  const input = { throttle: 1, steer: 0, drift: false, item: false, itemBack: false };
  const speed = Math.max(0, k.speed);

  ai.laneTimer -= dt;
  if (ai.laneTimer <= 0) {
    ai.laneTarget = (ai.rng() * 2 - 1) * 0.55;
    ai.laneTimer = 2.5 + ai.rng() * 4;
  }

  const look = clamp(8 + speed * 0.45, 9, 26);
  const f = track.frameAt(k.s + look);
  const curve = track.curvatureAhead(k.s, look + 18);
  const turnDir = Math.sign(curve.signed); // +1 = left turn
  const cut = clamp(curve.maxAbs * 20, 0, 0.65) * d.lineSkill;
  let want = lerp(ai.laneTarget, turnDir > 0 ? -0.72 : 0.72, cut);
  want = seekBoxes(k, ai, race, want, f.hw);
  want = avoidTraffic(k, race, want, f.hw);
  want = avoidHazards(k, ai, race, want, f.hw);
  // Keep further in from edges without a railing.
  want = clamp(want, track.voidL[f.i] ? -0.68 : -0.85, track.voidR[f.i] ? 0.68 : 0.85);
  ai.lane = approach(ai.lane, want, dt * 1.4);

  const lat = ai.lane * f.hw;
  const tx = f.x + f.nx * lat;
  const tz = f.z + f.nz * lat;
  const err = wrapAngle(headingOf(tx - k.x, tz - k.z) - k.heading);
  let steer = -err * 2.8;
  steer += Math.sin(race.time * 1.3 + ai.phase) * d.steerNoise;
  input.steer = clamp(steer, -1, 1);

  // Lift or brake if the corner is too tight for this speed.
  const avail = k.params.turnRate * (1 - CONFIG.physics.highSpeedTurnLoss * clamp(speed / k.params.topSpeed, 0, 1));
  const need = speed * curve.maxAbs;
  if (!k.drift.active && need > avail * 0.95) input.throttle = need > avail * 1.25 ? -0.5 : 0.2;

  // Drifting through long corners (medium/hard).
  if (d.drift > 0) {
    const firm = curve.maxAbs > 1 / 75 && speed > CONFIG.drift.minSpeed + 4;
    if (!k.drift.active) {
      if (firm && !ai.driftDecided) {
        ai.driftDecided = true;
        ai.driftThis = ai.rng() < d.drift;
      }
      if (!firm) ai.driftDecided = false;
      if (firm && ai.driftThis && Math.sign(input.steer) === -turnDir && Math.abs(input.steer) > 0.4) {
        input.drift = true;
      }
    } else {
      const stillCorner = track.curvatureAhead(k.s, 12).maxAbs > 1 / 120;
      const rightWay = Math.sign(-track.curvatureAhead(k.s, 12).signed) === k.drift.dir;
      input.drift = stillCorner && rightWay && k.drift.tier < 3;
      if (!stillCorner && k.drift.tier < d.driftTier && Math.abs(err) < 0.2) input.drift = true;
    }
  }

  // Getting unstuck.
  if (race.phase === 'running' && Math.abs(k.speed) < 2 && k.spinTime <= 0 && k.falling <= 0) ai.stuck += dt;
  else ai.stuck = Math.max(0, ai.stuck - dt * 2);
  if (ai.stuck > 1 && ai.reverse <= 0) ai.reverse = 0.9;
  if (ai.reverse > 0) {
    ai.reverse -= dt;
    input.throttle = -1;
    input.steer = -input.steer;
    input.drift = false;
  }

  // Items.
  if (k.item && k.roulette <= 0 && race.phase === 'running') {
    if (ai.itemWait == null) ai.itemWait = lerp(d.reaction[0], d.reaction[1], ai.rng());
    ai.itemClock += dt;
    if (ai.itemClock >= ai.itemWait) {
      const decision = decideItem(k, race, ai.itemClock);
      if (decision) {
        if (ai.rng() < d.itemUse || k.item === 'comet') {
          input.item = true;
          input.itemBack = decision === 'back';
        }
        ai.itemClock = 0;
        ai.itemWait = null;
      }
    }
  } else {
    ai.itemClock = 0;
    ai.itemWait = null;
  }
  return input;
}
