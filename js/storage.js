// Settings, record times and trophies in localStorage. Everything still works if storage is blocked.

const KEY = 'vilda-varvet-v1';

const DEFAULTS = {
  // Volumes are 0..1. quality: 0 = low, 1 = medium, 2 = high.
  settings: { musicVolume: 0.6, sfxVolume: 0.8, autoGas: false, quality: 2 },
  records: {},
  trophies: {},
  last: { character: 'pingvinhaj', vehicle: 'kart', difficulty: 'medium', track: 'jungle' },
};

export function loadSave() {
  const data = structuredClone(DEFAULTS);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      Object.assign(data.settings, saved.settings);
      // Older saves had on/off switches instead of volumes.
      if (saved.settings && saved.settings.musicVolume == null && 'music' in saved.settings) {
        data.settings.musicVolume = saved.settings.music ? 0.6 : 0;
        data.settings.sfxVolume = saved.settings.sfx === false ? 0 : 0.8;
      }
      delete data.settings.music;
      delete data.settings.sfx;
      delete data.settings.volume;
      Object.assign(data.records, saved.records);
      Object.assign(data.trophies, saved.trophies);
      Object.assign(data.last, saved.last);
    }
  } catch {
    // Private mode or blocked storage: play without saving.
  }
  return data;
}

export function writeSave(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** Stores best race and lap time per track and difficulty. Returns which records were beaten. */
export function recordRace(data, trackId, difficulty, time, bestLap) {
  const key = `${trackId}:${difficulty}`;
  const rec = data.records[key] ?? {};
  const out = { race: false, lap: false };
  if (time && (!rec.race || time < rec.race)) {
    rec.race = time;
    out.race = true;
  }
  if (bestLap && (!rec.lap || bestLap < rec.lap)) {
    rec.lap = bestLap;
    out.lap = true;
  }
  data.records[key] = rec;
  writeSave(data);
  return out;
}

/** Keeps the best Grand Prix placing (1–3) per difficulty. */
export function recordTrophy(data, difficulty, place) {
  if (place > 3) return false;
  const prev = data.trophies[difficulty];
  if (prev && prev <= place) return false;
  data.trophies[difficulty] = place;
  writeSave(data);
  return true;
}
