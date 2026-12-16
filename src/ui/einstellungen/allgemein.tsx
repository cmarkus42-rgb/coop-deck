/** Bereich „Allgemein“: Sprache der Oberfläche, dein Name, Name dieses Rechners, Sessions ohne Rückfragen. */
import { useState } from 'preact/hooks'
import { ruf, type Zustand } from '../bruecke'
import { SPRACHEN, setzeSprache, t, type Sprache } from '../../texte'
import { mitTeilen, useEntwurf, type BereichProps } from './gemeinsam'

export function Allgemein(p: BereichProps) {
  const [frei, setFrei] = useState(p.z.kern.ohneRueckfragen)
  const kern = p.z.kern
  const e = useEntwurf({ name: kern.name ?? '', rechner: kern.rechner?.name ?? '' }, async (w) => {
    let k = p.z.kern
    if (w.name !== (k.name ?? '')) k = await ruf<Zustand['kern']>('kernEinstellen', { name: w.name })
    if (k.rechner && w.rechner !== k.rechner.name) k = { ...k, rechner: await ruf<Zustand['kern']['rechner']>('rechnerBenennen', w.rechner) }
    p.setZ({ ...p.z, kern: k })
  }, p.entwurf)
  /** Anzeigesprache wechseln: Kern, eigene Texte, Zustand der App (rendert alles neu), offene Ansichten. */
  const waehleSprache = async (anzeigesprache: Sprache) => {
    const k = await ruf<Zustand['kern']>('kernEinstellen', { anzeigesprache })
    setzeSprache(k.anzeigesprache)
    p.setZ({ ...p.z, kern: k })
    p.sprachwechsel()
  }
  return (
    <>
      <label>{t('ui.einst.sprache')}
        <select class="feld" value={kern.anzeigesprache} onChange={(ev) => void waehleSprache((ev.target as HTMLSelectElement).value as Sprache)}>
          {(Object.keys(SPRACHEN) as Sprache[]).map((s) => <option value={s}>{SPRACHEN[s]}</option>)}
        </select>
      </label>
      <span class="leise">{t('ui.einst.spracheHinweis')}</span>
      <label>{t('ui.einst.name')}{e.feld('name', '', { mono: false })}</label>
      {/* Ein Kern älterer Fassung nennt keinen Rechner; die Einstellungen müssen trotzdem aufgehen. */}
      {kern.rechner && <>
        <label>{t('ui.einst.rechner')}{e.feld('rechner', '', { mono: false })}</label>
        <span class="leise">{t('ui.einst.rechnerHinweis', { kennung: kern.rechner.kennung.slice(0, 8) })}</span>
      </>}
      <h3>{t('ui.einst.sessions')}</h3>
      <label class="haken"><input type="checkbox" checked={frei} onChange={async (ev) => {
        const v = (ev.target as HTMLInputElement).checked
        setFrei(v)
        p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('kernEinstellen', { ohneRueckfragen: v }) })
      }} /><span>{t('ui.einst.frei')}</span></label>
      <span class="leise">{mitTeilen(t('ui.einst.freiHinweis'), {
        claude: <span class="mono">--dangerously-skip-permissions</span>,
        codex: <span class="mono">--dangerously-bypass-approvals-and-sandbox</span>,
        opencode: <span class="mono">--auto</span>,
      })}</span>
    </>
  )
}
