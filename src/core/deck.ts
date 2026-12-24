/**
 * Der Kern des Coop Deck: Projekte, Sessions, Artefakte, Protokoll, Dienste.
 * Ohne Electron lauffähig; die Oberfläche hängt sich über Ereignisse und Methoden an (NF-09).
 */
import { mitSchluessel, ohneSchluessel } from './seitenadresse'
import { zeigtAufsDeck } from './bildadresse'
import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'
import { EventEmitter } from 'events'
import { spawn, execFileSync, type ChildProcess } from 'child_process'
import { Ablage, HOME, RUNS, TYPEN, nutzer, setzeNutzer, sprachVorgabe, ensureDir, readJson, readJsonStreng, writeFileAtomic, writeJson, innerhalb, enhancedPath, kurz } from './basis'
import { Projekte, coopDir, sprachDatei, type Projekt, type Artefakt, type ArtefaktTyp, type CliId, type Dienst, type ProjektMeta, type WeitererOrdner, metaRegeln } from './projekte'
import { Sitzungen, ADAPTER, verfuegbareClis, type Sitzung } from './sitzungen'
import * as rm from './roadmap'
import * as inhalt from './inhalt'
import * as helfer from './helfer'
import * as pk from './protokoll'
import * as wt from './weitere'
import * as hy from './hygiene'
import { erkennenDatei, sprechen, sagenStufe, AKTIONEN, type SprachEinstellung } from './sprache'
import * as of from './oberflaeche'
import * as einst from './einstellungen'
import { rechner, rechnerBenennen as rechnerNameSchreiben } from './rechner'
import { anmeldeShell } from './plattform'
import * as dl from './dienstlauf'
import * as tg from './telegram'
import * as ds from './design'
import { Heimaten, type HeimatFrage } from './heimat'
import * as hr from './heimat-regeln'
import { Wechselwerk, type WechselUmfeld } from './wechsel'
import { KENNUNG_MUSTER, NAME_MUSTER } from './fern/eingabe'
import * as ub from './unterbrechungen'
import { t, setzeSprache, sprache, istSprache, type Sprache } from '../texte'
import { THEMA_IDS, DUNKLE_IDS, type DunkelId, type HellId, type Dichte } from './thema'
import type { AktualisierungEinstellung } from './aktualisierung'

export interface Zeigen {
  projektId: string
  artefakt?: string
  url?: string
  datei?: string
  ref?: string
  /** Die Session, die zeigt: folgt der Mensch dem Angebot aus einem anderen Projekt, landet er bei ihr. */
  sitzung?: string
  /** Ihr Titel, nur für das Angebot hier; über die Fernverbindung geht er nicht. */
  titel?: string
}

export interface EingangPosten {
  art: 'frage' | 'sitzung' | 'hinweis' | 'schlange' | 'anfrage' | 'lieferung' | 'dienst' | 'heimat'
  projektId: string
  projekt: string
  kennung: string
  titel: string
  text?: string
  zeit: string
  frage?: pk.Frage
  sitzung?: string
  artefakt?: string
  ref?: string
}

/** Treffer der Suche über alles (QL-09). */
export interface Treffer {
  art: 'projekt' | 'sitzung' | 'artefakt' | 'punkt' | 'rueckmeldung' | 'uebergabe'
  projektId: string
  projekt: string
  kennung: string
  titel: string
  text?: string
  /** Wozu der Treffer gehört: Artefakt und Stelle darin. */
  artefakt?: string
  ref?: string
}

/** Zugang für Handy und Tablet (CP-12). Aus, bis er in den Einstellungen eingeschaltet wird. */
export interface MobilEinstellung {
  an?: boolean
  port?: number
  /** Unter dieser Adresse erreicht das Handy den Zugang, zum Beispiel die eines Weiterleiters im eigenen Netz. */
  adresse?: string
  schluessel?: string
}

export const MOBIL_PORT = 8744

/**
 * Einstellungen des Kerns (`einstellungen.json`). Ein neues Feld gehört auch in `FELDER` in `einstellungen.ts`:
 * mit einem Schlüssel im Verzeichnis, damit eine Session es lesen und setzen kann, oder ausdrücklich ohne.
 * Sonst scheitert die Typprüfung.
 */
export interface KernEinstellungen {
  ohneRueckfragen: boolean
  name?: string
  sprache?: SprachEinstellung
  anzeigesprache?: Sprache
  mobil?: MobilEinstellung
  telegram?: tg.TelegramEinstellung
  designOrdner?: string[]
  helfer?: helfer.HelferEinstellung
  /** Ordner für hergeholte Projekte (R-72): Vorgabe für den Zielordner, wenn ein Projekt hierher wechselt. */
  heimatOrdner?: string
  /** Aktualisierung (R-99): Quelle, Ordner des Quelltexts, Automatik. */
  aktualisierung?: AktualisierungEinstellung
}

export interface DienstZustand {
  name: string
  url: string
  start: string
  gemeinsam: boolean
  zweck: string
  hilfe: string
  /** Steht für genau diese Angaben; die Bestätigung nennt sie. */
  kennung: string
  laeuft: boolean
  freigegeben: boolean
  vonUns: boolean
  /** Deaktiviert (R-80): startet nicht und wird nicht angeboten, bleibt aber hinterlegt. */
  aus: boolean
  /**
   * Zustand für die Verwaltung (R-80). `startet`: vom Deck gestartet, noch nicht erreichbar; `fehler`: der Prozess des
   * Decks endete, ohne dass jemand ihn anhielt (`fehler` sagt wie). Ein Kern vor R-80 schickt das Feld nicht.
   */
  zustand: 'laeuft' | 'startet' | 'steht' | 'fehler' | 'unbestaetigt' | 'aus' | 'aussen'
  fehler?: string
}

/**
 * Der Weg zu den anderen Rechnern für die Heimat (R-63, `fern/heimat.ts`). Ihn setzt der Kernprozess; ohne ihn
 * (Tests, ein Deck ohne andere Rechner) gibt es keine Festlegung, und jedes Projekt ist dort beheimatet, wo es liegt.
 */
export interface HeimatWeg {
  /** Legt die Heimat fest, nachdem der Mensch hier zugestimmt hat. Liefert die Zeile, die er liest. */
  festlegen(o: { pid?: string; kennung?: string; ziel: string; mit?: string }): Promise<string>
  /** Abgleich mit einer Gegenstelle (Rechnerkennung) oder allen verbundenen. */
  abgleichen(gegenstelle?: string): void
  /** Name eines anderen Rechners zu seiner Kennung, wenn er in der Liste steht. */
  name(kennung: string): string | undefined
}

/** Der Weg zum Wechsel der Heimat über andere Rechner (R-72, `fern/wechsel.ts`). */
export interface WechselWeg {
  antworten(fid: string, ja: boolean): Promise<string>
  /** `coop projekt heimat wechseln|stand …`: `rest` beginnt mit `wechseln` oder `stand`. */
  befehl(o: { rest: string[]; flag: (n: string) => string | undefined; kontext?: Projekt; sitzung?: string; von: string }): Promise<{ code: number; aus: string; wechselFrage?: string }>
}

export interface BildAuftrag {
  url: string
  breite: number
  hoehe: number
  scrollY?: number
  /**
   * Die Adresse hat das Deck selbst gebaut (Artefakt, Datei, R-96). Nur dann rendert die Hülle in der Partition der
   * Seiten; jede andere Adresse lädt sie in einer flüchtigen Partition ohne Cookie, in der das Deck nicht erreichbar ist.
   */
  vomDeck?: boolean
}

export class Deck extends EventEmitter {
  projekte = new Projekte()
  sitzungen = new Sitzungen()
  /** Heimat der Projekte (R-63): Zuordnung im Zustand dieses Rechners. */
  heimat = new Heimaten()
  heimatWeg: HeimatWeg | null = null
  /** Heimat wechseln (R-72). `anstossen` setzt der Weg zu den anderen Rechnern (`fern/wechsel.ts`). */
  readonly wechselUmfeld: WechselUmfeld = {
    ich: () => rechner(),
    projektMitKennung: (k) => this.projektMitKennung(k),
    laufend: (k) => this.laufendMitKennung(k),
    heimatEintrag: (k) => this.heimat.eintrag(k),
    heimatSetzen: (k, x) => {
      const e = this.heimat.eintraege()
      if (x) e[k] = x
      else delete e[k]
      this.heimat.setzen(e)
      this.heimatGeaendert()
    },
    aufnehmen: (pfad) => { this.projekte.hinzufuegen(pfad); this.emit('projekte') },
    hinweis: (pfad, text) => {
      const p = this.projekte.liste().find((x) => x.pfad === pfad)
      if (!p?.hatCoop) return
      const h = pk.hinweisAnlegen(p.pfad, { von: 'deck', text })
      this.emit('hinweis', p.id, h)
    },
    ordnerVorgabe: () => this.einstellungen.get().heimatOrdner,
    geaendert: () => this.heimatGeaendert(),
  }
  wechsel = new Wechselwerk(this.wechselUmfeld)
  /** Fragen und Befehle zum Wechsel brauchen die anderen Rechner; den Weg setzt `fern/wechsel.ts`. */
  wechselWeg: WechselWeg | null = null
  /** Einstellungen des Kerns. Vorgabe wie im Mux: Sessions starten ohne Rückfragen. */
  einstellungen = new Ablage<KernEinstellungen>(path.join(HOME, 'einstellungen.json'), 1, () => ({ ohneRueckfragen: true }))
  port = 0
  /** Schlüssel der Sessions für `/api/cli` (R-53); steht in `verbindung.json`. Öffnet keinen Weg der Seiten. */
  token = ''
  /** Schlüssel der Seiten des Decks (R-53): nur im Speicher, geht über den Kanal ans Fenster, nie an eine Session. */
  seitenToken = ''
  /** Port des Zugangs fürs Handy, solange er läuft; setzt `Mobil`. */
  mobilPort = 0
  /** Von der Oberfläche gesetzt: rendert eine Adresse zu einem PNG (CP-06). */
  bildgeber: ((a: BildAuftrag) => Promise<Buffer>) | null = null
  /** Von der Oberfläche gesetzt: nimmt das Fenster des Decks selbst auf (`coop bild --fenster`). */
  fensterbild: ((o: { zeige?: string; thema?: string; dichte?: Dichte }) => Promise<Buffer>) | null = null
  /** Mitteilung am Rechner (CP-05): über das Fenster, sonst das System. Liefert, ob sie gezeigt wurde (R-59). */
  mitteiler: ((titel: string, text: string) => Promise<boolean>) | null = null
  /** Vom Kernprozess gesetzt: zeigt einen Ordner im Dateimanager des Systems, über das Fenster (R-82). */
  ordnerZeiger: ((pfad: string) => Promise<void>) | null = null
  /** Lage des Kernprozesses für `coop kern status` (R-59). */
  kernInfo: (() => Record<string, unknown>) | null = null
  /** Beweis für einen anderen Rechner, dass hier der Kern mit diesem Schlüssel antwortet (R-61, `fern/beweis.ts`). */
  kernBeweis: ((zufall: string, frage: string) => string | null) | null = null
  /** Mit diesem Wert reicht ein anderer Rechner die Seiten dieses Kerns durch (R-62, `fern/seiten.ts`); leer: niemand. */
  fernSeiten = ''
  /** Nimmt Anfragen an Seiten anderer Rechner an (R-62, `fern/seiten.ts`); liefert, ob die Anfrage dorthin gehörte. */
  seitenWeiche: ((req: import('http').IncomingMessage, res: import('http').ServerResponse) => boolean) | null = null
  /** Dunkles Thema der Oberfläche (NeonCipher night, dusk, ember oder scuba, BlueCollar bc-night); die Seiten des Decks folgen ihm. */
  dunkelThema: DunkelId = 'night'
  /** Dichte, die die Seiten des Decks aus /lib/texte.js lesen: normal oder kompakt. */
  dichte: Dichte = 'normal'
  /** Helles Thema (day, im Tauchgang scuba-day, oder bc-day); gilt für die Seiten, wenn das System hell meldet. */
  hellThema: HellId = 'day'
  private waechter = new Map<string, fs.FSWatcher[]>()
  /** Laufende Dienste dieses Decks, je `${projekt}:${name}`: hier gestartet oder von einem früheren Kern übernommen (R-84). */
  private dienstProzesse = new Map<string, DienstLauf>()
  /** Dienste, die jemand absichtlich anhält: ihr Ende ist kein Fehler (R-80). */
  private dienstGestoppt = new WeakSet<DienstLauf>()
  /** Sieht nach übernommenen Diensten, ob sie noch laufen; nur solange es welche gibt (R-84). */
  private dienstWache: ReturnType<typeof setInterval> | null = null
  /** Wie der Prozess eines Dienstes zuletzt unerwartet endete, je Projekt und Name (R-80). */
  private dienstFehler = new Map<string, string>()
  private entprellt = new Map<string, ReturnType<typeof setTimeout>>()
  private gesammelt = new Map<string, Set<string>>()
  /** Änderungen aus dem Betrachter, die noch keiner Session gemeldet sind, je Projekt und Roadmap. */
  private ungemeldet = new Map<string, Map<string, rm.Aenderung>>()

  constructor() {
    super()
    // Die Leiste zeigt ein neues Projekt sofort, gleich wie es dazukam (auch über `coop` oder auf einem anderen Rechner).
    this.projekte.beiNeu = () => this.emit('projekte')
  }

  async start(): Promise<void> {
    ensureDir(HOME)
    setzeNutzer(this.einstellungen.get().name)
    setzeSprache(this.einstellungen.get().anzeigesprache ?? sprachVorgabe())
    // Eingeschaltet, aber ohne Schlüssel (von Hand in die Datei geschrieben): ohne ihn käme niemand hinein.
    if (this.einstellungen.get().mobil?.an && !this.einstellungen.get().mobil?.schluessel) this.mobilEinstellen({})
    ensureDir(RUNS)
    this.projekte.suchen()
    // Was ein Ende des Kerns mitten in einem Wechsel hinterlassen hat (R-72).
    await this.wechsel.aufraeumen()
    // Dienste, die ein früherer Kern gestartet hat, laufen weiter; dieser übernimmt sie (R-84).
    this.dienstUebernehmen()
    await this.sitzungen.aufnehmen()
    this.sitzungen.on('ausgabe', (sid, data, seq) => this.emit('ausgabe', sid, data, seq))
    this.sitzungen.on('neu-verbunden', (sid) => this.emit('neu-verbunden', sid))
    this.sitzungen.on('geaendert', (s: Sitzung) => { this.emit('sitzung', s); this.emit('eingang') })
    this.sitzungen.on('schlange', (sid, n) => { this.emit('schlange', sid, n); this.emit('eingang') })
    this.sitzungen.on('zugestellt', (sid: string, kennung: string) => {
      this.zugestellt.set(sid, Date.now())
      const s = this.sitzungen.get(sid)
      const p = s && this.projekte.get(s.projektId)
      // Ist die Heimat inzwischen anderswo (R-63), schreibt dieser Kern auch hier nichts unter .coop/.
      if (p && kennung.startsWith('rm:') && !this.heimatSperre(p)) {
        try { pk.rueckmeldungAendern(p.pfad, kennung.slice(3), { status: 'zugestellt' }) } catch { /* Datei von Hand entfernt */ }
      }
    })
  }

  /**
   * Hält das Deck an. Sessions laufen in tmux weiter. Dienste ebenso, wenn `dienste` 'lassen' ist (der Kernprozess beim
   * Ende, R-84): sie stehen in `dienst-prozesse.json`, und der nächste Kern übernimmt sie. Sonst (Tests, Vorgabe)
   * enden sie mit dem Deck.
   */
  stop(o: { dienste?: 'lassen' | 'beenden' } = {}): void {
    this.sitzungen.schliessen()
    for (const ws of this.waechter.values()) ws.forEach((w) => w.close())
    if (this.dienstWache) { clearInterval(this.dienstWache); this.dienstWache = null }
    if (o.dienste === 'lassen') { this.dienstLaeufeSchreiben(); return }
    for (const l of this.dienstProzesse.values()) { this.dienstGestoppt.add(l); if (l.kind || dl.gehoertNoch(l)) dienstSignal(l, 'SIGTERM') }
    this.dienstProzesse.clear()
    this.dienstLaeufeSchreiben()
  }

  /**
   * Sprache der Oberfläche wählen (UI-09). Gilt sofort für alles, was das Deck von da an
   * schreibt; laufende Sessions behalten ihr Briefing, bis sie neu starten.
   */
  spracheSetzen(s: unknown): Sprache {
    if (!istSprache(s)) return sprache()
    this.einstellungen.get().anzeigesprache = s
    this.einstellungen.save()
    setzeSprache(s)
    this.emit('sprache', s)
    return s
  }

  // --- Einstellungen: dieselben Funktionen für Dialog und Sessions (R-71) ---

  /**
   * Einstellungen des Kerns, wie die Oberfläche sie sieht: Name und Sprache sind immer gesetzt. Geheimnisse gehen nicht
   * mit: Schlüssel des Handy-Zugangs, Token des Telegram-Bots und, seit R-71, auch die Schlüssel des Hilfsmodells
   * (die Oberfläche liest das Hilfsmodell ohnehin über `helferLage`).
   */
  kernSicht(): Omit<KernEinstellungen, 'mobil' | 'telegram' | 'helfer'> & { name: string; anzeigesprache: Sprache } {
    const { mobil: _m, telegram: _t, helfer: _h, ...rest } = this.einstellungen.get()
    return { ...rest, name: nutzer(), anzeigesprache: sprache() }
  }

  kernEinstellen(patch: { ohneRueckfragen?: boolean; name?: string; anzeigesprache?: string; heimatOrdner?: string }): ReturnType<Deck['kernSicht']> {
    if (typeof patch.ohneRueckfragen === 'boolean') this.einstellungen.get().ohneRueckfragen = patch.ohneRueckfragen
    if (typeof patch.heimatOrdner === 'string') this.einstellungen.get().heimatOrdner = patch.heimatOrdner.trim() || undefined
    if (typeof patch.name === 'string') { this.einstellungen.get().name = patch.name.trim() || undefined; setzeNutzer(patch.name) }
    this.einstellungen.save()
    if (patch.anzeigesprache) this.spracheSetzen(patch.anzeigesprache)
    return this.kernSicht()
  }

  /** Der Weg zur Aktualisierung (R-99, `aktualisierung.ts`); setzt der Kernprozess. */
  aktualisierungWeg: { befehl(rest: string[]): Promise<{ code: number; aus: string }> } | null = null

  /**
   * Kennung eines Rechners aus der Liste der Rechner (R-60: beim ersten Verbinden gemerkt, bei jedem geprüft), oder
   * nichts, wenn er nie verbunden war. Setzt der Kernprozess; ohne ihn bindet die Aktualisierung keine Kennung.
   */
  aktualisierungKennungVon: ((name: string) => string | undefined) | null = null

  /** Einstellung der Aktualisierung (R-99), wie sie gespeichert ist. */
  aktualisierungSicht(): AktualisierungEinstellung {
    return { ...(this.einstellungen.get().aktualisierung ?? {}) }
  }

  /**
   * Setzt die Aktualisierung: dieselbe Funktion für das Fenster und bestätigte Einstellungen aus Sessions (R-71). Quelle,
   * Rechner und Ordner sind heikel (`einstellungen.ts`): sie bringen Code zur Ausführung. Ungültiges fällt auf die Vorgabe.
   *
   * Hier wird die Quelle wirksam, darum bindet sie sich hier an die Kennung des Rechners: Jede Änderung an Quelle oder
   * Rechner (auch derselbe Name noch einmal, „Quelle bestätigen“) hält die Kennung fest, die die Liste der Rechner jetzt
   * für diesen Namen kennt; ein anderer Name gilt mit seiner eigenen Kennung, nie mit der alten. Kennt die Liste keine
   * (nie verbunden), bleibt die Quelle ungebunden und holt nichts. Eine Kennung im Patch zählt nicht.
   */
  aktualisierungEinstellen(patch: { quelle?: unknown; rechner?: unknown; ordner?: unknown; automatik?: unknown }): AktualisierungEinstellung {
    const a = (this.einstellungen.get().aktualisierung ??= {})
    if (patch.quelle !== undefined) a.quelle = patch.quelle === 'rechner' || patch.quelle === 'github' ? patch.quelle : undefined
    // Leer heißt „nicht gesetzt“; was nicht passt, wird nicht übernommen (der vorige Wert bleibt).
    const leer = (v: unknown) => v === null || (typeof v === 'string' && !v.trim())
    if (patch.rechner !== undefined) {
      if (leer(patch.rechner)) a.rechner = undefined
      else if (typeof patch.rechner === 'string' && NAME_MUSTER.test(patch.rechner.trim())) a.rechner = patch.rechner.trim()
    }
    if (patch.ordner !== undefined) {
      const o = typeof patch.ordner === 'string' ? patch.ordner.trim() : ''
      if (leer(patch.ordner)) a.ordner = undefined
      else if (o.length <= 1000 && (o.startsWith('/') || o.startsWith('~/')) && !/[\u0000-\u001f]/.test(o)) a.ordner = o
    }
    if (patch.automatik !== undefined) a.automatik = patch.automatik === true || undefined
    if (patch.quelle !== undefined || patch.rechner !== undefined) {
      const k = a.quelle === 'rechner' && a.rechner ? this.aktualisierungKennungVon?.(a.rechner) : undefined
      if (typeof k === 'string' && KENNUNG_MUSTER.test(k)) a.kennung = k
      else delete a.kennung
    }
    this.einstellungen.save()
    this.emit('einstellungen', ['aktualisierung'])
    return this.aktualisierungSicht()
  }

  /** Diktat, Vorlesen und Fernbedienung (VO). Die Hülle startet danach das Tastenprogramm neu (Ereignis `sprache-einstellung`). */
  spracheEinstellen(patch: SprachEinstellung): ReturnType<Deck['kernSicht']> {
    const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
    const tasten: Record<string, string> = {}
    for (const [k, v] of Object.entries(patch.tasten ?? {})) if (/^[a-z0-9_-]{1,24}$/i.test(k) && v in AKTIONEN) tasten[k.toLowerCase()] = v
    this.einstellungen.get().sprache = { modell: text(patch.modell), sprache: text(patch.sprache), kurzbefehle: patch.kurzbefehle === false ? false : undefined, selbstSenden: patch.selbstSenden === true || undefined, ausgabe: !!patch.ausgabe, sagen: patch.sagen === 'aus' || patch.sagen === 'alles' ? patch.sagen : undefined, stimme: text(patch.stimme), piper: text(patch.piper), lautstaerke: Number(patch.lautstaerke) > 0 && Number(patch.lautstaerke) !== 100 ? Math.min(150, Math.max(5, Math.round(Number(patch.lautstaerke)))) : undefined, bruecke: text(patch.bruecke), tasten: Object.keys(tasten).length ? tasten : undefined }
    this.einstellungen.save()
    this.emit('sprache-einstellung')
    return this.kernSicht()
  }

  oberflaeche(): of.Oberflaeche {
    return of.lesen()
  }

  /** Gestaltung, Thema, Terminal. Die Hülle meldet hell oder dunkel ans System (Ereignis `oberflaeche`). */
  oberflaecheEinstellen(patch: Partial<of.Oberflaeche>): of.Oberflaeche {
    const e = of.einstellen(patch)
    this.emit('oberflaeche', e)
    return e
  }

  /** Ordner, unter denen das Deck nach Projekten sucht (PS-05). */
  wurzelnSetzen(w: string[]): { wurzeln: string[]; projekte: Projekt[] } {
    this.projekte.setWurzeln(w)
    this.projekte.suchen()
    return { wurzeln: this.projekte.wurzeln(), projekte: this.projektListe() }
  }

  /**
   * Benennt diesen Rechner (R-60); leer gilt wieder der Name des Systems. Jede verbundene Oberfläche erfährt es
   * (Ereignis `rechner`), ob der Dialog ihn umbenennt oder eine Session mit `coop einstellung setze rechner.name …`.
   */
  rechnerBenennen(name: string): { kennung: string; name: string } {
    rechnerNameSchreiben(name)
    const r = rechner()
    this.emit('rechner', r)
    return r
  }

  /** Vom Kern gesetzt (`kernMethoden`): bringt den Zugang fürs Handy auf den Stand der Einstellungen. */
  mobilAnwenden: (() => Promise<void>) | null = null

  /** Zugang fürs Handy umstellen und anwenden: dieselbe Funktion für Dialog und Session. */
  async mobilStellen(patch: Parameters<Deck['mobilEinstellen']>[0]): Promise<void> {
    this.mobilEinstellen(patch)
    await this.mobilAnwenden?.()
  }

  /** Heikle Änderungen aus Sessions, die auf den Klick im Deck warten: Schlüssel ist Projekt und Frage. Nur im Speicher, nie in einer Datei des Projekts. */
  private einstellungOffen = new Map<string, einst.Ausstehend>()
  private einstellungLaeuft = new Set<string>()

  /** `coop einstellung …` (R-71). Die Logik steht im Verzeichnis; hier hängen Fragen und Hinweise daran. */
  private async einstellungBefehl(p: Projekt, s: Sitzung | undefined, von: string, rest: string[], flag: (n: string) => string | undefined): Promise<{ code: number; aus: string; warteAuf?: string }> {
    return einst.befehl(this, { p, s, von }, rest, { json: flag('json') !== undefined, warten: flag('warten') !== undefined }, {
      hinweis: (text) => {
        const h = pk.hinweisAnlegen(this.ablage(p), { von, text })
        this.emit('hinweis', p.id, h)
        this.emit('eingang')
      },
      frage: (a) => {
        const f = einst.frageText(a, s?.titel ?? von)
        const { frage, datei } = pk.frageAnlegen(this.ablage(p), { von, ...f, wartend: a.wartend, einstellung: true })
        this.einstellungOffen.set(`${p.id}:${frage.id}`, a)
        this.emit('frage', p.id, frage)
        this.emit('eingang')
        return { id: frage.id, datei }
      },
    })
  }

  /** Eine Einstellung hat sich geändert, ob aus dem Dialog, einer Session oder nach einer Bestätigung: die Oberfläche lädt neu. */
  einstellungGeaendert(schluessel: string[]): void {
    this.emit('einstellungen', schluessel)
  }

  startfehler(): string[] {
    return [this.projekte.fehler, this.sitzungen.fehler, this.heimat.fehler, this.wechsel.fehler].filter((x): x is string => !!x)
  }

  basis(): string {
    return `http://127.0.0.1:${this.port}`
  }

  /**
   * Das Projekt zu einer Kennung, wenn es hier bedient wird. Liegt seine Heimat auf einem anderen Rechner oder
   * widersprechen sich die Kerne (R-63), scheitert jeder Weg, der hierüber geht, mit einer Meldung: Öffnen, Sessions,
   * Artefakte, Fragen, Hinweise, Rückmeldungen, Dienste, Ablage. So schreibt dieser Kern nichts unter `.coop/`.
   * Ausnahmen für ein Werkzeug: `projektZumNutzen` (R-74), `projektZumArbeiten` und `projektZumAnsehen` (R-101).
   */
  projekt(pid: string): Projekt {
    const p = this.projekte.get(pid)
    if (!p) throw new Error(t('fehler.projektUnbekannt'))
    const sperre = this.heimatSperre(p)
    if (sperre) throw new Error(sperre)
    return p
  }

  /**
   * Das Projekt zum Benutzen (R-74): wie `projekt`, aber ein Werkzeug geht an jedem Rechner, auch wenn seine
   * Entwicklungs-Heimat anderswo ist. Für Öffnen und Dienste (ansehen, starten, anhalten, schalten), nie für Wege, die
   * in sein `.coop/` schreiben. Sessions gehen über `projektZumArbeiten`.
   */
  projektZumNutzen(pid: string): Projekt {
    const p = this.projekte.get(pid)
    if (!p) throw new Error(t('fehler.projektUnbekannt'))
    const sperre = this.nutzSperre(p)
    if (sperre) throw new Error(sperre)
    return p
  }

  /**
   * Das Projekt für Sessions (R-101): wie `projekt`, aber im Werkzeugordner eines Werkzeugs, dessen Entwicklungs-Heimat
   * anderswo ist, startet hier eine Nutz-Session. Was sie über das Deck festhält (Hinweise, Fragen, Anfragen, Bilder,
   * Ablage), liegt dann unter `ablage(p)` im Zustand des Decks, nicht im `.coop/` des Werkzeugs.
   */
  projektZumArbeiten(pid: string): Projekt {
    const p = this.projekte.get(pid)
    if (!p) throw new Error(t('fehler.projektUnbekannt'))
    const sperre = this.sitzungSperre(p)
    if (sperre) throw new Error(sperre)
    return p
  }

  /** Zum Ansehen (R-101): wie `projektFrei`, dazu ein Werkzeug zum Benutzen; nur für lesende Wege. */
  projektZumAnsehen(pid: string): Projekt | null {
    const p = this.projekte.get(pid)
    return p && !this.sitzungSperre(p) ? p : null
  }

  /** Für Wege ohne Ausnahme (Server, Handy): das Projekt, wenn es hier bedient wird, sonst nichts. */
  projektFrei(pid: string): Projekt | null {
    const p = this.projekte.get(pid)
    return p && !this.heimatSperre(p) ? p : null
  }

  // --- Heimat (R-63) ---------------------------------------------------------

  private ich(): string {
    return rechner().kennung
  }

  private rechnerName(kennung: string | undefined): string {
    if (!kennung) return ''
    if (kennung === this.ich()) return rechner().name
    return this.heimatWeg?.name(kennung) ?? this.wechsel.rechnerName(kennung) ?? kennung.slice(0, 8)
  }

  /** Was die Oberfläche über die Heimat eines Projekts hier weiß. */
  heimatSicht(p: Pick<Projekt, 'kennung'> & { name?: string }): hr.HeimatSicht {
    const e = this.heimat.eintrag(p.kennung)
    const wechsel = this.wechsel.sperre(p.kennung, p.name ?? '')
    const l = hr.lageAus(e, this.ich())
    const w = e?.wirksam
    const v = e?.erwartet
    return {
      lage: l.lage, festgelegt: !!w,
      ...(w ? { heimat: w.heimat, heimatName: this.rechnerName(w.heimat), gegenstelle: w.gegenstelle, gegenstelleName: this.rechnerName(w.gegenstelle), seit: w.seit } : {}),
      ...(v ? { wartet: { heimat: v.heimat, heimatName: this.rechnerName(v.heimat), gegenstelleName: this.rechnerName(v.gegenstelle), seit: v.seit } } : {}),
      ...(wechsel ? { wechsel } : {}),
    }
  }

  /**
   * Warum dieses Projekt hier nicht bedient wird; `null`, wenn es hier beheimatet ist oder keine Heimat festgelegt hat.
   * Bei einem Werkzeug (R-74) ist es seine Entwicklungs-Heimat: gesperrt ist dann alles, was das Werkzeug ändert und in
   * sein `.coop/` schreibt, nicht das Benutzen (`nutzSperre`) und seit R-101 auch nicht die Session im Werkzeugordner
   * (`sitzungSperre`).
   */
  heimatSperre(p: Pick<Projekt, 'kennung' | 'name'> & { art?: Projekt['art'] }): string | null {
    // Im Wechsel (R-72): Quelle, alter Stand am Ziel und verwaiste Kopie sind gesperrt.
    const w = this.wechsel.sperre(p.kennung, p.name)
    if (w) return w
    const e = this.heimat.eintrag(p.kennung)
    const l = hr.lageAus(e, this.ich())
    if (l.lage === 'anderswo') return t(p.art === 'werkzeug' ? 'heimat.entwicklungAnderswo' : 'heimat.anderswo', { projekt: p.name, name: this.rechnerName(l.heimat) })
    if (l.lage === 'widerspruch') return t('heimat.widerspruch', { projekt: p.name, name: this.rechnerName(e?.widerspruch?.gegenstelle) })
    return null
  }

  /** Warum dieses Projekt hier nicht benutzt werden kann (R-74): ein Werkzeug geht überall, sonst wie `heimatSperre`. */
  nutzSperre(p: Pick<Projekt, 'kennung' | 'name'> & { art?: Projekt['art'] }): string | null {
    return p.art === 'werkzeug' ? null : this.heimatSperre(p)
  }

  /**
   * Warum hier keine Session in diesem Projekt startet (R-101): wie `heimatSperre`, außer bei einem Werkzeug, dessen
   * Entwicklungs-Heimat ein anderer Rechner ist. Im Werkzeugordner läuft dann eine Nutz-Session. Im Wechsel (R-72) und
   * im Widerspruch (R-63) bleibt auch das Werkzeug gesperrt, wie jedes Projekt.
   */
  sitzungSperre(p: Pick<Projekt, 'kennung' | 'name'> & { art?: Projekt['art'] }): string | null {
    const sperre = this.heimatSperre(p)
    if (!sperre || p.art !== 'werkzeug' || this.wechsel.sperre(p.kennung, p.name)) return sperre
    return hr.lageAus(this.heimat.eintrag(p.kennung), this.ich()).lage === 'anderswo' ? null : sperre
  }

  /** Ein Werkzeug, das hier benutzt, aber an einem anderen Rechner entwickelt wird (R-74, R-101). */
  nurNutzen(p: Pick<Projekt, 'kennung' | 'name'> & { art?: Projekt['art'] }): boolean {
    return p.art === 'werkzeug' && !!this.heimatSperre(p) && !this.sitzungSperre(p)
  }

  /**
   * Wurzel, unter deren `.coop/` Hinweise, Fragen, Anfragen, Bilder und Ablage eines Projekts liegen: der Projektordner,
   * bei einem Werkzeug zum Benutzen (R-101) ein Ordner im Zustand des Decks. So bleibt sein `.coop/` unberührt, und
   * beim nächsten Abgleich kommt nichts davon zurück.
   */
  ablage(p: Projekt): string {
    return this.nurNutzen(p) ? path.join(HOME, 'nutzen', p.id) : p.pfad
  }

  /** Name der Entwicklungs-Heimat eines Werkzeugs zum Benutzen, für Briefing und Meldungen. */
  private entwicklungsHeimat(p: Projekt): string {
    return this.rechnerName(hr.lageAus(this.heimat.eintrag(p.kennung), this.ich()).heimat)
  }

  /** Projekte für die Oberfläche und andere Rechner: mit der Lage ihrer Heimat. */
  projektListe(): (Projekt & { heimat: hr.HeimatSicht })[] {
    return this.projekte.liste().map((p) => ({ ...p, heimat: this.heimatSicht(p) }))
  }

  /** Das Projekt hier mit dieser Kennung aus `.coop/project.json`. */
  projektMitKennung(kennung: string): Projekt | undefined {
    return this.projekte.liste().find((p) => p.kennung === kennung)
  }

  /** Laufen hier Sessions des Projekts mit dieser Kennung? Dann zieht seine Heimat nicht weg. */
  laufendMitKennung(kennung: string): boolean {
    const p = this.projektMitKennung(kennung)
    return !!p && this.sitzungen.liste(p.id).some((s) => s.zustand !== 'beendet')
  }

  /**
   * Abgleich eines anderen Kerns (Seite der Gegenstelle, Methode `heimatAbgleich`). Was er vorschlägt, wartet auf den
   * Menschen hier, außer der hat dieselbe Heimat schon festgelegt oder bestätigt.
   */
  heimatAnnehmen(absender: { kennung: string; name?: string }, meldungen: hr.Meldung[]): hr.Antwort[] {
    const ich = this.ich()
    if (!/^[a-f0-9]{16,64}$/.test(absender.kennung) || absender.kennung === ich) throw new Error(t('heimat.absender'))
    const r = hr.annehmen(this.heimat.eintraege(), Array.isArray(meldungen) ? meldungen.slice(0, 500) : [], {
      ich, absender: absender.kennung, jetzt: new Date().toISOString(),
      liegtHier: (k) => !!this.projektMitKennung(k), laufendHier: (k) => this.laufendMitKennung(k), abgelehnt: (nr) => this.heimat.istAbgelehnt(nr),
      imWechsel: ((im) => (k: string) => im.has(k))(this.wechsel.imWechsel(absender.kennung)),
    })
    const geaendert = this.heimat.setzen(r.eintraege)
    // Der Name, den der Absender sich gibt: ist er hier nicht eingetragen, steht er (gekürzt, als seine Angabe) in der Frage.
    const vonName = typeof absender.name === 'string' ? kurz(absender.name.replace(/[^\p{L}\p{N} ._-]+/gu, ''), 40).trim() || undefined : undefined
    const neu = this.heimatFragen(absender.kennung, r.anfragen, vonName)
    if (geaendert || neu) this.heimatGeaendert()
    return r.antworten
  }

  /** Vorschläge eines anderen Rechners als Fragen an den Menschen hier; dieselbe noch einmal ergibt keine neue. */
  private heimatFragen(von: string, anfragen: hr.Anfrage[], vonName?: string): boolean {
    let neu = false
    for (const a of anfragen.slice(0, 50)) {
      if (this.heimat.istAbgelehnt(a.festlegung.nr)) continue
      if ([...this.heimat.fragen.values()].some((f) => f.art === 'fern' && f.anfrage?.festlegung.nr === a.festlegung.nr)) continue
      const name = this.projektMitKennung(a.projekt)?.name ?? kurz(String(a.name ?? a.projekt).replace(/[\u0000-\u001f]+/g, ' '), 60)
      this.heimat.frageNeu({ art: 'fern', projekt: a.projekt, name, heimat: a.festlegung.heimat, gegenstelle: von, anfrage: a, ...(vonName ? { vonName } : {}) })
      neu = true
    }
    return neu
  }

  /** Antworten der Gegenstelle auf den eigenen Abgleich (Seite des Absenders). */
  heimatVerarbeiten(gegenstelle: string, antworten: hr.Antwort[], angefragt: ReadonlySet<string>): void {
    const r = hr.verarbeiten(this.heimat.eintraege(), antworten, gegenstelle, this.ich(), new Date().toISOString(), angefragt, this.wechsel.imWechsel(gegenstelle))
    const geaendert = this.heimat.setzen(r.eintraege)
    if (this.heimatFragen(gegenstelle, r.anfragen) || geaendert) this.heimatGeaendert()
  }

  /** Eine Zuordnung hat sich geändert: Leiste und Eingang lesen neu. */
  heimatGeaendert(): void {
    this.emit('heimat')
    this.emit('eingang')
  }

  /**
   * Der Mensch beantwortet eine Frage zur Heimat. Nur im Fenster dieses Decks (`woher: 'deck'`): weder ein anderer
   * Rechner noch das Handy noch eine Session bestätigt eine Heimat (R-63, wie heikle Einstellungen in R-71).
   */
  async heimatAntworten(fid: string, ja: boolean, woher: 'deck' | 'handy' | 'fern'): Promise<string> {
    if (woher !== 'deck') throw new Error(t('heimat.nurAmDeck'))
    // Fragen zum Wechsel (R-72) stehen im selben Eingang; beantwortet werden sie dort, wo die anderen Rechner erreichbar sind.
    if (String(fid).startsWith('wechsel')) {
      if (!this.wechselWeg) throw new Error(t('heimat.ohneRechner'))
      return this.wechselWeg.antworten(String(fid), ja)
    }
    const f = this.heimat.fragen.get(String(fid))
    if (!f) return t('heimat.frageWeg')
    this.heimat.fragen.delete(f.id)
    let ergebnis: string
    let gescheitert = false
    try {
      if (!ja) {
        if (f.anfrage) this.heimat.ablehnen(f.anfrage.festlegung.nr)
        ergebnis = t('heimat.abgelehnt', { projekt: f.name })
        if (f.art === 'fern') this.heimatWeg?.abgleichen(f.gegenstelle)
      } else if (f.art === 'fern' && f.anfrage) {
        const a = f.anfrage.festlegung
        const p = this.projektMitKennung(f.projekt)
        if (a.heimat === this.ich() && !p) throw new Error(t('heimat.liegtNichtHier', { projekt: f.name }))
        if (a.heimat !== this.ich() && this.laufendMitKennung(f.projekt)) throw new Error(t('heimat.sitzungenLaufen', { projekt: f.name }))
        // Bestätigt heißt erwartet, mit der Nummer des Vorschlags: wirksam wird es, sobald beide Kerne sich abgleichen.
        this.heimat.erwarten(f.projekt, { heimat: a.heimat, gegenstelle: a.gegenstelle, von: a.von, nr: a.nr }, p?.name ?? f.name)
        this.heimatWeg?.abgleichen(f.gegenstelle)
        ergebnis = t('heimat.bestaetigt', { projekt: f.name, name: this.rechnerName(a.heimat) })
      } else if (f.befehl) {
        if (!this.heimatWeg) throw new Error(t('heimat.ohneRechner'))
        ergebnis = await this.heimatWeg.festlegen({ pid: f.befehl.pid, ziel: f.befehl.ziel, mit: f.befehl.mit })
      } else ergebnis = t('heimat.frageWeg')
    } catch (e) {
      gescheitert = true
      // Die Meldung kann Text von dort enthalten: sie steht im Fenster, nie in einer Session (V10).
      ergebnis = (e as Error).message
    }
    // Wer den Auftrag gab, erfährt das Ergebnis: eine Session hier bekommt eine Zeile, die das Deck aus dem Stand hier
    // zusammensetzt, mit dem Projektnamen hier und den hier eingetragenen Rechnernamen; nichts von dort wörtlich.
    const s = f.befehl?.sitzung ? this.sitzungen.get(f.befehl.sitzung) : undefined
    if (s && s.zustand !== 'beendet') {
      try { this.sitzungen.zustellen(s.id, this.heimatZeile(f, ja, gescheitert), `hm:${f.id}`) } catch { /* Session inzwischen beendet */ }
    }
    this.heimatGeaendert()
    return ergebnis
  }

  /** Ergebnis einer Frage aus `coop projekt heimat` für die Session: nur feste Texte mit Werten von hier. */
  private heimatZeile(f: HeimatFrage, ja: boolean, gescheitert: boolean): string {
    const p = f.befehl ? this.projekte.get(f.befehl.pid) : null
    const projekt = p?.name ?? f.name
    if (!ja) return t('heimat.abgelehnt', { projekt })
    if (gescheitert) return t('heimat.sitzungFehler', { projekt })
    const x = p?.kennung ? this.heimat.eintrag(p.kennung) : undefined
    if (x?.erwartet) return t('heimat.wartetDort', { projekt, name: this.rechnerName(x.erwartet.heimat), dort: this.rechnerName(x.erwartet.gegenstelle) })
    if (x?.wirksam && !x.widerspruch) return t('heimat.text.' + (x.wirksam.heimat === this.ich() ? 'hier' : 'dort') as 'heimat.text.hier', { projekt, name: this.rechnerName(x.wirksam.heimat), mit: this.rechnerName(x.wirksam.gegenstelle), seit: x.wirksam.seit.slice(0, 16).replace('T', ' ') })
    return t('heimat.sitzungFehler', { projekt })
  }

  /** Die Lage in Worten, für `coop projekt heimat` ohne Ziel. */
  heimatText(p: Projekt): string {
    const h = this.heimatSicht(p)
    const zeilen: string[] = []
    if (h.lage === 'widerspruch') zeilen.push(this.heimatSperre(p) ?? '')
    else if (h.festgelegt) zeilen.push(t(h.lage === 'hier' ? 'heimat.text.hier' : 'heimat.text.dort', { projekt: p.name, name: h.heimatName ?? '', mit: h.gegenstelleName ?? '', seit: (h.seit ?? '').slice(0, 16).replace('T', ' ') }))
    else zeilen.push(t('heimat.text.frei', { projekt: p.name, name: rechner().name }))
    if (h.wartet) zeilen.push(t('heimat.text.wartet', { name: h.wartet.heimatName, mit: h.wartet.gegenstelleName }))
    if (!p.kennung) zeilen.push(t('heimat.text.ohneKennung'))
    return zeilen.join('\n')
  }

  // --- Projekt öffnen, Dateien beobachten --------------------------------

  oeffnen(pid: string): Projekt {
    const p = this.projektZumNutzen(pid)
    this.projekte.aendern(pid, { zuletzt: Date.now() })
    // Ein Werkzeug, dessen Entwicklungs-Heimat anderswo ist (R-74), öffnet hier, ohne in sein .coop/ zu schreiben.
    if (!this.heimatSperre(p)) this.projekte.kennungFestschreiben(p)
    // Neue Arbeiten unter einem Werkzeug erscheinen spätestens beim Öffnen.
    if (p.art === 'werkzeug') this.projekte.arbeitenSuchen()
    this.beobachten(p)
    void this.inhaltAuffrischen(p, INHALT_ALTER)
    return p
  }

  // --- Inhaltsverzeichnisse (PS-20) --------------------------------------

  private inhaltLaeuft = new Map<string, Promise<inhalt.Lauf | null>>()
  private inhaltNachZug = new Map<string, NodeJS.Timeout>()

  /** Hauptordner und die weiteren Ordner, die Sessions bekommen. */
  inhaltsOrdner(p: Projekt): string[] {
    return [p.pfad, ...(p.ordnerOffen ? [] : p.ordner.filter((o) => o.da).map((o) => o.pfad))]
  }

  /** Erzeugt die Verzeichnisse, die älter sind als `alter` ms. Je Ordner läuft höchstens ein Lauf. */
  async inhaltAuffrischen(p: Projekt, alter = 0): Promise<inhalt.Lauf[]> {
    const laeufe = await Promise.all(this.inhaltsOrdner(p).map((o) => {
      if (alter && Date.now() - inhalt.verzeichnisStand(o) < alter) return null
      const laufend = this.inhaltLaeuft.get(o)
      if (laufend) return laufend
      const l = inhalt.erzeugen(o).catch(() => null).finally(() => this.inhaltLaeuft.delete(o))
      this.inhaltLaeuft.set(o, l)
      return l
    }))
    const fertig = laeufe.filter((l): l is inhalt.Lauf => !!l)
    // Das Hilfsmodell läuft danach im Hintergrund; niemand wartet darauf.
    if (fertig.length && this.einstellungen.get().helfer?.an) void this.helferLauf(fertig.map((l) => l.ordner))
    return fertig
  }

  private helferLaeuft = new Set<string>()
  /** Was der letzte Lauf des Hilfsmodells ergab, für die Einstellungen. */
  private helferZuletzt: { zeit: string; art?: 'lokal' | 'gateway'; modell?: string; saetze: number; ms: number } | null = null

  /** Sätze des Hilfsmodells für die Ordner (PS-21): lokal zuerst, sonst das Gateway, sonst nichts. */
  private async helferLauf(ordner: string[]): Promise<void> {
    const e = this.einstellungen.get().helfer
    const frei = ordner.filter((o) => !this.helferLaeuft.has(o))
    if (!frei.length) return
    frei.forEach((o) => this.helferLaeuft.add(o))
    const start = Date.now()
    try {
      const wahl = await helfer.waehlen(e)
      if (!wahl) { this.helferZuletzt = { zeit: new Date().toISOString(), saetze: 0, ms: Date.now() - start }; return }
      let saetze = 0
      for (const o of frei) {
        const n = await inhalt.ergaenzen(o, (x) => helfer.satz(wahl.q, x), wahl.q.modell, e?.jeLauf ?? helfer.JE_LAUF)
        if (n) { saetze += n; await inhalt.erzeugen(o) }
      }
      this.helferZuletzt = { zeit: new Date().toISOString(), art: wahl.art, modell: wahl.q.modell, saetze, ms: Date.now() - start }
    } finally {
      frei.forEach((o) => this.helferLaeuft.delete(o))
    }
  }

  /** Einstellung des Hilfsmodells. Ein leerer Schlüssel lässt den bisherigen stehen; `schluesselLoeschen` entfernt ihn. */
  helferEinstellen(patch: { an?: boolean; jeLauf?: number; lokal?: Partial<helfer.Quelle> & { schluesselLoeschen?: boolean }; gateway?: Partial<helfer.Quelle> & { schluesselLoeschen?: boolean } }): void {
    const h = (this.einstellungen.get().helfer ??= {})
    if (typeof patch.an === 'boolean') h.an = patch.an
    if (typeof patch.jeLauf === 'number' && patch.jeLauf >= 0) h.jeLauf = Math.min(500, Math.round(patch.jeLauf))
    for (const art of ['lokal', 'gateway'] as const) {
      const p = patch[art]
      if (!p) continue
      const q: helfer.Quelle = { url: '', modell: '', ...(h[art] ?? {}) }
      if (typeof p.url === 'string') q.url = p.url.trim()
      if (typeof p.modell === 'string') q.modell = p.modell.trim()
      if (p.schluesselLoeschen) delete q.schluessel
      else if (p.schluessel?.trim()) q.schluessel = p.schluessel.trim()
      h[art] = q
    }
    this.einstellungen.save()
    this.geheimHalten()
  }

  /** Was die Oberfläche sieht: Adressen und Modelle, ob ein Schlüssel da ist, nie den Schlüssel. */
  helferLage(): { an: boolean; jeLauf: number; lokal: { url: string; modell: string; schluesselDa: boolean }; gateway: { url: string; modell: string; schluesselDa: boolean }; zuletzt: Deck['helferZuletzt'] } {
    const h = this.einstellungen.get().helfer ?? {}
    const sicht = (q?: helfer.Quelle) => ({ url: q?.url ?? '', modell: q?.modell ?? '', schluesselDa: !!q?.schluessel })
    return { an: !!h.an, jeLauf: h.jeLauf ?? helfer.JE_LAUF, lokal: sicht(h.lokal), gateway: sicht(h.gateway), zuletzt: this.helferZuletzt }
  }

  /** Antwortet eine der Quellen, und was sagt sie zu einer Probe? */
  async helferProbe(): Promise<{ art?: 'lokal' | 'gateway'; modell?: string; satz?: string; ms: number }> {
    const start = Date.now()
    const wahl = await helfer.waehlen({ ...(this.einstellungen.get().helfer ?? {}), an: true })
    if (!wahl) return { ms: Date.now() - start }
    const satz = await helfer.satz(wahl.q, { rel: 'README.md', art: 'datei', inhalt: '# Wetterstation\n\nMisst Temperatur und Luftdruck im Garten und schickt die Werte alle zehn Minuten an den Server.' }, 60000)
    return { art: wahl.art, modell: wahl.q.modell, satz: satz ?? undefined, ms: Date.now() - start }
  }

  /** Nach einem Zug einer Session: das Verzeichnis nachführen, gesammelt und mit Abstand. */
  private inhaltNachZugPlanen(p: Projekt): void {
    clearTimeout(this.inhaltNachZug.get(p.id))
    this.inhaltNachZug.set(p.id, setTimeout(() => { this.inhaltNachZug.delete(p.id); void this.inhaltAuffrischen(p) }, 20000).unref())
  }

  /** Name, Angaben und weitere Ordner des Projekts (PS-16, PS-17, PS-19). */
  projektSpeichern(pid: string, o: { name?: string; meta?: Partial<ProjektMeta>; ordner?: WeitererOrdner[] }): Projekt {
    const id = this.projekt(pid).id
    if (o.name !== undefined) this.projekte.umbenennen(id, o.name)
    if (o.meta) this.projekte.metaSetzen(id, o.meta)
    if (o.ordner) this.projekte.ordnerSetzen(id, o.ordner)
    return this.projekt(id)
  }

  /**
   * Nimmt ein Projekt aus der Liste (R-82); keine Datei wird angefasst (`Projekte.vergessen`). Laufen Sessions oder
   * Dienste, die dieses Deck für das Projekt gestartet hat, bleibt es: sie hingen sonst an einem Projekt, das die Leiste
   * nicht mehr zeigt, und ließen sich dort weder finden noch beenden.
   */
  projektVergessen(pid: string): void {
    const p = this.projekte.get(pid)
    if (!p) throw new Error(t('fehler.projektUnbekannt'))
    // Ein Werkzeug nimmt seine Arbeiten mit (R-74): für sie gilt dasselbe.
    const mit = [p.id, ...(p.art === 'werkzeug' ? this.projekte.arbeitenVon(p.id) : [])]
    const n = mit.reduce((x, id) => x + this.sitzungen.liste(id).filter((s) => s.zustand !== 'beendet').length, 0)
    if (n) throw new Error(t(n === 1 ? 'projekt.vergessenSitzung' : 'projekt.vergessenSitzungen', { projekt: p.name, n }))
    const dienste = [...this.dienstProzesse.keys()].filter((k) => mit.some((id) => k.startsWith(`${id}:`))).map((k) => k.slice(k.indexOf(':') + 1))
    if (dienste.length) throw new Error(t('projekt.vergessenDienste', { projekt: p.name, liste: dienste.join(', ') }))
    for (const id of mit) {
      this.waechter.get(id)?.forEach((w) => w.close())
      this.waechter.delete(id)
      clearTimeout(this.inhaltNachZug.get(id))
      this.inhaltNachZug.delete(id)
    }
    this.projekte.vergessen(p.id)
    this.emit('projekte')
  }

  /** Zeigt den Ordner des Projekts im Dateimanager (R-82). Nur dieser Rechner: der Ordner liegt hier. */
  async projektZeigen(pid: string): Promise<void> {
    const p = this.projekte.get(pid)
    if (!p) throw new Error(t('fehler.projektUnbekannt'))
    if (!this.ordnerZeiger) throw new Error(t('kern.ordnerOhneFenster'))
    await this.ordnerZeiger(p.pfad)
  }

  private beobachten(p: Projekt): void {
    this.waechter.get(p.id)?.forEach((w) => w.close())
    const ws: fs.FSWatcher[] = []
    // Alle Pfade aus dem Fenster von 150 ms melden, nicht nur den letzten: sonst lädt von drei kurz
    // nacheinander überschriebenen Artefakten nur das letzte neu (U-56).
    const melden = (was: string) => {
      const alt = this.entprellt.get(p.id)
      if (alt) clearTimeout(alt)
      let pfade = this.gesammelt.get(p.id)
      if (!pfade) this.gesammelt.set(p.id, (pfade = new Set()))
      pfade.add(was)
      this.entprellt.set(p.id, setTimeout(() => {
        this.gesammelt.delete(p.id)
        for (const f of pfade!) this.emit('dateien', p.id, f)
        this.emit('eingang')
      }, 150))
    }
    const dir = coopDir(p)
    if (fs.existsSync(dir)) {
      try { ws.push(fs.watch(dir, { recursive: true }, (_e, f) => melden(String(f ?? '')))) } catch { /* ohne Wächter weiter */ }
    } else {
      // `.coop/` entsteht erst beim ersten Artefakt (PS-08): auf sein Erscheinen warten.
      try {
        const w = fs.watch(p.pfad, (_e, f) => { if (String(f) === '.coop') { this.beobachten(p); melden('.coop') } })
        ws.push(w)
      } catch { /* ohne Wächter weiter */ }
    }
    for (const a of this.projekte.artefakte(p)) {
      if (!a.quelle || a.quelle.startsWith('.coop/')) continue
      const f = innerhalb(p.pfad, a.quelle)
      if (!f || !fs.existsSync(f)) continue
      try { ws.push(fs.watch(f, () => melden(a.quelle!))) } catch { /* ohne Wächter weiter */ }
    }
    this.waechter.set(p.id, ws)
  }

  // --- Neues Projekt aus Vorlage (PS-09, AF-12) --------------------------

  /**
   * Legt ein Verzeichnis mit Projektblatt und den Artefakten der Vorlage an. Ein vorhandenes
   * Verzeichnis wird nie angefasst. Eine Anweisungsdatei (`CLAUDE.md`, `AGENTS.md`) entsteht
   * nicht (V4): den Zusammenhang bekommt jede Session über das Briefing.
   */
  projektAusVorlage(o: { ordner: string; name: string; vorlage: string; git?: boolean }): { projekt: Projekt; hinweise: string[] } {
    const name = o.name.trim()
    if (!name || /[\/\\:\0]/.test(name) || name.startsWith('.')) throw new Error(t('vorlage.nameUngueltig'))
    const v = this.projekte.vorlagen().find((x) => x.id === o.vorlage)
    if (!v) throw new Error(t('vorlage.fehlt', { vorlage: o.vorlage }))
    const ordner = path.resolve(o.ordner.trim().replace(/^~(?=\/|$)/, process.env.HOME ?? '~'))
    if (!o.ordner.trim() || !fs.existsSync(ordner) || !fs.statSync(ordner).isDirectory()) throw new Error(t('vorlage.ordnerFehlt', { ordner: o.ordner }))
    const ziel = path.join(ordner, name)
    if (fs.existsSync(ziel)) throw new Error(t('vorlage.zielVorhanden', { ziel }))
    fs.mkdirSync(ziel)
    const p = this.projekte.hinzufuegen(ziel)
    if (!p) throw new Error(t('vorlage.nichtAngelegt'))
    const heute = new Date().toISOString().slice(0, 10)
    const fuelle = (t: string) => t.replace(/\{\{(name|titel)\}\}/g, name)
    const blatt = sprachDatei(path.join(TYPEN, 'projektblatt', 'vorlage.md'))
    const blattText = fs.existsSync(blatt) ? fs.readFileSync(blatt, 'utf-8') : '# {{titel}}\n'
    writeFileAtomic(path.join(ziel, 'PROJEKT.md'), fuelle(blattText).replace(/^- (?:JJJJ-MM-TT|YYYY-MM-DD): (?:angelegt|created)$/m, `- ${heute}: ${t('vorlage.verlauf', { vorlage: v.name })}`))
    for (const a of v.artefakte) {
      if (!this.projekte.typen().some((t) => t.id === a.typ)) continue
      const quelle = a.quelle ? innerhalb(ziel, a.quelle) : null
      if (quelle && a.text && !fs.existsSync(quelle)) writeFileAtomic(quelle, fuelle(a.text))
      const neu = this.projekte.neuesArtefakt(p, { typ: a.typ, titel: a.titel, quelle: a.quelle })
      const datei = a.daten ? this.projekte.datenPfad(p, neu) : null
      if (datei && neu.daten) writeJson(datei, { ...readJson<Record<string, unknown>>(datei, {}), ...a.daten, titel: a.titel })
    }
    const hinweise: string[] = []
    if (o.git ?? v.git) {
      try {
        execFileSync('git', ['init', '-q'], { cwd: ziel, env: { ...process.env, PATH: enhancedPath() }, stdio: 'ignore', timeout: 10000 })
        writeFileAtomic(path.join(ziel, '.gitignore'), t('vorlage.gitignore') + '\n.coop/ablage/\n.coop/ansichten/\n.coop/hinweise/\n.coop/fragen/\n')
      } catch { hinweise.push(t('vorlage.gitFehlt')) }
    }
    return { projekt: this.projekte.get(p.id)!, hinweise }
  }

  // --- Artefakte ---------------------------------------------------------

  /** Adresse für fremden Inhalt aus dem Projekt: abgeschottet, ohne Zugang zur Schnittstelle. */
  fremdUrl(p: Projekt, rest: string): string {
    // Wie `leseKennung` im Server: aus dem Schlüssel der Seiten (R-53).
    const kennung = crypto.createHmac('sha256', this.seitenToken).update(`lesen:${p.id}`).digest('hex').slice(0, 32)
    return `${this.basis()}/u/${kennung}/p/${p.id}/${rest}`
  }

  artefaktUrl(p: Projekt, a: Artefakt): string {
    if (a.typ === 'web') return a.url || 'about:blank'
    if (a.typ === 'frei') return this.fremdUrl(p, `a/${a.id}/`)
    return `${this.basis()}/p/${p.id}/a/${a.id}/`
  }

  dateiUrl(p: Projekt, rel: string): string {
    const r = rel.split('/').map(encodeURIComponent).join('/')
    return /\.(md|markdown)$/i.test(rel) ? `${this.basis()}/p/${p.id}/md/${r}` : this.fremdUrl(p, `f/${r}`)
  }

  /**
   * Was eine Artefaktseite auslösen darf. Die Seite nennt Art und Kennungen; Titel und
   * Text holt der Kern aus den Daten und kürzt sie auf eine Zeile.
   */
  aktionAusSeite(p: Projekt, b: { art: string; artefakt: string; punkt?: string; sitzung?: string }): { art: string; artefakt?: string; punkt?: string; titel?: string; text?: string } | null {
    const a = this.projekte.artefakt(p, b.artefakt)
    if (!a) return null
    const pfad = this.projekte.datenPfad(p, a)
    const daten = pfad ? readJson<Record<string, any>>(pfad, {}) : {}
    const titel = kurz(String(daten.titel || a.titel), 60).replace(/[„“”"`]/g, '')
    if (b.art === 'sitzung-starten' && a.typ === 'roadmap') {
      const punkt = rm.punkt(rm.normalisieren(daten), b.punkt ?? '')
      return punkt ? { art: 'sitzung-starten', artefakt: a.id, punkt: punkt.id, titel: kurz(punkt.titel, 60) } : null
    }
    // Review und Übergabe starten eine Session mit einem Auftrag, den der Kern formuliert (RM-07).
    if (b.art === 'sitzung-starten' && a.typ === 'review') {
      const befund = wt.reviewNormalisieren(daten).befunde.find((x) => x.id === b.punkt)
      if (!befund || !rm.kennungOk(befund.id)) return null
      return { art: 'sitzung-neu', titel: `${befund.id} ${kurz(befund.titel, 28)}`.replace(/[„“”"`]/g, ''), text: t('auftrag.befund', { id: befund.id, titel, pfad }) }
    }
    if (b.art === 'sitzung-starten' && a.typ === 'uebergabe') {
      const e = wt.uebergabenNormalisieren(daten).eintraege.find((x) => x.id === b.punkt)
      if (!e || !rm.kennungOk(e.id)) return null
      return { art: 'sitzung-neu', titel: t('auftrag.uebergabeTitel', { id: e.id }), text: t('auftrag.uebergabe', { id: e.id, pfad }) }
    }
    // Eine Übergabe an eine offene Session dieses Projekts (V16, R-86): die Seite nennt Eintrag und Session, den Auftrag
    // bildet der Kern wie beim Starten. Er geht in die Warteschlange und wartet dort auf eine offene Freigabefrage.
    if (b.art === 'sitzung-geben' && a.typ === 'uebergabe') {
      const e = wt.uebergabenNormalisieren(daten).eintraege.find((x) => x.id === b.punkt)
      if (!e || !rm.kennungOk(e.id) || e.erledigt) return null
      const s = this.offeneSitzungen(p).find((x) => x.id === b.sitzung)
      if (!s) return null
      this.sitzungen.zustellen(s.id, t('auftrag.uebergabe', { id: e.id, pfad }), `ue:${a.id}:${e.id}`)
      return { art: 'gemeldet' }
    }
    if (b.art === 'design-loesen' && a.typ === 'designsystem') {
      return this.designLoesen(p.id, a.id) ? { art: 'design-geloest', artefakt: a.id } : null
    }
    if (b.art === 'aenderungen-senden' && a.typ === 'roadmap') {
      const m = this.aenderungenMelden(p.id, a.id)
      return m.sonst ? { art: 'auftrag', text: m.sonst } : { art: 'gemeldet' }
    }
    if (b.art === 'aenderungen-verwerfen' && a.typ === 'roadmap') {
      this.aenderungenVerwerfen(p.id, a.id)
      return { art: 'verworfen' }
    }
    if (b.art === 'antworten' && a.typ === 'fragebogen') {
      const fragen = Array.isArray(daten.fragen) ? daten.fragen : []
      const n = fragen.filter((f: any) => String(f?.antwort ?? '').trim()).length
      return { art: 'auftrag', text: t('auftrag.fragebogen', { name: nutzer(), titel, n, von: fragen.length, pfad }) }
    }
    if (b.art === 'wahl' && a.typ === 'variantenwahl') {
      const varianten = Array.isArray(daten.varianten) ? daten.varianten : []
      const v = varianten.find((x: any) => x?.id === daten.wahl)
      // Nur Regler, nichts zu wählen: gesendet werden die eingestellten Werte.
      const regler = Array.isArray(daten.regler) && daten.regler.length > 0
      if (!v && regler && varianten.length <= 1) return { art: 'auftrag', text: t('auftrag.regler', { name: nutzer(), titel, pfad }) }
      if (!v) return null
      return { art: 'auftrag', text: t(regler ? 'auftrag.wahlRegler' : 'auftrag.wahl', { name: nutzer(), titel, variante: kurz(String(v.id), 12), pfad }) }
    }
    return null
  }

  /**
   * Sessions dieses Projekts, denen das Deck einen Auftrag geben darf: laufende CLI-Sessions, kein bloßes Terminal.
   * Einer Web-Session tippt es nichts; sie bekommt den Auftrag über den Connector (R-100).
   */
  offeneSitzungen(p: Projekt): Sitzung[] {
    return this.sitzungen.liste(p.id).filter((s) => (s.art === 'cli' || s.art === 'web') && s.zustand !== 'beendet')
  }

  neuesArtefakt(pid: string, o: { typ: ArtefaktTyp; titel: string; quelle?: string; url?: string; system?: string; id?: string }): Artefakt {
    const p = this.projekt(pid)
    if (o.typ === 'designsystem') {
      // Ohne Kennung gilt der Titel als Name des Systems: „Mein System“ findet `mein-system`.
      const s = ds.holen(this.designOrdner(), o.system?.trim() || ds.kennung(o.titel))
      if (!s) throw new Error(this.designOrdner().length ? t('design.unbekannt', { system: o.system || o.titel, liste: this.designsysteme().map((x) => x.id).join(', ') || '—' }) : t('design.keinOrdner'))
      const schon = this.projekte.artefakte(p).find((x) => x.typ === 'designsystem' && this.designZu(p, x)?.id === s.id)
      if (schon) return schon
      o = { ...o, system: s.id, id: s.id }
    }
    const a = this.projekte.neuesArtefakt(p, o)
    this.beobachten(p)
    this.emit('dateien', p.id, 'artefakte')
    return a
  }

  // --- Designsysteme (R-36) ----------------------------------------------

  /** Sammelordner der Designsysteme aus den Einstellungen; ohne Eintrag gibt es keine. */
  designOrdner(): string[] {
    return (this.einstellungen.get().designOrdner ?? []).filter(Boolean)
  }

  designOrdnerSetzen(o: string[]): string[] {
    const liste = o.map((x) => x.trim()).filter(Boolean).map(ds.ordnerAufloesen)
    this.einstellungen.get().designOrdner = liste.length ? [...new Set(liste)] : undefined
    this.einstellungen.save()
    return this.designOrdner()
  }

  designsysteme(): ds.Designsystem[] {
    return ds.finden(this.designOrdner())
  }

  /** Das System, das ein Artefakt vom Typ `designsystem` nennt. Das Projekt nennt nur die Kennung. */
  designZu(p: Projekt, a: Artefakt): ds.Designsystem | null {
    if (a.typ !== 'designsystem') return null
    const pfad = this.projekte.datenPfad(p, a)
    return ds.holen(this.designOrdner(), pfad ? readJson<{ system?: unknown }>(pfad, {}).system : null)
  }

  /** Projekte, denen ein System zugeordnet ist: für die Anzeige im System selbst. */
  designNutzer(id: string): { id: string; name: string }[] {
    return this.projekte.liste()
      .filter((p) => this.projekte.artefakte(p).some((a) => a.typ === 'designsystem' && this.designZu(p, a)?.id === id))
      .map((p) => ({ id: p.id, name: p.name }))
  }

  /** Was die Hygiene über ein Projekt wissen muss (R-88). */
  hygieneEingabe(p: Projekt): hy.Eingabe {
    return { pfad: p.pfad, artefakte: this.projekte.artefakte(p), datenPfad: (a) => this.projekte.datenPfad(p, a) }
  }

  /** Vermerke für die Artefaktliste: was an welchem Artefakt aufzuräumen ist (R-88). */
  hygieneVermerke(p: Projekt): Record<string, string> {
    if (!p.hatCoop) return {}
    try { return hy.vermerke(hy.faellig(this.hygieneEingabe(p))) } catch { return {} }
  }

  /**
   * Entfernt ein Artefakt (R-88). Ein Bericht des Decks (Quelle direkt unter `.coop/berichte/`) geht mit seiner Datei.
   * Quellen anderswo im Projekt bleiben, ebenso Symlinks. Projektblatt, Roadmap und Übergabe gehören zum Projekt und bleiben.
   */
  artefaktEntfernen(pid: string, aid: string): { quelle?: string } {
    const p = this.projekt(pid)
    const a = this.projekte.artefakt(p, aid)
    if (!a) throw new Error(`${t('server.artefaktUnbekannt')} (${aid})`)
    if (a.eingebaut || ['projektblatt', 'roadmap', 'uebergabe', 'designsystem'].includes(a.typ)) throw new Error(t('hygiene.entfernenNicht', { id: aid }))
    // Nur Berichte des Decks gehen mit: eine Datei direkt unter .coop/berichte/, kein Symlink, im Projekt aufgelöst.
    const ort = a.quelle && /^\.coop\/berichte\/[^/\\]+\.md$/.test(a.quelle) ? innerhalb(p.pfad, a.quelle) : null
    let quelle: string | undefined
    try { if (ort && fs.lstatSync(ort).isFile()) quelle = a.quelle } catch { /* schon weg */ }
    this.projekte.artefaktEntfernen(p, a.id)
    if (quelle && ort) fs.rmSync(ort, { force: true })
    this.emit('dateien', p.id, 'artefakte')
    return { quelle }
  }

  /** Löst ein System vom Projekt: das Artefakt geht, der Ordner des Systems bleibt unberührt. */
  designLoesen(pid: string, aid: string): boolean {
    const p = this.projekt(pid)
    const a = this.projekte.artefakt(p, aid)
    if (!a || a.typ !== 'designsystem') return false
    this.projekte.artefaktEntfernen(p, a.id)
    this.emit('dateien', p.id, 'artefakte')
    return true
  }

  /** Abgeschottete Adresse für Dateien eines Systems: eigene Kennung je System, ohne Zugang zu `/api` (V10). */
  designUrl(id: string, rest = ''): string {
    return `${this.basis()}/u/${this.designKennung(id)}/d/${id}/${rest}`
  }

  designKennung(id: string): string {
    return crypto.createHmac('sha256', this.seitenToken).update(`design:${id}`).digest('hex').slice(0, 32)
  }

  /**
   * Eine fertige HTML-Seite als freies Artefakt übernehmen (AF-11), etwa ein Artefakt von claude.ai.
   * Verweise ins Netz werden entfernt (V5); was die Seite dort zur Laufzeit bekam (Speicher,
   * Konnektoren), gibt es hier nicht. Die Seite läuft abgeschottet wie jedes freie Artefakt (V10).
   */
  artefaktImportieren(pid: string, o: { datei: string; titel: string; herkunft?: string }): { artefakt: Artefakt; entfernt: string[] } {
    const p = this.projekt(pid)
    const quelle = path.resolve(o.datei)
    if (!fs.existsSync(quelle) || !fs.statSync(quelle).isFile()) throw new Error(t('import.dateiFehlt', { datei: o.datei }))
    if (fs.statSync(quelle).size > 32 * 1024 * 1024) throw new Error(t('import.zuGross'))
    const { html, entfernt } = ohneNetz(fs.readFileSync(quelle, 'utf-8'))
    const a = this.neuesArtefakt(pid, { typ: 'frei', titel: o.titel })
    const dir = this.projekte.artefaktDir(p, a.id)
    writeFileAtomic(path.join(dir, 'index.html'), html)
    const herkunft = /^https:\/\/[\w.-]+\/[\w\/.-]*$/.test(o.herkunft ?? '') ? o.herkunft : undefined
    writeJson(path.join(dir, 'artefakt.json'), { ...readJson<Record<string, unknown>>(path.join(dir, 'artefakt.json'), {}), herkunft, importiert: new Date().toISOString() })
    return { artefakt: a, entfernt }
  }

  /** Daten eines Artefakts schreiben; typisierte Daten werden geprüft (AF-04). */
  datenSchreiben(p: Projekt, a: Artefakt, text: string): string[] {
    const ziel = this.projekte.datenPfad(p, a)
    if (!ziel) throw new Error(t('daten.keineDatei'))
    let daten: unknown
    if (a.daten) {
      try { daten = JSON.parse(text) } catch (e) { return [t('daten.keinJson', { grund: (e as Error).message })] }
      const f = a.typ === 'roadmap' ? rm.pruefen(daten) : a.typ === 'review' ? wt.reviewPruefen(daten) : []
      if (f.length) return f
    }
    const alt = a.typ === 'roadmap' ? readJson<unknown>(ziel, null) : null
    writeFileAtomic(ziel, text)
    if (alt) this.roadmapGeaendert(p, a, rm.unterschied(rm.normalisieren(alt), rm.normalisieren(daten)))
    return []
  }

  /**
   * Der Mensch hat die Roadmap im Betrachter geändert (AF-09). Das Deck sammelt, was sich
   * geändert hat; gemeldet wird auf Knopfdruck im Betrachter, wie beim Fragebogen.
   */
  private roadmapGeaendert(p: Projekt, a: Artefakt, neu: Map<string, rm.Aenderung>): void {
    const key = `${p.id}\n${a.id}`
    const u = this.ungemeldet.get(key) ?? new Map<string, rm.Aenderung>()
    for (const [id, ae] of neu) {
      if (!rm.kennungOk(id)) continue
      const m = rm.zusammenlegen(u.get(id), ae)
      if (m) u.set(id, m)
      else u.delete(id)
    }
    if (u.size) this.ungemeldet.set(key, u)
    else this.ungemeldet.delete(key)
  }

  /** Sessions, die an einem der geänderten Punkte arbeiten, mit ihrem Anteil. */
  private betroffene(pid: string, aid: string, u: Map<string, rm.Aenderung>): { s: Sitzung; teile: [string, rm.Aenderung][] }[] {
    return this.sitzungen.liste(pid).flatMap((s) => {
      if (s.zustand === 'beendet' || s.art === 'terminal') return []
      const meine = new Set([...(s.punkte ?? []), ...(s.roadmap ? [`${s.roadmap.artefakt}/${s.roadmap.punkt}`] : [])])
      const teile = [...u].filter(([id]) => meine.has(`${aid}/${id}`))
      return teile.length ? [{ s, teile }] : []
    })
  }

  private aenderungsZeile(teile: [string, rm.Aenderung][]): string {
    const erster = teile.find(([, ae]) => !ae.entfernt)?.[0]
    return t('roadmap.aenderungZeile', { name: nutzer(), teile: teile.map(([id, ae]) => rm.aenderungAlsText(id, ae)).join('. ') }) + (erster ? t('roadmap.aenderungLies', { punkt: erster }) : '')
  }

  /** Für das Band im Betrachter: was noch nicht gemeldet ist und an wen es ginge. */
  aenderungenOffen(pid: string, aid: string): { zeilen: string[]; an: string[] } | null {
    const u = this.ungemeldet.get(`${pid}\n${aid}`)
    if (!u) return null
    return { zeilen: [...u].map(([id, ae]) => rm.aenderungAlsText(id, ae)), an: this.betroffene(pid, aid, u).map((b) => b.s.titel) }
  }

  /**
   * Gesammelte Änderungen melden. Arbeitet eine Session an einem der Punkte, bekommt sie
   * ihren Anteil; sonst liefert die Methode eine Zeile für die Session, die gerade vorn ist.
   */
  aenderungenMelden(pid: string, aid: string): { an: string[]; sonst?: string } {
    const key = `${pid}\n${aid}`
    const u = this.ungemeldet.get(key)
    if (!u) return { an: [] }
    this.ungemeldet.delete(key)
    const an: string[] = []
    for (const { s, teile } of this.betroffene(pid, aid, u)) {
      try {
        this.sitzungen.zustellen(s.id, this.aenderungsZeile(teile), `ae:${aid}`)
        an.push(s.id)
      } catch { /* Session inzwischen beendet */ }
    }
    return an.length ? { an } : { an, sonst: this.aenderungsZeile([...u]) }
  }

  aenderungenVerwerfen(pid: string, aid: string): void {
    this.ungemeldet.delete(`${pid}\n${aid}`)
  }

  /** Eine Session, die einen Punkt anfasst, erfährt künftig von Änderungen an ihm. */
  private merkePunkt(s: Sitzung | undefined, a: Artefakt, punkt: string): void {
    const k = `${a.id}/${punkt}`
    if (!s || (s.roadmap && `${s.roadmap.artefakt}/${s.roadmap.punkt}` === k) || s.punkte?.includes(k)) return
    this.sitzungen.aendern(s.id, { punkte: [...(s.punkte ?? []), k] })
  }

  private roadmap(p: Projekt, aid?: string): { a: Artefakt; r: rm.Roadmap; datei: string } {
    const alle = this.projekte.artefakte(p).filter((x) => x.typ === 'roadmap')
    const a = aid ? alle.find((x) => x.id === aid) : alle[0]
    if (!a) throw new Error(aid ? t('roadmap.fehlt', { id: aid }) : t('roadmap.keine'))
    const datei = this.projekte.datenPfad(p, a)!
    return { a, r: rm.normalisieren(readJsonStreng(datei, {})), datei }
  }

  // --- Briefing (SE-08, RM-02) -------------------------------------------

  briefing(p: Projekt, s: Pick<Sitzung, 'id' | 'titel' | 'roadmap' | 'zweck'>): string {
    const z: string[] = []
    const artefakte = this.projekte.artefakte(p)
    z.push(t('briefing.titel', { titel: s.titel }), '')
    z.push(t('briefing.lage', { projekt: p.name, pfad: p.pfad, name: nutzer() }))
    // Web-Session (R-100): kein Terminal; der Agent erreicht Dateien und Deck nur über die Werkzeuge seines Connectors.
    if ((s as Partial<Sitzung>).art === 'web') z.push('', t('briefing.web', { name: nutzer() }))
    {
      // Angaben zum Projekt und was aus ihnen folgt (PS-17, PS-18); weitere Ordner (PS-19).
      const m = p.meta
      const ein = (x: string) => kurz(x.replace(/[\s`]+/g, ' ').trim(), 300)
      z.push('', t('briefing.meta', { stand: t(`meta.stand.${m.veroeffentlichung}`), lizenz: m.lizenz ? t('briefing.metaLizenz', { lizenz: ein(m.lizenz) }) : '', ort: m.ort ? t('briefing.metaOrt', { ort: ein(m.ort) }) : '', name: nutzer() }))
      const regeln = metaRegeln(m)
      if (regeln.length) z.push(t('briefing.metaRegeln'), ...regeln.map((r) => `- ${r}`))
      const verzeichnisse = this.inhaltsOrdner(p).filter((o) => fs.existsSync(inhalt.verzeichnisPfad(o)))
      if (verzeichnisse.length) {
        z.push('', t('briefing.inhalt'))
        for (const o of verzeichnisse) z.push(t('briefing.inhaltZeile', { ordner: o, datei: inhalt.verzeichnisPfad(o) }))
      }
      if (p.ordner.length && !p.ordnerOffen) {
        z.push('', t('briefing.ordner'))
        for (const o of p.ordner) z.push(t('briefing.ordnerZeile', { pfad: o.pfad, rolle: t(`briefing.rolle.${o.rolle}`), beschreibung: o.beschreibung ? ` — ${ein(o.beschreibung)}` : '', fehlt: o.da ? '' : t('briefing.ordnerFehlt') }))
      }
    }
    // Eine Arbeit eines Werkzeugs (R-74): die Session läuft im Ordner der Arbeit; Claude Code liest die Anweisungen des
    // Werkzeugs darüber selbst. Das Briefing sagt nur, wohin sie gehört und wo am Werkzeug selbst gearbeitet wird.
    const werkzeug = p.werkzeug ? this.projekte.get(p.werkzeug.id) : null
    if (werkzeug) z.push('', t('briefing.arbeit', { werkzeug: kurz(werkzeug.name.replace(/[\s`]+/g, ' ').trim(), 60), pfad: werkzeug.pfad }))
    // Eine Nutz-Session im Werkzeugordner (R-101): benutzen ja, das Werkzeug ändern an seiner Entwicklungs-Heimat.
    if (this.nurNutzen(p)) {
      const muster = (p.arbeiten ?? []).map((m) => `\`${m}\``).join(', ')
      z.push('', t('briefing.nutzen', { werkzeug: kurz(p.name.replace(/[\s`]+/g, ' ').trim(), 60), name: this.entwicklungsHeimat(p), ablage: path.join(this.ablage(p), '.coop') }))
      z.push(t(muster ? 'briefing.nutzenArbeiten' : 'briefing.nutzenOhneArbeiten', { muster }))
    }
    if (s.zweck) z.push('', t('briefing.zweck', { zweck: s.zweck }))
    z.push('', t('briefing.zusammenarbeit'), '')
    z.push(t('briefing.coop'), '')
    for (const k of ['zeigen', 'hinweis', 'frage', 'bild', 'roadmap', 'artefakt'] as const) z.push(t(`briefing.${k}`))
    z.push(t('briefing.aufraeumen', { name: nutzer() }))
    for (const k of ['thema', 'ergebnis', 'uebergabe'] as const) z.push(t(`briefing.${k}`))
    z.push(t('briefing.einstellung', { name: nutzer() }))
    // Nur nennen, was geht: ohne eingeschalteten Zugang gibt es niemanden, der liefert.
    if (this.mobilEinstellung().an) z.push(t('briefing.anfordern', { name: nutzer() }))
    z.push(t(tg.eingerichtet(this.einstellungen.get().telegram) ? 'briefing.meldenTelegram' : 'briefing.melden', { name: nutzer() }))
    // Sprechen nur nennen, wenn vorgelesen wird: sonst ruft die Session einen Befehl, der nichts tut.
    const sp = this.einstellungen.get().sprache ?? {}
    const stufe = sagenStufe(sp)
    if (sp.ausgabe && stufe !== 'aus') z.push(t('briefing.sagen', { name: nutzer() }))
    const dienste = this.gemeinsameDienste()
    if (dienste.length) {
      z.push('', t('briefing.dienste', { name: nutzer() }))
      // Eine Zeile je Dienst, aus kurzen, einzeiligen Angaben: kein Projekt schreibt hier Absätze in fremde Briefings.
      const eins = (s: string | undefined, n: number) => kurz((s ?? '').replace(/[\s`]+/g, ' ').trim(), n)
      for (const { projekt, dienst: d } of dienste) z.push(t(d.hilfe ? 'briefing.dienstMitHilfe' : 'briefing.dienst', { dienst: eins(d.name, 60), zweck: eins(d.zweck, 200) || '—', adresse: eins(d.url, 120), hilfe: eins(d.hilfe, 160), projekt: eins(projekt.name, 60) }))
    }
    {
      // Eigene Dienste des Projekts, die sagen, wozu sie taugen oder wo man nachliest: nur bestätigte, wie oben.
      const eins = (s: string | undefined, n: number) => kurz((s ?? '').replace(/[\s`]+/g, ' ').trim(), n)
      // Bei einer Arbeit auch die des Werkzeugs (R-74): mit dessen Bestätigung und Schaltung an diesem Rechner.
      const eigene = [p, ...(werkzeug ? [werkzeug] : [])].flatMap((q) => this.projekte.datei(q).dienste.filter((d) => !d.gemeinsam && !this.projekte.dienstAus(q, d) && (d.zweck || d.hilfe) && this.projekte.dienstFreigegeben(q, d)))
      if (eigene.length) {
        z.push('', t('briefing.diensteEigen'))
        for (const d of eigene) z.push(t(d.hilfe ? 'briefing.dienstEigenMitHilfe' : 'briefing.dienstEigen', { dienst: eins(d.name, 60), zweck: eins(d.zweck, 200) || '—', adresse: eins(d.url, 120), hilfe: eins(d.hilfe, 160) }))
      }
    }
    if (sp.ausgabe && stufe !== 'aus') z.push('', t(stufe === 'alles' ? 'briefing.sagenAlles' : 'briefing.sagenKnapp', { name: nutzer() }))
    z.push('', t('briefing.mcp'))
    z.push('', t('briefing.rueckmeldung', { name: nutzer() }))
    z.push('', t('briefing.typisiert'))
    z.push('', t('briefing.selbstPruefen', { name: nutzer() }))

    const blatt = artefakte.find((a) => a.typ === 'projektblatt')
    const blattPfad = blatt ? this.projekte.datenPfad(p, blatt) : innerhalb(p.pfad, 'PROJEKT.md')
    if (blattPfad && fs.existsSync(blattPfad)) {
      const text = fs.readFileSync(blattPfad, 'utf-8')
      z.push('', t('briefing.blatt', { pfad: blattPfad }), '', t('briefing.blattRegel', { name: nutzer() }), '')
      z.push(text.length > 8000 ? `${text.slice(0, 8000)}\n\n${t('briefing.gekuerzt')}` : text)
    }

    if (artefakte.length) {
      z.push('', t('briefing.artefakte'), '')
      for (const a of artefakte) {
        const d = this.projekte.datenPfad(p, a)
        z.push(`- \`${a.id}\` — ${a.titel} (${a.typ})${d ? t('briefing.artefaktDaten', { pfad: d }) : a.url ? ` — ${a.url}` : ''}`)
      }
      for (const typ of new Set(artefakte.map((a) => a.typ))) {
        const text = this.projekte.anleitung(typ)
        if (text) z.push('', t('briefing.typ', { typ }), '', text)
      }
    } else {
      z.push('', t('briefing.keineArtefakteTitel'), '', t('briefing.keineArtefakte', { typen: this.projekte.typen().map((x) => x.id).join(', ') }))
    }

    const systeme = artefakte.map((a) => this.designZu(p, a)).filter((x): x is ds.Designsystem => !!x)
    if (systeme.length) {
      z.push('', t('briefing.design'), '')
      for (const sy of systeme) z.push(ds.alsText(sy), '')
      z.push(t('briefing.designRegel'))
    }

    const ue = artefakte.find((a) => a.typ === 'uebergabe')
    const letzte = ue ? wt.uebergabenNormalisieren(readJson(this.projekte.datenPfad(p, ue) ?? '', {})).eintraege.find((e) => !e.erledigt) : undefined
    if (letzte) z.push('', t('briefing.letzteUebergabe'), '', wt.uebergabeAlsText(letzte))

    if (s.roadmap) {
      try {
        const { r } = this.roadmap(p, s.roadmap.artefakt)
        const punkt = rm.punkt(r, s.roadmap.punkt)
        if (punkt) {
          z.push('', t('briefing.punkt'), '', rm.punktAlsText(r, punkt))
          const frueher = this.sitzungen.liste(p.id).filter((x) => x.id !== s.id && x.roadmap?.punkt === punkt.id && x.roadmap.artefakt === s.roadmap!.artefakt)
          if (frueher.length) {
            z.push('', t('briefing.frueher'))
            for (const f of frueher) z.push(t('briefing.frueherZeile', { datum: new Date(f.erstellt).toISOString().slice(0, 10), titel: f.titel, ergebnis: f.ergebnis || t('briefing.keinErgebnis') }))
          }
          z.push('', t('briefing.punktRegel', { id: punkt.id, name: nutzer() }))
        }
      } catch { /* Roadmap inzwischen entfernt: Briefing ohne Punkt */ }
    }
    return z.join('\n') + '\n'
  }

  // --- Sessions ----------------------------------------------------------

  async sitzungStarten(o: { projektId: string; art?: 'cli' | 'terminal' | 'web'; cli?: CliId; vorlage?: string; titel?: string; zweck?: string; roadmap?: Sitzung['roadmap']; auftrag?: string; ohneRueckfragen?: boolean }): Promise<Sitzung> {
    const p = this.projektZumArbeiten(o.projektId)
    // Das Briefing nennt die Verzeichnisse: vor dem Start erzeugen, was fehlt oder alt ist.
    await this.inhaltAuffrischen(p, INHALT_ALTER)
    let auftrag = o.auftrag?.trim() || undefined
    let titel = o.titel
    if (o.roadmap) {
      const { r } = this.roadmap(p, o.roadmap.artefakt)
      const punkt = rm.punkt(r, o.roadmap.punkt)
      if (punkt) {
        titel ??= `${punkt.id} ${kurz(punkt.titel, 28)}`
        auftrag = [t('auftrag.punkt', { id: punkt.id, titel: punkt.titel }), auftrag].filter(Boolean).join(' ')
      }
    }
    return this.sitzungen.starten({ ...o, projekt: p, titel, auftrag, ohneRueckfragen: o.ohneRueckfragen ?? this.einstellungen.get().ohneRueckfragen, briefing: (s) => this.briefing(p, s) })
  }

  async sitzungFortsetzen(sid: string): Promise<Sitzung> {
    const s = this.sitzungen.get(sid)
    if (!s) throw new Error(t('fehler.sitzungUnbekannt'))
    const p = this.projektZumArbeiten(s.projektId)
    return this.sitzungen.fortsetzen(sid, p, (x) => this.briefing(p, x))
  }

  // --- Rückmeldung (KO) --------------------------------------------------

  rueckmeldungSenden(pid: string, n: pk.NeueRueckmeldung, sofort = false): { id: string; md: string; text: string } {
    const p = this.projekt(pid)
    const { r, md } = pk.rueckmeldungAnlegen(p.pfad, n)
    if (n.ziel) {
      const wozu = r.artefakt ? t('rm.zuArtefakt', { titel: r.artefakt.titel }) : t('rm.zuAdresse', { url: kurz(r.url, 60) })
      const zeile = t('rm.zeile', { name: nutzer(), wozu, marken: t(r.marken.length === 1 ? 'rm.marke.eins' : 'rm.marke.viele', { n: r.marken.length }), notiz: r.notiz.trim() ? t('rm.notizTeil', { notiz: kurz(r.notiz, 90) }) : '', md })
      this.sitzungen.zustellen(n.ziel, zeile, `rm:${r.id}`, sofort)
    }
    return { id: r.id, md, text: fs.readFileSync(md, 'utf-8') }
  }

  /**
   * Dieselbe Ansicht noch einmal aufnehmen, sobald der Agent „erledigt“ meldet (KO-11):
   * gleiche Größe, gleiche Stelle. Nur für Artefakte des Projekts und lokale Dienste;
   * fremde Adressen ruft das Deck nicht von sich aus auf.
   */
  private async nachherBild(p: Projekt, r: pk.Rueckmeldung): Promise<void> {
    if (!this.bildgeber) return
    const a = r.artefakt ? this.projekte.artefakt(p, r.artefakt.id) : null
    let url: string | null = null
    const vomDeck = !!a && a.typ !== 'web'
    if (vomDeck) url = this.mitToken(this.artefaktUrl(p, a))
    else {
      // Die Rückmeldung liegt unter `.coop/`, eine Session kann ihre Adresse ändern: nur ein Dienst auf diesem Rechner,
      // nie das Deck selbst, in keiner Schreibweise (R-96; `//api/` oder `%61pi` kamen an der Prüfung des Pfads vorbei).
      try {
        const u = new URL(a?.url || r.url)
        if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && !zeigtAufsDeck(u.href, this.port)) url = u.toString()
      } catch { /* keine Adresse */ }
    }
    if (!url) return
    try {
      const png = await this.bildgeber({ url, vomDeck, breite: r.ansicht.breite || 1280, hoehe: r.ansicht.hoehe || 900, scrollY: r.ansicht.scrollY })
      const name = `${r.id}-nachher.png`
      writeFileAtomic(path.join(coopDir(p), 'rueckmeldungen', name), png)
      pk.rueckmeldungAendern(p.pfad, r.id, { nachher: name })
    } catch { /* ohne Bild bleibt die Meldung gültig (V3) */ }
  }

  /** Verlauf der Rückmeldungen, neueste zuerst, mit Adressen der Bilder (KO-11). */
  verlauf(p: Projekt, aid?: string): (pk.Rueckmeldung & { bildUrl?: string; nachherUrl?: string; zielTitel?: string })[] {
    const bild = (name?: string) => (name ? this.fremdUrl(p, `f/.coop/rueckmeldungen/${encodeURIComponent(path.basename(name))}`) : undefined)
    return pk.rueckmeldungen(p.pfad).filter((r) => !aid || r.artefakt?.id === aid).sort((x, y) => y.zeit.localeCompare(x.zeit))
      .map((r) => ({ ...r, bildUrl: bild(r.bild), nachherUrl: bild(r.nachher), zielTitel: r.ziel ? this.sitzungen.get(r.ziel)?.titel : undefined }))
  }

  /** Was der Agent lesen würde, ohne etwas abzulegen (KO-08). */
  rueckmeldungVorschau(n: pk.NeueRueckmeldung): string {
    const r: pk.Rueckmeldung = { format: 1, id: t('rm.vorschauId'), zeit: new Date().toISOString(), artefakt: n.artefakt, url: n.url, ansicht: n.ansicht, notiz: n.notiz, marken: n.marken, ziel: n.ziel, status: 'offen' }
    return pk.rueckmeldungAlsText(r, { json: '.coop/rueckmeldungen/<zeit>.json', bild: n.bildPng ? '.coop/rueckmeldungen/<zeit>.png' : undefined })
  }

  // --- Fragen, Hinweise, Eingang (CP) ------------------------------------

  /**
   * Antwort auf eine Frage. `woher` ist `deck`, wenn der Mensch im Fenster des Decks geantwortet hat; nur dort
   * wird eine heikle Einstellung bestätigt (R-71). Der Zugang fürs Handy reicht dafür nicht: sein Schlüssel steht
   * in den Einstellungen, die eine Session mit ihrer Shell lesen könnte. Ebenso wenig ein anderer Rechner über die
   * Fernverbindung (`fern`, R-62): dort sitzt vielleicht nicht der Mensch, der diesen Rechner verantwortet, und eine
   * Session dort könnte den Weg nutzen. Ohne Vorgabe, damit jeder neue Weg zu dieser Methode sagen muss, wer er ist.
   */
  frageBeantworten(pid: string, fid: string, antwort: { option?: string; text?: string }, woher: 'deck' | 'handy' | 'fern'): void {
    const p = this.projektZumArbeiten(pid)
    const key = `${p.id}:${fid}`
    const offen = this.einstellungOffen.get(key)
    const vorher = pk.fragen(this.ablage(p)).find((x) => x.id === fid)
    if (offen || vorher?.einstellung) {
      if (woher !== 'deck') throw new Error(t('einst.nurAmDeck'))
      // Schon beantwortet oder gerade dabei: ein zweiter Klick ändert nichts.
      if (this.einstellungLaeuft.has(key) || (!offen && vorher?.antwort)) return
      this.einstellungLaeuft.add(key)
      this.einstellungOffen.delete(key)
      void this.einstellungBestaetigen(p, fid, offen, antwort).finally(() => this.einstellungLaeuft.delete(key))
      return
    }
    const f = pk.frageBeantworten(this.ablage(p), fid, antwort)
    const s = this.sitzungen.get(f.von)
    if (s && s.zustand !== 'beendet' && !f.wartend) this.sitzungen.zustellen(s.id, pk.antwortAlsText(f), `fr:${f.id}`)
    this.emit('eingang')
  }

  /** Der Mensch hat im Deck geantwortet: bei „Übernehmen“ setzen, was im Speicher wartet, und der Session sagen, was daraus wurde. */
  private async einstellungBestaetigen(p: Projekt, fid: string, offen: einst.Ausstehend | undefined, antwort: { option?: string; text?: string }): Promise<void> {
    let ergebnis: string
    if (!offen) ergebnis = t('einst.abgelaufen')
    else if (antwort.option !== 'ja') ergebnis = t('einst.abgelehnt')
    else {
      try { ergebnis = await einst.anwenden(this, offen) } catch (e) { ergebnis = t('einst.fehlerBeim', { text: (e as Error).message }) }
    }
    const f = pk.frageBeantworten(this.ablage(p), fid, { option: antwort.option, text: [antwort.text?.trim(), ergebnis].filter(Boolean).join(' ') })
    // Wer die Antwort bekommt und was über der Antwort steht, kommt aus dem Speicher: die Datei kann eine Session umschreiben.
    const s = this.sitzungen.get(offen ? offen.sitzung ?? '' : f.von)
    const gezeigt = offen ? { ...f, ...einst.frageText(offen, s?.titel ?? offen.von), wartend: offen.wartend } : f
    if (s && s.zustand !== 'beendet' && !gezeigt.wartend) this.sitzungen.zustellen(s.id, pk.antwortAlsText(gezeigt), `fr:${f.id}`)
    this.emit('eingang')
  }

  // --- Melden, wo der Mensch gerade ist (CP-13) ---------------------------

  /** Token und Chat setzen. Ein leeres Token lässt das bisherige stehen; `tokenLoeschen` entfernt es. */
  telegramEinstellen(patch: { an?: boolean; token?: string; chat?: string; tokenLoeschen?: boolean }): void {
    const m = (this.einstellungen.get().telegram ??= {})
    if (typeof patch.an === 'boolean') m.an = patch.an
    if (patch.tokenLoeschen) m.token = undefined
    else if (patch.token?.trim()) m.token = patch.token.trim()
    if (typeof patch.chat === 'string') m.chat = patch.chat.trim() || undefined
    this.einstellungen.save()
    this.geheimHalten()
  }

  /** Die Einstellungen tragen Schlüssel und Token: nur der eigene Benutzer darf sie lesen. */
  private geheimHalten(): void {
    try { fs.chmodSync(path.join(HOME, 'einstellungen.json'), 0o600) } catch { /* Dateisystem ohne Rechte */ }
  }

  /** Was die Oberfläche sieht: ob ein Token da ist, nie das Token selbst. */
  telegramLage(): { an: boolean; tokenDa: boolean; tokenGueltig: boolean; chat: string; bereit: boolean } {
    const m = this.einstellungen.get().telegram ?? {}
    return { an: !!m.an, tokenDa: !!m.token, tokenGueltig: tg.tokenGueltig(m.token), chat: m.chat ?? '', bereit: tg.eingerichtet(m) }
  }

  /** Wann das Deck einer Session zuletzt selbst etwas getippt hat: solche Eingaben klären keine Frage. */
  private zugestellt = new Map<string, number>()

  /**
   * Der Mensch hat in der Session selbst etwas eingegeben. Fragen, die sie davor gestellt hat und die noch
   * im Eingang liegen, gelten damit als im Gespräch geklärt und verschwinden von dort. Ein wartender
   * Befehl erfährt es und endet.
   */
  private fragenImGespraechGeklaert(s: Sitzung): void {
    if (Date.now() - (this.zugestellt.get(s.id) ?? 0) < 5000) return
    const p = this.projekte.get(s.projektId)
    if (!p?.hatCoop || this.sitzungSperre(p)) return
    let geaendert = false
    for (const f of pk.fragen(this.ablage(p))) {
      // Eine heikle Einstellung klärt sich nicht im Gespräch: sie gilt erst mit dem Klick im Deck.
      if (this.einstellungOffen.has(`${p.id}:${f.id}`) || f.einstellung) continue
      if (f.von === s.id && !f.antwort && !f.erledigt && Date.now() - Date.parse(f.zeit) > 1500) geaendert = !!pk.frageErledigen(this.ablage(p), f.id, 'session') || geaendert
    }
    if (geaendert) this.emit('eingang')
  }

  /** Vom Menschen im Eingang abgeräumt. */
  frageAbraeumen(pid: string, fid: string): void {
    const p = this.projektZumArbeiten(pid)
    this.einstellungOffen.delete(`${p.id}:${fid}`)
    pk.frageErledigen(this.ablage(p), fid, 'mensch')
    this.emit('eingang')
  }

  /**
   * Die Session, an die Sprache gerade geht (angeheftet oder vorn), wie die Oberfläche sie meldet. Nur sie darf
   * mit `coop sagen` sprechen. `undefined`: noch nichts gemeldet, etwa ohne Fenster; dann gilt keine Sperre.
   */
  sprachSitzung: string | null | undefined = undefined

  /** `coop sagen`: spricht, ohne Band und Mitteilung, und reiht sich hinter eine laufende Ansage. */
  sagen(s: Sitzung | undefined, text: string): string {
    const e = this.einstellungen.get().sprache ?? {}
    if (!e.ausgabe || sagenStufe(e) === 'aus') return t('befehl.sagenAus')
    if (s && this.sprachSitzung !== undefined && this.sprachSitzung !== s.id) return t('befehl.sagenNichtZiel')
    return sprechen(text, e, true) ? t('befehl.gesagt') : t('befehl.sagenNicht')
  }

  private gemeldet = new Map<string, number[]>()
  /** So viele Meldungen darf eine Session je Stunde schicken: eine Schleife soll kein Telefon fluten. */
  meldeGrenze = 20

  /**
   * Meldung einer Session an den Menschen. Mit eingerichtetem Bot geht sie über Telegram, sonst
   * als Mitteilung des Systems. Liefert, wohin sie ging.
   */
  async melden(p: Projekt, s: Sitzung | undefined, text: string): Promise<{ weg: 'telegram' | 'mitteilung'; fehler?: string; gezeigt?: boolean }> {
    const wer = s?.id ?? `extern:${p.id}`
    const jetzt = Date.now()
    const zeiten = (this.gemeldet.get(wer) ?? []).filter((z) => jetzt - z < 3600000)
    if (zeiten.length >= this.meldeGrenze) throw new Error(t('melden.zuViele', { n: this.meldeGrenze }))
    zeiten.push(jetzt)
    this.gemeldet.set(wer, zeiten)
    const kopf = s ? `${p.name} · ${s.titel}` : p.name
    this.emit('gemeldet', s?.titel ?? p.name, text)
    const e = this.einstellungen.get().telegram
    if (tg.eingerichtet(e)) {
      const fehler = this.telegramGrund(await tg.senden(e, `${kopf}\n${kurz(text.trim(), tg.TELEGRAM_LAENGE)}`))
      if (!fehler) return { weg: 'telegram' }
      return { weg: 'mitteilung', fehler, gezeigt: await this.mitteilen(`Coop Deck — ${kopf}`, text) }
    }
    return { weg: 'mitteilung', gezeigt: await this.mitteilen(`Coop Deck — ${kopf}`, text) }
  }

  /** Mitteilung am Rechner, so weit es eine gibt. Scheitert nie. */
  async mitteilen(titel: string, text: string): Promise<boolean> {
    try { return (await this.mitteiler?.(titel, text)) ?? false } catch { return false }
  }

  /** Probenachricht aus den Einstellungen. */
  async telegramProbe(): Promise<string | null> {
    const e = this.einstellungen.get().telegram
    if (!tg.eingerichtet(e)) return t('melden.nichtEingerichtet')
    return this.telegramGrund(await tg.senden(e, t('melden.probe', { name: nutzer() })))
  }

  /** Die zwei Gründe, an denen das Einrichten meist hängt, in Worten; alles andere, wie Telegram es nennt. */
  private telegramGrund(f: string | null): string | null {
    if (!f) return null
    if (/chat not found/i.test(f)) return t('melden.chatFehlt')
    if (/^401\b|unauthorized/i.test(f)) return t('melden.tokenFalsch')
    return f
  }

  // --- Anfragen: Fotos und Ton vom Handy (CP-12) ---------------------------

  mobilEinstellung(): { an: boolean; port: number; adresse: string; schluessel: string } {
    const m = this.einstellungen.get().mobil ?? {}
    return { an: !!m.an, port: Number.isInteger(m.port) && m.port! >= 0 && m.port! < 65536 ? m.port! : MOBIL_PORT, adresse: (m.adresse ?? '').trim().replace(/\/+$/, ''), schluessel: m.schluessel ?? '' }
  }

  /** Zugang ein- oder ausschalten, Port und Adresse setzen. Der Schlüssel entsteht beim ersten Einschalten und bleibt, damit ein Lesezeichen auf dem Handy gültig bleibt. */
  mobilEinstellen(patch: { an?: boolean; port?: number; adresse?: string; neuerSchluessel?: boolean }): void {
    const e = this.einstellungen.get()
    const m = (e.mobil ??= {})
    if (typeof patch.an === 'boolean') m.an = patch.an
    if (patch.port !== undefined && Number.isInteger(patch.port) && patch.port > 0 && patch.port < 65536) m.port = patch.port
    if (typeof patch.adresse === 'string') m.adresse = /^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(patch.adresse.trim()) ? patch.adresse.trim().replace(/\/+$/, '') : undefined
    if (patch.neuerSchluessel || (m.an && !m.schluessel)) m.schluessel = crypto.randomBytes(24).toString('hex')
    this.einstellungen.save()
    this.geheimHalten()
    this.emit('mobil')
  }

  /** Adresse der Handy-Seite. Mit Schlüssel nur für den Menschen am Deck; Sessions bekommen sie ohne. */
  mobilAdresse(mitSchluessel = false): string {
    const m = this.mobilEinstellung()
    const basis = m.adresse || `http://127.0.0.1:${this.mobilPort || m.port}`
    return `${basis}/${mitSchluessel && m.schluessel ? `?k=${m.schluessel}` : ''}`
  }

  anfrageNeu(p: Projekt, o: { von: string; an?: string; titel: string; text?: string; art?: pk.AnfrageArt; wartend?: boolean }): pk.Anfrage {
    const { anfrage } = pk.anfrageAnlegen(this.ablage(p), o)
    this.emit('anfrage', p.id, anfrage)
    this.emit('eingang')
    return anfrage
  }

  /** Eine fertig hochgeladene Datei bekommt ihren Namen und steht ab jetzt in der Anfrage. Ton wird lokal in Text umgesetzt. */
  anfrageHochgeladen(p: Projekt, aid: string, teil: string, inhaltstyp: string, original: string, groesse: number): pk.AnfrageDatei {
    let d!: pk.AnfrageDatei
    pk.anfrageAendern(this.ablage(p), aid, (a) => {
      const { name, art } = pk.anfrageDateiname(a, inhaltstyp, original)
      fs.renameSync(teil, path.join(pk.anfrageOrdner(this.ablage(p), aid), name))
      d = { name, art, groesse, original: kurz(path.basename(original), 80) || undefined, zeit: new Date().toISOString(), wartet: art === 'ton' || art === 'video' || undefined }
      a.dateien.push(d)
    })
    if (d.wartet) {
      const datei = path.join(pk.anfrageOrdner(this.ablage(p), aid), d.name)
      void erkennenDatei(datei, this.einstellungen.get().sprache ?? {})
        .then((text) => ({ text, fehler: '' }), (err: Error) => ({ text: '', fehler: kurz(err.message, 200) }))
        .then(({ text, fehler }) => {
          try {
            pk.anfrageAendern(this.ablage(p), aid, (a) => {
              const x = a.dateien.find((y) => y.name === d.name)
              if (!x) return
              delete x.wartet
              x.text = text || undefined
              x.fehler = fehler || undefined
            })
            if (text) writeFileAtomic(datei.replace(/\.[a-z0-9]+$/, '.txt'), text + '\n')
          } catch { /* Anfrage inzwischen entfernt */ }
          this.anfrageFertig(p, aid)
        })
    }
    return d
  }

  anfrageEntfernen(p: Projekt, aid: string, name: string): void {
    pk.anfrageAendern(this.ablage(p), aid, (a) => {
      const d = a.dateien.find((x) => x.name === name)
      if (!d) return
      a.dateien = a.dateien.filter((x) => x !== d)
      const datei = path.join(pk.anfrageOrdner(this.ablage(p), aid), d.name)
      fs.rmSync(datei, { force: true })
      fs.rmSync(datei.replace(/\.[a-z0-9]+$/, '.txt'), { force: true })
    })
  }

  /** „Abschicken“ am Handy. Geht auch ein zweites Mal, um etwas nachzureichen. */
  anfrageSenden(p: Projekt, aid: string, notiz: string): void {
    pk.anfrageAendern(this.ablage(p), aid, (a) => {
      a.notiz = kurz(notiz.trim(), 4000) || undefined
      a.status = 'geliefert'
      a.geliefert = new Date().toISOString()
    })
    this.anfrageFertig(p, aid)
  }

  /**
   * Übergibt die Lieferung, sobald sie abgeschickt und aller Ton Text ist. Wartet der anfragende
   * Befehl noch, bekommt er sie über die Datei; sonst wird der Session eine Zeile mit dem Pfad
   * der Lieferung getippt, wie bei einer Rückmeldung. Die Notiz selbst wird nie getippt.
   */
  private anfrageFertig(p: Projekt, aid: string): void {
    const vorher = pk.anfrage(this.ablage(p), aid)
    if (!vorher || vorher.status !== 'geliefert' || vorher.dateien.some((d) => d.wartet)) return
    const text = pk.anfrageAlsText(this.ablage(p), vorher)
    const md = path.join(pk.anfrageOrdner(this.ablage(p), aid), 'lieferung.md')
    writeFileAtomic(md, text + '\n')
    const anBefehl = !!vorher.wartend && !vorher.antwort
    const a = pk.anfrageAendern(this.ablage(p), aid, (x) => {
      x.antwort = { zeit: new Date().toISOString() }
      x.ausgabe = text
      x.abgeholt = undefined
      x.gesehen = undefined
    })
    // Lebt der wartende Befehl nicht mehr, holt niemand ab: dann geht die Lieferung den gewöhnlichen Weg.
    if (anBefehl) setTimeout(() => { if (pk.anfrage(this.ablage(p), aid)?.abgeholt !== true) this.anfrageZustellen(p, aid, md) }, this.abholFrist).unref()
    else this.anfrageZustellen(p, a.id, md)
    this.emit('eingang')
  }

  /** So lange hat ein wartender Befehl Zeit, die Lieferung abzuholen. */
  abholFrist = 8000
  /** Protokoll der Unterbrechungen; Tests legen es woanders hin. */
  unterbrechungenDatei = ub.UNTERBRECHUNGEN

  private anfrageZustellen(p: Projekt, aid: string, md: string): void {
    const a = pk.anfrage(this.ablage(p), aid)
    if (!a) return
    const s = this.sitzungen.get(a.von === 'handy' ? a.an ?? '' : a.von)
    if (s && s.zustand !== 'beendet') {
      const n = a.dateien.length
      this.sitzungen.zustellen(s.id, t('anfrage.zeile', { name: nutzer(), titel: kurz(a.titel, 60), dateien: t(n === 1 ? 'anfrage.datei.eins' : 'anfrage.datei.viele', { n }), md }), `an:${a.id}`)
      pk.anfrageAendern(this.ablage(p), aid, (x) => { x.abgeholt = true })
    }
    // Ohne laufende Session bleibt die Lieferung im Eingang des Decks stehen, bis sie jemand gesehen hat.
    this.emit('eingang')
  }

  /**
   * Im Eingang zurückgezogen: es kommt nichts vom Handy. Ein wartender Befehl endet mit dieser Zeile;
   * ohne ihn bekommt die Session sie getippt, damit sie nicht weiter auf die Fotos zählt.
   */
  anfrageZurueckziehen(pid: string, aid: string): void {
    const p = this.projektZumArbeiten(pid)
    const vorher = pk.anfrage(this.ablage(p), aid)
    if (!vorher || vorher.status !== 'offen') return
    const zeile = t('anfrage.zurueckgezogen', { name: nutzer(), titel: kurz(vorher.titel, 60) })
    pk.anfrageAendern(this.ablage(p), aid, (a) => {
      a.status = 'erledigt'
      a.antwort = { zeit: new Date().toISOString() }
      a.ausgabe = zeile
    })
    if (!vorher.wartend) {
      const s = this.sitzungen.get(vorher.von)
      if (s && s.zustand !== 'beendet') this.sitzungen.zustellen(s.id, zeile, `an:${aid}`)
      pk.anfrageAendern(this.ablage(p), aid, (a) => { a.abgeholt = true })
    }
    this.emit('eingang')
  }

  anfrageGesehen(pid: string, aid: string): void {
    pk.anfrageAendern(this.ablage(this.projektZumArbeiten(pid)), aid, (a) => { a.gesehen = true })
    this.emit('eingang')
  }

  eingang(): EingangPosten[] {
    const out: EingangPosten[] = []
    // Fragen zur Heimat (R-63) stehen nur im Speicher; beantworten lassen sie sich nur im Fenster dieses Decks.
    for (const f of this.heimat.fragen.values()) {
      const text = f.art === 'fern'
        ? t('heimat.frage.fern', { von: this.heimatWeg?.name(f.gegenstelle) ?? (f.vonName ? t('heimat.nennt', { name: f.vonName, kennung: f.gegenstelle.slice(0, 8) }) : f.gegenstelle.slice(0, 8)), name: f.heimat === this.ich() ? t('heimat.dieserRechner', { name: rechner().name }) : f.heimat === f.gegenstelle && !this.heimatWeg?.name(f.heimat) && f.vonName ? `„${f.vonName}“` : this.rechnerName(f.heimat) })
        : t('heimat.frage.befehl', { von: f.befehl?.sitzung ? this.sitzungen.get(f.befehl.sitzung)?.titel ?? f.befehl.von : f.befehl?.von === 'extern' ? t('heimat.vonTerminal') : f.befehl?.von ?? '', ziel: f.befehl?.ziel === 'hier' ? t('heimat.dieserRechner', { name: rechner().name }) : f.befehl?.ziel ?? '' })
      out.push({ art: 'heimat', projektId: f.befehl?.pid ?? this.projektMitKennung(f.projekt)?.id ?? '', projekt: f.name, kennung: f.id, titel: t('heimat.frage.titel', { projekt: f.name }), text, zeit: f.zeit })
    }
    // Fragen zum Wechsel der Heimat (R-72): ebenso nur im Speicher und nur hier im Fenster zu beantworten.
    for (const f of this.wechsel.fragen.values()) {
      const m = f.meldung
      const name = m ? m.name : f.befehl?.namen.join(', ') ?? ''
      const text = m
        ? t(m.quelle === this.ich() ? 'wechsel.frage.quelle' : 'wechsel.frage.ziel', { von: this.rechnerName(m.ausloeser) || f.vonName || '', projekt: m.name, ziel: this.rechnerName(m.ziel) || f.vonName || '', quelle: this.rechnerName(m.quelle) || f.vonName || '', pfad: this.wechsel.zielVorgabe(m.projekt, m.name) ?? t('wechsel.frage.ohneOrdner') })
        : t('wechsel.frage.befehl', { von: f.befehl?.sitzung ? this.sitzungen.get(f.befehl.sitzung)?.titel ?? f.befehl.wer : t('heimat.vonTerminal'), projekte: name, nach: f.befehl?.nach === 'hier' ? t('heimat.dieserRechner', { name: rechner().name }) : f.befehl?.nach ?? '',
          // Quelle und Zielordner gehören in die Frage: wer zustimmt, sieht, woher und wohin kopiert wird (auch bei --ziel aus einer Session).
          woher: !f.befehl?.von ? t('wechsel.frage.befehlWoher') : f.befehl.von === 'hier' ? t('heimat.dieserRechner', { name: rechner().name }) : f.befehl.von,
          ordner: f.befehl?.ziel ?? t('wechsel.frage.befehlOrdner') })
      out.push({ art: 'heimat', projektId: m ? this.projektMitKennung(m.projekt)?.id ?? '' : '', projekt: name, kennung: f.id, titel: t('wechsel.frage.titel', { projekt: name }), text, zeit: f.zeit })
    }
    for (const p of this.projekte.liste()) {
      // Ein Projekt, dessen Heimat anderswo ist, meldet seine Heimat; die Kopie hier zeigt nichts davon (R-63).
      // Ein Werkzeug (R-74) meldet hier nur, dass ein Dienst auf Bestätigung wartet: benutzt wird es an jedem Rechner.
      // Ein Werkzeug zum Benutzen (R-101) meldet dazu, was seine Nutz-Sessions im Zustand des Decks festhalten.
      if (this.heimatSperre(p) && !this.nurNutzen(p)) {
        if (!this.nutzSperre(p) && p.hatCoop) out.push(...this.dienstPosten(p))
        continue
      }
      const ab = this.ablage(p)
      for (const s of this.sitzungen.liste(p.id)) {
        if (s.achtung) out.push({ art: 'sitzung', projektId: p.id, projekt: p.name, kennung: s.id, sitzung: s.id, titel: s.titel, text: t(s.achtung === 'fertig' ? 'eingang.fertig' : 'eingang.wartet'), zeit: new Date(s.aktiv).toISOString() })
        const n = this.sitzungen.schlangenlaenge(s.id)
        if (n) out.push({ art: 'schlange', projektId: p.id, projekt: p.name, kennung: `q:${s.id}`, sitzung: s.id, titel: s.titel, text: t(n === 1 ? 'eingang.schlange.eins' : 'eingang.schlange.viele', { n }), zeit: new Date().toISOString() })
      }
      if (!p.hatCoop) continue
      for (const f0 of pk.fragen(ab)) {
        if (f0.antwort || f0.erledigt) continue
        // Eine Frage nach einer Einstellung zeigt, was im Speicher wartet, nicht was in der Datei steht: die kann eine Session ändern.
        const f = this.einstellungsFrage(p, f0)
        out.push({ art: 'frage', projektId: p.id, projekt: p.name, kennung: f.id, titel: f.titel, text: f.text, zeit: f.zeit, frage: f, sitzung: f.von })
      }
      out.push(...this.dienstPosten(p))
      for (const a of pk.anfragen(ab)) {
        if (a.status === 'offen' && a.von !== 'handy') out.push({ art: 'anfrage', projektId: p.id, projekt: p.name, kennung: a.id, titel: a.titel, text: t('eingang.anfrage', { adresse: this.mobilAdresse() }), zeit: a.zeit, sitzung: a.von })
        // Geliefert, aber von niemandem abgeholt: keine Session lief. Die Frist des wartenden Befehls zählt noch nicht dazu.
        else if (a.status === 'geliefert' && a.antwort && !a.abgeholt && !a.gesehen && Date.now() - Date.parse(a.antwort.zeit) > this.abholFrist * 1.25) out.push({ art: 'lieferung', projektId: p.id, projekt: p.name, kennung: a.id, titel: a.titel, text: ((md) => (ab === p.pfad ? path.relative(p.pfad, md) : md))(path.join(pk.anfrageOrdner(ab, a.id), 'lieferung.md')), zeit: a.antwort.zeit })
      }
      for (const h of pk.hinweise(ab)) {
        if (!h.gesehen) out.push({ art: 'hinweis', projektId: p.id, projekt: p.name, kennung: h.id, titel: kurz(h.text, 80), text: h.text, zeit: h.zeit, artefakt: h.artefakt, ref: h.ref, sitzung: h.von })
      }
    }
    return out.sort((a, b) => b.zeit.localeCompare(a.zeit))
  }

  /** Ein Dienst, den das Projekt allen anbieten will, wartet auf die Bestätigung: sonst sucht man den Knopf dafür. */
  private dienstPosten(p: Projekt): EingangPosten[] {
    return this.projekte.datei(p).dienste
      .filter((d) => d.gemeinsam && !this.projekte.dienstAus(p, d) && !this.projekte.dienstFreigegeben(p, d))
      .map((d) => ({ art: 'dienst' as const, projektId: p.id, projekt: p.name, kennung: `dienst:${d.name}`, titel: kurz(d.name.replace(/\s+/g, ' '), 60), text: t('eingang.dienst'), zeit: new Date().toISOString() }))
  }

  /** Titel, Text und Optionen einer Frage nach Einstellungen aus dem Speicher des Decks; andere Fragen bleiben, wie sie sind. */
  einstellungsFrage(p: Projekt, f: pk.Frage): pk.Frage {
    const a = this.einstellungOffen.get(`${p.id}:${f.id}`)
    if (a) return { ...f, ...einst.frageText(a, this.sitzungen.get(a.sitzung ?? '')?.titel ?? a.von), einstellung: true }
    if (f.einstellung) return { ...f, titel: t('einst.frageAlt'), text: t('einst.abgelaufen'), optionen: [] }
    return f
  }

  // --- Suche (QL-09, UI-05) ----------------------------------------------

  /**
   * Sucht über Projekte, Sessions, Artefakte, Roadmap-Punkte, Übergaben und Rückmeldungen. Jedes Wort
   * muss vorkommen; Treffer im Titel stehen vor Treffern im Text, das eigene Projekt vor den anderen.
   * Was eine Session ausgegeben hat, durchsucht das Deck nicht: es hält davon nichts fest (SE-09 gestrichen).
   * Das Wesentliche steht in Worten in den Übergaben (R-93).
   */
  suche(frage: string, hier?: string, grenze = 40): Treffer[] {
    const worte = frage.toLowerCase().split(/\s+/).filter(Boolean)
    if (!worte.length) return []
    const funde: { t: Treffer; rang: number }[] = []
    const pruefe = (t: Treffer) => {
      const titel = `${t.kennung.startsWith('R-') ? t.kennung + ' ' : ''}${t.titel}`.toLowerCase()
      const alles = `${titel} ${(t.text ?? '').toLowerCase()}`
      if (!worte.every((w) => alles.includes(w))) return
      const imTitel = worte.every((w) => titel.includes(w))
      funde.push({ t: { ...t, text: t.text ? kurz(t.text.replace(/\s+/g, ' '), 140) : undefined }, rang: (imTitel ? 0 : 2) + (t.projektId === hier ? 0 : 1) })
    }
    for (const p of this.projekte.liste()) {
      if (this.heimatSperre(p)) continue
      pruefe({ art: 'projekt', projektId: p.id, projekt: p.name, kennung: p.id, titel: p.name, text: p.pfad })
      for (const s of this.sitzungen.liste(p.id)) {
        pruefe({ art: 'sitzung', projektId: p.id, projekt: p.name, kennung: s.id, titel: s.titel, text: [s.zweck, s.ergebnis, s.roadmap?.punkt].filter(Boolean).join(' — ') })
      }
      if (!p.hatCoop) continue
      for (const a of this.projekte.artefakte(p)) {
        pruefe({ art: 'artefakt', projektId: p.id, projekt: p.name, kennung: a.id, titel: a.titel, text: a.typ, artefakt: a.id })
        const datei = this.projekte.datenPfad(p, a)
        if (a.typ === 'uebergabe') {
          const d = readJson<{ eintraege?: { id?: string; zeit?: string; von?: string; stand?: string; offen?: string[]; naechster?: string }[] }>(datei ?? '', {})
          for (const e of Array.isArray(d.eintraege) ? d.eintraege : []) {
            if (!e || typeof e.id !== 'string' || typeof e.stand !== 'string') continue
            const offen = Array.isArray(e.offen) ? e.offen.filter((x) => typeof x === 'string') : []
            pruefe({ art: 'uebergabe', projektId: p.id, projekt: p.name, kennung: e.id, titel: `${e.id} ${kurz(e.stand.replace(/\s+/g, ' '), 90)}`,
              text: [e.stand, ...offen, e.naechster, e.von].filter(Boolean).join(' — '), artefakt: a.id, ref: `uebergabe:${e.id}` })
          }
          continue
        }
        if (a.typ !== 'roadmap') continue
        const r = rm.normalisieren(datei ? readJson(datei, {}) : {})
        for (const x of r.punkte) {
          pruefe({ art: 'punkt', projektId: p.id, projekt: p.name, kennung: x.id, titel: x.titel, text: [x.status, x.beschreibung, ...(x.abnahme ?? [])].filter(Boolean).join(' — '), artefakt: a.id, ref: `roadmap:${x.id}` })
        }
      }
      for (const r of pk.rueckmeldungen(p.pfad)) {
        const text = [r.notiz, ...r.marken.map((m) => m.text), r.erledigt?.notiz].filter(Boolean).join(' — ')
        pruefe({ art: 'rueckmeldung', projektId: p.id, projekt: p.name, kennung: r.id, titel: r.artefakt ? t('rm.nameZu', { titel: r.artefakt.titel }) : t('rm.name'), text: `${r.status} — ${text}`, artefakt: r.artefakt?.id, ref: `rueckmeldung:${r.id}` })
      }
    }
    return funde.sort((a, b) => a.rang - b.rang).slice(0, grenze).map((f) => f.t)
  }

  // --- Dienste (PS-11, SI-07) --------------------------------------------

  /** Dienste, die dieser Kern gestartet oder übernommen hat (Projekt und Name). Sie überleben sein Ende (R-84). */
  eigeneDienste(): string[] {
    return [...this.dienstProzesse.keys()].map((k) => { const [pid, ...name] = k.split(':'); return `${name.join(':')} (${this.projekte.get(pid)?.name ?? pid})` })
  }

  async dienste(pid: string): Promise<DienstZustand[]> {
    const p = this.projektZumNutzen(pid)
    this.uebernommenePruefen()
    const ds = this.projekte.datei(p).dienste
    return Promise.all(ds.map(async (d): Promise<DienstZustand> => {
      const key = `${p.id}:${d.name}`
      const laeuft = await erreichbar(d.url)
      const freigegeben = this.projekte.dienstFreigegeben(p, d)
      const vonUns = this.dienstProzesse.has(key)
      const fehler = this.dienstFehler.get(key)
      // Aus gilt je Rechner (R-74): die Schaltung hier, sonst `aus` der Projektdatei als Vorgabe.
      const aus = this.projekte.dienstAus(p, d)
      // Ohne Befehl startet ein Dienst außerhalb des Decks (eine eigene App, ein anderer Rechner): das Deck öffnet ihn nur.
      const zustand: DienstZustand['zustand'] = laeuft ? 'laeuft' : vonUns ? 'startet' : aus ? 'aus' : fehler ? 'fehler' : !d.start.trim() ? 'aussen' : freigegeben ? 'steht' : 'unbestaetigt'
      return {
        name: d.name, url: d.url, start: d.start, gemeinsam: !!d.gemeinsam, zweck: d.zweck ?? '', hilfe: d.hilfe ?? '', kennung: this.projekte.dienstKennung(p, d),
        laeuft, freigegeben, vonUns, aus, zustand, ...(fehler && zustand === 'fehler' ? { fehler } : {}),
      }
    }))
  }

  /**
   * Dienste, die allen Projekten offenstehen: von einem Projekt als gemeinsam hinterlegt und vom Menschen bestätigt.
   * Ohne Bestätigung nennt kein Briefing sie: was ein Projekt über sich schreibt, ist fremder Inhalt (V10).
   * Ein deaktivierter Dienst (R-80) fehlt hier.
   */
  gemeinsameDienste(): { projekt: Projekt; dienst: Dienst }[] {
    const aus: { projekt: Projekt; dienst: Dienst }[] = []
    for (const p of this.projekte.liste()) {
      // Ein Werkzeug bietet seine Dienste an jedem Rechner an (R-74), sonst nur die Heimat des Projekts.
      if (!p.hatCoop || this.nutzSperre(p)) continue
      for (const d of this.projekte.datei(p).dienste) if (d.gemeinsam && !this.projekte.dienstAus(p, d) && this.projekte.dienstFreigegeben(p, d)) aus.push({ projekt: p, dienst: d })
    }
    return aus
  }

  /**
   * Hinterlegt einen Dienst oder ändert ihn. Mit `alt` wird der Dienst dieses Namens geändert (auch umbenannt) und
   * behält seinen Platz und seinen Schalter `aus`; ohne ersetzt ein gleichnamiger den bisherigen, wie vor R-80.
   */
  dienstSpeichern(pid: string, d: Dienst, alt?: string): void {
    const p = this.projekt(pid)
    const datei = this.projekte.datei(p)
    const zeile = (s: string | undefined, n: number) => kurz((s ?? '').replace(/\s+/g, ' ').trim(), n) || undefined
    const bisher = datei.dienste.findIndex((x) => x.name === (alt ?? d.name))
    if (alt !== undefined && bisher < 0) throw new Error(t('dienst.fehlt', { name: kurz(alt, 60) }))
    if (alt !== undefined && alt !== d.name && datei.dienste.some((x) => x.name === d.name)) throw new Error(t('dienst.nameVergeben', { name: kurz(d.name, 60) }))
    // Zweck und Hilfe-Adresse stehen im Briefing: bei einem gemeinsamen Dienst in jedem, sonst nur in dem des eigenen Projekts.
    const zweck = zeile(d.zweck, 200)
    const hilfe = /^https?:\/\/\S+$/.test(d.hilfe?.trim() ?? '') ? d.hilfe!.trim() : undefined
    const aus = bisher >= 0 && datei.dienste[bisher].aus
    d = { name: d.name, start: d.start, url: d.url, ...(d.gemeinsam ? { gemeinsam: true } : {}), ...(zweck ? { zweck } : {}), ...(hilfe ? { hilfe } : {}), ...(aus ? { aus: true } : {}) }
    if (bisher >= 0) datei.dienste = datei.dienste.map((x, i) => (i === bisher ? d : x)).filter((x, i) => i === bisher || x.name !== d.name)
    else datei.dienste = [...datei.dienste, d]
    this.projekte.dateiSchreiben(p, datei)
    // Ein umbenannter Dienst behält seinen Prozess und seine Ausgabe.
    if (alt !== undefined && alt !== d.name) {
      const [vorher, nachher] = [`${p.id}:${alt}`, `${p.id}:${d.name}`]
      const lauf = this.dienstProzesse.get(vorher)
      if (lauf) { this.dienstProzesse.delete(vorher); lauf.name = d.name; this.dienstProzesse.set(nachher, lauf); this.dienstLaeufeSchreiben() }
      this.dienstFehler.delete(vorher)
      try { fs.renameSync(this.dienstLog(p, alt), this.dienstLog(p, d.name)) } catch { /* keine Ausgabe */ }
      if (this.projekte.dienstSchaltung(p, alt)) this.projekte.dienstSchalten(p, alt, null, d.name)
    }
    this.emit('eingang')
    this.emit('dienste', p.id)
  }

  /** Wohin die Ausgabe eines Dienstes geht: in den Zustandsordner, nicht ins Projekt. */
  private dienstLog(p: Projekt, name: string): string {
    return path.join(RUNS, 'dienste', `${p.id}-${name.replace(/[^a-z0-9]+/gi, '-')}.log`)
  }

  private dienstFinden(p: Projekt, name: string): Dienst {
    const d = this.projekte.datei(p).dienste.find((x) => x.name === name)
    if (!d) throw new Error(t('dienst.fehlt', { name: kurz(String(name), 60) }))
    return d
  }

  /**
   * Startet einen Dienst. Mit `freigeben` bestätigt der Mensch ihn dabei; `gesehen` ist die Kennung dessen,
   * was ihm gezeigt wurde. Hat das Projekt die Angaben inzwischen geändert, gilt die Bestätigung nicht.
   * Ein deaktivierter Dienst startet nicht (R-80).
   */
  async dienstStarten(pid: string, name: string, freigeben = false, gesehen?: string): Promise<DienstZustand[]> {
    const p = this.projektZumNutzen(pid)
    const d = this.dienstBereit(p, name, freigeben, gesehen)
    if (!(await erreichbar(d.url)) && d.start.trim()) {
      const log = this.dienstLog(p, d.name)
      ensureDir(path.dirname(log))
      const out = fs.openSync(log, 'a')
      // Eine eigene Prozessgruppe: Stoppen trifft dann auch, was der Befehl unter der Shell startet (R-80).
      const gruppe = process.platform !== 'win32'
      const proc = spawn(anmeldeShell(process.platform, process.env), ['-lc', d.start], { cwd: p.pfad, env: { ...process.env, PATH: enhancedPath() }, stdio: ['ignore', out, out], detached: gruppe })
      fs.closeSync(out)
      const key = `${p.id}:${d.name}`
      this.dienstFehler.delete(key)
      // Startzeit und Gruppe gleich jetzt: damit erkennt ein späterer Kern ihn wieder (R-84).
      const kennung = gruppe && proc.pid ? dl.prozessKennung(proc.pid) : null
      const lauf = dienstLauf({ projekt: p.id, name: d.name, pid: proc.pid ?? 0, pgid: gruppe ? (kennung?.pgid ?? proc.pid ?? 0) : 0, start: kennung?.start ?? '', seit: new Date().toISOString() }, proc)
      this.dienstProzesse.set(key, lauf)
      this.dienstLaeufeSchreiben()
      proc.on('exit', (code, signal) => this.dienstEndet(lauf, signal ? t('dienst.endeSignal', { signal }) : t('dienst.endeCode', { code: code ?? '?' })))
      proc.on('error', () => undefined)
      for (let i = 0; i < 40 && !lauf.beendet && !(await erreichbar(d.url)); i++) await new Promise((r) => setTimeout(r, 250))
    }
    this.emit('dienste', p.id)
    return this.dienste(pid)
  }

  /** Der Dienst, wenn er starten darf: hinterlegt, nicht deaktiviert, bestätigt (mit `freigeben` jetzt). */
  private dienstBereit(p: Projekt, name: string, freigeben: boolean, gesehen?: string): Dienst {
    const d = this.dienstFinden(p, name)
    if (this.projekte.dienstAus(p, d)) throw new Error(t('dienst.aus', { name: kurz(name, 60) }))
    if (freigeben) {
      if (gesehen !== this.projekte.dienstKennung(p, d)) throw new Error(t('dienst.geaendert', { name: kurz(name, 60) }))
      this.projekte.dienstFreigeben(p, d)
      this.emit('eingang')
    }
    if (!this.projekte.dienstFreigegeben(p, d)) throw new Error(t('dienst.unbestaetigt'))
    return d
  }

  /**
   * Hält einen Dienst an, den dieses Deck gestartet hat, samt allem, was sein Befehl startete (Prozessgruppe).
   * Einen, den jemand anderes startete, hält es nicht an: es weiß nicht, wem er gehört.
   */
  async dienstStoppen(pid: string, name: string): Promise<DienstZustand[]> {
    const p = this.projektZumNutzen(pid)
    const d = this.dienstFinden(p, name)
    await this.dienstAnhalten(p, d, true)
    this.emit('dienste', p.id)
    return this.dienste(pid)
  }

  /** Anhalten und wieder starten; ein geänderter Befehl braucht wie beim Start eine neue Bestätigung (`freigeben`, `gesehen`). */
  async dienstNeustarten(pid: string, name: string, freigeben = false, gesehen?: string): Promise<DienstZustand[]> {
    const p = this.projektZumNutzen(pid)
    const vorab = this.dienstFinden(p, name)
    this.uebernommenePruefen()
    if (!this.dienstProzesse.has(`${p.id}:${vorab.name}`) && (await erreichbar(vorab.url))) throw new Error(t('dienst.nichtVonUns', { name: kurz(vorab.name, 60) }))
    const d = this.dienstBereit(p, name, freigeben, gesehen)
    await this.dienstAnhalten(p, d, true)
    return this.dienstStarten(pid, name)
  }

  /**
   * Deaktivieren (`an` falsch) hält einen laufenden Dienst des Decks auch an; Aktivieren startet nichts.
   * Gilt an diesem Rechner (R-74): geschrieben wird der Zustand hier, nie die Projektdatei. So läuft die Druckschlange
   * am Rechner mit dem Drucker und bleibt am anderen aus, und ein Werkzeug lässt sich auch dort schalten, wo seine
   * Entwicklungs-Heimat nicht ist. Ein `aus` aus einer älteren Projektdatei bleibt dort stehen und gilt weiter als
   * Vorgabe für Rechner, die nicht selbst geschaltet haben.
   */
  async dienstAktiv(pid: string, name: string, an: boolean): Promise<DienstZustand[]> {
    const p = this.projektZumNutzen(pid)
    const d = this.dienstFinden(p, name)
    this.projekte.dienstSchalten(p, d.name, an)
    if (!an) { await this.dienstAnhalten(p, d, false); this.dienstFehler.delete(`${p.id}:${d.name}`) }
    this.emit('eingang')
    this.emit('dienste', p.id)
    return this.dienste(pid)
  }

  /** Entfernt einen Dienst aus dem Projekt: hält ihn an, vergisst seine Bestätigung und seine Ausgabe. */
  async dienstEntfernen(pid: string, name: string): Promise<DienstZustand[]> {
    const p = this.projekt(pid)
    const d = this.dienstFinden(p, name)
    await this.dienstAnhalten(p, d, false)
    const datei = this.projekte.datei(p)
    datei.dienste = datei.dienste.filter((x) => x.name !== d.name)
    this.projekte.dateiSchreiben(p, datei)
    this.projekte.dienstFreigabeVergessen(p, d, datei.dienste)
    // Entfernen gilt für alle (aus der Projektdatei); die Schaltung hier hängt an nichts mehr.
    if (this.projekte.dienstSchaltung(p, d.name)) this.projekte.dienstSchalten(p, d.name, null)
    this.dienstFehler.delete(`${p.id}:${d.name}`)
    try { fs.unlinkSync(this.dienstLog(p, d.name)) } catch { /* keine Ausgabe */ }
    this.emit('eingang')
    this.emit('dienste', p.id)
    return this.dienste(pid)
  }

  /**
   * Das Ende der Ausgabe eines Dienstes, wie sein Befehl sie schrieb, als reiner Text: ohne Farbcodes und Steuerzeichen.
   * Der Inhalt kommt aus dem Projekt (V10) und wird nur angezeigt.
   */
  async dienstAusgabe(pid: string, name: string): Promise<{ text: string; zeit: string | null; gekuerzt: boolean }> {
    const p = this.projektZumNutzen(pid)
    const d = this.dienstFinden(p, name)
    const datei = this.dienstLog(p, d.name)
    let fd: number
    try { fd = fs.openSync(datei, 'r') } catch { return { text: '', zeit: null, gekuerzt: false } }
    try {
      const st = fs.fstatSync(fd)
      const n = Math.min(st.size, DIENST_AUSGABE_BYTES)
      const buf = Buffer.alloc(n)
      fs.readSync(fd, buf, 0, n, st.size - n)
      let zeilen = reinerText(buf.toString('utf-8')).split('\n')
      // Abgeschnitten: die erste Zeile ist nur ein Rest.
      let gekuerzt = st.size > n
      if (gekuerzt) zeilen = zeilen.slice(1)
      if (zeilen.length > DIENST_AUSGABE_ZEILEN) { zeilen = zeilen.slice(-DIENST_AUSGABE_ZEILEN); gekuerzt = true }
      return { text: zeilen.join('\n'), zeit: st.mtime.toISOString(), gekuerzt }
    } finally { fs.closeSync(fd) }
  }

  /**
   * Hält den Prozess eines Dienstes an, wenn dieses Deck ihn gestartet hat: erst freundlich, nach einer Frist hart,
   * jeweils die ganze Gruppe. `streng`: einen laufenden Dienst, den jemand anderes startete, meldet es als Fehler.
   */
  private async dienstAnhalten(p: Projekt, d: Dienst, streng: boolean): Promise<void> {
    const key = `${p.id}:${d.name}`
    this.uebernommenePruefen()
    const lauf = this.dienstProzesse.get(key)
    if (!lauf) {
      if (streng && (await erreichbar(d.url))) throw new Error(t('dienst.nichtVonUns', { name: kurz(d.name, 60) }))
      return
    }
    this.dienstGestoppt.add(lauf)
    this.dienstFehler.delete(key)
    // Übernommen (R-84): erst prüfen, dass die PID noch demselben Prozess gehört. Sonst nichts anfassen, nur vergessen.
    if (!lauf.kind && !dl.gehoertNoch(lauf)) {
      this.dienstEndet(lauf, '')
      if (streng && (await erreichbar(d.url))) throw new Error(t('dienst.nichtVonUns', { name: kurz(d.name, 60) }))
      return
    }
    const frist = (ms: number) => this.dienstEndeAbwarten(lauf, ms)
    dienstSignal(lauf, 'SIGTERM')
    if (!(await frist(DIENST_FRIST_MS))) { dienstSignal(lauf, 'SIGKILL'); await frist(1000) }
    // Andere Prozesse der Gruppe können den Port noch kurz halten.
    for (let i = 0; i < 20 && (await erreichbar(d.url)); i++) await new Promise((r) => setTimeout(r, 100))
  }

  // --- Dienste über das Ende des Kerns hinweg (R-84) ------------------------

  /**
   * Übernimmt die Dienste, die ein früherer Kern gestartet hat (`dienst-prozesse.json`). Gehört eine PID nicht mehr
   * demselben Prozess (anderer Start, andere Gruppe) oder ist er weg, bleibt alles unberührt und der Eintrag fällt weg;
   * der Dienst zeigt dann, dass er endete.
   */
  private dienstUebernehmen(): void {
    if (process.platform === 'win32') return
    for (const e of dl.laeufeLesen()) {
      const key = `${e.projekt}:${e.name}`
      if (this.dienstProzesse.has(key)) continue
      if (!dl.gehoertNoch(e)) { this.dienstFehler.set(key, t('dienst.endeOhneKern')); continue }
      this.dienstProzesse.set(key, dienstLauf(e))
    }
    this.dienstLaeufeSchreiben()
    this.dienstWacheStellen()
  }

  /**
   * Ohne eigenen Kindprozess gibt es kein Ereignis zum Ende: Übernommene prüft das Deck bei jeder Abfrage und, solange es
   * welche gibt, alle paar Sekunden. Billig (Signal 0); die Startzeit prüft es erst, bevor es ein Signal schickt.
   */
  private uebernommenePruefen(): void {
    for (const l of [...this.dienstProzesse.values()]) if (!l.kind && !dl.lebt(l.pid)) this.dienstEndet(l, t('dienst.endeUnbekannt'))
  }

  private dienstWacheStellen(): void {
    const noetig = [...this.dienstProzesse.values()].some((l) => !l.kind)
    if (noetig && !this.dienstWache) {
      this.dienstWache = setInterval(() => this.uebernommenePruefen(), DIENST_WACHE_MS)
      this.dienstWache.unref?.()
    } else if (!noetig && this.dienstWache) { clearInterval(this.dienstWache); this.dienstWache = null }
  }

  /** Ein Dienst endete: vergessen, und wenn ihn niemand anhielt, mit `grund` als Fehler zeigen. */
  private dienstEndet(l: DienstLauf, grund: string): void {
    if (l.beendet) return
    l.beendet = true
    l.fertig()
    // Unter dem Namen, den er jetzt trägt: umbenannt bleibt er derselbe Prozess.
    const k = [...this.dienstProzesse].find(([, v]) => v === l)?.[0]
    if (k) { this.dienstProzesse.delete(k); this.dienstLaeufeSchreiben(); this.dienstWacheStellen() }
    if (!this.dienstGestoppt.delete(l) && k && grund) this.dienstFehler.set(k, grund)
    this.emit('dienste', l.projekt)
  }

  /** Wartet höchstens `ms`, bis der Dienst endet; ein übernommener wird dazu alle 100 ms geprüft. */
  private async dienstEndeAbwarten(l: DienstLauf, ms: number): Promise<boolean> {
    if (l.kind) {
      if (l.kind.exitCode !== null || l.kind.signalCode !== null) return true
      return Promise.race([l.ende.then(() => true), new Promise<boolean>((ja) => setTimeout(() => ja(false), ms))])
    }
    for (const bis = Date.now() + ms; Date.now() < bis; await new Promise((r) => setTimeout(r, 100))) {
      if (!dl.lebt(l.pid)) { this.dienstEndet(l, ''); return true }
    }
    return false
  }

  /** Schreibt, welche Dienste dieses Deck gestartet hat; nur die, die ein späterer Kern sicher wiedererkennt. */
  private dienstLaeufeSchreiben(): void {
    if (process.platform === 'win32') return
    try { dl.laeufeSchreiben([...this.dienstProzesse.values()].filter((l) => l.pgid > 1 && l.start)) } catch { /* Zustandsordner nicht schreibbar */ }
  }

  // --- Web-Sessions (R-100) -----------------------------------------------

  /**
   * Für den Connector einer Web-App, als JSON. `liste`: offene Web-Sessions in Projekten, deren Heimat hier ist; nur sie
   * gibt der Connector frei. Mit einer Session (`COOP_SITZUNG`): `briefing` liefert ihr Briefing, `abholen` meldet einen
   * Aufruf (die Session arbeitet) und gibt, was das Deck ihr zustellen wollte, einmal heraus.
   */
  private webBefehl(was: string, s: Sitzung | undefined): string {
    if (was === 'liste') {
      return JSON.stringify(this.sitzungen.liste().filter((x) => x.art === 'web' && x.zustand !== 'beendet').flatMap((x) => {
        const p = this.projekte.get(x.projektId)
        if (!p || this.heimatSperre(p)) return []
        return [{ sitzung: x.id, titel: x.titel, vorlage: x.web?.vorlage, projekt: p.name, projektId: p.id, pfad: p.pfad, zustand: x.zustand, aktiv: x.aktiv, roadmap: x.roadmap?.punkt }]
      }))
    }
    if (!s || s.art !== 'web' || s.zustand === 'beendet') throw new Error(t('fehler.keineWebSitzung'))
    if (was === 'briefing') return JSON.stringify({ briefing: this.sitzungen.webBriefing(s.id) })
    if (was === 'abholen') {
      this.sitzungen.ereignis(s.id, 'arbeitet')
      return JSON.stringify({ nachrichten: this.sitzungen.abholen(s.id) })
    }
    throw new Error(t('befehl.unbekannt', { was: `_web ${was}` }))
  }

  // --- Befehle der Kommandozeile (CP-09, AG-03) --------------------------

  async befehl(argv: string[], kontext: { projektPfad?: string; sitzung?: string }): Promise<{ code: number; aus: string; warteAuf?: string; wechselFrage?: string }> {
    try {
      return await this.befehlAusfuehren(argv, kontext)
    } catch (err) {
      return { code: 1, aus: t('befehl.fehler', { text: (err as Error).message }) }
    }
  }

  private async befehlAusfuehren(argv: string[], kontext: { projektPfad?: string; sitzung?: string }): Promise<{ code: number; aus: string; warteAuf?: string; wechselFrage?: string }> {
    const { pos, flag, alle } = argumente(argv)
    const [was, ...rest] = pos
    const ok = (aus: string) => ({ code: 0, aus })
    if (!was || was === 'hilfe' || was === 'help') return ok(t('befehl.hilfe'))

    // Für `coop kern status`: Lage des Kernprozesses als JSON, ohne Projekt.
    if (was === '_kern') return ok(JSON.stringify(this.kernInfo?.() ?? {}))
    // Aktualisierung (R-99): ohne Projekt. Die Quelle setzt nur `coop einstellung` (heikel) oder das Fenster.
    if (was === 'aktualisierung') {
      if (!this.aktualisierungWeg) throw new Error(t('akt.nurMacApp'))
      return this.aktualisierungWeg.befehl(rest)
    }
    const s = kontext.sitzung ? this.sitzungen.get(kontext.sitzung) : undefined
    if (was === '_web') return ok(this.webBefehl(rest[0] ?? '', s))
    if (was === '_ereignis') {
      let antwort = ''
      if (s) {
        const beginn = rest[0] === 'beginn'
        if (!beginn) this.sitzungen.ereignis(s.id, rest[0] ?? '')
        const art = ub.ART_ZU_EREIGNIS[rest[0] ?? '']
        if (art) {
          ub.protokollieren({ projekt: s.projektId, sitzung: s.id, cli: s.cli, gespraech: /^[0-9a-f-]{8,64}$/i.test(flag('cli-session') ?? '') ? flag('cli-session') : s.cliSessionId, art, ...(art === 'freigabe' ? { werkzeug: flag('werkzeug'), was: flag('was') } : {}) }, this.unterbrechungenDatei)
        }
        if (rest[0] === 'arbeitet') this.fragenImGespraechGeklaert(s)
        if (beginn || rest[0] === 'arbeitet') {
          this.sitzungen.cliAbgleich(s.id, { sessionId: flag('cli-session'), titel: flag('cli-titel') })
          // Die Ausgabe des Hooks ist der Rückweg zur CLI: hier nennt das Deck ihr den Namen des Reiters.
          const titel = this.sitzungen.titelFuerCli(s.id)
          if (titel) antwort = JSON.stringify({ hookSpecificOutput: { hookEventName: beginn ? 'SessionStart' : 'UserPromptSubmit', sessionTitle: titel } })
        }
        if (rest[0] === 'ruhig') { const q = this.projekte.get(s.projektId); if (q) this.inhaltNachZugPlanen(q) }
      }
      return ok(antwort)
    }
    // Eine Session arbeitet in ihrem Projekt; nennt sie eine, die es nicht gibt, fällt das nicht auf den Ordner zurück.
    // Ohne Session gilt nur ein Projekt, das das Deck schon kennt, oder ein Ordner darin: `coop` nimmt keinen Ordner
    // von selbst auf, sonst machte eine Session ohne `sitzung` jeden Ordner zum Projekt (R-97). Aufnehmen tut der Mensch.
    if (kontext.sitzung && !s) throw new Error(t('befehl.sitzungUnbekannt'))
    // Heimat wechseln (R-72): auch für Projekte, die hier nicht liegen, und für mehrere in einem Zug; das Projekt der
    // Session oder des Ordners ist nur die Vorgabe. Ein unbekannter Ordner wird dafür nicht als Projekt aufgenommen.
    if (was === 'projekt' && rest[0] === 'heimat' && (rest[1] === 'wechseln' || rest[1] === 'stand')) {
      if (!this.wechselWeg) throw new Error(t('heimat.ohneRechner'))
      const kp = s ? this.projekte.get(s.projektId) ?? undefined : kontext.projektPfad ? this.projekte.beiPfad(String(kontext.projektPfad)) ?? undefined : undefined
      return this.wechselWeg.befehl({ rest: rest.slice(1), flag, kontext: kp, sitzung: s?.id, von: s?.id ?? 'extern' })
    }
    const p = s ? this.projekte.get(s.projektId) : kontext.projektPfad ? this.projekte.beiPfad(kontext.projektPfad) : null
    if (!p && !s && kontext.projektPfad && this.projekte.vergessenIst(kontext.projektPfad)) throw new Error(t('befehl.projektVergessen'))
    if (!p && !s && kontext.projektPfad) throw new Error(t('befehl.keinProjektOrdner', { ordner: kontext.projektPfad }))
    if (!p) throw new Error(t('befehl.keinProjekt'))
    const von = s?.id ?? 'extern'
    // Liegt die Heimat anderswo (R-63), schreibt `coop` hier nichts und reicht nichts weiter: es sagt, wo sie ist.
    // Nur die Heimat selbst lässt sich hier ansehen und (mit Klick im Deck) festlegen.
    // Ein Werkzeug, dessen Entwicklungs-Heimat anderswo ist (R-74), lässt hier seine Dienste benutzen: coop dienst.
    // Seit R-101 auch, was eine Nutz-Session zum Arbeiten braucht (`NUTZ_BEFEHLE`): was dabei festgehalten wird, liegt
    // unter `ablage(p)` im Zustand des Decks. Was das Werkzeug ändert (Artefakte, Roadmap, eigene Übergabe,
    // Rückmeldungen, Aufräumen), bleibt gesperrt und nennt die Entwicklungs-Heimat.
    const sperre = this.heimatSperre(p)
    const nutzen = !!sperre && this.nurNutzen(p) && nutzBefehl(was, rest, flag('an'))
    if (sperre && !nutzen && !(was === 'projekt' && rest[0] === 'heimat') && !(was === 'dienst' && !this.nutzSperre(p))) {
      return { code: 1, aus: `${sperre}\n${t(this.nurNutzen(p) ? 'heimat.befehlHinweisWerkzeug' : 'heimat.befehlHinweis', { name: this.nurNutzen(p) ? this.entwicklungsHeimat(p) : '' })}` }
    }

    switch (was) {
      case 'artefakt': {
        if (rest[0] === 'neu') {
          const typ = rest[1] as ArtefaktTyp
          if (!this.projekte.typen().some((x) => x.id === typ)) throw new Error(t('befehl.typFehlt', { typ, typen: this.projekte.typen().map((x) => x.id).join(', ') }))
          if (!rest[2]) throw new Error(t('befehl.titelFehlt'))
          const a = this.neuesArtefakt(p.id, { typ, titel: rest[2], quelle: flag('quelle'), url: flag('url'), system: flag('system') })
          const d = this.projekte.datenPfad(p, a)
          return ok(`${t('befehl.angelegt', { id: a.id, typ: a.typ })}${d ? `\n${t('befehl.daten', { pfad: d })}` : ''}\n${this.projekte.anleitung(a.typ)}`)
        }
        if (rest[0] === 'loesen') {
          const a = this.projekte.artefakt(p, rest[1] ?? '')
          if (!a || a.typ !== 'designsystem') throw new Error(t('design.loesenAufruf'))
          this.designLoesen(p.id, a.id)
          return ok(t('design.geloest', { id: a.id }))
        }
        if (rest[0] === 'entfernen') {
          if (!rest[1]) throw new Error(t('hygiene.entfernenAufruf'))
          const r = this.artefaktEntfernen(p.id, rest[1])
          return ok(t('hygiene.entfernt', { id: rest[1], quelle: r.quelle ? t('hygiene.entferntQuelle', { datei: r.quelle }) : '' }))
        }
        if (rest[0] === 'import') {
          if (!rest[1] || !rest[2]) throw new Error(t('befehl.importAufruf'))
          const { artefakt, entfernt } = this.artefaktImportieren(p.id, { datei: path.isAbsolute(rest[1]) ? rest[1] : path.join(p.pfad, rest[1]), titel: rest[2], herkunft: flag('herkunft') })
          return ok(t('befehl.uebernommen', { id: artefakt.id }) + (entfernt.length ? t('befehl.entfernt', { liste: entfernt.join(', ') }) : ''))
        }
        const as = this.projekte.artefakte(p)
        if (!as.length) return ok(t('befehl.keineArtefakte', { typen: this.projekte.typen().map((x) => `${x.id} (${x.zweck})`).join('; ') }))
        return ok(as.map((a) => `${a.id}\t${a.typ}\t${a.titel}\t${this.projekte.datenPfad(p, a) ?? a.url ?? ''}`).join('\n'))
      }
      case 'zeigen': {
        if (!rest[0]) throw new Error(t('befehl.zeigenWas'))
        const z = this.zielAufloesen(p, rest[0])
        // Im Dateibrowser genügt die Zeile als Bezug: `--ref 12` meint die Datei, die gezeigt wird.
        const ref = flag('ref')
        this.emit('zeigen', { ...z, ref: ref && /^\d+$/.test(ref) && z.ref ? `${z.ref}:${ref}` : ref ?? z.ref, ...(s ? { sitzung: s.id, titel: s.titel } : {}) } satisfies Zeigen)
        return ok(t('befehl.geoeffnet', { ziel: rest[0] }))
      }
      case 'hinweis': {
        if (!rest[0]) throw new Error(t('befehl.hinweisText'))
        const h = pk.hinweisAnlegen(this.ablage(p), { von, text: rest[0], artefakt: flag('artefakt'), ref: flag('ref') })
        this.emit('hinweis', p.id, h)
        this.emit('eingang')
        return ok(t('befehl.hinweisGesetzt', { id: h.id }))
      }
      case 'frage': {
        if (rest[0] === 'zurueck' && rest[1]) {
          const f = pk.fragen(this.ablage(p)).find((x) => x.id === rest[1])
          if (!f) throw new Error(t('frage.fehlt', { id: rest[1] }))
          pk.frageErledigen(this.ablage(p), f.id, 'zurueckgezogen')
          this.einstellungOffen.delete(`${p.id}:${f.id}`)
          this.emit('eingang')
          return ok(t('befehl.frageZurueck', { id: f.id }))
        }
        if (!rest[0]) throw new Error(t('befehl.frageTitel'))
        const optionen = alle('option').map((o, i) => {
          const [oid, titel, beschreibung] = o.split('::')
          return titel ? { id: oid.trim(), titel: titel.trim(), beschreibung: beschreibung?.trim() } : { id: String.fromCharCode(65 + i), titel: oid.trim() }
        })
        const { frage, datei } = pk.frageAnlegen(this.ablage(p), { von, titel: rest[0], text: flag('text'), optionen, wartend: flag('warten') !== undefined })
        // Eine gewollte Entscheidung: im Protokoll eigens, damit sie bei der Auswertung nicht als Lücke zählt.
        if (s) ub.protokollieren({ projekt: p.id, sitzung: s.id, cli: s.cli, gespraech: s.cliSessionId, art: 'frage', frage: frage.id, wartend: flag('warten') !== undefined }, this.unterbrechungenDatei)
        this.emit('frage', p.id, frage)
        this.emit('eingang')
        return { code: 0, aus: t(flag('warten') !== undefined ? 'befehl.frageWartet' : 'befehl.frageGestellt', { id: frage.id }), warteAuf: flag('warten') !== undefined ? datei : undefined }
      }
      case 'aufraeumen': {
        if (rest[0] === 'erledigen') {
          const r = hy.erledigen(this.hygieneEingabe(p))
          this.emit('dateien', p.id, 'artefakte')
          return ok(t('hygiene.erledigt', r))
        }
        return ok(hy.alsText(hy.faellig(this.hygieneEingabe(p))))
      }
      case 'einstellung':
        return this.einstellungBefehl(p, s, von, rest, flag)
      case 'projekt': {
        if (rest[0] !== 'heimat') throw new Error(t('heimat.aufruf'))
        const ziel = rest[1]
        if (!ziel) return ok(this.heimatText(p))
        const mit = flag('mit')
        if ((ziel !== 'hier' && !NAME_MUSTER.test(ziel)) || (mit !== undefined && !NAME_MUSTER.test(mit))) throw new Error(t('heimat.aufruf'))
        if (ziel !== 'hier' && !p.kennung) throw new Error(t('heimat.ohneKennungDort', { projekt: p.name }))
        if (ziel !== 'hier' && this.sitzungen.liste(p.id).some((x) => x.zustand !== 'beendet')) throw new Error(t('heimat.sitzungenLaufen', { projekt: p.name }))
        // Heikel: Die Heimat bestimmt, welcher Kern schreibt. Sie gilt erst mit dem Klick im Fenster, und die Frage steht
        // nur im Speicher, nie unter `.coop/`: auch am Rechner, an dem das Projekt gerade gesperrt ist.
        const f = this.heimat.frageNeu({ art: 'befehl', projekt: p.kennung ?? '', name: p.name, heimat: '', gegenstelle: '', befehl: { ziel, mit, sitzung: s?.id, von, pid: p.id } })
        this.emit('eingang')
        void this.mitteilen(t('nachricht.frage'), t('heimat.frage.titel', { projekt: p.name }))
        return ok(t('heimat.wartetAufKlick', { id: f.id }))
      }
      case 'design': {
        if (rest[0] && rest[0] !== 'liste') throw new Error(t('design.aufruf'))
        if (!this.designOrdner().length) return ok(t('design.keinOrdner'))
        const hier = new Set(this.projekte.artefakte(p).map((a) => this.designZu(p, a)?.id).filter(Boolean))
        const liste = this.designsysteme()
        if (!liste.length) return ok(t('design.keine', { ordner: this.designOrdner().join(', ') }))
        return ok(liste.map((x) => `${x.id}\t${x.name}${x.version ? ` ${x.version}` : ''}\t${x.pfad}${hier.has(x.id) ? `\t${t('design.zugeordnet')}` : ''}`).join('\n'))
      }
      case 'inhalt': {
        if (rest[0] === 'neu') {
          const laeufe = await this.inhaltAuffrischen(p)
          return ok(laeufe.map((l) => t('befehl.inhaltNeu', { ordner: l.ordner, n: l.dateien, zeichen: l.zeichen, ms: l.ms, quelle: l.quelle, gekuerzt: l.gekuerzt ? t('befehl.inhaltGekuerzt') : '', datei: l.datei })).join('\n'))
        }
        return ok(this.inhaltsOrdner(p).map((o) => {
          const stand = inhalt.verzeichnisStand(o)
          return t('befehl.inhaltZeile', { ordner: o, datei: inhalt.verzeichnisPfad(o), stand: stand ? new Date(stand).toLocaleString() : t('befehl.inhaltFehlt') })
        }).join('\n'))
      }
      case 'dienst': {
        const eigene = this.projekte.datei(p).dienste.map((d) => ({ projekt: p, dienst: d }))
        // Eine Arbeit nutzt die Dienste ihres Werkzeugs (R-74), an diesem Rechner gestartet.
        const w = p.werkzeug ? this.projekte.get(p.werkzeug.id) : null
        const ausWerkzeug = w ? this.projekte.datei(w).dienste.map((d) => ({ projekt: w, dienst: d })) : []
        const alle = [...eigene, ...ausWerkzeug, ...this.gemeinsameDienste().filter((g) => g.projekt.id !== p.id && g.projekt.id !== w?.id)]
        if (rest[0] === 'starte' && rest[1]) {
          const g = alle.find((x) => x.dienst.name === rest[1])
          if (!g) throw new Error(t('dienst.fehlt', { name: rest[1] }))
          // Gestartet wird nur, was der Mensch am Deck schon bestätigt hat (SI-07); eine Session bestätigt nichts.
          const lage = (await this.dienstStarten(g.projekt.id, g.dienst.name, false)).find((x) => x.name === g.dienst.name)
          return ok(t(lage?.laeuft ? 'befehl.dienstLaeuft' : 'befehl.dienstStartetNicht', { name: g.dienst.name, adresse: g.dienst.url }))
        }
        if (!alle.length) return ok(t('befehl.keineDienste'))
        // Dieselbe Kürzung wie im Briefing: einzeilig, begrenzt, ohne Auszeichnung.
        const eins = (s: string | undefined, n: number) => kurz((s ?? '').replace(/[\s`]+/g, ' ').trim(), n)
        const zeilen = await Promise.all(alle.map(async (g) => `${eins(g.dienst.name, 60)}\t${(await erreichbar(g.dienst.url)) ? t('befehl.dienst.laeuft') : this.projekte.dienstAus(g.projekt, g.dienst) ? t('befehl.dienst.aus') : this.projekte.dienstFreigegeben(g.projekt, g.dienst) ? t('befehl.dienst.steht') : t('befehl.dienst.unbestaetigt')}\t${eins(g.dienst.url, 120)}\t${eins(g.dienst.hilfe, 160)}\t${eins(g.projekt.name, 60)}\t${eins(g.dienst.zweck, 200)}`))
        return ok(zeilen.join('\n'))
      }
      case 'sagen': {
        if (!rest[0]?.trim()) throw new Error(t('befehl.sagenAufruf'))
        return ok(this.sagen(s, rest[0]))
      }
      case 'melden': {
        if (!rest[0]?.trim()) throw new Error(t('befehl.meldenAufruf'))
        const r = await this.melden(p, s, rest[0])
        if (r.weg === 'telegram') return ok(t('befehl.gemeldetTelegram'))
        // Ohne Telegram und ohne Mitteilung kommt die Meldung nirgends an: das muss die Session erfahren.
        if (!r.gezeigt) return { code: 1, aus: r.fehler ? t('befehl.gemeldetNirgendsTelegram', { grund: r.fehler }) : t('befehl.gemeldetNirgends') }
        return ok(r.fehler ? t('befehl.gemeldetErsatz', { grund: r.fehler }) : t('befehl.gemeldetMitteilung'))
      }
      case 'anfordern': {
        if (!rest[0]) throw new Error(t('befehl.anfordernAufruf'))
        if (!this.mobilEinstellung().an) throw new Error(t('befehl.mobilAus'))
        const art = flag('art') ?? 'foto'
        if (art !== 'foto' && art !== 'ton' && art !== 'beides') throw new Error(t('befehl.anfordernArt'))
        const wartend = flag('warten') !== undefined
        const a = this.anfrageNeu(p, { von, titel: rest[0], text: flag('text'), art, wartend })
        return { code: 0, aus: t(wartend ? 'befehl.angefordertWartend' : 'befehl.angefordert', { id: a.id, name: nutzer(), adresse: this.mobilAdresse() }), warteAuf: wartend ? pk.anfrageDatei(this.ablage(p), a.id) : undefined }
      }
      case 'anfrage': {
        if (rest[0] === '_abgeholt' && rest[1]) {
          pk.anfrageAendern(this.ablage(p), rest[1], (a) => { a.abgeholt = true })
          return ok('')
        }
        if (rest[0] === 'erledigt' && rest[1]) {
          pk.anfrageAendern(this.ablage(p), rest[1], (a) => { a.status = 'erledigt' })
          this.emit('eingang')
          return ok(t('befehl.anfrageErledigt', { id: rest[1] }))
        }
        if (rest[0] === 'zeige' && rest[1]) {
          const a = pk.anfrage(this.ablage(p), rest[1])
          if (!a) throw new Error(t('anfrage.fehlt', { id: rest[1] }))
          return ok(a.antwort ? pk.anfrageAlsText(this.ablage(p), a) : t('befehl.anfrageOffen', { id: a.id }))
        }
        const as = pk.anfragen(this.ablage(p))
        return ok(as.length ? as.map((a) => `${a.id}\t${a.status}\t${a.dateien.length}\t${a.titel}`).join('\n') : t('befehl.keineAnfragen'))
      }
      case 'antwort': {
        const f = pk.fragen(this.ablage(p)).find((x) => x.id === rest[0])
        if (!f) throw new Error(t('frage.fehlt', { id: rest[0] }))
        return ok(f.antwort || f.erledigt ? pk.antwortAlsText(f) : t('befehl.unbeantwortet'))
      }
      case 'bild': {
        if (!this.bildgeber) throw new Error(t('befehl.bildOhneFenster'))
        // Dichte nur für dieses Bild (--dichte normal|kompakt); ohne die Angabe gilt die eingestellte.
        const bildDichte = (): Dichte | undefined => {
          const d = flag('dichte')
          if (d !== undefined && d !== 'normal' && d !== 'kompakt') throw new Error(t('befehl.bildDichte'))
          return d as Dichte | undefined
        }
        // Das Deck selbst: wer an der Oberfläche arbeitet, sieht so, was der Mensch sieht.
        if (flag('fenster') !== undefined) {
          if (!this.fensterbild) throw new Error(t('befehl.bildOhneFenster'))
          const ziel = path.join(this.ablage(p), '.coop', 'ansichten', `deck-${Date.now()}.png`)
          const zeige = flag('zeige')
          const thema = flag('thema')
          if (zeige && !FENSTER_ZEIGE.includes(zeige)) throw new Error(t('befehl.bildZeige', { liste: FENSTER_ZEIGE.join(', ') }))
          if (thema && !(THEMA_IDS as readonly string[]).includes(thema)) throw new Error(t('befehl.bildThema'))
          writeFileAtomic(ziel, await this.fensterbild({ zeige, thema, dichte: bildDichte() }))
          return ok(ziel)
        }
        if (!rest[0]) throw new Error(t('befehl.bildWovon'))
        const z = this.zielAufloesen(p, rest[0])
        const a = z.artefakt ? this.projekte.artefakt(p, z.artefakt) : null
        // Mit Bezug rendert die Seite an der Stelle: sie liest ihn aus dem Anker (der Dateibrowser öffnet so Datei und Zeile).
        const bref = flag('ref')
        const bezug = bref && /^\d+$/.test(bref) && z.ref ? `${z.ref}:${bref}` : bref ?? z.ref
        // Den Schlüssel der Seiten bekommt nur eine Adresse, die das Deck selbst baut (R-53): Artefakt oder Datei des Projekts.
        // Eine Adresse aus der Session (`coop bild http://…`, auch die eines Web-Artefakts) lädt ohne ihn und darf nicht aufs
        // Deck zeigen (R-96): sonst sähe die Session im Bild, was ihr Token nicht öffnet. Die Hülle lädt sie ohne Cookie.
        const anker = bezug ? `#${encodeURIComponent(bezug)}` : ''
        const vomDeck = a ? a.typ !== 'web' : !z.url
        const url = !vomDeck ? (a ? this.artefaktUrl(p, a) + anker : z.url!) : a ? this.mitToken(this.artefaktUrl(p, a) + anker) : this.mitToken(this.dateiUrl(p, z.datei!))
        if (!vomDeck && zeigtAufsDeck(url, this.port)) throw new Error(t('befehl.bildDeckAdresse'))
        // Die Bildausgabe lädt nur diesen Rechner, nichts aus dem Netz (V5, SI-04); ohne diesen Satz kam ERR_BLOCKED_BY_CLIENT.
        if (!vomDeck) { let h = ''; try { const u = new URL(url); h = /^https?:$/.test(u.protocol) ? u.hostname : '' } catch { /* loadURL meldet es */ } if (h && h !== '127.0.0.1' && h !== 'localhost' && h !== '[::1]') throw new Error(t('befehl.bildNurLokal', { host: h })) }
        // Ein dunkles Thema für dieses eine Bild: die Seite liest es beim Laden aus /lib/texte.js. Hell oder dunkel meldet das System.
        const dunkel = flag('thema')
        if (dunkel && !(DUNKLE_IDS as readonly string[]).includes(dunkel)) throw new Error(t('befehl.bildThemaSeite'))
        const vorher = { dunkel: this.dunkelThema, hell: this.hellThema, dichte: this.dichte }
        const dichte = bildDichte()
        if (dichte) this.dichte = dichte
        // Mit dem dunklen Thema wechselt auch das helle der Gestaltung, falls das System gerade hell meldet.
        if (dunkel) { this.dunkelThema = dunkel as typeof vorher.dunkel; this.hellThema = dunkel === 'bc-night' ? 'bc-day' : dunkel === 'scuba' ? 'scuba-day' : 'day' }
        let png: Buffer
        try { png = await this.bildgeber({ url, vomDeck, breite: Number(flag('breite')) || 1280, hoehe: Number(flag('hoehe')) || 900 }) }
        // Eine Meldung des Fensters kann die geladene Adresse nennen; an die Session geht sie ohne den Schlüssel.
        catch (e) { throw new Error(ohneSchluessel(String((e as Error)?.message ?? e), this.seitenToken)) }
        finally { this.dunkelThema = vorher.dunkel; this.hellThema = vorher.hell; this.dichte = vorher.dichte }
        const ziel = path.join(this.ablage(p), '.coop', 'ansichten', `${(a?.id ?? 'ansicht').replace(/[^a-z0-9-]/gi, '-')}-${Date.now()}.png`)
        writeFileAtomic(ziel, png)
        return ok(ziel)
      }
      case 'roadmap': {
        const aid = flag('artefakt')
        const { a, r, datei } = this.roadmap(p, aid)
        const sub = rest[0] ?? 'liste'
        if (sub === 'liste') return ok(`${rm.alsText(r)}\n\n${t('befehl.datei', { datei })}`)
        if (sub === 'zeige') {
          const punkt = rm.punkt(r, rest[1] ?? '')
          if (!punkt) throw new Error(t('roadmap.punktFehlt', { id: rest[1] }))
          return ok(rm.punktAlsText(r, punkt))
        }
        if (sub === 'status') {
          const punkt = rm.setzeStatus(r, rest[1] ?? '', rest[2] as rm.Status, s?.titel ?? von, flag('notiz'), true)
          writeJson(datei, r)
          this.merkePunkt(s, a, punkt.id)
          return ok(punkt.vorschlag ? t('befehl.vorgeschlagen', { id: punkt.id, name: nutzer() }) : t('befehl.status', { id: punkt.id, status: punkt.status }))
        }
        if (sub === 'notiz') {
          const punkt = rm.punkt(r, rest[1] ?? '')
          if (!punkt || !rest[2]) throw new Error(t('befehl.notizAufruf'))
          ;(punkt.notizen ??= []).push({ zeit: new Date().toISOString(), von: s?.titel ?? von, text: rest[2] })
          writeJson(datei, r)
          this.merkePunkt(s, a, punkt.id)
          return ok(t('befehl.notizErgaenzt', { id: punkt.id }))
        }
        if (sub === 'neu') {
          if (!rest[1]) throw new Error(t('befehl.neuAufruf'))
          const punkt: rm.Punkt = { id: rm.naechsteId(r), titel: rest[1], status: 'offen', meilenstein: flag('meilenstein'), beschreibung: flag('beschreibung'), abnahme: alle('abnahme') }
          r.punkte.push(punkt)
          const f = rm.pruefen(r)
          if (f.length) throw new Error(f.join(' '))
          writeJson(datei, r)
          this.merkePunkt(s, a, punkt.id)
          return ok(t('befehl.punktAngelegt', { id: punkt.id, artefakt: a.id }))
        }
        throw new Error(t('befehl.roadmapUnbekannt', { sub }))
      }
      case 'rueckmeldung': {
        if (rest[0] === 'erledigt') {
          const r = pk.rueckmeldungAendern(p.pfad, rest[1] ?? '', { status: 'erledigt', erledigt: { zeit: new Date().toISOString(), von, notiz: flag('notiz') } })
          await this.nachherBild(p, r)
          this.emit('dateien', p.id, 'rueckmeldungen')
          return ok(t('befehl.rueckErledigt', { id: r.id }))
        }
        const rs = pk.rueckmeldungen(p.pfad)
        return ok(rs.length ? rs.map((r) => `${r.id}\t${r.status}\t${r.artefakt?.titel ?? r.url}\t${kurz(r.notiz, 60)}`).join('\n') : t('befehl.keineRueck'))
      }
      case 'uebergabe': {
        if (!rest[0]) throw new Error(t('befehl.uebergabeAufruf'))
        const anFlag = flag('an')
        if (anFlag !== undefined && !anFlag.trim()) throw new Error(t('befehl.uebergabeAufruf'))
        // An ein anderes Projekt (V16, R-86): der Eintrag entsteht dort, in der Quelle nichts.
        const ziel = anFlag ? this.uebergabeZiel(anFlag.trim()) : p
        const fremd = ziel.id !== p.id
        const a = this.projekte.artefakte(ziel).find((x) => x.typ === 'uebergabe') ?? this.neuesArtefakt(ziel.id, { typ: 'uebergabe', titel: t('uebergabe.titel') })
        const datei = this.projekte.datenPfad(ziel, a)!
        const u = wt.uebergabenNormalisieren(readJsonStreng(datei, {}))
        const e: wt.Uebergabe = {
          id: wt.naechsteUebergabeId(u), zeit: new Date().toISOString(), von: s?.titel ?? von, stand: rest[0], offen: alle('offen').filter(Boolean), naechster: flag('naechster') || undefined,
          ...(fremd ? { aus: { projekt: p.name, pfad: p.pfad, ...(s ? { sitzung: s.id } : {}) } } : {}),
        }
        u.eintraege.unshift(e)
        writeJson(datei, u)
        if (fremd) {
          // Das Ziel meldet die neue Übergabe im Eingang; der Text nennt nur Kennung und Quellprojekt.
          const h = pk.hinweisAnlegen(ziel.pfad, { von: `artefakt:${a.id}`, text: t('uebergabe.angekommen', { id: e.id, projekt: kurz(p.name.replace(/[\u0000-\u001f\u007f]+/g, ' '), 60) }), artefakt: a.id, ref: `uebergabe:${e.id}` })
          this.emit('hinweis', ziel.id, h)
          this.emit('dateien', ziel.id, 'artefakte')
          this.emit('eingang')
          return ok(t('befehl.uebergabeAn', { id: e.id, projekt: ziel.name, datei }))
        }
        // Die Kurzfassung steht auch an der Session (QL-02).
        if (s) this.sitzungen.aendern(s.id, { ergebnis: kurz([e.stand, e.naechster ? t('uebergabe.naechster', { text: e.naechster }) : ''].filter(Boolean).join(' '), 400) })
        return ok(t('befehl.uebergabeFest', { id: e.id, artefakt: a.id }))
      }
      case 'sitzung': {
        if (rest[0] === 'ergebnis' && rest[1] && s) {
          this.sitzungen.aendern(s.id, { ergebnis: rest[1] })
          return ok(t('befehl.ergebnisFest'))
        }
        // Der Reiter trägt, worum es gerade geht. Ein Name von Hand geht vor.
        if (rest[0] === 'thema' && s) {
          const thema = kurz((rest[1] ?? '').replace(/[\u0000-\u001f\u007f`]+/g, ' '), 40)
          if (!thema) throw new Error(t('befehl.themaAufruf'))
          if (s.titelFest) return ok(t('befehl.themaVonHand', { titel: s.titel }))
          this.sitzungen.aendern(s.id, { titel: thema })
          return ok(t('befehl.themaFest', { titel: thema }))
        }
        throw new Error(t('befehl.ergebnisAufruf'))
      }
      default:
        throw new Error(t('befehl.unbekannt', { was }))
    }
  }

  /**
   * Das Zielprojekt einer Übergabe an ein anderes Projekt (V16, R-86): Pfad, Kennung oder Name, auch eine Arbeit eines
   * Werkzeugs (R-74). Ein Name, der auf mehrere passt, ist ein Fehler mit den Kandidaten. Geschrieben wird nur in ein
   * Projekt, das hier seine Heimat hat (V14); Projekte anderer Rechner bekommen ihre Übergabe dort, weil die
   * Fernverbindung bewusst keinen Weg kennt, der in ein fremdes `.coop/` schreibt.
   */
  private uebergabeZiel(an: string): Projekt {
    const alle = this.projekte.liste()
    const istPfad = path.isAbsolute(an) || an.startsWith('~') || an.startsWith('.') || an.includes('/')
    let treffer: Projekt[]
    if (istPfad) {
      const abs = path.resolve(an.replace(/^~/, os.homedir()))
      let echt = abs
      try { echt = fs.realpathSync(abs) } catch { /* fehlt: unten gemeldet */ }
      treffer = alle.filter((x) => x.pfad === abs || x.pfad === echt)
      // Nur Projekte, die das Deck schon kennt: eine Session nimmt keinen fremden Ordner auf, um dort zu schreiben.
    } else {
      // Kennung und Name zusammen: passt der Wert auf mehr als ein Projekt, gleich in welchem Feld, ist er mehrdeutig.
      const n = an.toLocaleLowerCase()
      treffer = alle.filter((x) => x.id === an || x.kennung === an || x.name.toLocaleLowerCase() === n)
    }
    if (treffer.length > 1) {
      throw new Error(t('uebergabe.zielMehrdeutig', { an, liste: treffer.map((x) => `„${x.name}“ (${x.kennung ?? x.id}, ${x.pfad})`).join('; ') }))
    }
    const ziel = treffer[0]
    if (!ziel) {
      // Ein Projekt eines anderen Rechners, das hier vermerkt ist (R-82): sagen, wo es hingehört.
      const n = an.toLocaleLowerCase()
      const fern = Object.values(this.projekte.fernMarken()).find((m) => m.id === an || m.kennung === an || m.name.toLocaleLowerCase() === n)
      if (fern) throw new Error(t('uebergabe.zielFern', { an, rechner: fern.rechner }))
      throw new Error(t('uebergabe.zielUnbekannt', { an }))
    }
    const sperre = this.heimatSperre(ziel)
    if (sperre) throw new Error(t('uebergabe.zielAnderswo', { sperre }))
    return ziel
  }

  private zielAufloesen(p: Projekt, ziel: string): Zeigen {
    if (/^https?:\/\//i.test(ziel)) return { projektId: p.id, url: ziel }
    const a = this.projekte.artefakt(p, ziel)
    if (a) return { projektId: p.id, artefakt: a.id }
    const abs = innerhalb(p.pfad, path.isAbsolute(ziel) ? path.relative(p.pfad, ziel) : ziel)
    if (abs && fs.existsSync(abs)) {
      const rel = path.relative(p.pfad, abs).split(path.sep).join('/')
      // Markdown bleibt das lesbare Dokument, HTML die Seite selbst; alles andere und jeder Ordner öffnet der Dateibrowser (R-47).
      if (/\.(md|markdown|html?)$/i.test(rel) && fs.statSync(abs).isFile()) return { projektId: p.id, datei: rel }
      return { projektId: p.id, artefakt: 'dateien', ref: rel ? `datei:${rel}` : undefined }
    }
    throw new Error(t('befehl.zielUnbekannt', { ziel }))
  }

  /** Reiter von Hand benennen. Ein leerer Name gibt ihn der Session zurück. */
  sitzungBenennen(sid: string, name: string): void {
    const titel = kurz(name.replace(/[\u0000-\u001f\u007f]+/g, ' '), 60)
    this.sitzungen.aendern(sid, titel ? { titel, titelFest: true } : { titelFest: false })
  }

  /**
   * Eigene Seiten brauchen den Schlüssel der Seiten (R-53); fremde Adressen bekommen ihn nie. Die Prüfung steht in
   * `seitenadresse.ts`, dieselbe wie in der Oberfläche.
   */
  mitToken(url: string): string {
    return mitSchluessel(url, this.basis(), this.seitenToken)
  }

  clis(): { id: CliId; name: string; da: boolean; fortsetzenGenau: boolean }[] {
    const da = new Set(verfuegbareClis())
    return (Object.keys(ADAPTER) as CliId[]).map((c) => ({ id: c, name: ADAPTER[c].name, da: da.has(c), fortsetzenGenau: ADAPTER[c].fortsetzenGenau }))
  }
}

/**
 * Nimmt einer HTML-Seite, was sie aus dem Netz laden würde: Stylesheets, Schriften, Skripte
 * und Vorverbindungen zu fremden Adressen. Bilder und Verweise im Text bleiben stehen; die
 * Richtlinie der abgeschotteten Auslieferung lässt ohnehin nichts davon durch.
 */
export function ohneNetz(html: string): { html: string; entfernt: string[] } {
  const entfernt = new Set<string>()
  const host = (u: string) => { try { return new URL(u.startsWith('//') ? `https:${u}` : u).hostname } catch { return t('netz.fremd') } }
  const fremd = /^(?:https?:)?\/\//i
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1] ?? ''
    if (!fremd.test(href)) return tag
    entfernt.add(host(href))
    return ''
  })
  out = out.replace(/<script\b[^>]*\bsrc\s*=\s*["']?((?:https?:)?\/\/[^"'\s>]+)["']?[^>]*>\s*<\/script>/gi, (_tag, src: string) => { entfernt.add(host(src)); return '' })
  out = out.replace(/@import\s+(?:url\()?["']?((?:https?:)?\/\/[^"')\s;]+)["']?\)?[^;]*;/gi, (_r, u: string) => { entfernt.add(host(u)); return '' })
  return { html: out, entfernt: [...entfernt].sort() }
}

/** Wie viel vom Ende der Ausgabe eines Dienstes die Verwaltung zeigt (R-80). */
const DIENST_AUSGABE_BYTES = 64 * 1024
const DIENST_AUSGABE_ZEILEN = 400
/** So lange darf ein Dienst nach SIGTERM aufräumen, bevor er hart beendet wird. */
const DIENST_FRIST_MS = 4000
/** So oft sieht das Deck nach, ob übernommene Dienste noch laufen (R-84). */
const DIENST_WACHE_MS = 5000

/**
 * Ein laufender Dienst des Decks (R-84): hier gestartet (`kind`, mit Exit-Code) oder von einem früheren Kern übernommen
 * (ohne `kind`; sein Ende bemerkt die Wache oder die nächste Abfrage, den Code kennt niemand mehr).
 */
interface DienstLauf extends dl.DienstEintrag {
  kind?: ChildProcess
  beendet: boolean
  /** Erfüllt, sobald der Dienst endet. */
  ende: Promise<void>
  fertig: () => void
}

function dienstLauf(e: dl.DienstEintrag, kind?: ChildProcess): DienstLauf {
  let fertig = () => undefined as void
  const ende = new Promise<void>((ja) => { fertig = ja })
  return { ...e, kind, beendet: false, ende, fertig }
}

/** Signal an den Prozess eines Dienstes und alles, was er startete (eigene Prozessgruppe, außer unter Windows). */
function dienstSignal(l: DienstLauf, signal: NodeJS.Signals): void {
  try {
    if (process.platform !== 'win32' && l.pgid > 1) process.kill(-l.pgid, signal)
    else if (l.kind) l.kind.kill(signal)
  } catch {
    try { l.kind?.kill(signal) } catch { /* schon beendet */ }
  }
}

/** Ausgabe eines Programms als reiner Text: Farb- und Steuerfolgen fallen weg, ein Wagenrücklauf überschreibt die Zeile. */
export function reinerText(roh: string): string {
  return roh
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)?/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b[@-_]?/g, '')
    .replace(/\r\n/g, '\n')
    .split('\n').map((z) => z.slice(z.lastIndexOf('\r') + 1)).join('\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
}

async function erreichbar(url: string): Promise<boolean> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 700)
    const res = await fetch(url, { signal: ctl.signal })
    clearTimeout(t)
    return res.status < 500
  } catch {
    return false
  }
}

/** Zerlegt `a b --flag wert --schalter` in Positionen und Flags; Flags dürfen sich wiederholen. */
/** Was `coop bild --fenster --zeige …` für das Bild öffnet. */
/** Verzeichnisse, die jünger sind, werden beim Öffnen und vor einem Start nicht neu erzeugt. */
const INHALT_ALTER = 10 * 60 * 1000

/**
 * Was `coop` in einer Nutz-Session (R-101) darf: nichts davon schreibt ins `.coop/` des Werkzeugs. Hinweise, Fragen,
 * Anfragen und Bilder legt das Deck unter `ablage(p)` ab, Thema und Ergebnis stehen im Register der Sessions, das
 * Verzeichnis unter `inhalt/` im Zustand des Decks. Eine Übergabe nur an ein anderes Projekt (`--an`).
 */
const NUTZ_BEFEHLE = new Set(['zeigen', 'bild', 'hinweis', 'frage', 'antwort', 'sitzung', 'melden', 'sagen', 'anfordern', 'anfrage', 'dienst', 'inhalt', 'einstellung', 'design'])
function nutzBefehl(was: string, rest: string[], an: string | undefined): boolean {
  if (was === 'uebergabe') return !!an?.trim()
  if (was === 'artefakt') return !rest[0] || rest[0] === 'liste'
  if (was === 'roadmap') return !rest[0] || rest[0] === 'liste' || rest[0] === 'zeige'
  if (was === 'rueckmeldung') return rest[0] !== 'erledigt'
  return NUTZ_BEFEHLE.has(was)
}

export const FENSTER_ZEIGE = ['eingang', 'palette', 'einstellungen', 'artefakt', 'sitzung', 'projekt-neu', 'projekt', 'dienst', 'rueck', 'menue-sitzung', 'menue-artefakt', 'reiterliste', 'beenden', 'dienst-start', 'fehlerbericht', 'heimat']

export function argumente(argv: string[]): { pos: string[]; flag: (n: string) => string | undefined; alle: (n: string) => string[] } {
  const pos: string[] = []
  const flags = new Map<string, string[]>()
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--') && a.length > 2) {
      const [name, inline] = a.slice(2).split(/=(.*)/s)
      const naechstes = argv[i + 1]
      const wert = inline !== undefined ? inline : naechstes !== undefined && !naechstes.startsWith('--') ? argv[++i] : ''
      flags.set(name, [...(flags.get(name) ?? []), wert])
    } else pos.push(a)
  }
  return { pos, flag: (n) => flags.get(n)?.at(-1), alle: (n) => flags.get(n) ?? [] }
}
