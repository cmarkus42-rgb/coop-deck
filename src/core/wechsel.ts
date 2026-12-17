/**
 * Heimat wechseln (R-72): Zustand und Ablauf an einem Rechner. Die Regeln stehen in `wechsel-regeln.ts`, die Arbeit an
 * den Dateien in `wechsel-dateien.ts`, der Weg zum anderen Rechner in `fern/wechsel.ts`.
 *
 * Ein Wechsel trägt ein Projekt von seiner Heimat (Quelle) auf einen anderen Rechner (Ziel). Ausgelöst wird er am
 * Fenster eines der beiden Rechner, und er beginnt erst, wenn auch am anderen ein Mensch im Fenster zugestimmt hat (V14).
 * Der Rechner, an dem er ausgelöst wurde, treibt ihn (`fahren`); er braucht dafür die Verbindung zum anderen.
 *
 * Reihenfolge und was bei Abbruch gilt (bei jedem Schritt: Verbindung reißt, ein Kern endet, Platte voll):
 * 1. Zustimmung an beiden. Die Quelle sperrt das Projekt (keine Session, kein Schreiben des Decks). Abbruch: Sperre weg,
 *    sonst nichts geschehen.
 * 2. Kopie in einen Nebenordner am Ziel (`.<name>.coop-wechsel-<nr>` neben dem Zielordner), Block für Block.
 *    Abbruch: Nebenordner verworfen, Quelle entsperrt. Die Heimat bleibt, wo sie war, ihr Stand unverändert.
 * 3. Prüfung am Ziel: jede Datei, Größe und SHA-256 gegen das Verzeichnis der Quelle, nichts Zusätzliches. Danach Stand
 *    `kopiert`. Abbruch wie 2.
 * 4. Abgabe an der Quelle (`uebergeben`): erst wenn sich dort seit dem Verzeichnis nichts geändert hat und keine Session
 *    läuft. Die Quelle trägt die neue Heimat ein und ist ab jetzt gesperrt. Reißt es hier, gilt für eine Weile keine
 *    Heimat: das Ziel nimmt an, sobald es von der Abgabe erfährt, oder sagt ausdrücklich ab (dann fällt die Heimat an
 *    die Quelle zurück). Kommt der andere Rechner nicht wieder, kann der Mensch an der Quelle zurücknehmen.
 * 5. Annahme am Ziel: ein vorhandener alter Stand wird Sicherung daneben (`<name>.coop-sicherung-<zeit>`), der Nebenordner
 *    tritt an seine Stelle, die Heimat wird eingetragen. Jeder dieser Schritte lässt sich nach einem Abbruch fortsetzen.
 * 6. Abgleich: die Quelle erfährt die Annahme. Fertig.
 *
 * Nie zwei Heimaten: die Quelle gibt ab, bevor das Ziel annimmt (4 vor 5).
 *
 * Rücknahme (Entscheidung 1): Bleibt das Ziel weg, nimmt der Mensch an der Quelle den Wechsel mit ausdrücklicher
 * Bestätigung zurück, ohne Verbindung. Dann gilt dort wieder der Stand von vor dem Wechsel. Beim nächsten Kontakt
 * erfährt das Ziel davon: Seine Kopie ist dann verwaist, gesperrt und wird dem Menschen dort gezeigt. Er sichert sie als
 * Ordner; zurückgespielt wird nie etwas.
 */
import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'
import { HOME, readJson, writeFileAtomic } from './basis'
import { lageAus, type Eintrag } from './heimat-regeln'
import * as wr from './wechsel-regeln'
import * as wd from './wechsel-dateien'
import { t } from '../texte'

export interface Wechsel {
  nr: string
  projekt: string
  name: string
  quelle: string
  ziel: string
  ausloeser: string
  rolle: wr.Rolle
  gegenstelle: string
  /** Name des anderen Rechners, wie er sich nennt: nur zur Anzeige. */
  gegenName?: string
  stand: wr.WStand
  /** Zuletzt gemeldeter Stand des anderen Rechners. */
  dort?: wr.WStand
  seit: string
  geaendert: string
  /** Quelle: Pfad des Projekts hier, und der Heimat-Eintrag vor der Abgabe (für den Rückfall). */
  pfad?: string
  vorher?: Eintrag | null
  /** Ziel: Zielordner, Nebenordner, Sicherungen. */
  zielPfad?: string
  neben?: string
  sicherung?: string
  alt?: { pfad: string; sicherung: string }
  /** Ziel: hat die Quelle um die Abgabe gebeten; ab jetzt treibt es den Wechsel bis zum Ende. */
  uebergabeVerlangt?: true
  /** Der Rechner, der den Wechsel treibt, kopiert gerade. Steht es nach einem Neustart noch da, war die Kopie unterbrochen. */
  kopiertGerade?: true
  heimatGesetzt?: true
  /** Nach einer Rücknahme: neue Festlegung der Heimat an der Quelle. */
  rueck?: { nr: string; seit: string }
  /** Quelle: das Ziel hat die Rücknahme erfahren. Ziel: die verwaiste Kopie ist gesichert. */
  dortErledigt?: true
  erledigt?: true
  verwaistPfad?: string
  /** Die Stände beider Rechner passen nicht zum Ablauf (etwa ein zurückgespielter Zustand). Gezeigt, nicht aufgelöst. */
  widerspruch?: true
  fehler?: string
  ausgeschlossen?: string[]
  uebersprungen?: string[]
  dateien?: number
  bytes?: number
}

/** Eine Zustimmung, die hier auf den Menschen wartet. Nur im Speicher: der andere Rechner fragt beim nächsten Abgleich wieder. */
export interface WechselFrage {
  id: string
  art: 'fern' | 'befehl'
  zeit: string
  /** `fern`: der Wechsel, wie er von dort kam. */
  meldung?: wr.WMeldung
  vonName?: string
  /** `befehl`: aus `coop projekt heimat wechseln`. */
  befehl?: { nach: string; von?: string; kennungen: string[]; ziel?: string; sitzung?: string; wer: string; namen: string[] }
}

export interface WechselUmfeld {
  ich: () => { kennung: string; name: string }
  projektMitKennung: (k: string) => { id: string; pfad: string; name: string; kennung?: string; hatCoop: boolean } | undefined
  /** Laufen hier Sessions des Projekts mit dieser Kennung? */
  laufend: (k: string) => boolean
  heimatEintrag: (k: string) => Eintrag | undefined
  heimatSetzen: (k: string, e: Eintrag | undefined) => void
  /** Nimmt den Zielordner nach dem Tausch ins Register. */
  aufnehmen: (pfad: string) => void
  /** Ein Hinweis im Eingang des Projekts (am Ziel, nach der Annahme). */
  hinweis: (pfad: string, text: string) => void
  /** Ordner für hergeholte Projekte (Einstellung `heimatOrdner`). */
  ordnerVorgabe: () => string | undefined
  geaendert: () => void
  /** Den Abgleich mit einer Gegenstelle anstoßen (nach einer Zustimmung oder Rücknahme). */
  anstossen?: (gegenstelle: string) => void
}

const jetzt = () => new Date().toISOString()
const neueNr = () => crypto.randomBytes(16).toString('hex')

export class Wechselwerk {
  private daten: { format: 1; wechsel: Wechsel[] }
  readonly fragen = new Map<string, WechselFrage>()
  /** Fortschritt der Kopie je Nummer (nur im Speicher). */
  readonly fortschritt = new Map<string, { dateien: number; bytes: number; gesamtDateien: number; gesamtBytes: number }>()
  private manifeste = new Map<string, wr.Manifest>()
  private geschrieben = new Map<string, Map<number, number>>()
  private ketten = new Map<string, Promise<unknown>>()
  fehler: string | null = null

  constructor(private u: WechselUmfeld, private datei = path.join(HOME, 'wechsel.json'), private ordner = path.join(HOME, 'wechsel')) {
    const roh = readJson<{ format?: number; wechsel?: unknown } | null>(datei, null)
    if (roh && (roh.format !== 1 || !Array.isArray(roh.wechsel))) {
      // Unlesbar: nichts überschreiben, beiseitelegen und melden. Ein Wechsel, der darin lief, zeigt sich beim Abgleich.
      try { fs.copyFileSync(datei, `${datei}.unlesbar-${Date.now()}`) } catch { /* nichts zu retten */ }
      this.fehler = t('wechsel.unlesbar', { datei: path.basename(datei) })
    }
    this.daten = { format: 1, wechsel: roh && Array.isArray(roh.wechsel) ? (roh.wechsel as Wechsel[]).filter((w) => w && wr.NR.test(String(w.nr))) : [] }
  }

  // --- Ablage --------------------------------------------------------------------

  private speichern(): void {
    // Erledigtes älter als 30 Tage fällt weg; ein laufender Wechsel nie.
    const grenze = Date.now() - 30 * 86400000
    this.daten.wechsel = this.daten.wechsel.filter((w) => wr.aktiv(w) || Date.parse(w.geaendert) > grenze)
    writeFileAtomic(this.datei, JSON.stringify(this.daten, null, 2) + '\n', 0o600)
  }

  private aendern(w: Wechsel, patch: Partial<Wechsel>): Wechsel {
    Object.assign(w, patch, { geaendert: jetzt() })
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (w as unknown as Record<string, unknown>)[k]
    this.speichern()
    this.u.geaendert()
    return w
  }

  liste(): Wechsel[] {
    return this.daten.wechsel.map((w) => ({ ...w }))
  }

  eintrag(nr: string): Wechsel | undefined {
    return this.daten.wechsel.find((w) => w.nr === nr)
  }

  /** Der laufende Wechsel eines Projekts hier, wenn es einen gibt. */
  aktivFuer(projekt: string | undefined): Wechsel | undefined {
    return projekt ? this.daten.wechsel.find((w) => w.projekt === projekt && wr.aktiv(w)) : undefined
  }

  /** Projekte im Wechsel mit dieser Gegenstelle: für sie ruht der Abgleich der Heimat (R-63). */
  imWechsel(gegenstelle: string): Set<string> {
    return new Set(this.daten.wechsel.filter((w) => w.gegenstelle === gegenstelle && wr.aktiv(w)).map((w) => w.projekt))
  }

  /** Name eines anderen Rechners, wie er sich im Abgleich nennt: aus Wechseln und offenen Fragen. Nur zur Anzeige. */
  rechnerName(kennung: string): string | undefined {
    return [...this.daten.wechsel].reverse().find((w) => w.gegenstelle === kennung && w.gegenName)?.gegenName
      ?? [...this.fragen.values()].find((f) => f.meldung?.ausloeser === kennung && f.vonName)?.vonName
  }

  private nameVon(kennung: string): string {
    if (kennung === this.u.ich().kennung) return this.u.ich().name
    return this.rechnerName(kennung) ?? kennung.slice(0, 8)
  }

  /**
   * Warum dieses Projekt hier gerade nicht bedient wird, weil es im Wechsel ist; `null` sonst. Gesperrt sind: die
   * Quelle vor und nach der Abgabe, ein alter Stand am Ziel, solange er ersetzt werden soll, und eine verwaiste Kopie.
   */
  sperre(projekt: string | undefined, name: string): string | null {
    const w = this.aktivFuer(projekt)
    if (!w) return null
    if (w.rolle === 'quelle' && w.stand === 'zugestimmt') return t('wechsel.sperre.quelle', { projekt: name, ziel: this.nameVon(w.ziel) })
    if (w.rolle === 'quelle' && w.stand === 'uebergeben') return t('wechsel.sperre.uebergeben', { projekt: name, ziel: this.nameVon(w.ziel) })
    if (w.rolle === 'ziel' && (w.stand === 'zugestimmt' || w.stand === 'kopiert')) return t('wechsel.sperre.ziel', { projekt: name, quelle: this.nameVon(w.quelle) })
    if (w.rolle === 'ziel' && w.stand === 'verwaist') return t('wechsel.sperre.verwaist', { projekt: name, quelle: this.nameVon(w.quelle) })
    return null
  }

  private manifestDatei(nr: string): string {
    return path.join(this.ordner, `${nr}.json`)
  }

  private manifestMerken(m: wr.Manifest): void {
    fs.mkdirSync(this.ordner, { recursive: true, mode: 0o700 })
    writeFileAtomic(this.manifestDatei(m.nr), JSON.stringify(m), 0o600)
    this.manifeste.set(m.nr, m)
  }

  private manifest(nr: string): wr.Manifest {
    let m = this.manifeste.get(nr)
    if (!m) {
      const roh = readJson<wr.Manifest | null>(this.manifestDatei(nr), null)
      if (!roh || wr.manifestPruefen(roh, nr)) throw new Error(t('wechsel.manifestFehlt'))
      m = roh
      this.manifeste.set(nr, m)
    }
    return m
  }

  private manifestWeg(nr: string): void {
    this.manifeste.delete(nr)
    this.geschrieben.delete(nr)
    this.fortschritt.delete(nr)
    try { fs.unlinkSync(this.manifestDatei(nr)) } catch { /* schon weg */ }
  }

  /** Je Nummer eins nach dem anderen: Annehmen und Abbrechen zugleich gibt es nicht. */
  private seriell<T>(nr: string, f: () => Promise<T>): Promise<T> {
    const vorher = this.ketten.get(nr) ?? Promise.resolve()
    const p = vorher.then(f, f)
    this.ketten.set(nr, p.catch(() => undefined))
    return p
  }

  meldung(w: Wechsel): wr.WMeldung {
    return { nr: w.nr, projekt: w.projekt, name: w.name, quelle: w.quelle, ziel: w.ziel, ausloeser: w.ausloeser, stand: w.stand, ...(w.rueck ? { rueck: w.rueck } : {}), ...(w.erledigt ? { erledigt: true as const } : {}) }
  }

  // --- Vorbedingungen -----------------------------------------------------------------

  /** Quelle: das Projekt liegt hier, ist hier beheimatet, ohne offenen Vorschlag und ohne laufende Session. */
  private quellePruefen(projekt: string, name: string): { pfad: string } {
    const p = this.u.projektMitKennung(projekt)
    if (!p) throw new Error(t('wechsel.liegtNichtHier', { projekt: name }))
    const e = this.u.heimatEintrag(projekt)
    const l = lageAus(e, this.u.ich().kennung)
    if (l.lage !== 'hier') throw new Error(t('wechsel.nichtHeimat', { projekt: p.name }))
    if (e?.erwartet) throw new Error(t('wechsel.vorschlagOffen', { projekt: p.name }))
    if (this.u.laufend(projekt)) throw new Error(t('wechsel.sitzungen', { projekt: p.name }))
    if (this.aktivFuer(projekt)) throw new Error(t('wechsel.laeuftSchon', { projekt: p.name }))
    return { pfad: p.pfad }
  }

  /** Vorgabe für den Zielordner: wo das Projekt hier schon liegt, sonst der Ordner aus der Einstellung und der Name. */
  zielVorgabe(projekt: string, name: string): string | undefined {
    const p = this.u.projektMitKennung(projekt)
    if (p) return p.pfad
    const o = this.u.ordnerVorgabe()
    if (!o) return undefined
    const sauber = wr.anzeige(name, 80).replace(/[/\\:]+/g, '-').replace(/^[.\s-]+/, '').trim() || projekt
    return path.join(o.replace(/^~(?=$|\/)/, os.homedir()), sauber)
  }

  /**
   * Ziel: der Zielordner ist ein absoluter Pfad, sein Elternordner gibt es, und an seiner Stelle liegt nichts oder ein
   * alter Stand desselben Projekts (der wird Sicherung). Nie im Zustandsordner des Decks.
   */
  zielPruefen(projekt: string, name: string, roh: string | undefined): string {
    const ziel = roh?.trim().replace(/^~(?=$|\/)/, os.homedir())
    if (!ziel || !path.isAbsolute(ziel) || ziel.includes('\0')) throw new Error(t('wechsel.zielFehlt', { projekt: name }))
    const z = path.resolve(ziel)
    const home = path.resolve(HOME)
    if (z === home || z.startsWith(home + path.sep) || z === path.parse(z).root) throw new Error(t('wechsel.zielUngueltig', { pfad: z }))
    let eltern: fs.Stats
    try { eltern = fs.statSync(path.dirname(z)) } catch { throw new Error(t('wechsel.zielElternFehlt', { pfad: path.dirname(z) })) }
    if (!eltern.isDirectory()) throw new Error(t('wechsel.zielElternFehlt', { pfad: path.dirname(z) }))
    try {
      const st = fs.lstatSync(z)
      const id = readJson<{ id?: unknown }>(path.join(z, '.coop', 'project.json'), {}).id
      if (!st.isDirectory() || id !== projekt) throw new Error(t('wechsel.zielBelegt', { pfad: z }))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    if (this.u.laufend(projekt)) throw new Error(t('wechsel.sitzungen', { projekt: name }))
    if (this.aktivFuer(projekt)) throw new Error(t('wechsel.laeuftSchon', { projekt: name }))
    return z
  }

  /** Quelle: Ausschlussliste anlegen, falls es keine gibt; sie reist mit und lässt sich am Ziel ändern. */
  private ausschlussAnlegen(pfad: string): void {
    const d = path.join(pfad, '.coop', wr.AUSSCHLUSS_DATEI)
    if (!fs.existsSync(path.join(pfad, '.coop')) || fs.existsSync(d)) return
    try { writeFileAtomic(d, wr.ausschlussText(t('wechsel.ausschlussKopf'))) } catch { /* ohne Datei gilt die Vorgabe */ }
  }

  // --- Der Mensch hier ------------------------------------------------------------------

  /**
   * Der Mensch hier löst einen Wechsel aus (nach seinem Klick im Fenster). `quelle`/`ziel` sind Rechnerkennungen, einer
   * davon dieser Rechner. Am Ziel braucht es den Zielordner.
   */
  ausloesen(o: { projekt: string; name: string; quelle: string; ziel: string; gegenName?: string; zielPfad?: string }): Wechsel {
    const ich = this.u.ich().kennung
    if (o.quelle !== ich && o.ziel !== ich) throw new Error(t('wechsel.aufruf'))
    const rolle: wr.Rolle = o.quelle === ich ? 'quelle' : 'ziel'
    const gegenstelle = rolle === 'quelle' ? o.ziel : o.quelle
    const name = wr.anzeige(o.name) || o.projekt
    const w: Wechsel = {
      nr: neueNr(), projekt: o.projekt, name, quelle: o.quelle, ziel: o.ziel, ausloeser: ich, rolle, gegenstelle,
      ...(o.gegenName ? { gegenName: wr.anzeige(o.gegenName, 60) } : {}), stand: 'zugestimmt', seit: jetzt(), geaendert: jetzt(),
    }
    if (rolle === 'quelle') {
      w.pfad = this.quellePruefen(o.projekt, name).pfad
      this.ausschlussAnlegen(w.pfad)
    } else {
      w.zielPfad = this.zielPruefen(o.projekt, name, o.zielPfad ?? this.zielVorgabe(o.projekt, name))
      w.neben = wd.nebenordner(w.zielPfad, w.nr)
    }
    this.daten.wechsel.push(w)
    this.speichern()
    this.u.geaendert()
    return w
  }

  /** Vorschlag des anderen Rechners als Frage hier. Eine Nummer, die es hier schon gibt, fragt nicht noch einmal. */
  private frageAus(m: wr.WMeldung, vonName?: string): void {
    if (this.eintrag(m.nr) || [...this.fragen.values()].some((f) => f.meldung?.nr === m.nr)) return
    // Ein anderer Rechner kann den Eingang nicht fluten: höchstens 20 offene Vorschläge je Rechner, einer je Projekt.
    const offen = [...this.fragen.values()].filter((f) => f.meldung?.ausloeser === m.ausloeser)
    if (offen.length >= 20 || offen.some((f) => f.meldung?.projekt === m.projekt)) return
    const id = `wechsel-${m.nr.slice(0, 12)}`
    this.fragen.set(id, { id, art: 'fern', zeit: jetzt(), meldung: { ...m, name: wr.anzeige(m.name) || m.projekt }, ...(vonName ? { vonName } : {}) })
    this.u.geaendert()
  }

  befehlFrage(b: NonNullable<WechselFrage['befehl']>): WechselFrage {
    const id = `wechselbefehl-${crypto.randomBytes(5).toString('hex')}`
    const f: WechselFrage = { id, art: 'befehl', zeit: jetzt(), befehl: b }
    this.fragen.set(id, f)
    this.u.geaendert()
    return f
  }

  /** Der Mensch hier stimmt einem Wechsel zu, den der andere Rechner vorschlägt. Am Ziel mit dem Zielordner. */
  zustimmen(fid: string, zielPfad?: string): Wechsel {
    const f = this.fragen.get(fid)
    if (!f?.meldung) throw new Error(t('wechsel.frageWeg'))
    const m = f.meldung
    const ich = this.u.ich().kennung
    const rolle: wr.Rolle = m.quelle === ich ? 'quelle' : 'ziel'
    const w: Wechsel = {
      nr: m.nr, projekt: m.projekt, name: m.name, quelle: m.quelle, ziel: m.ziel, ausloeser: m.ausloeser, rolle, gegenstelle: m.ausloeser,
      ...(f.vonName ? { gegenName: f.vonName } : {}), stand: 'zugestimmt', dort: m.stand, seit: jetzt(), geaendert: jetzt(),
    }
    if (rolle === 'quelle') {
      w.pfad = this.quellePruefen(m.projekt, m.name).pfad
      // Der Name hier gilt, nicht der von dort.
      w.name = this.u.projektMitKennung(m.projekt)?.name ?? m.name
      this.ausschlussAnlegen(w.pfad)
    } else {
      w.zielPfad = this.zielPruefen(m.projekt, m.name, zielPfad ?? this.zielVorgabe(m.projekt, m.name))
      w.neben = wd.nebenordner(w.zielPfad, w.nr)
    }
    this.fragen.delete(fid)
    this.daten.wechsel.push(w)
    this.speichern()
    this.u.geaendert()
    this.u.anstossen?.(w.gegenstelle)
    return w
  }

  /** Abgelehnt: als abgebrochener Eintrag gemerkt, damit der andere Rechner es beim Abgleich erfährt, auch nach einem Neustart. */
  ablehnen(fid: string): void {
    const f = this.fragen.get(fid)
    this.fragen.delete(fid)
    if (!f?.meldung) { this.u.geaendert(); return }
    const m = f.meldung
    const ich = this.u.ich().kennung
    this.daten.wechsel.push({ nr: m.nr, projekt: m.projekt, name: m.name, quelle: m.quelle, ziel: m.ziel, ausloeser: m.ausloeser, rolle: m.quelle === ich ? 'quelle' : 'ziel', gegenstelle: m.ausloeser, stand: 'abgebrochen', fehler: t('wechsel.abgelehnt'), seit: jetzt(), geaendert: jetzt() })
    this.speichern()
    this.u.geaendert()
    this.u.anstossen?.(m.ausloeser)
  }

  /** Der Mensch hier bricht ab. Geht, solange die Quelle nicht abgegeben hat; am Ziel, solange es nicht angenommen hat. */
  abbrechen(nr: string, grund?: string): Promise<Wechsel> {
    return this.seriell(nr, async () => {
      const w = this.eintrag(nr)
      if (!w) throw new Error(t('wechsel.unbekannt'))
      if (w.stand === 'abgebrochen') return w
      const darf = w.rolle === 'quelle' ? w.stand === 'zugestimmt' : w.stand === 'zugestimmt' || w.stand === 'kopiert'
      if (!darf) throw new Error(t('wechsel.abbrechenNicht', { projekt: w.name }))
      await this.abbrechenIntern(w, grund ?? t('wechsel.abgebrochenHier'))
      this.u.anstossen?.(w.gegenstelle)
      return w
    })
  }

  /** Abbrechen ohne Reihe (wer es ruft, ist schon in der Reihe dieser Nummer). */
  private async abbrechenIntern(w: Wechsel, grund: string): Promise<void> {
    await this.verwerfenHier(w)
    this.aendern(w, { stand: 'abgebrochen', fehler: grund, kopiertGerade: undefined })
    this.manifestWeg(w.nr)
  }

  private async verwerfenHier(w: Wechsel): Promise<void> {
    if (w.rolle === 'ziel' && w.neben) { try { await wd.verwerfen(w.neben, w.nr) } catch { /* bleibt liegen, versteckt */ } }
  }

  /**
   * Rücknahme an der Quelle (Entscheidung 1): einseitig, mit ausdrücklicher Bestätigung, nur ohne Verbindung zum Ziel
   * (mit Verbindung wechselt man zurück, dann kommt der neue Stand mit). Danach gilt hier wieder der alte Stand.
   * Ausnahme: Das Ziel ist verbunden, kennt den Wechsel aber nicht (mehr) (Widerspruch, etwa ein verlorener Zustand);
   * dann gibt es dort nichts, was zurückwechseln könnte.
   */
  zuruecknehmen(nr: string, o: { bestaetigt: boolean; verbunden: boolean }): Wechsel {
    const w = this.eintrag(nr)
    if (!w || w.rolle !== 'quelle') throw new Error(t('wechsel.unbekannt'))
    if (w.stand !== 'uebergeben' && w.stand !== 'fertig') throw new Error(t('wechsel.rueckNicht', { projekt: w.name }))
    if (!o.bestaetigt) throw new Error(t('wechsel.rueckBestaetigen'))
    if (o.verbunden && !(w.widerspruch && w.dort === undefined)) throw new Error(t('wechsel.rueckVerbunden', { projekt: w.name, ziel: this.nameVon(w.ziel) }))
    if (this.daten.wechsel.some((x) => x.projekt === w.projekt && x.nr !== nr && wr.aktiv(x))) throw new Error(t('wechsel.laeuftSchon', { projekt: w.name }))
    const rueck = { nr: neueNr(), seit: jetzt() }
    const ich = this.u.ich().kennung
    this.aendern(w, { stand: 'zurueckgenommen', rueck })
    this.u.heimatSetzen(w.projekt, { wirksam: { heimat: ich, gegenstelle: w.ziel, seit: rueck.seit, von: ich, nr: rueck.nr }, name: w.name })
    return w
  }

  /** Ziel: die verwaiste Kopie als Ordner sichern und die Heimat dort anerkennen. Der Mensch hier stimmt damit zu (V14). */
  verwaistSichern(nr: string): Promise<Wechsel> {
    return this.seriell(nr, async () => {
      const w = this.eintrag(nr)
      if (!w || w.rolle !== 'ziel' || w.stand !== 'verwaist' || !w.rueck) throw new Error(t('wechsel.unbekannt'))
      if (w.erledigt) return w
      if (this.u.laufend(w.projekt)) throw new Error(t('wechsel.sitzungen', { projekt: w.name }))
      const pfad = this.u.projektMitKennung(w.projekt)?.pfad ?? w.zielPfad
      let verwaistPfad: string | undefined
      if (pfad && fs.existsSync(pfad)) {
        verwaistPfad = wd.sicherungPfad(pfad, 'verwaist')
        await fs.promises.rename(pfad, verwaistPfad)
      }
      this.u.heimatSetzen(w.projekt, { wirksam: { heimat: w.quelle, gegenstelle: w.quelle, seit: w.rueck.seit, von: w.quelle, nr: w.rueck.nr }, name: w.name })
      this.aendern(w, { erledigt: true, ...(verwaistPfad ? { verwaistPfad } : {}) })
      this.u.anstossen?.(w.gegenstelle)
      return w
    })
  }

  // --- Abgleich ------------------------------------------------------------------------

  /** Was an diese Gegenstelle geht: jeder Wechsel mit ihr, laufend oder erledigt. */
  meldungenFuer(gegenstelle: string): wr.WMeldung[] {
    return this.daten.wechsel.filter((w) => w.gegenstelle === gegenstelle).map((w) => this.meldung(w))
  }

  /**
   * Seite der Gegenstelle: nimmt den Abgleich eines anderen Kerns an. Ein Vorschlag, den es hier nicht gibt, wird eine
   * Frage an den Menschen hier, sonst nichts. Antwort: der Stand hier zu jedem genannten und jedem eigenen Wechsel mit ihm.
   */
  async abgleichAnnehmen(absender: { kennung: string; name?: string }, meldungen: unknown[]): Promise<wr.WMeldung[]> {
    const ich = this.u.ich().kennung
    const S = absender.kennung
    const vonName = wr.anzeige(absender.name, 40) || undefined
    const genannt = new Map<string, wr.WMeldung>()
    for (const m of (Array.isArray(meldungen) ? meldungen : []).slice(0, 2000)) {
      // Nur Wechsel zwischen dem Absender und diesem Rechner.
      if (!wr.meldungGueltig(m) || genannt.has(m.nr)) continue
      if (!((m.quelle === S && m.ziel === ich) || (m.quelle === ich && m.ziel === S))) continue
      genannt.set(m.nr, m)
    }
    for (const m of genannt.values()) {
      const w = this.eintrag(m.nr)
      if (w) { if (w.gegenstelle === S && w.projekt === m.projekt) await this.folgen(w, m, vonName); continue }
      if (m.ausloeser === S && m.stand === 'zugestimmt') this.frageAus(m, vonName)
    }
    for (const w of this.daten.wechsel) if (w.gegenstelle === S && !genannt.has(w.nr)) await this.folgen(w, undefined, vonName)
    return this.meldungenFuer(S)
  }

  /** Seite des Absenders: die Antworten der Gegenstelle auf den eigenen Abgleich. */
  async abgleichVerarbeiten(gegenstelle: string, antworten: unknown, gegenName?: string): Promise<void> {
    const ich = this.u.ich().kennung
    const dort = new Map<string, wr.WMeldung>()
    for (const m of (Array.isArray(antworten) ? antworten : []).slice(0, 2000)) {
      if (!wr.meldungGueltig(m)) continue
      if (!((m.quelle === gegenstelle && m.ziel === ich) || (m.quelle === ich && m.ziel === gegenstelle))) continue
      dort.set(m.nr, m)
    }
    for (const w of this.daten.wechsel) if (w.gegenstelle === gegenstelle) await this.folgen(w, dort.get(w.nr), gegenName)
  }

  /** Wendet an, was aus dem Stand dort folgt. */
  private folgen(w: Wechsel, m: wr.WMeldung | undefined, gegenName?: string): Promise<void> {
    return this.seriell(w.nr, async () => {
      if (m && m.projekt !== w.projekt) return
      if (gegenName && w.gegenName !== gegenName) w.gegenName = gegenName
      const f = wr.folge(w.stand, w.rolle, m, w.ausloeser === this.u.ich().kennung)
      const dort = m?.stand
      switch (f.tun) {
        case 'nichts':
          if (w.dort !== dort) this.aendern(w, { dort })
          return
        case 'abbrechen':
          await this.verwerfenHier(w)
          this.aendern(w, { stand: 'abgebrochen', dort, kopiertGerade: undefined, fehler: t(f.grund === 'dort' ? 'wechsel.abgebrochenDort' : 'wechsel.unbekanntDort', { name: this.nameVon(w.gegenstelle) }) })
          this.manifestWeg(w.nr)
          return
        case 'zurueckfallen':
          // Das Ziel sagt ausdrücklich: nicht angenommen, nimmt nicht mehr an. Dann gilt die Heimat hier wie vorher.
          this.u.heimatSetzen(w.projekt, w.vorher ?? undefined)
          this.aendern(w, { stand: 'abgebrochen', dort, fehler: t('wechsel.zurueckgefallen', { name: this.nameVon(w.gegenstelle) }) })
          this.manifestWeg(w.nr)
          return
        case 'annehmen':
          this.aendern(w, { dort })
          await this.annehmenIntern(w)
          return
        case 'fertig':
          this.aendern(w, { stand: 'fertig', dort, fehler: undefined })
          this.manifestWeg(w.nr)
          return
        case 'verwaisen':
          this.aendern(w, { stand: 'verwaist', dort, rueck: f.rueck })
          return
        case 'rueckErledigt':
          this.aendern(w, { dortErledigt: true, dort })
          return
        case 'widerspruch':
          if (!w.widerspruch || w.dort !== dort) this.aendern(w, { widerspruch: true, dort })
          return
      }
    })
  }

  // --- Quelle: was der treibende Rechner hier ruft -----------------------------------------

  private quelle(nr: unknown): Wechsel {
    const w = typeof nr === 'string' ? this.eintrag(nr) : undefined
    if (!w || w.rolle !== 'quelle' || !w.pfad) throw new Error(t('wechsel.unbekannt'))
    return w
  }

  /** Baut das Verzeichnis. Nur im Stand `zugestimmt` und ohne laufende Session. */
  async manifestGeben(nr: unknown): Promise<wr.Manifest> {
    const w = this.quelle(nr)
    if (w.stand !== 'zugestimmt') throw new Error(t('wechsel.standFalsch', { stand: w.stand }))
    if (this.u.laufend(w.projekt)) throw new Error(t('wechsel.sitzungen', { projekt: w.name }))
    const m = await wd.manifestBauen(w.pfad!, w.nr, await wd.ausschlussLesen(w.pfad!))
    this.manifestMerken(m)
    this.aendern(w, { dateien: m.dateien, bytes: m.bytes, ausgeschlossen: m.ausgeschlossen.slice(0, 50), uebersprungen: m.uebersprungen.slice(0, 50) })
    return m
  }

  async lesen(nr: unknown, i: unknown, von: unknown, laenge: unknown): Promise<string> {
    const w = this.quelle(nr)
    if (w.stand !== 'zugestimmt') throw new Error(t('wechsel.standFalsch', { stand: w.stand }))
    const m = this.manifest(w.nr)
    const e = Number.isInteger(i) ? m.eintraege[i as number] : undefined
    if (!e || e.art !== 'datei' || !Number.isSafeInteger(von) || (von as number) < 0 || (von as number) > e.g || !Number.isSafeInteger(laenge) || (laenge as number) <= 0) throw new Error(t('wechsel.aufruf'))
    const b = await wd.blockLesen(w.pfad!, e, von as number, Math.min(laenge as number, wr.BLOCK))
    return b.toString('base64')
  }

  /**
   * Abgabe: erst wenn sich seit dem Verzeichnis nichts geändert hat und keine Session läuft. Danach ist hier die neue
   * Heimat eingetragen und das Projekt gesperrt. Ein zweiter Aufruf liefert denselben Stand.
   */
  async uebergeben(nr: unknown): Promise<wr.WStand> {
    const w0 = this.quelle(nr)
    return this.seriell(w0.nr, async () => {
      const w = this.quelle(nr)
      if (w.stand !== 'zugestimmt') return w.stand
      // Läuft doch eine Session oder hat sich etwas geändert, bricht die Quelle selbst ab (sie allein kennt den Grund
      // sicher) und sagt `abgebrochen`; der treibende Rechner bricht dann auch am Ziel ab. Nie abgeben, was nicht kopiert ist.
      if (this.u.laufend(w.projekt)) { await this.abbrechenIntern(w, t('wechsel.sitzungen', { projekt: w.name })); return w.stand }
      const anders = await wd.abweichungen(w.pfad!, this.manifest(w.nr), await wd.ausschlussLesen(w.pfad!))
      if (anders.length) { await this.abbrechenIntern(w, t('wechsel.geaendert', { liste: anders.slice(0, 5).map((x) => wr.anzeige(x, 200)).join(', ') })); return w.stand }
      if (w.stand !== 'zugestimmt') return w.stand
      this.aendern(w, { stand: 'uebergeben', vorher: this.u.heimatEintrag(w.projekt) ?? null })
      this.heimatAbgeben(w)
      return w.stand
    })
  }

  private heimatAbgeben(w: Wechsel): void {
    this.u.heimatSetzen(w.projekt, { wirksam: { heimat: w.ziel, gegenstelle: w.ziel, seit: w.geaendert, von: w.ausloeser, nr: w.nr }, name: w.name })
    this.aendern(w, { heimatGesetzt: true })
  }

  // --- Ziel: was der treibende Rechner hier ruft -------------------------------------------

  private zielW(nr: unknown): Wechsel {
    const w = typeof nr === 'string' ? this.eintrag(nr) : undefined
    if (!w || w.rolle !== 'ziel' || !w.zielPfad || !w.neben) throw new Error(t('wechsel.unbekannt'))
    return w
  }

  /** Prüft das Verzeichnis von dort und legt den Nebenordner an. */
  async beginnen(nr: unknown, manifest: unknown): Promise<true> {
    const w = this.zielW(nr)
    if (w.stand !== 'zugestimmt') throw new Error(t('wechsel.standFalsch', { stand: w.stand }))
    const fehler = wr.manifestPruefen(manifest, w.nr)
    if (fehler) throw new Error(t('wechsel.manifestFalsch', { grund: fehler }))
    const m = manifest as wr.Manifest
    // Nur die Felder, die hier gelten: was dort sonst mitkam, fällt weg.
    const sauber: wr.Manifest = {
      nr: m.nr, dateien: m.dateien, bytes: m.bytes, ...(m.wurzel !== undefined ? { wurzel: m.wurzel } : {}),
      eintraege: m.eintraege.map((e) => {
        const r = (e.art === 'datei' || e.art === 'ordner') && e.r !== undefined ? { r: e.r } : {}
        if (e.art === 'datei') return { art: 'datei' as const, p: e.p, g: e.g, h: e.h, m: e.m, ...(e.x ? { x: true as const } : {}), ...r }
        return e.art === 'link' ? { art: 'link' as const, p: e.p, ziel: e.ziel } : { art: 'ordner' as const, p: e.p, ...r }
      }),
      ausgeschlossen: (Array.isArray(m.ausgeschlossen) ? m.ausgeschlossen : []).slice(0, 200).map((x) => wr.anzeige(x, 200)).filter(Boolean),
      uebersprungen: (Array.isArray(m.uebersprungen) ? m.uebersprungen : []).slice(0, 200).map((x) => wr.anzeige(x, 200)).filter(Boolean),
    }
    if (this.u.laufend(w.projekt)) throw new Error(t('wechsel.sitzungen', { projekt: w.name }))
    await wd.anlegen(w.neben!, sauber)
    this.manifestMerken(sauber)
    this.geschrieben.set(w.nr, new Map())
    this.fortschritt.set(w.nr, { dateien: 0, bytes: 0, gesamtDateien: sauber.dateien, gesamtBytes: sauber.bytes })
    this.aendern(w, { dateien: sauber.dateien, bytes: sauber.bytes, ausgeschlossen: sauber.ausgeschlossen.slice(0, 50), uebersprungen: sauber.uebersprungen.slice(0, 50) })
    return true
  }

  async schreiben(nr: unknown, i: unknown, von: unknown, daten: unknown): Promise<true> {
    const w = this.zielW(nr)
    if (w.stand !== 'zugestimmt') throw new Error(t('wechsel.standFalsch', { stand: w.stand }))
    const m = this.manifest(w.nr)
    const e = Number.isInteger(i) ? m.eintraege[i as number] : undefined
    if (!e || e.art !== 'datei' || typeof daten !== 'string' || !Number.isSafeInteger(von)) throw new Error(t('wechsel.aufruf'))
    const b = Buffer.from(daten, 'base64')
    const g = this.geschrieben.get(w.nr) ?? new Map<number, number>()
    this.geschrieben.set(w.nr, g)
    const bisher = g.get(i as number) ?? 0
    if (von !== bisher || b.length > wr.BLOCK || bisher + b.length > e.g || (b.length === 0 && e.g !== 0) || (bisher > 0 && b.length === 0)) throw new Error(t('wechsel.blockFalsch'))
    if (b.length === 0 && g.has(i as number)) return true
    await wd.blockSchreiben(w.neben!, e, bisher, b)
    g.set(i as number, bisher + b.length)
    const f = this.fortschritt.get(w.nr)
    if (f) { f.bytes += b.length; if (bisher + b.length === e.g) f.dateien++ }
    return true
  }

  /** Prüft die Kopie. Danach `kopiert`: bereit zum Tausch, sobald die Quelle abgegeben hat. */
  async pruefenZiel(nr: unknown): Promise<{ dateien: number; bytes: number; uebersprungen: string[] }> {
    const w0 = this.zielW(nr)
    return this.seriell(w0.nr, async () => {
      const w = this.zielW(nr)
      if (w.stand === 'kopiert') return { dateien: w.dateien ?? 0, bytes: w.bytes ?? 0, uebersprungen: w.uebersprungen ?? [] }
      if (w.stand !== 'zugestimmt') throw new Error(t('wechsel.standFalsch', { stand: w.stand }))
      const m = this.manifest(w.nr)
      const g = this.geschrieben.get(w.nr) ?? new Map<number, number>()
      const offen = m.eintraege.findIndex((e, i) => e.art === 'datei' && g.get(i) !== e.g)
      if (offen >= 0) throw new Error(t('wechsel.unvollstaendig', { pfad: wr.anzeige(m.eintraege[offen].p, 200) }))
      const r = await wd.pruefen(w.neben!, m)
      if (r.fehler.length) throw new Error(t('wechsel.pruefungFalsch', { liste: r.fehler.slice(0, 5).map((x) => wr.anzeige(x, 200)).join(', ') }))
      const uebersprungen = [...m.uebersprungen, ...r.uebersprungen].slice(0, 50)
      this.aendern(w, { stand: 'kopiert', uebersprungen })
      return { dateien: m.dateien, bytes: m.bytes, uebersprungen }
    })
  }

  /** Ziel: der treibende Rechner bittet um Abgabe an der Quelle; ab jetzt geht es hier bis zum Ende oder ausdrücklichen Abbruch. */
  uebergabeVerlangen(nr: string): void {
    const w = this.zielW(nr)
    if (!w.uebergabeVerlangt) this.aendern(w, { uebergabeVerlangt: true })
  }

  /** Annahme: tauschen und Heimat werden. Nur nach geprüfter Kopie und nur, wenn die Quelle abgegeben hat. */
  async annehmen(nr: unknown): Promise<wr.WStand> {
    const w0 = this.zielW(nr)
    return this.seriell(w0.nr, () => this.annehmenIntern(this.zielW(nr)))
  }

  private async annehmenIntern(w: Wechsel): Promise<wr.WStand> {
    if (w.stand === 'fertig' || w.stand === 'verwaist') { if (w.stand === 'fertig' && !w.heimatGesetzt) this.heimatNehmen(w); return w.stand }
    if (w.stand !== 'kopiert') return w.stand
    if (this.u.laufend(w.projekt)) throw new Error(t('wechsel.sitzungen', { projekt: w.name }))
    // Der Plan steht in der Ablage, bevor sich etwas bewegt: ein Abbruch mittendrin macht mit demselben Plan weiter.
    if (!w.sicherung && fs.existsSync(w.zielPfad!)) this.aendern(w, { sicherung: wd.sicherungPfad(w.zielPfad!, 'sicherung') })
    const alt = this.u.projektMitKennung(w.projekt)
    if (!w.alt && alt && path.resolve(alt.pfad) !== path.resolve(w.zielPfad!) && fs.existsSync(alt.pfad)) this.aendern(w, { alt: { pfad: alt.pfad, sicherung: wd.sicherungPfad(alt.pfad, 'sicherung') } })
    await wd.tauschen({ neben: w.neben!, ziel: w.zielPfad!, sicherung: w.sicherung, alt: w.alt }, w.nr)
    this.aendern(w, { stand: 'fertig', uebergabeVerlangt: undefined, fehler: undefined })
    this.u.aufnehmen(w.zielPfad!)
    this.heimatNehmen(w)
    this.manifestWeg(w.nr)
    // Am Ziel sagen, was nicht mitkam und neu entstehen muss. Die Namen kommen von dort: nur als Text im Eingang.
    const teile = [t('wechsel.hinweis.kopf', { quelle: this.nameVon(w.quelle) })]
    if (w.ausgeschlossen?.length) teile.push(t('wechsel.hinweis.ausgeschlossen', { liste: w.ausgeschlossen.slice(0, 20).join(', ') }))
    if (w.uebersprungen?.length) teile.push(t('wechsel.hinweis.uebersprungen', { liste: w.uebersprungen.slice(0, 20).join(', ') }))
    if (w.sicherung || w.alt) teile.push(t('wechsel.hinweis.sicherung', { pfad: [w.sicherung, w.alt?.sicherung].filter(Boolean).join(', ') }))
    teile.push(t('wechsel.hinweis.verlauf'))
    try { this.u.hinweis(w.zielPfad!, teile.join(' ')) } catch { /* ohne .coop: kein Hinweis */ }
    return w.stand
  }

  private heimatNehmen(w: Wechsel): void {
    this.u.heimatSetzen(w.projekt, { wirksam: { heimat: w.ziel, gegenstelle: w.quelle, seit: w.geaendert, von: w.ausloeser, nr: w.nr }, name: w.name })
    this.aendern(w, { heimatGesetzt: true })
  }

  /** Der andere Rechner bricht ab (er treibt den Wechsel). Wirkt nur, solange hier noch nichts übergeben oder angenommen ist. */
  async abbrechenVonDort(nr: unknown): Promise<wr.WStand> {
    const w0 = typeof nr === 'string' ? this.eintrag(nr) : undefined
    if (!w0) return 'abgebrochen'
    return this.seriell(w0.nr, async () => {
      const w = this.eintrag(w0.nr)!
      if (w.stand !== 'zugestimmt' && !(w.rolle === 'ziel' && w.stand === 'kopiert')) return w.stand
      await this.verwerfenHier(w)
      this.aendern(w, { stand: 'abgebrochen', kopiertGerade: undefined, fehler: t('wechsel.abgebrochenDort', { name: this.nameVon(w.gegenstelle) }) })
      this.manifestWeg(w.nr)
      return w.stand
    })
  }

  /** Für den treibenden Rechner: merkt, dass gerade kopiert wird (ein Neustart mittendrin bricht dann ab). */
  kopiertGerade(nr: string, an: boolean): void {
    const w = this.eintrag(nr)
    if (w && !!w.kopiertGerade !== an) this.aendern(w, { kopiertGerade: an ? true : undefined })
  }

  /**
   * Beim Start: was ein Ende des Kerns mittendrin hinterlassen hat. Eine unterbrochene Kopie bricht ab (Nebenordner weg,
   * Sperre weg). Eine Abgabe, deren Eintrag der Heimat noch fehlt, wird nachgetragen.
   */
  async aufraeumen(): Promise<void> {
    for (const w of this.daten.wechsel) {
      if (w.kopiertGerade && w.stand === 'zugestimmt') await this.abbrechen(w.nr, t('wechsel.kernEndete')).catch(() => undefined)
      else if (w.rolle === 'quelle' && w.stand === 'uebergeben' && !w.heimatGesetzt) this.heimatAbgeben(w)
      else if (w.rolle === 'ziel' && w.stand === 'fertig' && !w.heimatGesetzt) this.heimatNehmen(w)
    }
  }
}

// --- Der Ablauf, vom auslösenden Rechner getrieben ------------------------------------------

/** Was der treibende Rechner an der Quelle ruft (hier oder über die Verbindung). */
export interface QuelleSeite {
  manifest(nr: string): Promise<unknown>
  lesen(nr: string, i: number, von: number, laenge: number): Promise<unknown>
  uebergeben(nr: string): Promise<unknown>
  abbrechen(nr: string): Promise<unknown>
}

/** Was der treibende Rechner am Ziel ruft. */
export interface ZielSeite {
  beginnen(nr: string, m: wr.Manifest): Promise<unknown>
  schreiben(nr: string, i: number, von: number, daten: string): Promise<unknown>
  pruefen(nr: string): Promise<unknown>
  annehmen(nr: string): Promise<unknown>
  abbrechen(nr: string): Promise<unknown>
}

export function lokaleQuelle(w: Wechselwerk): QuelleSeite {
  return { manifest: (nr) => w.manifestGeben(nr), lesen: (nr, i, von, n) => w.lesen(nr, i, von, n), uebergeben: (nr) => w.uebergeben(nr), abbrechen: (nr) => w.abbrechenVonDort(nr) }
}

export function lokalesZiel(w: Wechselwerk): ZielSeite {
  return { beginnen: (nr, m) => w.beginnen(nr, m), schreiben: (nr, i, von, d) => w.schreiben(nr, i, von, d), pruefen: (nr) => w.pruefenZiel(nr), annehmen: (nr) => w.annehmen(nr), abbrechen: (nr) => w.abbrechenVonDort(nr) }
}

/**
 * Treibt einen Wechsel, den dieser Rechner ausgelöst hat, nachdem beide zugestimmt haben: Verzeichnis, Kopie, Prüfung,
 * Abgabe, Annahme. Scheitert etwas vor der Abgabe, bricht er an beiden ab. Scheitert die Abgabe oder Annahme ohne klare
 * Antwort, bleibt der Stand stehen und `fortsetzen` macht beim nächsten Kontakt weiter.
 */
export async function fahren(werk: Wechselwerk, nr: string, q: QuelleSeite, z: ZielSeite, melden: () => void = () => undefined): Promise<wr.WStand> {
  const w = werk.eintrag(nr)
  if (!w) throw new Error(t('wechsel.unbekannt'))
  if (w.stand === 'zugestimmt') {
    werk.kopiertGerade(nr, true)
    try {
      const m = (await q.manifest(nr)) as wr.Manifest
      const fehler = wr.manifestPruefen(m, nr)
      if (fehler) throw new Error(t('wechsel.manifestFalsch', { grund: fehler }))
      await z.beginnen(nr, m)
      const f = { dateien: 0, bytes: 0, gesamtDateien: m.dateien, gesamtBytes: m.bytes }
      werk.fortschritt.set(nr, f)
      let zuletzt = 0
      for (const [i, e] of m.eintraege.entries()) {
        if (e.art !== 'datei') continue
        if (werk.eintrag(nr)?.stand !== 'zugestimmt') throw new Error(t('wechsel.abgebrochenHier'))
        if (e.g === 0) await z.schreiben(nr, i, 0, '')
        for (let von = 0; von < e.g;) {
          const b = await q.lesen(nr, i, von, wr.BLOCK)
          if (typeof b !== 'string' || !b) throw new Error(t('wechsel.blockFalsch'))
          await z.schreiben(nr, i, von, b)
          const n = Buffer.from(b, 'base64').length
          von += n
          f.bytes += n
          if (Date.now() - zuletzt > 500) { zuletzt = Date.now(); melden() }
        }
        f.dateien++
      }
      if (werk.eintrag(nr)?.stand !== 'zugestimmt') throw new Error(t('wechsel.abgebrochenHier'))
      await z.pruefen(nr)
      werk.kopiertGerade(nr, false)
    } catch (e) {
      const text = t('wechsel.kopieFehler', { grund: wr.anzeige((e as Error)?.message ?? String(e), 300) })
      werk.kopiertGerade(nr, false)
      await (werk.eintrag(nr)?.rolle === 'quelle' ? z : q).abbrechen(nr).catch(() => undefined)
      await werk.abbrechen(nr, text).catch(() => undefined)
      melden()
      return 'abgebrochen'
    }
  }
  return weiter(werk, nr, q, z, melden)
}

/** Abgabe und Annahme; auch nach einer Unterbrechung. */
export async function weiter(werk: Wechselwerk, nr: string, q: QuelleSeite, z: ZielSeite, melden: () => void = () => undefined): Promise<wr.WStand> {
  const w = werk.eintrag(nr)!
  if (w.rolle === 'ziel') {
    if (w.stand !== 'kopiert') return w.stand
    werk.uebergabeVerlangen(nr)
    let s: unknown
    try { s = await q.uebergeben(nr) } catch (e) {
      // Ohne klare Antwort: die Quelle kann abgegeben haben. Weiter beim nächsten Kontakt, nichts verwerfen.
      if (werk.eintrag(nr)) werk.eintrag(nr)!.fehler = t('wechsel.uebergabeOffen', { grund: wr.anzeige((e as Error)?.message, 300) })
      melden()
      return w.stand
    }
    if (s === 'abgebrochen' || s === 'zurueckgenommen') { await werk.abbrechen(nr, t('wechsel.abgebrochenDort', { name: w.gegenName ?? '' })).catch(() => undefined); melden(); return 'abgebrochen' }
    if (s !== 'uebergeben' && s !== 'fertig') { melden(); return w.stand }
    const r = await werk.annehmen(nr)
    melden()
    return r
  }
  if (w.stand === 'zugestimmt') {
    let r: wr.WStand | undefined
    try { r = await werk.uebergeben(nr) } catch (e) {
      await z.abbrechen(nr).catch(() => undefined)
      await werk.abbrechen(nr, t('wechsel.kopieFehler', { grund: wr.anzeige((e as Error)?.message, 300) })).catch(() => undefined)
      melden()
      return 'abgebrochen'
    }
    if (r === 'abgebrochen') { await z.abbrechen(nr).catch(() => undefined); melden(); return r }
  }
  if (werk.eintrag(nr)?.stand !== 'uebergeben') return werk.eintrag(nr)!.stand
  let s: unknown
  try { s = await z.annehmen(nr) } catch { melden(); return 'uebergeben' }
  // Die Antwort des Ziels wie einen Abgleich behandeln: `fertig` schließt ab, `abgebrochen` lässt die Heimat zurückfallen.
  if (typeof s === 'string' && (wr.STAENDE as readonly string[]).includes(s)) await werk.abgleichVerarbeiten(w.gegenstelle, [{ ...werk.meldung(w), stand: s as wr.WStand }])
  melden()
  return werk.eintrag(nr)!.stand
}
