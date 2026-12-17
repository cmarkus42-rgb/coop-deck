// Heimat wechseln (R-72): Regeln, Dateiarbeit und der ganze Ablauf mit zwei Wechselwerken in einem Prozess, darunter
// jeder Abbruch, den der Ablauf in wechsel.ts beschreibt. Zwei echte Kerne stehen in wechsel-zwei.test.ts.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import * as wr from '../src/core/wechsel-regeln'
import * as hr from '../src/core/heimat-regeln'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-wechsel-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')

type W = typeof import('../src/core/wechsel')
type D = typeof import('../src/core/wechsel-dateien')
let w: W, wd: D

before(async () => {
  w = await import('../src/core/wechsel')
  wd = await import('../src/core/wechsel-dateien')
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
afterEach(() => { if (wd) delete wd.pruefstand.schreibfehler })

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const K = 'probe-wechsel'

/** Alle Einträge unter einem Ordner mit Größe und Inhalt: daran zeigt sich, ob sich etwas geändert hat. */
function abbild(ordner: string): string {
  const aus: string[] = []
  const gehe = (d: string) => {
    if (!fs.existsSync(d)) return
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n)
      const st = fs.lstatSync(p)
      if (st.isSymbolicLink()) aus.push(`${path.relative(ordner, p)} -> ${fs.readlinkSync(p)}`)
      else if (st.isDirectory()) { aus.push(`${path.relative(ordner, p)}/`); gehe(p) }
      else aus.push(`${path.relative(ordner, p)} ${st.size} ${crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 12)} ${Math.floor(st.mtimeMs)}`)
    }
  }
  gehe(ordner)
  return aus.join('\n')
}

/** Ein Rechner im Test: ein Wechselwerk mit nachgestelltem Umfeld (Register, Heimat-Einträge, Sessions). */
class Rechner {
  projekte = new Map<string, { id: string; pfad: string; name: string; kennung?: string; hatCoop: boolean }>()
  heimat: hr.Eintraege = {}
  laufend = new Set<string>()
  hinweise: { pfad: string; text: string }[] = []
  ordner?: string
  werk!: InstanceType<W['Wechselwerk']>
  readonly zustand: string
  constructor(readonly kennung: string, readonly name: string, readonly wurzel: string) {
    this.zustand = path.join(tmp, 'home', name)
    fs.mkdirSync(this.zustand, { recursive: true })
    fs.mkdirSync(wurzel, { recursive: true })
    this.neu()
  }
  /** Neuer Kern mit demselben Zustand (nach einem Ende mittendrin). */
  neu() {
    this.werk = new w.Wechselwerk({
      ich: () => ({ kennung: this.kennung, name: this.name }),
      projektMitKennung: (k) => [...this.projekte.values()].find((p) => p.kennung === k),
      laufend: (k) => this.laufend.has(k),
      heimatEintrag: (k) => this.heimat[k],
      heimatSetzen: (k, e) => { if (e) this.heimat[k] = e; else delete this.heimat[k] },
      aufnehmen: (pfad) => this.register(pfad),
      hinweis: (pfad, text) => this.hinweise.push({ pfad, text }),
      ordnerVorgabe: () => this.ordner,
      geaendert: () => undefined,
    }, path.join(this.zustand, 'wechsel.json'), path.join(this.zustand, 'wechsel'))
    return this.werk
  }
  register(pfad: string) {
    const id = JSON.parse(fs.readFileSync(path.join(pfad, '.coop', 'project.json'), 'utf-8')).id as string
    for (const [k, p] of this.projekte) if (p.kennung === id) this.projekte.delete(k)
    this.projekte.set(pfad, { id: crypto.createHash('sha1').update(pfad).digest('hex').slice(0, 8), pfad, name: path.basename(pfad), kennung: id, hatCoop: true })
  }
  lage(k = K) { return hr.lageAus(this.heimat[k], this.kennung) }
}

/** Ein Abgleich: `von` meldet `an`, `an` antwortet, `von` verarbeitet. Wie `fern/wechsel.ts`, ohne Netz. */
async function abgleich(von: Rechner, an: Rechner) {
  const antworten = await an.werk.abgleichAnnehmen({ kennung: von.kennung, name: von.name }, von.werk.meldungenFuer(an.kennung))
  await von.werk.abgleichVerarbeiten(an.kennung, antworten, an.name)
}

/** Ein Projekt mit Unterordnern, einer ausführbaren Datei, einem Verweis nach innen, einem nach außen und node_modules. */
function projektAnlegen(pfad: string, k = K) {
  fs.mkdirSync(path.join(pfad, '.coop'), { recursive: true })
  fs.writeFileSync(path.join(pfad, '.coop', 'project.json'), JSON.stringify({ id: k, name: path.basename(pfad) }))
  fs.mkdirSync(path.join(pfad, 'src', 'tief'), { recursive: true })
  fs.writeFileSync(path.join(pfad, 'README.md'), '# Probe\n')
  fs.writeFileSync(path.join(pfad, 'src', 'a.ts'), 'export const a = 1\n')
  fs.writeFileSync(path.join(pfad, 'src', 'tief', 'gross.bin'), crypto.randomBytes(5 * 1024 * 1024 + 17))
  fs.writeFileSync(path.join(pfad, 'leer.txt'), '')
  fs.writeFileSync(path.join(pfad, 'lauf.sh'), '#!/bin/sh\necho ok\n', { mode: 0o755 })
  fs.writeFileSync(path.join(pfad, '.env'), 'GEHEIM=1\n', { mode: 0o600 })
  fs.mkdirSync(path.join(pfad, 'privat'), { mode: 0o700 })
  fs.writeFileSync(path.join(pfad, 'privat', 'notiz.txt'), 'x\n', { mode: 0o666 })
  fs.chmodSync(path.join(pfad, 'privat', 'notiz.txt'), 0o666)
  fs.symlinkSync('src/a.ts', path.join(pfad, 'verweis'))
  fs.symlinkSync('/etc/hosts', path.join(pfad, 'draussen'))
  fs.mkdirSync(path.join(pfad, 'node_modules', 'x'), { recursive: true })
  fs.writeFileSync(path.join(pfad, 'node_modules', 'x', 'index.js'), 'x')
}

let lauf = 0
/** Zwei Rechner, das Projekt auf A (Heimat A), B hat einen Ordner für hergeholte Projekte. */
function aufbau() {
  const d = path.join(tmp, `lauf-${++lauf}`)
  const a = new Rechner(A, `rechner-a-${lauf}`, path.join(d, 'a'))
  const b = new Rechner(B, `rechner-b-${lauf}`, path.join(d, 'b'))
  const pfad = path.join(a.wurzel, 'Probe')
  projektAnlegen(pfad)
  a.register(pfad)
  b.ordner = b.wurzel
  return { a, b, pfad, ziel: path.join(b.wurzel, 'Probe') }
}

/** Der Fall „Verbindung reißt“: ab dem n-ten Aufruf scheitert jeder weitere. */
function reissend<T extends object>(seite: T, ab: number, nurBei?: string): T & { tot: boolean } {
  let n = 0
  const s = { tot: false } as T & { tot: boolean }
  for (const [k, f] of Object.entries(seite)) {
    (s as Record<string, unknown>)[k] = async (...args: unknown[]) => {
      if (!nurBei || k === nurBei) n++
      if (s.tot || n >= ab) { s.tot = true; throw new Error('Verbindung getrennt') }
      return (f as (...x: unknown[]) => Promise<unknown>)(...args)
    }
  }
  return s
}

/** A löst aus, B stimmt zu: beide im Stand `zugestimmt`. */
async function zugestimmt(a: Rechner, b: Rechner, zielPfad?: string) {
  const x = a.werk.ausloesen({ projekt: K, name: 'Probe', quelle: A, ziel: B, gegenName: b.name })
  await abgleich(a, b)
  const f = [...b.werk.fragen.values()][0]
  assert.ok(f, 'B hat eine Frage im Eingang')
  b.werk.zustimmen(f.id, zielPfad)
  await abgleich(a, b)
  assert.equal(a.werk.eintrag(x.nr)?.dort, 'zugestimmt')
  return x.nr
}

/** Kein Nebenordner und keine Sicherung im Ordner. */
function keineReste(ordner: string) {
  assert.deepEqual(fs.readdirSync(ordner).filter((n) => n.includes('.coop-wechsel-')), [], 'kein Nebenordner übrig')
}

// --- Regeln ---------------------------------------------------------------------------

test('Verzeichnis von dort: Pfade hinaus, absolute Pfade, Steuerzeichen, doppelte Namen und Dateien unter Verweisen fallen durch', () => {
  const nr = 'c'.repeat(32)
  const h = 'd'.repeat(64)
  const m = (eintraege: unknown[]) => ({ nr, eintraege, dateien: eintraege.filter((e) => (e as { art: string }).art === 'datei').length, bytes: 0, ausgeschlossen: [], uebersprungen: [] })
  const datei = (p: string) => ({ art: 'datei', p, g: 0, h, m: 1 })
  assert.equal(wr.manifestPruefen(m([datei('a'), { art: 'ordner', p: 'b' }, datei('b/c')]), nr), null)
  for (const p of ['../x', '/etc/passwd', 'a/../../x', 'a/./b', 'a//b', 'a\\b', 'a\u0001b', '', 'x'.repeat(2000)]) assert.equal(wr.manifestPruefen(m([datei(p)]), nr), 'pfad', p)
  assert.equal(wr.manifestPruefen(m([datei('Liesmich'), datei('liesmich')]), nr), 'doppelt')
  assert.equal(wr.manifestPruefen(m([datei('Ä'), datei('Ä')]), nr), 'doppelt', 'Unicode-Formen gleich')
  assert.equal(wr.manifestPruefen(m([{ art: 'link', p: 'l', ziel: 'x' }, datei('l/a')]), nr), 'unterVerweis')
  assert.equal(wr.manifestPruefen(m([datei('f'), datei('f/a')]), nr), 'unterVerweis')
  assert.equal(wr.manifestPruefen(m([{ art: 'link', p: 'l', ziel: '../aussen' }]), nr), 'link')
  assert.equal(wr.manifestPruefen(m([{ art: 'link', p: 'l', ziel: '/etc' }]), nr), 'link')
  assert.equal(wr.manifestPruefen(m([{ art: 'link', p: 'a/l', ziel: '../../x' }]), nr), 'link')
  assert.equal(wr.manifestPruefen({ ...m([datei('a')]), dateien: 7 }, nr), 'summe')
  assert.equal(wr.manifestPruefen(m([datei('a')]), 'e'.repeat(32)), 'form')
  assert.equal(wr.manifestPruefen(m([{ art: 'geraet', p: 'x' }]), nr), 'form')
  assert.equal(wr.manifestPruefen(m([{ ...datei('a'), h: 'kein' }]), nr), 'datei')
  assert.equal(wr.anzeige('Pro\u001b[31mjekt‮\n'), 'Pro [31mjekt')
})

test('Ausschlussliste: Vorgabe, Namen in jeder Tiefe, Pfade von oben, nie unter .coop/', () => {
  const weg = wr.ausschlussPruefer(wr.ausschlussMuster(null))
  for (const p of ['node_modules', 'a/node_modules/x', '.venv', '.venv-3.12/lib', 'dist', 'release']) assert.ok(weg(p), p)
  for (const p of ['src/dist.ts', 'distanz', '.coop/dist', 'README.md']) assert.ok(!weg(p), p)
  const eigen = wr.ausschlussPruefer(wr.ausschlussMuster('# Bemerkung\n\n/daten/gross\n*.log\n'))
  assert.ok(eigen('daten/gross/x') && eigen('a/b.log') && !eigen('x/daten/gross') && !eigen('.coop/x.log'))
  assert.match(wr.ausschlussText('Kopf'), /^# Kopf\nnode_modules\n\.venv\*\ndist\nrelease\n$/)
})

test('Abgleich der Stände: vor der Abgabe bricht jeder Zweifel ab, danach wird nichts still zurückgedreht', () => {
  const m = (stand: wr.WStand, x: Partial<wr.WMeldung> = {}): wr.WMeldung => ({ nr: 'c'.repeat(32), projekt: K, name: 'P', quelle: A, ziel: B, ausloeser: A, stand, ...x })
  assert.deepEqual(wr.folge('zugestimmt', 'quelle', undefined, true), { tun: 'nichts' })
  assert.deepEqual(wr.folge('zugestimmt', 'quelle', undefined, false), { tun: 'abbrechen', grund: 'unbekannt' })
  assert.deepEqual(wr.folge('zugestimmt', 'quelle', m('abgebrochen'), true), { tun: 'abbrechen', grund: 'dort' })
  assert.deepEqual(wr.folge('uebergeben', 'quelle', m('kopiert'), true), { tun: 'nichts' })
  assert.deepEqual(wr.folge('uebergeben', 'quelle', m('fertig'), true), { tun: 'fertig' })
  assert.deepEqual(wr.folge('uebergeben', 'quelle', m('abgebrochen'), true), { tun: 'zurueckfallen' })
  assert.deepEqual(wr.folge('uebergeben', 'quelle', undefined, true), { tun: 'widerspruch' })
  assert.deepEqual(wr.folge('kopiert', 'ziel', m('uebergeben'), false), { tun: 'annehmen' })
  assert.deepEqual(wr.folge('zugestimmt', 'ziel', m('uebergeben'), false), { tun: 'widerspruch' })
  assert.deepEqual(wr.folge('fertig', 'ziel', m('zurueckgenommen', { rueck: { nr: 'e'.repeat(32), seit: new Date().toISOString() } }), false).tun, 'verwaisen')
  assert.deepEqual(wr.folge('fertig', 'ziel', m('abgebrochen'), false), { tun: 'widerspruch' })
  assert.deepEqual(wr.folge('zurueckgenommen', 'quelle', m('verwaist'), true), { tun: 'rueckErledigt' })
  assert.deepEqual(wr.folge('zurueckgenommen', 'quelle', m('fertig'), true), { tun: 'nichts' })
  assert.ok(wr.aktiv({ stand: 'verwaist', rolle: 'ziel' }) && !wr.aktiv({ stand: 'verwaist', rolle: 'ziel', erledigt: true }))
  assert.ok(wr.aktiv({ stand: 'zurueckgenommen', rolle: 'quelle' }) && !wr.aktiv({ stand: 'zurueckgenommen', rolle: 'quelle', dortErledigt: true }))
})

test('Heimat-Abgleich aus R-63 ruht für ein Projekt im Wechsel: kein Widerspruch aus einem Zwischenstand', () => {
  const f = (heimat: string, gegenstelle: string): hr.Festlegung => ({ heimat, gegenstelle, von: A, nr: '1234abcd', seit: new Date().toISOString() })
  // Zwischenstand: A hat abgegeben (Heimat B), B hat noch nicht angenommen (Heimat A). Ohne Ruhe wäre das ein Widerspruch.
  const ea: hr.Eintraege = { [K]: { wirksam: f(B, B) } }
  const eb: hr.Eintraege = { [K]: { wirksam: { ...f(A, A), nr: '9999abcd' } } }
  const im = new Set([K])
  const meldungen = hr.meldungenFuer(ea, B, im)
  assert.deepEqual(meldungen, [{ projekt: K, umzug: true }])
  const r = hr.annehmen(eb, meldungen, { ich: B, absender: A, jetzt: new Date().toISOString(), liegtHier: () => true, laufendHier: () => false, abgelehnt: () => false, imWechsel: (k) => k === K })
  assert.deepEqual(r.antworten, [{ projekt: K, stand: 'wartet', grund: 'wechsel' }])
  assert.deepEqual(r.eintraege, eb)
  const v = hr.verarbeiten(ea, r.antworten, B, A, new Date().toISOString(), new Set([K]), im)
  assert.deepEqual(v.eintraege, ea)
})

// --- Dateien --------------------------------------------------------------------------

test('Verweise: einer, der nur über eine Kette von Verweisen hinausführt, wird nach dem Anlegen entfernt', async () => {
  const neben = path.join(tmp, 'kette', 'neben')
  fs.mkdirSync(path.dirname(neben), { recursive: true })
  const nr = 'f'.repeat(32)
  const m: wr.Manifest = {
    nr, dateien: 0, bytes: 0, ausgeschlossen: [], uebersprungen: [],
    eintraege: [{ art: 'ordner', p: 'd' }, { art: 'ordner', p: 'd/e' }, { art: 'link', p: 'd/e/hoch', ziel: '..' }, { art: 'link', p: 'q', ziel: 'd/e/hoch/../..' }, { art: 'link', p: 'gut', ziel: 'd/e' }],
  }
  assert.equal(wr.manifestPruefen(m, nr), null, 'jeder Verweis für sich bleibt drinnen')
  await wd.anlegen(neben, m)
  const r = await wd.pruefen(neben, m)
  assert.deepEqual(r.fehler, [])
  assert.deepEqual(r.uebersprungen, ['q'])
  assert.ok(!fs.existsSync(path.join(neben, 'q')) && fs.lstatSync(path.join(neben, 'gut')).isSymbolicLink())
})

test('Blöcke: nie durch einen Verweis, nie über eine vorhandene Datei, nur in Reihenfolge', async () => {
  const neben = path.join(tmp, 'bloecke', 'neben')
  fs.mkdirSync(path.dirname(neben), { recursive: true })
  const nr = '1'.repeat(32)
  const e = { art: 'datei' as const, p: 'x/a', g: 4, h: '0'.repeat(64), m: 1 }
  const m: wr.Manifest = { nr, dateien: 1, bytes: 4, ausgeschlossen: [], uebersprungen: [], eintraege: [{ art: 'ordner', p: 'x' }, e] }
  await wd.anlegen(neben, m)
  // Jemand legt einen Verweis an die Stelle des Ordners: der Block geht nicht hinaus.
  const draussen = path.join(tmp, 'bloecke', 'draussen')
  fs.mkdirSync(draussen)
  fs.rmSync(path.join(neben, 'x'), { recursive: true })
  fs.symlinkSync(draussen, path.join(neben, 'x'))
  await assert.rejects(wd.blockSchreiben(neben, e, 0, Buffer.from('ab')), /ausserhalb/)
  assert.deepEqual(fs.readdirSync(draussen), [])
  fs.unlinkSync(path.join(neben, 'x'))
  fs.mkdirSync(path.join(neben, 'x'))
  fs.writeFileSync(path.join(neben, 'x', 'a'), 'alt')
  await assert.rejects(wd.blockSchreiben(neben, e, 0, Buffer.from('ab')), /EEXIST/)
  fs.unlinkSync(path.join(neben, 'x', 'a'))
  await wd.blockSchreiben(neben, e, 0, Buffer.from('ab'))
  await assert.rejects(wd.blockSchreiben(neben, e, 3, Buffer.from('c')), /reihenfolge/)
  // Verworfen wird nur ein Nebenordner mit der Marke dieses Wechsels.
  assert.equal(await wd.verwerfen(neben, '2'.repeat(32)), false)
  assert.equal(await wd.verwerfen(draussen, nr), false)
  assert.equal(await wd.verwerfen(neben, nr), true)
  assert.ok(!fs.existsSync(neben) && fs.existsSync(draussen))
})

test('Tausch nach einem Ende mittendrin: macht mit demselben Plan weiter, der alte Stand bleibt als Sicherung', async () => {
  const d = path.join(tmp, 'tausch')
  const ziel = path.join(d, 'P')
  const neben = path.join(d, '.P.coop-wechsel-33333333')
  const nr = '3'.repeat(32)
  fs.mkdirSync(ziel, { recursive: true })
  fs.writeFileSync(path.join(ziel, 'alt.txt'), 'alt')
  fs.mkdirSync(neben)
  fs.writeFileSync(path.join(neben, 'neu.txt'), 'neu')
  fs.writeFileSync(path.join(neben, `.coop-wechsel-${nr}`), '')
  const plan = { neben, ziel, sicherung: wd.sicherungPfad(ziel, 'sicherung') }
  // Der Kern endete nach dem ersten Schritt (alter Stand beiseite), vor dem zweiten.
  fs.renameSync(ziel, plan.sicherung)
  await wd.tauschen(plan, nr)
  assert.equal(fs.readFileSync(path.join(ziel, 'neu.txt'), 'utf-8'), 'neu')
  assert.ok(!fs.existsSync(path.join(ziel, `.coop-wechsel-${nr}`)))
  assert.equal(fs.readFileSync(path.join(plan.sicherung, 'alt.txt'), 'utf-8'), 'alt')
  // Noch einmal: alles schon geschehen, nichts wird bewegt.
  await wd.tauschen(plan, nr)
  assert.equal(fs.readFileSync(path.join(ziel, 'neu.txt'), 'utf-8'), 'neu')
})

// --- Der ganze Ablauf ---------------------------------------------------------------

test('Wechsel von A nach B (A löst aus): Zustimmung an beiden, Kopie geprüft, A abgegeben und gesperrt, B Heimat', async () => {
  const { a, b, pfad, ziel } = aufbau()
  const vorher = abbild(pfad)
  const x = a.werk.ausloesen({ projekt: K, name: 'Probe', quelle: A, ziel: B, gegenName: b.name })
  assert.match(a.werk.sperre(K, 'Probe') ?? '', /wird gerade an .* gegeben/, 'A sperrt ab dem Auslösen')
  // Ohne Zustimmung an B: nichts geschieht, auch nicht über die Fernmethoden.
  await assert.rejects(b.werk.beginnen(x.nr, {}), /gibt es hier nicht/)
  await abgleich(a, b)
  const f = [...b.werk.fragen.values()][0]
  assert.equal(f.meldung?.name, 'Probe')
  assert.equal(b.werk.rechnerName(A), a.name, 'B kennt den Namen von A aus der Frage, bevor es einen Wechsel gibt')
  assert.equal(b.werk.zielVorgabe(K, 'Probe'), ziel)
  b.werk.zustimmen(f.id)
  await abgleich(a, b)
  const stand = await w.fahren(a.werk, x.nr, w.lokaleQuelle(a.werk), w.lokalesZiel(b.werk))
  assert.equal(stand, 'fertig')
  assert.equal(b.werk.eintrag(x.nr)?.stand, 'fertig')
  // Inhalt gleich, außer was ausgeschlossen oder nach außen verweist; Rechte und Zeiten mitgenommen.
  const ohne = (s: string) => s.split('\n').filter((z) => !/^(node_modules|draussen|\.coop\/heimat-ausschluss)/.test(z)).join('\n')
  assert.equal(ohne(abbild(ziel)), ohne(abbild(pfad)))
  assert.equal(fs.statSync(path.join(ziel, 'lauf.sh')).mode & 0o777, 0o755)
  assert.equal(fs.statSync(path.join(ziel, '.env')).mode & 0o777, 0o600, 'was nur dem Eigentümer gehörte, bleibt so')
  assert.equal(fs.statSync(path.join(ziel, 'privat')).mode & 0o777, 0o700)
  assert.equal(fs.statSync(path.join(ziel, 'privat', 'notiz.txt')).mode & 0o022, 0, 'nie Schreiben für Gruppe und andere')
  assert.equal(fs.statSync(ziel).mode & 0o777, fs.statSync(pfad).mode & 0o755 | 0o700, 'der Projektordner wird nicht weiter geöffnet als an der Quelle')
  assert.ok(!fs.existsSync(path.join(ziel, 'node_modules')) && !fs.existsSync(path.join(ziel, 'draussen')))
  assert.ok(fs.existsSync(path.join(ziel, '.coop', 'heimat-ausschluss.txt')), 'die Ausschlussliste reist mit')
  // A ist unverändert bis auf die neue Ausschlussliste, und die Heimat ist B, auf beiden mit derselben Nummer.
  assert.equal(ohne(abbild(pfad)), ohne(vorher))
  assert.deepEqual([a.lage(), b.lage()], [{ lage: 'anderswo', heimat: B }, { lage: 'hier', heimat: B }])
  assert.equal(a.heimat[K].wirksam?.nr, b.heimat[K].wirksam?.nr)
  assert.equal(b.projekte.get(ziel)?.kennung, K)
  // Am Ziel ein Hinweis: was fehlt und neu entstehen muss, und dass Gesprächsverläufe nicht mitkamen.
  assert.match(b.hinweise[0].text, /node_modules/)
  assert.match(b.hinweise[0].text, /draussen/)
  assert.match(b.hinweise[0].text, /Gesprächsverläufe/)
  keineReste(b.wurzel)
  // Erledigt: kein Wechsel mehr aktiv, R-63 übernimmt wieder.
  assert.deepEqual([...a.werk.imWechsel(B), ...b.werk.imWechsel(A)], [])
})

test('Wechsel von A nach B, von B ausgelöst (holen): vorhandener alter Stand an B wird Sicherung, erst nach der Prüfung', async () => {
  const { a, b, pfad, ziel } = aufbau()
  // B hat einen alten Stand desselben Projekts.
  projektAnlegen(ziel)
  fs.writeFileSync(path.join(ziel, 'nur-alt.txt'), 'alter Stand')
  b.register(ziel)
  const altBild = abbild(ziel)
  const x = b.werk.ausloesen({ projekt: K, name: 'Probe', quelle: A, ziel: B, gegenName: a.name })
  assert.equal(x.zielPfad, ziel, 'Vorgabe: wo es an B schon liegt')
  assert.match(b.werk.sperre(K, 'Probe') ?? '', /hierher geholt/)
  await abgleich(b, a)
  const f = [...a.werk.fragen.values()][0]
  a.werk.zustimmen(f.id)
  await abgleich(b, a)
  // Die Verbindung reißt nach der Prüfung, beim Abgeben: der alte Stand an B ist noch unberührt.
  const q = reissend(w.lokaleQuelle(a.werk), 1, 'uebergeben')
  assert.equal(await w.fahren(b.werk, x.nr, q, w.lokalesZiel(b.werk)), 'kopiert')
  assert.equal(abbild(ziel), altBild)
  // Nächster Kontakt: weiter, A gibt ab, B nimmt an.
  assert.equal(await w.weiter(b.werk, x.nr, w.lokaleQuelle(a.werk), w.lokalesZiel(b.werk)), 'fertig')
  await abgleich(b, a)
  assert.equal(a.werk.eintrag(x.nr)?.stand, 'fertig')
  assert.ok(!fs.existsSync(path.join(ziel, 'nur-alt.txt')))
  const sicherung = b.werk.eintrag(x.nr)?.sicherung
  assert.ok(sicherung && abbild(sicherung) === altBild, 'alter Stand vollständig als Sicherung')
  assert.ok(fs.existsSync(path.join(ziel, 'src', 'tief', 'gross.bin')))
  assert.deepEqual([a.lage().lage, b.lage().lage], ['anderswo', 'hier'])
  assert.ok(pfad)
})

test('Abbruch: Verbindung reißt während der Kopie. A bleibt Heimat, unverändert; B verwirft den Nebenordner beim nächsten Kontakt', async () => {
  const { a, b, pfad } = aufbau()
  const vorher = abbild(pfad)
  const nr = await zugestimmt(a, b)
  const z = reissend(w.lokalesZiel(b.werk), 3, 'schreiben')
  assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), z), 'abgebrochen')
  assert.equal(a.werk.eintrag(nr)?.stand, 'abgebrochen')
  assert.equal(a.werk.sperre(K, 'Probe'), null, 'A entsperrt')
  assert.equal(a.lage().lage, 'hier')
  assert.equal(abbild(pfad).replace(/\n\.coop\/heimat-ausschluss[^\n]*/, ''), vorher)
  assert.equal(b.werk.eintrag(nr)?.stand, 'zugestimmt', 'B hat noch nichts erfahren')
  assert.ok(fs.readdirSync(b.wurzel).some((n) => n.includes('.coop-wechsel-')))
  await abgleich(a, b)
  assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
  keineReste(b.wurzel)
  assert.ok(!fs.existsSync(path.join(b.wurzel, 'Probe')))
})

test('Abbruch: Platte am Ziel voll. Beide brechen ab, nichts bleibt liegen', async () => {
  const { a, b, pfad } = aufbau()
  const nr = await zugestimmt(a, b)
  wd.pruefstand.schreibfehler = (rel, von) => (rel === 'src/tief/gross.bin' && von > 0 ? Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }) : null)
  assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), w.lokalesZiel(b.werk)), 'abgebrochen')
  assert.match(a.werk.eintrag(nr)?.fehler ?? '', /ENOSPC/)
  assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
  keineReste(b.wurzel)
  assert.equal(a.lage().lage, 'hier')
  assert.ok(fs.existsSync(path.join(pfad, 'src', 'tief', 'gross.bin')))
})

test('Abbruch: ein Kern endet während der Kopie. Beim Start bricht er ab; der andere erfährt es beim nächsten Kontakt', async () => {
  // Der treibende Kern (A) endet.
  {
    const { a, b, pfad } = aufbau()
    const nr = await zugestimmt(a, b)
    const z = reissend(w.lokalesZiel(b.werk), 2, 'schreiben')
    // Nachgestellt: das Ende mitten in der Kopie heißt, `kopiertGerade` steht noch, ohne dass `fahren` aufräumt.
    a.werk.kopiertGerade(nr, true)
    const m = await a.werk.manifestGeben(nr)
    await z.beginnen(nr, m)
    const i = m.eintraege.findIndex((e) => e.art === 'datei' && e.g > 0)
    await z.schreiben(nr, i, 0, (await a.werk.lesen(nr, i, 0, 10)) as string)
    a.neu()
    await a.werk.aufraeumen()
    assert.equal(a.werk.eintrag(nr)?.stand, 'abgebrochen')
    assert.equal(a.lage().lage, 'hier')
    await abgleich(a, b)
    assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
    keineReste(b.wurzel)
    assert.ok(fs.existsSync(pfad))
  }
  // Der Kern am Ziel endet, während A treibt: A kommt nicht weiter, bricht ab; B räumt beim Start auf.
  {
    const { a, b } = aufbau()
    const nr = await zugestimmt(a, b)
    let n = 0
    const z = w.lokalesZiel(b.werk)
    const zEnde = { ...z, schreiben: async (...x: Parameters<typeof z.schreiben>) => { if (++n === 2) { b.neu(); throw new Error('Kern beendet') } return z.schreiben(...x) }, abbrechen: async () => { throw new Error('Kern beendet') } }
    assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), zEnde), 'abgebrochen')
    assert.equal(a.lage().lage, 'hier')
    await b.werk.aufraeumen()
    await abgleich(a, b)
    assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
    keineReste(b.wurzel)
  }
})

test('Abbruch: das Projekt ändert sich während der Kopie. Die Quelle gibt nicht ab, beide brechen ab', async () => {
  const { a, b, pfad } = aufbau()
  const nr = await zugestimmt(a, b)
  const z = w.lokalesZiel(b.werk)
  const zAendernd = { ...z, pruefen: async (n: string) => { const r = await z.pruefen(n); fs.appendFileSync(path.join(pfad, 'README.md'), 'neu\n'); return r } }
  assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), zAendernd), 'abgebrochen')
  assert.match(a.werk.eintrag(nr)?.fehler ?? '', /README\.md/)
  assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
  keineReste(b.wurzel)
  assert.equal(a.lage().lage, 'hier')
  assert.match(fs.readFileSync(path.join(pfad, 'README.md'), 'utf-8'), /neu/)
})

test('Abbruch zwischen Abgabe und Annahme: keine Heimat für eine Weile, nie zwei; weiter beim nächsten Kontakt oder Rückfall', async () => {
  // Weiter: B nimmt beim nächsten Abgleich an.
  {
    const { a, b, ziel } = aufbau()
    const nr = await zugestimmt(a, b)
    const z = reissend(w.lokalesZiel(b.werk), 1, 'annehmen')
    assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), z), 'uebergeben')
    assert.equal(a.lage().lage, 'anderswo', 'A hat abgegeben')
    assert.equal(b.werk.eintrag(nr)?.stand, 'kopiert')
    assert.ok(b.werk.sperre(K, 'Probe'), 'B bedient das Projekt noch nicht')
    assert.ok(a.werk.sperre(K, 'Probe'), 'A auch nicht mehr')
    await assert.rejects(a.werk.abbrechen(nr), /nicht mehr abbrechen/)
    await abgleich(a, b)
    assert.equal(b.werk.eintrag(nr)?.stand, 'fertig')
    assert.equal(a.werk.eintrag(nr)?.stand, 'fertig')
    assert.ok(fs.existsSync(path.join(ziel, 'README.md')))
  }
  // Rückfall: der Mensch an B bricht ab, bevor B die Abgabe erfährt. A ist wieder Heimat, wie vorher.
  {
    const { a, b, pfad } = aufbau()
    const nr = await zugestimmt(a, b)
    const z = reissend(w.lokalesZiel(b.werk), 1, 'annehmen')
    await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), z)
    await b.werk.abbrechen(nr)
    keineReste(b.wurzel)
    await abgleich(a, b)
    assert.equal(a.werk.eintrag(nr)?.stand, 'abgebrochen')
    assert.equal(a.lage().lage, 'hier')
    assert.equal(a.heimat[K], undefined, 'Eintrag wie vor dem Wechsel')
    assert.equal(a.werk.sperre(K, 'Probe'), null)
    assert.ok(fs.existsSync(pfad))
  }
})

test('Ablehnen an B: A erfährt es und entsperrt; laufende Sessions verhindern den Wechsel mit klarer Meldung', async () => {
  const { a, b } = aufbau()
  a.laufend.add(K)
  assert.throws(() => a.werk.ausloesen({ projekt: K, name: 'Probe', quelle: A, ziel: B }), /laufen noch Sessions.*Gesprächsverläufe/s)
  a.laufend.delete(K)
  const x = a.werk.ausloesen({ projekt: K, name: 'Probe', quelle: A, ziel: B })
  await abgleich(a, b)
  b.werk.ablehnen([...b.werk.fragen.keys()][0])
  await abgleich(a, b)
  assert.equal(a.werk.eintrag(x.nr)?.stand, 'abgebrochen')
  assert.equal(a.werk.sperre(K, 'Probe'), null)
  // Ein Zielordner, an dem etwas anderes liegt, wird nie überschrieben.
  fs.mkdirSync(path.join(b.wurzel, 'Fremd'))
  fs.writeFileSync(path.join(b.wurzel, 'Fremd', 'x'), 'x')
  assert.throws(() => b.werk.zielPruefen(K, 'Probe', path.join(b.wurzel, 'Fremd')), /schon etwas anderes/)
  assert.throws(() => b.werk.zielPruefen(K, 'Probe', 'relativ/pfad'), /Zielordner/)
  assert.throws(() => b.werk.zielPruefen(K, 'Probe', path.join(tmp, 'gibt-es-nicht', 'P')), /gibt es nicht/)
})

test('Rücknahme ohne Verbindung: A gilt wieder mit dem alten Stand; B zeigt seine Kopie als verwaist und sichert sie, nichts wird zurückgespielt', async () => {
  const { a, b, pfad, ziel } = aufbau()
  const nr = await zugestimmt(a, b)
  assert.equal(await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), w.lokalesZiel(b.werk)), 'fertig')
  const vorher = abbild(pfad)
  // Auf B wird weitergearbeitet; dann bleibt B weg.
  fs.writeFileSync(path.join(ziel, 'auf-b.txt'), 'nur auf B')
  assert.throws(() => a.werk.zuruecknehmen(nr, { bestaetigt: false, verbunden: false }), /Bestätigung/)
  assert.throws(() => a.werk.zuruecknehmen(nr, { bestaetigt: true, verbunden: true }), /verbunden/)
  a.werk.zuruecknehmen(nr, { bestaetigt: true, verbunden: false })
  assert.equal(a.lage().lage, 'hier')
  assert.equal(a.werk.sperre(K, 'Probe'), null, 'A sofort wieder bedienbar')
  assert.equal(abbild(pfad), vorher, 'Stand von vor dem Wechsel')
  assert.ok(a.werk.imWechsel(B).has(K), 'bis B es erfährt, ruht R-63 für das Projekt')
  // Nächster Kontakt: B verwaist, gesperrt, nichts verworfen, beide nicht gesperrt.
  await abgleich(a, b)
  assert.equal(b.werk.eintrag(nr)?.stand, 'verwaist')
  assert.match(b.werk.sperre(K, 'Probe') ?? '', /verwaist/)
  assert.equal(a.werk.eintrag(nr)?.dortErledigt, true)
  assert.equal(a.werk.sperre(K, 'Probe'), null)
  assert.ok(!fs.existsSync(path.join(pfad, 'auf-b.txt')), 'nie still zurückgespielt')
  assert.ok(fs.existsSync(path.join(ziel, 'auf-b.txt')), 'nichts verworfen')
  // Der Mensch an B sichert die Kopie als Ordner; die Heimat ist dann auf beiden A, mit derselben Nummer.
  const g = await b.werk.verwaistSichern(nr)
  assert.ok(g.verwaistPfad && fs.existsSync(path.join(g.verwaistPfad, 'auf-b.txt')))
  assert.ok(!fs.existsSync(ziel))
  assert.equal(b.werk.sperre(K, 'Probe'), null)
  assert.deepEqual([a.lage().heimat, b.lage().heimat], [A, A])
  assert.equal(a.heimat[K].wirksam?.nr, b.heimat[K].wirksam?.nr)
  assert.deepEqual([...b.werk.imWechsel(A)], [])
  await abgleich(a, b)
  assert.deepEqual([...a.werk.imWechsel(B)], [])
})

test('Rücknahme, bevor B die Abgabe erfahren hat: B bricht ab und verwirft nur seinen Nebenordner', async () => {
  const { a, b } = aufbau()
  const nr = await zugestimmt(a, b)
  await w.fahren(a.werk, nr, w.lokaleQuelle(a.werk), reissend(w.lokalesZiel(b.werk), 1, 'annehmen'))
  a.werk.zuruecknehmen(nr, { bestaetigt: true, verbunden: false })
  await abgleich(a, b)
  assert.equal(b.werk.eintrag(nr)?.stand, 'abgebrochen')
  keineReste(b.wurzel)
  assert.equal(a.werk.eintrag(nr)?.dortErledigt, true)
  assert.equal(a.lage().lage, 'hier')
  assert.equal(b.lage().lage, 'hier', 'B hat keinen Eintrag, das Projekt liegt dort nicht')
})

test('Was von dort kommt, gilt als fremd: Meldungen über andere Rechner, Namen mit Steuerzeichen, Verzeichnisse mit Pfaden hinaus', async () => {
  const { a, b } = aufbau()
  const C = 'c'.repeat(32)
  // Eine Meldung, die einen Wechsel zwischen B und einem dritten Rechner behauptet, wird keine Frage.
  await b.werk.abgleichAnnehmen({ kennung: A }, [{ nr: '4'.repeat(32), projekt: K, name: 'x', quelle: C, ziel: B, ausloeser: C, stand: 'zugestimmt' }])
  assert.equal(b.werk.fragen.size, 0)
  await b.werk.abgleichAnnehmen({ kennung: A }, [{ nr: '5'.repeat(32), projekt: K, name: 'Böse\u001b]0;x\u0007\nName', quelle: A, ziel: B, ausloeser: A, stand: 'zugestimmt' }])
  // Fluten geht nicht: ein Vorschlag je Projekt, höchstens 20 je Rechner.
  const flut = Array.from({ length: 50 }, (_, i) => ({ nr: crypto.randomBytes(16).toString('hex'), projekt: i ? `flut-${i}` : K, name: 'x', quelle: A, ziel: B, ausloeser: A, stand: 'zugestimmt' }))
  await b.werk.abgleichAnnehmen({ kennung: A }, flut)
  assert.equal(b.werk.fragen.size, 20)
  for (const [id, f] of b.werk.fragen) if (f.meldung?.projekt !== K) b.werk.fragen.delete(id)
  const f = [...b.werk.fragen.values()][0]
  assert.equal(f.meldung?.name, 'Böse ]0;x Name')
  const x = b.werk.zustimmen(f.id)
  // Die Gegenseite schickt ein Verzeichnis mit einem Pfad hinaus: nichts wird angelegt.
  const boese = { nr: x.nr, dateien: 1, bytes: 1, ausgeschlossen: [], uebersprungen: [], eintraege: [{ art: 'datei', p: '../../ausbruch', g: 1, h: 'a'.repeat(64), m: 1 }] }
  await assert.rejects(b.werk.beginnen(x.nr, boese), /unbrauchbar \(pfad\)/)
  assert.deepEqual(fs.readdirSync(b.wurzel), [])
  // Und ein Block passt nicht zum Verzeichnis: abgewiesen.
  const gut = { nr: x.nr, dateien: 1, bytes: 3, ausgeschlossen: ['node_modules'], uebersprungen: [], eintraege: [{ art: 'datei', p: 'a', g: 3, h: crypto.createHash('sha256').update('abc').digest('hex'), m: 1 }] }
  await b.werk.beginnen(x.nr, gut)
  await assert.rejects(b.werk.schreiben(x.nr, 0, 0, Buffer.from('abcd').toString('base64')), /passt nicht/)
  await assert.rejects(b.werk.schreiben(x.nr, 0, 1, Buffer.from('b').toString('base64')), /passt nicht/)
  await b.werk.schreiben(x.nr, 0, 0, Buffer.from('abX').toString('base64'))
  await assert.rejects(b.werk.pruefenZiel(x.nr), /Prüfung der Kopie ist gescheitert/)
  assert.equal(b.werk.eintrag(x.nr)?.stand, 'zugestimmt')
  await b.werk.abbrechen(x.nr)
  keineReste(b.wurzel)
  // Fernmethoden an der Quelle wirken nur auf einen Wechsel, dem A zugestimmt hat.
  await assert.rejects(a.werk.manifestGeben('6'.repeat(32)), /gibt es hier nicht/)
  await assert.rejects(a.werk.uebergeben(x.nr), /gibt es hier nicht/)
})
