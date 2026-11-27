# PLAN – Vilda Varvet

## Mål
Ett kartspel i 3D som körs lokalt i webbläsaren. Man väljer ett påhittat hybriddjur
och ett fordon och tävlar mot sju NPC-förare på tre banor. Det finns föremål att
plocka upp, skjuta och kasta, hinder och hopp, ljudeffekter, musik och en startmeny.

## Beslut
| Område | Val |
|---|---|
| Teknik | HTML/CSS/JavaScript (ES-moduler). Three.js r170 laddas från CDN via importmap. Inget byggsteg |
| Grafik | 3D med mjuka, rundade former: rundade lådor, kapslar, böjda stammar och utjämnade normaler. Djur, fordon, banor och texturer byggs i kod, så det finns inga bild- eller modellfiler. Dekorationerna instansieras så att det kan stå tusentals |
| Språk | UI på svenska, kod och kommentarer på engelska |
| Ljud | Ljudeffekter, djurröster, motorljud och musik syntetiseras med WebAudio. Inga ljudfiler |
| Lagring | Inställningar, rekordtider och pokaler sparas i `localStorage` |
| Tester | Spellogiken (bana, fysik, AI, föremål, hinder, race, Grand Prix) testas med `node --test` |
| Original | Egen titel, egna figurer, föremål, banor och låtar. Samma typ av spel som de klassiska kartspelen, men inget är lånat. Kometen är spelets egen variant av ett "kör av sig själv"-föremål |

## Funktioner
### Menyer
- **Startmeny:** Grand Prix, Enkelt race, Inställningar och Hur man spelar. NPC:erna kör ett demorace i bakgrunden.
- **Välj förare:** 8 djur och 4 fordon. Vald kombination visas i 3D tillsammans med staplar för fart, acceleration, styrning, vikt och terräng.
- **Svårighetsgrad:** Lätt, Medel eller Svår.
- **Välj bana** (bara i enkelt race). Där visas också rekordtiden.
- **Inställningar:** volym för musik och för ljudeffekter, grafikkvalitet (Låg, Mellan, Hög) och automatisk gas.
- **Under racet:** paus med alla instruktioner (kontroller och föremål), resultat, Grand Prix-ställning och en prispall i 3D.

### Djuren (påhittade hybrider)
| Djur | Blandning | Viktklass | Ljud vid omkörning |
|---|---|---|---|
| Krokofant | krokodil + elefant | Tung | Elefanttrumpet och ett krokodilbett |
| Björnfjäril | björn + fjäril | Tung | Morrning och glitter |
| Lamaval | lama + val | Tung | Valsång och ett "pfft" |
| Pingvinhaj | pingvin + haj | Mellan | Två pingvinskrän och ett hajbett |
| Kamelont | kamel + kameleont | Mellan | Kamelmummel och en tungsnärt |
| Ugglekatt | uggla + katt | Lätt | "Ho-ho" och ett mjau |
| Papegojapa | papegoja + apa | Lätt | Apskrik och papegojvissling |
| Kanoshörning | kanin + noshörning | Lätt | Kaninpip och en noshörningsfnysning |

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
| 1 | Djungelleden | Djungel | Bro över floden, vattenfall, lerpölar, hopp, tempelruiner, rullande stenklot, fruktlådor, totempålar och en svamp att studsa på |
| 2 | Norrskensfjället | Snöigt fjäll på natten med norrsken (mitt val) | Hala isfläckar, istunnel, skidhopp, jättesnöboll, snögubbar i vägen, ispelare och en isgejser |
| 3 | Kometkurvan | Rymden | Banan är en åtta med bro, kanter utan räcke (man kan ramla av), hopp över en lucka, lägre gravitation, asteroider, kristaller, flipperstudsare och gravitationsplattor |

Varje bana har fem–sex rader med fem föremålslådor och flera boostplattor.

### Dekorationer
- **Djungel:** palmer, lövträd, jätteträd, bambu, bananplantor, ormbunkar, blommor, svampar (även lysande), mossiga stenar, tikifacklor, papegojor, fjärilar, näckrosor, krokodiler i floden, hyddor på pålar, totempålar, ett vattenfall och en rykande vulkan.
- **Fjäll:** snöiga granar, frostiga björkar, massor av snögubbar, vaggande pingviner, isbjörnar, renar, timmerstugor med rök och ljusslingor, en julgran, lyktor längs vägen, isvalv över sjön, en skidlift och berg.
- **Rymd:** planeter med ringar, moln och månar, två solar, ett svart hål, galaxer, kometer på himlen, asteroider, UFO:n, satelliter, raketer, flytande öar, neonskyltar och en astronaut.
- På alla banor står pilskyltar i de skarpa kurvorna.

### Föremål
Föremålen plockas från tassboxar på banan.

| Föremål | Effekt |
|---|---|
| 🍌 Bananskal | Kastas framåt eller släpps bakom dig. Den som kör på det snurrar runt |
| 🍌 Tre bananskal | Tre bananskal som släpar efter bilen |
| 🥥 Kokosnöt | Skjuts rakt fram eller bakåt och studsar mot räcken |
| 🥥 Tre kokosnötter | Snurrar runt bilen, stoppar träffar och slår till den som kommer nära |
| 🐝 Målsökande humla | Jagar föraren närmast framför dig och smäller till alla runt omkring |
| 🌶️ Turbochili | Fartökning. Ibland får man tre stycken |
| 🌟 Guldchili | Turbo varje gång du trycker, i sju sekunder |
| 🫧 Bubbelsköld | Skyddar mot en träff |
| 🍯 Honungspöl | Kastas framåt eller släpps bakom dig och gör alla som kör i den sega |
| 🌪️ Virvelvind | Far fram längs banan och kastar omkull alla den träffar |
| 📣 Djungelvrål | Får alla nära dig att snurra |
| ☄️ Kometen | Du blir en brinnande komet som kör själv i rasande fart och knuffar undan alla |

**Hjälp till den som ligger efter:** ju längre bak (och ju längre efter ledaren), desto
bättre föremål och desto längre turbo från chili, guldchili och boostplattor. Kometen
kan bara de långt bak få, bara en åt gången och inte under de första 25 sekunderna.
Den som leder får mest försvarsföremål.

### Hinder
| Sort | Vad händer |
|---|---|
| Rullar över vägen (stenklot, snöboll, asteroid) | Du snurrar om du blir träffad |
| Står i vägen (fruktlåda, snögubbe, kristall) | Går sönder och kostar fart. Med turbo eller som komet kör du rakt igenom |
| Pelare (totem, ispelare, flipperstudsare) | Du studsar tillbaka |
| Hoppkudde (svamp, isgejser, gravitationsplatta) | Skickar upp dig i luften och ger lite turbo |

### Körning
- **Drift:** håll Shift i en kurva. Gnistorna byter färg från gul till röd till grön, och när du släpper får du turbo.
- **Startturbo:** gasa precis innan "KÖR!".
- **Banan:** boostplattor, hopp och hoppkuddar. Gräs, snö och lera bromsar, och is är halt.
- **Racet:** 8 förare (du + 7 NPC:er) och 3 varv.

### Ljud och musik
- **Motorn** låter som en bil: tryckpulser från fyra cylindrar spelas i takt med varvtalet, som stiger och sjunker genom fem växlar. Avgaserna smäller när man släpper gasen på högt varv. Närmaste motståndares motor hörs också, från rätt håll.
- **Låtar:** en egen låt till menyn, varje bana och prispallen, i olika tempo, tonart och med olika instrument. På sista varvet går musiken lite fortare.
- **Volym:** separata reglage för musik och ljudeffekter.

### Svårighetsgrader
| | Lätt | Medel | Svår |
|---|---|---|---|
| NPC:ernas fart | Lugn | Nära din | Lika snabb som du |
| Körning | Slarvig, driftar aldrig | Okej, driftar ibland | Ideallinje, driftar för turbo |
| Föremål | Sällan och långsamt | Ibland | Ofta och snabbt |
| Hinder | Kör ofta på dem | Väjer ibland | Väjer nästan alltid |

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
| Mellanslag | Använd föremål / kasta framåt |
| Z | Kasta / skjut bakåt |
| Esc / P | Paus |
| M | Musik av/på |

Handkontroll: styr med spaken eller styrkorset. A/RT gasar, X/LT bromsar, RB driftar, B/LB använder föremål och Y kastar bakåt.

## Struktur
```
index.html              Skärmar (menyer, HUD, paus, resultat) och importmap för Three.js
css/style.css           Stil för menyer och HUD
js/config.js            Balans: fysik, svårighetsgrader, föremål, hinder, poäng
js/data/                Djur, fordon och banor (banorna beskrivs som raksträckor och kurvor)
js/core/                Ren spellogik utan DOM och Three.js, testbar i Node
  math.js                 Vektorer, vinklar, seedad slump
  track.js                Banans geometri: spline, närmaste punkt, underlag, hopp, hinder
  kart.js                 Bilfysik: gas, styrning, drift, turbo, hopp, räcken, kometen
  ai.js                   NPC-förare
  items.js                Föremål: lotteri, projektiler, träffar, hjälp till den som ligger efter
  hazards.js              Hinder: rullande, sönderslagbara och studsande
  race.js                 Ett race: start, varv, placeringar, omkörningar, krockar, mål
  grandprix.js            Poäng och ställning
js/render/              Three.js: scen, banor, dekorationer, modeller, effekter, kamera
js/ui/                  Menyer, HUD och minikarta
js/audio.js             Motorljud, ljudeffekter, djurröster och musik (WebAudio)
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

### Runda 2 – roligare, snyggare och bättre ljud
6. Nya föremål, hjälp till den som ligger efter, hinder, hoppkuddar, fler lådor och boostar, omkörningshändelser, med tester ✅
7. Ny ljudmotor: bilmotor, egna låtar, djurröster, volym för musik och effekter ✅
8. Mellanslag kastar framåt och Z bakåt. Instruktionerna finns i pausmenyn ✅
9. Mjuk grafik (rundade former, jämn ljussättning, miljöljus) och mängder av dekorationer, plus inställning för grafikkvalitet ✅
10. Balansering med simulerade race, test i webbläsaren och README med filöversikt och tekniker ✅

## Möjliga nästa steg
- **Två spelare** på delad skärm.
- **Pekskärmsstyrning** för mobil och surfplatta.
- **Fler banor**, till exempel en vulkan eller ett korallrev. Varje bana är bara en lista med raksträckor och kurvor i `js/data/tracks.js`.
- **Spökbil** som kör ditt bästa varv i tidskörning.
