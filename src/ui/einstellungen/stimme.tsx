/** Bereich „Stimme“: Diktat, Vorlesen, Fernbedienung. */
import { ruf, type SprachLage, type Zustand } from '../bruecke'
import { t } from '../../texte'
import { useEntwurf, type BereichProps } from './gemeinsam'

export function Stimme(p: BereichProps & { lage?: SprachLage; neu: (l: SprachLage) => void }) {
  const s0 = p.z.kern.sprache ?? {}
  const lage = p.lage
  const holen = async () => p.neu(await ruf<SprachLage>('spracheLage'))
  const sofort = async (patch: Record<string, unknown>) => {
    p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...(p.z.kern.sprache ?? {}), ...patch }) })
    await holen()
  }
  const ausgang = {
    modell: s0.modell ?? '', stimme: s0.stimme ?? '', piper: s0.piper ?? '', bruecke: s0.bruecke ?? '',
    laut: String(s0.lautstaerke ?? 100),
    tasten: Object.entries(s0.tasten ?? {}).map(([k, v]) => `${k}=${v}`).join('\n'),
  }
  const speichern = async (w: typeof ausgang) => {
    const paare = Object.fromEntries(w.tasten.split('\n').map((z) => z.split('=').map((x) => x.trim())).filter((x) => x.length === 2 && x[0] && x[1]))
    p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...(p.z.kern.sprache ?? {}), modell: w.modell, stimme: w.stimme, piper: w.piper, bruecke: w.bruecke, lautstaerke: Number(w.laut) || 100, tasten: paare }) })
    await holen()
  }
  const e = useEntwurf(ausgang, speichern, p.entwurf)
  const laut = Number(e.werte.laut) || 100
  return (
    <>
      <h3>{t('ui.einst.diktat')}</h3>
      {lage && <div class={`sprachlage ${lage.erkennung ? 'gut' : 'fehlt'}`}>{lage.erkennung ? t('ui.einst.diktatBereit', { modell: lage.modell }) : lage.fehlt.join(' ')}{lage.fernFehler ? ` ${lage.fernFehler}` : ''}</div>}
      <label>{t('ui.einst.modell')}{e.feld('modell', '~/…/ggml-small.bin')}</label>
      {([['kurzbefehle', s0.kurzbefehle !== false, 'ui.einst.kurzbefehle'], ['selbstSenden', !!s0.selbstSenden, 'ui.einst.selbstSenden']] as const).map(([feld, an, text]) => (
        <label class="haken"><input type="checkbox" checked={an} onChange={(ev) => void sofort({ [feld]: (ev.target as HTMLInputElement).checked })} /><span>{t(text)}</span></label>
      ))}

      <h3>{t('ui.einst.vorlesenTitel')}</h3>
      <label class="haken"><input type="checkbox" checked={!!s0.ausgabe} onChange={(ev) => {
        const v = (ev.target as HTMLInputElement).checked
        if (!v) void ruf('schweigen')
        void sofort({ ausgabe: v })
      }} /><span>{t('ui.einst.vorlesen')}</span></label>
      <label>{t('ui.einst.sagen')}
        <select class="feld" value={s0.sagen ?? 'knapp'} onChange={(ev) => void sofort({ sagen: (ev.target as HTMLSelectElement).value })}>
          {(['knapp', 'alles', 'aus'] as const).map((v) => <option value={v}>{t(`ui.einst.sagen.${v}`)}</option>)}
        </select>
      </label>
      <span class="leise">{t('ui.einst.sagenHinweis')}</span>
      <label>{t('ui.einst.stimme')}{e.feld('stimme', '~/…/de_DE-….onnx')}</label>
      {lage && lage.stimmen.length > 1 && (
        <label>{t('ui.einst.stimmenImOrdner')}
          <select class="feld" value={lage.stimmen.find((s) => s.endsWith(e.werte.stimme.replace(/^~/, ''))) ?? ''} onChange={(ev) => e.setze('stimme', (ev.target as HTMLSelectElement).value)}>
            <option value="" />
            {lage.stimmen.map((s) => <option value={s}>{s.split('/').pop()!.replace(/\.onnx$/, '')}</option>)}
          </select>
        </label>
      )}
      <label>{t('ui.einst.piper')}{e.feld('piper', '~/…/bin/piper')}</label>
      <label>{t('ui.einst.lautstaerke', { n: laut })}
        <input type="range" min={5} max={150} step={5} value={laut} onInput={(ev) => e.setze('laut', (ev.target as HTMLInputElement).value)} />
      </label>
      {lage && <div class={`sprachlage ${lage.vorleser ? 'gut' : 'fehlt'}`}>{lage.vorleserFehlt ?? t(`ui.einst.vorleser.${lage.vorleser ?? 'keiner'}`)}</div>}
      <div class="zeile" style={{ justifyContent: 'flex-end' }}>
        {/* Die Probe spricht mit dem, was in den Feldern steht: erst übernehmen. */}
        <button class="knopf flach" style={{ flex: 'none' }} onClick={async () => { if (e.geaendert) await e.uebernehmen(); void ruf('sprechProbe') }}>{t('ui.einst.sprechProbe')}</button>
      </div>

      <h3>{t('ui.einst.fernbedienung')}</h3>
      <label>{t('ui.einst.bruecke')}{e.feld('bruecke', '/…/bt-remote-bridge')}</label>
      <label>{t('ui.einst.tasten', { vorgabe: lage ? Object.entries(lage.tastenVorgabe).map(([k, v]) => `${k}=${v}`).join(', ') : '…' })}
        <textarea class="feld mono" rows={3} value={e.werte.tasten} spellcheck={false} onInput={(ev) => e.setze('tasten', (ev.target as HTMLTextAreaElement).value)} />
      </label>
      {lage && <span class="leise">{t('ui.einst.aktionen', { liste: Object.entries(lage.aktionen).map(([k, v]) => `${k} (${v})`).join(', ') })}</span>}
    </>
  )
}
