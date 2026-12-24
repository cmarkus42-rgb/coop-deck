// Aktualisierung mit zwei echten Kernen (R-99): B (hier) hat A (dort, SSH-Attrappe wie in wechsel-zwei.test.ts) als
// Quelle. A läuft auf einem neueren Commit; B sieht nach, holt das Bündel über die Fernverbindung, baut mit der
// Bau-Attrappe (test/hilfen/bau-attrappe.mjs) und meldet „Neue Fassung bereit“. Getauscht wird hier nicht: Der Kern läuft
// unter Node und hat kein Bündel einer App; den Tausch prüft aktualisierung.test.ts mit nachgestellten Bündeln.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-akt2-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'test')
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const BAU = path.join(WURZEL, 'test', 'hilfen', 'bau-attrappe.mjs')
const KONFIG = path.join(tmp, 'ziele.json')
const HIER = path.join(tmp, 'h')
const HIER_ZUSTAND = path.join(HIER, 'z')
const DORT = path.join(tmp, 'd')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck')
const SOCKET_HIER = `coopdeck-akt2-h-${process.pid}`
const SOCKET_DORT = `coopdeck-akt2-d-${process.pid}`
const QUELLE = path.join(DORT, 'quelltext')
const ZIEL = path.join(HIER, 'quelltext')

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()
// Gebaut wird nur unter macOS (die App ist eine für macOS).
const ueberspringen = ohneTmux || process.platform !== 'darwin'

type Kv = typeof import('../src/ui/kern')
let kv: Kv
let kernHier: ChildProcess | null = null
let alt = '', neu = ''

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean | Promise<boolean>, ms = 30000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 100) { if (await was()) return; await warte(100) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const json = <T>(f: string) => JSON.parse(fs.readFileSync(f, 'utf-8')) as T
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'probe', GIT_AUTHOR_EMAIL: 'probe@beispiel.invalid', GIT_COMMITTER_NAME: 'probe', GIT_COMMITTER_EMAIL: 'probe@beispiel.invalid' } }).trim()

function umgebung(extra: Record<string, string>): Record<string, string> {
  return {
    PATH: [path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: DECK, COOP_DECK_BAU: BAU,
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
    ...extra,
  }
}

async function coop(zustand: string, argv: string[]): Promise<{ code: number; aus: string }> {
  const v = json<{ port: number; token: string }>(path.join(zustand, 'verbindung.json'))
  const r = await fetch(`http://127.0.0.1:${v.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': v.token }, body: JSON.stringify({ argv }) })
  return await r.json() as { code: number; aus: string }
}

before(async () => {
  kv = await import('../src/ui/kern')
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  // Quelltext: A hat zwei Stände, B nur den ersten.
  fs.mkdirSync(QUELLE, { recursive: true })
  git(QUELLE, 'init', '-q', '-b', 'main')
  fs.writeFileSync(path.join(QUELLE, 'package-lock.json'), '{}\n')
  fs.writeFileSync(path.join(QUELLE, 'inhalt.txt'), 'eins\n')
  git(QUELLE, 'add', '.'); git(QUELLE, 'commit', '-q', '-m', 'eins')
  alt = git(QUELLE, 'rev-parse', 'HEAD')
  fs.mkdirSync(HIER, { recursive: true })
  git(HIER, 'clone', '-q', QUELLE, ZIEL)
  fs.mkdirSync(path.join(ZIEL, 'node_modules'))
  fs.writeFileSync(path.join(QUELLE, 'inhalt.txt'), 'zwei\n')
  git(QUELLE, 'commit', '-q', '-am', 'zwei')
  neu = git(QUELLE, 'rev-parse', 'HEAD')
  // Die Verbindung zu A trennt sich vom Netz: A kennt B nicht, B sieht A über die SSH-Attrappe.
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: { 'probe@dort': { home: DORT, env: umgebung({ COOP_DECK_SOCKET: SOCKET_DORT, COOP_DECK_HERKUNFT: neu }) } } }))
  if (ueberspringen) return
  fs.mkdirSync(HIER_ZUSTAND, { recursive: true })
  kernHier = spawn(process.execPath, [path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js')], {
    stdio: 'ignore',
    env: umgebung({ HOME: HIER, COOP_DECK_HOME: HIER_ZUSTAND, COOP_DECK_SOCKET: SOCKET_HIER, COOP_DECK_SSH: ATTRAPPE, ATTRAPPE: KONFIG, COOP_DECK_HERKUNFT: alt }),
  })
  await bis(() => fs.existsSync(path.join(HIER_ZUSTAND, 'oberflaeche-zugang.json')), 30000, 'Kern hier bereit')
})

after(async () => {
  try { process.kill(json<{ pid: number }>(path.join(DORT_ZUSTAND, 'oberflaeche-zugang.json')).pid, 'SIGTERM') } catch { /* keiner */ }
  kernHier?.kill('SIGTERM')
  await warte(500)
  for (const s of [SOCKET_HIER, SOCKET_DORT]) { try { execFileSync('tmux', ['-L', s, 'kill-server'], { stdio: 'ignore' }) } catch { /* keiner */ } }
  fs.rmSync(tmp, { recursive: true, force: true })
})

type Lage = { hier: { commit: string | null }; sicht?: { art: string; text: string; commit?: string }; bereit?: { commit: string; version?: string }; fehler?: { schritt: string; text: string }; arbeit: string }

test('Aktualisierung zwischen zwei Kernen: B sieht den Stand von A, holt ihn, baut genau ihn, meldet bereit', { skip: ueberspringen, timeout: 180000 }, async () => {
  const za = json<{ port: number; schluessel: string; commit?: string }>(path.join(HIER_ZUSTAND, 'oberflaeche-zugang.json'))
  assert.equal(za.commit, alt, 'der Zugang nennt den Commit der laufenden App')
  const ui = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${za.port}/kern`, schluessel: za.schluessel }))
  const ereignisse: Lage[] = []
  ui.bei((name, ...a) => { if (name === 'aktualisierung') ereignisse.push(a[0] as Lage) })
  ui.start()
  let b: InstanceType<Kv['KernVerbindung']> | null = null
  try {
    await ui.ruf('rechnerNeu', 'probe@dort', { deck: DECK })
    const l = await ui.ruf<{ zustand: string; meldung?: string }>('rechnerVerbinden', 'dort')
    assert.equal(l.zustand, 'verbunden', String(l.meldung))
    const zb = json<{ port: number; schluessel: string }>(path.join(DORT_ZUSTAND, 'oberflaeche-zugang.json'))
    b = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${zb.port}/kern`, schluessel: zb.schluessel }))
    b.start()
    await b.ruf('nurAufrufe')

    // Ohne Ordner des Quelltexts gibt A nichts heraus.
    // Die Wahl im Fenster bindet die Quelle an die Kennung, die A beim Verbinden nachgewiesen hat.
    const gewaehlt = await ui.ruf<{ bindung?: { gebunden?: string; passt: boolean } }>('aktualisierungEinstellen', { quelle: 'rechner', rechner: 'dort', ordner: ZIEL })
    assert.equal(gewaehlt.bindung?.passt, true)
    assert.match(gewaehlt.bindung?.gebunden ?? '', /^[a-f0-9]{8}…$/)
    let s = await ui.ruf<Lage['sicht']>('aktualisierungSehen')
    assert.equal(s!.art, 'nichtUebertragbar', s!.text)
    assert.match(s!.text, /gibt seinen Quelltext nicht heraus/)
    // Der Ordner dort ist eine Einstellung im Fenster dort (hier über die Verbindung zur Oberfläche von A gesetzt).
    await b.ruf('aktualisierungEinstellen', { ordner: QUELLE })
    s = await ui.ruf<Lage['sicht']>('aktualisierungSehen')
    assert.equal(s!.art, 'neu', s!.text)
    assert.equal(s!.commit, neu)
    // Was A an Aktualisierung kann, kann B über die Verbindung nicht einstellen oder auslösen.
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'aktualisierungEinstellen', [{ ordner: '/' }]), /nicht freigegeben/)
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'aktualisierungHolen', []), /nicht freigegeben/)

    // Holen und bauen, wie mit dem Knopf (oder `coop aktualisierung holen`).
    const r = await coop(HIER_ZUSTAND, ['aktualisierung', 'holen'])
    assert.equal(r.code, 0, r.aus)
    assert.match(r.aus, /Neue Fassung bereit/, r.aus)
    const lage = await ui.ruf<Lage>('aktualisierungLage')
    assert.equal(lage.bereit?.commit, neu)
    assert.equal(lage.bereit?.version, '0.0.8')
    assert.equal(lage.fehler, undefined)
    assert.equal(git(ZIEL, 'rev-parse', 'refs/coop-deck/quelle'), neu)
    assert.equal(git(ZIEL, 'rev-parse', 'HEAD'), alt, 'der Ordner hier steht wieder wie vorher')
    await bis(() => ereignisse.some((e) => e.bereit?.commit === neu), 5000, 'Ereignis an die Oberfläche')
    // Tauschen geht nur aus der gebauten App; hier läuft der Kern unter Node.
    assert.match(await ui.ruf<string>('aktualisierungTauschen'), /nur aus der gebauten App|nur in der gebauten App/)
    assert.match((await coop(HIER_ZUSTAND, ['aktualisierung', 'stand'])).aus, new RegExp(`gebaut aus ${alt.slice(0, 12)}`))
    // Hier bleibt vom Bündel nichts liegen; dort höchstens das eine, bis eine Minute nach dem letzten Block (falls der
    // letzte Block noch einmal verlangt wird) oder bis zum nächsten Start des Kerns.
    assert.ok(!fs.existsSync(path.join(HIER_ZUSTAND, 'aktualisierung', 'quelle.bundle')))
    const ausgabe = path.join(DORT_ZUSTAND, 'aktualisierung', 'ausgabe')
    assert.ok(!fs.existsSync(ausgabe) || fs.readdirSync(ausgabe).length <= 1)
  } finally {
    b?.stop()
    ui.stop()
  }
})
