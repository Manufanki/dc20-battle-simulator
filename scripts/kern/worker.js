// Web Worker: rechnet die Begegnung, ohne die Oberfläche von Foundry anzuhalten.
import { werteAus } from "./auswertung.js";

self.onmessage = event => {
  try {
    self.postMessage({ ok: true, ergebnis: werteAus(event.data.profile, event.data.optionen) });
  } catch (fehler) {
    self.postMessage({ ok: false, fehler: String(fehler?.stack ?? fehler) });
  }
};
