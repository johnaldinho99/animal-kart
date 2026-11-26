// The four vehicles. Stats are points on a 1–5 scale (see CONFIG.stats).

export const VEHICLES = [
  {
    id: 'kart',
    name: 'Gokart',
    desc: 'Allround. Bra på allt, bäst på inget.',
    stats: { speed: 3, accel: 3, handling: 3, weight: 3, offroad: 3 },
  },
  {
    id: 'buggy',
    name: 'Terrängbuggy',
    desc: 'Rivstartar och tappar minst fart i gräs, snö och lera.',
    stats: { speed: 2.75, accel: 4, handling: 2, weight: 3, offroad: 5 },
  },
  {
    id: 'hover',
    name: 'Svävare',
    desc: 'Glider på en luftkudde. Styr och driftar bäst, men är lätt att knuffa.',
    stats: { speed: 2.5, accel: 3.5, handling: 5, weight: 1.5, offroad: 3.5 },
  },
  {
    id: 'sofa',
    name: 'Raketsoffa',
    desc: 'En soffa med raketmotorer. Högst toppfart, men tar tid att komma upp i fart.',
    stats: { speed: 4.5, accel: 1.5, handling: 2, weight: 4.5, offroad: 2 },
  },
];

export const vehicleById = (id) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
