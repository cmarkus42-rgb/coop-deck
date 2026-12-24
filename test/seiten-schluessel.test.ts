// Seiten und Sessions am Server getrennt (R-53): Mit dem Token aus `verbindung.json`, das jede Session für `coop`
// kennt, lehnt der laufende Server jeden Weg der Seiten ab, lesend wie schreibend; `coop zeigen`, `hinweis`, `frage`
// und `roadmap` gehen weiter. Mit dem Schlüssel der Seiten, den das Fenster über den Kanal bekommt, speichert der
// Dateibrowser, legt an, verschiebt und löscht wie bisher.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-seiten-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-seiten-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
type Kn = typeof import('../src/core/kanal')
type Ob = typeof import('../src/core/oberflaeche')
type Kv = typeof import('../src/ui/kern')
type Tm = typeof import('../src/core/tmux/manager')
type Sp = typeof import('../src/core/sprache')
type Mb = typeof import('../src/core/mobil')
type Dt = typeof import('../src/core/dateien')
type Ba = typeof import('../src/core/basis')
let deckMod: DeckMod, srv: Srv, kn: Kn, ob: Ob, kv: Kv, tm: Tm, sp: Sp, mb: Mb, dt: Dt, ba: Ba

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
  kn = await import('../src/core/kanal')
  ob = await import('../src/core/oberflaeche')
  kv = await import('../src/ui/kern')
  tm = await import('../src/core/tmux/manager')
  sp = await import('../src/core/sprache')
  mb = await import('../src/core/mobil')
  dt = await import('../src/core/dateien')
  ba = await import('../src/core/basis')
})

after(async () => {
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** Alle Dateien unter `wurzel` mit Inhalt: so zeigt sich jede Änderung, auch eine, die der Server nicht meldet. */
function abbild(wurzel: string): Record<string, string> {
  const aus: Record<string, string> = {}
  const gehe = (dir: string) => {
    for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, n.name)
      if (n.isDirectory()) { aus[path.relative(wurzel, f) + '/'] = ''; gehe(f) } else aus[path.relative(wurzel, f)] = fs.readFileSync(f, 'utf-8')
    }
  }
  gehe(wurzel)
  return aus
}

test('Token der Sessions: jeder Weg der Seiten abgelehnt, coop zeigen/hinweis/frage/roadmap gehen; Schlüssel der Seiten: Dateibrowser wie bisher', async () => {
  const projekt = path.join(tmp, 'projekt')
  fs.mkdirSync(path.join(projekt, 'ordner'), { recursive: true })
  fs.writeFileSync(path.join(projekt, 'a.md'), '# A\n')
  fs.writeFileSync(path.join(projekt, 'alt.txt'), 'alt\n')
  const korb: string[] = []
  dt.papierkorbSetzen(async (pfad) => { korb.push(pfad); fs.rmSync(pfad, { recursive: true }) })
  const extern: string[] = []
  dt.editorSetzen(async (pfad) => { extern.push(pfad); return 'editor' })

  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  let kern: ReturnType<Ob['kernMethoden']> | null = null
  const kanal = kn.kanalAnbinden(server, deck, () => kern!.methoden)
  kern = ob.kernMethoden({ deck, mobil: new mb.Mobil(deck), fern: new sp.Fernbedienung(), melden: kanal.melden, verbunden: kanal.verbunden })
  const fenster = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${deck.port}/kern`, schluessel: kanal.schluessel }))
  fenster.start()
  try {
    const basis = deck.basis()
    // Was eine Session hat: das Token aus verbindung.json. Was das Fenster hat: den Schlüssel der Seiten aus `zustand`.
    const verbindung = fs.readFileSync(ba.VERBINDUNG, 'utf-8')
    const session = (JSON.parse(verbindung) as { token: string }).token
    const seiten = (await fenster.ruf<{ token: string }>('zustand')).token
    assert.match(seiten, /^[a-f0-9]{48}$/)
    assert.notEqual(seiten, session)
    assert.ok(!verbindung.includes(seiten), 'der Schlüssel der Seiten steht nicht in verbindung.json')

    const cli = async (argv: string[], token: string) => {
      const r = await fetch(`${basis}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': token }, body: JSON.stringify({ argv, projektPfad: projekt }) })
      return { status: r.status, text: await r.text() }
    }
    const angelegt = await cli(['artefakt', 'neu', 'roadmap', 'Plan'], session)
    assert.equal(angelegt.status, 200, angelegt.text)
    const pid = deck.projekte.liste().find((p) => p.pfad === projekt)!.id
    const api = `${basis}/api/p/${pid}`

    // 1. Jeder schreibende Weg auf Projektdateien, aus dem Server und `dateien.ts` abgelesen. Mit dem Token der
    //    Sessions als Kopf (wie `coop`), als `?t=` und als Cookie, mit und ohne Herkunft des Decks: immer 403.
    const vorher = abbild(projekt)
    const schreibend: { weg: string; methode: string; body?: BodyInit }[] = [
      { weg: `${api}/dateien/inhalt?pfad=a.md`, methode: 'PUT', body: JSON.stringify({ text: '# Session\n', trotzdem: true }) },
      { weg: `${api}/dateien/neu?pfad=`, methode: 'POST', body: JSON.stringify({ name: 'neu.txt', art: 'datei' }) },
      { weg: `${api}/dateien/neu?pfad=`, methode: 'POST', body: JSON.stringify({ name: 'neuer-ordner', art: 'ordner' }) },
      { weg: `${api}/dateien/verschieben?pfad=a.md`, methode: 'POST', body: JSON.stringify({ nach: 'ordner' }) },
      { weg: `${api}/dateien/verschieben?pfad=a.md`, methode: 'POST', body: JSON.stringify({ nach: '', name: 'b.md' }) },
      { weg: `${api}/dateien/loeschen?pfad=alt.txt`, methode: 'POST' },
      { weg: `${api}/dateien/ablage?pfad=ordner&name=abgelegt.bin`, methode: 'PUT', body: new Blob([new Uint8Array([1, 2, 3])]) },
      { weg: `${api}/dateien/extern?pfad=a.md`, methode: 'POST' },
      { weg: `${api}/a/plan/daten`, methode: 'PUT', body: JSON.stringify({ titel: 'Session', punkte: [] }) },
      { weg: `${api}/aktion`, methode: 'POST', body: JSON.stringify({ art: 'antworten', artefakt: 'plan' }) },
    ]
    const arten: Record<string, (w: string) => { url: string; headers: Record<string, string> }> = {
      kopf: (w) => ({ url: w, headers: { 'x-coop-token': session } }),
      kopfMitHerkunft: (w) => ({ url: w, headers: { 'x-coop-token': session, origin: basis } }),
      adresse: (w) => ({ url: w + (w.includes('?') ? '&' : '?') + `t=${session}`, headers: {} }),
      cookie: (w) => ({ url: w, headers: { cookie: `coop_t=${session}` } }),
    }
    for (const s of schreibend) {
      for (const [art, bau] of Object.entries(arten)) {
        const { url, headers } = bau(s.weg)
        const r = await fetch(url, { method: s.methode, headers, body: s.body })
        assert.equal(r.status, 403, `${s.methode} ${s.weg} (${art})`)
        assert.equal(r.headers.get('set-cookie'), null)
      }
    }
    assert.deepEqual(abbild(projekt), vorher, 'mit dem Token der Sessions hat sich keine Projektdatei geändert')
    assert.deepEqual([korb, extern], [[], []])

    // Auch lesend nichts: die Session braucht keinen dieser Wege, `coop` spricht nur `/api/cli`.
    const lesend = [`${api}/dateien/liste?pfad=`, `${api}/dateien/inhalt?pfad=a.md`, `${api}/dateien/roh?pfad=a.md`, `${api}/dateien/suche?q=A`,
      `${api}/dateien/stand?pfad=a.md`, `${api}/md/a.md`, `${api}/a/plan`, `${api}/rueckmeldungen`, `${api}/ereignisse`, `${basis}/p/${pid}/a/plan/`,
      `${basis}/p/${pid}/md/a.md`, `${basis}/p/${pid}/f/a.md`, `${basis}/typ/roadmap/index.html`, `${basis}/hilfe/`, `${basis}/api/hilfe`, `${basis}/api/rechner`]
    for (const w of lesend) {
      const r = await fetch(w, { headers: { 'x-coop-token': session } })
      assert.equal(r.status, 403, `GET ${w}`)
      await r.body?.cancel()
    }
    // Die Lesekennung für fremden Inhalt kommt aus dem Schlüssel der Seiten: aus dem Token der Sessions folgt sie nicht.
    const crypto = await import('crypto')
    const geraten = crypto.createHmac('sha256', session).update(`lesen:${pid}`).digest('hex').slice(0, 32)
    assert.notEqual(geraten, srv.leseKennung(deck, pid))
    assert.equal((await fetch(`${basis}/u/${geraten}/p/${pid}/f/a.md`)).status, 403)

    // Was eine Session braucht, geht weiter.
    const zeigen: unknown[] = []
    deck.on('zeigen', (z: unknown) => zeigen.push(z))
    for (const argv of [['zeigen', 'plan'], ['hinweis', 'Bitte ansehen'], ['frage', 'Weiter?', '--option', 'A::Ja', '--option', 'B::Nein'], ['roadmap', 'liste'], ['roadmap', 'neu', 'Neuer Punkt']]) {
      const r = await cli(argv, session)
      assert.equal(r.status, 200, argv.join(' '))
      assert.equal((JSON.parse(r.text) as { code: number }).code, 0, `${argv.join(' ')}: ${r.text}`)
    }
    assert.equal(zeigen.length, 1)
    // `/api/cli` dagegen nur mit dem Token der Sessions: der Schlüssel der Seiten öffnet ihn nicht, auch nicht als Cookie.
    assert.equal((await cli(['hinweis', 'x'], seiten)).status, 403)
    assert.equal((await fetch(`${basis}/api/cli`, { method: 'POST', headers: { cookie: `coop_t=${seiten}` }, body: JSON.stringify({ argv: ['hinweis', 'x'], projektPfad: projekt }) })).status, 403)

    // 2. Der Dateibrowser im Fenster: erst die Seite mit `?t=` (setzt das Cookie), dann alles über das Cookie, mit der
    //    Herkunft des Decks, wie ein Browser es schickt.
    const seite = await fetch(`${basis}/p/${pid}/a/dateien/?t=${seiten}`)
    assert.equal(seite.status, 200)
    const keks = /coop_t=([a-f0-9]+)/.exec(seite.headers.get('set-cookie') ?? '')?.[1]
    assert.equal(keks, seiten)
    const kopf = { cookie: `coop_t=${keks}`, origin: basis }
    const hole = async (weg: string, methode = 'GET', body?: BodyInit) => {
      const r = await fetch(`${api}/dateien/${weg}`, { method: methode, headers: kopf, body })
      return { status: r.status, wert: await r.json() as Record<string, unknown> }
    }
    const inhalt = await hole('inhalt?pfad=a.md')
    assert.equal(inhalt.status, 200)
    const gespeichert = await hole('inhalt?pfad=a.md', 'PUT', JSON.stringify({ text: '# A, geändert\n', summe: inhalt.wert.summe, zeit: inhalt.wert.zeit }))
    assert.equal(gespeichert.status, 200, JSON.stringify(gespeichert.wert))
    assert.equal(fs.readFileSync(path.join(projekt, 'a.md'), 'utf-8'), '# A, geändert\n')
    assert.equal((await hole('neu?pfad=ordner', 'POST', JSON.stringify({ name: 'neu.txt', art: 'datei' }))).status, 200)
    assert.ok(fs.existsSync(path.join(projekt, 'ordner', 'neu.txt')))
    assert.equal((await hole('neu?pfad=', 'POST', JSON.stringify({ name: 'unter', art: 'ordner' }))).status, 200)
    assert.ok(fs.statSync(path.join(projekt, 'unter')).isDirectory())
    assert.equal((await hole('verschieben?pfad=a.md', 'POST', JSON.stringify({ nach: 'unter' }))).status, 200)
    assert.ok(fs.existsSync(path.join(projekt, 'unter', 'a.md')) && !fs.existsSync(path.join(projekt, 'a.md')))
    assert.equal((await hole('ablage?pfad=unter&name=abgelegt.txt', 'PUT', new Blob(['abgelegt\n']))).status, 200)
    assert.equal(fs.readFileSync(path.join(projekt, 'unter', 'abgelegt.txt'), 'utf-8'), 'abgelegt\n')
    assert.equal((await hole('loeschen?pfad=alt.txt', 'POST')).status, 200)
    assert.ok(!fs.existsSync(path.join(projekt, 'alt.txt')))
    assert.deepEqual(korb.map((k) => path.basename(k)), ['alt.txt'])
    // Die Typseite speichert ihre Daten weiter.
    const plan = await (await fetch(`${api}/a/plan`, { headers: kopf })).json() as { daten: string }
    const daten = JSON.parse(plan.daten) as { titel: string }
    daten.titel = 'Plan, geändert'
    assert.equal((await fetch(`${api}/a/plan/daten`, { method: 'PUT', headers: kopf, body: JSON.stringify(daten) })).status, 200)
    assert.equal((JSON.parse(fs.readFileSync(path.join(projekt, '.coop', 'artefakte', 'plan', 'daten.json'), 'utf-8')) as { titel: string }).titel, 'Plan, geändert')
  } finally {
    dt.papierkorbSetzen(null)
    dt.editorSetzen(null)
    fenster.stop()
    kanal.trennen()
    kern?.zuhoeren.stop()
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Schlüssel an Adressen: nur genau die Herkunft des Decks, ohne Name und Kennwort, nie unter /u/', async () => {
  const { mitSchluessel, ohneSchluessel } = await import('../src/core/seitenadresse')
  const basis = 'http://127.0.0.1:1234'
  const k = 'abc123'
  assert.equal(mitSchluessel(`${basis}/p/x/a/plan/`, basis, k), `${basis}/p/x/a/plan/?t=${k}`)
  assert.equal(mitSchluessel(`${basis}/p/x/a/plan/?a=1#R-3`, basis, k), `${basis}/p/x/a/plan/?a=1&t=${k}#R-3`)
  for (const fremd of ['http://127.0.0.1:1234@fremd.example/', 'http://127.0.0.1:12345/p/x/a/plan/', 'http://127.0.0.1:1234.fremd.example/',
    'http://a:b@127.0.0.1:1234/p/x/', 'http://localhost:1234/p/x/', 'https://127.0.0.1:1234/p/x/', `${basis}/u/kennung/p/x/f/a.html`,
    `${basis}//u/kennung/p/x/f/a.html`, `${basis}/%75/kennung/p/x/f/a.html`, 'javascript:alert(1)', 'kein url', `${basis}/p/%E0%A4%A/`]) {
    assert.equal(mitSchluessel(fremd, basis, k), fremd, fremd)
  }
  assert.equal(mitSchluessel(`${basis}/p/x/`, basis, ''), `${basis}/p/x/`)
  assert.equal(ohneSchluessel(`ERR loading '${basis}/?t=${k}'`, k), `ERR loading '${basis}/?t=…'`)
})

test('coop bild: eine Adresse aus der Session lädt ohne Schlüssel, eigene Artefakte mit; Fehler gehen ohne Schlüssel zurück', async () => {
  const projekt = path.join(tmp, 'bild')
  fs.mkdirSync(projekt)
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  const auftraege: string[] = []
  let fehler = false
  deck.bildgeber = async (a) => {
    auftraege.push(a.url)
    if (fehler) throw new Error(`ERR_ABORTED (-3) loading '${a.url}'`)
    return Buffer.from('png')
  }
  try {
    const k = { projektPfad: projekt }
    await deck.befehl(['artefakt', 'neu', 'roadmap', 'Plan'], k)
    const basis = deck.basis()
    const port = String(deck.port)
    // Aufs Deck selbst zeigt eine Adresse der Session gar nicht erst (R-96, `test/bild-adresse.test.ts`).
    const aufsDeck = await deck.befehl(['bild', `${basis}/p/x/a/plan/`], k)
    assert.notEqual(aufsDeck.code, 0)
    assert.equal(auftraege.length, 0)
    // Fremde Rechner lädt die Bildausgabe nicht: der Befehl sagt es, bevor die Hülle etwas lädt.
    for (const adr of [`http://127.0.0.1:${port}@fremd.example/`, 'https://example.com/']) {
      const r = await deck.befehl(['bild', adr], k)
      assert.notEqual(r.code, 0)
      assert.match(r.aus, /nicht auf diesem Rechner/)
      assert.ok(!r.aus.includes(deck.seitenToken))
    }
    for (const adr of [`http://127.0.0.1:${port}5/`]) {
      const r = await deck.befehl(['bild', adr], k)
      assert.equal(r.code, 0, r.aus)
      assert.ok(!auftraege.at(-1)!.includes(deck.seitenToken), adr)
      assert.ok(!r.aus.includes(deck.seitenToken))
    }
    assert.equal((await deck.befehl(['bild', 'plan'], k)).code, 0)
    assert.ok(auftraege.at(-1)!.endsWith(`/a/plan/?t=${deck.seitenToken}`))
    fehler = true
    const r = await deck.befehl(['bild', 'plan'], k)
    assert.notEqual(r.code, 0)
    assert.match(r.aus, /ERR_ABORTED/)
    assert.ok(!r.aus.includes(deck.seitenToken), r.aus)
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})

test('Claude-Code-Sessions: Leseverbot für die Zugänge von Oberfläche und anderen Rechnern, nicht für verbindung.json', async () => {
  const me = await import('../src/core/melder')
  const kl = await import('../src/core/kernlauf')
  const s = me.claudeSettings('/bin/coop') as { permissions: { deny: string[] }; hooks: object }
  assert.ok(s.hooks)
  // Absolut heißt in der Regel `//…`; mit einem Schrägstrich gälte der Pfad relativ zur Settings-Datei.
  for (const f of [kl.ZUGANG, kl.FERN_ZUGANG]) assert.ok(s.permissions.deny.includes(`Read(/${path.resolve(f)})`), f)
  assert.ok(s.permissions.deny.every((r) => /^Read\(\/\/.+(oberflaeche|fern)-zugang\.json(\.\*\.tmp)?\)$/.test(r)), s.permissions.deny.join(', '))
  assert.ok(!s.permissions.deny.some((r) => r.includes('verbindung.json')))
})
