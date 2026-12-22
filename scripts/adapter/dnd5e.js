/**
 * Liest dnd5e-Akteure (System 5.x) als Kampfprofil für den Simulationskern.
 * Der Akteur wird nur gelesen, nie geändert. Mit „Auf Gegner anwenden“ veränderte Werte werden auf das
 * Original zurückgerechnet (Flags `tpOriginal` und `angewendet`), damit die Regler nicht doppelt wirken.
 */
import { zerlegeFormel, leseBonus, angriffeAusText } from "./formel.js";
import { ohneAngewendet } from "./anwenden.js";

export const MODULE_ID = "dc20-battle-simulator";

const MEHRFACH = /multiattack|mehrfachangriff/i;
const ZUSATZ = /extra attack|zus(ä|ae)tzlicher angriff/i;
const ZWEI_ZUSATZ = /two extra attacks|zwei zus(ä|ae)tzliche angriffe/i;
const DREI_ZUSATZ = /three extra attacks|drei zus(ä|ae)tzliche angriffe/i;

const SCHILD = /^(shield|schild)$/i;
const ATTRIBUTE = ["str", "dex", "con", "int", "wis", "cha"];

function aktivitaeten(item, typ) {
  return Array.from(item.system?.activities ?? []).filter(a => a.type === typ);
}

/** AP-Kosten eines Zaubers: Bonusaktion 1 AP, sonst 2 AP (Wiki: Faustregel für 5e-Konvertierungen). */
function zauberAp(akt, item) {
  const art = akt.activation?.type ?? item.system?.activation?.type;
  return art === "bonus" ? 1 : 2;
}

/** Wie viele Ziele eine Aktivität trifft: Fläche → `flaechenZiele`, sonst Anzahl oder 1. */
function zielAnzahl(akt, flaechenZiele) {
  if (akt.target?.template?.type) return flaechenZiele;
  const n = Number(akt.target?.affects?.count);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function schadenAus(akt) {
  const teile = (akt.labels?.damage ?? []).map(d => zerlegeFormel(d.formula));
  return {
    wuerfelMax: teile.reduce((s, d) => s + d.wuerfelMax, 0),
    durchschnitt: teile.reduce((s, d) => s + d.durchschnitt, 0),
    flach: teile.reduce((s, d) => s + d.flach, 0),
    seiten: teile.reduce((m, d) => Math.max(m, d.seiten), 0)
  };
}

function rettungsAttribut(akt) {
  return akt.ability ?? Array.from(akt.save?.ability ?? [])[0] ?? "dex";
}

/** Freie Angriffe aus Mehrfachangriff (NSC) oder Zusätzlichem Angriff (SC). */
export function freieAngriffe(actor) {
  let frei = 1;
  for (const item of actor.items ?? []) {
    const name = item.name ?? "";
    if (MEHRFACH.test(name)) frei = Math.max(frei, angriffeAusText(item.system?.description?.value));
    if (DREI_ZUSATZ.test(name)) frei = Math.max(frei, 4);
    else if (ZWEI_ZUSATZ.test(name)) frei = Math.max(frei, 3);
    else if (ZUSATZ.test(name)) frei = Math.max(frei, 2);
  }
  return frei;
}

/**
 * Baut ein Kampfprofil aus einem dnd5e-Akteur.
 * @param {Actor} actor
 * @param {{id:string, seite:"gruppe"|"gegner", apMax:number, deathsDoor:boolean}} rahmen
 */
export function profilAusAkteur(actor, rahmen) {
  const sys = actor.system ?? {};
  const flaechenZiele = rahmen.flaechenZiele ?? 2;
  const angriffe = [];
  const zaubertricks = [];
  const zauber = [];
  const heilung = [];
  let nahkampf = false;
  let schild = false;

  for (const item of actor.items ?? []) {
    const istZauber = item.type === "spell";
    const grad = Number(item.system?.level) || 0;
    const istZaubertrick = istZauber && grad === 0;
    if (istZauber && SCHILD.test(item.name ?? "")) { schild = true; continue; }
    if (istZauber && item.system?.preparation?.mode === "prepared" && item.system?.preparation?.prepared === false) continue;
    const angewendet = item.getFlag?.(MODULE_ID, "angewendet");
    const original = (akt, eintrag) => ohneAngewendet(eintrag, angewendet, akt.id);
    const ersterTeil = akt => angewendet?.original?.aktivitaeten?.[akt.id]?.parts?.[0] ?? akt.damage?.parts?.[0];

    for (const akt of aktivitaeten(item, "heal")) {
      const formel = zerlegeFormel(akt.labels?.damage?.[0]?.formula);
      if (!formel.durchschnitt && !formel.flach) continue;
      const verbrauch = item.type === "consumable" ? Number(item.system?.quantity) || 1 : undefined;
      heilung.push({ name: item.name, ap: istZauber ? zauberAp(akt, item) : 1, durchschnitt: formel.durchschnitt,
        flach: formel.flach, grad: istZauber ? grad : 0, anzahl: verbrauch });
    }

    for (const akt of aktivitaeten(item, "attack")) {
      const bonus = leseBonus(akt.labels?.toHit);
      const schaden = schadenAus(akt);
      if (istZaubertrick) {
        const teil = ersterTeil(akt);
        const seiten = Number(teil?.denomination) * (Number(teil?.number) || 1);
        if (seiten) zaubertricks.push(original(akt, { name: item.name, art: "angriff", bonus, seiten, flach: schaden.flach }));
        continue;
      }
      if (!schaden.wuerfelMax && !schaden.flach) continue;
      if (istZauber) {
        zauber.push(original(akt, { name: item.name, grad, ap: zauberAp(akt, item), art: "angriff", bonus, ...schaden }));
        continue;
      }
      if ((akt.attack?.type?.value ?? "melee") === "melee") nahkampf = true;
      angriffe.push(original(akt, { name: akt.name && akt.name !== item.name ? `${item.name}: ${akt.name}` : item.name, bonus,
        wuerfelMax: schaden.wuerfelMax, flach: schaden.flach, seiten: schaden.seiten }));
    }

    if (!istZauber) continue;
    for (const akt of aktivitaeten(item, "save")) {
      const schaden = schadenAus(akt);
      if (!schaden.durchschnitt && !schaden.flach) continue;
      const basis = { name: item.name, art: "rettung", sg: Number(akt.save?.dc?.value) || 10, rettung: rettungsAttribut(akt),
        halbBeiErfolg: akt.damage?.onSave === "half", ziele: zielAnzahl(akt, flaechenZiele) };
      if (istZaubertrick) {
        const teil = ersterTeil(akt);
        const seiten = Number(teil?.denomination) * (Number(teil?.number) || 1);
        if (seiten) zaubertricks.push(original(akt, { ...basis, seiten, flach: schaden.flach }));
      } else {
        zauber.push(original(akt, { ...basis, grad, ap: zauberAp(akt, item), ...schaden }));
      }
    }
  }

  const plaetze = {};
  for (let g = 1; g <= 9; g++) {
    const n = Number(sys.spells?.[`spell${g}`]?.value) || 0;
    if (n) plaetze[g] = n;
  }
  const pakt = sys.spells?.pact;
  if (Number(pakt?.value) && Number(pakt?.level)) plaetze[pakt.level] = (plaetze[pakt.level] ?? 0) + Number(pakt.value);

  const rettung = Object.fromEntries(ATTRIBUTE.map(a => [a, Number(sys.abilities?.[a]?.save?.value ?? sys.abilities?.[a]?.save ?? sys.abilities?.[a]?.mod) || 0]));

  return {
    id: rahmen.id,
    name: actor.name,
    seite: rahmen.seite,
    ...trefferpunkte(actor),
    rk: (Number(sys.attributes?.ac?.value) || 10) - (Number(actor.getFlag?.(MODULE_ID, "rkAngewendet")?.rk) || 0),
    ini: Number(sys.attributes?.init?.total ?? sys.attributes?.init?.mod) || 0,
    apMax: rahmen.apMax,
    stufe: Number(sys.details?.level ?? sys.attributes?.spell?.level) || 1,
    deathsDoor: rahmen.deathsDoor,
    freieAngriffe: freieAngriffe(actor),
    nahkampf: nahkampf || (!zaubertricks.length && !angriffe.length && !zauber.length),
    rettung,
    plaetze,
    schild,
    angriffe,
    zaubertricks,
    zauber,
    heilung,
    bild: actor.img
  };
}

/**
 * TP für die Simulation. Wurden die TP mit „TP übernehmen“ skaliert, zählt das Original,
 * damit der Faktor nicht doppelt wirkt. Aktuelle TP behalten ihren Anteil am Maximum.
 */
export function trefferpunkte(actor) {
  const hp = actor.system?.attributes?.hp ?? {};
  const max = Number(hp.effectiveMax ?? hp.max) || Number(hp.max) || 1; // mit temporärem Maximum
  const wert = Number.isFinite(Number(hp.value)) ? Number(hp.value) : max;
  const temp = Math.max(0, Number(hp.temp) || 0);
  const original = actor.getFlag?.(MODULE_ID, "tpOriginal");
  const ergebnis = !original?.max
    ? { tp: max, tpStart: Math.min(max, Math.max(0, wert)) }
    : { tp: original.max, tpStart: Math.max(0, Math.round((wert / max) * original.max)) };
  if (temp) ergebnis.tpTemp = temp;
  return ergebnis;
}

/** Death's Door für NSCs nur mit Markierung (Manuel, 2026-12-21). Spielercharaktere immer. */
export function hatDeathsDoor(actor) {
  if (actor?.type === "character") return true;
  return Boolean(actor?.getFlag?.(MODULE_ID, "deathsDoor"));
}
