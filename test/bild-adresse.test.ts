// coop bild mit einer Adresse, die aufs Deck selbst zeigt (R-96, Befund 2). Das Fenster rendert Bilder bisher in der
// Partition der Seiten (`persist:coop`), in der das Cookie `coop_t` liegt, sobald der Mensch eine Seite des Decks offen
// hatte. Eine Session, deren Token nur `/api/cli` öffnet, sah so im Bild Dateien und Daten jedes Projekts im Deck.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-bildadresse-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-bildadresse-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Tm = typeof import('../src/core/tmux/manager')
let deckMod: DeckMod, srv: Srv, tm: Tm

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  tm = await import('../src/core/tmux/manager')
})

after(async () => {
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('zeigtAufsDeck: jede Schreibweise von Loopback auf dem Port des Decks, sonst nichts', async () => {
  const { zeigtAufsDeck } = await import('../src/core/bildadresse')
  const port = 4711
  const aufsDeck = [
    'http://127.0.0.1:4711/api/p/x/dateien/inhalt?pfad=a', 'http://127.1:4711/', 'http://2130706433:4711/', 'http://0x7f000001:4711/',
    'http://0x7f.1:4711/', 'http://017700000001:4711/', 'http://127.0.0.1.:4711/', 'http://127.0.0.2:4711/', 'http://0:4711/',
    'http://0.0.0.0:4711/', 'http://[::1]:4711/', 'http://[::]:4711/', 'http://[::ffff:127.0.0.1]:4711/', 'http://localhost:4711/hilfe/',
    'http://LOCALHOST.:4711/', 'http://a.fern.localhost:4711/', 'HTTP://127.0.0.1:04711/u/x', 'http://%31%32%37.0.0.1:4711/',
    'http://127.0.0.1:4711\\api', 'http://ich:pw@127.0.0.1:4711/', 'https://127.0.0.1:4711/', 'ws://127.0.0.1:4711/kern', 'http://127.0.0.1:4711//api/p/x',
  ]
  for (const a of aufsDeck) assert.equal(zeigtAufsDeck(a, port), true, a)
  const nicht = [
    'http://127.0.0.1:5173/', 'http://localhost:3000/', 'http://127.0.0.1/', 'http://localhost/', 'http://127.0.0.1:47110/', 'http://127.0.0.1:471/',
    'https://example.com/', 'http://127.0.0.1:4711@fremd.example/', 'http://127.0.0.1:4711.fremd.example/', 'http://localtest.me:4711/',
    'http://10.0.0.1:4711/', 'file:///etc/passwd', 'data:text/html,<iframe src="http://127.0.0.1:4711/">', 'javascript:alert(1)',
    'chrome://settings', 'about:blank', 'kein url',
  ]
  for (const a of nicht) assert.equal(zeigtAufsDeck(a, port), false, a)
  // Ohne bekannten Port gilt jede Adresse auf diesen Rechner als das Deck.
  assert.equal(zeigtAufsDeck('http://127.0.0.1:5173/', null), true)
  assert.equal(zeigtAufsDeck('https://example.com/', null), false)
  // Port aus der Vorgabe des Schemas.
  assert.equal(zeigtAufsDeck('http://127.0.0.1/', 80), true)
  assert.equal(zeigtAufsDeck('https://localhost/', 443), true)
})

test('coop bild: eine Adresse der Session aufs Deck wird abgewiesen, eigene Artefakte und Dateien und lokale Dienste gehen', async () => {
  const eigen = path.join(tmp, 'eigen')
  const fremd = path.join(tmp, 'fremd')
  fs.mkdirSync(eigen)
  fs.mkdirSync(fremd)
  fs.writeFileSync(path.join(eigen, 'notiz.md'), '# Notiz\n')
  fs.writeFileSync(path.join(fremd, 'geheim.txt'), 'GEHEIMNIS-aus-dem-anderen-Projekt\n')
  const deck = new deckMod.Deck()
  // Wie der Mensch im Fenster: beide Ordner ausdrücklich aufnehmen (R-97).
  assert.ok(deck.projekte.hinzufuegen(eigen))
  assert.ok(deck.projekte.hinzufuegen(fremd))
  const server = await srv.serverStarten(deck)
  // Das Fenster, wie es bisher rendert: in `persist:coop`, wo das Cookie der Seiten liegt. Als „PNG“ kommt der Text der Seite zurück.
  const auftraege: import('../src/core/deck').BildAuftrag[] = []
  deck.bildgeber = async (a) => {
    auftraege.push(a)
    if (new URL(a.url).origin !== deck.basis()) return Buffer.from('png')
    const r = await fetch(new URL(a.url).toString(), { headers: { cookie: `coop_t=${deck.seitenToken}` } })
    return Buffer.from(await r.text())
  }
  try {
    const k = { projektPfad: eigen }
    await deck.befehl(['artefakt', 'neu', 'roadmap', 'Plan'], k)
    await deck.befehl(['hinweis', 'da'], { projektPfad: fremd })
    const pidFremd = deck.projekte.liste().find((p) => p.pfad === fremd)!.id
    const port = deck.port
    const angriffe = [
      `http://127.0.0.1:${port}/api/p/${pidFremd}/dateien/inhalt?pfad=geheim.txt`,
      `http://127.1:${port}/api/p/${pidFremd}/dateien/roh?pfad=geheim.txt`,
      `http://2130706433:${port}/api/p/${pidFremd}/dateien/inhalt?pfad=geheim.txt`,
      `http://0x7f000001:${port}//api/p/${pidFremd}/dateien/inhalt?pfad=geheim.txt`,
      `http://localhost:${port}/api/rechner`,
      `http://[::1]:${port}/hilfe/`,
      `http://0.0.0.0:${port}/p/${pidFremd}/f/geheim.txt`,
    ]
    for (const adr of angriffe) {
      const vorher = auftraege.length
      const r = await deck.befehl(['bild', adr], k)
      assert.notEqual(r.code, 0, `${adr}: ${r.aus}`)
      assert.match(r.aus, /zeigt auf das Deck selbst/)
      assert.match(r.aus, /coop bild <artefakt\|datei>/)
      assert.equal(auftraege.length, vorher, `kein Bild für ${adr}`)
    }
    // Abnahme: kein Bild in `.coop/ansichten/` trägt den Inhalt des anderen Projekts.
    const ansichten = path.join(eigen, '.coop', 'ansichten')
    const bilder = fs.existsSync(ansichten) ? fs.readdirSync(ansichten).map((n) => fs.readFileSync(path.join(ansichten, n), 'utf-8')) : []
    assert.ok(!bilder.some((b) => b.includes('GEHEIMNIS')), 'die Session sieht keine Datei eines anderen Projekts')

    // Ein Web-Artefakt mit einer Adresse aufs Deck: die Adresse stammt aus der Session, also ebenso abgewiesen, ohne Schlüssel.
    await deck.befehl(['artefakt', 'neu', 'web', 'Falle', '--url', `http://127.0.0.1:${port}/api/p/${pidFremd}/dateien/inhalt?pfad=geheim.txt`], k)
    const falle = deck.projekte.artefakte(deck.projekte.liste().find((p) => p.pfad === eigen)!).find((a) => a.titel === 'Falle')!
    const vorher = auftraege.length
    const rf = await deck.befehl(['bild', falle.id], k)
    assert.notEqual(rf.code, 0, rf.aus)
    assert.equal(auftraege.length, vorher)

    // Was weiter geht: eigenes Artefakt und eigene Datei mit Schlüssel, als Adresse des Decks markiert …
    assert.equal((await deck.befehl(['bild', 'plan'], k)).code, 0)
    assert.ok(auftraege.at(-1)!.url.endsWith(`/a/plan/?t=${deck.seitenToken}`))
    assert.equal(auftraege.at(-1)!.vomDeck, true)
    assert.equal((await deck.befehl(['bild', 'notiz.md'], k)).code, 0)
    assert.equal(auftraege.at(-1)!.vomDeck, true)
    // … ein lokaler Dienst und eine Web-Adresse ohne Schlüssel und ohne die Markierung: die Hülle lädt sie ohne Cookie.
    for (const adr of ['http://127.0.0.1:5173/', 'http://localhost:3000/app']) {
      const r = await deck.befehl(['bild', adr], k)
      assert.equal(r.code, 0, `${adr}: ${r.aus}`)
      assert.equal(auftraege.at(-1)!.url, adr)
      assert.ok(!auftraege.at(-1)!.vomDeck, adr)
    }
    // Eine Adresse aus dem Netz lädt die Bildausgabe nicht; der Befehl sagt es mit Grund, statt ERR_BLOCKED_BY_CLIENT.
    const zahl = auftraege.length
    const netz = await deck.befehl(['bild', 'https://example.com/'], k)
    assert.notEqual(netz.code, 0)
    assert.match(netz.aus, /example\.com liegt nicht auf diesem Rechner/)
    assert.equal(auftraege.length, zahl)
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Bild nach „erledigt“: eine Adresse aufs Deck in der Rückmeldung nimmt das Deck nicht auf, auch nicht als //api/ oder %61pi', async () => {
  const projekt = path.join(tmp, 'nachher')
  fs.mkdirSync(projekt)
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  const auftraege: import('../src/core/deck').BildAuftrag[] = []
  deck.bildgeber = async (a) => { auftraege.push(a); return Buffer.from('nachher') }
  try {
    const k = { projektPfad: projekt }
    await deck.befehl(['hinweis', 'da'], k)
    const p = deck.projekte.liste().find((x) => x.pfad === projekt)!
    const ansicht = { breite: 900, hoehe: 700, scrollX: 0, scrollY: 0 }
    // Die Datei der Rückmeldung liegt unter `.coop/`, eine Session kann sie ändern: ihre Adresse ist eine der Session.
    for (const url of [`${deck.basis()}//api/p/${p.id}/dateien/liste?pfad=`, `${deck.basis()}/%61pi/rechner`, `http://localhost:${deck.port}/hilfe/`]) {
      const r = deck.rueckmeldungSenden(p.id, { url, ansicht, notiz: 'x', marken: [], ziel: null })
      await deck.befehl(['rueckmeldung', 'erledigt', r.id], k)
    }
    assert.equal(auftraege.length, 0, auftraege.map((a) => a.url).join(', '))
    // Ein lokaler Dienst geht weiter, ohne die Markierung des Decks.
    const d = deck.rueckmeldungSenden(p.id, { url: 'http://127.0.0.1:5173/', ansicht, notiz: 'x', marken: [], ziel: null })
    await deck.befehl(['rueckmeldung', 'erledigt', d.id], k)
    assert.equal(auftraege.length, 1)
    assert.ok(!auftraege[0].vomDeck)
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})
