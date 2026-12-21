/**
 * Death's Door (Wiki: dc20-deaths-door.md).
 * Gilt für Spieler und für NSCs, die markiert sind (Manuel, 2026-12-21). Alle anderen sterben bei 0 TP.
 */

export const TODES_ERSCHOEPFUNG = 6;
export const AP_ABZUG = 3;

/** Zusätzliche Erschöpfung, wenn eine Kreatur in Death's Door getroffen wird. */
export function erschoepfungDurchTreffer(grad) {
  if (grad === "normal") return 1;
  if (grad === "heavy") return 2;
  if (grad === "brutal" || grad === "critical") return 3;
  return 0;
}

/**
 * Ergebnis eines Death Saves (SG 10) zu Beginn des Zugs.
 * @param {number} w20  natürlicher Wurf
 * @returns {{tp?: number, erschoepfung?: number, bewusstlos?: boolean, verlaesst?: boolean}}
 */
export function deathSave(w20) {
  if (w20 === 20) return { tp: 5, verlaesst: true };
  if (w20 === 1) return { erschoepfung: 2, bewusstlos: true };
  if (w20 >= 15) return { tp: Math.floor((w20 - 10) / 5), verlaesst: true };
  if (w20 >= 10) return {};
  return { erschoepfung: 1 };
}
