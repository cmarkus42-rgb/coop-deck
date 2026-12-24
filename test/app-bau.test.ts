/** R-77: Einstellungen für den Bau der App, ohne Bau und ohne Zertifikat geprüft. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { ausgabeOrdner, bautMac, builderArgumente, identitaetFinden, meldungFehlt, meldungGesperrt, schluesselbundBereit, schluesselbunde, signatur } from '../scripts/app-einstellung.mjs'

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

// Nach dem Bau (R-77): was codesign über die fertige App sagt. Ausgaben gekürzt nach echten Läufen.
const FEST_D = `Executable=/x/Coop Deck.app/Contents/MacOS/Coop Deck
Identifier=dev.coopdeck.app
CodeDirectory v=20400 size=425 flags=0x0(none) hashes=3+7 location=embedded
Signature size=1640
Authority=Coop Deck Signatur
designated => identifier "dev.coopdeck.app" and certificate leaf = H"0123456789abcdef0123456789abcdef01234567"
`
const ADHOC_D = `Executable=/x/Coop Deck.app/Contents/MacOS/Coop Deck
Identifier=Electron
CodeDirectory v=20400 size=392 flags=0x20002(adhoc,linker-signed) hashes=9+0 location=embedded
Signature=adhoc
designated => cdhash H"cd3d7c4e00fb94f02c53a17dcd86cf1e8203bfcc"
`

test('Nach dem Bau: richtig signiert nur mit der eingestellten Identität und bestandener Prüfung', async () => {
  const { signaturPruefen, meldungUnsigniert } = await import('../scripts/app-einstellung.mjs')
  const hash = '0123456789ABCDEF0123456789ABCDEF01234567'
  assert.equal(signaturPruefen(FEST_D, hash, true), undefined)
  assert.match(signaturPruefen(FEST_D, hash, false)!, /verify/)
  assert.match(signaturPruefen(FEST_D, '89ABCDEF0123456789ABCDEF0123456789ABCDEF', true)!, /anderen Zertifikat/)
  // So kam die App über SSH heraus: electron-builder meldete „signing“, codesign durfte den Schlüssel nicht benutzen.
  assert.match(signaturPruefen(ADHOC_D, hash, true)!, /ad hoc/)
  assert.match(signaturPruefen('Executable=/x\n', hash, true)!, /keine Signatur/)
  assert.match(meldungUnsigniert('/a/X.app', 'grund', '/a.unsigniert'), /SSH/)
})

test('Schlüsselbund der Identität: offen, mit leerem Passwort entsperrt, gesperrt, Anmelde-Schlüsselbund nie versucht', () => {
  const H = '0123456789ABCDEF0123456789ABCDEF01234567'
  const liste = '    "/x/login.keychain-db"\n    "/x/eigen.keychain-db"\n'
  assert.deepEqual(schluesselbunde(liste), ['/x/login.keychain-db', '/x/eigen.keychain-db'])
  const welt = (wo: string, offen: boolean, leeresPasswort: boolean) => {
    const rufe: string[][] = []
    let auf = offen
    const lauf = (a: string[]) => {
      rufe.push(a)
      if (a[0] === 'list-keychains') return { status: 0, stdout: liste }
      if (a[0] === 'find-identity') return { status: 0, stdout: a[3] === wo ? `  1) ${H.toLowerCase()} "Probe"\n` : '     0 identities found\n' }
      if (a[0] === 'show-keychain-info') return { status: auf ? 0 : 36, stdout: '' }
      if (a[0] === 'unlock-keychain') { if (leeresPasswort) auf = true; return { status: leeresPasswort ? 0 : 51, stdout: '' } }
      return { status: 1, stdout: '' }
    }
    return { lauf, rufe }
  }
  let w = welt('/x/eigen.keychain-db', true, true)
  assert.deepEqual(schluesselbundBereit(H, w.lauf), { art: 'offen', pfad: '/x/eigen.keychain-db' })
  assert.ok(!w.rufe.some((a) => a[0] === 'unlock-keychain'))
  w = welt('/x/eigen.keychain-db', false, true)
  assert.deepEqual(schluesselbundBereit(H, w.lauf), { art: 'entsperrt', pfad: '/x/eigen.keychain-db' })
  w = welt('/x/eigen.keychain-db', false, false)
  assert.deepEqual(schluesselbundBereit(H, w.lauf), { art: 'gesperrt', pfad: '/x/eigen.keychain-db' })
  w = welt('/x/login.keychain-db', false, true)
  assert.deepEqual(schluesselbundBereit(H, w.lauf), { art: 'gesperrt', pfad: '/x/login.keychain-db' })
  assert.ok(!w.rufe.some((a) => a[0] === 'unlock-keychain'), 'am Anmelde-Schlüsselbund wird kein Passwort probiert')
  w = welt('/nirgends', false, true)
  assert.deepEqual(schluesselbundBereit(H, w.lauf), { art: 'unbekannt' })
  assert.match(meldungGesperrt('Probe', '/x/eigen.keychain-db'), /security unlock-keychain "\/x\/eigen\.keychain-db"/)
})
