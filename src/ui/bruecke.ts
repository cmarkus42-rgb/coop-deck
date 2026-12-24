/** Typen und Zugang zu Kern und Fenster. Die Oberfläche kennt beide nur über diese Brücke. */
import type { KonnektorAngabe, Verknuepfung } from '../core/konnektor'
import { KernVerbindung, type Zugang } from './kern'
import type { HeimatSicht, LeisteMarke } from '../core/heimat-regeln'

export interface ProjektMeta { veroeffentlichung: 'privat' | 'vorbereitet' | 'veroeffentlicht'; lizenz?: string; ort?: string; grundregel: boolean }
export interface WeitererOrdner { pfad: string; rolle: 'lesen' | 'schreiben'; beschreibung?: string; da?: boolean }
export interface Projekt { id: string; pfad: string; name: string; favorit: boolean; ausgeblendet: boolean; zuletzt: number; cli: string; autostart: 'neu' | 'fortsetzen' | 'nein'; hatCoop: boolean; meta: ProjektMeta; ordner: WeitererOrdner[]; ordnerOffen?: boolean; /** Projekt eines anderen Rechners (R-62): sein Name; `getrennt`, solange er nicht verbunden ist. */ rechner?: string; getrennt?: boolean; /** Heimat (R-63): Kennung aus .coop/project.json, Lage, und wie die Leiste das Projekt zeigt. */ kennung?: string; heimat?: HeimatSicht; marke?: LeisteMarke; /** Werkzeug und seine Arbeiten (R-74). */ art?: 'werkzeug'; arbeiten?: string[]; werkzeug?: { id: string; kennung?: string; name?: string } }
export interface Artefakt { id: string; titel: string; typ: string; adresse: string; url?: string; quelle?: string; konnektor?: KonnektorAngabe; /** Aufzuräumen (R-88), ein kurzer Vermerk. */ faellig?: string }
export interface Sitzung { id: string; projektId: string; art: 'cli' | 'terminal' | 'web'; cli: string | null; web?: { vorlage: string; adresse: string }; titel: string; zweck?: string; roadmap?: { artefakt: string; punkt: string }; erstellt: number; aktiv: number; zustand: 'arbeitet' | 'ruhig' | 'wartet' | 'beendet'; achtung?: 'fertig' | 'wartet'; ergebnis?: string; schlange?: number; frei?: boolean; rechner?: string }
export interface Dienst {
  name: string; url: string; start: string; gemeinsam: boolean; zweck: string; hilfe: string; kennung: string; laeuft: boolean; freigegeben: boolean; vonUns: boolean
  /** Ab R-80; ein anderer Rechner mit älterer Fassung schickt sie nicht. */
  aus?: boolean
  zustand?: DienstZustandArt
  fehler?: string
}
export type DienstZustandArt = 'laeuft' | 'startet' | 'steht' | 'fehler' | 'unbestaetigt' | 'aus' | 'aussen'
/** Zustand eines Dienstes, auch von einem Rechner, der ihn noch nicht mitschickt (vor R-80). */
export const dienstZustand = (d: Dienst): DienstZustandArt => d.zustand ?? (d.laeuft ? 'laeuft' : d.aus ? 'aus' : !d.start?.trim() ? 'aussen' : d.freigegeben ? 'steht' : 'unbestaetigt')
export interface Bezug { ref?: string; label?: string; selektor?: string; inhalt?: string; datei?: string; zeile?: number; kontext?: unknown; unsicher: boolean }
export interface Marke { nr: number; art: string; text: string; bezug: Bezug; rect?: { x: number; y: number; w: number; h: number } }
export interface Hinweis { id: string; von: string; artefakt?: string; ref?: string; text: string }
export interface Frage { id: string; titel: string; text?: string; optionen: { id: string; titel: string; beschreibung?: string }[] }
export interface Sprache { modell?: string; sprache?: string; ausgabe?: boolean; stimme?: string; piper?: string; lautstaerke?: number; bruecke?: string; tasten?: Record<string, string>; kurzbefehle?: boolean; selbstSenden?: boolean; sagen?: 'aus' | 'knapp' | 'alles' }
export interface SprachLage { erkennung: boolean; ausgabe: boolean; vorleser: 'piper' | 'system' | null; vorleserFehlt: string | null; stimmen: string[]; fehlt: string[]; modell: string | null; fernbedienung: boolean; aktionen: Record<string, string>; tastenVorgabe: Record<string, string>; fernFehler: string | null }
export interface Befehl { aktion: string; name?: string; rufwort?: true }
export interface HoerMeldung { art: 'beginn' | 'erkennt' | 'verworfen' | 'text' | 'fehler'; nr: number; text?: string; befehl?: Befehl | null }
export interface Treffer { art: 'projekt' | 'sitzung' | 'artefakt' | 'punkt' | 'rueckmeldung' | 'uebergabe'; projektId: string; projekt: string; kennung: string; titel: string; text?: string; artefakt?: string; ref?: string }
export interface Posten { art: 'frage' | 'sitzung' | 'hinweis' | 'schlange' | 'anfrage' | 'lieferung' | 'dienst' | 'heimat'; projektId: string; projekt: string; kennung: string; titel: string; text?: string; zeit: string; frage?: Frage; sitzung?: string; artefakt?: string; ref?: string; rechner?: string }
export interface MobilLage { an: boolean; port: number; adresse: string; laeuft: boolean; fehler: string | null; link: string; /** Letzte Benutzung mit gültigem Schlüssel (R-92). */ benutzt: { zeit: string; geraet: string } | null }
export interface TelegramLage { an: boolean; tokenDa: boolean; tokenGueltig: boolean; chat: string; bereit: boolean }
export interface Cli { id: string; name: string; da: boolean; fortsetzenGenau: boolean }
export interface Typ { id: string; name: string; zweck: string }
export interface Raum { projekt: Projekt; artefakte: Artefakt[]; sitzungen: Sitzung[]; dienste: Dienst[]; hinweise: Hinweis[]; layout: Layout | null; rechner?: string; /** Werkzeug, dessen Entwicklungs-Heimat anderswo ist (R-74): hier benutzen, auch mit Sessions; Artefakte nur lesen (R-101). */ nurNutzen?: boolean }
export interface Layout { reiter: { art: string; id?: string; adresse?: string; titel?: string }[]; /** Früher der Schlüssel des vorderen Reiters; gelesen wird er noch, geschrieben `aktivNr`. */ aktiv?: string; aktivNr?: number; teilung?: number; sicht?: Sicht; leisteZu?: boolean; verknuepfungen?: Record<string, Verknuepfung> }
export type Sicht = 'beide' | 'links' | 'rechts'
/** Ein anderer Rechner, wie die Projektleiste ihn zeigt (`projekteAlle`, Ereignis `fernrechner`). */
export interface FernLage {
  name: string; anzeige?: string; kennung?: string; zustand: 'getrennt' | 'verbindet' | 'verbunden' | 'gestoert'
  /** Hilft ein Neustart des Kerns dort gegen eine andere Fassung (R-73), und hat dieses Deck ihn gestartet? */
  neustart?: 'eigen' | 'fremd'
  gefunden?: { pid?: number }
  /** Fassung hier und dort, solange verbunden (R-75); verschieden heißt: verträglich, aber nicht derselbe Stand. */
  fassung?: { hier: string; dort: string }
}
/** Wo die Seiten eines verbundenen Rechners hier ankommen, mit dem Schlüssel dafür (`fernSeiten`). */
export interface FernSeiten { name: string; basis: string; token: string }
export interface Zustand { projekte: Projekt[]; clis: Cli[]; typen: Typ[]; basis: string; token: string; startfehler: string[]; einstellungen: { gestaltung: 'neoncipher' | 'bluecollar'; thema: 'dunkel' | 'daemmer' | 'glut' | 'tauchgang' | 'hell'; terminalFarben: 'standard' | 'farbsicher'; dichte?: 'normal' | 'kompakt' | 'auto'; letztesProjekt?: string; alleProjekteOffen?: boolean; kopfBeschriftet?: boolean; leisteBeschriftet?: boolean; terminalSchrift?: number }; kern: { ohneRueckfragen: boolean; name: string; sprache?: Sprache; anzeigesprache: 'de' | 'en'; rechner: { kennung: string; name: string }; heimatOrdner?: string }; wurzeln: string[] }

/** Was nur das Fenster kann; geht über den Fensterkanal der Hülle (`src/shell/preload.ts`). */
interface FensterKanal {
  ruf(name: string, ...args: unknown[]): Promise<unknown>
  bei(fn: (name: string, ...args: any[]) => void): void
  pfadVon(datei: File): string
}

const fensterKanal = (window as unknown as { fenster: FensterKanal }).fenster

/** Der Kern: Aufrufe, Ereignisse und Terminalstrom über seinen eigenen Kanal (R-58). */
export const kern = new KernVerbindung(() => fensterKanal.ruf('kernZugang') as Promise<Zugang | null>)
kern.start()

/** Aufruf beim Kern. */
export function ruf<T>(name: string, ...args: unknown[]): Promise<T> {
  return kern.ruf<T>(name, ...args)
}

/** Fensterfähigkeit: Dialog, Zwischenablage, Mikrofon, Aufnahme einer Ansicht, Hilfefenster … */
export function fenster<T>(name: string, ...args: unknown[]): Promise<T> {
  return fensterKanal.ruf(name, ...args) as Promise<T>
}

/** Tasten und Größe gehen ohne Antwort an den Kern; Ereignisse kommen vom Kern und vom Fenster. */
export const deck = {
  eingabe: (sid: string, data: string) => kern.senden('eingabe', sid, data),
  groesse: (sid: string, cols: number, rows: number) => kern.senden('groesse', sid, cols, rows),
  bei: (fn: (name: string, ...args: any[]) => void) => { kern.bei(fn); fensterKanal.bei(fn) },
  pfadVon: (datei: File) => fensterKanal.pfadVon(datei),
}

// Für Skripte über das Debug-Protokoll (Bildschirmfotos, Proben): dieselben Wege wie die Oberfläche.
;(window as unknown as { kern: unknown }).kern = { ruf, fenster, eingabe: deck.eingabe }
