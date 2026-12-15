/**
 * Eine Verbindung des lokalen Kerns zum Kern eines anderen Rechners (R-61), solange sie gewünscht ist.
 *
 * Ein Durchgang:
 * 1. Über SSH prüfen (`gegenseite.ts`, Modus `pruefen`): erreichbar, Deck da, Fernprotokoll verträglich (R-75; bis
 *    dahin: Fassung gleich), Kennung wie erwartet. Nichts davon braucht den Schlüssel.
 * 2. Den Kern dort finden oder starten und seinen Zugang lesen (Modus `zugang` oder `starten`). Kennung erneut prüfen.
 * 3. Tunnel: `ssh -L <ordner>/<name>.sock:127.0.0.1:<port dort>`. Der Kern dort bleibt auf 127.0.0.1, und hier
 *    entsteht gar kein Port: das lokale Ende ist ein Unix-Socket in einem Ordner mit Rechten 0700 (`tunnel/` im
 *    Zustandsordner). Ein TCP-Port auf 127.0.0.1 könnte jeder Prozess jedes Benutzers dieses Rechners belegen,
 *    sobald ssh ihn freigibt oder bevor es ihn bindet; diesen Ordner betritt nur dieser Benutzer.
 * 4. Gegenseitiger Nachweis am Ende des Tunnels (`beweis.ts`). Erst wenn er passt, geht der Schlüssel hindurch.
 * 5. Kanal `/kern` öffnen. Mit dem Fernschlüssel ist es eine Fernverbindung (R-62): Der Kern dort zählt sie nicht
 *    als Fenster, gibt ihr nur die freigegebenen Methoden (`freigabe.ts`) und schickt Ereignisse und Terminalstrom nur
 *    auf Abo. Abos überdauern einen Abriss: nach dem Wiederverbinden gehen sie erneut hinaus, und jedes offene Terminal
 *    bekommt `neu-verbunden`, damit es seinen Bildschirm neu holt.
 * 6. Fragen, was der Kern dort kann (`fernFaehigkeiten`, R-75). Ein Kern vor R-75 kennt die Frage nicht; dann gilt der
 *    Grundstock seiner Nummer (`protokoll.ts`). Ein Aufruf, den der Kern dort nicht kennt, scheitert danach hier sofort
 *    mit „dort zu alt“, statt hinauszugehen.
 *
 * Danach hält ein Puls die Verbindung im Blick. Endet ssh, schließt der Kanal oder bleibt der Puls aus, beginnt ein
 * neuer Durchgang, mit wachsendem Abstand bis zu einer Obergrenze. Ein Rechner, den SSH nicht erreicht, ist
 * „getrennt“: ein ruhiger Zustand, der still weiter versucht.
 *
 * Der Tunnel stirbt mit dem Kern: ssh liest stdin aus einer Leitung dieses Prozesses und lässt dort `cat` laufen.
 * Endet der Kern, auch hart, schließt die Leitung, `cat` endet und mit ihm ssh. Beim gewöhnlichen Beenden
 * bekommt ssh zusätzlich SIGTERM.
 */
import { EventEmitter } from 'events'
import crypto from 'crypto'
import fs from 'fs'
import http from 'http'
import net from 'net'
import os from 'os'
import path from 'path'
import { spawn, type ChildProcess } from 'child_process'
import { HOME } from '../basis'
import { PFAD, PROTOKOLL, dekodieren, kodieren } from '../kanal-format'
import { WsVerbindung } from '../websocket'
import { SSH_GRUND, abfragen, lesen, sshBefehl, sshFehler, type Gelesen, type SkriptWerte } from './gegenseite'
import { BEWEIS_PFAD, beweisGleich, beweisRechnen, frageRechnen, seitenSchluessel } from './beweis'
import { FERN_EREIGNISSE } from './freigabe'
import { fehltDort, gegenueberLesen, type Gegenueber } from './protokoll'
import type { Rechner } from './liste'
import { t } from '../../texte'

export type Zustand = 'getrennt' | 'verbindet' | 'verbunden' | 'gestoert'
export type Grund =
  | 'aus' | 'nichtErreichbar' | 'anmeldung' | 'hostschluessel' | 'programm' | 'gegenseite'
  | 'ohneDeck' | 'deckAlt' | 'fassung' | 'andererRechner' | 'selbst' | 'ohneKennung' | 'kernStartet' | 'endpunkt' | 'abgerissen'

export interface Lage {
  name: string
  ziel: string
  anzeige?: string
  kennung?: string
  zustand: Zustand
  grund?: Grund
  /** Was der Mensch dazu lesen soll, in der Sprache des Decks. */
  meldung?: string
  seit: string
  /**
   * Fassung hier und dort, sobald die dort bekannt ist (R-75): verbunden auch bei verschiedener Fassung, solange das
   * Fernprotokoll passt; die Oberfläche zeigt dann ruhig, dass sie abweicht.
   */
  fassung?: { hier: string; dort: string }
  /** Nummer des Fernprotokolls hier und dort, sobald die dort bekannt ist. */
  protokoll?: { hier: number; dort: number }
  /** Verbunden mit einem älteren Rechner: was hier zum Fernkanal gehört und dort fehlt. */
  fehlt?: { methoden: string[]; ereignisse: string[] }
  /** Welches Deck dort gefunden wurde und woher (oder welcher Kern dort läuft); nennt die Meldung bei anderer Fassung. */
  gefunden?: Gefunden
  /** Die Orte dort, wie eingetragen; leer heißt Vorgabe. */
  orte: { deck?: string; zustand?: string; socket?: string }
  /** Kern dort, wenn verbunden. */
  kernPid?: number
  /** Hat dieses Deck den Kern dort gestartet? Nur dann stoppt `trennen --stoppen` ihn. */
  gestartet: boolean
  /**
   * Nur bei unverträglichem Kern dort, wenn das Deck dort selbst schon ein verträgliches Fernprotokoll hat: ein Neustart
   * des Kerns dort behebt es (R-73, seit R-75 nach Protokoll statt nach Fassung). `eigen`: dieses Deck hat ihn gestartet; `fremd`: er lief schon, ihn zu
   * beenden braucht eine ausdrückliche Bestätigung.
   */
  neustart?: 'eigen' | 'fremd'
  /** Nummer des Durchgangs, zu dem dieser Stand gehört; `verbinden` wartet auf den eigenen, nicht auf einen früheren. */
  versuch?: number
  aktiv: boolean
  naechsterVersuch?: string
  /** Für Prüfungen: PID von ssh. */
  tunnelPid?: number
}

export interface Gefunden { art: 'einstellung' | 'zustand' | 'app' | 'kern'; ort: string; pid?: number }

/** Was die Prüfung dort gefunden hat: der laufende Kern geht vor, mit ihm wird verglichen. */
export function gefundenAus(g: Gelesen): Gefunden | undefined {
  if (g.kernLaeuft) return { art: 'kern', ort: g.kernOrt ?? '', pid: g.kernPid }
  if (!g.deck) return undefined
  const art = g.deck.art === 'zustand' ? 'zustand' : g.deck.art === 'app' ? 'app' : 'einstellung'
  return { art, ort: art === 'zustand' && g.deckZiel ? g.deckZiel : g.deck.ort }
}

export function gefundenText(f: Gefunden | undefined): string {
  if (!f) return ''
  if (f.art === 'kern') return t(f.ort ? 'fern.gefunden.kern' : 'fern.gefunden.kernOhneOrt', { ort: f.ort, pid: f.pid ?? '?' })
  return t(`fern.gefunden.${f.art}`, { ort: f.ort })
}

export interface Zeiten {
  pulsMs: number
  stilleMs: number
  ersteMs: number
  maxMs: number
  /** Wie lange ein Schritt höchstens dauert (Tunnel offen, Beweis, Kanal). */
  schrittMs: number
}

export const ZEITEN: Zeiten = { pulsMs: 10000, stilleMs: 30000, ersteMs: 1000, maxMs: 60000, schrittMs: 15000 }

export interface Umfeld {
  /** Kennung dieses Rechners: ein Rechner, der sie auch nennt, ist dieser selbst. */
  eigeneKennung: () => string
  fassung: string
  /** Nummer des Fernprotokolls hier (`protokoll.ts`). */
  protokoll: number
  /** Schreibt, was die Verbindung gelernt hat, in die Rechnerliste. */
  merken: (name: string, patch: Partial<Rechner>) => void
}

/**
 * Hilft ein Neustart des Kerns dort gegen ein unverträgliches Protokoll? Nur wenn dort ein Kern läuft und das Deck, aus
 * dem ein neuer Kern käme, schon das Protokoll von hier meldet; sonst käme wieder dieselbe Störung.
 */
export function neustartArt(g: Gelesen, r: Rechner, hier: number, kernPid = g.kernPid): Lage['neustart'] {
  if (!g.kernLaeuft || !kernPid || !g.fassung || g.protokoll !== hier) return undefined
  return r.gestartet && r.gestartet === kernPid ? 'eigen' : 'fremd'
}

export function skriptWerte(r: Rechner, modus: SkriptWerte['modus'], pid?: number): SkriptWerte {
  return { modus, zustand: r.zustand, deck: r.deck, socket: r.socket, pid }
}

/**
 * Urteil über eine Antwort aus `pruefen` oder `zugang`, ohne Tunnel: was einer Verbindung im Weg steht.
 * Dieselbe Prüfung gilt für `coop rechner test`.
 */
export function hindernis(g: Gelesen, r: Rechner, u: Pick<Umfeld, 'eigeneKennung' | 'fassung' | 'protokoll'>): { grund: Grund; fassung?: { hier: string; dort: string }; protokoll?: { hier: number; dort: number } } | null {
  if (!g.vollstaendig) return { grund: 'gegenseite' }
  if (g.kennung && g.kennung === u.eigeneKennung()) return { grund: 'selbst' }
  if (g.kennung && r.kennung && g.kennung !== r.kennung) return { grund: 'andererRechner' }
  const dort = g.kernLaeuft ? g.kernFassung : g.fassung
  if (!g.kernLaeuft && !g.deck) return { grund: 'ohneDeck' }
  if (!dort) return { grund: g.kernLaeuft ? 'gegenseite' : 'deckAlt' }
  // Verträglich ist dieselbe Nummer (R-75); die Fassung darf dann abweichen.
  const pDort = (g.kernLaeuft ? g.kernProtokoll : g.protokoll) ?? 0
  if (pDort !== u.protokoll) return { grund: 'fassung', fassung: { hier: u.fassung, dort }, protokoll: { hier: u.protokoll, dort: pDort } }
  return null
}

/** Was zu tun ist, wenn die Protokolle nicht passen: das ältere Deck auf einen neueren Stand bringen. */
export function rat(p: { hier: number; dort: number } | undefined, name: string): string {
  if (!p) return ''
  return t(p.dort < p.hier ? 'fern.rat.dort' : 'fern.rat.hier', { name })
}

let ausweich: string | null = null

/**
 * Ordner für die Enden der Tunnel: nur für diesen Benutzer (0700). Unix-Sockets haben eine Längengrenze (macOS 104
 * Bytes); ist der Zustandsordner zu tief, dient ein eigener Ordner unter dem Temp-Ordner, ebenfalls 0700.
 */
export function tunnelOrdner(): string {
  const eigen = path.join(HOME, 'tunnel')
  const ordner = Buffer.byteLength(path.join(eigen, `${'x'.repeat(32)}.sock`)) <= 100 ? eigen : (ausweich ??= fs.mkdtempSync(path.join(os.tmpdir(), 'coop-tunnel-')))
  fs.mkdirSync(ordner, { recursive: true, mode: 0o700 })
  const st = fs.lstatSync(ordner)
  if (!st.isDirectory() || (typeof process.getuid === 'function' && st.uid !== process.getuid())) throw new Error(`tunnel: ${ordner}`)
  if ((st.mode & 0o077) !== 0) fs.chmodSync(ordner, 0o700)
  return ordner
}

function socketOffen(pfad: string): Promise<boolean> {
  return new Promise((ja) => {
    const s = net.connect({ path: pfad })
    s.once('connect', () => { s.destroy(); ja(true) })
    s.once('error', () => ja(false))
  })
}

function weg(pfad: string): void {
  try { fs.unlinkSync(pfad) } catch { /* schon weg */ }
}

/** GET über den Unix-Socket; JSON oder `null`. */
function holen(sock: string, pfad: string, ms: number): Promise<Record<string, unknown> | null> {
  return new Promise((ja) => {
    const req = http.get({ socketPath: sock, path: pfad, timeout: ms }, (res) => {
      let text = ''
      res.setEncoding('utf-8')
      res.on('data', (d: string) => { text += d; if (text.length > 1e5) req.destroy() })
      res.on('end', () => { try { ja(res.statusCode === 200 ? JSON.parse(text) : null) } catch { ja(null) } })
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => ja(null))
  })
}

/** WebSocket-Handschlag über den Unix-Socket; danach spricht `WsVerbindung` als Client. */
function wsOeffnen(sock: string, schluessel: string, ms: number): Promise<WsVerbindung | null> {
  return new Promise((ja) => {
    const req = http.request({
      socketPath: sock, path: PFAD, timeout: ms,
      headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': crypto.randomBytes(16).toString('base64'), 'sec-websocket-protocol': `${PROTOKOLL}, s.${schluessel}` },
    })
    req.on('upgrade', (res, socket, kopf) => {
      if (res.statusCode !== 101 || String(res.headers['sec-websocket-protocol'] ?? '') !== PROTOKOLL) { socket.destroy(); return ja(null) }
      socket.setTimeout(0)
      ja(new WsVerbindung(socket, kopf, true))
    })
    req.on('response', (res) => { res.resume(); ja(null) })
    req.on('timeout', () => req.destroy())
    req.on('error', () => ja(null))
    req.end()
  })
}

/**
 * Schritte 4 und 5 an einem Ende des Tunnels: Nachweis, dann Kanal. Der Schlüssel geht nur hinaus, wenn der
 * Endpunkt bewiesen hat, dass er ihn schon kennt und die erwartete Kennung trägt.
 */
export async function anmelden(sock: string, schluessel: string, kennung: string, ms: number): Promise<WsVerbindung | null> {
  const zufall = crypto.randomBytes(32).toString('hex')
  const a = await holen(sock, `${BEWEIS_PFAD}?n=${zufall}&f=${frageRechnen(schluessel, zufall)}`, ms)
  if (!beweisGleich(String(a?.beweis ?? ''), beweisRechnen(schluessel, kennung, zufall))) return null
  return wsOeffnen(sock, schluessel, ms)
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class Fernverbindung extends EventEmitter {
  private gen = 0
  private aus = true
  private tunnel: ChildProcess | null = null
  private ws: WsVerbindung | null = null
  private sock = ''
  private versuche = 0
  private uhr: ReturnType<typeof setTimeout> | null = null
  private puls: ReturnType<typeof setInterval> | null = null
  private zuletzt = 0
  private nr = 0
  /** Zähler der Durchgänge und welcher gerade läuft (0: keiner). */
  private versuchNr = 0
  private imGang = 0
  private offen = new Map<number, { ja: (v: unknown) => void; nein: (e: Error) => void; uhr: ReturnType<typeof setTimeout> }>()
  /** Abos beim Kern dort: Ereignisse ja oder nein, Terminalstrom je Session. */
  private ereignisse = false
  private terminals = new Set<string>()
  /** Port des Kerns dort und Schlüssel für seine Seiten, solange verbunden. */
  private dort: { port: number; seiten: string } | null = null
  /** Was der Kern dort kann (R-75), solange verbunden. */
  private gegenueber: Gegenueber | null = null
  private stand: Pick<Lage, 'zustand' | 'grund' | 'meldung' | 'seit' | 'fassung' | 'protokoll' | 'fehlt' | 'gefunden' | 'kernPid' | 'naechsterVersuch' | 'neustart' | 'versuch'> = { zustand: 'getrennt', grund: 'aus', seit: new Date().toISOString() }

  constructor(readonly name: string, private rechner: () => Rechner | undefined, private umfeld: Umfeld, private zeiten: Zeiten = ZEITEN) {
    super()
  }

  lage(): Lage {
    const r = this.rechner()
    return {
      name: this.name, ziel: r?.ziel ?? '', anzeige: r?.anzeige, kennung: r?.kennung, ...this.stand,
      orte: { deck: r?.deck, zustand: r?.zustand, socket: r?.socket },
      gestartet: !!r?.gestartet, aktiv: !this.aus,
      tunnelPid: this.tunnel?.pid,
    }
  }

  get verbunden(): boolean {
    return this.stand.zustand === 'verbunden'
  }

  start(): void {
    if (!this.aus) return
    this.aus = false
    this.versuche = 0
    void this.durchgang().catch(() => this.spaeter('gestoert', 'endpunkt'))
  }

  /**
   * Jetzt einen Durchgang, statt auf den nächsten geplanten zu warten (R-73: `verbinden` meldete sonst den Stand des
   * vorigen Versuchs). Steht die Verbindung oder läuft gerade ein Durchgang, gilt dieser; `neu` beginnt trotzdem einen
   * neuen, etwa nachdem der Kern dort beendet wurde. Liefert die Nummer des Durchgangs, auf dessen Ergebnis zu warten ist.
   */
  jetzt(neu = false): number {
    if (this.aus) { this.start(); return this.versuchNr }
    if (!neu && (this.imGang || this.verbunden)) return this.versuchNr
    if (this.uhr) clearTimeout(this.uhr)
    this.uhr = null
    this.versuche = 0
    void this.durchgang().catch(() => this.spaeter('gestoert', 'endpunkt'))
    return this.versuchNr
  }

  /** Trennt und versucht nicht weiter. Ein Kern dort läuft weiter. */
  stop(): void {
    this.aus = true
    this.gen++
    if (this.uhr) clearTimeout(this.uhr)
    this.uhr = null
    this.abbauen(t('fern.getrenntAus'))
    this.setzen({ zustand: 'getrennt', grund: 'aus' })
  }

  /** Ereignisse des Kerns dort abonnieren oder abbestellen. Gilt auch über einen Abriss hinweg. */
  abo(an: boolean): void {
    if (this.ereignisse === an) return
    this.ereignisse = an
    if (this.verbunden) this.ws?.senden(kodieren({ nr: 0, ruf: 'fernAbo', args: [an] }))
  }

  /** Terminalstrom einer Session dort an oder aus. */
  terminal(sid: string, an: boolean): void {
    if (this.terminals.has(sid) === an) return
    if (an) this.terminals.add(sid)
    else this.terminals.delete(sid)
    if (this.verbunden) this.ws?.senden(kodieren({ nr: 0, ruf: 'fernTerminal', args: [sid, an] }))
  }

  offeneTerminals(): string[] {
    return [...this.terminals]
  }

  /** Wohin Seitenanfragen gehen: das Ende des Tunnels, der Port dort und der Schlüssel für die Seiten. */
  seitenZiel(): { sock: string; port: number; schluessel: string } | null {
    return this.verbunden && this.sock && this.dort ? { sock: this.sock, port: this.dort.port, schluessel: this.dort.seiten } : null
  }

  /**
   * Aufruf einer Methode des Kerns dort, wie die Oberfläche dort sie riefe. Kennt der Kern dort die Methode nicht (er ist
   * älter, R-75), geht nichts hinaus: die Meldung sagt, dass er dafür zu alt ist, und nennt seine Fassung.
   */
  ruf(methode: string, args: unknown[] = [], ms = 60000): Promise<unknown> {
    ms ||= 60000
    const ws = this.ws
    if (!ws || !this.verbunden) return Promise.reject(new Error(t('fern.nichtVerbunden', { name: this.name })))
    const g = this.gegenueber
    if (g && !g.methoden.includes(methode)) return Promise.reject(new ZuAlt(t('fern.zuAlt', { name: this.name, dort: g.fassung || '?', methode })))
    return this.senden(ws, methode, args, ms)
  }

  private senden(ws: WsVerbindung, methode: string, args: unknown[], ms: number): Promise<unknown> {
    const nr = ++this.nr
    return new Promise((ja, nein) => {
      const uhr = setTimeout(() => { this.offen.delete(nr); nein(new Error(t('fern.antwortetNicht', { name: this.name }))) }, ms)
      this.offen.set(nr, { ja, nein, uhr })
      ws.senden(kodieren({ nr, ruf: methode, args }))
    })
  }

  private setzen(s: Partial<Lage> & { zustand: Zustand }): void {
    const vorher = this.stand
    // Bei anderer oder fehlender Fassung sagt die Meldung, welches Deck dort gefunden wurde: ohne Ort fände es sonst still die alte App.
    const wo = s.grund === 'fassung' || s.grund === 'deckAlt' ? gefundenText(s.gefunden) : ''
    // Hilft ein Neustart dort, sagt die Meldung auch, wie: auch wer nur `coop rechner liste` liest, findet den Weg.
    // Sonst, was zu tun ist: das ältere Deck auf einen neueren Stand bringen (R-75).
    const abhilfe = s.grund === 'fassung' ? (s.neustart ? t(`fern.neustart.${s.neustart}`, { name: this.name }) : rat(s.protokoll, this.name)) : ''
    const werte = { name: this.name, ...s.fassung, ph: s.protokoll?.hier ?? '?', pd: s.protokoll?.dort ?? '?' }
    this.stand = { seit: vorher.zustand === s.zustand && vorher.grund === s.grund ? vorher.seit : new Date().toISOString(), ...s, versuch: this.versuchNr, meldung: s.meldung ?? (s.grund ? [grundText(s.grund, werte), wo, abhilfe].filter(Boolean).join(' ') : undefined) }
    if (vorher.zustand !== this.stand.zustand || vorher.grund !== this.stand.grund || vorher.naechsterVersuch !== this.stand.naechsterVersuch || vorher.neustart !== this.stand.neustart || vorher.versuch !== this.stand.versuch) this.emit('lage', this.lage())
  }

  /** Nächster Durchgang mit wachsendem Abstand; Hindernisse, die der Mensch beheben muss, nur noch selten. */
  private spaeter(zustand: Zustand, grund: Grund, extra: Partial<Lage> = {}): void {
    this.abbauen(t('fern.abgerissen', { name: this.name }))
    if (this.aus) return
    const selten = zustand === 'gestoert' && grund !== 'endpunkt' && grund !== 'kernStartet' && grund !== 'abgerissen'
    const ms = selten ? this.zeiten.maxMs : Math.min(this.zeiten.maxMs, this.zeiten.ersteMs * 2 ** this.versuche++)
    const gen = this.gen
    if (this.uhr) clearTimeout(this.uhr)
    this.uhr = setTimeout(() => { this.uhr = null; if (gen === this.gen && !this.aus) void this.durchgang().catch(() => this.spaeter('gestoert', 'endpunkt')) }, ms)
    this.setzen({ zustand, grund, ...extra, naechsterVersuch: new Date(Date.now() + ms).toISOString() })
  }

  private abbauen(warum: string): void {
    if (this.puls) clearInterval(this.puls)
    this.puls = null
    const ws = this.ws
    this.ws = null
    if (ws) { ws.removeAllListeners(); ws.trennen() }
    const tn = this.tunnel
    this.tunnel = null
    if (tn) {
      tn.removeAllListeners('exit')
      try { tn.stdin?.end() } catch { /* zu */ }
      tn.kill('SIGTERM')
      // Ein angehaltener ssh (Schlaf, SIGSTOP) reagiert nicht auf SIGTERM; er darf trotzdem nicht bleiben.
      if (tn.exitCode === null) setTimeout(() => { if (tn.exitCode === null && tn.signalCode === null) tn.kill('SIGKILL') }, 3000).unref()
    }
    if (this.sock) weg(this.sock)
    this.sock = ''
    this.dort = null
    this.gegenueber = null
    for (const p of this.offen.values()) { clearTimeout(p.uhr); p.nein(new Error(warum)) }
    this.offen.clear()
  }

  /** Abriss einer stehenden Verbindung: ssh endet, der Kanal schließt, der Puls bleibt aus. */
  private abriss(gen: number): void {
    if (gen !== this.gen || this.aus) return
    this.gen++
    this.versuche = 0
    this.spaeter('verbindet', 'abgerissen')
  }

  private async durchgang(): Promise<void> {
    const nr = ++this.versuchNr
    this.imGang = nr
    try { await this.gang() } finally { if (this.imGang === nr) this.imGang = 0 }
  }

  private async gang(): Promise<void> {
    const gen = ++this.gen
    const gilt = () => gen === this.gen && !this.aus
    const r = this.rechner()
    if (!r || !gilt()) return
    this.abbauen(t('fern.abgerissen', { name: this.name }))
    this.setzen({ zustand: 'verbindet', fassung: undefined, protokoll: undefined, fehlt: undefined, gefunden: undefined })

    // 1. Prüfen, ohne Schlüssel.
    const a = await abfragen(r.ziel, skriptWerte(r, 'pruefen'))
    if (!gilt()) return
    const f = sshFehler(a)
    if (f) return this.spaeter(f === 'nichtErreichbar' ? 'getrennt' : 'gestoert', f === 'programm' ? 'programm' : f)
    const g = lesen(a)
    const h1 = hindernis(g, r, this.umfeld)
    if (h1) return this.spaeter('gestoert', h1.grund, { fassung: h1.fassung, protokoll: h1.protokoll, gefunden: gefundenAus(g), neustart: h1.grund === 'fassung' ? neustartArt(g, r, this.umfeld.protokoll) : undefined })
    // Ein vorgefundener Kern ist nicht der, den dieses Deck einmal gestartet hat.
    if (g.kernLaeuft && r.gestartet && g.kernPid !== r.gestartet) this.umfeld.merken(this.name, { gestartet: undefined })

    // 2. Kern finden oder starten, Zugang lesen.
    const b = await abfragen(r.ziel, skriptWerte(r, g.kernLaeuft ? 'zugang' : 'starten'))
    if (!gilt()) return
    const f2 = sshFehler(b)
    if (f2) return this.spaeter(f2 === 'nichtErreichbar' ? 'getrennt' : 'gestoert', f2)
    const z = lesen(b)
    if (z.gestartet) this.umfeld.merken(this.name, { gestartet: z.gestartet })
    if (!z.zugang) return this.spaeter('gestoert', z.startfehler === 'ohnedeck' ? 'ohneDeck' : 'kernStartet')
    if (!z.kennung) return this.spaeter('gestoert', 'ohneKennung')
    const h2 = hindernis({ ...z, kernLaeuft: true, kernFassung: z.zugang.fassung, kernProtokoll: z.zugang.protokoll }, r, this.umfeld)
    if (h2) {
      const dort = { ...z, kernLaeuft: true, kernPid: z.zugang.pid }
      return this.spaeter('gestoert', h2.grund, { fassung: h2.fassung, protokoll: h2.protokoll, gefunden: gefundenAus(dort), neustart: h2.grund === 'fassung' ? neustartArt(dort, { ...r, gestartet: z.gestartet ?? r.gestartet }, this.umfeld.protokoll) : undefined })
    }
    const zugang = z.zugang
    const kennung = z.kennung

    // 3. Tunnel auf einen Unix-Socket in einem privaten Ordner. ExitOnForwardFailure, damit ssh nicht ohne
    // Weiterleitung weiterläuft; StreamLocalBindUnlink räumt einen Rest, StreamLocalBindMask gibt ihm 0600.
    const sock = path.join(tunnelOrdner(), `${this.name}.sock`)
    weg(sock)
    const tn = spawn(sshBefehl(), [...SSH_GRUND, '-o', 'ExitOnForwardFailure=yes', '-o', 'StreamLocalBindUnlink=yes', '-o', 'StreamLocalBindMask=0177', '-L', `${sock}:127.0.0.1:${zugang.port}`, '--', r.ziel, 'cat >/dev/null'], { stdio: ['pipe', 'ignore', 'ignore'] })
    tn.on('error', () => undefined)
    tn.stdin?.on('error', () => undefined)
    this.tunnel = tn
    this.sock = sock
    let beendet = false
    tn.once('exit', () => { beendet = true; if (this.tunnel === tn) this.abriss(gen) })
    const bis = Date.now() + this.zeiten.schrittMs
    while (!beendet && gilt() && !(await socketOffen(sock))) {
      if (Date.now() > bis) break
      await warte(100)
    }
    if (!gilt()) return
    if (beendet || !(await socketOffen(sock))) return this.spaeter('getrennt', 'nichtErreichbar')

    // 4. und 5. Nachweis am Ende des Tunnels, erst dann der Kanal mit dem Schlüssel.
    const ws = await anmelden(sock, zugang.schluessel, kennung, this.zeiten.schrittMs)
    if (!gilt()) { ws?.trennen(); return }
    if (!ws) return this.spaeter('gestoert', 'endpunkt')
    this.ws = ws
    ws.on('zu', () => { if (this.ws === ws) this.abriss(gen) })
    // Nichts, was der Kern dort schickt, darf diesen Kern beenden: ein Fehler beim Verarbeiten verwirft nur die Nachricht.
    ws.on('nachricht', (text: string) => { this.zuletzt = Date.now(); try { this.empfangen(text) } catch { /* verworfen */ } })
    this.zuletzt = Date.now()
    // Was vor einem Abriss abonniert war, gilt weiter.
    if (this.ereignisse) ws.senden(kodieren({ nr: 0, ruf: 'fernAbo', args: [true] }))
    for (const sid of this.terminals) ws.senden(kodieren({ nr: 0, ruf: 'fernTerminal', args: [sid, true] }))
    this.dort = { port: zugang.port, seiten: seitenSchluessel(zugang.schluessel) }
    this.puls = setInterval(() => {
      if (Date.now() - this.zuletzt > this.zeiten.stilleMs) return this.abriss(gen)
      ws.senden(kodieren({ nr: 0, ruf: 'puls', args: [] }))
    }, this.zeiten.pulsMs)

    // 6. Was der Kern dort kann (R-75). Ein Kern vor R-75 kennt die Frage nicht und antwortet mit einem Fehler: dann gilt
    // der Grundstock seiner Nummer. Nennt er selbst eine andere Nummer als über SSH, wird nicht verbunden.
    const pDort = zugang.protokoll ?? 0
    let faehig: unknown = null
    try { faehig = await this.senden(ws, 'fernFaehigkeiten', [], this.zeiten.schrittMs) } catch { /* älter: Grundstock */ }
    if (!gilt()) return
    if (this.ws !== ws) return this.spaeter('verbindet', 'abgerissen')
    const gg = gegenueberLesen(faehig, pDort, zugang.fassung)
    if (gg.protokoll !== this.umfeld.protokoll) {
      return this.spaeter('gestoert', 'fassung', { fassung: { hier: this.umfeld.fassung, dort: zugang.fassung }, protokoll: { hier: this.umfeld.protokoll, dort: gg.protokoll }, gefunden: gefundenAus({ ...z, kernLaeuft: true, kernPid: zugang.pid }) })
    }
    this.gegenueber = gg
    const fehlt = fehltDort(gg)

    const merken: Partial<Rechner> = {}
    if (!r.kennung) merken.kennung = kennung
    if (!r.anzeige && z.rechnerName) merken.anzeige = z.rechnerName.slice(0, 64)
    if (Object.keys(merken).length) this.umfeld.merken(this.name, merken)
    this.versuche = 0
    this.setzen({
      zustand: 'verbunden', kernPid: zugang.pid, naechsterVersuch: undefined,
      fassung: { hier: this.umfeld.fassung, dort: zugang.fassung }, protokoll: { hier: this.umfeld.protokoll, dort: gg.protokoll },
      fehlt: fehlt.methoden.length || fehlt.ereignisse.length ? fehlt : undefined,
    })
    // Offene Terminals leben weiter: sie holen ihren Bildschirm neu, wie nach einer verlorenen Anbindung.
    for (const sid of this.terminals) this.emit('ereignis', 'neu-verbunden', [sid])
  }

  /**
   * Was der Kern dort schickt: Antworten auf eigene Aufrufe und abonnierte Ereignisse, sonst nichts. Ein Aufruf
   * (`ruf`) oder eine Frage an eine Hülle (`frage`) von dort wird nicht beachtet: der Kern dort steuert hier nichts.
   */
  private empfangen(text: string): void {
    let m: { nr?: number; wert?: unknown; fehler?: string; ereignis?: unknown; args?: unknown }
    try { m = dekodieren(text) } catch { return }
    if (typeof m?.ereignis === 'string' && Array.isArray(m.args)) {
      if (m.ereignis === 'ausgabe' ? this.terminals.has(String(m.args[0])) : this.ereignisse && (FERN_EREIGNISSE as readonly string[]).includes(m.ereignis)) this.emit('ereignis', m.ereignis, m.args)
      return
    }
    if (typeof m?.nr !== 'number' || m.nr === 0) return
    const p = this.offen.get(m.nr)
    if (!p) return
    this.offen.delete(m.nr)
    clearTimeout(p.uhr)
    if (m.fehler !== undefined) p.nein(new Error(String(m.fehler)))
    else p.ja(m.wert)
  }
}

/** Ein Aufruf, den der Kern dort nicht kennt, weil er älter ist (R-75); die Meldung ist für den Menschen. */
export class ZuAlt extends Error {
  readonly zuAlt = true
}

export function grundText(g: Grund, w: { name: string; hier?: string; dort?: string; ph?: number | string; pd?: number | string }): string {
  return t(`fern.grund.${g}`, w)
}
