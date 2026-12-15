/**
 * Artefaktbereich als eigenes Fenster (R-81). Ein zweites Fenster lädt dieselbe Oberfläche im Modus „nur Artefakte“
 * (`index.html?modus=artefakte`) und spricht den Kern selbst an. Was es vom Hauptfenster braucht (offenes Projekt,
 * Session im Fokus, Verknüpfungen, Thema) und was das Hauptfenster dort öffnen will (Reiter aus `coop zeigen`, Palette,
 * Terminal), reicht die Hülle hier durch: `ausklinkenSenden` von einem Fenster ans andere.
 *
 * Dazu das magnetische Andocken: Bewegungen beider Fenster gehen durch `nachBewegung` (`src/core/andocken.ts`), das
 * Ergebnis setzt die Hülle. Was sie selbst setzt, merkt sie sich als erwartet; das Ereignis dazu ist kein Zug des
 * Menschen. Lage, Größe und Zustand speichert der Kern (`artefaktFensterSpeichern`, Datei oberflaeche.json).
 *
 * Schutz: Das Fenster entsteht mit denselben Voreinstellungen wie das Hauptfenster (`erzeugen` in main.ts). Partitionen,
 * webRequest-Filter, Cookie-Grenze und die Regeln für eingebettete Ansichten gelten in der Hülle für alle Fenster; das
 * Mikrofon bekommt nur das Hauptfenster.
 */
import { BrowserWindow, screen, type WebContents } from 'electron'
import { abweichung, andockSeite, aufBildschirm, aufteilen, MIN_ARTEFAKTE, MIN_HAUPT, nachBewegung, vereint, type Kopplung, type Rechteck } from '../core/andocken'
import type { ArtefaktLage } from '../core/oberflaeche'

/** Mindestmaß des Hauptfensters, solange der Bereich eingebettet ist (wie beim Öffnen in main.ts). */
const MIN_EINGEBETTET = { width: 980, height: 600 }
/** Ohne `moved` (Linux) gilt eine Bewegung nach dieser Pause als zu Ende. */
const ENDE_MS = 320

/** Welche Fensterfähigkeiten das Artefaktfenster rufen darf; alles andere (Ordnerwahl, Mikrofon …) nur das Hauptfenster. */
export const ARTEFAKT_FAEHIGKEITEN = new Set(['kernZugang', 'kopieren', 'ablageText', 'ansichtBild', 'hilfeFenster', 'externOeffnen'])

export interface ArtefaktfensterAngaben {
  haupt: () => BrowserWindow | null
  /** Neues Fenster mit den Voreinstellungen des Hauptfensters, das `index.html` mit diesen Angaben lädt. */
  erzeugen: (b: Rechteck, query: Record<string, string>) => BrowserWindow
  speichern: (l: ArtefaktLage) => void
  /** Ereignis an ein Fenster (Fensterkanal, `fenster-ereignis`). */
  melden: (w: BrowserWindow, name: string, ...args: unknown[]) => void
}

export class Artefaktfenster {
  fenster: BrowserWindow | null = null
  private kopplung: Kopplung = { zustand: 'geloest' }
  /** Was die Hülle zuletzt selbst gesetzt hat, mit Zeit; das Ereignis dazu ist keine Bewegung des Menschen. */
  private erwartet = new Map<BrowserWindow, { r: Rechteck; bis: number }>()
  /** Lage zuletzt, je Fenster: unterscheidet Verschieben von Größe ändern und hält den Beginn einer Bewegung fest. */
  private zuletzt = new Map<BrowserWindow, Rechteck>()
  /** Die laufende Bewegung des Menschen: welches Fenster, wie beide zu Beginn standen, ob er die Größe ändert. */
  private geste: { w: BrowserWindow; haupt: Rechteck; art: Rechteck; was: 'lage' | 'groesse' } | null = null
  private endeUhr: ReturnType<typeof setTimeout> | null = null
  private merkUhr: ReturnType<typeof setTimeout> | null = null
  /** Letzter Abgleich des Hauptfensters: das Artefaktfenster holt ihn beim Start. */
  private abgleich: unknown = null
  /** Die Reiter beim Lösen, wie sie im Hauptfenster standen; das Artefaktfenster übernimmt sie einmal. */
  private uebergabe: unknown = null
  /** Das Programm endet: das Fenster geht mit, sein Zustand bleibt für den nächsten Start. */
  endet = false
  private beobachtet = new WeakSet<BrowserWindow>()

  constructor(private a: ArtefaktfensterAngaben) {}

  get geloest(): boolean { return !!this.fenster && !this.fenster.isDestroyed() }

  /** Gehört der Absender zum Artefaktfenster? */
  ist(wc: WebContents): boolean { return this.geloest && wc === this.fenster!.webContents }

  /** Beim Start: war der Bereich gelöst, steht sein Fenster wieder dort, wo es war (auf einem Bildschirm, den es noch gibt). */
  wiederherstellen(l: ArtefaktLage | undefined): boolean {
    if (!l || l.zustand === 'eingebettet' || l.width === undefined) return false
    const flaechen = screen.getAllDisplays().map((d) => d.workArea)
    const primaer = screen.getPrimaryDisplay().workArea
    const r = aufBildschirm({ x: l.x!, y: l.y!, width: l.width, height: l.height! }, [primaer, ...flaechen.filter((f) => abweichung(f, primaer) > 0)])
    this.kopplung = l.zustand === 'angedockt' && l.seite ? { zustand: 'angedockt', seite: l.seite } : { zustand: 'geloest' }
    this.oeffnen(r)
    // Angedockt: an das Hauptfenster, wie es jetzt steht.
    const h = this.a.haupt()
    if (h && this.kopplung.zustand === 'angedockt') this.bewegt(h, 'lage', true)
    return true
  }

  /** Lösen: das Hauptfenster wird so schmal wie die Fläche links vom Bereich, daneben steht das Artefaktfenster. */
  loesen(teilung: number): void {
    const h = this.a.haupt()
    if (!h || this.geloest) return
    if (h.isMaximized()) h.unmaximize()
    const aussen = h.getBounds()
    const inhalt = h.getContentBounds()
    // Im Vollbild lässt sich nichts daneben stellen: das Artefaktfenster kommt dann in derselben Größe auf den Bildschirm.
    const voll = h.isFullScreen()
    const { haupt, art } = aufteilen(aussen, inhalt.x - aussen.x, teilung)
    if (!voll) { h.setMinimumSize(MIN_HAUPT.width, MIN_HAUPT.height); this.setzen(h, haupt) }
    this.kopplung = { zustand: 'geloest' }
    this.oeffnen(voll ? { ...art, x: aussen.x + aussen.width - art.width } : art)
    this.merken()
  }

  /**
   * Zurückholen, per Knopf oder durch Schließen des Fensters. Stand es am Hauptfenster, nimmt das Hauptfenster die
   * Fläche beider ein; sonst wird es mindestens so breit wie eingebettet nötig.
   */
  zurueck(): void {
    const w = this.fenster
    const h = this.a.haupt()
    this.fenster = null
    if (h && !h.isDestroyed()) {
      h.setMinimumSize(MIN_EINGEBETTET.width, MIN_EINGEBETTET.height)
      if (w && !w.isDestroyed() && !h.isFullScreen()) {
        const hb = h.getBounds()
        const nah = this.kopplung.zustand === 'angedockt' || andockSeite(hb, w.getBounds(), 2) !== null
        const ziel = nah ? vereint(hb, w.getBounds()) : { ...hb, width: Math.max(hb.width, MIN_EINGEBETTET.width), height: Math.max(hb.height, MIN_EINGEBETTET.height) }
        this.setzen(h, aufBildschirm(ziel, [screen.getDisplayMatching(hb).workArea]))
      }
      this.a.melden(h, 'ausklinken', { geloest: false })
    }
    this.kopplung = { zustand: 'geloest' }
    if (w && !w.isDestroyed()) w.destroy()
    this.a.speichern({ zustand: 'eingebettet' })
  }

  /** Fensterfähigkeiten für das Ausklinken; `von` ist der Absender (Hauptfenster oder Artefaktfenster). */
  methoden(von: WebContents): Record<string, (...args: any[]) => unknown> {
    const h = this.a.haupt()
    const ausHaupt = !!h && von === h.webContents
    return {
      artefakteLoesen: (teilung: unknown, uebergabe?: unknown) => {
        if (!ausHaupt) return
        this.uebergabe = uebergabe && typeof uebergabe === 'object' ? uebergabe : null
        this.loesen(Math.max(0, Number(teilung) || 0))
      },
      artefakteZurueck: () => this.zurueck(),
      /** Das andere Fenster nach vorn holen, auch aus dem Vollbild (eigener Space) und aus dem Dock. */
      fensterWechseln: () => {
        const ziel = ausHaupt ? this.fenster : h
        if (!this.geloest || !ziel || ziel.isDestroyed()) return
        if (ziel.isMinimized()) ziel.restore()
        ziel.show()
        ziel.focus()
      },
      ausklinkenLage: () => ({ geloest: this.geloest, zustand: this.geloest ? this.kopplung.zustand : 'eingebettet' }),
      /** Nachricht ans andere Fenster. Den letzten Abgleich des Hauptfensters bekommt ein neues Artefaktfenster beim Start. */
      ausklinkenSenden: (n: unknown) => {
        if (!n || typeof n !== 'object') return
        if (ausHaupt && (n as { art?: unknown }).art === 'abgleich') this.abgleich = n
        const ziel = ausHaupt ? this.fenster : h
        if (ziel && !ziel.isDestroyed()) this.a.melden(ziel, 'ausklinken-nachricht', n)
      },
      ausklinkenAbgleich: () => this.abgleich,
      ausklinkenUebergabe: () => { const u = this.uebergabe; this.uebergabe = null; return u },
    }
  }

  /** Das Hauptfenster ist zu: das Artefaktfenster geht mit, gemerkt bleibt, wie es stand. */
  hauptZu(): void {
    this.endet = true
    const w = this.fenster
    this.fenster = null
    if (w && !w.isDestroyed()) w.destroy()
  }

  /** Bewegungen des Hauptfensters beobachten; einmal nach dessen Öffnen. */
  hauptBeobachten(h: BrowserWindow): void {
    this.beobachten(h)
    h.on('closed', () => this.hauptZu())
  }

  private oeffnen(r: Rechteck): void {
    const w = this.a.erzeugen(r, { modus: 'artefakte' })
    w.setMinimumSize(MIN_ARTEFAKTE.width, MIN_ARTEFAKTE.height)
    this.fenster = w
    this.beobachten(w)
    // Schließen holt den Bereich zurück, außer das Programm endet gerade.
    w.on('close', () => { if (!this.endet && this.fenster === w) this.zurueck() })
    const h = this.a.haupt()
    if (h) { h.setMinimumSize(MIN_HAUPT.width, MIN_HAUPT.height); this.a.melden(h, 'ausklinken', { geloest: true }) }
    w.webContents.once('did-finish-load', () => this.zustandMelden())
  }

  private beobachten(w: BrowserWindow): void {
    if (this.beobachtet.has(w)) return
    this.beobachtet.add(w)
    this.zuletzt.set(w, w.getBounds())
    const zug = () => {
      if (w.isDestroyed()) return
      const b = w.getBounds()
      const alt = this.zuletzt.get(w) ?? b
      this.zuletzt.set(w, b)
      const h = this.a.haupt()
      const art = this.fenster
      if (!this.geloest || !h || !art || h.isDestroyed()) return
      // Selbst gesetzt: keine Bewegung des Menschen.
      const e = this.erwartet.get(w)
      if (e && Date.now() < e.bis && abweichung(e.r, b) <= 1) return
      const groesse = alt.width !== b.width || alt.height !== b.height
      if (!this.geste || this.geste.w !== w) {
        this.beenden()
        this.geste = { w, haupt: w === h ? alt : h.getBounds(), art: w === art ? alt : art.getBounds(), was: 'lage' }
      }
      if (groesse) this.geste.was = 'groesse'
      this.bewegt(w, this.geste.was, false)
      // Ende der Bewegung: unter macOS kommt `moved`/`resized`, unter Linux nur die Pause.
      if (this.endeUhr) clearTimeout(this.endeUhr)
      this.endeUhr = setTimeout(() => this.beenden(), ENDE_MS)
    }
    w.on('move', zug)
    w.on('resize', zug)
    w.on('moved', () => this.beenden(w))
    w.on('resized', () => this.beenden(w))
  }

  /** Die Bewegung ist zu Ende: jetzt darf ein gelöstes Fenster einrasten. */
  private beenden(w?: BrowserWindow): void {
    const g = this.geste
    if (!g || (w && g.w !== w)) return
    this.geste = null
    if (this.endeUhr) { clearTimeout(this.endeUhr); this.endeUhr = null }
    if (!g.w.isDestroyed()) this.bewegt(g.w, g.was, true, g)
  }

  /** Ein Fenster hat sich bewegt oder seine Größe geändert: die Regel anwenden und setzen, was sie sagt. */
  private bewegt(w: BrowserWindow, was: 'lage' | 'groesse', ende: boolean, vorher?: { haupt: Rechteck; art: Rechteck }): void {
    const h = this.a.haupt()
    const art = this.fenster
    if (!h || !art || h.isDestroyed() || art.isDestroyed()) return
    if (h.isFullScreen() || h.isMinimized() || art.isFullScreen()) return
    const vor = this.kopplung.zustand
    const f = nachBewegung({ kopplung: this.kopplung, wer: w === h ? 'haupt' : 'art', was, ende, haupt: h.getBounds(), art: art.getBounds(), vorher })
    this.kopplung = f.kopplung
    if (f.haupt && abweichung(f.haupt, h.getBounds()) > 0) this.setzen(h, f.haupt)
    if (f.art && abweichung(f.art, art.getBounds()) > 0) this.setzen(art, f.art)
    if (vor !== this.kopplung.zustand) this.zustandMelden()
    this.merken()
  }

  private setzen(w: BrowserWindow, r: Rechteck): void {
    this.erwartet.set(w, { r, bis: Date.now() + 600 })
    w.setBounds(r)
    // Was das System daraus macht (Mindestmaß, Bildschirmrand), gilt als erwartet.
    const b = w.getBounds()
    this.erwartet.set(w, { r: b, bis: Date.now() + 600 })
    this.zuletzt.set(w, b)
  }

  /** Das Artefaktfenster zeigt, ob es angedockt ist. */
  private zustandMelden(): void {
    if (this.geloest) this.a.melden(this.fenster!, 'ausklinken', { geloest: true, zustand: this.kopplung.zustand })
  }

  /** Lage und Zustand kurz nach jeder Änderung an den Kern, wie die Größe des Hauptfensters. */
  private merken(): void {
    if (this.merkUhr) clearTimeout(this.merkUhr)
    this.merkUhr = setTimeout(() => {
      const w = this.fenster
      if (!w || w.isDestroyed()) return
      const k = this.kopplung
      this.a.speichern({ zustand: k.zustand, ...(k.zustand === 'angedockt' ? { seite: k.seite } : {}), ...w.getBounds() })
    }, 400)
  }
}
