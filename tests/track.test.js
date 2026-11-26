import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../js/core/track.js';
import { TRACKS, GP_ORDER } from '../js/data/tracks.js';
import { ovalTrack } from './helpers.js';

test('the Grand Prix runs jungle, my track, then space', () => {
  assert.deepEqual(GP_ORDER, ['jungle', 'arctic', 'space']);
  assert.equal(TRACKS.find((t) => t.id === 'jungle').theme, 'jungle');
  assert.equal(TRACKS.find((t) => t.id === 'space').theme, 'space');
});

for (const def of TRACKS) {
  test(`${def.id}: closed, smooth loop without overlapping parts`, () => {
    const t = new Track(def);
    const st = t.stats();
    assert.ok(st.closureError < 0.5, `closure error ${st.closureError}`);
    assert.ok(st.length > 1000 && st.length < 1700, `length ${st.length}`);
    assert.ok(st.minRadius >= 30, `min radius ${st.minRadius}`);
    assert.deepEqual(st.overlaps, []);
    const net = Math.round(st.netTurn);
    assert.ok([360, -360, 0].includes(net), `net turn ${net}`);
  });

  test(`${def.id}: projection returns the point it was given`, () => {
    const t = new Track(def);
    for (let s = 3; s < t.length; s += 37) {
      for (const lat of [-6, 0, 5]) {
        const p = t.pointAt(s, lat);
        const pr = t.project(p.x, p.z, -1, t.heightAt(s));
        assert.ok(Math.abs(t.deltaS(s, pr.s)) < 0.6, `s ${s} -> ${pr.s}`);
        assert.ok(Math.abs(pr.lateral - lat) < 0.6, `lat ${lat} -> ${pr.lateral}`);
      }
    }
  });

  test(`${def.id}: has item rows, and every gap has a ramp just before it`, () => {
    const t = new Track(def);
    assert.ok(t.itemRows.length >= 3);
    for (const g of t.gaps) {
      const ramp = t.ramps.find((r) => {
        const d = t.deltaS(r.s1, g.s0);
        return d >= 0 && d < 15;
      });
      assert.ok(ramp, 'gap without a ramp');
    }
  });
}

test('surfaces, boost pads, ramps and gaps are found by position', () => {
  const t = ovalTrack({
    path: [
      { s: 300, ice: { at: 0.1, len: 20, lat: 0, w: 4 }, boost: { at: 0.3, lat: 2 },
        ramp: { at: 0.5, len: 10, h: 2 }, gap: { at: 0.6, len: 8 } },
      { t: 180, r: 60 }, { s: 300 }, { t: 180, r: 60 },
    ],
  });
  assert.equal(t.surfaceAt(40, 0, 9), 'ice');
  assert.equal(t.surfaceAt(40, 6, 9), 'road');
  assert.equal(t.surfaceAt(40, 11, 9), 'offroad');
  assert.equal(t.onBoostPad(93, 2), true);
  assert.equal(t.onBoostPad(93, -5), false);
  assert.ok(Math.abs(t.rampHeight(155, 0) - 1) < 0.05);
  assert.equal(t.rampHeight(165, 0), 0);
  assert.equal(t.inGap(184), true);
  assert.equal(t.inGap(170), false);
});

test('deltaS wraps around the start line', () => {
  const t = ovalTrack();
  assert.ok(Math.abs(t.deltaS(t.length - 5, 3) - 8) < 1e-6);
  assert.ok(Math.abs(t.deltaS(3, t.length - 5) + 8) < 1e-6);
});
