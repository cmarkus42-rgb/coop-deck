// Gegen einen anderen Stand des Decks (R-75): Läuft nur, wenn `COOP_DECK_GEGENSTELLE` auf einen Quellbaum eines anderen
// Stands zeigt (etwa `git archive <commit>` in einen Ordner), sonst übersprungen. Vor einem Release gegen den vorigen
// Stand laufen lassen: so zeigt sich, ob Rechner mit beiden Ständen einander erreichen, bevor alle neu gebaut sind.
//
//   git archive <voriger-commit> | tar -x -C /tmp/gegenstelle
//   COOP_DECK_GEGENSTELLE=/tmp/gegenstelle node --test --import tsx test/fern-gegenstelle.test.ts
//
// In beide Richtungen: dieser Stand hier, der andere dort (bedienbar: Projekt, Session, Eingabe, Ausgabe), und der
// andere hier, dieser dort. Ein Stand vor R-75 vergleicht selbst noch genau die Fassung und lehnt dann ab; das wird
// festgehalten, nicht als Fehler gewertet.
// Dazu: kennt der Stand dort den Wechsel der Heimat nicht (vor R-72), wird mit ihm nichts ausgelöst und nichts abgeglichen.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync } from 'child_process'

const ANDERS = process.env.COOP_DECK_GEGENSTELLE ? path.resolve(process.env.COOP_DECK_GEGENSTELLE) : ''
const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()
const skip = !ANDERS ? 'COOP_DECK_GEGENSTELLE nicht gesetzt' : ohneTmux ? 'ohne tmux' : false

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-gegenstelle-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'hier')
process.env.COOP_DECK_SOCKET = `coopdeck-gg-hier-${process.pid}`
const WURZEL = path.resolve(__dirname, '..')
const KONFIG = path.join(tmp, 'ziele.json')
process.env.COOP_DECK_SSH = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
process.env.ATTRAPPE = KONFIG
process.env.ATTRAPPE_LOG = path.join(tmp, 'ssh.log')

const FASSUNG_DIESER = '0.0.5+aaaaaa1111'
const FASSUNG_ANDERER = '0.0.4+bbbbbb2222'
const zustandIn = (heim: string) => (process.platform === 'darwin' ? path.join(heim, 'Library', 'Application Support', 'coop-deck') : path.join(heim, '.local', 'share', 'coop-deck'))

/** Ein Deck dort aus einem Quellbaum: `dist/` verweist auf dessen Quellen, wie in den anderen Zwei-Kern-Tests. */
function deckAus(quelle: string, ordner: string): string {
  fs.mkdirSync(path.join(ordner, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(ordner, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(ordner, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(quelle, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(ordner, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(quelle, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'anleitung']) fs.symlinkSync(path.join(quelle, n), path.join(ordner, n))
  fs.symlinkSync(path.join(WURZEL, 'node_modules'), path.join(ordner, 'node_modules'))
  return ordner
}

function umgebung(deck: string, socket: string, fassung: string): Record<string, string> {
  return {
    PATH: [path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SOCKET: socket, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: deck, COOP_DECK_FASSUNG: fassung,
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
  }
}

const SOCKETS = [`coopdeck-gg-a-${process.pid}`, `coopdeck-gg-b-${process.pid}`]
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 20000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (was()) return; await warte(50) }
  assert.fail(`${wofuer} nicht erreicht`)
}

interface FernrechnerArt {
  neu(ziel: string, o: { deck?: string; name?: string }): unknown
  verbinden(name: string): Promise<{ zustand: string; grund?: string; meldung?: string; fassung?: { hier: string; dort: string } }>
  ruf(name: string, methode: string, args?: unknown[]): Promise<unknown>
  terminal(name: string, sid: string, an: boolean): void
  abo(an: boolean): void
  on(e: string, f: (...a: unknown[]) => void): void
  trennen(name: string, o: { stoppen?: boolean }): Promise<unknown>
  stop(): void
}
const offen: FernrechnerArt[] = []

before(() => {
  if (skip) return
  const dieser = deckAus(WURZEL, path.join(tmp, 'deck-dieser'))
  const anderer = deckAus(ANDERS, path.join(tmp, 'deck-anderer'))
  for (const h of ['a', 'b']) fs.mkdirSync(path.join(tmp, h, 'projekt'), { recursive: true })
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: {
    'probe@anderer': { home: path.join(tmp, 'a'), env: umgebung(anderer, SOCKETS[0], FASSUNG_ANDERER) },
    'probe@dieser': { home: path.join(tmp, 'b'), env: umgebung(dieser, SOCKETS[1], FASSUNG_DIESER) },
  } }))
})

after(async () => {
  for (const f of offen) f.stop()
  for (const h of ['a', 'b']) { try { process.kill(JSON.parse(fs.readFileSync(path.join(zustandIn(path.join(tmp, h)), 'oberflaeche-zugang.json'), 'utf-8')).pid, 'SIGTERM') } catch { /* keiner */ } }
  const log = process.env.ATTRAPPE_LOG!
  for (const z of fs.existsSync(log) ? fs.readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean) : []) {
    const { pid, argv } = JSON.parse(z) as { pid: number; argv: string[] }
    if (argv.includes('-L')) { try { process.kill(pid, 'SIGKILL') } catch { /* schon weg */ } }
  }
  for (const s of SOCKETS) { try { execFileSync('tmux', ['-L', s, 'kill-server'], { stdio: 'ignore' }) } catch { /* keiner */ } }
  await warte(300)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Dieser Stand hier, der andere dort: verbunden und bedienbar (Projekt, Session, Eingabe, Ausgabe)', { skip, timeout: 120000 }, async () => {
  const { Fernrechner } = await import('../src/core/fern')
  const ferne = new Fernrechner({ eigeneKennung: () => 'e'.repeat(32), fassung: FASSUNG_DIESER, zeiten: { ersteMs: 200, maxMs: 2000, pulsMs: 500, stilleMs: 5000, schrittMs: 20000 } }) as unknown as FernrechnerArt
  offen.push(ferne)
  ferne.neu('probe@anderer', { deck: path.join(tmp, 'deck-anderer'), name: 'anderer' })
  const l = await ferne.verbinden('anderer')
  console.log(`# hier ${FASSUNG_DIESER} → dort ${FASSUNG_ANDERER}: ${l.zustand}${l.meldung ? ` (${l.meldung})` : ''}`)
  assert.equal(l.zustand, 'verbunden', String(l.meldung))
  assert.deepEqual(l.fassung, { hier: FASSUNG_DIESER, dort: FASSUNG_ANDERER })
  const p = await ferne.ruf('anderer', 'projektHinzufuegen', [path.join(tmp, 'a', 'projekt')]) as { id: string }
  assert.ok(p.id)
  const ausgabe: string[] = []
  ferne.on('ereignis', (_name, ereignis, args) => { if (ereignis === 'ausgabe') ausgabe.push(String((args as unknown[])[1])) })
  ferne.abo(true)
  const s = await ferne.ruf('anderer', 'sitzungStarten', [{ projektId: p.id, art: 'terminal', titel: 'Probe' }]) as { id: string }
  ferne.terminal('anderer', s.id, true)
  await ferne.ruf('anderer', 'verbinden', [s.id, 80, 24])
  await warte(800)
  await ferne.ruf('anderer', 'eingabe', [s.id, 'echo gegen-$((6*7))\r']).catch(() => undefined)
  await bis(() => ausgabe.join('').includes('gegen-42'), 15000, 'Ausgabe der Session dort')
  await ferne.ruf('anderer', 'sitzungBeenden', [s.id])
  await ferne.trennen('anderer', { stoppen: true })
})

test('Der andere Stand hier, dieser dort: verbunden, oder (vor R-75) abgelehnt wegen anderer Fassung', { skip, timeout: 120000 }, async () => {
  const vorR75 = !fs.existsSync(path.join(ANDERS, 'src', 'core', 'fern', 'protokoll.ts'))
  const { Fernrechner } = await import(path.join(ANDERS, 'src', 'core', 'fern', 'index.ts')) as { Fernrechner: new (o: object) => FernrechnerArt }
  const ferne = new Fernrechner({ eigeneKennung: () => 'd'.repeat(32), fassung: FASSUNG_ANDERER, zeiten: { ersteMs: 200, maxMs: 2000, pulsMs: 500, stilleMs: 5000, schrittMs: 20000 } })
  offen.push(ferne)
  ferne.neu('probe@dieser', { deck: path.join(tmp, 'deck-dieser'), name: 'dieser' })
  const l = await ferne.verbinden('dieser')
  console.log(`# hier ${FASSUNG_ANDERER} → dort ${FASSUNG_DIESER}: ${l.zustand}${l.meldung ? ` (${l.meldung})` : ''}`)
  if (vorR75) {
    // Der Stand vor R-75 vergleicht die Fassung selbst, bevor er einen Tunnel baut: von dieser Seite aus nicht zu ändern.
    assert.equal(l.zustand, 'gestoert')
    assert.equal(l.grund, 'fassung')
  } else {
    assert.equal(l.zustand, 'verbunden', String(l.meldung))
    assert.ok(Array.isArray(await ferne.ruf('dieser', 'projekte')))
  }
  await ferne.trennen('dieser', { stoppen: true })
})

test('Dieser Stand hier, der andere dort: kennt er den Wechsel der Heimat nicht (vor R-72), bleibt alles ruhig', { skip, timeout: 120000 }, async () => {
  const { Deck } = await import('../src/core/deck')
  const { Fernrechner } = await import('../src/core/fern')
  const { Wechselfahrer, WECHSEL_FERN } = await import('../src/core/fern/wechsel')
  const { rechner } = await import('../src/core/rechner')
  const deck = new Deck()
  const ferne = new Fernrechner({ eigeneKennung: () => rechner().kennung, fassung: FASSUNG_DIESER, zeiten: { ersteMs: 200, maxMs: 2000, pulsMs: 500, stilleMs: 5000, schrittMs: 20000 } })
  offen.push(ferne as unknown as FernrechnerArt)
  const w = new Wechselfahrer(deck, ferne, 1e9)
  ferne.neu('probe@anderer', { deck: path.join(tmp, 'deck-anderer'), name: 'vorher' })
  const l = await ferne.verbinden('vorher')
  assert.equal(l.zustand, 'verbunden', String(l.meldung))
  const kenntWechsel = !WECHSEL_FERN.some((m) => l.fehlt?.methoden.includes(m))
  console.log(`# dort ${FASSUNG_ANDERER}: ${kenntWechsel ? 'kennt den Wechsel' : `fehlt ${l.fehlt?.methoden.join(', ')}`}`)
  if (kenntWechsel) return
  assert.equal(w.kann('vorher'), false)
  // Ein Projekt hier und eins dort, beide mit Kennung.
  const hier = path.join(tmp, 'hier-projekt')
  fs.mkdirSync(path.join(hier, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(hier, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'hier-1234', name: 'Hier' }))
  const p = deck.projekte.hinzufuegen(hier)!
  const dort = path.join(tmp, 'a', 'wechsel-dort')
  fs.mkdirSync(path.join(dort, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(dort, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'dort-1234', name: 'Dort' }))
  await ferne.ruf('vorher', 'projektHinzufuegen', [dort])
  const eingangDort = (await ferne.ruf('vorher', 'eingang') as unknown[]).length

  await w.abgleichen('vorher')
  await assert.rejects(w.starten({ projekte: [p.kennung!], nach: 'vorher' }), /vorher kann das noch nicht/)
  assert.match(await w.starten({ projekte: ['dort-1234'], nach: 'hier', ziel: path.join(tmp, 'geholt') }), /vorher kann das noch nicht/)
  assert.deepEqual(deck.wechsel.liste(), [])
  assert.equal(deck.heimatSperre(p), null)
  assert.ok(!fs.existsSync(path.join(tmp, 'geholt')))
  assert.equal((await w.optionen({ pid: p.id })).rechner[0].kann, false)
  // Die Verbindung steht weiter und ist bedienbar; dort und hier steht nichts Neues im Eingang.
  await warte(1500)
  assert.equal(ferne.lage().find((x) => x.name === 'vorher')!.zustand, 'verbunden')
  assert.ok(Array.isArray(await ferne.ruf('vorher', 'projekte')))
  assert.equal((await ferne.ruf('vorher', 'eingang') as unknown[]).length, eingangDort)
  assert.deepEqual(deck.eingang(), [])
  await ferne.trennen('vorher', { stoppen: true })
})
