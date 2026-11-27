// All sound in the game, synthesised with the Web Audio API (no sound files):
//  - sound effects and a voice for every character (played when they overtake),
//  - a car-like engine for the player plus one for the nearest opponent,
//  - one song for the menu, one per track and one for the podium.
// Music and effects have separate volume controls.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---- music notation ------------------------------------------------------------------
//
// A song is a list of four-bar sections. Each section has a chord per bar and a melody
// written as one token per eighth note ('c5', 'f#4', 'bb5', '-' = hold, '.' = rest).
// Bass and chord rhythms are 16-step strings per bar:
//   bass:  R = root, 3 = third, 5 = fifth, 7 = seventh, 8 = octave, - = hold, . = rest
//   comp:  x = chord hit, - = hold; digits 0-5 = arpeggio (chord tone index)
//   drums: any letter = hit (o = open hat, h/l = high/low conga), . = rest

const PITCH = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const CHORD_TYPES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7] };

function noteNum(tok) {
  const m = /^([a-g])(#|b)?(\d)$/.exec(tok);
  if (!m) throw new Error(`Bad note "${tok}"`);
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

function chordOf(name) {
  const m = /^([A-G])(#|b)?(.*)$/.exec(name);
  const root = PITCH[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return { root, iv: CHORD_TYPES[m[3]] ?? CHORD_TYPES[''] };
}

/** Melody string -> [{ step, note, len }] in 16th-note steps. */
function parseMelody(str, res = 2) {
  const notes = [];
  let last = null;
  str.trim().split(/\s+/).forEach((tok, i) => {
    if (tok === '-') {
      if (last) last.len += res;
      return;
    }
    if (tok === '.') {
      last = null;
      return;
    }
    last = { step: i * res, note: noteNum(tok), len: res };
    notes.push(last);
  });
  return notes;
}

/** A 16-step rhythm string -> [{ step, ch, len }]. */
function parseRhythm(str) {
  const out = [];
  let last = null;
  [...str.replace(/\s+/g, '')].forEach((ch, i) => {
    if (ch === '-') {
      if (last) last.len += 1;
      return;
    }
    if (ch === '.') {
      last = null;
      return;
    }
    last = { step: i, ch, len: 1 };
    out.push(last);
  });
  return out;
}

// ---- the songs (all original) --------------------------------------------------------------

const SONGS = {
  // Bouncy and friendly, C major.
  menu: {
    bpm: 116, swing: 0.08,
    voices: { lead: 'chip', comp: 'pluck', bass: 'round' },
    mix: { lead: { vol: 0.42, rev: 0.12, del: 0.12 }, comp: { vol: 0.3, rev: 0.15, pan: -0.25 }, bass: { vol: 0.7 }, drums: { vol: 0.75, rev: 0.05 }, hats: { vol: 0.45, pan: 0.3 } },
    drums: {
      main: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: '..x...x...x...x.', shaker: 'x.x.x.x.x.x.x.x.' },
      fill: { kick: 'x.....x.x.......', snare: '....x.......x.xx', hat: '..x...x...x.....', crash: 'x...............' },
    },
    bass: 'R..R..5.R...R.5.',
    comp: '..x-..x-..x-..x-',
    sections: {
      A: { chords: ['C', 'Am', 'F', 'G'], lead: 'g4 c5 e5 g5 - e5 c5 . a5 - g5 e5 c5 - a4 . f5 e5 f5 a5 - g5 f5 . d5 e5 f5 g5 - - . .' },
      A2: { chords: ['C', 'Am', 'F', 'G'], lead: 'g4 c5 e5 g5 - e5 c5 . a5 - g5 e5 c5 - a4 . f5 e5 f5 a5 - g5 f5 . b4 d5 g5 b5 - a5 g5 .' },
      B: { chords: ['F', 'G', 'Em', 'Am'], lead: 'c6 - a5 f5 c5 - f5 a5 b5 - g5 d5 b4 - d5 g5 e5 - g5 b5 - a5 g5 e5 a5 - - g5 a5 c6 - .' },
      C: { chords: ['Dm', 'G', 'C', 'C'], lead: 'd5 f5 a5 - f5 d5 a4 - b4 d5 g5 - f5 d5 b4 - c5 e5 g5 c6 - g5 e5 g5 c6 - - - . . . .', fill: true },
    },
    order: ['A', 'A2', 'B', 'C'],
  },

  // Marimba, flute and hand drums, F major with a flat seventh.
  jungle: {
    bpm: 124, swing: 0.12,
    voices: { lead: 'marimba', lead2: 'flute', comp: 'steel', bass: 'round' },
    mix: { lead: { vol: 0.55, rev: 0.12, pan: 0.15 }, lead2: { vol: 0.42, rev: 0.22, del: 0.15 }, comp: { vol: 0.26, rev: 0.12, pan: -0.3 }, bass: { vol: 0.75 }, drums: { vol: 0.8, rev: 0.08 }, hats: { vol: 0.5, pan: -0.35 } },
    drums: {
      main: { kick: 'x.....x...x.....', rim: '....x.......x...', conga: 'h..l.h..h.l..h..', shaker: 'x.xxx.xxx.xxx.xx', clave: 'x..x..x...x.x...' },
      fill: { kick: 'x.....x...x.....', rim: '....x.......x...', conga: 'h.h.l.l.h.h.llhh', shaker: 'x.xxx.xxx.xxx.xx', crash: 'x...............' },
    },
    bass: 'R...5.R...R.5.8.',
    comp: '..x..x....x..x..',
    sections: {
      A: { chords: ['F', 'Eb', 'Bb', 'F'], lead: 'c5 f5 . a5 - g5 f5 . eb5 g5 . bb5 - g5 eb5 . d5 f5 . bb5 - a5 f5 d5 c5 - f5 - a5 - c6 .' },
      A2: { chords: ['F', 'Eb', 'Bb', 'C7'], lead: 'c5 f5 . a5 - g5 f5 . eb5 g5 . bb5 - g5 eb5 . d5 f5 . bb5 - a5 f5 d5 c5 e5 g5 - bb5 - g5 e5', fill: true },
      B: { chords: ['Dm', 'Bb', 'C', 'F'], lead2: 'a5 - - f5 d5 - f5 a5 bb5 - - f5 d5 - bb4 d5 c6 - bb5 a5 g5 - e5 g5 f5 - - - c5 - . .' },
      B2: { chords: ['Dm', 'Bb', 'Gm', 'C7'], lead2: 'a5 - - f5 d5 - f5 a5 bb5 - - f5 d5 - bb4 d5 g5 - bb5 - d6 - bb5 g5 c6 - bb5 - g5 - e5 -', fill: true },
    },
    order: ['A', 'A2', 'B', 'B2'],
  },

  // Dreamy bells under the northern lights, D minor, half-time drums and sleigh bells.
  arctic: {
    bpm: 104, swing: 0,
    voices: { lead: 'celesta', lead2: 'bell', comp: 'celesta', pad: 'pad', bass: 'sub' },
    mix: { lead: { vol: 0.5, rev: 0.35, del: 0.25 }, lead2: { vol: 0.45, rev: 0.4, del: 0.2 }, comp: { vol: 0.16, rev: 0.3, pan: 0.35 }, pad: { vol: 0.32, rev: 0.35 }, bass: { vol: 0.8 }, drums: { vol: 0.7, rev: 0.15 }, hats: { vol: 0.42, pan: -0.3, rev: 0.15 } },
    drums: {
      main: { kick: 'x.........x.....', rim: '........x.......', bells: '..x...x...x...x.', shaker: '.x.x.x.x.x.x.x.x' },
      fill: { kick: 'x.........x.....', rim: '........x...x.x.', bells: '..x...x...xxxxxx', crash: 'x...............' },
    },
    bass: 'R-------5---R---',
    comp: '0.1.2.1.0.1.2.1.',
    pad: 'x---------------',
    sections: {
      A: { chords: ['Dm', 'Bb', 'F', 'C'], lead: 'a5 - d6 - c6 a5 f5 a5 bb5 - d6 - f6 - d6 bb5 a5 - c6 - f6 - e6 c6 g5 - - e5 - - g5 -' },
      A2: { chords: ['Dm', 'Bb', 'F', 'A'], lead: 'a5 - d6 - c6 a5 f5 a5 bb5 - d6 - f6 - d6 bb5 a5 - c6 - f6 - e6 c6 e5 - c#6 - e6 - - -', fill: true },
      B: { chords: ['Gm', 'Bb', 'Dm', 'C'], lead2: 'd6 - bb5 - g5 - bb5 d6 f6 - - d6 - - bb5 - a5 - f5 - d5 - f5 a5 g5 - e5 - c5 - e5 g5' },
      B2: { chords: ['Gm', 'C', 'F', 'A'], lead2: 'd6 - bb5 g5 - bb5 d6 - e6 - c6 g5 - c6 e6 - f6 - c6 a5 - c6 f6 - e6 - c#6 - a5 - - -', fill: true },
    },
    order: ['A', 'A2', 'B', 'B2'],
  },

  // Synthwave in space: octave bass, arpeggios and a saw lead, A minor.
  space: {
    bpm: 138, swing: 0,
    voices: { lead: 'saw', comp: 'pluck', pad: 'pad', bass: 'acid' },
    mix: { lead: { vol: 0.36, rev: 0.2, del: 0.3 }, comp: { vol: 0.2, del: 0.25, pan: 0.3 }, pad: { vol: 0.26, rev: 0.3 }, bass: { vol: 0.55 }, drums: { vol: 0.8, rev: 0.06 }, hats: { vol: 0.42, pan: 0.2 } },
    drums: {
      main: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '..o...o...o...o.' },
      fill: { kick: 'x...x...x...x.x.', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', zap: '........x.x.x.xx', crash: 'x...............' },
    },
    bass: 'R.8.R.8.R.8.R.8.',
    comp: '0121012101210121',
    pad: 'x---------------',
    sections: {
      A: { chords: ['Am', 'F', 'C', 'G'], lead: 'e5 - a5 - c6 - b5 a5 c6 - - a5 - f5 a5 c6 e6 - d6 c6 - g5 c6 - d6 - b5 - g5 - - -' },
      A2: { chords: ['Am', 'F', 'G', 'E'], lead: 'e5 - a5 - c6 - b5 a5 c6 - - a5 - f5 a5 c6 d6 - b5 g5 - d5 g5 b5 g#5 - b5 - e6 - - -', fill: true },
      B: { chords: ['F', 'G', 'Am', 'Am'], lead: 'a5 c6 f6 - e6 c6 a5 - b5 d6 g6 - f6 d6 b5 - c6 e6 a6 - g6 e6 c6 - a6 - - - e6 - c6 -' },
      B2: { chords: ['Dm', 'F', 'E', 'E'], lead: 'a5 - d6 - f6 - e6 d6 c6 - f6 - a6 - g6 f6 e6 - g#5 - b5 - e6 - e6 - - - . . . .', fill: true },
    },
    order: ['A', 'A2', 'B', 'B2'],
  },

  // Brass fanfare for results and the podium, B flat major.
  podium: {
    bpm: 100, swing: 0.1,
    voices: { lead: 'brass', comp: 'epiano', bass: 'round' },
    mix: { lead: { vol: 0.4, rev: 0.25 }, comp: { vol: 0.32, rev: 0.2, pan: -0.2 }, bass: { vol: 0.7 }, drums: { vol: 0.7, rev: 0.1 }, hats: { vol: 0.4, pan: 0.25 } },
    drums: {
      main: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
      fill: { kick: 'x.......x...x...', snare: '....x.......xxxx', hat: '..x...x...x.....', crash: 'x...............' },
    },
    bass: 'R...5...R...5.3.',
    comp: 'x---..x-x---..x-',
    sections: {
      A: { chords: ['Bb', 'Eb', 'F', 'Bb'], lead: 'f5 - bb5 - d6 - - c6 bb5 - g5 - eb5 - g5 bb5 c6 - a5 - f5 - a5 c6 d6 - - - bb5 - - -' },
      B: { chords: ['Gm', 'Eb', 'F', 'F'], lead: 'g5 - bb5 - d6 - c6 bb5 g5 - - eb5 - g5 bb5 - a5 - c6 - f6 - eb6 c6 d6 - - c6 - - a5 -', fill: true },
    },
    order: ['A', 'B'],
  },
};

/** Turns the readable song data into note lists. */
function compileSong(def) {
  const sections = {};
  for (const [name, sec] of Object.entries(def.sections)) {
    sections[name] = {
      chords: sec.chords.map(chordOf),
      lead: sec.lead ? parseMelody(sec.lead) : [],
      lead2: sec.lead2 ? parseMelody(sec.lead2) : [],
      fill: !!sec.fill,
    };
  }
  const drums = {};
  for (const [kind, pats] of Object.entries(def.drums)) {
    drums[kind] = Object.fromEntries(Object.entries(pats).map(([inst, str]) => [inst, parseRhythm(str)]));
  }
  return {
    ...def,
    sections,
    drums,
    bassR: parseRhythm(def.bass),
    compR: def.comp ? parseRhythm(def.comp) : [],
    padR: def.pad ? parseRhythm(def.pad) : [],
  };
}

const COMPILED = Object.fromEntries(Object.entries(SONGS).map(([k, v]) => [k, compileSong(v)]));

// ---- the engine --------------------------------------------------------------------

const ENGINE_BASE_HZ = 30;   // firing rate the engine loop is recorded at (900 rpm, 4 cylinders)
const IDLE_RPM = 950;
const RED_RPM = 6600;
const GEARS = [0, 0.2, 0.42, 0.66, 0.92, 1.22, 1.8]; // speed fractions where the gears change

// ---- the audio engine --------------------------------------------------------------------

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.settings = { musicVolume: 0.6, sfxVolume: 0.8 };
    this.musicName = null;
    this.engine = null;
    this.traffic = null;
    this.lastPlayed = new Map();
    this.tempoMul = 1;
    this.lastVoice = -1;
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this._init(new Ctx());
      if (this.pendingMusic) this.playMusic(this.pendingMusic);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** Builds the mixer on a context. Also used with an OfflineAudioContext when testing. */
  _init(ctx) {
    this.ctx = ctx;
    const c = ctx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    comp.connect(c.destination);
    this.master = c.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.master);

    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Shared reverb (a synthetic hall) and echo for the music.
    this.reverb = c.createConvolver();
    this.reverb.buffer = this._impulse(2.4, 2.6);
    const revOut = c.createGain();
    revOut.gain.value = 0.9;
    this.reverb.connect(revOut);
    revOut.connect(this.musicBus);
    this.delay = c.createDelay(2);
    this.delay.delayTime.value = 0.35;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    const dl = c.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2600;
    this.delay.connect(dl);
    dl.connect(fb);
    fb.connect(this.delay);
    dl.connect(this.musicBus);
    this.apply();
  }

  _impulse(seconds, decay) {
    const c = this.ctx;
    const n = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay;
    }
    return buf;
  }

  /** settings: { musicVolume 0..1, sfxVolume 0..1 } */
  setSettings(s) {
    if (s.musicVolume != null) this.settings.musicVolume = clamp(s.musicVolume, 0, 1);
    if (s.sfxVolume != null) this.settings.sfxVolume = clamp(s.sfxVolume, 0, 1);
    this.apply();
  }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Squared so the slider feels even (half way is about half as loud).
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxVolume ** 2, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.musicVolume ** 2 * 0.6, t, 0.1);
  }

  get now() {
    return this.ctx.currentTime;
  }

  // ---- primitives (times are relative to now) -------------------------------------------------

  tone({ type = 'sine', f, f2 = null, dur = 0.2, vol = 0.2, attack = 0.005, at = 0, bus = this.sfxBus, filter = null, pan = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const fl = c.createBiquadFilter();
      fl.type = filter.type ?? 'lowpass';
      fl.frequency.value = filter.f;
      fl.Q.value = filter.q ?? 1;
      node.connect(fl);
      node = fl;
    }
    node.connect(g);
    this._out(g, bus, pan);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, type = 'bandpass', f = 1000, f2 = null, q = 1, at = 0, attack = 0.005, bus = this.sfxBus, pan = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl);
    fl.connect(g);
    this._out(g, bus, pan);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  _out(node, bus, pan) {
    if (pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node.connect(p);
      p.connect(bus);
    } else {
      node.connect(bus);
    }
  }

  /**
   * A gliding, optionally filtered and wobbling tone, used for the animal voices.
   * pts: [[time, freq], ...] relative to the start.
   */
  glide({ type = 'sine', pts, at = 0, vol = 0.15, attack = 0.02, release = 0.06, vib = 0, vibRate = 6, trem = 0, tremRate = 20, filter = null, filterPts = null, q = 1, pan = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const dur = pts[pts.length - 1][0];
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(pts[0][1], t);
    for (let i = 1; i < pts.length; i++) o.frequency.exponentialRampToValueAtTime(pts[i][1], t + pts[i][0]);
    const extra = [];
    if (vib) {
      const l = c.createOscillator();
      l.frequency.value = vibRate;
      const lg = c.createGain();
      lg.gain.value = vib;
      l.connect(lg);
      lg.connect(o.frequency);
      extra.push(l);
    }
    let node = o;
    if (filter || filterPts) {
      const fl = c.createBiquadFilter();
      fl.type = filter ?? 'bandpass';
      fl.Q.value = q;
      const fp = filterPts ?? [[0, 1200]];
      fl.frequency.setValueAtTime(fp[0][1], t);
      for (let i = 1; i < fp.length; i++) fl.frequency.exponentialRampToValueAtTime(fp[i][1], t + fp[i][0]);
      node.connect(fl);
      node = fl;
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    let out = g;
    if (trem) {
      const tg = c.createGain();
      tg.gain.value = 1 - trem;
      const l = c.createOscillator();
      l.frequency.value = tremRate;
      const lg = c.createGain();
      lg.gain.value = trem;
      l.connect(lg);
      lg.connect(tg.gain);
      g.connect(tg);
      out = tg;
      extra.push(l);
    }
    this._out(out, this.sfxBus, pan);
    o.start(t);
    o.stop(t + dur + 0.05);
    for (const l of extra) {
      l.start(t);
      l.stop(t + dur + 0.05);
    }
  }

  // ---- sound effects ---------------------------------------------------------------------

  play(name, { volume = 1, pan = 0 } = {}) {
    if (!this.ctx || this.settings.sfxVolume <= 0) return;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < 0.03) return;
    this.lastPlayed.set(name, now);
    const v = volume;
    switch (name) {
      case 'menuMove':
        this.tone({ type: 'triangle', f: 880, dur: 0.06, vol: 0.07 * v });
        break;
      case 'menuSelect':
        this.tone({ type: 'triangle', f: 784, dur: 0.08, vol: 0.09 * v });
        this.tone({ type: 'triangle', f: 1175, dur: 0.14, vol: 0.09 * v, at: 0.06 });
        break;
      case 'menuBack':
        this.tone({ type: 'triangle', f: 659, dur: 0.08, vol: 0.08 * v });
        this.tone({ type: 'triangle', f: 440, dur: 0.12, vol: 0.08 * v, at: 0.06 });
        break;
      case 'countdown':
        this.tone({ type: 'square', f: 440, dur: 0.35, vol: 0.1 * v, filter: { f: 2200 } });
        this.tone({ type: 'sine', f: 880, dur: 0.3, vol: 0.06 * v });
        break;
      case 'go':
        this.tone({ type: 'square', f: 880, dur: 0.7, vol: 0.1 * v, filter: { f: 3000 } });
        this.tone({ type: 'triangle', f: 1320, dur: 0.7, vol: 0.08 * v });
        break;
      case 'box':
        [880, 1175, 1480, 1760].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.12, vol: 0.09 * v, at: i * 0.04 }));
        break;
      case 'roulette':
        this.tone({ type: 'square', f: 1400 + Math.random() * 400, dur: 0.03, vol: 0.03 * v, filter: { f: 4000 } });
        break;
      case 'itemReady':
        this.tone({ type: 'triangle', f: 1320, dur: 0.18, vol: 0.1 * v });
        this.tone({ type: 'triangle', f: 1760, dur: 0.25, vol: 0.1 * v, at: 0.07 });
        break;
      case 'throw':
        this.noise({ dur: 0.25, vol: 0.12 * v, f: 2200, f2: 500, q: 2, pan });
        break;
      case 'shoot':
        this.tone({ f: 200, f2: 80, dur: 0.18, vol: 0.3 * v, pan });
        this.noise({ dur: 0.08, vol: 0.1 * v, type: 'lowpass', f: 1200, pan });
        break;
      case 'bounce':
        this.tone({ f: 320, f2: 180, dur: 0.08, vol: 0.18 * v, pan });
        break;
      case 'bee':
        for (let i = 0; i < 6; i++) this.tone({ type: 'sawtooth', f: 210 + i * 4, dur: 0.1, vol: 0.05 * v, at: i * 0.07, filter: { f: 1500 }, pan });
        break;
      case 'beeBlast':
        this.noise({ dur: 0.4, vol: 0.25 * v, type: 'lowpass', f: 1400, f2: 200, pan });
        this.tone({ f: 160, f2: 50, dur: 0.3, vol: 0.25 * v, pan });
        break;
      case 'hit':
        this.tone({ type: 'square', f: 620, f2: 140, dur: 0.45, vol: 0.11 * v, filter: { f: 2000 }, pan });
        this.noise({ dur: 0.3, vol: 0.18 * v, f: 900, q: 0.7, pan });
        break;
      case 'sticky':
        this.noise({ dur: 0.3, vol: 0.2 * v, type: 'lowpass', f: 500 });
        this.tone({ f: 140, f2: 70, dur: 0.3, vol: 0.2 * v });
        break;
      case 'shield':
        [800, 1000, 1200, 1600].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.25, vol: 0.06 * v, at: i * 0.05 }));
        break;
      case 'shieldPop':
        this.noise({ dur: 0.12, vol: 0.2 * v, type: 'highpass', f: 2500, pan });
        this.tone({ f: 900, f2: 280, dur: 0.18, vol: 0.12 * v, pan });
        break;
      case 'orbitBlock':
        this.tone({ type: 'triangle', f: 520, f2: 260, dur: 0.12, vol: 0.18 * v });
        this.noise({ dur: 0.08, vol: 0.14 * v, type: 'highpass', f: 1800 });
        break;
      case 'boost':
        this.noise({ dur: 0.6, vol: 0.14 * v, f: 400, f2: 3000, q: 1.5 });
        this.tone({ type: 'sawtooth', f: 180, f2: 420, dur: 0.5, vol: 0.05 * v, filter: { f: 1800 } });
        break;
      case 'goldchili':
        this.play('boost', { volume: v });
        [1568, 1976, 2349, 3136].forEach((f, i) => this.tone({ type: 'sine', f, dur: 0.25, vol: 0.05 * v, at: 0.05 + i * 0.05 }));
        break;
      case 'miniTurbo':
        this.noise({ dur: 0.35, vol: 0.12 * v, f: 700, f2: 2600, q: 1.5 });
        break;
      case 'driftTier':
        this.tone({ type: 'triangle', f: 900, dur: 0.08, vol: 0.06 * v });
        break;
      case 'wall':
        this.tone({ f: 130, f2: 55, dur: 0.15, vol: 0.3 * v });
        this.noise({ dur: 0.1, vol: 0.1 * v, type: 'lowpass', f: 700 });
        break;
      case 'bump':
        this.tone({ f: 180, f2: 90, dur: 0.1, vol: 0.18 * v, pan });
        break;
      case 'bumper':
        this.tone({ type: 'sine', f: 660, f2: 330, dur: 0.22, vol: 0.2 * v, pan });
        this.tone({ type: 'triangle', f: 1320, f2: 990, dur: 0.15, vol: 0.08 * v, pan });
        break;
      case 'jumpPad':
        this.tone({ type: 'triangle', f: 220, f2: 880, dur: 0.3, vol: 0.16 * v });
        this.tone({ type: 'sine', f: 440, f2: 1320, dur: 0.25, vol: 0.08 * v, at: 0.04 });
        break;
      case 'blockWood':
        this.noise({ dur: 0.18, vol: 0.28 * v, f: 1200, q: 1.2, pan });
        this.tone({ type: 'triangle', f: 210, f2: 120, dur: 0.12, vol: 0.2 * v, pan });
        this.noise({ dur: 0.06, vol: 0.18 * v, f: 2600, q: 2, at: 0.05, pan });
        break;
      case 'blockSnow':
        this.noise({ dur: 0.35, vol: 0.3 * v, type: 'lowpass', f: 1800, f2: 400, pan });
        this.tone({ f: 140, f2: 80, dur: 0.15, vol: 0.12 * v, pan });
        break;
      case 'blockCrystal':
        [2093, 2794, 3520, 4186].forEach((f, i) => this.tone({ type: 'triangle', f: f * (0.98 + Math.random() * 0.04), dur: 0.35, vol: 0.06 * v, at: i * 0.025, pan }));
        this.noise({ dur: 0.15, vol: 0.12 * v, type: 'highpass', f: 4000, pan });
        break;
      case 'jump':
        this.tone({ type: 'triangle', f: 300, f2: 750, dur: 0.18, vol: 0.1 * v });
        break;
      case 'land':
        this.tone({ f: 100, f2: 50, dur: 0.18, vol: 0.28 * v });
        break;
      case 'lap':
        [784, 988, 1175].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.25, vol: 0.1 * v, at: i * 0.08 }));
        break;
      case 'finalLap':
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'square', f, dur: i === 3 ? 0.6 : 0.14, vol: 0.07 * v, at: i * 0.12, filter: { f: 3000 } }));
        break;
      case 'finish':
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone({ type: 'square', f, dur: i === 5 ? 0.9 : 0.16, vol: 0.07 * v, at: i * 0.13, filter: { f: 3000 } }));
        [523, 659, 784].forEach((f) => this.tone({ type: 'triangle', f, dur: 1.2, vol: 0.05 * v, at: 0.65 }));
        break;
      case 'fall':
        this.tone({ type: 'sine', f: 1200, f2: 180, dur: 1.0, vol: 0.12 * v });
        break;
      case 'respawn':
        [660, 880, 1320].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.15, vol: 0.07 * v, at: i * 0.06 }));
        break;
      case 'tornado':
        this.noise({ dur: 1.4, vol: 0.18 * v, f: 300, f2: 900, q: 3, attack: 0.2, pan });
        break;
      case 'roar':
        this.glide({ type: 'sawtooth', pts: [[0, 120], [0.25, 150], [0.9, 70]], vol: 0.2 * v, attack: 0.04, release: 0.4, trem: 0.45, tremRate: 32, filter: 'lowpass', filterPts: [[0, 600], [0.3, 1400], [0.9, 400]], q: 2, pan });
        this.noise({ dur: 0.9, vol: 0.2 * v, type: 'lowpass', f: 900, f2: 250, attack: 0.04, pan });
        this.tone({ f: 70, f2: 40, dur: 0.6, vol: 0.25 * v, pan });
        break;
      case 'comet':
        this.noise({ dur: 1.0, vol: 0.4 * v, f: 300, f2: 4000, q: 0.9, attack: 0.08 });
        this.tone({ type: 'sawtooth', f: 110, f2: 440, dur: 0.9, vol: 0.08 * v, filter: { f: 2000 } });
        [1047, 1319, 1568, 2093].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.3, vol: 0.06 * v, at: 0.2 + i * 0.07 }));
        break;
      case 'cometEnd':
        this.noise({ dur: 0.5, vol: 0.14 * v, f: 3000, f2: 400, q: 1.2 });
        break;
      case 'whoosh':
        this.noise({ dur: 0.35, vol: 0.3 * v, f: 600, f2: 2400, q: 1.2, attack: 0.05, pan });
        break;
      case 'flood':
        for (let i = 0; i < 4; i++) this.noise({ dur: 0.08, vol: 0.15 * v, type: 'lowpass', f: 400, at: i * 0.12 });
        break;
      case 'wrongWay':
        this.tone({ type: 'square', f: 300, dur: 0.15, vol: 0.06 * v, filter: { f: 1500 } });
        this.tone({ type: 'square', f: 240, dur: 0.2, vol: 0.06 * v, at: 0.18, filter: { f: 1500 } });
        break;
      default:
        break;
    }
  }

  // ---- character voices ---------------------------------------------------------------------

  /** Each animal's own sound (played when it overtakes someone). */
  voice(characterId, { volume = 1, pan = 0 } = {}) {
    if (!this.ctx || this.settings.sfxVolume <= 0) return;
    const now = this.ctx.currentTime;
    if (now - this.lastVoice < 0.45) return;
    this.lastVoice = now;
    const v = volume;
    const o = { pan };
    switch (characterId) {
      case 'krokofant': // elephant trumpet, then a crocodile snap
        this.glide({ ...o, type: 'sawtooth', pts: [[0, 330], [0.12, 540], [0.45, 490], [0.6, 380]], vol: 0.13 * v, attack: 0.04, vib: 18, vibRate: 7, filter: 'bandpass', filterPts: [[0, 900], [0.6, 1100]], q: 2.5 });
        this.glide({ ...o, type: 'sawtooth', pts: [[0, 660], [0.12, 1080], [0.45, 980], [0.6, 760]], vol: 0.04 * v, attack: 0.05, vib: 30, vibRate: 7, filter: 'bandpass', filterPts: [[0, 1800]], q: 3 });
        this.noise({ dur: 0.05, vol: 0.22 * v, type: 'highpass', f: 2500, at: 0.64, pan });
        this.tone({ type: 'square', f: 180, f2: 80, dur: 0.07, vol: 0.12 * v, at: 0.64, filter: { f: 1200 }, pan });
        break;
      case 'bjornfjaril': // a friendly growl, then a butterfly sparkle
        this.glide({ ...o, type: 'sawtooth', pts: [[0, 100], [0.18, 115], [0.42, 72]], vol: 0.2 * v, attack: 0.03, trem: 0.5, tremRate: 28, filter: 'lowpass', filterPts: [[0, 500], [0.15, 900], [0.42, 400]], q: 1.5 });
        [2093, 2637, 3136, 4186].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.2, vol: 0.05 * v, at: 0.42 + i * 0.06, pan }));
        break;
      case 'lamaval': // whale song and a llama "pfft"
        this.glide({ ...o, type: 'sine', pts: [[0, 300], [0.25, 560], [0.6, 430], [0.8, 260]], vol: 0.12 * v, attack: 0.06, release: 0.15, vib: 8, vibRate: 4 });
        this.glide({ ...o, type: 'sine', pts: [[0, 450], [0.25, 840], [0.6, 645], [0.8, 390]], vol: 0.05 * v, attack: 0.08, release: 0.15 });
        this.noise({ dur: 0.14, vol: 0.13 * v, f: 3000, q: 0.8, at: 0.82, pan });
        break;
      case 'pingvinhaj': // two penguin squawks and a shark chomp
        for (const at of [0, 0.17]) {
          this.glide({ ...o, at, type: 'square', pts: [[0, 600], [0.05, 820], [0.14, 540]], vol: 0.09 * v, attack: 0.01, vib: 70, vibRate: 34, filter: 'bandpass', filterPts: [[0, 1500]], q: 3 });
        }
        this.tone({ f: 170, f2: 55, dur: 0.12, vol: 0.28 * v, at: 0.38, pan });
        this.noise({ dur: 0.06, vol: 0.2 * v, type: 'lowpass', f: 1100, at: 0.38, pan });
        break;
      case 'kamelont': // a camel grumble and a chameleon tongue
        this.glide({ ...o, type: 'sawtooth', pts: [[0, 150], [0.3, 122], [0.46, 104]], vol: 0.22 * v, attack: 0.05, filter: 'bandpass', filterPts: [[0, 450], [0.25, 1000], [0.46, 600]], q: 4 });
        this.glide({ ...o, at: 0.5, type: 'sine', pts: [[0, 280], [0.08, 2600]], vol: 0.12 * v, attack: 0.005, release: 0.02 });
        this.tone({ f: 900, f2: 300, dur: 0.07, vol: 0.12 * v, at: 0.62, pan });
        break;
      case 'ugglekatt': // "hoo-hoo", then a meow
        for (const at of [0, 0.22]) this.glide({ ...o, at, type: 'sine', pts: [[0, 450], [0.18, 400]], vol: 0.15 * v, attack: 0.04, release: 0.08 });
        this.glide({ ...o, at: 0.46, type: 'sawtooth', pts: [[0, 520], [0.12, 790], [0.38, 560]], vol: 0.13 * v, attack: 0.03, release: 0.1, filter: 'bandpass', filterPts: [[0, 700], [0.14, 1700], [0.38, 800]], q: 5 });
        break;
      case 'papegojapa': // monkey "ooh-ooh-aah" and a parrot whistle
        for (const at of [0, 0.13]) this.glide({ ...o, at, type: 'triangle', pts: [[0, 380], [0.11, 640]], vol: 0.22 * v, attack: 0.02, filter: 'bandpass', filterPts: [[0, 1200]], q: 1.2 });
        this.glide({ ...o, at: 0.27, type: 'triangle', pts: [[0, 520], [0.26, 1000]], vol: 0.22 * v, attack: 0.02, filter: 'bandpass', filterPts: [[0, 1100], [0.26, 1800]], q: 1.5 });
        for (const at of [0.6, 0.74]) this.glide({ ...o, at, type: 'sine', pts: [[0, 1800], [0.06, 2700], [0.12, 2100]], vol: 0.11 * v, attack: 0.01 });
        break;
      case 'kanoshorning': // two bunny squeaks and a rhino snort
        for (const at of [0, 0.1]) this.glide({ ...o, at, type: 'sine', pts: [[0, 1400], [0.06, 1950]], vol: 0.14 * v, attack: 0.005, release: 0.02 });
        this.noise({ dur: 0.35, vol: 0.3 * v, type: 'lowpass', f: 480, q: 1.2, at: 0.25, attack: 0.02, pan });
        this.glide({ ...o, at: 0.25, type: 'sawtooth', pts: [[0, 95], [0.3, 70]], vol: 0.1 * v, trem: 0.6, tremRate: 18, filter: 'lowpass', filterPts: [[0, 400]] });
        break;
      default:
        this.play('whoosh', { volume: v, pan });
        break;
    }
  }

  // ---- engine ---------------------------------------------------------------------------------

  /** One loop of a four-cylinder engine at idle: uneven pressure pulses, low-passed. */
  _engineBuffer() {
    if (this.engineBuf) return this.engineBuf;
    const c = this.ctx;
    const sr = c.sampleRate;
    const firings = 24;
    const len = Math.round((sr * firings) / ENGINE_BASE_HZ);
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const period = len / firings;
    const f0 = ENGINE_BASE_HZ;
    for (let i = 0; i < firings; i++) {
      const amp = (i % 2 ? 0.8 : 1) * (0.8 + rnd() * 0.35);
      const start = Math.round(i * period + (rnd() - 0.5) * period * 0.05);
      const tone = 2.1 + rnd() * 0.25;
      const n = Math.round(period * 1.8);
      for (let j = 0; j < n; j++) {
        const t = j / sr;
        const attack = Math.min(1, j / (sr * 0.002));
        const thump = Math.sin(2 * Math.PI * f0 * tone * t) * Math.exp(-t * f0 * 5);
        const body = Math.sin(2 * Math.PI * f0 * 0.98 * t) * Math.exp(-t * f0 * 2.4) * 0.7;
        const rasp = (rnd() * 2 - 1) * Math.exp(-t * f0 * 9) * 0.45;
        d[(start + j) % len] += amp * attack * (thump + body + rasp);
      }
    }
    // Smooth off the top end so the loop can be sped up 7x without aliasing.
    let y = 0;
    const a = 1 - Math.exp((-2 * Math.PI * 2400) / sr);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < len; i++) {
        y += a * (d[i] - y);
        d[i] = y;
      }
    }
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] *= 0.9 / peak;
    this.engineBuf = buf;
    return buf;
  }

  _driveCurve(k) {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    return curve;
  }

  /** A complete engine voice: pulse loop -> drive -> low-pass -> body EQ, plus a sub rumble and a whine. */
  _makeEngine(gainScale) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this._engineBuffer();
    src.loop = true;
    const drive = c.createWaveShaper();
    drive.curve = this._driveCurve(2.4);
    drive.oversample = '2x';
    const pre = c.createGain();
    pre.gain.value = 1;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    lp.Q.value = 0.8;
    const body = c.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 130;
    body.Q.value = 1;
    body.gain.value = 6;
    const out = c.createGain();
    out.gain.value = 0;
    const pan = c.createStereoPanner();
    src.connect(pre);
    pre.connect(drive);
    drive.connect(lp);
    lp.connect(body);
    body.connect(out);
    out.connect(pan);
    pan.connect(this.sfxBus);
    const sub = c.createOscillator();
    sub.type = 'triangle';
    const subG = c.createGain();
    subG.gain.value = 0;
    sub.connect(subG);
    subG.connect(lp);
    const whine = c.createOscillator();
    whine.type = 'sawtooth';
    const whBp = c.createBiquadFilter();
    whBp.type = 'bandpass';
    whBp.frequency.value = 1800;
    whBp.Q.value = 3;
    const whG = c.createGain();
    whG.gain.value = 0;
    whine.connect(whBp);
    whBp.connect(whG);
    whG.connect(out);
    src.start();
    sub.start();
    whine.start();
    return { src, pre, lp, out, pan, sub, subG, whine, whG, gainScale, rpm: IDLE_RPM, gear: 0, shift: 0, lastThrottle: 0 };
  }

  startEngine() {
    if (!this.ctx || this.engine) return;
    this.engine = this._makeEngine(1);
    this.traffic = this._makeEngine(0.55);
  }

  /** Engine speed from road speed, through five gears, so it revs up and shifts like a car. */
  _rpmFor(speedFrac, throttle, airborne) {
    if (speedFrac < 0.04) return { rpm: IDLE_RPM + Math.max(0, throttle) * 3800, gear: 0 };
    let g = 0;
    while (g < GEARS.length - 2 && speedFrac > GEARS[g + 1]) g++;
    const lo = GEARS[g];
    const hi = GEARS[g + 1];
    const within = clamp((speedFrac - lo) / (hi - lo), 0, 1);
    const bottom = g === 0 ? IDLE_RPM + 600 : 2600;
    let rpm = bottom + within * (RED_RPM - 400 - bottom);
    if (airborne && throttle > 0) rpm += 900;
    return { rpm: Math.min(RED_RPM, rpm), gear: g };
  }

  _driveEngine(e, { speed = 0, top = 35, throttle = 0, boost = false, comet = false, airborne = false, active = true, gain = 1 }, dt) {
    const t = this.ctx.currentTime;
    const sf = clamp(Math.abs(speed) / top, 0, 1.75);
    const { rpm: target, gear } = this._rpmFor(sf, throttle, airborne);
    if (gear > e.gear && throttle > 0) e.shift = 0.09;
    e.gear = gear;
    e.shift = Math.max(0, e.shift - dt);
    const rate = target > e.rpm ? 14 : 7;
    e.rpm += (target - e.rpm) * (1 - Math.exp(-rate * dt));
    const thr = Math.max(0, throttle);
    const firing = ((e.rpm / 60) * 2) * (boost ? 1.04 : 1) * (comet ? 1.1 : 1);
    e.src.playbackRate.setTargetAtTime(firing / ENGINE_BASE_HZ, t, 0.03);
    e.sub.frequency.setTargetAtTime(firing / 2, t, 0.03);
    e.whine.frequency.setTargetAtTime(firing * 6, t, 0.05);
    const rf = (e.rpm - IDLE_RPM) / (RED_RPM - IDLE_RPM);
    e.lp.frequency.setTargetAtTime(320 + rf * 1700 + thr * 900 + (boost ? 700 : 0) + (comet ? 1500 : 0), t, 0.05);
    e.pre.gain.setTargetAtTime(0.7 + thr * 0.6, t, 0.05);
    let level = active ? (0.05 + thr * 0.05 + rf * 0.035 + (boost ? 0.02 : 0)) * e.gainScale * gain : 0;
    if (e.shift > 0) level *= 0.45;
    e.out.gain.setTargetAtTime(level, t, e.shift > 0 ? 0.015 : 0.05);
    e.subG.gain.setTargetAtTime(active ? 0.25 + thr * 0.2 : 0, t, 0.06);
    e.whG.gain.setTargetAtTime(active ? (boost ? 0.05 : 0) + (comet ? 0.12 : 0) + rf * thr * 0.015 : 0, t, 0.08);
    // Lifting off at high revs makes the exhaust pop and crackle.
    if (e === this.engine && active && e.lastThrottle > 0.5 && thr < 0.2 && e.rpm > 3600) this._crackle();
    e.lastThrottle = thr;
  }

  _crackle() {
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const at = 0.05 + Math.random() * 0.55;
      this.noise({ dur: 0.03 + Math.random() * 0.03, vol: 0.06 + Math.random() * 0.08, type: 'bandpass', f: 600 + Math.random() * 900, q: 1.5, at });
    }
  }

  /** Called every frame with the player's kart. */
  updateEngine(state, dt = 1 / 60) {
    if (!this.engine) return;
    this._driveEngine(this.engine, state, dt);
  }

  /** The nearest opponent's engine: louder the closer it is, panned to its side. */
  updateTraffic(near, dt = 1 / 60) {
    if (!this.traffic) return;
    if (!near) {
      this._driveEngine(this.traffic, { active: false }, dt);
      return;
    }
    const gain = clamp(1 - near.dist / 28, 0, 1) ** 1.5;
    this.traffic.pan.pan.setTargetAtTime(clamp(near.pan, -0.9, 0.9), this.ctx.currentTime, 0.1);
    this._driveEngine(this.traffic, { ...near, active: gain > 0.01, gain }, dt);
  }

  stopEngine() {
    for (const e of [this.engine, this.traffic]) {
      if (!e) continue;
      e.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      setTimeout(() => {
        e.src.stop();
        e.sub.stop();
        e.whine.stop();
        e.pan.disconnect();
      }, 400);
    }
    this.engine = null;
    this.traffic = null;
  }

  // ---- music --------------------------------------------------------------------------------

  playMusic(name) {
    if (!this.ctx) {
      this.pendingMusic = name;
      return;
    }
    if (this.musicName === name && this.musicTimer) return;
    this.stopMusic();
    const song = COMPILED[name];
    if (!song) return;
    this.musicName = name;
    this.song = song;
    this.tempoMul = 1;
    this.secIdx = 0;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.12;
    this._buildMix(song);
    // Echo on the dotted eighth.
    this.delay.delayTime.setValueAtTime((60 / song.bpm) * 0.75, this.ctx.currentTime);
    this.musicTimer = setInterval(() => this._tick(), 25);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicName = null;
    if (this.mixNodes) {
      const nodes = this.mixNodes;
      const t = this.ctx.currentTime;
      for (const g of Object.values(this.mix)) g.gain.setTargetAtTime(0, t, 0.15);
      setTimeout(() => nodes.forEach((n) => n.disconnect()), 1500);
      this.mixNodes = null;
    }
  }

  /** Music speeds up a little on the final lap. */
  setMusicTempo(mul) {
    this.tempoMul = mul;
  }

  _buildMix(song) {
    const c = this.ctx;
    this.mix = {};
    this.mixNodes = [];
    for (const [name, cfg] of Object.entries(song.mix)) {
      const g = c.createGain();
      g.gain.value = cfg.vol;
      let out = g;
      if (cfg.pan) {
        const p = c.createStereoPanner();
        p.pan.value = cfg.pan;
        g.connect(p);
        out = p;
        this.mixNodes.push(p);
      }
      out.connect(this.musicBus);
      for (const [key, dest] of [['rev', this.reverb], ['del', this.delay]]) {
        if (!cfg[key]) continue;
        const s = c.createGain();
        s.gain.value = cfg[key];
        out.connect(s);
        s.connect(dest);
        this.mixNodes.push(s);
      }
      this.mix[name] = g;
      this.mixNodes.push(g);
    }
  }

  _tick() {
    const song = this.song;
    if (!song || !this.ctx) return;
    const now = this.ctx.currentTime;
    // After the tab has been in the background, skip ahead instead of catching up.
    if (this.nextTime < now - 0.1) this.nextTime = now + 0.05;
    const ahead = now + 0.2;
    while (this.nextTime < ahead) {
      const stepDur = 60 / (song.bpm * this.tempoMul) / 4;
      const swing = this.step % 2 === 1 ? song.swing * stepDur : 0;
      this._playStep(song, this.nextTime + swing, stepDur);
      this.nextTime += stepDur;
      this.step += 1;
      if (this.step >= 64) {
        this.step = 0;
        this.secIdx = (this.secIdx + 1) % song.order.length;
      }
    }
  }

  _playStep(song, t, sd) {
    const sec = song.sections[song.order[this.secIdx]];
    const bar = Math.floor(this.step / 16);
    const s = this.step % 16;
    const ch = sec.chords[bar];
    const lastBar = bar === 3;
    // Drums.
    const pat = sec.fill && lastBar && song.drums.fill ? song.drums.fill : song.drums.main;
    for (const [inst, hits] of Object.entries(pat)) {
      for (const h of hits) if (h.step === s) this._drum(inst, h.ch, t);
    }
    // Bass.
    for (const h of song.bassR) {
      if (h.step !== s) continue;
      const off = { R: 0, 3: ch.iv[1], 5: 7, 7: ch.iv[3] ?? 10, 8: 12 }[h.ch] ?? 0;
      this._inst(song.voices.bass, 'bass', mtof(36 + ch.root + off), t, h.len * sd);
    }
    // Chords: hits or arpeggios.
    const chordNotes = ch.iv.map((i) => 60 + ch.root + i).map((n) => (n > 70 ? n - 12 : n));
    for (const h of song.compR) {
      if (h.step !== s) continue;
      if (/\d/.test(h.ch)) {
        const idx = Number(h.ch);
        const n = chordNotes[idx % chordNotes.length] + 12 * Math.floor(idx / chordNotes.length) + 12;
        this._inst(song.voices.comp, 'comp', mtof(n), t, sd * 1.5);
      } else {
        for (const n of chordNotes) this._inst(song.voices.comp, 'comp', mtof(n), t, h.len * sd, 0.55);
      }
    }
    for (const h of song.padR) {
      if (h.step !== s) continue;
      for (const n of chordNotes) this._inst(song.voices.pad, 'pad', mtof(n), t, h.len * sd, 0.5);
    }
    // Melodies.
    for (const [line, mixName] of [['lead', 'lead'], ['lead2', 'lead2']]) {
      for (const nt of sec[line]) {
        if (nt.step === this.step) this._inst(song.voices[mixName] ?? song.voices.lead, song.mix[mixName] ? mixName : 'lead', mtof(nt.note), t, nt.len * sd);
      }
    }
  }

  // ---- instruments --------------------------------------------------------------------------

  /**
   * A synth note into a mix channel. env: attack, decay, sustain (0..1), release.
   * opts: detune (cents list), filter ({ type, f, q, env: [from, to, time] }), vib, glideFrom.
   */
  _note(dest, f, t, dur, vol, { type = 'sine', a = 0.005, d = 0.1, s = 0.7, r = 0.08, detune = [0], filter = null, vib = 0, glideFrom = null } = {}) {
    const c = this.ctx;
    const g = c.createGain();
    // Short "gates" with a near-zero sustain give plucked/struck sounds: the release
    // then works as the decay.
    const end = t + Math.max(dur, a + 0.002);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setTargetAtTime(vol * s, t + a, d / 3);
    g.gain.setTargetAtTime(0.0001, end, r / 3);
    let input = g;
    if (filter) {
      const fl = c.createBiquadFilter();
      fl.type = filter.type ?? 'lowpass';
      fl.Q.value = filter.q ?? 0.8;
      if (filter.env) {
        fl.frequency.setValueAtTime(filter.env[0], t);
        fl.frequency.exponentialRampToValueAtTime(filter.env[1], t + filter.env[2]);
      } else {
        fl.frequency.value = filter.f;
      }
      fl.connect(g);
      input = fl;
    }
    g.connect(dest);
    const stopAt = end + r * 2 + 0.05;
    for (const cents of detune) {
      const o = c.createOscillator();
      o.type = type;
      if (glideFrom) {
        o.frequency.setValueAtTime(f * glideFrom, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
      } else {
        o.frequency.value = f;
      }
      o.detune.value = cents;
      if (vib) {
        const l = c.createOscillator();
        l.frequency.value = 5.5;
        const lg = c.createGain();
        lg.gain.setValueAtTime(0, t);
        lg.gain.linearRampToValueAtTime(f * vib, t + Math.min(0.25, dur));
        l.connect(lg);
        lg.connect(o.frequency);
        l.start(t);
        l.stop(stopAt);
      }
      o.connect(input);
      o.start(t);
      o.stop(stopAt);
    }
  }

  _inst(voice, mixName, f, t, dur, level = 1) {
    const dest = this.mix?.[mixName];
    if (!dest) return;
    const v = level;
    switch (voice) {
      case 'chip':
        this._note(dest, f, t, dur * 0.9, 0.2 * v, { type: 'square', d: 0.12, s: 0.55, r: 0.06, vib: 0.006, filter: { f: 4200 } });
        break;
      case 'marimba':
        this._note(dest, f, t, 0.02, 0.42 * v, { a: 0.002, d: 0.4, s: 0.0001, r: 0.35 });
        this._note(dest, f * 4, t, 0.01, 0.08 * v, { a: 0.001, d: 0.05, s: 0.0001, r: 0.05 });
        this._note(dest, f * 10, t, 0.005, 0.025 * v, { a: 0.001, d: 0.015, s: 0.0001, r: 0.015 });
        break;
      case 'steel':
        this._note(dest, f, t, 0.03, 0.18 * v, { a: 0.003, d: 0.5, s: 0.0001, r: 0.4, glideFrom: 1.02 });
        this._note(dest, f * 2.003, t, 0.02, 0.07 * v, { a: 0.003, d: 0.3, s: 0.0001, r: 0.25 });
        this._note(dest, f * 3.01, t, 0.01, 0.03 * v, { a: 0.003, d: 0.15, s: 0.0001, r: 0.1 });
        break;
      case 'flute':
        this._note(dest, f, t, dur * 0.95, 0.22 * v, { type: 'triangle', a: 0.05, d: 0.2, s: 0.8, r: 0.12, vib: 0.007, filter: { f: 3200 } });
        this._note(dest, f * 2, t, 0.04, 0.03 * v, { type: 'sine', a: 0.02, d: 0.05, s: 0.0001, r: 0.05 });
        break;
      case 'celesta':
        this._note(dest, f, t, 0.02, 0.24 * v, { a: 0.002, d: 0.9, s: 0.0001, r: 0.8 });
        this._note(dest, f * 4, t, 0.01, 0.05 * v, { a: 0.002, d: 0.2, s: 0.0001, r: 0.2 });
        break;
      case 'bell':
        this._note(dest, f, t, 0.03, 0.2 * v, { type: 'triangle', a: 0.002, d: 1.4, s: 0.0001, r: 1.2 });
        this._note(dest, f * 2.76, t, 0.02, 0.06 * v, { a: 0.002, d: 0.5, s: 0.0001, r: 0.4 });
        this._note(dest, f * 5.4, t, 0.01, 0.025 * v, { a: 0.002, d: 0.25, s: 0.0001, r: 0.2 });
        break;
      case 'saw':
        this._note(dest, f, t, dur * 0.92, 0.16 * v, { type: 'sawtooth', a: 0.01, d: 0.18, s: 0.7, r: 0.14, detune: [-8, 8], vib: 0.005, filter: { env: [900, 3800, 0.05], q: 1.5 } });
        break;
      case 'pluck':
        this._note(dest, f, t, 0.02, 0.2 * v, { type: 'sawtooth', a: 0.003, d: 0.25, s: 0.0001, r: 0.2, filter: { env: [3200, 420, 0.25], q: 1 } });
        break;
      case 'pad':
        this._note(dest, f, t, dur, 0.06 * v, { type: 'sawtooth', a: 0.45, d: 0.5, s: 0.85, r: 0.7, detune: [-11, 0, 11], filter: { f: 1100, q: 0.5 } });
        break;
      case 'epiano':
        this._note(dest, f, t, dur * 0.9, 0.2 * v, { a: 0.004, d: 0.8, s: 0.35, r: 0.3 });
        this._note(dest, f * 2, t, 0.02, 0.06 * v, { a: 0.003, d: 0.5, s: 0.0001, r: 0.3 });
        this._note(dest, f * 7, t, 0.005, 0.015 * v, { a: 0.001, d: 0.06, s: 0.0001, r: 0.05 });
        break;
      case 'brass':
        this._note(dest, f, t, dur * 0.92, 0.16 * v, { type: 'sawtooth', a: 0.03, d: 0.2, s: 0.8, r: 0.12, detune: [-5, 6], glideFrom: 0.97, vib: 0.004, filter: { env: [500, 2600, 0.07], q: 1.2 } });
        break;
      case 'round':
        this._note(dest, f, t, dur * 0.9, 0.35 * v, { type: 'triangle', a: 0.005, d: 0.2, s: 0.6, r: 0.08, filter: { f: 900 } });
        this._note(dest, f / 2, t, dur * 0.9, 0.2 * v, { type: 'sine', a: 0.005, d: 0.2, s: 0.6, r: 0.08 });
        break;
      case 'sub':
        this._note(dest, f, t, dur * 0.95, 0.4 * v, { type: 'sine', a: 0.03, d: 0.3, s: 0.8, r: 0.3 });
        this._note(dest, f * 2, t, dur * 0.95, 0.05 * v, { type: 'triangle', a: 0.03, d: 0.3, s: 0.6, r: 0.3 });
        break;
      case 'acid':
        this._note(dest, f, t, dur * 0.85, 0.24 * v, { type: 'sawtooth', a: 0.003, d: 0.12, s: 0.5, r: 0.05, filter: { env: [2400, 280, 0.16], q: 7 } });
        this._note(dest, f / 2, t, dur * 0.85, 0.16 * v, { type: 'sine', a: 0.003, d: 0.12, s: 0.6, r: 0.05 });
        break;
      default:
        this._note(dest, f, t, dur, 0.15 * v);
        break;
    }
  }

  /** Noise burst into a mix channel. */
  _hit(dest, t, dur, vol, type, f, q = 1, attack = 0.002) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl);
    fl.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  _thump(dest, t, f0, f1, dur, vol, type = 'sine') {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _drum(inst, ch, t) {
    const d = this.mix.drums;
    const h = this.mix.hats ?? d;
    switch (inst) {
      case 'kick':
        this._thump(d, t, 160, 42, 0.32, 0.9);
        this._hit(d, t, 0.012, 0.15, 'highpass', 3000);
        break;
      case 'snare':
        this._hit(d, t, 0.17, 0.42, 'bandpass', 1800, 0.7);
        this._thump(d, t, 210, 160, 0.09, 0.3, 'triangle');
        break;
      case 'clap':
        for (const dt of [0, 0.011, 0.022]) this._hit(d, t + dt, 0.025, 0.35, 'bandpass', 1500, 1.4);
        this._hit(d, t + 0.03, 0.16, 0.3, 'bandpass', 1400, 1.1);
        break;
      case 'rim':
        this._thump(d, t, 820, 760, 0.035, 0.3, 'triangle');
        this._hit(d, t, 0.02, 0.18, 'highpass', 2200);
        break;
      case 'hat':
        this._hit(h, t, 0.045, 0.2, 'highpass', 7500);
        break;
      case 'open':
        this._hit(h, t, 0.22, 0.16, 'highpass', 7000);
        break;
      case 'shaker':
        this._hit(h, t, 0.06, 0.1, 'bandpass', 5500, 1.5, 0.012);
        break;
      case 'bells':
        for (const dt of [0, 0.022, 0.045]) this._hit(h, t + dt, 0.08, 0.14, 'bandpass', 8200, 4);
        this._thump(h, t, 5200, 5100, 0.12, 0.03);
        this._thump(h, t + 0.02, 6900, 6800, 0.1, 0.025);
        break;
      case 'conga':
        if (ch === 'l') this._thump(d, t, 230, 180, 0.26, 0.5);
        else this._thump(d, t, 350, 280, 0.2, 0.42);
        this._hit(d, t, 0.03, 0.12, 'bandpass', 2200, 1.2);
        break;
      case 'clave':
        this._thump(d, t, 2300, 2250, 0.05, 0.18);
        this._thump(d, t, 1150, 1100, 0.04, 0.1, 'triangle');
        break;
      case 'zap':
        this._thump(d, t, 1800, 150, 0.2, 0.12, 'square');
        break;
      case 'crash':
        this._hit(h, t, 1.5, 0.16, 'highpass', 4500, 0.7);
        break;
      default:
        break;
    }
  }
}

export const SONG_NAMES = Object.keys(SONGS);
