/** Terminals der Sessions. Sie leben außerhalb von Preact, damit ein Reiterwechsel nichts neu aufbaut. */
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { deck } from './bruecke'
import { pfadeIn } from './pfade'

interface Eintrag {
  term: Terminal
  fit: FitAddon
  el: HTMLDivElement
  zustand: 'neu' | 'verbindet' | 'verbunden'
  seq: number
  puffer: { seq: number; data: string }[]
  cols: number
  rows: number
  offen: boolean
  warte?: ReturnType<typeof setTimeout>
}

/**
 * Die Schrift kommt als Webschrift mit dem Deck. xterm.js misst die Zellbreite beim Öffnen; ist sie
 * dann noch nicht geladen, stimmen Raster und Glyphen nicht überein. Deshalb erst nach dem Laden öffnen.
 */
export const SCHRIFT_VORGABE = 13
export const SCHRIFT_MIN = 8
export const SCHRIFT_MAX = 28
const SCHRIFT = `${SCHRIFT_VORGABE}px 'JetBrains Mono'`
const schriftBereit: Promise<unknown> = document.fonts.load(SCHRIFT).then(() => document.fonts.ready, () => undefined)

/**
 * Jede Größenänderung schickt der CLI ein SIGWINCH. Zeichnet sie neu, während xterm schon die neue
 * Größe hat und tmux noch die alte, bleiben Reste stehen (doppelte Trennstriche, alte Zeichen in der
 * Eingabe); tmux selbst hat den Bildschirm richtig. Gemeldet wird erst, wenn die Größe so lange stillsteht.
 */
const GROESSE_RUHE_MS = 250

/**
 * Farben des Terminals aus den Tokens von NeonCipher (V6), gelesen aus dem CSS des Decks. Die
 * ANSI-Farben sind die Schriftfarben des Systems (…-ink). Grün und Gelb fallen in day auf Tinte
 * zurück (NeonCipher setzt Status dort als Tinte); im Terminal braucht ein Diff aber Farbe, daher
 * dort eigene Töne, die auf `well` (Weiß) 4.5:1 halten.
 */
function themenAusTokens(t: 'dunkel' | 'daemmer' | 'glut' | 'hell'): ITheme {
  const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
  const tag = t === 'hell'
  const gruen = tag ? '#1c6b2e' : v('--gruen')
  const gelb = tag ? '#7a5600' : v('--gelb')
  return {
    background: v('--wanne'), foreground: v('--text'), cursor: v('--neon'), cursorAccent: v('--wanne'), selectionBackground: v('--wahl'),
    black: v('--flaeche-ueber'), red: v('--rot'), green: gruen, yellow: gelb, blue: v('--violet-ink'), magenta: v('--akzent'), cyan: v('--mint'), white: v('--leise'),
    brightBlack: v('--blass'), brightRed: v('--rot'), brightGreen: gruen, brightYellow: gelb, brightBlue: v('--violet-ink'), brightMagenta: v('--akzent'), brightCyan: v('--mint'), brightWhite: v('--text'),
  }
}

const terminals = new Map<string, Eintrag>()
let thema: 'dunkel' | 'daemmer' | 'glut' | 'hell' = 'dunkel'
let schrift = SCHRIFT_VORGABE
let linkOeffnen: (ziel: string) => void = () => undefined
let projektPfad = ''
export function setzeProjektPfad(p: string): void {
  projektPfad = p
}

export function beiLink(fn: (ziel: string) => void): void {
  linkOeffnen = fn
}

export function setzeThema(t: 'dunkel' | 'daemmer' | 'glut' | 'hell'): void {
  thema = t
  // Erst nach dem Setzen von data-theme lesen: die Tokens hängen daran.
  const th = themenAusTokens(t)
  for (const e of terminals.values()) e.term.options.theme = th
}

export function schriftGroesse(): number {
  return schrift
}

/**
 * Schriftgröße aller Terminals. Mit der Zelle ändert sich, wie viele Spalten und Zeilen in die Fläche
 * passen: sichtbare Terminals gleichen das nach der üblichen Ruhezeit mit tmux ab, die anderen, sobald
 * ihr Reiter wieder vorn ist.
 */
export function setzeSchrift(px: number): number {
  const neu = Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, Math.round(px) || SCHRIFT_VORGABE))
  if (neu === schrift) return schrift
  schrift = neu
  for (const [sid, e] of terminals) {
    e.term.options.fontSize = neu
    void anpassen(sid)
  }
  return schrift
}

/** Ziel eines Hyperlinks: eine Datei (`file://…`) als Pfad, alles andere unverändert. */
export function ausHyperlink(uri: string): string {
  if (!/^file:\/\//i.test(uri)) return uri
  try { return decodeURIComponent(new URL(uri).pathname) } catch { return uri }
}

function anlegen(sid: string): Eintrag {
  const term = new Terminal({
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace", fontSize: schrift, lineHeight: 1.2, cursorBlink: true,
    scrollback: 8000, allowProposedApi: true, macOptionIsMeta: false, theme: themenAusTokens(thema),
    // Links, die eine CLI als Hyperlink ausgibt (OSC 8), gehen wie getippte Adressen in den rechten Bereich.
    // Ohne diese Angabe fragt xterm nach und öffnet ein eigenes Fenster.
    linkHandler: { activate: (_e, uri) => linkOeffnen(ausHyperlink(uri)) },
  })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.loadAddon(new WebLinksAddon((_e, uri) => linkOeffnen(uri)))
  // Absolute Dateipfade im Terminal sind Links in den rechten Bereich (BR-10).
  term.registerLinkProvider({
    provideLinks(zeile, callback) {
      const text = term.buffer.active.getLine(zeile - 1)?.translateToString(true) ?? ''
      const links = pfadeIn(text, projektPfad).map((t) => (
        { range: { start: { x: t.start + 1, y: zeile }, end: { x: t.start + t.text.length, y: zeile } }, text: t.text, activate: () => linkOeffnen(t.text) }
      ))
      callback(links.length ? links : undefined)
    },
  })
  const el = document.createElement('div')
  el.style.height = '100%'
  term.onData((d) => deck.eingabe(sid, d))
  const e: Eintrag = { term, fit, el, zustand: 'neu', seq: 0, puffer: [], cols: 0, rows: 0, offen: false }
  terminals.set(sid, e)
  return e
}

export function terminal(sid: string): Eintrag {
  return terminals.get(sid) ?? anlegen(sid)
}

export function vergessen(sid: string): void {
  const e = terminals.get(sid)
  if (!e) return
  clearTimeout(e.warte)
  e.term.dispose()
  e.el.remove()
  terminals.delete(sid)
}

/** Ausgabe vom Kern. Solange der Schnappschuss aussteht, wird gepuffert und danach nach Nummer gefiltert. */
export function ausgabe(sid: string, data: string, seq: number): void {
  const e = terminals.get(sid)
  if (!e || e.zustand === 'neu') return
  if (e.zustand === 'verbindet') e.puffer.push({ seq, data })
  else if (seq > e.seq) { e.seq = seq; e.term.write(data) }
}

/** Passt die Größe an und holt beim ersten Mal (oder nach `neu`) den Bildschirm aus tmux. */
export async function anpassen(sid: string, neu = false): Promise<void> {
  const e = terminals.get(sid)
  if (!e || !e.el.isConnected || e.el.clientWidth < 40) return
  if (!e.offen) {
    await schriftBereit
    if (e.offen || !e.el.isConnected) return
    e.term.open(e.el)
    e.offen = true
    e.term.focus()
  }
  if (e.zustand === 'verbunden' && !neu) {
    // Während sich die Fläche ändert, bleibt das Terminal so groß, wie tmux es kennt. Erst wenn sie
    // stillsteht, ändern beide gemeinsam die Größe, und der Bildschirm kommt fertig aus tmux: so sieht
    // das Deck nie die Neuzeichnung der CLI für die alte Breite in der neuen.
    clearTimeout(e.warte)
    const d = e.fit.proposeDimensions()
    if (!d || (d.cols === e.cols && d.rows === e.rows)) return
    e.warte = setTimeout(() => void abgleichen(sid, e), GROESSE_RUHE_MS)
    return
  }
  if (e.zustand === 'verbindet') return
  e.fit.fit()
  await abgleichen(sid, e)
}

/** Größe an tmux, Bildschirm aus tmux. Was währenddessen ausgegeben wird, folgt nach Nummer. */
async function abgleichen(sid: string, e: Eintrag): Promise<void> {
  if (e.zustand === 'verbindet' || !e.el.isConnected) return
  const d = e.fit.proposeDimensions()
  if (!d) return
  if (d.cols !== e.term.cols || d.rows !== e.term.rows) e.term.resize(d.cols, d.rows)
  e.zustand = 'verbindet'
  e.puffer = []
  e.cols = d.cols
  e.rows = d.rows
  const snap = (await deck.ruf('verbinden', sid, d.cols, d.rows)) as { wiederherstellen: string; seq: number } | null
  if (!snap) { e.zustand = 'neu'; return }
  e.term.write(snap.wiederherstellen)
  e.seq = snap.seq
  for (const p of e.puffer) if (p.seq > e.seq) { e.seq = p.seq; e.term.write(p.data) }
  e.puffer = []
  e.zustand = 'verbunden'
}

export function zuruecksetzen(sid: string): void {
  const e = terminals.get(sid)
  if (e) e.zustand = 'neu'
}
