/**
 * Was ein anderer Rechner hier darf (R-62): die Seite B der Fernverbindung.
 *
 * Ein Kern A, der sich durch den Tunnel anmeldet, kommt mit dem Fernschlüssel (`fern-zugang.json`), nicht mit dem
 * Schlüssel der Oberfläche. Der Kanal erkennt ihn daran und gibt ihm nur diese Liste, ausdrücklich, Name für Name:
 * Projekte und Sessions bedienen, Terminal, Artefakte, Fragen und Hinweise, der Eingang, einen bestehenden Ordner als
 * Projekt aufnehmen (R-73, nur in eigener, strengerer Fassung). Nicht darunter, mit Absicht:
 * `zustand` (trägt das Token dieses Decks), alle Einstellungen, Telegram, Handy-Zugang, Hilfsmodell, Sprache und
 * Zuhören, Dienste starten oder ändern (R-80: Anhalten, Deaktivieren, Entfernen und ihre Ausgabe ja), Ablage aus Pfaden, Fensterfähigkeiten, `huelle` und die Rechner dieses Decks selbst.
 * Fragen beantworten darf A, aber nicht die nach einer heiklen Einstellung (R-71): die sieht A nicht, und eine Antwort
 * von A kommt als `fern` an, die der Kern dafür abweist (`fernErsatz` in `oberflaeche.ts`).
 * Damit kann A über diesen Weg weder Einstellungen noch Schlüssel von B lesen oder setzen, noch über B einen dritten
 * Rechner erreichen.
 *
 * Umgekehrt ruft B nie etwas bei A: A liest aus der Verbindung nur Antworten und Ereignisse (`verbindung.ts`).
 * Aufrufe gehen in eine Richtung. Sollen beide einander bedienen, trägt der Mensch jeden beim anderen ein; dann gibt
 * es zwei Verbindungen, jede mit eigenem Schlüssel.
 *
 * Ereignisse und Terminalstrom gehen an A nur, wenn A sie abonniert: `fernAbo` für die Ereignisse der Liste unten,
 * `fernTerminal` je Session für ihre Ausgabe. Staut sich die Ausgabe an einer langsamen Verbindung, verwirft der
 * Kanal sie für die abonnierten Sessions und meldet nach dem Abfluss `neu-verbunden`: A holt dann den Bildschirm neu,
 * wie eine Oberfläche nach einer verlorenen Anbindung.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Methoden } from '../kanal'
import { HOME } from '../basis'
import { t } from '../../texte'

/** Methoden der Oberfläche, die ein anderer Rechner rufen darf. Alles andere gilt dort als unbekannt. */
export const FERN_METHODEN = [
  // Lesen
  'fernRechner', 'projekte', 'laufend', 'sitzungenListe', 'eingang', 'clis', 'projektOeffnen', 'dienste', 'suche',
  'dateiAdresse', 'pfadZiel', 'pfadZuAdresse', 'briefingVorschau', 'rueckmeldungVorschau',
  // Sessions
  'sitzungStarten', 'sitzungFortsetzen', 'sitzungBeenden', 'sitzungEntfernen', 'sitzungBenennen',
  'verbinden', 'eingabe', 'groesse', 'jetztZustellen', 'auftragSenden',
  // Beide wirken nur auf die eine Session: `sprachEingabe` ist `eingabe` mit der Prüfung, ob sie gerade annimmt (keine
  // Freigabe offen, nicht beendet); `sitzungAendern` setzt nur ihre Achtung (`oberflaeche.ts` nimmt kein anderes Feld an).
  'sprachEingabe', 'sitzungAendern',
  // Artefakte, Rückmeldung, Eingang
  'artefaktNeu', 'rueckmeldungSenden', 'frageBeantworten', 'frageAbraeumen', 'hinweisGesehen', 'anfrageGesehen',
  // Heimat (R-63): nur der Abgleich, als eigene Fassung (`fernErsatz`). Festlegen und Bestätigen gibt es nur im Fenster.
  'heimatAbgleich',
  // Heimat wechseln (R-72), nur als eigene Fassungen (`fern/wechsel.ts`, `fernMethoden`). Jede wirkt nur auf einen Wechsel,
  // dem der Mensch hier im Fenster zugestimmt hat, und nur in seinem Stand: Abgleich, Verzeichnis und Blöcke lesen,
  // abgeben (Quelle); Nebenordner anlegen, Blöcke schreiben, prüfen, annehmen (Ziel); abbrechen. Auslösen, Zustimmen,
  // Zurücknehmen und Sichern gibt es nur im Fenster hier (`wechselStarten` … stehen nicht in dieser Liste).
  'wechselAbgleich', 'wechselManifest', 'wechselLesen', 'wechselUebergeben',
  'wechselBeginnen', 'wechselSchreiben', 'wechselPruefen', 'wechselAnnehmen', 'wechselAbbrechen',
  // Ob hier gerade ein Fenster des Decks offen ist (R-72): Zustimmungen gibt es nur im Fenster (V14). Der Rechner, der
  // auf eine Zustimmung hier wartet, sagt damit seinem Menschen, dass sie hier wartet. Nur ja oder nein; nichts darüber,
  // was das Fenster zeigt.
  'fensterOffen',
  // Einen Ordner hier als Projekt aufnehmen (R-73), nur als eigene Fassung (`fernOrdner` unten). Warum das hinein darf:
  // - Es schreibt nichts außer dem Eintrag in der Projektliste im Zustandsordner. Kein Ordner entsteht, `.coop/` nicht,
  //   keine Datei im Ordner; es nimmt nur auf, was hier schon ein Ordner ist.
  // - Es öffnet nichts, was A nicht schon hat: Wer sich per SSH anmelden kann, um diese Verbindung aufzubauen, hat hier
  //   ohnehin eine Shell, und über Sessions in einem bestehenden Projekt tippt A schon heute in ein Terminal hier.
  // - Es ändert keine Heimat (R-63, V14): Ein Projekt ohne Festlegung ist dort beheimatet, wo es liegt, wie wenn der
  //   Mensch hier den Ordner im Fenster hinzufügt. Liegt es auch bei A, zeigt die Projektleiste das an; festlegen geht
  //   weiter nur mit Zustimmung an beiden Fenstern. Ist eine Heimat anderswo festgelegt, verweigert dieser Kern das
  //   Projekt wie bisher.
  // - Was über die Seiten eines Projekts lesbar würde, schränkt `fernOrdner` ein: nicht das Heimatverzeichnis oder ein
  //   Ordner darüber, nicht der Zustandsordner dieses Decks (er trägt die Schlüssel), nichts in `~/.ssh`.
  'projektHinzufuegen',
  // Dienste eines Projekts dort verwalten (R-80): ansehen, was sie zuletzt ausgaben, anhalten, deaktivieren, aktivieren
  // und entfernen. Warum das hinein darf, und warum nur das:
  // - Nichts davon startet etwas oder ändert einen Befehl. Starten, Neustarten und Bearbeiten (`dienstStarten`,
  //   `dienstNeustarten`, `dienstSpeichern`) bleiben dem Fenster dieses Rechners vorbehalten: ein Befehl läuft hier
  //   nur nach Bestätigung hier (R-7).
  // - Aktivieren startet nichts: ein aktiver Dienst startet erst, wenn das Fenster hier das Projekt öffnet, und nur,
  //   wenn er hier bestätigt ist.
  // - Anhalten trifft nur Prozesse, die dieser Kern selbst gestartet hat. Entfernen schreibt nur `.coop/project.json`
  //   des Projekts, das A ohnehin bedient (über eine Session tippt A dort schon in ein Terminal), und nur an dessen
  //   Heimat. Deaktivieren und Aktivieren gelten seit R-74 je Rechner: sie schreiben den Zustand dieses Rechners
  //   (`dienstSchaltung` im Register), also schaltet A den Dienst hier, nicht bei sich.
  // - Die Ausgabe ist das Ende der Protokolldatei des Dienstes, als reiner Text; kein Pfad, kein anderer Inhalt des
  //   Zustandsordners.
  'dienstAusgabe', 'dienstStoppen', 'dienstAktiv', 'dienstEntfernen',
  // Aktualisierung (R-99), nur als eigene Fassungen (`aktualisierung.ts`, `fernMethoden`). Ein Rechner, der diesem als
  // Quelle folgt, liest hier, aus welchem Commit die laufende App stammt, und holt genau diesen Commit als `git bundle`.
  // Warum das hinein darf: Es schreibt hier nichts außer einer vorübergehenden Datei im Zustandsordner und einem eigenen
  // Verweis im Repository, den es gleich wieder löscht. Herausgegeben wird nur, wenn hier der Ordner des Quelltexts
  // gesetzt ist (der Mensch hier hat es so gewollt), und nur der Commit der laufenden App. Wer sich per SSH anmelden
  // kann, um diese Verbindung aufzubauen, könnte das Repository ohnehin lesen.
  'aktualisierungStand', 'aktualisierungBuendel', 'aktualisierungLesen',
] as const

/**
 * Diese Methoden gibt es für einen anderen Rechner nur in ihrer eigenen Fassung aus `fernErsatz`, nie in der der
 * Oberfläche: Fehlt der Ersatz, fehlt die Methode.
 */
export const NUR_ALS_ERSATZ: readonly FernMethode[] = [
  'heimatAbgleich', 'projektHinzufuegen',
  // R-72: `wechselAbbrechen` gibt es auch für die Oberfläche, mit anderer Bedeutung (der Mensch hier bricht ab).
  'wechselAbgleich', 'wechselManifest', 'wechselLesen', 'wechselUebergeben',
  'wechselBeginnen', 'wechselSchreiben', 'wechselPruefen', 'wechselAnnehmen', 'wechselAbbrechen', 'fensterOffen',
  'aktualisierungStand', 'aktualisierungBuendel', 'aktualisierungLesen',
]

export type FernMethode = typeof FERN_METHODEN[number]

/** Form eines Ordners dort, wie ihn ein anderer Rechner nennt: absolut oder unter `~/`, ohne Steuerzeichen. */
export function fernOrdnerForm(roh: unknown): string | null {
  const o = typeof roh === 'string' ? roh.trim() : ''
  // eslint-disable-next-line no-control-regex
  if (!o || o.length > 4096 || /[\x00-\x1f\x7f]/.test(o)) return null
  if (!o.startsWith('/') && o !== '~' && !o.startsWith('~/')) return null
  return o
}

const real = (p: string): string => { try { return fs.realpathSync(p) } catch { return path.resolve(p) } }
const inOderGleich = (innen: string, aussen: string) => innen === aussen || innen.startsWith(aussen.endsWith(path.sep) ? aussen : aussen + path.sep)

/**
 * Ein Ordner, den ein anderer Rechner hier als Projekt aufnehmen will (R-73): nur ein bestehender Ordner, und nicht
 * das Heimatverzeichnis oder ein Ordner darüber, nicht der Zustandsordner (oder darin) und nichts in `~/.ssh`. Geprüft
 * wird am echten Ort (Verweise aufgelöst), aufgenommen der genannte Pfad, wie im Fenster. Liefert den absoluten Pfad
 * oder wirft mit einer Meldung für den Menschen am anderen Rechner.
 */
export function fernOrdner(roh: unknown, o: { heim?: string; zustand?: string } = {}): string {
  const heim = o.heim ?? os.homedir()
  const form = fernOrdnerForm(roh)
  if (!form) throw new Error(t('fern.projekt.form'))
  const abs = path.resolve(form === '~' ? heim : form.startsWith('~/') ? path.join(heim, form.slice(2)) : form)
  let echt: string
  try { echt = fs.realpathSync(abs) } catch { throw new Error(t('fern.projekt.fehlt', { pfad: abs })) }
  if (!fs.statSync(echt).isDirectory()) throw new Error(t('fern.projekt.keinOrdner', { pfad: abs }))
  const zustand = real(o.zustand ?? HOME)
  if (inOderGleich(real(heim), echt) || inOderGleich(zustand, echt) || inOderGleich(echt, zustand) || inOderGleich(echt, real(path.join(heim, '.ssh')))) {
    throw new Error(t('fern.projekt.gesperrt', { pfad: abs }))
  }
  return abs
}

/** Ereignisse, die an einen anderen Rechner gehen, wenn er sie abonniert hat. Terminalausgabe hat ihr eigenes Abo. */
export const FERN_EREIGNISSE = ['sitzung', 'schlange', 'eingang', 'dateien', 'zeigen', 'hinweis', 'frage', 'aktion', 'dienste', 'neu-verbunden', 'heimat', 'projekte'] as const

/** Staut sich mehr als das an einer Fernverbindung, fällt Terminalausgabe weg, bis sie abgeflossen ist. */
export const FERN_STAU = 1024 * 1024

/**
 * Nur die freigegebenen Methoden, und nur, wenn es sie gibt. `ersatz` nennt eigene Fassungen für andere Rechner, die
 * vor die gleichnamigen der Oberfläche gehen (`fernErsatz` in `oberflaeche.ts`): `frageBeantworten` antwortet dort als
 * `fern` und bestätigt so keine heikle Einstellung (R-71), `eingang` lässt die Fragen danach weg. Auch ein Ersatz gilt
 * nur für einen Namen aus der Liste.
 */
export function fernTabelle(alle: Methoden, ersatz: Methoden = {}): Methoden {
  const aus: Methoden = Object.create(null)
  for (const n of FERN_METHODEN) {
    if (Object.hasOwn(ersatz, n)) aus[n] = ersatz[n]
    else if (Object.hasOwn(alle, n) && !NUR_ALS_ERSATZ.includes(n)) aus[n] = alle[n]
  }
  return aus
}

/** Ereignisse, die ein anderer Rechner nicht sieht, obwohl er sie abonniert hat: die Frage nach einer heiklen Einstellung (R-71). */
export function fernVerborgen(name: string, args: unknown[]): boolean {
  if (name !== 'frage') return false
  const f = args[1] as { einstellung?: unknown } | null | undefined
  return !!f && typeof f === 'object' && f.einstellung === true
}
