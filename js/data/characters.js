// The eight made-up hybrid animals. `weight` refers to CONFIG.weightClasses.
// `color` is the main fur/skin colour, `kart` the vehicle paint, `accent` a detail colour.

export const CHARACTERS = [
  {
    id: 'krokofant',
    name: 'Krokofant',
    mix: 'krokodil + elefant',
    weight: 'heavy',
    color: '#5fae4c', kart: '#2f7d3a', accent: '#f2a7b5',
    desc: 'Elefanthuvud på en krokodilkropp. Lugn, stark och nästan omöjlig att knuffa undan.',
  },
  {
    id: 'bjornfjaril',
    name: 'Björnfjäril',
    mix: 'björn + fjäril',
    weight: 'heavy',
    color: '#8a5a33', kart: '#b5446e', accent: '#c77dff',
    desc: 'En gosig björn med glittrande fjärilsvingar som fladdrar i kurvorna.',
  },
  {
    id: 'lamaval',
    name: 'Lamaval',
    mix: 'lama + val',
    weight: 'heavy',
    color: '#3b7dd8', kart: '#1d4e89', accent: '#f4e7cc',
    desc: 'Valkropp med lamahals. Sprutar vatten ur blåshålet när det går som fortast.',
  },
  {
    id: 'pingvinhaj',
    name: 'Pingvinhaj',
    mix: 'pingvin + haj',
    weight: 'medium',
    color: '#2c3d5c', kart: '#f08a24', accent: '#ffb347',
    desc: 'Klädd i frack, med ryggfena och ett brett hajflin.',
  },
  {
    id: 'kamelont',
    name: 'Kamelont',
    mix: 'kamel + kameleont',
    weight: 'medium',
    color: '#2fc4a2', kart: '#d9a520', accent: '#f6c453',
    desc: 'Två pucklar och ögon som tittar åt varsitt håll. Byter färg hela tiden.',
  },
  {
    id: 'ugglekatt',
    name: 'Ugglekatt',
    mix: 'uggla + katt',
    weight: 'light',
    color: '#f0a040', kart: '#6c4ab6', accent: '#ffe066',
    desc: 'Kattöron, stora uggleögon och små vingar. Ser lika bra i mörker som i kurvor.',
  },
  {
    id: 'papegojapa',
    name: 'Papegojapa',
    mix: 'papegoja + apa',
    weight: 'light',
    color: '#e63b2e', kart: '#25a55f', accent: '#3fa7f5',
    desc: 'En apa med papegojhuvud. Pratar oavbrutet och styr gärna med svansen.',
  },
  {
    id: 'kanoshorning',
    name: 'Kanoshörning',
    mix: 'kanin + noshörning',
    weight: 'light',
    color: '#e4e4ec', kart: '#e0457b', accent: '#ff9fbf',
    desc: 'Långa öron, fluffig svans och ett stadigt horn som plogar fram genom kurvorna.',
  },
];

export const characterById = (id) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
