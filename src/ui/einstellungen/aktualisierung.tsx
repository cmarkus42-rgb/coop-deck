/**
 * Bereich „Aktualisierung“ (R-99): Quelle (keine, ein verbundener Rechner, GitHub), Ordner des Quelltexts, Automatik,
 * „Nach Updates sehen“ und der Stand hier und an der Quelle.
 *
 * Was hier eingestellt wird, gilt sofort: Das Fenster ist die Bestätigung. Eine Session setzt dieselben Werte nur über
 * `coop einstellung` und dann erst nach dem Klick im Eingang (heikel, `einstellungen.ts`). Ein Rechner als Quelle ist
 * an seine Kennung gebunden; passt sie nicht (oder ist keine gebunden), bindet „Quelle bestätigen“ sie neu.
 * Oben stehen zwei Anzeigen nach dem Baustein Readout von NeonCipher: was hier läuft, was an der Quelle läuft. Weicht die
 * Quelle ab, trägt ihre Anzeige den Balken der Warnung.
 */
import { useEffect, useState } from 'preact/hooks'
import { fenster, ruf } from '../bruecke'
import { gebiet, t, type Schluessel } from '../../texte'
import { useEntwurf, type BereichProps } from './gemeinsam'
import type { AktualisierungLage, QuellArt } from '../../core/aktualisierung'

const kurz = (c?: string | null) => (c ? c.slice(0, 12) : '—')
const uhr = (z?: string) => (z ? new Date(z).toLocaleString(gebiet(), { dateStyle: 'short', timeStyle: 'short' }) : '')

export function Aktualisierung(p: BereichProps) {
  const [l, setL] = useState<AktualisierungLage | null>(null)
  const [antwort, setAntwort] = useState('')
  const [arbeitet, setArbeitet] = useState(false)
  const holen = async () => { try { setL(await ruf<AktualisierungLage>('aktualisierungLage')) } catch { /* Kern ohne Aktualisierung */ } }
  // Bau und Tausch laufen im Kern weiter; solange der Bereich offen ist, wird nachgesehen.
  useEffect(() => { void holen(); const u = setInterval(() => void holen(), 2000); return () => clearInterval(u) }, [])
  const einstellen = async (patch: Record<string, unknown>) => setL(await ruf<AktualisierungLage>('aktualisierungEinstellen', patch))
  const e = useEntwurf({ ordner: l?.einstellung.ordner ?? '' }, async (w) => { await einstellen({ ordner: w.ordner }) }, p.entwurf)
  const tun = async (methode: string) => {
    setArbeitet(true); setAntwort('')
    try {
      const r = await ruf<unknown>(methode)
      setAntwort(typeof r === 'string' ? r : (r as { text?: string })?.text ?? '')
    } catch (x) { setAntwort((x as Error).message) } finally { setArbeitet(false); void holen() }
  }
  if (!l) return null
  const q = l.einstellung.quelle
  const b = l.bindung
  const s = l.sicht
  const neu = s?.art === 'neu'
  const dortWert = q === 'github' ? s?.version ?? '—' : kurz(s?.commit)
  const dortWo = q === 'rechner' ? l.einstellung.rechner ?? '—' : q === 'github' ? 'GitHub' : l.einstellung.ordner ? 'main' : '—'
  const laeuft = l.arbeit !== 'ruht'
  return (
    <>
      <div class="akt-stand">
        <div class="akt-anzeige">
          <span class="akt-anzeige-titel">{t('ui.akt.hier')}</span>
          <span class="akt-anzeige-wert">{kurz(l.hier.commit)}</span>
          <span class="akt-anzeige-unter">{l.hier.fassung}{!l.hier.commit ? ` · ${t('ui.akt.unbekannt')}` : !l.hier.sauber ? ` · ${t('ui.akt.unsauber')}` : ''}</span>
        </div>
        <div class={`akt-anzeige${neu ? ' warnung' : ''}${laeuft ? ' aktiv' : ''}`}>
          <span class="akt-anzeige-titel">{t('ui.akt.quelleStand')} · {dortWo}</span>
          <span class="akt-anzeige-wert">{dortWert}</span>
          <span class="akt-anzeige-unter">{s ? t('ui.akt.zuletzt', { zeit: uhr(s.zeit) }) : t('ui.akt.nie')}{s?.fassung ? ` · ${s.fassung}` : ''}</span>
        </div>
      </div>

      <label>{t('ui.akt.quelle')}
        <select class="feld" value={q} onChange={(ev) => void einstellen({ quelle: (ev.target as HTMLSelectElement).value as QuellArt })}>
          {(['keine', 'rechner', 'github'] as const).map((x) => <option value={x}>{t(`ui.akt.q.${x}` as Schluessel)}</option>)}
        </select>
      </label>
      {q === 'rechner' && (l.rechner.length
        ? <label>{t('ui.akt.rechnerWahl')}
          <select class="feld" value={l.einstellung.rechner ?? ''} onChange={(ev) => void einstellen({ rechner: (ev.target as HTMLSelectElement).value })}>
            {!l.einstellung.rechner && <option value="">—</option>}
            {l.rechner.map((n) => <option value={n}>{n}</option>)}
          </select>
        </label>
        : <span class="leise">{t('ui.akt.keineRechner')}</span>)}
      {q === 'rechner' && b && l.einstellung.rechner && (b.passt
        ? <span class="leise">{t('ui.akt.kennung', { kennung: b.gebunden ?? '' })}. {t('ui.akt.kennungHinweis')}</span>
        : b.dort
          ? <div class="zeile" style={{ alignItems: 'center' }}>
            <span class="leise" style={{ flex: 1 }}>{t('ui.akt.bestaetigenHinweis', { name: l.einstellung.rechner, kennung: b.dort })}</span>
            <button class="knopf" style={{ flex: 'none' }} onClick={() => void einstellen({ quelle: 'rechner', rechner: l.einstellung.rechner })}>{t('ui.akt.bestaetigen')}</button>
          </div>
          : <span class="leise">{t('ui.akt.erstVerbinden', { name: l.einstellung.rechner })}</span>)}
      <span class="leise">{t('ui.akt.quelleHinweis')}</span>

      <label>{t('ui.akt.ordner')}
        <span class="zeile" style={{ alignItems: 'center' }}>
          {e.feld('ordner', '/…/coop-deck')}
          <button class="knopf flach" style={{ flex: 'none' }} onClick={async () => { const o = await fenster<string | null>('ordnerWaehlen'); if (o) e.setze('ordner', o) }}>{t('ui.akt.ordnerWaehlen')}</button>
        </span>
      </label>
      <span class="leise">{t('ui.akt.ordnerHinweis')}</span>

      <label class="haken"><input type="checkbox" checked={l.einstellung.automatik} disabled={q === 'github'} onChange={(ev) => void einstellen({ automatik: (ev.target as HTMLInputElement).checked })} /><span>{t('ui.akt.automatik')}</span></label>
      <span class="leise">{t('ui.akt.automatikHinweis')}</span>

      {laeuft && <div class="sprachlage">{t('akt.arbeitet', { was: t(`akt.arbeit.${l.arbeit}` as Schluessel) })}</div>}
      {!laeuft && s && <div class={`sprachlage ${neu ? 'fehlt' : s.art === 'gleich' ? 'gut' : 'fehlt'}`} role="status">{s.text}</div>}
      {l.bereit && <div class="sprachlage gut" role="status">{t('ui.akt.bereitText', { commit: kurz(l.bereit.commit), version: l.bereit.version ? ` (${l.bereit.version})` : '' })}</div>}
      {l.fehler && <div class="sprachlage fehlt akt-mehrzeilig" role="alert"><b>{t('ui.akt.fehler')}</b> ({uhr(l.fehler.zeit)}): {l.fehler.text}</div>}
      {l.tausch && !l.fehler && <div class={`sprachlage ${l.tausch.ok ? 'gut' : 'fehlt'}`}><b>{t('ui.akt.tausch')}</b> ({uhr(l.tausch.zeit)}): {l.tausch.text}</div>}
      {!l.tauschbar && q !== 'github' && <span class="leise">{t('ui.akt.nurMac')}</span>}
      {antwort && antwort !== s?.text && <span class="leise">{antwort}</span>}

      <div class="zeile" style={{ justifyContent: 'flex-end' }}>
        <button class="knopf flach" style={{ flex: 'none' }} disabled={arbeitet || laeuft} onClick={() => void tun('aktualisierungSehen')}>{t('ui.akt.sehen')}</button>
        {neu && q !== 'github' && !l.bereit && <button class="knopf" style={{ flex: 'none' }} disabled={arbeitet || laeuft} onClick={() => void tun('aktualisierungHolen')}>{t('ui.akt.holen')}</button>}
        {l.bereit && <button class="knopf haupt" style={{ flex: 'none' }} disabled={arbeitet || laeuft || !l.tauschbar} onClick={() => void tun('aktualisierungTauschen')}>{t('ui.akt.tauschen')}</button>}
      </div>
    </>
  )
}
