// R-97: `/api/cli` nimmt als Projekt nur, was zur Session gehört. Ohne Session gilt nur ein Ordner, den das Deck schon
// als Projekt kennt (oder einer darin); ein anderer Ordner wird nicht von selbst aufgenommen. Sonst konnte eine Session,
// die `sitzung` weglässt, einen beliebigen Ordner (etwa das Home-Verzeichnis) zum Projekt machen und daraus mit
// `coop bild <datei>` Bilder bekommen, auch in einer Sandbox, die ihr das Lesen dort verbietet.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-cliprojekt-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-cliprojekt-${process.pid}`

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

test('coop ohne Session: nur bekannte Projekte, kein fremder Ordner; unbekannte Session scheitert', async () => {
  const deck = new deckMod.Deck()
  try {
    const eigen = path.join(tmp, 'eigen')
    fs.mkdirSync(path.join(eigen, 'src', 'tief'), { recursive: true })
    const p = deck.projekte.hinzufuegen(eigen)!
    const fremd = path.join(tmp, 'fremd')
    fs.mkdirSync(fremd)
    fs.writeFileSync(path.join(fremd, 'geheim.txt'), 'nur für mich')

    // Ein fremder Ordner wird nicht von selbst aufgenommen, auch nicht mit `.coop/` darin.
    const r = await deck.befehl(['hinweis', 'hallo'], { projektPfad: fremd })
    assert.equal(r.code, 1, r.aus)
    assert.match(r.aus, /Verzeichnis hinzufügen/)
    fs.mkdirSync(path.join(fremd, '.coop'))
    assert.equal((await deck.befehl(['zeigen', 'geheim.txt'], { projektPfad: fremd })).code, 1)
    assert.equal(deck.projektListe().some((x) => x.pfad === fremd), false, 'der fremde Ordner ist kein Projekt geworden')

    // Ein bekanntes Projekt und ein Ordner darin gehen wie bisher.
    assert.equal((await deck.befehl(['hinweis', 'eins'], { projektPfad: eigen })).code, 0)
    const tief = await deck.befehl(['hinweis', 'zwei'], { projektPfad: path.join(eigen, 'src', 'tief') })
    assert.equal(tief.code, 0, tief.aus)
    assert.equal(fs.readdirSync(path.join(eigen, '.coop', 'hinweise')).filter((f) => f.endsWith('.json')).length, 2)
    assert.equal(deck.projektListe().filter((x) => x.pfad.startsWith(eigen)).length, 1, 'der Unterordner ist kein eigenes Projekt')

    // Eine Session, die es nicht gibt, fällt nicht auf den Ordner zurück.
    const u = await deck.befehl(['hinweis', 'drei'], { projektPfad: eigen, sitzung: 'gibt-es-nicht' })
    assert.equal(u.code, 1, u.aus)
    assert.equal(fs.readdirSync(path.join(eigen, '.coop', 'hinweise')).filter((f) => f.endsWith('.json')).length, 2)

    // Eine echte Session arbeitet in ihrem Projekt, was immer sie als Ordner schickt.
    const s = await deck.sitzungStarten({ projektId: p.id, art: 'terminal' })
    const e = await deck.befehl(['hinweis', 'vier'], { projektPfad: fremd, sitzung: s.id })
    assert.equal(e.code, 0, e.aus)
    assert.equal(fs.existsSync(path.join(fremd, '.coop', 'hinweise')), false)
    assert.equal(fs.readdirSync(path.join(eigen, '.coop', 'hinweise')).filter((f) => f.endsWith('.json')).length, 3)
    await deck.sitzungen.beenden(s.id)
  } finally { deck.stop() }
})
