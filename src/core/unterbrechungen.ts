/**
 * Protokoll der Unterbrechungen: wann eine Session den Menschen braucht und wann sie weiterarbeitet.
 *
 * Zweck ist eine spätere Auswertung: Welche Freigaben wiederholen sich (Kandidaten für eine Regel), wo endet ein Zug mit
 * einer Frage, die Wissen nachholt statt eine Entscheidung zu verlangen, und wie lange wartet die Session. Eine gewollte
 * Entscheidung (`coop frage`) steht eigens da, damit sie nicht als Lücke zählt.
 *
 * Laufzeitzustand (V2), eine JSON-Zeile je Ereignis. Kein Gesprächsinhalt: die Kennung des Gesprächs genügt, um im
 * Transkript der CLI nachzulesen. Der Befehl einer Freigabe steht gekürzt da; die Datei ist nur für ihren Besitzer lesbar.
 */
import fs from 'fs'
import path from 'path'
import { HOME, ensureDir } from './basis'

export type UnterbrechungArt = 'freigabe' | 'zugende' | 'weiter' | 'abbruch' | 'frage'

export interface Unterbrechung {
  zeit: string
  projekt: string
  sitzung: string
  cli?: string | null
  /** Kennung des Gesprächs in der CLI (bei Claude Code der Name des Transkripts). */
  gespraech?: string
  art: UnterbrechungArt
  /** Bei `freigabe`: das Werkzeug, für das die CLI fragt. */
  werkzeug?: string
  /** Bei `freigabe`: Befehl, Datei oder Adresse, gekürzt. */
  was?: string
  /** Bei `frage`: Kennung der Frage und ob die Session auf die Antwort wartet. */
  frage?: string
  wartend?: boolean
}

export const UNTERBRECHUNGEN = path.join(HOME, 'protokolle', 'unterbrechungen.jsonl')

/** Ab dieser Größe wird die Datei zu `….1.jsonl`; eine ältere zweite geht dabei verloren. */
const GRENZE = 5 * 1024 * 1024

/** Meldungen der CLI, die ins Protokoll gehören. `wartet` erinnert nur an eine Frage, `beginn` sagt nichts über Warten. */
export const ART_ZU_EREIGNIS: Record<string, UnterbrechungArt> = {
  freigabe: 'freigabe',
  ruhig: 'zugende',
  arbeitet: 'weiter',
  unterbrochen: 'abbruch',
}

export function protokollieren(e: Omit<Unterbrechung, 'zeit'>, datei = UNTERBRECHUNGEN): void {
  try {
    ensureDir(path.dirname(datei))
    try {
      if (fs.statSync(datei).size > GRENZE) fs.renameSync(datei, datei.replace(/\.jsonl$/, '.1.jsonl'))
    } catch { /* noch keine Datei */ }
    const zeile: Unterbrechung = { zeit: new Date().toISOString(), ...e }
    for (const k of Object.keys(zeile) as (keyof Unterbrechung)[]) if (zeile[k] === undefined) delete zeile[k]
    fs.appendFileSync(datei, JSON.stringify(zeile) + '\n', { mode: 0o600 })
  } catch { /* Ein Protokoll darf die Arbeit nie aufhalten. */ }
}

/** Das Wesentliche einer Werkzeugeingabe in einer Zeile: Befehl, Datei, Adresse oder Muster. */
export function werkzeugKurz(eingabe: unknown, max = 160): string | undefined {
  if (!eingabe || typeof eingabe !== 'object') return undefined
  const e = eingabe as Record<string, unknown>
  const roh = ['command', 'file_path', 'path', 'url', 'pattern', 'query', 'description'].map((k) => e[k]).find((v) => typeof v === 'string' && v.trim())
  if (typeof roh !== 'string') return undefined
  const eine = (typeof e.command === 'string' && e.command.trim() ? befehlKurz(roh) : typeof e.url === 'string' && roh === e.url ? hostVon(roh) ?? '' : roh).replace(/\s+/g, ' ').trim()
  if (!eine) return undefined
  return eine.length > max ? eine.slice(0, max - 1) + '…' : eine
}

const hostVon = (u: string): string | undefined => { try { return new URL(u).host || undefined } catch { return undefined } }

/**
 * Von einem Befehl bleibt, was eine Regel der CLI braucht, und nichts, worin Zugangsdaten stehen könnten: je Teilbefehl
 * (getrennt an &&, ||, ;, |) das Programm und ein Unterbefehl, dazu die Hosts der Adressen. Keine Argumente, keine
 * Zuweisungen, keine Schalter, keine Pfade außer dem Namen des Programms.
 */
export function befehlKurz(befehl: string): string {
  const teile = befehl.split(/&&|\|\||[;|]/).map((t) => t.trim()).filter(Boolean)
  const aus: string[] = []
  for (const t of teile) {
    const w = t.split(/\s+/).filter((x) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(x))
    if (!w.length) continue
    const prog = (w[0].replace(/^["']|["']$/g, '').split('/').pop() ?? '').replace(/[^\w.+-]/g, '')
    if (!prog) continue
    const sub = w[1] && /^[a-z][a-z:-]*$/.test(w[1]) && w[1].length <= 20 ? ` ${w[1]}` : ''
    aus.push(prog + sub)
  }
  const hosts = [...new Set((befehl.match(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi) ?? []).map(hostVon).filter((h): h is string => !!h))]
  return aus.join(' && ') + (hosts.length ? ` → ${hosts.join(', ')}` : '')
}

export function lesen(datei = UNTERBRECHUNGEN): Unterbrechung[] {
  const aus: Unterbrechung[] = []
  for (const d of [datei.replace(/\.jsonl$/, '.1.jsonl'), datei]) {
    let text = ''
    try { text = fs.readFileSync(d, 'utf8') } catch { continue }
    for (const z of text.split('\n')) {
      if (!z.trim()) continue
      try { aus.push(JSON.parse(z)) } catch { /* halbe Zeile nach Absturz */ }
    }
  }
  return aus
}
