/**
 * Zaubertricks (Manuel, 2026-12-21, Patch 1 aus BALANCING_UND_MATHEMATIK.md):
 * 1 AP mit dem Schadenswürfel von Stufe 1, 2 AP mit dem Würfel der eigenen Stufe.
 */

/** Anzahl Schadenswürfel eines Zaubertricks auf Charakterstufe `stufe` (5e-Skalierung). */
export function wuerfelAnzahlAufStufe(stufe) {
  return 1 + (stufe >= 5) + (stufe >= 11) + (stufe >= 17);
}

/**
 * Höchstwert der Schadenswürfel eines Zaubertricks.
 * @param {number} seiten  Würfelseiten (Feuerpfeil 10)
 * @param {number} stufe   Charakterstufe
 * @param {number} ap      1 = Würfel von Stufe 1, 2 = Würfel der eigenen Stufe
 */
export function zaubertrickWuerfelMax(seiten, stufe, ap) {
  return seiten * (ap >= 2 ? wuerfelAnzahlAufStufe(stufe) : 1);
}
