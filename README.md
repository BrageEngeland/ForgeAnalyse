# ForgeAnalyse 4.0

Analyseassistent for Forge Master. Appen leser spillvinduet, holder et inventar av utstyr, pets og mounts, og anbefaler **BYTT**, **SELG** eller **USIKKER** ut fra hele builden din.

## Kom i gang (Mac)

1. Hent siste versjon: `cd ~/ForgeAnalyse && git pull` (eller bytt til branchen `claude/forgeanalyse-v4`).
2. Åpne **ForgeAnalyse.html** i Chrome. Alt ligger i filen, også tekstgjenkjenningen.
3. Gå til **Inventar** og sjekk at utstyr, pets og mount stemmer med spillet. Under **Live → Avansert** legger du inn Total Damage og Total Health fra profilpanelet i spillet (i-knappen under utstyret).
4. Trykk **Velg spillvindu** og velg Forge Master.
5. Forge et item, eller åpne et pet- eller mount-kort. **Live** kjenner selv igjen hva som vises.
6. Gjør valget i spillet. Trykk deretter **Jeg byttet i spillet** eller **Jeg slo sammen**. Inventaret endres bare da.

**Minivindu** viser rådet over alle vinduer. Inventar og innstillinger lagres lokalt i Chrome. Bruk samme fil og samme Chrome-profil. Under Inventar kan du eksportere og importere en sikkerhetskopi.

### Vinduer på Mac uten at spillet pauser

- Ikke minimer (⌘M) eller skjul (⌘H) Forge Master. Da stopper bildene til skjermdelingen.
- Bytt med ⌘Tab, eller legg spillet på eget skrivebord og bytt med Ctrl ←/→.
- Best: hold musen over den grønne knappen i spillvinduet og velg «Fyll venstre halvdel». Legg Chrome på høyre halvdel.
- Observert 17.12.2026: spillet fortsatte å kjempe mens vinduet lå på et annet skrivebord uten fokus.

## Automatisk klikking (valgfritt)

En nettside kan ikke klikke i andre apper, så en liten hjelper kjører i Terminal:

```bash
pip3 install pyobjc-framework-Quartz
python3 tools/forge_clicker.py            # tørrkjøring: viser bare hva den ville klikket
python3 tools/forge_clicker.py --live     # ekte klikk
```

Gi Terminal tilgang under Systeminnstillinger → Personvern og sikkerhet → Tilgjengelighet. Lim nøkkelen som hjelperen viser inn under **Automatisk klikking** i appen, og slå automatikken på.

- Bare **Equip/Sell** på forge-sammenligninger automatiseres. Pets, sammenslåing og egg gjør du selv.
- Appen klikker først etter to like avlesninger. Før klikket sjekker den på nytt at samme kort fortsatt vises.
- Pause før hvert klikk (standard 1,5 s), et tak på antall handlinger og en nøkkel som hindrer andre sider i å bruke hjelperen. Ctrl+C stopper hjelperen.
- Ved våpenbytte (melee/ranged) klikker appen aldri selv.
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
src/gamedata.js   spilldata med kilder (pets, mounts, vekst, XP)
src/engine.js     felles beregningsmotor (ren JS, testbar i Node)
src/inventory.js  inventar: ID-er, logg, angre, dedupe, eksport/import
src/cardparse.js  tolker OCR-tekst fra detaljkort
main.js, ui.html  grensesnitt og skjermavlesning
tools/forge_clicker.py  klikk-hjelper for macOS
```

Etter endringer: `python3 build.py`, og commit den oppdaterte ForgeAnalyse.html sammen med kildefilene.

Tester:

```bash
node --test tests/*.test.js                     # 46 enhetstester (motor, inventar, parser)
python3 tests/e2e_cards.py ~/forge-fixtures     # ende-til-ende i Chrome med ekte skjermbilder
```

E2E-testen trenger Playwright og skjermbilder fra spillet. Skjermbildene legges ikke i repoet. Mangler en fil, hoppes kortet over.

Hold repoet privat. Uoffisielt verktøy. Rådgiveren styrer aldri spillet, med mindre du selv starter klikk-hjelperen.
