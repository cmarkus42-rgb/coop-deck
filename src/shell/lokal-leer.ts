/**
 * Platz für eine lokale Erweiterung des Hauptprozesses. Liegt `src/lokal/shell.ts` vor, nimmt der Bau
 * sie statt dieser Datei (`build.mjs`, Alias `@lokal/shell`). So lässt sich etwas ausprobieren, das
 * noch nicht in die veröffentlichte Fassung gehört.
 */
import type { BrowserWindow } from 'electron'

/** Seit R-59 läuft der Kern in einem eigenen Prozess: eine Erweiterung der Hülle sieht nur das Fenster. */
export interface LokalKontext { fenster: () => BrowserWindow | null }
export type LokaleMethoden = Record<string, (...args: never[]) => unknown>

export function lokaleMethoden(_k: LokalKontext): LokaleMethoden {
  return {}
}
