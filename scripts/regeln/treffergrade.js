/**
 * Treffergrade und statischer Schaden (Wiki: wiki/hausregeln/kampf/dc20-statische-schadenswuerfel.md).
 * `evaluateHitDegree` folgt dc20-combat-system/scripts/static-damage.js, damit beide Module gleich rechnen.
 */

/** Grad eines Angriffs: fumble, miss, normal, heavy, brutal, critical. */
export function evaluateHitDegree({ attackTotal, ac, isCritical = false, isFumble = false }) {
  const numericAC = Number.isFinite(Number(ac)) ? Number(ac) : 10;
  const margin = attackTotal - numericAC;
  if (isCritical) return { degree: "critical", hit: true, margin };
  if (isFumble) return { degree: "fumble", hit: false, margin };
  if (margin < 0) return { degree: "miss", hit: false, margin };
  if (margin >= 10) return { degree: "brutal", hit: true, margin };
  if (margin >= 5) return { degree: "heavy", hit: true, margin };
  return { degree: "normal", hit: true, margin };
}

/** Grad aus einem gezählten W20-Wurf. Natürliche 20 ist kritisch, natürliche 1 verfehlt. */
export function gradAusWurf(w20, bonus, ac) {
  return evaluateHitDegree({ attackTotal: w20 + bonus, ac, isCritical: w20 === 20, isFumble: w20 === 1 });
}

/**
 * Statischer Schaden wie in dc20-combat-system (abgerundet, wie die Wiki-Tabelle).
 * @param {number} wuerfelMax  Höchstwert aller Schadenswürfel (1W8 = 8, 2W6 = 12)
 * @param {number} flach       fester Bonus (Attributsmodifikator usw.)
 * @param {string} grad        Treffergrad
 * @param {"maximal"|"taktisch"} kritOption  Option A (voll + halb) oder B (voll + Zustand)
 */
export function statischerSchaden(wuerfelMax, flach, grad, kritOption = "maximal") {
  switch (grad) {
    case "normal": return Math.floor(0.5 * wuerfelMax) + flach;
    case "heavy": return Math.floor(0.75 * wuerfelMax) + flach;
    case "brutal": return wuerfelMax + flach;
    case "critical":
      return kritOption === "taktisch" ? wuerfelMax + flach : wuerfelMax + Math.floor(0.5 * wuerfelMax) + flach;
    default: return 0;
  }
}
