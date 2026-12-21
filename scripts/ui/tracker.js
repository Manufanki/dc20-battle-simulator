/**
 * Kampf-Tab: Knopf „Berechnen“ in der Kopfzeile, Zeilenfarbe je Seite (grün Gruppe, rot Gegner),
 * Seiten- und Death's-Door-Schalter für NSCs.
 */
import { MODULE_ID, hatDeathsDoor } from "../adapter/dnd5e.js";
import { ErgebnisFenster } from "./ergebnis.js";
import { seiteFuer } from "../adapter/kampf.js";

const SEITEN = [undefined, "gruppe", "gegner"];
const SYMBOL = { gruppe: "fa-shield-halved", gegner: "fa-dragon", null: "fa-circle-minus" };

const BLOCKIERT = ["click", "dblclick", "pointerdown", "mousedown", "contextmenu"];

export function erweitereKampfTab(app, html) {
  if (!game.user.isGM) return;
  const combat = app.viewed;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || !combat) return;

  root.querySelector(".dc20bs-berechnen")?.remove();
  const knopf = document.createElement("button");
  knopf.type = "button";
  knopf.className = "dc20bs-berechnen";
  knopf.innerHTML = `<i class="fa-solid fa-chart-line"></i> ${game.i18n.localize("DC20BS.Berechnen")}`;
  knopf.title = game.i18n.localize("DC20BS.BerechnenHinweis");
  knopf.addEventListener("click", event => {
    event.preventDefault();
    ErgebnisFenster.zeige(combat);
  });
  const kopf = root.querySelector(".combat-tracker-header") ?? root.querySelector("header") ?? root;
  kopf.append(knopf);

  for (const zeile of root.querySelectorAll("li.combatant[data-combatant-id]")) {
    const c = combat.combatants.get(zeile.dataset.combatantId);
    const actor = c?.actor;
    zeile.querySelector(".dc20bs-dd")?.remove();
    zeile.querySelector(".dc20bs-seite")?.remove();
    zeile.classList.remove("dc20bs-zeile-gruppe", "dc20bs-zeile-gegner");
    const zeilenSeite = c ? seiteFuer(c) : null;
    if (zeilenSeite) zeile.classList.add(`dc20bs-zeile-${zeilenSeite}`);
    if (!actor || actor.type === "character") continue;

    // Seitenschalter: automatisch (Disposition) → Gruppe → Gegner → automatisch
    const wahl = c.getFlag(MODULE_ID, "seite");
    const seite = seiteFuer(c);
    const seitenKnopf = document.createElement("a");
    seitenKnopf.className = `dc20bs-seite ${seite ?? "neutral"}${wahl ? " gewaehlt" : ""}`;
    seitenKnopf.innerHTML = `<i class="fa-solid ${SYMBOL[seite ?? null]}"></i>`;
    seitenKnopf.title = game.i18n.format("DC20BS.SeiteHinweis", {
      seite: game.i18n.localize(`DC20BS.Seite.${seite ?? "neutral"}`),
      quelle: game.i18n.localize(wahl ? "DC20BS.Seite.gewaehlt" : "DC20BS.Seite.automatisch")
    });
    for (const typ of BLOCKIERT) seitenKnopf.addEventListener(typ, event => event.stopPropagation());
    seitenKnopf.addEventListener("click", async event => {
      event.preventDefault();
      const naechste = SEITEN.at((SEITEN.indexOf(wahl) + 1) % SEITEN.length);
      if (naechste) await c.setFlag(MODULE_ID, "seite", naechste);
      else await c.unsetFlag(MODULE_ID, "seite");
      ui.combat?.render();
    });
    zeile.append(seitenKnopf);

    const an = hatDeathsDoor(actor);
    const schalter = document.createElement("a");
    schalter.className = `dc20bs-dd${an ? " aktiv" : ""}`;
    schalter.innerHTML = `<i class="fa-solid ${an ? "fa-heart-pulse" : "fa-skull"}"></i>`;
    schalter.title = game.i18n.localize(an ? "DC20BS.DeathsDoorAn" : "DC20BS.DeathsDoorAus");
    for (const typ of BLOCKIERT) schalter.addEventListener(typ, event => event.stopPropagation());
    schalter.addEventListener("click", async event => {
      event.preventDefault();
      await actor.setFlag(MODULE_ID, "deathsDoor", !an);
      ui.combat?.render();
    });
    zeile.append(schalter);
  }
}
