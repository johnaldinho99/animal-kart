# 🏁 Vilda Varvet

Vilda Varvet är ett kartspel i 3D som körs i webbläsaren. Du väljer ett påhittat
hybriddjur, till exempel Krokofant, Pingvinhaj eller Ugglekatt, och ett fordon. Sedan
tävlar du mot sju NPC-förare på tre banor: en djungel, ett snöigt fjäll med norrsken
och en bana ute i rymden. Längs vägen finns föremålslådor, boostplattor, hoppkuddar och
hinder. Föremålen kan du skjuta, kasta framåt eller släppa bakom dig.

Menyn och varje bana har en egen låt. Varje djur har ett eget ljud som hörs när det kör
om någon, och motorn låter som en riktig bil som växlar upp. Musik och ljudeffekter har
var sitt volymreglage.

Ingen installation behövs. Spelet är skrivet i ren HTML, CSS och JavaScript, och det
enda biblioteket är Three.js, som laddas från nätet. Alla figurer, banor, texturer,
ljud och all musik skapas i koden. Det finns inga bild-, modell- eller ljudfiler.

## Starta

ES-moduler kräver att sidan serveras över http och inte öppnas som `file://`. Kör det
här i projektmappen:

```powershell
python -m http.server 8000
```

Öppna sedan <http://localhost:8000>. Datorn behöver vara uppkopplad första gången så
att Three.js kan laddas från CDN. Om spelet hackar kan du sänka **Grafik** under
Inställningar.

## Så spelar du

| Tangent | Funktion |
|---|---|
| ↑ / W | Gasa |
| ↓ / S | Broms / back |
| ← → / A D | Styr |
| Shift | Drift (håll i kurvan, släpp för turbo) |
| Mellanslag | Använd föremål / kasta framåt |
| Z | Kasta / skjut bakåt |
| Esc / P | Paus. I pausmenyn finns också alla instruktioner |
| M | Musik av/på |

Det går också att spela med handkontroll: styr med spaken, A/RT gasar, X/LT bromsar,
RB driftar, B/LB använder föremål och Y kastar bakåt.

**Drift:** håll Shift genom en kurva. Gnistorna går från gul till röd till grön, och
ju längre du driftar, desto längre turbo får du när du släpper. Gasar du precis innan
"KÖR!" får du dessutom en **startturbo**.

### Föremål

Föremålen ligger i tassboxar på banan, fem i varje rad.

| Föremål | Effekt |
|---|---|
| 🍌 Bananskal | Kastas framåt eller släpps bakom dig. Den som kör på det snurrar |
| 🍌 Tre bananskal | Tre bananskal som släpar efter bilen. Används ett i taget |
| 🥥 Kokosnöt | Skjuts rakt fram eller bakåt och studsar mot räcken och pelare |
| 🥥 Tre kokosnötter | Snurrar runt bilen, stoppar träffar och slår till den som kommer för nära. Kan skjutas iväg en i taget |
| 🐝 Målsökande humla | Jagar föraren närmast framför dig och smäller till alla runt omkring |
| 🌶️ Turbochili | Fartökning. Ibland får man tre stycken |
| 🌟 Guldchili | I sju sekunder får du turbo varje gång du trycker |
| 🫧 Bubbelsköld | Skyddar mot en träff |
| 🍯 Honungspöl | Kastas framåt eller släpps bakom dig. Alla som kör i den blir sega |
| 🌪️ Virvelvind | Far fram längs banan och kastar omkull alla den träffar |
| 📣 Djungelvrål | Ett jättevrål som får alla runt omkring dig att snurra |
| ☄️ Kometen | Du blir en brinnande komet som kör av sig själv i rasande fart och knuffar undan alla i vägen |

**Ligger du efter blir det lättare.** Ju längre bak du ligger, och ju längre efter
ledaren du är, desto bättre föremål får du ur lådorna och desto längre varar turbon från
chili, guldchili och boostplattor. Kometen får bara de som ligger långt bak, och bara en
i taget. Den som leder får mest försvarsföremål.

### Hinder och hopp

| Sort | Djungelleden | Norrskensfjället | Kometkurvan | Vad händer |
|---|---|---|---|---|
| Rullar över vägen | Stenklot | Jättesnöboll | Asteroid | Du snurrar om du blir träffad |
| Står i vägen | Fruktlådor | Snögubbar | Kristaller | Går sönder och kostar fart. Med turbo kör du rakt igenom |
| Pelare | Totempåle | Ispelare | Flipperstudsare | Du studsar tillbaka |
| Hoppkudde | Jättesvamp | Isgejser | Gravitationsplatta | Skickar upp dig i luften och ger lite turbo |

### Djur och fordon

Djuren finns i tre viktklasser. **Lätta** djur accelererar och svänger bättre, **tunga**
har högre toppfart och knuffar undan andra. Fordonet påverkar också egenskaperna:
**Gokarten** är allround, **terrängbuggyn** tappar minst fart i gräs och snö,
**svävaren** styr och driftar bäst och **raketsoffan** har högst toppfart men
accelererar långsamt.

### Banor och lägen

| # | Bana | Tema |
|---|---|---|
| 1 | Djungelleden | Djungel med flod, vattenfall, lerpölar, tempelruiner och en vulkan i fjärran |
| 2 | Norrskensfjället | Snöigt fjäll på natten med norrsken, istunnel, skidhopp, hal is, pingviner och snögubbar |
| 3 | Kometkurvan | Rymden. Banan är en åtta bland planeter, UFO:n och flytande öar, med kanter utan räcke och lägre gravitation |

- **Grand Prix** kör alla tre banorna i ordning med poängen 10–8–6–5–4–3–2–1. De tre
  bästa hamnar på prispallen, och din bästa pokal sparas per svårighetsgrad.
- **Enkelt race** kör en valfri bana. Rekordtiden sparas.
- **Svårighetsgraden** (Lätt, Medel eller Svår) styr hur snabbt och smart NPC:erna kör,
  hur ofta de använder föremål och hur bra de väjer för hinder.

## Tekniker, språk och API:er

### Språk

- **JavaScript** (ES-moduler) för spellogik, grafik, ljud och gränssnitt.
- **HTML** och **CSS** för menyer, HUD och layout.
- **GLSL**, språket för grafikkortets shaders, i några små egna shaders för himlen,
  norrskenet och partiklarna.
- **Python** används bara för att starta en enkel lokal webbserver.

### Bibliotek

- **Three.js r170** är en 3D-motor ovanpå WebGL. Den laddas från jsDelivr via en
  importmap i `index.html` och är spelets enda beroende.
- Inga byggverktyg och inga npm-paket i själva spelet.

### Webbläsarens API:er

| API | Används till |
|---|---|
| WebGL (via Three.js) | All 3D-grafik: banor, djur, skuggor, partiklar och miljöljus |
| Web Audio API | Allt ljud. Motorn byggs av tryckpulser genom distorsion och filter. Musiken spelas av oscillatorer med filter, eko och efterklang. Dessutom ljudeffekter och djurens röster |
| Canvas 2D | Texturer som ritas i koden (väg, bark, planeter, skyltar), minikartan och banbilderna i menyn |
| Gamepad API | Handkontroll |
| Tangentbordshändelser | Styrning och menynavigering |
| Web Storage (`localStorage`) | Inställningar, rekordtider och pokaler |
| Page Visibility API | Pausar spelet när fliken döljs |
| `requestAnimationFrame` | Spelloopen, en gång per bildruta |
| ES-moduler och import maps | Laddar koden och Three.js utan byggsteg |

### Utvecklingsverktyg

- **Node.js** och dess inbyggda testrunner (`node --test`) kör enhetstesterna.
- **npm-skript** i `package.json` startar servern och testerna.
- Under utvecklingen kördes spelet automatiskt i **headless Chrome** för att ta
  skärmdumpar och mäta ljudnivåer. Det verktyget ingår inte i repot.

## Hur koden hänger ihop

- **`js/core/`** innehåller spelets regler: ren logik utan grafik, så den går att testa i
  Node. Racet räknas i fasta steg (120 per sekund) och skickar ut händelser, till
  exempel `hit`, `overtake` och `boxPickup`.
- **`js/main.js`** läser tangentbord och handkontroll och stegar racet. Händelserna
  skickas vidare till ljudet (`js/audio.js`), HUD:en (`js/ui/`) och grafiken
  (`js/render/`).
- **Grafiken** läser racets tillstånd varje bildruta och interpolerar mellan stegen så att
  rörelserna blir mjuka. Den ändrar aldrig spellogiken.
- **Allt innehåll genereras.** Banorna beskrivs som raksträckor och kurvor, och modellerna
  byggs av rundade grundformer. Dekorationerna ritas med instansiering, så det kan stå
  tusentals träd och snögubbar utan att det blir segt.

## Filerna i repot

| Fil | Vad den gör |
|---|---|
| `index.html` | Alla skärmar (start, val, svårighet, bana, paus, resultat, prispall, inställningar, hjälp), HUD:en och importmap för Three.js |
| `css/style.css` | Utseendet på menyer och HUD |
| `js/main.js` | Startpunkten: spelloop, skärmflöde (enkelt race, Grand Prix, prispall) och kopplingen mellan logik, grafik, HUD och ljud |
| `js/config.js` | All spelbalans: fysik, svårighetsgrader, föremål och odds, hjälp till den som ligger efter, hinder och poäng. Även föremålens namn och beskrivningar |
| `js/input.js` | Tangentbord och handkontroll |
| `js/audio.js` | Ljudmotorn: motorljud, ljudeffekter, djurens röster och låtarna, som är skrivna som noter direkt i koden |
| `js/storage.js` | Sparar inställningar, rekord och pokaler |
| `js/data/characters.js` | De åtta hybriddjuren |
| `js/data/vehicles.js` | De fyra fordonen |
| `js/data/tracks.js` | De tre banorna: kurvor, höjder, lådor, boostar, hopp, hinder och rekvisita |
| `js/core/math.js` | Små matematikhjälpare och en slumpgenerator som ger samma resultat varje gång |
| `js/core/track.js` | Banans geometri: kurvan, närmaste punkt, underlag, hopp, luckor, hinder och hoppkuddar |
| `js/core/kart.js` | Bilfysik: gas, styrning, drift, turbo, hopp, räcken, träffar och kometen |
| `js/core/items.js` | Lådorna, föremålslotteriet, föremålen ute på banan och hjälpen till den som ligger efter |
| `js/core/hazards.js` | Hindren: det som rullar över vägen, det som går sönder och pelarna man studsar mot |
| `js/core/ai.js` | NPC-förarna: körlinje, drift, att väja för hinder och använda föremål |
| `js/core/race.js` | Ett race: start, nedräkning, varv, placeringar, omkörningar och resultat |
| `js/core/grandprix.js` | Poäng och ställning i Grand Prix |
| `js/render/scene.js` | Renderaren: kameror, karter, föremål och hinder på banan, menyvisningen och prispallen |
| `js/render/world.js` | Bygger banan i 3D: väg, räcken, terräng, vatten, himmel och rekvisita |
| `js/render/decor.js` | Dekorationerna runt banorna: träd, blommor, djur, hus, planeter, UFO:n och mycket mer |
| `js/render/build.js` | Hjälpfunktioner för att slå ihop och instansiera många föremål billigt |
| `js/render/models.js` | Djuren, fordonen, föremålen och hindren, byggda av rundade grundformer |
| `js/render/materials.js` | Material, mjuka geometrier och texturer som ritas med Canvas |
| `js/render/effects.js` | Partikeleffekter: gnistor, eld, rök, konfetti och chockvåg |
| `js/ui/hud.js` | HUD:en under racet och minikartan |
| `js/ui/menus.js` | Skärmbyten och navigering med tangentbord och handkontroll |
| `tests/` | Enhetstester för bana, fysik, föremål, hinder, AI, race och Grand Prix |
| `tools/track-preview.html` | Visar banorna ovanifrån (utvecklingsverktyg) |
| `PLAN.md` | Planen och besluten bakom spelet |
| `CLAUDE.md` | Instruktioner för Claude Code i det här repot |
| `package.json` | npm-skript för att starta servern och köra testerna |

## Tester

Spellogiken testas med Nodes inbyggda testrunner. Testerna täcker banor, fysik, AI,
föremål, hinder, race och Grand Prix. De simulerar också hela race med bara NPC:er på
alla banor och svårighetsgrader:

```powershell
npm test
```

Vill du justera balansen, till exempel fart, föremålens odds eller NPC:ernas nivå, ändrar
du i `js/config.js`. Banorna beskrivs som raksträckor och kurvor i `js/data/tracks.js`.
Öppna <http://localhost:8000/tools/track-preview.html> för att se dem ovanifrån.

## Hur det byggdes

Byggt med Claude Code i VS Code.

| | Första versionen (26 nov 2026) | Förbättringar (27 nov 2026) |
|---|---|---|
| Vad | Hela spelet: tre banor, åtta djur, fyra fordon, föremål, NPC:er, Grand Prix, ljud och menyer | Nytt motorljud, volymreglage, egen låt till menyn och varje bana, instruktioner i pausmenyn, Mellanslag/Z för att kasta, mjukare grafik, fler lådor, boostar och hinder, nya föremål (bland annat Kometen), bättre föremål för den som ligger efter, ett ljud per djur vid omkörning och mängder av nya dekorationer |
| Tid | Cirka 2 h 20 min (20:20–22:40, enligt commit-tider) | Cirka 2 h (00:03–02:05, enligt sessionens tidsstämplar) |
| Testning | 56 enhetstester i Node. Automatiska körningar i headless Chrome av alla tre banorna och ett helt Grand Prix, med granskade skärmdumpar | 71 enhetstester i Node. Automatiska körningar i headless Chrome av alla banor, hinder, effekter och menyer och ett helt Grand Prix. Alla ljud och låtar renderades offline och mättes |
| Tokens / kostnad | Ej uppmätt, abonnemanget visar ingen token- eller kostnadsrapport | Ej uppmätt |
