/**
 * Werkzeugprojekte und ihre Arbeiten (R-74, V14): die Regeln, ohne Datei und ohne Netz. Kern und Oberfläche benutzen
 * sie gleichermaßen; darum kommt hier weder Node noch Electron vor. Das Suchen der Ordner steht in `projekte.ts`, was
 * daraus für Sessions, Schreiben und Dienste folgt, in `deck.ts` (`nutzSperre`).
 *
 * - Ein Werkzeug trägt in `.coop/project.json` `"art": "werkzeug"` und unter `"arbeiten"` ein Muster oder eine Liste
 *   von Mustern relativ zu seinem Ordner, etwa `"projekte/*"` oder `["projects/*", "welten"]`. Jeder passende
 *   Unterordner ist eine Arbeit: ein Projekt mit eigener Kennung in seinem eigenen `.coop/`, mit höchstens einer Heimat
 *   wie jedes Projekt (festlegen und wechseln mit Zustimmung an beiden Rechnern).
 * - Das Werkzeug selbst hat keine Heimat zum Benutzen: es lässt sich auf jedem Rechner öffnen, seine Dienste starten
 *   dort. Eine Heimat, die für das Werkzeug festgelegt ist, gilt nur für seine Weiterentwicklung: nur dort laufen
 *   Sessions im Werkzeugordner, und nur ihr Kern schreibt sein `.coop/`.
 * - Ein Projekt ohne `art` ist ein gewöhnliches Projekt, wie vor R-74.
 *
 * Muster: Teile mit `/` getrennt, jeder Teil ein Ordnername oder ein Name mit `*` (beliebige Zeichen außer `/`).
 * Nicht erlaubt: absolute Pfade, `..`, `.` und Teile, die mit einem Punkt beginnen (so wird `.coop/` nie eine Arbeit).
 */

export const MAX_MUSTER = 8
export const MAX_TIEFE = 4
/** Höchstens so viele Arbeiten je Werkzeug: ein zu weites Muster füllt die Leiste nicht mit Tausenden Ordnern. */
export const MAX_ARBEITEN = 300

const TEIL = /^[^/\\\0]{1,120}$/

/** Gilt die Angabe aus `.coop/project.json` als Werkzeug? Nur genau `"werkzeug"`. */
export function istWerkzeug(d: unknown): boolean {
  return !!d && typeof d === 'object' && (d as { art?: unknown }).art === 'werkzeug'
}

/** Gültige Muster aus `arbeiten` (Text oder Liste); Ungültiges fällt still weg. */
export function musterAus(roh: unknown): string[] {
  const liste = typeof roh === 'string' ? [roh] : Array.isArray(roh) ? roh : []
  const aus: string[] = []
  for (const x of liste) {
    if (typeof x !== 'string') continue
    const m = x.trim().replace(/\/+$/, '')
    const teile = m.split('/')
    if (!m || m.startsWith('/') || teile.length > MAX_TIEFE) continue
    if (teile.some((t) => !TEIL.test(t) || t.startsWith('.'))) continue
    if (!aus.includes(m)) aus.push(m)
    if (aus.length >= MAX_MUSTER) break
  }
  return aus
}

const regex = new Map<string, RegExp>()
/** Ein Teil eines Musters als regulärer Ausdruck: `*` steht für beliebige Zeichen, sonst gilt der Name wörtlich. */
export function teilPasst(teil: string, name: string): boolean {
  if (!teil.includes('*')) return teil === name
  let r = regex.get(teil)
  if (!r) {
    r = new RegExp(`^${teil.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`)
    regex.set(teil, r)
  }
  return r.test(name)
}

/** Passt der Pfad (relativ zum Werkzeug, mit `/`) zu einem der Muster? Teil für Teil, gleich viele Teile. */
export function passt(muster: string[], rel: string): boolean {
  if (!rel || rel.startsWith('/') || rel.split('/').some((t) => !t || t === '..' || t === '.' || t.startsWith('.'))) return false
  const r = rel.split('/')
  return muster.some((m) => {
    const t = m.split('/')
    return t.length === r.length && t.every((x, i) => teilPasst(x, r[i]))
  })
}

// --- Leiste der Oberfläche ----------------------------------------------------

/** Was die Leiste über ein Projekt wissen muss, um Arbeiten unter ihr Werkzeug zu stellen. */
export interface WerkzeugZeile {
  id: string
  rechner?: string
  kennung?: string
  art?: 'werkzeug'
  /** Bei einer Arbeit: ihr Werkzeug. `id` ist die Kennung im Register des Rechners, auf dem die Arbeit liegt. */
  werkzeug?: { id: string; kennung?: string; name?: string; unter?: string }
}

/** Schlüssel einer Zeile der Leiste: Rechner (leer: dieser) und Kennung. */
export const zeilenSchluessel = (p: { id: string; rechner?: string }) => `${p.rechner ?? ''}|${p.id}`

/**
 * Ordnet Arbeiten ihrem Werkzeug zu, unter den Zeilen, die die Leiste zeigt (nach `leisteOrdnen`). Eine Arbeit gehört
 * zur Zeile ihres Werkzeugs: bevorzugt zu dem Werkzeug hier mit derselben Kennung (auch, wenn die Arbeit auf einem
 * anderen Rechner beheimatet ist), sonst zu dem auf ihrem eigenen Rechner. Ohne Zeile ihres Werkzeugs bleibt sie, wo
 * sie ist. Liefert je Werkzeugzeile die Arbeiten und die Schlüssel aller zugeordneten Arbeiten.
 */
export function arbeitenZuordnen<P extends WerkzeugZeile>(zeilen: P[]): { unter: Map<string, P[]>; zugeordnet: Set<string> } {
  const werkzeuge = zeilen.filter((z) => z.art === 'werkzeug')
  const unter = new Map<string, P[]>()
  const zugeordnet = new Set<string>()
  for (const a of zeilen) {
    const w = a.werkzeug
    if (!w || a.art === 'werkzeug') continue
    const k = w.kennung
    const ziel = (k ? werkzeuge.find((x) => !x.rechner && x.kennung === k) : undefined)
      ?? (k ? werkzeuge.find((x) => x.rechner === a.rechner && x.kennung === k) : undefined)
      ?? werkzeuge.find((x) => x.rechner === a.rechner && x.id === w.id)
      ?? (k ? werkzeuge.find((x) => x.kennung === k) : undefined)
    if (!ziel) continue
    const s = zeilenSchluessel(ziel)
    unter.set(s, [...(unter.get(s) ?? []), a])
    zugeordnet.add(zeilenSchluessel(a))
  }
  return { unter, zugeordnet }
}
