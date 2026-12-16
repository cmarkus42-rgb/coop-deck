// Rechner (R-60): feste Kennung, Name mit Vorgabe, Ereignis an die Oberfläche, Weg /api/rechner, Kern-Status.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-rechner-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-rechner-${process.pid}`

type Rc = typeof import('../src/core/rechner')
type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Kn = typeof import('../src/core/kanal')
type Ob = typeof import('../src/core/oberflaeche')
type Kv = typeof import('../src/ui/kern')
type Tm = typeof import('../src/core/tmux/manager')
type Sp = typeof import('../src/core/sprache')
type Mb = typeof import('../src/core/mobil')
type Fa = typeof import('../src/core/fassung')
let rc: Rc, deckMod: DeckMod, srv: Srv, kn: Kn, ob: Ob, kv: Kv, tm: Tm, sp: Sp, mb: Mb, fa: Fa

before(async () => {
  rc = await import('../src/core/rechner')
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  kn = await import('../src/core/kanal')
  ob = await import('../src/core/oberflaeche')
  kv = await import('../src/ui/kern')
  tm = await import('../src/core/tmux/manager')
  sp = await import('../src/core/sprache')
  mb = await import('../src/core/mobil')
  fa = await import('../src/core/fassung')
})

after(async () => {
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 5000): Promise<void> {
  for (let t = 0; t < ms && !was(); t += 25) await warte(25)
  assert.ok(was(), 'Bedingung nicht erreicht')
}

test('Kennung: beim ersten Aufruf angelegt (0600), danach gleich; ein frischer Aufruf nach Neuladen des Moduls liest dieselbe', async () => {
  const a = rc.rechner()
  assert.match(a.kennung, /^[0-9a-f]{32}$/)
  assert.equal(rc.rechner().kennung, a.kennung)
  assert.equal(fs.statSync(rc.RECHNER_DATEI).mode & 0o777, 0o600)
  // Wie ein neuer Kernprozess: das Modul frisch laden, die Datei bleibt maßgeblich.
  const neu = (await import(`../src/core/rechner?neu=${Date.now()}`)) as Rc
  assert.equal(neu.rechner().kennung, a.kennung)
  assert.deepEqual(fs.readdirSync(path.dirname(rc.RECHNER_DATEI)).filter((n) => n.endsWith('.tmp')), [])
})

test('Name: Vorgabe ist der Rechnername ohne Domäne; Benennen kürzt und säubert, leer stellt die Vorgabe wieder her; die Kennung bleibt', () => {
  const kennung = rc.rechner().kennung
  const vorgabe = os.hostname().split('.')[0]
  rc.rechnerBenennen('')
  assert.equal(rc.rechner().name, vorgabe)
  rc.rechnerBenennen('  Mac\u0000 \u001b[31mMini\n  Büro  ')
  assert.equal(rc.rechner().name, 'Mac [31mMini Büro')
  rc.rechnerBenennen('x'.repeat(200))
  assert.equal(rc.rechner().name.length, 60)
  rc.rechnerBenennen('Küche')
  assert.equal(rc.rechner().name, 'Küche')
  assert.equal(rc.rechner().kennung, kennung)
  rc.rechnerBenennen(' \t\n ')
  assert.equal(rc.rechner().name, vorgabe)
  assert.equal(rc.rechner().kennung, kennung)
  assert.equal(fs.statSync(rc.RECHNER_DATEI).mode & 0o777, 0o600)
})

test('Eine unlesbare Datei wird nicht überschrieben: es gäbe sonst eine neue Kennung', () => {
  const alt = fs.readFileSync(rc.RECHNER_DATEI, 'utf-8')
  fs.writeFileSync(rc.RECHNER_DATEI, '{ kaputt')
  assert.throws(() => rc.rechner(), /nicht lesbar/)
  assert.throws(() => rc.rechnerBenennen('x'), /nicht lesbar/)
  assert.equal(fs.readFileSync(rc.RECHNER_DATEI, 'utf-8'), '{ kaputt')
  fs.writeFileSync(rc.RECHNER_DATEI, alt)
})

test('Über /kern: rechnerBenennen ändert den Namen, jede verbundene Oberfläche bekommt das Ereignis; /api/rechner nur mit Anmeldung', async () => {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  let kern: ReturnType<Ob['kernMethoden']> | null = null
  const kanal = kn.kanalAnbinden(server, deck, () => kern!.methoden)
  kern = ob.kernMethoden({ deck, mobil: new mb.Mobil(deck), fern: new sp.Fernbedienung(), melden: kanal.melden, verbunden: kanal.verbunden })
  const zugang = async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: kanal.schluessel })
  const k1 = new kv.KernVerbindung(zugang)
  const k2 = new kv.KernVerbindung(zugang)
  const e1: unknown[] = []
  const e2: unknown[] = []
  k1.bei((name, ...a) => { if (name === 'rechner') e1.push(a[0]) })
  k2.bei((name, ...a) => { if (name === 'rechner') e2.push(a[0]) })
  k1.start()
  k2.start()
  try {
    const vorher = await k1.ruf<{ kennung: string; name: string }>('rechner')
    assert.equal(vorher.kennung, rc.rechner().kennung)
    assert.equal((await k2.ruf<{ kern: { rechner: { kennung: string } } }>('zustand')).kern.rechner.kennung, vorher.kennung)
    const neu = await k1.ruf<{ kennung: string; name: string }>('rechnerBenennen', 'Werkbank')
    assert.deepEqual(neu, { kennung: vorher.kennung, name: 'Werkbank' })
    await bis(() => e1.length === 1 && e2.length === 1)
    assert.deepEqual(e1[0], neu)
    assert.deepEqual(e2[0], neu)
    assert.equal(rc.rechner().name, 'Werkbank')
    // Leer: zurück zur Vorgabe, auch das kommt als Ereignis.
    const leer = await k2.ruf<{ name: string }>('rechnerBenennen', '')
    assert.equal(leer.name, os.hostname().split('.')[0])
    await bis(() => e1.length === 2)

    // HTTP: ohne Token abgewiesen und ohne Preisgabe, mit Token Kennung, Name und Fassung.
    const ohne = await fetch(`${deck.basis()}/api/rechner`)
    assert.equal(ohne.status, 403)
    assert.ok(!(await ohne.text()).includes(vorher.kennung))
    // Mit dem Token der Sessions auch nicht (R-53): nur die Seiten des Decks.
    assert.equal((await fetch(`${deck.basis()}/api/rechner`, { headers: { 'x-coop-token': deck.token } })).status, 403)
    const mit = await fetch(`${deck.basis()}/api/rechner`, { headers: { 'x-coop-token': deck.seitenToken } })
    assert.equal(mit.status, 200)
    assert.deepEqual(await mit.json(), { kennung: vorher.kennung, name: leer.name, fassung: fa.FASSUNG })
    assert.equal((await fetch(`${deck.basis()}/api/rechner`, { method: 'POST', headers: { 'x-coop-token': deck.seitenToken } })).status >= 400, true)
  } finally {
    k1.stop()
    k2.stop()
    kanal.trennen()
    kern?.zuhoeren.stop()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})
