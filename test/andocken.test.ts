/** R-81: Artefaktbereich als eigenes Fenster. Hier die Rechnung des magnetischen Andockens, ohne Fenster. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abstand, andockSeite, angedockt, aufteilen, aufBildschirm, hauptAngelegt, hauptNachArt, nachBewegung, rechteckAus, vereint, MIN_HAUPT, SCHWELLE, type Rechteck } from '../src/core/andocken'
import { artefaktLageAus } from '../src/core/oberflaeche'

const haupt: Rechteck = { x: 100, y: 50, width: 900, height: 800 }

test('Andockseite: Kante nah genug und entlang der Kante überdeckt', () => {
  // Rechts daneben, 12 px Luft: rastet ein.
  assert.equal(andockSeite(haupt, { x: 1012, y: 80, width: 600, height: 700 }), 'rechts')
  // Schon ein Stück über der Kante: zählt genauso.
  assert.equal(andockSeite(haupt, { x: 990, y: 80, width: 600, height: 700 }), 'rechts')
  // Weiter weg als die Schwelle: nichts.
  assert.equal(andockSeite(haupt, { x: 1000 + SCHWELLE + 1, y: 80, width: 600, height: 700 }), null)
  // Nah an der Kante, aber ganz darunter: die Fenster berühren sich nicht entlang der Kante.
  assert.equal(andockSeite(haupt, { x: 1005, y: 900, width: 600, height: 700 }), null)
  // Links, unten und oben.
  assert.equal(andockSeite(haupt, { x: -495, y: 60, width: 600, height: 700 }), 'links')
  assert.equal(andockSeite(haupt, { x: 150, y: 860, width: 700, height: 300 }), 'unten')
  assert.equal(andockSeite(haupt, { x: 150, y: -255, width: 700, height: 300 }), 'oben')
})

test('Andockseite: an der Ecke, ohne Überdeckung entlang der Kante, rastet nichts ein', () => {
  assert.equal(andockSeite(haupt, { x: 1010, y: 845, width: 400, height: 400 }), null)
  assert.equal(andockSeite({ x: 0, y: 0, width: 500, height: 500 }, { x: 440, y: 505, width: 400, height: 400 }), 'unten')
})

test('Angedockt: Höhe und Oberkante des Hauptfensters, eigene Breite', () => {
  const art = { x: 1010, y: 120, width: 640, height: 500 }
  assert.deepEqual(angedockt(haupt, art, 'rechts'), { x: 1000, y: 50, width: 640, height: 800 })
  assert.deepEqual(angedockt(haupt, art, 'links'), { x: -540, y: 50, width: 640, height: 800 })
  assert.deepEqual(angedockt(haupt, art, 'unten'), { x: 100, y: 850, width: 900, height: 500 })
  assert.deepEqual(angedockt(haupt, art, 'oben'), { x: 100, y: -450, width: 900, height: 500 })
})

test('Hauptfenster rückt an, Größe bleibt', () => {
  const art = { x: 1200, y: 50, width: 600, height: 800 }
  assert.deepEqual(hauptAngelegt(haupt, art, 'rechts'), { ...haupt, x: 300 })
  assert.deepEqual(hauptAngelegt(haupt, { x: -600, y: 0, width: 650, height: 800 }, 'links'), { ...haupt, x: 50 })
})

test('Größe des angedockten Artefaktfensters: das Hauptfenster folgt wie ein Teiler, nie unter sein Mindestmaß', () => {
  // Innere Kante 100 px nach links gezogen: das Hauptfenster wird schmaler.
  assert.deepEqual(hauptNachArt(haupt, { x: 900, y: 50, width: 700, height: 800 }, 'rechts'), { x: 100, y: 50, width: 800, height: 800 })
  // Höher gezogen: das Hauptfenster geht mit.
  assert.deepEqual(hauptNachArt(haupt, { x: 1000, y: 20, width: 600, height: 900 }, 'rechts'), { x: 100, y: 20, width: 900, height: 900 })
  // Zu weit: das Mindestmaß gilt.
  assert.equal(hauptNachArt(haupt, { x: 200, y: 50, width: 1400, height: 800 }, 'rechts').width, MIN_HAUPT.width)
  // Links angedockt: die rechte Kante des Hauptfensters bleibt.
  const l = hauptNachArt(haupt, { x: -400, y: 50, width: 600, height: 800 }, 'links')
  assert.equal(l.x + l.width, 1000)
  assert.equal(l.x, 200)
})

test('Lösen: Hauptfenster so breit wie links vom Bereich, das Artefaktfenster genau daneben', () => {
  const { haupt: h, art } = aufteilen({ x: 0, y: 30, width: 1560, height: 980 }, 0, 860)
  assert.deepEqual(h, { x: 0, y: 30, width: 860, height: 980 })
  assert.deepEqual(art, { x: 860, y: 30, width: 700, height: 980 })
  // Mit Fensterrahmen (Linux): der Inhalt beginnt 4 px weiter rechts.
  assert.equal(aufteilen({ x: 0, y: 0, width: 1560, height: 980 }, 4, 860).haupt.width, 864)
  // Zu schmal für beides: das Hauptfenster behält sein Mindestmaß.
  const eng = aufteilen({ x: 0, y: 0, width: 1000, height: 700 }, 0, 300)
  assert.equal(eng.haupt.width, MIN_HAUPT.width)
  assert.ok(eng.art.width >= 360)
  assert.equal(eng.art.x, MIN_HAUPT.width)
})

test('Zurückholen: das Hauptfenster nimmt die Fläche beider ein', () => {
  assert.deepEqual(vereint({ x: 0, y: 30, width: 860, height: 980 }, { x: 860, y: 30, width: 700, height: 980 }), { x: 0, y: 30, width: 1560, height: 980 })
})

test('Nach dem Neustart: eine Lage außerhalb aller Bildschirme kommt auf den Hauptbildschirm', () => {
  const flaechen = [{ x: 0, y: 25, width: 1512, height: 920 }, { x: 1512, y: 0, width: 2560, height: 1415 }]
  // Auf dem zweiten Bildschirm: bleibt.
  const zweiter = { x: 2000, y: 100, width: 800, height: 900 }
  assert.deepEqual(aufBildschirm(zweiter, flaechen), zweiter)
  // Zweiter Bildschirm abgezogen: auf den ersten, in seine Grenzen.
  const r = aufBildschirm(zweiter, flaechen.slice(0, 1))
  assert.ok(r.x >= 0 && r.x + r.width <= 1512)
  assert.ok(r.y >= 25 && r.y + r.height <= 945)
  assert.equal(r.width, 800)
  // Größer als der Bildschirm: wird kleiner.
  assert.equal(aufBildschirm({ x: 5000, y: 0, width: 3000, height: 2000 }, flaechen.slice(0, 1)).width, 1512)
})

test('Bewegen angedockt: das Hauptfenster nimmt das Artefaktfenster mit', () => {
  const art = { x: 1000, y: 50, width: 600, height: 800 }
  const f = nachBewegung({ kopplung: { zustand: 'angedockt', seite: 'rechts' }, wer: 'haupt', was: 'lage', ende: false, haupt: { ...haupt, x: 300, y: 90 }, art })
  assert.deepEqual(f.art, { x: 1200, y: 90, width: 600, height: 800 })
  assert.equal(f.haupt, undefined)
  // Auch wenn das Hauptfenster höher wird.
  const g = nachBewegung({ kopplung: { zustand: 'angedockt', seite: 'rechts' }, wer: 'haupt', was: 'groesse', ende: true, haupt: { ...haupt, height: 600 }, art })
  assert.equal(g.art!.height, 600)
})

test('Bewegen angedockt: das Artefaktfenster wegziehen löst es, ein Stück weniger rastet wieder ein', () => {
  const k = { zustand: 'angedockt' as const, seite: 'rechts' as const }
  const weit = nachBewegung({ kopplung: k, wer: 'art', was: 'lage', ende: false, haupt, art: { x: 1100, y: 50, width: 600, height: 800 } })
  assert.deepEqual(weit.kopplung, { zustand: 'geloest' })
  assert.equal(weit.art, undefined)
  const nah = nachBewegung({ kopplung: k, wer: 'art', was: 'lage', ende: true, haupt, art: { x: 1010, y: 58, width: 600, height: 800 } })
  assert.deepEqual(nah.kopplung, k)
  assert.deepEqual(nah.art, { x: 1000, y: 50, width: 600, height: 800 })
  // Während des Ziehens innerhalb der Schwelle: nichts setzen, sonst kämpft es gegen die Maus.
  assert.equal(nachBewegung({ kopplung: k, wer: 'art', was: 'lage', ende: false, haupt, art: { x: 1010, y: 58, width: 600, height: 800 } }).art, undefined)
})

test('Bewegen angedockt: Größe des Artefaktfensters ändern zieht das Hauptfenster mit', () => {
  const f = nachBewegung({ kopplung: { zustand: 'angedockt', seite: 'rechts' }, wer: 'art', was: 'groesse', ende: false, haupt, art: { x: 950, y: 50, width: 650, height: 800 } })
  assert.equal(f.haupt!.width, 850)
  assert.deepEqual(f.art, { x: 950, y: 50, width: 650, height: 800 })
  assert.equal(f.kopplung.zustand, 'angedockt')
})

test('Bewegen gelöst: erst am Ende rastet ein, wer gezogen hat, rückt heran', () => {
  const geloest = { zustand: 'geloest' as const }
  const art = { x: 1015, y: 200, width: 600, height: 500 }
  // Während des Ziehens: nichts.
  assert.deepEqual(nachBewegung({ kopplung: geloest, wer: 'art', was: 'lage', ende: false, haupt, art }), { kopplung: geloest })
  // Artefaktfenster losgelassen: es rückt an und übernimmt Höhe und Oberkante.
  const a = nachBewegung({ kopplung: geloest, wer: 'art', was: 'lage', ende: true, haupt, art })
  assert.deepEqual(a.kopplung, { zustand: 'angedockt', seite: 'rechts' })
  assert.deepEqual(a.art, { x: 1000, y: 50, width: 600, height: 800 })
  assert.equal(a.haupt, undefined)
  // Hauptfenster losgelassen: es rückt an, das Artefaktfenster übernimmt seine Höhe.
  const h = nachBewegung({ kopplung: geloest, wer: 'haupt', was: 'lage', ende: true, haupt, art })
  assert.deepEqual(h.haupt, { ...haupt, x: 115 })
  assert.deepEqual(h.art, { x: 1015, y: 50, width: 600, height: 800 })
  // Weit weg: bleibt gelöst, nichts wird gesetzt.
  assert.deepEqual(nachBewegung({ kopplung: geloest, wer: 'art', was: 'lage', ende: true, haupt, art: { ...art, x: 1200 } }), { kopplung: geloest })
})

test('Bewegen gelöst: Kante des Artefaktfensters an das Hauptfenster gezogen, die äußere Kante bleibt', () => {
  const f = nachBewegung({ kopplung: { zustand: 'geloest' }, wer: 'art', was: 'groesse', ende: true, haupt, art: { x: 1012, y: 50, width: 588, height: 800 } })
  assert.deepEqual(f.art, { x: 1000, y: 50, width: 600, height: 800 })
})

test('Rechteck und gemerkte Lage aus der Datei: Unpassendes fällt weg', () => {
  assert.deepEqual(rechteckAus({ x: 1.4, y: 2, width: 300, height: 200 }), { x: 1, y: 2, width: 300, height: 200 })
  assert.equal(rechteckAus({ x: 1, y: 2, width: 0, height: 200 }), null)
  assert.equal(rechteckAus({ x: '1', y: 2, width: 10, height: 200 }), null)
  assert.equal(rechteckAus(null), null)
  assert.deepEqual(artefaktLageAus({ zustand: 'angedockt', seite: 'rechts', x: 10, y: 20, width: 600, height: 700 }), { zustand: 'angedockt', seite: 'rechts', x: 10, y: 20, width: 600, height: 700 })
  // Angedockt ohne Seite gilt als gelöst; ohne Lage als eingebettet.
  assert.deepEqual(artefaktLageAus({ zustand: 'angedockt', x: 10, y: 20, width: 600, height: 700 }), { zustand: 'geloest', x: 10, y: 20, width: 600, height: 700 })
  assert.deepEqual(artefaktLageAus({ zustand: 'geloest' }), { zustand: 'eingebettet' })
  assert.deepEqual(artefaktLageAus({ zustand: 'quer', x: 1, y: 1, width: 400, height: 400 }), { zustand: 'eingebettet', x: 1, y: 1, width: 400, height: 400 })
  assert.equal(artefaktLageAus(undefined), undefined)
})

test('Gelöst rastet nur ein, wer sich genähert hat: direkt nach dem Lösen tut sich nichts', () => {
  const geloest = { zustand: 'geloest' as const }
  const art = { x: 1000, y: 50, width: 600, height: 800 }
  assert.equal(abstand(haupt, art), 0)
  assert.equal(abstand(haupt, { ...art, x: 1030 }), 30)
  assert.equal(abstand(haupt, { ...art, y: 900 }), 50)
  // Aneinander nach dem Lösen, das Hauptfenster nur niedriger gemacht: kein Einrasten.
  const niedriger = { ...haupt, height: 600 }
  assert.deepEqual(nachBewegung({ kopplung: geloest, wer: 'haupt', was: 'groesse', ende: true, haupt: niedriger, art, vorher: { haupt, art } }), { kopplung: geloest })
  // Das Artefaktfenster ein Stück weggezogen: kein Einrasten, es bleibt, wo es ist.
  const weg = { ...art, x: 1012 }
  assert.deepEqual(nachBewegung({ kopplung: geloest, wer: 'art', was: 'lage', ende: true, haupt, art: weg, vorher: { haupt, art } }), { kopplung: geloest })
  // Von dort wieder herangezogen: rastet ein.
  const zurueck = nachBewegung({ kopplung: geloest, wer: 'art', was: 'lage', ende: true, haupt, art: { ...art, x: 1005 }, vorher: { haupt, art: weg } })
  assert.deepEqual(zurueck.kopplung, { zustand: 'angedockt', seite: 'rechts' })
  assert.deepEqual(zurueck.art, art)
})
