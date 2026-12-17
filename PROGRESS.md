# PROGRESS – ForgeAnalyse 4.0

Sist oppdatert: 2026-12-17. Branch: `claude/forgeanalyse-v4` (ikke pushet: mangler push-tilgang fra agentmiljøet).

## Gjeldende status

P0 er implementert og testet. P1 er delvis ferdig: pet/mount-avlesning og Live er testet med ekte skjermbilder, mens automatisk klikking ikke er testet på Mac. P2 er delvis ferdig (dokumentasjon og forenklet UI).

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
| UI | 4 faner, valg av fane før avlesning | Live (autodeteksjon), Inventar, Egg, Tech Tree. Avansert er foldet inn |
| Minivindu | Råd + hint | + DPS-, Health- og samlet endring |
| Automatisering | Ingen | `tools/forge_clicker.py` (Equip/Sell, tørrkjøring som standard) |
| Tester | Ingen | 46 enhetstester + E2E i Chrome |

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

## Pågående / gjenstår

1. **Kalibrere Equip/Sell-posisjon** (`forgeButtons` i main.js). Posisjonen er beregnet fra `locate()` uten et ekte skjermbilde av forge-sammenligningen. Ta et skjermbilde, kjør tørrkjøring og sammenlign punktene i Debug-loggen.
2. **Teste klikk-hjelperen på Mac:** `pid`-modus (`CGEventPostToPid`) mot iOS-appen og Tilgjengelighet-tillatelse. Fallback: `--mode global`.
3. Forge-flyten bruker fortsatt den gamle tallavlesningen for to kort. Navn/level på gear leses ikke (trengs ikke for beregningen).
4. Tech Tree-råd bruker fortsatt den gamle prioriteringen, men mastery-gevinsten regnes med den nye motoren.
5. Mount-sammenslåing/XP: ingen pålitelige data, så det gis ikke slå-sammen-råd for mounts.
6. Egne faner for Dashboard/History/Settings/Debug er slått sammen (Avansert, Inventar-logg, Debug i bunnen). Det var et bevisst valg etter at brukeren ba om en enklere side.

## Uavhengig gjennomgang (QA-agent)

13 bekreftede feil ble funnet og rettet, med regresjonstester. De viktigste:
- autoAct kunne klikke etter at kortet byttet seg i pausen. Nå sammenlignes de samme utsnittene, og det finnes en vakt mot dobbeltkjøring.
- Våpen-Sell, under 0,5 % forskjell og klikk som ikke landet stopper nå automatikken.
- USIKKER i stedet for SELG når et aktivt kort mangler level, eller når typen er ukjent.
- Slå sammen i BYTT-retningen oppdaterte ikke inventaret. Duplikate ID-er etter retting av level er fjernet.
- Et kort med nytt level gjenkjennes som det samme kortet (art og substats), i stedet for å bli registrert på nytt.
- Hele tall under 1000 gir nå level. Lest rarity kan ikke overstyre et tydelig lest navn.

## Kjente begrensninger og bugs

- Klikk i bakgrunnen mot iOS-apper på Mac er ikke verifisert.
- `confirmMerge` setter estimerte verdier (merket «estimert»). Brukeren bør lese kortet på nytt etterpå.
- Lav oppløsning (f.eks. et nedskalert skjermbilde) kan gjøre at tittelen ikke blir lest. Da brukes kort fra inventaret med samme tall, ellers USIKKER.

## Viktige tekniske beslutninger

- Fortsatt én HTML-fil uten byggeavhengigheter. `build.py` legger `src/*.js` foran `main.js`.
- Motoren er ren JS (UMD), og de samme filene brukes i nettleseren og i Node-testene.
- Totalene fra spillet er anker. Grunnverdier som ikke står på kortene regnes ut, så ingenting telles dobbelt.
- Anbefalinger lagres bare i `data.pending`. Bare bekreftelser og manuelle endringer endrer `gear`/`pool`, og de logges.
- Automatisering bare for Equip/Sell, med nøkkel, tørrkjøring som standard og en ny sjekk av skjermen før hvert klikk.

## Teststatus

- Enhetstester: `node --test tests/*.test.js` → 46/46 (motor 25, inventar/parser 21), inkludert regresjoner fra uavhengig gjennomgang. Mock-data er merket i testene; tallene er fra ekte kort.
- Integrasjon/E2E: `python3 tests/e2e_cards.py <fixtures>` → 5/5 i headless Chrome med ekte skjermbilder (Genie Lv 44 → SELG, Tiger og Droid → I BRUK, inventar, eksempelkort).
- Ikke verifisert ende-til-ende: live skjermdeling på brukerens Mac etter oppdatering, automatisk klikk.

## Siste relevante commit

Se `git log --oneline` på branchen. Siste funksjonelle commit: «Add unit tests (35) and make the card parser tolerate OCR noise».

## Anbefalt neste steg

1. Få filene over til brukerens `~/ForgeAnalyse` (eller push branchen) og åpne ForgeAnalyse.html i Chrome.
2. Vis en forge-sammenligning, ta skjermbilde og kalibrer `forgeButtons` i tørrkjøring.
3. Kjør `python3 tools/forge_clicker.py` på Mac-en og test først tørrkjøring, så `--live` med `--max 3`.
