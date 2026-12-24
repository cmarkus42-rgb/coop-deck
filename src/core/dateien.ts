/**
 * Dateibrowser, Serverteil (R-47): Ordner listen, Dateien lesen, Text speichern, Rohdaten für Bild, Ton, Film und PDF.
 *
 * Abgeschlossener Baustein: Er kennt nur Node und einen Projektordner, nichts vom Rest des Kerns. Der Server
 * bindet ihn mit einem Aufruf von `anfrage` ein. Fehler tragen eine Kennung (`grund`), keinen Satz; die Seite
 * übersetzt sie. So lässt sich die Datei unverändert in ein anderes Programm mit demselben Aufbau legen.
 *
 * Schutz, in dieser Reihenfolge geprüft, erst am genannten Pfad, dann an seinem wirklichen Ziel (Symlinks):
 *   ausserhalb  der Pfad verlässt den Projektordner (`..`, absolut, Symlink hinaus oder ins Leere)
 *   git         `.git/` wird weder gelesen noch geschrieben
 *   geheim      Namen, die auf Zugangsdaten deuten: stehen im Baum, ihr Inhalt wird nie ausgeliefert oder geschrieben.
 *               Leer anlegen und im Texteditor des Systems öffnen geht (`anlegen`, `extern`): der Inhalt bleibt draußen.
 *   verwaltung  `.coop/` wird gelesen, aber nicht geschrieben (dafür gibt es die Artefakte)
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import http from 'http'
import { execFileSync } from 'child_process'

export const GRENZEN = {
  /** Größe eines Ausschnitts in Bytes; gerade, damit ein Schnitt in lauter Zwei-Byte-Zeichen aufgeht. */
  ausschnitt: 256 * 1024,
  /** Bis hierher wird eine Datei ganz geladen und lässt sich bearbeiten. */
  bearbeiten: 512 * 1024,
  /** So viele Einträge eines Ordners kommen höchstens zurück. */
  eintraege: 2000,
  /** So viele Treffer nennt die Suche. */
  treffer: 80,
  /** So viele Dateien sieht die Suche höchstens an. */
  suchDateien: 50000,
  /** So groß darf eine abgelegte Datei sein (Einfügen, Ablegen von außen). */
  ablage: 100 * 1024 * 1024,
}

export type Grund = 'ausserhalb' | 'git' | 'geheim' | 'verwaltung' | 'fehlt' | 'keinOrdner' | 'keineDatei' | 'keinText' | 'kodierung' | 'zuGross' | 'name' | 'gibtEs' | 'hinein' | 'keinPapierkorb' | 'keinEditor' | 'keinDateimanager' | 'enthaelt'
export type Art = 'text' | 'bild' | 'audio' | 'video' | 'pdf' | 'binaer'

export class DateiFehler extends Error {
  constructor(public grund: Grund) { super(grund) }
}

export interface Eintrag {
  name: string
  /** Pfad ab dem Projektordner, mit `/`. */
  pfad: string
  art: 'ordner' | 'datei'
  groesse: number
  zeit: number
  /** Von git ignoriert oder auf der festen Liste; nur mit dem Schalter sichtbar. */
  ignoriert?: true
  /** Im Baum zu sehen, aber nicht zu öffnen. */
  gesperrt?: Grund
}
export interface Liste { pfad: string; git: boolean; eintraege: Eintrag[]; verborgen: number; gekuerzt: boolean }

export interface Inhalt {
  name: string
  pfad: string
  art: Art
  groesse: number
  zeit: number
  mime?: string
  /** Nur bei Text; Zeilenenden sind `\n`, ein BOM fehlt. */
  text?: string
  /** Die ganze Datei ist geladen (sonst ein Ausschnitt von `ab` bis `bis`, in Bytes). */
  ganz?: boolean
  ab?: number
  bis?: number
  /** SHA-256 des Inhalts auf der Platte; nur wenn `ganz`. Speichern verlangt sie zurück. */
  summe?: string
  zeilenende?: 'lf' | 'crlf'
  schreibbar?: boolean
  schreibSperre?: 'verwaltung' | 'kodierung' | 'ausschnitt'
}

export type Gespeichert =
  | { ok: true; summe: string; zeit: number }
  | { ok: false; grund: 'geaendert' | 'ohneStand'; summe?: string; zeit?: number; fehlt?: true }

// --- Arten -----------------------------------------------------------------

const MIME: Record<string, [Art, string]> = {
  png: ['bild', 'image/png'], jpg: ['bild', 'image/jpeg'], jpeg: ['bild', 'image/jpeg'], gif: ['bild', 'image/gif'], webp: ['bild', 'image/webp'],
  avif: ['bild', 'image/avif'], bmp: ['bild', 'image/bmp'], ico: ['bild', 'image/x-icon'], svg: ['bild', 'image/svg+xml'],
  mp3: ['audio', 'audio/mpeg'], wav: ['audio', 'audio/wav'], ogg: ['audio', 'audio/ogg'], oga: ['audio', 'audio/ogg'], opus: ['audio', 'audio/ogg'],
  m4a: ['audio', 'audio/mp4'], aac: ['audio', 'audio/aac'], flac: ['audio', 'audio/flac'],
  mp4: ['video', 'video/mp4'], m4v: ['video', 'video/mp4'], webm: ['video', 'video/webm'], mov: ['video', 'video/quicktime'], ogv: ['video', 'video/ogg'],
  pdf: ['pdf', 'application/pdf'],
}

/** Art nach der Endung. Was keine bekannte Medienendung hat, gilt als Text, bis der Inhalt das Gegenteil zeigt. */
export function artVon(name: string): { art: Art; mime?: string } {
  const m = MIME[path.extname(name).slice(1).toLowerCase()]
  return m ? { art: m[0], mime: m[1] } : { art: 'text' }
}

// --- Schutz ----------------------------------------------------------------

/** Was nie in einen Baum gehört, solange niemand danach fragt; ohne git die einzige Regel. */
const FEST = /^(node_modules|\.git|dist|out|build|release|target|__pycache__|\.venv|venv|\.next|\.cache|\.DS_Store|Thumbs\.db)$/
/** Auch mit git nie ohne Schalter: git selbst nennt sie nicht ignoriert. */
const IMMER = /^(\.git|\.DS_Store|Thumbs\.db)$/
const EINSTELLUNG = '(json|ya?ml|toml|ini|txt|env|xml|properties|conf|cfg|csv)'
const GEHEIM = new RegExp([
  '^\\.env(\\.|rc$|$)', '^id_[a-z0-9]+(\\.pub)?$', '\\.(pem|key|p12|pfx|jks|keystore)$',
  `^credentials?(\\.${EINSTELLUNG})?$`, `^secrets?(\\.${EINSTELLUNG})?$`,
  '^\\.(ssh|aws|gnupg|netrc|npmrc|pypirc)$', '^\\..*(secret|token|credential|armed)', '^\\..*\\.env$',
].join('|'), 'i')

// Verglichen wird, wie ein Dateisystem ohne Groß- und Kleinschreibung vergleicht (macOS, Windows): `.GIT` ist `.git`.
// Unsichtbare Zeichen, die HFS+ im Namen übergeht, fallen vorher heraus.
const gleich = (s: string) => s.normalize('NFC').replace(/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g, '').toLowerCase()

/** Die eine Liste für alle Dateiwege des Decks: auch `istGesperrt` in basis.ts fragt hier. */
export function gesperrterName(rel: string): 'git' | 'geheim' | null {
  const teile = rel.split(/[\\/]+/).filter(Boolean).map(gleich)
  if (teile.includes('.git')) return 'git'
  if (teile.some((s) => GEHEIM.test(s))) return 'geheim'
  return null
}

/** `ohneInhalt`: es geht nur um den Eintrag, nicht um seinen Inhalt; dann sperrt der Name von Zugangsdaten nicht. */
function sperre(rel: string, schreiben: boolean, ohneInhalt = false): Grund | null {
  const name = gesperrterName(rel)
  if (name && !(ohneInhalt && name === 'geheim')) return name
  if (schreiben && gleich(rel.split(/[\\/]+/).filter(Boolean)[0] ?? '') === '.coop') return 'verwaltung'
  return null
}

interface Ort { rel: string; abs: string; real: string; gibtEs: boolean }

/** Löst `rel` im Projektordner auf und prüft den Schutz; wirft `DateiFehler`. */
function ort(wurzel: string, rel: unknown, schreiben = false, ohneInhalt = false): Ort {
  if (typeof rel !== 'string' || rel.includes('\0') || path.isAbsolute(rel)) throw new DateiFehler('ausserhalb')
  // Kein `..`, auch wenn der Pfad danach wieder im Projekt landet: Pfade nennt der Baum, niemand rechnet sie aus.
  if (rel.split(/[\\/]/).includes('..')) throw new DateiFehler('ausserhalb')
  const r = path.resolve(wurzel)
  const abs = path.resolve(r, rel)
  if (abs !== r && !abs.startsWith(r + path.sep)) throw new DateiFehler('ausserhalb')
  const relNorm = path.relative(r, abs).split(path.sep).join('/')
  const hier = sperre(relNorm, schreiben, ohneInhalt)
  // Am wirklichen Ziel noch einmal. Gibt es den Pfad noch nicht, zählt der tiefste Eintrag, den es gibt, und zwar
  // der Eintrag selbst, nicht sein Ziel: ein Symlink ins Leere legte sonst eine Datei außerhalb an.
  const da = (p: string) => { try { fs.lstatSync(p); return true } catch { return false } }
  let realWurzel: string
  try { realWurzel = fs.realpathSync(r) } catch { throw new DateiFehler('fehlt') }
  let tief = abs
  while (tief !== r && !da(tief)) tief = path.dirname(tief)
  let real: string
  try { real = fs.realpathSync(tief) } catch { throw new DateiFehler('ausserhalb') }
  real = path.join(real, path.relative(tief, abs))
  if (real !== realWurzel && !real.startsWith(realWurzel + path.sep)) throw new DateiFehler('ausserhalb')
  const dort = sperre(path.relative(realWurzel, real), schreiben, ohneInhalt)
  // Ein Verweis hinaus wiegt schwerer als sein Name; unter den Sperren gilt die erste am Pfad, sonst die am Ziel.
  const grund = hier ?? dort
  if (grund) throw new DateiFehler(grund)
  return { rel: relNorm, abs, real, gibtEs: tief === abs }
}

// --- git -------------------------------------------------------------------

const gitMerk = new Map<string, { zeit: number; git: boolean }>()

// Die Konfiguration eines fremden Repositorys darf nichts ausführen: `core.fsmonitor` und Hooks starteten sonst Befehle.
export const GIT_SICHER = ['-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', '-c', 'core.hooksPath=/dev/null']
/**
 * Auflisten braucht kein Netz. Fehlt einem Teilklon ein Objekt, holte git es sonst vom Remote, und dessen Programm nennt
 * die Konfiguration des Projekts. Die leere Liste erlaubter Wege geht jeder `protocol.*`-Angabe dort vor.
 */
export const gitUmgebung = (): NodeJS.ProcessEnv => ({ ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' })

function git(wurzel: string, args: string[], eingabe?: string): { code: number; aus: string } {
  try {
    const aus = execFileSync('git', [...GIT_SICHER, '-C', wurzel, ...args], { env: gitUmgebung(), input: eingabe, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, timeout: 8000, stdio: ['pipe', 'pipe', 'ignore'] })
    return { code: 0, aus }
  } catch (e) {
    const f = e as { status?: number; stdout?: string }
    return { code: typeof f.status === 'number' ? f.status : 128, aus: String(f.stdout ?? '') }
  }
}

function hatGit(wurzel: string): boolean {
  const m = gitMerk.get(wurzel)
  if (m && Date.now() - m.zeit < 5000) return m.git
  const erg = git(wurzel, ['rev-parse', '--is-inside-work-tree'])
  const ja = erg.code === 0 && erg.aus.trim() === 'true'
  gitMerk.set(wurzel, { zeit: Date.now(), git: ja })
  return ja
}

/** Welche der Pfade git ignoriert. Ordner tragen `/` am Ende, damit Regeln wie `aus/` greifen. */
function gitIgnoriert(wurzel: string, pfade: string[]): Set<string> {
  if (!pfade.length) return new Set()
  const erg = git(wurzel, ['check-ignore', '-z', '--stdin'], pfade.join('\0') + '\0')
  return new Set(erg.code === 0 ? erg.aus.split('\0').filter(Boolean) : [])
}

// --- Liste -----------------------------------------------------------------

const ordnung = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0)

/** Einträge genau eines Ordners: Ordner zuerst, dann nach Name. Tiefer lädt erst die nächste Anfrage. */
export function liste(wurzel: string, rel: string, o: { ignoriertes?: boolean } = {}): Liste {
  const hier = ort(wurzel, rel || '')
  let st: fs.Stats
  try { st = fs.statSync(hier.real) } catch { throw new DateiFehler('fehlt') }
  if (!st.isDirectory()) throw new DateiFehler('keinOrdner')
  const namen = fs.readdirSync(hier.real, { withFileTypes: true })
  const mitGit = hatGit(wurzel)
  const roh: Eintrag[] = []
  for (const e of namen) {
    const pfad = hier.rel ? `${hier.rel}/${e.name}` : e.name
    const ein: Eintrag = { name: e.name, pfad, art: e.isDirectory() ? 'ordner' : 'datei', groesse: 0, zeit: 0 }
    try {
      const ziel = ort(wurzel, pfad)
      const s = fs.statSync(ziel.real)
      ein.art = s.isDirectory() ? 'ordner' : 'datei'
      ein.groesse = s.isDirectory() ? 0 : s.size
      ein.zeit = s.mtimeMs
    } catch (f) {
      // Ein Verweis ins Leere oder hinaus und alles Gesperrte bleibt sichtbar, aber zu.
      ein.gesperrt = f instanceof DateiFehler ? f.grund : 'ausserhalb'
      try { const s = fs.lstatSync(path.join(hier.real, e.name)); ein.zeit = s.mtimeMs; if (!s.isSymbolicLink() && !s.isDirectory()) ein.groesse = s.size } catch { /* ohne Angaben */ }
    }
    roh.push(ein)
  }
  const weg = mitGit
    ? gitIgnoriert(wurzel, roh.filter((e) => !IMMER.test(e.name)).map((e) => (e.art === 'ordner' ? `${e.pfad}/` : e.pfad)))
    : new Set<string>()
  let verborgen = 0
  const eintraege: Eintrag[] = []
  for (const e of roh) {
    const ignoriert = IMMER.test(e.name) || (mitGit ? weg.has(e.art === 'ordner' ? `${e.pfad}/` : e.pfad) : FEST.test(e.name))
    if (ignoriert) {
      // Zugangsdaten ignoriert git fast immer. Verborgen sähe es so aus, als gäbe es die Datei nicht.
      if (!o.ignoriertes && !(e.gesperrt === 'geheim' && e.art === 'datei')) { verborgen++; continue }
      e.ignoriert = true
    }
    eintraege.push(e)
  }
  eintraege.sort((a, b) => (a.art === b.art ? ordnung(a.name, b.name) : a.art === 'ordner' ? -1 : 1))
  const gekuerzt = eintraege.length > GRENZEN.eintraege
  return { pfad: hier.rel, git: mitGit, eintraege: gekuerzt ? eintraege.slice(0, GRENZEN.eintraege) : eintraege, verborgen, gekuerzt }
}

// --- Suche nach Namen ------------------------------------------------------

const suchMerk = new Map<string, { zeit: number; dateien: string[] }>()

function alleDateien(wurzel: string): string[] {
  const m = suchMerk.get(wurzel)
  if (m && Date.now() - m.zeit < 5000) return m.dateien
  let dateien: string[] = []
  if (hatGit(wurzel)) {
    const erg = git(wurzel, ['ls-files', '-co', '--exclude-standard', '-z'])
    dateien = erg.code === 0 ? erg.aus.split('\0').filter(Boolean).slice(0, GRENZEN.suchDateien) : []
  } else {
    const gehe = (rel: string) => {
      let es: fs.Dirent[] = []
      try { es = fs.readdirSync(path.join(wurzel, rel), { withFileTypes: true }) } catch { return }
      for (const e of es) {
        if (dateien.length >= GRENZEN.suchDateien) return
        if (FEST.test(e.name)) continue
        const r = rel ? `${rel}/${e.name}` : e.name
        // Verweise auf Ordner werden nicht verfolgt (kein Kreis, kein Weg hinaus); in Gesperrtes geht es nicht hinein.
        if (e.isDirectory()) { if (!sperre(r, false)) gehe(r) } else dateien.push(r)
      }
    }
    gehe('')
  }
  suchMerk.set(wurzel, { zeit: Date.now(), dateien })
  return dateien
}

/** Dateien, deren Pfad alle Wörter der Anfrage enthält. Treffer im Namen zuerst, dann die kürzeren Pfade. */
export function suche(wurzel: string, frage: string): { treffer: { pfad: string; name: string; gesperrt?: Grund }[]; mehr: boolean } {
  const woerter = String(frage ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!woerter.length) return { treffer: [], mehr: false }
  const gefunden: { pfad: string; name: string; rang: number; gesperrt?: Grund }[] = []
  for (const pfad of alleDateien(path.resolve(wurzel))) {
    const klein = pfad.toLowerCase()
    if (!woerter.every((w) => klein.includes(w))) continue
    const s = sperre(pfad, false)
    if (s === 'git') continue
    const name = pfad.slice(pfad.lastIndexOf('/') + 1)
    const imNamen = woerter.every((w) => name.toLowerCase().includes(w))
    gefunden.push({ pfad, name, rang: (imNamen ? 0 : 100000) + pfad.length, ...(s ? { gesperrt: s } : {}) })
  }
  gefunden.sort((a, b) => a.rang - b.rang || ordnung(a.pfad, b.pfad))
  return { treffer: gefunden.slice(0, GRENZEN.treffer).map(({ rang: _r, ...t }) => t), mehr: gefunden.length > GRENZEN.treffer }
}

// --- Lesen -----------------------------------------------------------------

const summeVon = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex')
const hatBom = (b: Buffer) => b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf
const istBinaer = (b: Buffer) => b.subarray(0, 8192).includes(0)

function dekodieren(b: Buffer): { text: string; utf8: boolean } {
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b), utf8: true } } catch { return { text: b.toString('latin1'), utf8: false } }
}

/**
 * Liest eine Datei. Text bis `GRENZEN.bearbeiten` kommt ganz und mit Prüfsumme; größerer Text als Ausschnitt ab
 * `o.ab`, an einer Zeilengrenze geschnitten und nie mitten im Zeichen. Bild, Ton, Film, PDF und Binäres tragen
 * keinen Inhalt: die Seite holt Medien über `roh`.
 */
export function lesen(wurzel: string, rel: string, o: { ab?: number } = {}): Inhalt {
  const hier = ort(wurzel, rel)
  let st: fs.Stats
  try { st = fs.statSync(hier.real) } catch { throw new DateiFehler('fehlt') }
  if (!st.isFile()) throw new DateiFehler('keineDatei')
  const { art, mime } = artVon(hier.rel)
  const kopf: Inhalt = { name: path.basename(hier.rel), pfad: hier.rel, art, groesse: st.size, zeit: st.mtimeMs, ...(mime ? { mime } : {}) }
  if (art !== 'text') return kopf
  const verwaltung = sperre(hier.rel, true) === 'verwaltung' || sperre(path.relative(fs.realpathSync(path.resolve(wurzel)), hier.real), true) === 'verwaltung'
  const ab = Math.max(0, Math.floor(Number(o.ab) || 0))
  if (st.size <= GRENZEN.bearbeiten && !ab) {
    const roh = fs.readFileSync(hier.real)
    if (istBinaer(roh)) return { ...kopf, art: 'binaer' }
    const { text, utf8 } = dekodieren(hatBom(roh) ? roh.subarray(3) : roh)
    const crlf = text.includes('\r\n')
    const schreibSperre = verwaltung ? 'verwaltung' as const : !utf8 ? 'kodierung' as const : undefined
    return { ...kopf, text: crlf ? text.replace(/\r\n/g, '\n') : text, ganz: true, ab: 0, bis: st.size, summe: summeVon(roh), zeilenende: crlf ? 'crlf' : 'lf', schreibbar: !schreibSperre, ...(schreibSperre ? { schreibSperre } : {}) }
  }
  const puffer = Buffer.alloc(Math.min(GRENZEN.ausschnitt + 4, Math.max(0, st.size - ab)))
  const fd = fs.openSync(hier.real, 'r')
  let n = 0
  try { n = fs.readSync(fd, puffer, 0, puffer.length, ab) } finally { fs.closeSync(fd) }
  let ende = Math.min(n, GRENZEN.ausschnitt)
  if (ab + ende < st.size) {
    const umbruch = puffer.lastIndexOf(0x0a, ende - 1)
    if (umbruch >= 0) ende = umbruch + 1
    else while (ende > 0 && (puffer[ende] & 0xc0) === 0x80) ende--
  }
  let stueck = puffer.subarray(0, ende)
  if (istBinaer(stueck)) return { ...kopf, art: 'binaer' }
  if (!ab && hatBom(stueck)) stueck = stueck.subarray(3)
  const { text } = dekodieren(stueck)
  return { ...kopf, text: text.replace(/\r\n/g, '\n'), ganz: false, ab, bis: ab + ende, zeilenende: text.includes('\r\n') ? 'crlf' : 'lf', schreibbar: false, schreibSperre: verwaltung ? 'verwaltung' : 'ausschnitt' }
}

// --- Speichern -------------------------------------------------------------

/**
 * Speichert Text. Ohne `trotzdem` nur, wenn die Datei noch den Inhalt hat, der geladen wurde (`summe`): sonst
 * kommt `{ ok: false }` mit dem Stand auf der Platte zurück, und die Seite fragt. Der Zeitstempel allein gilt
 * nicht als Änderung. Geschrieben wird über eine zweite Datei im selben Ordner und Umbenennen; Zeilenenden, BOM
 * und Rechte der Datei bleiben, ein Symlink im Projekt bleibt einer.
 */
export function speichern(wurzel: string, rel: string, text: string, o: { summe?: string; zeit?: number; trotzdem?: boolean } = {}): Gespeichert {
  if (typeof text !== 'string') throw new DateiFehler('keinText')
  if (Buffer.byteLength(text) > GRENZEN.bearbeiten) throw new DateiFehler('zuGross')
  const hier = ort(wurzel, rel, true)
  if (artVon(hier.rel).art !== 'text') throw new DateiFehler('keinText')
  let st: fs.Stats | null = null
  try { st = fs.statSync(hier.real) } catch { /* fehlt */ }
  if (st && !st.isFile()) throw new DateiFehler('keineDatei')
  let alt: Buffer | null = null
  if (st) {
    alt = fs.readFileSync(hier.real)
    if (istBinaer(alt)) throw new DateiFehler('keinText')
    if (!dekodieren(alt).utf8) throw new DateiFehler('kodierung')
  } else {
    let eltern: fs.Stats | null = null
    try { eltern = fs.statSync(path.dirname(hier.real)) } catch { /* fehlt */ }
    if (!eltern?.isDirectory()) throw new DateiFehler('fehlt')
  }
  if (!o.trotzdem) {
    if (!alt) return { ok: false, grund: 'geaendert', fehlt: true }
    const jetzt = summeVon(alt)
    if (!o.summe) return { ok: false, grund: 'ohneStand', summe: jetzt, zeit: st!.mtimeMs }
    if (o.summe !== jetzt) return { ok: false, grund: 'geaendert', summe: jetzt, zeit: st!.mtimeMs }
  }
  let neu = text.replace(/\r\n/g, '\n')
  if (alt && alt.includes('\r\n')) neu = neu.replace(/\n/g, '\r\n')
  const daten = Buffer.concat([alt && hatBom(alt) ? Buffer.from([0xef, 0xbb, 0xbf]) : Buffer.alloc(0), Buffer.from(neu, 'utf-8')])
  const tmp = path.join(path.dirname(hier.real), `.${path.basename(hier.real)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`)
  try {
    fs.writeFileSync(tmp, daten, st ? { mode: st.mode & 0o777 } : {})
    if (st) fs.chmodSync(tmp, st.mode & 0o777)
    fs.renameSync(tmp, hier.real)
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }) } catch { /* nichts liegen lassen, soweit es geht */ }
    throw e
  }
  suchMerk.delete(path.resolve(wurzel))
  return { ok: true, summe: summeVon(daten), zeit: fs.statSync(hier.real).mtimeMs }
}

// --- Anlegen, Verschieben, Löschen, Ablegen ---------------------------------

const gibtEsEintrag = (p: string) => { try { fs.lstatSync(p); return true } catch { return false } }
const istOrdner = (p: string) => { try { return fs.statSync(p).isDirectory() } catch { return false } }

/** Ein Name ist ein einzelner Eintrag: kein Pfad, kein Steuerzeichen, nicht `.` oder `..`. */
function nameGut(name: unknown): string {
  const n = typeof name === 'string' ? name.trim() : ''
  // eslint-disable-next-line no-control-regex
  if (!n || n === '.' || n === '..' || /[\\/:\u0000-\u001f\u007f]/.test(n) || Buffer.byteLength(n) > 255) throw new DateiFehler('name')
  return n
}

/** Erster freier Name im Ordner: `bild.png`, `bild 2.png`, `bild 3.png` … */
function frei(ordner: string, name: string, alsOrdner: boolean): string {
  if (!gibtEsEintrag(path.join(ordner, name))) return name
  const punkt = alsOrdner ? -1 : name.lastIndexOf('.')
  const stamm = punkt > 0 ? name.slice(0, punkt) : name
  const rest = punkt > 0 ? name.slice(punkt) : ''
  for (let i = 2; i < 10000; i++) { const n = `${stamm} ${i}${rest}`; if (!gibtEsEintrag(path.join(ordner, n))) return n }
  throw new DateiFehler('gibtEs')
}

/** Der Eintrag selbst, nicht sein Ziel: ein Symlink wird als Symlink verschoben und gelöscht. Nie der Projektordner. */
function eintrag(wurzel: string, rel: string): { rel: string; pfad: string } {
  const hier = ort(wurzel, rel, true)
  if (!hier.rel) throw new DateiFehler('name')
  const eltern = ort(wurzel, hier.rel.includes('/') ? hier.rel.slice(0, hier.rel.lastIndexOf('/')) : '', true)
  const pfad = path.join(eltern.real, path.basename(hier.rel))
  if (!gibtEsEintrag(pfad)) throw new DateiFehler('fehlt')
  return { rel: hier.rel, pfad }
}

/**
 * Liegt in dem Ordner etwas Gesperrtes (`.git`, ein Name von Zugangsdaten)? Dann wird er als Ganzes weder verschoben
 * noch gelöscht: was einzeln gesperrt ist, geht auch nicht huckepack. Bauordner (`node_modules` …) werden nicht
 * durchsucht, und nach 50 000 Einträgen ist Schluss.
 */
function enthaeltGesperrtes(ordner: string): boolean {
  let n = 0
  const gehe = (d: string): boolean => {
    let es: fs.Dirent[] = []
    try { es = fs.readdirSync(d, { withFileTypes: true }) } catch { return false }
    for (const e of es) {
      if (++n > 50000) return false
      if (sperre(e.name, false)) return true
      if (e.isDirectory() && !FEST.test(e.name) && gehe(path.join(d, e.name))) return true
    }
    return false
  }
  return gehe(ordner)
}

function zielOrdner(wurzel: string, rel: string): Ort {
  const o = ort(wurzel, rel, true)
  if (!istOrdner(o.real)) throw new DateiFehler(o.gibtEs ? 'keinOrdner' : 'fehlt')
  return o
}

/**
 * Legt eine leere Datei oder einen Ordner an. Was es gibt, bleibt; mit `frei` bekommt das Neue den nächsten freien Namen.
 * Eine Datei mit dem Namen von Zugangsdaten entsteht auch, lesbar nur für den Besitzer, und nie unter einem zweiten Namen:
 * `secrets 2.yaml` wäre nicht mehr gesperrt.
 */
export function anlegen(wurzel: string, ordner: string, name: unknown, art: 'datei' | 'ordner', o: { frei?: boolean } = {}): { pfad: string } {
  const eltern = zielOrdner(wurzel, ordner)
  const gut = nameGut(name)
  const geheim = art === 'datei' && gesperrterName(gut) === 'geheim'
  const n = o.frei && !geheim ? frei(eltern.real, gut, art === 'ordner') : gut
  const rel = eltern.rel ? `${eltern.rel}/${n}` : n
  if (geheim && gibtEsEintrag(path.join(eltern.real, n))) throw new DateiFehler('gibtEs')
  ort(wurzel, rel, true, geheim)
  const pfad = path.join(eltern.real, n)
  try {
    if (art === 'ordner') fs.mkdirSync(pfad)
    else fs.writeFileSync(pfad, '', { flag: 'wx', ...(geheim ? { mode: 0o600 } : {}) })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new DateiFehler('gibtEs')
    throw e
  }
  suchMerk.delete(path.resolve(wurzel))
  return { pfad: rel }
}

/** Verschiebt oder benennt um (`name`). Überschrieben wird nie; ein Ordner geht nicht in sich selbst. */
export function verschieben(wurzel: string, von: string, nachOrdner: string, name?: unknown): { pfad: string } {
  const quelle = eintrag(wurzel, von)
  const eltern = zielOrdner(wurzel, nachOrdner)
  const n = nameGut(name ?? path.basename(quelle.rel))
  const rel = eltern.rel ? `${eltern.rel}/${n}` : n
  if (rel === quelle.rel) return { pfad: rel }
  ort(wurzel, rel, true)
  const st = fs.lstatSync(quelle.pfad)
  if (st.isDirectory()) {
    const q = fs.realpathSync(quelle.pfad)
    if (eltern.real === q || eltern.real.startsWith(q + path.sep)) throw new DateiFehler('hinein')
    if (enthaeltGesperrtes(quelle.pfad)) throw new DateiFehler('enthaelt')
  }
  // Ein relativer Verweis zeigt am neuen Ort woandershin: aus dem Projekt hinaus darf er dort nicht führen.
  if (st.isSymbolicLink()) {
    const zeigt = fs.readlinkSync(quelle.pfad)
    if (!path.isAbsolute(zeigt)) {
      const dann = path.resolve(eltern.real, zeigt)
      const realWurzel = fs.realpathSync(path.resolve(wurzel))
      if (dann !== realWurzel && !dann.startsWith(realWurzel + path.sep)) throw new DateiFehler('ausserhalb')
      if (sperre(path.relative(realWurzel, dann), true)) throw new DateiFehler(sperre(path.relative(realWurzel, dann), true)!)
    }
  }
  const ziel = path.join(eltern.real, n)
  // Derselbe Eintrag unter anderer Schreibweise (`a.txt` → `A.txt` ohne Groß- und Kleinschreibung) ist kein fremdes Ziel.
  let dort: fs.Stats | null = null
  try { dort = fs.lstatSync(ziel) } catch { /* frei */ }
  if (dort && !(dort.ino === st.ino && dort.dev === st.dev && path.dirname(ziel) === path.dirname(quelle.pfad))) throw new DateiFehler('gibtEs')
  fs.renameSync(quelle.pfad, ziel)
  suchMerk.delete(path.resolve(wurzel))
  return { pfad: rel }
}

type Extern = 'editor' | 'ordner'
let editor: ((pfad: string) => Promise<Extern>) | null = null
/** Das Programm nennt, wie eine Datei außerhalb aufgeht: im Texteditor oder, wo es keinen festen gibt, als Eintrag in ihrem Ordner. */
export function editorSetzen(fn: ((pfad: string) => Promise<Extern>) | null): void { editor = fn }

/**
 * Öffnet eine Datei im Texteditor des Systems. So kommt der Mensch an Zugangsdaten, ohne dass ihr Inhalt durch das Deck
 * läuft: die Antwort nennt nur, wo sie aufging. Nie über die Zuordnung der Endung, sonst startete ein Skript.
 */
export async function extern(wurzel: string, rel: string): Promise<{ ok: true; wo: Extern }> {
  const hier = ort(wurzel, rel, true, true)
  if (!hier.rel) throw new DateiFehler('keineDatei')
  if (hier.rel.includes('/')) ort(wurzel, hier.rel.slice(0, hier.rel.lastIndexOf('/')), true)
  let st: fs.Stats
  try { st = fs.statSync(hier.real) } catch { throw new DateiFehler('fehlt') }
  if (!st.isFile()) throw new DateiFehler('keineDatei')
  // Ein Schlüsselspeicher (`.p12`) ist kein Text; ein Texteditor zerstörte ihn beim Sichern.
  const kopf = Buffer.alloc(Math.min(8192, st.size))
  const fd = fs.openSync(hier.real, 'r')
  try { fs.readSync(fd, kopf, 0, kopf.length, 0) } finally { fs.closeSync(fd) }
  if (istBinaer(kopf)) throw new DateiFehler('keinText')
  if (!editor) throw new DateiFehler('keinEditor')
  return { ok: true, wo: await editor(hier.real) }
}

let zeiger: ((pfad: string) => Promise<void>) | null = null
/** Das Programm nennt, wie ein Eintrag im Dateimanager des Systems gezeigt wird (Finder, unter Linux der Dateimanager). */
export function zeigerSetzen(fn: ((pfad: string) => Promise<void>) | null): void { zeiger = fn }

/**
 * Zeigt Datei oder Ordner markiert in seinem Ordner im Dateimanager. Der Inhalt läuft dabei nicht durch das Deck,
 * darum auch für Zugangsdaten; `.git/` bleibt zu.
 */
export async function zeigen(wurzel: string, rel: string): Promise<{ ok: true }> {
  const hier = ort(wurzel, rel, false, true)
  if (!gibtEsEintrag(hier.real)) throw new DateiFehler('fehlt')
  if (!zeiger) throw new DateiFehler('keinDateimanager')
  // Ohne offenes Fenster scheitert der Ruf; das ist kein Fehler des Kerns.
  try { await zeiger(hier.real) } catch { throw new DateiFehler('keinDateimanager') }
  return { ok: true }
}

let papierkorb: ((pfad: string) => Promise<void>) | null = null
/** Das Programm nennt, wie etwas in den Papierkorb des Systems kommt. Ohne das löscht der Baustein nichts. */
export function papierkorbSetzen(fn: ((pfad: string) => Promise<void>) | null): void { papierkorb = fn }

/** Legt Datei oder Ordner in den Papierkorb. Endgültig gelöscht wird hier nie. */
export async function loeschen(wurzel: string, rel: string): Promise<{ ok: true }> {
  const hier = eintrag(wurzel, rel)
  if (fs.lstatSync(hier.pfad).isDirectory() && enthaeltGesperrtes(hier.pfad)) throw new DateiFehler('enthaelt')
  if (!papierkorb) throw new DateiFehler('keinPapierkorb')
  await papierkorb(hier.pfad)
  suchMerk.delete(path.resolve(wurzel))
  return { ok: true }
}

/**
 * Legt Bytes als neue Datei in `ordner` ab (Einfügen, Ablegen von außen). Fehlende Ordner auf dem Weg entstehen.
 * Überschrieben wird nie: gibt es den Namen, bekommt das Neue den nächsten freien.
 */
export function ablegen(wurzel: string, ordner: string, name: unknown, daten: Buffer): { pfad: string; name: string } {
  if (daten.length > GRENZEN.ablage) throw new DateiFehler('zuGross')
  const gut = nameGut(name)
  const eltern = ort(wurzel, ordner, true)
  if (eltern.gibtEs && !istOrdner(eltern.real)) throw new DateiFehler('keinOrdner')
  for (const teil of eltern.rel.split('/').filter(Boolean)) nameGut(teil)
  fs.mkdirSync(eltern.real, { recursive: true })
  for (let versuch = 0; versuch < 20; versuch++) {
    const n = frei(eltern.real, gut, false)
    const rel = eltern.rel ? `${eltern.rel}/${n}` : n
    ort(wurzel, rel, true)
    try { fs.writeFileSync(path.join(eltern.real, n), daten, { flag: 'wx' }) } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw e
    }
    suchMerk.delete(path.resolve(wurzel))
    return { pfad: rel, name: n }
  }
  throw new DateiFehler('gibtEs')
}

/** Zeit und Größe mehrerer Pfade in einem Zug: die Seite fragt damit nach, ob sich Offenes geändert hat. */
export function staende(wurzel: string, pfade: string[]): Record<string, { zeit: number; groesse: number } | null> {
  const aus: Record<string, { zeit: number; groesse: number } | null> = {}
  for (const p of pfade.slice(0, 200)) {
    try { const s = fs.statSync(ort(wurzel, p).real); aus[p] = { zeit: s.mtimeMs, groesse: s.isDirectory() ? 0 : s.size } } catch { aus[p] = null }
  }
  return aus
}

// --- Einbindung in den Server ----------------------------------------------

const STATUS: Record<Grund, number> = { ausserhalb: 403, git: 403, geheim: 403, verwaltung: 403, fehlt: 404, keinOrdner: 400, keineDatei: 400, keinText: 415, kodierung: 422, zuGross: 413, name: 422, gibtEs: 409, hinein: 422, keinPapierkorb: 501, keinEditor: 501, keinDateimanager: 501, enthaelt: 403 }
/** Rohdaten laufen in leerer Herkunft und laden nichts nach: ein SVG mit Skript führt nichts aus. */
const ROH_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:"

function antworten(res: http.ServerResponse, code: number, wert: unknown): void {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(wert))
}

async function koerper(req: http.IncomingMessage, max: number): Promise<string> {
  return (await koerperRoh(req, max)).toString('utf-8')
}

async function koerperRoh(req: http.IncomingMessage, max: number): Promise<Buffer> {
  const teile: Buffer[] = []
  let n = 0
  for await (const c of req) {
    n += (c as Buffer).length
    if (n > max) throw new DateiFehler('zuGross')
    teile.push(c as Buffer)
  }
  return Buffer.concat(teile)
}

function roh(req: http.IncomingMessage, res: http.ServerResponse, wurzel: string, rel: string): void {
  const hier = ort(wurzel, rel)
  let st: fs.Stats
  try { st = fs.statSync(hier.real) } catch { throw new DateiFehler('fehlt') }
  if (!st.isFile()) throw new DateiFehler('keineDatei')
  const { art, mime } = artVon(hier.rel)
  // Nur, was der Browser als Bild, Ton, Film oder PDF darstellt. HTML und Text kommen hier nie heraus.
  if (art === 'text' || !mime) throw new DateiFehler('keinText')
  const kopf: Record<string, string | number> = { 'content-type': mime, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': ROH_CSP, 'accept-ranges': 'bytes' }
  const bereich = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
  if (bereich && (bereich[1] || bereich[2])) {
    let von = bereich[1] ? Number(bereich[1]) : Math.max(0, st.size - Number(bereich[2]))
    let bis = bereich[1] && bereich[2] ? Math.min(Number(bereich[2]), st.size - 1) : st.size - 1
    if (!Number.isFinite(von) || !Number.isFinite(bis)) { von = 0; bis = st.size - 1 }
    if (von > bis || von >= st.size) { res.writeHead(416, { ...kopf, 'content-range': `bytes */${st.size}` }); res.end(); return }
    res.writeHead(206, { ...kopf, 'content-range': `bytes ${von}-${bis}/${st.size}`, 'content-length': bis - von + 1 })
    fs.createReadStream(hier.real, { start: von, end: bis }).on('error', () => res.destroy()).pipe(res)
    return
  }
  res.writeHead(200, { ...kopf, 'content-length': st.size })
  fs.createReadStream(hier.real).on('error', () => res.destroy()).pipe(res)
}

/**
 * Beantwortet eine Anfrage an den Dateibrowser eines Projekts. Der Server ruft das auf, nachdem er Zugang und
 * Herkunft geprüft hat: `teil` ist der Pfadteil hinter `…/dateien/` (`liste`, `inhalt`, `roh`, `suche`, `stand`, `neu`, `verschieben`,
 * `loeschen`, `ablage`, `extern`, `zeigen`).
 */
export async function anfrage(req: http.IncomingMessage, res: http.ServerResponse, wurzel: string, teil: string, url: URL): Promise<void> {
  const methode = req.method ?? 'GET'
  const pfad = url.searchParams.get('pfad') ?? ''
  try {
    if (teil === 'liste' && methode === 'GET') return antworten(res, 200, liste(wurzel, pfad, { ignoriertes: url.searchParams.get('ignoriertes') === '1' }))
    if (teil === 'inhalt' && methode === 'GET') return antworten(res, 200, lesen(wurzel, pfad, { ab: Number(url.searchParams.get('ab')) || 0 }))
    if (teil === 'inhalt' && methode === 'PUT') {
      const b = JSON.parse(await koerper(req, GRENZEN.bearbeiten * 7 + 4096)) as { text?: unknown; summe?: unknown; zeit?: unknown; trotzdem?: unknown }
      const erg = speichern(wurzel, pfad, b.text as string, { summe: typeof b.summe === 'string' ? b.summe : '', zeit: Number(b.zeit) || undefined, trotzdem: b.trotzdem === true })
      return antworten(res, erg.ok ? 200 : 409, erg)
    }
    if (teil === 'roh' && methode === 'GET') return roh(req, res, wurzel, pfad)
    if (teil === 'neu' && methode === 'POST') {
      const b = JSON.parse(await koerper(req, 8192)) as { name?: unknown; art?: unknown; frei?: unknown }
      return antworten(res, 200, anlegen(wurzel, pfad, b.name, b.art === 'ordner' ? 'ordner' : 'datei', { frei: b.frei === true }))
    }
    if (teil === 'verschieben' && methode === 'POST') {
      const b = JSON.parse(await koerper(req, 16384)) as { nach?: unknown; name?: unknown }
      return antworten(res, 200, verschieben(wurzel, pfad, typeof b.nach === 'string' ? b.nach : '', b.name ?? undefined))
    }
    if (teil === 'extern' && methode === 'POST') return antworten(res, 200, await extern(wurzel, pfad))
    if (teil === 'zeigen' && methode === 'POST') return antworten(res, 200, await zeigen(wurzel, pfad))
    if (teil === 'loeschen' && methode === 'POST') return antworten(res, 200, await loeschen(wurzel, pfad))
    if (teil === 'ablage' && methode === 'PUT') {
      if (Number(req.headers['content-length']) > GRENZEN.ablage) throw new DateiFehler('zuGross')
      return antworten(res, 200, ablegen(wurzel, pfad, url.searchParams.get('name'), await koerperRoh(req, GRENZEN.ablage)))
    }
    if (teil === 'suche' && methode === 'GET') return antworten(res, 200, suche(wurzel, url.searchParams.get('q') ?? ''))
    if (teil === 'stand' && methode === 'GET') return antworten(res, 200, { staende: staende(wurzel, url.searchParams.getAll('pfad')) })
    return antworten(res, 404, { grund: 'unbekannt' })
  } catch (e) {
    if (e instanceof DateiFehler) return antworten(res, STATUS[e.grund], { grund: e.grund })
    if (e instanceof SyntaxError) return antworten(res, 400, { grund: 'keinJson' })
    throw e
  }
}
