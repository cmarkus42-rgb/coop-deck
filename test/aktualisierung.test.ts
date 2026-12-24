// Aktualisierung (R-99): zwei Aktualisierungen in einem Prozess, A als Quelle, B folgt ihr. Echte git-Repositories in
// einem Wegwerfordner; die Fernverbindung ist eine Attrappe, die die Fernmethoden von A ruft (mit JSON dazwischen, wie
// der Kanal), und der Bau ist eine Attrappe, die eine App mit dem ausgecheckten Commit in die Stufe legt. Kein
// electron-builder, kein Netz. Der Weg über zwei echte Kerne steht in aktualisierung-zwei.test.ts.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-akt-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')

type Ak = typeof import('../src/core/aktualisierung')
type Ta = typeof import('../src/core/tausch')
type Pr = typeof import('../src/core/fern/protokoll')
type Fg = typeof import('../src/core/fern/freigabe')
type Hk = typeof import('../src/core/herkunft')
let ak: Ak, ta: Ta, pr: Pr, fg: Fg, hk: Hk

const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'probe', GIT_AUTHOR_EMAIL: 'probe@beispiel.invalid', GIT_COMMITTER_NAME: 'probe', GIT_COMMITTER_EMAIL: 'probe@beispiel.invalid' } }).trim()
const Q = path.join(tmp, 'quelle')
const Z = path.join(tmp, 'ziel')
let c1 = '', c2 = '', c3 = ''

before(async () => {
  ak = await import('../src/core/aktualisierung')
  ta = await import('../src/core/tausch')
  pr = await import('../src/core/fern/protokoll')
  fg = await import('../src/core/fern/freigabe')
  hk = await import('../src/core/herkunft')
  fs.mkdirSync(Q, { recursive: true })
  git(Q, 'init', '-q', '-b', 'main')
  fs.writeFileSync(path.join(Q, 'package-lock.json'), '{"v":1}\n')
  fs.writeFileSync(path.join(Q, 'inhalt.txt'), 'eins\n')
  git(Q, 'add', '.'); git(Q, 'commit', '-q', '-m', 'eins')
  c1 = git(Q, 'rev-parse', 'HEAD')
  // Der Zielrechner hat nur den ersten Stand: geklont, bevor es weitergeht.
  git(tmp, 'clone', '-q', Q, Z)
  fs.mkdirSync(path.join(Z, 'node_modules'))
  fs.writeFileSync(path.join(Q, 'inhalt.txt'), 'zwei\n')
  git(Q, 'commit', '-q', '-am', 'zwei')
  c2 = git(Q, 'rev-parse', 'HEAD')
  fs.writeFileSync(path.join(Q, 'package-lock.json'), '{"v":2}\n')
  git(Q, 'commit', '-q', '-am', 'drei')
  c3 = git(Q, 'rev-parse', 'HEAD')
  git(Q, 'checkout', '-q', '--detach', c2)
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** Eine Seite: Einstellung, Herkunft, Uhr, Bau-Attrappe, Aufzeichnung dessen, was geschah. */
function seite(name: string, o: { herkunft: string; einstellung?: import('../src/core/aktualisierung').AktualisierungEinstellung }) {
  const ordner = path.join(tmp, 'stand', name)
  fs.rmSync(ordner, { recursive: true, force: true })
  const s = {
    einstellung: { ...(o.einstellung ?? {}) },
    herkunft: { commit: o.herkunft, sauber: true } as { commit: string | null; sauber: boolean },
    jetzt: 1_000_000,
    oberflaeche: false, huelle: false,
    identitaet: 'probe' as string | undefined,
    bauCode: 0, bauSchritt: 'app' as 'npm' | 'bau' | 'app',
    signatur: 'fest' as 'fest' | 'adhoc' | 'unbekannt',
    netzteil: true as boolean | undefined,
    tags: [] as string[],
    gebaut: [] as { head: string; npm: boolean; commit: string }[],
    helfer: [] as string[],
    mitteilungen: [] as string[],
    fensterBeendet: 0,
  }
  const umfeld: import('../src/core/aktualisierung').Umfeld = {
    system: 'darwin', jetzt: () => s.jetzt, herkunft: () => s.herkunft, fassung: `0.0.7+${name}`, version: '0.0.7',
    repository: 'https://github.com/beispiel/coop-deck.git',
    git: ak.echtesUmfeld().git,
    identitaet: () => s.identitaet,
    bauen: async (b) => {
      const head = git(b.ordner, 'rev-parse', 'HEAD')
      s.gebaut.push({ head, npm: b.npm, commit: b.commit })
      if (s.bauCode) return { schritt: s.bauSchritt, code: s.bauCode }
      const app = path.join(b.stufe, 'mac-arm64', 'Coop Deck.app', 'Contents', 'Resources', 'app')
      fs.mkdirSync(path.join(app, 'dist'), { recursive: true })
      fs.writeFileSync(path.join(app, 'dist', 'herkunft.json'), JSON.stringify({ format: 1, commit: head, sauber: true }))
      fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ version: '0.0.8' }))
      return { schritt: 'app', code: 0 }
    },
    signaturVon: async () => s.signatur,
    netzteil: async () => s.netzteil,
    tags: async () => s.tags,
    buendel: () => '/Programme/Coop Deck.app',
    helferStarten: (tagebuch) => { s.helfer.push(tagebuch); return 4242 },
  }
  const a = new ak.Aktualisierung({
    einstellung: () => s.einstellung,
    mitteilen: (titel, text) => { s.mitteilungen.push(`${titel}: ${text}`) },
    oberflaeche: () => s.oberflaeche,
    huelle: () => s.huelle,
    fensterBeenden: async () => { s.fensterBeendet++; s.huelle = false },
  }, ferneLeer, umfeld, { ordner })
  return { s, a, ordner }
}

const ferneLeer: import('../src/core/aktualisierung').Ferne = { verbunden: () => [], lage: () => [], ruf: async () => { throw new Error('keine Verbindung') } }

/** Kennung von A, wie die Liste der Rechner sie beim Verbinden gemerkt hat. */
const KA = 'a'.repeat(32)

/**
 * Die Verbindung von B zu A. `alt`: A kennt die Methoden der Aktualisierung nicht (R-75: `fehlt` in der Lage, Aufruf
 * scheitert sofort). `luege`: A kündigt einen anderen Commit an, als es liefert. `kennung`: was die Liste der Rechner
 * für den Namen `a` kennt (Vorgabe `KA`, `null`: nie verbunden); `nachStand`: so heißt sie nach dem ersten Nachsehen
 * (der Eintrag wechselt zwischen Nachsehen und Holen). Alles, was hinausgeht, steht in `hinaus`.
 */
function verbindung(quelle: InstanceType<Ak['Aktualisierung']>, o: { alt?: boolean; luege?: string; verbunden?: boolean; kennung?: string | null; nachStand?: string } = {}) {
  const hinaus: string[] = []
  let kennung = o.kennung === undefined ? KA : o.kennung
  const methoden = quelle.fernMethoden()
  const fehlt = o.alt ? { methoden: [...ak.AKTUALISIERUNG_FERN] as string[], ereignisse: [] } : undefined
  const ferne: import('../src/core/aktualisierung').Ferne = {
    verbunden: () => (o.verbunden === false ? [] : ['a']),
    lage: () => [{ name: 'a', ...(kennung ? { kennung } : {}), fassung: { hier: '0.0.7+b', dort: '0.0.7+a' }, ...(fehlt ? { fehlt } : {}) }],
    ruf: async (_n, m, args) => {
      if (fehlt?.methoden.includes(m)) throw Object.assign(new Error(`zu alt: ${m}`), { zuAlt: true })
      hinaus.push(m)
      let a = JSON.parse(JSON.stringify(args)) as unknown[]
      // Lügt A, kündigt es einen anderen Commit an und liefert das Bündel seines wirklichen.
      if (m === 'aktualisierungBuendel' && o.luege) a = [(await methoden.aktualisierungStand() as { commit: string }).commit, []]
      let w = await methoden[m](...a)
      if (m === 'aktualisierungStand' && o.luege) w = { ...(w as object), commit: o.luege }
      if (m === 'aktualisierungStand' && o.nachStand) kennung = o.nachStand
      return JSON.parse(JSON.stringify(w))
    },
  }
  return { ferne, hinaus }
}

/** A mit Ordner des Quelltexts, B mit A als Quelle (gebunden an `gebunden`, Vorgabe `KA`); B läuft auf `hierB`, A auf `dortA`. */
function paar(dortA: string, hierB: string, o: Parameters<typeof verbindung>[1] & { gebunden?: string | null } = {}) {
  const A = seite('a', { herkunft: dortA, einstellung: { ordner: Q } })
  const gebunden = o.gebunden === undefined ? KA : o.gebunden
  const B = seite('b', { herkunft: hierB, einstellung: { quelle: 'rechner', rechner: 'a', ordner: Z, ...(gebunden ? { kennung: gebunden } : {}) } })
  const v = verbindung(A.a, o)
  ;(B.a as unknown as { ferne: unknown }).ferne = v.ferne
  return { A, B, v }
}

beforeEach(() => {
  // Jeder Fall beginnt mit einem sauberen Zielordner auf dem ersten Stand, ohne geholten Verweis.
  if (!c1) return
  git(Z, 'checkout', '-q', '-f', 'main')
  git(Z, 'reset', '-q', '--hard', c1)
  try { git(Z, 'update-ref', '-d', 'refs/coop-deck/quelle') } catch { /* keiner */ }
})

test('Herkunft: nur volle Commits zählen; unsauber und unbekannt sind zu unterscheiden', () => {
  assert.deepEqual(hk.herkunftAus({ commit: 'a'.repeat(40), sauber: true }), { commit: 'a'.repeat(40), sauber: true })
  assert.deepEqual(hk.herkunftAus({ commit: 'abc', sauber: true }), { commit: null, sauber: false })
  assert.deepEqual(hk.herkunftAusText(`${'b'.repeat(40)}+unsauber`), { commit: 'b'.repeat(40), sauber: false })
  assert.equal(hk.herkunftAus(null).commit, null)
})

test('Stand gleich: B sieht nach und sagt „gleicher Stand“, holt nichts', async () => {
  const { B, v } = paar(c1, c1)
  const s = await B.a.sehen()
  assert.equal(s.art, 'gleich', s.text)
  assert.match(s.text, /Gleicher Stand wie a/)
  assert.match(await B.a.holen(), /Gleicher Stand/)
  assert.deepEqual(v.hinaus, ['aktualisierungStand', 'aktualisierungStand'])
  assert.equal(B.s.gebaut.length, 0)
})

test('Neuer Stand: B holt den Commit, der auf A läuft, baut genau ihn, prüft die App und stellt den Ordner zurück', async () => {
  const { B, v } = paar(c2, c1)
  const s = await B.a.sehen()
  assert.equal(s.art, 'neu', s.text)
  assert.equal(s.commit, c2)
  const r = await B.a.holen()
  assert.match(r, /Neue Fassung bereit/, r)
  assert.deepEqual(B.s.gebaut, [{ head: c2, npm: false, commit: c2 }], 'gebaut wurde der Commit von A, ohne npm ci (Sperrdatei gleich)')
  assert.equal(git(Z, 'rev-parse', 'refs/coop-deck/quelle'), c2)
  assert.equal(git(Z, 'rev-parse', 'HEAD'), c1, 'der Ordner steht danach wieder wie vorher')
  assert.equal(git(Z, 'symbolic-ref', '--short', 'HEAD'), 'main')
  const l = B.a.lage()
  assert.equal(l.bereit?.commit, c2)
  assert.equal(l.bereit?.version, '0.0.8')
  assert.equal(l.fehler, undefined)
  assert.ok(v.hinaus.includes('aktualisierungBuendel') && v.hinaus.includes('aktualisierungLesen'))
  // Das Bündel liegt bei A nicht mehr herum, sobald gelesen; beim Ziel auch nicht.
  assert.ok(!fs.existsSync(path.join(B.ordner, 'quelle.bundle')))
})

test('Geänderte package-lock.json: npm ci wird verlangt (braucht Netz)', async () => {
  // A läuft auf c3; herausgegeben wird der Commit der App, gleich was im Ordner dort ausgecheckt ist.
  const { B } = paar(c3, c1)
  const r = await B.a.holen()
  assert.match(r, /bereit/, r)
  assert.deepEqual(B.s.gebaut.map((g) => [g.head, g.npm]), [[c3, true]])
})

test('Bau scheitert: die bisherige App läuft weiter, das Deck sagt woran, der Ordner steht wie vorher', async () => {
  const { B } = paar(c2, c1)
  B.s.bauCode = 1
  B.s.bauSchritt = 'bau'
  const r = await B.a.holen()
  assert.match(r, /Nicht gebaut, die bisherige App läuft weiter/)
  assert.match(r, /Der Bau scheiterte \(Code 1\)/)
  const l = B.a.lage()
  assert.equal(l.bereit, undefined)
  assert.equal(l.fehler?.schritt, 'bau')
  assert.equal(git(Z, 'rev-parse', 'HEAD'), c1)
  assert.equal(B.s.helfer.length, 0, 'nichts getauscht')
})

test('Signatur: ohne Identität kein Bau; fehlt sie im Schlüsselbund (Code 2) oder ist die App nicht fest signiert, nicht bereit', async () => {
  const { B } = paar(c2, c1)
  B.s.identitaet = undefined
  assert.match(await B.a.holen(), /keine feste Signatur eingestellt/)
  assert.equal(B.s.gebaut.length, 0, 'ohne Identität wird gar nicht erst gebaut')
  B.s.identitaet = 'probe'
  B.s.bauCode = 2
  assert.match(await B.a.holen(), /Signatur-Identität fehlt oder ihr Schlüsselbund ist gesperrt/)
  B.s.bauCode = 0
  B.s.signatur = 'adhoc'
  assert.match(await B.a.holen(), /nicht fest signiert \(adhoc\)/)
  assert.equal(B.a.lage().bereit, undefined)
  assert.equal(B.a.lage().fehler?.schritt, 'signatur')
})

test('Commit stimmt nicht mit dem Bündel überein: nichts gebaut', async () => {
  // A kündigt c3 an, liefert aber das Bündel seines wirklichen Commits c2.
  const { B } = paar(c2, c1, { luege: c3 })
  const r = await B.a.holen()
  assert.match(r, /enthält nicht den angekündigten Commit/, r)
  assert.equal(B.s.gebaut.length, 0)
  assert.equal(B.a.lage().fehler?.schritt, 'commit')
})

test('Unsauberer Zielordner: Abbruch, bevor etwas geholt oder ausgecheckt wird; die Änderung bleibt', async () => {
  const { B, v } = paar(c2, c1)
  fs.writeFileSync(path.join(Z, 'inhalt.txt'), 'meine Arbeit\n')
  const r = await B.a.holen()
  assert.match(r, /ungesicherte Änderungen \(inhalt\.txt\)/)
  assert.equal(fs.readFileSync(path.join(Z, 'inhalt.txt'), 'utf8'), 'meine Arbeit\n')
  assert.ok(!v.hinaus.includes('aktualisierungBuendel'))
  assert.equal(B.s.gebaut.length, 0)
  assert.equal(B.a.lage().fehler?.schritt, 'unsauber')
})

test('Quelle ohne diese Funktion: Verbindung bleibt, nichts geht hinaus, das Deck sagt „kann das noch nicht“', async () => {
  const { B, v } = paar(c2, c1, { alt: true })
  const s = await B.a.sehen()
  assert.equal(s.art, 'kannNicht')
  assert.match(s.text, /a kann das noch nicht \(Fassung 0\.0\.7\+a\)/)
  assert.match(await B.a.holen(), /kann das noch nicht/)
  assert.deepEqual(v.hinaus, [])
})

test('Quelle gibt nichts heraus: ohne Ordner dort, aus unsauberem Baum gebaut, Commit unbekannt', async () => {
  const { A, B } = paar(c2, c1)
  A.s.einstellung.ordner = undefined
  assert.match((await B.a.sehen()).text, /gibt seinen Quelltext nicht heraus/)
  A.s.einstellung.ordner = Q
  A.s.herkunft = { commit: c2, sauber: false }
  assert.match((await B.a.sehen()).text, /ungesicherten Änderungen gebaut/)
  A.s.herkunft = { commit: null, sauber: false }
  assert.equal((await B.a.sehen()).art, 'nichtUebertragbar')
  // Direkt gerufen gibt A auch kein Bündel, und nie ein anderes als das der laufenden App.
  A.s.herkunft = { commit: c2, sauber: true }
  await assert.rejects(A.a.buendelGeben(c3, []), /Nur der Commit der laufenden App|nur der Commit der laufenden App/i)
  assert.equal(B.s.gebaut.length, 0)
})

test('Bindung: gebunden und gleich; die Lage zeigt die Kennung gekürzt', async () => {
  const { B, v } = paar(c2, c1)
  const l = B.a.lage()
  assert.deepEqual(l.bindung, { gebunden: 'aaaaaaaa…', dort: 'aaaaaaaa…', passt: true })
  assert.match(B.a.standText(), /Rechner a \(gebunden an Kennung aaaaaaaa…\)/)
  assert.equal((await B.a.sehen()).art, 'neu')
  assert.match(await B.a.holen(), /bereit/)
  assert.ok(v.hinaus.includes('aktualisierungBuendel'))
})

test('Bindung: Kennung weicht ab (anderer Rechner hinter dem Namen): nichts geht hinaus, nichts gebaut, klarer Text', async () => {
  const { B, v } = paar(c2, c1, { kennung: 'b'.repeat(32) })
  const s = await B.a.sehen()
  assert.equal(s.art, 'bestaetigen', s.text)
  assert.match(s.text, /Hinter dem Namen a steht nicht mehr der Rechner, der als Quelle bestätigt wurde \(bestätigt: Kennung aaaaaaaa…, jetzt: bbbbbbbb…\)/)
  assert.match(s.text, /neu bestätigen/)
  assert.match(await B.a.holen(), /nicht mehr der Rechner/)
  assert.deepEqual(v.hinaus, [], 'kein Aufruf an den Rechner hinter dem Namen')
  assert.equal(B.s.gebaut.length, 0)
  assert.deepEqual(B.a.lage().bindung, { gebunden: 'aaaaaaaa…', dort: 'bbbbbbbb…', passt: false })
  assert.match(B.a.standText(), /im Fenster neu zu bestätigen/)
  // Eintrag gelöscht und neu angelegt, aber noch nicht verbunden: die Liste kennt keine Kennung. Auch das passt nicht.
  const w = paar(c2, c1, { kennung: null })
  const s2 = await w.B.a.sehen()
  assert.equal(s2.art, 'bestaetigen')
  assert.match(s2.text, /jetzt: keine/)
  assert.deepEqual(w.v.hinaus, [])
})

test('Bindung: wechselt der Eintrag zwischen Nachsehen und Holen, wird nichts geholt', async () => {
  const { B, v } = paar(c2, c1, { nachStand: 'b'.repeat(32) })
  const r = await B.a.holen()
  assert.match(r, /Nicht gebaut.*nicht mehr der Rechner/s, r)
  assert.deepEqual(v.hinaus, ['aktualisierungStand'], 'nach dem Wechsel kein Bündel, kein Block')
  assert.equal(B.a.lage().fehler?.schritt, 'kennung')
  assert.equal(B.s.gebaut.length, 0)
})

test('Bindung: Bestand ohne Kennung gilt als „neu bestätigen“; nie verbunden als nicht eingerichtet', async () => {
  const { B, v } = paar(c2, c1, { gebunden: null })
  const s = await B.a.sehen()
  assert.equal(s.art, 'bestaetigen', s.text)
  assert.match(s.text, /noch an keine Kennung gebunden.*„Quelle bestätigen“ \(Kennung von a: aaaaaaaa…\)/)
  assert.match(await B.a.holen(), /an keine Kennung gebunden/)
  assert.deepEqual(v.hinaus, [])
  assert.deepEqual(B.a.lage().bindung, { dort: 'aaaaaaaa…', passt: false })
  assert.match(B.a.standText(), /Rechner a \(an keine Kennung gebunden\) · im Fenster neu zu bestätigen/)
  const n = paar(c2, c1, { gebunden: null, kennung: null })
  const s2 = await n.B.a.sehen()
  assert.equal(s2.art, 'keineQuelle')
  assert.match(s2.text, /Die Quelle a ist nicht eingerichtet: Dieser Rechner war noch nie verbunden/)
  assert.deepEqual(n.v.hinaus, [])
})

test('Bindung: die Automatik holt und baut bei abweichender Kennung nichts und sagt es einmal', async () => {
  const { B, v } = paar(c2, c1, { kennung: 'b'.repeat(32) })
  B.s.einstellung.automatik = true
  await B.a.takt()
  B.s.jetzt += ak.SEHEN_MS
  await B.a.takt()
  assert.deepEqual(v.hinaus, [])
  assert.equal(B.s.gebaut.length, 0)
  assert.equal(B.s.helfer.length, 0)
  assert.equal(B.s.mitteilungen.length, 1, 'einmal gesagt, nicht bei jedem Nachsehen')
  assert.match(B.s.mitteilungen[0], /nicht mehr der Rechner/)
  // Ohne gebundene Kennung (Bestand) ebenso.
  const w = paar(c2, c1, { gebunden: null })
  w.B.s.einstellung.automatik = true
  await w.B.a.takt()
  assert.deepEqual(w.v.hinaus, [])
  assert.equal(w.B.s.gebaut.length, 0)
  assert.match(w.B.s.mitteilungen[0], /noch an keine Kennung gebunden/)
})

test('Nicht verbunden: sagt es, ohne Aufruf', async () => {
  const { B, v } = paar(c2, c1, { verbunden: false })
  const s = await B.a.sehen()
  assert.equal(s.art, 'nichtVerbunden')
  assert.deepEqual(v.hinaus, [])
})

test('Automatik: baut im Hintergrund, tauscht erst nach zehn Minuten Ruhe; vorher „Neue Fassung bereit“', async () => {
  const { B } = paar(c2, c1)
  B.s.einstellung.automatik = true
  B.s.oberflaeche = true; B.s.huelle = true
  B.a.oberflaecheGeaendert(true)
  const bereit: unknown[] = []
  B.a.on('bereit', (b) => bereit.push(b))
  await B.a.takt()
  assert.equal(B.a.lage().bereit?.commit, c2, 'gebaut, obwohl das Fenster bedient wird')
  await B.a.takt()
  assert.equal(B.s.helfer.length, 0, 'nicht getauscht, solange bedient')
  assert.equal(bereit.length, 1, 'einmal gemeldet')
  B.s.jetzt += 9 * 60000
  B.a.bedient()
  B.s.jetzt += 9 * 60000
  await B.a.takt()
  assert.equal(B.s.helfer.length, 0, 'neun Minuten nach der letzten Bedienung: noch nicht')
  B.s.jetzt += 60000
  await B.a.takt()
  assert.equal(B.s.helfer.length, 1, 'zehn Minuten Ruhe: getauscht')
  assert.equal(B.s.fensterBeendet, 1, 'das Fenster wurde vorher geschlossen')
  const plan = ta.tagebuchLesen(B.s.helfer[0])!
  assert.equal(plan.commit, c2)
  assert.equal(plan.buendel, '/Programme/Coop Deck.app')
  assert.equal(plan.fenster, true, 'der Helfer öffnet die App danach wieder')
  assert.equal(plan.phase, 'geplant')
})

test('Automatik: bei geschlossenem Fenster gleich nach dem Bau tauschen; am Akku nicht bauen; ohne Automatik nur Hinweis', async () => {
  let { B } = paar(c2, c1)
  B.s.einstellung.automatik = true
  B.s.netzteil = false
  await B.a.takt()
  assert.equal(B.s.gebaut.length, 0, 'am Akku nicht gebaut')
  assert.equal(B.a.lage().netzteil, false)
  B.s.netzteil = true
  B.s.jetzt += ak.SEHEN_MS
  await B.a.takt()
  assert.equal(B.a.lage().bereit?.commit, c2)
  await B.a.takt()
  assert.equal(B.s.helfer.length, 1, 'Fenster zu: getauscht')
  assert.equal(B.s.fensterBeendet, 0)

  ;({ B } = paar(c2, c1))
  await B.a.takt()
  assert.equal(B.s.gebaut.length, 0, 'ohne Automatik kein Bau')
  assert.equal(B.s.mitteilungen.length, 1)
  assert.match(B.s.mitteilungen[0], /Neuer Stand auf a/)
  await B.a.holen()
  await B.a.takt()
  assert.equal(B.s.helfer.length, 0, 'ohne Automatik kein Tausch')
  assert.match(B.s.mitteilungen.at(-1)!, /Neue Fassung bereit/)
})

test('Tauschen aus einer Session nur in Ruhe; aus dem Fenster immer', async () => {
  const { B } = paar(c2, c1)
  await B.a.holen()
  B.s.oberflaeche = true
  B.a.bedient()
  assert.match((await B.a.befehl(['tauschen'])).aus, /wird gerade bedient/)
  assert.equal(B.s.helfer.length, 0)
  assert.match(await B.a.tauschen({ von: 'fenster' }), /Tausch auf .* beginnt/)
  assert.equal(B.s.helfer.length, 1)
  assert.match(await B.a.tauschen({ von: 'fenster' }), /Ein Tausch läuft schon|tauscht die App/)
})

/** Dateien eines nachgestellten Bündels: ein Ordner mit einer Marke. */
function app(p: string, marke: string): void { fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'marke'), marke) }
const marke = (p: string) => (fs.existsSync(path.join(p, 'marke')) ? fs.readFileSync(path.join(p, 'marke'), 'utf8') : null)

function tauschFall(name: string, o: { startet: boolean | 'falsch' }) {
  const d = path.join(tmp, 'tausch', name)
  fs.rmSync(d, { recursive: true, force: true })
  const B = path.join(d, 'Programme', 'Coop Deck.app')
  const N = path.join(d, 'stufe', 'mac-arm64', 'Coop Deck.app')
  app(B, 'alt'); app(ta.vorigeVon(B), 'uralt'); app(N, 'neu')
  const tagebuch = path.join(d, 'tausch.json')
  const plan: import('../src/core/tausch').TauschPlan = { format: 1, buendel: B, neu: N, commit: c2, kernPid: 1, programm: 'Contents/MacOS/Coop Deck', skript: 'Contents/Resources/app/dist/kern/coop-deck-kern.js', fenster: true, phase: 'geplant' }
  const ereignisse: string[] = []
  const ops: import('../src/core/tausch').TauschOps = {
    ...ta.dateiOps(tagebuch, () => undefined),
    kernBeenden: async (pid) => { ereignisse.push(`beenden ${pid}`) },
    laufendenBeenden: async () => { ereignisse.push('laufenden beenden') },
    kernStarten: async () => { ereignisse.push(`starten ${marke(B)}`) },
    kernCommit: async () => (marke(B) === 'neu' ? (o.startet === true ? c2 : o.startet === 'falsch' ? c3 : null) : c1),
    fensterOeffnen: async () => { ereignisse.push('fenster') },
  }
  return { B, N, plan, ops, ereignisse, tagebuch }
}

test('Tausch: die neue App läuft, genau eine Rückfallfassung bleibt, die ältere ist weg', async () => {
  const f = tauschFall('gut', { startet: true })
  const r = await ta.tauschFahren(f.plan, f.ops)
  assert.equal(r.phase, 'fertig')
  assert.equal(marke(f.B), 'neu')
  assert.equal(marke(ta.vorigeVon(f.B)), 'alt')
  assert.ok(!fs.existsSync(ta.altVon(f.B)), 'die ältere Rückfallfassung ist gelöscht')
  assert.ok(!fs.existsSync(f.N))
  assert.deepEqual(f.ereignisse, ['beenden 1', 'starten neu', 'fenster'])
  assert.deepEqual(fs.readdirSync(path.dirname(f.B)).sort(), ['Coop Deck.app', 'Coop Deck.app.vorige'])
})

test('Rückfall: startet die neue App nicht (oder meldet einen anderen Commit), kommt die vorige zurück', async () => {
  for (const startet of [false, 'falsch'] as const) {
    const f = tauschFall(`rueck-${startet}`, { startet })
    const r = await ta.tauschFahren(f.plan, f.ops, { startMs: 10 })
    assert.equal(r.phase, 'zurueck')
    assert.equal(r.ergebnis?.text, startet === false ? 'startet-nicht' : 'falscher-commit')
    assert.equal(marke(f.B), 'alt', 'die vorige App läuft wieder')
    assert.equal(marke(ta.vorigeVon(f.B)), 'uralt', 'die Rückfallfassung ist wieder die von vorher')
    assert.deepEqual(fs.readdirSync(path.dirname(f.B)).sort(), ['Coop Deck.app', 'Coop Deck.app.vorige'])
    assert.deepEqual(f.ereignisse, ['beenden 1', 'starten neu', 'laufenden beenden', 'starten alt', 'fenster'])
  }
})

test('Abbruch mitten im Tausch: das Tagebuch stellt den Stand davor her (B fehlte kurz)', () => {
  const f = tauschFall('abbruch', { startet: true })
  // Nachgestellt: Schritt 1 und 2 geschehen, dann endet der Helfer.
  fs.renameSync(ta.vorigeVon(f.B), ta.altVon(f.B))
  fs.renameSync(f.B, ta.vorigeVon(f.B))
  const plan = { ...f.plan, phase: 'alt-weg' as const, helfer: 999999 }
  f.ops.merken(plan)
  const r = ta.tauschNachlesen(ta.tagebuchLesen(f.tagebuch), f.ops, { helferLebt: () => false, eigenerCommit: c1 })
  assert.equal(r?.phase, 'zurueck')
  assert.equal(marke(f.B), 'alt')
  assert.equal(marke(ta.vorigeVon(f.B)), 'uralt')
  assert.equal(marke(f.N), 'neu', 'die neue App liegt weiter in der Stufe')
  // Lebt der Helfer noch, rührt das Nachlesen nichts an.
  const g = tauschFall('abbruch-lebt', { startet: true })
  g.ops.merken({ ...g.plan, phase: 'beiseite', helfer: 4242 })
  assert.equal(ta.tauschNachlesen(ta.tagebuchLesen(g.tagebuch), g.ops, { helferLebt: () => true, eigenerCommit: c1 })?.ergebnis, undefined)
  // Läuft schon die neue App (Helfer endete nach dem Start), gilt der Tausch als fertig.
  const h = tauschFall('abbruch-neu', { startet: true })
  fs.renameSync(ta.vorigeVon(h.B), ta.altVon(h.B)); fs.renameSync(h.B, ta.vorigeVon(h.B)); fs.renameSync(h.N, h.B)
  h.ops.merken({ ...h.plan, phase: 'getauscht' })
  assert.equal(ta.tauschNachlesen(ta.tagebuchLesen(h.tagebuch), h.ops, { helferLebt: () => false, eigenerCommit: c2 })?.phase, 'fertig')
  assert.ok(!fs.existsSync(ta.altVon(h.B)))
  assert.equal(marke(ta.vorigeVon(h.B)), 'alt')
})

test('Nach dem Tausch: der neue Kern liest das Tagebuch, sagt „getauscht“ und vergisst die bereite Fassung', async () => {
  const { B } = paar(c2, c1)
  await B.a.holen()
  assert.match(B.a.standText(), new RegExp(`Zuletzt nachgesehen .*hier läuft ${c1.slice(0, 12)}`))
  await B.a.tauschen({ von: 'fenster' })
  const plan = ta.tagebuchLesen(B.s.helfer[0])!
  fs.writeFileSync(B.s.helfer[0], JSON.stringify({ ...plan, phase: 'fertig', ergebnis: { ok: true, text: c2, zeit: new Date().toISOString() } }))
  B.s.herkunft = { commit: c2, sauber: true }
  B.a.nachlesen()
  const l = B.a.lage()
  assert.equal(l.bereit, undefined)
  assert.match(l.tausch!.text, /Getauscht: Es läuft die App aus/)
  assert.ok(!fs.existsSync(B.s.helfer[0]))
  // Der Vergleich von vorher (gegen den alten eigenen Stand) gilt nicht mehr: keine Sicht, bis wieder nachgesehen wird.
  assert.equal(l.sicht, undefined)
  assert.doesNotMatch(B.a.standText(), /Zuletzt nachgesehen/)
  assert.match(B.a.standText(), /Noch nicht nachgesehen/)
  const s = await B.a.sehen()
  assert.equal(s.art, 'gleich', s.text)
  assert.equal(B.a.lage().sicht?.art, 'gleich')
  // Auch eine Sicht, die ein Kern vor dieser Änderung schrieb (ohne den Stand hier), gilt nach dem Tausch nicht.
  const alt = seite('alt', { herkunft: c2 })
  fs.mkdirSync(alt.ordner, { recursive: true })
  fs.writeFileSync(path.join(alt.ordner, 'stand.json'), JSON.stringify({ sicht: { art: 'neu', text: `Neuer Stand auf a: ${c2.slice(0, 12)}; hier läuft ${c1.slice(0, 12)}.`, commit: c2, zeit: new Date().toISOString() } }))
  const neu = new ak.Aktualisierung({ einstellung: () => ({}), mitteilen: () => undefined, oberflaeche: () => false, huelle: () => false, fensterBeenden: async () => undefined }, ferneLeer, (alt.a as unknown as { u: import('../src/core/aktualisierung').Umfeld }).u, { ordner: alt.ordner })
  assert.equal(neu.lage().sicht, undefined)
})

test('GitHub: nur nachsehen, ob eine neuere Fassung veröffentlicht ist; gebaut wird nichts', async () => {
  const G = seite('g', { herkunft: c1, einstellung: { quelle: 'github', ordner: Z } })
  G.s.tags = [`${'a'.repeat(40)}\trefs/tags/v0.0.6`, `${'b'.repeat(40)}\trefs/tags/v0.0.8`, `${'c'.repeat(40)}\trefs/tags/probe`]
  const s = await G.a.sehen()
  assert.equal(s.art, 'neu')
  assert.equal(s.version, '0.0.8')
  assert.match(s.text, /Auf GitHub ist 0\.0\.8 veröffentlicht, hier läuft 0\.0\.7/)
  assert.match(await G.a.holen(), /sieht das Deck nur nach/)
  assert.equal(G.s.gebaut.length, 0)
  G.s.tags = [`${'a'.repeat(40)}\trefs/tags/v0.0.7`]
  assert.equal((await G.a.sehen()).art, 'gleich')
  assert.equal(ak.githubAdresse({ url: 'git+https://github.com/x/y.git' }), 'https://github.com/x/y.git')
  assert.equal(ak.githubAdresse('git+ssh://elsewhere/x'), undefined)
})

test('Quellrechner selbst: vergleicht mit main und baut nur, was sauber ausgecheckt ist', async () => {
  const A = seite('a2', { herkunft: c1, einstellung: { ordner: Q } })
  git(Q, 'checkout', '-q', 'main')
  const s = await A.a.sehen()
  assert.equal(s.art, 'neu')
  assert.equal(s.commit, c3)
  git(Q, 'checkout', '-q', '--detach', c2)
  assert.match(await A.a.holen(), /nicht main/)
  assert.equal(A.s.gebaut.length, 0)
  git(Q, 'checkout', '-q', 'main')
  // Was in die App geht, muss gesichert sein; anderes im Repository (etwa Daten, die Sessions schreiben) hindert nicht.
  fs.writeFileSync(path.join(Q, 'package-lock.json'), '{"v":9}\n')
  assert.doesNotMatch(await A.a.holen(), /bereit/)
  assert.equal(A.s.gebaut.length, 0)
  git(Q, 'checkout', '-q', '--', 'package-lock.json')
  fs.writeFileSync(path.join(Q, 'inhalt.txt'), 'ungesichert\n')
  assert.match(await A.a.holen(), /bereit/)
  git(Q, 'checkout', '-q', '--', 'inhalt.txt')
  assert.deepEqual(A.s.gebaut.map((g) => g.head), [c3])
  git(Q, 'checkout', '-q', '--detach', c2)
})

test('Fernprotokoll: die Aktualisierung ist eine Ergänzung (R-99) in eigener Fassung, Nummer bleibt 1', () => {
  assert.equal(pr.PROTOKOLL_NUMMER, 1)
  const e = pr.ABDRUCK[1].ergaenzungen.find((x) => x.was === 'R-99')!
  assert.deepEqual([...e.methoden!].sort(), [...ak.AKTUALISIERUNG_FERN].sort())
  assert.deepEqual([...e.nurAlsErsatz!].sort(), [...ak.AKTUALISIERUNG_FERN].sort())
  // Ohne eigene Fassung gibt es die Methoden für einen anderen Rechner nicht, auch wenn die Oberfläche gleichnamige hätte.
  const tab = fg.fernTabelle({ aktualisierungStand: () => 'oberflaeche' }, {})
  assert.equal(tab.aktualisierungStand, undefined)
})
