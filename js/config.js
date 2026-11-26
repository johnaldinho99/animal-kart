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
    boxRespawn: 2.6,
    boxRadius: 2.1,
    rouletteTime: 1.2,
    spinTime: 1.1,
    spinKeep: 0.3,        // share of speed kept when you get hit
    hitInvuln: 1.3,
    banana: { radius: 1.15, life: 60, throwSpeed: 30, throwUp: 9, dropBack: 2.8 },
    coconut: { radius: 0.85, speed: 56, life: 5.5, bounces: 5, armTime: 0.3 },
    bee: { radius: 0.95, speed: 60, life: 11, homeDist: 34, turnRate: 5, height: 1.4 },
    chili: { time: 1.5, power: 1.42 },
    shield: { time: 12 },
    honey: { radius: 2.9, life: 16, slowTime: 1.5, speedMul: 0.42, dropBack: 4 },
    tornado: { radius: 3.2, speed: 52, life: 8, spinTime: 1.7, launch: 11, sway: 0.65 },
    // Odds by rank (rank / racers). The leader gets defence, the back gets the big stuff.
    odds: [
      { upTo: 0.13, weights: { banana: 34, coconut: 24, honey: 20, shield: 16, chili: 6 } },
      { upTo: 0.38, weights: { banana: 18, coconut: 26, bee: 14, honey: 14, shield: 10, chili: 18 } },
      { upTo: 0.63, weights: { banana: 8, coconut: 20, bee: 22, honey: 8, shield: 8, chili: 22, chili3: 7, tornado: 5 } },
      { upTo: 1.01, weights: { coconut: 10, bee: 24, chili: 18, chili3: 22, shield: 6, tornado: 20 } },
    ],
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
      speed: 0.94, accel: 0.96,
      steerNoise: 0.09, lineSkill: 0.6,
      drift: 0.55, driftTier: 1,
      itemUse: 0.75, reaction: [0.8, 1.9],
      avoid: 0.55, seekBoxes: 0.6,
      rubber: { behind: 0.08, ahead: 0.04 },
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

export const ITEM_INFO = {
  banana: { name: 'Bananskal', icon: '🍌', desc: 'Släpps bakom dig, eller kastas framåt med ↓. Den som kör på det snurrar.' },
  coconut: { name: 'Kokosnöt', icon: '🥥', desc: 'Skjuts rakt fram, eller bakåt med ↓. Studsar mot räcken.' },
  bee: { name: 'Målsökande humla', icon: '🐝', desc: 'Jagar föraren närmast framför dig.' },
  chili: { name: 'Turbochili', icon: '🌶️', desc: 'Ger en kort fartökning.' },
  chili3: { name: 'Tre turbochili', icon: '🌶️', desc: 'Tre fartökningar att använda när du vill.', uses: 3 },
  shield: { name: 'Bubbelsköld', icon: '🫧', desc: 'Skyddar dig mot en träff.' },
  honey: { name: 'Honungspöl', icon: '🍯', desc: 'Släpps bakom dig och gör alla som kör i den sega.' },
  tornado: { name: 'Virvelvind', icon: '🌪️', desc: 'Far fram längs banan och kastar omkull alla den träffar.' },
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
