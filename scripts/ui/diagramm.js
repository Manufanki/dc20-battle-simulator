/**
 * SVG-Verlauf der TP je Seite (Median-nah: Mittelwert als Linie, 10. bis 90. Perzentil als Band).
 * Ohne Bibliothek, damit das Modul keine Abhängigkeit braucht.
 */
const B = 560, H = 220, L = 44, R = 16, O = 16, U = 32;

export function verlaufSvg(verlauf) {
  const n = Math.max(1, verlauf.length - 1);
  const x = r => L + (r / n) * (B - L - R);
  const y = v => O + (1 - v) * (H - O - U);
  const linie = werte => werte.map((v, r) => `${r ? "L" : "M"}${x(r).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const band = (unten, oben) =>
    `${linie(oben)}${unten.map((v, r) => [r, v]).reverse().map(([r, v]) => `L${x(r).toFixed(1)},${y(v).toFixed(1)}`).join("")}Z`;

  const seite = (name, klasse) => {
    const s = verlauf.map(r => r[name]);
    return `<path class="dc20bs-band ${klasse}" d="${band(s.map(v => v.p10), s.map(v => v.p90))}"/>` +
      `<path class="dc20bs-linie ${klasse}" d="${linie(s.map(v => v.mittel))}"/>`;
  };

  const yAchse = [0, 0.25, 0.5, 0.75, 1].map(v =>
    `<line class="dc20bs-gitter" x1="${L}" x2="${B - R}" y1="${y(v)}" y2="${y(v)}"/>` +
    `<text class="dc20bs-achse" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)} %</text>`).join("");
  const xAchse = verlauf.map((_, r) =>
    `<text class="dc20bs-achse" x="${x(r)}" y="${H - 10}" text-anchor="middle">${r}</text>`).join("");

  return `<svg class="dc20bs-diagramm" viewBox="0 0 ${B} ${H}" role="img" aria-label="TP je Seite und Runde">` +
    yAchse + xAchse + seite("gegner", "gegner") + seite("gruppe", "gruppe") + `</svg>`;
}
