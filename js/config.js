// Game balance. Everything that tunes how the game feels lives here.
// Distances are in world units (roughly metres), times in seconds.

export const CONFIG = {
  racers: 8,
  fixedDt: 1 / 120,
  introTime: 2.8,       // camera fly-in before the countdown
  countdownTime: 3,
  finishTimeout: 16,    // seconds after the player finishes before the results show
  points: [10, 8, 6, 5, 4, 3, 2, 1],

  physics: {
    gravity: 34,
    kartRadius: 1.25,
    grip: 14,             // how fast sideways sliding is killed (1/s)
    offroadGrip: 9,
    iceGrip: 1.4,
    driftGrip: 4.2,
    brake: 42,
    coastDecel: 8,
    reverseSpeed: 11,
    overspeedDecel: 20,
    offroadOverspeedDecel: 55,
    minTurnSpeed: 9,      // full steering above this speed
    highSpeedTurnLoss: 0.18,
    airTurn: 0.45,
    wallRestitution: 0.2,
    wallSpeedLoss: 0.45,
    voidMargin: 1.4,      // how far past a railless edge before you fall
    fallTime: 1.2,
    respawnInvuln: 1.6,
    launchThreshold: 0.1,
    kartRestitution: 0.5,
    stuckTime: 3,         // NPCs that stand still this long are put back on the track
  },

  // Stat points (about 1–6) to physics: value = base + perPoint * stat
  stats: {
    topSpeed: { base: 31.5, perPoint: 1.15 },
    accel: { base: 11, perPoint: 3.6 },
    turnRate: { base: 1.6, perPoint: 0.17 },
    mass: { base: 1, perPoint: 0.33 },
    offroad: { base: 0.42, perPoint: 0.07 },
  },

  weightClasses: {
    light: { label: 'Lätt', speed: -0.5, accel: 1, handling: 0.6, weight: -1.5, offroad: 0 },
    medium: { label: 'Mellan', speed: 0, accel: 0, handling: 0, weight: 0, offroad: 0 },
    heavy: { label: 'Tung', speed: 0.7, accel: -0.8, handling: -0.5, weight: 1.6, offroad: 0 },
  },

  drift: {
    minSpeed: 15,
    baseRate: 1.2,        // yaw rate while drifting (rad/s)
    steerRate: 1.0,       // steering adds or removes this much
    tiers: [0.7, 1.45, 2.35],        // seconds of charge per spark colour
    boostTime: [0.5, 0.95, 1.4],
    chargeInto: 0.7,      // extra charge when steering into the drift
    chargeOut: -0.4,
    hopTime: 0.24,
  },

  boost: {
    power: 1.3,           // top speed multiplier while boosting
    accel: 70,
    padTime: 0.9,
    padPower: 1.4,
    startTime: 1.3,
    startWindow: 0.5,     // press gas at most this long before GO
    floodHold: 1.7,       // holding gas longer than this floods the engine
    floodTime: 0.9,
  },

  surfaces: {
    mud: { speedMul: 0.5 },
  },

  items: {
    boxRespawn: 2.2,
    boxRadius: 2.1,
    rouletteTime: 1.2,
    spinTime: 1.1,
    spinKeep: 0.3,        // share of speed kept when you get hit
    hitInvuln: 1.8,
    banana: { radius: 1.15, life: 60, throwSpeed: 30, throwUp: 9, dropBack: 2.8 },
    coconut: { radius: 0.85, speed: 60, life: 6, bounces: 6, armTime: 0.3 },
    bee: { radius: 0.95, speed: 64, life: 11, homeDist: 34, turnRate: 5, height: 1.4, blast: 5.5 },
    chili: { time: 1.7, power: 1.45 },
    goldchili: { window: 7, time: 1.25, power: 1.5 },   // boost as often as you like for `window` s
    shield: { time: 15 },
    honey: { radius: 3.2, life: 16, slowTime: 1.6, speedMul: 0.42, dropBack: 4 },
    tornado: { radius: 3.4, speed: 54, life: 8, spinTime: 1.7, launch: 11, sway: 0.65 },
    roar: { radius: 12, push: 6, boost: 0.8 },
    // The comet drives the kart along the track on its own, far faster than anyone else.
    comet: { time: 6.5, speedMul: 1.75, accel: 70, radius: 2.4, blockFor: 28, notBefore: 25 },
    orbit: { radius: 2.3 },   // the three coconuts circling your kart
    // The further back you are (0 = leader, 1 = last and far behind), the better the
    // items and the longer the boosts.
    catchUp: { boost: 0.6, power: 0.08, pad: 0.3, gapScale: 320, gapWeight: 0.3 },
    odds: [
      { upTo: 0.07, weights: { banana: 24, banana3: 10, coconut: 18, honey: 16, shield: 20, coconut3: 8, chili: 4 } },
      { upTo: 0.3, weights: { banana: 12, banana3: 8, coconut: 20, coconut3: 12, bee: 8, honey: 10, shield: 10, chili: 20 } },
      { upTo: 0.5, weights: { coconut: 12, coconut3: 16, bee: 14, chili: 18, chili3: 16, roar: 8, tornado: 4, shield: 6, goldchili: 6 } },
      { upTo: 0.75, weights: { coconut3: 12, bee: 14, chili3: 22, goldchili: 18, roar: 10, tornado: 9, comet: 3, shield: 6 } },
      { upTo: 0.93, weights: { bee: 12, chili3: 22, goldchili: 26, roar: 10, tornado: 11, comet: 9 } },
      { upTo: 1.01, weights: { bee: 10, chili3: 20, goldchili: 30, roar: 8, tornado: 10, comet: 18 } },
    ],
  },

  // Obstacles placed in the track data (js/data/tracks.js).
  hazards: {
    roller: { radius: 2.2, period: 5, amp: 0.95 },          // rolls across the road and back
    block: { radius: 1.3, respawn: 7, speedKeep: 0.7, wobble: 0.5 },   // breaks when you hit it
    bumper: { radius: 1.6, restitution: 0.8, kick: 10 },   // solid, bounces you away
    jumper: { launch: 15, boost: 0.6 },                     // launches you into the air
  },

  difficulties: {
    easy: {
      label: 'Lätt',
      desc: 'NPC:erna kör lugnt, slarvar i kurvorna och använder sällan föremål.',
      speed: 0.86, accel: 0.88,
      steerNoise: 0.22, lineSkill: 0.15,
      drift: 0, driftTier: 1,
      itemUse: 0.4, reaction: [1.6, 3.4],
      avoid: 0.2, seekBoxes: 0.3,
      rubber: { behind: 0.05, ahead: 0.1 },
      startBoost: 0.1,
    },
    medium: {
      label: 'Medel',
      desc: 'NPC:erna kör nästan lika fort som du, driftar ibland och slåss om föremålen.',
      speed: 0.935, accel: 0.96,
      steerNoise: 0.09, lineSkill: 0.6,
      drift: 0.55, driftTier: 1,
      itemUse: 0.75, reaction: [0.8, 1.9],
      avoid: 0.55, seekBoxes: 0.6,
      rubber: { behind: 0.05, ahead: 0.04 },
      startBoost: 0.45,
    },
    hard: {
      label: 'Svår',
      desc: 'NPC:erna kör ideallinjen, driftar för turbo och skjuter direkt.',
      speed: 1.0, accel: 1.0,
      steerNoise: 0.03, lineSkill: 1,
      drift: 1, driftTier: 2,
      itemUse: 1, reaction: [0.25, 0.8],
      avoid: 0.9, seekBoxes: 0.9,
      rubber: { behind: 0.12, ahead: 0 },
      startBoost: 0.85,
    },
  },
};

// `uses` = how many times the item can be used. `timed` items last a while instead.
export const ITEM_INFO = {
  banana: { name: 'Bananskal', icon: '🍌', desc: 'Kasta framåt med Mellanslag eller släpp bakom dig med Z. Den som kör på det snurrar.' },
  banana3: { name: 'Tre bananskal', icon: '🍌', desc: 'Tre bananskal som släpar efter din bil. Kasta dem ett i taget.', uses: 3 },
  coconut: { name: 'Kokosnöt', icon: '🥥', desc: 'Skjuts rakt fram, eller bakåt med Z. Studsar mot räcken.' },
  coconut3: { name: 'Tre kokosnötter', icon: '🥥', desc: 'Snurrar runt bilen och skyddar dig. Skjut iväg dem en i taget.', uses: 3 },
  bee: { name: 'Målsökande humla', icon: '🐝', desc: 'Jagar föraren närmast framför dig och smäller till alla runt omkring.' },
  chili: { name: 'Turbochili', icon: '🌶️', desc: 'Ger en fartökning. Ju längre bak du ligger, desto längre varar den.' },
  chili3: { name: 'Tre turbochili', icon: '🌶️', desc: 'Tre fartökningar att använda när du vill.', uses: 3 },
  goldchili: { name: 'Guldchili', icon: '🌟', desc: 'I sju sekunder får du turbo varje gång du trycker.', timed: true },
  shield: { name: 'Bubbelsköld', icon: '🫧', desc: 'Skyddar dig mot en träff.' },
  honey: { name: 'Honungspöl', icon: '🍯', desc: 'Kastas framåt eller släpps bakom dig. Alla som kör i den blir sega.' },
  tornado: { name: 'Virvelvind', icon: '🌪️', desc: 'Far fram längs banan och kastar omkull alla den träffar.' },
  roar: { name: 'Djungelvrål', icon: '📣', desc: 'Ett jättevrål som får alla nära dig att snurra.' },
  comet: { name: 'Kometen', icon: '☄️', desc: 'Du blir en brinnande komet som kör av sig själv i rasande fart och knuffar undan alla. Bara för dem som ligger långt bak.' },
};

/** Stat bars shown in the menu (values about 1–6). */
export function combinedStats(character, vehicle) {
  const wc = CONFIG.weightClasses[character.weight];
  const v = vehicle.stats;
  return {
    speed: v.speed + wc.speed,
    accel: v.accel + wc.accel,
    handling: v.handling + wc.handling,
    weight: v.weight + wc.weight,
    offroad: v.offroad + wc.offroad,
  };
}

/** Turns stat points into the numbers the physics uses. */
export function physicsParams(character, vehicle) {
  const s = combinedStats(character, vehicle);
  const S = CONFIG.stats;
  const val = (k, p) => S[k].base + S[k].perPoint * Math.max(0.5, p);
  return {
    topSpeed: val('topSpeed', s.speed),
    accel: val('accel', s.accel),
    turnRate: val('turnRate', s.handling),
    mass: val('mass', s.weight),
    offroadMul: Math.min(0.85, val('offroad', s.offroad)),
    hover: vehicle.id === 'hover',
  };
}
