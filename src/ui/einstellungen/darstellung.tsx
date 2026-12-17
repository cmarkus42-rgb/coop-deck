/** Bereich „Darstellung“: Gestaltung und Thema, Terminal, Worte neben den Symbolen. Alles wirkt sofort. */
import { useState } from 'preact/hooks'
import { ruf, type Zustand } from '../bruecke'
import { t } from '../../texte'
import * as T from '../terminal'
import { dichteAus, themaAus, themen, type Gestaltung, type Palette, type Thema } from '../../core/thema'
import type { BereichProps } from './gemeinsam'

export function Darstellung(p: BereichProps) {
  const [schrift, setSchrift] = useState(T.schriftGroesse())
  const einstellen = async (o: Partial<Zustand['einstellungen']>) => p.setZ({ ...p.z, einstellungen: await ruf<Zustand['einstellungen']>('einstellen', o) })
  const themaName = (th: Thema) => t(p.gestaltung === 'bluecollar'
    ? (th === 'hell' ? 'ui.thema.hell' : 'ui.thema.dunkel')
    : th === 'hell' ? 'ui.thema.tag' : th === 'daemmer' ? 'ui.thema.daemmer' : th === 'glut' ? 'ui.thema.glut' : th === 'tauchgang' ? 'ui.thema.tauchgang' : 'ui.thema.nacht')
  return (
    <>
      <div class="zeile">
        <label>{t('ui.einst.gestaltung')}
          <select class="feld" value={p.gestaltung} onChange={async (e) => {
            const neu = (e.target as HTMLSelectElement).value as Gestaltung
            // Ein Thema, das die neue Gestaltung nicht kennt (Dämmerung, Glut, Tauchgang), wird ihr dunkles.
            const thema = themaAus(neu, p.thema)
            p.setGestaltung(neu); p.setThema(thema)
            await einstellen({ gestaltung: neu, thema })
          }}>
            <option value="neoncipher">NeonCipher</option><option value="bluecollar">BlueCollar</option>
          </select>
        </label>
        <label>{t('ui.einst.thema')}
          <select class="feld" value={p.thema} onChange={async (e) => {
            const neu = (e.target as HTMLSelectElement).value as Thema
            p.setThema(neu)
            await einstellen({ thema: neu })
          }}>
            {themen(p.gestaltung).map((th) => <option value={th}>{themaName(th)}</option>)}
          </select>
        </label>
      </div>
      <span class="leise">{t('ui.einst.gestaltungHinweis')}</span>
      <label>{t('ui.einst.dichte')}
        <select class="feld" value={p.z.einstellungen.dichte ?? 'normal'} onChange={(e) => void einstellen({ dichte: dichteAus((e.target as HTMLSelectElement).value) })}>
          <option value="normal">{t('ui.einst.dichte.normal')}</option><option value="kompakt">{t('ui.einst.dichte.kompakt')}</option><option value="auto">{t('ui.einst.dichte.auto')}</option>
        </select>
      </label>
      <span class="leise">{t('ui.einst.dichteHinweis')}</span>
      <h3>{t('ui.einst.terminal')}</h3>
      <label>{t('ui.einst.terminalFarben')}
        <select class="feld" value={p.z.einstellungen.terminalFarben} onChange={async (e) => {
          const neu = (e.target as HTMLSelectElement).value as Palette
          T.setzePalette(neu)
          await einstellen({ terminalFarben: neu })
        }}>
          <option value="standard">{t('ui.einst.terminalFarben.standard')}</option><option value="farbsicher">{t('ui.einst.terminalFarben.farbsicher')}</option>
        </select>
      </label>
      <span class="leise">{t('ui.einst.terminalFarbenHinweis')}</span>
      <label>{t('ui.einst.terminalSchrift', { n: schrift })}
        <input type="range" min={T.SCHRIFT_MIN} max={T.SCHRIFT_MAX} step={1} value={schrift} onInput={(e) => setSchrift(T.setzeSchrift(Number((e.target as HTMLInputElement).value)))}
          onChange={() => void einstellen({ terminalSchrift: T.schriftGroesse() })} />
      </label>
      <span class="leise">{t('ui.einst.terminalSchriftHinweis')}</span>
      <h3>{t('ui.einst.worte')}</h3>
      <label class="haken"><input type="checkbox" checked={p.beschriftet.kopf} onChange={(e) => p.beschriftet.setze('kopf', (e.target as HTMLInputElement).checked)} /><span>{t('ui.einst.worteKopf')}</span></label>
      <label class="haken"><input type="checkbox" checked={p.beschriftet.leiste} onChange={(e) => p.beschriftet.setze('leiste', (e.target as HTMLInputElement).checked)} /><span>{t('ui.einst.worteLeiste')}</span></label>
      <span class="leise">{t('ui.einst.worteHinweis')}</span>
    </>
  )
}
