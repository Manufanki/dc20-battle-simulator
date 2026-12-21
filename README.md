# DC20 Battle Simulator

Foundry-VTT-Modul (v13, dnd5e), das eine Begegnung aus dem Kampf-Tab nach Manuels DC20-Hausregeln
simuliert und Runde für Runde auswertet. Vorbild für die Idee ist [battleSim](https://github.com/Trekiros/battleSim);
Code wird von dort nicht übernommen.

Arbeitet zusammen mit:

- [dc20-action-points](https://github.com/Manufanki/dc20-action-points): AP je Kampfteilnehmer und AP-Kosten
- [dc20-combat-system](https://github.com/Manufanki/dc20-combat-system): Treffergrade und statischer Schaden

## Benutzung (Meilenstein 2 und 3)

1. Modul aktivieren (dazu dc20-action-points, empfohlen dc20-combat-system).
2. Kampf wie gewohnt im Kampf-Tab anlegen. Freundliche Tokens und Spielercharaktere sind die Gruppe,
   feindliche Tokens die Gegner, neutrale bleiben außen vor.
3. AP je Kampfteilnehmer über dc20-action-points einstellen.
4. Bei NSCs mit dem Totenkopf-Schalter Death's Door einschalten (Herz = an). Spielercharaktere haben es immer.
5. Im Kampf-Tab auf **Berechnen** drücken. Das Ergebnisfenster zeigt Einstufung, Siegchance, Runden,
   Death's-Door- und Todesrisiko, den TP-Verlauf je Seite, Werte je Kreatur und einen Beispielkampf.
   Nach jeder Änderung (AP, Teilnehmer, Regler Monster-TP) erneut drücken.

Gelesen werden TP (Maximum und aktuell), RK, Initiative, Waffen- und Zaubertrick-Angriffe (dnd5e-Activities),
Mehrfachangriff aus dem Text („two attacks“, „zwei Angriffe“) und Zusätzlicher Angriff. Zauber mit Grad,
Reaktionen, Heilung und weitere Initiativen (verknüpfte Kampfteilnehmer) folgen in Meilenstein 4.
Gerechnet wird in einem Web Worker.

## Simulationskern

Der Kern hat keinen Foundry-Bezug und läuft auch auf der Kommandozeile.

| Datei | Inhalt |
|---|---|
| `scripts/regeln/treffergrade.js` | Treffergrade (wie dc20-combat-system) und statischer Schaden |
| `scripts/regeln/penalty.js` | Multiple Check Penalty; Zusätzlicher Angriff / Mehrfachangriff mit N Angriffen hebt sie für N Angriffe auf |
| `scripts/regeln/zaubertricks.js` | Zaubertricks: 1 AP mit Würfel von Stufe 1, 2 AP mit Würfel der eigenen Stufe |
| `scripts/regeln/deaths-door.js` | Death's Door: Erschöpfung durch Treffer, Death Saves, Tod bei Stufe 6 |
| `scripts/kern/planer.js` | AP-Planer: verteilt AP auf Angriffe und gekauften Vorteil nach erwartetem Schaden |
| `scripts/kern/simulation.js` | ein Kampf Runde für Runde (Initiative, Zielwahl, Protokoll) |
| `scripts/kern/auswertung.js` | Monte Carlo (Standard 2.000 Läufe) und Auswertung je Runde |

Regeln: Death's Door gilt für die Gruppe und für NSCs mit `deathsDoor: true`; alle anderen sterben bei 0 TP.
Der Regler `tpFaktorGegner` multipliziert die TP der Gegner (zum Evaluieren, nicht Teil der Hausregeln).

```js
import { werteAus } from "./scripts/kern/index.js";
const ergebnis = werteAus([
  { id: "h", name: "Held", seite: "gruppe", tp: 12, rk: 16, deathsDoor: true,
    angriffe: [{ name: "Langschwert", bonus: 5, wuerfelMax: 8, flach: 3 }] },
  { id: "o", name: "Ork", seite: "gegner", tp: 15, rk: 13,
    angriffe: [{ name: "Zweihandaxt", bonus: 5, wuerfelMax: 12, flach: 3 }] }
], { laeufe: 2000, tpFaktorGegner: 1.5 });
```

## Tests

```
npm test
```

Die Tests prüfen unter anderem die Zahlen aus der Balancing-Rechnung (SC Stufe 1, +5, 1W8+3 gegen RK 13:
11,70 Schaden mit 3 AP, 14,22 mit 4 AP).

## Nächste Meilensteine

4. Reaktionen, Ausweichen, gezielte Angriffe, Zauber mit Rettungswurf, Heilung
5. Mehrere Begegnungen mit Rasten, Taktikvorlagen, Export als Journal
