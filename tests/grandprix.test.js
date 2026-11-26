import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GrandPrix } from '../js/core/grandprix.js';
import { createRng } from '../js/core/math.js';
import { GP_ORDER } from '../js/data/tracks.js';
import { entrants } from './helpers.js';

function newGP() {
  return new GrandPrix({ entrants: entrants({ player: 2 }), difficulty: 'medium', trackIds: GP_ORDER, rng: createRng(1) });
}

/** results where entrant e finishes in place order.indexOf(e) + 1 */
const resultsFor = (order) => order.map((entrant, i) => ({ entrant, place: i + 1, time: 100 + i }));

test('the player starts last in the first race', () => {
  const gp = newGP();
  const grid = gp.gridOrder();
  assert.equal(grid.length, 8);
  assert.equal(grid[7], 2);
  assert.equal(new Set(grid).size, 8);
  assert.equal(gp.trackId, 'jungle');
});

test('points are 10-8-6-5-4-3-2-1 and add up over the races', () => {
  const gp = newGP();
  const rows = gp.record(resultsFor([2, 0, 1, 3, 4, 5, 6, 7]));
  assert.deepEqual(rows.map((r) => r.points), [10, 8, 6, 5, 4, 3, 2, 1]);
  gp.record(resultsFor([0, 2, 1, 3, 4, 5, 6, 7]));
  assert.equal(gp.points[2], 18);
  assert.equal(gp.points[0], 18);
  assert.equal(gp.trackId, 'space');
});

test('standings break ties by the latest race, and set the next grid', () => {
  const gp = newGP();
  gp.record(resultsFor([2, 0, 1, 3, 4, 5, 6, 7]));
  gp.record(resultsFor([0, 2, 1, 3, 4, 5, 6, 7]));
  const st = gp.standings();
  assert.equal(st[0].entrant, 0, 'won the last race');
  assert.equal(st[1].entrant, 2);
  assert.deepEqual(st.map((s) => s.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(gp.gridOrder(), st.map((s) => s.entrant));
  const racers = gp.raceEntrants();
  assert.equal(racers[0].entrant, 0);
  assert.ok(racers.every((r) => r.character && r.vehicle));
});

test('the Grand Prix is over after three races', () => {
  const gp = newGP();
  assert.equal(gp.isOver, false);
  for (let i = 0; i < 3; i++) gp.record(resultsFor([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.equal(gp.isOver, true);
  assert.equal(gp.points[0], 30);
});
