# 🏁 Vilda Varvet

Vilda Varvet är ett kartspel i 3D som körs i webbläsaren. Du väljer ett påhittat
hybriddjur, till exempel Krokofant, Pingvinhaj eller Ugglekatt, och ett fordon. Sedan
tävlar du mot sju NPC-förare på tre banor: en djungel, ett snöigt fjäll med norrsken
och en bana ute i rymden. På vägen plockar du upp föremål som du kan skjuta och kasta.
Spelet har ljudeffekter, musik och en startmeny.

Ingen installation behövs. Spelet är skrivet i ren HTML, CSS och JavaScript, och det
enda biblioteket är Three.js, som laddas från nätet. Alla figurer, banor och ljud
skapas i koden.

## Starta

ES-moduler kräver att sidan serveras över http och inte öppnas som `file://`. Kör det
här i projektmappen:

```powershell
python -m http.server 8000
```

Öppna sedan <http://localhost:8000>. Datorn behöver vara uppkopplad första gången så
att Three.js kan laddas från CDN.

## Så spelar du

| Tangent | Funktion |
|---|---|
| ↑ / W | Gasa |
| ↓ / S | Broms / back |
| ← → / A D | Styr |
| Shift | Drift (håll i kurvan, släpp för turbo) |
| Mellanslag / E | Använd föremål |
| ↓ + Mellanslag | Kasta åt andra hållet |
| Esc / P | Paus |
| M | Musik av/på |

Det går också att spela med handkontroll: styr med spaken, A/RT gasar, X/LT bromsar,
RB driftar och B/LB använder föremål.

**Drift:** håll Shift genom en kurva. Gnistorna går från gul till röd till grön, och
ju längre du driftar, desto längre turbo får du när du släpper. Gasar du precis innan
"KÖR!" får du dessutom en **startturbo**.

### Föremål

Föremålen ligger i tassboxar på banan.

| Föremål | Effekt |
|---|---|
| 🍌 Bananskal | Släpps bakom dig eller kastas framåt. Den som kör på det snurrar |
| 🥥 Kokosnöt | Skjuts rakt fram eller bakåt och studsar mot räcken |
| 🐝 Målsökande humla | Jagar föraren närmast framför dig |
| 🌶️ Turbochili | Kort fartökning. Ibland får man tre stycken |
| 🫧 Bubbelsköld | Skyddar mot en träff |
| 🍯 Honungspöl | Gör alla som kör i den sega |
| 🌪️ Virvelvind | Far fram längs banan och kastar omkull alla den träffar |

Den som leder får mest försvarsföremål, och de som ligger sist får de starkaste.

### Djur och fordon

Djuren finns i tre viktklasser. **Lätta** djur accelererar och svänger bättre, **tunga**
har högre toppfart och knuffar undan andra. Fordonet påverkar också egenskaperna:
**Gokarten** är allround, **terrängbuggyn** tappar minst fart i gräs och snö,
**svävaren** styr och driftar bäst och **raketsoffan** har högst toppfart men
accelererar långsamt.

### Banor och lägen

| # | Bana | Tema |
|---|---|---|
| 1 | Djungelleden | Djungel med flod, lerpölar och tempelruiner |
| 2 | Norrskensfjället | Snöigt fjäll på natten med norrsken, hal is och istunnel |
| 3 | Kometkurvan | Rymden. Banan är en åtta med kanter utan räcke och lägre gravitation |

- **Grand Prix** kör alla tre banorna i ordning med poängen 10–8–6–5–4–3–2–1. De tre
  bästa hamnar på prispallen, och din bästa pokal sparas per svårighetsgrad.
- **Enkelt race** kör en valfri bana. Rekordtiden sparas.
- **Svårighetsgraden** (Lätt, Medel eller Svår) styr hur snabbt och smart NPC:erna kör
  och hur ofta de använder föremål.

## Tester

Spellogiken i `js/core/` är skild från grafiken och testas med Nodes inbyggda
testrunner. Testerna täcker banor, fysik, AI, föremål, race och Grand Prix, och de
simulerar också hela race med bara NPC:er:

```powershell
npm test
```

## Struktur

```
index.html          Skärmar och importmap för Three.js
css/style.css       Stil för menyer och HUD
js/config.js        Balans: fysik, svårighetsgrader, föremål, poäng
js/data/            Djur, fordon och banor
js/core/            Ren spellogik (ingen DOM, ingen Three.js)
js/render/          3D-grafik: banor, modeller, effekter, kamera
js/ui/              Menyer, HUD, minikarta
js/audio.js         Syntetiserade ljudeffekter och musik
js/input.js         Tangentbord och handkontroll
js/storage.js       Inställningar, rekord och pokaler
js/main.js          Spelloop och skärmhantering
tests/              Enhetstester
tools/              Förhandsvisning av banorna ovanifrån
```

Vill du justera balansen, till exempel fart, drift, föremål eller NPC:ernas nivå,
ändrar du i `js/config.js`. Banorna beskrivs som raksträckor och kurvor i
`js/data/tracks.js`. Öppna <http://localhost:8000/tools/track-preview.html> för att
se alla banor ovanifrån.

## Hur det byggdes

Byggt med Claude Code i VS Code (26 nov 2026).

| | |
|---|---|
| Tid | Cirka 2 h 20 min från svar på kontrollfrågorna till pushad kod (20:20–22:40, enligt commit-tider) |
| Testning | 56 enhetstester i Node. Dessutom automatiska körningar i headless Chrome, där alla tre banorna och ett helt Grand Prix kördes med autopilot och skärmdumparna granskades |
| Tokens / kostnad | Ej uppmätt – abonnemanget visar ingen token- eller kostnadsrapport |
