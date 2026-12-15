// Verwaltung der Projekte aus der Projektleiste (R-82): Umbenennen eines Projekts, das nicht offen ist; aus der Liste
// entfernen, ohne dass es beim nächsten Suchen von selbst zurückkommt; wieder hinzufügen über „Verzeichnis hinzufügen“.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-projektverwaltung-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-projektverwaltung-${process.pid}`

type Pr = typeof import('../src/core/projekte')
type DeckMod = typeof import('../src/core/deck')
type Tm = typeof import('../src/core/tmux/manager')
let pr: Pr, deckMod: DeckMod, tm: Tm

before(async () => {
  pr = await import('../src/core/projekte')
  deckMod = await import('../src/core/deck')
  tm = await import('../src/core/tmux/manager')
})

after(async () => {
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** Ein Sammelordner mit zwei Projekten, die das Suchen findet: eins mit `.git`, eins mit Kennung in `.coop/project.json`. */
function sammelordner(name: string): { wurzel: string; alpha: string; beta: string } {
  const wurzel = path.join(tmp, name)
  const alpha = path.join(wurzel, 'Alpha')
  const beta = path.join(wurzel, 'Beta')
  fs.mkdirSync(path.join(alpha, '.git'), { recursive: true })
  fs.mkdirSync(path.join(beta, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(beta, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'beta-kennung-1', dienste: [] }))
  fs.writeFileSync(path.join(beta, 'README.md'), '# Beta\n')
  return { wurzel, alpha, beta }
}

/** Alles unter einem Ordner mit Inhalt, um zu zeigen, dass nichts angefasst wurde. */
function abbild(o: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) { aus.push(`${path.relative(o, f)}/`); gehe(f) } else aus.push(`${path.relative(o, f)} ${fs.readFileSync(f, 'utf-8')}`)
    }
  }
  gehe(o)
  return aus.join('\n')
}

test('Umbenennen eines Projekts, das nicht offen ist: der Name steht in .coop/project.json, leer heißt wieder Ordnername', () => {
  const { wurzel, alpha } = sammelordner('w-umbenennen')
  const P = new pr.Projekte(path.join(tmp, 'reg-umbenennen.json'))
  P.setWurzeln([wurzel])
  P.suchen()
  const a = P.liste().find((p) => p.pfad === alpha)!
  assert.equal(a.name, 'Alpha')
  assert.equal(a.hatCoop, false)

  assert.equal(P.umbenennen(a.id, '  Neuer   Name ')!.name, 'Neuer Name')
  assert.equal(JSON.parse(fs.readFileSync(path.join(alpha, '.coop', 'project.json'), 'utf-8')).name, 'Neuer Name')
  // Der Name reist mit dem Ordner, nicht mit dem Register: ein frisch gelesenes Register kennt ihn auch.
  assert.equal(new pr.Projekte(path.join(tmp, 'reg-umbenennen.json')).get(a.id)!.name, 'Neuer Name')

  assert.equal(P.umbenennen(a.id, '')!.name, 'Alpha')
  assert.equal(JSON.parse(fs.readFileSync(path.join(alpha, '.coop', 'project.json'), 'utf-8')).name, undefined)
})

test('Aus der Liste entfernen: keine Datei wird angefasst, das Suchen bringt es nicht zurück, „Verzeichnis hinzufügen“ schon', () => {
  const { wurzel, alpha, beta } = sammelordner('w-vergessen')
  const reg = path.join(tmp, 'reg-vergessen.json')
  const P = new pr.Projekte(reg)
  P.setWurzeln([wurzel])
  P.suchen()
  const b = P.liste().find((p) => p.pfad === beta)!
  assert.equal(b.id, 'beta-kennung-1')
  P.aendern(b.id, { favorit: true })
  const vorher = abbild(wurzel)

  assert.equal(P.vergessen(b.id), true)
  assert.equal(P.vergessen(b.id), false, 'ein zweites Mal: nichts mehr zu vergessen')
  const da = (X: InstanceType<Pr['Projekte']>) => X.liste().some((p) => p.pfad === beta)
  assert.equal(da(P), false)
  assert.equal(P.get(b.id), null)
  assert.equal(abbild(wurzel), vorher, 'keine Datei gelöscht oder geschrieben')

  // Das automatische Suchen, auch mit frisch gelesenem Register und neu gesetzten Sammelordnern, bringt es nicht zurück.
  P.suchen()
  assert.equal(da(P), false)
  const P2 = new pr.Projekte(reg)
  P2.setWurzeln([wurzel])
  P2.suchen()
  assert.equal(da(P2), false)
  assert.ok(P2.liste().some((p) => p.pfad === alpha), 'die anderen Projekte bleiben')
  // Auch das Wiederfinden nach einem fehlenden Ordner (sucht unter den Sammelordnern) nicht.
  fs.renameSync(alpha, `${alpha}-weg`)
  assert.equal(da(P2), false)
  fs.renameSync(`${alpha}-weg`, alpha)
  // Was von selbst kommt (`coop` aus dem Ordner), nimmt es nicht wieder auf.
  assert.equal(P2.hinzufuegen(beta, { vonSelbst: true }), null)
  assert.equal(P2.vergessenIst(beta), true)
  assert.equal(da(P2), false)

  // Über „Verzeichnis hinzufügen“ ist es wieder da, mit seiner Kennung, und bleibt es auch beim Suchen.
  const wieder = P2.hinzufuegen(beta)!
  assert.equal(wieder.id, 'beta-kennung-1')
  assert.equal(wieder.favorit, false, 'die Angaben dieses Rechners sind mit dem Eintrag vergessen')
  assert.equal(P2.vergessenIst(beta), false)
  P2.suchen()
  assert.equal(da(P2), true)
  assert.equal(da(new pr.Projekte(reg)), true)
  assert.equal(abbild(wurzel), vorher)
})

test('Deck: Projekteinstellungen ohne Öffnen, und entfernen nur ohne laufende Session', async () => {
  const ordner = path.join(tmp, 'p-deck')
  fs.mkdirSync(ordner)
  const deck = new deckMod.Deck()
  await deck.start()
  let projekte = 0
  deck.on('projekte', () => projekte++)
  try {
    const p = deck.projekte.hinzufuegen(ordner)!
    // Umbenennen über den bestehenden Weg (`projektSpeichern`), ohne dass das Projekt offen war.
    assert.equal(deck.projektSpeichern(p.id, { name: 'Anders' }).name, 'Anders')
    assert.equal(deck.projektListe().find((x) => x.id === p.id)!.name, 'Anders')

    const s = await deck.sitzungStarten({ projektId: p.id, art: 'terminal' })
    assert.throws(() => deck.projektVergessen(p.id), /1 Session läuft noch/)
    assert.ok(deck.projektListe().some((x) => x.id === p.id), 'mit laufender Session bleibt es')

    await deck.sitzungen.beenden(s.id)
    projekte = 0
    deck.projektVergessen(p.id)
    assert.equal(deck.projektListe().some((x) => x.id === p.id), false)
    assert.ok(projekte > 0, 'die Leiste erfährt es')
    assert.ok(fs.existsSync(path.join(ordner, '.coop', 'project.json')), 'der Ordner bleibt, wie er ist')
    assert.throws(() => deck.projektVergessen(p.id), /unbekannt/i)
    // `coop` aus dem Ordner holt es nicht von selbst zurück, sondern sagt, wie es wieder hineinkommt.
    const b = await deck.befehl(['hinweis', 'hallo'], { projektPfad: ordner })
    assert.equal(b.code, 1)
    assert.match(b.aus, /Verzeichnis hinzufügen/)
    assert.equal(deck.projektListe().some((x) => x.pfad === ordner), false)
  } finally { deck.stop() }
})

test('Favorit und Ausblenden für Projekte anderer Rechner gelten hier: gemerkt hier, stabil über Neustart und Trennen', async () => {
  const { EventEmitter } = await import('events')
  const wc = await import('../src/core/fern/weiche')
  const reg = path.join(tmp, 'reg-fern.json')
  const P = new pr.Projekte(reg)

  // Schlüssel: Rechnername und Kennung aus der Projektdatei; ohne sie die Kennung im Register dort, ohne `@rechner:`.
  assert.equal(pr.fernSchluessel('werkbank', { id: '@werkbank:abc123', kennung: 'proj-kennung' }), 'werkbank|proj-kennung')
  assert.equal(pr.fernSchluessel('werkbank', { id: '@werkbank:abc123' }), 'werkbank|abc123')
  assert.equal(pr.fernSchluessel('werkbank', { id: 'abc123' }), 'werkbank|abc123')

  // Ein Rechner, der nur antwortet; jeder Aufruf dorthin wird gezählt.
  class Ferne extends EventEmitter {
    rufe: string[] = []
    da = true
    antworten: Record<string, unknown> = {
      projekte: [{ id: 'abc123', name: 'Werkstück', kennung: 'proj-kennung', favorit: false, ausgeblendet: true }, { id: 'def456', name: 'Anderes', favorit: true }],
      laufend: {},
    }
    ruf(_n: string, methode: string) { this.rufe.push(methode); return Promise.resolve(this.antworten[methode]) }
    terminal() { /* nichts */ }
    seitenZiel() { return null }
    verbunden() { return this.da ? ['werkbank'] : [] }
    lage() { return [{ name: 'werkbank', zustand: this.da ? 'verbunden' : 'getrennt' }] }
  }
  const aufbauen = (X: InstanceType<Pr['Projekte']>, ferne: Ferne) => wc.weiche({ projekte: () => [], laufend: () => ({}), fernMarken: () => X.fernMarken() }, { ferne: ferne as never, port: () => 9000, melden: () => undefined, seitenToken: (n) => `tok-${n}` }).methoden
  type Alle = { projekte: { id: string; name: string; favorit: boolean; ausgeblendet: boolean; getrennt?: boolean; rechner?: string }[] }
  const ferne = new Ferne()
  const m = aufbauen(P, ferne)

  // Was der Rechner dort für sich gesetzt hat, gilt hier nicht: ohne Marke hier weder Favorit noch ausgeblendet.
  let alle = await m.projekteAlle() as Alle
  assert.deepEqual(alle.projekte.map((p) => [p.id, p.favorit, p.ausgeblendet]), [['@werkbank:abc123', false, false], ['@werkbank:def456', false, false]])

  // Favorit hier setzen: lokal, ohne Aufruf dort.
  const vorher = ferne.rufe.length
  P.fernMarkeSetzen('werkbank', { id: '@werkbank:abc123', kennung: 'proj-kennung', name: 'Werkstück' }, { favorit: true })
  P.fernMarkeSetzen('werkbank', { id: '@werkbank:def456', name: 'Anderes' }, { ausgeblendet: true })
  alle = await m.projekteAlle() as Alle
  assert.deepEqual(alle.projekte.map((p) => [p.id, p.favorit, p.ausgeblendet]), [['@werkbank:abc123', true, false], ['@werkbank:def456', false, true]])
  assert.deepEqual(ferne.rufe.slice(vorher).sort(), ['laufend', 'projekte'], 'nur die Liste wurde gelesen, nichts gesetzt')

  // Neustart dieses Decks bei getrenntem Rechner: der Favorit steht ausgegraut da, das bloß Ausgeblendete nicht.
  const ferne2 = new Ferne()
  ferne2.da = false
  const m2 = aufbauen(new pr.Projekte(reg), ferne2)
  alle = await m2.projekteAlle() as Alle
  assert.deepEqual(alle.projekte.map((p) => [p.id, p.name, p.favorit, p.getrennt, p.rechner]), [['@werkbank:abc123', 'Werkstück', true, true, 'werkbank']])
  assert.deepEqual(ferne2.rufe, [])

  // Wieder verbunden, mit anderer Kennung im Register dort (Projekt dort neu aufgenommen): die Kennung der Datei trägt.
  ferne2.da = true
  ferne2.antworten.projekte = [{ id: 'neu789', name: 'Werkstück', kennung: 'proj-kennung' }]
  alle = await m2.projekteAlle() as Alle
  assert.deepEqual(alle.projekte.map((p) => [p.id, p.favorit]), [['@werkbank:neu789', true]])

  // Zurücknehmen: ohne Favorit und Ausblenden fällt die Marke weg.
  assert.equal(P.fernMarkeSetzen('werkbank', { id: 'abc123', kennung: 'proj-kennung' }, { favorit: false }), null)
  assert.equal(Object.keys(new pr.Projekte(reg).fernMarken()).sort().join(), 'werkbank|def456')
})

test('Keine neuen Rechte für andere Rechner: Verwalten der Projekte bleibt dem Fenster hier', async () => {
  const { FERN_METHODEN } = await import('../src/core/fern/freigabe')
  for (const m of ['projektVergessen', 'projektZeigen', 'fernMarken', 'fernProjektMarkieren', 'projektSpeichern', 'projektAendern']) {
    assert.equal((FERN_METHODEN as readonly string[]).includes(m), false, m)
  }
})
