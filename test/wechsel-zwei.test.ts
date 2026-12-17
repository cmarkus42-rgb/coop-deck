// Heimat wechseln mit zwei echten Kernen (R-72): A hier, B auf einer nachgestellten Gegenseite (SSH-Attrappe wie in
// heimat-zwei.test.ts). Hin nach B (von A ausgelöst, mit coop --warten), zurückholen (von A ausgelöst, A ist Ziel),
// Rücknahme ohne Verbindung mit verwaister Kopie an B, und was über die Verbindung nicht geht.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { pathToFileURL } from 'url'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-wechsel2-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'test')
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const KONFIG = path.join(tmp, 'ziele.json')
const HIER = path.join(tmp, 'h')
const HIER_ZUSTAND = path.join(HIER, 'z')
const DORT = path.join(tmp, 'd')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck')
const SOCKET_HIER = `coopdeck-wechsel2-h-${process.pid}`
const SOCKET_DORT = `coopdeck-wechsel2-d-${process.pid}`
const PROJ = path.join(HIER, 'projekte', 'Reise')
const ZIEL_DORT = path.join(DORT, 'hergeholt', 'Reise')
const K = 'reise-1234'

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Kv = typeof import('../src/ui/kern')
let kv: Kv
let kernHier: ChildProcess | null = null

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean | Promise<boolean>, ms = 30000, wofuer = 'Bedingung'): Promise<void> {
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

/** Inhalt eines Projekts: Pfade, Größen, Prüfsummen. Ohne node_modules und die Ausschlussliste, die beim Wechsel entsteht. */
function inhalt(ordner: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      const r = path.relative(ordner, p)
      if (/^(node_modules|\.coop\/(heimat-ausschluss\.txt|hinweise|inbox|eingang))/.test(r)) continue
      const st = fs.lstatSync(p)
      if (st.isDirectory()) { aus.push(`${r}/`); gehe(p) } else aus.push(`${r} ${st.size} ${crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16)}`)
    }
  }
  gehe(ordner)
  return aus.join('\n')
}

/** `coop` so, wie eine Session oder ein Terminal es an den Kern schickt; mit `--warten` als eigener Prozess. */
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
  fs.mkdirSync(path.join(PROJ, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(PROJ, '.coop', 'project.json'), JSON.stringify({ format: 1, id: K, name: 'Reise' }))
  fs.writeFileSync(path.join(PROJ, 'PROJEKT.md'), '# Reise\n')
  fs.mkdirSync(path.join(PROJ, 'src'))
  fs.writeFileSync(path.join(PROJ, 'src', 'gross.bin'), crypto.randomBytes(3 * 1024 * 1024 + 5))
  fs.mkdirSync(path.join(PROJ, 'node_modules', 'paket'), { recursive: true })
  fs.writeFileSync(path.join(PROJ, 'node_modules', 'paket', 'index.js'), 'x')
  fs.mkdirSync(path.dirname(ZIEL_DORT), { recursive: true })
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

type Posten = { art: string; projektId: string; kennung: string; titel: string; text: string }
type WSicht = { nr: string; projekt: string; stand: string; rolle: string; zielPfad?: string; quelleName: string; zielName: string; darf: { zuruecknehmen: boolean; sichern: boolean }; verwaistPfad?: string }
const heimatDatei = (z: string) => json<{ daten: { projekte: Record<string, { wirksam?: { heimat: string; nr: string } }> } }>(path.join(z, 'heimat.json')).daten.projekte[K] ?? {}

test('Heimat wechseln zwischen zwei Kernen: hin, zurückholen, Rücknahme ohne Verbindung, nichts über die Verbindung auslösbar', { skip: ohneTmux, timeout: 240000 }, async () => {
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
    await ui.ruf('projektHinzufuegen', PROJ)
    const alle = await ui.ruf<{ rechner: { name: string; kennung?: string }[] }>('projekteAlle')
    const kennungDort = alle.rechner[0].kennung!
    const original = inhalt(PROJ)

    // 1. Hin nach B, ausgelöst mit coop im Terminal: wartet auf den Klick hier, dann auf die Zustimmung dort.
    const r = await coop(HIER_ZUSTAND, ['projekt', 'heimat', 'wechseln', 'dort'], PROJ)
    assert.equal(r.code, 0, r.aus)
    assert.match(r.aus, /Wartet auf Bestätigung im Deck/)
    assert.match(r.aus, /Gesprächsverläufe der CLIs wandern nicht mit/)
    let befehlsFrage: Posten | undefined
    await bis(async () => { befehlsFrage = (await ui.ruf<Posten[]>('eingang')).find((e) => e.kennung.startsWith('wechselbefehl-')); return !!befehlsFrage }, 5000, 'Frage hier')
    assert.match(await ui.ruf<string>('heimatAntworten', befehlsFrage!.kennung, true), /Geben an dort ausgelöst/)
    await assert.rejects(ui.ruf('projektOeffnen', K), /wird gerade an dort gegeben/)
    let frageDort: Posten | undefined
    await bis(async () => { frageDort = (await b!.ruf<Posten[]>('eingang')).find((e) => e.kennung.startsWith('wechsel-')); return !!frageDort }, 30000, 'Frage dort')
    assert.match(frageDort!.text, /von hier|hierher/)
    // A kann die Frage dort nicht beantworten, auch nicht direkt am Fernzugang; auslösen geht von dort auch nicht.
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'wechselZustimmen', [frageDort!.kennung, ZIEL_DORT]), /nicht freigegeben/)
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'heimatAntworten', [frageDort!.kennung, true]), /nicht freigegeben/)
    const fz = json<{ port: number; schluessel: string }>(path.join(DORT_ZUSTAND, 'fern-zugang.json'))
    const direkt = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${fz.port}/kern`, schluessel: fz.schluessel }))
    direkt.start()
    try {
      for (const m of ['wechselZustimmen', 'wechselStarten', 'wechselZuruecknehmen', 'wechselVerwaistSichern', 'wechselAblehnen']) await assert.rejects(direkt.ruf(m, frageDort!.kennung, true), /Unbekannte Methode/, m)
      // Fernmethoden ohne Zustimmung dort: nichts zu lesen, nichts anzulegen.
      const nr = (await ui.ruf<WSicht[]>('wechselLage'))[0].nr
      await assert.rejects(direkt.ruf('wechselBeginnen', nr, { nr, eintraege: [], dateien: 0, bytes: 0, ausgeschlossen: [], uebersprungen: [] }), /gibt es hier nicht/)
    } finally { direkt.stop() }
    assert.ok(!fs.existsSync(ZIEL_DORT))
    await b.ruf('wechselZustimmen', frageDort!.kennung, ZIEL_DORT)
    await bis(async () => (await ui.ruf<WSicht[]>('wechselLage'))[0]?.stand === 'fertig', 60000, 'Wechsel fertig hier')
    await bis(async () => (await b!.ruf<WSicht[]>('wechselLage'))[0]?.stand === 'fertig', 30000, 'Wechsel fertig dort')
    assert.equal(inhalt(ZIEL_DORT), original, 'vollständig und gleich')
    assert.ok(!fs.existsSync(path.join(ZIEL_DORT, 'node_modules')))
    assert.deepEqual(fs.readdirSync(path.dirname(ZIEL_DORT)), ['Reise'], 'kein Nebenordner übrig')
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.heimat, kennungDort)
    assert.equal(heimatDatei(DORT_ZUSTAND).wirksam?.heimat, kennungDort)
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.nr, heimatDatei(DORT_ZUSTAND).wirksam?.nr)
    // Hier gesperrt, mit dem Ort der Heimat; dort bedienbar; Hinweis dort nennt, was neu entstehen muss.
    await assert.rejects(ui.ruf('projektOeffnen', K), /Heimat von „Reise“ ist dort/)
    assert.match((await coop(HIER_ZUSTAND, ['hinweis', 'hier'], PROJ)).aus, /Heimat von „Reise“ ist dort/)
    assert.equal((await coop(DORT_ZUSTAND, ['hinweis', 'auf Reisen'], ZIEL_DORT)).code, 0)
    let hinweisDort: Posten | undefined
    await bis(async () => { hinweisDort = (await b!.ruf<Posten[]>('eingang')).find((e) => e.art === 'hinweis' && /node_modules/.test(e.text)); return !!hinweisDort }, 10000, 'Hinweis dort')
    assert.match(hinweisDort!.text, /Gesprächsverläufe/)
    // Auf Reisen wird gearbeitet.
    fs.writeFileSync(path.join(ZIEL_DORT, 'unterwegs.txt'), 'auf Reisen geschrieben\n')

    // 2. Zurückholen, von A ausgelöst (A ist jetzt Ziel), im Fenster: Kopie kommt mit dem Stand von dort.
    const text = await ui.ruf<string>('wechselStarten', { projekte: [K], nach: 'hier' })
    assert.match(text, /von dort hierher ausgelöst, Zielordner .*Reise/)
    await bis(async () => { frageDort = (await b!.ruf<Posten[]>('eingang')).find((e) => e.kennung.startsWith('wechsel-')); return !!frageDort }, 30000, 'Frage dort (zurück)')
    await b.ruf('wechselZustimmen', frageDort!.kennung)
    await bis(async () => (await ui.ruf<WSicht[]>('wechselLage'))[0]?.stand === 'fertig', 60000, 'zurück fertig')
    assert.equal(fs.readFileSync(path.join(PROJ, 'unterwegs.txt'), 'utf-8'), 'auf Reisen geschrieben\n')
    const sicherungen = fs.readdirSync(path.dirname(PROJ)).filter((n) => n.startsWith('Reise.coop-sicherung-'))
    assert.equal(sicherungen.length, 1, 'der alte Stand hier liegt als Sicherung daneben')
    assert.equal(inhalt(path.join(path.dirname(PROJ), sicherungen[0])).replace(/\n?\.coop\/[^\n]*\.json[^\n]*/g, ''), original.replace(/\n?\.coop\/[^\n]*\.json[^\n]*/g, ''))
    await bis(async () => (await b!.ruf<WSicht[]>('wechselLage'))[0]?.stand === 'fertig', 30000, 'dort fertig')
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.heimat, heimatDatei(DORT_ZUSTAND).wirksam?.heimat)
    assert.notEqual(heimatDatei(HIER_ZUSTAND).wirksam?.heimat, kennungDort)
    assert.ok((await ui.ruf<{ artefakte: unknown[] }>('projektOeffnen', K)).artefakte, 'hier wieder bedienbar')

    // 3. Wieder nach B, dann bleibt B weg: Rücknahme hier ohne Verbindung, verwaiste Kopie an B beim nächsten Kontakt.
    await ui.ruf<string>('wechselStarten', { projekte: [K], nach: 'dort' })
    await bis(async () => { frageDort = (await b!.ruf<Posten[]>('eingang')).find((e) => e.kennung.startsWith('wechsel-')); return !!frageDort }, 30000, 'Frage dort (wieder)')
    await b.ruf('wechselZustimmen', frageDort!.kennung)
    await bis(async () => (await ui.ruf<WSicht[]>('wechselLage'))[0]?.stand === 'fertig', 60000, 'wieder fertig')
    const vorRueck = inhalt(PROJ)
    fs.writeFileSync(path.join(ZIEL_DORT, 'spaeter.txt'), 'nur dort\n')
    const nr = (await ui.ruf<WSicht[]>('wechselLage'))[0].nr
    await assert.rejects(ui.ruf('wechselZuruecknehmen', nr, true), /ist verbunden/)
    await ui.ruf('rechnerTrennen', 'dort')
    await assert.rejects(ui.ruf('wechselZuruecknehmen', nr, false), /ausdrückliche Bestätigung/)
    assert.match(await ui.ruf<string>('wechselZuruecknehmen', nr, true), /Zurückgenommen/)
    assert.ok((await ui.ruf<{ artefakte: unknown[] }>('projektOeffnen', K)).artefakte, 'ohne Verbindung sofort bedienbar')
    assert.equal(inhalt(PROJ), vorRueck)
    assert.equal((await ui.ruf<{ zustand: string }>('rechnerVerbinden', 'dort')).zustand, 'verbunden')
    await bis(async () => (await b!.ruf<WSicht[]>('wechselLage')).find((w) => w.nr === nr)?.stand === 'verwaist', 30000, 'verwaist dort')
    const v = (await b.ruf<WSicht[]>('wechselLage')).find((w) => w.nr === nr)!
    assert.equal(v.darf.sichern, true)
    assert.match((await coop(DORT_ZUSTAND, ['hinweis', 'verwaist'], ZIEL_DORT)).aus, /verwaist/)
    assert.ok(!fs.existsSync(path.join(PROJ, 'spaeter.txt')), 'nichts zurückgespielt')
    // Hier nicht gesperrt, kein Widerspruch aus dem Abgleich der Heimat.
    assert.ok((await ui.ruf<{ artefakte: unknown[] }>('projektOeffnen', K)).artefakte)
    assert.match(await b.ruf<string>('wechselVerwaistSichern', nr), /Gesichert/)
    const gesichert = fs.readdirSync(path.dirname(ZIEL_DORT)).find((n) => n.startsWith('Reise.coop-verwaist-'))
    assert.ok(gesichert && fs.existsSync(path.join(path.dirname(ZIEL_DORT), gesichert, 'spaeter.txt')))
    await warte(1500)
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.nr, heimatDatei(DORT_ZUSTAND).wirksam?.nr)
    assert.equal(heimatDatei(HIER_ZUSTAND).wirksam?.heimat, heimatDatei(DORT_ZUSTAND).wirksam?.heimat)
    const lageHier = await ui.ruf<{ projekte: { id: string; heimat?: { lage: string } }[] }>('projekteAlle')
    assert.equal(lageHier.projekte.find((p) => p.id === K)?.heimat?.lage, 'hier')
  } finally {
    b?.stop()
    ui.stop()
  }
})
