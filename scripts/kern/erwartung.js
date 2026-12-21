/**
 * Exakte Erwartungswerte. Der AP-Planer wählt damit seinen Zug.
 */
import { wahrscheinlichkeitW20 } from "./wuerfel.js";
import { gradAusWurf, statischerSchaden } from "../regeln/treffergrade.js";

/**
 * Angriff mit Trefferwurf (Waffe, Angriffszauber).
 * @param {{bonus:number, wuerfelMax:number, flach:number}} angriff
 * @param {number} ac
 * @param {number} vorteil  Vorteilsstufe nach Penalty und gekauftem Vorteil
 * @param {string} kritOption
 * @returns {{schaden:number, treffer:number}}
 */
export function erwarteterSchaden(angriff, ac, vorteil = 0, kritOption = "maximal") {
  let schaden = 0;
  let treffer = 0;
  for (let r = 1; r <= 20; r++) {
    const p = wahrscheinlichkeitW20(r, vorteil);
    const { degree, hit } = gradAusWurf(r, angriff.bonus, ac);
    if (!hit) continue;
    treffer += p;
    schaden += p * statischerSchaden(angriff.wuerfelMax, angriff.flach, degree, kritOption);
  }
  return { schaden, treffer };
}

/** Chance, dass ein Rettungswurf mit `bonus` gegen `sg` misslingt (5e: keine automatischen Erfolge). */
export function chanceMisslingt(sg, bonus = 0) {
  const noetig = sg - bonus; // Wurf ≥ noetig gelingt
  return Math.min(1, Math.max(0, (noetig - 1) / 20));
}

/**
 * Rettungswurf-Zauber gegen ein Ziel.
 * Annahme (offen, Manuel fragen): Schaden nach 5e-Durchschnitt, halb bei Erfolg, wenn `halbBeiErfolg`.
 */
export function erwarteterRettungsSchaden(zauber, rettungsBonus) {
  const p = chanceMisslingt(zauber.sg, rettungsBonus);
  const voll = zauber.durchschnitt + zauber.flach;
  return p * voll + (1 - p) * (zauber.halbBeiErfolg ? Math.floor(voll / 2) : 0);
}
