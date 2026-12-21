// Meilenstein 1: nur der Simulationskern (scripts/kern, scripts/regeln).
// Der Knopf „Berechnen“ im Kampf-Tab und das Ergebnisfenster folgen in Meilenstein 2 und 3.
export const MODULE_ID = "dc20-battle-simulator";

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initialized (Kern ${game.modules.get(MODULE_ID)?.version ?? ""})`);
});
