// Andere Rechner über SSH (R-61): Eingabeprüfung, Verbindung testen, Kern dort starten oder vorfinden, Tunnel mit
// Beweis, Wiederverbinden nach Abriss und stillem Tunnel, Kennungsprüfung vor dem Schlüssel. Ohne Netz und ohne echtes
// SSH: `COOP_DECK_SSH` zeigt auf eine Attrappe, die Gegenseite ist ein Ordner auf diesem Rechner mit einem echten Kern.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import http from 'http'
import net from 'net'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-fern-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'hier')
process.env.COOP_DECK_SOCKET = `coopdeck-fern-hier-${process.pid}`
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const LOG = path.join(tmp, 'ssh.log')
const KONFIG = path.join(tmp, 'ziele.json')
process.env.COOP_DECK_SSH = ATTRAPPE
process.env.ATTRAPPE = KONFIG
process.env.ATTRAPPE_LOG = LOG

const DORT = path.join(tmp, 'dort')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const ALT = path.join(tmp, 'alt')
const URALT = path.join(tmp, 'uralt')
const DECK = path.join(tmp, 'deck-dort')
const FAKEBIN = path.join(tmp, 'bin-dort')
const SOCKET_DORT = `coopdeck-fern-dort-${process.pid}`

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Fn = typeof import('../src/core/fern')
type Ei = typeof import('../src/core/fern/eingabe')
type Gs = typeof import('../src/core/fern/gegenseite')
type Vb = typeof import('../src/core/fern/verbindung')
let fn: Fn, ei: Ei, gs: Gs, vb: Vb
let ferne: InstanceType<Fn['Fernrechner']>

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 20000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const lage = (name: string) => ferne.lage().find((l) => l.name === name)!
const logZeilen = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf-8').trim().split('\n').filter(Boolean).map((z) => JSON.parse(z) as { pid: number; argv: string[] }) : [])
const tunnelAufrufe = () => logZeilen().filter((z) => z.argv.includes('-L'))
const zugangDort = () => JSON.parse(fs.readFileSync(path.join(DORT_ZUSTAND, 'oberflaeche-zugang.json'), 'utf-8')) as { pid: number; port: number; schluessel: string }
const fernZugangDort = () => JSON.parse(fs.readFileSync(path.join(DORT_ZUSTAND, 'fern-zugang.json'), 'utf-8')) as { pid: number; port: number; schluessel: string }

function umgebungDort(extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: [FAKEBIN, path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SOCKET: SOCKET_DORT, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: DECK,
    // Hier und dort Fernprotokoll 2 (R-75), damit sich ein älteres Deck mit 1 nachstellen lässt.
    COOP_DECK_FERN_PROTOKOLL: '2',
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
    ...extra,
  }
}

/** Erfasst jeden WebSocket-Handschlag, den dieser Prozess beginnt: so lässt sich zeigen, dass kein Schlüssel hinausging. */
const geoeffnet: string[] = []
const echtRequest = http.request
;(http as { request: typeof http.request }).request = ((...a: Parameters<typeof http.request>) => {
  const o = a[0] as http.RequestOptions
  const p = o && typeof o === 'object' ? (o.headers as Record<string, unknown> | undefined)?.['sec-websocket-protocol'] : undefined
  if (p) geoeffnet.push(String(p))
  return echtRequest(...a)
}) as typeof http.request

before(async () => {
  // Gegenseite: ein Deck „aus dem Quelltext“, dessen Bündel nur auf die Quellen zeigen; eine CLI liegt im PATH.
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  fs.mkdirSync(FAKEBIN, { recursive: true })
  fs.writeFileSync(path.join(FAKEBIN, 'claude'), '#!/bin/sh\necho 0\n', { mode: 0o755 })
  for (const h of [DORT, ALT, URALT]) fs.mkdirSync(h, { recursive: true })
  // Ein Deck von vor R-61: sein `coop` kennt `kern fassung` nicht und schreibt einen Fehler.
  const uraltBin = path.join(URALT, 'zustand', 'bin')
  fs.mkdirSync(uraltBin, { recursive: true })
  fs.writeFileSync(path.join(uraltBin, 'coop'), `#!/bin/sh\nprintf '%s|%s' "$COOP_PROJEKT" "$PWD" > "$HOME/aufruf"\necho "Befehl unbekannt: $*"\nexit 1\n`, { mode: 0o755 })
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: {
    'probe@dort': { home: DORT, env: umgebungDort() },
    'probe@alt': { home: ALT, env: umgebungDort({ COOP_DECK_FASSUNG: '0.0.1+abcdef1234', COOP_DECK_FERN_PROTOKOLL: '1' }) },
    'probe@uralt': { home: URALT, env: umgebungDort() },
    'weg': { fehler: 'nichtErreichbar' },
    'ohne-schluessel': { fehler: 'anmeldung' },
  } }))
  fn = await import('../src/core/fern')
  ei = await import('../src/core/fern/eingabe')
  gs = await import('../src/core/fern/gegenseite')
  vb = await import('../src/core/fern/verbindung')
  ferne = new fn.Fernrechner({ eigeneKennung: () => 'f'.repeat(32), fassung: 'quelltext', protokoll: 2, zeiten: { ersteMs: 200, maxMs: 1500, pulsMs: 300, stilleMs: 2000, schrittMs: 10000 } })
})

after(async () => {
  ferne?.stop()
  try { process.kill(zugangDort().pid, 'SIGTERM') } catch { /* keiner */ }
  for (const z of tunnelAufrufe()) { try { process.kill(z.pid, 'SIGKILL') } catch { /* schon weg */ } }
  try { execFileSync('tmux', ['-L', SOCKET_DORT, 'kill-server'], { stdio: 'ignore' }) } catch { /* keiner */ }
  await warte(300)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Eingabe: bösartige SSH-Ziele und Orte werden abgelehnt, die Liste liegt im Zustandsordner', () => {
  for (const z of ['-oProxyCommand=touch /tmp/x', '-p', 'a b', 'werkbank;id', 'werkbank`id`', '$(id)', 'x\ny', 'x\ty', '', 'a|b', "o'x", 'a&b', 'a>b']) {
    assert.equal(ei.zielPruefen(z).ok, false, `Ziel ${JSON.stringify(z)} muss abgelehnt werden`)
    assert.throws(() => ferne.neu(z), Error)
  }
  for (const z of ['nutzer@werkbank', 'werkbank', 'nutzer@werkbank.example.ts.net', 'ssh://nutzer@host:2222', 'nutzer@[fe80::1%en0]', 'mein_alias-2']) assert.equal(ei.zielPruefen(z).ok, true, z)
  for (const o of ["/a'b", 'relativ', '/a\nb', '-x']) assert.equal(ei.ortPruefen(o).ok, false, o)
  assert.deepEqual(ei.ortPruefen('~/Library/Application Support/coop-deck'), { ok: true, wert: '~/Library/Application Support/coop-deck' })
  assert.throws(() => ferne.neu('werkbank', { deck: "/x'; rm -rf ~; '" }))
  assert.throws(() => ferne.neu('werkbank', { socket: 'a b' }))
  assert.equal(ferne.liste.alle().length, 0)
  assert.equal(ei.nameAusZiel('nutzer@werkbank.tail1234.ts.net:22'), 'werkbank')
  // Das Ziel steht als eigenes Argument hinter `--`, der Befehl dort ist fest; Werte im Skript nur in '…'.
  assert.deepEqual(gs.abfrageArgumente('nutzer@werkbank').slice(-3), ['--', 'nutzer@werkbank', '/bin/sh -s'])
  assert.ok(gs.abfrageArgumente('x').includes('BatchMode=yes'))
  assert.match(gs.skript({ modus: 'pruefen', zustand: '/a b/c', deck: '' }), /^Z='\/a b\/c'$/m)
  assert.throws(() => gs.skript({ modus: 'pruefen', zustand: "/a'b" }))
  ferne.neu('probe@dort', { deck: DECK })
  assert.ok(fs.existsSync(path.join(process.env.COOP_DECK_HOME!, 'fernrechner.json')))
  assert.equal(ferne.liste.get('dort')?.ziel, 'probe@dort')
})

test('Testen nennt, was fehlt: nicht erreichbar, Passwortfrage, andere Fassung', async () => {
  ferne.neu('weg')
  ferne.neu('ohne-schluessel', { name: 'pw' })
  const weg = await ferne.testen('weg')
  assert.equal(weg.ok, false)
  assert.equal(weg.schritte[0].was, 'ssh')
  assert.match(weg.schritte[0].text, /nicht erreichbar/)
  const pw = await ferne.testen('pw')
  assert.match(pw.schritte[0].text, /Passwort/)
  ferne.neu('probe@alt', { deck: DECK, name: 'alt' })
  const alt = await ferne.testen('alt')
  assert.equal(alt.ok, false)
  const f = alt.schritte.find((s) => s.was === 'fassung')!
  assert.equal(f.ok, false)
  assert.match(f.text, /0\.0\.1\+abcdef1234/)
  assert.match(f.text, /quelltext/)
  // Beide Nummern und was zu tun ist (R-75).
  assert.match(f.text, /Fernprotokoll 1\).*Fernprotokoll 2\)/)
  assert.match(f.text, /Das Deck auf alt ist älter: dort den neuen Stand/)
  // Welches Deck dort gefunden wurde und woher, steht dabei (Anlass: ohne Ort fand es still eine alte App).
  assert.ok(f.text.includes(DECK), f.text)
  assert.match(f.text, /Angabe „Ort des Decks“/)
  // Verbinden scheitert am selben Hindernis, bevor ein Tunnel entsteht; die Meldung der Lage nennt das Deck auch.
  const l = await ferne.verbinden('alt')
  assert.equal(l.zustand, 'gestoert')
  assert.equal(l.grund, 'fassung')
  assert.ok(String(l.meldung).includes(DECK), String(l.meldung))
  assert.deepEqual(l.gefunden, { art: 'einstellung', ort: DECK })
  assert.deepEqual(l.orte, { deck: DECK, zustand: undefined, socket: undefined })
  // Ändern: nur Genanntes, leer heißt Vorgabe; ungültige Orte nicht.
  const zs = path.join(ALT, 'zustand2')
  assert.equal(ferne.aendern('alt', { zustand: zs, socket: 'probe-2' }).zustand, zs)
  assert.equal(ferne.liste.get('alt')!.deck, DECK)
  assert.equal(ferne.aendern('alt', { zustand: '', socket: '' }).zustand, undefined)
  assert.equal(ferne.liste.get('alt')!.socket, undefined)
  assert.throws(() => ferne.aendern('alt', { deck: "/x'y" }))
  assert.equal(tunnelAufrufe().length, 0)
  await ferne.trennen('alt')
  const w = await ferne.verbinden('weg')
  assert.equal(w.zustand, 'getrennt', 'nicht erreichbar ist ein ruhiger Zustand')
  assert.equal(w.grund, 'nichtErreichbar')
  // Ein älteres Deck nennt keine Fassung; gefragt wird es mit einem Projektpfad, den es nicht gibt.
  ferne.neu('probe@uralt', { zustand: path.join(URALT, 'zustand') })
  const u = await ferne.testen('uralt')
  assert.equal(u.schritte.find((s) => s.was === 'deck')!.ok, true)
  const uf = u.schritte.find((s) => s.was === 'fassung')!
  assert.equal(uf.ok, false)
  assert.match(uf.text, /älter/)
  assert.equal(fs.readFileSync(path.join(URALT, 'aufruf'), 'utf-8'), '/nonexistent/coop-deck-fassung|/')
  for (const n of ['weg', 'pw', 'alt', 'uralt']) await ferne.entfernen(n)
})

test('Testen gegen eine Gegenseite mit Deck: SSH, Deck, Fassung, tmux, CLIs, Kern startbar', { skip: ohneTmux }, async () => {
  const b = await ferne.testen('dort')
  const was = Object.fromEntries(b.schritte.map((s) => [s.was, s]))
  assert.equal(was.ssh.ok, true)
  assert.equal(was.deck.ok, true)
  assert.match(was.deck.text, new RegExp(DECK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.equal(was.fassung.ok, true)
  assert.equal(was.tmux.ok, true)
  assert.match(was.clis.text, /claude/)
  assert.equal(was.kern.ok, true)
  assert.match(was.kern.text, /wird beim Verbinden gestartet/)
  assert.equal(b.ok, true, b.schritte.map((s) => s.text).join('\n'))
  const letzter = logZeilen().at(-1)!.argv
  assert.equal(letzter[letzter.indexOf('--') + 1], 'probe@dort')
})

test('Verbinden startet den Kern dort, ruft ihn auf und steht nach Abriss und stillem Tunnel von selbst wieder', { skip: ohneTmux }, async () => {
  const l = await ferne.verbinden('dort')
  assert.equal(l.zustand, 'verbunden', String(l.meldung))
  const r = ferne.liste.get('dort')!
  assert.ok(r.gestartet && lebt(r.gestartet), 'von diesem Deck gestartet')
  assert.match(String(r.kennung), /^[a-f0-9]{32}$/)
  // Signatur des Kerns dort (R-95): er läuft als gewöhnliches Node, nicht aus einer App; sein Zugang sagt das, und der
  // Test nennt es unter macOS als „unbekannt“, ohne zu scheitern.
  assert.equal((zugangDort() as { signatur?: string }).signatur, 'unbekannt')
  assert.equal((fernZugangDort() as { signatur?: string }).signatur, 'unbekannt')
  const tb = await ferne.testen('dort')
  const sg = tb.schritte.find((s) => s.was === 'signatur')
  if (process.platform === 'darwin') { assert.equal(sg?.ok, null); assert.match(String(sg?.text), /Signatur dort: unbekannt/) } else assert.equal(sg, undefined)
  assert.equal(tb.ok, true, tb.schritte.map((s) => s.text).join('\n'))
  assert.ok(Array.isArray(await ferne.ruf('dort', 'projekte')))
  // Der Kern dort zählt diese Verbindung nicht als Fenster.
  assert.equal(await ferne.ruf('dort', 'laufend').then((x) => typeof x), 'object')
  // `zustand` trägt das Token des Decks dort: über die Fernverbindung nicht freigegeben.
  await assert.rejects(ferne.ruf('dort', 'zustand'), /nicht freigegeben/)

  // Abriss: ssh endet hart.
  const erst = lage('dort').tunnelPid!
  process.kill(erst, 'SIGKILL')
  await bis(() => lage('dort').zustand === 'verbunden' && lage('dort').tunnelPid !== erst, 20000, 'Wiederverbinden nach Abriss')
  assert.ok(Array.isArray(await ferne.ruf('dort', 'projekte')))

  // Stiller Tunnel: ssh hängt (wie nach Schlaf), der Socket bleibt offen. Der Puls merkt es.
  const zweit = lage('dort').tunnelPid!
  process.kill(zweit, 'SIGSTOP')
  await bis(() => lage('dort').zustand === 'verbunden' && lage('dort').tunnelPid !== zweit, 20000, 'Wiederverbinden nach stillem Tunnel')
  await bis(() => !lebt(zweit), 6000, 'hängender ssh beendet')

  // Trennen ohne Wunsch: der selbst gestartete Kern läuft weiter.
  const pid = r.gestartet!
  const t1 = await ferne.trennen('dort')
  assert.equal(t1.kern, 'laeuftWeiter')
  assert.equal(t1.lage.zustand, 'getrennt')
  assert.ok(lebt(pid))
  // Mit Wunsch: er endet.
  assert.equal((await ferne.verbinden('dort')).zustand, 'verbunden')
  const t2 = await ferne.trennen('dort', { stoppen: true })
  assert.equal(t2.kern, 'gestoppt')
  await bis(() => !lebt(pid), 5000, 'Kern dort beendet')
  assert.equal(ferne.liste.get('dort')!.gestartet, undefined)
})

test('Ein vorgefundener Kern läuft nach dem Trennen weiter, auch mit --stoppen', { skip: ohneTmux }, async () => {
  const kind = spawn(process.execPath, [path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js')], { detached: true, stdio: 'ignore', env: { HOME: DORT, COOP_DECK_HOME: DORT_ZUSTAND, ...umgebungDort() } })
  kind.unref()
  await bis(() => { try { return zugangDort().pid === kind.pid } catch { return false } }, 30000, 'Kern dort bereit')
  const l = await ferne.verbinden('dort')
  assert.equal(l.zustand, 'verbunden', String(l.meldung))
  assert.equal(l.gestartet, false)
  const t1 = await ferne.trennen('dort', { stoppen: true })
  assert.equal(t1.kern, 'vorgefunden')
  assert.ok(lebt(kind.pid!))
})

test('Meldet die Gegenseite eine andere Kennung, geht kein Schlüssel hinaus', { skip: ohneTmux }, async () => {
  const datei = path.join(DORT_ZUSTAND, 'rechner.json')
  const echt = fs.readFileSync(datei, 'utf-8')
  const { schluessel } = fernZugangDort()
  // Hinaus geht nur der Fernschlüssel, nie der Schlüssel der Oberfläche dort.
  const oberflaeche = zugangDort().schluessel
  assert.notEqual(schluessel, oberflaeche)
  assert.ok(!geoeffnet.some((w) => w.includes(oberflaeche)))
  const mitSchluessel = () => geoeffnet.filter((w) => w.includes(`s.${schluessel}`)).length
  // Der Tunnel endet in einem Ordner nur für diesen Benutzer, nicht auf einem Port.
  const ordner = vb.tunnelOrdner()
  assert.equal(fs.statSync(ordner).mode & 0o777, 0o700)
  assert.ok(tunnelAufrufe().every((z) => z.argv[z.argv.indexOf('-L') + 1].startsWith(ordner + path.sep)))
  const vorher = mitSchluessel()
  const tunnel = tunnelAufrufe().length
  try {
    // Unter demselben Namen antwortet ein anderer Rechner.
    fs.writeFileSync(datei, JSON.stringify({ kennung: 'b'.repeat(32), name: 'anderer' }))
    const l = await ferne.verbinden('dort')
    assert.equal(l.zustand, 'gestoert')
    assert.equal(l.grund, 'andererRechner')
    assert.match(String(l.meldung), /nichts gesendet/)
    assert.equal(tunnelAufrufe().length, tunnel, 'kein Tunnel')
    assert.equal((await ferne.testen('dort')).schritte.find((s) => s.was === 'kennung')!.ok, false)
    await ferne.trennen('dort')

    // Die Datei passt zur gemerkten Kennung, der Kern am Tunnel ist aber ein anderer: der Beweis scheitert.
    const gemerkt = ferne.liste.get('dort')!.kennung!
    ferne.liste.aendern('dort', { kennung: 'b'.repeat(32) })
    const l2 = await ferne.verbinden('dort')
    assert.equal(l2.zustand, 'gestoert')
    assert.equal(l2.grund, 'endpunkt')
    assert.equal(mitSchluessel(), vorher, 'kein WebSocket mit dem Schlüssel')
    await ferne.trennen('dort')
    ferne.liste.aendern('dort', { kennung: gemerkt })
  } finally {
    fs.writeFileSync(datei, echt)
  }
  // Wieder die richtige Kennung: es verbindet.
  assert.equal((await ferne.verbinden('dort')).zustand, 'verbunden')
  assert.equal(mitSchluessel(), vorher + 1)
  await ferne.entfernen('dort')
  assert.equal(ferne.liste.alle().length, 0)
})

test('Ein fremder Lauscher am Ende des Tunnels bekommt nichts, womit er sich anmelden könnte', async () => {
  const schluessel = 'a1'.repeat(32)
  const kennung = 'c'.repeat(32)
  const sock = path.join(vb.tunnelOrdner(), 'lauscher.sock')
  let gehoert = ''
  const fremd = net.createServer((s) => {
    s.on('data', (d) => {
      gehoert += d.toString('latin1')
      // Er antwortet wie ein Kern, kann den Beweis aber nicht rechnen.
      s.end('HTTP/1.1 200 OK\r\ncontent-type: application/json\r\nconnection: close\r\n\r\n{"beweis":"' + '0'.repeat(64) + '"}')
    })
  })
  await new Promise<void>((r) => fremd.listen(sock, r))
  try {
    assert.equal(await vb.anmelden(sock, schluessel, kennung, 3000), null)
    assert.ok(gehoert.includes('/kern/beweis'), 'die Frage kam an')
    assert.ok(!gehoert.includes(schluessel), 'der Schlüssel nicht')
    assert.ok(!/upgrade/i.test(gehoert), 'kein Handschlag')
  } finally {
    fremd.close()
  }
})

test('/kern/beweis antwortet nur dem, der den Schlüssel kennt', async () => {
  const bw = await import('../src/core/fern/beweis')
  const s = 'd4'.repeat(32)
  const n = 'e'.repeat(64)
  assert.equal(bw.beweisAntwort(s, 'k', n, '0'.repeat(64)), null)
  assert.equal(bw.beweisAntwort(s, 'k', 'kurz', bw.frageRechnen(s, 'kurz')), null)
  assert.equal(bw.beweisAntwort(s, 'k', n, bw.frageRechnen(s, n)), bw.beweisRechnen(s, 'k', n))
  assert.notEqual(bw.frageRechnen(s, n), bw.beweisRechnen(s, '', n))
})
