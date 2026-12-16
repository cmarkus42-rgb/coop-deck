/**
 * Wie die laufende App signiert ist (R-95). Ad hoc signiert hält macOS jeden Neubau für ein neues Programm und
 * vergisst, was der App erlaubt war: Lokales Netzwerk, Mikrofon, Mitteilungen. Ohne „Lokales Netzwerk“ erreicht der
 * Kern andere Rechner über SSH nicht mehr (Zeitüberschreitung). Der Mensch sieht der App ihre Signatur nicht an; das
 * Deck sagt es ihm (Einstellungen, `coop kern status`, `coop rechner test`).
 *
 * Bestimmt wird einmal beim Start des Kerns, mit `/usr/bin/codesign` auf das eigene Bündel. Der Kern ist das
 * Hauptprogramm der App, gestartet als Node (`kernlauf.ts`): das Bündel folgt aus `process.execPath`. Gilt nur, wenn
 * auch der Code des Kerns in diesem Bündel liegt; ein Entwicklungsstart über `electron .` läuft im Electron.app aus
 * `node_modules` und zählt nicht.
 *
 * Drei Ergebnisse: `fest` (eigene Identität), `adhoc`, `unbekannt` (kein macOS, kein Bündel, codesign scheitert oder
 * sagt nichts Lesbares). Ein Fehler hält den Start nie auf: alles endet in `unbekannt`.
 */
import { execFile } from 'child_process'
import path from 'path'

export type Signatur = 'fest' | 'adhoc' | 'unbekannt'

export const CODESIGN = '/usr/bin/codesign'

/** Nur bekannte Werte; alles andere, auch was ein anderer Rechner schickt, ist `unbekannt`. */
export function signaturWert(v: unknown): Signatur {
  return v === 'fest' || v === 'adhoc' ? v : 'unbekannt'
}

/**
 * Liest die Ausgabe von `codesign -d -v -r- <Bündel>` (stdout und stderr zusammen).
 * - ad hoc: `Signature=adhoc`, oder die Anforderung ist nur eine Prüfsumme (`designated => cdhash H"…"`, je nach
 *   macOS mit `# ` davor, weil sie nur abgeleitet ist);
 * - fest: die Anforderung nennt ein Zertifikat oder einen Anker (`identifier "…" and certificate leaf = H"…"`,
 *   `anchor apple generic …`);
 * - sonst `unbekannt`.
 */
export function signaturAusAusgabe(ausgabe: string): Signatur {
  const text = String(ausgabe ?? '')
  if (/^Signature=adhoc\s*$/m.test(text)) return 'adhoc'
  const m = /^[ \t]*(?:#[ \t]*)?designated[ \t]*=>[ \t]*(.+)$/m.exec(text)
  if (!m) return 'unbekannt'
  const anforderung = m[1].trim()
  if (/^cdhash\b/.test(anforderung)) return 'adhoc'
  if (/\b(certificate|anchor)\b/.test(anforderung)) return 'fest'
  return 'unbekannt'
}

/**
 * Das Bündel der laufenden App, oder `null`, wenn es keins gibt oder der Code nicht darin liegt.
 * `programm`: `…/Coop Deck.app/Contents/MacOS/Coop Deck`; `wurzel`: `…/Coop Deck.app/Contents/Resources/app`.
 */
export function eigenesBuendelAus(programm: string, wurzel: string, system: string): string | null {
  if (system !== 'darwin' || !programm || !wurzel) return null
  const m = /^(\/.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(path.resolve(programm))
  if (!m) return null
  const buendel = m[1]
  return path.resolve(wurzel) === path.join(buendel, 'Contents', 'Resources', 'app') ? buendel : null
}

export interface SignaturUmfeld {
  programm?: string
  wurzel?: string
  system?: string
  /** Höchstens so lange darf codesign brauchen. */
  ms?: number
  /** Ersetzt den Aufruf von codesign (Tests). Liefert die Ausgabe, oder `null`, wenn er scheitert. */
  codesign?: (buendel: string, ms: number) => Promise<string | null>
}

function codesignAufruf(buendel: string, ms: number): Promise<string | null> {
  return new Promise((fertig) => {
    try {
      execFile(CODESIGN, ['-d', '-v', '-r-', buendel], { timeout: ms, killSignal: 'SIGKILL', maxBuffer: 256 * 1024, encoding: 'utf-8' }, (fehler, aus, err) => {
        fertig(fehler ? null : `${aus}\n${err}`)
      })
    } catch {
      fertig(null)
    }
  })
}

/** Bestimmt die Signatur. Wirft nie; liefert spätestens nach `ms` (und einem Rest) ein Ergebnis. */
export async function signaturBestimmen(u: SignaturUmfeld = {}): Promise<Signatur> {
  try {
    const buendel = eigenesBuendelAus(u.programm ?? process.execPath, u.wurzel ?? '', u.system ?? process.platform)
    if (!buendel) return 'unbekannt'
    const ms = u.ms ?? 5000
    const lauf = (u.codesign ?? codesignAufruf)(buendel, ms).catch(() => null)
    let uhr: ReturnType<typeof setTimeout> | undefined
    const frist = new Promise<null>((fertig) => { uhr = setTimeout(() => fertig(null), ms + 500) })
    const aus = await Promise.race([lauf, frist]).finally(() => clearTimeout(uhr))
    return aus === null ? 'unbekannt' : signaturAusAusgabe(aus)
  } catch {
    return 'unbekannt'
  }
}

let eigene: Signatur = 'unbekannt'

/** Was der Kern beim Start über sich bestimmt hat; bis dahin `unbekannt`. */
export function eigeneSignatur(): Signatur {
  return eigene
}

export function eigeneSignaturSetzen(s: Signatur): void {
  eigene = signaturWert(s)
}
