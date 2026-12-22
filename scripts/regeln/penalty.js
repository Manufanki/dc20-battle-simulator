/**
 * Multiple Check Penalty (Wiki: dc20-multiple-check-penalty.md).
 * Auslegung Manuel (2026-12-21): Zusätzlicher Angriff und Mehrfachangriff mit N Angriffen
 * heben die Penalty für diese N Angriffe auf. Jeder kostet weiter 1 AP.
 */

/**
 * Nachteilsstufe des Angriffs mit Index `index` (0 = erster Angriff im Zug).
 * @param {number} index
 * @param {number} freieAngriffe  Angriffe aus Zusätzlichem Angriff oder Mehrfachangriff (mindestens 1)
 */
export function nachteilFuer(index, freieAngriffe = 1) {
  const frei = Math.max(1, freieAngriffe);
  return index < frei ? 0 : index - frei + 1;
}
