/**
 * Startet die Simulation im Web Worker. Klappt das nicht, rechnet der Hauptthread.
 */
import { werteAus } from "./kern/auswertung.js";

export function rechne(profile, optionen) {
  return new Promise(resolve => {
    let worker;
    try {
      worker = new Worker(new URL("./kern/worker.js", import.meta.url), { type: "module" });
    } catch (fehler) {
      console.warn("dc20-battle-simulator | Web Worker nicht verfügbar, rechne direkt", fehler);
      resolve(werteAus(profile, optionen));
      return;
    }
    worker.onmessage = event => {
      worker.terminate();
      if (event.data.ok) resolve(event.data.ergebnis);
      else {
        console.error("dc20-battle-simulator | Fehler im Worker", event.data.fehler);
        resolve(werteAus(profile, optionen));
      }
    };
    worker.onerror = fehler => {
      worker.terminate();
      console.warn("dc20-battle-simulator | Worker-Fehler, rechne direkt", fehler);
      resolve(werteAus(profile, optionen));
    };
    worker.postMessage({ profile, optionen });
  });
}
