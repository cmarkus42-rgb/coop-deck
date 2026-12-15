/**
 * Dienste überleben den Kern (R-84). Ein Dienst läuft als eigene Prozessgruppe (`detached`), ein Ende oder Neustart
 * des Kerns trifft ihn nicht. Damit der nächste Kern ihn wieder stoppen und neu starten kann, merkt sich der Kern je
 * gestartetem Dienst Projekt, Name, PID, Prozessgruppe und die Startzeit des Prozesses in `dienst-prozesse.json` im
 * Zustandsordner (0600, atomar geschrieben).
 *
 * Die Startzeit belegt, dass eine PID noch zum selben Prozess gehört: Endet ein Dienst, während kein Kern läuft, kann
 * das System seine PID einem fremden Prozess geben. Der trägt dann eine andere Startzeit, und der Kern fasst ihn nicht an.
 * Unter Linux kommt sie aus `/proc/<pid>/stat` (Takte seit dem Systemstart), sonst aus `ps -o lstart=` (macOS).
 */
import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { HOME, readJson, writeFileAtomic } from './basis'

export const DIENST_LAEUFE = path.join(HOME, 'dienst-prozesse.json')

export interface DienstEintrag {
  /** Kennung des Projekts und Name des Dienstes. */
  projekt: string
  name: string
  pid: number
  /** Prozessgruppe; beim Start mit `detached` dieselbe Nummer wie `pid`. */
  pgid: number
  /** Startzeit des Prozesses, wie `prozessKennung` sie liest. */
  start: string
  /** Wann der Kern ihn gestartet hat (ISO). */
  seit: string
}

/** Prozessgruppe und Startzeit eines laufenden Prozesses; `null`, wenn er nicht läuft oder nicht lesbar ist. */
export function prozessKennung(pid: number): { pgid: number; start: string } | null {
  if (!Number.isInteger(pid) || pid <= 1) return null
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf-8')
    // Der Name in Klammern darf Leerzeichen und Klammern enthalten: gezählt wird nach der letzten Klammer.
    // Danach: Zustand (Feld 3), Elternprozess, Gruppe (Feld 5) … Startzeit (Feld 22).
    const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    const pgid = Number(f[2])
    if (f[0] === 'Z' || !Number.isInteger(pgid) || !f[19]) return null
    return { pgid, start: `proc:${f[19]}` }
  } catch { /* kein /proc (macOS) oder der Prozess ist weg */ }
  if (process.platform === 'linux') return null
  try {
    const aus = execFileSync('ps', ['-o', 'pgid=', '-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).toString().trim()
    const m = /^(\d+)\s+(.+)$/.exec(aus)
    return m ? { pgid: Number(m[1]), start: `ps:${m[2].replace(/\s+/g, ' ')}` } : null
  } catch {
    return null
  }
}

/** Gehört die gemerkte PID noch dem Prozess, den der Kern gestartet hat (gleiche Startzeit, gleiche Gruppe)? */
export function gehoertNoch(e: Pick<DienstEintrag, 'pid' | 'pgid' | 'start'>): boolean {
  if (!e.start) return false
  const k = prozessKennung(e.pid)
  return !!k && k.start === e.start && k.pgid === e.pgid
}

/** Läuft ein Prozess mit dieser PID, der diesem Benutzer gehört? Billig, ohne die Startzeit zu prüfen. */
export function lebt(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

const gueltig = (e: Partial<DienstEintrag> | null | undefined): e is DienstEintrag =>
  !!e && typeof e.projekt === 'string' && typeof e.name === 'string' && Number.isInteger(e.pid) && e.pid! > 1
  && Number.isInteger(e.pgid) && e.pgid! > 1 && typeof e.start === 'string' && !!e.start && typeof e.seit === 'string'

export function laeufeLesen(datei = DIENST_LAEUFE): DienstEintrag[] {
  const roh = readJson<{ dienste?: Partial<DienstEintrag>[] } | null>(datei, null)
  return Array.isArray(roh?.dienste) ? roh.dienste.filter(gueltig) : []
}

export function laeufeSchreiben(eintraege: DienstEintrag[], datei = DIENST_LAEUFE): void {
  const dienste = eintraege.map(({ projekt, name, pid, pgid, start, seit }) => ({ projekt, name, pid, pgid, start, seit }))
  writeFileAtomic(datei, JSON.stringify({ dienste }, null, 2) + '\n', 0o600)
}
