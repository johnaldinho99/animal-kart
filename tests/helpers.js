import { Track } from '../js/core/track.js';
import { wrapAngle, headingOf } from '../js/core/math.js';
import { CHARACTERS, characterById } from '../js/data/characters.js';
import { VEHICLES, vehicleById } from '../js/data/vehicles.js';

/** A plain oval: two 300-unit straights joined by half circles. */
export function ovalTrack(extra = {}) {
  return new Track({
    id: 'oval',
    name: 'Testoval',
    width: 9,
    shoulder: 5,
    path: [{ s: 300 }, { t: 180, r: 60 }, { s: 300 }, { t: 180, r: 60 }],
    ...extra,
  });
}

export function entrants({ player = -1, vehicle = 'kart' } = {}) {
  return CHARACTERS.map((c, i) => ({
    character: c,
    vehicle: vehicleById(i % 2 ? vehicle : VEHICLES[i % VEHICLES.length].id),
    isPlayer: i === player,
  }));
}

export const GAS = { throttle: 1, steer: 0, drift: false, item: false, itemBack: false };

export function run(fn, seconds, dt = 1 / 60) {
  for (let t = 0; t < seconds; t += dt) fn(dt);
}

/** Steering that follows the centre line (a tiny stand-in for the AI). */
export function follow(k, track) {
  const f = track.frameAt(k.s + 10);
  const err = wrapAngle(headingOf(f.x - k.x, f.z - k.z) - k.heading);
  return Math.max(-1, Math.min(1, -err * 3));
}

export { characterById, vehicleById };
