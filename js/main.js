// Entry point: menus, game flow (single race / Grand Prix), the main loop and wiring
// between the pure game logic, the renderer, the HUD and the audio.

import { CONFIG, ITEM_INFO, combinedStats } from './config.js';
import { CHARACTERS, characterById } from './data/characters.js';
import { VEHICLES, vehicleById } from './data/vehicles.js';
import { TRACKS, GP_ORDER } from './data/tracks.js';
import { Track } from './core/track.js';
import { Race, NO_INPUT } from './core/race.js';
import { GrandPrix } from './core/grandprix.js';
import { createRng, shuffle, clamp } from './core/math.js';
import { GameRenderer, renderPortraits } from './render/scene.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { loadSave, writeSave, recordRace, recordTrophy } from './storage.js';
import { Hud, formatTime, placeText, drawTrackOutline } from './ui/hud.js';
import { Screens } from './ui/menus.js';

window.__gameStarted = true;

// Debug helpers: ?quick=<trackId> starts a race directly, ?gp starts a Grand Prix,
// ?autopilot lets the AI drive your kart, ?speed=N runs the simulation N times faster.
const params = new URLSearchParams(location.search);
const DEBUG = {
  quick: params.get('quick'),
  gp: params.has('gp'),
  autopilot: params.has('autopilot'),
  speed: Math.min(8, Math.max(0.1, Number(params.get('speed')) || 1)),
};

const STEP = CONFIG.fixedDt;
const $ = (id) => document.getElementById(id);
const VEHICLE_ICONS = { kart: '🏎️', buggy: '🚙', hover: '🛸', sofa: '🛋️' };
const TROPHY = { 1: '🥇', 2: '🥈', 3: '🥉' };

const save = loadSave();
const audio = new AudioEngine();
audio.setSettings(save.settings);
const input = new Input();
input.autoGas = save.settings.autoGas;
const renderer = new GameRenderer($('game'), { quality: save.settings.quality });
const hud = new Hud();
const screens = new Screens(audio);
const tracks = new Map(TRACKS.map((d) => [d.id, new Track(d)]));

const state = {
  phase: 'loading', // loading | menu | race | paused | results | podium
  mode: 'single',
  character: characterById(save.last.character),
  vehicle: vehicleById(save.last.vehicle),
  difficulty: save.last.difficulty,
  trackId: save.last.track,
  race: null,
  entrants: null,
  gp: null,
  demo: null,
  demoIndex: 0,
  acc: 0,
  pendingItem: false,
  pendingBack: false,
  resultsTimer: 0,
  returnTo: null,
};

// Handle for poking at the game from the browser console.
window.__game = { state, renderer, audio };

// ---- audio unlock ---------------------------------------------------------------------

function unlockAudio() {
  audio.unlock();
  if (state.phase !== 'race') audio.playMusic('menu');
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// ---- menu backgrounds -------------------------------------------------------------------

function startDemo() {
  const trackId = GP_ORDER[state.demoIndex % GP_ORDER.length];
  state.demoIndex += 1;
  const rng = createRng(Date.now() & 0xffff);
  const entrants = shuffle(CHARACTERS, rng).map((c) => ({ character: c, vehicle: VEHICLES[Math.floor(rng() * VEHICLES.length)] }));
  state.demo = new Race({ track: tracks.get(trackId), entrants, difficulty: 'hard', demo: true, seed: Date.now() & 0xffff });
  // Spread the field out a little so the demo looks like a race in progress.
  for (let i = 0; i < 600; i++) state.demo.step(1 / 60, NO_INPUT);
  state.demo.events.length = 0;
  renderer.loadRace(state.demo, { demo: true });
}

function menuBackground() {
  if (!state.demo || renderer.race !== state.demo || renderer.mode !== 'race') startDemo();
}

// ---- title --------------------------------------------------------------------------------

function showTitle() {
  state.phase = 'menu';
  state.gp = null;
  hud.hide();
  audio.stopEngine();
  audio.playMusic('menu');
  input.raceActive = false;
  menuBackground();
  const shelf = $('trophy-shelf');
  shelf.innerHTML = ['easy', 'medium', 'hard']
    .filter((d) => save.trophies[d])
    .map((d) => `<span class="trophy">${TROPHY[save.trophies[d]]} ${CONFIG.difficulties[d].label}</span>`)
    .join('');
  screens.show('title');
}

// ---- driver select ------------------------------------------------------------------------

let portraits = {};

function buildSelectScreen() {
  const grid = $('char-grid');
  grid.innerHTML = '';
  for (const c of CHARACTERS) {
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.char = c.id;
    b.innerHTML = `<img alt="" src="${portraits[c.id] ?? ''}"><span>${c.name}</span><span class="badge">${CONFIG.weightClasses[c.weight].label}</span>`;
    b.addEventListener('focus', () => pickCharacter(c));
    b.addEventListener('click', () => {
      pickCharacter(c);
      $('veh-grid').querySelector('.selected')?.focus();
    });
    grid.appendChild(b);
  }
  const vg = $('veh-grid');
  vg.innerHTML = '';
  for (const v of VEHICLES) {
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.veh = v.id;
    b.innerHTML = `<span class="emoji">${VEHICLE_ICONS[v.id]}</span><span>${v.name}</span>`;
    b.addEventListener('focus', () => pickVehicle(v));
    b.addEventListener('click', () => {
      pickVehicle(v);
      screens.el('select').querySelector('[data-action="next"]').focus();
    });
    vg.appendChild(b);
  }
}

function pickCharacter(c) {
  if (state.character === c && renderer.mode === 'showroom') return;
  state.character = c;
  refreshSelect();
}

function pickVehicle(v) {
  if (state.vehicle === v && renderer.mode === 'showroom') return;
  state.vehicle = v;
  refreshSelect();
}

function refreshSelect() {
  const c = state.character;
  const v = state.vehicle;
  for (const b of $('char-grid').children) b.classList.toggle('selected', b.dataset.char === c.id);
  for (const b of $('veh-grid').children) b.classList.toggle('selected', b.dataset.veh === v.id);
  $('sel-name').textContent = c.name;
  $('sel-mix').textContent = `${c.mix} · ${CONFIG.weightClasses[c.weight].label}`;
  $('sel-desc').textContent = c.desc;
  $('sel-veh').innerHTML = `${VEHICLE_ICONS[v.id]} ${v.name}<small>${v.desc}</small>`;
  const st = combinedStats(c, v);
  const rows = [
    ['Fart', st.speed], ['Acceleration', st.accel], ['Styrning', st.handling], ['Vikt', st.weight], ['Terräng', st.offroad],
  ];
  $('sel-stats').innerHTML = rows
    .map(([name, val]) => `<span>${name}</span><div class="bar"><i style="width:${clamp((val / 6) * 100, 6, 100)}%"></i></div>`)
    .join('');
  renderer.showShowroom(c, v);
}

function showSelect() {
  state.phase = 'menu';
  screens.show('select', $('char-grid').querySelector(`[data-char="${state.character.id}"]`));
  refreshSelect();
}

// ---- difficulty and track ------------------------------------------------------------------

function showDifficulty() {
  menuBackground();
  $('diff-title').textContent = state.mode === 'gp' ? 'Grand Prix – välj svårighetsgrad' : 'Välj svårighetsgrad';
  const grid = $('diff-grid');
  grid.innerHTML = '';
  for (const id of ['easy', 'medium', 'hard']) {
    const d = CONFIG.difficulties[id];
    const b = document.createElement('button');
    b.className = `big-card diff-${id}${id === state.difficulty ? ' selected' : ''}`;
    const trophy = state.mode === 'gp' && save.trophies[id] ? `<div class="meta">Bästa: ${TROPHY[save.trophies[id]]}</div>` : '';
    b.innerHTML = `<span class="t">${d.label}</span><p>${d.desc}</p>${trophy}`;
    b.addEventListener('click', () => {
      state.difficulty = id;
      rememberChoices();
      if (state.mode === 'gp') startGrandPrix();
      else showTrackSelect();
    });
    grid.appendChild(b);
  }
  $('gp-tracks').innerHTML = state.mode === 'gp'
    ? `Banor: ${GP_ORDER.map((t, i) => `<b>${i + 1}. ${tracks.get(t).name}</b>`).join(' → ')}`
    : '';
  screens.show('difficulty', grid.querySelector('.selected'));
}

function showTrackSelect() {
  menuBackground();
  const grid = $('track-grid');
  grid.innerHTML = '';
  for (const id of GP_ORDER) {
    const t = tracks.get(id);
    const b = document.createElement('button');
    b.className = `big-card${id === state.trackId ? ' selected' : ''}`;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const g = canvas.getContext('2d');
    const bg = { jungle: ['#2f7d3a', '#1d4f27'], arctic: ['#2a4f86', '#132a52'], space: ['#2a1a5a', '#0b0720'] }[t.theme];
    const grd = g.createLinearGradient(0, 0, 0, 240);
    grd.addColorStop(0, bg[0]);
    grd.addColorStop(1, bg[1]);
    g.fillStyle = grd;
    g.fillRect(0, 0, 320, 240);
    drawTrackOutline(g, t, 320, 240, { pad: 22 });
    const rec = save.records[`${id}:${state.difficulty}`];
    const meta = rec ? `Rekord: ${formatTime(rec.race)} · bästa varv ${formatTime(rec.lap)}` : 'Inget rekord än';
    b.appendChild(canvas);
    b.insertAdjacentHTML('beforeend', `<span class="t">${t.name}</span><p>${t.def.desc}</p><div class="meta">${meta}</div>`);
    b.addEventListener('click', () => {
      state.trackId = id;
      rememberChoices();
      startSingleRace();
    });
    grid.appendChild(b);
  }
  screens.show('track', grid.querySelector('.selected'));
}

function rememberChoices() {
  save.last = { character: state.character.id, vehicle: state.vehicle.id, difficulty: state.difficulty, track: state.trackId };
  writeSave(save);
}

// ---- starting races ---------------------------------------------------------------------------

function makeEntrants(rng) {
  return CHARACTERS.map((c) => ({
    character: c,
    vehicle: c === state.character ? state.vehicle : VEHICLES[Math.floor(rng() * VEHICLES.length)],
    isPlayer: c === state.character,
  }));
}

function startSingleRace() {
  state.mode = 'single';
  const rng = createRng(Date.now() & 0xffffff);
  const all = makeEntrants(rng);
  const npcs = shuffle(all.filter((e) => !e.isPlayer), rng);
  state.entrants = [...npcs, all.find((e) => e.isPlayer)];
  launchRace(state.trackId, state.entrants);
}

function startGrandPrix() {
  state.mode = 'gp';
  const rng = createRng(Date.now() & 0xffffff);
  state.gp = new GrandPrix({ entrants: makeEntrants(rng), difficulty: state.difficulty, trackIds: GP_ORDER, rng });
  startGpRace();
}

function startGpRace() {
  state.entrants = state.gp.raceEntrants();
  launchRace(state.gp.trackId, state.entrants);
}

function launchRace(trackId, entrants) {
  screens.show('loading');
  $('loading-text').textContent = `Laddar ${tracks.get(trackId).name} …`;
  // Let the loading text paint before the (possibly slow) world build.
  setTimeout(() => {
    const track = tracks.get(trackId);
    renderer.prepareWorld(track);
    const race = new Race({ track, entrants, difficulty: state.difficulty, seed: Date.now() & 0xffff, autopilot: DEBUG.autopilot });
    state.race = race;
    state.acc = 0;
    state.pendingItem = false;
    state.resultsTimer = 0;
    renderer.loadRace(race);
    screens.hideAll();
    hud.show(race);
    state.phase = 'race';
    input.raceActive = true;
    audio.playMusic(track.theme);
    audio.startEngine();
  }, 30);
}

// ---- race events -> sound and HUD ---------------------------------------------------------------

const ITEM_SOUND = {
  banana: 'throw', banana3: 'throw', honey: 'throw', coconut: 'shoot', coconut3: 'shoot', bee: 'bee',
  chili: 'boost', chili3: 'boost', goldchili: 'goldchili', shield: 'shield', tornado: 'tornado', roar: 'roar', comet: 'comet',
};
const BLOCK_SOUND = { jungle: 'blockWood', arctic: 'blockSnow', space: 'blockCrystal' };

/** Distance and stereo position (-1 left … 1 right) of a point, as heard from the player's kart. */
function heard(p, x, z) {
  const dx = x - p.x;
  const dz = z - p.z;
  const dist = Math.hypot(dx, dz);
  const right = (dx * -Math.cos(p.heading) + dz * Math.sin(p.heading)) / (dist || 1);
  return { dist, pan: right * 0.8 };
}

function handleRaceEvents(race, events) {
  renderer.onEvents(events);
  const p = race.player;
  for (const e of events) {
    const k = e.kart;
    const mine = !!k && k === p;
    const where = k && p ? heard(p, k.x, k.z) : { dist: 0, pan: 0 };
    const near = !!k && !!p && where.dist < 45;
    const soft = { volume: mine ? 1 : clamp(1 - where.dist / 50, 0.15, 0.6), pan: mine ? 0 : where.pan };
    switch (e.type) {
      case 'countdown':
        audio.play('countdown');
        hud.countdown(e.n);
        break;
      case 'go':
        audio.play('go');
        hud.go();
        break;
      case 'startBoost':
        if (mine) {
          audio.play('boost');
          hud.message('Startturbo!');
        }
        break;
      case 'flood':
        if (mine) {
          audio.play('flood');
          hud.message('Motorstopp!', true);
        }
        break;
      case 'boxPickup':
        if (mine) audio.play('box');
        break;
      case 'itemReady':
        if (mine) audio.play('itemReady');
        break;
      case 'useItem':
        if (mine || near) audio.play(ITEM_SOUND[e.item] ?? 'throw', soft);
        if (e.item === 'comet') {
          if (mine) hud.message('☄️ KOMETEN!');
          else if (p) hud.message(`☄️ ${k.name} är en komet!`, true);
        }
        if (mine && e.item === 'goldchili' && k.itemTimer > CONFIG.items.goldchili.window * 0.9) hud.message('🌟 Guldchili! Tryck, tryck!');
        break;
      case 'hit':
        if (mine) audio.play('hit');
        else if (near) audio.play('hit', soft);
        if (e.attacker === p && !mine && p) hud.message(`Träff på ${k.name}!`);
        break;
      case 'roar':
        if (mine) hud.message('📣 VRÅÅÅL!');
        break;
      case 'beeBlast':
        if (p) {
          const h = heard(p, e.x, e.z);
          if (h.dist < 50) audio.play('beeBlast', { volume: 0.8, pan: h.pan });
        }
        break;
      case 'sticky':
        if (mine) audio.play('sticky');
        break;
      case 'shieldPop':
        if (mine || near) audio.play('shieldPop', soft);
        break;
      case 'orbitBlock':
      case 'orbitHit':
        if (mine || near) audio.play('orbitBlock', soft);
        break;
      case 'bounce':
        if (p && heard(p, e.item.x, e.item.z).dist < 40) audio.play('bounce', { volume: 0.6 });
        break;
      case 'itemClash':
        if (p && heard(p, e.x, e.z).dist < 40) audio.play('shieldPop', { volume: 0.5 });
        break;
      case 'miniTurbo':
        if (mine) audio.play('miniTurbo');
        break;
      case 'driftTier':
        if (mine) audio.play('driftTier');
        break;
      case 'boostPad':
        if (mine) audio.play('boost', { volume: 0.7 });
        break;
      case 'jumpPad':
        if (mine || near) audio.play('jumpPad', soft);
        break;
      case 'bumper':
        if (mine || near) audio.play('bumper', soft);
        break;
      case 'blockBreak':
        if (mine || near) audio.play(BLOCK_SOUND[race.track.theme] ?? 'blockWood', soft);
        break;
      case 'cometEnd':
        if (mine) audio.play('cometEnd');
        break;
      case 'overtake': {
        // Each animal has its own sound when it passes someone.
        if (!p) break;
        const involved = k === p || e.other === p;
        if (involved || where.dist < 30) {
          audio.voice(k.character.id, { volume: involved ? 1 : 0.45, pan: mine ? 0 : where.pan });
          if (involved) audio.play('whoosh', { volume: 0.7, pan: mine ? 0 : where.pan });
        }
        break;
      }
      case 'wall':
        if (mine) audio.play('wall', { volume: clamp(e.strength / 20, 0.3, 1) });
        break;
      case 'bump':
        if (mine || e.other === p) audio.play('bump');
        break;
      case 'jump':
        if (mine) audio.play('jump');
        break;
      case 'land':
        if (mine) audio.play('land');
        break;
      case 'fall':
        if (mine) audio.play('fall');
        break;
      case 'respawn':
        if (mine) audio.play('respawn');
        break;
      case 'lap':
        if (mine) {
          if (e.final) {
            audio.play('finalLap');
            audio.setMusicTempo(1.08);
            hud.message('Sista varvet!');
          } else {
            audio.play('lap');
            hud.message(`Varv ${e.lap}`);
          }
        }
        break;
      case 'finish':
        if (mine) {
          audio.play('finish');
          audio.setMusicTempo(1);
          hud.message(`MÅL! ${placeText(e.place)} plats`);
        }
        break;
      case 'raceOver':
        state.resultsTimer = 1.6;
        break;
      default:
        break;
    }
  }
}

/** Engine sound for the player and for the closest opponent. */
function updateEngineSound(race, inp, dt) {
  const p = race.player;
  if (!p) return;
  audio.updateEngine({
    speed: p.speed,
    top: p.params.topSpeed,
    throttle: race.phase === 'running' ? p.throttle : inp.throttle,
    boost: p.boostTime > 0,
    comet: p.cometTime > 0,
    airborne: !p.grounded,
    active: !p.finished || race.phase === 'running',
  }, dt);
  let best = null;
  for (const k of race.karts) {
    if (k === p || k.falling > 0) continue;
    const h = heard(p, k.x, k.z);
    if (!best || h.dist < best.h.dist) best = { k, h };
  }
  const near = best && best.h.dist < 30 ? {
    dist: best.h.dist,
    pan: best.h.pan,
    speed: best.k.speed,
    top: best.k.params.topSpeed,
    throttle: best.k.throttle,
    boost: best.k.boostTime > 0,
    comet: best.k.cometTime > 0,
    airborne: !best.k.grounded,
  } : null;
  audio.updateTraffic(near, dt);
}

// ---- results, Grand Prix and podium ---------------------------------------------------------------

function kartCell(kart, isMe) {
  return `<span class="dot" style="background:${kart.character.kart}"></span>${kart.name}${isMe ? '<span class="tag">Du</span>' : ''}`;
}

function showResults() {
  const race = state.race;
  state.phase = 'results';
  hud.hide();
  audio.stopEngine();
  input.raceActive = false;
  audio.playMusic('podium');
  const results = race.results;
  const me = results.find((r) => r.kart.isPlayer);
  const track = race.track;
  let gpRows = null;
  let records = null;
  if (state.mode === 'gp') {
    gpRows = state.gp.record(results.map((r) => ({ entrant: r.entrant, place: r.place, time: r.time })));
  } else if (!me.estimated) {
    records = recordRace(save, track.id, state.difficulty, me.time, me.bestLap);
  }
  const title = me.place === 1 ? '🏆 Du vann!' : me.place <= 3 ? `Du kom ${placeText(me.place)}!` : `Du kom ${placeText(me.place)}`;
  $('results-title').textContent = title;
  const recText = records?.race ? ' · <span class="new-record">Nytt banrekord!</span>' : records?.lap ? ' · <span class="new-record">Nytt varvrekord!</span>' : '';
  $('results-sub').innerHTML = `${track.name} · ${CONFIG.difficulties[state.difficulty].label}${state.mode === 'gp' ? ` · Race ${state.gp.index} av ${GP_ORDER.length}` : ''}${recText}`;

  const gpHead = state.mode === 'gp' ? '<th class="num">Poäng</th>' : '';
  const rows = results.map((r) => {
    const pts = gpRows ? `<td class="num">+${gpRows.find((g) => g.entrant === r.entrant).points}</td>` : '';
    const time = r.estimated ? `<span title="Uppskattad">~${formatTime(r.time)}</span>` : formatTime(r.time);
    return `<tr class="${r.kart.isPlayer ? 'me' : ''}"><td class="place">${r.place}</td><td>${kartCell(r.kart, r.kart.isPlayer)}</td><td>${VEHICLE_ICONS[r.kart.vehicle.id]} ${r.kart.vehicle.name}</td><td class="num">${time}</td><td class="num">${formatTime(r.bestLap)}</td>${pts}</tr>`;
  });
  $('results-table').innerHTML = `<tr><th></th><th>Förare</th><th>Fordon</th><th class="num">Tid</th><th class="num">Bästa varv</th>${gpHead}</tr>${rows.join('')}`;

  const box = $('standings-box');
  if (state.mode === 'gp') {
    const st = state.gp.standings();
    box.hidden = false;
    box.innerHTML = `<h3>Ställning</h3><ol>${st.map((s) => {
      const e = state.gp.entrants[s.entrant];
      return `<li class="${e.isPlayer ? 'me' : ''}">${e.character.name}<span>${s.points} p</span></li>`;
    }).join('')}</ol>`;
  } else {
    box.hidden = true;
  }

  const actions = $('results-actions');
  if (state.mode === 'gp') {
    actions.innerHTML = state.gp.isOver
      ? '<button class="btn primary" data-action="podium">Till prispallen 🏆</button>'
      : `<button class="btn" data-action="quit">Avsluta</button><button class="btn primary" data-action="nextRace">Nästa bana: ${tracks.get(state.gp.trackId).name} ▶</button>`;
  } else {
    actions.innerHTML = '<button class="btn" data-action="menu">Till menyn</button><button class="btn" data-action="tracks">Byt bana</button><button class="btn primary" data-action="again">Kör igen</button>';
  }
  screens.show('results');
}

function showPodium() {
  state.phase = 'podium';
  const gp = state.gp;
  const st = gp.standings();
  renderer.showPodium(st.slice(0, 3).map((s) => gp.entrants[s.entrant]));
  const meRank = st.find((s) => gp.entrants[s.entrant].isPlayer).rank;
  const newTrophy = recordTrophy(save, state.difficulty, meRank);
  const diff = CONFIG.difficulties[state.difficulty].label;
  $('podium-title').textContent = meRank === 1 ? '🏆 Du vann Vilda Cupen!' : 'Vilda Cupen';
  const medal = { 1: 'guldpokalen', 2: 'silverpokalen', 3: 'bronspokalen' }[meRank];
  $('podium-sub').textContent = medal
    ? `Du kom ${placeText(meRank)} på ${diff} och tar hem ${medal}${newTrophy ? ' – den sparas i menyn' : ''}!`
    : `Du kom ${placeText(meRank)} på ${diff}. Topp 3 ger en pokal – försök igen!`;
  $('podium-table').innerHTML = st.map((s) => {
    const e = gp.entrants[s.entrant];
    return `<li class="${e.isPlayer ? 'me' : ''}"><b>${s.rank}</b><span class="dot" style="background:${e.character.kart}"></span>${e.character.name}${e.isPlayer ? '<span class="tag">Du</span>' : ''}<span class="pts">${s.points} p</span></li>`;
  }).join('');
  audio.play('finish');
  audio.playMusic('podium');
  screens.show('podium');
}

// ---- pause and settings ---------------------------------------------------------------------------

function pause() {
  if (state.phase !== 'race') return;
  state.phase = 'paused';
  input.raceActive = false;
  audio.updateEngine({ active: false });
  audio.updateTraffic(null);
  screens.show('pause');
}

function resume() {
  screens.hideAll();
  state.phase = 'race';
  input.raceActive = true;
  last = performance.now();
}

const QUALITY = ['Låg', 'Mellan', 'Hög'];

function showSettings(returnTo) {
  state.returnTo = returnTo;
  $('set-music').value = Math.round(save.settings.musicVolume * 100);
  $('set-sfx').value = Math.round(save.settings.sfxVolume * 100);
  $('set-quality').value = save.settings.quality;
  $('set-autogas').checked = save.settings.autoGas;
  showSettingValues();
  screens.show('settings', $('set-music'));
}

function showSettingValues() {
  $('out-music').textContent = `${$('set-music').value} %`;
  $('out-sfx').textContent = `${$('set-sfx').value} %`;
  $('out-quality').textContent = QUALITY[Number($('set-quality').value)] ?? '';
}

function applySettings(e) {
  save.settings.musicVolume = Number($('set-music').value) / 100;
  save.settings.sfxVolume = Number($('set-sfx').value) / 100;
  save.settings.autoGas = $('set-autogas').checked;
  const quality = Number($('set-quality').value);
  if (quality !== save.settings.quality) {
    save.settings.quality = quality;
    renderer.setQuality(quality);
  }
  audio.setSettings(save.settings);
  input.autoGas = save.settings.autoGas;
  showSettingValues();
  writeSave(save);
  // Let the effects volume be heard while the slider moves.
  if (e?.target?.id === 'set-sfx') audio.play('box', { volume: 0.8 });
}
for (const id of ['set-music', 'set-sfx', 'set-quality', 'set-autogas']) $(id).addEventListener('input', applySettings);

function toggleMusic() {
  if (save.settings.musicVolume > 0) {
    save.settings.mutedMusic = save.settings.musicVolume;
    save.settings.musicVolume = 0;
  } else {
    save.settings.musicVolume = save.settings.mutedMusic || 0.6;
  }
  audio.setSettings(save.settings);
  writeSave(save);
}

/** Fills the controls table and the item lists (help screen and pause menu). */
function buildHelp() {
  const tpl = $('tpl-controls');
  for (const slot of document.querySelectorAll('.controls-slot')) slot.replaceChildren(tpl.content.cloneNode(true));
  const items = Object.entries(ITEM_INFO)
    .filter(([id]) => id !== 'chili3')
    .map(([, i]) => `<li><span class="ico">${i.icon}</span><div><b>${i.name}</b><span>${i.desc}</span></div></li>`)
    .join('');
  $('help-items').innerHTML = items;
  $('pause-items').innerHTML = items;
}

// ---- menu actions ----------------------------------------------------------------------------------

screens.onAction((screen, action) => {
  switch (`${screen}:${action}`) {
    case 'title:gp':
      state.mode = 'gp';
      showSelect();
      break;
    case 'title:single':
      state.mode = 'single';
      showSelect();
      break;
    case 'title:settings':
      showSettings('title');
      break;
    case 'title:help':
      screens.show('help');
      break;
    case 'help:back':
      showTitle();
      break;
    case 'settings:back':
      if (state.returnTo === 'pause') screens.show('pause');
      else showTitle();
      break;
    case 'select:back':
      showTitle();
      break;
    case 'select:next':
      rememberChoices();
      showDifficulty();
      break;
    case 'difficulty:back':
      showSelect();
      break;
    case 'track:back':
      showDifficulty();
      break;
    case 'pause:resume':
      resume();
      break;
    case 'pause:restart':
      launchRace(state.race.track.id, state.entrants);
      break;
    case 'pause:settings':
      showSettings('pause');
      break;
    case 'pause:quit':
    case 'results:quit':
    case 'results:menu':
    case 'podium:menu':
      showTitle();
      break;
    case 'results:again':
      startSingleRace();
      break;
    case 'results:tracks':
      showTrackSelect();
      break;
    case 'results:nextRace':
      startGpRace();
      break;
    case 'results:podium':
      showPodium();
      break;
    default:
      break;
  }
});

// Debug: jump straight to the podium with made-up results (used when testing the layout).
window.__game.debugPodium = () => {
  const rng = createRng(1);
  state.gp = new GrandPrix({ entrants: makeEntrants(rng), difficulty: state.difficulty, trackIds: GP_ORDER, rng });
  for (let i = 0; i < GP_ORDER.length; i++) {
    state.gp.record(state.gp.gridOrder().map((entrant, j) => ({ entrant, place: j + 1, time: 100 + j })));
  }
  showPodium();
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.phase === 'race') pause();
});

// ---- main loop ------------------------------------------------------------------------------------

let last = performance.now();

function stepRace(race, dt, inp) {
  state.acc += dt;
  let first = true;
  while (state.acc >= STEP) {
    const stepInput = first ? { ...inp, item: inp.item || state.pendingItem, itemBack: inp.itemBack || state.pendingBack } : { ...inp, item: false };
    race.step(STEP, stepInput);
    if (first) {
      state.pendingItem = false;
      state.pendingBack = false;
    }
    first = false;
    state.acc -= STEP;
  }
  if (first && inp.item) {
    state.pendingItem = true;
    state.pendingBack = inp.itemBack;
  }
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000) * DEBUG.speed;
  last = now;
  input.pollGamepad(state.phase !== 'race');
  if (state.phase !== 'loading' && input.musicPressed()) toggleMusic();

  if (state.phase === 'race') {
    const race = state.race;
    if (input.pausePressed()) {
      pause();
    } else {
      const inp = input.raceInput(dt);
      stepRace(race, dt, inp);
      handleRaceEvents(race, race.events);
      race.events.length = 0;
      hud.update(race, dt, audio);
      updateEngineSound(race, inp, dt);
      if (state.resultsTimer > 0) {
        state.resultsTimer -= dt;
        if (state.resultsTimer <= 0) showResults();
      }
    }
  } else if (state.phase === 'results' && state.race && renderer.race === state.race) {
    stepRace(state.race, dt, NO_INPUT);
    renderer.onEvents(state.race.events);
    state.race.events.length = 0;
  } else if (state.phase === 'menu' && state.demo && renderer.race === state.demo && renderer.mode === 'race') {
    stepRace(state.demo, dt, NO_INPUT);
    renderer.onEvents(state.demo.events);
    state.demo.events.length = 0;
  }

  renderer.render(state.phase === 'race' || state.phase === 'results' || state.phase === 'menu' ? state.acc / STEP : 1, dt);
  input.endFrame();
  requestAnimationFrame(frame);
}

// ---- boot ---------------------------------------------------------------------------------------------

function boot() {
  $('loading-text').textContent = 'Bygger djur och banor …';
  setTimeout(() => {
    try {
      portraits = renderPortraits(CHARACTERS);
    } catch {
      portraits = {};
    }
    buildSelectScreen();
    buildHelp();
    renderer.prepareWorld(tracks.get(GP_ORDER[0]));
    showTitle();
    if (DEBUG.gp) startGrandPrix();
    else if (DEBUG.quick && tracks.has(DEBUG.quick)) {
      state.trackId = DEBUG.quick;
      startSingleRace();
    }
    requestAnimationFrame((t) => {
      last = t;
      requestAnimationFrame(frame);
    });
  }, 30);
}

boot();
