/**
 * Schutz vor einem zweiten Deck im selben Zustandsordner (R-76).
 *
 * Ein Deck älterer Bauart (Kern im Fenster, vor R-59) kennt die Besitzsperre des Kerns nicht. Startet es neben einem
 * laufenden Kern, schreibt es `verbindung.json` und `bin/coop` auf sich um, bindet die Sessions ein zweites Mal an und
 * schreibt Sessions, Projekte und Einstellungen aus seinem eigenen Stand zurück: Was der Kern inzwischen geschrieben
 * hat, ginge verloren (gemessen am 15.12.2026: alte Sessions liefen danach mit dem `coop` des alten Bündels).
 *
 * Die einzige Stelle, an der ein solches Deck vor allem anderen haltmacht, ist Electrons Einzelinstanz-Sperre im
 * Ordner `electron` des Zustands (`app.requestSingleInstanceLock`, Chromiums ProcessSingleton). Solange ein Fenster
 * offen ist, hält es diese Sperre selbst: Ein zweites Deck meldet sich dann bei ihm und endet. Ohne Fenster war sie frei.
 * Darum hält der Kern sie, solange kein Fenster mit ihm verbunden ist, und beantwortet die Anmeldung wie ein Fenster
 * mit „ACK“: Das alte Deck endet, bevor es eine Datei anfasst.
 *
 * Was Chromium dabei erwartet (process_singleton_posix.cc), und warum es so gebaut ist:
 * - `SingletonLock` ist ein Symlink auf `<Rechnername>-<PID>`. Das startende Deck prüft, ob der Prozess lebt und
 *   dasselbe Programm ist (gleicher Dateiname des Programms; der Kern läuft im gepackten Deck mit dem Programm
 *   des Bündels, `Coop Deck`). Ist er es nicht, gilt die Sperre als verwaist und es macht weiter: Dann greift nur die
 *   Meldung unten (verbindung.json). So ist es beim Kern aus dem Quelltext unter Node.
 * - `SingletonSocket` zeigt auf einen Unix-Socket in einem eigenen Ordner, `SingletonCookie` auf denselben Zufallswert
 *   wie die Datei `SingletonCookie` in diesem Ordner. Erst nach dem Vergleich verbindet das startende Deck.
 * - Es schreibt `START\0<Ordner>\0<Anzahl>\0<argv…>`, schließt seine Schreibseite und wartet auf `ACK`. Kommt keine Antwort, beendet es den
 *   Halter der Sperre mit SIGKILL. Darum antwortet der Kern sofort, sobald die Nachricht vollständig ist, und erst
 *   dann (früher abgebrochen hieße für das Deck: Halter tot, töten).
 * - Der Socket entsteht vor der Sperre: Wer die Sperre sieht, findet den Socket schon.
 *
 * Das neue Fenster gibt eine Sperre, die der Kern hält, vor seinem eigenen `requestSingleInstanceLock` frei
 * (`platzhalterFreigeben`); sonst bekäme es selbst das „ACK“ und endete.
 *
 * Kein Electron hier: Der Kern läuft auch ohne Fenster unter Node.
 */
import crypto from 'crypto'
import { execFile, execFileSync } from 'child_process'
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import { HOME } from './basis'
import { KERN_KENNUNG, lebtAlsKern } from './sperre'

/** Ordner für Electrons eigene Daten (`userData`); dort liegt auch die Einzelinstanz-Sperre. */
export const ELECTRON_ORDNER = path.join(HOME, 'electron')

const LOCK = 'SingletonLock'
const SOCKET = 'SingletonSocket'
const COOKIE = 'SingletonCookie'

export interface SperrZiel { rechner: string; pid: number }

const lies = (p: string): string | null => { try { return fs.readlinkSync(p) } catch { return null } }
const weg = (p: string) => { try { fs.unlinkSync(p) } catch { /* schon weg */ } }

/** Wer die Einzelinstanz-Sperre im Ordner hält, laut Symlink; `null`, wenn es keine gibt. */
export function sperrZiel(ordner = ELECTRON_ORDNER): SperrZiel | null {
  const z = lies(path.join(ordner, LOCK))
  if (!z) return null
  const i = z.lastIndexOf('-')
  const pid = Number(z.slice(i + 1))
  return i > 0 && Number.isInteger(pid) && pid > 0 ? { rechner: z.slice(0, i), pid } : { rechner: '', pid: 0 }
}

const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' } }

/** Name des Programms eines Prozesses (ohne Ordner), oder `null`, wenn es ihn nicht gibt. */
function programm(pid: number): string | null {
  if (!lebt(pid)) return null
  try {
    if (process.platform === 'linux') return path.basename(fs.readlinkSync(`/proc/${pid}/exe`))
    return path.basename(execFileSync('ps', ['-p', String(pid), '-o', 'comm='], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()) || null
  } catch {
    return null
  }
}

/**
 * Hält ein lebender Prozess dieses Rechners die Sperre, den Electron als Halter ansähe? Dasselbe Kriterium wie Chromium:
 * gleicher Programmname. `eigenes` ist der Name des eigenen Programms; Fenster des Decks heißen `Coop Deck` oder, aus dem
 * Quelltext gestartet, `Electron`.
 */
export function sperreLebt(z: SperrZiel | null, eigenes = path.basename(process.execPath)): boolean {
  if (!z || !z.pid || z.rechner !== os.hostname()) return false
  const p = programm(z.pid)
  return !!p && (p === eigenes || p === 'Coop Deck' || p === 'Electron')
}

/**
 * Das Fenster vor `requestSingleInstanceLock`: Hält ein Kern die Sperre (Platzhalter), wird sie freigegeben. Eine Sperre
 * eines anderen Fensters bleibt, wie sie ist; dann meldet sich dieses Fenster bei ihm und endet, wie bisher.
 * Liefert die PID des Kerns, dessen Platzhalter entfernt wurde.
 */
export function platzhalterFreigeben(ordner = ELECTRON_ORDNER, kennung = KERN_KENNUNG): number | null {
  const z = sperrZiel(ordner)
  if (!z || z.rechner !== os.hostname() || z.pid === process.pid || !lebtAlsKern(z.pid, kennung)) return null
  // Die Sperre zuerst: Ohne sie verbindet niemand mehr mit dem Socket des Kerns.
  weg(path.join(ordner, LOCK))
  weg(path.join(ordner, SOCKET))
  weg(path.join(ordner, COOKIE))
  return z.pid
}

/** Was ein abgewiesenes Deck beim Anmelden geschickt hat: Arbeitsordner und Befehlszeile. */
export interface Anmeldung { ordner: string; argv: string[] }

/**
 * Hält die Einzelinstanz-Sperre im Namen des Kerns und weist jedes Deck ab, das sich anmeldet. Mehr als die Sperre
 * nimmt der Platzhalter nicht: Er überschreibt nie die Sperre eines lebenden Halters.
 */
export class Platzhalter {
  private server: net.Server | null = null
  private dir = ''
  private ziel = ''
  private cookie = ''

  constructor(private ordner = ELECTRON_ORDNER, private beiAnmeldung: (a: Anmeldung) => void = () => undefined) {}

  get haelt(): boolean {
    return !!this.server && lies(path.join(this.ordner, LOCK)) === this.ziel
  }

  /** Nimmt die Sperre, wenn sie frei oder verwaist ist. Liefert, ob der Platzhalter sie jetzt hält. */
  async halten(): Promise<boolean> {
    if (this.haelt) return true
    this.aufraeumen()
    const z = sperrZiel(this.ordner)
    // Eine eigene Sperre ohne laufenden Platzhalter ist ein Rest (etwa nach einem Fehler beim Aufbau): wie verwaist.
    if (z && z.pid !== process.pid && sperreLebt(z)) return false
    fs.mkdirSync(this.ordner, { recursive: true, mode: 0o700 })
    // Eine verwaiste Sperre (Halter tot, anderer Rechner nicht: das prüft `sperreLebt`) räumt Chromium selbst ab; hier dasselbe.
    if (z) {
      if (z.rechner && z.rechner !== os.hostname()) return false
      weg(path.join(this.ordner, LOCK))
    }
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coop-deck-'))
    this.cookie = String(crypto.randomInt(1, 2 ** 47))
    fs.symlinkSync(this.cookie, path.join(this.dir, COOKIE))
    const sock = path.join(this.dir, SOCKET)
    const server = net.createServer({ allowHalfOpen: true }, (c) => this.annehmen(c))
    server.on('error', () => undefined)
    try {
      await new Promise<void>((ja, nein) => { server.once('error', nein); server.listen(sock, () => ja()) })
    } catch {
      this.server = server
      this.aufraeumen()
      return false
    }
    server.unref()
    this.server = server
    for (const [name, wert] of [[SOCKET, sock], [COOKIE, this.cookie]] as const) {
      weg(path.join(this.ordner, name))
      fs.symlinkSync(wert, path.join(this.ordner, name))
    }
    this.ziel = `${os.hostname()}-${process.pid}`
    try {
      fs.symlinkSync(this.ziel, path.join(this.ordner, LOCK))
    } catch {
      // Ein Fenster war schneller: ihm gehört die Sperre, und Socket und Cookie gleich wieder.
      this.aufraeumen()
      return false
    }
    return true
  }

  /** Gibt die Sperre frei, aber nur, was noch dem Platzhalter gehört. */
  loslassen(): void {
    if (this.ziel && lies(path.join(this.ordner, LOCK)) === this.ziel) weg(path.join(this.ordner, LOCK))
    this.aufraeumen()
  }

  private aufraeumen(): void {
    if (this.dir) {
      if (lies(path.join(this.ordner, SOCKET)) === path.join(this.dir, SOCKET)) weg(path.join(this.ordner, SOCKET))
      if (lies(path.join(this.ordner, COOKIE)) === this.cookie) weg(path.join(this.ordner, COOKIE))
    }
    try { this.server?.close() } catch { /* schon zu */ }
    this.server = null
    if (this.dir) fs.rmSync(this.dir, { recursive: true, force: true })
    this.dir = ''
    this.ziel = ''
  }

  private annehmen(c: net.Socket): void {
    const teile: Buffer[] = []
    let n = 0
    c.on('error', () => undefined)
    c.setTimeout(10000, () => c.destroy())
    c.on('data', (d: Buffer) => { n += d.length; if (n > 1 << 20) c.destroy(); else teile.push(d) })
    // Erst wenn das startende Deck seine Schreibseite geschlossen hat: Es hat alles geschickt und wartet nur noch.
    c.on('end', () => {
      c.end('ACK')
      // Electron schickt `START\0<Ordner>\0<Anzahl>\0<argv…>` (gemessen mit Electron 45), Chromium ohne die Anzahl.
      const felder = Buffer.concat(teile).toString('utf-8').split('\0')
      if (felder[0] !== 'START') return
      const anzahl = /^\d+$/.test(felder[2] ?? '') ? Number(felder[2]) : null
      const argv = anzahl === null ? felder.slice(2) : felder.slice(3, 3 + anzahl)
      this.beiAnmeldung({ ordner: felder[1] ?? '', argv: argv.filter(Boolean) })
    })
  }
}

/** Das Bündel, aus dem der Kern stammt (macOS, gepackt), sonst `null`. */
export function eigenesBuendel(wurzel: string): string | null {
  const b = path.resolve(wurzel, '..', '..', '..')
  return process.platform === 'darwin' && b.endsWith('.app') && path.basename(path.dirname(wurzel)) === 'Resources' ? b : null
}

export interface WacheUmfeld {
  ordner?: string
  /** Ist gerade ein Fenster mit dem Kern verbunden? Dann hält es die Sperre selbst. */
  fensterDa: () => boolean
  /** PID, die `verbindung.json` nennt. */
  verbindungPid: () => number | undefined
  /** Schreibt `verbindung.json` und `bin/coop` neu, für diesen Kern. */
  zugangSchreiben: () => void
  /** Laut melden: Protokoll und Mitteilung. */
  melden: (art: 'abgewiesen' | 'fremd' | 'zurueck', werte: Record<string, string | number>) => void
  /** Ein Fenster öffnen (nach einem abgewiesenen Deck), wenn das geht. */
  fensterOeffnen?: () => void
  takt?: number
  /** So lange darf eine fremde Sperre oder Verbindungsdatei bestehen, bevor sie gemeldet wird (ein Fenster startet gerade). */
  geduld?: number
}

/**
 * Die Wache des Kerns: hält den Platzhalter, solange kein Fenster verbunden ist, meldet ein zweites Deck im selben
 * Zustand laut und stellt `verbindung.json` und `bin/coop` wieder her, sobald es weg ist.
 */
export function wacheStarten(u: WacheUmfeld): { stop: () => void; platzhalter: Platzhalter; pruefen: () => Promise<void> } {
  const ordner = u.ordner ?? ELECTRON_ORDNER
  const geduld = u.geduld ?? 20000
  let pauseBis = 0
  const platzhalter = new Platzhalter(ordner, (a) => {
    u.melden('abgewiesen', { programm: a.argv[0] ?? '?', ordner: a.ordner })
    if (!u.fensterOeffnen || u.fensterDa()) return
    // Wer das alte Deck angeklickt hat, wollte ein Deck: das neue Fenster öffnen. Die Sperre gibt der Kern dafür frei,
    // und eine Weile nimmt er sie nicht wieder, damit das Fenster sie bekommt.
    pauseBis = Date.now() + 15000
    platzhalter.loslassen()
    setTimeout(() => u.fensterOeffnen?.(), 1500).unref()
  })
  let fehltSeit = 0
  const fremdSeit = new Map<string, number>()
  const gemeldet = new Set<string>()
  let laeuft = false

  const fremd = (schluessel: string, art: 'fremd', werte: Record<string, string | number>) => {
    const seit = fremdSeit.get(schluessel) ?? Date.now()
    fremdSeit.set(schluessel, seit)
    if (Date.now() - seit < geduld || gemeldet.has(schluessel)) return
    gemeldet.add(schluessel)
    u.melden(art, werte)
  }

  const pruefen = async () => {
    if (laeuft) return
    laeuft = true
    try {
      const jetzt = Date.now()
      const gesehen = new Set<string>()
      if (u.fensterDa()) {
        if (platzhalter.haelt) platzhalter.loslassen()
        fehltSeit = 0
        pauseBis = 0
      } else if (!platzhalter.haelt) {
        const z = sperrZiel(ordner)
        if (z && sperreLebt(z)) {
          fehltSeit = 0
          if (!lebtAlsKern(z.pid)) { gesehen.add(`sperre:${z.pid}`); fremd(`sperre:${z.pid}`, 'fremd', { pid: z.pid }) }
        } else if (jetzt >= pauseBis) {
          // Frei: erst beim zweiten Blick nehmen. Ein Fenster, das gerade startet, gibt einen Platzhalter frei und nimmt
          // die Sperre im selben Atemzug; dazwischen soll der Kern nicht wieder zugreifen.
          if (!fehltSeit) fehltSeit = jetzt
          else if (jetzt - fehltSeit >= (u.takt ?? 1500)) { fehltSeit = 0; await platzhalter.halten() }
        }
      }
      // verbindung.json: Schreibt ein anderer lebender Prozess sie, ist ein zweites Deck am Werk.
      const pid = u.verbindungPid()
      if (pid !== process.pid) {
        if (pid && lebt(pid)) { gesehen.add(`verbindung:${pid}`); fremd(`verbindung:${pid}`, 'fremd', { pid }) }
        else {
          u.zugangSchreiben()
          if (pid) u.melden('zurueck', { pid })
        }
      }
      for (const k of [...fremdSeit.keys()]) if (!gesehen.has(k)) { fremdSeit.delete(k); gemeldet.delete(k) }
    } catch {
      // Die Wache darf den Kern nie stören.
    } finally {
      laeuft = false
    }
  }
  const uhr = setInterval(() => void pruefen(), u.takt ?? 1500)
  uhr.unref()
  void pruefen()
  return { stop: () => { clearInterval(uhr); platzhalter.loslassen() }, platzhalter, pruefen }
}

/** Öffnet das Bündel des Kerns als neues Fenster (macOS). */
export function buendelOeffnen(buendel: string): void {
  execFile('/usr/bin/open', ['-n', buendel], () => undefined)
}
