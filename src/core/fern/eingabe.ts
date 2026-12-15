/**
 * Was der Mensch über einen anderen Rechner eingibt (R-61): SSH-Ziel, Name, Orte auf der Gegenseite. Alles hier
 * ist Nutzereingabe und landet entweder als eigenes Argument von `ssh` (das Ziel) oder in einfachen
 * Anführungszeichen im festen Skript der Gegenseite (Orte, Socket). Deshalb wird streng geprüft, statt zu maskieren:
 *
 * - Ein Ziel, das mit `-` beginnt, läse `ssh` als Schalter (`-oProxyCommand=…` führt einen Befehl aus). Das Deck setzt
 *   zusätzlich `--` davor; geprüft wird trotzdem, damit nichts dergleichen in der Liste steht.
 * - Leer- und Steuerzeichen haben in einem Ziel nichts zu suchen; erlaubt sind die Zeichen von Nutzer, Rechner,
 *   Alias, IPv6 in Klammern, Port und `ssh://`.
 * - Orte dürfen alles außer `'` und Steuerzeichen enthalten: in `'…'` hat in sh dann kein Zeichen eine Bedeutung.
 */

export const ZIEL_MUSTER = /^[A-Za-z0-9_\[][A-Za-z0-9._@%:\[\]\/+-]{0,254}$/
export const NAME_MUSTER = /^[a-z0-9][a-z0-9_-]{0,31}$/
export const SOCKET_MUSTER = /^[A-Za-z0-9_-]{1,64}$/
/** Kennung eines Rechners (R-60): Hex, 16 bis 64 Zeichen. */
export const KENNUNG_MUSTER = /^[a-f0-9]{16,64}$/
/** Fassung des Programms: `0.0.4+1a2b3c4d5e`, aus dem Quelltext `quelltext`. */
export const FASSUNG_MUSTER = /^(?:[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.]+)?\+[0-9a-f]{6,64}|quelltext)$/

export type Pruefung = { ok: true; wert: string } | { ok: false; grund: 'leer' | 'schalter' | 'zeichen' | 'lang' | 'ort' }

export function zielPruefen(roh: unknown): Pruefung {
  const z = typeof roh === 'string' ? roh : ''
  if (!z) return { ok: false, grund: 'leer' }
  if (z.startsWith('-')) return { ok: false, grund: 'schalter' }
  if (z.length > 255) return { ok: false, grund: 'lang' }
  if (!ZIEL_MUSTER.test(z)) return { ok: false, grund: 'zeichen' }
  return { ok: true, wert: z }
}

/** Ort auf der Gegenseite: absolut oder unter `~/`. Leer heißt: Vorgabe der Gegenseite. */
export function ortPruefen(roh: unknown): Pruefung | { ok: true; wert: '' } {
  const o = typeof roh === 'string' ? roh.trim() : ''
  if (!o) return { ok: true, wert: '' }
  if (o.length > 512) return { ok: false, grund: 'lang' }
  // eslint-disable-next-line no-control-regex
  if (/['\x00-\x1f\x7f]/.test(o)) return { ok: false, grund: 'zeichen' }
  if (!o.startsWith('/') && !o.startsWith('~/')) return { ok: false, grund: 'ort' }
  return { ok: true, wert: o.replace(/\/+$/, '') || '/' }
}

export function socketPruefen(roh: unknown): Pruefung | { ok: true; wert: '' } {
  const s = typeof roh === 'string' ? roh.trim() : ''
  if (!s) return { ok: true, wert: '' }
  return SOCKET_MUSTER.test(s) ? { ok: true, wert: s } : { ok: false, grund: 'zeichen' }
}

/** Kurzer Name aus dem Ziel, für Befehle: `nutzer@werkbank.example.ts.net:22` wird `werkbank`. */
export function nameAusZiel(ziel: string): string {
  let h = ziel.replace(/^ssh:\/\//, '').replace(/\/.*$/, '')
  h = h.slice(h.lastIndexOf('@') + 1)
  if (h.startsWith('[')) h = h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined)
  else h = h.replace(/:\d+$/, '')
  const erstes = /^\d+(\.\d+){3}$/.test(h) || h.includes(':') ? h : h.split('.')[0]
  const n = erstes.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|-+$/g, '').slice(0, 32)
  return NAME_MUSTER.test(n) ? n : 'rechner'
}

/** Einfache Anführungszeichen für sh; nur für Werte, die `ortPruefen` oder ein festes Muster bestanden haben. */
export function shWort(wert: string): string {
  // eslint-disable-next-line no-control-regex
  if (/['\x00-\x1f\x7f]/.test(wert)) throw new Error('shWort: unzulässiges Zeichen')
  return `'${wert}'`
}
