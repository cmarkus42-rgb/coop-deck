// Heimat wechseln gegen einen älteren Kern (R-72 mit R-75): Der andere Rechner kennt die Methoden des Wechsels nicht.
// Nachgestellt wie in `verbindung.ts`: Was er kann, steht in `fehlt` der Lage, und ein Aufruf einer Methode, die er nicht
// kennt, scheitert hier sofort mit „zu alt“, ohne hinauszugehen. Erwartet: Die Verbindung bleibt, kein Aufruf des
// Wechsels geht hinaus, Holen und Geben werden mit „kann das noch nicht“ verweigert, nichts ist gesperrt, nichts steht
// im Eingang. Gegen einen echten älteren Stand: fern-gegenstelle.test.ts (mit COOP_DECK_GEGENSTELLE).
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-wechsel-alt-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-wechsel-alt-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Fahrer = typeof import('../src/core/fern/wechsel')
type Pr = typeof import('../src/core/fern/protokoll')
type Vb = typeof import('../src/core/fern/verbindung')
let deckMod: DeckMod, fahrer: Fahrer, pr: Pr, vb: Vb

before(async () => {
  deckMod = await import('../src/core/deck')
  fahrer = await import('../src/core/fern/wechsel')
  pr = await import('../src/core/fern/protokoll')
  vb = await import('../src/core/fern/verbindung')
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const B = 'b'.repeat(32)
const FASSUNG_ALT = '0.0.7+aaaaaa1111'

function projektOrdner(name: string, kennung: string): string {
  const o = path.join(tmp, 'projekte', name)
  fs.mkdirSync(path.join(o, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(o, '.coop', 'project.json'), JSON.stringify({ format: 1, id: kennung, name }))
  return o
}

/**
 * Ein Kern mit Fernprotokoll 1 ohne die Ergänzung R-72: Seine Fähigkeiten sind der Abdruck ohne sie, und `ruf` verhält
 * sich wie `Verbindung.ruf` (unbekannte Methode: sofort „zu alt“). Jeder Aufruf, der hinausgeht, steht in `hinaus`.
 */
function altesGegenueber() {
  const r72 = new Set(pr.ABDRUCK[1].ergaenzungen.filter((e) => e.was === 'R-72').flatMap((e) => e.methoden ?? []))
  assert.ok(r72.has('wechselAbgleich') && r72.has('fensterOffen'), 'R-72 steht als Ergänzung im Abdruck')
  const voll = pr.abdruckVoll(1)!
  const g = pr.gegenueberLesen({ protokoll: 1, methoden: voll.methoden.filter((m) => !r72.has(m)), ereignisse: voll.ereignisse }, 1, FASSUNG_ALT)
  const fehlt = pr.fehltDort(g)
  const hinaus: string[] = []
  const versucht: string[] = []
  const lage = { name: 'alt', ziel: 'probe@alt', kennung: B, zustand: 'verbunden', seit: '', orte: {}, fassung: { hier: 'quelltext', dort: FASSUNG_ALT }, protokoll: { hier: 1, dort: 1 }, fehlt }
  const ferne = {
    on: () => undefined,
    lage: () => [lage],
    verbunden: () => ['alt'],
    ruf: async (_name: string, methode: string) => {
      versucht.push(methode)
      if (!g.methoden.includes(methode)) throw new vb.ZuAlt(`Dafür ist das Deck auf alt zu alt (Fassung ${FASSUNG_ALT}): es kennt „${methode}“ noch nicht.`)
      hinaus.push(methode)
      if (methode === 'projekte') return [{ id: 'dort-1', name: 'Atlas', kennung: 'atlas-1234', heimat: { lage: 'hier', festgelegt: false } }]
      if (methode === 'sitzungenListe') return []
      if (methode === 'heimatAbgleich') return []
      throw new Error(`nicht nachgestellt: ${methode}`)
    },
  }
  return { ferne, lage, hinaus, versucht, fehlt }
}

test('Gegen einen Kern ohne Wechsel: Verbindung bleibt, nichts geht hinaus, Holen und Geben sagen „kann das noch nicht“, nichts gesperrt, nichts im Eingang', async () => {
  const deck = new deckMod.Deck()
  const ordner = projektOrdner('Reise', 'reise-1234')
  const p = deck.projekte.hinzufuegen(ordner)!
  const alt = altesGegenueber()
  assert.ok(fahrer.WECHSEL_FERN.every((m) => alt.fehlt.methoden.includes(m)), 'die Lage nennt, was dort fehlt')
  const w = new fahrer.Wechselfahrer(deck, alt.ferne as never, 1e9)
  assert.equal(w.kann('alt'), false)
  const eingangVorher = deck.eingang().length

  // Der regelmäßige Abgleich schickt nichts hinaus, nicht einmal einen Versuch.
  await w.abgleichen('alt')
  assert.deepEqual(alt.versucht.filter((m) => m.startsWith('wechsel')), [])

  // Geben: verweigert mit Namen und Fassung dort; kein Wechsel, nicht gesperrt, offen wie vorher.
  await assert.rejects(w.starten({ projekte: [p.kennung!], nach: 'alt' }), (e: Error) => /alt kann das noch nicht/.test(e.message) && e.message.includes(FASSUNG_ALT))
  assert.deepEqual(deck.wechsel.liste(), [])
  assert.equal(deck.heimatSperre(p), null)
  assert.doesNotThrow(() => deck.projekt(p.id))

  // Holen: das Projekt liegt dort und ist dort beheimatet; die Zeile sagt, dass der Rechner es noch nicht kann.
  const text = await w.starten({ projekte: ['atlas-1234'], nach: 'hier', ziel: path.join(tmp, 'projekte', 'Atlas') })
  assert.match(text, /alt kann das noch nicht/)
  assert.deepEqual(deck.wechsel.liste(), [])
  assert.ok(!fs.existsSync(path.join(tmp, 'projekte', 'Atlas')), 'kein Zielordner angelegt')

  // Über coop: die Frage wartet wie immer auf den Klick; nach dem Klick dieselbe Antwort, kein Wechsel.
  const r = await deck.befehl(['projekt', 'heimat', 'wechseln', 'alt'], { projektPfad: ordner })
  assert.equal(r.code, 0, r.aus)
  const frage = [...deck.wechsel.fragen.values()].find((f) => f.art === 'befehl')!
  assert.match(await w.antworten(frage.id, true), /alt kann das noch nicht/)
  assert.deepEqual(deck.wechsel.liste(), [])

  // Der Dialog erfährt es vorher: kann nicht, und dort wird nicht nach dem Fenster gefragt.
  const o = await w.optionen({ pid: p.id })
  assert.equal(o.rechner[0].kann, false)
  assert.equal(o.rechner[0].fassung, FASSUNG_ALT)
  assert.equal(o.rechner[0].fenster, undefined)

  // Was hinausging, kennt der alte Kern; ein Wechsel-Aufruf war nie darunter, auch nicht `fensterOffen`.
  assert.deepEqual(alt.versucht.filter((m) => m.startsWith('wechsel') || m === 'fensterOffen'), [])
  assert.ok(alt.hinaus.every((m) => m === 'projekte' || m === 'sitzungenListe'), alt.hinaus.join(', '))
  // Kein Fehler im Eingang: höchstens die eine Frage aus coop, und die ist beantwortet.
  assert.equal(deck.eingang().length, eingangVorher)
  assert.equal(alt.lage.zustand, 'verbunden')
})

test('Fernprotokoll: der Wechsel ist eine Ergänzung (R-72) in eigener Fassung, ohne neue Nummer', () => {
  assert.equal(pr.PROTOKOLL_NUMMER, 1)
  const e = pr.ABDRUCK[1].ergaenzungen.find((x) => x.was === 'R-72')!
  assert.deepEqual([...e.methoden!].sort(), [...e.nurAlsErsatz!].sort(), 'jede Methode des Wechsels nur in eigener Fassung')
  assert.ok(fahrer.WECHSEL_FERN.every((m) => e.methoden!.includes(m)))
})
