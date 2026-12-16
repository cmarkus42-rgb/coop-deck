// Zwei echte Kerne (R-62): A hier, B auf einer nachgestellten Gegenseite (SSH-Attrappe wie in fern.test.ts). Die
// Oberfläche spricht nur mit A und bedient Projekte und Sessions von B: Liste, Start, Eingabe, Terminalstrom,
// Bildschirm, Seiten ohne Kopie, Frage mit erster und zweiter Antwort, Abriss und Wiederaufnahme, Freigabe.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import http from 'http'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync, spawn, type ChildProcess } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-zwei-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'test')
const WURZEL = path.resolve(__dirname, '..')
const ATTRAPPE = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
const KONFIG = path.join(tmp, 'ziele.json')
const HIER = path.join(tmp, 'h')
const HIER_ZUSTAND = path.join(HIER, 'z')
const DORT = path.join(tmp, 'd')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck')
const SOCKET_HIER = `coopdeck-zwei-h-${process.pid}`
const SOCKET_DORT = `coopdeck-zwei-d-${process.pid}`
const PROJEKT_DORT = path.join(DORT, 'probe')
const PROJEKT_HIER = path.join(HIER, 'probe')
const GLEICH = 'gleich-1234'

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Kv = typeof import('../src/ui/kern')
let kv: Kv
let kernHier: ChildProcess | null = null

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function bis(was: () => boolean, ms = 20000, wofuer = 'Bedingung'): Promise<void> {
  for (let t = 0; t < ms; t += 50) { if (was()) return; await warte(50) }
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

/** HTTP an den Server von A mit eigenem Host-Kopf (fetch erlaubt keinen). */
function holen(port: number, pfad: string, kopf: Record<string, string> = {}, methode = 'GET', body?: string): Promise<{ status: number; kopf: http.IncomingHttpHeaders; text: string }> {
  return new Promise((ja, nein) => {
    const req = http.request({ host: '127.0.0.1', port, path: pfad, method: methode, headers: kopf }, (res) => {
      let text = ''
      res.setEncoding('utf-8')
      res.on('data', (d: string) => { text += d })
      res.on('end', () => ja({ status: res.statusCode ?? 0, kopf: res.headers, text }))
    })
    req.on('error', nein)
    req.end(body)
  })
}

before(async () => {
  kv = await import('../src/ui/kern')
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  // Dasselbe Projekt-Kennzeichen auf beiden Rechnern: Kennungen sind je Rechner vergeben und dürfen sich gleichen.
  for (const [p, name] of [[PROJEKT_DORT, 'Probe dort'], [PROJEKT_HIER, 'Probe hier']]) {
    fs.mkdirSync(path.join(p, '.coop'), { recursive: true })
    fs.writeFileSync(path.join(p, '.coop', 'project.json'), JSON.stringify({ format: 1, id: GLEICH, name }))
  }
  fs.writeFileSync(path.join(PROJEKT_DORT, 'notiz.md'), '# Nur dort\n\nDiese Datei liegt nur auf B.\n')
  fs.writeFileSync(path.join(PROJEKT_DORT, 'seite.html'), '<script>fetch("/api/cli",{method:"POST"})</script>')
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

test('Von A aus Projekte und eine Session auf B bedienen, ohne Kopie, mit Frage, Abriss und Freigabe', { skip: ohneTmux, timeout: 120000 }, async () => {
  const za = json<{ port: number; schluessel: string }>(path.join(HIER_ZUSTAND, 'oberflaeche-zugang.json'))
  const ui = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${za.port}/kern`, schluessel: za.schluessel }))
  const ereignisse: unknown[][] = []
  ui.bei((name, ...a) => { if (!name.startsWith('kern-')) ereignisse.push([name, ...a]) })
  ui.start()
  let b: InstanceType<Kv['KernVerbindung']> | null = null
  try {
    await ui.ruf('rechnerNeu', 'probe@dort', { deck: DECK })
    const l = await ui.ruf<{ zustand: string; meldung?: string }>('rechnerVerbinden', 'dort')
    assert.equal(l.zustand, 'verbunden', String(l.meldung))
    // B einrichten wie ein Mensch dort: mit der eigenen Oberfläche. A trägt dasselbe Kennzeichen.
    const zb = json<{ port: number; schluessel: string }>(path.join(DORT_ZUSTAND, 'oberflaeche-zugang.json'))
    b = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${zb.port}/kern`, schluessel: zb.schluessel }))
    b.start()
    await b.ruf('nurAufrufe')
    await b.ruf('projektHinzufuegen', PROJEKT_DORT)
    await ui.ruf('projektHinzufuegen', PROJEKT_HIER)
    // Neue Projekte zeigt die Leiste sofort: die Oberfläche von A erfährt es von hier und von B (Ereignis `projekte`).
    const neueProjekte = () => ereignisse.filter((e) => e[0] === 'projekte').length
    await bis(() => neueProjekte() >= 2, 10000, 'Ereignis „projekte“ von hier und von B')
    // R-97: `coop` aus einem Ordner, den B nicht kennt, nimmt ihn nicht auf; erst das ausdrückliche Hinzufügen (wie im Fenster) tut es.
    const vorNeu = neueProjekte()
    const NEU_DORT = path.join(DORT, 'per-coop')
    fs.mkdirSync(path.join(NEU_DORT, '.coop'), { recursive: true })
    const vbNeu = json<{ port: number; token: string }>(path.join(DORT_ZUSTAND, 'verbindung.json'))
    const per = await (await fetch(`http://127.0.0.1:${vbNeu.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': vbNeu.token }, body: JSON.stringify({ argv: ['artefakt'], projektPfad: NEU_DORT }) })).json() as { code: number; aus: string }
    assert.equal(per.code, 1)
    assert.match(per.aus, /Verzeichnis hinzufügen/)
    await warte(500)
    assert.equal(neueProjekte(), vorNeu, 'coop nimmt den unbekannten Ordner nicht auf und meldet kein neues Projekt')
    const vorHinzu = neueProjekte()
    await b.ruf('projektHinzufuegen', NEU_DORT)
    await bis(() => neueProjekte() > vorHinzu, 10000, 'Ereignis „projekte“ nach dem Hinzufügen auf B')
    const nochmal = neueProjekte()
    await b.ruf('projektHinzufuegen', NEU_DORT)
    await warte(500)
    assert.equal(neueProjekte(), nochmal, 'ein schon bekanntes Projekt meldet nichts')

    // Projekte: beide, unterscheidbar.
    const alle = await ui.ruf<{ projekte: { id: string; name: string; rechner?: string }[]; rechner: { name: string; zustand: string }[] }>('projekteAlle')
    const fern = `@dort:${GLEICH}`
    assert.deepEqual(alle.projekte.filter((p) => p.id.endsWith(GLEICH)).map((p) => [p.id, p.name, p.rechner]), [[GLEICH, 'Probe hier', undefined], [fern, 'Probe dort', 'dort']])
    assert.deepEqual(alle.rechner, [{ name: 'dort', anzeige: alle.rechner[0] && (alle.rechner[0] as { anzeige?: string }).anzeige, kennung: alle.rechner[0] && (alle.rechner[0] as { kennung?: string }).kennung, zustand: 'verbunden', fassung: { hier: 'quelltext', dort: 'quelltext' } }])
    assert.match(String((alle.rechner[0] as { kennung?: string }).kennung), /^[0-9a-f]{8,}$/)

    // Session auf B starten, Text eingeben, Ausgabe kommt als Terminalstrom bei der Oberfläche von A an.
    const s = await ui.ruf<{ id: string; projektId: string; rechner: string }>('sitzungStarten', { projektId: fern, art: 'terminal', titel: 'Probe' })
    assert.match(s.id, /^@dort:[a-f0-9]{10}$/)
    assert.equal(s.projektId, fern)
    const sidDort = s.id.slice('@dort:'.length)
    const bild = await ui.ruf<{ wiederherstellen: string } | null>('verbinden', s.id, 80, 24)
    assert.ok(bild && typeof bild.wiederherstellen === 'string')
    const ausgabe = () => ereignisse.filter((e) => e[0] === 'ausgabe' && e[1] === s.id).map((e) => String(e[2])).join('')
    await warte(800)
    ui.ruf('eingabe', s.id, 'echo coop-$((6*7))\r').catch(() => undefined)
    await bis(() => ausgabe().includes('coop-42'), 15000, 'Ausgabe von B bei A')
    // Ereignisse von B tragen den Rechner; nichts davon mit der lokalen Kennung.
    assert.ok(ereignisse.some((e) => e[0] === 'sitzung' && (e[1] as { id: string; rechner: string }).id === s.id && (e[1] as { rechner: string }).rechner === 'dort'))
    assert.ok(!ereignisse.some((e) => e[0] === 'ausgabe' && e[1] === sidDort))
    // Sprache und Achtung (Stufe 2): beides wirkt dort auf die eine Session und auf nichts sonst.
    assert.equal(await ui.ruf('sprachEingabe', s.id, 'echo sprache-$((3*3))', { absenden: true }), 'ok')
    await bis(() => ausgabe().includes('sprache-9'), 15000, 'Spracheingabe auf B')
    const sitzungDort = async () => (await b!.ruf<{ sitzungen: { id: string; tmux?: string; cliSessionId?: string; frei?: boolean; achtung?: string }[] }>('projektOeffnen', GLEICH)).sitzungen.find((x) => x.id === sidDort)!
    const vorAendern = await sitzungDort()
    await ui.ruf('sitzungAendern', s.id, { achtung: undefined, cliSessionId: '--dangerously-skip-permissions', frei: true, tmux: 'anders' })
    const nachAendern = await sitzungDort()
    assert.deepEqual([nachAendern.tmux, nachAendern.cliSessionId, nachAendern.frei, nachAendern.achtung], [vorAendern.tmux, vorAendern.cliSessionId, vorAendern.frei, undefined])
    const schirm = await ui.ruf<{ wiederherstellen: string }>('verbinden', s.id, 80, 24)
    assert.ok(schirm.wiederherstellen.includes('coop-42'), 'Bildschirm holen')

    // Seiten von B unter eigener Herkunft je Rechner, ohne Datei hier.
    const seiten = await ui.ruf<{ name: string; basis: string; token: string }[]>('fernSeiten')
    const host = `dort.fern.localhost:${za.port}`
    assert.deepEqual(seiten, [{ name: 'dort', basis: `http://${host}`, token: seiten[0]?.token }])
    const raum = await ui.ruf<{ artefakte: { id: string; adresse: string }[]; sitzungen: { id: string }[] }>('projektOeffnen', fern)
    const dateien = raum.artefakte.find((a) => a.id === 'dateien')!
    assert.ok(dateien.adresse.startsWith(`http://${host}/p/${GLEICH}/a/dateien/`), dateien.adresse)
    assert.ok(raum.sitzungen.some((x) => x.id === s.id))
    const pfad = new URL(dateien.adresse).pathname
    const erst = await holen(za.port, `${pfad}?t=${seiten[0].token}`, { host })
    assert.equal(erst.status, 200)
    assert.match(String(erst.kopf['content-security-policy']), new RegExp(`script-src http://${host.replace(/\./g, '\\.')}/lib/`))
    assert.ok(!String(erst.kopf['content-security-policy']).includes('127.0.0.1'))
    const kekse = ([] as string[]).concat(erst.kopf['set-cookie'] ?? [])
    assert.deepEqual(kekse.map((k) => k.split('=')[0]), ['coop_f'], 'kein Cookie von B, nur das der Herkunft hier')
    const keks = kekse[0].split(';')[0]
    const md = await holen(za.port, `/api/p/${GLEICH}/md/notiz.md`, { host, cookie: keks })
    assert.equal(md.status, 200)
    assert.match(JSON.parse(md.text).daten, /liegt nur auf B/)
    assert.ok(!fs.existsSync(path.join(PROJEKT_HIER, 'notiz.md')))
    // Adressen, die der Kern dort in seine Antworten schreibt, zeigen hierher (Antwort ohne Längenangabe).
    const daten = await holen(za.port, `/api/p/${GLEICH}/a/dateien`, { host, cookie: keks })
    assert.equal(daten.status, 200)
    assert.ok(JSON.parse(daten.text).fremdBasis.startsWith(`http://${host}/u/`), daten.text.slice(0, 300))
    assert.ok(!daten.text.includes('127.0.0.1'))
    // Ohne Schlüssel nichts, mit Schlüssel nie die Befehle von B, nie der Kanal, nie mit fremder Herkunft schreiben.
    assert.equal((await holen(za.port, `/api/p/${GLEICH}/md/notiz.md`, { host })).status, 403)
    assert.equal((await holen(za.port, `/api/p/${GLEICH}/md/notiz.md`, { host, cookie: `coop_t=${'0'.repeat(48)}` })).status, 403)
    assert.equal((await holen(za.port, '/api/cli', { host, cookie: keks, 'content-type': 'application/json' }, 'POST', '{"argv":["hilfe"]}')).status, 403)
    assert.equal((await holen(za.port, '/kern/beweis?n=x&f=y', { host, cookie: keks })).status, 403)
    assert.equal((await holen(za.port, `/api/p/${GLEICH}/aktion`, { host, cookie: keks, origin: 'http://127.0.0.1:1234' }, 'POST', '{}')).status, 403)
    assert.equal((await holen(za.port, pfad, { host: `dort.fern.localhost:${za.port + 1}`, cookie: keks })).status, 400)
    // Der Schlüssel der Seiten von A gilt nur für B, nicht für A selbst, und nicht für einen anderen Namen.
    assert.equal((await holen(za.port, `/api/p/${GLEICH}/md/notiz.md`, { cookie: `coop_t=${seiten[0].token}` })).status, 403)
    assert.equal((await holen(za.port, `/api/p/${GLEICH}/md/notiz.md`, { host: `anders.fern.localhost:${za.port}`, cookie: keks })).status, 403)
    // Fremder Inhalt von B bleibt abgeschottet und erreicht keine Schnittstelle (V10).
    const fremd = await ui.ruf<string>('dateiAdresse', fern, 'seite.html')
    assert.ok(fremd.startsWith(`http://${host}/u/`), fremd)
    const fs1 = await holen(za.port, new URL(fremd).pathname, { host })
    assert.equal(fs1.status, 200)
    assert.match(String(fs1.kopf['content-security-policy']), /^sandbox allow-scripts;.*connect-src 'none'/)
    assert.equal(fs1.kopf['set-cookie'], undefined)

    // Frage auf B, beantwortet von A; die zweite Antwort, hier oder dort, wird abgewiesen.
    const vb = json<{ port: number; token: string }>(path.join(DORT_ZUSTAND, 'verbindung.json'))
    const r = await fetch(`http://127.0.0.1:${vb.port}/api/cli`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': vb.token }, body: JSON.stringify({ argv: ['frage', 'Weiter?', '--option', 'A::Ja', '--option', 'B::Nein'], projektPfad: PROJEKT_DORT, sitzung: sidDort }) })
    assert.equal((await r.json() as { code: number }).code, 0)
    await bis(() => ereignisse.some((e) => e[0] === 'frage' && e[1] === fern), 5000, 'Frage als Ereignis bei A')
    const eingang = await ui.ruf<{ art: string; projektId: string; kennung: string; rechner?: string; frage?: { von: string } }[]>('eingang')
    const f = eingang.find((e) => e.art === 'frage' && e.projektId === fern)!
    assert.equal(f.rechner, 'dort')
    assert.equal(f.frage?.von, s.id)
    await ui.ruf('frageBeantworten', fern, f.kennung, { option: 'A' })
    await assert.rejects(ui.ruf('frageBeantworten', fern, f.kennung, { option: 'B' }), /schon beantwortet/)
    await assert.rejects(b.ruf('frageBeantworten', GLEICH, f.kennung, { option: 'B' }), /schon beantwortet/)
    assert.ok(!(await ui.ruf<{ kennung: string }[]>('eingang')).some((e) => e.kennung === f.kennung))

    // Abriss: ssh endet hart. Die Lage wird ruhig „verbindet“, das Terminal holt nach dem Wiederverbinden seinen Bildschirm.
    const vorher = (await ui.ruf<{ name: string; tunnelPid?: number }[]>('rechnerListe')).find((x) => x.name === 'dort')!.tunnelPid!
    const neuVorher = ereignisse.filter((e) => e[0] === 'neu-verbunden' && e[1] === s.id).length
    process.kill(vorher, 'SIGKILL')
    await bis(() => ereignisse.some((e) => e[0] === 'fernrechner' && (e[1] as { name: string; zustand: string }[]).some((x) => x.name === 'dort' && x.zustand !== 'verbunden')), 10000, 'Lage nach Abriss')
    // Während der Trennung: kein Fehler im Eingang, die Projekte von B stehen weiter da.
    const zwischen = await ui.ruf<{ projektId: string }[]>('eingang')
    assert.ok(Array.isArray(zwischen))
    await bis(() => ereignisse.filter((e) => e[0] === 'neu-verbunden' && e[1] === s.id).length > neuVorher, 20000, 'neu-verbunden nach Wiederverbinden')
    const nach = (await ui.ruf<{ name: string; zustand: string; tunnelPid?: number }[]>('rechnerListe')).find((x) => x.name === 'dort')!
    assert.equal(nach.zustand, 'verbunden')
    assert.notEqual(nach.tunnelPid, vorher)
    const wieder = await ui.ruf<{ wiederherstellen: string }>('verbinden', s.id, 80, 24)
    assert.ok(wieder.wiederherstellen.includes('coop-42'), 'Bildschirm nach dem Wiederverbinden')
    ui.ruf('eingabe', s.id, 'echo wieder-$((2*3))\r').catch(() => undefined)
    await bis(() => ausgabe().includes('wieder-6'), 15000, 'Terminalstrom nach dem Wiederverbinden')

    // Freigabe: über A erreicht man von B keine Einstellung, keinen Schlüssel, kein Token.
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'zustand', []), /nicht freigegeben/)
    await assert.rejects(ui.ruf('rechnerRuf', 'dort', 'telegramEinstellen', [{ token: 'x' }]), /nicht freigegeben/)
    // Auch wer den Fernschlüssel direkt benutzt, bekommt dort nur die Liste.
    const fz = json<{ port: number; schluessel: string }>(path.join(DORT_ZUSTAND, 'fern-zugang.json'))
    assert.notEqual(fz.schluessel, zb.schluessel)
    const direkt = new kv.KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${fz.port}/kern`, schluessel: fz.schluessel }))
    direkt.start()
    try {
      for (const m of ['zustand', 'telegramLage', 'mobilLage', 'einstellen', 'kernEinstellen', 'rechnerListe', 'rechnerRuf', 'huelle']) await assert.rejects(direkt.ruf(m, {}), /Unbekannte Methode/, m)
      assert.ok(Array.isArray(await direkt.ruf('projekte')))
    } finally { direkt.stop() }

    // Getrennt ist kein Fehler: Eingang ohne B, Projekte von B als getrennt, Seiten antworten ruhig.
    await ui.ruf('terminalZu', s.id)
    await ui.ruf('rechnerTrennen', 'dort')
    const ohne = await ui.ruf<{ projektId: string }[]>('eingang')
    assert.ok(!ohne.some((e) => e.projektId.startsWith('@dort:')))
    const getrennt = await ui.ruf<{ projekte: { id: string; getrennt?: boolean }[] }>('projekteAlle')
    assert.equal(getrennt.projekte.find((p) => p.id === fern)?.getrennt, true)
    assert.equal((await holen(za.port, pfad, { host, cookie: keks })).status, 503)
    await assert.rejects(ui.ruf('eingabe', s.id, 'x'), /nicht verbunden/)
  } finally {
    b?.stop()
    ui.stop()
  }
})
