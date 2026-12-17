#!/usr/bin/env node
/**
 * Bildschirmfotos für README und Website aus einem erfundenen Vorführprojekt.
 *
 *   node scripts/bildschirmfotos.mjs [--sprache de|en] [--ziel docs/bilder] [--gestaltung neoncipher|bluecollar] [--dichte normal|kompakt]
 *     [--breite 1440] [--hoehe 900] [--behalten]
 *
 * Startet ein zweites Deck mit eigenem Zustandsordner, eigenem tmux-Server und eigenem Heimatverzeichnis
 * in einem Wegwerfordner, legt dort das Vorführprojekt an (scripts/bildschirmfotos/inhalt.mjs), tippt echte
 * coop-Befehle in ein Terminal und nimmt Fenster und Artefakte auf. Das laufende Deck und seine Projekte
 * bleiben unberührt. Ohne --sprache entstehen beide Sprachen nacheinander, je in `<ziel>/<sprache>/`.
 *
 * Das Fenster erscheint dabei kurz auf dem Bildschirm: ein verstecktes Fenster malt macOS nicht.
 * Das Vorführprojekt liegt für die Dauer des Laufs unter /tmp/coop-demo, damit in der Fußzeile ein kurzer Pfad steht.
 * Im Terminal steht eine einfache Shell an der Stelle einer CLI-Session: so kostet ein Lauf nichts
 * und zeigt kein Konto.
 */
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { INHALT } from './bildschirmfotos/inhalt.mjs'

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const wert = (n, vorgabe) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : vorgabe }
const sprachen = wert('sprache') ? [wert('sprache')] : ['en', 'de']
const ziel = path.resolve(wurzel, wert('ziel', 'docs/bilder'))
const behalten = args.includes('--behalten')
/** Gestaltung der Oberfläche in den Bildern; BlueCollar ist die schlichte mit den Themen bc-night und bc-day. */
const gestaltung = wert('gestaltung', 'neoncipher') === 'bluecollar' ? 'bluecollar' : 'neoncipher'
const [NACHT, TAG] = gestaltung === 'bluecollar' ? ['bc-night', 'bc-day'] : ['night', 'day']
/** Dichte der Oberfläche: normal oder kompakt für kleine Schirme. */
const dichte = wert('dichte', 'normal') === 'kompakt' ? 'kompakt' : 'normal'
const BREITE = Number(wert('breite')) || 1440
const HOEHE = Number(wert('hoehe')) || 900
/** Pixeldichte der Bilder, unabhängig vom Bildschirm. */
const DICHTE = 2
const ORT = path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'coop-demo')
const MARKE = '.bildschirmfotos'

const warte = (ms) => new Promise((r) => setTimeout(r, ms))
const freierPort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
async function bis(was, fn, ms = 20000) {
  const ende = Date.now() + ms
  for (;;) {
    try { const w = await fn(); if (w) return w } catch { /* noch nicht so weit */ }
    if (Date.now() > ende) throw new Error(`Zeit abgelaufen: ${was}`)
    await warte(200)
  }
}

/** Verbindung zum Fenster über das Debug-Protokoll: Ausdrücke in der Oberfläche auswerten, Maus und Tasten schicken. */
async function verbinden(port, was, passt) {
  const seite = await bis(was, async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(passt))
  const ws = new WebSocket(seite.webSocketDebuggerUrl)
  await new Promise((ok, nein) => { ws.onopen = ok; ws.onerror = nein })
  let nr = 0
  const offen = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    const o = offen.get(d.id)
    if (!o) return
    offen.delete(d.id)
    d.error ? o.nein(new Error(d.error.message)) : o.ok(d.result)
  }
  const sende = (method, params = {}) => new Promise((ok, nein) => { offen.set(++nr, { ok, nein }); ws.send(JSON.stringify({ id: nr, method, params })) })
  return {
    sende,
    /** Wertet einen Ausdruck in der Oberfläche aus; ein Versprechen wird abgewartet. */
    async js(ausdruck) {
      const r = await sende('Runtime.evaluate', { expression: ausdruck, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    },
    ruf(name, ...a) { return this.js(`kern.ruf(${JSON.stringify(name)}, ...${JSON.stringify(a)})`) },
    async klick(x, y) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await sende('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 })
    },
    text(t) { return sende('Input.insertText', { text: t }) },
    zu() { ws.close() },
  }
}

async function lauf(lang) {
  const inhalt = INHALT[lang]
  if (!inhalt) throw new Error(`Unbekannte Sprache: ${lang}`)
  // Fester, kurzer Ort: der Pfad des Projekts steht in der Fußzeile des Fensters.
  const tmp = ORT
  if (fs.existsSync(tmp)) {
    if (!fs.existsSync(path.join(tmp, MARKE))) throw new Error(`${tmp} gibt es schon und stammt nicht von diesem Skript.`)
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  fs.mkdirSync(tmp)
  fs.writeFileSync(path.join(tmp, MARKE), '')
  const heim = path.join(tmp, 'home')
  const zustand = path.join(tmp, 'zustand')
  const ordner = path.join(heim, 'projects')
  const socket = `coopdeck-fotos-${process.pid}`
  const aus = path.join(ziel, lang)
  fs.mkdirSync(ordner, { recursive: true })
  fs.mkdirSync(zustand, { recursive: true })
  fs.mkdirSync(aus, { recursive: true })
  for (const n of inhalt.nachbarn) fs.mkdirSync(path.join(ordner, n, '.git'), { recursive: true })
  // Schlichte Eingabeaufforderung, nichts aus dem Profil dieses Rechners.
  fs.writeFileSync(path.join(heim, '.zshrc'), "PROMPT='%1~ %# '\nunsetopt PROMPT_SP\n")
  fs.writeFileSync(path.join(heim, '.zprofile'), '')
  const schreibe = (datei, daten) => fs.writeFileSync(path.join(zustand, datei), JSON.stringify(daten, null, 2))
  schreibe('projekte.json', { format: 1, daten: { wurzeln: [ordner], projekte: {} } })
  schreibe('einstellungen.json', { format: 1, daten: { anzeigesprache: lang, name: inhalt.nutzer, ohneRueckfragen: false, mobil: { an: true, port: await freierPort() } } })
  // Name des Rechners im Fuß: ein Vorführname, nie der Rechnername dieses Systems.
  schreibe('rechner.json', { format: 1, kennung: '0123456789abcdef0123456789abcdef', name: lang === 'de' ? 'schreibtisch' : 'desk' })
  schreibe('oberflaeche.json', { gestaltung, thema: 'dunkel', dichte, alleProjekteOffen: true, layout: {}, fenster: { width: BREITE, height: HOEHE } })

  const debugPort = await freierPort()
  const umgebung = { ...process.env, HOME: heim, COOP_DECK_HOME: zustand, COOP_DECK_SOCKET: socket, COOP_DECK_DEBUG_PORT: String(debugPort), COOP_DECK_SPRACHE: lang, SHELL: '/bin/zsh' }
  for (const k of Object.keys(umgebung)) if (/^(COOP_PROJEKT|COOP_SITZUNG|COOP_PROJEKT_ID|ZDOTDIR|TMUX|TMUX_PANE)$/.test(k)) delete umgebung[k]
  const electron = path.join(wurzel, 'node_modules', '.bin', 'electron')
  const deck = spawn(electron, [wurzel, `--force-device-scale-factor=${DICHTE}`], { env: umgebung, stdio: ['ignore', 'ignore', 'inherit'] })
  let f
  try {
    f = await verbinden(debugPort, 'Fenster des Decks', (z) => z.type === 'page' && /\/ui\/index\.html/.test(z.url))
    const verbindung = await bis('Verbindungsdatei', () => JSON.parse(fs.readFileSync(path.join(zustand, 'verbindung.json'), 'utf-8')))
    await bis('Oberfläche', () => f.js('typeof kern === "object" && !!document.querySelector(".kopf, header, #app > *")'))

    // --- Vorführprojekt anlegen -------------------------------------------
    const { projekt } = await f.ruf('projektAusVorlage', { ordner, name: inhalt.projekt, vorlage: inhalt.vorlage, git: false })
    const pfad = projekt.pfad
    const pid = projekt.id
    let sitzung
    const coop = async (argv) => {
      const r = await (await fetch(`http://127.0.0.1:${verbindung.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': verbindung.token }, body: JSON.stringify({ argv, projektPfad: pfad, sitzung }) })).json()
      if (r.code) throw new Error(`coop ${argv.join(' ')}: ${r.aus}`)
      return String(r.aus ?? '').trim()
    }
    await f.ruf('projektAendern', pid, { autostart: 'nein' })
    const liste = await f.ruf('projekteSuchen')
    const fav = liste.find((p) => p.name === inhalt.favorit)
    if (fav) await f.ruf('projektAendern', fav.id, { favorit: true })

    fs.writeFileSync(path.join(pfad, 'PROJEKT.md'), inhalt.blatt)
    fs.writeFileSync(path.join(pfad, inhalt.dokumentDatei), inhalt.dokument)
    const artefakte = {}
    for (const a of (await f.ruf('projektOeffnen', pid)).artefakte) artefakte[a.typ] = a
    for (const typ of ['fragebogen', 'review', 'uebergabe']) artefakte[typ] = await f.ruf('artefaktNeu', pid, { typ, titel: inhalt.titel[typ] })
    const daten = (typ) => path.join(pfad, '.coop', 'artefakte', artefakte[typ].id, 'daten.json')
    for (const typ of ['roadmap', 'fragebogen', 'review']) fs.writeFileSync(daten(typ), JSON.stringify(inhalt[typ], null, 2) + '\n')

    // --- Session: eine Shell, in die echte Befehle getippt werden ----------
    sitzung = (await f.ruf('sitzungStarten', { projektId: pid, art: 'terminal', titel: 'Terminal' })).id
    await coop(['uebergabe', inhalt.uebergabe.stand, ...inhalt.uebergabe.offen.flatMap((o) => ['--offen', o]), '--naechster', inhalt.uebergabe.naechster])
    const reiter = ['projektblatt', 'dokument', 'roadmap'].map((typ) => ({ art: 'artefakt', id: artefakte[typ].id, titel: artefakte[typ].titel }))
    await f.ruf('layoutSpeichern', pid, { reiter, aktiv: `a:${artefakte.roadmap.id}`, teilung: 0.42, sicht: 'beide', verknuepfungen: {} })
    await f.js('location.reload()')
    await warte(2500)
    await bis('Terminal', () => f.js('!!document.querySelector(".xterm")'))
    await warte(1500)
    const tippe = async (zeile, pause = 1200) => { await f.js(`kern.eingabe(${JSON.stringify(sitzung)}, ${JSON.stringify(zeile + '\r')})`); await warte(pause) }
    // Strg-U davor: leert die Zeile, falls das Terminal beim Verbinden etwas hineingeschrieben hat.
    for (const z of inhalt.terminal) await tippe('\x15' + z, 1500)
    await warte(800)

    // --- Aufnahmen ---------------------------------------------------------
    const nimm = async (name, argv) => {
      const datei = await coop(['bild', ...argv])
      fs.copyFileSync(datei.split('\n').pop().trim(), path.join(aus, `${name}.png`))
      console.log(`${lang}/${name}.png`)
    }
    // Die Frage aus dem Terminal hat den Eingang geöffnet.
    await f.js('document.querySelector(".eingang header button")?.click()')
    await warte(400)
    await nimm('deck', ['--fenster'])
    // Das Thema wirklich umschalten statt nur für das Bild: erst dann folgen auch die Artefaktseiten.
    const thema = async (ziel) => {
      for (let i = 0; i < 4 && (await f.js('document.documentElement.dataset.theme')) !== ziel; i++) {
        await f.js(`document.querySelector('.kopf button:has(.ic-moon), .kopf button:has(.ic-sun)').click()`)
        await warte(700)
      }
      if ((await f.js('document.documentElement.dataset.theme')) !== ziel) throw new Error(`Thema ${ziel} nicht erreicht`)
      await warte(1800)
    }
    await thema(TAG)
    await nimm('deck-day', ['--fenster'])
    await thema(NACHT)

    await coop(inhalt.eingang.frage)
    await coop(inhalt.eingang.hinweis)
    await coop(inhalt.eingang.anfrage)
    await warte(600)
    await nimm('eingang', ['--fenster', '--zeige', 'eingang'])
    await warte(600)

    // --- Marken auf einem Dokument: zwei Punkte gesetzt, je ein Satz dazu ---
    // Mehr Platz für das Dokument: Hinweisbänder zu, Projektleiste weg.
    await f.js(`(() => { for (const k of document.querySelectorAll('.band button:last-of-type')) k.click(); document.querySelector('.kopf button.flach').click() })()`)
    await coop(['zeigen', artefakte.dokument.id])
    await warte(1500)
    // Die Ansicht ist ein eigenes Ziel des Debug-Protokolls: ein Klick im Fenster des Decks erreicht sie nicht.
    const ansicht = await verbinden(debugPort, 'Ansicht des Dokuments', (z) => z.type === 'webview' && z.url.includes(`/a/${artefakte.dokument.id}/`))
    for (let i = 0; i < inhalt.marken.length; i++) {
      const [stelle, satz] = inhalt.marken[i]
      await f.js(`(() => { const k = [...document.querySelectorAll('.werkzeugleiste button')].filter((b) => !b.classList.contains('icon') && !b.classList.contains('klappe'))[0]; if (!k.classList.contains('an')) k.click() })()`)
      await warte(400)
      // Erst jetzt messen: das Rückmeldefeld hat die Ansicht kleiner gemacht.
      const p = await ansicht.js(`(() => { const e = [...document.querySelectorAll('[data-coop-ref]')].filter((x) => x.textContent.includes(${JSON.stringify(stelle)})).pop(); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.4), y: Math.round(r.top + r.height / 2) } })()`)
      if (!p) throw new Error(`Stelle für die Marke nicht gefunden: ${stelle}`)
      await ansicht.klick(p.x, p.y)
      await bis(`Marke ${i + 1}`, () => f.js(`!!document.querySelector('input[data-marke="${i + 1}"]')`), 5000)
      await f.js(`document.querySelector('input[data-marke="${i + 1}"]').focus()`)
      await f.text(satz)
      await warte(300)
    }
    ansicht.zu()
    await f.js('document.activeElement?.blur()')
    await warte(500)
    await nimm('rueckmeldung', ['--fenster'])

    // Kompakt zeigt die Artefakte in der Breite, die sie neben dem Terminal auf dem Schirm haben: halb so breit wie das Fenster.
    const seite = dichte === 'kompakt' ? [String(Math.round(BREITE / 2)), String(HOEHE - 60)] : ['1200', '820']
    for (const typ of ['roadmap', 'projektblatt', 'dokument', 'fragebogen', 'review', 'uebergabe']) await nimm(typ, [artefakte[typ].id, '--breite', seite[0], '--hoehe', seite[1]])

    const mobil = await f.ruf('mobilLage')
    if (!mobil.link) throw new Error(`Die Seite fürs Handy läuft nicht: ${mobil.fehler ?? ''}`)
    await nimm('handy', [mobil.link, '--breite', '390', '--hoehe', '800'])
  } finally {
    f?.zu()
    deck.kill('SIGTERM')
    // Der Kern läuft seit R-59 als eigener Prozess und überlebt das Fenster: eigens anhalten.
    try { execFileSync(process.execPath, [path.join(wurzel, 'dist', 'cli', 'coop.js'), 'kern', 'stop'], { env: umgebung, stdio: 'ignore' }) } catch { /* lief nicht */ }
    await warte(800)
    try { execFileSync('tmux', ['-L', socket, 'kill-server'], { stdio: 'ignore' }) } catch { /* lief nicht mehr */ }
    if (behalten) console.log(`Wegwerfordner bleibt: ${tmp}`)
    else fs.rmSync(tmp, { recursive: true, force: true })
  }
}

if (!fs.existsSync(path.join(wurzel, 'dist', 'shell', 'main.js'))) { console.error('Erst bauen: npm run build'); process.exit(2) }
for (const lang of sprachen) await lauf(lang)
