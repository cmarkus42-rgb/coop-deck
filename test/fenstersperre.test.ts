// Schutz vor einem zweiten Deck im selben Zustand (R-76): Der Kern hält Electrons Einzelinstanz-Sperre, solange kein
// Fenster da ist, und antwortet einem startenden Deck wie ein Fenster. Die Gegenseite stellt hier ein kleiner Client nach,
// der sich verhält wie Chromiums ProcessSingleton (Symlinks lesen, Cookie vergleichen, START schicken, auf ACK warten).
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import { spawn, type ChildProcess } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-fenstersperre-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')

type Fs = typeof import('../src/core/fenstersperre')
let fsp: Fs
const kinder: ChildProcess[] = []
let n = 0
const ordner = () => { const o = path.join(tmp, `electron-${++n}`); fs.mkdirSync(o, { recursive: true }); return o }
const lies = (p: string) => { try { return fs.readlinkSync(p) } catch { return null } }
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Ein lebender Prozess mit dem Programm dieses Tests (node), auf Wunsch mit einer Marke in der Befehlszeile. */
async function prozess(marke = 'r76-fremd'): Promise<number> {
  const k = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', marke], { stdio: 'ignore' })
  kinder.push(k)
  await warte(150)
  return k.pid!
}

/** Meldet sich an wie ein startendes Electron-Deck und liefert die Antwort. */
function anmelden(o: string, argv = ['/Applications/Coop Deck.app/Contents/MacOS/Coop Deck', '--allow-file-access-from-files']): Promise<string> {
  const ziel = fs.readlinkSync(path.join(o, 'SingletonSocket'))
  const cookie = fs.readlinkSync(path.join(o, 'SingletonCookie'))
  assert.equal(fs.readlinkSync(path.join(path.dirname(ziel), 'SingletonCookie')), cookie, 'Cookie stimmt mit dem Ordner des Sockets überein')
  return new Promise((ja, nein) => {
    const c = net.connect(ziel)
    let aus = ''
    // So schreibt Electron 45: mit der Anzahl der Argumente vor der Befehlszeile (Chromium selbst ohne sie).
    c.on('connect', () => c.end(['START', '/', String(argv.length), ...argv, '--weitere-angaben'].join('\0')))
    c.on('data', (d) => { aus += d })
    c.on('end', () => ja(aus))
    c.on('error', nein)
  })
}

before(async () => { fsp = await import('../src/core/fenstersperre') })
after(() => {
  for (const k of kinder) k.kill('SIGKILL')
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Platzhalter: hält die Sperre wie ein Fenster, antwortet einem startenden Deck mit ACK und räumt beim Loslassen nur Eigenes ab', async () => {
  const o = ordner()
  const angemeldet: import('../src/core/fenstersperre').Anmeldung[] = []
  const p = new fsp.Platzhalter(o, (a) => angemeldet.push(a))
  assert.equal(await p.halten(), true)
  assert.equal(p.haelt, true)
  assert.deepEqual(fsp.sperrZiel(o), { rechner: os.hostname(), pid: process.pid })
  assert.equal(await anmelden(o), 'ACK')
  assert.deepEqual(angemeldet, [{ ordner: '/', argv: ['/Applications/Coop Deck.app/Contents/MacOS/Coop Deck', '--allow-file-access-from-files'] }])
  p.loslassen()
  for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) assert.equal(lies(path.join(o, f)), null, f)
})

test('Platzhalter: nimmt keine Sperre eines lebenden Fensters, aber eine verwaiste', async () => {
  const o = ordner()
  const fenster = await prozess()
  fs.symlinkSync(`${os.hostname()}-${fenster}`, path.join(o, 'SingletonLock'))
  const p = new fsp.Platzhalter(o)
  assert.equal(await p.halten(), false)
  assert.equal(lies(path.join(o, 'SingletonLock')), `${os.hostname()}-${fenster}`, 'Sperre des Fensters unberührt')
  assert.equal(lies(path.join(o, 'SingletonSocket')), null)

  // Verwaist: Prozess tot (eine PID, die es nicht gibt).
  fs.unlinkSync(path.join(o, 'SingletonLock'))
  fs.symlinkSync(`${os.hostname()}-99999999`, path.join(o, 'SingletonLock'))
  assert.equal(await p.halten(), true)
  assert.equal(await anmelden(o), 'ACK')
  p.loslassen()
})

test('Fenster gibt den Platzhalter eines Kerns frei, die Sperre eines anderen Fensters nicht', async () => {
  const o = ordner()
  const kern = await prozess('r76-kern-marke')
  fs.symlinkSync(`${os.hostname()}-${kern}`, path.join(o, 'SingletonLock'))
  fs.symlinkSync('/nirgends/SingletonSocket', path.join(o, 'SingletonSocket'))
  fs.symlinkSync('123', path.join(o, 'SingletonCookie'))
  assert.equal(fsp.platzhalterFreigeben(o, 'r76-kern-marke'), kern)
  for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) assert.equal(lies(path.join(o, f)), null, f)

  const fenster = await prozess()
  fs.symlinkSync(`${os.hostname()}-${fenster}`, path.join(o, 'SingletonLock'))
  assert.equal(fsp.platzhalterFreigeben(o, 'r76-kern-marke'), null)
  assert.equal(lies(path.join(o, 'SingletonLock')), `${os.hostname()}-${fenster}`)
})

test('Wache: hält die Sperre nur ohne Fenster, meldet ein zweites Deck an verbindung.json und stellt sie danach wieder her', async () => {
  const o = ordner()
  let fensterDa = false
  let verbindungPid: number | undefined = process.pid
  let geschrieben = 0
  const meldungen: string[] = []
  const w = fsp.wacheStarten({
    ordner: o, fensterDa: () => fensterDa, verbindungPid: () => verbindungPid,
    zugangSchreiben: () => { geschrieben++; verbindungPid = process.pid },
    melden: (art, werte) => meldungen.push(`${art}:${werte.pid ?? werte.programm}`),
    takt: 20, geduld: 200,
  })
  try {
    assert.equal(w.platzhalter.haelt, false, 'nicht beim ersten Blick: ein startendes Fenster nimmt die Sperre im selben Atemzug')
    for (let i = 0; i < 100 && !w.platzhalter.haelt; i++) await warte(20)
    assert.equal(w.platzhalter.haelt, true, 'ohne Fenster hält der Kern die Sperre')
    assert.equal(await anmelden(o), 'ACK')
    assert.deepEqual(meldungen, ['abgewiesen:/Applications/Coop Deck.app/Contents/MacOS/Coop Deck'])

    fensterDa = true
    await w.pruefen()
    assert.equal(w.platzhalter.haelt, false, 'mit Fenster lässt er sie los')
    assert.equal(lies(path.join(o, 'SingletonLock')), null)

    // Ein anderes lebendes Deck schreibt verbindung.json: erst nach der Geduld gemeldet, und nur einmal.
    const alt = await prozess()
    verbindungPid = alt
    await w.pruefen()
    assert.equal(meldungen.length, 1)
    await warte(250)
    await w.pruefen()
    await w.pruefen()
    assert.deepEqual(meldungen.slice(1), [`fremd:${alt}`])
    assert.equal(geschrieben, 0, 'solange es läuft, schreibt der Kern nicht dagegen')

    // Das andere Deck endet: Zugang wieder für diesen Kern, laut gemeldet.
    process.kill(alt, 'SIGKILL')
    await warte(100)
    await w.pruefen()
    assert.equal(geschrieben, 1)
    assert.deepEqual(meldungen.slice(2), [`zurueck:${alt}`])
  } finally {
    w.stop()
  }
})

test('Bündel des Kerns: nur ein gepacktes Deck unter macOS', () => {
  const app = '/Programme/Coop Deck.app'
  assert.equal(fsp.eigenesBuendel(path.join(app, 'Contents', 'Resources', 'app')), process.platform === 'darwin' ? app : null)
  assert.equal(fsp.eigenesBuendel('/Users/x/coop-deck'), null)
})
