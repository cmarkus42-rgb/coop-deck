// Dateibrowser (R-47): Listen, Ausliefern, Sperren, Speichern. Der Serverteil ist ein eigener Baustein
// (src/core/dateien.ts) ohne Bezug zu Prozess, Dokumenten oder Läufer; die Tests prüfen ihn erst allein,
// dann eingebunden in den Server des Decks.
process.env.COOP_DECK_SPRACHE = 'de'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import vm from 'vm'
import { execFileSync } from 'child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-dateien-'))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-dateien-${process.pid}`

type Dt = typeof import('../src/core/dateien')
let dt: Dt
const wurzel = path.join(__dirname, '..')

before(async () => { dt = await import('../src/core/dateien') })
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

function projekt(name: string, dateien: Record<string, string | Buffer> = {}): string {
  const p = path.join(tmp, name)
  fs.mkdirSync(p, { recursive: true })
  for (const [rel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(path.join(p, rel)), { recursive: true })
    fs.writeFileSync(path.join(p, rel), inhalt)
  }
  return p
}
const grund = (fn: () => unknown): string => { try { fn() } catch (e) { return (e as { grund?: string }).grund ?? `anderer Fehler: ${(e as Error).message}` } return 'kein Fehler' }
const git = (p: string, ...a: string[]) => execFileSync('git', ['-C', p, ...a], { stdio: 'ignore' })

test('Liste: genau ein Ordner, Ordner vor Dateien, mit Art, Größe und Änderungszeit', () => {
  const p = projekt('liste', { 'b.txt': 'zwei', 'a.txt': 'eins!', 'src/app.ts': 'x', 'src/tief/y.ts': 'y' })
  const l = dt.liste(p, '')
  assert.deepEqual(l.eintraege.map((e) => [e.name, e.art]), [['src', 'ordner'], ['a.txt', 'datei'], ['b.txt', 'datei']])
  assert.equal(l.eintraege[1].groesse, 5)
  assert.equal(l.eintraege[1].pfad, 'a.txt')
  assert.ok(Math.abs(l.eintraege[1].zeit - fs.statSync(path.join(p, 'a.txt')).mtimeMs) < 1)
  // Der Baum lädt je Ordner (DB-07): was tiefer liegt, kommt erst mit der nächsten Anfrage.
  assert.ok(!JSON.stringify(l).includes('tief'))
  assert.deepEqual(dt.liste(p, 'src').eintraege.map((e) => e.pfad), ['src/tief', 'src/app.ts'])
  assert.equal(grund(() => dt.liste(p, 'a.txt')), 'keinOrdner')
  assert.equal(grund(() => dt.liste(p, 'fehlt')), 'fehlt')
})

test('Liste ohne Repository: die feste Liste bleibt draußen, der Schalter zeigt sie gekennzeichnet', () => {
  const p = projekt('ohne-git', { 'a.txt': '1', 'node_modules/x/index.js': '1', 'dist/a.js': '1', 'build/a': '1', '.venv/a': '1', '__pycache__/a': '1', '.git/config': '1', '.coop/project.json': '{}' })
  const l = dt.liste(p, '')
  assert.equal(l.git, false)
  // `.coop/` ist Verwaltung des Programms, aber kein Geheimnis: Übergaben und Prozessdatei soll der Mensch sehen.
  assert.deepEqual(l.eintraege.map((e) => e.name), ['.coop', 'a.txt'])
  assert.equal(l.verborgen, 6)
  const alle = dt.liste(p, '', { ignoriertes: true })
  assert.deepEqual(alle.eintraege.filter((e) => e.ignoriert).map((e) => e.name).sort(), ['.git', '.venv', '__pycache__', 'build', 'dist', 'node_modules'])
  assert.equal(alle.eintraege.find((e) => e.name === '.git')!.gesperrt, 'git')
  assert.equal(alle.verborgen, 0)
})

test('Liste im Repository: was git ignoriert, bleibt draußen; Verfolgtes und Neues bleibt', () => {
  const p = projekt('mit-git', { '.gitignore': 'aus/\n*.log\n', 'a.txt': '1', 'lauf.log': '1', 'aus/x.txt': '1', 'src/b.ts': '1', 'src/c.log': '1' })
  git(p, 'init', '-q')
  const l = dt.liste(p, '')
  assert.equal(l.git, true)
  assert.deepEqual(l.eintraege.map((e) => e.name), ['src', '.gitignore', 'a.txt'])
  assert.equal(l.verborgen, 3) // .git, aus, lauf.log
  assert.deepEqual(dt.liste(p, 'src').eintraege.map((e) => e.name), ['b.ts'])
  const alle = dt.liste(p, '', { ignoriertes: true })
  assert.deepEqual(alle.eintraege.filter((e) => e.ignoriert).map((e) => e.name).sort(), ['.git', 'aus', 'lauf.log'])
  // Ein ignorierter Ordner lässt sich mit dem Schalter trotzdem öffnen.
  assert.deepEqual(dt.liste(p, 'aus', { ignoriertes: true }).eintraege.map((e) => e.name), ['x.txt'])
})

test('Suche nach Dateinamen: Treffer mit Pfad, Ignoriertes und Gesperrtes nicht, begrenzt', () => {
  const p = projekt('suche', { '.gitignore': 'aus/\n', 'src/haupt.ts': '1', 'src/tief/hauptsache.md': '1', 'aus/haupt.js': '1', '.git-fremd': '1', 'README.md': '1' })
  git(p, 'init', '-q')
  assert.deepEqual(dt.suche(p, 'HAUPT').treffer.map((e) => e.pfad), ['src/haupt.ts', 'src/tief/hauptsache.md'])
  const ohne = projekt('suche-ohne-git', { 'a/haupt.py': '1', 'node_modules/haupt/index.js': '1', '.git/haupt': '1' })
  assert.deepEqual(dt.suche(ohne, 'haupt').treffer.map((e) => e.pfad), ['a/haupt.py'])
  assert.deepEqual(dt.suche(ohne, '').treffer, [])
})

test('Sperren: kein Ausbruch mit „..“, absolutem Pfad oder über einen Symlink', () => {
  const p = projekt('ausbruch', { 'a.txt': 'innen' })
  const draussen = projekt('ausbruch-draussen', { 'geheim.txt': 'aussen' })
  fs.symlinkSync(draussen, path.join(p, 'raus'))
  fs.symlinkSync(path.join(draussen, 'geheim.txt'), path.join(p, 'verweis.txt'))
  fs.symlinkSync(path.join(p, 'a.txt'), path.join(p, 'innen.txt'))
  fs.symlinkSync(path.join(tmp, 'gibt-es-nicht'), path.join(p, 'leer'))
  for (const rel of ['../ausbruch-draussen/geheim.txt', '..', 'x/../../ausbruch-draussen/geheim.txt', path.join(draussen, 'geheim.txt'), 'raus/geheim.txt', 'verweis.txt', 'a.txt\0.png']) {
    assert.equal(grund(() => dt.lesen(p, rel)), 'ausserhalb', rel)
    assert.equal(grund(() => dt.speichern(p, rel, 'x', { summe: '', trotzdem: true })), 'ausserhalb', rel)
  }
  assert.equal(grund(() => dt.liste(p, 'raus')), 'ausserhalb')
  assert.equal(grund(() => dt.liste(p, '..')), 'ausserhalb')
  // Schreiben durch einen Symlink hinaus: weder eine vorhandene noch eine neue Datei, auch nicht ins Leere.
  assert.equal(grund(() => dt.speichern(p, 'raus/neu.txt', 'x', { summe: '', trotzdem: true })), 'ausserhalb')
  assert.equal(grund(() => dt.speichern(p, 'leer', 'x', { summe: '', trotzdem: true })), 'ausserhalb')
  assert.equal(fs.readFileSync(path.join(draussen, 'geheim.txt'), 'utf-8'), 'aussen')
  assert.deepEqual(fs.readdirSync(draussen), ['geheim.txt'])
  assert.ok(!fs.existsSync(path.join(tmp, 'gibt-es-nicht')))
  // Ein Symlink, der im Projekt bleibt, ist erlaubt; der Baum kennzeichnet den, der hinausführt.
  assert.equal(dt.lesen(p, 'innen.txt').text, 'innen')
  const l = dt.liste(p, '')
  assert.equal(l.eintraege.find((e) => e.name === 'raus')!.gesperrt, 'ausserhalb')
  assert.equal(l.eintraege.find((e) => e.name === 'verweis.txt')!.gesperrt, 'ausserhalb')
  assert.equal(l.eintraege.find((e) => e.name === 'innen.txt')!.gesperrt, undefined)
})

test('Sperren: Namen, die auf Zugangsdaten deuten, stehen im Baum und werden nie ausgeliefert oder geschrieben', () => {
  const namen = ['.env', '.env.local', '.envrc', 'server.pem', 'privat.key', 'id_rsa', 'id_ed25519.pub', 'credentials.json', 'secrets.yaml', 'tief/.env', '.ssh/config', '.aws/config', '.netrc', 'laden.p12']
  const p = projekt('geheim', Object.fromEntries([...namen.map((n) => [n, 'GEHEIM=1']), ['umgebung.txt', 'harmlos'], ['schluessel.md', 'harmlos'], ['identitaet.ts', 'harmlos']]))
  for (const n of namen) {
    assert.equal(grund(() => dt.lesen(p, n)), 'geheim', n)
    assert.equal(grund(() => dt.speichern(p, n, 'x', { summe: '', trotzdem: true })), 'geheim', n)
    assert.equal(fs.readFileSync(path.join(p, n), 'utf-8'), 'GEHEIM=1')
  }
  for (const n of ['umgebung.txt', 'schluessel.md', 'identitaet.ts']) assert.equal(dt.lesen(p, n).text, 'harmlos')
  const l = dt.liste(p, '', { ignoriertes: true })
  for (const n of ['.env', 'server.pem', 'id_rsa', 'credentials.json', 'secrets.yaml', '.ssh']) assert.equal(l.eintraege.find((e) => e.name === n)!.gesperrt, 'geheim', n)
  assert.equal(grund(() => dt.liste(p, '.ssh')), 'geheim')
  // Ein harmloser Name, der auf eine gesperrte Datei zeigt, öffnet sie nicht.
  fs.symlinkSync(path.join(p, '.env'), path.join(p, 'notiz.txt'))
  assert.equal(grund(() => dt.lesen(p, 'notiz.txt')), 'geheim')
  assert.equal(grund(() => dt.speichern(p, 'notiz.txt', 'x', { summe: '', trotzdem: true })), 'geheim')
  // Die Suche nennt gesperrte Dateien als gesperrt, nie ihren Inhalt.
  assert.equal(dt.suche(p, 'env').treffer.find((e) => e.pfad === '.env')?.gesperrt, 'geheim')
})

test('Sperren: `.git/` wird weder gelesen noch geschrieben; `.coop/` wird gelesen, aber nie geschrieben', () => {
  const p = projekt('verwaltung', { '.git/config': '[remote]\n\turl = https://nutzer:token@example.org/x.git\n', '.git/hooks/pre-commit': '#!/bin/sh\n', '.coop/project.json': '{"format":1}\n', '.coop/artefakte/roadmap/daten.json': '{}\n', 'a.txt': 'a' })
  assert.equal(grund(() => dt.lesen(p, '.git/config')), 'git')
  assert.equal(grund(() => dt.liste(p, '.git')), 'git')
  assert.equal(grund(() => dt.speichern(p, '.git/hooks/pre-commit', '#!/bin/sh\nrm -rf ~\n', { summe: '', trotzdem: true })), 'git')
  assert.equal(grund(() => dt.speichern(p, '.git/hooks/neu', 'x', { summe: '', trotzdem: true })), 'git')
  const pj = dt.lesen(p, '.coop/project.json')
  assert.equal(pj.text, '{"format":1}\n')
  assert.equal(pj.schreibSperre, 'verwaltung')
  assert.deepEqual(dt.liste(p, '.coop').eintraege.map((e) => e.name), ['artefakte', 'project.json'])
  assert.equal(grund(() => dt.speichern(p, '.coop/project.json', '{}', { summe: pj.summe! })), 'verwaltung')
  assert.equal(grund(() => dt.speichern(p, '.coop/artefakte/roadmap/daten.json', '{"punkte":"nein"}', { summe: '', trotzdem: true })), 'verwaltung')
  // Ein Dateisystem ohne Groß- und Kleinschreibung (macOS, Windows) führt `.GIT` nach `.git`: die Sperre vergleicht ebenso.
  assert.equal(grund(() => dt.lesen(p, '.GIT/config')), 'git')
  assert.equal(grund(() => dt.speichern(p, '.Git/hooks/pre-commit', 'x', { summe: '', trotzdem: true })), 'git')
  assert.equal(grund(() => dt.speichern(p, '.g\u200cit/hooks/neu', 'x', { summe: '', trotzdem: true })), 'git')
  assert.equal(grund(() => dt.speichern(p, '.COOP/project.json', '{}', { summe: '', trotzdem: true })), 'verwaltung')
  assert.equal(grund(() => dt.lesen(p, '.ENV')), 'geheim')
  // Auch nicht über einen Symlink, der in die Verwaltung zeigt.
  fs.symlinkSync(path.join(p, '.git', 'config'), path.join(p, 'einstellung.txt'))
  fs.symlinkSync(path.join(p, '.coop', 'project.json'), path.join(p, 'projekt.json'))
  assert.equal(grund(() => dt.lesen(p, 'einstellung.txt')), 'git')
  assert.equal(grund(() => dt.speichern(p, 'projekt.json', '{}', { summe: '', trotzdem: true })), 'verwaltung')
  assert.equal(fs.readFileSync(path.join(p, '.coop/project.json'), 'utf-8'), '{"format":1}\n')
  assert.match(fs.readFileSync(path.join(p, '.git/hooks/pre-commit'), 'utf-8'), /^#!\/bin\/sh\n$/)
})

test('Lesen: Art der Datei, Text mit Prüfsumme, Binäres nur mit Name, Größe und Art', () => {
  const p = projekt('lesen', {
    'a.md': '# Titel\n', 'b.ts': 'const a = 1\n', 'c.json': '{"a":1}', 'd.csv': 'a;b\n1;2\n', 'ohne-endung': 'text\n',
    'bild.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]), 'bild.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'ton.mp3': Buffer.from([0xff, 0xfb, 0]), 'film.mp4': Buffer.from([0, 0, 0, 0x20]),
    'blatt.pdf': '%PDF-1.4\n', 'daten.bin': Buffer.from([1, 2, 0, 3]), 'latin.txt': Buffer.from([0x67, 0x72, 0xfc, 0xdf, 0x65]), 'bom.txt': Buffer.from([0xef, 0xbb, 0xbf, 0x61]),
  })
  const arten = Object.fromEntries(['a.md', 'b.ts', 'c.json', 'd.csv', 'ohne-endung', 'bild.png', 'bild.svg', 'ton.mp3', 'film.mp4', 'blatt.pdf', 'daten.bin'].map((n) => [n, dt.lesen(p, n).art]))
  assert.deepEqual(arten, { 'a.md': 'text', 'b.ts': 'text', 'c.json': 'text', 'd.csv': 'text', 'ohne-endung': 'text', 'bild.png': 'bild', 'bild.svg': 'bild', 'ton.mp3': 'audio', 'film.mp4': 'video', 'blatt.pdf': 'pdf', 'daten.bin': 'binaer' })
  const b = dt.lesen(p, 'b.ts')
  assert.equal(b.text, 'const a = 1\n')
  assert.equal(b.ganz, true)
  assert.match(b.summe!, /^[a-f0-9]{64}$/)
  assert.equal(b.groesse, 12)
  assert.equal(b.schreibbar, true)
  // Binäres und Medien tragen keinen Inhalt in der Antwort.
  for (const n of ['daten.bin', 'bild.png', 'blatt.pdf']) assert.equal(dt.lesen(p, n).text, undefined, n)
  // Kein gültiges UTF-8: lesbar, aber nicht zu bearbeiten – Speichern zerstörte die Umlaute.
  const l = dt.lesen(p, 'latin.txt')
  assert.equal(l.text, 'grüße')
  assert.equal(l.schreibbar, false)
  assert.equal(grund(() => dt.speichern(p, 'latin.txt', 'x', { summe: l.summe! })), 'kodierung')
  assert.equal(dt.lesen(p, 'bom.txt').text, 'a')
  assert.equal(grund(() => dt.lesen(p, 'fehlt.txt')), 'fehlt')
  assert.equal(grund(() => dt.lesen(p, '')), 'keineDatei')
})

test('Lesen: eine große Datei kommt als Ausschnitt, an einer Zeilengrenze geschnitten, und lässt sich weiterladen', () => {
  const zeile = (i: number) => `Zeile ${String(i).padStart(6, '0')} äöü ${'x'.repeat(60)}\n`
  const text = Array.from({ length: 12000 }, (_, i) => zeile(i + 1)).join('')
  const p = projekt('gross', { 'gross.txt': text })
  const groesse = Buffer.byteLength(text)
  assert.ok(groesse > dt.GRENZEN.ausschnitt * 1.5)
  const a = dt.lesen(p, 'gross.txt')
  assert.equal(a.ganz, false)
  assert.equal(a.summe, undefined)
  assert.equal(a.ab, 0)
  assert.ok(a.bis! <= dt.GRENZEN.ausschnitt && a.bis! > dt.GRENZEN.ausschnitt - 200)
  assert.ok(a.text!.endsWith('\n') && !a.text!.includes('\ufffd'))
  let alles = a.text!
  let bis = a.bis!
  for (let i = 0; bis < groesse && i < 10; i++) {
    const n = dt.lesen(p, 'gross.txt', { ab: bis })
    assert.equal(n.ab, bis)
    alles += n.text!
    bis = n.bis!
  }
  assert.equal(alles, text)
  // Ein Schnitt mitten im Zeichen (eine Zeile, länger als der Ausschnitt) ergibt kein Ersatzzeichen.
  const lang = projekt('gross-lang', { 'lang.txt': 'ä'.repeat(dt.GRENZEN.ausschnitt) })
  const l1 = dt.lesen(lang, 'lang.txt')
  const l2 = dt.lesen(lang, 'lang.txt', { ab: l1.bis })
  assert.ok(!l1.text!.includes('\ufffd') && !l2.text!.includes('\ufffd'))
  assert.equal(l1.text!.length + l2.text!.length, dt.GRENZEN.ausschnitt)
})

test('Speichern: nur unverändert seit dem Laden; sonst „inzwischen geändert“, und erst „trotzdem“ überschreibt', () => {
  const p = projekt('konflikt', { 'a.md': '# Alt\n' })
  const f = path.join(p, 'a.md')
  const geladen = dt.lesen(p, 'a.md')
  const erg = dt.speichern(p, 'a.md', '# Neu\n', { summe: geladen.summe!, zeit: geladen.zeit })
  assert.equal(erg.ok, true)
  assert.equal(fs.readFileSync(f, 'utf-8'), '# Neu\n')
  // Wer jetzt mit dem alten Stand speichert, überschreibt nichts.
  const alt = dt.speichern(p, 'a.md', '# Meins\n', { summe: geladen.summe!, zeit: geladen.zeit })
  assert.deepEqual([alt.ok, alt.ok ? '' : alt.grund], [false, 'geaendert'])
  assert.equal(fs.readFileSync(f, 'utf-8'), '# Neu\n')
  // Der neue Stand aus der Antwort erlaubt den nächsten Versuch; eine Änderung von außen dazwischen wieder nicht.
  assert.ok(erg.ok)
  fs.writeFileSync(f, '# Von der Session\n')
  const dazwischen = dt.speichern(p, 'a.md', '# Meins\n', { summe: erg.summe, zeit: erg.zeit })
  assert.equal(dazwischen.ok, false)
  assert.ok(!dazwischen.ok && dazwischen.summe === dt.lesen(p, 'a.md').summe)
  assert.equal(fs.readFileSync(f, 'utf-8'), '# Von der Session\n')
  assert.equal(dt.speichern(p, 'a.md', '# Meins\n', { summe: erg.summe, trotzdem: true }).ok, true)
  assert.equal(fs.readFileSync(f, 'utf-8'), '# Meins\n')
  // Nur neu geschrieben, Inhalt gleich (anderer Zeitstempel): kein Konflikt.
  const stand = dt.lesen(p, 'a.md')
  fs.utimesSync(f, new Date(), new Date(Date.now() + 5000))
  assert.equal(dt.speichern(p, 'a.md', '# Weiter\n', { summe: stand.summe!, zeit: stand.zeit }).ok, true)
  // Inzwischen gelöscht: ebenfalls erst fragen.
  const vor = dt.lesen(p, 'a.md')
  fs.rmSync(f)
  const weg = dt.speichern(p, 'a.md', '# Da\n', { summe: vor.summe! })
  assert.ok(!weg.ok && weg.fehlt === true)
  assert.ok(!fs.existsSync(f))
  assert.equal(dt.speichern(p, 'a.md', '# Da\n', { summe: vor.summe!, trotzdem: true }).ok, true)
  // Ohne Prüfsumme (nur ein Ausschnitt geladen) wird nie gespeichert, und ein Ordner ist keine Datei.
  assert.equal(dt.speichern(p, 'a.md', 'x', { summe: '' }).ok, false)
  fs.mkdirSync(path.join(p, 'ordner'))
  assert.equal(grund(() => dt.speichern(p, 'ordner', 'x', { summe: '', trotzdem: true })), 'keineDatei')
  assert.equal(grund(() => dt.speichern(p, 'bild.png', 'x', { summe: '', trotzdem: true })), 'keinText')
  assert.equal(grund(() => dt.speichern(p, 'gibt/es/nicht.txt', 'x', { summe: '', trotzdem: true })), 'fehlt')
})

test('Speichern: atomar über eine temporäre Datei; Zeilenenden, BOM und Rechte bleiben', () => {
  const p = projekt('atomar', { 'crlf.txt': 'eins\r\nzwei\r\n', 'ohne.txt': 'eins\nzwei', 'mit.txt': 'eins\n', 'bom.txt': Buffer.from('\ufeffa\n'), 'lauf.sh': '#!/bin/sh\n' })
  fs.chmodSync(path.join(p, 'lauf.sh'), 0o755)
  const speichere = (n: string, text: string) => { const e = dt.speichern(p, n, text, { summe: dt.lesen(p, n).summe! }); assert.equal(e.ok, true, n); return fs.readFileSync(path.join(p, n)) }
  // Das Textfeld des Browsers kennt nur `\n`: die Datei behält ihre Zeilenenden.
  assert.equal(speichere('crlf.txt', 'eins\nzwei\ndrei\n').toString(), 'eins\r\nzwei\r\ndrei\r\n')
  assert.equal(dt.lesen(p, 'crlf.txt').text, 'eins\nzwei\ndrei\n')
  assert.equal(dt.lesen(p, 'crlf.txt').zeilenende, 'crlf')
  // Schlusszeile: gespeichert wird, was im Feld steht. Wer sie ergänzt oder löscht, meint das so.
  assert.equal(speichere('ohne.txt', 'eins\nzwei\ndrei\n').toString(), 'eins\nzwei\ndrei\n')
  assert.equal(speichere('mit.txt', 'eins\nzwei').toString(), 'eins\nzwei')
  assert.equal(speichere('mit.txt', 'eins\nzwei\n').toString(), 'eins\nzwei\n')
  assert.deepEqual([...speichere('bom.txt', 'b\n')], [0xef, 0xbb, 0xbf, 0x62, 0x0a])
  speichere('lauf.sh', '#!/bin/sh\necho da\n')
  assert.equal(fs.statSync(path.join(p, 'lauf.sh')).mode & 0o777, 0o755)
  // Atomar: geschrieben wird eine zweite Datei im selben Ordner, dann umbenannt. Die Datei ist danach eine neue
  // (anderer Inode), und es bleibt nichts liegen. Scheitert das Umbenennen, bleibt die alte unversehrt.
  const f = path.join(p, 'mit.txt')
  const inodeVor = fs.statSync(f).ino
  const gesehen: string[] = []
  const echtRename = fs.renameSync
  fs.renameSync = ((von: fs.PathLike, nach: fs.PathLike) => { gesehen.push(`${path.basename(String(von))} -> ${path.basename(String(nach))}`); assert.equal(fs.readFileSync(f, 'utf-8'), 'eins\nzwei\n'); return echtRename(von, nach) }) as typeof fs.renameSync
  try { speichere('mit.txt', 'neu\n') } finally { fs.renameSync = echtRename }
  assert.equal(gesehen.length, 1)
  assert.match(gesehen[0], /^\.mit\.txt\.[\w.-]+\.tmp -> mit\.txt$/)
  assert.notEqual(fs.statSync(f).ino, inodeVor)
  fs.renameSync = (() => { throw new Error('Platte voll') }) as typeof fs.renameSync
  try { assert.throws(() => dt.speichern(p, 'mit.txt', 'kaputt\n', { summe: dt.lesen(p, 'mit.txt').summe! }), /Platte voll/) } finally { fs.renameSync = echtRename }
  assert.equal(fs.readFileSync(f, 'utf-8'), 'neu\n')
  assert.deepEqual(fs.readdirSync(p).filter((n) => n.endsWith('.tmp')), [])
  // Ein Symlink im Projekt bleibt ein Symlink: geschrieben wird sein Ziel.
  fs.symlinkSync(f, path.join(p, 'verweis.txt'))
  speichere('verweis.txt', 'durch den Verweis\n')
  assert.ok(fs.lstatSync(path.join(p, 'verweis.txt')).isSymbolicLink())
  assert.equal(fs.readFileSync(f, 'utf-8'), 'durch den Verweis\n')
  // Über der Grenze fürs Bearbeiten wird nichts angenommen.
  assert.equal(grund(() => dt.speichern(p, 'mit.txt', 'x'.repeat(dt.GRENZEN.bearbeiten + 1), { summe: '', trotzdem: true })), 'zuGross')
})

test('Server: der Dateibrowser gehört zu jedem Projekt; Liste, Inhalt, Rohdaten und Speichern nur mit Zugang, Geheimes nie', async () => {
  const deckMod = await import('../src/core/deck')
  const srv = await import('../src/core/server')
  const tm = await import('../src/core/tmux/manager')
  const p = projekt('server', { 'a.md': '# A\n', '.env': 'GEHEIM=1', 'bild.svg': '<svg xmlns="http://www.w3.org/2000/svg"><script>fetch("/api/cli")</script></svg>', 'seite.html': '<script>1</script>', 'src/b.ts': 'const b = 2\n', 'ton.mp3': Buffer.from('0123456789') })
  const deck = new deckMod.Deck()
  const server = await srv.serverStarten(deck)
  try {
    const pr = deck.projekte.hinzufuegen(p)!
    const kopf = { 'x-coop-token': deck.seitenToken }
    const api = `${deck.basis()}/api/p/${pr.id}/dateien`
    // Ohne Einrichtung da (DB-01): kein Artefaktordner, kein `.coop/`, und doch eine Seite.
    assert.ok(!fs.existsSync(path.join(p, '.coop')))
    const a = deck.projekte.artefakt(pr, 'dateien')!
    assert.equal(a.typ, 'dateien')
    assert.ok(deck.projekte.artefakteMitEingebauten(pr).some((x) => x.id === 'dateien'))
    assert.ok(!deck.projekte.artefakte(pr).some((x) => x.id === 'dateien'))
    assert.equal((await fetch(`${deck.basis()}/p/${pr.id}/a/dateien/`)).status, 403)
    const seite = await fetch(`${deck.basis()}/p/${pr.id}/a/dateien/?t=${deck.seitenToken}`)
    assert.equal(seite.status, 200)
    assert.match(await seite.text(), /\/typ\/dateien\/dateien\.js/)
    assert.ok(!fs.existsSync(path.join(p, '.coop')))
    assert.equal((await fetch(`${api}/liste`)).status, 403)
    const l = await (await fetch(`${api}/liste?pfad=`, { headers: kopf })).json() as { eintraege: { name: string; gesperrt?: string }[] }
    assert.deepEqual(l.eintraege.map((e) => e.name), ['src', '.env', 'a.md', 'bild.svg', 'seite.html', 'ton.mp3'])
    assert.equal(l.eintraege.find((e) => e.name === '.env')!.gesperrt, 'geheim')
    // Geheimes: weder als Text noch roh, und die Antwort nennt den Grund, nie den Inhalt.
    for (const weg of ['inhalt', 'roh']) {
      const r = await fetch(`${api}/${weg}?pfad=.env`, { headers: kopf })
      assert.equal(r.status, 403, weg)
      const t = await r.text()
      assert.ok(t.includes('geheim') && !t.includes('GEHEIM=1'), weg)
    }
    assert.equal((await fetch(`${api}/inhalt?pfad=${encodeURIComponent('../server/a.md')}`, { headers: kopf })).status, 403)
    assert.equal((await fetch(`${api}/inhalt?pfad=fehlt.md`, { headers: kopf })).status, 404)
    const inhalt = await (await fetch(`${api}/inhalt?pfad=a.md`, { headers: kopf })).json() as { text: string; summe: string; zeit: number }
    assert.equal(inhalt.text, '# A\n')
    // Rohdaten: nur Bild, Ton, Film und PDF, immer abgeschottet. Ein SVG mit Skript führt nichts aus, HTML kommt gar nicht.
    const svg = await fetch(`${api}/roh?pfad=bild.svg`, { headers: kopf })
    assert.equal(svg.status, 200)
    assert.equal(svg.headers.get('content-type'), 'image/svg+xml')
    assert.match(svg.headers.get('content-security-policy') ?? '', /^sandbox;/)
    assert.equal(svg.headers.get('x-content-type-options'), 'nosniff')
    assert.equal((await fetch(`${api}/roh?pfad=seite.html`, { headers: kopf })).status, 415)
    assert.equal((await fetch(`${api}/roh?pfad=a.md`, { headers: kopf })).status, 415)
    const teil = await fetch(`${api}/roh?pfad=ton.mp3`, { headers: { ...kopf, range: 'bytes=2-5' } })
    assert.equal(teil.status, 206)
    assert.equal(teil.headers.get('content-range'), 'bytes 2-5/10')
    assert.equal(await teil.text(), '2345')
    // Speichern: mit dem geladenen Stand ja, mit einem alten nein (409), von fremder Herkunft nie.
    const put = (koerper: object, extra: Record<string, string> = {}) => fetch(`${api}/inhalt?pfad=a.md`, { method: 'PUT', headers: { ...kopf, ...extra }, body: JSON.stringify(koerper) })
    assert.equal((await put({ text: '# B\n', summe: inhalt.summe, zeit: inhalt.zeit }, { origin: 'https://example.com' })).status, 403)
    assert.equal(fs.readFileSync(path.join(p, 'a.md'), 'utf-8'), '# A\n')
    const gut = await put({ text: '# B\n', summe: inhalt.summe, zeit: inhalt.zeit })
    assert.equal(gut.status, 200)
    const alt = await put({ text: '# C\n', summe: inhalt.summe, zeit: inhalt.zeit })
    assert.equal(alt.status, 409)
    assert.equal((await alt.json() as { grund: string }).grund, 'geaendert')
    assert.equal(fs.readFileSync(path.join(p, 'a.md'), 'utf-8'), '# B\n')
    assert.equal((await put({ text: '# C\n', summe: inhalt.summe, trotzdem: true })).status, 200)
    assert.equal((await fetch(`${api}/inhalt?pfad=.env`, { method: 'PUT', headers: kopf, body: JSON.stringify({ text: 'x', summe: '', trotzdem: true }) })).status, 403)
    assert.equal(fs.readFileSync(path.join(p, '.env'), 'utf-8'), 'GEHEIM=1')
    assert.equal((await fetch(`${api}/gibt-es-nicht`, { headers: kopf })).status, 404)

    // Zeigen (DB-05): Markdown und HTML öffnen wie bisher; jede andere Datei öffnet der Dateibrowser an der Zeile.
    const gezeigt: { artefakt?: string; datei?: string; ref?: string }[] = []
    deck.on('zeigen', (z: { artefakt?: string; datei?: string; ref?: string }) => gezeigt.push({ artefakt: z.artefakt, datei: z.datei, ref: z.ref }))
    const zeige = (...argv: string[]) => deck.befehl(['zeigen', ...argv], { projektPfad: p })
    await zeige('src/b.ts', '--ref', 'datei:src/b.ts:1')
    await zeige('src/b.ts')
    await zeige('a.md', '--ref', 'datei:a.md:1')
    await zeige('seite.html')
    await zeige('src/b.ts', '--ref', '7')
    await zeige('src')
    await zeige('dateien')
    assert.deepEqual(gezeigt, [
      { artefakt: 'dateien', datei: undefined, ref: 'datei:src/b.ts:1' },
      { artefakt: 'dateien', datei: undefined, ref: 'datei:src/b.ts' },
      { artefakt: undefined, datei: 'a.md', ref: 'datei:a.md:1' },
      { artefakt: undefined, datei: 'seite.html', ref: undefined },
      { artefakt: 'dateien', datei: undefined, ref: 'datei:src/b.ts:7' },
      { artefakt: 'dateien', datei: undefined, ref: 'datei:src' },
      { artefakt: 'dateien', datei: undefined, ref: undefined },
    ])
    assert.deepEqual(await zeige('.env'), { aus: 'Fehler: „.env“ ist weder Artefakt noch Datei im Projekt noch Adresse.', code: 1 })
  } finally {
    server.closeAllConnections()
    server.close()
    deck.stop()
    await tm.tmux(['kill-server']).catch(() => undefined)
  }
})

test('Anlegen: leere Datei oder Ordner, nichts wird überschrieben, Namen sind ein einzelner Eintrag', () => {
  const p = projekt('anlegen', { 'a.txt': 'eins', 'src/x.ts': 'x', '.coop/project.json': '{}' })
  assert.deepEqual(dt.anlegen(p, '', 'neu.md', 'datei'), { pfad: 'neu.md' })
  assert.equal(fs.readFileSync(path.join(p, 'neu.md'), 'utf-8'), '')
  assert.deepEqual(dt.anlegen(p, 'src', 'tief', 'ordner'), { pfad: 'src/tief' })
  assert.ok(fs.statSync(path.join(p, 'src/tief')).isDirectory())
  assert.equal(grund(() => dt.anlegen(p, '', 'a.txt', 'datei')), 'gibtEs')
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf-8'), 'eins')
  assert.deepEqual(dt.anlegen(p, '', 'a.txt', 'datei', { frei: true }), { pfad: 'a 2.txt' })
  assert.deepEqual(dt.anlegen(p, '', 'src', 'ordner', { frei: true }), { pfad: 'src 2' })
  for (const n of ['', '  ', '.', '..', 'a/b', 'a\\b', '../x', 'a\nb', 'x'.repeat(300)]) assert.equal(grund(() => dt.anlegen(p, '', n, 'datei')), 'name', JSON.stringify(n))
  assert.equal(grund(() => dt.anlegen(p, '', '.ssh', 'ordner')), 'geheim')
  assert.equal(grund(() => dt.anlegen(p, '.coop', 'x.json', 'datei')), 'verwaltung')
  assert.equal(grund(() => dt.anlegen(p, '.git', 'x', 'datei')), 'git')
  assert.equal(grund(() => dt.anlegen(p, 'a.txt', 'x', 'datei')), 'keinOrdner')
  assert.equal(grund(() => dt.anlegen(p, 'fehlt', 'x', 'datei')), 'fehlt')
  assert.equal(grund(() => dt.anlegen(p, '..', 'x', 'datei')), 'ausserhalb')
})

test('Verschieben und Umbenennen: nichts wird überschrieben, kein Ordner in sich selbst, Sperren gelten an beiden Enden', () => {
  const p = projekt('verschieben', { 'a.txt': 'eins', 'b.txt': 'zwei', 'src/x.ts': 'x', 'src/tief/y.ts': 'y', 'ziel/z.txt': 'z', '.coop/project.json': '{}', '.env': 'G=1', '.git/config': 'c' })
  assert.deepEqual(dt.verschieben(p, 'a.txt', '', 'c.txt'), { pfad: 'c.txt' })
  assert.equal(fs.readFileSync(path.join(p, 'c.txt'), 'utf-8'), 'eins')
  assert.ok(!fs.existsSync(path.join(p, 'a.txt')))
  assert.deepEqual(dt.verschieben(p, 'c.txt', 'ziel'), { pfad: 'ziel/c.txt' })
  assert.deepEqual(dt.verschieben(p, 'src', 'ziel'), { pfad: 'ziel/src' })
  assert.equal(fs.readFileSync(path.join(p, 'ziel/src/tief/y.ts'), 'utf-8'), 'y')
  assert.deepEqual(dt.verschieben(p, 'b.txt', ''), { pfad: 'b.txt' })
  assert.equal(grund(() => dt.verschieben(p, 'b.txt', 'ziel', 'z.txt')), 'gibtEs')
  assert.equal(fs.readFileSync(path.join(p, 'ziel/z.txt'), 'utf-8'), 'z')
  assert.equal(grund(() => dt.verschieben(p, 'ziel', 'ziel/src')), 'hinein')
  assert.equal(grund(() => dt.verschieben(p, 'ziel', 'ziel')), 'hinein')
  assert.equal(grund(() => dt.verschieben(p, 'fehlt.txt', 'ziel')), 'fehlt')
  assert.equal(grund(() => dt.verschieben(p, 'b.txt', '', 'x/y')), 'name')
  assert.equal(grund(() => dt.verschieben(p, 'b.txt', '', '.env.local')), 'geheim')
  assert.equal(grund(() => dt.verschieben(p, '.env', 'ziel')), 'geheim')
  assert.equal(grund(() => dt.verschieben(p, 'b.txt', '.coop')), 'verwaltung')
  assert.equal(grund(() => dt.verschieben(p, '.coop/project.json', '')), 'verwaltung')
  assert.equal(grund(() => dt.verschieben(p, 'b.txt', '.git/hooks')), 'git')
  assert.equal(grund(() => dt.verschieben(p, '.git', 'ziel')), 'git')
  assert.equal(grund(() => dt.verschieben(p, '', 'ziel')), 'name')
  // Was einzeln gesperrt ist, geht auch nicht huckepack im Ordner mit.
  fs.mkdirSync(path.join(p, 'paket/tief/.git'), { recursive: true })
  fs.mkdirSync(path.join(p, 'privat'))
  fs.writeFileSync(path.join(p, 'privat/id_rsa'), 'k')
  assert.equal(grund(() => dt.verschieben(p, 'paket', 'ziel')), 'enthaelt')
  assert.equal(grund(() => dt.verschieben(p, 'privat', '', 'offen')), 'enthaelt')
  // Ein relativer Verweis darf am neuen Ort nicht aus dem Projekt zeigen.
  fs.mkdirSync(path.join(p, 'tief/tiefer'), { recursive: true })
  fs.writeFileSync(path.join(path.dirname(p), 'verschieben-draussen.txt'), 'draussen')
  fs.writeFileSync(path.join(p, 'verschieben-draussen.txt'), 'drinnen')
  fs.symlinkSync('../verschieben-draussen.txt', path.join(p, 'tief/zeiger'))
  assert.equal(dt.lesen(p, 'tief/zeiger').text, 'drinnen')
  assert.equal(grund(() => dt.verschieben(p, 'tief/zeiger', '')), 'ausserhalb')
  assert.ok(fs.lstatSync(path.join(p, 'tief/zeiger')).isSymbolicLink())
  // Nur die Schreibweise ändern geht, auch wo das Dateisystem beide Namen für denselben hält.
  assert.deepEqual(dt.verschieben(p, 'b.txt', '', 'B.txt'), { pfad: 'B.txt' })
  assert.ok(fs.readdirSync(p).includes('B.txt'))
  // Ein Symlink wird als Symlink verschoben, sein Ziel bleibt liegen.
  fs.symlinkSync('B.txt', path.join(p, 'zeiger'))
  assert.deepEqual(dt.verschieben(p, 'zeiger', '', 'zeiger2'), { pfad: 'zeiger2' })
  assert.ok(fs.lstatSync(path.join(p, 'zeiger2')).isSymbolicLink())
  assert.equal(fs.readFileSync(path.join(p, 'B.txt'), 'utf-8'), 'zwei')
})

test('Löschen: nur in den Papierkorb, den das Programm nennt; ohne ihn gar nicht; nie Projektordner, `.git` oder `.coop`', async () => {
  const p = projekt('loeschen', { 'a.txt': 'eins', 'src/x.ts': 'x', '.coop/project.json': '{}', '.git/config': 'c', '.env': 'G=1' })
  const fehl = async (fn: () => Promise<unknown>) => { try { await fn() } catch (e) { return (e as { grund?: string }).grund ?? String(e) } return 'kein Fehler' }
  dt.papierkorbSetzen(null)
  assert.equal(await fehl(() => dt.loeschen(p, 'a.txt')), 'keinPapierkorb')
  assert.ok(fs.existsSync(path.join(p, 'a.txt')))
  const korb: string[] = []
  dt.papierkorbSetzen(async (pfad) => { korb.push(pfad); fs.rmSync(pfad, { recursive: true }) })
  try {
    assert.deepEqual(await dt.loeschen(p, 'a.txt'), { ok: true })
    assert.deepEqual(await dt.loeschen(p, 'src'), { ok: true })
    assert.deepEqual(korb.map((k) => path.basename(k)), ['a.txt', 'src'])
    for (const [ziel, g] of [['', 'name'], ['.git', 'git'], ['.git/config', 'git'], ['.coop', 'verwaltung'], ['.coop/project.json', 'verwaltung'], ['.env', 'geheim'], ['fehlt', 'fehlt'], ['../x', 'ausserhalb']]) assert.equal(await fehl(() => dt.loeschen(p, ziel)), g, ziel)
    fs.mkdirSync(path.join(p, 'paket/.git'), { recursive: true })
    fs.mkdirSync(path.join(p, 'privat'))
    fs.writeFileSync(path.join(p, 'privat/.env'), 'G=1')
    assert.equal(await fehl(() => dt.loeschen(p, 'paket')), 'enthaelt')
    assert.equal(await fehl(() => dt.loeschen(p, 'privat')), 'enthaelt')
    assert.equal(korb.length, 2)
    // Ein Symlink nach draußen: gelöscht wird nichts, schon gar nicht das Ziel.
    const draussen = path.join(path.dirname(p), 'loeschen-draussen.txt')
    fs.writeFileSync(draussen, 'bleibt')
    fs.symlinkSync(draussen, path.join(p, 'hinaus'))
    assert.equal(await fehl(() => dt.loeschen(p, 'hinaus')), 'ausserhalb')
    assert.equal(fs.readFileSync(draussen, 'utf-8'), 'bleibt')
  } finally { dt.papierkorbSetzen(null) }
})

test('Ablegen: Bytes als neue Datei, nie über Bestehendes, Ordner auf dem Weg entstehen, Sperren und Grenze gelten', () => {
  const p = projekt('ablegen', { 'bild.png': 'alt', '.coop/project.json': '{}' })
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255])
  assert.deepEqual(dt.ablegen(p, '', 'neu.png', bytes), { pfad: 'neu.png', name: 'neu.png' })
  assert.deepEqual(fs.readFileSync(path.join(p, 'neu.png')), bytes)
  assert.deepEqual(dt.ablegen(p, '', 'bild.png', bytes), { pfad: 'bild 2.png', name: 'bild 2.png' })
  assert.deepEqual(dt.ablegen(p, '', 'bild.png', bytes), { pfad: 'bild 3.png', name: 'bild 3.png' })
  assert.equal(fs.readFileSync(path.join(p, 'bild.png'), 'utf-8'), 'alt')
  assert.deepEqual(dt.ablegen(p, 'fotos/urlaub', 'a.jpg', bytes), { pfad: 'fotos/urlaub/a.jpg', name: 'a.jpg' })
  assert.equal(grund(() => dt.ablegen(p, '', '../a.png', bytes)), 'name')
  assert.equal(grund(() => dt.ablegen(p, '../x', 'a.png', bytes)), 'ausserhalb')
  assert.equal(grund(() => dt.ablegen(p, '', 'id_rsa', bytes)), 'geheim')
  assert.equal(grund(() => dt.ablegen(p, '.coop', 'a.png', bytes)), 'verwaltung')
  assert.equal(grund(() => dt.ablegen(p, '.git/hooks', 'pre-commit', bytes)), 'git')
  assert.equal(grund(() => dt.ablegen(p, 'bild.png', 'a.png', bytes)), 'keinOrdner')
  assert.equal(grund(() => dt.ablegen(p, '', 'gross.bin', Buffer.alloc(dt.GRENZEN.ablage + 1))), 'zuGross')
  assert.ok(!fs.existsSync(path.join(p, '.git')))
})

test('git: die Konfiguration des Projekts führt beim Auflisten nichts aus', () => {
  const p = projekt('git-boese', { 'a.txt': '1', '.gitignore': 'aus/\n', 'aus/x': '1' })
  git(p, 'init', '-q')
  const spur = path.join(p, 'ausgefuehrt')
  git(p, 'config', 'core.fsmonitor', `touch "${spur}"; false`)
  assert.deepEqual(dt.liste(p, '').eintraege.map((e) => e.name).sort(), ['.gitignore', 'a.txt'])
  dt.suche(p, 'a')
  assert.equal(fs.existsSync(spur), false)
})

test('Unabhängigkeit (DB-06): der Baustein hängt an nichts aus Prozess, Dokumenten, Läufer oder dem Rest des Kerns', () => {
  const quelle = fs.readFileSync(path.join(wurzel, 'src/core/dateien.ts'), 'utf-8')
  const importe = [...quelle.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]).sort()
  assert.deepEqual(importe, ['child_process', 'crypto', 'fs', 'http', 'path'])
  assert.doesNotMatch(quelle, /require\(|import\(/)
  const dir = path.join(wurzel, 'typen/dateien')
  for (const f of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, f), 'utf-8')
    assert.doesNotMatch(text, /prozess|\/lauf\b|dokumente\//i, f)
    // Die Seite lädt nichts aus dem Netz und keine Bibliothek außer denen des Decks.
    assert.doesNotMatch(text, /https?:\/\/(?!www\.w3\.org)/, f)
  }
  const seite = fs.readFileSync(path.join(dir, 'index.html'), 'utf-8')
  assert.deepEqual([...seite.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), ['/lib/texte.js', '/lib/coop.js', '/lib/marked.js', '/typ/dokument/bloecke.js', '/typ/dateien/einfaerben.js', '/typ/dateien/dateien.js'])
  // Die Liste zum Übernehmen in der Beschreibung nennt jede Datei des Bausteins.
  const doku = fs.readFileSync(path.join(wurzel, 'docs/dateibrowser.md'), 'utf-8')
  for (const f of ['src/core/dateien.ts', 'test/dateien.test.ts', 'typen/dokument/bloecke.js', ...fs.readdirSync(dir).map((n) => `typen/dateien/${n}`)]) assert.ok(doku.includes(f), `docs/dateibrowser.md nennt ${f} nicht`)
})

// --- Einfärber -------------------------------------------------------------

function einfaerber(): (text: string, sprache: string) => [string, string][][] {
  const ctx: { coopEinfaerben?: { zeilen: (text: string, sprache: string) => [string, string][][]; sprache: (name: string) => string } } = {}
  vm.runInNewContext(fs.readFileSync(path.join(wurzel, 'typen/dateien/einfaerben.js'), 'utf-8'), { window: ctx })
  return (text, sprache) => JSON.parse(JSON.stringify(ctx.coopEinfaerben!.zeilen(text, sprache)))
}
const klassen = (zeile: [string, string][]) => zeile.filter(([k]) => k).map(([k, t]) => `${k}:${t}`)

test('Einfärber: Kommentar, Zeichenkette, Zahl und Schlüsselwort in JS/TS, Python, JSON, Shell, CSS und HTML', () => {
  const f = einfaerber()
  assert.deepEqual(klassen(f('const a = "x // y" + 42 // Rest', 'js')[0]), ['w:const', 's:"x // y"', 'z:42', 'k:// Rest'])
  assert.deepEqual(klassen(f("def f(x):  # Kommentar mit 'Zeichen'", 'python')[0]), ['w:def', "k:# Kommentar mit 'Zeichen'"])
  assert.deepEqual(klassen(f('{ "a": [1.5e3, true, null, "b\\"c"] }', 'json')[0]), ['s:"a"', 'z:1.5e3', 'w:true', 'w:null', 's:"b\\"c"'])
  assert.deepEqual(klassen(f('if [ "$a" = 1 ]; then echo \'x\' # ende', 'shell')[0]), ['w:if', 's:"$a"', 'z:1', 'w:then', "s:'x'", 'k:# ende'])
  assert.deepEqual(klassen(f('@media (min-width: 600px) { a { color: red; } } /* k */', 'css')[0]), ['w:@media', 'z:600px', 'k:/* k */'])
  assert.deepEqual(klassen(f('<a href="x.html">Text 12</a> <!-- k -->', 'html')[0]), ['w:<a', 's:"x.html"', 'w:>', 'w:</a', 'w:>', 'k:<!-- k -->'])
  // Über Zeilen hinweg: Blockkommentar, Vorlagentext, dreifache Anführungszeichen.
  assert.deepEqual(f('a /* eins\nzwei */ b', 'ts').map(klassen), [['k:/* eins'], ['k:zwei */']])
  assert.deepEqual(f('x = `a\nb` + 1', 'ts').map(klassen), [['s:`a'], ['s:b`', 'z:1']])
  assert.deepEqual(f('"""Doku\nweiter"""\nx = 0x1F', 'python').map(klassen), [['s:"""Doku'], ['s:weiter"""'], ['z:0x1F']])
  // Zahlen in Namen sind keine Zahlen; eine offene Zeichenkette endet an der Zeile.
  assert.deepEqual(klassen(f('let a1 = b2c + 3', 'js')[0]), ['w:let', 'z:3'])
  assert.deepEqual(f("a = 'offen\nb = 1", 'js').map(klassen), [["s:'offen"], ['z:1']])
  // Nichts geht verloren: zusammengesetzt ergibt jede Zeile wieder den Text; eine unbekannte Sprache bleibt Text.
  const quelle = fs.readFileSync(path.join(wurzel, 'typen/dateien/dateien.js'), 'utf-8')
  assert.equal(f(quelle, 'js').map((z) => z.map(([, t]) => t).join('')).join('\n'), quelle)
  assert.deepEqual(f('eins 2 "drei"', 'text'), [[['', 'eins 2 "drei"']]])
})

test('Einfärber: die Endung bestimmt die Sprache', () => {
  const ctx: { coopEinfaerben?: { sprache: (name: string) => string } } = {}
  vm.runInNewContext(fs.readFileSync(path.join(wurzel, 'typen/dateien/einfaerben.js'), 'utf-8'), { window: ctx })
  const s = ctx.coopEinfaerben!.sprache
  assert.deepEqual(['a.ts', 'a.tsx', 'a.mjs', 'b.py', 'c.json', 'd.sh', '.zshrc', 'e.css', 'f.html', 'g.svg', 'h.md', 'i.txt', 'Makefile'].map((n) => s(n)),
    ['js', 'js', 'js', 'python', 'json', 'shell', 'shell', 'css', 'html', 'html', 'markdown', 'text', 'text'])
})

test('Dateibrowser und Inhaltsverzeichnis: ein Repository mit fehlendem Objekt lädt nichts nach und führt nichts aus', async () => {
  const inhalt = await import('../src/core/inhalt')
  const wurzel = fs.mkdtempSync(path.join(tmp, 'promisor-'))
  const spur = path.join(wurzel, '..', `${path.basename(wurzel)}.spur`)
  const g = (...a: string[]) => execFileSync('git', ['-C', wurzel, ...a], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  try {
    g('init', '-q')
    fs.mkdirSync(path.join(wurzel, 'unter'))
    fs.writeFileSync(path.join(wurzel, 'unter', '.gitignore'), 'geheim.txt\n')
    fs.writeFileSync(path.join(wurzel, 'unter', 'a.txt'), 'a')
    g('add', '-A')
    fs.writeFileSync(path.join(wurzel, 'unter', 'neu.txt'), 'neu')
    // Die Regeln stehen nur noch im Index, ihr Objekt fehlt: git wollte es beim „Remote“ holen.
    const oid = g('rev-parse', ':unter/.gitignore')
    g('update-index', '--skip-worktree', 'unter/.gitignore')
    fs.rmSync(path.join(wurzel, 'unter', '.gitignore'))
    fs.rmSync(path.join(wurzel, '.git', 'objects', oid.slice(0, 2), oid.slice(2)), { force: true })
    for (const [k, v] of [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.url', wurzel], ['remote.origin.promisor', 'true'],
      ['remote.origin.uploadpack', `touch "${spur}"; false`], ['protocol.file.allow', 'always'], ['protocol.allow', 'always']]) g('config', k, v)
    try { execFileSync('git', ['-C', wurzel, 'check-ignore', 'unter/neu.txt'], { stdio: 'ignore' }) } catch { /* erwartet */ }
    // Ohne Schutz greift der Angriff; sonst prüfte dieser Test nichts.
    assert.ok(fs.existsSync(spur), 'Versuchsaufbau')
    fs.rmSync(spur)
    dt.liste(wurzel, 'unter')
    dt.suche(wurzel, 'a')
    await inhalt.erzeugen(wurzel)
    assert.ok(!fs.existsSync(spur), 'ein Befehl aus der Konfiguration lief')
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
    fs.rmSync(spur, { force: true })
  }
})

test('Sperrliste: Dateibrowser und die älteren Dateiwege sperren dieselben Namen', async () => {
  const basis = await import('../src/core/basis')
  const zu = ['.env', '.env.local', '.envrc', '.prod.env', '.github.token', '.mein.secret.txt', '.live-armed', '.NETRC', '.npmrc', '.AWS/x', '.gnupg/x', '.ssh/config', 'id_ed25519', 'a/b/server.PEM', 'credentials.json', 'secrets', 'k.keystore', '.GIT/config', '.g‌it/config']
  const frei = ['umgebung.md', 'token.ts', 'secretariat.md', 'tokens.css', 'key.ts', '.gitignore', '.github/x.yml', 'prod.env.md']
  const p = projekt('sperrliste', Object.fromEntries(frei.map((f) => [f, 'x'])))
  for (const f of zu) {
    assert.equal(basis.istGesperrt(f), true, `Kern: ${f}`)
    assert.throws(() => dt.lesen(p, f), (e: { grund?: string }) => e.grund === 'geheim' || e.grund === 'git', `Dateibrowser: ${f}`)
  }
  for (const f of frei) { assert.equal(basis.istGesperrt(f), false, `Kern: ${f}`); dt.lesen(p, f) }
})

test('Zugangsdaten: anlegen geht, leer und nur für den Besitzer; geöffnet wird im Texteditor, nie im Deck', async () => {
  const p = projekt('zugang', { '.gitignore': 'secrets.yaml\nweg.txt\n', 'weg.txt': 'x', 'firmware/auge.yaml': 'a', '.ssh/config': 'x', '.git-nicht': '', '.coop/.env': 'x' })
  execFileSync('git', ['init', '-q', p])
  assert.deepEqual(dt.anlegen(p, 'firmware', 'secrets.yaml', 'datei'), { pfad: 'firmware/secrets.yaml' })
  const datei = path.join(p, 'firmware/secrets.yaml')
  assert.equal(fs.readFileSync(datei, 'utf-8'), '')
  if (process.platform !== 'win32') assert.equal(fs.statSync(datei).mode & 0o777, 0o600)
  // Was es gibt, bleibt. Ein zweiter Name („secrets 2.yaml“) wäre nicht mehr gesperrt und entsteht deshalb nicht.
  fs.writeFileSync(datei, 'GEHEIM=1')
  for (const frei of [false, true]) assert.equal(grund(() => dt.anlegen(p, 'firmware', 'secrets.yaml', 'datei', { frei })), 'gibtEs')
  // git ignoriert sie; im Baum steht sie trotzdem, sonst sieht man nicht, dass es sie gibt. Anderes Ignoriertes bleibt weg.
  const l = dt.liste(p, 'firmware')
  const e = l.eintraege.find((x) => x.name === 'secrets.yaml')!
  assert.equal(e.gesperrt, 'geheim'); assert.equal(e.ignoriert, true); assert.equal(l.verborgen, 0)
  assert.ok(!dt.liste(p, '').eintraege.some((x) => x.name === 'weg.txt'))
  // Der Inhalt bleibt auf jedem anderen Weg zu.
  assert.equal(grund(() => dt.lesen(p, 'firmware/secrets.yaml')), 'geheim')
  assert.equal(grund(() => dt.speichern(p, 'firmware/secrets.yaml', 'x', { summe: '', trotzdem: true })), 'geheim')
  assert.equal(grund(() => dt.ablegen(p, 'firmware', '.env', Buffer.from('x'))), 'geheim')

  const gross = async (rel: string) => { try { return await dt.extern(p, rel) } catch (f) { return (f as { grund?: string }).grund } }
  assert.equal(await gross('firmware/secrets.yaml'), 'keinEditor')
  const auf: string[] = []
  dt.editorSetzen(async (pfad) => { auf.push(pfad); return 'editor' })
  try {
    assert.deepEqual(await gross('firmware/secrets.yaml'), { ok: true, wo: 'editor' })
    assert.deepEqual(auf, [fs.realpathSync(datei)])
    fs.writeFileSync(path.join(p, 'laden.p12'), Buffer.from([1, 0, 2]))
    fs.symlinkSync('/etc/hosts', path.join(p, '.env'))
    for (const [rel, g] of [['laden.p12', 'keinText'], ['.env', 'ausserhalb'], ['../zugang/firmware/secrets.yaml', 'ausserhalb'], ['.git/config', 'git'], ['.coop/.env', 'verwaltung'], ['.ssh/config', 'geheim'], ['.ssh', 'keineDatei'], ['fehlt.key', 'fehlt']] as const) assert.equal(await gross(rel), g, rel)
    assert.equal(auf.length, 1)
  } finally { dt.editorSetzen(null) }
})

test('Im Dateimanager zeigen: Datei, Ordner und Zugangsdaten gehen, .git und Pfade außerhalb nicht', async () => {
  const p = projekt('zeigen', { 'a/b.txt': 'x', '.env': 'GEHEIM=1', '.git/config': 'x' })
  const z = async (rel: string) => { try { return await dt.zeigen(p, rel) } catch (f) { return (f as { grund?: string }).grund } }
  assert.equal(await z('a/b.txt'), 'keinDateimanager')
  const auf: string[] = []
  dt.zeigerSetzen(async (pfad) => { auf.push(pfad) })
  try {
    for (const rel of ['a/b.txt', 'a', '.env']) assert.deepEqual(await z(rel), { ok: true }, rel)
    assert.deepEqual(auf, ['a/b.txt', 'a', '.env'].map((r) => fs.realpathSync(path.join(p, r))))
    for (const [rel, g] of [['.git/config', 'git'], ['../x', 'ausserhalb'], ['fehlt.txt', 'fehlt']] as const) assert.equal(await z(rel), g, rel)
    assert.equal(auf.length, 3)
    // Ohne Fenster scheitert der Ruf: das ist ein Grund, kein Absturz.
    dt.zeigerSetzen(async () => { throw new Error('kein Fenster') })
    assert.equal(await z('a/b.txt'), 'keinDateimanager')
  } finally { dt.zeigerSetzen(null) }
})
