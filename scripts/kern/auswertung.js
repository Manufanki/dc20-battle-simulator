/**
 * Monte Carlo: viele Kämpfe und ihre Auswertung Runde für Runde.
 */
import { erzeugeZufall } from "./wuerfel.js";
import { simuliereKampf, STANDARD_OPTIONEN } from "./simulation.js";

function perzentil(sortiert, p) {
  if (!sortiert.length) return 0;
  const i = Math.min(sortiert.length - 1, Math.max(0, Math.round(p * (sortiert.length - 1))));
  return sortiert[i];
}

const mittel = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * Rechnet eine Begegnung `laeufe`-mal und fasst sie zusammen.
 * @param {import("./simulation.js").Kampfprofil[]} profile
 * @param {object} opt  siehe STANDARD_OPTIONEN
 */
export function werteAus(profile, opt = {}) {
  const optionen = { ...STANDARD_OPTIONEN, ...opt };
  const zufall = erzeugeZufall(optionen.seed ?? 20261221);
  const laeufe = [];
  for (let i = 0; i < optionen.laeufe; i++) laeufe.push(simuliereKampf(profile, optionen, zufall));

  const maxRunde = Math.max(...laeufe.map(l => l.runden));
  const stand = (lauf, r) => lauf.verlauf[Math.min(r, lauf.verlauf.length - 1)];
  const tpMax = laeufe[0].kaempfer.map(k => k.tpMax);
  const seiten = profile.map(p => p.seite);

  const runden = [];
  for (let r = 0; r <= maxRunde; r++) {
    const anteil = seite => laeufe.map(l => {
      const s = stand(l, r);
      let tp = 0, max = 0;
      s.forEach((k, i) => { if (seiten[i] === seite) { tp += k.tp; max += tpMax[i]; } });
      return max ? tp / max : 0;
    }).sort((a, b) => a - b);
    const gruppe = anteil("gruppe");
    const gegner = anteil("gegner");
    runden.push({
      runde: r,
      laufendeKaempfe: laeufe.filter(l => l.runden >= r).length / laeufe.length,
      gruppe: { mittel: mittel(gruppe), p10: perzentil(gruppe, 0.1), p90: perzentil(gruppe, 0.9) },
      gegner: { mittel: mittel(gegner), p10: perzentil(gegner, 0.1), p90: perzentil(gegner, 0.9) },
      kaempfer: profile.map((p, i) => {
        const zs = laeufe.map(l => stand(l, r).at(i));
        return {
          id: p.id,
          tp: mittel(zs.map(z => z.tp)),
          erschoepfung: mittel(zs.map(z => z.erschoepfung)),
          deathsDoor: zs.filter(z => z.zustand === "deathsDoor").length / zs.length,
          bewusstlos: zs.filter(z => z.zustand === "bewusstlos").length / zs.length,
          tot: zs.filter(z => z.zustand === "tot").length / zs.length,
          schaden: mittel(zs.map(z => z.schaden))
        };
      })
    });
  }

  const dauer = laeufe.map(l => l.runden).sort((a, b) => a - b);
  const spieler = profile.map((p, i) => (p.seite === "gruppe" ? i : -1)).filter(i => i >= 0);
  return {
    laeufe: laeufe.length,
    siegGruppe: laeufe.filter(l => l.sieger === "gruppe").length / laeufe.length,
    siegGegner: laeufe.filter(l => l.sieger === "gegner").length / laeufe.length,
    offen: laeufe.filter(l => l.sieger === "offen").length / laeufe.length,
    runden: { median: perzentil(dauer, 0.5), p10: perzentil(dauer, 0.1), p90: perzentil(dauer, 0.9) },
    mindestensEinerDeathsDoor: laeufe.filter(l => spieler.some(i => l.kaempfer[i].warInDeathsDoor)).length / laeufe.length,
    mindestensEinerTot: laeufe.filter(l => spieler.some(i => l.kaempfer[i].zustand === "tot")).length / laeufe.length,
    verlauf: runden,
    beispiel: simuliereKampf(profile, optionen, erzeugeZufall((optionen.seed ?? 20261221) + 1), true).protokoll
  };
}

/** Einstufung für die Kopfzeile. */
export function einstufung(ergebnis) {
  if (ergebnis.siegGruppe < 0.5 || ergebnis.mindestensEinerTot > 0.25) return "toedlich";
  if (ergebnis.siegGruppe < 0.8 || ergebnis.mindestensEinerTot > 0.1) return "schwer";
  if (ergebnis.mindestensEinerDeathsDoor > 0.25) return "mittel";
  return "leicht";
}
