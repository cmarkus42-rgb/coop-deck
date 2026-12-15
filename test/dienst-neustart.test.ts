// Dienste überleben den Neustart des Kerns (R-84): echter Kernprozess, SIGTERM, neuer Kern übernimmt, Stoppen trifft
// die Gruppe; ein übernommener Dienst, der verschwindet, zeigt sich als Fehler; eine fremd gewordene PID bleibt unberührt.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-dienstneu-')))
const HOME = path.join(tmp, 'home')
const SOCKET = `coopdeck-dienstneu-${process.pid}`
process.env.COOP_DECK_HOME = HOME
process.env.COOP_DECK_SOCKET = SOCKET
const WURZEL = path.resolve(__dirname, '..')
const EINSTIEG = path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts')

type Kl = typeof import('../src/core/kernlauf')
type Kv = typeof import('../src/ui/kern')
type Tm = typeof import('../src/core/tmux/manager')
type Dl = typeof import('../src/core/dienstlauf')
type DeckMod = typeof import('../src/core/deck')
type Fa = typeof import('../src/core/fassung')
let kl: Kl, kv: Kv, tm: Tm, dl: Dl, deckMod: DeckMod, fa: Fa

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean | Promise<boolean>, ms = 15000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (await was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }

const kinder = new Set<ChildProcess>()
/** Prozessgruppen, die ein Test hinterlassen könnte: am Ende hart beendet. */
const gruppen = new Set<number>()

function kern(): { kind: ChildProcess; ende: Promise<number> } {
  const kind = spawn(process.execPath, ['--import', 'tsx', EINSTIEG], {
    cwd: WURZEL, stdio: ['ignore', 'ignore', 'ignore'],
    env: { ...process.env, COOP_DECK_HOME: HOME, COOP_DECK_SOCKET: SOCKET, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', ELECTRON_RUN_AS_NODE: '1' },
  })
  kinder.add(kind)
  const ende = new Promise<number>((r) => kind.on('exit', (c, sig) => { kinder.delete(kind); r(c ?? (sig ? 128 : -1)) }))
  return { kind, ende }
}

async function bereit(pid: number) {
  await bis(() => kl.kernLage().zugang?.pid === pid, 30000, `Kern ${pid} bereit`)
  return kl.kernLage().zugang!
}

const verbindung = (z: { port: number; schluessel: string }) => new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${z.port}/kern`, schluessel: z.schluessel }), { maxPauseMs: 100 })

function freierPort(): Promise<number> {
  return new Promise((ja) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ja(p)) }) })
}

async function erreichbar(port: number): Promise<boolean> {
  try { return (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) })).ok } catch { return false }
}

/** Webdienst unter einer Shell, die wartet: zwei Prozesse in der Gruppe. Der Node-Prozess schreibt seine PID in `pidDatei`. */
function webdienst(port: number, pidDatei: string): string {
  const js = `require('fs').writeFileSync(${JSON.stringify(pidDatei)}, String(process.pid)); require('http').createServer((q, r) => r.end('ok')).listen(${port}, '127.0.0.1')`
  return `${JSON.stringify(process.execPath)} -e ${JSON.stringify(js)} & wait`
}

interface Zustand { name: string; laeuft: boolean; vonUns: boolean; zustand: string; fehler?: string; kennung: string }

before(async () => {
  kl = await import('../src/core/kernlauf')
  kv = await import('../src/ui/kern')
  tm = await import('../src/core/tmux/manager')
  dl = await import('../src/core/dienstlauf')
  deckMod = await import('../src/core/deck')
  fa = await import('../src/core/fassung')
})

after(async () => {
  for (const k of kinder) k.kill('SIGKILL')
  for (const g of gruppen) { try { process.kill(-g, 'SIGKILL') } catch { /* schon weg */ } }
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Fassungen vergleichen: nur die Version zählt, Unlesbares gilt als gleich', () => {
  assert.ok(fa.fassungVergleich('0.0.6+abc', '0.0.5+def') > 0)
  assert.ok(fa.fassungVergleich('0.0.5+abc', '0.1.0+def') < 0)
  assert.equal(fa.fassungVergleich('0.0.5+abc', '0.0.5+def'), 0)
  assert.equal(fa.fassungVergleich('quelltext', '0.0.5+def'), 0)
  assert.ok(fa.fassungVergleich('0.0.10+a', '0.0.9+b') > 0)
})

test('Kern endet mit SIGTERM: der Dienst läuft weiter, der neue Kern übernimmt ihn (vonUns), Stoppen trifft die ganze Gruppe; verschwindet ein übernommener, zeigt er einen Fehler', { skip: ohneTmux }, async () => {
  const projekt = path.join(tmp, 'p-kern')
  fs.mkdirSync(projekt)
  const port = await freierPort()
  const pidDatei = path.join(tmp, 'web.pid')

  const a = kern()
  let k = verbindung(await bereit(a.kind.pid!))
  k.start()
  let pid = ''
  try {
    pid = (await k.ruf<{ id: string }>('projektHinzufuegen', projekt)).id
    await k.ruf('dienstSpeichern', pid, { name: 'web', start: webdienst(port, pidDatei), url: `http://127.0.0.1:${port}/` })
    const [d] = await k.ruf<Zustand[]>('dienste', pid)
    await k.ruf('dienstStarten', pid, 'web', true, d.kennung)
    await bis(() => erreichbar(port), 15000, 'Dienst erreichbar')
  } finally { k.stop() }
  await bis(() => fs.existsSync(pidDatei) && fs.readFileSync(pidDatei, 'utf-8') !== '', 5000, 'PID des Webprozesses')
  const webPid = Number(fs.readFileSync(pidDatei, 'utf-8'))

  // Gemerkt: lesbar, nur für den eigenen Benutzer, mit Gruppe und Startzeit.
  assert.equal(fs.statSync(dl.DIENST_LAEUFE).mode & 0o777, 0o600)
  const [e] = dl.laeufeLesen()
  assert.equal(e.projekt, pid)
  assert.equal(e.name, 'web')
  assert.equal(e.pgid, e.pid, 'eigene Prozessgruppe')
  assert.ok(e.start)
  gruppen.add(e.pgid)
  assert.equal(dl.prozessKennung(webPid)?.pgid, e.pgid, 'der Webprozess unter der Shell gehört zur Gruppe')

  // Neustart des Kerns: SIGTERM, wie das Fenster und `coop kern stop` ihn beenden.
  a.kind.kill('SIGTERM')
  assert.equal(await a.ende, 0)
  assert.ok(await erreichbar(port), 'Dienst nach dem Ende des Kerns')
  assert.ok(lebt(e.pid) && lebt(webPid))

  const b = kern()
  k = verbindung(await bereit(b.kind.pid!))
  k.start()
  try {
    const [d] = await k.ruf<Zustand[]>('dienste', pid)
    assert.equal(d.zustand, 'laeuft')
    assert.equal(d.vonUns, true, 'übernommen')
    // Stoppen trifft die Gruppe: Shell und Webprozess darunter.
    const [x] = await k.ruf<Zustand[]>('dienstStoppen', pid, 'web')
    assert.equal(x.vonUns, false)
    assert.equal(x.zustand, 'steht', 'gestoppt ist kein Fehler')
    await bis(() => !lebt(webPid) && !lebt(e.pid), 5000, 'Gruppe beendet')
    assert.equal(await erreichbar(port), false)
    assert.deepEqual(dl.laeufeLesen(), [])

    // Wieder starten, Kern neu, und dann verschwindet der übernommene Dienst von außen.
    await k.ruf('dienstStarten', pid, 'web', false)
    await bis(() => erreichbar(port), 15000, 'Dienst wieder erreichbar')
  } finally { k.stop() }
  const [e2] = dl.laeufeLesen()
  gruppen.add(e2.pgid)
  b.kind.kill('SIGTERM')
  await b.ende
  const c = kern()
  k = verbindung(await bereit(c.kind.pid!))
  k.start()
  try {
    assert.equal((await k.ruf<Zustand[]>('dienste', pid))[0].vonUns, true)
    process.kill(-e2.pgid, 'SIGKILL')
    await bis(async () => (await k.ruf<Zustand[]>('dienste', pid))[0].zustand === 'fehler', 5000, 'Fehler nach Verschwinden')
    const [d] = await k.ruf<Zustand[]>('dienste', pid)
    assert.equal(d.vonUns, false)
    assert.match(d.fehler ?? '', /Code kennt das Deck nicht/)
  } finally {
    k.stop()
    assert.equal(await kl.kernBeenden(), true)
  }
})

test('PID-Wiederverwendung: gehört die gemerkte PID einem Prozess mit anderer Startzeit, fasst der Kern ihn nicht an und vergisst den Eintrag', { skip: ohneTmux }, async () => {
  const ordner = path.join(tmp, 'p-fremd')
  fs.mkdirSync(ordner)
  const port = await freierPort()
  const vorher = new deckMod.Deck()
  await vorher.start()
  const p = vorher.projekte.hinzufuegen(ordner)!
  vorher.dienstSpeichern(p.id, { name: 'druck', start: 'sleep 60', url: `http://127.0.0.1:${port}/` })
  vorher.stop()

  // Ein fremder Prozess in eigener Gruppe, wie ein Dienst; der Eintrag nennt seine PID, aber eine andere Startzeit.
  const fremd = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
  gruppen.add(fremd.pid!)
  await bis(() => !!dl.prozessKennung(fremd.pid!), 3000, 'sleep läuft')
  const echt = dl.prozessKennung(fremd.pid!)!
  assert.equal(echt.pgid, fremd.pid)
  assert.equal(dl.gehoertNoch({ pid: fremd.pid!, pgid: fremd.pid!, start: echt.start }), true)
  const falsch = echt.start.startsWith('proc:') ? 'proc:1' : 'ps:Mon Jan  1 00:00:00 2001'
  dl.laeufeSchreiben([{ projekt: p.id, name: 'druck', pid: fremd.pid!, pgid: fremd.pid!, start: falsch, seit: new Date().toISOString() }])

  const deck = new deckMod.Deck()
  await deck.start()
  try {
    const [d] = await deck.dienste(p.id)
    assert.equal(d.vonUns, false, 'nicht übernommen')
    assert.equal(d.zustand, 'fehler')
    assert.match(d.fehler ?? '', /während der Kern neu startete/)
    assert.deepEqual(dl.laeufeLesen(), [], 'Eintrag verworfen')
    await deck.dienstStoppen(p.id, 'druck')
    await warte(300)
    assert.ok(lebt(fremd.pid!), 'der fremde Prozess lebt')
  } finally { deck.stop() }

  // Gegenprobe: mit der richtigen Startzeit übernimmt das Deck ihn und hält die Gruppe an.
  dl.laeufeSchreiben([{ projekt: p.id, name: 'druck', pid: fremd.pid!, pgid: fremd.pid!, start: echt.start, seit: new Date().toISOString() }])
  const zwei = new deckMod.Deck()
  await zwei.start()
  try {
    assert.equal((await zwei.dienste(p.id))[0].vonUns, true)
    const [d] = await zwei.dienstStoppen(p.id, 'druck')
    assert.equal(d.vonUns, false)
    await bis(() => fremd.exitCode !== null || fremd.signalCode !== null, 5000, 'sleep beendet')
  } finally { zwei.stop() }
})
