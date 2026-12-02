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

test('NeonCipher: jeder Text, den das Deck setzt, hält 4.5:1 auf seiner Fläche, in jedem Theme (night, dusk, ember, day)', () => {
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
