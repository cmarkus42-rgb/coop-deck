/**
 * Nachrichten zwischen Oberfläche und Kern (R-58). Läuft auf beiden Seiten, deshalb ohne Node.
 *
 * Getragen wird JSON. Was der Fensterkanal vorher von selbst konnte, leistet hier die Umschrift:
 * Bytes (Ton, Bilder) reisen als Base64 mit Kennung und kommen als derselbe Typ an, und ein Feld
 * mit `undefined` bleibt ein Feld (`{ achtung: undefined }` löscht die Achtung einer Session; ohne
 * Feld geschähe nichts).
 */

/** Von der Oberfläche an den Kern: Aufruf mit Nummer bekommt eine Antwort, ohne Nummer nicht (Tasten, Größe, Ton). */
export interface Aufruf { nr?: number; ruf: string; args: unknown[] }
/** Antwort der Hülle auf eine Frage des Kerns nach einer Fensterfähigkeit (R-59). */
export interface Rueckantwort { antwortAuf: number; wert?: unknown; fehler?: string }
/**
 * Vom Kern an die Oberfläche: Antwort auf einen Aufruf, ein Ereignis, oder (nur an die Hülle des Fensters)
 * eine Frage nach einer Fensterfähigkeit wie Bild rendern oder Mitteilung zeigen.
 */
export type Meldung = { nr: number; wert?: unknown; fehler?: string } | { ereignis: string; args: unknown[] } | { frage: number; ruf: string; args: unknown[] }

/** Unterprotokoll des Kanals; das zweite, das der Client anbietet, trägt den Schlüssel (`s.<schlüssel>`). */
export const PROTOKOLL = 'coop-deck'
export const PFAD = '/kern'

const ARTEN = { u8: Uint8Array, f32: Float32Array } as const

function zuBase64(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

function ausBase64(s: string): Uint8Array {
  const roh = atob(s)
  const b = new Uint8Array(roh.length)
  for (let i = 0; i < roh.length; i++) b[i] = roh.charCodeAt(i)
  return b
}

function umschreiben(v: unknown): unknown {
  if (v === undefined) return { $u: 1 }
  if (v instanceof Float32Array) return { $b: zuBase64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), $a: 'f32' }
  // Auch ein Buffer aus Node: er ist ein Uint8Array, hätte aber sonst sein eigenes JSON.
  if (v instanceof Uint8Array) return { $b: zuBase64(v), $a: 'u8' }
  if (Array.isArray(v)) return v.map(umschreiben)
  if (v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) o[k] = umschreiben(x)
    return o
  }
  return v
}

function zurueck(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(zurueck)
  if (!v || typeof v !== 'object') return v
  const o = v as Record<string, unknown>
  if (o.$u === 1 && Object.keys(o).length === 1) return undefined
  if (typeof o.$b === 'string' && typeof o.$a === 'string' && o.$a in ARTEN && Object.keys(o).length === 2) {
    const b = ausBase64(o.$b)
    return o.$a === 'f32' ? new Float32Array(b.buffer, 0, b.byteLength >> 2) : b
  }
  const aus: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(o)) aus[k] = zurueck(x)
  return aus
}

export function kodieren(wert: unknown): string {
  return JSON.stringify(umschreiben(wert))
}

export function dekodieren<T = unknown>(text: string): T {
  return zurueck(JSON.parse(text)) as T
}
