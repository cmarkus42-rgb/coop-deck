/** Bereich „Ordner“: wo das Deck Projekte und Designsysteme sucht, und wohin es hergeholte Projekte legt (R-72). */
import { useEffect, useState } from 'preact/hooks'
import { ruf, type Zustand } from '../bruecke'
import { t } from '../../texte'
import { useEntwurf, type BereichProps } from './gemeinsam'

const zeilen = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

export function Ordner(p: BereichProps) {
  const [design, setDesign] = useState<string[]>([])
  const [stand, setStand] = useState<{ projekte?: number; systeme?: number }>({})
  useEffect(() => { void ruf<string[]>('designOrdner').then((o) => setDesign(o ?? [])) }, [])
  const e = useEntwurf({ wurzeln: p.z.wurzeln.join('\n'), design: design.join('\n'), heimat: p.z.kern.heimatOrdner ?? '' }, async (w) => {
    const neu: typeof stand = {}
    if (w.heimat.trim() !== (p.z.kern.heimatOrdner ?? '')) {
      const k = await ruf<{ heimatOrdner?: string }>('kernEinstellen', { heimatOrdner: w.heimat })
      p.setZ({ ...p.z, kern: { ...p.z.kern, heimatOrdner: k.heimatOrdner } })
    }
    if (w.wurzeln !== p.z.wurzeln.join('\n')) {
      const r = await ruf<{ wurzeln: string[]; projekte: Zustand['projekte'] }>('wurzelnSetzen', zeilen(w.wurzeln))
      p.setZ({ ...p.z, wurzeln: r.wurzeln, projekte: r.projekte })
      neu.projekte = r.projekte.length
    }
    if (w.design !== design.join('\n')) {
      const r = await ruf<{ ordner: string[]; systeme: number }>('designOrdnerSetzen', zeilen(w.design))
      setDesign(r.ordner)
      neu.systeme = r.systeme
    }
    setStand(neu)
  }, p.entwurf)
  const flaeche = (k: 'wurzeln' | 'design', reihen: number) => (
    <textarea class="feld mono" rows={reihen} spellcheck={false} value={e.werte[k]} onInput={(ev) => { e.setze(k, (ev.target as HTMLTextAreaElement).value); setStand({}) }} />
  )
  return (
    <>
      <label>{t('ui.einst.wurzeln')}{flaeche('wurzeln', 5)}</label>
      {stand.projekte !== undefined && <div class="sprachlage gut">{t(stand.projekte === 1 ? 'ui.einst.gefunden.eins' : 'ui.einst.gefunden.viele', { n: stand.projekte })}</div>}
      <label>{t('ui.einst.design')}{flaeche('design', 3)}</label>
      <span class="leise">{t('ui.einst.designHinweis')}</span>
      {stand.systeme !== undefined && <div class="sprachlage gut">{t(stand.systeme === 1 ? 'ui.einst.design.eins' : 'ui.einst.design.viele', { n: stand.systeme })}</div>}
      <label>{t('ui.wechsel.ordnerEinstellung')}<input class="feld mono" spellcheck={false} value={e.werte.heimat} onInput={(ev) => e.setze('heimat', (ev.target as HTMLInputElement).value)} /></label>
      <span class="leise">{t('ui.wechsel.ordnerText')}</span>
    </>
  )
}
