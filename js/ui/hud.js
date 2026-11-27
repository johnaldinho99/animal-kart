// The in-race HUD: position, lap, time, item slot, standings and the minimap.

import { CONFIG, ITEM_INFO } from '../config.js';

const $ = (id) => document.getElementById(id);

export const placeSuffix = (n) => (n === 1 || n === 2 ? ':a' : ':e');
export const placeText = (n) => `${n}${placeSuffix(n)}`;

export function formatTime(t) {
  if (t == null || !Number.isFinite(t)) return '–';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Draws a track outline into a 2D canvas context, scaled to fit. Returns the transform. */
export function drawTrackOutline(ctx, track, w, h, { pad = 14, road = '#e9e4ff', edge = 'rgba(0,0,0,0.55)', width = null } = {}) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.x[i]);
    maxX = Math.max(maxX, track.x[i]);
    minZ = Math.min(minZ, track.z[i]);
    maxZ = Math.max(maxZ, track.z[i]);
  }
  const scale = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
  const ox = (w - (maxX - minX) * scale) / 2;
  const oz = (h - (maxZ - minZ) * scale) / 2;
  const tx = (x) => ox + (x - minX) * scale;
  const tz = (z) => oz + (z - minZ) * scale;
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i <= track.n; i++) {
      const k = i % track.n;
      if (i === 0) ctx.moveTo(tx(track.x[k]), tz(track.z[k]));
      else ctx.lineTo(tx(track.x[k]), tz(track.z[k]));
    }
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const lw = width ?? Math.max(3, track.hw[0] * 2 * scale);
  path();
  ctx.strokeStyle = edge;
  ctx.lineWidth = lw + 4;
  ctx.stroke();
  path();
  ctx.strokeStyle = road;
  ctx.lineWidth = lw;
  ctx.stroke();
  // Start line.
  const f = track.frameAt(0);
  ctx.strokeStyle = '#ff4f9a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(tx(f.x - f.nx * f.hw * 1.6), tz(f.z - f.nz * f.hw * 1.6));
  ctx.lineTo(tx(f.x + f.nx * f.hw * 1.6), tz(f.z + f.nz * f.hw * 1.6));
  ctx.stroke();
  return { tx, tz, scale };
}

export class Hud {
  constructor() {
    this.el = $('hud');
    this.item = $('hud-item');
    this.count = $('hud-item-count');
    this.pos = $('hud-pos');
    this.posSuffix = $('hud-pos-suffix');
    this.lap = $('hud-lap');
    this.time = $('hud-time');
    this.standings = $('hud-standings');
    this.map = $('hud-map');
    this.speed = $('hud-speed');
    this.center = $('hud-center');
    this.msg = $('hud-msg');
    this.trackName = $('hud-track');
    this.mapCtx = this.map.getContext('2d');
    this.mapBase = document.createElement('canvas');
    this.mapBase.width = this.map.width;
    this.mapBase.height = this.map.height;
    this.icons = [...new Set(Object.values(ITEM_INFO).map((i) => i.icon))];
  }

  show(race) {
    this.race = race;
    this.el.hidden = false;
    this.lastRank = 0;
    this.lastItem = undefined;
    this.rollTimer = 0;
    this.standingsTimer = 0;
    this.wrongShown = false;
    this.trackName.textContent = race.track.name;
    this.center.textContent = '';
    this.center.className = 'hud-center';
    this.msg.textContent = '';
    this.item.textContent = '';
    const g = this.mapBase.getContext('2d');
    g.clearRect(0, 0, this.mapBase.width, this.mapBase.height);
    this.mapT = drawTrackOutline(g, race.track, this.mapBase.width, this.mapBase.height, { pad: 18 });
  }

  hide() {
    this.el.hidden = true;
  }

  countdown(n) {
    this._flash(this.center, String(n), 'hud-center');
  }

  go() {
    this._flash(this.center, 'KÖR!', 'hud-center go');
  }

  message(text, warn = false) {
    this._flash(this.msg, text, `hud-msg${warn ? ' warn' : ''}`);
  }

  _flash(el, text, cls) {
    el.textContent = text;
    el.className = cls;
    void el.offsetWidth;
    el.className = `${cls} show`;
  }

  update(race, dt, audio) {
    const p = race.player;
    if (!p) return;
    if (p.rank !== this.lastRank) {
      this.pos.textContent = p.rank;
      this.posSuffix.textContent = placeSuffix(p.rank);
      this.pos.parentElement.classList.remove('bump');
      void this.pos.parentElement.offsetWidth;
      this.pos.parentElement.classList.add('bump');
      this.lastRank = p.rank;
    }
    this.lap.textContent = `Varv ${Math.min(p.lap, race.laps)}/${race.laps}`;
    const t = p.finished ? p.finishTime : race.phase === 'running' || race.phase === 'done' ? race.time : 0;
    this.time.textContent = formatTime(t);
    this.speed.textContent = Math.round(Math.abs(p.speed) * 3.6);

    if (p.roulette > 0) {
      this.rollTimer -= dt;
      if (this.rollTimer <= 0) {
        this.item.textContent = this.icons[Math.floor(Math.random() * this.icons.length)];
        this.item.classList.add('rolling');
        this.rollTimer = 0.075;
        audio?.play('roulette');
      }
      this.lastItem = '__rolling';
    } else if (p.item !== this.lastItem) {
      this.item.classList.remove('rolling');
      this.item.textContent = p.item ? ITEM_INFO[p.item].icon : '';
      if (p.item) {
        this.item.classList.remove('pop');
        void this.item.offsetWidth;
        this.item.classList.add('pop');
      }
      this.lastItem = p.item;
    }
    const multi = ITEM_INFO[p.item]?.uses > 1;
    this.count.textContent = multi && p.itemUses > 1 && p.roulette <= 0 ? `×${p.itemUses}` : '';
    // The golden chili shows how much of its time is left as a ring around the slot.
    const timed = p.item && ITEM_INFO[p.item]?.timed && p.itemTimer > 0;
    this.item.classList.toggle('timed', !!timed);
    if (timed) this.item.style.setProperty('--left', String(p.itemTimer / CONFIG.items.goldchili.window));
    this.item.parentElement.classList.toggle('comet', p.cometTime > 0);

    if (p.wrongWay && !p.finished) {
      if (!this.wrongShown) {
        this.message('FEL HÅLL!', true);
        audio?.play('wrongWay');
        this.wrongShown = true;
        this.wrongTimer = 2;
      }
      this.wrongTimer -= dt;
      if (this.wrongTimer <= 0) this.wrongShown = false;
    } else {
      this.wrongShown = false;
    }

    this.standingsTimer -= dt;
    if (this.standingsTimer <= 0) {
      this.standingsTimer = 0.2;
      const rows = race.standings().map((k, i) => {
        const me = k.isPlayer ? ' class="me"' : '';
        return `<li${me}><span class="n">${i + 1}</span><span class="d" style="background:${k.character.kart}"></span>${k.name}</li>`;
      });
      this.standings.innerHTML = rows.join('');
    }
    this._drawMap(race);
  }

  _drawMap(race) {
    const g = this.mapCtx;
    const { tx, tz } = this.mapT;
    g.clearRect(0, 0, this.map.width, this.map.height);
    g.drawImage(this.mapBase, 0, 0);
    for (const it of race.items) {
      if (it.type === 'bee' || it.type === 'tornado' || it.type === 'coconut') {
        // Moving threats on the minimap.
        g.fillStyle = it.type === 'bee' ? '#ffd23f' : it.type === 'tornado' ? '#dfe6ff' : '#8b5a2b';
        g.beginPath();
        g.arc(tx(it.x), tz(it.z), 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    const karts = [...race.karts].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const k of karts) {
      const r = k.isPlayer ? 7 : 5;
      if (k.cometTime > 0) {
        g.beginPath();
        g.arc(tx(k.x), tz(k.z), r + 5, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,170,60,0.55)';
        g.fill();
      }
      g.beginPath();
      g.arc(tx(k.x), tz(k.z), r, 0, Math.PI * 2);
      g.fillStyle = k.character.kart;
      g.fill();
      g.lineWidth = k.isPlayer ? 3 : 1.5;
      g.strokeStyle = k.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.6)';
      g.stroke();
    }
  }
}
