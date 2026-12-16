/** Bereich „Hilfsmodell“: Sätze für die Inhaltsverzeichnisse, lokal oder über ein Gateway. */
import { useState } from 'preact/hooks'
import { ruf } from '../bruecke'
import { t } from '../../texte'
import { useEntwurf, type BereichProps, type HelferLage } from './gemeinsam'

export function Hilfsmodell(p: BereichProps & { lage?: HelferLage; neu: (l: HelferLage) => void }) {
  const hf = p.lage
  const [stand, setStand] = useState('')
  const ausgang = {
    lokalUrl: hf?.lokal.url ?? '', lokalModell: hf?.lokal.modell ?? '',
    gatewayUrl: hf?.gateway.url ?? '', gatewayModell: hf?.gateway.modell ?? '', gatewaySchluessel: '',
    jeLauf: String(hf?.jeLauf ?? ''),
  }
  const speichern = async (w: typeof ausgang) => {
    setStand('')
    p.neu(await ruf<HelferLage>('helferEinstellen', {
      jeLauf: Number(w.jeLauf) || 0,
      // Der lokale Schlüssel hat kein Feld; leer heißt im Kern: behalten.
      lokal: { url: w.lokalUrl, modell: w.lokalModell, schluessel: '' },
      gateway: { url: w.gatewayUrl, modell: w.gatewayModell, schluessel: w.gatewaySchluessel },
    }))
  }
  const e = useEntwurf(ausgang, speichern, p.entwurf, ['gatewaySchluessel'])
  if (!hf) return null
  return (
    <>
      <label class="haken"><input type="checkbox" checked={hf.an} onChange={async (ev) => p.neu(await ruf<HelferLage>('helferEinstellen', { an: (ev.target as HTMLInputElement).checked }))} /><span>{t('ui.einst.helferAn')}</span></label>
      <span class="leise">{t('ui.einst.helferHinweis')}</span>
      <div class="zeile">
        <label>{t('ui.einst.helferLokal')}{e.feld('lokalUrl', 'http://…:8000/v1')}</label>
        <label>{t('ui.einst.helferModell')}{e.feld('lokalModell', 'qwen…')}</label>
      </div>
      <div class="zeile">
        <label>{t('ui.einst.helferGateway')}{e.feld('gatewayUrl', 'http://…:4000/v1')}</label>
        <label>{t('ui.einst.helferModell')}{e.feld('gatewayModell', 't1')}</label>
      </div>
      <span class="leise">{t('ui.einst.helferGatewayHinweis')}</span>
      <div class="zeile">
        <label>{t('ui.einst.helferSchluessel')}{e.feld('gatewaySchluessel', hf.gateway.schluesselDa ? t('ui.einst.helferSchluesselDa') : 'sk-…', { geheim: true })}</label>
        <label>{t('ui.einst.helferJeLauf')}{e.feld('jeLauf', '30')}</label>
      </div>
      <div class={`sprachlage ${stand.startsWith('✓') ? 'gut' : 'fehlt'}`}>{stand || (hf.zuletzt ? t('ui.einst.helferZuletzt', { saetze: hf.zuletzt.saetze, quelle: hf.zuletzt.art ? `${t(`ui.einst.helfer.${hf.zuletzt.art}`)} (${hf.zuletzt.modell})` : t('ui.einst.helferKeine'), s: Math.round(hf.zuletzt.ms / 1000) }) : t(hf.an ? 'ui.einst.helferNochNicht' : 'ui.einst.helferAus'))}</div>
      <div class="zeile" style={{ justifyContent: 'flex-end' }}>
        <button class="knopf flach" style={{ flex: 'none' }} onClick={async () => {
          // Die Probe nimmt, was in den Feldern steht: erst übernehmen.
          if (e.geaendert) await e.uebernehmen()
          setStand('…')
          const r = await ruf<{ art?: 'lokal' | 'gateway'; modell?: string; satz?: string; ms: number }>('helferProbe')
          setStand(!r.art ? t('ui.einst.helferProbeKeine') : r.satz ? `✓ ${t('ui.einst.helferProbeOk', { quelle: t(`ui.einst.helfer.${r.art}`), modell: r.modell ?? '', s: (r.ms / 1000).toFixed(1), satz: r.satz })}` : t('ui.einst.helferProbeStumm', { quelle: t(`ui.einst.helfer.${r.art}`) }))
        }}>{t('ui.einst.helferProbe')}</button>
      </div>
    </>
  )
}
