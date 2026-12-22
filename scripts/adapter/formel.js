/**
 * Hilfen zum Lesen von dnd5e-Formeln. Ohne Foundry-Bezug, damit sie getestet werden können.
 */

/**
 * Zerlegt eine einfache Schadensformel in Würfelhöchstwert und festen Bonus.
 * "1d8 + 3" → {wuerfelMax: 8, durchschnitt: 4.5, flach: 3, seiten: 8}; "2d6+1d4-1" → {wuerfelMax: 16, durchschnitt: 9.5, flach: -1, seiten: 6}.
 * `seiten` ist der größte Würfel (für die Stellschraube „Schadenswürfel“).
 * Unbekannte Teile (z. B. "@mod") werden ignoriert.
 */
export function zerlegeFormel(formel) {
  const text = String(formel ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "");
  let wuerfelMax = 0;
  let durchschnitt = 0;
  let flach = 0;
  let groesster = 0;
  const teile = text.match(/[+-]?[^+-]+/g) ?? [];
  for (const teil of teile) {
    const vorzeichen = teil.startsWith("-") ? -1 : 1;
    const rumpf = teil.replace(/^[+-]/, "");
    const wuerfel = rumpf.match(/^(\d*)d(\d+)/i);
    if (wuerfel) {
      const anzahl = Number(wuerfel[1] || 1);
      const seiten = Number(wuerfel[2]);
      wuerfelMax += vorzeichen * anzahl * seiten;
      durchschnitt += vorzeichen * anzahl * (seiten + 1) / 2;
      if (vorzeichen > 0) groesster = Math.max(groesster, seiten);
    } else if (/^\d+$/.test(rumpf)) {
      flach += vorzeichen * Number(rumpf);
    }
  }
  return { wuerfelMax: Math.max(0, wuerfelMax), durchschnitt: Math.max(0, durchschnitt), flach, seiten: groesster };
}

/** Trefferbonus aus dnd5e `labels.toHit` ("+5", "+5 + 1d4"): nur die festen Zahlen zählen. */
export function leseBonus(toHit) {
  return zerlegeFormel(toHit).flach;
}

const ZAHLWOERTER = { one: 1, two: 2, three: 3, four: 4, five: 5, ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, "fünf": 5 };

/**
 * Anzahl der Angriffe aus dem Text eines Mehrfachangriffs ("makes two attacks", "führt drei Angriffe aus").
 * Liefert 1, wenn nichts erkannt wird.
 */
export function angriffeAusText(text) {
  const rein = String(text ?? "").replace(/<[^>]+>/g, " ").toLowerCase();
  const muster = /\b(one|two|three|four|five|ein|eine|einen|zwei|drei|vier|fuenf|fünf|\d)\b[^.]{0,40}?\b(attacks?|angriffe?n?|nahkampfangriffe?|fernkampfangriffe?)\b/;
  const treffer = rein.match(muster);
  if (!treffer) return 1;
  const wort = treffer[1];
  return Number(wort) || ZAHLWOERTER[wort] || 1;
}
