# PLAN – Vilda Varvet

## Mål
Ett kartspel i 3D som körs lokalt i webbläsaren. Man väljer ett påhittat hybriddjur
och ett fordon och tävlar mot sju NPC-förare på tre banor. Det finns föremål att
plocka upp, skjuta och kasta, ljudeffekter, musik och en startmeny.

## Beslut
| Område | Val |
|---|---|
| Teknik | HTML/CSS/JavaScript (ES-moduler). Three.js r170 laddas från CDN via importmap. Inget byggsteg |
| Grafik | 3D i lågpolygonstil. Djur, fordon, banor och texturer byggs i kod, så det finns inga bild- eller modellfiler |
| Språk | UI på svenska, kod och kommentarer på engelska |
| Ljud | Ljudeffekter och musik syntetiseras med WebAudio. Inga ljudfiler |
| Lagring | Inställningar, rekordtider och pokaler sparas i `localStorage` |
| Tester | Spellogiken (bana, fysik, AI, föremål, race, Grand Prix) testas med `node --test` |
| Original | Egen titel, egna figurer, föremål och banor. Samma typ av spel som de klassiska kartspelen, men inget är lånat |

## Funktioner
### Menyer
- **Startmeny:** Grand Prix, Enkelt race, Inställningar och Hur man spelar. NPC:erna kör ett demorace i bakgrunden.
- **Välj förare:** 8 djur och 4 fordon. Vald kombination visas i 3D tillsammans med staplar för fart, acceleration, styrning, vikt och terräng.
- **Svårighetsgrad:** Lätt, Medel eller Svår.
- **Välj bana** (bara i enkelt race). Där visas också rekordtiden.
- **Under racet:** paus, resultat, Grand Prix-ställning och en prispall i 3D.

### Djuren (påhittade hybrider)
| Djur | Blandning | Viktklass |
|---|---|---|
| Krokofant | krokodil + elefant | Tung |
| Björnfjäril | björn + fjäril | Tung |
| Lamaval | lama + val | Tung |
| Pingvinhaj | pingvin + haj | Mellan |
| Kamelont | kamel + kameleont | Mellan |
| Ugglekatt | uggla + katt | Lätt |
| Papegojapa | papegoja + apa | Lätt |
| Kanoshörning | kanin + noshörning | Lätt |

- **Lätt:** bättre acceleration och styrning, men lägre toppfart och knuffas lätt.
- **Tung:** högre toppfart och tyngd, men sämre acceleration.

### Fordon
| Fordon | Bra på | Sämre på |
|---|---|---|
| Gokart | Allround | – |
| Terrängbuggy | Acceleration och terräng (gräs och snö bromsar mindre) | Styrning |
| Svävare | Styrning och drift | Toppfart och vikt |
| Raketsoffa | Toppfart och vikt | Acceleration |

### Banor (i Grand Prix-ordning)
| # | Bana | Tema | Speciellt |
|---|---|---|---|
| 1 | Djungelleden | Djungel | Bro över floden, lerpölar, ett hopp, tempelruiner och en sjö i mitten |
| 2 | Norrskensfjället | Snöigt fjäll på natten med norrsken (mitt val) | Hala isfläckar, istunnel och slalombacke |
| 3 | Kometkurvan | Rymden | Banan är en åtta med bro, kanter utan räcke (man kan ramla av), hopp över en lucka och lägre gravitation |

### Föremål
Föremålen plockas från tassboxar på banan.

| Föremål | Effekt |
|---|---|
| 🍌 Bananskal | Släpps bakom dig eller kastas framåt. Den som kör på det snurrar runt |
| 🥥 Kokosnöt | Skjuts rakt fram eller bakåt och studsar mot räcken |
| 🐝 Målsökande humla | Jagar föraren närmast framför dig |
| 🌶️ Turbochili | Kort fartökning. Ibland får man tre stycken |
| 🫧 Bubbelsköld | Skyddar mot en träff |
| 🍯 Honungspöl | Släpps bakom dig och gör alla som kör i den sega |
| 🌪️ Virvelvind | Far fram längs banan och kastar omkull alla den träffar |

Den som leder får mest försvarsföremål. De som ligger sist får de starkaste.

### Körning
- **Drift:** håll Shift i en kurva. Gnistorna byter färg från gul till röd till grön, och när du släpper får du turbo.
- **Startturbo:** gasa precis innan "KÖR!".
- **Banan:** boostplattor och hopp. Gräs, snö och lera bromsar, och is är halt.
- **Racet:** 8 förare (du + 7 NPC:er) och 3 varv.

### Svårighetsgrader
| | Lätt | Medel | Svår |
|---|---|---|---|
| NPC:ernas fart | Lugn | Nära din | Lika snabb som du |
| Körning | Slarvig, driftar aldrig | Okej, driftar ibland | Ideallinje, driftar för turbo |
| Föremål | Sällan och långsamt | Ibland | Ofta och snabbt |

### Grand Prix
- 3 race i följd med poängen 10–8–6–5–4–3–2–1.
- Slutställning med prispall för de tre bästa.
- Pokal i guld, silver eller brons sparas per svårighetsgrad.

### Kontroller
| Tangent | Funktion |
|---|---|
| ↑ / W | Gasa |
| ↓ / S | Broms / back |
| ← → / A D | Styr |
| Shift | Drift |
| Mellanslag / E | Använd föremål |
| ↓ + Mellanslag | Kasta åt andra hållet |
| Esc / P | Paus |
| M | Musik av/på |

Handkontroll: styr med spaken eller styrkorset. A/RT gasar, X/LT bromsar, RB driftar och B/LB använder föremål.

## Struktur
```
index.html              Skärmar (menyer, HUD, paus, resultat) och importmap för Three.js
css/style.css           Stil för menyer och HUD
js/config.js            Balans: fysik, svårighetsgrader, föremål, poäng
js/data/                Djur, fordon och banor (banorna beskrivs som raksträckor och kurvor)
js/core/                Ren spellogik utan DOM och Three.js, testbar i Node
  math.js                 Vektorer, vinklar, seedad slump
  track.js                Banans geometri: spline, närmaste punkt, underlag, hopp
  kart.js                 Bilfysik: gas, styrning, drift, turbo, hopp, räcken
  ai.js                   NPC-förare
  items.js                Föremål: lotteri, projektiler, träffar
  race.js                 Ett race: start, varv, placeringar, krockar, mål
  grandprix.js            Poäng och ställning
js/render/              Three.js: scen, banor, djur- och fordonsmodeller, effekter, kamera
js/ui/                  Menyer, HUD och minikarta
js/audio.js             Ljudeffekter och musik (WebAudio)
js/input.js             Tangentbord och handkontroll
js/storage.js           localStorage: inställningar, rekord, pokaler
js/main.js              Spelloop och skärmhantering
tests/                  Enhetstester
tools/track-preview.html  Banorna ritade ovanifrån (utvecklingsverktyg)
```

## Steg
1. PLAN.md, README och projektstruktur ✅
2. Spellogik med tester: bana, fysik, AI, föremål, race och Grand Prix ✅
3. 3D: banor, djur, fordon, effekter och kamera ✅
4. Menyer, HUD, ljud och musik ✅
5. Test i webbläsaren, balansering och push till GitHub ✅

## Möjliga nästa steg
- **Två spelare** på delad skärm.
- **Pekskärmsstyrning** för mobil och surfplatta.
- **Fler banor**, till exempel en vulkan eller ett korallrev. Varje bana är bara en lista med raksträckor och kurvor i `js/data/tracks.js`.
- **Spökbil** som kör ditt bästa varv i tidskörning.
