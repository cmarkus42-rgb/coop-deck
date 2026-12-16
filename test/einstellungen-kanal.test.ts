// Heikle Einstellungen (R-71) im abgetrennten Kern (R-59) und mit anderen Rechnern (R-62): bestätigen kann nur die
// Oberfläche über den Kanal mit ihrem Schlüssel. Weder das Token der Sessions noch eine Fernverbindung kommt dahin.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import http from 'http'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-einst-kanal-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-einst-kanal-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Kn = typeof import('../src/core/kanal')
type Kv = typeof import('../src/ui/kern')
type Fg = typeof import('../src/core/fern/freigabe')
type Ob = typeof import('../src/core/oberflaeche')
type Mb = typeof import('../src/core/mobil')
type Sp = typeof import('../src/core/sprache')
type Pk = typeof import('../src/core/protokoll')
let deckMod: DeckMod, srv: Srv, kn: Kn, kv: Kv, fg: Fg, ob: Ob, mb: Mb, sp: Sp, pk: Pk

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  kn = await import('../src/core/kanal')
  kv = await import('../src/ui/kern')
  fg = await import('../src/core/fern/freigabe')
  ob = await import('../src/core/oberflaeche')
  mb = await import('../src/core/mobil')
  sp = await import('../src/core/sprache')
  pk = await import('../src/core/protokoll')
})

after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 5000): Promise<void> {
  for (let t = 0; t < ms && !was(); t += 25) await warte(25)
  assert.ok(was(), 'Bedingung nicht erreicht')
}

function handschlag(port: number, schluessel: string): Promise<number> {
  return new Promise((ja, nein) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/kern', headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-protocol': `coop-deck, s.${schluessel}` } })
    req.on('upgrade', (res, socket) => { socket.destroy(); ja(res.statusCode ?? 0) })
    req.on('response', (res) => { res.resume(); ja(res.statusCode ?? 0) })
    req.on('error', nein)
    req.end()
  })
}

/** Ein Kern wie in `prozess.ts`: Methoden der Oberfläche hinter `/kern`, daneben die Fernverbindung mit der Freigabe. */
async function kernAufbauen() {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const fernSchluessel = 'fe'.repeat(32)
  let kern: ReturnType<Ob['kernMethoden']> | null = null
  const kanal = kn.kanalAnbinden(server, deck, () => kern!.methoden, { schluessel: fernSchluessel, methoden: () => fg.fernTabelle(kern!.methoden, kern!.fernErsatz) })
  kern = ob.kernMethoden({ deck, mobil: new mb.Mobil(deck), fern: new sp.Fernbedienung(), melden: kanal.melden, verbunden: kanal.verbunden })
  const verbindung = (schluessel: string) => {
    const v = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel }))
    v.start()
    return v
  }
  const ende = () => { kanal.trennen(); server.closeAllConnections(); server.close(); deck.stop() }
  return { deck, kanal, kern: kern!, fernSchluessel, verbindung, ende }
}

/** Was eine Session über `coop` mit dem Token aus `verbindung.json` tut. */
async function cli(deck: InstanceType<DeckMod['Deck']>, projekt: string, argv: string[]): Promise<{ code: number; aus: string }> {
  const r = await fetch(`${deck.basis()}/api/cli`, { method: 'POST', headers: { 'x-coop-token': deck.token }, body: JSON.stringify({ argv, projektPfad: projekt }) })
  return await r.json() as { code: number; aus: string }
}

function neuesProjekt(name: string): string {
  const p = path.join(tmp, name)
  fs.mkdirSync(path.join(p, '.coop'), { recursive: true })
  return p
}

test('Heikle Einstellung im abgetrennten Kern: Session-Token kann nicht bestätigen, Fernverbindung kann nicht bestätigen und sieht die Frage nicht, die Oberfläche kann', async () => {
  const projekt = neuesProjekt('p-kanal')
  const { deck, kanal, fernSchluessel, verbindung, ende } = await kernAufbauen()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const ui = verbindung(kanal.schluessel)
  const fern = verbindung(fernSchluessel)
  try {
    const r = await cli(deck, projekt, ['einstellung', 'setze', 'helfer.gateway.url', 'http://127.0.0.1:4000/v1'])
    assert.match(r.aus, /Wartet auf Bestätigung im Deck/)
    const fid = /Frage ([^)]+)\)/.exec(r.aus)![1]
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    // Zum Vergleich eine gewöhnliche Frage derselben Session: die darf der andere Rechner sehen und beantworten.
    const gewoehnlich = await cli(deck, projekt, ['frage', 'Weiter?', '--option', 'A::Ja'])
    assert.equal(gewoehnlich.code, 0)

    // (a) Session-Token: öffnet den Kanal nicht, und die Kommandozeile bestätigt nicht.
    assert.equal(await handschlag(deck.port, deck.token), 403)
    await cli(deck, projekt, ['antwort', fid])
    await warte(100)
    assert.equal(deck.helferLage().gateway.url, '')

    // (b) Fernverbindung: die Frage fehlt im Eingang, die Antwort wird abgewiesen, das Ereignis kommt nicht an.
    const fernEingang = await fern.ruf<{ kennung: string; art: string }[]>('eingang')
    assert.ok(!fernEingang.some((e) => e.kennung === fid), 'Frage nach heikler Einstellung im Eingang des anderen Rechners')
    assert.ok(fernEingang.some((e) => e.art === 'frage' && e.kennung !== fid), 'gewöhnliche Frage fehlt im Eingang des anderen Rechners')
    await assert.rejects(fern.ruf('frageBeantworten', pid, fid, { option: 'ja' }), /nur im Fenster des Decks/)
    await warte(100)
    assert.equal(deck.helferLage().gateway.url, '')
    assert.ok(!pk.fragen(projekt).find((f) => f.id === fid)?.antwort, 'die Frage bleibt offen')
    const ereignisse: unknown[][] = []
    fern.bei((name, ...a) => { if (!name.startsWith('kern-')) ereignisse.push([name, ...a]) })
    await fern.ruf('fernAbo', true)
    const zweite = await cli(deck, projekt, ['einstellung', 'setze', 'designOrdner', path.join(tmp, 'systeme')])
    const f2 = /Frage ([^)]+)\)/.exec(zweite.aus)![1]
    await bis(() => ereignisse.some((e) => e[0] === 'eingang'))
    await warte(100)
    assert.ok(!ereignisse.some((e) => e[0] === 'frage'), 'Ereignis zur Frage nach heikler Einstellung ging an den anderen Rechner')
    await assert.rejects(fern.ruf('frageBeantworten', pid, f2, { option: 'ja' }), /nur im Fenster des Decks/)
    assert.deepEqual(deck.designOrdner(), [])

    // (c) Die Oberfläche mit ihrem Schlüssel: jetzt gilt es.
    const uiEingang = await ui.ruf<{ kennung: string }[]>('eingang')
    assert.ok(uiEingang.some((e) => e.kennung === fid))
    await ui.ruf('frageBeantworten', pid, fid, { option: 'ja' })
    await bis(() => deck.helferLage().gateway.url === 'http://127.0.0.1:4000/v1')
    assert.match(pk.fragen(projekt).find((f) => f.id === fid)!.antwort!.text!, /Gesetzt: helfer\.gateway\.url/)
  } finally {
    ui.stop()
    fern.stop()
    ende()
  }
})

test('Freigabe mit den echten Methoden des Kerns: keine Methode zum Lesen oder Setzen von Einstellungen geht an einen anderen Rechner (R-71)', async () => {
  const { kern, ende } = await kernAufbauen()
  try {
    // Die Methoden, die R-71 dazugebracht oder umgehängt hat, und die bisherigen; keine steht in der Liste.
    const liste: readonly string[] = fg.FERN_METHODEN
    for (const m of ['kernEinstellen', 'kernSicht', 'einstellen', 'oberflaeche', 'oberflaecheEinstellen', 'spracheEinstellen', 'spracheLage', 'wurzelnSetzen',
      'helferEinstellen', 'helferLage', 'helferProbe', 'telegramEinstellen', 'telegramLage', 'telegramProbe', 'mobilEinstellen', 'mobilLage', 'mobilStellen',
      'designOrdner', 'designOrdnerSetzen', 'rechnerBenennen', 'einstellung', 'einstellungBefehl', 'einstellungGeaendert', 'befehl', 'zustand']) {
      assert.ok(!liste.includes(m), `${m} darf nicht freigegeben sein`)
    }
    // Was tatsächlich an einen anderen Rechner geht: nur Freigegebenes, und darunter nichts, was nach Einstellungen aussieht.
    const tabelle = fg.fernTabelle(kern.methoden, kern.fernErsatz)
    for (const n of Object.keys(tabelle)) {
      assert.ok(liste.includes(n), n)
      assert.doesNotMatch(n, /[eE]instell|[tT]elegram|[mM]obil|[hH]elfer|^sprache[A-Z]|[zZ]ustand|kernSicht|[wW]urzel|designOrdner|[oO]berflaeche|^rechner/, n)
    }
    // Die Ersatzfassungen gehen vor: `frageBeantworten` ist nicht die der Oberfläche.
    assert.equal(tabelle.frageBeantworten, kern.fernErsatz.frageBeantworten)
    assert.notEqual(tabelle.frageBeantworten, kern.methoden.frageBeantworten)
    assert.equal(tabelle.eingang, kern.fernErsatz.eingang)
    // Ein Ersatz unter einem Namen außerhalb der Liste kommt nicht hinein.
    assert.deepEqual(Object.keys(fg.fernTabelle({ projekte: () => 1 }, { kernEinstellen: () => 2 })), ['projekte'])
  } finally { ende() }
})

test('Einstellungen der Oberfläche über den Kanal: Thema setzen meldet hell an die Hülle, Rechnername kommt als Ereignis, Session setzt rechner.name', async () => {
  const projekt = neuesProjekt('p-thema')
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  const hell: boolean[] = []
  let kern: ReturnType<Ob['kernMethoden']> | null = null
  const kanal = kn.kanalAnbinden(server, deck, () => kern!.methoden)
  kern = ob.kernMethoden({ deck, mobil: new mb.Mobil(deck), fern: new sp.Fernbedienung(), melden: kanal.melden, verbunden: kanal.verbunden, themaGesetzt: (h) => hell.push(h) })
  const ui = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: kanal.schluessel }))
  const ereignisse: unknown[][] = []
  ui.bei((name, ...a) => { if (!name.startsWith('kern-')) ereignisse.push([name, ...a]) })
  ui.start()
  try {
    // Aus dem Dialog: dieselbe Wirkung wie vorher (Seiten des Decks, Fenster hell oder dunkel).
    await ui.ruf('einstellen', { thema: 'hell' })
    assert.deepEqual(hell, [true])
    assert.equal(deck.hellThema, 'day')
    // Aus einer Session: gewöhnliche Einstellung gilt sofort, die Oberfläche erfährt es und die Hülle stellt das Fenster um.
    const r = await cli(deck, projekt, ['einstellung', 'setze', 'oberflaeche.thema', 'dunkel', 'rechner.name', 'Werkbank'])
    assert.match(r.aus, /Gesetzt: oberflaeche\.thema, rechner\.name/)
    assert.deepEqual(hell, [true, false])
    assert.equal(ob.lesen().thema, 'dunkel')
    await bis(() => ereignisse.some((e) => e[0] === 'einstellungen') && ereignisse.some((e) => e[0] === 'rechner'))
    assert.equal((ereignisse.find((e) => e[0] === 'rechner')![1] as { name: string }).name, 'Werkbank')
    const z = await ui.ruf<{ kern: { rechner: { name: string }; helfer?: unknown } }>('zustand')
    assert.equal(z.kern.rechner.name, 'Werkbank')
    assert.equal(z.kern.helfer, undefined, 'das Hilfsmodell liest die Oberfläche über helferLage')
    // Der Dialog benennt den Rechner über dieselbe Methode.
    assert.equal((await ui.ruf<{ name: string }>('rechnerBenennen', 'Esstisch')).name, 'Esstisch')
    assert.match((await cli(deck, projekt, ['einstellung', 'zeige', 'rechner.name'])).aus, /^rechner\.name = Esstisch/)
    // Tauchgang (R-85): das Fenster ist gelb, meldet dem System aber dunkel, damit Seiten und Terminal im dunklen scuba stehen.
    await ui.ruf('einstellen', { thema: 'tauchgang' })
    assert.equal(hell.at(-1), false)
    assert.equal(deck.dunkelThema, 'scuba')
    assert.equal(deck.hellThema, 'scuba-day')
  } finally {
    ui.stop()
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})
