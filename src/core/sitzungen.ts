/** Sessions: Register, tmux-Anbindung, Zustand, Zustellschlange. */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { EventEmitter } from 'events'
import { kurz, Ablage, HOME, RUNS, BIN, ensureDir, writeJson, writeFileAtomic, enhancedPath, id, verpasstDatei } from './basis'
import { TmuxClient, createSession, killSession, lebt, listSessions, restoreSequence } from './tmux/manager'
import type { CliId, Projekt } from './projekte'
import { claudeSettings, codexHookArgs, codexVertrauen, opencodePlugin, piErweiterung } from './melder'
import { anmeldeShell, findeProgramm } from './plattform'
import { t, sprache } from '../texte'
import { WEB_RUHE_MS, WEB_VORLAGEN } from './web-vorlagen'

/**
 * Tasten, mit denen ein Mensch eine Freigabefrage beantwortet. Pfeile, Maus und getippter Text zählen nicht.
 * opencode sagt selbst, wann eine Frage beantwortet ist: dort zählt keine Taste.
 */
const antwortet = (cli: CliId | null | undefined, data: string): boolean =>
  cli === 'opencode' ? false : (cli === 'codex' ? /^[\r\x1b\x03yapnd1-9]$/ : /^[\r\x1b\x031-9]$/).test(data)
/** Was eine CLI über ihren Zustand melden kann. Alles andere (`beginn`, Unbekanntes) sagt darüber nichts. */
const MELDUNGEN = new Set(['arbeitet', 'ruhig', 'wartet', 'freigabe', 'unterbrochen'])
/** Bild auf, Bild ab, ganz nach oben, ganz nach unten. */
const BLAETTERN = /^\x1b\[(5~|6~|1;5H|1;5F)$/

export type Zustand = 'arbeitet' | 'ruhig' | 'wartet' | 'beendet'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Der Name, den ein Reiter von Claude Code beim Start bekommt, solange niemand einen besseren nennt. */
const STARTNAME = /^Claude Code \d+$/

export interface Sitzung {
  id: string
  projektId: string
  art: 'cli' | 'terminal' | 'web'
  cli: CliId | null
  /** Web-Session (R-100): welche App links steht. Ohne tmux; den Agenten erreicht das Deck nur über den Connector. */
  web?: { vorlage: string; adresse: string }
  titel: string
  /** Von Hand benannt: die Session ändert den Namen des Reiters dann nicht mehr. */
  titelFest?: boolean
  /** Unter welchem Namen die CLI die Session zuletzt vom Deck bekommen hat (nur Claude Code, siehe `titelFuerCli`). */
  cliTitel?: string
  /** Laufende Nummer im Projekt, aus der der erste Name entsteht. */
  nummer?: number
  zweck?: string
  /** Verknüpfter Roadmap-Punkt (SE-06, RM-04). */
  roadmap?: { artefakt: string; punkt: string }
  /** Weitere Punkte, an denen die Session gearbeitet hat, als `<artefakt>/<punkt>` (AF-09). */
  punkte?: string[]
  tmux: string
  cliSessionId?: string
  erstellt: number
  aktiv: number
  zustand: Zustand
  /** Etwas wartet auf den Menschen am Deck: die Session ist fertig oder braucht Eingabe (CP-05). */
  achtung?: 'fertig' | 'wartet'
  /**
   * Auf so viele Freigaben wartet die CLI. Anders als `achtung` verschwindet das nicht, weil jemand den Reiter ansieht oder
   * blättert, sondern erst mit einer Antwort an der Tastatur oder wenn die CLI weitermacht. Daran hängt die Sperre für Sprache.
   */
  freigabe?: number
  ergebnis?: string
  /** Ohne Rückfragen gestartet: die CLI führt Werkzeuge aus, ohne um Freigabe zu bitten. */
  frei?: boolean
}

interface Laufzeit {
  client: TmuxClient | null
  seq: number
  letzteAusgabe: number
  letzteEingabe: number
  gestartet: number
  hookArbeitet: boolean
  hookBekannt: boolean
  arbeitetSeit: number
  schlange: { text: string; kennung?: string; getippt?: boolean }[]
  stelltZu: boolean
  /** Zeitpunkte, zu denen die Anbindung zuletzt verloren ging. */
  verloren?: number[]
  /** Web-Session: letzter Aufruf des Connectors. */
  webZuletzt?: number
}

// --- Adapter --------------------------------------------------------------

export interface StartAngaben {
  briefing: string
  auftrag?: string
  cliSessionId: string
  settings: string
  titel: string
  fortsetzen: boolean
  /** Ohne Rückfragen starten (Einstellung, wie im Mux). */
  frei: boolean
  /** MCP-Server des Decks: Befehl, Umgebung und die vorbereiteten Konfigurationsdateien. */
  mcp: { befehl: string; env: Record<string, string>; claudeDatei: string }
  /** Zustandsmeldungen (SE-02): was die CLI beim Start mitbekommt, um sich beim Deck zu melden. */
  melder: { codex: string[]; pi: string }
  /** Weitere Ordner des Projekts (PS-19), die es gerade gibt. */
  ordner: { pfad: string; rolle: 'lesen' | 'schreiben' }[]
}

/** Claude Code erreicht die weiteren Ordner über `--add-dir`; es unterscheidet nicht nach Lesen und Schreiben. Die Liste nimmt alles bis zur nächsten Option: `-n` steht danach. */
const claudeOrdner = (a: StartAngaben) => a.ordner.length ? ['--add-dir', ...a.ordner.map((o) => o.pfad)] : []
/** Codex liest ohnehin überall; die Sandbox braucht nur die Ordner, in die es schreiben darf. */
const codexOrdner = (a: StartAngaben) => a.ordner.filter((o) => o.rolle === 'schreiben').flatMap((o) => ['--add-dir', o.pfad])

export interface Adapter {
  id: CliId
  name: string
  bin: string
  /** Wie genau „Fortsetzen“ trifft: die Session selbst oder nur die letzte im Verzeichnis. */
  fortsetzenGenau: boolean
  /** Wie die CLI ihren Zustand meldet (siehe `melder.ts`). Bleibt die Meldung aus, wird er aus der Ausgabe geschätzt. */
  meldet: 'hooks' | 'plugin' | 'erweiterung'
  argv(a: StartAngaben): string[]
  /** Zusätzliche Umgebung für den Start (opencode liest seine MCP-Konfiguration darüber). */
  env?(a: StartAngaben & { opencodeDatei: string }): Record<string, string>
}

const lies = (a: StartAngaben) => t('auftrag.liesBriefing', { briefing: a.briefing })

export const ADAPTER: Record<CliId, Adapter> = {
  claude: {
    id: 'claude', name: 'Claude Code', bin: 'claude', fortsetzenGenau: true, meldet: 'hooks',
    argv: (a) => {
      const frei = a.frei ? ['--dangerously-skip-permissions'] : []
      return a.fortsetzen
        ? ['claude', ...frei, '--resume', a.cliSessionId, '--append-system-prompt-file', a.briefing, '--settings', a.settings, '--mcp-config', a.mcp.claudeDatei, ...claudeOrdner(a), '-n', a.titel]
        : ['claude', ...frei, '--session-id', a.cliSessionId, '--append-system-prompt-file', a.briefing, '--settings', a.settings, '--mcp-config', a.mcp.claudeDatei, ...claudeOrdner(a), '-n', a.titel, ...(a.auftrag ? [a.auftrag] : [])]
    },
  },
  codex: {
    id: 'codex', name: 'Codex', bin: 'codex', fortsetzenGenau: false, meldet: 'hooks',
    argv: (a) => {
      const frei = a.frei ? ['--dangerously-bypass-approvals-and-sandbox'] : []
      // Ohne Schreiben in ~/.codex/config.toml: der Server reist als Überschreibung je Start mit (Werte sind TOML).
      const toml = (v: string) => JSON.stringify(v)
      frei.push('-c', `mcp_servers.coop.command=${toml(a.mcp.befehl)}`, '-c', 'mcp_servers.coop.args=["mcp"]',
        '-c', `mcp_servers.coop.env={${Object.entries(a.mcp.env).map(([k, v]) => `${k}=${toml(v)}`).join(',')}}`,
        ...a.melder.codex, ...codexOrdner(a))
      return a.fortsetzen ? ['codex', ...frei, 'resume', '--last'] : ['codex', ...frei, [lies(a), a.auftrag].filter(Boolean).join('\n\n')]
    },
  },
  opencode: {
    id: 'opencode', name: 'opencode', bin: 'opencode', fortsetzenGenau: false, meldet: 'plugin',
    env: (a) => ({ OPENCODE_CONFIG: a.opencodeDatei }),
    // `--auto` erlaubt, was nicht ausdrücklich verboten ist: das Gegenstück bei opencode.
    // `--standalone`: gemessen an 2.0.29 liest nur der eigene Server OPENCODE_CONFIG aus der
    // Umgebung der Session; der Hintergrunddienst kennt sie nicht, und der MCP-Server fehlte.
    argv: (a) => {
      const frei = ['--standalone', ...(a.frei ? ['--auto'] : [])]
      return a.fortsetzen ? ['opencode', ...frei, '--continue'] : ['opencode', ...frei, '--prompt', [lies(a), a.auftrag].filter(Boolean).join('\n\n')]
    },
  },
  pi: {
    // pi fragt von sich aus nicht nach: der Schalter hat hier keine Entsprechung.
    id: 'pi', name: 'pi', bin: 'pi', fortsetzenGenau: false, meldet: 'erweiterung',
    argv: (a) => a.fortsetzen
      ? ['pi', '-e', a.melder.pi, '--continue', '--append-system-prompt', a.briefing]
      : ['pi', '-e', a.melder.pi, '--append-system-prompt', a.briefing, ...(a.auftrag ? [a.auftrag] : [])],
  },
}

export function verfuegbareClis(): CliId[] {
  const pfad = enhancedPath()
  return (Object.keys(ADAPTER) as CliId[]).filter((c) => !!findeProgramm(ADAPTER[c].bin, pfad))
}

// --- Verwaltung -----------------------------------------------------------

export interface StartOpts {
  projekt: Projekt
  art?: 'cli' | 'terminal' | 'web'
  cli?: CliId
  /** Vorlage einer Web-Session (`web-vorlagen.ts`). */
  vorlage?: string
  titel?: string
  zweck?: string
  roadmap?: Sitzung['roadmap']
  auftrag?: string
  ohneRueckfragen?: boolean
  /** Inhalt der Briefing-Datei; wird im Laufordner abgelegt (SE-08). */
  briefing: (s: Sitzung) => string
}

export interface SitzungenEvents {
  ausgabe: (sid: string, data: string, seq: number) => void
  geaendert: (s: Sitzung) => void
  schlange: (sid: string, laenge: number) => void
  zugestellt: (sid: string, kennung: string) => void
}

const RUHE_MS = 1800
const ECHO_MS = 400

export class Sitzungen extends EventEmitter {
  private reg: Ablage<{ sitzungen: Record<string, Sitzung> }>
  private lauf = new Map<string, Laufzeit>()
  private takt: ReturnType<typeof setInterval> | null = null

  constructor() {
    super()
    this.reg = new Ablage(path.join(HOME, 'sitzungen.json'), 1, () => ({ sitzungen: {} as Record<string, Sitzung> }))
  }

  get fehler(): string | null {
    return this.reg.fehler
  }

  /** Nach dem Start: laufende tmux-Sessions wieder anbinden, verschwundene als beendet führen. */
  async aufnehmen(): Promise<void> {
    const leben = new Set(await listSessions())
    for (const s of Object.values(this.reg.get().sitzungen)) {
      // Jeder Eintrag einzeln und defensiv: ein defekter darf die anderen nicht mitreißen (NF-04).
      try {
        // Eine Web-Session hat kein tmux: offen bleibt sie, bis der Mensch sie schließt.
        if (s.art === 'web') {
          if (s.zustand !== 'beendet') { s.zustand = 'ruhig'; s.achtung = undefined; this.laufzeit(s.id) }
          continue
        }
        // Was in tmux noch läuft, ist nicht beendet, auch wenn das Register es so führt
        // (etwa nach einer verlorenen Anbindung). Die ursprüngliche Session geht einer Kopie vor.
        const name = [`cd-${s.id}`, s.tmux].find((n) => leben.has(n))
        if (name) {
          s.tmux = name
          if (s.zustand === 'beendet') this.wiederDa(s)
          this.anbinden(s)
        } else s.zustand = 'beendet'
      } catch { s.zustand = 'beendet' }
    }
    this.reg.save()
    this.nachholen()
    this.takt ??= setInterval(() => this.tick(), 600)
  }

  /**
   * Meldungen aus der Zeit, in der das Deck nicht lief (`coop _ereignis` legt sie ab), in ihrer Reihenfolge nachholen.
   * Läuft auch im Takt weiter: ein Befehl, der das Deck knapp verfehlt hat, legt seine Meldung erst ab, wenn es schon läuft.
   */
  nachholen(): void {
    for (const s of this.liste()) {
      if (s.zustand === 'beendet') continue
      const datei = verpasstDatei(s.id)
      // Erst umbenennen, dann lesen: was währenddessen dazukommt, landet in einer neuen Datei und geht nicht verloren.
      const meine = `${datei}.${id(6)}`
      let text: string
      try {
        fs.renameSync(datei, meine)
        text = fs.readFileSync(meine, 'utf-8')
      } catch { continue }
      fs.rmSync(meine, { force: true })
      const vorher = s.freigabe
      for (const was of text.split('\n')) this.ereignis(s.id, was)
      // Eine nachgeholte Meldung kann älter sein als die offene Frage: sie hebt die Sperre nicht auf.
      if (vorher && !s.freigabe) { s.freigabe = vorher; s.achtung = 'wartet'; this.speichern(s) }
    }
  }

  schliessen(): void {
    if (this.takt) clearInterval(this.takt)
    this.takt = null
    for (const l of this.lauf.values()) l.client?.close()
    this.lauf.clear()
  }

  liste(projektId?: string): Sitzung[] {
    return Object.values(this.reg.get().sitzungen)
      .filter((s) => !projektId || s.projektId === projektId)
      .sort((a, b) => a.erstellt - b.erstellt)
  }

  get(sid: string): Sitzung | undefined {
    return this.reg.get().sitzungen[sid]
  }

  schlangenlaenge(sid: string): number {
    return this.lauf.get(sid)?.schlange.length ?? 0
  }

  private laufzeit(sid: string): Laufzeit {
    let l = this.lauf.get(sid)
    if (!l) {
      l = { client: null, seq: 0, letzteAusgabe: 0, letzteEingabe: 0, gestartet: Date.now(), hookArbeitet: false, hookBekannt: false, arbeitetSeit: 0, schlange: [], stelltZu: false }
      this.lauf.set(sid, l)
    }
    return l
  }

  private anbinden(s: Sitzung): void {
    const l = this.laufzeit(s.id)
    if (l.client?.alive) return
    l.client = new TmuxClient(s.tmux, {
      output: (data) => {
        const jetzt = Date.now()
        if (jetzt - l.letzteEingabe > ECHO_MS) l.letzteAusgabe = jetzt
        l.seq += 1
        this.emit('ausgabe', s.id, data, l.seq)
      },
      exit: () => {
        l.client = null
        void this.anbindungVerloren(s, l)
      },
    })
  }

  /**
   * Der Steuer-Client ist weg. Das heißt nicht, dass die Session zu Ende ist: tmux trennt auch einen Client, der zu
   * lange nicht gelesen hat, und er kann für sich allein abstürzen. Läuft die Session noch, bindet das Deck sie wieder
   * an. Sonst stünde sie als beendet da, und „Fortsetzen“ startete dasselbe Gespräch ein zweites Mal daneben.
   */
  private async anbindungVerloren(s: Sitzung, l: Laufzeit): Promise<void> {
    const name = s.tmux
    const jetzt = Date.now()
    l.verloren = [...(l.verloren ?? []).filter((z) => jetzt - z < 60000), jetzt]
    // Beim ersten Mal sofort, danach mit wachsendem Abstand; nach sechs Verlusten in einer Minute ist Schluss.
    for (let i = l.verloren.length; i <= 6; i++) {
      if (i > 1) await new Promise((r) => setTimeout(r, 250 * 2 ** (i - 1)).unref())
      const da = await lebt(name)
      // Inzwischen beendet, fortgesetzt, schon wieder angebunden oder das Deck schließt.
      if (this.lauf.get(s.id) !== l || l.client || s.tmux !== name || s.zustand === 'beendet') return
      if (da === false) break
      if (da) {
        this.anbinden(s)
        this.emit('neu-verbunden', s.id)
        return
      }
    }
    s.zustand = 'beendet'
    s.achtung = undefined
    s.freigabe = undefined
    this.speichern(s)
  }

  private speichern(s: Sitzung): void {
    this.reg.save()
    this.emit('geaendert', s)
  }

  laufOrdner(sid: string): string {
    return path.join(RUNS, sid)
  }

  async starten(o: StartOpts): Promise<Sitzung> {
    const art = o.art ?? 'cli'
    if (art === 'web') return this.webStarten(o)
    const cli = art === 'cli' ? (o.cli ?? o.projekt.cli) : null
    const sid = id(10)
    // Nicht die Anzahl allein: nach dem Entfernen einer Session käme dieselbe Nummer ein zweites Mal.
    const bisher = this.liste(o.projekt.id)
    const nummer = Math.max(bisher.length, ...bisher.map((x) => x.nummer ?? 0)) + 1
    const s: Sitzung = {
      id: sid, projektId: o.projekt.id, art, cli,
      nummer,
      titel: o.titel?.trim() || (o.zweck?.trim() ? kurz(o.zweck, 40) : '') || (art === 'terminal' ? t('sitzung.terminal', { n: nummer }) : `${ADAPTER[cli!].name} ${nummer}`),
      zweck: o.zweck, roadmap: o.roadmap, tmux: `cd-${sid}`,
      cliSessionId: crypto.randomUUID(), erstellt: Date.now(), aktiv: Date.now(), zustand: 'arbeitet',
      frei: art === 'cli' ? !!o.ohneRueckfragen : undefined,
    }
    await this.tmuxStarten(s, o.projekt, o.briefing(s), o.auftrag, false)
    this.reg.get().sitzungen[sid] = s
    this.speichern(s)
    return s
  }

  /**
   * Web-Session (R-100): kein Prozess, nur Register, Briefing im Laufordner und die Schlange. Den Auftrag bekommt der
   * Agent mit dem ersten Abholen über den Connector, wie eine CLI ihn beim Start bekäme.
   */
  private webStarten(o: StartOpts): Sitzung {
    const v = WEB_VORLAGEN[o.vorlage ?? '']
    if (!v) throw new Error(t('fehler.webVorlage', { vorlage: o.vorlage ?? '—', liste: Object.keys(WEB_VORLAGEN).join(', ') }))
    const sid = id(10)
    const bisher = this.liste(o.projekt.id)
    const nummer = Math.max(bisher.length, ...bisher.map((x) => x.nummer ?? 0)) + 1
    const s: Sitzung = {
      id: sid, projektId: o.projekt.id, art: 'web', cli: null, web: { vorlage: v.id, adresse: v.adresse },
      nummer,
      titel: o.titel?.trim() || (o.zweck?.trim() ? kurz(o.zweck, 40) : '') || `${v.name} ${nummer}`,
      zweck: o.zweck, roadmap: o.roadmap, tmux: '',
      erstellt: Date.now(), aktiv: Date.now(), zustand: 'ruhig',
    }
    this.briefingAblegen(s, o.briefing(s))
    this.reg.get().sitzungen[sid] = s
    const l = this.laufzeit(sid)
    if (o.auftrag?.trim()) l.schlange.push({ text: o.auftrag.trim(), kennung: 'auftrag' })
    this.speichern(s)
    return s
  }

  private briefingAblegen(s: Sitzung, briefing: string): string {
    const ordner = this.laufOrdner(s.id)
    ensureDir(ordner)
    const datei = path.join(ordner, 'briefing.md')
    writeFileAtomic(datei, briefing)
    return datei
  }

  /** Briefing einer Web-Session, wie der Connector es dem Agenten gibt. */
  webBriefing(sid: string): string {
    try { return fs.readFileSync(path.join(this.laufOrdner(sid), 'briefing.md'), 'utf-8') } catch { return '' }
  }

  /**
   * Was für eine Web-Session in der Schlange liegt, holt der Connector ab: es geht mit seiner nächsten Antwort an den
   * Agenten. Danach ist die Schlange leer; jede Kennung gilt als zugestellt.
   */
  abholen(sid: string): string[] {
    const s = this.get(sid)
    const l = this.lauf.get(sid)
    if (!s || s.art !== 'web' || !l?.schlange.length) return []
    const raus = l.schlange.splice(0)
    this.emit('schlange', sid, 0)
    for (const n of raus) if (n.kennung && n.kennung !== 'auftrag') this.emit('zugestellt', sid, n.kennung)
    return raus.map((n) => n.text)
  }

  /**
   * Als beendet geführt, läuft aber noch. Was sie in der Zwischenzeit gemeldet hat, ist verloren, auch eine offene
   * Freigabefrage. Bei einer CLI gilt deshalb eine als offen, bis der Mensch antwortet oder die CLI sich meldet:
   * sonst bestätigte die Eingabetaste eines wartenden Auftrags eine Frage, die niemand gesehen hat.
   */
  private wiederDa(s: Sitzung): void {
    s.zustand = 'ruhig'
    if (s.art !== 'cli') return
    s.zustand = 'wartet'
    s.achtung = 'wartet'
    s.freigabe ||= 1
    this.laufzeit(s.id).hookBekannt = false
  }

  /** Abgelegte Session wieder aufnehmen (SE-05). */
  async fortsetzen(sid: string, projekt: Projekt, briefing: (s: Sitzung) => string): Promise<Sitzung> {
    const s = this.get(sid)
    if (!s) throw new Error(t('fehler.sitzungUnbekannt'))
    if (s.zustand !== 'beendet') return s
    if (s.art === 'web') {
      this.briefingAblegen(s, briefing(s))
      s.zustand = 'ruhig'
      s.aktiv = Date.now()
      this.laufzeit(s.id)
      this.speichern(s)
      return s
    }
    // Läuft sie in tmux doch noch, wird sie angebunden: ein zweiter Start ließe zwei Prozesse im selben Gespräch schreiben.
    if (await lebt(s.tmux)) {
      this.wiederDa(s)
      s.aktiv = Date.now()
      this.laufzeit(s.id).verloren = []
      this.anbinden(s)
      this.speichern(s)
      return s
    }
    s.tmux = `cd-${sid}-${id(3)}`
    await this.tmuxStarten(s, projekt, briefing(s), undefined, true)
    s.zustand = 'arbeitet'
    s.aktiv = Date.now()
    this.speichern(s)
    return s
  }

  private async tmuxStarten(s: Sitzung, projekt: Projekt, briefing: string, auftrag: string | undefined, fortsetzen: boolean): Promise<void> {
    const ordner = this.laufOrdner(s.id)
    ensureDir(ordner)
    const briefingDatei = path.join(ordner, 'briefing.md')
    writeFileAtomic(briefingDatei, briefing)
    const settings = path.join(ordner, 'claude-settings.json')
    const coop = path.join(BIN, 'coop')
    writeJson(settings, claudeSettings(coop))

    const env: Record<string, string> = {
      PATH: enhancedPath(), TERM: 'xterm-256color', COLORTERM: 'truecolor',
      LANG: process.env.LANG || (sprache() === 'de' ? 'de_DE.UTF-8' : 'en_US.UTF-8'),
      COOP_DECK_HOME: HOME, COOP_PROJEKT: projekt.pfad, COOP_PROJEKT_ID: projekt.id, COOP_SITZUNG: s.id,
    }
    // MCP-Server des Decks: derselbe Befehl `coop`, an Projekt und Session gebunden (AG-04).
    const mcpEnv = { COOP_DECK_HOME: HOME, COOP_PROJEKT: projekt.pfad, COOP_PROJEKT_ID: projekt.id, COOP_SITZUNG: s.id }
    const claudeDatei = path.join(ordner, 'mcp.json')
    writeJson(claudeDatei, { mcpServers: { coop: { command: coop, args: ['mcp'], env: mcpEnv } } })
    const opencodeDatei = path.join(ordner, 'opencode.json')
    // Zustandsmeldungen: nur anlegen, was die gewählte CLI braucht.
    const melder = { codex: [] as string[], pi: path.join(ordner, 'pi-melder.ts') }
    const plugins: string[] = []
    if (s.cli === 'codex') melder.codex = [...codexHookArgs(coop), ...await codexVertrauen(coop)]
    if (s.cli === 'opencode') plugins.push(opencodePlugin(path.join(ordner, 'opencode-melder'), coop, mcpEnv))
    if (s.cli === 'pi') piErweiterung(melder.pi, coop, mcpEnv)
    writeJson(opencodeDatei, { $schema: 'https://opencode.ai/config.json', mcp: { coop: { type: 'local', command: [coop, 'mcp'], environment: mcpEnv, enabled: true } }, plugins })
    const angaben = { briefing: briefingDatei, auftrag, cliSessionId: s.cliSessionId!, settings, titel: s.titel, fortsetzen, frei: !!s.frei, mcp: { befehl: coop, env: mcpEnv, claudeDatei }, melder, ordner: (projekt.ordnerOffen ? [] : projekt.ordner ?? []).filter((o) => o.da).map(({ pfad, rolle }) => ({ pfad, rolle })) }
    if (s.art === 'cli') Object.assign(env, ADAPTER[s.cli!].env?.({ ...angaben, opencodeDatei }) ?? {})
    const argv = s.art === 'terminal' ? [anmeldeShell(process.platform, process.env), '-l'] : ADAPTER[s.cli!].argv(angaben)
    await createSession({ name: s.tmux, cwd: projekt.pfad, argv, env })
    if (s.cli === 'claude') s.cliTitel = s.titel
    const l = this.laufzeit(s.id)
    l.gestartet = Date.now()
    l.letzteAusgabe = Date.now()
    l.hookArbeitet = !!auftrag
    this.anbinden(s)
  }

  /** Für die Oberfläche: Größe setzen und den aktuellen Bildschirm holen. */
  async verbinden(sid: string, cols: number, rows: number): Promise<{ wiederherstellen: string; seq: number } | null> {
    const s = this.get(sid)
    const l = this.lauf.get(sid)
    if (!s || !l?.client?.alive) return null
    await l.client.resize(cols, rows)
    // Kurz warten: das TUI zeichnet nach dem SIGWINCH neu, erst dann stimmt der Schnappschuss.
    await new Promise((r) => setTimeout(r, 120))
    const snap = await l.client.snapshot()
    return { wiederherstellen: restoreSequence(snap), seq: l.seq }
  }

  groesse(sid: string, cols: number, rows: number): void {
    void this.lauf.get(sid)?.client?.resize(cols, rows)
  }

  eingabe(sid: string, data: string): void {
    const l = this.lauf.get(sid)
    if (!l?.client?.alive) return
    l.letzteEingabe = Date.now()
    const s = this.get(sid)
    // Blättern ist keine Antwort: die Session wartet danach immer noch.
    if (s?.achtung && !BLAETTERN.test(data)) { s.achtung = undefined; this.speichern(s) }
    if (s?.freigabe && antwortet(s.cli, data)) { s.freigabe = s.freigabe - 1 || undefined; this.speichern(s) }
    void l.client.sendText(data)
  }

  /**
   * Eingabe aus dem Zuhören. Das Mikrofon ist dabei dauernd offen, deshalb entscheidet der Kern, der jede Session kennt:
   * unbekannte, beendete und auf eine Freigabe wartende Sessions bekommen nichts (`trotzdem` für Befehle mit Rufwort).
   * Leere Daten fragen nur, ob die Session gerade annimmt. `absenden` schickt nach, sofern sie dann immer noch annimmt.
   */
  async sprachEingabe(sid: string, data: string, o: { absenden?: boolean; trotzdem?: boolean } = {}): Promise<'ok' | 'freigabe' | 'beendet' | 'shell'> {
    const lage = () => {
      const s = this.get(sid)
      if (!s || s.zustand === 'beendet' || !this.lauf.get(sid)?.client?.alive) return 'beendet' as const
      return s.freigabe && !o.trotzdem ? 'freigabe' as const : 'ok' as const
    }
    const vorher = lage()
    if (vorher !== 'ok') return vorher
    // In einer Shell wäre der Umbruch ein Abschicken.
    if (data === '\n' && this.get(sid)!.art === 'terminal') return 'shell'
    if (data) this.eingabe(sid, data)
    if (!o.absenden) return 'ok'
    // Getrennt vom Text: in einem Zug gilt beides der CLI als eingefügt, und die Eingabe bleibt stehen.
    await new Promise((r) => setTimeout(r, 250))
    const nachher = lage()
    if (nachher === 'ok') this.eingabe(sid, '\r')
    return nachher
  }

  async beenden(sid: string): Promise<void> {
    const s = this.get(sid)
    if (!s) return
    if (s.art !== 'web') await killSession(s.tmux)
    else this.lauf.get(sid)?.schlange.splice(0)
    s.zustand = 'beendet'
    s.achtung = undefined
    s.freigabe = undefined
    this.speichern(s)
  }

  entfernen(sid: string): void {
    const s = this.get(sid)
    if (!s || s.zustand !== 'beendet') return
    delete this.reg.get().sitzungen[sid]
    this.lauf.delete(sid)
    this.reg.save()
    try { fs.rmSync(this.laufOrdner(sid), { recursive: true, force: true }) } catch { /* egal */ }
  }

  aendern(sid: string, patch: Partial<Pick<Sitzung, 'titel' | 'titelFest' | 'zweck' | 'ergebnis' | 'achtung' | 'punkte'>>): void {
    const s = this.get(sid)
    if (!s) return
    Object.assign(s, patch)
    this.speichern(s)
  }

  /**
   * Was Claude Code dem Hook über sich mitgibt: welches Gespräch läuft und wie es heißt
   * (`session_id`, `session_title` auf stdin, gemessen an 2.1.337). Mit `/resume` oder `/clear`
   * wechselt die CLI das Gespräch, ohne dass das Deck es sonst erführe: dann gilt die neue
   * Kennung, damit „Fortsetzen“ dieses Gespräch aufnimmt und nicht das leere vom Start.
   * Heißt die CLI anders, als das Deck ihr zuletzt gesagt hat (fortgesetztes Gespräch,
   * `/rename` von Hand), und hat sich der Reiter seither nicht geändert, übernimmt der
   * Reiter den Namen der CLI. Sonst nennt `titelFuerCli` ihr den des Reiters.
   */
  cliAbgleich(sid: string, cli: { sessionId?: string; titel?: string }): void {
    const s = this.get(sid)
    if (!s || s.cli !== 'claude') return
    let geaendert = false
    // Die Kennung landet beim Fortsetzen hinter `--resume` in der Befehlszeile: nur eine UUID, nie etwas, das als Option gelesen würde.
    if (cli.sessionId && UUID.test(cli.sessionId) && cli.sessionId !== s.cliSessionId) {
      s.cliSessionId = cli.sessionId
      // Nennt die CLI keinen Namen, ist der alte Abgleich hinfällig: der Reiter wird ihr neu genannt.
      if (cli.titel === undefined) s.cliTitel = undefined
      geaendert = true
    }
    if (cli.titel !== undefined && cli.titel !== s.cliTitel) {
      const ist = kurz(cli.titel, 40)
      // Übernommen gilt der Name als abgeglichen, auch wenn die CLI ihn ungekürzt führt.
      const [titel, cliTitel] = ist && !s.titelFest && s.titel === s.cliTitel ? [ist, ist] : [s.titel, cli.titel]
      if (titel !== s.titel || cliTitel !== s.cliTitel) {
        Object.assign(s, { titel, cliTitel })
        geaendert = true
      }
    }
    // Auch das Gespräch trägt nur eine Nummer (älter als dieser Abgleich): dann gilt der Name,
    // unter dem das Deck es früher geführt hat. `titelFuerCli` nennt ihn danach der CLI.
    if (!s.titelFest && STARTNAME.test(s.titel)) {
      const frueher = Object.values(this.reg.get().sitzungen)
        .filter((x) => x.id !== s.id && x.cli === 'claude' && x.cliSessionId === s.cliSessionId && !STARTNAME.test(x.titel))
        .sort((a, b) => b.aktiv - a.aktiv)[0]
      if (frueher) { s.titel = frueher.titel; geaendert = true }
    }
    if (geaendert) this.speichern(s)
  }

  /**
   * Der Name des Reiters, wenn die CLI ihn noch nicht kennt, sonst null. Claude Code führt
   * einen eigenen Namen je Session (Eingabezeile, Liste von `/resume`); ohne Abgleich bliebe
   * dort der Name vom Start stehen, während der Reiter längst das Thema trägt. Gemessen an
   * 2.1.334: der Hook `UserPromptSubmit` darf ihn mit `sessionTitle` setzen,
   * an 2.1.346 auch `SessionStart`. Nur bei
   * Änderung, damit ein `/rename` von Hand in der CLI stehen bleibt.
   */
  titelFuerCli(sid: string): string | null {
    const s = this.get(sid)
    if (!s || s.cli !== 'claude' || s.cliTitel === s.titel) return null
    s.cliTitel = s.titel
    this.reg.save()
    return s.titel
  }

  /** Meldung der CLI über Hook, Plugin oder Erweiterung (siehe `melder.ts`). */
  ereignis(sid: string, was: string): void {
    if (!MELDUNGEN.has(was)) return
    const s = this.get(sid)
    const l = this.lauf.get(sid)
    if (!s || !l || s.zustand === 'beendet') return
    if (s.art === 'web' && was === 'arbeitet') { l.webZuletzt = Date.now(); s.aktiv = Date.now() }
    const vorher = s.achtung
    const freigabe = s.freigabe
    const bekannt = l.hookBekannt
    l.hookBekannt = true
    // Bei Claude Code kann das Gespräch enden, während eine Unteraufgabe noch fragt: dort zählen nur Antworten.
    if (was === 'unterbrochen' || ((was === 'arbeitet' || was === 'ruhig') && s.cli !== 'claude')) s.freigabe = undefined
    if (was === 'arbeitet') { l.hookArbeitet = true; s.achtung = undefined }
    // Der Mensch hat selbst abgebrochen: Ruhe, aber nichts, was auf ihn wartet.
    if (was === 'unterbrochen') { l.hookArbeitet = false; s.achtung = undefined }
    // Eindeutig „braucht Freigabe“ (Codex, opencode): gilt auch, wenn das Deck den Anfang des Zugs nicht gesehen hat.
    if (was === 'freigabe') { l.hookArbeitet = true; s.achtung = 'wartet'; s.freigabe = Number(s.freigabe ?? 0) + 1 }
    if (was === 'ruhig') {
      l.hookArbeitet = false
      if (s.zustand === 'arbeitet' || s.zustand === 'wartet') s.achtung = 'fertig'
    }
    // Erinnerung an eine offene Frage. Sessions mit Einstellungen von früher melden so auch bloßes Warten, deshalb gilt es
    // nur mitten in der Arbeit oder wenn das Deck neu gestartet ist und den Stand nicht kennt: dann lieber gesperrt.
    if (was === 'wartet' && (l.hookArbeitet || !bekannt)) { s.achtung = 'wartet'; s.freigabe ||= 1 }
    const zustand = s.zustand
    this.neuBewerten(s, l)
    // Ändert sich nur, was auf den Menschen wartet, erfährt es der Eingang trotzdem.
    if ((s.achtung !== vorher || s.freigabe !== freigabe) && s.zustand === zustand) this.speichern(s)
  }

  /**
   * Auftrag in die Schlange legen (E6). Zugestellt wird, wenn die Session auf
   * Eingabe wartet; `sofort` umgeht das. Eine offene Freigabefrage umgeht nichts:
   * die Eingabetaste nach dem Text würde sie bestätigen.
   */
  zustellen(sid: string, text: string, kennung?: string, sofort = false): void {
    const s = this.get(sid)
    if (!s || s.zustand === 'beendet') throw new Error(t('fehler.sitzungLaeuftNicht'))
    const l = this.laufzeit(sid)
    const zeile = text.replace(/\s*\n+\s*/g, ' ').trim()
    // Derselbe Auftrag wartet schon ungelesen (zweimal gedrückt): ein zweites Mal bringt der Session nichts.
    if (!l.schlange.some((n) => n.text === zeile && n.kennung === kennung)) l.schlange.push({ text: zeile, kennung })
    this.emit('schlange', sid, l.schlange.length)
    if (sofort) void this.pumpen(s, l, true)
  }

  jetztZustellen(sid: string): void {
    const s = this.get(sid)
    const l = this.lauf.get(sid)
    if (s?.freigabe) throw new Error(t('fehler.freigabeOffen', { titel: s.titel }))
    if (s && l) void this.pumpen(s, l, true)
  }

  private bereit(l: Laufzeit): boolean {
    const jetzt = Date.now()
    return !l.hookArbeitet && jetzt - l.letzteAusgabe > RUHE_MS && jetzt - l.gestartet > 4000
  }

  private async pumpen(s: Sitzung, l: Laufzeit, erzwingen = false): Promise<void> {
    if (l.stelltZu || s.freigabe || !l.schlange.length || !l.client?.alive) return
    if (!erzwingen && !this.bereit(l)) return
    l.stelltZu = true
    try {
      const n = l.schlange[0]
      if (!n.getippt) await l.client.sendText(n.text)
      n.getippt = true
      await new Promise((r) => setTimeout(r, 250))
      // Kam die Frage zwischen Text und Eingabetaste, bleibt der Auftrag vorn stehen; nach der Antwort fehlt nur noch die Taste.
      if (s.freigabe || !l.client?.alive) return
      l.schlange.shift()
      await l.client.sendKey('Enter')
      l.letzteAusgabe = Date.now()
      if (l.hookBekannt) l.hookArbeitet = true
      this.emit('schlange', s.id, l.schlange.length)
      if (n.kennung) this.emit('zugestellt', s.id, n.kennung)
    } finally {
      l.stelltZu = false
    }
  }

  private neuBewerten(s: Sitzung, l: Laufzeit): void {
    if (s.zustand === 'beendet') return
    const jetzt = Date.now()
    const laut = jetzt - l.letzteAusgabe < RUHE_MS
    let neu: Zustand
    if (s.achtung === 'wartet') neu = 'wartet'
    else if (l.hookBekannt ? l.hookArbeitet : laut) neu = 'arbeitet'
    else neu = 'ruhig'
    if (neu === 'arbeitet' && s.zustand !== 'arbeitet') l.arbeitetSeit = jetzt
    // Ohne Hooks: „fertig“ melden, wenn nach längerer Arbeit Ruhe einkehrt.
    if (!l.hookBekannt && s.art === 'cli' && s.zustand === 'arbeitet' && neu === 'ruhig' && jetzt - l.arbeitetSeit > 8000) s.achtung = 'fertig'
    if (neu !== s.zustand || laut) {
      const geaendert = neu !== s.zustand
      s.zustand = neu
      if (laut) s.aktiv = jetzt
      if (geaendert) this.speichern(s)
    }
  }

  private tick(): void {
    this.nachholen()
    for (const [sid, l] of this.lauf) {
      const s = this.get(sid)
      if (!s || s.zustand === 'beendet') continue
      // Eine Web-App meldet kein Ende ihres Zugs: nach einer Weile ohne Aufruf des Connectors gilt sie als fertig.
      if (s.art === 'web' && l.hookArbeitet && Date.now() - (l.webZuletzt ?? 0) > WEB_RUHE_MS) this.ereignis(sid, 'ruhig')
      const vorher = s.achtung
      this.neuBewerten(s, l)
      if (s.achtung !== vorher) this.speichern(s)
      void this.pumpen(s, l)
    }
  }
}
