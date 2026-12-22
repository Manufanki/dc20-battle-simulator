/**
 * Stellschrauben „Schadenswürfel“ und „Angriffsbonus / SG“ auf Gegenstände eines dnd5e-Akteurs (System 5.x) anwenden.
 * Ohne Foundry-Bezug: arbeitet auf den Quelldaten (`item.toObject()`) und liefert ein Update-Objekt für `item.update()`.
 *
 * Die Originalwerte liegen im Flag `angewendet` am Gegenstand. Es wird immer vom Original aus gerechnet, damit
 * mehrfaches Anwenden nicht aufaddiert; ±0/±0 stellt das Original wieder her und entfernt das Flag.
 */
import { zerlegeFormel } from "./formel.js";

export const FLAG_SCOPE = "dc20-battle-simulator";

const klon = wert => (wert === undefined ? undefined : JSON.parse(JSON.stringify(wert)));

/** Aktivitäten, die die Stellschrauben betreffen: Angriffe und Rettungswürfe mit Schaden. */
function betroffeneAktivitaeten(quelle) {
  return Object.entries(quelle.system?.activities ?? {})
    .filter(([, a]) => a?.type === "attack" || (a?.type === "save" && a?.damage?.parts?.length));
}

/** Schnappschuss der Originalwerte (beim ersten Anwenden). `dcWerte`: aufbereiteter SG je Aktivität. */
export function schnappschuss(quelle, dcWerte = {}) {
  const aktivitaeten = {};
  for (const [id, a] of betroffeneAktivitaeten(quelle)) {
    aktivitaeten[id] = {
      type: a.type,
      attackBonus: a.attack?.bonus ?? "",
      includeBase: a.damage?.includeBase ?? false,
      parts: klon(a.damage?.parts ?? []),
      dc: a.type === "save" ? klon(a.save?.dc ?? { calculation: "", formula: "" }) : undefined,
      dcWert: a.type === "save" ? Number(dcWerte[id]) || undefined : undefined
    };
  }
  return { base: klon(quelle.system?.damage?.base ?? null), aktivitaeten };
}

const seitenVon = teil => (teil?.custom?.enabled ? zerlegeFormel(teil.custom.formula).seiten : Number(teil?.denomination) || 0);

/** Der Schadensteil mit dem größten Würfel: "base" (Waffenschaden) oder der Index in `parts`. */
export function zielTeil(original, akt) {
  let ziel = null;
  let groesste = 0;
  if (akt.includeBase && original.base && seitenVon(original.base) > 0) { ziel = "base"; groesste = seitenVon(original.base); }
  akt.parts.forEach((teil, i) => {
    const s = seitenVon(teil);
    if (s > groesste) { ziel = i; groesste = s; }
  });
  return { ziel, seiten: groesste };
}

function mehrWuerfel(teil, n, seiten) {
  const neu = klon(teil);
  if (!n) return neu;
  if (neu.custom?.enabled) neu.custom.formula = `${neu.custom.formula} + ${n}d${seiten}`;
  else neu.number = (Number(neu.number) || 1) + n;
  return neu;
}

export function bonusFormel(original, n) {
  const basis = String(original ?? "").trim();
  if (!n) return basis;
  if (!basis) return String(n);
  return n > 0 ? `${basis} + ${n}` : `${basis} - ${-n}`;
}

/**
 * Update für einen Gegenstand.
 * @param {object} quelle  `item.toObject()`
 * @param {{schaden:number, angriff:number}} werte
 * @param {Object<string,number>} [dcWerte]  aufbereiteter SG je Aktivitäts-ID (für den ersten Schnappschuss)
 * @returns {object|null}  Update-Objekt oder null, wenn nichts zu tun ist
 */
export function itemUpdate(quelle, { schaden = 0, angriff = 0 }, dcWerte = {}) {
  const flag = quelle.flags?.[FLAG_SCOPE]?.angewendet;
  if (!flag && !schaden && !angriff) return null;
  const original = flag?.original ?? schnappschuss(quelle, dcWerte);
  if (!Object.keys(original.aktivitaeten).length) return null;
  const update = {};
  const ziele = {};
  let baseMehr = false;

  for (const [id, akt] of Object.entries(original.aktivitaeten)) {
    const pfad = `system.activities.${id}`;
    const { ziel, seiten } = zielTeil(original, akt);
    ziele[id] = seiten;
    if (ziel === "base") baseMehr = true;
    update[`${pfad}.damage.parts`] = akt.parts.map((teil, i) => (i === ziel ? mehrWuerfel(teil, schaden, seiten) : klon(teil)));
    if (akt.type === "attack") update[`${pfad}.attack.bonus`] = bonusFormel(akt.attackBonus, angriff);
    if (akt.type === "save") {
      update[`${pfad}.save.dc`] = angriff && akt.dcWert
        ? { calculation: "", formula: String(akt.dcWert + angriff) }
        : klon(akt.dc);
    }
  }
  if (original.base) update["system.damage.base"] = baseMehr ? mehrWuerfel(original.base, schaden, seitenVon(original.base)) : klon(original.base);

  if (!schaden && !angriff) update[`flags.${FLAG_SCOPE}.-=angewendet`] = null;
  else update[`flags.${FLAG_SCOPE}.angewendet`] = { schaden, angriff, ziele, original };
  return update;
}

/**
 * Für die Simulation: angewendete Stellschrauben aus einem gelesenen Eintrag wieder herausrechnen,
 * damit die Regler im Fenster vom Original aus zählen und nicht doppelt wirken.
 */
export function ohneAngewendet(eintrag, angewendet, aktId) {
  if (!angewendet) return eintrag;
  const { schaden = 0, angriff = 0 } = angewendet;
  const seiten = angewendet.ziele?.[aktId] ?? eintrag.seiten ?? 0;
  const neu = { ...eintrag };
  if (neu.bonus !== undefined && eintrag.art !== "rettung") neu.bonus -= angriff;
  if (neu.sg !== undefined) neu.sg -= angriff;
  if (schaden && seiten) {
    if (neu.wuerfelMax !== undefined) neu.wuerfelMax = Math.max(0, neu.wuerfelMax - schaden * seiten);
    if (neu.durchschnitt !== undefined) neu.durchschnitt = Math.max(0, neu.durchschnitt - schaden * (seiten + 1) / 2);
  }
  return neu;
}
