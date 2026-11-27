// One race: grid, countdown, simulation, laps, standings and results. Pure logic.
//
// Usage: const race = new Race({ trackDef, entrants, difficulty });
//        each fixed step: race.step(dt, playerInput); then read and clear race.events.

import { CONFIG } from '../config.js';
import { Track } from './track.js';
import { createKart, placeKart, stepKart, collideKarts, respawn, giveBoost } from './kart.js';
import { createAI, aiInput } from './ai.js';
import { createBoxes, updateBoxes, updateItems, updateHeld, useItem, kartContacts, itemNeed } from './items.js';
import { createHazards, updateHazards } from './hazards.js';
import { createRng, clamp } from './math.js';

export const NO_INPUT = Object.freeze({ throttle: 0, steer: 0, drift: false, item: false, itemBack: false });

export class Race {
  /**
   * entrants: [{ character, vehicle, isPlayer, entrant? }] in grid order (index 0 = pole).
   * demo: an endless race with only NPCs (menu background).
   */
  constructor({ track, trackDef, entrants, difficulty = 'medium', seed = 1, laps, demo = false, autopilot = false }) {
    this.track = track ?? new Track(trackDef);
    this.demo = demo;
    this.autopilot = autopilot;
    this.laps = demo ? Infinity : laps ?? this.track.laps;
    this.difficulty = difficulty;
    this.diff = CONFIG.difficulties[difficulty] ?? CONFIG.difficulties.medium;
    this.rng = createRng(seed);
    this.time = 0;
    this.phase = demo ? 'running' : 'intro';
    this.phaseTime = 0;
    this.events = [];
    this.items = [];
    this.nextItemId = 1;
    this.boxes = createBoxes(this.track);
    this.hazards = createHazards(this.track);
    // No comets in the opening seconds, while everyone is still bunched up.
    this.cometBlockedUntil = CONFIG.items.comet.notBefore;
    this.finishOrder = [];
    this.playerFinishedAt = null;
    this.results = null;
    this.karts = entrants.map((e, i) => {
      const k = createKart({ id: i, character: e.character, vehicle: e.vehicle, isPlayer: !!e.isPlayer && !demo });
      k.entrant = e.entrant ?? i;
      return k;
    });
    this.player = this.karts.find((k) => k.isPlayer) ?? null;
    this.ai = new Map();
    for (const k of this.karts) {
      const ai = createAI(k, k.isPlayer ? 'hard' : difficulty, this.rng);
      ai.pace = k.isPlayer ? 1 : 0.985 + this.rng() * 0.03;
      this.ai.set(k, ai);
      if (!k.isPlayer) k.accelMul = this.diff.accel;
    }
    this.karts.forEach((k, i) => this._placeOnGrid(k, i));
    this._lastTick = Math.ceil(CONFIG.countdownTime) + 1;
    this._updateRanks();
  }

  _placeOnGrid(k, i) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const s = -7 - row * 6.5 - col * 3;
    const hw = this.track.frameAt(s).hw;
    placeKart(k, this.track, s, (col === 0 ? -1 : 1) * hw * 0.42);
    k.distance = s;
  }

  get countdownLeft() {
    return this.phase === 'countdown' ? CONFIG.countdownTime - this.phaseTime : 0;
  }

  step(dt, playerInput = NO_INPUT) {
    for (const k of this.karts) {
      k.prevX = k.x;
      k.prevY = k.y;
      k.prevZ = k.z;
      k.prevHeading = k.heading;
    }
    this.phaseTime += dt;
    if (this.phase === 'intro') {
      if (this.phaseTime >= CONFIG.introTime) {
        this.phase = 'countdown';
        this.phaseTime = 0;
      }
      return;
    }
    if (this.phase === 'countdown') {
      const left = CONFIG.countdownTime - this.phaseTime;
      const tick = Math.ceil(left);
      if (tick < this._lastTick && tick > 0) {
        this._lastTick = tick;
        this.events.push({ type: 'countdown', n: tick });
      }
      if (this.player) {
        const t = playerInput.throttle ?? 0;
        this.player.throttle = t;
        this.player.startHold = t > 0 ? this.player.startHold + dt : 0;
      }
      if (left <= 0) this._go();
      return;
    }
    this.time += dt;
    this._simulate(dt, playerInput);
  }

  _go() {
    this.phase = 'running';
    this.phaseTime = 0;
    this.time = 0;
    this.events.push({ type: 'go' });
    const B = CONFIG.boost;
    for (const k of this.karts) {
      k.lapStart = 0;
      if (k.isPlayer) {
        if (k.startHold > 0 && k.startHold <= B.startWindow) {
          giveBoost(k, B.startTime, B.power);
          this.events.push({ type: 'startBoost', kart: k });
        } else if (k.startHold > B.floodHold) {
          k.floodTime = B.floodTime;
          this.events.push({ type: 'flood', kart: k });
        }
      } else if (this.rng() < this.diff.startBoost) {
        giveBoost(k, B.startTime, B.power);
      }
    }
  }

  _npcSpeed(k, ai) {
    let mul = this.diff.speed * ai.pace;
    const p = this.player;
    if (p && !p.finished) {
      const gap = k.distance - p.distance;
      const rb = this.diff.rubber;
      if (gap < 0) mul *= 1 + rb.behind * clamp(-gap / 150, 0, 1);
      else mul *= 1 - rb.ahead * clamp(gap / 150, 0, 1);
    }
    return mul;
  }

  _simulate(dt, playerInput) {
    const track = this.track;
    for (const k of this.karts) {
      const ai = this.ai.get(k);
      const autopilot = !k.isPlayer || k.finished || this.autopilot;
      const input = autopilot ? aiInput(k, ai, this, dt) : playerInput;
      if (k.finished) k.speedMul = 0.85;
      else if (!k.isPlayer) k.speedMul = this._npcSpeed(k, ai);
      k.overtakeCooldown = Math.max(0, k.overtakeCooldown - dt);
      if (input.item && k.item && k.roulette <= 0 && k.spinTime <= 0 && k.falling <= 0 && !k.finished) {
        useItem(this, k, !!input.itemBack);
      }
      stepKart(k, input, track, dt, this.events);
      if (autopilot && ai.stuck > CONFIG.physics.stuckTime && k.falling <= 0) {
        k.fallS = k.s;
        respawn(k, track, this.events);
        ai.stuck = 0;
      }
    }
    updateHazards(this, dt);
    updateBoxes(this, dt);
    updateHeld(this, dt);
    updateItems(this, dt);
    const ks = this.karts;
    for (let a = 0; a < ks.length; a++) {
      for (let b = a + 1; b < ks.length; b++) collideKarts(ks[a], ks[b], this.events);
    }
    kartContacts(this);
    this._progress();
    this._updateRanks();
    this._checkEnd();
  }

  _progress() {
    const L = this.track.length;
    for (const k of this.karts) {
      if (k.finished || k.falling > 0) continue;
      const lap = Math.max(1, Math.floor(k.distance / L) + 1);
      if (lap > k.lap) {
        k.lapTimes.push(this.time - k.lapStart);
        k.lapStart = this.time;
        k.lap = lap;
        if (lap > this.laps) this._finish(k);
        else this.events.push({ type: 'lap', kart: k, lap, final: lap === this.laps });
      }
    }
  }

  _finish(k) {
    k.finished = true;
    k.finishTime = this.time;
    k.place = this.finishOrder.length + 1;
    this.finishOrder.push(k);
    this.events.push({ type: 'finish', kart: k, place: k.place });
    if (k.isPlayer) this.playerFinishedAt = this.time;
  }

  /** Karts sorted by race position (finished first, by place). */
  standings() {
    return [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.distance - a.distance;
    });
  }

  _updateRanks() {
    const order = this.standings();
    const prev = new Map(this.karts.map((k) => [k, k.rank]));
    const lead = Math.max(...this.karts.map((k) => k.distance));
    const n = this.karts.length;
    order.forEach((k, i) => {
      k.rank = i + 1;
      k.gapToLeader = k.finished ? 0 : Math.max(0, lead - k.distance);
      k.catchUp = k.finished ? 0 : itemNeed(k.rank, n, k.gapToLeader);
    });
    if (this.phase === 'running' && this.time > 2) this._overtakes(prev);
  }

  /** Emits an `overtake` event when a kart moves past another one on the road. */
  _overtakes(prev) {
    for (const a of this.karts) {
      if (a.rank >= prev.get(a) || a.finished || a.falling > 0 || a.overtakeCooldown > 0) continue;
      for (const b of this.karts) {
        if (b === a || b.finished) continue;
        const passed = prev.get(b) < prev.get(a) && b.rank > a.rank;
        if (!passed || Math.abs(a.distance - b.distance) > 25) continue;
        a.overtakeCooldown = 2.5;
        this.events.push({ type: 'overtake', kart: a, other: b });
        break;
      }
    }
  }

  _checkEnd() {
    if (this.phase !== 'running' || this.demo) return;
    const allDone = this.karts.every((k) => k.finished);
    const timedOut = this.playerFinishedAt != null && this.time - this.playerFinishedAt > CONFIG.finishTimeout;
    if (allDone || timedOut) this._end();
  }

  _end() {
    this.phase = 'done';
    const L = this.track.length;
    let last = this.finishOrder.length ? this.finishOrder[this.finishOrder.length - 1].finishTime : this.time;
    for (const k of this.standings().filter((o) => !o.finished)) {
      const left = this.laps * L - k.distance;
      const avg = Math.max(12, k.distance / Math.max(1, this.time));
      k.finishTime = Math.max(last + 0.25, this.time + left / avg);
      last = k.finishTime;
      k.estimated = true;
      k.finished = true;
      k.place = this.finishOrder.length + 1;
      this.finishOrder.push(k);
    }
    this.results = this.finishOrder.map((k) => ({
      kart: k,
      entrant: k.entrant,
      place: k.place,
      time: k.finishTime,
      estimated: !!k.estimated,
      bestLap: k.lapTimes.length ? Math.min(...k.lapTimes) : null,
    }));
    this.events.push({ type: 'raceOver' });
  }
}
