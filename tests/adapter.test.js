import { test } from "node:test";
import assert from "node:assert/strict";
import { zerlegeFormel, leseBonus, angriffeAusText } from "../scripts/adapter/formel.js";
import { profilAusAkteur, freieAngriffe, hatDeathsDoor } from "../scripts/adapter/dnd5e.js";
import { verlaufSvg } from "../scripts/ui/diagramm.js";
import { werteAus } from "../scripts/kern/index.js";

test("Schadensformeln aus dnd5e-Labels", () => {
  assert.deepEqual(zerlegeFormel("1d8 + 3"), { wuerfelMax: 8, durchschnitt: 4.5, flach: 3, seiten: 8 });
  assert.deepEqual(zerlegeFormel("2d6+1d4-1"), { wuerfelMax: 16, durchschnitt: 9.5, flach: -1, seiten: 6 });
  assert.deepEqual(zerlegeFormel("1d10[fire] + 2"), { wuerfelMax: 10, durchschnitt: 5.5, flach: 2, seiten: 10 });
  assert.deepEqual(zerlegeFormel(""), { wuerfelMax: 0, durchschnitt: 0, flach: 0, seiten: 0 });
  assert.equal(leseBonus("+5"), 5);
  assert.equal(leseBonus("+5 + 1d4"), 5);
  assert.equal(leseBonus("-1"), -1);
});

test("Mehrfachangriff aus dem Beschreibungstext", () => {
  assert.equal(angriffeAusText("<p>The orc makes two attacks with its greataxe.</p>"), 2);
  assert.equal(angriffeAusText("Der Troll führt drei Angriffe aus: einen mit dem Biss und zwei mit den Klauen."), 3);
  assert.equal(angriffeAusText("Nichts Erkennbares."), 1);
});

const aktivitaet = (toHit, formel, typ = "melee", extra = {}) => ({ type: "attack", name: "", labels: { toHit, damage: [{ formula: formel }] }, attack: { type: { value: typ } }, ...extra });

test("Profil aus einem dnd5e-Akteur", () => {
  const actor = {
    name: "Ork-Häuptling", type: "npc", img: "ork.webp",
    system: { attributes: { hp: { max: 45, value: 30 }, ac: { value: 16 }, init: { total: 2 } }, details: { cr: 2 } },
    items: [
      { name: "Zweihandaxt", type: "weapon", system: { activities: [aktivitaet("+6", "1d12 + 4")] } },
      { name: "Wurfspeer", type: "weapon", system: { activities: [aktivitaet("+6", "1d6 + 4", "ranged")] } },
      { name: "Mehrfachangriff", type: "feat", system: { description: { value: "Der Häuptling führt zwei Angriffe mit der Zweihandaxt aus." } } },
      { name: "Feuerball", type: "spell", system: { level: 3, activities: [] } },
      { name: "Feuerpfeil", type: "spell", system: { level: 0, activities: [aktivitaet("+4", "2d10", "ranged", { damage: { parts: [{ number: 1, denomination: 10 }] } })] } }
    ],
    getFlag: () => undefined
  };
  const p = profilAusAkteur(actor, { id: "c1", seite: "gegner", apMax: 4, deathsDoor: false });
  assert.equal(p.tp, 45);
  assert.equal(p.tpStart, 30);
  assert.equal(p.rk, 16);
  assert.equal(p.ini, 2);
  assert.equal(p.freieAngriffe, 2);
  assert.equal(p.nahkampf, true);
  assert.deepEqual(p.angriffe.map(a => [a.name, a.bonus, a.wuerfelMax, a.flach]), [["Zweihandaxt", 6, 12, 4], ["Wurfspeer", 6, 6, 4]]);
  assert.deepEqual(p.zaubertricks, [{ name: "Feuerpfeil", art: "angriff", bonus: 4, seiten: 10, flach: 0 }]);
});

test("Zusätzlicher Angriff und Death's Door", () => {
  assert.equal(freieAngriffe({ items: [{ name: "Zusätzlicher Angriff" }] }), 2);
  assert.equal(freieAngriffe({ items: [{ name: "Extra Attack" }, { name: "Two Extra Attacks" }] }), 3);
  assert.equal(hatDeathsDoor({ type: "character" }), true);
  assert.equal(hatDeathsDoor({ type: "npc", getFlag: () => undefined }), false);
  assert.equal(hatDeathsDoor({ type: "npc", getFlag: () => true }), true);
});

test("Kampf startet mit den aktuellen TP", () => {
  const profile = [
    { id: "h", name: "Held", seite: "gruppe", tp: 30, tpStart: 30, rk: 16, angriffe: [{ name: "S", bonus: 5, wuerfelMax: 8, flach: 3 }] },
    { id: "o", name: "Ork", seite: "gegner", tp: 40, tpStart: 10, rk: 13, angriffe: [] }
  ];
  const e = werteAus(profile, { laeufe: 50 });
  assert.equal(e.verlauf[0].kaempfer[1].tp, 10);
});

test("Verlaufsdiagramm ist ein SVG mit beiden Seiten", () => {
  const e = werteAus([
    { id: "h", name: "Held", seite: "gruppe", tp: 12, rk: 16, deathsDoor: true, angriffe: [{ name: "S", bonus: 5, wuerfelMax: 8, flach: 3 }] },
    { id: "o", name: "Ork", seite: "gegner", tp: 15, rk: 13, angriffe: [{ name: "A", bonus: 5, wuerfelMax: 12, flach: 3 }] }
  ], { laeufe: 100 });
  const svg = verlaufSvg(e.verlauf);
  assert.match(svg, /^<svg/);
  assert.match(svg, /dc20bs-linie gruppe/);
  assert.match(svg, /dc20bs-linie gegner/);
  assert.doesNotMatch(svg, /NaN/);
});

test("Skalierte TP: Simulation rechnet mit dem Original", async () => {
  const { trefferpunkte } = await import("../scripts/adapter/dnd5e.js");
  const ohne = { system: { attributes: { hp: { max: 20, value: 10 } } }, getFlag: () => undefined };
  assert.deepEqual(trefferpunkte(ohne), { tp: 20, tpStart: 10 });
  const skaliert = { system: { attributes: { hp: { max: 30, value: 15 } } }, getFlag: () => ({ max: 20, value: 20 }) };
  assert.deepEqual(trefferpunkte(skaliert), { tp: 20, tpStart: 10 });
});

test("Seite: Wahl im Kampf-Tab schlägt die Disposition", async () => {
  globalThis.CONST = { TOKEN_DISPOSITIONS: { FRIENDLY: 1, NEUTRAL: 0, HOSTILE: -1 } };
  const { seiteFuer } = await import("../scripts/adapter/kampf.js");
  const c = (flag, disposition, actor = { type: "npc" }) => ({ getFlag: () => flag, token: { disposition }, actor });
  assert.equal(seiteFuer(c(undefined, -1)), "gegner");
  assert.equal(seiteFuer(c(undefined, 1)), "gruppe");
  assert.equal(seiteFuer(c(undefined, 0)), null);
  assert.equal(seiteFuer(c("gruppe", -1)), "gruppe");
  assert.equal(seiteFuer(c("gegner", 1)), "gegner");
  assert.equal(seiteFuer(c(undefined, -1, { type: "character" })), "gruppe");
});
