/**
 * Gegenseitiger Nachweis am Ende des Tunnels (R-61), bevor der Schlüssel hindurchgeht.
 *
 * Das Deck liest Kennung und Schlüssel des Kerns dort über SSH aus dessen Dateien; SSH hat die Gegenstelle dabei
 * über ihren Hostschlüssel ausgewiesen. Am lokalen Ende des Tunnels könnte trotzdem etwas anderes antworten (der Kern
 * dort ist inzwischen ein anderer, oder die Weiterleitung führt woandershin). Deshalb:
 *
 * - Das Deck fragt `GET /kern/beweis?n=<zufall>&f=<frage>` mit `frage = HMAC(schlüssel, "frage" + zufall)`.
 *   Der Kern antwortet nur, wenn die Frage stimmt: Wer den Schlüssel nicht hat, bekommt keine Antwort; der Weg
 *   ist kein Orakel für Fremde.
 * - Der Kern antwortet `HMAC(schlüssel, "beweis" + kennung + zufall)`. Nur der Kern mit genau diesem Schlüssel und
 *   dieser Kennung kann das; das Deck prüft es, bevor es den Kanal `/kern` mit dem Schlüssel öffnet.
 * - Ein falscher Endpunkt sieht höchstens Zufall und Frage. Mit der Frage kann er beim echten Kern nur dessen
 *   Beweis für genau diesen Zufall holen; anmelden kann er sich damit nicht, und das Deck nimmt jedes Mal einen
 *   neuen Zufall.
 *
 * Dass der Schlüssel danach nicht doch an einen anderen geht, sichert der Tunnel selbst: Er endet auf einem
 * Unix-Socket in einem Ordner, den nur dieser Benutzer betreten kann (siehe `verbindung.ts`).
 */
import crypto from 'crypto'

export const BEWEIS_PFAD = '/kern/beweis'
export const ZUFALL_MUSTER = /^[a-f0-9]{64}$/

const hmac = (schluessel: string, text: string) => crypto.createHmac('sha256', schluessel).update(text).digest('hex')

export function frageRechnen(schluessel: string, zufall: string): string {
  return hmac(schluessel, `coop-deck-frage\n${zufall}`)
}

export function beweisRechnen(schluessel: string, kennung: string, zufall: string): string {
  return hmac(schluessel, `coop-deck-beweis\n${kennung}\n${zufall}`)
}

export function beweisGleich(a: string, b: string): boolean {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/** Antwort des Kerns auf eine Frage; `null`, wenn der Fragende den Schlüssel nicht kennt. */
export function beweisAntwort(schluessel: string, kennung: string, zufall: string, frage: string): string | null {
  if (!ZUFALL_MUSTER.test(zufall) || !beweisGleich(frage, frageRechnen(schluessel, zufall))) return null
  return beweisRechnen(schluessel, kennung, zufall)
}

/**
 * Schlüssel für die Seiten (R-62): Ein anderer Rechner reicht Artefaktseiten dieses Kerns durch und meldet sich
 * dabei mit diesem Wert an, abgeleitet aus dem Fernschlüssel. Er öffnet die Seiten und ihre Wege unter `/api/p/`,
 * nicht `/api/cli`, nicht den Kanal.
 */
export function seitenSchluessel(fernSchluessel: string): string {
  return hmac(fernSchluessel, 'coop-deck-seiten')
}
