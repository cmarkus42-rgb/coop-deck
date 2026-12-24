/**
 * Startpunkt des Kerns als eigener Prozess (R-59). Der Dateiname ist zugleich die Kennung, an der die
 * Besitzsperre einen Kern in der Befehlszeile erkennt (`KERN_KENNUNG` in `src/core/sperre.ts`).
 *
 *   node dist/kern/coop-deck-kern.js            läuft, bis SIGTERM kommt; ein zweiter endet mit Exit-Code 3
 *   node dist/kern/coop-deck-kern.js --warten   als Dienst: wartet, bis ein anderer Kern endet, statt zu enden
 *   node dist/kern/coop-deck-kern.js --tausch <tagebuch>   Helfer des Tauschs der App (R-99, `core/tausch.ts`), kein Kern
 */
import { kernProzess } from '../core/prozess'
import { tauschProzess } from '../core/tausch-helfer'

const i = process.argv.indexOf('--tausch')
if (i > 0 && process.argv[i + 1]) {
  delete process.env.ELECTRON_RUN_AS_NODE
  tauschProzess(process.argv[i + 1]).then((code) => process.exit(code), (e) => { console.error((e as Error)?.stack ?? e); process.exit(1) })
} else {
  kernProzess({ warten: process.argv.includes('--warten') }).catch((e) => {
    console.error((e as Error)?.stack ?? e)
    process.exit(1)
  })
}
