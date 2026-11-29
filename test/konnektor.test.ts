import { test } from 'node:test'
import assert from 'node:assert/strict'
import { angemeldet, aufrufPruefen, bildAusDataUrl, ruecksprung, GRENZEN } from '../src/core/konnektor'

const cockpit = { typ: 'web', url: 'http://127.0.0.1:8740', konnektor: { version: 1, refs: 'modell:' } }

test('Konnektor: nur angemeldete web-Artefakte und nur von ihrer Herkunft', () => {
  assert.equal(angemeldet(cockpit, 'http://127.0.0.1:8740/projekt/x#blick'), true)
  assert.equal(angemeldet(cockpit, 'http://127.0.0.1:8741/'), false, 'anderer Port')
  assert.equal(angemeldet(cockpit, 'http://localhost:8740/'), false, 'anderer Name')
  assert.equal(angemeldet(cockpit, 'https://example.org/'), false, 'weggesurft')
  assert.equal(angemeldet({ ...cockpit, konnektor: undefined }, 'http://127.0.0.1:8740/'), false, 'nicht angemeldet')
  assert.equal(angemeldet({ ...cockpit, konnektor: { version: 2 } }, 'http://127.0.0.1:8740/'), false, 'unbekannte Fassung')
  assert.equal(angemeldet({ ...cockpit, typ: 'frei' }, 'http://127.0.0.1:8740/'), false, 'kein web-Artefakt')
  assert.equal(angemeldet(null, 'http://127.0.0.1:8740/'), false)
})

test('Konnektor: Bezug bleibt undurchsichtig und ungekürzt', () => {
  const lang = 'modell:auge-kamera/k10?teile=' + Array.from({ length: 40 }, (_, i) => `teil${i}`).join(',') + '&blick=kam:1,2,3,0,0,0&farben=a|b'
  assert.ok(lang.length > 300)
  assert.deepEqual(aufrufPruefen('bezug', { ref: lang, label: 'K10' }), { aufruf: 'bezug', ref: lang, label: 'K10' })
  assert.equal(aufrufPruefen('bezug', { ref: 'x'.repeat(GRENZEN.ref + 1) }), null, 'zu lang')
  assert.equal(aufrufPruefen('bezug', { ref: 'a\nb' }), null, 'Steuerzeichen')
  assert.equal(aufrufPruefen('bezug', { ref: 42 }), null)
  assert.equal(aufrufPruefen('loeschen', {}), null, 'unbekannter Aufruf')
})

test('Konnektor: Rückmeldung wird geprüft, Bild nur als PNG', () => {
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]).toString('base64')
  const r = aufrufPruefen('rueckmeldung', { text: 'Kante zu scharf', refs: ['modell:a/1', { ref: 'modell:a/2', label: 'Arm' }, { ref: '' }], bild: png })
  assert.deepEqual(r, { aufruf: 'rueckmeldung', text: 'Kante zu scharf', refs: [{ ref: 'modell:a/1', label: undefined }, { ref: 'modell:a/2', label: 'Arm' }], bild: png })
  assert.equal(bildAusDataUrl(png)?.length, 10)
  assert.equal(bildAusDataUrl('data:image/png;base64,' + Buffer.from('<svg/>').toString('base64')), undefined, 'kein PNG')
  const svg = aufrufPruefen('rueckmeldung', { text: 'x', bild: 'data:image/svg+xml;base64,PHN2Zy8+' })
  assert.equal(svg && 'bild' in svg ? svg.bild : undefined, undefined)
  assert.equal(aufrufPruefen('rueckmeldung', { text: '  ' }), null, 'leer')
})

test('Konnektor: Rücksprung über den Bezug, sonst über die Adresse', () => {
  const v = { artefakt: 'cad-cockpit', adresse: 'http://127.0.0.1:8740/#k10', ref: 'modell:a/1', zeit: 1 }
  assert.deepEqual(ruecksprung(v, true), { ref: 'modell:a/1' })
  assert.deepEqual(ruecksprung(v, false), { adresse: 'http://127.0.0.1:8740/#k10' })
  assert.deepEqual(ruecksprung({ ...v, ref: undefined }, true), { adresse: 'http://127.0.0.1:8740/#k10' })
})
