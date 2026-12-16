/** R-77: Einstellungen für den Bau der App, ohne Bau und ohne Zertifikat geprüft. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { ausgabeOrdner, bautMac, builderArgumente, identitaetFinden, meldungFehlt, signatur } from '../scripts/app-einstellung.mjs'

const projekt = () => fs.mkdtempSync(path.join(os.tmpdir(), 'coop-app-bau-'))

// So sieht die Ausgabe von `security find-identity -v -p codesigning` aus (Fingerabdrücke erfunden).
const LISTE = `  1) 0123456789ABCDEF0123456789ABCDEF01234567 "Coop Deck Signatur"
  2) 89ABCDEF0123456789ABCDEF0123456789ABCDEF "Coop Deck Signatur alt"
     2 valid identities found
`

test('Ohne Einstellung: keine Signatur, Argumente wie vor R-77', () => {
  const w = projekt()
  assert.equal(signatur(w, {}), undefined)
  assert.deepEqual(builderArgumente(['--mac', 'dir', '--arm64'], '/aus', undefined), ['--mac', 'dir', '--arm64', '--config.directories.output=/aus'])
})

test('Signatur aus signatur.lokal: erste bedeutsame Zeile', () => {
  const w = projekt()
  fs.writeFileSync(path.join(w, 'signatur.lokal'), '# Identität für die Code-Signatur\n\n  Coop Deck Signatur  \nanderes\n')
  assert.deepEqual(signatur(w, {}), { wert: 'Coop Deck Signatur', quelle: 'signatur.lokal' })
  // Nur Kommentare: keine Einstellung.
  fs.writeFileSync(path.join(w, 'signatur.lokal'), '# leer\n\n')
  assert.equal(signatur(w, {}), undefined)
})

test('COOP_DECK_SIGNATUR hat Vorrang vor der Datei, leer gilt als nicht gesetzt', () => {
  const w = projekt()
  fs.writeFileSync(path.join(w, 'signatur.lokal'), 'Aus Datei\n')
  assert.deepEqual(signatur(w, { COOP_DECK_SIGNATUR: ' Aus Umgebung ' }), { wert: 'Aus Umgebung', quelle: 'COOP_DECK_SIGNATUR' })
  assert.deepEqual(signatur(w, { COOP_DECK_SIGNATUR: '  ' }), { wert: 'Aus Datei', quelle: 'signatur.lokal' })
})

test('Ausgabeordner wie bisher: Umgebung, Datei, Standard', () => {
  const w = projekt()
  assert.equal(ausgabeOrdner(w, {}), path.join(w, 'release'))
  fs.writeFileSync(path.join(w, 'release.lokal'), '# Ausgabe\n/irgendwo/release\n')
  assert.equal(ausgabeOrdner(w, {}), '/irgendwo/release')
  assert.equal(ausgabeOrdner(w, { COOP_DECK_RELEASE: 'rel' }), path.join(w, 'rel'))
})

test('Identität: genauer Name oder Fingerabdruck, kein Teilname', () => {
  assert.deepEqual(identitaetFinden('Coop Deck Signatur', LISTE), { hash: '0123456789ABCDEF0123456789ABCDEF01234567', name: 'Coop Deck Signatur' })
  assert.deepEqual(identitaetFinden('Coop Deck Signatur alt', LISTE)?.hash, '89ABCDEF0123456789ABCDEF0123456789ABCDEF')
  assert.equal(identitaetFinden('89abcdef0123456789abcdef0123456789abcdef', LISTE)?.name, 'Coop Deck Signatur alt')
  assert.equal(identitaetFinden('Coop Deck', LISTE), undefined)
  assert.equal(identitaetFinden('Coop Deck Signatur', '     0 valid identities found\n'), undefined)
})

test('Mit Identität: Identität, Abbruch statt Warnung, kein Zeitstempel', () => {
  const a = builderArgumente(['--mac', 'dir', '--arm64'], '/aus', '0123456789ABCDEF0123456789ABCDEF01234567')
  assert.deepEqual(a, [
    '--mac', 'dir', '--arm64', '--config.directories.output=/aus',
    '--config.mac.identity=0123456789ABCDEF0123456789ABCDEF01234567', '--config.forceCodeSigning=true', '--config.mac.timestamp=none',
  ])
  // Die gehärtete Laufzeit wird nicht eingeschaltet.
  assert.ok(!a.some((x) => x.includes('hardenedRuntime')))
})

test('Nur ein Bau für macOS wird signiert', () => {
  assert.equal(bautMac(['--mac', 'dir', '--arm64'], 'darwin'), true)
  assert.equal(bautMac(['--linux', 'AppImage'], 'darwin'), false)
  assert.equal(bautMac([], 'darwin'), true)
  assert.equal(bautMac([], 'linux'), false)
})

test('package.json: ohne Einstellung ad hoc, gehärtete Laufzeit aus', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
  assert.equal(pkg.build.mac.identity, '-')
  assert.equal(pkg.build.mac.hardenedRuntime, false)
  assert.equal(pkg.build.appId, 'dev.coopdeck.app')
})

test('Meldung bei fehlender Identität nennt Namen, Quelle und den Abbruch', () => {
  const m = meldungFehlt('Coop Deck Signatur', 'signatur.lokal')
  assert.match(m, /„Coop Deck Signatur“/)
  assert.match(m, /signatur\.lokal/)
  assert.match(m, /bricht ab/)
  assert.match(m, /security find-identity -v -p codesigning/)
})
