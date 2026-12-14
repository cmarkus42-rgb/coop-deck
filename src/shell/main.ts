/** Electron-Hülle: ein Fenster, die Brücke zur Oberfläche, Bildausgabe. Der Kern liegt in src/core. */
import { bildAusDataUrl } from '../core/konnektor'
import { lokaleMethoden } from '@lokal/shell'
import { app, BrowserWindow, ipcMain, dialog, clipboard, webContents, shell, nativeTheme, session, Notification, systemPreferences } from 'electron'
import * as th from '../core/thema'
import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { HOME, ensureDir, readJson, writeJson, writeFileAtomic, stempel, innerhalb, nutzer, setzeNutzer, setzeSystemsprache } from '../core/basis'
import { Deck, type BildAuftrag } from '../core/deck'
import { serverStarten } from '../core/server'
import { papierkorbSetzen } from '../core/dateien'
import { Mobil } from '../core/mobil'
import { coopDir } from '../core/projekte'
import * as pk from '../core/protokoll'
import * as sp from '../core/sprache'
import { Silero, Zuhoerer, type HoerMeldung } from '../core/zuhoeren'
import type { NeueRueckmeldung } from '../core/protokoll'
import { t, sprache as anzeigesprache } from '../texte'

app.setName('Coop Deck')
app.setPath('userData', path.join(HOME, 'electron'))
if (process.env.COOP_DECK_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.COOP_DECK_DEBUG_PORT)

const MAC = process.platform === 'darwin'
const deck = new Deck()
const mobil = new Mobil(deck)
const fern = new sp.Fernbedienung()
const sprache = (): sp.SprachEinstellung => deck.einstellungen.get().sprache ?? {}
let fenster: BrowserWindow | null = null
const EINSTELLUNGEN = path.join(HOME, 'oberflaeche.json')

interface Oberflaeche {
  /** NeonCipher oder BlueCollar, die schlichte Gestaltung mit einem dunklen und einem hellen Thema (R-54). */
  gestaltung: th.Gestaltung
  /** Nacht, Dämmerung (gedämpfte zweite Nacht), Glut (warme dritte Nacht) oder Tag: night, dusk, ember, day von NeonCipher. BlueCollar kennt nur dunkel und hell. */
  thema: th.Thema
  /** Die 16 Farben des Terminals: wie das Thema sie setzt, oder bei Rot-Grün-Schwäche unterscheidbar. */
  terminalFarben: th.Palette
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
}

/** Hält die Schriftgröße der Terminals im lesbaren Bereich; alles andere ist die Vorgabe. */
function schriftGroesse(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(28, Math.max(8, Math.round(n))) : 13
}

function einstellungen(): Oberflaeche {
  const e = readJson<Partial<Oberflaeche>>(EINSTELLUNGEN, {})
  const gestaltung = th.gestaltungAus(e.gestaltung)
  return { gestaltung, thema: th.themaAus(gestaltung, e.thema), terminalFarben: th.paletteAus(e.terminalFarben), letztesProjekt: e.letztesProjekt, alleProjekteOffen: e.alleProjekteOffen !== false, kopfBeschriftet: e.kopfBeschriftet === true, leisteBeschriftet: e.leisteBeschriftet === true, terminalSchrift: schriftGroesse(e.terminalSchrift), layout: e.layout ?? {}, fenster: e.fenster }
}

/** Hell oder dunkel ans System melden; die Seiten des Decks lesen die beiden Kennungen aus /lib/texte.js und wählen danach selbst. */
function themaAnwenden(e: Oberflaeche): void {
  nativeTheme.themeSource = e.thema === 'hell' ? 'light' : 'dark'
  deck.dunkelThema = e.gestaltung === 'bluecollar' ? 'bc-night' : e.thema === 'daemmer' ? 'dusk' : e.thema === 'glut' ? 'ember' : 'night'
  deck.hellThema = e.gestaltung === 'bluecollar' ? 'bc-day' : 'day'
}

function melden(name: string, ...args: unknown[]): void {
  if (fenster && !fenster.isDestroyed()) fenster.webContents.send('ereignis', name, ...args)
}

/** Rendert eine Adresse unsichtbar zu einem PNG: der Agent sieht, was der Mensch sieht (CP-06). */
async function bild(a: BildAuftrag): Promise<Buffer> {
  const w = new BrowserWindow({
    show: false, width: a.breite, height: a.hoehe,
    // Ohne Bildschirm gerendert: ein verstecktes Fenster malt macOS nicht, sobald das Deck nicht vorn ist,
    // und das Bild käme leer zurück (gemessen am 23.11.2026).
    webPreferences: { partition: 'persist:coop', offscreen: true, backgroundThrottling: false },
  })
  try {
    w.webContents.setFrameRate(30)
    await w.loadURL(a.url)
    await new Promise((r) => setTimeout(r, 900))
    if (a.scrollY) {
      await w.webContents.executeJavaScript(`scrollTo(0, ${Math.max(0, Math.round(Number(a.scrollY) || 0))})`)
      await new Promise((r) => setTimeout(r, 200))
    }
    return (await w.webContents.capturePage()).toPNG()
  } finally {
    w.destroy()
  }
}

/**
 * Benachrichtigung (CP-05). Aus dem Hauptprozess, weil der Aufruf im Fenster still scheitert:
 * macOS lehnt Mitteilungen des ad hoc signierten Electron ab (Handtest 22.11.2026). Dann
 * springt `osascript` ein; dessen Banner trägt „Skripteditor“ als Absender und führt beim
 * Klick nicht ins Deck. Sauber wird das erst mit einer signierten App (R-13).
 */
function benachrichtige(titel: string, text: string): void {
  if (fenster?.isFocused()) return
  app.dock?.bounce('informational')
  // Den Ersatz gibt es nur unter macOS; anderswo trägt das System die Mitteilung selbst (libnotify) oder sie entfällt.
  const ersatz = () => { if (MAC) execFile('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(text)} with title ${JSON.stringify(titel)}`], () => undefined) }
  if (!Notification.isSupported()) return void ersatz()
  const n = new Notification({ title: titel, body: text })
  n.on('failed', (_e, fehler) => { console.error(`Benachrichtigung abgelehnt (${fehler}); Ersatz über osascript.`); ersatz() })
  n.on('show', () => console.error('Benachrichtigung gezeigt.'))
  n.on('click', () => { fenster?.show(); fenster?.focus() })
  n.show()
}

/** Zuletzt gemeldeter Zustand je Session: benachrichtigt wird nur beim Wechsel, nicht bei jedem Ereignis. */
const gemeldet = new Map<string, string | undefined>()

type Methoden = Record<string, (...args: any[]) => unknown>

/** Einstellungen des Kerns, wie die Oberfläche sie sieht: Name und Sprache sind immer gesetzt. */
// Geheimnisse (Schlüssel des Handy-Zugangs, Token des Telegram-Bots) gehen nicht an die Oberfläche.
const kern = () => ({ ...deck.einstellungen.get(), mobil: undefined, telegram: undefined, name: nutzer(), anzeigesprache: anzeigesprache() })

/** Was die Einstellungen zum Zugang fürs Handy zeigen. Die Adresse mit Schlüssel geht nur an das Fenster des Decks. */
function mobilLage() {
  const e = deck.mobilEinstellung()
  return { an: e.an, port: e.port, adresse: e.adresse, laeuft: mobil.port > 0, fehler: mobil.fehler, link: e.an && e.schluessel ? deck.mobilAdresse(true) : '' }
}

/** Zuhören (VO-01): die Oberfläche liefert Ton, hier entstehen daraus Sätze und Befehle. */
const zuhoeren = new Zuhoerer({ modell: () => Silero.laden(), erkennen: (ton) => sp.erkennenSatz(ton, sprache()), liestVor: sp.liestVor })
zuhoeren.on('meldung', (m: HoerMeldung) => melden('zuhoeren', m.art === 'text' ? { art: m.art, nr: m.nr, ...sp.satzDeuten(m.text, m.gestoert, sprache()) } : m))

/** Vorlesen im Fenster: dort kennt die Echounterdrückung des Mikrofons die Stimme und zieht sie ab. */
let vorleseNr = 0
const vorleseEnde = new Map<number, () => void>()
sp.abspielenImFenster((ton, fertig) => {
  if (!fenster || fenster.isDestroyed()) return null
  const nr = ++vorleseNr
  vorleseEnde.set(nr, fertig)
  melden('vorlesen', { nr, ton: new Uint8Array(ton) })
  return () => { vorleseEnde.delete(nr); melden('vorlesen', { nr, aus: true }) }
})

const methoden: Methoden = {
  zustand: () => ({
    projekte: deck.projekte.liste(), clis: deck.clis(), typen: deck.projekte.typen(), basis: deck.basis(), token: deck.token,
    startfehler: deck.startfehler(), einstellungen: einstellungen(), wurzeln: deck.projekte.wurzeln(), kern: kern(),
  }),
  kernEinstellen: (patch: { ohneRueckfragen?: boolean; name?: string; anzeigesprache?: string }) => {
    if (typeof patch.ohneRueckfragen === 'boolean') deck.einstellungen.get().ohneRueckfragen = patch.ohneRueckfragen
    if (typeof patch.name === 'string') { deck.einstellungen.get().name = patch.name.trim() || undefined; setzeNutzer(patch.name) }
    deck.einstellungen.save()
    if (patch.anzeigesprache) deck.spracheSetzen(patch.anzeigesprache)
    return kern()
  },
  // --- Sprache und Fernbedienung (VO) ---
  spracheLage: () => ({ ...sp.lage(sprache()), aktionen: sp.aktionen(), tastenVorgabe: sp.TASTEN_VORGABE, fernFehler: fern.fehler }),
  mikrofonFreigabe: async () => (MAC ? systemPreferences.askForMediaAccess('microphone') : true),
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
  /** Auswahl kopieren, wo der Mensch gerade ist: im Deck oder in der Ansicht rechts. */
  kopieren: () => (webContents.getFocusedWebContents() ?? fenster?.webContents)?.copy(),
  ablageText: async () => {
    for (const item of await clipboard.read()) if (item.types.includes('text/plain')) return await ((await item.getType('text/plain')) as Blob).text()
    return ''
  },
  sprechen: (text: string) => (sprache().ausgabe ? sp.sprechen(String(text), sprache()) : false),
  schweigen: () => sp.schweigen(),
  /** Das Fenster hat eine Ansage zu Ende gespielt (oder konnte sie nicht spielen). */
  vorgelesen: (nr: number) => { const f = vorleseEnde.get(Number(nr)); vorleseEnde.delete(Number(nr)); f?.() },
  /** Wohin Sprache gerade geht: nur diese Session darf mit `coop sagen` sprechen. */
  sprachZiel: (sid: unknown) => { deck.sprachSitzung = typeof sid === 'string' && sid ? sid : null },
  /** Probe aus den Einstellungen: spricht auch, wenn das Vorlesen sonst aus ist. */
  sprechProbe: () => sp.sprechen(t('voice.probe'), sprache()),
  spracheEinstellen: (patch: sp.SprachEinstellung) => {
    const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
    const tasten: Record<string, string> = {}
    for (const [k, v] of Object.entries(patch.tasten ?? {})) if (/^[a-z0-9_-]{1,24}$/i.test(k) && v in sp.AKTIONEN) tasten[k.toLowerCase()] = v
    deck.einstellungen.get().sprache = { modell: text(patch.modell), sprache: text(patch.sprache), kurzbefehle: patch.kurzbefehle === false ? false : undefined, selbstSenden: patch.selbstSenden === true || undefined, ausgabe: !!patch.ausgabe, sagen: patch.sagen === 'aus' || patch.sagen === 'alles' ? patch.sagen : undefined, stimme: text(patch.stimme), piper: text(patch.piper), lautstaerke: Number(patch.lautstaerke) > 0 && Number(patch.lautstaerke) !== 100 ? Math.min(150, Math.max(5, Math.round(Number(patch.lautstaerke)))) : undefined, bruecke: text(patch.bruecke), tasten: Object.keys(tasten).length ? tasten : undefined }
    deck.einstellungen.save()
    fern.start(sprache().bruecke)
    return kern()
  },
  wurzelnSetzen: (w: string[]) => { deck.projekte.setWurzeln(w); deck.projekte.suchen(); return { wurzeln: deck.projekte.wurzeln(), projekte: deck.projekte.liste() } },
  /** Laufende Sessions je Projekt: danach ordnet die Projektleiste. */
  laufend: () => {
    const n: Record<string, number> = {}
    for (const s of deck.sitzungen.liste()) if (s.zustand !== 'beendet') n[s.projektId] = (n[s.projektId] ?? 0) + 1
    return n
  },
  einstellen: (patch: Partial<Oberflaeche>) => {
    const e = { ...einstellungen(), ...patch }
    e.terminalSchrift = schriftGroesse(e.terminalSchrift)
    e.gestaltung = th.gestaltungAus(e.gestaltung)
    e.thema = th.themaAus(e.gestaltung, e.thema)
    e.terminalFarben = th.paletteAus(e.terminalFarben)
    writeJson(EINSTELLUNGEN, e)
    themaAnwenden(e)
    return e
  },
  layoutSpeichern: (pid: string, layout: unknown) => {
    const e = einstellungen()
    e.layout[pid] = layout
    e.letztesProjekt = pid
    writeJson(EINSTELLUNGEN, e)
  },
  projektOeffnen: async (pid: string) => {
    const p = deck.oeffnen(pid)
    return {
      projekt: deck.projekt(pid),
      artefakte: deck.projekte.artefakteMitEingebauten(p).map((a) => ({ ...a, adresse: deck.artefaktUrl(p, a) })),
      sitzungen: deck.sitzungen.liste(pid).map((s) => ({ ...s, schlange: deck.sitzungen.schlangenlaenge(s.id) })),
      dienste: await deck.dienste(pid),
      hinweise: p.hatCoop ? pk.hinweise(p.pfad).filter((h) => !h.gesehen) : [],
      rueckmeldungen: p.hatCoop ? pk.rueckmeldungen(p.pfad).slice(-30) : [],
      layout: einstellungen().layout[pid] ?? null,
    }
  },
  projektAendern: (pid: string, patch: object) => deck.projekte.aendern(pid, patch),
  projektSpeichern: (pid: string, o: Parameters<typeof deck.projektSpeichern>[1]) => deck.projektSpeichern(pid, o),
  projektHinzufuegen: async () => {
    const r = await dialog.showOpenDialog(fenster!, { properties: ['openDirectory', 'showHiddenFiles'], title: t('dialog.projektWaehlen') })
    if (r.canceled || !r.filePaths[0]) return null
    return deck.projekte.hinzufuegen(r.filePaths[0])
  },
  vorlagen: () => deck.projekte.vorlagen(),
  ordnerWaehlen: async () => {
    const r = await dialog.showOpenDialog(fenster!, { properties: ['openDirectory', 'createDirectory'], title: t('dialog.ordnerWaehlen') })
    return r.canceled ? null : r.filePaths[0] ?? null
  },
  projektAusVorlage: (o: Parameters<Deck['projektAusVorlage']>[0]) => deck.projektAusVorlage(o),
  projekteSuchen: () => { deck.projekte.suchen(); return deck.projekte.liste() },

  sitzungStarten: (o: Parameters<Deck['sitzungStarten']>[0]) => deck.sitzungStarten(o),
  sitzungFortsetzen: (sid: string) => deck.sitzungFortsetzen(sid),
  sitzungBeenden: (sid: string) => deck.sitzungen.beenden(sid),
  sitzungEntfernen: (sid: string) => deck.sitzungen.entfernen(sid),
  hilfeFenster: () => {
    const w = new BrowserWindow({ width: 1100, height: 860, title: t('ui.hilfe'), backgroundColor: '#2b2a45', autoHideMenuBar: true, webPreferences: { partition: 'persist:coop', contextIsolation: true, nodeIntegration: false } })
    // Verweise nach außen gehören in den Browser des Systems, nicht in dieses Fenster.
    w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) void shell.openExternal(url); return { action: 'deny' } })
    w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(deck.basis())) { e.preventDefault(); if (/^https?:/i.test(url)) void shell.openExternal(url) } })
    void w.loadURL(deck.mitToken(`${deck.basis()}/hilfe/`))
  },
  sitzungBenennen: (sid: string, name: string) => deck.sitzungBenennen(sid, String(name ?? '')),
  sitzungAendern: (sid: string, patch: object) => deck.sitzungen.aendern(sid, patch),
  verbinden: (sid: string, cols: number, rows: number) => deck.sitzungen.verbinden(sid, cols, rows),
  jetztZustellen: (sid: string) => deck.sitzungen.jetztZustellen(sid),
  auftragSenden: (sid: string, text: string) => deck.sitzungen.zustellen(sid, text),
  suche: (frage: string, hier?: string) => deck.suche(frage, hier),
  briefingVorschau: (pid: string, s: { titel: string; zweck?: string; roadmap?: { artefakt: string; punkt: string } }) =>
    deck.briefing(deck.projekt(pid), { id: 'vorschau', titel: s.titel || t('sitzung.neu'), zweck: s.zweck, roadmap: s.roadmap }),

  artefaktNeu: (pid: string, o: Parameters<Deck['neuesArtefakt']>[1]) => {
    const p = deck.projekt(pid)
    const a = deck.neuesArtefakt(pid, o)
    return { ...a, adresse: deck.artefaktUrl(p, a) }
  },
  designsysteme: () => deck.designsysteme().map((s) => ({ id: s.id, name: s.name, version: s.version, pfad: s.pfad })),
  designOrdner: () => deck.designOrdner(),
  designOrdnerSetzen: (o: string[]) => { const ordner = deck.designOrdnerSetzen(Array.isArray(o) ? o.map(String) : []); return { ordner, systeme: deck.designsysteme().length } },
  dateiAdresse: (pid: string, rel: string) => deck.dateiUrl(deck.projekt(pid), rel),
  /** Wohin ein Pfad aus Terminal oder Adresszeile führt: Markdown und HTML als Seite, alles andere in den Dateibrowser (R-47). `datei.ts:12` meint die Zeile. */
  pfadZiel: (pid: string, pfad: string): { adresse?: string; ref?: string } | null => {
    const p = deck.projekt(pid)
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
    const p = deck.projekt(pid)
    const abs = innerhalb(p.pfad, path.isAbsolute(pfad) ? path.relative(p.pfad, pfad) : pfad)
    return abs && fs.existsSync(abs) && fs.statSync(abs).isFile() ? deck.dateiUrl(p, path.relative(p.pfad, abs)) : null
  },

  rueckmeldungVorschau: (_pid: string, n: NeueRueckmeldung) => deck.rueckmeldungVorschau(n),
  rueckmeldungSenden: async (pid: string, n: NeueRueckmeldung, wcId: number | null, sofort: boolean, seitenBild?: string) => {
    // Ein Bild, das ein angemeldetes Artefakt mitgegeben hat (Konnektor), geht vor die Aufnahme der Ansicht.
    let bildPng: Buffer | undefined = bildAusDataUrl(seitenBild)
    if (!bildPng && wcId != null) {
      try { bildPng = (await webContents.fromId(wcId)!.capturePage()).toPNG() } catch { /* ohne Bild senden: der Text genügt */ }
    }
    return deck.rueckmeldungSenden(pid, { ...n, bildPng }, sofort)
  },

  eingang: () => deck.eingang(),
  frageBeantworten: (pid: string, fid: string, antwort: { option?: string; text?: string }) => deck.frageBeantworten(pid, fid, antwort),
  frageAbraeumen: (pid: string, fid: string) => deck.frageAbraeumen(pid, fid),
  hinweisGesehen: (pid: string, hid: string) => { pk.hinweisGesehen(deck.projekt(pid).pfad, hid); melden('eingang') },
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
  mobilEinstellen: async (patch: { an?: boolean; port?: number; adresse?: string; neuerSchluessel?: boolean }) => {
    deck.mobilEinstellen(patch)
    await mobil.anwenden()
    return mobilLage()
  },

  dienste: (pid: string) => deck.dienste(pid),
  dienstSpeichern: (pid: string, d: { name: string; start: string; url: string }) => deck.dienstSpeichern(pid, d),
  dienstStarten: (pid: string, name: string, freigeben: boolean, gesehen?: string) => deck.dienstStarten(pid, name, freigeben, typeof gesehen === 'string' ? gesehen : undefined),

  /** Bild aus der Zwischenablage im Projekt ablegen und den Pfad zurückgeben (QL-04). */
  ablageBild: async (pid: string) => {
    for (const item of await clipboard.read()) {
      const typ = item.types.find((t) => t.startsWith('image/'))
      if (!typ) continue
      const blob = (await item.getType(typ)) as Blob
      const endung = typ === 'image/jpeg' ? 'jpg' : typ.split('/')[1].replace(/[^a-z0-9]/g, '') || 'png'
      const ziel = path.join(coopDir(deck.projekt(pid)), 'ablage', `${stempel()}.${endung}`)
      writeFileAtomic(ziel, Buffer.from(await blob.arrayBuffer()))
      return ziel
    }
    return null
  },
  /** Hineingezogene Datei: liegt sie schon im Projekt, genügt der Pfad; sonst Kopie in die Ablage (QL-03). */
  ablageDatei: (pid: string, quelle: string) => {
    const p = deck.projekt(pid)
    if (path.resolve(quelle).startsWith(path.resolve(p.pfad) + path.sep)) return quelle
    const ziel = path.join(coopDir(p), 'ablage', `${stempel()}-${path.basename(quelle)}`)
    ensureDir(path.dirname(ziel))
    fs.copyFileSync(quelle, ziel)
    return ziel
  },
  externOeffnen: (url: string) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url) },
}

/** Kopfzeilen einer Anfrage ohne das Cookie des Decks; andere Cookies bleiben. */
function ohneDeckCookie(kopf: Record<string, string>): Record<string, string> {
  const aus: Record<string, string> = {}
  for (const [k, v] of Object.entries(kopf)) {
    if (k.toLowerCase() !== 'cookie') { aus[k] = v; continue }
    const rest = v.split(';').map((c) => c.trim()).filter((c) => c && !/^coop_t=/i.test(c)).join('; ')
    if (rest) aus[k] = rest
  }
  return aus
}

async function fensterOeffnen(): Promise<void> {
  const e = einstellungen()
  themaAnwenden(e)
  fenster = new BrowserWindow({
    width: e.fenster?.width ?? 1560, height: e.fenster?.height ?? 980, x: e.fenster?.x, y: e.fenster?.y,
    minWidth: 980, minHeight: 600, title: 'Coop Deck',
    // Grund (ground) des Themas, damit beim Start nichts aufblitzt.
    backgroundColor: th.GRUND[th.themaId(e.gestaltung, e.thema)],
    // macOS: eigene Kopfzeile mit den Ampelknöpfen darin. Sonst der Rahmen des Systems, die Menüleiste bleibt bis Alt verborgen.
    ...(MAC ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 14 } } : { autoHideMenuBar: true, icon: path.join(__dirname, '..', '..', 'build', 'icon.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, webviewTag: true, spellcheck: false },
  })
  // Das Deck öffnet nie ein zweites Browserfenster: was die Oberfläche als neues Fenster verlangt, wird ein Reiter rechts.
  fenster.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) melden('neuer-reiter', url)
    return { action: 'deny' }
  })
  fenster.on('close', () => {
    if (!fenster) return
    const b = fenster.getBounds()
    writeJson(EINSTELLUNGEN, { ...einstellungen(), fenster: b })
  })
  fenster.on('closed', () => { fenster = null })
  await fenster.loadFile(path.join(__dirname, '..', 'ui', 'index.html'))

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
      if (params.partition !== 'persist:coop' && params.partition !== 'persist:web') params.partition = 'persist:web'
    })
    if (wc.getType() === 'webview') {
      wc.setWindowOpenHandler(({ url }) => {
        melden('neuer-reiter', url)
        return { action: 'deny' }
      })
    }
  })

  app.whenReady().then(async () => {
    setzeSystemsprache(app.getPreferredSystemLanguages()[0])
    await deck.start()
    await serverStarten(deck)
    await mobil.anwenden()
    deck.bildgeber = bild
    deck.fensterbild = async (o) => {
      if (!fenster || fenster.isDestroyed()) throw new Error(t('befehl.bildOhneFenster'))
      // Für das Bild öffnet die Oberfläche kurz einen Dialog oder setzt ein Thema, danach stellt sie alles zurück.
      const vorbereiten = !!(o.zeige || o.thema)
      if (vorbereiten) { melden('fensterbild', o); await new Promise((r) => setTimeout(r, 700)) }
      try { return (await fenster.webContents.capturePage()).toPNG() } finally { if (vorbereiten) melden('fensterbild', { fertig: true }) }
    }

    // Das Mikrofon bekommt nur das Fenster des Decks selbst (VO-01), keine Artefaktansicht.
    session.defaultSession.setPermissionRequestHandler((wc, erlaubnis, cb) => cb(erlaubnis === 'media' && wc === fenster?.webContents))
    fern.on('taste', (taste: string) => melden('fernbedienung', (sprache().tasten ?? sp.TASTEN_VORGABE)[taste] ?? null, taste))
    fern.start(sprache().bruecke)
    app.on('before-quit', () => { fern.stop(); zuhoeren.stop(); sp.schweigen() })

    // Der Dateibrowser löscht nie endgültig: was er entfernt, liegt im Papierkorb des Systems.
    papierkorbSetzen((pfad) => shell.trashItem(pfad))

    // Eigene Seiten dürfen nichts aus dem Netz laden; das sichert zusätzlich zur CSP (SI-04).
    // Die eingebaute PDF-Anzeige lädt ihre eigenen Teile von zwei festen Adressen im Programm; das ist kein Netz.
    // Ohne sie bleibt ein PDF im Dateibrowser leer (gemessen am 03.12.2026). Mehr als diese beiden geht nicht durch.
    const PDF_ANZEIGE = /^(chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\/|chrome:\/\/resources\/)/
    session.fromPartition('persist:coop').webRequest.onBeforeRequest((d, cb) => {
      const u = new URL(d.url)
      const lokal = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'devtools:' || u.protocol === 'about:' || PDF_ANZEIGE.test(d.url)
      cb({ cancel: !lokal })
    })

    // Cookies trennen nicht nach Port: das des Decks trägt den Schlüssel zur Schnittstelle und ginge sonst an jeden Dienst
    // auf 127.0.0.1, den ein Artefakt zeigt (gemessen am 14.12.2026). Es geht nur an das Deck, und nur das Deck setzt es.
    for (const name of ['persist:coop', 'persist:web']) {
      const anfragen = session.fromPartition(name).webRequest
      const fremd = (url: string) => { try { return new URL(url).host !== `127.0.0.1:${deck.port}` } catch { return true } }
      anfragen.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: fremd(d.url) ? ohneDeckCookie(d.requestHeaders) : d.requestHeaders }))
      anfragen.onHeadersReceived((d, cb) => {
        if (!fremd(d.url) || !d.responseHeaders) return cb({})
        cb({ responseHeaders: Object.fromEntries(Object.entries(d.responseHeaders).map(([k, v]) => [k, k.toLowerCase() === 'set-cookie' ? v.filter((c) => !/^\s*coop_t\s*=/i.test(c)) : v])) })
      })
    }

    const eigene = lokaleMethoden({ fenster: () => fenster, deck }) as Record<string, (...args: unknown[]) => unknown>
    ipcMain.handle('deck', async (_e, name: string, ...args: unknown[]) => {
      const m = methoden[name] ?? eigene[name]
      if (!m) throw new Error(t('fehler.methodeUnbekannt', { name }))
      return m(...args)
    })
    ipcMain.on('eingabe', (_e, sid: string, data: string) => deck.sitzungen.eingabe(sid, data))
    ipcMain.on('groesse', (_e, sid: string, cols: number, rows: number) => deck.sitzungen.groesse(sid, cols, rows))

    for (const name of ['ausgabe', 'neu-verbunden', 'sitzung', 'schlange', 'eingang', 'dateien', 'zeigen', 'hinweis', 'frage', 'aktion', 'dienste']) {
      deck.on(name, (...args: unknown[]) => melden(name, ...args))
    }
    deck.on('sitzung', (s: { id: string; titel: string; achtung?: 'fertig' | 'wartet' }) => {
      if (s.achtung && gemeldet.get(s.id) !== s.achtung) benachrichtige(`Coop Deck — ${s.titel}`, t(s.achtung === 'fertig' ? 'nachricht.fertig' : 'nachricht.wartet'))
      gemeldet.set(s.id, s.achtung)
    })
    deck.on('frage', (_pid: string, f: { titel: string }) => benachrichtige(t('nachricht.frage'), f.titel))
    deck.on('melden', (kopf: string, text: string) => benachrichtige(`Coop Deck — ${kopf}`, text))
    // Was eine Session meldet, wird auch gesprochen, wenn das Vorlesen an ist: wer am Rechner sitzt, hört es, ohne hinzusehen.
    deck.on('gemeldet', (kopf: string, text: string) => { if (sprache().ausgabe) sp.sprechen(`${kopf}. ${text}`, sprache()) })
    deck.on('anfrage', (_pid: string, a: { titel: string; von: string }) => { if (a.von !== 'handy') benachrichtige(t('nachricht.anfrage'), a.titel) })
    await fensterOeffnen()
  })

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => { void mobil.stop(); deck.stop() })
}
