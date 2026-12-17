/**
 * Artefaktbereich als eigenes Fenster (R-81), Seite der Oberfläche. Dieselbe Oberfläche läuft zweimal:
 * - im Hauptfenster mit Projektleiste, Sessions, Eingang, Sprache und allem, was nur einmal laufen darf;
 * - im Artefaktfenster (`?modus=artefakte`) nur mit dem rechten Bereich: Reiter, Ansichten, Hinweisbänder, Markieren
 *   und Rückmeldung. Es spricht den Kern selbst an, startet aber keine Session, kein Mikrofon und kein Terminal.
 *
 * Das Hauptfenster bleibt maßgeblich: es wählt das Projekt, kennt die Session im Fokus und die Verknüpfungen und
 * schreibt das Layout. Es schickt dem Artefaktfenster einen Abgleich und, was dort zu öffnen ist (`coop zeigen`,
 * Palette, Verweise im Terminal). Das Artefaktfenster meldet seine Reiter zurück; holt der Mensch den Bereich zurück,
 * stehen sie wieder im Hauptfenster. Die Nachrichten reicht die Hülle durch (`src/shell/artefaktfenster.ts`).
 */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { deck, fenster, type Artefakt } from './bruecke'
import type { Verknuepfung } from '../core/konnektor'
import type { AnsichtSchrift } from '../core/diktat-feld'
import { I } from './icon'
import { t } from '../texte'

const angaben = new URLSearchParams(location.search)
/** Diese Oberfläche ist das Artefaktfenster. */
export const NUR_ARTEFAKTE = angaben.get('modus') === 'artefakte'

/**
 * Ereignisse des Kerns, die das Artefaktfenster nicht angehen: Terminal, Sprache, Fragen und was das Hauptfenster
 * entscheidet (`coop zeigen`, Aktionen aus Artefakten, Projektliste). Sonst liefe etwa eine Ansage zweimal.
 */
const NUR_HAUPTFENSTER = new Set(['ausgabe', 'neu-verbunden', 'frage', 'fernbedienung', 'zuhoeren', 'vorlesen', 'fensterbild', 'zeigen', 'aktion', 'projekte', 'heimat'])
export const ereignisHier = (name: string): boolean => !NUR_ARTEFAKTE || !NUR_HAUPTFENSTER.has(name)

/** Was das Artefaktfenster vom Hauptfenster weiß. */
export interface Abgleich { art: 'abgleich'; pid: string | null; aktivS: string | null; verkn: Record<string, Verknuepfung>; thema: string; gestaltung: string; dichte?: string; sprache: string }
/** Nachrichten des Hauptfensters an das Artefaktfenster. */
export type AnArtefakte =
  | Abgleich
  | { art: 'oeffne'; pid: string; artefakt?: Artefakt; ref?: string; adresse?: string; titel?: string }
  | { art: 'schliesse'; pid: string; key: string }
  | { art: 'hilfe'; pid: string }
  /** Erkannter Text für das Feld in einer Ansicht dieses Fensters (R-94). */
  | { art: 'diktat'; key: string; was: AnsichtSchrift }
/** Reiter des Artefaktfensters, wie das Hauptfenster sie ins Layout schreibt und beim Zurückholen übernimmt. */
export interface Stand<R> { art: 'stand'; pid: string; reiter: R[]; aktivNr: number }
/** Nachrichten des Artefaktfensters an das Hauptfenster. */
export type AnHaupt<R> =
  | Stand<R>
  | { art: 'verkn'; sid: string; v: Verknuepfung | null }
  | { art: 'sitzung'; o: Record<string, unknown> }
  /** Das Feld mit Fokus in einer Ansicht dieses Fensters, sobald es vorn ist; null: keines (R-94). */
  | { art: 'feld'; ziel: FeldHier | null }
  /** Diktat oder Zuhören per Taste in diesem Fenster; aufgenommen wird im Hauptfenster, das allein das Mikrofon hat. */
  | { art: 'aktion'; aktion: 'diktat' | 'zuhoeren'; ziel: FeldHier | null }

/** Ein Feld in einer Ansicht des Artefaktfensters: Schlüssel des Reiters und sein Titel für die Zielanzeige. */
export interface FeldHier { key: string; titel: string }

const senden = (n: unknown) => { void fenster('ausklinkenSenden', n).catch(() => undefined) }

export interface Ausklinken<R> {
  /** Hauptfenster: der Bereich ist ein eigenes Fenster. */
  geloest: boolean
  /** Hauptfenster: die Reiter, die das Artefaktfenster zuletzt gemeldet hat. */
  fremd: Stand<R> | null
  /** Artefaktfenster: hängt es am Hauptfenster? */
  angedockt: boolean
  /** Hauptfenster: ist der Bereich gelöst, geht die Nachricht ans Artefaktfenster, und es gibt `true`. */
  umleiten: (n: AnArtefakte) => boolean
  /** Artefaktfenster: Nachricht ans Hauptfenster (im Hauptfenster ohne Wirkung). */
  an: (n: AnHaupt<R>) => void
  /**
   * Hauptfenster: den Bereich lösen. Die Reiter gehen, wie sie sind, an das neue Fenster, auch die ohne Platz im
   * Layout (Dateien, die über eine Adresse offen sind); `sichern` schreibt vorher das Layout.
   */
  loesen: (uebergabe: Omit<Stand<R>, 'art'>, sichern: () => Promise<unknown>) => Promise<void>
  /** Artefaktfenster: die Reiter aus dem Hauptfenster, einmal, wenn sie zu diesem Projekt gehören. */
  uebergabe: (pid: string) => Stand<R> | null
  /** Den Bereich zurückholen, aus beiden Fenstern. */
  zurueck: () => void
  /** Das andere Fenster nach vorn holen. */
  wechseln: () => void
}

export function useAusklinken<R>(p: {
  /** Hauptfenster: der Abgleich, wie er gerade ist; geht bei jeder Änderung an das Artefaktfenster. */
  abgleich: Omit<Abgleich, 'art'>
  /** Artefaktfenster: Projekt und Reiter, wie sie gerade sind; gehen bei jeder Änderung an das Hauptfenster. */
  stand: Omit<Stand<R>, 'art' | 'pid'> & { pid: string | null }
  /** Hauptfenster: der Bereich kommt zurück, mit den Reitern, die das Artefaktfenster zuletzt hatte. */
  zurueckGeholt: (stand: Stand<R> | null) => void
  /** Eine Nachricht des anderen Fensters (außer dem Stand, den der Haken selbst hält). */
  nachricht: (n: AnArtefakte | AnHaupt<R>) => void
}): Ausklinken<R> {
  const [geloest, setGeloest] = useState(!NUR_ARTEFAKTE && angaben.get('artefakte') === 'geloest')
  const [fremd, setFremd] = useState<Stand<R> | null>(null)
  const [angedockt, setAngedockt] = useState(false)
  const geloestRef = useRef(geloest)
  geloestRef.current = geloest
  const fremdRef = useRef(fremd)
  fremdRef.current = fremd
  const aktuell = useRef(p)
  aktuell.current = p
  const uebergabeRef = useRef<Stand<R> | null>(null)

  useEffect(() => {
    deck.bei((name, ...a) => {
      if (name === 'ausklinken') {
        const o = (a[0] ?? {}) as { geloest?: boolean; zustand?: string }
        if (NUR_ARTEFAKTE) return setAngedockt(o.zustand === 'angedockt')
        if (o.geloest === geloestRef.current) return
        geloestRef.current = o.geloest === true
        if (!o.geloest) { aktuell.current.zurueckGeholt(fremdRef.current); setFremd(null) }
        setGeloest(o.geloest === true)
        return
      }
      if (name !== 'ausklinken-nachricht' || !a[0] || typeof a[0] !== 'object') return
      const n = a[0] as AnArtefakte | AnHaupt<R>
      if (!NUR_ARTEFAKTE && n.art === 'stand') { fremdRef.current = n; return setFremd(n) }
      aktuell.current.nachricht(n)
    })
    // Das Artefaktfenster holt die Reiter beim Lösen und den letzten Abgleich, den das Hauptfenster vor seinem Start geschickt hat.
    if (NUR_ARTEFAKTE) {
      void (async () => {
        uebergabeRef.current = await fenster<Stand<R> | null>('ausklinkenUebergabe').catch(() => null)
        const n = await fenster<AnArtefakte | null>('ausklinkenAbgleich').catch(() => null)
        if (n) aktuell.current.nachricht(n)
      })()
    }
  }, [])

  // Hauptfenster → Artefaktfenster: Projekt, Session im Fokus, Verknüpfungen, Thema und Sprache.
  const abgleich = JSON.stringify(p.abgleich)
  useEffect(() => { if (!NUR_ARTEFAKTE && geloest) senden({ art: 'abgleich', ...p.abgleich }) }, [abgleich, geloest])
  // Artefaktfenster → Hauptfenster: die Reiter, für das Layout und fürs Zurückholen.
  const stand = JSON.stringify(p.stand)
  useEffect(() => { if (NUR_ARTEFAKTE && p.stand.pid) senden({ art: 'stand', ...p.stand }) }, [stand])

  const umleiten = useRef((n: AnArtefakte) => {
    if (NUR_ARTEFAKTE || !geloestRef.current) return false
    senden(n)
    return true
  }).current
  const an = useRef((n: AnHaupt<R>) => { if (NUR_ARTEFAKTE) senden(n) }).current
  const loesen = useRef(async (uebergabe: Omit<Stand<R>, 'art'>, sichern: () => Promise<unknown>) => {
    if (NUR_ARTEFAKTE || geloestRef.current) return
    await sichern().catch(() => undefined)
    // Bis das Artefaktfenster selbst meldet, gelten diese Reiter fürs Layout und fürs Zurückholen.
    const stand: Stand<R> = { art: 'stand', ...uebergabe }
    fremdRef.current = stand
    setFremd(stand)
    // Linke Kante des Artefaktbereichs im Fenster: dort wird geteilt.
    const bereich = document.querySelector('.arbeitsflaeche > .bereich:last-child')
    await fenster('artefakteLoesen', Math.round(bereich?.getBoundingClientRect().left ?? innerWidth / 2), stand)
  }).current
  const uebergabe = useRef((pid: string) => {
    const u = uebergabeRef.current
    if (!u || u.pid !== pid) return null
    uebergabeRef.current = null
    return u
  }).current
  const zurueck = useRef(() => { void fenster('artefakteZurueck') }).current
  const wechseln = useRef(() => { void fenster('fensterWechseln') }).current
  return { geloest, fremd, angedockt, umleiten, an, loesen, zurueck, wechseln, uebergabe }
}

/**
 * Die drei Sicht-Knöpfe, wenn der Bereich gelöst ist, in beiden Fenstern gleich und an derselben Stelle wie im
 * gemeinsamen Fenster: Session holt das Hauptfenster nach vorn, Beide holt den Bereich zurück, Artefakt holt das
 * Artefaktfenster nach vorn. Der Knopf des Fensters, in dem man ist, steht an und tut nichts.
 */
export function FensterSicht(p: { hier: 'haupt' | 'artefakte'; zurueck: () => void; wechseln: () => void }) {
  const knopf = (wer: 'haupt' | 'beide' | 'artefakte') => {
    const hier = wer === p.hier
    const titel = hier ? t('ui.ausklinken.hierTitel') : wer === 'beide' ? t('ui.ausklinken.zurueckTitel') : t(wer === 'haupt' ? 'ui.ausklinken.zumHauptTitel' : 'ui.ausklinken.zuArtefaktenTitel')
    return (
      <button class={`knopf${hier ? ' an' : ''}`} aria-pressed={hier} title={titel} onClick={hier ? undefined : wer === 'beide' ? p.zurueck : p.wechseln}>
        <I n={wer === 'haupt' ? 'view-left' : wer === 'beide' ? 'view-both' : 'view-right'} /><span class="wort">{t(wer === 'haupt' ? 'ui.sicht.links' : wer === 'beide' ? 'ui.sicht.beide' : 'ui.sicht.rechts')}</span>
      </button>
    )
  }
  return <>{knopf('haupt')}{knopf('beide')}{knopf('artefakte')}</>
}

/** Kopfzeile des Artefaktfensters: Name des Projekts, ob es angedockt ist, die Sicht-Knöpfe wie im Hauptfenster. */
export function ArtefaktKopf(p: { projekt: string; angedockt: boolean; zurueck: () => void; wechseln: () => void; worte: boolean; klappe: ComponentChildren; kopfEl: { current: HTMLDivElement | null } }) {
  useEffect(() => { document.title = p.projekt ? `${p.projekt} · ${t('ui.ausklinken.fenster')}` : t('ui.ausklinken.fenster') }, [p.projekt])
  return (
    <div class={`kopf${p.worte ? ' beschriftet' : ''}`} ref={p.kopfEl}>
      <span class="marke">Coop <i>Deck</i></span>
      <span class="projektname">{p.projekt}</span>
      <span class="frei" />
      <span class="leise" role="img" aria-label={t(p.angedockt ? 'ui.ausklinken.angedockt' : 'ui.ausklinken.geloest')} title={`${t(p.angedockt ? 'ui.ausklinken.angedockt' : 'ui.ausklinken.geloest')}: ${t(p.angedockt ? 'ui.ausklinken.angedocktTitel' : 'ui.ausklinken.geloestTitel')}`}><I n={p.angedockt ? 'link' : 'external'} /></span>
      {p.klappe}
      <span class="gruppe" title={t('ui.kopf.bereicheTitel')}><FensterSicht hier="artefakte" zurueck={p.zurueck} wechseln={p.wechseln} /></span>
    </div>
  )
}
