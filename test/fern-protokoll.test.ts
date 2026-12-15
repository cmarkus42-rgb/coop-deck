// Fernprotokoll (R-75): Rechner mit verschiedener Fassung, aber gleichem Protokoll verbinden sich; was der Rechner dort
// nicht kennt, scheitert hier sofort mit „zu alt“; ein unverträgliches Protokoll nennt beide Fassungen und was zu tun ist.
// Und der Abdruck: Wer die Freigabeliste oder die Fern-Ereignisse ändert, muss hier entscheiden.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { execFileSync } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-protokoll-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'hier')
process.env.COOP_DECK_SOCKET = `coopdeck-protokoll-hier-${process.pid}`
const WURZEL = path.resolve(__dirname, '..')
const KONFIG = path.join(tmp, 'ziele.json')
process.env.COOP_DECK_SSH = path.join(WURZEL, 'test', 'hilfen', 'ssh-attrappe.mjs')
process.env.ATTRAPPE = KONFIG
process.env.ATTRAPPE_LOG = path.join(tmp, 'ssh.log')

const DORT = path.join(tmp, 'dort')
const DORT_ZUSTAND = process.platform === 'darwin' ? path.join(DORT, 'Library', 'Application Support', 'coop-deck') : path.join(DORT, '.local', 'share', 'coop-deck')
const DECK = path.join(tmp, 'deck-dort')
const SOCKET_DORT = `coopdeck-protokoll-dort-${process.pid}`
const FASSUNG_DORT = '0.0.3+abcdef1234'

const ohneTmux = (() => { try { execFileSync('tmux', ['-V']); return false } catch { return true } })()
const tmuxOrt = (() => { try { return execFileSync('sh', ['-c', 'command -v tmux']).toString().trim() } catch { return '' } })()

type Fn = typeof import('../src/core/fern')
type Pr = typeof import('../src/core/fern/protokoll')
type Vb = typeof import('../src/core/fern/verbindung')
type Gs = typeof import('../src/core/fern/gegenseite')
let fn: Fn, pr: Pr, vb: Vb, gs: Gs
let ferne: InstanceType<Fn['Fernrechner']>

function umgebungDort(extra: Record<string, string> = {}): Record<string, string> {
  return {
    PATH: [path.dirname(process.execPath), tmuxOrt ? path.dirname(tmuxOrt) : '', '/usr/bin', '/bin'].filter(Boolean).join(':'),
    SHELL: '/bin/sh', COOP_DECK_SOCKET: SOCKET_DORT, COOP_DECK_SPRACHE: 'de', COOP_DECK_OHNE_MITTEILUNG: '1', COOP_DECK_ROOT: DECK,
    NODE_OPTIONS: `--import=${pathToFileURL(path.join(WURZEL, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href}`,
    ...extra,
  }
}

before(async () => {
  fs.mkdirSync(path.join(DECK, 'dist', 'cli'), { recursive: true })
  fs.mkdirSync(path.join(DECK, 'dist', 'kern'), { recursive: true })
  fs.writeFileSync(path.join(DECK, 'dist', 'cli', 'coop.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'cli', 'coop.ts'))})\n`)
  fs.writeFileSync(path.join(DECK, 'dist', 'kern', 'coop-deck-kern.js'), `require(${JSON.stringify(path.join(WURZEL, 'src', 'kern', 'coop-deck-kern.ts'))})\n`)
  for (const n of ['typen', 'node_modules', 'anleitung']) fs.symlinkSync(path.join(WURZEL, n), path.join(DECK, n))
  fs.mkdirSync(DORT, { recursive: true })
  fs.writeFileSync(KONFIG, JSON.stringify({ ziele: {
    // Ein anderer Stand dort (andere Fassung), aber dasselbe Fernprotokoll.
    'probe@dort': { home: DORT, env: umgebungDort({ COOP_DECK_FASSUNG: FASSUNG_DORT }) },
    // Ein neueres Deck dort mit einem Protokoll, das dieses nicht versteht.
    'probe@neu': { home: path.join(tmp, 'neu'), env: umgebungDort({ COOP_DECK_FASSUNG: '0.1.0+fedcba9876', COOP_DECK_FERN_PROTOKOLL: '9', COOP_DECK_SOCKET: `${SOCKET_DORT}-neu` }) },
  } }))
  fs.mkdirSync(path.join(tmp, 'neu'), { recursive: true })
  fn = await import('../src/core/fern')
  pr = await import('../src/core/fern/protokoll')
  vb = await import('../src/core/fern/verbindung')
  gs = await import('../src/core/fern/gegenseite')
  ferne = new fn.Fernrechner({ eigeneKennung: () => 'f'.repeat(32), fassung: 'quelltext', zeiten: { ersteMs: 200, maxMs: 1500, pulsMs: 300, stilleMs: 3000, schrittMs: 15000 } })
})

after(async () => {
  ferne?.stop()
  for (const z of [DORT_ZUSTAND]) { try { process.kill(JSON.parse(fs.readFileSync(path.join(z, 'oberflaeche-zugang.json'), 'utf-8')).pid, 'SIGTERM') } catch { /* keiner */ } }
  const log = process.env.ATTRAPPE_LOG!
  for (const z of fs.existsSync(log) ? fs.readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean) : []) {
    const { pid, argv } = JSON.parse(z) as { pid: number; argv: string[] }
    if (argv.includes('-L')) { try { process.kill(pid, 'SIGKILL') } catch { /* schon weg */ } }
  }
  for (const s of [SOCKET_DORT, `${SOCKET_DORT}-neu`]) { try { execFileSync('tmux', ['-L', s, 'kill-server'], { stdio: 'ignore' }) } catch { /* keiner */ } }
  await new Promise((r) => setTimeout(r, 300))
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** Unterschied zweier Listen, in beide Richtungen. */
function unterschied(ist: readonly string[], soll: readonly string[]): { neu: string[]; weg: string[] } {
  return { neu: ist.filter((x) => !soll.includes(x)), weg: soll.filter((x) => !ist.includes(x)) }
}

test('Abdruck: Freigabeliste, Fern-Ereignisse, eigene Fassungen und Kanal entsprechen dem Abdruck ihres Fernprotokolls', () => {
  const nr = pr.PROTOKOLL_NUMMER
  const voll = pr.abdruckVoll(nr)
  assert.ok(voll, `Für Fernprotokoll ${nr} gibt es keinen Abdruck in src/core/fern/protokoll.ts (ABDRUCK[${nr}]). Wer die Nummer erhöht, legt einen neuen Abdruck an: grund = die Listen dieses Stands, ergaenzungen = [].`)
  const ist = pr.stand()
  const meldungen: string[] = []
  const namen = { methoden: 'FERN_METHODEN', ereignisse: 'FERN_EREIGNISSE', nurAlsErsatz: 'NUR_ALS_ERSATZ', kanal: 'FERN_KANAL' } as const
  for (const k of ['methoden', 'ereignisse', 'nurAlsErsatz', 'kanal'] as const) {
    const u = unterschied(ist[k], voll[k])
    if (u.neu.length) meldungen.push(`${namen[k]} hat, was im Abdruck fehlt: ${u.neu.join(', ')}`)
    if (u.weg.length) meldungen.push(`${namen[k]} hat nicht mehr, was im Abdruck steht: ${u.weg.join(', ')}`)
  }
  assert.equal(meldungen.length, 0, [
    `Der Fernkanal weicht vom Abdruck für Fernprotokoll ${nr} ab (src/core/fern/protokoll.ts):`,
    ...meldungen.map((m) => `  - ${m}`),
    'Entscheiden (siehe CONTRIBUTING.md, „Talking to other computers“):',
    `  - Nur hinzugefügt, und ein älterer Rechner darf es einfach nicht kennen: verträglich. In ABDRUCK[${nr}].ergaenzungen`,
    "    eine Zeile anhängen, etwa { was: 'R-xx', methoden: ['…'] } (ereignisse, nurAlsErsatz, kanal ebenso).",
    '  - Entfernt, umgedeutet, andere Argumente oder Antworten, oder eine Sicherheitsänderung: PROTOKOLL_NUMMER erhöhen',
    '    und für die neue Nummer einen Abdruck mit diesem Stand als grund anlegen. Ältere Rechner verbinden sich dann nicht mehr.',
  ].join('\n'))
})

test('Abdruck: Ergänzungen fügen nur hinzu, und eigene Fassungen nur für Methoden, die mit ihnen kommen', () => {
  for (const [nr, a] of Object.entries(pr.ABDRUCK)) {
    const bisher = { methoden: [...a.grund.methoden], ereignisse: [...a.grund.ereignisse], nurAlsErsatz: [...a.grund.nurAlsErsatz], kanal: [...a.grund.kanal] }
    for (const k of ['methoden', 'ereignisse', 'nurAlsErsatz', 'kanal'] as const) assert.equal(new Set(bisher[k]).size, bisher[k].length, `ABDRUCK[${nr}].grund.${k} hat Doppelte`)
    assert.ok(bisher.nurAlsErsatz.every((m) => bisher.methoden.includes(m)), `ABDRUCK[${nr}].grund: nurAlsErsatz nennt eine Methode, die es nicht gibt`)
    for (const e of a.ergaenzungen) {
      assert.ok(e.was, `ABDRUCK[${nr}]: eine Ergänzung ohne „was“`)
      for (const k of ['methoden', 'ereignisse', 'nurAlsErsatz', 'kanal'] as const) {
        const doppelt = (e[k] ?? []).filter((x) => bisher[k].includes(x))
        assert.deepEqual(doppelt, [], `ABDRUCK[${nr}], Ergänzung ${e.was}: ${k} steht schon im Abdruck`)
      }
      // Eine bestehende Methode nachträglich nur noch als eigene Fassung: das ändert ihre Bedeutung, also neue Nummer.
      const spaet = (e.nurAlsErsatz ?? []).filter((m) => !(e.methoden ?? []).includes(m))
      assert.deepEqual(spaet, [], `ABDRUCK[${nr}], Ergänzung ${e.was}: nurAlsErsatz für bestehende Methoden ist eine Sicherheitsänderung (neue Nummer)`)
      for (const k of ['methoden', 'ereignisse', 'nurAlsErsatz', 'kanal'] as const) bisher[k].push(...(e[k] ?? []))
    }
  }
  assert.equal(pr.FERN_PROTOKOLL, pr.PROTOKOLL_NUMMER, 'in den Tests ohne Überschreibung')
})

test('Urteil ohne Tunnel: andere Fassung mit gleichem Protokoll verbindet; ohne Nummer gilt der Stand vor R-75 (1)', () => {
  const r = { name: 'dort', ziel: 'x', seit: '' }
  const u = { eigeneKennung: () => 'f'.repeat(32), fassung: '0.0.5+aaaaaa1111', protokoll: 1 }
  const antwort = (werte: [string, string][]) => gs.lesen({ code: 0, werte: [...werte, ['ende', 'ja']], fehler: '' })
  // Deck dort vor R-75: `kern fassung` schreibt nur die Fassung, ohne zweite Zeile.
  const alt = antwort([['deck', 'einstellung\t/d'], ['fassung', '0.0.4+57ee949000'], ['protokoll', ''], ['kern', 'steht']])
  assert.equal(alt.protokoll, 1)
  assert.equal(vb.hindernis(alt, r, u), null)
  // Laufender Kern vor R-75: sein Zugang nennt keine Nummer.
  const kern = antwort([['kern', 'laeuft\t42'], ['kernfassung', '0.0.4+57ee949000'], ['kernprotokoll', '']])
  assert.equal(kern.kernProtokoll, 1)
  assert.equal(vb.hindernis(kern, r, u), null)
  // Andere Nummer: gestört, mit beiden Fassungen und Nummern.
  const neu = antwort([['kern', 'laeuft\t42'], ['kernfassung', '0.1.0+fedcba9876'], ['kernprotokoll', '2']])
  assert.deepEqual(vb.hindernis(neu, r, u), { grund: 'fassung', fassung: { hier: u.fassung, dort: '0.1.0+fedcba9876' }, protokoll: { hier: 1, dort: 2 } })
  assert.match(vb.rat({ hier: 1, dort: 2 }, 'dort'), /hier den neuen Stand/)
  assert.match(vb.rat({ hier: 2, dort: 1 }, 'dort'), /dort den neuen Stand/)
  // Neustart hilft nur, wenn das Deck dort schon die Nummer von hier hat.
  const kernAltDeckNeu = antwort([['deck', 'einstellung\t/d'], ['fassung', '0.0.5+bbbbbb2222'], ['protokoll', '2'], ['kern', 'laeuft\t42'], ['kernfassung', '0.0.4+57ee949000'], ['kernprotokoll', '']])
  assert.equal(vb.neustartArt(kernAltDeckNeu, r, 2), 'fremd')
  assert.equal(vb.neustartArt(kernAltDeckNeu, r, 1), undefined)
  // Was keine Nummer ist, zählt nicht; ohne Fassung keine Nummer.
  assert.equal(antwort([['fassung', 'Befehl unbekannt'], ['protokoll', '1; rm']]).protokoll, undefined)
})

test('Fähigkeiten: Antwort des Rechners, sonst der Grundstock seiner Nummer; was hier dazukam, fehlt dort', () => {
  const g0 = pr.gegenueberLesen(new Error('Unbekannte Methode: fernFaehigkeiten'), 1, '0.0.4+57ee949000')
  assert.equal(g0.selbst, false)
  assert.deepEqual(g0.methoden, pr.ABDRUCK[1].grund.methoden)
  const g1 = pr.gegenueberLesen({ protokoll: 1, methoden: ['projekte', 'x"; rm', 7], ereignisse: ['sitzung'] }, 1, 'f')
  assert.equal(g1.selbst, true)
  assert.deepEqual(g1.methoden, ['projekte'])
  const f = pr.fehltDort(g1)
  assert.ok(f.methoden.includes('projektHinzufuegen') && !f.methoden.includes('projekte'))
  assert.ok(f.ereignisse.includes('frage') && !f.ereignisse.includes('sitzung'))
})

test('Zwei Fassungen, ein Protokoll: verbunden und bedienbar; die Fassung dort steht in Lage, Test und Liste', { skip: ohneTmux, timeout: 90000 }, async () => {
  ferne.neu('probe@dort', { deck: DECK })
  const b = await ferne.testen('dort')
  const f = b.schritte.find((s) => s.was === 'fassung')!
  assert.equal(f.ok, true, f.text)
  assert.match(f.text, /verschieden, aber verträglich \(Fernprotokoll 1\)/)
  const l = await ferne.verbinden('dort')
  assert.equal(l.zustand, 'verbunden', String(l.meldung))
  assert.deepEqual(l.fassung, { hier: 'quelltext', dort: FASSUNG_DORT })
  assert.deepEqual(l.protokoll, { hier: 1, dort: 1 })
  assert.equal(l.fehlt, undefined, 'derselbe Kanal: dort fehlt nichts')
  // Bedienbar: Aufrufe gehen hin und kommen zurück.
  assert.ok(Array.isArray(await ferne.ruf('dort', 'projekte')))
  const ich = await ferne.ruf('dort', 'fernRechner') as { fassung: string }
  assert.equal(ich.fassung, FASSUNG_DORT)
  // `coop rechner liste` zeigt die Fassung dort und, weil sie abweicht, die von hier.
  const { lageZeile } = await import('../src/cli/rechner')
  assert.match(lageZeile(l), new RegExp(`Fassung ${FASSUNG_DORT.replace('+', '\\+')} \\(hier quelltext\\)`))
})

test('Kennt der Rechner dort eine Methode nicht, scheitert der Aufruf hier sofort mit „zu alt“ und seiner Fassung', { skip: ohneTmux, timeout: 30000 }, async () => {
  assert.equal(ferne.lage().find((x) => x.name === 'dort')!.zustand, 'verbunden')
  // So sähe es mit einem älteren Rechner aus, der `projektHinzufuegen` noch nicht hat (vor R-73).
  const v = (ferne as unknown as { verbindungen: Map<string, { gegenueber: { methoden: string[] } }> }).verbindungen.get('dort')!
  v.gegenueber.methoden = v.gegenueber.methoden.filter((m) => m !== 'projektHinzufuegen')
  const t0 = Date.now()
  await assert.rejects(ferne.projektAufnehmen('dort', '/tmp'), (e: Error) => /Deck auf dort zu alt/.test(e.message) && e.message.includes(FASSUNG_DORT) && /projektHinzufuegen/.test(e.message))
  assert.ok(Date.now() - t0 < 1000, 'kein hängender Aufruf')
  // Anderes geht weiter.
  assert.ok(Array.isArray(await ferne.ruf('dort', 'projekte')))
  await ferne.trennen('dort', { stoppen: true })
})

test('Unverträgliches Protokoll: gestört, mit beiden Fassungen und was zu tun ist; kein Tunnel', { skip: ohneTmux, timeout: 90000 }, async () => {
  ferne.neu('probe@neu', { deck: DECK })
  const tunnel = () => fs.readFileSync(process.env.ATTRAPPE_LOG!, 'utf-8').split('\n').filter((z) => z.includes('-L') && z.includes('probe@neu')).length
  const vorher = tunnel()
  const l = await ferne.verbinden('neu')
  assert.equal(l.zustand, 'gestoert')
  assert.equal(l.grund, 'fassung')
  assert.deepEqual(l.protokoll, { hier: 1, dort: 9 })
  assert.match(String(l.meldung), /dort 0\.1\.0\+fedcba9876 \(Fernprotokoll 9\), hier quelltext \(Fernprotokoll 1\)/)
  assert.match(String(l.meldung), /Das Deck auf neu ist neuer: hier den neuen Stand bauen/)
  assert.equal(l.neustart, undefined)
  assert.equal(tunnel(), vorher)
  await ferne.entfernen('neu')
})
