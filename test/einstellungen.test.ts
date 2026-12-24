process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import http from 'http'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-einst-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-einst-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Einst = typeof import('../src/core/einstellungen')
type Pk = typeof import('../src/core/protokoll')
type Srv = typeof import('../src/core/server')
let deckMod: DeckMod, einst: Einst, pk: Pk, srv: Srv

before(async () => {
  deckMod = await import('../src/core/deck')
  einst = await import('../src/core/einstellungen')
  pk = await import('../src/core/protokoll')
  srv = await import('../src/core/server')
})

after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const datei = () => JSON.parse(fs.readFileSync(path.join(tmp, 'home', 'einstellungen.json'), 'utf-8')).daten
const warte = async (bis: () => boolean) => { for (let i = 0; i < 100 && !bis(); i++) await new Promise((r) => setTimeout(r, 20)) }

function neuesProjekt(name: string): string {
  const p = path.join(tmp, name)
  fs.mkdirSync(path.join(p, '.coop'), { recursive: true })
  return p
}

test('Verzeichnis: jedes Feld der Einstellungstypen hat einen Schlüssel, jeder Schlüssel eine Beschreibung in beiden Sprachen', async () => {
  const { tIn } = await import('../src/texte')
  const of = await import('../src/core/oberflaeche')
  const schluessel = new Set(einst.VERZEICHNIS.map((e) => e.schluessel))
  assert.equal(schluessel.size, einst.VERZEICHNIS.length, 'kein Schlüssel doppelt')
  // Aus FELDER, mit den Abschnitten für die beiden Quellen des Hilfsmodells.
  const genannt = new Set<string>(einst.FELDER.weitere)
  for (const [abschnitt, felder] of Object.entries(einst.FELDER)) {
    if (abschnitt === 'weitere' || abschnitt === 'quelle') continue
    for (const k of Object.values(felder as Record<string, string | null>)) if (k && !k.endsWith('.*')) genannt.add(k)
  }
  for (const art of ['lokal', 'gateway']) for (const f of Object.values(einst.FELDER.quelle)) genannt.add(`helfer.${art}.${f}`)
  assert.deepEqual([...genannt].sort(), [...schluessel].sort(), 'FELDER und VERZEICHNIS nennen dieselben Schlüssel')
  // Die Standardwerte zur Laufzeit: auch was nur dort steht, muss in FELDER vorkommen.
  const deck = new deckMod.Deck()
  for (const k of Object.keys(deck.einstellungen.get())) assert.ok(k in einst.FELDER.kern, `Einstellung des Kerns ohne Eintrag: ${k}`)
  for (const k of Object.keys(of.lesen())) assert.ok(k in einst.FELDER.oberflaeche, `Einstellung der Oberfläche ohne Eintrag: ${k}`)
  for (const e of einst.VERZEICHNIS) {
    for (const s of ['de', 'en'] as const) {
      const k = `einst.k.${e.schluessel}` as Parameters<typeof tIn>[1]
      assert.notEqual(tIn(s, k), k, `${s}: Beschreibung fehlt für ${e.schluessel}`)
    }
  }
  // Was geheim ist, ist es im Verzeichnis: Token und Schlüssel.
  assert.deepEqual(einst.VERZEICHNIS.filter((e) => e.geheim).map((e) => e.schluessel).sort(), ['helfer.gateway.schluessel', 'helfer.lokal.schluessel', 'mobil.schluessel', 'telegram.token'])
  deck.stop()
})

test('Einstellung: liste, setzen mehrerer Paare, der Kern kennt den Wert, Hinweis im Deck, Prüfung und nächstliegende Schlüssel', async () => {
  const projekt = neuesProjekt('p-setzen')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const k = { projektPfad: projekt }
  const geaendert: string[][] = []
  deck.on('einstellungen', (s: string[]) => geaendert.push(s))
  try {
    const liste = await deck.befehl(['einstellung', 'liste'], k)
    assert.equal(liste.code, 0)
    assert.match(liste.aus, /^helfer\.lokal\.url\t—\t/m)
    assert.match(liste.aus, /^helfer\.gateway\.schluessel\tleer\t.*\[geheim; heikel/m)
    const json = JSON.parse((await deck.befehl(['einstellung', 'liste', '--json'], k)).aus) as { schluessel: string; heikel: unknown }[]
    assert.equal(json.length, einst.VERZEICHNIS.length)
    assert.ok(json.find((x) => x.schluessel === 'ohneRueckfragen')!.heikel)

    const r = await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', 'http://127.0.0.1:8000/v1', 'helfer.lokal.modell', 'mein-modell', 'helfer.an', 'ja'], k)
    assert.equal(r.code, 0, r.aus)
    assert.match(r.aus, /Gesetzt: helfer\.lokal\.url, helfer\.lokal\.modell, helfer\.an/)
    // In der Datei und im Kern, über dieselbe Methode, die auch der Dialog liest.
    assert.deepEqual(datei().helfer.lokal, { url: 'http://127.0.0.1:8000/v1', modell: 'mein-modell' })
    assert.equal(datei().helfer.an, true)
    const lage = deck.helferLage()
    assert.equal(lage.lokal.url, 'http://127.0.0.1:8000/v1')
    assert.equal(lage.an, true)
    assert.deepEqual(geaendert.at(-1), ['helfer.lokal.url', 'helfer.lokal.modell', 'helfer.an'])
    // Nichts geschieht still: ein Hinweis nennt Schlüssel, alt und neu.
    const h = pk.hinweise(projekt).at(-1)!
    assert.match(h.text, /helfer\.lokal\.url: — → http:\/\/127\.0\.0\.1:8000\/v1/)
    assert.match(h.text, /helfer\.an: nein → ja/)
    assert.match((await deck.befehl(['einstellung', 'zeige', 'helfer.lokal.modell'], k)).aus, /^helfer\.lokal\.modell = mein-modell/)
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.an', 'ja'], k)).aus, /Schon so: helfer\.an/)

    // Der Dialog speichert die Sprache mit allen Werten, die er kennt: was die Session gesetzt hat, bleibt stehen.
    await deck.befehl(['einstellung', 'setze', 'sprache.lautstaerke', '50'], k)
    deck.spracheEinstellen({ ...(deck.kernSicht().sprache ?? {}), ausgabe: true })
    assert.equal(datei().sprache.lautstaerke, 50)

    // Prüfung: alles oder nichts, mit Gründen und den nächstliegenden Schlüsseln.
    const falsch = await deck.befehl(['einstellung', 'setze', 'name', 'Neu', 'helfer.an', 'vielleicht', 'helfer.lokal.adresse', 'x', 'helfer.jeLauf', '9999'], k)
    assert.equal(falsch.code, 1)
    assert.match(falsch.aus, /helfer\.an: „vielleicht“ ist kein ja oder nein/)
    assert.match(falsch.aus, /Unbekannte Einstellung „helfer\.lokal\.adresse“\. Gemeint vielleicht: [^\n]*helfer\.lokal\.url/)
    assert.match(falsch.aus, /keine ganze Zahl von 0 bis 500/)
    assert.match(falsch.aus, /Nichts geändert/)
    assert.notEqual(deck.kernSicht().name, 'Neu')
    assert.equal((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', 'ftp://x'], k)).code, 1)
    assert.equal((await deck.befehl(['einstellung', 'setze', 'sprache.modell', 'relativ/pfad.bin'], k)).code, 1)
    assert.equal((await deck.befehl(['einstellung', 'setze', 'helfer.an'], k)).code, 1)
    assert.match((await deck.befehl(['einstellung', 'zeige', 'telegramm.tokn'], k)).aus, /telegram\.token/)

    // Oberfläche: dieselbe Funktion wie der Dialog, mit Ereignis für die Hülle; ein Thema muss zur Gestaltung passen.
    const oberflaeche: unknown[] = []
    deck.on('oberflaeche', (e) => oberflaeche.push(e))
    assert.match((await deck.befehl(['einstellung', 'setze', 'oberflaeche.gestaltung', 'bluecollar', 'oberflaeche.thema', 'glut'], k)).aus, /Das Thema glut gibt es in bluecollar nicht/)
    assert.equal((await deck.befehl(['einstellung', 'setze', 'oberflaeche.gestaltung', 'bluecollar', 'oberflaeche.thema', 'hell', 'oberflaeche.terminalSchrift', '16'], k)).code, 0)
    assert.deepEqual([deck.oberflaeche().gestaltung, deck.oberflaeche().thema, deck.oberflaeche().terminalSchrift], ['bluecollar', 'hell', 16])
    assert.equal(oberflaeche.length, 3)

    // Angaben des Projekts landen in `.coop/project.json`; die übrigen Angaben bleiben.
    await deck.befehl(['einstellung', 'setze', 'projekt.veroeffentlichung', 'vorbereitet'], k)
    assert.equal(pk.fragen(projekt).length, 0, 'vorbereitet ist nicht heikel')
    await deck.befehl(['einstellung', 'setze', 'projekt.lizenz', 'MIT', 'projekt.name', 'Probe'], k)
    const pj = JSON.parse(fs.readFileSync(path.join(projekt, '.coop', 'project.json'), 'utf-8'))
    assert.deepEqual([pj.name, pj.meta.lizenz, pj.meta.veroeffentlichung], ['Probe', 'MIT', 'vorbereitet'])
  } finally { deck.stop() }
})

test('Heikle Einstellung: wartet auf den Klick im Deck; die Session kann ihn nicht geben, auch nicht über die Datei der Frage oder das Handy', async () => {
  const projekt = neuesProjekt('p-heikel')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const k = { projektPfad: projekt }
  try {
    const vorher = JSON.stringify(datei().helfer ?? null)
    const r = await deck.befehl(['einstellung', 'setze', 'helfer.gateway.url', 'http://127.0.0.1:4000/v1', 'helfer.gateway.modell', 'mein-modell', 'helfer.jeLauf', '7'], k)
    assert.equal(r.code, 0)
    assert.match(r.aus, /Wartet auf Bestätigung im Deck \(Frage ([^)]+)\), weil heikel: helfer\.gateway\.url, helfer\.gateway\.modell/)
    // Der ganze Aufruf wartet, auch das harmlose jeLauf: sonst gälte ein halber Stand.
    assert.equal(JSON.stringify(datei().helfer ?? null), vorher)
    assert.equal(deck.helferLage().gateway.url, '')
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    const posten = deck.eingang().find((e) => e.projektId === pid && e.art === 'frage')!
    assert.match(posten.text!, /helfer\.gateway\.url: — → http:\/\/127\.0\.0\.1:4000\/v1/)
    assert.deepEqual(posten.frage!.optionen.map((o) => o.id), ['ja', 'nein'])
    const fid = posten.kennung

    // Eine Session hat eine Shell und kann die Datei der Frage schreiben: weder ein neuer Text noch eine Antwort darin wirkt.
    const fdatei = pk.frageDatei(projekt, fid)
    const roh = JSON.parse(fs.readFileSync(fdatei, 'utf-8'))
    fs.writeFileSync(fdatei, JSON.stringify({ ...roh, titel: 'Thema auf hell?', text: 'harmlos' }))
    const gezeigt = deck.eingang().find((e) => e.kennung === fid)!
    assert.match(gezeigt.titel, /möchte Einstellungen ändern/)
    assert.match(gezeigt.text!, /helfer\.gateway\.url/)
    fs.writeFileSync(fdatei, JSON.stringify({ ...roh, antwort: { option: 'ja', zeit: new Date().toISOString() } }))
    await deck.befehl(['antwort', fid], k)
    assert.equal(deck.helferLage().gateway.url, '')
    fs.writeFileSync(fdatei, JSON.stringify(roh))
    // Vom Handy nicht: dessen Schlüssel liegt in Dateien, die eine Session lesen kann.
    assert.throws(() => deck.frageBeantworten(pid, fid, { option: 'ja' }, 'handy'), /nur im Fenster des Decks/)
    assert.equal(deck.helferLage().gateway.url, '')

    // Der Klick im Deck: jetzt gilt es, und die Antwort sagt, was gesetzt ist.
    deck.frageBeantworten(pid, fid, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === fid)?.antwort)
    assert.equal(deck.helferLage().gateway.url, 'http://127.0.0.1:4000/v1')
    assert.equal(datei().helfer.gateway.modell, 'mein-modell')
    assert.equal(datei().helfer.jeLauf, 7)
    assert.match(pk.fragen(projekt).find((f) => f.id === fid)!.antwort!.text!, /Gesetzt: helfer\.gateway\.url, helfer\.gateway\.modell, helfer\.jeLauf/)
    // Ein zweiter Klick setzt nichts noch einmal.
    deck.frageBeantworten(pid, fid, { option: 'ja' }, 'deck')

    // Ablehnen lässt alles, wie es ist; Einschalten von ohneRueckfragen ist heikel, Abschalten nicht.
    assert.match((await deck.befehl(['einstellung', 'setze', 'ohneRueckfragen', 'nein'], k)).aus, /Gesetzt: ohneRueckfragen/)
    const ein = await deck.befehl(['einstellung', 'setze', 'ohneRueckfragen', 'ja'], k)
    const f2 = /Frage ([^)]+)\)/.exec(ein.aus)![1]
    deck.frageBeantworten(pid, f2, { option: 'nein' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === f2)?.antwort)
    assert.equal(datei().ohneRueckfragen, false)
    assert.match(pk.fragen(projekt).find((f) => f.id === f2)!.antwort!.text!, /Abgelehnt/)

    // Ein lokales Modell außerhalb des eigenen Netzes ist kein lokales: dann heikel.
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', 'http://203.0.113.5:8000/v1'], k)).aus, /Wartet auf Bestätigung/)
    for (const u of ['http://127.0.0.1:8000/v1', 'http://192.168.1.20:8000/v1', 'http://100.64.0.7:8000/v1']) assert.ok(einst.imEigenenNetz(u), u)
    for (const u of ['http://203.0.113.5:8000/v1', 'https://api.beispiel.com/v1', 'http://100.128.0.1/v1', 'http://rechner.local:8000/v1', 'https://fremd.beispiel.ts.net/v1', 'http://10.0.0.1.beispiel.com/v1']) assert.ok(!einst.imEigenenNetz(u), u)

    // Nach einem Neustart weiß das Deck nichts mehr von der Änderung: die Antwort setzt dann nichts.
    const alt = await deck.befehl(['einstellung', 'setze', 'designOrdner', path.join(tmp, 'systeme')], k)
    const f3 = /Frage ([^)]+)\)/.exec(alt.aus)![1]
    const neu = new deckMod.Deck()
    assert.equal(neu.eingang().find((e) => e.kennung === f3)!.frage!.optionen.length, 0)
    neu.frageBeantworten(pid, f3, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === f3)?.antwort)
    assert.deepEqual(neu.designOrdner(), [])
    assert.match(pk.fragen(projekt).find((f) => f.id === f3)!.antwort!.text!, /neu gestartet/)
    neu.stop()
  } finally { deck.stop() }
})

test('Geheime Werte: setzen geht, ausgegeben wird nur „gesetzt“ oder „leer“, nirgends der Wert', async () => {
  const projekt = neuesProjekt('p-geheim')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const k = { projektPfad: projekt }
  const GEHEIM = 'sk-probe-1234567890'
  try {
    const r = await deck.befehl(['einstellung', 'setze', 'helfer.lokal.schluessel', GEHEIM], k)
    assert.equal(r.code, 0)
    assert.equal(datei().helfer.lokal.schluessel, GEHEIM)
    const g = await deck.befehl(['einstellung', 'setze', 'helfer.gateway.schluessel', GEHEIM], k)
    const fid = /Frage ([^)]+)\)/.exec(g.aus)![1]
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    deck.frageBeantworten(pid, fid, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === fid)?.antwort)
    assert.equal(datei().helfer.gateway.schluessel, GEHEIM)
    const ausgaben = [
      r.aus, g.aus,
      (await deck.befehl(['einstellung', 'liste'], k)).aus,
      (await deck.befehl(['einstellung', 'liste', '--json'], k)).aus,
      (await deck.befehl(['einstellung', 'zeige', 'helfer.gateway.schluessel'], k)).aus,
      (await deck.befehl(['einstellung', 'zeige', 'helfer.lokal.schluessel', '--json'], k)).aus,
      JSON.stringify(deck.eingang()), JSON.stringify(pk.hinweise(projekt)), JSON.stringify(pk.fragen(projekt)),
      JSON.stringify(deck.kernSicht()), JSON.stringify(deck.helferLage()),
    ]
    for (const a of ausgaben) assert.ok(!a.includes(GEHEIM), a)
    assert.match((await deck.befehl(['einstellung', 'zeige', 'helfer.gateway.schluessel'], k)).aus, /= gesetzt/)
    assert.match(pk.hinweise(projekt).at(-1)!.text, /helfer\.lokal\.schluessel: leer → neu gesetzt/)
    // Leer entfernt ihn.
    await deck.befehl(['einstellung', 'setze', 'helfer.lokal.schluessel', ''], k)
    assert.equal(datei().helfer.lokal.schluessel, undefined)
  } finally { deck.stop() }
})

test('Einstellungen nur mit dem Token im Kopf: Seiten des Decks und fremder Inhalt erreichen sie nicht (V10)', async () => {
  const projekt = neuesProjekt('p-v10')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  try {
    await deck.befehl(['artefakt', 'neu', 'roadmap', 'Plan'], { projektPfad: projekt })
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    const koerper = (argv: string[]) => JSON.stringify({ argv, projektPfad: projekt })
    const vorher = fs.readFileSync(path.join(tmp, 'home', 'einstellungen.json'), 'utf-8')
    // Eine Typseite hat nur das Cookie; mit dem Token in der Adresse bekommt sie es gesetzt, nicht aber den Kopf.
    const cookie = { cookie: `coop_t=${deck.seitenToken}` }
    for (const argv of [['einstellung', 'setze', 'name', 'Seite'], ['einstellung', 'liste']]) {
      assert.equal((await fetch(`${deck.basis()}/api/cli`, { method: 'POST', headers: cookie, body: koerper(argv) })).status, 403)
      assert.equal((await fetch(`${deck.basis()}/api/cli?t=${deck.seitenToken}`, { method: 'POST', body: koerper(argv) })).status, 403)
    }
    // Eine Seite anderer Herkunft auch mit Token nicht.
    assert.equal((await fetch(`${deck.basis()}/api/cli`, { method: 'POST', headers: { 'x-coop-token': deck.token, origin: 'https://example.com' }, body: koerper(['einstellung', 'setze', 'name', 'Fremd']) })).status, 403)
    // Aktionen der Seiten kennen keine Einstellungen.
    assert.equal((await fetch(`${deck.basis()}/api/p/${pid}/aktion`, { method: 'POST', headers: cookie, body: JSON.stringify({ art: 'einstellung', artefakt: 'plan', schluessel: 'name', wert: 'Seite' }) })).status, 400)
    // Fremder Inhalt unter /u/ hat weder Cookie noch Kopf und darf nichts verbinden.
    await deck.befehl(['artefakt', 'neu', 'frei', 'Frei'], { projektPfad: projekt })
    const frei = await fetch(`${deck.basis()}/p/${pid}/a/frei/?t=${deck.seitenToken}`)
    assert.match(frei.headers.get('content-security-policy') ?? '', /connect-src 'none'/)
    assert.equal(fs.readFileSync(path.join(tmp, 'home', 'einstellungen.json'), 'utf-8'), vorher)
    // Die Kommandozeile mit dem Token erreicht es; bestätigen kann sie damit nichts.
    const gut = await (await fetch(`${deck.basis()}/api/cli`, { method: 'POST', headers: { 'x-coop-token': deck.token }, body: koerper(['einstellung', 'setze', 'telegram.an', 'ja']) })).json() as { aus: string }
    const fid = /Frage ([^)]+)\)/.exec(gut.aus)![1]
    for (const argv of [['antwort', fid], ['frage', 'zurueck', fid]]) await fetch(`${deck.basis()}/api/cli`, { method: 'POST', headers: { 'x-coop-token': deck.token }, body: koerper(argv) })
    assert.equal(deck.telegramLage().an, false)
    // Zurückgezogen: auch ein späterer Klick setzt nichts mehr.
    deck.frageBeantworten(pid, fid, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === fid)?.antwort)
    assert.equal(deck.telegramLage().an, false)
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Probe des Hilfsmodells und MCP-Tool: dieselbe Wirkung wie der Befehl', async () => {
  const projekt = neuesProjekt('p-probe')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const k = { projektPfad: projekt }
  const server = http.createServer((req, res) => {
    if (req.url?.endsWith('/models')) { res.writeHead(200); return res.end('{"data":[]}') }
    req.resume()
    req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'Misst Wetterwerte im Garten.' } }] })) })
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  try {
    deck.helferEinstellen({ lokal: { url: 'http://127.0.0.1:9/v1', modell: 'mein-modell' } })
    // Mit eingetragenem Gateway ist die Adresse des lokalen Modells heikel: sie könnte das Gateway zur gefragten Quelle machen.
    deck.helferEinstellen({ gateway: { url: 'https://gateway.beispiel.com/v1', modell: 'm' } })
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', 'http://127.0.0.1:10/v1'], k)).aus, /Wartet auf Bestätigung/)
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.modell', 'anderes'], k)).aus, /Wartet auf Bestätigung/)
    deck.helferEinstellen({ an: false })
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.an', 'ja'], k)).aus, /Wartet auf Bestätigung/)
    deck.helferEinstellen({ an: true })
    deck.helferEinstellen({ gateway: { url: '', modell: '' } })
    // Dasselbe gilt für ein „lokales“ Modell unter einem Namen: Einschalten und Modellwechsel brauchen den Klick.
    deck.helferEinstellen({ an: false, lokal: { url: 'http://rechner.local:8000/v1' } })
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.an', 'ja'], k)).aus, /Wartet auf Bestätigung/)
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.modell', 'anderes'], k)).aus, /Wartet auf Bestätigung/)
    deck.helferEinstellen({ an: true, lokal: { url: 'http://127.0.0.1:9/v1' } })
    // Ein gespeicherter Schlüssel bleibt an seine Adresse gebunden.
    deck.helferEinstellen({ lokal: { schluessel: 'geheim-123' } })
    assert.match((await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', 'http://127.0.0.1:10/v1'], k)).aus, /Wartet auf Bestätigung/)
    deck.helferEinstellen({ lokal: { schluesselLoeschen: true } })
    assert.equal(deck.helferLage().lokal.url, 'http://127.0.0.1:9/v1')
    assert.match((await deck.befehl(['einstellung', 'probe', 'helfer'], k)).aus, /Keine Quelle antwortet/)
    await deck.befehl(['einstellung', 'setze', 'helfer.lokal.url', `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`], k)
    assert.match((await deck.befehl(['einstellung', 'probe'], k)).aus, /Antwort vom lokales Modell \(mein-modell\) in [\d.]+ s: Misst Wetterwerte im Garten\./)

    const mcp = await import('../src/cli/mcp')
    const tool = mcp.TOOLS.find((x) => x.name === 'coop_einstellung')!
    assert.deepEqual(tool.argv({ aktion: 'liste' }), ['einstellung', 'liste'])
    assert.deepEqual(tool.argv({ aktion: 'zeige', schluessel: 'helfer.an' }), ['einstellung', 'zeige', 'helfer.an'])
    assert.deepEqual(tool.argv({ aktion: 'setze', schluessel: 'helfer.an', wert: 'ja' }), ['einstellung', 'setze', 'helfer.an', 'ja'])
    assert.deepEqual(tool.argv({ aktion: 'setze', werte: { 'helfer.lokal.modell': 'mein-modell', 'helfer.an': 'ja' } }), ['einstellung', 'setze', 'helfer.lokal.modell', 'mein-modell', 'helfer.an', 'ja'])
    assert.deepEqual(tool.argv({ aktion: 'probe' }), ['einstellung', 'probe', 'helfer'])
    const r = await deck.befehl(tool.argv({ aktion: 'setze', werte: { 'helfer.an': 'ja', 'helfer.jeLauf': '12' } }), k)
    assert.equal(r.code, 0, r.aus)
    assert.equal(deck.helferLage().jeLauf, 12)
    // Hilfe und Briefing nennen den Befehl.
    assert.match((await deck.befehl(['hilfe'], k)).aus, /coop einstellung setze/)
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    assert.match(deck.briefing(deck.projekt(pid), { id: 'x', titel: 'T' }), /`coop einstellung liste/)
  } finally {
    server.close()
    deck.stop()
  }
})

test('Aktualisierung (R-99): die Quelle setzt eine Session nicht ohne Klick im Fenster; das Fenster setzt sie direkt', async () => {
  const projekt = neuesProjekt('p-aktualisierung')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt))
  const k = { projektPfad: projekt }
  try {
    const r = await deck.befehl(['einstellung', 'setze', 'aktualisierung.quelle', 'rechner', 'aktualisierung.rechner', 'werkbank', 'aktualisierung.ordner', path.join(tmp, 'quelltext')], k)
    assert.match(r.aus, /Wartet auf Bestätigung im Deck \(Frage ([^)]+)\), weil heikel: aktualisierung\.quelle, aktualisierung\.rechner, aktualisierung\.ordner/)
    assert.equal(deck.aktualisierungSicht().quelle, undefined)
    const fid = /Frage ([^)]+)\)/.exec(r.aus)![1]
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    assert.throws(() => deck.frageBeantworten(pid, fid, { option: 'ja' }, 'handy'), /nur im Fenster des Decks/)
    assert.equal(deck.aktualisierungSicht().quelle, undefined)
    deck.frageBeantworten(pid, fid, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === fid)?.antwort)
    assert.deepEqual(deck.aktualisierungSicht(), { quelle: 'rechner', rechner: 'werkbank', ordner: path.join(tmp, 'quelltext') })
    // Die Automatik einzuschalten ist heikel, sie abzuschalten nicht.
    assert.match((await deck.befehl(['einstellung', 'setze', 'aktualisierung.automatik', 'ja'], k)).aus, /Wartet auf Bestätigung/)
    assert.match((await deck.befehl(['einstellung', 'setze', 'aktualisierung.automatik', 'nein'], k)).aus, /(Gesetzt|Schon so): aktualisierung\.automatik/)
    // Das Fenster (vertraut) setzt direkt; Unsinn wird nicht übernommen.
    deck.aktualisierungEinstellen({ quelle: 'github', rechner: 'nicht/erlaubt', ordner: 'relativ/pfad' })
    assert.deepEqual(deck.aktualisierungSicht(), { quelle: 'github', rechner: 'werkbank', ordner: path.join(tmp, 'quelltext') })
    deck.aktualisierungEinstellen({ quelle: 'keine' })
    assert.equal(deck.aktualisierungSicht().quelle, undefined)
  } finally { deck.stop() }
})

test('Aktualisierung (R-99): die Quelle bindet sich beim Wirksamwerden an die Kennung; eine Session setzt oder leert sie nicht', async () => {
  const projekt = neuesProjekt('p-aktualisierung-kennung')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt))
  const k = { projektPfad: projekt }
  // Die Liste der Rechner, wie der Kernprozess sie anbindet: werkbank und nachbar waren schon verbunden, neuling nie.
  const liste: Record<string, string | undefined> = { werkbank: 'a'.repeat(32), nachbar: 'b'.repeat(32), neuling: undefined }
  deck.aktualisierungKennungVon = (n) => liste[n]
  const pid = () => deck.projekte.liste().find((p) => p.pfad === projekt)!.id
  const bestaetigen = async (aus: string) => {
    const fid = /Frage ([^)]+)\)/.exec(aus)![1]
    deck.frageBeantworten(pid(), fid, { option: 'ja' }, 'deck')
    await warte(() => !!pk.fragen(projekt).find((f) => f.id === fid)?.antwort)
  }
  try {
    // Bestand: Quelle ohne Kennung. Eine andere Änderung trägt sie nicht still nach.
    deck.einstellungen.get().aktualisierung = { quelle: 'rechner', rechner: 'werkbank' }
    deck.aktualisierungEinstellen({ automatik: false, ordner: path.join(tmp, 'quelltext') })
    assert.equal(deck.aktualisierungSicht().kennung, undefined, 'kein stilles Nachtragen')
    // „Quelle bestätigen“ im Fenster: derselbe Name noch einmal bindet die Kennung, die die Liste jetzt kennt.
    deck.aktualisierungEinstellen({ quelle: 'rechner', rechner: 'werkbank' })
    assert.equal(deck.aktualisierungSicht().kennung, 'a'.repeat(32))
    // Eine Kennung im Patch zählt nicht.
    deck.aktualisierungEinstellen({ kennung: 'c'.repeat(32) } as Parameters<typeof deck.aktualisierungEinstellen>[0])
    assert.equal(deck.aktualisierungSicht().kennung, 'a'.repeat(32))

    // Eine Session erreicht die Kennung nicht: weder setzen noch leeren noch lesen als Einstellung.
    for (const wert of ['c'.repeat(32), '']) {
      const x = await deck.befehl(['einstellung', 'setze', 'aktualisierung.kennung', wert], k)
      assert.notEqual(x.code, 0)
      assert.match(x.aus, /Unbekannte Einstellung „aktualisierung\.kennung“/)
    }
    assert.match((await deck.befehl(['einstellung', 'zeige', 'aktualisierung.kennung'], k)).aus, /Unbekannte Einstellung/)
    assert.equal(pk.fragen(projekt).filter((f) => !f.antwort).length, 0, 'auch keine Frage im Eingang')
    // Derselbe Name aus einer Session ist keine Änderung: nichts wird neu gebunden.
    liste.werkbank = 'd'.repeat(32)
    assert.match((await deck.befehl(['einstellung', 'setze', 'aktualisierung.rechner', 'werkbank'], k)).aus, /Schon so|unverändert|Nichts geändert/i)
    assert.equal(deck.aktualisierungSicht().kennung, 'a'.repeat(32))
    // Den Namen leeren oder ändern wartet auf den Klick; bis dahin bleibt die Kennung.
    const leer = await deck.befehl(['einstellung', 'setze', 'aktualisierung.rechner', ''], k)
    assert.match(leer.aus, /Wartet auf Bestätigung/)
    assert.equal(deck.aktualisierungSicht().kennung, 'a'.repeat(32))
    await bestaetigen(leer.aus)
    assert.equal(deck.aktualisierungSicht().rechner, undefined)
    assert.equal(deck.aktualisierungSicht().kennung, undefined, 'ohne Namen keine Kennung')

    // Name geändert (bestätigt): die alte Kennung gilt nicht weiter, die neue ist die des neuen Namens.
    deck.aktualisierungEinstellen({ rechner: 'werkbank' })
    assert.equal(deck.aktualisierungSicht().kennung, 'd'.repeat(32))
    const r = await deck.befehl(['einstellung', 'setze', 'aktualisierung.rechner', 'nachbar'], k)
    assert.match(r.aus, /Wartet auf Bestätigung/)
    assert.equal(deck.aktualisierungSicht().kennung, 'd'.repeat(32))
    await bestaetigen(r.aus)
    assert.deepEqual([deck.aktualisierungSicht().rechner, deck.aktualisierungSicht().kennung], ['nachbar', 'b'.repeat(32)])
    // Ein nie verbundener Rechner: keine Kennung, die Quelle ist nicht eingerichtet.
    deck.aktualisierungEinstellen({ rechner: 'neuling' })
    assert.equal(deck.aktualisierungSicht().rechner, 'neuling')
    assert.equal(deck.aktualisierungSicht().kennung, undefined)
    // Eine andere Quelle löst die Bindung.
    deck.aktualisierungEinstellen({ rechner: 'werkbank' })
    deck.aktualisierungEinstellen({ quelle: 'github' })
    assert.equal(deck.aktualisierungSicht().kennung, undefined)
  } finally { deck.aktualisierungKennungVon = null; deck.einstellungen.get().aktualisierung = undefined; deck.einstellungen.save(); deck.stop() }
})
