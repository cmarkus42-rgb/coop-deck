/**
 * Abschnitt „Rechner“ in den Einstellungen (R-61): andere Rechner über SSH eintragen, ändern, testen, verbinden,
 * trennen, entfernen, mit dem Zustand je Rechner. Dazu (R-73): einen älteren Kern dort neu starten und einen Ordner dort
 * als Projekt aufnehmen.
 */
import { useEffect, useState } from 'preact/hooks'
import { ruf } from './bruecke'
import { t, type Schluessel } from '../texte'

interface Orte { deck?: string; zustand?: string; socket?: string }
interface Lage {
  name: string; ziel: string; anzeige?: string; zustand: 'getrennt' | 'verbindet' | 'verbunden' | 'gestoert'; grund?: string; meldung?: string; gestartet: boolean; aktiv: boolean; kernPid?: number; orte?: Orte; neustart?: 'eigen' | 'fremd'; gefunden?: { pid?: number }
  fassung?: { hier: string; dort: string }; fehlt?: { methoden: string[]; ereignisse: string[] }
}
interface Bericht { ok: boolean; schritte: { ok: boolean | null; text: string }[] }

/** Ort des Decks, Zustandsordner und tmux-Server dort; die beiden letzten hinter „Weitere Angaben“. */
function OrtFelder(p: { orte: Orte; setze: (o: Orte) => void; offen?: boolean }) {
  const feld = (k: keyof Orte, platz: string) => (
    <input class="feld mono" autocomplete="off" spellcheck={false} value={p.orte[k] ?? ''} placeholder={platz} onInput={(e) => p.setze({ ...p.orte, [k]: (e.target as HTMLInputElement).value })} />
  )
  return (
    <>
      <label>{t('einst.rechner.deck')}{feld('deck', '/Applications/Coop Deck.app/Contents/Resources/app')}</label>
      <details open={p.offen}>
        <summary class="leise">{t('einst.rechner.weitere')}</summary>
        <span class="leise">{t('einst.rechner.weitereHinweis')}</span>
        <label>{t('einst.rechner.zustand')}{feld('zustand', '~/Library/Application Support/coop-deck')}</label>
        <label>{t('einst.rechner.socket')}{feld('socket', 'coopdeck')}</label>
      </details>
    </>
  )
}

const bereinigt = (o: Orte) => ({ deck: (o.deck ?? '').trim(), zustand: (o.zustand ?? '').trim(), socket: (o.socket ?? '').trim() })

/** `ohneTitel`: im eigenen Bereich der Einstellungen (R-87); `liste`: meldet jede neu geholte Liste (Lampe in der Seitenleiste). */
export function RechnerAbschnitt(p: { ohneTitel?: boolean; liste?: (l: Lage[]) => void } = {}) {
  const [liste, setListe] = useState<Lage[]>([])
  const [ziel, setZiel] = useState('')
  const [neu, setNeu] = useState<Orte>({})
  const [stand, setStand] = useState('')
  const [berichte, setBerichte] = useState<Record<string, Bericht>>({})
  const [arbeitet, setArbeitet] = useState('')
  /** Welcher Eintrag gerade geändert wird, mit den Werten im Feld. */
  const [aendert, setAendert] = useState<{ name: string; orte: Orte } | null>(null)
  /**
   * Nur ad hoc signiert (R-95)? Der Kern bestimmt es kurz nach seinem Start, deshalb wird mit der Liste nachgesehen. Ohne
   * macOS-App (anderes System, Entwicklungsstart) sagt er `unbekannt`, ein Kern davor kennt die Frage nicht: kein Hinweis.
   */
  const [adhoc, setAdhoc] = useState(false)
  const holen = async () => {
    void ruf<string>('signatur').then((s) => setAdhoc(s === 'adhoc')).catch(() => setAdhoc(false))
    try { const l = await ruf<Lage[]>('rechnerListe'); setListe(l); p.liste?.(l) } catch { /* Kern ohne Rechner */ }
  }
  // Der Zustand wechselt von selbst (Abriss, Wiederverbinden); solange der Dialog offen ist, wird nachgesehen.
  useEffect(() => { void holen(); const u = setInterval(() => void holen(), 2000); return () => clearInterval(u) }, [])
  const tun = async (name: string, f: () => Promise<unknown>) => {
    setArbeitet(name)
    setStand('')
    try { await f() } catch (e) { setStand((e as Error)?.message ?? String(e)) } finally { setArbeitet(''); await holen() }
  }
  const testen = (name: string) => tun(name, async () => setBerichte({ ...berichte, [name]: await ruf<Bericht>('rechnerTesten', name) }))
  const stoppen = (l: Lage) => l.gestartet && confirm(t('einst.rechner.stoppenFrage', { name: l.name }))
  /** Ordner dort, der als Projekt aufgenommen werden soll, je Rechner; darunter, was daraus wurde. */
  const [ordner, setOrdner] = useState<Record<string, string>>({})
  const [aufgenommen, setAufgenommen] = useState<Record<string, string>>({})
  /**
   * Älteren Kern dort beenden und neu verbinden (R-73). Einen, den dieses Deck nicht gestartet hat, erst nach Rückfrage.
   * Dasselbe bietet die Projektleiste an (`app.tsx`).
   */
  const kernNeu = (l: Lage) => {
    if (l.neustart === 'fremd' && !confirm(t('einst.rechner.kernNeuFremd', { name: l.name, pid: l.gefunden?.pid ?? '?' }))) return
    void tun(l.name, () => ruf('rechnerVerbinden', l.name, { kernNeu: true, auchFremd: l.neustart === 'fremd' }))
  }
  const aufnehmen = (name: string) => tun(name, async () => {
    const p = await ruf<{ name: string }>('rechnerProjekt', name, (ordner[name] ?? '').trim())
    setOrdner({ ...ordner, [name]: '' })
    setAufgenommen({ ...aufgenommen, [name]: t('einst.rechner.aufgenommen', { projekt: p.name, name }) })
  })
  return (
    <>
      {!p.ohneTitel && <h3 style={{ margin: '8px 0 0' }}>{t('einst.rechner')}</h3>}
      <span class="leise">{t('einst.rechner.erklaerung')}</span>
      {adhoc && <div class="sprachlage fehlt" role="note">{t('einst.rechner.adhoc', { anleitung: t('ui.hilfe') })}</div>}
      {!liste.length && <span class="leise">{t('einst.rechner.keine')}</span>}
      {liste.map((l) => (
        <div key={l.name} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div class="zeile" style={{ alignItems: 'center' }}>
            <span style={{ flex: 1 }}><b>{l.anzeige && l.anzeige !== l.name ? `${l.name} (${l.anzeige})` : l.name}</b> <span class="mono leise">{l.ziel}</span></span>
            <span class={`sprachlage ${l.zustand === 'verbunden' ? 'gut' : l.zustand === 'gestoert' ? 'fehlt' : ''}`} style={{ flex: 'none' }}>{t(`fern.zustand.${l.zustand}` as Schluessel)}</span>
          </div>
          {(l.orte?.deck || l.orte?.zustand || l.orte?.socket) && aendert?.name !== l.name && (
            <span class="mono leise">{[l.orte?.deck, l.orte?.zustand, l.orte?.socket && `tmux -L ${l.orte.socket}`].filter(Boolean).join(' · ')}</span>
          )}
          {l.zustand !== 'verbunden' && l.grund && l.grund !== 'aus' && <span class="leise">{l.meldung}</span>}
          {/* Fassung dort (R-75): verbunden wird bei verträglichem Protokoll; eine andere Fassung steht nur ruhig da. */}
          {l.zustand === 'verbunden' && l.fassung && (
            <span class={`mono leise${l.fassung.dort !== l.fassung.hier ? ' abweichend' : ''}`}>{t(l.fassung.dort === l.fassung.hier ? 'einst.rechner.fassung' : 'einst.rechner.fassungAnders', l.fassung)}</span>
          )}
          {l.zustand === 'verbunden' && l.fehlt && <span class="leise">{t('einst.rechner.fehlt', { liste: [...l.fehlt.methoden, ...l.fehlt.ereignisse].join(', ') })}</span>}
          {l.zustand === 'verbunden' && (
            <div class="zeile" style={{ alignItems: 'center' }}>
              <input class="feld mono" style={{ flex: 1 }} autocomplete="off" spellcheck={false} aria-label={t('einst.rechner.projekt')} title={t('einst.rechner.projekt')} placeholder={t('einst.rechner.projektPlatzhalter')}
                value={ordner[l.name] ?? ''} onInput={(e) => setOrdner({ ...ordner, [l.name]: (e.target as HTMLInputElement).value })}
                onKeyDown={(e) => { if (e.key === 'Enter' && (ordner[l.name] ?? '').trim() && !arbeitet) void aufnehmen(l.name) }} />
              <button class="knopf flach" style={{ flex: 'none' }} disabled={!(ordner[l.name] ?? '').trim() || !!arbeitet} title={t('einst.rechner.projekt')} onClick={() => void aufnehmen(l.name)}>{t('einst.rechner.aufnehmen')}</button>
            </div>
          )}
          {aufgenommen[l.name] && <span class="leise">{aufgenommen[l.name]}</span>}
          {berichte[l.name] && (
            <div class={`sprachlage ${berichte[l.name].ok ? 'gut' : 'fehlt'}`}>
              {berichte[l.name].schritte.map((s) => <div>{s.ok === true ? '✓' : s.ok === false ? '✗' : '–'} {s.text}</div>)}
            </div>
          )}
          {aendert?.name === l.name && (
            <>
              <OrtFelder orte={aendert.orte} setze={(o) => setAendert({ name: l.name, orte: o })} offen={!!(l.orte?.zustand || l.orte?.socket)} />
              <span class="leise">{t('einst.rechner.giltBeimVerbinden')}</span>
              <div class="zeile" style={{ justifyContent: 'flex-end' }}>
                <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => setAendert(null)}>{t('einst.rechner.abbrechen')}</button>
                <button class="knopf" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void tun(l.name, async () => {
                  await ruf('rechnerAendern', l.name, bereinigt(aendert.orte))
                  setAendert(null)
                })}>{t('einst.rechner.speichern')}</button>
              </div>
            </>
          )}
          <div class="zeile" style={{ justifyContent: 'flex-end' }}>
            {l.neustart && l.zustand === 'gestoert' && <button class="knopf" style={{ flex: 'none' }} disabled={!!arbeitet} title={t('einst.rechner.kernNeuTitel')} onClick={() => kernNeu(l)}>{t('einst.rechner.kernNeu')}</button>}
            {/* Aktiv, aber nicht verbunden: gleich einen neuen Versuch statt auf den nächsten geplanten zu warten. */}
            {l.aktiv && l.zustand !== 'verbunden' && l.zustand !== 'verbindet' && <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void tun(l.name, () => ruf('rechnerVerbinden', l.name))}>{t('einst.rechner.jetzt')}</button>}
            <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void testen(l.name)}>{t('einst.rechner.testen')}</button>
            {aendert?.name !== l.name && <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => setAendert({ name: l.name, orte: { ...l.orte } })}>{t('einst.rechner.aendern')}</button>}
            {l.aktiv
              ? <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void tun(l.name, () => ruf('rechnerTrennen', l.name, { stoppen: stoppen(l) }))}>{t('einst.rechner.trennen')}</button>
              : <button class="knopf" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void tun(l.name, () => ruf('rechnerVerbinden', l.name))}>{t('einst.rechner.verbinden')}</button>}
            <button class="knopf flach" style={{ flex: 'none' }} disabled={!!arbeitet} onClick={() => void tun(l.name, () => ruf('rechnerEntfernen', l.name, { stoppen: stoppen(l) }))}>{t('einst.rechner.entfernen')}</button>
          </div>
        </div>
      ))}
      <label>{t('einst.rechner.ziel')}
        <input class="feld mono" autocomplete="off" spellcheck={false} value={ziel} placeholder={t('einst.rechner.zielPlatzhalter')} onInput={(e) => setZiel((e.target as HTMLInputElement).value)} />
      </label>
      <OrtFelder orte={neu} setze={setNeu} />
      {stand && <div class="sprachlage fehlt">{stand}</div>}
      <div class="zeile" style={{ justifyContent: 'flex-end' }}>
        <button class="knopf" style={{ flex: 'none' }} disabled={!ziel.trim() || !!arbeitet} onClick={() => void tun('+', async () => {
          const r = await ruf<{ name: string }>('rechnerNeu', ziel.trim(), bereinigt(neu))
          setZiel(''); setNeu({})
          setBerichte({ ...berichte, [r.name]: await ruf<Bericht>('rechnerTesten', r.name) })
        })}>{t('einst.rechner.hinzufuegen')}</button>
      </div>
    </>
  )
}
