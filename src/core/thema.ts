/**
 * Gestaltung und Thema der Oberfläche. Rein, ohne Abhängigkeiten: Fenster, Hauptprozess und Kern benutzen es.
 *
 * Zwei Gestaltungen: NeonCipher (night, dusk, ember, scuba, scuba-day, day) und BlueCollar, die schlichte (bc-night, bc-day).
 * Die Einstellung nennt Gestaltung und Thema getrennt; am Wurzelelement steht eine Kennung in `data-theme`.
 *
 * Fenster und Inhalt (Terminal, Ansichten der Seiten) haben meist dasselbe Thema. Der Tauchgang trennt sie (R-85): das
 * Fenster ist hell in Signalgelb (scuba-day), Terminal und Seiten bleiben im dunklen Petrol (scuba).
 */
export type Gestaltung = 'neoncipher' | 'bluecollar'
export type Thema = 'dunkel' | 'daemmer' | 'glut' | 'tauchgang' | 'hell'
export type ThemaId = 'night' | 'dusk' | 'ember' | 'scuba' | 'scuba-day' | 'day' | 'bc-night' | 'bc-day'
export type DunkelId = 'night' | 'dusk' | 'ember' | 'scuba' | 'bc-night'
export type HellId = 'day' | 'scuba-day' | 'bc-day'
export type Palette = 'standard' | 'farbsicher'
/**
 * Dichte der Oberfläche, quer zu Gestaltung und Thema: normal oder kompakt für kleine Schirme (FHD und kleiner).
 * Kompakt trägt die Formen von BlueCollar (Textschrift statt Pixeltitel, keine Schnitte, kein Glühen, keine Versalien)
 * in den Farben des gewählten Themas, mit kleinen Titeln, Zeilen statt Kacheln und Tasten als Text. Am Wurzelelement
 * steht sie in `data-dichte`. `auto` heißt kompakt, solange der Bildschirm des Fensters höchstens Full HD hat (1920 × 1080
 * Punkte); Fenster und Seiten entscheiden das selbst und folgen, wenn das Fenster auf einen anderen Bildschirm wandert.
 */
export type Dichte = 'normal' | 'kompakt' | 'auto'
export const dichteAus = (d: unknown): Dichte => (d === 'kompakt' || d === 'auto' ? d : 'normal')
/** Größter Bildschirm, auf dem `auto` kompakt wird: Full HD. coop.js prüft dieselben Werte. */
export const KOMPAKT_BIS = { breite: 1920, hoehe: 1080 } as const
/** Ist die Oberfläche bei dieser Dichte auf einem Bildschirm dieser Größe (in Punkten) kompakt? */
export const istKompakt = (d: Dichte, breite: number, hoehe: number): boolean =>
  d === 'kompakt' || (d === 'auto' && breite <= KOMPAKT_BIS.breite && hoehe <= KOMPAKT_BIS.hoehe)

export const THEMA_IDS: readonly ThemaId[] = ['night', 'dusk', 'ember', 'scuba', 'scuba-day', 'day', 'bc-night', 'bc-day']
export const DUNKLE_IDS: readonly DunkelId[] = ['night', 'dusk', 'ember', 'scuba', 'bc-night']
export const HELLE_IDS: readonly HellId[] = ['day', 'scuba-day', 'bc-day']

/** Grund (ground) je Thema, damit das Fenster beim Start nicht aufblitzt. test/farben.test.ts hält die Werte an den Tokens fest. */
export const GRUND: Record<ThemaId, string> = { night: '#2b2a45', dusk: '#2a3639', ember: '#3e2d26', scuba: '#1a3946', 'scuba-day': '#f0cd3c', day: '#e9e7df', 'bc-night': '#1b1d22', 'bc-day': '#f4f5f7' }

export const gestaltungAus = (g: unknown): Gestaltung => (g === 'bluecollar' ? 'bluecollar' : 'neoncipher')
export const paletteAus = (p: unknown): Palette => (p === 'farbsicher' ? 'farbsicher' : 'standard')

/** Die Themen, die eine Gestaltung anbietet, in der Reihenfolge des Wechselknopfs. */
export const themen = (g: Gestaltung): Thema[] => (g === 'bluecollar' ? ['dunkel', 'hell'] : ['dunkel', 'daemmer', 'glut', 'tauchgang', 'hell'])

/** Ein gespeichertes Thema, das die Gestaltung nicht kennt, fällt auf ihr dunkles zurück. */
export const themaAus = (g: Gestaltung, t: unknown): Thema => (themen(g).includes(t as Thema) ? (t as Thema) : 'dunkel')

/** Kennung des Fensters (Kopf, Leiste, Reiter, Dialoge). Der Tauchgang ist dort hell: scuba-day. */
export function themaId(g: Gestaltung, t: Thema): ThemaId {
  if (g === 'bluecollar') return t === 'hell' ? 'bc-day' : 'bc-night'
  return t === 'hell' ? 'day' : t === 'daemmer' ? 'dusk' : t === 'glut' ? 'ember' : t === 'tauchgang' ? 'scuba-day' : 'night'
}

/**
 * Die beiden Kennungen, aus denen die Seiten des Decks (Typseiten, Artefakte, Handy) wählen, je nachdem, ob das System
 * hell oder dunkel meldet, und was das Fenster dem System meldet (`hellAktiv`). Im Tauchgang meldet es dunkel: die
 * Seiten im Deck stehen im dunklen scuba wie das Terminal; das Handy wählt nach seinem eigenen System zwischen scuba
 * und scuba-day.
 */
export function seitenThemen(g: Gestaltung, t: Thema): { dunkel: DunkelId; hell: HellId; hellAktiv: boolean } {
  if (g === 'bluecollar') return { dunkel: 'bc-night', hell: 'bc-day', hellAktiv: t === 'hell' }
  const dunkel: DunkelId = t === 'daemmer' ? 'dusk' : t === 'glut' ? 'ember' : t === 'tauchgang' ? 'scuba' : 'night'
  return { dunkel, hell: t === 'tauchgang' ? 'scuba-day' : 'day', hellAktiv: t === 'hell' }
}

/** Kennung, in der Terminal und Ansichten im Fenster stehen: die der Seiten, also im Tauchgang das dunkle scuba. */
export function inhaltId(g: Gestaltung, t: Thema): ThemaId {
  const s = seitenThemen(g, t)
  return s.hellAktiv ? s.hell : s.dunkel
}

/** Gestaltung und Thema zu einer Kennung; scuba und scuba-day gehören beide zum Tauchgang. */
export function ausId(id: ThemaId): { gestaltung: Gestaltung; thema: Thema } {
  if (id === 'bc-night' || id === 'bc-day') return { gestaltung: 'bluecollar', thema: id === 'bc-day' ? 'hell' : 'dunkel' }
  return { gestaltung: 'neoncipher', thema: id === 'day' ? 'hell' : id === 'dusk' ? 'daemmer' : id === 'ember' ? 'glut' : id === 'scuba' || id === 'scuba-day' ? 'tauchgang' : 'dunkel' }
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
 * In `day` (und `scuba-day`) von NeonCipher sind Grün und Gelb eigene Töne: das System setzt Status dort als Tinte, ein
 * Diff braucht Farbe. Das Terminal steht im Tauchgang zwar im dunklen scuba; die Farben gelten trotzdem für jedes Thema.
 */
export function terminalFarben(id: ThemaId, palette: Palette, v: (token: string) => string): Record<string, string> {
  const tag = id === 'day' || id === 'scuba-day'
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
