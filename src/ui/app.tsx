import { render, Fragment, type ComponentChildren } from 'preact'
import { Lokal } from '@lokal/ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import '@xterm/xterm/css/xterm.css'
import './stil.css'
import { I } from './icon'
import { deck, kern, ruf, fenster, type Artefakt, type Befehl, type Cli, type Dienst, dienstZustand, type FernLage, type FernSeiten, type Hinweis, type HoerMeldung, type Layout, type Marke, type Posten, type Projekt, type Raum, type Sicht, type Sitzung, type SprachLage, type Treffer, type Zustand } from './bruecke'
import * as T from './terminal'
import { Dialoge, DIENST_LAMPE, type DialogArt } from './dialoge'
import { gebiet, setzeSprache, sprache, t, tIn, SPRACHEN, type Schluessel, type Sprache } from '../texte'
import { MAC, befehl, kuerzel } from './plattform'
import { angemeldet, aufrufPruefen, ruecksprung, type Verknuepfung } from '../core/konnektor'
import { ausId, dichteAus, inhaltId, istKompakt, seitenThemen, themaId, themen, type Dichte, type Gestaltung, type Thema, type ThemaId } from '../core/thema'
import { mitSchluessel } from '../core/seitenadresse'
import { WEB_VORLAGEN, webPartition } from '../core/web-vorlagen'
import { leisteOrdnen, werkzeugDort as werkzeugAnHeimat } from '../core/heimat-regeln'
import { arbeitenZuordnen, zeilenSchluessel } from '../core/werkzeug-regeln'
import { nachNeustart, type KernStand } from './adressen'
import { ArtefaktKopf, FensterSicht, NUR_ARTEFAKTE, ereignisHier, useAusklinken, type AnArtefakte, type AnHaupt, type Abgleich, type FeldHier } from './ausklinken'
import { ansichtMeldung, type AnsichtSchrift } from '../core/diktat-feld'
import type { AktualisierungLage } from '../core/aktualisierung'
import type { Bereich } from './einstellungen'

interface Reiter { key: string; art: 'artefakt' | 'web' | 'datei'; id?: string; titel: string; adresse: string; partition: string; /** Im Dateibrowser offene Datei, aus dem Titel der Seite (U-56). */ offen?: string }
/**
 * Wohin Gesprochenes geht: in ein Textfeld des Decks, in ein Feld einer Ansicht (R-94; `fremd`: im Artefaktfenster)
 * oder in eine Session.
 */
type Ziel = { feld: HTMLInputElement | HTMLTextAreaElement } | { ansicht: string; titel: string; fremd?: boolean } | { sid: string; titel: string } | null
/** Offenes Mikrofon beim Zuhören. */
interface Hoerer { strom?: MediaStream; ctx?: AudioContext }
/** Text eines Fehlers aus dem Kern ohne den Vorspann der Brücke. */
const fehlerText = (e: unknown): string => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
interface MenuePunkt { titel?: string; neben?: string; aktion?: () => void; trenner?: boolean; abschnitt?: string; gesperrt?: boolean; hilfe?: string }
interface Menue { x: number; y: number; punkte: MenuePunkt[] }
/** Lampe eines Dienstes in der Fußzeile: läuft wie bisher in Cyan, sonst die Formen der Verwaltung (R-80). */
const fussLampe = (d: Dienst): string => { const z = dienstZustand(d); return z === 'laeuft' ? 'an' : DIENST_LAMPE[z] }
// Schlüssel statt Text: übersetzt wird erst beim Rendern, sonst wirkt ein Sprachwechsel nicht.
const WERKZEUGE: [string, Schluessel, Schluessel][] = [
  ['zeigen', 'ui.werkzeug.zeigen', 'ui.werkzeug.zeigen.hilfe'],
  ['rahmen', 'ui.werkzeug.rahmen', 'ui.werkzeug.rahmen.hilfe'],
  ['pfeil', 'ui.werkzeug.pfeil', 'ui.werkzeug.pfeil.hilfe'],
  ['freihand', 'ui.werkzeug.freihand', 'ui.werkzeug.freihand.hilfe'],
  ['text', 'ui.werkzeug.text', 'ui.werkzeug.text.hilfe'],
]

const WERKZEUG_ICON: Record<string, string> = { zeigen: 'target', rahmen: 'frame', pfeil: 'arrow-diagonal', freihand: 'edit', text: 'text' }

// --- Ansichten (webview) leben außerhalb von Preact, damit Reiter beim Umschalten ihren Zustand behalten.
const ansichten = new Map<string, any>()
let ansichtEreignis: (key: string, name: string, daten?: any) => void = () => undefined
const wartendeSpruenge = new Map<string, string>()
/** Je Ansicht: hat dort ein beschreibbares Feld den Fokus, das der Mensch gesetzt hat? Meldet der Vorspann (R-94). */
const feldInAnsicht = new Map<string, boolean>()
/**
 * Schlüssel eines Artefaktreiters. Das Projekt gehört dazu: `projektblatt`, `dateien` oder `uebergabe` heißen in vielen
 * Projekten gleich, und ohne es blieb beim Projektwechsel die Ansicht des vorigen Projekts unter dem neuen Reiter stehen.
 */
const artKey = (pid: string, aid: string) => `a:${pid}:${aid}`
/** Pausen, nach denen eine nicht erreichbare Seite noch einmal geladen wird; die letzte gilt für alle weiteren Versuche. */
const NEU_LADEN_MS = [1000, 2000, 4000, 8000, 15000]
/** Statuscode des letzten Ladens je Ansicht: eine Seite eines getrennten Rechners kam als 503 und lädt nach dem Wiederverbinden neu. */
const ladeStatus = new Map<string, number>()
/**
 * Projekte und Sessions anderer Rechner tragen ihren Namen in der Kennung (`@<rechner>:<kennung>`, `core/fern/weiche.ts`).
 * Die Oberfläche benutzt sie wie lokale; nur wo es um Pfade, Seiten und Einstellungen geht, unterscheidet sie.
 */
const fernTeile = (id: string | null | undefined): { name: string; id: string } | null => {
  const m = /^@([a-z0-9][a-z0-9_-]{0,31}):(.+)$/s.exec(id ?? '')
  return m ? { name: m[1], id: m[2] } : null
}
/** Von der App gesetzt: Darf die Ansicht Ereignisse des Konnektors bekommen (angemeldet, richtige Herkunft)? */
let konnektorDarf: (key: string) => boolean = () => false

function springe(key: string, ref: string): void {
  const wv = ansichten.get(key)
  if (!wv) return
  if (konnektorDarf(key)) { try { wv.send('coop-konnektor-ereignis', { name: 'springe', daten: { ref } }) } catch { /* lädt noch */ } }
  const js = `window.coopSpringe && window.coopSpringe(${JSON.stringify(ref)})`
  try { wv.executeJavaScript(js).catch(() => undefined) } catch { wartendeSpruenge.set(key, ref) }
}

function Ansichten(p: { reiter: Reiter[]; aktiv: string | null; zieht: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  // Die Seiten stehen im Thema des Inhalts, im Tauchgang also dunkel; so auch der Grund, bevor eine Seite geladen ist.
  useEffect(() => T.inhaltAn(host.current), [])
  useEffect(() => {
    const el = host.current!
    for (const r of p.reiter) {
      if (ansichten.has(r.key)) continue
      const wv = document.createElement('webview') as any
      wv.setAttribute('partition', r.partition)
      wv.setAttribute('src', r.adresse)
      wv.setAttribute('allowpopups', '')
      wv.addEventListener('ipc-message', (e: any) => ansichtEreignis(r.key, e.channel, e.args?.[0]))
      wv.addEventListener('did-navigate', (e: any) => ansichtEreignis(r.key, 'adresse', e.url))
      wv.addEventListener('did-navigate-in-page', (e: any) => { if (e.isMainFrame) ansichtEreignis(r.key, 'adresse', e.url) })
      // Der Dienst hinter einem Artefakt startet oft erst nach dem Reiter (Projekt geöffnet, Rechner aufgewacht). Ohne neuen
      // Versuch bliebe die Ansicht leer, bis jemand neu lädt. Nur Artefakte und lokale Adressen; -3 ist ein abgebrochenes Laden.
      let versuch = 0
      wv.addEventListener('did-fail-load', (e: any) => {
        if (!e.isMainFrame || e.errorCode === -3 || (r.art !== 'artefakt' && r.partition === 'persist:web')) return
        const url = e.validatedURL
        setTimeout(() => {
          if (ansichten.get(r.key) !== wv) return
          try { if (wv.getURL() === url) wv.loadURL(url).catch(() => undefined) } catch { /* Ansicht weg */ }
        }, NEU_LADEN_MS[Math.min(versuch++, NEU_LADEN_MS.length - 1)])
      })
      wv.addEventListener('did-navigate', (e: any) => { if (e.httpResponseCode > 0) { versuch = 0; ladeStatus.set(r.key, e.httpResponseCode) } })
      wv.addEventListener('page-title-updated', (e: any) => ansichtEreignis(r.key, 'titel', e.title))
      wv.addEventListener('dom-ready', () => {
        ansichtEreignis(r.key, 'bereit')
        const ref = wartendeSpruenge.get(r.key)
        if (ref) { wartendeSpruenge.delete(r.key); setTimeout(() => springe(r.key, ref), 350) }
      })
      ansichten.set(r.key, wv)
      el.append(wv)
    }
    for (const [key, wv] of ansichten) {
      if (!p.reiter.some((r) => r.key === key)) { wv.remove(); ansichten.delete(key); ladeStatus.delete(key); feldInAnsicht.delete(key) }
      else wv.classList.toggle('vorn', key === p.aktiv)
    }
  }, [p.reiter, p.aktiv])
  // Geht der Bereich in ein eigenes Fenster (R-81), gehen die Ansichten hier mit; zurückgeholt entstehen sie neu.
  useEffect(() => () => { for (const wv of ansichten.values()) wv.remove(); ansichten.clear(); ladeStatus.clear(); feldInAnsicht.clear() }, [])
  return <div ref={host} class={`ansichten${p.zieht ? ' zieht' : ''}`} />
}

/**
 * Web-Sessions (R-100): die App steht links statt eines Terminals. Wie die Ansichten rechts leben sie außerhalb von
 * Preact und bleiben stehen, solange die Session offen ist, auch beim Wechsel des Reiters oder des Projekts: sonst lüde
 * die App neu, und ein laufender Chat wäre weg.
 */
const webAnsichten = new Map<string, any>()

function WebSitzungen(p: { liste: Sitzung[]; aktiv: string | null; zieht: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current!
    for (const s of p.liste) {
      if (webAnsichten.has(s.id) || !s.web) continue
      const wv = document.createElement('webview') as any
      wv.setAttribute('partition', webPartition(s.web.vorlage))
      wv.setAttribute('src', s.web.adresse)
      wv.setAttribute('allowpopups', '')
      webAnsichten.set(s.id, wv)
      el.append(wv)
    }
    for (const [sid, wv] of webAnsichten) {
      if (!p.liste.some((s) => s.id === sid)) { wv.remove(); webAnsichten.delete(sid) }
      else wv.classList.toggle('vorn', sid === p.aktiv)
    }
    if (p.aktiv) { try { webAnsichten.get(p.aktiv)?.focus() } catch { /* lädt noch */ } }
  }, [p.liste, p.aktiv])
  return <div ref={host} class={`web-sitzungen${p.zieht ? ' zieht' : ''}`} style={{ visibility: p.aktiv ? 'visible' : 'hidden' }} />
}

/** Dichte ans Fenster: `data-dichte="kompakt"` am Wurzelelement, sonst nichts. `auto` misst den Bildschirm des Fensters. */
function dichteAnlegen(d: string | undefined): void {
  const w = document.documentElement
  if (istKompakt(dichteAus(d), window.screen.width, window.screen.height)) w.dataset.dichte = 'kompakt'
  else delete w.dataset.dichte
}

/**
 * Thema ans Fenster (V6, R-54, R-85): am Wurzelelement die Kennung des Fensters, in `data-inhalt` die von Terminal und
 * Ansichten. Meist dieselbe; im Tauchgang ist das Fenster gelb (scuba-day) und der Inhalt dunkel (scuba).
 */
function themaAnlegen(g: Gestaltung, t: Thema): void {
  const w = document.documentElement
  w.dataset.theme = themaId(g, t)
  w.dataset.inhalt = inhaltId(g, t)
  for (const el of document.querySelectorAll<HTMLElement>('.terminal, .ansichten')) T.inhaltAn(el)
  T.setzeThema()
}

/**
 * Terminal einer Session. `fern`: Name des Rechners, auf dem sie läuft (R-62); dorthin geht nichts, was einen Pfad
 * hier voraussetzt (Ablage aus der Zwischenablage, Hineinziehen). `eingefroren`: dieser Rechner ist gerade getrennt.
 * `sichtbar`: ist sie es nicht, geht ihr Strom nicht mehr durch den Tunnel (`terminalZu`), bis sie wieder vorn ist.
 */
function TerminalFlaeche(p: { sid: string; projektId: string; fern?: string; eingefroren: boolean; sichtbar: boolean; melde: (text: string) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const zu = () => { if (!p.fern) return; void ruf('terminalZu', p.sid).catch(() => undefined); T.zuruecksetzen(p.sid) }
  useEffect(() => {
    const el = host.current!
    T.inhaltAn(el)
    const tm = T.terminal(p.sid)
    el.replaceChildren(tm.el)
    const passe = () => void T.anpassen(p.sid)
    const ro = new ResizeObserver(passe)
    ro.observe(el)
    passe()
    tm.term.focus()
    // Bild aus der Zwischenablage: ablegen und den Pfad eintippen (QL-04).
    const einfuegen = async (e: ClipboardEvent) => {
      if (![...(e.clipboardData?.items ?? [])].some((i) => i.type.startsWith('image/'))) return
      e.preventDefault()
      e.stopPropagation()
      if (p.fern) return p.melde(t('ui.fern.ablageNurDort', { name: p.fern }))
      const b = await fenster<{ typ: string; daten: Uint8Array } | null>('ablageBild')
      const pfad = b && await ruf<string | null>('ablageBildSpeichern', p.projektId, b.typ, b.daten)
      if (pfad) deck.eingabe(p.sid, pfad + ' ')
    }
    const fallen = async (e: DragEvent) => {
      e.preventDefault()
      // Ein Pfad von hier hilft einer Session dort nicht: dort gibt es die Datei nicht.
      if (p.fern) return p.melde(t('ui.fern.ablageNurDort', { name: p.fern }))
      for (const f of [...(e.dataTransfer?.files ?? [])]) {
        const quelle = deck.pfadVon(f)
        if (quelle) deck.eingabe(p.sid, (await ruf<string>('ablageDatei', p.projektId, quelle)) + ' ')
      }
    }
    const ueber = (e: DragEvent) => e.preventDefault()
    el.addEventListener('paste', einfuegen, true)
    el.addEventListener('drop', fallen)
    el.addEventListener('dragover', ueber)
    return () => { ro.disconnect(); el.removeEventListener('paste', einfuegen, true); el.removeEventListener('drop', fallen); el.removeEventListener('dragover', ueber); zu() }
  }, [p.sid])
  // Nach dem Anlegen des Terminals oben, sonst gäbe es noch nichts einzufrieren.
  useEffect(() => { T.einfrieren(p.sid, p.eingefroren) }, [p.sid, p.eingefroren])
  useEffect(() => { if (!p.sichtbar) zu() }, [p.sid, p.sichtbar])
  return <div ref={host} class="terminal" />
}

function led(s: Sitzung): string {
  return s.zustand === 'beendet' ? 'beendet' : s.achtung ?? s.zustand
}

function bezugKurz(m: Marke) {
  const b = m.bezug
  if (b.label) return <><b>{b.label}</b>{b.ref && b.ref !== b.label ? ` (${b.ref})` : ''}{b.datei ? t('ui.bezug.in', { datei: `${b.datei}${b.zeile ? `:${b.zeile}` : ''}` }) : ''}</>
  return <><span class="geschaetzt">{t('ui.bezug.geschaetzt')}</span>{b.inhalt ? t('ui.bezug.zitat', { inhalt: b.inhalt.slice(0, 90) }) : null}<span class="mono">{b.selektor}</span></>
}

interface Eintrag { titel: string; neben?: string; text?: string; aktion: () => void }
const ART_NAME: Record<Treffer['art'], Schluessel> = { projekt: 'ui.art.projekt', sitzung: 'ui.art.sitzung', artefakt: 'ui.art.artefakt', punkt: 'ui.art.punkt', rueckmeldung: 'ui.art.rueckmeldung', uebergabe: 'ui.art.uebergabe' }

/** Befehlspalette (UI-05): tippen, mit den Pfeilen wählen, Eingabe. Sucht über alle Projekte (QL-09). */
function Palette({ fest, hier, waehle, zu }: { fest: Eintrag[]; hier?: string; waehle: (tr: Treffer) => void; zu: () => void }) {
  const [frage, setFrage] = useState('')
  const [treffer, setTreffer] = useState<Treffer[]>([])
  const [wahl, setWahl] = useState(0)
  const liste = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let gilt = true
    if (!frage.trim()) { setTreffer([]); return }
    const timer = setTimeout(() => void ruf<Treffer[]>('suche', frage, hier).then((x) => { if (gilt) setTreffer(x) }).catch(() => undefined), 90)
    return () => { gilt = false; clearTimeout(timer) }
  }, [frage])
  const worte = frage.toLowerCase().split(/\s+/).filter(Boolean)
  const eintraege: Eintrag[] = [
    ...fest.filter((e) => worte.every((w) => `${e.titel} ${e.neben ?? ''}`.toLowerCase().includes(w))),
    ...treffer.map((tr) => ({ titel: tr.art === 'punkt' ? `${tr.kennung} ${tr.titel}` : tr.titel, neben: `${t(ART_NAME[tr.art])}${tr.projektId === hier ? '' : ` · ${tr.projekt}`}`, text: tr.art === 'projekt' || tr.art === 'artefakt' ? undefined : tr.text, aktion: () => waehle(tr) })),
  ]
  const i = Math.min(wahl, Math.max(0, eintraege.length - 1))
  useEffect(() => { liste.current?.children[i]?.scrollIntoView({ block: 'nearest' }) }, [i, eintraege.length])
  return (
    <div class="schleier" onMouseDown={(e) => { if (e.target === e.currentTarget) zu() }}>
      <div class="palette">
        <input class="feld" autofocus spellcheck={false} placeholder={t('ui.palette.feld')} value={frage}
          ref={(n) => n?.focus()}
          onInput={(e) => { setFrage((e.target as HTMLInputElement).value); setWahl(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setWahl(Math.min(i + 1, eintraege.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setWahl(Math.max(i - 1, 0)) }
            if (e.key === 'Enter' && eintraege[i]) { e.preventDefault(); zu(); eintraege[i].aktion() }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zu() }
          }} />
        <div class="liste" ref={liste}>
          {eintraege.map((e, n) => (
            <button class={`punkt${n === i ? ' gewaehlt' : ''}`} onMouseEnter={() => setWahl(n)} onClick={() => { zu(); e.aktion() }}>
              <span class="haupt"><span class="titel">{e.titel}</span>{e.text ? <span class="text">{e.text}</span> : null}</span>
              {e.neben ? <span class="neben">{e.neben}</span> : null}
            </button>
          ))}
          {!eintraege.length && <div class="leer">{frage.trim() ? t('ui.palette.nichts') : t('ui.palette.tippe')}</div>}
        </div>
        <footer><span>{t('ui.palette.waehlen')}</span><span>{t('ui.palette.oeffnen')}</span><span>{t('ui.palette.zu')}</span></footer>
      </div>
    </div>
  )
}

/**
 * Reiterleiste mit Überlauf (R-43): passen die Reiter nicht in die Breite, schieben Pfeile die Spur, und eine
 * Auswahlliste nennt alle. Der aktive Reiter rückt ins Bild; das + steht neben der Spur und überdeckt nichts.
 */
function Leiste(p: { aktiv: string | null; liste: () => MenuePunkt[]; listeTitel: string; menue: (e: MouseEvent, punkte: MenuePunkt[]) => void; plus: ComponentChildren; children: ComponentChildren }) {
  const spur = useRef<HTMLDivElement>(null)
  const [rand, setRand] = useState({ links: false, rechts: false })
  const messen = () => {
    const s = spur.current
    if (!s) return
    const neu = { links: s.scrollLeft > 2, rechts: s.scrollLeft + s.clientWidth < s.scrollWidth - 2 }
    setRand((r) => (r.links === neu.links && r.rechts === neu.rechts ? r : neu))
  }
  /** Den aktiven Reiter ganz ins Bild rücken, ohne die Seite zu bewegen. */
  const zeigeAktiv = () => {
    const s = spur.current
    const a = s?.querySelector<HTMLElement>('.reiter.aktiv')
    if (!s || !a) return
    if (a.offsetLeft < s.scrollLeft) s.scrollLeft = a.offsetLeft
    else if (a.offsetLeft + a.offsetWidth > s.scrollLeft + s.clientWidth) s.scrollLeft = a.offsetLeft + a.offsetWidth - s.clientWidth
  }
  useEffect(() => {
    const s = spur.current
    if (!s) return
    const ro = new ResizeObserver(() => { zeigeAktiv(); messen() })
    ro.observe(s)
    const mo = new MutationObserver(messen)
    mo.observe(s, { childList: true, subtree: true, characterData: true })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [])
  // Auch wenn Pfeile erscheinen: sie nehmen der Spur Platz, der aktive Reiter bleibt trotzdem ganz sichtbar.
  const ueber = rand.links || rand.rechts
  useEffect(() => { zeigeAktiv(); messen() }, [p.aktiv, ueber])
  const schieben = (richtung: number) => {
    const s = spur.current
    if (s) s.scrollBy({ left: richtung * Math.max(120, s.clientWidth * 0.7), behavior: 'smooth' })
  }
  return (
    <div class={`reiterleiste${ueber ? ' ueber' : ''}`}>
      {ueber && <button class="knopf icon pfeil" disabled={!rand.links} title={t('ui.leiste.links')} aria-label={t('ui.leiste.links')} onClick={() => schieben(-1)}><span class="gedreht"><I n="chevron-right" /></span></button>}
      <div class="reiter-spur" ref={spur} role="tablist" onScroll={messen}
        onWheel={(e) => { if (spur.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { spur.current.scrollLeft += e.deltaY; e.preventDefault() } }}>
        {p.children}
      </div>
      {ueber && <button class="knopf icon pfeil" disabled={!rand.rechts} title={t('ui.leiste.rechts')} aria-label={t('ui.leiste.rechts')} onClick={() => schieben(1)}><I n="chevron-right" /></button>}
      {ueber && <button class="knopf icon liste" title={p.listeTitel} aria-label={p.listeTitel} onClick={(e) => p.menue(e, [{ abschnitt: p.listeTitel }, ...p.liste()])}><I n="chevron-down" /></button>}
      {p.plus}
    </div>
  )
}

/**
 * Beschriftungen einer Leiste. Sie zeigt nur Symbole, bis der Mensch die Worte aufklappt (`an`).
 * Reicht die Breite dafür nicht, bleiben es Symbole, und die Worte kommen wieder, sobald der Platz reicht.
 */
function useWorte(an: boolean): [{ current: HTMLDivElement | null }, boolean] {
  const el = useRef<HTMLDivElement>(null)
  const bedarf = useRef(0)
  const [eng, setEng] = useState(false)
  useLayoutEffect(() => {
    const l = el.current
    if (!l) return
    const pruefe = () => {
      if (!an) { if (eng) setEng(false); return }
      if (!eng) { if (l.scrollWidth > l.clientWidth + 1) { bedarf.current = l.scrollWidth; setEng(true) } }
      else if (l.clientWidth >= bedarf.current) setEng(false)
    }
    pruefe()
    const ro = new ResizeObserver(pruefe)
    ro.observe(l)
    return () => ro.disconnect()
  })
  return [el, an && !eng]
}

/** Schalter links neben den Symbolen einer Leiste: klappt ihre Beschriftungen auf und zu. */
function Klappe({ an, um }: { an: boolean; um: () => void }) {
  const name = t(an ? 'ui.kopf.worteAus' : 'ui.kopf.worteAn')
  return <button class="knopf klappe" title={name} aria-label={name} aria-expanded={an} onClick={um}><span class={an ? '' : 'gedreht'}><I n="chevron-right" /></span></button>
}

/**
 * Vorlesen im Fenster: der Hauptprozess schickt die fertige Stimme als WAV. So kennt die Echounterdrückung des
 * Mikrofons die eigene Stimme und zieht sie ab, und ein normal gesprochenes „Stopp“ kommt durch.
 */
let stimme: { nr: number; quelle: AudioBufferSourceNode | null } | null = null
let stimmKlang: AudioContext | null = null
async function vorlesen(o: { nr: number; ton?: Uint8Array; aus?: boolean }): Promise<void> {
  const anhalten = () => {
    const q = stimme?.quelle
    stimme = null
    if (q) { q.onended = null; try { q.stop() } catch { /* lief nicht */ } }
  }
  if (o.aus) { if (stimme?.nr === o.nr) anhalten(); return }
  anhalten()
  const s: { nr: number; quelle: AudioBufferSourceNode | null } = { nr: o.nr, quelle: null }
  stimme = s
  const fertig = () => { if (stimme === s) stimme = null; void ruf('vorgelesen', o.nr) }
  try {
    stimmKlang ??= new AudioContext()
    if (stimmKlang.state === 'suspended') await stimmKlang.resume()
    const puffer = await stimmKlang.decodeAudioData(o.ton!.slice().buffer as ArrayBuffer)
    if (stimme !== s) return
    const q = stimmKlang.createBufferSource()
    q.buffer = puffer
    q.connect(stimmKlang.destination)
    q.onended = fertig
    s.quelle = q
    q.start()
  } catch { fertig() }
}

function App() {
  const [z, setZ] = useState<Zustand | null>(null)
  const [raum, setRaum] = useState<Raum | null>(null)
  const [aktivS, setAktivS] = useState<string | null>(null)
  const [versteckt, setVersteckt] = useState<string[]>([])
  const [webOffen, setWebOffen] = useState<Sitzung[]>([])
  const [reiter, setReiter] = useState<Reiter[]>([])
  const [aktivR, setAktivR] = useState<string | null>(null)
  const [adresse, setAdresse] = useState('')
  const [sichtWahl, setSicht] = useState<Sicht>('beide')
  const [teilung, setTeilung] = useState(0.46)
  const [zieht, setZieht] = useState(false)
  const [leisteZu, setLeisteZu] = useState(false)
  const [kopfBeschriftet, setKopfBeschriftet] = useState(false)
  const [leisteBeschriftet, setLeisteBeschriftet] = useState(false)
  const [kopfEl, kopfWorte] = useWorte(kopfBeschriftet)
  const [leisteEl, leisteWorte] = useWorte(leisteBeschriftet)
  const [suche, setSuche] = useState('')
  const [laufend, setLaufend] = useState<Record<string, number>>({})
  /** Andere Rechner (R-62): ihre Projekte (die letzte bekannte Liste bleibt, wenn einer getrennt ist), laufende Sessions, Lage. */
  const [fern, setFern] = useState<{ projekte: Projekt[]; laufend: Record<string, number>; rechner: FernLage[] }>({ projekte: [], laufend: {}, rechner: [] })
  /** CLIs, die auf einem anderen Rechner da sind; sie gelten für Sessions in seinen Projekten. */
  const [fernClis, setFernClis] = useState<Record<string, Cli[]>>({})
  /** Hinweis zum Anklicken, wenn ein anderer Rechner etwas zeigen will, dessen Projekt hier nicht offen ist. */
  const [angebot, setAngebot] = useState<{ text: string; los: () => void } | null>(null)
  /** Neue Fassung gebaut und bereit (R-99): Hinweis mit „Jetzt tauschen“, bis getauscht oder für diesen Stand „Später“ gesagt. */
  const [aktBereit, setAktBereit] = useState<{ commit: string; version?: string } | null>(null)
  const aktSpaeter = useRef('')
  const fernSeiten = useRef<FernSeiten[]>([])
  const [alleOffen, setAlleOffen] = useState(true)
  const [ausgeblendetOffen, setAusgeblendetOffen] = useState(false)
  const [eingangRoh, setEingang] = useState<Posten[]>([])
  const [eingangOffen, setEingangOffen] = useState(false)
  /**
   * Posten ohne eigenen Zustand zum Abhaken (Warteschlange, Dienst zur Freigabe, Anfrage ans Handy, Frage zur Heimat)
   * blendet „Gesehen“ hier im Fenster aus (R-79). Verschwindet ein Posten von selbst, fällt er aus der Liste: kommt er
   * später wieder, steht er wieder da.
   */
  // Werkzeuge in der Leiste (R-74): zugeklappt, bis man sie aufklappt; gemerkt je Werkzeug in diesem Fenster.
  const [werkzeugOffen, setWerkzeugOffen] = useState<Record<string, boolean>>(() => { try { const x = JSON.parse(localStorage.getItem('coop.werkzeugOffen') ?? '{}'); return x && typeof x === 'object' && !Array.isArray(x) ? x : {} } catch { return {} } })
  const werkzeugKlappen = (schluessel: string) => setWerkzeugOffen((alt) => {
    const neu = { ...alt, [schluessel]: !alt[schluessel] }
    if (!neu[schluessel]) delete neu[schluessel]
    try { localStorage.setItem('coop.werkzeugOffen', JSON.stringify(neu)) } catch { /* Speicher voll oder gesperrt */ }
    return neu
  })
  const [gesehen, setGesehen] = useState<string[]>(() => { try { const x = JSON.parse(localStorage.getItem('coop.eingangGesehen') ?? '[]'); return Array.isArray(x) ? x.filter((y) => typeof y === 'string') : [] } catch { return [] } })
  const eingangGelesen = useRef(false)
  const postenSchluessel = (p: Posten) => `${p.rechner ?? ''}|${p.art}|${p.projektId}|${p.kennung}`
  const eingang = eingangRoh.filter((p) => !gesehen.includes(postenSchluessel(p)))
  const ausblenden = (p: Posten) => setGesehen((g) => [...g, postenSchluessel(p)])
  useEffect(() => {
    // Nur aufräumen, wenn der Eingang gelesen ist: ein leerer Anfangszustand verwürfe sonst alles Ausgeblendete.
    if (!eingangGelesen.current) return
    const da = new Set(eingangRoh.map(postenSchluessel))
    const bleibt = gesehen.filter((k) => da.has(k))
    if (bleibt.length !== gesehen.length) setGesehen(bleibt)
    try { localStorage.setItem('coop.eingangGesehen', JSON.stringify(bleibt)) } catch { /* Speicher voll oder gesperrt */ }
  }, [eingangRoh, gesehen])
  // Ist nach einem Klick nichts mehr da, schließt sich der Eingang von selbst (R-79); leer geöffnet bleibt er offen.
  const eingangVorher = useRef(0)
  useEffect(() => {
    if (eingangOffen && eingangVorher.current > 0 && eingang.length === 0) setEingangOffen(false)
    eingangVorher.current = eingangOffen ? eingang.length : 0
  }, [eingang.length, eingangOffen])
  const [dialog, setDialog] = useState<DialogArt | null>(null)
  const [menue, setMenue] = useState<Menue | null>(null)
  const [palette, setPalette] = useState(false)
  const [diktat, setDiktat] = useState<'aus' | 'nimmt' | 'erkennt'>('aus')
  const aufnahme = useRef<{ rec: MediaRecorder; strom: MediaStream; feld: Ziel } | null>(null)
  const aktion = useRef<(a: string | null, name?: string, o?: { ziel?: Ziel; frei?: boolean }) => void>(() => undefined)
  const [zuhoeren, setZuhoeren] = useState<'aus' | 'laedt' | 'hoert' | 'spricht' | 'erkennt'>('aus')
  const hoerer = useRef<Hoerer | null>(null)
  /** Ziel je Satz, festgehalten bei seinem Beginn: ein Reiterwechsel danach lenkt ihn nicht um. */
  const satzZiele = useRef(new Map<number, Ziel>())
  const gehoert = useRef<(m: HoerMeldung) => void>(() => undefined)
  const sitzungsZiel = useRef<() => Ziel>(() => null)
  /**
   * Hauptfenster bei gelöstem Bereich: das Feld im Artefaktfenster, wenn jenes zuletzt vorn war (R-94). Wird das
   * Hauptfenster selbst vorn, gilt wieder, was hier den Fokus hat.
   */
  const fremdFeld = useRef<FeldHier | null>(null)
  /** Je Ansicht der zuletzt geschickte Text, damit er nicht verloren ist, wenn das Feld ihn nicht mehr nimmt. */
  const diktatUnterwegs = useRef(new Map<string, string>())
  /** Für Sprache angeheftete Session: sie bleibt das Ziel, auch wenn ein anderer Reiter oder ein anderes Projekt vorn ist. */
  const [haft, setHaft] = useState<Sitzung | null>(null)
  const [werkzeug, setWerkzeug] = useState<string | null>(null)
  const [marken, setMarken] = useState<Record<string, Marke[]>>({})
  const [notizen, setNotizen] = useState<Record<string, string>>({})
  const [rueckOffen, setRueckOffen] = useState(false)
  const [ziel, setZiel] = useState<string>('aktiv')
  const [vorschau, setVorschau] = useState<string | null>(null)
  const [hinweise, setHinweise] = useState<Hinweis[]>([])
  const [meldung, setMeldung] = useState<string | null>(null)
  const letztesThema = useRef<string | null>(null)
  const rueckVorBild = useRef<boolean | null>(null)
  const [thema, setThema] = useState<Thema>('dunkel')
  const [gestaltung, setGestaltung] = useState<Gestaltung>('neoncipher')
  const [dichte, setDichte] = useState<Dichte>('normal')
  const letzteDichte = useRef<string | null>(null)
  const [freiText, setFreiText] = useState<Record<string, string>>({})
  // Konnektor: Verknüpfungen je Session (im Layout gemerkt), letzter Bezug und mitgegebenes Bild je Ansicht.
  const [verkn, setVerkn] = useState<Record<string, Verknuepfung>>({})
  const bezuege = useRef(new Map<string, { ref: string; label?: string }>())
  // Bild, das eine Seite mitgegeben hat: es wird in der Rückmeldung gezeigt und lässt sich weglassen, bevor es mitgeht.
  const [seitenBilder, setSeitenBilder] = useState<Record<string, string>>({})
  const bildWeg = (key: string) => setSeitenBilder((b) => { if (!(key in b)) return b; const n = { ...b }; delete n[key]; return n })
  const vorigeS = useRef<string | null>(null)
  const vorigesR = useRef<string | null>(null)
  const stand = useRef({ raum, aktivS, reiter, aktivR, z, werkzeug, rueckOffen, thema, gestaltung, verkn, fern })
  stand.current = { raum, aktivS, reiter, aktivR, z, werkzeug, rueckOffen, thema, gestaltung, verkn, fern }
  const zaehler = useRef(0)
  const [benenne, setBenenne] = useState<string | null>(null)
  const offenesFeld = useRef<string | null>(null)
  // Enter, Escape und Verlassen des Feldes enden hier; nur das erste zählt.
  const benannt = (s: Sitzung, name: string | null) => {
    if (offenesFeld.current !== s.id) return
    offenesFeld.current = null
    setBenenne(null)
    if (name !== null && name.trim() !== s.titel) void ruf('sitzungBenennen', s.id, name.trim())
  }
  /** Projekt, das gerade in der Leiste umbenannt wird (R-82), wie ein Reiter per Doppelklick. */
  const [benenneP, setBenenneP] = useState<string | null>(null)
  const offenesProjektFeld = useRef<string | null>(null)

  const meldeUhr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Ruhige Meldung: ein Zustand, kein Fehler (etwa „getrennt“ eines anderen Rechners). */
  const [meldungRuhig, setMeldungRuhig] = useState(false)
  const meldeRuhig = (text: string) => { melde(text); setMeldungRuhig(true) }
  /**
   * Älteren Kern auf einem anderen Rechner beenden und neu verbinden (R-73), wie in den Einstellungen unter Rechner.
   * Einen Kern, den dieses Deck nicht gestartet hat, erst nach Rückfrage.
   */
  const kernNeuDort = async (r: FernLage) => {
    if (r.neustart === 'fremd' && !confirm(t('einst.rechner.kernNeuFremd', { name: r.name, pid: r.gefunden?.pid ?? '?' }))) return
    meldeRuhig(t('ui.fern.kernNeuLaeuft', { name: r.name }))
    try {
      const l = await ruf<{ zustand: string; meldung?: string }>('rechnerVerbinden', r.name, { kernNeu: true, auchFremd: r.neustart === 'fremd' })
      if (l.zustand === 'verbunden') meldeRuhig(t('ui.fern.kernNeuFertig', { name: r.name }))
      else melde(l.meldung ?? t(`fern.zustand.${l.zustand}` as Schluessel))
    } catch (e) { melde((e as Error)?.message ?? String(e)) }
  }
  const melde = (text: string) => { setMeldungRuhig(false); setMeldung(text); clearTimeout(meldeUhr.current); meldeUhr.current = setTimeout(() => setMeldung((m) => (m === text ? null : m)), 6000) }
  /** Lage der Aktualisierung (R-99): der Hinweis „Neue Fassung bereit“ steht, solange eine bereitliegt und kein Tausch läuft. */
  const aktLage = (l: AktualisierungLage | null | undefined) => {
    const b = l?.bereit
    setAktBereit(b && l.arbeit !== 'tauscht' && b.commit !== aktSpaeter.current ? { commit: b.commit, version: b.version } : null)
  }
  // Wann das Fenster zuletzt bedient wurde (R-99): Die Automatik tauscht erst nach zehn Minuten Ruhe. Höchstens alle 30 s.
  useEffect(() => {
    let zuletzt = 0
    const bedient = () => { const j = Date.now(); if (j - zuletzt < 30000) return; zuletzt = j; void ruf('bedient').catch(() => undefined) }
    addEventListener('keydown', bedient, true)
    addEventListener('pointerdown', bedient, true)
    addEventListener('wheel', bedient, { capture: true, passive: true })
    return () => { removeEventListener('keydown', bedient, true); removeEventListener('pointerdown', bedient, true); removeEventListener('wheel', bedient, true) }
  }, [])
  const versuche = async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
    try { return await fn() } catch (e) { melde(fehlerText(e)); return undefined }
  }

  // --- Reiter rechts -----------------------------------------------------

  /** Herkunft der Seiten eines anderen Rechners hier (`<name>.fern.localhost:<Port>`), wenn die Adresse dorthin gehört. */
  const fernSeiteVon = (adr: string): FernSeiten | null => {
    let o: string
    try { o = new URL(adr).origin } catch { return null }
    return fernSeiten.current.find((f) => { try { return new URL(f.basis).origin === o } catch { return false } }) ?? null
  }
  const mitToken = (adr: string) => {
    const zz = stand.current.z
    if (!zz) return adr
    // Den Schlüssel bekommt nur das Deck selbst (`src/core/seitenadresse.ts`). Die Seiten eines anderen Rechners bekommen
    // ihren eigenen Schlüssel, nie den des Decks (R-62).
    const fs = fernSeiteVon(adr)
    return fs ? mitSchluessel(adr, fs.basis, fs.token) : mitSchluessel(adr, zz.basis, zz.token)
  }
  const lokal = (adr: string) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(adr) || adr === 'about:blank'
  /**
   * Partition einer Ansicht: eigene Seiten ohne Netz, das Web, oder für die Seiten eines anderen Rechners dessen eigene
   * Partition, die nur seine Herkunft zulässt (`src/shell/cookie-grenze.ts`, R-62).
   */
  const partitionVon = (adr: string) => { const fs = fernSeiteVon(adr); return fs ? `persist:fern-${fs.name}` : lokal(adr) ? 'persist:coop' : 'persist:web' }
  /** Wo die Seiten des Projekts herkommen: das Deck hier oder, für ein Projekt eines anderen Rechners, dessen Seiten hier. */
  const basisFuer = (pid: string): string | null => {
    const f = fernTeile(pid)
    if (!f) return stand.current.z?.basis ?? null
    return fernSeiten.current.find((x) => x.name === f.name)?.basis ?? null
  }
  /** Seite des Verlaufs eines Projekts; ein Projekt dort hat dort seine eigene Kennung. */
  const oeffneVerlauf = (pid: string, aid?: string, titel?: string) => {
    const basis = basisFuer(pid)
    const f = fernTeile(pid)
    if (!basis) return meldeRuhig(t('ui.fern.seitenFehlen', { name: f?.name ?? '' }))
    oeffneAdresse(`${basis}/p/${f ? f.id : pid}/verlauf/${aid ?? ''}`, titel ?? t('ui.verlauf'))
  }

  const oeffneArtefakt = (a: Artefakt, ref?: string) => {
    const pid = stand.current.raum?.projekt.id
    if (!pid) return
    // Eine Adresse, die dort auf den Rechner selbst zeigt (Dienst auf 127.0.0.1), kommt von dort nicht mit (`core/fern/weiche.ts`).
    if (!a.adresse) return meldeRuhig(t('ui.fern.artefaktNurDort', { titel: a.titel, name: stand.current.raum?.rechner ?? '' }))
    if (aus.umleiten({ art: 'oeffne', pid, artefakt: a, ref })) return
    const key = artKey(pid, a.id)
    if (ref) wartendeSpruenge.set(key, ref)
    setReiter((rs) => rs.some((r) => r.key === key) ? rs : [...rs, { key, art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: partitionVon(a.adresse) }])
    setAktivR(key)
    if (ref && ansichten.has(key)) { wartendeSpruenge.delete(key); setTimeout(() => springe(key, ref), 100) }
    setSicht((s) => (s === 'links' ? 'beide' : s))
  }
  const oeffneAdresse = (adr: string, titel?: string) => {
    if (aus.umleiten({ art: 'oeffne', pid: stand.current.raum?.projekt.id ?? '', adresse: adr, titel })) return
    const eigen = (!!stand.current.z && adr.startsWith(stand.current.z.basis)) || !!fernSeiteVon(adr)
    const key = `${eigen ? 'd' : 'w'}:${++zaehler.current}:${Date.now()}`
    setReiter((rs) => [...rs, { key, art: eigen ? 'datei' : 'web', titel: titel ?? (adr === 'about:blank' ? t('ui.reiter.neu') : adr.replace(/^https?:\/\//, '').slice(0, 28)), adresse: mitToken(adr), partition: partitionVon(adr) }])
    setAktivR(key)
    setSicht((s) => (s === 'links' ? 'beide' : s))
  }
  /** Die Anleitung: als Reiter neben der Session; ohne offenes Projekt in einem eigenen Fenster. */
  const oeffneHilfe = () => {
    const { z: zz, raum: r, reiter: rs } = stand.current
    if (!zz) return
    if (!r) return void fenster('hilfeFenster')
    if (aus.umleiten({ art: 'hilfe', pid: r.projekt.id })) return
    const da = rs.find((x) => x.adresse.startsWith(`${zz.basis}/hilfe`))
    if (!da) return oeffneAdresse(`${zz.basis}/hilfe/`, t('ui.hilfe'))
    setAktivR(da.key)
    setSicht((x) => (x === 'links' ? 'beide' : x))
  }
  /** Ziel aus Terminal oder Adresszeile: Adresse, Artefakt oder Datei im Projekt. */
  const oeffneZiel = async (text: string) => {
    const zt = text.trim()
    const r = stand.current.raum
    if (!zt || !r) return
    if (/^https?:\/\//i.test(zt) || zt === 'about:blank') return oeffneAdresse(zt)
    const a = r.artefakte.find((x) => x.id === zt)
    if (a) return oeffneArtefakt(a)
    const ziel = await ruf<{ adresse?: string; ref?: string } | null>('pfadZiel', r.projekt.id, zt)
    if (ziel?.adresse) return oeffneAdresse(ziel.adresse, zt.split('/').pop())
    const db = r.artefakte.find((x) => x.typ === 'dateien')
    if (ziel && db) return oeffneArtefakt(db, ziel.ref || undefined)
    if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(zt) || /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(zt)) return oeffneAdresse((/^(localhost|127\.)/.test(zt) ? 'http://' : 'https://') + zt)
    melde(t('ui.reiter.zielUnbekannt', { ziel: zt }))
  }
  const schliesseReiter = (key: string) => {
    if (aus.umleiten({ art: 'schliesse', pid: stand.current.raum?.projekt.id ?? '', key })) return
    setReiter((rs) => {
      const i = rs.findIndex((r) => r.key === key)
      const neu = rs.filter((r) => r.key !== key)
      if (stand.current.aktivR === key) setAktivR(neu[Math.max(0, i - 1)]?.key ?? null)
      return neu
    })
    setMarken((m) => { const n = { ...m }; delete n[key]; return n })
    bezuege.current.delete(key)
    bildWeg(key)
  }

  // --- Projekt -----------------------------------------------------------

  // Jede Änderung an einer Session meldet der Kern auch als „eingang“: dabei kommt die Zahl der laufenden Sessions mit.
  const ladeEingang = () => { void ruf<Posten[]>('eingang').then((e) => { eingangGelesen.current = true; setEingang(e) }); void ruf<Record<string, number>>('laufend').then(setLaufend); ladeFern() }
  /**
   * Projekte und Lage der anderen Rechner (R-62). Ohne eingetragenen Rechner ist die Liste leer und die Leiste wie immer.
   * Die Projekte hier kommen weiter aus `zustand`; von `projekteAlle` gilt nur, was einen Rechner trägt.
   */
  const ladeFern = () => {
    void ruf<{ projekte: Projekt[]; laufend: Record<string, number>; rechner: FernLage[] }>('projekteAlle').then((a) => {
      setFern({ projekte: a.projekte.filter((p) => p.rechner), laufend: Object.fromEntries(Object.entries(a.laufend).filter(([k]) => fernTeile(k))), rechner: a.rechner })
    }).catch(() => undefined)
    void ruf<FernSeiten[]>('fernSeiten').then((f) => { fernSeiten.current = f }).catch(() => undefined)
  }
  /**
   * Die Verbindung zum Kern stand wieder. War es ein neuer Kern, hat er einen anderen Port und ein anderes Token: Zugang
   * und Seiten der anderen Rechner neu holen, dann jede Ansicht, die noch auf den alten zeigt, mit derselben Seite beim
   * neuen laden. Sonst bliebe sie leer (alter Port) oder zeigte nach dem nächsten Öffnen „Kein Zugriff“ (neuer Port mit
   * dem alten Cookie, ohne `?t=`, weil `mitToken` die Herkunft am alten Zugang misst).
   */
  const umzugStand = useRef<KernStand | null>(null)
  const ansichtenUmziehen = async () => {
    const vorher = stand.current.z
    const fernVorher = fernSeiten.current
    let zz: Zustand
    try { zz = await ruf<Zustand>('zustand') } catch { return }
    const fern = await ruf<FernSeiten[]>('fernSeiten').catch(() => fernVorher)
    stand.current.z = zz
    setZ(zz)
    fernSeiten.current = fern
    if (!vorher) return
    const alt = umzugStand.current ?? { basis: vorher.basis, token: vorher.token, fern: fernVorher }
    const neu = { basis: zz.basis, token: zz.token, fern }
    // Ein anderer Rechner ist nach dem Neustart erst verbunden, wenn sein Tunnel wieder steht (Ereignis `fernrechner`):
    // seine alten Seiten bleiben gemerkt, damit sie dann umziehen.
    umzugStand.current = { ...neu, fern: [...fern, ...alt.fern.filter((f) => !fern.some((x) => x.name === f.name))] }
    const jetzt = new Map<string, string>()
    for (const [key, wv] of ansichten) { try { jetzt.set(key, wv.getURL()) } catch { /* lädt noch */ } }
    // Projektinhalt unter /u/ trägt eine Lesekennung, die aus dem Token folgt: sie holt der Kern.
    const lese = new Map<string, string>()
    const pids = new Set<string>()
    for (const adr of [...stand.current.reiter.map((r) => r.adresse), ...jetzt.values()]) {
      try {
        const u = new URL(adr)
        const m = u.origin === new URL(vorher.basis).origin ? /^\/u\/[^/]+\/p\/([^/]+)\//.exec(u.pathname) : null
        if (m) pids.add(decodeURIComponent(m[1]))
      } catch { /* keine Adresse */ }
    }
    await Promise.all([...pids].map((pid) => ruf<string>('lesebasis', pid).then((b) => { lese.set(pid, b) }).catch(() => undefined)))
    const umziehen = (adr: string) => { const n = nachNeustart(adr, alt, neu, (pid) => lese.get(pid)); return n ? mitToken(n) : null }
    setReiter((rs) => rs.map((r) => { const n = umziehen(r.adresse); return n ? { ...r, adresse: n } : r }))
    for (const [key, adr] of jetzt) {
      const n = umziehen(adr)
      if (n) { try { ansichten.get(key)?.loadURL(n).catch(() => undefined) } catch { /* Ansicht weg */ } }
    }
  }
  const auffrischen = async () => {
    const r = stand.current.raum
    if (!r) return
    const neu = await versuche(() => ruf<Raum>('projektOeffnen', r.projekt.id))
    if (!neu || stand.current.raum?.projekt.id !== neu.projekt.id) return
    setRaum(neu)
    setHinweise(neu.hinweise)
    setReiter((rs) => rs.map((x) => { const a = x.art === 'artefakt' ? neu.artefakte.find((y) => y.id === x.id) : null; return a ? { ...x, titel: a.titel } : x }))
  }

  /** Zählt jede Wahl eines Projekts: kommt die Antwort auf eine frühere später an, gilt sie nicht mehr. */
  const wahl = useRef(0)
  /** Liefert, ob das Projekt danach offen ist; wer anschließend darin etwas öffnet, muss das prüfen. */
  const waehleProjekt = async (pid: string, still = false): Promise<boolean> => {
    const nr = ++wahl.current
    // Das offene Projekt noch einmal zu wählen ändert nichts. Früher warf das seine Terminals weg, und sie blieben leer.
    if (stand.current.raum?.projekt.id === pid) return true
    const f = fernTeile(pid)
    // Ein Projekt eines anderen Rechners: seine Seiten kommen über den Kern hier, mit eigenem Schlüssel; seine CLIs sind die dort.
    if (f) {
      try { fernSeiten.current = await ruf<FernSeiten[]>('fernSeiten') } catch { /* gleich scheitert auch das Öffnen */ }
      void ruf<Cli[]>('rechnerRuf', f.name, 'clis').then((c) => setFernClis((x) => ({ ...x, [f.name]: c }))).catch(() => undefined)
    }
    const r = still ? await ruf<Raum>('projektOeffnen', pid).catch(() => undefined) : await versuche(() => ruf<Raum>('projektOeffnen', pid))
    if (!r || nr !== wahl.current) return false
    // Dialoge gehören zum Projekt, in dem sie aufgingen: etwa ein vorgefüllter Auftrag einer Seite gilt nur dort (V10).
    setDialog((d) => (d && d.art !== 'einstellungen' && d.art !== 'projekt-neu' ? null : d))
    setAngebot((a) => (a && f ? a : null))
    for (const s of stand.current.raum?.sitzungen ?? []) T.vergessen(s.id)
    setWerkzeug(null); setMarken({}); setNotizen({}); setRueckOffen(false); setVorschau(null); setVersteckt([])
    bezuege.current.clear(); setSeitenBilder({}); vorigeS.current = null
    setVerkn(r.layout?.verknuepfungen ?? {})
    setRaum(r)
    // Sofort, nicht erst beim nächsten Zeichnen: was gleich danach ein Artefakt öffnet, braucht das neue Projekt.
    stand.current.raum = r
    T.setzeProjektPfad(r.projekt.pfad)
    setHinweise(r.hinweise)
    const l: Layout | null = r.layout
    const rs: Reiter[] = []
    let vorn: string | undefined
    for (const [i, e] of (l?.reiter ?? []).entries()) {
      const n = rs.length
      const a = e.art === 'artefakt' ? r.artefakte.find((x) => x.id === e.id && x.adresse) : null
      if (a) rs.push({ key: artKey(pid, a.id), art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: partitionVon(a.adresse) })
      else if (e.art === 'web' && e.adresse) rs.push({ key: `w:${++zaehler.current}:${Date.now()}`, art: 'web', titel: e.titel ?? e.adresse, adresse: e.adresse, partition: partitionVon(e.adresse) })
      if (i === l?.aktivNr && rs.length > n) vorn = rs[n].key
    }
    // Erstes Öffnen: die Artefakte des Projekts liegen auf dem Tisch (BR-04).
    if (!rs.length) for (const a of r.artefakte.filter((x) => x.adresse).slice(0, 5)) rs.push({ key: artKey(pid, a.id), art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: partitionVon(a.adresse) })
    setReiter(rs)
    // `aktiv` ohne Nummer stammt aus einem älteren Stand (`a:<id>`).
    setAktivR(vorn ?? rs.find((x) => x.art === 'artefakt' && `a:${x.id}` === l?.aktiv)?.key ?? rs[0]?.key ?? null)
    if (l?.teilung) setTeilung(l.teilung)
    setSicht(l?.sicht ?? 'beide')
    // Das Artefaktfenster (R-81) übernimmt die Session im Fokus vom Hauptfenster und startet weder Sessions noch Dienste.
    if (NUR_ARTEFAKTE) return true
    const laufend = r.sitzungen.filter((s) => s.zustand !== 'beendet')
    setAktivS(laufend.at(-1)?.id ?? null)
    setZ((zz) => zz && { ...zz, projekte: zz.projekte.map((p) => (p.id === pid ? { ...p, zuletzt: Date.now() } : p)) })
    // Dienste eines Projekts dort startet nur der Rechner dort.
    // Ein deaktivierter Dienst (R-80) startet nicht.
    if (!f) for (const d of r.dienste) if (d.freigegeben && !d.laeuft && !d.aus) void ruf('dienstStarten', pid, d.name, false).then(() => auffrischen()).catch(() => undefined)
    if (!laufend.length) {
      if (r.projekt.autostart === 'neu') void starteSitzung({ projektId: pid })
      const letzte = r.sitzungen.filter((s) => s.art === 'cli').at(-1)
      if (r.projekt.autostart === 'fortsetzen' && letzte) void versuche(() => ruf<Sitzung>('sitzungFortsetzen', letzte.id)).then((s) => s && stand.current.raum?.projekt.id === pid && setAktivS(s.id))
    }
    return true
  }

  // --- Sessions ----------------------------------------------------------

  const starteSitzung = async (o: Record<string, unknown>) => {
    if (NUR_ARTEFAKTE) return void aus.an({ art: 'sitzung', o })
    const s = await versuche(() => ruf<Sitzung>('sitzungStarten', o))
    // Der Start dauert: ist inzwischen ein anderes Projekt offen, bleibt dessen Session vorn.
    if (s && s.projektId === stand.current.raum?.projekt.id) { setAktivS(s.id); setSicht((x) => (x === 'rechts' ? 'beide' : x)) }
    return s
  }
  const waehleSitzung = (sid: string) => {
    setAktivS(sid)
    const s = stand.current.raum?.sitzungen.find((x) => x.id === sid)
    if (s?.achtung) void ruf('sitzungAendern', sid, { achtung: undefined })
  }

  /** Neue Sprache der Oberfläche: Reiter mit eigenen Titeln und die offenen Ansichten folgen. */
  const sprachwechsel = () => {
    document.documentElement.lang = sprache()
    // Reiter, deren Titel das Deck selbst vergeben hat (Verlauf, neuer Reiter), tragen ihn in der neuen Sprache weiter.
    const eigene: Schluessel[] = ['ui.verlauf', 'ui.reiter.neu']
    setReiter((rs) => rs.map((r) => {
      const k = eigene.find((x) => (Object.keys(SPRACHEN) as Sprache[]).some((s) => tIn(s, x) === r.titel))
      return k ? { ...r, titel: t(k) } : r
    }))
    // Die Typseiten holen ihre Texte beim Laden: alle offenen Ansichten neu laden.
    for (const wv of ansichten.values()) { try { wv.reload() } catch { /* lädt noch */ } }
  }

  /**
   * Eine Session hat Einstellungen gesetzt, oder der Mensch hat eine heikle bestätigt (R-71): den Zustand neu holen
   * und anwenden wie beim Start. Ein offener Einstellungsdialog baut sich neu auf, damit er beim nächsten Speichern
   * nicht mit seinen alten Feldern überschreibt, was die Session gesetzt hat.
   */
  const [einstellStand, setEinstellStand] = useState(0)
  const einstellungenNeu = async () => {
    const zz = await ruf<Zustand>('zustand')
    const vorher = stand.current.z
    setZ(zz)
    stand.current.z = zz
    setGestaltung(zz.einstellungen.gestaltung)
    setThema(zz.einstellungen.thema)
    setDichte(zz.einstellungen.dichte ?? 'normal')
    T.setzePalette(zz.einstellungen.terminalFarben)
    T.setzeSchrift(zz.einstellungen.terminalSchrift ?? T.SCHRIFT_VORGABE)
    setKopfBeschriftet(zz.einstellungen.kopfBeschriftet === true)
    setLeisteBeschriftet(zz.einstellungen.leisteBeschriftet === true)
    if (vorher && vorher.kern.anzeigesprache !== zz.kern.anzeigesprache) { setzeSprache(zz.kern.anzeigesprache); sprachwechsel() }
    await auffrischen()
    setEinstellStand((n) => n + 1)
  }

  // --- Artefaktbereich als eigenes Fenster (R-81, src/ui/ausklinken.tsx) --

  const letzterAbgleich = useRef<Abgleich | null>(null)
  const aus = useAusklinken<Reiter>({
    // Thema und Sprache erst, wenn der Zustand gelesen ist; vorher stünden hier die Vorgaben.
    abgleich: { pid: raum?.projekt.id ?? null, aktivS, verkn, thema: z ? thema : '', gestaltung: z ? gestaltung : '', dichte: z?.einstellungen.dichte ?? '', sprache: z?.kern.anzeigesprache ?? '' },
    stand: { pid: raum?.projekt.id ?? null, reiter, aktivNr: reiter.findIndex((r) => r.key === aktivR) },
    zurueckGeholt: (f) => {
      if (!f || f.pid !== stand.current.raum?.projekt.id) return
      setReiter(f.reiter)
      setAktivR(f.reiter[f.aktivNr]?.key ?? f.reiter[0]?.key ?? null)
    },
    nachricht: (n) => void (NUR_ARTEFAKTE ? artefakteNachricht(n as AnArtefakte) : hauptNachricht(n as AnHaupt<Reiter>)),
  })
  /** Im Artefaktfenster: Abgleich und Aufträge des Hauptfensters. Ein Auftrag für ein anderes Projekt wechselt erst dorthin. */
  const artefakteNachricht = async (n: AnArtefakte) => {
    if (n.art === 'diktat') return void inAnsicht(n.key, n.was)
    if (n.art === 'abgleich') {
      letzterAbgleich.current = n
      if (n.gestaltung) setGestaltung(n.gestaltung as Gestaltung)
      if (n.thema) setThema(n.thema as Thema)
      if (n.dichte) setDichte(dichteAus(n.dichte))
      if (n.sprache && n.sprache !== sprache()) void einstellungenNeu()
      if (n.pid && n.pid !== stand.current.raum?.projekt.id && !(await waehleProjekt(n.pid, true))) return
      // Gerade gelöst: dieselben Reiter wie eben im Hauptfenster.
      const u = n.pid ? aus.uebergabe(n.pid) : null
      if (u) { setReiter(u.reiter); setAktivR(u.reiter[u.aktivNr]?.key ?? u.reiter[0]?.key ?? null) }
      const a = letzterAbgleich.current
      if (!a || a.pid !== stand.current.raum?.projekt.id) return
      stand.current.aktivS = a.aktivS
      stand.current.verkn = a.verkn
      setAktivS(a.aktivS)
      setVerkn(a.verkn)
      return
    }
    if (n.pid && !(await waehleProjekt(n.pid, true))) return
    if (n.art === 'oeffne' && n.artefakt) oeffneArtefakt(n.artefakt, n.ref)
    else if (n.art === 'oeffne' && n.adresse) oeffneAdresse(n.adresse, n.titel)
    else if (n.art === 'schliesse') schliesseReiter(n.key)
    else if (n.art === 'hilfe') oeffneHilfe()
  }
  /** Im Hauptfenster: was das Artefaktfenster nicht selbst tut (Verknüpfung merken, Session starten). */
  const hauptNachricht = (n: AnHaupt<Reiter>) => {
    if (n.art === 'verkn') setVerkn((x) => { const m = { ...x }; if (n.v) m[n.sid] = n.v; else delete m[n.sid]; stand.current.verkn = m; return m })
    if (n.art === 'sitzung') void starteSitzung(n.o)
    if (n.art === 'feld') { fremdFeld.current = n.ziel; setCursor((x) => x + 1) }
    if (n.art === 'aktion') { fremdFeld.current = n.ziel; aktion.current(n.aktion) }
  }
  /** Was zu sehen ist: im Artefaktfenster nur rechts, im Hauptfenster bei gelöstem Bereich nur links. Gemerkt wird die Wahl. */
  const sicht: Sicht = NUR_ARTEFAKTE ? 'rechts' : aus.geloest ? 'links' : sichtWahl

  // --- Ereignisse aus dem Kern ------------------------------------------

  useEffect(() => {
    T.beiLink((ziel) => void oeffneZiel(ziel))
    let frischTimer: ReturnType<typeof setTimeout> | null = null
    const frisch = () => { if (frischTimer) clearTimeout(frischTimer); frischTimer = setTimeout(() => void auffrischen(), 200) }
    let eingangTimer: ReturnType<typeof setTimeout> | null = null
    let projekteTimer: ReturnType<typeof setTimeout> | null = null
    // Hinweis der Hülle nach dem Abgleich der Fassung mit dem Kern (R-84): beim Öffnen und wenn sie ihn meldet.
    const kernHinweis = () => { if (!NUR_ARTEFAKTE) void fenster<string | null>('kernHinweis').then((h) => { if (h) meldeRuhig(h) }).catch(() => undefined) }
    kernHinweis()
    if (!NUR_ARTEFAKTE) void ruf<AktualisierungLage>('aktualisierungLage').then(aktLage).catch(() => undefined)
    deck.bei((name, ...a) => {
      if (!ereignisHier(name)) return
      if (name === 'kern-hinweis') return kernHinweis()
      const r = stand.current.raum
      if (name === 'ausgabe') return T.ausgabe(a[0], a[1], a[2])
      // Die Verbindung zum Kern stand wieder (R-58): Bildschirme neu aus tmux, Eingang und Raum neu lesen, was dazwischen geschah.
      if (name === 'kern-verbunden') { if (a[0]) { T.alleNeuVerbinden(); void ansichtenUmziehen(); ladeEingang(); frisch() } return }
      // Der Kern hat die Anbindung an tmux erneuert: was dazwischen lief, kommt mit einem frischen Schnappschuss.
      if (name === 'neu-verbunden') { T.zuruecksetzen(a[0]); return void T.anpassen(a[0]) }
      // Lage der anderen Rechner (R-62): getrennt ist ein ruhiger Zustand. Kommt einer wieder, lesen Leiste und Raum neu,
      // und Seiten, die während der Trennung nur „getrennt“ (503) zeigten, laden neu.
      if (name === 'fernrechner') {
        const lage = (Array.isArray(a[0]) ? a[0] : []) as FernLage[]
        const vorher = stand.current.fern.rechner
        setFern((f) => ({ ...f, rechner: lage.map(({ name, anzeige, kennung, zustand, neustart, gefunden, fassung }) => ({ name, anzeige, kennung, zustand, neustart, gefunden: gefunden?.pid ? { pid: gefunden.pid } : undefined, fassung: zustand === 'verbunden' ? fassung : undefined })), projekte: f.projekte.map((p) => ({ ...p, getrennt: lage.find((l) => l.name === p.rechner)?.zustand !== 'verbunden' || undefined })) }))
        const wieder = lage.filter((l) => l.zustand === 'verbunden' && vorher.find((v) => v.name === l.name)?.zustand !== 'verbunden').map((l) => l.name)
        if (wieder.length || lage.length !== vorher.length) ladeEingang()
        if (wieder.length && r?.rechner && wieder.includes(r.rechner)) {
          frisch()
          // Nach einem Neustart des Kerns hier tragen die Seiten von dort einen neuen Port und Schlüssel.
          void ansichtenUmziehen()
          void ruf<FernSeiten[]>('fernSeiten').then((fs) => {
            fernSeiten.current = fs
            for (const [key, wv] of ansichten) { try { if (ladeStatus.get(key) === 503 && fernSeiteVon(wv.getURL())?.name === r.rechner) wv.reload() } catch { /* lädt noch */ } }
          }).catch(() => undefined)
        }
        return
      }
      if (name === 'rechner') return setZ((zz) => { if (!zz) return zz; const n = { ...zz, kern: { ...zz.kern, rechner: a[0] } }; stand.current.z = n; return n })
      if (name === 'einstellungen') return void einstellungenNeu()
      if (name === 'aktualisierung') return aktLage(a[0] as AktualisierungLage)
      // Heimat eines Projekts (R-63) geändert: Leiste und Eingang lesen neu; ein offenes Projekt, das hier nicht mehr
      // Heimat ist, schließt sich beim nächsten Öffnen von selbst (der Kern verweigert es).
      if (name === 'heimat') { void ruf<Projekt[]>('projekteSuchen').then((ps) => setZ((alt) => (alt ? { ...alt, projekte: ps } : alt))).catch(() => undefined); ladeEingang(); return }
      if (name === 'eingang') { if (eingangTimer) clearTimeout(eingangTimer); eingangTimer = setTimeout(ladeEingang, 250); return }
      // Ein Projekt kam hinzu, hier (auch über `coop` aus einem neuen Ordner) oder auf einem anderen Rechner: Leiste neu.
      if (name === 'projekte') {
        if (projekteTimer) clearTimeout(projekteTimer)
        projekteTimer = setTimeout(() => {
          void ruf<Projekt[]>('projekte').then((ps) => setZ((alt) => { if (!alt) return alt; const n = { ...alt, projekte: ps }; stand.current.z = n; return n })).catch(() => undefined)
          ladeFern()
        }, 250)
        return
      }
      if (name === 'sitzung') {
        const s = a[0] as Sitzung
        // Endet die angeheftete Session, gilt wieder der Fokus.
        setHaft((h) => (h?.id !== s.id ? h : s.zustand === 'beendet' ? null : { ...h, ...s }))
        if (r && s.projektId === r.projekt.id) {
          const alt = r.sitzungen.find((x) => x.id === s.id)
          setRaum((rr) => rr && { ...rr, sitzungen: rr.sitzungen.some((x) => x.id === s.id) ? rr.sitzungen.map((x) => (x.id === s.id ? { ...x, ...s } : x)) : [...rr.sitzungen, s] })
          if (s.zustand === 'beendet' && alt?.zustand !== 'beendet') T.zuruecksetzen(s.id)
        }
        return
      }
      if (name === 'schlange') return setRaum((rr) => rr && { ...rr, sitzungen: rr.sitzungen.map((x) => (x.id === a[0] ? { ...x, schlange: a[1] } : x)) })
      if (name === 'dateien' || name === 'dienste') {
        if (!r || a[0] !== r.projekt.id) return
        frisch()
        // Freie Artefakte laufen abgeschottet und können nicht selbst nachladen: das Deck lädt sie neu.
        const m = /^artefakte\/([^/]+)\//.exec(String(a[1] ?? ''))
        const art = m && r.artefakte.find((x) => x.id === m[1] && x.typ === 'frei')
        if (art) { try { ansichten.get(artKey(r.projekt.id, art.id))?.reload() } catch { /* lädt noch */ } }
        return
      }
      if (name === 'hinweis') {
        if (r && a[0] === r.projekt.id) setHinweise((h) => [...h, a[1]])
        // Vorlesen nur für die Session im Fokus (VO-05).
        if (!NUR_ARTEFAKTE && stand.current.z?.kern.sprache?.ausgabe && a[1]?.von === stand.current.aktivS) void ruf('sprechen', String(a[1].text ?? ''))
        return
      }
      if (name === 'frage') {
        setEingangOffen(true)
        if (stand.current.z?.kern.sprache?.ausgabe && a[1]?.von === stand.current.aktivS) void ruf('sprechen', t('ui.vorlesen.frage', { titel: String(a[1].titel ?? '') }))
        return
      }
      if (name === 'fernbedienung') return aktion.current(a[0], a[1])
      if (name === 'zuhoeren') return gehoert.current(a[0] as HoerMeldung)
      if (name === 'vorlesen') return void vorlesen(a[0] as { nr: number; ton?: Uint8Array; aus?: boolean })
      // coop bild --fenster --zeige … --thema …: kurz öffnen, aufnehmen lassen, zurückstellen.
      if (name === 'fensterbild') {
        const o = a[0] as { zeige?: string; thema?: string; dichte?: string; fertig?: boolean }
        const wurzel = document.documentElement
        if (o.fertig) {
          setDialog(null); setEingangOffen(false); setPalette(false); setMenue(null)
          if (rueckVorBild.current !== null) { setRueckOffen(rueckVorBild.current); rueckVorBild.current = null }
          document.querySelector('.schleier .dialog')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
          themaAnlegen(stand.current.gestaltung, stand.current.thema)
          dichteAnlegen(letzteDichte.current ?? 'normal')
          return
        }
        if (o.dichte) dichteAnlegen(o.dichte)
        // Eine Kennung der Seiten (scuba) zeigt das Fenster in dem Thema, zu dem sie gehört (Tauchgang: scuba-day).
        if (o.thema) { const a = ausId(o.thema as ThemaId); themaAnlegen(a.gestaltung, a.thema) }
        const r = stand.current.raum
        if (o.zeige === 'eingang') setEingangOffen(true)
        else if (o.zeige === 'palette') setPalette(true)
        else if (o.zeige === 'rueck') { rueckVorBild.current = stand.current.rueckOffen; setRueckOffen(true) }
        // Menüs über einen echten Klick auf das +, damit sie dort stehen, wo der Mensch sie sieht.
        else if (o.zeige === 'menue-sitzung' || o.zeige === 'menue-artefakt') (document.querySelectorAll<HTMLElement>('.reiterleiste .plus')[o.zeige === 'menue-sitzung' ? 0 : 1])?.click()
        // Die Auswahlliste der Reiterleiste, wenn sie überläuft (R-43); sonst die erste, die eine hat.
        else if (o.zeige === 'reiterliste') document.querySelector<HTMLElement>('.reiterleiste .liste')?.click()
        else if (o.zeige === 'fehlerbericht') dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, shiftKey: true }))
        else if (o.zeige === 'beenden') { const s = r?.sitzungen.find((x) => x.id === stand.current.aktivS) ?? r?.sitzungen[0]; if (s) setDialog({ art: 'beenden', sitzung: s }) }
        else if (o.zeige === 'heimat') { if (r) setDialog({ art: 'heimat', pid: r.rechner ? undefined : r.projekt.id, kennung: r.projekt.kennung, name: r.projekt.name, ...(r.projekt.art === 'werkzeug' ? { werkzeug: true } : {}) }) }
        else if (o.zeige?.startsWith('einstellungen:')) setDialog({ art: 'einstellungen', bereich: o.zeige.slice(14) as Bereich })
        else if (o.zeige === 'dienst-start') { const d = r?.dienste[0]; if (d && r) setDialog({ art: 'dienst-start', dienst: d, projektId: r.projekt.id }) }
        else if (o.zeige && r) setDialog({ art: o.zeige } as DialogArt)
        return
      }
      // Nur Adressen (die Hülle reicht geprüfte http(s)-Adressen), kein Freitext: sie gehen nicht durch den Auflöser für Pfade.
      if (name === 'neuer-reiter') return void (typeof a[0] === 'string' && /^https?:\/\//i.test(a[0]) && oeffneAdresse(a[0]))
      if (name === 'zeigen') {
        const zg = a[0] as { projektId: string; artefakt?: string; url?: string; datei?: string; ref?: string; rechner?: string; sitzung?: string; titel?: string }
        const folgen = (wechsel = false) => void (async () => {
          if (!await waehleProjekt(zg.projektId)) return
          const rr = await ruf<Raum>('projektOeffnen', zg.projektId)
          if (stand.current.raum?.projekt.id !== zg.projektId) return
          // Nach dem Wechsel des Projekts steht die Session vorn, die gezeigt hat, nicht die zuletzt gestartete.
          if (wechsel && zg.sitzung && rr.sitzungen.some((x) => x.id === zg.sitzung && x.zustand !== 'beendet')) { setVersteckt((v) => v.filter((x) => x !== zg.sitzung)); setAktivS(zg.sitzung) }
          const art = zg.artefakt ? rr.artefakte.find((x) => x.id === zg.artefakt) : null
          if (art) oeffneArtefakt(art, zg.ref)
          else if (zg.url) oeffneAdresse(zg.url)
          else if (zg.datei) oeffneAdresse(await ruf<string>('dateiAdresse', zg.projektId, zg.datei), zg.datei.split('/').pop())
        })()
        // Keine Session wechselt hier von sich aus das Projekt, weder eine von hier noch eine eines anderen Rechners (R-62):
        // ist ihr Projekt nicht offen, steht ein Hinweis da, und erst ein Klick folgt.
        if (stand.current.raum?.projekt.id !== zg.projektId) {
          const projekt = (zg.rechner ? stand.current.fern.projekte : stand.current.z?.projekte ?? []).find((p) => p.id === zg.projektId)?.name ?? ''
          const text = zg.rechner ? t('ui.fern.zeigenAngebot', { name: zg.rechner, projekt }) : zg.titel ? t('ui.zeigenAngebot', { sitzung: zg.titel, projekt }) : t('ui.zeigenAngebotOhne', { projekt })
          setAngebot({ text, los: () => folgen(true) })
          return
        }
        folgen()
        return
      }
      if (name === 'aktion') {
        const akt = a[1] as { art: string; artefakt?: string; punkt?: string; titel?: string; text?: string }
        if (!r || a[0] !== r.projekt.id) return
        if (akt.art === 'sitzung-starten') setDialog({ art: 'sitzung', roadmap: { artefakt: akt.artefakt!, punkt: akt.punkt!, titel: akt.titel ?? akt.punkt! } })
        if (akt.art === 'sitzung-neu' && akt.text) setDialog({ art: 'sitzung', auftrag: akt.text, titel: akt.titel })
        // Ein gelöstes Designsystem hat kein Artefakt mehr: sein Reiter geht mit.
        if (akt.art === 'design-geloest' && akt.artefakt) schliesseReiter(artKey(r.projekt.id, akt.artefakt))
        if (akt.art === 'auftrag' && akt.text) {
          const sid = stand.current.aktivS
          const s = r.sitzungen.find((x) => x.id === sid && x.zustand !== 'beendet')
          if (s) void versuche(() => ruf('auftragSenden', s.id, akt.text))
          else setDialog({ art: 'sitzung', auftrag: akt.text })
        }
      }
    })
    void ruf<Zustand>('zustand').then((zz) => {
      setzeSprache(zz.kern.anzeigesprache)
      document.documentElement.lang = sprache()
      setZ(zz)
      stand.current.z = zz
      setGestaltung(zz.einstellungen.gestaltung)
      setThema(zz.einstellungen.thema)
      setDichte(zz.einstellungen.dichte ?? 'normal')
      T.setzePalette(zz.einstellungen.terminalFarben)
      T.setzeSchrift(zz.einstellungen.terminalSchrift ?? T.SCHRIFT_VORGABE)
      setAlleOffen(zz.einstellungen.alleProjekteOffen !== false)
      setKopfBeschriftet(zz.einstellungen.kopfBeschriftet === true)
      setLeisteBeschriftet(zz.einstellungen.leisteBeschriftet === true)
      if (zz.startfehler.length) melde(zz.startfehler.join(' '))
      // Das Artefaktfenster wählt kein Projekt selbst: es folgt dem Hauptfenster (R-81).
      const start = NUR_ARTEFAKTE ? undefined : zz.projekte.find((p) => p.id === zz.einstellungen.letztesProjekt)
      if (start) void waehleProjekt(start.id)
      // Lag das letzte Projekt auf einem anderen Rechner, still versuchen: ist er (noch) nicht verbunden, bleibt die Wahl leer.
      else if (!NUR_ARTEFAKTE && fernTeile(zz.einstellungen.letztesProjekt)) void waehleProjekt(zz.einstellungen.letztesProjekt!, true)
    })
    ladeEingang()
    const taste = (e: KeyboardEvent) => {
      // Im Artefaktfenster gibt es weder Sprache noch Palette noch Terminal. Diktat und Zuhören gehen ans Hauptfenster,
      // das allein das Mikrofon hat, mit dem Feld, das hier den Fokus hat (R-94).
      if (NUR_ARTEFAKTE && befehl(e, 'umschalt') && ['d', 'h'].includes(e.key.toLowerCase())) {
        e.preventDefault(); e.stopPropagation()
        return aus.an({ art: 'aktion', aktion: e.key.toLowerCase() === 'd' ? 'diktat' : 'zuhoeren', ziel: feldHier() })
      }
      if (NUR_ARTEFAKTE && e.key !== 'Escape') return
      if (befehl(e, 'alt') && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); setSicht(['links', 'beide', 'rechts'][Number(e.key) - 1] as Sicht) }
      if (befehl(e) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); setPalette((p) => !p) }
      if (befehl(e, 'umschalt') && e.key.toLowerCase() === 'd') { e.preventDefault(); e.stopPropagation(); aktion.current('diktat') }
      if (befehl(e, 'umschalt') && e.key.toLowerCase() === 'h') { e.preventDefault(); e.stopPropagation(); aktion.current('zuhoeren') }
      // Schrift der Terminals: ⌘+ größer, ⌘− kleiner, ⌘0 Vorgabe. Nur mit dem Fokus im Terminal, sonst gehört das Kürzel dem Zoom des Fensters.
      if ((befehl(e) || befehl(e, 'umschalt')) && (document.activeElement as HTMLElement | null)?.closest('.terminal')) {
        const ziel = e.key === '+' || e.key === '=' ? T.schriftGroesse() + 1 : e.key === '-' || e.key === '_' ? T.schriftGroesse() - 1 : e.key === '0' || e.code === 'Digit0' ? T.SCHRIFT_VORGABE : 0
        if (ziel) {
          e.preventDefault(); e.stopPropagation()
          const vorher = T.schriftGroesse()
          const neu = T.setzeSchrift(ziel)
          if (neu !== vorher) void ruf<Zustand['einstellungen']>('einstellen', { terminalSchrift: neu }).then((einstellungen) => setZ((zz) => (zz ? { ...zz, einstellungen } : zz)))
        }
      }
      if (e.key === 'Escape') { setMenue(null); setEingangOffen(false); setPalette(false) }
    }
    window.addEventListener('keydown', taste, true)
    return () => window.removeEventListener('keydown', taste, true)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.thema = thema
    themaAnlegen(gestaltung, thema)
    const id = themaId(gestaltung, thema)
    // Die Seiten des Decks wählen beim Laden aus zwei Kennungen (dunkel, hell) und wechseln danach nur mit dem System.
    // Neu laden muss eine Seite, wenn das, was sie ohne Laden zeigen würde (die alte Kennung für hell oder dunkel des
    // Systems jetzt), nicht mehr das ist, was jetzt gilt: von Nacht zu Glut, von Tag zu einer anderen Gestaltung, vom
    // Tauchgang (hell: scuba-day) zum Tag. Von Glut zu Tag genügt der Wechsel des Systems.
    const vorher = letztesThema.current as ThemaId | null
    letztesThema.current = id
    const jetzt = seitenThemen(gestaltung, thema)
    const alt = vorher ? seitenThemen(ausId(vorher).gestaltung, ausId(vorher).thema) : null
    const seiteJetzt = jetzt.hellAktiv ? jetzt.hell : jetzt.dunkel
    if (vorher && vorher !== id) for (const key of ansichten.keys()) ereignisAn(key, 'thema', { thema: seiteJetzt })
    if (alt && (jetzt.hellAktiv ? alt.hell : alt.dunkel) !== seiteJetzt) {
      const basis = stand.current.z?.basis ?? ''
      for (const w of ansichten.values()) { try { if ((basis && w.getURL().startsWith(basis)) || fernSeiteVon(w.getURL())) w.reload() } catch { /* lädt noch */ } }
    }
  }, [thema, gestaltung])

  // Der Dialog „Darstellung“ schreibt die Dichte in den Zustand; das Fenster folgt ihm.
  useEffect(() => { const d = z?.einstellungen.dichte; if (d) setDichte(d) }, [z?.einstellungen.dichte])
  // Dichte (normal oder kompakt): das Fenster sofort, die Seiten des Decks lesen sie beim Laden und laden deshalb neu.
  useEffect(() => {
    dichteAnlegen(dichte)
    // Automatisch: wandert das Fenster auf einen anderen Bildschirm, ändert sich seine Größe; dann neu messen.
    const messen = () => dichteAnlegen(dichte)
    if (dichte === 'auto') window.addEventListener('resize', messen)
    const ab = () => window.removeEventListener('resize', messen)
    const vorher = letzteDichte.current
    letzteDichte.current = dichte
    if (!vorher || vorher === dichte) return ab
    const basis = stand.current.z?.basis ?? ''
    for (const w of ansichten.values()) { try { if ((basis && w.getURL().startsWith(basis)) || fernSeiteVon(w.getURL())) w.reload() } catch { /* lädt noch */ } }
    return ab
  }, [dichte])

  // Layout merken (PS-03), entprellt. Nur das Hauptfenster schreibt es; ist der Bereich gelöst, mit den Reitern, die das
  // Artefaktfenster gemeldet hat (R-81), und bis es sie für dieses Projekt meldet, gar nicht.
  const layoutJetzt = (): Layout | null => {
    if (!raum || NUR_ARTEFAKTE) return null
    const rs = !aus.geloest ? reiter : aus.fremd?.pid === raum.projekt.id ? aus.fremd.reiter : null
    if (!rs) return null
    // Verknüpfungen nur für Sessions, die es noch gibt.
    const vk = Object.fromEntries(Object.entries(verkn).filter(([sid]) => raum.sitzungen.some((s) => s.id === sid)))
    return { reiter: rs.map((r) => ({ art: r.art, id: r.id, adresse: r.art === 'web' ? r.adresse : undefined, titel: r.titel })), aktivNr: aus.geloest ? aus.fremd!.aktivNr : reiter.findIndex((r) => r.key === aktivR), teilung, sicht: sichtWahl, verknuepfungen: vk }
  }
  useEffect(() => {
    const l = layoutJetzt()
    if (!raum || !l) return
    const timer = setTimeout(() => void ruf('layoutSpeichern', raum.projekt.id, l), 600)
    return () => clearTimeout(timer)
  }, [raum?.projekt.id, reiter, aktivR, teilung, sichtWahl, verkn, aus.geloest, aus.fremd])

  // --- Konnektor (web-Artefakte eigener Dienste) -------------------------

  const artVon = (key: string): Artefakt | null => {
    const r = stand.current.reiter.find((x) => x.key === key)
    return r?.art === 'artefakt' ? stand.current.raum?.artefakte.find((a) => a.id === r.id) ?? null : null
  }
  konnektorDarf = (key) => {
    // Seiten eines anderen Rechners bekommen keinen Konnektor: dessen Herkunft wäre ein Dienst dort, nicht hier (R-62).
    if (stand.current.raum?.rechner) return false
    const a = artVon(key)
    if (!a?.konnektor) return false
    try { return angemeldet(a, ansichten.get(key)?.getURL() ?? '') } catch { return false }
  }
  const ereignisAn = (key: string, name: string, daten: unknown) => {
    if (!konnektorDarf(key)) return
    try { ansichten.get(key)?.send('coop-konnektor-ereignis', { name, daten }) } catch { /* lädt noch */ }
  }
  // Das Thema, in dem die Seite steht (im Tauchgang scuba, nicht das gelbe Fenster).
  const themaName = () => inhaltId(stand.current.gestaltung, stand.current.thema)
  const sitzungInfo = (aid: string) => {
    const s = stand.current.raum?.sitzungen.find((x) => x.id === stand.current.aktivS)
    return s ? { id: s.id, titel: s.titel, verknuepft: stand.current.verkn[s.id]?.artefakt === aid } : null
  }
  /** Den Stand dieses Artefakts mit der vorderen Session verknüpfen („Link to session“). */
  const verknuepfe = (key: string): boolean => {
    const sid = stand.current.aktivS
    const s = stand.current.raum?.sitzungen.find((x) => x.id === sid)
    const a = artVon(key)
    const r = stand.current.reiter.find((x) => x.key === key)
    if (!s || !a || !r) return false
    let adr = r.adresse
    try { adr = ansichten.get(key)?.getURL() || adr } catch { /* noch nicht geladen */ }
    const b = konnektorDarf(key) ? bezuege.current.get(key) : undefined
    // Nur eine Adresse derselben Herkunft wie das Artefakt wird gemerkt; ist die Seite weggesurft, gilt seine eigene.
    const gleich = (x: string, y: string) => { try { return new URL(x).origin === new URL(y).origin } catch { return false } }
    const v: Verknuepfung = { artefakt: a.id, adresse: ohneToken(gleich(adr, a.adresse) ? adr : a.adresse), ref: b?.ref, label: b?.label, zeit: Date.now() }
    stand.current.verkn = { ...stand.current.verkn, [s.id]: v }
    setVerkn((x) => ({ ...x, [s.id]: v }))
    aus.an({ art: 'verkn', sid: s.id, v })
    ereignisAn(key, 'sitzung', { id: s.id, titel: s.titel, verknuepft: true })
    melde(t('ui.verkn.gemerkt', { titel: a.titel, sitzung: s.titel }))
    return true
  }
  const loese = (sid: string) => {
    const v = stand.current.verkn[sid]
    setVerkn((x) => { const n = { ...x }; delete n[sid]; return n })
    aus.an({ art: 'verkn', sid, v: null })
    if (v) {
      const s = stand.current.raum?.sitzungen.find((x) => x.id === sid)
      stand.current.verkn = { ...stand.current.verkn }
      delete stand.current.verkn[sid]
      if (s) ereignisAn(artKey(stand.current.raum!.projekt.id, v.artefakt), 'sitzung', { id: s.id, titel: s.titel, verknuepft: false })
    }
  }
  const konnektorAufruf = (key: string, m: { id?: unknown; aufruf?: unknown; daten?: unknown; nrs?: unknown }) => {
    const wv = ansichten.get(key)
    const antwort = (wert: unknown) => { try { wv?.send('coop-konnektor-antwort', { id: m?.id, wert }) } catch { /* Ansicht weg */ } }
    const a = artVon(key)
    const auf = aufrufPruefen(m?.aufruf, m?.daten)
    const r = stand.current.raum
    if (!a || !r || !auf || !konnektorDarf(key)) return antwort(m?.aufruf === 'bereit' ? null : false)
    switch (auf.aufruf) {
      case 'bereit':
        return antwort({ version: 1, projekt: r.projekt.id, artefakt: a.id, sitzung: sitzungInfo(a.id), thema: themaName(), sichtbar: key === stand.current.aktivR })
      case 'bezug':
        bezuege.current.set(key, { ref: auf.ref, label: auf.label })
        return antwort(true)
      case 'verknuepfen':
        return antwort(verknuepfe(key))
      case 'hinweis': {
        const von = `artefakt:${a.id}`
        let zuViele = false
        setHinweise((hs) => {
          zuViele = hs.filter((h) => h.von === von).length >= 3
          return zuViele ? hs : [...hs, { id: `k-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, von, artefakt: a.id, text: auf.text }]
        })
        return antwort(!zuViele)
      }
      case 'rueckmeldung': {
        // Nur die Seite, die vorne ist, und nur vorfüllen: abschicken tut der Mensch (V10).
        if (key !== stand.current.aktivR) return antwort(false)
        const nrs = Array.isArray(m.nrs) ? m.nrs.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []
        setMarken((mm) => {
          const da = mm[key] ?? []
          let frei = Math.max(0, ...da.map((x) => x.nr), ...nrs) + 1
          const neu = auf.refs.map((b, i) => ({ nr: nrs[i] && !da.some((x) => x.nr === nrs[i]) ? nrs[i] : frei++, art: 'bezug', text: '', bezug: { ref: b.ref, label: b.label, unsicher: false } }))
          return { ...mm, [key]: [...da, ...neu] }
        })
        if (auf.text.trim()) setNotizen((x) => ({ ...x, [key]: [x[key]?.trim(), auf.text.trim()].filter(Boolean).join('\n') }))
        if (auf.bild) setSeitenBilder((b) => ({ ...b, [key]: auf.bild! }))
        setRueckOffen(true)
        setVorschau(null)
        return antwort(true)
      }
    }
  }

  // Die vordere Session wechselt: den Seiten sagen; ist sie verknüpft, ihr Artefakt auf den gemerkten Stand bringen.
  useEffect(() => {
    if (!raum || !aktivS || vorigeS.current === aktivS) return
    const erste = vorigeS.current === null
    vorigeS.current = aktivS
    for (const r of reiter) if (r.art === 'artefakt' && r.id) ereignisAn(r.key, 'sitzung', sitzungInfo(r.id))
    // Beim Öffnen des Projekts stellt das Layout die rechte Seite her; nur ein Wechsel springt. Gelöst springt das Artefaktfenster.
    if (erste || aus.geloest) return
    const v = verkn[aktivS]
    const a = v && raum.artefakte.find((x) => x.id === v.artefakt)
    if (!v || !a) return
    const key = artKey(raum.projekt.id, a.id)
    const da = ansichten.has(key)
    const zz = ruecksprung(v, !!a.konnektor)
    if ('ref' in zz) return void oeffneArtefakt(a, zz.ref)
    oeffneArtefakt(a)
    if (!da) return void setReiter((rs) => rs.map((x) => (x.key === key ? { ...x, adresse: mitToken(zz.adresse) } : x)))
    const wv = ansichten.get(key)
    let jetzt = ''
    try { jetzt = ohneToken(wv.getURL()) } catch { /* lädt noch */ }
    if (jetzt !== zz.adresse) { try { wv.loadURL(mitToken(zz.adresse)) } catch { /* lädt noch */ } }
  }, [aktivS, raum?.projekt.id])

  // Reiter vorne oder nicht.
  useEffect(() => {
    const vorher = vorigesR.current
    vorigesR.current = aktivR
    if (vorher && vorher !== aktivR) ereignisAn(vorher, 'sichtbar', { sichtbar: false })
    if (aktivR && vorher !== aktivR) ereignisAn(aktivR, 'sichtbar', { sichtbar: true })
  }, [aktivR])


  // Ereignisse aus den Ansichten: Marken, Adresse, Titel.
  ansichtEreignis = (key, name, daten) => {
    if (name === 'coop-marke') {
      setMarken((m) => ({ ...m, [key]: [...(m[key] ?? []), { ...daten, text: '' }] }))
      setRueckOffen(true)
      setTimeout(() => (document.querySelector(`[data-marke="${daten.nr}"]`) as HTMLElement | null)?.focus(), 60)
    }
    if (name === 'coop-abbruch') setWerkzeug(null)
    const m = ansichtMeldung(name, daten)
    if (m?.art === 'feld') { feldInAnsicht.set(key, m.an); setCursor((x) => x + 1); feldHierMelden() }
    if (m?.art === 'taste') {
      // Im Artefaktfenster nimmt das Hauptfenster auf; es erfährt das Feld mit.
      if (NUR_ARTEFAKTE) aus.an({ art: 'aktion', aktion: m.taste, ziel: feldHier() })
      else aktion.current(m.taste)
    }
    if (m?.art === 'ergebnis') {
      const text = diktatUnterwegs.current.get(key)
      diktatUnterwegs.current.delete(key)
      if (!m.ok) melde(text ? t('ui.diktat.feldWegText', { text }) : t('ui.diktat.feldWeg'))
    }
    if (name === 'coop-konnektor') return void konnektorAufruf(key, daten)
    if (name === 'adresse' && key === stand.current.aktivR) setAdresse(ohneToken(daten))
    if (name === 'adresse') setReiter((rs) => rs.map((r) => (r.key === key && r.art === 'web' ? { ...r, adresse: daten } : r)))
    if (name === 'titel') setReiter((rs) => rs.map((r) => (r.key === key && r.art === 'web' && daten ? { ...r, titel: String(daten).slice(0, 40) } : r.key === key && r.id === 'dateien' ? { ...r, offen: daten && daten !== t('typ.dateien.titel') ? String(daten).slice(0, 80) : undefined } : r)))
    if (name === 'bereit' && key === stand.current.aktivR && stand.current.werkzeug) ansichten.get(key)?.send('coop-werkzeug', stand.current.werkzeug)
  }
  const ohneToken = (u: string) => String(u).replace(/([?&])t=[a-f0-9]{16,}&?/, '$1').replace(/[?&]$/, '')

  useEffect(() => {
    const r = reiter.find((x) => x.key === aktivR)
    let adr = r?.adresse ?? ''
    try { adr = ansichten.get(aktivR ?? '')?.getURL() || adr } catch { /* noch nicht geladen */ }
    setAdresse(ohneToken(adr))
    setVorschau(null)
    for (const [key, wv] of ansichten) { try { wv.send('coop-werkzeug', key === aktivR ? werkzeug : null) } catch { /* Ansicht lädt noch */ } }
  }, [aktivR, werkzeug])

  useEffect(() => { if (aktivS) setTimeout(() => void T.anpassen(aktivS), 30) }, [sicht, teilung, leisteZu, aktivS])

  // --- Rückmeldung -------------------------------------------------------

  const aktuelleMarken = aktivR ? marken[aktivR] ?? [] : []
  const aktuelleNotiz = aktivR ? notizen[aktivR] ?? '' : ''
  const laufende = (raum?.sitzungen ?? []).filter((s) => s.zustand !== 'beendet')
  const zielSitzung = ziel === 'aktiv' ? laufende.find((s) => s.id === aktivS) ?? laufende.at(-1) : laufende.find((s) => s.id === ziel)

  const baueRueckmeldung = async () => {
    const r = reiter.find((x) => x.key === aktivR)!
    const wv = ansichten.get(r.key)
    let ansicht = { breite: 0, hoehe: 0, scrollX: 0, scrollY: 0 }
    let kontext: unknown
    try {
      const a = await wv.executeJavaScript('({breite:innerWidth,hoehe:innerHeight,scrollX:Math.round(scrollX),scrollY:Math.round(scrollY),kontext:(typeof window.__coop_kontext__==="function"?window.__coop_kontext__():undefined)})')
      ansicht = { breite: a.breite, hoehe: a.hoehe, scrollX: a.scrollX, scrollY: a.scrollY }
      kontext = a.kontext
    } catch { /* fremde Seite ohne Zugriff: Ansicht bleibt leer */ }
    const art = r.art === 'artefakt' ? raum!.artefakte.find((x) => x.id === r.id) : null
    const ms = aktuelleMarken.map((m, i) => ({ ...m, bezug: i === 0 && kontext !== undefined ? { ...m.bezug, kontext } : m.bezug }))
    return {
      n: { artefakt: art ? { id: art.id, titel: art.titel, typ: art.typ } : undefined, url: ohneToken(adresse || r.adresse), ansicht, notiz: aktuelleNotiz, marken: ms, ziel: ziel === 'neu' ? null : zielSitzung?.id ?? null },
      wcId: (() => { try { return wv.getWebContentsId() as number } catch { return null } })(),
      key: r.key,
    }
  }
  const zeigeVorschau = async () => {
    if (vorschau !== null) return setVorschau(null)
    const { n } = await baueRueckmeldung()
    setVorschau((await versuche(() => ruf<string>('rueckmeldungVorschau', raum!.projekt.id, n))) ?? null)
  }
  const sende = async () => {
    if (!raum || !aktivR) return
    if (!aktuelleMarken.length && !aktuelleNotiz.trim()) return melde(t('ui.rueck.nichts'))
    if (ziel !== 'neu' && !zielSitzung) return melde(t('ui.rueck.keineSitzung'))
    const { n, wcId, key } = await baueRueckmeldung()
    const erg = await versuche(async () => ruf<{ id: string; md: string }>('rueckmeldungSenden', raum.projekt.id, n, seitenBilder[key] || wcId == null ? null : await fenster<Uint8Array | null>('ansichtBild', wcId), false, seitenBilder[key]))
    if (!erg) return
    bildWeg(key)
    if (ziel === 'neu') await starteSitzung({ projektId: raum.projekt.id, titel: t('ui.rueck.sitzungTitel', { titel: n.artefakt?.titel ?? '' }).trim(), auftrag: n.artefakt ? t('ui.rueck.auftragZu', { titel: n.artefakt.titel, md: erg.md }) : t('ui.rueck.auftrag', { md: erg.md }) })
    ansichten.get(key)?.send('coop-leeren')
    setMarken((m) => ({ ...m, [key]: [] }))
    setNotizen((x) => ({ ...x, [key]: '' }))
    setWerkzeug(null); setVorschau(null); setRueckOffen(false)
  }
  const entferneMarke = (nr: number) => {
    if (!aktivR) return
    ansichten.get(aktivR)?.send('coop-entfernen', nr)
    setMarken((m) => ({ ...m, [aktivR]: (m[aktivR] ?? []).filter((x) => x.nr !== nr) }))
  }

  // --- Darstellung -------------------------------------------------------

  // Offene Web-Sessions aller Projekte, die dieses Fenster gesehen hat: ihre Ansichten bleiben beim Projektwechsel stehen.
  useEffect(() => {
    if (!raum || raum.rechner) return
    const pid = raum.projekt.id
    setWebOffen((alt) => {
      const neu = [...alt.filter((s) => s.projektId !== pid), ...raum.sitzungen.filter((s) => s.art === 'web' && s.zustand !== 'beendet')]
      return neu.length === alt.length && neu.every((s, i) => s.id === alt[i].id) ? alt : neu
    })
  }, [raum])

  // Endet die Session im Blick, geht er zur zuletzt laufenden; keine Zwischenseite.
  useEffect(() => {
    const ss = raum?.sitzungen ?? []
    if (ss.find((s) => s.id === aktivS)?.zustand === 'beendet') setAktivS(ss.filter((s) => s.zustand !== 'beendet').at(-1)?.id ?? null)
  }, [raum, aktivS])
  if (!z) return <div class="leer"><h2>{t('ui.startet')}</h2></div>
  /** Rechner des offenen Projekts, wenn es auf einem anderen liegt (R-62), und ob er gerade getrennt ist. */
  const fernName = raum?.rechner
  const fernLage = fernName ? fern.rechner.find((x) => x.name === fernName) : undefined
  const fernGetrennt = !!fernName && fernLage?.zustand !== 'verbunden'
  const aktiveSitzung = raum?.sitzungen.find((s) => s.id === aktivS) ?? null
  // Eine beendete Session verschwindet aus der Leiste, ohne Zwischenseite; fortgesetzt wird sie über „+“.
  const reiterS = (raum?.sitzungen ?? []).filter((s) => s.zustand !== 'beendet' && !versteckt.includes(s.id))
  const abgelegt = (raum?.sitzungen ?? []).filter((s) => s.zustand === 'beendet' && s.art !== 'terminal')
  const aktiverReiter = reiter.find((r) => r.key === aktivR) ?? null
  const achtungJe = (pid: string) => eingang.filter((p) => p.projektId === pid && p.art !== 'schlange').length
  // Projektleiste: immer in Sicht ist, was läuft, und was Favorit ist. Alles andere steht in einer Liste, die sich
  // zuklappen lässt; einzelne Projekte lassen sich daraus ausblenden. Die Suche findet alles, auch Ausgeblendetes.
  const nachBenutzung = (a: Projekt, b: Projekt) => b.zuletzt - a.zuletzt || a.name.localeCompare(b.name, gebiet())
  const sucht = suche.trim().toLowerCase()
  // Heimat (R-63): ein Projekt steht einmal da, bei seiner Heimat; liegt es ohne festgelegte Heimat auch dort, trägt es
  // einen ruhigen Hinweis. Ohne andere Rechner bleibt die Liste, wie sie ist.
  const geordnet = fern.rechner.length ? leisteOrdnen(z.projekte, fern.projekte, fern.rechner) : { lokal: z.projekte, fern: fern.projekte }
  // Werkzeuge (R-74): ihre Arbeiten stehen eingerückt unter ihnen, auch die von anderen Rechnern. Was läuft oder Favorit
  // ist, steht wie jedes Projekt vorn; beim Suchen steht jeder Treffer für sich.
  const laufendJe = { ...laufend, ...fern.laufend }
  const gruppen = arbeitenZuordnen<Projekt>([...geordnet.lokal, ...geordnet.fern])
  const unterWerkzeug = (p: Projekt) => !sucht && gruppen.zugeordnet.has(zeilenSchluessel(p)) && !p.favorit && !laufendJe[p.id]
  const arbeitenUnter = (w: Projekt) => (sucht ? [] : (gruppen.unter.get(zeilenSchluessel(w)) ?? []).filter((a) => unterWerkzeug(a) && !a.ausgeblendet).sort(nachBenutzung))
  const passend = geordnet.lokal.filter((p) => (!sucht || p.name.toLowerCase().includes(sucht)) && !unterWerkzeug(p)).sort(nachBenutzung)
  const mitSessions = passend.filter((p) => laufend[p.id])
  const favoriten = passend.filter((p) => !laufend[p.id] && p.favorit)
  const uebrige = passend.filter((p) => !laufend[p.id] && !p.favorit && (!p.ausgeblendet || !!sucht))
  const ausgeblendete = sucht ? [] : passend.filter((p) => !laufend[p.id] && !p.favorit && p.ausgeblendet)
  // Projekte anderer Rechner: laufende zuerst; was dort ausgeblendet ist, findet die Suche.
  const laufendAlle = { ...laufend, ...fern.laufend }
  // Favorit und Ausblenden gelten für sie, wie sie hier gesetzt sind (R-82); ein Favorit dort steht hier bei den Favoriten.
  const fernFavoriten = geordnet.fern.filter((p) => p.favorit && (!sucht || p.name.toLowerCase().includes(sucht))).sort(nachBenutzung)
  const fernPassend = geordnet.fern.filter((p) => !p.favorit && !unterWerkzeug(p) && (sucht ? p.name.toLowerCase().includes(sucht) : !p.ausgeblendet || !!fern.laufend[p.id]))
    .sort((a, b) => (fern.laufend[b.id] ? 1 : 0) - (fern.laufend[a.id] ? 1 : 0) || nachBenutzung(a, b))
  /** Heimat eines Projekts festlegen (R-63): der Dialog liest die Lage hier und auf den verbundenen Rechnern. */
  const heimatDialog = (p: Projekt) => setDialog({ art: 'heimat', pid: p.rechner ? undefined : p.id, kennung: p.kennung, name: p.name, ...(p.art === 'werkzeug' ? { werkzeug: true } : {}) })
  /** Im Fuß, sobald andere Rechner eingetragen sind: wo das offene Projekt beheimatet ist, mit einem Klick zum Festlegen. */
  const heimatKnopf = () => {
    if (!raum || !fern.rechner.length) return null
    const p = (fernName ? fern.projekte : z.projekte).find((x) => x.id === raum.projekt.id)
    if (!p) return null
    const h = p.heimat
    const wort = h?.festgelegt && h.lage === 'hier' ? (fernName ? t('ui.heimat.dortSetzen', { name: fernName }) : t('ui.heimat.hierSetzen')) : t('ui.heimat.titel')
    return <button class="knopf" title={t('ui.heimat.text')} onClick={() => heimatDialog(p)}><I n="home" />{wort}</button>
  }
  /** Menüpunkte „Projekt von … hierher holen“ und „Projekt an … geben“ für ein Projekt der Leiste. */
  const wechselPunkte = (p: Projekt): MenuePunkt[] => {
    const verbunden = fern.rechner.filter((r) => r.zustand === 'verbunden').map((r) => r.name)
    if (!verbunden.length || p.marke?.wechsel || p.marke?.widerspruch || p.heimat?.wechsel) return []
    const holen = (rechner: string): MenuePunkt => (p.kennung
      ? { titel: t('ui.wechsel.holenMenue', { name: rechner }), aktion: () => setDialog({ art: 'wechsel', richtung: 'holen', rechner, pid: p.rechner ? undefined : p.id, kennung: p.kennung, name: p.name }) }
      : { titel: t('ui.wechsel.holenMenue', { name: rechner }), gesperrt: true, hilfe: t('ui.wechsel.ohneKennung', { name: rechner }) })
    // Ein Projekt dort: holen, wenn es dort beheimatet ist.
    if (p.rechner) return verbunden.includes(p.rechner) && (p.heimat?.lage ?? 'hier') === 'hier' ? [holen(p.rechner)] : []
    // Hier, aber beheimatet anderswo: von dort holen.
    if (p.heimat?.lage === 'anderswo') return p.heimat.heimatName && verbunden.includes(p.heimat.heimatName) ? [holen(p.heimat.heimatName)] : []
    if (p.heimat?.lage && p.heimat.lage !== 'hier') return []
    return verbunden.map((rechner) => ({ titel: t('ui.wechsel.gebenMenue', { name: rechner }), aktion: () => setDialog({ art: 'wechsel', richtung: 'geben', rechner, pid: p.id, kennung: p.kennung, name: p.name }) }))
  }
  /** Das Werkzeug an seiner Entwicklungs-Heimat (R-101), wenn der Rechner verbunden ist; Regel in `heimat-regeln.ts`. */
  const werkzeugDort = (p: Projekt | undefined): Projekt | undefined => werkzeugAnHeimat(p, fern.projekte, fern.rechner)
  const projektSetzen = (pid: string, patch: Partial<Pick<Projekt, 'favorit' | 'ausgeblendet'>>) => {
    void ruf('projektAendern', pid, patch)
    setZ((zz) => zz && { ...zz, projekte: zz.projekte.map((x) => (x.id === pid ? { ...x, ...patch } : x)) })
  }
  const dringend = eingang.filter((p) => p.art !== 'schlange').length
  /** CLIs für Sessions im offenen Projekt: die dieses Rechners, oder die des Rechners, auf dem es liegt. */
  const clisJetzt = fernName ? fernClis[fernName] ?? [] : z.clis
  const clisDa = clisJetzt.filter((c) => c.da)

  /** Klick auf ein Projekt der Leiste: öffnen, oder sagen, warum es gerade nicht geht. */
  const projektWaehlen = (p: Projekt): Promise<boolean> => {
    const mk = p.marke
    if (mk?.heimatGetrennt !== undefined) { meldeRuhig(t('ui.heimat.heimatGetrenntTitel', { name: mk.heimatGetrennt })); return Promise.resolve(false) }
    if (mk?.widerspruch || mk?.wechsel) { heimatDialog(p); return Promise.resolve(false) }
    if (p.rechner && p.getrennt && raum?.projekt.id !== p.id) { meldeRuhig(t('ui.fern.projektGetrennt', { name: p.rechner })); return Promise.resolve(false) }
    return waehleProjekt(p.id)
  }
  /** Name aus dem Feld in der Leiste (R-82): Enter, Verlassen übernehmen, Escape bricht ab; leer heißt Ordnername. */
  const projektBenannt = (p: Projekt, name: string | null) => {
    if (offenesProjektFeld.current !== p.id) return
    offenesProjektFeld.current = null
    setBenenneP(null)
    if (name === null || name.trim() === p.name) return
    void versuche(() => ruf<Projekt>('projektSpeichern', p.id, { name: name.trim() })).then((neu) => {
      if (!neu) return
      setZ((zz) => zz && { ...zz, projekte: zz.projekte.map((x) => (x.id === neu.id ? { ...x, ...neu } : x)) })
      setRaum((r) => (r && r.projekt.id === neu.id && !r.rechner ? { ...r, projekt: { ...r.projekt, name: neu.name } } : r))
    })
  }
  /** Das offene Projekt ist aus der Liste genommen (R-82): nichts mehr offen, wie beim Start ohne Projekt. */
  const raumZu = () => {
    for (const s of stand.current.raum?.sitzungen ?? []) T.vergessen(s.id)
    stand.current.raum = null
    setRaum(null); setReiter([]); setAktivR(null); setAktivS(null); setHinweise([])
  }

  /**
   * Favorit und Ausblenden (R-82). Bei einem Projekt eines anderen Rechners gelten beide HIER: der Kern hier merkt sie
   * sich (`fernProjektMarkieren`), über die Fernverbindung geht nichts.
   */
  const projektMarkieren = (p: Projekt, patch: Partial<Pick<Projekt, 'favorit' | 'ausgeblendet'>>) => {
    if (!p.rechner) return projektSetzen(p.id, patch)
    setFern((f) => ({ ...f, projekte: f.projekte.map((x) => (x.id === p.id && x.rechner === p.rechner ? { ...x, ...patch } : x)) }))
    void versuche(() => ruf('fernProjektMarkieren', p.rechner, { id: p.id, kennung: p.kennung, name: p.name }, patch)).then(() => ladeFern())
  }

  /**
   * Kontextmenü eines Projekts in der Leiste (R-82). Was dem Rechner gehört, auf dem das Projekt liegt (Name, Angaben,
   * Ordner, Liste), steht bei einem Projekt dort gesperrt da, mit seinem Namen: die Fernverbindung gibt dafür kein Recht
   * (`fern/weiche.ts`, NUR_HIER), und es bekommt hier keins dazu. Öffnen, Heimat, Favorit und Ausblenden gehen; die
   * letzten beiden gelten dann hier.
   */
  const projektMenue = (e: MouseEvent, p: Projekt) => {
    e.preventDefault()
    e.stopPropagation()
    const heimatWeg = p.marke?.heimatGetrennt
    const nurDort = p.rechner ? t('ui.pm.nurDort', { name: p.rechner }) : ''
    // Liegt die Heimat anderswo, schreibt der Kern hier nichts in das Projekt: Name und Angaben gehen dann nur dort.
    // Ein Werkzeug, dessen Entwicklungs-Heimat anderswo ist (R-74): hier benutzen, auch mit Sessions (R-101); Name und
    // Angaben ändert die Entwicklungs-Heimat.
    const nurNutzen = !p.rechner && p.art === 'werkzeug' && p.heimat?.lage === 'anderswo' ? t('ui.werkzeug.nurNutzenTitel', { name: p.heimat.heimatName ?? '' }) : ''
    const schreibSperre = nurDort || (heimatWeg !== undefined ? t('ui.heimat.heimatGetrenntTitel', { name: heimatWeg }) : '') || nurNutzen
    const gesperrt = (titel: string, hilfe: string): MenuePunkt => ({ titel, gesperrt: true, neben: p.rechner ?? heimatWeg ?? (nurNutzen ? p.heimat?.heimatName : undefined), hilfe })
    const offen = raum?.projekt.id === p.id
    const laeuft = laufendAlle[p.id] ?? 0
    const vorn = p.favorit || !!laeuft
    const punkte: MenuePunkt[] = [{ abschnitt: p.rechner ? `${p.name} · ${p.rechner}` : p.name }]
    punkte.push({ titel: t('ui.pm.oeffnen'), aktion: () => void projektWaehlen(p), gesperrt: offen, neben: offen ? t('ui.pm.offen') : undefined })
    const dort = werkzeugDort(p)
    if (dort) punkte.push({ titel: t('ui.werkzeug.dortOeffnen', { name: dort.rechner ?? '' }), hilfe: t('ui.werkzeug.dortOeffnenHilfe'), aktion: () => void waehleProjekt(dort.id) })
    punkte.push(schreibSperre ? gesperrt(t('ui.pm.umbenennen'), schreibSperre) : { titel: t('ui.pm.umbenennen'), aktion: () => { offenesProjektFeld.current = p.id; setBenenneP(p.id) } })
    punkte.push(schreibSperre ? gesperrt(t('ui.pm.einstellungen'), schreibSperre) : {
      titel: t('ui.pm.einstellungen'), neben: offen ? undefined : t('ui.pm.oeffnetEs'),
      aktion: () => { if (offen) setDialog({ art: 'projekt' }); else void projektWaehlen(p).then((ja) => { if (ja) setDialog({ art: 'projekt' }) }) },
    })
    punkte.push({ trenner: true })
    punkte.push({ titel: t(p.favorit ? 'ui.leiste.favoritWeg' : 'ui.leiste.favoritMerken'), neben: p.rechner ? t('ui.pm.giltHier') : undefined, aktion: () => projektMarkieren(p, { favorit: !p.favorit, ...(p.favorit ? {} : { ausgeblendet: false }) }) })
    // Favoriten und Projekte mit laufenden Sessions stehen immer in Sicht; Ausblenden gilt für die übrigen.
    punkte.push(!vorn || p.ausgeblendet
      ? { titel: t(p.ausgeblendet ? 'ui.pm.einblenden' : 'ui.pm.ausblenden'), neben: p.rechner ? t('ui.pm.giltHier') : undefined, aktion: () => projektMarkieren(p, { ausgeblendet: !p.ausgeblendet }) }
      : { titel: t('ui.pm.ausblenden'), gesperrt: true, hilfe: t('ui.pm.ausblendenNicht') })
    // Holen und Geben (R-72): der Hauptweg, mit dem Namen des anderen Rechners im Satz. Geben von der Heimat aus an jeden
    // verbundenen Rechner; holen von dem Rechner, auf dem es beheimatet ist.
    punkte.push({ trenner: true })
    punkte.push(...wechselPunkte(p))
    punkte.push(fern.rechner.length
      ? { titel: t(p.art === 'werkzeug' ? 'ui.pm.entwicklungsHeimat' : 'ui.pm.heimat'), aktion: () => heimatDialog(p) }
      : { titel: t('ui.pm.heimat'), gesperrt: true, hilfe: t('ui.pm.heimatOhneRechner') })
    punkte.push({ trenner: true })
    const finder = t(MAC ? 'ui.pm.finder' : 'ui.pm.dateimanager')
    punkte.push(nurDort ? gesperrt(finder, nurDort) : { titel: finder, aktion: () => void versuche(() => ruf('projektZeigen', p.id)) })
    punkte.push(nurDort ? gesperrt(t('ui.pm.entfernen'), nurDort) : {
      titel: t('ui.pm.entfernen'),
      neben: laeuft ? t(laeuft === 1 ? 'ui.leiste.sessions.eins' : 'ui.leiste.sessions.viele', { n: laeuft }) : undefined,
      aktion: () => {
        if (laeuft) melde(t(laeuft === 1 ? 'projekt.vergessenSitzung' : 'projekt.vergessenSitzungen', { projekt: p.name, n: laeuft }))
        else setDialog({ art: 'projekt-weg', projekt: p })
      },
    })
    menueAn(e.clientX, e.clientY, punkte)
  }

  const menueBei = (e: MouseEvent, punkte: MenuePunkt[]) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenue({ x: Math.max(8, Math.min(b.left, innerWidth - 390)), y: b.bottom + 4, punkte })
  }
  const sitzungsMenue = (e: MouseEvent) => menueBei(e, [
    { abschnitt: t('ui.neueSitzung') },
    ...clisDa.map((c) => ({ titel: c.name, neben: c.id === raum!.projekt.cli ? t('ui.menue.vorgabe') : '', aktion: () => void starteSitzung({ projektId: raum!.projekt.id, cli: c.id }) })),
    { titel: t('ui.menue.mitTitel'), aktion: () => setDialog({ art: 'sitzung' }) },
    { titel: t('ui.terminalOhneCli'), aktion: () => void starteSitzung({ projektId: raum!.projekt.id, art: 'terminal' }) },
    // Web-Apps (R-100) nur für Projekte auf diesem Rechner: die Ansicht steht in diesem Fenster, der Connector hier.
    ...(raum!.rechner ? [] : Object.values(WEB_VORLAGEN).map((v) => ({ titel: t('ui.sitzung.web', { name: v.name }), neben: t('ui.sitzung.webNeben'), aktion: () => void starteSitzung({ projektId: raum!.projekt.id, art: 'web', vorlage: v.id }) }))),
    ...(abgelegt.length ? [{ trenner: true }, { abschnitt: t('ui.menue.abgelegt') }, ...abgelegt.slice(-12).reverse().map((s) => ({ titel: s.titel, neben: new Date(s.aktiv).toLocaleDateString(gebiet()), aktion: () => { setVersteckt((v) => v.filter((x) => x !== s.id)); void versuche(() => ruf<Sitzung>('sitzungFortsetzen', s.id)).then((n) => n && setAktivS(n.id)) } }))] : []),
  ])
  /** Menü an einer Stelle (Zeiger); unten im Fenster öffnet es sich nach oben, damit es nicht hinausragt. */
  const menueAn = (x: number, y: number, punkte: MenuePunkt[]) => {
    const hoehe = 16 + punkte.reduce((n, p) => n + (p.trenner ? 10 : p.abschnitt ? 30 : 32), 0)
    setMenue({ x: Math.max(8, Math.min(x, innerWidth - 390)), y: Math.max(8, Math.min(y, innerHeight - hoehe - 8)), punkte })
  }

  /**
   * Kontextmenü eines Dienstes (R-80), in der Fußzeile und in der Verwaltung. Was nur der Rechner kann, auf dem das
   * Projekt liegt (Starten, Neustarten, Bearbeiten), fehlt bei einem Projekt dort; ein Punkt sagt, wo es geht.
   */
  const dienstMenue = (e: MouseEvent, d: Dienst, verwaltung = false) => {
    e.preventDefault()
    const r = raum
    if (!r) return
    const pid = r.projekt.id
    const dort = r.rechner
    const tun = (methode: string, ...args: unknown[]) => () => void versuche(() => ruf(methode, pid, d.name, ...args)).then(() => auffrischen())
    const bestaetigen = (neustart: boolean) => () => setDialog({ art: 'dienst-start', dienst: d, projektId: pid, neustart })
    const fremd = d.laeuft && !d.vonUns
    const punkte: MenuePunkt[] = [{ abschnitt: d.name }]
    if (d.laeuft && d.url) punkte.push({ titel: t('ui.dv.oeffnen'), aktion: () => oeffneAdresse(d.url, d.name) })
    const ohneBefehl = !d.start?.trim()
    if (!dort && !d.aus && !d.laeuft && !d.vonUns && !ohneBefehl) punkte.push({ titel: t('ui.dv.starten'), aktion: d.freigegeben ? tun('dienstStarten', false) : bestaetigen(false) })
    if (d.vonUns || fremd) punkte.push({ titel: t('ui.dv.stoppen'), aktion: tun('dienstStoppen'), gesperrt: fremd, neben: fremd ? t('ui.dv.nichtVonUns') : undefined, hilfe: fremd ? t('dienst.nichtVonUns', { name: d.name }) : undefined })
    if (!dort && !d.aus && !ohneBefehl && (d.vonUns || fremd)) punkte.push({ titel: t('ui.dv.neustarten'), aktion: d.freigegeben ? tun('dienstNeustarten', false) : bestaetigen(true), gesperrt: fremd, neben: fremd ? t('ui.dv.nichtVonUns') : undefined })
    // Bearbeiten und Entfernen schreiben in die Projektdatei: bei einem Werkzeug nur an seiner Entwicklungs-Heimat (R-74).
    const nurNutzen = r.nurNutzen ? t('ui.werkzeug.dienstNurNutzen') : ''
    if (!dort) punkte.push(nurNutzen ? { titel: t('ui.dv.bearbeiten'), gesperrt: true, hilfe: nurNutzen } : { titel: t('ui.dv.bearbeiten'), aktion: () => setDialog({ art: 'dienst', dienst: d, zurueck: verwaltung }) })
    else punkte.push({ titel: t('ui.dv.nurDort', { name: dort }), gesperrt: true })
    if (!verwaltung) punkte.push({ titel: t('ui.dv.ausgabeZeigen'), aktion: () => setDialog({ art: 'dienste', auswahl: d.name }) })
    punkte.push({ trenner: true })
    // Ein- und Ausschalten gilt an dem Rechner, an dem der Dienst läuft (R-74), Entfernen für alle.
    const giltWo = dort ? t('ui.dv.giltAuf', { name: dort }) : t('ui.dv.giltHier')
    punkte.push(d.aus ? { titel: t('ui.dv.aktivieren'), neben: giltWo, aktion: tun('dienstAktiv', true) } : { titel: t('ui.dv.deaktivieren'), neben: giltWo, aktion: tun('dienstAktiv', false) })
    punkte.push(nurNutzen ? { titel: t('ui.dv.entfernenPunkt'), gesperrt: true, hilfe: nurNutzen } : { titel: t('ui.dv.entfernenPunkt'), neben: t('ui.dv.giltAlle'), aktion: () => setDialog({ art: 'dienst-weg', dienst: d, projektId: pid, zurueck: verwaltung }) })
    // Vom Knopf am Ende der Zeile: unter dem Knopf; per Rechtsklick: am Zeiger.
    if (e.type === 'contextmenu') menueAn(e.clientX, e.clientY, punkte)
    else { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); menueAn(b.right - 240, b.bottom + 4, punkte) }
  }

  const artefaktMenue = (e: MouseEvent) => menueBei(e, [
    ...(raum!.artefakte.length ? [{ abschnitt: t('ui.menue.artefakte') }, ...raum!.artefakte.map((a) => ({ titel: a.titel, neben: a.faellig ? `${a.typ} · ${a.faellig}` : a.typ, aktion: () => oeffneArtefakt(a) })), { trenner: true }] : []),
    { titel: t('ui.menue.neuesArtefakt'), aktion: () => setDialog({ art: 'artefakt' }) },
    { titel: t('ui.leererReiter'), aktion: () => oeffneAdresse('about:blank') },
  ])

  // --- Sprache und Fernbedienung (VO) ------------------------------------

  const diktatFeld = (): HTMLInputElement | HTMLTextAreaElement | null => {
    const el = document.activeElement
    return el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) && !el.closest('.xterm') ? el : null
  }
  /** Das Feld einer Ansicht hier, wenn der Mensch in die Ansicht geklickt hat und dort ein Feld den Fokus hat (R-94). */
  const feldHier = (): FeldHier | null => {
    const el = document.activeElement
    if (!el || el.tagName !== 'WEBVIEW') return null
    for (const [key, wv] of ansichten) {
      if (wv === el && feldInAnsicht.get(key)) return { key, titel: stand.current.reiter.find((r) => r.key === key)?.titel ?? '' }
    }
    return null
  }
  /** Artefaktfenster: dem Hauptfenster sagen, welches Feld hier gilt, solange dieses Fenster vorn ist. */
  const feldHierMelden = () => { if (NUR_ARTEFAKTE && document.hasFocus()) aus.an({ art: 'feld', ziel: feldHier() }) }
  // Die Zielanzeige hängt am Cursor: wandert er in ein Feld oder heraus, muss sie mit.
  const [, setCursor] = useState(0)
  useEffect(() => {
    if (zuhoeren === 'aus' && !NUR_ARTEFAKTE) return
    const neu = () => setTimeout(() => { setCursor((n) => n + 1); feldHierMelden() }, 0)
    addEventListener('focusin', neu); addEventListener('focusout', neu)
    return () => { removeEventListener('focusin', neu); removeEventListener('focusout', neu) }
  }, [zuhoeren === 'aus'])
  // Fenster vorn: das Artefaktfenster meldet sein Feld, das Hauptfenster gilt wieder selbst.
  useEffect(() => {
    const vorn = () => { if (NUR_ARTEFAKTE) feldHierMelden(); else { fremdFeld.current = null; setCursor((n) => n + 1) } }
    addEventListener('focus', vorn)
    return () => removeEventListener('focus', vorn)
  }, [])
  /** Die Session für Sprache und Fernbedienung: die angeheftete, sonst die im Fokus. */
  const sprachSitzung = (): Sitzung | null => {
    const s = haft ?? aktiveSitzung
    return s && s.zustand !== 'beendet' ? s : null
  }
  // Der Kern erfährt das Ziel, damit nur diese Session mit `coop sagen` spricht.
  const sprachSid = sprachSitzung()?.id ?? null
  useEffect(() => { void ruf('sprachZiel', sprachSid) }, [sprachSid])
  /**
   * Wohin Gesprochenes geht (VO-03): in das Feld, in dem der Cursor steht, sonst in die Session. Eine angeheftete
   * Session geht Feldern vor, außer in einem Dialog: wer den offen hat, spricht in ihn hinein.
   */
  const sprachZiel = (): Ziel => {
    // Zuletzt vorn war das Artefaktfenster: sein Feld gilt, nicht was hier noch den Fokus hält.
    const fremd = aus.geloest ? fremdFeld.current : null
    if (fremd) return !haft ? { ansicht: fremd.key, titel: fremd.titel, fremd: true } : sitzungsZiel.current()
    const feld = diktatFeld()
    if (feld) return !haft || feld.closest('.dialog, .palette') ? { feld } : sitzungsZiel.current()
    const hier = feldHier()
    return hier && !haft ? { ansicht: hier.key, titel: hier.titel } : sitzungsZiel.current()
  }
  sitzungsZiel.current = () => { const s = sprachSitzung(); return s && { sid: s.id, titel: s.titel } }
  const zielName = (zl: Ziel) => (!zl ? t('ui.diktat.keinZiel') : 'feld' in zl ? t('ui.diktat.zielFeld') : 'ansicht' in zl ? t('ui.diktat.zielArtefakt', { titel: zl.titel }) : t('ui.diktat.zielSitzung', { titel: zl.titel }))
  const sitzungVon = (sid: string) => raum?.sitzungen.find((s) => s.id === sid) ?? (haft?.id === sid ? haft : undefined)

  /**
   * Schreibt in das Feld einer Ansicht (R-94): der Vorspann dort fügt ein, wenn das Feld noch den Fokus hat, und meldet
   * nein, wenn nicht; dann steht der Text in der Meldung. Nie stattdessen in die Session: das wäre die alte Falle.
   */
  const inAnsicht = (key: string, was: AnsichtSchrift) => {
    const wv = ansichten.get(key)
    const text = was.art === 'text' ? was.text : ''
    if (!wv) return melde(text ? t('ui.diktat.feldWegText', { text }) : t('ui.diktat.feldWeg'))
    diktatUnterwegs.current.set(key, text)
    try { wv.send('coop-diktat', was) } catch { diktatUnterwegs.current.delete(key); melde(text ? t('ui.diktat.feldWegText', { text }) : t('ui.diktat.feldWeg')) }
  }
  /** Ziel in einer Ansicht: hier direkt, im Artefaktfenster über dieses. */
  const anAnsicht = (zl: { ansicht: string; fremd?: boolean }, was: AnsichtSchrift) => {
    if (!zl.fremd) return inAnsicht(zl.ansicht, was)
    if (!aus.umleiten({ art: 'diktat', key: zl.ansicht, was })) melde(was.art === 'text' ? t('ui.diktat.feldWegText', { text: was.text }) : t('ui.diktat.feldWeg'))
  }
  const insFeld = (feld: HTMLInputElement | HTMLTextAreaElement, text: string) => {
    feld.setRangeText(text, feld.selectionStart ?? feld.value.length, feld.selectionEnd ?? feld.value.length, 'end')
    feld.dispatchEvent(new Event('input', { bubbles: true }))
  }
  /**
   * Tippt beim Zuhören in eine Session und meldet, wenn sie nichts annimmt. Ob sie auf eine Freigabe wartet, entscheidet
   * der Kern (`sprachEingabe`): dort wäre schon ein Buchstabe eine Antwort. Bewusst geht es mit dem Rufwort
   * („Deck, senden“), mit dem Diktat auf Knopfdruck und mit der Tastatur.
   */
  const sprich = async (sid: string, daten: string, was: string, o: { absenden?: boolean; trotzdem?: boolean } = {}): Promise<boolean> => {
    const r = await versuche(() => ruf<'ok' | 'freigabe' | 'beendet' | 'shell'>('sprachEingabe', sid, daten, o))
    if (r === 'freigabe') melde(t('ui.zuhoeren.wartet', { titel: sitzungVon(sid)?.titel ?? '', text: was }))
    if (r === 'beendet') melde(t('ui.diktat.keinZielFuer', { text: was }))
    if (r === 'shell') melde(t('ui.befehl.keineZeile'))
    return r === 'ok'
  }
  const tippe = (zl: Ziel, text: string, frei: boolean) => {
    if (zl && 'feld' in zl && zl.feld.isConnected) {
      const vor = zl.feld.value.slice(0, zl.feld.selectionStart ?? zl.feld.value.length)
      insFeld(zl.feld, (vor && !/\s$/.test(vor) ? ' ' : '') + text)
    } else if (zl && 'ansicht' in zl) {
      anAnsicht(zl, { art: 'text', text })
    } else if (zl && 'sid' in zl) {
      if (!frei) return deck.eingabe(zl.sid, text)
      const absenden = !!z?.kern.sprache?.selbstSenden
      void sprich(zl.sid, absenden ? text : text + ' ', text, { absenden })
    } else melde(t('ui.diktat.keinZielFuer', { text }))
  }

  const diktatStart = async () => {
    const l = await versuche(() => ruf<SprachLage>('spracheLage'))
    if (!l) return
    if (!l.erkennung) return melde(t('ui.diktat.gehtNicht', { grund: l.fehlt.join(' ') }))
    const anfang = sprachZiel()
    const feld = anfang && ('feld' in anfang || 'ansicht' in anfang) ? anfang : null
    try {
      if (!(await fenster<boolean>('mikrofonFreigabe'))) return melde(t('ui.diktat.keinMikrofon'))
      const strom = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(strom)
      const teile: Blob[] = []
      rec.ondataavailable = (e) => { if (e.data.size) teile.push(e.data) }
      rec.onstop = async () => {
        strom.getTracks().forEach((spur) => spur.stop())
        aufnahme.current = null
        setDiktat('erkennt')
        try {
          const ton = new Uint8Array(await new Blob(teile).arrayBuffer())
          const r = await ruf<{ text: string; befehl: Befehl | null }>('spracheErkennen', ton)
          // Das Feld vom Beginn gilt, solange es noch da ist; sonst die Session, die jetzt angeheftet oder vorn ist.
          // Ein Feld in einer Ansicht bleibt das Ziel: ist es weg, steht der Text in der Meldung, statt in der Session.
          const zl = feld && ('ansicht' in feld || feld.feld.isConnected) ? feld : sitzungsZiel.current()
          if (r.befehl) aktion.current(r.befehl.aktion, r.befehl.name, { ziel: zl })
          else if (!r.text) melde(t('ui.diktat.nichts'))
          else tippe(zl, r.text, false)
        } catch (e) { melde(fehlerText(e)) }
        setDiktat('aus')
      }
      aufnahme.current = { rec, strom, feld }
      rec.start()
      setDiktat('nimmt')
    } catch (e) { melde(t('ui.diktat.mikrofon', { grund: String((e as Error).message ?? e) })) }
  }

  // Zuhören: das Mikrofon bleibt offen, der Kern schneidet an Sprechpausen in Sätze.
  const zuhoerenAus = () => {
    const h = hoerer.current
    hoerer.current = null
    h?.strom?.getTracks().forEach((spur) => spur.stop())
    void h?.ctx?.close().catch(() => undefined)
    satzZiele.current.clear()
    setZuhoeren('aus')
    void ruf('zuhoerenAus')
  }
  const zuhoerenAn = async () => {
    if (hoerer.current) return
    const h: Hoerer = {}
    hoerer.current = h
    setZuhoeren('laedt')
    const weg = () => hoerer.current !== h
    // Bleibt ein Schritt stehen, etwa weil macOS auf eine Antwort wartet, soll dastehen, welcher.
    let schritt: 'freigabe' | 'erkennung' | 'mikrofon' = 'freigabe'
    // Meldungen verschwinden nach einer Weile; diese kommt wieder, solange der Start wartet.
    const mahnung = setInterval(() => { if (weg()) clearInterval(mahnung); else melde(t(`ui.zuhoeren.haengt.${schritt}`)) }, 4000)
    try {
      if (!(await fenster<boolean>('mikrofonFreigabe'))) throw new Error(t('ui.diktat.keinMikrofon'))
      schritt = 'erkennung'
      await ruf('zuhoerenAn')
      if (weg()) return
      schritt = 'mikrofon'
      const strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      if (weg()) return strom.getTracks().forEach((spur) => spur.stop())
      h.strom = strom
      const ctx = new AudioContext({ sampleRate: 16000 })
      h.ctx = ctx
      await ctx.audioWorklet.addModule('ton-worklet.js')
      if (weg()) return
      const knoten = new AudioWorkletNode(ctx, 'stuecke', { numberOfOutputs: 0 })
      knoten.port.onmessage = (e: MessageEvent<Float32Array>) => { if (!weg()) kern.senden('zuhoerenTon', e.data) }
      ctx.createMediaStreamSource(strom).connect(knoten)
      // Gerät abgezogen: lieber aus als scheinbar an.
      strom.getAudioTracks()[0]?.addEventListener('ended', () => { if (!weg()) { zuhoerenAus(); melde(t('ui.zuhoeren.mikrofonWeg')) } })
      setZuhoeren('hoert')
    } catch (e) {
      if (weg()) return
      zuhoerenAus()
      melde(t('ui.diktat.gehtNicht', { grund: fehlerText(e) }))
    } finally {
      clearInterval(mahnung)
    }
  }
  gehoert.current = (m) => {
    if (!hoerer.current) return
    const ziele = satzZiele.current
    if (m.art === 'beginn') { ziele.set(m.nr, sprachZiel()); return setZuhoeren('spricht') }
    if (m.art === 'erkennt') return setZuhoeren('erkennt')
    const zl = ziele.get(m.nr) ?? null
    ziele.delete(m.nr)
    if (m.art === 'fehler') { if (!m.nr) zuhoerenAus(); melde(m.text ?? '') }
    else if (m.befehl) aktion.current(m.befehl.aktion, m.befehl.name, { ziel: zl, frei: !m.befehl.rufwort })
    else if (m.text) tippe(zl, m.text, true)
    // Solange schon der nächste Satz läuft, bleibt dessen Anzeige stehen.
    if (!ziele.size && hoerer.current) setZuhoeren('hoert')
  }

  const anheften = () => {
    if (aktiveSitzung && aktiveSitzung.zustand !== 'beendet') setHaft(aktiveSitzung)
    else melde(t('ui.diktat.keinZiel'))
  }

  /**
   * Aktion aus Fernbedienung, Sprachbefehl oder Tastatur. Der Name ist eine Kennung aus der festen Liste. Ein
   * gesprochener Befehl bringt sein Ziel mit; `frei` heißt: beim Zuhören und ohne Rufwort gesprochen.
   */
  aktion.current = (a, name, o = {}) => {
    const sid = stand.current.aktivS
    const kreis = <T,>(liste: T[], i: number, d: number): T | undefined => (liste.length ? liste[(i + d + liste.length) % liste.length] : undefined)
    const sichtbare = laufende.filter((s) => !versteckt.includes(s.id))
    const norm = (s: string) => s.toLowerCase().replace(/&/g, 'und').replace(/[^a-z0-9äöüß]+/g, '')
    const feld = o.ziel && 'feld' in o.ziel && o.ziel.feld.isConnected ? o.ziel.feld : null
    const ans = o.ziel && 'ansicht' in o.ziel ? o.ziel : null
    const an = o.ziel ? ('sid' in o.ziel ? o.ziel.sid : null) : sprachSitzung()?.id ?? null
    /** Tippt in die Session, sofern sie es annimmt. */
    const in_ = (daten: string, was: string) => { if (an) void sprich(an, daten, was, { trotzdem: !o.frei }); else melde(t('ui.diktat.keinZiel')) }
    switch (a) {
      case 'diktat': if (hoerer.current) zuhoerenAus(); else if (aufnahme.current) aufnahme.current.rec.stop(); else if (diktat === 'aus') void diktatStart(); break
      case 'zuhoeren': if (hoerer.current) zuhoerenAus(); else { aufnahme.current?.rec.stop(); void zuhoerenAn() } break
      case 'zuhoeren-an': void zuhoerenAn(); break
      case 'zuhoeren-aus': if (hoerer.current) zuhoerenAus(); break
      case 'anheften': if (haft) setHaft(null); else anheften(); break
      case 'haft-an': anheften(); break
      case 'haft-aus': setHaft(null); break
      case 'stille': void ruf('schweigen'); break
      case 'senden': if (feld || ans) melde(t('ui.befehl.nurSitzung')); else in_('\r', name ?? t('ui.befehl.senden')); break
      case 'abbrechen':
        if (aufnahme.current) { aufnahme.current.rec.onstop = null; aufnahme.current.rec.stop(); aufnahme.current.strom.getTracks().forEach((spur) => spur.stop()); aufnahme.current = null; setDiktat('aus') }
        else if (feld) { feld.select(); insFeld(feld, '') }
        else if (ans) anAnsicht(ans, { art: 'leeren' })
        else in_('\x15', t('ui.befehl.leeren'))
        break
      case 'neue-zeile':
        if (feld) { if (feld instanceof HTMLTextAreaElement) insFeld(feld, '\n') }
        else if (ans) anAnsicht(ans, { art: 'zeile' })
        else in_('\n', t('ui.befehl.zeile'))
        break
      case 'kopieren': void fenster('kopieren'); break
      case 'einfuegen':
        // Die Zwischenablage geht nie von selbst in eine Seite (R-96, V10): sie wird dafür nicht einmal gelesen.
        if (ans) { melde(t('ui.diktat.keineAblageInSeite')); break }
        void versuche(() => fenster<string>('ablageText')).then(async (text) => {
          if (!text) return
          if (feld) insFeld(feld, text)
          else if (an && await sprich(an, '', text.slice(0, 80), { trotzdem: !o.frei })) T.einfuegen(an, text)
        })
        break
      case 'session-vor': case 'session-zurueck': { const n = kreis(sichtbare, sichtbare.findIndex((s) => s.id === sid), a === 'session-vor' ? 1 : -1); if (n) setAktivS(n.id); break }
      case 'session': {
        const s = norm(name ?? '') ? laufende.find((x) => norm(x.titel).includes(norm(name ?? ''))) : undefined
        if (s) { setVersteckt((v) => v.filter((x) => x !== s.id)); waehleSitzung(s.id) } else melde(t('ui.befehl.keineSitzung', { name: name ?? '' }))
        break
      }
      case 'reiter-vor': case 'reiter-zurueck': { const n = kreis(reiter, reiter.findIndex((r) => r.key === aktivR), a === 'reiter-vor' ? 1 : -1); if (n) setAktivR(n.key); break }
      // Geblättert wird, was zu sehen ist, auch wenn eine andere Session angeheftet ist.
      case 'hoch': case 'runter': case 'ganz-hoch': case 'ganz-runter': {
        const auf = a.endsWith('hoch')
        const ganz = a.startsWith('ganz')
        if (sicht === 'rechts' && aktivR) { try { void ansichten.get(aktivR)?.executeJavaScript(ganz ? `scrollTo(0, ${auf ? 0 : 'document.documentElement.scrollHeight'})` : `scrollBy(0, ${auf ? '-' : ''}innerHeight * 0.8)`) } catch { /* lädt noch */ } }
        else if (sid) deck.eingabe(sid, ganz ? (auf ? '\x1b[1;5H' : '\x1b[1;5F') : auf ? '\x1b[5~' : '\x1b[6~')
        break
      }
      case 'eingang': setEingangOffen(true); break
      case 'projekt': {
        const p = z?.projekte.find((x) => norm(x.name).includes(norm(name ?? '')))
        if (p) void waehleProjekt(p.id); else melde(t('ui.befehl.keinProjekt', { name: name ?? '' }))
        break
      }
      case 'unbekannt': melde(t('ui.befehl.unverstanden', { name: name ?? '' })); break
      default: if (a === null && name) melde(t('ui.befehl.tasteFrei', { name }))
    }
  }

  /** Was die Palette ohne Suche anbietet: Befehle, dazu Sessions und Artefakte des offenen Projekts. */
  const paletteFest = (): Eintrag[] => {
    const e: Eintrag[] = []
    if (raum) {
      const pid = raum.projekt.id
      for (const s of raum.sitzungen.filter((x) => x.zustand !== 'beendet')) e.push({ titel: s.titel, neben: t('ui.art.sitzung'), aktion: () => { setVersteckt((v) => v.filter((x) => x !== s.id)); setAktivS(s.id) } })
      for (const a of raum.artefakte) e.push({ titel: a.titel, neben: t('ui.art.artefakt'), aktion: () => oeffneArtefakt(a) })
      for (const c of clisDa) e.push({ titel: t('ui.palette.neueSitzungCli', { name: c.name }), neben: t('ui.palette.befehl'), aktion: () => void starteSitzung({ projektId: pid, cli: c.id }) })
      e.push({ titel: t('ui.palette.neueSitzung'), neben: t('ui.palette.befehl'), aktion: () => setDialog({ art: 'sitzung' }) })
      e.push({ titel: t('ui.terminalOhneCli'), neben: t('ui.palette.befehl'), aktion: () => void starteSitzung({ projektId: pid, art: 'terminal' }) })
      e.push({ titel: t('ui.palette.neuesArtefakt'), neben: t('ui.palette.befehl'), aktion: () => setDialog({ art: 'artefakt' }) })
      e.push({ titel: t('ui.leererReiter'), neben: t('ui.palette.befehl'), aktion: () => oeffneAdresse('about:blank') })
      e.push({ titel: t('ui.palette.verlauf'), neben: t('ui.palette.befehl'), aktion: () => oeffneVerlauf(pid) })
      e.push({ titel: t('ui.palette.sichtLinks'), neben: t('ui.palette.befehl'), aktion: () => setSicht('links') })
      e.push({ titel: t('ui.palette.sichtBeide'), neben: t('ui.palette.befehl'), aktion: () => setSicht('beide') })
      e.push({ titel: t('ui.palette.sichtRechts'), neben: t('ui.palette.befehl'), aktion: () => setSicht('rechts') })
    }
    e.push({ titel: t('ui.projektAusVorlage'), neben: t('ui.palette.befehl'), aktion: () => setDialog({ art: 'projekt-neu' }) })
    e.push({ titel: t('ui.palette.diktat'), neben: t('ui.palette.befehlDiktat'), aktion: () => aktion.current('diktat') })
    e.push({ titel: t('ui.palette.zuhoeren'), neben: t('ui.palette.befehlZuhoeren'), aktion: () => aktion.current('zuhoeren') })
    if (haft || aktiveSitzung) e.push({ titel: haft ? t('ui.palette.loesen', { titel: haft.titel }) : t('ui.palette.anheften'), neben: t('ui.palette.befehl'), aktion: () => aktion.current('anheften') })
    e.push({ titel: t('ui.palette.eingang'), neben: t('ui.palette.befehl'), aktion: () => setEingangOffen(true) })
    e.push({ titel: t('ui.hilfe'), neben: t('ui.palette.befehl'), aktion: () => oeffneHilfe() })
    e.push({ titel: t('ui.einstellungen'), neben: t('ui.palette.befehl'), aktion: () => setDialog({ art: 'einstellungen' }) })
    return e
  }
  const waehleTreffer = async (tr: Treffer) => {
    if (!await waehleProjekt(tr.projektId)) return
    if (tr.art === 'projekt') return
    if (tr.art === 'sitzung') { setVersteckt((v) => v.filter((x) => x !== tr.kennung)); setAktivS(tr.kennung); return }
    if (tr.art === 'rueckmeldung') return oeffneVerlauf(tr.projektId, tr.artefakt)
    const rr = await versuche(() => ruf<Raum>('projektOeffnen', tr.projektId))
    const art = rr?.artefakte.find((x) => x.id === tr.artefakt)
    if (art && stand.current.raum?.projekt.id === tr.projektId) oeffneArtefakt(art, tr.ref)
  }

  const linksBreite = sicht === 'links' ? '100%' : sicht === 'rechts' ? '0' : `${teilung * 100}%`
  const ziehen = (e: MouseEvent) => {
    e.preventDefault()
    const buehne = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
    setZieht(true)
    const bewegt = (ev: MouseEvent) => setTeilung(Math.min(0.8, Math.max(0.2, (ev.clientX - buehne.left) / buehne.width)))
    const los = () => { setZieht(false); window.removeEventListener('mousemove', bewegt); window.removeEventListener('mouseup', los) }
    window.addEventListener('mousemove', bewegt)
    window.addEventListener('mouseup', los)
  }

  return (
    <>
      {NUR_ARTEFAKTE ? <ArtefaktKopf projekt={raum ? (raum.rechner ? `${raum.projekt.name} · ${raum.rechner}` : raum.projekt.name) : ''} angedockt={aus.angedockt} zurueck={aus.zurueck} wechseln={aus.wechseln} worte={kopfWorte} kopfEl={kopfEl}
        klappe={<Klappe an={kopfBeschriftet} um={() => { setKopfBeschriftet(!kopfBeschriftet); void ruf('einstellen', { kopfBeschriftet: !kopfBeschriftet }) }} />} /> : <div class={`kopf${kopfWorte ? ' beschriftet' : ''}`} ref={kopfEl}>
        <span class="marke">Coop <i>Deck</i></span>
        <button class="knopf flach" title={t('ui.kopf.leisteTitel')} aria-label={leisteZu ? t('ui.kopf.projekteZeigen') : t('ui.kopf.projekteAusblenden')} onClick={() => setLeisteZu(!leisteZu)}><I n="sidebar" /><span class="wort">{leisteZu ? t('ui.kopf.projekteZeigen') : t('ui.kopf.projekteAusblenden')}</span></button>
        <span class="projektname">{raum ? (fernName ? `${raum.projekt.name} · ${fernName}` : raum.projekt.name) : ''}</span>
        <span class="frei" />
        <Klappe an={kopfBeschriftet} um={() => { setKopfBeschriftet(!kopfBeschriftet); void ruf('einstellen', { kopfBeschriftet: !kopfBeschriftet }) }} />
        <span class="gruppe" title={t('ui.kopf.bereicheTitel')}>
          {aus.geloest ? <FensterSicht hier="haupt" zurueck={aus.zurueck} wechseln={aus.wechseln} /> : (['links', 'beide', 'rechts'] as Sicht[]).map((s) => <button class={`knopf${sicht === s ? ' an' : ''}`} title={t(`ui.sicht.${s}`)} onClick={() => setSicht(s)}><I n={s === 'links' ? 'view-left' : s === 'beide' ? 'view-both' : 'view-right'} /><span class="wort">{t(`ui.sicht.${s}`)}</span></button>)}
        </span>
        <button class={`knopf${eingangOffen ? ' an' : ''}`} title={t('ui.eingang')} onClick={() => setEingangOffen(!eingangOffen)}><I n="bell" /><span class="wort">{t('ui.eingang')}</span>{dringend ? <span class="zaehler">{dringend}</span> : null}</button>
        <button class="knopf" title={t(gestaltung === 'bluecollar' ? 'ui.thema.wechselnSchlicht' : 'ui.thema.wechseln')} onClick={() => { const reihe = themen(gestaltung); const neu = reihe[(reihe.indexOf(thema) + 1) % reihe.length]; setThema(neu); void ruf('einstellen', { thema: neu }) }}><I n={thema === 'hell' ? 'sun' : 'moon'} /><span class="wort">{t(thema === 'hell' ? 'ui.thema.tag' : thema === 'daemmer' ? 'ui.thema.daemmer' : thema === 'glut' ? 'ui.thema.glut' : thema === 'tauchgang' ? 'ui.thema.tauchgang' : 'ui.thema.nacht')}</span></button>
        <button class={`knopf mikro ${diktat}`} title={t('ui.diktat.titel', { ziel: zielName(aufnahme.current?.feld ?? sprachZiel()) })} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('diktat')}>
          <I n={diktat === 'nimmt' ? 'stop' : diktat === 'erkennt' ? 'clock' : 'mic'} /><span class="wort">{diktat === 'nimmt' ? t('ui.diktat.aufnahme', { ziel: zielName(aufnahme.current?.feld ?? sprachZiel()) }) : diktat === 'erkennt' ? t('ui.diktat.erkennt') : t('ui.diktat')}</span>
        </button>
        <button class={`knopf mikro zuhoeren ${zuhoeren === 'spricht' ? 'nimmt' : zuhoeren === 'erkennt' ? 'erkennt' : zuhoeren === 'aus' ? '' : 'an'}`} aria-pressed={zuhoeren !== 'aus'} title={t(zuhoeren === 'aus' ? 'ui.zuhoeren.titel' : 'ui.zuhoeren.titelAn')} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('zuhoeren')}>
          <I n={zuhoeren === 'aus' ? 'mic' : zuhoeren === 'erkennt' || zuhoeren === 'laedt' ? 'clock' : 'stop'} /><span>{t(`ui.zuhoeren.${zuhoeren}`)}</span>
        </button>
        {/* Solange das Mikrofon offen ist oder eine Session angeheftet, steht das Ziel sichtbar da; ein Klick heftet an oder löst. */}
        {(zuhoeren !== 'aus' || haft) && <button class={`knopf sprachziel${haft ? ' an' : ''}`} title={haft ? t('ui.haft.loesen', { titel: haft.titel }) : t('ui.haft.anheften')} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('anheften')}><I n={haft ? 'target' : 'arrow-right'} /><span class="name">{(() => { const zl = sprachZiel(); return zl && 'titel' in zl ? zl.titel : zielName(zl) })()}</span></button>}
        <button class="knopf" title={t('ui.suchen.titel')} onClick={() => setPalette(true)}><I n="search" /><span class="wort">{t('ui.suchen')}</span></button>
        <Lokal lage={() => { const st = stand.current; const s = st.raum?.sitzungen.find((y) => y.id === st.aktivS); const r = st.reiter.find((y) => y.key === st.aktivR); return { projekt: st.raum?.projekt.name, pfad: st.raum ? `${st.raum.rechner ? `${st.raum.rechner}:` : ''}${st.raum.projekt.pfad}` : undefined, sitzung: s ? `${s.titel} (${s.cli ?? s.art}, ${s.zustand})` : undefined, reiter: r ? `${r.titel} (${r.art})` : undefined, sicht } }} diktat={() => aktion.current('diktat')} diktatLaeuft={diktat !== 'aus'} melde={setMeldung} />
        <button class="knopf" title={t('ui.hilfe.titel')} onClick={() => oeffneHilfe()}><I n="help" /><span class="wort">{t('ui.hilfe')}</span></button>
        <button class="knopf" title={t('ui.einstellungen')} onClick={() => setDialog({ art: 'einstellungen' })}><I n="sliders" /><span class="wort">{t('ui.einstellungen')}</span></button>
      </div>}

      <div class="buehne">
        {!leisteZu && !NUR_ARTEFAKTE && (
          <aside class="leiste">
            <header>
              <input class="feld" placeholder={t('ui.leiste.suchen')} value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} />
            </header>
            <div class="liste">
              {mitSessions.length > 0 && <div class="abschnitt">{t('ui.leiste.laufend')}</div>}
              {mitSessions.map((p) => projektZeile(p))}
              {favoriten.length + fernFavoriten.length > 0 && <div class="abschnitt">{t('ui.leiste.favoriten')}</div>}
              {favoriten.map((p) => projektZeile(p))}
              {fernFavoriten.map((p) => projektZeile(p, true))}
              {sucht
                ? <>{uebrige.length > 0 && <div class="abschnitt">{t('ui.leiste.treffer')}</div>}{uebrige.map((p) => projektZeile(p))}</>
                : (
                  <>
                    {(uebrige.length > 0 || ausgeblendete.length > 0) && (
                      <button class="abschnitt klappe" aria-expanded={alleOffen} onClick={() => { setAlleOffen(!alleOffen); void ruf('einstellen', { alleProjekteOffen: !alleOffen }) }}>
                        <span class="pfeil">{alleOffen ? '▾' : '▸'}</span>{t('ui.leiste.alle', { n: uebrige.length })}
                      </button>
                    )}
                    {alleOffen && uebrige.map((p) => projektZeile(p))}
                    {alleOffen && ausgeblendete.length > 0 && (
                      <button class="abschnitt klappe leise" aria-expanded={ausgeblendetOffen} onClick={() => setAusgeblendetOffen(!ausgeblendetOffen)}>
                        <span class="pfeil">{ausgeblendetOffen ? '▾' : '▸'}</span>{t('ui.leiste.ausgeblendet', { n: ausgeblendete.length })}
                      </button>
                    )}
                    {alleOffen && ausgeblendetOffen && ausgeblendete.map((p) => projektZeile(p))}
                  </>
                )}
              {/* Projekte anderer Rechner (R-62), je Rechner ein Abschnitt; ein getrennter behält ruhig seine letzte Liste. */}
              {fern.rechner.map((r) => {
                const liste = fernPassend.filter((p) => p.rechner === r.name)
                if (sucht && !liste.length) return null
                return (
                  <>
                    <div class="abschnitt fern" title={t('ui.fern.rechnerTitel', { name: r.anzeige && r.anzeige !== r.name ? `${r.name} (${r.anzeige})` : r.name })}>
                      {r.name}{r.zustand !== 'verbunden' && <span class="lage"> · {t(`fern.zustand.${r.zustand}` as Schluessel)}</span>}
                      {/* Verträglich, aber ein anderer Stand (R-75): nur ein ruhiger Hinweis, die Fassungen im Titel. */}
                      {r.zustand === 'verbunden' && r.fassung && r.fassung.dort !== r.fassung.hier && <span class="lage" title={t('ui.fern.fassungTitel', r.fassung)}> · {t('ui.fern.fassungAnders')}</span>}
                      {r.zustand === 'gestoert' && r.neustart && <button class="neustart" title={t('einst.rechner.kernNeuTitel')} onClick={() => void kernNeuDort(r)}>{t('ui.fern.kernNeu')}</button>}
                    </div>
                    {liste.map((p) => projektZeile(p))}
                    {!liste.length && <div class="abschnitt leise fern-leer">{t('ui.fern.keineProjekte')}</div>}
                  </>
                )
              })}
              {!passend.length && !fernPassend.length && !fernFavoriten.length && <div class="abschnitt">{t('ui.leiste.nichts')}</div>}
            </div>
            <footer>
              <button class="knopf" onClick={async () => { const o = await fenster<string | null>('projektOrdnerWaehlen'); const p = o ? await ruf<Projekt | null>('projektHinzufuegen', o) : null; if (p) { setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); void waehleProjekt(p.id) } }}><I n="folder" />{t('ui.verzeichnisHinzufuegen')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'projekt-neu' })}><I n="plus" />{t('ui.neuesProjekt')}</button>
            </footer>
          </aside>
        )}

        {!raum ? (
          <div class="bereich" style={{ flex: 1 }}><div class="inhalt"><div class="leer">
            <h2>{z.projekte.length ? t('ui.leer.waehle') : t('ui.leer.keinProjekt')}</h2>
            <p>{z.projekte.length ? t('ui.leer.waehleText') : t('ui.leer.keinProjektText')}</p>
            {!z.projekte.length && <div class="reihe">
              <button class="knopf haupt" onClick={async () => { const o = await fenster<string | null>('projektOrdnerWaehlen'); const p = o ? await ruf<Projekt | null>('projektHinzufuegen', o) : null; if (p) { setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); void waehleProjekt(p.id) } }}><I n="folder" />{t('ui.verzeichnisHinzufuegen')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'projekt-neu' })}><I n="plus" />{t('ui.neuesProjekt')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'einstellungen' })}>{t('ui.einstellungen')}</button>
            </div>}
          </div></div></div>
        ) : (
          <div class="arbeitsflaeche">
            {!NUR_ARTEFAKTE && <section class="bereich" style={{ width: linksBreite, flex: sicht === 'links' ? 1 : 'none', display: sicht === 'rechts' ? 'none' : 'flex' }}>
              <Leiste aktiv={aktivS} menue={menueBei} listeTitel={t('ui.leiste.alleSitzungen')}
                liste={() => reiterS.map((s) => ({ titel: `${s.id === aktivS ? '▸ ' : ''}${s.titel}`, neben: `${t(`ui.leiste.zustand.${led(s)}` as Schluessel)}${s.rechner ? ` · ${s.rechner}` : ''}`, aktion: () => waehleSitzung(s.id) }))}
                plus={<button class="knopf plus icon" title={t('ui.sitzung.plusTitel')} aria-label={t('ui.sitzung.plusTitel')} onClick={sitzungsMenue}><I n="plus" /></button>}>
                {reiterS.map((s) => (
                  <div class={`reiter${s.id === aktivS ? ' aktiv' : ''}`} role="tab" tabIndex={0} title={`${s.titel}${s.zweck ? ` — ${s.zweck}` : ''}${s.cli ? ` · ${s.cli}` : ''}${s.rechner ? ` · ${t('ui.fern.aufRechner', { name: s.rechner })}` : ''}${s.frei ? ` · ${t('ui.sitzung.frei')}` : ''} · ${t('ui.sitzung.benennen')}`} onClick={() => waehleSitzung(s.id)} onDblClick={() => { offenesFeld.current = s.id; setBenenne(s.id) }}>
                    <span class={`led ${led(s)}`} />
                    {benenne === s.id
                      ? <input class="feld name" size={Math.max(8, s.titel.length)} maxLength={60} value={s.titel} title={t('ui.sitzung.benennenFeld')} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select() } }}
                          onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') benannt(s, (e.target as HTMLInputElement).value); if (e.key === 'Escape') benannt(s, null) }}
                          onBlur={(e) => benannt(s, (e.target as HTMLInputElement).value)} />
                      : <span class="titel">{s.titel}</span>}
                    {s.rechner ? <span class="art" title={t('ui.fern.aufRechner', { name: s.rechner })}>{s.rechner}</span> : null}
                    {/* Das Thema der Session hat Vorrang; CLI und „ohne Rückfragen“ stehen im Tooltip, Letzteres zusätzlich als Zeichen. */}
                    {s.frei ? <span class="frei-zeichen" title={t('ui.sitzung.freiTitel')} aria-label={t('ui.sitzung.frei')}><I n="status-warning" /></span> : null}
                    {haft?.id === s.id ? <button class="haft-zeichen" title={t('ui.haft.loesen', { titel: s.titel })} aria-label={t('ui.haft.loesen', { titel: s.titel })} onClick={(e) => { e.stopPropagation(); setHaft(null) }}><I n="target" /></button> : null}
                    {s.schlange ? <span class="zaehler" title={t('ui.sitzung.schlangeTitel')}>{s.schlange}</span> : null}
                    <button class="zu" title={s.zustand === 'beendet' ? t('ui.sitzung.ausLeiste') : t('ui.sitzung.beenden')} onClick={(e) => {
                      e.stopPropagation()
                      if (s.zustand === 'beendet') { setVersteckt((v) => [...v, s.id]); if (aktivS === s.id) setAktivS(laufende.at(-1)?.id ?? null) }
                      else setDialog({ art: 'beenden', sitzung: s })
                    }} aria-label={s.zustand === 'beendet' ? t('ui.sitzung.ausLeiste') : t('ui.sitzung.beenden')}><I n="close" /></button>
                  </div>
                ))}
              </Leiste>
              {fernGetrennt && (
                <div class="band"><span class="wer">{raum.rechner}</span><span class="was">{t('ui.fern.terminalGetrennt')}</span>
                  {fernLage?.zustand === 'gestoert' && fernLage.neustart && <button class="knopf" style={{ flex: 'none' }} title={t('einst.rechner.kernNeuTitel')} onClick={() => void kernNeuDort(fernLage)}>{t('einst.rechner.kernNeu')}</button>}
                </div>
              )}
              <div class="inhalt">
                <WebSitzungen liste={webOffen} aktiv={aktiveSitzung?.art === 'web' && aktiveSitzung.zustand !== 'beendet' ? aktiveSitzung.id : null} zieht={zieht || !!menue || !!dialog || eingangOffen} />
                {aktiveSitzung && aktiveSitzung.zustand !== 'beendet' && aktiveSitzung.art !== 'web' && <TerminalFlaeche key={aktiveSitzung.id} sid={aktiveSitzung.id} projektId={raum.projekt.id} fern={raum.rechner} eingefroren={fernGetrennt} sichtbar={sicht !== 'rechts'} melde={meldeRuhig} />}
                {(!aktiveSitzung || aktiveSitzung.zustand === 'beendet') && (() => {
                  // Ein Werkzeug zum Benutzen (R-101): dieselben Knöpfe, ein Satz zur Entwicklungs-Heimat und der Weg dorthin.
                  const hier = raum.nurNutzen ? z.projekte.find((x) => x.id === raum.projekt.id) : undefined
                  const dort = werkzeugDort(hier)
                  return (
                    <div class="leer">
                      <h2>{t(raum.nurNutzen ? 'ui.werkzeug.nurNutzen' : 'ui.sitzung.keine')}</h2>
                      <p>{raum.nurNutzen ? t('ui.werkzeug.nurNutzenText', { name: hier?.heimat?.heimatName ?? '' }) : t('ui.sitzung.keineText')}</p>
                      <div class="reihe">
                        {clisDa.map((c) => <button class={`knopf${c.id === raum.projekt.cli ? ' haupt' : ''}`} onClick={() => void starteSitzung({ projektId: raum.projekt.id, cli: c.id })}>{t('ui.sitzung.starten', { name: c.name })}</button>)}
                        {!raum.rechner && Object.values(WEB_VORLAGEN).map((v) => <button class="knopf" title={t('ui.sitzung.webStartenHilfe', { name: v.name })} onClick={() => void starteSitzung({ projektId: raum.projekt.id, art: 'web', vorlage: v.id })}>{t('ui.sitzung.starten', { name: v.name })}</button>)}
                        {!clisDa.length && <p>{t('ui.sitzung.keineCli')}</p>}
                        {dort && <button class="knopf" title={t('ui.werkzeug.dortOeffnenHilfe')} onClick={() => void waehleProjekt(dort.id)}>{t('ui.werkzeug.dortOeffnen', { name: dort.rechner ?? '' })}</button>}
                      </div>
                    </div>
                  )
                })()}
              </div>
            </section>}

            {sicht === 'beide' && <div class="teiler raster" onMouseDown={ziehen} title={t('ui.teiler')} />}

            {!aus.geloest && <section class="bereich" style={{ flex: 1, display: sicht === 'links' ? 'none' : 'flex' }}>
              <Leiste aktiv={aktivR} menue={menueBei} listeTitel={t('ui.leiste.alleReiter')}
                liste={() => reiter.map((r) => ({ titel: `${r.key === aktivR ? '▸ ' : ''}${r.titel}`, neben: t(`ui.leiste.art.${r.art}` as Schluessel), aktion: () => setAktivR(r.key) }))}
                plus={<>
                  {(() => { const db = raum.artefakte.find((a) => a.typ === 'dateien'); const offen = db && reiter.find((r) => r.key === artKey(raum.projekt.id, db.id))?.offen; const titel = offen ? t('ui.reiter.dateienOffen', { name: offen }) : t('ui.reiter.dateienTitel'); return db ? <button class={`knopf dateien icon${aktivR === artKey(raum.projekt.id, db.id) ? ' an' : ''}`} title={titel} aria-label={titel} onClick={() => oeffneArtefakt(db)}><I n="folder" /></button> : null })()}
                  <button class="knopf plus icon" title={t('ui.reiter.plusTitel')} aria-label={t('ui.reiter.plusTitel')} onClick={artefaktMenue}><I n="plus" /></button>
                  {NUR_ARTEFAKTE ? null : <button class="knopf loesen icon" title={t('ui.ausklinken.loesenTitel')} aria-label={t('ui.ausklinken.loesenTitel')} onClick={() => void aus.loesen({ pid: raum.projekt.id, reiter, aktivNr: reiter.findIndex((r) => r.key === aktivR) }, async () => { const l = layoutJetzt(); if (l) await ruf('layoutSpeichern', raum.projekt.id, l) })}><I n="external" /></button>}
                </>}>
                {reiter.map((r) => (
                  <div class={`reiter${r.key === aktivR ? ' aktiv' : ''}`} role="tab" tabIndex={0} title={r.titel} onClick={() => setAktivR(r.key)}>
                    <span class="titel">{r.titel}</span>
                    {(marken[r.key]?.length ?? 0) > 0 && <span class="zaehler">{marken[r.key].length}</span>}
                    <button class="zu" title={t('ui.reiter.schliessen')} aria-label={t('ui.reiter.schliessen')} onClick={(e) => { e.stopPropagation(); schliesseReiter(r.key) }}><I n="close" /></button>
                  </div>
                ))}
              </Leiste>
              {aktiverReiter && (
                <div class={`werkzeugleiste${leisteWorte ? ' beschriftet' : ''}`} ref={leisteEl}>
                  <span class="gruppe">
                    <button class="knopf icon" title={t('ui.reiter.zurueck')} aria-label={t('ui.reiter.zurueck')} onClick={() => ansichten.get(aktivR!)?.goBack()}><I n="arrow-left" /></button>
                    <button class="knopf icon" title={t('ui.reiter.vor')} aria-label={t('ui.reiter.vor')} onClick={() => ansichten.get(aktivR!)?.goForward()}><I n="arrow-right" /></button>
                    <button class="knopf icon" title={t('ui.reiter.neuLaden')} aria-label={t('ui.reiter.neuLaden')} onClick={() => ansichten.get(aktivR!)?.reload()}><I n="refresh" /></button>
                  </span>
                  <input class="feld adresse" value={adresse} spellcheck={false} placeholder={t('ui.reiter.adresse')}
                    onInput={(e) => setAdresse((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      const zt = adresse.trim()
                      if (/^https?:\/\//i.test(zt) && aktiverReiter.art === 'web') ansichten.get(aktivR!)?.loadURL(zt)
                      else void oeffneZiel(zt)
                    }} />
                  <Klappe an={leisteBeschriftet} um={() => { setLeisteBeschriftet(!leisteBeschriftet); void ruf('einstellen', { leisteBeschriftet: !leisteBeschriftet }) }} />
                  <span class="gruppe">
                    {WERKZEUGE.map(([id, name, hilfe]) => <button class={`knopf${werkzeug === id ? ' an' : ''}`} title={t(hilfe)} onClick={() => { setWerkzeug(werkzeug === id ? null : id); setRueckOffen(true) }}><I n={WERKZEUG_ICON[id] ?? 'edit'} /><span class="wort">{t(name)}</span></button>)}
                  </span>
                  {aktiverReiter.art === 'artefakt' && aktiveSitzung && (() => {
                    const an = verkn[aktiveSitzung.id]?.artefakt === aktiverReiter.id
                    return <button class={`knopf${an ? ' an' : ''}`} title={t(an ? 'ui.verkn.loesenHilfe' : 'ui.verkn.hilfe', { sitzung: aktiveSitzung.titel })} onClick={() => (an ? loese(aktiveSitzung.id) : void verknuepfe(aktivR!))}><I n="link" /><span class="wort">{t(an ? 'ui.verkn.an' : 'ui.verkn.knopf')}</span></button>
                  })()}
                  <button class="knopf" title={t('ui.verlauf.titel')} onClick={() => oeffneVerlauf(raum.projekt.id, aktiverReiter.art === 'artefakt' ? aktiverReiter.id ?? '' : '', aktiverReiter.art === 'artefakt' ? t('ui.verlauf.von', { titel: aktiverReiter.titel }) : t('ui.verlauf'))}><I n="clock" /><span class="wort">{t('ui.verlauf')}</span></button>
                  <button class={`knopf${rueckOffen ? ' an' : ''}`} title={t('ui.rueckmeldung')} onClick={() => setRueckOffen(!rueckOffen)}><I n="send" /><span class="wort">{t('ui.rueckmeldung')}</span>{aktuelleMarken.length ? <span class="zaehler">{aktuelleMarken.length}</span> : null}</button>
                </div>
              )}
              {hinweise.map((h) => {
                const art = raum.artefakte.find((a) => a.id === h.artefakt)
                const von = h.von.startsWith('artefakt:') ? t('ui.band.vomArtefakt', { titel: art?.titel ?? '' }) : raum.sitzungen.find((s) => s.id === h.von)?.titel ?? t('ui.band.agent')
                const weg = () => { setHinweise((hs) => hs.filter((x) => x.id !== h.id)); if (!h.id.startsWith('k-')) void ruf('hinweisGesehen', raum.projekt.id, h.id) }
                return (
                  <div class="band">
                    <span class="wer">{von}</span><span class="was">{h.text}</span>
                    {(art || h.ref) && <button class="knopf" onClick={() => { if (art) oeffneArtefakt(art, h.ref); else if (h.ref && aktivR) springe(aktivR, h.ref); weg() }}>{t('ui.band.ansehen')}</button>}
                    <button class="knopf flach" onClick={weg}>{t('ui.schliessen')}</button>
                  </div>
                )
              })}
              <div class="inhalt">
                <Ansichten reiter={reiter} aktiv={aktivR} zieht={zieht || !!menue || !!dialog || eingangOffen} />
                {!reiter.length && (
                  <div class="leer">
                    <h2>{raum.artefakte.length ? t('ui.reiter.keiner') : t('ui.reiter.keineArtefakte')}</h2>
                    <p>{t('ui.reiter.leerText')}</p>
                    <div class="reihe">
                      {raum.artefakte.slice(0, 4).map((a) => <button class="knopf" onClick={() => oeffneArtefakt(a)}>{a.titel}</button>)}
                      <button class="knopf haupt" onClick={() => setDialog({ art: 'artefakt' })}>{t('ui.artefaktAnlegen')}</button>
                      <button class="knopf" onClick={() => oeffneAdresse('about:blank')}>{t('ui.reiter.adresseOeffnen')}</button>
                    </div>
                  </div>
                )}
              </div>
              {rueckOffen && aktiverReiter && (
                <div class="rueck">
                  <header>
                    <h3>{t('ui.rueck.zu', { titel: aktiverReiter.titel })}</h3>
                    <button class="knopf flach" onClick={() => { ansichten.get(aktivR!)?.send('coop-leeren'); setMarken((m) => ({ ...m, [aktivR!]: [] })); bildWeg(aktivR!) }}>{t('ui.rueck.leeren')}</button>
                    <button class="knopf flach" onClick={() => { setRueckOffen(false); setWerkzeug(null) }}>{t('ui.rueck.zuklappen')}</button>
                  </header>
                  <div class="rumpf">
                    {!aktuelleMarken.length && <span class="leise">{t('ui.rueck.anleitung')}</span>}
                    {aktuelleMarken.map((m) => (
                      <div class="marke-zeile">
                        <span class="nr">{m.nr}</span>
                        <div>
                          <input class="feld" data-marke={m.nr} placeholder={t('ui.rueck.markeFrage')} value={m.text}
                            onInput={(e) => { const v = (e.target as HTMLInputElement).value; setMarken((mm) => ({ ...mm, [aktivR!]: mm[aktivR!].map((x) => (x.nr === m.nr ? { ...x, text: v } : x)) })); setVorschau(null) }}
                            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void sende() }} />
                          <div class="bezug">{bezugKurz(m)}</div>
                        </div>
                        <button class="knopf flach icon" title={t('ui.rueck.markeWeg')} aria-label={t('ui.rueck.markeWeg')} onClick={() => entferneMarke(m.nr)}><I n="close" /></button>
                      </div>
                    ))}
                    {seitenBilder[aktivR!] && (
                      <div class="marke-zeile">
                        <span class="nr"><I n="frame" /></span>
                        <div><img class="seitenbild" src={seitenBilder[aktivR!]} alt="" /><div class="bezug">{t('ui.rueck.seitenbild')}</div></div>
                        <button class="knopf flach icon" title={t('ui.rueck.seitenbildWeg')} aria-label={t('ui.rueck.seitenbildWeg')} onClick={() => bildWeg(aktivR!)}><I n="close" /></button>
                      </div>
                    )}
                    <textarea class="feld" rows={2} placeholder={t('ui.rueck.notiz')} value={aktuelleNotiz}
                      onInput={(e) => { setNotizen((x) => ({ ...x, [aktivR!]: (e.target as HTMLTextAreaElement).value })); setVorschau(null) }}
                      onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void sende() }} />
                    {vorschau !== null && <div class="vorschau">{vorschau}</div>}
                  </div>
                  <footer>
                    <span class="leise">{t('ui.rueck.an')}</span>
                    <select class="feld" value={ziel} onChange={(e) => setZiel((e.target as HTMLSelectElement).value)}>
                      <option value="aktiv">{t('ui.rueck.zielAktiv')}{zielSitzung && ziel === 'aktiv' ? ` (${zielSitzung.titel})` : ''}</option>
                      {laufende.filter((s) => s.id !== aktivS).map((s) => <option value={s.id}>{s.titel}</option>)}
                      <option value="neu">{t('ui.rueck.zielNeu')}</option>
                    </select>
                    {zielSitzung && ziel !== 'neu' && zielSitzung.zustand === 'arbeitet' && <span class="leise">{t('ui.rueck.wartet')}</span>}
                    <span class="frei" />
                    <button class={`knopf${vorschau !== null ? ' an' : ''}`} onClick={() => void zeigeVorschau()}>{t('ui.rueck.vorschau')}</button>
                    <button class="knopf haupt" title={kuerzel('⌘↵')} onClick={() => void sende()}><I n="send" />{t('ui.rueck.senden')}</button>
                  </footer>
                </div>
              )}
            </section>}
          </div>
        )}
      </div>

      {!NUR_ARTEFAKTE && <div class="fuss">
        {raum && fernName ? (
          // Projekt eines anderen Rechners (R-62): Einstellungen, Dienste und Ordner gehören ihm; hier steht nur, was geht.
          <>
            <span class="leise">{t('ui.fern.fuss', { name: fernName })}</span>
            <span class="pfad mono" title={`${fernName}: ${raum.projekt.pfad}`}>{raum.projekt.pfad}</span>
            <span class="frei" />
            {raum.dienste.map((d) => (
              <button class={`dienst${d.aus ? ' deaktiviert' : ''}`} title={`${d.name}\n${t('ui.fern.dienstNurDort', { name: fernName })}`} onContextMenu={(e) => dienstMenue(e, d)} onClick={() => { if (d.laeuft && d.url) oeffneAdresse(d.url, d.name); else meldeRuhig(t('ui.fern.dienstNurDort', { name: fernName })) }}>
                <span class={`led ${fussLampe(d)}`} />{d.name}
              </button>
            ))}
            <button class="knopf" title={t('ui.dv.knopfTitel')} onClick={() => setDialog({ art: 'dienste' })}><I n="server" />{t('ui.dv.knopf')}</button>
            {aktiveSitzung?.schlange ? <button class="knopf" title={t('ui.fuss.schlangeTitel')} onClick={() => void versuche(() => ruf('jetztZustellen', aktiveSitzung.id))}>{t('ui.fuss.schlange', { n: aktiveSitzung.schlange })}</button> : null}
            {heimatKnopf()}
            <span class="leise">{t('ui.fern.einstellungenDort', { name: fernName })}</span>
          </>
        ) : raum ? (
          <>
            <button class="knopf" title={t('ui.pj.knopfTitel')} onClick={() => setDialog({ art: 'projekt' })}><I n="edit" />{t('ui.pj.knopf')}</button>
            {heimatKnopf()}
            <span class="pfad mono" title={raum.projekt.pfad}>{raum.projekt.pfad}</span>
            <span class="frei" />
            {raum.dienste.map((d) => (
              <button class={`dienst${d.aus ? ' deaktiviert' : d.gemeinsam ? (d.freigegeben ? ' gemeinsam' : ' unbestaetigt') : ''}`} title={`${d.url}\n${d.start}${d.aus ? `\n${t('ui.dv.z.aus')}` : d.gemeinsam ? `\n${t(d.freigegeben ? 'ui.fuss.dienstGemeinsam' : 'ui.fuss.dienstUnbestaetigt')}` : ''}`} onContextMenu={(e) => dienstMenue(e, d)} onClick={() => { if (d.aus || dienstZustand(d) === 'fehler' || (!d.laeuft && !d.start?.trim())) setDialog({ art: 'dienste', auswahl: d.name }); else if (d.gemeinsam && !d.freigegeben) setDialog({ art: 'dienst-start', dienst: d, projektId: raum.projekt.id }); else if (d.laeuft) oeffneAdresse(d.url, d.name); else if (d.freigegeben) void versuche(() => ruf('dienstStarten', raum.projekt.id, d.name, false)).then(() => auffrischen()); else setDialog({ art: 'dienst-start', dienst: d, projektId: raum.projekt.id }) }}>
                <span class={`led ${fussLampe(d)}`} />{d.name}
              </button>
            ))}
            <button class="knopf" title={t('ui.dv.knopfTitel')} onClick={() => setDialog({ art: 'dienste' })}><I n="server" />{t('ui.dv.knopf')}</button>
            {aktiveSitzung?.schlange ? <button class="knopf" title={t('ui.fuss.schlangeTitel')} onClick={() => void versuche(() => ruf('jetztZustellen', aktiveSitzung.id))}>{t('ui.fuss.schlange', { n: aktiveSitzung.schlange })}</button> : null}
            <span class="leise">{t('ui.fuss.beimOeffnen')}</span>
            <select class="feld" value={raum.projekt.autostart} onChange={(e) => { const v = (e.target as HTMLSelectElement).value as Projekt['autostart']; void ruf('projektAendern', raum.projekt.id, { autostart: v }); setRaum({ ...raum, projekt: { ...raum.projekt, autostart: v } }) }}>
              <option value="nein">{t('ui.fuss.autostart.nein')}</option><option value="neu">{t('ui.fuss.autostart.neu')}</option><option value="fortsetzen">{t('ui.fuss.autostart.fortsetzen')}</option>
            </select>
            <select class="feld" title={t('ui.fuss.cliTitel')} value={raum.projekt.cli} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; void ruf('projektAendern', raum.projekt.id, { cli: v }); setRaum({ ...raum, projekt: { ...raum.projekt, cli: v } }) }}>
              {z.clis.map((c: Cli) => <option value={c.id} disabled={!c.da}>{c.name}{c.da ? '' : t('ui.fuss.cliFehlt')}</option>)}
            </select>
          </>
        ) : <><span class="leise">{t('ui.fuss.keinProjekt')}</span><span class="frei" /></>}
        {z?.kern.rechner && <span class="leise" title={t('ui.fuss.rechnerTitel')}>{z.kern.rechner.name}</span>}
      </div>}

      {eingangOffen && (
        <div class="eingang">
          <header><h2>{t('ui.eingang')}</h2><button class="knopf flach" onClick={() => setEingangOffen(false)}><I n="close" />{t('ui.schliessen')}</button></header>
          <div class="rumpf">
            {!eingang.length && <div class="posten"><span class="leise">{t('ui.eingang.leer')}</span></div>}
            {eingang.map((p) => (
              <div class="posten">
                <div class="kopfzeile"><span class="art">{t(`ui.eingang.art.${p.art}`)}</span><span>{p.projekt}</span>{p.rechner ? <span title={t('ui.fern.aufRechner', { name: p.rechner })}>· {p.rechner}</span> : null}<span>{new Date(p.zeit).toLocaleTimeString(gebiet(), { hour: '2-digit', minute: '2-digit' })}</span></div>
                <div class="titel">{p.titel}</div>
                {p.text && p.text !== p.titel && <div class="text">{p.text}</div>}
                {p.frage && (
                  <>
                    <div class="optionen">
                      {p.frage.optionen.map((o) => (
                        <button class="knopf option" onClick={() => void versuche(() => ruf('frageBeantworten', p.projektId, p.kennung, { option: o.id, text: freiText[p.kennung] || undefined })).then(ladeEingang)}>
                          <b>{o.id}</b><span>{o.titel}{o.beschreibung ? <span class="leise"> — {o.beschreibung}</span> : null}</span>
                        </button>
                      ))}
                    </div>
                    <div class="reihe">
                      <input class="feld" placeholder={p.frage.optionen.length ? t('ui.eingang.zusatz') : t('ui.eingang.antwort')} value={freiText[p.kennung] ?? ''} onInput={(e) => setFreiText({ ...freiText, [p.kennung]: (e.target as HTMLInputElement).value })} />
                      <button class="knopf" disabled={!freiText[p.kennung]?.trim()} onClick={() => void versuche(() => ruf('frageBeantworten', p.projektId, p.kennung, { text: freiText[p.kennung] })).then(ladeEingang)}>{t('ui.eingang.nurText')}</button>
                      <button class="knopf flach" title={t('ui.eingang.abraeumenTitel')} onClick={() => void versuche(() => ruf('frageAbraeumen', p.projektId, p.kennung)).then(ladeEingang)}>{t('ui.eingang.abraeumen')}</button>
                    </div>
                  </>
                )}
                {p.art === 'heimat' && !p.rechner && (
                  // Heimat (R-63): bestätigt wird nur hier im Fenster; über andere Rechner kommt diese Frage nie.
                  <div class="reihe">
                    <button class="knopf haupt" onClick={() => void versuche(() => ruf<string>('heimatAntworten', p.kennung, true)).then((text) => { if (text) meldeRuhig(text); ladeEingang() })}>{t('ui.heimat.ja')}</button>
                    <button class="knopf flach" onClick={() => void versuche(() => ruf<string>('heimatAntworten', p.kennung, false)).then((text) => { if (text) meldeRuhig(text); ladeEingang() })}>{t('ui.heimat.nein')}</button>
                    <button class="knopf flach" title={t('ui.eingang.gesehenTitel')} onClick={() => ausblenden(p)}>{t('ui.eingang.gesehen')}</button>
                  </div>
                )}
                {p.art !== 'frage' && p.art !== 'heimat' && (
                  <div class="reihe">
                    <button class="knopf" onClick={async () => {
                      // Dienste und Lieferungen eines anderen Rechners: dort starten, dort ansehen (R-62).
                      if (p.rechner && p.art === 'dienst') return meldeRuhig(t('ui.fern.dienstNurDort', { name: p.rechner }))
                      if (p.art === 'dienst') {
                        // Der Dialog zeigt Startbefehl und die Zeile fürs Briefing; bestätigt wird dort.
                        if (!await waehleProjekt(p.projektId)) return
                        const d = (await ruf<Dienst[]>('dienste', p.projektId)).find((x) => `dienst:${x.name}` === p.kennung)
                        setEingangOffen(false)
                        if (d) setDialog({ art: 'dienst-start', dienst: d, projektId: p.projektId })
                        return
                      }
                      if (!await waehleProjekt(p.projektId)) return
                      if (p.sitzung && p.art !== 'hinweis') waehleSitzung(p.sitzung)
                      // Eine Lieferung ohne Empfänger: die Datei mit Notiz und Pfaden rechts öffnen.
                      if (p.art === 'lieferung' && p.text) {
                        if (p.rechner) meldeRuhig(t('ui.fern.lieferungNurDort', { name: p.rechner }))
                        else void ruf('zeigeDatei', p.projektId, p.text).catch(() => undefined)
                      }
                      if (p.art === 'schlange' && p.sitzung) { const sid = p.sitzung; void versuche(() => ruf('jetztZustellen', sid)) }
                      setEingangOffen(false)
                    }}>{p.art === 'schlange' ? t('ui.eingang.jetzt') : p.art === 'dienst' ? t('ui.eingang.pruefen') : t('ui.eingang.hin')}</button>
                    {p.art === 'anfrage' && !p.rechner && <button class="knopf flach" title={t('ui.eingang.zurueckziehenTitel')} onClick={() => void versuche(() => ruf('anfrageZurueckziehen', p.projektId, p.kennung)).then(ladeEingang)}>{t('ui.eingang.zurueckziehen')}</button>}
                    {p.art === 'lieferung' && <button class="knopf flach" onClick={() => void ruf('anfrageGesehen', p.projektId, p.kennung).then(ladeEingang)}>{t('ui.eingang.gesehen')}</button>}
                    {p.art === 'hinweis' && <button class="knopf flach" onClick={() => { setHinweise((hs) => hs.filter((x) => x.id !== p.kennung)); void ruf('hinweisGesehen', p.projektId, p.kennung) }}>{t('ui.eingang.gesehen')}</button>}
                    {/* Eine Session hat ihren Zustand im Kern: gesehen nimmt ihre Achtung weg, wie ein Blick in den Reiter. */}
                    {p.art === 'sitzung' && p.sitzung && <button class="knopf flach" onClick={() => { ausblenden(p); void ruf('sitzungAendern', p.sitzung, { achtung: undefined }).then(ladeEingang, () => undefined) }}>{t('ui.eingang.gesehen')}</button>}
                    {(p.art === 'schlange' || p.art === 'dienst' || p.art === 'anfrage') && <button class="knopf flach" title={t('ui.eingang.gesehenTitel')} onClick={() => ausblenden(p)}>{t('ui.eingang.gesehen')}</button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {menue && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 59 }} onClick={() => setMenue(null)}>
          {/* Mit Einheit: Preact 11 hängt an Zahlen kein „px“ mehr an, der Browser verwürfe die Angabe und das Menü läge oben links über den Fensterknöpfen. */}
          <div class="menue" style={{ left: `${menue.x}px`, top: `${menue.y}px`, maxHeight: `calc(100vh - ${menue.y + 12}px)` }}>
            {menue.punkte.map((p) => p.trenner ? <div class="trenner" /> : p.abschnitt ? <div class="abschnitt">{p.abschnitt}</div> : (
              <button class="punkt" disabled={p.gesperrt} title={p.hilfe} onClick={() => p.aktion?.()}>{p.titel}{p.neben ? <span class="neben">{p.neben}</span> : null}</button>
            ))}
          </div>
        </div>
      )}

      {dialog && (raum || dialog.art === 'einstellungen' || dialog.art === 'projekt-neu' || dialog.art === 'heimat' || dialog.art === 'wechsel' || dialog.art === 'projekt-weg') && <Dialoge dialog={dialog} key={dialog.art === 'einstellungen' || dialog.art === 'projekt' ? `${dialog.art}-${einstellStand}` : dialog.art}
        projektNeu={async (np) => { setDialog(null); if (z) setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); await waehleProjekt(np.id) }} raum={raum!} z={fernName ? { ...z, clis: clisJetzt } : z} zu={() => setDialog(null)} melde={melde} setZ={setZ} thema={thema} setThema={setThema} gestaltung={gestaltung} setGestaltung={setGestaltung}
        sprachwechsel={sprachwechsel} oeffne={setDialog} dienstMenue={dienstMenue}
        beschriftet={{ kopf: kopfBeschriftet, leiste: leisteBeschriftet, setze: (wo, an) => {
          if (wo === 'kopf') setKopfBeschriftet(an); else setLeisteBeschriftet(an)
          void ruf('einstellen', wo === 'kopf' ? { kopfBeschriftet: an } : { leisteBeschriftet: an })
        } }}
        projektWeg={(pid, ps) => { setDialog(null); setZ((zz) => zz && { ...zz, projekte: ps }); const r = stand.current.raum; if (r && r.projekt.id === pid && !r.rechner) raumZu() }}
        starte={async (o) => { const s = await starteSitzung(o); if (s) setDialog(null) }}
        fertig={async (a) => { setDialog(null); await auffrischen(); if (a) oeffneArtefakt(a) }} />}

      {palette && z && <Palette fest={paletteFest()} hier={raum?.projekt.id} waehle={(tr) => void waehleTreffer(tr)} zu={() => setPalette(false)} />}

      {meldung && <div class={`meldung${meldungRuhig ? ' ruhig' : ''}`} onClick={() => setMeldung(null)}>{meldung}</div>}
      {/* In den Einstellungen steht dasselbe mit Knopf; der Hinweis verdeckte dort den Fuß des Dialogs. */}
      {aktBereit && !angebot && !NUR_ARTEFAKTE && dialog?.art !== 'einstellungen' && (
        <div class="meldung angebot" role="status">
          <span><b>{t('ui.akt.bereit')}</b> · {t('ui.akt.bereitHinweis', { commit: aktBereit.commit.slice(0, 12), version: aktBereit.version ? ` (${aktBereit.version})` : '' })}</span>
          <button class="knopf haupt" onClick={() => { setAktBereit(null); void ruf<string>('aktualisierungTauschen').then((r) => meldeRuhig(r)).catch((e) => melde((e as Error).message)) }}>{t('ui.akt.tauschen')}</button>
          <button class="knopf flach" onClick={() => { aktSpaeter.current = aktBereit.commit; setAktBereit(null) }}>{t('ui.akt.spaeter')}</button>
        </div>
      )}
      {angebot && (
        <div class="meldung angebot" role="status">
          <span>{angebot.text}</span>
          <button class="knopf" onClick={() => { const a = angebot; setAngebot(null); a.los() }}>{t('ui.fern.zeigenOeffnen')}</button>
          <button class="knopf flach" onClick={() => setAngebot(null)}>{t('ui.schliessen')}</button>
        </div>
      )}
    </>
  )

  /**
   * Eine Zeile der Projektleiste. Als Funktion gerufen, nicht als Komponente: sie steht im Rumpf von `App` und wäre als
   * Komponente bei jedem Zeichnen eine neue, das Feld zum Umbenennen verlöre dabei Eingabe und Fokus.
   */
  function projektZeile(p: Projekt, mitRechner = false, arbeit = false, klappe?: { offen: boolean; anzahl: number; schluessel: string }): ComponentChildren {
    // Unter einem Werkzeug folgen seine Arbeiten (R-74), eingerückt und zugeklappt, bis man es aufklappt; die offene
    // Arbeit bleibt auch zugeklappt sichtbar. Eine Arbeit eines anderen Rechners nennt ihn.
    if (p.art === 'werkzeug' && !arbeit) {
      const unter = arbeitenUnter(p)
      if (unter.length) {
        const schluessel = p.kennung ?? zeilenSchluessel(p)
        const offen = !!werkzeugOffen[schluessel]
        const sichtbar = offen ? unter : unter.filter((a) => a.id === raum?.projekt.id)
        return <Fragment key={`w|${zeilenSchluessel(p)}`}>{projektZeile(p, mitRechner, true, { offen, anzahl: unter.length, schluessel })}{sichtbar.map((a) => projektZeile(a, !!a.rechner && a.rechner !== p.rechner, true))}</Fragment>
      }
    }
    const n = achtungJe(p.id)
    const laufend = laufendAlle
    // Ein Projekt eines anderen Rechners: Favorit und Ausblenden gehören dem Rechner dort; getrennt steht es ausgegraut da.
    const dort = p.rechner
    const mk = p.marke
    return (
      <div key={`${dort ?? ''}|${p.id}`} class={`projekt${p.art === 'werkzeug' ? ' werkzeug' : ''}${p.werkzeug && arbeit ? ' arbeit' : ''}${raum?.projekt.id === p.id ? ' aktiv' : ''}${laufend[p.id] ? ' laeuft' : ''}${p.ausgeblendet ? ' blass' : ''}${p.getrennt ? ' getrennt' : ''}`} onClick={() => projektWaehlen(p)} onContextMenu={(e) => projektMenue(e, p)} title={`${dort ? `${dort}: ${p.pfad}` : p.pfad}\n${t('ui.pm.titel')}`}>
        {benenneP === p.id && !dort
          ? <input class="feld name" maxLength={120} value={p.name} title={t('ui.pm.benennenFeld')} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select() } }}
              onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') projektBenannt(p, (e.target as HTMLInputElement).value); if (e.key === 'Escape') projektBenannt(p, null) }}
              onBlur={(e) => projektBenannt(p, (e.target as HTMLInputElement).value)} />
          : <span class="name">{p.name}</span>}
        {klappe && <button class="klapp" aria-expanded={klappe.offen} title={t(klappe.offen ? 'ui.leiste.arbeitenZu' : 'ui.leiste.arbeitenAuf', { n: klappe.anzahl })} onClick={(e) => { e.stopPropagation(); werkzeugKlappen(klappe.schluessel) }}>{klappe.offen ? '▾' : `▸ ${klappe.anzahl}`}</button>}
        {mitRechner && dort ? <span class="heimat" title={t('ui.fern.aufRechner', { name: dort })}>{dort}</span> : null}
        {mk?.auchDort !== undefined && <button class="heimat" title={t('ui.heimat.auchDortTitel', { name: mk.auchDort || (dort ? t('ui.heimat.hierName') : '') })} onClick={(e) => { e.stopPropagation(); heimatDialog(p) }}>{t('ui.heimat.auchDort', { name: mk.auchDort || t('ui.heimat.hierName') })}</button>}
        {mk?.heimatGetrennt !== undefined && <span class="heimat" title={t('ui.heimat.heimatGetrenntTitel', { name: mk.heimatGetrennt })}>{t('ui.heimat.heimatGetrennt', { name: mk.heimatGetrennt })}</span>}
        {mk?.widerspruch && <button class="heimat achtung" title={t('ui.heimat.widerspruch')} onClick={(e) => { e.stopPropagation(); heimatDialog(p) }}>{t('ui.heimat.widerspruchMarke')}</button>}
        {mk?.wechsel && <button class="heimat achtung" title={mk.wechsel} onClick={(e) => { e.stopPropagation(); heimatDialog(p) }}>{t('ui.wechsel.marke')}</button>}
        {laufend[p.id] ? <span class="sessions" title={t(laufend[p.id] === 1 ? 'ui.leiste.sessions.eins' : 'ui.leiste.sessions.viele', { n: laufend[p.id] })}>{laufend[p.id]}</span> : null}
        {n ? <span class="zaehler">{n}</span> : null}
        {/* Auch bei Projekten anderer Rechner: Favorit und Ausblenden gelten dann hier (R-82). */}
        {!p.favorit && !laufend[p.id] && (
          <button class="blende" title={t(p.ausgeblendet ? 'ui.leiste.einblenden' : 'ui.leiste.ausblenden')} onClick={(e) => { e.stopPropagation(); projektMarkieren(p, { ausgeblendet: !p.ausgeblendet }) }}>{p.ausgeblendet ? '+' : '−'}</button>
        )}
        <button class={`stern${p.favorit ? ' an' : ''}`} title={`${p.favorit ? t('ui.leiste.favoritWeg') : t('ui.leiste.favoritMerken')}${dort ? ` · ${t('ui.pm.giltHier')}` : ''}`} onClick={(e) => { e.stopPropagation(); projektMarkieren(p, { favorit: !p.favorit, ...(p.favorit ? {} : { ausgeblendet: false }) }) }}>{p.favorit ? '★' : '☆'}</button>
      </div>
    )
  }
}

render(<App />, document.getElementById('app')!)
