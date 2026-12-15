/** Terminals der Sessions. Sie leben außerhalb von Preact, damit ein Reiterwechsel nichts neu aufbaut. */
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { deck, ruf } from './bruecke'
import { pfadeIn } from './pfade'
import { terminalFarben, type Palette, type ThemaId } from '../core/thema'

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
  /** So oft ist der Schnappschuss hintereinander gescheitert. */
  fehl?: number
  /** Session eines anderen Rechners, der gerade nicht verbunden ist: keine Eingabe, kein Schnappschuss. */
  eingefroren?: boolean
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
 *
 * BlueCollar bringt eigene, ruhige Töne mit (--ansi-…, bluecollar.css). Die Palette „farbsicher“ (R-54) tauscht in
 * jeder Gestaltung die Töne, die bei Rot-Grün-Schwäche zusammenfallen, gegen --ansi-sicher-… (deck-farben.css).
 * Welche Farbe aus welchem Token kommt, steht in `terminalFarben` (src/core/thema.ts); test/farben.test.ts rechnet damit die Kontraste nach.
 */
function themenAusTokens(): ITheme {
  const id = inhaltThema()
  // Steht der Inhalt in einem anderen Thema als das Fenster (Tauchgang), liest eine unsichtbare Probe die Tokens dort.
  let probe: HTMLElement | null = null
  if (id !== document.documentElement.dataset.theme && document.body) {
    probe = document.createElement('div')
    probe.dataset.theme = id
    probe.hidden = true
    document.body.append(probe)
  }
  const stil = getComputedStyle(probe ?? document.documentElement)
  const werte = new Map<string, string>()
  const v = (n: string) => { if (!werte.has(n)) werte.set(n, stil.getPropertyValue(`--${n}`).trim()); return werte.get(n)! }
  const f = terminalFarben(id, palette, v)
  const thema: ITheme = {
    background: v('well'), foreground: v('ink'), cursor: v('cyan'), cursorAccent: v('well'), selectionBackground: v('cyan-wash'),
    black: f.black, red: f.red, green: f.green, yellow: f.yellow, blue: f.blue, magenta: f.magenta, cyan: f.cyan, white: f.white,
    brightBlack: f['bright-black'], brightRed: f['bright-red'], brightGreen: f['bright-green'], brightYellow: f['bright-yellow'], brightBlue: f['bright-blue'], brightMagenta: f['bright-magenta'], brightCyan: f['bright-cyan'], brightWhite: v('ink'),
  }
  probe?.remove()
  return thema
}

/** Thema des Inhalts (Terminal, Ansichten): steht am Wurzelelement in `data-inhalt`, sonst gilt das des Fensters. */
function inhaltThema(): ThemaId {
  const w = document.documentElement.dataset
  return (w.inhalt || w.theme || 'night') as ThemaId
}

/**
 * Terminal und Ansichten im Thema des Inhalts (R-85): im Tauchgang tragen sie `data-theme="scuba"` im gelben Fenster,
 * sonst nichts Eigenes. Beim Anlegen und bei jedem Wechsel des Themas aufrufen.
 */
export function inhaltAn(el: HTMLElement | null): void {
  if (!el) return
  const id = inhaltThema()
  if (id !== document.documentElement.dataset.theme) el.dataset.theme = id
  else delete el.dataset.theme
}

const terminals = new Map<string, Eintrag>()
let palette: Palette = 'standard'
let schrift = SCHRIFT_VORGABE
let linkOeffnen: (ziel: string) => void = () => undefined
let projektPfad = ''
export function setzeProjektPfad(p: string): void {
  projektPfad = p
}

export function beiLink(fn: (ziel: string) => void): void {
  linkOeffnen = fn
}

/** Farben neu aus den Tokens lesen. Erst nach dem Setzen von data-theme aufrufen: die Tokens hängen daran. */
export function setzeThema(): void {
  const th = themenAusTokens()
  for (const e of terminals.values()) e.term.options.theme = th
}

/** Palette der 16 Farben wählen; wirkt sofort in allen Terminals. */
export function setzePalette(p: Palette): void {
  if (p === palette) return
  palette = p
  setzeThema()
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
    scrollback: 8000, allowProposedApi: true, macOptionIsMeta: false, theme: themenAusTokens(),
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
  term.onData((d) => { if (!e.eingefroren) deck.eingabe(sid, d) })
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
  if (!e || !e.el.isConnected || e.el.clientWidth < 40 || e.eingefroren) return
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
  let snap: { wiederherstellen: string; seq: number } | null
  try {
    snap = await ruf<typeof snap>('verbinden', sid, d.cols, d.rows)
  } catch {
    // Scheitert der Schnappschuss, blieb das Terminal sonst für immer auf „verbindet“: leer, und jede Ausgabe nur im Puffer.
    if (terminals.get(sid) !== e) return
    e.zustand = 'neu'
    e.puffer = []
    e.fehl = (e.fehl ?? 0) + 1
    clearTimeout(e.warte)
    e.warte = setTimeout(() => void anpassen(sid), Math.min(10000, 500 * 2 ** e.fehl))
    return
  }
  // Projekt gewechselt, während der Schnappschuss unterwegs war: dieses Terminal gibt es nicht mehr.
  if (terminals.get(sid) !== e) return
  if (!snap) { e.zustand = 'neu'; return }
  // Anbindung inzwischen erneuert (`zuruecksetzen`): dieser Schnappschuss ist von davor.
  if (e.zustand !== 'verbindet') return void anpassen(sid)
  e.fehl = 0
  e.term.write(snap.wiederherstellen)
  e.seq = snap.seq
  for (const p of e.puffer) if (p.seq > e.seq) { e.seq = p.seq; e.term.write(p.data) }
  e.puffer = []
  e.zustand = 'verbunden'
}

/**
 * Text aus der Zwischenablage in eine Session. Kennt ihr Terminal geklammertes Einfügen, bleiben Umbrüche Umbrüche.
 * Sonst (Shell, Session eines anderen Projekts) würde jeder Umbruch abschicken: dann wird es eine Zeile.
 */
export function einfuegen(sid: string, roh: string): void {
  // Steuerzeichen raus, auch in der Klammer: ein ESC im Text könnte sie vorzeitig schließen und als Tastendruck gelten.
  const text = roh.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
  const e = terminals.get(sid)
  if (e?.zustand === 'verbunden' && e.term.modes.bracketedPasteMode) e.term.paste(text)
  else deck.eingabe(sid, text.replace(/\s*\n+\s*/g, ' ').replace(/\t/g, ' ').trim())
}

/**
 * Einfrieren, solange der Rechner einer entfernten Session getrennt ist (R-62): der Bildschirm bleibt stehen, Tasten
 * gehen nirgends hin. Beim Auftauen kommt der Bildschirm neu von dort; was dazwischen geschah, kam ja nicht an.
 */
export function einfrieren(sid: string, an: boolean): void {
  const e = terminals.get(sid)
  if (!e || !!e.eingefroren === an) return
  e.eingefroren = an
  e.el.classList.toggle('eingefroren', an)
  if (an) { clearTimeout(e.warte); return }
  e.zustand = 'neu'
  void anpassen(sid)
}

export function zuruecksetzen(sid: string): void {
  const e = terminals.get(sid)
  if (e) e.zustand = 'neu'
}

/**
 * Die Verbindung zum Kern war weg (R-58): was dazwischen ausgegeben wurde, kam nicht an. Jedes Terminal
 * holt seinen Bildschirm neu aus tmux; sichtbare sofort, verdeckte, sobald ihr Reiter wieder vorn ist.
 */
export function alleNeuVerbinden(): void {
  for (const [sid, e] of terminals) {
    clearTimeout(e.warte)
    e.zustand = 'neu'
    void anpassen(sid)
  }
}
