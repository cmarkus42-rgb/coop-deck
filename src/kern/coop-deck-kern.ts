/**
 * Startpunkt des Kerns als eigener Prozess (R-59). Der Dateiname ist zugleich die Kennung, an der die
 * Besitzsperre einen Kern in der Befehlszeile erkennt (`KERN_KENNUNG` in `src/core/sperre.ts`).
 *
 *   node dist/kern/coop-deck-kern.js            läuft, bis SIGTERM kommt; ein zweiter endet mit Exit-Code 3
 *   node dist/kern/coop-deck-kern.js --warten   als Dienst: wartet, bis ein anderer Kern endet, statt zu enden
 */
import { kernProzess } from '../core/prozess'

kernProzess({ warten: process.argv.includes('--warten') }).catch((e) => {
  console.error((e as Error)?.stack ?? e)
  process.exit(1)
})
