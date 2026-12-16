/**
 * Andere Rechner über SSH (R-61): Liste, Prüfung, Verbindungen und Aufrufe an den Kern dort. Läuft im Kern;
 * die Oberfläche und der Befehl `coop rechner` erreichen es über den Kanal `/kern` (`methoden()`).
 */
import { EventEmitter } from 'events'
import { abfragen, CLIS, lesen, sshFehler, type Gelesen } from './gegenseite'
import { nameAusZiel, NAME_MUSTER, ortPruefen, socketPruefen, zielPruefen, type Pruefung } from './eingabe'
import { Rechnerliste, type Rechner } from './liste'
import { Fernverbindung, gefundenAus, gefundenText, hindernis, neustartArt, rat, skriptWerte, grundText, ZEITEN, type Lage, type Umfeld, type Zeiten } from './verbindung'
import { FERN_PROTOKOLL } from './protokoll'
import type { Methoden } from '../kanal'
import { FERN_METHODEN, fernOrdnerForm } from './freigabe'
import { t, type Schluessel } from '../../texte'

export type { Lage, Rechner }

export interface Schritt { was: 'ssh' | 'pfad' | 'deck' | 'fassung' | 'tmux' | 'clis' | 'kern' | 'signatur' | 'kennung'; ok: boolean | null; text: string }
export interface Testbericht { name: string; ziel: string; ok: boolean; schritte: Schritt[] }

function eingabeFehler(feld: string, p: Pruefung): Error {
  return new Error(t(`fern.eingabe.${p.ok ? 'zeichen' : p.grund}` as Schluessel, { feld }))
}

/** Bericht aus einer Antwort von `pruefen`: was da ist, was fehlt. */
export function bericht(r: Rechner, a: Parameters<typeof sshFehler>[0], u: Pick<Umfeld, 'eigeneKennung' | 'fassung' | 'protokoll'>): Testbericht {
  const schritte: Schritt[] = []
  const fertig = () => ({ name: r.name, ziel: r.ziel, ok: !schritte.some((s) => s.ok === false), schritte })
  const f = sshFehler(a)
  if (f) {
    schritte.push({ was: 'ssh', ok: false, text: grundText(f, { name: r.name }) + (a.fehler ? ` (${a.fehler.slice(0, 300)})` : '') })
    return fertig()
  }
  const g: Gelesen = lesen(a)
  if (!g.vollstaendig) {
    schritte.push({ was: 'ssh', ok: false, text: grundText('gegenseite', { name: r.name }) })
    return fertig()
  }
  schritte.push({ was: 'ssh', ok: true, text: t('fern.test.ssh', { system: g.system || '?', shell: g.shell || '?' }) })
  if (!g.pfadAusAnmeldeshell) schritte.push({ was: 'pfad', ok: null, text: t('fern.test.pfadOhne', { shell: g.shell || '$SHELL' }) })
  if (g.deck) schritte.push({ was: 'deck', ok: true, text: t(`fern.test.deck.${g.deck.art === 'zustand' ? 'zustand' : g.deck.art === 'app' ? 'app' : 'einstellung'}` as Schluessel, { ort: g.deck.ort }) })
  else if (!g.kernLaeuft) schritte.push({ was: 'deck', ok: false, text: g.deckFehlt ? t('fern.test.deckFehltDort', { ort: g.deckFehlt }) : t('fern.test.deckFehlt', { zustand: g.zustand }) })
  const dort = g.kernLaeuft ? g.kernFassung : g.fassung
  const wo = gefundenText(gefundenAus(g))
  // Verträglich ist dasselbe Fernprotokoll (R-75); eine andere Fassung steht dann nur da.
  const pDort = (g.kernLaeuft ? g.kernProtokoll : g.protokoll) ?? 0
  if (dort && pDort === u.protokoll) schritte.push({ was: 'fassung', ok: true, text: dort === u.fassung ? t('fern.test.fassungGleich', { fassung: dort }) : t('fern.test.fassungVertraeglich', { hier: u.fassung, dort, p: pDort }) })
  else if (dort) schritte.push({ was: 'fassung', ok: false, text: [t('fern.grund.fassung', { hier: u.fassung, dort, ph: u.protokoll, pd: pDort || '?' }), wo, rat({ hier: u.protokoll, dort: pDort }, r.name)].filter(Boolean).join(' ') })
  else if (g.deck || g.kernLaeuft) schritte.push({ was: 'fassung', ok: false, text: `${t('fern.grund.deckAlt', { name: r.name })} ${wo}`.trim() })
  schritte.push({ was: 'tmux', ok: !!g.programme.tmux, text: g.programme.tmux ? t('fern.test.tmux', { ort: g.programme.tmux }) : t('fern.test.tmuxFehlt') })
  const da = CLIS.filter((c) => g.programme[c])
  schritte.push({ was: 'clis', ok: da.length ? true : null, text: da.length ? t('fern.test.clis', { liste: da.join(', '), fehlt: CLIS.filter((c) => !g.programme[c]).join(', ') || '—' }) : t('fern.test.keineClis', { liste: CLIS.join(', ') }) })
  if (g.kernLaeuft) schritte.push({ was: 'kern', ok: true, text: t(r.gestartet && r.gestartet === g.kernPid ? 'fern.test.kernEigen' : 'fern.test.kernLaeuft', { pid: g.kernPid ?? '?' }) })
  else if (g.deck) {
    const mitApp = g.deck.art === 'zustand' || /\.app\/Contents\/Resources\/app$/.test(g.deck.ort)
    schritte.push({ was: 'kern', ok: mitApp || !!g.programme.node, text: mitApp || g.programme.node ? t('fern.test.kernStartbar') : t('fern.test.ohneNode') })
  }
  // Signatur der App des Kerns dort (R-95), nur bei macOS dort. Ad hoc ist kein Fehler, aber ein Hinweis: dort gehen mit
  // jedem Neubau die Freigaben verloren. Ein Kern davor sagt nichts dazu: dann „unbekannt“, der Test geht weiter.
  if (g.kernLaeuft && g.system === 'Darwin') schritte.push({ was: 'signatur', ok: g.kernSignatur === 'fest' ? true : null, text: t(`fern.test.signatur.${g.kernSignatur}` as Schluessel) })
  const h = hindernis(g, r, u)
  if (g.kennung && g.kennung === u.eigeneKennung()) schritte.push({ was: 'kennung', ok: false, text: grundText('selbst', { name: r.name }) })
  else if (h?.grund === 'andererRechner') schritte.push({ was: 'kennung', ok: false, text: grundText('andererRechner', { name: r.name }) })
  else if (g.kennung) schritte.push({ was: 'kennung', ok: true, text: t(r.kennung ? 'fern.test.kennungPasst' : 'fern.test.kennungNeu', { kennung: g.kennung.slice(0, 8) }) })
  else schritte.push({ was: 'kennung', ok: g.kernLaeuft ? false : null, text: t(g.kernLaeuft ? 'fern.grund.ohneKennung' : 'fern.test.kennungSpaeter', { name: r.name }) })
  return fertig()
}

export class Fernrechner extends EventEmitter {
  readonly liste = new Rechnerliste()
  private verbindungen = new Map<string, Fernverbindung>()
  private umfeld: Umfeld

  constructor(o: { eigeneKennung: () => string; fassung: string; protokoll?: number; zeiten?: Partial<Zeiten> }) {
    super()
    this.zeiten = { ...ZEITEN, ...o.zeiten }
    this.umfeld = {
      eigeneKennung: o.eigeneKennung, fassung: o.fassung, protokoll: o.protokoll ?? FERN_PROTOKOLL,
      merken: (name, patch) => { try { this.liste.aendern(name, patch) } catch { /* ungültig: nicht merken */ } this.melden() },
    }
  }

  private zeiten: Zeiten
  private ereignisseAn = false

  /** Ereignisse aller Rechner abonnieren, solange hier eine Oberfläche sie braucht. */
  abo(an: boolean): void {
    this.ereignisseAn = an
    for (const v of this.verbindungen.values()) v.abo(an)
  }

  /** Terminalstrom einer Session auf einem Rechner an oder aus. */
  terminal(name: string, sid: string, an: boolean): void {
    if (!this.liste.get(name)) return
    this.verbindung(name).terminal(sid, an)
  }

  /** Alle Terminalströme aus, etwa wenn hier keine Oberfläche mehr verbunden ist. */
  terminalsAus(): void {
    for (const v of this.verbindungen.values()) for (const sid of v.offeneTerminals()) v.terminal(sid, false)
  }

  seitenZiel(name: string): ReturnType<Fernverbindung['seitenZiel']> {
    return this.verbindungen.get(name)?.seitenZiel() ?? null
  }

  /** Namen der Rechner, die gerade verbunden sind. */
  verbunden(): string[] {
    return [...this.verbindungen.values()].filter((v) => v.verbunden).map((v) => v.name)
  }

  /** Verbindet wieder, was beim letzten Lauf verbunden sein sollte. */
  start(): void {
    for (const r of this.liste.alle()) if (r.aktiv) this.verbindung(r.name).start()
  }

  /** Beendet alle Tunnel. Kerne dort laufen weiter. */
  stop(): void {
    for (const v of this.verbindungen.values()) v.stop()
  }

  private verbindung(name: string): Fernverbindung {
    let v = this.verbindungen.get(name)
    if (!v) {
      v = new Fernverbindung(name, () => this.liste.get(name), this.umfeld, this.zeiten)
      v.on('lage', () => this.melden())
      // Ereignisse von dort, noch mit den Kennungen von dort; `weiche.ts` setzt den Rechner davor.
      v.on('ereignis', (ereignis: string, args: unknown[]) => this.emit('ereignis', name, ereignis, args))
      if (this.ereignisseAn) v.abo(true)
      this.verbindungen.set(name, v)
    }
    return v
  }

  private melden(): void {
    this.emit('rechner', this.lage())
  }

  private muss(name: unknown): Rechner {
    const r = typeof name === 'string' ? this.liste.get(name) : undefined
    if (!r) throw new Error(t('fern.unbekannt', { name: String(name ?? ''), liste: this.liste.alle().map((x) => x.name).join(', ') || '—' }))
    return r
  }

  lage(): Lage[] {
    return this.liste.alle().map((r) => {
      const v = this.verbindungen.get(r.name)
      if (v) return v.lage()
      return { name: r.name, ziel: r.ziel, anzeige: r.anzeige, kennung: r.kennung, zustand: 'getrennt', grund: 'aus', meldung: grundText('aus', { name: r.name }), seit: r.seit, orte: { deck: r.deck, zustand: r.zustand, socket: r.socket }, gestartet: !!r.gestartet, aktiv: false }
    })
  }

  neu(ziel: unknown, o: { name?: unknown; deck?: unknown; zustand?: unknown; socket?: unknown } = {}): Rechner {
    const z = zielPruefen(ziel)
    if (!z.ok) throw eingabeFehler('ssh-ziel', z)
    const d = ortPruefen(o.deck)
    if (!d.ok) throw eingabeFehler('--deck', d)
    const zs = ortPruefen(o.zustand)
    if (!zs.ok) throw eingabeFehler('--zustand', zs)
    const s = socketPruefen(o.socket)
    if (!s.ok) throw eingabeFehler('--socket', s)
    const namen = new Set(this.liste.alle().map((r) => r.name))
    let name: string
    if (o.name !== undefined && o.name !== '') {
      name = String(o.name).toLowerCase()
      if (!NAME_MUSTER.test(name)) throw new Error(t('fern.eingabe.name', { name }))
      if (namen.has(name)) throw new Error(t('fern.vergeben', { name }))
    } else {
      const basis = nameAusZiel(z.wert)
      name = basis
      for (let i = 2; namen.has(name); i++) name = `${basis}-${i}`.slice(0, 32)
    }
    const r: Rechner = { name, ziel: z.wert, seit: new Date().toISOString() }
    if (d.wert) r.deck = d.wert
    if (zs.wert) r.zustand = zs.wert
    if (s.wert) r.socket = s.wert
    this.liste.hinzufuegen(r)
    this.melden()
    return r
  }

  /** Ändert die Orte dort; ein leerer Wert setzt die Vorgabe. */
  aendern(name: unknown, patch: { deck?: unknown; zustand?: unknown; socket?: unknown }): Rechner {
    const r = this.muss(name)
    const neu: Partial<Rechner> = {}
    for (const k of ['deck', 'zustand'] as const) {
      if (patch[k] === undefined) continue
      const p = ortPruefen(patch[k])
      if (!p.ok) throw eingabeFehler(`--${k}`, p)
      neu[k] = p.wert || undefined
    }
    if (patch.socket !== undefined) {
      const p = socketPruefen(patch.socket)
      if (!p.ok) throw eingabeFehler('--socket', p)
      neu.socket = p.wert || undefined
    }
    const aus = this.liste.aendern(r.name, neu)!
    this.melden()
    return aus
  }

  async testen(name: unknown): Promise<Testbericht> {
    const r = this.muss(name)
    return bericht(r, await abfragen(r.ziel, skriptWerte(r, 'pruefen')), this.umfeld)
  }

  /**
   * Verbindung herstellen und halten. Wartet, bis sie steht oder ein Hindernis feststeht, und zwar im Ergebnis eines
   * Durchgangs, der jetzt beginnt (oder gerade läuft): ein gestörter Rechner meldete sonst, was der vorige Versuch fand,
   * obwohl dort inzwischen etwas behoben war (R-73). Höchstens `ms`; danach gilt der Stand, wie er ist.
   *
   * `kernNeu`: Meldet der Rechner ein unverträgliches Protokoll, weil dort noch ein älterer Kern läuft, endet dieser zuerst; der
   * Durchgang startet dann einen neuen aus dem Deck dort. Einen Kern, den dieses Deck nicht gestartet hat, beendet das
   * nur mit `auchFremd` (siehe `kernBeenden`).
   */
  async verbinden(name: unknown, o: { kernNeu?: boolean; auchFremd?: boolean } = {}, ms = 90000): Promise<Lage & { alterKern?: number }> {
    const r = this.muss(name)
    const alterKern = o.kernNeu ? await this.kernBeenden(r, o.auchFremd === true) : undefined
    this.liste.aendern(r.name, { aktiv: true })
    const v = this.verbindung(r.name)
    const nr = v.jetzt(alterKern !== undefined)
    const bis = Date.now() + ms
    let l = v.lage()
    while (Date.now() < bis) {
      l = v.lage()
      if ((l.versuch ?? 0) >= nr && l.zustand !== 'verbindet' && !(l.zustand === 'getrennt' && l.grund === 'aus')) break
      await new Promise((ok) => setTimeout(ok, 100))
    }
    return alterKern !== undefined ? { ...l, alterKern } : l
  }

  /**
   * Beendet den Kern dort, wenn sein Protokoll nicht passt und ein neuer aus dem Deck dort das richtige hätte (R-73, R-75).
   * Liefert seine PID, oder nichts, wenn kein Neustart nötig ist (verträglich, kein Kern, anderes Hindernis: das
   * nennt dann der Durchgang). Ein Kern, den dieses Deck nicht gestartet hat, endet nur mit `auchFremd`: Jemand dort
   * (ein Fenster, ein anderes Deck) kann ihn brauchen. Beendet wird er wie bei `trennen --stoppen` mit SIGTERM, und
   * nur, wenn dort noch derselbe Kern läuft wie bei der Prüfung; Sessions dort laufen in tmux weiter.
   */
  private async kernBeenden(r: Rechner, auchFremd: boolean): Promise<number | undefined> {
    const a = await abfragen(r.ziel, skriptWerte(r, 'pruefen'))
    const f = sshFehler(a)
    if (f) throw new Error(grundText(f, { name: r.name }))
    const g = lesen(a)
    const h = hindernis(g, r, this.umfeld)
    if (h?.grund !== 'fassung' || !g.kernLaeuft || !g.kernPid) return undefined
    const art = neustartArt(g, r, this.umfeld.protokoll)
    if (!art) throw new Error(t('fern.kernNeu.deckAnders', { name: r.name, dort: g.fassung || '?', hier: this.umfeld.fassung, pd: g.protokoll ?? '?', ph: this.umfeld.protokoll }))
    if (art === 'fremd' && !auchFremd) throw new Error(t('fern.kernNeu.fremd', { name: r.name, pid: g.kernPid }))
    const b = await abfragen(r.ziel, skriptWerte(r, 'stoppen', g.kernPid))
    const f2 = sshFehler(b)
    if (f2) throw new Error(grundText(f2, { name: r.name }))
    const s = lesen(b)
    if (s.gestoppt === 'nein') throw new Error(t('fern.kernNeu.stopptNicht', { name: r.name, pid: g.kernPid }))
    if (r.gestartet) this.liste.aendern(r.name, { gestartet: undefined })
    this.melden()
    // `fremd` heißt hier: dort läuft inzwischen ein anderer Kern als bei der Prüfung; mit ihm vergleicht der Durchgang.
    return s.gestoppt === 'ja' ? g.kernPid : undefined
  }

  /**
   * Einen Ordner dort als Projekt aufnehmen (R-73). Der Kern dort prüft selbst und streng (`fernOrdner` in
   * `freigabe.ts`); hier nur die Form, damit ein offensichtlich falscher Pfad gar nicht erst hinausgeht.
   */
  async projektAufnehmen(name: unknown, pfad: unknown): Promise<unknown> {
    const r = this.muss(name)
    const p = fernOrdnerForm(pfad)
    if (!p) throw new Error(t('fern.projekt.form'))
    return this.ruf(r.name, 'projektHinzufuegen', [p])
  }

  /**
   * Trennen. Mit `stoppen` endet auch der Kern dort, aber nur, wenn dieses Deck ihn gestartet hat und er noch
   * derselbe ist; ein vorgefundener Kern läuft immer weiter.
   */
  async trennen(name: unknown, o: { stoppen?: boolean } = {}): Promise<{ lage: Lage; kern: 'gestoppt' | 'laeuftWeiter' | 'vorgefunden' | 'keiner' | 'nichtErreichbar' }> {
    const r = this.muss(name)
    this.liste.aendern(r.name, { aktiv: undefined })
    this.verbindungen.get(r.name)?.stop()
    let kern: 'gestoppt' | 'laeuftWeiter' | 'vorgefunden' | 'keiner' | 'nichtErreichbar' = r.gestartet ? 'laeuftWeiter' : 'vorgefunden'
    if (o.stoppen && r.gestartet) {
      const a = await abfragen(r.ziel, skriptWerte(r, 'stoppen', r.gestartet))
      const g = lesen(a)
      if (sshFehler(a)) kern = 'nichtErreichbar'
      else if (g.gestoppt === 'ja') { kern = 'gestoppt'; this.liste.aendern(r.name, { gestartet: undefined }) }
      else if (g.gestoppt === 'fremd') { kern = g.kernLaeuft ? 'vorgefunden' : 'keiner'; this.liste.aendern(r.name, { gestartet: undefined }) }
    }
    this.melden()
    return { lage: this.lage().find((l) => l.name === r.name)!, kern }
  }

  async entfernen(name: unknown, o: { stoppen?: boolean } = {}): Promise<{ kern: Awaited<ReturnType<Fernrechner['trennen']>>['kern'] }> {
    const r = this.muss(name)
    const { kern } = await this.trennen(r.name, o)
    this.verbindungen.delete(r.name)
    this.liste.entfernen(r.name)
    this.melden()
    return { kern }
  }

  /**
   * Aufruf an den Kern dort. Nur über den Kanal `/kern`, nie über das Token der Sessions, und nur Methoden aus der
   * Freigabe (`freigabe.ts`): Der Kern dort prüft dieselbe Liste, hier scheitert ein anderer Name schon vorher.
   */
  ruf(name: unknown, methode: unknown, args: unknown = [], ms?: number): Promise<unknown> {
    const r = this.muss(name)
    if (typeof methode !== 'string' || !(FERN_METHODEN as readonly string[]).includes(methode)) return Promise.reject(new Error(t('fern.methodeNicht', { name: String(methode ?? '') })))
    const v = this.verbindungen.get(r.name)
    if (!v) return Promise.reject(new Error(t('fern.nichtVerbunden', { name: r.name })))
    return v.ruf(methode, Array.isArray(args) ? args : [], ms)
  }

  /** Was der Kanal `/kern` dazu anbietet. */
  methoden(): Methoden {
    return {
      rechnerListe: () => this.lage(),
      rechnerNeu: (ziel: unknown, o?: { name?: unknown; deck?: unknown; zustand?: unknown; socket?: unknown }) => this.neu(ziel, o ?? {}),
      rechnerAendern: (name: unknown, patch?: { deck?: unknown; zustand?: unknown; socket?: unknown }) => this.aendern(name, patch ?? {}),
      rechnerTesten: (name: unknown) => this.testen(name),
      rechnerVerbinden: (name: unknown, o?: { kernNeu?: unknown; auchFremd?: unknown }) => this.verbinden(name, { kernNeu: o?.kernNeu === true, auchFremd: o?.auchFremd === true }),
      rechnerTrennen: (name: unknown, o?: { stoppen?: unknown }) => this.trennen(name, { stoppen: o?.stoppen === true }),
      rechnerEntfernen: (name: unknown, o?: { stoppen?: unknown }) => this.entfernen(name, { stoppen: o?.stoppen === true }),
      rechnerRuf: (name: unknown, methode: unknown, args?: unknown) => this.ruf(name, methode, args),
      rechnerProjekt: (name: unknown, pfad: unknown) => this.projektAufnehmen(name, pfad),
    }
  }
}
