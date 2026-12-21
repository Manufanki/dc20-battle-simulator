import { test } from "node:test";
import assert from "node:assert/strict";
import { planeZug, simuliereKampf, werteAus, erzeugeZufall } from "../scripts/kern/index.js";
import { chanceMisslingt, erwarteterRettungsSchaden } from "../scripts/kern/erwartung.js";
import { profilAusAkteur } from "../scripts/adapter/dnd5e.js";

const nah = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const feuerball = { name: "Feuerball", grad: 3, ap: 2, art: "rettung", sg: 14, rettung: "dex", halbBeiErfolg: true,
  wuerfelMax: 48, durchschnitt: 28, flach: 0, ziele: 3 };
const dolch = { name: "Dolch", bonus: 5, wuerfelMax: 4, flach: 3 };

test("Rettungswurf-Zauber: Erwartungswert", () => {
  nah(chanceMisslingt(14, 2), 0.55);
  nah(erwarteterRettungsSchaden(feuerball, 2), 0.55 * 28 + 0.45 * 14);
});

test("Planer: Zauber mit Grad nur einmal je Zug und nur mit freiem Platz", () => {
  const plan = planeZug({ optionen: [feuerball, dolch], ap: 4, ac: 13, rettung: { dex: 2 }, zielAnzahl: 3 });
  assert.equal(plan.schritte.filter(s => s.option === feuerball).length, 1);
  const ohnePlatz = planeZug({ optionen: [feuerball, dolch], ap: 4, ac: 13, platzFrei: () => false });
  assert.equal(ohnePlatz.schritte.some(s => s.option === feuerball), false);
});

test("Planer: Rettungswurf-Zauber zählt nicht für die Penalty", () => {
  const plan = planeZug({ optionen: [feuerball, dolch], ap: 3, ac: 13, rettung: { dex: 2 }, zielAnzahl: 1 });
  const dolchSchritt = plan.schritte.find(s => s.option === dolch);
  assert.equal(dolchSchritt.vorteil, 0);
});

test("Zauberplätze werden verbraucht", () => {
  const magier = { id: "m", name: "Magier", seite: "gruppe", tp: 30, rk: 12, nahkampf: false, plaetze: { 3: 1 },
    zauber: [feuerball], angriffe: [dolch] };
  const orks = [1, 2, 3].map(i => ({ id: `o${i}`, name: `Ork ${i}`, seite: "gegner", tp: 60, rk: 13, rettung: { dex: 1 }, angriffe: [] }));
  const k = simuliereKampf([magier, ...orks], { maxRunden: 3 }, erzeugeZufall(3), true);
  assert.equal(k.protokoll.filter(z => z.angriff === "Feuerball").length, 3); // ein Wurf, drei Ziele
  assert.equal(k.kaempfer[0].plaetze[3], 0);
});

test("Heilung holt Verbündete aus Death's Door", () => {
  const heiler = { id: "k", name: "Kleriker", seite: "gruppe", tp: 30, rk: 18, nahkampf: false, plaetze: { 1: 3 },
    heilung: [{ name: "Heilendes Wort", ap: 1, grad: 1, durchschnitt: 2.5, flach: 3 }], angriffe: [dolch] };
  const verletzt = { id: "h", name: "Held", seite: "gruppe", tp: 20, tpStart: 1, rk: 1, deathsDoor: true, angriffe: [dolch] };
  const ork = { id: "o", name: "Ork", seite: "gegner", tp: 500, rk: 13, ini: 30, apMax: 1, angriffe: [{ name: "Axt", bonus: 20, wuerfelMax: 12, flach: 3 }] };
  const k = simuliereKampf([heiler, verletzt, ork], { maxRunden: 2, bewegenInRunde1: false }, erzeugeZufall(5), true);
  assert.ok(k.protokoll.some(z => z.ereignis === "heilt" && z.ziel === "Held"));
  assert.ok(k.kaempfer[0].plaetze[1] < 3);
});

test("Schild senkt den erlittenen Schaden", () => {
  const ziel = schild => ({ id: "z", name: "Ziel", seite: "gruppe", tp: 100000, rk: 15, schild, plaetze: { 1: 1000 }, angriffe: [] });
  const ork = { id: "o", name: "Ork", seite: "gegner", tp: 100000, rk: 13, angriffe: [{ name: "Axt", bonus: 5, wuerfelMax: 12, flach: 3 }] };
  const ohne = werteAus([ziel(false), ork], { laeufe: 300, maxRunden: 5 });
  const mit = werteAus([ziel(true), ork], { laeufe: 300, maxRunden: 5 });
  assert.ok(mit.verlauf.at(-1).kaempfer[0].tp > ohne.verlauf.at(-1).kaempfer[0].tp);
});

const akt = (type, extra) => ({ type, name: "", labels: {}, ...extra });

test("Adapter: Zauber, Heilung, Plätze, Rettungswürfe, Schild", () => {
  const actor = {
    name: "Magierin", type: "character",
    system: {
      attributes: { hp: { max: 22, value: 22 }, ac: { value: 12 }, init: { total: 2 } }, details: { level: 5 },
      spells: { spell1: { value: 4 }, spell3: { value: 2 }, pact: { value: 0, level: 0 } },
      abilities: { dex: { save: { value: 5 } }, wis: { save: { value: 3 } } }
    },
    items: [
      { name: "Feuerball", type: "spell", system: { level: 3, activation: { type: "action" }, activities: [
        akt("save", { labels: { damage: [{ formula: "8d6" }] }, save: { ability: new Set(["dex"]), dc: { value: 15 } },
          damage: { onSave: "half" }, target: { template: { type: "sphere" } } })] } },
      { name: "Lenkendes Geschoss", type: "spell", system: { level: 1, activities: [
        akt("attack", { labels: { toHit: "+7", damage: [{ formula: "4d6" }] }, activation: { type: "action" } })] } },
      { name: "Heilendes Wort", type: "spell", system: { level: 1, activities: [
        akt("heal", { labels: { damage: [{ formula: "1d4 + 3" }] }, activation: { type: "bonus" } })] } },
      { name: "Heiltrank", type: "consumable", system: { quantity: 2, activities: [akt("heal", { labels: { damage: [{ formula: "2d4 + 2" }] } })] } },
      { name: "Schild", type: "spell", system: { level: 1, activities: [] } }
    ]
  };
  const p = profilAusAkteur(actor, { id: "a", seite: "gruppe", apMax: 4, deathsDoor: true, flaechenZiele: 3 });
  assert.deepEqual(p.plaetze, { 1: 4, 3: 2 });
  assert.equal(p.rettung.dex, 5);
  assert.equal(p.schild, true);
  const fb = p.zauber.find(z => z.name === "Feuerball");
  assert.deepEqual([fb.art, fb.grad, fb.ap, fb.sg, fb.rettung, fb.halbBeiErfolg, fb.ziele, fb.durchschnitt], ["rettung", 3, 2, 15, "dex", true, 3, 28]);
  const lg = p.zauber.find(z => z.name === "Lenkendes Geschoss");
  assert.deepEqual([lg.art, lg.bonus, lg.wuerfelMax, lg.ap], ["angriff", 7, 24, 2]);
  assert.deepEqual(p.heilung.map(h => [h.name, h.ap, h.durchschnitt, h.flach, h.grad, h.anzahl]),
    [["Heilendes Wort", 1, 2.5, 3, 1, undefined], ["Heiltrank", 1, 5, 2, 0, 2]]);
});

test("Übrige AP gehen ins Ausweichen", () => {
  // Zaubertrick für 2 AP lohnt nicht auf Stufe 1, ein einzelner Angriff kostet 3 AP: 1 AP bleibt übrig
  const teuer = { id: "a", name: "Armbrust", seite: "gruppe", tp: 50, rk: 10, nahkampf: false, apMax: 4,
    angriffe: [{ name: "Schwere Armbrust", bonus: 5, wuerfelMax: 10, flach: 2 }] };
  const ziel = { id: "z", name: "Ziel", seite: "gegner", tp: 1000, rk: 13, angriffe: [] };
  const k = simuliereKampf([teuer, ziel], { maxRunden: 1, kosten: { angriff: 3, vorteil: 2 } }, erzeugeZufall(2), true);
  assert.ok(k.protokoll.some(z => z.ereignis === "weichtAus" && z.wer === "Armbrust"));
});

test("Weitere Initiativen teilen die AP der Runde", () => {
  const boss = { id: "b", name: "Boss", seite: "gegner", tp: 1000, rk: 15, apMax: 4, initiativen: 2, nahkampf: false,
    angriffe: [{ name: "Klaue", bonus: 6, wuerfelMax: 8, flach: 4 }] };
  const held = { id: "h", name: "Held", seite: "gruppe", tp: 100000, rk: 15, angriffe: [] };
  const k = simuliereKampf([boss, held], { maxRunden: 3 }, erzeugeZufall(4), true);
  for (const r of [1, 2, 3]) {
    const angriffe = k.protokoll.filter(z => z.runde === r && z.wer === "Boss" && z.w20).length;
    assert.ok(angriffe >= 2 && angriffe <= 4, `Runde ${r}: ${angriffe} Angriffe`);
  }
  // zwei Züge je Runde, je 2 AP
  const zuege = new Set(k.protokoll.filter(z => z.wer === "Boss").map(z => z.runde)).size;
  assert.equal(zuege, 3);
});
