/**
 * Heimat wechseln (R-72): die Regeln, ohne Datei und ohne Netz. Die Dateiarbeit steht in `wechsel-dateien.ts`, der
 * Ablauf mit Zustand in `wechsel.ts`, der Weg zum anderen Rechner in `fern/wechsel.ts`.
 *
 * Ein Wechsel trägt ein Projekt von seiner bisherigen Heimat (Quelle) auf einen anderen Rechner (Ziel): einmal ganz
 * kopiert, geprüft, dann erst umgetragen. Beide Rechner führen je einen Eintrag mit derselben Nummer. Ihr Abgleich
 * (`zusammenfuehren`) bringt beide auf denselben Stand; was ein Kern daraus tun muss (Nebenordner verwerfen, tauschen,
 * zurückfallen), sagt das Ergebnis, getan wird es in `wechsel.ts`.
 *
 * Reihenfolge, auf der alles Weitere beruht: Die Quelle gibt ab (`uebergeben`), bevor das Ziel annimmt (`fertig`).
 * Reißt dazwischen etwas, ist für eine Weile keiner Heimat, nie beide.
 */

/** Stand eines Wechsels an einem Rechner. */
export type WStand =
  /** Der Mensch hier hat zugestimmt (ausgelöst oder bestätigt). Quelle: gesperrt. Ziel: Nebenordner darf entstehen. */
  | 'zugestimmt'
  /** Nur Ziel: Kopie vollständig und geprüft im Nebenordner. */
  | 'kopiert'
  /** Nur Quelle: hat abgegeben (Heimat dort eingetragen), wartet, dass das Ziel annimmt. */
  | 'uebergeben'
  /** Ende: das Ziel ist Heimat. */
  | 'fertig'
  /** Ende: nichts hat sich geändert, ein Nebenordner ist verworfen. */
  | 'abgebrochen'
  /** Nur Quelle: der Mensch hier hat den Wechsel einseitig zurückgenommen; hier gilt wieder der alte Stand. */
  | 'zurueckgenommen'
  /** Nur Ziel: die Quelle hat zurückgenommen, nachdem hier schon angenommen war. Gesperrt, bis der Mensch es sichert. */
  | 'verwaist'

export const STAENDE: readonly WStand[] = ['zugestimmt', 'kopiert', 'uebergeben', 'fertig', 'abgebrochen', 'zurueckgenommen', 'verwaist']

export type Rolle = 'quelle' | 'ziel'

/** Was ein Kern im Abgleich über einen Wechsel mit dem anderen meldet. */
export interface WMeldung {
  nr: string
  projekt: string
  name: string
  /** Rechnerkennungen. */
  quelle: string
  ziel: string
  ausloeser: string
  stand: WStand
  /** Nach einer Rücknahme: die neue Festlegung der Heimat an der Quelle. */
  rueck?: { nr: string; seit: string }
  /** Hat der Mensch hier einem `zurueckgenommen` schon nachgegeben (verwaist gesichert)? */
  erledigt?: true
}

export const NR = /^[a-f0-9]{32}$/
const RECHNER = /^[a-f0-9]{16,64}$/
const KENNUNG = /^[a-z0-9][a-z0-9-]{3,63}$/i
const ZEIT = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/

/** Ein Name von dort zur Anzeige hier: ohne Steuerzeichen, kurz. Nie in eine Session (V10). */
export function anzeige(x: unknown, n = 120): string {
  return typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').trim().slice(0, n) : ''
}

/** Prüft eine Meldung von dort. Unbrauchbares fällt weg, statt zu raten. */
export function meldungGueltig(m: unknown): m is WMeldung {
  const x = m as WMeldung
  return !!x && typeof x === 'object' && NR.test(String(x.nr)) && KENNUNG.test(String(x.projekt)) && RECHNER.test(String(x.quelle)) && RECHNER.test(String(x.ziel))
    && x.quelle !== x.ziel && RECHNER.test(String(x.ausloeser)) && (x.ausloeser === x.quelle || x.ausloeser === x.ziel) && STAENDE.includes(x.stand)
    && (x.rueck === undefined || (!!x.rueck && NR.test(String(x.rueck.nr)) && ZEIT.test(String(x.rueck.seit))))
}

export const ENDE: ReadonlySet<WStand> = new Set(['fertig', 'abgebrochen'])

/** Läuft der Wechsel noch, aus Sicht dieses Rechners? Solange ja, gleicht R-63 die Heimat des Projekts nicht ab. */
export function aktiv(w: { stand: WStand; rolle: Rolle; dortErledigt?: boolean; erledigt?: boolean }): boolean {
  if (w.stand === 'zurueckgenommen') return !w.dortErledigt
  // Verwaist: gesperrt, bis der Mensch hier die Kopie gesichert hat.
  if (w.stand === 'verwaist') return !w.erledigt
  return !ENDE.has(w.stand)
}

/** Was der Kern nach einem Abgleich tun muss, weil der andere Rechner einen Stand meldet. */
export type Folge =
  | { tun: 'nichts' }
  /** Abbrechen: Ziel verwirft den Nebenordner, Quelle hebt die Sperre auf. */
  | { tun: 'abbrechen'; grund: 'dort' | 'unbekannt' }
  /** Quelle hatte schon abgegeben, das Ziel hat ausdrücklich nicht angenommen: die Heimat fällt hierher zurück. */
  | { tun: 'zurueckfallen' }
  /** Ziel: die Quelle hat abgegeben, die Kopie ist geprüft: jetzt tauschen und Heimat werden. */
  | { tun: 'annehmen' }
  /** Quelle: das Ziel hat angenommen. */
  | { tun: 'fertig' }
  /** Ziel: die Quelle hat zurückgenommen, nachdem hier angenommen war. */
  | { tun: 'verwaisen'; rueck: { nr: string; seit: string } }
  /** Quelle: das Ziel hat die Rücknahme erfahren. */
  | { tun: 'rueckErledigt' }
  /** Die beiden Stände passen nicht zum Ablauf (etwa ein zurückgespielter Zustand): zeigen, nichts verwerfen. */
  | { tun: 'widerspruch' }

/**
 * Was folgt für den Eintrag hier (`hier`, `rolle`), wenn der andere Rechner `dort` meldet (`undefined`: er kennt die
 * Nummer nicht)? `ausgeloestHier`: dieser Rechner hat den Wechsel ausgelöst; dann kennt der andere ihn erst nach seiner
 * Zustimmung, und ein fehlender Eintrag dort heißt „wartet auf den Menschen dort“, nicht „verloren“.
 *
 * Grundsätze: Vor der Abgabe der Quelle bricht jeder Zweifel ab (nichts ist geschehen). Nach der Abgabe wird nichts
 * still zurückgedreht, außer das Ziel sagt ausdrücklich, dass es nicht angenommen hat und nicht mehr annehmen wird.
 */
export function folge(hier: WStand, rolle: Rolle, dort: WMeldung | undefined, ausgeloestHier: boolean): Folge {
  const d = dort?.stand
  if (rolle === 'quelle') {
    switch (hier) {
      case 'zugestimmt':
        if (d === 'abgebrochen' || d === 'verwaist' || d === 'zurueckgenommen') return { tun: 'abbrechen', grund: 'dort' }
        if (d === undefined) return ausgeloestHier ? { tun: 'nichts' } : { tun: 'abbrechen', grund: 'unbekannt' }
        if (d === 'fertig') return { tun: 'widerspruch' }
        return { tun: 'nichts' }
      case 'uebergeben':
        if (d === 'fertig') return { tun: 'fertig' }
        if (d === 'abgebrochen') return { tun: 'zurueckfallen' }
        if (d === undefined || d === 'verwaist') return { tun: 'widerspruch' }
        return { tun: 'nichts' }
      case 'zurueckgenommen':
        // Das Ziel hat die Rücknahme erfahren, oder es hatte nie angenommen und nichts mehr offen.
        if (d === 'verwaist' || d === 'abgebrochen' || d === undefined || (d === 'fertig' && dort?.erledigt)) return { tun: 'rueckErledigt' }
        return { tun: 'nichts' }
      default:
        return { tun: 'nichts' }
    }
  }
  switch (hier) {
    case 'zugestimmt':
    case 'kopiert':
      if (d === 'abgebrochen' || d === 'zurueckgenommen') return { tun: 'abbrechen', grund: 'dort' }
      if (d === undefined) return ausgeloestHier ? { tun: 'nichts' } : { tun: 'abbrechen', grund: 'unbekannt' }
      if (d === 'uebergeben') return hier === 'kopiert' ? { tun: 'annehmen' } : { tun: 'widerspruch' }
      if (d === 'fertig') return { tun: 'widerspruch' }
      return { tun: 'nichts' }
    case 'fertig':
      if (d === 'zurueckgenommen' && dort?.rueck) return { tun: 'verwaisen', rueck: dort.rueck }
      if (d === 'abgebrochen' || d === 'zugestimmt') return { tun: 'widerspruch' }
      return { tun: 'nichts' }
    default:
      return { tun: 'nichts' }
  }
}

// --- Ausschlussliste ------------------------------------------------------------

/** Datei der Ausschlussliste im Projekt. Lesbar, eine Zeile je Muster; sie reist mit dem Projekt. */
export const AUSSCHLUSS_DATEI = 'heimat-ausschluss.txt'
export const AUSSCHLUSS_VORGABE = ['node_modules', '.venv*', 'dist', 'release']

export function ausschlussText(kopf: string): string {
  return `${kopf.split('\n').map((z) => `# ${z}`.trimEnd()).join('\n')}\n${AUSSCHLUSS_VORGABE.join('\n')}\n`
}

/** Liest die Muster einer Ausschlussliste. `#` leitet Bemerkungen ein, leere Zeilen zählen nicht. */
export function ausschlussMuster(text: string | null): string[] {
  if (text === null) return [...AUSSCHLUSS_VORGABE]
  return text.split(/\r?\n/).map((z) => z.trim()).filter((z) => z && !z.startsWith('#')).map((z) => z.replace(/^\/+|\/+$/g, '')).filter(Boolean).slice(0, 500)
}

function globRegex(muster: string): RegExp {
  const r = muster.split('').map((c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')
  return new RegExp(`^${r}$`, 'u')
}

/**
 * Prüfer für Pfade relativ zum Projekt (mit `/`). Ein Muster ohne `/` trifft jeden Ordner- oder Dateinamen dieses
 * Namens, gleich wie tief; eines mit `/` den Pfad vom Projekt aus. `*` und `?` gelten innerhalb eines Namens.
 * Unter `.coop/` gilt die Liste nicht: der Inhalt des Decks reist immer mit.
 */
export function ausschlussPruefer(muster: string[]): (rel: string) => boolean {
  const namen = muster.filter((m) => !m.includes('/')).map(globRegex)
  const pfade = muster.filter((m) => m.includes('/')).map((m) => m.split('/').map(globRegex))
  return (rel) => {
    const teile = rel.split('/')
    if (teile[0] === '.coop') return false
    if (teile.some((t) => namen.some((r) => r.test(t)))) return true
    return pfade.some((p) => p.length <= teile.length && p.every((r, i) => r.test(teile[i])))
  }
}

// --- Verzeichnis der Dateien ------------------------------------------------------

/** Ein Eintrag im Verzeichnis der Kopie. `p` relativ zum Projekt, mit `/`. */
export type MEintrag =
  | { art: 'ordner'; p: string; r?: number }
  | { art: 'datei'; p: string; g: number; h: string; m: number; x?: true; r?: number }
  | { art: 'link'; p: string; ziel: string }

export interface Manifest {
  nr: string
  /** Rechte des Projektordners an der Quelle (die unteren neun Bits). */
  wurzel?: number
  eintraege: MEintrag[]
  dateien: number
  bytes: number
  /** Was die Ausschlussliste traf (oberste Treffer) und was sich nicht kopieren ließ (Verweise nach außen, Sockets). */
  ausgeschlossen: string[]
  uebersprungen: string[]
}

/** Rechte aus einem Verzeichnis von dort: neun Bits, sonst nichts (kein setuid, kein sticky). */
export const rechteGueltig = (r: unknown): r is number | undefined => r === undefined || (Number.isInteger(r) && (r as number) >= 0 && (r as number) <= 0o777)

/**
 * Rechte, die das Ziel setzt: nie mehr als an der Quelle, nie Schreiben für Gruppe und andere, der Eigentümer kann
 * immer lesen und schreiben. Eine Datei mit Zugangsdaten, die an der Quelle nur ihrem Eigentümer gehört (0600), bleibt
 * so. Fehlt die Angabe, gilt das Engste.
 */
export function zielRechte(r: number | undefined, art: 'datei' | 'ordner', x = false): number {
  const eigen = art === 'ordner' ? 0o700 : 0o600
  if (r === undefined) return art === 'ordner' || x ? 0o700 : 0o600
  return (r & 0o755) | eigen
}

export const MAX_EINTRAEGE = 500000
export const MAX_PFAD = 1024

/** Ein relativer Pfad aus einem Verzeichnis von dort: nur nach unten, ohne `.`, `..`, leere Teile und Steuerzeichen. */
export function relGueltig(p: unknown): p is string {
  if (typeof p !== 'string' || !p || p.length > MAX_PFAD || p.startsWith('/') || p.includes('\\') || p.includes('\0')) return false
  if (/[\u0000-\u001f\u007f]/.test(p)) return false
  return p.split('/').every((t) => t !== '' && t !== '.' && t !== '..' && new TextEncoder().encode(t).length <= 255)
}

/** Schlüssel für den Vergleich von Namen auf Dateisystemen, die Groß- und Kleinschreibung oder Unicode-Formen gleichsetzen. */
export const namensSchluessel = (p: string): string => p.normalize('NFC').toLowerCase()

/**
 * Ein Verweis bleibt im Projekt, wenn sein Ziel relativ ist und ohne Umweg über `..` darunter bleibt. `..` lässt sich
 * mit anderen Verweisen zusammen nicht sicher beurteilen; nach dem Anlegen prüft `wechsel-dateien.ts` zusätzlich, wohin
 * er wirklich führt.
 */
export function linkZielGueltig(von: string, ziel: unknown): ziel is string {
  if (typeof ziel !== 'string' || !ziel || ziel.length > MAX_PFAD || ziel.startsWith('/') || ziel.includes('\0') || /[\u0000-\u001f]/.test(ziel)) return false
  const teile = [...von.split('/').slice(0, -1), ...ziel.split('/')]
  const stapel: string[] = []
  for (const t of teile) {
    if (t === '' || t === '.') continue
    if (t === '..') { if (!stapel.length) return false; stapel.pop() } else stapel.push(t)
  }
  return stapel.length > 0
}

/**
 * Prüft ein Verzeichnis, das vom anderen Rechner kommt. Liefert einen Fehlertext (Schlüssel) oder `null`. Geprüft wird
 * alles, was beim Schreiben hinausführen oder überschreiben könnte: Pfade, doppelte Namen (auch nur in Groß- und
 * Kleinschreibung verschieden), eine Datei unterhalb eines Verweises oder einer Datei, Größen und Prüfsummen.
 */
export function manifestPruefen(m: unknown, nr: string): string | null {
  const x = m as Manifest
  if (!x || typeof x !== 'object' || x.nr !== nr || !Array.isArray(x.eintraege) || x.eintraege.length > MAX_EINTRAEGE) return 'form'
  if (!rechteGueltig(x.wurzel)) return 'form'
  const gesehen = new Map<string, MEintrag['art']>()
  let dateien = 0
  let bytes = 0
  for (const e of x.eintraege) {
    if (!e || typeof e !== 'object' || !relGueltig(e.p)) return 'pfad'
    const k = namensSchluessel(e.p)
    if (gesehen.has(k)) return 'doppelt'
    if ((e.art === 'datei' || e.art === 'ordner') && !rechteGueltig(e.r)) return 'form'
    if (e.art === 'datei') {
      if (!Number.isSafeInteger(e.g) || e.g < 0 || !/^[a-f0-9]{64}$/.test(String(e.h)) || typeof e.m !== 'number' || !Number.isFinite(e.m)) return 'datei'
      dateien++
      bytes += e.g
    } else if (e.art === 'link') {
      if (!linkZielGueltig(e.p, e.ziel)) return 'link'
    } else if (e.art !== 'ordner') return 'form'
    gesehen.set(k, e.art)
  }
  // Oberhalb jedes Eintrags steht ein Ordner (oder nichts, dann legt das Ziel ihn an), nie eine Datei oder ein Verweis.
  for (const k of gesehen.keys()) {
    const teile = k.split('/')
    for (let i = 1; i < teile.length; i++) {
      const art = gesehen.get(teile.slice(0, i).join('/'))
      if (art && art !== 'ordner') return 'unterVerweis'
    }
  }
  if (dateien !== x.dateien || bytes !== x.bytes) return 'summe'
  return null
}

/** Wie groß ein Block der Kopie höchstens ist. Als base64 im Kanal rund ein Drittel mehr. */
export const BLOCK = 2 * 1024 * 1024
