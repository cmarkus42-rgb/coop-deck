/**
 * Den Kern finden, starten und beenden (R-59), für das Fenster und für `coop kern`. Ohne Electron.
 *
 * Wie sich Fenster und Kern finden: Der Kern schreibt beim Start `oberflaeche-zugang.json` in den
 * Zustandsordner (Rechte 0600) mit PID, Port, Fassung und dem Schlüssel der Oberfläche. Die Datei ist
 * getrennt von `verbindung.json`, die jede Session für `coop` liest: Sessions bekommen den Schlüssel weder
 * in ihre Umgebung noch in eine Datei, die sie brauchen. Eine Session mit den Shell-Rechten des Menschen
 * kann die Datei trotzdem lesen und sich damit als Oberfläche ausgeben (heikle Einstellungen bestätigen, in Sessions
 * tippen, über den Schlüssel der Seiten Projektdateien schreiben). Ohne Sandbox ist das nicht zu verhindern: dieselbe
 * Session ändert jede Datei des Menschen auch direkt. R-53 trennt nur, was über den Server geht: das Token aus
 * `verbindung.json` öffnet allein `/api/cli`, die Wege der Seiten verlangen den Schlüssel der Seiten (`server.ts`).
 *
 * Gilt die Datei? Nur wenn die Besitzsperre von einem lebenden Kern mit derselben PID gehalten wird.
 * Sonst ist sie ein Rest eines abgestürzten Kerns.
 */
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { APP_ROOT, HOME, ensureDir, readJson, writeFileAtomic } from './basis'
import { KERN_BESETZT, KERN_KENNUNG, SPERRE, sperreHalter } from './sperre'
import type { Signatur } from './signatur'

export const ZUGANG = path.join(HOME, 'oberflaeche-zugang.json')
export const KERN_LOG = path.join(HOME, 'kern.log')
/**
 * Zugang für andere Rechner (R-62): dieselben Angaben, aber mit dem Fernschlüssel statt dem der Oberfläche. Nur
 * diese Datei liest ein anderer Deck über SSH; der Fernschlüssel öffnet eine Fernverbindung mit der festen Liste aus
 * `fern/freigabe.ts`, nie die volle Oberfläche.
 */
export const FERN_ZUGANG = path.join(HOME, 'fern-zugang.json')

export interface KernZugang {
  pid: number; port: number; schluessel: string; fassung: string; seit: string
  /** Nummer des Fernprotokolls (R-75); fehlt bei einem Kern vor R-75. */
  protokoll?: number
  /** Ordner des Decks, aus dem dieser Kern stammt: ein anderer Rechner nennt ihn bei abweichender Fassung (R-61). */
  ort?: string
  /**
   * Wie die App des Kerns signiert ist (R-95); fehlt bei einem Kern davor. `coop rechner test` liest es auf der
   * Gegenseite aus dieser Datei und nimmt dort nur bekannte Werte an.
   */
  signatur?: Signatur
  /** Commit, aus dem die App gebaut ist (R-99); fehlt bei einem Kern davor oder wenn er unbekannt ist. Der Tausch prüft daran, ob die neue App läuft. */
  commit?: string
}

export function zugangSchreiben(z: KernZugang): void {
  writeFileAtomic(ZUGANG, JSON.stringify(z) + '\n', 0o600)
}

export function fernZugangSchreiben(z: KernZugang): void {
  writeFileAtomic(FERN_ZUGANG, JSON.stringify(z) + '\n', 0o600)
}

/** Entfernt die Zugangsdateien, wenn sie zu diesem Prozess gehören. */
export function zugangEntfernen(pid = process.pid): void {
  for (const datei of [ZUGANG, FERN_ZUGANG]) {
    if (readJson<KernZugang | null>(datei, null)?.pid !== pid) continue
    try { fs.unlinkSync(datei) } catch { /* schon weg */ }
  }
}

export interface KernLage {
  /** Ein lebender Kern hält die Sperre. */
  laeuft: boolean
  /** … und hat seinen Zugang geschrieben: er nimmt Verbindungen an. */
  bereit: boolean
  pid?: number
  seit?: string
  zugang?: KernZugang
}

export function kernLage(): KernLage {
  const h = sperreHalter(SPERRE, KERN_KENNUNG)
  if (!h) return { laeuft: false, bereit: false }
  const z = readJson<KernZugang | null>(ZUGANG, null)
  const gilt = !!z && z.pid === h.pid && Number.isInteger(z.port) && typeof z.schluessel === 'string'
  return { laeuft: true, bereit: gilt, pid: h.pid, seit: h.seit, zugang: gilt ? z! : undefined }
}

/** Womit der Kern gestartet wird. Vorgabe: das Bündel des Kerns mit dem Node, in dem dieser Prozess läuft. */
export interface KernProgramm { programm: string; argumente: string[]; env?: NodeJS.ProcessEnv; cwd?: string }

export const KERN_SKRIPT = path.join(APP_ROOT, 'dist', 'kern', `${KERN_KENNUNG}.js`)

/**
 * Electron als Node (`ELECTRON_RUN_AS_NODE`): In der gepackten App gibt es kein installiertes Node, aber das
 * Node in Electron; es ist dasselbe, mit dem der Kern gebaut und geprüft ist. Mit einem gewöhnlichen Node
 * stört die Variable nicht. Der Kern entfernt sie gleich beim Start aus seiner Umgebung.
 */
export function kernProgramm(node = process.execPath): KernProgramm {
  return { programm: node, argumente: [KERN_SKRIPT], env: { ELECTRON_RUN_AS_NODE: '1' } }
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class KernStartFehler extends Error {}

/**
 * Sorgt dafür, dass ein Kern läuft, und liefert seinen Zugang. Läuft keiner, startet es einen, abgetrennt:
 * er überlebt das Fenster, das ihn gestartet hat. Startet zugleich ein anderer (zweites Fenster, Dienst),
 * gewinnt einer die Sperre, und beide verbinden sich mit ihm.
 */
export async function kernSicherstellen(o: { programm?: KernProgramm; ms?: number; env?: NodeJS.ProcessEnv } = {}): Promise<KernZugang> {
  const bis = Date.now() + (o.ms ?? 20000)
  let l = kernLage()
  if (l.bereit) return l.zugang!
  let kind: ReturnType<typeof spawn> | null = null
  let ende: number | null = null
  if (!l.laeuft) {
    const p = o.programm ?? kernProgramm()
    ensureDir(HOME)
    const log = fs.openSync(KERN_LOG, 'a')
    try {
      kind = spawn(p.programm, p.argumente, { detached: true, stdio: ['ignore', log, log], env: { ...process.env, ...o.env, ...p.env }, cwd: p.cwd ?? HOME })
    } finally {
      fs.closeSync(log)
    }
    kind.on('exit', (code) => { ende = code ?? -1 })
    kind.on('error', () => { ende = -1 })
    kind.unref()
  }
  while (Date.now() < bis) {
    l = kernLage()
    if (l.bereit) return l.zugang!
    // Der eigene Start endet: mit KERN_BESETZT hat ein anderer gewonnen, auf ihn wird weiter gewartet.
    if (ende !== null && ende !== KERN_BESETZT && !l.laeuft) throw new KernStartFehler(`exit ${ende}`)
    await warte(100)
  }
  throw new KernStartFehler('timeout')
}

/** Beendet den laufenden Kern (SIGTERM) und wartet, bis seine Sperre frei ist. Liefert, ob einer lief. */
export async function kernBeenden(ms = 15000): Promise<boolean> {
  const l = kernLage()
  if (!l.laeuft || !l.pid) return false
  try { process.kill(l.pid, 'SIGTERM') } catch { return false }
  const bis = Date.now() + ms
  while (Date.now() < bis) {
    if (!sperreHalter(SPERRE, KERN_KENNUNG)) return true
    await warte(100)
  }
  throw new KernStartFehler('stop-timeout')
}
