# 🧮 Regnemester, 🃏 Tierkabale & 🐻‍❄️ Isbjørnen

Tre små regnespil på dansk:

- **Regnemester** – 10 plus-opgaver og 10 minus-opgaver med tal fra 1 til 10 (aldrig negative svar).
- **Tierkabale** – en kabale med 36 kort (fire af hver af 1–9). Find to kort, der giver 10 tilsammen, og ryd hele bordet.
- **Isbjørnen** – de samme opgaver som Regnemester, men isbjørnen skal hoppe hen på den isflage, der har det rigtige svar, for at nå hjem til sin iglo.

## Start

- **VS Code:** tryk **F5** og vælg "🧮 Start Regnemester", "🃏 Start Tierkabale" eller "🐻‍❄️ Start Isbjørnen"
  (eller *Run → Start Debugging*). Alternativt: *Terminal → Run Build Task* (⇧⌘B).
- **Terminal:** `python3 regnespil.py` (Regnemester), `python3 regnespil.py tierkabale` eller `python3 regnespil.py isbjorn`

Spillet åbner selv i browseren. Alle spil kører på samme server:

| Spil | Adresse |
|---|---|
| Regnemester | http://127.0.0.1:8765/ |
| Tierkabale | http://127.0.0.1:8765/tierkabale/ |
| Isbjørnen | http://127.0.0.1:8765/isbjorn/ |

Der er knapper på startskærmene til at skifte mellem spillene.
Stop med **Ctrl+C** i terminalen eller ⇧F5 i VS Code.
Kræver kun Python 3 – ingen pakker, ingen internetforbindelse.

## Tierkabale – regler

- 9 kort ligger med billedsiden op i et 3×3-gitter; resten ligger i bunken.
- Klik på to kort. Giver de **10** tilsammen, flyver de over i "Ryddet", og der lægges to nye kort fra bunken.
- Giver de ikke 10, vises regnestykket som en hjælp (fx "4 + 7 = 11 – det er 1 for meget"), og det tæller som en fejl.
- Er der intet par blandt de synlige kort, kommer knappen **"Bland kortene"**: kortene på bordet blandes tilbage i bunken, og der lægges 9 nye ud (der er altid mindst ét par efter en blanding).
- **💡 Tip** får et kort, der indgår i et par, til at blinke. Lyd kan slås fra med **🔊**.
- Spillet er vundet, når alle 36 kort er ryddet.

## Isbjørnen – regler

- 10 tilfældige plus-opgaver, en pause (introskærm), og så 10 minus-opgaver – som i Regnemester.
- Opgaven står i boblen over havet. Foran isbjørnen ligger **tre isflager**: én med det rigtige svar og to med svar, der ligger tæt på.
- Klik på en isflage (eller tryk **1**, **2**, **3** oppefra og ned).
  - **Rigtigt:** isbjørnen lander, og isflagen glider med den hen mod igloen. Rigtigt i første hop giver en 🐟.
  - **Forkert:** isflagen vipper, isbjørnen plasker i vandet, og boblen viser regnestykket (fx "7 + 2 = 9 – ikke 8").
    Isbjørnen kravler op igen og prøver en af de to andre isflager. Det tæller som et plask.
- **💡 Tip** får den rigtige isflage til at blinke. Lyd kan slås fra med **🔊**.
- Efter 10 opgaver hopper isbjørnen ind i igloen. Der vises ikke noget ur under spillet.
- En opgave tæller kun som **rigtig**, hvis første hop var rigtigt, og der ikke blev brugt tip før hoppet.

## Data

Hver gennemført runde/spil gemmes i `data/`:

| Fil | Indhold |
|---|---|
| `resultater.csv` | Regnemester: én række pr. runde – dato, klokkeslæt, rigtige og tid (sekunder) for plus, minus og i alt |
| `opgaver.csv` | Regnemester: én række pr. opgave – opgaven, korrekt svar, barnets svar, rigtig (1/0) og tid |
| `tierkabale_spil.csv` | Tierkabale: én række pr. spil – dato, klokkeslæt, fejl, tips, blandinger, par og tid (sekunder) |
| `tierkabale_traek.csv` | Tierkabale: én række pr. træk – de to kort, summen, rigtig (1/0) og sekunder siden forrige træk |
| `isbjorn_resultater.csv` | Isbjørnen: samme kolonner som `resultater.csv` + antal plask og tips |
| `isbjorn_opgaver.csv` | Isbjørnen: samme kolonner som `opgaver.csv` (svar = første hop) + antal forsøg og tip (1/0) |

CSV-filerne læses ved hver visning af statistiksiden, så de kan redigeres eller slettes direkte.
I Regnemester måles tiden fra første opgave i en del vises til sidste svar (introskærmen tæller ikke med).
I Isbjørnen måles tiden for en del fra de første tre isflager er på plads, til det sidste rigtige hop;
tiden for en opgave er tiden til første hop.
I Tierkabale måles tiden fra de første 9 kort er lagt ud, til det sidste par er fundet.
Stoppede spil gemmes ikke.
