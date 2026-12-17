/**
 * Projekt holen und geben (R-72): ein Projekt wandert samt Heimat auf einen anderen Rechner, mit einer vollständigen,
 * geprüften Kopie. Zwei Richtungen, in Alltagssprache: „Projekt hierher holen“ und „Projekt an … geben“. Beide öffnet
 * die Projektleiste (Kontextmenü) und der Dialog „Heimat“; der Dialog sagt in einem Satz, was passiert, nennt, was
 * nicht mitkommt, was mitreist, welche Sessions vorher enden müssen, und ob die Zustimmung am anderen Rechner wartet,
 * weil dort kein Fenster offen ist. „Nur Heimat festlegen“ (das Projekt liegt schon auf beiden) steht abgesetzt
 * darunter und nur dann, wenn es zutrifft.
 *
 * `WechselAbschnitt` zeigt im Dialog „Heimat“ den Stand: laufende Vorgänge, Vorschläge des anderen Rechners mit
 * Zielordner, Abbrechen, Zurücknehmen (nur ohne Verbindung, mit ausdrücklicher Bestätigung) und das Sichern einer
 * verwaisten Kopie.
 *
 * Gestaltung nach NeonCipher: Dialog (Titel, ein Satz, höchstens zwei Aktionen im Fuß), List (Platten mit Balken),
 * Banner (höchstens einer, nur bei Abweichung), Button (eine Hauptaktion). Klassen aus `stil.css`, Werte aus den Tokens.
 */
import { useEffect, useRef, useState } from 'preact/hooks'
import { ruf } from './bruecke'
import { t } from '../texte'
import { I } from './icon'
import type { HeimatSicht } from '../core/heimat-regeln'

const fehlerText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export interface WSicht {
  nr: string; projekt: string; name: string; stand: string; rolle: 'quelle' | 'ziel'; quelleName: string; zielName: string
  zielPfad?: string; sicherung?: string; verwaistPfad?: string; fehler?: string; widerspruch?: true; erledigt?: true; wartetDort?: boolean
  fortschritt?: { dateien: number; bytes: number; gesamtDateien: number; gesamtBytes: number }
  darf: { abbrechen: boolean; zuruecknehmen: boolean; sichern: boolean }
}

export interface WRechner { name: string; verbunden: boolean; liegt: boolean; heimatDort: boolean; kann: boolean; fassung?: string; fenster?: boolean; sitzungen: string[] }

export interface WOptionen {
  kennung?: string; name: string
  hier: { name: string; liegt: boolean; pfad?: string; heimatHier: boolean; laufend: boolean; sitzungen: string[]; fenster: boolean }
  rechner: WRechner[]
  zielVorgabe?: string; wechsel: WSicht[]; fragen: { id: string; nr: string; rolle: 'quelle' | 'ziel'; text: string; zielVorgabe?: string }[]
  weitere: { kennung: string; name: string }[]; heimatOrdner?: string
  ausschluss: string[]; ausschlussVorgabe: boolean
}

const groesse = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`)
/** Läuft der Vorgang noch (oder wartet er auf den Menschen)? */
export const aktiv = (w: WSicht) => !['fertig', 'abgebrochen', 'zurueckgenommen'].includes(w.stand) && !(w.stand === 'verwaist' && w.erledigt)
const namenListe = (l: string[]) => l.map((x) => `„${x}“`).join(', ')

/** Fortschritt eines laufenden Vorgangs: Balken und Zahlen. */
function Fortschritt(p: { w: WSicht }) {
  const f = p.w.fortschritt
  if (!f || p.w.stand !== 'zugestimmt' || !f.gesamtBytes) return null
  return (
    <div class="spalte">
      <progress max={f.gesamtBytes} value={f.bytes} />
      <span class="leise">{t('ui.wechsel.fortschritt', { dateien: String(f.dateien), gesamtDateien: String(f.gesamtDateien), bytes: groesse(f.bytes), gesamtBytes: groesse(f.gesamtBytes) })}</span>
    </div>
  )
}

/** Hinweis über dem Inhalt (NeonCipher Banner): einer je Ansicht, nur bei Abweichung. */
export function Banner(p: { art?: 'info' | 'warnung' | 'gefahr'; text: string }) {
  return <p class={`banner${p.art && p.art !== 'info' ? ` ${p.art}` : ''}`} role={p.art === 'gefahr' ? 'alert' : 'status'}>{p.text}</p>
}

/**
 * Projekt hierher holen oder an einen anderen Rechner geben. `rechner` ist der andere Rechner: woher geholt oder wohin
 * gegeben wird.
 */
export function WechselDialog(p: { richtung: 'holen' | 'geben'; rechner: string; pid?: string; kennung?: string; name: string; zu: () => void }) {
  const [o, setO] = useState<WOptionen | null>(null)
  const [h, setH] = useState<HeimatSicht | undefined>(undefined)
  const [fehler, setFehler] = useState('')
  const [ergebnis, setErgebnis] = useState('')
  const [ziel, setZiel] = useState('')
  const [nr, setNr] = useState<string | null>(null)
  const [arbeitet, setArbeitet] = useState(false)
  const kennung = useRef(p.kennung)
  const holen = p.richtung === 'holen'
  const laden = () => {
    void ruf<WOptionen>('wechselOptionen', { pid: p.pid, kennung: kennung.current }).then((x) => {
      if (x.kennung) kennung.current = x.kennung
      setO(x)
      setZiel((z) => z || x.zielVorgabe || '')
    }).catch((e) => setFehler(fehlerText(e)))
    void ruf<{ hier: { sicht?: HeimatSicht } }>('heimatOptionen', { pid: p.pid, kennung: kennung.current }).then((x) => setH(x.hier.sicht)).catch(() => undefined)
  }
  useEffect(laden, [])
  const r = o?.rechner.find((x) => x.name === p.rechner)
  // Der Vorgang, um den es hier geht: der eben ausgelöste, sonst ein laufender mit diesem Rechner.
  const w = o?.wechsel.find((x) => x.nr === nr) ?? o?.wechsel.find((x) => aktiv(x) && (x.quelleName === p.rechner || x.zielName === p.rechner))
  // Solange etwas läuft oder auf den anderen Rechner wartet: Stand, Fortschritt und Fenster dort nachlesen.
  const pollen = !!h?.wartet || (!!w && aktiv(w))
  const kopiert = !!w && w.stand === 'zugestimmt' && !w.wartetDort
  useEffect(() => {
    if (!pollen) return
    const uhr = setInterval(laden, kopiert ? 1000 : 3000)
    return () => clearInterval(uhr)
  }, [pollen, kopiert])

  const tun = async (f: () => Promise<unknown>) => {
    setFehler(''); setErgebnis(''); setArbeitet(true)
    try {
      const x = await f()
      if (typeof x === 'string') setErgebnis(x)
    } catch (e) { setFehler(fehlerText(e)) }
    setArbeitet(false)
    laden()
  }
  const starten = () => tun(async () => {
    const vorher = new Set((await ruf<WSicht[]>('wechselLage')).map((x) => x.nr))
    const text = await ruf<string>('wechselStarten', holen
      ? { projekte: [kennung.current ?? p.name], nach: 'hier', von: p.rechner, ziel }
      : { projekte: [kennung.current ?? p.pid ?? p.name], nach: p.rechner })
    const neu = (await ruf<WSicht[]>('wechselLage')).find((x) => !vorher.has(x.nr))
    if (neu) setNr(neu.nr)
    // Ging es nicht, steht der Grund im Text: dann als Fehler, sonst sagt der Stand unten genug.
    if (!neu) throw new Error(text)
  })
  const festlegen = () => tun(() => ruf<string>('heimatFestlegen', holen
    ? { pid: p.pid, kennung: kennung.current, ziel: 'hier', mit: p.rechner }
    : { pid: p.pid, kennung: kennung.current, ziel: p.rechner }))

  const projekt = o?.name || p.name
  // Was den Start verhindert, in der Reihenfolge, in der es zu beheben ist. Nur einer davon wird Banner.
  const sitzungen = [
    ...(o?.hier.sitzungen.length ? [t('ui.wechsel.sitzungenHier', { liste: namenListe(o.hier.sitzungen) })] : []),
    ...(r?.sitzungen.length ? [t('ui.wechsel.sitzungenDort', { liste: namenListe(r.sitzungen), name: p.rechner })] : []),
  ]
  const hindernis: { art: 'warnung' | 'info'; text: string } | null = !o ? null
    : !r?.verbunden ? { art: 'warnung', text: t('ui.wechsel.bGetrennt', { name: p.rechner }) }
    : !r.kann ? { art: 'warnung', text: t('wechsel.dortZuAlt', { name: p.rechner, fassung: r.fassung ?? '?' }) }
    : holen && !r.heimatDort ? { art: 'info', text: t('wechsel.dortNichtHeimat', { projekt, liste: p.rechner }) }
    : !holen && !o.hier.heimatHier ? { art: 'info', text: t('wechsel.nichtHeimat', { projekt }) }
    : sitzungen.length ? { art: 'warnung', text: t('ui.wechsel.bSitzungen', { liste: sitzungen.join('; ') }) }
    : null
  // Der eine Banner dieser Ansicht: Stand des Vorgangs vor Hindernis vor Warten auf eine Festlegung.
  const banner: { art: 'info' | 'warnung' | 'gefahr'; text: string } | null = w && w.wartetDort
    ? (r?.fenster === false ? { art: 'warnung', text: t('ui.wechsel.bKeinFenster', { name: p.rechner }) } : { art: 'info', text: t('ui.wechsel.bWartet', { name: p.rechner }) })
    : w?.stand === 'fertig' ? { art: 'info', text: holen ? t('ui.wechsel.bFertigHolen', { projekt, pfad: w.zielPfad ?? '' }) : t('ui.wechsel.bFertigGeben', { projekt, name: p.rechner }) }
    // Selbst abgebrochen ist keine Störung; sonst sagt der Grund, was war (abgelehnt, Platte voll, Verbindung weg).
    : w?.stand === 'abgebrochen' ? (w.fehler === t('wechsel.abgebrochenHier') ? { art: 'info', text: t('wechsel.abgebrochenText', { projekt }) } : { art: 'warnung', text: t('ui.wechsel.bAbgebrochen', { grund: w.fehler ?? '' }) })
    : w && aktiv(w) ? null
    : hindernis ?? (h?.wartet ? (r?.fenster === false ? { art: 'warnung', text: t('ui.wechsel.bKeinFenster', { name: p.rechner }) } : { art: 'info', text: t('ui.heimat.wartet', { name: h.wartet.heimatName, mit: h.wartet.gegenstelleName }) }) : null)
  const laeuft = !!w && aktiv(w)
  const kannStarten = !!o && !hindernis && !laeuft && w?.stand !== 'fertig' && (!holen || !!ziel.trim()) && !arbeitet
  // Nur festlegen: wenn das Projekt schon auf beiden liegt, nichts läuft und die Heimat nicht schon dort ist.
  const nurFestlegen = !!o && !!r?.verbunden && r.liegt && o.hier.liegt && !laeuft && w?.stand !== 'fertig' && (holen ? r.heimatDort : o.hier.heimatHier)

  return (
    <div class="dialog wechsel" role="dialog" aria-modal="true" aria-labelledby="wechsel-titel" aria-describedby="wechsel-satz">
      <header><h2 id="wechsel-titel">{holen ? t('ui.wechsel.holenTitel') : t('ui.wechsel.gebenTitel', { name: p.rechner })} · {projekt}</h2></header>
      <div class="rumpf">
        <p id="wechsel-satz" class="satz">{t(holen ? 'ui.wechsel.holenSatz' : 'ui.wechsel.gebenSatz', { projekt, name: p.rechner })}</p>
        {!o && !fehler && <span class="leise">{t('ui.heimat.laedt')}</span>}
        {banner && <Banner art={banner.art} text={banner.text} />}
        {w && aktiv(w) && !w.wartetDort && (
          <div class="spalte">
            <span>{t('ui.wechsel.zeile', { quelle: w.quelleName, ziel: w.zielName, stand: t(`wechsel.stand.${w.stand}` as 'wechsel.stand.fertig') })}</span>
            <Fortschritt w={w} />
            {w.fehler && <span class="fehler">{w.fehler}</span>}
          </div>
        )}
        {o && !laeuft && w?.stand !== 'fertig' && (
          <ul class="wliste">
            <li><div class="eintrag"><I n="copy" /><span class="text"><b>{t('ui.wechsel.mitTitel')}</b><span class="leise">{t('ui.wechsel.mitText')}</span></span></div></li>
            <li><div class="eintrag"><I n="close" /><span class="text"><b>{t('ui.wechsel.ohneTitel')}</b><span class="mono">{o.ausschluss.join('  ')}</span><span class="leise">{holen && !o.hier.liegt ? t('ui.wechsel.ohneDort', { name: p.rechner }) : t(o.ausschlussVorgabe ? 'ui.wechsel.ohneVorgabe' : 'ui.wechsel.ohneDatei')}</span></span></div></li>
            <li><div class="eintrag"><I n="clock" /><span class="text"><b>{t('ui.wechsel.zurueckTitel')}</b><span class="leise">{t('ui.wechsel.zurueckText')}</span></span></div></li>
            <li><div class="eintrag"><I n="lock" /><span class="text"><b>{t('ui.wechsel.beideTitel')}</b><span class="leise">{t(holen ? 'ui.wechsel.beideHolen' : 'ui.wechsel.beideGeben', { name: p.rechner })}</span></span></div></li>
          </ul>
        )}
        {o && holen && !laeuft && w?.stand !== 'fertig' && (
          <label>{t('ui.wechsel.ziel')}
            <input class="feld mono" value={ziel} spellcheck={false} onInput={(e) => setZiel((e.target as HTMLInputElement).value)} />
            {o.hier.liegt && o.hier.pfad && ziel.trim() === o.hier.pfad ? <span class="leise">{t('ui.wechsel.sicherungHier')}</span> : <span class="leise">{t('ui.wechsel.zielHinweis')}</span>}
          </label>
        )}
        {nurFestlegen && (
          <section class="abgesetzt">
            <h3>{t('ui.wechsel.nurTitel')}</h3>
            <span class="leise">{t('ui.wechsel.nurText')}</span>
            <div class="reihe"><button class="knopf flach" disabled={arbeitet || !!h?.wartet} onClick={() => void festlegen()}>{t('ui.wechsel.nurKnopf')}</button></div>
          </section>
        )}
        {ergebnis && !w && <span>{ergebnis}</span>}
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.schliessen')}</button>
        {laeuft && w?.darf.abbrechen && <button class="knopf" onClick={() => void tun(() => ruf<string>('wechselAbbrechen', w.nr))}>{t('ui.wechsel.abbrechen')}</button>}
        {!laeuft && w?.stand !== 'fertig' && (
          <button class="knopf haupt" disabled={!kannStarten} onClick={() => void starten()}>{holen ? t('ui.wechsel.holenKnopf') : t('ui.wechsel.gebenKnopf', { name: p.rechner })}</button>
        )}
      </footer>
    </div>
  )
}

/**
 * Stand im Dialog „Heimat“: laufende und letzte Vorgänge, Vorschläge des anderen Rechners (mit Zielordner hier),
 * Zurücknehmen und Sichern. Auslösen geht über `WechselDialog`; der Ordner für hergeholte Projekte steht in den
 * Einstellungen (Ordner).
 */
export function WechselAbschnitt(p: { pid?: string; kennung?: string; geaendert: () => void; optionen?: (o: WOptionen) => void }) {
  const [o, setO] = useState<WOptionen | null>(null)
  const [lage, setLage] = useState<WSicht[]>([])
  const [fehler, setFehler] = useState('')
  const [ergebnis, setErgebnis] = useState('')
  const [ziel, setZiel] = useState('')
  const [bestaetigt, setBestaetigt] = useState(false)
  const laden = () => void ruf<WOptionen>('wechselOptionen', { pid: p.pid, kennung: p.kennung }).then((x) => {
    setO(x)
    p.optionen?.(x)
    setLage(x.wechsel)
  }).catch((e) => setFehler(fehlerText(e)))
  useEffect(laden, [])
  // Fortschritt: nur den Stand hier, ohne die anderen Rechner zu fragen.
  useEffect(() => {
    const uhr = setInterval(() => {
      void ruf<WSicht[]>('wechselLage').then((l) => {
        const meine = l.filter((w) => w.projekt === o?.kennung).slice(0, 5)
        const kurz = (l: WSicht[]) => JSON.stringify(l.map((w) => [w.nr, w.stand, w.fehler ?? '', w.erledigt ?? '']))
        if (kurz(meine) !== kurz(lage)) { laden(); p.geaendert() }
        setLage(meine)
      }).catch(() => undefined)
    }, 1000)
    return () => clearInterval(uhr)
  }, [o?.kennung, lage])
  const tun = async (f: () => Promise<unknown>) => {
    setFehler(''); setErgebnis('')
    try {
      const r = await f()
      if (typeof r === 'string') setErgebnis(r)
      laden(); p.geaendert()
    } catch (e) { setFehler(fehlerText(e)) }
  }
  if (!o) return fehler ? <span class="fehler">{fehler}</span> : null
  if (!lage.length && !o.fragen.length) return null
  return (
    <div class="spalte">
      <h3>{t('ui.wechsel.titel')}</h3>
      {lage.map((w) => (
        <div class="spalte">
          <span>{t('ui.wechsel.zeile', { quelle: w.quelleName, ziel: w.zielName, stand: t(`wechsel.stand.${w.stand}` as 'wechsel.stand.fertig') })}</span>
          {w.wartetDort && <span class="leise">{t('ui.wechsel.bWartet', { name: w.rolle === 'quelle' ? w.zielName : w.quelleName })}</span>}
          <Fortschritt w={w} />
          {w.zielPfad && w.rolle === 'ziel' && <span class="mono leise">{w.zielPfad}</span>}
          {w.sicherung && <span class="mono leise">{w.sicherung}</span>}
          {w.verwaistPfad && <span class="mono leise">{w.verwaistPfad}</span>}
          {w.fehler && <span class="fehler">{w.fehler}</span>}
          {w.widerspruch && <span class="fehler">{t('ui.wechsel.widerspruch')}</span>}
          <div class="reihe">
            {w.darf.abbrechen && <button class="knopf flach" onClick={() => void tun(() => ruf<string>('wechselAbbrechen', w.nr))}>{t('ui.wechsel.abbrechen')}</button>}
            {w.darf.sichern && <button class="knopf" onClick={() => void tun(() => ruf<string>('wechselVerwaistSichern', w.nr))}>{t('ui.wechsel.sichern')}</button>}
          </div>
          {w.darf.zuruecknehmen && (
            <div class="spalte">
              <label class="haken"><input type="checkbox" checked={bestaetigt} onChange={(e) => setBestaetigt((e.target as HTMLInputElement).checked)} /><span>{t('ui.wechsel.rueckFrage', { ziel: w.zielName })}</span></label>
              <div class="reihe"><button class="knopf" disabled={!bestaetigt} onClick={() => void tun(() => ruf<string>('wechselZuruecknehmen', w.nr, bestaetigt))}>{t('ui.wechsel.zuruecknehmen')}</button></div>
            </div>
          )}
        </div>
      ))}
      {o.fragen.map((f) => (
        <div class="spalte">
          <span>{t('ui.wechsel.frage', { projekt: f.text, rolle: t(f.rolle === 'quelle' ? 'ui.wechsel.rolle.quelle' : 'ui.wechsel.rolle.ziel') })}</span>
          {f.rolle === 'ziel' && <label>{t('ui.wechsel.ziel')}<input class="feld mono" value={ziel || f.zielVorgabe || ''} spellcheck={false} onInput={(e) => setZiel((e.target as HTMLInputElement).value)} /></label>}
          <div class="reihe">
            <button class="knopf" onClick={() => void tun(() => ruf<string>('wechselZustimmen', f.id, f.rolle === 'ziel' ? ziel || f.zielVorgabe : undefined))}>{t('ui.wechsel.zustimmen')}</button>
            <button class="knopf flach" onClick={() => void tun(() => ruf<string>('wechselAblehnen', f.id))}>{t('ui.wechsel.ablehnen')}</button>
          </div>
        </div>
      ))}
      {ergebnis && <span>{ergebnis}</span>}
      {fehler && <span class="fehler">{fehler}</span>}
    </div>
  )
}
