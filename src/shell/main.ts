/**
 * Electron-Hülle: ein Fenster, die Brücke zur Oberfläche, was nur ein Fenster kann. Der Kern läuft seit R-59
 * als eigener Prozess (`src/core/prozess.ts`); die Hülle findet ihn über seine Zugangsdatei, startet ihn, wenn
 * keiner läuft, und meldet sich bei ihm als Fenster an. Der Kern überlebt das Fenster.
 */
import { lokaleMethoden } from '@lokal/shell'
import { app, BrowserWindow, ipcMain, dialog, clipboard, webContents, shell, nativeTheme, session, Notification, systemPreferences } from 'electron'
import * as th from '../core/thema'
import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { setzeSystemsprache, sprachVorgabe } from '../core/basis'
import { ELECTRON_ORDNER, platzhalterFreigeben } from '../core/fenstersperre'
import type { BildAuftrag } from '../core/deck'
import { zeigtAufsDeck } from '../core/bildadresse'
import type { Oberflaeche } from '../core/oberflaeche'
import { PFAD as KANAL_PFAD } from '../core/kanal-format'
import { KERN_LOG, KernStartFehler, kernBeenden, kernSicherstellen, type KernZugang } from '../core/kernlauf'
import { FASSUNG, fassungVergleich } from '../core/fassung'
import { fensterLog, huelleBeobachten, oberflaecheBeobachten } from './fensterlog'
import { KernVerbindung } from '../ui/kern'
import { t, setzeSprache } from '../texte'
import { Artefaktfenster, ARTEFAKT_FAEHIGKEITEN } from './artefaktfenster'
import { MIN_ARTEFAKTE, MIN_HAUPT, type Rechteck } from '../core/andocken'
import { WEB_PARTITION, WEB_VORLAGEN, istAnmeldung } from '../core/web-vorlagen'
import { abbrechen, anfrageKopf, antwortKopf, aufDiesenRechner, fernAufSchleife, fernErlaubt, fernVerweis, FERN_PARTITION, herkunft, PDF_ANZEIGE } from './cookie-grenze'

app.setName('Coop Deck')
app.setPath('userData', ELECTRON_ORDNER)
if (process.env.COOP_DECK_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.COOP_DECK_DEBUG_PORT)

const MAC = process.platform === 'darwin'
huelleBeobachten()
/**
 * Für Prüfläufe ohne Bildschirm (wie COOP_DECK_DEBUG_PORT): das Fenster wird nie gezeigt und ohne Bildschirm gerendert,
 * das Programm erscheint nicht im Dock. Aufnahmen gehen weiter über `coop bild --fenster` und das Debug-Protokoll.
 */
const UNSICHTBAR = process.env.COOP_DECK_UNSICHTBAR === '1'
if (UNSICHTBAR && MAC) app.setActivationPolicy('accessory')
let fenster: BrowserWindow | null = null

// --- Den Kern finden und starten ------------------------------------------

/** Zugang des Kerns, mit dem die Hülle zuletzt verbunden war; der Port ändert sich mit jedem Start des Kerns. */
let zugang: KernZugang | null = null
let sicherstellen: Promise<KernZugang> | null = null

/** Sorgt dafür, dass ein Kern läuft; nach einem Absturz startet es ihn neu. Nur ein Start zugleich. */
function kernDa(): Promise<KernZugang> {
  sicherstellen ??= kernSicherstellen({ env: { COOP_DECK_SYSTEMSPRACHE: app.getPreferredSystemLanguages()[0] ?? '' } })
    .then((z) => (zugang = z))
    .finally(() => { sicherstellen = null })
  return sicherstellen
}

const adresse = (z: KernZugang) => ({ adresse: `ws://127.0.0.1:${z.port}${KANAL_PFAD}`, schluessel: z.schluessel })

/** Die Verbindung der Hülle zum Kern: Aufrufe der Hülle und Fragen des Kerns nach Fensterfähigkeiten. */
const huelle = new KernVerbindung(async () => adresse(await kernDa()))

interface Anmeldung { fassung: string; pid: number; sprache?: string; dienste?: string[] }
let ersteAnmeldung: (a: Anmeldung) => void = () => undefined
const angemeldet = new Promise<Anmeldung>((ja) => { ersteAnmeldung = ja })
/** Fassung des Kerns, die dieses Fenster schon abgeglichen hat: je Fassung nur einmal, so pendeln zwei Fenster nicht. */
let fassungGesehen = ''
/** Wartet auf die nächste Anmeldung beim Kern, nach einem Neustart. */
let naechsteAnmeldung: ((a: Anmeldung) => void) | null = null
/** Hinweis für die Oberfläche, bis sie ihn abholt (`kernHinweis`); kein eigener Dialog. */
let kernHinweis: string | null = null

function hinweisen(text: string): void {
  kernHinweis = text
  fensterMelden('kern-hinweis')
}

huelle.bei((name) => {
  if (name !== 'kern-verbunden') return
  huelle.ruf<Anmeldung>('huelle', { fassung: FASSUNG }).then((a) => {
    if (a?.sprache) setzeSprache(a.sprache)
    ersteAnmeldung(a)
    naechsteAnmeldung?.(a)
    // Nach einem Neustart des Kerns, während das Fenster offen ist (etwa `coop kern start` aus einem anderen Stand).
    if (fenster && a.fassung !== FASSUNG) void fassungAbgleichen(a)
  }).catch((e) => console.error(`Anmeldung beim Kern: ${(e as Error).message}`))
})

/**
 * Der Kern ist eine andere Fassung als dieses Fenster (App getauscht, älterer Kern läuft weiter). Seit R-84 überstehen
 * Sessions und Dienste einen Neustart des Kerns: das Fenster startet einen älteren Kern ohne Frage neu und sagt danach
 * kurz, was geschah. Einen neueren Kern (ältere App geöffnet) stuft es nicht herunter, es sagt nur, dass er neuer ist.
 * `COOP_DECK_FASSUNG_WAHL=weiter` lässt für Prüfläufe den Kern, wie er ist; `neu` (früher: Neustart statt Frage) ist
 * jetzt das Gewöhnliche.
 */
async function fassungAbgleichen(a: Anmeldung): Promise<void> {
  if (a.fassung === FASSUNG || fassungGesehen === a.fassung) return
  fassungGesehen = a.fassung
  const werte = { kern: a.fassung, fenster: FASSUNG }
  if (fassungVergleich(a.fassung, FASSUNG) > 0 || process.env.COOP_DECK_FASSUNG_WAHL === 'weiter') {
    console.error(`Fassung: Kern ${a.fassung}, Fenster ${FASSUNG}: weiter mit diesem Kern`)
    return hinweisen(t('ui.kern.neuerKern', werte))
  }
  console.error(`Fassung: Kern ${a.fassung}, Fenster ${FASSUNG}: Kern wird neu gestartet`)
  const neu = new Promise<Anmeldung | null>((ja) => { naechsteAnmeldung = ja; setTimeout(() => ja(null), 15000) })
  try {
    await kernBeenden()
    await kernDa()
  } catch (e) {
    naechsteAnmeldung = null
    dialog.showErrorBox('Coop Deck', t('ui.kern.startFehler', { grund: (e as Error).message, log: KERN_LOG }))
    return
  }
  // Ein Kern vor R-84 beendet seine Dienste beim Ende noch: welche fehlen, sagt der Hinweis.
  const b = await neu
  naechsteAnmeldung = null
  const fehlen = b ? (a.dienste ?? []).filter((d) => !(b.dienste ?? []).includes(d)) : []
  hinweisen(fehlen.length ? t('ui.kern.neuGestartetOhne', { ...werte, dienste: fehlen.join(', ') }) : t('ui.kern.neuGestartet', werte))
}

// --- Fensterfähigkeiten, nach denen der Kern fragt -------------------------

/** Hell oder dunkel ans System melden: das braucht das Fenster, nicht der Kern. */
function themaAnwenden(e: Oberflaeche): void {
  nativeTheme.themeSource = e.thema === 'hell' ? 'light' : 'dark'
}

/**
 * Ereignis, das nur das Fenster betrifft (neuer Reiter, Fensterbild). Ereignisse des Kerns gehen über den Kanal des Kerns.
 * Ist der Artefaktbereich ein eigenes Fenster (R-81), geht ein neuer Reiter dorthin.
 */
function fensterMelden(name: string, ...args: unknown[]): void {
  const ziel = name === 'neuer-reiter' && artefakte.geloest ? artefakte.fenster : fenster
  if (ziel && !ziel.isDestroyed()) ziel.webContents.send('fenster-ereignis', name, ...args)
}

/** Artefaktbereich als eigenes Fenster (R-81); Lage und Zustand merkt sich der Kern. */
const artefakte = new Artefaktfenster({
  haupt: () => fenster,
  erzeugen: (b, query) => neuesFenster(b, query, MIN_ARTEFAKTE),
  speichern: (l) => huelle.senden('artefaktFensterSpeichern', l),
  melden: (w, name, ...args) => { if (!w.isDestroyed()) w.webContents.send('fenster-ereignis', name, ...args) },
})

/**
 * Partition für Bilder von Adressen, die nicht das Deck gebaut hat (R-96): nur im Speicher, ohne die Cookies der Seiten.
 * Ihr Filter (in `whenReady`) lässt wie in `persist:coop` nur diesen Rechner zu und das Deck selbst in keiner Schreibweise,
 * auch nicht über eine Weiterleitung, einen Rahmen oder eine Anfrage der Seite.
 */
const BILD_FREMD = 'coop-bild-fremd'

/** Was eine Seite in `persist:coop` laden darf: nur diesen Rechner, nichts aus dem Netz (SI-04). */
function lokalErlaubt(url: string): boolean {
  const u = new URL(url)
  return (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'devtools:' || u.protocol === 'about:' || PDF_ANZEIGE.test(url)) && herkunft(url, deckPort()) !== 'fern'
}

/**
 * Rendert eine Adresse unsichtbar zu einem PNG: der Agent sieht, was der Mensch sieht (CP-06). Adressen, die das Deck
 * gebaut hat, in der Partition der Seiten; jede andere ohne Cookie in `BILD_FREMD`, sonst sähe eine Session über ein Bild
 * Seiten des Decks mit dessen Rechten (R-96).
 */
async function bild(a: BildAuftrag): Promise<Uint8Array> {
  const w = new BrowserWindow({
    show: false, width: a.breite, height: a.hoehe,
    // Ohne Bildschirm gerendert: ein verstecktes Fenster malt macOS nicht, sobald das Deck nicht vorn ist,
    // und das Bild käme leer zurück (gemessen am 23.11.2026).
    webPreferences: { partition: a.vomDeck ? 'persist:coop' : BILD_FREMD, offscreen: true, backgroundThrottling: false },
  })
  try {
    w.webContents.setFrameRate(30)
    // Mit dem Schlüssel der Seiten (`?t=`, R-53) bleibt das Bild bei seiner Herkunft: keine Weiterleitung anderswohin,
    // und eine Meldung nennt die Adresse nicht. Sie geht als Fehler an `coop bild` und damit an die Session.
    let start: URL | null = null
    try { start = new URL(a.url) } catch { /* loadURL meldet es */ }
    if (a.vomDeck || start?.searchParams.has('t')) {
      const herkunft = start?.origin ?? ''
      const halt = (e: { preventDefault: () => void }, ziel: string) => { try { if (new URL(ziel).origin !== herkunft) e.preventDefault() } catch { e.preventDefault() } }
      w.webContents.on('will-redirect', halt)
      w.webContents.on('will-navigate', halt)
    }
    try { await w.loadURL(a.url) } catch (e) {
      throw new Error(String((e as { code?: unknown })?.code ?? 'ERR_FAILED'))
    }
    await new Promise((r) => setTimeout(r, 900))
    if (a.scrollY) {
      await w.webContents.executeJavaScript(`scrollTo(0, ${Math.max(0, Math.round(Number(a.scrollY) || 0))})`)
      await new Promise((r) => setTimeout(r, 200))
    }
    return new Uint8Array((await w.webContents.capturePage()).toPNG())
  } finally {
    const ses = w.webContents.session
    w.destroy()
    // Nichts aus einem Bild bleibt für das nächste: Cookies und Speicher der fremden Partition gehen mit.
    if (!a.vomDeck) await ses.clearStorageData().catch(() => undefined)
  }
}

/**
 * Benachrichtigung (CP-05). Aus dem Hauptprozess, weil der Aufruf im Fenster still scheitert:
 * macOS lehnt Mitteilungen des ad hoc signierten Electron ab (Handtest 22.11.2026). Dann
 * springt `osascript` ein; dessen Banner trägt „Skripteditor“ als Absender und führt beim
 * Klick nicht ins Deck. Sauber wird das erst mit einer signierten App (R-13).
 */
function benachrichtige(titel: string, text: string): void {
  if (fenster?.isFocused() || artefakte.fenster?.isFocused() || UNSICHTBAR) return
  app.dock?.bounce('informational')
  // Den Ersatz gibt es nur unter macOS; anderswo trägt das System die Mitteilung selbst (libnotify) oder sie entfällt.
  const ersatz = () => { if (MAC) execFile('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(text)} with title ${JSON.stringify(titel)}`], () => undefined) }
  if (!Notification.isSupported()) return void ersatz()
  const n = new Notification({ title: titel, body: text })
  n.on('failed', (_e, fehler) => { console.error(`Benachrichtigung abgelehnt (${fehler}); Ersatz über osascript.`); ersatz() })
  n.on('click', () => { fenster?.show(); fenster?.focus() })
  n.show()
}

/** Was der Kern beim Fenster anfragt (R-59). */
const fragen: Record<string, (...args: any[]) => unknown> = {
  bild: (a: BildAuftrag) => bild(a),
  fensterbild: async (o: { zeige?: string; thema?: string; dichte?: string }) => {
    if (!fenster || fenster.isDestroyed()) throw new Error(t('befehl.bildOhneFenster'))
    // Für das Bild öffnet die Oberfläche kurz einen Dialog oder setzt ein Thema, danach stellt sie alles zurück.
    const vorbereiten = !!(o?.zeige || o?.thema || o?.dichte)
    if (vorbereiten) { fensterMelden('fensterbild', o); await new Promise((r) => setTimeout(r, 700)) }
    try { return new Uint8Array((await fenster.webContents.capturePage()).toPNG()) } finally { if (vorbereiten) fensterMelden('fensterbild', { fertig: true }) }
  },
  mitteilung: (titel: string, text: string) => { benachrichtige(String(titel), String(text)); return true },
  thema: (hell: boolean) => { nativeTheme.themeSource = hell ? 'light' : 'dark' },
  papierkorb: (pfad: string) => shell.trashItem(String(pfad)),
  /** Datei in ihrem Ordner zeigen, wo es keinen festen Texteditor gibt (Zugangsdaten im Dateibrowser). */
  ordnerZeigen: (pfad: string) => { shell.showItemInFolder(String(pfad)) },
  /**
   * Vor dem Tausch der App (R-99): das Fenster schließt sich, der Helfer öffnet die neue App danach wieder. Erst nach der
   * Antwort, damit der Kern sie noch bekommt. Der Kern läuft weiter, bis der Helfer ihn beendet.
   */
  beenden: () => { fensterLog('Fenster endet für den Tausch der App'); setTimeout(() => app.quit(), 100); return true },
}
huelle.beantworten((ruf, args) => {
  const f = Object.hasOwn(fragen, ruf) ? fragen[ruf] : undefined
  if (!f) throw new Error(t('fehler.methodeUnbekannt', { name: ruf }))
  return f(...args)
})

type Methoden = Record<string, (...args: any[]) => unknown>

/** Port des Kerns, mit dem die Hülle gerade verbunden ist; nach einem Neustart des Kerns ein anderer. */
const deckPort = () => zugang?.port ?? null

/** Name des Rechners, dessen Partition diese Sitzung ist; sonst nichts. */
const fernSitzungen = new Map<Electron.Session, string>()

/**
 * Partition für die Seiten eines anderen Rechners (R-62), je Rechner eine. Sie lässt nur die eigene Herkunft zu
 * (`fernErlaubt`), alles andere bricht ab, auch Anfragen ohne Rahmen (Worker) und Namen, die auf diesen Rechner zeigen.
 * Keine Berechtigung (Mikrofon, Kamera, Mitteilungen …). Die Filter stehen, bevor die erste Ansicht darin lädt.
 */
function fernSitzung(name: string): void {
  const ses = session.fromPartition(`persist:fern-${name}`)
  if (fernSitzungen.has(ses)) return
  fernSitzungen.set(ses, name)
  ses.setPermissionRequestHandler((_wc, _e, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !fernErlaubt(d.url, name, deckPort()) }))
  ses.webRequest.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: anfrageKopf(d.requestHeaders, d.url, deckPort()) }))
  ses.webRequest.onHeadersReceived((d, cb) => cb(d.responseHeaders ? { responseHeaders: antwortKopf(d.responseHeaders, d.url, deckPort()) } : {}))
}

/** Vorlage, deren Web-Session diese Sitzung ist (R-100); sonst nichts. */
const webSitzungen = new Map<Electron.Session, string>()

/**
 * Partition der Web-Sessions einer Vorlage (R-100): eigene Cookies, über Neustarts gemerkt, getrennt von den Web-Reitern
 * rechts. Das Netz gilt, nur nie dieser Rechner (das Deck, seine Dienste, *.fern.localhost); keine Rechte außer Schreiben in die Zwischenablage.
 * Der Name des Programms fehlt in der Kennung des Browsers: Google lehnt eine Anmeldung aus eingebetteten Browsern ab,
 * die sich als solche zu erkennen geben.
 */
function webSitzung(vorlage: string): void {
  const ses = session.fromPartition(`persist:sitzung-${vorlage}`)
  if (webSitzungen.has(ses)) return
  webSitzungen.set(ses, vorlage)
  ses.setUserAgent(ses.getUserAgent().replace(/\s(?:Electron|coop-deck|Coop Deck)\/\S+/gi, ''))
  ses.setPermissionRequestHandler((_wc, erlaubnis, cb) => cb(erlaubnis === 'clipboard-sanitized-write'))
  ses.setPermissionCheckHandler((_wc, erlaubnis) => erlaubnis === 'clipboard-sanitized-write')
  // Eine Web-App aus dem Netz erreicht nichts auf diesem Rechner: weder das Deck noch Dienste wie die Druckschlange.
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: abbrechen(d.url, deckPort()) || herkunft(d.url, deckPort()) === 'fern' || aufDiesenRechner(d.url) }))
  ses.webRequest.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: anfrageKopf(d.requestHeaders, d.url, deckPort()) }))
  ses.webRequest.onHeadersReceived((d, cb) => cb(d.responseHeaders ? { responseHeaders: antwortKopf(d.responseHeaders, d.url, deckPort()) } : {}))
}

/**
 * Fensterfähigkeiten (R-58): was nur das Fenster kann. Sie gehen über den Fensterkanal `fenster`; alles
 * andere ruft die Oberfläche beim Kern über dessen Kanal (`src/core/kanal.ts`, `src/core/oberflaeche.ts`).
 */
const fensterMethoden: Methoden = {
  /** Adresse und Schlüssel des Kanals zum Kern. Nur hier bekommt das Fenster den Schlüssel; läuft kein Kern, startet ihn die Hülle. */
  kernZugang: async () => { try { return adresse(await kernDa()) } catch { return null } },
  /** Hinweis nach dem Abgleich der Fassung (R-84), einmal: die Oberfläche zeigt ihn als kurze Meldung. */
  kernHinweis: () => { const h = kernHinweis; kernHinweis = null; return h },
  mikrofonFreigabe: async () => (MAC ? systemPreferences.askForMediaAccess('microphone') : true),
  /** Auswahl kopieren, wo der Mensch gerade ist: im Deck oder in der Ansicht rechts. */
  kopieren: () => (webContents.getFocusedWebContents() ?? fenster?.webContents)?.copy(),
  ablageText: async () => {
    for (const item of await clipboard.read()) if (item.types.includes('text/plain')) return await ((await item.getType('text/plain')) as Blob).text()
    return ''
  },
  /** Bild aus der Zwischenablage; abgelegt wird es vom Kern (`ablageBildSpeichern`). */
  ablageBild: async () => {
    for (const item of await clipboard.read()) {
      const typ = item.types.find((x) => x.startsWith('image/'))
      if (!typ) continue
      return { typ, daten: new Uint8Array(await ((await item.getType(typ)) as Blob).arrayBuffer()) }
    }
    return null
  },
  /** Aufnahme einer Ansicht rechts für eine Rückmeldung. */
  ansichtBild: async (wcId: number) => {
    try { return new Uint8Array((await webContents.fromId(Number(wcId))!.capturePage()).toPNG()) } catch { return null }
  },
  projektOrdnerWaehlen: async () => {
    const r = await dialog.showOpenDialog(fenster!, { properties: ['openDirectory', 'showHiddenFiles'], title: t('dialog.projektWaehlen') })
    return r.canceled ? null : r.filePaths[0] ?? null
  },
  ordnerWaehlen: async () => {
    const r = await dialog.showOpenDialog(fenster!, { properties: ['openDirectory', 'createDirectory'], title: t('dialog.ordnerWaehlen') })
    return r.canceled ? null : r.filePaths[0] ?? null
  },
  hilfeFenster: async () => {
    const url = await huelle.ruf<string>('hilfeAdresse')
    const basis = new URL(url).origin
    const w = new BrowserWindow({ width: 1100, height: 860, title: t('ui.hilfe'), backgroundColor: '#2b2a45', autoHideMenuBar: true, webPreferences: { partition: 'persist:coop', contextIsolation: true, nodeIntegration: false } })
    // Verweise nach außen gehören in den Browser des Systems, nicht in dieses Fenster.
    w.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:/i.test(u)) void shell.openExternal(u); return { action: 'deny' } })
    w.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(basis)) { e.preventDefault(); if (/^https?:/i.test(u)) void shell.openExternal(u) } })
    void w.loadURL(url)
  },
  externOeffnen: (url: string) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url) },
}

/**
 * Größe und Lage des Fensters merkt sich der Kern, kurz nach jeder Änderung: beim Beenden ist die Verbindung
 * womöglich schon zu, und das Fenster soll nicht auf den Kern warten.
 */
function fensterMerken(f: BrowserWindow): void {
  let uhr: ReturnType<typeof setTimeout> | null = null
  const merken = () => {
    if (uhr) clearTimeout(uhr)
    uhr = setTimeout(() => { if (!f.isDestroyed()) huelle.senden('fensterSpeichern', f.getBounds()) }, 400)
  }
  f.on('resize', merken)
  f.on('move', merken)
}

/** Grund (ground) des gerade gültigen Themas, damit beim Öffnen eines Fensters nichts aufblitzt. */
let grund = '#2b2a45'

/**
 * Ein Fenster des Decks: das Hauptfenster oder das Artefaktfenster (R-81). Beide mit denselben Voreinstellungen und
 * denselben Regeln für neue Fenster; was eingebettete Ansichten dürfen, regelt `web-contents-created` für alle.
 */
function neuesFenster(b: Partial<Rechteck>, query: Record<string, string>, min: { width: number; height: number } = { width: 980, height: 600 }): BrowserWindow {
  const f = new BrowserWindow({
    width: b.width ?? 1560, height: b.height ?? 980, x: b.x, y: b.y,
    minWidth: min.width, minHeight: min.height, title: 'Coop Deck',
    backgroundColor: grund,
    // macOS: eigene Kopfzeile mit den Ampelknöpfen darin. Sonst der Rahmen des Systems, die Menüleiste bleibt bis Alt verborgen.
    ...(MAC ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 14 } } : { autoHideMenuBar: true, icon: path.join(__dirname, '..', '..', 'build', 'icon.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, webviewTag: true, spellcheck: false, ...(UNSICHTBAR ? { offscreen: true, backgroundThrottling: false } : {}) },
    ...(UNSICHTBAR ? { show: false } : {}),
  })
  if (UNSICHTBAR) f.webContents.setFrameRate(30)
  oberflaecheBeobachten(f.webContents)
  // Das Deck öffnet nie ein zweites Browserfenster: was die Oberfläche als neues Fenster verlangt, wird ein Reiter rechts.
  f.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) fensterMelden('neuer-reiter', url)
    return { action: 'deny' }
  })
  if (Object.keys(query).length) void f.loadFile(path.join(__dirname, '..', 'ui', 'index.html'), { query })
  return f
}

async function fensterOeffnen(e: Oberflaeche): Promise<void> {
  themaAnwenden(e)
  grund = th.GRUND[th.themaId(e.gestaltung, e.thema)]
  // War der Artefaktbereich beim letzten Mal ein eigenes Fenster, beginnt das Hauptfenster ohne ihn (R-81).
  const geloest = !!e.artefaktFenster && e.artefaktFenster.zustand !== 'eingebettet' && e.artefaktFenster.width !== undefined
  const f = neuesFenster(e.fenster ?? {}, {}, geloest ? MIN_HAUPT : undefined)
  fenster = f
  fensterLog(`Fenster geöffnet, Fassung ${FASSUNG}`)
  fensterMerken(f)
  artefakte.hauptBeobachten(f)
  f.on('closed', () => { if (fenster === f) fenster = null })
  await f.loadFile(path.join(__dirname, '..', 'ui', 'index.html'), geloest ? { query: { artefakte: 'geloest' } } : {})
  if (geloest && !artefakte.wiederherstellen(e.artefaktFenster)) fensterMelden('ausklinken', { geloest: false })

  // Selbstprüfung: Fensterbild in eine Datei, für Tests ohne Bildschirm.
  const bildArg = process.argv.find((a) => a.startsWith('--fensterbild='))
  if (bildArg) {
    const [ziel, ms] = bildArg.slice('--fensterbild='.length).split('@')
    setTimeout(async () => {
      if (!fenster) return
      fs.writeFileSync(ziel, (await fenster.webContents.capturePage()).toPNG())
    }, Number(ms) || 4000)
  }
}

// Ohne Fenster hält der Kern die Einzelinstanz-Sperre, damit kein älteres Deck daneben startet (R-76). Dieses Fenster
// gibt sie frei und nimmt sie selbst; sonst bekäme es vom Kern die Antwort für ein zweites Deck und endete.
platzhalterFreigeben()
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => { fenster?.show(); fenster?.focus() })

  app.on('web-contents-created', (_e, wc) => {
    // Artefakt- und Web-Reiter: feste Voreinstellungen, kein Node, eigene Markier-Ebene.
    wc.on('will-attach-webview', (_ev, prefs, params) => {
      prefs.preload = path.join(__dirname, 'ansicht-preload.js')
      prefs.nodeIntegration = false
      prefs.contextIsolation = true
      delete (prefs as Record<string, unknown>).preloadURL
      const fern = FERN_PARTITION.exec(String(params.partition ?? ''))
      const web = WEB_PARTITION.exec(String(params.partition ?? ''))
      if (fern) fernSitzung(fern[1])
      else if (web && Object.hasOwn(WEB_VORLAGEN, web[1])) webSitzung(web[1])
      else if (params.partition !== 'persist:coop' && params.partition !== 'persist:web') params.partition = 'persist:web'
    })
    if (wc.getType() === 'webview') {
      /** Rechner, dessen Seiten diese Ansicht zeigt (eigene Partition), sonst nichts. */
      const fern = () => fernSitzungen.get(wc.session)
      /** Ein Verweis aus einer Seite eines anderen Rechners: eigene Herkunft als Reiter, außen im Browser des Systems (`fernVerweis`). */
      const fernFolgen = (url: string, name: string) => {
        const v = fernVerweis(url, name, deckPort())
        if (v?.art === 'reiter') fensterMelden('neuer-reiter', v.url)
        if (v?.art === 'extern') void shell.openExternal(v.url)
      }
      wc.setWindowOpenHandler(({ url, referrer }) => {
        const name = fern()
        if (name !== undefined) { fernFolgen(url, name); return { action: 'deny' } }
        // Anmeldung einer Web-Session (R-100): ein echtes Fenster in derselben Partition, weil sie über `window.opener`
        // zur App zurückkehrt. Es hat keinen Vorspann des Decks und schließt sich, wenn die Anmeldung fertig ist.
        const vorlage = webSitzungen.get(wc.session)
        if (vorlage && istAnmeldung(WEB_VORLAGEN[vorlage], url)) {
          return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, parent: fenster ?? undefined, autoHideMenuBar: true, backgroundColor: grund, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } } }
        }
        // Weiter geht nur eine geparste, normalisierte http(s)-Adresse; die Oberfläche öffnet sie als Adresse.
        let ziel: string | null = null
        try { const u = new URL(url); if (u.protocol === 'http:' || u.protocol === 'https:') ziel = u.href } catch { /* kein Ziel */ }
        let herkunftHier: string | undefined
        try { herkunftHier = wc.mainFrame.origin } catch { /* schon zu */ }
        // Seiten anderer Rechner laufen nie hier; sollte doch eine Herkunft von dort auftauchen, öffnet sie nichts auf diesem Rechner.
        if (ziel && fernAufSchleife(ziel, [wc.getURL(), herkunftHier, referrer?.url])) ziel = null
        // Eine Web-Session öffnet nichts auf diesem Rechner, auch nicht als Web-Reiter rechts, der ihn erreichen darf.
        if (ziel && vorlage && aufDiesenRechner(ziel)) ziel = null
        if (ziel) fensterMelden('neuer-reiter', ziel)
        return { action: 'deny' }
      })
      // Seiten eines anderen Rechners: Navigation nur innerhalb der eigenen Herkunft; ein Verweis nach außen geht in den
      // Browser des Systems, einer auf diesen Rechner nirgends hin. Weiterleitungen werden abgebrochen.
      wc.on('will-frame-navigate', (d) => {
        const name = fern()
        if (name === undefined || fernErlaubt(d.url, name, deckPort())) return
        d.preventDefault()
        if (d.isMainFrame) fernFolgen(d.url, name)
      })
      wc.on('will-redirect', (d) => { const name = fern(); if (name !== undefined && !fernErlaubt(d.url, name, deckPort())) d.preventDefault() })
    }
  })

  app.whenReady().then(async () => {
    if (UNSICHTBAR) app.dock?.hide()
    setzeSystemsprache(app.getPreferredSystemLanguages()[0])
    setzeSprache(sprachVorgabe())
    // Schutz der Ansichten zuerst, vor der Anmeldung beim Kern: Sobald die Hülle angemeldet ist, kann der Kern
    // ein Bild einer Seite anfordern, und die Filter müssen dann schon stehen. Sie lesen den Zugang erst beim Aufruf.
    // Das Mikrofon bekommt nur das Fenster des Decks selbst (VO-01), keine Artefaktansicht.
    session.defaultSession.setPermissionRequestHandler((wc, erlaubnis, cb) => cb(erlaubnis === 'media' && wc === fenster?.webContents))

    // Eigene Seiten dürfen nichts aus dem Netz laden; das sichert zusätzlich zur CSP (SI-04).
    // Die eingebaute PDF-Anzeige lädt ihre eigenen Teile von zwei festen Adressen im Programm; das ist kein Netz.
    // Ohne sie bleibt ein PDF im Dateibrowser leer (gemessen am 03.12.2026). Mehr als diese beiden geht nicht durch.
    // Seiten anderer Rechner laufen nur in ihrer eigenen Partition (`fernSitzung`, R-62); hier und in den Web-Reitern
    // wird jede Anfrage an *.fern.localhost abgebrochen.
    session.fromPartition('persist:coop').webRequest.onBeforeRequest((d, cb) => cb({ cancel: !lokalErlaubt(d.url) }))
    // Bilder von Adressen einer Session (R-96): dieselbe Grenze, dazu nie das Deck selbst, in keiner Schreibweise. Jede
    // Weiterleitung, jeder Rahmen und jede Anfrage der Seite geht hier durch; ohne bekannten Port nichts auf diesem Rechner.
    // Ohne Rechte: keine Kamera, kein Mikrofon, keine Mitteilung.
    const bildFremd = session.fromPartition(BILD_FREMD)
    bildFremd.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !lokalErlaubt(d.url) || zeigtAufsDeck(d.url, deckPort()) }))
    bildFremd.setPermissionRequestHandler((_wc, _erlaubnis, cb) => cb(false))
    // In den Web-Reitern gilt das Netz, nur nie *.fern.localhost.
    session.fromPartition('persist:web').webRequest.onBeforeRequest((d, cb) => cb({ cancel: abbrechen(d.url, deckPort()) || herkunft(d.url, deckPort()) === 'fern' }))

    // Cookies trennen nicht nach Port: das des Decks trägt den Schlüssel zur Schnittstelle und ginge sonst an jeden Dienst
    // auf 127.0.0.1, den ein Artefakt zeigt (gemessen am 14.12.2026). Es geht nur an das Deck, und nur das Deck setzt es;
    // ebenso das Cookie der Seiten anderer Rechner (siehe cookie-grenze.ts).
    // Der Port ist der des Kerns, mit dem die Hülle gerade verbunden ist; nach einem Neustart des Kerns ein anderer.
    for (const name of ['persist:coop', 'persist:web']) {
      const anfragen = session.fromPartition(name).webRequest
      anfragen.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: anfrageKopf(d.requestHeaders, d.url, deckPort()) }))
      anfragen.onHeadersReceived((d, cb) => {
        if (!d.responseHeaders) return cb({})
        cb({ responseHeaders: antwortKopf(d.responseHeaders, d.url, deckPort()) })
      })
    }

    // Den Kern finden oder starten. Ohne Kern gibt es kein Deck: dann sagen, warum, und enden.
    try {
      await kernDa()
    } catch (e) {
      dialog.showErrorBox('Coop Deck', t('ui.kern.startFehler', { grund: e instanceof KernStartFehler ? e.message : String(e), log: KERN_LOG }))
      return app.quit()
    }
    huelle.start()
    const a = await angemeldet
    if (a.fassung !== FASSUNG) await fassungAbgleichen(a)

    const eigene = lokaleMethoden({ fenster: () => fenster }) as Record<string, (...args: unknown[]) => unknown>
    // Nur Fensterfähigkeiten; Kernaufrufe, Ereignisse und Terminalstrom gehen über den Kanal des Kerns (R-58).
    ipcMain.handle('fenster', async (e, name: string, ...args: unknown[]) => {
      // Das Artefaktfenster (R-81) darf nur, was es braucht: Kernzugang, Zwischenablage, Aufnahme einer Ansicht, Hilfe, Ausklinken.
      const ausArtefakten = artefakte.ist(e.sender)
      if (e.sender !== fenster?.webContents && !ausArtefakten) throw new Error(t('fehler.methodeUnbekannt', { name }))
      const ausklinken = artefakte.methoden(e.sender)
      if (Object.hasOwn(ausklinken, name)) return ausklinken[name](...args)
      if (ausArtefakten && !ARTEFAKT_FAEHIGKEITEN.has(name)) throw new Error(t('fehler.methodeUnbekannt', { name }))
      const m = Object.hasOwn(fensterMethoden, name) ? fensterMethoden[name] : Object.hasOwn(eigene, name) ? eigene[name] : undefined
      if (!m) throw new Error(t('fehler.methodeUnbekannt', { name }))
      return m(...args)
    })

    let e: Oberflaeche | null = null
    try { e = await huelle.ruf<Oberflaeche>('oberflaeche') } catch { /* Vorgaben des Fensters */ }
    await fensterOeffnen(e ?? { gestaltung: 'neoncipher', thema: 'nacht', terminalFarben: 'thema', layout: {} } as unknown as Oberflaeche)
  })

  // Das Fenster zu schließen beendet das Programm, nicht den Kern: Sessions, Dienste, Telegram und Handy laufen weiter.
  app.on('window-all-closed', () => app.quit())
  // Beim Beenden geht das Artefaktfenster mit; dass es gelöst war, bleibt für den nächsten Start gemerkt.
  app.on('before-quit', () => { artefakte.endet = true; fensterLog('Fenster endet'); huelle.stop() })
}
