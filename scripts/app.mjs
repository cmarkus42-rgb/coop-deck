// Baut die App mit electron-builder. Der Ausgabeordner ist eine Einstellung des Rechners, nie Quelltext (V9):
// die Umgebungsvariable COOP_DECK_RELEASE, sonst die erste Zeile der Datei `release.lokal` im Projekt
// (nicht im Repository), sonst `release/`. Liegt das Projekt in einem abgeglichenen Ordner (iCloud,
// Dropbox, OneDrive), gehört die Ausgabe nach draußen: ein Build schreibt weit über tausend Dateien auf einmal.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function ausgabe() {
  const ausUmgebung = process.env.COOP_DECK_RELEASE?.trim()
  if (ausUmgebung) return ausUmgebung
  try {
    const zeile = fs.readFileSync(path.join(wurzel, 'release.lokal'), 'utf8').split('\n').map((z) => z.trim()).find((z) => z && !z.startsWith('#'))
    if (zeile) return zeile
  } catch { /* keine Datei: Standard */ }
  return 'release'
}

const ort = path.resolve(wurzel, ausgabe())
const cli = path.join(wurzel, 'node_modules', 'electron-builder', 'cli.js')
console.error(`App-Ausgabe: ${ort}`)
const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2), `--config.directories.output=${ort}`], { cwd: wurzel, stdio: 'inherit' })
process.exit(r.status ?? 1)
