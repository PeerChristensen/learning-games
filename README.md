# 🧮 Regnemester & 🃏 Tierkabale

To små regnespil på dansk:

- **Regnemester** – 10 plus-opgaver og 10 minus-opgaver med tal fra 1 til 10 (aldrig negative svar).
- **Tierkabale** – en kabale med 36 kort (fire af hver af 1–9). Find to kort, der giver 10 tilsammen, og ryd hele bordet.

## Start

- **VS Code:** tryk **F5** og vælg "🧮 Start Regnemester" eller "🃏 Start Tierkabale"
  (eller *Run → Start Debugging*). Alternativt: *Terminal → Run Build Task* (⇧⌘B).
- **Terminal:** `python3 regnespil.py` (Regnemester) eller `python3 regnespil.py tierkabale`

Spillet åbner selv i browseren. Begge spil kører på samme server:

| Spil | Adresse |
|---|---|
| Regnemester | http://127.0.0.1:8765/ |
| Tierkabale | http://127.0.0.1:8765/tierkabale/ |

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

## Data

Hver gennemført runde/spil gemmes i `data/`:

| Fil | Indhold |
|---|---|
| `resultater.csv` | Regnemester: én række pr. runde – dato, klokkeslæt, rigtige og tid (sekunder) for plus, minus og i alt |
| `opgaver.csv` | Regnemester: én række pr. opgave – opgaven, korrekt svar, barnets svar, rigtig (1/0) og tid |
| `tierkabale_spil.csv` | Tierkabale: én række pr. spil – dato, klokkeslæt, fejl, tips, blandinger, par og tid (sekunder) |
| `tierkabale_traek.csv` | Tierkabale: én række pr. træk – de to kort, summen, rigtig (1/0) og sekunder siden forrige træk |

CSV-filerne læses ved hver visning af statistiksiden, så de kan redigeres eller slettes direkte.
I Regnemester måles tiden fra første opgave i en del vises til sidste svar (introskærmen tæller ikke med).
I Tierkabale måles tiden fra de første 9 kort er lagt ud, til det sidste par er fundet.
Stoppede spil gemmes ikke.
