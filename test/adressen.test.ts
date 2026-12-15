/** Ansichten rechts nach einem Neustart des Kerns: neuer Port, neues Token (`src/ui/adressen.ts`). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { nachNeustart, type KernStand } from '../src/ui/adressen'
import { herkunft } from '../src/shell/cookie-grenze'

const alt: KernStand = { basis: 'http://127.0.0.1:51000', token: 'a'.repeat(48), fern: [{ name: 'mini', basis: 'http://mini.fern.localhost:51000', token: 'f1' }] }
const neu: KernStand = { basis: 'http://127.0.0.1:52000', token: 'b'.repeat(48), fern: [{ name: 'mini', basis: 'http://mini.fern.localhost:52000', token: 'f2' }] }
const lese = (pid: string) => (pid === 'p1' ? `${neu.basis}/u/neuekennung/p/p1` : undefined)

test('Neustart des Kerns: eigene Seiten ziehen auf den neuen Port, ohne alten Schlüssel; Pfad, Abfrage und Anker bleiben', () => {
  const n = nachNeustart(`${alt.basis}/p/p1/a/roadmap/?x=1&t=${alt.token}#R-3`, alt, neu, lese)
  assert.equal(n, `${neu.basis}/p/p1/a/roadmap/?x=1#R-3`)
  // Dort geht das Cookie des Decks hin, und nur dort (die Schutzregel der Hülle bleibt, wie sie ist).
  assert.equal(herkunft(n!, 52000), 'deck')
  assert.equal(herkunft(`${alt.basis}/p/p1/a/roadmap/`, 52000), 'fremd', 'die alte Adresse bekäme kein Cookie mehr: daher „Kein Zugriff“')
  assert.equal(nachNeustart(`${alt.basis}/hilfe/`, alt, neu, lese), `${neu.basis}/hilfe/`)
})

test('Neustart des Kerns: Projektinhalt unter /u/ bekommt die neue Lesekennung; ohne sie bleibt die Adresse', () => {
  assert.equal(nachNeustart(`${alt.basis}/u/altekennung/p/p1/a/frei/index.html`, alt, neu, lese), `${neu.basis}/u/neuekennung/p/p1/a/frei/index.html`)
  assert.equal(nachNeustart(`${alt.basis}/u/altekennung/p/p1/f/bild%20a.png`, alt, neu, lese), `${neu.basis}/u/neuekennung/p/p1/f/bild%20a.png`)
  assert.equal(nachNeustart(`${alt.basis}/u/altekennung/p/p1/a/frei/`, alt, neu, lese), `${neu.basis}/u/neuekennung/p/p1/a/frei/`)
  assert.equal(nachNeustart(`${alt.basis}/u/altekennung/p/p2/f/x.txt`, alt, neu, lese), null, 'unbekanntes Projekt')
  assert.equal(nachNeustart(`${alt.basis}/u/k/d/system/README.md`, alt, neu, lese), null)
})

test('Neustart des Kerns: Seiten eines anderen Rechners ziehen mit, sobald er dort wieder Seiten hat', () => {
  const n = nachNeustart('http://mini.fern.localhost:51000/p/x/a/roadmap/?t=f1', alt, neu, lese)
  assert.equal(n, 'http://mini.fern.localhost:52000/p/x/a/roadmap/')
  assert.equal(herkunft(n!, 52000), 'fern')
  assert.equal(nachNeustart('http://mini.fern.localhost:51000/p/x/a/roadmap/', alt, { ...neu, fern: [] }, lese), null, 'noch nicht verbunden: bleibt')
})

test('Neustart des Kerns: Fremdes und Unverändertes bleibt, wie es ist', () => {
  assert.equal(nachNeustart('https://example.org/?t=1', alt, neu, lese), null)
  assert.equal(nachNeustart('http://127.0.0.1:3000/', alt, neu, lese), null, 'ein Dienst auf einem anderen Port')
  assert.equal(nachNeustart(`http://ich:pw@127.0.0.1:51000/p/p1/a/r/`, alt, neu, lese), null)
  assert.equal(nachNeustart(`${alt.basis}/p/p1/a/r/`, alt, alt, lese), null, 'nur neu verbunden, derselbe Kern')
  assert.equal(nachNeustart('about:blank', alt, neu, lese), null)
})
