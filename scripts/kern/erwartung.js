/**
 * Exakter Erwartungswert eines Angriffs nach DC20. Der AP-Planer wählt damit seinen Zug.
 */
import { wahrscheinlichkeitW20 } from "./wuerfel.js";
import { gradAusWurf, statischerSchaden } from "../regeln/treffergrade.js";

/**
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
