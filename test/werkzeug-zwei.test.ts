// Werkzeug mit Arbeiten auf zwei echten Kernen (R-74): A hier, B auf einer nachgestellten Gegenseite (SSH-Attrappe wie
// in heimat-zwei.test.ts). Dasselbe Werkzeug liegt auf beiden (abgeglichener Ordner, gleiche Kennungen). Belegt wird:
// Heimat je Arbeit über die Kennung der Arbeit, Sessions im Ordner der Arbeit an ihrer Heimat, das Werkzeug an beiden
// benutzbar, seine Entwicklungs-Heimat sperrt nur Weiterentwickeln, Dienste schalten je Rechner.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-werkzeug2-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'test')
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const KONFIG = path.join(tmp, 'ziele.json')
const HIER = path.join(tmp, 'h')
const HIER_ZUSTAND = path.join(HIER, 'z')
const DORT = path.join(tmp, 'd')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck')
const SOCKET_HIER = `coopdeck-werkzeug2-h-${process.pid}`
const SOCKET_DORT = `coopdeck-werkzeug2-d-${process.pid}`
const WZ_HIER = path.join(HIER, 'werkzeug')
const WZ_DORT = path.join(DORT, 'werkzeug')
const WZ = 'werkzeug-1234'
const ARBEIT_A = 'arbeit-a-1234'
const ARBEIT_B = 'arbeit-b-1234'

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Kv = typeof import('../src/ui/kern')
let kv: Kv
let kernHier: ChildProcess | null = null

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean | Promise<boolean>, ms = 20000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 100) { if (await was()) return; await warte(100) }
  assert.fail(`${wofuer} nicht erreicht`)
}
const json = <T>(f: string) => JSON.parse(fs.readFileSync(f, 'utf-8')) as T

function umgebung(extra: Record<string, string>): Record<string, string> {
  return {
    PATH: [path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: DECK,
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
    ...extra,
  }
}

/** Alle Dateien unter einem Ordner mit Größe und Änderungszeit. Gleich vorher und nachher: niemand hat geschrieben. */
function abbild(ordner: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      const st = fs.statSync(p)
      aus.push(`${path.relative(ordner, p)} ${st.isDirectory() ? 'd' : st.size} ${st.mtimeMs}`)
      if (st.isDirectory()) gehe(p)
    }
  }
  gehe(ordner)
  return aus.join('\n')
}

/** `coop` so, wie eine Session oder ein gewöhnliches Terminal es an den Kern schickt (über seinen Server). */
async function coop(zustand: string, argv: string[], projektPfad: string): Promise<{ code: number; aus: string }> {
  const v = json<{ port: number; token: string }>(path.join(zustand, 'verbindung.json'))
  const r = await fetch(`http://127.0.0.1:${v.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': v.token }, body: JSON.stringify({ argv, projektPfad }) })
  return await r.json() as { code: number; aus: string }
}

before(async () => {
  kv = await import('../src/ui/kern')
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  // Dasselbe Werkzeug auf beiden Rechnern, mit zwei Arbeiten (jede mit eigener Kennung) und einem Dienst.
  for (const w of [WZ_HIER, WZ_DORT]) {
    fs.mkdirSync(path.join(w, '.coop'), { recursive: true })
    fs.writeFileSync(path.join(w, '.coop', 'project.json'), JSON.stringify({ format: 1, id: WZ, name: 'Werkzeug', art: 'werkzeug', arbeiten: 'projekte/*', dienste: [{ name: 'Druck', start: 'true', url: 'http://127.0.0.1:1/' }] }))
    fs.writeFileSync(path.join(w, 'CLAUDE.md'), '# Werkzeug\n')
    for (const [ordner, kennung] of [['a', ARBEIT_A], ['b', ARBEIT_B]]) {
      fs.mkdirSync(path.join(w, 'projekte', ordner, '.coop'), { recursive: true })
      fs.writeFileSync(path.join(w, 'projekte', ordner, '.coop', 'project.json'), JSON.stringify({ format: 1, id: kennung, name: `Arbeit ${ordner}` }))
    }
  }
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: { 'probe@dort': { home: DORT, env: umgebung({ COOP_DECK_SOCKET: SOCKET_DORT }) } } }))
  if (ohneTmux) return
  fs.mkdirSync(HIER_ZUSTAND, { recursive: true })
  kernHier = spawn(process.execPath, [path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js')], {
    stdio: 'ignore',
    env: umgebung({ HOME: HIER, COOP_DECK_HOME: HIER_ZUSTAND, COOP_DECK_SOCKET: SOCKET_HIER, COOP_DECK_SSH: ATTRAPPE, ATTRAPPE: KONFIG }),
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

type Sicht = { lage: string; festgelegt: boolean; heimat?: string }
type Zeile = { id: string; kennung?: string; rechner?: string; art?: string; werkzeug?: { id: string; kennung?: string }; heimat?: Sicht }
type Posten = { art: string; projektId: string; kennung: string; rechner?: string }

test('Werkzeug auf zwei Rechnern: Heimat je Arbeit, Session im Ordner der Arbeit, Werkzeug überall benutzbar, Dienste je Rechner', { skip: ohneTmux, timeout: 180000 }, async () => {
  const za = json<{ port: number; schluessel: string }>(path.join(HIER_ZUSTAND, 'oberflaeche-zugang.json'))
  const ui = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${za.port}/kern`, schluessel: za.schluessel }))
  ui.bei(() => undefined)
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
    await b.ruf('projektHinzufuegen', WZ_DORT)
    await ui.ruf('projektHinzufuegen', WZ_HIER)

    // Beide kennen das Werkzeug und seine Arbeiten; die von dort tragen ihr Werkzeug mit Kennung (für die Leiste).
    const alle = await ui.ruf<{ projekte: Zeile[] }>('projekteAlle')
    const hierA = alle.projekte.find((p) => p.kennung === ARBEIT_A && !p.rechner)!
    const hierB = alle.projekte.find((p) => p.kennung === ARBEIT_B && !p.rechner)!
    assert.equal(alle.projekte.find((p) => p.kennung === WZ && !p.rechner)?.art, 'werkzeug')
    assert.equal(alle.projekte.find((p) => p.kennung === WZ && p.rechner === 'dort')?.art, 'werkzeug')
    assert.deepEqual(alle.projekte.find((p) => p.kennung === ARBEIT_A && p.rechner === 'dort')?.werkzeug, { id: `@dort:${WZ}`, kennung: WZ, name: 'Werkzeug', unter: 'projekte/a' }, 'mit dem Pfad im Werkzeug, durch die Weiche gereicht')
    assert.equal(hierA.werkzeug?.kennung, WZ)

    // Heimat der Arbeit a: dort, an beiden bestätigt. Abgeglichen wird über die Kennung der Arbeit.
    assert.match(await ui.ruf<string>('heimatFestlegen', { pid: hierA.id, ziel: 'dort' }), /bestätigst/)
    let frage: Posten | undefined
    await bis(async () => { frage = (await b!.ruf<Posten[]>('eingang')).find((e) => e.art === 'heimat'); return !!frage }, 10000, 'Frage dort')
    await b.ruf('heimatAntworten', frage!.kennung, true)
    const heimatDatei = (z: string, k: string) => json<{ daten: { projekte: Record<string, { wirksam?: { heimat: string; nr: string } }> } }>(path.join(z, 'heimat.json')).daten.projekte[k] ?? {}
    await bis(() => !!heimatDatei(HIER_ZUSTAND, ARBEIT_A).wirksam, 25000, 'Heimat der Arbeit wirksam bei A')
    assert.equal(heimatDatei(HIER_ZUSTAND, ARBEIT_A).wirksam?.nr, heimatDatei(DORT_ZUSTAND, ARBEIT_A).wirksam?.nr)
    assert.equal(heimatDatei(HIER_ZUSTAND, WZ).wirksam, undefined, 'das Werkzeug ist davon nicht betroffen')
    assert.equal(heimatDatei(HIER_ZUSTAND, ARBEIT_B).wirksam, undefined, 'die andere Arbeit auch nicht')

    // Arbeit a: hier keine Session, an der Heimat schon, im Ordner der Arbeit.
    await assert.rejects(ui.ruf('sitzungStarten', { projektId: hierA.id, art: 'terminal' }), /Heimat von „Arbeit a“ ist dort/)
    const sa = await ui.ruf<{ id: string; tmux: string }>('sitzungStarten', { projektId: `@dort:${ARBEIT_A}`, art: 'terminal', titel: 'Welt' })
    assert.match(sa.id, /^@dort:/)
    // Arbeit b: Heimat nicht festgelegt, also hier; die Session läuft im Ordner der Arbeit, nicht im Werkzeug.
    const sb = await ui.ruf<{ id: string; tmux: string }>('sitzungStarten', { projektId: hierB.id, art: 'terminal', titel: 'Teil' })
    let ort = ''
    await bis(() => { try { ort = execFileSync('tmux', ['-L', SOCKET_HIER, 'display', '-p', '-t', sb.tmux, '#{pane_current_path}']).toString().trim() } catch { /* noch nicht */ } return !!ort }, 10000, 'Session b läuft')
    assert.equal(fs.realpathSync(ort), fs.realpathSync(path.join(WZ_HIER, 'projekte', 'b')))
    await ui.ruf('sitzungBeenden', sb.id)
    await ui.ruf('sitzungBeenden', sa.id)

    // Entwicklungs-Heimat des Werkzeugs: dort. Hier bleibt es benutzbar (öffnen, Dienste, seit R-101 auch eine
    // Nutz-Session im Werkzeugordner), und nichts geht in sein .coop/.
    assert.match(await ui.ruf<string>('heimatFestlegen', { pid: WZ, ziel: 'dort' }), /bestätigst/)
    await bis(async () => { frage = (await b!.ruf<Posten[]>('eingang')).find((e) => e.art === 'heimat'); return !!frage }, 10000, 'Frage zum Werkzeug dort')
    await b.ruf('heimatAntworten', frage!.kennung, true)
    await bis(() => !!heimatDatei(HIER_ZUSTAND, WZ).wirksam, 25000, 'Entwicklungs-Heimat wirksam bei A')
    const vorher = abbild(path.join(WZ_HIER, '.coop'))
    const raum = await ui.ruf<{ nurNutzen?: boolean; artefakte: { id: string }[]; dienste: { name: string; aus: boolean }[] }>('projektOeffnen', WZ)
    assert.equal(raum.nurNutzen, true)
    assert.deepEqual(raum.artefakte.map((a) => a.id), ['dateien'], 'seine Artefakte zum Lesen (hier keine), der Dateibrowser')
    assert.deepEqual(raum.dienste.map((d) => d.name), ['Druck'])
    const sw = await ui.ruf<{ id: string; tmux: string }>('sitzungStarten', { projektId: WZ, art: 'terminal', titel: 'Nutzen' })
    let ortW = ''
    await bis(() => { try { ortW = execFileSync('tmux', ['-L', SOCKET_HIER, 'display', '-p', '-t', sw.tmux, '#{pane_current_path}']).toString().trim() } catch { /* noch nicht */ } return !!ortW }, 10000, 'Nutz-Session läuft')
    assert.equal(fs.realpathSync(ortW), fs.realpathSync(WZ_HIER), 'die Nutz-Session läuft hier im Werkzeugordner')
    for (const argv of [['hinweis', 'Hallo'], ['inhalt'], ['dienst']]) assert.equal((await coop(HIER_ZUSTAND, argv, WZ_HIER)).code, 0, argv.join(' '))
    assert.match((await coop(HIER_ZUSTAND, ['artefakt', 'neu', 'dokument', 'D'], WZ_HIER)).aus, /öffne es dafür an dort/)
    await ui.ruf('sitzungBeenden', sw.id)
    // Über die Verbindung, an seiner Entwicklungs-Heimat: dort öffnet es voll.
    assert.equal((await ui.ruf<{ nurNutzen?: boolean }>('projektOeffnen', `@dort:${WZ}`)).nurNutzen, undefined)
    // In der Leiste steht das Werkzeug hier offen da; dasselbe von dort nicht noch einmal.
    const leiste = await ui.ruf<{ projekte: Zeile[] }>('projekteAlle')
    assert.equal(leiste.projekte.find((p) => p.kennung === WZ && !p.rechner)?.heimat?.lage, 'anderswo')

    // Dienste ein und aus je Rechner: hier aus, dort bleibt er an; project.json bleibt an beiden, wie es war.
    const dateien = [WZ_HIER, WZ_DORT].map((w) => fs.readFileSync(path.join(w, '.coop', 'project.json'), 'utf-8'))
    await ui.ruf('dienstAktiv', WZ, 'Druck', false)
    assert.equal((await ui.ruf<{ name: string; aus: boolean }[]>('dienste', WZ))[0].aus, true)
    assert.equal((await b.ruf<{ name: string; aus: boolean }[]>('dienste', WZ))[0].aus, false)
    // Von A aus dort geschaltet (R-80 erlaubt das über die Verbindung): gilt dort, nicht hier.
    await ui.ruf('dienstAktiv', `@dort:${WZ}`, 'Druck', false)
    assert.equal((await b.ruf<{ name: string; aus: boolean }[]>('dienste', WZ))[0].aus, true)
    await ui.ruf('dienstAktiv', WZ, 'Druck', true)
    assert.equal((await ui.ruf<{ name: string; aus: boolean }[]>('dienste', WZ))[0].aus, false)
    assert.equal((await b.ruf<{ name: string; aus: boolean }[]>('dienste', WZ))[0].aus, true)
    assert.deepEqual([WZ_HIER, WZ_DORT].map((w) => fs.readFileSync(path.join(w, '.coop', 'project.json'), 'utf-8')), dateien)
    // Entfernen ist Weiterentwickeln: hier abgewiesen.
    await assert.rejects(ui.ruf('dienstEntfernen', WZ, 'Druck'), /Entwicklungs-Heimat/)
    assert.equal(abbild(path.join(WZ_HIER, '.coop')), vorher, 'A hat unter .coop/ des Werkzeugs nichts geschrieben')
  } finally {
    b?.stop()
    ui.stop()
  }
})
