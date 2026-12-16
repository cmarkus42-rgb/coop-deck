/**
 * Markier-Ebene in jedem Artefakt- und Web-Reiter.
 *
 * Aufgabe ist nicht das Bild, sondern der Bezug: zu jeder Marke wird ermittelt,
 * was gemeint ist. Artefakte des Decks kennzeichnen ihre Inhalte mit
 * `data-coop-ref`; bei allem anderen wird aus Selektor und sichtbarem Text
 * geschätzt und der Bezug als unsicher gekennzeichnet (KO-06, KO-09).
 *
 * Gestaltet wird nur über das CSSOM und SVG-Attribute, damit die Ebene auch auf
 * Seiten mit strenger Content-Security-Policy erscheint.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { ansichtTaste, feldArt, feldSichtbar, feldVomMenschen, mitLeer, type AnsichtSchrift } from '../core/diktat-feld'

type Werkzeug = 'zeigen' | 'rahmen' | 'pfeil' | 'freihand' | 'text'
interface Rechteck { x: number; y: number; w: number; h: number }
interface Bezug { ref?: string; label?: string; selektor?: string; inhalt?: string; datei?: string; zeile?: number; unsicher: boolean }
interface Marke {
  nr: number
  art: Werkzeug
  el: Element | null
  /** Lage in Dokumentkoordinaten, falls kein Element verfolgt wird. */
  doc: Rechteck
  punkte?: [number, number][]
}

const SVG = 'http://www.w3.org/2000/svg'
// Die Markierungen liegen über fremden Seiten, deren Farben das Deck nicht kennt: feste Werte aus NeonCipher
// (magenta, on-neon, cyan), die in beiden Themes dieselben sind.
const NEON = '#ff2bd6'
const DUNKEL = '#14121f'
const BLICK = '#22e6ff'

let wurzel: HTMLDivElement | null = null
let svg: SVGSVGElement | null = null
let fang: HTMLDivElement | null = null
let werkzeug: Werkzeug | null = null
let marken: Marke[] = []
let naechste = 1
let zug: { x0: number; y0: number; punkte: [number, number][] } | null = null
let schwebt: Element | null = null

function aufbauen(): void {
  if (wurzel?.isConnected) return
  wurzel = document.createElement('div')
  wurzel.setAttribute('data-coop-ebene', '')
  Object.assign(wurzel.style, { position: 'fixed', inset: '0', zIndex: '2147483646', pointerEvents: 'none', margin: '0', padding: '0', border: '0' })
  svg = document.createElementNS(SVG, 'svg')
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible' })
  fang = document.createElement('div')
  Object.assign(fang.style, { position: 'absolute', inset: '0', pointerEvents: 'none', cursor: 'crosshair', touchAction: 'none' })
  wurzel.append(svg, fang)
  document.documentElement.append(wurzel)
  fang.addEventListener('pointerdown', runter)
  fang.addEventListener('pointermove', bewegt)
  fang.addEventListener('pointerup', hoch)
  fang.addEventListener('pointerleave', () => { schwebt = null; zeichnen() })
}

/** Das oberste Element der Seite unter dem Punkt, an der eigenen Ebene vorbei. Ohne die Ebene dafür auszublenden: das ließe den Zeiger flackern. */
function darunter(x: number, y: number): Element | null {
  return document.elementsFromPoint(x, y).find((e) => !wurzel?.contains(e)) ?? null
}

// --- Bezug ----------------------------------------------------------------

function sichtbarerText(el: Element): string {
  const h = el as HTMLElement
  const t = (h.innerText || h.textContent || '').replace(/\s+/g, ' ').trim()
  if (t) return t.slice(0, 220)
  return (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || (el as HTMLInputElement).value || '').slice(0, 220)
}

function selektor(el: Element): string {
  const teile: string[] = []
  let cur: Element | null = el
  for (let i = 0; cur && cur !== document.documentElement && i < 6; i++) {
    if (cur.id && /^[A-Za-z][\w-]*$/.test(cur.id)) {
      teile.unshift(`#${cur.id}`)
      break
    }
    const tag = cur.tagName.toLowerCase()
    const eltern: Element | null = cur.parentElement
    const gleiche = eltern ? [...eltern.children].filter((c) => c.tagName === cur!.tagName) : []
    const klasse = [...cur.classList].find((c) => /^[A-Za-z][\w-]*$/.test(c) && c.length < 30)
    teile.unshift(gleiche.length > 1 ? `${tag}:nth-of-type(${gleiche.indexOf(cur) + 1})` : klasse ? `${tag}.${klasse}` : tag)
    cur = eltern
  }
  return teile.join(' > ')
}

function bezugVon(el: Element | null): Bezug {
  if (!el) return { unsicher: true }
  const traeger = el.closest('[data-coop-ref]')
  if (traeger) {
    const zeile = Number(traeger.getAttribute('data-coop-zeile'))
    // `data-coop-ohne-inhalt`: die Seite will, dass nur der Bezug hinausgeht (Dateibrowser: Pfad und Zeile, nie der Text der Zeile).
    const ohneInhalt = traeger.hasAttribute('data-coop-ohne-inhalt')
    return {
      ref: traeger.getAttribute('data-coop-ref') ?? undefined,
      label: traeger.getAttribute('data-coop-label') || (ohneInhalt ? traeger.getAttribute('data-coop-ref') ?? '' : sichtbarerText(traeger).slice(0, 120)),
      datei: traeger.getAttribute('data-coop-datei') ?? undefined,
      zeile: Number.isFinite(zeile) && zeile > 0 ? zeile : undefined,
      // Wurde ein Teil innerhalb des Trägers getroffen, hilft dessen Text beim Verstehen.
      inhalt: traeger !== el && !ohneInhalt ? sichtbarerText(el) || undefined : undefined,
      unsicher: false,
    }
  }
  return { selektor: selektor(el), inhalt: sichtbarerText(el) || undefined, unsicher: true }
}

/** Was ein Rahmen meint: alle gekennzeichneten Inhalte darin, sonst das größte Element, das hineinpasst. */
function bezugVonRahmen(r: Rechteck): { bezug: Bezug; el: Element | null } {
  const drin = [...document.querySelectorAll('[data-coop-ref]')].filter((e) => {
    const b = e.getBoundingClientRect()
    const mx = b.left + b.width / 2
    const my = b.top + b.height / 2
    // Zeilen eines Quelltexts sind so breit wie die längste: ihre Mitte liegt oft neben dem Fenster. Für sie zählt die Höhe.
    const quer = e.hasAttribute('data-coop-bereich') ? b.left < r.x + r.w && b.right > r.x : mx >= r.x && mx <= r.x + r.w
    return b.width > 0 && quer && my >= r.y && my <= r.y + r.h
  })
  // Nur die innersten: ein Träger, der einen anderen getroffenen enthält, fällt weg.
  const alle = drin.filter((e) => !drin.some((o) => o !== e && e.contains(o)))
  // Lauter Zeilen derselben Datei, von der Seite als Bereich freigegeben (`data-coop-bereich`, Dateibrowser R-47):
  // ein Bezug `datei:<pfad>:<von>-<bis>`, so lang er auch ist. Er nennt Pfad und Zeilen, nicht den Inhalt.
  const datei = alle[0]?.getAttribute('data-coop-datei')
  const zeilen = alle.map((e) => Number(e.getAttribute('data-coop-zeile')))
  if (alle.length > 1 && datei && alle.every((e, i) => e.hasAttribute('data-coop-bereich') && e.getAttribute('data-coop-datei') === datei && zeilen[i] > 0)) {
    const von = Math.min(...zeilen)
    const bis = Math.max(...zeilen)
    return { el: null, bezug: { ref: `datei:${datei}:${von}-${bis}`, label: `${datei}:${von}-${bis}`, datei, zeile: von, unsicher: false } }
  }
  const innen = alle.slice(0, 8)
  if (innen.length === 1) return { bezug: bezugVon(innen[0]), el: innen[0] }
  if (innen.length > 1) {
    return {
      el: null,
      bezug: {
        ref: innen.map((e) => e.getAttribute('data-coop-ref')).join(', '),
        label: innen.map((e) => e.getAttribute('data-coop-label') || sichtbarerText(e).slice(0, 60)).join(' | '),
        datei: innen[0].getAttribute('data-coop-datei') ?? undefined,
        unsicher: false,
      },
    }
  }
  let el = darunter(r.x + r.w / 2, r.y + r.h / 2)
  while (el?.parentElement && el.parentElement !== document.body) {
    const b = el.parentElement.getBoundingClientRect()
    if (b.left < r.x - 16 || b.top < r.y - 16 || b.right > r.x + r.w + 16 || b.bottom > r.y + r.h + 16) break
    el = el.parentElement
  }
  return { bezug: bezugVon(el), el: null }
}

// --- Zeichnen -------------------------------------------------------------

function knoten<K extends keyof SVGElementTagNameMap>(tag: K, attr: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attr)) n.setAttribute(k, String(v))
  return n
}

function sichtRechteck(m: Marke): Rechteck {
  if (m.el?.isConnected) {
    const b = m.el.getBoundingClientRect()
    return { x: b.left, y: b.top, w: b.width, h: b.height }
  }
  return { x: m.doc.x - scrollX, y: m.doc.y - scrollY, w: m.doc.w, h: m.doc.h }
}

/** Jede Linie doppelt: dunkel darunter, Neon darüber — lesbar auf hellem wie dunklem Grund. */
function doppelt(tag: 'rect' | 'polyline' | 'line', attr: Record<string, string | number>): SVGElement[] {
  return [
    knoten(tag, { ...attr, fill: 'none', stroke: DUNKEL, 'stroke-width': 5, 'stroke-linejoin': 'miter' }),
    knoten(tag, { ...attr, fill: 'none', stroke: NEON, 'stroke-width': 2, 'stroke-linejoin': 'miter' }),
  ]
}

function plakette(nr: number, x: number, y: number): SVGElement[] {
  const b = nr > 9 ? 26 : 20
  const px = Math.max(2, Math.min(innerWidth - b - 2, x))
  const py = Math.max(2, Math.min(innerHeight - 22, y))
  const t = knoten('text', { x: px + b / 2, y: py + 15, 'text-anchor': 'middle', fill: DUNKEL, 'font-size': 13, 'font-weight': 700, 'font-family': 'ui-monospace, Menlo, monospace' })
  t.textContent = String(nr)
  return [knoten('rect', { x: px, y: py, width: b, height: 20, fill: NEON, stroke: DUNKEL, 'stroke-width': 2 }), t]
}

function zeichnen(): void {
  if (!svg) return
  svg.replaceChildren()
  if (schwebt && werkzeug === 'zeigen') {
    const b = schwebt.getBoundingClientRect()
    svg.append(knoten('rect', { x: b.left, y: b.top, width: b.width, height: b.height, fill: 'rgba(34,230,255,0.14)', stroke: BLICK, 'stroke-width': 2, 'stroke-dasharray': '6 4' }))
  }
  for (const m of marken) {
    const r = sichtRechteck(m)
    // Außerhalb des Ausschnitts nichts zeichnen: eine an den Rand geklemmte Nummer zeigte auf das Falsche.
    if (r.y + r.h < 0 || r.y > innerHeight || r.x + r.w < 0 || r.x > innerWidth) continue
    const dx = m.el?.isConnected ? 0 : -scrollX
    const dy = m.el?.isConnected ? 0 : -scrollY
    if (m.art === 'zeigen' || m.art === 'rahmen') {
      svg.append(...doppelt('rect', { x: r.x - 2, y: r.y - 2, width: r.w + 4, height: r.h + 4 }))
      svg.append(...plakette(m.nr, r.x - 4, r.y - 24))
    } else if (m.art === 'freihand' && m.punkte) {
      svg.append(...doppelt('polyline', { points: m.punkte.map(([x, y]) => `${x + dx},${y + dy}`).join(' ') }))
      svg.append(...plakette(m.nr, m.punkte[0][0] + dx - 10, m.punkte[0][1] + dy - 26))
    } else if (m.art === 'pfeil' && m.punkte) {
      const [[x1, y1], [x2, y2]] = m.punkte.map(([x, y]) => [x + dx, y + dy] as [number, number])
      const w = Math.atan2(y2 - y1, x2 - x1)
      const spitze = [[x2, y2], [x2 - 14 * Math.cos(w - 0.45), y2 - 14 * Math.sin(w - 0.45)], [x2 - 14 * Math.cos(w + 0.45), y2 - 14 * Math.sin(w + 0.45)]]
      svg.append(...doppelt('line', { x1, y1, x2, y2 }))
      svg.append(knoten('polygon', { points: spitze.map((p) => p.join(',')).join(' '), fill: NEON, stroke: DUNKEL, 'stroke-width': 2 }))
      svg.append(...plakette(m.nr, x1 - 10, y1 - 24))
    } else {
      svg.append(...plakette(m.nr, r.x - 10, r.y - 10))
    }
  }
  if (zug && werkzeug && werkzeug !== 'zeigen' && werkzeug !== 'text') {
    const p = zug.punkte
    const [x, y] = p[p.length - 1]
    if (werkzeug === 'rahmen') svg.append(...doppelt('rect', { x: Math.min(zug.x0, x), y: Math.min(zug.y0, y), width: Math.abs(x - zug.x0), height: Math.abs(y - zug.y0) }))
    if (werkzeug === 'pfeil') svg.append(...doppelt('line', { x1: zug.x0, y1: zug.y0, x2: x, y2: y }))
    if (werkzeug === 'freihand') svg.append(...doppelt('polyline', { points: p.map((q) => q.join(',')).join(' ') }))
  }
}

// --- Eingabe --------------------------------------------------------------

function melden(m: Marke, bezug: Bezug): void {
  marken.push(m)
  zeichnen()
  const r = sichtRechteck(m)
  ipcRenderer.sendToHost('coop-marke', { nr: m.nr, art: m.art, bezug, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) } })
}

function runter(e: PointerEvent): void {
  if (!werkzeug) return
  e.preventDefault()
  e.stopPropagation()
  fang!.setPointerCapture(e.pointerId)
  zug = { x0: e.clientX, y0: e.clientY, punkte: [[e.clientX, e.clientY]] }
}

function bewegt(e: PointerEvent): void {
  if (!werkzeug) return
  if (zug) {
    zug.punkte.push([e.clientX, e.clientY])
  } else if (werkzeug === 'zeigen') {
    schwebt = darunter(e.clientX, e.clientY)
  }
  zeichnen()
}

function hoch(e: PointerEvent): void {
  if (!werkzeug || !zug) return
  e.preventDefault()
  const z = zug
  zug = null
  const x = e.clientX
  const y = e.clientY
  const nr = naechste++
  const doc = (r: Rechteck): Rechteck => ({ x: r.x + scrollX, y: r.y + scrollY, w: r.w, h: r.h })
  if (werkzeug === 'zeigen' || werkzeug === 'text') {
    const el = darunter(x, y)
    const traeger = el?.closest('[data-coop-ref]') ?? el
    const b = traeger?.getBoundingClientRect()
    if (werkzeug === 'zeigen' && traeger && b) melden({ nr, art: 'zeigen', el: traeger, doc: doc({ x: b.left, y: b.top, w: b.width, h: b.height }) }, bezugVon(el))
    else melden({ nr, art: 'text', el: null, doc: doc({ x, y, w: 0, h: 0 }) }, bezugVon(el))
    schwebt = null
    return
  }
  const r: Rechteck = { x: Math.min(z.x0, x), y: Math.min(z.y0, y), w: Math.abs(x - z.x0), h: Math.abs(y - z.y0) }
  if (werkzeug === 'pfeil') {
    if (r.w + r.h < 8) { naechste--; zeichnen(); return }
    // Ein Pfeil meint, worauf seine Spitze zeigt.
    melden({ nr, art: 'pfeil', el: null, doc: doc(r), punkte: [[z.x0 + scrollX, z.y0 + scrollY], [x + scrollX, y + scrollY]] }, bezugVon(darunter(x, y)))
    return
  }
  if (r.w < 6 && r.h < 6) { naechste--; zeichnen(); return }
  if (werkzeug === 'freihand') {
    const xs = z.punkte.map((p) => p[0])
    const ys = z.punkte.map((p) => p[1])
    const box: Rechteck = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    melden({ nr, art: 'freihand', el: null, doc: doc(box), punkte: z.punkte.map(([px, py]) => [px + scrollX, py + scrollY]) }, bezugVonRahmen(box).bezug)
    return
  }
  const treffer = bezugVonRahmen(r)
  melden({ nr, art: 'rahmen', el: treffer.el, doc: doc(r) }, treffer.bezug)
}

function setzeWerkzeug(w: Werkzeug | null): void {
  aufbauen()
  werkzeug = w
  schwebt = null
  zug = null
  if (fang) fang.style.pointerEvents = w ? 'auto' : 'none'
  zeichnen()
}

// --- Konnektor (window.coopDeck) ------------------------------------------
// Jede Ansicht bekommt die Schnittstelle; ob die Seite sie nutzen darf, entscheidet die Oberfläche bei
// jedem Aufruf (angemeldetes web-Artefakt, Herkunft der aktuellen Adresse). Ohne Antwort gilt: nein.

type Hoerer = (daten: unknown) => void
const hoerer = new Map<string, Hoerer[]>()
const offen = new Map<number, (wert: unknown) => void>()
let rufNr = 0

function rufe(aufruf: string, daten?: Record<string, unknown>): Promise<unknown> {
  const nein = aufruf === 'bereit' ? null : false
  return new Promise((fertig) => {
    const id = ++rufNr
    offen.set(id, fertig)
    // Eine Rückmeldung bringt ihre Bezüge als Marken mit: die Nummern vergibt die Ebene, damit sie zu den gezeichneten passen.
    const nrs = aufruf === 'rueckmeldung' && Array.isArray(daten?.refs) ? (daten!.refs as unknown[]).slice(0, 20).map(() => naechste++) : undefined
    try { ipcRenderer.sendToHost('coop-konnektor', { id, aufruf, daten: daten ?? {}, nrs }) } catch { offen.delete(id); fertig(nein) }
    setTimeout(() => { if (offen.delete(id)) fertig(nein) }, 4000)
  })
}

ipcRenderer.on('coop-konnektor-antwort', (_e, a: { id: number; wert: unknown }) => {
  const fertig = offen.get(a.id)
  if (fertig) { offen.delete(a.id); fertig(a.wert) }
})
// Ein Sprung, der kommt, bevor die Seite horcht (frisch geöffneter Reiter), wird nachgereicht, sobald sie es tut.
let wartenderSprung: unknown = null
ipcRenderer.on('coop-konnektor-ereignis', (_e, m: { name: string; daten: unknown }) => {
  const fns = hoerer.get(m.name) ?? []
  if (m.name === 'springe' && !fns.length) wartenderSprung = m.daten
  for (const fn of fns) { try { fn(m.daten) } catch { /* Fehler der Seite bleiben in der Seite */ } }
})

const EREIGNISSE = ['springe', 'sitzung', 'thema', 'sichtbar']
try {
  contextBridge.exposeInMainWorld('coopDeck', {
    version: 1,
    bereit: () => rufe('bereit'),
    on: (name: string, fn: Hoerer) => {
      if (!EREIGNISSE.includes(name) || typeof fn !== 'function') return false
      hoerer.set(name, [...(hoerer.get(name) ?? []), fn])
      if (name === 'springe' && wartenderSprung) {
        const d = wartenderSprung
        wartenderSprung = null
        setTimeout(() => { try { fn(d) } catch { /* in der Seite */ } }, 0)
      }
      return true
    },
    off: (name: string, fn: Hoerer) => { hoerer.set(name, (hoerer.get(name) ?? []).filter((f) => f !== fn)) },
    bezug: (ref: unknown, label?: unknown) => rufe('bezug', { ref, label }),
    verknuepfen: () => rufe('verknuepfen'),
    rueckmeldung: (d: { text?: unknown; refs?: unknown; bild?: unknown } = {}) => rufe('rueckmeldung', { text: d?.text, refs: d?.refs, bild: d?.bild }),
    hinweis: (text: unknown) => rufe('hinweis', { text }),
  })
} catch { /* ohne isolierten Kontext keine Schnittstelle */ }

ipcRenderer.on('coop-werkzeug', (_e, w: Werkzeug | null) => setzeWerkzeug(w))
ipcRenderer.on('coop-entfernen', (_e, nr: number) => { marken = marken.filter((m) => m.nr !== nr); zeichnen() })
ipcRenderer.on('coop-leeren', () => { marken = []; naechste = 1; zeichnen() })

window.addEventListener('scroll', () => zeichnen(), { capture: true, passive: true })
window.addEventListener('resize', () => zeichnen())
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && werkzeug) {
    setzeWerkzeug(null)
    ipcRenderer.sendToHost('coop-abbruch')
  }
}, true)

// --- Diktat in Felder der Seite (R-94) --------------------------------------
// Das Deck sieht nur das webview-Element, nicht das Feld darin. Hier steht fest, ob ein beschreibbares Feld den Fokus
// hat, das der Mensch gesetzt hat; dem Deck geht nur ja oder nein. Erkannter Text kommt zurück und wird hier wie
// getippt eingefügt. Die Seite erreicht diese Kanäle nicht (kein ipcRenderer im Hauptkontext, nur isTrusted zählt).

/** Das Feld mit Fokus, auch in offenen Shadow-Roots, wenn es eines ist, in das diktiert wird. */
function schreibbar(): HTMLElement | null {
  let el: Element | null = document.activeElement
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  if (!(el instanceof HTMLElement)) return null
  const art = feldArt({
    tag: el.tagName,
    type: el instanceof HTMLInputElement ? el.type : undefined,
    readOnly: el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.readOnly : undefined,
    disabled: el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.disabled : undefined,
    editierbar: el.isContentEditable,
  })
  return art ? el : null
}

/** Letzte echte Geste: Zeit, Tab oder Klick, und bei einem Klick sein Pfad bis zum Dokument. */
let geste: { zeit: number; tab: boolean; pfad: EventTarget[]; ereignis: Event } | null = null
let feldEl: HTMLElement | null = null
let feldGemeldet = false
function feldMelden(): void {
  const an = !!feldEl && feldEl.isConnected && schreibbar() === feldEl
  if (an === feldGemeldet) return
  feldGemeldet = an
  try { ipcRenderer.sendToHost('coop-feld', an) } catch { /* Ansicht geht gerade */ }
}
/** Lag der Klick auf dem Feld: das Feld selbst oder ein Element darin, oder eine Beschriftung, die zu ihm gehört. */
const klickAuf = (el: HTMLElement): boolean => !!geste && (geste.pfad.includes(el) || geste.pfad.some((n) => n instanceof HTMLLabelElement && n.control === el))
/** Ist das Feld zu sehen? Unsichtbare Felder (versteckt, winzig, außerhalb, durchsichtig) wählt niemand. */
function sichtbar(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  const pruefen = (el as HTMLElement & { checkVisibility?: (o: object) => boolean }).checkVisibility
  return feldSichtbar({
    breite: r.width, hoehe: r.height, links: r.left, oben: r.top, rechts: r.right, unten: r.bottom,
    fensterBreite: innerWidth, fensterHoehe: innerHeight,
    sichtbar: pruefen ? pruefen.call(el, { opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) : true,
    deckkraft: deckkraft(el),
    getroffen: getroffen(el, r),
  })
}
/** Deckkraft des Feldes mit allen Vorfahren, auch über Shadow-Roots hinweg. */
function deckkraft(el: Element): number {
  let d = 1
  for (let n: Element | null = el; n; n = n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null)) {
    const o = Number(getComputedStyle(n).opacity)
    if (Number.isFinite(o)) d *= o
  }
  return d
}
/** Trifft ein Klick in der Mitte des sichtbaren Teils das Feld selbst? Verdeckte oder weggeschnittene Felder nicht. */
function getroffen(el: HTMLElement, r: DOMRect): boolean {
  const x = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2
  const y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2
  const wurzel = el.getRootNode() as Document | ShadowRoot
  const t = wurzel.elementFromPoint ? wurzel.elementFromPoint(x, y) : document.elementFromPoint(x, y)
  return !!t && (t === el || el.contains(t))
}
function feldBewerten(): void {
  const el = schreibbar()
  // Fokus noch während der Tab-Taste: die Seite setzt ihn selbst und kann die Taste danach noch abfangen. Entschieden
  // wird nach der Taste (setTimeout in ihrem Hörer), wenn `defaultPrevented` feststeht; bis dahin gilt kein Feld.
  if (geste?.tab && geste.ereignis.eventPhase !== Event.NONE && el !== feldEl) { feldEl = null; return feldMelden() }
  // `defaultPrevented` gilt erst, wenn die Seite ihre Ereignisse behandelt hat: hier, nach setTimeout oder bei focusin danach.
  const g = geste && el ? { zeit: geste.zeit, tab: geste.tab, aufFeld: klickAuf(el), abgefangen: geste.ereignis.defaultPrevented } : null
  feldEl = el && feldVomMenschen({ jetzt: Date.now(), geste: g, blieb: el === feldEl, sichtbar: el === feldEl || sichtbar(el) }) ? el : null
  feldMelden()
}
// Nach Klick oder Tab hat sich der Fokus gesetzt, sobald die Seite ihr Ereignis behandelt hat. Andere Tasten wählen
// kein Feld: wer in ein Feld tippt, hat es schon gewählt.
window.addEventListener('pointerdown', (e) => {
  if (!e.isTrusted) return
  geste = { zeit: Date.now(), tab: false, pfad: e.composedPath(), ereignis: e }
  setTimeout(feldBewerten, 0)
}, true)
window.addEventListener('keydown', (e) => {
  if (!e.isTrusted || e.key !== 'Tab') return
  const g = { zeit: Date.now(), tab: true, pfad: [], ereignis: e }
  geste = g
  // Tab wirkt einmal: auf den Fokuswechsel, den die Taste selbst bewirkt (gleich nach ihrem Ereignis, vor diesem
  // setTimeout). Danach ist die Geste verbraucht; was die Seite später fokussiert, zählt nicht.
  setTimeout(() => { feldBewerten(); if (geste === g) geste = null }, 0)
}, true)
window.addEventListener('focusin', () => feldBewerten(), true)
// Verlässt der Fokus das gewählte Feld innerhalb der Seite, ist es nicht mehr gewählt: holt die Seite ihn per Skript
// zurück, zählt das nicht. Beim Wechsel in ein anderes Fenster bleibt das Element aktiv und das Feld gewählt.
window.addEventListener('focusout', () => setTimeout(() => {
  if (feldEl && schreibbar() !== feldEl) feldEl = null
  feldMelden()
}, 0), true)

/** Text vor der Einfügemarke, damit ein Diktat nicht am vorigen Wort klebt. */
function vorDerMarke(el: HTMLElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value.slice(0, el.selectionStart ?? el.value.length)
  const sel = getSelection()
  if (!sel?.rangeCount) return ''
  const r = document.createRange()
  r.selectNodeContents(el)
  r.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset)
  return r.toString()
}

/** Fügt ein wie getippt: über den Editierbefehl (mit Rückgängig), sonst direkt mit input-Ereignis. */
function einfuegen(el: HTMLElement, text: string): void {
  if (document.execCommand('insertText', false, text)) return
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.setRangeText(text, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, 'end')
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
  }
}

function schreiben(el: HTMLElement, a: AnsichtSchrift): boolean {
  if (a.art === 'text') {
    if (typeof a.text !== 'string' || !a.text) return false
    einfuegen(el, mitLeer(vorDerMarke(el), a.text))
    return true
  }
  if (a.art === 'zeile') {
    if (el instanceof HTMLInputElement) return false
    if (el instanceof HTMLTextAreaElement) einfuegen(el, '\n')
    else if (!document.execCommand('insertLineBreak')) einfuegen(el, '\n')
    return true
  }
  if (a.art === 'leeren') {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.select()
      if (!document.execCommand('delete')) {
        el.setRangeText('', 0, el.value.length, 'end')
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))
      }
    } else {
      getSelection()?.selectAllChildren(el)
      document.execCommand('delete')
    }
    return true
  }
  return false
}

ipcRenderer.on('coop-diktat', (_e, a: AnsichtSchrift) => {
  // Geschrieben wird nur in das Feld, das der Mensch gesetzt hat und das noch den Fokus hat.
  const el = feldEl && feldEl.isConnected && schreibbar() === feldEl ? feldEl : null
  let ok = false
  try { ok = !!el && !!a && schreiben(el, a) } catch { ok = false }
  try { ipcRenderer.sendToHost('coop-diktat-ergebnis', ok) } catch { /* Ansicht geht gerade */ }
})

// Diktat und Zuhören per Taste auch mit dem Fokus in der Seite: die Tasten gehen sonst an die Seite, nicht ans Deck.
window.addEventListener('keydown', (e) => {
  const taste = ansichtTaste(e, process.platform === 'darwin')
  if (!taste) return
  e.preventDefault()
  e.stopPropagation()
  try { ipcRenderer.sendToHost('coop-taste', taste) } catch { /* Ansicht geht gerade */ }
}, true)
