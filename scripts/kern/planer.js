/**
 * AP-Planer: verteilt die AP eines Zugs auf Angriffe und gekauften Vorteil,
 * so dass der erwartete Schaden am größten ist.
 */
import { erwarteterSchaden } from "./erwartung.js";
import { nachteilFuer } from "../regeln/penalty.js";

export const STANDARD_KOSTEN = Object.freeze({
  angriff: 1,   // Angreifen (Wiki: dc20-action-points.md)
  bewegen: 1,   // Bewegen
  vorteil: 1    // je Stufe Vorteil, die einen Nachteil aufhebt
});

/**
 * Plant einen Zug.
 * @param {object} p
 * @param {Array<{name:string, bonus:number, wuerfelMax:number, flach:number, ap?:number}>} p.optionen
 *        Angriffsoptionen. Ein Zaubertrick erscheint zweimal: 1 AP (Würfel Stufe 1) und 2 AP (eigene Stufe).
 * @param {number} p.ap            verfügbare AP
 * @param {number} p.ac            RK des Ziels
 * @param {number} [p.freieAngriffe=1]  Zusätzlicher Angriff / Mehrfachangriff
 * @param {object} [p.kosten]
 * @param {string} [p.kritOption]
 * @returns {{schaden:number, schritte:Array<{option:object, vorteil:number, ap:number}>}}
 */
export function planeZug({ optionen, ap, ac, freieAngriffe = 1, kosten = STANDARD_KOSTEN, kritOption = "maximal" }) {
  const cache = new Map();
  const wert = (opt, vorteil) => {
    const key = `${optionen.indexOf(opt)}|${vorteil}`;
    if (!cache.has(key)) cache.set(key, erwarteterSchaden(opt, ac, vorteil, kritOption).schaden);
    return cache.get(key);
  };

  let bester = { schaden: 0, schritte: [] };
  const suche = (index, rest, schritte, summe) => {
    if (summe > bester.schaden + 1e-9) bester = { schaden: summe, schritte: [...schritte] };
    for (const opt of optionen) {
      const basis = (opt.ap ?? kosten.angriff);
      const nachteil = nachteilFuer(index, freieAngriffe);
      for (let gekauft = 0; basis + gekauft * kosten.vorteil <= rest; gekauft++) {
        const vorteil = gekauft - nachteil;
        const apSchritt = basis + gekauft * kosten.vorteil;
        schritte.push({ option: opt, vorteil, ap: apSchritt });
        suche(index + 1, rest - apSchritt, schritte, summe + wert(opt, vorteil));
        schritte.pop();
      }
    }
  };
  suche(0, ap, [], 0);
  return bester;
}
