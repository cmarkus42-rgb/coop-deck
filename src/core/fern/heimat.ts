/**
 * Heimat eines Projekts über die Fernverbindung (R-63, Seite A): Festlegen und Abgleichen mit der Gegenstelle.
 *
 * Aufrufe gehen wie alles in R-62 in eine Richtung: Dieser Kern ruft beim Kern dort `heimatAbgleich` und liest die
 * Antworten. Er schickt jedes Mal alle Zuordnungen, die er mit diesem Rechner kennt, geltende und erwartete; der Kern
 * dort vergleicht mit seinen (`heimat-regeln.ts`). Abgeglichen wird beim Verbinden, nach jeder Festlegung und danach in
 * ruhigem Takt, solange die Verbindung steht. Haben beide Rechner einander eingetragen, gleichen beide ab; das Ergebnis
 * ist dasselbe.
 *
 * Festlegen braucht die Gegenstelle jetzt: Ist sie nicht verbunden, ändert sich nichts (sonst gäbe es zwei Heimaten).
 * Wirksam wird eine Festlegung erst, wenn der Mensch auch dort zugestimmt hat. Bis dahin gilt, was vorher galt.
 */
import type { Deck, HeimatWeg } from '../deck'
import type { Fernrechner } from '.'
import type { Methoden } from '../kanal'
import type { Projekt } from '../projekte'
import { meldungenFuer, type Antwort, type HeimatSicht } from '../heimat-regeln'
import { rechner } from '../rechner'
import { NAME_MUSTER } from './eingabe'
import { t } from '../../texte'

/** So lange wartet ein Abgleich auf die Gegenstelle. */
const ABGLEICH_MS = 8000
/** Takt, in dem verbundene Gegenstellen abgeglichen werden. */
export const HEIMAT_TAKT = 20000

type FernProjekt = Pick<Projekt, 'id' | 'name' | 'kennung'> & { heimat?: HeimatSicht }

export class Heimatabgleich implements HeimatWeg {
  private uhr: ReturnType<typeof setInterval> | null = null
  private zuletztVerbunden = new Set<string>()
  private laeuft = new Map<string, Promise<void>>()

  constructor(private deck: Deck, private ferne: Fernrechner, private takt = HEIMAT_TAKT) {}

  start(): void {
    // Kommt ein Rechner (wieder) zustande, gleich abgleichen: ein zurückgespielter Zustand zeigt sich so sofort.
    this.ferne.on('rechner', () => {
      const jetzt = new Set(this.ferne.verbunden())
      for (const name of jetzt) if (!this.zuletztVerbunden.has(name)) void this.mit(name)
      this.zuletztVerbunden = jetzt
    })
    // Hat sich dort etwas geändert (etwa der Mensch dort hat bestätigt), gleich nachfragen statt auf den Takt zu warten.
    // Der Kern dort meldet nur Änderungen; ein Abgleich ohne Änderung meldet nichts, so endet das Hin und Her.
    this.ferne.on('ereignis', (name: string, ereignis: string) => { if (ereignis === 'heimat') void this.mit(name) })
    this.uhr = setInterval(() => { for (const name of this.ferne.verbunden()) void this.mit(name) }, this.takt)
    this.uhr.unref?.()
  }

  stop(): void {
    if (this.uhr) clearInterval(this.uhr)
    this.uhr = null
  }

  name(kennung: string): string | undefined {
    return this.ferne.lage().find((l) => l.kennung === kennung)?.name
  }

  abgleichen(gegenstelle?: string): void {
    for (const name of this.ferne.verbunden()) {
      if (gegenstelle && this.ferne.lage().find((l) => l.name === name)?.kennung !== gegenstelle) continue
      void this.mit(name)
    }
  }

  /** Ein Abgleich mit einem Rechner; je Rechner höchstens einer zugleich. Scheitert still: der nächste kommt im Takt. */
  mit(name: string): Promise<void> {
    const laufend = this.laeuft.get(name)
    if (laufend) return laufend.then(() => this.einmal(name))
    const p = this.einmal(name).finally(() => this.laeuft.delete(name))
    this.laeuft.set(name, p)
    return p
  }

  private async einmal(name: string): Promise<void> {
    const l = this.ferne.lage().find((x) => x.name === name)
    if (!l?.kennung || !this.ferne.verbunden().includes(name)) return
    const r = rechner()
    try {
      // Projekte im Wechsel mit diesem Rechner (R-72) gehen nur als solche hinaus; ihre Einträge führt der Wechsel.
      const meldungen = meldungenFuer(this.deck.heimat.eintraege(), l.kennung, this.deck.wechsel.imWechsel(l.kennung))
      const antworten = await this.ferne.ruf(name, 'heimatAbgleich', [{ kennung: r.kennung, name: r.name }, meldungen], ABGLEICH_MS)
      this.deck.heimatVerarbeiten(l.kennung, Array.isArray(antworten) ? (antworten as Antwort[]) : [], new Set(meldungen.map((m) => m.projekt)))
    } catch { /* nicht erreichbar oder älteres Deck dort: nichts ändert sich */ }
  }

  /** Die Projekte dort. Scheitert der Aufruf, gilt eine feste Meldung von hier: Text von dort reicht nicht weiter (V10). */
  private async liste(name: string): Promise<FernProjekt[]> {
    let p: unknown
    try { p = await this.ferne.ruf(name, 'projekte', [], ABGLEICH_MS) } catch { throw new Error(t('heimat.nichtErreichbar', { name })) }
    return Array.isArray(p) ? (p as FernProjekt[]).filter((x) => x && typeof x === 'object') : []
  }

  /**
   * Der Mensch hier legt die Heimat fest: `ziel` ist `hier` oder der Name eines anderen Rechners, `mit` die Gegenstelle,
   * wenn `hier` gemeint ist und mehrere in Frage kommen. Gerufen nur aus dem Fenster oder nach dem Klick auf eine Frage.
   */
  async festlegen(o: { pid?: string; kennung?: string; ziel: string; mit?: string }): Promise<string> {
    const ich = rechner().kennung
    if (o.ziel !== 'hier' && !NAME_MUSTER.test(String(o.ziel))) throw new Error(t('heimat.aufruf'))
    let p = o.pid ? this.deck.projekte.get(o.pid) ?? undefined : o.kennung ? this.deck.projektMitKennung(o.kennung) : undefined
    let kennung = p?.kennung ?? o.kennung
    const verbunden = this.ferne.verbunden()
    let g = o.ziel !== 'hier' ? o.ziel : o.mit
    if (o.ziel !== 'hier' && o.mit && o.mit !== o.ziel) throw new Error(t('heimat.mitWiderspruch'))
    if (!g && kennung) {
      // Gilt schon etwas mit einem Rechner, ist er die Gegenstelle (etwa beim Wechsel zurück).
      const x = this.deck.heimat.eintrag(kennung)
      const bisher = x?.wirksam?.gegenstelle ?? x?.erwartet?.gegenstelle ?? x?.widerspruch?.gegenstelle
      if (bisher) g = this.name(bisher)
    }
    if (!g) {
      // Wer kommt in Frage: verbundene Rechner, auf denen dasselbe Projekt liegt.
      const kandidaten: string[] = []
      if (kennung) for (const n of verbunden) { try { if ((await this.liste(n)).some((x) => x.kennung === kennung)) kandidaten.push(n) } catch { /* fehlt dieses Mal */ } }
      if (kandidaten.length !== 1) throw new Error(t('heimat.mitFehlt', { liste: (kandidaten.length ? kandidaten : verbunden).join(', ') || '—' }))
      g = kandidaten[0]
    }
    const l = this.ferne.lage().find((x) => x.name === g)
    if (!l) throw new Error(t('fern.unbekannt', { name: g, liste: this.ferne.lage().map((x) => x.name).join(', ') || '—' }))
    if (!verbunden.includes(g) || !l.kennung) throw new Error(t('heimat.nichtErreichbar', { name: g }))
    const dort = kennung ? (await this.liste(g)).find((x) => x.kennung === kennung) : undefined
    // Der Name von dort steht höchstens im Fenster, nie in einer Session; ohne Steuerzeichen und kurz.
    const dortName = typeof dort?.name === 'string' ? dort.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 60) : undefined
    if (o.ziel === 'hier') {
      if (!p) throw new Error(t('heimat.liegtNichtHier', { projekt: dortName ?? kennung ?? '' }))
      // Ohne Kennung erkennt der andere Rechner das Projekt nicht. Sie vergibt der künftige Heimatrechner, also dieser.
      if (!p.kennung) { p = this.deck.projekte.kennungVergeben(p); kennung = p.kennung }
      if (!kennung) throw new Error(t('heimat.ohneKennungDort', { projekt: p.name }))
    } else {
      if (!kennung) throw new Error(t('heimat.ohneKennungDort', { projekt: p?.name ?? '' }))
      if (!dort) throw new Error(t('heimat.liegtDortNicht', { projekt: p?.name ?? kennung, name: g }))
      if (this.deck.laufendMitKennung(kennung)) throw new Error(t('heimat.sitzungenLaufen', { projekt: p?.name ?? dortName ?? kennung }))
    }
    const heimat = o.ziel === 'hier' ? ich : l.kennung
    const projektName = p?.name ?? dortName ?? kennung
    const heimatName = o.ziel === 'hier' ? rechner().name : g
    const vorher = this.deck.heimat.eintrag(kennung)
    if (vorher?.wirksam && vorher.wirksam.heimat === heimat && vorher.wirksam.gegenstelle === l.kennung && !vorher.widerspruch) {
      this.deck.heimat.zurueckziehen(kennung)
      return t('heimat.schonSo', { projekt: projektName, name: heimatName })
    }
    this.deck.heimat.erwarten(kennung, { heimat, gegenstelle: l.kennung, von: ich }, projektName)
    this.deck.heimatGeaendert()
    await this.mit(g)
    const nach = this.deck.heimat.eintrag(kennung)
    if (nach?.wirksam?.heimat === heimat && nach.wirksam.gegenstelle === l.kennung && !nach.erwartet && !nach.widerspruch) return t('heimat.festgelegt', { projekt: projektName, name: heimatName })
    return t('heimat.wartetDort', { projekt: projektName, name: heimatName, dort: g })
  }

  /** Was der Dialog „Projekt“ zur Heimat zeigt: Lage hier und auf jedem verbundenen Rechner, der das Projekt kennt. */
  async optionen(o: { pid?: string; kennung?: string }): Promise<{ kennung?: string; hier: { name: string; liegt: boolean; projekt?: { name: string; pfad: string }; sicht?: HeimatSicht }; rechner: { name: string; verbunden: boolean; liegt: boolean; projektName?: string; sicht?: HeimatSicht }[] }> {
    const p = o.pid ? this.deck.projekte.get(o.pid) ?? undefined : o.kennung ? this.deck.projektMitKennung(o.kennung) : undefined
    const kennung = p?.kennung ?? o.kennung
    const verbunden = new Set(this.ferne.verbunden())
    const rechnerListe = await Promise.all(this.ferne.lage().map(async (l) => {
      let x: FernProjekt | undefined
      if (verbunden.has(l.name) && kennung) { try { x = (await this.liste(l.name)).find((y) => y.kennung === kennung) } catch { /* fehlt dieses Mal */ } }
      // Der Name dort ist eine Angabe des anderen Rechners: kurz, ohne Steuerzeichen, im Dialog als solche gekennzeichnet.
      const projektName = typeof x?.name === 'string' ? x.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120) : undefined
      return { name: l.name, verbunden: verbunden.has(l.name), liegt: !!x, ...(projektName ? { projektName } : {}), ...(x?.heimat ? { sicht: x.heimat } : {}) }
    }))
    // Geändert wird das Projekt hier mit dieser Kennung: Name und Pfad kommen von hier, nicht vom anderen Rechner.
    return { kennung, hier: { name: rechner().name, liegt: !!p, ...(p ? { projekt: { name: p.name, pfad: p.pfad } } : {}), ...(p || kennung ? { sicht: this.deck.heimatSicht({ kennung }) } : {}) }, rechner: rechnerListe }
  }

  /** Für die Oberfläche hier, nie für andere Rechner. */
  methoden(): Methoden {
    return {
      heimatFestlegen: (o: unknown) => {
        const x = o && typeof o === 'object' ? (o as Record<string, unknown>) : {}
        const s = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
        return this.festlegen({ pid: s(x.pid), kennung: s(x.kennung), ziel: String(x.ziel ?? ''), mit: s(x.mit) })
      },
      heimatOptionen: (o: unknown) => {
        const x = o && typeof o === 'object' ? (o as Record<string, unknown>) : {}
        return this.optionen({ pid: typeof x.pid === 'string' ? x.pid : undefined, kennung: typeof x.kennung === 'string' ? x.kennung : undefined })
      },
      heimatZurueckziehen: (kennung: unknown) => {
        const k = String(kennung ?? '')
        const e = this.deck.heimat.eintrag(k)
        const ok = this.deck.heimat.zurueckziehen(k)
        if (ok) { this.deck.heimatGeaendert(); if (e?.erwartet) this.abgleichen(e.erwartet.gegenstelle) }
        return ok
      },
    }
  }
}
