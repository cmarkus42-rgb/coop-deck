/**
 * Herkunft der laufenden App (R-99): aus welchem Commit sie gebaut ist und ob der Arbeitsbaum dabei sauber war.
 * `build.mjs` schreibt sie nach `dist/herkunft.json`; die Datei geht mit `dist/**` in die App. Der Kern liest sie einmal
 * und nennt sie in `coop kern status`, den Einstellungen und, für andere Rechner, in `aktualisierungStand`.
 *
 * Aus dem Quelltext gestartet (Tests, `npm start` ohne Bau) gibt es keine Datei: dann ist der Commit unbekannt.
 * `COOP_DECK_HERKUNFT` überschreibt sie (Tests): ein Commit, mit `+unsauber` dahinter für einen unsauberen Baum.
 */
import path from 'path'
import { APP_ROOT, readJson } from './basis'

export interface Herkunft {
  /** Voller Commit (40 Zeichen), oder `null`: unbekannt. */
  commit: string | null
  /** Arbeitsbaum beim Bau ohne Änderungen in dem, was in die App geht. */
  sauber: boolean
}

export const COMMIT = /^[0-9a-f]{40}$/

/** Liest eine Herkunft aus einer Datei oder von einem anderen Rechner; was nicht passt, ist unbekannt. */
export function herkunftAus(roh: unknown): Herkunft {
  const o = roh && typeof roh === 'object' ? roh as Record<string, unknown> : {}
  const commit = typeof o.commit === 'string' && COMMIT.test(o.commit) ? o.commit : null
  return { commit, sauber: !!commit && o.sauber === true }
}

/** Herkunft aus der Umgebungsvariable der Tests: `<commit>` oder `<commit>+unsauber`. */
export function herkunftAusText(text: string): Herkunft {
  const [commit, zusatz] = text.trim().split('+')
  return herkunftAus({ commit, sauber: zusatz !== 'unsauber' })
}

/** Datei der Herkunft in einem Programmordner (`…/Contents/Resources/app` oder der Projektordner). */
export const herkunftDatei = (wurzel: string): string => path.join(wurzel, 'dist', 'herkunft.json')

let eigene: Herkunft | null = null

/** Herkunft dieses Programms. Einmal gelesen; ändert sich nur mit einem neuen Programm. */
export function eigeneHerkunft(): Herkunft {
  if (eigene) return eigene
  const env = process.env.COOP_DECK_HERKUNFT
  eigene = env ? herkunftAusText(env) : herkunftAus(readJson<unknown>(herkunftDatei(APP_ROOT), null))
  return eigene
}

/** Kurzform zum Anzeigen: zwölf Zeichen. */
export const kurzCommit = (c: string | null | undefined): string => (c ? c.slice(0, 12) : '—')
