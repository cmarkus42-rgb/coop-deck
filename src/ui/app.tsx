import { render, type ComponentChildren } from 'preact'
import { Lokal } from '@lokal/ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import '@xterm/xterm/css/xterm.css'
import './stil.css'
import { I } from './icon'
import { deck, ruf, type Artefakt, type Befehl, type Cli, type Dienst, type Hinweis, type HoerMeldung, type Layout, type Marke, type Posten, type Projekt, type Raum, type Sicht, type Sitzung, type SprachLage, type Treffer, type Zustand } from './bruecke'
import * as T from './terminal'
import { Dialoge, type DialogArt } from './dialoge'
import { gebiet, setzeSprache, sprache, t, tIn, SPRACHEN, type Schluessel, type Sprache } from '../texte'
import { befehl, kuerzel } from './plattform'
import { angemeldet, aufrufPruefen, ruecksprung, type Verknuepfung } from '../core/konnektor'
import { ausId, themaId, themen, type Gestaltung, type Thema, type ThemaId } from '../core/thema'

interface Reiter { key: string; art: 'artefakt' | 'web' | 'datei'; id?: string; titel: string; adresse: string; partition: string }
/** Wohin Gesprochenes geht: in ein Textfeld des Decks oder in eine Session. */
type Ziel = { feld: HTMLInputElement | HTMLTextAreaElement } | { sid: string; titel: string } | null
/** Offenes Mikrofon beim Zuhören. */
interface Hoerer { strom?: MediaStream; ctx?: AudioContext }
/** Text eines Fehlers aus dem Kern ohne den Vorspann der Brücke. */
const fehlerText = (e: unknown): string => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
interface MenuePunkt { titel?: string; neben?: string; aktion?: () => void; trenner?: boolean; abschnitt?: string }
interface Menue { x: number; y: number; punkte: MenuePunkt[] }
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
/**
 * Schlüssel eines Artefaktreiters. Das Projekt gehört dazu: `projektblatt`, `dateien` oder `uebergabe` heißen in vielen
 * Projekten gleich, und ohne es blieb beim Projektwechsel die Ansicht des vorigen Projekts unter dem neuen Reiter stehen.
 */
const artKey = (pid: string, aid: string) => `a:${pid}:${aid}`
/** Pausen, nach denen eine nicht erreichbare Seite noch einmal geladen wird; die letzte gilt für alle weiteren Versuche. */
const NEU_LADEN_MS = [1000, 2000, 4000, 8000, 15000]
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
        if (!e.isMainFrame || e.errorCode === -3 || (r.art !== 'artefakt' && r.partition !== 'persist:coop')) return
        const url = e.validatedURL
        setTimeout(() => {
          if (ansichten.get(r.key) !== wv) return
          try { if (wv.getURL() === url) wv.loadURL(url).catch(() => undefined) } catch { /* Ansicht weg */ }
        }, NEU_LADEN_MS[Math.min(versuch++, NEU_LADEN_MS.length - 1)])
      })
      wv.addEventListener('did-navigate', (e: any) => { if (e.httpResponseCode > 0) versuch = 0 })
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
      if (!p.reiter.some((r) => r.key === key)) { wv.remove(); ansichten.delete(key) }
      else wv.classList.toggle('vorn', key === p.aktiv)
    }
  }, [p.reiter, p.aktiv])
  return <div ref={host} class={`ansichten${p.zieht ? ' zieht' : ''}`} />
}

function TerminalFlaeche(p: { sid: string; projektId: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current!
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
      const pfad = await ruf<string | null>('ablageBild', p.projektId)
      if (pfad) deck.eingabe(p.sid, pfad + ' ')
    }
    const fallen = async (e: DragEvent) => {
      e.preventDefault()
      for (const f of [...(e.dataTransfer?.files ?? [])]) {
        const quelle = deck.pfadVon(f)
        if (quelle) deck.eingabe(p.sid, (await ruf<string>('ablageDatei', p.projektId, quelle)) + ' ')
      }
    }
    const ueber = (e: DragEvent) => e.preventDefault()
    el.addEventListener('paste', einfuegen, true)
    el.addEventListener('drop', fallen)
    el.addEventListener('dragover', ueber)
    return () => { ro.disconnect(); el.removeEventListener('paste', einfuegen, true); el.removeEventListener('drop', fallen); el.removeEventListener('dragover', ueber) }
  }, [p.sid])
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
const ART_NAME: Record<Treffer['art'], Schluessel> = { projekt: 'ui.art.projekt', sitzung: 'ui.art.sitzung', artefakt: 'ui.art.artefakt', punkt: 'ui.art.punkt', rueckmeldung: 'ui.art.rueckmeldung' }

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
  const [reiter, setReiter] = useState<Reiter[]>([])
  const [aktivR, setAktivR] = useState<string | null>(null)
  const [adresse, setAdresse] = useState('')
  const [sicht, setSicht] = useState<Sicht>('beide')
  const [teilung, setTeilung] = useState(0.46)
  const [zieht, setZieht] = useState(false)
  const [leisteZu, setLeisteZu] = useState(false)
  const [kopfBeschriftet, setKopfBeschriftet] = useState(false)
  const [leisteBeschriftet, setLeisteBeschriftet] = useState(false)
  const [kopfEl, kopfWorte] = useWorte(kopfBeschriftet)
  const [leisteEl, leisteWorte] = useWorte(leisteBeschriftet)
  const [suche, setSuche] = useState('')
  const [laufend, setLaufend] = useState<Record<string, number>>({})
  const [alleOffen, setAlleOffen] = useState(true)
  const [ausgeblendetOffen, setAusgeblendetOffen] = useState(false)
  const [eingang, setEingang] = useState<Posten[]>([])
  const [eingangOffen, setEingangOffen] = useState(false)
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
  const [freiText, setFreiText] = useState<Record<string, string>>({})
  // Konnektor: Verknüpfungen je Session (im Layout gemerkt), letzter Bezug und mitgegebenes Bild je Ansicht.
  const [verkn, setVerkn] = useState<Record<string, Verknuepfung>>({})
  const bezuege = useRef(new Map<string, { ref: string; label?: string }>())
  // Bild, das eine Seite mitgegeben hat: es wird in der Rückmeldung gezeigt und lässt sich weglassen, bevor es mitgeht.
  const [seitenBilder, setSeitenBilder] = useState<Record<string, string>>({})
  const bildWeg = (key: string) => setSeitenBilder((b) => { if (!(key in b)) return b; const n = { ...b }; delete n[key]; return n })
  const vorigeS = useRef<string | null>(null)
  const vorigesR = useRef<string | null>(null)
  const stand = useRef({ raum, aktivS, reiter, aktivR, z, werkzeug, rueckOffen, thema, gestaltung, verkn })
  stand.current = { raum, aktivS, reiter, aktivR, z, werkzeug, rueckOffen, thema, gestaltung, verkn }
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

  const meldeUhr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const melde = (text: string) => { setMeldung(text); clearTimeout(meldeUhr.current); meldeUhr.current = setTimeout(() => setMeldung((m) => (m === text ? null : m)), 6000) }
  const versuche = async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
    try { return await fn() } catch (e) { melde(fehlerText(e)); return undefined }
  }

  // --- Reiter rechts -----------------------------------------------------

  const mitToken = (adr: string) => {
    const zz = stand.current.z
    if (!zz) return adr
    // Den Schlüssel bekommt nur das Deck selbst: gleiche Herkunft nach dem Zerlegen, ohne Name und Kennwort, nicht der abgeschottete Teil.
    let u: URL
    try { u = new URL(adr) } catch { return adr }
    if (u.origin !== new URL(zz.basis).origin || u.username || u.password) return adr
    // Den Pfad so zerlegen wie der Server (src/core/server.ts): leere Teile fallen weg, jeder Teil wird entschlüsselt.
    let erster: string
    try { erster = u.pathname.split('/').filter(Boolean).map(decodeURIComponent)[0] ?? '' } catch { return adr }
    if (erster === 'u') return adr
    const [vorn, anker] = adr.split(/#(.*)/s)
    return vorn + (vorn.includes('?') ? '&' : '?') + 't=' + zz.token + (anker !== undefined ? `#${anker}` : '')
  }
  const lokal = (adr: string) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(adr) || adr === 'about:blank'

  const oeffneArtefakt = (a: Artefakt, ref?: string) => {
    const pid = stand.current.raum?.projekt.id
    if (!pid) return
    const key = artKey(pid, a.id)
    if (ref) wartendeSpruenge.set(key, ref)
    setReiter((rs) => rs.some((r) => r.key === key) ? rs : [...rs, { key, art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: lokal(a.adresse) ? 'persist:coop' : 'persist:web' }])
    setAktivR(key)
    if (ref && ansichten.has(key)) { wartendeSpruenge.delete(key); setTimeout(() => springe(key, ref), 100) }
    setSicht((s) => (s === 'links' ? 'beide' : s))
  }
  const oeffneAdresse = (adr: string, titel?: string) => {
    const eigen = !!stand.current.z && adr.startsWith(stand.current.z.basis)
    const key = `${eigen ? 'd' : 'w'}:${++zaehler.current}:${Date.now()}`
    setReiter((rs) => [...rs, { key, art: eigen ? 'datei' : 'web', titel: titel ?? (adr === 'about:blank' ? t('ui.reiter.neu') : adr.replace(/^https?:\/\//, '').slice(0, 28)), adresse: mitToken(adr), partition: lokal(adr) ? 'persist:coop' : 'persist:web' }])
    setAktivR(key)
    setSicht((s) => (s === 'links' ? 'beide' : s))
  }
  /** Die Anleitung: als Reiter neben der Session; ohne offenes Projekt in einem eigenen Fenster. */
  const oeffneHilfe = () => {
    const { z: zz, raum: r, reiter: rs } = stand.current
    if (!zz) return
    if (!r) return void ruf('hilfeFenster')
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
  const ladeEingang = () => { void ruf<Posten[]>('eingang').then(setEingang); void ruf<Record<string, number>>('laufend').then(setLaufend) }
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
  const waehleProjekt = async (pid: string): Promise<boolean> => {
    const nr = ++wahl.current
    // Das offene Projekt noch einmal zu wählen ändert nichts. Früher warf das seine Terminals weg, und sie blieben leer.
    if (stand.current.raum?.projekt.id === pid) return true
    const r = await versuche(() => ruf<Raum>('projektOeffnen', pid))
    if (!r || nr !== wahl.current) return false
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
      const a = e.art === 'artefakt' ? r.artefakte.find((x) => x.id === e.id) : null
      if (a) rs.push({ key: artKey(pid, a.id), art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: lokal(a.adresse) ? 'persist:coop' : 'persist:web' })
      else if (e.art === 'web' && e.adresse) rs.push({ key: `w:${++zaehler.current}:${Date.now()}`, art: 'web', titel: e.titel ?? e.adresse, adresse: e.adresse, partition: lokal(e.adresse) ? 'persist:coop' : 'persist:web' })
      if (i === l?.aktivNr && rs.length > n) vorn = rs[n].key
    }
    // Erstes Öffnen: die Artefakte des Projekts liegen auf dem Tisch (BR-04).
    if (!rs.length) for (const a of r.artefakte.slice(0, 5)) rs.push({ key: artKey(pid, a.id), art: 'artefakt', id: a.id, titel: a.titel, adresse: mitToken(a.adresse), partition: lokal(a.adresse) ? 'persist:coop' : 'persist:web' })
    setReiter(rs)
    // `aktiv` ohne Nummer stammt aus einem älteren Stand (`a:<id>`).
    setAktivR(vorn ?? rs.find((x) => x.art === 'artefakt' && `a:${x.id}` === l?.aktiv)?.key ?? rs[0]?.key ?? null)
    if (l?.teilung) setTeilung(l.teilung)
    setSicht(l?.sicht ?? 'beide')
    const laufend = r.sitzungen.filter((s) => s.zustand !== 'beendet')
    setAktivS(laufend.at(-1)?.id ?? null)
    setZ((zz) => zz && { ...zz, projekte: zz.projekte.map((p) => (p.id === pid ? { ...p, zuletzt: Date.now() } : p)) })
    for (const d of r.dienste) if (d.freigegeben && !d.laeuft) void ruf('dienstStarten', pid, d.name, false).then(() => auffrischen()).catch(() => undefined)
    if (!laufend.length) {
      if (r.projekt.autostart === 'neu') void starteSitzung({ projektId: pid })
      const letzte = r.sitzungen.filter((s) => s.art === 'cli').at(-1)
      if (r.projekt.autostart === 'fortsetzen' && letzte) void versuche(() => ruf<Sitzung>('sitzungFortsetzen', letzte.id)).then((s) => s && stand.current.raum?.projekt.id === pid && setAktivS(s.id))
    }
    return true
  }

  // --- Sessions ----------------------------------------------------------

  const starteSitzung = async (o: Record<string, unknown>) => {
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

  // --- Ereignisse aus dem Kern ------------------------------------------

  useEffect(() => {
    T.beiLink((ziel) => void oeffneZiel(ziel))
    let frischTimer: ReturnType<typeof setTimeout> | null = null
    const frisch = () => { if (frischTimer) clearTimeout(frischTimer); frischTimer = setTimeout(() => void auffrischen(), 200) }
    let eingangTimer: ReturnType<typeof setTimeout> | null = null
    deck.bei((name, ...a) => {
      const r = stand.current.raum
      if (name === 'ausgabe') return T.ausgabe(a[0], a[1], a[2])
      // Der Kern hat die Anbindung an tmux erneuert: was dazwischen lief, kommt mit einem frischen Schnappschuss.
      if (name === 'neu-verbunden') { T.zuruecksetzen(a[0]); return void T.anpassen(a[0]) }
      if (name === 'eingang') { if (eingangTimer) clearTimeout(eingangTimer); eingangTimer = setTimeout(ladeEingang, 250); return }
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
        if (stand.current.z?.kern.sprache?.ausgabe && a[1]?.von === stand.current.aktivS) void ruf('sprechen', String(a[1].text ?? ''))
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
        const o = a[0] as { zeige?: string; thema?: string; fertig?: boolean }
        const wurzel = document.documentElement
        if (o.fertig) {
          setDialog(null); setEingangOffen(false); setPalette(false); setMenue(null)
          if (rueckVorBild.current !== null) { setRueckOffen(rueckVorBild.current); rueckVorBild.current = null }
          document.querySelector('.schleier .dialog')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
          wurzel.dataset.theme = letztesThema.current ?? 'night'
          T.setzeThema()
          return
        }
        if (o.thema) { wurzel.dataset.theme = o.thema; T.setzeThema() }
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
        else if (o.zeige === 'dienst-start') { const d = r?.dienste[0]; if (d && r) setDialog({ art: 'dienst-start', dienst: d, projektId: r.projekt.id }) }
        else if (o.zeige && r) setDialog({ art: o.zeige } as DialogArt)
        return
      }
      if (name === 'neuer-reiter') return void oeffneZiel(a[0])
      if (name === 'zeigen') {
        void (async () => {
          const zg = a[0] as { projektId: string; artefakt?: string; url?: string; datei?: string; ref?: string }
          if (!await waehleProjekt(zg.projektId)) return
          const rr = await ruf<Raum>('projektOeffnen', zg.projektId)
          if (stand.current.raum?.projekt.id !== zg.projektId) return
          const art = zg.artefakt ? rr.artefakte.find((x) => x.id === zg.artefakt) : null
          if (art) oeffneArtefakt(art, zg.ref)
          else if (zg.url) oeffneAdresse(zg.url)
          else if (zg.datei) oeffneAdresse(await ruf<string>('dateiAdresse', zg.projektId, zg.datei), zg.datei.split('/').pop())
        })()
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
      T.setzePalette(zz.einstellungen.terminalFarben)
      T.setzeSchrift(zz.einstellungen.terminalSchrift ?? T.SCHRIFT_VORGABE)
      setAlleOffen(zz.einstellungen.alleProjekteOffen !== false)
      setKopfBeschriftet(zz.einstellungen.kopfBeschriftet === true)
      setLeisteBeschriftet(zz.einstellungen.leisteBeschriftet === true)
      if (zz.startfehler.length) melde(zz.startfehler.join(' '))
      const start = zz.projekte.find((p) => p.id === zz.einstellungen.letztesProjekt)
      if (start) void waehleProjekt(start.id)
    })
    ladeEingang()
    const taste = (e: KeyboardEvent) => {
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
    // Die Einstellung nennt Gestaltung und Thema (dunkel, hell …); am Wurzelelement steht die Kennung der Tokens (V6, R-54).
    const id = themaId(gestaltung, thema)
    document.documentElement.dataset.theme = id
    T.setzeThema()
    // Nacht, Dämmerung und Glut sind alle „dunkel“: die Seiten des Decks merken den Wechsel nicht am System und laden neu.
    // Auch von Tag aus: die Seite kennt sonst nur das dunkle Thema, das bei ihrem letzten Laden galt. Ebenso bei einer
    // anderen Gestaltung: hell bleibt für das System hell, die Seite braucht aber die andere Kennung.
    const vorher = letztesThema.current as ThemaId | null
    letztesThema.current = id
    if (vorher && vorher !== id) for (const key of ansichten.keys()) ereignisAn(key, 'thema', { thema: id })
    if (vorher && vorher !== id && (thema !== 'hell' || ausId(vorher).gestaltung !== gestaltung)) {
      const basis = stand.current.z?.basis ?? ''
      for (const w of ansichten.values()) { try { if (basis && w.getURL().startsWith(basis)) w.reload() } catch { /* lädt noch */ } }
    }
  }, [thema, gestaltung])

  // Layout merken (PS-03), entprellt.
  useEffect(() => {
    if (!raum) return
    const timer = setTimeout(() => {
      // Verknüpfungen nur für Sessions, die es noch gibt.
      const vk = Object.fromEntries(Object.entries(verkn).filter(([sid]) => raum.sitzungen.some((s) => s.id === sid)))
      const l: Layout = { reiter: reiter.map((r) => ({ art: r.art, id: r.id, adresse: r.art === 'web' ? r.adresse : undefined, titel: r.titel })), aktivNr: reiter.findIndex((r) => r.key === aktivR), teilung, sicht, verknuepfungen: vk }
      void ruf('layoutSpeichern', raum.projekt.id, l)
    }, 600)
    return () => clearTimeout(timer)
  }, [raum?.projekt.id, reiter, aktivR, teilung, sicht, verkn])

  // --- Konnektor (web-Artefakte eigener Dienste) -------------------------

  const artVon = (key: string): Artefakt | null => {
    const r = stand.current.reiter.find((x) => x.key === key)
    return r?.art === 'artefakt' ? stand.current.raum?.artefakte.find((a) => a.id === r.id) ?? null : null
  }
  konnektorDarf = (key) => {
    const a = artVon(key)
    if (!a?.konnektor) return false
    try { return angemeldet(a, ansichten.get(key)?.getURL() ?? '') } catch { return false }
  }
  const ereignisAn = (key: string, name: string, daten: unknown) => {
    if (!konnektorDarf(key)) return
    try { ansichten.get(key)?.send('coop-konnektor-ereignis', { name, daten }) } catch { /* lädt noch */ }
  }
  const themaName = () => themaId(stand.current.gestaltung, stand.current.thema)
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
    ereignisAn(key, 'sitzung', { id: s.id, titel: s.titel, verknuepft: true })
    melde(t('ui.verkn.gemerkt', { titel: a.titel, sitzung: s.titel }))
    return true
  }
  const loese = (sid: string) => {
    const v = stand.current.verkn[sid]
    setVerkn((x) => { const n = { ...x }; delete n[sid]; return n })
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
    // Beim Öffnen des Projekts stellt das Layout die rechte Seite her; nur ein Wechsel springt.
    if (erste) return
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
    if (name === 'coop-konnektor') return void konnektorAufruf(key, daten)
    if (name === 'adresse' && key === stand.current.aktivR) setAdresse(ohneToken(daten))
    if (name === 'adresse') setReiter((rs) => rs.map((r) => (r.key === key && r.art === 'web' ? { ...r, adresse: daten } : r)))
    if (name === 'titel') setReiter((rs) => rs.map((r) => (r.key === key && r.art === 'web' && daten ? { ...r, titel: String(daten).slice(0, 40) } : r)))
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
    const erg = await versuche(() => ruf<{ id: string; md: string }>('rueckmeldungSenden', raum.projekt.id, n, wcId, false, seitenBilder[key]))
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

  if (!z) return <div class="leer"><h2>{t('ui.startet')}</h2></div>
  const aktiveSitzung = raum?.sitzungen.find((s) => s.id === aktivS) ?? null
  const reiterS = (raum?.sitzungen ?? []).filter((s) => (s.zustand !== 'beendet' || s.id === aktivS) && !versteckt.includes(s.id))
  const abgelegt = (raum?.sitzungen ?? []).filter((s) => s.zustand === 'beendet')
  const aktiverReiter = reiter.find((r) => r.key === aktivR) ?? null
  const achtungJe = (pid: string) => eingang.filter((p) => p.projektId === pid && p.art !== 'schlange').length
  // Projektleiste: immer in Sicht ist, was läuft, und was Favorit ist. Alles andere steht in einer Liste, die sich
  // zuklappen lässt; einzelne Projekte lassen sich daraus ausblenden. Die Suche findet alles, auch Ausgeblendetes.
  const nachBenutzung = (a: Projekt, b: Projekt) => b.zuletzt - a.zuletzt || a.name.localeCompare(b.name, gebiet())
  const sucht = suche.trim().toLowerCase()
  const passend = z.projekte.filter((p) => !sucht || p.name.toLowerCase().includes(sucht)).sort(nachBenutzung)
  const mitSessions = passend.filter((p) => laufend[p.id])
  const favoriten = passend.filter((p) => !laufend[p.id] && p.favorit)
  const uebrige = passend.filter((p) => !laufend[p.id] && !p.favorit && (!p.ausgeblendet || !!sucht))
  const ausgeblendete = sucht ? [] : passend.filter((p) => !laufend[p.id] && !p.favorit && p.ausgeblendet)
  const projektSetzen = (pid: string, patch: Partial<Pick<Projekt, 'favorit' | 'ausgeblendet'>>) => {
    void ruf('projektAendern', pid, patch)
    setZ((zz) => zz && { ...zz, projekte: zz.projekte.map((x) => (x.id === pid ? { ...x, ...patch } : x)) })
  }
  const dringend = eingang.filter((p) => p.art !== 'schlange').length
  const clisDa = z.clis.filter((c) => c.da)

  const menueBei = (e: MouseEvent, punkte: MenuePunkt[]) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenue({ x: Math.max(8, Math.min(b.left, innerWidth - 390)), y: b.bottom + 4, punkte })
  }
  const sitzungsMenue = (e: MouseEvent) => menueBei(e, [
    { abschnitt: t('ui.neueSitzung') },
    ...clisDa.map((c) => ({ titel: c.name, neben: c.id === raum!.projekt.cli ? t('ui.menue.vorgabe') : '', aktion: () => void starteSitzung({ projektId: raum!.projekt.id, cli: c.id }) })),
    { titel: t('ui.menue.mitTitel'), aktion: () => setDialog({ art: 'sitzung' }) },
    { titel: t('ui.terminalOhneCli'), aktion: () => void starteSitzung({ projektId: raum!.projekt.id, art: 'terminal' }) },
    ...(abgelegt.length ? [{ trenner: true }, { abschnitt: t('ui.menue.abgelegt') }, ...abgelegt.slice(-12).reverse().map((s) => ({ titel: s.titel, neben: new Date(s.aktiv).toLocaleDateString(gebiet()), aktion: () => { setVersteckt((v) => v.filter((x) => x !== s.id)); setAktivS(s.id) } }))] : []),
  ])
  const artefaktMenue = (e: MouseEvent) => menueBei(e, [
    ...(raum!.artefakte.length ? [{ abschnitt: t('ui.menue.artefakte') }, ...raum!.artefakte.map((a) => ({ titel: a.titel, neben: a.typ, aktion: () => oeffneArtefakt(a) })), { trenner: true }] : []),
    { titel: t('ui.menue.neuesArtefakt'), aktion: () => setDialog({ art: 'artefakt' }) },
    { titel: t('ui.leererReiter'), aktion: () => oeffneAdresse('about:blank') },
  ])

  // --- Sprache und Fernbedienung (VO) ------------------------------------

  const diktatFeld = (): HTMLInputElement | HTMLTextAreaElement | null => {
    const el = document.activeElement
    return el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) && !el.closest('.xterm') ? el : null
  }
  // Die Zielanzeige hängt am Cursor: wandert er in ein Feld oder heraus, muss sie mit.
  const [, setCursor] = useState(0)
  useEffect(() => {
    if (zuhoeren === 'aus') return
    const neu = () => setTimeout(() => setCursor((n) => n + 1), 0)
    addEventListener('focusin', neu); addEventListener('focusout', neu)
    return () => { removeEventListener('focusin', neu); removeEventListener('focusout', neu) }
  }, [zuhoeren === 'aus'])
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
    const feld = diktatFeld()
    return feld && (!haft || feld.closest('.dialog, .palette')) ? { feld } : sitzungsZiel.current()
  }
  sitzungsZiel.current = () => { const s = sprachSitzung(); return s && { sid: s.id, titel: s.titel } }
  const zielName = (zl: Ziel) => (!zl ? t('ui.diktat.keinZiel') : 'feld' in zl ? t('ui.diktat.zielFeld') : t('ui.diktat.zielSitzung', { titel: zl.titel }))
  const sitzungVon = (sid: string) => raum?.sitzungen.find((s) => s.id === sid) ?? (haft?.id === sid ? haft : undefined)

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
    const feld = anfang && 'feld' in anfang ? anfang : null
    try {
      if (!(await ruf<boolean>('mikrofonFreigabe'))) return melde(t('ui.diktat.keinMikrofon'))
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
          const zl = feld && feld.feld.isConnected ? feld : sitzungsZiel.current()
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
      if (!(await ruf<boolean>('mikrofonFreigabe'))) throw new Error(t('ui.diktat.keinMikrofon'))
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
      knoten.port.onmessage = (e: MessageEvent<Float32Array>) => { if (!weg()) void ruf('zuhoerenTon', e.data) }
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
      case 'senden': if (feld) melde(t('ui.befehl.nurSitzung')); else in_('\r', name ?? t('ui.befehl.senden')); break
      case 'abbrechen':
        if (aufnahme.current) { aufnahme.current.rec.onstop = null; aufnahme.current.rec.stop(); aufnahme.current.strom.getTracks().forEach((spur) => spur.stop()); aufnahme.current = null; setDiktat('aus') }
        else if (feld) { feld.select(); insFeld(feld, '') }
        else in_('\x15', t('ui.befehl.leeren'))
        break
      case 'neue-zeile':
        if (feld) { if (feld instanceof HTMLTextAreaElement) insFeld(feld, '\n') }
        else in_('\n', t('ui.befehl.zeile'))
        break
      case 'kopieren': void ruf('kopieren'); break
      case 'einfuegen':
        void versuche(() => ruf<string>('ablageText')).then(async (text) => {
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
      e.push({ titel: t('ui.palette.verlauf'), neben: t('ui.palette.befehl'), aktion: () => oeffneAdresse(`${stand.current.z!.basis}/p/${pid}/verlauf/`, t('ui.verlauf')) })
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
    if (tr.art === 'rueckmeldung') return oeffneAdresse(`${stand.current.z!.basis}/p/${tr.projektId}/verlauf/${tr.artefakt ?? ''}`, t('ui.verlauf'))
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
      <div class={`kopf${kopfWorte ? ' beschriftet' : ''}`} ref={kopfEl}>
        <span class="marke">Coop <i>Deck</i></span>
        <button class="knopf flach" title={t('ui.kopf.leisteTitel')} aria-label={leisteZu ? t('ui.kopf.projekteZeigen') : t('ui.kopf.projekteAusblenden')} onClick={() => setLeisteZu(!leisteZu)}><I n="sidebar" /><span class="wort">{leisteZu ? t('ui.kopf.projekteZeigen') : t('ui.kopf.projekteAusblenden')}</span></button>
        <span class="projektname">{raum?.projekt.name ?? ''}</span>
        <span class="frei" />
        <Klappe an={kopfBeschriftet} um={() => { setKopfBeschriftet(!kopfBeschriftet); void ruf('einstellen', { kopfBeschriftet: !kopfBeschriftet }) }} />
        <span class="gruppe" title={t('ui.kopf.bereicheTitel')}>
          {(['links', 'beide', 'rechts'] as Sicht[]).map((s) => <button class={`knopf${sicht === s ? ' an' : ''}`} title={t(`ui.sicht.${s}`)} onClick={() => setSicht(s)}><I n={s === 'links' ? 'view-left' : s === 'beide' ? 'view-both' : 'view-right'} /><span class="wort">{t(`ui.sicht.${s}`)}</span></button>)}
        </span>
        <button class={`knopf${eingangOffen ? ' an' : ''}`} title={t('ui.eingang')} onClick={() => setEingangOffen(!eingangOffen)}><I n="bell" /><span class="wort">{t('ui.eingang')}</span>{dringend ? <span class="zaehler">{dringend}</span> : null}</button>
        <button class="knopf" title={t(gestaltung === 'bluecollar' ? 'ui.thema.wechselnSchlicht' : 'ui.thema.wechseln')} onClick={() => { const reihe = themen(gestaltung); const neu = reihe[(reihe.indexOf(thema) + 1) % reihe.length]; setThema(neu); void ruf('einstellen', { thema: neu }) }}><I n={thema === 'hell' ? 'sun' : 'moon'} /><span class="wort">{t(thema === 'hell' ? 'ui.thema.tag' : thema === 'daemmer' ? 'ui.thema.daemmer' : thema === 'glut' ? 'ui.thema.glut' : 'ui.thema.nacht')}</span></button>
        <button class={`knopf mikro ${diktat}`} title={t('ui.diktat.titel', { ziel: zielName(aufnahme.current?.feld ?? sprachZiel()) })} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('diktat')}>
          <I n={diktat === 'nimmt' ? 'stop' : diktat === 'erkennt' ? 'clock' : 'mic'} /><span class="wort">{diktat === 'nimmt' ? t('ui.diktat.aufnahme', { ziel: zielName(aufnahme.current?.feld ?? sprachZiel()) }) : diktat === 'erkennt' ? t('ui.diktat.erkennt') : t('ui.diktat')}</span>
        </button>
        <button class={`knopf mikro zuhoeren ${zuhoeren === 'spricht' ? 'nimmt' : zuhoeren === 'erkennt' ? 'erkennt' : zuhoeren === 'aus' ? '' : 'an'}`} aria-pressed={zuhoeren !== 'aus'} title={t(zuhoeren === 'aus' ? 'ui.zuhoeren.titel' : 'ui.zuhoeren.titelAn')} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('zuhoeren')}>
          <I n={zuhoeren === 'aus' ? 'mic' : zuhoeren === 'erkennt' || zuhoeren === 'laedt' ? 'clock' : 'stop'} /><span>{t(`ui.zuhoeren.${zuhoeren}`)}</span>
        </button>
        {/* Solange das Mikrofon offen ist oder eine Session angeheftet, steht das Ziel sichtbar da; ein Klick heftet an oder löst. */}
        {(zuhoeren !== 'aus' || haft) && <button class={`knopf sprachziel${haft ? ' an' : ''}`} title={haft ? t('ui.haft.loesen', { titel: haft.titel }) : t('ui.haft.anheften')} onMouseDown={(e) => e.preventDefault()} onClick={() => aktion.current('anheften')}><I n={haft ? 'target' : 'arrow-right'} /><span class="name">{(() => { const zl = sprachZiel(); return zl && 'titel' in zl ? zl.titel : zielName(zl) })()}</span></button>}
        <button class="knopf" title={t('ui.suchen.titel')} onClick={() => setPalette(true)}><I n="search" /><span class="wort">{t('ui.suchen')}</span></button>
        <Lokal lage={() => { const st = stand.current; const s = st.raum?.sitzungen.find((y) => y.id === st.aktivS); const r = st.reiter.find((y) => y.key === st.aktivR); return { projekt: st.raum?.projekt.name, pfad: st.raum?.projekt.pfad, sitzung: s ? `${s.titel} (${s.cli ?? s.art}, ${s.zustand})` : undefined, reiter: r ? `${r.titel} (${r.art})` : undefined, sicht } }} diktat={() => aktion.current('diktat')} diktatLaeuft={diktat !== 'aus'} melde={setMeldung} />
        <button class="knopf" title={t('ui.hilfe.titel')} onClick={() => oeffneHilfe()}><I n="help" /><span class="wort">{t('ui.hilfe')}</span></button>
        <button class="knopf" title={t('ui.einstellungen')} onClick={() => setDialog({ art: 'einstellungen' })}><I n="sliders" /><span class="wort">{t('ui.einstellungen')}</span></button>
      </div>

      <div class="buehne">
        {!leisteZu && (
          <aside class="leiste">
            <header>
              <input class="feld" placeholder={t('ui.leiste.suchen')} value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} />
            </header>
            <div class="liste">
              {mitSessions.length > 0 && <div class="abschnitt">{t('ui.leiste.laufend')}</div>}
              {mitSessions.map((p) => <ProjektZeile p={p} />)}
              {favoriten.length > 0 && <div class="abschnitt">{t('ui.leiste.favoriten')}</div>}
              {favoriten.map((p) => <ProjektZeile p={p} />)}
              {sucht
                ? <>{uebrige.length > 0 && <div class="abschnitt">{t('ui.leiste.treffer')}</div>}{uebrige.map((p) => <ProjektZeile p={p} />)}</>
                : (
                  <>
                    {(uebrige.length > 0 || ausgeblendete.length > 0) && (
                      <button class="abschnitt klappe" aria-expanded={alleOffen} onClick={() => { setAlleOffen(!alleOffen); void ruf('einstellen', { alleProjekteOffen: !alleOffen }) }}>
                        <span class="pfeil">{alleOffen ? '▾' : '▸'}</span>{t('ui.leiste.alle', { n: uebrige.length })}
                      </button>
                    )}
                    {alleOffen && uebrige.map((p) => <ProjektZeile p={p} />)}
                    {alleOffen && ausgeblendete.length > 0 && (
                      <button class="abschnitt klappe leise" aria-expanded={ausgeblendetOffen} onClick={() => setAusgeblendetOffen(!ausgeblendetOffen)}>
                        <span class="pfeil">{ausgeblendetOffen ? '▾' : '▸'}</span>{t('ui.leiste.ausgeblendet', { n: ausgeblendete.length })}
                      </button>
                    )}
                    {alleOffen && ausgeblendetOffen && ausgeblendete.map((p) => <ProjektZeile p={p} />)}
                  </>
                )}
              {!passend.length && <div class="abschnitt">{t('ui.leiste.nichts')}</div>}
            </div>
            <footer>
              <button class="knopf" onClick={async () => { const p = await ruf<Projekt | null>('projektHinzufuegen'); if (p) { setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); void waehleProjekt(p.id) } }}><I n="folder" />{t('ui.verzeichnisHinzufuegen')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'projekt-neu' })}><I n="plus" />{t('ui.neuesProjekt')}</button>
            </footer>
          </aside>
        )}

        {!raum ? (
          <div class="bereich" style={{ flex: 1 }}><div class="inhalt"><div class="leer">
            <h2>{z.projekte.length ? t('ui.leer.waehle') : t('ui.leer.keinProjekt')}</h2>
            <p>{z.projekte.length ? t('ui.leer.waehleText') : t('ui.leer.keinProjektText')}</p>
            {!z.projekte.length && <div class="reihe">
              <button class="knopf haupt" onClick={async () => { const p = await ruf<Projekt | null>('projektHinzufuegen'); if (p) { setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); void waehleProjekt(p.id) } }}><I n="folder" />{t('ui.verzeichnisHinzufuegen')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'projekt-neu' })}><I n="plus" />{t('ui.neuesProjekt')}</button>
              <button class="knopf" onClick={() => setDialog({ art: 'einstellungen' })}>{t('ui.einstellungen')}</button>
            </div>}
          </div></div></div>
        ) : (
          <div class="arbeitsflaeche">
            <section class="bereich" style={{ width: linksBreite, flex: sicht === 'links' ? 1 : 'none', display: sicht === 'rechts' ? 'none' : 'flex' }}>
              <Leiste aktiv={aktivS} menue={menueBei} listeTitel={t('ui.leiste.alleSitzungen')}
                liste={() => reiterS.map((s) => ({ titel: `${s.id === aktivS ? '▸ ' : ''}${s.titel}`, neben: t(`ui.leiste.zustand.${led(s)}` as Schluessel), aktion: () => waehleSitzung(s.id) }))}
                plus={<button class="knopf plus icon" title={t('ui.sitzung.plusTitel')} aria-label={t('ui.sitzung.plusTitel')} onClick={sitzungsMenue}><I n="plus" /></button>}>
                {reiterS.map((s) => (
                  <div class={`reiter${s.id === aktivS ? ' aktiv' : ''}`} role="tab" tabIndex={0} title={`${s.titel}${s.zweck ? ` — ${s.zweck}` : ''}${s.cli ? ` · ${s.cli}` : ''}${s.frei ? ` · ${t('ui.sitzung.frei')}` : ''} · ${t('ui.sitzung.benennen')}`} onClick={() => waehleSitzung(s.id)} onDblClick={() => { offenesFeld.current = s.id; setBenenne(s.id) }}>
                    <span class={`led ${led(s)}`} />
                    {benenne === s.id
                      ? <input class="feld name" size={Math.max(8, s.titel.length)} maxLength={60} value={s.titel} title={t('ui.sitzung.benennenFeld')} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select() } }}
                          onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') benannt(s, (e.target as HTMLInputElement).value); if (e.key === 'Escape') benannt(s, null) }}
                          onBlur={(e) => benannt(s, (e.target as HTMLInputElement).value)} />
                      : <span class="titel">{s.titel}</span>}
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
              <div class="inhalt">
                {aktiveSitzung && aktiveSitzung.zustand !== 'beendet' && <TerminalFlaeche key={aktiveSitzung.id} sid={aktiveSitzung.id} projektId={raum.projekt.id} />}
                {aktiveSitzung && aktiveSitzung.zustand === 'beendet' && (
                  <div class="leer">
                    <h2>{t('ui.sitzung.istBeendet', { titel: aktiveSitzung.titel })}</h2>
                    {aktiveSitzung.ergebnis && <p style={{ color: 'var(--text)' }}>{aktiveSitzung.ergebnis}</p>}
                    <p>{aktiveSitzung.art === 'terminal' ? t('ui.sitzung.terminalNichtFortsetzen') : z.clis.find((c) => c.id === aktiveSitzung.cli)?.fortsetzenGenau ? t('ui.sitzung.fortsetzenGenau') : t('ui.sitzung.fortsetzenLetzte')}</p>
                    <div class="reihe">
                      {aktiveSitzung.art === 'cli' && <button class="knopf haupt" onClick={() => void versuche(() => ruf('sitzungFortsetzen', aktiveSitzung.id))}>{t('ui.sitzung.fortsetzen')}</button>}
                      <button class="knopf" onClick={async () => { await ruf('sitzungEntfernen', aktiveSitzung.id); T.vergessen(aktiveSitzung.id); setAktivS(laufende.at(-1)?.id ?? null); void auffrischen() }}>{t('ui.sitzung.loeschen')}</button>
                    </div>
                  </div>
                )}
                {!aktiveSitzung && (
                  <div class="leer">
                    <h2>{t('ui.sitzung.keine')}</h2>
                    <p>{t('ui.sitzung.keineText')}</p>
                    <div class="reihe">
                      {clisDa.map((c) => <button class={`knopf${c.id === raum.projekt.cli ? ' haupt' : ''}`} onClick={() => void starteSitzung({ projektId: raum.projekt.id, cli: c.id })}>{t('ui.sitzung.starten', { name: c.name })}</button>)}
                      {!clisDa.length && <p>{t('ui.sitzung.keineCli')}</p>}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {sicht === 'beide' && <div class="teiler raster" onMouseDown={ziehen} title={t('ui.teiler')} />}

            <section class="bereich" style={{ flex: 1, display: sicht === 'links' ? 'none' : 'flex' }}>
              <Leiste aktiv={aktivR} menue={menueBei} listeTitel={t('ui.leiste.alleReiter')}
                liste={() => reiter.map((r) => ({ titel: `${r.key === aktivR ? '▸ ' : ''}${r.titel}`, neben: t(`ui.leiste.art.${r.art}` as Schluessel), aktion: () => setAktivR(r.key) }))}
                plus={<>
                  {(() => { const db = raum.artefakte.find((a) => a.typ === 'dateien'); return db ? <button class={`knopf dateien icon${aktivR === artKey(raum.projekt.id, db.id) ? ' an' : ''}`} title={t('ui.reiter.dateienTitel')} aria-label={t('ui.reiter.dateienTitel')} onClick={() => oeffneArtefakt(db)}><I n="folder" /></button> : null })()}
                  <button class="knopf plus icon" title={t('ui.reiter.plusTitel')} aria-label={t('ui.reiter.plusTitel')} onClick={artefaktMenue}><I n="plus" /></button>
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
                  <button class="knopf" title={t('ui.verlauf.titel')} onClick={() => oeffneAdresse(`${stand.current.z!.basis}/p/${raum.projekt.id}/verlauf/${aktiverReiter.art === 'artefakt' ? aktiverReiter.id ?? '' : ''}`, aktiverReiter.art === 'artefakt' ? t('ui.verlauf.von', { titel: aktiverReiter.titel }) : t('ui.verlauf'))}><I n="clock" /><span class="wort">{t('ui.verlauf')}</span></button>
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
            </section>
          </div>
        )}
      </div>

      <div class="fuss">
        {raum ? (
          <>
            <button class="knopf" title={t('ui.pj.knopfTitel')} onClick={() => setDialog({ art: 'projekt' })}><I n="edit" />{t('ui.pj.knopf')}</button>
            <span class="pfad mono" title={raum.projekt.pfad}>{raum.projekt.pfad}</span>
            <span class="frei" />
            {raum.dienste.map((d) => (
              <button class={`dienst${d.gemeinsam ? (d.freigegeben ? ' gemeinsam' : ' unbestaetigt') : ''}`} title={`${d.url}\n${d.start}${d.gemeinsam ? `\n${t(d.freigegeben ? 'ui.fuss.dienstGemeinsam' : 'ui.fuss.dienstUnbestaetigt')}` : ''}`} onClick={() => { if (d.gemeinsam && !d.freigegeben) setDialog({ art: 'dienst-start', dienst: d, projektId: raum.projekt.id }); else if (d.laeuft) oeffneAdresse(d.url, d.name); else if (d.freigegeben) void versuche(() => ruf('dienstStarten', raum.projekt.id, d.name, false)).then(() => auffrischen()); else setDialog({ art: 'dienst-start', dienst: d, projektId: raum.projekt.id }) }}>
                <span class={`led ${d.laeuft ? 'an' : 'aus'}`} />{d.name}
              </button>
            ))}
            <button class="knopf" onClick={() => setDialog({ art: 'dienst' })}><I n="plus" />{t('ui.dienstHinterlegen')}</button>
            {aktiveSitzung?.schlange ? <button class="knopf" title={t('ui.fuss.schlangeTitel')} onClick={() => void versuche(() => ruf('jetztZustellen', aktiveSitzung.id))}>{t('ui.fuss.schlange', { n: aktiveSitzung.schlange })}</button> : null}
            <span class="leise">{t('ui.fuss.beimOeffnen')}</span>
            <select class="feld" value={raum.projekt.autostart} onChange={(e) => { const v = (e.target as HTMLSelectElement).value as Projekt['autostart']; void ruf('projektAendern', raum.projekt.id, { autostart: v }); setRaum({ ...raum, projekt: { ...raum.projekt, autostart: v } }) }}>
              <option value="nein">{t('ui.fuss.autostart.nein')}</option><option value="neu">{t('ui.fuss.autostart.neu')}</option><option value="fortsetzen">{t('ui.fuss.autostart.fortsetzen')}</option>
            </select>
            <select class="feld" title={t('ui.fuss.cliTitel')} value={raum.projekt.cli} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; void ruf('projektAendern', raum.projekt.id, { cli: v }); setRaum({ ...raum, projekt: { ...raum.projekt, cli: v } }) }}>
              {z.clis.map((c: Cli) => <option value={c.id} disabled={!c.da}>{c.name}{c.da ? '' : t('ui.fuss.cliFehlt')}</option>)}
            </select>
          </>
        ) : <span class="leise">{t('ui.fuss.keinProjekt')}</span>}
      </div>

      {eingangOffen && (
        <div class="eingang">
          <header><h2>{t('ui.eingang')}</h2><button class="knopf flach" onClick={() => setEingangOffen(false)}><I n="close" />{t('ui.schliessen')}</button></header>
          <div class="rumpf">
            {!eingang.length && <div class="posten"><span class="leise">{t('ui.eingang.leer')}</span></div>}
            {eingang.map((p) => (
              <div class="posten">
                <div class="kopfzeile"><span class="art">{t(`ui.eingang.art.${p.art}`)}</span><span>{p.projekt}</span><span>{new Date(p.zeit).toLocaleTimeString(gebiet(), { hour: '2-digit', minute: '2-digit' })}</span></div>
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
                {p.art !== 'frage' && (
                  <div class="reihe">
                    <button class="knopf" onClick={async () => {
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
                      if (p.art === 'lieferung' && p.text) void ruf('zeigeDatei', p.projektId, p.text).catch(() => undefined)
                      if (p.art === 'schlange' && p.sitzung) { const sid = p.sitzung; void versuche(() => ruf('jetztZustellen', sid)) }
                      setEingangOffen(false)
                    }}>{p.art === 'schlange' ? t('ui.eingang.jetzt') : p.art === 'dienst' ? t('ui.eingang.pruefen') : t('ui.eingang.hin')}</button>
                    {p.art === 'anfrage' && <button class="knopf flach" title={t('ui.eingang.zurueckziehenTitel')} onClick={() => void versuche(() => ruf('anfrageZurueckziehen', p.projektId, p.kennung)).then(ladeEingang)}>{t('ui.eingang.zurueckziehen')}</button>}
                    {p.art === 'lieferung' && <button class="knopf flach" onClick={() => void ruf('anfrageGesehen', p.projektId, p.kennung).then(ladeEingang)}>{t('ui.eingang.gesehen')}</button>}
                    {p.art === 'hinweis' && <button class="knopf flach" onClick={() => { setHinweise((hs) => hs.filter((x) => x.id !== p.kennung)); void ruf('hinweisGesehen', p.projektId, p.kennung) }}>{t('ui.eingang.gesehen')}</button>}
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
              <button class="punkt" onClick={() => p.aktion?.()}>{p.titel}{p.neben ? <span class="neben">{p.neben}</span> : null}</button>
            ))}
          </div>
        </div>
      )}

      {dialog && (raum || dialog.art === 'einstellungen' || dialog.art === 'projekt-neu') && <Dialoge dialog={dialog}
        projektNeu={async (np) => { setDialog(null); if (z) setZ({ ...z, projekte: await ruf<Projekt[]>('projekteSuchen') }); await waehleProjekt(np.id) }} raum={raum!} z={z} zu={() => setDialog(null)} melde={melde} setZ={setZ} thema={thema} setThema={setThema} gestaltung={gestaltung} setGestaltung={setGestaltung}
        sprachwechsel={() => {
          document.documentElement.lang = sprache()
          // Reiter, deren Titel das Deck selbst vergeben hat (Verlauf, neuer Reiter), tragen ihn in der neuen Sprache weiter.
          const eigene: Schluessel[] = ['ui.verlauf', 'ui.reiter.neu']
          setReiter((rs) => rs.map((r) => {
            const k = eigene.find((x) => (Object.keys(SPRACHEN) as Sprache[]).some((s) => tIn(s, x) === r.titel))
            return k ? { ...r, titel: t(k) } : r
          }))
          // Die Typseiten holen ihre Texte beim Laden: alle offenen Ansichten neu laden.
          for (const wv of ansichten.values()) { try { wv.reload() } catch { /* lädt noch */ } }
        }}
        starte={async (o) => { const s = await starteSitzung(o); if (s) setDialog(null) }}
        fertig={async (a) => { setDialog(null); await auffrischen(); if (a) oeffneArtefakt(a) }} />}

      {palette && z && <Palette fest={paletteFest()} hier={raum?.projekt.id} waehle={(tr) => void waehleTreffer(tr)} zu={() => setPalette(false)} />}

      {meldung && <div class="meldung" onClick={() => setMeldung(null)}>{meldung}</div>}
    </>
  )

  function ProjektZeile({ p }: { p: Projekt }) {
    const n = achtungJe(p.id)
    return (
      <div class={`projekt${raum?.projekt.id === p.id ? ' aktiv' : ''}${laufend[p.id] ? ' laeuft' : ''}${p.ausgeblendet ? ' blass' : ''}`} onClick={() => void waehleProjekt(p.id)} title={p.pfad}>
        <span class="name">{p.name}</span>
        {laufend[p.id] ? <span class="sessions" title={t(laufend[p.id] === 1 ? 'ui.leiste.sessions.eins' : 'ui.leiste.sessions.viele', { n: laufend[p.id] })}>{laufend[p.id]}</span> : null}
        {n ? <span class="zaehler">{n}</span> : null}
        {!p.favorit && !laufend[p.id] && (
          <button class="blende" title={t(p.ausgeblendet ? 'ui.leiste.einblenden' : 'ui.leiste.ausblenden')} onClick={(e) => { e.stopPropagation(); projektSetzen(p.id, { ausgeblendet: !p.ausgeblendet }) }}>{p.ausgeblendet ? '+' : '−'}</button>
        )}
        <button class={`stern${p.favorit ? ' an' : ''}`} title={p.favorit ? t('ui.leiste.favoritWeg') : t('ui.leiste.favoritMerken')} onClick={(e) => { e.stopPropagation(); projektSetzen(p.id, { favorit: !p.favorit, ...(p.favorit ? {} : { ausgeblendet: false }) }) }}>{p.favorit ? '★' : '☆'}</button>
      </div>
    )
  }
}

render(<App />, document.getElementById('app')!)
