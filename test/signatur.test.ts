// Signatur der App (R-95): Zerlegen der codesign-Ausgabe, eigenes Bündel aus dem Programm, Bestimmen ohne Hängen,
// und die Auskunft der Gegenseite in `coop rechner test` (nur bekannte Werte; ein Deck davor bricht den Test nicht).
process.env.COOP_DECK_SPRACHE = 'de'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-signatur-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'zustand')

import { eigenesBuendelAus, signaturAusAusgabe, signaturBestimmen, signaturWert } from '../src/core/signatur'
import { lesen, skript } from '../src/core/fern/gegenseite'
import { bericht } from '../src/core/fern'

// Echte Ausgaben von `codesign -d -v -r-` (macOS 27, gemessen; Pfade gekürzt).
const FEST = `Executable=/Programme/Coop Deck.app/Contents/MacOS/Coop Deck
Identifier=dev.coopdeck.app
Format=app bundle with Mach-O thin (arm64)
CodeDirectory v=20400 size=425 flags=0x0(none) hashes=3+7 location=embedded
Signature size=1640
Signed Time=15. Dec 2026 at 22:15:10
Info.plist entries=32
TeamIdentifier=not set
Sealed Resources version=2 rules=13 files=1013
designated => identifier "dev.coopdeck.app" and certificate leaf = H"65c784221f34460fc8ae4bac9913474e8ccbdc74"
`
const ADHOC = `Executable=/x/X.app/Contents/MacOS/X
Identifier=dev.probe.x
Format=bundle with Mach-O thin (arm64)
CodeDirectory v=20400 size=260 flags=0x2(adhoc) hashes=2+3 location=embedded
Signature=adhoc
Info.plist entries=2
TeamIdentifier=not set
Sealed Resources version=2 rules=13 files=0
# designated => cdhash H"03a421321bdee6ba6275b178ccc4355f0555540f"
`

test('codesign-Ausgabe: fest, ad hoc, sonst unbekannt', () => {
  assert.equal(signaturAusAusgabe(FEST), 'fest')
  assert.equal(signaturAusAusgabe(ADHOC), 'adhoc')
  // Nur `-r-`, je mit und ohne „# “ vor der abgeleiteten Anforderung.
  assert.equal(signaturAusAusgabe('designated => cdhash H"67b9dda3082580ce41f9dc075fc6cc901189945b"\n'), 'adhoc')
  assert.equal(signaturAusAusgabe('# designated => cdhash H"67b9dda3082580ce41f9dc075fc6cc901189945b"'), 'adhoc')
  assert.equal(signaturAusAusgabe('designated => identifier "dev.coopdeck.app" and certificate leaf = H"65c7"'), 'fest')
  assert.equal(signaturAusAusgabe('Executable=/bin/ls\ndesignated => identifier "com.apple.ls" and anchor apple\n'), 'fest')
  // Nur `-dv`: ad hoc an der Zeile `Signature=adhoc`.
  assert.equal(signaturAusAusgabe('Identifier=a\nSignature=adhoc\nTeamIdentifier=not set'), 'adhoc')
  // Was nichts sagt.
  for (const x of ['', 'X: code object is not signed at all', '/tmp: bundle format unrecognized, invalid, or unsuitable', 'designated => ', 'designated => identifier "x"', 'kein designated => cdhash in dieser Zeile']) {
    assert.equal(signaturAusAusgabe(x), 'unbekannt', JSON.stringify(x))
  }
  assert.equal(signaturAusAusgabe(undefined as unknown as string), 'unbekannt')
})

test('Eigenes Bündel: nur unter macOS, nur aus Contents/MacOS, und nur, wenn der Code des Kerns darin liegt', () => {
  const app = '/Programme/Coop Deck.app'
  const prog = `${app}/Contents/MacOS/Coop Deck`
  const wurzel = `${app}/Contents/Resources/app`
  assert.equal(eigenesBuendelAus(prog, wurzel, 'darwin'), app)
  assert.equal(eigenesBuendelAus(prog, wurzel, 'linux'), null)
  // Entwicklungsstart (`electron .`): Electron.app aus node_modules, der Code liegt im Projekt.
  assert.equal(eigenesBuendelAus('/p/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron', '/p', 'darwin'), null)
  // Ein gewöhnliches Node.
  assert.equal(eigenesBuendelAus('/usr/local/bin/node', '/p', 'darwin'), null)
  // Helfer einer App oder eine andere App, deren Programm den Kern einer fremden Wurzel startet.
  assert.equal(eigenesBuendelAus(`${app}/Contents/Frameworks/X Helper.app/Contents/MacOS/X Helper`, wurzel, 'darwin'), null)
  assert.equal(eigenesBuendelAus('/Andere.app/Contents/MacOS/Andere', wurzel, 'darwin'), null)
  assert.equal(eigenesBuendelAus('', wurzel, 'darwin'), null)
})

test('Bestimmen: ohne Bündel kein codesign; Fehler und Zeitüberschreitung enden in unbekannt, ohne zu hängen', async () => {
  const app = '/Programme/Coop Deck.app'
  const um = { programm: `${app}/Contents/MacOS/Coop Deck`, wurzel: `${app}/Contents/Resources/app`, system: 'darwin' }
  let gerufen = 0
  const zaehlt = async () => { gerufen++; return FEST }
  assert.equal(await signaturBestimmen({ ...um, system: 'linux', codesign: zaehlt }), 'unbekannt')
  assert.equal(await signaturBestimmen({ ...um, wurzel: '/p', codesign: zaehlt }), 'unbekannt')
  assert.equal(gerufen, 0, 'ohne eigenes Bündel wird codesign nicht gestartet')
  assert.equal(await signaturBestimmen({ ...um, codesign: zaehlt }), 'fest')
  assert.equal(gerufen, 1)
  let bekam = ''
  assert.equal(await signaturBestimmen({ ...um, codesign: async (b) => { bekam = b; return ADHOC } }), 'adhoc')
  assert.equal(bekam, app)
  assert.equal(await signaturBestimmen({ ...um, codesign: async () => null }), 'unbekannt')
  assert.equal(await signaturBestimmen({ ...um, codesign: () => Promise.reject(new Error('kaputt')) }), 'unbekannt')
  assert.equal(await signaturBestimmen({ ...um, codesign: () => { throw new Error('sofort kaputt') } }), 'unbekannt')
  const t0 = Date.now()
  assert.equal(await signaturBestimmen({ ...um, ms: 100, codesign: () => new Promise(() => undefined) }), 'unbekannt')
  assert.ok(Date.now() - t0 < 2000, 'die Frist greift')
  // Im Test läuft ein gewöhnliches Node: kein Bündel, unbekannt.
  assert.equal(await signaturBestimmen({ wurzel: path.resolve(__dirname, '..') }), 'unbekannt')
})

test('Bestimmen mit dem echten codesign: ein ad hoc signiertes Bündel, ein unsigniertes', { skip: process.platform !== 'darwin' || !fs.existsSync('/usr/bin/codesign') }, async () => {
  const bau = (name: string) => {
    const app = path.join(tmp, `${name}.app`)
    fs.mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true })
    fs.mkdirSync(path.join(app, 'Contents', 'Resources', 'app'), { recursive: true })
    fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>CFBundleExecutable</key><string>${name}</string><key>CFBundleIdentifier</key><string>dev.coopdeck.probe.${name.toLowerCase()}</string></dict></plist>\n`)
    return { app, programm: path.join(app, 'Contents', 'MacOS', name), wurzel: path.join(app, 'Contents', 'Resources', 'app') }
  }
  // Ein Skript als Programm: codesign findet keine Signatur und endet mit Fehler.
  const ohne = bau('Ohne')
  fs.writeFileSync(ohne.programm, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  assert.equal(await signaturBestimmen({ programm: ohne.programm, wurzel: ohne.wurzel }), 'unbekannt')
  // Ein echtes Programm, ad hoc signiert (`-s -` braucht keinen Schlüsselbund).
  const adhoc = bau('Adhoc')
  fs.copyFileSync('/usr/bin/true', adhoc.programm)
  fs.chmodSync(adhoc.programm, 0o755)
  try { execFileSync('/usr/bin/codesign', ['-s', '-', '-f', adhoc.app], { stdio: 'ignore' }) } catch { return }
  assert.equal(await signaturBestimmen({ programm: adhoc.programm, wurzel: adhoc.wurzel }), 'adhoc')
})

test('Werte von außen: nur fest und adhoc, alles andere unbekannt', () => {
  assert.equal(signaturWert('fest'), 'fest')
  assert.equal(signaturWert('adhoc'), 'adhoc')
  for (const x of ['unbekannt', '', 'FEST', 'fest ', 'ad hoc', 'adhoc; rm -rf ~', '<b>fest</b>', undefined, null, 1, {}, ['fest']]) assert.equal(signaturWert(x), 'unbekannt', JSON.stringify(x))
})

/** Antwort des Prüfskripts von einem Mac mit laufendem Kern; `signatur` wie die Zeile `kernsignatur`, `null`: keine Zeile. */
function antwort(signatur: string | null, system = 'Darwin') {
  const werte: [string, string][] = [
    ['system', system], ['shell', '/bin/zsh'], ['pfad', 'anmeldeshell'], ['zustand', '/z'], ['programm', 'tmux\t/opt/bin/tmux'], ['programm', 'claude\t/opt/bin/claude'],
    ['rechner', JSON.stringify({ kennung: 'a'.repeat(32), name: 'dort' })], ['deck', 'zustand\t/z/bin/coop'],
    ['kern', 'laeuft\t4242'], ['kernfassung', '0.0.6+abcdef1234'], ['kernprotokoll', '1'],
    ...(signatur === null ? [] : [['kernsignatur', signatur] as [string, string]]),
    ['fassung', '0.0.6+abcdef1234'], ['protokoll', '1'], ['ende', 'ja'],
  ]
  return { code: 0, werte, fehler: '' }
}
const r = { name: 'dort', ziel: 'probe@dort', seit: '' }
const u = { eigeneKennung: () => 'f'.repeat(32), fassung: '0.0.6+abcdef1234', protokoll: 1 }
const schritt = (b: ReturnType<typeof bericht>) => b.schritte.find((s) => s.was === 'signatur')

test('rechner test: nennt die Signatur dort; ad hoc als Hinweis, kein Fehler', () => {
  const fest = bericht(r, antwort('fest'), u)
  assert.equal(fest.ok, true)
  assert.equal(schritt(fest)?.ok, true)
  assert.match(schritt(fest)!.text, /Signatur dort: fest/)
  const adhoc = bericht(r, antwort('adhoc'), u)
  assert.equal(adhoc.ok, true, 'ad hoc lässt den Test nicht scheitern')
  assert.equal(schritt(adhoc)?.ok, null)
  assert.match(schritt(adhoc)!.text, /ad hoc.*Lokales Netzwerk/)
  // Die Zeile steht nach dem Kern, und am Kern ändert sie nichts: ein Schritt „kern“, der laufende.
  const was = adhoc.schritte.map((s) => s.was)
  assert.equal(was.indexOf('signatur'), was.indexOf('kern') + 1)
  for (const b of [fest, adhoc, bericht(r, antwort('fest', 'Linux'), u)]) {
    const kern = b.schritte.filter((s) => s.was === 'kern')
    assert.equal(kern.length, 1, kern.map((s) => s.text).join('\n'))
    assert.match(kern[0].text, /Kern läuft \(PID 4242\)/)
  }
})

test('rechner test: ein Deck dort ohne diese Auskunft, oder Fremdes, ergibt „unbekannt“ und bricht nichts', () => {
  // Kern vor R-95: sein Zugang hat kein Feld `signatur`, die Zeile des Skripts ist leer.
  for (const roh of ['', null, 'irgendwas', 'fest\tadhoc', '"; rm -rf ~']) {
    const g = lesen(antwort(roh))
    assert.equal(g.kernSignatur, 'unbekannt', JSON.stringify(roh))
    const b = bericht(r, antwort(roh), u)
    assert.equal(b.ok, true, b.schritte.map((s) => s.text).join('\n'))
    assert.equal(schritt(b)?.ok, null)
    assert.match(schritt(b)!.text, /Signatur dort: unbekannt/)
  }
  // Linux dort: keine Zeile. Ohne laufenden Kern dort ebenso.
  assert.equal(schritt(bericht(r, antwort('fest', 'Linux'), u)), undefined)
  const ohneKern = antwort('fest')
  ohneKern.werte = ohneKern.werte.map(([k, v]) => (k === 'kern' ? [k, 'steht'] : [k, v]) as [string, string])
  assert.equal(schritt(bericht(r, ohneKern, u)), undefined)
})

test('Prüfskript: liest die Signatur aus dem Zugang dort; ohne Feld bleibt die Zeile leer', () => {
  const zeile = skript({ modus: 'pruefen' }).split('\n').find((z) => z.includes('aus kernsignatur'))
  assert.ok(zeile, 'Zeile kernsignatur fehlt')
  // Die Zeile mit /bin/sh gegen einen Zugang laufen lassen, wie das Skript dort.
  const z = path.join(tmp, 'dort')
  fs.mkdirSync(z, { recursive: true })
  const lauf = (zugang: object) => {
    fs.writeFileSync(path.join(z, 'oberflaeche-zugang.json'), JSON.stringify(zugang) + '\n')
    return execFileSync('/bin/sh', ['-c', `Z=${JSON.stringify(z)}\naus() { printf '%s|%s\\n' "$1" "$2"; }\neine() { tr '\\n\\t\\r' '   '; }\n${zeile}`]).toString().trim()
  }
  const grund = { pid: 1, port: 2, schluessel: 'ab', fassung: '0.0.6+abcdef1234', protokoll: 1, seit: 'x', ort: '/d' }
  assert.equal(lauf({ ...grund, signatur: 'adhoc' }), 'kernsignatur|adhoc')
  assert.equal(lauf({ ...grund, signatur: 'fest' }), 'kernsignatur|fest')
  assert.equal(lauf(grund), 'kernsignatur|')
})

after(() => fs.rmSync(tmp, { recursive: true, force: true }))
