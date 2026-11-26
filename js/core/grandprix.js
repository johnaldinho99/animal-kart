// Grand Prix: three races in a row with points. Pure logic.

import { CONFIG } from '../config.js';
import { shuffle } from './math.js';

export class GrandPrix {
  /**
   * entrants: [{ character, vehicle, isPlayer }], trackIds in race order.
   */
  constructor({ entrants, difficulty, trackIds, rng }) {
    this.entrants = entrants;
    this.difficulty = difficulty;
    this.trackIds = trackIds;
    this.index = 0;
    this.points = entrants.map(() => 0);
    this.history = [];
    const npcs = shuffle(entrants.map((_, i) => i).filter((i) => !entrants[i].isPlayer), rng);
    const player = entrants.findIndex((e) => e.isPlayer);
    this.firstGrid = player >= 0 ? [...npcs, player] : npcs;
  }

  get trackId() {
    return this.trackIds[this.index];
  }

  get raceNumber() {
    return this.index + 1;
  }

  get isOver() {
    return this.index >= this.trackIds.length;
  }

  /** Entrant indices in grid order: the player starts last in the first race, then by standings. */
  gridOrder() {
    if (this.index === 0) return this.firstGrid.slice();
    return this.standings().map((s) => s.entrant);
  }

  /** Entrants for the next Race, in grid order. */
  raceEntrants() {
    return this.gridOrder().map((e) => ({ ...this.entrants[e], entrant: e }));
  }

  /** results: [{ entrant, place, time }]. Returns the rows with points added. */
  record(results) {
    const table = CONFIG.points;
    const rows = results.map((r) => ({ ...r, points: table[r.place - 1] ?? 0 }));
    for (const r of rows) this.points[r.entrant] += r.points;
    this.history.push(rows);
    this.index += 1;
    return rows;
  }

  /** Sorted standings. Ties are broken by the most recent race. */
  standings() {
    const last = this.history[this.history.length - 1];
    const lastPlace = (e) => last?.find((r) => r.entrant === e)?.place ?? 99;
    return this.entrants
      .map((_, e) => ({ entrant: e, points: this.points[e] }))
      .sort((a, b) => b.points - a.points || lastPlace(a.entrant) - lastPlace(b.entrant))
      .map((row, i) => ({ ...row, rank: i + 1 }));
  }
}
