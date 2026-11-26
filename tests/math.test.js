import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapAngle, createRng, weightedPick, approach, headingOf } from '../js/core/math.js';

test('wrapAngle keeps angles in [-PI, PI)', () => {
  for (const a of [0, 1, -1, 3.5, -3.5, 10, -10, 2 * Math.PI]) {
    const w = wrapAngle(a);
    assert.ok(w >= -Math.PI && w < Math.PI, `${a} -> ${w}`);
    assert.ok(Math.abs(Math.sin(w) - Math.sin(a)) < 1e-9);
    assert.ok(Math.abs(Math.cos(w) - Math.cos(a)) < 1e-9);
  }
});

test('createRng is deterministic per seed', () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const seqA = [a(), a(), a()];
  assert.deepEqual(seqA, [b(), b(), b()]);
  assert.notDeepEqual(seqA, [c(), c(), c()]);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

test('weightedPick follows the weights', () => {
  const rng = createRng(1);
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 10000; i++) counts[weightedPick({ a: 1, b: 3, c: 0 }, rng)]++;
  assert.equal(counts.c, 0);
  assert.ok(counts.b > counts.a * 2.5 && counts.b < counts.a * 3.5);
});

test('approach and headingOf', () => {
  assert.equal(approach(0, 10, 3), 3);
  assert.equal(approach(9, 10, 3), 10);
  assert.equal(approach(5, 0, 2), 3);
  assert.ok(Math.abs(headingOf(0, 1)) < 1e-9); // +z
  assert.ok(Math.abs(headingOf(1, 0) - Math.PI / 2) < 1e-9); // +x
});
