/**
 * Würfel für die Simulation. Ohne Foundry-Bezug, damit der Kern auch in Tests läuft.
 */

/** Seedbarer Zufallsgenerator (mulberry32). Gleicher Seed = gleicher Kampf. */
export function erzeugeZufall(seed = Date.now()) {
  let a = seed >>> 0;
  return function zufall() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ein Würfel mit `seiten` Seiten. */
export function wuerfle(zufall, seiten) {
  return Math.floor(zufall() * seiten) + 1;
}

/**
 * W20 mit Vorteilsstufe: +n = n+1 Würfel, der höchste zählt; -n = n+1 Würfel, der niedrigste zählt.
 * @returns {number} das gezählte Ergebnis (1-20)
 */
export function wuerfleW20(zufall, vorteil = 0) {
  const anzahl = Math.abs(vorteil) + 1;
  let ergebnis = wuerfle(zufall, 20);
  for (let i = 1; i < anzahl; i++) {
    const w = wuerfle(zufall, 20);
    ergebnis = vorteil > 0 ? Math.max(ergebnis, w) : Math.min(ergebnis, w);
  }
  return ergebnis;
}

/**
 * Exakte Wahrscheinlichkeit, dass der gezählte W20 genau `r` zeigt.
 * Gleiche Vorteilsregel wie `wuerfleW20`.
 */
export function wahrscheinlichkeitW20(r, vorteil = 0) {
  const n = Math.abs(vorteil) + 1;
  if (vorteil >= 0) return (r / 20) ** n - ((r - 1) / 20) ** n;
  return ((21 - r) / 20) ** n - ((20 - r) / 20) ** n;
}
