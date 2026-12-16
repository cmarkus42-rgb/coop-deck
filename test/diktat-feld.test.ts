/** R-94: Diktat in Felder eines Artefakts. Was die Ansicht dem Deck meldet und wann ein Feld als Ziel gilt. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { ansichtMeldung, ansichtTaste, feldArt, feldSichtbar, feldVomMenschen, GESTE_MS, mitLeer } from '../src/core/diktat-feld'

test('Feldarten: Text ja, Kennwort, Zahl, gesperrt und schreibgeschützt nein', () => {
  assert.equal(feldArt({ tag: 'INPUT', type: 'text' }), 'zeile')
  assert.equal(feldArt({ tag: 'INPUT' }), 'zeile')
  for (const type of ['search', 'email', 'url', 'tel']) assert.equal(feldArt({ tag: 'input', type }), 'zeile')
  for (const type of ['password', 'number', 'date', 'checkbox', 'file', 'hidden']) assert.equal(feldArt({ tag: 'input', type }), null)
  assert.equal(feldArt({ tag: 'input', type: 'text', readOnly: true }), null)
  assert.equal(feldArt({ tag: 'input', type: 'text', disabled: true }), null)
  assert.equal(feldArt({ tag: 'TEXTAREA' }), 'mehrzeilig')
  assert.equal(feldArt({ tag: 'textarea', readOnly: true }), null)
  assert.equal(feldArt({ tag: 'DIV', editierbar: true }), 'mehrzeilig')
  assert.equal(feldArt({ tag: 'DIV' }), null)
  assert.equal(feldArt({ tag: 'BUTTON' }), null)
})

test('Ein Feld, das die Seite selbst fokussiert, ist kein Ziel', () => {
  const klick = (o: Partial<{ zeit: number; tab: boolean; aufFeld: boolean }> = {}) => ({ zeit: 9_800, tab: false, aufFeld: true, ...o })
  // Klick auf das Feld (oder seine Beschriftung) kurz davor: ja.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: klick(), blieb: false, sichtbar: true }), true)
  // Tab ins Feld: ja.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: klick({ tab: true, aufFeld: false }), blieb: false, sichtbar: true }), true)
  // Ohne Geste, etwa Autofokus beim Laden oder ein Fokus aus einem Zeitgeber: nein.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: null, blieb: false, sichtbar: true }), false)
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: klick({ zeit: 10_000 - GESTE_MS }), blieb: false, sichtbar: true }), false)
  // Das gewählte Feld behält den Fokus (etwa über einen Fensterwechsel): bleibt Ziel.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: null, blieb: true, sichtbar: false }), true)
})

test('R-96: ein Klick anderswo macht ein Feld, das die Seite danach fokussiert, nicht zum Ziel', () => {
  // Klick auf einen Knopf, die Seite setzt den Fokus sofort selbst in ein (verstecktes) Feld.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: { zeit: 9_990, tab: false, aufFeld: false }, blieb: false, sichtbar: true }), false)
  // Das früher gewählte Feld, nachdem der Fokus es verlassen hat und die Seite ihn zurückholt: blieb ist dann falsch.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: { zeit: 9_990, tab: false, aufFeld: false }, blieb: false, sichtbar: true }), false)
})

test('R-96: die Zwischenablage geht nie von selbst in ein Feld einer Seite', () => {
  // Der Kanal zur Ansicht kennt kein Einfügen ohne Leerzeichenregel mehr, und das Deck liest die Ablage dafür nicht.
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'app.tsx'), 'utf8')
  const fall = app.slice(app.indexOf("case 'einfuegen':"), app.indexOf("case 'session-vor'"))
  assert.ok(fall.length > 50, 'Fall einfuegen nicht gefunden')
  assert.ok(!/anAnsicht\(/.test(fall), 'einfuegen schreibt in eine Ansicht')
  assert.ok(fall.indexOf('if (ans)') < fall.indexOf('ablageText'), 'Ablage wird gelesen, bevor das Ziel geprüft ist')
  const vorspann = fs.readFileSync(path.join(__dirname, '..', 'src', 'shell', 'ansicht-preload.ts'), 'utf8')
  assert.ok(!/\.roh\b/.test(vorspann))
})

test('R-96: unsichtbare Felder und abgefangenes Tab wählen kein Feld', () => {
  const g = { zeit: 9_990, tab: false, aufFeld: true }
  // Klick auf eine Beschriftung, deren Feld unsichtbar ist: nein.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: g, blieb: false, sichtbar: false }), false)
  // Tab, das die Seite abgefangen hat (sie setzt den Fokus selbst): nein.
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: { zeit: 9_990, tab: true, aufFeld: false, abgefangen: true }, blieb: false, sichtbar: true }), false)
  assert.equal(feldVomMenschen({ jetzt: 10_000, geste: { zeit: 9_990, tab: true, aufFeld: false, abgefangen: false }, blieb: false, sichtbar: true }), true)
  const r = { breite: 200, hoehe: 24, links: 10, oben: 10, rechts: 210, unten: 34, fensterBreite: 800, fensterHoehe: 600, sichtbar: true, deckkraft: 1, getroffen: true }
  assert.equal(feldSichtbar(r), true)
  assert.equal(feldSichtbar({ ...r, sichtbar: false }), false, 'durchsichtig oder ausgeblendet')
  assert.equal(feldSichtbar({ ...r, breite: 1, hoehe: 1 }), false, 'winzig')
  assert.equal(feldSichtbar({ ...r, links: -9999, rechts: -9799 }), false, 'links außerhalb')
  assert.equal(feldSichtbar({ ...r, oben: 5000, unten: 5024 }), false, 'unterhalb der Ansicht')
  assert.equal(feldSichtbar({ ...r, oben: -10, unten: 14 }), true, 'halb angeschnitten')
  assert.equal(feldSichtbar({ ...r, deckkraft: 0.1 }), false, 'fast durchsichtig über die Vorfahren')
  assert.equal(feldSichtbar({ ...r, deckkraft: 0.5 }), true)
  assert.equal(feldSichtbar({ ...r, deckkraft: Number.NaN }), false)
  assert.equal(feldSichtbar({ ...r, getroffen: false }), false, 'verdeckt oder weggeschnitten')
})

test('Leerzeichen vor einem Diktat nur, wo es fehlt', () => {
  assert.equal(mitLeer('', 'Hallo'), 'Hallo')
  assert.equal(mitLeer('Text', 'weiter'), ' weiter')
  assert.equal(mitLeer('Text ', 'weiter'), 'weiter')
  assert.equal(mitLeer('Zeile\n', 'weiter'), 'weiter')
  assert.equal(mitLeer('Text', ' weiter'), ' weiter')
})

test('Tasten: ⇧⌘D und ⇧⌘H auf dem Mac, Strg+Umschalt unter Linux, nur echte', () => {
  const e = (o: Partial<Parameters<typeof ansichtTaste>[0]>) => ({ key: 'd', metaKey: false, ctrlKey: false, shiftKey: true, altKey: false, isTrusted: true, ...o })
  assert.equal(ansichtTaste(e({ metaKey: true }), true), 'diktat')
  assert.equal(ansichtTaste(e({ metaKey: true, key: 'H' }), true), 'zuhoeren')
  assert.equal(ansichtTaste(e({ ctrlKey: true }), false), 'diktat')
  assert.equal(ansichtTaste(e({ ctrlKey: true }), true), null)
  assert.equal(ansichtTaste(e({ metaKey: true }), false), null)
  assert.equal(ansichtTaste(e({ metaKey: true, shiftKey: false }), true), null)
  assert.equal(ansichtTaste(e({ metaKey: true, altKey: true }), true), null)
  assert.equal(ansichtTaste(e({ metaKey: true, key: 'k' }), true), null)
  // Ein Ereignis aus einem Skript der Seite zählt nicht.
  assert.equal(ansichtTaste(e({ metaKey: true, isTrusted: false }), true), null)
})

test('Grenze: von der Ansicht kommt nur ja/nein und ein Befehl aus der festen Liste', () => {
  assert.deepEqual(ansichtMeldung('coop-feld', true), { art: 'feld', an: true })
  // Alles, was kein echtes true ist, gilt als „kein Feld“, auch Text oder ein Objekt.
  assert.deepEqual(ansichtMeldung('coop-feld', 'geheim'), { art: 'feld', an: false })
  assert.deepEqual(ansichtMeldung('coop-feld', { inhalt: 'x' }), { art: 'feld', an: false })
  assert.deepEqual(ansichtMeldung('coop-taste', 'diktat'), { art: 'taste', taste: 'diktat' })
  assert.deepEqual(ansichtMeldung('coop-taste', 'zuhoeren'), { art: 'taste', taste: 'zuhoeren' })
  assert.equal(ansichtMeldung('coop-taste', 'senden'), null)
  assert.equal(ansichtMeldung('coop-taste', { aktion: 'diktat' }), null)
  assert.deepEqual(ansichtMeldung('coop-diktat-ergebnis', true), { art: 'ergebnis', ok: true })
  assert.deepEqual(ansichtMeldung('coop-diktat-ergebnis', 'ja'), { art: 'ergebnis', ok: false })
  assert.equal(ansichtMeldung('coop-irgendwas', true), null)
})

test('Vorspann: die Kanäle des Diktats tragen nur Wahrheitswerte und feste Namen, keinen Inhalt der Seite', () => {
  const q = fs.readFileSync(path.join(__dirname, '..', 'src', 'shell', 'ansicht-preload.ts'), 'utf8')
  const teil = q.slice(q.indexOf('// --- Diktat in Felder der Seite (R-94)'))
  assert.ok(teil.length > 100, 'Abschnitt R-94 im Vorspann fehlt')
  const sendungen = [...teil.matchAll(/sendToHost\(([^)]*)\)/g)].map((m) => m[1].trim())
  assert.deepEqual(sendungen, ["'coop-feld', an", "'coop-diktat-ergebnis', ok", "'coop-taste', taste"])
  // Die drei Werte sind boolean bzw. AnsichtTaste; der Abschnitt stellt der Seite nichts bereit.
  assert.ok(!/exposeInMainWorld/.test(teil))
})
