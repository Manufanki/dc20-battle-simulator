/**
 * AP-Planer: verteilt die AP eines Zugs auf Angriffe, Zauber und gekauften Vorteil,
 * so dass der erwartete Schaden am größten ist.
 */
import { erwarteterSchaden, erwarteterRettungsSchaden } from "./erwartung.js";
import { nachteilFuer } from "../regeln/penalty.js";

export const MAX_AP = 12;

export const STANDARD_KOSTEN = Object.freeze({
  angriff: 1,   // Angreifen (Wiki: dc20-action-points.md)
  bewegen: 1,   // Bewegen
  vorteil: 1,   // je Stufe Vorteil, die einen Nachteil aufhebt
  ausweichen: 1 // Ausweichen: Nachteil auf den nächsten Angriff gegen dich
});

/**
 * Plant einen Zug.
 * @param {object} p
 * @param {Array<object>} p.optionen  Angriffsoptionen. `art: "rettung"` = Rettungswurf-Zauber (kein W20 des Angreifers,
 *        zählt nicht für die Penalty). `grad > 0` = Zauber mit Grad, höchstens einmal je Zug und nur mit freiem Platz.
 * @param {number} p.ap            verfügbare AP
 * @param {number} p.ac            RK des Ziels
 * @param {object} [p.rettung]     Rettungswurf-Boni des Ziels ({dex: 2, ...})
 * @param {number} [p.zielAnzahl]  wie viele Gegner eine Fläche höchstens trifft
 * @param {(grad:number)=>boolean} [p.platzFrei]  ob ein Zauberplatz ≥ grad frei ist
 * @param {number} [p.freieAngriffe=1]
 * @param {object} [p.kosten]
 * @param {string} [p.kritOption]
 * @returns {{schaden:number, schritte:Array<{option:object, vorteil:number, ap:number}>}}
 */
export function planeZug({ optionen, ap, ac, rettung = {}, zielAnzahl = 1, platzFrei = () => true,
  freieAngriffe = 1, kosten = STANDARD_KOSTEN, kritOption = "maximal" }) {
  // Schutz vor Endlosschleifen: jede Aktion kostet mindestens 1 AP, höchstens MAX_AP AP werden geplant.
  // (Mit 0 AP Kosten, etwa durch eine Einstellung „Angriff kostet 0 AP“, würde die Suche nie enden.)
  const kostet = wert => (Number.isFinite(Number(wert)) && Number(wert) >= 1 ? Number(wert) : 1);
  kosten = { ...kosten, angriff: kostet(kosten.angriff), vorteil: kostet(kosten.vorteil) };
  ap = Math.min(MAX_AP, Math.max(0, Math.floor(Number(ap) || 0)));
  const nutzbar = optionen.filter(o => !(o.grad > 0) || platzFrei(o.grad));
  const cache = new Map();
  const wert = (opt, vorteil) => {
    const key = `${nutzbar.indexOf(opt)}|${vorteil}`;
    if (!cache.has(key)) {
      cache.set(key, opt.art === "rettung"
        ? erwarteterRettungsSchaden(opt, rettung[opt.rettung] ?? 0) * Math.min(opt.ziele ?? 1, zielAnzahl)
        : erwarteterSchaden(opt, ac, vorteil, kritOption).schaden);
    }
    return cache.get(key);
  };

  let bester = { schaden: 0, schritte: [] };
  const suche = (wurf, rest, schritte, summe, benutzt) => {
    if (summe > bester.schaden + 1e-9) bester = { schaden: summe, schritte: [...schritte] };
    for (const opt of nutzbar) {
      if (opt.grad > 0 && benutzt.has(opt)) continue;
      const basis = opt.ap === undefined ? kosten.angriff : kostet(opt.ap);
      if (opt.art === "rettung") {
        if (basis > rest) continue;
        schritte.push({ option: opt, vorteil: 0, ap: basis });
        if (opt.grad > 0) benutzt.add(opt);
        suche(wurf, rest - basis, schritte, summe + wert(opt, 0), benutzt);
        benutzt.delete(opt);
        schritte.pop();
        continue;
      }
      const nachteil = nachteilFuer(wurf, freieAngriffe);
      for (let gekauft = 0; basis + gekauft * kosten.vorteil <= rest; gekauft++) {
        const vorteil = gekauft - nachteil;
        const apSchritt = basis + gekauft * kosten.vorteil;
        schritte.push({ option: opt, vorteil, ap: apSchritt });
        if (opt.grad > 0) benutzt.add(opt);
        suche(wurf + 1, rest - apSchritt, schritte, summe + wert(opt, vorteil), benutzt);
        benutzt.delete(opt);
        schritte.pop();
      }
    }
  };
  suche(0, ap, [], 0, new Set());
  return bester;
}
