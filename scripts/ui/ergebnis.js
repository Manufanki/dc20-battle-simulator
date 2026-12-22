/**
 * Ergebnisfenster: Kopfzeile, Verlauf je Seite, Werte je Kreatur, Beispielkampf.
 * Drei Stellschrauben für die Gegner (TP, Schadenswürfel, Angriffsbonus) rechnen die gleiche Begegnung neu;
 * weicht eine davon vom Original ab, läuft zum Vergleich auch die unveränderte Begegnung.
 */
import { MODULE_ID } from "../adapter/dnd5e.js";
import { begegnungAusKampf, kostenAusEinstellungen, seiteFuer } from "../adapter/kampf.js";
import { einstufung } from "../kern/auswertung.js";
import { rechne } from "../rechner.js";
import { verlaufSvg } from "./diagramm.js";
import { itemUpdate } from "../adapter/anwenden.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const prozent = v => `${Math.round(v * 100)} %`;
const zahl = v => (Math.round(v * 10) / 10).toLocaleString("de-DE");

/** Skaliert TP eines Akteurs; das Original bleibt als Flag gespeichert, ×1 stellt es wieder her. */
export async function skaliereTp(actor, faktor) {
  const hp = actor.system?.attributes?.hp ?? {};
  const original = actor.getFlag(MODULE_ID, "tpOriginal") ?? { max: Number(hp.max) || 1, value: Number(hp.value) || 0 };
  const anteil = (Number(hp.value) || 0) / (Number(hp.max) || 1);
  if (faktor === 1 && !actor.getFlag(MODULE_ID, "tpOriginal")) return; // nichts angewendet: TP nicht anfassen
  if (faktor === 1) {
    await actor.update({ "system.attributes.hp.max": original.max, "system.attributes.hp.value": Math.round(original.max * anteil) });
    return actor.unsetFlag(MODULE_ID, "tpOriginal");
  }
  const neuMax = Math.max(1, Math.round(original.max * faktor));
  return actor.update({
    "system.attributes.hp.max": neuMax,
    "system.attributes.hp.value": Math.round(neuMax * anteil),
    [`flags.${MODULE_ID}.tpOriginal`]: original
  });
}

/**
 * Wendet alle drei Stellschrauben auf einen Akteur an: TP-Faktor, zusätzliche Schadenswürfel, Angriffsbonus / SG.
 * Gerechnet wird immer vom Original aus; TP ×1, Würfel ±0, Bonus ±0 stellt das Original wieder her.
 */
export async function wendeAn(actor, { tp = 1, schaden = 0, angriff = 0, rk = 0 }) {
  await skaliereTp(actor, tp);
  await setzeRk(actor, rk);
  const updates = [];
  for (const item of actor.items ?? []) {
    const dcWerte = Object.fromEntries(Array.from(item.system?.activities ?? [])
      .filter(a => a.type === "save").map(a => [a.id, a.save?.dc?.value]));
    const update = itemUpdate(item.toObject(), { schaden, angriff }, dcWerte);
    if (update) updates.push({ _id: item.id, ...update });
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  if (tp === 1 && !schaden && !angriff && !rk) await actor.unsetFlag(MODULE_ID, "stellschrauben");
  else await actor.setFlag(MODULE_ID, "stellschrauben", { tp, schaden, angriff, rk });
}

/**
 * RK vom Original aus um `rk` ändern. Feste und natürliche RK (calc flat/natural) direkt im Wert `ac.flat`,
 * sonst über einen aktiven Effekt auf `system.attributes.ac.bonus` (dnd5e rechnet ihn bei flat nicht mit).
 * Das Original steht im Flag `rkAngewendet`; 0 stellt es wieder her.
 */
export async function setzeRk(actor, rk) {
  const alt = actor.getFlag(MODULE_ID, "rkAngewendet");
  if (!alt && !rk) return;
  // erst zurück zum Original
  if (alt?.art === "flat") await actor.update({ "system.attributes.ac.flat": alt.original });
  const effekte = (actor.effects ?? []).filter(e => e.getFlag(MODULE_ID, "rk") !== undefined).map(e => e.id);
  if (effekte.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effekte);
  if (!rk) return actor.unsetFlag(MODULE_ID, "rkAngewendet");

  const ac = actor._source?.system?.attributes?.ac ?? {};
  if (["flat", "natural"].includes(ac.calc) && Number.isFinite(Number(ac.flat))) {
    const original = Number(ac.flat);
    return actor.update({ "system.attributes.ac.flat": original + rk,
      [`flags.${MODULE_ID}.rkAngewendet`]: { rk, art: "flat", original } });
  }
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: `${game.i18n.localize("DC20BS.Titel")}: ${game.i18n.localize("DC20BS.Rk")} ${rk > 0 ? "+" : ""}${rk}`,
    img: "icons/svg/shield.svg",
    changes: [{ key: "system.attributes.ac.bonus", mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(rk) }],
    flags: { [MODULE_ID]: { rk } }
  }]);
  return actor.setFlag(MODULE_ID, "rkAngewendet", { rk, art: "effekt" });
}

export class ErgebnisFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "dc20bs-ergebnis",
    classes: ["dc20bs"],
    window: { title: "DC20BS.Titel", resizable: true },
    position: { width: 640, height: 720 },
    actions: { neu: ErgebnisFenster.#neu, anwenden: ErgebnisFenster.#anwenden }
  };

  static PARTS = { inhalt: { template: `modules/${MODULE_ID}/templates/ergebnis.hbs`, scrollable: [""] } };

  /** Fenster für einen Kampf öffnen oder neu rechnen. */
  static async zeige(combat) {
    const fenster = foundry.applications.instances.get("dc20bs-ergebnis") ?? new ErgebnisFenster();
    if (fenster.combat !== combat || !fenster.rendered) fenster.#standAusKampf(combat);
    else fenster.#leseRegler(); // Knopf im Kampf-Tab: die Auswahl im offenen Fenster gilt
    fenster.combat = combat;
    await fenster.berechne();
    return fenster;
  }

  tpFaktor = 1;
  schadenWuerfel = 0;
  angriffBonus = 0;
  rkBonus = 0;
  ergebnis = null;
  vergleich = null;
  rechnet = false;

  #lauf = 0;

  async berechne() {
    const lauf = ++this.#lauf;
    this.rechnet = true;
    this.render({ force: true });
    const { profile, uebersprungen } = begegnungAusKampf(this.combat);
    this.profile = profile;
    this.uebersprungen = uebersprungen;
    if (!profile.some(p => p.seite === "gruppe") || !profile.some(p => p.seite === "gegner")) {
      this.ergebnis = null;
      this.rechnet = false;
      ui.notifications.warn(game.i18n.localize("DC20BS.ZweiSeiten"));
      return this.render();
    }
    const basis = {
      laeufe: game.settings.get(MODULE_ID, "laeufe"),
      kritOption: game.settings.get(MODULE_ID, "kritOption"),
      kosten: kostenAusEinstellungen()
    };
    const angepasst = this.tpFaktor !== 1 || this.schadenWuerfel !== 0 || this.angriffBonus !== 0 || this.rkBonus !== 0;
    const mit = { tp: this.tpFaktor, schaden: this.schadenWuerfel, angriff: this.angriffBonus, rk: this.rkBonus };
    try {
      const [ergebnis, vergleich] = await Promise.all([
        rechne(profile, { ...basis, tpFaktorGegner: this.tpFaktor, schadenWuerfelGegner: this.schadenWuerfel, angriffBonusGegner: this.angriffBonus, rkBonusGegner: this.rkBonus }),
        angepasst ? rechne(profile, basis) : null
      ]);
      if (lauf !== this.#lauf) return; // inzwischen neu gestartet: veraltetes Ergebnis verwerfen
      this.ergebnis = ergebnis;
      this.vergleich = vergleich;
      this.gerechnetMit = mit;
    } catch (fehler) {
      if (lauf !== this.#lauf) return;
      console.error("dc20-battle-simulator | Berechnung fehlgeschlagen", fehler);
      ui.notifications.error(game.i18n.format("DC20BS.Fehler", { fehler: String(fehler?.message ?? fehler) }));
      this.ergebnis = null;
      this.vergleich = null;
    }
    this.rechnet = false;
    return this.render();
  }

  /** Regler auf den Stand setzen, der zuletzt auf die Gegner dieses Kampfs angewendet wurde (wenn alle gleich sind). */
  #standAusKampf(combat) {
    const staende = (combat?.combatants ?? []).filter(c => seiteFuer(c) === "gegner" && c.actor)
      .map(c => ({ tp: 1, schaden: 0, angriff: 0, rk: 0, ...(c.actor.getFlag(MODULE_ID, "stellschrauben") ?? {}) }));
    const erster = staende[0] ?? { tp: 1, schaden: 0, angriff: 0, rk: 0 };
    const gleich = staende.every(s => s.tp === erster.tp && s.schaden === erster.schaden && s.angriff === erster.angriff && s.rk === erster.rk);
    this.tpFaktor = gleich ? erster.tp : 1;
    this.schadenWuerfel = gleich ? erster.schaden : 0;
    this.angriffBonus = gleich ? erster.angriff : 0;
    this.rkBonus = gleich ? erster.rk : 0;
  }

  #leseRegler() {
    const wert = name => Number(this.element.querySelector(`select[name=${name}]`)?.value);
    this.tpFaktor = wert("tpFaktor") || 1;
    this.schadenWuerfel = wert("schadenWuerfel") || 0;
    this.angriffBonus = wert("angriffBonus") || 0;
    this.rkBonus = wert("rkBonus") || 0;
  }

  static async #neu() {
    this.#leseRegler();
    await this.berechne();
  }

  /** Wendet TP, Schadenswürfel und Angriffsbonus / SG auf die Gegner in diesem Kampf an (vom Original aus gerechnet). */
  static async #anwenden() {
    this.#leseRegler();
    const werte = { tp: this.tpFaktor, schaden: this.schadenWuerfel, angriff: this.angriffBonus, rk: this.rkBonus };
    // Nur NSCs: Spielercharaktere werden nie verändert, auch wenn sie als Gegner eingestellt sind.
    const gegner = (this.profile ?? []).filter(p => p.seite === "gegner")
      .map(p => this.combat?.combatants.get(p.id)).filter(c => c?.actor && c.actor.type !== "character");
    if (!gegner.length) return;
    const verknuepft = gegner.filter(c => c.token?.actorLink).map(c => c.name);
    const text = this.#stellschraubenText();
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("DC20BS.Anwenden") },
      content: `<p>${game.i18n.format("DC20BS.AnwendenFrage", { anzahl: gegner.length, werte: text })}</p>` +
        (verknuepft.length ? `<p class="dc20bs-warnung">${game.i18n.format("DC20BS.TpVerknuepft", { namen: verknuepft.join(", ") })}</p>` : "")
    });
    if (!ok) return;
    const fertig = new Set();
    for (const c of gegner) {
      if (fertig.has(c.actor)) continue; // mehrere Kampfteilnehmer desselben verknüpften Akteurs nur einmal
      fertig.add(c.actor);
      await wendeAn(c.actor, werte);
    }
    ui.notifications.info(game.i18n.format("DC20BS.Angewendet", { anzahl: gegner.length, werte: text }));
    await this.berechne();
  }

  #stellschraubenText() {
    const wuerfelText = n => n ? `+${n} ${game.i18n.localize(n === 1 ? "DC20BS.Wuerfel" : "DC20BS.WuerfelMehr")}` : "±0";
    const bonusText = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0";
    return `TP ×${this.tpFaktor.toLocaleString("de-DE")} · ${wuerfelText(this.schadenWuerfel)} ${game.i18n.localize("DC20BS.Schaden")} · ${bonusText(this.angriffBonus)} ${game.i18n.localize("DC20BS.Angriff")} · ${bonusText(this.rkBonus)} ${game.i18n.localize("DC20BS.Rk")}`;
  }

  /** Jede Änderung an einer Stellschraube rechnet sofort neu. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const auswahl of this.element.querySelectorAll(".dc20bs-regler select")) {
      auswahl.addEventListener("change", () => {
        this.#leseRegler();
        this.berechne();
      });
    }
  }

  async _prepareContext() {
    const e = this.ergebnis;
    // Als Liste, nicht als Objekt: Objekte sortieren Zahlenschlüssel um (×1 vor ×0,75, −2 ganz unten).
    const liste = (werte, text) => werte.map(v => ({ value: String(v), label: text(v) }));
    const faktoren = liste([0.75, 1, 1.25, 1.5, 1.75, 2], f => `×${f.toLocaleString("de-DE")}`);
    const wuerfelText = n => n ? `+${n} ${game.i18n.localize(n === 1 ? "DC20BS.Wuerfel" : "DC20BS.WuerfelMehr")}` : "±0";
    const bonusText = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0";
    const wuerfelStufen = liste([0, 1, 2, 3], wuerfelText);
    const bonusStufen = liste([-2, -1, 0, 1, 2, 3, 4], bonusText);
    const rkStufen = liste([-2, -1, 0, 1, 2, 3, 4], bonusText);
    const basis = {
      rechnet: this.rechnet, faktoren, wuerfelStufen, bonusStufen, rkStufen, rkBonusText: String(this.rkBonus), uebersprungen: this.uebersprungen ?? [],
      tpFaktorText: String(this.tpFaktor), schadenWuerfelText: String(this.schadenWuerfel), angriffBonusText: String(this.angriffBonus),
      stellschrauben: this.#stellschraubenText()
    };
    if (!e) return basis;
    const letzte = e.verlauf.at(-1);
    // Wirksame Werte so, wie gerechnet wurde; bei Gegnern mit Änderung das Original in Klammern.
    const mit = this.gerechnetMit ?? { tp: 1, schaden: 0, angriff: 0, rk: 0 };
    const mitOriginal = (wert, original) => (wert === original ? String(wert) : `${wert} (${original})`);
    const plus = n => (n >= 0 ? `+${n}` : `−${-n}`);
    const bestBonus = p => {
      const boni = [...p.angriffe, ...p.zaubertricks, ...(p.zauber ?? [])].filter(a => a.art !== "rettung" && a.bonus !== undefined).map(a => a.bonus);
      return boni.length ? Math.max(...boni) : null;
    };
    const kaempfer = this.profile.map((p, i) => {
      const gegner = p.seite === "gegner";
      const faktor = gegner ? mit.tp : 1;
      const tpMax = Math.max(1, Math.round(p.tp * faktor));
      const start = Math.max(0, Math.min(p.tpStart ?? p.tp, p.tp));
      const tpJetzt = start > 0 ? Math.max(1, Math.round(start * faktor)) : 0;
      const rk = gegner ? p.rk + mit.rk : p.rk;
      const bonus = bestBonus(p);
      const bonusWirksam = bonus === null ? null : bonus + (gegner ? mit.angriff : 0);
      return {
      name: p.name,
      bild: p.bild,
      seite: p.seite,
      ap: p.apMax,
      // aktuelle/maximale TP, bei geänderten Gegnern das Original in Klammern
      tp: tpMax === p.tp ? `${tpJetzt}/${tpMax}` : `${tpJetzt}/${tpMax} (${start}/${p.tp})`,
      rk: mitOriginal(rk, p.rk),
      angriff: bonusWirksam === null ? "–" : (bonusWirksam === bonus ? plus(bonus) : `${plus(bonusWirksam)} (${plus(bonus)})`),
      frei: p.freieAngriffe,
      deathsDoor: p.deathsDoor,
      angriffe: [...p.angriffe, ...p.zaubertricks, ...(p.zauber ?? []), ...(p.heilung ?? [])].map(a => a.name).join(", ") || "–",
      schadenJeRunde: zahl(letzte.kaempfer[i].schaden / Math.max(1, e.runden.median)),
      tpEnde: zahl(letzte.kaempfer[i].tp),
      dd: prozent(e.verlauf.reduce((m, r) => Math.max(m, r.kaempfer[i].deathsDoor), 0)),
      tot: prozent(letzte.kaempfer[i].tot)
    };
    });
    return {
      ...basis,
      ergebnis: true,
      einstufung: game.i18n.localize(`DC20BS.Einstufung.${einstufung(e)}`),
      sieg: prozent(e.siegGruppe),
      runden: game.i18n.format("DC20BS.RundenWert", { median: e.runden.median }),
      rundenSpanne: game.i18n.format("DC20BS.RundenSpanne", { p10: e.runden.p10, p90: e.runden.p90 }),
      vergleich: this.vergleich ? game.i18n.format("DC20BS.Vergleich", {
        sieg: prozent(this.vergleich.siegGruppe), median: this.vergleich.runden.median,
        p10: this.vergleich.runden.p10, p90: this.vergleich.runden.p90,
        einstufung: game.i18n.localize(`DC20BS.Einstufung.${einstufung(this.vergleich)}`)
      }) : null,
      dd: prozent(e.mindestensEinerDeathsDoor),
      tot: prozent(e.mindestensEinerTot),
      laeufe: e.laeufe.toLocaleString("de-DE"),
      diagramm: verlaufSvg(e.verlauf),
      gruppe: kaempfer.filter(k => k.seite === "gruppe"),
      gegner: kaempfer.filter(k => k.seite === "gegner"),
      beispiel: (e.beispiel ?? []).map(z => z.ereignis === "heilt"
        ? `R${z.runde}: ${z.wer} → ${z.ziel}, ${z.angriff}: ${game.i18n.localize("DC20BS.Ereignis.heilt")} ${z.menge} TP`
        : z.ereignis === "weichtAus"
        ? `R${z.runde}: ${z.wer} – ${game.i18n.localize("DC20BS.Ereignis.weichtAus")}`
        : z.ereignis
        ? `R${z.runde}: ${z.wer} – ${game.i18n.localize(`DC20BS.Ereignis.${z.ereignis}`)} (W20 ${z.w20})`
        : `R${z.runde}: ${z.wer} → ${z.ziel}, ${z.angriff}${z.vorteil ? ` (${z.vorteil > 0 ? "+" : ""}${z.vorteil})` : ""}: ` +
          `W20 ${z.w20}, ${game.i18n.localize(`DC20BS.Grad.${z.grad}`)}${z.schaden ? `, ${z.schaden} Schaden` : ""}`)
    };
  }
}
