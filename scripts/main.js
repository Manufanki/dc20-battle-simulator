import { MODULE_ID } from "./adapter/dnd5e.js";
import { erweitereKampfTab } from "./ui/tracker.js";

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "laeufe", {
    name: "DC20BS.Einstellung.Laeufe.Name",
    hint: "DC20BS.Einstellung.Laeufe.Hinweis",
    scope: "world", config: true, type: Number,
    range: { min: 200, max: 10000, step: 200 }, default: 2000
  });
  game.settings.register(MODULE_ID, "kritOption", {
    name: "DC20BS.Einstellung.Krit.Name",
    hint: "DC20BS.Einstellung.Krit.Hinweis",
    scope: "world", config: true, type: String,
    choices: { maximal: "DC20BS.Einstellung.Krit.Maximal", taktisch: "DC20BS.Einstellung.Krit.Taktisch" },
    default: "maximal"
  });
  game.settings.register(MODULE_ID, "flaechenZiele", {
    name: "DC20BS.Einstellung.Flaeche.Name",
    hint: "DC20BS.Einstellung.Flaeche.Hinweis",
    scope: "world", config: true, type: Number,
    range: { min: 1, max: 8, step: 1 }, default: 2
  });
  foundry.applications.handlebars.loadTemplates([`modules/${MODULE_ID}/templates/ergebnis.hbs`]);
  console.log(`${MODULE_ID} | Initialized`);
});

Hooks.on("renderCombatTracker", (app, html) => erweitereKampfTab(app, html));
