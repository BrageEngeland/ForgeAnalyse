# ForgeAnalyse 4.0

Analyseassistent for Forge Master. Appen leser spillvinduet, holder et inventar av utstyr, pets og mounts, og anbefaler **BYTT**, **SELG** eller **USIKKER** ut fra hele builden din.

## Kom i gang (Mac)

1. Hent siste versjon: `cd ~/ForgeAnalyse && git pull` (branch `claude/forgeanalyse-v4`).
2. Åpne **ForgeAnalyse.html** i Chrome. Alt ligger i filen, også tekstgjenkjenningen.
3. Trykk **Velg spillvindu** og velg Forge Master.
4. Fanene:
   - **Forge:** forge-sammenligningen (BYTT/SELG) og den automatiske forge-runden.
   - **Pets** og **Mount:** leser kortet du åpner, og sjekker hele samlingen automatisk.
   - **Utstyrt:** fasiten for hva som er på (utstyr, mount, pets, totaler), beste kombinasjon og hele samlingen.
   - **Tech Tree:** leser nivåene fra spillet og anbefaler hva du bør forske på.
5. Inventar og innstillinger lagres lokalt i Chrome. Under Utstyrt kan du eksportere og importere en sikkerhetskopi.

### Hold spillet synlig

Spillet pauser når vinduet ikke vises (et annet skrivebord, minimert eller skjult). Legg spillet og Chrome side om side, for eksempel med «Fyll venstre halvdel» på den grønne knappen. Kommer det en «Offline Reward» etter en pause, trykker appen Collect og fortsetter.

## Automatisering (valgfritt)

En nettside kan ikke klikke i andre apper, så en liten hjelper kjører i Terminal:

```bash
pip3 install pyobjc-framework-Quartz
python3 tools/forge_clicker.py --live --max 300
```

Gi Terminal tilgang under Systeminnstillinger → Personvern og sikkerhet → Tilgjengelighet. Lim nøkkelen fra hjelperen inn i **Klikk-hjelper**, huk av **Ekte klikk** og **Automatikk på**.

- **Forge-runde:** trykker Auto og Start, venter til brettet er fullt, trykker Equip når builden blir bedre og ellers Sell, og starter på nytt. Våpenets type (melee/ranged) leses fra navnet på kortet.
- **Pets-sjekk og Mount-sjekk:** leser samlingen fra beste rarity og ett nivå under (stopper ved beste −2), finner beste lag og bytter selv (Remove før Equip for pets). Appen husker hvor hvert kort ligger i listen, så byttene går rett dit.
- **Tech Tree:** leser «Max»/«2/5» under hver node. Nodene trykkes aldri.
- Tilfeldig pause før hver Sell/Equip/Remove (standard 0,7–1,2 s). `--max` begrenser Sell/Equip i forge-runden. Pets/mount-sjekkene får alltid gjøre seg ferdig.
- Hjelperen klikker bare når spillet ligger øverst der knappen er (flash-modus: spillet aktiveres et øyeblikk, så kommer musen og fokuset tilbake). Er spillet dekket, venter appen.
- Upgrade, Summon og Forge Level trykkes aldri. Ctrl+C stopper hjelperen.
- Automatisering kan bryte spillets vilkår. Du bruker det på egen risiko.

## Slik regnes rådet

Alle kategorier bruker samme motor (`src/engine.js`). Den sammenligner aldri bare to kort isolert. Hvert forslag regnes som en ny build mot den du har.

- Flate verdier legges sammen. Damage % og Melee/Ranged Damage % multipliseres.
- Totalene fra spillet brukes som anker, så bonuser som ikke står på kortene (helt, skills, forskning) ikke telles dobbelt.
- DPS = skade × crit-faktor (1 + sjanse × (20 % + Critical Damage)) × (1 + Double Chance) × 5.-angrepsbonus / angrepsintervall. Angrepsintervallet går i 0,1 s-steg.
- Overlevelse = Health (×6 i Arena) / (1 − Block) + nyttig heling fra Lifesteal og Regen.
- Profiler: Balansert (skade 60 % PvE / 55 % PvP), Maks DPS, Maks overlevelse eller Egne vekter. PvE og PvP teller likt.
- **Pets og mounts sammenlignes på samme level.** Appen viser både «akkurat nå» og «ved samme level», foreslår å slå det svakeste kortet inn i det beste, og tester alle kombinasjoner av 3 pets og 1 mount du eier.

Verifisert mot spillet ditt: summene i profilpanelet, pet-vekst ×1,01 per level (Genie Lv 1 og 44), mount-vekst ×1,006 (Mini Dragon Lv 1 og 46) og mastery fra Tech Tree (14/16 % pets, 12/12 % mounts). Det som er antatt, står i appen under **Kilder og antakelser**.

## Utvikling

```
src/gamedata.js   spilldata med kilder (pets, mounts, våpen, vekst, XP)
src/engine.js     felles beregningsmotor (ren JS, testbar i Node)
src/inventory.js  inventar: ID-er, logg, angre, dedupe, eksport/import
src/cardparse.js  tolker OCR-tekst fra detaljkort
main.js, ui.html  grensesnitt og skjermavlesning
tools/forge_clicker.py  klikk-hjelper for macOS
```

Etter endringer: `python3 build.py`, og commit den oppdaterte ForgeAnalyse.html sammen med kildefilene.

Tester:

```bash
for t in tests/*.test.js; do node $t; done      # 51 enhetstester (motor, inventar, parser, våpenliste)
python3 tests/e2e_cards.py ~/forge-fixtures     # ende-til-ende i Chrome med ekte skjermbilder
python3 tests/e2e_screens.py ~/forge-fixtures   # gjenkjenning av spillskjermer
```

E2E-testen trenger Playwright og skjermbilder fra spillet. Skjermbildene legges ikke i repoet. Mangler en fil, hoppes kortet over.

Hold repoet privat. Uoffisielt verktøy. Appen styrer aldri spillet, med mindre du selv starter klikk-hjelperen og slår på automatikken.
