import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Race } from '../js/core/race.js';
import { rollItem, giveItem, useItem, updateItems, updateBoxes } from '../js/core/items.js';
import { placeKart, stepKart } from '../js/core/kart.js';
import { createRng } from '../js/core/math.js';
import { CONFIG } from '../js/config.js';
import { ovalTrack, entrants, GAS, run } from './helpers.js';

const DT = 1 / 60;

function setup(trackExtra, n = 2) {
  const race = new Race({ track: ovalTrack(trackExtra), entrants: entrants().slice(0, n), difficulty: 'medium' });
  race.phase = 'running';
  return race;
}

test('the leader gets defensive items, the back of the pack the strongest', () => {
  const rng = createRng(3);
  const first = new Set();
  const last = new Set();
  for (let i = 0; i < 3000; i++) {
    first.add(rollItem(1, 8, rng));
    last.add(rollItem(8, 8, rng));
  }
  for (const strong of ['bee', 'tornado', 'chili3']) assert.ok(!first.has(strong), strong);
  for (const weak of ['banana', 'honey']) assert.ok(!last.has(weak), weak);
  assert.ok(last.has('tornado') && last.has('bee'));
});

test('a dropped banana spins out the kart behind', () => {
  const race = setup();
  const [a, b] = race.karts;
  placeKart(a, race.track, 60, 0);
  placeKart(b, race.track, 25, 0);
  giveItem(a, 'banana');
  useItem(race, a);
  assert.equal(a.item, null);
  assert.equal(race.items.length, 1);
  assert.ok(race.track.deltaS(race.items[0].s, a.s) > 2, 'lies behind the owner');
  run((dt) => {
    stepKart(b, GAS, race.track, dt, race.events);
    updateItems(race, dt);
  }, 3);
  assert.ok(race.events.some((e) => e.type === 'hit' && e.kart === b && e.kind === 'banana'));
  assert.equal(race.items.length, 0);
});

test('a banana thrown forward lands ahead of you', () => {
  const race = setup();
  const [a] = race.karts;
  placeKart(a, race.track, 30, 0);
  giveItem(a, 'banana');
  useItem(race, a, true);
  run((dt) => updateItems(race, dt), 2);
  const it = race.items[0];
  assert.equal(it.airborne, false);
  assert.ok(race.track.deltaS(a.s, it.s) > 10);
});

test('a coconut flies straight ahead and hits the kart in front', () => {
  const race = setup();
  const [a, b] = race.karts;
  placeKart(a, race.track, 30, 0);
  placeKart(b, race.track, 110, 0);
  giveItem(a, 'coconut');
  useItem(race, a);
  run((dt) => updateItems(race, dt), 2.5);
  assert.ok(b.spinTime > 0);
  assert.ok(race.events.some((e) => e.type === 'hit' && e.kart === b && e.attacker === a));
});

test('a coconut bounces off the railing', () => {
  const race = setup();
  const [a, b] = race.karts;
  placeKart(a, race.track, 30, 0);
  placeKart(b, race.track, 250, -12);
  a.heading -= 0.6; // aim at the right-hand railing
  giveItem(a, 'coconut');
  useItem(race, a);
  run((dt) => updateItems(race, dt), 1.2);
  assert.ok(race.events.some((e) => e.type === 'bounce'));
});

test('the homing bee chases the racer just ahead', () => {
  const race = setup();
  const [a, b] = race.karts;
  placeKart(a, race.track, 20, 0);
  placeKart(b, race.track, 200, 4);
  a.distance = 20;
  b.distance = 200;
  race._updateRanks();
  assert.equal(b.rank, 1);
  giveItem(a, 'bee');
  useItem(race, a);
  assert.equal(race.items[0].target, b);
  run((dt) => updateItems(race, dt), 6);
  assert.ok(b.spinTime > 0);
});

test('honey makes you slow for a while', () => {
  const race = setup(undefined, 3);
  const [a, b, ref] = race.karts;
  placeKart(a, race.track, 60, 0);
  placeKart(b, race.track, 20, 0);
  placeKart(ref, race.track, 20, -6); // a reference kart that misses the puddle
  giveItem(a, 'honey');
  useItem(race, a);
  let slowed = false;
  run((dt) => {
    stepKart(b, GAS, race.track, dt, race.events);
    stepKart(ref, GAS, race.track, dt, race.events);
    updateItems(race, dt);
    if (b.slowTime > 0) slowed = true;
  }, 2.5);
  assert.ok(slowed);
  assert.ok(race.events.some((e) => e.type === 'sticky' && e.kart === b));
  assert.ok(b.speed < ref.speed * 0.75, `${b.speed} vs ${ref.speed}`);
});

test('chili gives a boost, the triple chili can be used three times', () => {
  const race = setup();
  const [a] = race.karts;
  giveItem(a, 'chili3');
  for (let i = 0; i < 3; i++) {
    assert.equal(a.item, 'chili3');
    useItem(race, a);
    assert.ok(a.boostTime > 0);
    a.boostTime = 0;
  }
  assert.equal(a.item, null);
});

test('driving through an item box starts the roulette and gives an item', () => {
  const race = setup({ path: [{ s: 300, items: 0.5 }, { t: 180, r: 60 }, { s: 300 }, { t: 180, r: 60 }] });
  const [a] = race.karts;
  placeKart(a, race.track, 120, 0);
  a.isPlayer = true;
  run((dt) => {
    stepKart(a, GAS, race.track, dt, race.events);
    updateBoxes(race, dt);
  }, 4);
  assert.ok(race.events.some((e) => e.type === 'boxPickup'));
  assert.ok(race.events.some((e) => e.type === 'itemReady'));
  assert.ok(a.item);
  assert.ok(race.boxes.some((b) => !b.active));
});

test('the tornado sweeps down the track and knocks over everyone it touches', () => {
  const race = setup();
  const [a, b] = race.karts;
  placeKart(a, race.track, 20, 0);
  placeKart(b, race.track, 120, 0);
  giveItem(a, 'tornado');
  useItem(race, a);
  let hit = false;
  run((dt) => {
    updateItems(race, dt);
    if (b.spinTime > 0) hit = true;
  }, 4);
  assert.ok(hit);
  assert.equal(a.spinTime, 0, 'the owner is safe');
});
