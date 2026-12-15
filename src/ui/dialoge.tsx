import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { ruf, fenster, dienstZustand, type Artefakt, type Dienst, type DienstZustandArt, type ProjektMeta, type WeitererOrdner, type MobilLage, type TelegramLage, type Projekt, type Raum, type Sitzung, type SprachLage, type Zustand } from './bruecke'
import { SPRACHEN, setzeSprache, t, type Schluessel, type Sprache } from '../texte'
import { I } from './icon'
import { RechnerAbschnitt } from './rechner'
import * as T from './terminal'
import { themaAus, themen, type Gestaltung, type Palette, type Thema } from '../core/thema'
import type { HeimatSicht } from '../core/heimat-regeln'

interface HelferLage { an: boolean; jeLauf: number; lokal: { url: string; modell: string; schluesselDa: boolean }; gateway: { url: string; modell: string; schluesselDa: boolean }; zuletzt: { zeit: string; art?: 'lokal' | 'gateway'; modell?: string; saetze: number; ms: number } | null }
interface Vorlage { id: string; name: string; zweck: string; git: boolean; artefakte: { typ: string; titel: string }[] }

export type DialogArt =
  | { art: 'sitzung'; roadmap?: { artefakt: string; punkt: string; titel: string }; auftrag?: string; titel?: string }
  | { art: 'artefakt' }
  // Ohne `dienst`: neu hinterlegen; mit: diesen bearbeiten (R-80). `zurueck`: danach wieder die Verwaltung.
  | { art: 'dienst'; dienst?: Dienst; zurueck?: boolean }
  | { art: 'dienst-start'; dienst: Dienst; projektId: string; neustart?: boolean }
  // Verwaltung der Dienste (R-80); `auswahl`: dieser Dienst ist gewählt und zeigt seine Ausgabe.
  | { art: 'dienste'; auswahl?: string }
  | { art: 'dienst-weg'; dienst: Dienst; projektId: string; zurueck?: boolean }
  | { art: 'beenden'; sitzung: Sitzung }
  | { art: 'einstellungen' }
  | { art: 'projekt-neu' }
  | { art: 'projekt' }
  // Aus der Projektleiste entfernen (R-82): fragt nach, löscht keine Datei.
  | { art: 'projekt-weg'; projekt: Projekt }
  | { art: 'heimat'; pid?: string; kennung?: string; name: string; werkzeug?: boolean }

interface Props {
  dialog: DialogArt
  raum: Raum
  z: Zustand
  zu: () => void
  melde: (text: string) => void
  starte: (o: Record<string, unknown>) => Promise<void>
  fertig: (a?: Artefakt) => Promise<void>
  setZ: (z: Zustand) => void
  thema: Thema
  setThema: (t: Thema) => void
  gestaltung: Gestaltung
  setGestaltung: (g: Gestaltung) => void
  projektNeu: (p: Projekt) => Promise<void>
  /** Nach dem Wechsel der Anzeigesprache: offene Ansichten neu laden. */
  sprachwechsel: () => void
  /** Öffnet einen anderen Dialog an Stelle dieses. */
  oeffne: (d: DialogArt) => void
  /** Kontextmenü eines Dienstes (R-80), am Zeiger; `verwaltung`: aus der Verwaltung gerufen. */
  dienstMenue: (e: MouseEvent, d: Dienst, verwaltung?: boolean) => void
  /** Ein Projekt ist aus der Liste genommen (R-82): neue Liste; war es offen, schließt die Oberfläche es. */
  projektWeg: (pid: string, projekte: Projekt[]) => void
}

/** Setzt Elemente in eine Textvorlage ein: `{name}` wird durch `teile.name` ersetzt. */
function mitTeilen(vorlage: string, teile: Record<string, ComponentChildren>): ComponentChildren[] {
  return vorlage.split(/\{(\w+)\}/).map((s, i) => (i % 2 ? teile[s] ?? `{${s}}` : s))
}

const fehlerText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function Dialoge(p: Props) {
  const d = p.dialog
  return (
    <div class="schleier" onMouseDown={(e) => { if (e.target === e.currentTarget) p.zu() }}>
      {d.art === 'sitzung' && <SitzungDialog {...p} dialog={d} />}
      {d.art === 'artefakt' && <ArtefaktDialog {...p} />}
      {d.art === 'projekt-neu' && <ProjektNeuDialog {...p} />}
      {d.art === 'dienst' && <DienstDialog {...p} dialog={d} />}
      {d.art === 'dienste' && <DiensteDialog {...p} auswahl={d.auswahl} />}
      {d.art === 'dienst-weg' && <DienstWeg {...p} dialog={d} />}
      {d.art === 'projekt' && <ProjektDialog {...p} />}
      {d.art === 'projekt-weg' && <ProjektWeg {...p} dialog={d} />}
      {d.art === 'heimat' && <HeimatDialog {...p} dialog={d} />}
      {d.art === 'einstellungen' && <Einstellungen {...p} />}
      {d.art === 'dienst-start' && <DienstStart {...p} dienst={d.dienst} projektId={d.projektId} neustart={d.neustart} />}
      {d.art === 'beenden' && (
        <div class="dialog">
          <header><h2>{t('ui.beenden.titel', { titel: d.sitzung.titel })}</h2></header>
          <div class="rumpf"><span>{t('ui.beenden.text')}</span></div>
          <footer>
            <button class="knopf" onClick={p.zu}>{t('ui.beenden.weiter')}</button>
            <button class="knopf gefahr" onClick={async () => { await ruf('sitzungBeenden', d.sitzung.id); p.zu() }}>{t('ui.beenden.ja')}</button>
          </footer>
        </div>
      )}
    </div>
  )
}

function SitzungDialog(p: Props & { dialog: Extract<DialogArt, { art: 'sitzung' }> }) {
  const rm = p.dialog.roadmap
  const [cli, setCli] = useState(p.raum.projekt.cli)
  const [titel, setTitel] = useState(rm ? `${rm.punkt} ${rm.titel}`.slice(0, 40) : p.dialog.titel ?? '')
  const [zweck, setZweck] = useState('')
  const [auftrag, setAuftrag] = useState(p.dialog.auftrag ?? '')
  const [briefing, setBriefing] = useState('')
  const [zeigeBriefing, setZeigeBriefing] = useState(!!rm)
  const [frei, setFrei] = useState(p.z.kern.ohneRueckfragen)
  // Das Briefing ist vor dem Start einsehbar (RM-03).
  useEffect(() => {
    void ruf<string>('briefingVorschau', p.raum.projekt.id, { titel, zweck, roadmap: rm && { artefakt: rm.artefakt, punkt: rm.punkt } }).then(setBriefing).catch(() => setBriefing(''))
  }, [zweck])
  return (
    <div class="dialog breit">
      <header><h2>{rm ? t('ui.sd.titelPunkt', { punkt: rm.punkt }) : t('ui.neueSitzung')}</h2></header>
      <div class="rumpf">
        <div class="zeile">
          <label>CLI
            <select class="feld" value={cli} onChange={(e) => setCli((e.target as HTMLSelectElement).value)}>
              {p.z.clis.map((c) => <option value={c.id} disabled={!c.da}>{c.name}{c.da ? '' : t('ui.sd.nichtGefunden')}</option>)}
            </select>
          </label>
          <label>{t('ui.titel')}<input class="feld" value={titel} placeholder={t('ui.sd.titelPlatz')} onInput={(e) => setTitel((e.target as HTMLInputElement).value)} /></label>
        </div>
        <label>{t('ui.sd.zweck')}<input class="feld" value={zweck} onInput={(e) => setZweck((e.target as HTMLInputElement).value)} /></label>
        <label>{rm ? t('ui.sd.ergaenzung') : t('ui.sd.ersterAuftrag')}
          <textarea class="feld" rows={3} value={auftrag} onInput={(e) => setAuftrag((e.target as HTMLTextAreaElement).value)} />
        </label>
        <label class="haken"><input type="checkbox" checked={frei} onChange={(e) => setFrei((e.target as HTMLInputElement).checked)} /><span>{t('ui.sd.frei')}{cli === 'pi' ? t('ui.sd.freiPi') : ''}</span></label>
        <div><button class={`knopf${zeigeBriefing ? ' an' : ''}`} onClick={() => setZeigeBriefing(!zeigeBriefing)}>{t('ui.sd.briefing')}</button></div>
        {zeigeBriefing && <div class="vorschau" style={{ maxHeight: '34vh' }}>{briefing || t('ui.sd.briefingLaedt')}</div>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.abbrechen')}</button>
        <button class="knopf haupt" onClick={() => void p.starte({ projektId: p.raum.projekt.id, cli, titel: titel || undefined, zweck: zweck || undefined, auftrag: auftrag || undefined, ohneRueckfragen: frei, roadmap: rm && { artefakt: rm.artefakt, punkt: rm.punkt } })}>{t('ui.sd.starten')}</button>
      </footer>
    </div>
  )
}

function ProjektNeuDialog(p: Props) {
  const [vorlagen, setVorlagen] = useState<Vorlage[]>([])
  const [wahl, setWahl] = useState('')
  const [name, setName] = useState('')
  const [ordner, setOrdner] = useState(p.z.wurzeln[0] ?? '')
  const [git, setGit] = useState(false)
  const [fehler, setFehler] = useState('')
  useEffect(() => { void ruf<Vorlage[]>('vorlagen').then((v) => { setVorlagen(v); if (v[0]) { setWahl(v[0].id); setGit(v[0].git) } }) }, [])
  const v = vorlagen.find((x) => x.id === wahl)
  return (
    <div class="dialog">
      <header><h2>{t('ui.projektAusVorlage')}</h2></header>
      <div class="rumpf">
        <div class="vorlagen">
          {vorlagen.map((x) => (
            <button class={`vorlage${x.id === wahl ? ' an' : ''}`} onClick={() => { setWahl(x.id); setGit(x.git) }}>
              <b>{x.name}</b><span>{x.zweck}</span>
            </button>
          ))}
        </div>
        {v && <span class="leise">{t('ui.pn.legtAn', { liste: v.artefakte.map((a) => a.titel).join(', ') })}</span>}
        <label>{t('ui.pn.name')}<input class="feld" value={name} onInput={(e) => { setName((e.target as HTMLInputElement).value); setFehler('') }} /></label>
        <label>{t('ui.pn.ordner')}
          <span class="zeile">
            <input class="feld mono" style={{ flex: 1 }} value={ordner} spellcheck={false} onInput={(e) => { setOrdner((e.target as HTMLInputElement).value); setFehler('') }} />
            <button class="knopf" onClick={async () => { const o = await fenster<string | null>('ordnerWaehlen'); if (o) setOrdner(o) }}>{t('ui.pn.waehlen')}</button>
          </span>
        </label>
        <label class="haken"><input type="checkbox" checked={git} onChange={(e) => setGit((e.target as HTMLInputElement).checked)} />{t('ui.pn.git')}</label>
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.abbrechen')}</button>
        <button class="knopf haupt" disabled={!name.trim() || !ordner.trim() || !v} onClick={async () => {
          try {
            const r = await ruf<{ projekt: Projekt; hinweise: string[] }>('projektAusVorlage', { ordner, name, vorlage: wahl, git })
            if (r.hinweise.length) p.melde(r.hinweise.join(' '))
            await p.projektNeu(r.projekt)
          } catch (e) { setFehler(fehlerText(e)) }
        }}>{t('ui.pn.anlegen')}</button>
      </footer>
    </div>
  )
}

function ArtefaktDialog(p: Props) {
  const [typ, setTyp] = useState(p.z.typen[0]?.id ?? 'roadmap')
  const [titel, setTitel] = useState('')
  const [quelle, setQuelle] = useState('')
  const [url, setUrl] = useState('http://127.0.0.1:')
  const [fehler, setFehler] = useState('')
  const gewaehlt = p.z.typen.find((x) => x.id === typ)
  const [systeme, setSysteme] = useState<{ id: string; name: string; version: string; pfad: string }[] | null>(null)
  const [system, setSystem] = useState('')
  useEffect(() => { if (typ === 'designsystem' && !systeme) void ruf<typeof systeme>('designsysteme').then((l) => setSysteme(l ?? [])) }, [typ])
  const mitQuelle = typ === 'dokument' || typ === 'projektblatt'
  return (
    <div class="dialog">
      <header><h2>{t('ui.artefaktAnlegen')}</h2></header>
      <div class="rumpf">
        <label>{t('ui.ad.typ')}
          <select class="feld" value={typ} onChange={(e) => setTyp((e.target as HTMLSelectElement).value)}>
            {p.z.typen.map((x) => <option value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {gewaehlt && <span class="leise">{gewaehlt.zweck}</span>}
        <label>{t('ui.titel')}<input class="feld" value={titel} onInput={(e) => setTitel((e.target as HTMLInputElement).value)} /></label>
        {mitQuelle && <label>{typ === 'projektblatt' ? t('ui.ad.dateiBlatt') : t('ui.ad.dateiNeu')}
          <input class="feld mono" value={quelle} placeholder={typ === 'projektblatt' ? 'PROJEKT.md' : t('ui.ad.beispiel')} onInput={(e) => setQuelle((e.target as HTMLInputElement).value)} /></label>}
        {typ === 'designsystem' && systeme && (systeme.length
          ? <label>{t('ui.ad.system')}
              <select class="feld" value={system} onChange={(e) => {
                const id = (e.target as HTMLSelectElement).value
                setSystem(id)
                const s = systeme.find((x) => x.id === id)
                if (s && (!titel.trim() || systeme.some((x) => x.name === titel.trim()))) setTitel(s.name)
              }}>
                <option value="" />
                {systeme.map((s) => <option value={s.id}>{s.name}{s.version ? ` ${s.version}` : ''}</option>)}
              </select>
            </label>
          : <span class="fehler">{t('ui.ad.keineSysteme')}</span>)}
        {typ === 'web' && <label>{t('ui.ad.adresse')}<input class="feld mono" value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} /></label>}
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.abbrechen')}</button>
        <button class="knopf haupt" disabled={!titel.trim() || (typ === 'designsystem' && !system)} onClick={async () => {
          try {
            const a = await ruf<Artefakt>('artefaktNeu', p.raum.projekt.id, { typ, titel: titel.trim(), quelle: quelle.trim() || undefined, url: typ === 'web' ? url.trim() : undefined, system: typ === 'designsystem' ? system : undefined })
            await p.fertig(a)
          } catch (e) { setFehler(fehlerText(e)) }
        }}>{t('ui.ad.anlegen')}</button>
      </footer>
    </div>
  )
}

/** Name, Angaben und weitere Ordner des Projekts (PS-16, PS-17, PS-19). Der Name gehört dem Projekt, nicht dem Ordner. */
function ProjektDialog(p: Props) {
  const pj = p.raum.projekt
  const ordnerName = pj.pfad.split(/[\\/]/).filter(Boolean).pop() ?? ''
  const [name, setName] = useState(pj.name === ordnerName ? '' : pj.name)
  const [meta, setMeta] = useState<ProjektMeta>(pj.meta ?? { veroeffentlichung: 'privat', grundregel: true })
  const [ordner, setOrdner] = useState<WeitererOrdner[]>(pj.ordner ?? [])
  const [fehler, setFehler] = useState('')
  const m = (patch: Partial<ProjektMeta>) => setMeta({ ...meta, ...patch })
  const o = (i: number, patch: Partial<WeitererOrdner>) => setOrdner(ordner.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const ortOk = !meta.ort || /^https?:\/\/\S+$/.test(meta.ort.trim())
  return (
    <div class="dialog breit">
      <header><h2>{t('ui.pj.titel')}</h2></header>
      <div class="rumpf">
        <span class="leise">{t('ui.pj.text')}</span>
        <label>{t('ui.pj.name')}<input class="feld" value={name} maxLength={120} placeholder={t('ui.pj.nameLeer', { ordner: ordnerName })} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        <label>{t('ui.pj.ordner')}<input class="feld mono" value={pj.pfad} readOnly /></label>
        <label>{t('ui.pj.kennung')}<input class="feld mono" value={pj.id} readOnly /></label>
        {!pj.hatCoop && <span class="leise">{t('ui.pj.ohneCoop')}</span>}

        <h3>{t('ui.pj.angaben')}</h3>
        <label>{t('ui.pj.stand')}
          <select class="feld" value={meta.veroeffentlichung} onChange={(e) => m({ veroeffentlichung: (e.target as HTMLSelectElement).value as ProjektMeta['veroeffentlichung'] })}>
            <option value="privat">{t('ui.pj.stand.privat')}</option>
            <option value="vorbereitet">{t('ui.pj.stand.vorbereitet')}</option>
            <option value="veroeffentlicht">{t('ui.pj.stand.veroeffentlicht')}</option>
          </select>
        </label>
        <label>{t('ui.pj.lizenz')}<input class="feld mono" list="pj-lizenzen" value={meta.lizenz ?? ''} maxLength={60} placeholder={t('ui.pj.lizenzLeer')} onInput={(e) => m({ lizenz: (e.target as HTMLInputElement).value })} /></label>
        <datalist id="pj-lizenzen">{['MIT', 'Apache-2.0', 'BSD-3-Clause', 'MPL-2.0', 'GPL-3.0-only', 'AGPL-3.0-only', 'LGPL-3.0-only', 'CC-BY-4.0', 'CC0-1.0'].map((l) => <option value={l} />)}</datalist>
        <label>{t('ui.pj.ort')}<input class="feld mono" value={meta.ort ?? ''} placeholder="https://…" onInput={(e) => m({ ort: (e.target as HTMLInputElement).value })} /></label>
        {!ortOk && <span class="fehler">{t('ui.pj.ortFalsch')}</span>}
        {meta.veroeffentlichung !== 'privat' && (
          <label class="haken"><input type="checkbox" checked={meta.grundregel} onChange={(e) => m({ grundregel: (e.target as HTMLInputElement).checked })} /><span>{t('ui.pj.grundregel')}</span></label>
        )}
        <span class="leise">{t('ui.pj.angabenText')}</span>

        <h3>{t('ui.pj.weitere')}</h3>
        <span class="leise">{t('ui.pj.weitereText')}</span>
        {pj.ordnerOffen && <span class="fehler">{t('ui.pj.ordnerOffen')}</span>}
        {ordner.map((x, i) => (
          <div class="pj-ordner">
            <span class={`mono pfad${x.da === false ? ' fehlt' : ''}`} title={x.pfad}>{x.pfad}{x.da === false ? ` — ${t('ui.pj.fehlt')}` : ''}</span>
            <select class="feld" value={x.rolle} onChange={(e) => o(i, { rolle: (e.target as HTMLSelectElement).value as WeitererOrdner['rolle'] })}>
              <option value="lesen">{t('ui.pj.rolle.lesen')}</option>
              <option value="schreiben">{t('ui.pj.rolle.schreiben')}</option>
            </select>
            <input class="feld" value={x.beschreibung ?? ''} maxLength={200} placeholder={t('ui.pj.beschreibung')} onInput={(e) => o(i, { beschreibung: (e.target as HTMLInputElement).value })} />
            <button class="knopf flach" title={t('ui.pj.entfernen')} onClick={() => setOrdner(ordner.filter((_, j) => j !== i))}><I n="close" /></button>
          </div>
        ))}
        <div><button class="knopf" onClick={async () => {
          const pfad = await fenster<string | null>('ordnerWaehlen')
          if (pfad && pfad !== pj.pfad && !ordner.some((x) => x.pfad === pfad)) setOrdner([...ordner, { pfad, rolle: 'lesen', da: true }])
        }}><I n="folder" />{t('ui.pj.ordnerDazu')}</button></div>
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.abbrechen')}</button>
        <button class="knopf haupt" disabled={!ortOk} onClick={async () => {
          try {
            const neu = await ruf<Projekt>('projektSpeichern', pj.id, { name, meta: { ...meta, ort: meta.ort?.trim() }, ordner: ordner.map(({ pfad, rolle, beschreibung }) => ({ pfad, rolle, beschreibung })) })
            p.setZ({ ...p.z, projekte: p.z.projekte.map((x) => (x.id === neu.id ? neu : x)) })
            await p.fertig()
          } catch (e) { setFehler(fehlerText(e)) }
        }}>{t('ui.pj.speichern')}</button>
      </footer>
    </div>
  )
}

interface HeimatOptionen {
  kennung?: string
  hier: { name: string; liegt: boolean; projekt?: { name: string; pfad: string }; sicht?: HeimatSicht }
  rechner: { name: string; verbunden: boolean; liegt: boolean; projektName?: string; sicht?: HeimatSicht }[]
}

/**
 * Heimat eines Projekts (R-63): Nur der Heimatrechner schreibt .coop/ und führt die Sessions. Festgelegt wird hier; wirksam
 * wird es, wenn auch am anderen Rechner jemand im Deck zustimmt. Ohne erreichbaren Rechner gibt es nichts festzulegen.
 */
function HeimatDialog(p: Props & { dialog: Extract<DialogArt, { art: 'heimat' }> }) {
  const d = p.dialog
  const [o, setO] = useState<HeimatOptionen | null>(null)
  const [fehler, setFehler] = useState('')
  const [ergebnis, setErgebnis] = useState('')
  const [mit, setMit] = useState('')
  const laden = () => void ruf<HeimatOptionen>('heimatOptionen', { pid: d.pid, kennung: d.kennung }).then((x) => {
    setO(x)
    const moeglich = x.rechner.filter((r) => r.verbunden && r.liegt)
    if (!mit && moeglich.length) setMit(moeglich[0].name)
  }).catch((e) => setFehler(fehlerText(e)))
  useEffect(laden, [])
  const festlegen = async (ziel: string) => {
    setFehler(''); setErgebnis('')
    try {
      setErgebnis(await ruf<string>('heimatFestlegen', { pid: d.pid, kennung: o?.kennung ?? d.kennung, ziel, mit: ziel === 'hier' ? mit || undefined : undefined }))
      laden()
    } catch (e) { setFehler(fehlerText(e)) }
  }
  const h = o?.hier.sicht
  const lageText = !h ? '' : h.lage === 'widerspruch' ? t('ui.heimat.widerspruch')
    : h.festgelegt ? t(h.lage === 'hier' ? 'ui.heimat.hier' : 'ui.heimat.dort', { name: h.heimatName ?? '', mit: h.gegenstelleName ?? '', seit: (h.seit ?? '').slice(0, 16).replace('T', ' ') })
    : t('ui.heimat.frei')
  const moeglich = o?.rechner.filter((r) => r.verbunden && r.liegt) ?? []
  // Liegt das Projekt hier, gelten Name und Pfad von hier: geändert wird dieses Projekt. Namen von dort sind als solche
  // gekennzeichnet, und weichen sie ab, sagt der Dialog es, bevor jemand bestätigt.
  const hierName = o?.hier.projekt?.name
  const titel = hierName ?? (o ? t('ui.heimat.nameVon', { name: d.name, rechner: o.rechner.find((r) => r.projektName)?.name ?? '' }) : d.name)
  const abweichend = hierName ? o!.rechner.filter((r) => r.projektName && r.projektName !== hierName) : []
  return (
    <div class="dialog">
      <header><h2>{t(d.werkzeug ? 'ui.heimat.werkzeugTitel' : 'ui.heimat.titel')} · {titel}</h2></header>
      <div class="rumpf">
        <span class="leise">{t(d.werkzeug ? 'ui.heimat.werkzeugText' : 'ui.heimat.text')}</span>
        {o?.hier.projekt && <span class="mono leise">{o.hier.projekt.pfad}</span>}
        {abweichend.map((r) => <span class="fehler">{t('ui.heimat.nameWeicht', { rechner: r.name, name: r.projektName ?? '', hier: hierName ?? '' })}</span>)}
        {!o && !fehler && <span class="leise">{t('ui.heimat.laedt')}</span>}
        {o && <span>{lageText}</span>}
        {h?.wartet && (
          <div class="reihe">
            <span>{t('ui.heimat.wartet', { name: h.wartet.heimatName, mit: h.wartet.gegenstelleName })}</span>
            <button class="knopf flach" onClick={async () => { try { await ruf('heimatZurueckziehen', o?.kennung); laden() } catch (e) { setFehler(fehlerText(e)) } }}>{t('ui.heimat.zurueckziehen')}</button>
          </div>
        )}
        {o && !o.hier.liegt && <span class="leise">{t('heimat.liegtNichtHier', { projekt: titel })}</span>}
        {o?.hier.liegt && o.rechner.length > 0 && (
          <div class="reihe">
            {(
              <>
                <button class="knopf" disabled={!moeglich.length} onClick={() => void festlegen('hier')}><I n="home" />{t('ui.heimat.hierSetzen')}</button>
                {moeglich.length > 1 && (
                  <select class="feld" value={mit} onChange={(e) => setMit((e.target as HTMLSelectElement).value)}>
                    {moeglich.map((r) => <option value={r.name}>{t('ui.heimat.mit', { name: r.name })}</option>)}
                  </select>
                )}
              </>
            )}
            {moeglich.map((r) => <button class="knopf" onClick={() => void festlegen(r.name)}><I n="server" />{t('ui.heimat.dortSetzen', { name: r.name })}</button>)}
          </div>
        )}
        {o?.rechner.filter((r) => !r.verbunden || !r.liegt).map((r) => <span class="leise">{t(r.verbunden ? 'ui.heimat.liegtNicht' : 'ui.heimat.getrennt', { name: r.name })}</span>)}
        {o && !o.rechner.length && <span class="leise">{t('heimat.ohneRechner')}</span>}
        {ergebnis && <span>{ergebnis}</span>}
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.schliessen')}</button>
      </footer>
    </div>
  )
}

function DienstDialog(p: Props & { dialog: Extract<DialogArt, { art: 'dienst' }> }) {
  const alt = p.dialog.dienst
  const [name, setName] = useState(alt?.name ?? '')
  const [start, setStart] = useState(alt?.start ?? '')
  const [url, setUrl] = useState(alt?.url ?? 'http://127.0.0.1:')
  const [gemeinsam, setGemeinsam] = useState(alt?.gemeinsam ?? false)
  const [zweck, setZweck] = useState(alt?.zweck ?? '')
  const [hilfe, setHilfe] = useState(alt?.hilfe ?? '')
  const [fehler, setFehler] = useState('')
  return (
    <div class="dialog">
      <header><h2>{alt ? t('ui.dd.bearbeiten', { name: alt.name }) : t('ui.dienstHinterlegen')}</h2></header>
      <div class="rumpf">
        <span class="leise">{t(alt ? 'ui.dd.textBearbeiten' : 'ui.dd.text')}</span>
        <label>{t('ui.name')}<input class="feld" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        <label>{t('ui.dd.start')}<input class="feld mono" value={start} placeholder="python3 werkzeuge/cockpit/server.py" onInput={(e) => setStart((e.target as HTMLInputElement).value)} /></label>
        <label>{t('ui.adresse')}<input class="feld mono" value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} /></label>
        <label>{t('ui.dd.zweck')}<input class="feld" value={zweck} maxLength={200} onInput={(e) => setZweck((e.target as HTMLInputElement).value)} /></label>
        <label>{t('ui.dd.hilfe')}<input class="feld mono" value={hilfe} placeholder="http://127.0.0.1:…/hilfe" onInput={(e) => setHilfe((e.target as HTMLInputElement).value)} /></label>
        <label class="haken"><input type="checkbox" checked={gemeinsam} onChange={(e) => setGemeinsam((e.target as HTMLInputElement).checked)} /><span>{t('ui.dd.gemeinsam')}</span></label>
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={() => (p.dialog.zurueck ? p.oeffne({ art: 'dienste', auswahl: alt?.name }) : p.zu())}>{t('ui.abbrechen')}</button>
        <button class="knopf haupt" disabled={!name.trim() || !/^https?:\/\//.test(url)} onClick={async () => {
          try {
            await ruf('dienstSpeichern', p.raum.projekt.id, { name: name.trim(), start: start.trim(), url: url.trim(), gemeinsam, zweck, hilfe }, ...(alt ? [alt.name] : []))
          } catch (e) { setFehler(fehlerText(e)); return }
          await p.fertig()
          if (p.dialog.zurueck) p.oeffne({ art: 'dienste', auswahl: name.trim() })
        }}>{t(alt ? 'ui.dd.speichern' : 'ui.dd.hinterlegen')}</button>
      </footer>
    </div>
  )
}

/** Lampe je Zustand, nach den Formen von NeonCipher (StatusTag): Kreis läuft, Dreieck wartet, Quadrat Fehler, Ring steht. */
export const DIENST_LAMPE: Record<DienstZustandArt, string> = { laeuft: 'fertig', startet: 'arbeitet', steht: 'ruhig', fehler: 'fehler', unbestaetigt: 'wartet', aus: 'aus', aussen: 'ruhig' }

/**
 * Verwaltung der Dienste eines Projekts (R-80): alle mit Zustand und Adresse, die letzte Ausgabe des gewählten.
 * Die Handlungen stehen im Kontextmenü jeder Zeile (Rechtsklick oder der Knopf am Ende), wie in der Fußzeile.
 */
function DiensteDialog(p: Props & { auswahl?: string }) {
  const dort = p.raum.rechner
  const pid = p.raum.projekt.id
  const dienste = p.raum.dienste
  const [wahl, setWahl] = useState(p.auswahl ?? dienste[0]?.name ?? '')
  const [ausgabe, setAusgabe] = useState<{ text: string; zeit: string | null; gekuerzt: boolean } | null>(null)
  const [fehler, setFehler] = useState('')
  const d = dienste.find((x) => x.name === wahl)
  const z = d ? dienstZustand(d) : null
  const laden = async () => {
    if (!d) { setAusgabe(null); return }
    try { setAusgabe(await ruf('dienstAusgabe', pid, d.name)); setFehler('') } catch (e) { setAusgabe(null); setFehler(fehlerText(e)) }
  }
  // Neu laden, wenn ein anderer gewählt ist oder sich sein Zustand ändert (gestartet, angehalten, gescheitert).
  useEffect(() => { void laden() }, [wahl, z, d?.vonUns])
  return (
    <div class="dialog breit">
      <header><h2>{t('ui.dv.titel')}</h2></header>
      <div class="rumpf">
        <span class="leise">{dort ? t('ui.dv.textDort', { name: dort }) : t('ui.dv.text')}</span>
        {!dienste.length && <span class="leise">{t('ui.dv.keine')}</span>}
        {dienste.length > 0 && (
          <ul class="dienstliste">
            {dienste.map((x) => {
              const zx = dienstZustand(x)
              return (
                <li>
                  <div class="eintrag" role="button" tabIndex={0} aria-selected={x.name === wahl} title={x.start || undefined}
                    onClick={() => setWahl(x.name)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setWahl(x.name) } }}
                    onContextMenu={(e) => { e.preventDefault(); setWahl(x.name); p.dienstMenue(e, x, true) }}>
                    <span class="text">
                      <b>{x.name}</b>
                      <span class="mono leise">{x.url || t('ui.dv.adresseDort')}{x.gemeinsam ? ` · ${t('ui.dv.gemeinsam')}` : ''}</span>
                    </span>
                    <span class="zustand"><span class={`led ${DIENST_LAMPE[zx]}`} />{t(`ui.dv.z.${zx}` as Schluessel)}</span>
                    <button class="knopf icon flach" title={t('ui.dv.aktionen')} aria-label={t('ui.dv.aktionen')} onClick={(e) => { e.stopPropagation(); setWahl(x.name); p.dienstMenue(e, x, true) }}><I n="more" /></button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {d && (
          <>
            <h3>{t('ui.dv.ausgabe', { name: d.name })}</h3>
            {d.fehler && <span class="fehler">{d.fehler}</span>}
            <div class="vorschau dienstausgabe">{ausgabe?.text.trim() ? ausgabe.text : t('ui.dv.keineAusgabe')}</div>
            {ausgabe?.zeit && <span class="leise mono">{t(ausgabe.gekuerzt ? 'ui.dv.standGekuerzt' : 'ui.dv.stand', { zeit: new Date(ausgabe.zeit).toLocaleString() })}</span>}
          </>
        )}
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        {d && <button class="knopf" onClick={() => void laden()}><I n="refresh" />{t('ui.dv.neuLaden')}</button>}
        {!dort && <button class="knopf" onClick={() => p.oeffne({ art: 'dienst', zurueck: true })}><I n="plus" />{t('ui.dienstHinterlegen')}</button>}
        <button class="knopf" onClick={p.zu}>{t('ui.schliessen')}</button>
      </footer>
    </div>
  )
}

/** Entfernen fragt einmal nach: der Dienst verschwindet aus dem Projekt, mit seiner Bestätigung. */
function DienstWeg(p: Props & { dialog: Extract<DialogArt, { art: 'dienst-weg' }> }) {
  const d = p.dialog.dienst
  const [fehler, setFehler] = useState('')
  const zurueck = () => (p.dialog.zurueck ? p.oeffne({ art: 'dienste' }) : p.zu())
  return (
    <div class="dialog">
      <header><h2>{t('ui.dv.wegTitel', { name: d.name })}</h2></header>
      <div class="rumpf">
        <span>{p.raum.rechner ? t('ui.dv.wegTextDort', { name: p.raum.rechner }) : t('ui.dv.wegText')}</span>
        {d.start && <div class="vorschau">{d.start}</div>}
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={zurueck}>{t('ui.abbrechen')}</button>
        <button class="knopf gefahr" onClick={async () => {
          try { await ruf('dienstEntfernen', p.dialog.projektId, d.name) } catch (e) { setFehler(fehlerText(e)); return }
          await p.fertig()
          if (p.dialog.zurueck) p.oeffne({ art: 'dienste' })
        }}><I n="trash" />{t('ui.dv.entfernen')}</button>
      </footer>
    </div>
  )
}

/**
 * Nachfrage vor dem Entfernen aus der Projektleiste (R-82). Der Kern weist ab, solange Sessions oder vom Deck
 * gestartete Dienste laufen; die Meldung steht dann hier.
 */
function ProjektWeg(p: Props & { dialog: Extract<DialogArt, { art: 'projekt-weg' }> }) {
  const pj = p.dialog.projekt
  const [fehler, setFehler] = useState('')
  return (
    <div class="dialog">
      <header><h2>{t('ui.pm.wegTitel', { name: pj.name })}</h2></header>
      <div class="rumpf">
        <span>{t('ui.pm.wegText')}</span>
        <div class="vorschau">{pj.pfad}</div>
        {fehler && <span class="fehler">{fehler}</span>}
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.abbrechen')}</button>
        <button class="knopf gefahr" onClick={async () => {
          let ps: Projekt[]
          try { ps = await ruf<Projekt[]>('projektVergessen', pj.id) } catch (e) { setFehler(fehlerText(e)); return }
          p.projektWeg(pj.id, ps)
        }}><I n="trash" />{t('ui.pm.wegJa')}</button>
      </footer>
    </div>
  )
}

/** Bestätigt wird der Dienst des Projekts, aus dem er geladen wurde, und genau in der Fassung, die hier steht. */
function DienstStart(p: Props & { dienst: Dienst; projektId: string; neustart?: boolean }) {
  const [laeuft, setLaeuft] = useState(false)
  return (
    <div class="dialog">
      <header><h2>{t(p.neustart ? 'ui.ds.titelNeu' : 'ui.ds.titel', { name: p.dienst.name })}</h2></header>
      <div class="rumpf">
        <span>{t('ui.ds.text')}</span>
        <div class="vorschau">{p.dienst.start || t('ui.ds.keinBefehl')}</div>
        {(p.dienst.gemeinsam || p.dienst.zweck || p.dienst.hilfe) && (
          <>
            <span>{t(p.dienst.gemeinsam ? 'ui.ds.gemeinsam' : 'ui.ds.eigen')}</span>
            <div class="vorschau">{p.dienst.name} ({p.dienst.url}): {p.dienst.zweck || '—'}{p.dienst.hilfe ? `\ncurl -s ${p.dienst.hilfe}` : ''}</div>
          </>
        )}
        <span class="leise mono">{p.dienst.url}</span>
      </div>
      <footer>
        <button class="knopf" onClick={p.zu}>{t('ui.ds.nicht')}</button>
        <button class="knopf haupt" disabled={laeuft} onClick={async () => {
          setLaeuft(true)
          try { await ruf(p.neustart ? 'dienstNeustarten' : 'dienstStarten', p.projektId, p.dienst.name, true, p.dienst.kennung) } catch (e) { p.melde(fehlerText(e)) }
          await p.fertig()
        }}>{laeuft ? t('ui.ds.startet') : t(p.dienst.start ? 'ui.ds.ja' : 'ui.ds.jaOhneStart')}</button>
      </footer>
    </div>
  )
}

function Einstellungen(p: Props) {
  const [frei, setFrei] = useState(p.z.kern.ohneRueckfragen)
  const [wurzeln, setWurzeln] = useState(p.z.wurzeln.join('\n'))
  const [designOrdner, setDesignOrdner] = useState('')
  const [designStand, setDesignStand] = useState('')
  useEffect(() => { void ruf<string[]>('designOrdner').then((o) => setDesignOrdner((o ?? []).join('\n'))) }, [])
  const [gespeichert, setGespeichert] = useState('')
  const [schrift, setSchrift] = useState(T.schriftGroesse())
  const [name, setName] = useState(p.z.kern.name)
  const [rechnerName, setRechnerName] = useState(p.z.kern.rechner?.name ?? '')
  const s0 = p.z.kern.sprache ?? {}
  const [modell, setModell] = useState(s0.modell ?? '')
  const [ausgabe, setAusgabe] = useState(!!s0.ausgabe)
  const [stimme, setStimme] = useState(s0.stimme ?? '')
  const [piper, setPiper] = useState(s0.piper ?? '')
  const [laut, setLaut] = useState(s0.lautstaerke ?? 100)
  const [bruecke, setBruecke] = useState(s0.bruecke ?? '')
  const [tasten, setTasten] = useState(Object.entries(s0.tasten ?? {}).map(([k, v]) => `${k}=${v}`).join('\n'))
  const [lage, setLage] = useState<SprachLage | null>(null)
  useEffect(() => { void ruf<SprachLage>('spracheLage').then(setLage) }, [])
  const [mobil, setMobil] = useState<MobilLage | null>(null)
  const [mobilPort, setMobilPort] = useState('')
  const [mobilAdresse, setMobilAdresse] = useState('')
  const [kopiert, setKopiert] = useState(false)
  const mobilUebernehmen = (m: MobilLage) => { setMobil(m); setMobilPort(String(m.port)); setMobilAdresse(m.adresse); setKopiert(false) }
  useEffect(() => { void ruf<MobilLage>('mobilLage').then(mobilUebernehmen) }, [])
  const [tele, setTele] = useState<TelegramLage | null>(null)
  const [teleToken, setTeleToken] = useState('')
  const [teleChat, setTeleChat] = useState('')
  const [teleStand, setTeleStand] = useState('')
  const teleUebernehmen = (l: TelegramLage) => { setTele(l); setTeleChat(l.chat); setTeleToken('') }
  useEffect(() => { void ruf<TelegramLage>('telegramLage').then(teleUebernehmen) }, [])
  const [hf, setHf] = useState<HelferLage | null>(null)
  const [hfFeld, setHfFeld] = useState({ lokalUrl: '', lokalModell: '', lokalSchluessel: '', gatewayUrl: '', gatewayModell: '', gatewaySchluessel: '', jeLauf: '' })
  const [hfStand, setHfStand] = useState('')
  const hfUebernehmen = (l: HelferLage) => { setHf(l); setHfFeld({ lokalUrl: l.lokal.url, lokalModell: l.lokal.modell, lokalSchluessel: '', gatewayUrl: l.gateway.url, gatewayModell: l.gateway.modell, gatewaySchluessel: '', jeLauf: String(l.jeLauf) }) }
  useEffect(() => { void ruf<HelferLage>('helferLage').then(hfUebernehmen) }, [])
  const hfSpeichern = async () => hfUebernehmen(await ruf<HelferLage>('helferEinstellen', {
    jeLauf: Number(hfFeld.jeLauf) || 0,
    lokal: { url: hfFeld.lokalUrl, modell: hfFeld.lokalModell, schluessel: hfFeld.lokalSchluessel },
    gateway: { url: hfFeld.gatewayUrl, modell: hfFeld.gatewayModell, schluessel: hfFeld.gatewaySchluessel },
  }))
  const hfEingabe = (k: keyof typeof hfFeld, platz: string, geheim = false) => {
    const setze = (e: Event) => setHfFeld({ ...hfFeld, [k]: (e.target as HTMLInputElement).value })
    return geheim
      ? <input class="feld mono" type="password" autocomplete="off" spellcheck={false} value={hfFeld[k]} placeholder={platz} onInput={setze} />
      : <input class="feld mono" autocomplete="off" spellcheck={false} value={hfFeld[k]} placeholder={platz} onInput={setze} />
  }
  const mobilSetzen = async (patch: { an?: boolean; port?: number; adresse?: string; neuerSchluessel?: boolean }) => mobilUebernehmen(await ruf<MobilLage>('mobilEinstellen', patch))
  /** Anzeigesprache wechseln: Kern, eigene Texte, Zustand der App (rendert alles neu), offene Ansichten. */
  const waehleSprache = async (anzeigesprache: Sprache) => {
    const kern = await ruf<Zustand['kern']>('kernEinstellen', { anzeigesprache })
    setzeSprache(kern.anzeigesprache)
    p.setZ({ ...p.z, kern })
    p.sprachwechsel()
    // Die Lage trägt Texte aus dem Kern (was fehlt, Namen der Aktionen): in der neuen Sprache holen.
    setLage(await ruf<SprachLage>('spracheLage'))
  }
  const spracheSpeichern = async () => {
    const paare = Object.fromEntries(tasten.split('\n').map((z) => z.split('=').map((x) => x.trim())).filter((x) => x.length === 2 && x[0] && x[1]))
    p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...(p.z.kern.sprache ?? {}), modell, ausgabe, stimme, piper, lautstaerke: laut, bruecke, tasten: paare }) })
    setLage(await ruf<SprachLage>('spracheLage'))
  }
  return (
    <div class="dialog">
      <header><h2>{t('ui.einstellungen')}</h2></header>
      <div class="rumpf">
        <label>{t('ui.einst.sprache')}
          <select class="feld" value={p.z.kern.anzeigesprache} onChange={(e) => void waehleSprache((e.target as HTMLSelectElement).value as Sprache)}>
            {(Object.keys(SPRACHEN) as Sprache[]).map((s) => <option value={s}>{SPRACHEN[s]}</option>)}
          </select>
        </label>
        <span class="leise">{t('ui.einst.spracheHinweis')}</span>
        <label class="haken"><input type="checkbox" checked={frei} onChange={async (e) => {
          const v = (e.target as HTMLInputElement).checked
          setFrei(v)
          p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('kernEinstellen', { ohneRueckfragen: v }) })
        }} /><span>{t('ui.einst.frei')}</span></label>
        <span class="leise">{mitTeilen(t('ui.einst.freiHinweis'), {
          claude: <span class="mono">--dangerously-skip-permissions</span>,
          codex: <span class="mono">--dangerously-bypass-approvals-and-sandbox</span>,
          opencode: <span class="mono">--auto</span>,
        })}</span>
        <label>{t('ui.einst.name')}
          <input class="feld" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} onChange={async () => p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('kernEinstellen', { name }) })} />
        </label>
        {/* Ein Kern älterer Fassung nennt keinen Rechner; die Einstellungen müssen trotzdem aufgehen. */}
        {p.z.kern.rechner && <>
          <label>{t('ui.einst.rechner')}
            <input class="feld" value={rechnerName} onInput={(e) => setRechnerName((e.target as HTMLInputElement).value)} onChange={async () => {
              const r = await ruf<Zustand['kern']['rechner']>('rechnerBenennen', rechnerName)
              setRechnerName(r.name)
              p.setZ({ ...p.z, kern: { ...p.z.kern, rechner: r } })
            }} />
          </label>
          <span class="leise">{t('ui.einst.rechnerHinweis', { kennung: p.z.kern.rechner.kennung.slice(0, 8) })}</span>
        </>}
        <div class="zeile">
          <label>{t('ui.einst.gestaltung')}
            <select class="feld" value={p.gestaltung} onChange={async (e) => {
              const neu = (e.target as HTMLSelectElement).value as Gestaltung
              // Ein Thema, das die neue Gestaltung nicht kennt (Dämmerung, Glut, Tauchgang), wird ihr dunkles.
              const thema = themaAus(neu, p.thema)
              p.setGestaltung(neu); p.setThema(thema)
              p.setZ({ ...p.z, einstellungen: await ruf<Zustand['einstellungen']>('einstellen', { gestaltung: neu, thema }) })
            }}>
              <option value="neoncipher">NeonCipher</option><option value="bluecollar">BlueCollar</option>
            </select>
          </label>
          <label>{t('ui.einst.thema')}
            <select class="feld" value={p.thema} onChange={async (e) => {
              const neu = (e.target as HTMLSelectElement).value as Thema
              p.setThema(neu)
              p.setZ({ ...p.z, einstellungen: await ruf<Zustand['einstellungen']>('einstellen', { thema: neu }) })
            }}>
              {themen(p.gestaltung).map((th) => <option value={th}>{t(p.gestaltung === 'bluecollar' ? (th === 'hell' ? 'ui.thema.hell' : 'ui.thema.dunkel') : th === 'hell' ? 'ui.thema.tag' : th === 'daemmer' ? 'ui.thema.daemmer' : th === 'glut' ? 'ui.thema.glut' : th === 'tauchgang' ? 'ui.thema.tauchgang' : 'ui.thema.nacht')}</option>)}
            </select>
          </label>
        </div>
        <span class="leise">{t('ui.einst.gestaltungHinweis')}</span>
        <label>{t('ui.einst.terminalFarben')}
          <select class="feld" value={p.z.einstellungen.terminalFarben} onChange={async (e) => {
            const neu = (e.target as HTMLSelectElement).value as Palette
            T.setzePalette(neu)
            p.setZ({ ...p.z, einstellungen: await ruf<Zustand['einstellungen']>('einstellen', { terminalFarben: neu }) })
          }}>
            <option value="standard">{t('ui.einst.terminalFarben.standard')}</option><option value="farbsicher">{t('ui.einst.terminalFarben.farbsicher')}</option>
          </select>
        </label>
        <span class="leise">{t('ui.einst.terminalFarbenHinweis')}</span>
        <label>{t('ui.einst.terminalSchrift', { n: schrift })}
          <input type="range" min={T.SCHRIFT_MIN} max={T.SCHRIFT_MAX} step={1} value={schrift} onInput={(e) => setSchrift(T.setzeSchrift(Number((e.target as HTMLInputElement).value)))}
            onChange={async () => p.setZ({ ...p.z, einstellungen: await ruf<Zustand['einstellungen']>('einstellen', { terminalSchrift: T.schriftGroesse() }) })} />
        </label>
        <span class="leise">{t('ui.einst.terminalSchriftHinweis')}</span>
        <label>{t('ui.einst.wurzeln')}
          <textarea class="feld mono" rows={4} value={wurzeln} onInput={(e) => { setWurzeln((e.target as HTMLTextAreaElement).value); setGespeichert('') }} />
        </label>
        <div class="zeile" style={{ alignItems: 'center' }}>
          <span class="leise">{gespeichert}</span>
          <button class="knopf" style={{ flex: 'none' }} onClick={async () => {
            const r = await ruf<{ wurzeln: string[]; projekte: Zustand['projekte'] }>('wurzelnSetzen', wurzeln.split('\n').map((x) => x.trim()).filter(Boolean))
            p.setZ({ ...p.z, wurzeln: r.wurzeln, projekte: r.projekte })
            setWurzeln(r.wurzeln.join('\n'))
            setGespeichert(t(r.projekte.length === 1 ? 'ui.einst.gefunden.eins' : 'ui.einst.gefunden.viele', { n: r.projekte.length }))
          }}>{t('ui.einst.speichern')}</button>
        </div>
        <label>{t('ui.einst.design')}
          <textarea class="feld mono" rows={2} value={designOrdner} spellcheck={false} onInput={(e) => { setDesignOrdner((e.target as HTMLTextAreaElement).value); setDesignStand('') }} />
        </label>
        <div class="zeile" style={{ alignItems: 'center' }}>
          <span class="leise">{designStand || t('ui.einst.designHinweis')}</span>
          <button class="knopf" style={{ flex: 'none' }} onClick={async () => {
            const r = await ruf<{ ordner: string[]; systeme: number }>('designOrdnerSetzen', designOrdner.split('\n').map((x) => x.trim()).filter(Boolean))
            setDesignOrdner(r.ordner.join('\n'))
            setDesignStand(t(r.systeme === 1 ? 'ui.einst.design.eins' : 'ui.einst.design.viele', { n: r.systeme }))
          }}>{t('ui.einst.speichern')}</button>
        </div>
        <h3 style={{ margin: '8px 0 0' }}>{t('ui.einst.voice')}</h3>
        {lage && <div class={`sprachlage ${lage.erkennung ? 'gut' : 'fehlt'}`}>{lage.erkennung ? t('ui.einst.diktatBereit', { modell: lage.modell }) : lage.fehlt.join(' ')}{lage.fernFehler ? ` ${lage.fernFehler}` : ''}</div>}
        <label>{t('ui.einst.modell')}
          <input class="feld mono" value={modell} spellcheck={false} placeholder="~/…/ggml-small.bin" onInput={(e) => setModell((e.target as HTMLInputElement).value)} />
        </label>
        {([['kurzbefehle', s0.kurzbefehle !== false, 'ui.einst.kurzbefehle'], ['selbstSenden', !!s0.selbstSenden, 'ui.einst.selbstSenden']] as const).map(([feld, an, text]) => (
          <label class="haken"><input type="checkbox" checked={an} onChange={async (e) => p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...s0, [feld]: (e.target as HTMLInputElement).checked }) })} /><span>{t(text)}</span></label>
        ))}
        <label class="haken"><input type="checkbox" checked={ausgabe} onChange={async (e) => {
          // Wirkt sofort wie die anderen Haken; übernimmt nur diesen Wert, nicht halb bearbeitete Felder darunter.
          const v = (e.target as HTMLInputElement).checked
          setAusgabe(v)
          if (!v) void ruf('schweigen')
          p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...(p.z.kern.sprache ?? {}), ausgabe: v }) })
        }} /><span>{t('ui.einst.vorlesen')}</span></label>
        <label>{t('ui.einst.sagen')}
          <select class="feld" value={s0.sagen ?? 'knapp'} onChange={async (e) => p.setZ({ ...p.z, kern: await ruf<Zustand['kern']>('spracheEinstellen', { ...(p.z.kern.sprache ?? {}), sagen: (e.target as HTMLSelectElement).value as 'aus' | 'knapp' | 'alles' }) })}>
            {(['knapp', 'alles', 'aus'] as const).map((v) => <option value={v}>{t(`ui.einst.sagen.${v}`)}</option>)}
          </select>
        </label>
        <span class="leise">{t('ui.einst.sagenHinweis')}</span>
        <label>{t('ui.einst.stimme')}
          <input class="feld mono" value={stimme} spellcheck={false} placeholder="~/…/de_DE-….onnx" onInput={(e) => setStimme((e.target as HTMLInputElement).value)} />
        </label>
        {lage && lage.stimmen.length > 1 && (
          <label>{t('ui.einst.stimmenImOrdner')}
            <select class="feld" value={lage.stimmen.find((s) => s.endsWith(stimme.replace(/^~/, ''))) ?? ''} onChange={(e) => setStimme((e.target as HTMLSelectElement).value)}>
              <option value="" />
              {lage.stimmen.map((s) => <option value={s}>{s.split('/').pop()!.replace(/\.onnx$/, '')}</option>)}
            </select>
          </label>
        )}
        <label>{t('ui.einst.piper')}
          <input class="feld mono" value={piper} spellcheck={false} placeholder="~/…/bin/piper" onInput={(e) => setPiper((e.target as HTMLInputElement).value)} />
        </label>
        <label>{t('ui.einst.lautstaerke', { n: laut })}
          <input type="range" min={5} max={150} step={5} value={laut} onInput={(e) => setLaut(Number((e.target as HTMLInputElement).value))} />
        </label>
        {lage && <div class={`sprachlage ${lage.vorleser ? 'gut' : 'fehlt'}`}>{lage.vorleserFehlt ?? t(`ui.einst.vorleser.${lage.vorleser ?? 'keiner'}`)}</div>}
        <div class="zeile" style={{ justifyContent: 'flex-end' }}><button class="knopf flach" style={{ flex: 'none' }} onClick={async () => { await spracheSpeichern(); void ruf('sprechProbe') }}>{t('ui.einst.sprechProbe')}</button></div>
        <label>{t('ui.einst.bruecke')}
          <input class="feld mono" value={bruecke} spellcheck={false} placeholder="/…/bt-remote-bridge" onInput={(e) => setBruecke((e.target as HTMLInputElement).value)} />
        </label>
        <label>{t('ui.einst.tasten', { vorgabe: lage ? Object.entries(lage.tastenVorgabe).map(([k, v]) => `${k}=${v}`).join(', ') : '…' })}
          <textarea class="feld mono" rows={3} value={tasten} spellcheck={false} onInput={(e) => setTasten((e.target as HTMLTextAreaElement).value)} />
        </label>
        {lage && <span class="leise">{t('ui.einst.aktionen', { liste: Object.entries(lage.aktionen).map(([k, v]) => `${k} (${v})`).join(', ') })}</span>}
        <div class="zeile" style={{ justifyContent: 'flex-end' }}><button class="knopf" style={{ flex: 'none' }} onClick={() => void spracheSpeichern()}>{t('ui.einst.voiceSpeichern')}</button></div>
        <h3 style={{ margin: '8px 0 0' }}>{t('ui.einst.telegram')}</h3>
        {tele && (
          <>
            <label class="haken"><input type="checkbox" checked={tele.an} onChange={async (e) => teleUebernehmen(await ruf<TelegramLage>('telegramEinstellen', { an: (e.target as HTMLInputElement).checked }))} /><span>{t('ui.einst.telegramAn')}</span></label>
            <span class="leise">{t('ui.einst.telegramHinweis')}</span>
            <label>{t('ui.einst.telegramToken')}
              <input class="feld mono" type="password" autocomplete="off" spellcheck={false} value={teleToken} placeholder={tele.tokenDa ? t('ui.einst.telegramTokenDa') : '123456789:AA…'} onInput={(e) => setTeleToken((e.target as HTMLInputElement).value)} />
            </label>
            <label>{t('ui.einst.telegramChat')}
              <input class="feld mono" spellcheck={false} value={teleChat} placeholder="123456789" onInput={(e) => setTeleChat((e.target as HTMLInputElement).value)} />
            </label>
            <div class={`sprachlage ${tele.bereit ? 'gut' : 'fehlt'}`}>{teleStand || t(tele.bereit ? 'ui.einst.telegramBereit' : !tele.an ? 'ui.einst.telegramAus' : tele.tokenDa && !tele.tokenGueltig ? 'ui.einst.telegramTokenFalsch' : 'ui.einst.telegramFehlt')}</div>
            <div class="zeile" style={{ justifyContent: 'flex-end' }}>
              <button class="knopf flach" style={{ flex: 'none' }} disabled={!tele.bereit} onClick={async () => { setTeleStand('…'); const f = await ruf<string | null>('telegramProbe'); setTeleStand(f ? t('ui.einst.telegramProbeFehler', { grund: f }) : t('ui.einst.telegramProbeOk')) }}>{t('ui.einst.telegramProbe')}</button>
              <button class="knopf" style={{ flex: 'none' }} onClick={async () => { setTeleStand(''); teleUebernehmen(await ruf<TelegramLage>('telegramEinstellen', { token: teleToken, chat: teleChat })) }}>{t('ui.einst.telegramSpeichern')}</button>
            </div>
          </>
        )}
        <h3 style={{ margin: '8px 0 0' }}>{t('ui.einst.helfer')}</h3>
        {hf && (
          <>
            <label class="haken"><input type="checkbox" checked={hf.an} onChange={async (e) => hfUebernehmen(await ruf<HelferLage>('helferEinstellen', { an: (e.target as HTMLInputElement).checked }))} /><span>{t('ui.einst.helferAn')}</span></label>
            <span class="leise">{t('ui.einst.helferHinweis')}</span>
            <div class="zeile">
              <label>{t('ui.einst.helferLokal')}{hfEingabe('lokalUrl', 'http://…:8000/v1')}</label>
              <label>{t('ui.einst.helferModell')}{hfEingabe('lokalModell', 'qwen…')}</label>
            </div>
            <div class="zeile">
              <label>{t('ui.einst.helferGateway')}{hfEingabe('gatewayUrl', 'http://…:4000/v1')}</label>
              <label>{t('ui.einst.helferModell')}{hfEingabe('gatewayModell', 't1')}</label>
            </div>
            <span class="leise">{t('ui.einst.helferGatewayHinweis')}</span>
            <div class="zeile">
              <label>{t('ui.einst.helferSchluessel')}{hfEingabe('gatewaySchluessel', hf.gateway.schluesselDa ? t('ui.einst.helferSchluesselDa') : 'sk-…', true)}</label>
              <label>{t('ui.einst.helferJeLauf')}{hfEingabe('jeLauf', '30')}</label>
            </div>
            <div class={`sprachlage ${hfStand.startsWith('✓') ? 'gut' : 'fehlt'}`}>{hfStand || (hf.zuletzt ? t('ui.einst.helferZuletzt', { saetze: hf.zuletzt.saetze, quelle: hf.zuletzt.art ? `${t(`ui.einst.helfer.${hf.zuletzt.art}`)} (${hf.zuletzt.modell})` : t('ui.einst.helferKeine'), s: Math.round(hf.zuletzt.ms / 1000) }) : t(hf.an ? 'ui.einst.helferNochNicht' : 'ui.einst.helferAus'))}</div>
            <div class="zeile" style={{ justifyContent: 'flex-end' }}>
              <button class="knopf flach" style={{ flex: 'none' }} onClick={async () => {
                await hfSpeichern(); setHfStand('…')
                const r = await ruf<{ art?: 'lokal' | 'gateway'; modell?: string; satz?: string; ms: number }>('helferProbe')
                setHfStand(!r.art ? t('ui.einst.helferProbeKeine') : r.satz ? `✓ ${t('ui.einst.helferProbeOk', { quelle: t(`ui.einst.helfer.${r.art}`), modell: r.modell ?? '', s: (r.ms / 1000).toFixed(1), satz: r.satz })}` : t('ui.einst.helferProbeStumm', { quelle: t(`ui.einst.helfer.${r.art}`) }))
              }}>{t('ui.einst.helferProbe')}</button>
              <button class="knopf" style={{ flex: 'none' }} onClick={() => { setHfStand(''); void hfSpeichern() }}>{t('ui.einst.helferSpeichern')}</button>
            </div>
          </>
        )}
        <RechnerAbschnitt />
        <h3 style={{ margin: '8px 0 0' }}>{t('ui.einst.mobil')}</h3>
        {mobil && (
          <>
            <label class="haken"><input type="checkbox" checked={mobil.an} onChange={(e) => void mobilSetzen({ an: (e.target as HTMLInputElement).checked })} /><span>{t('ui.einst.mobilAn')}</span></label>
            <span class="leise">{mitTeilen(t('ui.einst.mobilHinweis'), { befehl: <span class="mono">tailscale serve --bg --https={Number(mobilPort) + 1 || 8745} http://127.0.0.1:{mobilPort || mobil.port}</span> })}</span>
            {mobil.fehler && <div class="sprachlage fehlt">{mobil.fehler}</div>}
            <label>{t('ui.einst.mobilPort')}
              <input class="feld mono" inputMode="numeric" value={mobilPort} onInput={(e) => setMobilPort((e.target as HTMLInputElement).value)} />
            </label>
            <label>{t('ui.einst.mobilAdresse')}
              <input class="feld mono" value={mobilAdresse} spellcheck={false} placeholder="https://…:8745" onInput={(e) => setMobilAdresse((e.target as HTMLInputElement).value)} />
            </label>
            <div class="zeile" style={{ justifyContent: 'flex-end' }}><button class="knopf" style={{ flex: 'none' }} onClick={() => void mobilSetzen({ port: Number(mobilPort) || undefined, adresse: mobilAdresse })}>{t('ui.einst.mobilSpeichern')}</button></div>
            {mobil.link && (
              <>
                <span class="leise">{t('ui.einst.mobilLink')}</span>
                <div class="sprachlage gut mono" style={{ overflowWrap: 'anywhere', wordBreak: 'break-all', userSelect: 'text' }}>{mobil.link}</div>
                <div class="zeile" style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
                  <span class="leise">{kopiert ? t('ui.einst.mobilKopiert') : ''}</span>
                  <button class="knopf flach" style={{ flex: 'none' }} onClick={() => void mobilSetzen({ neuerSchluessel: true })}>{t('ui.einst.mobilSchluessel')}</button>
                  <button class="knopf" style={{ flex: 'none' }} onClick={() => void navigator.clipboard.writeText(mobil.link).then(() => setKopiert(true))}>{t('ui.einst.mobilKopieren')}</button>
                </div>
              </>
            )}
          </>
        )}
      </div>
      <footer><button class="knopf haupt" onClick={p.zu}>{t('ui.fertig')}</button></footer>
    </div>
  )
}
