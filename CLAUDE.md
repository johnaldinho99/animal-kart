# CLAUDE.md

Instruktioner för Claude Code i det här repot.

- Ren HTML/CSS/JS med ES-moduler och inget byggsteg. Enda beroendet är Three.js (r170), som laddas från CDN via importmap i `index.html`. Lägg inte till fler beroenden utan att fråga.
- UI-texter på svenska, kod och kommentarer på engelska.
- `js/core/` ska vara fri från DOM, canvas och Three.js så att den går att testa i Node. Rendering ligger i `js/render/`, menyer och HUD i `js/ui/`.
- Spelbalans (fysik, svårighetsgrader, föremål, poäng) hör hemma i `js/config.js`. Djur, fordon och banor ligger i `js/data/`.
- Allt grafiskt och allt ljud genereras i kod. Lägg inte till bild-, modell- eller ljudfiler.
- Allt ska vara eget: inga figurer, föremål, banor eller melodier från andra spel. Låtarna skrivs som noter i `SONGS` i `js/audio.js`.
- Hinder (rullande, sönderslagbara och pelare) ligger i `js/core/hazards.js` och placeras i bandatan. Hoppkuddar är en del av banans underlag (`jumper`).
- Dekorationer byggs i `js/render/decor.js`. Upprepade saker blir prefabs som instansieras (`js/render/build.js`), så att antalet draw calls hålls nere. Unika saker slås ihop med `StaticBatch`.
- Kontroller: Mellanslag använder/kastar framåt och Z kastar bakåt (`input.item` och `input.itemBack`).
- Koordinater: y är uppåt och banorna ligger i x/z-planet. `heading` 0 pekar mot +z och positivt värde svänger åt vänster. `lateral` är positivt åt höger om körriktningen.
- Banorna beskrivs i `js/data/tracks.js` som raksträckor och kurvor. Kontrollera nya banor med `tools/track-preview.html` och `npm test`.
- Kör `npm test` efter ändringar i `js/core/`, `js/config.js` eller `js/data/`, och lägg till tester för nya regler.
- Kör lokalt med `python -m http.server 8000`.
- Felsökning via URL:en: `?quick=<bana>` startar ett race direkt, `?gp` startar ett Grand Prix, `?autopilot` låter AI:n köra din bil och `?speed=N` kör simuleringen N gånger snabbare. `window.__game` ger åtkomst till state och renderer, och `renderer.debugCam = { pos, look }` låser kameran.
- Prestanda: rörliga delar i modellerna markeras med `live()` i `js/render/models.js`. Resten slås ihop per material (`mergeStatic`) för att hålla nere antalet draw calls. Grafikkvaliteten (0–2) styr upplösning, skuggor och hur många dekorationer som byggs (`renderer.setQuality`).
