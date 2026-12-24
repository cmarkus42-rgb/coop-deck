/**
 * Dialog „Einstellungen“ (R-87): links die Bereiche als Seitenleiste nach dem Baustein Navigation von NeonCipher,
 * rechts der gewählte Bereich. Die Leiste zeigt je Bereich, ob er bereit ist, und ob dort etwas nicht übernommen ist.
 *
 * Haken und Auswahlen wirken sofort; Textfelder sammeln sich als Entwurf (`gemeinsam.tsx`). Ein offener Entwurf zeigt
 * unten „Übernehmen / Verwerfen“; wer den Bereich wechselt oder den Dialog schließt, wird gefragt, statt still zu
 * verlieren, was er eingetippt hat.
 */
import { useEffect, useRef, useState } from 'preact/hooks'
import { ruf, type MobilLage, type SprachLage, type TelegramLage } from '../bruecke'
import { t, type Schluessel } from '../../texte'
import { I } from '../icon'
import { RechnerAbschnitt } from '../rechner'
import { fehlerText, LAMPE_LED, type BereichProps, type Entwurf, type HelferLage, type Lagen, type Lampe } from './gemeinsam'
import { Allgemein } from './allgemein'
import { Darstellung } from './darstellung'
import { Ordner } from './ordner'
import { Stimme } from './stimme'
import { Hilfsmodell } from './hilfsmodell'
import { Handy, Telegram } from './verbindungen'
import { Aktualisierung } from './aktualisierung'

export type Bereich = 'allgemein' | 'darstellung' | 'ordner' | 'stimme' | 'helfer' | 'aktualisierung' | 'handy' | 'telegram' | 'rechner'

const GRUPPEN: { titel: Schluessel; bereiche: Bereich[] }[] = [
  { titel: 'ui.einst.g.deck', bereiche: ['allgemein', 'darstellung', 'ordner', 'stimme', 'helfer', 'aktualisierung'] },
  { titel: 'ui.einst.g.verbindungen', bereiche: ['handy', 'telegram', 'rechner'] },
]
const ICON: Record<Bereich, string> = { allgemein: 'user', darstellung: 'eye', ordner: 'folder', stimme: 'mic', helfer: 'chip', aktualisierung: 'refresh', handy: 'link', telegram: 'send', rechner: 'server' }
const ALLE = GRUPPEN.flatMap((g) => g.bereiche)
const GEMERKT = 'coop-deck.einstellungen.bereich'

/** Hält das Schließen über den Schleier an, solange ein Entwurf offen ist (`dialoge.tsx`). */
export const einstellWache: { halt?: () => boolean } = {}

export function Einstellungen(p: Omit<BereichProps, 'entwurf'> & { bereich?: Bereich; zu: () => void }) {
  const [bereich, setBereich] = useState<Bereich>(() => {
    const g = p.bereich ?? (localStorage.getItem(GEMERKT) as Bereich | null)
    return g && ALLE.includes(g) ? g : 'allgemein'
  })
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  /** Wohin es gehen soll, wenn die Frage nach dem offenen Entwurf beantwortet ist. */
  const [frage, setFrage] = useState<Bereich | 'zu' | null>(null)
  const [fehler, setFehler] = useState('')
  const [arbeitet, setArbeitet] = useState(false)
  const [lagen, setLagen] = useState<Lagen>({})
  const offen = useRef<Entwurf | null>(null)
  offen.current = entwurf

  // Die Lagen tragen Texte aus dem Kern: nach einem Wechsel der Sprache neu holen.
  useEffect(() => {
    const hole = <K extends keyof Lagen>(k: K, methode: string) => void ruf<Lagen[K]>(methode).then((v) => setLagen((l) => ({ ...l, [k]: v }))).catch(() => { /* Kern ohne diese Methode */ })
    hole('sprache', 'spracheLage'); hole('mobil', 'mobilLage'); hole('telegram', 'telegramLage'); hole('helfer', 'helferLage'); hole('rechner', 'rechnerListe')
  }, [p.z.kern.anzeigesprache])

  const gehe = (ziel: Bereich | 'zu') => {
    setFrage(null); setFehler('')
    if (ziel === 'zu') return p.zu()
    setBereich(ziel)
    localStorage.setItem(GEMERKT, ziel)
  }
  const wechsle = (ziel: Bereich | 'zu') => { if (ziel === bereich) return; if (offen.current) setFrage(ziel); else gehe(ziel) }
  useEffect(() => {
    einstellWache.halt = () => { if (!offen.current) return false; setFrage('zu'); return true }
    return () => { einstellWache.halt = undefined }
  }, [])
  const uebernehmen = async () => {
    if (!entwurf) return
    setArbeitet(true)
    try { await entwurf.uebernehmen(); setFehler(''); if (frage) gehe(frage) } catch (e) { setFehler(fehlerText(e)); setFrage(null) } finally { setArbeitet(false) }
  }
  const verwerfen = () => { entwurf?.verwerfen(); setFehler(''); if (frage) gehe(frage) }

  const sprache = p.z.kern.sprache ?? {}
  const lampe = (b: Bereich): Lampe | null => {
    const { sprache: s, helfer: h, mobil: m, telegram: tg, rechner: r } = lagen
    if (b === 'stimme') return !s ? null : s.erkennung ? 'bereit' : sprache.modell || sprache.ausgabe ? 'fehlt' : 'aus'
    if (b === 'helfer') return !h ? null : !h.an ? 'aus' : h.lokal.url || h.gateway.url ? 'bereit' : 'fehlt'
    if (b === 'handy') return !m ? null : !m.an ? 'aus' : m.fehler ? 'fehlt' : 'bereit'
    if (b === 'telegram') return !tg ? null : !tg.an ? 'aus' : tg.bereit ? 'bereit' : 'fehlt'
    if (b === 'rechner') return !r?.length ? null : r.some((x) => x.aktiv && x.zustand !== 'verbunden') ? 'fehlt' : r.some((x) => x.zustand === 'verbunden') ? 'bereit' : 'aus'
    return null
  }

  const bp: BereichProps = { ...p, entwurf: setEntwurf }
  const neu = <K extends keyof Lagen>(k: K) => (v: NonNullable<Lagen[K]>) => setLagen((l) => ({ ...l, [k]: v }))
  return (
    <div class="dialog einst">
      <header><h2>{t('ui.einstellungen')}</h2></header>
      <div class="einst-koerper">
        <nav class="einst-nav" aria-label={t('ui.einst.navLabel')}>
          {GRUPPEN.map((g) => (
            <>
              <span class="einst-nav-gruppe">{t(g.titel)}</span>
              {g.bereiche.map((b) => {
                const l = lampe(b)
                return (
                  <button class="einst-nav-punkt" aria-current={b === bereich ? 'page' : undefined} onClick={() => wechsle(b)}>
                    <I n={ICON[b]} />
                    <span class="name">{t(`ui.einst.b.${b}` as Schluessel)}</span>
                    {b === bereich && entwurf && <span class="offen-marke" title={t('ui.einst.offen')} aria-label={t('ui.einst.offen')} />}
                    {l && <span class={`led ${LAMPE_LED[l]}`} title={t(`ui.einst.l.${l}` as Schluessel)} aria-label={t(`ui.einst.l.${l}` as Schluessel)} />}
                  </button>
                )
              })}
            </>
          ))}
        </nav>
        <div class="rumpf" key={bereich}>
          {bereich === 'allgemein' && <Allgemein {...bp} />}
          {bereich === 'darstellung' && <Darstellung {...bp} />}
          {bereich === 'ordner' && <Ordner {...bp} />}
          {bereich === 'stimme' && <Stimme {...bp} lage={lagen.sprache} neu={neu('sprache') as (l: SprachLage) => void} />}
          {bereich === 'aktualisierung' && <Aktualisierung {...bp} />}
          {bereich === 'helfer' && <Hilfsmodell {...bp} lage={lagen.helfer} neu={neu('helfer') as (l: HelferLage) => void} />}
          {bereich === 'handy' && <Handy {...bp} lage={lagen.mobil} neu={neu('mobil') as (l: MobilLage) => void} />}
          {bereich === 'telegram' && <Telegram {...bp} lage={lagen.telegram} neu={neu('telegram') as (l: TelegramLage) => void} />}
          {bereich === 'rechner' && <RechnerAbschnitt ohneTitel liste={(r) => setLagen((l) => ({ ...l, rechner: r }))} />}
        </div>
      </div>
      <footer class={entwurf ? 'offen' : undefined}>
        {fehler && <span class="einst-fehler">{fehler}</span>}
        {!fehler && entwurf && <span class="einst-stand">{frage ? t('ui.einst.offenFrage', { bereich: t(`ui.einst.b.${bereich}` as Schluessel) }) : t('ui.einst.offen')}</span>}
        {frage && <button class="knopf flach" disabled={arbeitet} onClick={() => setFrage(null)}>{t('ui.einst.weiter')}</button>}
        {entwurf && <button class="knopf flach" disabled={arbeitet} onClick={verwerfen}>{t('ui.einst.verwerfen')}</button>}
        {entwurf && <button class="knopf haupt" disabled={arbeitet} onClick={() => void uebernehmen()}>{t('ui.einst.uebernehmen')}</button>}
        {!entwurf && <button class="knopf haupt" onClick={() => wechsle('zu')}>{t('ui.fertig')}</button>}
      </footer>
    </div>
  )
}
