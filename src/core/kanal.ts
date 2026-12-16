/**
 * Kanal der Oberfläche (R-58): Aufrufe, Ereignisse und Terminalstrom zwischen Fenster und Kern über
 * einen WebSocket auf dem Server des Kerns, statt über den Fensterkanal von Electron. So kann der Kern
 * später als eigener Prozess laufen und über eine Portweiterleitung erreicht werden.
 *
 * Wer verbinden darf:
 * - nur mit dem Schlüssel der Oberfläche. Er entsteht bei jedem Start neu, liegt nur im Speicher und
 *   geht über die Hülle an das Fenster. Er steht nicht in `verbindung.json` und in keinem Cookie: das
 *   Token, das Sessions für `coop` kennen, und der Schlüssel der Seiten (Cookie der Typseiten) öffnen diesen
 *   Kanal nicht. Der Kanal kann in jede Session tippen; Sessions und Seiten bekommen dadurch nicht mehr Rechte als vorher.
 * - Über den Kanal bekommt das Fenster auch den Schlüssel der Seiten (`zustand`, R-53), den es an Seitenadressen hängt.
 *   Nur er öffnet die Wege der Seiten am Server, das Token der Sessions nur `/api/cli` (siehe `server.ts`).
 * - nur ohne Herkunft (kein Browser) oder mit der Herkunft des Fensters (`file://`). Seiten fremden Inhalts
 *   laufen abgeschottet mit der Herkunft `null`, Typseiten und Dienste unter `http://127.0.0.1:…`;
 *   beide werden schon vor dem Schlüssel abgewiesen (V10).
 *
 * Seit der Kern ein eigener Prozess ist (R-59), liegt der Schlüssel in `oberflaeche-zugang.json` (0600),
 * siehe `kernlauf.ts`. Neben der Oberfläche verbindet sich die Hülle des Fensters (Electron-Hauptprozess)
 * und meldet sich mit `huelle` an. Sie bekommt keine Ereignisse, aber Fragen nach dem, was nur ein Fenster
 * kann (`fensterRuf`). Ohne Hülle scheitert eine solche Frage sofort mit einer Meldung, statt zu hängen.
 *
 * Seit R-61 verbinden sich auch Programme ohne Fenster: der Befehl `coop rechner` mit demselben Schlüssel; er meldet
 * sich mit `nurAufrufe` an, bekommt dann keine Ereignisse und zählt nicht als verbundene Oberfläche.
 *
 * Der Kern eines anderen Rechners kommt seit R-62 mit einem eigenen Schlüssel, dem Fernschlüssel (`fern-zugang.json`).
 * Seine Verbindung ist eine Fernverbindung: nur die Methoden aus `fern/freigabe.ts`, Ereignisse und Terminalstrom nur
 * auf Abo, nie eine Frage an eine Hülle, und sie zählt nicht als Oberfläche. Der Schlüssel der Oberfläche geht nie
 * über einen Tunnel.
 */
import crypto from 'crypto'
import type http from 'http'
import type { Duplex } from 'stream'
import type { Deck } from './deck'
import { ablehnen, annehmen, type WsVerbindung } from './websocket'
import { PFAD, PROTOKOLL, dekodieren, kodieren, type Aufruf, type Rueckantwort } from './kanal-format'
import { FERN_EREIGNISSE, FERN_STAU, fernVerborgen } from './fern/freigabe'
import { FERN_PROTOKOLL } from './fern/protokoll'
import { FASSUNG } from './fassung'
import { t } from '../texte'

export type Methoden = Record<string, (...args: any[]) => unknown>

/** Herkunft, die ein Browser für das Fenster des Decks schickt: es lädt seine Oberfläche als Datei. */
export const FENSTER_HERKUNFT = 'file://'

/** Ereignisse des Kerns, die an die Oberfläche gehen. */
export const EREIGNISSE = ['ausgabe', 'neu-verbunden', 'sitzung', 'schlange', 'eingang', 'dateien', 'zeigen', 'hinweis', 'frage', 'aktion', 'dienste', 'rechner', 'fernrechner', 'einstellungen', 'heimat', 'projekte']

export interface Kanal {
  /** Schlüssel der Oberfläche; nur die Hülle reicht ihn an das Fenster. */
  schluessel: string
  /** Ereignis an jede verbundene Oberfläche. */
  melden(name: string, ...args: unknown[]): void
  /**
   * Ereignis nur an die Oberflächen hier, nie an andere Rechner: für alles, was selbst von einem anderen Rechner kommt.
   * Haben zwei Rechner einander eingetragen, liefe es sonst im Kreis und wüchse mit jedem Umlauf (R-78).
   */
  meldenHier(name: string, ...args: unknown[]): void
  /** Ist gerade eine Oberfläche verbunden? Die Hülle zählt nicht mit. */
  verbunden(): boolean
  /** Ist eine Hülle eines Fensters verbunden? */
  fensterDa(): boolean
  /** Fragt die zuletzt angemeldete Hülle nach einer Fensterfähigkeit. Ohne Hülle: Fehler mit `ohneFenster`. */
  fensterRuf(name: string, args: unknown[], o: { ms?: number; ohneFenster: string }): Promise<unknown>
  /** Wird gerufen, wenn sich eine Hülle anmeldet; liefert, was die Hülle als Antwort bekommt. */
  beiHuelle(fn: (angaben: unknown) => unknown): void
  /** Wird gerufen, wenn die erste Oberfläche kommt oder die letzte geht (R-62: Abos bei anderen Rechnern). */
  beiOberflaeche(fn: (verbunden: boolean) => void): void
  /** Alle Verbindungen trennen (Tests, Beenden). Die Oberfläche verbindet sich danach neu. */
  trennen(): void
}

function sicherGleich(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/** Darf dieses Upgrade den Kanal öffnen? Prüft Pfad, Herkunft und Schlüssel, in dieser Reihenfolge. */
export function upgradePruefen(req: http.IncomingMessage, schluessel: string): 200 | 403 | 404 {
  const r = upgradeRolle(req, schluessel, '')
  return r === 'oberflaeche' ? 200 : r === 'fern' ? 403 : r
}

/**
 * Wer da anklopft: die Oberfläche (Schlüssel der Oberfläche), ein anderer Rechner (Fernschlüssel, ohne Herkunft:
 * kein Browser) oder niemand. Ohne Fernschlüssel (`fern` leer) gibt es keine Fernverbindung.
 */
export function upgradeRolle(req: http.IncomingMessage, schluessel: string, fern: string): 'oberflaeche' | 'fern' | 403 | 404 {
  // Ohne URL-Parser: `new URL('//', …)` wirft, und das noch vor dem Schlüssel. Jeder lokale Prozess könnte so den Kern beenden.
  const pfad = String(req.url ?? '/').split('?')[0]
  if (pfad !== PFAD) return 404
  const herkunft = req.headers.origin
  if (herkunft !== undefined && herkunft !== FENSTER_HERKUNFT) return 403
  const angebot = String(req.headers['sec-websocket-protocol'] ?? '').split(',').map((s) => s.trim())
  if (!angebot.includes(PROTOKOLL)) return 403
  const s = angebot.find((p) => p.startsWith('s.'))?.slice(2) ?? ''
  if (sicherGleich(s, schluessel)) return 'oberflaeche'
  if (fern && herkunft === undefined && sicherGleich(s, fern)) return 'fern'
  return 403
}

/** Was eine Fernverbindung abonniert hat (R-62). */
interface FernAbo { ereignisse: boolean; terminals: Set<string>; gestaut: Set<string> }

export interface FernSeite {
  /** Fernschlüssel: öffnet eine Fernverbindung. */
  schluessel: string
  /** Methoden für andere Rechner, schon auf die Freigabe beschränkt. */
  methoden: () => Methoden
}

export function kanalAnbinden(server: http.Server, deck: Deck, methoden: () => Methoden, fernSeite?: FernSeite): Kanal {
  const schluessel = crypto.randomBytes(32).toString('hex')
  const offen = new Set<WsVerbindung>()
  /** Angemeldete Hüllen, die zuletzt angemeldete zuletzt. */
  const huellen: WsVerbindung[] = []
  /** Verbindungen ohne Fenster (R-61): nur Aufrufe, keine Ereignisse. */
  const nurAufrufe = new Set<WsVerbindung>()
  /** Fernverbindungen anderer Rechner mit ihren Abos (R-62). */
  const ferne = new Map<WsVerbindung, FernAbo>()
  const fernErlaubt = new Set<string>(FERN_EREIGNISSE)
  const fragen = new Map<number, { v: WsVerbindung; ja: (w: unknown) => void; nein: (e: Error) => void; uhr: ReturnType<typeof setTimeout> }>()
  let frageNr = 0
  let huelleAngemeldet: (angaben: unknown) => unknown = () => null
  let oberflaecheGemeldet = false
  let beiOberflaeche: (verbunden: boolean) => void = () => undefined
  const istOberflaeche = (v: WsVerbindung) => !huellen.includes(v) && !nurAufrufe.has(v) && !ferne.has(v)
  /** Eine neue Verbindung zählt erst als Oberfläche, wenn ihre erste Nachricht sie nicht anders anmeldet. */
  const angemeldet = new WeakSet<WsVerbindung>()
  const oberflaechePruefen = () => {
    const da = [...offen].some((v) => angemeldet.has(v) && istOberflaeche(v))
    if (da !== oberflaecheGemeldet) { oberflaecheGemeldet = da; beiOberflaeche(da) }
  }

  /** Ereignisse gehen an die Oberflächen, nicht an die Hülle: sie bräuchte den Terminalstrom nicht. */
  const allen = (text: string) => { for (const v of offen) if (!huellen.includes(v) && !nurAufrufe.has(v) && !ferne.has(v)) v.senden(text) }
  /** An andere Rechner nur, was sie abonniert haben; Terminalausgabe je Session und mit Rückstau-Schutz. */
  const fernMelden = (name: string, args: unknown[], text: () => string) => {
    for (const [v, abo] of ferne) {
      if (name === 'ausgabe') {
        const sid = String(args[0])
        if (!abo.terminals.has(sid)) continue
        if (v.stau > FERN_STAU) { abo.gestaut.add(sid); continue }
        if (abo.gestaut.has(sid)) continue
        v.senden(text())
      } else if (abo.ereignisse && fernErlaubt.has(name) && !fernVerborgen(name, args)) v.senden(text())
    }
  }
  const melden = (name: string, ...args: unknown[]) => {
    if (!offen.size) return
    let kodiert: string | null = null
    const text = () => (kodiert ??= kodieren({ ereignis: name, args }))
    if (offen.size > ferne.size) allen(text())
    if (ferne.size) fernMelden(name, args, text)
  }
  for (const name of EREIGNISSE) deck.on(name, (...args: unknown[]) => melden(name, ...args))

  server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, kopf: Buffer) => {
    // Ein Fehler beim Upgrade trennt nur diese eine Verbindung, nie den Kern.
    socket.on('error', () => socket.destroy())
    try {
      const rolle = upgradeRolle(req, schluessel, fernSeite?.schluessel ?? '')
      if (typeof rolle === 'number') return ablehnen(socket, rolle)
      const v = annehmen(req, socket, kopf, PROTOKOLL)
      if (!v) return
      offen.add(v)
      if (rolle === 'fern') {
        const abo: FernAbo = { ereignisse: false, terminals: new Set(), gestaut: new Set() }
        ferne.set(v, abo)
        // Abgeflossen: was verworfen wurde, holt sich der andere Rechner als neuen Bildschirm.
        v.on('frei', () => {
          for (const sid of abo.gestaut) v.senden(kodieren({ ereignis: 'neu-verbunden', args: [sid] }))
          abo.gestaut.clear()
        })
      }
      v.on('zu', () => {
        offen.delete(v)
        nurAufrufe.delete(v)
        ferne.delete(v)
        const i = huellen.indexOf(v)
        if (i >= 0) huellen.splice(i, 1)
        for (const [nr, f] of fragen) if (f.v === v) { fragen.delete(nr); clearTimeout(f.uhr); f.nein(new Error(t('kern.fensterWeg'))) }
        oberflaechePruefen()
      })
      v.on('nachricht', (text: string) => {
        const zuerst = !angemeldet.has(v)
        const lauf = aufrufen(v, text)
        if (zuerst) { angemeldet.add(v); void lauf.finally(oberflaechePruefen) }
      })
    } catch {
      socket.destroy()
    }
  })

  async function aufrufen(v: WsVerbindung, text: string): Promise<void> {
    let a: Aufruf & Partial<Rueckantwort>
    try { a = dekodieren<Aufruf & Partial<Rueckantwort>>(text) } catch { return v.schliessen(1007) }
    // Antwort einer Hülle auf eine Frage des Kerns: nur von der Verbindung, der die Frage galt.
    if (typeof a?.antwortAuf === 'number') {
      const f = fragen.get(a.antwortAuf)
      if (!f || f.v !== v) return
      fragen.delete(a.antwortAuf)
      clearTimeout(f.uhr)
      return a.fehler !== undefined ? f.nein(new Error(String(a.fehler))) : f.ja(a.wert)
    }
    const nr = typeof a?.nr === 'number' ? a.nr : undefined
    const antwort = (m: { wert?: unknown; fehler?: string }) => { if (nr !== undefined) v.senden(kodieren({ nr, ...m })) }
    if (a?.ruf === 'puls') return antwort({ wert: true })
    const abo = ferne.get(v)
    if (abo) return fernAufrufen(abo, a, antwort)
    if (a?.ruf === 'nurAufrufe') { nurAufrufe.add(v); return antwort({ wert: true }) }
    if (a?.ruf === 'huelle') {
      if (!huellen.includes(v)) huellen.push(v)
      try { return antwort({ wert: await huelleAngemeldet(Array.isArray(a.args) ? a.args[0] : undefined) }) } catch (e) { return antwort({ fehler: (e as Error)?.message ?? String(e) }) }
    }
    const tabelle = methoden()
    const m = typeof a?.ruf === 'string' && Object.hasOwn(tabelle, a.ruf) ? tabelle[a.ruf] : undefined
    if (!m) return antwort({ fehler: t('fehler.methodeUnbekannt', { name: String(a?.ruf) }) })
    try {
      antwort({ wert: await m(...(Array.isArray(a.args) ? a.args : [])) })
    } catch (e) {
      antwort({ fehler: (e as Error)?.message ?? String(e) })
    }
  }

  /** Aufruf eines anderen Rechners: Abos und die freigegebenen Methoden, sonst nichts. */
  async function fernAufrufen(abo: FernAbo, a: Aufruf, antwort: (m: { wert?: unknown; fehler?: string }) => void): Promise<void> {
    const args = Array.isArray(a?.args) ? a.args : []
    if (a?.ruf === 'fernAbo') { abo.ereignisse = args[0] !== false; return antwort({ wert: true }) }
    if (a?.ruf === 'fernTerminal') {
      const sid = typeof args[0] === 'string' ? args[0] : ''
      if (!sid) return antwort({ fehler: t('fehler.sitzungUnbekannt') })
      if (args[1] === false) { abo.terminals.delete(sid); abo.gestaut.delete(sid) } else abo.terminals.add(sid)
      return antwort({ wert: true })
    }
    const tabelle = fernSeite?.methoden() ?? {}
    // Was dieser Kern einem anderen Rechner gibt (R-75): Nummer, Fassung und genau die Namen seiner Freigabe. Dort ruft
    // man damit nichts, was es hier nicht gibt; erlaubt bleibt hier trotzdem nur, was `tabelle` hergibt.
    if (a?.ruf === 'fernFaehigkeiten') return antwort({ wert: { protokoll: FERN_PROTOKOLL, fassung: FASSUNG, methoden: Object.keys(tabelle), ereignisse: [...FERN_EREIGNISSE] } })
    const m = typeof a?.ruf === 'string' && Object.hasOwn(tabelle, a.ruf) ? tabelle[a.ruf] : undefined
    if (!m) return antwort({ fehler: t('fehler.methodeUnbekannt', { name: String(a?.ruf) }) })
    try { antwort({ wert: await m(...args) }) } catch (e) { antwort({ fehler: (e as Error)?.message ?? String(e) }) }
  }

  return {
    schluessel,
    melden,
    meldenHier: (name, ...args) => { if (offen.size > ferne.size) allen(kodieren({ ereignis: name, args })) },
    verbunden: () => [...offen].some((v) => !huellen.includes(v) && !nurAufrufe.has(v) && !ferne.has(v)),
    fensterDa: () => huellen.length > 0,
    fensterRuf: (name, args, o) => {
      const v = huellen[huellen.length - 1]
      if (!v) return Promise.reject(new Error(o.ohneFenster))
      const nr = ++frageNr
      return new Promise((ja, nein) => {
        const uhr = setTimeout(() => { fragen.delete(nr); nein(new Error(t('kern.fensterAntwortetNicht'))) }, o.ms ?? 60000)
        fragen.set(nr, { v, ja, nein, uhr })
        v.senden(kodieren({ frage: nr, ruf: name, args }))
      })
    },
    beiHuelle: (fn) => { huelleAngemeldet = fn },
    beiOberflaeche: (fn) => { beiOberflaeche = fn },
    trennen: () => { for (const v of [...offen]) v.trennen() },
  }
}
