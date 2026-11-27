import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Race, NO_INPUT } from '../js/core/race.js';
import { Track } from '../js/core/track.js';
import { aiInput } from '../js/core/ai.js';
import { placeKart } from '../js/core/kart.js';
import { TRACKS } from '../js/data/tracks.js';
import { CONFIG } from '../js/config.js';
import { entrants, ovalTrack } from './helpers.js';

const DT = 1 / 60;
const MAX_STEPS = 60 * 60 * 5;

function runToEnd(race, playerInput = () => NO_INPUT) {
  const seen = [];
  let steps = 0;
  while (race.phase !== 'done' && steps < MAX_STEPS) {
    race.step(DT, playerInput());
    seen.push(...race.events);
    race.events.length = 0;
    steps++;
  }
  return seen;
}

const tracks = TRACKS.map((def) => new Track(def));

for (const track of tracks) {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    test(`${track.id}/${difficulty}: NPCs finish a full race`, () => {
      const race = new Race({ track, entrants: entrants(), difficulty, seed: 11 });
      const events = runToEnd(race);
      assert.equal(race.phase, 'done');
      const places = race.results.map((r) => r.place);
      assert.deepEqual(places, [1, 2, 3, 4, 5, 6, 7, 8]);
      for (let i = 1; i < race.results.length; i++) {
        assert.ok(race.results[i].time >= race.results[i - 1].time);
      }
      const real = race.results.filter((r) => !r.estimated);
      assert.ok(real.length >= 6, `only ${real.length} finished for real`);
      for (const r of real) assert.equal(r.kart.lapTimes.length, track.laps);
      assert.equal(events.filter((e) => e.type === 'respawn').length < 6, true, 'NPCs keep falling off');
      assert.ok(race.time < 200, `race took ${race.time}s`);
    });
  }
}

test('hard NPCs are faster than easy ones', () => {
  const avg = (difficulty) => {
    const race = new Race({ track: tracks[0], entrants: entrants(), difficulty, seed: 5 });
    runToEnd(race);
    return race.results.reduce((sum, r) => sum + r.time, 0) / race.results.length;
  };
  assert.ok(avg('hard') < avg('easy') - 8);
});

test('countdown, start boost and flooding the engine', () => {
  const boosted = new Race({ track: tracks[0], entrants: entrants({ player: 7 }), seed: 2 });
  const early = new Race({ track: tracks[0], entrants: entrants({ player: 7 }), seed: 2 });
  const total = CONFIG.introTime + CONFIG.countdownTime;
  for (let t = 0; t < total + 0.1; t += DT) {
    const late = t > total - 0.3;
    boosted.step(DT, late ? { ...NO_INPUT, throttle: 1 } : NO_INPUT);
    early.step(DT, t > CONFIG.introTime ? { ...NO_INPUT, throttle: 1 } : NO_INPUT);
  }
  const ticks = boosted.events.filter((e) => e.type === 'countdown').map((e) => e.n);
  assert.deepEqual(ticks, [3, 2, 1]);
  assert.ok(boosted.events.some((e) => e.type === 'go'));
  assert.ok(boosted.events.some((e) => e.type === 'startBoost'));
  assert.ok(boosted.player.boostTime > 0);
  assert.ok(early.events.some((e) => e.type === 'flood'));
  assert.ok(early.player.floodTime > 0);
});

test('karts stay still until GO', () => {
  const race = new Race({ track: tracks[0], entrants: entrants({ player: 7 }), seed: 1 });
  const before = race.karts.map((k) => [k.x, k.z]);
  for (let t = 0; t < CONFIG.introTime + CONFIG.countdownTime - 0.2; t += DT) race.step(DT, { ...NO_INPUT, throttle: 1 });
  race.karts.forEach((k, i) => {
    assert.equal(k.x, before[i][0]);
    assert.equal(k.z, before[i][1]);
  });
});

test('the race ends a while after the player finishes, and the player gets a place', () => {
  const race = new Race({ track: tracks[0], entrants: entrants({ player: 3 }), difficulty: 'easy', seed: 4 });
  const p = race.player;
  const events = runToEnd(race, () => aiInput(p, race.ai.get(p), race, DT));
  assert.equal(race.phase, 'done');
  assert.ok(events.some((e) => e.type === 'finish' && e.kart === p));
  const row = race.results.find((r) => r.kart === p);
  assert.ok(row && row.place >= 1 && row.place <= 8);
  assert.equal(race.results.length, 8);
  assert.ok(events.some((e) => e.type === 'lap' && e.kart === p && e.final));
});

test('a good driver can win on easy', () => {
  const race = new Race({ track: tracks[0], entrants: entrants({ player: 7 }), difficulty: 'easy', seed: 9 });
  const p = race.player;
  runToEnd(race, () => aiInput(p, race.ai.get(p), race, DT));
  const place = race.results.find((r) => r.kart === p).place;
  assert.ok(place <= 3, `place ${place}`);
});

test('NPCs far behind the player speed up a little, NPCs far ahead slow down', () => {
  const race = new Race({ track: tracks[0], entrants: entrants({ player: 0 }), difficulty: 'medium', seed: 1 });
  const [p, a, b] = race.karts;
  p.distance = 500;
  a.distance = 300;
  b.distance = 700;
  const ai = race.ai.get(a);
  ai.pace = 1;
  race.ai.get(b).pace = 1;
  const base = race.diff.speed;
  assert.ok(race._npcSpeed(a, ai) > base);
  assert.ok(race._npcSpeed(b, race.ai.get(b)) < base);
});

test('laps only count when you drive forwards over the line', () => {
  const track = ovalTrack();
  const race = new Race({ track, entrants: entrants({ player: 0 }).slice(0, 1), seed: 1 });
  race.phase = 'running';
  const p = race.player;
  placeKart(p, track, track.length - 20, 0);
  p.distance = track.length - 20;
  const drive = (throttle, seconds) => {
    for (let t = 0; t < seconds; t += DT) {
      race.step(DT, { ...NO_INPUT, throttle });
    }
  };
  drive(1, 2);
  assert.equal(p.lap, 2);
  const lapsBefore = race.events.filter((e) => e.type === 'lap').length;
  drive(-1, 6); // reverse back over the line
  assert.ok(p.distance < track.length);
  drive(1, 4);
  assert.equal(p.lap, 2);
  assert.equal(race.events.filter((e) => e.type === 'lap').length, lapsBefore);
});

test('overtakes are reported with who passed whom', () => {
  const race = new Race({ track: tracks[0], entrants: entrants(), difficulty: 'medium', seed: 3 });
  const seen = [];
  let steps = 0;
  while (race.phase !== 'done' && steps < MAX_STEPS) {
    race.step(DT, NO_INPUT);
    for (const e of race.events) if (e.type === 'overtake') seen.push({ ...e, passerRank: e.kart.rank, otherRank: e.other.rank });
    race.events.length = 0;
    steps++;
  }
  assert.ok(seen.length > 10, `only ${seen.length} overtakes`);
  for (const e of seen) {
    assert.notEqual(e.kart, e.other);
    assert.ok(e.passerRank < e.otherRank);
  }
});
