/**
 * Die App tauschen (R-99): die gebaute neue App an die Stelle der laufenden, der Kern startet aus ihr neu, die vorige
 * bleibt als genau eine Rückfallfassung daneben liegen.
 *
 * Der Kern läuft aus dem Bündel, das ersetzt wird; er kann den Tausch nicht selbst zu Ende bringen. Ein eigener Prozess
 * (der Helfer) tut es, losgelöst vom Kern (eigene Prozessgruppe), mit einer Kopie des Kernprogramms im Zustandsordner und
 * dem Node aus dem laufenden Bündel. Jeder Schritt steht vorher im Tagebuch (`tausch.json`), damit ein Abbruch an jeder
 * Stelle aufgeräumt werden kann: vom Helfer selbst, sonst vom nächsten Kern, der startet (`tauschNachlesen`).
 *
 * Ablauf, mit B der laufenden App und N der neuen:
 *   1. `B.vorige` (die Rückfallfassung vom letzten Mal) → `B.vorige-alt`          Phase `beiseite`
 *   2. B → `B.vorige`                                                            Phase `alt-weg`
 *   3. N → B (umbenennen; auf einem anderen Laufwerk kopieren)                    Phase `getauscht`
 *   4. alten Kern beenden (SIGTERM; Sessions laufen in tmux weiter), neuen aus B starten
 *   5. Meldet der neue Kern den erwarteten Commit: `B.vorige-alt` löschen         Phase `fertig`
 *      Sonst: B → `B.verworfen`, `B.vorige` → B, `B.vorige-alt` → `B.vorige`,
 *      vorigen Kern starten, `B.verworfen` löschen                               Phase `zurueck`
 * War ein Fenster offen, öffnet der Helfer die App danach wieder.
 *
 * Zwischen Schritt 2 und 3 gibt es B kurz nicht; die beiden Umbenennungen folgen unmittelbar aufeinander. Endet der Helfer
 * genau dort, liegt die vorige App unter `B.vorige` und `tauschNachlesen` (oder der Mensch von Hand) holt sie zurück.
 */
import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { readJson, writeFileAtomic } from './basis'

export type Phase = 'geplant' | 'beiseite' | 'alt-weg' | 'getauscht' | 'fertig' | 'zurueck' | 'gescheitert'

export interface TauschPlan {
  format: 1
  /** Ort der laufenden App (B), aus dem laufenden Programm bestimmt, nie fest. */
  buendel: string
  /** Die neue App (N), fertig gebaut und geprüft. */
  neu: string
  /** Commit, den der neue Kern melden muss. */
  commit: string
  /** PID des Kerns, der endet. */
  kernPid: number
  /** Programm und Kernskript relativ zum Bündel: so startet der neue Kern aus B. */
  programm: string
  skript: string
  /** War ein Fenster offen? Dann öffnet der Helfer die App danach wieder. */
  fenster: boolean
  phase: Phase
  /** Wann der Kern den Tausch plante. Bis der Helfer übernimmt, gilt ein frischer Plan nicht als abgebrochen. */
  geplant?: string
  /** PID des Helfers, solange er arbeitet. */
  helfer?: number
  ergebnis?: { ok: boolean; text: string; zeit: string }
}

export const vorigeVon = (b: string): string => `${b}.vorige`
export const altVon = (b: string): string => `${b}.vorige-alt`
export const verworfenVon = (b: string): string => `${b}.verworfen`

export interface TauschOps {
  /** Beendet den Kern mit dieser PID und wartet, bis seine Sperre frei ist. */
  kernBeenden(pid: number): Promise<void>
  /** Beendet, was gerade als Kern läuft (beim Rückfall: der neue, falls er doch startete). */
  laufendenBeenden(): Promise<void>
  /** Startet den Kern aus dem Bündel; scheitert nicht laut, das Ergebnis zeigt `kernCommit`. */
  kernStarten(plan: TauschPlan): Promise<void>
  /** Wartet bis zu `ms`, bis ein Kern bereit ist, und liefert seinen Commit (oder `null`). */
  kernCommit(ms: number): Promise<string | null>
  fensterOeffnen(buendel: string): Promise<void>
  /** Umbenennen; liegt das Ziel auf einem anderen Laufwerk: kopieren und das Original entfernen. */
  verschieben(von: string, nach: string): void
  entfernen(p: string): void
  da(p: string): boolean
  /** Schreibt das Tagebuch. */
  merken(plan: TauschPlan): void
  log(text: string): void
}

const zeit = () => new Date().toISOString()

function ende(plan: TauschPlan, ops: TauschOps, phase: Phase, ok: boolean, text: string): TauschPlan {
  plan.phase = phase
  plan.ergebnis = { ok, text, zeit: zeit() }
  plan.helfer = undefined
  ops.merken(plan)
  ops.log(`Tausch ${phase}: ${text}`)
  return plan
}

/** Bringt B, `B.vorige` und `B.vorige-alt` zurück in den Stand vor dem Tausch, so weit es geht. */
function zurueckstellen(plan: TauschPlan, ops: TauschOps): void {
  const b = plan.buendel
  // Unter B liegt schon die neue App, wenn beide Umbenennungen geschahen (auch wenn das Tagebuch noch `alt-weg` sagt).
  const neuAnB = (plan.phase === 'getauscht' || plan.phase === 'alt-weg') && ops.da(b) && !ops.da(plan.neu)
  if (neuAnB && ops.da(vorigeVon(b))) {
    ops.entfernen(verworfenVon(b))
    ops.verschieben(b, verworfenVon(b))
  }
  // Abgebrochene Kopie über Laufwerke hinweg: unter B liegt ein halbes Bündel, N und die vorige gibt es noch.
  if (plan.phase === 'alt-weg' && ops.da(b) && ops.da(plan.neu) && ops.da(vorigeVon(b))) ops.entfernen(b)
  if (!ops.da(b) && ops.da(vorigeVon(b))) ops.verschieben(vorigeVon(b), b)
  if (ops.da(altVon(b)) && !ops.da(vorigeVon(b))) ops.verschieben(altVon(b), vorigeVon(b))
  ops.entfernen(verworfenVon(b))
}

/** Führt den Tausch aus (der Helfer). Liefert den Plan mit Ergebnis; wirft nicht. */
export async function tauschFahren(plan: TauschPlan, ops: TauschOps, o: { startMs?: number } = {}): Promise<TauschPlan> {
  const b = plan.buendel
  try {
    if (!ops.da(plan.neu)) return ende(plan, ops, 'gescheitert', false, 'neu-fehlt')
    if (!ops.da(b)) return ende(plan, ops, 'gescheitert', false, 'alt-fehlt')
    // 1. Die Rückfallfassung vom letzten Mal beiseite; gelöscht wird sie erst, wenn die neue läuft.
    plan.phase = 'beiseite'
    ops.merken(plan)
    ops.entfernen(altVon(b))
    if (ops.da(vorigeVon(b))) ops.verschieben(vorigeVon(b), altVon(b))
    // 2. und 3. unmittelbar nacheinander.
    plan.phase = 'alt-weg'
    ops.merken(plan)
    ops.verschieben(b, vorigeVon(b))
    ops.verschieben(plan.neu, b)
    plan.phase = 'getauscht'
    ops.merken(plan)
  } catch (e) {
    // Ein Schritt im Dateisystem scheiterte: zurück, der alte Kern läuft noch.
    try { zurueckstellen(plan, ops) } catch { /* so weit es ging */ }
    return ende(plan, ops, 'gescheitert', false, `dateien: ${(e as Error).message}`)
  }
  // 4. Den alten Kern beenden, den neuen starten.
  let commit: string | null = null
  try {
    await ops.kernBeenden(plan.kernPid)
    await ops.kernStarten(plan)
    commit = await ops.kernCommit(o.startMs ?? 60000)
  } catch (e) {
    ops.log(`Neuer Kern: ${(e as Error).message}`)
  }
  if (commit === plan.commit) {
    // 5. Die neue läuft: genau eine Rückfallfassung bleibt, die ältere geht.
    try { ops.entfernen(altVon(b)) } catch { /* bleibt liegen, der nächste Tausch räumt sie */ }
    ende(plan, ops, 'fertig', true, plan.commit)
    if (plan.fenster) await ops.fensterOeffnen(b).catch(() => undefined)
    return plan
  }
  // Rückfall: die vorige App zurück und ihren Kern starten.
  ops.log(`Neuer Kern meldet ${commit ?? 'nichts'} statt ${plan.commit}: zurück zur vorigen App`)
  try { await ops.laufendenBeenden() } catch { /* weiter */ }
  try {
    zurueckstellen(plan, ops)
    await ops.kernStarten(plan)
    await ops.kernCommit(o.startMs ?? 60000)
  } catch (e) {
    ops.log(`Rückfall: ${(e as Error).message}`)
  }
  ende(plan, ops, 'zurueck', false, commit ? 'falscher-commit' : 'startet-nicht')
  if (plan.fenster) await ops.fensterOeffnen(b).catch(() => undefined)
  return plan
}

/**
 * Liest das Tagebuch nach einem Tausch (der Kern beim Start, der Helfer bei seinem). Ist ein Tausch abgebrochen und
 * kein Helfer mehr am Werk, stellt es den Stand davor her, so weit die Dateien es zeigen. `eigenerCommit`: der des
 * Kerns, der fragt; läuft schon die neue App, gilt der Tausch als fertig.
 */
export function tauschNachlesen(plan: TauschPlan | null, ops: Pick<TauschOps, 'verschieben' | 'entfernen' | 'da' | 'merken' | 'log'>, o: { helferLebt: (pid: number) => boolean; eigenerCommit: string | null; jetzt?: number }): TauschPlan | null {
  if (!plan) return null
  if (plan.ergebnis) return plan
  if (plan.helfer && o.helferLebt(plan.helfer)) return plan
  // Gerade geplant, der Helfer hat noch nicht übernommen: warten (zwei Minuten), dann gilt er als nicht gestartet.
  if (plan.phase === 'geplant' && plan.geplant && (o.jetzt ?? Date.now()) - Date.parse(plan.geplant) < 120000) return plan
  const voll = ops as TauschOps
  if ((plan.phase === 'getauscht' || plan.phase === 'alt-weg') && o.eigenerCommit === plan.commit) {
    try { ops.entfernen(altVon(plan.buendel)) } catch { /* bleibt liegen */ }
    return ende(plan, voll, 'fertig', true, plan.commit)
  }
  try { zurueckstellen(plan, voll) } catch (e) { ops.log(`Aufräumen nach Abbruch: ${(e as Error).message}`) }
  return ende(plan, voll, plan.phase === 'getauscht' || plan.phase === 'alt-weg' ? 'zurueck' : 'gescheitert', false, 'abgebrochen')
}

// --- Dateien ---------------------------------------------------------------------------

export function tagebuchLesen(datei: string): TauschPlan | null {
  const p = readJson<TauschPlan | null>(datei, null)
  return p && p.format === 1 && typeof p.buendel === 'string' && typeof p.neu === 'string' && typeof p.commit === 'string' ? p : null
}

/** Umbenennen, über Laufwerke hinweg kopieren (unter macOS mit `ditto`, das Signatur und Attribute behält). */
export function verschieben(von: string, nach: string): void {
  try {
    fs.renameSync(von, nach)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    if (process.platform === 'darwin') execFileSync('/usr/bin/ditto', [von, nach], { stdio: 'ignore' })
    else fs.cpSync(von, nach, { recursive: true, verbatimSymlinks: true })
    fs.rmSync(von, { recursive: true, force: true })
  }
}

/** Dateiwege für den Helfer und das Nachlesen. */
export function dateiOps(tagebuch: string, log: (text: string) => void): Pick<TauschOps, 'verschieben' | 'entfernen' | 'da' | 'merken' | 'log'> {
  return {
    verschieben,
    entfernen: (p) => fs.rmSync(p, { recursive: true, force: true }),
    da: (p) => { try { fs.lstatSync(p); return true } catch { return false } },
    merken: (plan) => writeFileAtomic(tagebuch, JSON.stringify(plan, null, 2) + '\n'),
    log,
  }
}

export const programmIn = (plan: TauschPlan): { programm: string; skript: string } => ({ programm: path.join(plan.buendel, plan.programm), skript: path.join(plan.buendel, plan.skript) })
