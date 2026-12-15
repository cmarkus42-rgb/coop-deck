/**
 * Protokoll des Fensters (R-78): Fehler der Hülle und der Oberfläche landen in `fenster.log` im Zustandsordner, neben
 * `kern.log`. Vorher gingen sie nur auf die Konsole, die beim Start aus dem Dock niemand sieht; nach einem scheinbaren
 * Absturz blieb keine Spur. Die Datei bleibt klein: über 1 MB wird sie zu `fenster.log.1`.
 */
import fs from 'fs'
import path from 'path'
import type { WebContents } from 'electron'
import { HOME } from '../core/basis'

export const FENSTER_LOG = path.join(HOME, 'fenster.log')
const GRENZE = 1024 * 1024

export function fensterLog(zeile: string): void {
  try {
    try { if (fs.statSync(FENSTER_LOG).size > GRENZE) fs.renameSync(FENSTER_LOG, FENSTER_LOG + '.1') } catch { /* noch keine Datei */ }
    fs.appendFileSync(FENSTER_LOG, `${new Date().toISOString()} ${zeile.replace(/\s+$/, '')}\n`, { mode: 0o600 })
  } catch { /* Zustandsordner nicht beschreibbar: dann bleibt nur die Konsole */ }
}

/** Fehler der Hülle selbst. Einmal beim Start. */
export function huelleBeobachten(): void {
  process.on('uncaughtException', (e) => fensterLog(`Hülle, Ausnahme: ${e?.stack ?? String(e)}`))
  process.on('unhandledRejection', (e) => fensterLog(`Hülle, Zusage abgelehnt: ${e instanceof Error ? e.stack : String(e)}`))
}

/** Fehler der Oberfläche: Meldungen der Stufe „error“, Absturz oder Hängen des Darstellungsprozesses. */
export function oberflaecheBeobachten(wc: WebContents): void {
  wc.on('console-message', (e) => {
    const x = e as unknown as { level?: string | number; message?: string; sourceId?: string; lineNumber?: number }
    if (x.level !== 'error' && x.level !== 3) return
    fensterLog(`Oberfläche: ${x.message ?? ''}${x.sourceId ? ` (${path.basename(x.sourceId)}:${x.lineNumber ?? 0})` : ''}`)
  })
  wc.on('render-process-gone', (_e, d) => fensterLog(`Oberfläche beendet: ${d.reason} (Code ${d.exitCode})`))
  wc.on('unresponsive', () => fensterLog('Oberfläche reagiert nicht'))
  wc.on('responsive', () => fensterLog('Oberfläche reagiert wieder'))
  wc.on('preload-error', (_e, pfad, fehler) => fensterLog(`Preload ${path.basename(pfad)}: ${fehler?.stack ?? String(fehler)}`))
}
