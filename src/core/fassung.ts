/**
 * Fassung des Programms (R-59): Fenster und Kern vergleichen sie, damit ein neues Fenster einen älteren Kern
 * erkennt. Der Bau (`build.mjs`) setzt sie aus der Version und einer Prüfsumme über die Quellen des Kerns,
 * dieselbe für Kern und Fenster. Aus dem Quelltext gestartet (Tests) heißt sie `quelltext`.
 * `COOP_DECK_FASSUNG` überschreibt sie, damit sich der Fall „anderer Kern“ nachstellen lässt.
 */
declare const __COOP_FASSUNG__: string | undefined

export const FASSUNG: string = process.env.COOP_DECK_FASSUNG || (typeof __COOP_FASSUNG__ === 'string' ? __COOP_FASSUNG__ : 'quelltext')

/**
 * Vergleicht zwei Fassungen nach der Version vor dem `+` (R-84): positiv, wenn `a` neuer ist als `b`, negativ, wenn
 * älter, 0 bei gleicher Version (auch wenn die Prüfsumme abweicht) oder wenn eine sich nicht lesen lässt (`quelltext`).
 */
export function fassungVergleich(a: string, b: string): number {
  const teile = (f: string) => /^(\d+)\.(\d+)\.(\d+)(?:[+-]|$)/.exec(f)?.slice(1).map(Number) ?? null
  const x = teile(a), y = teile(b)
  if (!x || !y) return 0
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}
