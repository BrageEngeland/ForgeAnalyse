# PROGRESS – ForgeAnalyse 4.0

Sist oppdatert: 2026-12-17 kveld. Branch: `claude/forgeanalyse-v4`, PR #1. Pushes fra brukerens Terminal (agentmiljøet har ikke push-tilgang).

## Gjeldende status

P0 og P1 er implementert og kjørt live på brukerens Mac: forge-runde med automatisk Equip/Sell, pets-sjekk, mount-sjekk, avlesning av Tech Tree og klikk-hjelper i flash-modus. P2 (dokumentasjon, faner) er oppdatert.

## Gap-analyse (utgangspunkt 3.1)

| Område | 3.1 | Nå |
|---|---|---|
| Beregningsmodell | I main.js, ikke testbar | `src/engine.js`, identiske tall for utstyr (paritet testet) |
| Profiler | Fast 50/50 | Balansert / Maks DPS / Maks overlevelse / Egne vekter |
| Pet-level | Ignorert (feil: Lv 44 slo Lv 1 på grunnverdier) | Sammenligning på samme level, nå vs. potensial, slå-sammen-råd |
| Level-avlesning | Nei | «Lv. N» leses fra kortet og kontrolleres mot tallene (7/7 ekte kort) |
| Navn/rarity | Nei | Leses fra tittelen (metningsmaske) og matches mot katalog |
| Inventar | gear[12] + pool uten ID | ID per kort, kind/species/rarity/level, logg, flerstegs angre, eksport/import, duplikatsjekk |
| Dedupe av egg | Signatur på tall | Signatur med navn og level + «sett før»-register |
| UI | 4 faner, valg av fane før avlesning | Forge, Pets, Mount, Utstyrt, Tech Tree med autodeteksjon |
| Minivindu | Råd + hint | + DPS-, Health- og samlet endring |
| Automatisering | Ingen | `tools/forge_clicker.py` + forge-runde, pets/mount-sjekk og Tech Tree-lesing |
| Tester | Ingen | 51 enhetstester + E2E i Chrome |

## Fullført

- [x] Felles motor med paritetstest mot den gamle modellen (diff 0)
- [x] Spilldata med kilder; vekst og mastery verifisert mot spillet
- [x] Level-normalisering, levelberegning ut fra viste tall, XP/slå sammen
- [x] analyzeCompanion: BYTT/SELG/USIKKER/I BRUK, beste plass, helteam-optimalisering
- [x] Genie-regresjon: Lv 44 gir SELG (−2,8 % ved Lv 44 med dagens build; brukeren husket ca. −2,7 %)
- [x] Inventory-modul, migrering av gamle data (backup i `forge.local.v2.backup`)
- [x] OCR av tittel og level, kryssjekk og confidence; ukjent type gir USIKKER
- [x] Startprofil = ekte build lest fra spillet 17.12
- [x] Inventar-fane, profilvelger, minivindu, forenklet side, ny hjelpetekst
- [x] Klikk-hjelper (selvtest OK på Linux)

## Lagt til etter første versjon (17.12, testet live med brukeren)

- [x] Klikk-hjelper: flash-modus (bakgrunnsklikk via PID virker ikke mot iPad-appen), dekningssjekk, egen grense for navigasjon, pets/mount-sjekker telles ikke mot `--max`
- [x] Forge-runde: Auto → Start → vent til brettet er fullt → Sell/Equip → på nytt. Start trykkes også når Auto Forge-vinduet står åpent. Offline Reward hentes
- [x] Våpen: navnet leses fra kortet, melee/ranged fra våpenlisten på forgemaster.pro (78 våpen)
- [x] Pets/Mount-sjekk: rarity fra rutefarge (fargetone), stopp ved beste −2, egg hoppes over, failsafe på rarity fra tallene, scroll målt i full farge (ingen rader hoppes over), plass i listen huskes for byttene
- [x] Bytt fra et åpent pet/mount-kort som sier BYTT
- [x] Tech Tree lest fra spillet (nivåer og potions), uten å trykke på noder
- [x] Faner: Forge, Pets, Mount, Utstyrt, Tech Tree
- [x] Ytelse: forge-sammenligning med ~80 pets/mounts 2,5 s → 20 ms (redusert lagpool)
- [x] Tilfeldig pause 0,7–1,2 s før Sell/Equip/Remove

## Pågående / gjenstår

1. Et forge-kort ble ikke lest live (Cardigan med «-2.51% Skill Cooldown» under «You Died»). Det samme bildet leses riktig offline. Toleransen er økt, og appen prøver nå 5 ganger før den stopper med beskjed. Trenger Debug-linjene («ingen avgjørelse») hvis det skjer igjen.
2. Tech Tree: noden som forskes på akkurat nå er ikke testet. Uleste noder beholder gammel verdi.
3. Gear leses ikke fra utstyrspopupene på hjemskjermen. Det synkes via forge-sammenligningene.
4. Mount-sammenslåing/XP: ingen pålitelige data, så det gis ikke slå-sammen-råd for mounts.
5. Pax9-grenen i Tech Tree er ikke med (ukjente data).

## Uavhengig gjennomgang (QA-agent)

13 bekreftede feil ble funnet og rettet, med regresjonstester. De viktigste:
- autoAct kunne klikke etter at kortet byttet seg i pausen. Nå sammenlignes de samme utsnittene, og det finnes en vakt mot dobbeltkjøring.
- Våpen-Sell, under 0,5 % forskjell og klikk som ikke landet stopper nå automatikken.
- USIKKER i stedet for SELG når et aktivt kort mangler level, eller når typen er ukjent.
- Slå sammen i BYTT-retningen oppdaterte ikke inventaret. Duplikate ID-er etter retting av level er fjernet.
- Et kort med nytt level gjenkjennes som det samme kortet (art og substats), i stedet for å bli registrert på nytt.
- Hele tall under 1000 gir nå level. Lest rarity kan ikke overstyre et tydelig lest navn.

## Kjente begrensninger og bugs

- Spillet pauser når vinduet ikke vises, og klikk sendes bare når spillet ligger øverst.
- `confirmMerge` setter estimerte verdier (merket «estimert»). Kortet bør leses på nytt etterpå.
- Lagregningen i forge-sammenligningen bruker de 8 beste pets og 4 beste mounts hver for seg (av de to beste rarityene). Det er en tilnærming. «Optimaliser nå» under Utstyrt tester alt.

## Viktige tekniske beslutninger

- Fortsatt én HTML-fil uten byggeavhengigheter. `build.py` legger `src/*.js` foran `main.js`.
- Motoren er ren JS (UMD), og de samme filene brukes i nettleseren og i Node-testene.
- Totalene fra spillet er anker. Grunnverdier som ikke står på kortene regnes ut, så ingenting telles dobbelt.
- Anbefalinger lagres bare i `data.pending`. Bare bekreftelser og manuelle endringer endrer `gear`/`pool`, og de logges.
- Automatisering bare for Equip/Sell, med nøkkel, tørrkjøring som standard og en ny sjekk av skjermen før hvert klikk.

## Teststatus

- Enhetstester: `for t in tests/*.test.js; do node $t; done` → 51/51 (motor 29, inventar/parser 22).
- E2E: `tests/e2e_cards.py` 3/3 tilgjengelige kort, `tests/e2e_screens.py` 14/14 spillskjermer (hjem, pets, mounts, skills, Auto Forge, Offline Reward, Tech Tree, kort).
- Simuleringer (ikke i repoet): falsk spill-liste med 62 pets (alle lest én gang, riktig plass, hopp rett til kort), scroll-måling 30/30, Tech Tree-lesing på ekte skjermbilder inkludert feil på én rad.
- Live på Mac: forge-runde, pets-sjekk med bytter, Tech Tree-lesing.

## Anbefalt neste steg

1. Kjøre forge-runden en stund og sende Debug-linjer hvis et kort ikke leses.
2. Teste «Sjekk mount nå» med et faktisk bytte.
3. Eventuelt: lese utstyr fra popupene på hjemskjermen, og Pax9 i Tech Tree.
