// `.coop/project.json` auf zwei Rechnern mit abgeglichenem Ordner, ohne festgelegte Heimat: zwei Register (je Rechner
// eines) und zwei Ordner, zwischen denen der Test die Datei kopiert wie der Abgleich. Belegt wird: Die Kennung in der
// Datei gilt; kein Kern überschreibt eine vorhandene, und geschrieben wird nur, wenn sich der Inhalt ändert.
process.env.COOP_DECK_SPRACHE = 'de'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-projektdatei-')))
process.env.COOP_DECK_HOME = path.join(tmp, 'home')
process.env.COOP_DECK_SOCKET = `coopdeck-projektdatei-${process.pid}`

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

test('Projektdatei auf zwei Rechnern: die Kennung der Datei gilt, keiner überschreibt sie, nichts wird ohne Änderung geschrieben', async () => {
  const pr = await import('../src/core/projekte')
  const ordnerA = path.join(tmp, 'a', 'Projekt')
  const ordnerB = path.join(tmp, 'b', 'Projekt')
  for (const o of [ordnerA, ordnerB]) {
    fs.mkdirSync(path.join(o, '.coop'), { recursive: true })
    fs.writeFileSync(path.join(o, '.coop', 'project.json'), JSON.stringify({ format: 1, dienste: [] }))
  }
  const datei = (o: string) => path.join(o, '.coop', 'project.json')
  const lies = (o: string) => JSON.parse(fs.readFileSync(datei(o), 'utf-8')) as { id?: string; name?: string; meta?: unknown }
  /** Der Abgleich: die Datei kommt unverändert auf den anderen Rechner. */
  const abgleich = (von: string, nach: string) => fs.copyFileSync(datei(von), datei(nach))
  const stand = (o: string) => `${fs.statSync(datei(o)).mtimeMs} ${fs.readFileSync(datei(o), 'utf-8')}`

  // Beide Rechner kannten das Projekt, bevor eine Kennung in der Datei stand: im Register die Kennung aus dem Pfad.
  const A = new pr.Projekte(path.join(tmp, 'register-a.json'))
  const B = new pr.Projekte(path.join(tmp, 'register-b.json'))
  const pa = A.hinzufuegen(ordnerA)!
  const pb = B.hinzufuegen(ordnerB)!
  assert.notEqual(pa.id, pb.id)

  // A öffnet zuerst und schreibt die Kennung, weil die Datei keine trägt.
  A.kennungFestschreiben(A.get(pa.id)!)
  assert.equal(lies(ordnerA).id, pa.id)
  abgleich(ordnerA, ordnerB)

  // B öffnet: die Datei gilt, B schreibt nichts und kennt das Projekt unter dieser Kennung.
  let vorher = stand(ordnerB)
  B.kennungFestschreiben(B.get(pb.id)!)
  assert.equal(stand(ordnerB), vorher, 'Öffnen schreibt nichts')
  assert.equal(B.get(pb.id)!.kennung, pa.id)

  // Speichern ohne Änderung (Projektdialog, `coop einstellung`): kein Schreiben, auch keine Angaben mit Vorgabewerten.
  B.umbenennen(pb.id, 'Projekt')
  B.metaSetzen(pb.id, { veroeffentlichung: 'privat', grundregel: true })
  assert.equal(stand(ordnerB), vorher, 'nichts geändert, nichts geschrieben')
  assert.equal(lies(ordnerB).meta, undefined)

  // B ändert etwas: geschrieben wird, die Kennung bleibt die aus der Datei.
  B.umbenennen(pb.id, 'Gemeinsam')
  assert.deepEqual([lies(ordnerB).id, lies(ordnerB).name], [pa.id, 'Gemeinsam'])
  abgleich(ordnerB, ordnerA)
  vorher = stand(ordnerA)
  A.kennungFestschreiben(A.get(pa.id)!)
  A.umbenennen(pa.id, 'Gemeinsam')
  assert.equal(stand(ordnerA), vorher)
  A.metaSetzen(pa.id, { veroeffentlichung: 'vorbereitet', lizenz: 'MIT', grundregel: true })
  assert.equal(lies(ordnerA).id, pa.id)
  abgleich(ordnerA, ordnerB)
  B.umbenennen(pb.id, 'Gemeinsam 2')
  assert.equal(lies(ordnerB).id, pa.id, 'kein Ping-Pong der Kennung')

  // Eine andere Kennung kommt in die Datei (gleichzeitig geschrieben, der andere Rechner hat gewonnen): B übernimmt sie.
  const d = lies(ordnerB)
  fs.writeFileSync(datei(ordnerB), JSON.stringify({ ...d, id: 'andere-1234' }, null, 2) + '\n')
  vorher = stand(ordnerB)
  B.kennungFestschreiben(B.get(pb.id)!)
  assert.equal(stand(ordnerB), vorher)
  B.umbenennen(pb.id, 'Gemeinsam 3')
  assert.equal(lies(ordnerB).id, 'andere-1234')

  // Fehlt die Kennung (ältere Fassung der Datei kam zurück), schreibt B die, die es sich gemerkt hat, keine neue.
  fs.writeFileSync(datei(ordnerB), JSON.stringify({ format: 1, name: 'Gemeinsam 3', dienste: [] }))
  B.kennungFestschreiben(B.get(pb.id)!)
  assert.equal(lies(ordnerB).id, 'andere-1234')
})

test('Dateien unter .coop/: als gesehen oder zugestellt markieren schreibt nur, wenn es das noch nicht war', async () => {
  const pk = await import('../src/core/protokoll')
  const o = path.join(tmp, 'markieren')
  fs.mkdirSync(path.join(o, '.coop'), { recursive: true })
  const h = pk.hinweisAnlegen(o, { von: 'extern', text: 'Hinweis' })
  const hd = path.join(o, '.coop', 'hinweise', `${h.id}.json`)
  pk.hinweisGesehen(o, h.id)
  const st = fs.statSync(hd).mtimeMs
  pk.hinweisGesehen(o, h.id)
  assert.equal(fs.statSync(hd).mtimeMs, st, 'Hinweis schon gesehen')
  const { r, json } = pk.rueckmeldungAnlegen(o, { artefakt: 'x', url: '', ansicht: { breite: 1, hoehe: 1, scrollY: 0 }, notiz: 'n', marken: [] } as unknown as Parameters<typeof pk.rueckmeldungAnlegen>[1])
  pk.rueckmeldungAendern(o, r.id, { status: 'zugestellt' })
  const sr = fs.statSync(json).mtimeMs
  pk.rueckmeldungAendern(o, r.id, { status: 'zugestellt' })
  assert.equal(fs.statSync(json).mtimeMs, sr, 'Rückmeldung schon zugestellt')
})
