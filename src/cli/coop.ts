/** `coop` — Kommandozeile einer Session zum Deck. Dünn: der Kern entscheidet. */
import fs from 'fs'
import path from 'path'
import { VERBINDUNG, readJson, verpasstDatei } from '../core/basis'
import { antwortAlsText, type Frage } from '../core/protokoll'
import { werkzeugKurz } from '../core/unterbrechungen'
import { mcpLaufen } from './mcp'
import { kernBefehl } from './kern'
import { rechnerBefehl } from './rechner'
import { t, setzeSprache } from '../texte'
import { sprachVorgabe } from '../core/basis'

function projektPfad(): string {
  if (process.env.COOP_PROJEKT) return process.env.COOP_PROJEKT
  let dir = process.cwd()
  for (;;) {
    if (fs.existsSync(path.join(dir, '.coop'))) return dir
    const hoch = path.dirname(dir)
    if (hoch === dir) return process.cwd()
    dir = hoch
  }
}

/** Ein Befehl an den Kern. Für den MCP-Server wird die Verbindung je Aufruf neu gelesen: das Deck darf zwischendurch neu starten. */
async function anKern(argv: string[]): Promise<{ code: number; aus: string; warteAuf?: string }> {
  const v = readJson<{ port: number; token: string } | null>(VERBINDUNG, null)
  if (!v) return { code: 2, aus: t('cli.laeuftNicht') }
  try {
    const res = await fetch(`http://127.0.0.1:${v.port}/api/cli`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coop-token': v.token },
      body: JSON.stringify({ argv, projektPfad: projektPfad(), sitzung: process.env.COOP_SITZUNG }),
    })
    return (await res.json()) as { code: number; aus: string }
  } catch {
    return { code: 2, aus: t('cli.antwortetNicht') }
  }
}

/**
 * Ein Hook bekommt von der CLI auf stdin, wer sie gerade ist. Claude Code nennt Gespräch und
 * Namen (`session_id`, `session_title`); das Deck gleicht damit ab (siehe `cliAbgleich`).
 * Nicht jede CLI schließt stdin: nach kurzer Zeit geht es ohne weiter.
 */
async function hookAngaben(): Promise<string[]> {
  if (process.stdin.isTTY) return []
  const text = await new Promise<string>((fertig) => {
    let roh = ''
    const ende = () => { clearTimeout(uhr); process.stdin.pause(); fertig(roh) }
    const uhr = setTimeout(ende, 300)
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (d: string) => { roh += d; if (roh.length > 1e6) ende() })
    process.stdin.on('end', ende)
    process.stdin.on('error', ende)
  })
  try {
    const d = JSON.parse(text) as { session_id?: unknown; session_title?: unknown; tool_name?: unknown; tool_input?: unknown }
    // Werkzeug und Befehl einer Freigabefrage gehen ins Protokoll der Unterbrechungen (gekürzt, ohne Gesprächsinhalt).
    const was = werkzeugKurz(d.tool_input)
    return [
      ...(typeof d.session_id === 'string' && d.session_id ? [`--cli-session=${d.session_id}`] : []),
      ...(typeof d.session_title === 'string' ? [`--cli-titel=${d.session_title}`] : []),
      ...(typeof d.tool_name === 'string' && d.tool_name ? [`--werkzeug=${d.tool_name.slice(0, 80)}`] : []),
      ...(was ? [`--was=${was}`] : []),
    ]
  } catch {
    return []
  }
}

/**
 * Das Deck läuft nicht: die Meldung im Laufordner der Session ablegen, beim nächsten Start holt es sie nach. Sonst wüsste
 * es nichts von einer Freigabefrage aus dieser Zeit, und ein Auftrag bestätigte sie mit seiner Eingabetaste.
 */
function ereignisAblegen(was: string | undefined): void {
  const sid = process.env.COOP_SITZUNG
  if (!was || !/^[a-z]+$/.test(was) || !sid || !/^[a-f0-9]+$/.test(sid)) return
  try { fs.appendFileSync(verpasstDatei(sid), was + '\n') } catch { /* Laufordner weg: die Session gibt es im Deck nicht mehr */ }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  if (argv[0] === '_ereignis') argv.push(...await hookAngaben())
  // Dieselbe Sprache wie das Deck: es schreibt sie in die Verbindungsdatei.
  setzeSprache(readJson<{ sprache?: string } | null>(VERBINDUNG, null)?.sprache ?? sprachVorgabe())
  if (argv[0] === 'mcp') {
    await mcpLaufen(anKern)
    return 0
  }
  // Den Kern starten, anhalten, als Dienst einrichten: auch und gerade, wenn keiner läuft (R-59).
  if (argv[0] === 'kern') return kernBefehl(argv.slice(1))
  // Andere Rechner (R-61): über den Kanal des Kerns, nicht über das Token der Sessions.
  if (argv[0] === 'rechner') return rechnerBefehl(argv.slice(1))
  const v = readJson<{ port: number; token: string } | null>(VERBINDUNG, null)
  if (!v) {
    if (argv[0] === '_ereignis') { ereignisAblegen(argv[1]); return 0 }
    console.error(t('cli.laeuftNichtDatei'))
    return 2
  }
  let antwort: { code: number; aus: string; warteAuf?: string; wechselFrage?: string }
  try {
    const res = await fetch(`http://127.0.0.1:${v.port}/api/cli`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coop-token': v.token },
      body: JSON.stringify({ argv, projektPfad: projektPfad(), sitzung: process.env.COOP_SITZUNG }),
    })
    antwort = (await res.json()) as typeof antwort
  } catch {
    // Hooks dürfen eine Session nie aufhalten, auch wenn das Deck gerade nicht antwortet.
    if (argv[0] === '_ereignis') { ereignisAblegen(argv[1]); return 0 }
    // Codex sperrt in seiner Sandbox auch das Netz zum eigenen Rechner (gemessen an 0.162.1).
    // Der MCP-Server des Decks läuft außerhalb davon und erreicht es.
    if (process.env.CODEX_SANDBOX_NETWORK_DISABLED === '1') {
      console.error(t('cli.codexSandbox'))
      return 2
    }
    console.error(t('cli.antwortetNicht'))
    return 2
  }
  if (antwort.aus) (antwort.code ? console.error : console.log)(antwort.aus)
  if (antwort.code === 0 && antwort.warteAuf) {
    // Warten ohne Polling des Agenten: der Befehl selbst blockiert, bis die Datei eine Antwort trägt.
    for (;;) {
      const f = readJson<(Frage & { ausgabe?: string }) | null>(antwort.warteAuf, null)
      // Im Gespräch geklärt, zurückgezogen oder abgeräumt: es kommt keine Antwort mehr, also nicht weiter warten.
      if (f && !f.antwort && f.erledigt) {
        console.log(antwortAlsText(f))
        break
      }
      if (f?.antwort) {
        // Eine Anfrage (Fotos, Ton vom Handy) bringt ihren Text mit; der Kern erfährt, dass er angekommen ist.
        if (typeof f.ausgabe === 'string') {
          console.log(f.ausgabe)
          await anKern(['anfrage', '_abgeholt', f.id])
        } else console.log(antwortAlsText(f))
        break
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
  if (antwort.code === 0 && antwort.wechselFrage) return wechselVerfolgen(antwort.wechselFrage)
  return antwort.code
}

/**
 * `coop projekt heimat wechseln … --warten` (R-72): zeigt Fortschritt und Endstand der Wechsel aus dieser Frage, bis
 * jeder zu Ende ist (fertig, abgebrochen) oder die Frage abgelehnt wurde. Endcode 0 nur, wenn jeder fertig ist.
 */
async function wechselVerfolgen(frage: string): Promise<number> {
  let zuletzt = ''
  let fehlschlaege = 0
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000))
    const a = await anKern(['projekt', 'heimat', 'stand', '--frage', frage, '--json'])
    let s: { offen?: boolean; text?: string; wechsel?: { zeile: string; ende: boolean; fertig?: boolean }[] } | null = null
    try { s = a.code === 0 ? JSON.parse(a.aus) : null } catch { s = null }
    if (!s) { if (++fehlschlaege > 30) { console.error(a.aus || t('cli.antwortetNicht')); return 2 } continue }
    fehlschlaege = 0
    const liste = s.wechsel ?? []
    const text = liste.map((w) => w.zeile).join('\n')
    if (text && text !== zuletzt) { console.log(text); zuletzt = text }
    if (s.offen) continue
    if (!liste.length) { console.log(s.text ?? t('wechsel.cli.keiner')); return 1 }
    if (liste.every((w) => w.ende)) return liste.every((w) => w.fertig) ? 0 : 1
  }
}

main().then((code) => process.exit(code))
