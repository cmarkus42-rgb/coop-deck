/**
 * Was der Kern ohne Fenster vom System bekommt (R-59): Mitteilung, Papierkorb und Texteditor. Mit Fenster zeigt die
 * Hülle die Mitteilung (dort kennt sie den Fokus und springt im Dock); ohne Fenster nimmt der Kern die
 * Bordmittel des Systems, und wo es keine gibt, sagt er es.
 */
import { execFile } from 'child_process'
import { enhancedPath } from './basis'
import { findeProgramm } from './plattform'

const ausfuehren = (programm: string, args: string[]) => new Promise<boolean>((ja) => {
  execFile(programm, args, { timeout: 10000, env: { ...process.env, PATH: enhancedPath() } }, (err) => ja(!err))
})

/**
 * Mitteilung des Systems ohne Fenster: macOS über `osascript` (der Absender heißt dann „Skripteditor“),
 * Linux über `notify-send`, wenn es installiert ist. `COOP_DECK_OHNE_MITTEILUNG=1` schaltet sie ab (Tests).
 * Liefert, ob eine gezeigt wurde.
 */
export async function systemMitteilung(titel: string, text: string, system = process.platform): Promise<boolean> {
  if (process.env.COOP_DECK_OHNE_MITTEILUNG === '1') return false
  if (system === 'darwin') return ausfuehren('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(text)} with title ${JSON.stringify(titel)}`])
  const ns = findeProgramm('notify-send', enhancedPath())
  return ns ? ausfuehren(ns, ['--app-name=Coop Deck', titel, text]) : false
}

/**
 * Wie eine Datei im Texteditor aufgeht, ohne Electron: unter macOS `open -e`, das nimmt immer TextEdit, gleich welche
 * Endung (nie die Zuordnung der Endung, sonst startete ein Skript). Anderswo gibt es keinen festen Texteditor: `null`,
 * dann zeigt das Fenster die Datei in ihrem Ordner.
 */
export function editorBefehl(system = process.platform): ((datei: string) => Promise<'editor'>) | null {
  if (system !== 'darwin') return null
  return (datei) => new Promise((gut, schlecht) => { execFile('/usr/bin/open', ['-e', datei], (f) => (f ? schlecht(f) : gut('editor'))) })
}

/**
 * Wie etwas in den Papierkorb kommt, ohne Electron: macOS ab 15 bringt `trash` mit, Linux mit GLib `gio trash`.
 * `null`, wenn es keinen Weg gibt; dann fragt der Kern das Fenster.
 */
export function papierkorbBefehl(system = process.platform, pfad = enhancedPath()): ((datei: string) => Promise<void>) | null {
  const mit = (programm: string, vor: string[]) => async (datei: string) => {
    if (!(await ausfuehren(programm, [...vor, datei]))) throw new Error(`${programm} ${vor.join(' ')}`.trim())
  }
  if (system === 'darwin') {
    const tr = findeProgramm('trash', '/usr/bin')
    return tr ? mit(tr, []) : null
  }
  const gio = findeProgramm('gio', pfad)
  return gio ? mit(gio, ['trash', '--']) : null
}
