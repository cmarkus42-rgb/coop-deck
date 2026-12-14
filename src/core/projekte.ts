/** Project-Spaces und ihre Artefakte. Das Deck verweist auf Verzeichnisse, es kopiert nichts (PS-01). */
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { Ablage, HOME, TYPEN, ensureDir, readJson, readJsonStreng, writeJson, writeFileAtomic, innerhalb, nutzer } from './basis'
import { t, sprache, gebiet } from '../texte'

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
  projekte: Record<string, { pfad: string; name?: string; favorit?: boolean; ausgeblendet?: boolean; zuletzt?: number; cli?: CliId; autostart?: Projekt['autostart']; ordner?: WeitererOrdner[]; festgeschrieben?: boolean; ordnerOffen?: boolean }>
  dienstFreigaben: Record<string, true>
}

const MARKER = ['CLAUDE.md', 'AGENTS.md', '.git', '.coop', 'package.json']
const UEBERSPRINGEN = /^(node_modules|dist|out|build|\..*|.*worktrees.*|_wt|backups?|backup-logs)$/i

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

  constructor() {
    this.reg = new Ablage<Register>(path.join(HOME, 'projekte.json'), 1, () => ({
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
        if (r.wurzeln.includes(pfad)) continue
        if (!MARKER.some((m) => fs.existsSync(path.join(pfad, m)))) continue
        this.eintragen(pfad)
      }
    }
    this.reg.save()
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
      if (!e) { r.projekte[kennung] = { pfad, festgeschrieben: true }; return kennung }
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
    if (!Object.hasOwn(r.projekte, pid)) r.projekte[pid] = { pfad }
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

  hinzufuegen(pfad: string): Projekt | null {
    const abs = path.resolve(pfad.replace(/^~/, os.homedir()))
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return null
    const pid = this.eintragen(abs)
    this.reg.save()
    return this.get(pid)
  }

  liste(): Projekt[] {
    this.wiederfinden()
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
    }
  }

  /** Angaben zum Projekt setzen (PS-17). */
  metaSetzen(pid: string, m: Partial<ProjektMeta>): Projekt | null {
    const p = this.get(pid)
    if (!p) return null
    const d = this.datei(p)
    const zeile = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '') || undefined
    const v: Veroeffentlichung = m.veroeffentlichung && STAENDE.includes(m.veroeffentlichung) ? m.veroeffentlichung : 'privat'
    const ort = zeile(m.ort, 300)
    d.meta = { veroeffentlichung: v, lizenz: zeile(m.lizenz, 60), ort: ort && /^https?:\/\/\S+$/.test(ort) ? ort : undefined, ...(m.grundregel === false ? { grundregel: false } : {}) }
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
   * Schreibt die Kennung in `.coop/project.json`, wenn das Projekt einen `.coop`-Ordner hat und dort noch keine
   * steht. Ohne `.coop` entsteht nichts (PS-08); die Kennung kommt dann mit der ersten Datei des Decks.
   */
  kennungFestschreiben(p: Projekt): void {
    if (!p.hatCoop) return
    // Gerade unlesbar: dann ist offen, ob eine Kennung darin steht. Beim nächsten Öffnen wieder.
    try { readJsonStreng(path.join(coopDir(p), 'project.json'), {}) } catch { return }
    const d = this.datei(p)
    if (!d.id) return this.dateiSchreiben(p, d)
    // Steht die eigene Kennung schon in der Datei (etwa von einem anderen Werkzeug geschrieben), gilt sie als festgeschrieben.
    const e = this.eintrag(p.id)
    if (d.id === p.id && e && !e.festgeschrieben) { e.festgeschrieben = true; this.reg.save() }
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

  /** Schreibt `.coop/project.json`, immer mit der Kennung des Projekts vorn. */
  dateiSchreiben(p: Projekt, d: ProjektDatei): void {
    const { format, id: _alt, ...rest } = d
    // `d` stammt aus `datei()`; war die Datei dabei unlesbar, fehlen darin Dienste und Angaben. Dann nicht schreiben.
    readJsonStreng(path.join(coopDir(p), 'project.json'), {})
    writeJson(path.join(coopDir(p), 'project.json'), { format, id: p.id, ...rest })
    const e = this.eintrag(p.id)
    if (e && !e.festgeschrieben) { e.festgeschrieben = true; this.reg.save() }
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

/** Kennung aus `.coop/project.json` eines Ordners, wenn sie die Form einer Kennung hat. */
function dateiKennung(pfad: string): string | undefined {
  const id = readJson<{ id?: unknown }>(path.join(pfad, '.coop', 'project.json'), {}).id
  return typeof id === 'string' && /^[a-z0-9][a-z0-9-]{3,63}$/i.test(id) ? id : undefined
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
