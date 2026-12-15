// Grenze zwischen zwei Kernen (R-62): Freigabe auf der Seite B (Fernschlüssel, feste Methodenliste, Abos, Rückstau),
// Weiche auf der Seite A (Kennungen mit Rechner, Weiterleitung, Ereignisse nur an die Oberfläche). Ohne SSH, im Prozess.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import http from 'http'
import os from 'os'
import path from 'path'
import { EventEmitter } from 'events'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-grenze-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-grenze-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Kn = typeof import('../src/core/kanal')
type Kv = typeof import('../src/ui/kern')
type Fg = typeof import('../src/core/fern/freigabe')
type Wc = typeof import('../src/core/fern/weiche')
type Ob = typeof import('../src/core/oberflaeche')
type Mb = typeof import('../src/core/mobil')
type Sp = typeof import('../src/core/sprache')
let deckMod: DeckMod, srv: Srv, kn: Kn, kv: Kv, fg: Fg, wc: Wc, ob: Ob, mb: Mb, sp: Sp

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  kn = await import('../src/core/kanal')
  kv = await import('../src/ui/kern')
  fg = await import('../src/core/fern/freigabe')
  wc = await import('../src/core/fern/weiche')
  ob = await import('../src/core/oberflaeche')
  mb = await import('../src/core/mobil')
  sp = await import('../src/core/sprache')
})

after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 5000): Promise<void> {
  for (let t = 0; t < ms && !was(); t += 25) await warte(25)
  assert.ok(was(), 'Bedingung nicht erreicht')
}

function handschlag(port: number, kopf: Record<string, string>): Promise<number> {
  return new Promise((ja, nein) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/kern', headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...kopf } })
    req.on('upgrade', (res, socket) => { socket.destroy(); ja(res.statusCode ?? 0) })
    req.on('response', (res) => { res.resume(); ja(res.statusCode ?? 0) })
    req.on('error', nein)
    req.end()
  })
}

test('Freigabe (V10): keine Einstellung, kein Schlüssel, kein Token und kein weiterer Rechner ist für einen anderen Rechner erreichbar', () => {
  const liste: readonly string[] = fg.FERN_METHODEN
  for (const m of ['zustand', 'kernEinstellen', 'einstellen', 'telegramEinstellen', 'telegramLage', 'mobilEinstellen', 'mobilLage', 'helferEinstellen', 'helferLage',
    'spracheEinstellen', 'zuhoerenAn', 'zuhoerenTon', 'sprechen', 'wurzelnSetzen', 'designOrdnerSetzen', 'dienstStarten', 'dienstSpeichern', 'dienstNeustarten', 'ablageDatei',
    'hilfeAdresse', 'huelle', 'rechnerRuf', 'rechnerNeu', 'rechnerVerbinden', 'rechnerListe', 'rechnerBenennen', 'rechnerProjekt', 'fensterSpeichern', 'oberflaeche',
    // Seit R-71 liegen die Einstellungen im Kern und eine Session kann sie mit `coop einstellung` setzen: auch das nicht von dort.
    'kernSicht', 'oberflaecheEinstellen', 'mobilStellen', 'helferProbe', 'telegramProbe', 'spracheLage', 'sprechProbe', 'designOrdner', 'einstellung', 'einstellungBefehl', 'einstellungGeaendert', 'befehl']) {
    assert.ok(!liste.includes(m), `${m} darf nicht freigegeben sein`)
  }
  // Die Tabelle nimmt nur Genanntes und nichts Ererbtes.
  const t = fg.fernTabelle({ projekte: () => 1, zustand: () => 2, telegramEinstellen: () => 3 })
  assert.deepEqual(Object.keys(t), ['projekte'])
  assert.equal(Object.getPrototypeOf(t), null)
  // Einen Ordner als Projekt aufnehmen (R-73) gibt es von dort nur in der strengen eigenen Fassung, nie in der des Fensters.
  assert.ok(liste.includes('projektHinzufuegen'))
  const fenster = () => 'fenster'
  assert.deepEqual(Object.keys(fg.fernTabelle({ projektHinzufuegen: fenster, heimatAbgleich: fenster })), [])
  assert.equal(fg.fernTabelle({ projektHinzufuegen: fenster }, { projektHinzufuegen: () => 'streng' }).projektHinzufuegen(), 'streng')
})

test('Ordner als Projekt von einem anderen Rechner (R-73): nur bestehende Ordner, nicht Heimat, darüber, Zustand oder ~/.ssh', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-ordner-')))
  try {
    const heim = path.join(tmp, 'heim')
    const zustand = path.join(heim, 'zustand')
    for (const o of [path.join(heim, 'arbeit', 'a'), zustand, path.join(heim, '.ssh')]) fs.mkdirSync(o, { recursive: true })
    fs.writeFileSync(path.join(heim, 'datei'), 'x')
    // Ein Verweis auf einen gesperrten Ort zählt wie der Ort selbst.
    fs.symlinkSync(path.join(heim, '.ssh'), path.join(heim, 'arbeit', 'schluessel'))
    const o = { heim, zustand }
    assert.equal(fg.fernOrdner('~/arbeit/a', o), path.join(heim, 'arbeit', 'a'))
    assert.equal(fg.fernOrdner(path.join(heim, 'arbeit') + '/', o), path.join(heim, 'arbeit'))
    for (const x of ['~', heim, tmp, '/', zustand, path.join(heim, '.ssh'), path.join(heim, 'arbeit', 'schluessel')]) assert.throws(() => fg.fernOrdner(x, o), /nicht als Projekt/, x)
    assert.throws(() => fg.fernOrdner('~/fehlt', o), /keinen Ordner/)
    assert.ok(!fs.existsSync(path.join(heim, 'fehlt')))
    assert.throws(() => fg.fernOrdner('~/datei', o), /kein Ordner/)
    for (const x of ['relativ', '', 'a\u0000b', '/a\nb', 42, null]) assert.throws(() => fg.fernOrdner(x, o), /absoluten Pfad/)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('Fernverbindung am Kanal: eigener Schlüssel, nur ohne Herkunft, nur freigegebene Methoden, Ereignisse und Terminalstrom nur auf Abo', async () => {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const fern = 'f0'.repeat(32)
  const kanal = kn.kanalAnbinden(server, deck, () => ({ hallo: () => 'da', zustand: () => ({ token: deck.token }) }), { schluessel: fern, methoden: () => fg.fernTabelle({ projekte: () => ['p'], zustand: () => ({ token: deck.token }) }) })
  const gemeldet: boolean[] = []
  kanal.beiOberflaeche((da) => gemeldet.push(da))
  const proto = (x: string) => ({ 'sec-websocket-protocol': `coop-deck, s.${x}` })
  try {
    assert.equal(await handschlag(deck.port, proto(fern)), 101)
    // Aus einem Browser (jede Herkunft, auch die des Fensters) gilt der Fernschlüssel nicht.
    for (const origin of ['file://', 'null', deck.basis()]) assert.equal(await handschlag(deck.port, { ...proto(fern), origin }), 403, origin)
    assert.equal(kn.upgradePruefen({ url: '/kern', headers: proto(fern) } as unknown as http.IncomingMessage, kanal.schluessel), 403)

    const ereignisse: unknown[][] = []
    const b = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: fern }))
    b.bei((name, ...a) => { if (!name.startsWith('kern-')) ereignisse.push([name, ...a]) })
    b.start()
    try {
      assert.deepEqual(await b.ruf('projekte'), ['p'])
      await assert.rejects(b.ruf('zustand'), /Unbekannte Methode zustand/)
      await assert.rejects(b.ruf('hallo'), /Unbekannte Methode hallo/)
      await assert.rejects(b.ruf('huelle', {}), /Unbekannte Methode huelle/)
      // Eine Fernverbindung zählt nicht als Oberfläche und bekommt keine Frage an eine Hülle.
      assert.equal(kanal.verbunden(), false)
      assert.equal(kanal.fensterDa(), false)
      assert.deepEqual(gemeldet, [])
      // Ohne Abo kein Ereignis.
      deck.emit('eingang')
      deck.emit('ausgabe', 's1', 'x', 1)
      await warte(150)
      assert.equal(ereignisse.length, 0)
      await b.ruf('fernAbo', true)
      deck.emit('eingang')
      deck.emit('rechner', { kennung: 'x' })
      deck.emit('ausgabe', 's1', 'noch nicht', 2)
      await bis(() => ereignisse.length >= 1)
      await warte(100)
      assert.deepEqual(ereignisse, [['eingang']], 'nur freigegebene Ereignisse, Ausgabe erst mit Terminal-Abo')
      await b.ruf('fernTerminal', 's1', true)
      deck.emit('ausgabe', 's2', 'fremd', 1)
      deck.emit('ausgabe', 's1', 'hallo', 3)
      await bis(() => ereignisse.length >= 2)
      await warte(100)
      assert.deepEqual(ereignisse[1], ['ausgabe', 's1', 'hallo', 3])
      assert.equal(ereignisse.length, 2)
      // Was von einem anderen Rechner kommt, geht nur an die Oberflächen hier, nie wieder hinaus (R-78): Haben zwei
      // Rechner einander eingetragen, liefe es sonst im Kreis, mit jedem Umlauf länger (gemessen am 15.12.2026).
      kanal.meldenHier('sitzung', { id: '@b:s1' })
      kanal.meldenHier('eingang')
      await warte(150)
      assert.equal(ereignisse.length, 2, 'meldenHier erreicht keinen anderen Rechner')
    } finally { b.stop() }

    // Eine Oberfläche meldet sich an und ab: der Kern erfährt es (Abos bei anderen Rechnern hängen daran).
    const o = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: kanal.schluessel }))
    o.start()
    assert.equal(await o.ruf('hallo'), 'da')
    await bis(() => gemeldet.length === 1)
    o.stop()
    await bis(() => gemeldet.length === 2)
    assert.deepEqual(gemeldet, [true, false])
  } finally {
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Rückstau: eine langsame Fernverbindung verliert Terminalausgabe statt den Kern zu stauen und holt den Bildschirm danach neu', async () => {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const fern = 'f1'.repeat(32)
  const kanal = kn.kanalAnbinden(server, deck, () => ({}), { schluessel: fern, methoden: () => ({}) })
  // Roh über TCP, damit sich das Lesen anhalten lässt.
  const net = await import('net')
  const ws = await import('../src/core/websocket')
  const fm = await import('../src/core/kanal-format')
  const s = net.connect(deck.port, '127.0.0.1')
  await new Promise((r) => s.once('connect', r))
  s.write(`GET /kern HTTP/1.1\r\nhost: x\r\nconnection: Upgrade\r\nupgrade: websocket\r\nsec-websocket-version: 13\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\nsec-websocket-protocol: coop-deck, s.${fern}\r\n\r\n`)
  let kopf = Buffer.alloc(0)
  await new Promise<void>((ja) => { const f = (d: Buffer) => { kopf = Buffer.concat([kopf, d]); const i = kopf.indexOf('\r\n\r\n'); if (i >= 0) { s.off('data', f); s.pause(); kopf = kopf.subarray(i + 4); ja() } }; s.on('data', f) })
  const v = new ws.WsVerbindung(s, kopf, true)
  const neu: string[] = []
  let ausgaben = 0
  v.on('nachricht', (text: string) => { const m = fm.dekodieren<{ ereignis?: string; args?: unknown[] }>(text); if (m.ereignis === 'neu-verbunden') neu.push(String(m.args?.[0])); if (m.ereignis === 'ausgabe') ausgaben++ })
  try {
    v.senden(fm.kodieren({ nr: 1, ruf: 'fernTerminal', args: ['s1', true] }))
    s.resume()
    await warte(150)
    // Jetzt liest die Gegenstelle nicht mehr: 4 MB Ausgabe stauen sich nicht unbegrenzt.
    s.pause()
    const stueck = 'x'.repeat(64 * 1024)
    for (let i = 0; i < 64; i++) deck.emit('ausgabe', 's1', stueck, i)
    s.resume()
    await bis(() => neu.length === 1, 10000)
    assert.deepEqual(neu, ['s1'])
    assert.ok(ausgaben < 64, `verworfen: ${64 - ausgaben} von 64`)
  } finally {
    v.trennen()
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

/** Ein Fernrechner zum Anfassen: merkt sich Aufrufe, antwortet nach Tabelle. */
class FalscheFerne extends EventEmitter {
  rufe: [string, string, unknown[]][] = []
  terminals: string[] = []
  da = true
  antworten: Record<string, unknown> = {}
  ruf(name: string, methode: string, args: unknown[]) { this.rufe.push([name, methode, args]); return Promise.resolve(this.antworten[methode]) }
  terminal(name: string, sid: string, an: boolean) { this.terminals.push(`${name}:${sid}:${an}`) }
  seitenZiel() { return this.da ? { sock: '/x', port: 4711, schluessel: 'k' } : null }
  verbunden() { return this.da ? ['werkbank'] : [] }
  lage() { return [{ name: 'werkbank', zustand: this.da ? 'verbunden' : 'getrennt' }] }
}

test('Weiche: entfernte Kennungen gehen ohne Präfix an den Rechner und kommen mit Präfix zurück; lokale bleiben lokal', async () => {
  const lokal: string[] = []
  const tabelle = {
    eingabe: (sid: string, d: string) => { lokal.push(`eingabe ${sid} ${d}`) },
    verbinden: () => ({ wiederherstellen: '', seq: 0 }),
    sitzungStarten: (o: { projektId: string }) => ({ id: 'aaaa', projektId: o.projektId }),
    projektOeffnen: () => null,
    projektAendern: (pid: string) => { lokal.push(`aendern ${pid}`) },
    projektVergessen: (pid: string) => { lokal.push(`vergessen ${pid}`) },
    projektZeigen: (pid: string) => { lokal.push(`zeigen ${pid}`) },
    rueckmeldungSenden: () => ({ id: 'r' }),
    eingang: () => [{ art: 'hinweis', projektId: 'p1', kennung: 'h1', zeit: '2026-12-14T10:00:00Z' }],
    projekte: () => [{ id: 'gleich-1234', name: 'hier' }],
    laufend: () => ({ 'gleich-1234': 1 }),
    suche: (frage: string) => [frage],
    oberflaeche: () => ({ layout: { '@werkbank:gleich-1234': { aktivNr: 1 }, 'gleich-1234': { aktivNr: 9 } } }),
  }
  const ferne = new FalscheFerne()
  const gemeldet: unknown[][] = []
  const { methoden } = wc.weiche(tabelle, { ferne: ferne as never, port: () => 9000, melden: (n, ...a) => gemeldet.push([n, ...a]), seitenToken: (n) => `tok-${n}` })

  // Lokal: unverändert, auch wenn ein Text wie eine Kennung aussieht.
  methoden.eingabe('abc', '@werkbank:x')
  assert.deepEqual(lokal, ['eingabe abc @werkbank:x'])
  assert.deepEqual(await methoden.suche('@werkbank:egal'), ['@werkbank:egal'])
  // Entfernt: Aufruf dort ohne Präfix, Terminalstrom erst mit `verbinden`.
  await methoden.eingabe('@werkbank:abc', 'ls\r')
  assert.deepEqual(ferne.rufe.at(-1), ['werkbank', 'eingabe', ['abc', 'ls\r']])
  assert.equal(lokal.length, 1, 'nichts lokal')
  await methoden.verbinden('@werkbank:abc', 80, 24)
  assert.deepEqual(ferne.terminals, ['werkbank:abc:true'])
  methoden.terminalZu('@werkbank:abc')
  assert.deepEqual(ferne.terminals, ['werkbank:abc:true', 'werkbank:abc:false'])
  ferne.antworten.sitzungStarten = { id: 'bbbb', projektId: 'gleich-1234', titel: 't' }
  const s = await methoden.sitzungStarten({ projektId: '@werkbank:gleich-1234', art: 'terminal' }) as { id: string; projektId: string; rechner: string }
  assert.deepEqual(ferne.rufe.at(-1)?.[2], [{ projektId: 'gleich-1234', art: 'terminal' }])
  assert.deepEqual([s.id, s.projektId, s.rechner], ['@werkbank:bbbb', '@werkbank:gleich-1234', 'werkbank'])
  // Adressen des Kerns dort kommen unter der Herkunft dieses Rechners an; fremde Adressen bleiben.
  ferne.antworten.projektOeffnen = { projekt: { id: 'gleich-1234' }, artefakte: [{ id: 'a', adresse: 'http://127.0.0.1:4711/p/gleich-1234/a/a/' }, { id: 'w', adresse: 'https://example.com/' }], sitzungen: [{ id: 'bbbb', projektId: 'gleich-1234' }], layout: { x: 1 } }
  const raum = await methoden.projektOeffnen('@werkbank:gleich-1234') as { artefakte: { adresse: string }[]; sitzungen: { id: string }[]; layout: unknown }
  assert.equal(raum.artefakte[0].adresse, 'http://werkbank.fern.localhost:9000/p/gleich-1234/a/a/')
  assert.equal(raum.artefakte[1].adresse, 'https://example.com/')
  assert.equal(raum.sitzungen[0].id, '@werkbank:bbbb')
  // Das Layout dort gilt nicht; es gilt das hier gemerkte, unter der Kennung mit Rechner.
  assert.deepEqual(raum.layout, { aktivNr: 1 })
  // Rückmeldung: Projekt und Session müssen auf demselben Rechner liegen.
  await assert.rejects(async () => methoden.rueckmeldungSenden('@werkbank:gleich-1234', { ziel: 'lokal1' }), /verschiedenen Rechnern/)
  assert.throws(() => methoden.rueckmeldungSenden('gleich-1234', { ziel: '@werkbank:bbbb' }), /verschiedenen Rechnern/)
  await methoden.rueckmeldungSenden('@werkbank:gleich-1234', { ziel: '@werkbank:bbbb', notiz: 'n' })
  assert.deepEqual(ferne.rufe.at(-1)?.[2][1], { ziel: 'bbbb', notiz: 'n' })
  // Nur hier: klare Meldung statt lokaler Suche.
  assert.throws(() => methoden.projektAendern('@werkbank:gleich-1234', { favorit: true }), /nur mit Projekten und Sessions dieses Rechners/)
  // Aus der Liste nehmen und im Finder zeigen (R-82) gehen nur hier; auf einem anderen Rechner gibt es dafür kein Recht.
  assert.throws(() => methoden.projektVergessen('@werkbank:gleich-1234'), /nur mit Projekten und Sessions dieses Rechners/)
  assert.throws(() => methoden.projektZeigen('@werkbank:gleich-1234'), /nur mit Projekten und Sessions dieses Rechners/)
  assert.equal(ferne.rufe.some((r) => r[1] === 'projektVergessen' || r[1] === 'projektZeigen'), false)
  assert.equal(lokal.some((x) => x.startsWith('vergessen') || x.startsWith('zeigen')), false)

  // Gleiche Kennungen auf zwei Rechnern bleiben unterscheidbar.
  ferne.antworten.projekte = [{ id: 'gleich-1234', name: 'dort' }]
  ferne.antworten.laufend = { 'gleich-1234': 2 }
  const alle = await methoden.projekteAlle() as { projekte: { id: string; rechner?: string }[]; laufend: Record<string, number> }
  assert.deepEqual(alle.projekte.map((p) => [p.id, p.rechner]), [['gleich-1234', undefined], ['@werkbank:gleich-1234', 'werkbank']])
  assert.deepEqual(alle.laufend, { 'gleich-1234': 1, '@werkbank:gleich-1234': 2 })
  // Eingang über beide Rechner.
  ferne.antworten.eingang = [{ art: 'frage', projektId: 'gleich-1234', kennung: 'f1', sitzung: 'bbbb', frage: { id: 'f1', von: 'bbbb' }, zeit: '2026-12-14T11:00:00Z' }]
  const e = await methoden.eingang() as { projektId: string; sitzung?: string; rechner?: string; frage?: { von: string } }[]
  assert.deepEqual(e.map((x) => [x.projektId, x.rechner]), [['@werkbank:gleich-1234', 'werkbank'], ['p1', undefined]])
  assert.equal(e[0].frage?.von, '@werkbank:bbbb')
  // Getrennt: kein Fehler, die Projekte bleiben als getrennt stehen, der Eingang zeigt nur, was hier ist.
  ferne.da = false
  const ohne = await methoden.eingang() as unknown[]
  assert.equal(ohne.length, 1)
  const alle2 = await methoden.projekteAlle() as { projekte: { id: string; getrennt?: boolean }[] }
  assert.deepEqual(alle2.projekte.map((p) => [p.id, p.getrennt]), [['gleich-1234', undefined], ['@werkbank:gleich-1234', true]])
  assert.deepEqual(methoden.fernSeiten(), [])
  ferne.da = true
  assert.deepEqual(methoden.fernSeiten(), [{ name: 'werkbank', basis: 'http://werkbank.fern.localhost:9000', token: 'tok-werkbank' }])
})

test('Ereignisse von dort (V10): mit Rechner und Präfix nur an die Oberfläche; Unbekanntes und Kaputtes fällt weg', () => {
  const ferne = new FalscheFerne()
  const gemeldet: unknown[][] = []
  wc.weiche({}, { ferne: ferne as never, port: () => 9000, melden: (n, ...a) => gemeldet.push([n, ...a]), seitenToken: () => '' })
  ferne.emit('ereignis', 'werkbank', 'ausgabe', ['abc', 'hallo', 7])
  ferne.emit('ereignis', 'werkbank', 'sitzung', [{ id: 'abc', projektId: 'p1', titel: 'x' }])
  ferne.emit('ereignis', 'werkbank', 'aktion', ['p1', { art: 'auftrag', text: 'tu was' }])
  ferne.emit('ereignis', 'werkbank', 'zeigen', [{ projektId: 'p1', url: 'http://127.0.0.1:4711/u/k/p/p1/f/x.html' }])
  // Was dort Sache des Fensters wäre oder nicht auf der Liste steht, kommt nicht durch.
  for (const n of ['rechner', 'fernrechner', 'vorlesen', 'zuhoeren', 'fernbedienung', 'frage-an-huelle']) ferne.emit('ereignis', 'werkbank', n, [{}])
  ferne.emit('ereignis', 'werkbank', 'ausgabe', [{ nicht: 'text' }, 1])
  ferne.emit('ereignis', 'werkbank', 'sitzung', ['kein objekt'])
  assert.deepEqual(gemeldet, [
    ['ausgabe', '@werkbank:abc', 'hallo', 7],
    ['sitzung', { id: '@werkbank:abc', projektId: '@werkbank:p1', titel: 'x', rechner: 'werkbank' }],
    // Eine Aktion gilt dem entfernten Projekt; die Oberfläche handelt nur, wenn genau dieses offen ist.
    ['aktion', '@werkbank:p1', { art: 'auftrag', text: 'tu was' }],
    ['zeigen', { projektId: '@werkbank:p1', url: 'http://werkbank.fern.localhost:9000/u/k/p/p1/f/x.html', rechner: 'werkbank' }],
  ])
})

test('Zweite Antwort auf eine Frage wird abgewiesen, die erste gilt', async () => {
  const pk = await import('../src/core/protokoll')
  const projekt = path.join(tmp, 'frage-p')
  fs.mkdirSync(projekt, { recursive: true })
  const { frage } = pk.frageAnlegen(projekt, { von: 's1', titel: 'Weiter?', optionen: [{ id: 'A', titel: 'Ja' }, { id: 'B', titel: 'Nein' }] })
  pk.frageBeantworten(projekt, frage.id, { option: 'A' })
  assert.throws(() => pk.frageBeantworten(projekt, frage.id, { option: 'B' }), /schon beantwortet.*erste Antwort/)
  assert.equal(pk.fragen(projekt).find((f) => f.id === frage.id)!.antwort!.option, 'A')
  void ob; void mb; void sp
})
