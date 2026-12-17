# ForgeAnalyse

Åpne **ForgeAnalyse.html** i Chrome. Velg **Minivindu** og gå tilbake til spillet for å vise rådet over andre vinduer. Hvis spillet selv stopper når det mister fokus, må du beholde spillet aktivt.

Hele appen ligger i filen, også tekstgjenkjenningen. Du trenger ingen bygging for å bruke den.

## Oppdatering på Mac

Etter at du har klonet repoet én gang, åpner du Terminal i mappen og kjører `git pull --ff-only`. Last inn HTML-filen på nytt i Chrome. Bruk samme mappe, filnavn og nettleserprofil for å beholde lokale data. En ny plassering kan gi en ny profil.

## I spillet

1. Velg **Velg spillvindu** og del bare vinduet med spillet. Du kan også åpne enkeltbilder.
2. Under **Egg** åpner du et pet med Damage, Health og bonusene synlige. Hvis avlesningen feiler, velger du **Marker felt** og markerer bare tallinjene. Du kan også skrive dem inn. 
3. **BYTT** viser hvilket aktivt kort som bør ut. **SELG** betyr at du beholder det aktive laget. Vurder alternativene i samlingen før du bruker et pet som XP. Kort som samsvarer med aktive verdier viser **I BRUK**. Bekreft byttet i profilen etter at du har byttet i spillet.
4. Juster antall manuelt under **Klekket** og **Uklekket**. Kortene i samlingen brukes til å teste lag. Antall egg er en separat oversikt.
5. Under **Tech Tree** åpner et klikk på et forslag rett kategori, Technology og node. Oppdater delnivå og beholdning når forskningen er ferdig.

Rådene bygger på en beregningsmodell med lik vekt på PvE og PvP. Skills er utelatt. Kontroller tallene. Verktøyet styrer aldri spillet. Avlesning og lagring skjer lokalt.

## Vedlikehold

Endre main.js og ui.html. Kjør `python3 build.py` og ta med den oppdaterte ForgeAnalyse.html i samme commit. Byggeskriptet gjenbruker OCR-motoren og lisensene i den innsjekkede filen. Ingen ekstra pakker kreves. Åpne den ferdige filen i Chrome og test endringene.

Startverdiene er en personlig spillprofil. Hold repoet privat. Skjermbilder, lokale valg og nettleserdata skal ikke legges inn. Datakilder, beregningsantakelser og tredjepartslisenser finnes nederst i appen.
