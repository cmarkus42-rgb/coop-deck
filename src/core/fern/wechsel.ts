/**
 * Heimat wechseln über die Fernverbindung (R-72). Der Zustand und die Schritte stehen in `../wechsel.ts`; hier: der
 * Abgleich mit dem anderen Kern, das Treiben eines Wechsels, den dieser Rechner ausgelöst hat, die Methoden für das
 * Fenster und den Befehl `coop projekt heimat wechseln`.
 *
 * Kopiert wird durch den bestehenden Tunnel der Verbindung (SSH), als Aufrufe des Kanals: der Rechner, der den Wechsel
 * ausgelöst hat, liest Blöcke an der Quelle und schreibt sie ans Ziel, je nachdem, welche Seite er selbst ist. So geht
 * es in beide Richtungen mit einer einzigen Verbindung, ohne Shell auf der Gegenseite und ohne Pfade von dort in einer
 * Befehlszeile. Was der Kern dort schickt (Verzeichnis, Namen, Blöcke), prüft der Kern, der schreibt.
 */
import type { Deck, WechselWeg } from '../deck'
import type { Fernrechner } from '.'
import type { Methoden } from '../kanal'
import type { HeimatSicht } from '../heimat-regeln'
import { rechner } from '../rechner'
import { NAME_MUSTER } from './eingabe'
import * as wr from '../wechsel-regeln'
import * as wd from '../wechsel-dateien'
import { fahren, lokaleQuelle, lokalesZiel, weiter, type QuelleSeite, type Wechsel, type ZielSeite } from '../wechsel'
import { HEIMAT_TAKT } from './heimat'
import { t } from '../../texte'

const ABGLEICH_MS = 8000
/** Ein Verzeichnis zu bauen (Prüfsummen über das ganze Projekt) oder die Kopie zu prüfen, dauert bei großen Projekten. */
const LANG_MS = 30 * 60000
const BLOCK_MS = 120000

type FernProjekt = { id?: string; name?: string; kennung?: string; heimat?: HeimatSicht }

/**
 * Was ein anderer Rechner für den Wechsel kennen muss. Ein älterer Kern (vor R-72) kennt diese Methoden nicht; dann
 * wird kein Wechsel mit ihm ausgelöst und kein Abgleich hinausgeschickt (R-75: Ergänzung, kein neues Fernprotokoll).
 */
export const WECHSEL_FERN = ['wechselAbgleich', 'wechselManifest', 'wechselLesen', 'wechselUebergeben', 'wechselBeginnen', 'wechselSchreiben', 'wechselPruefen', 'wechselAnnehmen', 'wechselAbbrechen'] as const

/** Wie lange der Dialog auf die Antwort `fensterOffen` eines anderen Rechners wartet. */
const FENSTER_MS = 4000

/** Laufende Session, wie der Dialog sie nennt: nur der Titel, gekürzt. */
const sitzungTitel = (x: unknown): string | null => {
  const s = x && typeof x === 'object' ? x as { titel?: unknown; zustand?: unknown } : null
  return s && s.zustand !== 'beendet' ? wr.anzeige(typeof s.titel === 'string' ? s.titel : '', 60) || '—' : null
}

/** Wie das Fenster einen Wechsel zeigt. */
export interface WechselSicht extends Wechsel {
  quelleName: string
  zielName: string
  /** Dieser Rechner hat ausgelöst und zugestimmt; der andere hat noch nicht zugestimmt (V14). */
  wartetDort: boolean
  fortschritt?: { dateien: number; bytes: number; gesamtDateien: number; gesamtBytes: number }
  /** Was der Mensch hier gerade tun kann. */
  darf: { abbrechen: boolean; zuruecknehmen: boolean; sichern: boolean }
}

export class Wechselfahrer implements WechselWeg {
  private uhr: ReturnType<typeof setInterval> | null = null
  private zuletztVerbunden = new Set<string>()
  private laeuft = new Map<string, Promise<void>>()
  private treibt = new Set<string>()
  /** Fragen aus `coop … wechseln --warten`: welche Nummern daraus wurden. */
  private ausBefehl = new Map<string, { nrs: string[]; text: string }>()
  private gemeldet = 0
  /** Ist hier eine Oberfläche verbunden (ein Mensch kann im Fenster zustimmen)? Setzt `prozess.ts`. */
  fensterDa: () => boolean = () => false

  constructor(private deck: Deck, private ferne: Fernrechner, private takt = HEIMAT_TAKT) {
    deck.wechselUmfeld.anstossen = (k) => { const n = this.nameVon(k); if (n) void this.abgleichen(n) }
    deck.wechselWeg = this
  }

  private get werk() { return this.deck.wechsel }

  start(): void {
    this.ferne.on('rechner', () => {
      const jetzt = new Set(this.ferne.verbunden())
      for (const name of jetzt) if (!this.zuletztVerbunden.has(name)) void this.abgleichen(name)
      this.zuletztVerbunden = jetzt
    })
    this.ferne.on('ereignis', (name: string, ereignis: string) => { if (ereignis === 'heimat') void this.abgleichen(name) })
    this.uhr = setInterval(() => { for (const name of this.ferne.verbunden()) void this.abgleichen(name) }, this.takt)
    this.uhr.unref?.()
  }

  stop(): void {
    if (this.uhr) clearInterval(this.uhr)
    this.uhr = null
  }

  private nameVon(kennung: string): string | undefined {
    return this.ferne.lage().find((l) => l.kennung === kennung)?.name
  }

  private kennungVon(name: string): string | undefined {
    return this.ferne.lage().find((l) => l.name === name)?.kennung
  }

  /**
   * Kennt der Kern dort den Wechsel? Ein älterer Kern (R-75: `fehlt` in der Lage) kennt ihn nicht: mit ihm wird nichts
   * ausgelöst und nichts abgeglichen, und die Meldung sagt, dass er es noch nicht kann.
   */
  kann(name: string): boolean {
    const l = this.ferne.lage().find((x) => x.name === name)
    return !!l && !WECHSEL_FERN.some((m) => l.fehlt?.methoden.includes(m))
  }

  private zuAlt(name: string): Error {
    const l = this.ferne.lage().find((x) => x.name === name)
    return new Error(t('wechsel.dortZuAlt', { name, fassung: l?.fassung?.dort || '?' }))
  }

  private melden(): void {
    // Fortschritt höchstens zweimal je Sekunde an die Oberfläche.
    if (Date.now() - this.gemeldet < 500) return
    this.gemeldet = Date.now()
    this.deck.heimatGeaendert()
  }

  /** Abgleich mit einem Rechner, je Rechner einer zugleich; danach weiter, was dieser Rechner treibt. */
  abgleichen(name: string): Promise<void> {
    const laufend = this.laeuft.get(name)
    if (laufend) return laufend.then(() => this.einmal(name))
    const p = this.einmal(name).finally(() => this.laeuft.delete(name))
    this.laeuft.set(name, p)
    return p
  }

  private async einmal(name: string): Promise<void> {
    const k = this.kennungVon(name)
    if (!k || !this.ferne.verbunden().includes(name) || !this.kann(name)) return
    const r = rechner()
    try {
      const antworten = await this.ferne.ruf(name, 'wechselAbgleich', [{ kennung: r.kennung, name: r.name }, this.werk.meldungenFuer(k)], ABGLEICH_MS)
      await this.werk.abgleichVerarbeiten(k, antworten, name)
    } catch { return /* nicht erreichbar: beim nächsten Mal */ }
    this.fortsetzen(name)
  }

  /** Treibt, was dieser Rechner ausgelöst hat und weitergehen kann. Je Nummer höchstens einmal zugleich. */
  private fortsetzen(name: string): void {
    const k = this.kennungVon(name)
    const ich = rechner().kennung
    for (const w of this.werk.liste()) {
      if (w.gegenstelle !== k || w.ausloeser !== ich || this.treibt.has(w.nr)) continue
      const los = (w.stand === 'zugestimmt' && (w.dort === 'zugestimmt' || w.dort === 'kopiert'))
        || (w.rolle === 'ziel' && w.stand === 'kopiert') || (w.rolle === 'quelle' && w.stand === 'uebergeben')
      if (!los) continue
      this.treibt.add(w.nr)
      const { q, z } = this.seiten(name, w)
      void (w.stand === 'zugestimmt' ? fahren(this.werk, w.nr, q, z, () => this.melden()) : weiter(this.werk, w.nr, q, z, () => this.melden()))
        .catch(() => undefined)
        .finally(() => { this.treibt.delete(w.nr); this.deck.heimatGeaendert(); void this.einmalOhneFortsetzen(name) })
    }
  }

  /** Nach dem Treiben: den Stand dort holen, ohne gleich wieder zu treiben (sonst liefe ein Fehler im Kreis). */
  private async einmalOhneFortsetzen(name: string): Promise<void> {
    const k = this.kennungVon(name)
    if (!k || !this.ferne.verbunden().includes(name) || !this.kann(name)) return
    const r = rechner()
    try { await this.werk.abgleichVerarbeiten(k, await this.ferne.ruf(name, 'wechselAbgleich', [{ kennung: r.kennung, name: r.name }, this.werk.meldungenFuer(k)], ABGLEICH_MS), name) } catch { /* beim nächsten Mal */ }
  }

  /** Quelle und Ziel aus Sicht dieses Rechners: eine Seite hier, die andere über die Verbindung. */
  private seiten(name: string, w: Wechsel): { q: QuelleSeite; z: ZielSeite } {
    const ruf = (m: string, args: unknown[], ms: number) => this.ferne.ruf(name, m, args, ms)
    const fernQ: QuelleSeite = {
      manifest: (nr) => ruf('wechselManifest', [nr], LANG_MS),
      lesen: (nr, i, von, n) => ruf('wechselLesen', [nr, i, von, n], BLOCK_MS),
      uebergeben: (nr) => ruf('wechselUebergeben', [nr], LANG_MS),
      abbrechen: (nr) => ruf('wechselAbbrechen', [nr], ABGLEICH_MS),
    }
    const fernZ: ZielSeite = {
      beginnen: (nr, m) => ruf('wechselBeginnen', [nr, m], LANG_MS),
      schreiben: (nr, i, von, d) => ruf('wechselSchreiben', [nr, i, von, d], BLOCK_MS),
      pruefen: (nr) => ruf('wechselPruefen', [nr], LANG_MS),
      annehmen: (nr) => ruf('wechselAnnehmen', [nr], LANG_MS),
      abbrechen: (nr) => ruf('wechselAbbrechen', [nr], ABGLEICH_MS),
    }
    return w.rolle === 'quelle' ? { q: lokaleQuelle(this.werk), z: fernZ } : { q: fernQ, z: lokalesZiel(this.werk) }
  }

  // --- Auslösen ---------------------------------------------------------------------------

  /** Die Projekte dort, mit Kennung. Scheitert der Aufruf, gilt eine feste Meldung von hier (V10). */
  private async liste(name: string): Promise<FernProjekt[]> {
    let p: unknown
    try { p = await this.ferne.ruf(name, 'projekte', [], ABGLEICH_MS) } catch { throw new Error(t('heimat.nichtErreichbar', { name })) }
    return Array.isArray(p) ? (p as FernProjekt[]).filter((x) => x && typeof x === 'object' && typeof x.kennung === 'string') : []
  }

  /**
   * Der Mensch hier löst den Wechsel aus, für ein oder mehrere Projekte: `nach` ist `hier` (von `von` hierher holen) oder
   * der Name des Rechners, der Heimat werden soll. `ziel` nur bei einem Projekt, das hierher kommt.
   */
  async starten(o: { projekte: string[]; nach: string; von?: string; ziel?: string }): Promise<string> {
    const ich = rechner()
    const verbunden = this.ferne.verbunden()
    const zeilen: string[] = []
    if (!o.projekte.length) throw new Error(t('wechsel.keinProjekt'))
    if (o.nach === 'hier') {
      // Woher: genannt, sonst der einzige verbundene Rechner, auf dem das Projekt beheimatet ist.
      const kandidaten = o.von ? [o.von] : verbunden
      if (o.von && !NAME_MUSTER.test(o.von)) throw new Error(t('wechsel.aufruf'))
      const listen = new Map<string, FernProjekt[]>()
      for (const n of kandidaten) { if (verbunden.includes(n)) { try { listen.set(n, await this.liste(n)) } catch { /* fehlt dieses Mal */ } } }
      if (o.von && !listen.has(o.von)) throw new Error(t('heimat.nichtErreichbar', { name: o.von }))
      for (const roh of o.projekte) {
        try {
          const treffer = [...listen].flatMap(([n, l]) => l.filter((x) => x.kennung === roh || wr.anzeige(x.name) === roh || x.id === roh).map((x) => ({ n, x })))
          const dort = treffer.filter((y) => y.x.heimat?.lage === 'hier')
          if (!treffer.length) throw new Error(t('wechsel.dortNicht', { projekt: wr.anzeige(roh, 80) }))
          if (dort.length !== 1) throw new Error(t(dort.length ? 'wechsel.mehrdeutig' : 'wechsel.dortNichtHeimat', { projekt: wr.anzeige(roh, 80), liste: [...new Set(treffer.map((y) => y.n))].join(', ') }))
          const { n, x } = dort[0]
          if (!this.kann(n)) throw this.zuAlt(n)
          const name = wr.anzeige(x.name) || x.kennung!
          const w = this.werk.ausloesen({ projekt: x.kennung!, name, quelle: this.kennungVon(n)!, ziel: ich.kennung, gegenName: n, zielPfad: o.projekte.length === 1 ? o.ziel : undefined })
          zeilen.push(t('wechsel.ausgeloest.hier', { projekt: name, quelle: n, pfad: w.zielPfad ?? '' }))
        } catch (e) { zeilen.push((e as Error).message) }
      }
      for (const n of listen.keys()) void this.abgleichen(n)
    } else {
      if (!NAME_MUSTER.test(o.nach)) throw new Error(t('wechsel.aufruf'))
      const k = this.kennungVon(o.nach)
      if (!k) throw new Error(t('fern.unbekannt', { name: o.nach, liste: this.ferne.lage().map((x) => x.name).join(', ') || '—' }))
      if (!verbunden.includes(o.nach)) throw new Error(t('heimat.nichtErreichbar', { name: o.nach }))
      if (!this.kann(o.nach)) throw this.zuAlt(o.nach)
      for (const roh of o.projekte) {
        try {
          let p = this.deck.projekte.liste().find((x) => x.kennung === roh || x.id === roh || x.name === roh)
          if (!p) throw new Error(t('wechsel.liegtNichtHier', { projekt: wr.anzeige(roh, 80) }))
          // Ohne Kennung erkennt der andere Rechner das Projekt nicht; sie vergibt die Heimat, also dieser Rechner.
          if (!p.kennung && !this.deck.heimatSperre(p)) p = this.deck.projekte.kennungVergeben(p)
          if (!p.kennung) throw new Error(t('heimat.ohneKennungDort', { projekt: p.name }))
          this.werk.ausloesen({ projekt: p.kennung, name: p.name, quelle: ich.kennung, ziel: k, gegenName: o.nach })
          zeilen.push(t('wechsel.ausgeloest.dort', { projekt: p.name, ziel: o.nach }))
        } catch (e) { zeilen.push((e as Error).message) }
      }
      void this.abgleichen(o.nach)
    }
    zeilen.push(t('wechsel.verlaufNicht'))
    return zeilen.join('\n')
  }

  // --- Eingang und Befehl -----------------------------------------------------------------

  async antworten(fid: string, ja: boolean, ziel?: string): Promise<string> {
    const f = this.werk.fragen.get(fid)
    if (!f) return t('wechsel.frageWeg')
    if (!ja) { this.werk.ablehnen(fid); return t('wechsel.abgelehntHier', { projekt: f.meldung?.name ?? f.befehl?.namen.join(', ') ?? '' }) }
    if (f.art === 'befehl' && f.befehl) {
      this.werk.fragen.delete(fid)
      const vorher = new Set(this.werk.liste().map((w) => w.nr))
      // Was nicht geht (etwa: der andere Rechner kann es noch nicht), steht als Antwort da und für `coop … --warten`.
      let text: string
      try { text = await this.starten({ projekte: f.befehl.kennungen, nach: f.befehl.nach, von: f.befehl.von, ziel: f.befehl.ziel }) } catch (e) { text = (e as Error).message }
      this.ausBefehl.set(fid, { nrs: this.werk.liste().filter((w) => !vorher.has(w.nr)).map((w) => w.nr), text })
      this.deck.heimatGeaendert()
      return text
    }
    const w = this.werk.zustimmen(fid, ziel)
    return w.rolle === 'ziel' ? t('wechsel.zugestimmt.ziel', { projekt: w.name, pfad: w.zielPfad ?? '' }) : t('wechsel.zugestimmt.quelle', { projekt: w.name })
  }

  async befehl(o: Parameters<WechselWeg['befehl']>[0]): Promise<{ code: number; aus: string; wechselFrage?: string }> {
    const [was, nach, ...namen] = o.rest
    if (was === 'stand') {
      const fid = o.flag('frage')
      const b = fid ? this.ausBefehl.get(fid) : undefined
      const nrs = b?.nrs ?? (fid ? [] : undefined)
      const liste = this.sicht().filter((w) => (nrs ? nrs.includes(w.nr) : wr.aktiv(w)))
      if (o.flag('json') !== undefined) return { code: 0, aus: JSON.stringify({ offen: !!fid && this.werk.fragen.has(fid), ...(b && !b.nrs.length ? { text: b.text } : {}), wechsel: liste.map((w) => ({ nr: w.nr, zeile: this.zeile(w), ende: !wr.aktiv(w) || w.stand === 'zurueckgenommen' || w.stand === 'verwaist', fertig: w.stand === 'fertig' })) }) }
      return { code: 0, aus: liste.length ? liste.map((w) => this.zeile(w)).join('\n') : t('wechsel.keiner') }
    }
    if (!nach || (nach !== 'hier' && !NAME_MUSTER.test(nach))) return { code: 2, aus: t('wechsel.aufruf') }
    const projekte = namen.length ? namen : o.kontext?.kennung ? [o.kontext.kennung] : []
    if (!projekte.length) return { code: 2, aus: t('wechsel.keinProjekt') }
    if (projekte.some((x) => x.length > 200 || /[\u0000-\u001f]/.test(x))) return { code: 2, aus: t('wechsel.aufruf') }
    const ziel = o.flag('ziel')
    if (ziel !== undefined && projekte.length !== 1) return { code: 2, aus: t('wechsel.zielEines') }
    const von = o.flag('von')
    // Heikel: der Wechsel kopiert ein Projekt auf einen anderen Rechner und sperrt es hier. Er gilt erst mit dem Klick im Fenster.
    const namenHier = projekte.map((x) => this.deck.projekte.liste().find((p) => p.kennung === x || p.id === x || p.name === x)?.name ?? wr.anzeige(x, 80))
    const f = this.werk.befehlFrage({ nach, ...(von ? { von } : {}), kennungen: projekte, ...(ziel ? { ziel } : {}), ...(o.sitzung ? { sitzung: o.sitzung } : {}), wer: o.von, namen: namenHier })
    this.deck.emit('eingang')
    void this.deck.mitteilen(t('nachricht.frage'), t('wechsel.frage.titel', { projekt: namenHier.join(', ') }))
    return { code: 0, aus: `${t('wechsel.wartetAufKlick', { id: f.id })}\n${t('wechsel.verlaufNicht')}`, ...(o.flag('warten') !== undefined ? { wechselFrage: f.id } : {}) }
  }

  private groesse(b: number): string {
    return b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`
  }

  /** Eine Zeile je Wechsel für `coop`: Projekt, Richtung, Stand, Fortschritt, Grund. Nur Werte von hier oder geprüfte Namen. */
  zeile(w: WechselSicht): string {
    const f = w.fortschritt
    const fort = f && w.stand === 'zugestimmt' && f.gesamtBytes ? ` ${this.groesse(f.bytes)} / ${this.groesse(f.gesamtBytes)} (${f.dateien}/${f.gesamtDateien})` : ''
    return `${w.name}\t${w.quelleName} → ${w.zielName}\t${t(`wechsel.stand.${w.stand}` as 'wechsel.stand.fertig')}${fort}${w.fehler ? `\t${w.fehler}` : ''}${w.zielPfad && w.stand === 'fertig' ? `\t${w.zielPfad}` : ''}`
  }

  sicht(): WechselSicht[] {
    const ich = rechner()
    const name = (k: string) => (k === ich.kennung ? ich.name : this.nameVon(k) ?? this.werk.rechnerName(k) ?? k.slice(0, 8))
    const verbunden = new Set(this.ferne.verbunden().map((n) => this.kennungVon(n)))
    return this.werk.liste().reverse().map((w) => ({
      ...w, quelleName: name(w.quelle), zielName: name(w.ziel),
      wartetDort: w.ausloeser === ich.kennung && w.stand === 'zugestimmt' && w.dort === undefined,
      ...(this.werk.fortschritt.get(w.nr) ? { fortschritt: { ...this.werk.fortschritt.get(w.nr)! } } : {}),
      darf: {
        abbrechen: w.rolle === 'quelle' ? w.stand === 'zugestimmt' : w.stand === 'zugestimmt' || w.stand === 'kopiert',
        zuruecknehmen: w.rolle === 'quelle' && (w.stand === 'uebergeben' || w.stand === 'fertig') && !verbunden.has(w.gegenstelle),
        sichern: w.rolle === 'ziel' && w.stand === 'verwaist' && !w.erledigt,
      },
    }))
  }

  /** Ist dort eine Oberfläche offen, an der ein Mensch zustimmen kann? `undefined`: weiß der Rechner dort nicht zu sagen. */
  private async fensterDort(name: string): Promise<boolean | undefined> {
    try { const w = await this.ferne.ruf(name, 'fensterOffen', [], FENSTER_MS); return typeof w === 'boolean' ? w : undefined } catch { return undefined }
  }

  /** Titel der laufenden Sessions des Projekts dort (Angabe von dort: gekürzt, nur zur Anzeige). */
  private async sitzungenDort(name: string, pid: string | undefined): Promise<string[]> {
    if (!pid) return []
    try {
      const l = await this.ferne.ruf(name, 'sitzungenListe', [pid], ABGLEICH_MS)
      return (Array.isArray(l) ? l : []).slice(0, 200).map(sitzungTitel).filter((x): x is string => x !== null).slice(0, 20)
    } catch { return [] }
  }

  /**
   * Was die Dialoge „Heimat“ und „Projekt hierher holen / dorthin geben“ zum Wechsel zeigen: Lage hier und auf jedem
   * Rechner, ob er den Wechsel kann, ob dort ein Fenster offen ist, welche Sessions hier und dort laufen und was nicht
   * mitkopiert wird.
   */
  async optionen(o: { pid?: string; kennung?: string }): Promise<{
    kennung?: string; name: string
    hier: { name: string; liegt: boolean; pfad?: string; heimatHier: boolean; laufend: boolean; sitzungen: string[]; fenster: boolean }
    rechner: { name: string; verbunden: boolean; liegt: boolean; heimatDort: boolean; kann: boolean; fassung?: string; fenster?: boolean; sitzungen: string[] }[]
    zielVorgabe?: string; wechsel: WechselSicht[]; fragen: { id: string; nr: string; text: string; zielVorgabe?: string; rolle: wr.Rolle }[]
    weitere: { kennung: string; name: string }[]
    heimatOrdner?: string
    /** Was nicht mitkopiert wird: die Liste des Projekts hier, sonst die Vorgabe. */
    ausschluss: string[]; ausschlussVorgabe: boolean
  }> {
    const p = o.pid ? this.deck.projekte.get(o.pid) ?? undefined : o.kennung ? this.deck.projektMitKennung(o.kennung) : undefined
    const kennung = p?.kennung ?? o.kennung
    const verbunden = new Set(this.ferne.verbunden())
    let nameDort: string | undefined
    const rechnerListe = await Promise.all(this.ferne.lage().map(async (l) => {
      let x: FernProjekt | undefined
      const da = verbunden.has(l.name)
      if (da && kennung) { try { x = (await this.liste(l.name)).find((y) => y.kennung === kennung) } catch { /* fehlt dieses Mal */ } }
      if (x?.name) nameDort ??= wr.anzeige(x.name)
      const kann = da && this.kann(l.name)
      const [fenster, sitzungen] = await Promise.all([kann ? this.fensterDort(l.name) : undefined, x ? this.sitzungenDort(l.name, x.id) : []])
      return {
        name: l.name, verbunden: da, liegt: !!x, heimatDort: x?.heimat?.lage === 'hier', kann,
        ...(l.fassung?.dort ? { fassung: l.fassung.dort } : {}), ...(fenster !== undefined ? { fenster } : {}), sitzungen,
      }
    }))
    const name = p?.name ?? nameDort ?? kennung ?? ''
    const sicht = p ? this.deck.heimatSicht(p) : undefined
    const heimatHier = !!p && sicht?.lage === 'hier' && !this.deck.heimatSperre(p)
    // Weitere Projekte, die in denselben Zug passen: hier beheimatet, mit Kennung, nicht im Wechsel.
    const weitere = heimatHier ? this.deck.projekte.liste().filter((x) => x.kennung && x.kennung !== kennung && !this.deck.heimatSperre(x) && this.deck.heimatSicht(x).lage === 'hier').map((x) => ({ kennung: x.kennung!, name: x.name })) : []
    const sitzungen = p ? this.deck.sitzungen.liste(p.id).map(sitzungTitel).filter((x): x is string => x !== null).slice(0, 20) : []
    const datei = p ? await wd.ausschlussDatei(p.pfad) : null
    return {
      kennung, name,
      hier: { name: rechner().name, liegt: !!p, ...(p ? { pfad: p.pfad } : {}), heimatHier, laufend: !!kennung && this.deck.laufendMitKennung(kennung), sitzungen, fenster: this.fensterDa() },
      rechner: rechnerListe,
      ...(kennung && !heimatHier ? { zielVorgabe: this.werk.zielVorgabe(kennung, name) } : {}),
      wechsel: this.sicht().filter((w) => w.projekt === kennung).slice(0, 5),
      fragen: [...this.werk.fragen.values()].filter((f) => f.meldung?.projekt === kennung).map((f) => ({ id: f.id, nr: f.meldung!.nr, rolle: (f.meldung!.quelle === rechner().kennung ? 'quelle' : 'ziel') as wr.Rolle, text: f.meldung!.name, ...(f.meldung!.ziel === rechner().kennung ? { zielVorgabe: this.werk.zielVorgabe(f.meldung!.projekt, f.meldung!.name) } : {}) })),
      weitere,
      ...(this.deck.einstellungen.get().heimatOrdner ? { heimatOrdner: this.deck.einstellungen.get().heimatOrdner } : {}),
      ausschluss: wr.ausschlussMuster(datei).map((m) => wr.anzeige(m, 80)).slice(0, 30), ausschlussVorgabe: datei === null,
    }
  }

  /** Für die Oberfläche hier, nie für andere Rechner. */
  methoden(): Methoden {
    const s = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
    return {
      wechselOptionen: (o: unknown) => { const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>; return this.optionen({ pid: s(x.pid), kennung: s(x.kennung) }) },
      wechselLage: () => this.sicht(),
      wechselStarten: (o: unknown) => {
        const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
        const projekte = Array.isArray(x.projekte) ? x.projekte.filter((y): y is string => typeof y === 'string').slice(0, 50) : []
        return this.starten({ projekte, nach: String(x.nach ?? ''), von: s(x.von), ziel: s(x.ziel) })
      },
      wechselZustimmen: (fid: unknown, ziel: unknown) => this.antworten(String(fid ?? ''), true, s(ziel)),
      wechselAblehnen: (fid: unknown) => this.antworten(String(fid ?? ''), false),
      wechselAbbrechen: async (nr: unknown) => { const w = await this.werk.abbrechen(String(nr ?? '')); return t('wechsel.abgebrochenText', { projekt: w.name }) },
      wechselZuruecknehmen: (nr: unknown, bestaetigt: unknown) => {
        const w0 = this.werk.eintrag(String(nr ?? ''))
        const w = this.werk.zuruecknehmen(String(nr ?? ''), { bestaetigt: bestaetigt === true, verbunden: !!w0 && this.ferne.verbunden().some((n) => this.kennungVon(n) === w0.gegenstelle) })
        return t('wechsel.zurueckgenommenText', { projekt: w.name, ziel: this.nameVon(w.ziel) ?? w.gegenName ?? '' })
      },
      wechselVerwaistSichern: async (nr: unknown) => { const w = await this.werk.verwaistSichern(String(nr ?? '')); return t('wechsel.gesichertText', { projekt: w.name, pfad: w.verwaistPfad ?? '' }) },
    }
  }

  /**
   * Was ein anderer Rechner hier ruft (Freigabe in `freigabe.ts`). Jede Methode wirkt nur auf einen Wechsel, dem der
   * Mensch hier zugestimmt hat, und nur in dem Stand, in den sie gehört: ohne Zustimmung hier liest dort niemand ein
   * Projekt und schreibt niemand einen Ordner.
   */
  fernMethoden(): Methoden {
    const ich = () => rechner().kennung
    return {
      wechselAbgleich: (absender: unknown, meldungen: unknown) => {
        const a = (absender && typeof absender === 'object' ? absender : {}) as { kennung?: unknown; name?: unknown }
        const k = String(a.kennung ?? '')
        if (!/^[a-f0-9]{16,64}$/.test(k) || k === ich()) throw new Error(t('heimat.absender'))
        return this.werk.abgleichAnnehmen({ kennung: k, name: typeof a.name === 'string' ? a.name : undefined }, Array.isArray(meldungen) ? meldungen : [])
      },
      wechselManifest: (nr: unknown) => this.werk.manifestGeben(nr),
      wechselLesen: (nr: unknown, i: unknown, von: unknown, n: unknown) => this.werk.lesen(nr, i, von, n),
      wechselUebergeben: (nr: unknown) => this.werk.uebergeben(nr),
      wechselBeginnen: (nr: unknown, m: unknown) => this.werk.beginnen(nr, m),
      wechselSchreiben: (nr: unknown, i: unknown, von: unknown, d: unknown) => this.werk.schreiben(nr, i, von, d),
      wechselPruefen: (nr: unknown) => this.werk.pruefenZiel(nr),
      wechselAnnehmen: (nr: unknown) => this.werk.annehmen(nr),
      wechselAbbrechen: (nr: unknown) => this.werk.abbrechenVonDort(nr),
      // Ob hier ein Mensch im Fenster zustimmen kann: nur ja oder nein, nichts über das, was das Fenster zeigt.
      fensterOffen: () => this.fensterDa(),
    }
  }
}
