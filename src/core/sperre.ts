/**
 * Besitzsperre des Kerns (R-59): In einem Zustandsordner läuft höchstens ein Kern. Zwei Kerne an denselben
 * Dateien und demselben tmux-Server schrieben sich gegenseitig über Sessions, Eingang und Einstellungen.
 *
 * Gewählt: eine Sperrdatei mit PID, die mit `link()` angelegt wird, und beim Lesen die Prüfung, ob der
 * Prozess lebt und wirklich ein Kern ist (seine Befehlszeile nennt das Programm `coop-deck-kern`).
 * - `link()` einer fertig geschriebenen Nachbardatei ist atomar und scheitert, wenn es die Sperre schon
 *   gibt: zwei Starter zugleich bekommen nie beide die Sperre, und niemand liest eine halbe Datei.
 * - Nach hartem Abbruch (SIGKILL, Absturz, Stromausfall) bleibt die Datei liegen, ihr Prozess aber nicht:
 *   sie gilt dann als verwaist. Vergibt das System die PID neu, ist der neue Prozess kein Kern; auch dann.
 * - Eine verwaiste Sperre wird erst beiseitegelegt (`rename` auf einen eigenen Namen, das gelingt nur
 *   einem) und dann geprüft, ob das Beiseitegelegte noch die verwaiste war. So räumt kein Starter die
 *   frische Sperre eines anderen ab.
 * Verworfen: `flock` (in Node nicht ohne natives Modul), SQLite (keine Abhängigkeit), ein fester Port
 * (kann einem anderen Programm gehören, und der Kern lauscht auf einem zufälligen), ein Unix-Socket als
 * Sperre (bleibt nach SIGKILL als Datei liegen und braucht dieselbe Prüfung, dazu mit 104 Zeichen Grenze
 * für den Pfad unter macOS).
 */
import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { HOME, ensureDir, id } from './basis'

export const SPERRE = path.join(HOME, 'kern.sperre')
/** Name, an dem ein Kern in der Befehlszeile zu erkennen ist: Datei des Bündels und des Quelltexts. */
export const KERN_KENNUNG = 'coop-deck-kern'
/** Exit-Code eines zweiten Kerns. Dienst-Starter sehen ihn nicht als Absturz (systemd: RestartPreventExitStatus). */
export const KERN_BESETZT = 3

export interface SperrInhalt { pid: number; seit: string }

export function sperreLesen(datei = SPERRE): SperrInhalt | null {
  try {
    const s = JSON.parse(fs.readFileSync(datei, 'utf-8')) as SperrInhalt
    return Number.isInteger(s?.pid) && s.pid > 0 ? s : null
  } catch {
    return null
  }
}

/** Befehlszeile eines Prozesses, oder `null`, wenn es ihn nicht gibt. */
function befehlszeile(pid: number): string | null {
  try { process.kill(pid, 0) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EPERM') return null }
  if (process.platform === 'linux') {
    try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').replace(/\0/g, ' ') } catch { /* weiter mit ps */ }
  }
  try {
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null
  } catch {
    return null
  }
}

/** Lebt der Prozess und ist er ein Kern? Der eigene Prozess zählt, wenn er selbst ein Kern ist. */
export function lebtAlsKern(pid: number, kennung = KERN_KENNUNG): boolean {
  const z = befehlszeile(pid)
  return !!z && z.includes(kennung)
}

/** Wer die Sperre hält, wenn ein lebender Kern sie hält; sonst `null`. */
export function sperreHalter(datei = SPERRE, kennung = KERN_KENNUNG): SperrInhalt | null {
  const s = sperreLesen(datei)
  return s && lebtAlsKern(s.pid, kennung) ? s : null
}

export type SperrErgebnis = { ok: true } | { ok: false; halter: SperrInhalt }

/** Nimmt die Sperre für diesen Prozess, oder nennt den Kern, der sie hält. */
export function sperreNehmen(datei = SPERRE, kennung = KERN_KENNUNG): SperrErgebnis {
  ensureDir(path.dirname(datei))
  const eigen: SperrInhalt = { pid: process.pid, seit: new Date().toISOString() }
  const neu = `${datei}.${process.pid}.${id(6)}.neu`
  fs.writeFileSync(neu, JSON.stringify(eigen) + '\n', { mode: 0o600 })
  try {
    for (let versuch = 0; versuch < 8; versuch++) {
      try {
        fs.linkSync(neu, datei)
        return { ok: true }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
      const alt = sperreLesen(datei)
      if (alt && alt.pid !== process.pid && lebtAlsKern(alt.pid, kennung)) return { ok: false, halter: alt }
      // Verwaist (Prozess weg, PID neu vergeben, Datei unlesbar): beiseitelegen. Gelingt das, prüfen, ob es
      // noch dieselbe war; hat inzwischen ein anderer Starter die Sperre genommen, bekommt er sie zurück.
      const beiseite = `${datei}.${process.pid}.${id(6)}.alt`
      try { fs.renameSync(datei, beiseite) } catch { continue }
      const weg = sperreLesen(beiseite)
      if (weg && weg.pid !== alt?.pid && weg.pid !== process.pid && lebtAlsKern(weg.pid, kennung)) {
        try { fs.linkSync(beiseite, datei) } catch { /* schon wieder vergeben; der nächste Durchgang sieht es */ }
      }
      try { fs.unlinkSync(beiseite) } catch { /* schon weg */ }
    }
    const h = sperreLesen(datei)
    return h ? { ok: false, halter: h } : { ok: false, halter: { pid: 0, seit: '' } }
  } finally {
    try { fs.unlinkSync(neu) } catch { /* schon weg */ }
  }
}

/** Gibt die Sperre frei, aber nur, wenn dieser Prozess sie hält. */
export function sperreFreigeben(datei = SPERRE): void {
  if (sperreLesen(datei)?.pid !== process.pid) return
  try { fs.unlinkSync(datei) } catch { /* schon weg */ }
}
