/**
 * Aktualisierung (R-99): nach Updates sehen und Rechner auf einen Stand bringen.
 *
 * Es gibt keine fertig signierten Pakete. Jeder Rechner baut aus dem Quelltext und signiert mit seiner eigenen Identität
 * (R-77), damit macOS die Freigaben über Neubauten behält. Ein Update ist darum: Quelltext holen → bauen → Signatur prüfen →
 * tauschen → Kern neu starten. Sessions laufen in tmux weiter.
 *
 * Die Quelle ist eine Einstellung (`aktualisierung.*`, heikel: sie bringt Code zur Ausführung):
 * - `rechner`: ein verbundener Rechner (R-61). Dieser Rechner folgt dem Stand, der **dort gerade läuft**: dem Commit,
 *   aus dem die App dort gebaut ist (`herkunft.ts`). Die Quelle ist an die feste Kennung dieses Rechners gebunden (R-60,
 *   `kennung`): festgehalten in dem Moment, in dem die Quelle wirksam wird (Wahl im Fenster oder dort bestätigt,
 *   `Deck.aktualisierungEinstellen`), geprüft vor jedem Nachsehen und Holen (`bindung`). Steht hinter dem Namen ein
 *   anderer Rechner, oder ist noch keine Kennung gebunden, geht nichts hinaus, bis die Quelle im Fenster bestätigt ist.
 *   Der Quelltext kommt als `git bundle` blockweise über die bestehende
 *   Fernverbindung (`aktualisierungStand`, `aktualisierungBuendel`, `aktualisierungLesen`). Der Rechner dort gibt ihn
 *   nur heraus, wenn bei ihm der Ordner des Quelltexts gesetzt ist, und nur den Commit seiner laufenden App.
 * - `github`: nur „nach Updates sehen“: die Versionsnummer gegen den neuesten veröffentlichten Tag. Gebaut wird nichts.
 * - `keine`: Ist der Ordner des Quelltexts gesetzt (der Quellrechner selbst), vergleicht „nach Updates sehen“ die
 *   laufende App mit `main` dieses Repositories und bietet den Bau an.
 *
 * Gebaut wird im Ordner des Quelltexts dieses Rechners (Einstellung, maschineneigen, V9): Commit holen, prüfen, dass er
 * der angekündigte ist, losgelöst auschecken, bauen (`npm ci` nur bei geänderter `package-lock.json`), die gebaute App
 * prüfen (Commit, feste Signatur), danach den vorigen Stand des Ordners wiederherstellen. Laufende Arbeit im Ordner wird
 * nie überschrieben: Ein unsauberer Baum bricht ab, bevor etwas geschieht. Der Tausch steht in `tausch.ts`.
 *
 * Mit Automatik baut der Kern im Hintergrund, sobald ein neuer Stand da ist (nur am Netzteil), und tauscht, wenn das
 * Fenster zu ist oder zehn Minuten nicht bedient wurde; sonst meldet er „Neue Fassung bereit“. Ohne Automatik nur Hinweis
 * und Knopf. Das Deck geht nur ins Netz, wenn GitHub die Quelle ist oder `npm ci` nötig wird; beides sagt es an.
 */
import { EventEmitter } from 'events'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { execFile, spawn } from 'child_process'
import { APP_ROOT, HOME, ensureDir, readJson, writeFileAtomic } from './basis'
import type { Methoden } from './kanal'
import { COMMIT, eigeneHerkunft, herkunftAus, herkunftDatei, kurzCommit, type Herkunft } from './herkunft'
import { KENNUNG_MUSTER, NAME_MUSTER } from './fern/eingabe'
import { CODESIGN, eigenesBuendelAus, signaturAusAusgabe, type Signatur } from './signatur'
import { KERN_SKRIPT } from './kernlauf'
import { HELFER_DATEI } from './tausch-helfer'
import { dateiOps, tagebuchLesen, tauschNachlesen, type TauschPlan } from './tausch'
import { signatur as signaturEinstellung } from '../../scripts/app-einstellung.mjs'
import { FASSUNG } from './fassung'
import { t, type Schluessel } from '../texte'

export type QuellArt = 'keine' | 'rechner' | 'github'
export const QUELL_ARTEN: readonly QuellArt[] = ['keine', 'rechner', 'github']

/** Einstellung des Kerns (`einstellungen.json`, Abschnitt `aktualisierung`). Ein neues Feld gehört in `FELDER` (`einstellungen.ts`). */
export interface AktualisierungEinstellung {
  quelle?: QuellArt
  /** Name des Rechners, wenn die Quelle ein Rechner ist (wie in der Liste der Rechner). */
  rechner?: string
  /**
   * Kennung dieses Rechners (R-60), festgehalten, als die Quelle wirksam wurde. Setzt nur `Deck.aktualisierungEinstellen`
   * aus der Liste der Rechner, nie ein Wert von außen; eine Session erreicht sie nicht (`einstellungen.ts`).
   */
  kennung?: string
  /** Ordner des Quelltexts dieses Rechners: hier wird gebaut, hier liegt am Quellrechner das Repository. */
  ordner?: string
  /** Im Hintergrund bauen und tauschen. Vorgabe: aus. */
  automatik?: boolean
}

/** Methoden, die ein Rechner als Quelle kennen muss (R-75: Ergänzung des Fernprotokolls 1, alle in eigener Fassung). */
export const AKTUALISIERUNG_FERN = ['aktualisierungStand', 'aktualisierungBuendel', 'aktualisierungLesen'] as const

/** So lange darf das Fenster unbedient sein, bevor die Automatik tauscht. */
export const RUHE_MS = 10 * 60000
/** So oft sieht der Kern bei einem Rechner als Quelle nach (über die bestehende Verbindung, ohne Netz). */
export const SEHEN_MS = 15 * 60000
const TAKT_MS = 60000
export const BLOCK = 2 * 1024 * 1024
/** Größer wird kein Bündel angenommen. */
export const BUENDEL_MAX = 2 * 1024 * 1024 * 1024
const REF_AUSGABE = 'refs/coop-deck/ausgabe'
const REF_QUELLE = 'refs/coop-deck/quelle'
const STAND_MS = 8000
const BUENDEL_MS = 10 * 60000
const LESEN_MS = 120000

export const ORDNER = path.join(HOME, 'aktualisierung')

/** Was „Nach Updates sehen“ ergab. */
export interface Sicht {
  art: 'gleich' | 'neu' | 'keineQuelle' | 'bestaetigen' | 'ohneOrdner' | 'nichtVerbunden' | 'kannNicht' | 'nichtUebertragbar' | 'unbekannt' | 'fehler'
  text: string
  /** Commit der App hier, als nachgesehen wurde. Läuft inzwischen ein anderer (nach einem Tausch), gilt die Sicht nicht mehr. */
  hier?: string | null
  /** Commit und Fassung an der Quelle (Rechner oder `main`), Version (GitHub). Werte von dort: geprüft und gekürzt. */
  commit?: string
  fassung?: string
  version?: string
  zeit: string
}

export interface Bereit { commit: string; app: string; version?: string; zeit: string }
export interface Fehlschlag { schritt: string; text: string; zeit: string; commit?: string }

export type Arbeit = 'ruht' | 'sieht' | 'prueft' | 'holt' | 'npm' | 'baut' | 'tauscht'

/** Was die Einstellungen und `coop aktualisierung stand` zeigen. */
export interface AktualisierungLage {
  einstellung: Required<Pick<AktualisierungEinstellung, 'quelle' | 'automatik'>> & Pick<AktualisierungEinstellung, 'rechner' | 'ordner'>
  hier: { fassung: string; version: string; commit: string | null; sauber: boolean }
  rechner: string[]
  /** Bindung der Quelle an die Kennung des Rechners (nur mit einem Rechner als Quelle); Kennungen gekürzt. */
  bindung?: { gebunden?: string; dort?: string; passt: boolean }
  sicht?: Sicht
  arbeit: Arbeit
  bereit?: Bereit
  fehler?: Fehlschlag
  tausch?: { ok: boolean; text: string; zeit: string }
  /** Fenster zu oder zehn Minuten unbedient. */
  ruhe: boolean
  fenster: boolean
  netzteil?: boolean
  /** Kann hier getauscht werden (macOS, App-Bündel)? */
  tauschbar: boolean
}

/** Ein Schritt scheiterte; `schritt` sagt welcher, `text` warum (für den Menschen). */
/** Was in die App geht; dieselbe Liste wie in `build.mjs` (Herkunft). */
export const APP_TEILE = ['src', 'scripts', 'typen', 'mobil', 'anleitung', 'modelle', 'build', 'build.mjs', 'package.json', 'package-lock.json', 'tsconfig.json']

export class AktFehler extends Error {
  constructor(readonly schritt: string, text: string) { super(text) }
}

export interface Lauf { code: number; aus: string; err: string }

/** Was die Aktualisierung von außen braucht; Tests ersetzen es. */
export interface Umfeld {
  system: string
  jetzt(): number
  herkunft(): Herkunft
  fassung: string
  version: string
  /** Adresse des öffentlichen Repositories (`package.json`), oder nichts. */
  repository?: string
  git(args: string[], cwd: string, ms?: number): Promise<Lauf>
  /** Name der Signatur-Identität dieses Rechners (R-77), aus der Umgebung oder `signatur.lokal` im Ordner. */
  identitaet(ordner: string): string | undefined
  /** Baut: `npm ci` (falls verlangt), `node build.mjs`, `node scripts/app.mjs` mit der Stufe als Ausgabe. */
  bauen(o: { ordner: string; stufe: string; npm: boolean; log: string; commit: string }): Promise<{ schritt: 'npm' | 'bau' | 'app'; code: number }>
  /** Signatur einer gebauten App. */
  signaturVon(app: string): Promise<Signatur>
  netzteil(): Promise<boolean | undefined>
  /** Tags des öffentlichen Repositories (`git ls-remote --tags`). */
  tags(url: string): Promise<string[]>
  /** Ort der laufenden App, oder `null` (kein Bündel, kein macOS). */
  buendel(): string | null
  /** Startet den Helfer des Tauschs, losgelöst; liefert seine PID. */
  helferStarten(tagebuch: string): number | undefined
}

/** Der Weg zu den anderen Rechnern, soweit die Aktualisierung ihn braucht (`Fernrechner`). */
export interface Ferne {
  verbunden(): string[]
  lage(): { name: string; kennung?: string; fehlt?: { methoden: string[] }; fassung?: { hier: string; dort: string } }[]
  ruf(name: string, methode: string, args: unknown[], ms?: number): Promise<unknown>
}

/** Was die Aktualisierung vom Kern braucht. */
export interface Anbindung {
  einstellung(): AktualisierungEinstellung
  /** Meldung an den Menschen (Mitteilung am Rechner). */
  mitteilen(titel: string, text: string): void
  /** Ist hier eine Oberfläche verbunden (ein Mensch kann klicken)? */
  oberflaeche(): boolean
  /** Ist die Hülle eines Fensters verbunden? */
  huelle(): boolean
  /** Bittet das Fenster, sich zu schließen (vor dem Tausch). */
  fensterBeenden(): Promise<void>
}

// --- Prüfen, was von dort kommt (V10) -----------------------------------------------------------

/** Anzeigetext von einem anderen Rechner: ohne Steuerzeichen, gekürzt. */
export const fremdText = (v: unknown, max = 80): string | undefined => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) || undefined : undefined)
const fremdCommit = (v: unknown): string | undefined => (typeof v === 'string' && COMMIT.test(v) ? v : undefined)

/** Kennung eines Rechners zum Anzeigen: gekürzt wie in `coop rechner test`. */
export const kurzKennung = (k?: string | null): string => (k && KENNUNG_MUSTER.test(k) ? `${k.slice(0, 8)}…` : t('akt.kennungKeine'))

/** Versionsnummer `1.2.3` aus einem Tag (`v1.2.3`, `1.2.3`); anderes zählt nicht. */
export function versionAusTag(tag: string): number[] | null {
  const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(tag.trim())
  return m ? m.slice(1).map(Number) : null
}

const vergleich = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

/** Neuester Tag mit Versionsnummer aus der Ausgabe von `git ls-remote --tags --refs`. */
export function neuesterTag(zeilen: string[]): { tag: string; v: number[] } | null {
  let best: { tag: string; v: number[] } | null = null
  for (const z of zeilen) {
    const m = /\trefs\/tags\/(\S+)$/.exec(z) ?? /^refs\/tags\/(\S+)$/.exec(z.trim())
    const tag = m?.[1] ?? z.trim()
    const v = versionAusTag(tag)
    if (v && (!best || vergleich(v, best.v) > 0)) best = { tag, v }
  }
  return best
}

/** Adresse aus `package.json` (`git+https://github.com/x/y.git`) als `https://…`; nur GitHub. */
export function githubAdresse(roh: unknown): string | undefined {
  const s = typeof roh === 'string' ? roh : roh && typeof roh === 'object' ? (roh as { url?: unknown }).url : undefined
  if (typeof s !== 'string') return undefined
  const u = s.replace(/^git\+/, '')
  return /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(\.git)?$/.test(u) ? u : undefined
}

// --- Echtes Umfeld -----------------------------------------------------------------------------

function lauf(befehl: string, args: string[], o: { cwd: string; ms?: number; env?: NodeJS.ProcessEnv }): Promise<Lauf> {
  return new Promise((fertig) => {
    try {
      execFile(befehl, args, { cwd: o.cwd, timeout: o.ms ?? 120000, maxBuffer: 16 * 1024 * 1024, encoding: 'utf-8', env: o.env ?? process.env }, (e, aus, err) => {
        const code = e ? (typeof (e as { code?: unknown }).code === 'number' ? (e as { code: number }).code : -1) : 0
        fertig({ code, aus: String(aus ?? ''), err: String(err ?? (e ? e.message : '')) })
      })
    } catch (e) {
      fertig({ code: -1, aus: '', err: (e as Error).message })
    }
  })
}

/** Ein Schritt des Baus mit Ausgabe ins Protokoll; Exit-Code, -2 wenn das Programm fehlt. */
function schritt(befehl: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; log: string; ms: number }): Promise<number> {
  return new Promise((fertig) => {
    const fd = fs.openSync(o.log, 'a')
    fs.writeSync(fd, `\n$ ${befehl} ${args.join(' ')}\n`)
    let k: ReturnType<typeof spawn>
    try {
      k = spawn(befehl, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', fd, fd] })
    } catch {
      fs.closeSync(fd)
      return fertig(-2)
    }
    fs.closeSync(fd)
    const uhr = setTimeout(() => k.kill('SIGTERM'), o.ms)
    k.on('error', (e) => { clearTimeout(uhr); fertig((e as NodeJS.ErrnoException).code === 'ENOENT' ? -2 : -1) })
    k.on('exit', (code) => { clearTimeout(uhr); fertig(code ?? -1) })
  })
}

/** `COOP_DECK_BAU`: ein Programm, das Bau und Prüfung der Signatur nachstellt (Tests; nie für den echten Bau). */
function bauAttrappe(): string | undefined {
  return process.env.COOP_DECK_BAU || undefined
}

export function echtesUmfeld(): Umfeld {
  const paket = readJson<{ version?: string; repository?: unknown }>(path.join(APP_ROOT, 'package.json'), {})
  return {
    system: process.platform,
    jetzt: () => Date.now(),
    herkunft: () => eigeneHerkunft(),
    fassung: FASSUNG,
    version: typeof paket.version === 'string' ? paket.version : FASSUNG.split('+')[0],
    repository: githubAdresse(paket.repository),
    git: (args, cwd, ms) => lauf('git', args, { cwd, ms }),
    identitaet: (ordner) => (bauAttrappe() ? 'probe' : signaturEinstellung(ordner, process.env)?.wert),
    bauen: async (o) => {
      const env: NodeJS.ProcessEnv = { ...process.env, COOP_DECK_RELEASE: o.stufe, COOP_AKT_COMMIT: o.commit }
      delete env.ELECTRON_RUN_AS_NODE
      const ms = 30 * 60000
      const attrappe = bauAttrappe()
      if (attrappe) return { schritt: 'app', code: await schritt(process.execPath, [attrappe, 'bauen'], { cwd: o.ordner, env, log: o.log, ms }) }
      if (o.npm) {
        const c = await schritt('npm', ['ci'], { cwd: o.ordner, env, log: o.log, ms })
        if (c) return { schritt: 'npm', code: c }
      }
      const b = await schritt('node', ['build.mjs'], { cwd: o.ordner, env, log: o.log, ms })
      if (b) return { schritt: 'bau', code: b }
      const arch = process.arch === 'arm64' ? '--arm64' : '--x64'
      return { schritt: 'app', code: await schritt('node', ['scripts/app.mjs', '--mac', 'dir', arch], { cwd: o.ordner, env, log: o.log, ms }) }
    },
    signaturVon: async (app) => {
      const attrappe = bauAttrappe()
      if (attrappe) { const r = await lauf(process.execPath, [attrappe, 'signatur', app], { cwd: path.dirname(app) }); return r.aus.trim() === 'fest' ? 'fest' : 'adhoc' }
      const d = await lauf(CODESIGN, ['-d', '-v', '-r-', app], { cwd: path.dirname(app), ms: 30000 })
      if (d.code) return 'unbekannt'
      const v = await lauf(CODESIGN, ['--verify', '--deep', '--strict', app], { cwd: path.dirname(app), ms: 120000 })
      const s = signaturAusAusgabe(`${d.aus}\n${d.err}`)
      return s === 'fest' && v.code ? 'adhoc' : s
    },
    netzteil: async () => {
      if (process.platform !== 'darwin') return undefined
      const r = await lauf('/usr/bin/pmset', ['-g', 'batt'], { cwd: HOME, ms: 5000 })
      return /'AC Power'/.test(r.aus) ? true : /'Battery Power'/.test(r.aus) ? false : undefined
    },
    tags: async (url) => {
      const r = await lauf('git', ['ls-remote', '--tags', '--refs', url], { cwd: HOME, ms: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
      if (r.code) throw new Error(r.err.split('\n')[0]?.slice(0, 200) || `git ls-remote ${r.code}`)
      return r.aus.split('\n').filter(Boolean)
    },
    buendel: () => eigenesBuendelAus(process.execPath, APP_ROOT, process.platform),
    helferStarten: (tagebuch) => {
      ensureDir(ORDNER)
      const kopie = path.join(ORDNER, HELFER_DATEI)
      fs.copyFileSync(KERN_SKRIPT, kopie)
      const log = fs.openSync(path.join(ORDNER, 'tausch.log'), 'a')
      try {
        const k = spawn(process.execPath, [kopie, '--tausch', tagebuch], { detached: true, stdio: ['ignore', log, log], cwd: HOME, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', COOP_DECK_HOME: HOME } })
        k.on('error', () => undefined)
        k.unref()
        return k.pid
      } finally {
        fs.closeSync(log)
      }
    },
  }
}

/** SHA-256 einer Datei, gelesen in Stücken (ein Bündel kann groß sein). */
function pruefsumme(datei: string): Promise<string> {
  return new Promise((ok, nein) => {
    const h = crypto.createHash('sha256')
    fs.createReadStream(datei).on('data', (d) => h.update(d)).on('error', nein).on('end', () => ok(h.digest('hex')))
  })
}

// --- Die Aktualisierung ------------------------------------------------------------------------

interface Gespeichert { sicht?: Sicht; bereit?: Bereit; fehler?: Fehlschlag; tausch?: { ok: boolean; text: string; zeit: string } }

const zeit = (u: Umfeld) => new Date(u.jetzt()).toISOString()

export class Aktualisierung extends EventEmitter {
  private arbeit: Arbeit = 'ruht'
  private stand: Gespeichert
  private letzteBedienung: number
  private letzteSicht = 0
  private uhr: ReturnType<typeof setInterval> | null = null
  private gemeldet = new Set<string>()
  private netz: boolean | undefined
  /** Ausgegebene Bündel (Quellseite): je Kennung Datei und Größe. Höchstens eines zugleich. */
  private ausgabe = new Map<string, { datei: string; groesse: number; zeit: number }>()
  readonly ordner: string

  constructor(private a: Anbindung, private ferne: Ferne, private u: Umfeld = echtesUmfeld(), o: { ordner?: string } = {}) {
    super()
    this.ordner = o.ordner ?? ORDNER
    this.stand = readJson<Gespeichert>(this.datei('stand.json'), {})
    this.letzteBedienung = u.jetzt()
  }

  private datei(n: string): string { return path.join(this.ordner, n) }
  private speichern(): void { writeFileAtomic(this.datei('stand.json'), JSON.stringify(this.stand, null, 2) + '\n') }
  private gesetzt(): AktualisierungEinstellung { return this.a.einstellung() ?? {} }
  private geaendert(): void { this.emit('lage', this.lage()) }

  start(): void {
    // Bündel, die ein voriger Lauf zum Abholen bereitgelegt hatte, gelten nicht mehr (ihre Kennung kennt niemand).
    fs.rmSync(path.join(this.ordner, 'ausgabe'), { recursive: true, force: true })
    this.nachlesen()
    this.uhr = setInterval(() => void this.takt().catch(() => undefined), TAKT_MS)
    this.uhr.unref?.()
  }

  stop(): void {
    if (this.uhr) clearInterval(this.uhr)
    this.uhr = null
    for (const x of this.ausgabe.values()) fs.rmSync(x.datei, { force: true })
    this.ausgabe.clear()
  }

  // --- Ruhe des Fensters ---------------------------------------------------------------------

  /** Die Oberfläche meldet eine Bedienung (Taste, Klick). */
  bedient(): void { this.letzteBedienung = this.u.jetzt() }

  /** Eine Oberfläche kam oder ging. Kommt sie, zählt das als Bedienung. */
  oberflaecheGeaendert(da: boolean): void { if (da) this.bedient() }

  ruhe(): boolean {
    return !this.a.oberflaeche() || this.u.jetzt() - this.letzteBedienung >= RUHE_MS
  }

  // --- Lage --------------------------------------------------------------------------------

  lage(): AktualisierungLage {
    const e = this.gesetzt()
    const h = this.u.herkunft()
    const sicht = this.sicht()
    let bindung: AktualisierungLage['bindung']
    if (e.quelle === 'rechner' && e.rechner) {
      const dort = this.ferne.lage().find((l) => l.name === e.rechner)?.kennung
      bindung = { ...(e.kennung ? { gebunden: kurzKennung(e.kennung) } : {}), ...(dort ? { dort: kurzKennung(dort) } : {}), passt: this.bindung(e.rechner).passt }
    }
    return {
      einstellung: { quelle: e.quelle ?? 'keine', automatik: e.automatik === true, ...(e.rechner ? { rechner: e.rechner } : {}), ...(e.ordner ? { ordner: e.ordner } : {}) },
      hier: { fassung: this.u.fassung, version: this.u.version, commit: h.commit, sauber: h.sauber },
      rechner: this.ferne.lage().map((l) => l.name),
      ...(bindung ? { bindung } : {}),
      ...(sicht ? { sicht } : {}),
      arbeit: this.arbeit,
      ...(this.stand.bereit && this.stand.bereit.commit !== h.commit ? { bereit: this.stand.bereit } : {}),
      ...(this.stand.fehler ? { fehler: this.stand.fehler } : {}),
      ...(this.stand.tausch ? { tausch: this.stand.tausch } : {}),
      ruhe: this.ruhe(), fenster: this.a.oberflaeche(),
      ...(this.netz !== undefined ? { netzteil: this.netz } : {}),
      tauschbar: this.u.system === 'darwin' && !!this.u.buendel(),
    }
  }

  private setzeArbeit(a: Arbeit): void { this.arbeit = a; this.geaendert() }

  /**
   * Was zuletzt nachgesehen wurde, solange es noch für die App gilt, die hier läuft. Nach einem Tausch (oder einer von
   * Hand eingespielten App) verglich sie einen anderen Stand; dann gibt es keine Sicht, bis wieder nachgesehen wird.
   */
  private sicht(): Sicht | undefined {
    const s = this.stand.sicht
    return s && s.hier !== undefined && s.hier === this.u.herkunft().commit ? s : undefined
  }

  /**
   * Ist die Quelle an genau den Rechner gebunden, der jetzt unter diesem Namen steht? Die Kennung in der Liste der
   * Rechner ist die, die der Rechner beim Verbinden nachgewiesen hat (`fern/verbindung.ts`: ein anderer wird nicht
   * verbunden). Ohne gebundene Kennung gilt nichts als passend: auch nicht für eine Quelle aus der Zeit vor der Bindung.
   */
  private bindung(name: string): { passt: true } | { passt: false; art: Sicht['art']; text: string } {
    const gebunden = this.gesetzt().kennung
    const dort = this.ferne.lage().find((l) => l.name === name)?.kennung
    const gilt = (k?: string): k is string => typeof k === 'string' && KENNUNG_MUSTER.test(k)
    if (gilt(gebunden) && gilt(dort) && dort === gebunden) return { passt: true }
    if (gebunden) return { passt: false, art: 'bestaetigen', text: t('akt.kennungAnders', { name, gebunden: kurzKennung(gebunden), jetzt: kurzKennung(dort) }) }
    if (!gilt(dort)) return { passt: false, art: 'keineQuelle', text: t('akt.nieVerbunden', { name }) }
    return { passt: false, art: 'bestaetigen', text: t('akt.bestaetigen', { name, kennung: kurzKennung(dort) }) }
  }

  private fehlschlag(schritt: string, text: string, commit?: string): Fehlschlag {
    const f: Fehlschlag = { schritt, text, zeit: zeit(this.u), ...(commit ? { commit } : {}) }
    this.stand.fehler = f
    this.speichern()
    return f
  }

  // --- Nach Updates sehen -----------------------------------------------------------------------

  private kann(name: string): boolean {
    const l = this.ferne.lage().find((x) => x.name === name)
    return !!l && !AKTUALISIERUNG_FERN.some((m) => l.fehlt?.methoden.includes(m))
  }

  /** Sieht an der eingestellten Quelle nach. Wirft nicht; das Ergebnis sagt, was ist. */
  async sehen(): Promise<Sicht> {
    if (this.arbeit !== 'ruht') return this.sicht() ?? { art: 'unbekannt', text: t('akt.arbeitet', { was: t(`akt.arbeit.${this.arbeit}` as Schluessel) }), zeit: zeit(this.u) }
    this.setzeArbeit('sieht')
    let s: Sicht
    try {
      s = await this.sehenEinmal()
    } catch (e) {
      s = { art: 'fehler', text: (e as Error).message, zeit: zeit(this.u) }
    } finally {
      this.arbeit = 'ruht'
    }
    this.letzteSicht = this.u.jetzt()
    s = { ...s, hier: this.u.herkunft().commit }
    this.stand.sicht = s
    this.speichern()
    this.geaendert()
    return s
  }

  private async sehenEinmal(): Promise<Sicht> {
    const e = this.gesetzt()
    const h = this.u.herkunft()
    const jetzt = zeit(this.u)
    const quelle = e.quelle ?? 'keine'
    if (quelle === 'github') return this.sehenGithub()
    if (quelle === 'rechner') {
      const name = e.rechner
      if (!name || !NAME_MUSTER.test(name)) return { art: 'keineQuelle', text: t('akt.keinRechner'), zeit: jetzt }
      if (!this.ferne.lage().some((l) => l.name === name)) return { art: 'keineQuelle', text: t('akt.rechnerUnbekannt', { name }), zeit: jetzt }
      // Vor jedem Aufruf: Steht hinter dem Namen noch der Rechner, der als Quelle bestätigt wurde?
      const b = this.bindung(name)
      if (!b.passt) return { art: b.art, text: b.text, zeit: jetzt }
      if (!this.ferne.verbunden().includes(name)) return { art: 'nichtVerbunden', text: t('akt.nichtVerbunden', { name }), zeit: jetzt }
      if (!this.kann(name)) {
        const l = this.ferne.lage().find((x) => x.name === name)
        return { art: 'kannNicht', text: t('akt.kannNicht', { name, fassung: l?.fassung?.dort || '?' }), zeit: jetzt }
      }
      let roh: unknown
      try { roh = await this.ferne.ruf(name, 'aktualisierungStand', [], STAND_MS) } catch (x) {
        if ((x as { zuAlt?: boolean }).zuAlt) return { art: 'kannNicht', text: t('akt.kannNicht', { name, fassung: '?' }), zeit: jetzt }
        return { art: 'nichtVerbunden', text: t('akt.nichtErreichbar', { name }), zeit: jetzt }
      }
      const o = roh && typeof roh === 'object' ? roh as Record<string, unknown> : {}
      const commit = fremdCommit(o.commit)
      const fassung = fremdText(o.fassung)
      const dort = { ...(commit ? { commit } : {}), ...(fassung ? { fassung } : {}) }
      if (!commit) return { art: 'nichtUebertragbar', text: t('akt.dortOhneCommit', { name }), ...dort, zeit: jetzt }
      if (commit === h.commit) return { art: 'gleich', text: t('akt.gleich', { name, commit: kurzCommit(commit) }), ...dort, zeit: jetzt }
      if (o.gibt !== true) {
        const grund = ['ohneOrdner', 'unsauber', 'ohneCommit', 'commitFehlt'].includes(String(o.grund)) ? String(o.grund) : 'ohneOrdner'
        return { art: 'nichtUebertragbar', text: t(`akt.dort.${grund}` as Schluessel, { name, commit: kurzCommit(commit) }), ...dort, zeit: jetzt }
      }
      return { art: 'neu', text: t('akt.neuDort', { name, commit: kurzCommit(commit), fassung: fassung ?? '?', hier: kurzCommit(h.commit) }), ...dort, zeit: jetzt }
    }
    // Keine Quelle: Ist der Ordner gesetzt, ist dies der Quellrechner. Verglichen wird mit `main` dort.
    if (!e.ordner) return { art: 'keineQuelle', text: t('akt.keineQuelle'), zeit: jetzt }
    const ordner = this.ordnerPruefen(e.ordner)
    const main = await this.u.git(['rev-parse', '--verify', 'refs/heads/main^{commit}'], ordner)
    const commit = fremdCommit(main.aus.trim())
    if (!commit) return { art: 'fehler', text: t('akt.ohneMain', { ordner }), zeit: jetzt }
    if (commit === h.commit) return { art: 'gleich', text: t('akt.gleichMain', { commit: kurzCommit(commit) }), commit, zeit: jetzt }
    return { art: 'neu', text: t('akt.neuMain', { commit: kurzCommit(commit), hier: kurzCommit(h.commit) }), commit, zeit: jetzt }
  }

  private async sehenGithub(): Promise<Sicht> {
    const jetzt = zeit(this.u)
    const url = this.u.repository
    if (!url) return { art: 'fehler', text: t('akt.githubOhneAdresse'), zeit: jetzt }
    let zeilen: string[]
    try { zeilen = await this.u.tags(url) } catch (e) { return { art: 'fehler', text: t('akt.githubFehler', { grund: fremdText((e as Error).message, 200) ?? '?' }), zeit: jetzt } }
    const neu = neuesterTag(zeilen)
    const hier = versionAusTag(this.u.version)
    if (!neu) return { art: 'unbekannt', text: t('akt.githubOhneTag'), zeit: jetzt }
    const version = neu.v.join('.')
    if (hier && vergleich(neu.v, hier) > 0) return { art: 'neu', text: t('akt.githubNeu', { version, hier: this.u.version }), version, zeit: jetzt }
    return { art: 'gleich', text: t('akt.githubGleich', { version, hier: this.u.version }), version, zeit: jetzt }
  }

  // --- Holen und bauen ------------------------------------------------------------------------

  /** Ordner des Quelltexts: absolut, vorhanden. */
  private ordnerPruefen(roh: string): string {
    const o = roh.startsWith('~/') ? path.join(process.env.HOME ?? '', roh.slice(2)) : roh
    if (!path.isAbsolute(o)) throw new AktFehler('ordner', t('akt.ordnerForm', { ordner: roh }))
    let echt: string
    try { echt = fs.realpathSync(o) } catch { throw new AktFehler('ordner', t('akt.ordnerFehlt', { ordner: o })) }
    if (!fs.statSync(echt).isDirectory()) throw new AktFehler('ordner', t('akt.ordnerFehlt', { ordner: o }))
    return echt
  }

  /**
   * Holt den neuen Stand und baut ihn. Liefert die Zeile für den Menschen; ein Fehlschlag steht danach auch in der Lage.
   * `auto`: aus der Automatik (am Akku wird dann nicht gebaut).
   */
  async holen(o: { auto?: boolean } = {}): Promise<string> {
    if (this.arbeit !== 'ruht') return t('akt.arbeitet', { was: t(`akt.arbeit.${this.arbeit}` as Schluessel) })
    const e = this.gesetzt()
    const quelle = e.quelle ?? 'keine'
    if (quelle === 'github') return t('akt.githubBautNicht')
    // Gebaut wird die App für macOS; tauschen lässt sie sich nur aus einer gebauten App (`tauschen`).
    if (this.u.system !== 'darwin') return t('akt.nurMacApp')
    if (!e.ordner) return t('akt.ohneOrdner')
    const s = await this.sehen()
    if (s.art !== 'neu' || !s.commit) return s.text
    if (this.stand.bereit?.commit === s.commit && fs.existsSync(this.stand.bereit.app)) return t('akt.schonBereit', { commit: kurzCommit(s.commit) })
    if (o.auto) {
      this.netz = await this.u.netzteil()
      if (this.netz === false) { this.geaendert(); return t('akt.akku') }
    }
    try {
      const b = await this.bauen(quelle === 'rechner' ? { rechner: e.rechner!, commit: s.commit } : { main: s.commit }, e.ordner)
      this.stand.bereit = b
      this.stand.fehler = undefined
      this.speichern()
      this.setzeArbeit('ruht')
      this.gemeldet.delete(`bereit:${b.commit}`)
      void this.takt().catch(() => undefined)
      return t('akt.bereit', { commit: kurzCommit(b.commit) })
    } catch (x) {
      const f = x instanceof AktFehler ? this.fehlschlag(x.schritt, x.message, s.commit) : this.fehlschlag('unbekannt', (x as Error).message, s.commit)
      this.setzeArbeit('ruht')
      if (o.auto) this.a.mitteilen(t('akt.mitteilung.titel'), t('akt.mitteilung.fehler', { text: f.text }))
      return t('akt.fehlschlag', { text: f.text })
    }
  }

  private async git(args: string[], cwd: string, schritt: string, ms?: number): Promise<string> {
    const r = await this.u.git(args, cwd, ms)
    if (r.code) throw new AktFehler(schritt, t('akt.gitFehler', { befehl: `git ${args[0]}`, grund: (r.err || r.aus).trim().split('\n').slice(-3).join(' ').slice(0, 300) }))
    return r.aus.trim()
  }

  /** Die ganze Kette bis zur geprüften App in der Stufe. Wirft `AktFehler`. Stellt den vorigen Stand des Ordners wieder her. */
  private async bauen(von: { rechner: string; commit: string } | { main: string }, roh: string): Promise<Bereit> {
    const commit = 'rechner' in von ? von.commit : von.main
    // 1. Prüfen, bevor etwas geschieht: Repository, sauberer Baum, Identität der Signatur.
    this.setzeArbeit('prueft')
    const ordner = this.ordnerPruefen(roh)
    const wurzel = (await this.u.git(['rev-parse', '--show-toplevel'], ordner)).aus.trim()
    if (!wurzel || fs.realpathSync(wurzel) !== ordner) throw new AktFehler('ordner', t('akt.keinRepo', { ordner }))
    // Der Name einer Datei ist das, was nach dem Kürzel (zwei Zeichen) und dem Leerzeichen steht; die Ausgabe ist gekürzt.
    // Kommt der Stand von einem anderen Rechner, wird ausgecheckt: dann darf im ganzen Baum nichts Ungesichertes liegen.
    // Am Quellrechner wird gebaut, was dasteht, ohne Auschecken; dort zählt nur, was in die App geht (wie in build.mjs).
    // Sonst ließe sich ein Repository, in dem Sessions unter .coop/ schreiben, nie über das Deck bauen.
    const nurApp = 'main' in von ? ['--', ...APP_TEILE.filter((n) => fs.existsSync(path.join(ordner, n)))] : ['--untracked-files=no']
    const status = (await this.u.git(['status', '--porcelain', ...nurApp], ordner)).aus.split('\n').filter((z) => z.trim())
    if (status.length) throw new AktFehler('unsauber', t('akt.unsauber', { ordner, liste: status.slice(0, 5).map((z) => z.slice(3)).join(', ') }))
    if (!this.u.identitaet(ordner)) throw new AktFehler('signatur', t('akt.ohneIdentitaet', { ordner }))
    const vorher = await this.git(['rev-parse', 'HEAD'], ordner, 'ordner')
    const zweig = (await this.u.git(['symbolic-ref', '-q', '--short', 'HEAD'], ordner)).aus.trim()

    // 2. Den Commit hierher holen und prüfen, dass er der angekündigte ist.
    if ('rechner' in von) {
      this.setzeArbeit('holt')
      await this.holenVon(von.rechner, commit, ordner, [this.u.herkunft().commit, vorher])
    } else if (vorher !== commit) {
      // Am Quellrechner wird nur gebaut, was ausgecheckt ist: `main`, sauber. Den Zweig des Menschen wechselt das Deck nicht.
      throw new AktFehler('ordner', t('akt.nichtAufMain', { ordner, commit: kurzCommit(commit) }))
    }

    // 3. Losgelöst auschecken (nur wenn nötig), bauen, danach den vorigen Stand wiederherstellen.
    const npm = !fs.existsSync(path.join(ordner, 'node_modules')) || (vorher !== commit && (await this.u.git(['diff', '--quiet', vorher, commit, '--', 'package-lock.json'], ordner)).code !== 0)
    if (vorher !== commit) await this.git(['checkout', '--quiet', '--detach', commit], ordner, 'checkout')
    const stufe = this.datei('stufe')
    const log = this.datei('bau.log')
    let r: { schritt: 'npm' | 'bau' | 'app'; code: number }
    try {
      fs.rmSync(stufe, { recursive: true, force: true })
      ensureDir(this.ordner)
      fs.writeFileSync(log, `${zeit(this.u)} Bau von ${commit} in ${ordner}\n`)
      this.setzeArbeit(npm ? 'npm' : 'baut')
      r = await this.u.bauen({ ordner, stufe, npm, log, commit })
    } finally {
      if (vorher !== commit) await this.u.git(['checkout', '--quiet', zweig || vorher], ordner)
    }
    if (r.code) {
      const rest = this.logEnde(log)
      if (r.code === -2) throw new AktFehler('bau', t('akt.programmFehlt', { programm: r.schritt === 'npm' ? 'npm' : 'node' }))
      if (r.schritt === 'npm') throw new AktFehler('npm', t('akt.npmFehler', { code: r.code, log, rest }))
      if (r.schritt === 'app' && r.code === 2) throw new AktFehler('signatur', t('akt.identitaetFehlt', { log, rest }))
      if (r.schritt === 'app' && r.code === 3) throw new AktFehler('signatur', t('akt.signaturFalsch', { log, rest }))
      throw new AktFehler('bau', t('akt.bauFehler', { code: r.code, log, rest }))
    }

    // 4. Die gebaute App prüfen: Commit und feste Signatur.
    this.setzeArbeit('prueft')
    const app = this.appIn(stufe)
    if (!app) throw new AktFehler('bau', t('akt.keineApp', { stufe }))
    const h = herkunftAus(readJson<unknown>(herkunftDatei(path.join(app, 'Contents', 'Resources', 'app')), null))
    if (h.commit !== commit || !h.sauber) throw new AktFehler('pruefen', t('akt.appHerkunft', { soll: kurzCommit(commit), ist: kurzCommit(h.commit) }))
    const sig = await this.u.signaturVon(app)
    if (sig !== 'fest') throw new AktFehler('signatur', t('akt.appSignatur', { signatur: sig }))
    const version = readJson<{ version?: unknown }>(path.join(app, 'Contents', 'Resources', 'app', 'package.json'), {}).version
    return { commit, app, ...(typeof version === 'string' ? { version: version.slice(0, 40) } : {}), zeit: zeit(this.u) }
  }

  private logEnde(log: string): string {
    try { return fs.readFileSync(log, 'utf-8').split('\n').filter(Boolean).slice(-6).join('\n').slice(-1200) } catch { return '' }
  }

  /** Die App in der Stufe: die erste `.app` in einem Ordner `mac…`, ohne beiseitegelegte (`.unsigniert`, `.abgebrochen`). */
  private appIn(stufe: string): string | null {
    let ordner: string[]
    try { ordner = fs.readdirSync(stufe) } catch { return null }
    for (const o of ordner.filter((n) => /^mac/.test(n) && !/\.(unsigniert|abgebrochen)$/.test(n)).sort()) {
      const voll = path.join(stufe, o)
      try { const app = fs.readdirSync(voll).find((n) => n.endsWith('.app')); if (app) return path.join(voll, app) } catch { /* weiter */ }
    }
    return null
  }

  /** Holt das Bündel blockweise, prüft Größe, Prüfsumme und Commit, und legt ihn unter `refs/coop-deck/quelle` ab. */
  private async holenVon(name: string, commit: string, ordner: string, basis: (string | null)[]): Promise<void> {
    // Noch einmal, unmittelbar vor dem Holen: Seit dem Nachsehen kann der Eintrag gewechselt haben.
    const bd = this.bindung(name)
    if (!bd.passt) throw new AktFehler('kennung', bd.text)
    if (!this.ferne.verbunden().includes(name)) throw new AktFehler('holen', t('akt.nichtVerbunden', { name }))
    if (!this.kann(name)) throw new AktFehler('holen', t('akt.kannNicht', { name, fassung: '?' }))
    const ruf = (m: string, args: unknown[], ms: number) => this.ferne.ruf(name, m, args, ms).catch((e) => { throw new AktFehler('holen', t('akt.holenFehler', { name, grund: fremdText((e as Error).message, 300) ?? '?' })) })
    const roh = await ruf('aktualisierungBuendel', [commit, [...new Set(basis.filter((b): b is string => !!b && COMMIT.test(b) && b !== commit))].slice(0, 5)], BUENDEL_MS)
    const b = roh && typeof roh === 'object' ? roh as Record<string, unknown> : {}
    const id = typeof b.id === 'string' && /^[a-f0-9]{16,64}$/.test(b.id) ? b.id : null
    const groesse = typeof b.groesse === 'number' && Number.isInteger(b.groesse) && b.groesse > 0 && b.groesse <= BUENDEL_MAX ? b.groesse : null
    const summe = typeof b.sha256 === 'string' && /^[a-f0-9]{64}$/.test(b.sha256) ? b.sha256 : null
    if (!id || !groesse || !summe) throw new AktFehler('holen', t('akt.buendelAngabe', { name }))
    const datei = this.datei('quelle.bundle')
    ensureDir(this.ordner)
    const fd = fs.openSync(datei, 'w', 0o600)
    const hash = crypto.createHash('sha256')
    try {
      for (let von = 0; von < groesse;) {
        const block = await ruf('aktualisierungLesen', [id, von, Math.min(BLOCK, groesse - von)], LESEN_MS)
        const d = typeof block === 'string' ? Buffer.from(block, 'base64') : null
        if (!d || !d.length || d.length > BLOCK || von + d.length > groesse) throw new AktFehler('holen', t('akt.blockFalsch', { name }))
        fs.writeSync(fd, d)
        hash.update(d)
        von += d.length
      }
    } finally {
      fs.closeSync(fd)
    }
    try {
      if (hash.digest('hex') !== summe) throw new AktFehler('holen', t('akt.summeFalsch', { name }))
      await this.git(['bundle', 'verify', '--quiet', datei], ordner, 'holen')
      await this.git(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', datei, `+${REF_AUSGABE}:${REF_QUELLE}`], ordner, 'holen', 10 * 60000)
      const da = (await this.u.git(['rev-parse', '--verify', `${REF_QUELLE}^{commit}`], ordner)).aus.trim()
      if (da !== commit) throw new AktFehler('commit', t('akt.commitFalsch', { name, soll: kurzCommit(commit), ist: kurzCommit(fremdCommit(da) ?? null) }))
    } finally {
      fs.rmSync(datei, { force: true })
    }
  }

  // --- Tauschen ----------------------------------------------------------------------------

  private tagebuch(): string { return this.datei('tausch.json') }

  /**
   * Tauscht die bereite App ein. `befehl`: aus `coop` (einer Session); dann nur in Ruhe, damit niemand dem Menschen das
   * Fenster unter den Händen schließt. Aus dem Fenster (Knopf „Jetzt tauschen“) immer.
   */
  async tauschen(o: { von: 'fenster' | 'befehl' | 'automatik' }): Promise<string> {
    const b = this.stand.bereit
    if (!b || b.commit === this.u.herkunft().commit) return t('akt.nichtsBereit')
    if (!fs.existsSync(b.app)) { this.stand.bereit = undefined; this.speichern(); this.geaendert(); return t('akt.bereitWeg') }
    const buendel = this.u.buendel()
    if (this.u.system !== 'darwin' || !buendel) return t('akt.nurMacApp')
    if (this.arbeit !== 'ruht') return t('akt.arbeitet', { was: t(`akt.arbeit.${this.arbeit}` as Schluessel) })
    const offen = tagebuchLesen(this.tagebuch())
    if (offen && !offen.ergebnis) return t('akt.tauschLaeuft')
    if (o.von === 'befehl' && !this.ruhe()) return t('akt.fensterBedient')
    this.setzeArbeit('tauscht')
    const fenster = this.a.huelle()
    if (fenster) {
      await this.a.fensterBeenden().catch(() => undefined)
      for (let i = 0; i < 40 && this.a.huelle(); i++) await new Promise((r) => setTimeout(r, 200))
    }
    const plan: TauschPlan = {
      format: 1, buendel, neu: b.app, commit: b.commit, kernPid: process.pid,
      programm: path.relative(buendel, process.execPath), skript: path.relative(buendel, KERN_SKRIPT), fenster, phase: 'geplant', geplant: zeit(this.u),
    }
    writeFileAtomic(this.tagebuch(), JSON.stringify(plan, null, 2) + '\n')
    const pid = this.u.helferStarten(this.tagebuch())
    if (!pid) {
      fs.rmSync(this.tagebuch(), { force: true })
      this.fehlschlag('tausch', t('akt.helferFehlt'), b.commit)
      this.setzeArbeit('ruht')
      return t('akt.helferFehlt')
    }
    return t('akt.tauschLos', { commit: kurzCommit(b.commit) })
  }

  /** Liest, was ein Tausch hinterließ (beim Start und im Takt). */
  nachlesen(): void {
    const datei = this.tagebuch()
    const plan = tagebuchLesen(datei)
    if (!plan) return
    const ops = dateiOps(datei, () => undefined)
    const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
    const r = tauschNachlesen(plan, ops, { helferLebt: lebt, eigenerCommit: this.u.herkunft().commit, jetzt: this.u.jetzt() })
    if (!r?.ergebnis) return
    if (this.arbeit === 'tauscht') this.arbeit = 'ruht'
    const ok = r.ergebnis.ok
    this.stand.tausch = { ok, text: ok ? t('akt.getauscht', { commit: kurzCommit(r.commit) }) : t(`akt.tausch.${r.ergebnis.text === 'falscher-commit' || r.ergebnis.text === 'startet-nicht' || r.ergebnis.text === 'abgebrochen' ? r.ergebnis.text : 'dateien'}` as Schluessel, { commit: kurzCommit(r.commit), grund: fremdText(r.ergebnis.text, 200) ?? '' }), zeit: r.ergebnis.zeit }
    if (ok) { this.stand.bereit = undefined; this.stand.fehler = undefined }
    else {
      if (!fs.existsSync(this.stand.bereit?.app ?? '')) this.stand.bereit = undefined
      this.stand.fehler = { schritt: 'tausch', text: this.stand.tausch.text, zeit: r.ergebnis.zeit, commit: r.commit }
    }
    this.speichern()
    fs.rmSync(datei, { force: true })
    this.geaendert()
  }

  // --- Automatik -------------------------------------------------------------------------------

  /** Ein Schritt der Automatik und der Hinweise; läuft jede Minute. */
  async takt(): Promise<void> {
    this.nachlesen()
    if (this.arbeit !== 'ruht') return
    const e = this.gesetzt()
    const h = this.u.herkunft()
    // Bei einem Rechner als Quelle regelmäßig nachsehen: über die bestehende Verbindung, ohne Netz.
    if (e.quelle === 'rechner' && this.u.jetzt() - this.letzteSicht >= SEHEN_MS) {
      const s = await this.sehen()
      if (s.art === 'neu' && s.commit && !e.automatik && !this.gemeldet.has(`neu:${s.commit}`)) {
        this.gemeldet.add(`neu:${s.commit}`)
        this.a.mitteilen(t('akt.mitteilung.titel'), s.text)
      }
      // Die Quelle will bestätigt werden (andere Kennung, oder noch keine gebunden): einmal sagen, nichts holen.
      if (s.art === 'bestaetigen' && !this.gemeldet.has(`bestaetigen:${s.text}`)) {
        this.gemeldet.add(`bestaetigen:${s.text}`)
        this.a.mitteilen(t('akt.mitteilung.titel'), s.text)
      }
    }
    const s = this.sicht()
    const bereit = this.stand.bereit && this.stand.bereit.commit !== h.commit && fs.existsSync(this.stand.bereit.app) ? this.stand.bereit : undefined
    // Mit Automatik: bauen, was neu ist, aber nicht denselben Stand nach einem Fehlschlag immer wieder.
    if (e.automatik && e.quelle === 'rechner' && s?.art === 'neu' && s.commit && bereit?.commit !== s.commit && this.stand.fehler?.commit !== s.commit) {
      await this.holen({ auto: true })
      return
    }
    if (!bereit) return
    if (e.automatik && this.ruhe() && this.stand.fehler?.commit !== bereit.commit) {
      await this.tauschen({ von: 'automatik' })
      return
    }
    if (!this.gemeldet.has(`bereit:${bereit.commit}`)) {
      this.gemeldet.add(`bereit:${bereit.commit}`)
      this.emit('bereit', bereit)
      if (!this.a.oberflaeche()) this.a.mitteilen(t('akt.mitteilung.titel'), t('akt.bereitHinweis', { commit: kurzCommit(bereit.commit) }))
    }
  }

  // --- Quellseite: was ein anderer Rechner hier ruft -----------------------------------------------

  /** Gibt dieser Rechner seinen Quelltext heraus, und welchen? */
  async quellStand(): Promise<{ version: string; fassung: string; commit: string | null; sauber: boolean; gibt: boolean; grund?: string }> {
    const h = this.u.herkunft()
    const e = this.gesetzt()
    const basis = { version: this.u.version, fassung: this.u.fassung, commit: h.commit, sauber: h.sauber }
    if (!h.commit) return { ...basis, gibt: false, grund: 'ohneCommit' }
    if (!h.sauber) return { ...basis, gibt: false, grund: 'unsauber' }
    if (!e.ordner) return { ...basis, gibt: false, grund: 'ohneOrdner' }
    let ordner: string
    try { ordner = this.ordnerPruefen(e.ordner) } catch { return { ...basis, gibt: false, grund: 'ohneOrdner' } }
    const da = await this.u.git(['cat-file', '-e', `${h.commit}^{commit}`], ordner)
    return da.code ? { ...basis, gibt: false, grund: 'commitFehlt' } : { ...basis, gibt: true }
  }

  /** Legt das Bündel des laufenden Commits an. `basis`: Commits, die der andere schon hat (dann reicht der Unterschied). */
  async buendelGeben(commitRoh: unknown, basisRoh: unknown): Promise<{ id: string; groesse: number; sha256: string }> {
    const st = await this.quellStand()
    if (!st.gibt) throw new Error(t(`akt.dort.${st.grund ?? 'ohneOrdner'}` as Schluessel, { name: t('akt.hier'), commit: kurzCommit(st.commit) }))
    if (commitRoh !== st.commit) throw new Error(t('akt.nurLaufender', { commit: kurzCommit(st.commit) }))
    const commit = st.commit!
    const ordner = this.ordnerPruefen(this.gesetzt().ordner!)
    const basis: string[] = []
    for (const b of (Array.isArray(basisRoh) ? basisRoh : []).slice(0, 5)) {
      if (typeof b !== 'string' || !COMMIT.test(b) || b === commit) continue
      if ((await this.u.git(['merge-base', '--is-ancestor', b, commit], ordner)).code === 0) basis.push(b)
    }
    for (const x of this.ausgabe.values()) fs.rmSync(x.datei, { force: true })
    this.ausgabe.clear()
    const id = crypto.randomBytes(16).toString('hex')
    const ziel = path.join(this.ordner, 'ausgabe')
    ensureDir(ziel)
    const datei = path.join(ziel, `${id}.bundle`)
    await this.git(['update-ref', REF_AUSGABE, commit], ordner, 'ausgabe')
    try {
      await this.git(['bundle', 'create', '--quiet', datei, REF_AUSGABE, ...basis.map((b) => `^${b}`)], ordner, 'ausgabe', 10 * 60000)
    } finally {
      await this.u.git(['update-ref', '-d', REF_AUSGABE], ordner)
    }
    const groesse = fs.statSync(datei).size
    const sha256 = await pruefsumme(datei)
    this.ausgabe.set(id, { datei, groesse, zeit: this.u.jetzt() })
    return { id, groesse, sha256 }
  }

  buendelLesen(idRoh: unknown, vonRoh: unknown, nRoh: unknown): string {
    const x = typeof idRoh === 'string' ? this.ausgabe.get(idRoh) : undefined
    if (!x) throw new Error(t('akt.buendelWeg'))
    const von = Number(vonRoh), n = Number(nRoh)
    if (!Number.isInteger(von) || !Number.isInteger(n) || von < 0 || n <= 0 || n > BLOCK || von >= x.groesse) throw new Error(t('akt.blockFalsch', { name: t('akt.hier') }))
    const fd = fs.openSync(x.datei, 'r')
    try {
      const b = Buffer.alloc(Math.min(n, x.groesse - von))
      const gelesen = fs.readSync(fd, b, 0, b.length, von)
      // Letzter Block gelesen: das Bündel wird nicht mehr gebraucht.
      if (von + gelesen >= x.groesse) setTimeout(() => { fs.rmSync(x.datei, { force: true }); if (typeof idRoh === 'string') this.ausgabe.delete(idRoh) }, 60000).unref?.()
      return b.subarray(0, gelesen).toString('base64')
    } finally {
      fs.closeSync(fd)
    }
  }

  // --- Methoden für Fenster, andere Rechner und `coop` -----------------------------------------------

  /** Für die Oberfläche hier. Die Einstellung setzt sie über `kernEinstellen`-gleiche Wege in `deck.ts`. */
  methoden(): Methoden {
    return {
      aktualisierungLage: () => this.lage(),
      aktualisierungSehen: () => this.sehen(),
      aktualisierungHolen: () => this.holen(),
      aktualisierungTauschen: () => this.tauschen({ von: 'fenster' }),
      bedient: () => { this.bedient() },
    }
  }

  /** Für einen anderen Rechner (Freigabe in `fern/freigabe.ts`): nur lesen, was hier läuft, und den Quelltext dazu. */
  fernMethoden(): Methoden {
    return {
      aktualisierungStand: () => this.quellStand(),
      aktualisierungBuendel: (commit: unknown, basis: unknown) => this.buendelGeben(commit, basis),
      aktualisierungLesen: (id: unknown, von: unknown, n: unknown) => this.buendelLesen(id, von, n),
    }
  }

  /** `coop aktualisierung stand | sehen | holen | tauschen`. */
  async befehl(rest: string[]): Promise<{ code: number; aus: string }> {
    const [was = 'stand'] = rest
    if (was === 'stand') return { code: 0, aus: this.standText() }
    if (was === 'sehen') { const s = await this.sehen(); return { code: s.art === 'fehler' ? 1 : 0, aus: s.text } }
    if (was === 'holen') return { code: 0, aus: await this.holen() }
    if (was === 'tauschen') return { code: 0, aus: await this.tauschen({ von: 'befehl' }) }
    return { code: 2, aus: t('akt.aufruf') }
  }

  standText(): string {
    const l = this.lage()
    const e = l.einstellung
    const b = l.bindung
    const quelle = e.quelle !== 'rechner' ? t(`akt.quelle.${e.quelle}` as Schluessel)
      : (b?.gebunden ? t('akt.quelle.rechnerKennung', { name: e.rechner ?? '—', kennung: b.gebunden }) : t('akt.quelle.rechnerOhne', { name: e.rechner ?? '—' })) + (b && !b.passt ? ` · ${t('akt.quelle.nichtBestaetigt')}` : '')
    return [
      t('akt.stand.hier', { fassung: l.hier.fassung, commit: kurzCommit(l.hier.commit), sauber: t(l.hier.commit ? (l.hier.sauber ? 'akt.sauber' : 'akt.unsauberKurz') : 'akt.unbekannt') }),
      t('akt.stand.quelle', { quelle, automatik: t(e.automatik ? 'akt.an' : 'akt.aus'), ordner: e.ordner ?? '—' }),
      l.sicht ? t('akt.stand.sicht', { text: l.sicht.text, zeit: l.sicht.zeit }) : t('akt.stand.nieGesehen'),
      l.arbeit !== 'ruht' ? t('akt.arbeitet', { was: t(`akt.arbeit.${l.arbeit}` as Schluessel) }) : '',
      l.bereit ? t('akt.bereitHinweis', { commit: kurzCommit(l.bereit.commit) }) : '',
      l.fehler ? t('akt.stand.fehler', { text: l.fehler.text }) : '',
      l.tausch ? t('akt.stand.tausch', { text: l.tausch.text, zeit: l.tausch.zeit }) : '',
    ].filter(Boolean).join('\n')
  }
}
