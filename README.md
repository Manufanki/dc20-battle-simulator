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
   Mit dem Seitenschalter daneben legst du fest, auf welcher Seite ein NSC kämpft
   (automatisch nach Disposition → Gruppe → Gegner), unabhängig von der Token-Disposition.
   Die Zeilen im Kampf-Tab zeigen die Seite farbig: leicht grün für die Gruppe, leicht rot für Gegner
   (nur für die Spielleitung sichtbar).
5. Im Kampf-Tab auf **Berechnen** drücken. Das Ergebnisfenster zeigt Einstufung, Siegchance, Dauer
   (≈ Median der Runden, „meist“ = 10. bis 90. Perzentil), Death's-Door- und Todesrisiko, den TP-Verlauf je Seite,
   Werte je Kreatur und einen Beispielkampf.
   **Stellschrauben der Gegner:** Monster-TP (×0,75 bis ×2), Schadenswürfel (+1 bis +3 Würfel in der Größe des
   größten Schadenswürfels, z. B. 1W8 → 2W8), Angriffsbonus / SG (−2 bis +4, gilt für Trefferwurf und
   Rettungswurf-SG) und RK (−2 bis +4). Mehr TP verlängern den Kampf, mehr Schaden oder Angriffsbonus machen ihn
   gefährlicher, ohne ihn zu verlängern; mehr RK macht ihn schwerer und etwas länger. Jede Änderung an einer
   Stellschraube rechnet sofort neu. Die Gegner-Tabelle zeigt die wirksamen Werte, geänderte mit dem Original in
   Klammern, z. B. „11 (7)“. Weicht eine Stellschraube ab, zeigt das Fenster zum Vergleich das Ergebnis ohne Anpassung.
   Nach Änderungen im Kampf (AP, Teilnehmer) erneut drücken; die Auswahl im offenen Fenster bleibt dabei erhalten.
6. **Auf Gegner anwenden** überträgt die gewählten Stellschrauben (TP, Schadenswürfel, Angriffsbonus / SG, RK) nach
   Rückfrage auf die Gegner im Kampf. Gerechnet wird immer vom Original aus, mehrfaches Anwenden addiert nichts auf;
   TP ×1, Würfel ±0 und Bonus ±0 stellen das Original wieder her. Die Zusatzwürfel kommen auf den Schadensteil mit
   dem größten Würfel, der Bonus auf den Trefferwurf, bei Rettungswurf-Zaubern auf den SG. Die RK ändert bei fester
   und natürlicher RK den Wert selbst, sonst setzt sie einen aktiven Effekt „RK +N“. Spielercharaktere werden nie
   verändert. Bei verknüpften Akteuren
   ändert sich der Akteur selbst. Die Simulation rechnet immer vom Original aus, die Stellschrauben wirken also nie
   doppelt. Öffnest du das Fenster neu, stehen die Regler auf dem zuletzt angewendeten Stand.

Gelesen werden TP (aktuell, Maximum samt temporärem Maximum, temporäre TP als Puffer; 0 TP = Start in Death's Door,
Gegner ohne Death's Door mit 0 TP nehmen nicht teil), RK, Initiative, Rettungswürfe, Zauberplätze, Waffen-Angriffe,
Zaubertricks und Zauber (Angriff oder Rettungswurf, Fläche), Heilzauber und Heiltränke, *Schild*,
Mehrfachangriff aus dem Text („two attacks“, „zwei Angriffe“) und Zusätzlicher Angriff. Gerechnet wird in einem Web Worker.

Verhalten in der Simulation (Meilenstein 4):

- **Zauber mit Grad:** 2 AP (Bonusaktion 1 AP), höchstens einmal je Zauber und Zug, verbrauchen den kleinsten passenden Platz.
  Angriffszauber zählen für die Multiple Check Penalty, Rettungswurf-Zauber nicht.
- **Rettungswurf-Zauber:** Schaden nach 5e-Durchschnitt, halb bei Erfolg (Manuels Entscheidung).
  Flächen treffen höchstens so viele Gegner wie in der Einstellung „Ziele je Flächenzauber“ (Standard 2).
- **Heilung:** Vor dem Angriff heilt eine Kreatur den bedürftigsten Verbündeten (Death's Door oder bewusstlos zuerst,
  sonst unter 25 % TP). Tränke kosten 1 AP (Interagieren) und sind nach ihrer Anzahl verbraucht.
- **Schild:** wandelt einen knappen Treffer in einen Fehlschlag (+5 RK bis zum eigenen Zug), kostet 1 AP aus dem nächsten Zug und einen Platz.
- **Ausweichen:** übrige AP am Zugende gehen ins Ausweichen (Nachteil auf den nächsten Angriff gegen die Kreatur).

- **Weitere Initiativen:** verknüpfte Kampfteilnehmer aus dc20-action-points geben der Kreatur mehrere Züge je Runde; die AP der Runde werden auf die Züge aufgeteilt.

Nicht abgebildet: gezielte Angriffe (optionale Regel, Manuels Entscheidung) und Gelegenheitsangriffe (brauchen Positionen).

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
Die Stellschrauben `tpFaktorGegner`, `schadenWuerfelGegner` und `angriffBonusGegner` gelten nur für die Gegner
(zum Evaluieren, nicht Teil der Hausregeln).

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

4. Mehrere Begegnungen mit Rasten, Taktikvorlagen, Export als Journal
