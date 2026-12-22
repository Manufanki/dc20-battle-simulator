import { test } from "node:test";
import assert from "node:assert/strict";
import { itemUpdate, ohneAngewendet, bonusFormel } from "../scripts/adapter/anwenden.js";
import { profilAusAkteur } from "../scripts/adapter/dnd5e.js";

// Quelldaten wie item.toObject() in dnd5e 5.x
const axt = () => ({
  name: "Zweihandaxt", type: "weapon",
  system: { damage: { base: { number: 1, denomination: 12, bonus: "", custom: { enabled: false, formula: "" } } },
    activities: { a1: { type: "attack", attack: { bonus: "" }, damage: { includeBase: true, parts: [{ number: 1, denomination: 4 }] } } } },
  flags: {}
});
const feuerball = () => ({
  name: "Feuerball", type: "spell",
  system: { activities: { s1: { type: "save", save: { dc: { calculation: "spellcasting", formula: "" } },
    damage: { parts: [{ number: 8, denomination: 6 }] } } } },
  flags: {}
});

/** Wendet ein Update-Objekt mit Punkt-Pfaden auf Quelldaten an (wie Foundry, nur das Nötige). */
const ohneFlags = q => ({ ...q, flags: {} }); // ein leerer Flag-Bereich bleibt nach dem Entfernen stehen

function anwenden(quelle, update) {
  const neu = JSON.parse(JSON.stringify(quelle));
  for (const [pfad, wert] of Object.entries(update)) {
    const teile = pfad.split(".");
    let ziel = neu;
    for (const t of teile.slice(0, -1)) ziel = ziel[t] ??= {};
    const letzter = teile.at(-1);
    if (letzter.startsWith("-=")) delete ziel[letzter.slice(2)];
    else ziel[letzter] = JSON.parse(JSON.stringify(wert));
  }
  return neu;
}

test("Bonusformel", () => {
  assert.equal(bonusFormel("", 2), "2");
  assert.equal(bonusFormel("@prof", 2), "@prof + 2");
  assert.equal(bonusFormel("1", -2), "1 - 2");
  assert.equal(bonusFormel("1", 0), "1");
});

test("Anwenden: größter Würfel bekommt die Zusatzwürfel, Bonus und SG steigen", () => {
  const a = anwenden(axt(), itemUpdate(axt(), { schaden: 2, angriff: 3 }));
  assert.equal(a.system.damage.base.number, 3); // 1W12 → 3W12
  assert.equal(a.system.activities.a1.damage.parts[0].number, 1); // 1W4 bleibt
  assert.equal(a.system.activities.a1.attack.bonus, "3");
  const f = anwenden(feuerball(), itemUpdate(feuerball(), { schaden: 1, angriff: 2 }, { s1: 15 }));
  assert.equal(f.system.activities.s1.damage.parts[0].number, 9);
  assert.deepEqual(f.system.activities.s1.save.dc, { calculation: "", formula: "17" });
});

test("Anwenden: zweimal = einmal, ±0/±0 stellt das Original wieder her", () => {
  const einmal = anwenden(axt(), itemUpdate(axt(), { schaden: 1, angriff: 2 }));
  const zweimal = anwenden(einmal, itemUpdate(einmal, { schaden: 1, angriff: 2 }));
  assert.deepEqual(zweimal, einmal);
  const anders = anwenden(einmal, itemUpdate(einmal, { schaden: 3, angriff: -1 }));
  assert.equal(anders.system.damage.base.number, 4);
  assert.equal(anders.system.activities.a1.attack.bonus, "-1");
  const zurueck = anwenden(anders, itemUpdate(anders, { schaden: 0, angriff: 0 }));
  assert.deepEqual(ohneFlags(zurueck), axt());
  const fb = anwenden(feuerball(), itemUpdate(feuerball(), { schaden: 2, angriff: 1 }, { s1: 15 }));
  assert.deepEqual(ohneFlags(anwenden(fb, itemUpdate(fb, { schaden: 0, angriff: 0 }))), feuerball());
  assert.equal(itemUpdate(axt(), { schaden: 0, angriff: 0 }), null); // nichts angewendet, nichts zu tun
});

test("Simulation liest nach dem Anwenden die Originalwerte", () => {
  const akteur = (toHit, formel, flag) => ({
    name: "Ork", type: "npc", system: { attributes: { hp: { max: 15, value: 15 }, ac: { value: 13 } } },
    items: [{ name: "Zweihandaxt", type: "weapon", system: { activities: [{ id: "a1", type: "attack", name: "",
      labels: { toHit, damage: [{ formula: formel }] }, attack: { type: { value: "melee" } } }] },
      getFlag: () => flag }],
    getFlag: () => undefined
  });
  const vorher = profilAusAkteur(akteur("+5", "1d12 + 3"), { id: "o", seite: "gegner", apMax: 4 });
  const flag = itemUpdate(axt(), { schaden: 2, angriff: 3 })["flags.dc20-battle-simulator.angewendet"];
  const nachher = profilAusAkteur(akteur("+8", "3d12 + 3", flag), { id: "o", seite: "gegner", apMax: 4 });
  assert.deepEqual(nachher.angriffe, vorher.angriffe);
  assert.deepEqual(ohneAngewendet({ sg: 17, art: "rettung", wuerfelMax: 54, durchschnitt: 31.5 }, { schaden: 1, angriff: 2, ziele: { s1: 6 } }, "s1"),
    { sg: 15, art: "rettung", wuerfelMax: 48, durchschnitt: 28 });
});

test("Simulation liest bei angewendeter RK das Original", () => {
  const akteur = { name: "Ork", type: "npc", system: { attributes: { hp: { max: 15, value: 15 }, ac: { value: 16 } } }, items: [],
    getFlag: (_, schluessel) => (schluessel === "rkAngewendet" ? { rk: 3, art: "flat", original: 13 } : undefined) };
  assert.equal(profilAusAkteur(akteur, { id: "o", seite: "gegner", apMax: 4 }).rk, 13);
});
