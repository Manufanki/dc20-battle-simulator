/**
 * Ergebnisfenster: Kopfzeile, Verlauf je Seite, Werte je Kreatur, Beispielkampf.
 * Drei Stellschrauben für die Gegner (TP, Schadenswürfel, Angriffsbonus) rechnen die gleiche Begegnung neu;
 * weicht eine davon vom Original ab, läuft zum Vergleich auch die unveränderte Begegnung.
 */
import { MODULE_ID } from "../adapter/dnd5e.js";
import { begegnungAusKampf, kostenAusEinstellungen } from "../adapter/kampf.js";
import { einstufung } from "../kern/auswertung.js";
import { rechne } from "../rechner.js";
import { verlaufSvg } from "./diagramm.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const prozent = v => `${Math.round(v * 100)} %`;
const zahl = v => (Math.round(v * 10) / 10).toLocaleString("de-DE");

/** Skaliert TP eines Akteurs; das Original bleibt als Flag gespeichert, ×1 stellt es wieder her. */
export async function skaliereTp(actor, faktor) {
  const hp = actor.system?.attributes?.hp ?? {};
  const original = actor.getFlag(MODULE_ID, "tpOriginal") ?? { max: Number(hp.max) || 1, value: Number(hp.value) || 0 };
  const anteil = (Number(hp.value) || 0) / (Number(hp.max) || 1);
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

export class ErgebnisFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "dc20bs-ergebnis",
    classes: ["dc20bs"],
    window: { title: "DC20BS.Titel", resizable: true },
    position: { width: 640, height: 720 },
    actions: { neu: ErgebnisFenster.#neu, tpUebernehmen: ErgebnisFenster.#tpUebernehmen }
  };

  static PARTS = { inhalt: { template: `modules/${MODULE_ID}/templates/ergebnis.hbs`, scrollable: [""] } };

  /** Fenster für einen Kampf öffnen oder neu rechnen. */
  static async zeige(combat) {
    const fenster = foundry.applications.instances.get("dc20bs-ergebnis") ?? new ErgebnisFenster();
    fenster.combat = combat;
    await fenster.berechne();
    return fenster;
  }

  tpFaktor = 1;
  schadenWuerfel = 0;
  angriffBonus = 0;
  ergebnis = null;
  vergleich = null;
  rechnet = false;

  async berechne() {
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
    const angepasst = this.tpFaktor !== 1 || this.schadenWuerfel !== 0 || this.angriffBonus !== 0;
    try {
      [this.ergebnis, this.vergleich] = await Promise.all([
        rechne(profile, { ...basis, tpFaktorGegner: this.tpFaktor, schadenWuerfelGegner: this.schadenWuerfel, angriffBonusGegner: this.angriffBonus }),
        angepasst ? rechne(profile, basis) : null
      ]);
    } catch (fehler) {
      console.error("dc20-battle-simulator | Berechnung fehlgeschlagen", fehler);
      ui.notifications.error(game.i18n.format("DC20BS.Fehler", { fehler: String(fehler?.message ?? fehler) }));
      this.ergebnis = null;
      this.vergleich = null;
    }
    this.rechnet = false;
    return this.render();
  }

  static async #neu() {
    const wert = name => Number(this.element.querySelector(`select[name=${name}]`)?.value);
    this.tpFaktor = wert("tpFaktor") || 1;
    this.schadenWuerfel = wert("schadenWuerfel") || 0;
    this.angriffBonus = wert("angriffBonus") || 0;
    await this.berechne();
  }

  /** Multipliziert die TP der Gegner in diesem Kampf mit dem gewählten Faktor (×1 stellt das Original wieder her). */
  static async #tpUebernehmen() {
    const regler = this.element.querySelector("select[name=tpFaktor]");
    const faktor = Number(regler?.value) || 1;
    const gegner = (this.profile ?? []).filter(p => p.seite === "gegner")
      .map(p => this.combat?.combatants.get(p.id)).filter(c => c?.actor);
    if (!gegner.length) return;
    const verknuepft = gegner.filter(c => c.token?.actorLink).map(c => c.name);
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("DC20BS.TpUebernehmen") },
      content: `<p>${game.i18n.format("DC20BS.TpUebernehmenFrage", { anzahl: gegner.length, faktor: faktor.toLocaleString("de-DE") })}</p>` +
        (verknuepft.length ? `<p class="dc20bs-warnung">${game.i18n.format("DC20BS.TpVerknuepft", { namen: verknuepft.join(", ") })}</p>` : "")
    });
    if (!ok) return;
    for (const c of gegner) await skaliereTp(c.actor, faktor);
    ui.notifications.info(game.i18n.format("DC20BS.TpUebernommen", { anzahl: gegner.length, faktor: faktor.toLocaleString("de-DE") }));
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
    const basis = {
      rechnet: this.rechnet, faktoren, wuerfelStufen, bonusStufen, uebersprungen: this.uebersprungen ?? [],
      tpFaktorText: String(this.tpFaktor), schadenWuerfelText: String(this.schadenWuerfel), angriffBonusText: String(this.angriffBonus),
      stellschrauben: `TP ×${this.tpFaktor.toLocaleString("de-DE")} · ${wuerfelText(this.schadenWuerfel)} ${game.i18n.localize("DC20BS.Schaden")} · ${bonusText(this.angriffBonus)} ${game.i18n.localize("DC20BS.Angriff")}`
    };
    if (!e) return basis;
    const letzte = e.verlauf.at(-1);
    const kaempfer = this.profile.map((p, i) => ({
      name: p.name,
      bild: p.bild,
      seite: p.seite,
      ap: p.apMax,
      tp: p.tp,
      rk: p.rk,
      frei: p.freieAngriffe,
      deathsDoor: p.deathsDoor,
      angriffe: [...p.angriffe, ...p.zaubertricks, ...(p.zauber ?? []), ...(p.heilung ?? [])].map(a => a.name).join(", ") || "–",
      schadenJeRunde: zahl(letzte.kaempfer[i].schaden / Math.max(1, e.runden.median)),
      tpEnde: zahl(letzte.kaempfer[i].tp),
      dd: prozent(e.verlauf.reduce((m, r) => Math.max(m, r.kaempfer[i].deathsDoor), 0)),
      tot: prozent(letzte.kaempfer[i].tot)
    }));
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
