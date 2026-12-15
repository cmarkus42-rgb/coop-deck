// Heimat eines Projekts mit zwei echten Kernen (R-63): A hier, B auf einer nachgestellten Gegenseite (SSH-Attrappe wie
// in fern-zwei.test.ts). Dasselbe Projekt liegt auf beiden (Lage b), eines nur auf B (Lage a). Belegt wird vor allem:
// Der Kern, der nicht Heimat ist, schreibt nichts unter .coop/, auch nicht beim Öffnen, bei Hinweisen, Fragen, Roadmap.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-heimat2-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'test')
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const KONFIG = path.join(tmp, 'ziele.json')
const HIER = path.join(tmp, 'h')
const HIER_ZUSTAND = path.join(HIER, 'z')
const DORT = path.join(tmp, 'd')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck')
const SOCKET_HIER = `coopdeck-heimat2-h-${process.pid}`
const SOCKET_DORT = `coopdeck-heimat2-d-${process.pid}`
const BEIDE_HIER = path.join(HIER, 'beide')
const BEIDE_DORT = path.join(DORT, 'beide')
const NUR_DORT = path.join(DORT, 'nurdort')
const GLEICH = 'beide-1234'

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
  // Dasselbe Projekt auf beiden Rechnern (eine Kopie: gleiche Kennung), dazu eines nur dort.
  for (const p of [BEIDE_HIER, BEIDE_DORT]) {
    fs.mkdirSync(path.join(p, '.coop'), { recursive: true })
    fs.writeFileSync(path.join(p, '.coop', 'project.json'), JSON.stringify({ format: 1, id: GLEICH, name: 'Beide' }))
    fs.writeFileSync(path.join(p, 'PROJEKT.md'), '# Beide\n')
  }
  fs.mkdirSync(path.join(NUR_DORT, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(NUR_DORT, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'nurdort-1234', name: 'Nur dort' }))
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
type Posten = { art: string; projektId: string; kennung: string; rechner?: string }

test('Heimat festlegen, an beiden bestätigen, am anderen Rechner nichts schreiben, getrennt ruhig, zurückwechseln', { skip: ohneTmux, timeout: 180000 }, async () => {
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
    await b.ruf('projektHinzufuegen', BEIDE_DORT)
    await b.ruf('projektHinzufuegen', NUR_DORT)
    await ui.ruf('projektHinzufuegen', BEIDE_HIER)
    const fern = `@dort:${GLEICH}`

    // Ohne Festlegung: alles wie bisher, an beiden „hier“, beide schreiben (nur ein ruhiger Hinweis in der Leiste).
    const alle = await ui.ruf<{ projekte: { id: string; kennung?: string; heimat?: Sicht }[]; rechner: { name: string; kennung?: string }[] }>('projekteAlle')
    const kennungDort = alle.rechner[0].kennung!
    assert.deepEqual(alle.projekte.filter((p) => p.kennung === GLEICH).map((p) => [p.id, p.heimat?.lage]), [[GLEICH, 'hier'], [fern, 'hier']])
    assert.equal((await coop(HIER_ZUSTAND, ['hinweis', 'vor der Festlegung'], BEIDE_HIER)).code, 0)

    // Festlegung ohne Bestätigung dort: nicht wirksam.
    const text = await ui.ruf<string>('heimatFestlegen', { pid: GLEICH, ziel: 'dort' })
    assert.match(text, /sobald du sie auch im Deck auf dort bestätigst/)
    assert.equal(json<{ daten: { projekte: Record<string, { wirksam?: unknown; erwartet?: { heimat: string } }> } }>(path.join(HIER_ZUSTAND, 'heimat.json')).daten.projekte[GLEICH].erwartet?.heimat, kennungDort)
    assert.equal((await coop(HIER_ZUSTAND, ['hinweis', 'noch hier beheimatet'], BEIDE_HIER)).code, 0)
    // Dort steht die Frage im Eingang; über die Fernverbindung sieht A sie nicht und kann sie nicht beantworten.
    const fragenDort = (await b.ruf<Posten[]>('eingang')).filter((e) => e.art === 'heimat')
    assert.equal(fragenDort.length, 1)
    assert.ok(!(await ui.ruf<Posten[]>('eingang')).some((e) => e.art === 'heimat' && e.rechner === 'dort'))
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'heimatAntworten', [fragenDort[0].kennung, true]), /nicht freigegeben/)
    const fz = json<{ port: number; schluessel: string }>(path.join(DORT_ZUSTAND, 'fern-zugang.json'))
    const direkt = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${fz.port}/kern`, schluessel: fz.schluessel }))
    direkt.start()
    try {
      for (const m of ['heimatAntworten', 'heimatFestlegen', 'heimatZurueckziehen']) await assert.rejects(direkt.ruf(m, fragenDort[0].kennung, true), /Unbekannte Methode/, m)
    } finally { direkt.stop() }

    // Der Mensch dort bestätigt: an beiden wirksam, mit derselben Nummer, ohne dass Projektdateien sich ändern.
    const projektDateien = [BEIDE_HIER, BEIDE_DORT].map((p) => fs.readFileSync(path.join(p, '.coop', 'project.json'), 'utf-8'))
    await b.ruf('heimatAntworten', fragenDort[0].kennung, true)
    const heimatDatei = (z: string) => json<{ daten: { projekte: Record<string, { wirksam?: { heimat: string; nr: string }; erwartet?: unknown; widerspruch?: unknown }> } }>(path.join(z, 'heimat.json')).daten.projekte[GLEICH] ?? {}
    await bis(() => !!heimatDatei(HIER_ZUSTAND).wirksam, 25000, 'Festlegung wirksam bei A')
    const ea = heimatDatei(HIER_ZUSTAND), eb = heimatDatei(DORT_ZUSTAND)
    assert.equal(ea.wirksam?.heimat, kennungDort)
    assert.equal(eb.wirksam?.heimat, kennungDort)
    assert.equal(ea.wirksam?.nr, eb.wirksam?.nr)
    assert.equal(ea.erwartet, undefined)
    assert.deepEqual([BEIDE_HIER, BEIDE_DORT].map((p) => fs.readFileSync(path.join(p, '.coop', 'project.json'), 'utf-8')), projektDateien)
    for (const z of [HIER_ZUSTAND, DORT_ZUSTAND]) assert.equal(fs.statSync(path.join(z, 'heimat.json')).mode & 0o777, 0o600)

    // Ab jetzt schreibt A nichts mehr unter .coop/ dieses Projekts.
    const vorher = abbild(path.join(BEIDE_HIER, '.coop'))
    const alle2 = await ui.ruf<{ projekte: { id: string; kennung?: string; heimat?: Sicht }[] }>('projekteAlle')
    assert.deepEqual(alle2.projekte.filter((p) => p.kennung === GLEICH).map((p) => [p.id, p.heimat?.lage]), [[GLEICH, 'anderswo'], [fern, 'hier']])
    await assert.rejects(ui.ruf('projektOeffnen', GLEICH), /Heimat von „Beide“ ist dort/)
    const raum = await ui.ruf<{ artefakte: { id: string }[] }>('projektOeffnen', fern)
    assert.ok(raum.artefakte.length > 0, 'über die Heimat geöffnet')
    // coop im gewöhnlichen Terminal hier: sagt, wo die Heimat ist, reicht nichts weiter.
    for (const argv of [['hinweis', 'hier versucht'], ['frage', 'Hier?', '--option', 'A::Ja'], ['roadmap', 'neu', 'Hier'], ['uebergabe', 'Hier'], ['inhalt', 'neu'], ['bild', 'roadmap']]) {
      const r = await coop(HIER_ZUSTAND, argv, BEIDE_HIER)
      assert.equal(r.code, 1, argv.join(' '))
      assert.match(r.aus, /Heimat von „Beide“ ist dort/)
    }
    assert.match((await coop(HIER_ZUSTAND, ['projekt', 'heimat'], BEIDE_HIER)).aus, /Heimat von „Beide“: dort/)
    // An der Heimat geht alles, und A sieht es über die Verbindung: Hinweis, Frage, Roadmap, Übergabe.
    assert.equal((await coop(DORT_ZUSTAND, ['hinweis', 'von der Heimat'], BEIDE_DORT)).code, 0)
    assert.equal((await coop(DORT_ZUSTAND, ['frage', 'Weiter?', '--option', 'A::Ja', '--option', 'B::Nein'], BEIDE_DORT)).code, 0)
    assert.equal((await coop(DORT_ZUSTAND, ['artefakt', 'neu', 'roadmap', 'Roadmap'], BEIDE_DORT)).code, 0)
    assert.equal((await coop(DORT_ZUSTAND, ['roadmap', 'neu', 'Ein Punkt'], BEIDE_DORT)).code, 0)
    assert.equal((await coop(DORT_ZUSTAND, ['uebergabe', 'Stand dort'], BEIDE_DORT)).code, 0)
    let eingang: Posten[] = []
    await bis(async () => { eingang = await ui.ruf<Posten[]>('eingang'); return eingang.some((e) => e.art === 'frage' && e.projektId === fern) }, 10000, 'Frage von der Heimat bei A')
    assert.ok(!eingang.some((e) => e.projektId === GLEICH), 'die Kopie hier meldet nichts')
    assert.ok(eingang.some((e) => e.art === 'hinweis' && e.projektId === fern))
    const frage = eingang.find((e) => e.art === 'frage' && e.projektId === fern)!
    await ui.ruf('frageBeantworten', fern, frage.kennung, { option: 'A' })
    const raumDort = await ui.ruf<{ artefakte: { id: string; typ: string }[] }>('projektOeffnen', fern)
    assert.ok(raumDort.artefakte.some((a) => a.typ === 'roadmap'), 'A sieht die Roadmap der Heimat')
    assert.match((await coop(DORT_ZUSTAND, ['roadmap', 'liste'], BEIDE_DORT)).aus, /Ein Punkt/)
    // Die Roadmap dort und die Übergabe stehen dort, nicht hier.
    assert.ok(fs.readdirSync(path.join(BEIDE_DORT, '.coop')).length > 1)
    assert.equal(abbild(path.join(BEIDE_HIER, '.coop')), vorher, 'A hat unter .coop/ nichts geschrieben')

    // Lage (a): ein Projekt nur dort; A öffnet es über die Verbindung, schreibt hier nirgends.
    assert.ok((await ui.ruf<{ artefakte: unknown[] }>('projektOeffnen', '@dort:nurdort-1234')).artefakte.length > 0)

    // Heimat getrennt: ruhig, kein Fehler im Eingang, hier weiter nichts geschrieben, keine lesende Kopie.
    await ui.ruf('rechnerTrennen', 'dort')
    const ohne = await ui.ruf<Posten[]>('eingang')
    assert.ok(!ohne.some((e) => e.projektId === GLEICH || e.art === 'fehler'))
    const getrennt = await ui.ruf<{ projekte: { id: string; getrennt?: boolean; heimat?: Sicht }[] }>('projekteAlle')
    assert.equal(getrennt.projekte.find((p) => p.id === GLEICH)?.heimat?.lage, 'anderswo')
    assert.equal(getrennt.projekte.find((p) => p.id === fern)?.getrennt, true)
    await assert.rejects(ui.ruf('projektOeffnen', GLEICH), /Heimat/)
    assert.equal((await coop(HIER_ZUSTAND, ['hinweis', 'getrennt'], BEIDE_HIER)).code, 1)
    // Festlegen ohne Gegenstelle: nichts ändert sich.
    await assert.rejects(ui.ruf('heimatFestlegen', { pid: GLEICH, ziel: 'hier' }), /nicht verbunden.*nichts geändert/)
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.heimat, kennungDort)
    assert.equal(abbild(path.join(BEIDE_HIER, '.coop')), vorher)

    // Heimat zurück hierher: wieder verbunden, an beiden bestätigt. Projektdateien bleiben, wie sie sind.
    const l2 = await ui.ruf<{ zustand: string }>('rechnerVerbinden', 'dort')
    assert.equal(l2.zustand, 'verbunden')
    assert.match(await ui.ruf<string>('heimatFestlegen', { pid: GLEICH, ziel: 'hier' }), /bestätigst/)
    let zurueck: Posten | undefined
    await bis(async () => { zurueck = (await b!.ruf<Posten[]>('eingang')).find((e) => e.art === 'heimat'); return !!zurueck }, 10000, 'Frage dort')
    await b.ruf('heimatAntworten', zurueck!.kennung, true)
    await bis(() => heimatDatei(HIER_ZUSTAND).wirksam?.heimat !== kennungDort, 25000, 'zurück hier wirksam')
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.nr, heimatDatei(DORT_ZUSTAND).wirksam?.nr)
    assert.notEqual(heimatDatei(DORT_ZUSTAND).wirksam?.heimat, kennungDort)
    assert.equal(abbild(path.join(BEIDE_HIER, '.coop')), vorher, 'der Wechsel selbst schreibt nichts ins Projekt')
    const vorherDort = abbild(path.join(BEIDE_DORT, '.coop'))
    assert.equal((await coop(HIER_ZUSTAND, ['hinweis', 'wieder hier'], BEIDE_HIER)).code, 0)
    assert.equal((await coop(DORT_ZUSTAND, ['hinweis', 'dort versucht'], BEIDE_DORT)).code, 1)
    assert.equal(abbild(path.join(BEIDE_DORT, '.coop')), vorherDort, 'B schreibt jetzt nichts mehr')
    assert.deepEqual([BEIDE_HIER, BEIDE_DORT].map((p) => fs.readFileSync(path.join(p, '.coop', 'project.json'), 'utf-8')), projektDateien)
  } finally {
    b?.stop()
    ui.stop()
  }
})
