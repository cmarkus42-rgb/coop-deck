// Verwaltung der Dienste eines Projekts (R-80): Zustand, Ausgabe, Stoppen, Neustarten, Bearbeiten, Deaktivieren, Entfernen.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import net from 'net'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-dienste-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-dienste-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Tm = typeof import('../src/core/tmux/manager')
let deckMod: DeckMod, tm: Tm

before(async () => {
  deckMod = await import('../src/core/deck')
  tm = await import('../src/core/tmux/manager')
})

after(async () => {
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Ein freier Port auf 127.0.0.1. */
function freierPort(): Promise<number> {
  return new Promise((ja) => {
    const s = net.createServer()
    s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ja(p)) })
  })
}

/** Startbefehl eines kleinen Webdienstes, der vorher eine Zeile ausgibt; als Gruppe im Hintergrund, wie oft bei echten Diensten. */
function webdienst(port: number, zeile: string): string {
  const js = `console.log(${JSON.stringify(zeile)}); require('http').createServer((q, r) => r.end('ok')).listen(${port}, '127.0.0.1')`
  // Zwei Prozesse unter der Shell: Stoppen muss beide treffen, nicht nur die Shell.
  return `${JSON.stringify(process.execPath)} -e ${JSON.stringify(js)} & wait`
}

async function erreichbar(port: number): Promise<boolean> {
  try { return (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(700) })).ok } catch { return false }
}

async function aufbauen(name: string) {
  const ordner = path.join(tmp, name)
  fs.mkdirSync(ordner, { recursive: true })
  const deck = new deckMod.Deck()
  await deck.start()
  const p = deck.projekte.hinzufuegen(ordner)!
  return { deck, p, ordner, pj: () => JSON.parse(fs.readFileSync(path.join(ordner, '.coop', 'project.json'), 'utf-8')) as { dienste: Record<string, unknown>[] } }
}

async function bestaetigen(deck: InstanceType<DeckMod['Deck']>, pid: string, name: string) {
  const d = (await deck.dienste(pid)).find((x) => x.name === name)!
  return deck.dienstStarten(pid, name, true, d.kennung)
}

test('Verwaltung: Zustand, letzte Ausgabe, Stoppen und Neustarten eines Dienstes, den das Deck gestartet hat', async () => {
  const { deck, p } = await aufbauen('p-verwaltung')
  try {
    const port = await freierPort()
    deck.dienstSpeichern(p.id, { name: 'Web', start: webdienst(port, 'bereit auf Port'), url: `http://127.0.0.1:${port}/` })
    let d = (await deck.dienste(p.id))[0]
    assert.equal(d.zustand, 'unbestaetigt')
    assert.equal(d.aus, false)

    d = (await bestaetigen(deck, p.id, 'Web')).find((x) => x.name === 'Web')!
    assert.equal(d.zustand, 'laeuft')
    assert.equal(d.vonUns, true)
    // Die letzte Ausgabe ist lesbar, ohne Steuerzeichen.
    await warte(100)
    assert.match((await deck.dienstAusgabe(p.id, 'Web')).text, /bereit auf Port/)

    d = (await deck.dienstStoppen(p.id, 'Web')).find((x) => x.name === 'Web')!
    assert.equal(d.zustand, 'steht', 'absichtlich gestoppt ist kein Fehler')
    assert.equal(d.vonUns, false)
    assert.equal(await erreichbar(port), false, 'auch der Prozess unter der Shell ist beendet')

    d = (await deck.dienstNeustarten(p.id, 'Web')).find((x) => x.name === 'Web')!
    assert.equal(d.zustand, 'laeuft')
    d = (await deck.dienstNeustarten(p.id, 'Web')).find((x) => x.name === 'Web')!
    assert.equal(d.zustand, 'laeuft')
    assert.equal((await deck.dienstAusgabe(p.id, 'Web')).text.match(/bereit auf Port/g)?.length, 3)
  } finally { deck.stop() }
})

test('Verwaltung: ein Dienst, dessen Befehl scheitert, steht auf Fehler, mit seiner Ausgabe', async () => {
  const { deck, p } = await aufbauen('p-fehler')
  try {
    const port = await freierPort()
    deck.dienstSpeichern(p.id, { name: 'Kaputt', start: 'printf "\\033[31mrot\\033[0m geht nicht\\n"; exit 3', url: `http://127.0.0.1:${port}/` })
    const vorher = Date.now()
    const d = (await bestaetigen(deck, p.id, 'Kaputt')).find((x) => x.name === 'Kaputt')!
    assert.ok(Date.now() - vorher < 5000, 'wartet nicht die volle Frist, wenn der Prozess schon endete')
    assert.equal(d.zustand, 'fehler')
    assert.match(d.fehler ?? '', /3/)
    assert.equal((await deck.dienstAusgabe(p.id, 'Kaputt')).text.trim(), 'rot geht nicht')
    // Ohne Ausgabedatei: leer, kein Fehler.
    deck.dienstSpeichern(p.id, { name: 'Leer', start: '', url: `http://127.0.0.1:${port}/` })
    assert.equal((await deck.dienstAusgabe(p.id, 'Leer')).text, '')
  } finally { deck.stop() }
})

test('Stoppen: einen Dienst, den das Deck nicht gestartet hat, hält es nicht an', async () => {
  const { deck, p } = await aufbauen('p-fremd')
  const port = await freierPort()
  const http = await import('http')
  const srv = http.createServer((q, r) => r.end('ok')).listen(port, '127.0.0.1')
  try {
    deck.dienstSpeichern(p.id, { name: 'Fremd', start: '', url: `http://127.0.0.1:${port}/` })
    const d = (await deck.dienste(p.id))[0]
    assert.equal(d.zustand, 'laeuft')
    assert.equal(d.vonUns, false)
    await assert.rejects(deck.dienstStoppen(p.id, 'Fremd'), /nicht vom Deck gestartet/)
    await assert.rejects(deck.dienstNeustarten(p.id, 'Fremd'), /nicht vom Deck gestartet/)
  } finally { srv.close(); deck.stop() }
})

test('Deaktivieren: bleibt hinterlegt, startet nicht, wird nicht angeboten; Aktivieren braucht keine neue Bestätigung', async () => {
  const { deck, p, pj } = await aufbauen('p-aus')
  try {
    const port = await freierPort()
    deck.dienstSpeichern(p.id, { name: 'Druck', start: webdienst(port, 'druckt'), url: `http://127.0.0.1:${port}/`, gemeinsam: true, zweck: 'Druckt.' })
    // Unbestätigt und gemeinsam: steht im Eingang.
    assert.ok((await deck.eingang()).some((e) => e.art === 'dienst' && e.projektId === p.id))
    await bestaetigen(deck, p.id, 'Druck')
    assert.equal(deck.gemeinsameDienste().filter((g) => g.projekt.id === p.id).length, 1)

    const d = (await deck.dienstAktiv(p.id, 'Druck', false)).find((x) => x.name === 'Druck')!
    assert.equal(d.aus, true)
    assert.equal(d.zustand, 'aus')
    assert.equal(await erreichbar(port), false, 'Deaktivieren hält einen laufenden Dienst des Decks an')
    // Seit R-74 gilt das an diesem Rechner: der Zustand hier merkt es, die Projektdatei bleibt unberührt.
    assert.equal(pj().dienste[0].aus, undefined)
    assert.equal(deck.projekte.dienstSchaltung(p, 'Druck'), 'aus')
    assert.equal(pj().dienste[0].start, webdienst(port, 'druckt'), 'bleibt hinterlegt')
    assert.equal(deck.gemeinsameDienste().filter((g) => g.projekt.id === p.id).length, 0, 'wird nicht mehr angeboten')
    await assert.rejects(deck.dienstStarten(p.id, 'Druck'), /deaktiviert/)
    await assert.rejects(deck.dienstNeustarten(p.id, 'Druck'), /deaktiviert/)
    const r = await deck.befehl(['dienst', 'starte', 'Druck'], { projektPfad: p.pfad })
    assert.equal(r.code, 1)
    assert.match((await deck.befehl(['dienst'], { projektPfad: p.pfad })).aus, /Druck\tdeaktiviert/)

    // Bearbeiten lässt den Schalter stehen.
    deck.dienstSpeichern(p.id, { name: 'Druck', start: webdienst(port, 'druckt'), url: `http://127.0.0.1:${port}/`, gemeinsam: true, zweck: 'Druckt.' }, 'Druck')
    assert.equal((await deck.dienste(p.id)).find((x) => x.name === 'Druck')!.aus, true)

    // Ein deaktivierter, unbestätigter gemeinsamer Dienst steht nicht im Eingang.
    deck.dienstSpeichern(p.id, { name: 'Zwei', start: 'true', url: `http://127.0.0.1:${port}/`, gemeinsam: true })
    await deck.dienstAktiv(p.id, 'Zwei', false)
    assert.ok(!(await deck.eingang()).some((e) => e.art === 'dienst' && e.projektId === p.id))

    const wieder = (await deck.dienstAktiv(p.id, 'Druck', true)).find((x) => x.name === 'Druck')!
    assert.equal(wieder.aus, false)
    assert.equal(wieder.freigegeben, true)
    assert.ok(!('aus' in pj().dienste[0]))
    assert.equal((await deck.dienstStarten(p.id, 'Druck')).find((x) => x.name === 'Druck')!.zustand, 'laeuft')
  } finally { deck.stop() }
})

test('Bearbeiten: Umbenennen behält Platz und Bestätigung; ein geänderter Befehl braucht eine neue', async () => {
  const { deck, p, pj } = await aufbauen('p-bearbeiten')
  try {
    deck.dienstSpeichern(p.id, { name: 'A', start: 'true', url: 'http://127.0.0.1:1/' })
    deck.dienstSpeichern(p.id, { name: 'B', start: 'true', url: 'http://127.0.0.1:2/' })
    await bestaetigen(deck, p.id, 'A')
    deck.dienstSpeichern(p.id, { name: 'A2', start: 'true', url: 'http://127.0.0.1:3/' }, 'A')
    assert.deepEqual(pj().dienste.map((d) => d.name), ['A2', 'B'])
    assert.equal((await deck.dienste(p.id))[0].freigegeben, true)
    assert.throws(() => deck.dienstSpeichern(p.id, { name: 'B', start: 'true', url: 'http://127.0.0.1:3/' }, 'A2'), /gibt es schon/)
    assert.throws(() => deck.dienstSpeichern(p.id, { name: 'X', start: 'true', url: 'http://127.0.0.1:3/' }, 'fehlt'), /nicht hinterlegt/)
    deck.dienstSpeichern(p.id, { name: 'A2', start: 'echo anders', url: 'http://127.0.0.1:3/' }, 'A2')
    const d = (await deck.dienste(p.id))[0]
    assert.equal(d.freigegeben, false)
    assert.equal(d.zustand, 'unbestaetigt')
    await assert.rejects(deck.dienstNeustarten(p.id, 'A2'), /nicht bestätigt/)
  } finally { deck.stop() }
})

test('Entfernen: hält den Dienst an, nimmt ihn aus der Projektdatei und vergisst seine Bestätigung', async () => {
  const { deck, p, pj } = await aufbauen('p-entfernen')
  try {
    const port = await freierPort()
    const d0 = { name: 'Weg', start: webdienst(port, 'x'), url: `http://127.0.0.1:${port}/` }
    deck.dienstSpeichern(p.id, d0)
    deck.dienstSpeichern(p.id, { name: 'Bleibt', start: 'true', url: 'http://127.0.0.1:1/' })
    await bestaetigen(deck, p.id, 'Weg')
    assert.equal(await erreichbar(port), true)
    const rest = await deck.dienstEntfernen(p.id, 'Weg')
    assert.deepEqual(rest.map((d) => d.name), ['Bleibt'])
    assert.deepEqual(pj().dienste.map((d) => d.name), ['Bleibt'])
    assert.equal(await erreichbar(port), false)
    await assert.rejects(deck.dienstEntfernen(p.id, 'Weg'), /nicht hinterlegt/)
    // Wieder hinterlegt, fragt er neu.
    deck.dienstSpeichern(p.id, d0)
    assert.equal((await deck.dienste(p.id)).find((x) => x.name === 'Weg')!.freigegeben, false)
  } finally { deck.stop() }
})

test('Ohne Startbefehl: der Dienst startet außerhalb des Decks, Starten tut nichts und meldet ihn nicht als gestoppt', async () => {
  const { deck, p } = await aufbauen('p-aussen')
  try {
    const port = await freierPort()
    deck.dienstSpeichern(p.id, { name: 'App', start: '', url: `http://127.0.0.1:${port}/` })
    assert.equal((await deck.dienste(p.id))[0].zustand, 'aussen')
    const d = (await bestaetigen(deck, p.id, 'App')).find((x) => x.name === 'App')!
    assert.equal(d.zustand, 'aussen')
    assert.equal(d.vonUns, false)
  } finally { deck.stop() }
})
