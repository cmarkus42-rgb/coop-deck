/**
 * Gestaltung und Thema der Oberfläche. Rein, ohne Abhängigkeiten: Fenster, Hauptprozess und Kern benutzen es.
 *
 * Zwei Gestaltungen: NeonCipher (night, dusk, ember, day) und BlueCollar, die schlichte (bc-night, bc-day).
 * Die Einstellung nennt Gestaltung und Thema getrennt; am Wurzelelement steht eine Kennung in `data-theme`.
 */
export type Gestaltung = 'neoncipher' | 'bluecollar'
export type Thema = 'dunkel' | 'daemmer' | 'glut' | 'hell'
export type ThemaId = 'night' | 'dusk' | 'ember' | 'day' | 'bc-night' | 'bc-day'
export type Palette = 'standard' | 'farbsicher'

export const THEMA_IDS: readonly ThemaId[] = ['night', 'dusk', 'ember', 'day', 'bc-night', 'bc-day']
export const DUNKLE_IDS: readonly ThemaId[] = ['night', 'dusk', 'ember', 'bc-night']

/** Grund (ground) je Thema, damit das Fenster beim Start nicht aufblitzt. test/farben.test.ts hält die Werte an den Tokens fest. */
export const GRUND: Record<ThemaId, string> = { night: '#2b2a45', dusk: '#2a3639', ember: '#3e2d26', day: '#e9e7df', 'bc-night': '#1b1d22', 'bc-day': '#f4f5f7' }

export const gestaltungAus = (g: unknown): Gestaltung => (g === 'bluecollar' ? 'bluecollar' : 'neoncipher')
export const paletteAus = (p: unknown): Palette => (p === 'farbsicher' ? 'farbsicher' : 'standard')

/** Die Themen, die eine Gestaltung anbietet, in der Reihenfolge des Wechselknopfs. */
export const themen = (g: Gestaltung): Thema[] => (g === 'bluecollar' ? ['dunkel', 'hell'] : ['dunkel', 'daemmer', 'glut', 'hell'])

/** Ein gespeichertes Thema, das die Gestaltung nicht kennt, fällt auf ihr dunkles zurück. */
export const themaAus = (g: Gestaltung, t: unknown): Thema => (themen(g).includes(t as Thema) ? (t as Thema) : 'dunkel')

export function themaId(g: Gestaltung, t: Thema): ThemaId {
  if (g === 'bluecollar') return t === 'hell' ? 'bc-day' : 'bc-night'
  return t === 'hell' ? 'day' : t === 'daemmer' ? 'dusk' : t === 'glut' ? 'ember' : 'night'
}

export function ausId(id: ThemaId): { gestaltung: Gestaltung; thema: Thema } {
  if (id === 'bc-night' || id === 'bc-day') return { gestaltung: 'bluecollar', thema: id === 'bc-day' ? 'hell' : 'dunkel' }
  return { gestaltung: 'neoncipher', thema: id === 'day' ? 'hell' : id === 'dusk' ? 'daemmer' : id === 'ember' ? 'glut' : 'dunkel' }
}

/** Die 16 Farben des Terminals, wie die Tokens sie nennen (`--ansi-<name>`, `--ansi-sicher-<name>`). */
export const ANSI_NAMEN = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'bright-black', 'bright-red', 'bright-green', 'bright-yellow', 'bright-blue', 'bright-magenta', 'bright-cyan'] as const

/**
 * Tokens, in denen das Terminal eine Farbe sucht, der Reihe nach; das erste, das es gibt, gilt. Die helle Farbe fällt
 * auf die gewöhnliche zurück, die farbsichere Palette auf die Standardpalette.
 */
export function ansiTokens(palette: Palette, name: string): string[] {
  const grund = name.replace(/^bright-/, '')
  const standard = name === grund ? [`ansi-${name}`] : [`ansi-${name}`, `ansi-${grund}`]
  if (palette !== 'farbsicher') return standard
  return [...(name === grund ? [`ansi-sicher-${name}`] : [`ansi-sicher-${name}`, `ansi-sicher-${grund}`]), ...standard]
}

/**
 * Die Farben des Terminals je Thema und Palette. `v` liest ein Token (ohne `--`) und gibt '' zurück, wenn es fehlt.
 * In `day` von NeonCipher sind Grün und Gelb eigene Töne: das System setzt Status dort als Tinte, ein Diff braucht Farbe.
 */
export function terminalFarben(id: ThemaId, palette: Palette, v: (token: string) => string): Record<string, string> {
  const tag = id === 'day'
  const gruen = tag ? '#1c6b2e' : v('success-ink')
  const gelb = tag ? '#7a5600' : v('warning-ink')
  // NeonCipher: die Schriftfarben des Systems. Schwarz ist eine sichtbare Fläche, helle Farben gleichen den gewöhnlichen.
  const neon: Record<string, string> = {
    black: v('surface-overlay'), red: v('danger-ink'), green: gruen, yellow: gelb, blue: v('violet-ink'), magenta: v('magenta-ink'), cyan: v('cyan-ink'), white: v('ink-muted'), 'bright-black': v('ink-faint'),
  }
  const farben: Record<string, string> = {}
  for (const n of ANSI_NAMEN) {
    const grund = n.replace(/^bright-/, '')
    // Die farbsichere Palette nennt nur, was sie tauscht; ohne eigene ANSI-Tokens (NeonCipher) gilt sonst die Zuordnung oben.
    farben[n] = ansiTokens(palette, n).map((x) => v(x)).find(Boolean) ?? neon[n] ?? neon[grund]
  }
  return farben
}
