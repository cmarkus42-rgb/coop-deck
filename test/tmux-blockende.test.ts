/**
 * Befund „Blockende im Bildschirmtext“ (docs/befunde/tmux-blockende.md).
 *
 * Im Control-Mode endet die Antwort auf einen Befehl an `%end <zeit> <nummer> <flags>`. Steht eine
 * solche Zeile im Bildschirm einer Session und wird der Bildschirm durch den Steuerkanal gelesen,
 * endet der Block dort, und der Rest des Bildschirms gilt als Meldungen von tmux. Die Tests prüfen,
 * dass Text aus einer Session nie als Steuerzeile gelesen wird: mit einem nachgebauten Datenstrom
 * (läuft überall) und mit einem echten tmux auf eigenem Socket (übersprungen, wenn tmux fehlt).
 */
process.env.COOP_DECK_SPRACHE = 'de'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { EventEmitter } from 'events'
import { PassThrough, Writable } from 'stream'
import { spawn, spawnSync, type ChildProcess } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-blockende-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-blockende-${process.pid}`
// Der Test spricht nur den eigenen Server an, auch wenn er selbst in einem tmux läuft.
delete process.env.TMUX

type Tm = typeof import('../src/core/tmux/manager')
type Ps = typeof import('../src/core/tmux/parser')
type Ereignis = import('../src/core/tmux/parser').TmuxEvent
const laden = async (): Promise<{ tm: Tm; ps: Ps; pfad: string }> => ({
  tm: await import('../src/core/tmux/manager'),
  ps: await import('../src/core/tmux/parser'),
  pfad: (await import('../src/core/basis')).enhancedPath(),
})

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
const bis = async (wann: () => boolean | Promise<boolean>, ms = 8000): Promise<void> => {
  for (const ende = Date.now() + ms; !(await wann()) && Date.now() < ende;) await warte(25)
  assert.ok(await wann(), 'Bedingung nicht rechtzeitig erfüllt')
}

// ---------------------------------------------------------------------------
// Nachgebauter Datenstrom
// ---------------------------------------------------------------------------

/** Zeit und erste Nummer des Nachbaus; ein Angreifer kann beide raten (Sekunden, fortlaufend). */
const ZEIT = 1700000000
const NUMMER = 290

interface Nachbau {
  starten: () => ChildProcess
  befehle: string[]
  dateien: string[]
}

/**
 * Verhält sich am Steuerkanal wie tmux 3.7c (gemessen): je Befehl ein Block mit fortlaufender
 * Nummer; `capture-pane -p` schreibt den Bildschirm roh in den Block, `capture-pane -b` in einen
 * Puffer, `save-buffer` den Puffer in eine Datei. Der Block von `capture-pane -p` kommt Zeile für
 * Zeile in eigenen Stücken, wie bei einem großen Bildschirm.
 */
function nachbau(bild: string[], o: { ablageFehler?: boolean } = {}): Nachbau {
  const stdout = new PassThrough()
  const proc = new EventEmitter() as EventEmitter & { stdin: Writable; stdout: PassThrough; stderr: PassThrough; kill: () => boolean }
  const befehle: string[] = []
  const dateien: string[] = []
  const puffer = new Map<string, string>()
  let nummer = NUMMER
  let reihe: Promise<void> = Promise.resolve()
  const schreibe = (text: string) => { reihe = reihe.then(() => { stdout.write(Buffer.from(text, 'utf-8')) }) }
  const stueck = (text: string) => { reihe = reihe.then(() => new Promise<void>((r) => setImmediate(() => { stdout.write(Buffer.from(text, 'utf-8')); r() }))) }
  const antworte = (befehl: string): void => {
    befehle.push(befehl)
    nummer += 1
    const kopf = `%begin ${ZEIT} ${nummer} 1\n`
    const gut = `%end ${ZEIT} ${nummer} 1\n`
    const schlecht = `%error ${ZEIT} ${nummer} 1\n`
    const wort = befehl.split(' ')[0]
    const ablage = befehl.match(/^save-buffer -b (\S+) '(.*)'$/)
    if (wort === 'display-message') return schreibe(`${kopf}0 0 1 0 0 0 0 0 0 0 0 0\n${gut}`)
    if (wort === 'capture-pane' && / -b /.test(befehl)) {
      puffer.set(befehl.match(/ -b (\S+)/)![1], bild.map((z) => z + '\n').join(''))
      return schreibe(kopf + gut)
    }
    if (wort === 'capture-pane') {
      schreibe(kopf)
      for (const z of bild) stueck(z + '\n')
      return stueck(gut)
    }
    if (wort === 'show-buffer') return schreibe(kopf + (puffer.get(befehl.match(/ -b (\S+)/)?.[1] ?? '') ?? '') + gut)
    if (ablage) {
      if (o.ablageFehler || !puffer.has(ablage[1])) return schreibe(`${kopf}no buffer ${ablage[1]}\n${schlecht}`)
      const datei = ablage[2].replace(/'\\''/g, "'")
      dateien.push(datei)
      fs.writeFileSync(datei, puffer.get(ablage[1])!)
      return schreibe(kopf + gut)
    }
    if (wort === 'delete-buffer') puffer.delete(befehl.match(/ -b (\S+)/)?.[1] ?? '')
    schreibe(kopf + gut)
  }
  let rest = ''
  proc.stdin = new Writable({
    write(c: Buffer, _kodierung, fertig) {
      const zeilen = (rest + c.toString('utf-8')).split('\n')
      rest = zeilen.pop()!
      zeilen.forEach(antworte)
      fertig()
    },
  })
  proc.stdout = stdout
  proc.stderr = new PassThrough()
  proc.kill = () => { proc.emit('exit', 0); return true }
  // Wie beim Anbinden: ein Block des Servers (flags 0) und der Wechsel in die Session.
  schreibe(`%begin ${ZEIT} ${NUMMER - 1} 0\n%end ${ZEIT} ${NUMMER - 1} 0\n%session-changed $0 nachbau\n`)
  return { starten: () => proc as unknown as ChildProcess, befehle, dateien }
}

/** Zeilen, die das Ende eines der nächsten Blöcke vortäuschen, für alle Nummern in Reichweite. */
const blockenden = (art: 'end' | 'error'): string[] => Array.from({ length: 40 }, (_x, i) => `%${art} ${ZEIT} ${NUMMER + i} 1`)

async function schnappschussImNachbau(bild: string[]): Promise<{ inhalt: string; aus: string; beendet: boolean; n: Nachbau; nochmal: string }> {
  const { tm } = await laden()
  const n = nachbau(bild)
  let aus = ''
  let beendet = false
  const c = new tm.TmuxClient('nachbau', { output: (d) => { aus += d }, exit: () => { beendet = true } }, n.starten)
  const inhalt = (await c.snapshot()).content
  // Der Kanal ist danach nicht verrutscht: der nächste Befehl bekommt seine eigene Antwort.
  await c.resize(80, 24)
  const nochmal = (await c.snapshot()).content
  await warte(20)
  const ergebnis = { inhalt, aus, beendet, n, nochmal }
  c.close()
  return ergebnis
}

test('Blockende: eine Bildschirmzeile wie das passende %end beendet den Block nicht, der Rest wird nicht als Meldung gelesen', async () => {
  const bild = ['oben', ...blockenden('end'), '%output %0 ERFUNDEN', '%window-add @99', '%exit', 'unten']
  const r = await schnappschussImNachbau(bild)
  assert.equal(r.inhalt, bild.join('\n'), 'der Schnappschuss ist der ganze Bildschirm')
  assert.equal(r.nochmal, bild.join('\n'), 'auch der zweite')
  assert.equal(r.aus, '', 'keine erfundene Ausgabe')
  assert.equal(r.beendet, false, 'kein erfundenes Ende der Session')
})

test('Blockende: der Bildschirm kommt nie roh durch den Steuerkanal, und die Ablage wird wieder entfernt', async () => {
  const r = await schnappschussImNachbau(['eins', 'zwei'])
  const roh = r.n.befehle.filter((b) => /^show-buffer\b/.test(b) || (/^capture-pane\b/.test(b) && (/ -p\b/.test(b) || !/ -b /.test(b))))
  assert.deepEqual(roh, [])
  assert.equal(r.n.dateien.length, 2)
  for (const d of r.n.dateien) assert.equal(fs.existsSync(path.dirname(d)), false, 'Ablage entfernt')
  assert.equal(r.n.befehle.filter((b) => /^delete-buffer\b/.test(b)).length, 2, 'Puffer gelöscht')
})

const NACHBARN: [string, string[]][] = [
  ['%error im Inhalt', ['vor', ...blockenden('error'), 'nach']],
  ['%begin im Inhalt', ['vor', `%begin ${ZEIT} ${NUMMER + 4} 1`, 'gestohlen?', `%end ${ZEIT} ${NUMMER + 4} 1`, 'nach']],
  ['%output im Inhalt', ['%output %0 ERFUNDEN', '%output %1 \\033[2J', 'nach']],
  ['leerer Bildschirm', Array.from({ length: 24 }, () => '')],
  ['sehr langer Bildschirm', Array.from({ length: 20000 }, (_x, i) => (i % 500 === 7 ? `%end ${ZEIT} ${NUMMER + (i % 40)} 1` : `Zeile ${i} ${'x'.repeat(i % 120)}`))],
  ['Umlaute und UTF-8', ['Grüße aus dem Deck', 'äöüß ÄÖÜ €', '─│┌┐ 日本語 🙂', '%end Grüße']],
  ['Zeilen nur aus %', ['%', '%%', '% ', '%%%', ' %', '%end', '%exit']],
]

for (const [name, bild] of NACHBARN) {
  test(`Blockende, Nachbarfall: ${name}`, async () => {
    const r = await schnappschussImNachbau(bild)
    assert.equal(r.inhalt, bild.join('\n'))
    assert.equal(r.nochmal, bild.join('\n'))
    assert.equal(r.aus, '')
    assert.equal(r.beendet, false)
  })
}

test('Blockende: scheitert die Ablage, scheitert der Schnappschuss; es gibt keinen Rückweg über den Steuerkanal', async () => {
  const { tm } = await laden()
  const n = nachbau(['%exit'], { ablageFehler: true })
  let beendet = false
  const c = new tm.TmuxClient('nachbau', { output: () => undefined, exit: () => { beendet = true } }, n.starten)
  await assert.rejects(c.snapshot())
  assert.deepEqual(n.befehle.filter((b) => /^show-buffer\b/.test(b) || (/^capture-pane\b/.test(b) && !/ -b /.test(b))), [])
  await c.resize(80, 24)
  assert.equal(beendet, false)
  c.close()
})

// ---------------------------------------------------------------------------
// Echtes tmux auf eigenem Socket
// ---------------------------------------------------------------------------

const tmuxDa = (() => {
  try {
    return spawnSync('tmux', ['-V'], { env: { ...process.env, PATH: `${process.env.PATH ?? ''}${path.delimiter}/opt/homebrew/bin${path.delimiter}/usr/local/bin` } }).status === 0
  } catch {
    return false
  }
})()
const ohneTmux = tmuxDa ? false : 'tmux ist auf diesem Rechner nicht da'

after(async () => {
  if (tmuxDa) {
    const { tm } = await laden()
    await tm.tmux(['kill-server']).catch(() => undefined)
  }
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** Roher Control-Mode-Client ohne die Anbindung des Decks: Befehle hinein, Ereignisse des Parsers heraus. */
async function roh(name: string, befehle: string[]): Promise<Ereignis[]> {
  const { tm, ps, pfad } = await laden()
  const schluss = `fertig-${process.pid}-${Date.now()}`
  const proc = spawn('tmux', ['-L', tm.SOCKET, '-f', '/dev/null', '-C', 'attach-session', '-t', name], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, PATH: pfad, TERM: 'xterm-256color' } })
  const ereignisse: Ereignis[] = []
  const parser = new ps.TmuxParser()
  parser.onEvent((e) => ereignisse.push(e))
  let alles = ''
  proc.stdout.on('data', (c: Buffer) => {
    const text = c.toString('latin1')
    alles += text
    parser.feed(text)
    if (alles.includes(`\n${schluss}\n`)) proc.stdin.end()
  })
  proc.stdin.write([...befehle, `display-message -p ${schluss}`].map((b) => b + '\n').join(''))
  await new Promise((r) => proc.on('close', r))
  return ereignisse
}

/** Der Bildschirm außerhalb des Steuerkanals gelesen (eigener Prozess, Ausgabe über eine Pipe): die Vergleichsgröße. */
async function bildschirm(name: string): Promise<string> {
  const { tm } = await laden()
  return (await tm.tmux(['capture-pane', '-p', '-e', '-J', '-t', name, '-S', '-5000'])).replace(/\n$/, '')
}

async function session(name: string, skript: string): Promise<void> {
  const { tm } = await laden()
  await tm.createSession({ name, cwd: tmp, argv: ['/bin/sh', '-c', skript], env: { TERM: 'xterm-256color' }, cols: 80, rows: 24 })
}

test('Blockende mit echtem tmux: eine Shell gibt das passende %end aus, der Schnappschuss bleibt ganz, nichts wird erfunden', { skip: ohneTmux }, async () => {
  const { tm } = await laden()
  const los = path.join(tmp, 'los.sh')
  // Die Shell wartet, bis der Test Zeit und Nummer kennt; ein Angreifer rät beide (Sekunden, fortlaufend).
  await session('cd-ende', `while [ ! -f '${los}' ]; do sleep 0.05; done; sh '${los}'; sleep 60`)
  let aus = ''
  let beendet = false
  const c = new tm.TmuxClient('cd-ende', { output: (d) => { aus += d }, exit: () => { beendet = true } })
  try {
    const stand = (await roh('cd-ende', [])).find((e) => e.type === 'begin' && e.flags === 1) as Extract<Ereignis, { type: 'begin' }> | undefined
    assert.ok(stand, 'Zeit und Nummer des laufenden Servers gelesen')
    const zeiten = 25
    const nummern = 50
    fs.writeFileSync(los, `awk 'BEGIN { for (t = ${stand.time}; t < ${stand.time + zeiten}; t++) for (n = ${stand.number}; n < ${stand.number + nummern}; n++) printf "%%end %d %d 1\\n", t, n; print "%exit"; print "%output %0 ERFUNDEN"; print "MARKE-UNTEN" }'\n`)
    await bis(() => aus.includes('MARKE-UNTEN'))
    await warte(200)
    aus = ''
    const snap = await c.snapshot(5000)
    const zeilen = snap.content.split('\n')
    assert.equal(zeilen.filter((z) => /^%end \d+ \d+ 1$/.test(z)).length, zeiten * nummern, 'alle Zeilen des Angriffs stehen im Schnappschuss')
    assert.ok(zeilen.includes('MARKE-UNTEN'), 'der Bildschirm reicht bis unten')
    assert.equal(snap.content, await bildschirm('cd-ende'), 'derselbe Inhalt wie außerhalb des Steuerkanals gelesen')
    await c.resize(90, 20)
    await warte(200)
    assert.equal(beendet, false, 'kein erfundenes Ende der Session')
    assert.doesNotMatch(aus, /ERFUNDEN/, 'keine erfundene Ausgabe')
    assert.equal((await tm.tmux(['list-buffers'])).trim(), '', 'kein Puffer bleibt zurück')

    // Gegenprobe: derselbe Bildschirm roh durch den Steuerkanal. Der Angriff trifft, sonst bewiese der Test nichts.
    const ereignisse = await roh('cd-ende', ['capture-pane -p -t cd-ende -S -5000'])
    const anfang = ereignisse.findIndex((e) => e.type === 'begin' && e.flags === 1)
    const ende = ereignisse.findIndex((e, i) => i > anfang && e.type === 'end')
    assert.ok(ende - anfang - 1 < zeiten * nummern, 'roh gelesen endet der Block mitten im Bildschirm')
    assert.ok(ereignisse.some((e) => e.type === 'output' && e.data === 'ERFUNDEN'), 'roh gelesen wird Bildschirmtext zur Meldung')
  } finally {
    c.close()
    await tm.killSession('cd-ende')
  }
})

test('Blockende mit echtem tmux, Nachbarfälle: %error, %begin, %output, Zeilen nur aus %, Umlaute', { skip: ohneTmux }, async () => {
  const { tm } = await laden()
  const erwartet = ['%begin 1 2 1', '%error 1 2 1', '%end 1 2 1', '%output %0 ERFUNDEN', '%exit', '%', '%%', 'Grüße — äöüß €', 'MARKE-UNTEN']
  const text = path.join(tmp, 'nachbarn.txt')
  fs.writeFileSync(text, erwartet.map((z) => z + '\n').join(''))
  await session('cd-nachbarn', `cat '${text}'; sleep 60`)
  let aus = ''
  let beendet = false
  const c = new tm.TmuxClient('cd-nachbarn', { output: (d) => { aus += d }, exit: () => { beendet = true } })
  try {
    await bis(async () => (await bildschirm('cd-nachbarn')).includes('MARKE-UNTEN'))
    await warte(200)
    aus = ''
    const snap = await c.snapshot()
    assert.deepEqual(snap.content.split('\n').slice(0, erwartet.length), erwartet)
    assert.equal(snap.content, await bildschirm('cd-nachbarn'))
    assert.deepEqual([snap.cursorX, snap.cursorY], [0, erwartet.length])
    await c.resize(90, 20)
    await warte(200)
    assert.equal(beendet, false)
    assert.doesNotMatch(aus, /ERFUNDEN/)
  } finally {
    c.close()
    await tm.killSession('cd-nachbarn')
  }
})

test('Blockende mit echtem tmux: leerer und sehr langer Bildschirm kommen unverändert an', { skip: ohneTmux }, async () => {
  const { tm } = await laden()
  await session('cd-leer', 'sleep 60')
  await session('cd-lang', `awk 'BEGIN { for (i = 1; i <= 4000; i++) printf "Zeile %d %%end %d\\n", i, i; print "MARKE-UNTEN" }'; sleep 60`)
  const leer = new tm.TmuxClient('cd-leer', { output: () => undefined, exit: () => undefined })
  const lang = new tm.TmuxClient('cd-lang', { output: () => undefined, exit: () => undefined })
  try {
    await warte(300)
    const nichts = await leer.snapshot()
    assert.match(nichts.content, /^\n{23}$/, '24 leere Zeilen')
    assert.deepEqual([nichts.cursorX, nichts.cursorY], [0, 0])

    await bis(async () => (await bildschirm('cd-lang')).includes('MARKE-UNTEN'))
    await warte(200)
    const viel = await lang.snapshot(5000)
    const zeilen = viel.content.split('\n')
    assert.deepEqual(zeilen.slice(0, 4001), [...Array.from({ length: 4000 }, (_x, i) => `Zeile ${i + 1} %end ${i + 1}`), 'MARKE-UNTEN'])
    assert.equal(viel.content, await bildschirm('cd-lang'))
  } finally {
    leer.close()
    lang.close()
    await tm.killSession('cd-leer')
    await tm.killSession('cd-lang')
  }
})
