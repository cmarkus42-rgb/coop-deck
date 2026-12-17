/** Project-Spaces und ihre Artefakte. Das Deck verweist auf Verzeichnisse, es kopiert nichts (PS-01). */
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { Ablage, HOME, TYPEN, ensureDir, readJson, readJsonStreng, writeJson, writeFileAtomic, innerhalb, nutzer } from './basis'
import { t, sprache, gebiet } from '../texte'
import { istWerkzeug, musterAus, passt, teilPasst, MAX_ARBEITEN } from './werkzeug-regeln'

export type CliId = 'claude' | 'codex' | 'opencode' | 'pi'

export interface Projekt {
  id: string
  pfad: string
  name: string
  favorit: boolean
  /** Aus der Projektleiste genommen; das Projekt bleibt bekannt und lässt sich wieder einblenden. */
  ausgeblendet: boolean
  zuletzt: number
  cli: CliId
  /** Beim Öffnen: neue Session, letzte fortsetzen oder nichts tun (PS-04). */
  autostart: 'neu' | 'fortsetzen' | 'nein'
  hatCoop: boolean
  meta: ProjektMeta
  /** Weitere Ordner neben dem Hauptordner (PS-19), mit dem Hinweis, ob es sie gibt. */
  ordner: (WeitererOrdner & { da: boolean })[]
  /** Nach einem Umzug: die weiteren Ordner gehen erst wieder an Sessions, wenn der Mensch sie bestätigt hat. */
  ordnerOffen: boolean
  /**
   * Kennung aus `.coop/project.json`, wenn dort eine steht (R-63). Sie reist mit dem Ordner und gilt auf jedem Rechner;
   * `id` dagegen ist die Kennung im Register dieses Rechners und kann aus dem Pfad stammen. An `kennung` erkennen zwei
   * Rechner dasselbe Projekt, und an ihr hängt seine Heimat.
   */
  kennung?: string
  /**
   * Werkzeugprojekt (R-74): `"art": "werkzeug"` in `.coop/project.json`. Es hat keine Heimat zum Benutzen; eine
   * festgelegte Heimat gilt nur für seine Weiterentwicklung. `arbeiten` sind die gültigen Muster seiner Arbeiten.
   */
  art?: 'werkzeug'
  arbeiten?: string[]
  /**
   * Eine Arbeit eines Werkzeugs (R-74): Kennung des Werkzeugs im Register hier, seine Projektkennung, sein Name und der
   * Pfad der Arbeit im Werkzeug (`projekte/kabelhalter`). Daran erkennt die Leiste dieselbe Arbeit auf einem anderen Rechner,
   * solange sie noch keine eigene Kennung hat.
   */
  werkzeug?: { id: string; kennung?: string; name: string; unter?: string }
}

export type Veroeffentlichung = 'privat' | 'vorbereitet' | 'veroeffentlicht'

/** Angaben zum Projekt (PS-17). Sie stehen in `.coop/project.json` und reisen mit dem Projekt. */
export interface ProjektMeta {
  veroeffentlichung: Veroeffentlichung
  /** SPDX-Kennung oder ein kurzer Name. */
  lizenz?: string
  /** Wo es veröffentlicht wird oder ist: eine Adresse. */
  ort?: string
  /** Die Grundregel bei Veröffentlichung (PS-18) ist abwählbar. */
  grundregel: boolean
}

/** Pfade sind Angaben dieses Rechners: sie stehen im Register, nicht im Projekt (V9). */
export interface WeitererOrdner {
  pfad: string
  rolle: 'lesen' | 'schreiben'
  beschreibung?: string
}

export interface Dienst {
  name: string
  start: string
  url: string
  /** Der Dienst steht den Sessions aller Projekte offen: ihr Briefing nennt ihn, sobald er bestätigt ist. */
  gemeinsam?: boolean
  /** Wozu er taugt, ein Satz; steht im Briefing. */
  zweck?: string
  /** Wo eine Session nachliest, wie man ihn benutzt: eine Adresse des Dienstes. */
  hilfe?: string
  /**
   * Deaktiviert (R-80): bleibt hinterlegt, startet aber nicht, auch nicht beim Öffnen des Projekts, und wird keinem
   * Projekt angeboten. Gehört nicht zur Bestätigung: wieder aktiviert, gilt sie weiter.
   * Seit R-74 schaltet das Deck je Rechner (`dienstSchaltung` im Register) und schreibt dieses Feld nicht mehr. Steht es
   * in einer Projektdatei (von einem älteren Deck oder von Hand), gilt es als Vorgabe an jedem Rechner, der den Dienst
   * nicht selbst geschaltet hat.
   */
  aus?: boolean
}

export interface ProjektDatei {
  format: 1
  /** Feste Kennung des Projekts (PS-16). Sie wandert mit dem Ordner: verschoben oder umbenannt bleibt es dasselbe Projekt. */
  id?: string
  name?: string
  dienste: Dienst[]
  /** Felder, die dieses Deck nicht kennt, bleiben beim Schreiben stehen. */
  [feld: string]: unknown
}

export type ArtefaktTyp = 'roadmap' | 'projektblatt' | 'fragebogen' | 'variantenwahl' | 'dokument' | 'web' | 'frei' | 'review' | 'uebergabe' | 'designsystem' | 'dateien'

export interface Artefakt {
  format: 1
  id: string
  titel: string
  typ: ArtefaktTyp
  typVersion: number
  /** Datendatei im Artefaktordner (typisierte Artefakte). */
  daten?: string
  /** Quelldatei relativ zum Projekt (Dokument, Projektblatt). */
  quelle?: string
  /** Adresse (Web-Vorschau, Dienst). */
  url?: string
  /** Angemeldet für den Konnektor (nur `web`): die Seite bekommt Ereignisse und darf Bezüge melden. */
  konnektor?: { version: number; refs?: string }
  /** Einstiegsdatei im Artefaktordner (freies HTML). */
  einstieg?: string
  erstellt: string
  /** Gehört zu jedem Projekt, ohne Ordner unter `.coop/artefakte/` (der Dateibrowser). */
  eingebaut?: true
}

/** Startsatz für ein neues Projekt (PS-09, AF-12): welche Artefakte es von Anfang an hat. */
export interface Vorlage {
  id: string
  name: string
  zweck: string
  /** Vorgabe für „git anlegen“. */
  git: boolean
  artefakte: { typ: ArtefaktTyp; titel: string; quelle?: string; text?: string; daten?: Record<string, unknown> }[]
}

interface Register {
  wurzeln: string[]
  projekte: Record<string, {
    pfad: string; name?: string; favorit?: boolean; ausgeblendet?: boolean; zuletzt?: number; cli?: CliId; autostart?: Projekt['autostart']; ordner?: WeitererOrdner[]; festgeschrieben?: boolean; ordnerOffen?: boolean
    /**
     * Die Kennung, die zuletzt in `.coop/project.json` stand oder die dieser Rechner dort geschrieben hat. Liegt der Ordner
     * auch auf einem anderen Rechner, kann sie eine andere sein als die Kennung im Register: dann gilt die der Datei.
     */
    kennung?: string
    /** Gefunden als Arbeit dieses Werkzeugs (R-74): seine Kennung im Register. Geprüft wird bei jedem Lesen (`get`). */
    werkzeug?: string
  }>
  dienstFreigaben: Record<string, true>
  /**
   * Dienste ein und aus, wie sie an DIESEM Rechner gelten (R-74): Schlüssel `<Projekt>|<Dienst>`. Fehlt ein Eintrag, gilt
   * `aus` aus der Projektdatei (R-80). Fehlt in älteren Registern.
   */
  dienstSchaltung?: Record<string, 'an' | 'aus'>
  /**
   * Ordner, die der Mensch aus der Liste genommen hat (R-82). Das Suchen unter den Sammelordnern und `coop` aus einem
   * solchen Ordner nehmen sie nicht wieder auf; nur „Verzeichnis hinzufügen“ holt sie zurück. Fehlt in älteren Registern.
   */
  vergessen?: string[]
  /**
   * Favorit und Ausblenden für Projekte anderer Rechner, wie sie HIER gelten (R-82): Schlüssel `fernSchluessel`.
   * Name und Kennung dort stehen dabei, damit ein Favorit auch dann ausgegraut in der Leiste steht, wenn der Rechner
   * seit dem Start dieses Decks noch nicht verbunden war. Nichts davon geht über die Fernverbindung.
   */
  fernMarken?: Record<string, FernMarke>
}

/** Was dieser Rechner sich zu einem Projekt eines anderen merkt (R-82). */
export interface FernMarke {
  rechner: string
  /** Kennung des Projekts im Register dort (ohne `@rechner:`), zum Öffnen. */
  id: string
  name: string
  kennung?: string
  favorit?: true
  ausgeblendet?: true
}

/**
 * Schlüssel der Marke eines Projekts auf einem anderen Rechner: Rechnername und die Kennung aus `.coop/project.json`,
 * wo es eine gibt (sie bleibt über Umzüge dort), sonst die Kennung im Register dort. Ein `@rechner:` davor fällt weg.
 */
export function fernSchluessel(rechner: string, p: { id: string; kennung?: string }): string {
  const roh = p.id.startsWith(`@${rechner}:`) ? p.id.slice(rechner.length + 2) : p.id
  return `${rechner}|${p.kennung || roh}`
}

const MARKER = ['CLAUDE.md', 'AGENTS.md', '.git', '.coop', 'package.json']
// Sicherungen und verwaiste Kopien aus einem Wechsel der Heimat (R-72) tragen die Kennung des Projekts: nie als Projekt aufnehmen.
const UEBERSPRINGEN = /^(node_modules|dist|out|build|\..*|.*worktrees.*|_wt|backups?|backup-logs|.*\.coop-(sicherung|verwaist)-.*)$/i

export function projektId(pfad: string): string {
  return crypto.createHash('sha1').update(path.resolve(pfad)).digest('hex').slice(0, 10)
}

export const coopDir = (p: { pfad: string }) => path.join(p.pfad, '.coop')

/**
 * Datei der Typbibliothek in der gewählten Sprache (UI-09). Deutsch ist die Grundfassung;
 * eine andere Sprache liegt daneben mit dem Kürzel vor der Endung (`AGENT.en.md`,
 * `vorlage.en.json`). Fehlt sie, gilt die deutsche.
 */
export function sprachDatei(datei: string): string {
  if (sprache() === 'de') return datei
  const e = path.extname(datei)
  const andere = `${datei.slice(0, datei.length - e.length)}.${sprache()}${e}`
  return fs.existsSync(andere) ? andere : datei
}

export class Projekte {
  private reg: Ablage<Register>
  /** Ein Ordner ist neu ins Register gekommen (Leiste, `coop` aus einem unbekannten Ordner, Suche unter den Wurzeln). */
  beiNeu: () => void = () => undefined

  /** `register`: Datei des Registers; anders als die Vorgabe nur in Tests, die zwei Rechner nachstellen. */
  constructor(register = path.join(HOME, 'projekte.json')) {
    this.reg = new Ablage<Register>(register, 1, () => ({
      // Keine Vorgabe: wo Projekte liegen, sagt man dem Deck in den Einstellungen oder über „Verzeichnis hinzufügen“.
      wurzeln: [],
      projekte: {},
      dienstFreigaben: {},
    }))
  }

  /** Eintrag im Register; nur eigene Schlüssel, damit eine Kennung wie `constructor` nichts trifft. */
  private eintrag(pid: string): Register['projekte'][string] | undefined {
    const r = this.reg.get().projekte
    return Object.hasOwn(r, pid) ? r[pid] : undefined
  }

  get fehler(): string | null {
    return this.reg.fehler
  }

  wurzeln(): string[] {
    return this.reg.get().wurzeln
  }

  setWurzeln(w: string[]): void {
    this.reg.get().wurzeln = w.map((x) => x.replace(/^~/, os.homedir())).filter(Boolean)
    this.reg.save()
  }

  /** Verzeichnisse mit Markerdatei direkt unter den Wurzeln (PS-05). */
  suchen(): void {
    const r = this.reg.get()
    for (const wurzel of r.wurzeln) {
      let eintraege: fs.Dirent[] = []
      try { eintraege = fs.readdirSync(wurzel, { withFileTypes: true }) } catch { continue }
      for (const e of eintraege) {
        if (!e.isDirectory() || UEBERSPRINGEN.test(e.name)) continue
        const pfad = path.join(wurzel, e.name)
        if (r.wurzeln.includes(pfad) || this.vergessenIst(pfad)) continue
        if (!MARKER.some((m) => fs.existsSync(path.join(pfad, m)))) continue
        this.eintragen(pfad)
      }
    }
    this.arbeitenSuchen(false)
    this.reg.save()
  }

  private zuletztArbeiten = 0

  /**
   * Nimmt die Arbeiten jedes Werkzeugs auf (R-74): jeden Ordner, der zu einem seiner Muster passt, außer denen, die der
   * Mensch aus der Liste genommen hat (R-82). Eine Arbeit ist ein Projekt wie jedes andere, mit eigenem `.coop/`; das
   * Register merkt sich nur, unter welchem Werkzeug sie gefunden wurde.
   */
  arbeitenSuchen(speichern = true): void {
    const r = this.reg.get()
    this.zuletztArbeiten = Date.now()
    let geaendert = false
    for (const [wpid, e] of Object.entries(r.projekte)) {
      const d = readJson<{ art?: unknown; arbeiten?: unknown }>(path.join(e.pfad, '.coop', 'project.json'), {})
      if (!istWerkzeug(d) || e.werkzeug) continue
      for (const ordner of arbeitsOrdner(e.pfad, musterAus(d.arbeiten))) {
        if (this.vergessenIst(ordner)) continue
        const pid = this.eintragen(ordner)
        const x = r.projekte[pid]
        if (pid !== wpid && x && x.werkzeug !== wpid) { x.werkzeug = wpid; geaendert = true }
      }
    }
    if (geaendert || speichern) this.reg.save()
  }

  /**
   * Nimmt einen Ordner ins Register und gibt die Kennung zurück (PS-16). Trägt der Ordner eine Kennung in
   * `.coop/project.json`, gilt sie: steht sie im Register mit einem Pfad, den es nicht mehr gibt, ist das
   * Projekt verschoben oder umbenannt worden und bekommt den neuen Pfad. Gibt es den alten Pfad noch, ist der
   * Ordner eine Kopie und wird ein eigenes Projekt mit der Kennung aus seinem Pfad.
   */
  private eintragen(pfad: string): string {
    const r = this.reg.get()
    const vomPfad = Object.keys(r.projekte).find((k) => r.projekte[k].pfad === pfad)
    if (vomPfad) return vomPfad
    const kennung = dateiKennung(pfad)
    if (kennung) {
      const e = Object.hasOwn(r.projekte, kennung) ? r.projekte[kennung] : undefined
      if (!e) { r.projekte[kennung] = { pfad, festgeschrieben: true }; this.beiNeu(); return kennung }
      // Umziehen nur, was das Deck selbst festgeschrieben hat und dessen alter Ordner fehlt: ein fremder Ordner,
      // der eine Kennung vorgibt, übernimmt kein bestehendes Projekt mit seinen Einstellungen und Ordnern.
      if (e.festgeschrieben && !fs.existsSync(e.pfad)) {
        e.pfad = pfad
        // Die Kennung steht im Projekt und kann bekannt sein: Zugriff auf weitere Ordner reist nicht ungefragt mit.
        if (e.ordner?.length) e.ordnerOffen = true
        return kennung
      }
    }
    const pid = projektId(pfad)
    if (!Object.hasOwn(r.projekte, pid)) { r.projekte[pid] = { pfad }; this.beiNeu() }
    return pid
  }

  private zuletztGesucht = 0

  /** Ein Projekt, dessen Ordner fehlt, wird in den Wurzeln wieder gesucht, höchstens alle paar Sekunden. */
  private wiederfinden(): void {
    const r = this.reg.get()
    if (Date.now() - this.zuletztGesucht < 5000) return
    if (!Object.values(r.projekte).some((e) => !fs.existsSync(e.pfad))) return
    this.zuletztGesucht = Date.now()
    this.suchen()
  }

  /**
   * Nimmt einen Ordner als Projekt auf. `vonSelbst`: nicht der Mensch hat ihn gewählt, sondern ein Weg wie `coop` aus
   * dem Ordner; einen Ordner, den er aus der Liste genommen hat, nimmt das dann nicht wieder auf (R-82).
   */
  hinzufuegen(pfad: string, o: { vonSelbst?: boolean } = {}): Projekt | null {
    const abs = path.resolve(pfad.replace(/^~/, os.homedir()))
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return null
    if (this.vergessenIst(abs)) {
      if (o.vonSelbst) return null
      const r = this.reg.get()
      r.vergessen = (r.vergessen ?? []).filter((x) => x !== abs)
      if (!r.vergessen.length) delete r.vergessen
    }
    const pid = this.eintragen(abs)
    this.reg.save()
    const p = this.get(pid)
    if (p?.art === 'werkzeug') this.arbeitenSuchen()
    return this.get(pid)
  }

  /**
   * Das Projekt, in dem ein Ordner liegt: der Ordner selbst oder der nächste darüber, der als Projekt eingetragen ist
   * (eine Arbeit vor ihrem Werkzeug). Nimmt nichts auf: so findet `coop` ohne Session sein Projekt (R-97).
   */
  beiPfad(pfad: string): Projekt | null {
    const abs = path.resolve(pfad.replace(/^~/, os.homedir()))
    const echt = (() => { try { return fs.realpathSync(abs) } catch { return abs } })()
    let best: Projekt | null = null
    for (const p of this.liste()) {
      const innen = [abs, echt].some((x) => x === p.pfad || x.startsWith(p.pfad.endsWith(path.sep) ? p.pfad : p.pfad + path.sep))
      if (innen && (!best || p.pfad.length > best.pfad.length)) best = p
    }
    return best
  }

  /** Marken für Projekte anderer Rechner, wie sie hier gelten (R-82). */
  fernMarken(): Record<string, FernMarke> {
    return { ...(this.reg.get().fernMarken ?? {}) }
  }

  /**
   * Favorit oder Ausblenden für ein Projekt eines anderen Rechners setzen, hier (R-82). Ohne beides fällt die Marke weg.
   * `p.id` ist die Kennung dort, mit oder ohne `@rechner:` davor.
   */
  fernMarkeSetzen(rechner: string, p: { id: string; kennung?: string; name?: string }, patch: { favorit?: boolean; ausgeblendet?: boolean }): FernMarke | null {
    const r = this.reg.get()
    const k = fernSchluessel(rechner, p)
    const alt = r.fernMarken && Object.hasOwn(r.fernMarken, k) ? r.fernMarken[k] : undefined
    const roh = p.id.startsWith(`@${rechner}:`) ? p.id.slice(rechner.length + 2) : p.id
    const favorit = patch.favorit ?? !!alt?.favorit
    const ausgeblendet = patch.ausgeblendet ?? !!alt?.ausgeblendet
    const name = (typeof p.name === 'string' ? p.name : alt?.name ?? roh).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120)
    const m: FernMarke = { rechner, id: roh, name, ...(p.kennung ? { kennung: p.kennung } : {}), ...(favorit ? { favorit: true } : {}), ...(ausgeblendet ? { ausgeblendet: true } : {}) }
    const fm = (r.fernMarken ??= {})
    if (favorit || ausgeblendet) fm[k] = m
    else delete fm[k]
    if (!Object.keys(fm).length) delete r.fernMarken
    this.reg.save()
    return favorit || ausgeblendet ? m : null
  }

  /** Hat der Mensch diesen Ordner aus der Liste genommen (R-82)? */
  vergessenIst(pfad: string): boolean {
    return (this.reg.get().vergessen ?? []).includes(path.resolve(pfad))
  }

  /**
   * Nimmt ein Projekt aus der Liste (R-82). Keine Datei wird angefasst: es verschwindet nur der Eintrag dieses Rechners
   * (mit Favorit, Ausblenden, CLI, weiteren Ordnern), und der Ordner wird vermerkt, damit ihn das Suchen nicht wieder
   * aufnimmt. Name, Angaben und Kennung stehen in `.coop/project.json` und kommen beim Wiederhinzufügen mit.
   * Bestätigungen von Diensten und die Heimat (R-63, V14) bleiben: beides hat der Mensch ausdrücklich gegeben.
   */
  vergessen(pid: string): boolean {
    const e = this.eintrag(pid)
    if (!e) return false
    const r = this.reg.get()
    const abs = path.resolve(e.pfad)
    delete r.projekte[pid]
    // Ein Werkzeug nimmt seine Arbeiten mit (R-74), ohne sie zu vermerken: wird es wieder aufgenommen, kommen sie wieder.
    for (const k of this.arbeitenVon(pid)) delete r.projekte[k]
    if (!(r.vergessen ?? []).includes(abs)) r.vergessen = [...(r.vergessen ?? []), abs]
    this.reg.save()
    return true
  }

  /** Kennungen der Arbeiten, die unter diesem Werkzeug gefunden wurden (R-74). */
  arbeitenVon(wpid: string): string[] {
    const r = this.reg.get().projekte
    return Object.keys(r).filter((k) => r[k].werkzeug === wpid)
  }

  liste(): Projekt[] {
    this.wiederfinden()
    // Neue Ordner unter einem Werkzeug erscheinen von selbst, höchstens alle paar Sekunden gesucht.
    if (Date.now() - this.zuletztArbeiten > 5000) this.arbeitenSuchen(false)
    const r = this.reg.get()
    return Object.keys(r.projekte)
      .map((pid) => this.get(pid))
      .filter((p): p is Projekt => !!p)
      // Zuletzt benutzt zuerst. Favoriten stehen nicht vorn: sie sind ein Filter der Oberfläche.
      .sort((a, b) => b.zuletzt - a.zuletzt || a.name.localeCompare(b.name, gebiet()))
  }

  get(pid: string): Projekt | null {
    const r = this.reg.get()
    const e = Object.hasOwn(r.projekte, pid) ? r.projekte[pid] : undefined
    if (!e || !fs.existsSync(e.pfad)) return null
    const datei = readJson<Partial<ProjektDatei>>(path.join(e.pfad, '.coop', 'project.json'), {})
    const werkzeug = e.werkzeug ? this.werkzeugVon(e.werkzeug, e.pfad) : undefined
    return {
      id: pid,
      pfad: e.pfad,
      name: datei.name || e.name || path.basename(e.pfad),
      favorit: e.favorit ?? false,
      ausgeblendet: e.ausgeblendet ?? false,
      zuletzt: e.zuletzt ?? 0,
      cli: e.cli ?? 'claude',
      autostart: e.autostart ?? 'nein',
      hatCoop: fs.existsSync(path.join(e.pfad, '.coop')),
      meta: metaAus(datei),
      ordner: (e.ordner ?? []).map((o) => ({ ...o, da: fs.existsSync(o.pfad) })),
      ordnerOffen: !!e.ordnerOffen,
      ...(kennungAus(datei.id) ? { kennung: datei.id as string } : {}),
      ...(istWerkzeug(datei) && !werkzeug ? { art: 'werkzeug' as const, arbeiten: musterAus(datei.arbeiten) } : {}),
      ...(werkzeug ? { werkzeug } : {}),
    }
  }

  /**
   * Das Werkzeug einer Arbeit, wenn es noch eines ist und sein Muster noch auf den Ordner passt (R-74). Sonst ist der
   * Ordner ein gewöhnliches Projekt: ein geändertes Muster oder ein entferntes `art` wirkt sofort.
   */
  private werkzeugVon(wpid: string, pfad: string): Projekt['werkzeug'] {
    const r = this.reg.get().projekte
    const w = Object.hasOwn(r, wpid) ? r[wpid] : undefined
    if (!w) return undefined
    const d = readJson<Partial<ProjektDatei>>(path.join(w.pfad, '.coop', 'project.json'), {})
    const rel = path.relative(w.pfad, pfad).split(path.sep).join('/')
    if (!istWerkzeug(d) || !passt(musterAus(d.arbeiten), rel)) return undefined
    return { id: wpid, ...(kennungAus(d.id) ? { kennung: d.id } : {}), name: (typeof d.name === 'string' && d.name) || w.name || path.basename(w.pfad), unter: rel }
  }

  /** Angaben zum Projekt setzen (PS-17). */
  metaSetzen(pid: string, m: Partial<ProjektMeta>): Projekt | null {
    const p = this.get(pid)
    if (!p) return null
    const d = this.datei(p)
    const zeile = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '') || undefined
    const v: Veroeffentlichung = m.veroeffentlichung && STAENDE.includes(m.veroeffentlichung) ? m.veroeffentlichung : 'privat'
    const ort = zeile(m.ort, 300)
    const meta = { veroeffentlichung: v, lizenz: zeile(m.lizenz, 60), ort: ort && /^https?:\/\/\S+$/.test(ort) ? ort : undefined, ...(m.grundregel === false ? { grundregel: false } : {}) }
    // Dieselben Angaben, wie sie gelten (fehlende Angaben sind die Vorgaben): nichts zu schreiben.
    if (gleich(metaAus(d), metaAus({ meta }))) return p
    d.meta = meta
    this.dateiSchreiben(p, d)
    return this.get(pid)
  }

  /** Weitere Ordner setzen (PS-19). Nur Verzeichnisse, keine doppelten, nicht der Hauptordner. */
  ordnerSetzen(pid: string, liste: WeitererOrdner[]): Projekt | null {
    const e = this.eintrag(pid)
    if (!e) return null
    const gesehen = new Set<string>([path.resolve(e.pfad)])
    e.ordner = []
    for (const o of liste) {
      const abs = path.resolve(String(o.pfad ?? '').replace(/^~/, os.homedir()))
      if (!o.pfad || gesehen.has(abs)) continue
      gesehen.add(abs)
      const beschreibung = typeof o.beschreibung === 'string' ? o.beschreibung.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
      e.ordner.push({ pfad: abs, rolle: o.rolle === 'schreiben' ? 'schreiben' : 'lesen', ...(beschreibung ? { beschreibung } : {}) })
    }
    if (!e.ordner.length) delete e.ordner
    delete e.ordnerOffen
    this.reg.save()
    return this.get(pid)
  }

  /**
   * Beim Öffnen: Schreibt die Kennung in `.coop/project.json`, wenn das Projekt einen `.coop`-Ordner hat und dort noch
   * keine steht. Ohne `.coop` entsteht nichts (PS-08); die Kennung kommt dann mit der ersten Datei des Decks.
   * Steht dort eine, schreibt das Öffnen nichts: Liegt das Projekt auch auf einem anderen Rechner (abgeglichener Ordner),
   * gilt die Kennung der Datei, und dieser Rechner merkt sie sich, statt seine eigene zurückzuschreiben.
   */
  kennungFestschreiben(p: Projekt): void {
    if (!p.hatCoop) return
    // Gerade unlesbar: dann ist offen, ob eine Kennung darin steht. Beim nächsten Öffnen wieder.
    let roh: { id?: unknown }
    try { roh = readJsonStreng<{ id?: unknown }>(path.join(coopDir(p), 'project.json'), {}) } catch { return }
    const inDatei = kennungAus(roh.id) ? roh.id : undefined
    if (!inDatei) return this.dateiSchreiben(p, this.datei(p))
    const e = this.eintrag(p.id)
    if (!e || this.kopieVon(p, inDatei)) return
    let geaendert = false
    // Steht die eigene Kennung schon in der Datei (etwa von einem anderen Werkzeug geschrieben), gilt sie als festgeschrieben.
    if (inDatei === p.id && !e.festgeschrieben) { e.festgeschrieben = true; geaendert = true }
    if (e.kennung !== inDatei) { e.kennung = inDatei; geaendert = true }
    if (geaendert) this.reg.save()
  }

  /**
   * Trägt der Ordner die Kennung eines anderen Projekts dieses Rechners, dessen Ordner es noch gibt? Dann ist er eine
   * Kopie (siehe `eintragen`) und bekommt beim ersten Schreiben seine eigene. Ein Ordner, der auf einem anderen Rechner
   * dasselbe Projekt ist, ist das nicht: dessen Kennung kennt dieses Register nicht unter einem anderen Pfad.
   */
  private kopieVon(p: Projekt, kennung: string): boolean {
    if (kennung === p.id) return false
    const r = this.reg.get().projekte
    if (Object.hasOwn(r, kennung) && r[kennung].pfad !== p.pfad && fs.existsSync(r[kennung].pfad)) return true
    return Object.entries(r).some(([k, e]) => k !== p.id && e.kennung === kennung && e.pfad !== p.pfad && fs.existsSync(e.pfad))
  }

  /**
   * Vergibt die Kennung in `.coop/project.json`, auch ohne `.coop`-Ordner (R-63): wer die Heimat festlegt, braucht sie,
   * damit der andere Rechner das Projekt erkennt. Nur der künftige Heimatrechner ruft das, nie zwei zugleich.
   */
  kennungVergeben(p: Projekt): Projekt {
    if (p.kennung) return p
    this.dateiSchreiben(p, this.datei(p))
    return this.get(p.id) ?? p
  }

  /** Name des Projekts, unabhängig vom Ordner (PS-16). Leer nimmt wieder den Ordnernamen. */
  umbenennen(pid: string, name: string): Projekt | null {
    const p = this.get(pid)
    if (!p) return null
    const d = this.datei(p)
    const n = name.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (n && n !== path.basename(p.pfad)) d.name = n
    else delete d.name
    this.dateiSchreiben(p, d)
    const e = this.eintrag(pid)
    if (e?.name) { delete e.name; this.reg.save() }
    return this.get(pid)
  }

  aendern(pid: string, patch: Partial<Pick<Projekt, 'favorit' | 'ausgeblendet' | 'zuletzt' | 'cli' | 'autostart'>>): void {
    const e = this.eintrag(pid)
    if (!e) return
    Object.assign(e, patch)
    this.reg.save()
  }

  // --- .coop/project.json -------------------------------------------------

  datei(p: Projekt): ProjektDatei {
    const d = readJson<Partial<ProjektDatei>>(path.join(coopDir(p), 'project.json'), {})
    return { ...d, format: 1, dienste: Array.isArray(d.dienste) ? d.dienste : [] }
  }

  /**
   * Schreibt `.coop/project.json`, mit der Kennung vorn, und nur, wenn sich der Inhalt ändert: Liegt der Ordner auch auf
   * einem anderen Rechner, wäre jedes Schreiben ohne Änderung eine Änderung dort (Abgleich, Konfliktkopien).
   * Die Kennung ist die der Datei, wenn sie eine trägt; eine vorhandene wird nie überschrieben, außer in einer Kopie
   * (`kopieVon`). Trägt sie keine, die zuletzt gemerkte, sonst die des Registers.
   */
  dateiSchreiben(p: Projekt, d: ProjektDatei): void {
    const { format, id: _alt, ...rest } = d
    const pfad = path.join(coopDir(p), 'project.json')
    // `d` stammt aus `datei()`; war die Datei dabei unlesbar, fehlen darin Dienste und Angaben. Dann nicht schreiben.
    const roh = readJsonStreng<Record<string, unknown> | null>(pfad, null)
    const e = this.eintrag(p.id)
    const inDatei = roh && kennungAus(roh.id) && !this.kopieVon(p, roh.id) ? roh.id : undefined
    const id = inDatei ?? (e?.kennung && !this.kopieVon(p, e.kennung) ? e.kennung : p.id)
    const neu = { format, id, ...rest }
    if (!roh || !gleich(roh, neu)) writeJson(pfad, neu)
    if (!e) return
    const festschreiben = id === p.id && !e.festgeschrieben
    if (festschreiben) e.festgeschrieben = true
    if (festschreiben || e.kennung !== id) { e.kennung = id; this.reg.save() }
  }

  /** Kennung dessen, was bestätigt wird: wer bestätigt, nennt sie, damit Gezeigtes und Bestätigtes dasselbe sind. */
  dienstKennung(p: Projekt, d: Dienst): string {
    return dienstSchluessel(p, d)
  }

  /** Ein Startbefehl läuft erst nach einmaliger Bestätigung (SI-07). */
  dienstFreigegeben(p: Projekt, d: Dienst): boolean {
    return !!this.reg.get().dienstFreigaben[dienstSchluessel(p, d)]
  }

  dienstFreigeben(p: Projekt, d: Dienst): void {
    this.reg.get().dienstFreigaben[dienstSchluessel(p, d)] = true
    this.reg.save()
  }

  /** Wie ein Dienst an diesem Rechner geschaltet ist (R-74); ohne Eintrag `undefined`. */
  dienstSchaltung(p: Pick<Projekt, 'id'>, name: string): 'an' | 'aus' | undefined {
    const s = this.reg.get().dienstSchaltung
    const k = `${p.id}|${name}`
    return s && Object.hasOwn(s, k) ? s[k] : undefined
  }

  /** Ist der Dienst an diesem Rechner aus? Die eigene Schaltung geht vor, sonst gilt `aus` der Projektdatei (R-80). */
  dienstAus(p: Pick<Projekt, 'id'>, d: Pick<Dienst, 'name' | 'aus'>): boolean {
    const s = this.dienstSchaltung(p, d.name)
    return s ? s === 'aus' : !!d.aus
  }

  /** Schaltet einen Dienst an diesem Rechner (`null`: Schaltung vergessen). Schreibt nur den Zustand, nie das Projekt. */
  dienstSchalten(p: Pick<Projekt, 'id'>, name: string, an: boolean | null, neuerName?: string): void {
    const r = this.reg.get()
    const s = (r.dienstSchaltung ??= {})
    const k = `${p.id}|${name}`
    const vorher = Object.hasOwn(s, k) ? s[k] : undefined
    delete s[k]
    if (neuerName !== undefined) { if (vorher) s[`${p.id}|${neuerName}`] = vorher }
    else if (an !== null) s[k] = an ? 'an' : 'aus'
    if (!Object.keys(s).length) delete r.dienstSchaltung
    this.reg.save()
  }

  /** Vergisst die Bestätigung eines entfernten Dienstes, wenn kein verbliebener Dienst des Projekts dieselbe trägt. */
  dienstFreigabeVergessen(p: Projekt, d: Dienst, verbleibend: Dienst[]): void {
    const k = dienstSchluessel(p, d)
    const f = this.reg.get().dienstFreigaben
    if (!f[k] || verbleibend.some((x) => dienstSchluessel(p, x) === k)) return
    delete f[k]
    this.reg.save()
  }

  // --- Artefakte ----------------------------------------------------------

  artefakte(p: Projekt): Artefakt[] {
    const dir = path.join(coopDir(p), 'artefakte')
    let namen: string[] = []
    try { namen = fs.readdirSync(dir) } catch { return [] }
    const out: Artefakt[] = []
    for (const n of namen) {
      const a = readJson<Artefakt | null>(path.join(dir, n, 'artefakt.json'), null)
      if (a && a.id && a.typ) out.push({ ...a, id: n })
    }
    return out.sort((a, b) => a.titel.localeCompare(b.titel, gebiet()))
  }

  /**
   * Was jedes Projekt ohne Einrichtung hat: der Dateibrowser (R-47). Kein Ordner, keine Datei im Projekt;
   * die Kennung ist vergeben, ein gleichnamiges Artefakt im Projekt tritt dahinter zurück.
   */
  eingebaute(_p: Projekt): Artefakt[] {
    return [{ format: 1, id: 'dateien', titel: t('artefakt.dateien'), typ: 'dateien', typVersion: 1, erstellt: '', eingebaut: true }]
  }

  artefakteMitEingebauten(p: Projekt): Artefakt[] {
    const fest = this.eingebaute(p)
    return [...this.artefakte(p).filter((a) => !fest.some((e) => e.id === a.id)), ...fest]
  }

  artefakt(p: Projekt, aid: string): Artefakt | null {
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(aid)) return null
    const fest = this.eingebaute(p).find((e) => e.id === aid)
    if (fest) return fest
    const a = readJson<Artefakt | null>(path.join(coopDir(p), 'artefakte', aid, 'artefakt.json'), null)
    return a ? { ...a, id: aid } : null
  }

  artefaktDir(p: Projekt, aid: string): string {
    return path.join(coopDir(p), 'artefakte', aid)
  }

  /** Pfad der Daten eines Artefakts: Datendatei im Ordner oder Quelldatei im Projekt. */
  datenPfad(p: Projekt, a: Artefakt): string | null {
    if (a.quelle) return innerhalb(p.pfad, a.quelle)
    if (a.daten) return innerhalb(this.artefaktDir(p, a.id), a.daten)
    return null
  }

  neuesArtefakt(p: Projekt, o: { typ: ArtefaktTyp; titel: string; quelle?: string; url?: string; id?: string; system?: string }): Artefakt {
    const basis = (o.id || o.titel).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || o.typ
    let aid = basis
    for (let i = 2; fs.existsSync(this.artefaktDir(p, aid)) || this.eingebaute(p).some((e) => e.id === aid); i++) aid = `${basis}-${i}`
    const dir = this.artefaktDir(p, aid)
    ensureDir(dir)
    const a: Artefakt = { format: 1, id: aid, titel: o.titel, typ: o.typ, typVersion: 1, erstellt: new Date().toISOString() }
    if (o.typ === 'web') {
      a.url = o.url || 'http://127.0.0.1:3000'
    } else if (o.typ === 'frei') {
      a.einstieg = 'index.html'
      writeFileAtomic(path.join(dir, 'index.html'), `<!doctype html>\n<html lang="${sprache()}"><meta charset="utf-8"><title>${o.titel}</title>\n<link rel="stylesheet" href="/lib/basis.css">\n<body><main class="blatt"><h1>${o.titel}</h1><p>${t('frei.vorlage')}</p></main>\n<script src="/lib/coop.js"></script></body></html>\n`)
    } else if (o.typ === 'dokument' || o.typ === 'projektblatt') {
      a.quelle = o.quelle || (o.typ === 'projektblatt' ? 'PROJEKT.md' : `.coop/artefakte/${aid}/dokument.md`)
      const ziel = innerhalb(p.pfad, a.quelle)
      if (ziel && !fs.existsSync(ziel)) {
        const vorlage = sprachDatei(path.join(TYPEN, o.typ, 'vorlage.md'))
        const text = fs.existsSync(vorlage) ? fs.readFileSync(vorlage, 'utf-8').replace(/\{\{titel\}\}/g, o.titel) : `# ${o.titel}\n`
        writeFileAtomic(ziel, text)
      }
    } else {
      a.daten = 'daten.json'
      const vorlage = readJson<Record<string, unknown>>(sprachDatei(path.join(TYPEN, o.typ, 'vorlage.json')), {})
      // Ein Designsystem nennt nur die Kennung des Systems; aufgelöst wird sie gegen die Sammelordner.
      writeJson(path.join(dir, 'daten.json'), { ...vorlage, titel: o.titel, ...(o.typ === 'designsystem' ? { system: o.system ?? '' } : {}) })
    }
    writeJson(path.join(dir, 'artefakt.json'), a)
    return a
  }

  /** Entfernt ein Artefakt mit seinem Ordner. Quelldateien im Projekt bleiben stehen. */
  artefaktEntfernen(p: Projekt, aid: string): boolean {
    const a = this.artefakt(p, aid)
    if (!a || a.eingebaut) return false
    fs.rmSync(this.artefaktDir(p, a.id), { recursive: true, force: true })
    return true
  }

  /** Typen, die die Bibliothek anbietet (AF-03): jeder Ordner unter `typen/` mit `typ.json`. */
  typen(): { id: string; name: string; zweck: string }[] {
    let namen: string[] = []
    try { namen = fs.readdirSync(TYPEN) } catch { return [] }
    return namen
      .map((n) => ({ n, typ: readJson<{ name?: string; zweck?: string } | null>(sprachDatei(path.join(TYPEN, n, 'typ.json')), null) }))
      .filter((x) => x.typ)
      .map((x) => ({ id: x.n, name: x.typ!.name || x.n, zweck: x.typ!.zweck || '' }))
  }

  /** Projektvorlagen liegen als JSON neben den Typen und lassen sich dort ergänzen. */
  vorlagen(): Vorlage[] {
    const dir = path.join(TYPEN, '_vorlagen')
    let namen: string[] = []
    try { namen = fs.readdirSync(dir) } catch { return [] }
    return namen.filter((n) => /^[^.]+\.json$/.test(n)).sort()
      .map((n) => ({ n, v: readJson<Partial<Vorlage> | null>(sprachDatei(path.join(dir, n)), null) }))
      .filter((x) => x.v && Array.isArray(x.v.artefakte))
      .map((x) => ({ id: x.n.replace(/\.json$/, ''), name: x.v!.name || x.n, zweck: x.v!.zweck || '', git: !!x.v!.git, artefakte: x.v!.artefakte! }))
  }

  /** Kurzanleitung eines Typs für Agenten (AF-14). */
  anleitung(typ: string): string {
    try { return fs.readFileSync(sprachDatei(path.join(TYPEN, typ, 'AGENT.md')), 'utf-8').trim().replace(/\{\{name\}\}/g, nutzer()) } catch { return '' }
  }
}

const STAENDE: Veroeffentlichung[] = ['privat', 'vorbereitet', 'veroeffentlicht']

function metaAus(d: Partial<ProjektDatei>): ProjektMeta {
  const m = (d.meta && typeof d.meta === 'object' ? d.meta : {}) as Partial<ProjektMeta>
  return {
    veroeffentlichung: m.veroeffentlichung && STAENDE.includes(m.veroeffentlichung) ? m.veroeffentlichung : 'privat',
    ...(typeof m.lizenz === 'string' && m.lizenz ? { lizenz: m.lizenz } : {}),
    ...(typeof m.ort === 'string' && m.ort ? { ort: m.ort } : {}),
    grundregel: m.grundregel !== false,
  }
}

/**
 * Regeln, die aus den Angaben folgen (PS-18). Ihr Ort ist das Projektblatt: es zeigt sie neben den Vorgaben,
 * und das Briefing nennt sie. Eigene Regeln bleiben Vorgaben im Projektblatt.
 */
export function metaRegeln(m: ProjektMeta): string[] {
  const r: string[] = []
  if (m.veroeffentlichung !== 'privat' && m.grundregel) r.push(t('meta.regel.oeffentlich'))
  if (m.veroeffentlichung !== 'privat' && m.lizenz) r.push(t('meta.regel.lizenz', { lizenz: m.lizenz }))
  return r
}

/** Derselbe Inhalt, gleich in welcher Reihenfolge die Felder stehen; Felder ohne Wert zählen nicht (wie in JSON). */
function gleich(a: unknown, b: unknown): boolean {
  const ordnen = (x: unknown): unknown => Array.isArray(x) ? x.map(ordnen)
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([k], [l]) => (k < l ? -1 : k > l ? 1 : 0)).map(([k, v]) => [k, ordnen(v)]))
    : x
  return JSON.stringify(ordnen(a)) === JSON.stringify(ordnen(b))
}

const kennungAus = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{3,63}$/i.test(id)

/**
 * Ordner unter einem Werkzeug, die zu seinen Mustern passen (R-74). Nur echte Ordner, keine Verweise (sie führten aus
 * dem Werkzeug hinaus), keine versteckten und keine, die das Suchen auch sonst überspringt (`node_modules`, …).
 */
function arbeitsOrdner(wurzel: string, muster: string[]): string[] {
  const aus = new Set<string>()
  for (const m of muster) {
    let stufe = [wurzel]
    for (const teil of m.split('/')) {
      const naechste: string[] = []
      for (const o of stufe) {
        if (!teil.includes('*')) {
          const x = path.join(o, teil)
          try { if (fs.lstatSync(x).isDirectory()) naechste.push(x) } catch { /* fehlt */ }
          continue
        }
        let namen: fs.Dirent[] = []
        try { namen = fs.readdirSync(o, { withFileTypes: true }) } catch { continue }
        for (const n of namen) if (n.isDirectory() && !n.name.startsWith('.') && !UEBERSPRINGEN.test(n.name) && teilPasst(teil, n.name)) naechste.push(path.join(o, n.name))
      }
      stufe = naechste.slice(0, MAX_ARBEITEN)
    }
    for (const o of stufe) if (aus.size < MAX_ARBEITEN) aus.add(o)
  }
  return [...aus]
}

/** Kennung aus `.coop/project.json` eines Ordners, wenn sie die Form einer Kennung hat. */
function dateiKennung(pfad: string): string | undefined {
  const id = readJson<{ id?: unknown }>(path.join(pfad, '.coop', 'project.json'), {}).id
  return kennungAus(id) ? id : undefined
}

function dienstSchluessel(p: Projekt, d: Dienst): string {
  // Bei einem gemeinsamen Dienst gehört zur Bestätigung auch, was die Briefings aller Sessions über ihn sagen:
  // ändert ein Projekt diese Angaben, gilt die Bestätigung nicht mehr.
  // Dazu zählen auch der Name des Dienstes und der des Projekts: beide stehen in der Zeile und kommen aus dem Projekt.
  const gemeinsam = d.gemeinsam ? `\ngemeinsam\n${d.name}\n${p.name}\n${d.url}\n${d.zweck ?? ''}\n${d.hilfe ?? ''}` : ''
  // Ein eigener Dienst mit Zweck oder Hilfe-Adresse steht im Briefing seines Projekts: auch diese Zeile gehört zur Bestätigung.
  // Ohne solche Angaben bleibt der Schlüssel, wie er war; frühere Bestätigungen gelten weiter.
  const eigen = !d.gemeinsam && (d.zweck || d.hilfe) ? `\nbriefing\n${d.name}\n${d.url}\n${d.zweck ?? ''}\n${d.hilfe ?? ''}` : ''
  return crypto.createHash('sha1').update(`${p.pfad}\n${d.start}${gemeinsam}${eigen}`).digest('hex')
}
