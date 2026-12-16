// Kanal der Oberfläche zum Kern (R-58): Umschrift, WebSocket, Zugang und Herkunft, Wiederaufsetzen des Terminalstroms.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import http from 'http'
import net from 'net'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-kanal-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-kanal-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Kn = typeof import('../src/core/kanal')
type Fm = typeof import('../src/core/kanal-format')
type Ws = typeof import('../src/core/websocket')
type Ob = typeof import('../src/core/oberflaeche')
type Kv = typeof import('../src/ui/kern')
type Tm = typeof import('../src/core/tmux/manager')
type Sp = typeof import('../src/core/sprache')
type Mb = typeof import('../src/core/mobil')
let deckMod: DeckMod, srv: Srv, kn: Kn, fm: Fm, ws: Ws, ob: Ob, kv: Kv, tm: Tm, sp: Sp, mb: Mb

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  kn = await import('../src/core/kanal')
  fm = await import('../src/core/kanal-format')
  ws = await import('../src/core/websocket')
  ob = await import('../src/core/oberflaeche')
  kv = await import('../src/ui/kern')
  tm = await import('../src/core/tmux/manager')
  sp = await import('../src/core/sprache')
  mb = await import('../src/core/mobil')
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
const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()

/** Nur der Handschlag: gibt den HTTP-Status zurück, den der Server auf das Upgrade antwortet. */
function handschlag(port: number, kopf: Record<string, string>, pfad = '/kern'): Promise<number> {
  return new Promise((ja, nein) => {
    const req = http.request({ host: '127.0.0.1', port, path: pfad, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...kopf } })
    req.on('upgrade', (res, socket) => { socket.destroy(); ja(res.statusCode ?? 0) })
    req.on('response', (res) => { res.resume(); ja(res.statusCode ?? 0) })
    req.on('error', nein)
    req.end()
  })
}

test('Umschrift: Bytes, Ton und leere Felder kommen als dasselbe an; Umlaute und Steuerzeichen bleiben', () => {
  const ton = new Float32Array([0.5, -1, 0.25])
  const roh = { a: undefined, b: new Uint8Array([0, 255, 7]), c: Buffer.from('äöü'), d: [ton, undefined, 'Grüße 🦆 \x1b[31m\r\n'], e: { tief: { x: 1 } } }
  const zurueck = fm.dekodieren<typeof roh>(fm.kodieren(roh))
  assert.ok('a' in zurueck && zurueck.a === undefined)
  assert.ok(zurueck.b instanceof Uint8Array)
  assert.deepEqual([...zurueck.b], [0, 255, 7])
  assert.equal(Buffer.from(zurueck.c as Uint8Array).toString('utf-8'), 'äöü')
  assert.ok(zurueck.d[0] instanceof Float32Array)
  assert.deepEqual([...(zurueck.d[0] as Float32Array)], [0.5, -1, 0.25])
  assert.equal(zurueck.d[1], undefined)
  assert.equal(zurueck.d[2], 'Grüße 🦆 \x1b[31m\r\n')
  assert.deepEqual(zurueck.e, { tief: { x: 1 } })
})

test('WebSocket: eine Nachricht, an jeder Bytegrenze und mitten im Zeichen zerteilt und als Fortsetzungen geschickt, kommt ganz an', async () => {
  const server = http.createServer()
  const empfangen: string[] = []
  server.on('upgrade', (req, socket, kopf) => {
    const v = ws.annehmen(req, socket, kopf, 'probe')!
    v.on('nachricht', (t: string) => { empfangen.push(t); v.senden(`zurück: ${t}`) })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as net.AddressInfo).port
  try {
    const sock = net.connect(port, '127.0.0.1')
    await new Promise((r) => sock.once('connect', r))
    sock.write(`GET / HTTP/1.1\r\nhost: 127.0.0.1\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-version: 13\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)
    let antwort = Buffer.alloc(0)
    sock.on('data', (d: Buffer) => { antwort = Buffer.concat([antwort, d]) })
    await bis(() => antwort.includes('\r\n\r\n'))
    assert.match(antwort.toString('latin1'), /^HTTP\/1\.1 101[\s\S]*sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/)
    antwort = antwort.subarray(antwort.indexOf('\r\n\r\n') + 4)
    // „Grüße“: das ü (c3 bc) wird zwischen zwei Rahmen geteilt, und jedes Byte geht einzeln hinaus.
    const text = Buffer.from('Grüße aus dem Tunnel 🦆', 'utf-8')
    const schnitt = text.indexOf(0xbc)
    const teil1 = ws.rahmen(ws.OP.text, text.subarray(0, schnitt), true)
    teil1[0] &= 0x7f // ohne FIN: es folgt eine Fortsetzung
    const teil2 = ws.rahmen(ws.OP.weiter, text.subarray(schnitt), true)
    for (const b of Buffer.concat([teil1, ws.rahmen(ws.OP.ping, Buffer.from('x'), true), teil2])) { sock.write(Buffer.from([b])); await warte(1) }
    await bis(() => empfangen.length === 1)
    assert.equal(empfangen[0], 'Grüße aus dem Tunnel 🦆')
    // Antwort des Servers: unmaskiert; der Leser setzt sie auch über Lesegrenzen zusammen.
    await bis(() => antwort.length > 10)
    await warte(50)
    const leser = new ws.RahmenLeser(false)
    const rahmen = [...antwort].flatMap((b) => leser.lesen(Buffer.from([b])))
    assert.deepEqual(rahmen.map((r) => r.op), [ws.OP.pong, ws.OP.text])
    assert.equal(rahmen[1].nutz.toString('utf-8'), 'zurück: Grüße aus dem Tunnel 🦆')
    // Ein unmaskierter Rahmen vom Client verstößt gegen das Protokoll: der Server schließt.
    sock.write(ws.rahmen(ws.OP.text, Buffer.from('roh'), false))
    await new Promise((r) => sock.once('close', r))
    assert.equal(empfangen.length, 1)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('Zugang (V10): nur mit dem Schlüssel der Oberfläche und nur ohne Herkunft oder aus dem Fenster; Token, Cookie und fremde Seiten kommen nicht hinein', async () => {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const kanal = kn.kanalAnbinden(server, deck, () => ({ hallo: () => 'da' }))
  try {
    const s = kanal.schluessel
    const proto = (x: string) => ({ 'sec-websocket-protocol': `coop-deck, s.${x}` })
    // Der Schlüssel ist ein anderer als das Token, das Sessions kennen, und steht nirgends, wo eine Session oder Seite liest.
    assert.notEqual(s, deck.token)
    assert.notEqual(s, deck.seitenToken)
    assert.ok(!fs.readFileSync(path.join(process.env.COOP_DECK_HOME!, 'verbindung.json'), 'utf-8').includes(s))
    assert.equal(await handschlag(deck.port, proto(s), '/kern'), 101)
    assert.equal(await handschlag(deck.port, { ...proto(s), origin: 'file://' }), 101)
    assert.equal(await handschlag(deck.port, proto(s), '/anders'), 404)
    assert.equal(await handschlag(deck.port, {}), 403)
    assert.equal(await handschlag(deck.port, { 'sec-websocket-protocol': `s.${s}` }), 403)
    assert.equal(await handschlag(deck.port, proto(s.slice(0, -1) + (s.endsWith('0') ? '1' : '0'))), 403)
    // Das Token aus verbindung.json (Sessions, `coop`) und das Cookie der Typseiten öffnen den Kanal nicht.
    assert.equal(await handschlag(deck.port, proto(deck.token)), 403)
    assert.equal(await handschlag(deck.port, { ...proto(''), cookie: `coop_t=${deck.token}`, 'x-coop-token': deck.token }), 403)
    assert.equal(await handschlag(deck.port, proto(deck.seitenToken)), 403)
    assert.equal(await handschlag(deck.port, { ...proto(''), cookie: `coop_t=${deck.seitenToken}`, 'x-coop-token': deck.seitenToken }), 403)
    // Fremder Inhalt läuft abgeschottet mit Herkunft „null“; Typseiten und Dienste haben http://127.0.0.1:…; beide abgewiesen, selbst mit Schlüssel.
    for (const origin of ['null', deck.basis(), 'http://127.0.0.1:1234', 'https://example.com', 'file://x']) {
      assert.equal(await handschlag(deck.port, { ...proto(s), origin }), 403, origin)
    }
    // Die abgeschottete Auslieferung verbietet jeder Seite fremden Inhalts schon das Verbinden.
    const projekt = path.join(tmp, 'p-v10')
    fs.mkdirSync(projekt)
    fs.writeFileSync(path.join(projekt, 'seite.html'), '<script>new WebSocket("ws://127.0.0.1/kern")</script>')
    deck.projekte.hinzufuegen(projekt)
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    const seite = await fetch(`${deck.basis()}/p/${pid}/f/seite.html`, { headers: { 'x-coop-token': deck.seitenToken } })
    assert.match(seite.headers.get('content-security-policy') ?? '', /^sandbox allow-scripts;.*connect-src 'none'/)
    // Mit Schlüssel aus dem Fenster: Aufruf und Antwort, Unbekanntes mit Fehler, Ererbtes ist keine Methode.
    const k = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: s }))
    k.start()
    try {
      assert.equal(await k.ruf('hallo'), 'da')
      await assert.rejects(k.ruf('gibtsnicht'), /Unbekannte Methode gibtsnicht/)
      await assert.rejects(k.ruf('constructor'), /Unbekannte Methode/)
      await assert.rejects(k.ruf('toString'), /Unbekannte Methode/)
    } finally { k.stop() }
  } finally {
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Upgrade mit kaputtem Pfad (//) wird abgewiesen; der Server läuft weiter und nimmt danach eine gültige Verbindung an', async () => {
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const kanal = kn.kanalAnbinden(server, deck, () => ({ hallo: () => 'da' }))
  try {
    const proto = { 'sec-websocket-protocol': `coop-deck, s.${kanal.schluessel}` }
    for (const pfad of ['//', '//x:y', '//kern']) assert.equal(await handschlag(deck.port, proto, pfad), 404, pfad)
    // Gewöhnliche Anfragen mit demselben Pfad: abgelehnt, nicht abgestürzt.
    const roh = await new Promise<number>((ja, nein) => { const r = http.request({ host: '127.0.0.1', port: deck.port, path: '//' }, (res) => { res.resume(); ja(res.statusCode ?? 0) }); r.on('error', nein); r.end() })
    assert.ok(roh >= 400, String(roh))
    assert.equal(await handschlag(deck.port, proto, '/kern'), 101)
  } finally {
    kanal.trennen()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Abriss ohne Schließen (Schlaf, Tunnel weg): Stille gilt als Abriss, die Oberfläche verbindet sich neu', async () => {
  const server = http.createServer()
  let angenommen = 0
  // Ein Kern, der annimmt und dann schweigt: kein Pong auf den Puls, kein Schließen.
  server.on('upgrade', (req, socket, kopf) => { angenommen++; ws.annehmen(req, socket, kopf, 'coop-deck') })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as net.AddressInfo).port
  const k = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${port}/kern`, schluessel: 'x' }), { pulsMs: 50, stilleMs: 200, maxPauseMs: 50 })
  const ereignisse: string[] = []
  k.bei((name, wieder) => ereignisse.push(`${name}${wieder ? ':wieder' : ''}`))
  k.start()
  try {
    await bis(() => ereignisse.includes('kern-verbunden:wieder'))
    assert.deepEqual(ereignisse.slice(0, 3), ['kern-verbunden', 'kern-getrennt', 'kern-verbunden:wieder'])
    assert.ok(angenommen >= 2)
  } finally {
    k.stop()
    server.closeAllConnections()
    server.close()
  }
})

test('Terminalstrom über den Kanal: tippen, Ausgabe nach Nummer; nach einem Abriss wieder verbunden, Schnappschuss mit allem von dazwischen, danach laufende Ausgabe', { skip: ohneTmux }, async () => {
  const ordner = path.join(tmp, 'p-strom')
  fs.mkdirSync(ordner)
  const deck = new deckMod.Deck()
  await deck.start()
  const server = await srv.serverStarten(deck)
  let kern: ReturnType<Ob['kernMethoden']> | null = null
  const kanal = kn.kanalAnbinden(server, deck, () => kern!.methoden)
  kern = ob.kernMethoden({ deck, mobil: new mb.Mobil(deck), fern: new sp.Fernbedienung(), melden: kanal.melden, verbunden: kanal.verbunden })
  // Solange `weg` gilt, findet die Oberfläche den Kern nicht (wie ein Tunnel, der gerade neu aufgebaut wird).
  let weg = false
  const k = new kv.KernVerbindung(async () => (weg ? null : { adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: kanal.schluessel }), { maxPauseMs: 50 })
  const aus: { data: string; seq: number }[] = []
  const ereignisse: string[] = []
  k.bei((name, ...a) => {
    if (name === 'ausgabe') aus.push({ data: a[1], seq: a[2] })
    else ereignisse.push(`${name}${a[0] === true ? ':wieder' : ''}`)
  })
  k.start()
  try {
    const p = deck.projekte.hinzufuegen(ordner)!
    const s = await k.ruf<{ id: string }>('sitzungStarten', { projektId: p.id, art: 'terminal' })
    const snap1 = await k.ruf<{ wiederherstellen: string; seq: number }>('verbinden', s.id, 90, 24)
    assert.ok(snap1 && typeof snap1.seq === 'number')
    const nach = (seq: number) => aus.filter((x) => x.seq > seq).map((x) => x.data).join('')
    k.senden('eingabe', s.id, 'echo "Grü""ße-eins"\r')
    await bis(() => nach(snap1.seq).includes('Grüße-eins'))
    // Nummern steigen lückenlos: die Oberfläche filtert nach ihnen gegen den Schnappschuss.
    assert.ok(aus.every((x, i) => i === 0 || x.seq === aus[i - 1].seq + 1))

    // Abriss vom Kern aus. Was die Session währenddessen ausgibt, erreicht die Oberfläche nicht als Strom.
    weg = true
    kanal.trennen()
    await bis(() => ereignisse.includes('kern-getrennt'))
    deck.sitzungen.eingabe(s.id, 'echo "Da""zwischen-zwei"\r')
    await warte(400)
    weg = false
    await bis(() => ereignisse.includes('kern-verbunden:wieder'))
    assert.ok(!aus.some((x) => x.data.includes('Dazwischen-zwei')))

    // Neu verbunden: der Schnappschuss aus tmux zeigt den ganzen Bildschirm, auch was dazwischen kam.
    const snap2 = await k.ruf<{ wiederherstellen: string; seq: number }>('verbinden', s.id, 90, 24)
    assert.match(snap2.wiederherstellen, /Grüße-eins/)
    assert.match(snap2.wiederherstellen, /Dazwischen-zwei/)
    assert.ok(snap2.seq > snap1.seq)
    // Danach läuft die Ausgabe weiter, mit Nummern hinter dem Schnappschuss.
    k.senden('eingabe', s.id, 'echo "Da""nach-drei"\r')
    await bis(() => nach(snap2.seq).includes('Danach-drei'))
    assert.ok(!nach(snap2.seq).includes('Dazwischen-zwei'))
  } finally {
    k.stop()
    kanal.trennen()
    kern?.zuhoeren.stop()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})
