// Gestaltung nach NeonCipher (V6, R-37): Kontrast der Paare, die das Deck benutzt, und keine eigenen Farben.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'

const wurzel = path.join(__dirname, '..')
const tokens = JSON.parse(fs.readFileSync(path.join(wurzel, 'typen/_lib/neoncipher/tokens.json'), 'utf-8')) as {
  color: { themes: { id: string }[]; tokens: { name: string; value: string | Record<string, string> }[] }
}

function wert(name: string, thema: string, tiefe = 0): string {
  const t = tokens.color.tokens.find((x) => x.name === name)
  assert.ok(t, `Token ${name} fehlt`)
  const v = typeof t.value === 'string' ? t.value : t.value[thema]
  const ref = /^\{([\w-]+)\}$/.exec(v)
  return ref && tiefe < 8 ? wert(ref[1], thema, tiefe + 1) : v
}

function leuchte(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  assert.ok(m, `kein deckender Farbwert: ${hex}`)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const kontrast = (a: string, b: string) => { const [x, y] = [leuchte(a), leuchte(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

test('NeonCipher: jeder Text, den das Deck setzt, hält 4.5:1 auf seiner Fläche, in jedem Theme (night, dusk, ember, scuba, scuba-day, day)', () => {
  // Schriftfarbe → Flächen, auf denen das Deck sie benutzt (Brücke in typen/_lib/deck-farben.css).
  const paare: [string, string[]][] = [
    ['ink', ['ground', 'surface', 'surface-raised', 'well', 'surface-overlay', 'cyan-wash']],
    ['ink-muted', ['ground', 'surface', 'surface-raised', 'well']],
    ['cyan-ink', ['ground', 'surface', 'well']],
    ['magenta-ink', ['ground', 'surface']],
    ['warning-ink', ['ground', 'surface']],
    ['danger-ink', ['ground', 'surface']],
    ['success-ink', ['ground', 'surface']],
    ['on-neon', ['cyan', 'magenta', 'warning', 'danger', 'success']],
  ]
  const zuWenig: string[] = []
  for (const { id } of tokens.color.themes) {
    for (const [schrift, flaechen] of paare) {
      for (const f of flaechen) {
        const k = kontrast(wert(schrift, id), wert(f, id))
        if (k < 4.5) zuWenig.push(`${id}: ${schrift} auf ${f} ${k.toFixed(2)}:1`)
      }
    }
  }
  assert.deepEqual(zuWenig, [])
})

test('NeonCipher: Deck, Typseiten und Handyseite setzen keine eigenen Farben und laden keine alten Schriften', () => {
  const dateien = ['src/ui/stil.css', 'mobil/stil.css', 'typen/_lib/deck-bausteine.css', ...fs.readdirSync(path.join(wurzel, 'typen'))
    .flatMap((d) => (d === '_lib' ? ['_lib/basis.css'] : fs.existsSync(path.join(wurzel, 'typen', d)) && fs.statSync(path.join(wurzel, 'typen', d)).isDirectory() ? fs.readdirSync(path.join(wurzel, 'typen', d)).filter((f) => f.endsWith('.css')).map((f) => `${d}/${f}`) : []))
    .map((f) => `typen/${f}`)]
  const funde: string[] = []
  for (const f of dateien) {
    fs.readFileSync(path.join(wurzel, f), 'utf-8').split('\n').forEach((z, i) => {
      if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(z.replace(/\/\*.*?\*\//g, ''))) funde.push(`${f}:${i + 1} Farbwert`)
      if (/Pixelify|Atkinson/.test(z)) funde.push(`${f}:${i + 1} alte Schrift`)
      if (/url\(\s*['"]?https?:/.test(z)) funde.push(`${f}:${i + 1} Netz`)
    })
  }
  assert.deepEqual(funde, [])
  // Die Schriften liegen mit Lizenz im Repository.
  const fonts = fs.readdirSync(path.join(wurzel, 'typen/_lib/neoncipher/fonts'))
  assert.ok(['ChakraPetch-Bold.ttf', 'IBMPlexSans-Variable.ttf', 'JetBrainsMono-Variable.ttf'].every((f) => fonts.includes(f)))
  assert.equal(fs.readdirSync(path.join(wurzel, 'typen/_lib/neoncipher/licenses')).filter((f) => f.startsWith('OFL')).length, 3)
})

// --- BlueCollar und die farbsichere Terminalpalette (R-54) ---------------------------------------
import * as th from '../src/core/thema'

/** Die Tokens eines Themas, wie der Browser sie sieht: alle Blöcke, deren Wähler passt, in der Reihenfolge der Dateien. */
function themaTokens(id: string): (name: string) => string {
  const css = ['typen/_lib/neoncipher/tokens.css', 'typen/_lib/bluecollar.css', 'typen/_lib/deck-farben.css']
    .map((f) => fs.readFileSync(path.join(wurzel, f), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n')
  const werte: Record<string, string> = {}
  for (const [, waehler, rumpf] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const passt = waehler.split(',').map((w) => w.trim()).some((w) => {
      if (w === ':root') return true
      const m = /^\[data-theme(\^?)=["']([\w-]+)["']\]$/.exec(w)
      return !!m && (m[1] ? id.startsWith(m[2]) : id === m[2])
    })
    if (passt) for (const [, n, v] of rumpf.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) werte[n] = v.trim()
  }
  const lies = (name: string, tiefe = 0): string => {
    const v = werte[name] ?? ''
    const ref = /^var\(--([\w-]+)\)$/.exec(v)
    return ref && tiefe < 8 ? lies(ref[1], tiefe + 1) : v
  }
  return lies
}

// Simulation von Rot-Grün-Schwäche: Matrizen für vollständige Protanopie und Deuteranopie aus G. M. Machado,
// M. M. Oliveira, L. A. F. Fernandes, „A Physiologically-based Model for Simulation of Color Vision Deficiency“,
// IEEE TVCG 15(6), 2009. Sie gelten in linearem RGB.
const PROTANOPIE = [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
const DEUTERANOPIE = [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]
const linear = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
const simuliert = (rgb: number[], m: number[][]) => m.map((z) => Math.min(1, Math.max(0, z[0] * rgb[0] + z[1] * rgb[1] + z[2] * rgb[2])))
function lab([r, g, b]: number[]): number[] {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** Farbabstand ΔE (CIE 1976), ohne oder mit simulierter Sehschwäche. */
function abstand(a: string, b: string, m?: number[][]): number {
  const [p, q] = [a, b].map((h) => lab(m ? simuliert(linear(h), m) : linear(h)))
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

const BC = ['bc-night', 'bc-day']
const FLAECHEN = ['ground', 'surface', 'surface-raised', 'surface-overlay', 'well', 'cyan-wash', 'success-wash', 'warning-wash', 'danger-wash']

test('BlueCollar: jeder Text hält auf jeder Fläche 7:1, Schrift auf Füllungen auch, in bc-night und bc-day', () => {
  const zuWenig: string[] = []
  for (const id of BC) {
    const v = themaTokens(id)
    for (const s of ['ink', 'ink-muted', 'ink-faint', 'cyan-ink', 'magenta-ink', 'success-ink', 'warning-ink', 'danger-ink']) for (const f of FLAECHEN) {
      const k = kontrast(v(s), v(f))
      if (k < 7) zuWenig.push(`${id}: ${s} auf ${f} ${k.toFixed(2)}:1`)
    }
    for (const f of ['cyan', 'magenta', 'success', 'warning', 'danger']) {
      const k = kontrast(v('on-neon'), v(f))
      if (k < 7) zuWenig.push(`${id}: on-neon auf ${f} ${k.toFixed(2)}:1`)
    }
  }
  assert.deepEqual(zuWenig, [])
})

test('BlueCollar: Rahmen von Bedienelementen, Fokus und Statusfarben halten 3:1 auf jedem Grund', () => {
  const zuWenig: string[] = []
  for (const id of BC) {
    const v = themaTokens(id)
    for (const g of ['line-strong', 'cyan', 'focus', 'success', 'warning', 'danger']) for (const f of ['ground', 'surface', 'surface-raised', 'surface-overlay', 'well']) {
      const k = kontrast(v(g), v(f))
      if (k < 3) zuWenig.push(`${id}: ${g} auf ${f} ${k.toFixed(2)}:1`)
    }
  }
  assert.deepEqual(zuWenig, [])
})

test('BlueCollar: die Zierde von NeonCipher ist abgestellt, und jedes Token von NeonCipher hat einen Wert', () => {
  const neon = [...fs.readFileSync(path.join(wurzel, 'typen/_lib/neoncipher/tokens.css'), 'utf-8').matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1])
  for (const id of BC) {
    const v = themaTokens(id)
    for (const n of new Set(neon)) assert.ok(v(n), `${id}: --${n} ohne Wert`)
    for (const n of ['cut-sm', 'cut-md', 'cut-lg', 'depth']) assert.equal(v(n), '0px', `${id}: ${n}`)
    for (const n of ['shine', 'misprint', 'cyan-glow', 'magenta-glow']) assert.equal(v(n), 'transparent', `${id}: ${n}`)
    assert.equal(v('stroke-md'), '1px')
    // Eine Akzentfarbe: was bei NeonCipher Magenta ist, ist hier dieselbe Farbe wie Cyan. Eine Textschrift.
    assert.equal(v('magenta'), v('cyan'))
    assert.equal(v('magenta-ink'), v('cyan-ink'))
    assert.equal(v('font-display'), v('font-text'))
  }
  // Die Farbwerte stehen nur in bluecollar.css; die Formen dazu setzen keine Farbe (der Test oben liest beide Stile mit).
  const formen = fs.readFileSync(path.join(wurzel, 'typen/_lib/deck-bausteine.css'), 'utf-8')
  assert.match(formen, /html\[data-theme\^='bc-'\] \*[^{]*\{\s*text-transform: none !important; letter-spacing: 0 !important; clip-path: none !important;/)
})

test('Terminal: alle 16 Farben halten 4.5:1 auf dem Terminalgrund, in jedem Thema und in beiden Paletten', () => {
  const zuWenig: string[] = []
  for (const id of th.THEMA_IDS) for (const palette of ['standard', 'farbsicher'] as const) {
    const v = themaTokens(id)
    const f = th.terminalFarben(id, palette, v)
    assert.deepEqual(Object.keys(f), [...th.ANSI_NAMEN])
    for (const [n, farbe] of Object.entries(f)) {
      // Schwarz ist bei NeonCipher eine Fläche (für Balken und Hintergründe der CLIs), kein Text: dort gilt 4.5:1 nicht.
      if (n === 'black' && !id.startsWith('bc-')) continue
      const k = kontrast(farbe, v('well'))
      if (k < 4.5) zuWenig.push(`${id} ${palette}: ${n} ${farbe} ${k.toFixed(2)}:1`)
    }
  }
  assert.deepEqual(zuWenig, [])
})

test('Terminal farbsicher: Rot und Grün bleiben bei Protanopie und Deuteranopie unterscheidbar, in jedem Thema', () => {
  // Schwelle wie im Local Deck: ΔE 30, gut das Doppelte dessen, was dessen Standardpalette nach der Simulation erreicht.
  const SCHWELLE = 30
  for (const id of th.THEMA_IDS) {
    const v = themaTokens(id)
    const f = th.terminalFarben(id, 'farbsicher', v)
    for (const [a, b] of [['red', 'green'], ['bright-red', 'bright-green'], ['red', 'bright-green'], ['bright-red', 'green']]) {
      const [p, d] = [abstand(f[a], f[b], PROTANOPIE), abstand(f[a], f[b], DEUTERANOPIE)]
      assert.ok(p >= SCHWELLE && d >= SCHWELLE, `${id}: ${a} ${f[a]} und ${b} ${f[b]} zu ähnlich (Protanopie ${p.toFixed(1)}, Deuteranopie ${d.toFixed(1)})`)
    }
    // Nicht nur der Farbton trägt: Rot und Grün sind auch deutlich verschieden hell.
    const [lr, lg] = ['red', 'green'].map((n) => lab(linear(f[n]))[0])
    assert.ok(Math.abs(lr - lg) >= 15, `${id}: Rot und Grün zu ähnlich hell (L* ${lr.toFixed(0)} und ${lg.toFixed(0)})`)
    // Die Palette tauscht nur, was sie nennt; Blau und Magenta bleiben die des Themas.
    const standard = th.terminalFarben(id, 'standard', v)
    assert.equal(f.blue, standard.blue)
    assert.equal(f.magenta, standard.magenta)
    assert.notEqual(f.red, standard.red)
  }
  assert.deepEqual(th.ansiTokens('standard', 'bright-red'), ['ansi-bright-red', 'ansi-red'])
  assert.deepEqual(th.ansiTokens('farbsicher', 'bright-yellow'), ['ansi-sicher-bright-yellow', 'ansi-sicher-yellow', 'ansi-bright-yellow', 'ansi-yellow'])
})

test('Gestaltung und Thema: BlueCollar kennt dunkel und hell, ein fremdes Thema fällt auf dunkel; der Fenstergrund stimmt mit den Tokens', () => {
  assert.deepEqual(th.themen('neoncipher'), ['dunkel', 'daemmer', 'glut', 'tauchgang', 'hell'])
  assert.equal(th.themaAus('bluecollar', 'tauchgang'), 'dunkel')
  // Tauchgang (R-85): das Fenster gelb (scuba-day), Terminal und Seiten dunkel (scuba); das Fenster meldet dunkel.
  assert.equal(th.themaId('neoncipher', 'tauchgang'), 'scuba-day')
  assert.equal(th.inhaltId('neoncipher', 'tauchgang'), 'scuba')
  assert.deepEqual(th.seitenThemen('neoncipher', 'tauchgang'), { dunkel: 'scuba', hell: 'scuba-day', hellAktiv: false })
  assert.deepEqual(th.ausId('scuba'), { gestaltung: 'neoncipher', thema: 'tauchgang' })
  // Sonst stehen Fenster und Inhalt im selben Thema.
  for (const g of ['neoncipher', 'bluecollar'] as const) for (const t of th.themen(g)) if (t !== 'tauchgang') assert.equal(th.inhaltId(g, t), th.themaId(g, t), `${g} ${t}`)
  assert.deepEqual(th.themen('bluecollar'), ['dunkel', 'hell'])
  assert.equal(th.themaAus('bluecollar', 'glut'), 'dunkel')
  assert.equal(th.themaAus('bluecollar', 'hell'), 'hell')
  assert.equal(th.themaAus('neoncipher', 'glut'), 'glut')
  assert.equal(th.themaAus('neoncipher', undefined), 'dunkel')
  assert.equal(th.gestaltungAus('irgendwas'), 'neoncipher')
  assert.equal(th.paletteAus(undefined), 'standard')
  assert.equal(th.themaId('bluecollar', 'dunkel'), 'bc-night')
  assert.equal(th.themaId('bluecollar', 'hell'), 'bc-day')
  assert.equal(th.themaId('neoncipher', 'daemmer'), 'dusk')
  for (const id of th.THEMA_IDS) {
    const { gestaltung, thema } = th.ausId(id)
    // scuba ist nur noch Inhalt, nie Fenster: es gehört zum Tauchgang, dessen Fenster scuba-day ist.
    assert.equal(th.themaId(gestaltung, thema), id === 'scuba' ? 'scuba-day' : id)
    assert.equal(th.GRUND[id], themaTokens(id)('ground'), id)
  }
  // Typseiten und Handyseite kennen die neuen Kennungen und wählen sie aus dem, was das Deck nennt.
  for (const f of ['typen/_lib/coop.js', 'mobil/app.js']) {
    const js = fs.readFileSync(path.join(wurzel, f), 'utf-8')
    assert.match(js, /'bc-night'/, f)
    assert.match(js, /'bc-day'/, f)
    for (const id of [...th.DUNKLE_IDS, ...th.HELLE_IDS]) assert.match(js, new RegExp(`'${id}'`), `${f}: ${id}`)
  }
  // Jedes Thema aus tokens.json hat eine Kennung im Deck.
  for (const { id } of tokens.color.themes) assert.ok(th.THEMA_IDS.includes(id as th.ThemaId), id)
})

test('Volle Auswahl (R-85): Schrift auf der Auswahlfüllung hält 4.5:1, im Tauchgang Petrol statt Cyan', () => {
  const fehler: string[] = []
  for (const id of th.THEMA_IDS) {
    const v = themaTokens(id)
    const k = kontrast(v('auf-wahl-voll'), v('wahl-voll'))
    if (k < 4.5) fehler.push(`${id}: ${k.toFixed(2)}:1`)
  }
  assert.deepEqual(fehler, [])
  assert.equal(themaTokens('scuba-day')('wahl-voll'), themaTokens('scuba-day')('cyan-ink'))
  assert.equal(themaTokens('day')('wahl-voll'), themaTokens('day')('cyan'))
})

test('Werkzeugzeilen (R-85): eigene Fläche je Thema aus den Tokens, Text darauf 4.5:1, verschieden von Auswahl und Hover', () => {
  const farben = fs.readFileSync(path.join(wurzel, 'typen/_lib/deck-farben.css'), 'utf-8')
  for (const [, wert] of farben.matchAll(/--werkzeug-flaeche:\s*([^;]+);/g)) assert.match(wert, /^var\(--[\w-]+\)$/, 'nur Verweise auf Tokens')
  assert.match(fs.readFileSync(path.join(wurzel, 'src/ui/stil.css'), 'utf-8'), /\.projekt\.werkzeug:not\(\.aktiv\) \{ background: var\(--werkzeug-flaeche\); \}/)
  const fehler: string[] = []
  for (const id of th.THEMA_IDS) {
    const v = themaTokens(id)
    const f = v('werkzeug-flaeche')
    if (!/^#[0-9a-f]{6}$/i.test(f)) { fehler.push(`${id}: keine Fläche (${f})`); continue }
    const k = kontrast(v('ink'), f)
    if (k < 4.5) fehler.push(`${id}: ink auf Werkzeugfläche ${k.toFixed(2)}:1`)
    // Auswahl und Hover: nicht dieselbe Farbe, deutlicher Abstand im Farbraum.
    for (const n of ['cyan-wash', 'wahl-voll', 'surface-overlay', 'surface', 'magenta-wash']) {
      const d = abstand(f, v(n))
      if (d < 12) fehler.push(`${id}: Werkzeugfläche zu nah an ${n} (ΔE ${d.toFixed(1)})`)
    }
  }
  assert.deepEqual(fehler, [])
})
