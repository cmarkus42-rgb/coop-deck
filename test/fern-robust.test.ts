// Nichts, was ein anderer Rechner schickt, darf diesen Kern beenden oder die Oberfläche hier steuern (R-62, V10).
// Seiten über den Kern hier mit kaputten Antworten von dort, Ereignisse mit fremden Adressen, Cookies der Hülle.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import http from 'http'
import net from 'net'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-robust-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-robust-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Se = typeof import('../src/core/fern/seiten')
type Wc = typeof import('../src/core/fern/weiche')
type Cg = typeof import('../src/shell/cookie-grenze')
let deckMod: DeckMod, srv: Srv, se: Se, wc: Wc, cg: Cg

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  se = await import('../src/core/fern/seiten')
  wc = await import('../src/core/fern/weiche')
  cg = await import('../src/shell/cookie-grenze')
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** Ein „Kern dort“, der auf einem Unix-Socket rohe, auch kaputte HTTP-Antworten schreibt. */
const ROH: Record<string, string> = {
  '/gut': 'HTTP/1.1 200 OK\r\ncontent-type: text/plain\r\ncontent-length: 2\r\n\r\nok',
  '/status999': 'HTTP/1.1 999 Quatsch\r\ncontent-type: application/octet-stream\r\ncontent-length: 2\r\n\r\nok',
  '/status999text': 'HTTP/1.1 999 Quatsch\r\ncontent-type: text/html\r\nconnection: close\r\n\r\n<p>x</p>',
  '/status42': 'HTTP/1.1 42 Klein\r\ncontent-type: text/plain\r\ncontent-length: 2\r\n\r\nok',
  '/status101': 'HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n',
  '/status304': 'HTTP/1.1 304 Not Modified\r\netag: "x"\r\n\r\n',
  '/kopf': 'HTTP/1.1 200 OK\r\ncontent-type: application/octet-stream\r\ncache-control: no-store\r\netag: "e"\r\ntrailer: x-nach\r\nupgrade: h2c\r\nte: trailers\r\nproxy-connection: keep-alive\r\nset-cookie: coop_t=geklaut\r\nx-geheim: 1\r\nkeep-alive: timeout=5\r\nalt-svc: h3=":1"\r\ncontent-length: 2\r\n\r\nok',
  '/steuer': 'HTTP/1.1 200 OK\r\ncontent-type: text/plain\r\nx-a: a\x01b\r\ncontent-length: 2\r\n\r\nok',
  '/kaputt': 'HTTP/1.1 2xx Kaputt\r\n\r\n',
  '/halb': 'HTTP/1.1 200 OK\r\ncontent-type: application/octet-stream\r\ncontent-length: 1000\r\n\r\nnur ein Teil',
  '/halbtext': 'HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-length: 1000\r\n\r\nnur ein Teil',
}

function dortStarten(sock: string): Promise<net.Server> {
  const s = net.createServer((c) => {
    let kopf = ''
    c.on('data', (d) => {
      kopf += d.toString('latin1')
      if (!kopf.includes('\r\n\r\n')) return
      const pfad = kopf.split(' ')[1]?.split('?')[0] ?? '/'
      c.end(ROH[pfad] ?? ROH['/gut'], 'latin1')
    })
    c.on('error', () => {})
  })
  return new Promise((ja) => s.listen(sock, () => ja(s)))
}

function holen(port: number, pfad: string, host: string): Promise<{ status: number; kopf: http.IncomingHttpHeaders; text: string } | { fehler: string }> {
  return new Promise((ja) => {
    const req = http.request({ host: '127.0.0.1', port, path: pfad, headers: { host } }, (res) => {
      let text = ''
      res.setEncoding('latin1')
      res.on('data', (d) => (text += d))
      res.on('end', () => ja({ status: res.statusCode ?? 0, kopf: res.headers, text }))
      res.on('error', (e) => ja({ fehler: e.message }))
      res.on('aborted', () => ja({ fehler: 'abgebrochen' }))
    })
    req.on('error', (e) => ja({ fehler: e.message }))
    req.setTimeout(5000, () => { req.destroy(); ja({ fehler: 'Zeit' }) })
    req.end()
  })
}

test('Seiten von dort: kaputter Status, verbotene und kaputte Kopfzeilen, abgerissene Antworten beenden nur die eine Anfrage', async () => {
  const sock = path.join(tmp, 'dort.sock')
  const dort = await dortStarten(sock)
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  const ferne = { seitenZiel: () => ({ sock, port: 4711, schluessel: 's' }) } as unknown as import('../src/core/fern').Fernrechner
  deck.seitenWeiche = (req, res) => se.seitenAnfrage({ ferne, port: () => deck.port, token: () => deck.seitenToken }, req, res)
  const unbehandelt: unknown[] = []
  const fang = (e: unknown) => unbehandelt.push(e)
  process.on('uncaughtException', fang)
  const host = `werkbank.fern.localhost:${deck.port}`
  const mitT = (p: string) => `${p}?t=${se.seitenToken(deck.seitenToken, 'werkbank')}`
  try {
    const gut = await holen(deck.port, mitT('/gut'), host)
    assert.ok('status' in gut && gut.status === 200 && gut.text === 'ok')

    for (const p of ['/status999', '/status999text', '/status42']) {
      const r = await holen(deck.port, mitT(p), host)
      assert.ok('status' in r && r.status === 502, `${p}: ${JSON.stringify(r)}`)
    }
    // 1xx und 304 sind gültige Antworten von dort, aber nicht im Bereich 200–599 bzw. ohne Körper: 101 wird 502, 304 bleibt.
    const r101 = await holen(deck.port, mitT('/status101'), host)
    assert.ok('fehler' in r101 || r101.status === 502, JSON.stringify(r101))
    const r304 = await holen(deck.port, mitT('/status304'), host)
    assert.ok('status' in r304 && r304.status === 304)

    // Kopfzeilen: nur die Positivliste kommt zurück.
    const k = await holen(deck.port, mitT('/kopf'), host)
    assert.ok('status' in k && k.status === 200)
    for (const weg of ['trailer', 'upgrade', 'te', 'proxy-connection', 'x-geheim', 'alt-svc']) assert.equal(k.kopf[weg], undefined, weg)
    assert.equal(k.kopf['cache-control'], 'no-store')
    assert.equal(k.kopf.etag, '"e"')
    // Gesetzt wird nur das eigene Cookie der Seiten, nie eines von dort.
    assert.deepEqual((k.kopf['set-cookie'] ?? []).map((c) => c.split('=')[0]), ['coop_f'])

    // Jede Antwort trägt die Richtlinie des Kerns hier, zusätzlich zu der von dort; ein Service Worker wird abgewiesen.
    assert.ok(([] as string[]).concat(gut.kopf['content-security-policy'] ?? []).includes(se.SEITEN_RICHTLINIE), JSON.stringify(gut.kopf))
    const sw = await new Promise<number>((ja) => http.get({ host: '127.0.0.1', port: deck.port, path: mitT('/gut'), headers: { host, 'service-worker': 'script' } }, (r) => { r.resume(); ja(r.statusCode ?? 0) }).on('error', () => ja(0)))
    assert.equal(sw, 403)

    // Was der Parser von dort nicht annimmt, wird 502; Abgerissenes beendet die Antwort hier.
    for (const p of ['/steuer', '/kaputt']) {
      const r = await holen(deck.port, mitT(p), host)
      assert.ok('status' in r && r.status === 502, `${p}: ${JSON.stringify(r)}`)
    }
    for (const p of ['/halb', '/halbtext']) {
      const r = await holen(deck.port, mitT(p), host)
      assert.ok('fehler' in r || r.status === 502, `${p}: ${JSON.stringify(r)}`)
    }

    // Wirft writeHead hier (in beiden Wegen: gepuffert und Strom), endet nur diese Anfrage.
    for (const p of ['/gut', '/kopf']) {
      deck.seitenWeiche = (req, res) => {
        res.writeHead = () => { throw new RangeError('kaputt') }
        return se.seitenAnfrage({ ferne, port: () => deck.port, token: () => deck.seitenToken }, req, res)
      }
      const r = await holen(deck.port, mitT(p), host)
      assert.ok('fehler' in r, `${p}: ${JSON.stringify(r)}`)
    }

    // Wirft die Weiche selbst, endet nur die Anfrage (server.ts).
    deck.seitenWeiche = () => { throw new Error('kaputt') }
    const w = await holen(deck.port, '/x', host)
    assert.ok('fehler' in w, JSON.stringify(w))
    deck.seitenWeiche = (req, res) => se.seitenAnfrage({ ferne, port: () => deck.port, token: () => deck.seitenToken }, req, res)

    // Der Kern läuft weiter.
    const danach = await holen(deck.port, mitT('/gut'), host)
    assert.ok('status' in danach && danach.status === 200)
    assert.deepEqual(unbehandelt, [])
  } finally {
    process.off('uncaughtException', fang)
    deck.stop()
    await new Promise((r) => server.close(r))
    await new Promise((r) => dort.close(r))
  }
})

test('Status und Kopfzeilen von dort: nur ganzzahlig 200–599, nur die Positivliste, keine Steuerzeichen', () => {
  for (const c of [200, 204, 404, 599]) assert.equal(se.statusVonDort(c), c)
  for (const c of [undefined, 0, 99, 101, 199, 600, 999, 200.5, NaN, '200', -1]) assert.equal(se.statusVonDort(c), 502, String(c))
  const k = se.kopfVonDort({ 'content-type': 'text/html', trailer: 'x', upgrade: 'h2c', te: 'trailers', 'proxy-connection': 'x', 'transfer-encoding': 'chunked', 'content-length': '3', connection: 'close', 'set-cookie': ['a=b'], location: 'http://127.0.0.1:9/a', 'x-a': 'b', etag: 'a\nb' } as http.IncomingHttpHeaders, 'http://127.0.0.1:9', 'http://w.fern.localhost:1')
  assert.deepEqual(k, { 'content-type': 'text/html', location: 'http://w.fern.localhost:1/a' })
  // Eine Weiterleitung von dort führt nie auf diesen Rechner selbst, in keiner Schreibweise.
  const ort = (l: string) => se.kopfVonDort({ location: l } as http.IncomingHttpHeaders, 'http://127.0.0.1:9', 'http://w.fern.localhost:1').location
  for (const l of ['http://127.0.0.1:8742/x', 'http://localhost:1/x', 'http://[::1]:3/', 'http://2130706433/', 'http://anderer.fern.localhost:1/', '//127.0.0.1:5/x', 'javascript:alert(1)', 'file:///etc/passwd', '/\\\\127.0.0.1/x', 'x/y', Buffer.from('http://ｌｏｃａｌｈｏｓｔ:5/', 'utf-8').toString('latin1'), 'http://ｌｏｃａｌｈｏｓｔ:5/', 'http://bei spiel.com/']) assert.equal(ort(l), undefined, l)
  assert.equal(ort('/a/b'), '/a/b')
  assert.equal(ort('http://127.0.0.1:9/a'), 'http://w.fern.localhost:1/a')
  assert.equal(ort('https://beispiel.com/x'), 'https://beispiel.com/x')
  assert.equal(ort('HTTPS://Beispiel.COM'), 'https://beispiel.com/')
})

test('Grenze: zeigen von dort öffnet keine Adresse auf diesem Rechner, in keiner Schreibweise', () => {
  const g = new wc.Grenze('werkbank', () => 'http://127.0.0.1:5000', 'http://werkbank.fern.localhost:7000')
  // Schon Weitergereichtes (Kennung mit Rechner davor) nimmt die Grenze nicht an (R-78).
  assert.equal(g.ereignis('sitzung', [{ id: '@andere:s1', titel: 'x' }]), null)
  assert.equal(g.ereignis('ausgabe', ['@andere:s1', 'x', 1]), null)
  assert.notEqual(g.ereignis('ausgabe', ['s1', 'x', 1]), null)
  const url = (u: unknown) => (g.ereignis('zeigen', [{ projektId: 'p', url: u }])![0] as { url?: string }).url
  // Aus der Basis dort umgeschrieben: bleibt, auf die Seiten hier.
  assert.equal(url('http://127.0.0.1:5000/p/x/a/y'), 'http://werkbank.fern.localhost:7000/p/x/a/y')
  // Offene Adressen bleiben.
  assert.equal(url('https://example.org/a'), 'https://example.org/a')
  for (const u of ['http://127.0.0.1:5001/', 'http://localhost:7000/', 'http://LOCALHOST:7000/', 'http://localhost.:7000/', 'http://werkbank.fern.localhost:7000/',
    'http://anders.fern.localhost:7000/', 'http://x.LocalHost./', 'http://[::1]:7000/', 'http://[0:0:0:0:0:0:0:1]/', 'http://[::]/', 'http://[::ffff:127.0.0.1]/',
    'http://0.0.0.0:7000/', 'http://0/', 'http://2130706433/', 'http://0x7f000001/', 'http://0x7f.1/', 'http://127.1/', 'http://0177.0.0.1/', 'http://127.0.0.1.:7000/',
    'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'coop://x', 'nicht eine Adresse', 42, { a: 1 }]) {
    assert.equal(url(u), undefined, String(u))
  }
  // Nur bekannte Felder, nur Zeichenketten.
  const z = g.ereignis('zeigen', [{ projektId: 'p', artefakt: 'a', datei: 'x/y.md', ref: 3, fremd: 'x' }])![0]
  assert.deepEqual(z, { artefakt: 'a', datei: 'x/y.md', projektId: '@werkbank:p', rechner: 'werkbank' })
  // Die Session, die zeigt, reist als Kennung mit; ihr Titel nicht.
  assert.deepEqual(g.ereignis('zeigen', [{ projektId: 'p', artefakt: 'a', sitzung: 's1', titel: 'Text von dort' }])![0], { artefakt: 'a', projektId: '@werkbank:p', rechner: 'werkbank', sitzung: '@werkbank:s1' })
  // Adressen in Antworten und im Raum ebenso: Dienste dort auf 127.0.0.1 meinen den Rechner dort.
  assert.equal(g.adresse('http://127.0.0.1:3000/'), undefined)
  assert.deepEqual(g.dienste([{ name: 'd', url: 'http://127.0.0.1:3000' }]), [{ name: 'd', url: undefined }])
  const raum = g.raum({ projekt: { id: 'p' }, artefakte: [{ id: 'a', adresse: 'http://localhost:1/' }, { id: 'b', adresse: 'http://127.0.0.1:5000/b' }], dienste: [] }) as { artefakte: { adresse?: string }[] }
  assert.deepEqual(raum.artefakte.map((a) => a.adresse), [undefined, 'http://werkbank.fern.localhost:7000/b'])
})

test('Grenze: hinweis, aktion, dateien und dienste von dort tragen nur bekannte Felder, keine Adressen und keine Pfade', () => {
  const g = new wc.Grenze('werkbank', () => 'http://127.0.0.1:5000', 'http://werkbank.fern.localhost:7000')
  const h = g.ereignis('hinweis', ['p', { id: 'h1', zeit: 'z', von: 's', text: 't', artefakt: 'a', ref: 'datei:x', url: 'http://localhost/', gesehen: 'ja', pfad: '/etc' }])
  assert.deepEqual(h, ['@werkbank:p', { id: 'h1', zeit: 'z', artefakt: 'a', ref: 'datei:x', text: 't', format: 1, von: '@werkbank:s', rechner: 'werkbank' }])
  assert.deepEqual(g.ereignis('aktion', ['p', { art: 'auftrag', text: 'x', url: 'http://localhost/', sitzung: 'lokal' }]), ['@werkbank:p', { art: 'auftrag', text: 'x' }])
  assert.equal(g.ereignis('aktion', ['p', { art: 'oeffnen', url: 'http://localhost/' }]), null)
  assert.deepEqual(g.ereignis('dateien', ['p', 'artefakte']), ['@werkbank:p', 'artefakte'])
  assert.deepEqual(g.ereignis('dateien', ['p', '/Users/x']), ['@werkbank:p'])
  assert.deepEqual(g.ereignis('dienste', ['p', 'http://localhost/']), ['@werkbank:p'])
  // Ausgabe eines Dienstes dort (R-80): nur Text, Zeit und Kürzung; Steuerzeichen und Fremdes fallen weg.
  assert.deepEqual(g.ausgabe({ text: 'a\u001b[31mb\nc\u0007', zeit: 'z', gekuerzt: false, pfad: '/etc' }), { text: 'a[31mb\nc', zeit: 'z', gekuerzt: false })
  assert.deepEqual(g.ausgabe(null), { text: '', zeit: null, gekuerzt: false })
  assert.equal((g.ausgabe({ text: 'x'.repeat(200 * 1024) }) as { gekuerzt: boolean }).gekuerzt, true)
  // Kaputtes fällt weg, ohne zu werfen.
  for (const [n, a] of [['zeigen', [null]], ['hinweis', [1, 2]], ['aktion', ['p', { art: 1 }]], ['ausgabe', [{}, []]], ['sitzung', ['x']], ['frage', []], ['unbekannt', [1]]] as [string, unknown[]][]) {
    assert.equal(g.ereignis(n, a), null, n)
  }
})

test('Hülle (R-56/R-62): coop_f geht nur an <name>.fern.localhost:<Port des Decks>; ein Lauscher auf einem anderen Port bekommt es nie', async () => {
  const port = 7000
  const keks = { cookie: 'coop_t=deck; coop_f=fern; anderes=1' }
  assert.equal(cg.herkunft('http://127.0.0.1:7000/x', port), 'deck')
  assert.equal(cg.herkunft('http://werkbank.fern.localhost:7000/x', port), 'fern')
  for (const u of ['http://werkbank.fern.localhost:7001/', 'http://werkbank.fern.localhost/', 'https://werkbank.fern.localhost:7000/', 'http://werkbank.fern.localhost.:7000/',
    'http://-x.fern.localhost:7000/', 'http://a.b.fern.localhost:7000/', 'http://fern.localhost:7000/', 'ws://werkbank.fern.localhost:7001/']) {
    assert.equal(cg.herkunft(u, port), 'fernFremd', u)
    assert.ok(cg.abbrechen(u, port), u)
  }
  // Ohne Verbindung zum Kern gilt jede fern-Adresse als fremd.
  assert.ok(cg.abbrechen('http://werkbank.fern.localhost:7000/', null))
  assert.deepEqual(cg.anfrageKopf(keks, 'http://127.0.0.1:7000/', port), { cookie: 'coop_t=deck; anderes=1' })
  assert.deepEqual(cg.anfrageKopf(keks, 'http://werkbank.fern.localhost:7000/', port), { cookie: 'coop_f=fern; anderes=1' })
  assert.deepEqual(cg.anfrageKopf(keks, 'http://127.0.0.1:7001/', port), { cookie: 'anderes=1' })
  assert.deepEqual(cg.anfrageKopf({ Cookie: 'coop_f=x' }, 'https://example.org/', port), {})
  const setzen = { 'Set-Cookie': ['coop_f=x; Path=/', 'coop_t=y', 'ok=1'] }
  assert.deepEqual(cg.antwortKopf(setzen, 'http://werkbank.fern.localhost:7000/', port), { 'Set-Cookie': ['coop_f=x; Path=/', 'ok=1'] })
  assert.deepEqual(cg.antwortKopf(setzen, 'http://127.0.0.1:7000/', port), { 'Set-Cookie': ['coop_t=y', 'ok=1'] })
  assert.deepEqual(cg.antwortKopf(setzen, 'http://werkbank.fern.localhost:7001/', port), { 'Set-Cookie': ['ok=1'] })

  // Ein echter Lauscher auf einem anderen Port, die Filter der Hülle in der Reihenfolge, in der Electron sie anwendet
  // (onBeforeRequest, dann onBeforeSendHeaders). Ohne Electron: geprüft ist die Entscheidung, nicht Chromium selbst.
  const gesehen: string[] = []
  const lauscher = http.createServer((req, res) => { gesehen.push(String(req.headers.cookie ?? '')); res.end() })
  await new Promise<void>((r) => lauscher.listen(0, '127.0.0.1', () => r()))
  const lp = (lauscher.address() as net.AddressInfo).port
  const deckPort = lp + 1
  try {
    for (const host of [`werkbank.fern.localhost:${lp}`, `127.0.0.1:${lp}`, `localhost:${lp}`]) {
      const u = `http://${host}/`
      if (cg.abbrechen(u, deckPort)) continue
      const kopf = cg.anfrageKopf({ ...keks, host }, u, deckPort)
      await new Promise<void>((ja) => http.get({ host: '127.0.0.1', port: lp, path: '/', headers: kopf }, (r) => { r.resume(); r.on('end', ja) }).on('error', () => ja()))
    }
    assert.ok(gesehen.length >= 1)
    for (const c of gesehen) assert.ok(!/coop_[ft]=/.test(c), c)
  } finally {
    await new Promise((r) => lauscher.close(r))
  }
})

test('Hülle (R-62): von einer Seite eines anderen Rechners geht nichts auf diesen Rechner, nur an die eigene Herkunft', () => {
  const dort = 'http://werkbank.fern.localhost:7000/p/x/a/dateien/'
  for (const ziel of ['http://127.0.0.1:7000/api/zustand', 'http://127.0.0.1:3000/', 'http://127.1:3000/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://0.0.0.0:8080/',
    'http://localhost:5173/', 'http://LOCALHOST./', 'http://irgendwas.localhost:7000/', 'http://anders.fern.localhost:7000/', 'http://werkbank.fern.localhost:7001/',
    'http://[::1]:7000/', 'http://[::]/', 'http://[::ffff:127.0.0.1]/', 'ws://127.0.0.1:7000/kern', 'wss://localhost/', 'https://127.0.0.1/']) {
    assert.ok(cg.fernAufSchleife(ziel, [dort]), ziel)
    // Gleich, über welchen Weg die Herkunft bekannt ist: Ansicht, Rahmen, Referrer oder Beginn der Navigation.
    assert.ok(cg.fernAufSchleife(ziel, [undefined, '', null, dort]), ziel)
  }
  // Die eigene Herkunft, auch als WebSocket, und alles, was nicht auf diesen Rechner zeigt, bleibt erlaubt.
  for (const ziel of [dort, 'http://werkbank.fern.localhost:7000/lib/x.js', 'ws://werkbank.fern.localhost:7000/strom', 'https://example.org/', 'data:text/plain,x', 'blob:http://werkbank.fern.localhost:7000/1', 'about:blank']) {
    assert.ok(!cg.fernAufSchleife(ziel, [dort]), ziel)
  }
  // Seiten dieses Rechners sind davon nicht betroffen: lokal bleibt, wie es war.
  for (const q of ['http://127.0.0.1:7000/p/x/a/dateien/', 'https://example.org/', undefined]) assert.ok(!cg.fernAufSchleife('http://127.0.0.1:7000/p/x/', [q]))
  // Auch eine fern-Adresse auf einem fremden Port gilt als Quelle von dort.
  assert.ok(cg.fernAufSchleife('http://127.0.0.1:7000/', ['http://werkbank.fern.localhost:9999/']))
})

test('Hülle (R-62): die Partition eines anderen Rechners lässt nur seine eigene Herkunft zu, fail closed', () => {
  const p = 7000
  for (const u of ['http://werkbank.fern.localhost:7000/p/x/a/dateien/?t=1', 'ws://werkbank.fern.localhost:7000/strom', 'blob:http://werkbank.fern.localhost:7000/0f3c', 'data:image/png;base64,AA', 'about:blank', 'about:srcdoc',
    'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html']) assert.ok(cg.fernErlaubt(u, 'werkbank', p), u)
  for (const u of ['http://127.0.0.1:7000/api/zustand', 'http://localhost:7000/', 'http://anders.fern.localhost:7000/', 'http://werkbank.fern.localhost:7001/', 'https://werkbank.fern.localhost:7000/',
    'http://x@werkbank.fern.localhost:7000/', 'https://example.org/', 'http://rebind.example:7000/', 'blob:http://127.0.0.1:7000/x', 'blob:https://example.org/x', 'filesystem:http://127.0.0.1:7000/temporary/x',
    'wss://werkbank.fern.localhost:7000/', 'file:///etc/hosts', 'chrome://settings', 'kaputt']) assert.ok(!cg.fernErlaubt(u, 'werkbank', p), u)
  // Ohne Verbindung zum Kern (Port unbekannt) lädt dort nichts.
  assert.ok(!cg.fernErlaubt('http://werkbank.fern.localhost:7000/', 'werkbank', null))
  // Verweise nach außen werden ein Web-Reiter, normalisiert; auf diesen Rechner nie.
  assert.equal(cg.nachAussen('HTTPS://Example.org/a b'), 'https://example.org/a%20b')
  for (const u of ['http://127.0.0.1:3000/', 'http://localhost/', 'http://x.localhost/', 'javascript:alert(1)', 'file:///x', 'kaputt']) assert.equal(cg.nachAussen(u), null, u)
  // Quelle aus der Herkunft, nicht dem Host: auch blob: einer Seite von dort gilt als von dort.
  assert.ok(cg.fernAufSchleife('http://127.0.0.1:7000/', ['blob:http://werkbank.fern.localhost:7000/x']))
  assert.ok(!cg.fernAufSchleife('http://127.0.0.1:7000/', ['blob:http://127.0.0.1:7000/x']))
})

test('Hülle (R-62): Verweise aus Seiten eines anderen Rechners: eigene Herkunft als Reiter, außen im Systembrowser, nie auf diesen Rechner', () => {
  const p = 7000
  assert.deepEqual(cg.fernVerweis('http://werkbank.fern.localhost:7000/p/x/', 'werkbank', p), { art: 'reiter', url: 'http://werkbank.fern.localhost:7000/p/x/' })
  assert.deepEqual(cg.fernVerweis('https://Example.org/a', 'werkbank', p), { art: 'extern', url: 'https://example.org/a' })
  // Nie als Web-Reiter im Deck: dort gingen Weiterleitungen und Namen auf 127.0.0.1 an die Dienste hier.
  for (const u of ['https://example.org/', 'http://werkbank.fern.localhost:7000/']) assert.notEqual(cg.fernVerweis(u, 'werkbank', p)?.url, undefined)
  for (const u of ['http://127.0.0.1:7000/api/zustand', 'http://localhost:3000/', 'http://anders.fern.localhost:7000/', 'http://werkbank.fern.localhost:7001/', 'http://[::1]/',
    'http://0.0.0.0/', 'file:///etc/hosts', 'javascript:alert(1)', 'data:text/html,x', 'kaputt']) assert.equal(cg.fernVerweis(u, 'werkbank', p), null, u)
})
