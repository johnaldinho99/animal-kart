// The three tracks, in Grand Prix order.
//
// Each track is a "turtle" path (see js/core/track.js):
//   { s: 60 }            straight, 60 units
//   { t: 90, r: 40 }     arc, 90 degrees with radius 40 (positive = left, negative = right)
// Optional per segment:
//   y / w                height / half width at the end of the segment (smoothly interpolated)
//   edge, left, right    'wall' (default) or 'void' (no railing – you can fall off)
//   shoulder             off-road width between the road edge and the railing
//   items                item box rows at these fractions of the segment
//   boost                boost pads { at, lat, len, w }
//   ramp                 jump ramp { at, len, h }
//   gap                  hole in the road { at, len } (needs a ramp before it)
//   ice / mud            surface patches { at, len, lat, w }
//   jumper               jump pad that launches you into the air { at, lat, w, len }
//   roller               obstacle rolling across the road and back { at, period, phase }
//   block                obstacles that break when you hit them [{ at, lat }]
//   bumper               solid posts that bounce you away [{ at, lat, r }]
//   prop                 decoration the renderer places along the segment
// `at` is a fraction of the segment, `len` and `lat` are in world units.
// Each item row has five boxes across the road.

export const TRACKS = [
  {
    id: 'jungle',
    name: 'Djungelleden',
    theme: 'jungle',
    desc: 'Genom regnskogen, förbi tempelruinerna och över floden. Se upp för lerpölarna!',
    width: 9,
    shoulder: 6,
    scale: 1.15,
    path: [
      { s: 80, items: 0.75 },
      { t: 90, r: 46, y: 0, bumper: [{ at: 0.5, lat: -6 }] },
      { s: 60, y: 5, boost: { at: 0.35 }, items: 0.85 },
      { t: 50, r: 40 },
      { t: -50, r: 40 },
      { s: 40, y: 7, prop: { type: 'ruins', at: 0.5 }, roller: { at: 0.55, period: 4.6 } },
      { t: 180, r: 30 },
      { s: 50, y: 4, items: 0.4, block: [{ at: 0.72, lat: -5 }, { at: 0.8, lat: 1 }, { at: 0.88, lat: 6 }] },
      { t: -90, r: 40, y: 2 },
      { s: 55, y: 1.5, shoulder: 0.8, prop: 'bridge', boost: { at: 0.45 } },
      { t: -50, r: 50 },
      { t: 50, r: 50, mud: [{ at: 0.4, len: 18, lat: 5, w: 3.5 }] },
      { s: 30, items: 0.75, jumper: { at: 0.2, lat: -3.5 } },
      { t: 90, r: 34, mud: [{ at: 0.15, len: 28, lat: -6, w: 3.5 }] },
      { s: 70, y: 0, boost: { at: 0.16, lat: 3 }, ramp: { at: 0.45, len: 12, h: 2.6 }, block: [{ at: 0.86, lat: -4 }, { at: 0.86, lat: 4 }] },
      { t: 90, r: 40, items: 0.5 },
      { close: true },
    ],
  },
  {
    id: 'arctic',
    name: 'Norrskensfjället',
    theme: 'arctic',
    desc: 'Uppför fjället, genom istunneln och ned i slalombacken under norrskenet. Isen är hal!',
    width: 9,
    shoulder: 5,
    scale: 1.15,
    path: [
      { s: 90, items: 0.7, prop: { type: 'igloos', at: 0.15 } },
      { t: -90, r: 55, y: 0 },
      { s: 60, y: 6, block: [{ at: 0.18, lat: -4.5 }, { at: 0.26, lat: 3.5 }], boost: { at: 0.55 }, items: 0.9 },
      { t: -45, r: 40 },
      { t: 45, r: 40, y: 11 },
      { s: 50, y: 14, w: 8, shoulder: 0.8, prop: 'tunnel' },
      { t: -90, r: 36, y: 13 },
      { s: 40, y: 12, roller: { at: 0.2, period: 4.2 }, items: 0.7 },
      { t: 50, r: 34, ice: [{ at: 0.3, len: 22, lat: 2, w: 6 }] },
      { t: -70, r: 34, y: 9, bumper: [{ at: 0.5, lat: 0 }] },
      { t: 50, r: 34, ice: [{ at: 0.2, len: 22, lat: -3, w: 6 }] },
      { t: -30, r: 50, y: 6 },
      { s: 60, y: 4, boost: { at: 0.25 }, ramp: { at: 0.55, len: 14, h: 3 }, prop: { type: 'skijump', at: 0.55 } },
      { s: 30, y: 0, items: 0.6 },
      { t: -90, r: 45, items: 0.5 },
      { s: 40, ice: [{ at: 0.1, len: 40, w: 20 }], prop: 'lake', block: [{ at: 0.3, lat: -6 }, { at: 0.55, lat: 5 }, { at: 0.8, lat: -1 }] },
      { t: -60, r: 60, ice: [{ at: 0, len: 40, w: 20 }] },
      { t: 60, r: 40 },
      { s: 30, jumper: { at: 0.25, lat: 0, w: 3 }, boost: { at: 0.75, lat: -4 } },
      { t: -90, r: 40 },
      { close: true },
    ],
  },
  {
    id: 'space',
    name: 'Kometkurvan',
    theme: 'space',
    desc: 'En åtta bland planeterna med bro, hopp över en lucka och kanter utan räcke. Gravitationen är lägre här.',
    width: 9,
    shoulder: 1.2,
    gravity: 0.65,
    startHeading: 45,
    scale: 1.2,
    // A figure eight: the two diagonals cross at the end of segment 0 / segment 7,
    // where the second one runs on a bridge 10 units higher.
    path: [
      { s: 100, y: 0, edge: 'void', bumper: [{ at: 0.3, lat: 0 }], items: 0.6 },
      { s: 100, y: 0, edge: 'void', jumper: { at: 0.15, lat: 0, w: 3 }, boost: { at: 0.55 } },
      { t: -90, r: 55, y: 4 },
      { s: 50, y: 7, edge: 'void', boost: { at: 0.5, lat: -4 }, items: 0.85 },
      { t: -90, r: 50, y: 9 },
      { s: 50, y: 10, roller: { at: 0.75, period: 4.4 }, block: [{ at: 0.2, lat: -5 }, { at: 0.2, lat: 0 }, { at: 0.2, lat: 5 }], items: 0.45 },
      { t: -90, r: 55, y: 10 },
      { s: 100, y: 10, edge: 'void', prop: { type: 'rings', at: 0.3 }, bumper: [{ at: 0.55, lat: -4.5 }, { at: 0.7, lat: 4.5 }], boost: { at: 0.88, lat: 0 } },
      { s: 100, y: 10, edge: 'void', jumper: { at: 0.12, lat: 0, w: 3 }, items: 0.45, roller: { at: 0.75, period: 4.8, phase: 1.5 } },
      { t: 90, r: 55, y: 8 },
      { s: 50, y: 4, edge: 'void', ramp: { at: 0.3, len: 14, h: 2.6 }, gap: { at: 0.6, len: 10 } },
      { t: 90, r: 50, y: 2 },
      { s: 50, boost: { at: 0.5, lat: 4 }, items: 0.85 },
      { t: 90, r: 55, y: 0 },
    ],
  },
];

export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
export const GP_ORDER = ['jungle', 'arctic', 'space'];
