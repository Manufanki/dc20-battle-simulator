/**
 * Baut die Begegnung aus dem aktuellen Kampf im Kampf-Tab.
 * AP und Kosten kommen aus dc20-action-points, damit Tisch und Simulation gleich rechnen.
 */
import { profilAusAkteur, hatDeathsDoor } from "./dnd5e.js";

const AP_MODUL = "dc20-action-points";

function einstellung(modul, schluessel, standard) {
  try {
    const wert = game.settings.get(modul, schluessel);
    if (typeof standard === "number") return Number.isFinite(Number(wert)) ? Number(wert) : standard;
    return wert ?? standard;
  } catch {
    return standard;
  }
}

/** AP-Maximum wie in dc20-action-points: Flag `max` am Kampfteilnehmer, sonst Standard. */
export function apMaxFuer(combatant) {
  const flag = combatant.getFlag?.(AP_MODUL, "max");
  return Number.isInteger(flag) ? flag : einstellung(AP_MODUL, "defaultMaxAP", 4);
}

/** Kosten aus den Einstellungen von dc20-action-points (Vorteil = Kosten mit Vorteil minus Angriff). */
export function kostenAusEinstellungen() {
  // Ein Angriff kostet in der Simulation mindestens 1 AP (mit 0 gäbe es unendlich viele Angriffe je Zug).
  const angriff = Math.max(1, einstellung(AP_MODUL, "actionCost", 1));
  const mitVorteil = einstellung(AP_MODUL, "advantageCost", angriff + 1);
  return {
    angriff,
    bewegen: einstellung(AP_MODUL, "moveCost", 1),
    vorteil: Math.max(1, mitVorteil - angriff)
  };
}

/**
 * Seite eines Kampfteilnehmers: zuerst die Wahl im Kampf-Tab (Flag `seite` am Kampfteilnehmer),
 * dann Spielercharakter, dann Token-Disposition. Neutrale ohne Wahl nehmen nicht teil.
 */
export function seiteFuer(combatant) {
  const wahl = combatant.getFlag?.("dc20-battle-simulator", "seite");
  if (wahl === "gruppe" || wahl === "gegner") return wahl;
  const actor = combatant.actor;
  if (actor?.hasPlayerOwner || actor?.type === "character") return "gruppe";
  const disposition = combatant.token?.disposition ?? actor?.prototypeToken?.disposition;
  if (disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY) return "gruppe";
  if (disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE) return "gegner";
  return null; // neutral: nimmt nicht teil
}

/**
 * @param {Combat} combat
 * @returns {{profile:Array, uebersprungen:Array<{name:string, grund:string}>}}
 */
export function begegnungAusKampf(combat) {
  const profile = [];
  const uebersprungen = [];
  const weitere = new Map();
  for (const c of combat?.combatants ?? []) {
    const quelle = c.getFlag?.(AP_MODUL, "linkedTo");
    if (quelle) weitere.set(quelle, (weitere.get(quelle) ?? 0) + 1);
  }
  for (const c of combat?.combatants ?? []) {
    if (!c.actor) { uebersprungen.push({ name: c.name, grund: "kein Akteur" }); continue; }
    if (c.getFlag?.(AP_MODUL, "linkedTo")) continue; // weitere Initiative: zählt beim ursprünglichen Kampfteilnehmer
    if (c.defeated) { uebersprungen.push({ name: c.name, grund: "besiegt" }); continue; }
    const seite = seiteFuer(c);
    if (!seite) { uebersprungen.push({ name: c.name, grund: "neutral" }); continue; }
    const profil = profilAusAkteur(c.actor, { id: c.id, seite, apMax: apMaxFuer(c), deathsDoor: hatDeathsDoor(c.actor),
      flaechenZiele: einstellung("dc20-battle-simulator", "flaechenZiele", 2) });
    profil.name = c.name || profil.name;
    if (profil.tpStart === 0 && !profil.deathsDoor) { uebersprungen.push({ name: profil.name, grund: "0 TP" }); continue; }
    profil.initiativen = 1 + (weitere.get(c.id) ?? 0);
    if (!profil.angriffe.length && !profil.zaubertricks.length && !profil.zauber.length && !profil.heilung.length) uebersprungen.push({ name: profil.name, grund: "keine Angriffe erkannt (nimmt nur Schaden)" });
    profile.push(profil);
  }
  return { profile, uebersprungen };
}
