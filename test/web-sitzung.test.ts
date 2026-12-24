// R-100: Web-Session. Die App eines Agenten steht links statt eines Terminals; der Agent kommt über einen Connector
// an das Projekt. Ohne tmux; `coop _web` gibt dem Connector, was er braucht: welche Sessions offen sind, ihr Briefing und
// was das Deck ihnen zustellen wollte. Das Deck tippt nichts in die Seite.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-web-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-web-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
let deckMod: DeckMod

before(async () => {
  deckMod = await import('../src/core/deck')
})
after(async () => {
  const tm = await import('../src/core/tmux/manager')
  await tm.tmux(['kill-server']).catch(() => undefined)
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('Web-Session: Start ohne tmux, Liste, Briefing, Auftrag und Zustellung über den Connector, Ende', async () => {
  const deck = new deckMod.Deck()
  try {
    const ordner = path.join(tmp, 'projekt')
    fs.mkdirSync(ordner)
    const p = deck.projekte.hinzufuegen(ordner)!

    // Unbekannte Vorlage: abgelehnt.
    await assert.rejects(deck.sitzungStarten({ projektId: p.id, art: 'web', vorlage: 'gibts-nicht' }), /Keine Web-App/)

    const s = await deck.sitzungStarten({ projektId: p.id, art: 'web', vorlage: 'mammouth', auftrag: 'Lies die Gliederung.' })
    assert.equal(s.art, 'web')
    assert.equal(s.cli, null)
    assert.deepEqual(s.web, { vorlage: 'mammouth', adresse: 'https://mammouth.ai/app' })
    assert.equal(s.zustand, 'ruhig')
    assert.match(s.titel, /^Mammouth \d+$/)

    // Der Connector sieht die offene Session mit Projekt und Pfad.
    const liste = JSON.parse((await deck.befehl(['_web', 'liste'], {})).aus)
    assert.equal(liste.length, 1)
    assert.equal(liste[0].sitzung, s.id)
    assert.equal(liste[0].pfad, ordner)
    assert.equal(liste[0].vorlage, 'mammouth')

    // Briefing wie für eine CLI.
    const b = JSON.parse((await deck.befehl(['_web', 'briefing'], { sitzung: s.id })).aus)
    assert.match(b.briefing, /Coop Deck/)

    // Der Auftrag vom Start kommt mit dem ersten Abholen, einmal; das Abholen zählt als Arbeit.
    const erst = JSON.parse((await deck.befehl(['_web', 'abholen'], { sitzung: s.id })).aus)
    assert.deepEqual(erst.nachrichten, ['Lies die Gliederung.'])
    assert.equal(deck.sitzungen.get(s.id)!.zustand, 'arbeitet')
    assert.deepEqual(JSON.parse((await deck.befehl(['_web', 'abholen'], { sitzung: s.id })).aus).nachrichten, [])

    // Was das Deck zustellt (hier eine Übergabe), wartet, bis der Connector es abholt; nichts wird getippt.
    assert.ok(deck.offeneSitzungen(p).some((x) => x.id === s.id), 'eine Web-Session bekommt Aufträge')
    deck.sitzungen.zustellen(s.id, 'Übergabe U-1:\nlies sie', 'ue:x:U-1')
    assert.equal(deck.sitzungen.schlangenlaenge(s.id), 1)
    const zugestellt: string[] = []
    deck.sitzungen.on('zugestellt', (_sid: string, k: string) => zugestellt.push(k))
    assert.deepEqual(JSON.parse((await deck.befehl(['_web', 'abholen'], { sitzung: s.id })).aus).nachrichten, ['Übergabe U-1: lies sie'])
    assert.deepEqual(zugestellt, ['ue:x:U-1'])
    assert.equal(deck.sitzungen.schlangenlaenge(s.id), 0)

    // Andere Befehle gehen mit der Session auf ihr Projekt, wie bei einer CLI.
    const h = await deck.befehl(['hinweis', 'aus der App'], { sitzung: s.id })
    assert.equal(h.code, 0, h.aus)

    // Eine CLI- oder Terminal-Session ist keine Web-Session.
    const term = await deck.sitzungStarten({ projektId: p.id, art: 'terminal' })
    assert.equal((await deck.befehl(['_web', 'abholen'], { sitzung: term.id })).code, 1)
    await deck.sitzungen.beenden(term.id)

    // Nach dem Ende ist sie aus der Liste; Abholen scheitert.
    await deck.sitzungen.beenden(s.id)
    assert.equal(deck.sitzungen.get(s.id)!.zustand, 'beendet')
    assert.deepEqual(JSON.parse((await deck.befehl(['_web', 'liste'], {})).aus), [])
    assert.equal((await deck.befehl(['_web', 'abholen'], { sitzung: s.id })).code, 1)

    // Fortsetzen öffnet sie wieder, ohne Prozess.
    const f = await deck.sitzungFortsetzen(s.id)
    assert.equal(f.zustand, 'ruhig')
    assert.equal(JSON.parse((await deck.befehl(['_web', 'liste'], {})).aus).length, 1)
  } finally { deck.stop() }
})

test('Web-Session: nach einem Neustart des Kerns weiter offen, ohne tmux', async () => {
  const d1 = new deckMod.Deck()
  const ordner = path.join(tmp, 'zwei')
  fs.mkdirSync(ordner)
  let sid = ''
  try {
    const p = d1.projekte.hinzufuegen(ordner)!
    sid = (await d1.sitzungStarten({ projektId: p.id, art: 'web', vorlage: 'mammouth' })).id
  } finally { d1.stop() }
  const d2 = new deckMod.Deck()
  try {
    await d2.sitzungen.aufnehmen()
    const s = d2.sitzungen.get(sid)!
    assert.equal(s.zustand, 'ruhig')
    assert.ok(JSON.parse((await d2.befehl(['_web', 'liste'], {})).aus).some((x: { sitzung: string }) => x.sitzung === sid))
  } finally { d2.stop() }
})
