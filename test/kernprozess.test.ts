// Kern als eigener Prozess (R-59): ohne Electron, Besitzsperre, Schlüsseldatei, Fensterfähigkeiten ohne Fenster,
// Dienste über das Fenster hinweg, Neustart nach SIGKILL, Einrichtung als Dienst.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import http from 'http'
import net from 'net'
import os from 'os'
import path from 'path'
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-kernprozess-'))
const HOME = path.join(tmp, 'home')
const SOCKET = `coopdeck-kernprozess-${process.pid}`
process.env.COOP_DECK_HOME = HOME
process.env.COOP_DECK_SOCKET = SOCKET
const WURZEL = path.resolve(__dirname, '..')
const EINSTIEG = path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts')

type Kl = typeof import('../src/core/kernlauf')
type Sp = typeof import('../src/core/sperre')
type Kd = typeof import('../src/core/kerndienst')
type Kv = typeof import('../src/ui/kern')
type Tm = typeof import('../src/core/tmux/manager')
let kl: Kl, sp: Sp, kd: Kd, kv: Kv, tm: Tm

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean | Promise<boolean>, ms = 15000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (await was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}

const kinder = new Set<ChildProcess>()
/** Startet den Kern aus dem Quelltext als Node-Prozess: ohne Electron, mit eigenem Zustandsordner. */
function kern(args: string[] = []): { kind: ChildProcess; fehler: () => string; ende: Promise<number> } {
  const kind = spawn(process.execPath, ['--import', 'tsx', EINSTIEG, ...args], {
    cwd: WURZEL, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, COOP_DECK_HOME: HOME, COOP_DECK_SOCKET: SOCKET, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', ELECTRON_RUN_AS_NODE: '1' },
  })
  kinder.add(kind)
  let err = ''
  kind.stderr!.on('data', (d) => { err += d })
  const ende = new Promise<number>((r) => kind.on('exit', (c, sig) => { kinder.delete(kind); r(c ?? (sig ? 128 : -1)) }))
  return { kind, fehler: () => err, ende }
}

async function bereit(pid: number): Promise<import('../src/core/kernlauf').KernZugang> {
  await bis(() => kl.kernLage().zugang?.pid === pid, 30000, `Kern ${pid} bereit`)
  return kl.kernLage().zugang!
}

async function cli(argv: string[], projektPfad?: string): Promise<{ code: number; aus: string }> {
  const v = JSON.parse(fs.readFileSync(path.join(HOME, 'verbindung.json'), 'utf-8')) as { port: number; token: string }
  const res = await fetch(`http://127.0.0.1:${v.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': v.token }, body: JSON.stringify({ argv, projektPfad }) })
  return (await res.json()) as { code: number; aus: string }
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

const verbindung = (z: { port: number; schluessel: string }) => new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${z.port}/kern`, schluessel: z.schluessel }), { maxPauseMs: 100 })

before(async () => {
  kl = await import('../src/core/kernlauf')
  sp = await import('../src/core/sperre')
  kd = await import('../src/core/kerndienst')
  kv = await import('../src/ui/kern')
  tm = await import('../src/core/tmux/manager')
})

after(async () => {
  for (const k of kinder) k.kill('SIGKILL')
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Kein Modul des Kerns und des Befehls coop importiert electron (Kern läuft auch unter Linux ohne Fenster)', async () => {
  const { build } = await import('esbuild')
  for (const einstieg of [EINSTIEG, path.join(WURZEL, 'src', 'cli', 'coop.ts')]) {
    const r = await build({ entryPoints: [einstieg], bundle: true, platform: 'node', format: 'cjs', write: false, metafile: true, logLevel: 'silent', external: ['electron'], alias: { '@lokal/shell': path.join(WURZEL, 'src', 'shell', 'lokal-leer.ts') } })
    const mitElectron = Object.entries(r.metafile.inputs).filter(([, i]) => i.imports.some((x) => x.path === 'electron')).map(([f]) => f)
    assert.deepEqual(mitElectron, [], path.basename(einstieg))
    assert.ok(!Object.keys(r.metafile.inputs).some((f) => f.includes('src/shell/')), 'nichts aus der Hülle')
  }
})

test('Besitzsperre: verwaiste Sperre (Prozess tot, oder PID gehört keinem Kern) wird übernommen, eine lebende nicht', () => {
  const datei = path.join(tmp, 'sperre-probe')
  // Ein Prozess, der gleich endet: seine PID ist danach tot.
  const totPid = spawnSync(process.execPath, ['-e', '0']).pid!
  fs.writeFileSync(datei, JSON.stringify({ pid: totPid, seit: 'x' }))
  assert.equal(sp.sperreNehmen(datei, 'kennung-probe').ok, true)
  assert.equal(sp.sperreLesen(datei)?.pid, process.pid)
  sp.sperreFreigeben(datei)
  assert.ok(!fs.existsSync(datei))
  // Die PID lebt, ist aber kein Kern (hier: dieser Testprozess, mit anderer Kennung): verwaist.
  const fremd = spawn(process.execPath, ['-e', 'setTimeout(()=>{},5000)'])
  try {
    fs.writeFileSync(datei, JSON.stringify({ pid: fremd.pid, seit: 'x' }))
    assert.equal(sp.sperreNehmen(datei, 'kennung-probe').ok, true)
    // Lebt sie und trägt die Kennung, hält sie: ein zweiter Nehmer bekommt sie nicht.
    fs.writeFileSync(datei, JSON.stringify({ pid: fremd.pid, seit: 'x' }))
    const r = sp.sperreNehmen(datei, 'setTimeout')
    assert.equal(r.ok, false)
    assert.equal(!r.ok && r.halter.pid, fremd.pid)
    // Unlesbarer Rest einer Sperre: verwaist.
    fs.writeFileSync(datei, '{halb')
    assert.equal(sp.sperreNehmen(datei, 'kennung-probe').ok, true)
  } finally { fremd.kill() }
  // Keine liegengebliebenen Nachbardateien.
  assert.deepEqual(fs.readdirSync(tmp).filter((n) => n.startsWith('sperre-probe.')), [])
})

test('Kern als Node-Prozess: HTTP und /kern antworten; Schlüsseldatei 0600, getrennt von verbindung.json; ein zweiter Kern endet mit Meldung und Exit 3', { skip: ohneTmux }, async () => {
  const a = kern()
  const z = await bereit(a.kind.pid!)
  try {
    // Schlüsseldatei: nur der eigene Benutzer, der Schlüssel steht nicht in verbindung.json.
    assert.equal(fs.statSync(kl.ZUGANG).mode & 0o777, 0o600)
    const v = fs.readFileSync(path.join(HOME, 'verbindung.json'), 'utf-8')
    assert.ok(!v.includes(z.schluessel))
    assert.equal(z.fassung, 'quelltext')
    // HTTP mit dem Token der Sessions.
    const h = await cli(['hilfe'])
    assert.equal(h.code, 0)
    assert.match(h.aus, /coop kern start \| stop \| status/)
    // V10 gilt auch für den eigenen Prozess: Token, fremde Herkunft und Typseiten kommen nicht in den Kanal.
    const token = (JSON.parse(v) as { token: string }).token
    const proto = (x: string) => ({ 'sec-websocket-protocol': `coop-deck, s.${x}` })
    assert.equal(await handschlag(z.port, proto(z.schluessel)), 101)
    assert.equal(await handschlag(z.port, proto(token)), 403)
    for (const origin of ['null', `http://127.0.0.1:${z.port}`, 'https://example.com']) assert.equal(await handschlag(z.port, { ...proto(z.schluessel), origin }), 403, origin)
    const k = verbindung(z)
    k.start()
    try {
      const zu = await k.ruf<{ projekte: unknown[] }>('zustand')
      assert.ok(Array.isArray(zu.projekte))
    } finally { k.stop() }

    // Zweiter Kern im selben Zustandsordner: klare Meldung, eigener Exit-Code, die Sperre bleibt beim ersten.
    const b = kern()
    assert.equal(await b.ende, sp.KERN_BESETZT)
    assert.match(b.fehler(), new RegExp(`läuft schon ein Kern \\(PID ${a.kind.pid}\\)`))
    assert.equal(kl.kernLage().pid, a.kind.pid)
    assert.equal((await cli(['hilfe'])).code, 0)
  } finally {
    a.kind.kill('SIGTERM')
    assert.equal(await a.ende, 0)
  }
  // Sauber beendet: Sperre, Zugang und Verbindung sind weg.
  assert.ok(!fs.existsSync(sp.SPERRE))
  assert.ok(!fs.existsSync(kl.ZUGANG))
  assert.ok(!fs.existsSync(path.join(HOME, 'verbindung.json')))
})

test('Ohne Fenster: coop bild antwortet sofort mit Meldung, melden sagt, dass nichts ankam, frage und hinweis kommen an; mit angemeldeter Hülle rendert und meldet das Fenster', { skip: ohneTmux }, async () => {
  const projekt = path.join(tmp, 'p-ohne-fenster')
  fs.mkdirSync(projekt)
  const a = kern()
  const z = await bereit(a.kind.pid!)
  const oberflaeche = verbindung(z)
  oberflaeche.start()
  try {
    await oberflaeche.ruf('projektHinzufuegen', projekt)
    const anfang = Date.now()
    const b = await cli(['bild', '--fenster'], projekt)
    assert.equal(b.code, 1)
    assert.match(b.aus, /keins offen/)
    assert.ok(Date.now() - anfang < 3000, 'hängt nicht')
    const m = await cli(['melden', 'Druck fertig'], projekt)
    assert.equal(m.code, 1)
    assert.match(m.aus, /nirgends angekommen/)
    assert.equal((await cli(['hinweis', 'Ohne Fenster gesagt'], projekt)).code, 0)
    assert.equal((await cli(['frage', 'Weiter so?', '--option', 'A::Ja::'], projekt)).code, 0)
    const eingang = await oberflaeche.ruf<{ titel: string; text?: string }[]>('eingang')
    assert.ok(eingang.some((p) => p.titel === 'Weiter so?'), JSON.stringify(eingang))
    assert.ok(eingang.some((p) => `${p.titel} ${p.text ?? ''}`.includes('Ohne Fenster gesagt')), JSON.stringify(eingang))

    // Eine Hülle meldet sich an: sie erfährt die Fassung und beantwortet Fragen nach Fensterfähigkeiten.
    const huelle = verbindung(z)
    const gefragt: string[] = []
    huelle.beantworten((ruf, args) => {
      gefragt.push(ruf)
      if (ruf === 'fensterbild') return new Uint8Array([0x89, 0x50, 0x4e, 0x47])
      if (ruf === 'mitteilung') return true
      throw new Error(`unbekannt: ${ruf} ${JSON.stringify(args)}`)
    })
    huelle.start()
    try {
      const an = await huelle.ruf<{ fassung: string; pid: number }>('huelle', { fassung: 'probe' })
      assert.deepEqual([an.fassung, an.pid], ['quelltext', a.kind.pid])
      const b2 = await cli(['bild', '--fenster'], projekt)
      assert.equal(b2.code, 0, b2.aus)
      assert.deepEqual([...fs.readFileSync(b2.aus.trim())], [0x89, 0x50, 0x4e, 0x47])
      assert.equal((await cli(['melden', 'Druck fertig'], projekt)).code, 0)
      assert.ok(gefragt.includes('mitteilung'))
      // Die Hülle bekommt keine Ereignisse der Oberfläche, die Oberfläche weiter.
      const bei: string[] = []
      huelle.bei((n) => bei.push(n))
      await cli(['hinweis', 'Noch einer'], projekt)
      await warte(300)
      assert.ok(!bei.includes('eingang'))
    } finally { huelle.stop() }
    // Hülle weg: wieder sofort die Meldung.
    await warte(200)
    assert.match((await cli(['bild', '--fenster'], projekt)).aus, /keins offen/)
  } finally {
    oberflaeche.stop()
    a.kind.kill('SIGTERM')
    await a.ende
  }
})

test('Dienst des Kerns läuft weiter, wenn die Oberfläche geht und eine neue kommt; nach SIGKILL des Kerns findet oder startet das Fenster einen neuen, die Session ist bedienbar', { skip: ohneTmux }, async (t) => {
  const projekt = path.join(tmp, 'p-dienst')
  fs.mkdirSync(projekt)
  const frei = await new Promise<number>((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)) }) })
  const url = `http://127.0.0.1:${frei}/`
  const erreichbar = async () => { try { return (await fetch(url, { signal: AbortSignal.timeout(1000) })).ok } catch { return false } }
  // Der Dienst des ersten Kerns läuft nach dessen SIGKILL als Kind weiter (SIGKILL beendet keine Kinder); am Ende aufräumen.
  const aufraeumen = () => { try { execFileSync('pkill', ['-f', `listen\\(${frei}`]) } catch { /* schon weg */ } }
  t.after(aufraeumen)
  const a = kern()
  const z = await bereit(a.kind.pid!)
  let erste = verbindung(z)
  erste.start()
  let sid = ''
  try {
    const p = await erste.ruf<{ id: string }>('projektHinzufuegen', projekt)
    const start = `"${process.execPath}" -e "require('http').createServer((q,r)=>r.end('ok')).listen(${frei},'127.0.0.1')"`
    await erste.ruf('dienstSpeichern', p.id, { name: 'probe', start, url })
    const [d] = await erste.ruf<{ kennung: string }[]>('dienste', p.id)
    await erste.ruf('dienstStarten', p.id, 'probe', true, d.kennung)
    await bis(erreichbar, 15000, 'Dienst erreichbar')
    const s = await erste.ruf<{ id: string }>('sitzungStarten', { projektId: p.id, art: 'terminal' })
    sid = s.id

    // Das Fenster geht (App beendet, getauscht): der Dienst läuft weiter.
    erste.stop()
    await warte(800)
    assert.ok(await erreichbar(), 'Dienst nach Ende der Oberfläche')
    erste = verbindung(z)
    erste.start()
    assert.ok((await erste.ruf<{ vonUns: boolean; laeuft: boolean }[]>('dienste', p.id))[0].laeuft)
    assert.ok(await erreichbar(), 'Dienst nach neuer Oberfläche')

    // Die Session gibt aus, was sie bekommt, und ihre Umgebung kennt den Schlüssel der Oberfläche nicht.
    const aus: string[] = []
    erste.bei((n, ...x) => { if (n === 'ausgabe' && x[0] === sid) aus.push(String(x[1])) })
    await erste.ruf('verbinden', sid, 100, 30)
    // Jede Antwort mit eigenem Kennwort: manche Shells (Ubuntu mit systemd 257) setzen Steuerfolgen (OSC 3008) vor jede Zeile.
    erste.senden('eingabe', sid, `echo "TREFFER=$(env | grep -c ${z.schluessel.slice(0, 16)})." ; echo "ELECTRON=$ELECTRON_RUN_AS_NODE." ; echo "vor""her"\r`)
    await bis(() => aus.join('').includes('vorher'), 10000, 'Ausgabe der Session')
    assert.match(aus.join(''), /TREFFER=0\./)
    assert.match(aus.join(''), /ELECTRON=\./)
  } finally { erste.stop() }

  // Absturz des Kerns: SIGKILL. Sperre und Zugang bleiben liegen, gelten aber nicht mehr.
  a.kind.kill('SIGKILL')
  await a.ende
  assert.ok(fs.existsSync(sp.SPERRE))
  assert.equal(kl.kernLage().laeuft, false)
  // So, wie das Fenster ihn sucht: kernSicherstellen startet einen neuen, abgetrennt.
  const neu = await kl.kernSicherstellen({ programm: { programm: process.execPath, argumente: ['--import', 'tsx', EINSTIEG], env: { COOP_DECK_OHNE_MITTEILUNG: '1' }, cwd: WURZEL } })
  assert.notEqual(neu.pid, a.kind.pid)
  assert.notEqual(neu.schluessel, z.schluessel)
  // Ein zweiter Aufruf findet denselben, statt einen weiteren zu starten.
  assert.equal((await kl.kernSicherstellen()).pid, neu.pid)
  const k = verbindung(neu)
  k.start()
  try {
    const aus: string[] = []
    k.bei((n, ...x) => { if (n === 'ausgabe' && x[0] === sid) aus.push(String(x[1])) })
    const snap = await k.ruf<{ wiederherstellen: string }>('verbinden', sid, 100, 30)
    assert.match(snap.wiederherstellen, /vorher/)
    k.senden('eingabe', sid, 'echo "nach""dem-absturz"\r')
    await bis(() => aus.join('').includes('nachdem-absturz'), 10000, 'Session nach dem Absturz')
  } finally {
    k.stop()
    assert.equal(await kl.kernBeenden(), true)
  }
})

test('Ein Deck älterer Bauart (Kern im Fenster, ohne Sperre) im selben Zustandsordner: der neue Kern beginnt nicht', { skip: ohneTmux }, async () => {
  const alt = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"code":0,"aus":""}') })
  await new Promise<void>((r) => alt.listen(0, '127.0.0.1', r))
  const datei = path.join(HOME, 'verbindung.json')
  fs.mkdirSync(HOME, { recursive: true })
  fs.writeFileSync(datei, JSON.stringify({ port: (alt.address() as net.AddressInfo).port, token: 'x', pid: process.pid }))
  try {
    const b = kern()
    assert.equal(await b.ende, sp.KERN_BESETZT)
    assert.match(b.fehler(), new RegExp(`PID ${process.pid}`))
    assert.ok(!fs.existsSync(sp.SPERRE), 'Sperre wieder frei')
  } finally {
    alt.close()
    fs.rmSync(datei, { force: true })
  }
})

test('Als Dienst gestartet (--warten): bei besetzter Sperre wartet der Kern, statt zu enden, und übernimmt danach', { skip: ohneTmux }, async () => {
  const a = kern()
  await bereit(a.kind.pid!)
  const b = kern(['--warten'])
  try {
    await warte(1500)
    assert.equal(b.kind.exitCode, null, 'wartet')
    assert.match(b.fehler(), /wartet als Dienst/)
    a.kind.kill('SIGTERM')
    await a.ende
    await bereit(b.kind.pid!)
  } finally {
    b.kind.kill('SIGTERM')
    await b.ende
  }
})

test('Einrichtung als Dienst: LaunchAgent und systemd-Unit mit Neustart nur nach Absturz, ohne Schleife bei zweitem Kern, mit PATH der CLIs', async () => {
  const heim = path.join(tmp, 'heim')
  const angaben = (system: NodeJS.Platform): import('../src/core/kerndienst').DienstAngaben => ({
    system, heim, uid: 501, home: path.join(heim, 'zustand & co'),
    programm: { programm: '/Programme/Coop Deck.app/Contents/MacOS/Coop Deck', argumente: ['/Programme/Coop Deck.app/Contents/Resources/app/dist/kern/coop-deck-kern.js'], env: { ELECTRON_RUN_AS_NODE: '1' } },
    pfad: `/eigen/bin:${path.join(heim, 'Library', 'Application Support', 'coop-deck', 'bin')}:/usr/bin`, env: { SHELL: '/bin/zsh', LANG: 'de_DE.UTF-8' },
  })
  const mac = kd.dienstPlan(angaben('darwin'))
  assert.equal(mac.art, 'launchd')
  assert.match(mac.name, /^dev\.coopdeck\.kern-[0-9a-f]{8}$/)
  assert.equal(mac.datei, path.join(heim, 'Library', 'LaunchAgents', `${mac.name}.plist`))
  assert.match(mac.inhalt, /<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key><false\/>/)
  assert.match(mac.inhalt, /<string>--warten<\/string>/)
  assert.match(mac.inhalt, /<key>ELECTRON_RUN_AS_NODE<\/key><string>1<\/string>/)
  assert.match(mac.inhalt, /<key>COOP_DECK_HOME<\/key><string>[^<]*zustand &amp; co<\/string>/)
  assert.match(mac.inhalt, /<key>PATH<\/key><string>\/opt\/homebrew\/bin:[^<]*\/eigen\/bin[^<]*<\/string>/)
  assert.match(mac.inhalt, /<key>AbandonProcessGroup<\/key><true\/>/)
  assert.ok(!mac.inhalt.includes('coop-deck/bin'), 'kein bin eines Decks im PATH')
  assert.deepEqual(mac.einrichten, [['launchctl', 'bootout', `gui/501/${mac.name}`], ['launchctl', 'bootstrap', 'gui/501', mac.datei]])
  // Gültiges plist, soweit das System es prüfen kann.
  if (process.platform === 'darwin') {
    const f = path.join(tmp, 'probe.plist')
    fs.writeFileSync(f, mac.inhalt)
    assert.match(execFileSync('plutil', ['-lint', f]).toString(), /OK/)
  }

  const lin = kd.dienstPlan({ ...angaben('linux'), konfig: path.join(heim, 'konf') })
  assert.equal(lin.art, 'systemd')
  assert.equal(path.dirname(lin.datei), path.join(heim, 'konf', 'systemd', 'user'))
  assert.match(lin.inhalt, /^Restart=on-failure$/m)
  assert.match(lin.inhalt, new RegExp(`^RestartPreventExitStatus=${sp.KERN_BESETZT}$`, 'm'))
  assert.match(lin.inhalt, /^KillMode=process$/m)
  assert.match(lin.inhalt, /^ExecStart="\/Programme\/Coop Deck\.app\/Contents\/MacOS\/Coop Deck" ".*coop-deck-kern\.js" "--warten"$/m)
  assert.match(lin.inhalt, /^Environment="PATH=\/usr\/local\/bin:.*\/eigen\/bin/m)
  assert.match(lin.inhalt, /^WantedBy=default\.target$/m)

  // Einrichten und Entfernen mit nachgestellten Befehlen: nichts wird auf diesem Rechner eingerichtet.
  const gerufen: string[] = []
  const run = async (b: string[]) => { gerufen.push(b.join(' ')); return { ok: b[1] !== 'bootout', aus: '' } }
  const r = await kd.dienstEinrichten(angaben('darwin'), run)
  assert.equal(r.fehler, undefined, 'bootout ohne laufenden Dienst darf scheitern')
  assert.equal(fs.readFileSync(mac.datei, 'utf-8'), mac.inhalt)
  assert.equal(kd.dienstEingerichtet(angaben('darwin'))?.name, mac.name)
  const weg = await kd.dienstEntfernen(angaben('darwin'), run)
  assert.equal(weg.war, true)
  assert.ok(!fs.existsSync(mac.datei))
  assert.deepEqual(gerufen, [`launchctl bootout gui/501/${mac.name}`, `launchctl bootstrap gui/501 ${mac.datei}`, `launchctl bootout gui/501/${mac.name}`])
  assert.equal(kd.einwand({ ...angaben('darwin'), programm: { programm: '/private/var/folders/x/AppTranslocation/y/Coop Deck', argumente: [] } }), 'verschoben')
})
