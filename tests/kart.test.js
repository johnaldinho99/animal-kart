import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKart, placeKart, stepKart, hitKart, collideKarts } from '../js/core/kart.js';
import { Track } from '../js/core/track.js';
import { trackById } from '../js/data/tracks.js';
import { physicsParams } from '../js/config.js';
import { ovalTrack, GAS, run, follow, characterById, vehicleById } from './helpers.js';

const kartOn = (track, { char = 'pingvinhaj', veh = 'kart', s = 10, lat = 0 } = {}) => {
  const k = createKart({ character: characterById(char), vehicle: vehicleById(veh) });
  placeKart(k, track, s, lat);
  return k;
};

test('full throttle reaches top speed on a straight', () => {
  const track = ovalTrack();
  const k = kartOn(track);
  const events = [];
  run((dt) => stepKart(k, GAS, track, dt, events), 6);
  assert.ok(k.speed > k.params.topSpeed * 0.95, `speed ${k.speed} of ${k.params.topSpeed}`);
  assert.ok(k.speed <= k.params.topSpeed + 0.01);
});

test('weight class and vehicle change the stats', () => {
  const light = physicsParams(characterById('ugglekatt'), vehicleById('kart'));
  const heavy = physicsParams(characterById('krokofant'), vehicleById('kart'));
  assert.ok(heavy.topSpeed > light.topSpeed);
  assert.ok(light.accel > heavy.accel);
  assert.ok(light.turnRate > heavy.turnRate);
  assert.ok(heavy.mass > light.mass);
  const sofa = physicsParams(characterById('pingvinhaj'), vehicleById('sofa'));
  const buggy = physicsParams(characterById('pingvinhaj'), vehicleById('buggy'));
  assert.ok(sofa.topSpeed > buggy.topSpeed);
  assert.ok(buggy.offroadMul > sofa.offroadMul);
});

test('grass slows you down, more for karts with poor off-road grip', () => {
  const track = ovalTrack({ shoulder: 12 });
  const speeds = {};
  for (const veh of ['buggy', 'sofa']) {
    const k = kartOn(track, { veh, lat: 15 });
    const events = [];
    run((dt) => stepKart(k, GAS, track, dt, events), 5);
    assert.equal(k.surface, 'offroad');
    speeds[veh] = k.speed;
    assert.ok(k.speed < k.params.topSpeed * 0.85);
  }
  assert.ok(speeds.buggy > speeds.sofa);
});

test('railings keep the kart on the track', () => {
  const track = ovalTrack();
  const k = kartOn(track);
  const events = [];
  run((dt) => stepKart(k, { ...GAS, steer: 1 }, track, dt, events), 4);
  const p = track.project(k.x, k.z, k.trackIdx);
  assert.ok(p.lateral <= p.wallR + 0.01 && p.lateral >= -p.wallL - 0.01, `lateral ${p.lateral}`);
  assert.ok(events.some((e) => e.type === 'wall'));
});

test('a long drift charges up and gives a mini turbo when released', () => {
  const track = ovalTrack();
  const k = kartOn(track, { s: 250 });
  const events = [];
  run((dt) => stepKart(k, { ...GAS, steer: follow(k, track) }, track, dt, events), 3.2);
  assert.ok(k.s > 300, 'in the half circle');
  // Start a left drift into the half circle and hold it while following the curve.
  stepKart(k, { ...GAS, steer: -0.8, drift: true }, track, 1 / 60, events);
  assert.ok(events.some((e) => e.type === 'driftStart'));
  run((dt) => stepKart(k, { ...GAS, steer: follow(k, track), drift: true }, track, dt, events), 2.4);
  assert.equal(k.drift.dir, -1);
  assert.ok(!events.some((e) => e.type === 'wall'), 'the drift stays off the railing');
  assert.ok(k.drift.tier >= 2, `tier ${k.drift.tier}`);
  stepKart(k, GAS, track, 1 / 60, events);
  const turbo = events.find((e) => e.type === 'miniTurbo');
  assert.ok(turbo && turbo.tier >= 2);
  assert.ok(k.boostTime > 0);
});

test('a ramp throws the kart into the air and it lands again', () => {
  const track = new Track(trackById('jungle'));
  const ramp = track.ramps[0];
  const k = kartOn(track, { s: track.wrapS(ramp.s0 - 30) });
  const events = [];
  run((dt) => stepKart(k, { ...GAS, steer: follow(k, track) }, track, dt, events), 3);
  assert.ok(events.some((e) => e.type === 'jump'));
  assert.ok(events.some((e) => e.type === 'land'));
  assert.ok(k.grounded);
});

test('falling into the space gap puts you back on the far side', () => {
  const track = new Track(trackById('space'));
  const gap = track.gaps[0];
  const k = kartOn(track, { s: track.wrapS(gap.s0 + 1) });
  const events = [];
  run((dt) => stepKart(k, { throttle: 0, steer: 0 }, track, dt, events), 3);
  assert.ok(events.some((e) => e.type === 'fall'));
  assert.ok(events.some((e) => e.type === 'respawn'));
  assert.ok(track.deltaS(gap.s1, k.s) > 0, 'respawned after the gap');
});

test('driving off a railless edge in space makes you fall', () => {
  const track = new Track(trackById('space'));
  const k = kartOn(track, { s: 30 });
  const events = [];
  run((dt) => stepKart(k, { ...GAS, steer: 1 }, track, dt, events), 3);
  assert.ok(events.some((e) => e.type === 'fall'));
});

test('getting hit spins you out; a bubble shield blocks one hit', () => {
  const track = ovalTrack();
  const k = kartOn(track);
  const events = [];
  run((dt) => stepKart(k, GAS, track, dt, events), 3);
  const before = k.speed;
  k.shieldTime = 5;
  assert.equal(hitKart(k, 'banana', events), false);
  assert.equal(k.shieldTime, 0);
  assert.ok(events.some((e) => e.type === 'shieldPop'));
  k.invulnTime = 0;
  assert.equal(hitKart(k, 'banana', events), true);
  assert.ok(k.spinTime > 0);
  stepKart(k, GAS, track, 1 / 60, events);
  assert.ok(k.speed < before * 0.5);
  assert.equal(hitKart(k, 'coconut', events), false, 'invulnerable right after a hit');
});

test('heavy karts push light karts more than the other way round', () => {
  const track = ovalTrack();
  const heavy = kartOn(track, { char: 'krokofant', lat: -1 });
  const light = kartOn(track, { char: 'ugglekatt', lat: 1 });
  const hx = heavy.x;
  const lx = light.x;
  const hz = heavy.z;
  const lz = light.z;
  collideKarts(heavy, light, []);
  const moveHeavy = Math.hypot(heavy.x - hx, heavy.z - hz);
  const moveLight = Math.hypot(light.x - lx, light.z - lz);
  assert.ok(moveLight > moveHeavy * 1.5);
});
