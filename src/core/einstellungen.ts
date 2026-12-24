/**
 * Verzeichnis der Einstellungen (R-71): jede Einstellung des Decks mit Schlüssel in Punktschreibweise, Art,
 * Prüfung und Beschreibung. `coop einstellung …` und das MCP-Tool `coop_einstellung` lesen und setzen darüber.
 *
 * Gesetzt wird mit denselben Methoden des Kerns, die der Einstellungsdialog über die Hülle ruft
 * (`helferEinstellen`, `spracheEinstellen`, `mobilStellen` …). So sind Nebenwirkungen gleich: der Zugang fürs
 * Handy zieht um, das Tastenprogramm startet neu, die Oberfläche wechselt das Thema.
 *
 * Sicherheit:
 * - Geheimes (Token, Schlüssel) wird nie ausgegeben, nur „gesetzt“ oder „leer“. Setzen geht.
 * - Heikel ist, was die Rechte einer Session erweitert, Daten nach außen lenkt oder ein Programm außerhalb jeder
 *   Sandbox starten lässt. Solche Änderungen wirken erst, wenn der Mensch sie im Fenster des Decks bestätigt; bis
 *   dahin liegen sie nur im Speicher des Kerns (`Deck.einstellungOffen`), nie in einer Datei des Projekts.
 * - Jede andere Änderung durch eine Session steht danach als Hinweis im Deck: nichts geschieht still.
 * - Erreichbar ist das nur über `/api/cli` mit dem Token im Kopf, nie mit dem Cookie einer Seite (V10).
 */
import type { Deck, KernEinstellungen, MobilEinstellung } from './deck'
import type { Projekt, ProjektMeta } from './projekte'
import type { Sitzung } from './sitzungen'
import { AKTIONEN, type SprachEinstellung } from './sprache'
import type { TelegramEinstellung } from './telegram'
import type { HelferEinstellung, Quelle } from './helfer'
import { rechner, type RechnerDatei } from './rechner'
import * as th from './thema'
import { SCHRIFT_MIN, SCHRIFT_MAX, type Oberflaeche } from './oberflaeche'
import { t, type Schluessel } from '../texte'
import { NAME_MUSTER } from './fern/eingabe'
import type { AktualisierungEinstellung } from './aktualisierung'

export type Art = 'ja-nein' | 'text' | 'zahl' | 'adresse' | 'auswahl' | 'pfad' | 'liste' | 'tasten'
export type Wert = string | number | boolean | string[] | Record<string, string> | undefined

export interface Kontext { p: Projekt; s?: Sitzung; von: string }

export interface Eintrag {
  schluessel: string
  art: Art
  /** Erlaubte Werte einer Auswahl. */
  werte?: readonly string[]
  /** Bereich einer Zahl, Länge eines Textes. */
  min?: number
  max?: number
  /** Form eines Textes oder einer Adresse, wenn die allgemeine nicht genügt. */
  muster?: RegExp
  /** Wird nie ausgegeben, nur „gesetzt“ oder „leer“. */
  geheim?: boolean
  /** Wirkt erst nach Bestätigung im Deck. Als Funktion: nur für manche Werte (etwa beim Einschalten); `heikelWann` sagt, für welche. */
  heikel?: true | ((neu: Wert, d: Deck) => boolean)
  heikelWann?: Schluessel
  /** Angabe des Projekts in `.coop/project.json`: gilt für das Projekt der Session, nicht für das Deck. */
  projekt?: boolean
  lesen(d: Deck, k: Kontext): Wert
  setzen(d: Deck, wert: Wert, k: Kontext): void | Promise<void>
  /** Prüfung gegen andere Werte desselben Aufrufs; liefert einen Fehler oder `null`. */
  nachpruefen?(wert: Wert, d: Deck, geplant: Map<string, Wert>): string | null
}

/** Eine geprüfte Änderung. `alt` und `neu` sind schon zum Anzeigen, Geheimes maskiert. */
export interface Aenderung { schluessel: string; wert: Wert; alt: string; neu: string }

/** Heikle Änderungen eines Aufrufs, die auf den Klick im Deck warten. */
export interface Ausstehend { projektId: string; sitzung?: string; von: string; aenderungen: Aenderung[]; wartend: boolean }

// --- Hilfen zum Bauen der Einträge ---------------------------------------

const kern = (d: Deck) => d.einstellungen.get()
const sprache = (d: Deck): SprachEinstellung => kern(d).sprache ?? {}
const tele = (d: Deck): TelegramEinstellung => kern(d).telegram ?? {}
const hf = (d: Deck): HelferEinstellung => kern(d).helfer ?? {}
const leerZu = (w: Wert): string => (typeof w === 'string' ? w : '')

/** Eine Einstellung der Sprache: dieselbe Funktion wie „Sprache speichern“ im Dialog, mit allen übrigen Werten, wie sie sind. */
const spracheFeld = <K extends keyof SprachEinstellung>(feld: K, art: Art, lesen: (s: SprachEinstellung) => Wert, extra: Partial<Eintrag> = {}): Eintrag => ({
  schluessel: `sprache.${feld}`, art, ...extra,
  lesen: (d) => lesen(sprache(d)),
  setzen: (d, w) => { d.spracheEinstellen({ ...sprache(d), [feld]: w }) },
})

const oberflaecheFeld = <K extends keyof Oberflaeche>(feld: K, art: Art, extra: Partial<Eintrag> = {}): Eintrag => ({
  schluessel: `oberflaeche.${feld}`, art, ...extra,
  lesen: (d) => d.oberflaeche()[feld] as Wert,
  setzen: (d, w) => { d.oberflaecheEinstellen({ [feld]: w } as Partial<Oberflaeche>) },
})

const gatewayDa = (d: Deck): boolean => !!hf(d).gateway?.url
/** Bekäme eine Quelle außerhalb des eigenen Netzes Auszüge, sobald das Hilfsmodell läuft? Das Gateway oder ein „lokales“ Modell unter fremder Adresse. */
const fremdeQuelle = (d: Deck): boolean => gatewayDa(d) || (!!hf(d).lokal?.url && !imEigenenNetz(hf(d).lokal!.url))

/** Adresse und Modell einer Quelle des Hilfsmodells. Ein leerer Schlüssel entfernt ihn, wie „löschen“ im Kern. */
const quelleFeld = (art: 'lokal' | 'gateway', feld: keyof Quelle, extra: Partial<Eintrag>): Eintrag => ({
  schluessel: `helfer.${art}.${feld}`, art: feld === 'url' ? 'adresse' : 'text', max: 200, ...extra,
  lesen: (d) => hf(d)[art]?.[feld] ?? undefined,
  setzen: (d, w) => {
    const v = leerZu(w)
    d.helferEinstellen({ [art]: feld === 'schluessel' ? (v ? { schluessel: v } : { schluesselLoeschen: true }) : { [feld]: v } })
  },
})

const mobilFeld = (feld: keyof MobilEinstellung, art: Art, patch: (w: Wert) => Parameters<Deck['mobilEinstellen']>[0], extra: Partial<Eintrag> = {}): Eintrag => ({
  schluessel: `mobil.${feld}`, art, heikel: true, ...extra,
  lesen: (d) => (feld === 'an' ? d.mobilEinstellung().an : feld === 'port' ? d.mobilEinstellung().port : feld === 'adresse' ? d.mobilEinstellung().adresse || undefined : d.mobilEinstellung().schluessel || undefined),
  setzen: (d, w) => d.mobilStellen(patch(w)),
})

const projektMeta = <K extends keyof ProjektMeta>(feld: K, art: Art, extra: Partial<Eintrag> = {}): Eintrag => ({
  schluessel: `projekt.${feld}`, art, projekt: true, ...extra,
  lesen: (d, k) => d.projekt(k.p.id).meta[feld] as Wert,
  // Der Kern setzt die Angaben als Ganzes: die übrigen bleiben, wie sie sind.
  setzen: (d, w, k) => { d.projektSpeichern(k.p.id, { meta: { ...d.projekt(k.p.id).meta, [feld]: w } }) },
})

/**
 * Liegt die Adresse im eigenen Netz? Dann bleiben Auszüge der Dateien dort. Nur Adressen in Zahlen und `localhost`
 * zählen: einen Namen (`.local`, `.ts.net`) kann ein Fremder vergeben oder im Netz vortäuschen, er braucht den Klick.
 */
export function imEigenenNetz(url: string): boolean {
  let host: string
  try { host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '') } catch { return false }
  if (host === 'localhost' || host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || host.startsWith('fe80:')) return true
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)?.slice(1).map(Number)
  if (!v4) return false
  const [a, b] = v4
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
}

const PFAD = /^(~\/|\/|[A-Za-z]:[\\/])/

/**
 * Das Verzeichnis. Reihenfolge wie im Dialog. Heikel, mit Grund:
 * - `ohneRueckfragen` (beim Einschalten): Sessions starten ohne Freigabefragen.
 * - `designOrdner`: Dateien darin werden Artefakten ausgeliefert und stehen in Briefings.
 * - `sprache.piper`, `sprache.bruecke`: das Deck startet diese Programme selbst, außerhalb jeder Sandbox einer CLI.
 * - `telegram.*` (Abschalten nicht): Meldungen gehen an diesen Bot und Chat hinaus.
 * - `helfer.gateway.*`: das Gateway bekommt Auszüge der Dateien und kann sie an einen Anbieter geben; das Modell wählt den Anbieter.
 * - `helfer.lokal.url` außerhalb des eigenen Netzes: dann wäre „lokal“ ein fremder Rechner, der die Auszüge bekommt.
 * - `mobil.*` (Abschalten nicht): der Zugang nimmt Dateien und Antworten von außen an; mit dem Schlüssel kommt man hinein.
 * - `projekt.veroeffentlichung` auf `privat`, `projekt.grundregel` aus: dann fällt die Regel „nichts Persönliches im Quelltext“ aus dem Briefing.
 */
export const VERZEICHNIS: readonly Eintrag[] = [
  { schluessel: 'anzeigesprache', art: 'auswahl', werte: ['de', 'en'], lesen: (d) => d.kernSicht().anzeigesprache, setzen: (d, w) => { d.kernEinstellen({ anzeigesprache: String(w) }) } },
  { schluessel: 'ohneRueckfragen', art: 'ja-nein', heikel: (w) => w === true, heikelWann: 'einst.wann.ein', lesen: (d) => kern(d).ohneRueckfragen, setzen: (d, w) => { d.kernEinstellen({ ohneRueckfragen: w === true }) } },
  { schluessel: 'name', art: 'text', max: 80, lesen: (d) => d.kernSicht().name, setzen: (d, w) => { d.kernEinstellen({ name: leerZu(w) }) } },
  // Name dieses Rechners (R-60), wie andere Rechner ihn zeigen. Leer: der Name des Systems. Die Kennung bleibt fest.
  // Die Einträge der anderen Rechner (`rechnerNeu`, `rechnerAendern` …) stehen mit Absicht nicht hier: sie richten
  // eine SSH-Verbindung ein und starten Programme auf einem anderen Rechner. Dafür gibt es `coop rechner …` und den
  // Abschnitt „Rechner“ im Dialog; über `coop einstellung` erreicht eine Session sie nicht.
  { schluessel: 'rechner.name', art: 'text', max: 60, lesen: () => rechner().name, setzen: (d, w) => { d.rechnerBenennen(leerZu(w)) } },
  oberflaecheFeld('gestaltung', 'auswahl', { werte: ['neoncipher', 'bluecollar'] }),
  oberflaecheFeld('thema', 'auswahl', {
    werte: ['dunkel', 'daemmer', 'glut', 'tauchgang', 'hell'],
    nachpruefen: (w, d, geplant) => {
      const g = th.gestaltungAus(geplant.get('oberflaeche.gestaltung') ?? d.oberflaeche().gestaltung)
      return th.themen(g).includes(w as th.Thema) ? null : t('einst.themaNicht', { thema: String(w), gestaltung: g, liste: th.themen(g).join(', ') })
    },
  }),
  oberflaecheFeld('dichte', 'auswahl', { werte: ['normal', 'kompakt', 'auto'] }),
  oberflaecheFeld('terminalFarben', 'auswahl', { werte: ['standard', 'farbsicher'] }),
  oberflaecheFeld('terminalSchrift', 'zahl', { min: SCHRIFT_MIN, max: SCHRIFT_MAX }),
  oberflaecheFeld('kopfBeschriftet', 'ja-nein'),
  oberflaecheFeld('leisteBeschriftet', 'ja-nein'),
  // Ordner für Projekte, die hierher wechseln (R-72): die Vorgabe für den Zielordner; jeder Wechsel zeigt ihn vor dem
  // Klick. Heikel wie die Designordner: dort legt das Deck Ordner an.
  { schluessel: 'heimatOrdner', art: 'pfad', heikel: true, lesen: (d) => kern(d).heimatOrdner, setzen: (d, w) => { d.kernEinstellen({ heimatOrdner: leerZu(w) }) } },
  // Aktualisierung (R-99). Heikel: Die Quelle bringt Code zur Ausführung (gebaut und getauscht wird, was von dort kommt),
  // im Ordner baut das Deck, und die Automatik tauscht die App ohne Klick.
  { schluessel: 'aktualisierung.quelle', art: 'auswahl', werte: ['keine', 'rechner', 'github'], heikel: true, lesen: (d) => d.aktualisierungSicht().quelle ?? 'keine', setzen: (d, w) => { d.aktualisierungEinstellen({ quelle: w }) } },
  { schluessel: 'aktualisierung.rechner', art: 'text', max: 32, muster: NAME_MUSTER, heikel: true, lesen: (d) => d.aktualisierungSicht().rechner, setzen: (d, w) => { d.aktualisierungEinstellen({ rechner: leerZu(w) }) } },
  { schluessel: 'aktualisierung.ordner', art: 'pfad', heikel: true, lesen: (d) => d.aktualisierungSicht().ordner, setzen: (d, w) => { d.aktualisierungEinstellen({ ordner: leerZu(w) }) } },
  { schluessel: 'aktualisierung.automatik', art: 'ja-nein', heikel: (w) => w === true, heikelWann: 'einst.wann.ein', lesen: (d) => d.aktualisierungSicht().automatik === true, setzen: (d, w) => { d.aktualisierungEinstellen({ automatik: w === true }) } },
  { schluessel: 'wurzeln', art: 'liste', lesen: (d) => d.projekte.wurzeln(), setzen: (d, w) => { d.wurzelnSetzen(w as string[]) } },
  { schluessel: 'designOrdner', art: 'liste', heikel: true, lesen: (d) => d.designOrdner(), setzen: (d, w) => { d.designOrdnerSetzen(w as string[]) } },

  spracheFeld('modell', 'pfad', (s) => s.modell),
  spracheFeld('sprache', 'text', (s) => s.sprache, { muster: /^([a-z]{2,3}|auto)$/ }),
  spracheFeld('kurzbefehle', 'ja-nein', (s) => s.kurzbefehle !== false),
  spracheFeld('selbstSenden', 'ja-nein', (s) => !!s.selbstSenden),
  spracheFeld('ausgabe', 'ja-nein', (s) => !!s.ausgabe),
  spracheFeld('sagen', 'auswahl', (s) => s.sagen ?? 'knapp', { werte: ['knapp', 'alles', 'aus'] }),
  spracheFeld('stimme', 'text', (s) => s.stimme, { max: 400 }),
  spracheFeld('piper', 'pfad', (s) => s.piper, { heikel: true }),
  spracheFeld('lautstaerke', 'zahl', (s) => s.lautstaerke ?? 100, { min: 5, max: 150 }),
  spracheFeld('bruecke', 'pfad', (s) => s.bruecke, { heikel: true }),
  spracheFeld('tasten', 'tasten', (s) => s.tasten),

  { schluessel: 'telegram.an', art: 'ja-nein', heikel: (w) => w === true, heikelWann: 'einst.wann.ein', lesen: (d) => !!tele(d).an, setzen: (d, w) => d.telegramEinstellen({ an: w === true }) },
  { schluessel: 'telegram.token', art: 'text', geheim: true, heikel: true, muster: /^\d{5,}:[A-Za-z0-9_-]{20,}$/, lesen: (d) => tele(d).token, setzen: (d, w) => d.telegramEinstellen(leerZu(w) ? { token: leerZu(w) } : { tokenLoeschen: true }) },
  { schluessel: 'telegram.chat', art: 'text', heikel: true, muster: /^-?\d{3,}$|^@[A-Za-z0-9_]{4,}$/, lesen: (d) => tele(d).chat, setzen: (d, w) => d.telegramEinstellen({ chat: leerZu(w) }) },

  // Mit eingetragenem Gateway kann jede dieser drei Änderungen das Gateway zur gefragten Quelle machen: dann heikel.
  // Ein gespeicherter Schlüssel ginge mit einer neuen Adresse an einen anderen Rechner: auch dann.
  { schluessel: 'helfer.an', art: 'ja-nein', heikel: (w, d) => w === true && fremdeQuelle(d), heikelWann: 'einst.wann.einGateway', lesen: (d) => !!hf(d).an, setzen: (d, w) => d.helferEinstellen({ an: w === true }) },
  quelleFeld('lokal', 'url', { heikel: (w, d) => gatewayDa(d) || !!hf(d).lokal?.schluessel || (typeof w === 'string' && !!w && !imEigenenNetz(w)), heikelWann: 'einst.wann.fremdesNetz' }),
  quelleFeld('lokal', 'modell', { heikel: (_w, d) => fremdeQuelle(d), heikelWann: 'einst.wann.gateway' }),
  quelleFeld('lokal', 'schluessel', { geheim: true }),
  quelleFeld('gateway', 'url', { heikel: true }),
  quelleFeld('gateway', 'modell', { heikel: true }),
  quelleFeld('gateway', 'schluessel', { geheim: true, heikel: true }),
  { schluessel: 'helfer.jeLauf', art: 'zahl', min: 0, max: 500, lesen: (d) => d.helferLage().jeLauf, setzen: (d, w) => d.helferEinstellen({ jeLauf: Number(w) }) },

  mobilFeld('an', 'ja-nein', (w) => ({ an: w === true }), { heikel: (w) => w === true, heikelWann: 'einst.wann.ein' }),
  mobilFeld('port', 'zahl', (w) => ({ port: Number(w) }), { min: 1, max: 65535 }),
  mobilFeld('adresse', 'adresse', (w) => ({ adresse: leerZu(w) })),
  // Den Schlüssel denkt sich das Deck selbst aus; eine Session kann nur einen neuen verlangen.
  mobilFeld('schluessel', 'auswahl', () => ({ neuerSchluessel: true }), { werte: ['neu'], geheim: true }),

  { schluessel: 'projekt.name', art: 'text', max: 120, projekt: true, lesen: (d, k) => d.projekt(k.p.id).name, setzen: (d, w, k) => { d.projektSpeichern(k.p.id, { name: leerZu(w) }) } },
  projektMeta('veroeffentlichung', 'auswahl', { werte: ['privat', 'vorbereitet', 'veroeffentlicht'], heikel: (w) => w === 'privat', heikelWann: 'einst.wann.privat' }),
  projektMeta('lizenz', 'text', { max: 60 }),
  projektMeta('ort', 'adresse', { muster: /^https?:\/\/\S+$/i }),
  projektMeta('grundregel', 'ja-nein', { heikel: (w) => w === false, heikelWann: 'einst.wann.aus' }),
]

/**
 * Jedes Feld der Typen, in denen das Deck Einstellungen speichert, mit seinem Schlüssel im Verzeichnis.
 * Kommt ein Feld zu einem dieser Typen dazu, scheitert die Typprüfung hier, bis es eingetragen ist: mit einem
 * Schlüssel (dann verlangt der Test `einstellungen.test.ts` den Eintrag oben) oder mit `null` für Zustand, den
 * kein Dialog setzt. `.*` heißt: die Felder stehen in einem eigenen Abschnitt.
 */
type Felder<T> = { [K in keyof Required<T>]: string | null }

export const FELDER = {
  kern: { ohneRueckfragen: 'ohneRueckfragen', name: 'name', anzeigesprache: 'anzeigesprache', designOrdner: 'designOrdner', heimatOrdner: 'heimatOrdner', aktualisierung: 'aktualisierung.*', sprache: 'sprache.*', mobil: 'mobil.*', telegram: 'telegram.*', helfer: 'helfer.*' } satisfies Felder<KernEinstellungen>,
  sprache: { modell: 'sprache.modell', sprache: 'sprache.sprache', ausgabe: 'sprache.ausgabe', sagen: 'sprache.sagen', stimme: 'sprache.stimme', piper: 'sprache.piper', lautstaerke: 'sprache.lautstaerke', bruecke: 'sprache.bruecke', tasten: 'sprache.tasten', kurzbefehle: 'sprache.kurzbefehle', selbstSenden: 'sprache.selbstSenden' } satisfies Felder<SprachEinstellung>,
  mobil: { an: 'mobil.an', port: 'mobil.port', adresse: 'mobil.adresse', schluessel: 'mobil.schluessel' } satisfies Felder<MobilEinstellung>,
  telegram: { an: 'telegram.an', token: 'telegram.token', chat: 'telegram.chat' } satisfies Felder<TelegramEinstellung>,
  helfer: { an: 'helfer.an', jeLauf: 'helfer.jeLauf', lokal: 'helfer.lokal.*', gateway: 'helfer.gateway.*' } satisfies Felder<HelferEinstellung>,
  quelle: { url: 'url', modell: 'modell', schluessel: 'schluessel' } satisfies Felder<Quelle>,
  // Die Kennung der Quelle (R-99) steht mit Absicht nicht im Verzeichnis: Sie entsteht nur, wenn Quelle oder Rechner im
  // Fenster gewählt oder dort bestätigt werden (`Deck.aktualisierungEinstellen`); eine Session kann sie weder setzen noch leeren.
  aktualisierung: { quelle: 'aktualisierung.quelle', rechner: 'aktualisierung.rechner', ordner: 'aktualisierung.ordner', automatik: 'aktualisierung.automatik', kennung: null } satisfies Felder<AktualisierungEinstellung>,
  // Letztes Projekt, Aufklappen der Projektliste, Layout und Fenster merkt sich die Oberfläche selbst; kein Dialog setzt sie.
  oberflaeche: { gestaltung: 'oberflaeche.gestaltung', thema: 'oberflaeche.thema', dichte: 'oberflaeche.dichte', terminalFarben: 'oberflaeche.terminalFarben', terminalSchrift: 'oberflaeche.terminalSchrift', kopfBeschriftet: 'oberflaeche.kopfBeschriftet', leisteBeschriftet: 'oberflaeche.leisteBeschriftet', letztesProjekt: null, alleProjekteOffen: null, layout: null, fenster: null, artefaktFenster: null } satisfies Felder<Oberflaeche>,
  projekt: { veroeffentlichung: 'projekt.veroeffentlichung', lizenz: 'projekt.lizenz', ort: 'projekt.ort', grundregel: 'projekt.grundregel' } satisfies Felder<ProjektMeta>,
  // Die Kennung dieses Rechners entsteht einmal und bleibt; das Format gehört der Datei.
  rechner: { format: null, kennung: null, name: 'rechner.name' } satisfies Felder<RechnerDatei>,
  /** Außerhalb dieser Typen: die Projektordner stehen im Register, der Name eines Projekts in `.coop/project.json`. */
  weitere: ['wurzeln', 'projekt.name'],
}

// --- Prüfen, Anzeigen, Finden --------------------------------------------

export function eintrag(schluessel: string): Eintrag | undefined {
  return VERZEICHNIS.find((e) => e.schluessel === schluessel)
}

export const beschreibung = (e: Eintrag): string => t(`einst.k.${e.schluessel}` as Schluessel)

function abstand(a: string, b: string): number {
  const z = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let vorher = z[0]
    z[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = z[j]
      z[j] = Math.min(z[j] + 1, z[j - 1] + 1, vorher + (a[i - 1] === b[j - 1] ? 0 : 1))
      vorher = tmp
    }
  }
  return z[b.length]
}

/** Wörter, unter denen man eine Einstellung sucht, ohne ihren Schlüssel zu kennen. */
const SYNONYME: Record<string, string> = { adresse: 'url', address: 'url', key: 'schluessel', schlüssel: 'schluessel', model: 'modell', theme: 'thema', on: 'an', enabled: 'an' }

/** Die nächstliegenden Schlüssel: gleicher Anfang zählt am meisten, dann der Abstand der Buchstaben. */
export function naechste(schluessel: string, n = 3): string[] {
  const q = schluessel.toLowerCase().split('.').map((x) => SYNONYME[x] ?? x)
  const rang = (k: string) => {
    const c = k.toLowerCase().split('.')
    let gleich = 0
    while (gleich < q.length && gleich < c.length && q[gleich] === c[gleich]) gleich++
    return (k.toLowerCase().includes(q.join('.')) ? -100 : 0) + abstand(q.join('.'), k.toLowerCase()) - gleich * 5
  }
  return VERZEICHNIS.map((e) => e.schluessel).map((k) => ({ k, r: rang(k) })).sort((a, b) => a.r - b.r || a.k.localeCompare(b.k)).slice(0, n).map((x) => x.k)
}

function unbekannt(schluessel: string): string {
  return t('einst.unbekannt', { schluessel, liste: naechste(schluessel).join(', ') })
}

const JA = ['ja', 'yes', 'an', 'on', 'true', '1']
const NEIN = ['nein', 'no', 'aus', 'off', 'false', '0']

/** Prüft einen Wert aus der Kommandozeile und wandelt ihn in die Art der Einstellung. Leer heißt bei Texten, Pfaden und Adressen: entfernen. */
export function pruefen(e: Eintrag, roh: string): { wert: Wert } | { fehler: string } {
  const v = roh.trim()
  const f = (k: Schluessel, w: Record<string, string | number> = {}) => ({ fehler: `${e.schluessel}: ${t(k, { wert: v, ...w })}` })
  if (/[\u0000-\u001f\u007f]/.test(v) && e.art !== 'liste' && e.art !== 'tasten') return f('einst.p.steuerzeichen')
  switch (e.art) {
    case 'ja-nein':
      if (JA.includes(v.toLowerCase())) return { wert: true }
      if (NEIN.includes(v.toLowerCase())) return { wert: false }
      return f('einst.p.janein')
    case 'zahl': {
      if (!/^-?\d+$/.test(v)) return f('einst.p.zahl', { min: e.min ?? 0, max: e.max ?? 0 })
      const n = Number(v)
      if ((e.min !== undefined && n < e.min) || (e.max !== undefined && n > e.max)) return f('einst.p.zahl', { min: e.min ?? 0, max: e.max ?? 0 })
      return { wert: n }
    }
    case 'auswahl':
      return e.werte?.includes(v) ? { wert: v } : f('einst.p.auswahl', { liste: (e.werte ?? []).join(', ') })
    case 'adresse': {
      if (!v) return { wert: undefined }
      if (!(e.muster ?? /^https?:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i).test(v)) return f('einst.p.adresse')
      return { wert: v.replace(/\/+$/, '') || v }
    }
    case 'pfad':
      if (!v) return { wert: undefined }
      return PFAD.test(v) && v.length <= 1000 ? { wert: v } : f('einst.p.pfad')
    case 'text':
      if (!v) return { wert: undefined }
      if (e.max !== undefined && v.length > e.max) return f('einst.p.laenge', { max: e.max })
      if (e.muster && !e.muster.test(v)) return f(e.geheim ? 'einst.p.formGeheim' : 'einst.p.form')
      return { wert: v }
    case 'liste': {
      let liste: unknown
      if (v.startsWith('[')) { try { liste = JSON.parse(v) } catch { return f('einst.p.liste') } } else liste = v.split('\n').map((x) => x.trim()).filter(Boolean)
      if (!Array.isArray(liste) || !liste.every((x) => typeof x === 'string' && PFAD.test(x.trim()) && !/[\u0000-\u001f]/.test(x))) return f('einst.p.liste')
      return { wert: liste.map((x: string) => x.trim()) }
    }
    case 'tasten': {
      if (!v) return { wert: {} }
      let paare: [string, unknown][]
      if (v.startsWith('{')) { try { paare = Object.entries(JSON.parse(v) as object) } catch { return f('einst.p.tasten', { liste: Object.keys(AKTIONEN).join(', ') }) } } else paare = v.split(/[,\n]/).map((x) => x.split('=').map((y) => y.trim()) as [string, string])
      const aus: Record<string, string> = {}
      for (const [k, a] of paare) {
        if (!/^[a-z0-9_-]{1,24}$/i.test(String(k ?? '')) || typeof a !== 'string' || !(a in AKTIONEN)) return f('einst.p.tasten', { liste: Object.keys(AKTIONEN).join(', ') })
        aus[k.toLowerCase()] = a
      }
      return { wert: aus }
    }
  }
}

/** Ein Wert zum Anzeigen. Geheimes nur als „gesetzt“ oder „leer“; Wahrheitswerte als `ja`/`nein`, damit man sie so zurückgeben kann. */
export function anzeigen(e: Eintrag, w: Wert): string {
  if (e.geheim) return t(w === undefined || w === '' ? 'einst.leer' : 'einst.gesetzt')
  if (w === undefined || w === '' || (Array.isArray(w) && !w.length)) return '—'
  if (typeof w === 'boolean') return w ? 'ja' : 'nein'
  if (Array.isArray(w)) return JSON.stringify(w)
  if (typeof w === 'object') return Object.entries(w).map(([k, a]) => `${k}=${a}`).join(', ') || '—'
  return String(w)
}

export function istHeikel(e: Eintrag, w: Wert, d: Deck): boolean {
  return e.heikel === true || (typeof e.heikel === 'function' && e.heikel(w, d))
}

function heikelText(e: Eintrag): string {
  if (!e.heikel) return ''
  return e.heikelWann ? t('einst.heikelWann', { wann: t(e.heikelWann) }) : t('einst.heikelImmer')
}

function zeile(d: Deck, e: Eintrag, k: Kontext): string {
  const marken = [e.geheim ? t('einst.marke.geheim') : '', e.heikel ? heikelText(e) : '', e.projekt ? t('einst.marke.projekt') : ''].filter(Boolean)
  return `${e.schluessel}\t${anzeigen(e, e.lesen(d, k))}\t${beschreibung(e)}${marken.length ? ` [${marken.join('; ')}]` : ''}`
}

function alsJson(d: Deck, e: Eintrag, k: Kontext): object {
  const w = e.lesen(d, k)
  return {
    schluessel: e.schluessel, art: e.art, wert: e.geheim ? anzeigen(e, w) : w ?? null, ...(e.geheim ? { gesetzt: !(w === undefined || w === '') } : {}),
    ...(e.werte ? { werte: e.werte } : {}), ...(e.min !== undefined ? { min: e.min } : {}), ...(e.max !== undefined ? { max: e.max } : {}),
    beschreibung: beschreibung(e), geheim: !!e.geheim, heikel: e.heikel ? heikelText(e) : false, projekt: !!e.projekt,
  }
}

/** Antwortet die Quelle des Hilfsmodells, und was schreibt sie? Dieselbe Probe wie der Knopf im Dialog. */
async function probeHelfer(d: Deck): Promise<string> {
  const r = await d.helferProbe()
  if (!r.art) return t('einst.probe.keine')
  const quelle = t(r.art === 'lokal' ? 'einst.probe.lokal' : 'einst.probe.gateway')
  return r.satz ? t('einst.probe.ok', { quelle, modell: r.modell ?? '', s: (r.ms / 1000).toFixed(1), satz: r.satz }) : t('einst.probe.stumm', { quelle, modell: r.modell ?? '' })
}

/** Setzt, was geprüft ist, der Reihe nach, mit denselben Methoden wie der Dialog. Liefert die Zeile für die Session: nur Schlüssel, keine Werte. */
export async function anwenden(d: Deck, a: Ausstehend): Promise<string> {
  const k: Kontext = { p: d.projekt(a.projektId), s: a.sitzung ? d.sitzungen.get(a.sitzung) : undefined, von: a.von }
  for (const x of a.aenderungen) await eintrag(x.schluessel)!.setzen(d, x.wert, k)
  d.einstellungGeaendert(a.aenderungen.map((x) => x.schluessel))
  return t('einst.uebernommen', { liste: a.aenderungen.map((x) => x.schluessel).join(', ') })
}

const aenderungsZeilen = (a: Ausstehend) => a.aenderungen.map((x) => `${x.schluessel}: ${x.alt} → ${x.neu}`).join('\n')

/** Titel, Text und Optionen der Frage. Sie entstehen immer aus dem Speicher, nie aus der Datei der Frage. */
export function frageText(a: Ausstehend, sitzung: string): { titel: string; text: string; optionen: { id: string; titel: string }[] } {
  return {
    titel: t('einst.frage.titel', { sitzung }),
    text: `${aenderungsZeilen(a)}\n${t('einst.frage.text')}`,
    optionen: [{ id: 'ja', titel: t('einst.frage.ja') }, { id: 'nein', titel: t('einst.frage.nein') }],
  }
}

export interface Wege {
  hinweis(text: string): void
  frage(a: Ausstehend): { id: string; datei: string }
}

/** `coop einstellung liste | zeige <schlüssel> | setze <schlüssel> <wert> … | probe helfer`. */
export async function befehl(d: Deck, k: Kontext, rest: string[], o: { json: boolean; warten: boolean }, wege: Wege): Promise<{ code: number; aus: string; warteAuf?: string }> {
  const ok = (aus: string, warteAuf?: string) => ({ code: 0, aus, warteAuf })
  const [sub = 'liste', ...args] = rest
  if (sub === 'liste') {
    return ok(o.json ? JSON.stringify(VERZEICHNIS.map((e) => alsJson(d, e, k)), null, 2) : VERZEICHNIS.map((e) => zeile(d, e, k)).join('\n'))
  }
  if (sub === 'zeige') {
    const e = eintrag(args[0] ?? '')
    if (!e) throw new Error(args[0] ? unbekannt(args[0]) : t('einst.aufruf'))
    if (o.json) return ok(JSON.stringify(alsJson(d, e, k), null, 2))
    const art = e.werte ? `${e.art}: ${e.werte.join(' | ')}` : e.min !== undefined && e.art === 'zahl' ? `${e.art}: ${e.min}–${e.max}` : e.art
    return ok([`${e.schluessel} = ${anzeigen(e, e.lesen(d, k))}`, beschreibung(e), `${t('einst.art')}: ${art}`, e.geheim ? t('einst.zeige.geheim') : '', e.heikel ? heikelText(e) : '', e.projekt ? t('einst.zeige.projekt', { projekt: k.p.name }) : ''].filter(Boolean).join('\n'))
  }
  if (sub === 'probe') {
    if ((args[0] ?? 'helfer') !== 'helfer') throw new Error(t('einst.probeAufruf'))
    return ok(await probeHelfer(d))
  }
  if (sub !== 'setze') throw new Error(t('einst.aufruf'))
  if (!args.length || args.length % 2) throw new Error(t('einst.setzeAufruf'))

  // Erst alles prüfen, dann setzen: ein Fehler in einem Paar lässt alle unverändert.
  const fehler: string[] = []
  const geplant = new Map<string, Wert>()
  const paare: { e: Eintrag; wert: Wert }[] = []
  for (let i = 0; i < args.length; i += 2) {
    const e = eintrag(args[i])
    if (!e) { fehler.push(unbekannt(args[i])); continue }
    if (geplant.has(e.schluessel)) { fehler.push(t('einst.doppelt', { schluessel: e.schluessel })); continue }
    const r = pruefen(e, args[i + 1])
    if ('fehler' in r) { fehler.push(r.fehler); continue }
    geplant.set(e.schluessel, r.wert)
    paare.push({ e, wert: r.wert })
  }
  for (const { e, wert } of paare) {
    const f = e.nachpruefen?.(wert, d, geplant)
    if (f) fehler.push(`${e.schluessel}: ${f}`)
  }
  if (fehler.length) throw new Error(`${fehler.join('\n')}\n${t('einst.nichtsGeaendert')}`)

  const gleich = (a: Wert, b: Wert) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '')
  const aenderungen: Aenderung[] = []
  const unveraendert: string[] = []
  for (const { e, wert } of paare) {
    const alt = e.lesen(d, k)
    // Geheimes lässt sich nicht vergleichen, ohne es zu lesen: ein neuer Wert gilt immer als Änderung.
    if (!e.geheim && gleich(alt, wert)) { unveraendert.push(e.schluessel); continue }
    aenderungen.push({ schluessel: e.schluessel, wert, alt: anzeigen(e, alt), neu: e.geheim && wert ? t('einst.neuGesetzt') : anzeigen(e, wert) })
  }
  const nichts = unveraendert.length ? t('einst.unveraendert', { liste: unveraendert.join(', ') }) : ''
  if (!aenderungen.length) return ok(nichts || t('einst.nichtsGeaendert'))
  const a: Ausstehend = { projektId: k.p.id, sitzung: k.s?.id, von: k.von, aenderungen, wartend: o.warten }
  // Ist eine Änderung heikel, wartet der ganze Aufruf auf die Bestätigung: sonst gälte etwa `helfer.an ja` schon, bevor die Adresse bestätigt ist.
  const heikle = aenderungen.filter((x) => istHeikel(eintrag(x.schluessel)!, x.wert, d)).map((x) => x.schluessel)
  if (heikle.length) {
    const f = wege.frage(a)
    return ok([t(o.warten ? 'einst.wartetWarten' : 'einst.wartet', { id: f.id, heikel: heikle.join(', '), liste: aenderungen.map((x) => x.schluessel).join(', ') }), nichts].filter(Boolean).join('\n'), o.warten ? f.datei : undefined)
  }
  const aus = await anwenden(d, a)
  wege.hinweis(t('einst.hinweis', { sitzung: k.s?.titel ?? k.von, liste: aenderungsZeilen(a) }))
  return ok([`${aus}\n${aenderungsZeilen(a)}`, nichts].filter(Boolean).join('\n'))
}
