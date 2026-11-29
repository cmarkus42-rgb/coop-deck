/**
 * Konnektor für Artefakte, die ein eigener Dienst ausliefert (Typ `web`).
 *
 * Die Seite bekommt in der Ansicht `window.coopDeck` (src/shell/ansicht-preload.ts). Was sie ruft,
 * prüft die Oberfläche hier: nur ein angemeldetes Artefakt (`konnektor` in `artefakt.json`) und nur
 * von der Herkunft seiner `url`. Die Seite gilt als fremd (V10): Eine Rückmeldung von ihr füllt nur
 * die Rückmeldung des Decks vor, abgeschickt wird sie vom Menschen.
 *
 * Reine Funktionen, ohne Electron: die Oberfläche bindet sie ein, die Tests prüfen sie.
 */

export const KONNEKTOR_VERSION = 1

export interface KonnektorAngabe { version: number; refs?: string }

/** Grenzen für das, was eine Seite schicken darf. Ein Bezug bleibt undurchsichtig, nur zu lang darf er nicht sein. */
export const GRENZEN = { ref: 4000, label: 200, text: 4000, refs: 20, hinweis: 300, bild: 12 * 1024 * 1024 }

export type Aufruf =
  | { aufruf: 'bereit' }
  | { aufruf: 'bezug'; ref: string; label?: string }
  | { aufruf: 'verknuepfen' }
  | { aufruf: 'rueckmeldung'; text: string; refs: { ref: string; label?: string }[]; bild?: string }
  | { aufruf: 'hinweis'; text: string }

function herkunft(adresse: string | undefined): string | null {
  if (!adresse) return null
  try {
    const u = new URL(adresse)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.origin
  } catch { return null }
}

/** Darf die Seite unter `aktuell` als dieses Artefakt sprechen? */
export function angemeldet(a: { typ: string; url?: string; konnektor?: KonnektorAngabe } | null | undefined, aktuell: string): boolean {
  if (!a || a.typ !== 'web' || !a.konnektor || a.konnektor.version !== KONNEKTOR_VERSION) return false
  const soll = herkunft(a.url)
  return !!soll && soll === herkunft(aktuell)
}

const text = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max) : null)
const ref = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= GRENZEN.ref && !/[\u0000-\u001f\u007f]/.test(v) ? v : null)

/** Ein Aufruf aus der Seite, geprüft und zurechtgestutzt; `null`, wenn er nicht taugt. */
export function aufrufPruefen(name: unknown, daten: unknown): Aufruf | null {
  const d = (daten && typeof daten === 'object' ? daten : {}) as Record<string, unknown>
  switch (name) {
    case 'bereit': return { aufruf: 'bereit' }
    case 'verknuepfen': return { aufruf: 'verknuepfen' }
    case 'bezug': {
      const r = ref(d.ref)
      if (!r) return null
      return { aufruf: 'bezug', ref: r, label: text(d.label, GRENZEN.label) || undefined }
    }
    case 'hinweis': {
      const t = text(d.text, GRENZEN.hinweis)?.trim()
      return t ? { aufruf: 'hinweis', text: t } : null
    }
    case 'rueckmeldung': {
      const refs: { ref: string; label?: string }[] = []
      for (const e of Array.isArray(d.refs) ? d.refs.slice(0, GRENZEN.refs) : []) {
        const o = (typeof e === 'string' ? { ref: e } : e) as Record<string, unknown> | null
        const r = ref(o?.ref)
        if (r) refs.push({ ref: r, label: text(o?.label, GRENZEN.label) || undefined })
      }
      const t = text(d.text, GRENZEN.text) ?? ''
      const bild = typeof d.bild === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.bild) && d.bild.length <= GRENZEN.bild ? d.bild : undefined
      if (!t.trim() && !refs.length && !bild) return null
      return { aufruf: 'rueckmeldung', text: t, refs, bild }
    }
    default: return null
  }
}

/** Die PNG-Bytes einer geprüften Data-URL. */
export function bildAusDataUrl(url: string | undefined): Buffer | undefined {
  const m = url ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(url) : null
  if (!m) return undefined
  const b = Buffer.from(m[1], 'base64')
  // PNG beginnt mit 89 50 4E 47.
  return b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? b : undefined
}

/** Verknüpfung einer Session mit dem Stand eines Artefakts („Link to session“). */
export interface Verknuepfung { artefakt: string; adresse: string; ref?: string; label?: string; zeit: number }

/** Was beim Zurückkommen der Session geschieht: Bezug anspringen, sonst die gemerkte Adresse laden. */
export function ruecksprung(v: Verknuepfung, istAngemeldet: boolean): { ref: string } | { adresse: string } {
  return v.ref && istAngemeldet ? { ref: v.ref } : { adresse: v.adresse }
}
