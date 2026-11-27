import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Race } from '../js/core/race.js';
import { placeKart, stepKart } from '../js/core/kart.js';
import { updateHazards, rollerLateral } from '../js/core/hazards.js';
import { CONFIG } from '../js/config.js';
import { ovalTrack, entrants, GAS, run } from './helpers.js';

const withHazards = (seg0) => ovalTrack({ path: [{ s: 300, ...seg0 }, { t: 180, r: 60 }, { s: 300 }, { t: 180, r: 60 }] });

function setup(seg0, n = 1) {
  const race = new Race({ track: withHazards(seg0), entrants: entrants().slice(0, n), difficulty: 'medium' });
  race.phase = 'running';
  return race;
}

function drive(race, k, seconds, input = GAS) {
  run((dt) => {
    race.time += dt;
    stepKart(k, input, race.track, dt, race.events);
    updateHazards(race, dt);
  }, seconds);
}

test('the track data creates rollers, blocks, bumpers and jump pads', () => {
  const track = withHazards({ roller: { at: 0.5 }, block: [{ at: 0.2, lat: 3 }], bumper: [{ at: 0.3, lat: -2 }], jumper: { at: 0.4 } });
  assert.deepEqual(track.hazards.map((h) => h.type).sort(), ['block', 'bumper', 'roller']);
  assert.equal(track.jumpPads.length, 1);
  assert.ok(track.jumpPadAt(track.jumpPads[0].s0 + 1, 0));
  assert.equal(track.jumpPadAt(track.jumpPads[0].s0 + 1, 8), null);
});

test('a roller moves across the whole road and back', () => {
  const track = withHazards({ roller: { at: 0.5, period: 4 } });
  const h = { ...track.hazards[0], period: 4, phase: 0, amp: CONFIG.hazards.roller.amp };
  const lats = [0, 1, 2, 3].map((t) => rollerLateral(track, h, t));
  assert.ok(Math.max(...lats) > 8 && Math.min(...lats) < -8, lats.join(', '));
});

test('driving into a roller spins you out', () => {
  const race = setup({ roller: { at: 0.4, period: 1000 } });
  const [k] = race.karts;
  placeKart(k, race.track, 60, 0);
  drive(race, k, 4);
  assert.ok(race.events.some((e) => e.type === 'hit' && e.kind === 'roller'));
});

test('a block breaks and slows you down, unless you are boosting', () => {
  const race = setup({ block: [{ at: 0.4, lat: 0 }] }, 2);
  const [a, b] = race.karts;
  placeKart(a, race.track, 80, 0);
  // Drive until the crash and compare the speed just before and just after it.
  let before = 0;
  let after = null;
  for (let i = 0; i < 600 && after == null; i++) {
    const v = Math.hypot(a.vx, a.vz);
    drive(race, a, 1 / 60);
    if (race.events.some((e) => e.type === 'blockBreak' && e.kart === a)) {
      before = v;
      after = Math.hypot(a.vx, a.vz);
    }
  }
  const brk = race.events.find((e) => e.type === 'blockBreak' && e.kart === a);
  assert.ok(brk && !brk.smash);
  assert.ok(after < before * 0.8, `speed ${before} -> ${after}`);
  assert.ok(a.wobble > 0);
  assert.equal(race.hazards[0].active, false);
  // Comes back after a while, then a boosting kart smashes straight through.
  drive(race, a, CONFIG.hazards.block.respawn + 1);
  assert.equal(race.hazards[0].active, true);
  placeKart(b, race.track, 100, 0);
  b.vx = Math.sin(b.heading) * 30;
  b.vz = Math.cos(b.heading) * 30;
  b.boostTime = 5;
  b.boostPower = 1.3;
  race.events.length = 0;
  drive(race, b, 1.5);
  assert.ok(race.events.some((e) => e.type === 'blockBreak' && e.kart === b && e.smash));
  assert.equal(b.wobble, 0);
});

test('a bumper bounces you back', () => {
  const race = setup({ bumper: [{ at: 0.4, lat: 0 }] });
  const [k] = race.karts;
  placeKart(k, race.track, 60, 0);
  drive(race, k, 3);
  assert.ok(race.events.some((e) => e.type === 'bumper'));
  const h = race.hazards[0];
  assert.ok(Math.hypot(k.x - h.x, k.z - h.z) > h.r, 'not inside the bumper');
  assert.ok(race.track.deltaS(k.s, h.s) > 0, 'still in front of it');
});

test('a jump pad launches you into the air', () => {
  const race = setup({ jumper: { at: 0.3, lat: 0 } });
  const [k] = race.karts;
  placeKart(k, race.track, 40, 0);
  let maxAir = 0;
  run((dt) => {
    stepKart(k, GAS, race.track, dt, race.events);
    maxAir = Math.max(maxAir, k.y - race.track.heightAt(k.s));
  }, 4);
  assert.ok(race.events.some((e) => e.type === 'jumpPad'));
  assert.ok(maxAir > 2.5, `max height ${maxAir}`);
  assert.ok(k.grounded);
});
