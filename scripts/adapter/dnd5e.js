/**
 * Liest dnd5e-Akteure (System 5.x) als Kampfprofil für den Simulationskern.
 * Der Akteur wird nur gelesen, nie geändert.
 */
import { zerlegeFormel, leseBonus, angriffeAusText } from "./formel.js";

export const MODULE_ID = "dc20-battle-simulator";

const MEHRFACH = /multiattack|mehrfachangriff/i;
const ZUSATZ = /extra attack|zus(ä|ae)tzlicher angriff/i;
const ZWEI_ZUSATZ = /two extra attacks|zwei zus(ä|ae)tzliche angriffe/i;
const DREI_ZUSATZ = /three extra attacks|drei zus(ä|ae)tzliche angriffe/i;

function angriffsAktivitaeten(item) {
  return Array.from(item.system?.activities ?? []).filter(a => a.type === "attack");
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
  const angriffe = [];
  const zaubertricks = [];
  let nahkampf = false;

  for (const item of actor.items ?? []) {
    const istZaubertrick = item.type === "spell" && Number(item.system?.level) === 0;
    if (item.type === "spell" && !istZaubertrick) continue; // Zauber mit Grad folgen in Meilenstein 4
    for (const akt of angriffsAktivitaeten(item)) {
      const bonus = leseBonus(akt.labels?.toHit);
      if (istZaubertrick) {
        const teil = akt.damage?.parts?.[0];
        const seiten = Number(teil?.denomination) * (Number(teil?.number) || 1);
        if (!seiten) continue;
        zaubertricks.push({ name: item.name, bonus, seiten, flach: zerlegeFormel(akt.labels?.damage?.[0]?.formula).flach });
        continue;
      }
      const schaden = (akt.labels?.damage ?? []).map(d => zerlegeFormel(d.formula));
      const wuerfelMax = schaden.reduce((s, d) => s + d.wuerfelMax, 0);
      const flach = schaden.reduce((s, d) => s + d.flach, 0);
      if (!wuerfelMax && !flach) continue;
      if ((akt.attack?.type?.value ?? "melee") === "melee") nahkampf = true;
      angriffe.push({ name: akt.name && akt.name !== item.name ? `${item.name}: ${akt.name}` : item.name, bonus, wuerfelMax, flach });
    }
  }

  return {
    id: rahmen.id,
    name: actor.name,
    seite: rahmen.seite,
    tp: Number(sys.attributes?.hp?.max) || 1,
    tpStart: Number(sys.attributes?.hp?.value) || Number(sys.attributes?.hp?.max) || 1,
    rk: Number(sys.attributes?.ac?.value) || 10,
    ini: Number(sys.attributes?.init?.total ?? sys.attributes?.init?.mod) || 0,
    apMax: rahmen.apMax,
    stufe: Number(sys.details?.level ?? sys.attributes?.spell?.level) || 1,
    deathsDoor: rahmen.deathsDoor,
    freieAngriffe: freieAngriffe(actor),
    nahkampf: nahkampf || !zaubertricks.length && !angriffe.length,
    angriffe,
    zaubertricks,
    bild: actor.img
  };
}

/** Death's Door für NSCs nur mit Markierung (Manuel, 2026-12-21). Spielercharaktere immer. */
export function hatDeathsDoor(actor) {
  if (actor?.type === "character") return true;
  return Boolean(actor?.getFlag?.(MODULE_ID, "deathsDoor"));
}
