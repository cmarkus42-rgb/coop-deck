process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-design-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-design-${process.pid}`

type DeckMod = typeof import('../src/core/deck')
type Srv = typeof import('../src/core/server')
let deckMod: DeckMod, srv: Srv

before(async () => {
  deckMod = await import('../src/core/deck')
  srv = await import('../src/core/server')
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** Ein kleines System in der Ordnerform der Designsysteme. */
function systemAnlegen(sammel: string, ordner: string, name: string): string {
  const d = path.join(sammel, ordner)
  fs.mkdirSync(path.join(d, 'components', 'Button'), { recursive: true })
  fs.mkdirSync(path.join(d, 'fonts'), { recursive: true })
  fs.writeFileSync(path.join(d, 'tokens.json'), JSON.stringify({
    name, version: 3,
    color: { themes: [{ id: 'night', name: 'Night' }, { id: 'day', name: 'Day' }], tokens: [{ name: 'ink', value: { night: '#eeecfa', day: '#14121f' }, usage: 'Text' }, { name: 'track', value: { night: '{ink}', day: '#000' } }] },
    type: { fonts: [{ family: 'Probe', file: 'fonts/Probe.ttf', weight: '400' }], families: { text: '"Probe", sans-serif' }, groups: [{ name: 'Text', family: 'text', styles: [{ name: 'body', fontSize: '16px', sample: 'Hallo' }] }] },
    spacing: { tokens: [{ name: 'space-1', value: '4px' }] },
  }))
  fs.writeFileSync(path.join(d, 'tokens.css'), ':root { --ink: #eeecfa; }')
  fs.writeFileSync(path.join(d, 'README.md'), '# Markenbuch\n\n<script>fetch("/api/cli")</script>Regeln.')
  fs.writeFileSync(path.join(d, 'components', 'Button', 'README.md'), 'Löst eine Aktion aus.')
  fs.writeFileSync(path.join(d, 'components', 'Button', 'preview.html'), '<!-- @dsCard group="Actions" height=200 -->\n<!doctype html><script>fetch("/api/cli")</script><button>Deploy</button>')
  fs.writeFileSync(path.join(d, 'fonts', 'Probe.ttf'), 'keine echte Schrift')
  return d
}

test('Designsystem: Sammelordner, Zuordnung zu mehreren Projekten, Briefing und Lösen', async () => {
  const sammel = path.join(tmp, 'Designsysteme')
  const nc = systemAnlegen(sammel, 'Leuchtwerk', 'Leuchtwerk')
  systemAnlegen(sammel, 'zweitsystem', 'zweitsystem')
  fs.mkdirSync(path.join(sammel, 'kein-system'))
  const a = path.join(tmp, 'projekt-a')
  const b = path.join(tmp, 'projekt-b')
  fs.mkdirSync(a)
  fs.mkdirSync(b)
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(a)) // wie der Mensch im Fenster (R-97)
  assert.ok(deck.projekte.hinzufuegen(b))
  try {
    // Ohne Sammelordner gibt es keine Systeme, und das sagt der Befehl.
    assert.match((await deck.befehl(['design', 'liste'], { projektPfad: a })).aus, /Kein Sammelordner/)
    assert.match((await deck.befehl(['artefakt', 'neu', 'designsystem', 'Leuchtwerk'], { projektPfad: a })).aus, /Fehler: Kein Sammelordner/)

    deck.designOrdnerSetzen([sammel])
    assert.deepEqual(deck.designsysteme().map((s) => s.id), ['leuchtwerk', 'zweitsystem'])
    const nach = deck.designsysteme()[0]
    assert.deepEqual(nach.bausteine, [{ name: 'Button', readme: true, vorschau: true, gruppe: 'Actions', hoehe: 200 }])

    // Zuordnen: ohne --system gilt der Titel als Name; das Projekt nennt nur die Kennung.
    const r = await deck.befehl(['artefakt', 'neu', 'designsystem', 'Leuchtwerk'], { projektPfad: a })
    assert.match(r.aus, /Angelegt: leuchtwerk \(designsystem\)/)
    const pa = deck.projekte.liste().find((x) => x.pfad === a)!
    const daten = JSON.parse(fs.readFileSync(path.join(a, '.coop/artefakte/leuchtwerk/daten.json'), 'utf-8'))
    assert.equal(daten.system, 'leuchtwerk')
    assert.ok(!JSON.stringify(daten).includes(sammel))
    // Zweimal dasselbe System: dasselbe Artefakt, kein zweites.
    await deck.befehl(['artefakt', 'neu', 'designsystem', 'Noch eins', '--system', 'leuchtwerk'], { projektPfad: a })
    assert.equal(deck.projekte.artefakte(pa).filter((x) => x.typ === 'designsystem').length, 1)
    await deck.befehl(['artefakt', 'neu', 'designsystem', 'Mein Design', '--system', 'leuchtwerk'], { projektPfad: b })
    assert.match((await deck.befehl(['artefakt', 'neu', 'designsystem', 'X', '--system', '../../etc'], { projektPfad: b })).aus, /gibt es nicht\. Vorhanden: leuchtwerk, zweitsystem/)
    assert.deepEqual(deck.designNutzer('leuchtwerk').map((x) => x.name).sort(), ['projekt-a', 'projekt-b'])
    assert.match((await deck.befehl(['design', 'liste'], { projektPfad: a })).aus, /^leuchtwerk\tLeuchtwerk 3\t.*\tdiesem Projekt zugeordnet\nzweitsystem\tzweitsystem 3\t[^\t]+$/)

    // Briefing nennt System, Ordner, Tokens und Bausteine; Text aus dem System steht nicht darin.
    const brief = deck.briefing(pa, { id: 'x', titel: 'Probe' })
    assert.match(brief, /## Designsystem/)
    assert.ok(brief.includes(`**Leuchtwerk 3** liegt in \`${nc}\``))
    assert.ok(brief.includes(path.join(nc, 'tokens.json')) && brief.includes(path.join(nc, 'tokens.css')))
    assert.match(brief, /Bausteine in `.*components\/<Name>\/` .*: Button/)
    assert.ok(!brief.includes('Regeln.') && !brief.includes('fetch('))
    // Ein Projekt, das eine fremde Kennung in die Daten schreibt, bekommt nichts Ausgedachtes ins Briefing.
    fs.writeFileSync(path.join(a, '.coop/artefakte/leuchtwerk/daten.json'), JSON.stringify({ format: 1, titel: 'x', system: '/etc' }))
    assert.ok(!deck.briefing(pa, { id: 'x', titel: 'Probe' }).includes('## Designsystem'))
    fs.writeFileSync(path.join(a, '.coop/artefakte/leuchtwerk/daten.json'), JSON.stringify({ format: 1, titel: 'x', system: 'leuchtwerk' }))

    // Lösen: Artefakt weg, Ordner des Systems unberührt, anderes Projekt behält es.
    const vorher = fs.readdirSync(nc).sort()
    assert.match((await deck.befehl(['artefakt', 'loesen', 'leuchtwerk'], { projektPfad: a })).aus, /Gelöst: leuchtwerk/)
    assert.ok(!fs.existsSync(path.join(a, '.coop/artefakte/leuchtwerk')))
    assert.deepEqual(fs.readdirSync(nc).sort(), vorher)
    assert.deepEqual(deck.designNutzer('leuchtwerk').map((x) => x.name), ['projekt-b'])
    assert.match((await deck.befehl(['artefakt', 'loesen', 'leuchtwerk'], { projektPfad: a })).aus, /Fehler: coop artefakt loesen/)
  } finally {
    deck.stop()
  }
})

test('Designsystem: Seite mit Daten des Systems, Vorschauen und Schriften abgeschottet (V10), Lösen aus der Seite', async () => {
  const sammel = path.join(tmp, 'Sammel2')
  systemAnlegen(sammel, 'Leuchtwerk', 'Leuchtwerk')
  const projekt = path.join(tmp, 'projekt-c')
  fs.mkdirSync(projekt)
  const deck = new deckMod.Deck()
  assert.ok(deck.projekte.hinzufuegen(projekt)) // wie der Mensch im Fenster (R-97)
  const server = await srv.serverStarten(deck)
  try {
    deck.designOrdnerSetzen([sammel])
    await deck.befehl(['artefakt', 'neu', 'designsystem', 'Leuchtwerk'], { projektPfad: projekt })
    const pid = deck.projekte.liste().find((x) => x.pfad === projekt)!.id
    const kopf = { 'x-coop-token': deck.seitenToken }
    const seite = await fetch(`${deck.basis()}/p/${pid}/a/leuchtwerk/?t=${deck.seitenToken}`)
    assert.equal(seite.status, 200)
    assert.match(await seite.text(), /\/typ\/designsystem\/designsystem\.js/)
    const api = await (await fetch(`${deck.basis()}/api/p/${pid}/a/leuchtwerk`, { headers: kopf })).json() as { fehler: string[]; design: { name: string; tokens: { name: string }; readme: string; basis: string; bausteine: { name: string; vorschau: string; text: string }[] } }
    assert.deepEqual(api.fehler, [])
    assert.equal(api.design.tokens.name, 'Leuchtwerk')
    assert.match(api.design.readme, /Markenbuch/)
    assert.equal(api.design.bausteine[0].text, 'Löst eine Aktion aus.')

    // Vorschau: eigene Kennung je System, abgeschottet, ohne Token in der Adresse.
    const v = api.design.bausteine[0].vorschau
    assert.match(new URL(v).pathname, /^\/u\/[a-f0-9]{32}\/d\/leuchtwerk\/components\/Button\/preview\.html$/)
    assert.ok(!v.includes(deck.token) && !v.includes(deck.seitenToken))
    const vr = await fetch(v)
    assert.equal(vr.status, 200)
    assert.match(vr.headers.get('content-security-policy') ?? '', /^sandbox allow-scripts;.*connect-src 'none'/)
    assert.equal((await fetch(v.replace(/\/u\/[a-f0-9]{4}/, '/u/0000'))).status, 403)
    // Die Kennung eines Projekts öffnet kein System, und aus dem Ordner führt kein Weg hinaus.
    assert.equal((await fetch(`${srv.fremdBasis(deck, pid).replace(`/p/${pid}`, '')}/d/leuchtwerk/tokens.json`)).status, 403)
    assert.equal((await fetch(`${api.design.basis}..%2F..%2Fetc%2Fpasswd`)).status, 404)
    // Schriften lädt auch eine Vorschau aus leerer Herkunft; andere Dateien bekommen keine Freigabe.
    const schrift = await fetch(`${api.design.basis}fonts/Probe.ttf`)
    assert.equal(schrift.headers.get('access-control-allow-origin'), '*')
    assert.equal(schrift.headers.get('content-type'), 'font/ttf')
    assert.equal((await fetch(`${api.design.basis}tokens.json`)).headers.get('access-control-allow-origin'), null)

    // Lösen aus der Seite: die Seite nennt nur Art und Artefakt.
    const aktionen: { art: string; artefakt?: string }[] = []
    deck.on('aktion', (_p: string, x: { art: string; artefakt?: string }) => aktionen.push(x))
    const r = await fetch(`${deck.basis()}/api/p/${pid}/aktion`, { method: 'POST', headers: { cookie: `coop_t=${deck.seitenToken}` }, body: JSON.stringify({ art: 'design-loesen', artefakt: 'leuchtwerk' }) })
    assert.equal(r.status, 200)
    assert.deepEqual(aktionen, [{ art: 'design-geloest', artefakt: 'leuchtwerk' }])
    assert.ok(!fs.existsSync(path.join(projekt, '.coop/artefakte/leuchtwerk')))
    assert.ok(fs.existsSync(path.join(sammel, 'Leuchtwerk', 'tokens.json')))
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
  }
})
