/**
 * Ergebnisfenster: Kopfzeile, Verlauf je Seite, Werte je Kreatur, Beispielkampf.
 * Der Regler „Monster-TP“ rechnet mit der gleichen Begegnung neu.
 */
import { MODULE_ID } from "../adapter/dnd5e.js";
import { begegnungAusKampf, kostenAusEinstellungen } from "../adapter/kampf.js";
import { einstufung } from "../kern/auswertung.js";
import { rechne } from "../rechner.js";
import { verlaufSvg } from "./diagramm.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const prozent = v => `${Math.round(v * 100)} %`;
const zahl = v => (Math.round(v * 10) / 10).toLocaleString("de-DE");

export class ErgebnisFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "dc20bs-ergebnis",
    classes: ["dc20bs"],
    window: { title: "DC20BS.Titel", resizable: true },
    position: { width: 640, height: 720 },
    actions: { neu: ErgebnisFenster.#neu }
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
  ergebnis = null;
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
    this.ergebnis = await rechne(profile, {
      laeufe: game.settings.get(MODULE_ID, "laeufe"),
      kritOption: game.settings.get(MODULE_ID, "kritOption"),
      tpFaktorGegner: this.tpFaktor,
      kosten: kostenAusEinstellungen()
    });
    this.rechnet = false;
    return this.render();
  }

  static async #neu() {
    const regler = this.element.querySelector("select[name=tpFaktor]");
    this.tpFaktor = Number(regler?.value) || 1;
    await this.berechne();
  }

  async _prepareContext() {
    const e = this.ergebnis;
    const faktoren = Object.fromEntries([1, 1.25, 1.5, 1.75, 2].map(f => [String(f), `×${f.toLocaleString("de-DE")}`]));
    const basis = { rechnet: this.rechnet, faktoren, tpFaktorText: String(this.tpFaktor), uebersprungen: this.uebersprungen ?? [] };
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
      runden: `${e.runden.median} (${e.runden.p10}–${e.runden.p90})`,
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
