import { test } from "node:test";
import assert from "node:assert/strict";
import { erwarteterSchaden, planeZug, simuliereKampf, werteAus, angriffsOptionen, erzeugeZufall } from "../scripts/kern/index.js";
import { statischerSchaden, gradAusWurf } from "../scripts/regeln/treffergrade.js";
import { nachteilFuer } from "../scripts/regeln/penalty.js";
import { deathSave, erschoepfungDurchTreffer } from "../scripts/regeln/deaths-door.js";
import { zaubertrickWuerfelMax } from "../scripts/regeln/zaubertricks.js";

const nah = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const langschwert = { name: "Langschwert", bonus: 5, wuerfelMax: 8, flach: 3 };

test("statischer Schaden folgt der Wiki-Tabelle", () => {
  assert.equal(statischerSchaden(8, 0, "normal"), 4);
  assert.equal(statischerSchaden(8, 0, "heavy"), 6);
  assert.equal(statischerSchaden(10, 0, "heavy"), 7);
  assert.equal(statischerSchaden(18, 0, "heavy"), 13);
  assert.equal(statischerSchaden(8, 0, "brutal"), 8);
  assert.equal(statischerSchaden(8, 0, "critical"), 12);
  assert.equal(statischerSchaden(8, 0, "critical", "taktisch"), 8);
});

test("Treffergrade nach Abstand zur RK", () => {
  assert.equal(gradAusWurf(8, 5, 13).degree, "normal");
  assert.equal(gradAusWurf(13, 5, 13).degree, "heavy");
  assert.equal(gradAusWurf(18, 5, 13).degree, "brutal");
  assert.equal(gradAusWurf(20, -10, 30).degree, "critical");
  assert.equal(gradAusWurf(1, 30, 10).degree, "fumble");
});

test("Penalty: Mehrfachangriff hebt sie für N Angriffe auf", () => {
  assert.deepEqual([0, 1, 2, 3].map(i => nachteilFuer(i, 1)), [0, 1, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map(i => nachteilFuer(i, 2)), [0, 0, 1, 2]);
  assert.deepEqual([0, 1, 2, 3].map(i => nachteilFuer(i, 3)), [0, 0, 0, 1]);
});

test("Erwartungswert eines Angriffs (Zahlen aus dem Thread)", () => {
  nah(erwarteterSchaden(langschwert, 13, 0).schaden, 5.85);
  nah(erwarteterSchaden(langschwert, 13, 0).treffer, 0.65);
  nah(erwarteterSchaden(langschwert, 13, 1).schaden, 8.37);
  nah(erwarteterSchaden(langschwert, 13, -1).schaden, 3.33);
});

test("AP-Planer: SC Stufe 1 gegen RK 13", () => {
  nah(planeZug({ optionen: [langschwert], ap: 3, ac: 13 }).schaden, 11.70);
  nah(planeZug({ optionen: [langschwert], ap: 4, ac: 13 }).schaden, 14.22);
});

test("AP-Planer: Kämpfer Stufe 5 mit Zusätzlichem Angriff", () => {
  const schwert = { name: "Langschwert", bonus: 7, wuerfelMax: 8, flach: 4 };
  nah(planeZug({ optionen: [schwert], ap: 3, ac: 15, freieAngriffe: 2 }).schaden, 16.75);
  nah(planeZug({ optionen: [schwert], ap: 4, ac: 15, freieAngriffe: 2 }).schaden, 19.50);
});

test("Zaubertricks: 1 AP Würfel von Stufe 1, 2 AP eigene Stufe", () => {
  assert.equal(zaubertrickWuerfelMax(10, 5, 1), 10);
  assert.equal(zaubertrickWuerfelMax(10, 5, 2), 20);
  assert.equal(zaubertrickWuerfelMax(10, 11, 2), 30);
  const opt = angriffsOptionen({ stufe: 5, zaubertricks: [{ name: "Feuerpfeil", bonus: 6, seiten: 10, flach: 0 }] });
  assert.deepEqual(opt.map(o => [o.ap, o.wuerfelMax]), [[1, 10], [2, 20]]);
  assert.equal(angriffsOptionen({ stufe: 3, zaubertricks: [{ name: "Feuerpfeil", bonus: 5, seiten: 10 }] }).length, 1);
});

test("Death's Door: Death Saves und Treffer", () => {
  assert.deepEqual(deathSave(20), { tp: 5, verlaesst: true });
  assert.deepEqual(deathSave(17), { tp: 1, verlaesst: true });
  assert.deepEqual(deathSave(12), {});
  assert.deepEqual(deathSave(5), { erschoepfung: 1 });
  assert.deepEqual(deathSave(1), { erschoepfung: 2, bewusstlos: true });
  assert.deepEqual(["normal", "heavy", "brutal", "critical", "miss"].map(erschoepfungDurchTreffer), [1, 2, 3, 3, 0]);
});

test("Gleicher Seed ergibt den gleichen Kampf", () => {
  const profile = [
    { id: "a", name: "Held", seite: "gruppe", tp: 12, rk: 16, angriffe: [langschwert], deathsDoor: true },
    { id: "o", name: "Ork", seite: "gegner", tp: 15, rk: 13, angriffe: [{ name: "Axt", bonus: 5, wuerfelMax: 12, flach: 3 }] }
  ];
  const a = simuliereKampf(profile, {}, erzeugeZufall(7), true);
  const b = simuliereKampf(profile, {}, erzeugeZufall(7), true);
  assert.deepEqual(a.protokoll, b.protokoll);
  assert.notEqual(a.sieger, "offen");
});

test("Monte Carlo trifft den erwarteten Schaden pro Runde", () => {
  // Ein Angreifer gegen einen Sandsack ohne Angriffe: Schaden in Runde 1 (nach Bewegen, 3 AP) ≈ 11,70
  const profile = [
    { id: "a", name: "Held", seite: "gruppe", tp: 10, rk: 10, angriffe: [langschwert] },
    { id: "s", name: "Sandsack", seite: "gegner", tp: 10000, rk: 13, angriffe: [] }
  ];
  const e = werteAus(profile, { laeufe: 4000, maxRunden: 2 });
  nah(e.verlauf[1].kaempfer[0].schaden, 11.70, 0.4);
  nah(e.verlauf[2].kaempfer[0].schaden - e.verlauf[1].kaempfer[0].schaden, 14.22, 0.4);
});

test("Spieler mit Death's Door sterben seltener als ohne", () => {
  const gruppe = dd => ({ id: "h", name: "Held", seite: "gruppe", tp: 12, rk: 15, deathsDoor: dd,
    angriffe: [{ name: "Schwert", bonus: 5, wuerfelMax: 8, flach: 3 }] });
  const gegner = [1, 2].map(i => ({ id: `o${i}`, name: `Ork ${i}`, seite: "gegner", tp: 15, rk: 13,
    angriffe: [{ name: "Axt", bonus: 5, wuerfelMax: 12, flach: 3 }] }));
  const mit = werteAus([gruppe(true), ...gegner], { laeufe: 500 });
  const ohne = werteAus([gruppe(false), ...gegner], { laeufe: 500 });
  assert.ok(mit.siegGruppe >= ohne.siegGruppe);
  assert.ok(mit.verlauf.length >= 2);
});
