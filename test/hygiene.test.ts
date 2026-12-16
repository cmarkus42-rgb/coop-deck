// Hygiene der Artefakte (R-88, V17): was fällig ist, was `coop aufraeumen erledigen` wegräumt und was nicht.
process.env.COOP_DECK_SPRACHE = 'de'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-hygiene-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')

const TAG = 24 * 60 * 60 * 1000
const jetzt = Date.parse('2026-12-15T12:00:00Z')
const vor = (tage: number) => new Date(jetzt - tage * TAG).toISOString()

function projekt() {
  const pfad = fs.mkdtempSync(path.join(tmp, 'p-'))
  const art: Record<string, unknown>[] = []
  const schreibe = (rel: string, inhalt: unknown) => {
    const f = path.join(pfad, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt))
  }
  const artefakt = (id: string, typ: string, extra: Record<string, unknown> = {}, daten?: unknown) => {
    const a = { format: 1, id, titel: id, typ, typVersion: 1, erstellt: vor(1), ...(daten ? { daten: 'daten.json' } : {}), ...extra }
    art.push(a)
    if (daten) schreibe(`.coop/artefakte/${id}/daten.json`, daten)
  }
  return { pfad, art, schreibe, artefakt }
}

test('Hygiene: beantwortete Fragebögen, erledigte Berichte, Erledigtes und Konfliktkopien sind fällig', async () => {
  const hy = await import('../src/core/hygiene')
  const p = projekt()
  p.artefakt('roadmap', 'roadmap', {}, { punkte: [{ id: 'R-1', status: 'erledigt' }, { id: 'R-2', status: 'offen' }] })
  p.artefakt('fertig', 'fragebogen', {}, { fragen: [{ antwort: 'ja' }, { antwort: 'B' }] })
  p.artefakt('teil', 'fragebogen', {}, { fragen: [{ antwort: 'ja' }, { antwort: '' }] })
  p.artefakt('leer-neu', 'fragebogen', {}, { fragen: [{ antwort: '' }] })
  p.artefakt('leer-alt', 'fragebogen', { erstellt: vor(30) }, { fragen: [{ antwort: '' }] })
  p.schreibe('.coop/berichte/a.md', '# A\nZu R-1.')
  p.schreibe('.coop/berichte/b.md', '# B\nZu R-1 und R-2.')
  p.schreibe('.coop/berichte/lose.md', '# lose')
  p.artefakt('bericht-a', 'dokument', { quelle: '.coop/berichte/a.md' })
  p.artefakt('bericht-b', 'dokument', { quelle: '.coop/berichte/b.md' })
  p.schreibe('.coop/rueckmeldungen/r1.json', { id: 'r1', status: 'erledigt', zeit: vor(40), erledigt: { zeit: vor(30) } })
  p.schreibe('.coop/rueckmeldungen/r1.md', 'x')
  p.schreibe('.coop/rueckmeldungen/r2.json', { id: 'r2', status: 'erledigt', zeit: vor(3), erledigt: { zeit: vor(2) } })
  p.artefakt('uebergabe', 'uebergabe', {}, { eintraege: [
    { id: 'U-3', zeit: vor(20), erledigt: vor(19) },
    { id: 'U-2', zeit: vor(25), erledigt: vor(24) },
    { id: 'U-1', zeit: vor(30) },
  ] })
  p.schreibe('.coop/artefakte/roadmap/daten (conflicted copy 2026-12-01).json', '{}')

  const e = { pfad: p.pfad, artefakte: p.art as never, datenPfad: (a: { id: string; daten?: string }) => (a.daten ? path.join(p.pfad, '.coop', 'artefakte', a.id, a.daten) : null), jetzt }
  const posten = hy.faellig(e)
  const arten = (art: string) => posten.filter((x) => x.art === art).map((x) => x.artefakt ?? x.datei)
  assert.deepEqual(arten('fragebogen-fertig'), ['fertig'])
  assert.deepEqual(arten('fragebogen-teil'), ['teil'])
  assert.deepEqual(arten('fragebogen-alt'), ['leer-alt'])
  assert.deepEqual(arten('bericht-erledigt'), ['bericht-a'], 'b nennt noch einen offenen Punkt')
  assert.deepEqual(arten('bericht-lose'), ['.coop/berichte/lose.md'])
  assert.equal(arten('rueckmeldungen').length, 1)
  assert.equal(arten('uebergaben').length, 1)
  assert.equal(arten('konflikt').length, 1)
  assert.match(hy.alsText(posten), /Projektblatt/)
  assert.equal(hy.vermerke(posten).fertig, 'beantwortet, aufräumen')

  // Mechanisch: nur über der Frist, die neueste Übergabe bleibt, Inhalte bleiben unberührt.
  assert.deepEqual(hy.erledigen(e), { rueckmeldungen: 1, uebergaben: 1 })
  assert.ok(!fs.existsSync(path.join(p.pfad, '.coop/rueckmeldungen/r1.json')))
  assert.ok(!fs.existsSync(path.join(p.pfad, '.coop/rueckmeldungen/r1.md')))
  assert.ok(fs.existsSync(path.join(p.pfad, '.coop/rueckmeldungen/r2.json')))
  const ue = JSON.parse(fs.readFileSync(path.join(p.pfad, '.coop/artefakte/uebergabe/daten.json'), 'utf8')).eintraege.map((x: { id: string }) => x.id)
  assert.deepEqual(ue, ['U-3', 'U-1'])
  assert.ok(fs.existsSync(path.join(p.pfad, '.coop/artefakte/fertig/daten.json')))
})

test('Hygiene: ein aufgeräumtes Projekt meldet nichts', async () => {
  const hy = await import('../src/core/hygiene')
  const p = projekt()
  p.artefakt('leer-neu', 'fragebogen', {}, { fragen: [{ antwort: '' }] })
  assert.equal(hy.alsText(hy.faellig({ pfad: p.pfad, artefakte: p.art as never, datenPfad: () => null, jetzt })), 'Nichts aufzuräumen: die Artefakte sind auf dem Stand.')
})

test('Handy-Zugang: Gerät aus dem User-Agent ohne Versionen (R-92)', async () => {
  const { geraetAus } = await import('../src/core/mobil')
  assert.equal(geraetAus('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'iPhone · Safari')
  assert.equal(geraetAus('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'), 'Android · Chrome')
  assert.equal(geraetAus('Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'), 'iPad · Chrome')
  assert.equal(geraetAus(''), '?')
})
