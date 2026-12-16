/** Bereiche „Handy“ und „Telegram“: Zugang fürs Handy, Meldungen über Telegram. */
import { useState } from 'preact/hooks'
import { ruf, type MobilLage, type TelegramLage } from '../bruecke'
import { t } from '../../texte'
import { mitTeilen, useEntwurf, type BereichProps } from './gemeinsam'

export function Handy(p: BereichProps & { lage?: MobilLage; neu: (l: MobilLage) => void }) {
  const m = p.lage
  const [kopiert, setKopiert] = useState(false)
  const setzen = async (patch: { an?: boolean; port?: number; adresse?: string; neuerSchluessel?: boolean }) => { setKopiert(false); p.neu(await ruf<MobilLage>('mobilEinstellen', patch)) }
  const e = useEntwurf({ port: m ? String(m.port) : '', adresse: m?.adresse ?? '' }, (w) => setzen({ port: Number(w.port) || undefined, adresse: w.adresse }), p.entwurf)
  if (!m) return null
  return (
    <>
      <label class="haken"><input type="checkbox" checked={m.an} onChange={(ev) => void setzen({ an: (ev.target as HTMLInputElement).checked })} /><span>{t('ui.einst.mobilAn')}</span></label>
      <span class="leise">{mitTeilen(t('ui.einst.mobilHinweis'), { befehl: <span class="mono">tailscale serve --bg --https={Number(e.werte.port) + 1 || 8745} http://127.0.0.1:{e.werte.port || m.port}</span> })}</span>
      {m.fehler && <div class="sprachlage fehlt">{m.fehler}</div>}
      <label>{t('ui.einst.mobilPort')}{e.feld('port')}</label>
      <label>{t('ui.einst.mobilAdresse')}{e.feld('adresse', 'https://…:8745')}</label>
      {m.link && (
        <>
          <span class="leise">{m.benutzt ? t('ui.einst.mobilBenutzt', { zeit: new Date(m.benutzt.zeit).toLocaleString(), geraet: m.benutzt.geraet }) : t('ui.einst.mobilUnbenutzt')}</span>
          <span class="leise">{t('ui.einst.mobilLink')}</span>
          <div class="sprachlage gut mono" style={{ overflowWrap: 'anywhere', wordBreak: 'break-all', userSelect: 'text' }}>{m.link}</div>
          <div class="zeile" style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
            <span class="leise">{kopiert ? t('ui.einst.mobilKopiert') : ''}</span>
            <button class="knopf flach" style={{ flex: 'none' }} onClick={() => void setzen({ neuerSchluessel: true })}>{t('ui.einst.mobilSchluessel')}</button>
            <button class="knopf" style={{ flex: 'none' }} onClick={() => void navigator.clipboard.writeText(m.link).then(() => setKopiert(true))}>{t('ui.einst.mobilKopieren')}</button>
          </div>
        </>
      )}
    </>
  )
}

export function Telegram(p: BereichProps & { lage?: TelegramLage; neu: (l: TelegramLage) => void }) {
  const tl = p.lage
  const [stand, setStand] = useState('')
  const e = useEntwurf({ token: '', chat: tl?.chat ?? '' }, async (w) => { setStand(''); p.neu(await ruf<TelegramLage>('telegramEinstellen', { token: w.token, chat: w.chat })) }, p.entwurf, ['token'])
  if (!tl) return null
  return (
    <>
      <label class="haken"><input type="checkbox" checked={tl.an} onChange={async (ev) => p.neu(await ruf<TelegramLage>('telegramEinstellen', { an: (ev.target as HTMLInputElement).checked }))} /><span>{t('ui.einst.telegramAn')}</span></label>
      <span class="leise">{t('ui.einst.telegramHinweis')}</span>
      <label>{t('ui.einst.telegramToken')}{e.feld('token', tl.tokenDa ? t('ui.einst.telegramTokenDa') : '123456789:AA…', { geheim: true })}</label>
      <label>{t('ui.einst.telegramChat')}{e.feld('chat', '123456789')}</label>
      <div class={`sprachlage ${tl.bereit ? 'gut' : 'fehlt'}`}>{stand || t(tl.bereit ? 'ui.einst.telegramBereit' : !tl.an ? 'ui.einst.telegramAus' : tl.tokenDa && !tl.tokenGueltig ? 'ui.einst.telegramTokenFalsch' : 'ui.einst.telegramFehlt')}</div>
      <div class="zeile" style={{ justifyContent: 'flex-end' }}>
        <button class="knopf flach" style={{ flex: 'none' }} disabled={!tl.bereit && !e.geaendert} onClick={async () => { if (e.geaendert) await e.uebernehmen(); setStand('…'); const f = await ruf<string | null>('telegramProbe'); setStand(f ? t('ui.einst.telegramProbeFehler', { grund: f }) : t('ui.einst.telegramProbeOk')) }}>{t('ui.einst.telegramProbe')}</button>
      </div>
    </>
  )
}
