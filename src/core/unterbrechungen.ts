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
  const text = (k: string) => (typeof e[k] === 'string' && (e[k] as string).trim() ? (e[k] as string) : undefined)
  // Freitext (Suchmuster, Beschreibung, Abfrage) kommt nicht ins Protokoll; Adressen nur als Host.
  const befehl = text('command')
  const pfad = text('file_path') ?? text('path')
  const adresse = text('url')
  const eine = befehl ? befehlKurz(befehl) : pfad ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(pfad) ? hostVon(pfad) ?? '' : pfad) : adresse ? hostVon(adresse) ?? '' : ''
  if (!eine.trim()) return undefined
  const kurz = eine.replace(/\s+/g, ' ').trim()
  return kurz.length > max ? kurz.slice(0, max - 1) + '…' : kurz
}

const hostVon = (u: string): string | undefined => { try { return new URL(u).host.replace(/^.*@/, '') || undefined } catch { return undefined } }

/** Programme, deren Namen ins Protokoll dürfen; bei den ersten auch ein Unterbefehl aus Kleinbuchstaben. */
const MIT_UNTERBEFEHL = new Set(['git', 'npm', 'npx', 'pnpm', 'yarn', 'gh', 'docker', 'coop', 'cargo', 'uv', 'pip', 'pip3', 'brew', 'kubectl', 'tmux', 'systemctl', 'launchctl', 'go', 'make', 'swift', 'xcodebuild', 'codex', 'claude', 'opencode', 'pi', 'node', 'python', 'python3', 'bun', 'deno'])
const PROGRAMME = new Set([...MIT_UNTERBEFEHL, 'cd', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'sed', 'awk', 'echo', 'printf', 'mkdir', 'rm', 'mv', 'cp', 'ln', 'touch', 'chmod', 'wc', 'sort', 'uniq', 'diff', 'curl', 'wget', 'ssh', 'scp', 'rsync', 'tar', 'zip', 'unzip', 'kill', 'pkill', 'ps', 'lsof', 'open', 'sleep', 'tsc', 'tsx', 'jq', 'xargs', 'test', 'for', 'while', 'if', 'export', 'source', 'sudo', 'du', 'df', 'which', 'env', 'pwd', 'date', 'osascript', 'ffmpeg', 'magick', 'sqlite3', 'psql', 'mysql'])

/**
 * Von einem Befehl bleibt, was eine Regel der CLI braucht, und nichts, worin Zugangsdaten stehen könnten: je Teilbefehl
 * (getrennt an &&, ||, ;, |) nur der Name eines bekannten Programms, bei einigen ein Unterbefehl, sonst „…“; dazu die
 * Hosts der Adressen. Steht ein Anführungszeichen im Befehl, zählt nur der erste Teil davor.
 */
export function befehlKurz(befehl: string): string {
  const vorZitat = befehl.split(/["'`$\\]/)[0]
  const teile = vorZitat.split(/&&|\|\||[;|]/).map((t) => t.trim()).filter(Boolean)
  const aus: string[] = []
  for (const t of teile) {
    const w = t.split(/\s+/).filter((x) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(x))
    if (!w.length) continue
    const prog = w[0].split('/').pop() ?? ''
    if (!PROGRAMME.has(prog)) { aus.push('…'); continue }
    const sub = MIT_UNTERBEFEHL.has(prog) && w[1] && /^[a-z][a-z:-]*$/.test(w[1]) && w[1].length <= 20 ? ` ${w[1]}` : ''
    aus.push(prog + sub)
  }
  if (befehl.length > vorZitat.length) aus.push('…')
  const hosts = [...new Set((befehl.match(/\bhttps?:\/\/[^\s'"/?#]+/gi) ?? []).map(hostVon).filter((h): h is string => !!h && /^[a-z0-9.:[\]-]+$/i.test(h)))]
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
