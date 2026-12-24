/**
 * Der Kern als eigener Prozess (R-59): Projekte, Sessions, Server, Kanal der Oberfläche, Zugang fürs Handy,
 * Telegram, Hooks der CLIs und gemeinsame Dienste laufen hier, mit oder ohne Fenster. Das Fenster verbindet
 * sich über den Kanal (`kanal.ts`) und startet den Kern, wenn keiner läuft (`kernlauf.ts`).
 *
 * Kein Modul hier importiert Electron; ein Test prüft das am Bündel. So läuft der Kern auch unter Linux
 * ohne Fenster mit einem gewöhnlichen Node.
 */
import { execFileSync } from 'child_process'
import { APP_ROOT, HOME, VERBINDUNG, readJson, setzeSystemsprache } from './basis'
import { Deck, type BildAuftrag } from './deck'
import { cliZugangSchreiben, serverStarten } from './server'
import { buendelOeffnen, eigenesBuendel, wacheStarten } from './fenstersperre'
import { kanalAnbinden, type Kanal } from './kanal'
import { lesen as oberflaecheLesen, kernMethoden, themaSetzen } from './oberflaeche'
import { editorSetzen, papierkorbSetzen, zeigerSetzen } from './dateien'
import { Mobil } from './mobil'
import * as sp from './sprache'
import { FASSUNG } from './fassung'
import { FERN_PROTOKOLL } from './fern/protokoll'
import { rechner } from './rechner'
import { KERN_BESETZT, sperreFreigeben, sperreNehmen } from './sperre'
import { fernZugangSchreiben, zugangEntfernen, zugangSchreiben } from './kernlauf'
import { fernTabelle } from './fern/freigabe'
import { weiche } from './fern/weiche'
import { seitenAnfrage, seitenToken } from './fern/seiten'
import crypto from 'crypto'
import { editorBefehl, papierkorbBefehl, systemMitteilung } from './mitteilung'
import { Fernrechner } from './fern'
import { Heimatabgleich } from './fern/heimat'
import { Wechselfahrer } from './fern/wechsel'
import { beweisAntwort, seitenSchluessel } from './fern/beweis'
import { t, sprache as anzeigesprache, type Schluessel } from '../texte'
import { eigeneSignatur, eigeneSignaturSetzen, signaturBestimmen } from './signatur'
import { eigeneHerkunft } from './herkunft'
import { Aktualisierung } from './aktualisierung'
import fs from 'fs'

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
const zeit = () => new Date().toISOString()
const log = (text: string) => console.error(`${zeit()} ${text}`)

/**
 * Sprache des Systems, wenn niemand sie nennt. Aus dem Finder oder von launchd gestartet gibt es keine `LANG`;
 * das Fenster reicht sie in `COOP_DECK_SYSTEMSPRACHE` herein, sonst fragt der Kern unter macOS die Einstellung.
 */
function systemsprache(): string | undefined {
  if (process.env.COOP_DECK_SYSTEMSPRACHE) return process.env.COOP_DECK_SYSTEMSPRACHE
  if (process.platform !== 'darwin') return undefined
  try { return execFileSync('/usr/bin/defaults', ['read', '-g', 'AppleLocale'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).toString().trim() || undefined } catch { return undefined }
}

/** Mitteilung: über die Hülle eines Fensters, wenn eins da ist; sonst mit den Bordmitteln des Systems. */
async function mitteilen(kanal: Kanal, titel: string, text: string): Promise<boolean> {
  if (kanal.fensterDa()) {
    try { return (await kanal.fensterRuf('mitteilung', [titel, text], { ms: 5000, ohneFenster: '' })) !== false } catch { /* weiter mit dem System */ }
  }
  return systemMitteilung(titel, text)
}

/**
 * Ein Deck von vor R-59 trägt seinen Kern im Fenster und kennt die Sperre nicht. Läuft es noch im selben
 * Zustandsordner (beim Tausch der App), antwortet es unter der Adresse aus `verbindung.json`.
 */
async function altesDeck(): Promise<number | null> {
  const v = readJson<{ pid?: number; port?: number; token?: string } | null>(VERBINDUNG, null)
  if (!v?.pid || v.pid === process.pid || !v.port || !v.token) return null
  try { process.kill(v.pid, 0) } catch { return null }
  try {
    const r = await fetch(`http://127.0.0.1:${v.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': v.token }, body: JSON.stringify({ argv: ['hilfe'] }), signal: AbortSignal.timeout(1500) })
    return r.ok ? v.pid : null
  } catch {
    return null
  }
}

export async function kernProzess(o: { warten: boolean }): Promise<void> {
  setzeSystemsprache(systemsprache())
  // Was nur dem Start galt, erbt keine Session und kein Dienst: Electron als Node, die gereichte Sprache.
  delete process.env.ELECTRON_RUN_AS_NODE
  delete process.env.COOP_DECK_SYSTEMSPRACHE

  let s = sperreNehmen()
  if (!s.ok) {
    if (!o.warten) {
      console.error(t('kern.besetzt', { pid: s.halter.pid, ordner: HOME }))
      process.exit(KERN_BESETZT)
    }
    // Als Dienst gestartet: nicht enden, sonst startete der Dienst-Starter ihn immer wieder. Er übernimmt,
    // sobald der andere Kern endet.
    log(t('kern.wartet', { pid: s.halter.pid, ordner: HOME }))
    while (!(s = sperreNehmen()).ok) await warte(2000)
  }
  // Die Sperre ist genommen; ein Deck älterer Bauart sähe sie nicht. Solange es läuft, beginnt dieser Kern nicht.
  for (let alt = await altesDeck(); alt; alt = await altesDeck()) {
    if (!o.warten) {
      sperreFreigeben()
      console.error(t('kern.besetzt', { pid: alt, ordner: HOME }))
      process.exit(KERN_BESETZT)
    }
    await warte(2000)
  }
  const seit = zeit()
  log(t('kern.gestartet', { pid: process.pid, fassung: FASSUNG, ordner: HOME }))
  // Wie die App signiert ist (R-95): einmal, nebenher, mit Zeitlimit. Bis es feststeht, gilt `unbekannt`; der Start wartet nicht.
  const signaturBestimmt = signaturBestimmen({ wurzel: APP_ROOT }).then((s) => { eigeneSignaturSetzen(s); return s })

  const deck = new Deck()
  const mobil = new Mobil(deck)
  const fern = new sp.Fernbedienung()
  const sprache = (): sp.SprachEinstellung => deck.einstellungen.get().sprache ?? {}
  await deck.start()
  // Die Seiten des Decks folgen dem Thema der Oberfläche, auch wenn gerade kein Fenster offen ist.
  themaSetzen(deck, oberflaecheLesen())
  const server = await serverStarten(deck)
  let kern: ReturnType<typeof kernMethoden> | null = null
  // Andere Rechner über SSH (R-61): ihre Aufrufe stehen neben denen der Oberfläche.
  const ferne = new Fernrechner({ eigeneKennung: () => rechner().kennung, fassung: FASSUNG })
  // Heimat der Projekte (R-63): Festlegen und Abgleich mit den anderen Rechnern. Ohne andere Rechner ändert das nichts.
  const heimat = new Heimatabgleich(deck, ferne)
  deck.heimatWeg = heimat
  // Heimat wechseln (R-72): Kopie über dieselbe Verbindung, Zustimmung an beiden Rechnern.
  const wechsel = new Wechselfahrer(deck, ferne)
  // Aktualisierung (R-99): nach Updates sehen, holen, bauen, tauschen. Die Quelle ist ein anderer Rechner über dieselbe Verbindung.
  const aktualisierung = new Aktualisierung({
    einstellung: () => deck.aktualisierungSicht(),
    mitteilen: (titel, text) => { void deck.mitteilen(titel, text) },
    oberflaeche: () => kanal.verbunden(),
    huelle: () => kanal.fensterDa(),
    fensterBeenden: async () => { await kanal.fensterRuf('beenden', [], { ms: 5000, ohneFenster: '' }) },
  }, ferne)
  deck.aktualisierungWeg = aktualisierung
  // Die Quelle bindet sich an die Kennung, die die Liste der Rechner für diesen Namen kennt (R-60, bei jedem Verbinden geprüft).
  deck.aktualisierungKennungVon = (name) => ferne.lage().find((l) => l.name === name)?.kennung
  let methoden: ReturnType<typeof kernMethoden>['methoden'] | null = null
  // Andere Rechner kommen mit eigenem Schlüssel und nur an die freigegebenen Methoden dieses Kerns (R-62), nie an die
  // Rechner dieses Decks: über B erreicht A keinen dritten.
  const fernSchluessel = crypto.randomBytes(32).toString('hex')
  let fernMethoden: ReturnType<typeof fernTabelle> | null = null
  // Die Oberfläche hier erreicht Projekte und Sessions der anderen Rechner über dieselben Methoden (`fern/weiche.ts`).
  const kanal = kanalAnbinden(server, deck, () => (methoden ??= weiche({ ...kern!.methoden, ...ferne.methoden(), ...heimat.methoden(), ...wechsel.methoden(), ...aktualisierung.methoden(),
    aktualisierungEinstellen: (patch: unknown) => { deck.aktualisierungEinstellen(patch && typeof patch === 'object' ? patch : {}); return aktualisierung.lage() } }, {
    ferne, port: () => deck.port, melden: (name, ...a) => kanal.meldenHier(name, ...a), seitenToken: (name) => seitenToken(deck.seitenToken, name),
  }).methoden), { schluessel: fernSchluessel, methoden: () => (fernMethoden ??= fernTabelle(kern!.methoden, { ...kern!.fernErsatz, ...wechsel.fernMethoden(), ...aktualisierung.fernMethoden() })) })
  deck.seitenWeiche = (req, res) => seitenAnfrage({ ferne, port: () => deck.port, token: () => deck.seitenToken }, req, res)
  // Zustimmungen gibt es nur im Fenster (V14): ein anderer Rechner fragt, ob hier eins offen ist (`fensterOffen`).
  wechsel.fensterDa = () => kanal.verbunden()
  // Ereignisse anderer Rechner nur, solange hier eine Oberfläche sie braucht; ohne sie auch kein Terminalstrom.
  kanal.beiOberflaeche((da) => { ferne.abo(da); if (!da) ferne.terminalsAus(); aktualisierung.oberflaecheGeaendert(da) })
  // Lage der Aktualisierung an die Oberfläche: Einstellungen und der Hinweis „Neue Fassung bereit“.
  aktualisierung.on('lage', (l: unknown) => kanal.melden('aktualisierung', l))
  deck.on('einstellungen', (k: string[]) => { if (Array.isArray(k) && k.includes('aktualisierung')) kanal.melden('aktualisierung', aktualisierung.lage()) })
  // Eigener Name: `rechner` meldet Kennung und Namen dieses Rechners (R-60), `fernrechner` die Lage der angebundenen.
  ferne.on('rechner', (lage: unknown) => deck.emit('fernrechner', lage))
  kern = kernMethoden({
    deck, mobil, fern, melden: kanal.melden, verbunden: kanal.verbunden,
    themaGesetzt: (hell) => { kanal.fensterRuf('thema', [hell], { ms: 5000, ohneFenster: '' }).catch(() => undefined) },
  })
  await mobil.anwenden()

  // Was nur ein Fenster kann, fragt der Kern bei der Hülle an. Ohne Fenster scheitert es sofort mit einer Meldung.
  const ohneFenster = t('befehl.bildOhneFenster')
  const bytes = (w: unknown) => { if (!(w instanceof Uint8Array)) throw new Error(t('kern.fensterAntwortetNicht')); return Buffer.from(w) }
  deck.bildgeber = async (a: BildAuftrag) => bytes(await kanal.fensterRuf('bild', [a], { ms: 60000, ohneFenster }))
  deck.fensterbild = async (f) => bytes(await kanal.fensterRuf('fensterbild', [f], { ms: 30000, ohneFenster }))
  deck.mitteiler = (titel, text) => mitteilen(kanal, titel, text)
  // Der Dateibrowser löscht nie endgültig. Der Papierkorb gehört zum Rechner des Kerns; ohne Bordmittel fragt er das Fenster.
  const korb = papierkorbBefehl()
  papierkorbSetzen(korb ?? (async (pfad) => { await kanal.fensterRuf('papierkorb', [pfad], { ms: 30000, ohneFenster: t('kern.papierkorbOhneFenster') }) }))
  // Zugangsdaten bearbeitet der Mensch außerhalb des Decks: unter macOS in TextEdit, sonst zeigt das Fenster die Datei in ihrem Ordner.
  const editor = editorBefehl()
  editorSetzen(editor ?? (async (pfad) => { await kanal.fensterRuf('ordnerZeigen', [pfad], { ms: 30000, ohneFenster: t('kern.editorOhneFenster') }); return 'ordner' }))
  // „Im Finder zeigen“ aus der Projektleiste (R-82): dieselbe Fähigkeit des Fensters.
  deck.ordnerZeiger = async (pfad) => { await kanal.fensterRuf('ordnerZeigen', [pfad], { ms: 30000, ohneFenster: t('kern.ordnerOhneFenster') }) }
  // Und aus dem Kontextmenü des Dateibrowsers für einzelne Dateien und Ordner.
  zeigerSetzen(deck.ordnerZeiger)
  // Die Hülle erfährt bei der Anmeldung Fassung, Sprache und welche Dienste der Kern führt (sie überstehen einen Neustart, R-84).
  kanal.beiHuelle(() => ({ fassung: FASSUNG, pid: process.pid, sprache: anzeigesprache(), dienste: deck.eigeneDienste() }))
  deck.kernInfo = () => ({
    ...rechner(), pid: process.pid, fassung: FASSUNG, seit, ordner: HOME, fenster: kanal.fensterDa(), oberflaeche: kanal.verbunden(), dienste: deck.eigeneDienste(), signatur: eigeneSignatur(), herkunft: eigeneHerkunft(),
    faehigkeiten: [`plattform:${process.platform}`, ...(kanal.fensterDa() ? ['fenster'] : [])],
  })

  // Mitteilungen (CP-05): beim Wechsel des Zustands einer Session, bei Fragen und Anfragen. Das Fenster
  // unterdrückt sie, solange es vorn ist.
  const gemeldet = new Map<string, string | undefined>()
  deck.on('sitzung', (x: { id: string; titel: string; achtung?: 'fertig' | 'wartet' }) => {
    if (x.achtung && gemeldet.get(x.id) !== x.achtung) void deck.mitteilen(`Coop Deck — ${x.titel}`, t(x.achtung === 'fertig' ? 'nachricht.fertig' : 'nachricht.wartet'))
    gemeldet.set(x.id, x.achtung)
  })
  deck.on('frage', (_pid: string, f: { titel: string }) => void deck.mitteilen(t('nachricht.frage'), f.titel))
  deck.on('anfrage', (_pid: string, a: { titel: string; von: string }) => { if (a.von !== 'handy') void deck.mitteilen(t('nachricht.anfrage'), a.titel) })
  // Was eine Session meldet, wird auch gesprochen, wenn das Vorlesen an ist.
  deck.on('gemeldet', (kopf: string, text: string) => { if (sprache().ausgabe) sp.sprechen(`${kopf}. ${text}`, sprache()) })
  fern.start(sprache().bruecke)

  // Ein anderer Rechner prüft vor dem Schlüssel, dass am Tunnel dieser Kern antwortet (R-61). Die Kennung entsteht hier.
  const kennung = rechner().kennung
  deck.kernBeweis = (zufall, frage) => beweisAntwort(fernSchluessel, kennung, zufall, frage)
  deck.fernSeiten = seitenSchluessel(fernSchluessel)
  // Mit der Nummer des Fernprotokolls (R-75): ein anderer Rechner liest sie über SSH, bevor er verbindet. Dazu die Art
  // der Signatur (R-95), die `coop rechner test` dort nennt; ein Deck davor liest das Feld nicht und schreibt es nicht.
  let endet = false
  let geschrieben = eigeneSignatur()
  const zugaengeSchreiben = () => {
    const signatur = geschrieben = eigeneSignatur()
    const commit = eigeneHerkunft().commit ?? undefined
    zugangSchreiben({ pid: process.pid, port: deck.port, schluessel: kanal.schluessel, fassung: FASSUNG, protokoll: FERN_PROTOKOLL, seit, ort: APP_ROOT, signatur, commit })
    fernZugangSchreiben({ pid: process.pid, port: deck.port, schluessel: fernSchluessel, fassung: FASSUNG, protokoll: FERN_PROTOKOLL, seit, ort: APP_ROOT, signatur, commit })
  }
  zugaengeSchreiben()
  log(t('kern.bereit', { port: deck.port }))
  // Stand die Signatur beim Schreiben noch nicht fest, kommt sie nach; nicht mehr, wenn der Kern schon endet.
  void signaturBestimmt.then((s) => {
    log(t('kern.signatur', { signatur: t(`cli.kern.signatur.${s}` as Schluessel) }))
    if (!endet && s !== geschrieben) zugaengeSchreiben()
  })
  // Ein zweites Deck älterer Bauart im selben Zustand (R-76): solange kein Fenster da ist, hält der Kern die
  // Einzelinstanz-Sperre der Fenster und weist es ab; was trotzdem durchkommt, meldet er laut.
  const buendel = eigenesBuendel(APP_ROOT)
  const wache = wacheStarten({
    fensterDa: () => kanal.fensterDa(),
    verbindungPid: () => readJson<{ pid?: number } | null>(VERBINDUNG, null)?.pid,
    zugangSchreiben: () => cliZugangSchreiben(deck),
    melden: (art, werte) => {
      const text = t(`kern.wache.${art}`, { ...werte, ordner: HOME })
      log(text)
      if (art !== 'zurueck') void deck.mitteilen('Coop Deck', text)
    },
    fensterOeffnen: buendel ? () => buendelOeffnen(buendel) : undefined,
  })
  ferne.start()
  heimat.start()
  wechsel.start()
  aktualisierung.start()
  // Tunnel enden mit dem Kern, auch wenn er nicht über `beenden` endet.
  process.on('exit', () => ferne.stop())

  const beenden = async (grund: string, code = 0) => {
    if (endet) return
    endet = true
    log(t('kern.endet', { grund }))
    // Die Wache zuerst: Sie schriebe sonst die Verbindungsdatei wieder, die gleich entfernt wird.
    wache.stop()
    zugangEntfernen()
    try { fern.stop(); kern?.zuhoeren.stop(); sp.schweigen() } catch { /* weiter */ }
    try { heimat.stop(); wechsel.stop(); aktualisierung.stop(); ferne.stop() } catch { /* weiter */ }
    try { await mobil.stop() } catch { /* weiter */ }
    // Sessions laufen in tmux weiter, Dienste ebenso (R-84): sie stehen in `dienst-prozesse.json`, der nächste Kern
    // übernimmt sie. Das gilt für jedes Ende, auch für `coop kern stop`: ein Dienst (Druckschlange, Messfoto) ist auch
    // ohne Kern nützlich, und anhalten lässt er sich gezielt in der Dienstverwaltung.
    deck.stop({ dienste: 'lassen' })
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    if (readJson<{ pid?: number } | null>(VERBINDUNG, null)?.pid === process.pid) { try { fs.unlinkSync(VERBINDUNG) } catch { /* schon weg */ } }
    sperreFreigeben()
    process.exit(code)
  }
  process.on('SIGTERM', () => void beenden('SIGTERM'))
  process.on('SIGINT', () => void beenden('SIGINT'))
  process.on('SIGHUP', () => undefined)
  process.on('uncaughtException', (e) => { log(`${(e as Error)?.stack ?? e}`); void beenden('uncaughtException', 1) })
  process.on('unhandledRejection', (e) => log(`unhandledRejection: ${(e as Error)?.stack ?? e}`))
}
