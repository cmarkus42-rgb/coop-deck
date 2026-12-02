#!/usr/bin/env node
/**
 * Holt die Tokens und Schriften des Designsystems NeonCipher ins Repository (R-37).
 * Das Deck folgt NeonCipher (V6); das System selbst liegt außerhalb, in einem Sammelordner.
 *
 *   node scripts/neoncipher.mjs <ordner des systems>
 *
 * Ziel ist `typen/_lib/neoncipher/`: `tokens.css` nur mit den Variablen und Schriften (die
 * Hilfsklassen `.h1`, `.status` … des Systems kollidierten mit Klassen des Decks), dazu
 * `fonts/`, `licenses/`, `icons/` und `tokens.json` für die Kontrastprüfung in den Tests, `bundle.css` mit den
 * Klassen der Bausteine für die Website (`website/`); dazu
 * `typen/_lib/deck-icons.css` mit einer Klasse je Icon.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const quelle = process.argv[2] ? path.resolve(process.argv[2]) : ''
if (!quelle || !fs.existsSync(path.join(quelle, 'tokens.css'))) { console.error('Wo liegt NeonCipher? node scripts/neoncipher.mjs <ordner>'); process.exit(2) }
const ziel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'typen', '_lib', 'neoncipher')
fs.rmSync(ziel, { recursive: true, force: true })
fs.mkdirSync(path.join(ziel, 'fonts'), { recursive: true })
fs.mkdirSync(path.join(ziel, 'licenses'), { recursive: true })

const css = fs.readFileSync(path.join(quelle, 'tokens.css'), 'utf-8')
// Nur Blöcke, deren Wähler :root oder [data-theme=…] ist, und @font-face. Klassenregeln bleiben draußen.
const bloecke = [...css.matchAll(/(^|\n)([^{}\n]*)\{([^{}]*)\}/g)]
  .filter((m) => /^\s*(:root|\[data-theme|@font-face)/.test(m[2]))
  .map((m) => `${m[2].trim()} {${m[3]}}`)
const json = JSON.parse(fs.readFileSync(path.join(quelle, 'tokens.json'), 'utf-8'))
fs.writeFileSync(path.join(ziel, 'tokens.css'), `/* NeonCipher ${json.version ?? ''}: Tokens und Schriften, übernommen mit scripts/neoncipher.mjs. Nicht von Hand ändern. */\n${bloecke.join('\n')}\n`)
fs.copyFileSync(path.join(quelle, 'tokens.json'), path.join(ziel, 'tokens.json'))
// Klassen der Bausteine (nc-…): das Deck lädt sie nicht, die Website unter website/ baut damit.
fs.copyFileSync(path.join(quelle, 'components', 'bundle.css'), path.join(ziel, 'bundle.css'))
for (const d of ['fonts', 'licenses']) for (const f of fs.readdirSync(path.join(quelle, d))) if (!f.startsWith('.')) fs.copyFileSync(path.join(quelle, d, f), path.join(ziel, d, f))
// Icons des Systems, dazu eine Klasse je Icon. Die Maske steht direkt in der Regel: relative Adressen in
// CSS-Variablen lösen Browser unterschiedlich auf (README des Systems, Abschnitt Icons).
fs.mkdirSync(path.join(ziel, 'icons'), { recursive: true })
const icons = fs.readdirSync(path.join(quelle, 'assets', 'Icons')).filter((f) => f.endsWith('.svg')).sort()
for (const f of icons) fs.copyFileSync(path.join(quelle, 'assets', 'Icons', f), path.join(ziel, 'icons', f))
fs.writeFileSync(path.join(ziel, '..', 'deck-icons.css'), `/* Icons von NeonCipher als Klassen: <span class="nc-icon ic-<name>" aria-hidden="true">. Erzeugt von scripts/neoncipher.mjs. */\n`
  + icons.map((f) => `.ic-${f.slice(0, -4)} { -webkit-mask-image: url('neoncipher/icons/${f}'); mask-image: url('neoncipher/icons/${f}'); }`).join('\n') + '\n')
console.log(`${bloecke.length} Blöcke, ${fs.readdirSync(path.join(ziel, 'fonts')).length} Schriften nach ${ziel}`)
