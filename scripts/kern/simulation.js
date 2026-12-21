/**
 * Simulationskern: ein Kampf nach DC20, Runde für Runde, und viele Durchläufe (Monte Carlo).
 * Ohne Foundry-Bezug. Die Begegnung kommt als reine Daten (siehe `Kampfprofil` unten).
 */
import { erzeugeZufall, wuerfle, wuerfleW20 } from "./wuerfel.js";
import { planeZug, STANDARD_KOSTEN } from "./planer.js";
import { gradAusWurf, statischerSchaden } from "../regeln/treffergrade.js";
import { zaubertrickWuerfelMax } from "../regeln/zaubertricks.js";
import { AP_ABZUG, TODES_ERSCHOEPFUNG, deathSave, erschoepfungDurchTreffer } from "../regeln/deaths-door.js";

/**
 * @typedef {object} Kampfprofil
 * @property {string} id
 * @property {string} name
 * @property {"gruppe"|"gegner"} seite
 * @property {number} tp            Trefferpunkte (Maximum)
 * @property {number} [tpStart]     aktuelle TP zu Beginn (Standard: Maximum)
 * @property {number} rk            Rüstungsklasse
 * @property {number} [ini=0]       Initiativebonus
 * @property {number} [apMax=4]     AP je Zug (aus dc20-action-points)
 * @property {number} [stufe=1]     Charakterstufe (für Zaubertricks)
 * @property {boolean} [deathsDoor] Death's Door statt Tod bei 0 TP (Spieler und markierte NSCs)
 * @property {number} [freieAngriffe=1] Zusätzlicher Angriff / Mehrfachangriff
 * @property {boolean} [nahkampf=true]  muss sich in Runde 1 erst bewegen
 * @property {Array<{name:string, bonus:number, wuerfelMax:number, flach:number}>} [angriffe]
 * @property {Array<{name:string, bonus:number, seiten:number, flach:number}>} [zaubertricks]
 */

export const STANDARD_OPTIONEN = Object.freeze({
  laeufe: 2000,
  maxRunden: 20,
  seed: undefined,
  tpFaktorGegner: 1,
  kosten: STANDARD_KOSTEN,
  kritOption: "maximal",
  bewegenInRunde1: true
});

/** Angriffsoptionen eines Profils für den Planer. Zaubertricks erscheinen mit 1 AP und mit 2 AP. */
export function angriffsOptionen(profil) {
  const optionen = (profil.angriffe ?? []).map(a => ({ ...a, ap: undefined }));
  for (const z of profil.zaubertricks ?? []) {
    const stufe = profil.stufe ?? 1;
    optionen.push({ name: z.name, bonus: z.bonus, flach: z.flach ?? 0, ap: 1,
      wuerfelMax: zaubertrickWuerfelMax(z.seiten, stufe, 1), zaubertrick: true });
    if (zaubertrickWuerfelMax(z.seiten, stufe, 2) > z.seiten) {
      optionen.push({ name: `${z.name} (eigene Stufe)`, bonus: z.bonus, flach: z.flach ?? 0, ap: 2,
        wuerfelMax: zaubertrickWuerfelMax(z.seiten, stufe, 2), zaubertrick: true });
    }
  }
  return optionen;
}

function erzeugeKaempfer(profil, optionen) {
  const faktor = profil.seite === "gegner" ? optionen.tpFaktorGegner : 1;
  const tpMax = Math.max(1, Math.round(profil.tp * faktor));
  const start = Math.min(profil.tpStart ?? profil.tp, profil.tp);
  return {
    profil,
    angriffe: angriffsOptionen(profil),
    tpMax,
    tp: Math.max(1, Math.round(start * faktor)),
    erschoepfung: 0,
    zustand: "aktiv", // aktiv | deathsDoor | bewusstlos | tot
    geliehen: 0,
    schaden: 0,
    warInDeathsDoor: false
  };
}

const kaempft = k => k.zustand === "aktiv" || k.zustand === "deathsDoor";

function waehleZiel(gegner) {
  const stehend = gegner.filter(k => k.zustand === "aktiv");
  const pool = stehend.length ? stehend : gegner.filter(k => k.zustand === "deathsDoor");
  if (!pool.length) return null;
  return pool.reduce((a, b) => (b.tp < a.tp ? b : a));
}

function erschoepfe(k, stufen) {
  k.erschoepfung += stufen;
  if (k.erschoepfung >= TODES_ERSCHOEPFUNG) k.zustand = "tot";
}

function nimmTreffer(ziel, grad, schaden) {
  if (ziel.zustand === "deathsDoor" || ziel.zustand === "bewusstlos") {
    erschoepfe(ziel, erschoepfungDurchTreffer(grad));
    return;
  }
  ziel.tp -= schaden;
  if (ziel.tp > 0) return;
  ziel.tp = 0;
  if (ziel.profil.deathsDoor) {
    ziel.zustand = "deathsDoor";
    ziel.warInDeathsDoor = true;
    erschoepfe(ziel, 1);
  } else {
    ziel.zustand = "tot";
  }
}

function zug(k, alle, runde, zufall, optionen, protokoll) {
  if (!kaempft(k)) return;

  if (k.zustand === "deathsDoor") {
    const w = wuerfle(zufall, 20);
    const e = deathSave(w);
    if (e.erschoepfung) erschoepfe(k, e.erschoepfung);
    if (k.zustand === "tot") { protokoll?.push({ runde, wer: k.profil.name, ereignis: "stirbt", w20: w }); return; }
    if (e.bewusstlos) { k.zustand = "bewusstlos"; protokoll?.push({ runde, wer: k.profil.name, ereignis: "bewusstlos", w20: w }); return; }
    if (e.verlaesst) { k.zustand = "aktiv"; k.tp = Math.min(k.tpMax, e.tp); }
    protokoll?.push({ runde, wer: k.profil.name, ereignis: "deathSave", w20: w });
  }

  const apMax = k.profil.apMax ?? 4;
  let ap = (k.zustand === "deathsDoor" ? Math.max(0, apMax - AP_ABZUG) : apMax) - k.geliehen;
  k.geliehen = 0;
  if (optionen.bewegenInRunde1 && runde === 1 && (k.profil.nahkampf ?? true)) ap -= optionen.kosten.bewegen;
  if (ap <= 0 || !k.angriffe.length) return;

  const feinde = alle.filter(x => x.profil.seite !== k.profil.seite);
  let ziel = waehleZiel(feinde);
  if (!ziel) return;

  const plan = planeZug({ optionen: k.angriffe, ap, ac: ziel.profil.rk,
    freieAngriffe: k.profil.freieAngriffe ?? 1, kosten: optionen.kosten, kritOption: optionen.kritOption });

  for (const schritt of plan.schritte) {
    if (!kaempft(ziel)) ziel = waehleZiel(feinde);
    if (!ziel) break;
    const w20 = wuerfleW20(zufall, schritt.vorteil);
    const { degree, hit } = gradAusWurf(w20, schritt.option.bonus, ziel.profil.rk);
    const schaden = hit ? statischerSchaden(schritt.option.wuerfelMax, schritt.option.flach, degree, optionen.kritOption) : 0;
    if (hit) {
      k.schaden += ziel.zustand === "aktiv" ? Math.min(schaden, ziel.tp) : 0;
      nimmTreffer(ziel, degree, schaden);
    }
    protokoll?.push({ runde, wer: k.profil.name, ziel: ziel.profil.name, angriff: schritt.option.name,
      vorteil: schritt.vorteil, w20, grad: degree, schaden, zielZustand: ziel.zustand, zielTp: ziel.tp });
  }
}

function momentaufnahme(alle) {
  return alle.map(k => ({ tp: k.tp, erschoepfung: k.erschoepfung, zustand: k.zustand, schaden: k.schaden }));
}

function seiteBesiegt(alle, seite) {
  return !alle.some(k => k.profil.seite === seite && kaempft(k));
}

/**
 * Ein einzelner Kampf.
 * @param {Kampfprofil[]} profile
 * @returns {{sieger:"gruppe"|"gegner"|"offen", runden:number, verlauf:Array, protokoll?:Array, kaempfer:Array}}
 */
export function simuliereKampf(profile, opt = {}, zufall = erzeugeZufall(opt.seed), mitProtokoll = false) {
  const optionen = { ...STANDARD_OPTIONEN, ...opt, kosten: { ...STANDARD_KOSTEN, ...(opt.kosten ?? {}) } };
  const alle = profile.map(p => erzeugeKaempfer(p, optionen));
  const reihenfolge = alle
    .map(k => ({ k, ini: wuerfle(zufall, 20) + (k.profil.ini ?? 0) + zufall() * 0.01 }))
    .sort((a, b) => b.ini - a.ini)
    .map(x => x.k);
  const protokoll = mitProtokoll ? [] : undefined;
  const verlauf = [momentaufnahme(alle)];
  let sieger = "offen";
  let runde = 0;

  while (runde < optionen.maxRunden && sieger === "offen") {
    runde++;
    for (const k of reihenfolge) {
      zug(k, alle, runde, zufall, optionen, protokoll);
      if (seiteBesiegt(alle, "gegner")) { sieger = "gruppe"; break; }
      if (seiteBesiegt(alle, "gruppe")) { sieger = "gegner"; break; }
    }
    verlauf.push(momentaufnahme(alle));
  }
  return { sieger, runden: runde, verlauf, protokoll, kaempfer: alle };
}
