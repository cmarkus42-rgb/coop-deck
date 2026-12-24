// Sessions im Werkzeugordner an jedem Rechner (R-101): Ein Werkzeug, dessen Entwicklungs-Heimat anderswo ist, bekommt
// hier Nutz-Sessions. Belegt wird: Start und Fortsetzen gelingen; das `.coop/` des Werkzeugs bleibt Byte für Byte, wie
// es war, auch nach den erlaubten coop-Befehlen (was sie festhalten, liegt im Zustand des Decks); was das Werkzeug
// ändert, meldet die Sperre; Artefakte sind zum Lesen da; ein gewöhnliches Projekt, Wechsel und Widerspruch bleiben
// gesperrt. Dazu die Regel für „An <Rechner> öffnen“. Zwei echte Kerne stehen in werkzeug-zwei.test.ts.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import http from 'http'
import crypto from 'crypto'
import * as hr from '../src/core/heimat-regeln'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-wznutzen-')))
const HOME = path.join(tmp, 'home')
process.env.COOP_DECK_HOME = HOME
process.env.COOP_DECK_SOCKET = `coopdeck-wznutzen-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type SrvMod = typeof import('../src/core/server')
let deckMod: DeckMod, srv: SrvMod

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
})
after(async () => {
  const tm = await import('../src/core/tmux/manager')
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

const B = 'b'.repeat(32)
const fest = (heimat: string): hr.Festlegung => ({ heimat, gegenstelle: heimat, von: heimat, nr: '1234abcd', seit: new Date().toISOString() })

/** Jede Datei und jeder Ordner mit Inhalt (Prüfsumme), Größe und Änderungszeit. */
function abbild(ordner: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      const st = fs.statSync(p)
      if (st.isDirectory()) { aus.push(`${path.relative(ordner, p)}/ ${st.mtimeMs}`); gehe(p) }
      else aus.push(`${path.relative(ordner, p)} ${st.size} ${st.mtimeMs} ${crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')}`)
    }
  }
  gehe(ordner)
  return aus.join('\n')
}

function werkzeug(name: string, kennung: string): string {
  const w = path.join(tmp, name)
  fs.mkdirSync(path.join(w, '.coop', 'artefakte', 'notiz'), { recursive: true })
  fs.writeFileSync(path.join(w, '.coop', 'project.json'), JSON.stringify({ format: 1, id: kennung, name: `Werkzeug ${name}`, art: 'werkzeug', arbeiten: 'projekte/*' }))
  fs.writeFileSync(path.join(w, '.coop', 'artefakte', 'notiz', 'artefakt.json'), JSON.stringify({ format: 1, id: 'notiz', titel: 'Notiz', typ: 'dokument', typVersion: 1, erstellt: '2026-12-01', quelle: 'NOTIZ.md' }))
  fs.writeFileSync(path.join(w, 'NOTIZ.md'), '# Notiz\n')
  fs.writeFileSync(path.join(w, 'CLAUDE.md'), '# Werkzeug\n')
  fs.mkdirSync(path.join(w, 'projekte', 'eins'), { recursive: true })
  return w
}

test('Nutz-Session im Werkzeugordner: Start gelingt, .coop/ bleibt unverändert, erlaubte Befehle gehen, ändernde melden die Sperre', async () => {
  const deck = new deckMod.Deck()
  try {
    const w = werkzeug('mc', 'mc-werkzeug')
    const wp = deck.projekte.hinzufuegen(w)!
    const eins = deck.projektListe().find((p) => p.pfad === path.join(w, 'projekte', 'eins'))!
    deck.heimat.setzen({ 'mc-werkzeug': { wirksam: fest(B) } })
    deck.mitteiler = async () => true
    deck.bildgeber = async () => Buffer.from('png')
    deck.mobilEinstellen({ an: true })
    const vorher = abbild(path.join(w, '.coop'))
    assert.equal(deck.nurNutzen(wp), true)
    assert.ok(deck.heimatSperre(wp), 'die Entwicklungs-Heimat bleibt anderswo')
    assert.equal(deck.sitzungSperre(wp), null)

    deck.oeffnen(wp.id)
    const s = await deck.sitzungStarten({ projektId: wp.id, art: 'terminal', titel: 'Nutzen' })
    assert.equal(s.projektId, wp.id)
    const ctx = { projektPfad: w, sitzung: s.id }
    const ab = path.join(HOME, 'nutzen', wp.id, '.coop')

    // Erlaubt: nichts davon schreibt ins .coop/ des Werkzeugs.
    for (const argv of [['zeigen', 'NOTIZ.md'], ['zeigen', 'notiz'], ['hinweis', 'Hallo'], ['frage', 'Weiter?', '--option', 'A::Ja'], ['sitzung', 'thema', 'Druck'], ['sitzung', 'ergebnis', 'Fertig'],
      ['melden', 'Fertig'], ['anfordern', 'Foto vom Teil'], ['dienst'], ['inhalt'], ['inhalt', 'neu'], ['artefakt', 'liste'], ['bild', 'NOTIZ.md'], ['uebergabe', 'Stand', '--an', eins.pfad], ['anfrage'], ['projekt', 'heimat']]) {
      const r = await deck.befehl(argv, ctx)
      assert.equal(r.code, 0, `${argv.join(' ')}: ${r.aus}`)
    }
    assert.equal(fs.readdirSync(path.join(ab, 'hinweise')).filter((f) => f.endsWith('.json')).length, 1, 'der Hinweis liegt im Zustand des Decks')
    assert.equal(fs.readdirSync(path.join(ab, 'fragen')).filter((f) => f.endsWith('.json')).length, 1)
    assert.equal(fs.readdirSync(path.join(ab, 'anfragen')).length, 1)
    const bild = await deck.befehl(['bild', 'NOTIZ.md'], ctx)
    assert.ok(bild.aus.startsWith(ab + path.sep), bild.aus)
    assert.equal(deck.sitzungen.get(s.id)?.titel, 'Druck')
    assert.ok(fs.existsSync(path.join(eins.pfad, '.coop', 'artefakte')), 'die Übergabe steht in der Arbeit')
    // Der Eingang zeigt, was die Nutz-Session festgehalten hat; die Antwort geht dorthin zurück.
    const posten = deck.eingang().filter((e) => e.projektId === wp.id).map((e) => e.art).sort()
    assert.deepEqual(posten, ['anfrage', 'frage', 'hinweis'])
    const frage = deck.eingang().find((e) => e.art === 'frage' && e.projektId === wp.id)!
    deck.frageBeantworten(wp.id, frage.kennung, { option: 'A' }, 'deck')
    assert.match((await deck.befehl(['antwort', frage.kennung], ctx)).aus, /Ja/)

    // Gesperrt: was das Werkzeug ändert, mit Sperre und dem Weg zur Entwicklungs-Heimat.
    for (const argv of [['artefakt', 'neu', 'dokument', 'D'], ['roadmap', 'neu', 'P'], ['roadmap', 'status', 'R-1', 'erledigt'], ['uebergabe', 'Stand'], ['rueckmeldung', 'erledigt', 'x'], ['aufraeumen', 'erledigen'], ['artefakt', 'entfernen', 'notiz']]) {
      const r = await deck.befehl(argv, ctx)
      assert.equal(r.code, 1, argv.join(' '))
      assert.match(r.aus, /Entwicklungs-Heimat.*\n.*öffne es dafür an bbbbbbbb/s, argv.join(' '))
    }
    assert.throws(() => deck.rueckmeldungSenden(wp.id, { url: 'x', marken: [], notiz: 'n' } as never), /Entwicklungs-Heimat/)

    // Briefing einer Nutz-Session.
    const briefing = deck.briefing(wp, { id: 'x', titel: 'Probe' })
    assert.match(briefing, /Es wird an bbbbbbbb entwickelt; hier wird es benutzt/)
    assert.match(briefing, /beim nächsten Abgleich verloren/)
    assert.match(briefing, /`projekte\/\*`/)

    // Der Server: Artefakte, Dateien und Dateibrowser zum Lesen; schreibende Wege nennen die Sperre.
    const server = await srv.serverStarten(deck)
    try {
      const holen = (pfad: string, methode = 'GET', body?: string) => new Promise<number>((ja) => {
        const req = http.request({ host: '127.0.0.1', port: deck.port, path: pfad, method: methode, headers: { 'x-coop-token': deck.seitenToken } }, (res) => { res.resume(); ja(res.statusCode ?? 0) })
        req.end(body)
      })
      assert.equal(await holen(`/api/p/${wp.id}/a/notiz`), 200)
      assert.equal(await holen(`/p/${wp.id}/a/notiz/`), 200)
      assert.equal(await holen(`/api/p/${wp.id}/dateien/liste`), 200)
      assert.equal(await holen(`/u/${srv.leseKennung(deck, wp.id)}/p/${wp.id}/f/NOTIZ.md`), 200)
      assert.equal(await holen(`/api/p/${wp.id}/a/notiz/daten`, 'PUT', 'neu'), 409)
      assert.equal(await holen(`/api/p/${wp.id}/aktion`, 'POST', '{"art":"antworten","artefakt":"notiz"}'), 409)
      // Der Dateibrowser schreibt ohnehin nie unter .coop/.
      assert.notEqual(await holen(`/api/p/${wp.id}/dateien/neu?pfad=.coop`, 'POST', '{"name":"x","art":"datei"}'), 200)
    } finally { server.close() }

    await deck.sitzungen.beenden(s.id)
    assert.equal((await deck.sitzungFortsetzen(s.id)).id, s.id, 'Fortsetzen geht auch')
    await deck.sitzungen.beenden(s.id)
    assert.equal(abbild(path.join(w, '.coop')), vorher, 'das .coop/ des Werkzeugs ist Byte für Byte unverändert')
  } finally { deck.stop() }
})

test('Nutz-Session gibt es nur für ein Werkzeug mit Entwicklungs-Heimat anderswo: gewöhnliches Projekt und Widerspruch bleiben gesperrt', async () => {
  const deck = new deckMod.Deck()
  try {
    const g = path.join(tmp, 'gewoehnlich')
    fs.mkdirSync(path.join(g, '.coop'), { recursive: true })
    fs.writeFileSync(path.join(g, '.coop', 'project.json'), JSON.stringify({ format: 1, id: 'gewoehn-1234', name: 'Gewöhnlich' }))
    const gp = deck.projekte.hinzufuegen(g)!
    const w = werkzeug('streit', 'streit-werkzeug')
    const wp = deck.projekte.hinzufuegen(w)!
    deck.heimat.setzen({ 'gewoehn-1234': { wirksam: fest(B) }, 'streit-werkzeug': { wirksam: fest(B), widerspruch: { gegenstelle: B, seit: new Date().toISOString(), dort: null } } })
    const vorher = [abbild(path.join(g, '.coop')), abbild(path.join(w, '.coop'))]
    await assert.rejects(deck.sitzungStarten({ projektId: gp.id, art: 'terminal' }), /Heimat von „Gewöhnlich“ ist bbbbbbbb/)
    await assert.rejects(deck.sitzungStarten({ projektId: wp.id, art: 'terminal' }), /verschiedene Heimaten/)
    assert.equal(deck.nurNutzen(gp), false)
    assert.equal(deck.nurNutzen(wp), false)
    for (const [pfad, re] of [[g, /Heimat von „Gewöhnlich“/], [w, /./]] as const) {
      const r = await deck.befehl(['hinweis', 'x'], { projektPfad: pfad })
      assert.equal(r.code, 1)
      assert.match(r.aus, re)
      assert.match(r.aus, /coop projekt heimat/)
    }
    assert.equal(deck.ablage(gp), gp.pfad)
    assert.deepEqual([abbild(path.join(g, '.coop')), abbild(path.join(w, '.coop'))], vorher)
  } finally { deck.stop() }
})

test('An <Rechner> öffnen: die Zeile des Werkzeugs an seiner Entwicklungs-Heimat, nur wenn sie verbunden ist', () => {
  const W = 'werkzeug-789'
  const rechner = [{ name: 'dort', kennung: B, zustand: 'verbunden' }]
  type Z = hr.LeisteProjekt
  const hier: Z = { id: 'w', kennung: W, art: 'werkzeug', heimat: { lage: 'anderswo', festgelegt: true, heimat: B, heimatName: 'dort' } }
  const fern: Z[] = [
    { id: '@dort:a', rechner: 'dort', kennung: 'arbeit-1', heimat: { lage: 'hier', festgelegt: false } },
    { id: '@dort:w9', rechner: 'dort', kennung: W, art: 'werkzeug', heimat: { lage: 'hier', festgelegt: true, heimat: B } },
  ]
  assert.equal(hr.werkzeugDort(hier, fern, rechner)?.id, '@dort:w9')
  assert.equal(hr.werkzeugDort(hier, fern, [{ ...rechner[0], zustand: 'getrennt' }]), undefined, 'getrennt: kein Punkt')
  assert.equal(hr.werkzeugDort({ ...hier, heimat: { lage: 'hier', festgelegt: true, heimat: 'a'.repeat(32) } }, fern, rechner), undefined, 'Entwicklungs-Heimat hier: kein Punkt')
  assert.equal(hr.werkzeugDort({ ...hier, art: undefined }, fern, rechner), undefined, 'kein Werkzeug: kein Punkt')
  // Die Leiste bleibt, wie R-74 sie ordnet: das Werkzeug einmal, hier.
  const o = hr.leisteOrdnen([hier], fern, rechner)
  assert.deepEqual(o.lokal.map((x) => x.id), ['w'])
  assert.ok(!o.fern.some((x) => x.id === '@dort:w9'))
})
