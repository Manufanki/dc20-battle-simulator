/**
 * Simulationskern: ein Kampf nach DC20, Runde für Runde, und viele Durchläufe (Monte Carlo).
 * Ohne Foundry-Bezug. Die Begegnung kommt als reine Daten (siehe `Kampfprofil` unten).
 */
import { erzeugeZufall, wuerfle, wuerfleW20 } from "./wuerfel.js";
import { planeZug, STANDARD_KOSTEN } from "./planer.js";
import { gradAusWurf, statischerSchaden } from "../regeln/treffergrade.js";
import { zaubertrickWuerfelMax, wuerfelAnzahlAufStufe } from "../regeln/zaubertricks.js";
import { AP_ABZUG, TODES_ERSCHOEPFUNG, deathSave, erschoepfungDurchTreffer } from "../regeln/deaths-door.js";

/**
 * @typedef {object} Kampfprofil
 * @property {string} id
 * @property {string} name
 * @property {"gruppe"|"gegner"} seite
 * @property {number} tp            Trefferpunkte (Maximum)
 * @property {number} [tpStart]     aktuelle TP zu Beginn (Standard: Maximum); 0 = startet in Death's Door bzw. außer Gefecht
 * @property {number} [tpTemp]      temporäre TP zu Beginn (werden zuerst abgezogen, Heilung stellt sie nicht her)
 * @property {number} rk            Rüstungsklasse
 * @property {number} [ini=0]       Initiativebonus
 * @property {number} [apMax=4]     AP je Zug (aus dc20-action-points)
 * @property {number} [stufe=1]     Charakterstufe (für Zaubertricks)
 * @property {boolean} [deathsDoor] Death's Door statt Tod bei 0 TP (Spieler und markierte NSCs)
 * @property {number} [freieAngriffe=1] Zusätzlicher Angriff / Mehrfachangriff
 * @property {boolean} [nahkampf=true]  muss sich in Runde 1 erst bewegen
 * @property {Object<string,number>} [rettung]  Rettungswurf-Boni ({str, dex, con, int, wis, cha})
 * @property {Object<string,number>} [plaetze]  freie Zauberplätze je Grad ({1: 4, 2: 2})
 * @property {boolean} [schild]     kann *Schild* als Reaktion wirken
 * @property {number} [initiativen=1] Züge je Runde (weitere Initiativen aus dc20-action-points); die AP der Runde werden aufgeteilt
 * @property {Array<{name:string, bonus:number, wuerfelMax:number, flach:number, seiten?:number}>} [angriffe]  seiten = größter Schadenswürfel
 * @property {Array<{name:string, bonus?:number, seiten:number, flach?:number, art?:"angriff"|"rettung", sg?:number, rettung?:string, halbBeiErfolg?:boolean, ziele?:number}>} [zaubertricks]
 * @property {Array<{name:string, grad:number, ap:number, art:"angriff"|"rettung", bonus?:number, wuerfelMax:number, durchschnitt:number, flach:number, sg?:number, rettung?:string, halbBeiErfolg?:boolean, ziele?:number}>} [zauber]
 * @property {Array<{name:string, ap:number, durchschnitt:number, flach:number, grad?:number, anzahl?:number}>} [heilung]
 */

export const STANDARD_OPTIONEN = Object.freeze({
  laeufe: 2000,
  maxRunden: 20,
  seed: undefined,
  tpFaktorGegner: 1,
  schadenWuerfelGegner: 0, // Stellschraube: zusätzliche Schadenswürfel je Angriff der Gegner
  angriffBonusGegner: 0,   // Stellschraube: Angriffsbonus und Rettungswurf-SG der Gegner
  rkBonusGegner: 0,        // Stellschraube: Rüstungsklasse der Gegner
  kosten: STANDARD_KOSTEN,
  kritOption: "maximal",
  bewegenInRunde1: true,
  heilenUnter: 0.25 // Verbündete unter diesem TP-Anteil werden geheilt (in Death's Door immer)
});

const SCHILD_RK = 5;
const durchschnitt = (anzahl, seiten) => anzahl * (seiten + 1) / 2;

/** Angriffsoptionen eines Profils für den Planer. Zaubertricks erscheinen mit 1 AP und mit 2 AP. */
export function angriffsOptionen(profil) {
  const optionen = (profil.angriffe ?? []).map(a => ({ ...a, ap: undefined, art: "angriff" }));
  const stufe = profil.stufe ?? 1;
  for (const z of profil.zaubertricks ?? []) {
    const basis = { name: z.name, bonus: z.bonus ?? 0, flach: z.flach ?? 0, art: z.art ?? "angriff", sg: z.sg,
      rettung: z.rettung, halbBeiErfolg: z.halbBeiErfolg ?? false, ziele: z.ziele ?? 1, zaubertrick: true, seiten: z.seiten };
    optionen.push({ ...basis, ap: 1, wuerfelMax: zaubertrickWuerfelMax(z.seiten, stufe, 1), durchschnitt: durchschnitt(1, z.seiten) });
    if (zaubertrickWuerfelMax(z.seiten, stufe, 2) > z.seiten) {
      optionen.push({ ...basis, name: `${z.name} (eigene Stufe)`, ap: 2,
        wuerfelMax: zaubertrickWuerfelMax(z.seiten, stufe, 2), durchschnitt: durchschnitt(wuerfelAnzahlAufStufe(stufe), z.seiten) });
    }
  }
  for (const z of profil.zauber ?? []) optionen.push({ ...z, art: z.art ?? "angriff", bonus: z.bonus ?? 0 });
  return optionen;
}

/**
 * Stellschrauben „Schadenswürfel“ und „Angriffsbonus“ auf eine Angriffsoption anwenden.
 * Zusätzliche Würfel haben die Größe des größten Schadenswürfels (ohne Angabe W6).
 */
export function verstaerke(opt, wuerfel = 0, bonus = 0) {
  const neu = { ...opt };
  if (wuerfel && (opt.wuerfelMax > 0 || opt.durchschnitt > 0)) {
    const seiten = opt.seiten || 6;
    neu.wuerfelMax = (opt.wuerfelMax ?? 0) + wuerfel * seiten;
    neu.durchschnitt = (opt.durchschnitt ?? 0) + wuerfel * (seiten + 1) / 2;
  }
  if (bonus) {
    neu.bonus = (opt.bonus ?? 0) + bonus;
    if (opt.sg !== undefined) neu.sg = opt.sg + bonus;
  }
  return neu;
}

function erzeugeKaempfer(profil, optionen) {
  const gegner = profil.seite === "gegner";
  const faktor = gegner ? optionen.tpFaktorGegner : 1;
  const wuerfel = gegner ? optionen.schadenWuerfelGegner ?? 0 : 0;
  const bonus = gegner ? optionen.angriffBonusGegner ?? 0 : 0;
  const rk = profil.rk + (gegner ? optionen.rkBonusGegner ?? 0 : 0);
  const tpMax = Math.max(1, Math.round(profil.tp * faktor));
  // Aktuelle TP zu Beginn (aus Foundry). Bei 0 TP startet die Kreatur in Death's Door oder ist schon außer Gefecht.
  const start = Math.max(0, Math.min(profil.tpStart ?? profil.tp, profil.tp));
  const tp = start > 0 ? Math.max(1, Math.round(start * faktor)) : 0;
  const zustand = tp > 0 ? "aktiv" : profil.deathsDoor ? "deathsDoor" : "tot";
  return {
    profil,
    angriffe: angriffsOptionen(profil).map(o => verstaerke(o, wuerfel, bonus)),
    heilung: (profil.heilung ?? []).map(h => ({ ...h, rest: h.anzahl ?? Infinity })),
    plaetze: { ...(profil.plaetze ?? {}) },
    tpMax,
    rk,
    tp,
    temp: Math.max(0, profil.tpTemp ?? 0),
    erschoepfung: 0,
    zustand, // aktiv | deathsDoor | bewusstlos | tot
    geliehen: 0,
    schaden: 0,
    geheilt: 0,
    schildAktiv: false,
    ausweichen: false,
    warInDeathsDoor: zustand === "deathsDoor"
  };
}

const kaempft = k => k.zustand === "aktiv" || k.zustand === "deathsDoor";

function platzFrei(k, grad) {
  return Object.entries(k.plaetze).some(([g, n]) => Number(g) >= grad && n > 0);
}

function nimmPlatz(k, grad) {
  const g = Object.keys(k.plaetze).map(Number).filter(x => x >= grad && k.plaetze[x] > 0).sort((a, b) => a - b)[0];
  if (g === undefined) return false;
  k.plaetze[g]--;
  return true;
}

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
  if (ziel.temp > 0) {
    const puffer = Math.min(ziel.temp, schaden);
    ziel.temp -= puffer;
    schaden -= puffer;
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

/** Reaktion *Schild*: wandelt einen knappen Treffer in einen Fehlschlag, kostet 1 AP aus dem nächsten Zug. */
function versucheSchild(ziel, w20, bonus) {
  if (ziel.schildAktiv) return gradAusWurf(w20, bonus, ziel.rk + SCHILD_RK);
  if (!ziel.profil.schild || ziel.zustand !== "aktiv" || ziel.geliehen > 0 || w20 === 20) return null;
  const mitSchild = gradAusWurf(w20, bonus, ziel.rk + SCHILD_RK);
  if (mitSchild.hit || !nimmPlatz(ziel, 1)) return null;
  ziel.geliehen = 1;
  ziel.schildAktiv = true;
  return mitSchild;
}

/** Heilt den bedürftigsten Verbündeten, wenn es nötig ist und AP reichen. Liefert die verbrauchten AP. */
function heile(k, alle, ap, optionen, protokoll, runde) {
  if (!k.heilung.length) return 0;
  const freunde = alle.filter(x => x.profil.seite === k.profil.seite && x.zustand !== "tot");
  const beduerftig = freunde
    .filter(x => x.zustand !== "aktiv" || x.tp / x.tpMax < optionen.heilenUnter)
    .sort((a, b) => (a.zustand === "aktiv") - (b.zustand === "aktiv") || a.tp / a.tpMax - b.tp / b.tpMax)[0];
  if (!beduerftig) return 0;
  const mittel = k.heilung
    .filter(h => h.rest > 0 && h.ap <= ap && (!(h.grad > 0) || platzFrei(k, h.grad)))
    .sort((a, b) => a.ap - b.ap || (b.durchschnitt + b.flach) - (a.durchschnitt + a.flach))[0];
  if (!mittel) return 0;
  if (mittel.grad > 0) nimmPlatz(k, mittel.grad);
  mittel.rest--;
  const menge = Math.max(1, Math.floor(mittel.durchschnitt + mittel.flach));
  if (beduerftig.zustand !== "aktiv") { beduerftig.zustand = "aktiv"; beduerftig.tp = 0; }
  beduerftig.tp = Math.min(beduerftig.tpMax, beduerftig.tp + menge);
  k.geheilt += menge;
  protokoll?.push({ runde, wer: k.profil.name, ziel: beduerftig.profil.name, angriff: mittel.name, ereignis: "heilt", menge });
  return mittel.ap;
}

function fuehreAngriffAus(k, schritt, ziel, zufall, optionen, runde, protokoll) {
  const opt = schritt.option;
  let vorteil = schritt.vorteil;
  if (ziel.ausweichen) { vorteil -= 1; ziel.ausweichen = false; }
  const w20 = wuerfleW20(zufall, vorteil);
  let { degree, hit } = gradAusWurf(w20, opt.bonus, ziel.rk);
  let schild = false;
  if (hit) {
    const mitSchild = versucheSchild(ziel, w20, opt.bonus);
    if (mitSchild) { ({ degree, hit } = mitSchild); schild = !hit; }
  }
  const schaden = hit ? statischerSchaden(opt.wuerfelMax, opt.flach, degree, optionen.kritOption) : 0;
  if (hit) {
    k.schaden += ziel.zustand === "aktiv" ? Math.min(schaden, ziel.tp) : 0;
    nimmTreffer(ziel, degree, schaden);
  }
  protokoll?.push({ runde, wer: k.profil.name, ziel: ziel.profil.name, angriff: opt.name, vorteil, w20,
    grad: schild ? "schild" : degree, schaden, zielZustand: ziel.zustand, zielTp: ziel.tp });
}

function fuehreRettungAus(k, schritt, feinde, zufall, runde, protokoll) {
  const opt = schritt.option;
  const ziele = feinde.filter(kaempft).sort((a, b) => (a.zustand !== "aktiv") - (b.zustand !== "aktiv") || a.tp - b.tp)
    .slice(0, opt.ziele ?? 1);
  const voll = Math.floor(opt.durchschnitt + opt.flach);
  for (const ziel of ziele) {
    const w20 = wuerfle(zufall, 20);
    const gelungen = w20 + (ziel.profil.rettung?.[opt.rettung] ?? 0) >= opt.sg;
    const schaden = gelungen ? (opt.halbBeiErfolg ? Math.floor(voll / 2) : 0) : voll;
    if (schaden > 0) {
      k.schaden += ziel.zustand === "aktiv" ? Math.min(schaden, ziel.tp) : 0;
      nimmTreffer(ziel, gelungen ? "normal" : "heavy", schaden);
    }
    protokoll?.push({ runde, wer: k.profil.name, ziel: ziel.profil.name, angriff: opt.name, w20,
      grad: gelungen ? "rettungGelingt" : "rettungMisslingt", schaden, zielZustand: ziel.zustand, zielTp: ziel.tp });
  }
}

function zug(k, alle, runde, zufall, optionen, protokoll) {
  k.schildAktiv = false;
  k.ausweichen = false;
  if (!kaempft(k)) return;
  const ersterZug = k.letzteRunde !== runde;
  k.letzteRunde = runde;

  if (ersterZug && k.zustand === "deathsDoor") {
    const w = wuerfle(zufall, 20);
    const e = deathSave(w);
    if (e.erschoepfung) erschoepfe(k, e.erschoepfung);
    if (k.zustand === "tot") { protokoll?.push({ runde, wer: k.profil.name, ereignis: "stirbt", w20: w }); return; }
    if (e.bewusstlos) { k.zustand = "bewusstlos"; protokoll?.push({ runde, wer: k.profil.name, ereignis: "bewusstlos", w20: w }); return; }
    if (e.verlaesst) { k.zustand = "aktiv"; k.tp = Math.min(k.tpMax, e.tp); }
    protokoll?.push({ runde, wer: k.profil.name, ereignis: "deathSave", w20: w });
  }

  // AP der Runde: bei weiteren Initiativen auf die Züge aufgeteilt (gemeinsamer Pool wie in dc20-action-points)
  if (ersterZug) {
    const apMax = k.profil.apMax ?? 4;
    k.apPool = (k.zustand === "deathsDoor" ? Math.max(0, apMax - AP_ABZUG) : apMax) - k.geliehen;
    k.geliehen = 0;
    k.zuegeOffen = Math.max(1, k.profil.initiativen ?? 1);
    if (optionen.bewegenInRunde1 && runde === 1 && (k.profil.nahkampf ?? true)) k.apPool -= optionen.kosten.bewegen;
  }
  if (k.zustand === "deathsDoor") k.apPool = Math.min(k.apPool, Math.max(0, (k.profil.apMax ?? 4) - AP_ABZUG));
  const anteil = Math.ceil(Math.max(0, k.apPool) / Math.max(1, k.zuegeOffen));
  k.zuegeOffen = Math.max(1, k.zuegeOffen - 1);
  let ap = anteil;
  if (ap <= 0) return;
  k.apPool -= anteil;

  ap -= heile(k, alle, ap, optionen, protokoll, runde);
  if (ap <= 0 || !k.angriffe.length) return;

  const feinde = alle.filter(x => x.profil.seite !== k.profil.seite);
  let ziel = waehleZiel(feinde);
  if (!ziel) return;

  const plan = gemerkterPlan(k, ap, ziel, feinde.filter(kaempft).length, optionen);

  let rest = ap;
  for (const schritt of plan.schritte) {
    if (!kaempft(ziel)) ziel = waehleZiel(feinde);
    if (!ziel) break;
    if (schritt.option.grad > 0 && !nimmPlatz(k, schritt.option.grad)) continue;
    rest -= schritt.ap;
    if (schritt.option.art === "rettung") fuehreRettungAus(k, schritt, feinde, zufall, runde, protokoll);
    else fuehreAngriffAus(k, schritt, ziel, zufall, optionen, runde, protokoll);
  }

  // Übrige AP: Ausweichen (Nachteil auf den nächsten Angriff gegen diese Kreatur)
  if (rest >= optionen.kosten.ausweichen && kaempft(k)) {
    k.ausweichen = true;
    protokoll?.push({ runde, wer: k.profil.name, ereignis: "weichtAus" });
  }
}

/**
 * Der Planer probiert alle Kombinationen aus und ist der teuerste Teil der Simulation. Sein Ergebnis hängt nur
 * von wenigen Werten ab (AP, Ziel-RK, Rettungswürfe, Zahl der Ziele, freie Zauberplätze), die sich über viele
 * Durchläufe wiederholen. Deshalb merkt sich jedes Profil seine Pläne (je Satz Stellschrauben und Kosten).
 */
const planSpeicher = new WeakMap();

function gemerkterPlan(k, ap, ziel, zielAnzahl, optionen) {
  let jeProfil = planSpeicher.get(k.profil);
  if (!jeProfil) planSpeicher.set(k.profil, jeProfil = new Map());
  const plaetze = Array.from({ length: 9 }, (_, i) => (platzFrei(k, i + 1) ? 1 : 0)).join("");
  const rettung = ziel.profil.rettung ?? {};
  const schluessel = [optionen.schadenWuerfelGegner ?? 0, optionen.angriffBonusGegner ?? 0, optionen.kritOption,
    JSON.stringify(optionen.kosten), ap, ziel.rk, JSON.stringify(rettung), zielAnzahl, plaetze].join("|");
  let plan = jeProfil.get(schluessel);
  if (!plan) {
    const gefunden = planeZug({ optionen: k.angriffe, ap, ac: ziel.rk, rettung, zielAnzahl,
      platzFrei: g => platzFrei(k, g), freieAngriffe: k.profil.freieAngriffe ?? 1,
      kosten: optionen.kosten, kritOption: optionen.kritOption });
    // Optionen als Index speichern: jeder Durchlauf hat eigene (gleich gebaute) Angriffsobjekte.
    plan = gefunden.schritte.map(s => ({ index: k.angriffe.indexOf(s.option), vorteil: s.vorteil, ap: s.ap }));
    jeProfil.set(schluessel, plan);
  }
  return { schritte: plan.map(s => ({ option: k.angriffe[s.index], vorteil: s.vorteil, ap: s.ap })) };
}

function momentaufnahme(alle) {
  return alle.map(k => ({ tp: k.tp, erschoepfung: k.erschoepfung, zustand: k.zustand, schaden: k.schaden, geheilt: k.geheilt }));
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
    .flatMap(k => Array.from({ length: Math.max(1, k.profil.initiativen ?? 1) }, () => k))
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
