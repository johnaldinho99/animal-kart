// Synthesised sound effects, engine sound and music (WebAudio). No sound files.

const midi = (m) => 440 * 2 ** ((m - 69) / 12);

// Four-bar loops. `chords` are MIDI roots per bar, `lead` is one entry per 8th note
// (32 per loop, null = rest), drums are 16 steps per bar.
const SONGS = {
  menu: {
    bpm: 112,
    chords: [[55, 59, 62], [52, 55, 59], [48, 52, 55], [50, 54, 57]],
    lead: [67, null, 71, 74, 72, null, 71, 69, 67, null, 64, 67, 71, null, 69, null,
      64, null, 67, 72, 71, null, 69, 67, 66, null, 69, 74, 72, 71, 69, null],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    leadVoice: 'pluck',
  },
  jungle: {
    bpm: 118,
    chords: [[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]],
    lead: [72, 76, 79, null, 76, 74, 72, null, 69, 72, 76, null, 74, null, 72, 69,
      67, 69, 72, null, 74, 76, 74, null, 71, 74, 79, null, 77, 76, 74, null],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bongo: [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    leadVoice: 'marimba',
  },
  arctic: {
    bpm: 100,
    chords: [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]],
    lead: [81, 76, 72, 76, 81, 84, 83, 79, 77, 72, 69, 72, 77, 81, 79, 76,
      76, 72, 67, 72, 76, 79, 77, 74, 74, 71, 67, 71, 74, 79, 76, 74],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    pad: true,
    leadVoice: 'bell',
  },
  space: {
    bpm: 132,
    chords: [[40, 43, 47], [36, 40, 43], [38, 42, 45], [35, 38, 42]],
    lead: [64, 67, 71, 76, 71, 67, 64, 67, 60, 64, 67, 72, 67, 64, 60, 64,
      62, 66, 69, 74, 69, 66, 62, 66, 59, 62, 66, 71, 66, 62, 59, 62],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    leadVoice: 'arp',
    pad: true,
  },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.settings = { sfx: true, music: true, volume: 0.8 };
    this.musicName = null;
    this.engine = null;
    this.lastPlayed = new Map();
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      if (this.pendingMusic) this.playMusic(this.pendingMusic);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setSettings(s) {
    Object.assign(this.settings, s);
    this.apply();
  }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.volume, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx ? 1 : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.music ? 0.33 : 0, t, 0.1);
  }

  // ---- primitives ---------------------------------------------------------------

  tone({ type = 'sine', f, f2 = null, dur = 0.2, vol = 0.2, attack = 0.005, at = 0, bus = this.sfxBus, filter = null }) {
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
    g.connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, type = 'bandpass', f = 1000, f2 = null, q = 1, at = 0, attack = 0.005, bus = this.sfxBus }) {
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
    g.connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ---- sound effects -------------------------------------------------------------

  play(name, { volume = 1 } = {}) {
    if (!this.ctx || !this.settings.sfx) return;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < 0.03) return;
    this.lastPlayed.set(name, now);
    const v = volume;
    switch (name) {
      case 'menuMove':
        this.tone({ type: 'square', f: 660, dur: 0.05, vol: 0.06 * v, filter: { f: 2500 } });
        break;
      case 'menuSelect':
        this.tone({ type: 'square', f: 660, dur: 0.07, vol: 0.08 * v, filter: { f: 3000 } });
        this.tone({ type: 'square', f: 990, dur: 0.12, vol: 0.08 * v, at: 0.06, filter: { f: 3000 } });
        break;
      case 'menuBack':
        this.tone({ type: 'square', f: 520, dur: 0.07, vol: 0.07 * v, filter: { f: 2500 } });
        this.tone({ type: 'square', f: 390, dur: 0.1, vol: 0.07 * v, at: 0.06, filter: { f: 2500 } });
        break;
      case 'countdown':
        this.tone({ type: 'square', f: 440, dur: 0.35, vol: 0.12 * v, filter: { f: 2200 } });
        break;
      case 'go':
        this.tone({ type: 'square', f: 880, dur: 0.7, vol: 0.12 * v, filter: { f: 3000 } });
        this.tone({ type: 'triangle', f: 1320, dur: 0.7, vol: 0.08 * v });
        break;
      case 'box':
        [880, 1175, 1480, 1760].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.12, vol: 0.09 * v, at: i * 0.04 }));
        break;
      case 'roulette':
        this.tone({ type: 'square', f: 1400 + Math.random() * 400, dur: 0.03, vol: 0.035 * v, filter: { f: 4000 } });
        break;
      case 'itemReady':
        this.tone({ type: 'triangle', f: 1320, dur: 0.18, vol: 0.1 * v });
        this.tone({ type: 'triangle', f: 1760, dur: 0.25, vol: 0.1 * v, at: 0.07 });
        break;
      case 'throw':
        this.noise({ dur: 0.25, vol: 0.12 * v, f: 2200, f2: 500, q: 2 });
        break;
      case 'shoot':
        this.tone({ f: 200, f2: 80, dur: 0.18, vol: 0.3 * v });
        this.noise({ dur: 0.08, vol: 0.1 * v, type: 'lowpass', f: 1200 });
        break;
      case 'bounce':
        this.tone({ f: 320, f2: 180, dur: 0.08, vol: 0.18 * v });
        break;
      case 'bee':
        for (let i = 0; i < 6; i++) this.tone({ type: 'sawtooth', f: 210 + i * 4, dur: 0.1, vol: 0.05 * v, at: i * 0.07, filter: { f: 1500 } });
        break;
      case 'hit':
        this.tone({ type: 'square', f: 620, f2: 140, dur: 0.45, vol: 0.12 * v, filter: { f: 2000 } });
        this.noise({ dur: 0.3, vol: 0.18 * v, f: 900, q: 0.7 });
        break;
      case 'sticky':
        this.noise({ dur: 0.3, vol: 0.2 * v, type: 'lowpass', f: 500 });
        this.tone({ f: 140, f2: 70, dur: 0.3, vol: 0.2 * v });
        break;
      case 'shield':
        [800, 1000, 1200, 1600].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.25, vol: 0.06 * v, at: i * 0.05 }));
        break;
      case 'shieldPop':
        this.noise({ dur: 0.12, vol: 0.2 * v, type: 'highpass', f: 2500 });
        this.tone({ f: 900, f2: 280, dur: 0.18, vol: 0.12 * v });
        break;
      case 'boost':
        this.noise({ dur: 0.6, vol: 0.16 * v, f: 400, f2: 3000, q: 1.5 });
        this.tone({ type: 'sawtooth', f: 180, f2: 420, dur: 0.5, vol: 0.06 * v, filter: { f: 1800 } });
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
        this.tone({ f: 180, f2: 90, dur: 0.1, vol: 0.18 * v });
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
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone({ type: 'square', f, dur: i === 5 ? 0.9 : 0.16, vol: 0.08 * v, at: i * 0.13, filter: { f: 3000 } }));
        [523, 659, 784].forEach((f) => this.tone({ type: 'triangle', f, dur: 1.2, vol: 0.05 * v, at: 0.65 }));
        break;
      case 'fall':
        this.tone({ type: 'sine', f: 1200, f2: 180, dur: 1.0, vol: 0.12 * v });
        break;
      case 'respawn':
        [660, 880, 1320].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.15, vol: 0.07 * v, at: i * 0.06 }));
        break;
      case 'tornado':
        this.noise({ dur: 1.4, vol: 0.18 * v, f: 300, f2: 900, q: 3, attack: 0.2 });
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

  // ---- engine ---------------------------------------------------------------------

  startEngine() {
    if (!this.ctx || this.engine) return;
    const c = this.ctx;
    const o1 = c.createOscillator();
    o1.type = 'sawtooth';
    const o2 = c.createOscillator();
    o2.type = 'square';
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 500;
    fl.Q.value = 2;
    const g = c.createGain();
    g.gain.value = 0;
    o1.connect(fl);
    o2.connect(fl);
    fl.connect(g);
    g.connect(this.sfxBus);
    o1.start();
    o2.start();
    this.engine = { o1, o2, fl, g };
  }

  updateEngine({ speed = 0, top = 35, throttle = 0, boost = false, active = true }) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const r = Math.min(1.5, Math.abs(speed) / top);
    const f = 48 + r * 95 + (boost ? 28 : 0) + Math.max(0, throttle) * 10;
    this.engine.o1.frequency.setTargetAtTime(f, t, 0.08);
    this.engine.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    this.engine.fl.frequency.setTargetAtTime(350 + r * 1500 + Math.max(0, throttle) * 300, t, 0.1);
    this.engine.g.gain.setTargetAtTime(active ? 0.035 + Math.max(0, throttle) * 0.02 + r * 0.02 : 0, t, 0.08);
  }

  stopEngine() {
    if (!this.engine) return;
    const e = this.engine;
    e.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => {
      e.o1.stop();
      e.o2.stop();
    }, 300);
    this.engine = null;
  }

  // ---- music ------------------------------------------------------------------------

  playMusic(name) {
    if (!this.ctx) {
      this.pendingMusic = name;
      return;
    }
    if (this.musicName === name && this.musicTimer) return;
    this.stopMusic();
    this.musicName = name;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this._schedule(), 25);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicName = null;
  }

  _schedule() {
    const song = SONGS[this.musicName];
    if (!song || !this.ctx) return;
    const stepDur = 60 / song.bpm / 4;
    while (this.nextNote < this.ctx.currentTime + 0.15) {
      this._playStep(song, this.step, this.nextNote - this.ctx.currentTime, stepDur);
      this.nextNote += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  _playStep(song, step, at, stepDur) {
    const bus = this.musicBus;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = song.chords[bar];
    if (song.kick?.[s]) this.tone({ f: 150, f2: 45, dur: 0.18, vol: 0.5, at, bus });
    if (song.snare?.[s]) {
      this.noise({ dur: 0.14, vol: 0.18, f: 1800, q: 0.8, at, bus });
      this.tone({ type: 'triangle', f: 190, dur: 0.08, vol: 0.12, at, bus });
    }
    if (song.hat?.[s]) this.noise({ dur: 0.04, vol: 0.06, type: 'highpass', f: 7000, at, bus });
    if (song.bongo?.[s]) this.tone({ f: s % 4 === 2 ? 330 : 250, f2: s % 4 === 2 ? 270 : 200, dur: 0.1, vol: 0.18, at, bus });
    // Bass on the beat and the "and" of 3.
    if (s === 0 || s === 6 || s === 8 || s === 14) {
      this.tone({ type: 'triangle', f: midi(chord[0] - 12), dur: stepDur * 3, vol: 0.32, at, bus });
    }
    if (song.pad && s === 0) {
      for (const n of chord) this.tone({ type: 'sine', f: midi(n + 12), dur: stepDur * 16, vol: 0.05, attack: 0.4, at, bus });
    }
    if (s % 2 === 0) {
      const note = song.lead[(bar * 8 + s / 2) % song.lead.length];
      if (note != null) this._lead(song.leadVoice, midi(note), at, stepDur);
    }
  }

  _lead(voice, f, at, stepDur) {
    const bus = this.musicBus;
    if (voice === 'marimba') {
      this.tone({ f, dur: 0.3, vol: 0.16, attack: 0.002, at, bus });
      this.tone({ f: f * 4, dur: 0.08, vol: 0.03, attack: 0.002, at, bus });
    } else if (voice === 'bell') {
      this.tone({ type: 'triangle', f, dur: 0.9, vol: 0.09, attack: 0.002, at, bus });
      this.tone({ f: f * 2.76, dur: 0.4, vol: 0.025, attack: 0.002, at, bus });
    } else if (voice === 'arp') {
      this.tone({ type: 'square', f, dur: stepDur * 1.8, vol: 0.06, attack: 0.003, at, bus, filter: { f: 2400, q: 3 } });
    } else {
      this.tone({ type: 'square', f, dur: 0.2, vol: 0.06, attack: 0.003, at, bus, filter: { f: 2600 } });
      this.tone({ type: 'triangle', f: f * 2, dur: 0.12, vol: 0.03, attack: 0.003, at, bus });
    }
  }
}
