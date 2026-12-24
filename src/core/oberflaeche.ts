/**
 * Was die Oberfläche vom Kern verlangen kann (R-58). Vorher lag diese Tabelle in der Hülle und wurde über
 * den Fensterkanal gerufen; jetzt erreicht die Oberfläche sie über den Kanal des Kerns (`kanal.ts`).
 * Nichts hier braucht Electron: was nur das Fenster kann, bleibt als Fensterfähigkeit in `src/shell/main.ts`.
 *
 * Dazu die Einstellungen der Oberfläche (`oberflaeche.json` im Zustandsordner): Gestaltung, Thema, Terminal,
 * Beschriftung, dazu Zustand wie Layout und Fenster. `lesen` und `einstellen` benutzen der Kern (Methode
 * `einstellen`, R-58) und das Verzeichnis der Einstellungen (`einstellungen.ts`, R-71) gleichermaßen.
 */
import fs from 'fs'
import path from 'path'
import { bildAusDataUrl } from './konnektor'
import * as th from './thema'
import { HOME, ensureDir, readJson, writeJson, writeFileAtomic, stempel, innerhalb } from './basis'
import type { Deck } from './deck'
import type { Mobil } from './mobil'
import * as pk from './protokoll'
import * as sp from './sprache'
import { Silero, Zuhoerer, type HoerMeldung } from './zuhoeren'
import type { NeueRueckmeldung } from './protokoll'
import type { Methoden } from './kanal'
import { rechner } from './rechner'
import { FASSUNG } from './fassung'
import { eigeneSignatur } from './signatur'
import { fernOrdner } from './fern/freigabe'
import { NAME_MUSTER } from './fern/eingabe'
import { t } from '../texte'
import { rechteckAus } from './andocken'

export const OBERFLAECHE = path.join(HOME, 'oberflaeche.json')

/**
 * Was die Oberfläche speichert. Ein neues Feld gehört auch in `FELDER.oberflaeche` in `einstellungen.ts`:
 * entweder mit einem Schlüssel im Verzeichnis oder als Zustand (`null`). Sonst scheitert die Typprüfung.
 */
export interface Oberflaeche {
  /** NeonCipher oder BlueCollar, die schlichte Gestaltung mit einem dunklen und einem hellen Thema (R-54). */
  gestaltung: th.Gestaltung
  /** Nacht, Dämmerung (gedämpfte zweite Nacht), Glut (warme dritte Nacht), Tauchgang (Fenster in Signalgelb, scuba-day; Terminal und Seiten in dunklem Petrol, scuba) oder Tag: night, dusk, ember, scuba-day/scuba, day von NeonCipher. BlueCollar kennt nur dunkel und hell. */
  thema: th.Thema
  /** Die 16 Farben des Terminals: wie das Thema sie setzt, oder bei Rot-Grün-Schwäche unterscheidbar. */
  terminalFarben: th.Palette
  /** Normal oder kompakt für kleine Schirme, in jeder Gestaltung und jedem Thema. */
  dichte: th.Dichte
  letztesProjekt?: string
  /** In der Projektleiste ist die Liste aller Projekte aufgeklappt. */
  alleProjekteOffen?: boolean
  /** Kopfzeile und Leiste über dem Artefakt zeigen Worte neben den Symbolen. Vorgabe: nur Symbole. */
  kopfBeschriftet?: boolean
  leisteBeschriftet?: boolean
  /** Schriftgröße der Terminals in Pixeln. */
  terminalSchrift?: number
  layout: Record<string, unknown>
  fenster?: { width: number; height: number; x?: number; y?: number }
  /** Artefaktbereich als eigenes Fenster (R-81): eingebettet, gelöst oder angedockt, mit Lage und Größe des Fensters. */
  artefaktFenster?: ArtefaktLage
}

/** Wo der Artefaktbereich steht (R-81). `seite` nur angedockt: an welcher Seite des Hauptfensters er hängt. */
export interface ArtefaktLage { zustand: 'eingebettet' | 'geloest' | 'angedockt'; seite?: 'rechts' | 'links' | 'unten' | 'oben'; x?: number; y?: number; width?: number; height?: number }

/** Gemerkte Lage aus der Datei: ohne gültige Lage eingebettet, angedockt ohne Seite gelöst. */
export function artefaktLageAus(x: unknown): ArtefaktLage | undefined {
  if (!x || typeof x !== 'object') return undefined
  const l = x as Partial<ArtefaktLage>
  const r = rechteckAus(l)
  let zustand: ArtefaktLage['zustand'] = l.zustand === 'geloest' || l.zustand === 'angedockt' ? l.zustand : 'eingebettet'
  const seite = l.seite === 'rechts' || l.seite === 'links' || l.seite === 'unten' || l.seite === 'oben' ? l.seite : undefined
  if (!r) zustand = 'eingebettet'
  if (zustand === 'angedockt' && !seite) zustand = 'geloest'
  return { zustand, ...(zustand === 'angedockt' ? { seite } : {}), ...(r ?? {}) }
}

export const SCHRIFT_MIN = 8
export const SCHRIFT_MAX = 28

/** Hält die Schriftgröße der Terminals im lesbaren Bereich; alles andere ist die Vorgabe. */
export function schriftGroesse(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, Math.round(n))) : 13
}

export function lesen(): Oberflaeche {
  const e = readJson<Partial<Oberflaeche>>(OBERFLAECHE, {})
  const gestaltung = th.gestaltungAus(e.gestaltung)
  return { gestaltung, thema: th.themaAus(gestaltung, e.thema), terminalFarben: th.paletteAus(e.terminalFarben), dichte: th.dichteAus(e.dichte), letztesProjekt: e.letztesProjekt, alleProjekteOffen: e.alleProjekteOffen !== false, kopfBeschriftet: e.kopfBeschriftet === true, leisteBeschriftet: e.leisteBeschriftet === true, terminalSchrift: schriftGroesse(e.terminalSchrift), layout: e.layout ?? {}, fenster: e.fenster, artefaktFenster: artefaktLageAus(e.artefaktFenster) }
}

/** Übernimmt einen Teil und schreibt das Ganze; Unbekanntes und Unpassendes fällt auf die Vorgabe zurück. */
export function einstellen(patch: Partial<Oberflaeche>): Oberflaeche {
  const e = { ...lesen(), ...patch }
  e.terminalSchrift = schriftGroesse(e.terminalSchrift)
  e.gestaltung = th.gestaltungAus(e.gestaltung)
  e.thema = th.themaAus(e.gestaltung, e.thema)
  e.terminalFarben = th.paletteAus(e.terminalFarben)
  e.dichte = th.dichteAus(e.dichte)
  writeJson(OBERFLAECHE, e)
  return e
}

/** Die Seiten des Decks lesen die beiden Kennungen aus /lib/texte.js und wählen danach selbst. Gibt zurück, ob das Thema hell ist. */
export function themaSetzen(deck: Deck, e: Oberflaeche): boolean {
  // Im Tauchgang meldet das Fenster dunkel, obwohl es selbst gelb ist: Terminal und Seiten bleiben im dunklen scuba (R-85).
  const s = th.seitenThemen(e.gestaltung, e.thema)
  deck.dunkelThema = s.dunkel
  deck.hellThema = s.hell
  deck.dichte = e.dichte
  return s.hellAktiv
}

export interface OberflaecheKontext {
  deck: Deck
  mobil: Mobil
  fern: sp.Fernbedienung
  /** Ereignis an die verbundene Oberfläche. */
  melden: (name: string, ...args: unknown[]) => void
  /** Ist eine Oberfläche verbunden? Ohne sie wird nicht im Fenster vorgelesen. */
  verbunden: () => boolean
  /** Das Thema hat gewechselt: die Hülle stellt das Fenster hell oder dunkel. */
  themaGesetzt?: (hell: boolean) => void
}

export function kernMethoden(k: OberflaecheKontext): { methoden: Methoden; fernErsatz: Methoden; zuhoeren: Zuhoerer } {
  const { deck, mobil, fern, melden } = k
  const sprache = (): sp.SprachEinstellung => deck.einstellungen.get().sprache ?? {}

  /**
   * Einstellungen des Kerns, wie die Oberfläche sie sieht (`Deck.kernSicht`, ohne Geheimnisse und ohne das Hilfsmodell,
   * das liest sie über `helferLage`), dazu Kennung und Name dieses Rechners (R-60).
   */
  const kern = () => ({ ...deck.kernSicht(), rechner: rechner() })

  // Nebenwirkungen der Einstellungen, gleich ob sie aus dem Dialog oder aus einer Session kommen (R-71): die Seiten
  // des Decks folgen dem Thema, die Hülle stellt das Fenster hell oder dunkel, das Tastenprogramm startet neu.
  deck.on('oberflaeche', (e: Oberflaeche) => { const hell = themaSetzen(deck, e); k.themaGesetzt?.(hell) })
  deck.on('sprache-einstellung', () => fern.start(sprache().bruecke))
  // Der Zugang fürs Handy zieht um, ob der Dialog ihn umstellt oder eine bestätigte Einstellung (`Deck.mobilStellen`).
  deck.mobilAnwenden = () => mobil.anwenden()

  /** Was die Einstellungen zum Zugang fürs Handy zeigen. Die Adresse mit Schlüssel geht nur an das Fenster des Decks. */
  function mobilLage() {
    const e = deck.mobilEinstellung()
    return { an: e.an, port: e.port, adresse: e.adresse, laeuft: mobil.port > 0, fehler: mobil.fehler, link: e.an && e.schluessel ? deck.mobilAdresse(true) : '', benutzt: mobil.letzteBenutzung() }
  }

  /** Zuhören (VO-01): die Oberfläche liefert Ton, hier entstehen daraus Sätze und Befehle. */
  const zuhoeren = new Zuhoerer({ modell: () => Silero.laden(), erkennen: (ton) => sp.erkennenSatz(ton, sprache()), liestVor: sp.liestVor })
  zuhoeren.on('meldung', (m: HoerMeldung) => melden('zuhoeren', m.art === 'text' ? { art: m.art, nr: m.nr, ...sp.satzDeuten(m.text, m.gestoert, sprache()) } : m))

  fern.on('taste', (taste: string) => melden('fernbedienung', (sprache().tasten ?? sp.TASTEN_VORGABE)[taste] ?? null, taste))

  /** Vorlesen im Fenster: dort kennt die Echounterdrückung des Mikrofons die Stimme und zieht sie ab. */
  let vorleseNr = 0
  const vorleseEnde = new Map<number, () => void>()
  sp.abspielenImFenster((ton, fertig) => {
    if (!k.verbunden()) return null
    const nr = ++vorleseNr
    vorleseEnde.set(nr, fertig)
    melden('vorlesen', { nr, ton: new Uint8Array(ton) })
    return () => { vorleseEnde.delete(nr); melden('vorlesen', { nr, aus: true }) }
  })

  const methoden: Methoden = {
    zustand: () => ({
      projekte: deck.projektListe(), clis: deck.clis(), typen: deck.projekte.typen(), basis: deck.basis(), token: deck.seitenToken,
      startfehler: deck.startfehler(), einstellungen: lesen(), wurzeln: deck.projekte.wurzeln(), kern: kern(),
    }),
    // Einstellungen setzt der Kern: dieselben Methoden ruft das Verzeichnis der Einstellungen für Sessions (R-71).
    kernEinstellen: (patch: Parameters<Deck['kernEinstellen']>[0]) => { deck.kernEinstellen(patch); return kern() },
    /** Kennung und Name dieses Rechners (R-60). */
    rechner: () => rechner(),
    /** Wie die App dieses Kerns signiert ist (R-95): `fest`, `adhoc` oder `unbekannt`. Die Einstellungen warnen bei `adhoc`. */
    signatur: () => eigeneSignatur(),
    /** Für einen anderen Rechner (R-62): wer hier ist, in welcher Fassung. */
    fernRechner: () => ({ ...rechner(), fassung: FASSUNG }),
    /** Projekte und Sessions ohne den Rest von `zustand` (der trägt das Token dieses Decks). */
    projekte: () => deck.projektListe(),
    sitzungenListe: (pid?: unknown) => deck.sitzungen.liste(typeof pid === 'string' && pid ? pid : undefined).map((s) => ({ ...s, schlange: deck.sitzungen.schlangenlaenge(s.id) })),
    clis: () => deck.clis(),
    /** Benennt den Rechner (leer: zurück zum Namen des Systems); jede verbundene Oberfläche erfährt es (Ereignis `rechner`). */
    rechnerBenennen: (name: string) => deck.rechnerBenennen(String(name ?? '')),
    // --- Sprache und Fernbedienung (VO) ---
    spracheLage: () => ({ ...sp.lage(sprache()), aktionen: sp.aktionen(), tastenVorgabe: sp.TASTEN_VORGABE, fernFehler: fern.fehler }),
    spracheErkennen: async (ton: Uint8Array) => {
      const text = await sp.erkennen(Buffer.from(ton), sprache())
      return { text, befehl: sp.befehlAus(text, sprache()) }
    },
    zuhoerenAn: async () => {
      const l = sp.lage(sprache())
      if (!l.erkennung) throw new Error(l.fehlt.join(' '))
      await zuhoeren.start()
    },
    zuhoerenAus: () => zuhoeren.stop(),
    zuhoerenTon: (ton: Float32Array) => { if (ton instanceof Float32Array) zuhoeren.ton(ton) },
    sprachEingabe: (sid: string, daten: string, o?: { absenden?: boolean; trotzdem?: boolean }) => deck.sitzungen.sprachEingabe(String(sid), String(daten), { absenden: o?.absenden === true, trotzdem: o?.trotzdem === true }),
    sprechen: (text: string) => (sprache().ausgabe ? sp.sprechen(String(text), sprache()) : false),
    schweigen: () => sp.schweigen(),
    /** Das Fenster hat eine Ansage zu Ende gespielt (oder konnte sie nicht spielen). */
    vorgelesen: (nr: number) => { const f = vorleseEnde.get(Number(nr)); vorleseEnde.delete(Number(nr)); f?.() },
    /** Wohin Sprache gerade geht: nur diese Session darf mit `coop sagen` sprechen. */
    sprachZiel: (sid: unknown) => { deck.sprachSitzung = typeof sid === 'string' && sid ? sid : null },
    /** Probe aus den Einstellungen: spricht auch, wenn das Vorlesen sonst aus ist. */
    sprechProbe: () => sp.sprechen(t('voice.probe'), sprache()),
    spracheEinstellen: (patch: sp.SprachEinstellung) => { deck.spracheEinstellen(patch); return kern() },
    wurzelnSetzen: (w: string[]) => deck.wurzelnSetzen(Array.isArray(w) ? w.map(String) : []),
    /** Laufende Sessions je Projekt: danach ordnet die Projektleiste. */
    laufend: () => {
      const n: Record<string, number> = {}
      for (const s of deck.sitzungen.liste()) if (s.zustand !== 'beendet') n[s.projektId] = (n[s.projektId] ?? 0) + 1
      return n
    },
    /** Für die Hülle (R-59): Thema und Größe des Fensters beim Öffnen, Größe beim Schließen. */
    oberflaeche: () => lesen(),
    fensterSpeichern: (b: { width: number; height: number; x?: number; y?: number }) => {
      const zahl = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : undefined)
      const w = zahl(b?.width)
      const h = zahl(b?.height)
      if (!w || !h) return
      writeJson(OBERFLAECHE, { ...lesen(), fenster: { width: w, height: h, x: zahl(b.x), y: zahl(b.y) } })
    },
    /** Für die Hülle (R-81): wo der Artefaktbereich steht, gelöst oder angedockt mit Lage und Größe seines Fensters. */
    artefaktFensterSpeichern: (l: unknown) => {
      const lage = artefaktLageAus(l)
      if (lage) writeJson(OBERFLAECHE, { ...lesen(), artefaktFenster: lage })
    },
    /** Adresse der Anleitung mit Token, für das Hilfefenster der Hülle. */
    hilfeAdresse: () => deck.mitToken(`${deck.basis()}/hilfe/`),
    einstellen: (patch: Partial<Oberflaeche>) => deck.oberflaecheEinstellen(patch),
    layoutSpeichern: (pid: string, layout: unknown) => {
      const e = lesen()
      e.layout[pid] = layout
      e.letztesProjekt = pid
      writeJson(OBERFLAECHE, e)
    },
    projektOeffnen: async (pid: string) => {
      const p = deck.oeffnen(pid)
      // Ein Werkzeug, dessen Entwicklungs-Heimat anderswo ist (R-74, R-101): hier benutzen. Seine Artefakte stehen da,
      // aus der Kopie hier und nur zum Lesen (der Server liefert sie per GET, jeder schreibende Weg ist gesperrt).
      // Hinweise kommen aus der Ablage im Zustand des Decks; Rückmeldungen gehören der Entwicklung und bleiben dort.
      const nurNutzen = !!deck.heimatSperre(p)
      return {
        projekt: deck.projekte.get(pid) ?? p,
        artefakte: (() => {
          // Was an einem Artefakt aufzuräumen ist (R-88): die Artefaktliste zeigt es neben dem Typ. Aufräumen ändert.
          const vermerk = nurNutzen ? {} : deck.hygieneVermerke(p)
          return deck.projekte.artefakteMitEingebauten(p).map((a) => ({ ...a, adresse: deck.artefaktUrl(p, a), ...(vermerk[a.id] ? { faellig: vermerk[a.id] } : {}) }))
        })(),
        sitzungen: deck.sitzungen.liste(pid).map((s) => ({ ...s, schlange: deck.sitzungen.schlangenlaenge(s.id) })),
        dienste: await deck.dienste(pid),
        hinweise: p.hatCoop ? pk.hinweise(deck.ablage(p)).filter((h) => !h.gesehen) : [],
        rueckmeldungen: p.hatCoop && !nurNutzen ? pk.rueckmeldungen(p.pfad).slice(-30) : [],
        layout: lesen().layout[pid] ?? null,
        ...(nurNutzen ? { nurNutzen: true } : {}),
      }
    },
    projektAendern: (pid: string, patch: object) => deck.projekte.aendern(pid, patch),
    projektSpeichern: (pid: string, o: Parameters<typeof deck.projektSpeichern>[1]) => deck.projektSpeichern(pid, o),
    /** Den Ordner wählt das Fenster (Fensterfähigkeit `projektOrdnerWaehlen`), hier wird er Projekt. */
    projektHinzufuegen: (ordner: string) => (typeof ordner === 'string' && ordner ? deck.projekte.hinzufuegen(ordner) : null),
    vorlagen: () => deck.projekte.vorlagen(),
    projektAusVorlage: (o: Parameters<Deck['projektAusVorlage']>[0]) => deck.projektAusVorlage(o),
    projekteSuchen: () => { deck.projekte.suchen(); return deck.projektListe() },
    /** Aus der Liste nehmen, ohne eine Datei anzufassen (R-82); scheitert mit Meldung, solange Sessions laufen. */
    projektVergessen: (pid: string) => { deck.projektVergessen(String(pid)); return deck.projektListe() },
    /**
     * Favorit und Ausblenden für ein Projekt eines anderen Rechners, wie sie hier gelten (R-82). Bleibt hier: nicht in
     * der Liste für andere Rechner (`fern/freigabe.ts`), und die Weiche reicht sie nicht weiter (kein Weg dafür).
     */
    fernMarken: () => deck.projekte.fernMarken(),
    fernProjektMarkieren: (rechner: unknown, p: unknown, patch: unknown) => {
      const q = p && typeof p === 'object' ? (p as Record<string, unknown>) : {}
      const w = patch && typeof patch === 'object' ? (patch as Record<string, unknown>) : {}
      if (typeof rechner !== 'string' || !NAME_MUSTER.test(rechner) || typeof q.id !== 'string' || !q.id || q.id.length > 200) throw new Error(t('fehler.projektUnbekannt'))
      const kennung = typeof q.kennung === 'string' && /^[a-z0-9][a-z0-9-]{3,63}$/i.test(q.kennung) ? q.kennung : undefined
      return deck.projekte.fernMarkeSetzen(rechner, { id: q.id, kennung, name: typeof q.name === 'string' ? q.name : undefined }, {
        ...(typeof w.favorit === 'boolean' ? { favorit: w.favorit } : {}), ...(typeof w.ausgeblendet === 'boolean' ? { ausgeblendet: w.ausgeblendet } : {}),
      })
    },
    /** Ordner des Projekts im Dateimanager (R-82). Den Pfad nennt der Kern, nicht die Oberfläche. */
    projektZeigen: (pid: string) => deck.projektZeigen(String(pid)),

    sitzungStarten: (o: Parameters<Deck['sitzungStarten']>[0]) => deck.sitzungStarten(o),
    sitzungFortsetzen: (sid: string) => deck.sitzungFortsetzen(sid),
    sitzungBeenden: (sid: string) => deck.sitzungen.beenden(sid),
    sitzungEntfernen: (sid: string) => deck.sitzungen.entfernen(sid),
    sitzungBenennen: (sid: string, name: string) => deck.sitzungBenennen(sid, String(name ?? '')),
    /**
     * Die Oberfläche setzt hier nur die Achtung einer Session (gesehen, also weg). Andere Felder nimmt diese Methode nicht
     * an: `Object.assign` mit einem beliebigen Objekt hätte auch `cliSessionId` (steht beim Fortsetzen hinter `--resume`),
     * `frei` oder `tmux` gesetzt. Sie ist auch für andere Rechner freigegeben (`fern/freigabe.ts`).
     */
    sitzungAendern: (sid: string, patch: unknown) => {
      const p = patch && typeof patch === 'object' ? (patch as Record<string, unknown>) : {}
      if (!Object.hasOwn(p, 'achtung') || (p.achtung !== undefined && p.achtung !== 'fertig' && p.achtung !== 'wartet')) return
      deck.sitzungen.aendern(String(sid), { achtung: p.achtung })
    },
    // --- Terminalstrom: Bildschirm holen, Tasten, Größe ---
    verbinden: (sid: string, cols: number, rows: number) => deck.sitzungen.verbinden(sid, cols, rows),
    eingabe: (sid: string, data: string) => deck.sitzungen.eingabe(String(sid), String(data)),
    groesse: (sid: string, cols: number, rows: number) => deck.sitzungen.groesse(String(sid), Number(cols), Number(rows)),
    jetztZustellen: (sid: string) => deck.sitzungen.jetztZustellen(sid),
    auftragSenden: (sid: string, text: string) => deck.sitzungen.zustellen(sid, text),
    suche: (frage: string, hier?: string) => deck.suche(frage, hier),
    briefingVorschau: (pid: string, s: { titel: string; zweck?: string; roadmap?: { artefakt: string; punkt: string } }) =>
      deck.briefing(deck.projektZumArbeiten(pid), { id: 'vorschau', titel: s.titel || t('sitzung.neu'), zweck: s.zweck, roadmap: s.roadmap }),

    artefaktNeu: (pid: string, o: Parameters<Deck['neuesArtefakt']>[1]) => {
      const p = deck.projekt(pid)
      const a = deck.neuesArtefakt(pid, o)
      return { ...a, adresse: deck.artefaktUrl(p, a) }
    },
    designsysteme: () => deck.designsysteme().map((s) => ({ id: s.id, name: s.name, version: s.version, pfad: s.pfad })),
    designOrdner: () => deck.designOrdner(),
    designOrdnerSetzen: (o: string[]) => { const ordner = deck.designOrdnerSetzen(Array.isArray(o) ? o.map(String) : []); return { ordner, systeme: deck.designsysteme().length } },
    dateiAdresse: (pid: string, rel: string) => deck.dateiUrl(deck.projektZumArbeiten(pid), rel),
    /** Wo der Inhalt eines Projekts abgeschottet liegt (`/u/<Lesekennung>/p/<Projekt>`): die Lesekennung folgt aus dem Token und ist nach einem Neustart eine andere. */
    lesebasis: (pid: string) => deck.fremdUrl(deck.projektZumArbeiten(String(pid)), '').replace(/\/$/, ''),
    /** Wohin ein Pfad aus Terminal oder Adresszeile führt: Markdown und HTML als Seite, alles andere in den Dateibrowser (R-47). `datei.ts:12` meint die Zeile. */
    pfadZiel: (pid: string, pfad: string): { adresse?: string; ref?: string } | null => {
      const p = deck.projektZumArbeiten(pid)
      const finde = (x: string) => { const abs = innerhalb(p.pfad, path.isAbsolute(x) ? path.relative(p.pfad, x) : x); return abs && fs.existsSync(abs) ? abs : null }
      let zeile = ''
      let abs = finde(pfad)
      const m = /^(.+?):(\d+)(?::\d+)?$/.exec(pfad)
      if (!abs && m) { abs = finde(m[1]); zeile = m[2] }
      if (!abs) return null
      const rel = path.relative(p.pfad, abs).split(path.sep).join('/')
      if (fs.statSync(abs).isFile() && /\.(md|markdown|html?)$/i.test(rel) && !zeile) return { adresse: deck.dateiUrl(p, rel) }
      return { ref: rel ? `datei:${rel}${zeile ? `:${zeile}` : ''}` : '' }
    },
    pfadZuAdresse: (pid: string, pfad: string) => {
      const p = deck.projektZumArbeiten(pid)
      const abs = innerhalb(p.pfad, path.isAbsolute(pfad) ? path.relative(p.pfad, pfad) : pfad)
      return abs && fs.existsSync(abs) && fs.statSync(abs).isFile() ? deck.dateiUrl(p, path.relative(p.pfad, abs)) : null
    },

    rueckmeldungVorschau: (_pid: string, n: NeueRueckmeldung) => deck.rueckmeldungVorschau(n),
    /** `bild` ist die Aufnahme der Ansicht, die das Fenster gemacht hat (Fensterfähigkeit `ansichtBild`). */
    rueckmeldungSenden: async (pid: string, n: NeueRueckmeldung, bild: Uint8Array | null, sofort: boolean, seitenBild?: string) => {
      // Ein Bild, das ein angemeldetes Artefakt mitgegeben hat (Konnektor), geht vor die Aufnahme der Ansicht.
      let bildPng: Buffer | undefined = bildAusDataUrl(seitenBild)
      if (!bildPng && bild instanceof Uint8Array && bild.length) bildPng = Buffer.from(bild)
      return deck.rueckmeldungSenden(pid, { ...n, bildPng }, sofort)
    },

    eingang: () => deck.eingang(),
    // Nur über diesen Kanal (Schlüssel der Oberfläche) bestätigt der Mensch heikle Einstellungen (R-71). Andere Rechner
    // bekommen eine eigene Fassung mit `fern` (`fernErsatz` unten), das Handy ruft mit `handy`, Sessions gar nicht.
    frageBeantworten: (pid: string, fid: string, antwort: { option?: string; text?: string }) => deck.frageBeantworten(pid, fid, antwort, 'deck'),
    frageAbraeumen: (pid: string, fid: string) => deck.frageAbraeumen(pid, fid),
    /** Frage zur Heimat (R-63) beantworten. Nur hier, im Fenster dieses Decks; andere Rechner erreichen die Methode nicht. */
    heimatAntworten: (fid: string, ja: boolean) => deck.heimatAntworten(String(fid), ja === true, 'deck'),
    hinweisGesehen: (pid: string, hid: string) => { pk.hinweisGesehen(deck.ablage(deck.projektZumArbeiten(pid)), hid); melden('eingang') },
    anfrageGesehen: (pid: string, aid: string) => deck.anfrageGesehen(pid, aid),
    anfrageZurueckziehen: (pid: string, aid: string) => deck.anfrageZurueckziehen(pid, aid),
    zeigeDatei: (pid: string, rel: string) => { deck.emit('zeigen', { projektId: pid, datei: String(rel) }) },
    // --- Melden über Telegram (CP-13) ---
    telegramLage: () => deck.telegramLage(),
    helferLage: () => deck.helferLage(),
    helferEinstellen: (patch: Parameters<typeof deck.helferEinstellen>[0]) => { deck.helferEinstellen(patch); return deck.helferLage() },
    helferProbe: () => deck.helferProbe(),
    telegramEinstellen: (patch: { an?: boolean; token?: string; chat?: string; tokenLoeschen?: boolean }) => { deck.telegramEinstellen(patch); return deck.telegramLage() },
    telegramProbe: () => deck.telegramProbe(),
    // --- Zugang für Handy und Tablet (CP-12) ---
    mobilLage,
    mobilEinstellen: async (patch: Parameters<Deck['mobilEinstellen']>[0]) => {
      await deck.mobilStellen(patch)
      return mobilLage()
    },

    dienste: (pid: string) => deck.dienste(pid),
    dienstSpeichern: (pid: string, d: { name: string; start: string; url: string }, alt?: string) => deck.dienstSpeichern(pid, d, typeof alt === 'string' ? alt : undefined),
    dienstStarten: (pid: string, name: string, freigeben: boolean, gesehen?: string) => deck.dienstStarten(pid, name, freigeben, typeof gesehen === 'string' ? gesehen : undefined),
    // Verwaltung (R-80). Stoppen, Deaktivieren, Entfernen und die Ausgabe darf auch ein anderer Rechner (`fern/freigabe.ts`).
    dienstNeustarten: (pid: string, name: string, freigeben: boolean, gesehen?: string) => deck.dienstNeustarten(pid, name, freigeben === true, typeof gesehen === 'string' ? gesehen : undefined),
    dienstStoppen: (pid: string, name: string) => deck.dienstStoppen(pid, name),
    dienstAktiv: (pid: string, name: string, an: boolean) => deck.dienstAktiv(pid, name, an === true),
    dienstEntfernen: (pid: string, name: string) => deck.dienstEntfernen(pid, name),
    dienstAusgabe: (pid: string, name: string) => deck.dienstAusgabe(pid, name),

    /** Bild aus der Zwischenablage im Projekt ablegen und den Pfad zurückgeben (QL-04). Gelesen hat es das Fenster (`ablageBild`). */
    ablageBildSpeichern: (pid: string, typ: string, daten: Uint8Array) => {
      if (typeof typ !== 'string' || !typ.startsWith('image/') || !(daten instanceof Uint8Array)) return null
      const endung = typ === 'image/jpeg' ? 'jpg' : typ.split('/')[1].replace(/[^a-z0-9]/g, '') || 'png'
      // Bei einem Werkzeug zum Benutzen (R-101) in der Ablage im Zustand des Decks, nicht in seinem .coop/.
      const ziel = path.join(deck.ablage(deck.projektZumArbeiten(pid)), '.coop', 'ablage', `${stempel()}.${endung}`)
      writeFileAtomic(ziel, Buffer.from(daten))
      return ziel
    },
    /** Hineingezogene Datei: liegt sie schon im Projekt, genügt der Pfad; sonst Kopie in die Ablage (QL-03). */
    ablageDatei: (pid: string, quelle: string) => {
      const p = deck.projektZumArbeiten(pid)
      if (path.resolve(quelle).startsWith(path.resolve(p.pfad) + path.sep)) return quelle
      const ziel = path.join(deck.ablage(p), '.coop', 'ablage', `${stempel()}-${path.basename(quelle)}`)
      ensureDir(path.dirname(ziel))
      fs.copyFileSync(quelle, ziel)
      return ziel
    },
  }
  /**
   * Was ein anderer Rechner (R-62) anders bekommt als die Oberfläche hier: `fern/freigabe.ts` nimmt diese Fassungen
   * statt der gleichnamigen oben. Eine heikle Einstellung (R-71) bestätigt nur der Mensch an diesem Deck; die Frage
   * danach sieht der andere Rechner im Eingang gar nicht, und seine Antwort kommt mit `fern`, die der Kern wie die des
   * Handys abweist.
   */
  const fernErsatz: Methoden = {
    frageBeantworten: (pid: string, fid: string, antwort: { option?: string; text?: string }) => deck.frageBeantworten(String(pid), String(fid), antwort, 'fern'),
    // Fragen zur Heimat (R-63) beantwortet nur der Mensch hier; der andere Rechner sieht sie nicht.
    eingang: () => deck.eingang().filter((e) => !(e.art === 'frage' && e.frage?.einstellung) && e.art !== 'heimat'),
    /**
     * Abgleich der Heimat (R-63): der Kern dort meldet, welche Zuordnungen er mit diesem Rechner kennt oder vorschlägt.
     * Angenommen wird nur, was der Mensch hier ausgelöst oder bestätigt hat (`Deck.heimatAnnehmen`); alles andere
     * wartet als Frage im Eingang hier. Der Absender nennt seine Kennung selbst; prüfen kann dieser Kern sie nicht.
     */
    heimatAbgleich: (absender: unknown, meldungen: unknown) => {
      const a = absender && typeof absender === 'object' ? (absender as { kennung?: unknown; name?: unknown }) : {}
      return deck.heimatAnnehmen({ kennung: String(a.kennung ?? ''), name: typeof a.name === 'string' ? a.name : undefined }, Array.isArray(meldungen) ? meldungen : [])
    },
    /**
     * Ein Ordner hier als Projekt, auf Wunsch eines anderen Rechners (R-73). Nur ein bestehender Ordner, nicht Heimat-,
     * Zustands- oder SSH-Ordner (`fernOrdner`); geschrieben wird nur der Eintrag in der Projektliste, wie im Fenster.
     */
    projektHinzufuegen: (ordner: unknown) => {
      const p = deck.projekte.hinzufuegen(fernOrdner(ordner))
      if (!p) throw new Error(t('fern.projekt.fehlt', { pfad: String(ordner) }))
      return p
    },
  }
  return { methoden, fernErsatz, zuhoeren }
}
