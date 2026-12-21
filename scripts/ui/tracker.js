/**
 * Kampf-Tab: Knopf „Berechnen“ in der Kopfzeile und Death's-Door-Schalter für NSCs.
 */
import { MODULE_ID, hatDeathsDoor } from "../adapter/dnd5e.js";
import { ErgebnisFenster } from "./ergebnis.js";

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
    if (!actor || actor.type === "character") continue;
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
