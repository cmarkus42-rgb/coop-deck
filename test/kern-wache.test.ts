// Wache des Kerns als Prozess (R-76): Ohne Fenster hält der Kern die Einzelinstanz-Sperre und weist ein startendes Deck ab;
// schreibt ein anderes Deck verbindung.json auf sich um, stellt der Kern sie wieder her, sobald es weg ist; beim Ende räumt
// er die Sperre ab.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import { spawn, type ChildProcess } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-kernwache-'))
const HOME = path.join(tmp, 'home')
const SOCKET = `coopdeck-kernwache-${process.pid}`
process.env.COOP_DECK_HOME = HOME
process.env.COOP_DECK_SOCKET = SOCKET
const WURZEL = path.resolve(__dirname, '..')
const EINSTIEG = path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts')
const ELECTRON = path.join(HOME, 'electron')
const VERBINDUNG = path.join(HOME, 'verbindung.json')

const kinder = new Set<ChildProcess>()
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 30000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const lies = (p: string) => { try { return fs.readlinkSync(p) } catch { return null } }
const json = (p: string) => { try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return null } }

function anmelden(): Promise<string> {
  const ziel = fs.readlinkSync(path.join(ELECTRON, 'SingletonSocket'))
  return new Promise((ja, nein) => {
    const c = net.connect(ziel)
    let aus = ''
    c.on('connect', () => c.end(['START', '/', '1', '/Applications/Coop Deck.app/Contents/MacOS/Coop Deck'].join('\0')))
    c.on('data', (d) => { aus += d })
    c.on('end', () => ja(aus))
    c.on('error', nein)
  })
}

before(() => fs.mkdirSync(HOME, { recursive: true }))
after(async () => {
  for (const k of kinder) k.kill('SIGKILL')
  const { tmux } = await import('../src/core/tmux/manager')
  await tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Kern ohne Fenster: hält die Sperre, weist ein Deck ab, holt verbindung.json zurück und räumt beim Ende ab', async () => {
  const kind = spawn(process.execPath, ['--import', 'tsx', EINSTIEG], {
    cwd: WURZEL, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, COOP_DECK_HOME: HOME, COOP_DECK_SOCKET: SOCKET, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', ELECTRON_RUN_AS_NODE: '1' },
  })
  kinder.add(kind)
  let err = ''
  kind.stderr!.on('data', (d) => { err += d })
  const ende = new Promise<number | null>((r) => kind.on('exit', (c) => { kinder.delete(kind); r(c) }))

  await bis(() => lies(path.join(ELECTRON, 'SingletonLock')) === `${os.hostname()}-${kind.pid}`, 30000, 'Sperre beim Kern')
  assert.equal(await anmelden(), 'ACK')
  await bis(() => err.includes('wurde abgewiesen'), 5000, 'Meldung im Protokoll')

  // Ein anderes Deck schreibt verbindung.json auf sich um und endet wieder.
  const eigen = json(VERBINDUNG)
  assert.equal(eigen.pid, kind.pid)
  const fremd = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  kinder.add(fremd)
  fs.writeFileSync(VERBINDUNG, JSON.stringify({ port: 1, token: 'alt', pid: fremd.pid }))
  await warte(2000)
  assert.equal(json(VERBINDUNG).pid, fremd.pid, 'solange das andere Deck lebt, schreibt der Kern nicht dagegen')
  fremd.kill('SIGKILL')
  await bis(() => json(VERBINDUNG)?.pid === kind.pid, 10000, 'verbindung.json wieder beim Kern')
  assert.equal(json(VERBINDUNG).token, eigen.token)
  assert.ok(err.includes('zeigen wieder auf diesen Kern'), err)

  kind.kill('SIGTERM')
  assert.equal(await ende, 0)
  for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) assert.equal(lies(path.join(ELECTRON, f)), null, f)
  assert.equal(fs.existsSync(VERBINDUNG), false, 'verbindung.json nach dem Ende entfernt, nicht von der Wache neu geschrieben')
})
