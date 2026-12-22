import { test } from "node:test";
import assert from "node:assert/strict";
import { werteAus } from "../scripts/kern/index.js";
import { verstaerke } from "../scripts/kern/simulation.js";

test("verstaerke: zusätzliche Würfel in Größe des größten Würfels, Bonus auf Treffer und SG", () => {
  assert.deepEqual(verstaerke({ bonus: 4, wuerfelMax: 8, flach: 2, seiten: 8 }, 1, 2),
    { bonus: 6, wuerfelMax: 16, durchschnitt: 4.5, flach: 2, seiten: 8 });
  const feuer = verstaerke({ sg: 13, wuerfelMax: 48, durchschnitt: 28, flach: 0, seiten: 6 }, 2, 1);
  assert.equal(feuer.sg, 14);
  assert.equal(feuer.wuerfelMax, 60);
  assert.equal(feuer.durchschnitt, 35);
  assert.equal(verstaerke({ bonus: 3, wuerfelMax: 0, flach: 5 }, 2).wuerfelMax, 0); // ohne Würfel keine Würfel dazu
  assert.equal(verstaerke({ bonus: 3, wuerfelMax: 10, flach: 0 }, 1).wuerfelMax, 16); // ohne Größe: W6
});

const held = id => ({ id, name: id, seite: "gruppe", tp: 24, rk: 15, apMax: 4, deathsDoor: true,
  angriffe: [{ name: "Schwert", bonus: 5, wuerfelMax: 8, flach: 3, seiten: 8 }] });
const ork = id => ({ id, name: id, seite: "gegner", tp: 15, rk: 13, apMax: 4,
  angriffe: [{ name: "Axt", bonus: 5, wuerfelMax: 12, flach: 3, seiten: 12 }] });
const begegnung = [held("A"), held("B"), held("C"), ork("O1"), ork("O2"), ork("O3"), ork("O4")];
const lauf = optionen => werteAus(begegnung, { laeufe: 1500, seed: 7, ...optionen });

test("Stellschrauben: TP verlängern, Schaden und Angriff machen schwerer ohne zu verlängern", () => {
  const basis = lauf({});
  const tp = lauf({ tpFaktorGegner: 1.5 });
  const schaden = lauf({ schadenWuerfelGegner: 1 });
  const angriff = lauf({ angriffBonusGegner: 3 });
  const ruestung = lauf({ rkBonusGegner: 3 });
  assert.ok(ruestung.siegGruppe < basis.siegGruppe, "mehr RK: schwerer");
  assert.ok(ruestung.runden.median >= basis.runden.median, "mehr RK: nicht kürzer");
  assert.ok(tp.runden.median >= basis.runden.median, "mehr TP: nicht kürzer");
  assert.ok(tp.siegGruppe < basis.siegGruppe);
  assert.ok(schaden.siegGruppe < basis.siegGruppe);
  assert.ok(angriff.siegGruppe < basis.siegGruppe);
  assert.ok(schaden.runden.median <= tp.runden.median, "mehr Schaden: nicht länger als mehr TP");
});

test("Planer: Kosten 0 oder ungültig führen nicht zur Endlosschleife", async () => {
  const { planeZug } = await import("../scripts/kern/planer.js");
  const optionen = [{ name: "Axt", bonus: 5, wuerfelMax: 12, flach: 3 }, { name: "Trick", ap: 0, bonus: 5, wuerfelMax: 10, flach: 0 }];
  for (const kosten of [{ angriff: 0, vorteil: 0 }, { angriff: "1", vorteil: NaN }, { angriff: -1, vorteil: 1 }]) {
    const plan = planeZug({ optionen, ap: 4, ac: 13, kosten });
    assert.ok(plan.schritte.length <= 4);
    assert.ok(plan.schritte.every(s => s.ap >= 1));
  }
  assert.ok(planeZug({ optionen, ap: Infinity, ac: 13 }).schritte.length <= 12);
});

test("Aktuelle TP: 0 TP startet in Death's Door, temporäre TP puffern", async () => {
  const { trefferpunkte } = await import("../scripts/adapter/dnd5e.js");
  const akteur = hp => ({ system: { attributes: { hp } }, getFlag: () => undefined });
  assert.deepEqual(trefferpunkte(akteur({ value: 0, max: 40 })), { tp: 40, tpStart: 0 });
  assert.deepEqual(trefferpunkte(akteur({ value: 10, max: 40, temp: 5, effectiveMax: 45 })), { tp: 45, tpStart: 10, tpTemp: 5 });
  const held = (tpStart, extra = {}) => ({ id: "h", name: "Held", seite: "gruppe", tp: 40, tpStart, rk: 15, deathsDoor: true,
    angriffe: [{ name: "S", bonus: 5, wuerfelMax: 8, flach: 3, seiten: 8 }], ...extra });
  const ork = { id: "o", name: "Ork", seite: "gegner", tp: 30, rk: 13, angriffe: [{ name: "A", bonus: 5, wuerfelMax: 12, flach: 3, seiten: 12 }] };
  const e0 = werteAus([held(0), ork], { laeufe: 300, seed: 2 });
  assert.equal(e0.verlauf[0].kaempfer[0].tp, 0);
  assert.ok(e0.verlauf[0].kaempfer[0].deathsDoor > 0.99, "startet in Death's Door");
  const ohne = werteAus([held(10), ork], { laeufe: 1500, seed: 2 });
  const mitTemp = werteAus([held(10, { tpTemp: 15 }), ork], { laeufe: 1500, seed: 2 });
  assert.ok(mitTemp.siegGruppe > ohne.siegGruppe, "temporäre TP helfen");
});
