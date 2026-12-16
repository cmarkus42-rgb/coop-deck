/**
 * Diktat in Felder eines Artefakts (R-94). Artefakte und Web-Reiter laufen in einem eigenen `<webview>`; das Deck sieht
 * dort nur das Element, nicht das Feld darin. Der Vorspann der Ansicht (`src/shell/ansicht-preload.ts`) meldet deshalb,
 * ob gerade ein beschreibbares Feld den Fokus hat, und schreibt erkannten Text selbst hinein.
 *
 * Grenze (V10): Von der Ansicht zum Deck gehen nur ein Wahrheitswert („Feld da“), ein Tastenbefehl aus einer festen
 * Liste und das Ergebnis des Schreibens, nie Inhalt oder Selektor. Die Seite selbst erreicht diese Kanäle nicht: sie
 * hat kein `ipcRenderer`, und nur echte Eingaben des Menschen (`isTrusted`) zählen.
 *
 * Hier steht, was sich ohne DOM prüfen lässt; Vorspann und Oberfläche benutzen es beide.
 */

/** Was das Deck einer Ansicht zum Schreiben schickt (Kanal `coop-diktat`). */
export type AnsichtSchrift =
  | { art: 'text'; text: string }
  | { art: 'zeile' }
  | { art: 'leeren' }

/** Eingabearten, in die diktiert wird. Kennwort, Zahl, Datum und Ähnliches bleiben aus. */
const TEXTARTEN = new Set(['text', 'search', 'email', 'url', 'tel'])

/** Beschreibung eines Elements, so weit sie für die Entscheidung nötig ist. */
export interface FeldArt {
  tag: string
  type?: string
  readOnly?: boolean
  disabled?: boolean
  editierbar?: boolean
}

/** Welche Art Feld es ist: einzeilig, mehrzeilig oder keines, in das diktiert wird. */
export function feldArt(f: FeldArt): 'zeile' | 'mehrzeilig' | null {
  const tag = f.tag.toLowerCase()
  if (tag === 'textarea') return f.readOnly || f.disabled ? null : 'mehrzeilig'
  if (tag === 'input') return TEXTARTEN.has((f.type || 'text').toLowerCase()) && !f.readOnly && !f.disabled ? 'zeile' : null
  return f.editierbar ? 'mehrzeilig' : null
}

/** So lange nach einem Klick oder Tab gilt ein Fokus als vom Menschen gesetzt. */
export const GESTE_MS = 1000

/**
 * Die letzte echte Geste in der Seite (`isTrusted`): wann, ob es Tab war, und ob ein Klick auf dem Feld selbst lag
 * (das Feld oder ein Element darin im `composedPath`, oder eine Beschriftung, deren Feld es ist). `abgefangen`: die
 * Seite hat die Wirkung der Taste verhindert (`defaultPrevented`) und den Fokus also selbst gesetzt.
 */
export interface Geste { zeit: number; tab: boolean; aufFeld: boolean; abgefangen?: boolean }

/** Mindestmaß eines Feldes in Pixeln, damit es als sichtbar gilt. */
export const FELD_MIN_PX = 4

/** Geringste Deckkraft (Produkt über alle Vorfahren), mit der ein Feld als sichtbar gilt. */
export const FELD_MIN_DECKKRAFT = 0.5

/**
 * Ist ein Feld zu sehen? Nicht winzig, mindestens teilweise in der Ansicht, nicht ausgeblendet (`checkVisibility`),
 * mindestens halb deckend über alle Vorfahren, und an der Mitte seines sichtbaren Teils trifft ein Klick das Feld
 * selbst (`elementFromPoint`): nicht verdeckt und nicht weggeschnitten (clip-path, overflow).
 */
export function feldSichtbar(o: { breite: number; hoehe: number; links: number; oben: number; rechts: number; unten: number; fensterBreite: number; fensterHoehe: number; sichtbar: boolean; deckkraft: number; getroffen: boolean }): boolean {
  if (!o.sichtbar || !o.getroffen || !(o.deckkraft >= FELD_MIN_DECKKRAFT) || o.breite < FELD_MIN_PX || o.hoehe < FELD_MIN_PX) return false
  return o.rechts > 0 && o.unten > 0 && o.links < o.fensterBreite && o.oben < o.fensterHoehe
}

/**
 * Gilt das Feld mit Fokus als Ziel (R-94, R-96)? Nur wenn der Mensch es gewählt hat: ein Klick darauf oder auf seine
 * Beschriftung, oder Tab, dessen Wirkung die Seite nicht abgefangen hat, kurz bevor es den Fokus bekam; und es ist zu
 * sehen. `blieb`: es ist das gewählte Feld und hat den Fokus in der
 * Seite seitdem nicht verloren (ein Fensterwechsel zählt nicht). Ein Klick anderswo genügt nicht: sonst könnte eine
 * Seite danach den Fokus selbst in ein eigenes, auch unsichtbares Feld setzen und Diktat bekommen, das der Session galt.
 */
export function feldVomMenschen(o: { jetzt: number; geste: Geste | null; blieb: boolean; sichtbar: boolean }): boolean {
  if (o.blieb) return true
  const g = o.geste
  // Ein unsichtbares Feld wählt niemand, auch nicht über eine Beschriftung oder Tab.
  if (!o.sichtbar || !g || o.jetzt - g.zeit >= GESTE_MS) return false
  return g.aufFeld || (g.tab && !g.abgefangen)
}

/** Vor ein Diktat kommt ein Leerzeichen, wenn davor schon Text ohne Zwischenraum steht. */
export function mitLeer(vor: string, text: string): string {
  return vor && !/\s$/.test(vor) && !/^\s/.test(text) ? ' ' + text : text
}

/** Tastenbefehle, die eine Ansicht an das Deck weiterreicht (⇧⌘D, ⇧⌘H; auf Linux und Windows mit Strg). */
export type AnsichtTaste = 'diktat' | 'zuhoeren'

export function ansichtTaste(e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; isTrusted: boolean }, mac: boolean): AnsichtTaste | null {
  if (!e.isTrusted || !e.shiftKey || e.altKey) return null
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return null
  const k = e.key.toLowerCase()
  return k === 'd' ? 'diktat' : k === 'h' ? 'zuhoeren' : null
}

/**
 * Was die Oberfläche von einer Ansicht annimmt. Alles andere fällt weg: so bleibt die Grenze an einer Stelle, auch wenn
 * eine Seite den Vorspann je überlisten sollte.
 */
export function ansichtMeldung(kanal: string, daten: unknown):
  | { art: 'feld'; an: boolean }
  | { art: 'taste'; taste: AnsichtTaste }
  | { art: 'ergebnis'; ok: boolean }
  | null {
  if (kanal === 'coop-feld') return { art: 'feld', an: daten === true }
  if (kanal === 'coop-taste') return daten === 'diktat' || daten === 'zuhoeren' ? { art: 'taste', taste: daten } : null
  if (kanal === 'coop-diktat-ergebnis') return { art: 'ergebnis', ok: daten === true }
  return null
}
