// Baut Kern, Kommandozeile und Oberfläche nach dist/. Ohne Watcher, ohne Magie.
import { build } from 'esbuild'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

// Lokale Erweiterung, wenn es eine gibt (siehe src/shell/lokal-leer.ts); sonst die leere Fassung.
const lokal = (name, leer) => path.resolve(fs.existsSync(`src/lokal/${name}`) ? `src/lokal/${name}` : leer)
const alias = { '@lokal/shell': lokal('shell.ts', 'src/shell/lokal-leer.ts'), '@lokal/ui': lokal('ui.tsx', 'src/ui/lokal-leer.tsx') }
const basis = { alias,  bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['electron'], sourcemap: true, logLevel: 'warning' }
// Fassung (R-59): Version und Prüfsumme über alle Quellen des Kerns. Fenster und Kern bekommen dieselbe; ein neues
// Fenster erkennt daran einen älteren Kern, der noch läuft.
const probe = await build({ ...basis, entryPoints: ['src/kern/coop-deck-kern.ts'], write: false, metafile: true, sourcemap: false })
const summe = crypto.createHash('sha256')
// Der Name zählt ab `node_modules/`: Der Ordner kann ein Verweis sein und läge sonst je Rechner unter anderem Pfad,
// und derselbe Stand bekäme zwei Fassungen (gemessen am 14.12.2026 zwischen zwei Rechnern).
const namen = Object.keys(probe.metafile.inputs).map((f) => [f.replace(/^.*node_modules\//, 'node_modules/'), f]).sort((a, b) => (a[0] < b[0] ? -1 : 1))
for (const [name, f] of namen) { summe.update(name); summe.update(fs.readFileSync(f)) }
const version = JSON.parse(fs.readFileSync('package.json', 'utf-8')).version
const fassung = `${version}+${summe.digest('hex').slice(0, 10)}`
const node = { ...basis, define: { __COOP_FASSUNG__: JSON.stringify(fassung) } }
// Der Kern als eigenes, startbares Bündel: läuft mit Node oder mit dem Node in Electron, ohne Electron selbst.
await build({ ...node, entryPoints: ['src/kern/coop-deck-kern.ts'], outfile: 'dist/kern/coop-deck-kern.js', external: [] })
await build({ ...node, entryPoints: ['src/shell/main.ts'], outfile: 'dist/shell/main.js' })
await build({ ...node, entryPoints: ['src/shell/preload.ts'], outfile: 'dist/shell/preload.js' })
await build({ ...node, entryPoints: ['src/shell/ansicht-preload.ts'], outfile: 'dist/shell/ansicht-preload.js' })
await build({ ...node, entryPoints: ['src/cli/coop.ts'], outfile: 'dist/cli/coop.js' })
await build({
  alias, bundle: true, platform: 'browser', format: 'iife', target: 'chrome130', sourcemap: true, logLevel: 'warning',
  entryPoints: ['src/ui/app.tsx'], outfile: 'dist/ui/app.js', jsx: 'automatic', jsxImportSource: 'preact',
  loader: { '.css': 'css', '.woff2': 'file', '.ttf': 'file', '.svg': 'file' }, assetNames: 'dateien/[name]',
})
fs.copyFileSync('src/ui/index.html', 'dist/ui/index.html')
fs.copyFileSync('src/ui/ton-worklet.js', 'dist/ui/ton-worklet.js')
// Zuhören: Silero und seine Laufzeit (WebAssembly) liegen neben dem Programm, geladen wird nichts aus dem Netz.
fs.mkdirSync('dist/vad', { recursive: true })
for (const n of ['silero_vad_legacy.onnx', 'LICENSE-silero-vad.txt']) fs.copyFileSync(`modelle/${n}`, `dist/vad/${n}`)
for (const n of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(`node_modules/onnxruntime-web/dist/${n}`, `dist/vad/${n}`)
console.log('gebaut:', fs.readdirSync('dist').join(', '), '· Fassung', fassung)
