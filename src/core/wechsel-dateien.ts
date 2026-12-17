/**
 * Heimat wechseln (R-72): die Arbeit an den Dateien. Quelle: Verzeichnis bauen, Blöcke lesen, prüfen, dass sich nichts
 * geändert hat. Ziel: Nebenordner anlegen, Blöcke schreiben, prüfen, tauschen, verwerfen.
 *
 * Alles hier ist asynchron: Der Kern bedient währenddessen Fenster und Sessions weiter, auch bei großen Projekten.
 *
 * Was vom anderen Rechner kommt (Verzeichnis, Blöcke), gilt als fremd. Geschrieben wird nur in den Nebenordner, nur
 * an Pfade aus dem geprüften Verzeichnis (`manifestPruefen`), und nie durch einen Verweis: Verweise entstehen erst, wenn
 * alle Dateien geschrieben und geprüft sind, und jeder wird danach darauf geprüft, wohin er wirklich führt.
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { stempel } from './basis'
import { ausschlussMuster, ausschlussPruefer, linkZielGueltig, zielRechte, type MEintrag, type Manifest } from './wechsel-regeln'

/** Für Tests: ein Schreibfehler an einer bestimmten Stelle (Platte voll). */
export const pruefstand: { schreibfehler?: (rel: string, von: number) => NodeJS.ErrnoException | null } = {}

const posix = (rel: string) => rel.split(path.sep).join('/')
const abs = (wurzel: string, rel: string) => path.join(wurzel, ...rel.split('/'))

async function summe(datei: string): Promise<string> {
  const h = crypto.createHash('sha256')
  await new Promise<void>((ja, nein) => {
    const s = fs.createReadStream(datei, { highWaterMark: 1024 * 1024 })
    s.on('data', (d) => h.update(d))
    s.on('end', () => ja())
    s.on('error', nein)
  })
  return h.digest('hex')
}

/** Liest die Ausschlussliste des Projekts; ohne Datei gilt die Vorgabe. */
/** Der Text der Ausschlussliste eines Projekts, `null` ohne Datei. */
export async function ausschlussDatei(projekt: string): Promise<string | null> {
  try { return await fs.promises.readFile(path.join(projekt, '.coop', 'heimat-ausschluss.txt'), 'utf-8') } catch { return null }
}

export async function ausschlussLesen(projekt: string): Promise<string[]> {
  try { return ausschlussMuster(await fs.promises.readFile(path.join(projekt, '.coop', 'heimat-ausschluss.txt'), 'utf-8')) } catch { return ausschlussMuster(null) }
}

// --- Quelle ------------------------------------------------------------------------

/**
 * Verzeichnis des Projekts: Ordner, Dateien mit Größe, Zeit und Prüfsumme, Verweise, die im Projekt bleiben.
 * Ausgeschlossen wird nach der Liste; Verweise nach außen, Sockets und Geräte kommen nicht mit und stehen in
 * `uebersprungen`.
 */
export async function manifestBauen(wurzel: string, nr: string, muster: string[]): Promise<Manifest> {
  const weg = ausschlussPruefer(muster)
  const eintraege: MEintrag[] = []
  const ausgeschlossen: string[] = []
  const uebersprungen: string[] = []
  let dateien = 0
  let bytes = 0
  const gehe = async (ordner: string): Promise<void> => {
    const namen = (await fs.promises.readdir(path.join(wurzel, ordner))).sort()
    for (const n of namen) {
      const rel = ordner ? `${ordner}/${n}` : n
      if (weg(rel)) { ausgeschlossen.push(rel); continue }
      const a = abs(wurzel, rel)
      const st = await fs.promises.lstat(a)
      if (st.isDirectory()) {
        eintraege.push({ art: 'ordner', p: rel, r: st.mode & 0o777 })
        await gehe(rel)
      } else if (st.isFile()) {
        eintraege.push({ art: 'datei', p: rel, g: st.size, h: await summe(a), m: st.mtimeMs, r: st.mode & 0o777, ...(st.mode & 0o111 ? { x: true as const } : {}) })
        dateien++
        bytes += st.size
      } else if (st.isSymbolicLink()) {
        const ziel = await fs.promises.readlink(a)
        if (linkZielGueltig(rel, ziel)) eintraege.push({ art: 'link', p: rel, ziel })
        else uebersprungen.push(rel)
      } else uebersprungen.push(rel)
    }
  }
  await gehe('')
  return { nr, wurzel: (await fs.promises.stat(wurzel)).mode & 0o777, eintraege, dateien, bytes, ausgeschlossen, uebersprungen }
}

/** Ein Block einer Datei aus dem Verzeichnis. Der Pfad kommt aus dem Verzeichnis dieses Rechners, nie aus der Anfrage. */
export async function blockLesen(wurzel: string, e: Extract<MEintrag, { art: 'datei' }>, von: number, laenge: number): Promise<Buffer> {
  const fh = await fs.promises.open(abs(wurzel, e.p), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const b = Buffer.alloc(Math.max(0, Math.min(laenge, e.g - von)))
    const { bytesRead } = await fh.read(b, 0, b.length, von)
    return b.subarray(0, bytesRead)
  } finally { await fh.close() }
}

/**
 * Hat sich das Projekt seit dem Verzeichnis geändert? Gleiche Einträge, gleiche Größen und Zeiten. Liefert die ersten
 * Abweichungen; leer heißt unverändert. Läuft vor der Abgabe: was danach jemand außerhalb des Decks ändert, bleibt hier.
 */
export async function abweichungen(wurzel: string, m: Manifest, muster: string[]): Promise<string[]> {
  const neu = await manifestOhneSummen(wurzel, muster)
  const alt = new Map(m.eintraege.map((e) => [e.p, e]))
  const aus: string[] = []
  for (const e of neu) {
    const a = alt.get(e.p)
    alt.delete(e.p)
    if (!a || a.art !== e.art) aus.push(e.p)
    else if (a.art === 'datei' && e.art === 'datei' && (a.g !== e.g || a.m !== e.m)) aus.push(e.p)
    else if (a.art === 'link' && e.art === 'link' && a.ziel !== e.ziel) aus.push(e.p)
    if (aus.length >= 20) return aus
  }
  for (const p of alt.keys()) { aus.push(p); if (aus.length >= 20) break }
  return aus
}

async function manifestOhneSummen(wurzel: string, muster: string[]): Promise<MEintrag[]> {
  const weg = ausschlussPruefer(muster)
  const aus: MEintrag[] = []
  const gehe = async (ordner: string): Promise<void> => {
    for (const n of (await fs.promises.readdir(path.join(wurzel, ordner))).sort()) {
      const rel = ordner ? `${ordner}/${n}` : n
      if (weg(rel)) continue
      const st = await fs.promises.lstat(abs(wurzel, rel))
      if (st.isDirectory()) { aus.push({ art: 'ordner', p: rel }); await gehe(rel) }
      else if (st.isFile()) aus.push({ art: 'datei', p: rel, g: st.size, h: '', m: st.mtimeMs })
      else if (st.isSymbolicLink()) { const z = await fs.promises.readlink(abs(wurzel, rel)); if (linkZielGueltig(rel, z)) aus.push({ art: 'link', p: rel, ziel: z }) }
    }
  }
  await gehe('')
  return aus
}

// --- Ziel --------------------------------------------------------------------------

const MARKE = '.coop-wechsel-'

/** Der Nebenordner neben dem Zielordner, auf demselben Dateisystem: nur so ist der Tausch ein Umbenennen. */
export function nebenordner(zielPfad: string, nr: string): string {
  return path.join(path.dirname(zielPfad), `.${path.basename(zielPfad)}.coop-wechsel-${nr.slice(0, 8)}`)
}

/** Wohin ein alter Stand am Ziel wandert: daneben, sichtbar, mit Zeitstempel. Nie überschrieben. */
export function sicherungPfad(pfad: string, art: 'sicherung' | 'verwaist', d = new Date()): string {
  const basis = path.join(path.dirname(pfad), `${path.basename(pfad)}.coop-${art}-${stempel(d)}`)
  let p = basis
  for (let i = 2; fs.existsSync(p); i++) p = `${basis}-${i}`
  return p
}

/** Verwirft einen Nebenordner, aber nur, wenn er die Marke dieses Wechsels trägt: ein fremder Ordner bleibt. */
export async function verwerfen(neben: string, nr: string): Promise<boolean> {
  try {
    const st = await fs.promises.lstat(neben)
    if (!st.isDirectory()) return false
    await fs.promises.access(path.join(neben, MARKE + nr))
  } catch { return false }
  await fs.promises.rm(neben, { recursive: true, force: true })
  return true
}

/** Legt einen Ordner an; ein vorhandener Eintrag muss ein echter Ordner sein, kein Verweis. */
async function ordnerAnlegen(wurzel: string, rel: string): Promise<void> {
  let bisher = wurzel
  for (const t of rel.split('/')) {
    bisher = path.join(bisher, t)
    try { await fs.promises.mkdir(bisher) } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const st = await fs.promises.lstat(bisher)
      if (!st.isDirectory()) throw new Error(`kein Ordner: ${rel}`)
    }
  }
}

/**
 * Legt den Nebenordner an. Freier Platz muss für die ganze Kopie reichen. Ein Rest desselben Wechsels (mit Marke)
 * wird vorher verworfen; ein fremder Ordner an dieser Stelle ist ein Fehler.
 */
export async function anlegen(neben: string, m: Manifest): Promise<void> {
  if (fs.existsSync(neben) && !(await verwerfen(neben, m.nr))) throw new Error('nebenordner')
  const eltern = path.dirname(neben)
  const frei = await fs.promises.statfs(eltern).then((s) => s.bavail * s.bsize).catch(() => Infinity)
  if (frei < m.bytes + 64 * 1024 * 1024) throw Object.assign(new Error('platz'), { code: 'ENOSPC' })
  await fs.promises.mkdir(neben, { mode: 0o700 })
  await fs.promises.writeFile(path.join(neben, MARKE + m.nr), '')
  for (const e of m.eintraege) {
    if (e.art === 'ordner') await ordnerAnlegen(neben, e.p)
    else if (e.p.includes('/')) await ordnerAnlegen(neben, e.p.split('/').slice(0, -1).join('/'))
  }
}

/** Schreibt einen Block. Der erste Block legt die Datei neu an (nie über eine vorhandene); weitere hängen an. */
export async function blockSchreiben(neben: string, e: Extract<MEintrag, { art: 'datei' }>, von: number, daten: Buffer): Promise<void> {
  const f = pruefstand.schreibfehler?.(e.p, von)
  if (f) throw f
  const ziel = abs(neben, e.p)
  // Bis hierher gibt es im Nebenordner keine Verweise; dennoch: der Ordner darüber muss im Nebenordner liegen.
  const real = await fs.promises.realpath(path.dirname(ziel))
  const wurzel = await fs.promises.realpath(neben)
  if (real !== wurzel && !real.startsWith(wurzel + path.sep)) throw new Error('ausserhalb')
  const flags = von === 0 ? fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL : fs.constants.O_WRONLY | (fs.constants.O_NOFOLLOW ?? 0)
  const fh = await fs.promises.open(ziel, flags, 0o600)
  try {
    if (von > 0 && (await fh.stat()).size !== von) throw new Error('reihenfolge')
    let n = 0
    while (n < daten.length) n += (await fh.write(daten, n, daten.length - n, von + n)).bytesWritten
  } finally { await fh.close() }
}

/**
 * Prüft den Nebenordner gegen das Verzeichnis: jede Datei da, gleiche Größe, gleiche Prüfsumme, nichts Zusätzliches.
 * Erst danach Rechte und Zeiten, zuletzt die Verweise. Ein Verweis, der doch hinausführt, wird entfernt und gemeldet.
 */
export async function pruefen(neben: string, m: Manifest): Promise<{ fehler: string[]; uebersprungen: string[] }> {
  const fehler: string[] = []
  const soll = new Set<string>([MARKE + m.nr])
  for (const e of m.eintraege) {
    soll.add(e.p)
    if (e.art !== 'datei') continue
    const a = abs(neben, e.p)
    try {
      const st = await fs.promises.lstat(a)
      if (!st.isFile() || st.size !== e.g || (await summe(a)) !== e.h) fehler.push(e.p)
    } catch { fehler.push(e.p) }
    if (fehler.length >= 20) return { fehler, uebersprungen: [] }
  }
  // Nichts darf im Nebenordner stehen, was das Verzeichnis nicht nennt (auch nicht als Ordner über einem Eintrag).
  const ordner = new Set<string>()
  for (const e of m.eintraege) { const t = e.p.split('/'); for (let i = 1; i < t.length; i++) ordner.add(t.slice(0, i).join('/')) }
  const gehe = async (rel: string): Promise<void> => {
    for (const n of await fs.promises.readdir(rel ? abs(neben, rel) : neben)) {
      const r = rel ? `${rel}/${n}` : n
      if (!soll.has(r) && !ordner.has(r)) fehler.push(r)
      const st = await fs.promises.lstat(abs(neben, r))
      if (st.isDirectory()) await gehe(r)
    }
  }
  await gehe('')
  if (fehler.length) return { fehler, uebersprungen: [] }
  for (const e of m.eintraege) {
    if (e.art !== 'datei') continue
    const a = abs(neben, e.p)
    // Rechte wie an der Quelle, nie weiter: was dort nur dem Eigentümer gehörte (etwa .env mit 0600), bleibt so.
    await fs.promises.chmod(a, zielRechte(e.r, 'datei', e.x === true))
    // Sekunden mit Bruchteil statt Date: ein Date schneidet unter der Millisekunde ab, die Kopie läge sonst bis zu 1 ms daneben.
    const t = e.m / 1000
    await fs.promises.utimes(a, t, t)
  }
  // Ordner von unten nach oben, zuletzt der Nebenordner selbst: er wird beim Tausch der Projektordner.
  const ordnerEintraege = m.eintraege.filter((e) => e.art === 'ordner').sort((x, y) => y.p.length - x.p.length)
  for (const e of ordnerEintraege) {
    if (e.art !== 'ordner') continue
    await fs.promises.chmod(abs(neben, e.p), zielRechte(e.r, 'ordner')).catch(() => undefined)
  }
  await fs.promises.chmod(neben, zielRechte(m.wurzel, 'ordner'))
  const uebersprungen: string[] = []
  const wurzel = await fs.promises.realpath(neben)
  // Erst alle Verweise anlegen, dann jeden prüfen: Ketten von Verweisen lösen sich erst auf, wenn alle da sind.
  const links = m.eintraege.filter((e): e is Extract<MEintrag, { art: 'link' }> => e.art === 'link')
  for (const e of links) await fs.promises.symlink(e.ziel, abs(neben, e.p))
  for (let runde = 0, weg = true; weg && runde < 8; runde++) {
    weg = false
    for (const e of links) {
      if (uebersprungen.includes(e.p)) continue
      const a = abs(neben, e.p)
      let real: string | null = null
      try { real = await fs.promises.realpath(a) } catch { real = null }
      // Führt ins Leere: nur behalten, wenn er ohne `..` auskommt (dann bleibt er im Projekt, was immer dort entsteht).
      const drin = real ? real === wurzel || real.startsWith(wurzel + path.sep) : !e.ziel.split('/').includes('..')
      if (!drin) { await fs.promises.unlink(a); uebersprungen.push(e.p); weg = true }
    }
  }
  return { fehler, uebersprungen }
}

export interface Tausch {
  neben: string
  ziel: string
  /** Wohin der alte Stand am Ziel wandert, falls es ihn gibt; vorher festgelegt, damit ein Abbruch weitermachen kann. */
  sicherung?: string
  /** Ein weiterer alter Stand desselben Projekts an anderer Stelle hier; auch er wird Sicherung. */
  alt?: { pfad: string; sicherung: string }
}

/**
 * Der Tausch, in Schritten, die ein Abbruch an jeder Stelle wieder aufnehmen kann: alter Stand beiseite (wenn da),
 * Marke weg, Nebenordner an seinen Platz. Ein Schritt, der schon geschehen ist, wird übersprungen.
 */
export async function tauschen(t: Tausch, nr: string): Promise<void> {
  const da = (p: string) => fs.promises.lstat(p).then(() => true, () => false)
  if (t.alt && await da(t.alt.pfad) && !(await da(t.alt.sicherung))) await fs.promises.rename(t.alt.pfad, t.alt.sicherung)
  if (await da(t.neben)) {
    if (await da(t.ziel)) {
      if (!t.sicherung) throw new Error('ziel')
      if (await da(t.sicherung)) throw new Error('sicherung')
      await fs.promises.rename(t.ziel, t.sicherung)
    }
    await fs.promises.rm(path.join(t.neben, MARKE + nr), { force: true })
    await fs.promises.rename(t.neben, t.ziel)
  } else if (!(await da(t.ziel))) throw new Error('weg')
}

/** Benutzt in Texten: der relative Pfad als POSIX. */
export const relPosix = posix
