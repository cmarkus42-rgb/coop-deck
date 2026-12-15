// Werkzeugprojekte und ihre Arbeiten (R-74, V14): Muster, Kennung und Heimat je Arbeit, Werkzeug ohne Heimat zum
// Benutzen, Entwicklungs-Heimat, Dienste ein und aus je Rechner (mit dem alten Schalter `aus` in project.json).
// Zwei echte Kerne stehen in werkzeug-zwei.test.ts.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import * as wr from '../src/core/werkzeug-regeln'
import * as hr from '../src/core/heimat-regeln'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-werkzeug-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-werkzeug-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type PrjMod = typeof import('../src/core/projekte')
let deckMod: DeckMod, prj: PrjMod

before(async () => {
  deckMod = await import('../src/core/deck')
  prj = await import('../src/core/projekte')
})
after(async () => {
  const tm = await import('../src/core/tmux/manager')
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

const B = 'b'.repeat(32)
const jetzt = () => new Date().toISOString()
const fest = (heimat: string, gegenstelle: string, nr = '1234abcd'): hr.Festlegung => ({ heimat, gegenstelle, von: heimat, nr, seit: jetzt() })
const lies = <T>(f: string) => JSON.parse(fs.readFileSync(f, 'utf-8')) as T

function abbild(ordner: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    if (!fs.existsSync(d)) return
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      const st = fs.statSync(p)
      if (st.isDirectory()) gehe(p)
      else aus.push(`${path.relative(ordner, p)} ${st.size} ${st.mtimeMs}`)
    }
  }
  gehe(ordner)
  return aus.join('\n')
}

/** Ein Werkzeug wie „CAD“: Arbeiten unter `projekte/*` und der Ordner `welten`; dazu Ordner, die keine Arbeit sind. */
function werkzeugOrdner(name: string, o: { kennung: string; dienste?: unknown[] }): string {
  const w = path.join(tmp, name)
  fs.mkdirSync(path.join(w, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(w, '.coop', 'project.json'), JSON.stringify({ format: 1, id: o.kennung, name: `Werkzeug ${name}`, art: 'werkzeug', arbeiten: ['projekte/*', 'welten', '../boese', '/abs', '.coop'], dienste: o.dienste ?? [] }))
  fs.writeFileSync(path.join(w, 'CLAUDE.md'), '# Werkzeug\n')
  for (const d of ['projekte/eins', 'projekte/zwei/.coop', 'projekte/.versteckt', 'welten', 'andere/x', 'werkzeuge/y']) fs.mkdirSync(path.join(w, d), { recursive: true })
  fs.writeFileSync(path.join(w, 'projekte', 'zwei', '.coop', 'project.json'), JSON.stringify({ format: 1, id: `${name}-zwei-1234`, name: 'Zwei' }))
  fs.writeFileSync(path.join(w, 'projekte', 'datei.txt'), 'keine Arbeit\n')
  return w
}

// --- Regeln -----------------------------------------------------------------

test('Regeln: Muster aus project.json; was hinausführt oder versteckt ist, fällt weg', () => {
  assert.deepEqual(wr.musterAus('projekte/*'), ['projekte/*'])
  assert.deepEqual(wr.musterAus(['projects/*', 'welten/', 'welten', '../x', '/abs', '.coop', 'a/./b', 'a/../b', 7, '', 'a/b/c/d/e']), ['projects/*', 'welten'])
  assert.deepEqual(wr.musterAus(undefined), [])
  assert.equal(wr.istWerkzeug({ art: 'werkzeug' }), true)
  assert.equal(wr.istWerkzeug({ art: 'Werkzeug' }), false)
  assert.equal(wr.istWerkzeug({}), false)
  const m = ['projekte/*', 'welten', 'a/w-*']
  assert.equal(wr.passt(m, 'projekte/kvm-halter'), true)
  assert.equal(wr.passt(m, 'welten'), true)
  assert.equal(wr.passt(m, 'a/w-1'), true)
  assert.equal(wr.passt(m, 'a/x-1'), false)
  assert.equal(wr.passt(m, 'projekte'), false)
  assert.equal(wr.passt(m, 'projekte/a/b'), false)
  assert.equal(wr.passt(m, 'projekte/.versteckt'), false)
  assert.equal(wr.passt(m, '../projekte/x'), false)
  assert.equal(wr.passt(['*'], 'x.y'), true, 'ein Punkt im Namen ist kein Muster')
  assert.equal(wr.passt(['a.b'], 'axb'), false)
})

test('Leiste: Arbeiten stehen unter ihrem Werkzeug, auch die von einem anderen Rechner; das Werkzeug steht einmal da', () => {
  const rechner = [{ name: 'dort', kennung: B, zustand: 'verbunden' }]
  const W = 'werkzeug-123'
  type Z = hr.LeisteProjekt & wr.WerkzeugZeile
  // Das Werkzeug liegt auf beiden, seine Entwicklungs-Heimat ist dort: hier bleibt es trotzdem in der Leiste.
  const lokal: Z[] = [
    { id: 'w', kennung: W, art: 'werkzeug', heimat: { lage: 'anderswo', festgelegt: true, heimat: B } },
    { id: 'a1', kennung: 'arbeit-0001', werkzeug: { id: 'w', kennung: W }, heimat: { lage: 'hier', festgelegt: false } },
    { id: 'a2', kennung: 'arbeit-0002', werkzeug: { id: 'w', kennung: W }, heimat: { lage: 'anderswo', festgelegt: true, heimat: B } },
    { id: 'p', kennung: 'projekt-001', heimat: { lage: 'hier', festgelegt: false } },
  ]
  const fern: Z[] = [
    { id: '@dort:w9', rechner: 'dort', kennung: W, art: 'werkzeug', heimat: { lage: 'hier', festgelegt: true, heimat: B } },
    { id: '@dort:a2', rechner: 'dort', kennung: 'arbeit-0002', werkzeug: { id: '@dort:w9', kennung: W }, heimat: { lage: 'hier', festgelegt: true, heimat: B } },
    { id: '@dort:a3', rechner: 'dort', kennung: 'arbeit-0003', werkzeug: { id: '@dort:w9', kennung: W }, heimat: { lage: 'hier', festgelegt: false } },
    { id: '@dort:w2', rechner: 'dort', kennung: 'nur-dort-w', art: 'werkzeug', heimat: { lage: 'anderswo', festgelegt: true } },
    { id: '@dort:a4', rechner: 'dort', werkzeug: { id: '@dort:w2' }, heimat: { lage: 'hier', festgelegt: false } },
  ]
  const o = hr.leisteOrdnen(lokal, fern, rechner)
  assert.deepEqual(o.lokal.map((x) => [x.id, x.getrennt ?? false]), [['w', false], ['a1', false], ['p', false]], 'das Werkzeug hier bleibt, die Arbeit mit Heimat dort fällt hier weg')
  assert.deepEqual(o.fern.map((x) => x.id), ['@dort:a2', '@dort:a3', '@dort:w2', '@dort:a4'], 'dasselbe Werkzeug dort steht nicht noch einmal da; eines nur dort schon')
  const z = wr.arbeitenZuordnen<Z>([...o.lokal, ...o.fern])
  assert.deepEqual(z.unter.get('|w')?.map((x) => x.id), ['a1', '@dort:a2', '@dort:a3'])
  assert.deepEqual(z.unter.get('dort|@dort:w2')?.map((x) => x.id), ['@dort:a4'])
  assert.ok(z.zugeordnet.has('dort|@dort:a2') && !z.zugeordnet.has('|p'))
  // Getrennt und ohne Liste von dort: auch dann steht das Werkzeug hier offen da (nicht ausgegraut).
  const g = hr.leisteOrdnen(lokal, [], [{ ...rechner[0], zustand: 'getrennt' }])
  assert.equal(g.lokal.find((x) => x.id === 'w')?.getrennt, undefined)
  assert.equal(g.lokal.find((x) => x.id === 'a2')?.getrennt, true)
})

test('Leiste: dieselbe Arbeit ohne eigene Kennung hier und dort steht einmal da, hier, ohne Zusatz; mit Heimat dort nur dort', () => {
  const rechner = [{ name: 'dort', kennung: B, zustand: 'verbunden' }]
  const W = 'werkzeug-456'
  type Z = hr.LeisteProjekt & wr.WerkzeugZeile
  const lokal: Z[] = [
    { id: 'w', kennung: W, art: 'werkzeug' },
    { id: 'a1', werkzeug: { id: 'w', kennung: W, unter: 'projekte/eins' } },
    { id: 'a2', werkzeug: { id: 'w', kennung: W, unter: 'projekte/zwei' } },
  ]
  const fern: Z[] = [
    { id: '@dort:w', rechner: 'dort', kennung: W, art: 'werkzeug' },
    { id: '@dort:a1', rechner: 'dort', werkzeug: { id: '@dort:w', kennung: W, unter: 'projekte/eins' } },
    { id: '@dort:a3', rechner: 'dort', werkzeug: { id: '@dort:w', kennung: W, unter: 'projekte/drei' } },
  ]
  const o = hr.leisteOrdnen(lokal, fern, rechner)
  assert.deepEqual(o.lokal.map((x) => [x.id, x.marke?.auchDort]), [['w', undefined], ['a1', undefined], ['a2', undefined]])
  assert.deepEqual(o.fern.map((x) => x.id), ['@dort:a3'], 'die Arbeit, die nur dort liegt, bleibt')
  // Hat die Arbeit dort ihre Heimat, steht sie dort (über ihre Kennung, wie jedes Projekt).
  const lokal2: Z[] = [lokal[0], { id: 'a1', kennung: 'arbeit-0009', werkzeug: { id: 'w', kennung: W, unter: 'projekte/eins' }, heimat: { lage: 'anderswo', festgelegt: true, heimat: B } }]
  const fern2: Z[] = [fern[0], { id: '@dort:a1', rechner: 'dort', kennung: 'arbeit-0009', werkzeug: { id: '@dort:w', kennung: W, unter: 'projekte/eins' }, heimat: { lage: 'hier', festgelegt: true, heimat: B } }]
  const o2 = hr.leisteOrdnen(lokal2, fern2, rechner)
  assert.deepEqual(o2.lokal.map((x) => x.id), ['w'])
  assert.deepEqual(o2.fern.map((x) => x.id), ['@dort:a1'])
})

// --- Kern -------------------------------------------------------------------

test('Kern: Arbeiten aus dem Muster, je eine eigene Kennung, unter ihrem Werkzeug; ein Projekt ohne art wie bisher', () => {
  const deck = new deckMod.Deck()
  const w = werkzeugOrdner('cad', { kennung: 'cad-werkzeug' })
  const gewoehnlich = path.join(tmp, 'gewoehnlich')
  fs.mkdirSync(path.join(gewoehnlich, 'projekte', 'x'), { recursive: true })
  fs.mkdirSync(path.join(gewoehnlich, '.coop'))
  fs.writeFileSync(path.join(gewoehnlich, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'gewoehn-123', arbeiten: 'projekte/*' }))
  const g = deck.projekte.hinzufuegen(gewoehnlich)!
  assert.equal(g.art, undefined)
  const wp = deck.projekte.hinzufuegen(w)!
  assert.equal(wp.art, 'werkzeug')
  assert.deepEqual(wp.arbeiten, ['projekte/*', 'welten'])
  const liste = deck.projektListe()
  const arbeiten = liste.filter((p) => p.werkzeug?.id === wp.id).map((p) => path.relative(w, p.pfad)).sort()
  assert.deepEqual(arbeiten, ['projekte/eins', 'projekte/zwei', 'welten'])
  assert.ok(!liste.some((p) => p.pfad.startsWith(path.join(gewoehnlich, 'projekte'))), 'ohne art keine Arbeiten')
  const zwei = liste.find((p) => p.pfad === path.join(w, 'projekte', 'zwei'))!
  assert.equal(zwei.kennung, 'cad-zwei-1234')
  assert.deepEqual(zwei.werkzeug, { id: wp.id, kennung: 'cad-werkzeug', name: 'Werkzeug cad', unter: 'projekte/zwei' })
  // Eine Arbeit ohne .coop/ bekommt ihre eigene Kennung, wenn es eine braucht, in ihrem eigenen .coop/.
  const eins = liste.find((p) => p.pfad === path.join(w, 'projekte', 'eins'))!
  assert.equal(eins.kennung, undefined)
  const mitKennung = deck.projekte.kennungVergeben(eins)
  assert.ok(mitKennung.kennung && mitKennung.kennung !== 'cad-werkzeug')
  assert.equal(lies<{ id: string }>(path.join(w, 'projekte', 'eins', '.coop', 'project.json')).id, mitKennung.kennung)
  assert.equal(lies<{ id: string }>(path.join(w, '.coop', 'project.json')).id, 'cad-werkzeug', 'das Werkzeug behält seine')
  // Ein neuer Ordner erscheint beim nächsten Suchen (oder beim Öffnen des Werkzeugs).
  fs.mkdirSync(path.join(w, 'projekte', 'drei'))
  deck.oeffnen(wp.id)
  assert.ok(deck.projektListe().some((p) => p.pfad === path.join(w, 'projekte', 'drei') && p.werkzeug?.id === wp.id))
  // Aus der Liste genommen bleibt eine Arbeit weg; das Werkzeug aus der Liste nimmt seine Arbeiten mit.
  const drei = deck.projektListe().find((p) => p.pfad === path.join(w, 'projekte', 'drei'))!
  deck.projektVergessen(drei.id)
  deck.projekte.arbeitenSuchen()
  assert.ok(!deck.projektListe().some((p) => p.pfad === drei.pfad))
  deck.projektVergessen(wp.id)
  assert.ok(!deck.projektListe().some((p) => p.pfad.startsWith(w + path.sep) || p.pfad === w))
  assert.ok(deck.projekte.hinzufuegen(w))
  assert.equal(deck.projektListe().filter((p) => p.werkzeug).length, 3, 'wieder aufgenommen, kommen die Arbeiten wieder; die vergessene nicht')
  deck.stop()
})

test('Kern: Heimat je Arbeit sperrt Sessions am falschen Rechner; Werkzeug und andere Arbeiten bleiben offen', async () => {
  const deck = new deckMod.Deck()
  const w = werkzeugOrdner('mc', { kennung: 'mc-werkzeug' })
  const wp = deck.projekte.hinzufuegen(w)!
  const zwei = deck.projektListe().find((p) => p.pfad === path.join(w, 'projekte', 'zwei'))!
  const eins = deck.projektListe().find((p) => p.pfad === path.join(w, 'projekte', 'eins'))!
  deck.heimat.setzen({ 'mc-zwei-1234': { wirksam: fest(B, B) } })
  const vorher = abbild(path.join(zwei.pfad, '.coop'))
  assert.throws(() => deck.projekt(zwei.id), /Heimat von „Zwei“ ist bbbbbbbb/)
  await assert.rejects(deck.sitzungStarten({ projektId: zwei.id, art: 'terminal' }), /Heimat von „Zwei“/)
  assert.equal((await deck.befehl(['hinweis', 'x'], { projektPfad: zwei.pfad })).code, 1)
  assert.equal(abbild(path.join(zwei.pfad, '.coop')), vorher)
  // Die Heimat gilt je Kennung der Arbeit: das Werkzeug und die andere Arbeit gehen hier.
  assert.equal(deck.projekt(wp.id).id, wp.id)
  assert.equal(deck.projekt(eins.id).id, eins.id)
  assert.equal(deck.heimatSicht(zwei).lage, 'anderswo')
  assert.equal(deck.heimatSicht(wp).lage, 'hier')
})

test('Kern: Werkzeug ohne Heimat zum Benutzen; seine Entwicklungs-Heimat sperrt nur Sessions im Werkzeugordner und Schreiben', async () => {
  const deck = new deckMod.Deck()
  const w = werkzeugOrdner('druck', { kennung: 'druck-werkzeug', dienste: [
    { name: 'Werkbank', start: 'true', url: 'http://127.0.0.1:1/', zweck: 'Ansehen.' },
    { name: 'Schlange', start: 'true', url: 'http://127.0.0.1:2/', gemeinsam: true, zweck: 'Druckt.' },
  ] })
  const wp = deck.projekte.hinzufuegen(w)!
  const eins = deck.projektListe().find((p) => p.pfad === path.join(w, 'projekte', 'eins'))!
  // Bestätigt wird hier, im Zustand dieses Rechners, wie bei jedem Projekt.
  for (const d of await deck.dienste(wp.id)) deck.projekte.dienstFreigeben(wp, deck.projekte.datei(wp).dienste.find((x) => x.name === d.name)!)
  deck.heimat.setzen({ 'druck-werkzeug': { wirksam: fest(B, B) } })
  const vorher = abbild(path.join(w, '.coop'))
  // Benutzen: öffnen, Dienste ansehen, starten, an- und abschalten, coop dienst; gemeinsame Dienste stehen anderen offen.
  assert.equal(deck.oeffnen(wp.id).id, wp.id)
  assert.equal(deck.projektZumNutzen(wp.id).id, wp.id)
  assert.equal((await deck.dienste(wp.id)).length, 2)
  assert.equal((await deck.dienstStarten(wp.id, 'Werkbank')).length, 2)
  await deck.dienstAktiv(wp.id, 'Werkbank', false)
  await deck.dienstAktiv(wp.id, 'Werkbank', true)
  assert.match((await deck.befehl(['dienst'], { projektPfad: w })).aus, /Werkbank/)
  assert.ok(deck.gemeinsameDienste().some((g) => g.projekt.id === wp.id && g.dienst.name === 'Schlange'))
  // Weiterentwickeln nur an der Entwicklungs-Heimat: keine Session im Werkzeugordner, nichts in sein .coop/.
  assert.throws(() => deck.projekt(wp.id), /Entwicklungs-Heimat des Werkzeugs „Werkzeug druck“ ist bbbbbbbb/)
  await assert.rejects(deck.sitzungStarten({ projektId: wp.id, art: 'terminal' }), /Entwicklungs-Heimat/)
  assert.throws(() => deck.neuesArtefakt(wp.id, { typ: 'dokument', titel: 'D' }), /Entwicklungs-Heimat/)
  assert.throws(() => deck.dienstSpeichern(wp.id, { name: 'Neu', start: 'true', url: 'http://127.0.0.1:3/' }), /Entwicklungs-Heimat/)
  await assert.rejects(deck.dienstEntfernen(wp.id, 'Werkbank'), /Entwicklungs-Heimat/)
  for (const argv of [['hinweis', 'x'], ['roadmap', 'neu', 'P'], ['artefakt', 'neu', 'dokument', 'D']]) {
    const r = await deck.befehl(argv, { projektPfad: w })
    assert.equal(r.code, 1, argv.join(' '))
    assert.match(r.aus, /Entwicklungs-Heimat/)
  }
  assert.equal(abbild(path.join(w, '.coop')), vorher, 'unter .coop/ des Werkzeugs nichts geschrieben')
  // Die Arbeiten des Werkzeugs (ohne eigene Heimat) gehen hier, mit Sessions im Ordner der Arbeit.
  assert.equal(deck.projekt(eins.id).pfad, path.join(w, 'projekte', 'eins'))
  // Briefing und coop dienst einer Arbeit nennen das Werkzeug und seine Dienste.
  const briefing = deck.briefing(deck.projekt(eins.id), { id: 'x', titel: 'Probe' })
  assert.match(briefing, /gehört zum Werkzeug „Werkzeug druck“/)
  assert.match(briefing, /Werkbank \(http:\/\/127\.0\.0\.1:1\/\): Ansehen\./)
  assert.match((await deck.befehl(['dienst'], { projektPfad: eins.pfad })).aus, /Werkbank.*Werkzeug druck/)
  deck.stop()
})

test('Dienste: ein und aus je Rechner im Zustand des Decks; das alte aus in project.json gilt als Vorgabe; Entfernen für alle', async () => {
  const w = werkzeugOrdner('schalter', { kennung: 'schalter-wz1', dienste: [
    { name: 'Druckschlange', start: 'true', url: 'http://127.0.0.1:2/', aus: true },
    { name: 'Cockpit', start: 'true', url: 'http://127.0.0.1:3/' },
  ] })
  const pj = () => lies<{ dienste: { name: string; aus?: boolean }[] }>(path.join(w, '.coop', 'project.json'))
  const datei = fs.readFileSync(path.join(w, '.coop', 'project.json'), 'utf-8')
  // Zwei Rechner: je ein eigenes Register (Zustand), derselbe Ordner.
  const mini = new deckMod.Deck()
  mini.projekte = new prj.Projekte(path.join(tmp, 'mini-projekte.json'))
  const book = new deckMod.Deck()
  book.projekte = new prj.Projekte(path.join(tmp, 'book-projekte.json'))
  const pm = mini.projekte.hinzufuegen(w)!
  const pb = book.projekte.hinzufuegen(w)!
  const aus = async (d: InstanceType<DeckMod['Deck']>, pid: string, name: string) => (await d.dienste(pid)).find((x) => x.name === name)!.aus
  // Bisher: aus in project.json gilt an jedem Rechner, solange dort niemand selbst schaltet.
  assert.equal(await aus(mini, pm.id, 'Druckschlange'), true)
  assert.equal(await aus(book, pb.id, 'Druckschlange'), true)
  // Am Rechner mit dem Drucker eingeschaltet: nur dort, und project.json bleibt unberührt.
  await mini.dienstAktiv(pm.id, 'Druckschlange', true)
  assert.equal(await aus(mini, pm.id, 'Druckschlange'), false)
  assert.equal(await aus(book, pb.id, 'Druckschlange'), true)
  // Am anderen Rechner ausgeschaltet: der erste merkt nichts davon.
  await book.dienstAktiv(pb.id, 'Cockpit', false)
  assert.equal(await aus(book, pb.id, 'Cockpit'), true)
  assert.equal(await aus(mini, pm.id, 'Cockpit'), false)
  await assert.rejects(book.dienstStarten(pb.id, 'Cockpit'), /deaktiviert/)
  assert.ok(!book.gemeinsameDienste().some((g) => g.dienst.name === 'Cockpit'))
  assert.equal(fs.readFileSync(path.join(w, '.coop', 'project.json'), 'utf-8'), datei, 'Schalten schreibt nicht in das Projekt')
  assert.deepEqual(Object.values(lies<{ daten: { dienstSchaltung?: Record<string, string> } }>(path.join(tmp, 'book-projekte.json')).daten.dienstSchaltung ?? {}), ['aus'], 'die Schaltung steht im Zustand des Rechners')
  // Bearbeiten und Umbenennen behalten die Schaltung dieses Rechners und das alte aus.
  mini.dienstSpeichern(pm.id, { name: 'Schlange', start: 'true', url: 'http://127.0.0.1:2/' }, 'Druckschlange')
  assert.equal(pj().dienste.find((d) => d.name === 'Schlange')?.aus, true)
  assert.equal(await aus(mini, pm.id, 'Schlange'), false)
  // Entfernen gilt für alle: aus project.json, und die Schaltung hier ist vergessen.
  await mini.dienstEntfernen(pm.id, 'Schlange')
  assert.ok(!pj().dienste.some((d) => d.name === 'Schlange'))
  assert.ok(!(await book.dienste(pb.id)).some((d) => d.name === 'Schlange'))
  mini.dienstSpeichern(pm.id, { name: 'Schlange', start: 'true', url: 'http://127.0.0.1:2/' })
  assert.equal(await aus(mini, pm.id, 'Schlange'), false, 'neu hinterlegt: ohne alte Schaltung')
  mini.stop(); book.stop()
})

test('Fern: art und Werkzeug einer Arbeit von dort werden geprüft und tragen den Rechner', async () => {
  const w = await import('../src/core/fern/weiche')
  const g = new w.Grenze('dort', () => null, 'http://dort.fern.localhost:1')
  const a = g.projekt({ id: 'a1', name: 'A', kennung: 'arbeit-0001', werkzeug: { id: 'w1', kennung: 'werk-0001', name: 'W\u001b[2J'.padEnd(300, 'x') } }) as wr.WerkzeugZeile & { werkzeug: { name: string } }
  assert.equal(a.werkzeug.id, '@dort:w1')
  assert.equal(a.werkzeug.kennung, 'werk-0001')
  assert.ok(a.werkzeug.name.length <= 120 && !/[\u0000-\u001f]/.test(a.werkzeug.name))
  const b = g.projekt({ id: 'a2', name: 'B', art: 'boese', werkzeug: { id: 'w1', kennung: '../x' } }) as wr.WerkzeugZeile
  assert.equal(b.art, undefined)
  assert.equal(b.werkzeug?.kennung, undefined)
  assert.equal((g.projekt({ id: 'w1', name: 'W', art: 'werkzeug' }) as wr.WerkzeugZeile).art, 'werkzeug')
  assert.equal((g.projekt({ id: 'a3', name: 'C', werkzeug: 'kaputt' }) as wr.WerkzeugZeile).werkzeug, undefined)
})
