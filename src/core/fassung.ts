/**
 * Fassung des Programms (R-59): Fenster und Kern vergleichen sie, damit ein neues Fenster einen älteren Kern
 * erkennt. Der Bau (`build.mjs`) setzt sie aus der Version und einer Prüfsumme über die Quellen des Kerns,
 * dieselbe für Kern und Fenster. Aus dem Quelltext gestartet (Tests) heißt sie `quelltext`.
 * `COOP_DECK_FASSUNG` überschreibt sie, damit sich der Fall „anderer Kern“ nachstellen lässt.
 */
declare const __COOP_FASSUNG__: string | undefined

export const FASSUNG: string = process.env.COOP_DECK_FASSUNG || (typeof __COOP_FASSUNG__ === 'string' ? __COOP_FASSUNG__ : 'quelltext')
