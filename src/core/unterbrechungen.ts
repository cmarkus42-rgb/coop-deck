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
  const eine = geschwaerzt(roh.replace(/\s+/g, ' ').trim())
  return eine.length > max ? eine.slice(0, max - 1) + '…' : eine
}

/**
 * Was im Protokoll nichts zu suchen hat: Zugangsdaten in Befehlen. Geschwärzt werden Kopfzeilen mit Anmeldung,
 * Zuweisungen an Namen mit KEY, TOKEN, SECRET, PASS oder AUTH, Schalter für Passwort und Token, Benutzer und Passwort
 * in Adressen und die Abfrage einer Adresse. Für die Auswertung genügen Werkzeug, Programm und Ziel.
 */
export function geschwaerzt(text: string): string {
  return text
    .replace(/\b(authorization|x-api-key|cookie)\s*:\s*[^'"]+/gi, '$1: ▒')
    .replace(/\b([A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASS(?:WORD)?|AUTH)[A-Za-z0-9_]*)=("[^"]*"|'[^']*'|\S+)/gi, '$1=▒')
    .replace(/(--?(?:password|passwd|pass|token|api-key|apikey|secret|auth)(?:=|\s+))("[^"]*"|'[^']*'|\S+)/gi, '$1▒')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, '$1▒@')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s?#'"]+)\?[^\s#'"]*/gi, '$1?▒')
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
