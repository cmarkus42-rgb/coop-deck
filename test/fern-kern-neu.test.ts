// Älterer Kern auf dem anderen Rechner (R-73): von hier neu starten, eigener nur nach Bestätigung, `verbinden` meldet
// das Ergebnis des neuen Versuchs, und ein Ordner dort wird Projekt, ohne dass dort etwas entsteht. Ohne Netz und ohne
// echtes SSH: `COOP_DECK_SSH` zeigt auf die Attrappe, die Gegenseite ist ein Ordner auf diesem Rechner mit echtem Kern.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-kernneu-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'hier')
process.env.COOP_DECK_SOCKET = `coopdeck-kernneu-hier-${process.pid}`
const WURZEL = path.resolve(__dirname, '..')
const KONFIG = path.join(tmp, 'ziele.json')
process.env.COOP_DECK_SSH = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
process.env.ATTRAPPE = KONFIG
process.env.ATTRAPPE_LOG = path.join(tmp, 'ssh.log')

const DORT = path.join(tmp, 'dort')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck-dort')
const SOCKET_DORT = `coopdeck-kernneu-dort-${process.pid}`
const ALT = '0.0.1+abcdef1234'

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Fn = typeof import('../src/core/fern')
let fn: Fn
let ferne: InstanceType<Fn['Fernrechner']>

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 30000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const zugangDort = () => JSON.parse(fs.readFileSync(path.join(DORT_ZUSTAND, 'oberflaeche-zugang.json'), 'utf-8')) as { pid: number; fassung: string }

function umgebungDort(extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: [path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SOCKET: SOCKET_DORT, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: DECK,
    // Hier und im Deck dort Fernprotokoll 2 (R-75); der alte Kern hat 1 und versteht sich nicht mit hier.
    COOP_DECK_FERN_PROTOKOLL: '2',
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
    ...extra,
  }
}

/** Ein Kern dort, wie ihn ein Fenster oder `coop kern start` dort am Vorabend gestartet hätte: ältere Fassung. */
async function alterKern(): Promise<number> {
  const kind = spawn(process.execPath, [path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js')], { detached: true, stdio: 'ignore', env: { HOME: DORT, COOP_DECK_HOME: DORT_ZUSTAND, ...umgebungDort({ COOP_DECK_FASSUNG: ALT, COOP_DECK_FERN_PROTOKOLL: '1' }) } })
  kind.unref()
  await bis(() => { try { return zugangDort().pid === kind.pid } catch { return false } }, 30000, 'alter Kern dort bereit')
  assert.equal(zugangDort().fassung, ALT)
  return kind.pid!
}

async function beenden(pid: number): Promise<void> {
  try { process.kill(pid, 'SIGTERM') } catch { return }
  await bis(() => !lebt(pid), 15000, 'Kern dort beendet')
}

before(async () => {
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  fs.mkdirSync(DORT, { recursive: true })
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: {
    // Das Deck dort ist neu (Fassung wie hier), der laufende Kern womöglich alt.
    'probe@dort': { home: DORT, env: umgebungDort() },
    // Dasselbe Zuhause, aber auch das Deck dort ist alt: ein Neustart brächte wieder die alte Fassung.
    'probe@dortalt': { home: DORT, env: umgebungDort({ COOP_DECK_FASSUNG: ALT, COOP_DECK_FERN_PROTOKOLL: '1' }) },
  } }))
  fn = await import('../src/core/fern')
  // Seltene Versuche erst nach einer Minute: so zeigt sich, ob `verbinden` selbst neu versucht oder nur den alten Stand meldet.
  ferne = new fn.Fernrechner({ eigeneKennung: () => 'f'.repeat(32), fassung: 'quelltext', protokoll: 2, zeiten: { ersteMs: 200, maxMs: 60000, pulsMs: 300, stilleMs: 3000, schrittMs: 15000 } })
  ferne.neu('probe@dort', { deck: DECK })
})

after(async () => {
  ferne?.stop()
  try { process.kill(zugangDort().pid, 'SIGTERM') } catch { /* keiner */ }
  for (const z of fs.existsSync(process.env.ATTRAPPE_LOG!) ? fs.readFileSync(process.env.ATTRAPPE_LOG!, 'utf-8').trim().split('\n').filter(Boolean) : []) {
    const { pid, argv } = JSON.parse(z) as { pid: number; argv: string[] }
    if (argv.includes('-L')) { try { process.kill(pid, 'SIGKILL') } catch { /* schon weg */ } }
  }
  try { execFileSync('tmux', ['-L', SOCKET_DORT, 'kill-server'], { stdio: 'ignore' }) } catch { /* keiner */ }
  await warte(300)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Fremder alter Kern: Angebot mit Rückfrage; ohne Bestätigung läuft er weiter; nach dem Beenden meldet verbinden den neuen Versuch', { skip: ohneTmux }, async () => {
  const alt = await alterKern()
  const l = await ferne.verbinden('dort')
  assert.equal(l.zustand, 'gestoert')
  assert.equal(l.grund, 'fassung')
  assert.equal(l.neustart, 'fremd')
  assert.match(String(l.meldung), /--kern-neu --auch-fremd/)

  // Ohne Bestätigung nicht: der Text sagt, was Sessions und Dienste dort erwartet.
  await assert.rejects(ferne.verbinden('dort', { kernNeu: true }), (e: Error) => /nicht von diesem Deck gestartet/.test(e.message) && /tmux weiter/.test(e.message) && /Dienste/.test(e.message) && /--auch-fremd/.test(e.message))
  assert.ok(lebt(alt), 'der fremde Kern läuft weiter')

  // Jemand beendet ihn dort von Hand. Der nächste geplante Versuch käme erst in einer Minute; verbinden wartet nicht
  // darauf und meldet auch nicht die Störung von eben.
  const vorher = ferne.lage().find((x) => x.name === 'dort')!.versuch!
  await beenden(alt)
  const t0 = Date.now()
  const neu = await ferne.verbinden('dort')
  assert.equal(neu.zustand, 'verbunden', String(neu.meldung))
  assert.ok(neu.versuch! > vorher)
  assert.ok(Date.now() - t0 < 50000)
  assert.equal(neu.neustart, undefined)
  // Die Liste zeigt danach denselben Stand.
  assert.equal(ferne.lage().find((x) => x.name === 'dort')!.zustand, 'verbunden')
  const t = await ferne.trennen('dort', { stoppen: true })
  assert.equal(t.kern, 'gestoppt')
})

test('Eigener alter Kern: --kern-neu beendet ihn und verbindet mit einem neuen, ohne Anmeldung dort', { skip: ohneTmux }, async () => {
  const alt = await alterKern()
  // So stünde es nach einem Verbinden am Vorabend: dieses Deck hat ihn gestartet.
  ferne.liste.aendern('dort', { gestartet: alt })
  const l = await ferne.verbinden('dort')
  assert.equal(l.zustand, 'gestoert')
  assert.equal(l.neustart, 'eigen')
  assert.match(String(l.meldung), /--kern-neu/)
  assert.doesNotMatch(String(l.meldung), /--auch-fremd/)
  const n = await ferne.verbinden('dort', { kernNeu: true })
  assert.equal(n.zustand, 'verbunden', String(n.meldung))
  assert.equal(n.alterKern, alt)
  assert.ok(!lebt(alt), 'der alte Kern ist beendet')
  const r = ferne.liste.get('dort')!
  assert.ok(r.gestartet && r.gestartet !== alt && lebt(r.gestartet), 'der neue ist von diesem Deck gestartet')
  assert.equal(zugangDort().fassung, 'quelltext')
  // Steht die Verbindung, ist kein Neustart nötig: nichts wird beendet.
  const nochmal = await ferne.verbinden('dort', { kernNeu: true })
  assert.equal(nochmal.alterKern, undefined)
  assert.ok(lebt(r.gestartet!))
  await ferne.trennen('dort', { stoppen: true })
  await bis(() => !lebt(r.gestartet!), 15000, 'neuer Kern beendet')
})

test('Fremder alter Kern mit --auch-fremd: beendet und neu verbunden', { skip: ohneTmux }, async () => {
  const alt = await alterKern()
  const n = await ferne.verbinden('dort', { kernNeu: true, auchFremd: true })
  assert.equal(n.zustand, 'verbunden', String(n.meldung))
  assert.equal(n.alterKern, alt)
  assert.ok(!lebt(alt))
})

test('Ist auch das Deck dort alt, hilft kein Neustart: dann wird nichts beendet', { skip: ohneTmux }, async () => {
  await ferne.trennen('dort', { stoppen: true })
  ferne.neu('probe@dortalt', { deck: DECK })
  const alt = await alterKern()
  try {
    const l = await ferne.verbinden('dortalt')
    assert.equal(l.grund, 'fassung')
    assert.equal(l.neustart, undefined)
    await assert.rejects(ferne.verbinden('dortalt', { kernNeu: true, auchFremd: true }), /hilft nicht/)
    assert.ok(lebt(alt))
  } finally {
    await ferne.entfernen('dortalt')
    await beenden(alt)
  }
})

test('Ordner dort als Projekt: nur ein bestehender, nichts entsteht, gesperrte Orte nicht', { skip: ohneTmux }, async () => {
  assert.equal((await ferne.verbinden('dort')).zustand, 'verbunden')
  const ordner = path.join(DORT, 'arbeit', 'wetter')
  fs.mkdirSync(ordner, { recursive: true })
  const p = await ferne.projektAufnehmen('dort', '~/arbeit/wetter') as { id: string; pfad: string; name: string }
  assert.equal(p.pfad, ordner)
  assert.equal(p.name, 'wetter')
  assert.deepEqual(fs.readdirSync(ordner), [], 'im Ordner entsteht nichts, auch kein .coop/')
  const liste = await ferne.ruf('dort', 'projekte') as { pfad: string }[]
  assert.ok(liste.some((x) => x.pfad === ordner))

  const fehlt = path.join(DORT, 'gibt-es-nicht')
  await assert.rejects(ferne.projektAufnehmen('dort', fehlt), /keinen Ordner/)
  assert.ok(!fs.existsSync(fehlt), 'nichts angelegt')
  fs.writeFileSync(path.join(DORT, 'datei.txt'), 'x')
  await assert.rejects(ferne.projektAufnehmen('dort', '~/datei.txt'), /kein Ordner/)
  fs.mkdirSync(path.join(DORT, '.ssh', 'unter'), { recursive: true })
  for (const gesperrt of ['~', '~/', DORT, path.dirname(DORT), '/', DORT_ZUSTAND, path.join(DORT_ZUSTAND, 'bin'), path.dirname(DORT_ZUSTAND), '~/.ssh', '~/.ssh/unter']) {
    await assert.rejects(ferne.projektAufnehmen('dort', gesperrt), /nicht als Projekt/, gesperrt)
  }
  // Schon hier abgewiesen: nur absolute Pfade oder ~/, keine Steuerzeichen.
  for (const form of ['relativ', '', 'x\ny', '~nutzer/x']) await assert.rejects(ferne.projektAufnehmen('dort', form), /absoluten Pfad/, JSON.stringify(form))
  // Auch direkt über die Verbindung gilt die strenge Fassung des Kerns dort, nicht die des Fensters.
  await assert.rejects(ferne.ruf('dort', 'projektHinzufuegen', [DORT]), /nicht als Projekt/)
  assert.ok(!(await ferne.ruf('dort', 'projekte') as { pfad: string }[]).some((x) => x.pfad === DORT))
  await ferne.trennen('dort', { stoppen: true })
})
